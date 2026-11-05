import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  BookOpen,
  History,
  Settings,
  Sun,
  Moon,
  Plus,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  Sparkles,
  Download,
  Upload,
  ArrowRight,
  Clock,
  Volume2,
  Eye,
  Trash2,
  Edit3,
  Columns,
  Maximize2,
  ShieldCheck,
  Database,
  Wifi,
  Check,
  X,
  ChevronLeft,
  Headphones,
  Share2,
  Mic,
  Lightbulb
} from 'lucide-react';

import SURAHS_META_FULL from './data/surahs-meta.json';
import QURAN_DB_FULL from './data/quran-full.json';
import MushafPage from './components/MushafPage';
import SectionMushaf from './components/SectionMushaf';
import NowPlayingBar from './components/NowPlayingBar';

// ==========================================
// 1. البيانات القرآنية الكاملة (المصحف كامل بالرسم العثماني، ١١٤ سورة، محليّاً بلا اعتماد على الإنترنت)
// المصدر: نسخة "quran-uthmani" الرسمية — مضمَّنة بالكامل في المشروع (src/data/)
// حتى لا يظهر أي نصٍّ بديلٍ (placeholder) مكان آيةٍ حقيقيةٍ أثناء الصلاة.
// ==========================================
const SURAHS_META = SURAHS_META_FULL;
const QURAN_DB = QURAN_DB_FULL;

// القراء المعتمدون — مصدرٌ مشتركٌ في src/data/reciters.js (يستعمله أيضاً المصحف الكامل).
import { RECITERS, DEFAULT_RECITER_ID, resolveReciterId } from './data/reciters';

// تحويل الأرقام إلى أرقام عربية مشرقية لآيات المصحف
const toArabicDigits = (num) => {
  return String(num).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
};

// توليد التاريخ الهجري والميلادي تلقائياً
const getFormattedHijri = (dateObj = new Date()) => {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(dateObj);
  } catch {
    return "١٤٤٨ هـ";
  }
};

const getTodayISO = () => {
  const d = new Date();
  return d.toISOString().split('T')[0];
};

// استرجاع آيات السورة — المصحف كامل محلياً (QURAN_DB_FULL)، فلن يظهر نص بديل
// إلا في حالة تلفٍ حقيقيٍّ بالبيانات (شبكة أمانٍ، لا مساراً متوقَّع الحدوث).
const getAyahsForRaka = (surahNum, startAyah, endAyah) => {
  const surahData = QURAN_DB[surahNum] || {};
  const list = [];
  for (let a = startAyah; a <= endAyah; a++) {
    const text = surahData[a] || `﴿ تعذّر تحميل نص الآية ${toArabicDigits(a)} من سورة ${getSurahName(surahNum)} — تحقّق من سلامة ملفّ بيانات المصحف ﴾`;
    list.push({ number: a, text });
  }
  return list;
};

const getSurahName = (surahNum) => {
  const found = SURAHS_META.find((s) => s.number === Number(surahNum));
  return found ? found.name : `سورة رقم ${surahNum}`;
};

// ==========================================
// التحقّق من صحّة المقاطع — مشتركٌ بين نافذة الإضافة/التعديل واستيراد النسخة الاحتياطيّة،
// حتى لا يدخل التطبيقَ مقطعٌ بآياتٍ غير موجودةٍ (يُظهر نصّاً بديلاً وروابط صوتٍ معطوبة).
// ==========================================
const PRAYER_KEYS = ["maghrib", "isha", "fajr"];
const STATUS_KEYS = ["mastered", "medium", "review"];

const getSurahAyahCount = (surahNum) =>
  SURAHS_META.find((s) => s.number === Number(surahNum))?.ayahsCount ?? 0;

/** رسالة خطأٍ بالعربيّة لو كان نطاق الركعة غير صالح، وإلّا null. */
const validateRaka = (raka, label) => {
  if (!raka || typeof raka !== "object") return `بيانات ${label} ناقصة`;
  const surah = Number(raka.surah);
  const start = Number(raka.startAyah);
  const end = Number(raka.endAyah);
  const count = getSurahAyahCount(surah);
  if (!Number.isInteger(surah) || count === 0) return `${label}: رقم السورة غير صحيح`;
  if (!Number.isInteger(start) || !Number.isInteger(end)) return `${label}: أرقام الآيات غير صحيحة`;
  if (start < 1 || end < 1) return `${label}: رقم الآية يبدأ من ١`;
  if (start > end) return `${label}: آية البداية بعد آية النهاية`;
  if (end > count) {
    return `${label}: سورة ${getSurahName(surah)} عدد آياتها ${toArabicDigits(count)} فقط`;
  }
  return null;
};

/** رسالة خطأٍ لو كان المقطع كلّه غير صالح، وإلّا null. */
const validateSection = (sec) => {
  if (!sec || typeof sec !== "object") return "مقطعٌ غير صالح";
  if (!PRAYER_KEYS.includes(sec.prayer)) return "اسم الصلاة غير معروف";
  if (!STATUS_KEYS.includes(sec.status)) return "مستوى الإتقان غير معروف";
  return validateRaka(sec.raka1, "الركعة الأولى") || validateRaka(sec.raka2, "الركعة الثانية");
};

// حساب الوقت التقريبي للتلاوة بناءً على عدد الكلمات (متوسط الترتيل ~ 65 كلمة/دقيقة)
const calculateEstMinutes = (surahNum, startAyah, endAyah) => {
  const ayahs = getAyahsForRaka(surahNum, startAyah, endAyah);
  const words = ayahs.reduce((acc, a) => acc + a.text.split(/\s+/).length, 0);
  const mins = Math.max(0.5, Math.round((words / 60) * 2) / 2);
  return mins;
};

// مقاطع أمثلةٍ تُضاف مرّةً واحدةً فقط في أوّل تشغيلٍ على الجهاز (راجع loadData) —
// لا تُعاد أبداً بعدها، حتى لو حذف الإمام كل مقاطعه.
const DEMO_SECTIONS = [
  {
    id: 1,
    prayer: "maghrib",
    status: "mastered",
    raka1: {
      surah: 93,
      startAyah: 1,
      endAyah: 11,
      notes: "تثبيت الوقف على رؤوس الآيات مع مراعاة المد المنفصل في (فآوى).",
      estMinutes: 1.5
    },
    raka2: {
      surah: 94,
      startAyah: 1,
      endAyah: 8,
      notes: "بيان تشديد الراء في (إن مع العسر يسراً).",
      estMinutes: 1.0
    },
    lastRecitedAt: Date.now() - 86400000 * 6
  },
  {
    id: 2,
    prayer: "maghrib",
    status: "medium",
    raka1: {
      surah: 91,
      startAyah: 1,
      endAyah: 15,
      notes: "الانتباه لمتشابهات القَسَم في مطلع السورة (والشمس وضحاها / والليل إذا يغشاها).",
      estMinutes: 2.0
    },
    raka2: {
      surah: 92,
      startAyah: 1,
      endAyah: 21,
      notes: "ضبط الوقف عند (وما لأحد عنده من نعمة تجزى).",
      estMinutes: 2.0
    },
    lastRecitedAt: Date.now() - 86400000 * 14
  },
  {
    id: 3,
    prayer: "maghrib",
    status: "review",
    raka1: {
      surah: 95,
      startAyah: 1,
      endAyah: 8,
      notes: "تحقيق الهمز في (أحسن تقويم) و(أسفل سافلين).",
      estMinutes: 1.0
    },
    raka2: {
      surah: 97,
      startAyah: 1,
      endAyah: 5,
      notes: "إتمام كسرة الهاء في (سلام هي حتى مطلع الفجر).",
      estMinutes: 1.0
    },
    lastRecitedAt: 0
  },
  {
    id: 4,
    prayer: "isha",
    status: "mastered",
    raka1: {
      surah: 87,
      startAyah: 1,
      endAyah: 19,
      notes: "سورة الأعلى كاملة - الانتباه للوقف الكافي عند (إلا ما شاء الله).",
      estMinutes: 2.5
    },
    raka2: {
      surah: 88,
      startAyah: 1,
      endAyah: 26,
      notes: "سورة الغاشية كاملة - التفريق بين (خاشعة) و(ناصبة).",
      estMinutes: 3.0
    },
    lastRecitedAt: Date.now() - 86400000 * 9
  },
  {
    id: 5,
    prayer: "isha",
    status: "review",
    raka1: {
      surah: 85,
      startAyah: 1,
      endAyah: 8,
      notes: "مطلع سورة البروج - مراعاة القلقلة في (البروج / الموعود / مشهود).",
      estMinutes: 2.0
    },
    raka2: {
      surah: 86,
      startAyah: 1,
      endAyah: 17,
      notes: "سورة الطارق كاملة - إظهار اللام في (إن كل نفس لما عليها حافظ).",
      estMinutes: 2.0
    },
    lastRecitedAt: Date.now() - 86400000 * 21
  },
  {
    id: 6,
    prayer: "isha",
    status: "medium",
    raka1: {
      surah: 2,
      startAyah: 255,
      endAyah: 255,
      notes: "آية الكرسي - مراعاة الوقوف التامة والكافية.",
      estMinutes: 1.5
    },
    raka2: {
      surah: 2,
      startAyah: 285,
      endAyah: 286,
      notes: "خواتيم سورة البقرة - الدعاء بتؤدة وخشوع.",
      estMinutes: 2.5
    },
    lastRecitedAt: Date.now() - 86400000 * 3
  },
  {
    id: 7,
    prayer: "fajr",
    status: "mastered",
    raka1: {
      surah: 62,
      startAyah: 1,
      endAyah: 4,
      notes: "مطلع سورة الجمعة - الترتيل المتأني لفجر الجمعة.",
      estMinutes: 2.5
    },
    raka2: {
      surah: 62,
      startAyah: 9,
      endAyah: 11,
      notes: "خواتيم سورة الجمعة - الانتباه لـ (تركوك قائماً).",
      estMinutes: 2.5
    },
    lastRecitedAt: Date.now() - 86400000 * 5
  },
  {
    id: 8,
    prayer: "fajr",
    status: "medium",
    raka1: {
      surah: 76,
      startAyah: 1,
      endAyah: 9,
      notes: "سورة الإنسان (فجر الجمعة) - الانتباه للألف في (سلاسلاْ).",
      estMinutes: 3.5
    },
    raka2: {
      surah: 50,
      startAyah: 1,
      endAyah: 8,
      notes: "مطلع سورة ق - المد اللازم الحرفي المثقل في (قٓ).",
      estMinutes: 3.0
    },
    lastRecitedAt: Date.now() - 86400000 * 18
  },
  {
    id: 9,
    prayer: "fajr",
    status: "review",
    raka1: {
      surah: 56,
      startAyah: 1,
      endAyah: 12,
      notes: "مطلع سورة الواقعة - ضبط الغنة والإخفاء في (خافضة رافعة).",
      estMinutes: 2.5
    },
    raka2: {
      surah: 3,
      startAyah: 190,
      endAyah: 194,
      notes: "خواتيم آل عمران - متشابهات (ربنا إننا سمعنا منادياً).",
      estMinutes: 3.5
    },
    lastRecitedAt: 0
  }
];

// ==========================================
// 2. طبقة قاعدة البيانات المحلية (IndexedDB + LocalStorage Fallback)
// ==========================================
const DB_NAME = "MihrabLocalFirstDB";
const DB_VERSION = 1;

