/**
 * ==========================================================================
 * tasmeea.js - محرك التسميع اليومي، إتاحة التسميع للمدير، وتوثيق عمليات المعلمين
 * مَجْمَع عبدالله بن مهدي القرآني
 * ==========================================================================
 */

window.appStore = window.appStore || {
  students: [],
  teachers: [],
  circles: [],
  tasmeea: [],
  attendance: [],
  teacherLogs: [],
};

document.addEventListener("DOMContentLoaded", () => {
  const circleSelect = document.getElementById("tasmeea-circle-select");
  const dateSelect = document.getElementById("tasmeea-date-select");

  if (dateSelect && !dateSelect.value) {
    // تاريخ اليوم بالتوقيت المحلي - وليس عبر toISOString() التي تحوّل للتوقيت العالمي
    // UTC فتُظهر أحياناً تاريخ الأمس (بين منتصف الليل والثالثة فجراً بتوقيت السعودية
    // UTC+3)، فيُحفظ اعتماد المعلم/المدير تحت تاريخ خاطئ ويبدو أن التعديل "لم يُحفظ"
    // عند البحث عنه لاحقاً تحت تاريخ اليوم الصحيح
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    dateSelect.value = `${y}-${m}-${d}`;
  }

  // إن بقيت الصفحة مفتوحة حتى بعد منتصف الليل: يتقدّم التاريخ وحده لليوم الجديد (فقط إن كان
  // ما زال على "اليوم" الذي فُتحت به الصفحة، وليس تاريخاً اختاره المستخدم بنفسه)
  if (dateSelect) {
    const localToday = () => {
      const n = new Date();
      return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    };
    let autoDate = dateSelect.value;
    const advanceIfNewDay = () => {
      const today = localToday();
      if (today === autoDate) return;
      if (dateSelect.value === autoDate) {
        dateSelect.value = today;
        if (
          document.getElementById("view-tasmeea")?.classList.contains("active")
        ) {
          renderTasmeeaStudents();
        }
      }
      autoDate = today;
    };
    setInterval(advanceIfNewDay, 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") advanceIfNewDay();
    });
  }

  if (circleSelect) {
    circleSelect.addEventListener("change", renderTasmeeaStudents);
  }
  if (dateSelect) {
    dateSelect.addEventListener("change", renderTasmeeaStudents);
  }

  const kashfCircleSelect = document.getElementById("kashf-circle-select");
  if (kashfCircleSelect) {
    kashfCircleSelect.addEventListener("change", renderTasmeeaKashfStudents);
  }
});

function isOfficialWorkdayTasmeea(dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDay();
  return day >= 0 && day <= 3;
}

// تذكير غير مزعج (نافذة في منتصف الشاشة، وليس شريطاً بالأعلى) يظهر للمعلم بحد
// أقصى مرتين في اليوم، وفقط أيام الأحد-الأربعاء، لتذكيره بتحضير طلابه إن لم يكن
// قد أتمّ ذلك بعد - بدون قفل أي شيء، يُغلَق فوراً بضغطة زر واحدة
const TASMEEA_ATT_REMINDER_KEY_PREFIX = "halaqat_tasmeea_att_reminder_";

function maybeShowTasmeeaAttendanceReminderModal() {
  const today = toLocalDateStr(new Date());
  if (!isOfficialWorkdayTasmeea(today)) return;
  if (document.getElementById("tasmeea-attendance-reminder-modal")) return;

  const storageKey = TASMEEA_ATT_REMINDER_KEY_PREFIX + today;
  const shownCount = Number(localStorage.getItem(storageKey) || 0);
  if (shownCount >= 2) return;
  localStorage.setItem(storageKey, String(shownCount + 1));

  const modal = document.createElement("div");
  modal.id = "tasmeea-attendance-reminder-modal";
  modal.style.cssText =
    "position: fixed; inset: 0; background: rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; z-index: 99998;";
  modal.innerHTML = `
    <div style="background: var(--bg-card); border-radius: 12px; padding: 1.5rem; max-width: 340px; width: 90%; text-align: center; box-shadow: 0 8px 30px rgba(0,0,0,0.25);">
      <div style="font-size: 2rem; margin-bottom: 0.5rem;">⏰</div>
      <h3 style="margin: 0 0 0.5rem; font-weight: 800; color: var(--primary-brown);">تذكير بتحضير الطلاب</h3>
      <p class="text-muted" style="margin-bottom: 1.2rem;">لا تنسَ تحضير جميع طلاب حلقتك لهذا اليوم.</p>
      <button class="btn btn-primary" style="width: 100%;" onclick="document.getElementById('tasmeea-attendance-reminder-modal').remove()">إنهاء</button>
    </div>
  `;
  document.body.appendChild(modal);
}

function getCircleNameTasmeea(circleId) {
  const c = (window.appStore?.circles || []).find((x) => x.id === circleId);
  return c ? c.name : "—";
}

// حقول كل قسم من أقسام التسميع الثلاثة
window.TASMEEA_SECTION_FIELDS = {
  hifz: {
    surah: "hifzSurah",
    rating: "hifzRating",
    next: "nextHifz",
    order: "hifzOrderAt",
    stopped: "hifzStopped",
    label: "الدرس الجديد",
  },
  murajaa: {
    surah: "murajaaSurah",
    rating: "murajaaRating",
    next: "nextMurajaa",
    order: "murajaaOrderAt",
    stopped: "murajaaStopped",
    label: "المراجعة",
  },
  tilawa: {
    surah: "tilawaSurah",
    rating: "tilawaRating",
    next: "nextTilawa",
    order: "tilawaOrderAt",
    stopped: "tilawaStopped",
    label: "التلاوة",
  },
};

// التوقف: زر "متوقف" يسجّل القسم متوقفاً في ذلك اليوم فقط دون كتابة أي نص في خانة الدرس.
// والنصوص القديمة التي كتبها المعلم يدوياً (مثل "متوقف عن الدرس") تُعامل كتوقف أيضاً، فلا
// تُرحَّل كمقرر ولا تظهر كبداية أو نهاية في التقارير
window.isTasmeeaStopText = function (value) {
  return /(توقف|موقوف)/.test(String(value || ""));
};

window.isTasmeeaSectionStopped = function (record, section) {
  const f = window.TASMEEA_SECTION_FIELDS[section];
  if (!record || !f) return false;
  return record[f.stopped] === true || isTasmeeaStopText(record[f.surah]);
};

// هل سمّع الطالب فعلاً في هذا السجل؟ (قسم معتمد بمقرر أو تقدير، لا ملاحظة فقط ولا توقف)
window.isTasmeeaRecordRecited = function (record) {
  if (!record) return false;
  return Object.keys(window.TASMEEA_SECTION_FIELDS).some((section) => {
    const f = window.TASMEEA_SECTION_FIELDS[section];
    if (isTasmeeaSectionStopped(record, section)) return false;
    return Boolean(String(record[f.surah] || "").trim() || record[f.rating]);
  });
};

// ما يُرسل للخادم عند اعتماد/إلغاء/توقف قسم: حقول ذلك القسم فقط مع بيانات السجل الأساسية، حتى
// لا تُكتب نسخة الجوال القديمة من الأقسام الأخرى فوق ما اعتمده غيره لنفس الطالب في نفس اليوم
window.tasmeeaSectionPatch = function (record, section) {
  const f = window.TASMEEA_SECTION_FIELDS[section];
  const patch = {
    id: record.id,
    studentId: record.studentId,
    circleId: record.circleId,
    date: record.date,
    rating: record.rating || "",
    updatedBy: record.updatedBy,
  };
  if (f) {
    patch[f.surah] = record[f.surah] || "";
    patch[f.rating] = record[f.rating] || "";
    patch[f.next] = record[f.next] || "";
    patch[f.order] = record[f.order] || null;
    patch[f.stopped] = record[f.stopped] === true;
  }
  return patch;
};

// نص القسم للعرض في الجداول والتقارير اليومية: "⏸️ متوقف" للقسم المتوقف، وإلا نص المقرر
window.tasmeeaSectionDisplay = function (record, section, emptyText) {
  const f = window.TASMEEA_SECTION_FIELDS[section];
  if (!record || !f) return emptyText;
  if (isTasmeeaSectionStopped(record, section)) return "⏸️ متوقف";
  return escapeHtml(record[f.surah]) || emptyText;
};

// ترحيل تلقائي لمقرر اليوم: يبقى نفس آخر مقرر معروف ويتكرر يوماً بعد يوم (أيام التوقف
// تُتخطّى فيبقى آخر درس حقيقي هو المقرر)
window.getCarriedForwardLessonValue = function (
  studentId,
  dateVal,
  todayField,
  nextFieldName,
) {
  const allTasm = (window.appStore?.tasmeea || [])
    .filter((t) => t.studentId === studentId)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const usable = (v) => Boolean(v) && !isTasmeeaStopText(v);

  const todayRecord = allTasm.find((t) => t.date === dateVal);
  if (todayRecord && usable(todayRecord[todayField])) {
    return todayRecord[todayField];
  }

  for (const t of allTasm) {
    if (t.date >= dateVal) continue;
    if (usable(t[nextFieldName])) return t[nextFieldName];
    if (usable(t[todayField])) return t[todayField];
  }
  return "";
};

// عرض قائمة طلاب الحلقة مع إتاحة الوصول الكامل للمدير وعزل المعلم
// ==========================================================================
// حفظ حالة الشاشة عند إعادة الرسم: كل إعادة رسم لقائمة الطلاب (بعد انتهاء المزامنة
// السحابية، أو بعد اعتماد قسم، أو بعد تحضير طالب آخر) كانت تستبدل المحتوى كاملاً فتُغلق
// البطاقات المفتوحة وتُمسح كل حقول المعلم المكتوبة التي لم تُعتمد بعد، فيضطر لإعادة
// كتابتها واعتمادها مرة ثانية. هذه الدوال تلتقط الحقول المعدَّلة فعلاً (وليس المحفوظة) مع
// البطاقات المفتوحة والتركيز ثم تعيدها بعد الرسم.
// ==========================================================================
function isFormFieldEdited(el) {
  if (el.tagName === "SELECT") {
    let defaultIdx = [...el.options].findIndex((o) => o.defaultSelected);
    if (defaultIdx < 0) defaultIdx = 0;
    return el.selectedIndex !== defaultIdx;
  }
  return el.value !== el.defaultValue;
}

// بعد حفظ حقول (أو إلغاء اعتمادها) تُعدّ قيمها الحالية "محفوظة" فلا تُستعاد كأنها
// كتابة غير محفوظة عند إعادة الرسم التالية
function markTasmeeaFieldsClean(studentId, names) {
  const details = document.getElementById(`tasmeea-details-${studentId}`);
  if (!details) return;
  details.querySelectorAll("input[name], select[name]").forEach((el) => {
    if (names && !names.includes(el.name)) return;
    if (el.tagName === "SELECT") {
      [...el.options].forEach((o) => {
        o.defaultSelected = o.selected;
      });
    } else {
      el.defaultValue = el.value;
    }
  });
}

