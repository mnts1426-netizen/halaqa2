/**
 * ==========================================================================
 * firebase.js - محرك الاتصال بـ Firebase، الحفظ الآمن الشامل، ومنع فقدان البيانات
 * ==========================================================================
 */

let dbFirestore = null;
let firebaseAuth = null;
let isFirebaseOnline = false;

// تحصين ضد حقن HTML/جافاسكريبت (XSS): يُستخدم عند إدراج أي نص مصدره المستخدم
// (اسم، ملاحظة، رقم جوال...) داخل innerHTML، خصوصاً النصوص القادمة من نماذج
// عامة لا تتطلب تسجيل دخول (مثل استمارة طلب الالتحاق) حيث يمكن لأي زائر كتابة
// أي نص فيها - بدون هذا التحصين قد يُنفَّذ كودٌ ضار داخل متصفح المدير نفسه
// صورة الحساب: تُعرض فقط إن كانت صورة يصنعها البرنامج نفسه (data:image/...)، وإلا لا شيء
window.safeImageDataUrl = function (value) {
  const v = String(value || "");
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : "";
};

window.escapeHtml = function (value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

// الطالب له حلقة أساسية (circleId) وقد يكون له حلقات إضافية (extraCircleIds) دون
// أن يخرج من حلقته الأساسية. من ليس له حلقات إضافية يعمل بالضبط كما كان سابقاً.
window.studentInCircle = function (student, circleId) {
  if (!student || !circleId) return false;
  return (
    student.circleId === circleId ||
    (Array.isArray(student.extraCircleIds) &&
      student.extraCircleIds.includes(circleId))
  );
};

// المراحل (المرحليات) من الأولى إلى الخامسة عشرة بالترتيب، تُستخدم في كل القوائم المنسدلة
// والتقارير. الكتابة بدون همزة (المرحلية الاولى) لتطابق السجلات المحفوظة سابقاً.
window.MARHALIYA_NAMES = [
  "المرحلية الاولى",
  "المرحلية الثانية",
  "المرحلية الثالثة",
  "المرحلية الرابعة",
  "المرحلية الخامسة",
  "المرحلية السادسة",
  "المرحلية السابعة",
  "المرحلية الثامنة",
  "المرحلية التاسعة",
  "المرحلية العاشرة",
  "المرحلية الحادية عشرة",
  "المرحلية الثانية عشرة",
  "المرحلية الثالثة عشرة",
  "المرحلية الرابعة عشرة",
  "المرحلية الخامسة عشرة",
];

window.normalizeMarhaliya = function (text) {
  return String(text || "")
    .replace(/[أإآ]/g, "ا")
    .replace(/\s+/g, " ")
    .trim();
};

// ترتيب المرحلية (0 = الأولى ... 14 = الخامسة عشرة)؛ أي قيمة غير معروفة تأتي في النهاية
window.marhaliyaOrder = function (text) {
  const key = normalizeMarhaliya(text);
  const idx = window.MARHALIYA_NAMES.findIndex(
    (n) => normalizeMarhaliya(n) === key,
  );
  return idx < 0 ? 999 : idx;
};

window.sameMarhaliya = function (a, b) {
  return normalizeMarhaliya(a) === normalizeMarhaliya(b);
};

// خيارات <option> للقائمة المنسدلة. firstOption = {value, label}. وإن كانت القيمة
// المحفوظة غير موجودة في القائمة (سجل قديم مكتوب يدوياً) تُضاف كخيار حتى لا تضيع.
window.buildMarhaliyaOptionsHtml = function (selected, firstOption) {
  const esc = (v) =>
    String(v)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const sel = String(selected || "");
  const known = window.MARHALIYA_NAMES.some((n) => sameMarhaliya(n, sel));
  let html = firstOption
    ? `<option value="${esc(firstOption.value)}">${esc(firstOption.label)}</option>`
    : "";
  window.MARHALIYA_NAMES.forEach((n) => {
    html += `<option value="${esc(n)}"${sameMarhaliya(n, sel) ? " selected" : ""}>${esc(n)}</option>`;
  });
  if (sel && !known) {
    html += `<option value="${esc(sel)}" selected>${esc(sel)}</option>`;
  }
  return html;
};

window.studentInAnyCircle = function (student, circleIds) {
  return (circleIds || []).some((id) => studentInCircle(student, id));
};

// ==========================================================================
// التاريخ الهجري (أم القرى) لكل البرنامج: العرض والإدخال فقط بالهجري، أما الحفظ في قاعدة
// البيانات فيبقى بالميلادي (YYYY-MM-DD) كما هو تماماً، فلا يتغير شيء في البيانات.
// الصيغة: 1448/04/22هـ. إن كان المتصفح لا يدعم تقويم أم القرى يبقى العرض ميلادياً كالسابق.
// ==========================================================================
const HIJRI_PARTS_FMT = (() => {
  try {
    return new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      timeZone: "UTC",
    });
  } catch (e) {
    return null;
  }
})();
const hijriPartsCache = new Map();

// تاريخ ميلادي (YYYY-MM-DD) ← {y, m, d} هجري
function hijriPartsFromGregorianStr(gStr) {
  if (!HIJRI_PARTS_FMT) return null;
  if (hijriPartsCache.has(gStr)) return hijriPartsCache.get(gStr);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(gStr || ""));
  if (!m) return null;
  let result = null;
  try {
    const parts = HIJRI_PARTS_FMT.formatToParts(
      new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)),
    );
    const get = (t) => parseInt(parts.find((p) => p.type === t)?.value, 10);
    const y = get("year");
    const mo = get("month");
    const d = get("day");
    if (y && mo && d) result = { y, m: mo, d };
  } catch (e) {}
  hijriPartsCache.set(gStr, result);
  return result;
}

window.HIJRI_SUPPORTED = (() => {
  const p = hijriPartsFromGregorianStr("2026-10-11");
  return !!(p && p.y >= 1440 && p.y <= 1500);
})();

