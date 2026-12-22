/**
 * ==========================================================================
 * admin.js - المحرك الإداري الشامل، عرض آخر 50 عملية للمعلمين، والفلترة بالأيام
 * مَجْمَع عبدالله بن مهدي القرآني
 * ==========================================================================
 */

window.appStore = window.appStore || {
  users: [],
  students: [],
  teachers: [],
  circles: [],
  attendance: [],
  teacherAttendance: [],
  tests: [],
  profileRequests: [],
  tasmeea: [],
  screenOrder: [],
  notifications: [],
  teacherLogs: [],
  payroll: [],
  financeRevenues: [],
  financeExpenses: [],
  settings: null,
};

window.mapPickerInstance = null;
window.mapPickerMarker = null;
window.mapPickerCircle = null;

window.screenFlipTimer = null;
window.screenDataRefreshTimer = null;
window.screenCurrentSlide = "tamayuz";

document.addEventListener("DOMContentLoaded", () => {
  const formAddStudent = document.getElementById("form-add-student");
  if (formAddStudent) {
    formAddStudent.onsubmit = function (e) {
      if (e) e.preventDefault();
      handleAddStudent(e);
    };
  }

  const formAddTeacher = document.getElementById("form-add-teacher");
  if (formAddTeacher) {
    formAddTeacher.onsubmit = function (e) {
      if (e) e.preventDefault();
      handleAddTeacher(e);
    };
  }

  const formAddCircle = document.getElementById("form-add-circle");
  if (formAddCircle) {
    formAddCircle.onsubmit = function (e) {
      if (e) e.preventDefault();
      handleSaveCircle(e);
    };
  }

  const formAddTest = document.getElementById("form-add-test");
  if (formAddTest) {
    formAddTest.onsubmit = function (e) {
      if (e) e.preventDefault();
      handleSaveTest(e);
    };
  }

  const searchStudents = document.getElementById("search-students");
  if (searchStudents) searchStudents.oninput = renderStudentsTable;

  const filterStudentCircle = document.getElementById("filter-student-circle");
  if (filterStudentCircle) filterStudentCircle.onchange = renderStudentsTable;

  const filterStudentStatus = document.getElementById("filter-student-status");
  if (filterStudentStatus) filterStudentStatus.onchange = renderStudentsTable;

  const searchTeachers = document.getElementById("search-teachers");
  if (searchTeachers) searchTeachers.oninput = renderTeachersTable;

  const searchCircles = document.getElementById("search-circles");
  if (searchCircles) searchCircles.oninput = renderCirclesCards;

  const searchAccounts = document.getElementById("search-accounts");
  if (searchAccounts) searchAccounts.oninput = renderAccountsTable;

  const filterAccountRole = document.getElementById("filter-account-role");
  if (filterAccountRole) filterAccountRole.onchange = renderAccountsTable;

  const filterAccountStatus = document.getElementById("filter-account-status");
  if (filterAccountStatus) filterAccountStatus.onchange = renderAccountsTable;

  const searchTests = document.getElementById("search-tests");
  if (searchTests) searchTests.oninput = renderTestsTable;

  const filterTestCircle = document.getElementById("filter-test-circle");
  if (filterTestCircle) filterTestCircle.onchange = renderTestsTable;

  const searchTeacherNotes = document.getElementById("search-teacher-notes");
  if (searchTeacherNotes) searchTeacherNotes.oninput = renderTeacherNotesTable;

  const filterTeacherNotesCircle = document.getElementById(
    "filter-teacher-notes-circle",
  );
  if (filterTeacherNotesCircle)
    filterTeacherNotesCircle.onchange = renderTeacherNotesTable;

  const attCircleSelect = document.getElementById("attendance-circle-select");
  if (attCircleSelect) attCircleSelect.onchange = renderAttendanceTable;

  const attDateSelect = document.getElementById("attendance-date-select");
  if (attDateSelect) {
    if (!attDateSelect.value)
      attDateSelect.value = new Date().toISOString().split("T")[0];
    attDateSelect.onchange = renderAttendanceTable;
  }

  const attSearchStudent = document.getElementById("search-attendance-student");
  if (attSearchStudent) attSearchStudent.oninput = renderAttendanceTable;

  const dashDateSelect = document.getElementById("dashboard-date-select");
  if (dashDateSelect) {
    if (!dashDateSelect.value) {
      dashDateSelect.value = new Date().toISOString().split("T")[0];
    }
    dashDateSelect.onchange = () => {
      if (typeof renderDashboardView === "function") renderDashboardView();
    };
  }

  renderExcelColumnMappingInputs();
  ensureTeacherLogsContainer();
  renderTeacherLogsTable();
});

window.isOfficialWorkday = function (dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDay();
  return day >= 0 && day <= 3;
};

// التأكد من توفر بطاقة سجل العمليات وبنائها برمجياً
function ensureTeacherLogsContainer() {
  if (!window.currentUser || window.currentUser.role !== "admin") return;
  if (document.getElementById("teacher-logs-card")) return;

  const dashboardView = document.getElementById("view-dashboard");
  if (!dashboardView) return;

  const logsCard = document.createElement("div");
  logsCard.id = "teacher-logs-card";
  logsCard.className = "card mb-3 nav-admin-only";
  logsCard.style.marginTop = "1rem";
  logsCard.innerHTML = `
    <div class="card-header flex-between">
      <div>
        <h3 style="color: var(--primary-brown); font-weight: 800; margin: 0;">
          📜 سجل متابعة آخر 50 عملية للمعلمين
        </h3>
        <small class="text-muted">متابعة فورية لدخول المعلمين ورصد المقررات والتحضير مع إمكانية التصفية بالأيام</small>
      </div>
      <div class="flex-align-gap no-print">
        <button class="btn btn-outline-brown btn-sm" onclick="exportTeacherLogsExcel()">📤 تصدير Excel</button>
        <button class="btn btn-outline-brown btn-sm" onclick="exportTeacherLogsPDF()">📄 تنزيل PDF</button>
        <button class="btn btn-outline-brown btn-sm" onclick="printTeacherLogs()">🖨️ طباعة</button>
      </div>
    </div>
    <div class="card-filter-bar no-print flex-between" style="flex-wrap: wrap; gap: 0.8rem;">
      <div style="display: flex; gap: 0.8rem; flex: 1; flex-wrap: wrap;">
        <input type="date" id="filter-teacher-logs-date" class="form-control select-input" onchange="renderTeacherLogsTable()" title="فلترة العمليات بتاريخ محدد" />
        <input type="text" id="search-teacher-logs" class="form-control search-input" placeholder="🔍 ابحث باسم المعلم، نوع العملية، أو اسم الطالب..." oninput="renderTeacherLogsTable()" />
      </div>
      <div>
        <button type="button" class="btn btn-outline-brown btn-sm" onclick="document.getElementById('filter-teacher-logs-date').value = ''; renderTeacherLogsTable();">
          عرض كل الأيام
        </button>
      </div>
    </div>
    <div class="table-responsive">
      <table class="data-table" id="teacher-logs-table-element">
        <thead>
          <tr>
            <th style="width: 45px; text-align: center;">م</th>
            <th style="width: 145px; text-align: center;">التاريخ والوقت</th>
            <th>اسم المعلم</th>
            <th>نوع الإجراء</th>
            <th>الحلقة</th>
            <th>تفاصيل العملية</th>
          </tr>
        </thead>
        <tbody id="teacher-logs-table-body">
          <tr><td colspan="6" class="text-center text-muted p-3">جاري تحميل سجل العمليات...</td></tr>
        </tbody>
      </table>
    </div>
  `;

  dashboardView.appendChild(logsCard);
}

// ==========================================================================
// سجل عمليات المعلمين للمدير: كان يعرض فقط ما حدث على جهاز المدير نفسه، لأن عمليات
// المعلمين المحفوظة في Firestore لم تكن تُجلب أصلاً. الآن تُجلب للمدير فقط وعند فتح لوحة
// التحكم فقط: أول مرة آخر 3 أيام، ثم الجديد فقط. تُحفظ في مفتاح مستقل عن بيانات النظام
// (آخر 7 أيام) حتى لا تزاحمها في ذاكرة المتصفح، والأيام الأقدم تُجلب عند اختيارها فقط.
// ==========================================================================
const TEACHER_LOGS_CACHE_KEY = "HALAQAT_TEACHER_LOGS_CACHE_V1";
const TEACHER_LOGS_INITIAL_DAYS = 3;
const TEACHER_LOGS_KEEP_DAYS = 7;
const TEACHER_LOGS_REFRESH_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

let teacherLogsCache = null;
let teacherLogsFetchInFlight = null;
const teacherLogsByOlderDate = {};

function loadTeacherLogsCache() {
  if (teacherLogsCache) return teacherLogsCache;
  try {
    const c = JSON.parse(localStorage.getItem(TEACHER_LOGS_CACHE_KEY) || "null");
    if (c && c.v === 1 && Array.isArray(c.logs)) teacherLogsCache = c;
  } catch (e) {}
  if (!teacherLogsCache) {
    teacherLogsCache = { v: 1, from: 0, cursor: null, lastFetchAt: 0, logs: [] };
  }
  return teacherLogsCache;
}

function saveTeacherLogsCache() {
  try {
    localStorage.setItem(TEACHER_LOGS_CACHE_KEY, JSON.stringify(teacherLogsCache));
  } catch (e) {
    // لا مساحة كافية: تبقى في الذاكرة فقط، وفي المرة القادمة تُجلب آخر 3 أيام من جديد
    try {
      localStorage.removeItem(TEACHER_LOGS_CACHE_KEY);
    } catch (e2) {}
  }
}

function localDateStrFromMs(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// يرجع true إذا وصلت عمليات جديدة
async function refreshTeacherLogsFromCloud() {
  if (!window.currentUser || window.currentUser.role !== "admin") return false;
  if (typeof dbFirestore === "undefined" || !dbFirestore) return false;
  if (teacherLogsFetchInFlight) return teacherLogsFetchInFlight;

  const cache = loadTeacherLogsCache();
  const now = Date.now();
  if (now - (cache.lastFetchAt || 0) < TEACHER_LOGS_REFRESH_MS) return false;

  teacherLogsFetchInFlight = (async () => {
    try {
      let docs;
      // أول مرة، أو لم يُفتح السجل منذ أكثر من 3 أيام: آخر 3 أيام فقط بدل كل ما فات
      const needWindow =
        !cache.cursor ||
        !cache.from ||
        now - (cache.lastFetchAt || 0) > TEACHER_LOGS_INITIAL_DAYS * DAY_MS;
      if (needWindow) {
        const from = now - TEACHER_LOGS_INITIAL_DAYS * DAY_MS;
        const snap = await dbFirestore
          .collection("teacherLogs")
          .where("timestamp", ">=", from)
          .get();
        docs = snap.docs;
        if (!cache.cursor) cache.cursor = newSyncCursor();
        cache.from = from;
      } else {
        docs = await fetchChangedCloudDocs("teacherLogs", cache.cursor, "updatedAt");
      }

      const byId = new Map(cache.logs.map((l) => [String(l.id), l]));
      docs.forEach((doc) => {
        advanceSyncCursor(cache.cursor, doc.data(), "updatedAt");
        const item = cloudDocToLocalItem(doc);
        byId.set(String(item.id), item);
      });
      const keepFrom = now - TEACHER_LOGS_KEEP_DAYS * DAY_MS;
      cache.logs = Array.from(byId.values()).filter(
        (l) => (l.timestamp || 0) >= keepFrom,
      );
      cache.from = Math.max(cache.from || 0, keepFrom);
      cache.lastFetchAt = now;
      saveTeacherLogsCache();
      return docs.length > 0;
    } catch (e) {
      console.warn("تعذّر جلب سجل عمليات المعلمين:", e);
      return false;
    } finally {
      teacherLogsFetchInFlight = null;
    }
  })();
  return teacherLogsFetchInFlight;
}

// يوم أقدم من المحفوظ محلياً: يُجلب ذلك اليوم فقط عند اختياره (مرة واحدة لكل يوم في الجلسة)
async function fetchTeacherLogsForOlderDate(dateStr) {
  if (teacherLogsByOlderDate[dateStr]) return false;
  if (typeof dbFirestore === "undefined" || !dbFirestore) return false;
  teacherLogsByOlderDate[dateStr] = [];
  try {
    const snap = await dbFirestore
      .collection("teacherLogs")
      .where("date", "==", dateStr)
      .get();
    teacherLogsByOlderDate[dateStr] = snap.docs.map(cloudDocToLocalItem);
    return true;
  } catch (e) {
    console.warn("تعذّر جلب عمليات هذا اليوم:", e);
    delete teacherLogsByOlderDate[dateStr];
    return false;
  }
}

function getAllKnownTeacherLogs() {
  const byId = new Map();
  const add = (l) => {
    if (l && l.id) byId.set(String(l.id), l);
  };
  (loadTeacherLogsCache().logs || []).forEach(add);
  Object.values(teacherLogsByOlderDate).forEach((list) => list.forEach(add));
  (window.appStore?.teacherLogs || []).forEach(add);
  return Array.from(byId.values());
}

// بعد كل عرض للسجل: جلب الجديد (بحد أدنى دقيقتان بين كل جلبين)، وجلب يوم أقدم عند اختياره
function scheduleTeacherLogsCloudRefresh(filterDate) {
  refreshTeacherLogsFromCloud().then((changed) => {
    if (changed) renderTeacherLogsTable();
  });
  const cache = loadTeacherLogsCache();
  if (filterDate && cache.from && filterDate <= localDateStrFromMs(cache.from)) {
    fetchTeacherLogsForOlderDate(filterDate).then((got) => {
      if (got) renderTeacherLogsTable();
    });
  }
}

// عرض وتصفية آخر 50 عملية للمعلمين
window.renderTeacherLogsTable = function () {
  if (!window.currentUser || window.currentUser.role !== "admin") return;
  ensureTeacherLogsContainer();
  const tbody = document.getElementById("teacher-logs-table-body");
  if (!tbody) return;

  const searchVal = (
    document.getElementById("search-teacher-logs")?.value || ""
  )
    .trim()
    .toLowerCase();
  const filterDate =
    document.getElementById("filter-teacher-logs-date")?.value || "";

  scheduleTeacherLogsCloudRefresh(filterDate);

  const logs = getAllKnownTeacherLogs();
  logs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  let filtered = logs.filter((log) => {
    const matchSearch =
      !searchVal ||
      (log.teacherName && log.teacherName.toLowerCase().includes(searchVal)) ||
      (log.action && log.action.toLowerCase().includes(searchVal)) ||
      (log.details && log.details.toLowerCase().includes(searchVal)) ||
      (log.circleName && log.circleName.toLowerCase().includes(searchVal));

    const matchDate = !filterDate || log.date === filterDate;
    return matchSearch && matchDate;
  });

  const latest50 = filtered.slice(0, 50);

  if (latest50.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="text-center text-muted p-4">لا توجد عمليات مسجلة للمعلمين في هذا التاريخ</td></tr>';
    return;
  }

  let html = "";
  latest50.forEach((item, idx) => {
    html += `
      <tr>
        <td style="text-align: center;">${idx + 1}</td>
        <td dir="ltr" style="text-align: center; font-size: 0.85rem; font-weight: 700;">${escapeHtml(formatHijriDate(item.date))} (${escapeHtml(item.time)})</td>
        <td style="font-weight: 700; color: var(--primary-brown);">${escapeHtml(item.teacherName)}</td>
        <td><span class="badge badge-active">${escapeHtml(item.action)}</span></td>
        <td><span style="font-weight: 600;">${escapeHtml(item.circleName) || "—"}</span></td>
        <td style="text-align: right; font-size: 0.88rem; line-height: 1.4;">${escapeHtml(item.details)}</td>
      </tr>
    `;
  });
  tbody.innerHTML = html;
};

window.printTeacherLogs = function () {
  printTableElement("teacher-logs-table-element", "سجل آخر 50 عملية للمعلمين");
};

window.exportTeacherLogsExcel = function () {
  const table = document.getElementById("teacher-logs-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "عمليات_المعلمين" });
  XLSX.writeFile(
    wb,
    `سجل_عمليات_المعلمين_${hijriFileStamp()}.xlsx`,
  );
};

window.exportTeacherLogsPDF = function () {
  directDownloadPDF(
    "teacher-logs-table-element",
    "سجل_عمليات_المعلمين",
    "سجل آخر 50 عملية للمعلمين",
  );
};

// بناء ترويسة وتذييل الطباعة الرسمية الموحّدة (تثبيت اسم أحمد بن عبدالله آل مهدي للتقارير الرسمية دائماً)
window.buildOfficialPrintChrome = function (
  titleText,
  rightSubText,
  centerSubHtml,
  leftSubText,
) {
  const now = new Date();
  const dateDisplay = formatHijriDate(now);
  const timeDisplay = now.toLocaleTimeString("ar-SA", {
    hour: "2-digit",
    minute: "2-digit",
  });

  // ملاحظة: هذه الترويسة تُستخدم أيضاً داخل تصدير Word (عبر downloadReportWord)،
  // ومحرك عرض HTML في Word لا يدعم display:flex إطلاقاً (يُهمَل تماماً فتتكدّس كل
  // العناصر عمودياً وتكبر الشعارات بلا ضابط) - لذا استُخدم تخطيط بجداول <table> هنا
  // بدل flex، فهو مدعوم بنفس الشكل في المتصفح والطباعة وWord معاً.
  const header = `
    <table style="width: 100%; border-collapse: collapse;" role="presentation">
      <tr>
        <td style="border: none; width: 130px; text-align: right; vertical-align: middle;">
          <img src="report_logo_right.png" alt="شعار المَجْمَع" style="height: 70px; width: auto; object-fit: contain;" />
        </td>
        <td style="border: none; text-align: center; vertical-align: middle;">
          <h2 style="margin: 3px 0; font-size: 1.35rem; font-weight: 900; color: #2E657E; font-family: 'Cairo', 'Tajawal', sans-serif;">مَجْمَع عبدالله بن مهدي القرآني</h2>
          <h4 style="margin: 0; font-size: 0.95rem; font-weight: 800; color: #816105;">جامع الهدى</h4>
        </td>
        <td style="border: none; width: 130px; text-align: left; vertical-align: middle;">
          <img src="report_logo_left.png" alt="شعار المَجْمَع" style="height: 70px; width: auto; object-fit: contain;" />
        </td>
      </tr>
    </table>
    <div style="height: 2px; width: 100%; margin: 0.5rem 0; background: #C9A227;"></div>
    <table style="width: 100%; border-collapse: collapse; border-bottom: 2px double #2E657E; padding-bottom: 0.7rem; margin-bottom: 1rem;" role="presentation">
      <tr>
        <td style="border: none; width: 130px; text-align: right; padding-right: 10px; vertical-align: middle;">
          ${rightSubText ? `<div style="font-weight:800; color:#816105; font-size:0.8rem; white-space: nowrap;">${escapeHtml(rightSubText)}</div>` : ""}
        </td>
        <td style="border: none; text-align: center; vertical-align: middle;">
          <div style="display: table; max-width: 90%; margin: 0 auto; border: 1.5px solid #C9A227; border-radius: 6px; padding: 0.2rem 0.9rem; background: #DDECF3;">
            <h3 style="margin: 0; font-size: 0.95rem; font-weight: 900; color: #2E657E; line-height: 1.3; word-break: break-word;">${titleText}</h3>
          </div>
          ${centerSubHtml ? `<div style="margin-top: 4px; font-weight: 800; color: #816105; font-size: 0.78rem; white-space: nowrap;">${centerSubHtml}</div>` : ""}
        </td>
        <td style="border: none; width: 130px; text-align: left; padding-left: 10px; vertical-align: middle;">
          ${
            leftSubText
              ? `<div style="font-weight:800; color:#816105; font-size:0.78rem; white-space: normal; word-wrap: break-word; overflow-wrap: break-word;">${escapeHtml(leftSubText)}</div>`
              : `<div style="font-weight:800; color:#816105; font-size:0.78rem;">${dateDisplay}<br>${timeDisplay}</div>`
          }
        </td>
      </tr>
    </table>
  `;

  const footer = `
    <table style="width: 100%; border-collapse: collapse; border-top: 1.5px solid #C9A227; padding-top: 1rem; margin-top: 1.2rem; font-size: 0.9rem; page-break-inside: avoid; break-inside: avoid; page-break-before: avoid; break-before: avoid;" role="presentation">
      <tr>
        <td style="border: none; text-align: right; vertical-align: bottom;">
          <strong style="color: #2E657E;">المنصّة الإلكترونيّة للمَجْمَع القرآنيّ</strong>
        </td>
        <td style="border: none; text-align: center; vertical-align: bottom;">
          <div style="font-weight: 800; color: #816105;">مدير المَجْمَع القرآنيّ</div>
          <div style="font-weight: 900; color: #2E657E;">أحمد بن عبدالله آل مهدي</div>
        </td>
      </tr>
    </table>
  `;

  return { header, footer };
};

// إدراج الترويسة كصف إضافي داخل thead الجدول
window.buildRepeatingHeaderTableHtml = function (originalTable, headerHtml) {
  const clone = originalTable.cloneNode(true);
  let thead = clone.querySelector("thead");
  if (!thead) {
    thead = document.createElement("thead");
    clone.insertBefore(thead, clone.firstChild);
  }
  const firstRow = thead.querySelector("tr");
  const colCount = firstRow ? firstRow.children.length : 1;

  const headerRow = document.createElement("tr");
  const headerCell = document.createElement("td");
  headerCell.colSpan = colCount;
  headerCell.style.cssText = "padding: 0; border: none; background: #fff;";
  headerCell.innerHTML = headerHtml;
  headerRow.appendChild(headerCell);
  thead.insertBefore(headerRow, thead.firstChild);

  return clone.outerHTML;
};

// دوال الطباعة والتصدير العام
// انتظار تحميل صور العنصر فعلياً (الشعارات) قبل الطباعة أو التصوير إلى PDF - بدونها قد تُطبع
// أو تُصوَّر قبل وصولها فتظهر بيضاء. حد أقصى 4 ثوانٍ حتى لا يتعلق شيء
window.waitForImagesIn = function (root, maxMs = 4000) {
  const imgs = Array.from((root && root.querySelectorAll("img")) || []);
  const one = (img) =>
    new Promise((resolve) => {
      const done = () => {
        if (typeof img.decode === "function") {
          img.decode().then(resolve, resolve);
        } else resolve();
      };
      if (img.complete && img.naturalWidth > 0) done();
      else {
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", resolve, { once: true });
      }
    });
  return Promise.race([
    Promise.all(imgs.map(one)),
    new Promise((r) => setTimeout(r, maxMs)),
  ]);
};

// عنوان أساس لنافذة الطباعة حتى تُفتح مسارات الصور النسبية (مثل report_logo_right.png) من
// موقع البرنامج نفسه في كل المتصفحات
window.printBaseHref = function () {
  return String(window.location.href).split("#")[0].split("?")[0].replace(/[^/]*$/, "");
};

window.printTableElement = function (tableId, title) {
  const table = document.getElementById(tableId);
  if (!table) {
    alert("⚠️ لا يوجد جدول متاح للطباعة.");
    return;
  }
  const chrome =
    typeof buildOfficialPrintChrome === "function"
      ? buildOfficialPrintChrome(title, "")
      : { header: "", footer: "" };

  const tableHtml =
    typeof buildRepeatingHeaderTableHtml === "function"
      ? buildRepeatingHeaderTableHtml(table, chrome.header)
      : chrome.header + table.outerHTML;

  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    alert("⚠️ تعذّر فتح نافذة الطباعة، يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم المحاولة مرة أخرى.");
    return;
  }
  printWindow.document.write(`
    <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <base href="${printBaseHref()}" />
        <title>${title}</title>
        <style>
          @page { size: A4 landscape; margin: 8mm; }
          body { font-family: 'Cairo', 'Tajawal', sans-serif; direction: rtl; padding: 10px; }
          table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 10px; font-size: 11px; }
          thead { display: table-header-group !important; }
          tbody tr { page-break-inside: avoid !important; break-inside: avoid !important; }
          th, td { border: 1px solid #2E657E; padding: 5px 4px; text-align: center; word-wrap: break-word; overflow-wrap: break-word; }
          table[role="presentation"] td { border: none; padding: 0 4px; }
          th { background-color: #2E657E; color: #ffffff; font-weight: bold; }
          tbody tr:nth-child(even) { background-color: #DDECF3; }
          .no-print, button { display: none !important; }
        </style>
      </head>
      <body>
        ${tableHtml}
        ${chrome.footer}
      </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
  // الطباعة بعد وصول الشعارات فعلياً (كانت بعد 350 ملّي ثانية فقط فتُطبع الصور أحياناً بيضاء)
  waitForImagesIn(printWindow.document).then(() => {
    setTimeout(() => {
      printWindow.onafterprint = () => printWindow.close();
      printWindow.print();
      setTimeout(() => {
        try {
          printWindow.close();
        } catch (e) {}
      }, 60000);
    }, 150);
  });
};

window.directDownloadPDF = async function (elementId, filename, title) {
  const element = document.getElementById(elementId);
  if (!element) {
    alert("⚠️ لا توجد بيانات متاحة للتنزيل!");
    return;
  }

  if (typeof html2pdf !== "undefined") {
    const chrome =
      typeof buildOfficialPrintChrome === "function"
        ? buildOfficialPrintChrome(title, "")
        : { header: "", footer: "" };

    const isTableElement = element.tagName === "TABLE";

    if (isTableElement && typeof window.generateMultiPagePDF === "function") {
      window.generateMultiPagePDF(
        chrome.header,
        chrome.footer,
        element,
        filename,
        "landscape",
      );
      return;
    }

    const contentHtml =
      isTableElement && typeof buildRepeatingHeaderTableHtml === "function"
        ? buildRepeatingHeaderTableHtml(element, chrome.header)
        : chrome.header + element.outerHTML;

    const wrapper = document.createElement("div");
    wrapper.style.cssText =
      "position: fixed; top: -99999px; left: -99999px; background:#fff; padding: 1.2rem; width: 1200px; font-family: 'Cairo','Tajawal',sans-serif;";
    wrapper.innerHTML = contentHtml + chrome.footer;
    document.body.appendChild(wrapper);
    await waitForImagesIn(wrapper);

    const opt = {
      margin: [6, 6, 6, 6],
      filename: `${filename}_${hijriFileStamp()}.pdf`,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: "mm", format: "a4", orientation: "landscape" },
    };
    html2pdf()
      .set(opt)
      .from(wrapper)
      .save()
      .then(() => {
        document.body.removeChild(wrapper);
      })
      .catch(() => {
        document.body.removeChild(wrapper);
      });
  } else {
    window.printTableElement(elementId, title);
  }
};

window.generateMultiPagePDF = async function (
  chromeHeader,
  chromeFooter,
  table,
  filename,
  orientation = "landscape",
) {
  const isPortrait = orientation === "portrait";
  const pageWidthMm = isPortrait ? 210 : 297,
    pageHeightMm = isPortrait ? 297 : 210,
    marginMm = 6;
  const usableWidthMm = pageWidthMm - marginMm * 2;
  const usableHeightMm = pageHeightMm - marginMm * 2;
  const contentWidthPx = 1200;
  const scaleMmPerPx = usableWidthMm / contentWidthPx;
  const usableHeightPx = usableHeightMm / scaleMmPerPx;

  // html2canvas (المرفق ضمن html2pdf) لا يلتقط أي محتوى لعنصر مموضع خارج نافذة
  // العرض الفعلية (سواء position: fixed أو absolute بإزاحة كبيرة) - ينتج عنه صفحة
  // PDF بيضاء تماماً رغم عدم وجود أي خطأ برمجي ظاهر. الحل: تثبيت العنصر عند
  // (0,0) ضمن نافذة العرض الفعلية، وإخفاؤه بصرياً عن المستخدم بواسطة z-index سالب
  // بدل دفعه بعيداً خارج الشاشة.
  const makeWrapper = () => {
    const w = document.createElement("div");
    w.className = "pdf-export-page-wrapper";
    w.style.cssText =
      "position: absolute; top: 0; left: 0; z-index: -1; background:#fff; padding: 1.2rem; width: 1200px; font-family: 'Cairo','Tajawal',sans-serif;";
    return w;
  };

  // يعيد بناء الجدول داخل الحاوية المؤقتة بدون id="report-results-table" الأصلي، لذا
  // تُفرض ألوان الهوية الرسمية هنا صراحةً بدل الاعتماد على تنسيق .data-table العام
  // (الذي لا يزال يستخدم لون الواجهة القديم) حتى لا يظهر PDF بلون مختلف عن الشاشة
  const pdfBrandStyleTag = `<style>
    .pdf-export-page-wrapper thead th { background-color: #2E657E !important; color: #ffffff !important; border-bottom-color: #C9A227 !important; }
    .pdf-export-page-wrapper tbody tr:nth-child(even) { background-color: #DDECF3 !important; }
  </style>`;

  const measureWrapper = makeWrapper();
  document.body.appendChild(measureWrapper);
  measureWrapper.innerHTML = chromeHeader;
  const headerHeightPx = measureWrapper.scrollHeight;
  const tableClone = table.cloneNode(true);
  measureWrapper.innerHTML = "";
  measureWrapper.appendChild(tableClone);
  const theadEl = tableClone.querySelector("thead");
  const theadHeightPx = theadEl ? theadEl.getBoundingClientRect().height : 0;
  const bodyRowsClone = Array.from(tableClone.querySelectorAll("tbody tr"));
  // ارتفاع كل صف فعلياً (الصفوف قد تتفاوت عند التفاف الأسماء/الملاحظات الطويلة)
  const rowHeightsPx = bodyRowsClone.map((r) => r.getBoundingClientRect().height);
  measureWrapper.innerHTML = chromeFooter || "";
  const footerHeightPx = chromeFooter ? measureWrapper.scrollHeight : 0;
  document.body.removeChild(measureWrapper);

  // 60px = حشو الحاوية (1.2rem أعلى وأسفل) + هامش الجدول
  const availablePx = usableHeightPx - headerHeightPx - theadHeightPx - 60;

  const allRows = Array.from(table.querySelectorAll("tbody tr"));
  const pageChunks = [];
  let currentChunk = [];
  let currentPx = 0;
  allRows.forEach((row, i) => {
    const h = rowHeightsPx[i] || 30;
    if (currentChunk.length > 0 && currentPx + h > availablePx) {
      pageChunks.push(currentChunk);
      currentChunk = [];
      currentPx = 0;
    }
    currentChunk.push(row);
    currentPx += h;
  });
  // التذييل يظهر في الصفحة الأخيرة فقط: إن لم يتّسع بعد آخر صف يُنقل صف أخير إلى صفحة
  // جديدة بدل أن يُصغَّر محتوى الصفحة كلها أو يُقتطع التذييل
  if (
    currentChunk.length > 1 &&
    currentPx + footerHeightPx > availablePx
  ) {
    const movedRow = currentChunk.pop();
    pageChunks.push(currentChunk);
    currentChunk = [movedRow];
  }
  if (currentChunk.length > 0) pageChunks.push(currentChunk);
  if (pageChunks.length === 0) pageChunks.push([]);

  const theadHtml = table.querySelector("thead")
    ? table.querySelector("thead").outerHTML
    : "";
  const tableClassAttr = table.className || "";
  const tableStyleAttr = table.getAttribute("style") || "";

  let pdfDoc = null;
  for (let pageIdx = 0; pageIdx < pageChunks.length; pageIdx++) {
    const isLastPage = pageIdx === pageChunks.length - 1;
    const pageWrapper = makeWrapper();
    const rowsHtml = pageChunks[pageIdx].map((r) => r.outerHTML).join("");
    pageWrapper.innerHTML =
      pdfBrandStyleTag +
      chromeHeader +
      `<div class="table-responsive" style="margin-bottom: 0.8rem;"><table class="${tableClassAttr}" style="${tableStyleAttr}"><thead>${theadHtml}</thead><tbody>${rowsHtml}</tbody></table></div>` +
      (isLastPage ? chromeFooter : "");
    document.body.appendChild(pageWrapper);
    await new Promise((r) => setTimeout(r, 30));
    await waitForImagesIn(pageWrapper);

    const w = pageWrapper.scrollWidth,
      h = pageWrapper.scrollHeight;
    const opt = {
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        width: w,
        height: h,
        windowWidth: w,
        windowHeight: h,
      },
      jsPDF: { unit: "mm", format: "a4", orientation },
    };

    const worker = html2pdf().set(opt).from(pageWrapper);
    await worker.toCanvas();
    const canvas = worker.prop.canvas;
    const imgData = canvas.toDataURL("image/jpeg", 0.98);
    if (!pdfDoc) {
      // يُنشأ مستند jsPDF من عنصر صغير جداً (صفحته الأولى المؤقتة تُحذف في النهاية)،
      // ثم تُوضع كل صفحات التقرير يدوياً بنفس الهوامش بدل ترك html2pdf يوزّع الصفحة
      // الأولى بلا هوامش وبمقاس مختلف عن بقية الصفحات
      const seedEl = makeWrapper();
      seedEl.style.width = "40px";
      seedEl.style.padding = "0";
      seedEl.textContent = ".";
      document.body.appendChild(seedEl);
      try {
        const seedWorker = html2pdf()
          .set({ jsPDF: { unit: "mm", format: "a4", orientation } })
          .from(seedEl);
        await seedWorker.toPdf();
        pdfDoc = seedWorker.prop.pdf;
      } finally {
        document.body.removeChild(seedEl);
      }
    }
    pdfDoc.addPage([pageWidthMm, pageHeightMm], orientation);
    const imgProps = pdfDoc.getImageProperties(imgData);
    let drawW = usableWidthMm;
    let drawH = (imgProps.height * drawW) / imgProps.width;
    // إن زاد ارتفاع المحتوى عن الصفحة يُصغَّر ليتّسع كاملاً بدل أن يُقتطع
    if (drawH > usableHeightMm) {
      drawH = usableHeightMm;
      drawW = (imgProps.width * drawH) / imgProps.height;
    }
    const drawX = marginMm + (usableWidthMm - drawW) / 2;
    pdfDoc.addImage(imgData, "JPEG", drawX, marginMm, drawW, drawH);
    document.body.removeChild(pageWrapper);
  }

  pdfDoc.deletePage(1);
  pdfDoc.save(`${filename}_${hijriFileStamp()}.pdf`);
};

window.printTeachersTable = function () {
  printTableElement("teachers-table-element", "قائمة المعلمين المكلفين");
};

window.printTeachersAttendance = function () {
  printTableElement(
    "teachers-attendance-table-element",
    "كشف متابعة تحضير المعلمين",
  );
};

window.printStudentsTable = function () {
  printTableElement("students-table-element", "كشف الطلاب المسجلين");
};

window.printAttendanceTable = function () {
  printTableElement("attendance-table-element", "كشف تحضير الطلاب");
};

window.printAccountsTable = function () {
  printTableElement("accounts-table-element", "إدارة حسابات النظام");
};

window.printTestsTable = function () {
  if (!generateTestsReport()) return;
  printTableElement("tests-report-table", "سجل الاختبارات والنتائج");
};

window.printTeacherNotes = function () {
  printTableElement("teacher-notes-table-element", "ملاحظات المعلمين للإدارة");
};

window.exportTeachersExcel = function () {
  const table = document.getElementById("teachers-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "المعلمون" });
  XLSX.writeFile(
    wb,
    `قائمة_المعلمين_${hijriFileStamp()}.xlsx`,
  );
};

window.exportTeachersPDF = function () {
  directDownloadPDF(
    "teachers-table-element",
    "قائمة_المعلمين",
    "قائمة المعلمين المكلفين",
  );
};

window.exportTeachersAttendanceExcel = function () {
  const table = document.getElementById("teachers-attendance-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "تحضير_المعلمين" });
  XLSX.writeFile(
    wb,
    `تحضير_المعلمين_${hijriFileStamp()}.xlsx`,
  );
};

window.exportTeachersAttendancePDF = function () {
  directDownloadPDF(
    "teachers-attendance-table-element",
    "تحضير_المعلمين",
    "كشف متابعة تحضير المعلمين",
  );
};

window.exportStudentsPDF = function () {
  directDownloadPDF(
    "students-table-element",
    "كشف_الطلاب",
    "كشف الطلاب المسجلين",
  );
};

window.exportAttendanceExcel = function () {
  const table = document.getElementById("attendance-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "تحضير_الطلاب" });
  XLSX.writeFile(
    wb,
    `تحضير_الطلاب_${hijriFileStamp()}.xlsx`,
  );
};

window.exportAttendancePDF = function () {
  directDownloadPDF(
    "attendance-table-element",
    "تحضير_الطلاب",
    "كشف تحضير الطلاب",
  );
};

window.exportAccountsExcel = function () {
  const table = document.getElementById("accounts-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "الحسابات" });
  XLSX.writeFile(
    wb,
    `حسابات_النظام_${hijriFileStamp()}.xlsx`,
  );
};

window.exportAccountsPDF = function () {
  directDownloadPDF(
    "accounts-table-element",
    "حسابات_النظام",
    "إدارة حسابات النظام",
  );
};

window.exportTestsExcel = function () {
  const table = generateTestsReport();
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "الاختبارات" });
  XLSX.writeFile(
    wb,
    `سجل_الاختبارات_${hijriFileStamp()}.xlsx`,
  );
};

window.exportTestsPDF = function () {
  if (!generateTestsReport()) return;
  directDownloadPDF(
    "tests-report-table",
    "سجل_الاختبارات",
    "سجل الاختبارات والنتائج",
  );
};

window.exportTeacherNotesExcel = function () {
  const table = document.getElementById("teacher-notes-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "ملاحظات_المعلمين" });
  XLSX.writeFile(
    wb,
    `ملاحظات_المعلمين_${hijriFileStamp()}.xlsx`,
  );
};

window.exportTeacherNotesPDF = function () {
  directDownloadPDF(
    "teacher-notes-table-element",
    "ملاحظات_المعلمين",
    "ملاحظات المعلمين للإدارة",
  );
};

// نافذة متابعة الطلاب لليوم
window.openStudentsFollowupModal = function () {
  const titleEl = document.getElementById("students-followup-modal-title");
  const thead = document.querySelector(
    "#students-followup-table-element thead",
  );
  const tbody = document.getElementById("students-followup-tbody");
  if (!tbody) return;

  const targetDateStr =
    document.getElementById("dashboard-date-select")?.value ||
    new Date().toISOString().split("T")[0];

  if (titleEl) titleEl.textContent = `📋 متابعة الطلاب ليوم (${formatHijriDate(targetDateStr)})`;

  if (thead) {
    thead.innerHTML = `
      <tr>
        <th style="width: 45px; text-align: center">م</th>
        <th>اسم الطالب</th>
        <th style="text-align: center">الحلقة</th>
        <th style="text-align: center">الحضور</th>
        <th style="text-align: center">الدرس</th>
        <th style="text-align: center">المراجعة</th>
        <th style="text-align: center">التلاوة</th>
      </tr>
    `;
  }

  const activeStudents = (window.appStore?.students || [])
    .filter((s) => s.status === "active")
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  const todayAtt = window.appStore?.attendance || [];
  const todayTasm = window.appStore?.tasmeea || [];

  const attMap = new Map();
  todayAtt
    .filter((a) => a.date === targetDateStr)
    .forEach((a) => attMap.set(a.studentId, a));

  const tasmMap = new Map();
  todayTasm
    .filter((t) => t.date === targetDateStr)
    .forEach((t) => tasmMap.set(t.studentId, t));

  let html = "";
  activeStudents.forEach((s, idx) => {
    const circle = (window.appStore?.circles || []).find(
      (c) => c.id === s.circleId,
    );
    const circleName = circle ? circle.name : "غير مسجل";

    const att = attMap.get(s.id);
    let attText =
      '<span class="badge" style="background:#e0e0e0; color:#555;">— غير محدد —</span>';

    if (att) {
      if (att.status === "present")
        attText = '<span class="badge badge-active">🟢 حاضر</span>';
      else if (att.status === "absent")
        attText = '<span class="badge badge-danger">🔴 غائب</span>';
      else if (att.status === "late")
        attText = '<span class="badge badge-warning">🟡 متأخر</span>';
      else if (att.status === "excused")
        attText =
          '<span class="badge" style="background:#e3f2fd; color:#1565c0;">🔵 مستأذن</span>';
    }

    const tasmRecord = tasmMap.get(s.id) || {};
    const hifzCol = isTasmeeaSectionStopped(tasmRecord, "hifz")
      ? '<span class="badge" style="font-size:0.85rem; background:#fff3e0; color:#e65100;">⏸️ متوقف</span>'
      : tasmRecord.hifzSurah
        ? '<span class="badge badge-active" style="font-size:0.85rem;">✅ سمّع</span>'
        : '<span class="text-muted">—</span>';
    const murajaaCol = isTasmeeaSectionStopped(tasmRecord, "murajaa")
      ? '<span class="badge" style="font-size:0.85rem; background:#fff3e0; color:#e65100;">⏸️ متوقف</span>'
      : tasmRecord.murajaaSurah
        ? '<span class="badge badge-active" style="font-size:0.85rem;">✅ سمّع</span>'
        : '<span class="text-muted">—</span>';
    const tilawaCol = isTasmeeaSectionStopped(tasmRecord, "tilawa")
      ? '<span class="badge" style="font-size:0.85rem; background:#fff3e0; color:#e65100;">⏸️ متوقف</span>'
      : tasmRecord.tilawaSurah
        ? '<span class="badge badge-active" style="font-size:0.85rem;">✅ سمّع</span>'
        : '<span class="text-muted">—</span>';

    html += `
      <tr>
        <td style="text-align: center;">${idx + 1}</td>
        <td style="font-weight: 700;">${escapeHtml(s.name)}</td>
        <td style="text-align: center; font-weight: 600; color: var(--text-dark);">${escapeHtml(circleName)}</td>
        <td style="text-align: center;">${attText}</td>
        <td style="text-align: center;">${hifzCol}</td>
        <td style="text-align: center;">${murajaaCol}</td>
        <td style="text-align: center;">${tilawaCol}</td>
      </tr>
    `;
  });

  tbody.innerHTML =
    html ||
    '<tr><td colspan="7" class="text-center text-muted p-4">لا توجد بيانات طلاب نشطين لهذا اليوم</td></tr>';
  openModal("modal-students-followup");
};

window.filterStudentsFollowupModal = function () {
  const q = (
    document.getElementById("search-modal-students-followup")?.value || ""
  )
    .trim()
    .toLowerCase();
  document.querySelectorAll("#students-followup-tbody tr").forEach((row) => {
    row.style.display = row.textContent.toLowerCase().includes(q) ? "" : "none";
  });
};

window.printStudentsFollowup = function () {
  printTableElement("students-followup-table-element", "متابعة الطلاب");
};

window.exportStudentsFollowupExcel = function () {
  const table = document.getElementById("students-followup-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "متابعة_الطلاب" });
  XLSX.writeFile(
    wb,
    `متابعة_الطلاب_${hijriFileStamp()}.xlsx`,
  );
};

window.exportStudentsFollowupPDF = function () {
  directDownloadPDF(
    "students-followup-table-element",
    "متابعة_الطلاب",
    "متابعة الطلاب لليوم",
  );
};

// النقر على بطاقات لوحة النظام
window.openDashboardDetailsModal = function (type) {
  const titleEl = document.getElementById("dashboard-details-modal-title");
  const thead = document.getElementById("dashboard-details-thead");
  const tbody = document.getElementById("dashboard-details-tbody");
  if (!tbody || !thead) return;

  const targetDateStr =
    document.getElementById("dashboard-date-select")?.value ||
    new Date().toISOString().split("T")[0];

  if (type === "students") {
    if (titleEl) titleEl.textContent = `👨‍🎓 كشف الطلاب المسجلين بالمَجْمَع`;
    thead.innerHTML = `
      <tr>
        <th style="width: 45px; text-align: center;">م</th>
        <th>اسم الطالب</th>
        <th>رقم الهوية</th>
        <th>جوال ولي الأمر</th>
        <th>الحلقة</th>
        <th>آخر دخول للنظام</th>
        <th>الحالة</th>
      </tr>
    `;
    const list = (window.appStore?.students || []).filter(
      (s) => s.status === "active",
    );
    let html = "";
    list.forEach((s, idx) => {
      const circle = (window.appStore?.circles || []).find(
        (c) => c.id === s.circleId,
      );
      html += `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td style="font-weight: 700;">${escapeHtml(s.name)}</td>
          <td>${escapeHtml(s.nationalId) || "—"}</td>
          <td>${escapeHtml(s.parentPhone || s.phone) || "—"}</td>
          <td>${circle ? escapeHtml(circle.name) : "غير مسجل"}</td>
          <td dir="ltr" style="text-align: right;">${formatHijriInText(s.lastLogin) || "لم يدخل بعد"}</td>
          <td><span class="badge badge-active">نشط</span></td>
        </tr>
      `;
    });
    tbody.innerHTML =
      html ||
      '<tr><td colspan="7" class="text-center text-muted p-4">لا يوجد طلاب نشطون</td></tr>';
  } else if (type === "teachers") {
    if (titleEl) titleEl.textContent = `👨‍🏫 كشف المعلمين المكلفين بالمَجْمَع`;
    thead.innerHTML = `
      <tr>
        <th style="width: 45px; text-align: center;">م</th>
        <th>اسم المعلم</th>
        <th>رقم الجوال</th>
        <th>الحلقات المكلف بها</th>
        <th>آخر دخول للنظام</th>
      </tr>
    `;
    const list = (window.appStore?.teachers || []).filter(
      (t) => t.status === "active",
    );
    let html = "";
    list.forEach((t, idx) => {
      const circles = (window.appStore?.circles || []).filter(
        (c) =>
          (Array.isArray(c.teacherIds) && c.teacherIds.includes(t.id)) ||
          c.teacherId === t.id,
      );
      const circleNames = circles.map((c) => c.name).join(" ، ") || "غير مكلف";
      html += `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td style="font-weight: 700;">${t.name}</td>
          <td>${t.phone || "—"}</td>
          <td>${circleNames}</td>
          <td dir="ltr" style="text-align: right;">${formatHijriInText(t.lastLogin) || "لم يدخل بعد"}</td>
        </tr>
      `;
    });
    tbody.innerHTML =
      html ||
      '<tr><td colspan="5" class="text-center text-muted p-4">لا يوجد معلمون مسجلون</td></tr>';
  } else if (type === "circles") {
    if (titleEl) titleEl.textContent = `🏛️ قائمة الحلقات القرآنية بالمَجْمَع`;
    thead.innerHTML = `
      <tr>
        <th style="width: 45px; text-align: center;">م</th>
        <th>اسم الحلقة</th>
        <th>المعلم المكلف</th>
        <th style="text-align: center;">عدد الطلاب</th>
        <th>الحالة</th>
      </tr>
    `;
    const list = window.appStore?.circles || [];
    let html = "";
    list.forEach((c, idx) => {
      const assignedTeachers = (window.appStore?.teachers || []).filter(
        (t) =>
          (Array.isArray(c.teacherIds) && c.teacherIds.includes(t.id)) ||
          c.teacherId === t.id,
      );
      const teacherNames =
        assignedTeachers.map((t) => t.name).join(" ، ") || "غير معين";
      const stuCount = (window.appStore?.students || []).filter(
        (s) => studentInCircle(s, c.id) && s.status === "active",
      ).length;
      html += `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td style="font-weight: 700;">${c.name}</td>
          <td>${teacherNames}</td>
          <td style="text-align: center; font-weight: 800;">${stuCount}</td>
          <td><span class="badge badge-active">${c.status || "نشطة"}</span></td>
        </tr>
      `;
    });
    tbody.innerHTML =
      html ||
      '<tr><td colspan="5" class="text-center text-muted p-4">لا توجد حلقات معرفة</td></tr>';
  } else if (type === "present") {
    if (titleEl)
      titleEl.textContent = `🟢 كشف الطلاب الحاضرين ليوم (${formatHijriDate(targetDateStr)})`;
    thead.innerHTML = `
      <tr>
        <th style="width: 45px; text-align: center;">م</th>
        <th>اسم الطالب</th>
        <th>الحلقة</th>
        <th>حالة الحضور</th>
        <th>ملاحظات</th>
      </tr>
    `;
    const presentAtt = (window.appStore?.attendance || []).filter(
      (a) =>
        a.date === targetDateStr &&
        (a.status === "present" || a.status === "late"),
    );
    let html = "";
    presentAtt.forEach((att, idx) => {
      const s = (window.appStore?.students || []).find(
        (st) => st.id === att.studentId,
      );
      if (!s) return;
      const circle = (window.appStore?.circles || []).find(
        (c) => c.id === s.circleId,
      );
      const statusLabel = att.status === "present" ? "🟢 حاضر" : "🟡 متأخر";
      html += `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td style="font-weight: 700;">${escapeHtml(s.name)}</td>
          <td>${escapeHtml(circle ? circle.name : "غير مسجل")}</td>
          <td><span class="badge ${att.status === "present" ? "badge-active" : "badge-warning"}">${statusLabel}</span></td>
          <td>${escapeHtml(att.notes) || "—"}</td>
        </tr>
      `;
    });
    tbody.innerHTML =
      html ||
      '<tr><td colspan="5" class="text-center text-muted p-4">لا يوجد طلاب حاضرون في هذا التاريخ</td></tr>';
  }

  openModal("modal-dashboard-details");
};

window.filterDashboardDetailsModal = function () {
  const q = (
    document.getElementById("search-modal-dashboard-details")?.value || ""
  )
    .trim()
    .toLowerCase();
  document.querySelectorAll("#dashboard-details-tbody tr").forEach((row) => {
    row.style.display = row.textContent.toLowerCase().includes(q) ? "" : "none";
  });
};

window.printDashboardDetails = function () {
  const title =
    document.getElementById("dashboard-details-modal-title")?.textContent ||
    "بيانات لوحة النظام";
  printTableElement("dashboard-details-table-element", title);
};

window.exportDashboardDetailsExcel = function () {
  const table = document.getElementById("dashboard-details-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "بيانات_لوحة_النظام" });
  XLSX.writeFile(
    wb,
    `لوحة_النظام_${hijriFileStamp()}.xlsx`,
  );
};

window.exportDashboardDetailsPDF = function () {
  const title =
    document.getElementById("dashboard-details-modal-title")?.textContent ||
    "لوحة_النظام";
  directDownloadPDF(
    "dashboard-details-table-element",
    "بيانات_لوحة_النظام",
    title,
  );
};

// إدارة الحلقات
window.switchComplexSection = function (section) {
  const btnCircles = document.getElementById("hub-btn-circles");
  const btnTeachers = document.getElementById("hub-btn-teachers");
  const btnStudents = document.getElementById("hub-btn-students");

  const secCircles = document.getElementById("sec-complex-circles");
  const secTeachers = document.getElementById("sec-complex-teachers");
  const secStudents = document.getElementById("sec-complex-students");

  [btnCircles, btnTeachers, btnStudents].forEach((btn) => {
    if (btn) {
      btn.style.borderColor = "var(--border-color)";
      const h3 = btn.querySelector("h3");
      if (h3) h3.style.color = "var(--text-dark)";
    }
  });

  [secCircles, secTeachers, secStudents].forEach((sec) => {
    if (sec) {
      sec.classList.add("style-hidden");
      sec.style.display = "none";
    }
  });

  if (section === "circles") {
    if (btnCircles) {
      btnCircles.style.borderColor = "var(--primary-brown)";
      const h3 = btnCircles.querySelector("h3");
      if (h3) h3.style.color = "var(--primary-brown)";
    }
    if (secCircles) {
      secCircles.classList.remove("style-hidden");
      secCircles.style.display = "block";
    }
    renderCirclesCards();
  } else if (section === "teachers") {
    if (btnTeachers) {
      btnTeachers.style.borderColor = "var(--primary-brown)";
      const h3 = btnTeachers.querySelector("h3");
      if (h3) h3.style.color = "var(--primary-brown)";
    }
    if (secTeachers) {
      secTeachers.classList.remove("style-hidden");
      secTeachers.style.display = "block";
    }
    renderTeachersTable();
  } else if (section === "students") {
    if (btnStudents) {
      btnStudents.style.borderColor = "var(--primary-brown)";
      const h3 = btnStudents.querySelector("h3");
      if (h3) h3.style.color = "var(--primary-brown)";
    }
    if (secStudents) {
      secStudents.classList.remove("style-hidden");
      secStudents.style.display = "block";
    }
    renderStudentsTable();
  }
};

window.renderCirclesCards = function () {
  const container = document.getElementById("circles-cards-container");
  if (!container) return;

  const searchVal = (document.getElementById("search-circles")?.value || "")
    .trim()
    .toLowerCase();
  let circlesList = window.appStore?.circles || [];

  const filtered = circlesList
    .filter((c) => c.name && c.name.toLowerCase().includes(searchVal))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state-card" style="grid-column: 1 / -1; padding: 2.5rem; text-align: center;">
        <h3>لا توجد حلقات مضافة بعد</h3>
        <p class="text-muted">اضغط على زر (إضافة حلقة جديدة) لإنشاء الحلقة الأولى بالمَجْمَع</p>
      </div>
    `;
    return;
  }

  let html = "";
  filtered.forEach((circle) => {
    let assignedTeachers = [];
    if (Array.isArray(circle.teacherIds) && circle.teacherIds.length > 0) {
      assignedTeachers = (window.appStore?.teachers || []).filter((t) =>
        circle.teacherIds.includes(t.id),
      );
    } else if (circle.teacherId) {
      const singleTeacher = (window.appStore?.teachers || []).find(
        (t) => t.id === circle.teacherId,
      );
      if (singleTeacher) assignedTeachers.push(singleTeacher);
    }

    const teacherNamesStr =
      assignedTeachers.length > 0
        ? assignedTeachers.map((t) => t.name).join(" ، ")
        : "غير معين";
    const circleStudents = (window.appStore?.students || []).filter(
      (s) => studentInCircle(s, circle.id) && s.status === "active",
    );

    html += `
      <div class="circle-card" style="background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 10px; padding: 1.25rem;">
        <div class="circle-header flex-between mb-2">
          <div class="circle-title">
            <h3 style="font-size: 1.15rem; font-weight: 800; color: var(--primary-brown); margin-bottom: 2px;">${escapeHtml(circle.name)}</h3>${circle.excludeTamayuz === true ? '<span class="badge" style="background:#fdecea; color:#c62828; font-size:0.75rem; font-weight:700;">مستثناة من التميز</span>' : ""}
            <p class="text-muted" style="font-size: 0.82rem; margin: 0;">جامع الهدى</p>
          </div>
          <span class="badge badge-active">${circle.status || "نشطة"}</span>
        </div>

        <div class="circle-stats-row flex-between p-2 mb-2" style="background: var(--bg-soft-panel); border-radius: 6px;">
          <div>
            <div style="font-size: 1.1rem; font-weight: 800; color: var(--primary-brown);">${circleStudents.length}</div>
            <div style="font-size: 0.75rem; color: #666;">عدد الطلاب</div>
          </div>
          <div>
            <div style="font-size: 1.1rem; font-weight: 800; color: #0b6b7d;">${assignedTeachers.length}</div>
            <div style="font-size: 0.75rem; color: #666;">عدد المعلمين</div>
          </div>
        </div>

        <div class="circle-teacher-info mb-3" style="font-size: 0.85rem;">
          <strong>المعلمون:</strong> <span class="text-muted">${escapeHtml(teacherNamesStr)}</span>
        </div>

        <div class="circle-card-actions flex-align-gap">
          <button class="btn btn-outline-brown btn-sm" style="flex: 1;" onclick="openModalEditCircle('${circle.id}')">تعديل</button>
          <button class="btn btn-danger btn-sm" style="flex: 1;" onclick="deleteCircle('${circle.id}')">حذف</button>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
};

window.openModalAddCircle = function () {
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };

  const titleEl = document.getElementById("modal-circle-title");
  if (titleEl) titleEl.textContent = "إضافة حلقة جديدة بالمَجْمَع";

  setVal("edit-circle-id", "");
  setVal("circle-name", "");
  setVal("search-modal-teachers", "");
  setVal("search-modal-students", "");
  const exclEl = document.getElementById("circle-exclude-tamayuz");
  if (exclEl) exclEl.checked = false;

  populateCircleTeachersList([]);
  populateCircleStudentsList([]);

  openModal("modal-add-circle");
};

window.openModalEditCircle = function (circleId) {
  const circle = (window.appStore?.circles || []).find(
    (c) => c.id === circleId,
  );
  if (!circle) return;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };

  const titleEl = document.getElementById("modal-circle-title");
  if (titleEl) titleEl.textContent = `تعديل حلقة: ${circle.name}`;

  setVal("edit-circle-id", circle.id);
  setVal("circle-name", circle.name);
  setVal("search-modal-teachers", "");
  setVal("search-modal-students", "");
  const exclEl = document.getElementById("circle-exclude-tamayuz");
  if (exclEl) exclEl.checked = circle.excludeTamayuz === true;

  const currentTeacherIds =
    circle.teacherIds || (circle.teacherId ? [circle.teacherId] : []);
  const currentStudents = (window.appStore?.students || [])
    .filter((s) => studentInCircle(s, circleId))
    .map((s) => s.id);

  populateCircleTeachersList(currentTeacherIds);
  populateCircleStudentsList(currentStudents);

  openModal("modal-add-circle");
};

window.populateCircleTeachersList = function (selectedIds = []) {
  const container = document.getElementById("circle-teachers-list");
  if (!container) return;

  const teachers = window.appStore?.teachers || [];
  if (teachers.length === 0) {
    container.innerHTML =
      '<p class="text-muted p-2" style="font-size:0.85rem;">لا يوجد معلمون مسجلون بعد</p>';
    return;
  }

  let html = "";
  teachers.forEach((t) => {
    const isChecked = selectedIds.includes(t.id) ? "checked" : "";
    html += `
      <label class="checkbox-item-row p-1 mb-1" style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer; font-size: 0.88rem;">
        <input type="checkbox" name="circle_teachers" value="${t.id}" ${isChecked}>
        <span>${t.name}</span>
      </label>
    `;
  });
  container.innerHTML = html;
};

window.populateCircleStudentsList = function (selectedStudentIds = []) {
  const container = document.getElementById("circle-students-list");
  if (!container) return;

  const students = (window.appStore?.students || []).filter(
    (s) => s.status === "active",
  );
  if (students.length === 0) {
    container.innerHTML =
      '<p class="text-muted p-2" style="font-size:0.85rem;">لا يوجد طلاب نشطون مسجلون</p>';
    return;
  }

  // اختيار طالب من حلقة أخرى يضيفه إلى هذه الحلقة كحلقة إضافية دون إخراجه من
  // حلقته الأساسية (كان يُنقل بصمت فيختفي من حلقته الأولى)
  const circles = window.appStore?.circles || [];
  const editId = document.getElementById("edit-circle-id")?.value || "";
  let html = "";
  students.forEach((s) => {
    const isChecked = selectedStudentIds.includes(s.id) ? "checked" : "";
    const primary = circles.find((c) => c.id === s.circleId);
    const note =
      primary && s.circleId !== editId
        ? ` <small class="text-muted">(حلقته الأساسية: ${escapeHtml(primary.name)})</small>`
        : "";
    html += `
      <label class="checkbox-item-row p-1 mb-1" style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer; font-size: 0.88rem;">
        <input type="checkbox" name="circle_students" value="${s.id}" ${isChecked}>
        <span>${escapeHtml(s.name)}${note}</span>
      </label>
    `;
  });
  container.innerHTML = html;
};

window.filterCircleModalTeachers = function () {
  const q = (document.getElementById("search-modal-teachers")?.value || "")
    .trim()
    .toLowerCase();
  document
    .querySelectorAll("#circle-teachers-list .checkbox-item-row")
    .forEach((el) => {
      el.style.display = el.textContent.toLowerCase().includes(q)
        ? "flex"
        : "none";
    });
};

window.filterCircleModalStudents = function () {
  const q = (document.getElementById("search-modal-students")?.value || "")
    .trim()
    .toLowerCase();
  document
    .querySelectorAll("#circle-students-list .checkbox-item-row")
    .forEach((el) => {
      el.style.display = el.textContent.toLowerCase().includes(q)
        ? "flex"
        : "none";
    });
};

// يطبّق اختيار طلاب الحلقة: من ليس له حلقة تصبح أساسيته، ومن له حلقة أخرى تُضاف
// هذه كحلقة إضافية (لا يخرج من حلقته الأولى). وعند إلغاء اختياره من حلقته الأساسية
// تُرقّى حلقته الإضافية الأولى (إن وجدت) أساسيةً حتى لا يختفي من كل الحلقات.
// الطلاب غير النشطين لا يظهرون في القائمة فلا يُمسّون.
function applyCircleMembership(circleId, selectedIds) {
  (window.appStore?.students || []).forEach((s) => {
    if (s.status !== "active") return;
    const selected = selectedIds.includes(s.id);
    const extras = Array.isArray(s.extraCircleIds) ? s.extraCircleIds : [];
    const inExtras = extras.includes(circleId);
    let changed = false;

    if (selected) {
      if (s.circleId === circleId || inExtras) return;
      if (!s.circleId) s.circleId = circleId;
      else s.extraCircleIds = [...extras, circleId];
      changed = true;
    } else if (s.circleId === circleId) {
      s.circleId = extras[0] || "";
      s.extraCircleIds = extras.slice(1);
      changed = true;
    } else if (inExtras) {
      s.extraCircleIds = extras.filter((id) => id !== circleId);
      changed = true;
    }

    if (changed && typeof saveToCloud === "function")
      saveToCloud("students", s.id, s);
  });
}

window.handleSaveCircle = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const editId = document.getElementById("edit-circle-id")?.value;
  const name = (document.getElementById("circle-name")?.value || "").trim();

  if (!name) {
    alert("يرجى إدخال اسم الحلقة.");
    return;
  }

  const selectedTeachers = [];
  document
    .querySelectorAll('input[name="circle_teachers"]:checked')
    .forEach((cb) => {
      selectedTeachers.push(cb.value);
    });

  const selectedStudents = [];
  document
    .querySelectorAll('input[name="circle_students"]:checked')
    .forEach((cb) => {
      selectedStudents.push(cb.value);
    });

  if (!window.appStore.circles) window.appStore.circles = [];
  const excludeTamayuz =
    document.getElementById("circle-exclude-tamayuz")?.checked === true;

  if (editId) {
    const circle = window.appStore.circles.find((c) => c.id === editId);
    if (circle) {
      circle.name = name;
      circle.teacherIds = selectedTeachers;
      circle.teacherId = selectedTeachers[0] || "";
      circle.excludeTamayuz = excludeTamayuz;
      if (typeof saveToCloud === "function")
        saveToCloud("circles", circle.id, circle);
    }

    applyCircleMembership(editId, selectedStudents);

    alert("✅ تم تعديل بيانات الحلقة بنجاح!");
  } else {
    const newCircleId = "c_" + Date.now();
    const newCircle = {
      id: newCircleId,
      name: name,
      mosque: "جامع الهدى",
      teacherIds: selectedTeachers,
      teacherId: selectedTeachers[0] || "",
      status: "نشطة",
      excludeTamayuz,
      createdAt: Date.now(),
    };

    window.appStore.circles.push(newCircle);
    if (typeof saveToCloud === "function")
      saveToCloud("circles", newCircle.id, newCircle);

    applyCircleMembership(newCircleId, selectedStudents);

    alert("✅ تم إنشاء الحلقة بنجاح!");
  }

  if (typeof saveLocalStore === "function") saveLocalStore();
  closeModal("modal-add-circle");
  renderCirclesCards();
  if (typeof updateCircleDropdowns === "function") updateCircleDropdowns();
};

window.deleteCircle = function (circleId) {
  const circle = (window.appStore?.circles || []).find(
    (c) => c.id === circleId,
  );
  if (!circle) return;

  if (!confirm(`هل أنت متأكد من حذف حلقة (${circle.name}) نهائياً؟`)) return;

  window.appStore.circles = (window.appStore.circles || []).filter(
    (c) => c.id !== circleId,
  );

  (window.appStore?.students || []).forEach((s) => {
    const extras = Array.isArray(s.extraCircleIds) ? s.extraCircleIds : [];
    let changed = false;
    if (extras.includes(circleId)) {
      s.extraCircleIds = extras.filter((id) => id !== circleId);
      changed = true;
    }
    if (s.circleId === circleId) {
      s.circleId = (s.extraCircleIds || [])[0] || "";
      s.extraCircleIds = (s.extraCircleIds || []).slice(1);
      changed = true;
    }
    if (changed && typeof saveToCloud === "function")
      saveToCloud("students", s.id, s);
  });

  if (typeof saveToCloud === "function")
    saveToCloud("circles", circleId, null, true);
  if (typeof saveLocalStore === "function") saveLocalStore();

  alert(`✅ تم حذف حلقة (${circle.name}) بنجاح!`);
  renderCirclesCards();
  if (typeof updateCircleDropdowns === "function") updateCircleDropdowns();
};

// إدارة المعلمين
window.switchTeacherSubTab = function (tab) {
  const btnList = document.getElementById("tab-btn-teachers-list");
  const btnAtt = document.getElementById("tab-btn-teachers-attendance");
  const boxList = document.getElementById("box-teachers-list-table");
  const boxAtt = document.getElementById("box-teachers-attendance-table");

  if (tab === "list") {
    btnList?.classList.add("active");
    btnAtt?.classList.remove("active");
    if (boxList) {
      boxList.classList.remove("style-hidden");
      boxList.style.display = "block";
    }
    if (boxAtt) {
      boxAtt.classList.add("style-hidden");
      boxAtt.style.display = "none";
    }
    renderTeachersTable();
  } else {
    btnAtt?.classList.add("active");
    btnList?.classList.remove("active");
    if (boxAtt) {
      boxAtt.classList.remove("style-hidden");
      boxAtt.style.display = "block";
    }
    if (boxList) {
      boxList.classList.add("style-hidden");
      boxList.style.display = "none";
    }
    renderTeachersAttendanceTable();
  }
};

// ===== وظائف الموظفين: القائمة في الإعدادات (يضيف عليها المدير)، وتُختار لكل شخص =====
const DEFAULT_STAFF_ROLES = ["مدير", "إداري", "معلم", "مساعد معلم", "مدرب", "حارس"];
const DEFAULT_TEACHER_JOB_ROLE = "معلم";
window.getStaffRoles = function () {
  const saved = window.appStore?.settings?.staffRoles;
  const list =
    Array.isArray(saved) && saved.length ? saved : DEFAULT_STAFF_ROLES;
  return list.map((r) => String(r || "").trim()).filter(Boolean);
};
window.getTeacherJobRole = function (t) {
  return (t && String(t.jobRole || "").trim()) || DEFAULT_TEACHER_JOB_ROLE;
};
function staffRoleOptionsHtml(selected) {
  const roles = getStaffRoles();
  const sel = String(selected || "").trim() || DEFAULT_TEACHER_JOB_ROLE;
  const list = roles.includes(sel) ? roles : [...roles, sel];
  return list
    .map(
      (r) =>
        `<option value="${escapeHtml(r)}" ${r === sel ? "selected" : ""}>${escapeHtml(r)}</option>`,
    )
    .join("");
}
window.renderStaffRolesCard = function () {
  const box = document.getElementById("staff-roles-list");
  if (!box) return;
  const used = new Map();
  (window.appStore?.teachers || []).forEach((t) => {
    const r = getTeacherJobRole(t);
    used.set(r, (used.get(r) || 0) + 1);
  });
  box.innerHTML = getStaffRoles()
    .map(
      (r, i) =>
        `<span style="display:inline-flex; align-items:center; gap:6px; background:var(--bg-soft-panel, #f6f1e7); border:1px solid var(--border-color, #e0d6c3); border-radius:999px; padding:4px 6px 4px 12px; font-weight:700;">${escapeHtml(r)} <small class="text-muted">(${used.get(r) || 0})</small><button type="button" title="حذف" onclick="removeStaffRole(${i})" style="border:none; background:#f3dede; color:#c62828; border-radius:50%; width:22px; height:22px; cursor:pointer; font-weight:900; line-height:1;">×</button></span>`,
    )
    .join("");
};
function saveStaffRolesList(list) {
  if (!window.appStore.settings) window.appStore.settings = {};
  window.appStore.settings.staffRoles = list;
  // يُرسل الحقل وحده دمجاً فلا يمس بقية الإعدادات
  if (typeof saveToCloud === "function")
    saveToCloud("settings", "main_settings", { staffRoles: list });
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderStaffRolesCard();
}
window.addStaffRole = function () {
  if (window.currentUser?.role !== window.ROLES.ADMIN) {
    alert("⚠️ إدارة الوظائف متاحة للمدير فقط.");
    return;
  }
  const input = document.getElementById("staff-role-new");
  const name = String(input?.value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 30);
  if (!name) {
    alert("اكتب اسم الوظيفة أولاً.");
    return;
  }
  const roles = getStaffRoles();
  if (roles.includes(name)) {
    alert("هذه الوظيفة موجودة.");
    return;
  }
  saveStaffRolesList([...roles, name]);
  if (input) input.value = "";
};
window.removeStaffRole = function (index) {
  if (window.currentUser?.role !== window.ROLES.ADMIN) {
    alert("⚠️ إدارة الوظائف متاحة للمدير فقط.");
    return;
  }
  const roles = getStaffRoles();
  const name = roles[index];
  if (!name) return;
  const usedBy = (window.appStore?.teachers || []).filter(
    (t) => getTeacherJobRole(t) === name,
  ).length;
  if (usedBy > 0) {
    alert(
      `⚠️ لا يمكن حذف (${name}) لأنها وظيفة (${usedBy}) من الموظفين. غيّر وظيفتهم أولاً.`,
    );
    return;
  }
  if (roles.length <= 1) {
    alert("⚠️ لا بد من وظيفة واحدة على الأقل.");
    return;
  }
  if (!confirm(`حذف الوظيفة (${name}) من القائمة؟`)) return;
  saveStaffRolesList(roles.filter((r, i) => i !== index));
};

window.renderTeachersTable = function () {
  const tbody = document.getElementById("teachers-table-body");
  if (!tbody) return;

  const searchVal = (document.getElementById("search-teachers")?.value || "")
    .trim()
    .toLowerCase();
  const teachers = window.appStore?.teachers || [];

  const filtered = teachers
    .filter(
      (t) =>
        (t.name && t.name.toLowerCase().includes(searchVal)) ||
        (t.phone && String(t.phone).includes(searchVal)),
    )
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="text-center text-muted p-4">لا يوجد معلمون مسجلون</td></tr>';
    return;
  }

  let html = "";
  filtered.forEach((t) => {
    const teacherCircles = (window.appStore?.circles || []).filter(
      (c) =>
        (Array.isArray(c.teacherIds) && c.teacherIds.includes(t.id)) ||
        c.teacherId === t.id,
    );
    const circleNamesStr =
      teacherCircles.length > 0
        ? teacherCircles.map((c) => c.name).join(" ، ")
        : "غير مكلف";
    const financeBadge = t.isFinance
      ? '<span class="badge" style="background:#0b6b7d; color:#fff; margin-right:4px;">مسؤول مالي</span>'
      : "";

    html += `
      <tr>
        <td style="font-weight: 700;">${escapeHtml(t.name)} ${financeBadge} <span class="badge" style="background:#eef3f6; color:#37515f; font-size:0.72rem; font-weight:700;">${escapeHtml(getTeacherJobRole(t))}</span></td>
        <td>${escapeHtml(t.phone) || "—"}</td>
        <td><span style="font-weight: 600; color: var(--text-dark);">${escapeHtml(circleNamesStr)}</span></td>
        <td dir="ltr" class="text-muted" style="text-align: right;">${formatHijriInText(t.lastLogin) || "لم يدخل بعد"}</td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <button class="btn btn-outline-brown btn-sm" onclick="openModalEditTeacher('${t.id}')">تعديل</button>
            <button class="btn ${t.status === "suspended" ? "btn-success" : "btn-danger"} btn-sm" onclick="toggleTeacherStatus('${t.id}')">
              ${t.status === "suspended" ? "تفعيل" : "إيقاف"}
            </button>
            <button class="btn btn-danger btn-sm" onclick="deleteTeacher('${t.id}')">حذف</button>
          </div>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
};

window.openModalAddTeacher = function () {
  const nameEl = document.getElementById("teach-name");
  const phoneEl = document.getElementById("teach-phone");
  const finCb = document.getElementById("add-teach-is-finance");
  if (nameEl) nameEl.value = "";
  if (phoneEl) phoneEl.value = "";
  if (finCb) finCb.checked = false;
  const roleSel = document.getElementById("teach-job-role");
  if (roleSel) roleSel.innerHTML = staffRoleOptionsHtml(DEFAULT_TEACHER_JOB_ROLE);

  const container = document.getElementById(
    "teacher-circles-checkbox-container",
  );
  if (container) {
    let html = "";
    (window.appStore?.circles || []).forEach((c) => {
      html += `
        <label class="checkbox-item-row p-1 mb-1" style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer; font-size: 0.88rem;">
          <input type="checkbox" name="teacher_circles" value="${c.id}">
          <span>${c.name}</span>
        </label>
      `;
    });
    container.innerHTML =
      html ||
      '<p class="text-muted p-2" style="font-size:0.85rem;">لا توجد حلقات معرفة</p>';
  }

  openModal("modal-add-teacher");
};

window.handleAddTeacher = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const name = (document.getElementById("teach-name")?.value || "").trim();
  const phone = (document.getElementById("teach-phone")?.value || "").trim();
  const isFinance = Boolean(
    document.getElementById("add-teach-is-finance")?.checked,
  );

  if (!name || !phone) {
    alert("يرجى إدخال اسم المعلم ورقم الجوال.");
    return;
  }

  const selectedCircles = [];
  document
    .querySelectorAll('input[name="teacher_circles"]:checked')
    .forEach((cb) => {
      selectedCircles.push(cb.value);
    });

  const newTeacherId = "t_" + Date.now();
  const newTeacher = {
    id: newTeacherId,
    userId: "u_t_" + Date.now(),
    name: name,
    phone: phone,
    isFinance: isFinance,
    jobRole:
      (document.getElementById("teach-job-role")?.value || "").trim() ||
      DEFAULT_TEACHER_JOB_ROLE,
    status: "active",
    lastLogin: "لم يدخل بعد",
    createdAt: Date.now(),
  };

  if (!window.appStore.teachers) window.appStore.teachers = [];
  window.appStore.teachers.push(newTeacher);

  if (!window.appStore.users) window.appStore.users = [];
  window.appStore.users.push({
    id: newTeacher.userId,
    name: name,
    phone: phone,
    role: "teacher",
    username: phone,
    pass: "1234",
    status: "active",
    createdAt: Date.now(),
  });

  (window.appStore?.circles || []).forEach((c) => {
    if (selectedCircles.includes(c.id)) {
      if (!Array.isArray(c.teacherIds)) c.teacherIds = [];
      if (!c.teacherIds.includes(newTeacherId)) c.teacherIds.push(newTeacherId);
      if (!c.teacherId) c.teacherId = newTeacherId;
      if (typeof saveToCloud === "function") saveToCloud("circles", c.id, c);
    }
  });

  if (typeof saveToCloud === "function") {
    saveToCloud("teachers", newTeacher.id, newTeacher);
    saveToCloud("users", newTeacher.userId, {
      id: newTeacher.userId,
      name: name,
      phone: phone,
      role: "teacher",
      username: phone,
      pass: "1234",
      status: "active",
    });
  }

  if (typeof saveLocalStore === "function") saveLocalStore();
  closeModal("modal-add-teacher");
  alert("✅ تم إضافة المعلم بنجاح! (الرقم السري الافتراضي: 1234)");
  renderTeachersTable();
  if (typeof updateCircleDropdowns === "function") updateCircleDropdowns();
};

window.openModalEditTeacher = function (teacherId) {
  const teacher = (window.appStore?.teachers || []).find(
    (t) => t.id === teacherId,
  );
  if (!teacher) return;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val !== undefined && val !== null ? val : "";
  };

  setVal("edit-teach-id", teacher.id);
  setVal("edit-teach-name", teacher.name);
  setVal("edit-teach-phone", teacher.phone || "");

  const userRec = (window.appStore?.users || []).find(
    (u) =>
      u.id === teacher.userId ||
      u.id === teacher.id ||
      u.username === teacher.phone,
  );
  setVal("edit-teach-password", userRec ? userRec.pass : "1234");

  const finCb = document.getElementById("edit-teach-is-finance");
  if (finCb) finCb.checked = Boolean(teacher.isFinance);
  const editRoleSel = document.getElementById("edit-teach-job-role");
  if (editRoleSel) editRoleSel.innerHTML = staffRoleOptionsHtml(getTeacherJobRole(teacher));

  const container = document.getElementById(
    "edit-teacher-circles-checkbox-container",
  );
  if (container) {
    let html = "";
    (window.appStore?.circles || []).forEach((c) => {
      const isChecked =
        (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacher.id)) ||
        c.teacherId === teacher.id
          ? "checked"
          : "";
      html += `
        <label class="checkbox-item-row p-1 mb-1" style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer; font-size: 0.88rem;">
          <input type="checkbox" name="edit_teacher_circles" value="${c.id}" ${isChecked}>
          <span>${c.name}</span>
        </label>
      `;
    });
    container.innerHTML =
      html ||
      '<p class="text-muted p-2" style="font-size:0.85rem;">لا توجد حلقات معرفة</p>';
  }

  openModal("modal-edit-teacher");
};

window.handleSaveTeacherEdit = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const teacherId = document.getElementById("edit-teach-id")?.value;
  const teacher = (window.appStore?.teachers || []).find(
    (t) => t.id === teacherId,
  );
  if (!teacher) return;

  const name = (document.getElementById("edit-teach-name")?.value || "").trim();
  const phone = (
    document.getElementById("edit-teach-phone")?.value || ""
  ).trim();
  const password = (
    document.getElementById("edit-teach-password")?.value || "1234"
  ).trim();
  const isFinance = Boolean(
    document.getElementById("edit-teach-is-finance")?.checked,
  );

  if (!name || !phone) {
    alert("يرجى إدخال اسم المعلم ورقم الجوال.");
    return;
  }

  const selectedCircles = [];
  document
    .querySelectorAll('input[name="edit_teacher_circles"]:checked')
    .forEach((cb) => {
      selectedCircles.push(cb.value);
    });

  teacher.name = name;
  teacher.phone = phone;
  teacher.isFinance = isFinance;
  const jobRoleVal = (
    document.getElementById("edit-teach-job-role")?.value || ""
  ).trim();
  if (jobRoleVal) teacher.jobRole = jobRoleVal;

  let userRec = (window.appStore?.users || []).find(
    (u) =>
      u.id === teacher.userId ||
      u.id === teacher.id ||
      u.username === teacher.phone,
  );
  if (userRec) {
    userRec.name = name;
    userRec.phone = phone;
    userRec.username = phone;
    userRec.pass = password || "1234";
    if (typeof saveToCloud === "function")
      saveToCloud("users", userRec.id, userRec);
  } else {
    userRec = {
      id: teacher.userId || "u_" + teacher.id,
      name: name,
      phone: phone,
      role: "teacher",
      username: phone,
      pass: password || "1234",
      status: teacher.status || "active",
      createdAt: Date.now(),
    };
    if (!window.appStore.users) window.appStore.users = [];
    window.appStore.users.push(userRec);
    teacher.userId = userRec.id;
    if (typeof saveToCloud === "function")
      saveToCloud("users", userRec.id, userRec);
  }

  if (typeof saveToCloud === "function")
    saveToCloud("teachers", teacher.id, teacher);

  (window.appStore?.circles || []).forEach((c) => {
    if (!Array.isArray(c.teacherIds)) c.teacherIds = [];
    if (selectedCircles.includes(c.id)) {
      if (!c.teacherIds.includes(teacher.id)) c.teacherIds.push(teacher.id);
      if (!c.teacherId) c.teacherId = teacher.id;
    } else {
      c.teacherIds = c.teacherIds.filter((id) => id !== teacher.id);
      if (c.teacherId === teacher.id) c.teacherId = c.teacherIds[0] || "";
    }
    if (typeof saveToCloud === "function") saveToCloud("circles", c.id, c);
  });

  if (typeof saveLocalStore === "function") saveLocalStore();
  closeModal("modal-edit-teacher");
  alert("✅ تم اعتماد وتحديث بيانات المعلم بنجاح!");
  renderTeachersTable();
  if (typeof updateCircleDropdowns === "function") updateCircleDropdowns();
};

window.deleteTeacher = function (teacherId) {
  const teacher = (window.appStore?.teachers || []).find(
    (t) => t.id === teacherId,
  );
  if (!teacher) return;

  if (
    !confirm(`هل أنت متأكد من حذف المعلم (${teacher.name}) نهائياً من النظام؟`)
  )
    return;

  window.appStore.teachers = (window.appStore.teachers || []).filter(
    (t) => t.id !== teacherId,
  );
  window.appStore.users = (window.appStore.users || []).filter(
    (u) => u.id !== teacher.userId && u.id !== teacher.id,
  );

  (window.appStore?.circles || []).forEach((c) => {
    if (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacherId)) {
      c.teacherIds = c.teacherIds.filter((id) => id !== teacherId);
      if (c.teacherId === teacherId) c.teacherId = c.teacherIds[0] || "";
      if (typeof saveToCloud === "function") saveToCloud("circles", c.id, c);
    }
  });

  if (typeof saveToCloud === "function") {
    saveToCloud("teachers", teacherId, null, true);
    if (teacher.userId) saveToCloud("users", teacher.userId, null, true);
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  alert(`✅ تم حذف المعلم (${teacher.name}) بنجاح!`);
  renderTeachersTable();
  if (typeof updateCircleDropdowns === "function") updateCircleDropdowns();
};

window.toggleTeacherStatus = function (teacherId) {
  const teacher = (window.appStore?.teachers || []).find(
    (t) => t.id === teacherId,
  );
  if (!teacher) return;

  teacher.status = teacher.status === "active" ? "suspended" : "active";
  if (typeof saveToCloud === "function")
    saveToCloud("teachers", teacher.id, teacher);

  const userRec = (window.appStore?.users || []).find(
    (u) => u.id === teacher.userId || u.id === teacher.id,
  );
  if (userRec) {
    userRec.status = teacher.status;
    if (typeof saveToCloud === "function")
      saveToCloud("users", userRec.id, userRec);
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  renderTeachersTable();
};

window.renderTeachersAttendanceTable = function () {
  const tbody = document.getElementById("teachers-attendance-table-body");
  const thead = document.querySelector(
    "#teachers-attendance-table-element thead",
  );
  if (!tbody) return;

  if (thead) {
    thead.innerHTML = `
      <tr>
        <th style="width: 45px; text-align: center">م</th>
        <th>الاسم</th>
        <th>الحلقات المكلف بها</th>
        <th>وقت التحضير</th>
        <th>حالة الحضور (تحضير يدوي للمدير)</th>
        <th>ملاحظة المدير</th>
      </tr>
    `;
  }

  const dateVal =
    document.getElementById("teacher-attendance-date-select")?.value ||
    new Date().toISOString().split("T")[0];
  const searchVal = (
    document.getElementById("search-teacher-attendance")?.value || ""
  )
    .trim()
    .toLowerCase();

  const directorName =
    window.appStore?.settings?.directorName || "صالح ال ناشع";
  const directorObj = {
    id: "admin_main",
    name: `${directorName} (المدير)`,
    isDirector: true,
    circleNames: "إداري",
  };

  const teachers = window.appStore?.teachers || [];
  let combinedList = [directorObj, ...teachers];

  if (searchVal) {
    combinedList = combinedList.filter(
      (t) => t.name && t.name.toLowerCase().includes(searchVal),
    );
  }

  if (combinedList.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="text-center text-muted p-3">لا يوجد معلمون مطابقون</td></tr>';
    return;
  }

  let html = "";
  combinedList.forEach((t, idx) => {
    const record =
      (window.appStore?.teacherAttendance || []).find(
        (a) => a.teacherId === t.id && a.date === dateVal,
      ) || {};
    let circleNames = t.circleNames;
    if (!circleNames) {
      const circles = (window.appStore?.circles || []).filter(
        (c) =>
          (Array.isArray(c.teacherIds) && c.teacherIds.includes(t.id)) ||
          c.teacherId === t.id,
      );
      circleNames = circles.map((c) => c.name).join(" ، ") || "غير مكلف";
    }

    html += `
      <tr style="${t.isDirector ? "background: #fdfbf7;" : ""}">
        <td style="text-align: center;">${idx + 1}</td>
        <td style="font-weight: 800; color: ${t.isDirector ? "var(--primary-brown)" : "inherit"};">${escapeHtml(t.name)}${t.status === "suspended" ? ' <span class="badge" style="background:#9e9e9e; color:#fff; font-size:0.7rem;">موقوف</span>' : ""}</td>
        <td><span style="font-weight: 600; color: var(--text-dark);">${circleNames}</span></td>
        <td>${record.time ? `🕒 ${record.time}` : '<span class="text-muted">لم يُرصد بعد</span>'}</td>
        <td>
          <select class="form-control" style="font-weight: 700;" onchange="setTeacherAttendanceByAdmin('${t.id}', this.value)">
            <option value="" ${!record.status ? "selected" : ""}>— لم يحدد —</option>
            <option value="present" ${record.status === "present" ? "selected" : ""}>🟢 حاضر</option>
            <option value="absent" ${record.status === "absent" ? "selected" : ""}>🔴 غائب</option>
            <option value="late" ${record.status === "late" ? "selected" : ""}>🟡 متأخر</option>
            <option value="excused" ${record.status === "excused" ? "selected" : ""}>🔵 مستأذن</option>
          </select>${teacherAttendanceExtraNoteHtml(t.id, dateVal, record.status)}
        </td>
        <td>
          <input type="text" class="form-control" placeholder="ملاحظة إدارية..." value="${escapeHtml(record.notes)}" onchange="updateTeacherAttendanceNotes('${t.id}', this.value)">
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
};

window.setTeacherAttendanceByAdmin = function (teacherId, status) {
  const dateVal =
    document.getElementById("teacher-attendance-date-select")?.value ||
    new Date().toISOString().split("T")[0];
  const nowTime = new Date().toLocaleTimeString("ar-SA", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const recordId = `t_att_${teacherId}_${dateVal}`;

  if (!window.appStore.teacherAttendance)
    window.appStore.teacherAttendance = [];
  let record = window.appStore.teacherAttendance.find((a) => a.id === recordId);

  if (!record) {
    record = {
      id: recordId,
      teacherId: teacherId,
      date: dateVal,
      time: status === "present" || status === "late" ? nowTime : "",
      status: status,
      notes: "رصد يدوي من المدير",
      updatedBy: "admin",
      createdAt: Date.now(),
    };
    window.appStore.teacherAttendance.push(record);
  } else {
    record.status = status;
    if ((status === "present" || status === "late") && !record.time) {
      record.time = nowTime;
    }
    record.updatedBy = "admin";
  }

  if (typeof saveToCloud === "function")
    saveToCloud("teacherAttendance", record.id, record);
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderTeachersAttendanceTable();
};

window.updateTeacherAttendanceNotes = function (teacherId, notesVal) {
  const dateVal =
    document.getElementById("teacher-attendance-date-select")?.value ||
    new Date().toISOString().split("T")[0];
  const recordId = `t_att_${teacherId}_${dateVal}`;

  if (!window.appStore.teacherAttendance)
    window.appStore.teacherAttendance = [];
  let record = (window.appStore?.teacherAttendance || []).find(
    (a) => a.id === recordId,
  );

  if (!record) {
    record = {
      id: recordId,
      teacherId: teacherId,
      date: dateVal,
      time: "",
      status: "",
      notes: notesVal,
      updatedBy: "admin",
      createdAt: Date.now(),
    };
    window.appStore.teacherAttendance.push(record);
  } else {
    record.notes = notesVal;
    record.updatedBy = "admin";
  }

  if (typeof saveToCloud === "function")
    saveToCloud("teacherAttendance", record.id, record);
  if (typeof saveLocalStore === "function") saveLocalStore();
};

// تنبيه تحت حالة الحضور: هل هذا اليوم زائد على أيام دوام الشخص في أسبوعه (فلا يُدفع إلا باعتماده في المسير)
function teacherAttendanceExtraNoteHtml(teacherId, dateVal, status) {
  if (status !== "present" && status !== "late") return "";
  const month = String(dateVal || "").slice(0, 7);
  if (!isPayrollV2Month(month)) return "";
  try {
    const row = computePayrollRowV2(
      teacherId,
      month,
      getPayrollRecord(teacherId, month),
    );
    const canOpen = isFinanceAdminUser();
    const open = canOpen
      ? ` role="button" style="cursor:pointer; text-decoration:underline; font-size:0.74rem; font-weight:700; margin-top:3px; color:#6a1b9a;" onclick="openPayrollExtraDays('local', '${escapeHtml(String(teacherId))}', '${month}')"`
      : ' style="font-size:0.74rem; font-weight:700; margin-top:3px; color:#6a1b9a;"';
    if (row.extraPendingDates.includes(dateVal))
      return `<div${open} title="هذا اليوم زائد على أيام دوامه في الأسبوع">➕ يوم إضافي: بانتظار الاعتماد في المسير</div>`;
    if (row.extraApprovedDates.includes(dateVal))
      return `<div${open}>✅ يوم إضافي معتمد في المسير</div>`;
    if (row.extraRejectedDates.includes(dateVal))
      return `<div${open}>✖️ يوم إضافي غير معتمد في المسير</div>`;
  } catch (e) {}
  return "";
}

// أزرار التحضير الجماعي: حضور الكل، غياب الكل، استئذان الكل، إلغاء التحديد. تُغيّر حالة كل
// المعلمين والمدير (غير الموقوفين) في اليوم المختار بعد التأكيد، بما فيها الحالات المسجلة سابقاً.
// يُرسل لكل سجل حالته ووقته فقط دمجاً، فتبقى ملاحظاته كما هي
window.bulkSetTeachersAttendance = async function (status) {
  if (window.currentUser?.role !== window.ROLES.ADMIN) {
    alert("⚠️ هذه الأزرار متاحة للمدير فقط.");
    return;
  }
  const labels = {
    present: "🟢 حاضر",
    absent: "🔴 غائب",
    excused: "🔵 مستأذن",
    "": "— لم يحدد —",
  };
  if (!Object.prototype.hasOwnProperty.call(labels, status)) return;
  const dateVal =
    document.getElementById("teacher-attendance-date-select")?.value ||
    new Date().toISOString().split("T")[0];
  const nowTime = new Date().toLocaleTimeString("ar-SA", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const allTeachers = window.appStore?.teachers || [];
  const teachers = allTeachers.filter((t) => t.status !== "suspended");
  const suspendedCount = allTeachers.length - teachers.length;
  const people = [{ id: "admin_main" }, ...teachers];
  const dayLabel =
    typeof formatHijriDate === "function" ? formatHijriDate(dateVal) : dateVal;
  const note =
    status === "present" && isPayrollV2Month(dateVal.slice(0, 7))
      ? "\n\nملاحظة: من يتجاوز بهذا اليوم أيام دوامه في الأسبوع يُحسب له يوماً إضافياً لا يُدفع إلا باعتمادك في المسير."
      : "";
  if (
    !confirm(
      `تغيير حالة الجميع (${people.length}) في يوم (${dayLabel}) إلى (${labels[status]})؟\nأي حالة مسجّلة سابقاً لهم في هذا اليوم ستُستبدل.` +
        (suspendedCount ? `\n(${suspendedCount}) موقوفون لا تتغير حالتهم.` : "") +
        note,
    )
  )
    return;

  // حالات هذا اليوم من الخادم أولاً (قد يكون سجّلها أحدهم بنفسه من جهاز آخر)، ليبقى وقت حضوره
  try {
    if (typeof dbFirestore === "undefined" || !dbFirestore)
      throw new Error("offline");
    const snap = await Promise.race([
      dbFirestore
        .collection("teacherAttendance")
        .where("date", "==", dateVal)
        .get(),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 10000)),
    ]);
    mergeCloudItemsIntoLocal(
      "teacherAttendance",
      snap.docs.map(cloudDocToLocalItem),
      null,
    );
  } catch (e) {
    alert(
      "📶 تعذّر التأكد من حالات هذا اليوم في الخادم الآن، فلم يُغيَّر شيء. تأكد من الإنترنت ثم أعد المحاولة.",
    );
    return;
  }

  if (!window.appStore.teacherAttendance)
    window.appStore.teacherAttendance = [];
  let changed = 0;
  people.forEach((t) => {
    const recordId = `t_att_${t.id}_${dateVal}`;
    const record = window.appStore.teacherAttendance.find(
      (a) => a.id === recordId,
    );
    const prevStatus = (record && record.status) || "";
    if (prevStatus === status) return;
    // الحاضر يبقى وقت حضوره إن كان مسجلاً، وغيره بلا وقت
    const keepTime =
      status === "present" &&
      record &&
      record.time &&
      (prevStatus === "present" || prevStatus === "late");
    const time = status === "present" ? (keepTime ? record.time : nowTime) : "";
    const patch = {
      id: recordId,
      teacherId: t.id,
      date: dateVal,
      time,
      status,
      updatedBy: "admin",
    };
    if (record) Object.assign(record, patch);
    else
      window.appStore.teacherAttendance.push({
        ...patch,
        notes: "تحديد جماعي من الإدارة",
        createdAt: Date.now(),
      });
    if (!record) patch.notes = "تحديد جماعي من الإدارة";
    if (typeof saveToCloud === "function")
      saveToCloud("teacherAttendance", recordId, patch);
    changed++;
  });

  if (typeof saveLocalStore === "function") saveLocalStore();
  renderTeachersAttendanceTable();
  alert(
    `✅ تم تغيير حالة (${changed}) إلى (${labels[status]}).` +
      (people.length - changed
        ? `\nو(${people.length - changed}) حالتهم كذلك أصلاً.`
        : ""),
  );
};

window.markAllTeachersPresent = async function () {
  const dateVal =
    document.getElementById("teacher-attendance-date-select")?.value ||
    new Date().toISOString().split("T")[0];
  const nowTime = new Date().toLocaleTimeString("ar-SA", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const teachers = (window.appStore?.teachers || []).filter(
    (t) => t.status !== "suspended",
  );
  const directorObj = { id: "admin_main" };
  const allToMark = [directorObj, ...teachers];

  if (!window.appStore.teacherAttendance)
    window.appStore.teacherAttendance = [];

  const dayLabel =
    typeof formatHijriDate === "function" ? formatHijriDate(dateVal) : dateVal;
  const dow = new Date(dateVal + "T00:00:00").getDay();
  const extraDayNote =
    dow === 5 || dow === 6
      ? "\n\n⚠️ هذا اليوم جمعة أو سبت، وحضوره يُحسب يوماً إضافياً مدفوعاً في المسير."
      : "";
  if (
    !confirm(
      `تسجيل حضور كل من لم تُسجَّل له حالة في يوم (${dayLabel})؟\nمن سُجّلت له حالة (غائب أو مستأذن أو متأخر) يبقى كما هو.${extraDayNote}`,
    )
  )
    return;

  // حالات هذا اليوم من الخادم أولاً (قد يكون سجّلها معلم بنفسه أو جهاز آخر ولم تصل لهذا الجهاز بعد)
  try {
    if (typeof dbFirestore === "undefined" || !dbFirestore)
      throw new Error("offline");
    const snap = await Promise.race([
      dbFirestore
        .collection("teacherAttendance")
        .where("date", "==", dateVal)
        .get(),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 10000)),
    ]);
    mergeCloudItemsIntoLocal(
      "teacherAttendance",
      snap.docs.map(cloudDocToLocalItem),
      null,
    );
  } catch (e) {
    alert(
      "📶 تعذّر التأكد من حالات هذا اليوم في الخادم الآن، فلم يُسجَّل شيء. تأكد من الإنترنت ثم أعد المحاولة.",
    );
    return;
  }

  let marked = 0;
  let kept = 0;
  allToMark.forEach((t) => {
    const recordId = `t_att_${t.id}_${dateVal}`;
    const record = window.appStore.teacherAttendance.find(
      (a) => a.id === recordId,
    );
    if (record && record.status) {
      kept++;
      return;
    }
    const fresh = {
      id: recordId,
      teacherId: t.id,
      date: dateVal,
      time: nowTime,
      status: "present",
      notes: (record && record.notes) || "تحضير يدوي جماعي من المدير",
      updatedBy: "admin",
      createdAt: (record && record.createdAt) || Date.now(),
    };
    if (record) Object.assign(record, fresh);
    else window.appStore.teacherAttendance.push(fresh);
    marked++;
    if (typeof saveToCloud === "function") {
      saveToCloud("teacherAttendance", recordId, {
        id: recordId,
        teacherId: t.id,
        date: dateVal,
        time: nowTime,
        status: "present",
        notes: fresh.notes,
        updatedBy: "admin",
      });
    }
  });

  if (typeof saveLocalStore === "function") saveLocalStore();
  renderTeachersAttendanceTable();
  alert(
    `✅ تم تسجيل حضور (${marked}).` +
      (kept ? `\nوبقي (${kept}) كما هم لأن لهم حالة مسجّلة.` : ""),
  );
};

// إدارة الطلاب
window.switchStudentSubTab = function (tab) {
  const btnActive = document.getElementById("tab-btn-active-students");
  const btnPending = document.getElementById("tab-btn-pending-requests");
  const boxActive = document.getElementById("box-active-students-table");
  const boxPending = document.getElementById("box-pending-requests-table");

  if (tab === "active") {
    btnActive?.classList.add("active");
    btnPending?.classList.remove("active");
    if (boxActive) {
      boxActive.classList.remove("style-hidden");
      boxActive.style.display = "block";
    }
    if (boxPending) {
      boxPending.classList.add("style-hidden");
      boxPending.style.display = "none";
    }
    renderStudentsTable();
  } else {
    btnPending?.classList.add("active");
    btnActive?.classList.remove("active");
    if (boxPending) {
      boxPending.classList.remove("style-hidden");
      boxPending.style.display = "block";
    }
    if (boxActive) {
      boxActive.classList.add("style-hidden");
      boxActive.style.display = "none";
    }
    renderPendingRequestsTable();
  }
};

window.renderStudentsTable = function () {
  const tbody = document.getElementById("students-table-body");
  if (!tbody) return;

  const searchVal = (document.getElementById("search-students")?.value || "")
    .trim()
    .toLowerCase();
  const circleFilter =
    document.getElementById("filter-student-circle")?.value || "all";
  const statusFilter =
    document.getElementById("filter-student-status")?.value || "active";

  const studentsList = (window.appStore?.students || []).filter(
    (s) => s.status !== "pending",
  );

  const filtered = studentsList
    .filter((s) => {
      const matchesSearch =
        (s.name && s.name.toLowerCase().includes(searchVal)) ||
        (s.nationalId && String(s.nationalId).includes(searchVal)) ||
        (s.phone && String(s.phone).includes(searchVal)) ||
        (s.parentPhone && String(s.parentPhone).includes(searchVal));

      const matchesCircle =
        circleFilter === "all" || studentInCircle(s, circleFilter);
      const matchesStatus = s.status === statusFilter;
      return matchesSearch && matchesCircle && matchesStatus;
    })
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="11" class="text-center text-muted p-4">لا يوجد طلاب مطابقون للبحث</td></tr>';
    updatePendingBadgeCount();
    return;
  }

  let html = "";
  filtered.forEach((s) => {
    const circle = (window.appStore?.circles || []).find(
      (c) => c.id === s.circleId,
    );
    const extraNames = (Array.isArray(s.extraCircleIds) ? s.extraCircleIds : [])
      .filter((id) => id !== s.circleId)
      .map((id) => (window.appStore?.circles || []).find((c) => c.id === id))
      .filter(Boolean)
      .map((c) => c.name);
    const circleName = [circle ? circle.name : "غير مسجل", ...extraNames]
      .map(escapeHtml)
      .join(" + ");

    html += `
      <tr>
        <td style="text-align: center;">
          <input type="checkbox" class="student-row-cb" value="${s.id}" onchange="handleStudentRowSelectionChange()">
        </td>
        <td style="font-weight: 700;">${escapeHtml(s.name)}</td>
        <td>${escapeHtml(s.nationalId) || "—"}</td>
        <td>${escapeHtml(s.phone) || "—"}</td>
        <td>${escapeHtml(s.parentName) || "—"}</td>
        <td>${escapeHtml(s.parentRelation) || "—"}</td>
        <td style="color: var(--primary-brown); font-weight: 700;">${escapeHtml(s.parentPhone) || "—"}</td>
        <td><span style="font-weight: 600; color: var(--text-dark);">${circleName}</span></td>
        <td dir="ltr" class="text-muted" style="text-align: right;">${formatHijriInText(s.lastLogin) || "لم يدخل بعد"}</td>
        <td>
          <span class="badge ${s.status === "active" ? "badge-active" : "badge-danger"}">
            ${s.status === "active" ? "نشط" : "موقوف"}
          </span>
        </td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <button class="btn btn-outline-brown btn-sm" onclick="openModalEditStudentComprehensive('${s.id}')">تعديل</button>
            <button class="btn btn-danger btn-sm" onclick="deleteStudent('${s.id}')">حذف</button>
          </div>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
  updatePendingBadgeCount();
};

window.handleAddStudent = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const name = (document.getElementById("stu-name")?.value || "").trim();
  const nationalId = (document.getElementById("stu-id")?.value || "").trim();
  const phone = (document.getElementById("stu-phone")?.value || "").trim();
  const parentName = (
    document.getElementById("stu-parent-name")?.value || ""
  ).trim();
  const parentRelation = (
    document.getElementById("stu-parent-relation")?.value || "أب"
  ).trim();
  const parentPhone = (
    document.getElementById("stu-parent-phone")?.value || ""
  ).trim();
  const circleId = document.getElementById("stu-circle")?.value || "";

  if (!name) {
    alert("يرجى إدخال اسم الطالب.");
    return;
  }

  const newStudent = {
    id: "s_" + Date.now(),
    name: name,
    nationalId: nationalId,
    phone: phone,
    parentName: parentName,
    parentRelation: parentRelation,
    parentPhone: parentPhone,
    circleId: circleId,
    status: "active",
    lastLogin: "لم يدخل بعد",
    createdAt: Date.now(),
  };

  if (!window.appStore.students) window.appStore.students = [];
  window.appStore.students.push(newStudent);

  if (!window.appStore.users) window.appStore.users = [];
  window.appStore.users.push({
    id: newStudent.id,
    name: name,
    phone: phone || parentPhone,
    role: "student",
    username: nationalId || phone || newStudent.id,
    pass: "1111",
    status: "active",
    createdAt: Date.now(),
  });

  if (typeof saveToCloud === "function") {
    saveToCloud("students", newStudent.id, newStudent);
    saveToCloud("users", newStudent.id, {
      id: newStudent.id,
      name: name,
      phone: phone || parentPhone,
      role: "student",
      username: nationalId || phone || newStudent.id,
      pass: "1111",
      status: "active",
    });
  }

  if (typeof saveLocalStore === "function") saveLocalStore();
  closeModal("modal-add-student");
  e.target?.reset();
  alert("✅ تم إضافة الطالب بنجاح! (الرقم السري الافتراضي: 1111)");
  renderStudentsTable();
};

window.openModalEditStudentComprehensive = function (studentId) {
  const student = (window.appStore?.students || []).find(
    (s) => s.id === studentId,
  );
  if (!student) return;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val !== undefined && val !== null ? val : "";
  };

  setVal("edit-comp-stu-id", student.id);
  setVal("edit-comp-name", student.name);
  setVal("edit-comp-national-id", student.nationalId);
  setVal("edit-comp-phone", student.phone);
  setVal("edit-comp-parent-name", student.parentName);
  setVal("edit-comp-parent-relation", student.parentRelation || "أب");
  setVal("edit-comp-parent-phone", student.parentPhone);
  setVal("edit-comp-status", student.status || "active");

  const userRec = (window.appStore?.users || []).find(
    (u) => u.id === student.id,
  );
  setVal("edit-comp-password", userRec ? userRec.pass : "1111");
  // كلمة المرور كما ظهرت للمدير: لا تُرسل عند الحفظ إلا إن غيّرها (حتى لا تُرجع نسخة جهاز
  // قديمة كلمة المرور التي غيّرها الطالب)
  const compPassEl = document.getElementById("edit-comp-password");
  if (compPassEl) compPassEl.dataset.origPass = compPassEl.value;

  const circleSelect = document.getElementById("edit-comp-circle");
  if (circleSelect) {
    let opts = '<option value="">— غير مسجل بحلقة —</option>';
    (window.appStore?.circles || []).forEach((c) => {
      opts += `<option value="${c.id}" ${c.id === student.circleId ? "selected" : ""}>${c.name}</option>`;
    });
    circleSelect.innerHTML = opts;
  }

  openModal("modal-edit-student-comprehensive");
};

window.handleSaveStudentComprehensive = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const studentId = document.getElementById("edit-comp-stu-id")?.value;
  const student = (window.appStore?.students || []).find(
    (s) => s.id === studentId,
  );
  if (!student) return;

  student.name = (
    document.getElementById("edit-comp-name")?.value || ""
  ).trim();
  student.nationalId = (
    document.getElementById("edit-comp-national-id")?.value || ""
  ).trim();
  student.phone = (
    document.getElementById("edit-comp-phone")?.value || ""
  ).trim();
  student.parentName = (
    document.getElementById("edit-comp-parent-name")?.value || ""
  ).trim();
  student.parentRelation = (
    document.getElementById("edit-comp-parent-relation")?.value || "أب"
  ).trim();
  student.parentPhone = (
    document.getElementById("edit-comp-parent-phone")?.value || ""
  ).trim();
  student.circleId = document.getElementById("edit-comp-circle")?.value || "";
  student.status =
    document.getElementById("edit-comp-status")?.value || "active";
  const password = (
    document.getElementById("edit-comp-password")?.value || "1111"
  ).trim();

  const compPassEl = document.getElementById("edit-comp-password");
  const compPassChanged =
    !compPassEl ||
    compPassEl.dataset.origPass === undefined ||
    password !== compPassEl.dataset.origPass;
  let userRec = (window.appStore?.users || []).find((u) => u.id === student.id);
  if (userRec) {
    userRec.name = student.name;
    userRec.phone = student.phone || student.parentPhone;
    userRec.username = student.nationalId || student.phone || student.id;
    userRec.status = student.status;
    if (compPassChanged) userRec.pass = password || "1111";
    const userRecToSave = { ...userRec };
    if (!compPassChanged) delete userRecToSave.pass;
    if (typeof saveToCloud === "function")
      saveToCloud("users", userRec.id, userRecToSave);
  } else {
    userRec = {
      id: student.id,
      name: student.name,
      phone: student.phone || student.parentPhone,
      role: "student",
      username: student.nationalId || student.phone || student.id,
      pass: password || "1111",
      status: student.status,
      createdAt: Date.now(),
    };
    if (!window.appStore.users) window.appStore.users = [];
    window.appStore.users.push(userRec);
    if (typeof saveToCloud === "function")
      saveToCloud("users", userRec.id, userRec);
  }

  if (typeof saveToCloud === "function")
    saveToCloud("students", student.id, student);
  if (typeof saveLocalStore === "function") saveLocalStore();

  closeModal("modal-edit-student-comprehensive");
  alert("✅ تم اعتماد وتحديث بيانات الطالب بنجاح!");
  renderStudentsTable();
};

window.deleteStudent = async function (studentId) {
  const student = (window.appStore?.students || []).find(
    (s) => s.id === studentId,
  );
  if (!student) return;

  if (!confirm(`هل أنت متأكد من حذف الطالب (${student.name}) نهائياً؟`)) return;

  window.appStore.students = (window.appStore.students || []).filter(
    (s) => s.id !== studentId,
  );
  window.appStore.users = (window.appStore.users || []).filter(
    (u) => u.id !== studentId,
  );

  if (typeof saveLocalStore === "function") saveLocalStore();
  renderStudentsTable();

  if (typeof saveToCloud === "function") {
    await saveToCloud("students", studentId, null, true);
    await saveToCloud("users", studentId, null, true);
  }

  alert(`✅ تم حذف الطالب (${student.name}) بنجاح!`);
};

window.toggleSelectAllStudents = function (masterCb) {
  document.querySelectorAll(".student-row-cb").forEach((cb) => {
    cb.checked = masterCb.checked;
  });
  handleStudentRowSelectionChange();
};

window.handleStudentRowSelectionChange = function () {
  const selectedCount = document.querySelectorAll(
    ".student-row-cb:checked",
  ).length;
  const badge = document.getElementById("selected-students-count");
  if (badge) badge.textContent = selectedCount;
};

window.openBulkCircleModal = function (actionType) {
  const selected = Array.from(
    document.querySelectorAll(".student-row-cb:checked"),
  ).map((cb) => cb.value);
  if (selected.length === 0) {
    alert("⚠️ يرجى تحديد طالب واحد على الأقل من الجدول أولاً!");
    return;
  }
  const typeEl = document.getElementById("bulk-circle-action-type");
  const descEl = document.getElementById("bulk-circle-desc");
  if (typeEl) typeEl.value = actionType;
  if (descEl)
    descEl.textContent =
      actionType === "transfer"
        ? "اختر الحلقة المراد نقل الطلاب إليها:"
        : "اختر الحلقة المراد إضافة الطلاب إليها:";

  openModal("modal-bulk-circle");
};

window.handleBulkCircleSubmit = function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const circleId = document.getElementById("bulk-target-circle")?.value;
  if (!circleId) {
    alert("⚠️ يرجى اختيار الحلقة المستهدفة!");
    return;
  }

  const selectedIds = Array.from(
    document.querySelectorAll(".student-row-cb:checked"),
  ).map((cb) => cb.value);
  // "إضافة": يبقى الطالب في حلقته وتُضاف الحلقة الجديدة حلقةً إضافية. "نقل": تتغيّر حلقته
  // الأساسية (وتُزال الجديدة من إضافياته إن كانت فيها). يُرسل حقلا الحلقة فقط
  const actionType =
    document.getElementById("bulk-circle-action-type")?.value || "assign";
  let changedCount = 0;
  (window.appStore?.students || []).forEach((s) => {
    if (!selectedIds.includes(s.id)) return;
    const extras = Array.isArray(s.extraCircleIds) ? s.extraCircleIds : [];
    if (actionType === "transfer") {
      if (s.circleId === circleId && !extras.includes(circleId)) return;
      s.circleId = circleId;
      s.extraCircleIds = extras.filter((id) => id !== circleId);
    } else {
      if (s.circleId === circleId || extras.includes(circleId)) return;
      if (!s.circleId) s.circleId = circleId;
      else s.extraCircleIds = [...extras, circleId];
    }
    changedCount++;
    if (typeof saveToCloud === "function")
      saveToCloud("students", s.id, {
        id: s.id,
        circleId: s.circleId,
        extraCircleIds: s.extraCircleIds || [],
      });
  });

  if (typeof saveLocalStore === "function") saveLocalStore();
  closeModal("modal-bulk-circle");
  alert(
    actionType === "transfer"
      ? `✅ تم نقل (${changedCount}) طالب إلى الحلقة المحددة.`
      : `✅ تمت إضافة (${changedCount}) طالب إلى الحلقة المحددة، مع بقائهم في حلقاتهم.`,
  );
  renderStudentsTable();
};

window.executeBulkDeleteStudents = function () {
  const selectedIds = Array.from(
    document.querySelectorAll(".student-row-cb:checked"),
  ).map((cb) => cb.value);
  if (selectedIds.length === 0) {
    alert("⚠️ يرجى تحديد الطلاب المراد حذفهم أولاً!");
    return;
  }

  if (!confirm(`هل أنت متأكد من حذف (${selectedIds.length}) طالب نهائياً؟`))
    return;

  window.appStore.students = (window.appStore.students || []).filter(
    (s) => !selectedIds.includes(s.id),
  );
  window.appStore.users = (window.appStore.users || []).filter(
    (u) => !selectedIds.includes(u.id),
  );

  selectedIds.forEach((id) => {
    if (typeof saveToCloud === "function") {
      saveToCloud("students", id, null, true);
      saveToCloud("users", id, null, true);
    }
  });

  if (typeof saveLocalStore === "function") saveLocalStore();
  alert("✅ تم حذف الطلاب المحددين بنجاح!");
  renderStudentsTable();
};

window.executeBulkExportStudentsExcel = function () {
  const table = document.getElementById("students-table-element");
  if (!table) return;
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "الطلاب" });
  XLSX.writeFile(
    wb,
    `كشف_الطلاب_${hijriFileStamp()}.xlsx`,
  );
};

// استيراد 7 أعمدة Excel
const STANDARD_7_COLUMNS = [
  { key: "name", label: "1. اسم الطالب" },
  { key: "nationalId", label: "2. رقم الهوية" },
  { key: "phone", label: "3. جوال الطالب" },
  { key: "parentName", label: "4. اسم ولي الأمر" },
  { key: "parentRelation", label: "5. صلة القرابة" },
  { key: "parentPhone", label: "6. جوال ولي الأمر" },
  { key: "circleName", label: "7. اسم الحلقة" },
];

window.renderExcelColumnMappingInputs = function () {
  const container = document.getElementById("excel-columns-mapping-container");
  if (!container) return;

  container.innerHTML = STANDARD_7_COLUMNS.map(
    (col) => `
    <div style="background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 6px; padding: 0.5rem; font-size: 0.85rem;">
      <strong style="color: var(--primary-brown);">${col.label}</strong>
    </div>
  `,
  ).join("");
};

window.executeDynamicExcelImport = function () {
  const fileInput = document.getElementById("excel-dynamic-file");
  const file = fileInput?.files?.[0];
  if (!file) {
    alert("⚠️ يرجى اختيار ملف Excel أولاً!");
    return;
  }

  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير محملة!");
    return;
  }

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });

      if (!rows || rows.length <= 1) {
        alert("⚠️ الملف فارغ أو لا يحتوي على صفوف بيانات كافية!");
        return;
      }

      if (!window.appStore.students) window.appStore.students = [];
      if (!window.appStore.users) window.appStore.users = [];

      let importedCount = 0;
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0 || !row[0]) continue;

        const name = String(row[0] || "").trim();
        const nationalId = String(row[1] || "").trim();
        const phone = String(row[2] || "").trim();
        const parentName =
          String(row[3] || "").trim() || `ولي أمر ${name.split(" ")[0]}`;
        const parentRelation = String(row[4] || "أب").trim();
        const parentPhone = String(row[5] || "").trim();
        const circleNameInput = String(row[6] || "").trim();

        let targetCircleId = "";
        if (circleNameInput) {
          const matchCircle = (window.appStore.circles || []).find(
            (c) => c.name.trim() === circleNameInput,
          );
          if (matchCircle) {
            targetCircleId = matchCircle.id;
          } else {
            targetCircleId = "c_" + Date.now() + "_" + i;
            window.appStore.circles.push({
              id: targetCircleId,
              name: circleNameInput,
              mosque: "جامع الهدى",
              teacherIds: [],
              teacherId: "",
              status: "نشطة",
              createdAt: Date.now(),
            });
          }
        }

        const newStudent = {
          id: "s_imp_" + Date.now() + "_" + i,
          name: name,
          nationalId: nationalId,
          phone: phone,
          parentName: parentName,
          parentRelation: parentRelation,
          parentPhone: parentPhone,
          circleId: targetCircleId,
          status: "active",
          lastLogin: "لم يدخل بعد",
          createdAt: Date.now(),
        };

        window.appStore.students.push(newStudent);
        window.appStore.users.push({
          id: newStudent.id,
          name: name,
          phone: phone || parentPhone,
          role: "student",
          username: nationalId || phone || newStudent.id,
          pass: "1111",
          status: "active",
          createdAt: Date.now(),
        });

        if (typeof saveToCloud === "function") {
          saveToCloud("students", newStudent.id, newStudent);
        }
        importedCount++;
      }

      if (typeof saveLocalStore === "function") saveLocalStore();
      closeModal("modal-excel-import");
      fileInput.value = "";
      alert(
        `✅ تم استيراد (${importedCount}) طالب بنجاح! تم تعيين الرقم السري 1111 للجميع.`,
      );
      renderStudentsTable();
      if (typeof updateCircleDropdowns === "function") updateCircleDropdowns();
    } catch (err) {
      alert("❌ حدث خطأ أثناء قراءة ملف Excel: " + err.message);
    }
  };

  reader.readAsArrayBuffer(file);
};

// إدارة الحسابات
window.renderAccountsTable = function () {
  const tbody = document.getElementById("accounts-table-body");
  if (!tbody) return;

  const searchVal = (document.getElementById("search-accounts")?.value || "")
    .trim()
    .toLowerCase();
  const roleFilter =
    document.getElementById("filter-account-role")?.value || "all";
  const statusFilter =
    document.getElementById("filter-account-status")?.value || "all";

  const users = window.appStore?.users || [];
  const filtered = users
    .filter((u) => {
      const matchesSearch =
        (u.name && u.name.toLowerCase().includes(searchVal)) ||
        (u.username && String(u.username).includes(searchVal)) ||
        (u.phone && String(u.phone).includes(searchVal));

      const matchesRole = roleFilter === "all" || u.role === roleFilter;
      let matchesStatus = true;
      if (statusFilter === "active") matchesStatus = u.status === "active";
      else if (statusFilter === "suspended")
        matchesStatus = u.status === "suspended" || u.status === "archived";

      return matchesSearch && matchesRole && matchesStatus;
    })
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="7" class="text-center text-muted p-4">لا توجد حسابات مطابقة</td></tr>';
    return;
  }

  let html = "";
  filtered.forEach((u, idx) => {
    const roleBadge =
      u.role === "admin"
        ? '<span class="badge" style="background:#805333; color:#fff;">مدير</span>'
        : u.role === "teacher"
          ? '<span class="badge" style="background:#0b6b7d; color:#fff;">معلم</span>'
          : u.role === "screen"
            ? '<span class="badge" style="background:#2e7d32; color:#fff;">التميز الأسبوعي</span>'
            : '<span class="badge badge-warning">طالب</span>';

    const isActive = u.status === "active";

    html += `
      <tr>
        <td style="text-align: center;">${idx + 1}</td>
        <td style="font-weight: 700;">${escapeHtml(u.name)}</td>
        <td>${roleBadge}</td>
        <td><code>${escapeHtml(u.username)}</code></td>
        <td><code>${escapeHtml(u.pass) || (u.role === "student" ? "1111" : "1234")}</code></td>
        <td><span class="badge ${isActive ? "badge-active" : "badge-danger"}">${isActive ? "نشط" : "موقوف"}</span></td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <button class="btn btn-outline-brown btn-sm" onclick="openModalEditUserAccount('${u.id}')">تعديل</button>
            <button class="btn ${isActive ? "btn-danger" : "btn-success"} btn-sm" onclick="toggleUserAccountStatus('${u.id}')">
              ${isActive ? "إيقاف" : "تفعيل"}
            </button>
          </div>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
};

function resizeImageFileToDataUrl(file, maxSize, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذر قراءة الملف"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("تعذر تحميل الصورة"));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;

        const canvas = document.createElement("canvas");
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

window._pendingAccountPhotoDataUrl = null;
window._pendingAccountPhotoRemoved = false;

window.previewAccountPhotoFile = async function (event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    alert("⚠️ يرجى اختيار ملف صورة صالح.");
    event.target.value = "";
    return;
  }

  try {
    const dataUrl = await resizeImageFileToDataUrl(file, 200, 0.75);
    window._pendingAccountPhotoDataUrl = dataUrl;
    window._pendingAccountPhotoRemoved = false;

    const preview = document.getElementById("edit-account-photo-preview");
    const letter = document.getElementById("edit-account-photo-letter");
    const removeBtn = document.getElementById("btn-remove-account-photo");
    if (preview) {
      preview.src = dataUrl;
      preview.style.display = "block";
    }
    if (letter) letter.style.display = "none";
    if (removeBtn) removeBtn.style.display = "inline-flex";
  } catch (e) {
    console.error("تعذر معالجة الصورة:", e);
    alert("⚠️ تعذر معالجة الصورة المختارة، يرجى تجربة صورة أخرى.");
  }
};

window.removeAccountPhoto = function () {
  window._pendingAccountPhotoDataUrl = null;
  window._pendingAccountPhotoRemoved = true;

  const fileInput = document.getElementById("edit-account-photo-file");
  const preview = document.getElementById("edit-account-photo-preview");
  const letter = document.getElementById("edit-account-photo-letter");
  const removeBtn = document.getElementById("btn-remove-account-photo");
  if (fileInput) fileInput.value = "";
  if (preview) {
    preview.src = "";
    preview.style.display = "none";
  }
  if (letter) letter.style.display = "flex";
  if (removeBtn) removeBtn.style.display = "none";
};

window.openModalEditUserAccount = function (userId) {
  const user = (window.appStore?.users || []).find((u) => u.id === userId);
  if (!user) return;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val !== undefined && val !== null ? val : "";
  };

  setVal("edit-account-user-id", user.id);
  setVal("edit-account-name", user.name);
  setVal("edit-account-username", user.username || "");
  setVal(
    "edit-account-password",
    user.pass || (user.role === "student" ? "1111" : "1234"),
  );
  const accPassEl = document.getElementById("edit-account-password");
  if (accPassEl) accPassEl.dataset.origPass = accPassEl.value;

  window._pendingAccountPhotoDataUrl = null;
  window._pendingAccountPhotoRemoved = false;
  const fileInput = document.getElementById("edit-account-photo-file");
  const preview = document.getElementById("edit-account-photo-preview");
  const letter = document.getElementById("edit-account-photo-letter");
  const removeBtn = document.getElementById("btn-remove-account-photo");
  if (fileInput) fileInput.value = "";

  if (user.photoURL) {
    if (preview) {
      preview.src = user.photoURL;
      preview.style.display = "block";
    }
    if (letter) letter.style.display = "none";
    if (removeBtn) removeBtn.style.display = "inline-flex";
  } else {
    if (preview) {
      preview.src = "";
      preview.style.display = "none";
    }
    if (letter) {
      letter.style.display = "flex";
      letter.textContent = user.name ? user.name.charAt(0) : "؟";
    }
    if (removeBtn) removeBtn.style.display = "none";
  }

  openModal("modal-edit-user-account");
};

window.handleSaveUserAccount = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const id = document.getElementById("edit-account-user-id")?.value;
  const user = (window.appStore?.users || []).find((u) => u.id === id);
  if (!user) return;

  user.name = (
    document.getElementById("edit-account-name")?.value || ""
  ).trim();
  user.username = (
    document.getElementById("edit-account-username")?.value || ""
  ).trim();
  const newPass = (
    document.getElementById("edit-account-password")?.value ||
    (user.role === "student" ? "1111" : "1234")
  ).trim();
  // لا تُرسل كلمة المرور إلا إن غيّرها المدير (نسخة جهازه قد تكون أقدم من تغيير صاحب الحساب)
  const accPassEl = document.getElementById("edit-account-password");
  const accPassChanged =
    !accPassEl ||
    accPassEl.dataset.origPass === undefined ||
    newPass !== accPassEl.dataset.origPass;
  if (newPass && accPassChanged) user.pass = newPass;

  if (window._pendingAccountPhotoDataUrl) {
    user.photoURL = window._pendingAccountPhotoDataUrl;
  } else if (window._pendingAccountPhotoRemoved) {
    user.photoURL = null;
  }

  if (user.role === "student") {
    const stu = (window.appStore?.students || []).find((s) => s.id === user.id);
    if (stu) {
      stu.name = user.name;
      stu.photoURL = user.photoURL || null;
      if (typeof saveToCloud === "function")
        saveToCloud("students", stu.id, stu);
    }
  } else if (user.role === "teacher") {
    const teach = (window.appStore?.teachers || []).find(
      (t) => t.userId === user.id || t.id === user.id,
    );
    if (teach) {
      teach.name = user.name;
      teach.phone = user.username;
      teach.photoURL = user.photoURL || null;
      if (typeof saveToCloud === "function")
        saveToCloud("teachers", teach.id, teach);
    }
  }

  const userToSave = { ...user };
  if (!accPassChanged) delete userToSave.pass;
  if (typeof saveToCloud === "function") saveToCloud("users", user.id, userToSave);
  if (typeof saveLocalStore === "function") saveLocalStore();

  if (window.currentUser && window.currentUser.id === user.id) {
    window.currentUser.name = user.name;
    window.currentUser.photoURL = user.photoURL;
    if (typeof updateSidebarUserAvatar === "function")
      updateSidebarUserAvatar(window.currentUser);
  }

  window._pendingAccountPhotoDataUrl = null;
  window._pendingAccountPhotoRemoved = false;

  closeModal("modal-edit-user-account");
  alert("✅ تم حفظ وتأكيد تعديلات الحساب بنجاح!");
  renderAccountsTable();
};

window.toggleUserAccountStatus = function (userId) {
  const user = (window.appStore?.users || []).find((u) => u.id === userId);
  if (!user) return;

  if (
    user.role === "admin" &&
    window.currentUser &&
    window.currentUser.id === userId
  ) {
    alert("⚠️ لا يمكن إيقاف حساب المدير المسجل به حالياً.");
    return;
  }

  user.status = user.status === "active" ? "suspended" : "active";
  if (typeof saveToCloud === "function") saveToCloud("users", user.id, user);

  if (user.role === "student") {
    // سجل الطالب المرتبط بهذا الحساب: بنفس المعرّف، أو (للحسابات القديمة التي أُنشئت بمعرّف
    // مختلف) باسم المستخدم = رقم الهوية أو الجوال - وإلا كان الإيقاف يمنع الدخول فقط ويبقى
    // الطالب "نشطاً" في قوائم المعلم والتحضير
    const uname = String(user.username || "").trim();
    const stu =
      (window.appStore?.students || []).find((s) => s.id === userId) ||
      (uname
        ? (window.appStore?.students || []).find(
            (s) =>
              String(s.nationalId || "").trim() === uname ||
              String(s.phone || "").trim() === uname,
          )
        : null);
    if (stu) {
      stu.status = user.status === "active" ? "active" : "archived";
      if (typeof saveToCloud === "function")
        saveToCloud("students", stu.id, stu);
    }
  } else if (user.role === "teacher") {
    const uname = String(user.username || "").trim();
    const teach =
      (window.appStore?.teachers || []).find(
        (t) => t.userId === userId || t.id === userId,
      ) ||
      (uname
        ? (window.appStore?.teachers || []).find(
            (t) =>
              !t.userId &&
              (String(t.phone || "").trim() === uname ||
                String(t.username || "").trim() === uname),
          )
        : null);
    if (teach) {
      teach.status = user.status;
      if (typeof saveToCloud === "function")
        saveToCloud("teachers", teach.id, teach);
    }
  }

  if (typeof saveLocalStore === "function") saveLocalStore();
  renderAccountsTable();
};

// التحضير: لا غياب تلقائي مسبق، ولكن بمجرد رصد أول طالب يتم تغييب البقية تلقائياً
window.renderAttendanceTable = function () {
  const tbody = document.getElementById("attendance-table-body");
  if (!tbody) return;

  const circleId = document.getElementById("attendance-circle-select")?.value;
  const dateVal = document.getElementById("attendance-date-select")?.value;
  const searchVal = (
    document.getElementById("search-attendance-student")?.value || ""
  )
    .trim()
    .toLowerCase();

  if (!circleId) {
    tbody.innerHTML =
      '<tr><td colspan="4" class="text-center text-muted p-4">يرجى اختيار الحلقة لعرض كشف التحضير</td></tr>';
    return;
  }

  let students = (window.appStore?.students || []).filter(
    (s) => studentInCircle(s, circleId) && s.status === "active",
  );
  if (searchVal)
    students = students.filter(
      (s) => s.name && s.name.toLowerCase().includes(searchVal),
    );
  students = students.sort((a, b) =>
    (a.name || "").localeCompare(b.name || "", "ar"),
  );

  if (students.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="4" class="text-center text-muted p-4">لا يوجد طلاب في هذه الحلقة</td></tr>';
    return;
  }

  const currentUser = window.currentUser;
  const isTeacher = currentUser && currentUser.role === "teacher";

  let html = "";
  students.forEach((s) => {
    const record =
      (window.appStore?.attendance || []).find(
        (a) => a.studentId === s.id && a.date === dateVal,
      ) || {};

    const effectiveStatus = record.status || "";
    const isLockedForTeacher = isTeacher && effectiveStatus !== "";

    let selectOptionsHtml;
    if (isTeacher) {
      selectOptionsHtml = `
      <option value="" ${effectiveStatus === "" ? "selected" : ""}>— غير محدد —</option>
      <option value="present" ${effectiveStatus === "present" ? "selected" : ""}>🟢 حاضر</option>
      <option value="absent" ${effectiveStatus === "absent" ? "selected" : ""}>🔴 غائب</option>
    `;
      // المعلم مقيَّد باختيار 3 حالات فقط، لكن لو كانت الحالة الفعلية محدَّدة من
      // المدير بقيمة خارج هذه الثلاث (متأخر/مستأذن) يجب أن تظهر له كما هي فعلاً
      // بدل أن يظهر السجل وكأنه "غير محدد" لعدم وجود خيار مطابق يُحدَّد تلقائياً
      if (effectiveStatus === "late") {
        selectOptionsHtml += `<option value="late" selected>🟡 متأخر</option>`;
      } else if (effectiveStatus === "excused") {
        selectOptionsHtml += `<option value="excused" selected>🔵 مستأذن</option>`;
      }
    } else {
      selectOptionsHtml = `
      <option value="" ${effectiveStatus === "" ? "selected" : ""}>— غير محدد —</option>
      <option value="present" ${effectiveStatus === "present" ? "selected" : ""}>🟢 حاضر</option>
      <option value="late" ${effectiveStatus === "late" ? "selected" : ""}>🟡 متأخر</option>
      <option value="absent" ${effectiveStatus === "absent" ? "selected" : ""}>🔴 غائب</option>
      <option value="excused" ${effectiveStatus === "excused" ? "selected" : ""}>🔵 مستأذن</option>
    `;
    }

    html += `
      <tr>
        <td style="font-weight: 700;">${escapeHtml(s.name)}</td>
        <td>${escapeHtml(getCircleName(s.circleId))}</td>
        <td>
          <select class="form-control" style="font-weight: 700;" onchange="setStudentAttendance('${s.id}', this.value)" ${isLockedForTeacher ? 'disabled title="لا يمكن تعديل حالة مسجّلة مسبقاً - متاح لمدير المَجْمَع فقط"' : ""}>
            ${selectOptionsHtml}
          </select>
        </td>
        <td>
          <input type="text" class="form-control" placeholder="ملاحظة..." value="${escapeHtml(record.notes) || ""}" onchange="updateAttendanceNotes('${s.id}', this.value)" ${isTeacher ? 'readonly title="تعديل الملاحظات محصور بالإدارة"' : ""}>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
};

// رسالة تأكيد صغيرة تختفي تلقائياً (بدون حجب الشاشة كالـ alert) - تُستخدم لتأكيد
// حفظ تعديل بسيط ومتكرر (مثل تغيير حالة تحضير طالب) دون إزعاج المدير بنافذة
// منبثقة يجب إغلاقها يدوياً في كل مرة
function showQuickSaveConfirmation(message) {
  let el = document.getElementById("quick-save-confirmation-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "quick-save-confirmation-toast";
    el.style.cssText =
      "position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: #1b5e20; color: #fff; padding: 10px 20px; border-radius: 8px; font-weight: 700; font-size: 0.9rem; z-index: 99999; box-shadow: 0 4px 14px rgba(0,0,0,0.25); transition: opacity 0.3s;";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.style.opacity = "1";
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => {
    el.style.opacity = "0";
  }, 1800);
}

// سجل تاريخ التحضير: يحفظ لقطة من حالة السجل قبل أي تعديل عليها (وليس بعدها) -
// حتى لو حصل خطأ مستقبلي (بشري أو تقني) يقدر المدير يرجع يشوف الحالة قبل آخر تعديل
window.logAttendanceHistorySnapshot = function (previousRecord, actor) {
  if (!previousRecord || !previousRecord.id) return;
  const entry = {
    id: `hist_${previousRecord.id}_${Date.now()}`,
    recordId: previousRecord.id,
    studentId: previousRecord.studentId,
    circleId: previousRecord.circleId || "",
    date: previousRecord.date,
    previousStatus: previousRecord.status || "",
    previousNotes: previousRecord.notes || "",
    changedByName: actor ? actor.name : "غير معروف",
    changedByRole: actor ? actor.role : "",
    savedAt: Date.now(),
  };
  if (!window.appStore.attendanceHistory) window.appStore.attendanceHistory = [];
  window.appStore.attendanceHistory.push(entry);
  if (typeof saveToCloud === "function") {
    saveToCloud("attendanceHistory", entry.id, entry);
  }
};

// نافذة سجل تاريخ التحضير - متاحة للمدير فقط، تعرض كل تغيير سابق على حضور
// الحلقة/التاريخ المحدَّدين حالياً بشاشة التحضير (القيمة قبل كل تعديل ومن قام به)
window.openAttendanceHistoryModal = async function () {
  const currentUser = window.currentUser;
  if (!currentUser || currentUser.role !== "admin") {
    alert("⚠️ سجل تاريخ التحضير متاح لمدير المَجْمَع فقط.");
    return;
  }

  const circleId = document.getElementById("attendance-circle-select")?.value;
  const dateVal = document.getElementById("attendance-date-select")?.value;
  if (!circleId || !dateVal) {
    alert("⚠️ يرجى اختيار الحلقة والتاريخ أولاً.");
    return;
  }

  const modal = document.getElementById("modal-attendance-history");
  const tbody = document.getElementById("attendance-history-tbody");
  if (!modal || !tbody) return;

  tbody.innerHTML =
    '<tr><td colspan="5" class="text-center text-muted p-3">جاري التحميل...</td></tr>';
  modal.classList.add("active");

  let entries = [];
  try {
    const snap = await dbFirestore
      .collection("attendanceHistory")
      .where("circleId", "==", circleId)
      .where("date", "==", dateVal)
      .get();
    entries = snap.docs.map((d) => d.data());
  } catch (e) {
    console.error("تعذر جلب سجل تاريخ التحضير:", e);
  }

  entries.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));

  const statusLabels = {
    present: "🟢 حاضر",
    absent: "🔴 غائب",
    late: "🟡 متأخر",
    excused: "🔵 مستأذن",
    "": "— غير محدد —",
  };

  if (entries.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="text-center text-muted p-3">لا يوجد أي تعديل مسجّل على تحضير هذا اليوم لهذه الحلقة</td></tr>';
    return;
  }

  tbody.innerHTML = entries
    .map((e) => {
      const student = (window.appStore?.students || []).find(
        (s) => s.id === e.studentId,
      );
      const stuName = student ? escapeHtml(student.name) : e.studentId;
      const when = formatHijriDate(e.savedAt, { withTime: true });
      return `
        <tr>
          <td style="font-weight:700;">${stuName}</td>
          <td>${statusLabels[e.previousStatus] || e.previousStatus || "—"}</td>
          <td>${escapeHtml(e.changedByName) || "—"}</td>
          <td>${e.changedByRole === "admin" ? "المدير" : e.changedByRole === "teacher" ? "المعلم" : "—"}</td>
          <td style="white-space:nowrap;">${when}</td>
        </tr>
      `;
    })
    .join("");
};

// رصد التحضير - كل طالب مستقل تماماً بحاله، لا يُغيَّر أي طالب آخر تلقائياً أبداً
// بمجرد تحضير طالب واحد. المعلم مقيَّد بثلاث حالات فقط (غير محدد/حاضر/غائب) ولا
// يقدر يعدّل حالة سبق تسجيلها إطلاقاً - المدير فقط له كل الحالات والتعديل دائماً
window.setStudentAttendance = async function (studentId, status) {
  const dateVal = document.getElementById("attendance-date-select")?.value;
  const circleId = document.getElementById("attendance-circle-select")?.value;
  const recordId = `att_${studentId}_${dateVal}`;
  const currentUser = window.currentUser;
  const isTeacher = currentUser && currentUser.role === "teacher";

  if (!window.appStore.attendance) window.appStore.attendance = [];
  let record = window.appStore.attendance.find((a) => a.id === recordId);

  if (isTeacher) {
    if (status !== "" && status !== "present" && status !== "absent") {
      alert("⚠️ المعلم يقدر يسجّل فقط (حاضر) أو (غائب).");
      renderAttendanceTable();
      return;
    }
    if (record && record.status && record.status !== "") {
      alert(
        "⚠️ لا يمكن تعديل حالة حضور مسجّلة مسبقاً - هذا متاح لمدير المَجْمَع فقط.",
      );
      renderAttendanceTable();
      return;
    }
  }

  // حفظ لقطة من القيمة قبل التعديل (سجل تاريخ التحضير) - فقط عند تعديل سجل موجود
  // فعلاً وله حالة سابقة، حتى يقدر المدير يرجع لها لاحقاً لو احتاج
  if (
    record &&
    typeof record.status !== "undefined" &&
    record.status !== status &&
    typeof window.logAttendanceHistorySnapshot === "function"
  ) {
    window.logAttendanceHistorySnapshot(record, currentUser);
  }

  if (!record) {
    record = {
      id: recordId,
      studentId: studentId,
      circleId: circleId || "",
      date: dateVal,
      status: status,
      notes: isTeacher ? "تحضير معلم" : "تحضير إدارة",
      updatedBy: isTeacher ? "teacher" : "admin",
      createdAt: Date.now(),
    };
    window.appStore.attendance.push(record);
  } else {
    record.status = status;
    if (circleId) record.circleId = circleId;
    record.updatedBy = isTeacher ? "teacher" : "admin";
  }

  // ننتظر هنا فعلياً نتيجة الحفظ السحابي (بدل إطلاقه دون انتظار) لنعرف بشكل مؤكد
  // هل وصل التعديل فعلاً للخادم أم لا، بدل افتراض النجاح دائماً بصمت
  let saveOk = true;
  if (typeof saveToCloud === "function") {
    // الحالة فقط، لا نسخة الجوال كاملة ولا الملاحظة الافتراضية: كانت ملاحظة المدير تُمسح إن
    // كانت نسخة هذا الجوال قديمة أو لا تحوي السجل أصلاً
    const attPatch = {
      id: record.id,
      studentId: record.studentId,
      circleId: record.circleId,
      date: record.date,
      status: record.status,
      updatedBy: record.updatedBy,
    };
    saveOk = await saveToCloud("attendance", record.id, attPatch);
  }

  if (typeof saveLocalStore === "function") saveLocalStore();
  renderAttendanceTable();

  // تأكيد صريح وبسيط للمدير أن التعديل وصل فعلاً للخادم (بدل الصمت الذي كان يجعل
  // فشل الحفظ - إن حدث - غير ملحوظ إلا لاحقاً حين "يعود" التحضير لحالته القديمة).
  // تنبيه فشل الحفظ نفسه يظهر أصلاً من داخل saveToCloud عند حدوث خطأ فعلي.
  if (!isTeacher && saveOk) {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === studentId,
    );
    const stuName = student ? student.name : "الطالب";
    showQuickSaveConfirmation(`✅ تم حفظ تحضير (${stuName}) بنجاح`);
  }

  if (isTeacher && typeof window.logTeacherActivity === "function") {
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
            : "إلغاء التحضير";
    window.logTeacherActivity(
      "تحضير طالب",
      `رصد حالة الطالب (${stuName}) كـ (${statusText})`,
      currentUser.name,
      getCircleName(circleId),
    );
  }
};

window.updateAttendanceNotes = function (studentId, notesVal) {
  const currentUser = window.currentUser;
  if (currentUser && currentUser.role === "teacher") {
    alert("⚠️ تعديل ملاحظات التحضير محصور بمدير المَجْمَع فقط.");
    renderAttendanceTable();
    return;
  }

  const dateVal = document.getElementById("attendance-date-select")?.value;
  const circleId =
    document.getElementById("attendance-circle-select")?.value || "";
  const recordId = `att_${studentId}_${dateVal}`;

  if (!window.appStore.attendance) window.appStore.attendance = [];
  let record = (window.appStore?.attendance || []).find(
    (a) => a.id === recordId,
  );

  if (!record) {
    record = {
      id: recordId,
      studentId: studentId,
      circleId: circleId,
      date: dateVal,
      status: "",
      notes: notesVal,
      updatedBy: "admin",
      createdAt: Date.now(),
    };
    window.appStore.attendance.push(record);
  } else {
    record.notes = notesVal;
    record.updatedBy = "admin";
  }

  if (typeof saveToCloud === "function")
    saveToCloud("attendance", record.id, {
      id: record.id,
      studentId: record.studentId,
      circleId: record.circleId,
      date: record.date,
      notes: notesVal,
      updatedBy: "admin",
    });
  if (typeof saveLocalStore === "function") saveLocalStore();
};

window.markAllAbsent = function () {
  const currentUser = window.currentUser;
  if (currentUser && currentUser.role === "teacher") {
    alert("⚠️ خاصية تعيين الكل كغائب متاحة لمدير المَجْمَع فقط.");
    return;
  }

  const circleId = document.getElementById("attendance-circle-select")?.value;
  if (!circleId) {
    alert("⚠️ يرجى اختيار الحلقة أولاً!");
    return;
  }
  const students = (window.appStore?.students || []).filter(
    (s) => studentInCircle(s, circleId) && s.status === "active",
  );
  students.forEach((s) => setStudentAttendance(s.id, "absent"));
  renderAttendanceTable();
  alert("✅ تم تحديد جميع طلاب الحلقة كـ (غائب)!");
};

// تحديد حالة تحضير واحدة (أي حالة من الأربع) لكل طلاب الحلقة دفعة واحدة - متاح
// للمدير فقط، بنفس فكرة "الكل غائب" لكن بأي حالة يختارها بدل الغياب فقط
window.markAllAttendanceStatus = async function (status) {
  if (!status) return;

  const currentUser = window.currentUser;
  if (currentUser && currentUser.role === "teacher") {
    alert("⚠️ هذه الخاصية متاحة لمدير المَجْمَع فقط.");
    return;
  }

  const circleId = document.getElementById("attendance-circle-select")?.value;
  if (!circleId) {
    alert("⚠️ يرجى اختيار الحلقة أولاً!");
    return;
  }

  const statusLabels = {
    present: "حاضر",
    absent: "غائب",
    late: "متأخر",
    excused: "مستأذن",
  };

  const students = (window.appStore?.students || []).filter(
    (s) => studentInCircle(s, circleId) && s.status === "active",
  );

  if (students.length === 0) {
    alert("⚠️ لا يوجد طلاب نشطون بهذه الحلقة.");
    return;
  }

  if (
    !confirm(
      `هل أنت متأكد من تحديد جميع طلاب الحلقة (${students.length}) كـ (${statusLabels[status] || status})؟`,
    )
  ) {
    return;
  }

  await Promise.all(students.map((s) => setStudentAttendance(s.id, status)));
  renderAttendanceTable();
  alert(
    `✅ تم تحديد جميع طلاب الحلقة (${students.length}) كـ (${statusLabels[status] || status}) بنجاح!`,
  );
};

// ملاحظات المعلمين
window.renderTeacherNotesTable = function () {
  if (!window.currentUser || window.currentUser.role !== "admin") return;
  const tbody = document.getElementById("teacher-notes-table-body");
  if (!tbody) return;

  const searchVal = (
    document.getElementById("search-teacher-notes")?.value || ""
  )
    .trim()
    .toLowerCase();
  const circleFilter =
    document.getElementById("filter-teacher-notes-circle")?.value || "all";

  const records = (window.appStore?.tasmeea || []).filter(
    (t) => t.adminNotes && t.adminNotes.trim() !== "",
  );
  records.sort(
    (a, b) =>
      (b.date || "").localeCompare(a.date || "") ||
      (b.updatedAt || 0) - (a.updatedAt || 0),
  );

  const filtered = records.filter((t) => {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === t.studentId,
    );
    const matchesSearch =
      (student && student.name.toLowerCase().includes(searchVal)) ||
      t.adminNotes.toLowerCase().includes(searchVal);
    const matchesCircle = circleFilter === "all" || t.circleId === circleFilter;
    return matchesSearch && matchesCircle;
  });

  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="text-center text-muted p-4">لا توجد ملاحظات مسجلة موجهة للإدارة حالياً</td></tr>';
    return;
  }

  let html = "";
  filtered.forEach((t, idx) => {
    const student = (window.appStore?.students || []).find(
      (s) => s.id === t.studentId,
    );
    const circle = (window.appStore?.circles || []).find(
      (c) => c.id === t.circleId,
    );
    let teacherName = "—";
    if (circle) {
      const teach = (window.appStore?.teachers || []).find(
        (tc) =>
          (Array.isArray(circle.teacherIds) &&
            circle.teacherIds.includes(tc.id)) ||
          circle.teacherId === tc.id,
      );
      if (teach) teacherName = teach.name;
    }

    html += `
      <tr>
        <td style="text-align: center;">${idx + 1}</td>
        <td>${escapeHtml(formatHijriDate(t.date)) || "—"}</td>
        <td style="font-weight: 700;">${escapeHtml(teacherName)}</td>
        <td><span style="font-weight: 600; color: var(--text-dark);">${escapeHtml(circle ? circle.name : "—")}</span></td>
        <td style="font-weight: 700; color: var(--primary-brown);">${escapeHtml(student ? student.name : "طالب")}</td>
        <td style="white-space: normal; line-height: 1.6;">${escapeHtml(t.adminNotes)}</td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
};

// الدرجة "90 / 100"، أو لا شيء إطلاقاً إن لم تُكتب درجة
window.formatTestScore = function (score) {
  const v = String(score ?? "").trim();
  return v ? `${escapeHtml(v)} / 100` : "";
};

// الاختبارات
// قائمة الاختبارات بعد تطبيق البحث (اسم الطالب/الحلقة/المرحلية/الجائزة) وفلتر
// الحلقة والمرحلية، مرتبة بالمرحلية (من الأولى إلى الخامسة عشرة) ثم باسم الطالب - مشتركة بين
// الجدول والتقرير المستخرج
function getFilteredSortedTests() {
  const searchVal = (document.getElementById("search-tests")?.value || "")
    .trim()
    .toLowerCase();
  const circleFilter =
    document.getElementById("filter-test-circle")?.value || "all";
  const marhaliyaFilter =
    document.getElementById("filter-test-marhaliya")?.value || "all";
  const weekFilter =
    document.getElementById("filter-test-week")?.value || "all";
  const students = window.appStore?.students || [];
  const circles = window.appStore?.circles || [];

  return (window.appStore?.tests || [])
    .map((t) => {
      const student = students.find((s) => s.id === t.studentId);
      const circle = circles.find((c) => c.id === t.circleId);
      return {
        test: t,
        studentName: student ? student.name : "طالب",
        circleName: circle ? circle.name : "—",
      };
    })
    .filter(({ test, studentName, circleName }) => {
      const matchesCircle =
        circleFilter === "all" || test.circleId === circleFilter;
      if (!matchesCircle) return false;
      if (marhaliyaFilter !== "all" && !sameMarhaliya(test.type, marhaliyaFilter))
        return false;
      if (!testMatchesStudyWeek(test, weekFilter)) return false;
      if (!searchVal) return true;
      return [studentName, circleName, test.type, test.prize].some(
        (v) => v && String(v).toLowerCase().includes(searchVal),
      );
    })
    .sort(
      (a, b) =>
        marhaliyaOrder(a.test.type) - marhaliyaOrder(b.test.type) ||
        a.studentName.localeCompare(b.studentName, "ar") ||
        (a.test.date || "").localeCompare(b.test.date || ""),
    );
}

window.renderTestsTable = function () {
  const tbody = document.getElementById("tests-table-body");
  if (!tbody) return;

  const circleFilterSelect = document.getElementById("filter-test-circle");
  if (circleFilterSelect) {
    const currentVal = circleFilterSelect.value || "all";
    let opts = '<option value="all">كل الحلقات</option>';
    (window.appStore?.circles || []).forEach((c) => {
      opts += `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`;
    });
    circleFilterSelect.innerHTML = opts;
    circleFilterSelect.value = (window.appStore?.circles || []).some(
      (c) => c.id === currentVal,
    )
      ? currentVal
      : "all";
  }

  const marhaliyaFilterSelect = document.getElementById(
    "filter-test-marhaliya",
  );
  if (marhaliyaFilterSelect) {
    const currentMarhaliya = marhaliyaFilterSelect.value || "all";
    marhaliyaFilterSelect.innerHTML = buildMarhaliyaOptionsHtml("", {
      value: "all",
      label: "كل المرحليات",
    });
    marhaliyaFilterSelect.value = window.MARHALIYA_NAMES.includes(
      currentMarhaliya,
    )
      ? currentMarhaliya
      : "all";
  }

  const weekFilterSelect = document.getElementById("filter-test-week");
  if (weekFilterSelect) {
    const currentWeek = weekFilterSelect.value || "all";
    weekFilterSelect.innerHTML = buildStudyWeekOptionsHtml(
      (window.appStore?.tests || []).map((t) => t.date),
    );
    weekFilterSelect.value = [...weekFilterSelect.options].some(
      (o) => o.value === currentWeek,
    )
      ? currentWeek
      : "all";
  }

  const rows = getFilteredSortedTests();

  let html = rows.length
    ? ""
    : '<tr><td colspan="8" class="text-center text-muted p-4">لا توجد اختبارات مسجلة</td></tr>';
  rows.forEach(({ test: t, studentName, circleName }) => {
    html += `
      <tr>
        <td style="font-weight: 700;">${escapeHtml(studentName)}</td>
        <td><span style="font-weight: 600; color: var(--text-dark);">${escapeHtml(circleName)}</span></td>
        <td>${escapeHtml(t.type) || "—"}</td>
        <td style="font-weight: 700; color: var(--primary-brown);">${formatTestScore(t.score)}</td>
        <td>${t.rating ? `<span class="badge badge-active">${escapeHtml(t.rating)}</span>` : ""}</td>
        <td>${escapeHtml(t.prize)}</td>
        <td>${escapeHtml(formatHijriDate(t.date)) || "—"}</td>
        <td class="no-print">
          <button class="btn btn-outline-brown btn-sm" onclick="openModalEditTest('${t.id}')">تعديل</button>
          <button class="btn btn-danger btn-sm" onclick="deleteTest('${t.id}')">حذف</button>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;

  const reportWrapper = document.getElementById("tests-report-wrapper");
  if (reportWrapper && reportWrapper.style.display !== "none") {
    generateTestsReport();
  }
};

// استخراج تقرير الاختبارات: جدول نظيف (بدون عمود الإجراءات أو أي أزرار)
// بترويسة وتذييل الطباعة الرسمية - هو وحده ما يُطبع أو يُصدَّر
window.generateTestsReport = function () {
  const wrapper = document.getElementById("tests-report-wrapper");
  if (!wrapper) return null;

  const rows = getFilteredSortedTests();
  const cell = "padding: 8px; border: 1px solid #2E657E; text-align: center;";
  const head = "padding: 10px 8px; border: 1px solid #2E657E; text-align: center;";

  let bodyHtml = "";
  if (rows.length === 0) {
    bodyHtml =
      '<tr><td colspan="8" style="padding: 16px; text-align: center;">لا توجد اختبارات مطابقة</td></tr>';
  } else {
    rows.forEach(({ test: t, studentName, circleName }, idx) => {
      bodyHtml += `
        <tr>
          <td style="${cell}">${idx + 1}</td>
          <td style="${cell} font-weight: 800; text-align: right; white-space: nowrap;">${escapeHtml(studentName)}</td>
          <td style="${cell}">${escapeHtml(circleName)}</td>
          <td style="${cell}">${escapeHtml(t.type) || "—"}</td>
          <td style="${cell} font-weight: 700;">${formatTestScore(t.score)}</td>
          <td style="${cell}">${escapeHtml(t.rating)}</td>
          <td style="${cell}">${escapeHtml(t.prize)}</td>
          <td style="${cell}">${escapeHtml(formatHijriDate(t.date)) || "—"}</td>
        </tr>
      `;
    });
  }

  const circleFilter =
    document.getElementById("filter-test-circle")?.value || "all";
  const circle = (window.appStore?.circles || []).find(
    (c) => c.id === circleFilter,
  );
  const chrome = window.buildOfficialPrintChrome(
    "سجل الاختبارات والنتائج",
    circle ? circle.name : "كل الحلقات",
    "",
    "",
  );

  wrapper.innerHTML = `
    <style>
      #tests-report-table tbody tr:nth-child(even) { background-color: #DDECF3 !important; }
      #tests-report-table thead th { background-color: #2E657E !important; color: #ffffff !important; border-bottom-color: #C9A227 !important; }
    </style>
    <div style="border: 2.5px double #2E657E; border-radius: 8px; padding: 1.5rem; background: #ffffff;">
      ${chrome.header}
      <div class="table-responsive" style="margin-bottom: 0.8rem;">
        <table class="data-table" id="tests-report-table" style="width: 100%; border-collapse: collapse; border: 1.5px solid #2E657E;">
          <thead>
            <tr>
              <th style="${head} width: 40px;">م</th>
              <th style="${head}">اسم الطالب</th>
              <th style="${head}">الحلقة</th>
              <th style="${head}">المرحلية</th>
              <th style="${head}">الدرجة</th>
              <th style="${head}">التقدير</th>
              <th style="${head}">الجائزة</th>
              <th style="${head}">التاريخ</th>
            </tr>
          </thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </div>
      ${chrome.footer}
    </div>
  `;
  wrapper.style.display = "block";
  return document.getElementById("tests-report-table");
};

const setTestModalMode = (isEdit) => {
  const title = document.getElementById("test-modal-title");
  const submit = document.getElementById("test-modal-submit");
  if (title) title.textContent = isEdit ? "تعديل اختبار" : "تسجيل اختبار جديد";
  if (submit)
    submit.textContent = isEdit ? "حفظ التعديلات" : "حفظ الاختبار";
};

window.openModalAddTest = function () {
  window.editingTestId = null;
  window.editingTestStudentId = null;
  setTestModalMode(false);

  const filterInput = document.getElementById("test-student-filter");
  if (filterInput) filterInput.value = "";

  const stuSelect = document.getElementById("test-student-select");
  if (stuSelect) stuSelect.value = "";
  populateTestStudentsDropdown();

  const typeInput = document.getElementById("test-type");
  if (typeInput) {
    typeInput.innerHTML = buildMarhaliyaOptionsHtml("", {
      value: "",
      label: "اختر المرحلية",
    });
    typeInput.value = "";
  }

  const scoreInput = document.getElementById("test-score");
  if (scoreInput) scoreInput.value = "";

  const ratingSelect = document.getElementById("test-rating");
  if (ratingSelect) ratingSelect.value = "";

  const prizeInput = document.getElementById("test-prize");
  if (prizeInput) prizeInput.value = "";

  openModal("modal-add-test");
};

// تعديل اختبار مسجَّل: نفس نافذة الإضافة معبّأة ببيانات الاختبار (الطالب، المرحلية،
// الدرجة، التقدير، الجائزة)؛ يبقى معرّف الاختبار وتاريخه كما هما
window.openModalEditTest = function (testId) {
  const test = (window.appStore?.tests || []).find((t) => t.id === testId);
  if (!test) {
    alert("⚠️ لم يتم العثور على هذا الاختبار.");
    return;
  }

  window.editingTestId = testId;
  window.editingTestStudentId = test.studentId;
  setTestModalMode(true);

  const filterInput = document.getElementById("test-student-filter");
  if (filterInput) filterInput.value = "";
  populateTestStudentsDropdown();
  const stuSelect = document.getElementById("test-student-select");
  if (stuSelect) stuSelect.value = test.studentId || "";

  const typeSelect = document.getElementById("test-type");
  if (typeSelect) {
    // قيمة المرحلية القديمة غير الموجودة في القائمة تبقى خياراً محدداً فلا تضيع
    typeSelect.innerHTML = buildMarhaliyaOptionsHtml(test.type || "", {
      value: "",
      label: "اختر المرحلية",
    });
  }

  const scoreInput = document.getElementById("test-score");
  if (scoreInput) scoreInput.value = test.score ?? "";

  const ratingSelect = document.getElementById("test-rating");
  if (ratingSelect) {
    const rating = test.rating || "";
    if (![...ratingSelect.options].some((o) => o.value === rating)) {
      ratingSelect.insertAdjacentHTML(
        "beforeend",
        `<option value="${escapeHtml(rating)}">${escapeHtml(rating)}</option>`,
      );
    }
    ratingSelect.value = rating;
  }

  const prizeInput = document.getElementById("test-prize");
  if (prizeInput) prizeInput.value = test.prize || "";

  openModal("modal-add-test");
};

// كل الطلاب النشطين بلا اشتراط اختيار الحلقة، مرتبين أبجدياً ويظهر بجانب كل
// اسم حلقته - والبحث يطابق اسم الطالب أو اسم الحلقة
window.populateTestStudentsDropdown = function () {
  const stuSelect = document.getElementById("test-student-select");
  if (!stuSelect) return;

  const query = (document.getElementById("test-student-filter")?.value || "")
    .trim()
    .toLowerCase();
  const previousVal = stuSelect.value;
  const circles = window.appStore?.circles || [];

  const list = (window.appStore?.students || [])
    .filter(
      (s) => s.status === "active" || s.id === window.editingTestStudentId,
    )
    .map((s) => {
      const circle = circles.find((c) => c.id === s.circleId);
      return { student: s, circleName: circle ? circle.name : "بدون حلقة" };
    })
    .filter(
      ({ student, circleName }) =>
        !query ||
        (student.name || "").toLowerCase().includes(query) ||
        circleName.toLowerCase().includes(query),
    )
    .sort((a, b) =>
      (a.student.name || "").localeCompare(b.student.name || "", "ar"),
    );

  let opts = "";
  list.forEach(({ student, circleName }) => {
    opts += `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)} — ${escapeHtml(circleName)}</option>`;
  });
  stuSelect.innerHTML =
    opts || '<option value="" disabled>لا يوجد طالب مطابق</option>';

  if (list.some(({ student }) => student.id === previousVal)) {
    stuSelect.value = previousVal;
  } else if (list.length === 1) {
    stuSelect.value = list[0].student.id;
  }
};

window.handleSaveTest = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const studentId = document.getElementById("test-student-select")?.value || "";
  const type = (document.getElementById("test-type")?.value || "").trim();
  // الدرجة والتقدير والجائزة اختيارية: ما لم يُكتب يبقى فارغاً
  const score = (document.getElementById("test-score")?.value || "").trim();
  const rating = document.getElementById("test-rating")?.value || "";
  const prize = (document.getElementById("test-prize")?.value || "").trim();

  const student = (window.appStore?.students || []).find(
    (s) => s.id === studentId,
  );
  if (!student || !type) {
    alert("يرجى اختيار الطالب والمرحلية.");
    return;
  }

  if (window.editingTestId) {
    const existing = (window.appStore?.tests || []).find(
      (t) => t.id === window.editingTestId,
    );
    if (existing) {
      // الحلقة تتغير فقط إن تغيّر الطالب، وإلا تبقى حلقة الاختبار الأصلية كما سُجّلت
      if (existing.studentId !== studentId) {
        existing.circleId = student.circleId || "";
      }
      existing.studentId = studentId;
      existing.type = type;
      existing.score = score;
      existing.rating = rating;
      existing.prize = prize;

      if (typeof saveToCloud === "function")
        saveToCloud("tests", existing.id, existing);
      if (typeof saveLocalStore === "function") saveLocalStore();

      window.editingTestId = null;
      window.editingTestStudentId = null;
      closeModal("modal-add-test");
      alert("✅ تم حفظ التعديل بنجاح!");
      renderTestsTable();
      return;
    }
  }

  const now = new Date();
  const newTest = {
    id: "test_" + Date.now(),
    circleId: student.circleId || "",
    studentId,
    type,
    score,
    rating,
    prize,
    date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
    createdAt: Date.now(),
  };

  if (!window.appStore.tests) window.appStore.tests = [];
  window.appStore.tests.push(newTest);

  if (typeof saveToCloud === "function")
    saveToCloud("tests", newTest.id, newTest);
  if (typeof saveLocalStore === "function") saveLocalStore();

  closeModal("modal-add-test");
  alert("✅ تم حفظ الاختبار بنجاح!");
  renderTestsTable();
};

window.deleteTest = function (testId) {
  if (!confirm("هل أنت متأكد من حذف هذا الاختبار؟")) return;

  window.appStore.tests = (window.appStore.tests || []).filter(
    (t) => t.id !== testId,
  );
  if (typeof saveToCloud === "function")
    saveToCloud("tests", testId, null, true);
  if (typeof saveLocalStore === "function") saveLocalStore();

  renderTestsTable();
};

// لوحة التميز والشاشة الذكية
function getSundayToWednesdayDatesForWeek(weekOption = "current") {
  // أسبوع برقمه أو أسبوع الشاشة المثبّت (دفعة 2026-12-22): غير ذلك يبقى الحساب كما هو
  if (typeof window.resolveTamayuzWeekOption === "function") {
    const resolved = window.resolveTamayuzWeekOption(weekOption);
    if (resolved) return resolved;
  }
  const now = new Date();
  const dayOfWeek = now.getDay();

  if (weekOption === "screen_cycle") {
    // أسبوع التميز المعروض (الشاشة ورسالة الطالب): من الخميس حتى الأربعاء التالي يُعرض
    // أسبوع الأحد-الأربعاء الذي انتهى، أي آخر أربعاء قبل اليوم (يوم الأربعاء نفسه يعرض
    // الأسبوع السابق لأن تسميعه لم يكتمل بعد)
    const daysSinceWednesday = (dayOfWeek - 3 + 7) % 7 || 7;
    const referenceWednesday = new Date(now);
    referenceWednesday.setDate(now.getDate() - daysSinceWednesday);
    const sunday = new Date(referenceWednesday);
    sunday.setDate(referenceWednesday.getDate() - 3);
    const days = [];
    for (let i = 0; i < 4; i++) {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      days.push(`${y}-${m}-${day}`);
    }
    return days;
  }

  let offsetWeeks = 0;
  if (weekOption === "w_1") offsetWeeks = 1;
  else if (weekOption === "w_2") offsetWeeks = 2;
  else if (weekOption === "w_3") offsetWeeks = 3;
  else if (weekOption === "w_4") offsetWeeks = 4;

  const sunday = new Date(now);
  sunday.setDate(now.getDate() - dayOfWeek - offsetWeeks * 7);

  const days = [];
  for (let i = 0; i < 4; i++) {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    days.push(`${y}-${m}-${day}`);
  }
  return days;
}

// رقم أسبوع التميز وفترته بالهجري، مثال: "الأسبوع 6 من الأحد 22 ربيع الآخر إلى الأربعاء
// 25 ربيع الآخر 1448هـ" - الترقيم مستمر من الأحد 30 أغسطس 2026
const TAMAYUZ_WEEK_EPOCH_SUNDAY = new Date(2026, 7, 30);
// أسابيع الدوام: الأسبوع 1 يبدأ الأحد 30 أغسطس 2026 (أول يوم دوام)، وكل أسبوع من الأحد إلى
// السبت، فما يُسجَّل في الخميس-السبت (الإجازة) يتبع الأسبوع الذي انتهى
window.getStudyWeekNumber = function (dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ""));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  const diffDays = Math.round((d - TAMAYUZ_WEEK_EPOCH_SUNDAY) / 86400000);
  return Math.floor(diffDays / 7) + 1;
};

window.getStudyWeekRange = function (weekNum) {
  const sunday = new Date(TAMAYUZ_WEEK_EPOCH_SUNDAY);
  sunday.setDate(sunday.getDate() + (weekNum - 1) * 7);
  const wednesday = new Date(sunday);
  wednesday.setDate(sunday.getDate() + 3);
  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { sunday: fmt(sunday), wednesday: fmt(wednesday) };
};

window.getStudyWeekLabel = function (weekNum) {
  if (weekNum < 1) return "قبل بداية الدوام";
  const r = getStudyWeekRange(weekNum);
  return `الأسبوع ${weekNum} (${formatHijriDate(r.sunday)} – ${formatHijriDate(r.wednesday)})`;
};

// خيارات قائمة الأسابيع: "كل الأسابيع" ثم من الأسبوع 1 حتى الأسبوع الحالي (الأحدث أولاً)،
// مع أي أسبوع آخر فيه سجلات
window.buildStudyWeekOptionsHtml = function (extraDates) {
  const current = getStudyWeekNumber(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`,
  );
  const weeks = new Set();
  for (let w = 1; w <= Math.max(1, current); w++) weeks.add(w);
  (extraDates || []).forEach((d) => {
    const w = getStudyWeekNumber(d);
    if (w !== null) weeks.add(w < 1 ? 0 : w);
  });
  let html = '<option value="all">كل الأسابيع</option>';
  Array.from(weeks)
    .sort((a, b) => b - a)
    .forEach((w) => {
      html += `<option value="${w}">${getStudyWeekLabel(w)}</option>`;
    });
  return html;
};

window.testMatchesStudyWeek = function (test, weekFilter) {
  if (!weekFilter || weekFilter === "all") return true;
  const w = getStudyWeekNumber(test && test.date);
  if (w === null) return false;
  return String(w < 1 ? 0 : w) === String(weekFilter);
};

window.getTamayuzDisplayWeekLabel = function () {
  const days = getSundayToWednesdayDatesForWeek("screen_cycle");
  if (!days || days.length < 4) return "";
  const [sy, sm, sd] = days[0].split("-").map(Number);
  const [, wm, wd] = days[3].split("-").map(Number);
  const sundayDate = new Date(sy, sm - 1, sd);
  const diffDays = Math.round(
    (sundayDate - TAMAYUZ_WEEK_EPOCH_SUNDAY) / (24 * 60 * 60 * 1000),
  );
  const weekNum = Math.max(1, Math.floor(diffDays / 7) + 1);
  if (window.HIJRI_SUPPORTED) {
    return `الأسبوع ${weekNum} من الأحد ${formatHijriDate(days[0])} إلى الأربعاء ${formatHijriDate(days[3])}`;
  }
  return `الأسبوع ${weekNum} من الأحد ${sd} / ${sm} إلى الأربعاء ${wd} / ${wm}`;
};

function isStudentTamayuzForWeek(studentId, weekOption = "current") {
  // تعديل المدير اليدوي للأسبوع أولاً ثم نفس الشروط (بفهرس أسرع)
  if (typeof window.tamayuzWeekCheck === "function")
    return window.tamayuzWeekCheck(studentId, weekOption);
  if (
    typeof window.isStudentTamayuzExcluded === "function" &&
    window.isStudentTamayuzExcluded(studentId)
  )
    return false;
  const weekDays = getSundayToWednesdayDatesForWeek(weekOption);
  if (!weekDays || weekDays.length !== 4) return false;

  const isCleanMumtazOrEmpty = (r) => {
    if (!r) return true;
    const clean = String(r).trim();
    if (clean === "" || clean === "—" || clean === "-" || clean === "لا يوجد")
      return true;
    return clean.includes("ممتاز");
  };

  for (const day of weekDays) {
    const att = (window.appStore?.attendance || []).find(
      (a) => a.studentId === studentId && a.date === day,
    );
    if (!att || (att.status !== "present" && att.status !== "late")) {
      return false;
    }

    const tasm = (window.appStore?.tasmeea || []).find(
      (t) => t.studentId === studentId && t.date === day,
    );
    if (!tasm) {
      return false;
    }
    if (
      !isCleanMumtazOrEmpty(tasm.hifzRating) ||
      !isCleanMumtazOrEmpty(tasm.murajaaRating) ||
      !isCleanMumtazOrEmpty(tasm.tilawaRating) ||
      !isCleanMumtazOrEmpty(tasm.rating)
    ) {
      return false;
    }
  }

  return true;
}

window.getQualifyingTamayuzStudents = function (weekOption = "current") {
  const activeStudents = (window.appStore?.students || []).filter(
    (s) => s.status === "active",
  );

  const qualifying = activeStudents.filter((s) =>
    isStudentTamayuzForWeek(s.id, weekOption),
  );

  const savedOrder = window.appStore?.screenOrder || [];
  if (savedOrder.length > 0) {
    qualifying.sort((a, b) => {
      const idxA = savedOrder.indexOf(a.id);
      const idxB = savedOrder.indexOf(b.id);
      if (idxA > -1 && idxB > -1) return idxA - idxB;
      if (idxA > -1) return -1;
      if (idxB > -1) return 1;
      return 0;
    });
  }

  return qualifying;
};

window.renderTamayuzBoard = function () {
  const tbody = document.getElementById("tamayuz-students-body");
  if (!tbody) return;

  const weekFilter =
    document.getElementById("tamayuz-week-filter")?.value || "current";
  const qualifyingStudents = getQualifyingTamayuzStudents(weekFilter);

  if (qualifyingStudents.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="text-center text-muted p-4">
          لا يوجد طلاب متميزون لهذا الأسبوع (يشترط حضور 4 أيام كاملة من الأحد إلى الأربعاء والحصول على ممتاز في جميع المقررات)
        </td>
      </tr>
    `;
    return;
  }

  let html = "";
  qualifyingStudents.forEach((stu, idx) => {
    const circle = (window.appStore?.circles || []).find(
      (c) => c.id === stu.circleId,
    );
    const circleName = circle ? circle.name : "جامع الهدى";
    const isTrophyWinner = (window.appStore?.trophyStudentIds || []).includes(
      stu.id,
    );

    html += `
      <tr>
        <td style="font-weight: 800;">${isTrophyWinner ? "🏆 " : "⭐ "}${escapeHtml(stu.name)}</td>
        <td><span style="font-weight: 600; color: var(--text-dark);">${escapeHtml(circleName)}</span></td>
        <td><span class="badge badge-active">100% (حضور 4 / 4 أيام)</span></td>
        <td><span class="badge badge-active">متقن (ممتاز)</span></td>
        <td><span class="badge" style="background:#805333; color:#fff;">${isTrophyWinner ? "الكأس 🏆" : `متميز #${idx + 1}`}</span></td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
};

function exitScreenFullscreenIfActive() {
  const exit =
    document.exitFullscreen ||
    document.webkitExitFullscreen ||
    document.msExitFullscreen;
  if (exit) exit.call(document);
}

window.toggleScreenFullscreen = function () {
  const target = document.getElementById("mosque-screen-grid");
  if (!target) return;

  if (!document.fullscreenElement) {
    const request =
      target.requestFullscreen ||
      target.webkitRequestFullscreen ||
      target.msRequestFullscreen;
    if (request) {
      request.call(target).catch((e) => {
        console.warn("تعذر تفعيل وضع ملء الشاشة:", e);
        alert("⚠️ تعذر تفعيل وضع ملء الشاشة على هذا الجهاز/المتصفح.");
      });
    }
  } else {
    exitScreenFullscreenIfActive();
  }
};

document.addEventListener("click", () => {
  if (
    document.fullscreenElement &&
    document.fullscreenElement.id === "mosque-screen-grid"
  ) {
    exitScreenFullscreenIfActive();
  }
});

document.addEventListener("fullscreenchange", () => {
  const btn = document.getElementById("btn-screen-fullscreen");
  if (!btn) return;
  btn.textContent = document.fullscreenElement
    ? "⤢ الخروج من ملء الشاشة"
    : "🖥️ ملء الشاشة";
});

// "المركز الأول" على الشاشة: يختاره المدير لكل حلقة (أكثر من طالب مسموح). يُحفظ لكل أسبوع
// تحت أحد ذلك الأسبوع، فيبدأ كل أسبوع جديد بلا اختيار (السلوك المعتاد: أول طالب في الحلقة)،
// وتبقى اختيارات الأسابيع السابقة محفوظة في البيانات لتقرير التميز لاحقاً
function getScreenTamayuzWeekKey() {
  const days = getSundayToWednesdayDatesForWeek("screen_cycle");
  return days && days[0] ? days[0] : "";
}

function firstPlaceCircleKey(circleId) {
  return String(circleId || "_none");
}

function getFirstPlaceIdsForCircle(circleId, weekKey) {
  const byWeek = window.appStore?.firstPlaceByWeek;
  const week =
    byWeek && typeof byWeek === "object" ? byWeek[weekKey] : null;
  const ids =
    week && Array.isArray(week[firstPlaceCircleKey(circleId)])
      ? week[firstPlaceCircleKey(circleId)]
      : [];
  return ids.map(String);
}

window.renderScreenView = function () {
  const grid = document.getElementById("mosque-screen-grid");
  const tbody = document.getElementById("screen-manage-table-body");
  const qualifyingStudents = getQualifyingTamayuzStudents("screen_cycle");
  const screenWeekKey = getScreenTamayuzWeekKey();

  // أصحاب الشريط الأول في كل حلقة: من اختارهم المدير "مركز أول" هذا الأسبوع، وإن لم يختر
  // أحداً في الحلقة فأول طالب فيها كالمعتاد. الكأس متاح لأي منهم
  const circleLeaderIds = new Set();
  const firstPlaceIds = new Set();
  {
    const byCircle = {};
    qualifyingStudents.forEach((stu) => {
      const k = firstPlaceCircleKey(stu.circleId);
      (byCircle[k] = byCircle[k] || []).push(stu);
    });
    Object.keys(byCircle).forEach((k) => {
      const list = byCircle[k];
      const picked = new Set(getFirstPlaceIdsForCircle(k, screenWeekKey));
      const pickedHere = list.filter((s) => picked.has(String(s.id)));
      if (pickedHere.length) {
        pickedHere.forEach((s) => {
          firstPlaceIds.add(s.id);
          circleLeaderIds.add(s.id);
        });
      } else {
        circleLeaderIds.add(list[0].id);
      }
    });
  }

  const trophyStudentIds = new Set(
    typeof getScreenTrophyIds === "function"
      ? getScreenTrophyIds()
      : window.appStore?.trophyStudentIds || [],
  );
  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];

  const shortenNameForScreen = (fullName) => {
    const tokens = String(fullName || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const connectors = new Set(["بن", "ابن", "آل", "ال"]);
    const result = [];
    let contentCount = 0;
    for (let i = 0; i < tokens.length && contentCount < 3; i++) {
      result.push(tokens[i]);
      if (!connectors.has(tokens[i])) contentCount++;
    }
    if (
      connectors.has(result[result.length - 1]) &&
      result.length < tokens.length
    ) {
      result.push(tokens[result.length]);
    }
    return result.join(" ");
  };

  const KNOWN_COMPANION_NAMES = [
    "أبو بكر",
    "عمر بن الخطاب",
    "عثمان بن عفان",
    "علي بن أبي طالب",
    "أنس بن مالك",
    "معاذ بن جبل",
    "خالد بن الوليد",
    "بلال بن رباح",
    "سعد بن أبي وقاص",
    "الزبير بن العوام",
    "طلحة بن عبيدالله",
    "عبدالرحمن بن عوف",
    "أبو عبيدة",
    "عبدالله بن عمر",
    "عبدالله بن مسعود",
    "أبي بن كعب",
    "معاوية بن أبي سفيان",
    "سعيد بن زيد",
  ];

  const normalizeArabicAlef = (str) => String(str || "").replace(/[أإآ]/g, "ا");
  const companionHonorific = (circleName) => {
    const name = normalizeArabicAlef(circleName);
    return KNOWN_COMPANION_NAMES.some((c) =>
      name.includes(normalizeArabicAlef(c)),
    )
      ? '<span class="honorific">رضي الله عنه</span>'
      : "";
  };

  const getHijriFullLabel = (dateObj) => {
    try {
      const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
        day: "numeric",
        month: "numeric",
        year: "numeric",
      }).formatToParts(dateObj);
      const day = parts.find((p) => p.type === "day")?.value || "";
      const month = parts.find((p) => p.type === "month")?.value || "";
      const year = parts.find((p) => p.type === "year")?.value || "";
      const dayName = new Intl.DateTimeFormat("ar", {
        weekday: "long",
      }).format(dateObj);
      if (window.HIJRI_SUPPORTED) return `يوم ${dayName} ${formatHijriDate(dateObj)}`;
      return day && month && year
        ? `يوم ${dayName} ${day} / ${month} / ${year}هـ`
        : "";
    } catch (e) {
      return "";
    }
  };

  const displayCurrentSlide = () => {
    if (!grid) return;

    if (window.screenCurrentSlide === "tamayuz") {
      if (qualifyingStudents.length === 0) {
        grid.innerHTML = `
          <div class="empty-state-card" style="grid-column:1/-1; padding:3rem 1.5rem; text-align:center; background:#fff; border-radius:12px; border:2px dashed #d7ccc8;">
            <h2 style="color:var(--primary-brown); font-size:1.8rem; font-weight:900; margin-bottom:0.6rem;">🌟 المتميزون في الحلقات 🌟</h2>
            <p class="text-muted" style="font-size:1.1rem;">لا يوجد طلاب حققوا شروط التميز لهذا الأسبوع حتى الآن</p>
          </div>
        `;
      } else {
        const circleGroupsById = {};
        qualifyingStudents.forEach((stu) => {
          if (!circleGroupsById[stu.circleId]) {
            const circle = (window.appStore?.circles || []).find(
              (c) => c.id === stu.circleId,
            );
            circleGroupsById[stu.circleId] = {
              circleId: stu.circleId,
              circleName: circle ? circle.name : "جامع الهدى",
              students: [],
            };
          }
          circleGroupsById[stu.circleId].students.push(stu);
        });

        const circleGroups = (window.appStore?.circles || [])
          .map((c) => circleGroupsById[c.id])
          .filter(Boolean);

        Object.keys(circleGroupsById).forEach((cid) => {
          if (!circleGroups.some((g) => g.circleId === cid)) {
            circleGroups.push(circleGroupsById[cid]);
          }
        });

        const colsHtml = circleGroups
          .map((group, gIdx) => {
            const isTeal = gIdx % 2 === 0;
            const barClass = isTeal ? "teal" : "brown";
            const pillClass = isTeal ? "gray" : "tan";
            const picked = group.students.filter((s) => firstPlaceIds.has(s.id));
            const topStudents = picked.length ? picked : [group.students[0]];
            const topIds = new Set(topStudents.map((s) => s.id));
            const restHtml = group.students
              .filter((stu) => !topIds.has(stu.id))
              .map(
                (stu) => `
                  <div class="screen-pill ${pillClass}">${escapeHtml(shortenNameForScreen(stu.name))}</div>
                `,
              )
              .join("");

            const barsHtml = topStudents
              .map((topStudent) => {
                const isTrophyWinner = trophyStudentIds.has(topStudent.id);
                return `<div class="screen-rank-bar ${barClass}${isTrophyWinner ? " trophy" : ""}">${isTrophyWinner ? "🏆 " : ""}${escapeHtml(shortenNameForScreen(topStudent.name))}</div>`;
              })
              .join("");
            return `
              <div class="screen-circle-col">
                <div class="screen-circle-title">${escapeHtml(group.circleName)} ${companionHonorific(group.circleName)}</div>
                ${barsHtml}
                ${restHtml}
              </div>
            `;
          })
          .join("");

        grid.innerHTML = `
          <div class="screen-board">
            <div class="screen-board-rail"></div>
            <div class="screen-board-body">
              <div class="screen-board-header">
                <img src="report_logo_right.png" alt="شعار المَجْمَع" />
                <div class="screen-board-title">
                  <h2>المتميزون في الحلقات</h2>
                  <p>الحضور كامل الاسبوع وحصول الطالب على تقدير ممتاز على المنهج لكل الاسبوع</p>
                  <p class="screen-board-period">${getTamayuzDisplayWeekLabel()}</p>
                </div>
                <img src="report_logo_left.png" alt="شعار المَجْمَع" />
              </div>
              <div class="screen-circle-cols tamayuz-cols" style="--tmz-cols: ${circleGroups.length <= 3 ? Math.max(1, circleGroups.length) : Math.ceil(circleGroups.length / 2)};">${colsHtml}</div>
              <div class="screen-board-footer">
                <span style="color: var(--primary-teal);">الشاشة الالكترونية للمَجْمَع</span>
                <span>إدارة المَجْمَع القرآني</span>
              </div>
            </div>
          </div>
        `;
      }
    } else if (
      window.screenCurrentSlide === "tests" &&
      typeof buildScreenTestsSlideHtml === "function"
    ) {
      grid.innerHTML = buildScreenTestsSlideHtml(
        shortenNameForScreen,
        companionHonorific,
      );
    } else if (window.screenCurrentSlide === "topcompleted") {
      const todayTasmeeaTop = (window.appStore?.tasmeea || []).filter(
        (t) => t.date === todayStr,
      );

      const buildTopCompletedPills = (
        fieldName,
        ratingFieldName,
        orderFieldName,
        pillClass,
      ) => {
        const rows = todayTasmeeaTop
          .filter((t) => t[fieldName] && String(t[fieldName]).trim() !== "")
          .filter((t) => String(t[ratingFieldName] || "").trim() !== "يعيد")
          .sort(
            (a, b) =>
              (a[orderFieldName] || a.updatedAt || 0) -
              (b[orderFieldName] || b.updatedAt || 0),
          )
          .slice(0, 15);

        if (rows.length === 0) {
          return `<div class="screen-pill ${pillClass}" style="opacity:0.6;">لا يوجد بعد</div>`;
        }

        return rows
          .map((t, idx) => {
            const student = (window.appStore?.students || []).find(
              (s) => s.id === t.studentId,
            );
            return `<div class="screen-pill ${pillClass}"><span class="rank-num">${idx + 1}</span>${escapeHtml(shortenNameForScreen(student ? student.name : "—"))}</div>`;
          })
          .join("");
      };

      grid.innerHTML = `
        <div class="screen-board">
          <div class="screen-board-rail"></div>
          <div class="screen-board-body">
            <div class="screen-board-header">
              <img src="report_logo_right.png" alt="شعار المَجْمَع" />
              <div class="screen-board-title">
                <h2>المنجزون أولاً</h2>
                <p>المنجزون في حلقات الدرس والمراجعة والتلاوة أولاً</p>
                <p class="screen-board-period">${getHijriFullLabel(now)}</p>
              </div>
              <img src="report_logo_left.png" alt="شعار المَجْمَع" />
            </div>
            <div class="screen-circle-cols" style="grid-template-columns: repeat(3, 1fr);">
              <div class="screen-circle-col">
                <div class="screen-circle-title">حلقة الدرس الجديد</div>
                ${buildTopCompletedPills("hifzSurah", "hifzRating", "hifzOrderAt", "gray")}
              </div>
              <div class="screen-circle-col">
                <div class="screen-circle-title">حلقة المراجعة</div>
                ${buildTopCompletedPills("murajaaSurah", "murajaaRating", "murajaaOrderAt", "tan")}
              </div>
              <div class="screen-circle-col">
                <div class="screen-circle-title">حلقة التلاوة</div>
                ${buildTopCompletedPills("tilawaSurah", "tilawaRating", "tilawaOrderAt", "gray")}
              </div>
            </div>
            <div class="screen-board-footer">
              <span style="color: var(--primary-teal);">الشاشة الالكترونية للمَجْمَع</span>
              <span>إدارة المَجْمَع القرآني</span>
            </div>
          </div>
        </div>
      `;
    } else {
      const isWorkday =
        typeof isOfficialWorkday === "function"
          ? isOfficialWorkday(todayStr)
          : new Date(todayStr).getDay() >= 0 &&
            new Date(todayStr).getDay() <= 3;

      const activeStudents = (window.appStore?.students || []).filter(
        (s) => s.status === "active",
      );
      const teachersCount = (window.appStore?.teachers || []).filter(
        (t) => t.status === "active",
      ).length;
      const circlesCount = (window.appStore?.circles || []).length;
      const todayAtt = (window.appStore?.attendance || []).filter(
        (a) => a.date === todayStr,
      );
      const presentCount = todayAtt.filter(
        (a) => a.status === "present" || a.status === "late",
      ).length;

      let absentCount = todayAtt.filter((a) => a.status === "absent").length;
      if (isWorkday) {
        absentCount = Math.max(0, activeStudents.length - presentCount);
      }

      const todayTasmeea = (window.appStore?.tasmeea || []).filter(
        (t) => t.date === todayStr,
      );
      const recitedCount = new Set(
        todayTasmeea
          .filter((t) => t.hifzSurah || t.murajaaSurah || t.tilawaSurah)
          .map((t) => t.studentId),
      ).size;

      const statTile = (tone, icon, label, value) => `
        <div class="screen-stat-tile ${tone}">
          <div class="screen-stat-icon">${icon}</div>
          <div class="screen-stat-value">${value}</div>
          <div class="screen-stat-label">${label}</div>
        </div>
      `;

      grid.innerHTML = `
        <div class="screen-board">
          <div class="screen-board-rail"></div>
          <div class="screen-board-body">
            <div class="screen-board-header">
              <img src="report_logo_right.png" alt="شعار المَجْمَع" />
              <div class="screen-board-title">
                <h2>إحصائيات اليوم</h2>
                <p>متابعة الحضور والتسميع في حلقات المَجْمَع لهذا اليوم</p>
                <p class="screen-board-period">${getHijriFullLabel(now)}</p>
              </div>
              <img src="report_logo_left.png" alt="شعار المَجْمَع" />
            </div>
            <div class="screen-stats-grid">
              ${statTile("teal", "👨‍🎓", "إجمالي الطلاب المسجلين", activeStudents.length)}
              ${statTile("green", "🟢", "الحاضرون اليوم", presentCount)}
              ${statTile("red", "🔴", "الغائبون اليوم", absentCount)}
              ${statTile("brown", "📖", "سمّعوا اليوم", recitedCount)}
              ${statTile("teal", "🕌", "عدد الحلقات", circlesCount)}
              ${statTile("brown", "👨‍🏫", "عدد المعلمين", teachersCount)}
            </div>
            <div class="screen-board-footer">
              <span style="color: var(--primary-teal);">الشاشة الالكترونية للمَجْمَع</span>
              <span>إدارة المَجْمَع القرآني</span>
            </div>
          </div>
        </div>
      `;
    }
  };

  // أقسام الشاشة حسب اختيار المدير (المتميزون، الاختبارات، الإحصائيات، المنجزون أولاً)
  const availableScreenSlides =
    typeof buildScreenSlideList === "function"
      ? buildScreenSlideList(qualifyingStudents)
      : ["stats", "topcompleted"];
  if (
    typeof buildScreenSlideList !== "function" &&
    qualifyingStudents.length > 0
  )
    availableScreenSlides.unshift("tamayuz");

  if (!availableScreenSlides.includes(window.screenCurrentSlide)) {
    window.screenCurrentSlide = availableScreenSlides[0];
  }

  displayCurrentSlide();
  if (typeof renderTamayuzControlCard === "function") renderTamayuzControlCard();

  if (window.screenFlipTimer) clearInterval(window.screenFlipTimer);
  if (availableScreenSlides.length > 1) {
    window.screenFlipTimer = setInterval(() => {
      const curIdx = availableScreenSlides.indexOf(window.screenCurrentSlide);
      const nextIdx = (curIdx + 1) % availableScreenSlides.length;
      window.screenCurrentSlide = availableScreenSlides[nextIdx];
      // وصلت تغييرات جديدة (استماع حساب الشاشة): تُعرض الشريحة التالية ببيانات محدَّثة
      if (window.__screenDataDirty) {
        window.__screenDataDirty = false;
        renderScreenView();
        return;
      }
      displayCurrentSlide();
    }, 15000);
  }

  // المؤقت يُنشأ مرة واحدة (لا يُعاد ضبطه مع كل إعادة رسم للشاشة، وإلا لا يحين موعده أبداً
  // إذا كانت التغييرات تصل باستمرار)
  if (!window.screenDataRefreshTimer) {
    window.screenDataRefreshTimer = setInterval(async () => {
      const isScreenAccount =
        window.currentUser && window.currentUser.role === window.ROLES.SCREEN;
      const screenViewActive = document
        .getElementById("view-screen")
        ?.classList.contains("active");
      // المدير غادر صفحة الشاشة: لا داعي لمزامنة دورية بعد الآن
      if (!isScreenAccount && !screenViewActive) {
        clearInterval(window.screenDataRefreshTimer);
        window.screenDataRefreshTimer = null;
        return;
      }
      if (
        isScreenAccount &&
        typeof isScreenLiveSyncActive === "function" &&
        isScreenLiveSyncActive()
      ) {
        // حساب الشاشة يستمع للتغييرات أصلاً (بلا قراءات عند عدم وجود تغيير)؛ المزامنة هنا
        // فقط عند حلول المزامنة الكاملة الأسبوعية
        if (typeof isFullCloudSyncDue === "function" && isFullCloudSyncDue()) {
          await syncAndPurgeDataFromCloud();
          if (typeof startScreenLiveSync === "function") startScreenLiveSync();
        }
      } else if (typeof syncAndPurgeDataFromCloud === "function") {
        await syncAndPurgeDataFromCloud();
      }
      renderScreenView();
    }, 300000);
  }

  if (!window.screenCurrentDateStr) {
    window.screenCurrentDateStr = new Date().toISOString().split("T")[0];
  }
  if (window.screenDayChangeTimer) clearInterval(window.screenDayChangeTimer);
  window.screenDayChangeTimer = setInterval(() => {
    const nowStr = new Date().toISOString().split("T")[0];
    if (nowStr !== window.screenCurrentDateStr) {
      window.screenCurrentDateStr = nowStr;
      renderScreenView();
    }
  }, 30000);

  if (tbody) {
    if (qualifyingStudents.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="7" class="text-center text-muted p-3">لا يوجد طلاب متميزون حالياً للترتيب</td></tr>';
    } else {
      let tbodyHtml = "";
      qualifyingStudents.forEach((stu, idx) => {
        const circle = (window.appStore?.circles || []).find(
          (c) => c.id === stu.circleId,
        );
        const circleName = circle ? circle.name : "جامع الهدى";
        const isTrophyWinner = trophyStudentIds.has(stu.id);
        const isTrophyEligible = circleLeaderIds.has(stu.id);
        const isFirstPlace = firstPlaceIds.has(stu.id);

        tbodyHtml += `
          <tr>
            <td style="text-align: center; font-weight: 800;">${idx + 1} ${isTrophyWinner ? "🏆" : ""}</td>
            <td style="text-align: center;">
              <input type="checkbox" title="مركز أول في حلقته على الشاشة (هذا الأسبوع)" ${isFirstPlace ? "checked" : ""} onchange="toggleFirstPlaceStudent('${stu.id}')" style="width: 18px; height: 18px; cursor: pointer;">
            </td>
            <td style="text-align: center;">
              ${
                isTrophyEligible
                  ? `<input type="checkbox" title="منح الكأس لهذا الطالب" ${isTrophyWinner ? "checked" : ""} onchange="setTrophyStudent('${stu.id}')" style="width: 18px; height: 18px; cursor: pointer;">`
                  : `<span class="text-muted" style="font-size:0.8rem;" title="الكأس متاح فقط لصاحب المركز الأول في كل حلقة">—</span>`
              }
            </td>
            <td style="font-weight: 700;">${escapeHtml(stu.name)}</td>
            <td>${escapeHtml(circleName)}</td>
            <td><span class="badge badge-active">متميز (حضور 100% وممتاز)</span></td>
            <td style="text-align: center;">
              <button class="btn btn-outline-brown btn-sm" onclick="moveScreenStudentUp(${idx})" ${idx === 0 ? "disabled" : ""}>⬆️ للأعلى</button>
              <button class="btn btn-outline-brown btn-sm" onclick="moveScreenStudentDown(${idx})" ${idx === qualifyingStudents.length - 1 ? "disabled" : ""}>⬇️ للأسفل</button>
            </td>
          </tr>
        `;
      });
      tbody.innerHTML = tbodyHtml;
    }
  }
};

window.moveScreenStudentUp = function (index) {
  const students = getQualifyingTamayuzStudents("screen_cycle");
  if (index <= 0 || index >= students.length) return;

  const currentIds = students.map((s) => s.id);
  const temp = currentIds[index];
  currentIds[index] = currentIds[index - 1];
  currentIds[index - 1] = temp;

  window.appStore.screenOrder = currentIds;
  if (typeof saveToCloud === "function")
    saveToCloud("screenOrder", "current_order", { order: currentIds });
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderScreenView();
};

window.moveScreenStudentDown = function (index) {
  const students = getQualifyingTamayuzStudents("screen_cycle");
  if (index < 0 || index >= students.length - 1) return;

  const currentIds = students.map((s) => s.id);
  const temp = currentIds[index];
  currentIds[index] = currentIds[index + 1];
  currentIds[index + 1] = temp;

  window.appStore.screenOrder = currentIds;
  if (typeof saveToCloud === "function")
    saveToCloud("screenOrder", "current_order", { order: currentIds });
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderScreenView();
};

window.resetScreenStudentOrder = function () {
  window.appStore.screenOrder = [];
  if (typeof saveToCloud === "function")
    saveToCloud("screenOrder", "current_order", {
      order: [],
      trophyStudentIds: [...(window.appStore.trophyStudentIds || [])],
    });
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderScreenView();
  alert("✅ تمت إعادة الترتيب التلقائي بنجاح!");
};

window.setTrophyStudent = function (studentId) {
  const current = new Set(window.appStore.trophyStudentIds || []);
  if (current.has(studentId)) {
    current.delete(studentId);
  } else {
    current.add(studentId);
  }
  const newTrophyIds = Array.from(current);
  window.appStore.trophyStudentIds = newTrophyIds;

  if (typeof saveToCloud === "function") {
    saveToCloud("screenOrder", "current_order", {
      order: [...(window.appStore.screenOrder || [])],
      trophyStudentIds: newTrophyIds,
    });
  }
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderScreenView();
};

// تحديد/إلغاء "المركز الأول" لطالب في حلقته لأسبوع الشاشة الحالي. يُرسل أسبوع الشاشة الحالي
// فقط (كل حلقاته)، فلا تُمس اختيارات الأسابيع السابقة المحفوظة
window.toggleFirstPlaceStudent = function (studentId) {
  if (!window.currentUser || window.currentUser.role !== window.ROLES.ADMIN)
    return;
  const stu = (window.appStore?.students || []).find(
    (s) => String(s.id) === String(studentId),
  );
  const weekKey = getScreenTamayuzWeekKey();
  if (!stu || !weekKey) return;
  const circleKey = firstPlaceCircleKey(stu.circleId);
  const byWeek = window.appStore.firstPlaceByWeek;
  if (!byWeek || typeof byWeek !== "object" || Array.isArray(byWeek))
    window.appStore.firstPlaceByWeek = {};
  const week = { ...(window.appStore.firstPlaceByWeek[weekKey] || {}) };
  const ids = new Set((week[circleKey] || []).map(String));
  if (ids.has(String(studentId))) ids.delete(String(studentId));
  else ids.add(String(studentId));
  week[circleKey] = Array.from(ids);
  window.appStore.firstPlaceByWeek[weekKey] = week;

  if (typeof saveToCloud === "function") {
    saveToCloud("screenOrder", "current_order", {
      firstPlaceByWeek: { [weekKey]: week },
    });
  }
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderScreenView();
};

window.getCurrentLocationCoords = function () {
  if (!navigator.geolocation) {
    alert("⚠️ جهازك لا يدعم خاصية تحديد الموقع الجغرافي GPS.");
    return;
  }

  const input = document.getElementById("set-org-location");
  alert("📡 جاري تحديد موقعك الحالي...");

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude.toFixed(6);
      const lng = pos.coords.longitude.toFixed(6);
      if (input) input.value = `${lat}, ${lng}`;
      alert(`✅ تم تحديد موقعك الحالي: ${lat}, ${lng}`);
    },
    () => {
      alert(
        "❌ تعذر التقاط موقعك الجغرافي. يرجى تفعيل الـ GPS وإعطاء الإذن للمتصفح.",
      );
    },
    { enableHighAccuracy: true, timeout: 10000 },
  );
};

// الخريطة التفاعلية
window.openMapPickerModal = function () {
  const currentLoc = (
    document.getElementById("set-org-location")?.value || ""
  ).trim();
  const currentRadius =
    parseInt(document.getElementById("set-org-radius")?.value || "50", 10) ||
    50;

  const radiusInput = document.getElementById("map-modal-radius-input");
  if (radiusInput) radiusInput.value = currentRadius;

  let defaultLat = 18.2165;
  let defaultLng = 42.5053;

  if (currentLoc && currentLoc.includes(",")) {
    const parts = currentLoc.split(",");
    const pLat = parseFloat(parts[0]);
    const pLng = parseFloat(parts[1]);
    if (!isNaN(pLat) && !isNaN(pLng)) {
      defaultLat = pLat;
      defaultLng = pLng;
    }
  }

  const coordsDisplay = document.getElementById("map-modal-coords-display");
  if (coordsDisplay)
    coordsDisplay.value = `${defaultLat.toFixed(6)}, ${defaultLng.toFixed(6)}`;

  openModal("modal-map-picker");

  setTimeout(() => {
    initOrUpdateMapPicker(defaultLat, defaultLng, currentRadius);
  }, 250);
};

function initOrUpdateMapPicker(lat, lng, radius) {
  const mapContainer = document.getElementById("map-picker-container");
  if (!mapContainer || typeof L === "undefined") return;

  const modernPinHtml = `
    <div class="modern-leaflet-pin-wrapper">
      <div class="pin-pulse"></div>
      <div class="pin-head">
        <span class="pin-symbol">🕌</span>
      </div>
      <div class="pin-tip"></div>
    </div>
  `;

  const customModernIcon = L.divIcon({
    className: "custom-modern-map-icon",
    html: modernPinHtml,
    iconSize: [44, 52],
    iconAnchor: [22, 50],
    popupAnchor: [0, -45],
  });

  if (!window.mapPickerInstance) {
    window.mapPickerInstance = L.map("map-picker-container", {
      zoomControl: false,
    }).setView([lat, lng], 17);

    L.control.zoom({ position: "bottomright" }).addTo(window.mapPickerInstance);

    const modernVoyager = L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
      {
        maxZoom: 20,
        subdomains: "abcd",
        attribution: "© CartoDB © OpenStreetMap",
      },
    );

    const satelliteLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        attribution: "© Esri World Imagery",
      },
    );

    modernVoyager.addTo(window.mapPickerInstance);

    const baseMaps = {
      "🗺️ خريطة عصرية (Voyager)": modernVoyager,
      "🛰️ قمر صناعي (Satellite)": satelliteLayer,
    };
    L.control
      .layers(baseMaps, null, { position: "topright" })
      .addTo(window.mapPickerInstance);

    window.mapPickerMarker = L.marker([lat, lng], {
      draggable: true,
      icon: customModernIcon,
    }).addTo(window.mapPickerInstance);

    window.mapPickerMarker.bindPopup(`
      <div style="font-family: 'Tajawal', sans-serif; text-align: center; padding: 4px;">
        <strong style="color: #0b6b7d; font-size: 14px;">📍 موقع جامع الهدى / المَجْمَع</strong><br>
        <span style="font-size: 12px; color: #555;">اسحب المؤشر لضبط المركز بدقة</span>
      </div>
    `);

    window.mapPickerCircle = L.circle([lat, lng], {
      color: "#0b6b7d",
      fillColor: "#0b6b7d",
      fillOpacity: 0.18,
      weight: 2,
      dashArray: "6, 6",
      radius: radius,
    }).addTo(window.mapPickerInstance);

    window.mapPickerMarker.on("drag", function (e) {
      const pos = e.target.getLatLng();
      if (window.mapPickerCircle) window.mapPickerCircle.setLatLng(pos);
    });

    window.mapPickerMarker.on("dragend", function (e) {
      const pos = e.target.getLatLng();
      updateMapPickerElements(pos.lat, pos.lng);
    });

    window.mapPickerInstance.on("click", function (e) {
      updateMapPickerElements(e.latlng.lat, e.latlng.lng);
    });
  } else {
    window.mapPickerInstance.invalidateSize();
    window.mapPickerInstance.setView([lat, lng], 17);
    updateMapPickerElements(lat, lng);
  }
}

function updateMapPickerElements(lat, lng) {
  if (window.mapPickerMarker) window.mapPickerMarker.setLatLng([lat, lng]);
  if (window.mapPickerCircle) window.mapPickerCircle.setLatLng([lat, lng]);

  const coordsDisplay = document.getElementById("map-modal-coords-display");
  if (coordsDisplay)
    coordsDisplay.value = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

window.updateMapPickerRadius = function (newRadius) {
  const radVal = parseInt(newRadius, 10) || 50;
  if (window.mapPickerCircle) {
    window.mapPickerCircle.setRadius(radVal);
  }
};

window.searchMapLocationQuery = function () {
  const searchInput = document.getElementById("map-search-query-input");
  const query = searchInput?.value.trim();
  if (!query) {
    alert("يرجى كتابة اسم الحي، الشارع، أو المعلم للبحث.");
    return;
  }

  fetch(
    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&accept-language=ar`,
  )
    .then((res) => res.json())
    .then((data) => {
      if (data && data.length > 0) {
        const result = data[0];
        const newLat = parseFloat(result.lat);
        const newLng = parseFloat(result.lon);
        if (window.mapPickerInstance) {
          window.mapPickerInstance.setView([newLat, newLng], 17);
          updateMapPickerElements(newLat, newLng);
        }
      } else {
        alert("لم يتم العثور على نتائج مطابقة، يرجى تجربة اسم آخر.");
      }
    })
    .catch((err) => {
      console.warn("خطأ في البحث عن الموقع:", err);
      alert("تعذر الاتصال بخدمة البحث عن الأماكن.");
    });
};

window.confirmMapPickerLocation = function () {
  const coords = (
    document.getElementById("map-modal-coords-display")?.value || ""
  ).trim();
  const radius =
    document.getElementById("map-modal-radius-input")?.value || "50";

  const setLocInput = document.getElementById("set-org-location");
  const setRadInput = document.getElementById("set-org-radius");

  if (setLocInput && coords) setLocInput.value = coords;
  if (setRadInput && radius) setRadInput.value = radius;

  closeModal("modal-map-picker");
  alert(
    `✅ تم تحديد موقع ونطاق المسجد بنجاح:\nالإحداثيات: ${coords}\nنصف قطر التحضير: ${radius} متراً`,
  );
};

const APP_THEME_LABELS = {
  classic: "الهوية الحالية",
  islamic: "إسلامي راقٍ",
  modern: "عصري نظيف",
  heritage: "دافئ تراثي",
  night: "ليلي داكن",
  sky: "أزرق سماوي هادئ",
  olive: "أخضر زيتوني طبيعي",
  burgundy: "عنابي فاخر",
  huda: "الهدى الجديد",
};

window.renderThemePicker = function () {
  const selected = window.previewAppThemeValue || window.savedAppTheme || "classic";
  document
    .querySelectorAll('input[name="app-theme-choice"]')
    .forEach((r) => (r.checked = r.value === selected));

  const status = document.getElementById("app-theme-status");
  if (status) {
    const savedLabel = APP_THEME_LABELS[window.savedAppTheme] || APP_THEME_LABELS.classic;
    const mineNote =
      !window.previewAppThemeValue &&
      typeof window.getMyLookShownTheme === "function" &&
      window.getMyLookShownTheme()
        ? " · جهازك يعرض «مظهري» الخاص بك"
        : "";
    status.textContent = window.previewAppThemeValue
      ? `معاينة على جهازك فقط — المطبَّقة للجميع الآن: ${savedLabel}`
      : `المطبَّقة للجميع الآن: ${savedLabel}${mineNote}`;
  }
};

// معاينة محلية فقط (لا تُحفظ ولا تصل لغير هذا الجهاز) حتى يضغط المدير "حفظ"
window.previewAppTheme = function (theme) {
  window.previewAppThemeValue =
    theme === (window.savedAppTheme || "classic") ? null : theme;
  applyAppTheme(theme, false);
  renderThemePicker();
};

window.saveAppTheme = async function () {
  const user = window.currentUser;
  if (!user || user.role !== "admin") {
    alert("⚠️ تغيير هوية المنصة متاح لمدير المَجْمَع فقط.");
    return;
  }
  const chosen =
    document.querySelector('input[name="app-theme-choice"]:checked')?.value ||
    "classic";

  const ok = await saveToCloud("meta", "appTheme", {
    theme: chosen,
    updatedBy: user.name || "المدير",
  });
  if (ok === false) return;

  window.previewAppThemeValue = null;
  applyAppTheme(chosen);
  renderThemePicker();
  alert(`✅ تم حفظ الهوية (${APP_THEME_LABELS[chosen]}) وتطبيقها على جميع المستخدمين.`);
};

window.handleSaveOrgSettings = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const orgName = (document.getElementById("set-org-name")?.value || "").trim();
  const mosqueName = (
    document.getElementById("set-org-mosque")?.value || ""
  ).trim();
  const directorName = (
    document.getElementById("set-org-director")?.value || ""
  ).trim();
  const location = (
    document.getElementById("set-org-location")?.value || ""
  ).trim();
  const radius =
    parseInt(document.getElementById("set-org-radius")?.value || "50", 10) ||
    50;
  const fontSize =
    document.getElementById("set-header-font-size")?.value || "13px";
  const logoNew =
    (document.getElementById("set-org-logo-new")?.value || "").trim() ||
    "logo12.jpeg";
  const logoOld =
    (document.getElementById("set-org-logo-old")?.value || "").trim() ||
    "logo_transparent_1.png";

  const newSettings = {
    orgName: orgName || "مَجْمَع عبدالله بن مهدي القرآني",
    subTitle: mosqueName || "جامع الهدى",
    directorName: directorName || "صالح ال ناشع",
    location: location,
    radius: radius,
    headerFontSize: fontSize,
    logoNew: logoNew,
    logoOld: logoOld,
    logoLogin: "logo_transparent_2.png",
  };

  window.appStore.settings = { ...(window.appStore.settings || {}), ...newSettings };
  if (typeof saveToCloud === "function") {
    saveToCloud("settings", "main_settings", newSettings);
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  alert("✅ تم حفظ وتحديث إعدادات وهوية المَجْمَع ونطاق التحضير بنجاح!");
  if (typeof applyAppIdentity === "function") applyAppIdentity();
};

window.renderPendingRequestsTable = function () {
  const tbody = document.getElementById("pending-requests-table-body");
  if (!tbody) return;

  const pendingList = (window.appStore?.students || []).filter(
    (s) => s.status === "pending",
  );
  if (pendingList.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="8" class="text-center text-muted p-4">لا توجد طلبات تسجيل جديدة حالياً</td></tr>';
    updatePendingBadgeCount();
    return;
  }

  let html = "";
  pendingList.forEach((stu) => {
    html += `
      <tr>
        <td style="font-weight: 700;">${escapeHtml(stu.name)}</td>
        <td>${escapeHtml(stu.nationalId) || "—"}</td>
        <td>${escapeHtml(stu.hifzAmount) || "—"}</td>
        <td>${escapeHtml(stu.parentName) || "—"}</td>
        <td>${escapeHtml(stu.parentRelation) || "—"}</td>
        <td style="color: var(--primary-brown); font-weight: 700;">${escapeHtml(stu.parentPhone) || "—"}</td>
        <td>${escapeHtml(stu.residence) || "—"}</td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <button class="btn btn-success btn-sm" onclick="approveStudentRequest('${stu.id}')">قبول</button>
            <button class="btn btn-danger btn-sm" onclick="rejectStudentRequest('${stu.id}')">رفض</button>
          </div>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
  updatePendingBadgeCount();
};

window.updatePendingBadgeCount = function () {
  const count = (window.appStore?.students || []).filter(
    (s) => s.status === "pending",
  ).length;
  const badge = document.getElementById("pending-count-badge");
  if (badge) badge.textContent = count;
};

window.approveStudentRequest = function (studentId) {
  const stu = (window.appStore?.students || []).find((s) => s.id === studentId);
  if (!stu) return;

  stu.status = "active";
  if (!window.appStore.users) window.appStore.users = [];
  window.appStore.users.push({
    id: stu.id,
    name: stu.name,
    phone: stu.phone || stu.parentPhone,
    role: "student",
    username: stu.nationalId || stu.phone || stu.id,
    pass: "1111",
    status: "active",
    createdAt: Date.now(),
  });

  if (typeof saveToCloud === "function") {
    saveToCloud("students", stu.id, stu);
    saveToCloud("users", stu.id, {
      id: stu.id,
      name: stu.name,
      phone: stu.phone || stu.parentPhone,
      role: "student",
      username: stu.nationalId || stu.phone || stu.id,
      pass: "1111",
      status: "active",
    });
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  alert(
    `✅ تم قبول انضمام الطالب (${stu.name}) بنجاح! والرقم السري الخاص به هو (1111).`,
  );
  renderPendingRequestsTable();
};

window.rejectStudentRequest = function (studentId) {
  if (!confirm("هل أنت متأكد من رفض هذا الطلب؟")) return;

  window.appStore.students = (window.appStore.students || []).filter(
    (s) => s.id !== studentId,
  );
  if (typeof saveToCloud === "function")
    saveToCloud("students", studentId, null, true);
  if (typeof saveLocalStore === "function") saveLocalStore();

  renderPendingRequestsTable();
};

window.handleSelfRegistration = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const name = (document.getElementById("reg-stu-name")?.value || "").trim();
  const nationalId = (
    document.getElementById("reg-stu-id")?.value || ""
  ).trim();
  const age = document.getElementById("reg-stu-age")?.value || "";
  const hifzAmount = (
    document.getElementById("reg-hifz-amount")?.value || ""
  ).trim();
  const parentName = (
    document.getElementById("reg-parent-name")?.value || ""
  ).trim();
  const parentPhone = (
    document.getElementById("reg-parent-phone")?.value || ""
  ).trim();
  const residence = (
    document.getElementById("reg-residence")?.value || ""
  ).trim();

  // استمارة عامة بلا دخول: لا تُقبل رموز الصفحات ولا النصوص الطويلة جداً
  const regTexts = [name, nationalId, hifzAmount, parentName, parentPhone, residence];
  if (regTexts.some((v) => /[<>"'`]/.test(v))) {
    alert("⚠️ يرجى عدم استخدام الرموز < > \" ' ` في خانات الاستمارة.");
    return false;
  }
  if (regTexts.some((v) => v.length > 120)) {
    alert("⚠️ أحد الحقول أطول من المسموح، يرجى الاختصار.");
    return false;
  }

  let parentRelation = "أب";
  const relRadio = document.querySelector(
    'input[name="reg_parent_relation"]:checked',
  );
  if (relRadio) {
    parentRelation =
      relRadio.value === "أخرى"
        ? (
            document.getElementById("reg-relation-other-text")?.value || "أخرى"
          ).trim()
        : relRadio.value;
  }

  const newReq = {
    id: "s_req_" + Date.now(),
    name,
    nationalId,
    age,
    hifzAmount,
    parentName,
    parentPhone,
    parentRelation,
    residence,
    status: "pending",
    circleId: "",
    createdAt: Date.now(),
  };

  if (!window.appStore.students) window.appStore.students = [];
  window.appStore.students.push(newReq);

  if (typeof saveToCloud === "function")
    saveToCloud("students", newReq.id, newReq);
  if (typeof saveLocalStore === "function") saveLocalStore();

  closeModal("modal-self-register");
  e.target?.reset();
  alert("✅ تم إرسال طلب الالتحاق بنجاح! سيتم مراجعته من قبل إدارة المَجْمَع.");

  if (typeof window.sendAdminPushNotification === "function") {
    window.sendAdminPushNotification(
      "📥 طلب التحاق جديد",
      `تقدّم الطالب (${name}) بطلب التحاق جديد بالمَجْمَع.`,
    );
  }
};

window.renderNotificationsView = function () {
  const notifContainer = document.getElementById(
    "unified-notifications-container",
  );
  if (notifContainer) {
    const user = window.currentUser;
    const isTeacherViewer = user && user.role === "teacher";

    let allNotifs = window.appStore?.notifications || [];

    if (user && user.role === "student") {
      const stu =
        (window.appStore?.students || []).find((s) => s.id === user.id) || user;
      allNotifs = allNotifs.filter(
        (n) =>
          typeof isNotificationForStudent === "function" &&
          isNotificationForStudent(n, stu),
      );
    }

    if (isTeacherViewer) {
      const teacherObj = (window.appStore?.teachers || []).find(
        (t) =>
          t.userId === user.id ||
          t.id === user.teacherId ||
          t.id === user.id ||
          t.phone === user.phone,
      );
      const teacherId = teacherObj ? teacherObj.id : user.teacherId || user.id;
      const teacherName = teacherObj ? teacherObj.name : user.name;
      const teacherPhone = teacherObj ? teacherObj.phone : user.phone;

      allNotifs = allNotifs.filter((n) => {
        const isFromAdmin =
          n.senderRole === "admin" || n.sender === "إدارة المَجْمَع";
        if (!isFromAdmin) return false;

        const rec = String(n.recipient || "").trim();
        if (rec === "all" || rec === "teachers") return true;
        if (rec === "specific_teacher") {
          const tId = String(n.targetId || "").trim();
          if (!tId) return false;
          if (tId === String(teacherId) || tId === String(teacherPhone))
            return true;
          if (n.targetName && teacherName && n.targetName === teacherName)
            return true;
        }
        return false;
      });
    }

    if (allNotifs.length === 0) {
      notifContainer.innerHTML = `<div class="empty-state-card p-3"><p class="text-muted">لا توجد إشعارات جديدة حالياً</p></div>`;
    } else {
      notifContainer.innerHTML = allNotifs
        .map(
          (n) => `
          <div class="notification-item-card mb-2 p-3" style="background: #fafcfb; border: 1px solid var(--border-color); border-radius: 8px;">
            <h4 style="font-weight: 800; color: var(--primary-brown); margin-bottom: 4px;">${escapeHtml(n.title)}</h4>
            <p class="text-muted" style="font-size: 0.9rem; margin-bottom: 6px;">${escapeHtml(n.body)}</p>
            <div class="flex-between" style="font-size: 0.75rem; color: #888;">
              <span>من: ${escapeHtml(n.sender) || "الإدارة"}</span>
              <span>${escapeHtml(n.createdAt ? formatHijriDate(n.createdAt) : formatHijriInText(n.date || ""))}</span>
            </div>
          </div>
        `,
        )
        .join("");
    }
  }

  if (typeof renderTeacherNotesTable === "function") {
    renderTeacherNotesTable();
  }
};

window.openModalSendUnifiedMessage = function () {
  const recipientSelect = document.getElementById("msg-target-recipient");
  if (recipientSelect) {
    recipientSelect.value = "all";
    handleRecipientTypeChange(recipientSelect);
  }

  const isTeacherSender =
    window.currentUser && window.currentUser.role === "teacher";
  const teacherNote = document.getElementById("msg-teacher-target-note");
  if (teacherNote)
    teacherNote.style.display = isTeacherSender ? "block" : "none";

  const titleEl = document.getElementById("msg-title");
  const bodyEl = document.getElementById("msg-body");
  if (titleEl) titleEl.value = "";
  if (bodyEl) bodyEl.value = "";

  openModal("modal-send-unified-msg");
};

window.handleRecipientTypeChange = function (selectEl) {
  const type = selectEl.value;
  const specificGroup = document.getElementById("msg-specific-recipient-group");
  const specificLabel = document.getElementById("msg-specific-label");
  const specificSelect = document.getElementById("msg-specific-select");

  if (!specificGroup || !specificSelect) return;

  if (type === "specific_teacher") {
    specificGroup.classList.remove("style-hidden");
    specificGroup.style.display = "block";
    if (specificLabel) specificLabel.textContent = "اختر المعلم المستهدف:";

    let opts = '<option value="">— اختر المعلم —</option>';
    (window.appStore?.teachers || []).forEach((t) => {
      opts += `<option value="${t.id}" data-name="${t.name}">${t.name}</option>`;
    });
    specificSelect.innerHTML = opts;
  } else if (type === "specific_student") {
    specificGroup.classList.remove("style-hidden");
    specificGroup.style.display = "block";
    if (specificLabel) specificLabel.textContent = "اختر الطالب المستهدف:";

    let opts = '<option value="">— اختر الطالب —</option>';
    (window.appStore?.students || [])
      .filter((s) => s.status === "active")
      .forEach((s) => {
        opts += `<option value="${escapeHtml(s.id)}" data-name="${escapeHtml(s.name)}">${escapeHtml(s.name)} (${escapeHtml(getCircleName(s.circleId))})</option>`;
      });
    specificSelect.innerHTML = opts;
  } else {
    specificGroup.classList.add("style-hidden");
    specificGroup.style.display = "none";
    specificSelect.innerHTML = "";
  }
};

window.handleSendUnifiedMessage = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const currentUser = window.currentUser || {
    name: "إدارة المَجْمَع",
    role: "admin",
  };
  const isTeacherSender = currentUser.role === "teacher";

  let recipient =
    document.getElementById("msg-target-recipient")?.value || "all";
  const specificSelect = document.getElementById("msg-specific-select");
  let targetId = specificSelect?.value || "";
  const selectedOption = specificSelect?.options[specificSelect.selectedIndex];
  let targetName = selectedOption
    ? selectedOption.getAttribute("data-name") || ""
    : "";

  if (isTeacherSender) {
    recipient = "admin";
    targetId = "";
    targetName = "";
  }

  const title = (document.getElementById("msg-title")?.value || "").trim();
  const body = (document.getElementById("msg-body")?.value || "").trim();

  if (!title || !body) {
    alert("يرجى كتابة عنوان الرسالة ونص التنبيه.");
    return;
  }

  if (
    (recipient === "specific_student" || recipient === "specific_teacher") &&
    !targetId
  ) {
    alert("يرجى تحديد الشخص المستهدف بالإشعار.");
    return;
  }

  const senderName =
    currentUser.role === "admin"
      ? "إدارة المَجْمَع"
      : `المعلم / ${currentUser.name}`;

  const newNotif = {
    id: "notif_" + Date.now(),
    title: title,
    body: body,
    recipient: recipient,
    targetId: targetId,
    targetName: targetName,
    sender: senderName,
    senderRole: currentUser.role,
    date: new Date().toLocaleDateString("ar-SA"),
    createdAt: Date.now(),
  };

  if (!window.appStore.notifications) window.appStore.notifications = [];
  window.appStore.notifications.unshift(newNotif);

  if (typeof saveToCloud === "function") {
    saveToCloud("notifications", newNotif.id, newNotif);
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  closeModal("modal-send-unified-msg");
  e.target?.reset();
  alert(
    isTeacherSender
      ? "✅ تم إرسال ملاحظتك إلى إدارة المَجْمَع بنجاح!"
      : "✅ تم إرسال الإشعار بنجاح لجميع المستهدفين!",
  );
  if (typeof renderNotificationsView === "function") renderNotificationsView();

  if (
    isTeacherSender &&
    typeof window.sendAdminPushNotification === "function"
  ) {
    window.sendAdminPushNotification(
      `💬 رسالة من المعلم ${currentUser.name}`,
      `${title}: ${body}`,
    );
  }

  if (
    currentUser.role === "teacher" &&
    typeof window.logTeacherActivity === "function"
  ) {
    window.logTeacherActivity(
      "إرسال إشعار",
      `إشعار: ${title}`,
      currentUser.name,
      "—",
    );
  }
};

function getCircleName(circleId) {
  const c = (window.appStore?.circles || []).find((x) => x.id === circleId);
  return c ? c.name : "—";
}

// ==========================================================================
// القسم المالي: التقارير المالية (إيرادات/مصروفات) + مسير الرواتب
// ==========================================================================

function isFinanceAdminUser() {
  const user = window.currentUser;
  if (!user) return false;
  return (
    user.role === "admin" || user.role === "director" || Boolean(user.isAdmin)
  );
}

function isFinanceTeacherUser() {
  const user = window.currentUser;
  if (!user || user.role !== "teacher") return false;
  if (user.isFinance === true) return true;
  const teacherId = user.teacherId || user.id;
  if (window.appStore?.settings?.financialTeacherId === teacherId) return true;
  return (window.appStore?.teachers || []).some(
    (t) => (t.id === teacherId || t.userId === user.id) && t.isFinance === true,
  );
}

window.switchFinanceSubTab = function (tab) {
  const btnReports = document.getElementById("tab-btn-finance-reports");
  const btnPayroll = document.getElementById("tab-btn-finance-payroll");
  const boxReports = document.getElementById("box-finance-reports");
  const boxPayroll = document.getElementById("box-finance-payroll");

  if (tab === "payroll") {
    btnPayroll?.classList.add("active");
    btnReports?.classList.remove("active");
    if (boxPayroll) {
      boxPayroll.classList.remove("style-hidden");
      boxPayroll.style.display = "block";
    }
    if (boxReports) {
      boxReports.classList.add("style-hidden");
      boxReports.style.display = "none";
    }
    renderPayrollTable();
  } else {
    btnReports?.classList.add("active");
    btnPayroll?.classList.remove("active");
    if (boxReports) {
      boxReports.classList.remove("style-hidden");
      boxReports.style.display = "block";
    }
    if (boxPayroll) {
      boxPayroll.classList.add("style-hidden");
      boxPayroll.style.display = "none";
    }
    renderFinanceReports();
  }
};

window.renderFinanceReports = function () {
  const revBody = document.getElementById("finance-revenues-tbody");
  const expBody = document.getElementById("finance-expenses-tbody");
  if (!revBody || !expBody) return;

  const isAdmin = isFinanceAdminUser();
  const fmt = (n) =>
    (Math.round((n + Number.EPSILON) * 100) / 100).toLocaleString("ar-SA");

  const revenues = (window.appStore.financeRevenues || [])
    .slice()
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const expenses = (window.appStore.financeExpenses || [])
    .slice()
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const totalRevenue = revenues.reduce(
    (sum, r) => sum + (parseFloat(r.amount) || 0),
    0,
  );
  const totalExpense = expenses.reduce(
    (sum, e) => sum + (parseFloat(e.amount) || 0),
    0,
  );
  const netBalance = totalRevenue - totalExpense;

  const totalRevenueEl = document.getElementById("finance-total-revenue");
  const totalExpenseEl = document.getElementById("finance-total-expense");
  const netBalanceEl = document.getElementById("finance-net-balance");
  if (totalRevenueEl) totalRevenueEl.textContent = fmt(totalRevenue);
  if (totalExpenseEl) totalExpenseEl.textContent = fmt(totalExpense);
  if (netBalanceEl) netBalanceEl.textContent = fmt(netBalance);

  revBody.innerHTML =
    revenues.length === 0
      ? '<tr><td colspan="4" class="text-center text-muted p-3">لا توجد إيرادات مسجلة</td></tr>'
      : revenues
          .map(
            (r) => `
        <tr>
          <td>${escapeHtml(formatHijriDate(r.date)) || "—"}</td>
          <td>${escapeHtml(r.source) || "—"}</td>
          <td style="color:#2e7d32; font-weight:800;">${fmt(parseFloat(r.amount) || 0)}</td>
          <td class="nav-admin-only">${isAdmin ? `<button class="btn btn-danger btn-sm" onclick="deleteFinanceRevenue('${r.id}')">حذف</button>` : ""}</td>
        </tr>
      `,
          )
          .join("");

  expBody.innerHTML =
    expenses.length === 0
      ? '<tr><td colspan="5" class="text-center text-muted p-3">لا توجد مصروفات مسجلة</td></tr>'
      : expenses
          .map(
            (e) => `
        <tr>
          <td>${escapeHtml(formatHijriDate(e.date)) || "—"}</td>
          <td>${escapeHtml(e.category) || "—"}</td>
          <td>${escapeHtml(e.notes) || "—"}</td>
          <td style="color:#c62828; font-weight:800;">${fmt(parseFloat(e.amount) || 0)}</td>
          <td class="nav-admin-only">${isAdmin ? `<button class="btn btn-danger btn-sm" onclick="deleteFinanceExpense('${e.id}')">حذف</button>` : ""}</td>
        </tr>
      `,
          )
          .join("");
};

window.handleAddFinanceRevenue = function (e) {
  e.preventDefault();
  if (!isFinanceAdminUser()) {
    alert("⚠️ إضافة الإيرادات متاحة للمدير فقط.");
    return;
  }
  const form = e.target;
  const amount = parseFloat(form.elements["amount"].value);
  const date = form.elements["date"].value;
  const source = (form.elements["source"].value || "").trim();
  if (!amount || amount <= 0 || !date) {
    alert("⚠️ يرجى إدخال مبلغ وتاريخ صحيحين.");
    return;
  }

  const record = {
    id: "rev_" + Date.now(),
    amount,
    date,
    source,
    createdBy: window.currentUser.name,
    createdAt: Date.now(),
  };
  if (!window.appStore.financeRevenues) window.appStore.financeRevenues = [];
  window.appStore.financeRevenues.push(record);
  if (typeof saveToCloud === "function")
    saveToCloud("financeRevenues", record.id, record);
  if (typeof saveLocalStore === "function") saveLocalStore();
  form.reset();
  renderFinanceReports();
};

window.handleAddFinanceExpense = function (e) {
  e.preventDefault();
  if (!isFinanceAdminUser()) {
    alert("⚠️ إضافة المصروفات متاحة للمدير فقط.");
    return;
  }
  const form = e.target;
  const category = (form.elements["category"].value || "").trim();
  const amount = parseFloat(form.elements["amount"].value);
  const date = form.elements["date"].value;
  const notes = (form.elements["notes"].value || "").trim();
  if (!category || !amount || amount <= 0 || !date) {
    alert("⚠️ يرجى إدخال الصنف والمبلغ والتاريخ بشكل صحيح.");
    return;
  }

  const record = {
    id: "exp_" + Date.now(),
    category,
    amount,
    date,
    notes,
    createdBy: window.currentUser.name,
    createdAt: Date.now(),
  };
  if (!window.appStore.financeExpenses) window.appStore.financeExpenses = [];
  window.appStore.financeExpenses.push(record);
  if (typeof saveToCloud === "function")
    saveToCloud("financeExpenses", record.id, record);
  if (typeof saveLocalStore === "function") saveLocalStore();
  form.reset();
  renderFinanceReports();
};

window.deleteFinanceRevenue = function (id) {
  if (!isFinanceAdminUser()) return;
  if (!confirm("هل أنت متأكد من حذف هذا الإيراد؟")) return;
  window.appStore.financeRevenues = (
    window.appStore.financeRevenues || []
  ).filter((r) => r.id !== id);
  if (typeof saveToCloud === "function")
    saveToCloud("financeRevenues", id, null, true);
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderFinanceReports();
};

window.deleteFinanceExpense = function (id) {
  if (!isFinanceAdminUser()) return;
  if (!confirm("هل أنت متأكد من حذف هذا المصروف؟")) return;
  window.appStore.financeExpenses = (
    window.appStore.financeExpenses || []
  ).filter((e) => e.id !== id);
  if (typeof saveToCloud === "function")
    saveToCloud("financeExpenses", id, null, true);
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderFinanceReports();
};

window.exportFinanceRevenuesExcel = function () {
  const table = document.getElementById("finance-revenues-table");
  if (!table || typeof XLSX === "undefined") {
    alert("⚠️ لا توجد بيانات لتصديرها.");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "الإيرادات" });
  XLSX.writeFile(
    wb,
    `سجل_الإيرادات_${hijriFileStamp()}.xlsx`,
  );
};

window.exportFinanceExpensesExcel = function () {
  const table = document.getElementById("finance-expenses-table");
  if (!table || typeof XLSX === "undefined") {
    alert("⚠️ لا توجد بيانات لتصديرها.");
    return;
  }
  const wb = XLSX.utils.table_to_book(table, { sheet: "المصروفات" });
  XLSX.writeFile(
    wb,
    `سجل_المصروفات_${hijriFileStamp()}.xlsx`,
  );
};

// مسير الرواتب: يضم المدير (صالح ال ناشع) مع المعلمين
function getPayrollRecord(teacherId, month) {
  const id = `payroll_${teacherId}_${month}`;
  return (
    (window.appStore.payroll || []).find((p) => p.id === id) || {
      id,
      teacherId,
      month,
      baseSalary: 0,
      bonus: 0,
    }
  );
}

// علامة "يداوم 5 أيام" تُحفظ لكل شهر في سجل مسيره، وإن لم تُحدَّد لهذا الشهر تُؤخذ من آخر شهر
// سابق حُدِّدت فيه (فتبقى ظاهرة ومنقولة دائماً)، وإلا فالأصل 4 أيام. تغييرها في شهر لا يغيّر
// حسابات الأشهر السابقة. payrollList اختياري (مسير النساء يمرّر سجلاته المحمّلة من برنامج النساء)
function getPayrollFiveDays(teacherId, month, payrollList) {
  const recs = (payrollList || window.appStore.payroll || []).filter(
    (p) =>
      p &&
      p.teacherId === teacherId &&
      typeof p.fiveDays === "boolean" &&
      String(p.month || "") <= month,
  );
  if (recs.length === 0) return false;
  recs.sort((a, b) => String(b.month).localeCompare(String(a.month)));
  return recs[0].fiveDays;
}

// أيام الدوام: الأحد-الأربعاء لمن يداوم 4 أيام، والأحد-الخميس لمن يداوم 5. الجمعة والسبت
// أيام إضافية للجميع. والخميس لمن يداوم 4 أيام لا يُحسب له شيء (لا دوام ولا إضافي)
function payrollDayKind(dateStr, fiveDays) {
  const day = new Date(dateStr + "T00:00:00").getDay();
  if (day >= 0 && day <= 3) return "work";
  if (day === 4) return fiveDays ? "work" : "none";
  return "extra";
}

function payrollMonthDates(month) {
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const dates = [];
  for (let d = 1; d <= daysInMonth; d++) {
    dates.push(
      `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    );
  }
  return dates;
}

// ===== القواعد الجديدة للمسير: من شهر ديسمبر 2026 (شهر رفعها) فصاعداً =====
// الأشهر السابقة تبقى محسوبة بالطريقة القديمة كما هي فلا تتغير مبالغها. الجديد:
// - أيام الدوام عدد من 1 إلى 7 في الأسبوع بلا أيام محددة، ويُنقل من آخر شهر حُدِّد فيه (ومن
//   حُدِّد له قديماً 4 أو 5 أيام يبقى كما هو).
// - أول أيام يحضرها في كل أسبوع (الأحد إلى السبت) بقدر عدده = دوام مدفوع، وما زاد عليها (ومنه
//   الجمعة والسبت) يوم إضافي لا يُدفع إلا بعد اعتماد المدير له يوماً بيوم (extraApproved).
// - أيام دوام الشهر = العدد × أيام الشهر ÷ 7، فتختلف من شهر لآخر بحسب طوله.
// - الغياب = ما مضى من أيام دوام الشهر ناقص الحضور والاستئذان.
// - المكافأة الأساسية ثابتة: تُنقل من آخر شهر حُدِّدت فيه حتى تُعدَّل.
const PAYROLL_V2_FROM = "2026-12";
// اسم المديرة في مسير النساء (صفها بالمعرّف admin_main كتحضيرها في برنامج النساء)
const WOMEN_DIRECTOR_LABEL = "نورة عسيري (المديرة)";
function isPayrollV2Month(month) {
  return String(month || "") >= PAYROLL_V2_FROM;
}

function payrollHasNum(v) {
  return v !== undefined && v !== null && v !== "" && !isNaN(parseFloat(v));
}

function payrollYmd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// مكافأة "محددة" لشهرها: أُدخلت صراحة (ولو صفراً بعد التحديث)، أو قيمة قديمة غير الصفر
function payrollBaseIsSet(p) {
  return (
    !!p &&
    (p.baseSalarySet === true ||
      (payrollHasNum(p.baseSalary) && parseFloat(p.baseSalary) !== 0))
  );
}

function getPayrollBaseSalary(teacherId, month, rec, payrollList) {
  if (payrollBaseIsSet(rec))
    return { value: parseFloat(rec.baseSalary) || 0, carried: false };
  const recs = (payrollList || window.appStore.payroll || []).filter(
    (p) =>
      p &&
      p.teacherId === teacherId &&
      String(p.month || "") < month &&
      payrollBaseIsSet(p),
  );
  if (recs.length === 0) return { value: 0, carried: false };
  recs.sort((a, b) => String(b.month).localeCompare(String(a.month)));
  return { value: parseFloat(recs[0].baseSalary) || 0, carried: true };
}

function getPayrollWorkDays(teacherId, month, payrollList) {
  const recs = (payrollList || window.appStore.payroll || []).filter(
    (p) =>
      p &&
      p.teacherId === teacherId &&
      String(p.month || "") <= month &&
      (payrollHasNum(p.workDays) || typeof p.fiveDays === "boolean"),
  );
  if (recs.length === 0) return 4;
  recs.sort((a, b) => String(b.month).localeCompare(String(a.month)));
  const r = recs[0];
  if (payrollHasNum(r.workDays))
    return Math.min(7, Math.max(1, Math.round(parseFloat(r.workDays))));
  return r.fiveDays ? 5 : 4;
}

// اليوم المحدد لمن يداوم يوماً واحداً في الأسبوع (0 الأحد ... 6 السبت)، من سجل أيام الدوام نفسه
// (آخر شهر حُدِّدت فيه حتى هذا الشهر). إن لم يُحدَّد يوم يُحسب أول يوم يحضره في الأسبوع كالسابق
const PAYROLL_WEEKDAY_NAMES = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];
function getPayrollWorkDay(teacherId, month, payrollList) {
  const recs = (payrollList || window.appStore.payroll || []).filter(
    (p) =>
      p &&
      p.teacherId === teacherId &&
      String(p.month || "") <= month &&
      (payrollHasNum(p.workDays) || typeof p.fiveDays === "boolean"),
  );
  if (recs.length === 0) return null;
  recs.sort((a, b) => String(b.month).localeCompare(String(a.month)));
  const r = recs[0];
  if (!payrollHasNum(r.workDays) || Math.round(parseFloat(r.workDays)) !== 1)
    return null;
  if (!payrollHasNum(r.workDay)) return null;
  const d = Math.round(parseFloat(r.workDay));
  return d >= 0 && d <= 6 ? d : null;
}

function payrollWorkDaySelectHtml(selected, attrs) {
  let opts = `<option value="" ${selected === null || selected === undefined ? "selected" : ""}>أي يوم</option>`;
  PAYROLL_WEEKDAY_NAMES.forEach((n, i) => {
    opts += `<option value="${i}" ${i === selected ? "selected" : ""}>${n}</option>`;
  });
  return `<select class="form-control" title="اليوم الذي يداوم فيه" style="width:auto; min-width:92px; display:inline-block; font-weight:700; margin-inline-start:4px;" ${attrs}>${opts}</select>`;
}

function payrollDaysLabelOf(row) {
  if (!row.v2) return row.fiveDays ? "5 أيام" : "4 أيام";
  return (
    payrollWorkDaysLabel(row.workDaysPerWeek) +
    (row.workDay !== null && row.workDay !== undefined
      ? ` (${PAYROLL_WEEKDAY_NAMES[row.workDay]})`
      : "")
  );
}

function payrollWorkDaysLabel(n) {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومان";
  return `${n} أيام`;
}

function computePayrollRowV2(teacherId, month, rec, attendanceList, payrollList) {
  rec = rec || {};
  const perWeek = getPayrollWorkDays(teacherId, month, payrollList);
  const fixedDay =
    perWeek === 1 ? getPayrollWorkDay(teacherId, month, payrollList) : null;
  const dates = payrollMonthDates(month);
  const monthStart = dates[0];
  const monthEnd = dates[dates.length - 1];
  const todayStr = payrollYmd(new Date());
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  // يبدأ العدّ من أحد الأسبوع الذي فيه أول الشهر: أيام آخر الشهر السابق في ذلك الأسبوع تدخل في
  // عدّ الأسبوع فقط (تُدفع في شهرها)
  const weekStart = new Date(y, m - 1, 1 - first.getDay());
  const weekStartStr = payrollYmd(weekStart);

  const statusByDate = new Map();
  (attendanceList || window.appStore.teacherAttendance || []).forEach((a) => {
    if (
      a &&
      a.teacherId === teacherId &&
      a.date &&
      a.date >= weekStartStr &&
      a.date <= monthEnd
    )
      statusByDate.set(a.date, a.status);
  });

  const approvals =
    rec.extraApproved && typeof rec.extraApproved === "object"
      ? rec.extraApproved
      : {};
  let present = 0;
  let excused = 0;
  let weekCount = 0;
  const extraApprovedDates = [];
  const extraPendingDates = [];
  const extraRejectedDates = [];
  for (
    let d = new Date(weekStart);
    payrollYmd(d) <= monthEnd;
    d.setDate(d.getDate() + 1)
  ) {
    const ds = payrollYmd(d);
    if (d.getDay() === 0) weekCount = 0;
    const st = statusByDate.get(ds);
    if (st === "present" || st === "late") {
      weekCount++;
      if (ds < monthStart) continue;
      if (fixedDay !== null ? d.getDay() === fixedDay : weekCount <= perWeek)
        present++;
      else if (approvals[ds] === true) extraApprovedDates.push(ds);
      else if (approvals[ds] === false) extraRejectedDates.push(ds);
      else extraPendingDates.push(ds);
    } else if (st === "excused" && ds >= monthStart) {
      excused++;
    }
  }

  // من له يوم محدد: أيام دوام الشهر عدد ذلك اليوم فيه، وإلا نسبة أيامه من أيام الشهر
  const dowOf = (ds) => new Date(ds + "T00:00:00").getDay();
  const workdays =
    fixedDay !== null
      ? dates.filter((ds) => dowOf(ds) === fixedDay).length
      : Math.round((perWeek * dates.length) / 7);
  const elapsed = dates.filter((ds) => ds <= todayStr).length;
  const expectedToDate =
    fixedDay !== null
      ? dates.filter((ds) => ds <= todayStr && dowOf(ds) === fixedDay).length
      : elapsed >= dates.length
        ? workdays
        : Math.round((perWeek * elapsed) / 7);
  const absent = Math.max(0, expectedToDate - present - excused);

  const base = getPayrollBaseSalary(teacherId, month, rec, payrollList);
  const bonus = parseFloat(rec.bonus) || 0;
  const deduction = Math.max(0, parseFloat(rec.deduction) || 0);
  const dailyRate = workdays > 0 ? base.value / workdays : 0;
  const extra = extraApprovedDates.length;
  const total = dailyRate * (present + extra) + bonus - deduction;
  return {
    v2: true,
    workDaysPerWeek: perWeek,
    workDay: fixedDay,
    fiveDays: perWeek === 5,
    workdays,
    present,
    extra,
    extraApprovedDates,
    extraPendingDates,
    extraRejectedDates,
    excused,
    absent,
    baseSalary: base.value,
    baseCarried: base.carried,
    bonus,
    deduction,
    dailyRate,
    total,
  };
}

function computePayrollRow(teacherId, month, rec, attendanceList, payrollList) {
  return isPayrollV2Month(month)
    ? computePayrollRowV2(teacherId, month, rec, attendanceList, payrollList)
    : computePayrollRowV1(teacherId, month, rec, attendanceList, payrollList);
}

// (الطريقة القديمة، للأشهر قبل ديسمبر 2026 فقط)
// حساب مسير شخص في شهر: أيام الدوام في الشهر كله، والحضور (المتأخر حاضر) والاستئذان والغياب
// في أيام دوامه، والأيام الإضافية (الجمعة والسبت). الغياب يُحسب حتى اليوم فقط (الأيام القادمة
// ليست غياباً). الغياب والاستئذان لا يُدفع لهما. attendanceList وpayrollList اختياريان (مسير النساء
// يمرّر تحضير معلمات النساء ومسيرهن المحمّلين من برنامج النساء)، وإلا فبيانات هذا البرنامج
function computePayrollRowV1(teacherId, month, rec, attendanceList, payrollList) {
  const fiveDays = getPayrollFiveDays(teacherId, month, payrollList);
  const dates = payrollMonthDates(month);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const statusByDate = new Map();
  (attendanceList || window.appStore.teacherAttendance || []).forEach((a) => {
    if (a && a.teacherId === teacherId && a.date && a.date.startsWith(month))
      statusByDate.set(a.date, a.status);
  });

  let workdays = 0;
  let present = 0;
  let extra = 0;
  let excused = 0;
  let absent = 0;
  dates.forEach((date) => {
    const kind = payrollDayKind(date, fiveDays);
    const st = statusByDate.get(date);
    const attended = st === "present" || st === "late";
    if (kind === "work") {
      workdays++;
      if (attended) present++;
      else if (st === "excused") excused++;
      else if (date <= todayStr) absent++;
    } else if (kind === "extra" && attended) {
      extra++;
    }
  });

  const baseSalary = parseFloat(rec.baseSalary) || 0;
  const bonus = parseFloat(rec.bonus) || 0;
  // الخصم (بالريال، يدخله المدير أو المعلم المالي) يُطرح من الإجمالي، ولو صار الإجمالي سالباً
  // يظهر سالباً كما هو
  const deduction = Math.max(0, parseFloat(rec.deduction) || 0);
  const dailyRate = workdays > 0 ? baseSalary / workdays : 0;
  const total = dailyRate * (present + extra) + bonus - deduction;
  return {
    fiveDays,
    workdays,
    present,
    extra,
    excused,
    absent,
    baseSalary,
    bonus,
    deduction,
    dailyRate,
    total,
  };
}

window.renderPayrollTable = function () {
  const tbody = document.getElementById("payroll-tbody");
  const monthInput = document.getElementById("payroll-month-select");
  if (!tbody || !monthInput) return;

  if (!monthInput.value) {
    const now = new Date();
    monthInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }
  const month = monthInput.value;

  const isAdmin = isFinanceAdminUser();
  const isFinTeacher = isFinanceTeacherUser();

  const womenPayrollBtn = document.getElementById("btn-open-women-payroll");
  if (womenPayrollBtn)
    womenPayrollBtn.style.display = isAdmin || isFinTeacher ? "" : "none";

  const directorName =
    window.appStore?.settings?.directorName || "صالح ال ناشع";
  const directorObj = {
    id: "admin_main",
    name: `${directorName} (المدير)`,
    isDirector: true,
    status: "active",
  };

  const teachers = (window.appStore.teachers || []).filter(
    (t) => t.status !== "suspended",
  );

  const allStaff = [directorObj, ...teachers];

  const fmt = (n) =>
    (Math.round((n + Number.EPSILON) * 100) / 100).toLocaleString("ar-SA");

  tbody.innerHTML = allStaff
    .map((t) => {
      const rec = getPayrollRecord(t.id, month);
      const row = computePayrollRow(t.id, month, rec);

      const canEditBase = isAdmin;
      // المعلم المالي يعدّل الزيادة والخصم لكل الصفوف بما فيها صفه (بقرار الإدارة)
      const canEditBonus = isAdmin || isFinTeacher;
      const daysLabel = payrollDaysLabelOf(row);

      return `
      <tr style="${t.isDirector ? "background: #fdfbf7;" : ""}">
        <td style="font-weight:800; text-align:right; color:${t.isDirector ? "var(--primary-brown)" : "inherit"};">
          ${escapeHtml(t.name)}
        </td>
        <td style="white-space:nowrap;">${t.isDirector ? "مدير" : escapeHtml(getTeacherJobRole(t))}</td>
        <td style="text-align:center; white-space:nowrap;">${
          !isAdmin
            ? daysLabel
            : row.v2
              ? payrollWorkDaysSelectHtml(
                  row.workDaysPerWeek,
                  `onchange="savePayrollField('${t.id}', '${month}', 'workDays', this.value)"`,
                ) +
                (row.workDaysPerWeek === 1
                  ? payrollWorkDaySelectHtml(
                      row.workDay,
                      `onchange="savePayrollField('${t.id}', '${month}', 'workDay', this.value)"`,
                    )
                  : "")
              : `<label style="display:inline-flex; align-items:center; gap:4px; cursor:pointer; font-weight:700;"><input type="checkbox" style="width:18px; height:18px; cursor:pointer;" ${row.fiveDays ? "checked" : ""} onchange="savePayrollField('${t.id}', '${month}', 'fiveDays', this.checked)"><span>${daysLabel}</span></label>`
        }</td>
        <td>${
          canEditBase
            ? `<input type="number" step="0.01" min="0" class="form-control" style="width:110px; display:inline-block;" value="${row.baseSalary}" ${row.baseCarried ? 'title="منقولة تلقائياً من الشهر السابق"' : ""} onchange="savePayrollField('${t.id}', '${month}', 'baseSalary', this.value)">`
            : fmt(row.baseSalary)
        }</td>
        <td style="font-weight:700;">${row.workdays}</td>
        <td>${fmt(row.dailyRate)}</td>
        <td style="color:#2e7d32; font-weight:700;">${row.present}</td>
        <td style="color:#6a1b9a; font-weight:700; white-space:nowrap;">${payrollExtraCellHtml(
          row,
          isAdmin,
          `openPayrollExtraDays('men', '${t.id}', '${month}')`,
        )}</td>
        <td style="color:#c62828; font-weight:700;">${row.absent}</td>
        <td style="color:#1565c0; font-weight:700;">${row.excused}</td>
        <td>${
          canEditBonus
            ? `<input type="number" step="0.01" class="form-control" style="width:100px; display:inline-block;" value="${row.bonus}" onchange="savePayrollField('${t.id}', '${month}', 'bonus', this.value)">`
            : fmt(row.bonus)
        }</td>
        <td style="color:#c62828; font-weight:700;">${
          canEditBonus
            ? `<input type="number" step="0.01" min="0" class="form-control" style="width:100px; display:inline-block;" value="${row.deduction}" onchange="savePayrollField('${t.id}', '${month}', 'deduction', this.value)">`
            : fmt(row.deduction)
        }</td>
        <td style="font-weight:900; color:${row.total < 0 ? "#c62828" : "var(--primary-brown)"};">${fmt(row.total)}</td>
      </tr>
    `;
    })
    .join("");
};

window.savePayrollField = function (teacherId, month, field, value) {
  const isAdmin = isFinanceAdminUser();
  const isFinTeacher = isFinanceTeacherUser();
  if (
    !["fiveDays", "workDays", "workDay", "baseSalary", "bonus", "deduction"].includes(
      field,
    )
  )
    return;

  if (
    (field === "fiveDays" || field === "workDays" || field === "workDay") &&
    !isAdmin
  ) {
    alert("⚠️ تحديد أيام الدوام متاح للمدير فقط.");
    renderPayrollTable();
    return;
  }
  if (field === "baseSalary" && !isAdmin) {
    alert("⚠️ تعديل المكافأة الأساسية متاح للمدير فقط.");
    renderPayrollTable();
    return;
  }
  if (
    (field === "bonus" || field === "deduction") &&
    !(isAdmin || isFinTeacher)
  ) {
    alert("⚠️ غير مصرح لك بهذا التعديل.");
    renderPayrollTable();
    return;
  }

  const id = `payroll_${teacherId}_${month}`;
  let rec = (window.appStore.payroll || []).find((p) => p.id === id);
  if (!rec) {
    rec = { id, teacherId, month, bonus: 0 };
    if (!window.appStore.payroll) window.appStore.payroll = [];
    window.appStore.payroll.push(rec);
  }
  rec[field] =
    field === "fiveDays"
      ? value === true || value === "true"
      : field === "workDays"
        ? Math.min(7, Math.max(1, parseInt(value, 10) || 4))
        : field === "workDay"
          ? value === "" || value === null || value === undefined
            ? null
            : Math.min(6, Math.max(0, parseInt(value, 10) || 0))
          : field === "deduction" || field === "baseSalary"
            ? Math.max(0, parseFloat(value) || 0)
            : parseFloat(value) || 0;
  rec.updatedBy = window.currentUser?.name || "";
  rec.updatedAt = Date.now();

  const patch = {
    id,
    teacherId,
    month,
    [field]: rec[field],
    updatedBy: rec.updatedBy,
  };
  // المكافأة المُدخلة صراحة (ولو صفراً) تثبت لشهرها وتُنقل لما بعده
  if (field === "baseSalary") {
    rec.baseSalarySet = true;
    patch.baseSalarySet = true;
  }
  // اليوم المحدد يُحفظ مع "يوم واحد" في سجل الشهر نفسه، فيُنقل معه للأشهر التالية
  if (field === "workDay") {
    rec.workDays = 1;
    patch.workDays = 1;
  }
  if (typeof saveToCloud === "function") saveToCloud("payroll", id, patch);
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderPayrollTable();
};

// ===== خانات المسير المشتركة: قائمة أيام الدوام، وخانة الأيام الإضافية، ونافذة اعتمادها =====
function payrollWorkDaysSelectHtml(selected, attrs) {
  let opts = "";
  for (let n = 1; n <= 7; n++)
    opts += `<option value="${n}" ${n === selected ? "selected" : ""}>${payrollWorkDaysLabel(n)}</option>`;
  return `<select class="form-control" style="width:auto; min-width:105px; display:inline-block; font-weight:700;" ${attrs}>${opts}</select>`;
}

function payrollExtraCellHtml(row, canApprove, openCall) {
  if (!row.v2) return `${row.extra}`;
  const pending = row.extraPendingDates.length;
  const any =
    pending + row.extraApprovedDates.length + row.extraRejectedDates.length;
  let html = `<span>${row.extra}</span>`;
  if (any > 0 && canApprove)
    html += ` <button type="button" class="btn btn-sm ${pending ? "btn-primary" : "btn-outline-brown"} no-print payroll-extra-btn" style="padding:2px 8px; font-size:0.78rem; margin-inline-start:4px;" onclick="${openCall}">${pending ? `${pending} للاعتماد` : "عرض"}</button>`;
  else if (pending > 0)
    html += ` <small class="text-muted no-print payroll-extra-btn">(${pending} بانتظار الاعتماد)</small>`;
  return html;
}

function ensurePayrollExtraModal() {
  let modal = document.getElementById("modal-payroll-extra");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "modal-payroll-extra";
  modal.className = "modal-overlay";
  modal.innerHTML = `
    <div class="modal-card" style="max-width: 560px">
      <div class="modal-header flex-between">
        <h3 id="payroll-extra-title" style="margin: 0">الأيام الإضافية</h3>
        <button class="modal-close" onclick="closeModal('modal-payroll-extra')" title="إغلاق">&times;</button>
      </div>
      <div class="modal-body">
        <p class="text-muted" style="font-size:0.88rem; margin:0 0 0.6rem">أيام حضرها زيادة على أيام دوامه في الأسبوع. لا يُدفع اليوم الإضافي إلا بعد اعتماده.</p>
        <div id="payroll-extra-body"></div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline-brown" onclick="closeModal('modal-payroll-extra')">إغلاق</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  return modal;
}

// ctx: "men" مسير هذا البرنامج، "women" مسير النساء المحمّل من برنامج النساء
function payrollExtraContext(ctx, teacherId, month) {
  if (ctx === "women") {
    const data = womenPayrollCache[month];
    if (!data) return null;
    const rec =
      data.payroll.find((p) => p.id === `payroll_${teacherId}_${month}`) || {};
    const t = data.teachers.find((x) => x.id === teacherId);
    const name =
      teacherId === "admin_main"
        ? WOMEN_DIRECTOR_LABEL
        : (t && t.name) || "";
    return {
      name,
      row: computePayrollRow(teacherId, month, rec, data.attendance, data.payroll),
    };
  }
  const rec = getPayrollRecord(teacherId, month);
  const t = (window.appStore.teachers || []).find((x) => x.id === teacherId);
  const directorName =
    window.appStore?.settings?.directorName || "صالح ال ناشع";
  const name =
    teacherId === "admin_main" ? `${directorName} (المدير)` : (t && t.name) || "";
  return { name, row: computePayrollRow(teacherId, month, rec) };
}

window.openPayrollExtraDays = function (ctx, teacherId, month) {
  if (!isFinanceAdminUser()) {
    alert("⚠️ اعتماد الأيام الإضافية متاح للمدير فقط.");
    return;
  }
  const info = payrollExtraContext(ctx, teacherId, month);
  if (!info || !info.row.v2) return;
  ensurePayrollExtraModal();
  const titleEl = document.getElementById("payroll-extra-title");
  if (titleEl) titleEl.textContent = `الأيام الإضافية: ${info.name}`;
  const row = info.row;
  const items = [
    ...row.extraPendingDates.map((d) => ({ d, s: "pending" })),
    ...row.extraApprovedDates.map((d) => ({ d, s: "approved" })),
    ...row.extraRejectedDates.map((d) => ({ d, s: "rejected" })),
  ].sort((a, b) => a.d.localeCompare(b.d));
  const label = (ds) => {
    try {
      return new Date(ds + "T00:00:00").toLocaleDateString("ar-SA", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    } catch (e) {
      return ds;
    }
  };
  const chip = {
    pending: '<span style="color:#b26a00; font-weight:800;">بانتظار الاعتماد</span>',
    approved: '<span style="color:#2e7d32; font-weight:800;">معتمد (يُدفع)</span>',
    rejected: '<span style="color:#c62828; font-weight:800;">مرفوض (لا يُدفع)</span>',
  };
  const call = (d, ok) =>
    `setPayrollExtraApproval('${ctx}', '${teacherId}', '${month}', '${d}', ${ok})`;
  const body = document.getElementById("payroll-extra-body");
  if (body)
    body.innerHTML = items.length
      ? items
          .map(
            (it) => `
        <div class="flex-between" style="gap:0.5rem; flex-wrap:wrap; padding:0.5rem 0; border-bottom:1px solid var(--border-color, #eee);">
          <div><div style="font-weight:800;">${label(it.d)}</div><div style="font-size:0.85rem;">${chip[it.s]}</div></div>
          <div class="flex-align-gap">
            ${it.s !== "approved" ? `<button type="button" class="btn btn-sm btn-primary" onclick="${call(it.d, true)}">اعتماد</button>` : ""}
            ${it.s !== "rejected" ? `<button type="button" class="btn btn-sm btn-outline-brown" onclick="${call(it.d, false)}">رفض</button>` : ""}
          </div>
        </div>`,
          )
          .join("")
      : '<p class="text-muted text-center p-3">لا توجد أيام إضافية في هذا الشهر.</p>';
  openModal("modal-payroll-extra");
};

window.setPayrollExtraApproval = async function (
  ctx,
  teacherId,
  month,
  date,
  approve,
) {
  if (!isFinanceAdminUser()) {
    alert("⚠️ اعتماد الأيام الإضافية متاح للمدير فقط.");
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !String(date).startsWith(month))
    return;
  const id = `payroll_${teacherId}_${month}`;
  const updatedBy = window.currentUser?.name || "";
  if (ctx === "women") {
    if (typeof saveWomenPayrollPatch === "function")
      await saveWomenPayrollPatch(teacherId, month, {
        extraApproved: { [date]: approve === true },
      });
  } else {
    let rec = (window.appStore.payroll || []).find((p) => p.id === id);
    if (!rec) {
      rec = { id, teacherId, month, bonus: 0 };
      if (!window.appStore.payroll) window.appStore.payroll = [];
      window.appStore.payroll.push(rec);
    }
    rec.extraApproved = {
      ...(rec.extraApproved && typeof rec.extraApproved === "object"
        ? rec.extraApproved
        : {}),
      [date]: approve === true,
    };
    rec.updatedBy = updatedBy;
    rec.updatedAt = Date.now();
    if (typeof saveToCloud === "function")
      saveToCloud("payroll", id, {
        id,
        teacherId,
        month,
        extraApproved: { ...rec.extraApproved },
        updatedBy,
      });
    if (typeof saveLocalStore === "function") saveLocalStore();
    renderPayrollTable();
  }
  openPayrollExtraDays(ctx, teacherId, month);
};

// الخانات القابلة للتعديل (المكافأة الأساسية، الزيادة، الخصم) لا يقرأ Excel ما بداخلها، فتُستبدل
// في نسخة مؤقتة من الجدول بقيمها نصاً حتى تظهر في الملف كبقية الأعمدة
function tableCopyWithInputValues(table) {
  const copy = table.cloneNode(true);
  const liveInputs = table.querySelectorAll("input");
  copy.querySelectorAll("input").forEach((inp, i) => {
    const live = liveInputs[i];
    if (inp.type === "checkbox") inp.remove();
    else inp.replaceWith(document.createTextNode(live ? live.value : inp.value));
  });
  // قائمة أيام الدوام تُكتب نصاً، وأزرار اعتماد الأيام الإضافية لا تدخل الملف
  const liveSelects = table.querySelectorAll("select");
  copy.querySelectorAll("select").forEach((sel, i) => {
    const live = liveSelects[i] || sel;
    const opt = live.options[live.selectedIndex];
    sel.replaceWith(document.createTextNode(opt ? opt.text : ""));
  });
  copy
    .querySelectorAll(".payroll-extra-btn, button")
    .forEach((b) => b.remove());
  return copy;
}

window.exportPayrollExcel = function () {
  const table = document.getElementById("payroll-table");
  if (!table || typeof XLSX === "undefined") {
    alert("⚠️ لا توجد بيانات لتصديرها.");
    return;
  }
  const wb = XLSX.utils.table_to_book(tableCopyWithInputValues(table), {
    sheet: "مسير الرواتب",
  });
  XLSX.writeFile(
    wb,
    `مسير_الرواتب_${hijriFileStamp()}.xlsx`,
  );
};

// ==========================================================================
// مسير النساء (للمدير والمعلم المالي في برنامج الرجال، وهما وحدهما يعدّلانه): يُقرأ مباشرة من قاعدة
// بيانات برنامج النساء ويُحسب بطريقة مسير الرجال نفسها (computePayrollRow: 4 أو 5 أيام، والأيام
// الإضافية، والخصم)، وبرنامج النساء يعرضه بالطريقة نفسها. الصلاحيات كمسير الرجال: أيام الدوام
// والمكافأة الأساسية للمدير فقط، والزيادة والخصم للمدير والمعلم المالي. كل تعديل حقل واحد في
// مستند payroll_<المعلمة>_<الشهر> فقط، دمجاً لا استبدالاً. لا يُحفظ منه شيء على هذا الجهاز (لا نسخة
// محلية ولا ذاكرة Firebase دائمة). القراءات: المعلمات + تحضيرهن في الشهر + مسير الشهر + سجلات
// "أيام الدوام" المحددة سابقاً، مرة واحدة لكل شهر ما دامت الصفحة مفتوحة (زر "تحديث" يعيدها)
// ==========================================================================
const WOMEN_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAUh5QOXtpscHiOlTjhEKL4kbAS6lhwM_U",
  authDomain: "halaqa3-bbd54.firebaseapp.com",
  projectId: "halaqa3-bbd54",
  storageBucket: "halaqa3-bbd54.firebasestorage.app",
  messagingSenderId: "708368223146",
  appId: "1:708368223146:web:2b8087ef09a16b381239d3",
};
const WOMEN_PAYROLL_APP_NAME = "women_payroll";
let womenPayrollDb = null;
let womenPayrollCache = {};
let womenPayrollLoadSeq = 0;

function canSeeWomenPayroll() {
  return isFinanceAdminUser() || isFinanceTeacherUser();
}

function getWomenPayrollDb() {
  if (womenPayrollDb) return womenPayrollDb;
  if (typeof firebase === "undefined" || !firebase.initializeApp) return null;
  let app = null;
  try {
    app = firebase.app(WOMEN_PAYROLL_APP_NAME);
  } catch (e) {
    app = null;
  }
  if (!app)
    app = firebase.initializeApp(WOMEN_FIREBASE_CONFIG, WOMEN_PAYROLL_APP_NAME);
  womenPayrollDb = app.firestore();
  return womenPayrollDb;
}

window.openWomenPayroll = function () {
  if (!canSeeWomenPayroll()) {
    alert("⚠️ مسير النساء متاح للمدير والمعلم المالي فقط.");
    return;
  }
  const monthInput = document.getElementById("women-payroll-month");
  if (monthInput && !monthInput.value) {
    const now = new Date();
    monthInput.value =
      document.getElementById("payroll-month-select")?.value ||
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }
  openModal("modal-women-payroll");
  loadWomenPayroll(false);
};

window.loadWomenPayroll = async function (forceRefresh = false) {
  if (!canSeeWomenPayroll()) return;
  const tbody = document.getElementById("women-payroll-tbody");
  const statusEl = document.getElementById("women-payroll-status");
  const monthInput = document.getElementById("women-payroll-month");
  if (!tbody || !monthInput) return;
  const month = monthInput.value;
  if (!/^\d{4}-\d{2}$/.test(month)) return;
  const seq = ++womenPayrollLoadSeq;
  const setStatus = (t) => {
    if (statusEl) statusEl.textContent = t;
  };

  let data = forceRefresh ? null : womenPayrollCache[month];
  if (!data) {
    tbody.innerHTML =
      '<tr><td colspan="13" class="text-center text-muted p-3">⏳ جاري تحميل مسير النساء...</td></tr>';
    setStatus("");
    try {
      const db = getWomenPayrollDb();
      if (!db) throw new Error("no-firebase");
      const [y, m] = month.split("-").map(Number);
      const nextMonth =
        m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
      // من الخادم مباشرة: لا تُعتمد أي نسخة مخزنة ناقصة
      const fromServer = { source: "server" };
      // أيام الدوام والمكافأة الأساسية تُنقلان من آخر شهر حُدِّدتا فيه، فتُجلب سجلات المسير حتى
      // هذا الشهر. والتحضير من أحد الأسبوع الذي فيه أول الشهر (لعدّ أيام الأسبوع الأول)
      const [yy, mm] = month.split("-").map(Number);
      const firstDay = new Date(yy, mm - 1, 1);
      const attFrom = payrollYmd(new Date(yy, mm - 1, 1 - firstDay.getDay()));
      const [teachersSnap, attSnap, payrollSnap] = await Promise.all([
        db.collection("teachers").get(fromServer),
        db
          .collection("teacherAttendance")
          .where("date", ">=", attFrom)
          .where("date", "<", nextMonth)
          .get(fromServer),
        db.collection("payroll").where("month", "<=", month).get(fromServer),
      ]);
      const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
      data = {
        teachers: docs(teachersSnap),
        attendance: docs(attSnap),
        payroll: docs(payrollSnap),
        loadedAt: Date.now(),
      };
      womenPayrollCache[month] = data;
    } catch (e) {
      console.warn("تعذر تحميل مسير النساء:", e);
      if (seq !== womenPayrollLoadSeq) return;
      tbody.innerHTML =
        '<tr><td colspan="13" class="text-center p-3" style="color:#c62828; font-weight:700;">⚠️ تعذر تحميل مسير النساء. تأكد من الاتصال بالإنترنت ثم اضغط "تحديث".</td></tr>';
      return;
    }
  }
  if (seq !== womenPayrollLoadSeq) return;
  renderWomenPayrollRows(month, data);
};

function renderWomenPayrollRows(month, data) {
  const tbody = document.getElementById("women-payroll-tbody");
  const statusEl = document.getElementById("women-payroll-status");
  if (!tbody || !data) return;
  // كصلاحيات مسير الرجال: أيام الدوام والمكافأة الأساسية للمدير فقط، والزيادة والخصم للمدير والمعلم المالي
  const isAdmin = isFinanceAdminUser();
  const canEditBonus = canSeeWomenPayroll();
  const fmt = (n) =>
    (Math.round((n + Number.EPSILON) * 100) / 100).toLocaleString("ar-SA");
  const payrollById = new Map(data.payroll.map((p) => [p.id, p]));
  // صف المديرة أولاً (تحضيرها في برنامج النساء بالمعرّف admin_main) ثم المعلمات
  const teachers = [
    { id: "admin_main", name: WOMEN_DIRECTOR_LABEL, isDirector: true },
    ...data.teachers.filter((t) => t.status !== "suspended"),
  ];

  tbody.innerHTML = teachers.length
    ? teachers
        .map((t) => {
          const rec = payrollById.get(`payroll_${t.id}_${month}`) || {};
          const row = computePayrollRow(
            t.id,
            month,
            rec,
            data.attendance,
            data.payroll,
          );
          const tid = escapeHtml(String(t.id));
          const daysLabel = payrollDaysLabelOf(row);
          return `
      <tr style="${t.isDirector ? "background: #fdfbf7;" : ""}">
        <td style="font-weight:${t.isDirector ? 800 : 700}; text-align:right; color:${t.isDirector ? "var(--primary-brown)" : "inherit"};">${escapeHtml(t.name || "")}</td>
        <td style="white-space:nowrap;">${t.isDirector ? "مديرة" : escapeHtml(String(t.jobRole || "").trim() || "معلمة")}</td>
        <td style="text-align:center; white-space:nowrap;">${
          !isAdmin
            ? daysLabel
            : row.v2
              ? payrollWorkDaysSelectHtml(
                  row.workDaysPerWeek,
                  `data-tid="${tid}" data-field="workDays" onchange="saveWomenPayrollField(this)"`,
                ) +
                (row.workDaysPerWeek === 1
                  ? payrollWorkDaySelectHtml(
                      row.workDay,
                      `data-tid="${tid}" data-field="workDay" onchange="saveWomenPayrollField(this)"`,
                    )
                  : "")
              : `<label style="display:inline-flex; align-items:center; gap:4px; cursor:pointer; font-weight:700;"><input type="checkbox" style="width:18px; height:18px; cursor:pointer;" ${row.fiveDays ? "checked" : ""} data-tid="${tid}" data-field="fiveDays" onchange="saveWomenPayrollField(this)"><span>${daysLabel}</span></label>`
        }</td>
        <td>${
          isAdmin
            ? `<input type="number" step="0.01" min="0" class="form-control" style="width:110px; display:inline-block;" value="${row.baseSalary}" ${row.baseCarried ? 'title="منقولة تلقائياً من الشهر السابق"' : ""} data-tid="${tid}" data-field="baseSalary" onchange="saveWomenPayrollField(this)">`
            : fmt(row.baseSalary)
        }</td>
        <td style="font-weight:700;">${row.workdays}</td>
        <td>${fmt(row.dailyRate)}</td>
        <td style="color:#2e7d32; font-weight:700;">${row.present}</td>
        <td style="color:#6a1b9a; font-weight:700; white-space:nowrap;">${payrollExtraCellHtml(
          row,
          isAdmin,
          `openPayrollExtraDays('women', '${tid}', '${month}')`,
        )}</td>
        <td style="color:#c62828; font-weight:700;">${row.absent}</td>
        <td style="color:#1565c0; font-weight:700;">${row.excused}</td>
        <td>${
          canEditBonus
            ? `<input type="number" step="0.01" class="form-control" style="width:100px; display:inline-block;" value="${row.bonus}" data-tid="${tid}" data-field="bonus" onchange="saveWomenPayrollField(this)">`
            : fmt(row.bonus)
        }</td>
        <td style="color:#c62828; font-weight:700;">${
          canEditBonus
            ? `<input type="number" step="0.01" min="0" class="form-control" style="width:100px; display:inline-block;" value="${row.deduction}" data-tid="${tid}" data-field="deduction" onchange="saveWomenPayrollField(this)">`
            : fmt(row.deduction)
        }</td>
        <td style="font-weight:900; color:${row.total < 0 ? "#c62828" : "var(--primary-brown)"};">${fmt(row.total)}</td>
      </tr>`;
        })
        .join("")
    : '<tr><td colspan="13" class="text-center text-muted p-3">لا توجد معلمات في برنامج النساء.</td></tr>';

  const at = new Date(data.loadedAt);
  if (statusEl)
    statusEl.textContent = `التعديل هنا يُحفظ مباشرة في برنامج النساء (والمديرة هناك تعدّل المسير أيضاً). آخر تحميل: ${at.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}`;
}

// حفظ حقل واحد من مسير معلمة (أيام الدوام، المكافأة الأساسية، الزيادة، الخصم) في قاعدة بيانات
// برنامج النساء مباشرة (للمدير والمعلم المالي في برنامج الرجال فقط، بصلاحيات مسير الرجال نفسها).
// يُرسل الحقل المعدَّل وحده دمجاً، فلا يمس بقية حقول المستند
window.saveWomenPayrollField = async function (el) {
  if (!el || !canSeeWomenPayroll()) return;
  const teacherId = el.dataset ? el.dataset.tid : "";
  const field = el.dataset ? el.dataset.field : "";
  const month = document.getElementById("women-payroll-month")?.value || "";
  if (
    !teacherId ||
    ![
      "fiveDays",
      "workDays",
      "workDay",
      "baseSalary",
      "bonus",
      "deduction",
    ].includes(field) ||
    !/^\d{4}-\d{2}$/.test(month)
  )
    return;
  const data = womenPayrollCache[month];
  const rerender = () => renderWomenPayrollRows(month, data);
  if (
    (field === "fiveDays" ||
      field === "workDays" ||
      field === "workDay" ||
      field === "baseSalary") &&
    !isFinanceAdminUser()
  ) {
    alert(
      field === "baseSalary"
        ? "⚠️ تعديل المكافأة الأساسية متاح للمدير فقط."
        : "⚠️ تحديد أيام الدوام متاح للمدير فقط.",
    );
    rerender();
    return;
  }
  const num = parseFloat(el.value);
  const value =
    field === "fiveDays"
      ? el.checked === true
      : field === "workDays"
        ? Math.min(7, Math.max(1, parseInt(el.value, 10) || 4))
        : field === "workDay"
          ? el.value === ""
            ? null
            : Math.min(6, Math.max(0, parseInt(el.value, 10) || 0))
          : field === "baseSalary" || field === "deduction"
            ? Math.max(0, num || 0)
            : num || 0;
  const fields = { [field]: value };
  // اليوم المحدد يُحفظ مع "يوم واحد" في سجل الشهر نفسه، فيُنقل معه للأشهر التالية
  if (field === "workDay") fields.workDays = 1;
  // المكافأة المُدخلة صراحة (ولو صفراً) تثبت لشهرها وتُنقل لما بعده
  if (field === "baseSalary") fields.baseSalarySet = true;
  el.disabled = true;
  await saveWomenPayrollPatch(teacherId, month, fields);
};

// كتابة حقول من مسير معلمة (أو المديرة) في قاعدة بيانات برنامج النساء مباشرة دمجاً، فلا تمس
// بقية حقول المستند (واعتماد يوم إضافي يُضاف لقائمة الاعتمادات ولا يمسح غيره)
window.saveWomenPayrollPatch = async function (teacherId, month, fields) {
  if (!canSeeWomenPayroll()) return false;
  const data = womenPayrollCache[month];
  const rerender = () => renderWomenPayrollRows(month, data);
  if (!navigator.onLine) {
    alert("⚠️ لا يوجد اتصال بالإنترنت، لم يُحفظ التعديل.");
    rerender();
    return false;
  }
  const id = `payroll_${teacherId}_${month}`;
  const patch = {
    id,
    teacherId,
    month,
    ...fields,
    updatedBy: `${window.currentUser?.name || ""} (برنامج الرجال)`,
    updatedAt: Date.now(),
  };
  let ok = false;
  try {
    const db = getWomenPayrollDb();
    if (!db) throw new Error("no-firebase");
    const saved = await Promise.race([
      db
        .collection("payroll")
        .doc(id)
        .set(patch, { merge: true })
        .then(() => true),
      new Promise((r) => setTimeout(() => r(false), 15000)),
    ]);
    if (!saved) throw new Error("timeout");
    ok = true;
    if (data) {
      const i = data.payroll.findIndex((p) => p.id === id);
      const prev = i >= 0 ? data.payroll[i] : {};
      const merged = { ...prev, ...patch };
      if (fields.extraApproved)
        merged.extraApproved = {
          ...(prev.extraApproved && typeof prev.extraApproved === "object"
            ? prev.extraApproved
            : {}),
          ...fields.extraApproved,
        };
      if (i >= 0) data.payroll[i] = merged;
      else data.payroll.push(merged);
    }
  } catch (e) {
    console.warn("تعذر حفظ مسير النساء:", e);
    alert(
      "⚠️ تعذّر حفظ التعديل في مسير النساء. تأكد من الاتصال ثم اضغط \"تحديث\" وأعد المحاولة.",
    );
  }
  rerender();
  return ok;
};

window.exportWomenPayrollExcel = function () {
  const table = document.getElementById("women-payroll-table");
  if (!table || typeof XLSX === "undefined") {
    alert("⚠️ لا توجد بيانات لتصديرها.");
    return;
  }
  const wb = XLSX.utils.table_to_book(tableCopyWithInputValues(table), {
    sheet: "مسير النساء",
  });
  XLSX.writeFile(wb, `مسير_النساء_${hijriFileStamp()}.xlsx`);
};

// عند الخروج: لا يبقى شيء من مسير النساء في الذاكرة ولا في الصفحة لمن يدخل بعده
window.clearWomenPayrollView = function () {
  womenPayrollCache = {};
  womenPayrollLoadSeq++;
  const tbody = document.getElementById("women-payroll-tbody");
  if (tbody) tbody.innerHTML = "";
  if (typeof closeModal === "function") closeModal("modal-women-payroll");
};


// ==========================================================================
// النسخة الاحتياطية الكاملة (للمدير فقط، مرة كل أسبوعين): قراءة فقط من Firestore ثم تنزيل
// ملف Excel واحد: أوراق مقروءة بالعربي لكل قسم + ورقة مخفية فيها نسخة مطابقة 100% لكل
// مستند (تُستخدم لاحقاً للاسترجاع، لأن جداول Excel قد تغيّر بعض القيم مثل أصفار الجوال)
// ==========================================================================
const BACKUP_COLLECTIONS = [
  "students",
  "circles",
  "teachers",
  "users",
  "tasmeea",
  "tasmeeaKashf",
  "attendance",
  "attendanceHistory",
  "teacherAttendance",
  "teacherLogs",
  "tests",
  "notifications",
  "messages",
  "payroll",
  "financeExpenses",
  "financeRevenues",
  "screenOrder",
  "settings",
  "meta",
  "logs",
  "deletedTombstones",
];
const BACKUP_MIN_INTERVAL_DAYS = 14;
const BACKUP_STATUS_CACHE_KEY = "HALAQAT_LAST_BACKUP_INFO";
const BACKUP_RESTORE_SHEET = "بيانات_الاسترجاع";
const BACKUP_JSON_CHUNK = 30000;

function backupFormatDateTime(ms) {
  if (typeof ms !== "number" || !ms) return "";
  if (typeof formatHijriDate === "function")
    return formatHijriDate(ms, { withTime: true });
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// قيمة من Firestore إلى JSON مطابق (التواريخ من نوع Timestamp تُحفظ بصيغة {__ts})
function backupPlainValue(v) {
  if (v && typeof v.toMillis === "function") return { __ts: v.toMillis() };
  if (Array.isArray(v)) return v.map(backupPlainValue);
  if (v && typeof v === "object") {
    const o = {};
    Object.keys(v).forEach((k) => {
      o[k] = backupPlainValue(v[k]);
    });
    return o;
  }
  return v;
}

function readLastBackupInfoCache() {
  try {
    return JSON.parse(localStorage.getItem(BACKUP_STATUS_CACHE_KEY) || "null");
  } catch (e) {
    return null;
  }
}

function nextBackupAllowedAt(lastMs) {
  return lastMs + BACKUP_MIN_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
}

window.renderBackupStatus = function () {
  const el = document.getElementById("backup-last-info");
  if (!el) return;
  const info = readLastBackupInfoCache();
  if (!info || !info.lastMs) {
    el.textContent = "";
    return;
  }
  el.textContent = `آخر نسخة: ${backupFormatDateTime(info.lastMs)} — النسخة القادمة متاحة من: ${backupFormatDateTime(nextBackupAllowedAt(info.lastMs))}`;
};

// أوراق العرض المقروءة: [اسم الورقة، المجموعة، الأعمدة [العنوان، دالة القيمة]، ترتيب]
function buildBackupReadableSheets(data) {
  const byId = (col) => {
    const m = new Map();
    (data[col] || []).forEach((d) => m.set(String(d.id), d));
    return m;
  };
  const students = byId("students");
  const circles = byId("circles");
  const teachers = byId("teachers");
  const stuName = (id) => (students.get(String(id)) || {}).name || "";
  const circleName = (id) => (circles.get(String(id)) || {}).name || "";
  const teacherName = (id) => (teachers.get(String(id)) || {}).name || "";
  const yesNo = (v) => (v === true ? "نعم" : v === false ? "لا" : "");
  const attStatus = (v) =>
    ({
      present: "حاضر",
      absent: "غائب",
      late: "متأخر",
      excused: "مستأذن",
      "": "غير محدد",
    })[v ?? ""] ??
    v ??
    "";
  const recStatus = (v) =>
    ({ active: "نشط", archived: "مؤرشف", suspended: "موقوف", inactive: "غير نشط" })[
      v
    ] ||
    v ||
    "";
  const byWho = (v) =>
    ({ admin: "المدير", teacher: "المعلم" })[v] || v || "";
  const role = (v) =>
    ({ admin: "مدير", teacher: "معلم", student: "طالب", screen: "شاشة العرض" })[
      v
    ] ||
    v ||
    "";
  const txt = (k) => (d) => (d[k] === undefined || d[k] === null ? "" : d[k]);
  const hijriTxt = (k) => (d) =>
    d[k] === undefined || d[k] === null || d[k] === ""
      ? ""
      : typeof formatHijriDate === "function"
        ? formatHijriDate(d[k])
        : d[k];
  const byDateDesc = (a, b) =>
    String(b.date || "").localeCompare(String(a.date || "")) ||
    circleName(a.circleId).localeCompare(circleName(b.circleId), "ar") ||
    stuName(a.studentId).localeCompare(stuName(b.studentId), "ar");

  const studentCountByCircle = {};
  (data.students || []).forEach((s) => {
    [s.circleId, ...(Array.isArray(s.extraCircleIds) ? s.extraCircleIds : [])]
      .filter(Boolean)
      .forEach((cid) => {
        studentCountByCircle[cid] = (studentCountByCircle[cid] || 0) + 1;
      });
  });

  return [
    [
      "الطلاب",
      "students",
      [
        ["الاسم", txt("name")],
        ["رقم الهوية", txt("nationalId")],
        ["الحلقة", (d) => circleName(d.circleId)],
        [
          "حلقات إضافية",
          (d) =>
            (Array.isArray(d.extraCircleIds) ? d.extraCircleIds : [])
              .map(circleName)
              .filter(Boolean)
              .join("، "),
        ],
        ["جوال الطالب", txt("phone")],
        ["ولي الأمر", txt("parentName")],
        ["صلة القرابة", txt("parentRelation")],
        ["جوال ولي الأمر", txt("parentPhone")],
        ["العمر", txt("age")],
        ["مقدار الحفظ", txt("hifzAmount")],
        ["السكن", txt("residence")],
        ["الحالة", (d) => recStatus(d.status)],
        ["تاريخ الإضافة", (d) => backupFormatDateTime(d.createdAt)],
        ["آخر دخول", (d) => formatHijriInText(d.lastLogin || "")],
      ],
      (a, b) =>
        circleName(a.circleId).localeCompare(circleName(b.circleId), "ar") ||
        String(a.name || "").localeCompare(String(b.name || ""), "ar"),
    ],
    [
      "الحلقات",
      "circles",
      [
        ["اسم الحلقة", txt("name")],
        [
          "المعلمون",
          (d) =>
            Array.from(
              new Set([
                ...(Array.isArray(d.teacherIds) ? d.teacherIds : []),
                ...(d.teacherId ? [d.teacherId] : []),
              ]),
            )
              .map(teacherName)
              .filter(Boolean)
              .join("، "),
        ],
        ["المسجد", txt("mosque")],
        ["عدد الطلاب", (d) => studentCountByCircle[d.id] || 0],
        ["الحالة", (d) => recStatus(d.status)],
      ],
      (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"),
    ],
    [
      "المعلمون",
      "teachers",
      [
        ["الاسم", txt("name")],
        ["الجوال", txt("phone")],
        ["الحالة", (d) => recStatus(d.status)],
        ["مسؤول المالية", (d) => yesNo(d.isFinance)],
        ["آخر دخول", (d) => formatHijriInText(d.lastLogin || "")],
      ],
      (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"),
    ],
    [
      "الحسابات",
      "users",
      [
        ["الاسم", txt("name")],
        ["اسم المستخدم", txt("username")],
        ["الصلاحية", (d) => role(d.role)],
        ["الحالة", (d) => recStatus(d.status)],
        ["الجوال", txt("phone")],
        ["آخر دخول", (d) => formatHijriInText(d.lastLogin || "")],
      ],
      (a, b) =>
        role(a.role).localeCompare(role(b.role), "ar") ||
        String(a.name || "").localeCompare(String(b.name || ""), "ar"),
    ],
    [
      "التسميع",
      "tasmeea",
      [
        ["التاريخ", hijriTxt("date")],
        ["الطالب", (d) => stuName(d.studentId)],
        ["الحلقة", (d) => circleName(d.circleId)],
        ["الدرس الجديد", txt("hifzSurah")],
        ["تقدير الدرس", txt("hifzRating")],
        ["المراجعة", txt("murajaaSurah")],
        ["تقدير المراجعة", txt("murajaaRating")],
        ["التلاوة", txt("tilawaSurah")],
        ["تقدير التلاوة", txt("tilawaRating")],
        ["درس الغد", txt("nextHifz")],
        ["مراجعة الغد", txt("nextMurajaa")],
        ["تلاوة الغد", txt("nextTilawa")],
        ["ملاحظة للطالب", txt("studentNotes")],
        ["ملاحظة للإدارة", txt("adminNotes")],
        ["بواسطة", (d) => byWho(d.updatedBy)],
      ],
      byDateDesc,
    ],
    [
      "التحضير",
      "attendance",
      [
        ["التاريخ", hijriTxt("date")],
        ["الطالب", (d) => stuName(d.studentId)],
        ["الحلقة", (d) => circleName(d.circleId)],
        ["الحالة", (d) => attStatus(d.status)],
        ["ملاحظات", txt("notes")],
        ["بواسطة", (d) => byWho(d.updatedBy)],
      ],
      byDateDesc,
    ],
    [
      "سجل تعديل التحضير",
      "attendanceHistory",
      [
        ["التاريخ", hijriTxt("date")],
        ["الطالب", (d) => stuName(d.studentId)],
        ["الحلقة", (d) => circleName(d.circleId)],
        ["الحالة السابقة", (d) => attStatus(d.previousStatus)],
        ["الملاحظة السابقة", txt("previousNotes")],
        ["عدّلها", txt("changedByName")],
        [
          "وقت التعديل",
          (d) =>
            typeof d.savedAt === "number"
              ? backupFormatDateTime(d.savedAt)
              : d.savedAt || "",
        ],
      ],
      byDateDesc,
    ],
    [
      "تحضير المعلمين",
      "teacherAttendance",
      [
        ["التاريخ", hijriTxt("date")],
        ["المعلم", (d) => d.teacherName || teacherName(d.teacherId)],
        ["الحالة", (d) => attStatus(d.status)],
        ["الوقت", txt("time")],
        ["ملاحظات", txt("notes")],
      ],
      (a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")) ||
        String(a.teacherName || "").localeCompare(
          String(b.teacherName || ""),
          "ar",
        ),
    ],
    [
      "الاختبارات",
      "tests",
      [
        ["الطالب", (d) => stuName(d.studentId)],
        ["الحلقة", (d) => circleName(d.circleId)],
        ["المرحلية", txt("type")],
        ["الدرجة", txt("score")],
        ["التقدير", txt("rating")],
        ["الجائزة", txt("prize")],
        ["التاريخ", hijriTxt("date")],
      ],
      (a, b) =>
        (typeof marhaliyaOrder === "function"
          ? marhaliyaOrder(a.type) - marhaliyaOrder(b.type)
          : 0) || stuName(a.studentId).localeCompare(stuName(b.studentId), "ar"),
    ],
    [
      "كشف المرحليات",
      "tasmeeaKashf",
      [
        ["الطالب", (d) => stuName(d.studentId)],
        ["الحلقة", (d) => circleName(d.circleId)],
        ["المرحلية", txt("detail")],
        ["عدد الصفحات الباقي", txt("remainingPages")],
        ["ملاحظات", txt("notes")],
        ["الصفحات الباقية سابقاً", txt("previousRemainingPages")],
        ["الملاحظة السابقة", txt("previousNotes")],
        ["آخر تعديل بواسطة", txt("updatedByName")],
      ],
      (a, b) =>
        circleName(a.circleId).localeCompare(circleName(b.circleId), "ar") ||
        stuName(a.studentId).localeCompare(stuName(b.studentId), "ar"),
    ],
    [
      "سجل عمليات المعلمين",
      "teacherLogs",
      [
        ["التاريخ", hijriTxt("date")],
        ["الوقت", txt("time")],
        ["المعلم", txt("teacherName")],
        ["الإجراء", txt("action")],
        ["الحلقة", txt("circleName")],
        ["التفاصيل", txt("details")],
      ],
      (a, b) => (b.timestamp || 0) - (a.timestamp || 0),
    ],
    [
      "الإشعارات",
      "notifications",
      [
        ["التاريخ", hijriTxt("date")],
        ["العنوان", txt("title")],
        ["النص", txt("body")],
        ["المرسل", txt("sender")],
        ["المستلم", (d) => d.targetName || d.recipient || ""],
      ],
      (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
    ],
    [
      "الرواتب",
      "payroll",
      [
        ["الشهر", txt("month")],
        ["المعلم", (d) => teacherName(d.teacherId)],
        ["الراتب الأساسي", txt("baseSalary")],
        ["المكافأة", txt("bonus")],
        ["الخصم", txt("deduction")],
      ],
      (a, b) => String(b.month || "").localeCompare(String(a.month || "")),
    ],
    [
      "الإيرادات",
      "financeRevenues",
      [
        ["التاريخ", hijriTxt("date")],
        ["المصدر", txt("source")],
        ["المبلغ", txt("amount")],
        ["بواسطة", txt("createdBy")],
      ],
      (a, b) => String(b.date || "").localeCompare(String(a.date || "")),
    ],
    [
      "المصروفات",
      "financeExpenses",
      [
        ["التاريخ", hijriTxt("date")],
        ["البند", txt("category")],
        ["المبلغ", txt("amount")],
        ["ملاحظات", txt("notes")],
        ["بواسطة", txt("createdBy")],
      ],
      (a, b) => String(b.date || "").localeCompare(String(a.date || "")),
    ],
  ];
}

function buildBackupWorkbook(data, meta) {
  const wb = XLSX.utils.book_new();
  const sheetNames = [];
  const addSheet = (name, rows, widths) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    if (widths) ws["!cols"] = widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, name);
    sheetNames.push(name);
  };

  const readable = buildBackupReadableSheets(data);
  const labels = {};
  readable.forEach(([name, col]) => {
    labels[col] = name;
  });

  // 1. ملخص
  const summary = [
    ["النسخة الاحتياطية - المنصة الإلكترونية للمَجْمَع القرآني"],
    [],
    ["تاريخ النسخة", backupFormatDateTime(meta.createdAtMs)],
    ["بواسطة", meta.createdBy || ""],
    ["إجمالي السجلات", meta.total],
    [],
    ["القسم", "عدد السجلات"],
  ];
  BACKUP_COLLECTIONS.forEach((col) => {
    summary.push([labels[col] || `بيانات النظام (${col})`, (data[col] || []).length]);
  });
  summary.push([]);
  summary.push([
    "ملاحظة",
    "هذا الملف للحفظ والاطلاع. احتفظ به كما هو بدون تعديل، فهو يحتوي نسخة مطابقة من كل البيانات (منها كلمات مرور الحسابات) لإعادتها للنظام عند الحاجة.",
  ]);
  addSheet("ملخص", summary, [28, 60]);

  // 2. الأوراق المقروءة
  readable.forEach(([name, col, columns, sorter]) => {
    const docs = (data[col] || []).slice();
    if (sorter) docs.sort(sorter);
    const rows = [columns.map(([title]) => title)];
    docs.forEach((d) => {
      rows.push(
        columns.map(([, fn]) => {
          const v = fn(d);
          return v === undefined || v === null ? "" : v;
        }),
      );
    });
    addSheet(
      name,
      rows,
      columns.map(([title]) => Math.max(12, Math.min(40, title.length + 8))),
    );
  });

  // 3. الإعدادات (بند / قيمة)
  const settingLabels = {
    orgName: "اسم المَجْمَع",
    subTitle: "الاسم الفرعي",
    directorName: "اسم المدير",
    location: "الموقع",
    headerFontSize: "حجم خط الترويسة",
    logoNew: "الشعار",
    logoOld: "الشعار القديم",
    logoLogin: "شعار صفحة الدخول",
  };
  const settingsRows = [["المستند", "البند", "القيمة"]];
  (data.settings || []).forEach((doc) => {
    Object.keys(doc)
      .filter((k) => k !== "id" && k !== "updatedAt" && k !== "_srvAt")
      .forEach((k) => {
        const v = doc[k];
        settingsRows.push([
          doc.id,
          settingLabels[k] || k,
          v && typeof v === "object" ? JSON.stringify(backupPlainValue(v)) : v,
        ]);
      });
  });
  addSheet("الإعدادات", settingsRows, [16, 24, 50]);

  // 4. ورقة الاسترجاع المخفية: مستند في كل صف (المجموعة، المعرف، ثم نص JSON مقسّماً)
  const restoreRows = [["المجموعة", "المعرف", "البيانات"]];
  BACKUP_COLLECTIONS.forEach((col) => {
    (data[col] || []).forEach((doc) => {
      const json = JSON.stringify(backupPlainValue(doc));
      const row = [col, String(doc.id)];
      for (let i = 0; i < json.length; i += BACKUP_JSON_CHUNK) {
        row.push(json.slice(i, i + BACKUP_JSON_CHUNK));
      }
      restoreRows.push(row);
    });
  });
  addSheet(BACKUP_RESTORE_SHEET, restoreRows);

  wb.Workbook = {
    Views: [{ RTL: true }],
    Sheets: sheetNames.map((n) => ({
      Hidden: n === BACKUP_RESTORE_SHEET ? 1 : 0,
    })),
  };
  return wb;
}

window.downloadFullBackup = async function () {
  const user = window.currentUser;
  if (!user || user.role !== window.ROLES.ADMIN) {
    alert("⚠️ النسخة الاحتياطية متاحة لمدير المَجْمَع فقط.");
    return;
  }
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة، تأكد من الاتصال بالإنترنت ثم أعد تحميل الصفحة.");
    return;
  }
  const firestoreDb =
    typeof dbFirestore !== "undefined" && dbFirestore
      ? dbFirestore
      : typeof firebase !== "undefined"
        ? firebase.firestore()
        : null;
  if (!firestoreDb || !navigator.onLine) {
    alert("⚠️ يلزم اتصال بالإنترنت لأخذ النسخة الاحتياطية.");
    return;
  }

  const btn = document.getElementById("btn-download-backup");
  const status = document.getElementById("backup-status");
  const setStatus = (msg) => {
    if (status) status.textContent = msg;
  };
  if (btn) btn.disabled = true;

  try {
    // مرة واحدة كل أسبوعين: يُتحقق من آخر نسخة مسجّلة في قاعدة البيانات (قراءة واحدة)
    setStatus("جاري التحقق من آخر نسخة...");
    const statusRef = firestoreDb.collection("meta").doc("backupStatus");
    const statusDoc = await statusRef.get();
    if (statusDoc.exists) {
      const s = statusDoc.data() || {};
      const lastMs =
        (s.lastAt && typeof s.lastAt.toMillis === "function"
          ? s.lastAt.toMillis()
          : 0) ||
        s.lastAtMs ||
        0;
      if (lastMs) {
        try {
          localStorage.setItem(
            BACKUP_STATUS_CACHE_KEY,
            JSON.stringify({ lastMs, by: s.by || "" }),
          );
        } catch (e) {}
        renderBackupStatus();
        if (Date.now() < nextBackupAllowedAt(lastMs)) {
          setStatus("");
          alert(
            `⚠️ النسخة الاحتياطية متاحة مرة واحدة كل أسبوعين.\n\nآخر نسخة: ${backupFormatDateTime(lastMs)}\nالنسخة القادمة متاحة من: ${backupFormatDateTime(nextBackupAllowedAt(lastMs))}`,
          );
          return;
        }
      }
    }

    const data = {};
    let total = 0;
    for (let i = 0; i < BACKUP_COLLECTIONS.length; i++) {
      const col = BACKUP_COLLECTIONS[i];
      setStatus(`جاري قراءة البيانات (${i + 1}/${BACKUP_COLLECTIONS.length})...`);
      const snap = await firestoreDb.collection(col).get();
      data[col] = snap.docs.map((d) => {
        const item = { id: d.id, ...backupPlainValue(d.data()) };
        delete item._srvAt;
        return item;
      });
      total += snap.size;
    }

    setStatus("جاري تجهيز ملف Excel...");
    const createdAtMs = Date.now();
    const wb = buildBackupWorkbook(data, {
      createdAtMs,
      createdBy: user.name || "",
      total,
    });
    const d = new Date(createdAtMs);
    const fileName = `نسخة_احتياطية_${hijriFileStamp()}.xlsx`;

    // تسجيل موعد النسخة قبل التنزيل حتى يُطبَّق حد الأسبوعين
    try {
      await statusRef.set(
        {
          lastAt: firebase.firestore.FieldValue.serverTimestamp(),
          lastAtMs: createdAtMs,
          by: user.name || "",
          total,
        },
        { merge: true },
      );
    } catch (e) {
      console.warn("تعذّر تسجيل موعد النسخة الاحتياطية:", e);
    }
    try {
      localStorage.setItem(
        BACKUP_STATUS_CACHE_KEY,
        JSON.stringify({ lastMs: createdAtMs, by: user.name || "" }),
      );
    } catch (e) {}

    XLSX.writeFile(wb, fileName);
    renderBackupStatus();
    setStatus(`✅ تم تنزيل النسخة (${total} سجل)`);
  } catch (e) {
    console.error("فشل أخذ النسخة الاحتياطية:", e);
    setStatus("");
    alert("❌ تعذر أخذ النسخة الاحتياطية، تأكد من الاتصال وحاول مرة أخرى.");
  } finally {
    if (btn) btn.disabled = false;
  }
};

// مزامنة كاملة يدوية (للمدير): تعيد قراءة كل البيانات مرة واحدة الآن
window.runManualFullSync = async function () {
  const user = window.currentUser;
  if (!user || user.role !== window.ROLES.ADMIN) return;
  if (
    !confirm(
      "سيتم تحميل كل البيانات من قاعدة البيانات الآن (مثل أول تشغيل على الجهاز).\nاستخدمها فقط إذا لاحظت أن بيانات لا تظهر على هذا الجهاز.\n\nمتابعة؟",
    )
  )
    return;
  const btn = document.getElementById("btn-manual-full-sync");
  const status = document.getElementById("manual-sync-status");
  if (btn) btn.disabled = true;
  if (status) status.textContent = "جاري المزامنة الكاملة...";
  try {
    const mode = await syncAndPurgeDataFromCloud({ forceFull: true });
    if (status)
      status.textContent =
        mode === "full" ? "✅ تمت المزامنة الكاملة" : "⚠️ تعذّرت المزامنة، حاول لاحقاً";
  } finally {
    if (btn) btn.disabled = false;
  }
};

// ==========================================================================
// التسميع عن بعد (تجريبي - للمدير فقط حالياً)
// الصوت والصورة في غرفة خارجية دائمة لكل حلقة (Jitsi Meet افتراضياً لأنه بلا حد وقت ولا يحتاج
// الطالب حساباً، ويمكن وضع أي رابط آخر). داخل البرنامج: رابط الغرفة، والدخول بالاسم وبالصوت
// فقط، ودور التسميع مع عدّاد وقت لكل طالب، والانتقال لرصد تسميعه في شاشة التسميع المعتادة.
// - رابط الغرفة يُحفظ في سجل الحلقة نفسه (حقل remoteRoomUrl فقط، دون إعادة كتابة السجل كاملاً).
// - الدور والتوقيت يُحفظان على هذا الجهاز فقط (لا قراءات ولا كتابات).
// ==========================================================================
const REMOTE_QUEUE_KEY = "HALAQAT_REMOTE_QUEUE_V1";
let remoteTimerInterval = null;

function remoteTodayStr() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}

function readRemoteQueue(circleId) {
  try {
    const all = JSON.parse(localStorage.getItem(REMOTE_QUEUE_KEY) || "{}");
    const q = all[circleId];
    return q && q.date === remoteTodayStr() ? q : null;
  } catch (e) {
    return null;
  }
}

function writeRemoteQueue(circleId, q) {
  try {
    const all = JSON.parse(localStorage.getItem(REMOTE_QUEUE_KEY) || "{}");
    // يُحتفظ بدور اليوم فقط
    Object.keys(all).forEach((k) => {
      if (!all[k] || all[k].date !== remoteTodayStr()) delete all[k];
    });
    all[circleId] = q;
    localStorage.setItem(REMOTE_QUEUE_KEY, JSON.stringify(all));
  } catch (e) {}
}

function remoteCircleStudents(circleId) {
  return (window.appStore?.students || [])
    .filter((s) => s.status === "active" && studentInCircle(s, circleId))
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
}

// دور اليوم للحلقة: الترتيب المحفوظ + أي طالب جديد في آخره، ويُستبعد من لم يعد نشطاً
function getRemoteQueue(circleId) {
  const ids = remoteCircleStudents(circleId).map((s) => s.id);
  const q = readRemoteQueue(circleId) || {
    date: remoteTodayStr(),
    order: [],
    done: {},
    currentId: null,
    startedAt: null,
  };
  q.order = q.order.filter((id) => ids.includes(id));
  ids.forEach((id) => {
    if (!q.order.includes(id)) q.order.push(id);
  });
  if (q.currentId && !ids.includes(q.currentId)) {
    q.currentId = null;
    q.startedAt = null;
  }
  return q;
}

function formatRemoteDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function newJitsiRoomUrl(circleId) {
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => (b % 36).toString(36))
    .join("");
  const safeCircle = String(circleId).replace(/[^a-zA-Z0-9]/g, "").slice(-8);
  return `https://meet.jit.si/HudaHalaqa-${safeCircle}-${rand}`;
}

// رابط الدخول: في Jitsi يُكتب الاسم تلقائياً ويبدأ بالصوت فقط (الكاميرا تُفتح عند الحاجة)
function remoteJoinUrl(roomUrl, displayName) {
  if (!/^https:\/\/meet\.jit\.si\//i.test(roomUrl)) return roomUrl;
  const base = roomUrl.split("#")[0];
  const params = [
    `userInfo.displayName=${encodeURIComponent(JSON.stringify(displayName || "المدير"))}`,
    "config.startWithVideoMuted=true",
    "config.startWithAudioMuted=false",
  ];
  return `${base}#${params.join("&")}`;
}

window.renderRemoteTasmeea = function () {
  if (!window.currentUser || window.currentUser.role !== window.ROLES.ADMIN)
    return;
  const select = document.getElementById("remote-circle-select");
  const roomBox = document.getElementById("remote-room-box");
  const queueBox = document.getElementById("remote-queue-box");
  if (!select || !roomBox || !queueBox) return;

  const circles = (window.appStore?.circles || [])
    .slice()
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  const current = select.value;
  select.innerHTML =
    '<option value="">— اختر الحلقة —</option>' +
    circles
      .map(
        (c) =>
          `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`,
      )
      .join("");
  if (circles.some((c) => c.id === current)) select.value = current;

  const circleId = select.value;
  clearInterval(remoteTimerInterval);
  if (!circleId) {
    roomBox.innerHTML =
      '<p class="text-muted" style="margin: 0.5rem 0 0;">اختر الحلقة لعرض غرفتها ودور التسميع.</p>';
    queueBox.innerHTML = "";
    return;
  }
  const circle = circles.find((c) => c.id === circleId) || {};
  const roomUrl = String(circle.remoteRoomUrl || "").trim();
  const cid = escapeHtml(circleId);

  roomBox.innerHTML = `
    <div style="background: var(--bg-soft-panel); border: 1px solid var(--border-color); border-radius: 8px; padding: 0.9rem; margin-top: 0.5rem;">
      <label style="font-weight: 800;">🔗 رابط غرفة الحلقة (دائم)</label>
      <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px;">
        <input type="url" id="remote-room-url" class="form-control" style="flex: 1 1 260px; direction: ltr; text-align: left;" value="${escapeHtml(roomUrl)}" placeholder="https://meet.jit.si/..." />
        <button type="button" class="btn btn-outline-brown btn-sm" onclick="saveRemoteRoomUrl('${cid}')">💾 حفظ الرابط</button>
        ${roomUrl ? "" : `<button type="button" class="btn btn-sm" style="background:#4527a0; color:#fff;" onclick="createRemoteRoom('${cid}')">✨ إنشاء غرفة Jitsi دائمة</button>`}
      </div>
      <small class="text-muted" style="display:block; margin-top:6px;">يمكن وضع رابط أي برنامج (Jitsi أو Google Meet أو Teams). Jitsi مجاني بلا حد وقت والطالب لا يحتاج حساباً، وفي الجوال يحتاج تطبيق Jitsi Meet المجاني. أول دخول للمدير قد يطلب تسجيل الدخول بحساب Google لفتح الغرفة.</small>
      ${
        roomUrl
          ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:0.75rem;">
               <a class="btn btn-primary" href="${escapeHtml(remoteJoinUrl(roomUrl, window.currentUser.name))}" target="_blank" rel="noopener">🎙️ دخول الغرفة (بالصوت)</a>
               <button type="button" class="btn btn-outline-brown" onclick="copyRemoteRoomUrl()">📋 نسخ الرابط</button>
             </div>`
          : ""
      }
    </div>`;

  renderRemoteQueue(circleId);
};

window.copyRemoteRoomUrl = function () {
  const v = document.getElementById("remote-room-url")?.value || "";
  if (!v) return;
  const done = () => showQuickSaveConfirmation("📋 تم نسخ الرابط");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(v)
      .then(done, () => prompt("انسخ الرابط:", v));
  } else {
    prompt("انسخ الرابط:", v);
  }
};

window.saveRemoteRoomUrl = async function (circleId) {
  if (!window.currentUser || window.currentUser.role !== window.ROLES.ADMIN)
    return;
  const v = String(
    document.getElementById("remote-room-url")?.value || "",
  ).trim();
  if (v && !/^https:\/\//i.test(v)) {
    alert("⚠️ يجب أن يبدأ الرابط بـ https://");
    return;
  }
  const circle = (window.appStore?.circles || []).find(
    (c) => c.id === circleId,
  );
  if (!circle) return;
  circle.remoteRoomUrl = v;
  // يُحفظ حقل الرابط فقط (لا يُعاد إرسال سجل الحلقة كاملاً)
  const ok = await saveToCloud("circles", circleId, {
    id: circleId,
    remoteRoomUrl: v,
  });
  if (ok !== false) showQuickSaveConfirmation("✅ تم حفظ رابط الغرفة");
  renderRemoteTasmeea();
};

window.createRemoteRoom = function (circleId) {
  const input = document.getElementById("remote-room-url");
  if (input) input.value = newJitsiRoomUrl(circleId);
  saveRemoteRoomUrl(circleId);
};

function renderRemoteQueue(circleId) {
  const box = document.getElementById("remote-queue-box");
  if (!box) return;
  const q = getRemoteQueue(circleId);
  writeRemoteQueue(circleId, q);
  const byId = new Map(remoteCircleStudents(circleId).map((s) => [s.id, s]));
  const today = remoteTodayStr();
  const attFor = (sid) =>
    (window.appStore?.attendance || []).find(
      (a) => a.studentId === sid && a.date === today,
    );
  const attLabel = {
    present: "🟢 حاضر",
    late: "🟡 متأخر",
    absent: "🔴 غائب",
    excused: "🔵 مستأذن",
  };
  const doneCount = q.order.filter((id) => q.done[id]).length;
  const cur = q.currentId ? byId.get(q.currentId) : null;
  const cid = escapeHtml(circleId);

  const rows = q.order
    .map((sid, i) => {
      const s = byId.get(sid);
      if (!s) return "";
      const id = escapeHtml(sid);
      const isCur = q.currentId === sid;
      const done = q.done[sid];
      const att = attFor(sid);
      return `
        <tr style="${isCur ? "background:#ede7f6;" : done ? "opacity:0.75;" : ""}">
          <td style="text-align:center; font-weight:800;">${i + 1}</td>
          <td style="font-weight:700;">${escapeHtml(s.name)} ${isCur ? '<span class="badge" style="background:#4527a0; color:#fff;">يسمّع الآن</span>' : ""}</td>
          <td style="text-align:center;">${att ? attLabel[att.status] || "—" : '<span class="text-muted">—</span>'}</td>
          <td style="text-align:center; font-weight:700;">${done ? `✅ ${formatRemoteDuration(done.ms)}` : isCur ? `<span id="remote-live-timer">⏱️ ${formatRemoteDuration(Date.now() - q.startedAt)}</span>` : "—"}</td>
          <td>
            <div style="display:flex; gap:4px; flex-wrap:wrap; justify-content:center;">
              ${isCur ? `<button type="button" class="btn btn-success btn-sm" onclick="remoteFinishCurrent('${cid}')">⏹️ انتهى</button>` : `<button type="button" class="btn btn-outline-brown btn-sm" onclick="remoteStartStudent('${cid}', '${id}')">▶️ ابدأ</button>`}
              <button type="button" class="btn btn-sm btn-primary" onclick="remoteOpenTasmeea('${cid}', '${id}')">📝 رصد</button>
              <button type="button" class="btn btn-sm" title="تقديم" onclick="remoteMove('${cid}', '${id}', -1)" ${i === 0 ? "disabled" : ""}>⬆️</button>
              <button type="button" class="btn btn-sm" title="تأخير" onclick="remoteMove('${cid}', '${id}', 1)" ${i === q.order.length - 1 ? "disabled" : ""}>⬇️</button>
            </div>
          </td>
        </tr>`;
    })
    .join("");

  box.innerHTML = `
    <div class="card">
      <div class="card-header flex-between" style="flex-wrap: wrap; gap: 0.5rem;">
        <h3 style="margin: 0;">📋 دور التسميع اليوم</h3>
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
          <span class="badge badge-active">سمّع ${doneCount} من ${q.order.length}</span>
          <button type="button" class="btn btn-sm btn-primary" onclick="remoteNext('${cid}')">⏭️ التالي</button>
          <button type="button" class="btn btn-sm btn-outline-brown" onclick="remoteResetQueue('${cid}')">↺ بدء الدور من جديد</button>
        </div>
      </div>
      ${cur ? `<div style="padding:0.6rem 1rem; background:#ede7f6; font-weight:800;">🎙️ يسمّع الآن: ${escapeHtml(cur.name)}</div>` : ""}
      <div class="card-body p-0">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:40px;">م</th>
                <th>الطالب</th>
                <th style="text-align:center;">حضور اليوم</th>
                <th style="text-align:center;">الوقت</th>
                <th style="text-align:center;">إجراء</th>
              </tr>
            </thead>
            <tbody>${rows || '<tr><td colspan="5" class="text-center text-muted p-4">لا يوجد طلاب نشطون في هذه الحلقة</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>`;

  clearInterval(remoteTimerInterval);
  if (q.currentId && q.startedAt) {
    remoteTimerInterval = setInterval(() => {
      const el = document.getElementById("remote-live-timer");
      if (!el) {
        clearInterval(remoteTimerInterval);
        return;
      }
      el.textContent = `⏱️ ${formatRemoteDuration(Date.now() - q.startedAt)}`;
    }, 1000);
  }
}

function remoteFinishInQueue(q) {
  if (q.currentId && q.startedAt) {
    const prev = q.done[q.currentId];
    q.done[q.currentId] = {
      ms: (prev ? prev.ms : 0) + (Date.now() - q.startedAt),
    };
  }
  q.currentId = null;
  q.startedAt = null;
}

window.remoteStartStudent = function (circleId, sid) {
  const q = getRemoteQueue(circleId);
  remoteFinishInQueue(q);
  q.currentId = sid;
  q.startedAt = Date.now();
  writeRemoteQueue(circleId, q);
  renderRemoteQueue(circleId);
};

window.remoteFinishCurrent = function (circleId) {
  const q = getRemoteQueue(circleId);
  remoteFinishInQueue(q);
  writeRemoteQueue(circleId, q);
  renderRemoteQueue(circleId);
};

window.remoteNext = function (circleId) {
  const q = getRemoteQueue(circleId);
  remoteFinishInQueue(q);
  const next = q.order.find((id) => !q.done[id]);
  if (next) {
    q.currentId = next;
    q.startedAt = Date.now();
  } else {
    showQuickSaveConfirmation("✅ انتهى دور التسميع لجميع الطلاب");
  }
  writeRemoteQueue(circleId, q);
  renderRemoteQueue(circleId);
};

window.remoteMove = function (circleId, sid, dir) {
  const q = getRemoteQueue(circleId);
  const i = q.order.indexOf(sid);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= q.order.length) return;
  [q.order[i], q.order[j]] = [q.order[j], q.order[i]];
  writeRemoteQueue(circleId, q);
  renderRemoteQueue(circleId);
};

window.remoteResetQueue = function (circleId) {
  if (
    !confirm(
      "بدء دور التسميع من جديد لهذه الحلقة (يُمسح التوقيت المسجّل اليوم على هذا الجهاز)؟",
    )
  )
    return;
  writeRemoteQueue(circleId, {
    date: remoteTodayStr(),
    order: [],
    done: {},
    currentId: null,
    startedAt: null,
  });
  renderRemoteQueue(circleId);
};

// رصد تسميع الطالب في شاشة التسميع المعتادة (نفس أزرار الاعتماد والتوقف تماماً)
window.remoteOpenTasmeea = function (circleId, sid) {
  navigateTo("view-tasmeea");
  const cs = document.getElementById("tasmeea-circle-select");
  const ds = document.getElementById("tasmeea-date-select");
  if (ds) ds.value = remoteTodayStr();
  if (cs) {
    cs.value = circleId;
    if (typeof renderTasmeeaStudents === "function") renderTasmeeaStudents();
  }
  setTimeout(() => {
    const details = document.getElementById(`tasmeea-details-${sid}`);
    if (
      details &&
      details.style.display === "none" &&
      typeof toggleTasmeeaAccordion === "function"
    )
      toggleTasmeeaAccordion(sid);
    document
      .getElementById(`tasmeea-card-${sid}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 150);
};

// ==========================================================================
// المساعد (للمدير فقط): زر ثابت في جانب الشاشة يفتح نافذة صغيرة يسأل فيها المدير عن أي شيء في
// البرنامج، فيجيبه من دليل مكتوب داخل البرنامج ويأخذه للصفحة المطلوبة، ويجيبه عن أرقام اليوم من
// بيانات الجهاز نفسها. لا يتصل بأي خدمة خارجية، ولا يكتب أي شيء في قاعدة البيانات
// ==========================================================================
const ASSISTANT_GO = {
  dash: ["لوحة النظام", () => navigateTo("view-dashboard")],
  circles: [
    "الحلقات",
    () => {
      navigateTo("view-circles");
      switchComplexSection("circles");
    },
  ],
  teachers: [
    "قائمة المعلمين",
    () => {
      navigateTo("view-circles");
      switchComplexSection("teachers");
      switchTeacherSubTab("list");
    },
  ],
  tatt: [
    "تحضير المعلمين",
    () => {
      navigateTo("view-circles");
      switchComplexSection("teachers");
      switchTeacherSubTab("attendance");
    },
  ],
  students: [
    "الطلاب",
    () => {
      navigateTo("view-circles");
      switchComplexSection("students");
      switchStudentSubTab("active");
    },
  ],
  pending: [
    "طلبات التسجيل",
    () => {
      navigateTo("view-circles");
      switchComplexSection("students");
      switchStudentSubTab("pending");
    },
  ],
  att: ["التحضير", () => navigateTo("view-attendance")],
  tasmeea: ["التسميع", () => navigateTo("view-tasmeea")],
  kashf: ["كشف المرحليات", () => navigateTo("view-tasmeea-kashf")],
  accounts: ["إدارة الحسابات", () => navigateTo("view-accounts")],
  screen: ["التميز الأسبوعي", () => navigateTo("view-screen")],
  tests: ["الاختبارات", () => navigateTo("view-tests")],
  reports: ["التقارير", () => navigateTo("view-reports")],
  finance: [
    "التقارير المالية",
    () => {
      navigateTo("view-finance");
      switchFinanceSubTab("reports");
    },
  ],
  payroll: [
    "مسير الرواتب",
    () => {
      navigateTo("view-finance");
      switchFinanceSubTab("payroll");
    },
  ],
  notif: ["الإشعارات والرسائل", () => navigateTo("view-notifications")],
  settings: ["الإعدادات", () => navigateTo("view-settings")],
  remote: ["التسميع عن بعد", () => navigateTo("view-remote-tasmeea")],
};

// k: كلمات البحث، a: الجواب، go: الصفحة
const ASSISTANT_KB = [
  {
    t: "إضافة طالب",
    k: "اضافه اضيف تسجيل سجل طالب طلاب جديد",
    a: "من «إدارة المَجْمَع» ← «الطلاب» ← زر «➕ إضافة طالب».\nوللإضافة دفعة واحدة: «📥 استيراد طلاب من Excel».\nويستطيع ولي الأمر تسجيل ابنه بنفسه من زر «📝 رابط تسجيل طالب جديد» في صفحة الدخول، ثم تقبله أنت من «طلبات التسجيل الجديدة».",
    go: "students",
  },
  {
    t: "قبول طلبات التسجيل",
    k: "قبول طلبات طلب التحاق تسجيل جديده انتظار معلقه",
    a: "من «إدارة المَجْمَع» ← «الطلاب» ← «📥 طلبات التسجيل الجديدة». الرقم بجانبها عدد الطلبات المنتظرة.",
    go: "pending",
  },
  {
    t: "نقل طالب لحلقة أخرى",
    k: "نقل انقل تحويل حلقه اخري طالب تغيير",
    a: "من «إدارة المَجْمَع» ← «الطلاب»: حدّد الطلاب ثم اختر «🔄 نقل لحلقة أخرى» (تتغير حلقته)، أو «➕ إضافة لحلقة (يبقى في حلقته)» ليكون في حلقتين.",
    go: "students",
  },
  {
    t: "إضافة حلقة",
    k: "اضافه حلقه حلقات جديده انشاء",
    a: "من «إدارة المَجْمَع» ← «الحلقات» ← «➕ إضافة حلقة جديدة»، واختر معلمها.",
    go: "circles",
  },
  {
    t: "استثناء حلقة من التميز",
    k: "استثناء استثني حلقه تميز مستثناه عبدالله المهدي",
    a: "من «إدارة المَجْمَع» ← «الحلقات» ← زر تعديل الحلقة ← ضع علامة على «مستثناة من التميز» ثم احفظ. بعدها لا يُحسب لطلابها أي تميز ولا يظهرون في شاشة التميز.",
    go: "circles",
  },
  {
    t: "إضافة معلم أو موظف",
    k: "اضافه معلم موظف اداري حارس مدرب مساعد جديد",
    a: "من «إدارة المَجْمَع» ← «المعلمون» ← «➕ إضافة معلم»: الاسم والجوال والوظيفة والحلقات. يُنشأ له حساب دخول تلقائياً: اسم المستخدم رقم جواله، وكلمة المرور 1234.",
    go: "teachers",
  },
  {
    t: "الوظائف",
    k: "وظيفه وظائف مسمي وظيفي اضافه حذف",
    a: "قائمة الوظائف في «الإعدادات» ← «👥 وظائف الموظفين»: تضيف منها وظيفة جديدة أو تحذف غير المستخدمة. وتختار وظيفة كل شخص من نافذة تعديله، وتظهر في المسير.",
    go: "settings",
  },
  {
    t: "كلمة مرور معلم",
    k: "كلمه مرور سر رقم سري معلم نسي تغيير",
    a: "من «إدارة المَجْمَع» ← «المعلمون» ← زر تعديل المعلم ← خانة «🔑 الرقم السري للمعلم».\nوكلمات مرور الطلاب من «إدارة الحسابات».",
    go: "teachers",
  },
  {
    t: "تحضير المعلمين",
    k: "تحضير حضور غياب استئذان معلم معلمين موظفين حضور الكل",
    a: "من «إدارة المَجْمَع» ← «المعلمون» ← «📋 متابعة تحضير المعلمين اليومي»: اختر التاريخ، ثم حالة كل شخص، أو أحد الأزرار: «حضور الكل»، «غياب الكل»، «استئذان الكل»، «إلغاء التحديد» (تُغيّر حالة الجميع بعد التأكيد).",
    go: "tatt",
  },
  {
    t: "الأيام الإضافية والجمعة",
    k: "يوم ايام اضافي اضافيه جمعه سبت اعتماد زياده لم يحسب يضيف",
    a: "من ديسمبر 2026: لكل شخص عدد أيام دوام في الأسبوع. ما يحضره زيادة على عدده في الأسبوع (كالجمعة لمن أكمل أيامه) يُسجَّل حضوراً، لكنه لا يُدفع إلا إذا اعتمدته.\nتعتمده من «مسير الرواتب» ← زر «للاعتماد» في خانة «الأيام الإضافية»، أو بالضغط على عبارة «يوم إضافي» تحت حالته في تحضير المعلمين.",
    go: "payroll",
  },
  {
    t: "مسير الرواتب",
    k: "مسير رواتب راتب مكافاه اساسيه خصم زياده مستحق",
    a: "من «التقارير المالية» ← «🧾 مسير الرواتب»:\n• أيام الدوام في الأسبوع من 1 إلى 7 (ومن يداوم يوماً واحداً تختار يومه).\n• المكافأة الأساسية تكتبها مرة وتنتقل للأشهر التالية.\n• المستحق = اليومي × (أيام الحضور + الأيام الإضافية المعتمدة) + الزيادة − الخصم.\n• الغياب والاستئذان لا يُدفع لهما.",
    go: "payroll",
  },
  {
    t: "يوم دوام واحد",
    k: "يوم واحد محدد اسبوع اختيار اليوم",
    a: "في «مسير الرواتب» اختر «يوم واحد» في أيام الدوام، فتظهر بجانبها قائمة اليوم (الأحد... السبت). يُحسب حضوره في ذلك اليوم فقط، وأي يوم غيره يحتاج اعتمادك.",
    go: "payroll",
  },
  {
    t: "مسير النساء",
    k: "مسير نساء معلمات دار مديره",
    a: "من «مسير الرواتب» ← زر «👩 مسير النساء»: تعدّل فيه مثل مسير الرجال، ويُحفظ مباشرة في برنامج النساء، والمديرة هناك تعدّله أيضاً.",
    go: "payroll",
  },
  {
    t: "تحضير الطلاب",
    k: "تحضير حضور غياب طلاب طالب الكل غائب",
    a: "من صفحة «التحضير»: اختر الحلقة والتاريخ ثم حالة كل طالب، وفيها زر «الكل غائب». ويحضّر المعلم طلابه أيضاً من صفحة «التسميع».",
    go: "att",
  },
  {
    t: "التسميع",
    k: "تسميع رصد درس حفظ مراجعه تلاوه مقرر اعتماد",
    a: "من «التسميع»: اختر الحلقة، ثم افتح بطاقة الطالب: لكل قسم (الدرس الجديد، المراجعة، التلاوة) مقرر اليوم والتقدير ومقرر الغد، ثم زر الاعتماد.",
    go: "tasmeea",
  },
  {
    t: "المصحف (تجريبي)",
    k: "مصحف ايات ايه سوره تحديد قران",
    a: "في «التسميع» تحت كل «مقرر اليوم» زر «📖 من المصحف» (لك فقط حالياً): اضغط أول آية ثم آخر آية، ثم «اعتماد في الخانة»، وبعدها زر الاعتماد المعتاد. و«تكبير للطالب» يعرض الصفحة كبيرة.",
    go: "tasmeea",
  },
  {
    t: "كشف المرحليات",
    k: "كشف مرحليات مرحليه مرحله",
    a: "من صفحة «كشف المرحليات».",
    go: "kashf",
  },
  {
    t: "الاختبارات",
    k: "اختبار اختبارات درجه درجات امتحان",
    a: "من «الاختبارات» ← «إضافة اختبار»، ومنها الطباعة والتصدير.",
    go: "tests",
  },
  {
    t: "التميز الأسبوعي",
    k: "تميز متميز متميزين اسبوعي شاشه عرض كاس كؤوس ترتيب",
    a: "من «التميز الأسبوعي»: يُحسب التميز تلقائياً ويُعرض في شاشة العرض. و«🔄 إعادة الضبط التلقائي» يعيد ترتيب الطلاب.",
    go: "screen",
  },
  {
    t: "التقارير",
    k: "تقرير تقارير طباعه شامل انجاز",
    a: "من «التقارير»: إنجاز الحلقة اليومي، تقرير الطالب، بداية ونهاية المقرر، التقرير الشامل، التميز الأسبوعي، كشف المرحليات، الاختبارات، والتقرير المالي.",
    go: "reports",
  },
  {
    t: "الإيرادات والمصروفات",
    k: "مالي ماليه ايرادات مصروفات مصروف دخل",
    a: "من «التقارير المالية» ← «التقارير المالية» (الإيرادات والمصروفات).",
    go: "finance",
  },
  {
    t: "الرسائل والإشعارات",
    k: "رساله رسائل اشعار اشعارات ارسال تنبيه",
    a: "من «الإشعارات والرسائل» ← «💬 إرسال رسالة / إشعار جديد».",
    go: "notif",
  },
  {
    t: "الحسابات",
    k: "حساب حسابات ايقاف موقوف دخول كلمه مرور طالب ولي امر",
    a: "من «إدارة الحسابات»: كلمات المرور وإيقاف الحسابات. يدخل الطالب أو ولي أمره برقم هويته وكلمة المرور (الافتراضية 1111).",
    go: "accounts",
  },
  {
    t: "تحديث كل الأجهزة",
    k: "تحديث اجهزه جهاز نسخه جديده رفع",
    a: "بعد رفع أي تحديث: «الإعدادات» ← «📢 تحديث كل الأجهزة الآن» (بعد نحو نصف ساعة من الرفع).",
    go: "settings",
  },
  {
    t: "النسخة الاحتياطية",
    k: "نسخه احتياطيه حفظ تنزيل backup",
    a: "من «الإعدادات» ← «💾 تنزيل نسخة احتياطية (Excel)»، متاحة مرة كل أسبوعين.",
    go: "settings",
  },
  {
    t: "هوية المنصة والألوان",
    k: "هويه الوان لون تصميم شكل ثيم الهدى",
    a: "من «الإعدادات» ← هوية المنصة: اختر الهوية (مثل «الهدى الجديد») ثم «💾 حفظ الهوية لجميع المستخدمين».",
    go: "settings",
  },
  {
    t: "نطاق تحضير المعلم",
    k: "موقع نطاق مسافه خريطه تحضير ذاتي جغرافي",
    a: "من «الإعدادات» ← إعدادات المَجْمَع: الموقع والمسافة المسموحة، فلا يحضّر المعلم نفسه إلا داخلها.",
    go: "settings",
  },
  {
    t: "التسميع عن بعد",
    k: "عن بعد غرفه اتصال صوت",
    a: "من «التسميع عن بعد» (تجريبي لك): لكل حلقة رابط غرفة ثابت.",
    go: "remote",
  },
  {
    t: "الطباعة والتصدير",
    k: "طباعه اطبع excel اكسل pdf تصدير تنزيل",
    a: "أغلب الجداول فيها أزرار «🖨️ طباعة» و«📤 تصدير Excel» و«📄 تنزيل PDF» أعلى الجدول.",
  },
];

// أسئلة الأرقام من بيانات هذا الجهاز
function assistantToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const ASSISTANT_DATA = [
  {
    t: "كم عدد الطلاب؟",
    k: "كم عدد طلاب الطلاب",
    f: () => {
      const st = window.appStore?.students || [];
      const active = st.filter((s) => s.status === "active").length;
      const pending = st.filter((s) => s.status === "pending").length;
      return `الطلاب الحاليون: ${active}.` + (pending ? `\nطلبات تسجيل تنتظر: ${pending}.` : "");
    },
    go: "students",
  },
  {
    t: "كم عدد المعلمين؟",
    k: "كم عدد معلمين المعلمين موظفين",
    f: () => {
      const all = window.appStore?.teachers || [];
      const t = all.filter((x) => x.status !== "suspended");
      const by = new Map();
      t.forEach((x) => {
        const r = getTeacherJobRole(x);
        by.set(r, (by.get(r) || 0) + 1);
      });
      return (
        `الموظفون: ${t.length}` +
        (by.size ? ` (${[...by].map(([r, n]) => `${r} ${n}`).join("، ")})` : "") +
        "." +
        (all.length - t.length ? `\nوالموقوفون: ${all.length - t.length}.` : "")
      );
    },
    go: "teachers",
  },
  {
    t: "كم عدد الحلقات؟",
    k: "كم عدد حلقات الحلقات",
    f: () => `الحلقات: ${(window.appStore?.circles || []).length}.`,
    go: "circles",
  },
  {
    t: "من لم يُحضَّر من المعلمين اليوم؟",
    k: "من لم يحضر معلمين المعلمين اليوم تحضير غير محضر",
    f: () => {
      const today = assistantToday();
      const recs = window.appStore?.teacherAttendance || [];
      const list = (window.appStore?.teachers || []).filter(
        (t) =>
          t.status !== "suspended" &&
          !recs.some((a) => a.teacherId === t.id && a.date === today && a.status),
      );
      if (!list.length) return "✅ كل المعلمين لهم حالة مسجلة اليوم.";
      return `لم تُسجَّل حالة اليوم لـ (${list.length}):\n• ${list
        .slice(0, 15)
        .map((t) => t.name)
        .join("\n• ")}${list.length > 15 ? "\n• ..." : ""}`;
    },
    go: "tatt",
  },
  {
    t: "كم طالباً غائباً اليوم؟",
    k: "غائب غائبين غياب الطلاب اليوم كم",
    f: () => {
      const today = assistantToday();
      const att = (window.appStore?.attendance || []).filter((a) => a.date === today);
      const absent = att.filter((a) => a.status === "absent").length;
      const present = att.filter(
        (a) => a.status === "present" || a.status === "late",
      ).length;
      return `اليوم: حاضر ${present}، غائب ${absent} (من المسجَّل على هذا الجهاز).`;
    },
    go: "att",
  },
  {
    t: "كم تسميعاً رُصد اليوم؟",
    k: "كم تسميع رصد اليوم سمع",
    f: () => {
      const today = assistantToday();
      const n = (window.appStore?.tasmeea || []).filter(
        (r) =>
          r.date === today &&
          (typeof isTasmeeaRecordRecited !== "function" ||
            isTasmeeaRecordRecited(r)),
      ).length;
      return `رُصد تسميع (${n}) طالباً اليوم.`;
    },
    go: "tasmeea",
  },
  {
    t: "هل توجد أيام إضافية تنتظر الاعتماد؟",
    k: "ايام اضافيه تنتظر اعتماد معلقه هذا الشهر",
    f: () => {
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      if (!isPayrollV2Month(month)) return "لا يوجد.";
      const dn = window.appStore?.settings?.directorName || "المدير";
      const people = [
        { id: "admin_main", name: dn },
        ...(window.appStore?.teachers || []).filter((t) => t.status !== "suspended"),
      ];
      const lines = [];
      people.forEach((p) => {
        const row = computePayrollRowV2(p.id, month, getPayrollRecord(p.id, month));
        if (row.extraPendingDates.length)
          lines.push(`${p.name}: ${row.extraPendingDates.length}`);
      });
      return lines.length
        ? `أيام إضافية تنتظر اعتمادك هذا الشهر:\n• ${lines.join("\n• ")}`
        : "✅ لا توجد أيام إضافية تنتظر الاعتماد هذا الشهر.";
    },
    go: "payroll",
  },
];

const ASSISTANT_STOP = new Set(
  "كيف ما ماذا هل في من الى الي على عن او و اريد ابي ابغي ابغى ممكن طريقه كيفيه اين وين لماذا ليش لو سمحت عندي اسوي اعمل اقدر يمكن هذا هذه ذلك التي الذي فيه به لي له مع ثم بعد قبل كل".split(
    " ",
  ),
);
function assistantNorm(t) {
  return String(t || "")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u064Aa-z0-9\s]/g, " ");
}
function assistantStem(w) {
  for (const pre of ["وال", "بال", "فال", "كال", "لل", "ال"])
    if (w.startsWith(pre) && w.length - pre.length >= 3) return w.slice(pre.length);
  if (w.startsWith("و") && w.length >= 5) return w.slice(1);
  return w;
}
function assistantTokens(t) {
  return assistantNorm(t)
    .split(/\s+/)
    .filter((w) => w && !ASSISTANT_STOP.has(w))
    .map(assistantStem)
    .filter((w) => w.length >= 2);
}
function assistantScore(qTokens, entry) {
  if (!entry._k)
    entry._k = assistantTokens(entry.k + " " + entry.t);
  let score = 0;
  qTokens.forEach((q) => {
    let best = 0;
    entry._k.forEach((k) => {
      if (q === k) best = Math.max(best, 2);
      else if (q.length >= 3 && k.length >= 3 && (k.includes(q) || q.includes(k)))
        best = Math.max(best, 1);
    });
    score += best;
  });
  return score;
}

function assistantEnsure() {
  if (!document.getElementById("assistant-style")) {
    const st = document.createElement("style");
    st.id = "assistant-style";
    st.textContent = `
#assistant-fab{position:fixed;left:16px;bottom:16px;z-index:9990;width:56px;height:56px;border-radius:50%;border:none;cursor:pointer;background:linear-gradient(135deg,#12808f,#0d5566);color:#fff;font-size:26px;box-shadow:0 8px 22px rgba(13,85,102,.35)}
#assistant-panel{position:fixed;left:16px;bottom:82px;z-index:9991;width:360px;max-width:calc(100vw - 32px);height:min(560px,calc(100vh - 120px));background:#fff;border-radius:18px;box-shadow:0 14px 40px rgba(13,37,54,.25);display:none;flex-direction:column;overflow:hidden;direction:rtl;font-family:inherit}
#assistant-panel.open{display:flex}
.as-head{display:flex;align-items:center;gap:8px;padding:12px 14px;background:linear-gradient(135deg,#12808f,#0d5566);color:#fff}
.as-head b{font-size:15px}.as-head small{opacity:.85;font-size:11.5px;display:block}
.as-head button{margin-inline-start:auto;background:rgba(255,255,255,.18);border:none;color:#fff;width:32px;height:32px;border-radius:10px;cursor:pointer;font-size:16px}
.as-body{flex:1;overflow:auto;padding:12px;background:#f6f8f9;display:flex;flex-direction:column;gap:8px}
.as-msg{max-width:88%;padding:9px 12px;border-radius:14px;white-space:pre-line;line-height:1.7;font-size:14px}
.as-bot{background:#fff;border:1px solid #e3eaec;align-self:flex-start;border-top-right-radius:4px}
.as-me{background:#0e6b7a;color:#fff;align-self:flex-end;border-top-left-radius:4px}
.as-go{display:inline-block;margin-top:6px;border:1.5px solid #0e6b7a;color:#0e6b7a;background:#fff;border-radius:10px;padding:3px 10px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.as-chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-top:1px solid #eef2f3;background:#fff}
.as-chips button{border:1px solid #d6e4e8;background:#f4f9fa;color:#0e4f5c;border-radius:999px;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer}
.as-form{display:flex;gap:6px;padding:10px 12px;border-top:1px solid #eef2f3;background:#fff}
.as-form input{flex:1;border:1px solid #d6e4e8;border-radius:12px;padding:9px 12px;font:inherit}
.as-form button{border:none;border-radius:12px;padding:0 14px;background:#0e6b7a;color:#fff;font:inherit;font-weight:800;cursor:pointer}
@media (max-width:992px){#assistant-fab{bottom:84px}#assistant-panel{bottom:150px;height:min(520px,calc(100vh - 180px))}}
@media print{#assistant-fab,#assistant-panel{display:none!important}}
`;
    document.head.appendChild(st);
  }
  let fab = document.getElementById("assistant-fab");
  if (!fab) {
    fab = document.createElement("button");
    fab.id = "assistant-fab";
    fab.type = "button";
    fab.title = "المساعد: اسألني عن أي شيء في البرنامج";
    fab.textContent = "💬";
    fab.onclick = () => toggleAssistantPanel();
    document.body.appendChild(fab);
  }
  let panel = document.getElementById("assistant-panel");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "assistant-panel";
    panel.innerHTML = `
      <div class="as-head"><span style="font-size:22px">🤖</span><div><b>المساعد</b><small>اسألني عن أي شيء في البرنامج</small></div><button type="button" title="إغلاق" onclick="toggleAssistantPanel(false)">✕</button></div>
      <div class="as-body" id="assistant-body"></div>
      <div class="as-chips" id="assistant-chips"></div>
      <form class="as-form" onsubmit="event.preventDefault(); assistantAsk(document.getElementById('assistant-input').value);">
        <input id="assistant-input" type="text" autocomplete="off" placeholder="اكتب سؤالك... مثل: كيف أضيف طالباً؟" />
        <button type="submit">إرسال</button>
      </form>`;
    document.body.appendChild(panel);
    assistantSay(
      "أهلاً بك 👋 أنا مساعد بسيط: أشرح لك أي شيء في البرنامج وآخذك لصفحته، وأجيبك عن أرقام اليوم. اكتب سؤالك أو اختر:",
    );
    assistantChips();
  }
  return { fab, panel };
}

// يظهر الزر للمدير فقط، ويختفي عند الخروج
window.ensureAssistantFab = function () {
  const isAdmin = window.currentUser?.role === window.ROLES?.ADMIN;
  if (!isAdmin) {
    document.getElementById("assistant-fab")?.remove();
    document.getElementById("assistant-panel")?.remove();
    return;
  }
  assistantEnsure();
};

window.toggleAssistantPanel = function (force) {
  const { panel } = assistantEnsure();
  const open = force === undefined ? !panel.classList.contains("open") : !!force;
  panel.classList.toggle("open", open);
  if (open) setTimeout(() => document.getElementById("assistant-input")?.focus(), 50);
};

function assistantChips(list) {
  const box = document.getElementById("assistant-chips");
  if (!box) return;
  const items = list || [
    "كيف أضيف طالباً؟",
    "تحضير المعلمين",
    "الأيام الإضافية والجمعة",
    "من لم يُحضَّر من المعلمين اليوم؟",
    "كم عدد الطلاب؟",
    "المصحف (تجريبي)",
  ];
  box.innerHTML = "";
  items.forEach((q) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = q;
    b.onclick = () => assistantAsk(q);
    box.appendChild(b);
  });
}

function assistantSay(text, goKey, mine) {
  const body = document.getElementById("assistant-body");
  if (!body) return;
  const div = document.createElement("div");
  div.className = "as-msg " + (mine ? "as-me" : "as-bot");
  div.textContent = text;
  if (goKey && ASSISTANT_GO[goKey]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "as-go";
    b.textContent = `↩ اذهب إلى «${ASSISTANT_GO[goKey][0]}»`;
    b.onclick = () => {
      try {
        ASSISTANT_GO[goKey][1]();
      } catch (e) {}
      if (window.innerWidth <= 992) toggleAssistantPanel(false);
    };
    div.appendChild(document.createElement("br"));
    div.appendChild(b);
  }
  body.appendChild(div);
  body.scrollTop = body.scrollHeight;
}

window.assistantAsk = function (q) {
  q = String(q || "").trim();
  const input = document.getElementById("assistant-input");
  if (input) input.value = "";
  if (!q) return;
  assistantSay(q, null, true);
  const tokens = assistantTokens(q);
  const askNumber = /(^|\s)(كم|عدد|من لم|هل توجد)/.test(assistantNorm(q));
  const scored = [...ASSISTANT_DATA.map((e) => ({ e, data: true })), ...ASSISTANT_KB.map((e) => ({ e }))]
    .map((x) => ({
      ...x,
      s: assistantScore(tokens, x.e) + (x.data && askNumber ? 1 : 0) + (x.e.t === q ? 5 : 0),
    }))
    .sort((a, b) => b.s - a.s);
  const best = scored[0];
  if (!best || best.s < 2) {
    assistantSay(
      "لم أفهم سؤالك تماماً 🙏 جرّب كلمات أخرى، أو اختر من هذه:",
    );
    const near = scored
      .filter((x) => x.s > 0)
      .slice(0, 4)
      .map((x) => x.e.t);
    assistantChips(near.length ? near : undefined);
    return;
  }
  let answer = "";
  try {
    answer = best.data ? best.e.f() : best.e.a;
  } catch (e) {
    answer = "تعذّر حساب ذلك الآن.";
  }
  assistantSay(answer, best.e.go);
  // اقتراحات قريبة
  const more = scored
    .slice(1)
    .filter((x) => x.s >= 2)
    .slice(0, 3)
    .map((x) => x.e.t);
  assistantChips(more.length ? more : undefined);
};

// ==========================================================================
// دفعة 2026-12-22 (3) (البنود 7 و8 و9 و10 من ملف المدير):
// - التحكم الكامل في التميز الأسبوعي: استعراض أي أسبوع، وحذف طالب أو إضافته يدوياً،
//   واختيار الأسبوع الذي تعرضه الشاشة.
// - إظهار أقسام الشاشة أو إخفاؤها.
// - الاختبارات في الشاشة بشكل التميز (كل حلقة وحدها).
// - سجل الكؤوس لكل أسبوع (لتقرير التميز والتقرير الشامل).
// كلها تُحفظ في مستند الشاشة نفسه (screenOrder/current_order) بالدمج، فلا يُمس أي حقل قديم.
// ==========================================================================

function tmzYmd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function tmzObj(v) {
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

// أيام الأحد إلى الأربعاء لأسبوع برقمه (الأسبوع 1 يبدأ الأحد 30 أغسطس 2026)
window.getTamayuzWeekDaysByNum = function (n) {
  const sunday = new Date(TAMAYUZ_WEEK_EPOCH_SUNDAY);
  sunday.setDate(sunday.getDate() + (n - 1) * 7);
  const days = [];
  for (let i = 0; i < 4; i++) {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    days.push(tmzYmd(d));
  }
  return days;
};

function tmzTodayWeekNum() {
  return Math.max(1, getStudyWeekNumber(tmzYmd(new Date())) || 1);
}

// الأسبوع الذي تعرضه الشاشة تلقائياً: آخر أسبوع (أحد-أربعاء) انتهى
function tmzAutoScreenWeekNum() {
  const now = new Date();
  const daysSinceWednesday = (now.getDay() - 3 + 7) % 7 || 7;
  const sunday = new Date(now);
  sunday.setDate(now.getDate() - daysSinceWednesday - 3);
  return Math.max(1, getStudyWeekNumber(tmzYmd(sunday)) || 1);
}

window.getScreenFixedWeekNum = function () {
  const n = parseInt(window.appStore?.screenTamayuzWeek, 10);
  return n >= 1 ? n : 0;
};

window.getScreenWeekNum = function () {
  return getScreenFixedWeekNum() || tmzAutoScreenWeekNum();
};

// تُستدعى أول getSundayToWednesdayDatesForWeek: أسبوع برقمه (wk_N)، أو أي أسبوع سابق (w_N)،
// أو أسبوع الشاشة إن ثبّته المدير. غير ذلك يبقى الحساب القديم كما هو
window.resolveTamayuzWeekOption = function (opt) {
  const s = String(opt || "");
  if (s === "screen_cycle") {
    const fixed = getScreenFixedWeekNum();
    return fixed ? getTamayuzWeekDaysByNum(fixed) : null;
  }
  let m = /^wk_(\d+)$/.exec(s);
  if (m) return getTamayuzWeekDaysByNum(Math.max(1, parseInt(m[1], 10)));
  m = /^w_(\d+)$/.exec(s);
  if (m) {
    const off = parseInt(m[1], 10);
    const now = new Date();
    const sunday = new Date(now);
    sunday.setDate(now.getDate() - now.getDay() - off * 7);
    const days = [];
    for (let i = 0; i < 4; i++) {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + i);
      days.push(tmzYmd(d));
    }
    return days;
  }
  return null;
};

// تعديلات المدير اليدوية لكل أسبوع: { "أحد الأسبوع": { add: [...], remove: [...] } }
function tmzWeekOverride(sundayKey) {
  const w = tmzObj(window.appStore?.tamayuzOverrides)[sundayKey];
  return {
    add: Array.isArray(w?.add) ? w.add.map(String) : [],
    remove: Array.isArray(w?.remove) ? w.remove.map(String) : [],
  };
}

window.getTamayuzOverrideForKey = function (studentId, sundayKey) {
  if (!sundayKey) return null;
  const ov = tmzWeekOverride(sundayKey);
  const sid = String(studentId);
  if (ov.remove.includes(sid)) return false;
  if (ov.add.includes(sid)) return true;
  return null;
};

// فهرس الحضور والتسميع (يُبنى مرة واحدة لكل عملية حساب كبيرة ثم يُترك، فلا يبقى قديماً)
let __tmzActiveIdx = null;
function buildTmzIndex() {
  const A = new Map();
  const T = new Map();
  (window.appStore?.attendance || []).forEach((a) => {
    if (!a || !a.date) return;
    const k = a.studentId + "|" + a.date;
    if (!A.has(k)) A.set(k, a);
  });
  (window.appStore?.tasmeea || []).forEach((t) => {
    if (!t || !t.date) return;
    const k = t.studentId + "|" + t.date;
    if (!T.has(k)) T.set(k, t);
  });
  return { A, T };
}

window.withTamayuzIndex = function (fn) {
  if (__tmzActiveIdx) return fn();
  __tmzActiveIdx = buildTmzIndex();
  try {
    return fn();
  } finally {
    __tmzActiveIdx = null;
  }
};

function tmzGet(kind, studentId, day) {
  if (__tmzActiveIdx) return __tmzActiveIdx[kind].get(studentId + "|" + day);
  const list =
    kind === "A"
      ? window.appStore?.attendance || []
      : window.appStore?.tasmeea || [];
  return list.find((x) => x.studentId === studentId && x.date === day);
}

function tmzCleanMumtazOrEmpty(r) {
  if (!r) return true;
  const clean = String(r).trim();
  if (clean === "" || clean === "—" || clean === "-" || clean === "لا يوجد")
    return true;
  return clean.includes("ممتاز");
}

// نفس شروط التميز السابقة حرفياً: حضور الأيام الأربعة (المتأخر حاضر) وسجل تسميع لكل يوم وكل
// تقديراته ممتاز أو فارغة، والحلقة غير مستثناة من التميز
window.computeTamayuzForDays = function (studentId, days) {
  if (
    typeof window.isStudentTamayuzExcluded === "function" &&
    window.isStudentTamayuzExcluded(studentId)
  )
    return false;
  if (!days || days.length !== 4) return false;
  for (const day of days) {
    const att = tmzGet("A", studentId, day);
    if (!att || (att.status !== "present" && att.status !== "late"))
      return false;
    const tasm = tmzGet("T", studentId, day);
    if (!tasm) return false;
    if (
      !tmzCleanMumtazOrEmpty(tasm.hifzRating) ||
      !tmzCleanMumtazOrEmpty(tasm.murajaaRating) ||
      !tmzCleanMumtazOrEmpty(tasm.tilawaRating) ||
      !tmzCleanMumtazOrEmpty(tasm.rating)
    )
      return false;
  }
  return true;
};

// الحكم النهائي لأسبوع: تعديل المدير اليدوي أولاً، ثم الحساب التلقائي
window.tamayuzWeekCheck = function (studentId, weekOption) {
  const days = getSundayToWednesdayDatesForWeek(weekOption);
  const ov = getTamayuzOverrideForKey(studentId, days && days[0]);
  if (ov !== null) return ov;
  return computeTamayuzForDays(studentId, days);
};

window.isStudentTamayuzInWeekNum = function (studentId, n) {
  const days = getTamayuzWeekDaysByNum(n);
  const ov = getTamayuzOverrideForKey(studentId, days[0]);
  if (ov !== null) return ov;
  return computeTamayuzForDays(studentId, days);
};

// حساب المتميزين بفهرس واحد لكل استدعاء (أسرع بكثير، والنتيجة نفسها)
(function () {
  const orig = window.getQualifyingTamayuzStudents;
  if (typeof orig !== "function") return;
  window.getQualifyingTamayuzStudents = function (weekOption) {
    return withTamayuzIndex(() => orig(weekOption));
  };
})();

// --- الكؤوس لكل أسبوع ---
function tmzTrophyByWeek() {
  return tmzObj(window.appStore?.trophyByWeek);
}

// كؤوس أسبوع الشاشة: المحفوظة لذلك الأسبوع، وإلا القائمة القديمة كما كانت
window.getScreenTrophyIds = function () {
  const key = getScreenTamayuzWeekKey();
  const map = tmzTrophyByWeek();
  if (key && Array.isArray(map[key])) return map[key].slice();
  // بعد أول كأس يُسجَّل بالأسبوع: كل أسبوع يبدأ بلا كأس (مثل المركز الأول)، وقبلها تبقى
  // القائمة القديمة كما كانت حتى لا تختفي كؤوس الأسبوع الحالي بعد التحديث
  if (Object.keys(map).length) return [];
  return (window.appStore?.trophyStudentIds || []).slice();
};

window.setTrophyStudent = function (studentId) {
  if (!window.currentUser || window.currentUser.role !== window.ROLES.ADMIN)
    return;
  const key = getScreenTamayuzWeekKey();
  const current = new Set(getScreenTrophyIds());
  if (current.has(studentId)) current.delete(studentId);
  else current.add(studentId);
  const ids = Array.from(current);
  window.appStore.trophyStudentIds = ids;
  window.appStore.trophyByWeek = { ...tmzTrophyByWeek() };
  if (key) window.appStore.trophyByWeek[key] = ids;

  if (typeof saveToCloud === "function") {
    const payload = {
      order: [...(window.appStore.screenOrder || [])],
      trophyStudentIds: ids,
    };
    if (key) payload.trophyByWeek = { [key]: ids };
    saveToCloud("screenOrder", "current_order", payload);
  }
  if (typeof saveLocalStore === "function") saveLocalStore();
  renderScreenView();
};

// عدد كؤوس طالب في أسابيع من..إلى (يبدأ العدّ من هذا التحديث، فالكؤوس القديمة غير محفوظة)
window.countStudentTrophies = function (studentId, fromWeek, toWeek) {
  const map = tmzTrophyByWeek();
  const sid = String(studentId);
  let count = 0;
  Object.keys(map).forEach((key) => {
    const n = getStudyWeekNumber(key);
    if (n === null || n < fromWeek || n > toWeek) return;
    if (Array.isArray(map[key]) && map[key].map(String).includes(sid)) count++;
  });
  return count;
};

// --- أقسام الشاشة ---
window.getScreenSlidesConfig = function () {
  const s = tmzObj(window.appStore?.screenSlides);
  return {
    tamayuz: s.tamayuz !== false,
    tests: s.tests !== false,
    topcompleted: s.topcompleted !== false,
    stats: s.stats !== false,
  };
};

window.getScreenWeekTests = function () {
  const n = getScreenWeekNum();
  return (window.appStore?.tests || []).filter((t) => {
    const w = getStudyWeekNumber(t && t.date);
    return w !== null && w === n;
  });
};

window.buildScreenSlideList = function (qualifyingStudents) {
  const cfg = getScreenSlidesConfig();
  if (cfg.tests && typeof window.ensureScreenTestsLoaded === "function")
    window.ensureScreenTestsLoaded();
  const list = [];
  if (cfg.tamayuz && qualifyingStudents.length > 0) list.push("tamayuz");
  if (cfg.tests && getScreenWeekTests().length > 0) list.push("tests");
  if (cfg.stats) list.push("stats");
  if (cfg.topcompleted) list.push("topcompleted");
  if (!list.length) {
    if (cfg.tamayuz) list.push("tamayuz");
    else if (cfg.tests) list.push("tests");
    else list.push("stats");
  }
  return list;
};

function ensureScreenTestsStyles() {
  if (document.getElementById("screen-tests-styles")) return;
  const st = document.createElement("style");
  st.id = "screen-tests-styles";
  st.textContent = `
    .screen-test-row { display: flex; align-items: center; gap: 0.45rem; text-align: right; }
    .screen-test-row .st-name { flex: 1 1 0; min-width: 5.5em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .st-type { font-size: 0.82em; opacity: 0.85; white-space: nowrap; flex: 0 1 6em; min-width: 0; text-align: center; overflow: hidden; text-overflow: ellipsis; }
    .st-score { font-weight: 900; white-space: nowrap; flex: 0 0 2.6em; text-align: center; }
    .st-rating { font-size: 0.82em; font-weight: 800; white-space: nowrap; flex: 0 1 4.8em; min-width: 0; overflow: hidden; text-align: center; }
    .screen-tests-head { display: flex; align-items: center; gap: 0.45rem; font-size: 0.78em; font-weight: 800; opacity: 0.75; padding: 0 0.8rem 0.25rem; }
    .screen-tests-head .st-name { flex: 1 1 0; min-width: 5.5em; }
    .screen-tests-head .st-type, .screen-tests-head .st-rating { font-size: 1em; opacity: 1; font-weight: 800; }
  `;
  document.head.appendChild(st);
}

// شريحة الاختبارات: كل حلقة في عمود، وفي كل صف الاسم والمرحلية والدرجة والتقدير (وإن ضاقت
// المساحة لكثرة الحلقات يُكتفى بالاسم والدرجة)
window.buildScreenTestsSlideHtml = function (shortName, honorific) {
  ensureScreenTestsStyles();
  const tests = getScreenWeekTests();
  const students = window.appStore?.students || [];
  const circles = window.appStore?.circles || [];
  const nameOf = (s) => (typeof shortName === "function" ? shortName(s) : s);
  const honorOf = (c) => (typeof honorific === "function" ? honorific(c) : "");
  const weekLabel =
    typeof getTamayuzDisplayWeekLabel === "function"
      ? getTamayuzDisplayWeekLabel()
      : "";

  const head = `
    <div class="screen-board-header">
      <img src="report_logo_right.png" alt="شعار المَجْمَع" />
      <div class="screen-board-title">
        <h2>الاختبارات</h2>
        <p>نتائج اختبارات المرحليات في الحلقات</p>
        <p class="screen-board-period">${weekLabel}</p>
      </div>
      <img src="report_logo_left.png" alt="شعار المَجْمَع" />
    </div>`;
  const foot = `
    <div class="screen-board-footer">
      <span style="color: var(--primary-teal);">الشاشة الالكترونية للمَجْمَع</span>
      <span>إدارة المَجْمَع القرآني</span>
    </div>`;

  if (!tests.length) {
    return `
      <div class="screen-board"><div class="screen-board-rail"></div><div class="screen-board-body">
        ${head}
        <p class="text-muted" style="text-align:center; font-size:1.2rem; padding:2rem 0;">لا توجد اختبارات مسجلة لهذا الأسبوع</p>
        ${foot}
      </div></div>`;
  }

  const groups = {};
  tests.forEach((t) => {
    const stu = students.find((s) => s.id === t.studentId);
    if (!stu) return;
    const cid = t.circleId || stu.circleId || "_none";
    if (!groups[cid]) {
      const c = circles.find((x) => x.id === cid);
      groups[cid] = { cid, name: c ? c.name : "—", rows: [] };
    }
    groups[cid].rows.push({ stu, t });
  });
  const ordered = circles.map((c) => groups[c.id]).filter(Boolean);
  Object.keys(groups).forEach((cid) => {
    if (!ordered.includes(groups[cid])) ordered.push(groups[cid]);
  });
  const compact = ordered.length > 3;
  const scoreNum = (v) => {
    const n = parseFloat(String(v || "").replace(/[^\d.]/g, ""));
    return isNaN(n) ? -1 : n;
  };

  const cols = ordered
    .map((g, gIdx) => {
      const pillClass = gIdx % 2 === 0 ? "gray" : "tan";
      const rows = g.rows
        .slice()
        .sort(
          (a, b) =>
            scoreNum(b.t.score) - scoreNum(a.t.score) ||
            String(a.stu.name || "").localeCompare(String(b.stu.name || ""), "ar"),
        )
        .map(
          ({ stu, t }) => `
          <div class="screen-pill ${pillClass} screen-test-row">
            <span class="st-name">${escapeHtml(nameOf(stu.name))}</span>
            ${compact ? "" : `<span class="st-type">${escapeHtml(t.type || "—")}</span>`}
            <span class="st-score">${escapeHtml(t.score || "—")}</span>
            ${compact ? "" : `<span class="st-rating">${escapeHtml(t.rating || "")}</span>`}
          </div>`,
        )
        .join("");
      const colHead = compact
        ? `<div class="screen-tests-head"><span class="st-name">الاسم</span><span class="st-score">الدرجة</span></div>`
        : `<div class="screen-tests-head"><span class="st-name">الاسم</span><span class="st-type">المرحلية</span><span class="st-score">الدرجة</span><span class="st-rating">التقدير</span></div>`;
      return `
        <div class="screen-circle-col">
          <div class="screen-circle-title">${escapeHtml(g.name)} ${honorOf(g.name)}</div>
          ${colHead}
          ${rows}
        </div>`;
    })
    .join("");

  return `
    <div class="screen-board"><div class="screen-board-rail"></div><div class="screen-board-body">
      ${head}
      <div class="screen-circle-cols tamayuz-cols" style="--tmz-cols: ${ordered.length <= 3 ? Math.max(1, ordered.length) : Math.ceil(ordered.length / 2)};">${cols}</div>
      ${foot}
    </div></div>`;
};

// --- بطاقة التحكم الكامل (للمدير في صفحة الشاشة) ---
function tmzSaveScreenDoc(payload) {
  if (typeof saveToCloud === "function")
    saveToCloud("screenOrder", "current_order", payload);
  if (typeof saveLocalStore === "function") saveLocalStore();
}

function tmzIsAdmin() {
  return Boolean(
    window.currentUser && window.currentUser.role === window.ROLES.ADMIN,
  );
}

window.setScreenSlideEnabled = function (key, on) {
  if (!tmzIsAdmin()) return;
  window.appStore.screenSlides = {
    ...tmzObj(window.appStore.screenSlides),
    [key]: Boolean(on),
  };
  tmzSaveScreenDoc({ screenSlides: { [key]: Boolean(on) } });
  renderScreenView();
};

window.setScreenTamayuzWeek = function (n) {
  if (!tmzIsAdmin()) return;
  const v = parseInt(n, 10) >= 1 ? parseInt(n, 10) : 0;
  window.appStore.screenTamayuzWeek = v;
  tmzSaveScreenDoc({ screenTamayuzWeek: v });
  renderScreenView();
};

window.selectTamayuzControlWeek = function (n) {
  window.__tmzCtlWeek = parseInt(n, 10) || tmzTodayWeekNum();
  renderTamayuzControlCard();
};

window.tmzOverrideAction = function (studentId, action) {
  if (!tmzIsAdmin()) return;
  const n = window.__tmzCtlWeek || getScreenWeekNum();
  const days = getTamayuzWeekDaysByNum(n);
  const key = days[0];
  const stu = (window.appStore?.students || []).find(
    (s) => String(s.id) === String(studentId),
  );
  if (!stu) return;
  if (
    action === "remove" &&
    !confirm(`حذف «${stu.name}» من متميزي الأسبوع ${n}؟`)
  )
    return;
  const sid = String(studentId);
  const ov = tmzWeekOverride(key);
  const auto = withTamayuzIndex(() => computeTamayuzForDays(stu.id, days));
  ov.add = ov.add.filter((x) => x !== sid);
  ov.remove = ov.remove.filter((x) => x !== sid);
  if (action === "remove" && auto) ov.remove.push(sid);
  if (action === "add" && !auto) ov.add.push(sid);
  window.appStore.tamayuzOverrides = {
    ...tmzObj(window.appStore.tamayuzOverrides),
    [key]: ov,
  };
  tmzSaveScreenDoc({ tamayuzOverrides: { [key]: ov } });
  renderScreenView();
  if (typeof renderTamayuzBoard === "function") renderTamayuzBoard();
};

window.tmzAddSelectedStudent = function () {
  const sel = document.getElementById("tmz-ctl-add-select");
  if (!sel || !sel.value) {
    alert("اختر الطالب أولاً.");
    return;
  }
  tmzOverrideAction(sel.value, "add");
};

window.renderTamayuzControlCard = function () {
  const screenView = document.getElementById("view-screen");
  let card = document.getElementById("tamayuz-control-card");
  if (!tmzIsAdmin() || !screenView) {
    if (card) card.style.display = "none";
    return;
  }
  if (!card) {
    card = document.createElement("div");
    card.id = "tamayuz-control-card";
    card.className = "card mt-3 no-print";
    const firstCard = screenView.querySelector(".card");
    if (firstCard) firstCard.after(card);
    else screenView.appendChild(card);
  }
  card.style.display = "";

  const todayWeek = tmzTodayWeekNum();
  const screenWeek = getScreenWeekNum();
  const fixed = getScreenFixedWeekNum();
  if (!window.__tmzCtlWeek) window.__tmzCtlWeek = screenWeek;
  const n = Math.min(Math.max(1, window.__tmzCtlWeek), Math.max(todayWeek, screenWeek));
  const days = getTamayuzWeekDaysByNum(n);
  const key = days[0];
  const ov = tmzWeekOverride(key);
  const cfg = getScreenSlidesConfig();
  const label = (w) =>
    typeof getStudyWeekLabel === "function" ? getStudyWeekLabel(w) : `الأسبوع ${w}`;

  let weekOpts = "";
  for (let w = Math.max(todayWeek, screenWeek); w >= 1; w--) {
    weekOpts += `<option value="${w}" ${w === n ? "selected" : ""}>${escapeHtml(label(w))}</option>`;
  }
  let screenOpts = `<option value="0" ${fixed ? "" : "selected"}>تلقائي (آخر أسبوع انتهى)</option>`;
  for (let w = Math.max(todayWeek, screenWeek); w >= 1; w--) {
    screenOpts += `<option value="${w}" ${fixed === w ? "selected" : ""}>${escapeHtml(label(w))}</option>`;
  }

  const active = (window.appStore?.students || []).filter(
    (s) => s.status === "active",
  );
  const circleName = (s) => {
    const c = (window.appStore?.circles || []).find((x) => x.id === s.circleId);
    return c ? c.name : "—";
  };
  const rows = [];
  const removed = [];
  withTamayuzIndex(() => {
    active.forEach((s) => {
      const auto = computeTamayuzForDays(s.id, days);
      const sid = String(s.id);
      if (ov.remove.includes(sid)) {
        if (auto) removed.push(s);
      } else if (auto) rows.push({ s, manual: false });
      else if (ov.add.includes(sid)) rows.push({ s, manual: true });
    });
  });
  rows.sort((a, b) =>
    String(a.s.name || "").localeCompare(String(b.s.name || ""), "ar"),
  );
  const inList = new Set(rows.map((r) => String(r.s.id)));
  const addOpts = active
    .filter((s) => !inList.has(String(s.id)))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"))
    .map(
      (s) =>
        `<option value="${escapeHtml(String(s.id))}">${escapeHtml(s.name)} — ${escapeHtml(circleName(s))}</option>`,
    )
    .join("");

  const chk = (k, text) =>
    `<label style="display:inline-flex; align-items:center; gap:0.3rem; font-weight:700; cursor:pointer;"><input type="checkbox" style="width:18px; height:18px;" ${cfg[k] ? "checked" : ""} onchange="setScreenSlideEnabled('${k}', this.checked)"> ${text}</label>`;

  const rowsHtml = rows.length
    ? rows
        .map(
          ({ s, manual }, i) => `
        <tr>
          <td style="text-align:center;">${i + 1}</td>
          <td style="font-weight:700;">${escapeHtml(s.name)}</td>
          <td>${escapeHtml(circleName(s))}</td>
          <td>${manual ? '<span class="badge badge-warning">➕ مضاف يدوياً</span>' : '<span class="badge badge-active">تلقائي (حقق الشروط)</span>'}</td>
          <td style="text-align:center;"><button class="btn btn-danger btn-sm" onclick="tmzOverrideAction('${escapeHtml(String(s.id))}', 'remove')">🗑️ حذف</button></td>
        </tr>`,
        )
        .join("")
    : `<tr><td colspan="5" class="text-center text-muted p-3">لا يوجد المتميزون في هذا الأسبوع</td></tr>`;

  const removedHtml = removed.length
    ? `<div style="margin-top:0.7rem; font-size:0.9rem;"><b>محذوفون يدوياً من هذا الأسبوع:</b> ${removed
        .map(
          (s) =>
            `<span style="display:inline-flex; align-items:center; gap:0.3rem; margin:0.2rem 0.4rem;">${escapeHtml(s.name)} <button class="btn btn-outline-brown btn-sm" onclick="tmzOverrideAction('${escapeHtml(String(s.id))}', 'restore')">↩️ إرجاع</button></span>`,
        )
        .join("")}</div>`
    : "";

  card.innerHTML = `
    <div class="card-header flex-between" style="flex-wrap:wrap; gap:0.5rem;">
      <h3 style="font-size: 1.1rem; font-weight: 800; margin: 0">🗓️ التحكم الكامل في التميز الأسبوعي</h3>
    </div>
    <div style="padding: 0.2rem 1rem 1rem; display:flex; flex-direction:column; gap:0.9rem;">
      <div style="display:flex; flex-wrap:wrap; gap:0.6rem 1.2rem; align-items:center;">
        <b>أقسام الشاشة:</b>
        ${chk("tamayuz", "المتميزون")}
        ${chk("tests", "الاختبارات")}
        ${chk("stats", "إحصائيات اليوم")}
        ${chk("topcompleted", "المنجزون أولاً")}
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center;">
        <b>الأسبوع الظاهر في الشاشة:</b>
        <select class="form-control" style="width:auto; min-width:240px;" onchange="setScreenTamayuzWeek(this.value)">${screenOpts}</select>
        <span class="text-muted" style="font-size:0.85rem;">${fixed ? "📌 مثبّت حتى تعيده إلى «تلقائي»" : `يعرض الآن: ${escapeHtml(label(screenWeek))}`}</span>
      </div>
      <div style="border-top:1px dashed #ddd; padding-top:0.8rem; display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center;">
        <b>استعراض أسبوع وتعديله:</b>
        <select class="form-control" style="width:auto; min-width:240px;" onchange="selectTamayuzControlWeek(this.value)">${weekOpts}</select>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead><tr><th style="width:45px; text-align:center;">م</th><th>الطالب</th><th>الحلقة</th><th>طريقة الدخول</th><th style="text-align:center;">إجراء</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      ${removedHtml}
      <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center;">
        <b>إضافة طالب لهذا الأسبوع:</b>
        <select id="tmz-ctl-add-select" class="form-control" style="width:auto; min-width:260px;"><option value="">— اختر —</option>${addOpts}</select>
        <button class="btn btn-primary btn-sm" onclick="tmzAddSelectedStudent()">➕ إضافة</button>
      </div>
    </div>`;
};