function captureTasmeeaUiState(container, renderKey) {
  if (!container || container.dataset.renderKey !== renderKey) return null;
  const state = { open: [], fields: {}, focus: null };
  container.querySelectorAll('[id^="tasmeea-details-"]').forEach((details) => {
    const sid = details.id.replace("tasmeea-details-", "");
    if (details.style.display === "block") state.open.push(sid);
    details.querySelectorAll("input[name], select[name]").forEach((el) => {
      if (isFormFieldEdited(el)) state.fields[`${sid}|${el.name}`] = el.value;
    });
  });
  const active = document.activeElement;
  if (active && active.name && container.contains(active)) {
    const details = active.closest('[id^="tasmeea-details-"]');
    if (details) {
      state.focus = {
        key: `${details.id.replace("tasmeea-details-", "")}|${active.name}`,
        start: active.selectionStart,
        end: active.selectionEnd,
      };
    }
  }
  return state;
}

function restoreTasmeeaUiState(container, state) {
  if (!container || !state) return;
  const findField = (key) => {
    const sep = key.indexOf("|");
    const details = document.getElementById(
      `tasmeea-details-${key.slice(0, sep)}`,
    );
    return details
      ? details.querySelector(`[name="${key.slice(sep + 1)}"]`)
      : null;
  };
  state.open.forEach((sid) => {
    const details = document.getElementById(`tasmeea-details-${sid}`);
    if (details) details.style.display = "block";
    const arrow = document.getElementById(`tasmeea-arrow-${sid}`);
    if (arrow) arrow.textContent = "▲";
  });
  Object.entries(state.fields).forEach(([key, value]) => {
    const el = findField(key);
    if (el) el.value = value;
  });
  if (state.focus) {
    const el = findField(state.focus.key);
    if (el) {
      el.focus({ preventScroll: true });
      try {
        if (state.focus.start !== null && state.focus.start !== undefined)
          el.setSelectionRange(state.focus.start, state.focus.end);
      } catch (e) {}
    }
  }
}

function renderTasmeeaStudents() {
  const circleId = document.getElementById("tasmeea-circle-select")?.value;
  const dateVal = document.getElementById("tasmeea-date-select")?.value;
  const container = document.getElementById("tasmeea-students-container");

  if (!container) return;

  const user = window.currentUser;
  const isTeacher = user && user.role === "teacher";

  if (isTeacher) {
    const teacherObj = (window.appStore?.teachers || []).find(
      (t) =>
        t.userId === user.id ||
        t.id === user.teacherId ||
        t.id === user.id ||
        t.phone === user.phone,
    );
    const teacherId = teacherObj ? teacherObj.id : user.teacherId || user.id;

    const teacherCircles = (window.appStore?.circles || []).filter(
      (c) =>
        (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacherId)) ||
        c.teacherId === teacherId,
    );
    const teacherCircleIds = teacherCircles.map((c) => c.id);

    if (circleId && !teacherCircleIds.includes(circleId)) {
      container.innerHTML = `
        <div class="empty-state-card">
          <h3>⚠️ غير مصرح لك بالوصول</h3>
          <p class="text-muted">هذه الحلقة غير مسندة لك حالياً.</p>
        </div>
      `;
      return;
    }
  }

  if (!circleId) {
    container.innerHTML = `
      <div class="empty-state-card">
        <div class="empty-icon">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        </div>
        <h3>اختر الحلقة للتسميع</h3>
        <p class="text-muted">اختر حلقة وتاريخ لبدء تسجيل أو تعديل التسميع اليومي والتحضير</p>
      </div>
    `;
    return;
  }

  const circleStudents = (window.appStore.students || [])
    .filter((s) => studentInCircle(s, circleId) && s.status === "active")
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  if (circleStudents.length === 0) {
    container.innerHTML = `
      <div class="empty-state-card">
        <h3>لا يوجد طلاب في هذه الحلقة</h3>
        <p class="text-muted">يمكنك إضافة طلاب للحلقة من شاشة إدارة المَجْمَع</p>
      </div>
    `;
    return;
  }

  // تنبيه توعوي فقط (لا يقفل تسجيل المقررات): يذكّر المعلم بتحضير كل طلاب
  // الحلقة لهذا اليوم إن لم يكن قد فعل بعد. المدير لا يُعنى بهذا التنبيه.
  const allAttendanceTaken = circleStudents.every((s) => {
    const rec = (window.appStore.attendance || []).find(
      (a) => a.studentId === s.id && a.date === dateVal,
    );
    return rec && rec.status && rec.status !== "";
  });
  const isAdminUser = user && user.role === "admin";
  const showAttendanceReminderBanner = !isAdminUser && !allAttendanceTaken;

  let html = "";
  if (showAttendanceReminderBanner) {
    const remaining = circleStudents.filter((s) => {
      const rec = (window.appStore.attendance || []).find(
        (a) => a.studentId === s.id && a.date === dateVal,
      );
      return !(rec && rec.status && rec.status !== "");
    }).length;
    html += `
      <div class="empty-state-card" style="margin-bottom: 1rem; background: #fff3e0; border: 1px solid #ffcc80;">
        <h3>⚠️ سجّل حضور جميع الطلاب</h3>
        <p class="text-muted">يفضَّل تحضير جميع طلاب الحلقة لهذا اليوم قبل البدء بتسجيل المقررات. متبقٍ (${remaining}) طالباً بدون تحضير.</p>
      </div>
    `;
  }

  circleStudents.forEach((student, index) => {
    const existingRecord =
      (window.appStore.tasmeea || []).find(
        (t) => t.studentId === student.id && t.date === dateVal,
      ) || {};

    const attRecord =
      (window.appStore.attendance || []).find(
        (a) => a.studentId === student.id && a.date === dateVal,
      ) || {};

    html += buildStudentAccordionCard(
      student,
      existingRecord,
      attRecord,
      index + 1,
      dateVal,
    );
  });

  const tasmeeaRenderKey = `${circleId}|${dateVal}`;
  const savedUiState = captureTasmeeaUiState(container, tasmeeaRenderKey);
  container.innerHTML = html;
  container.dataset.renderKey = tasmeeaRenderKey;
  restoreTasmeeaUiState(container, savedUiState);

  if (
    !isAdminUser &&
    !allAttendanceTaken &&
    typeof maybeShowTasmeeaAttendanceReminderModal === "function"
  ) {
    maybeShowTasmeeaAttendanceReminderModal();
  }
}

// عنوان العمود الإضافي الفارغ (بين "عدد الصفحات الباقي" و"ملاحظات") في كشف
// المرحليات وتقريره - يسجّله المعلم أو المدير
const KASHF_DETAIL_LABEL = "المرحلية";