function gregorianStrFromUTCms(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

// تاريخ هجري ← ميلادي (YYYY-MM-DD)، أو null إن لم يكن اليوم موجوداً (مثل 30 في شهر 29 يوماً)
window.hijriToGregorianStr = function (hy, hm, hd) {
  if (!window.HIJRI_SUPPORTED || !hy || !hm || !hd) return null;
  const epoch = Date.UTC(622, 6, 16, 12);
  const approxDays = Math.round(
    (hy - 1) * 354.36667 + (hm - 1) * 29.5306 + (hd - 1),
  );
  for (let delta = 0; delta <= 20; delta++) {
    for (const sign of delta === 0 ? [0] : [1, -1]) {
      const g = gregorianStrFromUTCms(
        epoch + (approxDays + sign * delta) * 86400000,
      );
      const p = hijriPartsFromGregorianStr(g);
      if (p && p.y === hy && p.m === hm && p.d === hd) return g;
    }
  }
  return null;
};

window.hijriMonthLength = function (hy, hm) {
  return window.hijriToGregorianStr(hy, hm, 30) ? 30 : 29;
};

window.HIJRI_MONTH_NAMES = [
  "محرم",
  "صفر",
  "ربيع الأول",
  "ربيع الآخر",
  "جمادى الأولى",
  "جمادى الآخرة",
  "رجب",
  "شعبان",
  "رمضان",
  "شوال",
  "ذو القعدة",
  "ذو الحجة",
];

function localGregorianStr(dateObj) {
  return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
}

// عرض أي تاريخ بالهجري: يقبل "YYYY-MM-DD" أو وقتاً بالملي ثانية أو Date. أي نص غير تاريخ
// يُرجع كما هو. withTime: يضيف الساعة لوقت الملي ثانية/Date
window.formatHijriDate = function (value, opts) {
  if (value === undefined || value === null || value === "") return "";
  let gStr = null;
  let dateObj = null;
  if (value instanceof Date) dateObj = value;
  else if (typeof value === "number") dateObj = new Date(value);
  else if (/^\d{4}-\d{2}-\d{2}/.test(String(value)))
    gStr = String(value).slice(0, 10);
  else return String(value);
  if (dateObj) {
    if (isNaN(dateObj.getTime())) return "";
    gStr = localGregorianStr(dateObj);
  }
  const p = hijriPartsFromGregorianStr(gStr);
  let out = p
    ? `${p.y}/${String(p.m).padStart(2, "0")}/${String(p.d).padStart(2, "0")}هـ`
    : gStr;
  if (opts && opts.withTime && dateObj) {
    out += ` ${String(dateObj.getHours()).padStart(2, "0")}:${String(dateObj.getMinutes()).padStart(2, "0")}`;
  }
  return out;
};

// تحويل أي تاريخ ميلادي مكتوب داخل نص (مثل "2026/10/03 (٠٢:١٢ م)" لآخر دخول) إلى هجري
window.formatHijriInText = function (text) {
  if (text === undefined || text === null) return "";
  return String(text).replace(
    /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/g,
    (whole, y, m, d) =>
      formatHijriDate(
        `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      ),
  );
};

// تاريخ اليوم الهجري لأسماء الملفات المنزّلة (بدون "/" غير المسموحة في الأسماء)
window.hijriFileStamp = function () {
  const p = hijriPartsFromGregorianStr(localGregorianStr(new Date()));
  return p
    ? `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`
    : localGregorianStr(new Date());
};

// الإعدادات الافتراضية
const SAFE_DEFAULT_SETTINGS = window.DEFAULT_SETTINGS || {
  orgName: "مَجْمَع عبدالله بن مهدي القرآني",
  subTitle: "جامع الهدى",
  directorName: "صالح ال ناشع",
  logoNew: "logo12.jpeg",
  logoOld: "logo_transparent_1.png",
  logoLogin: "logo_transparent_2.png",
  headerFontSize: "13px",
  location: "",
};

const SAFE_ROLES = window.ROLES || {
  ADMIN: "admin",
  TEACHER: "teacher",
  STUDENT: "student",
  SCREEN: "screen",
};

const STORAGE_KEY =
  typeof LOCAL_STORAGE_KEY !== "undefined"
    ? LOCAL_STORAGE_KEY
    : window.LOCAL_STORAGE_KEY || "HALAQAT_DATA_STORAGE_V1";

// ==========================================================================
// نسخة الجهاز في IndexedDB بدل localStorage (مساحة localStorage صغيرة، خصوصاً في الآيفون،
// والنسخة تكبر كل يوم دوام حتى تمتلئ).
// - النسخة ومؤشرات "التغييرات فقط" تُحفظان معاً في سجل واحد، فلا يسبق المؤشر البيانات أبداً.
// - أول فتح بعد التحديث: تُقرأ النسخة القديمة من localStorage (مع مؤشراتها) ثم تُحفظ هنا.
//   النسخة القديمة لا تُحذف ولا تُعدَّل بعد ذلك، فتبقى احتياطاً متسقاً مع مؤشراتها.
// - إن تعذّر IndexedDB (جهاز قديم، تصفح خاص، خطأ) يعمل البرنامج بـ localStorage كما كان تماماً.
// - البرنامج لا يبدأ (كل أحداث DOMContentLoaded) حتى تُقرأ النسخة، فيبقى كل شيء بعدها كما كان.
// ==========================================================================
const LOCAL_IDB_NAME = "HALAQA2_LOCAL_DB";
const LOCAL_IDB_STORE = "kv";
const LOCAL_IDB_RECORD = "main";
const LOCAL_IDB_BOOT_TIMEOUT_MS = 2500;
let localIdb = null; // قاعدة IndexedDB المفتوحة حين تكون صالحة
let useLocalIdb = false; // true: النسخة ومؤشراتها في IndexedDB. false: localStorage كما كان
let localIdbBootRecord = null; // السجل المقروء عند الفتح
let syncStateMem = null; // مؤشرات المزامنة (في وضع IndexedDB تُحفظ مع النسخة)
let localStoreLoaded = false; // لا حفظ للنسخة قبل قراءتها (حتى لا تُكتب نسخة فارغة فوقها)

function openLocalIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined" || !indexedDB) {
      reject(new Error("no-indexeddb"));
      return;
    }
    const req = indexedDB.open(LOCAL_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(LOCAL_IDB_STORE))
        req.result.createObjectStore(LOCAL_IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb-open-failed"));
    req.onblocked = () => reject(new Error("idb-blocked"));
  });
}

function localIdbGet(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LOCAL_IDB_STORE, "readonly");
    const req = tx.objectStore(LOCAL_IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result === undefined ? null : req.result);
    req.onerror = () => reject(req.error || new Error("idb-get-failed"));
    tx.onabort = () => reject(tx.error || new Error("idb-get-aborted"));
  });
}

function localIdbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LOCAL_IDB_STORE, "readwrite");
    tx.objectStore(LOCAL_IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error("idb-put-failed"));
    tx.onabort = () => reject(tx.error || new Error("idb-put-aborted"));
  });
}

// قراءة النسخة عند الفتح (مرة واحدة). إن لم تكتمل خلال المهلة يعمل الجهاز بـ localStorage
// طوال هذه الجلسة (ولا يتحول لـ IndexedDB في منتصفها)
const localStoreBoot = new Promise((resolve) => {
  let settled = false;
  const finish = (db, record) => {
    if (settled) return;
    settled = true;
    if (db) {
      localIdb = db;
      useLocalIdb = true;
      localIdbBootRecord =
        record && typeof record.data === "string" ? record : null;
    }
    resolve();
  };
  const timer = setTimeout(() => finish(null, null), LOCAL_IDB_BOOT_TIMEOUT_MS);
  openLocalIdb()
    .then((db) =>
      localIdbGet(db, LOCAL_IDB_RECORD).then((record) => {
        clearTimeout(timer);
        finish(db, record);
      }),
    )
    .catch((e) => {
      console.warn("⚠️ IndexedDB غير متاح، تُحفظ النسخة في localStorage كما كانت:", e);
      clearTimeout(timer);
      finish(null, null);
    });
});
window.localStoreBoot = localStoreBoot;

// كل معالجات DOMContentLoaded (في هذا الملف وما بعده) تنتظر قراءة النسخة ثم تعمل بنفس ترتيبها
(function gateDomContentLoadedUntilLocalStore() {
  const originalAdd = document.addEventListener.bind(document);
  document.addEventListener = function (type, listener, options) {
    if (type === "DOMContentLoaded" && typeof listener === "function") {
      return originalAdd(
        type,
        function (ev) {
          localStoreBoot.then(() => listener.call(document, ev));
        },
        options,
      );
    }
    return originalAdd(type, listener, options);
  };
})();

// حفظ النسخة ومؤشراتها معاً في IndexedDB (بالترتيب، آخر حالة فقط)
let localIdbPersistTimer = null;
let localIdbPersistRunning = false;
let localIdbPersistAgain = false;

function scheduleLocalIdbPersist(delayMs = 60) {
  if (localIdbPersistTimer) return;
  localIdbPersistTimer = setTimeout(runLocalIdbPersist, delayMs);
}

async function runLocalIdbPersist() {
  if (localIdbPersistTimer) {
    clearTimeout(localIdbPersistTimer);
    localIdbPersistTimer = null;
  }
  if (!useLocalIdb || !localIdb) return;
  if (localIdbPersistRunning) {
    localIdbPersistAgain = true;
    return;
  }
  localIdbPersistRunning = true;
  try {
    const record = {
      v: 1,
      data: JSON.stringify(window.appStore),
      sync: syncStateMem ? JSON.parse(JSON.stringify(syncStateMem)) : null,
      savedAt: Date.now(),
    };
    await localIdbPut(localIdb, LOCAL_IDB_RECORD, record);
  } catch (e) {
    console.error("فشل حفظ النسخة في IndexedDB، يُرجع للحفظ في localStorage:", e);
    switchLocalStoreToLocalStorage();
  } finally {
    localIdbPersistRunning = false;
    if (localIdbPersistAgain && useLocalIdb) {
      localIdbPersistAgain = false;
      scheduleLocalIdbPersist(0);
    }
  }
}

// تعذّر الحفظ في IndexedDB: باقي الجلسة على localStorage كما كان البرنامج سابقاً. المؤشرات
// تُكتب فقط إن حُفظت النسخة، وإلا تُمسح (فتكون المزامنة القادمة كاملة)
function switchLocalStoreToLocalStorage() {
  if (!useLocalIdb) return;
  useLocalIdb = false;
  let savedCopy = false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(window.appStore));
    savedCopy = true;
  } catch (e) {}
  try {
    if (savedCopy && syncStateMem)
      localStorage.setItem(SYNC_STATE_KEY, JSON.stringify(syncStateMem));
    else localStorage.removeItem(SYNC_STATE_KEY);
  } catch (e) {}
}

// إغلاق البرنامج أو الانتقال لتطبيق آخر: يُحفظ آخر تغيير فوراً بدل انتظار المهلة القصيرة
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && localIdbPersistTimer)
    runLocalIdbPersist();
});
window.addEventListener("pagehide", () => {
  if (localIdbPersistTimer) runLocalIdbPersist();
});

// كائن تخزين البيانات العام المحمي
window.appStore = window.appStore || {
  users: [],
  students: [],
  teachers: [],
  circles: [],
  attendance: [],
  teacherAttendance: [],
  tasmeea: [],
  tasmeeaKashf: [],
  tests: [],
  notifications: [],
  messages: [],
  screenOrder: [],
  circlesOrder: [],
  trophyStudentId: null,
  trophyStudentIds: [],
  settings: { ...SAFE_DEFAULT_SETTINGS },
  logs: [],
  financeRevenues: [],
  financeExpenses: [],
  payroll: [],
};

// تهيئة Firebase والاتصال بـ Firestore
function initFirebaseApp() {
  try {
    const config =
      typeof FIREBASE_CONFIG !== "undefined"
        ? FIREBASE_CONFIG
        : window.FIREBASE_CONFIG;

    if (typeof firebase !== "undefined" && config) {
      if (!firebase.apps.length) {
        firebase.initializeApp(config);
      }
      dbFirestore = firebase.firestore();
      firebaseAuth = firebase.auth();
      isFirebaseOnline = true;
      console.log("✅ تم الاتصال بـ Firebase بنجاح");
    } else {
      console.warn("⚠️ مكتبات Firebase غير محملة. تم استخدام التخزين المحلي.");
      isFirebaseOnline = false;
    }
  } catch (error) {
    console.warn(
      "⚠️ حدث خطأ في الاتصال بـ Firebase، سيتم العمل بالوضع المحلي:",
      error,
    );
    isFirebaseOnline = false;
  }

  loadInitialData();
}

// تحميل البيانات واسترجاعها محلياً وسحابياً دون أي تصفير أو حذف
// نسخة ثانية كاملة من البيانات كانت تُحفظ بلا فائدة تحت هذا المفتاح فتملأ ذاكرة الجوال (فيعجز
// عن حفظ نسخته الأساسية ويبدأ فارغاً عند كل فتح). تُحذف، وإن لم توجد النسخة الأساسية تُستعمل
// هي بدلها مرة واحدة حتى لا يضيع شيء
const OLD_DUPLICATE_STORAGE_KEY = "HALAQAT_DATA_STORAGE_V1";
function cleanupDuplicateLocalCopy() {
  try {
    if (STORAGE_KEY === OLD_DUPLICATE_STORAGE_KEY) return;
    const dup = localStorage.getItem(OLD_DUPLICATE_STORAGE_KEY);
    if (dup === null) return;
    if (!localStorage.getItem(STORAGE_KEY)) {
      localStorage.setItem(STORAGE_KEY, dup);
    }
    localStorage.removeItem(OLD_DUPLICATE_STORAGE_KEY);
  } catch (e) {
    // الذاكرة ممتلئة: حذف النسخة الزائدة وحده يحرر المساحة
    try {
      if (localStorage.getItem(STORAGE_KEY))
        localStorage.removeItem(OLD_DUPLICATE_STORAGE_KEY);
    } catch (e2) {}
  }
}

function loadInitialData() {
  cleanupDuplicateLocalCopy();
  let localData = null;
  if (useLocalIdb && localIdbBootRecord) {
    // النسخة ومؤشراتها من IndexedDB (محفوظتان معاً فهما متسقتان دائماً)
    localData = localIdbBootRecord.data;
    syncStateMem =
      localIdbBootRecord.sync && localIdbBootRecord.sync.v === 1
        ? localIdbBootRecord.sync
        : null;
    localIdbBootRecord = null;
  } else {
    // أول فتح بعد التحديث، أو IndexedDB غير متاح: النسخة القديمة من localStorage مع مؤشراتها
    localData = localStorage.getItem(STORAGE_KEY);
    if (useLocalIdb) {
      try {
        const s = JSON.parse(localStorage.getItem(SYNC_STATE_KEY) || "null");
        syncStateMem = localData && s && s.v === 1 ? s : null;
      } catch (e) {
        syncStateMem = null;
      }
    }
  }
  localStoreLoaded = true;
  // لا توجد نسخة محلية (جهاز جديد أو مُسحت بياناته): المزامنة القادمة كاملة
  if (!localData) clearSyncState();
  if (localData) {
    try {
      const parsedData = JSON.parse(localData);
      window.appStore = Object.assign(window.appStore, parsedData);

      // التأكد من بنية المصفوفات لضمان عدم توقف النظام
      const expectedArrays = [
        "users",
        "students",
        "teachers",
        "circles",
        "attendance",
        "teacherAttendance",
        "tasmeea",
        "tests",
        "notifications",
        "messages",
        "screenOrder",
        "logs",
        "financeRevenues",
        "financeExpenses",
        "payroll",
      ];
      expectedArrays.forEach((key) => {
        if (!Array.isArray(window.appStore[key])) {
          window.appStore[key] = [];
        }
      });

      // التحقق من حساب المدير
      let adminUser = window.appStore.users.find(
        (u) =>
          (u.username === "123456" || u.username === "admin") &&
          u.role === SAFE_ROLES.ADMIN,
      );

      if (!adminUser) {
        window.appStore.users.push({
          id: "u_admin_main",
          name: "صالح ال ناشع",
          role: SAFE_ROLES.ADMIN,
          username: "123456",
          pass: "1234",
          phone: "",
          status: "active",
          createdAt: Date.now(),
          _localSeed: true,
        });
      } else {
        adminUser.name = "صالح ال ناشع";
      }

      // التحقق من حساب الشاشة
      const hasScreen = window.appStore.users.some(
        (u) => u.username === "121212" && u.role === SAFE_ROLES.SCREEN,
      );

      if (!hasScreen) {
        window.appStore.users.push({
          id: "u_screen_fixed",
          name: "التميز الأسبوعي",
          role: SAFE_ROLES.SCREEN,
          username: "121212",
          pass: "1234",
          phone: "",
          status: "active",
          createdAt: Date.now(),
          _localSeed: true,
        });
      }

      migrateAllPasswordsRoleBased();
      saveLocalStore();
    } catch (e) {
      console.error("خطأ في قراءة LocalStorage:", e);
      clearSyncState();
      window.__initialFullLoad = true;
      seedProductionAdminOnly();
    }
  } else {
    // لا توجد نسخة على الجهاز: تظهر رسالة "جاري تحميل البيانات" بدل الأصفار حتى يكتمل التحميل
    window.__initialFullLoad = true;
    seedProductionAdminOnly();
  }

  // مزامنة السحابة (جلسة طالب أو ولي أمر محفوظة: لا تُحمَّل بيانات المجمع كله، بل بيانات
  // الطالب فقط بعد استعادة الجلسة - راجع startStudentScopedSync)
  if (isFirebaseOnline && dbFirestore) {
    const savedSession = readSavedSessionUser();
    // بوابة الطالب (?portal=student) لا يدخل منها إلا طالب أو ولي أمر، فلا داعي لتحميل الكل
    const isStudentPortal =
      !savedSession &&
      (new URLSearchParams(window.location.search).get("portal") ===
        "student" ||
        window.location.hash === "#student");
    if (
      (savedSession && savedSession.role === SAFE_ROLES.STUDENT) ||
      isStudentPortal
    ) {
      window.__studentScopedMode = true;
    } else {
      syncAndPurgeDataFromCloud();
    }
    watchForAppUpdates();
    watchAppTheme();
  }
}

// هوية المنصة (يختارها المدير من الإعدادات): classic = الهوية الحالية بلا تغيير.
// تُحفظ في مستند مستقل (meta/appTheme) وتصل لكل الأجهزة المفتوحة فوراً عند الحفظ
const APP_THEMES = [
  "classic",
  "islamic",
  "modern",
  "heritage",
  "night",
  "sky",
  "olive",
  "burgundy",
  "huda",
];
const APP_THEME_STORAGE_KEY = "HALAQAT_APP_THEME";
window.savedAppTheme = "classic";

window.applyAppTheme = function (theme, persist = true) {
  const t = APP_THEMES.includes(theme) ? theme : "classic";
  // «مظهري»: هوية المستخدم الشخصية تُعرض على جهازه بدل هوية المنصة (إلا أثناء معاينة المدير
  // لهوية المنصة في الإعدادات). هوية المنصة المحفوظة نفسها لا تتغير
  let shown = t;
  if (!window.previewAppThemeValue && typeof window.getMyLookShownTheme === "function") {
    const mine = window.getMyLookShownTheme();
    if (mine && APP_THEMES.includes(mine)) shown = mine;
  }
  if (shown === "classic") {
    document.documentElement.removeAttribute("data-app-theme");
  } else {
    document.documentElement.setAttribute("data-app-theme", shown);
  }
  if (persist) {
    window.savedAppTheme = t;
    try {
      localStorage.setItem(APP_THEME_STORAGE_KEY, t);
    } catch (e) {}
  }
  return t;
};

try {
  const cachedTheme = localStorage.getItem(APP_THEME_STORAGE_KEY);
  if (APP_THEMES.includes(cachedTheme)) window.savedAppTheme = cachedTheme;
} catch (e) {}

function watchAppTheme() {
  if (!dbFirestore) return;
  try {
    dbFirestore
      .collection("meta")
      .doc("appTheme")
      .onSnapshot(
        (doc) => {
          const theme = doc.exists ? doc.data().theme : "classic";
          window.previewAppThemeValue = null;
          applyAppTheme(theme);
          if (typeof renderThemePicker === "function") renderThemePicker();
        },
        (error) => {
          console.warn("تنبيه أثناء قراءة هوية المنصة:", error);
        },
      );
  } catch (err) {
    console.warn("خطأ في تفعيل متابعة هوية المنصة:", err);
  }
}

// رقم إصدار هذه النسخة: يجب أن يطابق ما في ملف version.json المرفوع معها
const APP_BUILD_VERSION = "2026-12-22-05";
window.APP_BUILD_VERSION = APP_BUILD_VERSION;

// مقارنة رقمين بصيغة السنة-الشهر-اليوم-الرقم: موجب إن كان الأول أحدث
function compareAppVersions(a, b) {
  const pa = String(a || "").split("-").map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "").split("-").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

// ==========================================================================
// التحديث التلقائي عند رفع نسخة جديدة: الجهاز يتحقق من ملف version.json في الموقع (بلا أي قراءة
// من قاعدة البيانات) كل 5 دقائق وعند الرجوع للبرنامج، وإذا وجد نسخة أحدث يحدّث نفسه مرة واحدة في
// لحظة آمنة: ليس أثناء الكتابة، وبعد إرسال أي حفظ معلّق. شاشة المسجد مستثناة (التحديث يُخرجها من
// ملء الشاشة). ولا يتكرر التحديث لنفس الإصدار خلال 30 دقيقة (حتى لا يدخل في حلقة إن كان الموقع
// ما زال يقدّم النسخة القديمة من ذاكرته المؤقتة)
// ==========================================================================
const RELOADED_FOR_KEY = "HALAQAT_RELOADED_FOR_VERSION";
let pendingUpdateVersion = null;
let updateRetryTimer = null;

function isScreenAccount() {
  return (
    window.currentUser && window.currentUser.role === SAFE_ROLES.SCREEN
  );
}

function userIsTyping() {
  const el = document.activeElement;
  if (
    el &&
    ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) &&
    !el.disabled
  )
    return true;
  // خانات في بطاقات التسميع كُتبت ولم تُحفظ بعد (مثل مقرر كُتب ولم يُعتمد): لا تحديث حتى تُحفظ
  if (typeof isFormFieldEdited === "function") {
    const fields = document.querySelectorAll(
      '[id^="tasmeea-details-"] input, [id^="tasmeea-details-"] select, [id^="tasmeea-details-"] textarea',
    );
    for (const f of fields) {
      if (f.disabled || f.type === "checkbox" || f.type === "radio") continue;
      try {
        if (isFormFieldEdited(f)) return true;
      } catch (e) {}
    }
  }
  return false;
}

async function applyAppUpdateSafely(version) {
  if (!version || compareAppVersions(version, APP_BUILD_VERSION) <= 0) return;
  if (isScreenAccount()) return;
  // لنفس الإصدار: محاولتان بحد أقصى، بينهما 30 دقيقة على الأقل (إن بقي الموقع يقدّم النسخة القديمة
  // من ذاكرته، أو اختلف رقم version.json عن رقم الملفات خطأً، لا يتكرر التحديث بلا نهاية)
  let lastTry = null;
  try {
    lastTry = JSON.parse(localStorage.getItem(RELOADED_FOR_KEY) || "null");
  } catch (e) {}
  if (lastTry && lastTry.v === version) {
    if ((lastTry.count || 1) >= 2) return;
    if (Date.now() - (lastTry.at || 0) < 30 * 60 * 1000) return;
  }
  // لا تحديث أثناء تحميل البيانات (حتى لا يبدأ التحميل من جديد)
  if (window.__initialFullLoad || cloudSyncInFlight) {
    clearTimeout(updateRetryTimer);
    updateRetryTimer = setTimeout(() => applyAppUpdateSafely(version), 60000);
    return;
  }

  pendingUpdateVersion = version;
  clearTimeout(updateRetryTimer);
  // لحظة غير آمنة (يكتب الآن أو نافذة مفتوحة): المحاولة بعد قليل
  if (userIsTyping() || document.querySelector(".modal-overlay.active")) {
    updateRetryTimer = setTimeout(() => applyAppUpdateSafely(version), 20000);
    return;
  }
  // إرسال أي حفظ معلّق أولاً، ولا تحديث ما دام هناك ما لم يُرفع
  if (typeof window.flushPendingWrites === "function") {
    try {
      await window.flushPendingWrites();
    } catch (e) {}
  }
  if (
    typeof window.countPendingWrites === "function" &&
    window.countPendingWrites() > 0
  ) {
    updateRetryTimer = setTimeout(() => applyAppUpdateSafely(version), 60000);
    return;
  }
  // قد يكون بدأ الكتابة أثناء انتظار إرسال المعلّق
  if (userIsTyping() || document.querySelector(".modal-overlay.active")) {
    updateRetryTimer = setTimeout(() => applyAppUpdateSafely(version), 20000);
    return;
  }
  try {
    localStorage.setItem(
      RELOADED_FOR_KEY,
      JSON.stringify({
        v: version,
        at: Date.now(),
        count: lastTry && lastTry.v === version ? (lastTry.count || 1) + 1 : 1,
      }),
    );
  } catch (e) {}
  try {
    const note = document.createElement("div");
    note.textContent = "🔄 يتم تحديث البرنامج إلى النسخة الجديدة...";
    note.style.cssText =
      "position:fixed; top:12px; left:50%; transform:translateX(-50%); z-index:9500; background:#2E657E; color:#fff; padding:8px 16px; border-radius:20px; font-weight:800; box-shadow:0 2px 10px rgba(0,0,0,0.2);";
    document.body.appendChild(note);
  } catch (e) {}
  setTimeout(() => window.location.reload(), 1200);
}

let lastVersionCheckAt = 0;
async function checkVersionFile() {
  lastVersionCheckAt = Date.now();
  try {
    const res = await fetch(`version.json?nc=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const info = await res.json();
    if (info && info.version) applyAppUpdateSafely(String(info.version));
  } catch (e) {}
}

setTimeout(checkVersionFile, 20000);
setInterval(checkVersionFile, 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkVersionFile();
});

// الطريقة القديمة (مستند meta/appVersion في قاعدة البيانات): تبقى للأجهزة التي ما زالت على نسخة
// قديمة، ويكتبها زر المدير "تحديث كل الأجهزة". النسخ الجديدة لا تصدّق الرقم المكتوب في القاعدة
// (يستطيع أي أحد كتابته)، بل تعدّه تنبيهاً فقط فتفحص ملف version.json في الموقع نفسه، ولا تتحدّث
// إلا إن كان الموقع يقدّم نسخة أحدث فعلاً (وبنفس الشروط الآمنة أعلاه)
let metaVersionCheckTimer = null;

// بطاقة المدير "تحديث كل الأجهزة": تظهر فقط حين لم تُنشر النسخة الحالية لكل الأجهزة بعد، وتختفي
// بعد الضغط عليها (أو إن كانت منشورة أصلاً) حتى تُرفع نسخة جديدة. null = لم يُعرف بعد (مخفية)
let publishedAppVersion = null;
function updatePublishCardVisibility() {
  const card = document.getElementById("admin-publish-update-card");
  if (!card) return;
  const alreadyPublished =
    publishedAppVersion === null ||
    compareAppVersions(publishedAppVersion, APP_BUILD_VERSION) >= 0;
  card.classList.toggle("style-hidden", alreadyPublished);
}

function watchForAppUpdates() {
  if (!dbFirestore) return;
  try {
    dbFirestore
      .collection("meta")
      .doc("appVersion")
      .onSnapshot(
        (doc) => {
          publishedAppVersion = doc.exists
            ? String((doc.data() || {}).latest || "")
            : "";
          updatePublishCardVisibility();
          if (!doc.exists) return;
          const latest = (doc.data() || {}).latest;
          if (latest && compareAppVersions(latest, APP_BUILD_VERSION) > 0) {
            // فحص واحد كل 30 ثانية على الأكثر مهما تكررت الكتابة في القاعدة
            const wait = Math.max(0, 30000 - (Date.now() - lastVersionCheckAt));
            clearTimeout(metaVersionCheckTimer);
            metaVersionCheckTimer = setTimeout(checkVersionFile, wait);
          }
        },
        (error) => {
          console.warn("تنبيه أثناء التحقق من إصدار التطبيق:", error);
        },
      );
  } catch (err) {
    console.warn("خطأ في تفعيل التحقق من إصدار التطبيق:", err);
  }
}

// زر المدير: يطلب من كل الأجهزة المفتوحة على نسخة قديمة أن تحدّث نفسها مرة واحدة
window.publishAppUpdateToAllDevices = async function () {
  const user = window.currentUser;
  if (!user || user.role !== SAFE_ROLES.ADMIN || !dbFirestore) return;
  if (
    !confirm(
      "سيُطلب من كل الأجهزة المفتوحة أن تحدّث نفسها مرة واحدة إلى هذه النسخة.\n\nهام: اضغط هذا الزر بعد 30 دقيقة على الأقل من رفع الملفات (حتى يكون الموقع قد بدأ يقدّم النسخة الجديدة).\n\nشاشة المسجد قد تخرج من ملء الشاشة وتحتاج لمسة واحدة لإعادتها.\n\nمتابعة؟",
    )
  )
    return;
  const status = document.getElementById("publish-update-status");
  try {
    // التحقق أن الموقع يقدّم هذه النسخة فعلاً قبل الطلب من الأجهزة
    const res = await fetch(`version.json?nc=${Date.now()}`, { cache: "no-store" });
    const info = res.ok ? await res.json() : null;
    const uploadedAt = Date.parse(res.headers.get("last-modified") || "");
    if (!isNaN(uploadedAt) && Date.now() - uploadedAt < 30 * 60 * 1000) {
      const mins = Math.max(
        1,
        Math.ceil((30 * 60 * 1000 - (Date.now() - uploadedAt)) / 60000),
      );
      alert(
        `⏳ رُفعت الملفات قبل أقل من 30 دقيقة. انتظر نحو ${mins} دقيقة ثم اضغط مرة أخرى (حتى يكون الموقع قد بدأ يقدّم النسخة الجديدة لكل الأجهزة).`,
      );
      return;
    }
    if (!info || info.version !== APP_BUILD_VERSION) {
      alert(
        "⚠️ الموقع لا يقدّم هذه النسخة بعد (أو لم يُرفع ملف version.json). انتظر قليلاً ثم أعد المحاولة.",
      );
      return;
    }
    await dbFirestore
      .collection("meta")
      .doc("appVersion")
      .set(
        { latest: APP_BUILD_VERSION, publishedAt: Date.now() },
        { merge: true },
      );
    if (status) status.textContent = "✅ تم: ستتحدّث الأجهزة المفتوحة خلال ثوانٍ";
    publishedAppVersion = APP_BUILD_VERSION;
    updatePublishCardVisibility();
    alert(
      "✅ تم: ستتحدّث الأجهزة المفتوحة خلال ثوانٍ.\n\nسيختفي هذا الزر الآن، ويظهر من جديد عند رفع نسخة جديدة.",
    );
  } catch (e) {
    console.warn("تعذّر نشر التحديث:", e);
    if (status) status.textContent = "⚠️ تعذّر الآن، حاول لاحقاً";
  }
};

function migrateAllPasswordsRoleBased() {
  let hasChanges = false;
  if (Array.isArray(window.appStore.users)) {
    window.appStore.users.forEach((user) => {
      if (user.role === SAFE_ROLES.STUDENT || user.role === "student") {
        // يُعبّى الرقم السري الافتراضي فقط إن كان مفقوداً أصلاً - وليس كلما كان
        // مختلفاً عن "1111"، لأن الشرط السابق كان يُرجع أي رقم سري خاص يضبطه
        // المدير يدوياً من "إدارة الحسابات" إلى الافتراضي بصمت في أول مزامنة تالية
        if (!user.pass || user.pass === "") {
          user.pass = "1111";
          hasChanges = true;
          if (typeof saveToCloud === "function") {
            saveToCloud("users", user.id, user);
          }
        }
      } else if (user.role === SAFE_ROLES.TEACHER || user.role === "teacher") {
        if (!user.pass || user.pass === "") {
          user.pass = "1234";
          hasChanges = true;
          if (typeof saveToCloud === "function") {
            saveToCloud("users", user.id, user);
          }
        }
      }
    });
  }

  if (Array.isArray(window.appStore.students)) {
    window.appStore.students.forEach((stu) => {
      // طلب التحاق لم يقبله المدير بعد: لا يُنشأ له حساب دخول (يُنشأ عند القبول فقط)
      if (stu.status === "pending") return;
      let userRec = (window.appStore.users || []).find((u) => u.id === stu.id);
      if (!userRec) {
        // حساب قديم بمعرّف آخر واسم مستخدمه رقم الهوية: تُنقل كلمة مروره بدل 1111 (كان الطالب
        // يفقد كلمة مروره التي غيّرها لأن الدخول صار يقارن بالحساب الجديد)
        const legacyNat = String(stu.nationalId || "").trim();
        const legacyRec = legacyNat
          ? (window.appStore.users || []).find(
              (u) =>
                u &&
                !u._localSeed &&
                (u.role === "student" || u.role === SAFE_ROLES.STUDENT) &&
                String(u.username || "").trim() === legacyNat &&
                u.pass,
            )
          : null;
        userRec = {
          id: stu.id,
          name: stu.name,
          phone: stu.phone || stu.parentPhone,
          role: "student",
          username: stu.nationalId || stu.phone || stu.id,
          pass: (legacyRec && String(legacyRec.pass)) || "1111",
          status: stu.status || "active",
          createdAt: stu.createdAt || Date.now(),
        };
        window.appStore.users.push(userRec);
        hasChanges = true;
        if (typeof saveToCloud === "function") {
          saveToCloud("users", userRec.id, userRec);
        }
      }
    });
  }

  if (hasChanges) {
    saveLocalStore();
  }
}

// حفظ الحالة في التخزين المحلي فوراً وبشكل دائم
function saveLocalStore() {
  // قبل قراءة النسخة المحفوظة لا يُكتب شيء (وإلا كُتبت نسخة فارغة فوق بيانات الجهاز)
  if (!localStoreLoaded) return true;
  if (useLocalIdb) {
    scheduleLocalIdbPersist();
    return true;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(window.appStore));
    return true;
  } catch (e) {
    console.error("فشل حفظ البيانات في LocalStorage:", e);
    // النسخة المحلية المحفوظة لم تعد مطابقة لمؤشرات "التغييرات فقط"، فالمزامنة القادمة
    // تكون كاملة حتى لا تفوت أي بيانات
    clearSyncState();
    return false;
  }
}

