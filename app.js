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
    const adminUser = (window.appStore?.users || []).find(
      (u) =>
        !u._localSeed &&
        (u.username === "123456" ||
          u.username === "admin" ||
          u.role === window.ROLES.ADMIN),
    );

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

  // 4. حسابات الطلاب
  const students = window.appStore?.students || [];
  const foundStudent = students.find(
    (s) =>
      s.phone === userVal ||
      s.nationalId === userVal ||
      s.name === userVal ||
      s.id === userVal,
  );

  if (foundStudent) {
    if (
      foundStudent.status === "archived" ||
      window.isAccountBlocked({ role: window.ROLES.STUDENT, id: foundStudent.id })
    ) {
      alert(
        foundStudent.status === "pending"
          ? "⚠️ طلب الالتحاق لم يُقبل بعد من إدارة المَجْمَع."
          : "⚠️ هذا الحساب موقوف (مؤرشف).",
      );
      return false;
    }

    const studentUserRec = (window.appStore?.users || []).find(
      (u) =>
        u.id === foundStudent.id ||
        u.username === foundStudent.nationalId ||
        u.username === foundStudent.phone,
    );

    const expectedStudentPass = studentUserRec ? studentUserRec.pass : "1111";
    if (passVal !== expectedStudentPass) {
      // جهاز لم تكتمل فيه البيانات (مثل جوال ولي أمر): قد يكون الداخل معلماً رقمه يطابق جوال
      // طالب، فتُحمَّل البيانات أولاً ثم تُعاد المحاولة مرة واحدة
      if (
        typeof ensureFullDataThenRetry === "function" &&
        ensureFullDataThenRetry(() => handleLoginFormSubmit())
      )
        return false;
      alert("❌ الرقم السري للطالب غير صحيح! (الرقم السري الافتراضي: 1111)");
      return false;
    }

    const studentSessionUser = {
      id: foundStudent.id,
      name: foundStudent.name,
      phone: foundStudent.phone,
      role: window.ROLES.STUDENT,
      circleId: foundStudent.circleId,
      photoURL: foundStudent.photoURL || "",
      createdAt: foundStudent.createdAt || Date.now(),
    };
    doLogin(studentSessionUser, false);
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
    alert("يرجى إدخال الرقم السري للطالب (1111).");
    return false;
  }

  const students = window.appStore?.students || [];
  const foundStudent = students.find(
    (s) =>
      s.phone === identifier ||
      s.nationalId === identifier ||
      s.name === identifier ||
      s.parentPhone === identifier,
  );

  if (foundStudent) {
    if (
      foundStudent.status === "archived" ||
      window.isAccountBlocked({ role: window.ROLES.STUDENT, id: foundStudent.id })
    ) {
      alert(
        foundStudent.status === "pending"
          ? "⚠️ طلب الالتحاق لم يُقبل بعد من إدارة المَجْمَع."
          : "⚠️ هذا الحساب موقوف (مؤرشف).",
      );
      return false;
    }

    const userRec = (window.appStore?.users || []).find(
      (u) =>
        u.id === foundStudent.id ||
        u.username === foundStudent.nationalId ||
        u.username === foundStudent.phone,
    );

    const expectedPass = userRec ? userRec.pass : "1111";
    if (passVal !== expectedPass) {
      alert("❌ الرقم السري للطالب غير صحيح! يرجى إدخال (1111).");
      return false;
    }

    const studentSessionUser = {
      id: foundStudent.id,
      name: foundStudent.name,
      phone: foundStudent.phone,
      role: window.ROLES.STUDENT,
      circleId: foundStudent.circleId,
      photoURL: foundStudent.photoURL || "",
      createdAt: foundStudent.createdAt || Date.now(),
    };
    doLogin(studentSessionUser, false);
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

window.handleSaveMyProfile = function (e) {
  if (e && e.preventDefault) e.preventDefault();

  const user = window.currentUser;
  if (!user) return;

  const newPass = (
    document.getElementById("my-profile-password")?.value || ""
  ).trim();

  let newPhotoURL = user.photoURL;
  if (window._pendingMyProfilePhotoDataUrl) {
    newPhotoURL = window._pendingMyProfilePhotoDataUrl;
  } else if (window._pendingMyProfilePhotoRemoved) {
    newPhotoURL = null;
  }

  const userRec = (window.appStore?.users || []).find(
    (u) =>
      u.id === user.id ||
      (user.userId && u.id === user.userId) ||
      u.username === user.username,
  );

  // تُرسل الصورة وكلمة المرور فقط (لا السجل كاملاً): نسخة الجوال قد تكون قديمة فكانت تُرجع
  // أرشفة المدير للطالب أو نقله لحلقة أخرى. ولا يتغيّر ختم وقت النسخة المحلية حتى تصلها
  // تعديلات المدير الأحدث
  const partialOpts = { keepLocalStamp: true };
  if (userRec) {
    if (newPass) userRec.pass = newPass;
    userRec.photoURL = newPhotoURL || null;
    const userPatch = { id: userRec.id, photoURL: userRec.photoURL };
    if (newPass) userPatch.pass = newPass;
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
  if (newPass) offerBrowserToSavePassword(user, newPass);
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
    const stuObj = (window.appStore?.students || []).find(
      (s) =>
        s.id === user.id ||
        s.nationalId === user.username ||
        s.phone === user.phone,
    );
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
      u.username === user.username,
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
    tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted p-4">لا توجد بيانات لهذه القائمة في هذا التاريخ</td></tr>`;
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
          <td>${tasmeeaSectionDisplay(tasm, "murajaa", "—")}</td>
          <td>${tasmeeaSectionDisplay(tasm, "tilawa", "—")}</td>
          <td><span class="badge badge-active">${escapeHtml(tasm.rating || tasm.hifzRating) || "—"}</span></td>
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