// كشف المرحليات: متابعة عدد الصفحات الباقية على كل طالب حتى يُتم حفظ المرحلية
// (جزئين)، تعبئته مفتوحة دائماً للمعلم وغير مرتبطة بيوم أو أسبوع محدد
function renderTasmeeaKashfStudents() {
  const circleId = document.getElementById("kashf-circle-select")?.value;
  const container = document.getElementById("kashf-students-container");
  if (!container) return;

  const user = window.currentUser;
  const isTeacher = user && user.role === "teacher";

  if (isTeacher) {
    const teacherObj = (window.appStore?.teachers || []).find(
      (t) =>
        t.userId === user.id ||
        t.id === user.teacherId ||
        t.id === user.id ||
        t.phone === user.phone,
    );
    const teacherId = teacherObj ? teacherObj.id : user.teacherId || user.id;

    const teacherCircles = (window.appStore?.circles || []).filter(
      (c) =>
        (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacherId)) ||
        c.teacherId === teacherId,
    );
    const teacherCircleIds = teacherCircles.map((c) => c.id);

    if (circleId && !teacherCircleIds.includes(circleId)) {
      container.innerHTML = `
        <div class="empty-state-card">
          <h3>⚠️ غير مصرح لك بالوصول</h3>
          <p class="text-muted">هذه الحلقة غير مسندة لك حالياً.</p>
        </div>
      `;
      return;
    }
  }

  if (!circleId) {
    container.innerHTML = `
      <div class="empty-state-card">
        <h3>اختر الحلقة</h3>
        <p class="text-muted">قم باختيار الحلقة لعرض كشف المرحليات الخاص بطلابها</p>
      </div>
    `;
    return;
  }

  const circleStudents = (window.appStore.students || [])
    .filter((s) => studentInCircle(s, circleId) && s.status === "active")
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  if (circleStudents.length === 0) {
    container.innerHTML = `
      <div class="empty-state-card">
        <h3>لا يوجد طلاب في هذه الحلقة</h3>
        <p class="text-muted">يمكنك إضافة طلاب للحلقة من شاشة إدارة المَجْمَع</p>
      </div>
    `;
    return;
  }

  const isAdminUser = user && user.role === "admin";

  let rows = "";
  circleStudents.forEach((student, index) => {
    const entry =
      (window.appStore.tasmeeaKashf || []).find(
        (k) => k.studentId === student.id,
      ) || {};

    const remainingVal =
      entry.remainingPages === undefined || entry.remainingPages === null
        ? ""
        : entry.remainingPages;
    const prevRemainingHtml =
      entry.previousRemainingPages !== undefined &&
      entry.previousRemainingPages !== null
        ? `<div class="text-muted" style="font-size: 0.7rem; margin-top: 2px;">السابق: ${escapeHtml(String(entry.previousRemainingPages))}</div>`
        : "";
    const prevNotesHtml =
      entry.previousNotes
        ? `<div class="text-muted" style="font-size: 0.7rem; margin-top: 2px;">السابق: ${escapeHtml(entry.previousNotes)}</div>`
        : "";

    rows += `
      <tr>
        <td style="text-align: center; width: 40px;">${index + 1}</td>
        <td style="font-weight: 700;">${escapeHtml(student.name)}</td>
        <td>
          <input
            type="text"
            class="form-control"
            value="${escapeHtml(entry.detail || "")}"
            placeholder="${KASHF_DETAIL_LABEL}"
            onchange="saveKashfField('${student.id}', '${circleId}', 'detail', this.value)"
          />
        </td>
        <td style="width: 140px;">
          <input
            type="number"
            min="0"
            class="form-control"
            value="${remainingVal}"
            placeholder="عدد الصفحات"
            onchange="saveKashfField('${student.id}', '${circleId}', 'remainingPages', this.value)"
          />
          ${prevRemainingHtml}
        </td>
        <td>
          <input
            type="text"
            class="form-control"
            value="${escapeHtml(entry.notes || "")}"
            placeholder="ملاحظات"
            onchange="saveKashfField('${student.id}', '${circleId}', 'notes', this.value)"
          />
          ${prevNotesHtml}
        </td>
        ${
          isAdminUser
            ? `<td style="width: 60px; text-align: center;">
          <button class="btn btn-danger btn-sm" title="حذف بيانات هذا الطالب من الكشف" onclick="deleteKashfEntry('${student.id}')">🗑️</button>
        </td>`
            : ""
        }
      </tr>
    `;
  });

  // حقول الكشف تُحفظ عند مغادرة الحقل (onchange): إعادة الرسم بعد المزامنة أثناء الكتابة
  // كانت تمسح ما يُكتب ولم يُحفظ بعد؛ يُحفظ الحقل المفتوح حالياً (قيمته ومكان المؤشر) فقط
  const kashfRenderKey = `${circleId}`;
  let kashfFocus = null;
  if (container.dataset.renderKey === kashfRenderKey) {
    const oldFields = [...container.querySelectorAll("input, select")];
    const idx = oldFields.indexOf(document.activeElement);
    if (idx >= 0) {
      kashfFocus = {
        idx,
        count: oldFields.length,
        value: oldFields[idx].value,
        start: oldFields[idx].selectionStart,
        end: oldFields[idx].selectionEnd,
      };
    }
  }

  container.innerHTML = `
    <div class="card">
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width: 40px;">م</th>
              <th>اسم الطالب</th>
              <th>${KASHF_DETAIL_LABEL}</th>
              <th style="width: 140px;">عدد الصفحات الباقي</th>
              <th>ملاحظات</th>
              ${isAdminUser ? '<th style="width: 60px;">حذف</th>' : ""}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;
  container.dataset.renderKey = kashfRenderKey;

  if (kashfFocus) {
    const newFields = [...container.querySelectorAll("input, select")];
    const target = newFields[kashfFocus.idx];
    if (target && newFields.length === kashfFocus.count) {
      target.value = kashfFocus.value;
      target.focus({ preventScroll: true });
      try {
        if (kashfFocus.start !== null && kashfFocus.start !== undefined)
          target.setSelectionRange(kashfFocus.start, kashfFocus.end);
      } catch (e) {}
    }
  }
}

// حذف بيانات كشف المرحليات لطالب واحد (متاح للمدير فقط من واجهة العرض) - يعيد
// الصف لحالته الفارغة الأصلية دون التأثير على بقية طلاب الحلقة
window.deleteKashfEntry = function (studentId) {
  const user = window.currentUser;
  if (!user || user.role !== "admin") {
    alert("⚠️ هذه الخاصية متاحة لمدير المَجْمَع فقط.");
    return;
  }
  if (!confirm("هل أنت متأكد من حذف بيانات هذا الطالب من كشف المرحليات؟"))
    return;

  // يُفرَّغ الصف بدل حذف المستند: الحذف النهائي كان يمنع حفظ أي بيانات لهذا الطالب بعده إلى الأبد
  const existing =
    (window.appStore.tasmeeaKashf || []).find(
      (k) => k.studentId === studentId,
    ) || null;
  const student = (window.appStore.students || []).find(
    (s) => s.id === studentId,
  );
  const cleared = {
    id: existing ? existing.id : kashfDocIdFor(studentId),
    studentId,
    circleId: (existing && existing.circleId) || (student && student.circleId) || "",
    remainingPages: null,
    notes: "",
    detail: "",
    previousRemainingPages: null,
    previousNotes: "",
    updatedByName: user ? user.name || user.username || "" : "",
    updatedByRole: user ? user.role : "",
  };
  if (!window.appStore.tasmeeaKashf) window.appStore.tasmeeaKashf = [];
  const idx = window.appStore.tasmeeaKashf.findIndex(
    (k) => k.studentId === studentId,
  );
  if (idx >= 0) window.appStore.tasmeeaKashf[idx] = cleared;
  else window.appStore.tasmeeaKashf.push(cleared);
  saveToCloud("tasmeeaKashf", cleared.id, cleared);
  if (typeof showQuickSaveConfirmation === "function") {
    showQuickSaveConfirmation("🗑️ تم تفريغ بيانات الطالب");
  }
  renderTasmeeaKashfStudents();
};

// استخراج/طباعة تقرير كشف المرحليات لنفس الحلقة المختارة، مباشرة من شاشة الكشف
// نفسها (متاح للمدير فقط) - يستخدم محرك التقارير المشترك (reports.js) بنفس
// التصميم والترويسة والتذييل المستخدمين في بقية التقارير، دون مغادرة الشاشة
window.printKashfPageReport = function () {
  const user = window.currentUser;
  if (!user || user.role !== "admin") {
    alert("⚠️ هذه الخاصية متاحة لمدير المَجْمَع فقط.");
    return;
  }
  const circleId = document.getElementById("kashf-circle-select")?.value;
  if (!circleId) {
    alert("⚠️ يرجى اختيار الحلقة أولاً.");
    return;
  }

  const reportCircleSelect = document.getElementById("report-circle-select");
  const reportTypeSelect = document.getElementById("report-type-select");
  if (!reportCircleSelect || !reportTypeSelect) return;

  reportCircleSelect.value = circleId;
  reportTypeSelect.value = "tasmeea_kashf";
  if (typeof handleReportTypeChange === "function") handleReportTypeChange();
  if (typeof generateReport === "function") generateReport();
  if (typeof printOfficialReport === "function") printOfficialReport();
};

// حفظ حقل واحد من كشف المرحليات لطالب محدد، مع الاحتفاظ بالقيمة السابقة (قبل هذا
// التعديل) لغرض المتابعة - بدون التأثير على بقية حقول الكشف الخاصة بنفس الطالب
// معرّف كشف الطالب: الثابت المعتاد، إلا إذا كان قد حُذف نهائياً سابقاً (بالطريقة القديمة) فيُستعمل
// معرّف جديد، وإلا اختفت البيانات الجديدة من كل الأجهزة
function kashfDocIdFor(studentId) {
  const base = `kashf_${studentId}`;
  if (
    typeof isDocTombstoned === "function" &&
    isDocTombstoned("tasmeeaKashf", base)
  ) {
    return `${base}_r2`;
  }
  return base;
}

// كشف جديد على هذا الجوال: يُتحقق من الخادم أيضاً (قراءة واحدة) أن المعرّف المعتاد لم يُحذف نهائياً
// سابقاً، حتى تكتب كل الأجهزة في المستند نفسه
const kashfIdLookups = new Map();
function resolveKashfDocId(studentId) {
  const local = kashfDocIdFor(studentId);
  if (local !== `kashf_${studentId}`) return Promise.resolve(local);
  if (kashfIdLookups.has(studentId)) return kashfIdLookups.get(studentId);
  const p = (async () => {
    try {
      if (
        typeof isFirebaseOnline !== "undefined" &&
        isFirebaseOnline &&
        typeof dbFirestore !== "undefined" &&
        dbFirestore
      ) {
        const tomb = await Promise.race([
          dbFirestore
            .collection("deletedTombstones")
            .doc(`tasmeeaKashf__kashf_${studentId}`)
            .get(),
          new Promise((r) => setTimeout(() => r(null), 4000)),
        ]);
        if (tomb && tomb.exists) return `kashf_${studentId}_r2`;
      }
    } catch (e) {}
    return local;
  })();
  kashfIdLookups.set(studentId, p);
  p.finally(() => kashfIdLookups.delete(studentId));
  return p;
}

window.saveKashfField = async function (studentId, circleId, field, rawValue) {
  const known = (window.appStore.tasmeeaKashf || []).find(
    (k) => k.studentId === studentId,
  );
  const newKashfId = known && known.id ? null : await resolveKashfDocId(studentId);
  const user = window.currentUser;
  const existing =
    (window.appStore.tasmeeaKashf || []).find(
      (k) => k.studentId === studentId,
    ) || {};

  const value =
    field === "remainingPages"
      ? rawValue === ""
        ? null
        : Number(rawValue)
      : rawValue;

  const entry = {
    id: existing.id || newKashfId || kashfDocIdFor(studentId),
    studentId,
    circleId,
    remainingPages:
      existing.remainingPages === undefined ? null : existing.remainingPages,
    notes: existing.notes || "",
    detail: existing.detail || "",
    previousRemainingPages:
      existing.previousRemainingPages === undefined
        ? null
        : existing.previousRemainingPages,
    previousNotes: existing.previousNotes || "",
    updatedAt: Date.now(),
    updatedByName: user ? user.name || user.username || "" : "",
    updatedByRole: user ? user.role : "",
  };

  if (field === "remainingPages") {
    entry.previousRemainingPages =
      existing.remainingPages === undefined ? null : existing.remainingPages;
    entry.remainingPages = value;
  } else if (field === "notes") {
    entry.previousNotes = existing.notes || "";
    entry.notes = value;
  } else if (field === "detail") {
    entry.detail = value;
  }

  if (!window.appStore.tasmeeaKashf) window.appStore.tasmeeaKashf = [];
  const idx = window.appStore.tasmeeaKashf.findIndex(
    (k) => k.studentId === studentId,
  );
  if (idx >= 0) window.appStore.tasmeeaKashf[idx] = entry;
  else window.appStore.tasmeeaKashf.push(entry);

  const patch = {
    id: entry.id,
    studentId,
    circleId,
    updatedByName: entry.updatedByName,
    updatedByRole: entry.updatedByRole,
  };
  if (field === "remainingPages") {
    patch.remainingPages = entry.remainingPages;
    patch.previousRemainingPages = entry.previousRemainingPages;
  } else if (field === "notes") {
    patch.notes = entry.notes;
    patch.previousNotes = entry.previousNotes;
  } else if (field === "detail") {
    patch.detail = entry.detail;
  }
  saveToCloud("tasmeeaKashf", entry.id, patch);
  if (typeof showQuickSaveConfirmation === "function") {
    showQuickSaveConfirmation("✅ تم حفظ التعديل");
  }
  renderTasmeeaKashfStudents();
};

function buildStudentAccordionCard(
  student,
  record,
  attRecord,
  index,
  currentDateVal,
) {
  const ratings = ["ممتاز", "جيد جداً", "جيد", "يعيد"];

  const buildRatingSelect = (currentVal, name, extraAttr = "") => {
    let opts = '<option value="">— التقدير —</option>';
    ratings.forEach((r) => {
      const selected = currentVal === r ? "selected" : "";
      opts += `<option value="${r}" ${selected}>${r}</option>`;
    });
    return `<select class="form-control" name="${name}" style="font-weight: 700; background: var(--bg-card);" ${extraAttr}>${opts}</select>`;
  };

  const isSaved = Boolean(record.id);
  const user = window.currentUser;
  const isAdmin = user && user.role === "admin";

  // الحالة تكون غير محددة افتراضياً حتى يسجل المعلم أي طالب
  const currentAtt = attRecord.status || "";

  const initialHifz = getCarriedForwardLessonValue(
    student.id,
    currentDateVal,
    "hifzSurah",
    "nextHifz",
  );
  const initialMurajaa = getCarriedForwardLessonValue(
    student.id,
    currentDateVal,
    "murajaaSurah",
    "nextMurajaa",
  );
  const initialTilawa = getCarriedForwardLessonValue(
    student.id,
    currentDateVal,
    "tilawaSurah",
    "nextTilawa",
  );

  // زر "متوقف" بجانب زر الاعتماد لكل قسم. القسم المتوقف في هذا اليوم: خاناته معطّلة وتعرض
  // آخر مقرر للعلم فقط، ولا يلغي التوقف إلا المدير
  const isStoppedToday = (section) =>
    record[window.TASMEEA_SECTION_FIELDS[section].stopped] === true;
  const stopDis = (section) => (isStoppedToday(section) ? "disabled" : "");
  const stoppedBanner = (section, carried) =>
    isStoppedToday(section)
      ? `<div style="background:#fff3e0; border:1px solid #ef6c00; color:#e65100; border-radius:6px; padding:6px 8px; font-weight:800; font-size:0.82rem; margin-bottom:0.5rem;">⏸️ متوقف في هذا اليوم${carried ? ` — آخر مقرر: ${escapeHtml(carried)}` : ""}</div>`
      : "";
  const sectionButtons = (section, approveLabel) => {
    if (isStoppedToday(section)) {
      return isAdmin
        ? `<button type="button" class="btn btn-danger btn-sm" style="width: 100%;" onclick="cancelTasmeeaStop('${student.id}', '${section}')">↩️ إلغاء التوقف</button>`
        : `<div class="text-muted" style="font-size:0.78rem; text-align:center;">إلغاء التوقف متاح للمدير فقط</div>`;
    }
    return `
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                <button type="button" class="btn btn-success btn-sm" style="flex: 1 1 140px;" onclick="saveTasmeeaSection('${student.id}', '${section}')">${approveLabel}</button>
                <button type="button" class="btn btn-sm" style="flex: 0 0 auto; background:#ef6c00; color:#fff; font-weight:800;" onclick="stopTasmeeaSection('${student.id}', '${section}')">⏸️ متوقف</button>
              </div>
              ${isAdmin ? `<button type="button" class="btn btn-danger btn-sm mt-1" style="width: 100%;" onclick="cancelTasmeeaSection('${student.id}', '${section}')">↩️ إلغاء الاعتماد</button>` : ""}`;
  };

  // المعلم: ثلاث حالات فقط (غير محدد/حاضر/غائب)، ولا يقدر يعدّل حالة سبق تسجيلها
  // (القائمة تُقفَل بعدها). المدير: كل الحالات الأربع دائماً وقابلة للتعديل دوماً
  const isLockedForTeacher = !isAdmin && currentAtt !== "";
  let quickAttOptions;
  if (isAdmin) {
    quickAttOptions = `
    <option value="" ${currentAtt === "" ? "selected" : ""}>— غير محدد —</option>
    <option value="present" ${currentAtt === "present" ? "selected" : ""}>🟢 حاضر</option>
    <option value="late" ${currentAtt === "late" ? "selected" : ""}>🟡 متأخر</option>
    <option value="absent" ${currentAtt === "absent" ? "selected" : ""}>🔴 غائب</option>
    <option value="excused" ${currentAtt === "excused" ? "selected" : ""}>🔵 مستأذن</option>
  `;
  } else {
    quickAttOptions = `
    <option value="" ${currentAtt === "" ? "selected" : ""}>— غير محدد —</option>
    <option value="present" ${currentAtt === "present" ? "selected" : ""}>🟢 حاضر</option>
    <option value="absent" ${currentAtt === "absent" ? "selected" : ""}>🔴 غائب</option>
  `;
    // المعلم مقيَّد باختيار 3 حالات فقط، لكن لو كانت الحالة الفعلية محدَّدة من
    // المدير بقيمة خارج هذه الثلاث (متأخر/مستأذن) يجب أن تظهر له كما هي فعلاً
    if (currentAtt === "late") {
      quickAttOptions += `<option value="late" selected>🟡 متأخر</option>`;
    } else if (currentAtt === "excused") {
      quickAttOptions += `<option value="excused" selected>🔵 مستأذن</option>`;
    }
  }

  return `
    <div class="card mb-3" style="border: 1px solid var(--border-color); border-radius: 8px; overflow: hidden;" id="tasmeea-card-${student.id}">
      
      <!-- شريط الطالب الرئيسي -->
      <div class="card-header flex-between p-3" style="background: var(--bg-soft-panel); cursor: pointer;" onclick="toggleTasmeeaAccordion('${student.id}')">
        <div class="flex-align-gap" style="flex: 1;">
          <span class="avatar-sm" style="background: var(--primary-brown); color:#fff; border-radius:50%; width:30px; height:30px; display:inline-flex; align-items:center; justify-content:center; font-weight:bold; font-size:0.85rem;">
            ${index}
          </span>
          <div>
            <h3 style="margin: 0; font-size: 1.05rem; font-weight:800; color: var(--text-dark);">
              ${escapeHtml(student.name)}
            </h3>
            <small class="text-muted">
              ${isTasmeeaRecordRecited(record) ? '<span style="color:#2e7d32; font-weight:700;">🟢 تم رصد التسميع</span>' : isSaved ? '<span style="color:#8d6e63; font-weight:700;">📝 ملاحظات فقط، لم يُرصد التسميع</span>' : "⚪ لم يُرصد التسميع بعد"}
              ${isAdmin ? '<span class="badge" style="background:#805333; color:#fff; margin-right:4px; font-size:0.72rem;">تعديل المدير</span>' : ""}
            </small>
          </div>
        </div>

        <div class="flex-align-gap" onclick="event.stopPropagation();">
          <select class="form-control" style="width: auto; min-width: 135px; font-weight: 700;" onchange="saveQuickAttendance('${student.id}', this.value)" ${isLockedForTeacher ? 'disabled title="لا يمكن تعديل حالة مسجّلة مسبقاً - متاح لمدير المَجْمَع فقط"' : ""}>
            ${quickAttOptions}
          </select>

          <span id="tasmeea-arrow-${student.id}" style="font-size: 0.9rem; color: var(--primary-brown); margin-right: 0.5rem; transition: transform 0.2s;">
            ▼
          </span>
        </div>
      </div>

      <!-- تفاصيل التسميع وتعديل المقررات المتاحة للمدير والمعلم -->
      <div id="tasmeea-details-${student.id}" style="display: none; padding: 1.25rem; border-top: 1px solid var(--border-color); background: var(--bg-card);">
        <form onsubmit="saveStudentTasmeea(event, '${student.id}')">
          <div class="tasmeea-sections-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1rem;">
            
            <!-- 1. الدرس الجديد -->
            <div class="tasmeea-section-box p-3" style="background: var(--bg-soft-panel); border: 1px solid var(--border-color); border-radius: 8px;">
              <h4 style="font-weight: 800; color: var(--primary-brown); margin-bottom: 0.6rem;">📖 الدرس الجديد</h4>
              ${stoppedBanner("hifz", initialHifz)}
              <div class="form-group mb-2">
                <label style="font-size: 0.82rem;">مقرر اليوم</label>
                <input type="text" class="form-control" name="hifz_surah" value="${escapeHtml(initialHifz)}" ${stopDis("hifz")} placeholder="مثال: البقرة (1-15)">
                ${mushafPickBtnHtml(student.id, "hifz_surah", stopDis("hifz"))}
              </div>
              <div class="form-group mb-2">
                <label style="font-size: 0.82rem;">التقدير</label>
                ${buildRatingSelect(record.hifzRating, "hifz_rating", stopDis("hifz"))}
              </div>
              <div class="form-group mb-2" style="border-top: 2px dashed #ef6c00; background: linear-gradient(135deg, #fff3e0 0%, #ffebee 100%); border-radius: 6px; padding: 0.5rem 0.6rem; margin-top: 0.5rem;">
                <label style="font-size: 0.82rem; color: #d84315; font-weight: 800;">📌 مقرر الغد</label>
                <input type="text" class="form-control" name="next_hifz" value="${escapeHtml(record.nextHifz)}" ${stopDis("hifz")} placeholder="مثال: سورة البقرة (16-30)">
              </div>
              ${sectionButtons("hifz", "✅ اعتماد الدرس الجديد (اليوم والغد)")}
            </div>

            <!-- 2. المراجعة -->
            <div class="tasmeea-section-box p-3" style="background: var(--bg-soft-panel); border: 1px solid var(--border-color); border-radius: 8px;">
              <h4 style="font-weight: 800; color: var(--primary-brown); margin-bottom: 0.6rem;">🔄 المراجعة</h4>
              ${stoppedBanner("murajaa", initialMurajaa)}
              <div class="form-group mb-2">
                <label style="font-size: 0.82rem;">مقرر اليوم</label>
                <input type="text" class="form-control" name="murajaa_surah" value="${escapeHtml(initialMurajaa)}" ${stopDis("murajaa")} placeholder="مثال: سورة يس كاملة">
                ${mushafPickBtnHtml(student.id, "murajaa_surah", stopDis("murajaa"))}
              </div>
              <div class="form-group mb-2">
                <label style="font-size: 0.82rem;">التقدير</label>
                ${buildRatingSelect(record.murajaaRating, "murajaa_rating", stopDis("murajaa"))}
              </div>
              <div class="form-group mb-2" style="border-top: 2px dashed #ef6c00; background: linear-gradient(135deg, #fff3e0 0%, #ffebee 100%); border-radius: 6px; padding: 0.5rem 0.6rem; margin-top: 0.5rem;">
                <label style="font-size: 0.82rem; color: #d84315; font-weight: 800;">📌 مقرر الغد</label>
                <input type="text" class="form-control" name="next_murajaa" value="${escapeHtml(record.nextMurajaa)}" ${stopDis("murajaa")} placeholder="مثال: سورة الكهف كاملة">
              </div>
              ${sectionButtons("murajaa", "✅ اعتماد المراجعة (اليوم والغد)")}
            </div>

            <!-- 3. التلاوة -->
            <div class="tasmeea-section-box p-3" style="background: var(--bg-soft-panel); border: 1px solid var(--border-color); border-radius: 8px;">
              <h4 style="font-weight: 800; color: var(--primary-brown); margin-bottom: 0.6rem;">🎧 التلاوة</h4>
              ${stoppedBanner("tilawa", initialTilawa)}
              <div class="form-group mb-2">
                <label style="font-size: 0.82rem;">مقرر اليوم</label>
                <input type="text" class="form-control" name="tilawa_surah" value="${escapeHtml(initialTilawa)}" ${stopDis("tilawa")} placeholder="مثال: آل عمران (1-20)">
                ${mushafPickBtnHtml(student.id, "tilawa_surah", stopDis("tilawa"))}
              </div>
              <div class="form-group mb-2">
                <label style="font-size: 0.82rem;">التقدير</label>
                ${buildRatingSelect(record.tilawaRating, "tilawa_rating", stopDis("tilawa"))}
              </div>
              <div class="form-group mb-2" style="border-top: 2px dashed #ef6c00; background: linear-gradient(135deg, #fff3e0 0%, #ffebee 100%); border-radius: 6px; padding: 0.5rem 0.6rem; margin-top: 0.5rem;">
                <label style="font-size: 0.82rem; color: #d84315; font-weight: 800;">📌 مقرر الغد</label>
                <input type="text" class="form-control" name="next_tilawa" value="${escapeHtml(record.nextTilawa)}" ${stopDis("tilawa")} placeholder="مثال: سورة النساء (1-10)">
              </div>
              ${sectionButtons("tilawa", "✅ اعتماد التلاوة (اليوم والغد)")}
            </div>

          </div>

          <!-- الملاحظات -->
          <div class="form-row mt-3">
            <div class="form-group flex-1">
              <label style="font-size: 0.85rem; font-weight: 700;">💬 توجيه وملاحظة للطالب وولي الأمر:</label>
              <input type="text" class="form-control" name="student_notes" value="${escapeHtml(record.studentNotes)}" placeholder="أحسنت الترتيل، يُرجى التركيز على الغنة...">
            </div>
            <div class="form-group flex-1">
              <label style="font-size: 0.85rem; font-weight: 700; color: var(--primary-brown);">📝 ملاحظة موجهة للإدارة:</label>
              <input type="text" class="form-control" name="admin_notes" value="${escapeHtml(record.adminNotes)}" placeholder="اكتب ملاحظة خاصة موجهة للمدير بخصوص الطالب...">
            </div>
          </div>

          <!-- زر الحفظ والاعتماد -->
          <div class="mt-3 text-left" style="display: flex; justify-content: flex-end;">
            <div style="text-align: left;">
              <button type="submit" class="btn btn-primary">💾 حفظ الملاحظات</button>
              <div class="text-muted" style="font-size: 0.75rem; margin-top: 4px;">يحفظ الملاحظات وما عدّلته بيدك فقط. لاعتماد قسم استخدم زر «اعتماد» الخاص به.</div>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
}