function seedProductionAdminOnly() {
  const baseTime = Date.now();
  window.appStore = {
    users: [
      {
        id: "u_admin_main",
        name: "صالح ال ناشع",
        role: SAFE_ROLES.ADMIN,
        username: "123456",
        pass: "1234",
        phone: "",
        status: "active",
        createdAt: baseTime,
        _localSeed: true,
      },
      {
        id: "u_screen_fixed",
        name: "التميز الأسبوعي",
        role: SAFE_ROLES.SCREEN,
        username: "121212",
        pass: "1234",
        phone: "",
        status: "active",
        createdAt: baseTime,
        _localSeed: true,
      },
    ],
    teachers: [],
    circles: [],
    students: [],
    attendance: [],
    teacherAttendance: [],
    tasmeea: [],
    tests: [],
    notifications: [],
    messages: [],
    screenOrder: [],
    circlesOrder: [],
    trophyStudentId: null,
    trophyStudentIds: [],
    settings: { ...SAFE_DEFAULT_SETTINGS },
    logs: [
      {
        id: "log_" + baseTime,
        userName: "صالح ال ناشع",
        action: "تهيئة النظام وتدشين الحسابات",
        timestamp: new Date().toLocaleDateString("ar-SA"),
      },
    ],
    financeRevenues: [],
    financeExpenses: [],
    payroll: [],
  };
  saveLocalStore();
}

const CLOUD_SYNC_MIN_INTERVAL_MS = 2 * 60 * 1000;
const LAST_SYNC_KEY = "HALAQAT_LAST_CLOUD_SYNC_AT";

// ==========================================================================
// تقليل القراءات: "جلب التغييرات فقط"
// كل جهاز يحتفظ بنسخته المحلية، وبعد أول مزامنة كاملة يسأل Firestore في كل مزامنة
// تالية عن المستندات التي تغيّرت فقط منذ آخر مرة (بدل قراءة كل المستندات كل مرة).
// - كل حفظ عبر saveToCloud يضع ختم وقت من ساعة الخادم نفسه (_srvAt) فلا تؤثر ساعة الجهاز.
// - ويُسأل أيضاً بختم updatedAt (ساعة الجهاز) مع هامش 10 دقائق، حتى تصل تعديلات أي جهاز
//   ما زال يعمل بنسخة قديمة من البرنامج لا تضع ختم الخادم.
// - مزامنة كاملة تلقائياً: أول مرة على الجهاز، أو بعد مسح بياناته، أو مرة كل 7 أيام، أو
//   إذا فشل حفظ النسخة المحلية، أو إذا فشلت مزامنة التغييرات لأي سبب.
// - طريقة الدمج نفسها (المحلي يفوز إلا إذا كانت السحابية أحدث مؤكداً) وشواهد الحذف لم تتغيّر.
// ==========================================================================
const DELTA_SYNC_ENABLED = true;
const SYNC_STATE_KEY = "HALAQAT_SYNC_STATE_V1";
const FULL_SYNC_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
const SERVER_STAMP_FIELD = "_srvAt";
const DELTA_OVERLAP_SERVER_MS = 60 * 1000;
const DELTA_OVERLAP_CLIENT_MS = 10 * 60 * 1000;

const CLOUD_SYNC_COLLECTIONS = [
  "users",
  "students",
  "teachers",
  "circles",
  "settings",
  "logs",
  "attendance",
  "teacherAttendance",
  "tasmeea",
  "tasmeeaKashf",
  "tests",
  "notifications",
  "messages",
  "screenOrder",
  "financeRevenues",
  "financeExpenses",
  "payroll",
];

// مجموعات المستند الواحد ذات المعالجة الخاصة: عند تغيّر أي مستند فيها تُقرأ كاملة (مستندان
// أو أقل) وتُطبَّق بنفس منطق المزامنة الكاملة تماماً حتى لا يتغيّر أي سلوك
const SPECIAL_SYNC_COLLECTIONS = ["settings", "screenOrder"];

// في وضع IndexedDB: المؤشرات في الذاكرة وتُحفظ مع النسخة في سجل واحد. تُعاد نسخة مستقلة في كل
// قراءة (كما كانت تُقرأ من localStorage) حتى لا يغيّرها أحد دون حفظها
function readSyncState() {
  if (useLocalIdb) {
    return syncStateMem && syncStateMem.v === 1
      ? JSON.parse(JSON.stringify(syncStateMem))
      : null;
  }
  try {
    const s = JSON.parse(localStorage.getItem(SYNC_STATE_KEY) || "null");
    return s && s.v === 1 ? s : null;
  } catch (e) {
    return null;
  }
}

function writeSyncState(state) {
  if (useLocalIdb) {
    try {
      syncStateMem = state ? JSON.parse(JSON.stringify(state)) : null;
    } catch (e) {
      syncStateMem = null;
    }
    if (localStoreLoaded) scheduleLocalIdbPersist();
    return !!syncStateMem;
  }
  try {
    localStorage.setItem(SYNC_STATE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    clearSyncState();
    return false;
  }
}

function clearSyncState() {
  if (useLocalIdb) {
    syncStateMem = null;
    if (localStoreLoaded) scheduleLocalIdbPersist();
    return;
  }
  try {
    localStorage.removeItem(SYNC_STATE_KEY);
  } catch (e) {}
}

function stampMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number")
    return v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6);
  return 0;
}

function newSyncCursor() {
  return { srv: 0, upd: 0 };
}

function advanceSyncCursor(cursor, data, updField) {
  if (!data) return;
  const srv = stampMillis(data[SERVER_STAMP_FIELD]);
  if (srv > cursor.srv) cursor.srv = srv;
  const upd = data[updField];
  // يُتجاهل ختم جهاز ساعته متقدمة كثيراً حتى لا يقفز المؤشر للمستقبل فتفوت تعديلات لاحقة
  if (
    typeof upd === "number" &&
    upd > cursor.upd &&
    upd <= Date.now() + 5 * 60 * 1000
  ) {
    cursor.upd = upd;
  }
}

// مستند سحابي ← عنصر محلي (ختم الخادم يخص المزامنة فقط فلا يُخزَّن محلياً)
function cloudDocToLocalItem(doc) {
  const data = doc.data() || {};
  delete data[SERVER_STAMP_FIELD];
  delete data[WRITE_TOKEN_FIELD];
  return { id: doc.id, ...data };
}