const openMihrabDB = () => {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("sections")) {
        const sStore = db.createObjectStore("sections", { keyPath: "id", autoIncrement: true });
        sStore.createIndex("prayer", "prayer", { unique: false });
        sStore.createIndex("lastRecitedAt", "lastRecitedAt", { unique: false });
      }
      if (!db.objectStoreNames.contains("history")) {
        const hStore = db.createObjectStore("history", { keyPath: "id", autoIncrement: true });
        hStore.createIndex("dateISO", "dateISO", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
};

const SEEDED_KEY = "mihrab_seeded";

/** يقرأ مصفوفةً محفوظةً في localStorage؛ null لو غير موجودةٍ أو تالفة. */
const parseStoredArray = (raw) => {
  if (raw == null) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const readAllFromDB = async () => {
  const db = await openMihrabDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["sections", "history"], "readonly");
    const sReq = tx.objectStore("sections").getAll();
    const hReq = tx.objectStore("history").getAll();
    tx.oncomplete = () => resolve({ sections: sReq.result || [], history: hReq.result || [] });
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

/** يحفظ الحالة كاملةً في المخزنَين (localStorage احتياطٌ إن تعذّرت IndexedDB). */
const persistAll = async (sections, history) => {
  try {
    localStorage.setItem("mihrab_sections", JSON.stringify(sections));
    localStorage.setItem("mihrab_history", JSON.stringify(history));
  } catch {}
  try {
    const db = await openMihrabDB();
    const tx = db.transaction(["sections", "history"], "readwrite");
    const sStore = tx.objectStore("sections");
    const hStore = tx.objectStore("history");
    sStore.clear();
    hStore.clear();
    sections.forEach((item) => sStore.put(item));
    history.forEach((item) => hStore.put(item));
  } catch {}
};

// ==========================================
// 3. المكون الرئيسي للتطبيق (App)
// ==========================================
// حفظ "أين كنت" عبر إعادة تحميل الصفحة (F5 أو تحديث المتصفّح) — بلا هذا، كل تحديثٍ
// كان يُرجع المستخدم للشاشة الرئيسية ويفقد مكانه من المقطع الذي كان يراجعه.
const UI_STATE_KEY = "mihrab_ui_state";
function loadUiState() {
  try {
    const raw = localStorage.getItem(UI_STATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  // الثيم النهاري والليلي
  const [darkMode, setDarkMode] = useState(false);

  // التنقل بين الشاشات: 'home' | 'review' | 'history' | 'settings' — تُستعاد آخر شاشةٍ
  // مفتوحةٍ من localStorage (بدل الرجوع للرئيسية دائماً عند تحديث الصفحة).
  const [activeScreen, setActiveScreen] = useState(() => loadUiState()?.screen ?? "home");

  // التبويب والفلترة في الشاشة الرئيسية
  const [selectedPrayer, setSelectedPrayer] = useState("maghrib");
  const [statusFilter, setStatusFilter] = useState("all");

  // البيانات (sections & history)
  // تبدأ فارغةً حتى تُقرأ البيانات الحقيقيّة من التخزين — لا تُعرض مقاطع وهميّةٌ لحظة الفتح.
  const [sections, setSections] = useState([]);
  const [history, setHistory] = useState([]);
  const [dataLoaded, setDataLoaded] = useState(false);

  // المقطع المفتوح حالياً للمراجعة — يُستعاد أيضاً (راجع تعليق activeScreen أعلاه).
  const [activeSectionId, setActiveSectionId] = useState(() => loadUiState()?.sectionId ?? null);
  // وضع العرض الوحيد المعتمد الآن: التركيز (ركعةٌ واحدةٌ بملء الشاشة) — وضع التقسيم
  // 50/50 حُذف بطلب الإمام؛ "focusedRaka" يتبدّل بزرٍّ واحدٍ مُدمَجٍ بدل تبويبين.
  const [focusedRaka, setFocusedRaka] = useState(() => loadUiState()?.raka ?? 1);

  // إعدادات الصوت والقارئ
  const [reciter, setReciter] = useState(DEFAULT_RECITER_ID);
  const [playingState, setPlayingState] = useState({
    isPlaying: false,
    raka: null, // 1 | 2
    surah: null,
    ayah: null,
    repeatOne: false,
    mode: null // 'single' | 'raka'
  });
  const audioRef = useRef(null);

  // حالة عدم انطفاء الشاشة (مفعل تلقائياً دائماً)
  const [wakeLockAlwaysOn, setWakeLockAlwaysOn] = useState(true);
  // 'active' = Wake Lock API يعمل فعلياً | 'unsupported' = المتصفح لا يدعمه
  // | 'blocked' = مدعوم لكن فشل التفعيل (صلاحيات/حظر) — تُعرض بصدقٍ بالواجهة، لا نزيّف الحالة.
  const [wakeLockStatus, setWakeLockStatus] = useState("pending");
  const wakeLockSentinelRef = useRef(null);
  const keepAwakeIntervalRef = useRef(null);

  // استدامة التخزين (Persistent Storage)
  const [storagePersisted, setStoragePersisted] = useState(true);

  // نافذة إضافة / تعديل مقطع
  const [showAddModal, setShowAddModal] = useState(false);
  // قارئ المصحف الكامل (٦٠٤ صفحة) — طبقةٌ كاملةٌ فوق أي شاشة — يُستعاد أيضاً بعد التحديث.
  const [showMushaf, setShowMushaf] = useState(() => loadUiState()?.mushafOpen ?? false);
  const [editingSection, setEditingSection] = useState(null);

  // نافذة تأكيد حذف مقطع (أمانٌ ضدّ الحذف بالخطأ — لا حذف فوري بلا تأكيد)
  const [confirmDeleteSection, setConfirmDeleteSection] = useState(null);

  // الإشعارات داخل الصفحة (Toast)
  const [toast, setToast] = useState(null);
  const toastLeaveTimerRef = useRef(null);
  const toastRemoveTimerRef = useRef(null);

  // يظهر فورًا، ثم يدخل حالة "مغادرة" (leaving) قبل اختفائه الفعلي بمدّة أنيميشن الخروج
  // بالضبط (٢٥٠مل‌ث) — حتى يُرى تلاشيه خارجًا لا اختفاءً فجائيًّا بلا أثرٍ.
  const showToast = useCallback((message, type = "success") => {
    clearTimeout(toastLeaveTimerRef.current);
    clearTimeout(toastRemoveTimerRef.current);
    setToast({ message, type, leaving: false });
    toastLeaveTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.message === message ? { ...prev, leaving: true } : prev));
    }, 1500);
    toastRemoveTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 1750);
  }, []);

  // ==========================================
  // تفعيل Screen Wake Lock API تلقائياً فور فتح الموقع وعند العودة للصفحة
  // ==========================================
  const requestWakeLock = useCallback(async () => {
    if (!wakeLockAlwaysOn) return;
    if (!("wakeLock" in navigator) || !navigator.wakeLock?.request) {
      // المتصفح لا يدعم Wake Lock API إطلاقاً (مثل iOS Safari قديماً) — نقول الحقيقة بالواجهة
      // بدل الزعم بأنها "مفعّلة"؛ النبضة الخفيفة بالأسفل (keepAwakeIntervalRef) تبقى خط الدفاع الوحيد.
      setWakeLockStatus("unsupported");
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinelRef.current = sentinel;
      setWakeLockStatus("active");
      sentinel.addEventListener("release", () => {
        // إعادة التفعيل إذا كانت الصفحة مرئية
        if (document.visibilityState === "visible" && wakeLockAlwaysOn) {
          requestWakeLock();
        }
      });
    } catch {
      // مدعومٌ لكن فُشِل التفعيل فعلياً (صلاحيات/حظرٌ من المتصفح) — نعرض ذلك بصدقٍ، لا "مفعّلة".
      setWakeLockStatus("blocked");
    }
  }, [wakeLockAlwaysOn]);

  useEffect(() => {
    // 1. تفعيل عدم إطفاء الشاشة تلقائياً فور تشغيل التطبيق
    requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && wakeLockAlwaysOn) {
        requestWakeLock();
      }
    };

    const handleUserInteraction = () => {
      if (wakeLockAlwaysOn && !wakeLockSentinelRef.current) {
        requestWakeLock();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("click", handleUserInteraction, { passive: true });
    window.addEventListener("touchstart", handleUserInteraction, { passive: true });

    // نبضة خلفية خفيفة للحفاظ على نشاط الجلسة
    keepAwakeIntervalRef.current = setInterval(() => {
      if (wakeLockAlwaysOn && document.visibilityState === "visible" && !wakeLockSentinelRef.current) {
        requestWakeLock();
      }
    }, 15000);

    // 2. تفعيل استدامة البيانات في المتصفح (منع الحذف التلقائي في iOS Safari)
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().then((granted) => {
        setStoragePersisted(Boolean(granted));
      }).catch(() => {});
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("click", handleUserInteraction);
      window.removeEventListener("touchstart", handleUserInteraction);
      if (keepAwakeIntervalRef.current) clearInterval(keepAwakeIntervalRef.current);
      if (wakeLockSentinelRef.current) {
        wakeLockSentinelRef.current.release().catch(() => {});
      }
    };
  }, [requestWakeLock, wakeLockAlwaysOn]);

  // ==========================================
  // تحميل وحفظ البيانات في IndexedDB / localStorage
  // ==========================================
  useEffect(() => {
    let mounted = true;
    const loadData = async () => {
      try {
        const savedTheme = localStorage.getItem("mihrab_theme");
        if (savedTheme === "dark") setDarkMode(true);
        const savedReciter = localStorage.getItem("mihrab_reciter");
        setReciter(resolveReciterId(savedReciter));
      } catch {}

      // الأولويّة: IndexedDB ← نسخة localStorage ← أمثلةٌ تجريبيّةٌ (أوّل تشغيلٍ فقط).
      // علامة SEEDED_KEY تمنع إعادة الأمثلة أبداً — لو حذف الإمام كل مقاطعه تبقى القائمة فارغة.
      let lsSections = null;
      let lsHistory = null;
      let alreadySeeded = false;
      try {
        lsSections = parseStoredArray(localStorage.getItem("mihrab_sections"));
        lsHistory = parseStoredArray(localStorage.getItem("mihrab_history"));
        alreadySeeded = localStorage.getItem(SEEDED_KEY) === "1";
      } catch {}

      let dbData = null;
      try {
        dbData = await readAllFromDB();
      } catch {
        // IndexedDB غير متاحةٍ (تصفّحٌ خاصّ مثلاً) — نكمل بنسخة localStorage وحدها.
      }
      if (!mounted) return;

      let nextSections;
      let nextHistory;
      if (dbData && (dbData.sections.length > 0 || dbData.history.length > 0)) {
        nextSections = dbData.sections;
        nextHistory = dbData.history;
      } else if (lsSections !== null) {
        // بياناتٌ سبق حفظها (ولو قائمةً فارغةً عمداً) — تُحترم كما هي ولا تُستبدل بالأمثلة.
        nextSections = lsSections;
        nextHistory = lsHistory || [];
      } else if (!alreadySeeded) {
        nextSections = DEMO_SECTIONS;
        nextHistory = [];
      } else {
        nextSections = [];
        nextHistory = [];
      }

      try {
        localStorage.setItem(SEEDED_KEY, "1");
      } catch {}
      setSections(nextSections);
      setHistory(nextHistory);
      setDataLoaded(true);
      // توحيد المخزنَين: ما قُرئ من أحدهما يُكتب في الآخر حتى لا يتباعدا.
      persistAll(nextSections, nextHistory);
    };
    loadData();
    return () => {
      mounted = false;
    };
  }, []);

  const syncDataToDB = useCallback((newSections, newHistory) => {
    persistAll(newSections, newHistory);
  }, []);

  // المصحف كامل مضمَّنٌ محلياً (QURAN_DB_FULL) — لا حاجة لجلب أي آيةٍ من الإنترنت.
  const activeSection = useMemo(
    () => sections.find((s) => s.id === activeSectionId) || null,
    [sections, activeSectionId]
  );

  // ==========================================
  // 4. مشغل الصوتيات — مصدران بحسب القارئ:
  //    - EveryAyah: ملفٌّ صوتيٌّ لكل آيةٍ (يدعم الاستماع لآيةٍ مفردةٍ وتكرارها).
  //    - mp3quran (خالد المهنا فقط): ملفّ سورةٍ كاملةٍ واحدٌ — لا تجزيءٍ لآياتٍ،
  //      فالاستماع لآيةٍ مفردةٍ غير متاحٍ لهذا القارئ تحديدًا (راجع الملاحظة بتعريف RECITERS).
  // ==========================================
  const currentReciter = useMemo(
    () => RECITERS.find((r) => r.id === reciter) || RECITERS[0],
    [reciter]
  );

  const getAyahAudioUrl = (surahNum, ayahNum, reciterId) => {
    const sPad = String(surahNum).padStart(3, "0");
    const aPad = String(ayahNum).padStart(3, "0");
    return `https://everyayah.com/data/${reciterId}/${sPad}${aPad}.mp3`;
  };

  const getSurahAudioUrl = (surahNum, surahBaseUrl) => {
    const sPad = String(surahNum).padStart(3, "0");
    return `${surahBaseUrl}${sPad}.mp3`;
  };

  // الآية المحضَّرة مسبقاً (لتقليل تقطيع الشبكة بين آيات الركعة) — مُعلَنةٌ هنا أعلى
  // stopAudio حتى يُنظَّف مرجعها معه دائماً، فلا يبقى صوتٌ مُحمَّلٌ معلَّقاً بعد الإيقاف.
  const preloadedRef = useRef(null); // {ayah, audio}

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
    }
    if (preloadedRef.current) {
      preloadedRef.current.audio.pause();
      preloadedRef.current.audio.src = "";
      preloadedRef.current = null;
    }
    setPlayingState({
      isPlaying: false,
      raka: null,
      surah: null,
      ayah: null,
      repeatOne: false,
      mode: null
    });
  }, []);

  // تكرارُ الآية الحاليّة — مرجعٌ (ref) لا حالة، لأنّه يُقرأ داخل onended بعد فترةٍ طويلةٍ،
  // فيحتاج أحدث قيمةٍ حقيقيّةً لا القيمة المحفوظة وقت إنشاء الإغلاق (closure) الأصليّ.
  const repeatOneRef = useRef(false);

  const playSingleAyah = useCallback((rakaNum, surahNum, ayahNum, repeat = false) => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    // إذا كانت نفس الآية تشتغل حالياً، أوقفها
    if (
      playingState.isPlaying &&
      playingState.raka === rakaNum &&
      playingState.surah === surahNum &&
      playingState.ayah === ayahNum &&
      playingState.mode === "single"
    ) {
      stopAudio();
      return;
    }

    // خالد المهنا: ملفّ سورةٍ كاملةٍ واحدٌ فقط — لا يوجد ملفٌّ لآيةٍ مفردةٍ. لا نحاول تشغيل
    // رابطٍ غير موجودٍ بصمتٍ؛ نوضّح القيد صريحًا ونوقف هنا.
    if (currentReciter.source === "mp3quran") {
      showToast("الاستماع لآيةٍ مفردةٍ غير متاحٍ لهذا القارئ — استخدم «استماع الركعة كاملة»", "error");
      return;
    }

    repeatOneRef.current = repeat;
    const url = getAyahAudioUrl(surahNum, ayahNum, currentReciter.id);
    audioRef.current.src = url;
    audioRef.current.play().catch(() => {
      showToast("تعذر تشغيل الصوت، تأكد من الاتصال بالإنترنت عند التحميل الأول", "error");
    });

    setPlayingState({
      isPlaying: true,
      raka: rakaNum,
      surah: surahNum,
      ayah: ayahNum,
      repeatOne: repeat,
      mode: "single"
    });

    audioRef.current.onended = () => {
      if (repeatOneRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => {});
      } else {
        setPlayingState((prev) => ({ ...prev, isPlaying: false }));
      }
    };
  }, [playingState, currentReciter, stopAudio, showToast]);

  // خطوةٌ واحدةٌ من سلسلة تشغيل الركعة — دالّةٌ مستقلّةٌ (لا إغلاقٌ محليٌّ داخل playFullRaka)
  // حتى يُعاد استخدامها من: التشغيل الأوّل، التقديم/التأخير اليدويّ، وتسلسل onended نفسه.
  const playRakaStep = useCallback((rakaNum, rakaObj, ayahToPlay) => {
    const url = getAyahAudioUrl(rakaObj.surah, ayahToPlay, currentReciter.id);

    // استخدم الملفّ المُحضَّر مسبقاً لو كان هو المطلوب بالضبط — جاهزٌ غالباً فيبدأ فوراً.
    let audio;
    if (preloadedRef.current && preloadedRef.current.ayah === ayahToPlay) {
      audio = preloadedRef.current.audio;
      preloadedRef.current = null;
    } else {
      audio = new Audio(url);
    }
    if (audioRef.current && audioRef.current !== audio) {
      audioRef.current.pause();
      audioRef.current.onended = null;
    }
    audioRef.current = audio;
    audio.play().catch(() => {
      showToast("تعذر تشغيل الصوت، تأكد من الاتصال بالشبكة", "error");
    });

    setPlayingState({
      isPlaying: true,
      raka: rakaNum,
      surah: rakaObj.surah,
      ayah: ayahToPlay,
      repeatOne: repeatOneRef.current,
      mode: "raka"
    });

    // حضّر الآية التالية فوراً (لا تنتظر انتهاء الحاليّة) — preload="auto" يبدأ الجلب حالاً.
    if (ayahToPlay < rakaObj.endAyah && (!preloadedRef.current || preloadedRef.current.ayah !== ayahToPlay + 1)) {
      const nextAudio = new Audio();
      nextAudio.preload = "auto";
      nextAudio.src = getAyahAudioUrl(rakaObj.surah, ayahToPlay + 1, currentReciter.id);
      preloadedRef.current = { ayah: ayahToPlay + 1, audio: nextAudio };
    }

    audio.onended = () => {
      if (repeatOneRef.current) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }
      if (ayahToPlay < rakaObj.endAyah) {
        playRakaStep(rakaNum, rakaObj, ayahToPlay + 1);
      } else {
        stopAudio();
      }
    };
  }, [currentReciter, showToast, stopAudio]);

  const playFullRaka = useCallback((rakaNum, rakaObj) => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    // إذا كانت نفس الركعة تعمل في وضع القائمة، أوقفها
    if (playingState.isPlaying && playingState.raka === rakaNum && playingState.mode === "raka") {
      stopAudio();
      return;
    }

    // خالد المهنا: ملفّ سورةٍ كاملةٍ واحدٌ — لا تقسيمٌ لآياتٍ، فلا يمكن حصر التشغيل على
    // نطاق الركعة المحدَّد (startAyah-endAyah) تقنيًّا؛ نُشغِّل السورة كاملةً من بدايتها
    // مع تنبيهٍ صريحٍ بذلك بدل الزعم بتشغيل الركعة المحدَّدة فقط.
    if (currentReciter.source === "mp3quran") {
      const url = getSurahAudioUrl(rakaObj.surah, currentReciter.surahBaseUrl);
      audioRef.current.src = url;
      audioRef.current.play().catch(() => {
        showToast("تعذر تشغيل الصوت، تأكد من الاتصال بالشبكة", "error");
      });
      showToast("هذا القارئ متاحٌ بتسجيل السورة كاملةً فقط (لا تجزيء لنطاق الركعة)");
      setPlayingState({
        isPlaying: true,
        raka: rakaNum,
        surah: rakaObj.surah,
        ayah: rakaObj.startAyah,
        repeatOne: false,
        mode: "raka"
      });
      audioRef.current.onended = () => stopAudio();
      return;
    }

    repeatOneRef.current = false;
    playRakaStep(rakaNum, rakaObj, rakaObj.startAyah);
  }, [playingState, currentReciter, stopAudio, showToast, playRakaStep]);

  // تقديم/تأخير بالآية من مشغّل «الآن يُشغَّل» — ضمن حدود الركعة الحاليّة فقط.
  const stepAyah = useCallback((direction) => {
    if (!playingState.isPlaying || playingState.ayah == null || playingState.mode !== "raka") return;
    if (!activeSection) return;
    const rakaData = playingState.raka === 1 ? activeSection.raka1 : activeSection.raka2;
    if (!rakaData) return;
    const nextAyah = playingState.ayah + direction;
    if (nextAyah < rakaData.startAyah || nextAyah > rakaData.endAyah) return;
    playRakaStep(playingState.raka, rakaData, nextAyah);
  }, [playingState, activeSection, playRakaStep]);

  const toggleRepeatOne = useCallback(() => {
    repeatOneRef.current = !repeatOneRef.current;
    setPlayingState((prev) => ({ ...prev, repeatOne: repeatOneRef.current }));
  }, []);

  const togglePlayPause = useCallback(() => {
    if (!audioRef.current || !playingState.mode) return;
    if (playingState.isPlaying) {
      audioRef.current.pause();
      setPlayingState((prev) => ({ ...prev, isPlaying: false }));
    } else {
      audioRef.current.play().catch(() => {});
      setPlayingState((prev) => ({ ...prev, isPlaying: true }));
    }
  }, [playingState.isPlaying, playingState.mode]);

  // حفظ موضع التنقّل الحاليّ باستمرار — فيُستعاد نفسه عند أي تحديثٍ للصفحة (F5).
  useEffect(() => {
    try {
      localStorage.setItem(
        UI_STATE_KEY,
        JSON.stringify({
          screen: activeScreen,
          sectionId: activeSectionId,
          raka: focusedRaka,
          mushafOpen: showMushaf,
        }),
      );
    } catch {
      /* لا شيء */
    }
  }, [activeScreen, activeSectionId, focusedRaka, showMushaf]);

  // تحقّقٌ لمرّةٍ واحدةٍ بعد تحميل المقاطع الحقيقيّة (من DB/localStorage، لا الافتراضيّة):
  // لو كان المقطع المُستعاد محذوفاً فعليّاً، رجوعٌ آمنٌ للرئيسية بدل شاشةٍ فارغةٍ معلَّقة.
  useEffect(() => {
    if (!dataLoaded) return;
    if (activeScreen === "review" && activeSectionId != null && !activeSection) {
      setActiveScreen("home");
      setActiveSectionId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, dataLoaded]);

  // إيقاف الصوت عند الخروج من شاشة المراجعة
  useEffect(() => {
    if (activeScreen !== "review") {
      stopAudio();
    }
  }, [activeScreen, stopAudio]);

  // ==========================================
  // 5. العمليات على المقاطع والاعتماد والفلترة
  // ==========================================
  // فلترة وترتيب المقاطع: "مقطع اليوم" المحدَّد الآن يظهر أولاً دائماً، ثمّ الباقي تصاعديًّا
  // حسب lastRecitedAt (الأقدم في الأعلى) — التحديد يُعاد حسابه تلقائيًّا كلّ يومٍ (لا يبقى
  // مثبّتاً إلا طالما التاريخ لم يتغيّر، بلا أي مهمّةٍ مجدولةٍ، فقط مقارنة تاريخٍ حيّة).
  const filteredAndSortedSections = useMemo(() => {
    const todayStr = getTodayISO();
    return sections
      .filter((s) => s.prayer === selectedPrayer)
      .filter((s) => (statusFilter === "all" ? true : s.status === statusFilter))
      .sort((a, b) => {
        const aToday = a.todayPickDate === todayStr ? 1 : 0;
        const bToday = b.todayPickDate === todayStr ? 1 : 0;
        if (aToday !== bToday) return bToday - aToday;
        return (a.lastRecitedAt || 0) - (b.lastRecitedAt || 0);
      });
  }, [sections, selectedPrayer, statusFilter]);

  // زر: تحديد/إلغاء تحديد "مقطع اليوم" — تبديلٌ (toggle)، يبقى على الصفحة، لا ينقل
  // الصفحة، ويُبقي البطاقة في أعلى القائمة حتى تغيّر التاريخ أو الإلغاء اليدويّ.
  const handleToggleTodayPick = (section) => {
    const todayStr = getTodayISO();
    const isCurrentlyToday = section.todayPickDate === todayStr;
    const now = Date.now();

    if (isCurrentlyToday) {
      // إلغاء التحديد: يرجع للترتيب الطبيعيّ فورًا، ويُحذف أحدث سجلٍّ لهذا اليوم إن وُجد
      const updatedSections = sections.map((s) =>
        s.id === section.id ? { ...s, todayPickDate: null } : s
      );
      const idxToRemove = history.findIndex(
        (h) => h.sectionId === section.id && h.dateISO === todayStr
      );
      const updatedHistory =
        idxToRemove === -1 ? history : history.filter((_, i) => i !== idxToRemove);

      setSections(updatedSections);
      setHistory(updatedHistory);
      syncDataToDB(updatedSections, updatedHistory);
      showToast("تم إلغاء تحديد مقطع اليوم");
      return;
    }

    // تحديدٌ جديد: يُثبَّت بأعلى القائمة ويتحوّل الزرّ أخضر، بلا خروجٍ من الصفحة
    const updatedSections = sections.map((s) =>
      s.id === section.id ? { ...s, todayPickDate: todayStr, lastRecitedAt: now } : s
    );
    const alreadyLoggedToday = history.some(
      (h) => h.sectionId === section.id && h.dateISO === todayStr
    );
    const updatedHistory = alreadyLoggedToday
      ? history
      : [
          {
            id: now,
            sectionId: section.id,
            prayer: section.prayer,
            dateISO: todayStr,
            dateHijri: getFormattedHijri(new Date())
          },
          ...history
        ];

    setSections(updatedSections);
    setHistory(updatedHistory);
    syncDataToDB(updatedSections, updatedHistory);
    showToast(`تمّ تحديد مقطع صلاة ${getPrayerLabel(section.prayer)} كمقطع اليوم`);
  };

  // تغيير مستوى الإتقان (🟢 | 🟡 | 🔴)
  const handleChangeStatus = (sectionId, newStatus) => {
    const updated = sections.map((s) =>
      s.id === sectionId ? { ...s, status: newStatus } : s
    );
    setSections(updated);
    syncDataToDB(updated, history);
    showToast("تم تحديث مستوى الإتقان للمقطع");
  };

  // زر "🎲 اقترح لي مقطعاً" (يختار مقطعاً متقناً أو قديماً من قاع القائمة القديمة)
  const handleSuggestSection = () => {
    const prayerSections = sections
      .filter((s) => s.prayer === selectedPrayer)
      .sort((a, b) => (a.lastRecitedAt || 0) - (b.lastRecitedAt || 0));

    if (prayerSections.length === 0) {
      showToast("لا توجد مقاطع مضافة في هذه الصلاة بعد", "error");
      return;
    }

    // الأولوية لأقدم المقاطع المتقنة التي لم تُقرأ منذ فترة، أو أقدم مقطع عموماً
    const masteredOld = prayerSections.filter((s) => s.status === "mastered");
    const pool = masteredOld.length > 0 ? masteredOld.slice(0, Math.max(1, Math.ceil(masteredOld.length / 2))) : prayerSections.slice(0, 2);
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    setActiveSectionId(chosen.id);
    setActiveScreen("review");
    showToast(`🎲 تم اختيار مقطع مقترح: سورة ${getSurahName(chosen.raka1.surah)} وسورة ${getSurahName(chosen.raka2.surah)}`);
  };

  // مشاركة مقطع: رسالةٌ مختصرةٌ — الركعة الأولى، ثم الثانية، ثم توقيع التطبيق
  const buildShareText = (section) => {
    const r1 = section.raka1;
    const r2 = section.raka2;
    const line = (raka) =>
      `سورة ${getSurahName(raka.surah)} (${toArabicDigits(raka.startAyah)}-${toArabicDigits(raka.endAyah)})`;
    return [
      `📖 مقطع صلاة ${getPrayerLabel(section.prayer)}`,
      `الركعة الأولى: ${line(r1)}`,
      `الركعة الثانية: ${line(r2)}`,
      ``,
      `تطبيق محراب`
    ].join("\n");
  };

  // نسخٌ احتياطيٌّ يعمل حتى بلا Clipboard API (سياقٌ غير آمن: IP محليّ بلا HTTPS) —
  // عنصر textarea مؤقّتٌ + execCommand('copy')، آخر خطّ دفاعٍ تدعمه كل المتصفّحات تقريباً.
  const legacyCopyToClipboard = (text) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.top = "0";
    ta.style.left = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  };

  const handleShareSection = async (section) => {
    // الدالّة كلّها محميّةٌ بمحاولةٍ خارجيّةٍ — أيّ استثناءٍ غير متوقَّع (بيانات مقطعٍ ناقصة،
    // سياقٌ غير آمنٍ يُسقط كل واجهات المشاركة دفعةً واحدة) يظهر توستاً بدل الصمت التامّ،
    // فلا يتكرّر عطل "الزرّ لا يستجيب" (كان يفشل بصمتٍ قبل هذا الإصلاح).
    try {
      const text = buildShareText(section);

      if (navigator.share) {
        try {
          await navigator.share({ text });
          return;
        } catch (err) {
          // المستخدم أغلق نافذة المشاركة نفسها — ليس عطلاً، لا تتابع للنسخ
          if (err && err.name === "AbortError") return;
          // أي فشلٍ آخر (مثلاً لا يدعم text) ⇒ تابع للنسخ كبديل
        }
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          showToast("تم النسخ — جاهزٌ للمشاركة");
          return;
        } catch {
          // سياقٌ آمنٌ لكن المستخدم رفض صلاحية الحافظة ⇒ جرّب الطريقة القديمة أدناه
        }
      }

      if (legacyCopyToClipboard(text)) {
        showToast("تم النسخ — جاهزٌ للمشاركة");
      } else {
        showToast("تعذّر نسخ المقطع، جرّب يدويّاً", "error");
      }
    } catch {
      showToast("تعذّرت المشاركة", "error");
    }
  };

  // حذف مقطع
  const handleDeleteSection = (id) => {
    const updated = sections.filter((s) => s.id !== id);
    setSections(updated);
    syncDataToDB(updated, history);
    showToast("تم حذف المقطع بنجاح");
    if (activeSectionId === id) {
      setActiveScreen("home");
    }
  };

  // تصدير واستيراد النسخة الاحتياطية JSON
  const handleExportBackup = () => {
    const payload = {
      app: "Mihrab Local-First PWA",
      version: "1.0.0",
      exportedAt: new Date().toISOString(),
      sections,
      history
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mihrab-backup-${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("تم تصدير النسخة الاحتياطية (JSON) بنجاح");
  };

  // الاستيراد على مرحلتين: قراءةٌ وتحقّقٌ كاملٌ أوّلاً، ثمّ نافذة تأكيدٍ قبل الاستبدال —
  // لأنّ الاستيراد يحلّ محلّ كل المقاطع والسجلّ الحاليّين، وملفٌّ تالفٌ كان يُسقط التطبيق كلّه.
  const [pendingImport, setPendingImport] = useState(null); // {sections, history, fileName}

  const handleImportBackup = (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    // تفريغ الحقل بعد انتهاء القراءة حتى يمكن اختيار نفس الملفّ مرّةً ثانيةً بعد الإلغاء.
    reader.onloadend = () => {
      input.value = "";
    };
    reader.onload = (event) => {
      let parsed;
      try {
        parsed = JSON.parse(event.target.result);
      } catch {
        showToast("تعذر قراءة ملف JSON", "error");
        return;
      }
      if (!parsed || !Array.isArray(parsed.sections)) {
        showToast("ملف النسخة الاحتياطية غير صالح", "error");
        return;
      }
      const ids = new Set();
      for (let i = 0; i < parsed.sections.length; i++) {
        const sec = parsed.sections[i];
        const error = validateSection(sec);
        if (error) {
          showToast(`المقطع رقم ${toArabicDigits(i + 1)} في الملف غير صالح — ${error}`, "error");
          return;
        }
        if (sec.id == null || ids.has(sec.id)) {
          showToast(`المقطع رقم ${toArabicDigits(i + 1)} في الملف بلا معرّفٍ فريد`, "error");
          return;
        }
        ids.add(sec.id);
      }
      const rawHistory = Array.isArray(parsed.history) ? parsed.history : [];
      // سجلّاتٌ تالفةٌ في الأرشيف لا تُفشل الاستيراد كلّه — تُتجاهل فقط.
      const importedHistory = rawHistory.filter(
        (h) =>
          h &&
          typeof h === "object" &&
          h.id != null &&
          PRAYER_KEYS.includes(h.prayer) &&
          typeof h.dateISO === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(h.dateISO)
      );
      setPendingImport({
        sections: parsed.sections,
        history: importedHistory,
        skippedHistory: rawHistory.length - importedHistory.length,
        fileName: file.name
      });
    };
    reader.onerror = () => showToast("تعذر قراءة الملف", "error");
    reader.readAsText(file);
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    setSections(pendingImport.sections);
    setHistory(pendingImport.history);
    syncDataToDB(pendingImport.sections, pendingImport.history);
    setPendingImport(null);
    showToast("تم استيراد بيانات المحراب بنجاح!");
  };

  // دوال مساعدة للعرض
  const getPrayerLabel = (prayerKey) => {
    if (prayerKey === "maghrib") return "المغرب";
    if (prayerKey === "isha") return "العشاء";
    if (prayerKey === "fajr") return "الفجر";
    return prayerKey;
  };

  const getStatusBadge = (status) => {
    if (status === "mastered") {
      return { icon: "🟢", label: "متقن", bg: darkMode ? "bg-emerald-950/70 text-emerald-300 border-emerald-800/60" : "bg-emerald-100/90 text-emerald-800 border-emerald-300" };
    }
    if (status === "medium") {
      return { icon: "🟡", label: "متوسط", bg: darkMode ? "bg-amber-950/70 text-amber-300 border-amber-800/60" : "bg-amber-100/90 text-amber-800 border-amber-300" };
    }
    return { icon: "🔴", label: "يحتاج مراجعة", bg: darkMode ? "bg-rose-950/70 text-rose-300 border-rose-800/60" : "bg-rose-100/90 text-rose-800 border-rose-300" };
  };

  const formatLastRecited = (ts) => {
    if (!ts || ts === 0) return "لم يُقرأ بعد (جديد)";
    const diffDays = Math.floor((Date.now() - ts) / 86400000);
    if (diffDays === 0) return "قُرئ اليوم";
    if (diffDays === 1) return "قُرئ أمس";
    if (diffDays === 2) return "منذ يومين";
    if (diffDays <= 10) return `منذ ${toArabicDigits(diffDays)} أيام`;
    return `منذ ${toArabicDigits(diffDays)} يوماً`;
  };

  // متغيرات الألوان المعتمدة في الخطة (الوضع النهاري البيج الكريمي / الوضع الليلي البني المحروق)
  const themeVars = darkMode
    ? {
        "--bg-main": "#1C130E",
        "--bg-card": "#2A1D17",
        "--text-quran": "#EFE6D5",
        "--accent": "#C89B6E",
        "--border": "#3D2B22"
      }
    : {
        "--bg-main": "#F7F3E8",
        "--bg-card": "#EFE9D9",
        "--text-quran": "#2C1E16",
        "--accent": "#8C5A32",
        "--border": "#DFD5C0"
      };

  return (
    <div
      dir="rtl"
      style={themeVars}
      className="min-h-screen w-full select-none transition-colors duration-200 bg-[var(--bg-main)] text-[var(--text-quran)] font-sans"
    >
      {/* تضمين الخطوط القياسية: خط مجمع الملك فهد للرسم العثماني (KFGQPC Uthmanic Script HAFS) + خط الواجهة العربية */}
      <style>{`
        /* خط الواجهة العام: Noto Naskh Arabic (كل نصوص التطبيق خارج آيات القرآن) */
        @import url('https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;500;600;700&family=Amiri+Quran&display=swap');

        /* الخط العثماني (KFGQPC Uthmanic Script HAFS) — يُستعمل فقط داخل .quran-fixed-text
           لعرض نصّ الآيات نفسه، ولا يظهر أبداً بأي نصّ واجهةٍ آخر. رابطٌ صحيحٌ ومُتحقَّقٌ
           من مستودع mustafa0x/qpc-fonts (راجع README الرسمي للمستودع). */
        @font-face {
          font-family: 'KFGQPC Uthmanic Script HAFS';
          src: url('https://raw.githubusercontent.com/mustafa0x/qpc-fonts/f93bf5f3/various-woff2/UthmanicHafs1%20Ver09.woff2') format('woff2');
          font-weight: normal;
          font-style: normal;
          font-display: swap;
        }

        body {
          font-family: 'Noto Naskh Arabic', 'Tajawal', system-ui, -apple-system, sans-serif;
          background-color: var(--bg-main);
          color: var(--text-quran);
          margin: 0;
          padding: 0;
          overflow-x: hidden;
        }

        /* النص القرآني بحجم قياسي ثابت لا يتغير أبداً مهما طال المقطع أو قصر.
           الخط العثماني مقصورٌ على هذا الصنف فقط — أي نصّ آياتٍ قرآنية، لا غيره. */
        .quran-fixed-text {
          font-family: 'KFGQPC Uthmanic Script HAFS', 'Amiri Quran', 'Traditional Arabic', serif;
          font-size: 1.5rem !important;
          line-height: 2.3 !important;
          color: var(--text-quran);
          /* محاذاةٌ للوسط لا تبريرٌ قسريٌّ — التبرير كان يمدّد المسافات بين الكلمات بشكلٍ
             غير منضبطٍ (خصوصاً بالأسطر القصيرة)، فيتشوّه شكل النصّ القرآنيّ. */
          text-align: center;
          direction: rtl;
          word-spacing: 0.02em;
        }

        /* البسملة: سطرٌ مستقلٌّ مُمركزٌ قبل أوّل آيةٍ من كلّ سورةٍ، لا دمجٌ بسطر الآية نفسها */
        .quran-basmala {
          display: block;
          text-align: center;
          margin-bottom: 0.75rem;
          font-size: 1.4rem;
        }

        .custom-scroll::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scroll::-webkit-scrollbar-thumb {
          background: var(--border);
          border-radius: 9999px;
        }

        /* دخولٌ وخروجٌ هادئان للتنبيه (Toast) — انزلاقٌ وتلاشٍ خفيفان بالاتّجاهين،
           لا ارتدادٌ لافتٌ عند الظهور ولا اختفاءٌ فجائيٌّ بلا أثرٍ عند الزوال. */
        @keyframes toastSlideIn {
          from { opacity: 0; transform: translate(-50%, -8px); }
          to { opacity: 1; transform: translate(-50%, 0); }
        }
        @keyframes toastSlideOut {
          from { opacity: 1; transform: translate(-50%, 0); }
          to { opacity: 0; transform: translate(-50%, -8px); }
        }
        .toast-enter {
          animation: toastSlideIn 0.22s ease-out forwards;
        }
        .toast-leave {
          animation: toastSlideOut 0.25s ease-in forwards;
        }
      `}</style>

      {/* إشعار Toast عائم */}
      {toast && (
        <div
          className={`${
            toast.leaving ? "toast-leave" : "toast-enter"
          } fixed top-4 left-1/2 px-4 py-2.5 rounded-xl shadow-lg border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-quran)] flex items-center gap-2 text-sm font-bold z-50`}
        >
          <span>{toast.message}</span>
        </div>
      )}

      {/* ==========================================
          الشاشة (ب): شاشة عرض ومراجعة المقطع (التقسيم الثابت 100dvh)
          ========================================== */}
      {activeScreen === "review" && activeSection ? (
        <div
          className="w-full flex flex-col overflow-hidden bg-[var(--bg-main)]"
          style={{ height: "100dvh", maxHeight: "100dvh" }}
        >
          {/* ===== شريط التنقّل — Apple Navigation Bar: زجاجيّ خفيف، مضغوطٌ ٤٤px، يضمّ حالة الإتقان ===== */}
          <header
            className="relative z-20 flex w-full shrink-0 items-center justify-between gap-1.5 border-b border-[var(--border)] px-2 backdrop-blur-xl"
            style={{
              height: 44,
              backgroundColor: "color-mix(in srgb, var(--bg-card) 82%, transparent)",
            }}
          >
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setActiveScreen("home");
              }}
              className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--bg-main)] pl-2.5 pr-2 text-[12.5px] font-semibold text-[var(--accent)] transition active:scale-[0.97]"
            >
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>رجوع</span>
            </button>

            {/* حالة الإتقان: ثلاث نقاط لونيّة مدمجةٌ بالهيدر (لا إيموجي) */}
            <div className="flex h-8 shrink-0 items-center gap-0.5 rounded-full bg-[var(--bg-main)] p-1">
              {[
                { key: "mastered", dot: "bg-emerald-500", title: "متقن" },
                { key: "medium", dot: "bg-amber-400", title: "متوسط" },
                { key: "review", dot: "bg-rose-500", title: "يحتاج مراجعة" },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => handleChangeStatus(activeSection.id, st.key)}
                  title={st.title}
                  aria-label={st.title}
                  aria-pressed={activeSection.status === st.key}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition ${
                    activeSection.status === st.key
                      ? "bg-[var(--bg-card)] shadow-[0_1px_3px_rgba(0,0,0,0.14)]"
                      : "opacity-55"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                </button>
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleShareSection(activeSection)}
                aria-label="مشاركة المقطع"
                title="مشاركة المقطع"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-main)] text-[var(--accent)] transition active:scale-[0.97]"
              >
                <Share2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !darkMode;
                  setDarkMode(next);
                  try {
                    localStorage.setItem("mihrab_theme", next ? "dark" : "light");
                  } catch {}
                }}
                aria-label="تبديل مظهر العرض"
                title="تبديل مظهر العرض"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-main)] text-[var(--accent)] transition active:scale-[0.97]"
              >
                {darkMode ? (
                  <Sun className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </header>

          {/* ===== مبدّل الركعتين — iOS Segmented Control (صفٌّ مستقلٌّ مضغوط) ===== */}
          <div className="flex w-full shrink-0 items-center px-2 py-1">
            <div
              role="tablist"
              aria-label="تبديل الركعة"
              className="relative flex h-8 w-full items-center rounded-[11px] p-1"
              style={{ backgroundColor: "color-mix(in srgb, var(--accent) 9%, var(--bg-main))" }}
            >
              {/* المؤشّر المنزلق — يتحرّك بانسيابٍ بدل تبديل ألوان الزوجين */}
              <span
                aria-hidden
                className="absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-[8px] bg-[var(--bg-card)] transition-all duration-300 ease-out"
                style={{
                  insetInlineStart: focusedRaka === 1 ? "4px" : "50%",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
                }}
              />
              {[
                { num: 1, label: "الأولى", data: activeSection.raka1 },
                { num: 2, label: "الثانية", data: activeSection.raka2 },
              ].map((seg) => {
                const isActive = focusedRaka === seg.num;
                return (
                  <button
                    key={seg.num}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFocusedRaka(seg.num)}
                    className={`relative z-10 flex h-full flex-1 items-center justify-center gap-1 rounded-[8px] text-[11.5px] transition-colors duration-200 ${
                      isActive
                        ? "font-semibold text-[var(--text-quran)]"
                        : "font-medium text-[var(--text-quran)]/55"
                    }`}
                  >
                    <span>{seg.label}</span>
                    <span className="opacity-60" aria-hidden>·</span>
                    <span className="truncate">{getSurahName(seg.data.surah)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ===== صفحة المصحف الحقيقيّة — عرضٌ حافّةً-إلى-حافّة، بلا بطاقةٍ أو إطار ===== */}
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden px-1">
            {[
              { num: 1, data: activeSection.raka1 },
              { num: 2, data: activeSection.raka2 },
            ]
              .filter((r) => r.num === focusedRaka)
              .map((raka) => {
                const isRakaPlaying =
                  playingState.isPlaying &&
                  playingState.raka === raka.num &&
                  playingState.mode === "raka";
                const ayahCount = Math.max(1, raka.data.endAyah - raka.data.startAyah + 1);
                const playingAyah =
                  playingState.isPlaying && playingState.raka === raka.num
                    ? playingState.ayah
                    : null;

                return (
                  <div key={raka.num} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    {/* شريط معلومات نحيفٌ ٢٨px فقط: السورة والآيات والوقت — بلا أزرار تحكّمٍ
                        (الاستماع والقارئ انتقلا للشريط السفليّ ليوفّرا مساحةً لصفحة المصحف) */}
                    <div className="flex h-7 shrink-0 items-center gap-1.5 px-1.5">
                      <p className="min-w-0 flex-1 truncate text-[12px] font-semibold leading-tight">
                        سورة {getSurahName(raka.data.surah)}
                        <span className="mx-1 font-normal opacity-45">·</span>
                        <span className="font-medium opacity-60">
                          {toArabicDigits(raka.data.startAyah)}–{toArabicDigits(raka.data.endAyah)}
                        </span>
                      </p>
                      <span className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-main)] px-2 py-0.5 text-[10px] font-semibold opacity-70">
                        <Clock className="h-2.5 w-2.5" strokeWidth={1.75} />
                        <span className="whitespace-nowrap">
                          ~{toArabicDigits(raka.data.estMinutes || 1)} د
                        </span>
                      </span>
                    </div>

                    {/* صفحة المصحف SVG مع تعتيم ما خارج المقطع — تملأ كل الارتفاع المتبقّي */}
                    <SectionMushaf
                      surah={raka.data.surah}
                      startAyah={raka.data.startAyah}
                      endAyah={raka.data.endAyah}
                      playingAyah={playingAyah}
                      onAyahTap={(ayah) =>
                        playSingleAyah(raka.num, raka.data.surah, ayah, false)
                      }
                    />
                  </div>
                );
              })}
          </main>

          {/* ===== تنبيه الوقف/المتشابهات (إن وُجد) + الزرّ الرئيسيّ — مدمجان أسفل الشاشة ===== */}
          <footer className="w-full shrink-0 px-2 pt-1 pb-2">
            {(() => {
              const currentRaka = focusedRaka === 1 ? activeSection.raka1 : activeSection.raka2;
              if (!currentRaka?.notes) return null;
              return (
                <div
                  className="mb-1.5 flex items-start gap-2 rounded-[12px] border px-2.5 py-1.5"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--accent) 7%, transparent)",
                    borderColor: "color-mix(in srgb, var(--accent) 16%, transparent)",
                  }}
                >
                  <Lightbulb
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                    strokeWidth={1.75}
                  />
                  <p className="text-[11.5px] font-medium leading-snug opacity-90">
                    {currentRaka.notes}
                  </p>
                </div>
              );
            })()}

            {/* صفّ الإجراءات السفليّ: اعتماد مقطع اليوم (عريض) + اختيار القارئ + استماع —
                نُقلا هنا من الشريط العلويّ فوق الآيات لتفريغ أقصى مساحةٍ ممكنةٍ لصفحة المصحف. */}
            <div className="flex w-full items-stretch gap-2">
              <button
                type="button"
                onClick={() => handleToggleTodayPick(activeSection)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-[14px] text-[14px] font-semibold transition active:scale-[0.98] ${
                  activeSection.todayPickDate === getTodayISO()
                    ? "bg-emerald-600 text-white"
                    : "bg-[var(--accent)] text-white"
                }`}
                style={{ height: 52 }}
              >
                <CheckCircle2 className="h-5 w-5 shrink-0" strokeWidth={1.75} />
                <span className="truncate text-center">
                  {activeSection.todayPickDate === getTodayISO()
                    ? "تمّ اعتماد مقطع اليوم"
                    : `اعتماد مقطع اليوم (صلاة ${getPrayerLabel(activeSection.prayer)})`}
                </span>
              </button>

              {/* اختيار القارئ: أيقونة نظيفة فوق قائمةٍ أصليّة مخفيّة (لا إيموجي) */}
              <div
                className="relative flex shrink-0 items-center justify-center rounded-full bg-[var(--bg-main)] text-[var(--accent)]"
                style={{ height: 52, width: 52 }}
              >
                <Mic className="h-4.5 w-4.5" strokeWidth={1.75} />
                <select
                  aria-label="اختيار القارئ"
                  value={reciter}
                  onChange={(e) => {
                    setReciter(e.target.value);
                    try {
                      localStorage.setItem("mihrab_reciter", e.target.value);
                    } catch {}
                    stopAudio();
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {RECITERS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* استماع للركعة المعروضة حاليّاً — يفتح مشغّل «الآن يُشغَّل» العائم */}
              <button
                type="button"
                onClick={() => {
                  const currentRakaData = focusedRaka === 1 ? activeSection.raka1 : activeSection.raka2;
                  playFullRaka(focusedRaka, currentRakaData);
                }}
                className={`flex shrink-0 items-center justify-center rounded-full transition active:scale-[0.97] ${
                  playingState.isPlaying && playingState.raka === focusedRaka
                    ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                    : "bg-[var(--accent)] text-white"
                }`}
                style={{ height: 52, width: 52 }}
                aria-label="استماع"
              >
                {playingState.isPlaying && playingState.raka === focusedRaka ? (
                  <Pause className="h-4.5 w-4.5" strokeWidth={2} />
                ) : (
                  <Play className="h-4.5 w-4.5" strokeWidth={2} />
                )}
              </button>
            </div>
          </footer>

          {/* مشغّل «الآن يُشغَّل» العائم — يبقى ظاهراً طالما هناك جلسةٌ نشطةٌ لهذي الركعة،
              سواءٌ كانت تُشغَّل الآن أو مُوقَفةً مؤقّتاً (زرّ الإيقاف لا يُغلق النافذة؛
              الإغلاق الحقيقيّ عبر زرّ ✕ فقط الذي يستدعي stopAudio). */}
          <NowPlayingBar
            visible={playingState.mode === "raka" && playingState.raka === focusedRaka}
            title={`سورة ${getSurahName(playingState.surah)} · آية ${toArabicDigits(playingState.ayah || 1)}`}
            reciterName={currentReciter.name}
            reciters={RECITERS}
            currentReciterId={reciter}
            onPickReciter={(id) => {
              setReciter(id);
              try {
                localStorage.setItem("mihrab_reciter", id);
              } catch {}
            }}
            isPlaying={playingState.isPlaying}
            onTogglePlay={togglePlayPause}
            onPrev={() => stepAyah(-1)}
            onNext={() => stepAyah(1)}
            canPrev={
              playingState.mode === "raka" &&
              activeSection &&
              playingState.ayah >
                (playingState.raka === 1 ? activeSection.raka1 : activeSection.raka2)?.startAyah
            }
            canNext={
              playingState.mode === "raka" &&
              activeSection &&
              playingState.ayah <
                (playingState.raka === 1 ? activeSection.raka1 : activeSection.raka2)?.endAyah
            }
            repeatOne={playingState.repeatOne}
            onToggleRepeat={toggleRepeatOne}
            onClose={stopAudio}
          />
        </div>
      ) : (
        /* ==========================================
           الهيكل العام للشاشات (الرئيسية، السجل اليومي، الإعدادات)
           ========================================== */
        <div className="max-w-4xl mx-auto min-h-screen flex flex-col px-3 sm:px-6 pb-24">
          {/* الهيدر الرئيسي لمحراب */}
          <header className="py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">محراب</h1>
                </div>
                <p className="text-xs opacity-75 mt-0.5">{getFormattedHijri()}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* زر إضافة مقطع جديد — ارتفاعٌ وتصميمٌ مطابقان لزر الوضع الليلي بجانبه */}
              <button
                type="button"
                onClick={() => {
                  setEditingSection(null);
                  setShowAddModal(true);
                }}
                className="flex items-center gap-1.5 h-11 px-4 rounded-xl bg-[var(--accent)] text-white text-xs sm:text-sm font-bold shadow-sm hover:opacity-95 transition"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة مقطع</span>
              </button>

              {/* زر الوضع النهاري / الليلي */}
              <button
                type="button"
                onClick={() => {
                  const next = !darkMode;
                  setDarkMode(next);
                  try {
                    localStorage.setItem("mihrab_theme", next ? "dark" : "light");
                  } catch {}
                }}
                aria-label="تبديل الثيم"
                className="flex items-center justify-center h-11 w-11 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] text-[var(--accent)] hover:opacity-80 transition"
              >
                {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            </div>
          </header>

          {/* ==========================================
              الشاشة (أ): الشاشة الرئيسية (قائمة المقاطع)
              ========================================== */}
          {activeScreen === "home" && (
            <div className="flex-1 flex flex-col mt-4 gap-4">
              {/* بطاقة المصحف الكامل — تفتح قارئ الصفحات الأصليّة (مصحف المدينة) */}
              <button
                type="button"
                onClick={() => setShowMushaf(true)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] hover:opacity-90 active:scale-[0.99] transition text-right"
              >
                <div className="min-w-0">
                  <p className="text-base font-extrabold">📖 المصحف الكامل</p>
                  <p className="text-xs opacity-65">٦٠٤ صفحة بتخطيط مصحف المدينة</p>
                </div>
                <ChevronLeft className="w-5 h-5 shrink-0 text-[var(--accent)]" />
              </button>

              {/* 1. شريط التبويبات العلوي الثابت: 3 أقسام فقط [المغرب] - [العشاء] - [الفجر] */}
              <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
                {[
                  { id: "maghrib", label: "المغرب", desc: "طوال وقصار المفصل" },
                  { id: "isha", label: "العشاء", desc: "أوساط المفصل" },
                  { id: "fajr", label: "الفجر", desc: "طوال المفصل والسبع" }
                ].map((tab) => {
                  const count = sections.filter((s) => s.prayer === tab.id).length;
                  const active = selectedPrayer === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSelectedPrayer(tab.id)}
                      className={`py-2.5 px-3 rounded-xl font-extrabold text-sm sm:text-base transition flex flex-col items-center justify-center gap-0.5 ${
                        active
                          ? "bg-[var(--accent)] text-white shadow-sm"
                          : "hover:bg-[var(--bg-main)]/60 text-[var(--text-quran)]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>صلاة {tab.label}</span>
                        <span
                          className={`text-xs px-1.5 py-0.2 rounded-full ${
                            active ? "bg-white/20 text-white" : "bg-[var(--bg-main)] text-[var(--accent)]"
                          }`}
                        >
                          {toArabicDigits(count)}
                        </span>
                      </div>
                      <span className={`text-[10px] font-normal hidden sm:inline ${active ? "text-white/85" : "opacity-65"}`}>
                        {tab.desc}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 2. شريط الفلترة السريع حسب الإتقان + زر [🎲 اقترح لي مقطعاً] — بنفس عرض شريط الرقاقات بالضبط */}
              <div className="flex flex-col gap-2">
                {/* أساس كلّ رقاقةٍ = عرض محتواها الطبيعيّ (basis-auto)، ثمّ تنمو جميعها بالتساوي
                    (flex-grow:1) لتبتلع الفراغ الزائد — فتبقى الفروقات الطبيعية بينها (الكل أصغر
                    من يحتاج مراجعة) لكن يمين أول رقاقةٍ ويسار آخرها يُطابقان حدّي زرّ الاقتراح
                    تحتها بالضبط، وفراغٌ ثابتٌ صغيرٌ (gap-2) بين كلٍّ منها لا فراغاتٌ متضخّمة. */}
                <div className="flex items-stretch gap-1.5">
                  {[
                    { id: "all", label: "الكل" },
                    { id: "mastered", label: "🟢 متقن" },
                    { id: "medium", label: "🟡 متوسط" },
                    { id: "review", label: "🔴 يحتاج مراجعة" }
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`grow shrink-0 basis-auto px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold border transition whitespace-nowrap flex items-center justify-center ${
                        statusFilter === f.id
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                          : "border-[var(--border)] bg-[var(--bg-card)] hover:opacity-90"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleSuggestSection}
                  className="w-full px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold border border-[var(--accent)] bg-[var(--bg-card)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>🎲 اقترح لي مقطعاً</span>
                </button>
              </div>

              {/* 3. قائمة البطاقات */}
              {filteredAndSortedSections.length === 0 ? (
                <div className="my-8 p-8 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-card)]/50 text-center">
                  <p className="text-base font-bold mb-2">لا توجد مقاطع مطابقة لهذا التصنيف</p>
                  <p className="text-xs opacity-75 mb-4">يمكنك إضافة مقطع جديد لصلاة {getPrayerLabel(selectedPrayer)} أو تغيير فلتر الإتقان.</p>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(true)}
                    className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
                  >
                    + إضافة مقطع جديد
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {filteredAndSortedSections.map((sec, idx) => {
                    const badge = getStatusBadge(sec.status);
                    const totalMins =
                      Number(sec.raka1.estMinutes || 1) + Number(sec.raka2.estMinutes || 1);

                    return (
                      <div
                        key={sec.id}
                        onClick={() => {
                          setActiveSectionId(sec.id);
                          setActiveScreen("review");
                        }}
                        className="group cursor-pointer rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 hover:border-[var(--accent)] transition-all shadow-sm hover:shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex-1 space-y-2">
                          {/* شارة الأولوية والإتقان والوقت */}
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-extrabold px-2 py-0.5 rounded-md bg-[var(--bg-main)] border border-[var(--border)] text-[var(--accent)]">
                              #{toArabicDigits(idx + 1)}
                            </span>
                            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${badge.bg}`}>
                              {badge.icon} {badge.label}
                            </span>
                            <span className="text-xs flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--bg-main)]">
                              <Clock className="w-3 h-3 text-[var(--accent)]" />
                              <span>{toArabicDigits(totalMins)} دقائق</span>
                            </span>
                            <span className="mr-auto flex items-center gap-1.5">
                              {sec.todayPickDate === getTodayISO() && (
                                <span
                                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                                    darkMode
                                      ? "bg-emerald-950/70 text-emerald-300 border-emerald-800/60"
                                      : "bg-emerald-100/90 text-emerald-800 border-emerald-300"
                                  }`}
                                >
                                  ✅
                                </span>
                              )}
                              <span className="text-xs font-bold text-[var(--accent)]">
                                • {formatLastRecited(sec.lastRecitedAt)}
                              </span>
                            </span>
                          </div>

                          {/* تفاصيل الركعتين */}
                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <div className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border)]">
                              <div className="text-xs opacity-75 font-bold mb-0.5">الركعة الأولى:</div>
                              <div className="text-sm sm:text-base font-extrabold">
                                سورة {getSurahName(sec.raka1.surah)}{" "}
                                <span className="text-xs font-normal opacity-85">
                                  ({toArabicDigits(sec.raka1.startAyah)} - {toArabicDigits(sec.raka1.endAyah)})
                                </span>
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border)]">
                              <div className="text-xs opacity-75 font-bold mb-0.5">الركعة الثانية:</div>
                              <div className="text-sm sm:text-base font-extrabold">
                                سورة {getSurahName(sec.raka2.surah)}{" "}
                                <span className="text-xs font-normal opacity-85">
                                  ({toArabicDigits(sec.raka2.startAyah)} - {toArabicDigits(sec.raka2.endAyah)})
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* أزرار الإجراءات السريعة على البطاقة */}
                        <div className="flex sm:flex-col items-center justify-end gap-2 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-[var(--border)]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveSectionId(sec.id);
                              setActiveScreen("review");
                            }}
                            className="flex-1 sm:w-full h-11 px-3.5 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <BookOpen className="w-4 h-4" />
                            <span>فتح المحراب</span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleShareSection(sec);
                              }}
                              title="مشاركة المقطع"
                              className="flex items-center justify-center h-11 w-11 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] hover:border-[var(--accent)]"
                            >
                              <Share2 className="w-5 h-5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingSection(sec);
                                setShowAddModal(true);
                              }}
                              title="تعديل المقطع"
                              className="flex items-center justify-center h-11 w-11 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] hover:border-[var(--accent)]"
                            >
                              <Edit3 className="w-5 h-5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteSection(sec);
                              }}
                              title="حذف المقطع"
                              className="flex items-center justify-center h-11 w-11 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] text-rose-600 hover:border-rose-500"
                            >
                              <Trash2 className="w-5 h-5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==========================================
              الشاشة (ج): شاشة السجل اليومي (الأرشيف Timeline)
              ========================================== */}
          {activeScreen === "history" && (
            <div className="flex-1 flex flex-col mt-4 gap-4">
              <div className="p-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-extrabold">سجل التلاوات اليومي (الأرشيف)</h2>
                  <p className="text-xs opacity-75 mt-0.5">
                    مرتب زمنياً بالتاريخ الهجري والميلادي — اضغط على أي صلاة لفتح المقطع الذي قرأته ومراجعته.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-xl bg-[var(--bg-main)] border border-[var(--border)] text-xs font-extrabold text-[var(--accent)]">
                  {toArabicDigits(history.length)} تلاوة معتمدة
                </span>
              </div>

              {history.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-card)]/40 text-center">
                  <p className="font-bold">لم يتم اعتماد أي تلاوة في السجل بعد</p>
                  <p className="text-xs opacity-75 mt-1">عند فتح أي مقطع والضغط على «✅ اعتمد مقطع اليوم» سيظهر هنا تلقائياً.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {Object.entries(
                    history.reduce((acc, item) => {
                      const key = item.dateISO;
                      if (!acc[key]) acc[key] = { dateISO: item.dateISO, dateHijri: item.dateHijri, items: [] };
                      acc[key].items.push(item);
                      return acc;
                    }, {})
                  )
                    .sort(([dateA], [dateB]) => (dateA < dateB ? 1 : -1))
                    .map(([dateKey, group]) => {
                      const isToday = dateKey === getTodayISO();
                      return (
                        <div
                          key={dateKey}
                          className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" />
                              <span className="font-extrabold text-sm sm:text-base">
                                {isToday ? "اليوم — " : ""}
                                {group.dateHijri}
                              </span>
                            </div>
                            <span className="text-xs font-mono opacity-75">{group.dateISO}</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {group.items.map((hItem) => {
                              const sec = sections.find((s) => s.id === hItem.sectionId);
                              return (
                                <button
                                  key={hItem.id}
                                  type="button"
                                  onClick={() => {
                                    if (sec) {
                                      setActiveSectionId(sec.id);
                                      setActiveScreen("review");
                                    } else {
                                      showToast("هذا المقطع تم حذفه من القائمة", "error");
                                    }
                                  }}
                                  className="text-right p-3 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] hover:border-[var(--accent)] transition flex items-center justify-between gap-2"
                                >
                                  <div>
                                    <span className="inline-block text-xs font-extrabold px-2 py-0.5 rounded bg-[var(--accent)] text-white mb-1">
                                      صلاة {getPrayerLabel(hItem.prayer)}
                                    </span>
                                    {sec ? (
                                      <div className="text-xs sm:text-sm font-bold">
                                        سورة {getSurahName(sec.raka1.surah)} ({toArabicDigits(sec.raka1.startAyah)}-{toArabicDigits(sec.raka1.endAyah)}) + سورة {getSurahName(sec.raka2.surah)} ({toArabicDigits(sec.raka2.startAyah)}-{toArabicDigits(sec.raka2.endAyah)})
                                      </div>
                                    ) : (
                                      <div className="text-xs opacity-60">مقطع محذوف</div>
                                    )}
                                  </div>
                                  <ChevronLeft className="w-4 h-4 text-[var(--accent)] shrink-0" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* ==========================================
              شاشة الإعدادات والنسخ الاحتياطي المحلي (Local-First Settings)
              ========================================== */}
          {activeScreen === "settings" && (
            <div className="flex-1 flex flex-col mt-4 gap-4">
              {/* بطاقة حالة النظام المحلي وعدم انطفاء الشاشة */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 space-y-4">
                <h2 className="text-lg font-extrabold flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
                  <span>إعدادات المحراب والاستقلالية (Local-First PWA)</span>
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-main)]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold opacity-75">عدم إطفاء الشاشة</span>
                      <span
                        className={`text-xs font-extrabold ${
                          wakeLockStatus === "active" ? "text-emerald-600" : "text-amber-600"
                        }`}
                      >
                        {wakeLockStatus === "active"
                          ? "مفعّلة فعلياً"
                          : wakeLockStatus === "unsupported"
                          ? "غير مدعومة بالمتصفح"
                          : wakeLockStatus === "blocked"
                          ? "تعذّر تفعيلها"
                          : "قيد التفعيل…"}
                      </span>
                    </div>
                    <p className="text-xs opacity-80">
                      Screen Wake Lock API — تُفعَّل تلقائياً عند فتح التطبيق، وتُعرض حالتها الحقيقية هنا بصدقٍ.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-main)]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold opacity-75">قاعدة البيانات</span>
                      <Database className="w-4 h-4 text-[var(--accent)]" />
                    </div>
                    <p className="text-xs opacity-80">
                      IndexedDB (Dexie Schema) محفوظة داخل متصفح جهازك للأبد بدون خادم خارجي.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-main)]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold opacity-75">حماية بيانات iOS</span>
                      <span className="text-xs font-bold text-[var(--accent)]">
                        {storagePersisted ? "مستدامة ✓" : "نشطة"}
                      </span>
                    </div>
                    <p className="text-xs opacity-80">
                      تم تفعيل <code className="font-mono">navigator.storage.persist()</code> لمنع الحذف التلقائي.
                    </p>
                  </div>
                </div>
              </div>

              {/* النسخ الاحتياطي المحلي (تصدير واستيراد JSON) */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 space-y-4">
                <h3 className="text-base font-extrabold">النسخ الاحتياطي المحلي (JSON Backup)</h3>
                <p className="text-xs opacity-80">
                  احفظ تعبك ومقاطعك وسجل تلاواتك في ملف JSON محلي لنقله إلى جوال آخر في أي وقت بدون الحاجة لأي حساب سحابي.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="px-4 py-2.5 rounded-xl bg-[var(--accent)] text-white text-sm font-bold flex items-center gap-2 shadow-sm hover:opacity-95"
                  >
                    <Download className="w-4 h-4" />
                    <span>تصدير بيانات الإمام (JSON)</span>
                  </button>

                  <label className="cursor-pointer px-4 py-2.5 rounded-xl border-2 border-[var(--accent)] text-[var(--accent)] text-sm font-bold flex items-center gap-2 hover:bg-[var(--accent)] hover:text-white transition">
                    <Upload className="w-4 h-4" />
                    <span>استيراد ملف نسخة احتياطية</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportBackup}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* اختيار القارئ الافتراضي */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 space-y-3">
                <h3 className="text-base font-extrabold flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-[var(--accent)]" />
                  <span>القارئ المعتمد للتلاوة الصوتية (EveryAyah CDN)</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {RECITERS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setReciter(r.id);
                        try {
                          localStorage.setItem("mihrab_reciter", r.id);
                        } catch {}
                        showToast(`تم اختيار القارئ: ${r.name}`);
                      }}
                      className={`p-3 rounded-xl border text-right text-sm font-bold flex items-center justify-between transition ${
                        reciter === r.id
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--border)] bg-[var(--bg-main)]"
                      }`}
                    >
                      <span>🎙️ {r.name}</span>
                      {reciter === r.id && <Check className="w-4 h-4" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* شريط التنقل السفلي الثابت للشاشات الثلاث */}
          <nav className="fixed bottom-0 right-0 left-0 z-40 border-t border-[var(--border)] bg-[var(--bg-card)]/95 backdrop-blur-md">
            <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-around">
              <button
                type="button"
                onClick={() => setActiveScreen("home")}
                className={`flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl font-bold text-xs transition ${
                  activeScreen === "home" ? "text-[var(--accent)] scale-105" : "opacity-65 hover:opacity-100"
                }`}
              >
                <BookOpen className="w-5 h-5" />
                <span>المقاطع</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveScreen("history")}
                className={`flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl font-bold text-xs transition ${
                  activeScreen === "history" ? "text-[var(--accent)] scale-105" : "opacity-65 hover:opacity-100"
                }`}
              >
                <History className="w-5 h-5" />
                <span>السجل اليومي</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveScreen("settings")}
                className={`flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl font-bold text-xs transition ${
                  activeScreen === "settings" ? "text-[var(--accent)] scale-105" : "opacity-65 hover:opacity-100"
                }`}
              >
                <Settings className="w-5 h-5" />
                <span>الإعدادات والنسخ</span>
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* ==========================================
          نافذة إضافة أو تعديل مقطع (Modal)
          ========================================== */}
      {showAddModal && (
        <SectionModal
          initialData={editingSection}
          defaultPrayer={selectedPrayer}
          onClose={() => setShowAddModal(false)}
          onSave={(savedObj) => {
            if (editingSection) {
              const updated = sections.map((s) => (s.id === editingSection.id ? savedObj : s));
              setSections(updated);
              syncDataToDB(updated, history);
              showToast("تم تحديث المقطع بنجاح");
            } else {
              const newSec = { ...savedObj, id: Date.now(), lastRecitedAt: 0 };
              const updated = [newSec, ...sections];
              setSections(updated);
              syncDataToDB(updated, history);
              showToast("تمت إضافة المقطع الجديد بنجاح");
            }
            setShowAddModal(false);
          }}
        />
      )}

      {/* ==========================================
          نافذة تأكيد الحذف — أمانٌ ضدّ حذف مقطعٍ بالخطأ
          ========================================== */}
      {confirmDeleteSection && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border-2 border-rose-500/40 bg-[var(--bg-card)] text-[var(--text-quran)] p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-600 shrink-0" />
              <h3 className="text-base font-extrabold">تأكيد حذف المقطع</h3>
            </div>
            <p className="text-sm opacity-85">
              سيُحذف مقطع صلاة {getPrayerLabel(confirmDeleteSection.prayer)}
              {" "}(سورة {getSurahName(confirmDeleteSection.raka1.surah)} + سورة {getSurahName(confirmDeleteSection.raka2.surah)})
              {" "}نهائياً ولا يمكن التراجع عن ذلك.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteSection(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] font-bold text-sm"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDeleteSection(confirmDeleteSection.id);
                  setConfirmDeleteSection(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold text-sm shadow-md hover:opacity-95"
              >
                حذف نهائياً
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تأكيد الاستيراد — الاستيراد يستبدل كل البيانات الحاليّة */}
      {pendingImport && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border-2 border-amber-500/40 bg-[var(--bg-card)] text-[var(--text-quran)] p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2">
              <Upload className="w-5 h-5 text-amber-600 shrink-0" />
              <h3 className="text-base font-extrabold">تأكيد استيراد النسخة الاحتياطية</h3>
            </div>
            <div className="text-sm opacity-85 space-y-1.5">
              <p>
                الملف يحتوي {toArabicDigits(pendingImport.sections.length)} مقطعاً و
                {toArabicDigits(pendingImport.history.length)} تلاوة في السجل.
              </p>
              {pendingImport.skippedHistory > 0 && (
                <p className="text-xs opacity-80">
                  ({toArabicDigits(pendingImport.skippedHistory)} سجل تالف سيُتجاهل)
                </p>
              )}
              <p className="font-bold text-rose-600">
                سيحلّ محلّ كل مقاطعك وسجلّك الحاليّين ({toArabicDigits(sections.length)} مقطعاً). يُنصح بتصدير نسخةٍ من بياناتك الحاليّة أولاً.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] font-bold text-sm"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={confirmImport}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white font-extrabold text-sm shadow-md hover:opacity-95"
              >
                استبدال واستيراد
              </button>
            </div>
          </div>
        </div>
      )}

      {/* قارئ المصحف الكامل — طبقةٌ كاملة (fixed inset-0 z-50) فوق أي شاشة */}
      {showMushaf && <MushafPage onClose={() => setShowMushaf(false)} />}
    </div>
  );
}

// ==========================================
// مكون نافذة إضافة / تعديل مقطع قرآني
// ==========================================
function SectionModal({ initialData, defaultPrayer, onClose, onSave }) {
  const [prayer, setPrayer] = useState(initialData?.prayer || defaultPrayer || "maghrib");
  const [status, setStatus] = useState(initialData?.status || "mastered");

  const [r1Surah, setR1Surah] = useState(initialData?.raka1?.surah || 93);
  const [r1Start, setR1Start] = useState(initialData?.raka1?.startAyah || 1);
  const [r1End, setR1End] = useState(initialData?.raka1?.endAyah || 11);
  const [r1Notes, setR1Notes] = useState(initialData?.raka1?.notes || "");

  const [r2Surah, setR2Surah] = useState(initialData?.raka2?.surah || 94);
  const [r2Start, setR2Start] = useState(initialData?.raka2?.startAyah || 1);
  const [r2End, setR2End] = useState(initialData?.raka2?.endAyah || 8);
  const [r2Notes, setR2Notes] = useState(initialData?.raka2?.notes || "");

  const [formError, setFormError] = useState(null);
  const r1Count = getSurahAyahCount(r1Surah);
  const r2Count = getSurahAyahCount(r2Surah);

  const handleSubmit = (e) => {
    e.preventDefault();
    const s1 = Number(r1Start);
    const e1 = Number(r1End);
    const s2 = Number(r2Start);
    const e2 = Number(r2End);
    const error =
      validateRaka({ surah: Number(r1Surah), startAyah: s1, endAyah: e1 }, "الركعة الأولى") ||
      validateRaka({ surah: Number(r2Surah), startAyah: s2, endAyah: e2 }, "الركعة الثانية");
    if (error) {
      setFormError(error);
      return;
    }

    const payload = {
      ...(initialData || {}),
      prayer,
      status,
      raka1: {
        surah: Number(r1Surah),
        startAyah: s1,
        endAyah: e1,
        notes: r1Notes.trim(),
        estMinutes: calculateEstMinutes(Number(r1Surah), s1, e1)
      },
      raka2: {
        surah: Number(r2Surah),
        startAyah: s2,
        endAyah: e2,
        notes: r2Notes.trim(),
        estMinutes: calculateEstMinutes(Number(r2Surah), s2, e2)
      }
    };
    onSave(payload);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl border-2 border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-quran)] p-5 shadow-2xl space-y-4 my-auto">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <h3 className="text-lg font-extrabold">
            {initialData ? "تعديل مقطع قرآني" : "إضافة مقطع جديد للمحراب"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-main)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 text-xs sm:text-sm">
          {/* الصلاة ومستوى الإتقان */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">الصلاة الجهرية:</label>
              <select
                value={prayer}
                onChange={(e) => setPrayer(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] font-bold"
              >
                <option value="maghrib">صلاة المغرب</option>
                <option value="isha">صلاة العشاء</option>
                <option value="fajr">صلاة الفجر</option>
              </select>
            </div>

            <div>
              <label className="block font-bold mb-1">مستوى الإتقان:</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] font-bold"
              >
                <option value="mastered">🟢 متقن</option>
                <option value="medium">🟡 متوسط</option>
                <option value="review">🔴 يحتاج مراجعة</option>
              </select>
            </div>
          </div>

          {/* الركعة الأولى */}
          <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] space-y-2.5">
            <div className="font-extrabold text-[var(--accent)]">بيانات الركعة الأولى</div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label className="block text-xs mb-1">السورة:</label>
                <select
                  value={r1Surah}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    setR1Surah(num);
                    const meta = SURAHS_META.find((m) => m.number === num);
                    setR1Start(1);
                    setR1End(meta ? Math.min(meta.ayahsCount, 15) : 5);
                    setFormError(null);
                  }}
                  className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] font-bold"
                >
                  {SURAHS_META.map((s) => (
                    <option key={s.number} value={s.number}>
                      {s.number}. سورة {s.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] opacity-65">عدد آياتها: {toArabicDigits(r1Count)}</p>
              </div>
              <div>
                <label className="block text-xs mb-1">من آية:</label>
                <input
                  type="number"
                  min="1"
                  max={r1Count || undefined}
                  value={r1Start}
                  onChange={(e) => {
                    setR1Start(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] font-bold"
                />
              </div>
              <div>
                <label className="block text-xs mb-1">إلى آية:</label>
                <input
                  type="number"
                  min="1"
                  max={r1Count || undefined}
                  value={r1End}
                  onChange={(e) => {
                    setR1End(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] font-bold"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs mb-1">ملاحظة المتشابهات / الوقف (اختياري):</label>
              <input
                type="text"
                value={r1Notes}
                onChange={(e) => setR1Notes(e.target.value)}
                placeholder="مثال: الانتباه للوقف اللازم أو متشابهات الآية..."
                className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]"
              />
            </div>
          </div>

          {/* الركعة الثانية */}
          <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] space-y-2.5">
            <div className="font-extrabold text-[var(--accent)]">بيانات الركعة الثانية</div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label className="block text-xs mb-1">السورة:</label>
                <select
                  value={r2Surah}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    setR2Surah(num);
                    const meta = SURAHS_META.find((m) => m.number === num);
                    setR2Start(1);
                    setR2End(meta ? Math.min(meta.ayahsCount, 15) : 5);
                    setFormError(null);
                  }}
                  className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] font-bold"
                >
                  {SURAHS_META.map((s) => (
                    <option key={s.number} value={s.number}>
                      {s.number}. سورة {s.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] opacity-65">عدد آياتها: {toArabicDigits(r2Count)}</p>
              </div>
              <div>
                <label className="block text-xs mb-1">من آية:</label>
                <input
                  type="number"
                  min="1"
                  max={r2Count || undefined}
                  value={r2Start}
                  onChange={(e) => {
                    setR2Start(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] font-bold"
                />
              </div>
              <div>
                <label className="block text-xs mb-1">إلى آية:</label>
                <input
                  type="number"
                  min="1"
                  max={r2Count || undefined}
                  value={r2End}
                  onChange={(e) => {
                    setR2End(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] font-bold"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs mb-1">ملاحظة المتشابهات / الوقف (اختياري):</label>
              <input
                type="text"
                value={r2Notes}
                onChange={(e) => setR2Notes(e.target.value)}
                placeholder="مثال: بيان الغنة أو موضع الوقف الحسن..."
                className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]"
              />
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-bold text-rose-600"
            >
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] font-bold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-[var(--accent)] text-white font-extrabold shadow-md"
            >
              حفظ المقطع في المحراب
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