function toggleTasmeeaAccordion(studentId) {
  const details = document.getElementById(`tasmeea-details-${studentId}`);
  const arrow = document.getElementById(`tasmeea-arrow-${studentId}`);
  if (!details) return;

  const isHidden =
    details.style.display === "none" || details.style.display === "";

  // فتح طالب يُغلق شريط الطالب المفتوح قبله (ما كُتب فيه يبقى محفوظاً في مكانه ولا يُمسح)
  if (isHidden) {
    document
      .querySelectorAll('#tasmeea-students-container [id^="tasmeea-details-"]')
      .forEach((other) => {
        if (other === details || other.style.display !== "block") return;
        other.style.display = "none";
        const otherArrow = document.getElementById(
          other.id.replace("tasmeea-details-", "tasmeea-arrow-"),
        );
        if (otherArrow) otherArrow.textContent = "▼";
      });
  }

  details.style.display = isHidden ? "block" : "none";
  if (arrow) {
    arrow.textContent = isHidden ? "▲" : "▼";
  }
}

// التحضير السريع: تفعيل تغييب غير المحضرين تلقائياً فور تحضير أول طالب
function saveQuickAttendance(studentId, status) {
  const dateVal = document.getElementById("tasmeea-date-select")?.value;
  const circleId = document.getElementById("tasmeea-circle-select")?.value;

  if (!dateVal) {
    alert("⚠️ يرجى تحديد التاريخ أولاً");
    return;
  }

  const user = window.currentUser;
  const isTeacher = user && user.role === "teacher";
  const isAdmin = user && user.role === "admin";

  const recordId = `att_${studentId}_${dateVal}`;
  if (!window.appStore.attendance) window.appStore.attendance = [];

  let record = window.appStore.attendance.find((a) => a.id === recordId);

  if (isTeacher) {
    if (status !== "" && status !== "present" && status !== "absent") {
      alert("⚠️ المعلم يقدر يسجّل فقط (حاضر) أو (غائب).");
      renderTasmeeaStudents();
      return;
    }
    if (record && record.status && record.status !== "") {
      alert(
        "⚠️ لا يمكن تعديل حالة حضور مسجّلة مسبقاً - هذا متاح لمدير المَجْمَع فقط.",
      );
      renderTasmeeaStudents();
      return;
    }
  }

  if (
    record &&
    typeof record.status !== "undefined" &&
    record.status !== status &&
    typeof window.logAttendanceHistorySnapshot === "function"
  ) {
    window.logAttendanceHistorySnapshot(record, user);
  }

  if (!record) {
    record = {
      id: recordId,
      studentId: studentId,
      circleId: circleId || "",
      date: dateVal,
      status: status,
      notes: isTeacher ? "تحضير المعلم" : "تحضير الإدارة",
      updatedBy: isTeacher ? "teacher" : "admin",
      createdAt: Date.now(),
    };
    window.appStore.attendance.push(record);
  } else {
    record.status = status;
    if (circleId) record.circleId = circleId;
    record.updatedBy = isTeacher ? "teacher" : "admin";
  }

  if (typeof saveToCloud === "function") {
    // الحالة فقط، لا نسخة الجوال كاملة ولا الملاحظة الافتراضية (حتى لا تُمسح ملاحظة المدير)
    const attPatch = {
      id: record.id,
      studentId: record.studentId,
      circleId: record.circleId,
      date: record.date,
      status: record.status,
      updatedBy: record.updatedBy,
    };
    saveToCloud("attendance", record.id, attPatch);
  }

  if (typeof saveLocalStore === "function") saveLocalStore();

  // تحديث فوري لكروت التسميع ليظهر التغييب التلقائي لبقية الطلاب مباشرة
  renderTasmeeaStudents();

  if (typeof window.logTeacherActivity === "function") {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === studentId,
    );
    const stuName = student ? student.name : "طالب";
    const statusText =
      status === "present"
        ? "حاضر 🟢"
        : status === "late"
          ? "متأخر 🟡"
          : status === "absent"
            ? "غائب 🔴"
            : status === "excused"
              ? "مستأذن 🔵"
              : "إلغاء التحضير";

    const actorTitle = isAdmin ? "المدير" : "المعلم";
    window.logTeacherActivity(
      "تحضير سريع",
      `رصد حضور الطالب (${stuName}) كـ (${statusText}) بواسطة (${actorTitle})`,
      user?.name || actorTitle,
      getCircleNameTasmeea(circleId),
    );
  }
}