function isDeltaSyncUsable(state) {
  if (!DELTA_SYNC_ENABLED || !state || !state.cursors || !state.tombs)
    return false;
  const now = Date.now();
  if (!state.lastFullAt || now - state.lastFullAt > FULL_SYNC_EVERY_MS)
    return false;
  // ساعة الجهاز رجعت للخلف بشكل واضح: الأسلم مزامنة كاملة
  if (now < state.lastFullAt - 24 * 60 * 60 * 1000) return false;
  if (!state.cursors.deletedTombstones) return false;
  return CLOUD_SYNC_COLLECTIONS.every((c) => state.cursors[c]);
}

window.isFullCloudSyncDue = function () {
  return !isDeltaSyncUsable(readSyncState());
};

// بصمة مستند (ختم الخادم + ختم الجهاز) لمعرفة هل تغيّر فعلاً منذ آخر تطبيق
function specialDocSignature(doc) {
  const d = doc.data() || {};
  return `${stampMillis(d[SERVER_STAMP_FIELD])}|${d.updatedAt ?? ""}`;
}

function recordSpecialSignatures(state, col, docs) {
  if (!state.specialSigs) state.specialSigs = {};
  const sigs = {};
  docs.forEach((doc) => {
    sigs[doc.id] = specialDocSignature(doc);
  });
  state.specialSigs[col] = sigs;
}

// تطبيق مجموعات المستند الواحد (نفس منطق المزامنة الكاملة السابق حرفياً)
function applySpecialCloudCollection(col, cloudItems) {
  if (col === "settings") {
    window.appStore.settings = cloudItems[0] || SAFE_DEFAULT_SETTINGS;
  } else if (col === "screenOrder") {
    window.appStore.screenOrder = cloudItems[0]?.order || [];
    // ترقية من حقل "الكأس المفرد" القديم إلى قائمة (كأس واحد لكل حلقة) دون فقدان
    // أي اختيار سابق كان قد حدّده المدير قبل هذا التحديث
    const cloudTrophyIds = cloudItems[0]?.trophyStudentIds;
    window.appStore.trophyStudentIds = Array.isArray(cloudTrophyIds)
      ? cloudTrophyIds
      : cloudItems[0]?.trophyStudentId
        ? [cloudItems[0].trophyStudentId]
        : [];
    window.appStore.trophyStudentId = null;
    // اختيارات "المركز الأول" لكل أسبوع (تبقى محفوظة لتقرير التميز)
    const firstPlace = cloudItems[0]?.firstPlaceByWeek;
    window.appStore.firstPlaceByWeek =
      firstPlace && typeof firstPlace === "object" && !Array.isArray(firstPlace)
        ? firstPlace
        : {};
    // التحكم الكامل في التميز وأقسام الشاشة والكؤوس لكل أسبوع (دفعة 2026-12-22)
    const scrObj = (v) =>
      v && typeof v === "object" && !Array.isArray(v) ? v : {};
    window.appStore.tamayuzOverrides = scrObj(cloudItems[0]?.tamayuzOverrides);
    window.appStore.trophyByWeek = scrObj(cloudItems[0]?.trophyByWeek);
    window.appStore.screenSlides = scrObj(cloudItems[0]?.screenSlides);
    const scrWeek = parseInt(cloudItems[0]?.screenTamayuzWeek, 10);
    window.appStore.screenTamayuzWeek = scrWeek >= 1 ? scrWeek : 0;
  }
}

// دمج عناصر سحابية مع المحلية بالمعرف (ID) لمنع ضياع أي سجل غير مرفوع - باستثناء أي
// معرّف له "شاهد حذف" فيُستبعد نهائياً من الطرفين. يُستخدم للمزامنة الكاملة (كل المستندات)
// ولمزامنة التغييرات (المستندات المتغيّرة فقط) بنفس المنطق تماماً
function mergeCloudItemsIntoLocal(col, cloudItems, deletedIds) {
  const localItems = Array.isArray(window.appStore[col])
    ? window.appStore[col]
    : [];
  const mergedMap = new Map();

  localItems.forEach((it) => {
    if (it && it.id && !(deletedIds && deletedIds.has(String(it.id)))) {
      mergedMap.set(String(it.id), it);
    }
  });
  cloudItems.forEach((it) => {
    if (it && it.id && !(deletedIds && deletedIds.has(String(it.id)))) {
      const existing = mergedMap.get(String(it.id));
      // تفضيل النسخة المحلية افتراضياً عند أي التباس (بدل تفضيل السحابة كما كان
      // سابقاً): تُستبدَل المحلية بالسحابية فقط إذا كانت السحابية تحمل ختم وقت
      // "أحدث فعلياً وبشكل مؤكد" من المحلية. أي حالة غموض (ختم وقت مفقود من أي
      // طرف، تساوي الختمين، إلخ) تُبقي المحلية كما هي - لأن تفضيل السحابة
      // افتراضياً كان يُرجع تعديلات المدير الأخيرة لحالتها القديمة بصمت كلما
      // قرأت المزامنة الدورية نسخة سحابية لم تتحدّث بعد بتعديله (وهو السبب
      // الفعلي وراء ظهور التعديلات وكأنها "لا تُحفظ")
      const cloudIsConfirmedNewer =
        typeof it.updatedAt === "number" &&
        (!existing ||
          typeof existing.updatedAt !== "number" ||
          it.updatedAt >= existing.updatedAt);
      // التساوي = آخر تعديل في الخادم هو تعديل هذا الجهاز نفسه (حفظ جزئي)، ونسخة الخادم حينها أكمل
      // (فيها ما كتبه غيره في بقية الحقول)، فتُعتمد بدل بقاء نسخة الجهاز القديمة
      if (existing && !cloudIsConfirmedNewer) {
        return;
      }
      // الحساب الافتراضي المحلي (1234) يُستبدل كلياً بالسجل الحقيقي من الخادم، فلا يبقى فيه شيء منه
      const merged =
        existing && existing._localSeed ? { ...it } : { ...(existing || {}), ...it };
      if (merged._localSeed) delete merged._localSeed;
      mergedMap.set(String(it.id), merged);
    }
  });

  window.appStore[col] = Array.from(mergedMap.values());
}

function removeTombstonedLocalItems(col, deletedIds) {
  if (!deletedIds || !Array.isArray(window.appStore[col])) return;
  window.appStore[col] = window.appStore[col].filter(
    (it) => !(it && it.id && deletedIds.has(String(it.id))),
  );
}

function tombsToSets(tombs) {
  const sets = {};
  Object.keys(tombs || {}).forEach((col) => {
    sets[col] = new Set((tombs[col] || []).map(String));
  });
  return sets;
}

// المستندات التي تغيّرت بعد المؤشر: بختم الخادم أو بختم الجهاز (لأجهزة النسخة القديمة)
async function fetchChangedCloudDocs(col, cursor, updField) {
  const ref = dbFirestore.collection(col);
  const srvFrom = firebase.firestore.Timestamp.fromMillis(
    Math.max(0, cursor.srv - DELTA_OVERLAP_SERVER_MS),
  );
  const updFrom = Math.max(0, cursor.upd - DELTA_OVERLAP_CLIENT_MS);
  const [bySrv, byUpd] = await Promise.all([
    ref.where(SERVER_STAMP_FIELD, ">", srvFrom).get(),
    ref.where(updField, ">", updFrom).get(),
  ]);
  const byId = new Map();
  bySrv.docs.forEach((d) => byId.set(d.id, d));
  byUpd.docs.forEach((d) => byId.set(d.id, d));
  return Array.from(byId.values());
}

// المزامنة الكاملة (نفس السابق) + حساب مؤشرات التغييرات لكل مجموعة
async function runFullCloudSync() {
  const state = {
    v: 1,
    lastFullAt: Date.now(),
    cursors: {},
    tombs: {},
  };
  let stateUsable = true;

  // جلب "شواهد الحذف" أولاً لبناء قائمة استبعاد: بدونها، أي سجل حُذف فعلياً من جهاز
  // ما يبقى موجوداً في النسخة المحلية لجهاز آخر لأن الدمج لا يحذف أي سجل محلي
  // بتصميمه (لحماية البيانات غير المرفوعة بعد)، وهذا بالضبط سبب "عودة المحذوفات"
  const deletedSets = {};
  try {
    const tombCursor = newSyncCursor();
    const tombSnapshot = await dbFirestore
      .collection("deletedTombstones")
      .get();
    tombSnapshot.docs.forEach((doc) => {
      const d = doc.data();
      advanceSyncCursor(tombCursor, d, "deletedAt");
      if (d && d.collection && d.docId) {
        if (!deletedSets[d.collection]) deletedSets[d.collection] = new Set();
        deletedSets[d.collection].add(String(d.docId));
      }
    });
    state.cursors.deletedTombstones = tombCursor;
  } catch (e) {
    console.warn("تعذّر جلب سجل شواهد الحذف (deletedTombstones):", e);
    stateUsable = false;
  }

  for (const col of CLOUD_SYNC_COLLECTIONS) {
    // دخل طالب أو ولي أمر أثناء التحميل الكامل: يتوقف (لا تُكتب مؤشرات مزامنة، فالمزامنة
    // القادمة لأي مدير أو معلم على هذا الجهاز تكون كاملة كالمعتاد)
    if (window.__studentScopedMode) {
      throw new Error("توقف التحميل الكامل: جهاز طالب يحمّل بياناته فقط");
    }
    const deletedIds = deletedSets[col];
    const cursor = newSyncCursor();
    const snapshot = await dbFirestore.collection(col).get();
    snapshot.docs.forEach((doc) =>
      advanceSyncCursor(cursor, doc.data(), "updatedAt"),
    );
    state.cursors[col] = cursor;
    if (SPECIAL_SYNC_COLLECTIONS.includes(col)) {
      recordSpecialSignatures(state, col, snapshot.docs);
    }

    if (!snapshot.empty) {
      const cloudItems = snapshot.docs.map(cloudDocToLocalItem);
      if (SPECIAL_SYNC_COLLECTIONS.includes(col)) {
        applySpecialCloudCollection(col, cloudItems);
      } else {
        mergeCloudItemsIntoLocal(col, cloudItems, deletedIds);
      }
    } else if (deletedIds) {
      // المجموعة السحابية فارغة بالكامل لكن توجد شواهد حذف: نظّف المحلي منها احتياطاً
      removeTombstonedLocalItems(col, deletedIds);
    }
  }

  Object.keys(deletedSets).forEach((col) => {
    state.tombs[col] = Array.from(deletedSets[col]);
  });
  return stateUsable ? state : null;
}

// مزامنة التغييرات فقط منذ آخر مزامنة
async function runDeltaCloudSync(prevState) {
  const state = JSON.parse(JSON.stringify(prevState));

  const tombCursor = state.cursors.deletedTombstones;
  const tombDocs = await fetchChangedCloudDocs(
    "deletedTombstones",
    tombCursor,
    "deletedAt",
  );
  const newTombs = {};
  tombDocs.forEach((doc) => {
    const d = doc.data();
    advanceSyncCursor(tombCursor, d, "deletedAt");
    if (d && d.collection && d.docId) {
      if (!state.tombs[d.collection]) state.tombs[d.collection] = [];
      if (!state.tombs[d.collection].includes(String(d.docId))) {
        state.tombs[d.collection].push(String(d.docId));
      }
      if (!newTombs[d.collection]) newTombs[d.collection] = new Set();
      newTombs[d.collection].add(String(d.docId));
    }
  });
  const deletedSets = tombsToSets(state.tombs);
  Object.keys(newTombs).forEach((col) =>
    removeTombstonedLocalItems(col, newTombs[col]),
  );

  const changes = await Promise.all(
    CLOUD_SYNC_COLLECTIONS.map(async (col) => ({
      col,
      docs: await fetchChangedCloudDocs(col, state.cursors[col], "updatedAt"),
    })),
  );

  for (const { col, docs } of changes) {
    const cursor = state.cursors[col];
    docs.forEach((doc) => advanceSyncCursor(cursor, doc.data(), "updatedAt"));
    if (docs.length === 0) continue;

    if (SPECIAL_SYNC_COLLECTIONS.includes(col)) {
      // الهامش الزمني يُرجع آخر مستند مرة أخرى دائماً؛ لا تُعاد القراءة إلا إذا اختلف
      // ختم أي مستند عمّا طُبّق آخر مرة (تغيير فعلي)
      const knownSigs = (state.specialSigs && state.specialSigs[col]) || null;
      const reallyChanged =
        !knownSigs ||
        docs.some((doc) => knownSigs[doc.id] !== specialDocSignature(doc));
      if (!reallyChanged) continue;
      const snapshot = await dbFirestore.collection(col).get();
      recordSpecialSignatures(state, col, snapshot.docs);
      if (!snapshot.empty) {
        applySpecialCloudCollection(
          col,
          snapshot.docs.map(cloudDocToLocalItem),
        );
      }
    } else {
      mergeCloudItemsIntoLocal(
        col,
        docs.map(cloudDocToLocalItem),
        deletedSets[col],
      );
    }
  }

  return state;
}

let cloudSyncInFlight = null;

// مزامنة ذكية تدمج البيانات ولا تحذف أي سجلات سابقة نهائياً
// options.forceFull: مزامنة كاملة الآن (زر المدير) متجاوزة الحد الأدنى بين مزامنتين
async function syncAndPurgeDataFromCloud(options) {
  if (!dbFirestore) return;
  // جهاز الطالب أو ولي الأمر يحمّل بيانات الطالب فقط
  if (window.__studentScopedMode) return;
  const forceFull = !!(options && options.forceFull);

  // مزامنة واحدة فقط في نفس الوقت (كانت تبدأ مزامنتان كاملتان معاً عند الدخول ثم فتح
  // التسميع مباشرة قبل انتهاء الأولى فتتضاعف القراءات)
  if (cloudSyncInFlight) return cloudSyncInFlight;

  // الحد الأدنى بين مزامنتين (دقيقتان) لا يُطبَّق إذا لم تكن على الجهاز نسخة محفوظة أصلاً: كان
  // الجهاز الذي امتلأت ذاكرته يبقى فارغاً (أصفاراً) حتى دقيقتين قبل أن يبدأ التحميل
  const lastSync = Number(localStorage.getItem(LAST_SYNC_KEY) || 0);
  const firstLoadShortcut =
    window.__initialFullLoad && !window.__initialLoadShortcutUsed;
  if (
    !forceFull &&
    !firstLoadShortcut &&
    Date.now() - lastSync < CLOUD_SYNC_MIN_INTERVAL_MS
  ) {
    return;
  }
  // يُستعمل الاختصار مرة واحدة فقط: إن فشل التحميل الأول لا تتكرر مزامنة كاملة عند كل رجوع
  if (firstLoadShortcut) window.__initialLoadShortcutUsed = true;

  cloudSyncInFlight = (async () => {
    try {
      const prevState = readSyncState();
      let newState = null;
      let mode = "full";

      if (!forceFull && isDeltaSyncUsable(prevState)) {
        try {
          newState = await runDeltaCloudSync(prevState);
          mode = "delta";
        } catch (deltaErr) {
          console.warn(
            "تعذّرت مزامنة التغييرات فقط، سيتم إجراء مزامنة كاملة بدلاً منها:",
            deltaErr,
          );
          newState = null;
        }
      }
      if (mode === "full") {
        newState = await runFullCloudSync();
      }

      migrateAllPasswordsRoleBased();
      const savedLocally = saveLocalStore();
      if (savedLocally && newState) writeSyncState(newState);
      else clearSyncState();
      localStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
      window.lastCloudSyncMode = mode;
      if (window.__initialFullLoad) {
        window.__initialFullLoad = false;
        window.__initialFullLoadFailed = false;
        if (typeof updateDataLoadingOverlay === "function")
          updateDataLoadingOverlay();
      }

      // تمرير الشاشة الظاهرة فعلياً حتى تُعاد كتابتها ببيانات المزامنة الجديدة (حذف
      // طالب من قبل المدير، تغيير حالة تحضير...) - بدون تمرير المعرّف هنا لا تُنفَّذ
      // أي دالة عرض خاصة بالشاشة (كل شروط "if (viewId === ...)" في refreshActiveView
      // تبقى معطَّلة)، فتبقى الشاشة المفتوحة بالبيانات القديمة حتى يُعاد تحميل الصفحة
      if (typeof refreshActiveView === "function") {
        const activeViewId = document.querySelector(".content-view.active")?.id;
        refreshActiveView(activeViewId);
      }
      // حساب أُوقف (أو طلب التحاق لم يُقبل) وصاحبه داخل حالياً: يُخرج فوراً
      if (typeof enforceBlockedAccountLogout === "function")
        enforceBlockedAccountLogout();
      return mode;
    } catch (err) {
      if (window.__initialFullLoad) {
        window.__initialFullLoadFailed = true;
        if (typeof updateDataLoadingOverlay === "function")
          updateDataLoadingOverlay();
      }
      console.warn(
        "لم تتم المزامنة مع Firestore، تم الاعتماد على النسخة المحلية المعتمدة:",
        err,
      );
      return null;
    } finally {
      cloudSyncInFlight = null;
    }
  })();
  return cloudSyncInFlight;
}

