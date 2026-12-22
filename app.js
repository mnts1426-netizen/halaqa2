/**
 * ==========================================================================
 * app.js - المحرك الرئيسي للنظام، الصلاحيات، التحقق الصارم بالرقم السري، وبوابة الطالب
 * ==========================================================================
 */

window.currentUser = null;

// المخزن العام الشامل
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
  circlesOrder: [],
  notifications: [],
  teacherLogs: [],
  trophyStudentId: null,
  trophyStudentIds: [],
  settings: null,
};

// الإعدادات الافتراضية المعتمدة للهوية واسم المدير ونطاق المسجد
window.DEFAULT_SETTINGS = {
  orgName: "مَجْمَع عبدالله بن مهدي القرآني",
  subTitle: "جامع الهدى",
  directorName: "صالح ال ناشع",
  logoNew: "logo12.jpeg",
  logoOld: "logo_transparent_1.png",
  logoLogin: "logo_transparent_2.png",
  headerFontSize: "13px",
  location: "",
  radius: 50,
};

// تعريف الأدوار والصلاحيات
window.ROLES = {
  ADMIN: "admin",
  TEACHER: "teacher",
  STUDENT: "student",
  SCREEN: "screen",
};

window.ROLE_PERMISSIONS = {
  admin: [
    "view-dashboard",
    "view-circles",
    "view-attendance",
    "view-tasmeea",
    "view-teacher-notes",
    "view-screen",
    "view-accounts",
    "view-tests",
    "view-reports",
    "view-remote-tasmeea",
    "view-finance",
    "view-notifications",
    "view-settings",
  ],
  teacher: [
    "view-dashboard",
    "view-tasmeea",
    "view-finance",
    "view-notifications",
  ],
  student: ["view-student-home", "view-student-lessons", "view-notifications"],
  screen: ["view-screen"],
};

document.addEventListener("DOMContentLoaded", () => {
  try {
    applyAppIdentity();
    syncHeaderDateTime();
  } catch (e) {
    console.warn("Init notice:", e);
  }

  // ربط نماذج تسجيل الدخول
  const loginForm = document.getElementById("login-form");
  if (loginForm) {
    loginForm.onsubmit = function (e) {
      if (e) e.preventDefault();
      return handleLoginFormSubmit(e);
    };
  }

  const studentLoginForm = document.getElementById("student-login-form");
  if (studentLoginForm) {
    studentLoginForm.onsubmit = function (e) {
      if (e) e.preventDefault();
      return handleStudentLoginFormSubmit(e);
    };
  }

  const btnLogout = document.getElementById("btn-logout");
  if (btnLogout) btnLogout.onclick = handleLogout;

  const sidebarToggle = document.getElementById("sidebar-toggle");
  if (sidebarToggle) {
    sidebarToggle.onclick = () => {
      document.querySelector(".sidebar")?.classList.toggle("mobile-open");
    };
  }

  document.querySelectorAll(".nav-link").forEach((link) => {
    link.onclick = function (e) {
      e.preventDefault();
      const targetView = this.getAttribute("data-target");
      if (targetView) navigateTo(targetView);
    };
  });

  try {
    updateCircleDropdowns();
  } catch (e) {
    console.warn(e);
  }

  detectPortalFromUrl();
  checkSavedSession();
});

// المتصفحات التي لا تدعم إخفاء النص بالنقاط: يرجع الحقل كلمة مرور عادية حتى لا يظهر مكشوفاً
document.addEventListener("DOMContentLoaded", () => {
  const canMask =
    window.CSS &&
    typeof CSS.supports === "function" &&
    CSS.supports("-webkit-text-security", "disc");
  if (!canMask) {
    document
      .querySelectorAll('input[data-masked-password="1"]')
      .forEach((el) => {
        el.type = "password";
      });
  }
});

// سؤال المتصفح "حفظ كلمة المرور؟" يظهر فقط بعد تغيير الشخص لكلمة مرور حسابه (المتصفحات
// الداعمة: Chrome وEdge)، وليس عند كل تسجيل دخول
window.offerBrowserToSavePassword = function (user, newPass) {
  try {
    if (!user || !newPass || !window.PasswordCredential || !navigator.credentials)
      return;
    const loginId = user.username || user.nationalId || user.phone;
    if (!loginId) return;
    navigator.credentials
      .store(
        new PasswordCredential({
          id: String(loginId),
          password: String(newPass),
          name: user.name || String(loginId),
        }),
      )
      .catch(() => {});
  } catch (e) {}
};

// محرك توثيق عمليات المعلمين في النظام
window.logTeacherActivity = function (
  action,
  details,
  teacherName,
  circleName,
) {
  if (!window.appStore.teacherLogs) window.appStore.teacherLogs = [];
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const timeStr = now.toLocaleTimeString("ar-SA", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const newLog = {
    id: "tlog_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
    action: action || "إجراء",
    details: details || "",
    teacherName:
      teacherName || (window.currentUser ? window.currentUser.name : "معلم"),
    circleName: circleName || "—",
    date: dateStr,
    time: timeStr,
    timestamp: Date.now(),
  };

  window.appStore.teacherLogs.unshift(newLog);
  if (window.appStore.teacherLogs.length > 100) {
    window.appStore.teacherLogs = window.appStore.teacherLogs.slice(0, 100);
  }

  if (typeof saveToCloud === "function") {
    saveToCloud("teacherLogs", newLog.id, newLog);
  }
  if (typeof saveLocalStore === "function") saveLocalStore();

  if (typeof renderTeacherLogsTable === "function") renderTeacherLogsTable();
};

// ==========================================================================
// حظر الحسابات الموقوفة: الطالب الموقوف (مؤرشف) أو طلب الالتحاق غير المقبول بعد، والمعلم
// الموقوف، لا يدخلون بأي طريقة (برقم الهوية أو الجوال أو اسم المستخدم)، ومن كان داخلاً
// منهم يُخرج عند فتح البرنامج أو بعد المزامنة التالية. المدير وحساب الشاشة لا يُحظران.
// ==========================================================================
const BLOCKED_ACCOUNT_STATUSES = ["archived", "suspended", "pending"];
function isBlockedAccountStatus(status) {
  return BLOCKED_ACCOUNT_STATUSES.includes(String(status || "").trim());
}

window.isAccountBlocked = function (sessionUser) {
  if (!sessionUser) return false;
  const role = sessionUser.role;
  if (role !== window.ROLES.STUDENT && role !== window.ROLES.TEACHER)
    return false;
  const users = window.appStore?.users || [];
  // حساب الدخول المرتبط: يُعدّ موقوفاً فقط إذا أوقفه المدير صراحةً (موقوف/مؤرشف) في كل نسخه.
  // حالة "قيد المراجعة" في حساب الدخول لا تمنع: الحسابات القديمة التي أُنشئت تلقائياً لطلبات
  // التحاق ثم قبلها المدير تبقى قادرة على الدخول، والمرجع في القبول هو سجل الطالب نفسه
  const userRecsBlocked = (ids) => {
    const recs = users.filter((u) => ids.includes(u.id));
    return (
      recs.length > 0 &&
      recs.every((u) =>
        ["archived", "suspended"].includes(String(u.status || "").trim()),
      )
    );
  };

  if (role === window.ROLES.STUDENT) {
    const student = (window.appStore?.students || []).find(
      (st) => st.id === sessionUser.id,
    );
    if (student && isBlockedAccountStatus(student.status)) return true;
    return userRecsBlocked([sessionUser.id]);
  }

  const teacher = (window.appStore?.teachers || []).find(
    (t) =>
      t.id === sessionUser.teacherId ||
      t.id === sessionUser.id ||
      (sessionUser.userId && t.userId === sessionUser.userId),
  );
  if (teacher && isBlockedAccountStatus(teacher.status)) return true;
  const ids = [sessionUser.userId, teacher && teacher.userId].filter(Boolean);
  return ids.length > 0 && userRecsBlocked(ids);
};

window.enforceBlockedAccountLogout = function () {
  const user = window.currentUser;
  if (user && window.isAccountBlocked(user)) {
    alert("⚠️ هذا الحساب موقوف حالياً. يرجى مراجعة إدارة المَجْمَع.");
    if (typeof handleLogout === "function") handleLogout();
    return true;
  }
  return false;
};

// دالة تسجيل الدخول الموحدة مع التحقق الصارم
window.handleLoginFormSubmit = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const userVal = (
    document.getElementById("login-username")?.value || ""
  ).trim();
  const passVal = (
    document.getElementById("login-password")?.value || ""
  ).trim();

  if (!userVal) {
    alert("يرجى إدخال اسم المستخدم أو رقم الهوية أو الجوال.");
    return false;
  }

  if (!passVal) {
    alert("يرجى إدخال الرقم السري لتسجيل الدخول.");
    return false;
  }

  const userLower = userVal.toLowerCase();

  // 1. حساب المدير الرئيسي
  if (
    userLower === "admin" ||
    userVal === "123456" ||
    userVal === "مدير" ||
    userVal === "المدير" ||
    userVal === "صالح ال ناشع"
  ) {
    // عند وجود أكثر من حساب مدير: يُختار الحساب المطابق لاسم المستخدم المكتوب أولاً، ثم الحساب
    // الرئيسي (123456)، ولا يُؤخذ أول حساب مدير في القائمة (قد يكون حساب مدير آخر)
    const adminCandidates = (window.appStore?.users || []).filter(
      (u) =>
        !u._localSeed &&
        (u.username === "123456" ||
          u.username === "admin" ||
          u.role === window.ROLES.ADMIN),
    );
    const adminUser =
      adminCandidates.find((u) => String(u.username) === userVal) ||
      adminCandidates.find((u) => u.username === "123456" || u.username === "admin") ||
      adminCandidates[0];

    // جهاز بياناته غير موثوقة (جديد أو جوال ولي أمر) أو لا يوجد فيه إلا الحساب الافتراضي:
    // يُتحقق من الحساب في الخادم نفسه، ولا يُقبل الرقم الافتراضي 1234
    if (
      typeof verifyPrivilegedLogin === "function" &&
      (!adminUser ||
        (typeof isFullDataTrusted === "function" && !isFullDataTrusted()))
    ) {
      verifyPrivilegedLogin("admin", userVal, passVal).then((res) => {
        if (res.ok) doLogin(res.user, false);
        else if (res.reason === "offline")
          alert(
            "📶 تعذّر التحقق من حساب المدير الآن. تأكد من اتصال الإنترنت ثم أعد المحاولة.",
          );
        else alert("❌ الرقم السري للمدير غير صحيح!");
      });
      return false;
    }
    if (!adminUser) {
      alert("❌ الرقم السري للمدير غير صحيح!");
      return false;
    }

    const expectedAdminPass = adminUser.pass || "1234";
    if (passVal !== expectedAdminPass) {
      alert("❌ الرقم السري للمدير غير صحيح!");
      return false;
    }

    doLogin(adminUser, false);
    return false;
  }

  // 2. حساب شاشة التميز الأسبوعي
  if (userVal === "121212") {
    const screenUser = (window.appStore?.users || []).find(
      (u) =>
        !u._localSeed &&
        u.username === "121212" &&
        u.role === window.ROLES.SCREEN,
    );

    if (
      typeof verifyPrivilegedLogin === "function" &&
      (!screenUser ||
        (typeof isFullDataTrusted === "function" && !isFullDataTrusted()))
    ) {
      verifyPrivilegedLogin("screen", userVal, passVal).then((res) => {
        if (res.ok) doLogin(res.user, false);
        else if (res.reason === "offline")
          alert(
            "📶 تعذّر التحقق من حساب الشاشة الآن. تأكد من اتصال الإنترنت ثم أعد المحاولة.",
          );
        else alert("❌ الرقم السري لشاشة التميز غير صحيح!");
      });
      return false;
    }
    if (!screenUser) {
      alert("❌ الرقم السري لشاشة التميز غير صحيح!");
      return false;
    }

    const expectedScreenPass = screenUser.pass || "1234";
    if (passVal !== expectedScreenPass) {
      alert("❌ الرقم السري لشاشة التميز غير صحيح!");
      return false;
    }

    doLogin(screenUser, false);
    return false;
  }

  // 3. حسابات المعلمين
  const teachers = window.appStore?.teachers || [];
  const foundTeacher = teachers.find(
    (t) =>
      t.phone === userVal ||
      t.name === userVal ||
      t.id === userVal ||
      (t.name && t.name.toLowerCase() === userLower),
  );

  if (foundTeacher) {
    if (
      foundTeacher.status === "suspended" ||
      window.isAccountBlocked({
        role: window.ROLES.TEACHER,
        id: foundTeacher.id,
        teacherId: foundTeacher.id,
        userId: foundTeacher.userId,
      })
    ) {
      alert("⚠️ هذا الحساب موقوف حالياً.");
      return false;
    }

    const teacherUserRec = (window.appStore?.users || []).find(
      (u) =>
        u.id === foundTeacher.userId ||
        u.id === foundTeacher.id ||
        u.username === foundTeacher.phone,
    );

    const expectedTeacherPass = teacherUserRec ? teacherUserRec.pass : "1234";
    if (passVal !== expectedTeacherPass) {
      alert("❌ الرقم السري للمعلم غير صحيح!");
      return false;
    }

    const teacherSessionUser = {
      id: foundTeacher.id,
      teacherId: foundTeacher.id,
      userId: foundTeacher.userId || foundTeacher.id,
      name: foundTeacher.name,
      phone: foundTeacher.phone,
      role: window.ROLES.TEACHER,
      isFinance: Boolean(foundTeacher.isFinance),
      photoURL: foundTeacher.photoURL || "",
      createdAt: foundTeacher.createdAt || Date.now(),
    };
    doLogin(teacherSessionUser, false);
    return false;
  }

  // 4. حسابات الطلاب (يُقرأ حساب الطالب من الخادم ثم يُقارن، والإخوة بجوال واحد يُميَّزون بكلمة المرور)
  const studentLoginFields = ["phone", "nationalId", "name", "id"];
  if (findStudentsByLoginId(userVal, studentLoginFields).length) {
    runStudentLogin(userVal, passVal, studentLoginFields, () => {
      // جهاز لم تكتمل فيه البيانات (مثل جوال ولي أمر): قد يكون الداخل معلماً رقمه يطابق جوال
      // طالب، فتُحمَّل البيانات أولاً ثم تُعاد المحاولة مرة واحدة
      if (
        typeof ensureFullDataThenRetry === "function" &&
        ensureFullDataThenRetry(() => handleLoginFormSubmit())
      )
        return;
      alert("❌ الرقم السري للطالب غير صحيح! (الرقم السري الافتراضي لمن لم يغيّره: 1111)");
    });
    return false;
  }

  // 5. حسابات المستخدمين العامة
  // الحساب الاحتياطي المحلي (1234) لا يُقبل من هنا أبداً، والمدير والشاشة لا يدخلان من هنا إلا
  // بالتحقق نفسه المستعمل في طريقهما (من الخادم إن لم تكن بيانات الجهاز كاملة وموثوقة)
  const users = window.appStore?.users || [];
  const foundUser = users.find(
    (u) =>
      u &&
      !u._localSeed &&
      (u.username === userVal || u.phone === userVal || u.id === userVal),
  );

  if (
    foundUser &&
    (foundUser.role === window.ROLES.ADMIN ||
      foundUser.role === window.ROLES.SCREEN)
  ) {
    const kind = foundUser.role === window.ROLES.ADMIN ? "admin" : "screen";
    const trusted =
      typeof isFullDataTrusted === "function" && isFullDataTrusted();
    if (trusted && foundUser.pass) {
      if (passVal !== String(foundUser.pass)) {
        alert("❌ الرقم السري غير صحيح!");
        return false;
      }
      doLogin(foundUser, false);
      return false;
    }
    if (typeof verifyPrivilegedLogin !== "function") {
      alert("❌ الرقم السري غير صحيح!");
      return false;
    }
    verifyPrivilegedLogin(kind, String(foundUser.username || ""), passVal).then(
      (res) => {
        if (res.ok) doLogin(res.user, false);
        else if (res.reason === "offline")
          alert(
            "📶 تعذّر التحقق من الحساب الآن. تأكد من اتصال الإنترنت ثم أعد المحاولة.",
          );
        else alert("❌ الرقم السري غير صحيح!");
      },
    );
    return false;
  }

  if (foundUser) {
    const expectedPass =
      foundUser.pass ||
      (foundUser.role === window.ROLES.STUDENT ? "1111" : "1234");
    if (passVal !== expectedPass) {
      alert("❌ الرقم السري غير صحيح!");
      return false;
    }
    // هذا المسار كان يُدخل أي حساب بلا فحص لحالته (فيدخل الطالب الموقوف عبر اسم المستخدم)
    if (
      (foundUser.role === window.ROLES.STUDENT ||
        foundUser.role === window.ROLES.TEACHER) &&
      (["archived", "suspended"].includes(
        String(foundUser.status || "").trim(),
      ) ||
        window.isAccountBlocked({
          ...foundUser,
          teacherId: foundUser.teacherId || foundUser.id,
          userId: foundUser.id,
        }))
    ) {
      alert("⚠️ هذا الحساب موقوف حالياً. يرجى مراجعة إدارة المَجْمَع.");
      return false;
    }
    doLogin(foundUser, false);
    return false;
  }

  // لم يُعثر عليه في بيانات الجهاز: ربما لم تكتمل بعد (جهاز جديد) - يُبحث عن الطالب في الخادم
  // مباشرة، أو تُنتظر مزامنة البيانات، ثم تُعاد المحاولة مرة واحدة
  if (
    typeof tryCloudStudentLookupThenRetry === "function" &&
    tryCloudStudentLookupThenRetry(userVal, () => handleLoginFormSubmit())
  )
    return false;
  if (
    typeof ensureFullDataThenRetry === "function" &&
    ensureFullDataThenRetry(() => handleLoginFormSubmit())
  )
    return false;

  alert(
    "⚠️ اسم المستخدم أو رقم الهوية غير مسجل بالنظام. يرجى مراجعة إدارة المَجْمَع.",
  );
  return false;
};

// دالة تسجيل دخول الطالب
window.handleStudentLoginFormSubmit = function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const identifier = (
    document.getElementById("stu-login-identifier")?.value || ""
  ).trim();
  const passVal = (
    document.getElementById("stu-login-password")?.value || ""
  ).trim();

  if (!identifier) {
    alert("يرجى إدخال رقم الهوية أو رقم الجوال.");
    return false;
  }

  if (!passVal) {
    alert("يرجى إدخال الرقم السري للطالب.");
    return false;
  }

  const portalLoginFields = ["phone", "nationalId", "name", "parentPhone"];
  if (findStudentsByLoginId(identifier, portalLoginFields).length) {
    runStudentLogin(identifier, passVal, portalLoginFields, () => {
      alert("❌ الرقم السري غير صحيح! (الرقم السري الافتراضي لمن لم يغيّره: 1111)");
    });
    return false;
  }

  if (
    typeof tryCloudStudentLookupThenRetry === "function" &&
    tryCloudStudentLookupThenRetry(identifier, () =>
      handleStudentLoginFormSubmit(),
    )
  )
    return false;

  alert(
    "⚠️ رقم الهوية أو الجوال غير مسجل بالنظام. يرجى مراجعة إدارة المَجْمَع.",
  );
  return false;
};

// عرض صورة الحساب الشخصية في الشريط الجانبي إن وُجدت، وإلا الحرف الأول من الاسم كافتراضي
window.updateSidebarUserAvatar = function (user) {
  const avatarEl = document.getElementById("current-user-avatar");
  if (!avatarEl) return;

  if (user && safeImageDataUrl(user.photoURL)) {
    avatarEl.innerHTML = `<img src="${escapeHtml(safeImageDataUrl(user.photoURL))}" alt="صورة الحساب" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`;
  } else {
    avatarEl.innerHTML = "";
    avatarEl.textContent = user && user.name ? user.name.charAt(0) : "ص";
  }
};

// تعديل بياناتي الشخصية (متاح للمدير والمعلم والطالب لأنفسهم): كلمة المرور والصورة
window._pendingMyProfilePhotoDataUrl = null;
window._pendingMyProfilePhotoRemoved = false;

window.openModalEditMyProfile = function () {
  const user = window.currentUser;
  if (!user) return;

  const passInput = document.getElementById("my-profile-password");
  if (passInput) passInput.value = "";

  window._pendingMyProfilePhotoDataUrl = null;
  window._pendingMyProfilePhotoRemoved = false;

  const fileInput = document.getElementById("my-profile-photo-file");
  const preview = document.getElementById("my-profile-photo-preview");
  const letter = document.getElementById("my-profile-photo-letter");
  const removeBtn = document.getElementById("btn-remove-my-profile-photo");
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

  openModal("modal-edit-my-profile");
};

window.previewMyProfilePhotoFile = async function (event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    alert("⚠️ يرجى اختيار ملف صورة صالح.");
    event.target.value = "";
    return;
  }

  try {
    const dataUrl = await resizeImageFileToDataUrl(file, 200, 0.75);
    window._pendingMyProfilePhotoDataUrl = dataUrl;
    window._pendingMyProfilePhotoRemoved = false;

    const preview = document.getElementById("my-profile-photo-preview");
    const letter = document.getElementById("my-profile-photo-letter");
    const removeBtn = document.getElementById("btn-remove-my-profile-photo");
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

window.removeMyProfilePhoto = function () {
  window._pendingMyProfilePhotoDataUrl = null;
  window._pendingMyProfilePhotoRemoved = true;

  const fileInput = document.getElementById("my-profile-photo-file");
  const preview = document.getElementById("my-profile-photo-preview");
  const letter = document.getElementById("my-profile-photo-letter");
  const removeBtn = document.getElementById("btn-remove-my-profile-photo");
  if (fileInput) fileInput.value = "";
  if (preview) {
    preview.src = "";
    preview.style.display = "none";
  }
  if (letter) letter.style.display = "flex";
  if (removeBtn) removeBtn.style.display = "none";
};

window.handleSaveMyProfile = async function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const user = window.currentUser;
  if (!user) return;

  let newPass = (
    document.getElementById("my-profile-password")?.value || ""
  ).trim();

  // الطالب: كلمة المرور الجديدة تُحفظ أولاً ولا يُعلن النجاح إلا بعد تأكيد الخادم
  const isStudentUser = user.role === window.ROLES.STUDENT;
  if (isStudentUser && newPass) {
    if (newPass.length < 4) {
      alert("⚠️ كلمة المرور ٤ أرقام أو حروف على الأقل.");
      return;
    }
    if (WEAK_STUDENT_PASSWORDS.includes(newPass)) {
      alert("⚠️ اختر كلمة مرور غير 1111 و1234.");
      return;
    }
    const submitBtn = document.querySelector(
      '#form-edit-my-profile button[type="submit"]',
    );
    if (submitBtn) submitBtn.disabled = true;
    let res;
    try {
      res = await saveStudentNewPassword(user, newPass);
    } catch (err) {
      res = { ok: false, reason: "failed" };
    }
    if (submitBtn) submitBtn.disabled = false;
    if (!res || !res.ok) {
      alert(studentPassSaveErrorText(res && res.reason));
      return;
    }
  }

  let newPhotoURL = user.photoURL;
  if (window._pendingMyProfilePhotoDataUrl) {
    newPhotoURL = window._pendingMyProfilePhotoDataUrl;
  } else if (window._pendingMyProfilePhotoRemoved) {
    newPhotoURL = null;
  }

  // (كان الشرط الأخير يطابق أي حساب بلا اسم مستخدم حين لا يكون للجلسة اسم مستخدم، كجلسة الطالب)
  const userRec = (window.appStore?.users || []).find(
    (u) =>
      u.id === user.id ||
      (user.userId && u.id === user.userId) ||
      (user.username && u.username === user.username),
  );

  // تُرسل الصورة وكلمة المرور فقط (لا السجل كاملاً): نسخة الجوال قد تكون قديمة فكانت تُرجع
  // أرشفة المدير للطالب أو نقله لحلقة أخرى. ولا يتغيّر ختم وقت النسخة المحلية حتى تصلها
  // تعديلات المدير الأحدث
  const partialOpts = { keepLocalStamp: true };
  if (userRec) {
    if (newPass && !isStudentUser) userRec.pass = newPass;
    userRec.photoURL = newPhotoURL || null;
    const userPatch = { id: userRec.id, photoURL: userRec.photoURL };
    if (newPass && !isStudentUser) userPatch.pass = newPass;
    if (typeof saveToCloud === "function")
      saveToCloud("users", userRec.id, userPatch, false, partialOpts);
  }

  if (user.role === window.ROLES.STUDENT) {
    const stu = (window.appStore?.students || []).find((s) => s.id === user.id);
    if (stu) {
      stu.photoURL = newPhotoURL || null;
      if (typeof saveToCloud === "function")
        saveToCloud(
          "students",
          stu.id,
          { id: stu.id, photoURL: stu.photoURL },
          false,
          partialOpts,
        );
    }
  } else if (user.role === window.ROLES.TEACHER) {
    const teach = (window.appStore?.teachers || []).find(
      (t) => t.id === user.teacherId || t.userId === user.id || t.id === user.id,
    );
    if (teach) {
      teach.photoURL = newPhotoURL || null;
      if (typeof saveToCloud === "function")
        saveToCloud(
          "teachers",
          teach.id,
          { id: teach.id, photoURL: teach.photoURL },
          false,
          partialOpts,
        );
    }
  }

  user.photoURL = newPhotoURL || null;
  if (newPass) user.pass = newPass;

  if (typeof saveLocalStore === "function") saveLocalStore();
  try {
    localStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
  } catch (err) {}

  if (typeof updateSidebarUserAvatar === "function")
    updateSidebarUserAvatar(user);
  if (
    user.role === window.ROLES.STUDENT &&
    typeof renderStudentData === "function"
  ) {
    renderStudentData();
  }

  window._pendingMyProfilePhotoDataUrl = null;
  window._pendingMyProfilePhotoRemoved = false;

  closeModal("modal-edit-my-profile");
  if (newPass) {
    const stuRec = isStudentUser
      ? (window.appStore?.students || []).find((s) => s.id === user.id)
      : null;
    offerBrowserToSavePassword(
      stuRec
        ? { ...user, username: stuRec.nationalId || stuRec.phone || user.phone }
        : user,
      newPass,
    );
  }
  alert("✅ تم حفظ تعديلات حسابك بنجاح!");
};