// اعتماد قسم واحد فقط
function saveTasmeeaSection(studentId, section) {
  const dateVal = document.getElementById("tasmeea-date-select")?.value;
  const circleId = document.getElementById("tasmeea-circle-select")?.value;

  if (!dateVal || !circleId) {
    alert("⚠️ يرجى التأكد من اختيار الحلقة والتاريخ أولاً.");
    return;
  }

  const detailsEl = document.getElementById(`tasmeea-details-${studentId}`);
  if (!detailsEl) return;

  const fieldMap = {
    hifz: {
      surahField: "hifz_surah",
      ratingField: "hifz_rating",
      nextField: "next_hifz",
      recordSurah: "hifzSurah",
      recordRating: "hifzRating",
      recordNext: "nextHifz",
      recordOrder: "hifzOrderAt",
      label: "الدرس الجديد",
    },
    murajaa: {
      surahField: "murajaa_surah",
      ratingField: "murajaa_rating",
      nextField: "next_murajaa",
      recordSurah: "murajaaSurah",
      recordRating: "murajaaRating",
      recordNext: "nextMurajaa",
      recordOrder: "murajaaOrderAt",
      label: "المراجعة",
    },
    tilawa: {
      surahField: "tilawa_surah",
      ratingField: "tilawa_rating",
      nextField: "next_tilawa",
      recordSurah: "tilawaSurah",
      recordRating: "tilawaRating",
      recordNext: "nextTilawa",
      recordOrder: "tilawaOrderAt",
      label: "التلاوة",
    },
  };
  const cfg = fieldMap[section];
  if (!cfg) return;

  const surahVal = (
    detailsEl.querySelector(`[name="${cfg.surahField}"]`)?.value || ""
  ).trim();
  const ratingVal =
    detailsEl.querySelector(`[name="${cfg.ratingField}"]`)?.value || "";
  const nextVal = (
    detailsEl.querySelector(`[name="${cfg.nextField}"]`)?.value || ""
  ).trim();

  if (!surahVal && !ratingVal && !nextVal) {
    alert(
      `⚠️ يرجى تعبئة مقرر اليوم أو الغد الخاص بـ (${cfg.label}) قبل الاعتماد.`,
    );
    return;
  }

  const user = window.currentUser;
  const isAdmin = user && user.role === "admin";
  const recordId = `tasm_${studentId}_${dateVal}`;

  if (!window.appStore.tasmeea) window.appStore.tasmeea = [];
  const stoppedRecord = window.appStore.tasmeea.find((t) => t.id === recordId);
  const stopField = window.TASMEEA_SECTION_FIELDS[section].stopped;
  if (stoppedRecord && stoppedRecord[stopField] === true) {
    // القسم مسجّل "متوقف" اليوم: إلغاء التوقف للمدير فقط
    if (!isAdmin) {
      alert(
        `⚠️ (${cfg.label}) مسجّل متوقف في هذا اليوم، وإلغاء التوقف متاح للمدير فقط.`,
      );
      return;
    }
    if (
      !confirm(
        `(${cfg.label}) مسجّل متوقف في هذا اليوم.\nهل تريد إلغاء التوقف واعتماد المقرر؟`,
      )
    )
      return;
    stoppedRecord[stopField] = false;
  }

  let record = window.appStore.tasmeea.find((t) => t.id === recordId);
  if (!record) {
    record = {
      id: recordId,
      studentId: studentId,
      circleId: circleId,
      date: dateVal,
      hifzSurah: "",
      hifzRating: "",
      murajaaSurah: "",
      murajaaRating: "",
      tilawaSurah: "",
      tilawaRating: "",
      rating: "",
      studentNotes: "",
      adminNotes: "",
      nextHifz: "",
      nextMurajaa: "",
      nextTilawa: "",
    };
    window.appStore.tasmeea.push(record);
  }

  record[cfg.recordSurah] = surahVal;
  record[cfg.recordRating] = ratingVal;
  record[cfg.recordNext] = nextVal;

  if (surahVal) {
    if (!record[cfg.recordOrder]) record[cfg.recordOrder] = Date.now();
  } else {
    record[cfg.recordOrder] = null;
  }
  record.rating =
    record.hifzRating || record.murajaaRating || record.tilawaRating || "ممتاز";
  record.updatedBy = isAdmin ? "admin" : "teacher";
  record.updatedAt = Date.now();

  if (typeof saveToCloud === "function") {
    saveToCloud("tasmeea", record.id, tasmeeaSectionPatch(record, section));
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  if (typeof window.logTeacherActivity === "function") {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === studentId,
    );
    const stuName = student ? student.name : "طالب";
    const actorTitle = isAdmin ? "المدير" : "المعلم";
    window.logTeacherActivity(
      `اعتماد ${cfg.label}`,
      `تم اعتماد (${cfg.label}) للطالب (${stuName}) - اليوم: ${surahVal || "—"} (${ratingVal || "—"}) | الغد: ${nextVal || "—"} بواسطة (${actorTitle})`,
      user?.name || actorTitle,
      getCircleNameTasmeea(circleId),
    );
  }

  markTasmeeaFieldsClean(studentId, [
    cfg.surahField,
    cfg.ratingField,
    cfg.nextField,
  ]);
  alert(`✅ تم اعتماد (${cfg.label}) لليوم والغد بنجاح!`);
  renderTasmeeaStudents();
}

// إلغاء اعتماد قسم مُعتمد سابقاً
function cancelTasmeeaSection(studentId, section) {
  const user = window.currentUser;
  if (!user || user.role !== "admin") {
    alert("⚠️ إلغاء الاعتماد متاح للمدير فقط.");
    return;
  }

  const dateVal = document.getElementById("tasmeea-date-select")?.value;
  const circleId = document.getElementById("tasmeea-circle-select")?.value;
  if (!dateVal || !circleId) return;

  const fieldMap = {
    hifz: {
      recordSurah: "hifzSurah",
      recordRating: "hifzRating",
      recordNext: "nextHifz",
      recordOrder: "hifzOrderAt",
      label: "الدرس الجديد",
    },
    murajaa: {
      recordSurah: "murajaaSurah",
      recordRating: "murajaaRating",
      recordNext: "nextMurajaa",
      recordOrder: "murajaaOrderAt",
      label: "المراجعة",
    },
    tilawa: {
      recordSurah: "tilawaSurah",
      recordRating: "tilawaRating",
      recordNext: "nextTilawa",
      recordOrder: "tilawaOrderAt",
      label: "التلاوة",
    },
  };
  const cfg = fieldMap[section];
  if (!cfg) return;

  const recordId = `tasm_${studentId}_${dateVal}`;
  const record = (window.appStore.tasmeea || []).find((t) => t.id === recordId);
  if (!record) {
    alert("⚠️ لا يوجد اعتماد مسجّل لهذا القسم أصلاً.");
    return;
  }

  if (!confirm(`هل أنت متأكد من إلغاء اعتماد (${cfg.label}) لهذا الطالب؟`))
    return;

  record[cfg.recordSurah] = "";
  record[cfg.recordRating] = "";
  record[cfg.recordNext] = "";
  record[cfg.recordOrder] = null;
  record.rating =
    record.hifzRating || record.murajaaRating || record.tilawaRating || "";
  record.updatedBy = "admin";
  record.updatedAt = Date.now();

  if (typeof saveToCloud === "function") {
    saveToCloud("tasmeea", record.id, tasmeeaSectionPatch(record, section));
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  if (typeof window.logTeacherActivity === "function") {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === studentId,
    );
    const stuName = student ? student.name : "طالب";
    window.logTeacherActivity(
      `إلغاء اعتماد ${cfg.label}`,
      `تم إلغاء اعتماد (${cfg.label}) للطالب (${stuName}) بواسطة (المدير)`,
      user?.name || "المدير",
      getCircleNameTasmeea(circleId),
    );
  }

  markTasmeeaFieldsClean(studentId, [
    `${section}_surah`,
    `${section}_rating`,
    `next_${section}`,
  ]);
  alert(`↩️ تم إلغاء اعتماد (${cfg.label}) بنجاح.`);
  renderTasmeeaStudents();
}