// ==========================================================================
// شاشة العرض (حساب الشاشة فقط): "الاستماع للتغييرات" بدل مزامنة دورية كل 5 دقائق.
// لا تُحسب أي قراءة طالما لم يتغيّر شيء، وكل تعديل يُقرأ مرة واحدة فقط ويظهر على الشاشة
// عند التبديل التالي للشرائح. تُعاد تهيئة الاستماع كل ساعتين بمؤشرات محدَّثة.
// ==========================================================================
const SCREEN_LIVE_COLLECTIONS = [
  "tests",
  "students",
  "teachers",
  "circles",
  "attendance",
  "tasmeea",
  "screenOrder",
  "settings",
];
const SCREEN_LIVE_RESTART_MS = 2 * 60 * 60 * 1000;

let screenLiveUnsubs = [];
let screenLiveState = null;
let screenLiveRestartTimer = null;
let screenLivePersistTimer = null;
let screenLiveSpecialTimers = {};

function persistScreenLiveState() {
  if (!screenLiveState) return;
  const saved = saveLocalStore();
  if (!saved) return;
  // دمج مع المحفوظ (قد تكون مزامنة أخرى حدّثته) بأخذ الأحدث لكل مؤشر
  const stored = readSyncState();
  if (stored && stored.cursors && stored.tombs) {
    Object.keys(screenLiveState.cursors).forEach((col) => {
      const a = screenLiveState.cursors[col];
      const b = stored.cursors[col];
      if (b) {
        a.srv = Math.max(a.srv || 0, b.srv || 0);
        a.upd = Math.max(a.upd || 0, b.upd || 0);
      }
    });
    Object.keys(stored.cursors).forEach((col) => {
      if (!screenLiveState.cursors[col])
        screenLiveState.cursors[col] = stored.cursors[col];
    });
    Object.keys(stored.tombs).forEach((col) => {
      const set = new Set(screenLiveState.tombs[col] || []);
      (stored.tombs[col] || []).forEach((id) => set.add(id));
      screenLiveState.tombs[col] = Array.from(set);
    });
    screenLiveState.lastFullAt = Math.max(
      screenLiveState.lastFullAt || 0,
      stored.lastFullAt || 0,
    );
  }
  writeSyncState(screenLiveState);
}

function scheduleScreenLivePersist() {
  window.__screenDataDirty = true;
  clearTimeout(screenLivePersistTimer);
  screenLivePersistTimer = setTimeout(persistScreenLiveState, 3000);
}

function handleScreenLiveDocs(col, docs) {
  if (!screenLiveState || docs.length === 0) return;
  const updField = col === "deletedTombstones" ? "deletedAt" : "updatedAt";
  const cursor =
    screenLiveState.cursors[col] ||
    (screenLiveState.cursors[col] = newSyncCursor());
  docs.forEach((doc) => advanceSyncCursor(cursor, doc.data(), updField));

  if (col === "deletedTombstones") {
    docs.forEach((doc) => {
      const d = doc.data();
      if (!d || !d.collection || !d.docId) return;
      if (!screenLiveState.tombs[d.collection])
        screenLiveState.tombs[d.collection] = [];
      if (!screenLiveState.tombs[d.collection].includes(String(d.docId)))
        screenLiveState.tombs[d.collection].push(String(d.docId));
      removeTombstonedLocalItems(d.collection, new Set([String(d.docId)]));
    });
  } else if (SPECIAL_SYNC_COLLECTIONS.includes(col)) {
    // مستند أو مستندان فقط: يُعاد قراءتهما كاملين بنفس منطق المزامنة الكاملة
    clearTimeout(screenLiveSpecialTimers[col]);
    screenLiveSpecialTimers[col] = setTimeout(async () => {
      try {
        const snapshot = await dbFirestore.collection(col).get();
        if (!snapshot.empty) {
          applySpecialCloudCollection(
            col,
            snapshot.docs.map(cloudDocToLocalItem),
          );
          scheduleScreenLivePersist();
        }
      } catch (e) {
        console.warn("تعذّر تحديث إعدادات الشاشة:", e);
      }
    }, 1500);
    return;
  } else {
    const deletedIds = new Set((screenLiveState.tombs[col] || []).map(String));
    mergeCloudItemsIntoLocal(col, docs.map(cloudDocToLocalItem), deletedIds);
  }
  scheduleScreenLivePersist();
}

window.stopScreenLiveSync = function () {
  screenLiveUnsubs.forEach((unsub) => {
    try {
      unsub();
    } catch (e) {}
  });
  screenLiveUnsubs = [];
  clearTimeout(screenLiveRestartTimer);
  screenLiveRestartTimer = null;
  if (screenLiveState) persistScreenLiveState();
  screenLiveState = null;
};

window.isScreenLiveSyncActive = function () {
  return screenLiveUnsubs.length > 0;
};

window.startScreenLiveSync = async function () {
  if (!dbFirestore || !DELTA_SYNC_ENABLED) return false;
  const isScreenUser = () =>
    window.currentUser && window.currentUser.role === SAFE_ROLES.SCREEN;
  if (!isScreenUser()) return false;

  window.stopScreenLiveSync();
  // لا يبدأ الاستماع إلا بعد مزامنة سليمة (كاملة أو تغييرات) حتى تكون المؤشرات صحيحة
  if (cloudSyncInFlight) await cloudSyncInFlight;
  if (!isDeltaSyncUsable(readSyncState())) {
    await syncAndPurgeDataFromCloud({ forceFull: true });
  }
  const state = readSyncState();
  if (!isScreenUser() || !isDeltaSyncUsable(state)) return false;
  screenLiveState = state;

  [...SCREEN_LIVE_COLLECTIONS, "deletedTombstones"].forEach((col) => {
    const updField = col === "deletedTombstones" ? "deletedAt" : "updatedAt";
    const cursor = screenLiveState.cursors[col] || newSyncCursor();
    const ref = dbFirestore.collection(col);
    const queries = [
      ref.where(
        SERVER_STAMP_FIELD,
        ">",
        firebase.firestore.Timestamp.fromMillis(
          Math.max(0, cursor.srv - DELTA_OVERLAP_SERVER_MS),
        ),
      ),
      ref.where(updField, ">", Math.max(0, cursor.upd - DELTA_OVERLAP_CLIENT_MS)),
    ];
    queries.forEach((q) => {
      const unsub = q.onSnapshot(
        (snap) => {
          const changed = snap
            .docChanges()
            .filter((ch) => ch.type !== "removed")
            .map((ch) => ch.doc);
          handleScreenLiveDocs(col, changed);
        },
        (err) => {
          console.warn(`تعذّر الاستماع لتغييرات ${col}:`, err);
        },
      );
      screenLiveUnsubs.push(unsub);
    });
  });

  // إعادة تهيئة دورية بمؤشرات محدَّثة: إن انقطع الاتصال طويلاً لا يُعاد قراءة إلا القليل
  screenLiveRestartTimer = setTimeout(() => {
    if (isScreenUser()) window.startScreenLiveSync();
  }, SCREEN_LIVE_RESTART_MS);
  return true;
};

// ==========================================================================
// التحديث اللحظي لجهاز المدير والمعلم: نفس طريقة شاشة العرض (الاستماع للتغييرات فقط بعد آخر
// مزامنة)، فأي تعديل من جوال آخر يصل خلال ثوانٍ ويُعاد رسم الشاشة المفتوحة. لا تُحسب قراءة
// إلا للمستند الذي تغيّر فعلاً. الدمج نفسه (المحلي يبقى إلا إذا كانت السحابية أحدث) وشواهد
// الحذف كما هي. إن لم تكن المزامنة السابقة سليمة لا يبدأ الاستماع ويبقى السلوك القديم كما هو.
// ==========================================================================
const USER_LIVE_TEACHER_COLLECTIONS = [
  "users",
  "students",
  "teachers",
  "circles",
  "settings",
  "attendance",
  "teacherAttendance",
  "tasmeea",
  "tasmeeaKashf",
  "tests",
  "notifications",
  "messages",
  "screenOrder",
];
const USER_LIVE_RESTART_MS = 2 * 60 * 60 * 1000;

let userLiveUnsubs = [];
let userLiveState = null;
let userLiveBroken = false;
let userLiveRestartTimer = null;
let userLivePersistTimer = null;
let userLiveRenderTimer = null;
let userLiveSpecialTimers = {};
let userLiveStarting = null;

function persistUserLiveState() {
  if (!userLiveState) return;
  if (!saveLocalStore()) return;
  const stored = readSyncState();
  if (stored && stored.cursors && stored.tombs) {
    Object.keys(userLiveState.cursors).forEach((col) => {
      const a = userLiveState.cursors[col];
      const b = stored.cursors[col];
      if (b) {
        a.srv = Math.max(a.srv || 0, b.srv || 0);
        a.upd = Math.max(a.upd || 0, b.upd || 0);
      }
    });
    Object.keys(stored.cursors).forEach((col) => {
      if (!userLiveState.cursors[col])
        userLiveState.cursors[col] = stored.cursors[col];
    });
    Object.keys(stored.tombs).forEach((col) => {
      const set = new Set(userLiveState.tombs[col] || []);
      (stored.tombs[col] || []).forEach((id) => set.add(id));
      userLiveState.tombs[col] = Array.from(set);
    });
    userLiveState.lastFullAt = Math.max(
      userLiveState.lastFullAt || 0,
      stored.lastFullAt || 0,
    );
  }
  writeSyncState(userLiveState);
}

// إعادة رسم الشاشة المفتوحة بعد وصول تغييرات - تُؤجَّل ما دام المستخدم يكتب أو يختار داخلها
function scheduleUserLiveRender(delay = 800) {
  clearTimeout(userLiveRenderTimer);
  userLiveRenderTimer = setTimeout(() => {
    const active = document.querySelector(".content-view.active");
    const focused = document.activeElement;
    if (
      active &&
      focused &&
      active.contains(focused) &&
      ["INPUT", "TEXTAREA", "SELECT"].includes(focused.tagName)
    ) {
      scheduleUserLiveRender(2000);
      return;
    }
    if (typeof refreshActiveView === "function" && active) {
      refreshActiveView(active.id);
    }
    if (typeof enforceBlockedAccountLogout === "function")
      enforceBlockedAccountLogout();
  }, delay);
}

function handleUserLiveDocs(col, docs) {
  if (!userLiveState || docs.length === 0) return;
  const updField = col === "deletedTombstones" ? "deletedAt" : "updatedAt";
  const cursor =
    userLiveState.cursors[col] || (userLiveState.cursors[col] = newSyncCursor());
  docs.forEach((doc) => advanceSyncCursor(cursor, doc.data(), updField));

  if (col === "deletedTombstones") {
    docs.forEach((doc) => {
      const d = doc.data();
      if (!d || !d.collection || !d.docId) return;
      if (!userLiveState.tombs[d.collection])
        userLiveState.tombs[d.collection] = [];
      if (!userLiveState.tombs[d.collection].includes(String(d.docId)))
        userLiveState.tombs[d.collection].push(String(d.docId));
      removeTombstonedLocalItems(d.collection, new Set([String(d.docId)]));
    });
  } else if (SPECIAL_SYNC_COLLECTIONS.includes(col)) {
    clearTimeout(userLiveSpecialTimers[col]);
    userLiveSpecialTimers[col] = setTimeout(async () => {
      try {
        const snapshot = await dbFirestore.collection(col).get();
        if (!snapshot.empty && userLiveState) {
          applySpecialCloudCollection(col, snapshot.docs.map(cloudDocToLocalItem));
          if (col === "settings" && typeof applyAppIdentity === "function")
            applyAppIdentity();
          clearTimeout(userLivePersistTimer);
          userLivePersistTimer = setTimeout(persistUserLiveState, 3000);
          scheduleUserLiveRender();
        }
      } catch (e) {
        console.warn("تعذّر تحديث الإعدادات:", e);
      }
    }, 1500);
    return;
  } else {
    const deletedIds = new Set((userLiveState.tombs[col] || []).map(String));
    mergeCloudItemsIntoLocal(col, docs.map(cloudDocToLocalItem), deletedIds);
  }
  clearTimeout(userLivePersistTimer);
  userLivePersistTimer = setTimeout(persistUserLiveState, 3000);
  scheduleUserLiveRender();
}

window.stopUserLiveSync = function () {
  userLiveUnsubs.forEach((unsub) => {
    try {
      unsub();
    } catch (e) {}
  });
  userLiveUnsubs = [];
  clearTimeout(userLiveRestartTimer);
  userLiveRestartTimer = null;
  clearTimeout(userLiveRenderTimer);
  Object.keys(userLiveSpecialTimers).forEach((k) =>
    clearTimeout(userLiveSpecialTimers[k]),
  );
  userLiveSpecialTimers = {};
  if (userLiveState) {
    clearTimeout(userLivePersistTimer);
    persistUserLiveState();
  }
  userLiveState = null;
  userLiveBroken = false;
};

window.isUserLiveSyncActive = function () {
  return userLiveUnsubs.length > 0 && !userLiveBroken;
};

window.startUserLiveSync = function () {
  if (userLiveStarting) return userLiveStarting;
  userLiveStarting = (async () => {
    // انتظار دورة واحدة على الأقل: حتى لا يُنفَّذ finally قبل حفظ الوعد في userLiveStarting
    // (فيبقى عالقاً ولا يُعاد تشغيل الاستماع بعدها أبداً)
    await null;
    try {
      if (!dbFirestore || !DELTA_SYNC_ENABLED) return false;
      const role = window.currentUser && window.currentUser.role;
      if (role !== SAFE_ROLES.ADMIN && role !== SAFE_ROLES.TEACHER) return false;
      const stillSameRole = () =>
        window.currentUser && window.currentUser.role === role;

      window.stopUserLiveSync();
      if (cloudSyncInFlight) await cloudSyncInFlight;
      // يبدأ الاستماع فقط بعد مزامنة سليمة (كاملة أو تغييرات) حتى تكون المؤشرات صحيحة
      if (!isDeltaSyncUsable(readSyncState())) {
        await syncAndPurgeDataFromCloud();
      }
      const state = readSyncState();
      if (!stillSameRole() || !isDeltaSyncUsable(state)) return false;
      userLiveState = state;
      userLiveBroken = false;

      const cols =
        role === SAFE_ROLES.ADMIN
          ? CLOUD_SYNC_COLLECTIONS
          : USER_LIVE_TEACHER_COLLECTIONS;
      [...cols, "deletedTombstones"].forEach((col) => {
        const cursor = userLiveState.cursors[col] || newSyncCursor();
        const unsub = dbFirestore
          .collection(col)
          .where(
            SERVER_STAMP_FIELD,
            ">",
            firebase.firestore.Timestamp.fromMillis(
              Math.max(0, cursor.srv - DELTA_OVERLAP_SERVER_MS),
            ),
          )
          .onSnapshot(
            (snap) => {
              const changed = snap
                .docChanges()
                .filter((ch) => ch.type !== "removed")
                .map((ch) => ch.doc);
              handleUserLiveDocs(col, changed);
            },
            (err) => {
              console.warn(`تعذّر الاستماع لتغييرات ${col}:`, err);
              userLiveBroken = true;
            },
          );
        userLiveUnsubs.push(unsub);
      });

      userLiveRestartTimer = setTimeout(() => {
        if (stillSameRole()) window.startUserLiveSync();
      }, USER_LIVE_RESTART_MS);
      return true;
    } catch (e) {
      console.warn("تعذّر تشغيل التحديث اللحظي:", e);
      return false;
    } finally {
      userLiveStarting = null;
    }
  })();
  return userLiveStarting;
};