// دالة اعتماد الجلسة وتوثيق آخر دخول بشكل دائم ومؤقت الخروج بعد ساعتين
window.doLogin = function (user, isAutoSession = false) {
  if (!user) return;

  window.currentUser = user;

  // توثيق الطابع الزمني لآخر دخول للنظام وحفظه محلياً وسحابياً
  const now = new Date();
  const formattedDate = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`;
  const formattedTime = now.toLocaleTimeString("ar-SA", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const loginTimestampStr = `${formattedDate} (${formattedTime})`;

  if (user.role === window.ROLES.TEACHER) {
    const teacherObj = (window.appStore?.teachers || []).find(
      (t) => t.id === user.id || t.userId === user.id || t.phone === user.phone,
    );
    if (teacherObj) {
      teacherObj.lastLogin = loginTimestampStr;
      // يُرسل وقت آخر دخول فقط (وليس السجل كاملاً) حتى لا تُكتب نسخة الجهاز القديمة فوق تعديل
      // أحدث أجراه المدير على السجل نفسه
      if (typeof saveToCloud === "function")
        saveToCloud(
          "teachers",
          teacherObj.id,
          { id: teacherObj.id, lastLogin: loginTimestampStr },
          false,
          { keepLocalStamp: true },
        );
    }
    user.lastLogin = loginTimestampStr;

    if (!isAutoSession && typeof window.logTeacherActivity === "function") {
      window.logTeacherActivity(
        "تسجيل دخول",
        "تسجيل الدخول للنظام بنجاح",
        user.name,
        "—",
      );
    }
  } else if (user.role === window.ROLES.STUDENT) {
    const stuList = window.appStore?.students || [];
    const stuObj =
      stuList.find((s) => s.id === user.id) ||
      (user.username
        ? stuList.find((s) => s.nationalId && s.nationalId === user.username)
        : null);
    if (stuObj) {
      stuObj.lastLogin = loginTimestampStr;
      if (typeof saveToCloud === "function")
        saveToCloud(
          "students",
          stuObj.id,
          { id: stuObj.id, lastLogin: loginTimestampStr },
          false,
          { keepLocalStamp: true },
        );
    }
    user.lastLogin = loginTimestampStr;
  }

  const userRec = (window.appStore?.users || []).find(
    (u) =>
      u.id === user.id ||
      (user.userId && u.id === user.userId) ||
      (user.username && u.username === user.username),
  );
  if (userRec && !userRec._localSeed) {
    userRec.lastLogin = loginTimestampStr;
    if (typeof saveToCloud === "function")
      saveToCloud(
        "users",
        userRec.id,
        { id: userRec.id, lastLogin: loginTimestampStr },
        false,
        { keepLocalStamp: true },
      );
  }

  try {
    localStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
    if (!isAutoSession) {
      localStorage.setItem(SESSION_TIME_KEY, Date.now().toString());
    }
    if (typeof saveLocalStore === "function") saveLocalStore();
  } catch (e) {
    console.warn(e);
  }

  // لا خروج تلقائي بعد مدة (بقرار الإدارة): يبقى المستخدم داخلاً حتى يضغط "تسجيل الخروج"
  // بنفسه. على الأجهزة المشتركة يجب الضغط على "خروج" يدوياً
  if (window.autoLogoutTimer) clearTimeout(window.autoLogoutTimer);

  const loginView = document.getElementById("view-login");
  const stuLoginView = document.getElementById("view-student-login");
  const appContainer = document.getElementById("app-container");

  if (loginView) {
    loginView.classList.remove("active");
    loginView.style.display = "none";
  }
  if (stuLoginView) {
    stuLoginView.classList.remove("active");
    stuLoginView.style.display = "none";
  }
  if (appContainer) {
    appContainer.classList.remove("style-hidden");
    appContainer.style.display = "flex";
  }

  const nameEl = document.getElementById("current-user-name");
  const roleEl = document.getElementById("current-user-role");
  const avatarEl = document.getElementById("current-user-avatar");
  const welcomeEl = document.getElementById("welcome-message");

  if (nameEl) nameEl.textContent = user.name || "مستخدم";
  if (roleEl) {
    roleEl.textContent =
      user.role === window.ROLES.ADMIN
        ? "المدير"
        : user.role === window.ROLES.TEACHER
          ? "معلم"
          : user.role === window.ROLES.SCREEN
            ? "التميز الأسبوعي"
            : "طالب";
  }
  if (typeof updateSidebarUserAvatar === "function")
    updateSidebarUserAvatar(user);
  if (welcomeEl) welcomeEl.textContent = `مرحباً ${user.name || ""}`;

  try {
    syncHeaderDateTime();
    applyAppIdentity();
    updateCircleDropdowns();
  } catch (e) {
    console.warn(e);
  }

  adjustSidebarAndViewsForRole(user.role);

  // الطالب/ولي الأمر: تحميل بيانات الطالب فقط. المدير/المعلم: التحديث اللحظي بين الأجوال
  if (typeof startLiveUpdatesForUser === "function") startLiveUpdatesForUser(user);
  if (typeof updateDataLoadingOverlay === "function") updateDataLoadingOverlay();
  if (typeof updatePendingWritesIndicator === "function")
    updatePendingWritesIndicator();
  if (typeof applyMyLook === "function") applyMyLook();
  if (typeof scheduleForcedStudentPasswordCheck === "function")
    scheduleForcedStudentPasswordCheck(isAutoSession);
};

// حساب الشاشة: عند الدخول يُطلب ملء الشاشة فوراً (تنجح مباشرة بعد ضغط زر الدخول). وإن رفضها
// المتصفح (مثلاً عند إعادة فتح الصفحة بجلسة محفوظة) تُفعَّل عند أول نقرة أو ضغطة مفتاح.
// وبعد ذلك أي نقرة/لمسة على الشاشة تُخرج من الحساب وتعيد صفحة الدخول.
function startScreenAccountFullscreen() {
  const target = document.getElementById("mosque-screen-grid");
  if (!target) return;
  const request =
    target.requestFullscreen ||
    target.webkitRequestFullscreen ||
    target.msRequestFullscreen;

  const isScreenUser = () =>
    window.currentUser && window.currentUser.role === window.ROLES.SCREEN;

  window.__screenWantsFullscreen = !!request;
  // viaTap: محاولة ناتجة عن لمسة. إن رفضها المتصفح حتى مع اللمسة فملء الشاشة غير متاح على
  // هذا الجهاز، فتُصبح اللمسة التالية للخروج من الحساب كالمعتاد
  window.__screenTryEnter = (viaTap) => {
    if (!request || document.fullscreenElement || !isScreenUser()) return;
    const onFail = () => {
      window.__screenWantsFullscreen = !viaTap;
    };
    try {
      const result = request.call(target);
      if (result && typeof result.then === "function") {
        result
          .then(() => {
            // زر Esc في لوحة المفاتيح لا يُخرج من ملء الشاشة (حيث يدعم المتصفح ذلك)
            try {
              if (navigator.keyboard && navigator.keyboard.lock) {
                navigator.keyboard.lock(["Escape"]).catch(() => {});
              }
            } catch (e) {}
          })
          .catch(onFail);
      }
    } catch (e) {
      onFail();
    }
  };

  window.__screenTryEnter(false);

  if (window.__screenAccountBound) return;
  window.__screenAccountBound = true;

  document.addEventListener(
    "click",
    () => {
      if (!isScreenUser()) return;
      // أول نقرة بعد رفض المتصفح لملء الشاشة تُدخل ملء الشاشة فقط ولا تُخرج من الحساب
      if (!document.fullscreenElement && window.__screenWantsFullscreen) {
        window.__screenWantsFullscreen = false;
        window.__screenTryEnter(true);
        return;
      }
      if (
        document.fullscreenElement &&
        typeof exitScreenFullscreenIfActive === "function"
      ) {
        exitScreenFullscreenIfActive();
      }
      handleLogout();
    },
    true,
  );

  document.addEventListener(
    "keydown",
    () => {
      if (
        isScreenUser() &&
        !document.fullscreenElement &&
        window.__screenWantsFullscreen
      ) {
        window.__screenWantsFullscreen = false;
        window.__screenTryEnter(true);
      }
    },
    true,
  );

  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement) {
      window.__screenWantsFullscreen = false;
    } else if (isScreenUser()) {
      // خرجت الشاشة من ملء الشاشة بغير اللمسة (مثلاً من المتصفح نفسه): تبقى داخل الحساب،
      // واللمسة التالية تعيدها لملء الشاشة بدل الخروج من الحساب
      window.__screenWantsFullscreen = true;
    }
  });
}

// ضبط القائمة الجانبية وإتاحة التسميع كاملاً لمدير المَجْمَع
function adjustSidebarAndViewsForRole(role) {
  const adminNav = document.querySelector(".role-section-admin");
  const studentNav = document.querySelector(".role-section-student");
  const sidebar = document.querySelector(".sidebar");
  const mainContent = document.querySelector(".main-content");
  const topHeader = document.querySelector(".top-header");

  document.body.classList.toggle(
    "screen-only-mode",
    role === window.ROLES.SCREEN,
  );

  // خيارات القوائم الخاصة بالمدير (مثل التقرير المالي): تُخفى وتُعطَّل لغير المدير
  document.querySelectorAll("option.nav-admin-only").forEach((opt) => {
    const hide = role !== window.ROLES.ADMIN;
    opt.hidden = hide;
    opt.disabled = hide;
    if (hide && opt.selected && opt.parentElement) {
      opt.parentElement.selectedIndex = 0;
    }
  });

  if (role === window.ROLES.SCREEN) {
    // حساب الشاشة: لوحة التميز فقط بملء الشاشة بلا قائمة جانبية ولا ترويسة ولا أزرار
    if (adminNav) adminNav.style.display = "none";
    if (studentNav) studentNav.style.display = "none";
    if (sidebar) sidebar.style.display = "none";
    if (mainContent) mainContent.style.marginRight = "0";
    if (topHeader) topHeader.style.display = "none";

    const pwaBarScreen = document.getElementById("pwa-install-notify-bar");
    if (pwaBarScreen) pwaBarScreen.style.display = "none";

    navigateTo("view-screen");
    try {
      if (typeof renderScreenView === "function") renderScreenView();
    } catch (e) {
      console.warn(e);
    }
    startScreenAccountFullscreen();
    // الاستماع للتغييرات فقط (بدل مزامنة كاملة دورية) لتقليل القراءات
    if (typeof startScreenLiveSync === "function") startScreenLiveSync();
  } else if (role === window.ROLES.STUDENT) {
    if (sidebar) sidebar.style.display = "none";
    if (mainContent) mainContent.style.marginRight = "0";
    if (topHeader) topHeader.style.display = "none";

    navigateTo("view-student-home");
    try {
      renderStudentData();
    } catch (e) {
      console.warn(e);
    }
  } else {
    if (sidebar) sidebar.style.display = "flex";
    if (mainContent) mainContent.style.marginRight = "";
    if (topHeader) topHeader.style.display = "flex";

    if (studentNav) studentNav.style.display = "none";
    if (adminNav) adminNav.style.display = "block";

    const pwaBar = document.getElementById("pwa-install-notify-bar");
    if (pwaBar) pwaBar.style.display = "flex";

    const user = window.currentUser;
    const isFinancialTeacher =
      user &&
      user.role === window.ROLES.TEACHER &&
      (user.isFinance === true ||
        window.appStore?.settings?.financialTeacherId ===
          (user.teacherId || user.id) ||
        (window.appStore?.teachers || []).some(
          (t) =>
            (t.id === user.teacherId || t.userId === user.id) &&
            t.isFinance === true,
        ));

    // اسم خانة التسميع في القائمة: "كشف الطلاب" عند المعلم، و"التسميع" عند المدير
    const tasmeeaNavLabel = document.querySelector(
      '.sidebar .nav-link[data-target="view-tasmeea"] span',
    );
    if (tasmeeaNavLabel) {
      tasmeeaNavLabel.textContent =
        role === window.ROLES.TEACHER ? "كشف الطلاب" : "التسميع";
    }

    if (role === window.ROLES.TEACHER) {
      // إخفاء كل عناصر (نav-admin-only) في كامل الصفحة وليس فقط الشريط الجانبي
      // (تشمل: سجل عمليات المعلمين، بطاقات لوحة تحكم خاصة بالإدارة، خيار المستهدف بالإشعار...)
      document.querySelectorAll(".nav-admin-only").forEach((el) => {
        el.style.display = "none";
      });
      document.querySelectorAll(".sidebar .nav-teacher-only").forEach((el) => {
        el.style.display = "flex";
      });

      // إزالة سجل عمليات المعلمين نهائياً من الصفحة إن كان أُنشئ مسبقاً بجلسة سابقة
      const staleLogsCard = document.getElementById("teacher-logs-card");
      if (staleLogsCard) staleLogsCard.remove();

      const financeNav = document.getElementById("nav-finance-link");
      if (financeNav) {
        financeNav.style.display = isFinancialTeacher ? "flex" : "none";
      }
    } else {
      // إظهار كافة عناصر الإدارة ورابط التسميع للمدير أيضاً
      // (استخدام "" بدل "flex" ليرجع كل عنصر لنمط العرض الطبيعي الخاص به من ملف style.css)
      document.querySelectorAll(".nav-admin-only").forEach((el) => {
        el.style.display = "";
      });
      document
        .querySelectorAll(
          '.sidebar .nav-link[data-target="view-tasmeea"], .sidebar .nav-link[data-target="view-tasmeea-kashf"]',
        )
        .forEach((el) => {
          el.style.display = "flex";
        });
      const financeNav = document.getElementById("nav-finance-link");
      if (financeNav) financeNav.style.display = "flex";
    }

    navigateTo("view-dashboard");
    try {
      refreshAllViews();
    } catch (e) {
      console.warn(e);
    }
  }
}

window.navigateTo = function (targetViewId) {
  if (!window.currentUser) {
    showMainLoginView();
    return;
  }

  // التسميع عن بعد: للمدير فقط في هذه المرحلة التجريبية
  if (
    targetViewId === "view-remote-tasmeea" &&
    window.currentUser.role !== window.ROLES.ADMIN
  ) {
    return;
  }

  if (targetViewId === "view-finance") {
    const user = window.currentUser;
    const isAllowed =
      user &&
      (user.role === window.ROLES.ADMIN ||
        (user.role === window.ROLES.TEACHER &&
          (user.isFinance === true ||
            window.appStore?.settings?.financialTeacherId ===
              (user.teacherId || user.id) ||
            (window.appStore?.teachers || []).some(
              (t) =>
                (t.id === user.teacherId || t.userId === user.id) &&
                t.isFinance === true,
            ))));

    if (!isAllowed) {
      alert("⚠️ غير مصرح لك بالدخول إلى قسم التقارير المالية.");
      return;
    }
  }

  document.querySelectorAll(".content-view").forEach((view) => {
    view.classList.remove("active");
    view.style.display = "none";
  });
  document.querySelectorAll(".nav-link").forEach((link) => {
    link.classList.remove("active");
  });

  const targetEl = document.getElementById(targetViewId);
  if (targetEl) {
    targetEl.classList.add("active");
    targetEl.style.display = "block";
  }

  const activeLink = document.querySelector(
    `.nav-link[data-target="${targetViewId}"]`,
  );
  if (activeLink) activeLink.classList.add("active");

  document.querySelector(".sidebar")?.classList.remove("mobile-open");

  try {
    refreshActiveView(targetViewId);
  } catch (e) {
    console.warn(e);
  }
  renderMobileBottomNav(targetViewId);
  if (typeof ensureAssistantFab === "function") ensureAssistantFab();
};

// شريط التنقل السفلي في الجوال (يظهر فقط في هوية «الهدى الجديد»): اختصار لأهم روابط القائمة
// الجانبية الظاهرة لصاحب الحساب نفسه، والضغط عليه يعمل عمل الرابط نفسه، و«المزيد» يفتح القائمة.
// واجهة فقط: لا يقرأ ولا يكتب أي بيانات
const BOTTOM_NAV_ORDER = [
  ["view-dashboard", "الرئيسية"],
  ["view-tasmeea", null],
  ["view-attendance", "التحضير"],
  ["view-reports", "التقارير"],
  ["view-tasmeea-kashf", "المرحليات"],
  ["view-notifications", "الإشعارات"],
];

window.renderMobileBottomNav = function (activeViewId) {
  const bar = document.getElementById("mobile-bottom-nav");
  if (!bar) return;
  try {
    const items = [];
    if (window.currentUser) {
      for (const [target, label] of BOTTOM_NAV_ORDER) {
        if (items.length >= 4) break;
        const link = document.querySelector(
          `.sidebar .nav-link[data-target="${target}"]`,
        );
        if (!link || link.getClientRects().length === 0) continue;
        const svg = link.querySelector("svg");
        const text =
          label || (link.querySelector("span")?.textContent || "").trim();
        items.push({ target, text, svg: svg ? svg.outerHTML : "" });
      }
    }
    if (items.length < 2) {
      bar.innerHTML = "";
      bar.classList.remove("has-items");
      document.body.classList.remove("has-bottom-nav");
      return;
    }
    const active =
      activeViewId || document.querySelector(".content-view.active")?.id || "";
    bar.innerHTML =
      items
        .map(
          (it) =>
            `<button type="button" class="${it.target === active ? "active" : ""}" data-target="${it.target}">${it.svg}<span>${escapeHtml(it.text)}</span></button>`,
        )
        .join("") +
      `<button type="button" data-more="1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.4"></circle><circle cx="12" cy="12" r="1.4"></circle><circle cx="19" cy="12" r="1.4"></circle></svg><span>المزيد</span></button>`;
    bar.classList.add("has-items");
    document.body.classList.add("has-bottom-nav");
    if (!bar.dataset.bound) {
      bar.dataset.bound = "1";
      bar.addEventListener("click", (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        if (btn.dataset.more) {
          document.querySelector(".sidebar")?.classList.toggle("mobile-open");
          return;
        }
        if (btn.dataset.target) navigateTo(btn.dataset.target);
      });
    }
  } catch (e) {
    console.warn("تعذّر رسم شريط التنقل السفلي:", e);
  }
};

function detectPortalFromUrl() {
  const urlParams = new URLSearchParams(window.location.search);
  const portal = urlParams.get("portal");
  if (portal === "student" || window.location.hash === "#student") {
    showStudentLoginView();
  }
}

function showStudentLoginView() {
  const loginView = document.getElementById("view-login");
  const stuLoginView = document.getElementById("view-student-login");
  const appContainer = document.getElementById("app-container");

  if (loginView) {
    loginView.classList.remove("active");
    loginView.style.display = "none";
  }
  if (stuLoginView) {
    stuLoginView.classList.add("active");
    stuLoginView.style.display = "flex";
  }
  if (appContainer) {
    appContainer.style.display = "none";
  }
}

function showMainLoginView() {
  const loginView = document.getElementById("view-login");
  const stuLoginView = document.getElementById("view-student-login");
  const appContainer = document.getElementById("app-container");

  if (stuLoginView) {
    stuLoginView.classList.remove("active");
    stuLoginView.style.display = "none";
  }
  if (loginView) {
    loginView.classList.add("active");
    loginView.style.display = "flex";
  }
  if (appContainer) {
    appContainer.style.display = "none";
  }
}

function applyAppIdentity() {
  const settings = window.appStore?.settings || window.DEFAULT_SETTINGS;
  const orgName = settings.orgName || "مَجْمَع عبدالله بن مهدي القرآني";
  const mosqueName = settings.subTitle || "جامع الهدى";
  const logoNew = settings.logoNew || "logo12.jpeg";
  const logoOld = settings.logoOld || "logo_transparent_1.png";
  const logoLogin = settings.logoLogin || "logo_transparent_2.png";
  const directorName = settings.directorName || "صالح ال ناشع";
  const location = settings.location || "";
  const radius = settings.radius || 50;

  const sidebarOrg = document.getElementById("sidebar-org-name");
  if (sidebarOrg) sidebarOrg.textContent = orgName;
  const sidebarMosque = document.getElementById("sidebar-mosque-name");
  if (sidebarMosque) sidebarMosque.textContent = mosqueName;
  const sidebarLogoImg = document.getElementById("sidebar-logo-img");
  if (sidebarLogoImg) sidebarLogoImg.src = logoNew;

  const loginHeroTitle = document.getElementById("login-hero-title");
  if (loginHeroTitle) loginHeroTitle.textContent = orgName;
  const loginHeroSub = document.getElementById("login-hero-sub");
  if (loginHeroSub) loginHeroSub.textContent = mosqueName;
  const loginHeroLogo = document.getElementById("login-hero-logo");
  if (loginHeroLogo) loginHeroLogo.src = logoLogin;

  const printOrgName = document.getElementById("print-org-name");
  if (printOrgName) printOrgName.textContent = orgName;
  const printMosqueName = document.getElementById("print-mosque-name");
  if (printMosqueName) printMosqueName.textContent = `بـ ${mosqueName}`;

  const printLogoNew = document.getElementById("print-logo-new");
  if (printLogoNew) printLogoNew.src = logoNew;
  const printLogoOld = document.getElementById("print-logo-old");
  if (printLogoOld) printLogoOld.src = logoOld;

  const printDirector = document.getElementById("print-director-name");
  if (printDirector) printDirector.textContent = directorName;

  const setLocInput = document.getElementById("set-org-location");
  if (setLocInput && location) setLocInput.value = location;

  const setRadInput = document.getElementById("set-org-radius");
  if (setRadInput) setRadInput.value = radius;
}

function syncHeaderDateTime() {
  const headerDateEl = document.getElementById("header-date");
  if (headerDateEl) {
    const now = new Date();
    headerDateEl.textContent = `${now.toLocaleDateString("ar-SA", { weekday: "long" })}، ${formatHijriDate(now)}`;
  }
}

// فحص الجلسة وتوثيق آخر دخول
function checkSavedSession() {
  // الجلسة المحفوظة لا تنتهي بمرور الوقت (لا خروج تلقائي)، وتنتهي فقط بتسجيل الخروج
  if (typeof migrateLegacySession === "function") migrateLegacySession();
  const savedUserStr = localStorage.getItem(SESSION_USER_KEY);

  if (savedUserStr) {
    try {
      const user = JSON.parse(savedUserStr);
      // حساب أُوقف بعد دخول صاحبه: لا تُستعاد جلسته
      if (window.isAccountBlocked(user)) {
        localStorage.removeItem(SESSION_USER_KEY);
        localStorage.removeItem(SESSION_TIME_KEY);
        showMainLoginView();
        return;
      }
      doLogin(user, true);
    } catch (e) {
      showMainLoginView();
    }
  } else {
    detectPortalFromUrl();
  }
}

// حلقة "مستثناة من التميز" (يختارها المدير من تعديل الحلقة): طلابها (حسب حلقتهم الأساسية) لا يُحسب
// لهم أي تميز إطلاقاً، لا في الشاشة ولا لوحة المتميزين ولا صفحة الطالب ولا التقارير. التميز يُحسب
// ولا يُخزَّن، فيختفي تميزهم السابق أيضاً (بموافقة صاحب البرنامج)
window.isStudentTamayuzExcluded = function (studentId) {
  const s = (window.appStore?.students || []).find((x) => x.id === studentId);
  if (!s || !s.circleId) return false;
  const c = (window.appStore?.circles || []).find((x) => x.id === s.circleId);
  return !!(c && c.excludeTamayuz === true);
};

function checkStudentCurrentWeekTamayuz(studentId, weekOffset = 0) {
  // نفس الشروط مع تعديلات المدير اليدوية لكل أسبوع
  if (typeof window.tamayuzWeekCheck === "function")
    return window.tamayuzWeekCheck(
      studentId,
      weekOffset > 0 ? "w_" + weekOffset : "current",
    );
  if (window.isStudentTamayuzExcluded(studentId)) return false;
  const now = new Date();
  const dayOfWeek = now.getDay();
  const sunday = new Date(now);
  sunday.setDate(now.getDate() - dayOfWeek - weekOffset * 7);

  const weekDays = [];
  for (let i = 0; i < 4; i++) {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    weekDays.push(`${y}-${m}-${day}`);
  }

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
    // لا يوجد سجل تسميع مُعتمَد فعلياً لهذا اليوم = يُعامل كـ"يعيد" (يمنع مرور طالب
    // "مُرحَّل تلقائياً" لم يُعتمد له شيء فعلياً من قبل المعلم كمتميز)
    if (!tasm) {
      return false;
    }
    const isCleanMumtazOrEmpty = (r) => {
      if (!r) return true;
      const clean = String(r).trim();
      if (clean === "" || clean === "—" || clean === "-" || clean === "لا يوجد")
        return true;
      return clean.includes("ممتاز");
    };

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

function calculateActualQualifiedTamayuzWeeksCount(studentId) {
  let qualifiedWeeks = 0;
  for (let w = 0; w < 16; w++) {
    if (checkStudentCurrentWeekTamayuz(studentId, w)) {
      qualifiedWeeks++;
    }
  }
  return qualifiedWeeks;
}

window.calculateDistanceInMeters = function (lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) *
      Math.cos(phi2) *
      Math.sin(deltaLambda / 2) *
      Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
};

window.handleTeacherSelfCheckIn = function () {
  const user = window.currentUser;
  if (
    !user ||
    (user.role !== window.ROLES.TEACHER && user.role !== window.ROLES.ADMIN)
  ) {
    alert("⚠️ هذه الخاصية متاحة للمدير والمعلم فقط.");
    return;
  }

  const attId =
    user.role === window.ROLES.ADMIN ? "admin_main" : user.teacherId || user.id;
  // تاريخ اليوم بالتوقيت المحلي (يعتمد عليه مسير الرواتب)
  const nowD = new Date();
  const todayStr = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, "0")}-${String(nowD.getDate()).padStart(2, "0")}`;
  const nowTime = new Date().toLocaleTimeString("ar-SA", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const recordId = `t_att_${attId}_${todayStr}`;

  if (!window.appStore.teacherAttendance)
    window.appStore.teacherAttendance = [];

  let record = window.appStore.teacherAttendance.find((a) => a.id === recordId);
  if (record && record.status === "present") {
    alert(
      `ℹ️ لقد تم تسجيل حضورك مسبقاً اليوم في تمام الساعة (${record.time || nowTime}).`,
    );
    return;
  }
  // حالة سجّلها المدير لهذا المعلم اليوم (غائب أو مستأذن أو متأخر) لا يغيّرها المعلم بنفسه
  if (
    user.role !== window.ROLES.ADMIN &&
    record &&
    record.status &&
    record.updatedBy === "admin"
  ) {
    const labels = { absent: "غائب", excused: "مستأذن", late: "متأخر" };
    alert(
      `ℹ️ حالتك اليوم مسجّلة من الإدارة (${labels[record.status] || record.status}). لتعديلها يرجى مراجعة المدير.`,
    );
    return;
  }

  const settings = window.appStore?.settings || window.DEFAULT_SETTINGS;
  const mosqueLoc = settings.location || "";
  const allowedRadius = parseInt(settings.radius || 50, 10);

  let mosqueLat = null;
  let mosqueLng = null;

  if (mosqueLoc && mosqueLoc.includes(",")) {
    const parts = mosqueLoc.split(",");
    const pLat = parseFloat(parts[0]);
    const pLng = parseFloat(parts[1]);
    if (!isNaN(pLat) && !isNaN(pLng)) {
      mosqueLat = pLat;
      mosqueLng = pLng;
    }
  }

  const performCheckIn = (locationNote = "") => {
    const noteText =
      user.role === window.ROLES.ADMIN
        ? `تحضير ذاتي (المدير)${locationNote ? " - " + locationNote : ""}`
        : `تحضير ذاتي (معلم)${locationNote ? " - " + locationNote : ""}`;

    if (!record) {
      record = {
        id: recordId,
        teacherId: attId,
        teacherName: user.name,
        date: todayStr,
        time: nowTime,
        status: "present",
        notes: noteText,
        updatedBy: "self",
        createdAt: Date.now(),
      };
      window.appStore.teacherAttendance.push(record);
    } else {
      record.status = "present";
      record.time = nowTime;
      record.notes = noteText;
      record.updatedBy = "self";
    }

    if (typeof saveToCloud === "function") {
      saveToCloud("teacherAttendance", record.id, {
        id: record.id,
        teacherId: record.teacherId || attId,
        teacherName: record.teacherName || user.name,
        date: record.date || todayStr,
        time: record.time,
        status: record.status,
        notes: record.notes,
        updatedBy: "self",
      });
    }
    if (typeof saveLocalStore === "function") saveLocalStore();

    alert(
      `✅ تم تسجيل حضورك بنجاح في تمام الساعة (${nowTime})! تقبل الله طاعتكم.`,
    );
    renderDashboardView();
  };

  // تعطيل التحقق الفعلي من المسافة الجغرافية بناءً على طلب الإدارة: يبقى إعداد "موقع
  // المَجْمَع" والخريطة وزر "موقعي الحالي" في الإعدادات ظاهرين ويعملان بشكل طبيعي تماماً
  // كما هي، لكن تحضير المعلم/المدير الذاتي لا يُقيَّد فعلياً بأي مسافة حقيقية عن ذلك
  // الموقع بعد الآن - يمكن تسجيل الحضور من أي مكان (نفس مسار "لم يُعتمد موقع بعد" أدناه
  // يُستخدم دائماً) دون أي تنبيه أو فرق ملحوظ في الواجهة أو الرسائل
  const enforceLocationCheck = false;

  if (enforceLocationCheck && mosqueLat !== null && mosqueLng !== null) {
    if (!navigator.geolocation) {
      alert(
        "⚠️ جهازك لا يدعم خاصية تحديد الموقع الجغرافي GPS المطلوبة للتحقق من وجودك بالمسجد.",
      );
      return;
    }

    alert("📡 جاري التحقق من موقعك الفعلي وقربك من المسجد...");

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const userLat = pos.coords.latitude;
        const userLng = pos.coords.longitude;
        const distance = Math.round(
          calculateDistanceInMeters(userLat, userLng, mosqueLat, mosqueLng),
        );

        if (distance > allowedRadius) {
          alert(
            `⚠️ تعذر تسجيل الحضور:\nأنت خارج النطاق المسموح به للمسجد!\n\nالمسافة الحالية عن المسجد: (${distance} متر)\nالحد الأقصى المسموح به: (${allowedRadius} متر).`,
          );
          return;
        }

        const note = `إحداثيات: ${userLat.toFixed(4)}, ${userLng.toFixed(4)} (المسافة: ${distance}م)`;
        performCheckIn(note);
      },
      (err) => {
        alert(
          "❌ تعذر التقاط موقعك الجغرافي. يرجى تفعيل الـ GPS وإعطاء الإذن للمتصفح لتأكيد حضورك بالمسجد.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  } else {
    // لم يُعتمد موقع جغرافي للمَجْمَع بعد - يتم التحضير مباشرة دون التحقق من الموقع
    // (تحضير الموقع سيُفعَّل تلقائياً فور اعتماد الإدارة لموقع الجامع لاحقاً من الإعدادات)
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = `إحداثيات: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
          performCheckIn(coords);
        },
        () => {
          performCheckIn();
        },
        { timeout: 5000 },
      );
    } else {
      performCheckIn();
    }
  }
};

// بناء وعرض شاشة وبوابة الطالب
// بطاقة إشعار واحدة بصفحة الطالب - دالة مشتركة لعرض إشعارات اليوم والقديمة بنفس الشكل
function studentNotifCardHtml(n) {
  return `
    <div class="mb-2 p-2" style="background:#f4f9f9; border: 1px solid var(--border-color); border-radius: 6px;">
      <div class="flex-between">
        <strong style="color:var(--primary-brown); font-size:0.92rem;">${escapeHtml(n.title) || "تنبيه"}</strong>
        <small class="text-muted">${escapeHtml(n.createdAt ? formatHijriDate(n.createdAt) : formatHijriInText(n.date || ""))}</small>
      </div>
      <p style="margin: 4px 0 0 0; font-size: 0.88rem; color: #333;">${escapeHtml(n.body) || ""}</p>
      <div style="font-size:0.75rem; color:#777; margin-top:3px;">المرسل: ${escapeHtml(n.sender) || "إدارة المَجْمَع"}</div>
    </div>
  `;
}

// كشف/إخفاء قائمة الإشعارات القديمة بصفحة الطالب (محفوظة مسبقاً بالصفحة، لا تحتاج
// إعادة قراءة أو حساب - فقط تبديل عرض القسمين المُجهَّزين أصلاً)
window.toggleOldStudentNotifs = function () {
  const el = document.getElementById("student-old-notifs-section");
  const btn = document.getElementById("student-old-notifs-toggle-btn");
  if (!el) return;
  const isHidden = el.style.display === "none";
  el.style.display = isHidden ? "block" : "none";
  if (btn) btn.textContent = isHidden ? "🔼 إخفاء القديمة" : "📜 إظهار الإشعارات القديمة";
};

// كشف/إخفاء سجل حضور الأيام السابقة بصفحة الطالب (نفس مبدأ الإشعارات القديمة)
window.toggleStudentAttendanceHistory = function () {
  const el = document.getElementById("student-att-history-section");
  const btn = document.getElementById("student-att-history-toggle-btn");
  if (!el) return;
  const isHidden = el.style.display === "none";
  el.style.display = isHidden ? "block" : "none";
  if (btn) btn.textContent = isHidden ? "🔼 إخفاء السجل" : "📜 عرض حضور الأيام السابقة";
};

// كشف/إخفاء سجل التسميع للأيام السابقة بصفحة الطالب (نفس المبدأ)
window.toggleStudentTasmeeaHistory = function () {
  const el = document.getElementById("student-tasmeea-history-section");
  const btn = document.getElementById("student-tasmeea-history-toggle-btn");
  if (!el) return;
  const isHidden = el.style.display === "none";
  el.style.display = isHidden ? "block" : "none";
  if (btn) btn.textContent = isHidden ? "🔼 إخفاء السجل" : "📜 إظهار سجل الأيام السابقة";
};

// صندوق إحصائية واحد بصفحة الطالب - دالة مشتركة لتفادي تكرار نفس القالب 16 مرة
function studentStatBox(label, value, color) {
  return `
      <div class="stat-card" style="padding: 0.75rem; text-align: center; flex-direction: column; justify-content: center;">
        <span class="stat-label" style="font-size: 0.78rem;">${label}</span>
        <h3 class="stat-value" style="font-size: 1.35rem; color: ${color};">${value}</h3>
      </div>
  `;
}

// هل هذا الإشعار لهذا الطالب؟ العام، أو لحلقته، أو موجّه له برقمه. المطابقة بالاسم فقط للإشعارات
// القديمة التي ليس فيها رقم، وبالاسم الكامل المطابق تماماً (كان جزء من الاسم يكفي فيصل الإشعار
// لطالب آخر اسمه مشابه)
window.isNotificationForStudent = function (n, student) {
  if (!n || !student) return false;
  const rec = String(n.recipient || "").trim();
  if (rec === "all" || rec === "students") return true;
  if (n.circleId && studentInCircle(student, String(n.circleId))) return true;
  if (rec === "specific_student") {
    const tId = String(n.targetId || "").trim();
    if (tId) {
      return [student.id, student.nationalId, student.phone, student.parentPhone]
        .map((v) => String(v || "").trim())
        .filter(Boolean)
        .includes(tId);
    }
    const tName = String(n.targetName || "").trim();
    const sName = String(student.name || "").trim();
    return Boolean(tName) && tName === sName;
  }
  return false;
};

function renderStudentData() {
  if (!window.currentUser || window.currentUser.role !== window.ROLES.STUDENT)
    return;

  // أول تحميل لبيانات الطالب على هذا الجهاز: رسالة انتظار بدل أصفار توحي بأن البيانات حُذفت،
  // ورسالة واضحة مع زر إعادة المحاولة إن تعذّر التحميل
  const dataStatus = window.studentDataStatus;
  if (dataStatus === "loading" || dataStatus === "error") {
    const box = document.getElementById("view-student-home");
    if (box) {
      box.innerHTML = `
        <div class="card mb-3" style="padding: 2rem 1.25rem; text-align: center; border-radius: 12px;">
          ${
            dataStatus === "loading"
              ? `<div style="font-size: 2rem;">⏳</div>
                 <h3 style="color: var(--primary-brown); font-weight: 800; margin: 0.5rem 0;">جاري تحميل بيانات الطالب...</h3>
                 <p class="text-muted" style="margin: 0;">لحظات من فضلك، البيانات محفوظة ولم يُحذف منها شيء.</p>`
              : `<div style="font-size: 2rem;">📶</div>
                 <h3 style="color: #c62828; font-weight: 800; margin: 0.5rem 0;">تعذّر تحميل بيانات الطالب الآن</h3>
                 <p class="text-muted" style="margin: 0 0 1rem;">البيانات محفوظة ولم يُحذف منها شيء. تأكد من اتصال الإنترنت ثم أعد المحاولة.</p>
                 <button type="button" class="btn btn-primary" onclick="startStudentScopedSync(window.currentUser)">🔄 إعادة المحاولة</button>`
          }
          <div style="margin-top: 1rem;">
            <button type="button" class="btn btn-danger btn-sm" onclick="handleLogout()">🚪 تسجيل الخروج</button>
          </div>
        </div>`;
    }
    return;
  }

  const studentId = window.currentUser.id;
  const student =
    (window.appStore?.students || []).find((s) => s.id === studentId) ||
    window.currentUser;
  const circle = (window.appStore?.circles || []).find(
    (c) => c.id === student.circleId,
  );
  const circleName = circle ? circle.name : "جامع الهدى";

  const studentTasmeea = (window.appStore?.tasmeea || []).filter(
    (t) => t.studentId === studentId,
  );
  const studentAtt = (window.appStore?.attendance || []).filter(
    (a) => a.studentId === studentId,
  );

  const presentCount = studentAtt.filter(
    (a) => a.status === "present" || a.status === "late",
  ).length;
  const absentCount = studentAtt.filter((a) => a.status === "absent").length;
  const excusedCount = studentAtt.filter(
    (a) => a.status === "excused",
  ).length;

  const tamayuzCount = calculateActualQualifiedTamayuzWeeksCount(studentId);

  const countRating = (records, field, type) => {
    return records.filter((r) => {
      const val = (r[field] || "").trim();
      if (type === "ممتاز") return val.includes("ممتاز");
      if (type === "جيد جداً") return val.includes("جيد جداً");
      if (type === "جيد") return val === "جيد" || val === "جيد مرتفع";
      if (type === "يعيد")
        return val === "يعيد" || val === "إعادة" || val === "ضعيف";
      return false;
    }).length;
  };

  const hifzMumtaz = countRating(studentTasmeea, "hifzRating", "ممتاز");
  const hifzJayyidJiddan = countRating(
    studentTasmeea,
    "hifzRating",
    "جيد جداً",
  );
  const hifzJayyid = countRating(studentTasmeea, "hifzRating", "جيد");
  const hifzRe = countRating(studentTasmeea, "hifzRating", "يعيد");

  const murajaaMumtaz = countRating(studentTasmeea, "murajaaRating", "ممتاز");
  const murajaaJayyidJiddan = countRating(
    studentTasmeea,
    "murajaaRating",
    "جيد جداً",
  );
  const murajaaJayyid = countRating(studentTasmeea, "murajaaRating", "جيد");
  const murajaaRe = countRating(studentTasmeea, "murajaaRating", "يعيد");

  const tilawaMumtaz = countRating(studentTasmeea, "tilawaRating", "ممتاز");
  const tilawaJayyidJiddan = countRating(
    studentTasmeea,
    "tilawaRating",
    "جيد جداً",
  );
  const tilawaJayyid = countRating(studentTasmeea, "tilawaRating", "جيد");
  const tilawaRe = countRating(studentTasmeea, "tilawaRating", "يعيد");

  // رسالة التميز: تظهر من الخميس إلى الأربعاء التالي عن أسبوع (الأحد-الأربعاء) المنتهي،
  // بنفس أسبوع شاشة العرض
  const isDistinguishedThisWeek =
    typeof isStudentTamayuzForWeek === "function"
      ? isStudentTamayuzForWeek(studentId, "screen_cycle")
      : checkStudentCurrentWeekTamayuz(studentId);
  const tamayuzWeekLabel =
    typeof getTamayuzDisplayWeekLabel === "function"
      ? getTamayuzDisplayWeekLabel()
      : "";

  // تاريخ اليوم بالتوقيت المحلي (toISOString بالتوقيت العالمي كانت تعطي تاريخ الأمس بين
  // منتصف الليل والثالثة فجراً بتوقيت السعودية)
  const nowLocal = new Date();
  const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
  const todayRecord = studentTasmeea.find((t) => t.date === todayStr) || {};
  const todayAttRecord = studentAtt.find((a) => a.date === todayStr);

  // ترحيل مقرر اليوم تلقائياً من "مقرر الغد" الذي حدده المعلم آخر مرة، حتى لو تخلّل ذلك أيام غياب
  const carriedHifzSurah =
    typeof getCarriedForwardLessonValue === "function"
      ? getCarriedForwardLessonValue(studentId, todayStr, "hifzSurah", "nextHifz")
      : todayRecord.hifzSurah;
  const carriedMurajaaSurah =
    typeof getCarriedForwardLessonValue === "function"
      ? getCarriedForwardLessonValue(
          studentId,
          todayStr,
          "murajaaSurah",
          "nextMurajaa",
        )
      : todayRecord.murajaaSurah;
  const carriedTilawaSurah =
    typeof getCarriedForwardLessonValue === "function"
      ? getCarriedForwardLessonValue(
          studentId,
          todayStr,
          "tilawaSurah",
          "nextTilawa",
        )
      : todayRecord.tilawaSurah;

  // مقرر الغد لكل قسم على حدة: آخر "مقرر غد" حدده المعلم لهذا القسم بالذات (كان يُؤخذ من
  // آخر سجل فيه أي مقرر غد، فاعتماد قسم واحد اليوم كان يُظهر القسمين الآخرين "لم يحدد بعد")
  const latestNextFor = (field) => {
    const rec = studentTasmeea
      .filter(
        (t) =>
          (t.date || "") <= todayStr &&
          t[field] &&
          !(typeof isTasmeeaStopText === "function" && isTasmeeaStopText(t[field])),
      )
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
    return rec ? rec[field] : "";
  };
  // قسم متوقف اليوم: يظهر للطالب "متوقف" فقط، بلا أي مقرر (لا لليوم ولا للغد) حتى لا يحفظ شيئاً
  const stoppedToday = (section) =>
    typeof isTasmeeaSectionStopped === "function" &&
    isTasmeeaSectionStopped(todayRecord, section);
  const stoppedBadge =
    '<span class="badge" style="background:#fff3e0; color:#e65100; font-weight:800;">⏸️ متوقف</span>';
  const todayLessonHtml = (section, carried) =>
    stoppedToday(section) ? stoppedBadge : escapeHtml(carried) || "لم يسجل بعد";
  const tomorrowFor = (section, field) =>
    stoppedToday(section)
      ? stoppedBadge
      : escapeHtml(latestNextFor(field)) || "لم يحدد بعد";
  const tomorrowHifz = tomorrowFor("hifz", "nextHifz");
  const tomorrowMurajaa = tomorrowFor("murajaa", "nextMurajaa");
  const tomorrowTilawa = tomorrowFor("tilawa", "nextTilawa");

  let attStatusBadge =
    '<span class="badge" style="background:#e0e0e0; color:#555;">لم يُسجَّل بعد</span>';
  if (todayAttRecord) {
    if (todayAttRecord.status === "present")
      attStatusBadge = '<span class="badge badge-active">🟢 حاضر</span>';
    else if (todayAttRecord.status === "absent")
      attStatusBadge = '<span class="badge badge-danger">🔴 غائب</span>';
    else if (todayAttRecord.status === "late")
      attStatusBadge = '<span class="badge badge-warning">🟡 متأخر</span>';
    else if (todayAttRecord.status === "excused")
      attStatusBadge =
        '<span class="badge" style="background:#e3f2fd; color:#1565c0;">🔵 مستأذن</span>';
  }

  // آخر 60 يوماً فقط من سجل حضور الطالب لعرضها عند الطلب (سجل الحضور يتراكم يومياً
  // طوال السنة، فلا يصح تحميل كل التاريخ دفعة واحدة كلما فُتحت صفحة الطالب)
  const ATT_HISTORY_DISPLAY_CAP = 60;
  const attHistorySorted = studentAtt
    .slice()
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, ATT_HISTORY_DISPLAY_CAP);
  const attStatusLabels = {
    present: "🟢 حاضر",
    absent: "🔴 غائب",
    late: "🟡 متأخر",
    excused: "🔵 مستأذن",
    "": "— غير محدد —",
  };

  // آخر 30 يوماً فقط من سجل التسميع (باستثناء اليوم الحالي المعروض أصلاً بشكل دائم)
  // لنفس سبب تقييد سجل الحضور أعلاه - تراكم سنوات من البيانات لا يجوز عرضه دفعة واحدة
  const TASMEEA_HISTORY_DISPLAY_CAP = 30;
  const tasmeeaHistorySorted = studentTasmeea
    .filter((t) => t.date && t.date !== todayStr)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, TASMEEA_HISTORY_DISPLAY_CAP);

  const directNotifs = (window.appStore?.notifications || []).filter((n) =>
    isNotificationForStudent(n, student),
  );

  const tasmeeaTeacherNotes = studentTasmeea
    .filter((t) => t.studentNotes && String(t.studentNotes).trim() !== "")
    .map((t) => ({
      id: `tasm_note_${t.id || t.date}`,
      title: `💬 توجيه وملاحظة المعلم (تسميع ${t.date ? formatHijriDate(t.date) : "اليوم"})`,
      body: t.studentNotes,
      sender: "معلم الحلقة",
      date: t.date || "",
      createdAt: t.updatedAt || Date.now(),
    }));

  const studentNotifs = [...directNotifs, ...tasmeeaTeacherNotes];
  studentNotifs.sort(
    (a, b) =>
      (b.createdAt || 0) - (a.createdAt || 0) ||
      (b.date || "").localeCompare(a.date || ""),
  );

  // إشعارات اليوم فقط تُعرض افتراضياً؛ "القديمة" تُكشف عند الطلب فقط، ومحدودة بحد
  // أقصى (لا تُعرض كل تاريخ الحساب دفعة واحدة مهما تراكم مع مرور الشهور والسنوات)
  const isSameCalendarDay = (ts) =>
    ts && new Date(ts).toDateString() === new Date().toDateString();
  const OLD_ITEMS_DISPLAY_CAP = 50;
  const todayNotifs = studentNotifs.filter((n) => isSameCalendarDay(n.createdAt));
  const olderNotifs = studentNotifs
    .filter((n) => !isSameCalendarDay(n.createdAt))
    .slice(0, OLD_ITEMS_DISPLAY_CAP);

  const studentTests = (window.appStore?.tests || []).filter(
    (t) => t.studentId === student.id || t.studentId === studentId,
  );
  studentTests.sort(
    (a, b) =>
      (b.date || "").localeCompare(a.date || "") ||
      (b.createdAt || 0) - (a.createdAt || 0),
  );

  const container = document.getElementById("view-student-home");
  if (!container) return;

  const logoTransparent = "logo_transparent_2.png";
  const logoOld = "logo_transparent_1.png";

  const hasTamayuz = Boolean(isDistinguishedThisWeek);
  const hasTests = studentTests.length > 0;

  const tamayuzBoxHtml = `
    <div class="card" style="background: linear-gradient(135deg, #fff8e1 0%, #ffecb3 100%); border: 2px solid #b78103; border-radius: 10px; padding: 1.15rem; text-align: center; height: 100%; display: flex; flex-direction: column; justify-content: center; margin-bottom: 0;">
      <h3 style="color: #b78103; font-weight: 900; font-size: 1.15rem; margin-bottom: 4px;">
        🎉 مبارك حصولك على التميز لهذا الأسبوع 🌟
      </h3>
      <p style="color: #6d4c41; font-size: 0.85rem; margin: 0; font-weight: 700;">
        نظير التزامك بحضور 4 أيام كاملة من الأحد للأربعاء وتقييم ممتاز في جميع المقررات.
      </p>
      ${tamayuzWeekLabel ? `<p style="color: #8d6e63; font-size: 0.75rem; margin: 6px 0 0; font-weight: 700;">${escapeHtml(tamayuzWeekLabel)}</p>` : ""}
    </div>
  `;

  const latestTest = studentTests[0];
  const testCongratsBoxHtml =
    hasTests && latestTest
      ? `
    <div class="card" style="background: linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%); border: 2px solid #2e7d32; border-radius: 10px; padding: 1.15rem; text-align: center; height: 100%; display: flex; flex-direction: column; justify-content: center; margin-bottom: 0;">
      <h3 style="color: #2e7d32; font-weight: 900; font-size: 1.15rem; margin-bottom: 4px;">
        🎉 ${String(latestTest.score ?? "").trim() ? `مبارك حصولك على الدرجة (${escapeHtml(latestTest.score)}/100)` : "مبارك لك"} 🌟
      </h3>
      <p style="color: #33691e; font-size: 0.85rem; margin: 0; font-weight: 700;">
        في اختبار (${escapeHtml(latestTest.type) || "اختبار مرحلي"}) بتاريخ ${latestTest.date ? formatHijriDate(latestTest.date) : "—"}
      </p>
    </div>
  `
      : "";

  const testsBoxHtml = `
    <div class="card" style="height: 100%; display: flex; flex-direction: column; margin-bottom: 0; padding: 1rem 1.25rem;">
      <div class="card-header flex-between" style="padding-bottom: 0.4rem; margin-bottom: 0.5rem;">
        <h3 style="font-size: 1.05rem; font-weight: 800; color: var(--primary-brown); margin: 0;">
          📝 سجل نتائج واختبارات الطالب
        </h3>
        <span class="badge badge-active">${studentTests.length} اختبارات</span>
      </div>
      <div class="card-body p-0" style="flex: 1; overflow-y: auto; max-height: 200px;">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>نوع الاختبار / المقرر</th>
                <th style="text-align: center;">الدرجة</th>
                <th style="text-align: center;">التقدير</th>
                <th>التاريخ</th>
              </tr>
            </thead>
            <tbody>
              ${studentTests
                .map(
                  (test) => `
                <tr>
                  <td style="font-weight: 700;">${escapeHtml(test.type) || "اختبار مرحلي"}</td>
                  <td style="text-align: center; font-weight: 800; color: var(--primary-brown);">${formatTestScore(test.score)}</td>
                  <td style="text-align: center;">${test.rating ? `<span class="badge badge-active">${escapeHtml(test.rating)}</span>` : ""}</td>
                  <td>${test.date ? escapeHtml(formatHijriDate(test.date)) : "—"}</td>
                </tr>
              `,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  let row1ConditionalHtml = "";
  if (hasTamayuz && hasTests) {
    row1ConditionalHtml = `
      <div class="mb-3" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1rem; align-items: stretch;">
        <div>${tamayuzBoxHtml}</div>
        <div>${testCongratsBoxHtml}</div>
      </div>
    `;
  } else if (hasTamayuz) {
    row1ConditionalHtml = `<div class="mb-3">${tamayuzBoxHtml}</div>`;
  } else if (hasTests) {
    row1ConditionalHtml = `<div class="mb-3">${testCongratsBoxHtml}</div>`;
  }

  container.innerHTML = `
    ${
      dataStatus === "stale"
        ? `<div class="card mb-3" style="background:#fff8e1; border:1px solid #f9a825; padding:0.6rem 0.9rem; font-weight:700; font-size:0.85rem; display:flex; justify-content:space-between; align-items:center; gap:0.5rem; flex-wrap:wrap;">
             <span>📶 تعذّر تحديث البيانات الآن، والمعروض آخر بيانات محفوظة على الجهاز.</span>
             <button type="button" class="btn btn-sm btn-primary" onclick="startStudentScopedSync(window.currentUser)">🔄 تحديث</button>
           </div>`
        : ""
    }
    <!-- ترويسة الحساب والمعلومات الأساسية -->
    <div class="card mb-3" style="background: linear-gradient(135deg, var(--primary-brown) 0%, var(--primary-dark) 100%); color: #ffffff; border-radius: 12px; padding: 1.5rem; position: relative; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1);">
      <button onclick="handleLogout()" class="btn btn-danger btn-sm" style="position: absolute; top: 12px; left: 12px; font-size: 0.8rem; padding: 5px 12px; border-radius: 6px; z-index: 10;">
        🚪 تسجيل الخروج
      </button>

      <div style="display: flex; justify-content: space-between; align-items: center; gap: 1rem;">
        <img src="${logoTransparent}" alt="شعار المَجْمَع" style="height: 70px; width: auto; object-fit: contain; background: transparent; padding: 4px; border-radius: 8px; mix-blend-mode: screen;" />
        <div style="text-align: center; flex: 1;">
          <div
            onclick="openModalEditMyProfile()"
            title="تعديل بياناتي الشخصية (كلمة المرور والصورة)"
            style="width: 56px; height: 56px; margin: 0 auto 6px auto; border-radius: 50%; overflow: hidden; cursor: pointer; background: rgba(255,255,255,0.25); display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 1.3rem; border: 2px solid rgba(255,255,255,0.5);"
          >
            ${
              safeImageDataUrl(student.photoURL)
                ? `<img src="${escapeHtml(safeImageDataUrl(student.photoURL))}" alt="صورتي" style="width:100%; height:100%; object-fit:cover;">`
                : (student.name ? student.name.charAt(0) : "؟")
            }
          </div>
          <h2 style="font-size: 1.4rem; font-weight: 900; margin-bottom: 4px;">${escapeHtml(student.name)}</h2>
          <p style="font-size: 0.95rem; opacity: 0.9; margin-bottom: 8px;">مَجْمَع عبدالله بن مهدي القرآني — جامع الهدى</p>
          <span style="background: rgba(255, 255, 255, 0.2); padding: 4px 12px; border-radius: 20px; font-size: 0.85rem; font-weight: 700;">
            🕌 حلقة: ${escapeHtml(circleName)}
          </span>
        </div>
        <img src="${logoOld}" alt="شعار المَجْمَع" style="height: 65px; width: auto; object-fit: contain; background: transparent; padding: 4px; border-radius: 8px; mix-blend-mode: screen;" />
      </div>
    </div>

    <!-- تثبيت التطبيق وتفعيل الإشعارات (نسخة خاصة بصفحة الطالب) - تختفي نهائياً بعد
         أول تفعيل ناجح (راجع pwa-notifications.js) بدل الظهور دائماً بلا داعٍ -->
    ${
      typeof isPwaInstallBannerDismissed === "function" &&
      isPwaInstallBannerDismissed()
        ? ""
        : `
    <div class="card mb-3" style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; padding: 0.9rem 1.25rem;">
      <div>
        <strong style="color: var(--primary-teal-dark); font-size: 0.92rem;">📲 ثبّت التطبيق وفعّل الإشعارات</strong>
        <div class="js-install-notify-status" style="font-size: 0.75rem; color: #888; margin-top: 2px;"></div>
      </div>
      <button type="button" class="btn btn-primary btn-sm js-install-notify-btn" onclick="handleInstallAndEnableNotifications()">
        تثبيت + تفعيل
      </button>
    </div>
    `
    }

    <!-- 1. الصف الأول: التميز والاختبارات التفاعلي المشروط -->
    ${row1ConditionalHtml}

    <!-- 2. الصف الثاني: الإحصائيات الشاملة للإنجاز والحضور -->
    <h3 style="font-size: 1.05rem; font-weight: 800; color: var(--primary-brown); margin-bottom: 0.6rem;">📊 الإحصائيات الشاملة للإنجاز والحضور:</h3>
    <div class="student-stats-report-grid" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.7rem;">
      ${studentStatBox("أيام الحضور", presentCount, "#2e7d32")}
      ${studentStatBox("أيام الغياب", absentCount, "#c62828")}
      ${studentStatBox("أيام الاستئذان", excusedCount, "#1565c0")}
      ${studentStatBox("مرات التميز", tamayuzCount, "var(--primary-brown)")}

      ${studentStatBox("الدرس الجديد: ممتاز", hifzMumtaz, "#2e7d32")}
      ${studentStatBox("الدرس الجديد: ج.جداً", hifzJayyidJiddan, "#0b6b7d")}
      ${studentStatBox("الدرس الجديد: جيد", hifzJayyid, "#b78103")}
      ${studentStatBox("الدرس الجديد: يعيد", hifzRe, "#c62828")}

      ${studentStatBox("المراجعة: ممتاز", murajaaMumtaz, "#2e7d32")}
      ${studentStatBox("المراجعة: ج.جداً", murajaaJayyidJiddan, "#0b6b7d")}
      ${studentStatBox("المراجعة: جيد", murajaaJayyid, "#b78103")}
      ${studentStatBox("المراجعة: يعيد", murajaaRe, "#c62828")}

      ${studentStatBox("التلاوة: ممتاز", tilawaMumtaz, "#2e7d32")}
      ${studentStatBox("التلاوة: ج.جداً", tilawaJayyidJiddan, "#0b6b7d")}
      ${studentStatBox("التلاوة: جيد", tilawaJayyid, "#b78103")}
      ${studentStatBox("التلاوة: يعيد", tilawaRe, "#c62828")}
    </div>

    <!-- صندوق حالة الحضور المستقل (تحت الإحصائيات مباشرة) -->
    <div
      class="card mb-3"
      style="padding: 0.85rem 1.1rem; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.6rem; cursor: pointer;"
      onclick="toggleStudentAttendanceHistory()"
      title="اضغطي لعرض سجل الحضور للأيام السابقة"
    >
      <div style="display: flex; align-items: center; gap: 0.6rem;">
        <span style="font-weight: 800; color: var(--primary-brown); font-size: 0.95rem;">📅 حالة الحضور اليوم (${formatHijriDate(todayStr)}):</span>
        ${attStatusBadge}
      </div>
      <span
        id="student-att-history-toggle-btn"
        class="btn btn-outline-brown btn-sm"
        onclick="event.stopPropagation(); toggleStudentAttendanceHistory();"
      >📜 عرض حضور الأيام السابقة</span>
    </div>
    <div
      id="student-att-history-section"
      class="card mb-3"
      style="display: none; padding: 0.6rem;"
    >
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr><th>التاريخ</th><th>الحالة</th></tr>
          </thead>
          <tbody>
            ${
              attHistorySorted.length === 0
                ? '<tr><td colspan="2" class="text-center text-muted p-2">لا يوجد سجل حضور بعد</td></tr>'
                : attHistorySorted
                    .map(
                      (a) => `
              <tr>
                <td>${escapeHtml(formatHijriDate(a.date))}</td>
                <td>${attStatusLabels[a.status || ""] || "—"}</td>
              </tr>
            `,
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </div>

    <!-- 3. الصف الثالث: صندوق الإشعارات والرسائل والملاحظات -->
    <div class="card mb-3" style="border-right: 4px solid #0b6b7d;">
      <div class="card-header flex-between">
        <h3 style="font-size: 1.05rem; font-weight: 800; color: var(--primary-brown); margin: 0;">
          📬 إشعارات وتنبيهات الإدارة والمعلم
        </h3>
        <span class="badge badge-active">${todayNotifs.length} اليوم</span>
      </div>
      <div class="card-body p-2" id="student-inbox-notifications">
        ${
          todayNotifs.length === 0
            ? '<p class="text-muted p-2" style="font-size:0.88rem;">لا توجد إشعارات جديدة اليوم</p>'
            : todayNotifs.map(studentNotifCardHtml).join("")
        }
        ${
          olderNotifs.length > 0
            ? `
          <button
            id="student-old-notifs-toggle-btn"
            type="button"
            class="btn btn-outline-brown btn-sm"
            style="width: 100%; margin-top: 0.4rem;"
            onclick="toggleOldStudentNotifs()"
          >📜 إظهار الإشعارات القديمة</button>
          <div id="student-old-notifs-section" style="display: none; margin-top: 0.5rem;">
            ${olderNotifs.map(studentNotifCardHtml).join("")}
          </div>
        `
            : ""
        }
      </div>
    </div>

    <!-- 4. الصف الرابع: خطة ومقرر درس اليوم التالي -->
    <div class="card mb-3" style="background: #faf5ee; border: 1.5px solid var(--accent-gold); border-radius: 10px;">
      <div class="card-header flex-between" style="border-bottom: 1px dashed #d7ccc8;">
        <h3 style="font-size: 1.1rem; font-weight: 800; color: var(--accent-gold-dark); margin: 0;">
          📌 خطة ومقرر درس اليوم التالي (المطلوب تحضيره)
        </h3>
        <span class="badge" style="background: var(--accent-gold-dark); color: #fff;">واجب الغد</span>
      </div>
      <div class="card-body p-2">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.8rem;">
          <div style="background: var(--bg-card); padding: 0.85rem; border-radius: 6px; border: 1px solid var(--border-color);">
            <strong style="color: var(--accent-gold-dark); font-size: 0.88rem;">📖 حفظ الغد:</strong>
            <p style="margin-top: 4px; font-weight: 800; font-size: 1rem; color: #222;">${tomorrowHifz}</p>
          </div>
          <div style="background: var(--bg-card); padding: 0.85rem; border-radius: 6px; border: 1px solid var(--border-color);">
            <strong style="color: var(--accent-gold-dark); font-size: 0.88rem;">🔄 مراجعة الغد:</strong>
            <p style="margin-top: 4px; font-weight: 800; font-size: 1rem; color: #222;">${tomorrowMurajaa}</p>
          </div>
          <div style="background: var(--bg-card); padding: 0.85rem; border-radius: 6px; border: 1px solid var(--border-color);">
            <strong style="color: var(--accent-gold-dark); font-size: 0.88rem;">🎧 تلاوة الغد:</strong>
            <p style="margin-top: 4px; font-weight: 800; font-size: 1rem; color: #222;">${tomorrowTilawa}</p>
          </div>
        </div>
      </div>
    </div>

    <!-- بطاقة قناة اليوتيوب للمَجْمَع وللشيخ أحمد بن عبدالله آل مهدي -->
    <div class="card mb-3" style="background: #fff5f5; border: 1.5px solid #e53935; border-radius: 10px; padding: 1rem 1.25rem;">
      <div class="flex-between" style="flex-wrap: wrap; gap: 0.8rem;">
        <div style="display: flex; align-items: center; gap: 0.8rem;">
          <span style="font-size: 1.8rem;">🎥</span>
          <div>
            <h4 style="color: #c62828; font-weight: 800; font-size: 1rem; margin: 0 0 3px 0;">
              قناة اليوتيوب الخاصة بالشيخ احمد بن عبدالله ال مهدي للاستماع للدرس والتلاوة
            </h4>
            <small class="text-muted" style="font-size: 0.82rem;"></small>
          </div>
        </div>
        <a href="https://youtube.com/@ahmed-m7b?si=ebo7Dh_guuLIDUGA" target="_blank" class="btn btn-danger" style="display: inline-flex; align-items: center; gap: 0.4rem; font-weight: 700; text-decoration: none; padding: 0.5rem 1.1rem; border-radius: 6px;">
          <span>قناة اليوتيوب الخاصة بمجمع</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19.615 3.184c-3.604-.246-11.631-.245-15.23 0-3.897.266-4.356 2.62-4.385 8.816.029 6.185.484 8.549 4.385 8.816 3.6.245 11.626.246 15.23 0 3.897-.266 4.356-2.62 4.385-8.816-.029-6.185-.484-8.549-4.385-8.816zm-10.615 12.816v-8l8 3.993-8 4.007z"/></svg>
        </a>
      </div>
    </div>

    <!-- 5. الصف الخامس: مقرر درس اليوم والتسميع والتحضير -->
    <div class="card mb-3">
      <div class="card-header flex-between">
        <h3 style="font-size: 1.05rem; font-weight: 800; color: var(--primary-brown); margin: 0;">📖 مقرر اليوم والتسميع</h3>
      </div>
      <div class="card-body p-2">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.8rem;">
          <div style="background: #f4f9f9; padding: 0.75rem; border-radius: 6px; border: 1px solid var(--border-color);">
            <strong style="color: var(--primary-brown); font-size: 0.85rem;">📖 الدرس الجديد:</strong>
            <p style="margin-top: 4px; font-weight: 700;">${todayLessonHtml("hifz", carriedHifzSurah)}</p>
            ${todayRecord.hifzRating ? `<span class="badge badge-active mt-1">${escapeHtml(todayRecord.hifzRating)}</span>` : ""}
          </div>
          <div style="background: #f4f9f9; padding: 0.75rem; border-radius: 6px; border: 1px solid var(--border-color);">
            <strong style="color: var(--primary-brown); font-size: 0.85rem;">🔄 المراجعة:</strong>
            <p style="margin-top: 4px; font-weight: 700;">${todayLessonHtml("murajaa", carriedMurajaaSurah)}</p>
            ${todayRecord.murajaaRating ? `<span class="badge badge-active mt-1">${escapeHtml(todayRecord.murajaaRating)}</span>` : ""}
          </div>
          <div style="background: #f4f9f9; padding: 0.75rem; border-radius: 6px; border: 1px solid var(--border-color);">
            <strong style="color: var(--primary-brown); font-size: 0.85rem;">🎧 التلاوة:</strong>
            <p style="margin-top: 4px; font-weight: 700;">${todayLessonHtml("tilawa", carriedTilawaSurah)}</p>
            ${todayRecord.tilawaRating ? `<span class="badge badge-active mt-1">${escapeHtml(todayRecord.tilawaRating)}</span>` : ""}
          </div>
        </div>
        ${
          tasmeeaHistorySorted.length > 0
            ? `
          <button
            id="student-tasmeea-history-toggle-btn"
            type="button"
            class="btn btn-outline-brown btn-sm"
            style="width: 100%; margin-top: 0.6rem;"
            onclick="toggleStudentTasmeeaHistory()"
          >📜 إظهار سجل الأيام السابقة</button>
          <div id="student-tasmeea-history-section" style="display: none; margin-top: 0.5rem;">
            <div class="table-responsive">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>الدرس الجديد</th><th>التقدير</th>
                    <th>المراجعة</th><th>التقدير</th>
                    <th>التلاوة</th><th>التقدير</th>
                  </tr>
                </thead>
                <tbody>
                  ${tasmeeaHistorySorted
                    .map(
                      (t) => `
                  <tr>
                    <td>${escapeHtml(formatHijriDate(t.date))}</td>
                    <td>${tasmeeaSectionDisplay(t, "hifz", "—")}</td>
                    <td>${escapeHtml(t.hifzRating) || "—"}</td>
                    <td>${tasmeeaSectionDisplay(t, "murajaa", "—")}</td>
                    <td>${escapeHtml(t.murajaaRating) || "—"}</td>
                    <td>${tasmeeaSectionDisplay(t, "tilawa", "—")}</td>
                    <td>${escapeHtml(t.tilawaRating) || "—"}</td>
                  </tr>
                `,
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          </div>
        `
            : ""
        }
      </div>
    </div>

    <!-- 6. الصف السادس: سجل نتائج الاختبارات كاملاً -->
    ${hasTests ? testsBoxHtml : ""}
  `;
}

function updateCircleDropdowns() {
  let circlesList = window.appStore?.circles || [];
  const user = window.currentUser;

  if (user && user.role === window.ROLES.TEACHER) {
    const teacherObj = (window.appStore?.teachers || []).find(
      (t) =>
        t.userId === user.id ||
        t.id === user.teacherId ||
        t.id === user.id ||
        t.phone === user.phone,
    );
    const teacherId = teacherObj ? teacherObj.id : user.teacherId || user.id;

    circlesList = circlesList.filter(
      (c) =>
        (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacherId)) ||
        c.teacherId === teacherId,
    );
  }

  const dropdownIds = [
    "stu-circle",
    "filter-student-circle",
    "attendance-circle-select",
    "tasmeea-circle-select",
    "kashf-circle-select",
    "report-circle-select",
    "edit-comp-circle",
    "bulk-target-circle",
    "filter-teacher-notes-circle",
  ];

  dropdownIds.forEach((id) => {
    const select = document.getElementById(id);
    if (!select) return;

    const currentVal = select.value;
    let defaultText = "— اختر الحلقة —";
    if (
      id === "filter-student-circle" ||
      id === "report-circle-select" ||
      id === "filter-teacher-notes-circle"
    ) {
      defaultText =
        user && user.role === window.ROLES.TEACHER
          ? "حلقاتي المسندة"
          : "كل الحلقات";
    }

    let optionsHtml = `<option value="${id.includes("filter") || id.includes("report") ? "all" : ""}">${defaultText}</option>`;
    circlesList.forEach((c) => {
      optionsHtml += `<option value="${c.id}">${c.name}</option>`;
    });

    select.innerHTML = optionsHtml;
    if (currentVal && circlesList.some((c) => c.id === currentVal)) {
      select.value = currentVal;
    } else if (
      user &&
      user.role === window.ROLES.TEACHER &&
      circlesList.length > 0 &&
      (id === "tasmeea-circle-select" || id === "kashf-circle-select")
    ) {
      select.value = circlesList[0].id;
    }
  });
}

function refreshAllViews() {
  try {
    updateCircleDropdowns();
    applyAppIdentity();
    renderDashboardView();
    syncHeaderDateTime();
    if (typeof renderCirclesCards === "function") renderCirclesCards();
    if (typeof renderTeachersTable === "function") renderTeachersTable();
    if (typeof renderStudentsTable === "function") renderStudentsTable();
    if (typeof renderTestsTable === "function") renderTestsTable();
    if (typeof renderTeacherNotesTable === "function")
      renderTeacherNotesTable();
    if (typeof renderAccountsTable === "function") renderAccountsTable();
    if (typeof renderScreenView === "function") renderScreenView();
    if (typeof renderTeacherLogsTable === "function") renderTeacherLogsTable();
    renderNotificationsView();
  } catch (e) {
    console.warn(e);
  }
}

function refreshActiveView(viewId) {
  try {
    if (
      window.previewAppThemeValue &&
      viewId !== "view-settings" &&
      typeof applyAppTheme === "function"
    ) {
      window.previewAppThemeValue = null;
      applyAppTheme(window.savedAppTheme || "classic", false);
    }
    if (viewId === "view-settings" && typeof renderThemePicker === "function")
      renderThemePicker();
    if (viewId === "view-settings" && typeof renderStaffRolesCard === "function")
      renderStaffRolesCard();
    if (
      viewId === "view-remote-tasmeea" &&
      typeof renderRemoteTasmeea === "function"
    )
      renderRemoteTasmeea();
    if (viewId === "view-settings" && typeof renderBackupStatus === "function")
      renderBackupStatus();

    updateCircleDropdowns();
    applyAppIdentity();
    syncHeaderDateTime();
    if (viewId === "view-dashboard") {
      renderDashboardView();
      if (typeof renderTeacherLogsTable === "function")
        renderTeacherLogsTable();
    }
    if (viewId === "view-circles") {
      if (typeof renderCirclesCards === "function") renderCirclesCards();
      if (typeof renderTeachersTable === "function") renderTeachersTable();
      if (typeof renderStudentsTable === "function") renderStudentsTable();
    }
    if (
      viewId === "view-attendance" &&
      typeof renderAttendanceTable === "function"
    ) {
      renderAttendanceTable();
      // إعادة مزامنة عند فتح شاشة التحضير مباشرة (بدل الاكتفاء بمزامنة بداية
      // التشغيل فقط) حتى تصل تعديلات المدير (حذف طالب، تغيير حالة إلى متأخر/
      // مستأذن...) لجهاز المعلم بدون إعادة تحميل الصفحة كاملة - يخضع لنفس الحد
      // الأدنى بين كل مزامنتين (دقيقتان) المطبَّق أصلاً داخل الدالة نفسها
      // (لا حاجة لها إذا كان التحديث اللحظي يعمل: التعديلات تصل وحدها)
      if (
        typeof syncAndPurgeDataFromCloud === "function" &&
        !(typeof isUserLiveSyncActive === "function" && isUserLiveSyncActive())
      )
        syncAndPurgeDataFromCloud();
    }
    if (
      viewId === "view-tasmeea" &&
      typeof renderTasmeeaStudents === "function"
    ) {
      renderTasmeeaStudents();
      // (لا حاجة لها إذا كان التحديث اللحظي يعمل: التعديلات تصل وحدها)
      if (
        typeof syncAndPurgeDataFromCloud === "function" &&
        !(typeof isUserLiveSyncActive === "function" && isUserLiveSyncActive())
      )
        syncAndPurgeDataFromCloud();
    }
    if (
      viewId === "view-tasmeea-kashf" &&
      typeof renderTasmeeaKashfStudents === "function"
    )
      renderTasmeeaKashfStudents();
    if (
      viewId === "view-teacher-notes" &&
      typeof renderTeacherNotesTable === "function"
    )
      renderTeacherNotesTable();
    if (viewId === "view-accounts" && typeof renderAccountsTable === "function")
      renderAccountsTable();
    if (viewId === "view-screen" && typeof renderScreenView === "function")
      renderScreenView();
    if (viewId === "view-tests" && typeof renderTestsTable === "function")
      renderTestsTable();
    if (
      viewId === "view-finance" &&
      typeof renderFinanceReports === "function"
    )
      renderFinanceReports();
    if (viewId === "view-notifications") renderNotificationsView();
    if (viewId === "view-student-home") renderStudentData();
  } catch (e) {
    console.warn(e);
  }
}

// دالة لوحة النظام المتوافقة كلياً مع محدد التاريخ والغياب التلقائي لأيام الأسبوع
function renderDashboardView() {
  const user = window.currentUser;
  if (!user) return;

  const isTeacher = user.role === window.ROLES.TEACHER;
  const isAdmin = user.role === window.ROLES.ADMIN;
  const teacherDashCols = document.getElementById("teacher-dash-columns");
  const tamayuzBoardCard = document.getElementById("tamayuz-board-card");
  const selfAttCard = document.getElementById("teacher-self-attendance-card");

  const dashDateSelect = document.getElementById("dashboard-date-select");
  const todayStr =
    dashDateSelect && dashDateSelect.value
      ? dashDateSelect.value
      : new Date().toISOString().split("T")[0];

  if (dashDateSelect && !dashDateSelect.value) {
    dashDateSelect.value = todayStr;
  }

  const isWorkday =
    typeof isOfficialWorkday === "function"
      ? isOfficialWorkday(todayStr)
      : new Date(todayStr).getDay() >= 0 && new Date(todayStr).getDay() <= 3;

  if (tamayuzBoardCard) {
    tamayuzBoardCard.style.display = isTeacher ? "none" : "block";
  }

  // بطاقة التحضير الذاتي
  if (selfAttCard) {
    selfAttCard.style.display = isAdmin || isTeacher ? "block" : "none";
    const attId = isAdmin ? "admin_main" : user.teacherId || user.id;
    const selfAttRecord = (window.appStore?.teacherAttendance || []).find(
      (a) => a.teacherId === attId && a.date === todayStr,
    );
    const checkinBadge = document.getElementById(
      "teacher-self-checkin-status-badge",
    );
    const checkinBtn = document.getElementById("btn-teacher-self-checkin");

    if (checkinBadge) {
      if (selfAttRecord && selfAttRecord.status === "present") {
        checkinBadge.innerHTML = `<span class="badge badge-active">🟢 حاضر (${selfAttRecord.time || "تم التحضير"})</span>`;
        if (checkinBtn) {
          checkinBtn.textContent = "✅ تم تسجيل الحضور بنجاح";
          checkinBtn.classList.remove("btn-success");
          checkinBtn.classList.add("btn-outline-brown");
        }
      } else {
        checkinBadge.innerHTML = `<span class="badge" style="background:#fff8e1; color:#b78103;">⏳ لم يُسجل الحضور لهذا اليوم</span>`;
        if (checkinBtn) {
          checkinBtn.textContent = "✅ تسجيل حضوري اليوم بالمسجد";
          checkinBtn.classList.remove("btn-outline-brown");
          checkinBtn.classList.add("btn-success");
        }
      }
    }
  }

  if (isTeacher) {
    // بطاقتا "حلقاتي" و"جدول اليوم" غير مستخدمتين (تبقيان فارغتين دوماً) - تُخفى للمعلم
    if (teacherDashCols) teacherDashCols.style.display = "none";

    const teacherObj = (window.appStore?.teachers || []).find(
      (t) =>
        t.userId === user.id ||
        t.id === user.teacherId ||
        t.id === user.id ||
        t.phone === user.phone,
    );
    const teacherId = teacherObj ? teacherObj.id : user.id;

    const teacherCircles = (window.appStore?.circles || []).filter(
      (c) =>
        (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacherId)) ||
        c.teacherId === teacherId,
    );
    const teacherCircleIds = teacherCircles.map((c) => c.id);

    const teacherStudents = (window.appStore?.students || []).filter(
      (s) => studentInAnyCircle(s, teacherCircleIds) && s.status === "active",
    );

    const todayAtt = (window.appStore?.attendance || []).filter(
      (a) => a.date === todayStr && teacherCircleIds.includes(a.circleId),
    );
    const presentCount = todayAtt.filter(
      (a) => a.status === "present" || a.status === "late",
    ).length;

    // احتساب الغياب: تلقائي في أيام الأسبوع الرسمية
    let absentCount = todayAtt.filter((a) => a.status === "absent").length;
    if (isWorkday) {
      absentCount = Math.max(0, teacherStudents.length - presentCount);
    }

    const el1 = document.getElementById("val-stat-1");
    const el2 = document.getElementById("val-stat-2");
    const el3 = document.getElementById("val-stat-3");
    const el4 = document.getElementById("val-stat-4");
    if (el1) {
      document.getElementById("lbl-stat-1").textContent = "حلقاتي";
      el1.textContent = teacherCircles.length;
    }
    if (el2) {
      document.getElementById("lbl-stat-2").textContent = "طلابي";
      el2.textContent = teacherStudents.length;
    }
    if (el3) {
      document.getElementById("lbl-stat-3").textContent = "الغياب";
      el3.textContent = absentCount;
    }
    if (el4) {
      document.getElementById("lbl-stat-4").textContent = "الحاضرون";
      el4.textContent = presentCount;
    }
  } else {
    if (teacherDashCols) teacherDashCols.style.display = "none";

    const activeStudents = (window.appStore?.students || []).filter(
      (s) => s.status === "active",
    );
    const studentsCount = activeStudents.length;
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

    const todayTasmeea = (window.appStore?.tasmeea || []).filter(
      (t) => t.date === todayStr,
    );
    const recitedStudentIds = new Set(
      todayTasmeea
        .filter(
          (t) =>
            typeof isTasmeeaRecordRecited === "function"
              ? isTasmeeaRecordRecited(t)
              : t.hifzSurah || t.murajaaSurah || t.tilawaSurah || t.rating,
        )
        .map((t) => t.studentId),
    );

    const recitedCount = activeStudents.filter((s) =>
      recitedStudentIds.has(s.id),
    ).length;
    const notRecitedCount = Math.max(0, studentsCount - recitedCount);

    const el1 = document.getElementById("val-stat-1");
    const el2 = document.getElementById("val-stat-2");
    const el3 = document.getElementById("val-stat-3");
    const el4 = document.getElementById("val-stat-4");
    const elRecited = document.getElementById("val-stat-recited-today");
    const elNotRecited = document.getElementById("val-stat-not-recited-today");

    if (el1) {
      document.getElementById("lbl-stat-1").textContent = "الطلاب";
      el1.textContent = studentsCount;
    }
    if (el2) {
      document.getElementById("lbl-stat-2").textContent = "المعلمون";
      el2.textContent = teachersCount;
    }
    if (el3) {
      document.getElementById("lbl-stat-3").textContent = "الحلقات";
      el3.textContent = circlesCount;
    }
    if (el4) {
      document.getElementById("lbl-stat-4").textContent = "حاضرون";
      el4.textContent = presentCount;
    }
    if (elRecited) elRecited.textContent = recitedCount;
    if (elNotRecited) elNotRecited.textContent = notRecitedCount;

    if (typeof renderTamayuzBoard === "function") {
      try {
        renderTamayuzBoard();
      } catch (e) {
        console.warn(e);
      }
    }
  }
}

// نافذة تفاصيل من سمّع ومن لم يسمّع مع قراءة التاريخ المختار
window.currentTasmeeaModalType = "recited";
window.openTasmeeaDetailsModal = function (type) {
  window.currentTasmeeaModalType = type;
  const titleEl = document.getElementById("tasmeea-details-modal-title");
  const tbody = document.getElementById("tasmeea-details-tbody");
  if (!tbody) return;

  const dashDateSelect = document.getElementById("dashboard-date-select");
  const todayStr =
    dashDateSelect && dashDateSelect.value
      ? dashDateSelect.value
      : new Date().toISOString().split("T")[0];

  let activeStudents = (window.appStore?.students || []).filter(
    (s) => s.status === "active",
  );

  // المعلم يرى فقط طلاب حلقاته
  const user = window.currentUser;
  if (user && user.role === window.ROLES.TEACHER) {
    const teacherObj = (window.appStore?.teachers || []).find(
      (t) =>
        t.userId === user.id ||
        t.id === user.teacherId ||
        t.id === user.id ||
        t.phone === user.phone,
    );
    const teacherId = teacherObj ? teacherObj.id : user.teacherId || user.id;
    const teacherCircleIds = (window.appStore?.circles || [])
      .filter(
        (c) =>
          (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacherId)) ||
          c.teacherId === teacherId,
      )
      .map((c) => c.id);
    activeStudents = activeStudents.filter((s) =>
      studentInAnyCircle(s, teacherCircleIds),
    );
  }

  const todayTasmeea = (window.appStore?.tasmeea || []).filter(
    (t) =>
      t.date === todayStr &&
      (typeof isTasmeeaRecordRecited !== "function" ||
        isTasmeeaRecordRecited(t)),
  );

  const tasmeeaMap = new Map();
  todayTasmeea.forEach((t) => tasmeeaMap.set(t.studentId, t));

  let list = [];
  if (type === "recited") {
    if (titleEl)
      titleEl.textContent = `📖 قائمة الطلاب الذين سمّعوا ليوم (${formatHijriDate(todayStr)})`;
    list = activeStudents.filter((s) => tasmeeaMap.has(s.id));
  } else {
    if (titleEl)
      titleEl.textContent = `⏳ قائمة الطلاب الذين لم يسمّعوا ليوم (${formatHijriDate(todayStr)})`;
    list = activeStudents.filter((s) => !tasmeeaMap.has(s.id));
  }

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="11" class="text-center text-muted p-4">لا توجد بيانات لهذه القائمة في هذا التاريخ</td></tr>`;
  } else {
    let html = "";
    list.forEach((s, idx) => {
      const circle = (window.appStore?.circles || []).find(
        (c) => c.id === s.circleId,
      );
      const circleName = circle ? circle.name : "غير مسجل";
      const tasm = tasmeeaMap.get(s.id) || {};
      const statusBadge =
        type === "recited"
          ? '<span class="badge badge-active">تم التسميع</span>'
          : '<span class="badge badge-danger">لم يسمّع</span>';

      html += `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td style="font-weight: 700;">${escapeHtml(s.name)}</td>
          <td><span style="font-weight: 600; color: var(--text-dark);">${escapeHtml(circleName)}</span></td>
          <td>${statusBadge}</td>
          <td>${tasmeeaSectionDisplay(tasm, "hifz", "—")}</td>
          <td>${tasmRatingBadgeHtml(tasm, "hifz")}</td>
          <td>${tasmeeaSectionDisplay(tasm, "murajaa", "—")}</td>
          <td>${tasmRatingBadgeHtml(tasm, "murajaa")}</td>
          <td>${tasmeeaSectionDisplay(tasm, "tilawa", "—")}</td>
          <td>${tasmRatingBadgeHtml(tasm, "tilawa")}</td>
          <td>${escapeHtml(tasm.studentNotes || tasm.adminNotes) || "—"}</td>
        </tr>
      `;
    });
    tbody.innerHTML = html;
  }

  openModal("modal-tasmeea-status-details");
};

window.filterTasmeeaDetailsModal = function () {
  const query = (
    document.getElementById("search-modal-tasmeea-status")?.value || ""
  )
    .trim()
    .toLowerCase();
  document.querySelectorAll("#tasmeea-details-tbody tr").forEach((row) => {
    row.style.display = row.textContent.toLowerCase().includes(query)
      ? ""
      : "none";
  });
};

window.exportTasmeeaDetailsExcel = function () {
  const table = document.getElementById("tasmeea-details-table");
  if (!table || table.rows.length <= 1) {
    alert("⚠️ لا توجد بيانات للتصدير!");
    return;
  }
  if (typeof XLSX === "undefined") {
    alert("⚠️ مكتبة Excel غير متوفرة!");
    return;
  }
  const dashDateSelect = document.getElementById("dashboard-date-select");
  const dateStr =
    dashDateSelect && dashDateSelect.value
      ? dashDateSelect.value
      : new Date().toISOString().split("T")[0];

  const wb = XLSX.utils.table_to_book(table, { sheet: "تسميع_الطلاب" });
  const fileName =
    window.currentTasmeeaModalType === "recited"
      ? "الطلاب_الذين_سمعوا"
      : "الطلاب_الذين_لم_يسمعوا";
  XLSX.writeFile(wb, `${fileName}_${dateStr}.xlsx`);
};

// تنزيل PDF المباشر الفوري
window.exportTasmeeaDetailsPDF = function () {
  const dashDateSelect = document.getElementById("dashboard-date-select");
  const dateStr =
    dashDateSelect?.value || new Date().toISOString().split("T")[0];
  const fileName =
    window.currentTasmeeaModalType === "recited"
      ? "الطلاب_الذين_سمعوا"
      : "الطلاب_الذين_لم_يسمعوا";

  if (typeof directDownloadPDF === "function") {
    directDownloadPDF(
      "tasmeea-details-table",
      `${fileName}_${dateStr}`,
      "تفاصيل تسميع الطلاب",
    );
  } else {
    window.print();
  }
};

// فتح نافذة الطباعة التفاعلية
window.printTasmeeaDetails = function () {
  printTableElement("tasmeea-details-table", "تفاصيل تسميع الطلاب");
};

window.handleUserProfileSave = function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const user = window.currentUser;
  if (!user) return;

  if (user.role !== window.ROLES.ADMIN) {
    alert("⚠️ هذه الخاصية متاحة لمدير المَجْمَع فقط.");
    return;
  }

  const newName = (
    document.getElementById("set-profile-name")?.value || ""
  ).trim();
  const newPhone = (
    document.getElementById("set-profile-phone")?.value || ""
  ).trim();
  const newPass = (
    document.getElementById("set-profile-password")?.value || ""
  ).trim();

  if (!newName) {
    alert("يرجى إدخال الاسم الكامل.");
    return;
  }

  user.name = newName;
  user.phone = newPhone;

  if (!window.appStore.users) window.appStore.users = [];
  let userRec = window.appStore.users.find(
    (u) =>
      u.id === user.id ||
      u.role === window.ROLES.ADMIN ||
      u.username === user.username ||
      u.username === "123456" ||
      u.username === "admin",
  );

  if (userRec) {
    userRec.name = newName;
    userRec.phone = newPhone;
    if (newPass) userRec.pass = newPass;
    delete userRec._localSeed;
    if (typeof saveToCloud === "function") {
      saveToCloud("users", userRec.id, userRec);
    }
  } else {
    userRec = {
      id: user.id || "u_admin_main",
      name: newName,
      role: window.ROLES.ADMIN,
      username: user.username || "123456",
      phone: newPhone,
      pass: newPass || "1234",
      status: "active",
      createdAt: Date.now(),
    };
    window.appStore.users.push(userRec);
    if (typeof saveToCloud === "function") {
      saveToCloud("users", userRec.id, userRec);
    }
  }

  if (typeof saveLocalStore === "function") saveLocalStore();

  localStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));

  const nameEl = document.getElementById("current-user-name");
  const welcomeEl = document.getElementById("welcome-message");
  const avatarEl = document.getElementById("current-user-avatar");
  if (nameEl) nameEl.textContent = newName;
  if (welcomeEl) welcomeEl.textContent = `مرحباً ${newName}`;
  if (typeof updateSidebarUserAvatar === "function")
    updateSidebarUserAvatar(user);

  if (newPass) offerBrowserToSavePassword(user, newPass);
  alert("✅ تم حفظ وتحديث البيانات الشخصية للمدير بنجاح!");
};

// رسالة "جاري تحميل البيانات" فوق الشاشة للمدير والمعلم وشاشة العرض، حين لا توجد على الجهاز
// نسخة محفوظة ويجري تحميلها من الخادم (بدل ظهور أصفار توحي بأن البيانات حُذفت)
window.updateDataLoadingOverlay = function () {
  const role = window.currentUser && window.currentUser.role;
  const staff =
    role === window.ROLES.ADMIN ||
    role === window.ROLES.TEACHER ||
    role === window.ROLES.SCREEN;
  let el = document.getElementById("data-loading-overlay");
  if (!staff || !window.__initialFullLoad) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.id = "data-loading-overlay";
    el.style.cssText =
      "position:fixed; inset:0; z-index:9000; background:rgba(255,255,255,0.96); display:flex; align-items:center; justify-content:center; padding:1rem;";
    document.body.appendChild(el);
  }
  el.innerHTML = window.__initialFullLoadFailed
    ? `<div style="text-align:center; max-width:360px;">
         <div style="font-size:2.2rem;">📶</div>
         <h3 style="color:#c62828; font-weight:800; margin:0.5rem 0;">تعذّر تحميل البيانات الآن</h3>
         <p style="color:#555; margin:0 0 1rem;">البيانات محفوظة في الخادم ولم يُحذف منها شيء. تأكد من الإنترنت ثم أعد المحاولة.</p>
         <button type="button" class="btn btn-primary" onclick="window.__initialFullLoadFailed=false; updateDataLoadingOverlay(); syncAndPurgeDataFromCloud({ forceFull: true });">🔄 إعادة المحاولة</button>
       </div>`
    : `<div style="text-align:center; max-width:360px;">
         <div style="font-size:2.2rem;">⏳</div>
         <h3 style="color:var(--primary-brown, #2E657E); font-weight:800; margin:0.5rem 0;">جاري تحميل البيانات...</h3>
         <p style="color:#555; margin:0;">قد يستغرق ذلك دقيقة في أول مرة على هذا الجهاز. البيانات محفوظة ولم يُحذف منها شيء.</p>
       </div>`;
};

window.handleLogout = function () {
  window.currentUser = null;
  if (typeof hideForcedPasswordOverlay === "function") hideForcedPasswordOverlay();
  if (typeof closeMyLook === "function" && document.getElementById("my-look-overlay"))
    closeMyLook(false);
  if (typeof applyMyLook === "function") applyMyLook();
  if (typeof ensureAssistantFab === "function") ensureAssistantFab();
  // إيقاف استماع شاشة العرض ومؤقتاتها حتى لا تستمر القراءات بعد الخروج
  if (typeof stopScreenLiveSync === "function") stopScreenLiveSync();
  if (typeof stopLiveUpdatesForUser === "function") stopLiveUpdatesForUser();
  document.getElementById("data-loading-overlay")?.remove();
  document.getElementById("pending-writes-indicator")?.remove();
  ["screenFlipTimer", "screenDataRefreshTimer", "screenDayChangeTimer"].forEach(
    (t) => {
      if (window[t]) clearInterval(window[t]);
      window[t] = null;
    },
  );
  if (window.autoLogoutTimer) clearTimeout(window.autoLogoutTimer);
  if (typeof window.clearWomenPayrollView === "function")
    window.clearWomenPayrollView();
  localStorage.removeItem(SESSION_USER_KEY);
  localStorage.removeItem(SESSION_TIME_KEY);
  showMainLoginView();
};

window.openModal = function (modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add("active");
};

window.closeModal = function (modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove("active");
};

// ==========================================================================
// خانات اختيار التاريخ بالهجري: كل <input type="date"> في البرنامج تُعرض كثلاث قوائم (اليوم،
// الشهر، السنة الهجرية). الخانة الأصلية تبقى في الصفحة مخفية وتحمل التاريخ الميلادي نفسه
// (YYYY-MM-DD) كما كانت تماماً، فكل الحفظ والبحث والفلاتر تعمل بلا أي تغيير. تُطبَّق تلقائياً
// على الخانات التي تُضاف لاحقاً أيضاً. إن لم يدعم المتصفح التقويم الهجري تبقى الخانة كما هي.
// ==========================================================================
(function initHijriDatePickers() {
  if (!window.HIJRI_SUPPORTED || typeof hijriPartsFromGregorianStr !== "function")
    return;
  const nativeValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  );
  const pad2 = (n) => String(n).padStart(2, "0");

  function currentHijriYear() {
    const p = hijriPartsFromGregorianStr(localGregorianStr(new Date()));
    return p ? p.y : 1448;
  }

  function enhance(input) {
    if (!input || input.dataset.hijriPicker || input.type !== "date") return;
    input.dataset.hijriPicker = "1";

    const wrap = document.createElement("span");
    wrap.className = "hijri-date-picker";
    const mk = (cls, label) => {
      const sel = document.createElement("select");
      sel.className = `form-control hijri-${cls}`;
      sel.setAttribute("aria-label", label);
      sel.title = label;
      return sel;
    };
    const daySel = mk("day", "اليوم (هجري)");
    const monthSel = mk("month", "الشهر (هجري)");
    const yearSel = mk("year", "السنة (هجري)");
    wrap.append(daySel, monthSel, yearSel);
    if (input.title) wrap.title = input.title;

    // الإلزام ينتقل للقوائم الظاهرة (الخانة المخفية الإلزامية تمنع الإرسال بلا رسالة)
    if (input.required) {
      input.required = false;
      input.dataset.hijriRequired = "1";
      [daySel, monthSel, yearSel].forEach((s) => (s.required = true));
    }
    input.classList.add("hijri-native-hidden");
    input.insertAdjacentElement("afterend", wrap);

    const buildDayOptions = (len, selected) => {
      let html = '<option value="">اليوم</option>';
      for (let d = 1; d <= len; d++) html += `<option value="${d}">${pad2(d)}</option>`;
      daySel.innerHTML = html;
      daySel.value = selected && selected <= len ? String(selected) : "";
    };

    const render = () => {
      const g = nativeValue.get.call(input);
      const p = g ? hijriPartsFromGregorianStr(g) : null;
      const cy = currentHijriYear();
      const years = new Set();
      for (let y = cy - 3; y <= cy + 1; y++) years.add(y);
      if (p) years.add(p.y);
      let yHtml = '<option value="">السنة</option>';
      Array.from(years)
        .sort((a, b) => a - b)
        .forEach((y) => {
          yHtml += `<option value="${y}">${y}</option>`;
        });
      yearSel.innerHTML = yHtml;
      let mHtml = '<option value="">الشهر</option>';
      for (let m = 1; m <= 12; m++)
        mHtml += `<option value="${m}">${pad2(m)} - ${window.HIJRI_MONTH_NAMES[m - 1]}</option>`;
      monthSel.innerHTML = mHtml;
      yearSel.value = p ? String(p.y) : "";
      monthSel.value = p ? String(p.m) : "";
      buildDayOptions(p ? hijriMonthLength(p.y, p.m) : 30, p ? p.d : null);
    };

    const commit = (ev) => {
      // إفراغ أي قائمة = إفراغ التاريخ كله (للخانات الاختيارية مثل "من تاريخ")
      if (ev && ev.target && ev.target.value === "") {
        daySel.value = "";
        monthSel.value = "";
        yearSel.value = "";
        if (nativeValue.get.call(input) !== "") {
          nativeValue.set.call(input, "");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }
        return;
      }
      const y = parseInt(yearSel.value, 10);
      const m = parseInt(monthSel.value, 10);
      let d = parseInt(daySel.value, 10);
      if (y && m) {
        const len = hijriMonthLength(y, m);
        if (d > len) d = len;
        buildDayOptions(len, d);
      }
      if (!y || !m || !d) return; // لم يكتمل الاختيار بعد
      const g = hijriToGregorianStr(y, m, d);
      if (!g) return;
      if (g !== nativeValue.get.call(input)) {
        nativeValue.set.call(input, g);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
    };
    [daySel, monthSel, yearSel].forEach((s) =>
      s.addEventListener("change", commit),
    );

    // أي ضبط برمجي للتاريخ (مثل وضع تاريخ اليوم تلقائياً) يُحدّث القوائم الهجرية فوراً
    Object.defineProperty(input, "value", {
      configurable: true,
      get() {
        return nativeValue.get.call(this);
      },
      set(v) {
        nativeValue.set.call(this, v);
        render();
      },
    });
    if (input.form) {
      input.form.addEventListener("reset", () => setTimeout(render, 0));
    }

    render();
  }

  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches('input[type="date"]')) enhance(root);
    root.querySelectorAll('input[type="date"]').forEach(enhance);
  }

  const start = () => {
    scan(document);
    new MutationObserver((mutations) => {
      mutations.forEach((mu) => mu.addedNodes.forEach((n) => scan(n)));
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
})();

// ==========================================================================
// دخول الطالب: كل الطلاب المطابقين للمدخل (الإخوة قد يشتركون في جوال ولي الأمر) ويُقبل منهم من
// تطابق كلمة مروره. يُقرأ حساب كل منهم من الخادم أولاً، فلا تُقبل كلمة مرور قديمة من نسخة جهاز
// قديمة ولا تُرفض الجديدة
// ==========================================================================
function buildStudentSessionUser(stu) {
  return {
    id: stu.id,
    name: stu.name,
    phone: stu.phone,
    role: window.ROLES.STUDENT,
    circleId: stu.circleId,
    photoURL: stu.photoURL || "",
    createdAt: stu.createdAt || Date.now(),
  };
}

function findStudentsByLoginId(identifier, fields) {
  const key = String(identifier || "").trim();
  if (!key) return [];
  return (window.appStore?.students || []).filter(
    (s) => s && fields.some((f) => s[f] && String(s[f]).trim() === key),
  );
}

async function resolveStudentLogin(identifier, passVal, fields) {
  const cands = findStudentsByLoginId(identifier, fields);
  if (!cands.length) return { status: "none" };
  const open = cands.filter(
    (s) =>
      s.status !== "archived" &&
      !window.isAccountBlocked({ role: window.ROLES.STUDENT, id: s.id }),
  );
  if (!open.length) return { status: "blocked", student: cands[0] };
  if (typeof refreshStudentAccountFromServer === "function") {
    await Promise.all(
      open.slice(0, 5).map((s) =>
        refreshStudentAccountFromServer(s).catch(() => false),
      ),
    );
  }
  const hit = open.find((s) => studentPasswordMatches(s, passVal));
  return hit ? { status: "ok", student: hit } : { status: "wrong" };
}

function runStudentLogin(identifier, passVal, fields, onWrong) {
  if (window.__studentLoginBusy) return;
  window.__studentLoginBusy = true;
  resolveStudentLogin(identifier, passVal, fields)
    .then((res) => {
      window.__studentLoginBusy = false;
      if (res.status === "blocked") {
        alert(
          res.student && res.student.status === "pending"
            ? "⚠️ طلب الالتحاق لم يُقبل بعد من إدارة المَجْمَع."
            : "⚠️ هذا الحساب موقوف (مؤرشف).",
        );
        return;
      }
      if (res.status !== "ok") {
        onWrong();
        return;
      }
      doLogin(buildStudentSessionUser(res.student), false);
    })
    .catch((e) => {
      window.__studentLoginBusy = false;
      console.warn("تعذّر التحقق من دخول الطالب:", e);
      alert("📶 تعذّر التحقق الآن. أعد المحاولة.");
    });
}

// ==========================================================================
// تغيير كلمة مرور الطالب إجبارياً: من دخل بكلمة المرور الافتراضية (1111) أو الضعيفة (1234) لا
// يرى شيئاً حتى يغيّرها، ولا تُغلق النافذة إلا بعد تأكيد الخادم للحفظ، فلا تظهر له بعد ذلك أبداً
// ==========================================================================
const FP_LOCK_SVG =
  '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const FP_CHECK_SVG = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>';

function ensureForcedPasswordStyles() {
  if (document.getElementById("fp-styles")) return;
  const st = document.createElement("style");
  st.id = "fp-styles";
  st.textContent = `
#force-pass-overlay{position:fixed;inset:0;z-index:100000;background:rgba(11,34,51,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:110px 18px 30px;direction:rtl;font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif}
#force-pass-overlay *{box-sizing:border-box}
#force-pass-overlay svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.fp-card{position:relative;width:100%;max-width:420px;background:#fff;color:#1a2531;border-radius:18px;padding:24px 20px 20px;box-shadow:0 1px 2px rgba(13,37,54,.05),0 8px 24px rgba(13,37,54,.07);border:1px solid rgba(13,37,54,.05);font-size:14px;line-height:1.5}
.fp-new{position:absolute;top:-10px;left:16px;background:#c9a24a;color:#241a02;font-size:10.5px;font-weight:700;padding:2px 9px;border-radius:999px;box-shadow:0 4px 12px rgba(201,162,74,.45)}
.fp-lock{width:64px;height:64px;border-radius:20px;margin:0 auto 12px;background:linear-gradient(135deg,#ecd9a4,#c9a24a);color:#2a1f05;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 24px rgba(201,162,74,.4)}
.fp-lock svg{width:30px!important;height:30px!important}
.fp-card h2{text-align:center;font-size:19px;font-weight:700;margin:0;color:#1a2531;font-family:inherit}
.fp-sub{text-align:center;font-size:13px;color:#6c7886;margin:4px 0 16px}
.fp-lbl{display:block;font-weight:600;font-size:13px;margin:0 2px 6px;color:#1a2531}
.fp-field{background:#f8f6f1;border:1.5px solid #e6dfcf;border-radius:14px;padding:0 14px;display:flex;align-items:center;gap:10px;color:#6c7886;transition:all .15s}
.fp-field:focus-within{border-color:#12849a;background:#fff;box-shadow:0 0 0 4px rgba(18,132,154,.12);color:#1a2531}
.fp-field input{flex:1;min-width:0;border:0;outline:0;background:transparent;padding:12px 0;font-size:16px;font-family:inherit;color:#1a2531;direction:ltr;text-align:right;letter-spacing:2px}
.fp-field input::placeholder{letter-spacing:0;color:#a2abb5;font-size:13px}
.fp-meter{display:flex;gap:5px;margin:8px 2px 0}
.fp-meter i{flex:1;height:5px;border-radius:5px;background:#e8e2d4;transition:background .2s}
.fp-meter i.on{background:#2e8b62}
.fp-rules{margin:12px 0 4px;font-size:12.5px}
.fp-rules div{display:flex;align-items:center;gap:7px;margin:4px 0;color:#a2abb5;font-weight:600;transition:color .15s}
.fp-rules div.ok{color:#2e8b62}
.fp-rules svg{width:16px!important;height:16px!important}
.fp-btn{display:flex;width:100%;align-items:center;justify-content:center;margin-top:10px;padding:13px;border:0;border-radius:14px;font-weight:700;font-size:14px;font-family:inherit;color:#fff;cursor:pointer;background:linear-gradient(135deg,#12849a,#0a5c71);box-shadow:0 8px 20px rgba(18,132,154,.35)}
.fp-btn:disabled{opacity:.5;cursor:not-allowed;box-shadow:none}
.fp-msg{display:none;margin-top:10px;background:#fbe8e5;color:#c84b3e;border-radius:12px;padding:9px 11px;font-size:12.5px;font-weight:600}
.fp-warn{background:#fdf1db;color:#7a5309;border-radius:12px;padding:9px 11px;font-size:12px;margin-top:12px;display:flex;gap:8px;align-items:flex-start}
.fp-warn svg{width:18px!important;height:18px!important}
.fp-out{display:block;margin:12px auto 0;background:none;border:0;color:#6c7886;font-size:12px;font-family:inherit;text-decoration:underline;cursor:pointer}
@media (min-width:700px){#force-pass-overlay{align-items:center;padding-top:30px}}
`;
  document.head.appendChild(st);
}

function forcedPasswordRules(p1, p2) {
  const a = String(p1 || "").trim();
  const b = String(p2 || "").trim();
  return {
    len: a.length >= 4,
    weak: a.length > 0 && !WEAK_STUDENT_PASSWORDS.includes(a),
    same: a.length > 0 && a === b,
  };
}

function forcedPasswordStrength(p) {
  const s = String(p || "").trim();
  if (!s) return 0;
  let n = 1;
  if (s.length >= 6) n++;
  if (/\d/.test(s) && /[^\d]/.test(s)) n++;
  if (s.length >= 8) n++;
  return Math.min(n, 4);
}

function updateForcedPasswordUi() {
  const p1 = document.getElementById("fp-pass1")?.value || "";
  const p2 = document.getElementById("fp-pass2")?.value || "";
  const r = forcedPasswordRules(p1, p2);
  const set = (id, ok) => document.getElementById(id)?.classList.toggle("ok", ok);
  set("fp-r-len", r.len);
  set("fp-r-weak", r.weak);
  set("fp-r-same", r.same);
  const strength = forcedPasswordStrength(p1);
  document
    .querySelectorAll("#force-pass-overlay .fp-meter i")
    .forEach((el, i) => el.classList.toggle("on", i < strength));
  const btn = document.getElementById("fp-save");
  if (btn && !btn.dataset.busy) btn.disabled = !(r.len && r.weak && r.same);
}

window.showForcedPasswordOverlay = function (user, stu) {
  ensureForcedPasswordStyles();
  if (document.getElementById("force-pass-overlay")) return;
  const firstName = String((stu && stu.name) || (user && user.name) || "")
    .trim()
    .split(/\s+/)[0];
  const ov = document.createElement("div");
  ov.id = "force-pass-overlay";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");
  ov.innerHTML = `
    <div class="fp-card">
      <span class="fp-new">جديد · إجباري أول دخول</span>
      <div class="fp-lock"><svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/><circle cx="12" cy="16" r="1.2"/></svg></div>
      <h2>أهلاً ${escapeHtml(firstName)}</h2>
      <div class="fp-sub">لحماية حسابك، اختر كلمة مرور جديدة قبل المتابعة.<br>هذه الخطوة مرة واحدة فقط.</div>
      <label class="fp-lbl" for="fp-pass1">كلمة المرور الجديدة</label>
      <div class="fp-field">${FP_LOCK_SVG}<input id="fp-pass1" type="password" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="اكتب كلمة المرور الجديدة"></div>
      <div class="fp-meter"><i></i><i></i><i></i><i></i></div>
      <label class="fp-lbl" for="fp-pass2" style="margin-top:12px">تأكيد كلمة المرور</label>
      <div class="fp-field">${FP_LOCK_SVG}<input id="fp-pass2" type="password" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="أعد كتابتها"></div>
      <div class="fp-rules">
        <div id="fp-r-len">${FP_CHECK_SVG}٤ أرقام أو حروف على الأقل</div>
        <div id="fp-r-weak">${FP_CHECK_SVG}ليست 1111 ولا 1234</div>
        <div id="fp-r-same">${FP_CHECK_SVG}الكلمتان متطابقتان</div>
      </div>
      <button type="button" class="fp-btn" id="fp-save" disabled onclick="submitForcedPassword()">حفظ ومتابعة</button>
      <div class="fp-msg" id="fp-msg"></div>
      <div class="fp-warn"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg><span>ولي الأمر يدخل بنفس الحساب، فأخبره بكلمة المرور الجديدة.</span></div>
      <button type="button" class="fp-out" onclick="handleLogout()">تسجيل الخروج</button>
    </div>`;
  document.body.appendChild(ov);
  ["fp-pass1", "fp-pass2"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("input", updateForcedPasswordUi);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const btn = document.getElementById("fp-save");
        if (btn && !btn.disabled) submitForcedPassword();
      }
    });
  });
  updateForcedPasswordUi();
};

window.hideForcedPasswordOverlay = function () {
  document.getElementById("force-pass-overlay")?.remove();
};

function showForcedPasswordMsg(text) {
  const el = document.getElementById("fp-msg");
  if (!el) return;
  el.textContent = text || "";
  el.style.display = text ? "block" : "none";
}

function studentPassSaveErrorText(reason) {
  if (reason === "offline")
    return "📶 لا يوجد اتصال بالإنترنت. اتصل بالإنترنت ثم اضغط «حفظ ومتابعة» مرة أخرى.";
  if (reason === "timeout")
    return "📶 الاتصال بطيء ولم يتأكد الحفظ بعد. تأكد من الإنترنت ثم اضغط «حفظ ومتابعة» مرة أخرى.";
  return "⚠️ تعذّر حفظ كلمة المرور الآن. أعد المحاولة بعد قليل.";
}

window.submitForcedPassword = async function () {
  const user = window.currentUser;
  if (!user || user.role !== window.ROLES.STUDENT) {
    hideForcedPasswordOverlay();
    return;
  }
  const p1 = (document.getElementById("fp-pass1")?.value || "").trim();
  const p2 = (document.getElementById("fp-pass2")?.value || "").trim();
  const r = forcedPasswordRules(p1, p2);
  if (!(r.len && r.weak && r.same)) {
    updateForcedPasswordUi();
    return;
  }
  const btn = document.getElementById("fp-save");
  if (btn) {
    btn.dataset.busy = "1";
    btn.disabled = true;
    btn.textContent = "جارٍ الحفظ…";
  }
  showForcedPasswordMsg("");
  let res;
  try {
    res = await saveStudentNewPassword(user, p1);
  } catch (e) {
    console.warn(e);
    res = { ok: false, reason: "failed" };
  }
  if (btn) {
    delete btn.dataset.busy;
    btn.textContent = "حفظ ومتابعة";
  }
  if (!res || !res.ok) {
    showForcedPasswordMsg(studentPassSaveErrorText(res && res.reason));
    updateForcedPasswordUi();
    return;
  }
  hideForcedPasswordOverlay();
  const stu = (window.appStore?.students || []).find((s) => s.id === user.id);
  offerBrowserToSavePassword(
    { ...user, username: (stu && (stu.nationalId || stu.phone)) || user.phone },
    p1,
  );
  alert("✅ تم حفظ كلمة المرور الجديدة. استعملها في كل دخول قادم.");
};

// final = نسخة الخادم وصلت (أو انتهى الانتظار): إن لم يوجد حساب أصلاً فكلمة مروره هي الافتراضية
window.checkForcedStudentPassword = function (final) {
  const u = window.currentUser;
  if (!u || u.role !== window.ROLES.STUDENT) {
    hideForcedPasswordOverlay();
    return;
  }
  const stu = (window.appStore?.students || []).find(
    (s) => String(s.id) === String(u.id),
  ) || { id: u.id, name: u.name };
  let need = studentNeedsPasswordChange(stu);
  if (need === null && final) need = true;
  if (need === true) showForcedPasswordOverlay(u, stu);
  else if (need === false) hideForcedPasswordOverlay();
};

// بعد الدخول: الدخول الجديد قُرئ حسابه من الخادم للتو فيُفحص فوراً. الجلسة المحفوظة تنتظر وصول
// حسابه من الخادم (المزامنة الخاصة بالطالب) حتى لا تظهر النافذة لمن غيّرها من جهاز آخر
window.scheduleForcedStudentPasswordCheck = function (isAutoSession) {
  clearTimeout(window.__fpCheckTimer);
  const u = window.currentUser;
  if (!u || u.role !== window.ROLES.STUDENT) {
    hideForcedPasswordOverlay();
    return;
  }
  if (!isAutoSession) {
    checkForcedStudentPassword(true);
    return;
  }
  window.__fpCheckTimer = setTimeout(() => checkForcedStudentPassword(true), 9000);
};

// تستدعيها مزامنة الطالب بعد قراءة حسابه من الخادم
window.onStudentAccountLoaded = function () {
  clearTimeout(window.__fpCheckTimer);
  checkForcedStudentPassword(true);
  if (typeof applyMyLook === "function") applyMyLook();
};

// ==========================================================================
// «مظهري»: كل مستخدم (مدير، معلم، طالب) يختار لنفسه الألوان والوضع الليلي والخط وحجمه والحواف
// وكثافة العرض. يخصّه وحده ولا يغيّر هوية المنصة عند غيره. يُحفظ في جهازه، وفي حسابه أيضاً (حقل
// myLook فقط) ليصل لأجهزته الأخرى. «حسب المنصة» = يبقى على ما يختاره المدير للجميع
// ==========================================================================
const MY_LOOK_STORE_KEY = "HALAQA2_MY_LOOKS_V1";
const MY_LOOK_ACTIVE_KEY = "HALAQA2_MY_LOOK_ACTIVE";
const MY_LOOK_DEFAULT = {
  theme: "",
  mode: "day",
  font: "",
  size: 100,
  radius: "",
  density: "comfy",
};
const MY_LOOK_THEMES = [
  { key: "", label: "حسب المنصة" },
  { key: "huda", label: "الهدى", sw: ["#0a5c71", "#f6f2e9", "#c9a24a"] },
  { key: "classic", label: "الأساسية", sw: ["#0a5c71", "#f8fafc", "#c59b27"] },
  { key: "islamic", label: "الإسلامي", sw: ["#0e5a55", "#f1f2ea", "#b8913a"] },
  { key: "modern", label: "العصري", sw: ["#0b6e77", "#f3f5f6", "#9fd3d8"] },
  { key: "heritage", label: "التراثي", sw: ["#5a3a23", "#ece0c7", "#b8913a"] },
  { key: "burgundy", label: "العنابي", sw: ["#7b1e34", "#f4eeeb", "#c09a4a"] },
  { key: "olive", label: "الزيتوني", sw: ["#5b6b2e", "#f1f0e5", "#a8893d"] },
  { key: "sky", label: "السماوي", sw: ["#2f7fb5", "#eef5fa", "#f2b84b"] },
  { key: "night", label: "الليلي", sw: ["#0e161d", "#cdd1d6", "#74c7d2"] },
];
const MY_LOOK_FONTS = [
  { key: "", label: "حسب المنصة", css: "" },
  { key: "plex", label: "بلكس", css: '"IBM Plex Sans Arabic", "Tajawal", sans-serif' },
  { key: "tajawal", label: "تجوّل", css: '"Tajawal", "Cairo", sans-serif' },
  { key: "cairo", label: "القاهرة", css: '"Cairo", "Tajawal", sans-serif' },
  { key: "amiri", label: "أميري", css: '"Amiri", "Cairo", serif' },
];
const MY_LOOK_RADIUS = {
  sharp: ["4px", "6px", "8px"],
  round: ["14px", "22px", "28px"],
};

function normalizeMyLook(raw) {
  const l = { ...MY_LOOK_DEFAULT, ...(raw && typeof raw === "object" ? raw : {}) };
  if (!MY_LOOK_THEMES.some((t) => t.key === l.theme)) l.theme = "";
  if (!["day", "night", "auto"].includes(l.mode)) l.mode = "day";
  if (!MY_LOOK_FONTS.some((f) => f.key === l.font)) l.font = "";
  l.size = Math.min(130, Math.max(85, Math.round(Number(l.size) / 5) * 5 || 100));
  if (!["", "sharp", "round"].includes(l.radius)) l.radius = "";
  if (!["comfy", "dense"].includes(l.density)) l.density = "comfy";
  return l;
}

function myLookIsDefault(l) {
  const n = normalizeMyLook(l);
  return Object.keys(MY_LOOK_DEFAULT).every((k) => n[k] === MY_LOOK_DEFAULT[k]);
}

function myLookUserKey(u) {
  return u && u.id ? `${u.role}:${u.id}` : "";
}

function readMyLookStore() {
  try {
    const v = JSON.parse(localStorage.getItem(MY_LOOK_STORE_KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch (e) {
    return {};
  }
}

function writeMyLookStore(store) {
  try {
    localStorage.setItem(MY_LOOK_STORE_KEY, JSON.stringify(store));
  } catch (e) {}
}

// سجل حساب المستخدم في users (لا يُكتب في الحساب الاحتياطي المحلي ولا في حساب غير موجود)
function myLookAccountRec(u) {
  if (!u) return null;
  const users = window.appStore?.users || [];
  const ids =
    u.role === window.ROLES.TEACHER ? [u.userId, u.id] : [u.id];
  for (const id of ids) {
    if (!id) continue;
    const r = users.find((x) => x && !x._localSeed && String(x.id) === String(id));
    if (r) return r;
  }
  return null;
}

function myLookAllowedFor(u) {
  return !!(u && u.role && u.role !== window.ROLES.SCREEN);
}

// مظهر المستخدم الحالي: الأحدث بين نسخة الجهاز ونسخة الحساب
window.getMyLook = function () {
  const u = window.currentUser;
  if (!myLookAllowedFor(u)) return null;
  const key = myLookUserKey(u);
  const store = readMyLookStore();
  const local = store[key];
  const rec = myLookAccountRec(u);
  const acct = rec && rec.myLook && typeof rec.myLook === "object" ? rec.myLook : null;
  let best = local || null;
  if (acct && (!local || (Number(acct.at) || 0) > (Number(local.at) || 0))) {
    best = acct;
    store[key] = acct;
    writeMyLookStore(store);
  }
  return best ? normalizeMyLook(best) : null;
};

function systemPrefersDark() {
  try {
    return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  } catch (e) {
    return false;
  }
}

function myLookShownTheme(look) {
  if (!look) return null;
  if (look.mode === "night" || (look.mode === "auto" && systemPrefersDark()))
    return "night";
  return look.theme || null;
}

// تستعملها applyAppTheme: الهوية التي تُعرض لهذا المستخدم بدل هوية المنصة (أو null)
window.getMyLookShownTheme = function () {
  return myLookShownTheme(
    window.__myLookPreview !== undefined ? window.__myLookPreview : window.__myLookCurrent,
  );
};

function paintMyLook(look) {
  ensureMyLookStyles();
  const root = document.documentElement;
  const font = look ? MY_LOOK_FONTS.find((f) => f.key === look.font) : null;
  if (font && font.css) root.style.setProperty("--font-family", font.css);
  else root.style.removeProperty("--font-family");
  root.style.fontSize = look && look.size !== 100 ? `${look.size}%` : "";
  const rad = look ? MY_LOOK_RADIUS[look.radius] : null;
  ["--radius-sm", "--radius-md", "--radius-lg"].forEach((v, i) => {
    if (rad) root.style.setProperty(v, rad[i]);
    else root.style.removeProperty(v);
  });
  root.classList.toggle("my-look-dense", !!(look && look.density === "dense"));
  if (typeof applyAppTheme === "function")
    applyAppTheme(window.savedAppTheme || "classic", false);
}

// تطبيق مظهر المستخدم الحالي (أو إزالته عند الخروج/لمن لا مظهر له)
window.applyMyLook = function () {
  const look = window.getMyLook();
  window.__myLookCurrent = look && !myLookIsDefault(look) ? look : null;
  if (window.__myLookPreview !== undefined) return;
  paintMyLook(window.__myLookCurrent);
  try {
    if (window.__myLookCurrent)
      localStorage.setItem(MY_LOOK_ACTIVE_KEY, JSON.stringify(window.__myLookCurrent));
    else localStorage.removeItem(MY_LOOK_ACTIVE_KEY);
  } catch (e) {}
};

try {
  const mq = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    const l = window.__myLookPreview !== undefined ? window.__myLookPreview : window.__myLookCurrent;
    if (l && l.mode === "auto") paintMyLook(l);
  };
  if (mq && mq.addEventListener) mq.addEventListener("change", onChange);
  else if (mq && mq.addListener) mq.addListener(onChange);
} catch (e) {}

function ensureMyLookStyles() {
  if (document.getElementById("mylook-styles")) return;
  const st = document.createElement("style");
  st.id = "mylook-styles";
  st.textContent = `
@media screen{
html.my-look-dense .card{padding:.9rem;margin-bottom:.9rem}
html.my-look-dense .stat-card{padding:.85rem .8rem}
html.my-look-dense .data-table th,html.my-look-dense .data-table td{padding:.5rem .65rem}
html.my-look-dense .form-control{padding:.5rem .75rem}
html.my-look-dense .btn{padding:.45rem 1rem}
html.my-look-dense .form-group{margin-bottom:.7rem}
}
#my-look-overlay{position:fixed;inset:0;z-index:99990;background:rgba(11,34,51,.45);display:flex;justify-content:center;align-items:stretch;direction:rtl;font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif;font-size:14px;line-height:1.5}
#my-look-overlay *{box-sizing:border-box}
#my-look-overlay svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.ml-sheet{position:relative;width:100%;max-width:480px;background:#f6f2e9;color:#1a2531;display:flex;flex-direction:column;height:100%;box-shadow:0 0 40px rgba(0,0,0,.25)}
.ml-bar{height:64px;flex:none;display:flex;align-items:center;gap:10px;padding:0 16px;background:#fff;border-bottom:1px solid #ebe4d4}
.ml-bar b{font-size:16px;display:block;font-weight:700}
.ml-bar small{font-size:11.5px;color:#6c7886}
.ml-back{width:36px;height:36px;border-radius:11px;background:#f2eee5;display:flex;align-items:center;justify-content:center;border:0;cursor:pointer;color:#1a2531}
.ml-chip{display:inline-flex;align-items:center;font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:999px;background:#f7eccf;color:#8a6a16;white-space:nowrap}
.ml-wrap{flex:1;overflow-y:auto;padding:12px 14px 90px}
.ml-sec{background:#fff;border-radius:18px;box-shadow:0 1px 2px rgba(13,37,54,.05),0 8px 24px rgba(13,37,54,.07);border:1px solid rgba(13,37,54,.05);padding:13px;margin-bottom:10px}
.ml-sec h4{font-size:13.5px;font-weight:700;margin:0 0 9px;color:#1a2531;font-family:inherit}
.ml-themes{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.ml-th{border:1.5px solid #ebe4d4;border-radius:14px;padding:8px 6px 7px;text-align:center;font-size:11.5px;font-weight:600;position:relative;cursor:pointer;background:#fff;color:#1a2531;font-family:inherit}
.ml-th .sw{height:34px;border-radius:9px;display:flex;overflow:hidden;margin-bottom:5px}
.ml-th .sw i{display:block}
.ml-th .sw.auto{background:repeating-linear-gradient(135deg,#efe9dc 0 7px,#fff 7px 14px);align-items:center;justify-content:center;color:#6c7886;font-style:normal;font-size:16px}
.ml-th.on{border-color:#12849a;box-shadow:0 0 0 3px rgba(18,132,154,.14)}
.ml-th.on::after{content:"✓";position:absolute;top:-7px;left:-7px;width:20px;height:20px;border-radius:50%;background:#12849a;color:#fff;font-size:12px;line-height:20px}
.ml-seg{display:flex;background:#efe9dc;border-radius:12px;padding:4px;gap:4px}
.ml-seg button{flex:1;text-align:center;padding:7px 4px;border-radius:9px;font-weight:600;font-size:12.5px;color:#6c7886;border:0;background:transparent;cursor:pointer;font-family:inherit}
.ml-seg button.on{background:#fff;color:#0a5c71;box-shadow:0 2px 8px rgba(13,37,54,.1)}
.ml-fonts{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.ml-fonts button{text-align:center;border:1.5px solid #ebe4d4;border-radius:12px;padding:7px 2px;font-size:13px;background:#fff;color:#1a2531;cursor:pointer}
.ml-fonts button.on{border-color:#12849a;color:#0a5c71;font-weight:700;background:#f2f9fa}
.ml-slider{display:flex;align-items:center;gap:10px;margin-top:12px;font-weight:700;color:#6c7886}
.ml-slider input{flex:1;accent-color:#12849a;height:6px}
.ml-size-val{font-size:11.5px;color:#6c7886;text-align:center;margin-top:2px}
.ml-foot{position:absolute;left:14px;right:14px;bottom:16px;display:flex;gap:8px}
.ml-save{flex:1;display:flex;align-items:center;justify-content:center;padding:13px;border:0;border-radius:14px;font-weight:700;font-size:14px;font-family:inherit;color:#fff;cursor:pointer;background:linear-gradient(135deg,#12849a,#0a5c71);box-shadow:0 8px 20px rgba(18,132,154,.35)}
.ml-reset{padding:13px 14px;border-radius:14px;font-weight:700;font-size:13px;font-family:inherit;cursor:pointer;background:#fff;color:#0a5c71;border:1.5px solid #cfe3e7}
@media (min-width:700px){#my-look-overlay{align-items:center;padding:20px}.ml-sheet{height:auto;max-height:92vh;border-radius:20px;overflow:hidden}.ml-wrap{padding-bottom:84px}}
`;
  document.head.appendChild(st);
}

let myLookDraft = null;

function renderMyLookSheet() {
  const box = document.getElementById("my-look-body");
  if (!box || !myLookDraft) return;
  const d = myLookDraft;
  const themes = MY_LOOK_THEMES.map((t) => {
    const sw = t.sw
      ? `<div class="sw"><i style="flex:6;background:${t.sw[0]}"></i><i style="flex:3;background:${t.sw[1]}"></i><i style="flex:1;background:${t.sw[2]}"></i></div>`
      : `<div class="sw auto"><i>⟲</i></div>`;
    return `<button type="button" class="ml-th${d.theme === t.key ? " on" : ""}" onclick="setMyLookDraft('theme','${t.key}')">${sw}${t.label}</button>`;
  }).join("");
  const seg = (field, opts) =>
    `<div class="ml-seg">${opts
      .map(
        ([v, label]) =>
          `<button type="button" class="${d[field] === v ? "on" : ""}" onclick="setMyLookDraft('${field}','${v}')">${label}</button>`,
      )
      .join("")}</div>`;
  const fonts = MY_LOOK_FONTS.map(
    (f) =>
      `<button type="button" class="${d.font === f.key ? "on" : ""}" style="font-family:${(f.css || "inherit").replace(/"/g, "'")}" onclick="setMyLookDraft('font','${f.key}')">${f.label}</button>`,
  ).join("");
  box.innerHTML = `
    <div class="ml-sec"><h4>الهوية والألوان</h4><div class="ml-themes">${themes}</div></div>
    <div class="ml-sec"><h4>الوضع</h4>${seg("mode", [["day", "نهاري"], ["night", "ليلي"], ["auto", "حسب الجوال"]])}</div>
    <div class="ml-sec"><h4>الخط</h4><div class="ml-fonts">${fonts}</div>
      <div class="ml-slider"><span style="font-size:12px">أ</span><input type="range" min="85" max="130" step="5" value="${d.size}" oninput="setMyLookDraft('size', this.value, true)" aria-label="حجم الخط"><span style="font-size:19px">أ</span></div>
      <div class="ml-size-val" id="ml-size-val">حجم الخط: ${d.size === 100 ? "عادي" : d.size + "٪"}</div>
    </div>
    <div class="ml-sec"><h4>الحواف وكثافة العرض</h4>
      <div style="margin-bottom:8px">${seg("radius", [["sharp", "حادة"], ["", "متوسطة"], ["round", "دائرية"]])}</div>
      ${seg("density", [["comfy", "مريح"], ["dense", "مضغوط"]])}
    </div>`;
}

window.setMyLookDraft = function (field, value, fromSlider) {
  if (!myLookDraft) return;
  myLookDraft[field] = field === "size" ? Number(value) : value;
  myLookDraft = normalizeMyLook(myLookDraft);
  window.__myLookPreview = myLookIsDefault(myLookDraft) ? null : myLookDraft;
  paintMyLook(window.__myLookPreview);
  if (fromSlider) {
    const lbl = document.getElementById("ml-size-val");
    if (lbl)
      lbl.textContent = `حجم الخط: ${myLookDraft.size === 100 ? "عادي" : myLookDraft.size + "٪"}`;
  } else {
    renderMyLookSheet();
  }
};

window.openMyLook = function () {
  const u = window.currentUser;
  if (!myLookAllowedFor(u)) return;
  ensureMyLookStyles();
  document.getElementById("my-look-overlay")?.remove();
  myLookDraft = normalizeMyLook(window.getMyLook() || MY_LOOK_DEFAULT);
  const ov = document.createElement("div");
  ov.id = "my-look-overlay";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");
  ov.innerHTML = `
    <div class="ml-sheet">
      <div class="ml-bar">
        <button type="button" class="ml-back" onclick="closeMyLook(false)" aria-label="رجوع"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
        <div style="flex:1"><b>مظهري</b><small>يخصّك وحدك ولا يؤثر على غيرك</small></div>
        <span class="ml-chip">جديد</span>
      </div>
      <div class="ml-wrap" id="my-look-body"></div>
      <div class="ml-foot">
        <button type="button" class="ml-reset" onclick="resetMyLookDraft()">الافتراضي</button>
        <button type="button" class="ml-save" onclick="saveMyLook()">حفظ مظهري</button>
      </div>
    </div>`;
  ov.addEventListener("click", (e) => {
    if (e.target === ov) closeMyLook(false);
  });
  document.body.appendChild(ov);
  renderMyLookSheet();
};

window.resetMyLookDraft = function () {
  myLookDraft = normalizeMyLook(MY_LOOK_DEFAULT);
  window.__myLookPreview = null;
  paintMyLook(null);
  renderMyLookSheet();
};

window.closeMyLook = function (keep) {
  document.getElementById("my-look-overlay")?.remove();
  myLookDraft = null;
  delete window.__myLookPreview;
  if (!keep) paintMyLook(window.__myLookCurrent || null);
};

window.saveMyLook = function () {
  const u = window.currentUser;
  if (!myLookAllowedFor(u) || !myLookDraft) return;
  const look = { ...normalizeMyLook(myLookDraft), at: Date.now() };
  const store = readMyLookStore();
  store[myLookUserKey(u)] = look;
  writeMyLookStore(store);
  // في الحساب: حقل المظهر فقط، بلا تغيير ختم وقت السجل (لا يمس كلمة المرور ولا غيرها)
  const rec = myLookAccountRec(u);
  if (rec && typeof saveToCloud === "function") {
    rec.myLook = look;
    saveToCloud("users", rec.id, { id: rec.id, myLook: look }, false, {
      keepLocalStamp: true,
    });
  }
  closeMyLook(true);
  applyMyLook();
  alert("✅ تم حفظ مظهرك. يظهر لك وحدك في كل دخول.");
};

// «سمّعوا» (البند 1): تقدير كل قسم وحده (الدرس الجديد، المراجعة، التلاوة) بدل تقدير عام
window.tasmRatingBadgeHtml = function (tasm, section) {
  if (!tasm) return "—";
  if (
    typeof isTasmeeaSectionStopped === "function" &&
    isTasmeeaSectionStopped(tasm, section)
  )
    return "—";
  const field = {
    hifz: "hifzRating",
    murajaa: "murajaaRating",
    tilawa: "tilawaRating",
  }[section];
  let v = String((field && tasm[field]) || "").trim();
  if (!v && section === "hifz") v = String(tasm.rating || "").trim();
  if (!v || v === "—" || v === "-") return "—";
  const color = v.includes("ممتاز")
    ? "#2e7d32"
    : v.includes("جيد جد")
      ? "#1565c0"
      : v === "جيد"
        ? "#b78103"
        : "#c62828";
  return `<span class="badge" style="background:${color}; color:#fff;">${escapeHtml(v)}</span>`;
};

// ==========================================================================
// «الصلاحيات» (وافق عليها صاحب البرنامج 2026-12-22): المدير يحدد لكل حساب ما يفتحه ويعمله.
// - من لا صلاحيات له يبقى على وضعه الحالي تماماً (لا يتغيّر شيء).
// - معلم أو الموظف: كل صلاحية تفتح له قسمها كما يراه المدير (داخل ذلك القسم فقط).
// - المدير الآخر: يبقى كاملاً، أو يُقيَّد بما يُختار له. لا يعدّل أحد صلاحياته بنفسه، ويبقى
//   دائماً مدير واحد كامل على الأقل.
// تُحفظ في حساب الشخص نفسه: users/{id}.perms (بالدمج، فلا يُمس أي حقل آخر في الحساب).
// ==========================================================================
window.PERM_DEFS = [
  { key: "students", label: "إدارة الطلاب: الإضافة والقبول والنقل والأرشفة" },
  { key: "circles", label: "إدارة الحلقات" },
  { key: "teachers", label: "إدارة المعلمين وحساباتهم" },
  { key: "attendance", label: "تحضير الطلاب لكل الحلقات" },
  { key: "teacherAttendance", label: "تحضير المعلمين" },
  { key: "tasmeea", label: "التسميع لكل الحلقات وإلغاء الاعتماد" },
  { key: "tests", label: "الاختبارات" },
  { key: "tamayuz", label: "التميز وشاشة العرض" },
  { key: "reports", label: "التقارير" },
  { key: "payroll", label: "المسير", levels: true },
  { key: "finance", label: "الإيرادات والمصروفات" },
  { key: "notifications", label: "الإشعارات والرسائل لكل الحسابات" },
  { key: "accounts", label: "الحسابات وكلمات المرور" },
  { key: "settings", label: "الإعدادات والهوية والنسخة الاحتياطية" },
];

// برنامج النساء: المسير للمديرة فقط، فيُعرض لصاحبة «الاطلاع» كما تراه المديرة لكن بلا خانات تعديل
const PAYROLL_VIEW_ELEV = false;

const PERM_VIEWS = {
  "view-circles": ["circles", "students", "teachers", "teacherAttendance"],
  "view-attendance": ["attendance"],
  "view-tasmeea": ["tasmeea"],
  "view-tasmeea-kashf": ["tasmeea"],
  "view-tests": ["tests"],
  "view-screen": ["tamayuz"],
  "view-reports": ["reports"],
  "view-finance": ["finance", "payroll"],
  "view-notifications": ["notifications"],
  "view-accounts": ["accounts"],
  "view-settings": ["settings"],
};

function permRealRole() {
  const u = window.currentUser;
  if (!u) return "";
  return u.__realRole || u.role || "";
}

function permUserRecord() {
  const u = window.currentUser;
  if (!u) return null;
  const users = window.appStore?.users || [];
  return (
    (u.userId && users.find((x) => String(x.id) === String(u.userId))) ||
    users.find((x) => String(x.id) === String(u.id)) ||
    u
  );
}

function isMyUserRecord(rec) {
  const u = window.currentUser;
  if (!u || !rec) return false;
  return String(rec.id) === String(u.id) || (u.userId && String(rec.id) === String(u.userId));
}

function currentUserPerms() {
  const r = permUserRecord();
  const p = r && r.perms;
  return p && typeof p === "object" && !Array.isArray(p) ? p : null;
}

function permValueGranted(v, level) {
  if (level === "edit") return v === true || v === "edit";
  return v === true || v === "view" || v === "edit";
}

window.isRestrictedAdmin = function () {
  const p = currentUserPerms();
  return permRealRole() === "admin" && Boolean(p && p.restricted);
};

window.hasPerm = function (key, level) {
  const role = permRealRole();
  const p = currentUserPerms();
  if (role === "admin") {
    if (!p || !p.restricted) return true;
    return permValueGranted(p[key], level);
  }
  if (role === "teacher") return Boolean(p) && permValueGranted(p[key], level);
  return false;
};

function teacherHasAnyPerm() {
  if (permRealRole() !== "teacher") return false;
  const p = currentUserPerms();
  return Boolean(p) && PERM_DEFS.some((d) => permValueGranted(p[d.key]));
}

// هل يعمل معلم في هذا القسم كما يعمل المدير؟
function permElevatesView(viewId) {
  if (permRealRole() !== "teacher") return false;
  if (viewId === "view-finance")
    return hasPerm("finance") || hasPerm("payroll", PAYROLL_VIEW_ELEV ? undefined : "edit");
  const keys = PERM_VIEWS[viewId];
  return Boolean(keys) && keys.some((k) => hasPerm(k));
}

function permAllowsView(viewId) {
  const keys = PERM_VIEWS[viewId];
  return Boolean(keys) && keys.some((k) => hasPerm(k));
}

// --- رفع الدور مؤقتاً داخل القسم المسموح فقط (لا يُحفظ أبداً في الجلسة) ---
let __permElev = 0;
let __permSuppress = 0;

function installPermRoleGetter(user) {
  if (!user || user.__permGetter) return;
  const real = user.role;
  Object.defineProperty(user, "__realRole", {
    value: real,
    writable: true,
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(user, "role", {
    get() {
      return __permElev > 0 && __permSuppress === 0 && this.__realRole === "teacher"
        ? "admin"
        : this.__realRole;
    },
    set(v) {
      this.__realRole = v;
    },
    enumerable: true,
    configurable: true,
  });
  // أي حفظ للجلسة (JSON) يحفظ الدور الحقيقي دائماً
  Object.defineProperty(user, "toJSON", {
    value() {
      const o = {};
      Object.keys(this).forEach((k) => {
        o[k] = this[k];
      });
      o.role = this.__realRole;
      return o;
    },
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(user, "__permGetter", {
    value: true,
    enumerable: false,
    configurable: true,
  });
}

window.withPermElevation = function (viewId, fn) {
  if (!permElevatesView(viewId)) return fn();
  __permElev++;
  try {
    return fn();
  } finally {
    __permElev--;
  }
};

function withoutPermElevation(fn) {
  __permSuppress++;
  try {
    return fn();
  } finally {
    __permSuppress--;
  }
}

function permEventView(target) {
  if (!target || !target.closest) return null;
  if (target.closest(".sidebar, #mobile-bottom-nav, .top-header")) return null;
  const sec = target.closest(".content-view");
  if (sec) return sec.id;
  const active = document.querySelector(".content-view.active");
  return active ? active.id : null;
}

["pointerdown", "mousedown", "click", "change", "input", "submit", "keydown", "keyup"].forEach(
  (type) => {
    window.addEventListener(
      type,
      (e) => {
        if (!window.currentUser || !teacherHasAnyPerm()) return;
        const view = permEventView(e.target);
        if (!view || !permElevatesView(view)) return;
        __permElev++;
        let done = false;
        const end = () => {
          if (done) return;
          done = true;
          __permElev--;
        };
        window.addEventListener(type, end, { once: true });
        setTimeout(end, 0);
      },
      true,
    );
  },
);

// دوال رسم كل قسم: تُرسم كما يراها المدير لصاحب الصلاحية (حتى لو رُسمت بعد تحميل متأخر)
const PERM_RENDER_FNS = {
  "view-circles": [
    "renderCirclesCards",
    "renderTeachersTable",
    "renderStudentsTable",
    "renderTeachersAttendanceTable",
    "switchComplexSection",
    "switchTeacherSubTab",
  ],
  "view-attendance": ["renderAttendanceTable"],
  "view-tasmeea": ["renderTasmeeaStudents"],
  "view-tasmeea-kashf": ["renderTasmeeaKashfStudents"],
  "view-tests": ["renderTestsTable"],
  "view-screen": ["renderScreenView", "renderTamayuzControlCard"],
  "view-finance": ["renderFinanceReports", "switchFinanceSubTab"],
  "view-notifications": ["renderNotificationsView"],
  "view-accounts": ["renderAccountsTable"],
  "view-settings": ["renderThemePicker", "renderStaffRolesCard", "renderBackupStatus"],
};

function wrapPermRenderFns() {
  if (window.__permRenderWrapped) return;
  window.__permRenderWrapped = true;
  Object.keys(PERM_RENDER_FNS).forEach((view) => {
    PERM_RENDER_FNS[view].forEach((name) => {
      const orig = window[name];
      if (typeof orig !== "function") return;
      window[name] = function (...args) {
        return withPermElevation(view, () => orig.apply(this, args));
      };
    });
  });
  // المسير: يُرسم للتعديل فقط لمن له «تعديل المسير»، و«الاطلاع» يراه بلا خانات تعديل
  const origPayroll = window.renderPayrollTable;
  if (typeof origPayroll === "function") {
    window.renderPayrollTable = function (...args) {
      if (permRealRole() === "teacher" && hasPerm("payroll") && !hasPerm("payroll", "edit")) {
        if (!PAYROLL_VIEW_ELEV) return withoutPermElevation(() => origPayroll.apply(this, args));
        __permElev++;
        let res;
        try {
          res = origPayroll.apply(this, args);
        } finally {
          __permElev--;
        }
        document
          .querySelectorAll("#payroll-tbody input, #payroll-tbody select, #payroll-tbody button")
          .forEach((el) => {
            el.disabled = true;
          });
        return res;
      }
      return withPermElevation("view-finance", () => origPayroll.apply(this, args));
    };
  }
  const origSyncReports = window.syncNewReportOptions;
  if (typeof origSyncReports === "function") {
    window.syncNewReportOptions = function (...args) {
      const res = origSyncReports.apply(this, args);
      try {
        syncPermReportOptions();
      } catch (e) {}
      return res;
    };
  }
  // برنامج النساء: المسير يُنزَّل عند فتح قسمه لمن له صلاحية المسير (اطلاعاً أو تعديلاً)
  const origOnDemand = window.refreshOnDemandCollections;
  if (typeof origOnDemand === "function") {
    window.refreshOnDemandCollections = function (viewId, ...rest) {
      if (viewId === "view-finance" && permRealRole() === "teacher" && hasPerm("payroll")) {
        __permElev++;
        try {
          return origOnDemand.call(this, viewId, ...rest);
        } finally {
          __permElev--;
        }
      }
      return origOnDemand.call(this, viewId, ...rest);
    };
  }
  const origAdjust = window.adjustSidebarAndViewsForRole;
  if (typeof origAdjust === "function") {
    window.adjustSidebarAndViewsForRole = function (...args) {
      const res = withoutPermElevation(() => origAdjust.apply(this, args));
      try {
        applyUserPermissions();
      } catch (e) {
        console.warn(e);
      }
      return res;
    };
  }
  ["savePayrollField", "openPayrollExtraDays", "setPayrollExtraApproval"].forEach((name) => {
    const orig = window[name];
    if (typeof orig !== "function") return;
    window[name] = function (...args) {
      if (hasPerm("payroll") && !hasPerm("payroll", "edit")) {
        alert("⚠️ صلاحيتك في المسير: الاطلاع فقط.");
        return;
      }
      return orig.apply(this, args);
    };
  });
}

// --- إظهار الأقسام المسموحة وإخفاء غيرها ---
function permSetDisplay(el, show, shownValue) {
  if (!el) return;
  el.style.display = show ? (shownValue === undefined ? "" : shownValue) : "none";
}

window.applyUserPermissions = function () {
  const user = window.currentUser;
  wrapPermRenderFns();
  ensurePermissionsNavAndView();
  const role = permRealRole();
  const permNav = document.getElementById("nav-permissions-link");
  permSetDisplay(permNav, role === "admin" && !isRestrictedAdmin(), "flex");
  if (!user) return;

  if (role === "teacher" && teacherHasAnyPerm()) installPermRoleGetter(user);

  if (role === "teacher") {
    // روابط المدير فقط: تظهر للقسم المسموح وتبقى مخفية لغيره (روابط المعلم المعتادة لا تُمس)
    Object.keys(PERM_VIEWS).forEach((view) => {
      if (view === "view-finance") {
        const fin = typeof isFinanceTeacherUser === "function" && isFinanceTeacherUser();
        permSetDisplay(
          document.getElementById("nav-finance-link"),
          permAllowsView(view) || fin,
          "flex",
        );
        return;
      }
      const link = document.querySelector(
        `.sidebar .nav-link.nav-admin-only[data-target="${view}"]`,
      );
      if (link) permSetDisplay(link, permAllowsView(view), "flex");
    });
    // عناصر المدير داخل الأقسام المسموحة تظهر، وفي غيرها تبقى مخفية كما هي
    Object.keys(PERM_VIEWS).forEach((view) => {
      const sec = document.getElementById(view);
      if (!sec) return;
      const show = permElevatesView(view);
      sec.querySelectorAll(".nav-admin-only").forEach((el) => {
        if (el.tagName === "OPTION") return;
        permSetDisplay(el, show);
      });
    });
    if (teacherHasAnyPerm()) {
      const msgWrap = document.getElementById("msg-recipient-wrapper");
      if (msgWrap && hasPerm("notifications")) permSetDisplay(msgWrap, true);
    }
  } else if (role === "admin" && isRestrictedAdmin()) {
    Object.keys(PERM_VIEWS).forEach((view) => {
      const link = document.querySelector(`.sidebar .nav-link[data-target="${view}"]`);
      permSetDisplay(link, permAllowsView(view), "flex");
    });
    permSetDisplay(
      document.querySelector('.sidebar .nav-link[data-target="view-remote-tasmeea"]'),
      false,
    );
  }
  syncPermReportOptions();
};

function syncPermReportOptions() {
  const sel = document.getElementById("report-type-select");
  if (!sel || !window.currentUser) return;
  if (!sel.__permSyncBound) {
    sel.__permSyncBound = true;
    ["focus", "pointerdown", "mousedown", "touchstart", "change"].forEach((t) =>
      sel.addEventListener(t, () => {
        try {
          syncPermReportOptions();
        } catch (e) {}
      }),
    );
  }
  const role = permRealRole();
  const restricted = role === "admin" && isRestrictedAdmin();
  const teacherPerms = role === "teacher" && teacherHasAnyPerm();
  if (!restricted && !teacherPerms) return;
  const setOpt = (o, show) => {
    if (!o) return;
    o.hidden = !show;
    o.disabled = !show;
    if (!show && o.selected) sel.selectedIndex = 0;
  };
  if (teacherPerms) {
    sel.querySelectorAll("option.nav-admin-only").forEach((o) => setOpt(o, hasPerm("reports")));
  }
  const origPayroll = withoutPermElevation(
    () => typeof canSeePayrollReport === "function" && canSeePayrollReport(),
  );
  setOpt(
    sel.querySelector('option[value="payroll_report"]'),
    hasPerm("payroll") || (role === "teacher" && origPayroll),
  );
  setOpt(sel.querySelector('option[value="teacher_attendance"]'), hasPerm("teacherAttendance"));
  setOpt(sel.querySelector('option[value="finance_report"]'), hasPerm("finance"));
}

// أقسام «إدارة الدار/المجمع» وتبويبات المالية حسب الصلاحية (للمقيَّد فقط)
function adjustPermittedViewUi(viewId) {
  const role = permRealRole();
  const limited =
    (role === "teacher" && currentUserPerms()) || (role === "admin" && isRestrictedAdmin());
  if (!limited) return;
  if (viewId === "view-circles") {
    const can = {
      circles: hasPerm("circles"),
      teachers: hasPerm("teachers") || hasPerm("teacherAttendance"),
      students: hasPerm("students"),
    };
    Object.keys(can).forEach((k) =>
      permSetDisplay(document.getElementById(`hub-btn-${k}`), can[k]),
    );
    const visible = (k) => {
      const sec = document.getElementById(`sec-complex-${k}`);
      return sec && sec.style.display !== "none" && !sec.classList.contains("style-hidden");
    };
    const current = ["circles", "teachers", "students"].find(visible);
    if (!current || !can[current]) {
      const first = ["circles", "teachers", "students"].find((k) => can[k]);
      if (first && typeof switchComplexSection === "function") switchComplexSection(first);
    }
    const canList = hasPerm("teachers");
    const canAtt = hasPerm("teacherAttendance");
    permSetDisplay(document.getElementById("tab-btn-teachers-list"), canList);
    permSetDisplay(document.getElementById("tab-btn-teachers-attendance"), canAtt);
    const listBox = document.getElementById("box-teachers-list-table");
    if (!canList && canAtt && listBox && !listBox.classList.contains("style-hidden")) {
      if (typeof switchTeacherSubTab === "function") switchTeacherSubTab("attendance");
    }
    if (canList && !canAtt && typeof switchTeacherSubTab === "function") {
      const attBox = document.getElementById("box-teachers-attendance-table");
      if (attBox && !attBox.classList.contains("style-hidden")) switchTeacherSubTab("list");
    }
  }
  if (viewId === "view-finance") {
    const canFin = hasPerm("finance");
    const canPay = hasPerm("payroll");
    permSetDisplay(document.getElementById("tab-btn-finance-reports"), canFin);
    permSetDisplay(document.getElementById("tab-btn-finance-payroll"), canPay);
    const boxReports = document.getElementById("box-finance-reports");
    if (!canFin && canPay && typeof switchFinanceSubTab === "function") {
      if (!boxReports || boxReports.style.display !== "none") switchFinanceSubTab("payroll");
    }
    if (canFin && !canPay && typeof switchFinanceSubTab === "function") {
      const boxPay = document.getElementById("box-finance-payroll");
      if (boxPay && boxPay.style.display !== "none") switchFinanceSubTab("reports");
    }
  }
}

(function () {
  const origNavigate = window.navigateTo;
  if (typeof origNavigate === "function") {
    window.navigateTo = function (viewId) {
      if (window.currentUser) {
        try {
          applyUserPermissions();
        } catch (e) {
          console.warn(e);
        }
        if (isRestrictedAdmin() && PERM_VIEWS[viewId] && !permAllowsView(viewId)) {
          alert("⚠️ ليست لديك صلاحية هذا القسم.");
          return;
        }
        if (isRestrictedAdmin() && (viewId === "view-remote-tasmeea" || viewId === "view-permissions")) {
          alert("⚠️ ليست لديك صلاحية هذا القسم.");
          return;
        }
      }
      const elevateNav =
        viewId === "view-finance"
          ? permRealRole() === "teacher" && (hasPerm("finance") || hasPerm("payroll"))
          : permElevatesView(viewId);
      let res;
      if (elevateNav) {
        __permElev++;
        try {
          res = origNavigate(viewId);
        } finally {
          __permElev--;
        }
      } else res = origNavigate(viewId);
      try {
        adjustPermittedViewUi(viewId);
        if (viewId === "view-permissions") renderPermissionsView();
      } catch (e) {
        console.warn(e);
      }
      return res;
    };
  }
  const origRefresh = window.refreshActiveView;
  if (typeof origRefresh === "function") {
    window.refreshActiveView = function (viewId) {
      const res = withPermElevation(viewId, () => origRefresh(viewId));
      try {
        if (window.currentUser) {
          applyUserPermissions();
          adjustPermittedViewUi(viewId);
          if (viewId === "view-permissions") renderPermissionsView();
        }
      } catch (e) {
        console.warn(e);
      }
      return res;
    };
  }
})();

// --- صفحة «الصلاحيات» (للمدير الكامل فقط) ---
function ensurePermissionsNavAndView() {
  if (!document.getElementById("view-permissions")) {
    const settingsView = document.getElementById("view-settings");
    if (settingsView && settingsView.parentElement) {
      const sec = document.createElement("section");
      sec.id = "view-permissions";
      sec.className = "content-view";
      settingsView.parentElement.insertBefore(sec, settingsView);
    }
  }
  if (!document.getElementById("nav-permissions-link")) {
    const accLink = document.querySelector('.sidebar .nav-link[data-target="view-accounts"]');
    if (accLink) {
      const a = document.createElement("a");
      a.href = "#";
      a.id = "nav-permissions-link";
      a.className = "nav-link";
      a.dataset.target = "view-permissions";
      a.style.display = "none";
      a.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>الصلاحيات</span>`;
      a.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        navigateTo("view-permissions");
      });
      accLink.after(a);
    }
  }
}

function permRoleLabel(u) {
  if (u.role === "admin") return "مدير";
  const t = (window.appStore?.teachers || []).find(
    (x) => x.userId === u.id || x.id === u.teacherId || (u.username && x.phone === u.username),
  );
  const job = t && typeof getTeacherJobRole === "function" ? getTeacherJobRole(t) : "";
  return job || "معلم";
}

function permSummaryChips(u) {
  const p = u.perms && typeof u.perms === "object" ? u.perms : null;
  if (u.role === "admin" && (!p || !p.restricted))
    return '<span class="badge badge-active">كامل الصلاحيات</span>';
  if (!p) return '<span class="text-muted" style="font-size:0.85rem;">الوضع المعتاد</span>';
  const chips = PERM_DEFS.filter((d) => permValueGranted(p[d.key]))
    .map((d) => {
      const extra = d.key === "payroll" ? (p.payroll === "view" ? " (اطلاع)" : " (تعديل)") : "";
      return `<span class="badge" style="background:#eef2f7; color:#333; margin:2px;">${escapeHtml(d.label.split(":")[0])}${extra}</span>`;
    })
    .join("");
  return (u.role === "admin" ? '<span class="badge badge-warning">مقيَّد</span> ' : "") + (chips || '<span class="text-muted" style="font-size:0.85rem;">بلا صلاحيات إضافية</span>');
}

window.renderPermissionsView = function () {
  const sec = document.getElementById("view-permissions");
  if (!sec) return;
  if (permRealRole() !== "admin" || isRestrictedAdmin()) {
    sec.innerHTML = '<div class="card p-4 text-center text-muted">هذه الصفحة للمدير فقط.</div>';
    return;
  }
  const me = window.currentUser;
  const users = (window.appStore?.users || [])
    .filter((u) => (u.role === "admin" || u.role === "teacher") && u.status !== "deleted")
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === "admin" ? -1 : 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "ar");
    });
  const rows = users
    .map((u, i) => {
      const self = isMyUserRecord(u);
      return `<tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="font-weight:800;">${escapeHtml(u.name || "")}${u.status === "suspended" ? ' <span class="badge badge-danger">موقوف</span>' : ""}</td>
        <td>${escapeHtml(permRoleLabel(u))}</td>
        <td>${permSummaryChips(u)}</td>
        <td style="text-align:center;">${self ? '<span class="text-muted" style="font-size:0.85rem;">حسابك</span>' : `<button class="btn btn-outline-brown btn-sm" onclick="openPermissionsEditor('${escapeHtml(String(u.id))}')">✏️ تعديل</button>`}</td>
      </tr>`;
    })
    .join("");
  sec.innerHTML = `
    <div class="card mb-3">
      <div class="card-header flex-between" style="flex-wrap:wrap; gap:0.5rem;">
        <div>
          <h2 style="font-size:1.4rem; font-weight:800; color:var(--primary-brown); margin:0;">🔐 الصلاحيات</h2>
          <small class="text-muted">حدد لكل شخص ما يفتحه ويعمله. من لا تعطيه شيئاً يبقى على وضعه المعتاد.</small>
        </div>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead><tr><th style="width:45px; text-align:center;">م</th><th>الاسم</th><th>الوظيفة</th><th>الصلاحيات</th><th style="text-align:center;">إجراء</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" class="text-center text-muted p-3">لا توجد حسابات</td></tr>'}</tbody>
        </table>
      </div>
    </div>`;
};

function permOverlay(html) {
  closePermOverlay();
  const ov = document.createElement("div");
  ov.id = "perm-overlay";
  ov.style.cssText =
    "position:fixed; inset:0; background:rgba(0,0,0,0.45); z-index:10050; display:flex; align-items:center; justify-content:center; padding:1rem;";
  ov.innerHTML = `<div style="background:#fff; color:#222; border-radius:16px; width:100%; max-width:560px; max-height:90vh; overflow:auto; padding:1.2rem 1.3rem; box-shadow:0 20px 60px rgba(0,0,0,0.3);">${html}</div>`;
  ov.addEventListener("click", (e) => {
    if (e.target === ov) closePermOverlay();
  });
  document.body.appendChild(ov);
}

window.closePermOverlay = function () {
  document.getElementById("perm-overlay")?.remove();
};

window.openPermissionsEditor = function (userId) {
  if (permRealRole() !== "admin" || isRestrictedAdmin()) return;
  const u = (window.appStore?.users || []).find((x) => String(x.id) === String(userId));
  if (!u) return;
  if (isMyUserRecord(u)) {
    alert("⚠️ لا تعدّل صلاحيات حسابك بنفسك.");
    return;
  }
  const p = u.perms && typeof u.perms === "object" ? u.perms : {};
  const isAdm = u.role === "admin";
  const restricted = isAdm && Boolean(p.restricted);
  const items = PERM_DEFS.map((d) => {
    if (d.levels) {
      const v = p[d.key] === "view" ? "view" : permValueGranted(p[d.key], "edit") ? "edit" : "";
      return `<div style="display:flex; align-items:center; gap:0.5rem; padding:0.35rem 0; border-bottom:1px dashed #eee;">
        <span style="flex:1; font-weight:700;">${escapeHtml(d.label)}</span>
        <select id="perm-${d.key}" class="form-control" style="width:auto;">
          <option value="" ${v === "" ? "selected" : ""}>لا</option>
          <option value="view" ${v === "view" ? "selected" : ""}>اطلاع فقط</option>
          <option value="edit" ${v === "edit" ? "selected" : ""}>اطلاع وتعديل</option>
        </select></div>`;
    }
    return `<label style="display:flex; align-items:center; gap:0.5rem; padding:0.35rem 0; border-bottom:1px dashed #eee; cursor:pointer;">
      <input type="checkbox" id="perm-${d.key}" style="width:18px; height:18px;" ${permValueGranted(p[d.key]) ? "checked" : ""}>
      <span style="font-weight:700;">${escapeHtml(d.label)}</span></label>`;
  }).join("");
  permOverlay(`
    <h3 style="margin:0 0 0.2rem; font-weight:900;">🔐 صلاحيات: ${escapeHtml(u.name || "")}</h3>
    <div class="text-muted" style="font-size:0.85rem; margin-bottom:0.8rem;">${escapeHtml(permRoleLabel(u))}</div>
    ${
      isAdm
        ? `<div style="display:flex; gap:1rem; margin-bottom:0.6rem; flex-wrap:wrap;">
            <label style="font-weight:800; cursor:pointer;"><input type="radio" name="perm-mode" value="full" ${restricted ? "" : "checked"} onchange="document.getElementById('perm-list').style.opacity=this.checked?0.4:1"> كامل الصلاحيات</label>
            <label style="font-weight:800; cursor:pointer;"><input type="radio" name="perm-mode" value="restricted" ${restricted ? "checked" : ""} onchange="document.getElementById('perm-list').style.opacity=this.checked?1:0.4"> مقيَّد بما يلي</label>
          </div>`
        : `<div class="text-muted" style="font-size:0.85rem; margin-bottom:0.6rem;">كل صلاحية تفتح قسمها كاملاً كما يراه المدير. وما لا تختاره يبقى كما هو الآن.</div>`
    }
    <div id="perm-list" style="${isAdm && !restricted ? "opacity:0.4;" : ""}">${items}</div>
    <div style="display:flex; gap:0.5rem; justify-content:flex-start; margin-top:1rem;">
      <button class="btn btn-primary" onclick="savePermissionsEditor('${escapeHtml(String(u.id))}')">💾 حفظ</button>
      <button class="btn btn-outline-brown" onclick="closePermOverlay()">إلغاء</button>
    </div>`);
};

window.savePermissionsEditor = async function (userId) {
  if (permRealRole() !== "admin" || isRestrictedAdmin()) return;
  const users = window.appStore?.users || [];
  const u = users.find((x) => String(x.id) === String(userId));
  if (!u) return;
  const isAdm = u.role === "admin";
  const perms = { v: 1 };
  PERM_DEFS.forEach((d) => {
    const el = document.getElementById(`perm-${d.key}`);
    if (!el) return;
    perms[d.key] = d.levels ? el.value || false : Boolean(el.checked);
  });
  let value = perms;
  if (isAdm) {
    const mode = document.querySelector('input[name="perm-mode"]:checked')?.value || "full";
    if (mode === "full") value = null;
    else {
      perms.restricted = true;
      const fullAdmins = users.filter(
        (x) =>
          x.role === "admin" &&
          x.status !== "suspended" &&
          String(x.id) !== String(u.id) &&
          !(x.perms && x.perms.restricted),
      );
      if (!fullAdmins.length) {
        alert("⚠️ لا بد أن يبقى مدير واحد كامل الصلاحيات على الأقل.");
        return;
      }
    }
  } else if (!PERM_DEFS.some((d) => permValueGranted(perms[d.key]))) {
    value = null;
  }
  const ok = await saveToCloud("users", u.id, { id: u.id, perms: value });
  if (ok === false) return;
  u.perms = value;
  if (typeof saveLocalStore === "function") saveLocalStore();
  closePermOverlay();
  renderPermissionsView();
  alert("✅ تم حفظ الصلاحيات. تصل لجهاز صاحبها تلقائياً.");
};

// حساب مدير جديد (مثلاً: مدير المجمع داخل برنامج الدار ليكون له كامل الصلاحيات فيه)
window.openAddAdminAccount = function () {
  return; // إضافة حساب مدير موقوفة مؤقتاً حتى إصلاح ثغرتها
  if (permRealRole() !== "admin" || isRestrictedAdmin()) return;
  permOverlay(`
    <h3 style="margin:0 0 0.6rem; font-weight:900;">➕ حساب مدير جديد</h3>
    <div class="text-muted" style="font-size:0.85rem; margin-bottom:0.8rem;">له كامل الصلاحيات، ويمكنك تقييده بعد ذلك من هذه الصفحة.</div>
    <div class="form-group"><label>الاسم</label><input id="new-admin-name" class="form-control" /></div>
    <div class="form-group"><label>اسم المستخدم (رقم الجوال أو الهوية)</label><input id="new-admin-username" class="form-control" inputmode="numeric" /></div>
    <div class="form-group"><label>كلمة المرور (4 أحرف على الأقل)</label><input id="new-admin-pass" class="form-control" /></div>
    <div style="display:flex; gap:0.5rem; margin-top:0.8rem;">
      <button class="btn btn-primary" onclick="saveNewAdminAccount()">💾 إضافة</button>
      <button class="btn btn-outline-brown" onclick="closePermOverlay()">إلغاء</button>
    </div>`);
};

window.saveNewAdminAccount = async function () {
  return; // إضافة حساب مدير موقوفة مؤقتاً حتى إصلاح ثغرتها
  if (permRealRole() !== "admin" || isRestrictedAdmin()) return;
  const name = (document.getElementById("new-admin-name")?.value || "").trim();
  const username = (document.getElementById("new-admin-username")?.value || "").trim();
  const pass = (document.getElementById("new-admin-pass")?.value || "").trim();
  if (!name || !username || pass.length < 4) {
    alert("⚠️ اكتب الاسم واسم المستخدم وكلمة مرور من 4 أحرف على الأقل.");
    return;
  }
  if (pass === "1234" || pass === "1111") {
    alert("⚠️ اختر كلمة مرور غير 1234 و1111.");
    return;
  }
  const users = window.appStore?.users || [];
  if (users.some((x) => String(x.username || "") === username && x.status !== "deleted")) {
    alert("⚠️ اسم المستخدم مستعمل لحساب آخر.");
    return;
  }
  const rec = {
    id: "u_admin_" + Date.now(),
    name,
    role: "admin",
    username,
    pass,
    phone: /^05\d{8}$/.test(username) ? username : "",
    status: "active",
    createdAt: Date.now(),
  };
  const ok = await saveToCloud("users", rec.id, rec);
  if (ok === false) return;
  if (!users.some((x) => x.id === rec.id)) users.push(rec);
  if (typeof saveLocalStore === "function") saveLocalStore();
  closePermOverlay();
  renderPermissionsView();
  alert("✅ تمت إضافة الحساب.");
};