// زر "متوقف" لقسم واحد في هذا اليوم فقط (المعلم أو المدير): لا يُكتب أي نص في خانة الدرس،
// فيبقى آخر درس حقيقي هو المقرر ويُرحَّل كما هو، ولا يظهر التوقف في تقرير البداية والنهاية،
// ويظهر لولي الأمر "متوقف" مع آخر مقرر. لا يمنع التميز. إلغاؤه للمدير فقط
function stopTasmeeaSection(studentId, section) {
  const dateVal = document.getElementById("tasmeea-date-select")?.value;
  const circleId = document.getElementById("tasmeea-circle-select")?.value;
  if (!dateVal || !circleId) {
    alert("⚠️ يرجى التأكد من اختيار الحلقة والتاريخ أولاً.");
    return;
  }
  const cfg = window.TASMEEA_SECTION_FIELDS[section];
  if (!cfg) return;

  const user = window.currentUser;
  const isAdmin = user && user.role === "admin";
  const recordId = `tasm_${studentId}_${dateVal}`;
  if (!window.appStore.tasmeea) window.appStore.tasmeea = [];
  let record = window.appStore.tasmeea.find((t) => t.id === recordId);

  if (record && record[cfg.stopped] === true) {
    alert(`ℹ️ (${cfg.label}) مسجّل متوقف في هذا اليوم مسبقاً.`);
    return;
  }

  const hasApproval =
    record &&
    ((record[cfg.surah] && !isTasmeeaStopText(record[cfg.surah])) ||
      record[cfg.rating] ||
      record[cfg.next]);
  if (hasApproval) {
    // المعلم لا يلغي اعتماداً سابقاً (إلغاء الاعتماد للمدير فقط)
    if (!isAdmin) {
      alert(
        `⚠️ (${cfg.label}) معتمد في هذا اليوم، ولا يمكن تحويله إلى متوقف إلا من المدير.`,
      );
      return;
    }
    if (
      !confirm(
        `(${cfg.label}) معتمد في هذا اليوم.\nتسجيله متوقفاً يلغي اعتماد اليوم لهذا القسم. متابعة؟`,
      )
    )
      return;
  } else if (
    !confirm(`تسجيل (${cfg.label}) متوقفاً لهذا الطالب في هذا اليوم؟`)
  ) {
    return;
  }

  if (!record) {
    record = {
      id: recordId,
      studentId: studentId,
      circleId: circleId,
      date: dateVal,
      hifzSurah: "",
      hifzRating: "",
      murajaaSurah: "",
      murajaaRating: "",
      tilawaSurah: "",
      tilawaRating: "",
      rating: "",
      studentNotes: "",
      adminNotes: "",
      nextHifz: "",
      nextMurajaa: "",
      nextTilawa: "",
    };
    window.appStore.tasmeea.push(record);
  }

  record[cfg.surah] = "";
  record[cfg.rating] = "";
  record[cfg.next] = "";
  record[cfg.order] = null;
  record[cfg.stopped] = true;
  record.rating =
    record.hifzRating || record.murajaaRating || record.tilawaRating || "";
  record.updatedBy = isAdmin ? "admin" : "teacher";
  record.updatedAt = Date.now();

  if (typeof saveToCloud === "function") {
    saveToCloud("tasmeea", record.id, tasmeeaSectionPatch(record, section));
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  if (typeof window.logTeacherActivity === "function") {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === studentId,
    );
    const stuName = student ? student.name : "طالب";
    const actorTitle = isAdmin ? "المدير" : "المعلم";
    window.logTeacherActivity(
      `توقف ${cfg.label}`,
      `تم تسجيل (${cfg.label}) متوقفاً للطالب (${stuName}) بواسطة (${actorTitle})`,
      user?.name || actorTitle,
      getCircleNameTasmeea(circleId),
    );
  }

  markTasmeeaFieldsClean(studentId, [
    `${section}_surah`,
    `${section}_rating`,
    `next_${section}`,
  ]);
  alert(`⏸️ تم تسجيل (${cfg.label}) متوقفاً لهذا اليوم.`);
  renderTasmeeaStudents();
}

// إلغاء التوقف (للمدير فقط)
function cancelTasmeeaStop(studentId, section) {
  const user = window.currentUser;
  if (!user || user.role !== "admin") {
    alert("⚠️ إلغاء التوقف متاح للمدير فقط.");
    return;
  }
  const dateVal = document.getElementById("tasmeea-date-select")?.value;
  const circleId = document.getElementById("tasmeea-circle-select")?.value;
  if (!dateVal || !circleId) return;
  const cfg = window.TASMEEA_SECTION_FIELDS[section];
  if (!cfg) return;

  const record = (window.appStore.tasmeea || []).find(
    (t) => t.id === `tasm_${studentId}_${dateVal}`,
  );
  if (!record || record[cfg.stopped] !== true) {
    alert("⚠️ هذا القسم غير مسجّل متوقفاً في هذا اليوم.");
    return;
  }
  if (!confirm(`هل أنت متأكد من إلغاء توقف (${cfg.label}) لهذا الطالب؟`))
    return;

  record[cfg.stopped] = false;
  record.updatedBy = "admin";
  record.updatedAt = Date.now();
  if (typeof saveToCloud === "function") {
    saveToCloud("tasmeea", record.id, tasmeeaSectionPatch(record, section));
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  if (typeof window.logTeacherActivity === "function") {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === studentId,
    );
    window.logTeacherActivity(
      `إلغاء توقف ${cfg.label}`,
      `تم إلغاء توقف (${cfg.label}) للطالب (${student ? student.name : "طالب"}) بواسطة (المدير)`,
      user?.name || "المدير",
      getCircleNameTasmeea(circleId),
    );
  }
  alert(`↩️ تم إلغاء توقف (${cfg.label}).`);
  renderTasmeeaStudents();
}

// حفظ واعتماد التسميع وترحيل المقررات مع توثيق العملية
function saveStudentTasmeea(e, studentId) {
  e.preventDefault();
  const form = e.target;
  const dateVal = document.getElementById("tasmeea-date-select")?.value;
  const circleId = document.getElementById("tasmeea-circle-select")?.value;

  if (!dateVal || !circleId) {
    alert("⚠️ يرجى التأكد من اختيار الحلقة والتاريخ أولاً.");
    return;
  }

  const user = window.currentUser;
  const isAdmin = user && user.role === "admin";
  const recordId = `tasm_${studentId}_${dateVal}`;

  if (!window.appStore.tasmeea) window.appStore.tasmeea = [];
  const existingIndex = window.appStore.tasmeea.findIndex(
    (t) => t.id === recordId,
  );
  const oldRecord =
    existingIndex > -1 ? window.appStore.tasmeea[existingIndex] : null;
  const previousAdminNotes = oldRecord ? oldRecord.adminNotes || "" : "";

  const record = oldRecord
    ? { ...oldRecord }
    : {
        id: recordId,
        studentId: studentId,
        circleId: circleId,
        date: dateVal,
        hifzSurah: "",
        hifzRating: "",
        murajaaSurah: "",
        murajaaRating: "",
        tilawaSurah: "",
        tilawaRating: "",
        rating: "",
        studentNotes: "",
        adminNotes: "",
        nextHifz: "",
        nextMurajaa: "",
        nextTilawa: "",
      };

  // الملاحظات تُحفظ دائماً. والأقسام: فقط ما عدّله المعلم بيده (المقرر المرحَّل الذي لم يلمسه لا
  // يُعتمد)، والقسم المتوقف يبقى كما هو. ولا يُضاف تقدير "ممتاز" تلقائياً
  const patch = {
    id: recordId,
    studentId: studentId,
    circleId: circleId,
    date: dateVal,
    updatedBy: isAdmin ? "admin" : "teacher",
  };
  // الملاحظتان: تُرسلان فقط إن عُدّلتا، حتى لا تُمسح ملاحظة كتبها غيره ولم تصل لهذا الجوال
  [
    ["student_notes", "studentNotes"],
    ["admin_notes", "adminNotes"],
  ].forEach(([name, field]) => {
    const el = form.elements[name];
    if (!el) return;
    const val = el.value.trim();
    if (isFormFieldEdited(el)) {
      patch[field] = val;
      record[field] = val;
    }
  });
  const approvedLabels = [];
  Object.keys(window.TASMEEA_SECTION_FIELDS).forEach((section) => {
    const f = window.TASMEEA_SECTION_FIELDS[section];
    if (record[f.stopped] === true) return;
    const els = [`${section}_surah`, `${section}_rating`, `next_${section}`]
      .map((n) => form.elements[n])
      .filter(Boolean);
    const edited = els.some((el) => !el.disabled && isFormFieldEdited(el));
    if (!edited) return;
    const surah = form.elements[`${section}_surah`]?.value.trim() || "";
    const rating = form.elements[`${section}_rating`]?.value || "";
    const next = form.elements[`next_${section}`]?.value.trim() || "";
    const orderAt = !surah
      ? null
      : record[f.surah] && record[f.order]
        ? record[f.order]
        : Date.now();
    record[f.surah] = patch[f.surah] = surah;
    record[f.rating] = patch[f.rating] = rating;
    record[f.next] = patch[f.next] = next;
    record[f.order] = patch[f.order] = orderAt;
    approvedLabels.push(f.label);
  });
  record.updatedBy = patch.updatedBy;
  if (approvedLabels.length) {
    record.rating = patch.rating =
      record.hifzRating || record.murajaaRating || record.tilawaRating || "";
  }

  if (existingIndex > -1) {
    window.appStore.tasmeea[existingIndex] = record;
  } else {
    window.appStore.tasmeea.push(record);
  }

  if (typeof saveToCloud === "function") {
    // السجل الموجود: تُرسل الحقول التي تغيّرت فقط، حتى لا تُكتب نسخة الجوال القديمة فوق ما اعتمده
    // غيره لنفس الطالب في نفس اليوم
    saveToCloud("tasmeea", recordId, patch);
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  if (typeof window.logTeacherActivity === "function") {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === studentId,
    );
    const stuName = student ? student.name : "طالب";
    if (approvedLabels.length) {
      const actionName = isAdmin ? "تعديل مقرر (إدارة)" : "رصد تسميع";
      window.logTeacherActivity(
        actionName,
        `رصد وتحديث مقرر الطالب (${stuName}) - حفظ: ${record.hifzSurah || "—"} (${record.hifzRating || "—"}) | مراجعة: ${record.murajaaSurah || "—"} | تلاوة: ${record.tilawaSurah || "—"}`,
        user?.name || actionName,
        getCircleNameTasmeea(circleId),
      );
    } else {
      window.logTeacherActivity(
        "حفظ ملاحظات",
        `حفظ ملاحظات الطالب (${stuName}) دون اعتماد أي قسم`,
        user?.name || (isAdmin ? "المدير" : "المعلم"),
        getCircleNameTasmeea(circleId),
      );
    }
  }

  if (
    record.adminNotes &&
    record.adminNotes !== previousAdminNotes &&
    typeof window.sendAdminPushNotification === "function"
  ) {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === studentId,
    );
    const stuName = student ? student.name : "طالب";
    window.sendAdminPushNotification(
      "📝 ملاحظة معلم جديدة",
      `ملاحظة من المعلم بخصوص الطالب (${stuName}): ${record.adminNotes}`,
    );
  }

  markTasmeeaFieldsClean(studentId);
  alert(
    approvedLabels.length
      ? `✅ تم حفظ الملاحظات، واعتماد: ${approvedLabels.join("، ")}.`
      : "✅ تم حفظ الملاحظات.\n(لم يُعتمد أي قسم — لاعتماد الحفظ أو المراجعة أو التلاوة استخدم زر «اعتماد» الخاص بكل قسم)",
  );
  renderTasmeeaStudents();
}