// ==========================================================================
// جهاز الطالب / ولي الأمر: يحمّل بيانات الطالب نفسه فقط (حضوره وتسميعه واختباراته وكشفه) مع
// الحلقات والإعدادات والإشعارات، بدل تحميل بيانات المجمع كله. أسرع بكثير وبقراءات أقل بكثير،
// ولا تظهر أصفار أثناء التحميل. سجلات الطالب تصل وتتحدّث لحظياً بالاستماع لها.
// - النسخة المحلية لا تُستبدل إلا بإجابة كاملة من الخادم نفسه (لا من ذاكرة مؤقتة)، وعند أي
//   فشل تبقى بيانات الجهاز كما هي تماماً وتُعاد المحاولة لاحقاً.
// - لا تُكتب مؤشرات "المزامنة الكاملة"، فإن دخل مدير أو معلم من نفس الجهاز لاحقاً تجري له
//   مزامنته المعتادة كاملة دون أي نقص.
// ==========================================================================
const STUDENT_OWN_COLLECTIONS = ["attendance", "tasmeea", "tests", "tasmeeaKashf"];
const STUDENT_RECENT_LOCAL_WRITE_MS = 5 * 60 * 1000;
let studentScoped = null;
let studentScopedRetryTimer = null;
window.__studentScopedMode = false;
window.studentDataStatus = "idle";

function setStudentDataStatus(status) {
  if (window.studentDataStatus === status) return;
  window.studentDataStatus = status;
  if (
    document.getElementById("view-student-home")?.classList.contains("active") &&
    typeof renderStudentData === "function"
  ) {
    renderStudentData();
  }
}

// مفتاح جلسة خاص ببرنامج الرجال. برنامج الرجال وبرنامج النساء على نفس النطاق فيتشاركان
// تخزين الجهاز، وكانا يحفظان الجلسة بنفس الاسم، فمن دخل أحدهما يدخل الآخر بنفس الصلاحية
const SESSION_USER_KEY = "HALAQA2_SESSION_USER";
const SESSION_TIME_KEY = "HALAQA2_SESSION_TIME";
const LEGACY_SESSION_USER_KEY = "HALAQAT_SESSION_USER";
const LEGACY_SESSION_TIME_KEY = "HALAQAT_SESSION_TIME";
// مفاتيح لا يكتبها إلا برنامج النساء: وجود أحدها يعني أن برنامج النساء فُتح على هذا الجهاز
const OTHER_APP_DB_KEY = "HALAQAT_MUHTADIA_WOMEN_DB_V1";
const OTHER_APP_MARKER_KEYS = [
  OTHER_APP_DB_KEY,
  "HALAQAT_MIGRATION_COMPLETED_V1",
  "HALAQA3_SESSION_USER",
];

// مدى انطباق الجلسة على بيانات برنامج: 0 لا تنطبق، 1 نفس الرقم، +1 نفس الاسم، +1 نفس الرقم السري
function scoreSessionAgainstStore(user, store) {
  if (!user || !store) return 0;
  const ids = [user.id, user.userId, user.teacherId]
    .filter(Boolean)
    .map(String);
  if (!ids.length) return 0;
  let best = 0;
  ["users", "teachers", "students"].forEach((col) => {
    (Array.isArray(store[col]) ? store[col] : []).forEach((r) => {
      if (!r || !r.id || !ids.includes(String(r.id))) return;
      let s = 1;
      if (user.name && r.name && String(user.name).trim() === String(r.name).trim())
        s++;
      if (user.pass && r.pass && String(user.pass) === String(r.pass)) s++;
      if (s > best) best = s;
    });
  });
  return best;
}

// نقل الجلسة القديمة (الاسم المشترك) إلى اسم برنامج الرجال مرة واحدة، بشرط أن تكون فعلاً
// جلسة هذا البرنامج، فلا يخرج أحد من حسابه ولا يدخل حساب من برنامج النساء إلى هنا
function migrateLegacySession() {
  try {
    if (localStorage.getItem(SESSION_USER_KEY)) return;
    const raw = localStorage.getItem(LEGACY_SESSION_USER_KEY);
    if (!raw) return;
    const user = JSON.parse(raw);
    if (!user || typeof user !== "object") return;
    const otherAppUsedHere = OTHER_APP_MARKER_KEYS.some(
      (k) => localStorage.getItem(k) !== null,
    );
    let adopt = !otherAppUsedHere; // البرنامج الآخر لم يُفتح هنا: الجلسة لنا حتماً
    if (!adopt) {
      let ownStore = null;
      let otherStore = null;
      try {
        ownStore = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      } catch (e) {}
      try {
        otherStore = JSON.parse(localStorage.getItem(OTHER_APP_DB_KEY) || "null");
      } catch (e) {}
      const mine = scoreSessionAgainstStore(user, ownStore || window.appStore);
      const theirs = scoreSessionAgainstStore(user, otherStore);
      adopt = mine > 0 && mine > theirs;
    }
    if (!adopt) return; // جلسة برنامج النساء: تبقى له، ولا تُستعمل هنا
    localStorage.setItem(SESSION_USER_KEY, raw);
    const t = localStorage.getItem(LEGACY_SESSION_TIME_KEY);
    if (t) localStorage.setItem(SESSION_TIME_KEY, t);
    localStorage.removeItem(LEGACY_SESSION_USER_KEY);
    localStorage.removeItem(LEGACY_SESSION_TIME_KEY);
  } catch (e) {}
}

// الجلسة المحفوظة (لا تنتهي بمرور الوقت؛ تنتهي فقط بتسجيل الخروج)
function readSavedSessionUser() {
  migrateLegacySession();
  try {
    const user = JSON.parse(
      localStorage.getItem(SESSION_USER_KEY) || "null",
    );
    if (!user) return null;
    return user;
  } catch (e) {
    return null;
  }
}

function studentHasLocalRecords(sid) {
  return STUDENT_OWN_COLLECTIONS.some((col) =>
    (window.appStore[col] || []).some((it) => it && it.studentId === sid),
  );
}

// سجلات هذا الطالب في مجموعة: تصبح مطابقة لإجابة الخادم الكاملة (فيُزال ما حُذف في الخادم)،
// مع إبقاء أي سجل حُفظ محلياً للتو وقد يكون ما زال في طريقه للخادم. سجلات بقية الطلاب لا تُمس
function replaceStudentSubset(col, sid, serverItems) {
  const local = Array.isArray(window.appStore[col]) ? window.appStore[col] : [];
  const serverIds = new Set(serverItems.map((it) => String(it.id)));
  const now = Date.now();
  window.appStore[col] = local.filter((it) => {
    if (!it || it.studentId !== sid) return true;
    if (serverIds.has(String(it.id))) return true;
    return (
      typeof it.updatedAt === "number" &&
      now - it.updatedAt < STUDENT_RECENT_LOCAL_WRITE_MS
    );
  });
  mergeCloudItemsIntoLocal(col, serverItems, null);
}

// الإشعارات: نفس المبدأ لكامل المجموعة (الاستهداف يتم في الجهاز حسب الحلقة والطالب)
// inScope: أي سجلات محلية تخص هذا التحميل (غيرها يبقى كما هو، مثل رسائل المعلمين للإدارة على
// جهاز يستعمله مدير أيضاً)
function replaceWholeCollection(col, serverItems, inScope) {
  const local = Array.isArray(window.appStore[col]) ? window.appStore[col] : [];
  const serverIds = new Set(serverItems.map((it) => String(it.id)));
  const now = Date.now();
  window.appStore[col] = local.filter(
    (it) =>
      it &&
      ((inScope && !inScope(it)) ||
        serverIds.has(String(it.id)) ||
        (typeof it.updatedAt === "number" &&
          now - it.updatedAt < STUDENT_RECENT_LOCAL_WRITE_MS)),
  );
  mergeCloudItemsIntoLocal(col, serverItems, null);
}

let studentScopedRenderTimer = null;
function scheduleStudentPersistAndRender() {
  clearTimeout(studentScopedRenderTimer);
  studentScopedRenderTimer = setTimeout(() => {
    saveLocalStore();
    if (
      document.getElementById("view-student-home")?.classList.contains("active") &&
      typeof renderStudentData === "function"
    ) {
      renderStudentData();
    }
    if (typeof enforceBlockedAccountLogout === "function")
      enforceBlockedAccountLogout();
  }, 300);
}

function scheduleStudentScopedRetry() {
  clearTimeout(studentScopedRetryTimer);
  studentScopedRetryTimer = setTimeout(() => {
    const u = window.currentUser;
    if (u && u.role === SAFE_ROLES.STUDENT && !document.hidden) {
      window.startStudentScopedSync(u);
    }
  }, 60 * 1000);
}

window.stopStudentScopedSync = function () {
  if (studentScoped) {
    studentScoped.unsubs.forEach((unsub) => {
      try {
        unsub();
      } catch (e) {}
    });
  }
  studentScoped = null;
  clearTimeout(studentScopedRetryTimer);
  clearTimeout(studentScopedRenderTimer);
};

window.startStudentScopedSync = async function (user) {
  if (!dbFirestore || !user || user.role !== SAFE_ROLES.STUDENT) return false;
  window.stopStudentScopedSync();
  window.__studentScopedMode = true;
  const sid = String(user.id);
  const st = (studentScoped = { sid, unsubs: [], loaded: new Set(), broken: false });
  const isCurrent = () => studentScoped === st;
  const hadLocal = studentHasLocalRecords(sid);
  setStudentDataStatus(hadLocal ? "ready" : "loading");

  const onFailure = (e) => {
    console.warn("تعذّر تحميل بيانات الطالب الآن (تبقى بيانات الجهاز كما هي):", e);
    if (!isCurrent()) return;
    st.broken = true;
    setStudentDataStatus(studentHasLocalRecords(sid) ? "stale" : "error");
    scheduleStudentScopedRetry();
  };

  try {
    const [stuDoc, userDoc, circlesSnap, settingsSnap, orderSnap] =
      await Promise.all([
        dbFirestore.collection("students").doc(sid).get(),
        dbFirestore.collection("users").doc(sid).get(),
        dbFirestore.collection("circles").get(),
        dbFirestore.collection("settings").get(),
        dbFirestore.collection("screenOrder").get(),
      ]);
    if (!isCurrent()) return false;
    // الإشعارات: العامة وإشعارات هذا الطالب وحلقاته فقط (لا تُحمَّل رسائل غيره ولا رسائل المعلمين
    // للإدارة إلى جوال ولي الأمر)
    const stuData = stuDoc.exists ? stuDoc.data() || {} : {};
    const myIds = Array.from(
      new Set(
        [sid, stuData.nationalId, stuData.phone, stuData.parentPhone]
          .map((v) => String(v || "").trim())
          .filter(Boolean),
      ),
    ).slice(0, 10);
    const myCircles = Array.from(
      new Set(
        [stuData.circleId]
          .concat(Array.isArray(stuData.extraCircleIds) ? stuData.extraCircleIds : [])
          .map((v) => String(v || "").trim())
          .filter(Boolean),
      ),
    ).slice(0, 10);
    const notifCol = dbFirestore.collection("notifications");
    const notifQueries = [
      notifCol.where("recipient", "in", ["all", "students"]).get(),
      notifCol.where("targetId", "in", myIds).get(),
    ];
    if (stuData.name)
      notifQueries.push(notifCol.where("targetName", "==", String(stuData.name)).get());
    if (myCircles.length)
      notifQueries.push(notifCol.where("circleId", "in", myCircles).get());
    const notifSnaps = await Promise.all(notifQueries);
    if (!isCurrent()) return false;
    const notifMap = new Map();
    notifSnaps.forEach((snap) =>
      snap.docs.forEach((d) => notifMap.set(d.id, d)),
    );
    const notifSnap = { docs: Array.from(notifMap.values()) };
    // سجل الطالب وحسابه: نسخة الخادم هي المرجع (الطالب لا يعدّلهما إلا بوقت الدخول وصورته)
    const takeServerDoc = (col, doc) => {
      if (!doc.exists) return;
      const item = cloudDocToLocalItem(doc);
      if (!Array.isArray(window.appStore[col])) window.appStore[col] = [];
      const idx = window.appStore[col].findIndex(
        (it) => it && String(it.id) === String(item.id),
      );
      if (idx > -1)
        window.appStore[col][idx] = { ...window.appStore[col][idx], ...item };
      else window.appStore[col].push(item);
    };
    takeServerDoc("students", stuDoc);
    takeServerDoc("users", userDoc);
    if (typeof window.onStudentAccountLoaded === "function") {
      try {
        window.onStudentAccountLoaded();
      } catch (e) {
        console.warn(e);
      }
    }
    mergeCloudItemsIntoLocal(
      "circles",
      circlesSnap.docs.map(cloudDocToLocalItem),
      null,
    );
    if (!settingsSnap.empty) {
      applySpecialCloudCollection(
        "settings",
        settingsSnap.docs.map(cloudDocToLocalItem),
      );
      if (typeof applyAppIdentity === "function") applyAppIdentity();
    }
    if (!orderSnap.empty) {
      applySpecialCloudCollection(
        "screenOrder",
        orderSnap.docs.map(cloudDocToLocalItem),
      );
    }
    replaceWholeCollection(
      "notifications",
      notifSnap.docs.map(cloudDocToLocalItem),
      (n) => {
        const rec = String(n.recipient || "").trim();
        return (
          rec === "all" ||
          rec === "students" ||
          rec === "specific_student" ||
          Boolean(n.circleId)
        );
      },
    );
    scheduleStudentPersistAndRender();
  } catch (e) {
    onFailure(e);
    return false;
  }

  // سجلات الطالب نفسه: أول إجابة = تحميلها كاملة، وبعدها يصل أي تعديل من المعلم أو المدير لحظياً
  STUDENT_OWN_COLLECTIONS.forEach((col) => {
    const unsub = dbFirestore
      .collection(col)
      .where("studentId", "==", sid)
      .onSnapshot(
        (snap) => {
          if (!isCurrent()) return;
          // نسخة من ذاكرة مؤقتة (لا اتصال بالخادم) قد تكون ناقصة: لا تُستبدل بها بيانات الجهاز
          if (snap.metadata && snap.metadata.fromCache) return;
          replaceStudentSubset(col, sid, snap.docs.map(cloudDocToLocalItem));
          st.loaded.add(col);
          if (st.loaded.size === STUDENT_OWN_COLLECTIONS.length && !st.broken) {
            setStudentDataStatus("ready");
          }
          scheduleStudentPersistAndRender();
        },
        (err) => onFailure(err),
      );
    st.unsubs.push(unsub);
  });
  return true;
};