// ==========================================================================
// المصحف (تجريبي، للمدير فقط): تحديد مقرر اليوم بتحديد الآيات من المصحف مباشرة.
// النص بالرسم العثماني من خدمة api.alquran.cloud (ترقيم صفحات مصحف المدينة 604)، يُحمَّل صفحةً
// صفحة عند الفتح فقط. لا يكتب أي شيء في قاعدة البيانات: زر الاعتماد يملأ خانة "مقرر اليوم"
// فقط، ثم يعتمد المدير القسم بزره المعتاد
// ==========================================================================
const MUSHAF_SURAHS =
  "الفاتحة|البقرة|آل عمران|النساء|المائدة|الأنعام|الأعراف|الأنفال|التوبة|يونس|هود|يوسف|الرعد|إبراهيم|الحجر|النحل|الإسراء|الكهف|مريم|طه|الأنبياء|الحج|المؤمنون|النور|الفرقان|الشعراء|النمل|القصص|العنكبوت|الروم|لقمان|السجدة|الأحزاب|سبأ|فاطر|يس|الصافات|ص|الزمر|غافر|فصلت|الشورى|الزخرف|الدخان|الجاثية|الأحقاف|محمد|الفتح|الحجرات|ق|الذاريات|الطور|النجم|القمر|الرحمن|الواقعة|الحديد|المجادلة|الحشر|الممتحنة|الصف|الجمعة|المنافقون|التغابن|الطلاق|التحريم|الملك|القلم|الحاقة|المعارج|نوح|الجن|المزمل|المدثر|القيامة|الإنسان|المرسلات|النبأ|النازعات|عبس|التكوير|الانفطار|المطففين|الانشقاق|البروج|الطارق|الأعلى|الغاشية|الفجر|البلد|الشمس|الليل|الضحى|الشرح|التين|العلق|القدر|البينة|الزلزلة|العاديات|القارعة|التكاثر|العصر|الهمزة|الفيل|قريش|الماعون|الكوثر|الكافرون|النصر|المسد|الإخلاص|الفلق|الناس".split(
    "|",
  );
const MUSHAF_START_PAGES = [
  1, 2, 50, 77, 106, 128, 151, 177, 187, 208, 221, 235, 249, 255, 262, 267,
  282, 293, 305, 312, 322, 332, 342, 350, 359, 367, 377, 385, 396, 404, 411,
  415, 418, 428, 434, 440, 446, 453, 458, 467, 477, 483, 489, 496, 499, 502,
  507, 511, 515, 518, 520, 523, 526, 528, 531, 534, 537, 542, 545, 549, 551,
  553, 554, 556, 558, 560, 562, 564, 566, 568, 570, 572, 574, 575, 577, 578,
  580, 582, 583, 585, 586, 587, 587, 589, 590, 591, 591, 592, 593, 594, 595,
  595, 596, 596, 597, 597, 598, 598, 599, 599, 600, 600, 601, 601, 601, 602,
  602, 602, 603, 603, 603, 604, 604, 604,
];
const MUSHAF_API = "https://api.alquran.cloud/v1";
const mushafPageCache = new Map();
let mushafCtx = null;
let mushafLastPage = 1;

function mushafArNum(n) {
  return String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
}

function mushafNorm(t) {
  return String(t || "")
    .replace(/[\u064B-\u0652\u0670\u0640\u06E1-\u06ED]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

// "البقرة (1-5)" أو "سورة البقرة (7)" → {surah, from, to}
function mushafParse(value) {
  const m = String(value || "").match(
    /^\s*(?:سورة\s+)?(.+?)\s*\(\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*\)\s*$/,
  );
  if (!m) return null;
  const idx = MUSHAF_SURAHS.findIndex((n) => mushafNorm(n) === mushafNorm(m[1]));
  if (idx < 0) return null;
  const a = parseInt(m[2], 10);
  const b = m[3] ? parseInt(m[3], 10) : a;
  if (!(a > 0) || !(b > 0)) return null;
  return { surah: idx + 1, from: Math.min(a, b), to: Math.max(a, b), done: true };
}

window.mushafPickBtnHtml = function (studentId, fieldName, disabledAttr) {
  if (window.currentUser?.role !== window.ROLES.ADMIN) return "";
  return `<button type="button" class="btn btn-sm btn-outline-brown no-print" style="font-size:0.78rem; padding:2px 10px; margin-top:4px;" ${disabledAttr || ""} onclick="openMushafPicker('${escapeHtml(String(studentId))}', '${fieldName}')">📖 من المصحف <span style="background:#c9a24a; color:#fff; border-radius:6px; padding:0 5px; font-size:0.68rem;">تجريبي</span></button>`;
};

function mushafEnsureAssets() {
  if (!document.getElementById("mushaf-font")) {
    const l = document.createElement("link");
    l.id = "mushaf-font";
    l.rel = "stylesheet";
    l.href =
      "https://fonts.googleapis.com/css2?family=Amiri+Quran&display=swap";
    document.head.appendChild(l);
  }
  if (document.getElementById("mushaf-style")) return;
  const st = document.createElement("style");
  st.id = "mushaf-style";
  st.textContent = `
#mushaf-overlay{position:fixed;inset:0;z-index:10050;background:#f4efe4;display:none;flex-direction:column;direction:rtl;font-family:'IBM Plex Sans Arabic','Tajawal',sans-serif}
#mushaf-overlay.open{display:flex}
.mushaf-bar{display:flex;align-items:center;gap:10px;padding:10px 14px;background:#fff;border-bottom:1px solid #e6dcc6}
.mushaf-bar b{display:block;font-size:15px;color:#1d3a47}
.mushaf-bar small{color:#7a6f5c;font-size:12px}
.mushaf-x{width:38px;height:38px;border-radius:11px;border:none;background:#f2eee5;font-size:18px;cursor:pointer}
.mushaf-chip{margin-inline-start:auto;background:#f6ebcf;color:#8a6a1c;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;white-space:nowrap}
.mushaf-nav{display:flex;gap:6px;align-items:center;padding:8px 14px;flex-wrap:wrap}
.mushaf-nav select,.mushaf-nav input{border:1px solid #ddd2bb;border-radius:10px;padding:6px 8px;font:inherit;background:#fff}
.mushaf-nav input{width:70px;text-align:center}
.mushaf-nav button{border:1px solid #ddd2bb;background:#fff;border-radius:10px;padding:6px 12px;font:inherit;font-weight:700;cursor:pointer}
.mushaf-scroll{flex:1;overflow:auto;padding:4px 12px 12px}
.mushaf-page{max-width:760px;margin:0 auto;background:#fffdf7;border:1px solid #e9dcb8;border-radius:16px;box-shadow:0 8px 24px rgba(13,37,54,.07);padding:14px 16px;position:relative}
.mushaf-page::before{content:"";position:absolute;inset:6px;border:1.5px solid #e2cf9c;border-radius:12px;pointer-events:none}
.mushaf-ph{display:flex;justify-content:space-between;font-size:12px;color:#8a7440;font-weight:700;padding:0 6px}
.mushaf-sura{margin:10px 4px 6px;text-align:center;background:linear-gradient(90deg,#f3e6c3,#fbf3dd,#f3e6c3);border:1px solid #dcc58a;border-radius:10px;padding:4px;font-family:'Amiri Quran','Amiri',serif;font-size:20px;color:#5d4a17}
.mushaf-basm{text-align:center;font-family:'Amiri Quran','Amiri',serif;font-size:20px;color:#2b2414;margin-bottom:2px}
.mushaf-q{font-family:'Amiri Quran','Amiri',serif;font-size:22px;line-height:2.3;text-align:justify;color:#1f1a10;padding:0 6px}
.mushaf-ayah{cursor:pointer;border-radius:6px;-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 1px}
.mushaf-ayah:hover{background:rgba(14,107,122,.07)}
.mushaf-ayah.sel{background:rgba(201,162,74,.30)}
.mushaf-ayah.is-start::before{content:"بداية";font-family:'IBM Plex Sans Arabic',sans-serif;font-size:10px;font-weight:700;color:#fff;background:#0e6b7a;border-radius:6px;padding:0 5px;line-height:16px;vertical-align:super;margin:0 2px}
.mushaf-ayah.is-end::after{content:"نهاية";font-family:'IBM Plex Sans Arabic',sans-serif;font-size:10px;font-weight:700;color:#fff;background:#0e6b7a;border-radius:6px;padding:0 5px;line-height:16px;vertical-align:super;margin:0 2px}
.mushaf-n{color:#9a7a26;font-size:.8em;white-space:nowrap}
.mushaf-msg{text-align:center;padding:40px 10px;color:#6b6355;font-weight:700}
.mushaf-sheet{background:#fff;border-radius:20px 20px 0 0;box-shadow:0 -10px 30px rgba(13,37,54,.12);padding:12px 14px 14px}
.mushaf-selbox{display:flex;justify-content:space-between;align-items:center;gap:8px;background:#f4f9fa;border:1.5px solid #cfe5ea;border-radius:14px;padding:8px 12px}
.mushaf-selbox b{font-size:15px;color:#0e6b7a}
.mushaf-count{background:#e7f0fb;color:#1f5fa8;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;white-space:nowrap}
.mushaf-acts{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.mushaf-acts button{flex:1;min-width:120px;border-radius:14px;padding:11px 8px;font:inherit;font-weight:800;cursor:pointer;border:1.5px solid #d6e4e8;background:#fff;color:#0e4f5c}
.mushaf-acts .go{background:linear-gradient(135deg,#12808f,#0d5566);color:#fff;border:none}
.mushaf-acts .go:disabled{opacity:.45;cursor:not-allowed}
.mushaf-unbig{display:none}
#mushaf-overlay.big .mushaf-nav,#mushaf-overlay.big .mushaf-sheet,#mushaf-overlay.big .mushaf-bar{display:none}
#mushaf-overlay.big .mushaf-q{font-size:34px;line-height:2.4}
#mushaf-overlay.big .mushaf-sura,#mushaf-overlay.big .mushaf-basm{font-size:30px}
#mushaf-overlay.big .mushaf-page{max-width:1100px}
#mushaf-overlay.big .mushaf-unbig{display:block;position:fixed;top:12px;left:12px;z-index:2;border:none;border-radius:12px;background:#0d5566;color:#fff;font:inherit;font-weight:800;padding:8px 14px;cursor:pointer}
@media print{#mushaf-overlay{display:none!important}}
`;
  document.head.appendChild(st);
}

function mushafBuildOverlay() {
  let ov = document.getElementById("mushaf-overlay");
  if (ov) return ov;
  ov = document.createElement("div");
  ov.id = "mushaf-overlay";
  const opts = MUSHAF_SURAHS.map(
    (n, i) => `<option value="${i + 1}">${mushafArNum(i + 1)}. ${n}</option>`,
  ).join("");
  ov.innerHTML = `
    <div class="mushaf-bar">
      <button type="button" class="mushaf-x" title="إغلاق" onclick="closeMushafPicker()">✕</button>
      <div><b id="mushaf-title">المصحف</b><small id="mushaf-sub">اضغط أول آية ثم آخر آية</small></div>
      <span class="mushaf-chip">تجريبي</span>
    </div>
    <div class="mushaf-nav">
      <select id="mushaf-surah" onchange="mushafGo(MUSHAF_START_PAGES[this.value - 1])">${opts}</select>
      <button type="button" onclick="mushafGo((mushafCtx ? mushafCtx.page : 1) - 1)">› السابقة</button>
      <input id="mushaf-page-input" type="number" min="1" max="604" title="رقم الصفحة" onchange="mushafGo(parseInt(this.value, 10) || 1)">
      <button type="button" onclick="mushafGo((mushafCtx ? mushafCtx.page : 1) + 1)">التالية ‹</button>
    </div>
    <div class="mushaf-scroll"><div class="mushaf-page" id="mushaf-page-body"></div></div>
    <div class="mushaf-sheet">
      <div class="mushaf-selbox">
        <div><small style="color:#6b7f86">المقرر المحدد من المصحف</small><br><b id="mushaf-sel-text">لم يُحدَّد بعد</b></div>
        <span class="mushaf-count" id="mushaf-sel-count" style="display:none"></span>
      </div>
      <div class="mushaf-acts">
        <button type="button" class="go" id="mushaf-approve" disabled onclick="mushafApprove()">اعتماد في الخانة</button>
        <button type="button" onclick="mushafToggleBig()">⤢ تكبير للطالب</button>
        <button type="button" onclick="mushafClearSel()">مسح التحديد</button>
      </div>
    </div>
    <button type="button" class="mushaf-unbig" onclick="mushafToggleBig()">⤡ رجوع</button>`;
  document.body.appendChild(ov);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && ov.classList.contains("open")) {
      if (ov.classList.contains("big")) mushafToggleBig();
      else closeMushafPicker();
    }
  });
  return ov;
}

async function mushafFetchJson(url) {
  const ctl =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const t = setTimeout(() => ctl && ctl.abort(), 12000);
  try {
    const r = await fetch(url, ctl ? { signal: ctl.signal } : {});
    if (!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

async function mushafLoadPage(p) {
  if (mushafPageCache.has(p)) return mushafPageCache.get(p);
  const j = await mushafFetchJson(`${MUSHAF_API}/page/${p}/quran-uthmani`);
  const ayahs = j && j.data && Array.isArray(j.data.ayahs) ? j.data.ayahs : [];
  if (!ayahs.length) throw new Error("empty");
  mushafPageCache.set(p, ayahs);
  return ayahs;
}

window.openMushafPicker = async function (studentId, fieldName) {
  if (window.currentUser?.role !== window.ROLES.ADMIN) {
    alert("⚠️ المصحف (تجريبي) متاح للمدير فقط حالياً.");
    return;
  }
  const card = document.getElementById(`tasmeea-card-${studentId}`);
  const input = card ? card.querySelector(`input[name="${fieldName}"]`) : null;
  if (!input) return;
  if (input.disabled) {
    alert("⚠️ هذا القسم متوقف لهذا الطالب.");
    return;
  }
  const labels = {
    hifz_surah: "الحفظ",
    murajaa_surah: "المراجعة",
    tilawa_surah: "التلاوة",
  };
  const student = (window.appStore?.students || []).find(
    (s) => s.id === studentId,
  );
  mushafEnsureAssets();
  const ov = mushafBuildOverlay();
  const parsed = mushafParse(input.value);
  mushafCtx = {
    studentId,
    fieldName,
    label: labels[fieldName] || "",
    page: 0,
    sel: parsed,
  };
  document.getElementById("mushaf-title").textContent =
    `المصحف · ${student ? student.name : ""}`;
  document.getElementById("mushaf-sub").textContent =
    `خانة ${mushafCtx.label}: اضغط أول آية ثم آخر آية`;
  document.getElementById("mushaf-approve").textContent =
    `اعتماد في خانة ${mushafCtx.label}`;
  ov.classList.remove("big");
  ov.classList.add("open");
  document.body.style.overflow = "hidden";
  mushafUpdateSheet();
  let page = mushafLastPage || 1;
  if (parsed) {
    page = MUSHAF_START_PAGES[parsed.surah - 1];
    if (parsed.from > 1) {
      try {
        const j = await mushafFetchJson(
          `${MUSHAF_API}/ayah/${parsed.surah}:${parsed.from}/quran-uthmani`,
        );
        if (j && j.data && j.data.page) page = j.data.page;
      } catch (e) {}
    }
  }
  mushafGo(page);
};

window.closeMushafPicker = function () {
  const ov = document.getElementById("mushaf-overlay");
  if (!ov) return;
  if (document.fullscreenElement && document.exitFullscreen)
    document.exitFullscreen().catch(() => {});
  ov.classList.remove("open", "big");
  document.body.style.overflow = "";
};

window.mushafGo = async function (p) {
  if (!mushafCtx) return;
  p = Math.min(604, Math.max(1, parseInt(p, 10) || 1));
  mushafCtx.page = p;
  mushafLastPage = p;
  const body = document.getElementById("mushaf-page-body");
  const pin = document.getElementById("mushaf-page-input");
  if (pin) pin.value = p;
  if (!body) return;
  if (!mushafPageCache.has(p))
    body.innerHTML = '<div class="mushaf-msg">⏳ جاري تحميل الصفحة...</div>';
  let ayahs;
  try {
    ayahs = await mushafLoadPage(p);
  } catch (e) {
    if (mushafCtx.page !== p) return;
    body.innerHTML = `<div class="mushaf-msg">📶 تعذّر تحميل الصفحة. تأكد من الإنترنت.<br><button type="button" class="btn btn-sm btn-primary mt-2" onclick="mushafGo(${p})">إعادة المحاولة</button></div>`;
    return;
  }
  if (mushafCtx.page !== p) return;
  let html = `<div class="mushaf-ph"><span>الجزء ${mushafArNum(ayahs[0].juz)}</span><span>صفحة ${mushafArNum(p)}</span></div>`;
  let open = false;
  ayahs.forEach((a) => {
    const s = a.surah && a.surah.number;
    const n = a.numberInSurah;
    let text = String(a.text || "").replace(/\ufeff/g, "");
    if (n === 1) {
      if (open) html += "</div>";
      open = false;
      html += `<div class="mushaf-sura">سورة ${MUSHAF_SURAHS[s - 1] || ""}</div>`;
      if (s !== 1 && s !== 9) {
        const w = text.split(" ");
        if (mushafNorm(w[0]) === "بسم") text = w.slice(4).join(" ");
        html += '<div class="mushaf-basm">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>';
      }
    }
    if (!open) html += '<div class="mushaf-q">';
    open = true;
    html += `<span class="mushaf-ayah" data-s="${s}" data-a="${n}" onclick="mushafTap(${s}, ${n})">${escapeHtml(text)} <span class="mushaf-n">﴿${mushafArNum(n)}﴾</span></span> `;
  });
  if (open) html += "</div>";
  body.innerHTML = html;
  const sel = document.getElementById("mushaf-surah");
  if (sel) sel.value = String(ayahs[ayahs.length - 1].surah.number);
  const sc = body.closest(".mushaf-scroll");
  if (sc) sc.scrollTop = 0;
  mushafPaintSel();
  // تحميل الصفحة التالية مسبقاً
  if (p < 604) mushafLoadPage(p + 1).catch(() => {});
};

window.mushafTap = function (s, a) {
  if (!mushafCtx) return;
  const sel = mushafCtx.sel;
  if (!sel || sel.done || sel.surah !== s)
    mushafCtx.sel = { surah: s, from: a, to: a, done: false };
  else
    mushafCtx.sel = {
      surah: s,
      from: Math.min(sel.from, a),
      to: Math.max(sel.from, a),
      done: true,
    };
  mushafPaintSel();
  mushafUpdateSheet();
};

window.mushafClearSel = function () {
  if (!mushafCtx) return;
  mushafCtx.sel = null;
  mushafPaintSel();
  mushafUpdateSheet();
};

function mushafPaintSel() {
  const sel = mushafCtx && mushafCtx.sel;
  document.querySelectorAll("#mushaf-page-body .mushaf-ayah").forEach((el) => {
    const s = parseInt(el.dataset.s, 10);
    const a = parseInt(el.dataset.a, 10);
    const inSel = !!sel && s === sel.surah && a >= sel.from && a <= sel.to;
    el.classList.toggle("sel", inSel);
    el.classList.toggle("is-start", inSel && a === sel.from);
    el.classList.toggle("is-end", inSel && a === sel.to && sel.done);
  });
}

function mushafSelValue(sel) {
  const name = MUSHAF_SURAHS[sel.surah - 1];
  return sel.from === sel.to
    ? `${name} (${sel.from})`
    : `${name} (${sel.from}-${sel.to})`;
}

function mushafUpdateSheet() {
  const sel = mushafCtx && mushafCtx.sel;
  const t = document.getElementById("mushaf-sel-text");
  const c = document.getElementById("mushaf-sel-count");
  const b = document.getElementById("mushaf-approve");
  if (!t || !c || !b) return;
  if (!sel) {
    t.textContent = "لم يُحدَّد بعد";
    c.style.display = "none";
    b.disabled = true;
    return;
  }
  const name = MUSHAF_SURAHS[sel.surah - 1];
  t.textContent =
    sel.from === sel.to
      ? `${name}: الآية ${mushafArNum(sel.from)}`
      : `${name}: من ${mushafArNum(sel.from)} إلى ${mushafArNum(sel.to)}`;
  const count = sel.to - sel.from + 1;
  c.textContent =
    count === 1
      ? sel.done
        ? "آية واحدة"
        : "اختر آخر آية"
      : count === 2
        ? "آيتان"
        : `${mushafArNum(count)} ${count <= 10 ? "آيات" : "آية"}`;
  c.style.display = "";
  b.disabled = false;
}

window.mushafApprove = function () {
  if (!mushafCtx || !mushafCtx.sel) return;
  const card = document.getElementById(`tasmeea-card-${mushafCtx.studentId}`);
  const input = card
    ? card.querySelector(`input[name="${mushafCtx.fieldName}"]`)
    : null;
  const value = mushafSelValue(mushafCtx.sel);
  closeMushafPicker();
  if (!input) return;
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.scrollIntoView({ block: "center", behavior: "smooth" });
  input.style.transition = "background-color .6s";
  input.style.backgroundColor = "#e3f4e9";
  setTimeout(() => (input.style.backgroundColor = ""), 1800);
};

window.mushafToggleBig = function () {
  const ov = document.getElementById("mushaf-overlay");
  if (!ov) return;
  const big = !ov.classList.contains("big");
  ov.classList.toggle("big", big);
  try {
    if (big && ov.requestFullscreen && !document.fullscreenElement)
      ov.requestFullscreen().catch(() => {});
    else if (!big && document.fullscreenElement && document.exitFullscreen)
      document.exitFullscreen().catch(() => {});
  } catch (e) {}
};