window.isStudentScopedSyncBroken = function () {
  return !studentScoped || studentScoped.broken;
};

// بعد الدخول: الطالب يحمّل بياناته فقط، والمدير والمعلم يبدأ عندهما التحديث اللحظي
window.startLiveUpdatesForUser = function (user) {
  if (!user) return;
  if (user.role === SAFE_ROLES.STUDENT) {
    window.startStudentScopedSync(user);
  } else if (user.role === SAFE_ROLES.ADMIN || user.role === SAFE_ROLES.TEACHER) {
    window.__studentScopedMode = false;
    window.startUserLiveSync();
  }
};

window.stopLiveUpdatesForUser = function () {
  window.stopUserLiveSync();
  window.stopStudentScopedSync();
  window.__studentScopedMode = false;
  window.studentDataStatus = "idle";
};

// الرجوع للبرنامج من الخلفية: إن انقطع الاستماع لأي سبب يُعاد تشغيله
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  const u = window.currentUser;
  if (!u) return;
  if (u.role === SAFE_ROLES.STUDENT) {
    if (window.isStudentScopedSyncBroken()) window.startStudentScopedSync(u);
  } else if (u.role === SAFE_ROLES.ADMIN || u.role === SAFE_ROLES.TEACHER) {
    if (!window.isUserLiveSyncActive()) window.startUserLiveSync();
  }
});

// تسجيل دخول طالب أو ولي أمر من جهاز لم تكتمل فيه بيانات الطلاب بعد (أول مرة على الجهاز):
// يُبحث عن الطالب في الخادم مباشرة برقم الهوية أو الجوال أو جوال ولي الأمر أو الاسم، ثم تُعاد
// محاولة الدخول نفسها مرة واحدة. لا يُكتب أي شيء في الخادم
const studentLoginLookupDone = new Set();
window.tryCloudStudentLookupThenRetry = function (identifier, retry) {
  const key = String(identifier || "").trim();
  if (!key || !dbFirestore || studentLoginLookupDone.has(key)) return false;
  studentLoginLookupDone.add(key);
  (async () => {
    try {
      const fields = ["nationalId", "phone", "parentPhone", "name"];
      const snaps = await Promise.all(
        fields.map((f) =>
          dbFirestore.collection("students").where(f, "==", key).get(),
        ),
      );
      const found = new Map();
      snaps.forEach((s) => s.docs.forEach((d) => found.set(d.id, d)));
      if (found.size > 0) {
        mergeCloudItemsIntoLocal(
          "students",
          Array.from(found.values()).map(cloudDocToLocalItem),
          null,
        );
        const userDocs = await Promise.all(
          Array.from(found.keys()).map((id) =>
            dbFirestore.collection("users").doc(id).get(),
          ),
        );
        const unameSnaps = await Promise.all(
          Array.from(found.values())
            .map((d) => String((d.data() || {}).nationalId || "").trim())
            .filter(Boolean)
            .map((nat) =>
              dbFirestore.collection("users").where("username", "==", nat).get(),
            ),
        );
        const users = userDocs.filter((d) => d.exists).map(cloudDocToLocalItem);
        unameSnaps.forEach((s) =>
          s.docs.forEach((d) => users.push(cloudDocToLocalItem(d))),
        );
        if (users.length) mergeCloudItemsIntoLocal("users", users, null);
      }
    } catch (e) {
      console.warn("تعذّر البحث عن الطالب في الخادم:", e);
      // مشكلة اتصال وليست "غير مسجل": رسالة واضحة، ويُسمح بإعادة المحاولة
      studentLoginLookupDone.delete(key);
      alert(
        "📶 تعذّر الاتصال بالخادم الآن. تأكد من اتصال الإنترنت ثم أعد محاولة الدخول.",
      );
      return;
    }
    retry();
  })();
  return true;
};

// ==========================================================================
// كلمة مرور الطالب. الحساب المعتمد هو سجل users الذي معرّفه = معرّف الطالب، ولا يُعتمد غيره إلا
// إن لم يوجد: السجلات القديمة المرتبطة برقم الهوية (اسم المستخدم = رقم الهوية)، ثم بالجوال إن لم
// يوجد شيء (الإخوة يشتركون أحياناً في جوال ولي الأمر فكان الطالب يُطابَق بحساب أخيه).
// سبب أن كلمة المرور كانت "لا تتغير": الدخول كان يقارن بأول سجل يطابق (قد يكون سجلاً قديماً
// برقم 1111)، وبنسخة الجهاز وإن كانت قديمة، والحفظ كان يُعلن النجاح قبل تأكيد الخادم.
// ==========================================================================
const STUDENT_DEFAULT_PASS = "1111";
const WEAK_STUDENT_PASSWORDS = ["1111", "1234"];
window.STUDENT_DEFAULT_PASS = STUDENT_DEFAULT_PASS;
window.WEAK_STUDENT_PASSWORDS = WEAK_STUDENT_PASSWORDS;

function isStudentAccountRole(u) {
  return !u.role || u.role === SAFE_ROLES.STUDENT || u.role === "student";
}

window.getStudentAccountRecs = function (stu) {
  if (!stu || !stu.id) return [];
  const users = (window.appStore && window.appStore.users) || [];
  const sid = String(stu.id);
  const nat = String(stu.nationalId || "").trim();
  const canon = users.find((u) => u && !u._localSeed && String(u.id) === sid);
  let others = nat
    ? users.filter(
        (u) =>
          u &&
          u !== canon &&
          !u._localSeed &&
          String(u.id) !== sid &&
          isStudentAccountRole(u) &&
          String(u.username || "").trim() === nat,
      )
    : [];
  if (!canon && !others.length) {
    const ph = String(stu.phone || "").trim();
    if (ph)
      others = users.filter(
        (u) =>
          u &&
          !u._localSeed &&
          isStudentAccountRole(u) &&
          String(u.username || "").trim() === ph,
      );
  }
  return canon ? [canon].concat(others) : others;
};

function canonicalStudentAccount(stu, recs) {
  return recs.find((r) => String(r.id) === String(stu.id)) || null;
}

window.studentPasswordMatches = function (stu, passVal) {
  const p = String(passVal || "");
  const recs = window.getStudentAccountRecs(stu);
  if (!recs.length) return p === STUDENT_DEFAULT_PASS;
  const canon = canonicalStudentAccount(stu, recs);
  if (canon) return String(canon.pass || STUDENT_DEFAULT_PASS) === p;
  return recs.some((r) => String(r.pass || STUDENT_DEFAULT_PASS) === p);
};

// true = كلمة مروره الافتراضية/الضعيفة فيجب تغييرها، false = غيّرها، null = لا يُعرف بعد (لا سجل في الجهاز)
window.studentNeedsPasswordChange = function (stu) {
  const recs = window.getStudentAccountRecs(stu);
  if (!recs.length) return null;
  const rec = canonicalStudentAccount(stu, recs) || recs[0];
  return WEAK_STUDENT_PASSWORDS.includes(
    String(rec.pass || STUDENT_DEFAULT_PASS),
  );
};

// قبل التحقق من كلمة مرور الطالب: يُقرأ حسابه من الخادم نفسه (قراءة واحدة غالباً) فلا تُقارن
// بنسخة جهاز قديمة. بلا اتصال: تبقى نسخة الجهاز كما هي. لا يُكتب أي شيء في الخادم
window.refreshStudentAccountFromServer = async function (stu) {
  if (!dbFirestore || !stu || !stu.id) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const sid = String(stu.id);
  const nat = String(stu.nationalId || "").trim();
  let timer = null;
  const withTimeout = (p) =>
    Promise.race([
      p,
      new Promise((_, rej) => {
        timer = setTimeout(() => rej(new Error("timeout")), 7000);
      }),
    ]).finally(() => clearTimeout(timer));
  try {
    const col = dbFirestore.collection("users");
    const items = [];
    const doc = await withTimeout(col.doc(sid).get({ source: "server" }));
    if (doc.exists) {
      items.push(cloudDocToLocalItem(doc));
    } else if (nat) {
      const snap = await withTimeout(
        col.where("username", "==", nat).get({ source: "server" }),
      );
      snap.docs.forEach((d) => items.push(cloudDocToLocalItem(d)));
    }
    if (!Array.isArray(window.appStore.users)) window.appStore.users = [];
    items.forEach((item) => {
      if (!item || !item.id || window.isDocTombstoned("users", item.id)) return;
      const idx = window.appStore.users.findIndex(
        (u) => u && String(u.id) === String(item.id),
      );
      if (idx > -1) {
        const cur = window.appStore.users[idx];
        const merged = cur && cur._localSeed ? { ...item } : { ...cur, ...item };
        delete merged._localSeed;
        window.appStore.users[idx] = merged;
      } else {
        window.appStore.users.push(item);
      }
    });
    if (items.length) saveLocalStore();
    return true;
  } catch (e) {
    console.warn("تعذّر قراءة حساب الطالب من الخادم (تُستعمل نسخة الجهاز):", e);
    return false;
  }
};

// حفظ كلمة مرور الطالب الجديدة: لا يُعلن النجاح إلا بعد تأكيد الخادم. تُكتب في حسابه المعتمد
// (ويُنشأ إن لم يوجد) وفي سجلاته القديمة المعروفة في الجهاز حتى تتطابق كلها
window.saveStudentNewPassword = async function (user, newPass) {
  const pass = String(newPass || "").trim();
  if (!user || !user.id || !pass) return { ok: false, reason: "invalid" };
  if (!isFirebaseOnline || !dbFirestore) return { ok: false, reason: "offline" };
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return { ok: false, reason: "offline" };
  const sid = String(user.id);
  const stu =
    (window.appStore.students || []).find((s) => s && String(s.id) === sid) ||
    {};
  const ref = { ...stu, id: sid };
  const recs = window.getStudentAccountRecs(ref);
  const canon = canonicalStudentAccount(ref, recs);
  const now = Date.now();
  const writes = [];
  if (canon) {
    writes.push(
      saveToCloud("users", sid, { id: sid, pass, passChangedAt: now }),
    );
  } else {
    writes.push(
      saveToCloud("users", sid, {
        id: sid,
        name: stu.name || user.name || "",
        phone: stu.phone || stu.parentPhone || user.phone || "",
        role: "student",
        username: stu.nationalId || stu.phone || sid,
        pass,
        passChangedAt: now,
        status: "active",
        createdAt: now,
      }),
    );
  }
  recs
    .filter((r) => r !== canon)
    .forEach((r) =>
      writes.push(
        saveToCloud("users", String(r.id), {
          id: String(r.id),
          pass,
          passChangedAt: now,
        }),
      ),
    );
  let timer = null;
  const res = await Promise.race([
    Promise.all(writes),
    new Promise((r) => {
      timer = setTimeout(() => r("timeout"), 15000);
    }),
  ]);
  clearTimeout(timer);
  if (res === "timeout") return { ok: false, reason: "timeout" };
  if (!Array.isArray(res) || !res.every((x) => x === true))
    return { ok: false, reason: "failed" };
  return { ok: true };
};

// هل هذا المستند مسجّل "محذوفاً" نهائياً على هذا الجهاز؟ (شاهد حذف دائم يمنع ظهوره من جديد)
window.isDocTombstoned = function (col, id) {
  const has = (state) =>
    !!(
      state &&
      state.tombs &&
      Array.isArray(state.tombs[col]) &&
      state.tombs[col].map(String).includes(String(id))
    );
  return has(readSyncState()) || has(userLiveState);
};

// هل بيانات هذا الجهاز موثوقة (مزامنة كاملة سليمة سابقة)؟
window.isFullDataTrusted = function () {
  return isDeltaSyncUsable(readSyncState());
};

// التحقق من حساب المدير أو الشاشة من الخادم نفسه: يُستخدم على جهاز بياناته غير موثوقة (جديد،
// أو جوال ولي أمر، أو امتلأت ذاكرته) أو حين لا يوجد في الجهاز إلا الحساب الافتراضي. لا يُقبل
// الرقم الافتراضي 1234 إلا إذا لم يكن في القاعدة أي حساب من هذا النوع أصلاً (تشغيل أول)
window.verifyPrivilegedLogin = async function (kind, userVal, passVal) {
  if (!dbFirestore) return { ok: false, reason: "offline" };
  const role = kind === "admin" ? SAFE_ROLES.ADMIN : SAFE_ROLES.SCREEN;
  try {
    let docs = [];
    if (kind === "admin") {
      const [byRole, byName] = await Promise.all([
        dbFirestore.collection("users").where("role", "==", SAFE_ROLES.ADMIN).get(),
        dbFirestore
          .collection("users")
          .where("username", "in", ["123456", "admin"])
          .get(),
      ]);
      const m = new Map();
      [...byRole.docs, ...byName.docs].forEach((d) => m.set(d.id, d));
      docs = Array.from(m.values());
    } else {
      const snap = await dbFirestore
        .collection("users")
        .where("username", "==", "121212")
        .get();
      docs = snap.docs;
    }
    const roleLessNames = kind === "admin" ? ["123456", "admin"] : ["121212"];
    const candidates = docs
      .map(cloudDocToLocalItem)
      .filter(
        (u) =>
          u &&
          (u.role === role ||
            (!u.role && roleLessNames.includes(String(u.username)))),
      )
      .map((u) => (u.role ? u : { ...u, role }))
      .sort(
        (a, b) =>
          (String(b.username) === userVal) - (String(a.username) === userVal),
      );

    if (candidates.length === 0) {
      // لا يوجد في القاعدة حساب من هذا النوع أصلاً: يبقى الحساب الافتراضي كما كان سابقاً
      const seed = (window.appStore.users || []).find(
        (u) => u && u._localSeed && u.role === role,
      );
      if (seed && passVal === String(seed.pass || "1234"))
        return { ok: true, user: seed };
      return { ok: false, reason: "wrong" };
    }

    const match = candidates.find((u) => String(u.pass || "1234") === passVal);
    // نسخة الخادم هي المرجع: تُحدَّث في الجهاز، ويُزال الحساب الافتراضي من النوع نفسه
    if (!Array.isArray(window.appStore.users)) window.appStore.users = [];
    candidates.forEach((item) => {
      const idx = window.appStore.users.findIndex(
        (u) => u && String(u.id) === String(item.id),
      );
      if (idx > -1) {
        const merged = { ...window.appStore.users[idx], ...item };
        delete merged._localSeed;
        window.appStore.users[idx] = merged;
      } else {
        window.appStore.users.push(item);
      }
    });
    window.appStore.users = window.appStore.users.filter(
      (u) => !(u && u._localSeed && u.role === role),
    );
    saveLocalStore();
    if (!match) return { ok: false, reason: "wrong" };
    return {
      ok: true,
      user:
        window.appStore.users.find((u) => String(u.id) === String(match.id)) ||
        match,
    };
  } catch (e) {
    console.warn("تعذّر التحقق من الحساب في الخادم:", e);
    return { ok: false, reason: "offline" };
  }
};

// دخول مدير أو معلم من جهاز لم تكتمل فيه البيانات بعد (مثلاً جوال ولي أمر، أو التحميل الأول ما
// زال جارياً): تُنتظر/تُجرى المزامنة المعتادة ثم تُعاد محاولة الدخول مرة واحدة
let fullDataLoginRetryDone = false;
window.ensureFullDataThenRetry = function (retry) {
  if (!dbFirestore || fullDataLoginRetryDone) return false;
  if (!cloudSyncInFlight && isDeltaSyncUsable(readSyncState())) return false;
  fullDataLoginRetryDone = true;
  (async () => {
    try {
      window.__studentScopedMode = false;
      if (cloudSyncInFlight) await cloudSyncInFlight;
      if (!isDeltaSyncUsable(readSyncState())) {
        await syncAndPurgeDataFromCloud({ forceFull: true });
      }
    } catch (e) {
      console.warn("تعذّر تحميل البيانات قبل الدخول:", e);
    }
    retry();
    fullDataLoginRetryDone = false;
  })();
  return true;
};

// دالة الحفظ السحابي المحمية من الأخطاء وحفظ النسخة المحلية فوراً
async function saveToCloud(
  collectionName,
  docId,
  data,
  isDelete = false,
  options = {},
) {
  if (!collectionName || !docId) return;
  const validDocId = String(docId);

  // ختم كل تعديل بوقت حفظه فعلياً - يُستخدم لاحقاً في دمج المزامنة السحابية لتفضيل
  // أحدث نسخة (محلية كانت أو سحابية) بدل تفضيل السحابية دائماً بصورة قد "تُرجع" تعديلاً
  // محلياً حديثاً جداً لحالته القديمة إن قرأت المزامنة الدورية نسخة سحابية لم تتحدّث بعد
  if (!isDelete && data && typeof data === "object" && !options.keepLocalStamp) {
    data.updatedAt = Date.now();
  }

  // تحديث المخزن المحلي فوراً
  // ملاحظة: "screenOrder" ليست مصفوفة سجلات {id,...} كباقي المجموعات، بل مصفوفة
  // معرّفات نصية بسيطة (ويُدار محتواها يدوياً بدوال ترتيب الشاشة) لذا تُستثنى هنا
  // لمنع تلف بنيتها أو حدوث دائرية عند تمرير المصفوفة نفسها ضمن بيانات الحفظ
  if (
    collectionName !== "screenOrder" &&
    Array.isArray(window.appStore[collectionName])
  ) {
    if (isDelete) {
      window.appStore[collectionName] = window.appStore[collectionName].filter(
        (item) => String(item.id) !== validDocId,
      );
    } else if (data) {
      const idx = window.appStore[collectionName].findIndex(
        (item) => String(item.id) === validDocId,
      );
      if (idx > -1) {
        // keepLocalStamp: كتابة جزئية (مثل وقت آخر دخول) لا تجعل نسخة الجهاز تبدو "أحدث" من
        // نسخة الخادم، حتى تصل تعديلات المدير الأحدث على السجل نفسه ولا تُرفض
        const patch = options.keepLocalStamp
          ? { ...data, updatedAt: window.appStore[collectionName][idx].updatedAt }
          : data;
        window.appStore[collectionName][idx] = {
          ...window.appStore[collectionName][idx],
          ...patch,
        };
      } else {
        window.appStore[collectionName].push(data);
      }
    }
  }

  saveLocalStore();

  if (isFirebaseOnline && dbFirestore) {
    // قائمة الانتظار: يُسجَّل الحفظ أولاً على الجهاز، ولا يُحذف منها إلا بعد تأكيد الخادم. إن
    // أُغلق البرنامج أو انقطع الاتصال قبل التأكيد يُعاد إرساله تلقائياً لاحقاً (flushPendingWrites)
    const token = newWriteToken();
    const pending = queuePendingWrite(
      collectionName,
      validDocId,
      isDelete ? null : data,
      isDelete,
      token,
    );
    inFlightWriteKeys.set(
      pending.key,
      (inFlightWriteKeys.get(pending.key) || 0) + 1,
    );
    try {
      await performCloudWrite(collectionName, validDocId, data, isDelete, token);
      clearPendingWrite(pending);
    } catch (e) {
      console.error(`خطأ أثناء الحفظ في Firestore [${collectionName}]:`, e);
      if (isPermanentWriteError(e)) {
        // خطأ لن يزول بإعادة المحاولة (صلاحيات أو بيانات غير صالحة): لا يبقى في قائمة الانتظار
        clearPendingWrite(pending);
        alert(
          `⚠️ تعذّر حفظ هذا التعديل على الخادم السحابي، وقد يعود لحالته السابقة لاحقاً!\n\nالسبب التقني: ${e?.message || e}\n\nإن تكرر ظهور هذه الرسالة أبلغ مطوّر النظام بنصها بالضبط.`,
        );
      }
      // غير ذلك (انقطاع أو بطء أو حصة): يبقى في قائمة الانتظار ويُعاد إرساله تلقائياً
      return false;
    } finally {
      const left = (inFlightWriteKeys.get(pending.key) || 1) - 1;
      if (left > 0) inFlightWriteKeys.set(pending.key, left);
      else inFlightWriteKeys.delete(pending.key);
    }
  }
  return true;
}

// ==========================================================================
// قائمة انتظار الحفظ: كل حفظ يُسجَّل على الجهاز حتى يؤكده الخادم، فلا يضيع تحضير أو تسميع إذا
// أُغلق البرنامج والشبكة ضعيفة. قبل إعادة الإرسال يُقرأ مستند الخادم: إن كان قد عدّله غير هذا
// الجهاز بعد تسجيل الحفظ في القائمة فلا يُرسل الحفظ القديم (حتى لا يُكتب فوق ما هو أحدث منه).
// وكل حفظ يحمل علامة سرية (_wt) يُعرف بها أن آخر كتابة في الخادم هي من هذا الجهاز نفسه.
// ==========================================================================
const WRITE_TOKEN_FIELD = "_wt";
// مستندات يجري حفظها الآن في هذه الجلسة: لا تُعيد قائمة الانتظار إرسالها (المكتبة نفسها تتولاها)
const inFlightWriteKeys = new Map();
const PENDING_WRITES_KEY = "HALAQAT_PENDING_WRITES_V1";
const PENDING_MIN_AGE_MS = 15 * 1000;
let pendingFlushInFlight = null;

function newWriteToken() {
  return (
    Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10)
  );
}

function readPendingWrites() {
  try {
    return JSON.parse(localStorage.getItem(PENDING_WRITES_KEY) || "{}") || {};
  } catch (e) {
    return {};
  }
}

function writePendingWrites(map) {
  try {
    if (Object.keys(map).length)
      localStorage.setItem(PENDING_WRITES_KEY, JSON.stringify(map));
    else localStorage.removeItem(PENDING_WRITES_KEY);
  } catch (e) {}
  updatePendingWritesIndicator();
}

window.countPendingWrites = function () {
  const keys = new Set(Object.keys(readPendingWrites()));
  inFlightWriteKeys.forEach((_, k) => keys.add(k));
  return keys.size;
};

// تسجيل حفظ في القائمة (كتابات متتالية لنفس المستند تُدمج في سجل واحد)
function queuePendingWrite(col, id, data, isDelete, token) {
  const map = readPendingWrites();
  const key = `${col}/${id}`;
  const prev = map[key];
  const now = Date.now();
  let merged = null;
  if (!isDelete) {
    let clean = {};
    try {
      clean = JSON.parse(JSON.stringify(data || {}));
    } catch (e) {}
    merged =
      prev && !prev.isDelete && prev.data ? { ...prev.data, ...clean } : clean;
  }
  const entry = {
    col,
    id: String(id),
    isDelete: !!isDelete,
    data: merged,
    firstQueuedAt: prev ? prev.firstQueuedAt : now,
    tokens: [...((prev && prev.tokens) || []), token].slice(-20),
    seq: ((prev && prev.seq) || 0) + 1,
  };
  map[key] = entry;
  writePendingWrites(map);
  return { key, seq: entry.seq };
}

function clearPendingWrite(pending) {
  if (!pending) return;
  const map = readPendingWrites();
  const entry = map[pending.key];
  // لا يُحذف إن أُضيف للمستند نفسه حفظ أحدث ما زال ينتظر
  if (entry && entry.seq === pending.seq) {
    delete map[pending.key];
    writePendingWrites(map);
  }
}

function isPermanentWriteError(e) {
  const code = e && e.code;
  return [
    "permission-denied",
    "invalid-argument",
    "failed-precondition",
    "out-of-range",
    "unauthenticated",
  ].includes(code);
}

// "شاهد حذف" دائم يمنع عودة السجل المحذوف من أي جهاز ما زال يحمل نسخة قديمة منه
// (راجع syncAndPurgeDataFromCloud)
function writeTombstone(col, id) {
  return dbFirestore
    .collection("deletedTombstones")
    .doc(`${col}__${id}`)
    .set({
      collection: col,
      docId: id,
      deletedAt: Date.now(),
      ...(firebase.firestore.FieldValue
        ? {
            [SERVER_STAMP_FIELD]: firebase.firestore.FieldValue.serverTimestamp(),
          }
        : {}),
    });
}

async function performCloudWrite(col, id, data, isDelete, token) {
  if (isDelete) {
    // الشاهد أولاً ثم الحذف: إن انقطع الاتصال بين الخطوتين لا يعود السجل المحذوف
    if (col !== "deletedTombstones") await writeTombstone(col, id);
    await dbFirestore.collection(col).doc(id).delete();
  } else if (data) {
    // تنظيف البيانات من أي حقول غير معرّفة (undefined) لمنع خطأ Firestore الشائع
    const cleanData = JSON.parse(JSON.stringify(data));
    // ختم وقت من ساعة الخادم: تعتمد عليه "مزامنة التغييرات فقط" في كل الأجهزة
    if (firebase.firestore.FieldValue) {
      cleanData[SERVER_STAMP_FIELD] =
        firebase.firestore.FieldValue.serverTimestamp();
    }
    if (token) cleanData[WRITE_TOKEN_FIELD] = token;
    await dbFirestore.collection(col).doc(id).set(cleanData, { merge: true });
  }
}

// إعادة إرسال ما في القائمة (عند فتح البرنامج، وعند عودة الاتصال، وكل دقيقة ما دامت غير فارغة)
window.flushPendingWrites = function () {
  if (pendingFlushInFlight) return pendingFlushInFlight;
  pendingFlushInFlight = (async () => {
    await null;
    try {
      if (!isFirebaseOnline || !dbFirestore) return;
      const map = readPendingWrites();
      const now = Date.now();
      let droppedCount = 0;
      for (const key of Object.keys(map)) {
        const entry = map[key];
        if (!entry || now - (entry.firstQueuedAt || 0) < PENDING_MIN_AGE_MS)
          continue;
        if (inFlightWriteKeys.has(key)) continue;
        const pending = { key, seq: entry.seq };
        try {
          const ref = dbFirestore.collection(entry.col).doc(entry.id);
          const snap = await ref.get();
          if (snap.exists) {
            const d = snap.data() || {};
            // عُدّل في الخادم بعد هذا الحفظ (وقت آخر دخول لا يغيّر وقت التعديل فلا يُعدّ تعارضاً):
            // لا يُكتب الحفظ القديم فوق ما هو أحدث منه
            const serverUpd = typeof d.updatedAt === "number" ? d.updatedAt : 0;
            const ourUpd =
              entry.data && typeof entry.data.updatedAt === "number"
                ? entry.data.updatedAt
                : 0;
            if (serverUpd && ourUpd && serverUpd > ourUpd) {
              console.warn("تُرك حفظ قديم لأن في الخادم نسخة أحدث:", key);
              droppedCount++;
              clearPendingWrite(pending);
              continue;
            }
          } else if (entry.isDelete) {
            // حُذف المستند: يُتأكد من وجود "شاهد الحذف" (لو انقطع الاتصال بين الخطوتين)
            if (entry.col !== "deletedTombstones") {
              const tomb = await dbFirestore
                .collection("deletedTombstones")
                .doc(`${entry.col}__${entry.id}`)
                .get();
              if (!tomb.exists) await writeTombstone(entry.col, entry.id);
            }
            clearPendingWrite(pending);
            continue;
          } else {
            // مستند غير موجود: لا يُعاد إنشاؤه إن كان قد حُذف نهائياً
            const tomb = await dbFirestore
              .collection("deletedTombstones")
              .doc(`${entry.col}__${entry.id}`)
              .get();
            if (tomb.exists) {
              clearPendingWrite(pending);
              continue;
            }
          }
          // مباشرة قبل الإرسال: إن حُفظ للمستند نفسه شيء جديد أثناء الانتظار (أو يجري حفظه الآن)
          // يُترك، لأن الحفظ الأحدث هو الذي يُرسل
          const latest = readPendingWrites()[key];
          if (!latest || latest.seq !== entry.seq || inFlightWriteKeys.has(key))
            continue;
          const token = newWriteToken();
          await performCloudWrite(
            entry.col,
            entry.id,
            entry.data,
            entry.isDelete,
            token,
          );
          clearPendingWrite(pending);
        } catch (e) {
          if (isPermanentWriteError(e)) clearPendingWrite(pending);
          else break; // ما زال الاتصال متعذراً: المحاولة لاحقاً
        }
      }
      if (droppedCount > 0) {
        alert(
          `⚠️ لم يُرفع (${droppedCount}) تعديل قديم من هذا الجهاز (كان محفوظاً عليه وقت ضعف الاتصال)، لأن جهازاً آخر عدّل نفس السجل بعده.\n\nيرجى مراجعة ما سجّلته مؤخراً والتأكد منه.`,
        );
      }
    } finally {
      pendingFlushInFlight = null;
      updatePendingWritesIndicator();
    }
  })();
  return pendingFlushInFlight;
};

// علامة صغيرة تظهر ما دامت هناك تعديلات لم تصل للخادم بعد
function updatePendingWritesIndicator() {
  try {
    const all = Object.values(readPendingWrites());
    const now = Date.now();
    const count = all.filter((e) => now - (e.firstQueuedAt || 0) > 4000).length;
    if (all.length > count) setTimeout(updatePendingWritesIndicator, 4500);
    let el = document.getElementById("pending-writes-indicator");
    if (!count || !window.currentUser) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("button");
      el.id = "pending-writes-indicator";
      el.type = "button";
      el.style.cssText =
        "position:fixed; bottom:12px; left:12px; z-index:8000; background:#fff8e1; color:#8d6e00; border:1px solid #f9a825; border-radius:20px; padding:6px 12px; font-weight:800; font-size:0.8rem; box-shadow:0 2px 8px rgba(0,0,0,0.15); cursor:pointer;";
      el.onclick = () => window.flushPendingWrites();
      document.body.appendChild(el);
    }
    el.textContent = `⏳ لم يُرفع بعد (${count}) — سيُرفع تلقائياً`;
  } catch (e) {}
}
window.updatePendingWritesIndicator = updatePendingWritesIndicator;

window.addEventListener("online", () => window.flushPendingWrites());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") window.flushPendingWrites();
});
setInterval(() => {
  if (Object.keys(readPendingWrites()).length) window.flushPendingWrites();
}, 60 * 1000);
setTimeout(() => {
  updatePendingWritesIndicator();
  window.flushPendingWrites();
}, 4000);

// تسجيل العمليات
let __lastLogSignature = null;
let __lastLogSignatureTime = 0;

function addSystemLog(actionDesc) {
  const currentUser = window.currentUser || { name: "النظام" };
  const now = new Date();
  const timeString = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()} ${now.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}`;
  const nowMs = Date.now();

  const newLog = {
    id: "log_" + nowMs,
    userName: currentUser.name,
    action: actionDesc,
    timestamp: timeString,
    createdAt: nowMs,
  };

  if (!Array.isArray(window.appStore.logs)) window.appStore.logs = [];
  window.appStore.logs.unshift(newLog);
  if (window.appStore.logs.length > 200) {
    window.appStore.logs.pop();
  }

  const signature = currentUser.name + "|" + actionDesc;
  if (
    signature === __lastLogSignature &&
    nowMs - __lastLogSignatureTime < 1000
  ) {
    return;
  }
  __lastLogSignature = signature;
  __lastLogSignatureTime = nowMs;

  saveToCloud("logs", newLog.id, newLog);
}

document.addEventListener("DOMContentLoaded", () => {
  initFirebaseApp();
});
