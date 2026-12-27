import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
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
  Lightbulb,
  MoreHorizontal,
  MoreVertical,
  Smartphone,
  ChevronRight,
  ChevronDown
} from 'lucide-react';

import SURAHS_META_FULL from './data/surahs-meta.json';
import AYAH_WORD_COUNTS from './data/ayah-word-counts.json';
import { createRakaPlayer } from './data/rakaPlayer';
import MushafPage from './components/MushafPage';
import SectionMushaf from './components/SectionMushaf';
import NowPlayingBar from './components/NowPlayingBar';
import Sheet from './components/Sheet';
import TafsirSheet from './components/TafsirSheet';
import { normalizeName } from './data/mushafData';
import {
  addRecitation,
  cancelToday,
  compareInDay,
  dateFromISO,
  editRecitation,
  isRecordedOn,
  newRecitationId,
  removeRecitation,
  shiftISO,
  toLocalISODate
} from './data/recitations';

// ==========================================
// 1. البيانات القرآنية: أسماء السور وعدد آياتها، وعدد كلمات كلّ آيةٍ لتقدير وقت التلاوة.
// نصّ الآيات نفسه يُعرض من صفحات المصحف (SVG) وملفّ public/data/mushaf-pages.json —
// لا نسخة ثانية منه داخل حزمة JS (كانت ١٫٤ ميغا تُحمَّل مع كل فتحٍ للتطبيق).
// ==========================================
const SURAHS_META = SURAHS_META_FULL;

// القراء المعتمدون — مصدرٌ مشتركٌ في src/data/reciters.js (يستعمله أيضاً المصحف الكامل).
import { RECITERS, DEFAULT_RECITER_ID, resolveReciterId } from './data/reciters';

const IDLE_PLAYBACK = { isPlaying: false, raka: null, surah: null, ayah: null, repeatOne: false, mode: null };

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

// تاريخ اليوم بالتوقيت المحلّيّ للجهاز (YYYY-MM-DD)، لا UTC — وإلّا تبدّل «مقطع اليوم» الساعة ٣ فجراً.
const getTodayISO = () => toLocalISODate(new Date());

/** عدد الأيام التقويميّة بين لحظةٍ سابقةٍ واليوم (بالتوقيت المحلّيّ، لا فارق ٢٤ ساعة). */
const calendarDaysAgo = (ts) => {
  const then = new Date(ts);
  const now = new Date();
  const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((startOf(now) - startOf(then)) / 86400000);
};

const getSurahName = (surahNum) => {
  const found = SURAHS_META.find((s) => s.number === Number(surahNum));
  return found ? found.name : `سورة رقم ${surahNum}`;
};

/** «البقرة (١–٥) + آل عمران (١–٩)»، أو null لمقطعٍ محذوف. \u2060 يمنع انكسار السطر داخل مدى الآيات. */
const describeSection = (sec) =>
  sec
    ? [sec.raka1, sec.raka2]
        .map((r) => `${getSurahName(r.surah)} (${toArabicDigits(r.startAyah)}\u2060–\u2060${toArabicDigits(r.endAyah)})`)
        .join(" + ")
    : null;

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

// حساب الوقت التقريبي للتلاوة بناءً على عدد الكلمات (متوسط الترتيل ~ 60 كلمة/دقيقة).
// AYAH_WORD_COUNTS[سورة-١][آية-١] = عدد كلمات الآية (مولَّدٌ من نصّ المصحف العثمانيّ).
const calculateEstMinutes = (surahNum, startAyah, endAyah) => {
  const counts = AYAH_WORD_COUNTS[Number(surahNum) - 1] || [];
  let words = 0;
  for (let a = startAyah; a <= endAyah; a++) words += counts[a - 1] || 0;
  const mins = Math.max(0.5, Math.round((words / 60) * 2) / 2);
  return mins;
};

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

// علامةٌ تُرفع قبل الكتابة في IndexedDB وتُزال بعد اكتمالها: بقاؤها يعني أنّ نسخة localStorage هي الأحدث
// (أُغلق التطبيق أثناء الحفظ أو فشلت الكتابة)، فلا تُستبدل عند الفتح بنسخة IndexedDB الأقدم.
const PENDING_KEY = "mihrab_db_pending";

/** يحفظ الحالة كاملةً في المخزنَين (localStorage احتياطٌ إن تعذّرت IndexedDB). */
const persistAll = async (sections, history) => {
  const token = `${Date.now()}-${Math.random()}`;
  try {
    localStorage.setItem("mihrab_sections", JSON.stringify(sections));
    localStorage.setItem("mihrab_history", JSON.stringify(history));
    localStorage.setItem(PENDING_KEY, token);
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
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    // حفظٌ أحدث قد يكون جارياً — لا تُزال إلّا علامتنا.
    if (localStorage.getItem(PENDING_KEY) === token) localStorage.removeItem(PENDING_KEY);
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
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem("mihrab_theme") === "dark";
    } catch {
      return false;
    }
  });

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
  // raka: 1 | 2 — mode: 'single' | 'raka'
  const [playingState, setPlayingState] = useState(IDLE_PLAYBACK);
  const audioRef = useRef(null);

  // إظهار أزرار التلاوة الصوتيّة (يمكن إخفاؤها من الإعدادات لمن لا يستعملها).
  const [audioEnabled, setAudioEnabled] = useState(() => {
    try {
      return localStorage.getItem("mihrab_audio") !== "off";
    } catch {
      return true;
    }
  });
  // التفسير الميسّر من شاشة المراجعة: {surah, ayah} أو null.
  const [tafsirFor, setTafsirFor] = useState(null);

  // حالة عدم انطفاء الشاشة (مفعل تلقائياً دائماً)
  const [wakeLockAlwaysOn, setWakeLockAlwaysOn] = useState(true);
  // 'active' = Wake Lock API يعمل فعلياً | 'unsupported' = المتصفح لا يدعمه
  // | 'blocked' = مدعوم لكن فشل التفعيل (صلاحيات/حظر) — تُعرض بصدقٍ بالواجهة، لا نزيّف الحالة.
  const [wakeLockStatus, setWakeLockStatus] = useState("pending");
  const wakeLockSentinelRef = useRef(null);
  const keepAwakeIntervalRef = useRef(null);

  // استدامة التخزين (Persistent Storage)
  const [storagePersisted, setStoragePersisted] = useState(null); // null = لم يُحسَم بعد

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

  // قائمة إجراءات المقطع (Action Sheet) + عنوان الشريط العلويّ يظهر عند التمرير
  const [menuSection, setMenuSection] = useState(null);
  const [statusSheet, setStatusSheet] = useState(false);
  // السجل: قائمة «⋯» لتلاوة، ولوحة الإضافة/التعديل ({item: null} للإضافة)
  const [menuRecitation, setMenuRecitation] = useState(null);
  const [recitationForm, setRecitationForm] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // يظهر فورًا، ثم يدخل حالة "مغادرة" (leaving) قبل اختفائه الفعلي بمدّة أنيميشن الخروج
  // بالضبط (٢٥٠مل‌ث) — حتى يُرى تلاشيه خارجًا لا اختفاءً فجائيًّا بلا أثرٍ.
  const showToast = useCallback((message, type = "success", action = null) => {
    clearTimeout(toastLeaveTimerRef.current);
    clearTimeout(toastRemoveTimerRef.current);
    setToast({ message, type, action, leaving: false });
    // الرسالة الطويلة تبقى حتى تُقرأ، والتي فيها زرٌّ («تراجع») تبقى حتى يُلحق
    const readMs = action ? 6000 : Math.max(1500, message.length * 70);
    toastLeaveTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.message === message ? { ...prev, leaving: true } : prev));
    }, readMs);
    toastRemoveTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, readMs + 250);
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
        const savedReciter = localStorage.getItem("mihrab_reciter");
        setReciter(resolveReciterId(savedReciter));
      } catch {}

      // الأولويّة: IndexedDB ← نسخة localStorage ← أمثلةٌ تجريبيّةٌ (أوّل تشغيلٍ فقط).
      let lsSections = null;
      let lsHistory = null;
      let lsNewer = false;
      try {
        lsNewer = localStorage.getItem(PENDING_KEY) !== null;
        lsSections = parseStoredArray(localStorage.getItem("mihrab_sections"));
        lsHistory = parseStoredArray(localStorage.getItem("mihrab_history"));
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
      if (!(lsNewer && lsSections && lsHistory) && dbData && (dbData.sections.length > 0 || dbData.history.length > 0)) {
        nextSections = dbData.sections;
        nextHistory = dbData.history;
      } else if (lsSections !== null) {
        // بياناتٌ سبق حفظها (ولو قائمةً فارغةً عمداً) — تُحترم كما هي ولا تُستبدل بالأمثلة.
        nextSections = lsSections;
        nextHistory = lsHistory || [];
      } else {
        // أوّل استخدامٍ: يبدأ التطبيق بلا مقاطع، ويُضيف الإمام مقاطعه بنفسه.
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
      // إلّا إذا تعذّرت قراءة IndexedDB ولا نسخة لدينا: قد تكون فيها بياناتٌ، والكتابة الآن تمسحها.
      if (dbData || lsSections !== null) persistAll(nextSections, nextHistory);
    };
    loadData();
    return () => {
      mounted = false;
    };
  }, []);

  const syncDataToDB = useCallback((newSections, newHistory) => {
    persistAll(newSections, newHistory);
  }, []);

  /** يعتمد حالةً جديدةً للمقاطع والسجل معاً: في الواجهة وفي المخزنَين. */
  const commit = (next) => {
    setSections(next.sections);
    setHistory(next.history);
    syncDataToDB(next.sections, next.history);
  };

  const activeSection = useMemo(
    () => sections.find((s) => s.id === activeSectionId) || null,
    [sections, activeSectionId]
  );

  // ==========================================
  // 4. مشغل الصوتيات — EveryAyah: ملفٌّ صوتيٌّ لكل آيةٍ.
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

  // تشغيل الركعة كاملةً بلا فواصل بين الآيات: مشغّل Web Audio يجلب الآيات القادمة مسبقاً
  // ويجدولها على ساعة الصوت (src/data/rakaPlayer.js). أمّا الآية المفردة
  // فعلى عنصر <audio> عاديّ لأنّه لا سلسلة فيها.
  const rakaPlayerRef = useRef(null);
  const playerKindRef = useRef(null); // "web" = rakaPlayer | "html" = audioRef
  const getRakaPlayer = () => {
    if (!rakaPlayerRef.current) {
      rakaPlayerRef.current = createRakaPlayer({
        onAyah: (i) =>
          setPlayingState((prev) =>
            prev.mode === "raka" && playerKindRef.current === "web" && prev.startAyah != null
              ? { ...prev, ayah: prev.startAyah + i }
              : prev
          ),
        onEnd: () => stopAudio(),
        // انقطاع الشبكة: يبقى المشغّل واقفاً عند الآية التي تعذّرت، وزرّ التشغيل يعيد المحاولة منها.
        onStall: (i) => {
          showToast("انقطع الاتصال — اضغط تشغيل للمتابعة من نفس الآية", "error");
          setPlayingState((prev) =>
            prev.mode === "raka" && prev.startAyah != null
              ? { ...prev, ayah: prev.startAyah + i, isPlaying: false }
              : prev
          );
        },
        onInterrupted: () => setPlayingState((prev) => ({ ...prev, isPlaying: false }))
      });
    }
    return rakaPlayerRef.current;
  };

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
    }
    rakaPlayerRef.current?.stop();
    playerKindRef.current = null;
    setPlayingState(IDLE_PLAYBACK);
  }, []);

  // تكرارُ الآية الحاليّة — مرجعٌ (ref) لا حالة، لأنّه يُقرأ داخل onended بعد فترةٍ طويلةٍ،
  // فيحتاج أحدث قيمةٍ حقيقيّةً لا القيمة المحفوظة وقت إنشاء الإغلاق (closure) الأصليّ.
  const repeatOneRef = useRef(false);

  // عنصر الصوت العاديّ: أيّ خطأٍ في التحميل/الفكّ يظهر برمزه بدل صمتٍ تامّ.
  const createAudio = () => {
    const a = new Audio();
    a.onerror = () => {
      const code = a.error?.code ?? "؟";
      showToast(`تعذّر تشغيل الصوت (رمز الخطأ ${code}) — تأكد من الاتصال بالإنترنت`, "error");
      setPlayingState(IDLE_PLAYBACK);
    };
    // النظام قد يوقف الصوت من خارج التطبيق (مكالمة، سمّاعة، شاشة القفل) — الأزرار تتبع الحالة الفعليّة.
    a.onpause = () => {
      if (playerKindRef.current === "html" && a.paused && !a.ended)
        setPlayingState((prev) => ({ ...prev, isPlaying: false }));
    };
    a.onplaying = () => {
      if (playerKindRef.current === "html") setPlayingState((prev) => (prev.mode ? { ...prev, isPlaying: true } : prev));
    };
    return a;
  };

  const playHtmlAudio = () => {
    const a = audioRef.current;
    a.play().catch((e) => {
      if (e?.name === "AbortError") return; // استُبدل بتشغيلٍ أحدث أو أُوقف — ليس عطلاً
      showToast("تعذر تشغيل الصوت، تأكد من الاتصال بالإنترنت", "error");
      setPlayingState((prev) => ({ ...prev, isPlaying: false }));
    });
  };

  const playSingleAyah = useCallback((rakaNum, surahNum, ayahNum, repeat = false) => {
    if (!audioRef.current) {
      audioRef.current = createAudio();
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

    rakaPlayerRef.current?.stop();
    playerKindRef.current = "html";
    repeatOneRef.current = repeat;
    const url = getAyahAudioUrl(surahNum, ayahNum, currentReciter.id);
    audioRef.current.src = url;
    playHtmlAudio();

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

  const togglePlayPause = useCallback(() => {
    if (playingState.mode !== "raka") return;
    const player = getRakaPlayer();
    if (playingState.isPlaying) player.pause();
    else player.resume();
    setPlayingState((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
  }, [playingState.isPlaying, playingState.mode]);

  /**
   * يبدأ تلاوة الركعة بقارئٍ محدّدٍ من آيةٍ محدّدة.
   * paused: يُجهَّز دون تشغيل · repeat: يُبقي تكرار الآية (كلاهما لتبديل القارئ أثناء التلاوة).
   */
  const startRaka = (rakaNum, rakaObj, rec, { fromAyah = rakaObj.startAyah, paused = false, repeat = false } = {}) => {
    if (!audioRef.current) audioRef.current = createAudio();
    const audio = audioRef.current;
    rakaPlayerRef.current?.stop();
    audio.pause();
    audio.onended = null;

    playerKindRef.current = "web";
    repeatOneRef.current = repeat;
    const urls = [];
    for (let a = rakaObj.startAyah; a <= rakaObj.endAyah; a++) {
      urls.push(getAyahAudioUrl(rakaObj.surah, a, rec.id));
    }
    setPlayingState({
      isPlaying: !paused,
      raka: rakaNum,
      surah: rakaObj.surah,
      ayah: fromAyah,
      startAyah: rakaObj.startAyah,
      repeatOne: repeat,
      mode: "raka"
    });
    const player = getRakaPlayer();
    player.setRepeat(repeat);
    player.play(urls, fromAyah - rakaObj.startAyah, paused);
  };

  const playFullRaka = (rakaNum, rakaObj) => {
    // نفس الركعة: الموقوفة تُستأنف من موضعها، والجارية تُوقَف مؤقّتاً (لا إعادةٌ من البداية)
    if (playingState.mode === "raka" && playingState.raka === rakaNum) togglePlayPause();
    else startRaka(rakaNum, rakaObj, currentReciter);
  };

  const saveReciter = (id) => {
    setReciter(id);
    try {
      localStorage.setItem("mihrab_reciter", id);
    } catch {}
  };

  /** تبديل القارئ من المشغّل: يُكمل القارئ الجديد من نفس الآية، ويبقى الموقوف موقوفاً. */
  const switchReciter = (id) => {
    if (id === reciter) return;
    saveReciter(id);
    if (playingState.mode !== "raka" || !activeSection) return;
    startRaka(
      playingState.raka,
      playingState.raka === 1 ? activeSection.raka1 : activeSection.raka2,
      RECITERS.find((r) => r.id === id),
      { fromAyah: playingState.ayah, paused: !playingState.isPlaying, repeat: playingState.repeatOne }
    );
  };

  // تقديم/تأخير بالآية من مشغّل «الآن يُشغَّل» — ضمن حدود الركعة الحاليّة فقط.
  const stepAyah = useCallback((direction) => {
    if (playingState.ayah == null || playingState.mode !== "raka") return;
    if (playerKindRef.current !== "web" || !activeSection) return;
    const rakaData = playingState.raka === 1 ? activeSection.raka1 : activeSection.raka2;
    if (!rakaData) return;
    const nextAyah = playingState.ayah + direction;
    if (nextAyah < rakaData.startAyah || nextAyah > rakaData.endAyah) return;
    getRakaPlayer().jump(nextAyah - rakaData.startAyah);
    setPlayingState((prev) => ({ ...prev, ayah: nextAyah, isPlaying: true }));
  }, [playingState, activeSection]);

  const toggleRepeatOne = useCallback(() => {
    repeatOneRef.current = !repeatOneRef.current;
    rakaPlayerRef.current?.setRepeat(repeatOneRef.current);
    setPlayingState((prev) => ({ ...prev, repeatOne: repeatOneRef.current }));
  }, []);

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
    const today = getTodayISO();
    if (section.todayPickDate === today) {
      // إلغاء التحديد: تُحذف تلاوة اليوم من السجل ويرجع المقطع لترتيبه قبلها
      commit(cancelToday({ sections, history }, section.id, today));
      showToast("تم إلغاء تحديد مقطع اليوم");
      return;
    }

    // تحديدٌ جديد: يُثبَّت بأعلى القائمة ويتحوّل الزرّ أخضر، بلا خروجٍ من الصفحة
    const item = {
      id: newRecitationId(history),
      sectionId: section.id,
      prayer: section.prayer,
      dateISO: today,
      dateHijri: getFormattedHijri(new Date())
    };
    const next = addRecitation({ sections, history }, item, today);
    commit(isRecordedOn(history, section.id, today) ? { ...next, history } : next);
    showToast(`تمّ تحديد مقطع صلاة ${getPrayerLabel(section.prayer)} كمقطع اليوم`);
  };

  // ===== تحرير السجل (الحساب في data/recitations.js) =====
  /** حفظ لوحة التلاوة: إضافةٌ، أو تعديل اليوم والصلاة والمقطع. */
  const handleSaveRecitation = ({ dateISO, prayer, sectionId }) => {
    const today = getTodayISO();
    const editing = recitationForm?.item;
    if (dateISO > today || isRecordedOn(history, sectionId, dateISO, editing?.id)) return;
    const patch = {
      sectionId,
      prayer,
      dateISO,
      dateHijri:
        editing?.dateISO === dateISO && editing.dateHijri
          ? editing.dateHijri
          : getFormattedHijri(dateFromISO(dateISO))
    };
    commit(
      editing
        ? editRecitation({ sections, history }, editing.id, patch, today)
        : addRecitation({ sections, history }, { id: newRecitationId(history), ...patch }, today)
    );
    setRecitationForm(null);
    showToast(editing ? "تم تعديل التلاوة" : "تمت إضافة التلاوة إلى السجل");
  };

  /** حذفٌ فوريٌّ مع «تراجع». كلّ عمليّةٍ تغيّر البيانات تُظهر رسالتها فتُزيل الزرّ، فلا يمحو التراجع تغييراً أحدث. */
  const handleDeleteRecitation = (item) => {
    const before = { sections, history };
    commit(removeRecitation(before, item.id, getTodayISO()));
    showToast("حُذفت التلاوة", "success", {
      label: "تراجع",
      onClick: () => {
        commit(before);
        showToast("تمت استعادة التلاوة");
      }
    });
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

  // ===== تثبيت التطبيق (PWA) =====
  // أندرويد/كروم: حدث beforeinstallprompt يتيح تثبيتاً حقيقيّاً بضغطةٍ واحدة.
  // آيفون: لا يوجد تثبيتٌ برمجيّ — نعرض خطوات «إضافة إلى الشاشة الرئيسية».
  // لا يصل الحدث على http بعنوانٍ غير localhost (يلزم HTTPS)، فنعرض الخطوات اليدويّة بدلاً منه.
  const [installEvent, setInstallEvent] = useState(null);
  const [installGuide, setInstallGuide] = useState(false);
  const [installedApp, setInstalledApp] = useState(() => {
    try {
      return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallEvent(e);
    };
    const onInstalled = () => {
      setInstalledApp(true);
      setInstallEvent(null);
      setInstallGuide(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installEvent) {
      setInstallGuide(true);
      return;
    }
    try {
      await installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      if (outcome === "accepted") showToast("جارٍ تثبيت التطبيق…");
    } catch {
      setInstallGuide(true);
    }
    setInstallEvent(null); // الحدث يُستعمل مرّةً واحدة
  };

  // ===== إدارة البيانات =====
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [cacheUsage, setCacheUsage] = useState(null); // بايت، أو null إن لم يُدعَم

  // حجم الملفّات المخزّنة (الصوت وصفحات المصحف) — يُحدَّث عند فتح الإعدادات وبعد المسح.
  const refreshCacheUsage = useCallback(async () => {
    try {
      if (!("caches" in window)) return setCacheUsage(null);
      let total = 0;
      for (const name of await caches.keys()) {
        if (!/^mihrab-(pages|audio)/.test(name)) continue;
        const cache = await caches.open(name);
        for (const req of await cache.keys()) {
          const res = await cache.match(req);
          if (res) total += (await res.clone().blob()).size;
        }
      }
      setCacheUsage(total);
    } catch {
      setCacheUsage(null);
    }
  }, []);

  useEffect(() => {
    if (activeScreen === "settings") refreshCacheUsage();
  }, [activeScreen, refreshCacheUsage]);

  const handleClearCaches = async () => {
    try {
      for (const name of await caches.keys()) {
        if (/^mihrab-(pages|audio)/.test(name)) await caches.delete(name);
      }
      showToast("تم مسح الملفات المخزّنة — تُحمَّل من جديد عند الحاجة");
    } catch {
      showToast("تعذّر مسح الملفات المخزّنة", "error");
    }
    refreshCacheUsage();
  };

  // حذف كل بيانات المستخدم: المقاطع والسجل والإعدادات. علامة «أُضيفت الأمثلة» تبقى حتى لا
  // تعود المقاطع التجريبيّة — يبدأ التطبيق فارغاً.
  const toggleAudioEnabled = () => {
    const next = !audioEnabled;
    if (!next) stopAudio();
    setAudioEnabled(next);
    try {
      localStorage.setItem("mihrab_audio", next ? "on" : "off");
    } catch {}
  };

  const wipeAllData = async () => {
    stopAudio();
    setAudioEnabled(true);
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("mihrab") && k !== SEEDED_KEY)
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
    await persistAll([], []);
    setSections([]);
    setHistory([]);
    setActiveSectionId(null);
    setDarkMode(false);
    setReciter(DEFAULT_RECITER_ID);
    setSelectedPrayer("maghrib");
    setStatusFilter("all");
    setShowMushaf(false);
    setConfirmWipe(false);
    setActiveScreen("home");
    showToast("تم حذف جميع البيانات");
  };

  // دوال مساعدة للعرض
  const getPrayerLabel = (prayerKey) => {
    if (prayerKey === "maghrib") return "المغرب";
    if (prayerKey === "isha") return "العشاء";
    if (prayerKey === "fajr") return "الفجر";
    return prayerKey;
  };

  const formatLastRecited = (ts) => {
    if (!ts || ts === 0) return "لم يُقرأ بعد (جديد)";
    const diffDays = calendarDaysAgo(ts);
    if (diffDays === 0) return "قُرئ اليوم";
    if (diffDays === 1) return "قُرئ أمس";
    if (diffDays === 2) return "منذ يومين";
    if (diffDays <= 10) return `منذ ${toArabicDigits(diffDays)} أيام`;
    return `منذ ${toArabicDigits(diffDays)} يوماً`;
  };

  const focusedRakaData = focusedRaka === 1 ? activeSection?.raka1 : activeSection?.raka2;
  const showPlayer = playingState.mode === "raka" && playingState.raka === focusedRaka;

  // تمرير القائمة لا ينتقل معك إلى شاشةٍ أخرى
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeScreen]);

  const screenTitle = { home: "محراب", history: "السجل", settings: "الإعدادات" }[activeScreen] || "محراب";

  // الوضع على <html> نفسه (الألوان في src/index.css) ليشمل body وما خارج التطبيق كشريط أسفل الشاشة،
  // ولون شريط حالة المتصفّح يتبعه.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", darkMode ? "#120B07" : "#F4EFE7");
  }, [darkMode]);

  return (
    <div
      dir="rtl"
      className={`w-full select-none transition-colors duration-200 bg-[var(--bg-main)] text-[var(--text-quran)] font-sans ${activeScreen === "review" && activeSection ? "" : "min-h-screen"}`}
    >
      {/* أنماطٌ عامّة — الخطوط نفسها في src/index.css */}
      <style>{`
        /* الخطوط نفسها مُعرَّفةٌ محلّيًّا في src/index.css (لا تحميل من الإنترنت). */

        body {
          font-family: var(--ui-font);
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

      {/* إشعار عائمٌ زجاجيّ */}
      {toast && (
        <div
          role="status"
          className={`${
            toast.leaving ? "toast-leave" : "toast-enter"
          } glass-strong fixed left-1/2 top-[max(12px,env(safe-area-inset-top))] z-[70] flex w-max max-w-[calc(100%-32px)] items-center gap-2 rounded-full px-4 py-2.5 text-[13.5px] font-semibold shadow-[0_10px_30px_-8px_rgba(0,0,0,0.35)]`}
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${toast.type === "error" ? "bg-rose-500" : "bg-emerald-500"}`} />
          <span>{toast.message}</span>
          {toast.action && !toast.leaving && (
            <button
              type="button"
              onClick={toast.action.onClick}
              className="relative -my-1 ms-1 h-8 rounded-full bg-[var(--fill-strong)] px-3.5 font-bold text-[var(--accent)] after:absolute after:-inset-1.5"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}

      {/* ==========================================
          الشاشة (ب): شاشة عرض ومراجعة المقطع (التقسيم الثابت 100dvh)
          ========================================== */}
      {activeScreen === "review" && activeSection ? (
        // fixed: تثبَّت على الشاشة الفعليّة مهما كان تمرير الصفحة أو شريط عنوان المتصفّح
        // (100dvh/100vh تختلف على الجوّال فكانت الشاشة تنزلق ويظهر فراغٌ أسفلها).
        <div className="fixed inset-0 z-10 flex flex-col overflow-hidden bg-[var(--bg-main)]">
          {/* الأشرطة مضغوطةٌ لتكبر صفحة المصحف؛ after على الأزرار يمدّ اللمس إلى ٤٤px على الأقلّ في الفراغ حولها. */}
          {/* شريط علويّ زجاجيّ: رجوع · مستوى الإتقان · مشاركة وثيم */}
          <header className="glass-bar relative z-20 shrink-0 pt-[env(safe-area-inset-top)]">
            <div className="flex h-[46px] items-center justify-between gap-2 px-3">
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  setActiveScreen("home");
                }}
                className="pressable relative flex h-8 shrink-0 items-center gap-0.5 rounded-full bg-[var(--fill)] pe-3 ps-2 text-[13.5px] after:absolute after:inset-x-0 after:-inset-y-1.5 font-semibold text-[var(--accent)]"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
                <span>رجوع</span>
              </button>

              <button
                type="button"
                onClick={() => setStatusSheet(true)}
                aria-label="تغيير مستوى الإتقان"
                className="pressable relative flex h-8 min-w-0 items-center gap-2 rounded-full bg-[var(--fill)] px-3 text-[13px] after:absolute after:inset-x-0 after:-inset-y-1.5 font-bold"
              >
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${(STATUS_META[activeSection.status] || STATUS_META.review).dot}`} />
                <span className="truncate">{(STATUS_META[activeSection.status] || STATUS_META.review).label}</span>
                <ChevronDown className="label2 h-3.5 w-3.5 shrink-0" />
              </button>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleShareSection(activeSection)}
                  aria-label="مشاركة المقطع"
                  className="icon-btn relative !h-8 !w-8 after:absolute after:-inset-y-1.5 after:-left-[3px] after:-right-[9px]"
                >
                  <Share2 className="h-4 w-4" strokeWidth={1.8} />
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
                  className="icon-btn relative !h-8 !w-8 after:absolute after:-inset-y-1.5 after:-left-[9px] after:-right-[3px]"
                >
                  {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </header>

          {/* الركعة الأولى يميناً · التفسير في منتصف الشاشة · الركعة الثانية يساراً. زرّا الركعتين متساويان
              دائماً، ومكان التفسير لا يتأثّر بظهور المشغّل في اللوحة السفليّة. */}
          <div role="group" aria-label="تبديل الركعة" className="relative z-10 flex h-[42px] shrink-0 items-stretch gap-2 px-3 pt-1">
            <RakaTab
              n={1}
              name={getSurahName(activeSection.raka1.surah)}
              active={focusedRaka === 1}
              onClick={() => setFocusedRaka(1)}
            />
            {/* شكل زرّي المايك والتشغيل في اللوحة السفليّة، وارتفاع زرّي الركعتين. after: يمدّ اللمس إلى الفراغ فوقه. */}
            <button
              type="button"
              onClick={() =>
                setTafsirFor({
                  surah: focusedRakaData.surah,
                  ayah: (playingState.raka === focusedRaka && playingState.ayah) || focusedRakaData.startAyah,
                })
              }
              aria-label="التفسير الميسر"
              className="pressable relative flex w-[52px] shrink-0 items-center justify-center rounded-[13px] bg-[var(--fill)] text-[var(--accent)] after:absolute after:inset-x-0 after:-bottom-[3px] after:-top-1"
            >
              <BookOpen className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
            <RakaTab
              n={2}
              name={getSurahName(activeSection.raka2.surah)}
              active={focusedRaka === 2}
              onClick={() => setFocusedRaka(2)}
            />
          </div>

          {/* صفحة المصحف الحقيقيّة — حافّةً إلى حافّة */}
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {[
              { num: 1, data: activeSection.raka1 },
              { num: 2, data: activeSection.raka2 },
            ]
              .filter((r) => r.num === focusedRaka)
              .map((raka) => {
                const playingAyah =
                  playingState.isPlaying && playingState.raka === raka.num ? playingState.ayah : null;
                return (
                  <div key={raka.num} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <SectionMushaf
                      surah={raka.data.surah}
                      startAyah={raka.data.startAyah}
                      endAyah={raka.data.endAyah}
                      playingAyah={playingAyah}
                      onAyahTap={(ayah) =>
                        audioEnabled
                          ? playSingleAyah(raka.num, raka.data.surah, ayah, false)
                          : setTafsirFor({ surah: raka.data.surah, ayah })
                      }
                    />
                  </div>
                );
              })}
          </main>

          {/* لوحةٌ زجاجيّةٌ سفليّة: الملاحظة، المشغّل، وأزرار الإجراء */}
          <footer className="shrink-0 px-2 pb-[max(7px,env(safe-area-inset-bottom))]">
            <div className="glass-strong rounded-[19px] px-2 py-1 shadow-[0_14px_40px_-14px_rgba(40,20,5,0.35)]">

              {/* صفٌّ واحدٌ بارتفاعٍ ثابت (٤٨px): المشغّل أثناء تلاوة الركعة، وإلّا أزرار الإجراء —
                  فلا يتغيّر حجم صفحة المصحف بين التشغيل والإيقاف. */}
              {showPlayer ? (
                <NowPlayingBar
                  inline
                  visible
                  title={`${getSurahName(playingState.surah)} · آية ${toArabicDigits(playingState.ayah)}`}
                  reciterName={currentReciter.name}
                  reciters={RECITERS}
                  currentReciterId={reciter}
                  onPickReciter={switchReciter}
                  isPlaying={playingState.isPlaying}
                  onTogglePlay={togglePlayPause}
                  onPrev={() => stepAyah(-1)}
                  onNext={() => stepAyah(1)}
                  canPrev={playingState.ayah > focusedRakaData.startAyah}
                  canNext={playingState.ayah < focusedRakaData.endAyah}
                  repeatOne={playingState.repeatOne}
                  onToggleRepeat={toggleRepeatOne}
                  onClose={stopAudio}
                />
              ) : (
              <div className="flex items-stretch gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleTodayPick(activeSection)}
                  className={`pressable flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-[15px] px-3 text-[14px] font-bold ${
                    activeSection.todayPickDate === getTodayISO()
                      ? "bg-emerald-600 text-white"
                      : "bg-[var(--accent)] text-[var(--on-accent)]"
                  }`}
                >
                  <CheckCircle2 className="h-5 w-5 shrink-0" strokeWidth={1.9} />
                  <span className="flex min-w-0 flex-col items-start leading-tight">
                    <span className="whitespace-nowrap">
                      {activeSection.todayPickDate === getTodayISO() ? "تم الاعتماد" : "اعتماد"}
                    </span>
                    <span className="whitespace-nowrap text-[11px] font-semibold opacity-75">
                      صلاة {getPrayerLabel(activeSection.prayer)}
                    </span>
                  </span>
                </button>

                {audioEnabled && (
                <>
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[15px] bg-[var(--fill)] text-[var(--accent)]">
                  <Mic className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  <select
                  aria-label="اختيار القارئ"
                  value={reciter}
                  onChange={(e) => {
                    saveReciter(e.target.value);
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

                <button
                  type="button"
                  onClick={() => {
                    playFullRaka(focusedRaka, focusedRakaData);
                  }}
                  aria-label="استماع"
                  className={`pressable flex h-12 w-12 shrink-0 items-center justify-center rounded-[15px] ${
                    playingState.isPlaying && playingState.raka === focusedRaka
                      ? "bg-[var(--fill-strong)] text-[var(--accent)]"
                      : "bg-[var(--fill)] text-[var(--accent)]"
                  }`}
                >
                  {playingState.isPlaying && playingState.raka === focusedRaka ? (
                    <Pause className="h-[18px] w-[18px]" strokeWidth={2} />
                  ) : (
                    <Play className="h-[18px] w-[18px]" strokeWidth={2} />
                  )}
                </button>
                </>
                )}
              </div>
              )}
            </div>
          </footer>

          {statusSheet && (
            <Sheet title="مستوى الإتقان" onClose={() => setStatusSheet(false)}>
              <div className="card overflow-hidden">
                {Object.entries(STATUS_META).map(([id, m], i) => (
                  <React.Fragment key={id}>
                    {i > 0 && <div className="hairline ms-12" />}
                    <button
                      type="button"
                      onClick={() => {
                        handleChangeStatus(activeSection.id, id);
                        setStatusSheet(false);
                      }}
                      className="pressable flex h-[54px] w-full items-center gap-3 px-4 text-right text-[16px] font-semibold"
                    >
                      <span className={`h-3 w-3 rounded-full ${m.dot}`} />
                      <span className="flex-1">{m.label}</span>
                      {activeSection.status === id && (
                        <Check className="h-5 w-5 text-[var(--accent)]" strokeWidth={2.4} />
                      )}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </Sheet>
          )}
        </div>
      ) : (
        <>
          {/* ==========================================
              الشاشات الرئيسيّة (المقاطع، السجل، الإعدادات) — أسلوب Apple:
              عنوانٌ كبيرٌ يتقلّص إلى شريطٍ زجاجيٍّ عند التمرير، وقوائم مجمَّعة،
              وشريط تبويبٍ عائمٌ زجاجيّ.
              ========================================== */}
          <header className="glass-bar sticky top-0 z-30 pt-[env(safe-area-inset-top)]">
            <div className="mx-auto flex h-[52px] max-w-2xl items-center justify-between px-4">
              {/* السجل والإعدادات: اسم التطبيق أعلى الصفحة، ثمّ اسم الصفحة عند النزول. يخرج أحدهما
                  قبل دخول الآخر (delay) فلا يظهران معاً. والرئيسيّة عنوانها «محراب» أصلاً. */}
              <span className="relative text-[17px] font-bold">
                <span
                  aria-hidden={!scrolled}
                  className={`block whitespace-nowrap transition-opacity duration-200 ${
                    scrolled ? `opacity-100 ${activeScreen === "home" ? "" : "delay-200"}` : "opacity-0"
                  }`}
                >
                  {screenTitle}
                </span>
                {activeScreen !== "home" && (
                  <span
                    aria-hidden={scrolled}
                    className={`absolute start-0 top-0 whitespace-nowrap text-[var(--accent)] transition-opacity duration-200 ${
                      scrolled ? "opacity-0" : "opacity-100 delay-200"
                    }`}
                  >
                    محراب
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2">
                {activeScreen === "home" && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSection(null);
                      setShowAddModal(true);
                    }}
                    className="pressable flex h-9 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 text-[13px] font-bold text-[var(--on-accent)]"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2.4} />
                    <span>إضافة مقطع</span>
                  </button>
                )}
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
                  className="icon-btn relative after:absolute after:-inset-1"
                >
                  {darkMode ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </div>
          </header>

          <div className="mx-auto min-h-screen w-full max-w-2xl px-4 pb-[calc(120px+env(safe-area-inset-bottom))]">
            <div className="pb-4 pt-1">
              <h1 className="text-[34px] font-extrabold leading-tight tracking-tight">{screenTitle}</h1>
              {activeScreen === "home" && (
                <p className="label2 mt-0.5 text-[13.5px] font-medium">{getFormattedHijri()}</p>
              )}
            </div>

            {/* ===== المقاطع ===== */}
            {activeScreen === "home" && (
              <div className="rise-in flex flex-col gap-4">
                <button
                  type="button"
                  onClick={() => setShowMushaf(true)}
                  className="card pressable flex items-center gap-3.5 p-3.5 text-right"
                >
                  <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] text-[var(--on-accent)]"
                    style={{ background: "linear-gradient(145deg, var(--accent-2), var(--accent))" }}
                  >
                    <BookOpen className="h-6 w-6" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16.5px] font-bold">المصحف الكامل</span>
                    <span className="label2 block text-[12.5px]">٦٠٤ صفحة بتخطيط مصحف المدينة</span>
                  </span>
                  <ChevronLeft className="label2 h-5 w-5 shrink-0" />
                </button>

                <Segmented
                  ariaLabel="اختيار الصلاة"
                  value={selectedPrayer}
                  onChange={setSelectedPrayer}
                  options={PRAYER_TABS.map((t) => ({
                    id: t.id,
                    label: t.label,
                    badge: toArabicDigits(sections.filter((s) => s.prayer === t.id).length),
                  }))}
                />
                <p className="label2 -mt-2 px-1 text-[12.5px]">
                  {PRAYER_TABS.find((t) => t.id === selectedPrayer)?.desc}
                </p>

                <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5">
                  {STATUS_FILTERS.map((f) => {
                    const active = statusFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStatusFilter(f.id)}
                        aria-pressed={active}
                        className={`pressable flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold ${
                          active
                            ? "bg-[var(--accent)] text-[var(--on-accent)]"
                            : "bg-[var(--fill)] text-[var(--text-quran)]"
                        }`}
                      >
                        {f.dot && <span className={`h-2 w-2 rounded-full ${f.dot}`} />}
                        {f.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleSuggestSection}
                    className="pressable flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--accent)] px-4 text-[13.5px] font-semibold text-[var(--accent)]"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>اقترح لي مقطعاً</span>
                  </button>
                </div>

                {filteredAndSortedSections.length === 0 ? (
                  <div className="card flex flex-col items-center px-6 py-10 text-center">
                    <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--fill)] text-[var(--accent)]">
                      <BookOpen className="h-7 w-7" strokeWidth={1.5} />
                    </span>
                    <p className="text-[17px] font-bold">لا توجد مقاطع مطابقة</p>
                    <p className="label2 mb-5 mt-1 max-w-xs text-[13.5px] leading-relaxed">
                      أضف مقطعاً لصلاة {getPrayerLabel(selectedPrayer)} أو غيّر فلتر الإتقان.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSection(null);
                        setShowAddModal(true);
                      }}
                      className="btn-primary"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.4} />
                      <span>إضافة مقطع جديد</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {filteredAndSortedSections.map((sec) => {
                      const meta = STATUS_META[sec.status] || STATUS_META.review;
                      const totalMins = Number(sec.raka1.estMinutes || 1) + Number(sec.raka2.estMinutes || 1);
                      const pickedToday = sec.todayPickDate === getTodayISO();
                      const open = () => {
                        setActiveSectionId(sec.id);
                        setActiveScreen("review");
                      };
                      return (
                        <article
                          key={sec.id}
                          role="button"
                          tabIndex={0}
                          onClick={open}
                          onKeyDown={(e) => e.key === "Enter" && open()}
                          className="card pressable cursor-pointer p-3.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-[var(--fill)] px-2.5 text-[11.5px] font-bold">
                              <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                              {meta.label}
                            </span>
                            <span className="chip">
                              <Clock className="h-3 w-3" />
                              {toArabicDigits(totalMins)} د
                            </span>
                            {pickedToday && (
                              <span className="chip text-emerald-600">
                                <Check className="h-3 w-3" strokeWidth={3} />
                                اليوم
                              </span>
                            )}
                            <button
                              type="button"
                              aria-label="خيارات المقطع"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMenuSection(sec);
                              }}
                              className="icon-btn ms-auto !h-8 !w-8"
                            >
                              <MoreHorizontal className="h-[18px] w-[18px]" />
                            </button>
                          </div>

                          <div className="mt-3 overflow-hidden rounded-2xl bg-[var(--fill)]">
                            <RakaRow n={1} raka={sec.raka1} />
                            <div className="hairline ms-[52px]" />
                            <RakaRow n={2} raka={sec.raka2} />
                          </div>

                          <p className="label2 mt-2.5 px-1 text-[12.5px] font-medium">
                            {formatLastRecited(sec.lastRecitedAt)}
                          </p>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ===== السجل اليومي ===== */}
            {activeScreen === "history" && (
              <div className="rise-in flex flex-col gap-5">
                <button type="button" onClick={() => setRecitationForm({ item: null })} className="btn-primary w-full">
                  <Plus className="h-5 w-5" strokeWidth={2.2} />
                  <span>إضافة تلاوة</span>
                </button>

                <div className="card flex items-center justify-between gap-3 p-4">
                  <p className="label2 text-[13px] leading-relaxed">اضغط على أي تلاوة لفتح مقطعها ومراجعته.</p>
                  <span className="chip shrink-0 !text-[var(--accent)]">
                    {toArabicDigits(history.length)} تلاوة معتمدة
                  </span>
                </div>

                {history.length === 0 ? (
                  <div className="card px-6 py-10 text-center">
                    <p className="text-[17px] font-bold">لم يتم اعتماد أي تلاوة في السجل بعد</p>
                    <p className="label2 mt-1 text-[13.5px]">
                      عند فتح مقطع والضغط على «اعتماد مقطع اليوم» سيظهر هنا تلقائياً.
                    </p>
                  </div>
                ) : (
                  Object.entries(
                    history.reduce((acc, item) => {
                      const key = item.dateISO;
                      if (!acc[key]) acc[key] = { dateISO: item.dateISO, dateHijri: item.dateHijri || getFormattedHijri(dateFromISO(key)), items: [] };
                      acc[key].items.push(item);
                      return acc;
                    }, {})
                  )
                    .sort(([dateA], [dateB]) => (dateA < dateB ? 1 : -1))
                    .map(([dateKey, group]) => {
                      const isToday = dateKey === getTodayISO();
                      return (
                        <section key={dateKey}>
                          <div className="mb-2 flex items-center justify-between px-3">
                            <h2 className="label2 text-[13px] font-semibold">
                              {isToday ? "اليوم — " : ""}
                              {group.dateHijri}
                            </h2>
                            <span className="label2 font-mono text-[11px]">{group.dateISO}</span>
                          </div>
                          <div className="card overflow-hidden">
                            {[...group.items].sort(compareInDay).map((hItem, i) => {
                              const sec = sections.find((s) => s.id === hItem.sectionId);
                              return (
                                <React.Fragment key={hItem.id}>
                                  {i > 0 && <div className="hairline ms-4" />}
                                  <div className="flex items-center pe-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (sec) {
                                          setActiveSectionId(sec.id);
                                          setActiveScreen("review");
                                        } else {
                                          showToast("هذا المقطع تم حذفه من القائمة", "error");
                                        }
                                      }}
                                      className="pressable flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-3 pe-1 ps-4 text-right"
                                    >
                                      <span className="chip !bg-[var(--accent)] !text-[var(--on-accent)]">
                                        {getPrayerLabel(hItem.prayer)}
                                      </span>
                                      {sec ? (
                                        <span className="min-w-0 flex-1 text-[13.5px] font-semibold leading-snug">
                                          {describeSection(sec)}
                                        </span>
                                      ) : (
                                        <span className="label2 flex-1 text-[13px]">مقطع محذوف</span>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="خيارات التلاوة"
                                      onClick={() => setMenuRecitation(hItem)}
                                      className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--accent)]"
                                    >
                                      <MoreHorizontal className="h-5 w-5" />
                                    </button>
                                  </div>
                                </React.Fragment>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })
                )}
              </div>
            )}

            {/* ===== الإعدادات ===== */}
            {activeScreen === "settings" && (
              <div className="rise-in flex flex-col gap-6">
                <SettingsGroup
                  title="التطبيق"
                  footer={
                    installedApp
                      ? "التطبيق مثبّتٌ على جهازك ويعمل في نافذةٍ مستقلّة."
                      : "ثبّته ليظهر أيقونةً على الشاشة الرئيسية ويفتح كتطبيقٍ مستقلّ بلا شريط المتصفّح."
                  }
                >
                  <SettingsRow
                    as={installedApp ? "div" : "button"}
                    icon={Smartphone}
                    tint="#8A5A2B"
                    title="تثبيت التطبيق"
                    desc={installedApp ? undefined : "على الشاشة الرئيسية كاختصارٍ أو تطبيق"}
                    value={installedApp ? "مثبّت" : undefined}
                    valueTone={installedApp ? "ok" : undefined}
                    onClick={installedApp ? undefined : handleInstall}
                  >
                    {!installedApp && <ChevronLeft className="label2 h-4 w-4 shrink-0" />}
                  </SettingsRow>
                </SettingsGroup>

                <SettingsGroup title="النظام" footer="كلّ بياناتك محفوظةٌ على جهازك فقط، ولا يحتاج التطبيق إلى خادمٍ أو حساب.">
                  <SettingsRow
                    icon={Eye}
                    tint="#34A853"
                    title="عدم إطفاء الشاشة"
                    desc="Screen Wake Lock — تُفعَّل تلقائياً عند فتح التطبيق."
                    value={
                      wakeLockStatus === "active"
                        ? "مفعّلة"
                        : wakeLockStatus === "unsupported"
                        ? "غير مدعومة"
                        : wakeLockStatus === "blocked"
                        ? "تعذّر التفعيل"
                        : "قيد التفعيل…"
                    }
                    valueTone={wakeLockStatus === "active" ? "ok" : "warn"}
                  />
                  <SettingsRow
                    icon={Database}
                    tint="#8A5A2B"
                    title="قاعدة البيانات"
                    desc="IndexedDB داخل متصفّح جهازك، بلا خادمٍ خارجيّ."
                    value="محليّة"
                  />
                  <SettingsRow
                    icon={ShieldCheck}
                    tint="#3B82C4"
                    title="حماية البيانات من الحذف"
                    desc="طلب التخزين الدائم من المتصفّح لمنع حذف بياناتك تلقائياً."
                    value={
                      storagePersisted === null ? "قيد التحقّق" : storagePersisted ? "مضمونة" : "غير مضمونة"
                    }
                    valueTone={storagePersisted ? "ok" : "warn"}
                  />
                </SettingsGroup>

                <SettingsGroup
                  title="النسخ الاحتياطي"
                  footer="احفظ مقاطعك وسجلّ تلاواتك في ملف JSON لنقله إلى جهازٍ آخر بلا أي حساب سحابيّ."
                >
                  <SettingsRow
                    as="button"
                    icon={Download}
                    tint="#8A5A2B"
                    title="تصدير بيانات الإمام (JSON)"
                    onClick={handleExportBackup}
                  />
                  <SettingsRow as="label" icon={Upload} tint="#8A5A2B" title="استيراد ملف نسخة احتياطية">
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportBackup}
                      className="hidden"
                    />
                  </SettingsRow>
                </SettingsGroup>

                <SettingsGroup
                  title="التلاوة الصوتية"
                  footer="إن لم تستعمل التلاوة فأوقفها لإخفاء أزرارها من المصحف وشاشة المراجعة. ملاحظة: على بعض أجهزة أندرويد لا يخرج الصوت من اختصار الشاشة الرئيسية إذا ثُبّت من Chrome أو Brave (والتطبيق يعمل بصمتٍ)؛ إن حدث ذلك فثبّت الاختصار من Firefox، أو افتح الموقع من المتصفّح مباشرةً."
                >
                  <SettingsRow
                    as="button"
                    icon={Volume2}
                    tint="#8A5A2B"
                    title="تفعيل التلاوة الصوتية"
                    desc="أزرار الاستماع وتلاوة الآية والسورة"
                    onClick={toggleAudioEnabled}
                  >
                    <span
                      role="switch"
                      aria-checked={audioEnabled}
                      className={`relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors ${
                        audioEnabled ? "bg-emerald-500" : "bg-[var(--fill-strong)]"
                      }`}
                    >
                      <span
                        className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all ${
                          audioEnabled ? "right-[3px]" : "right-[21px]"
                        }`}
                      />
                    </span>
                  </SettingsRow>
                </SettingsGroup>

                {audioEnabled && (
                <SettingsGroup title="القارئ المعتمد للتلاوة">
                  {RECITERS.map((r) => (
                    <SettingsRow
                      key={r.id}
                      as="button"
                      icon={Headphones}
                      tint="#8A5A2B"
                      title={r.name}
                      selected={reciter === r.id}
                      onClick={() => {
                        saveReciter(r.id);
                        showToast(`تم اختيار القارئ: ${r.name}`);
                      }}
                    />
                  ))}
                </SettingsGroup>
                )}

                <SettingsGroup
                  title="إدارة البيانات"
                  footer="حذف البيانات يمسح مقاطعك وسجلّ تلاواتك وإعداداتك من هذا الجهاز فقط. يُنصح بتصدير نسخةٍ احتياطيّةٍ قبله."
                >
                  <SettingsRow
                    as="button"
                    icon={Database}
                    tint="#8A5A2B"
                    title="مسح الملفات المخزّنة مؤقتاً"
                    desc="التلاوات الصوتيّة وصفحات المصحف المحفوظة للعمل بلا إنترنت. تُحمَّل من جديد عند الحاجة."
                    value={cacheUsage == null ? undefined : formatBytes(cacheUsage)}
                    onClick={handleClearCaches}
                  />
                  <SettingsRow
                    as="button"
                    icon={Trash2}
                    tint="#D14343"
                    title="حذف جميع بياناتي"
                    desc="المقاطع والسجل والإعدادات. لا يمكن التراجع."
                    danger
                    onClick={() => setConfirmWipe(true)}
                  />
                </SettingsGroup>
              </div>
            )}
          </div>

          {/* شريط التبويب العائم الزجاجيّ */}
          <nav
            aria-label="التنقّل الرئيسيّ"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(14px,env(safe-area-inset-bottom))]"
          >
            <div className="glass-strong pointer-events-auto flex w-full max-w-sm items-center gap-1 rounded-[28px] p-1.5 shadow-[0_14px_40px_-12px_rgba(40,20,5,0.4)]">
              {[
                { id: "home", label: "المقاطع", Icon: BookOpen },
                { id: "history", label: "السجل", Icon: History },
                { id: "settings", label: "الإعدادات", Icon: Settings },
              ].map(({ id, label, Icon }) => {
                const active = activeScreen === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveScreen(id)}
                    aria-current={active ? "page" : undefined}
                    className={`pressable flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[22px] text-[11px] font-semibold ${
                      active ? "bg-[var(--fill-strong)] text-[var(--accent)]" : "label2"
                    }`}
                  >
                    <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.1 : 1.6} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </>
      )}

      {/* نافذة إضافة / تعديل مقطع (ورقةٌ سفليّة) */}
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

      {/* قائمة إجراءات المقطع (Action Sheet) */}
      {menuSection && (
        <Sheet
          title={`مقطع صلاة ${getPrayerLabel(menuSection.prayer)}`}
          onClose={() => setMenuSection(null)}
        >
          <div className="card overflow-hidden">
            <SheetAction
              icon={Share2}
              label="مشاركة"
              onClick={() => {
                const sec = menuSection;
                setMenuSection(null);
                handleShareSection(sec);
              }}
            />
            <div className="hairline ms-14" />
            <SheetAction
              icon={Edit3}
              label="تعديل"
              onClick={() => {
                setEditingSection(menuSection);
                setMenuSection(null);
                setShowAddModal(true);
              }}
            />
            <div className="hairline ms-14" />
            <SheetAction
              icon={Trash2}
              label="حذف"
              danger
              onClick={() => {
                setConfirmDeleteSection(menuSection);
                setMenuSection(null);
              }}
            />
          </div>
        </Sheet>
      )}

      {/* قائمة «⋯» لتلاوةٍ في السجل */}
      {menuRecitation && (
        <Sheet title={`تلاوة ${getPrayerLabel(menuRecitation.prayer)}`} onClose={() => setMenuRecitation(null)}>
          <p className="label2 -mt-1 mb-3 text-[13px] font-medium leading-relaxed">
            {menuRecitation.dateHijri}
            <br />
            {describeSection(sections.find((s) => s.id === menuRecitation.sectionId)) || "مقطع محذوف"}
          </p>
          <div className="card overflow-hidden">
            <SheetAction
              icon={Edit3}
              label="تعديل"
              onClick={() => {
                setRecitationForm({ item: menuRecitation });
                setMenuRecitation(null);
              }}
            />
            <div className="hairline ms-14" />
            <SheetAction
              icon={Trash2}
              label="حذف"
              danger
              onClick={() => {
                handleDeleteRecitation(menuRecitation);
                setMenuRecitation(null);
              }}
            />
          </div>
        </Sheet>
      )}

      {recitationForm && (
        <RecitationSheet
          item={recitationForm.item}
          sections={sections}
          history={history}
          defaultPrayer={selectedPrayer}
          formatLastRecited={formatLastRecited}
          onClose={() => setRecitationForm(null)}
          onSave={handleSaveRecitation}
        />
      )}

      {/* تأكيد الحذف — لا حذف فوريّ بلا تأكيد */}
      {confirmDeleteSection && (
        <AlertDialog
          title="تأكيد حذف المقطع"
          onClose={() => setConfirmDeleteSection(null)}
          actions={[
            {
              label: "حذف نهائياً",
              danger: true,
              bold: true,
              onClick: () => {
                handleDeleteSection(confirmDeleteSection.id);
                setConfirmDeleteSection(null);
              },
            },
            { label: "إلغاء", onClick: () => setConfirmDeleteSection(null) },
          ]}
        >
          سيُحذف مقطع صلاة {getPrayerLabel(confirmDeleteSection.prayer)} (سورة{" "}
          {getSurahName(confirmDeleteSection.raka1.surah)} + سورة {getSurahName(confirmDeleteSection.raka2.surah)})
          نهائياً ولا يمكن التراجع عن ذلك.
        </AlertDialog>
      )}

      {/* خطوات التثبيت اليدويّة (آيفون، أو متصفّحٌ لا يدعم التثبيت المباشر) */}
      {installGuide && <InstallGuide onClose={() => setInstallGuide(false)} />}

      {/* تأكيد حذف كل البيانات */}
      {confirmWipe && (
        <AlertDialog
          title="حذف جميع البيانات؟"
          onClose={() => setConfirmWipe(false)}
          actions={[
            { label: "تصدير نسخة احتياطية أولاً", onClick: handleExportBackup },
            { label: "حذف كل شيء نهائياً", danger: true, bold: true, onClick: wipeAllData },
            { label: "إلغاء", onClick: () => setConfirmWipe(false) },
          ]}
        >
          سيُحذف {toArabicDigits(sections.length)} مقطعاً و{toArabicDigits(history.length)} تلاوة من السجل،
          مع الإعدادات (المظهر والقارئ وآخر صفحة قرأتها) من هذا الجهاز. لا يمكن التراجع عن ذلك.
        </AlertDialog>
      )}

      {/* تأكيد الاستيراد — يستبدل كل البيانات الحاليّة */}
      {pendingImport && (
        <AlertDialog
          title="تأكيد استيراد النسخة الاحتياطية"
          onClose={() => setPendingImport(null)}
          actions={[
            { label: "استبدال واستيراد", danger: true, bold: true, onClick: confirmImport },
            { label: "إلغاء", onClick: () => setPendingImport(null) },
          ]}
        >
          <p>
            الملف يحتوي {toArabicDigits(pendingImport.sections.length)} مقطعاً و
            {toArabicDigits(pendingImport.history.length)} تلاوة في السجل.
          </p>
          {pendingImport.skippedHistory > 0 && (
            <p className="mt-1 text-[12px]">
              ({toArabicDigits(pendingImport.skippedHistory)} سجل تالف سيُتجاهل)
            </p>
          )}
          <p className="mt-2 font-bold text-rose-600">
            سيحلّ محلّ كل مقاطعك وسجلّك الحاليّين ({toArabicDigits(sections.length)} مقطعاً). يُنصح بتصدير نسخةٍ من
            بياناتك الحاليّة أولاً.
          </p>
        </AlertDialog>
      )}

      {tafsirFor && (
        <TafsirSheet surah={tafsirFor.surah} ayah={tafsirFor.ayah} onClose={() => setTafsirFor(null)} />
      )}

      {/* قارئ المصحف الكامل — طبقةٌ كاملة (fixed inset-0 z-50) فوق أي شاشة */}
      {showMushaf && <MushafPage onClose={() => setShowMushaf(false)} audioEnabled={audioEnabled} onReciterChange={setReciter} />}
    </div>
  );
}

/** حجمٌ مقروءٌ بالعربيّة: ٤٫٢ ميغابايت. */
function formatBytes(n) {
  if (!n) return "٠ ب";
  const units = ["بايت", "ك.ب", "م.ب", "ج.ب"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const v = n / Math.pow(1024, i);
  return `${toArabicDigits(v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1))} ${units[i]}`;
}

// ==========================================
// ثوابت الواجهة
// ==========================================
const PRAYER_TABS = [
  { id: "maghrib", label: "المغرب", desc: "طوال وقصار المفصل" },
  { id: "isha", label: "العشاء", desc: "أوساط المفصل" },
  { id: "fajr", label: "الفجر", desc: "طوال المفصل والسبع" },
];

const STATUS_META = {
  mastered: { label: "متقن", dot: "bg-emerald-500" },
  medium: { label: "متوسط", dot: "bg-amber-400" },
  review: { label: "يحتاج مراجعة", dot: "bg-rose-500" },
};

const STATUS_FILTERS = [
  { id: "all", label: "الكل" },
  { id: "mastered", label: "متقن", dot: STATUS_META.mastered.dot },
  { id: "medium", label: "متوسط", dot: STATUS_META.medium.dot },
  { id: "review", label: "يحتاج مراجعة", dot: STATUS_META.review.dot },
];

// ==========================================
// مكوّنات الواجهة المشتركة (أسلوب Apple)
// ==========================================

/** صفّ ركعةٍ داخل بطاقة المقطع. */
function RakaRow({ n, raka }) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[12px] font-bold text-[var(--on-accent)]">
        {toArabicDigits(n)}
      </span>
      <p className="min-w-0 flex-1 truncate text-[15.5px] font-bold">سورة {getSurahName(raka.surah)}</p>
      <span className="label2 shrink-0 text-[12.5px] font-semibold tabular-nums">
        {toArabicDigits(raka.startAyah)}–{toArabicDigits(raka.endAyah)}
      </span>
    </div>
  );
}

/** زرّ ركعةٍ في شاشة المراجعة — المختارة ممتلئةٌ بلون التطبيق، والأخرى بخلفيّةٍ خافتة. */
function RakaTab({ n, name, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`pressable relative flex min-w-0 flex-1 basis-0 items-center justify-center gap-1.5 rounded-[13px] px-1.5 text-[13px] after:absolute after:inset-x-0 after:-bottom-[3px] after:-top-1 ${
        active ? "bg-[var(--accent)] font-bold text-[var(--on-accent)]" : "label2 bg-[var(--fill)] font-semibold"
      }`}
    >
      <span className="truncate">{name}</span>
      <span
        className={`shrink-0 rounded-full px-1.5 text-[11px] font-bold ${
          active ? "bg-[var(--on-accent)] text-[var(--accent)]" : "bg-[var(--fill)]"
        }`}
      >
        {toArabicDigits(n)}
      </span>
    </button>
  );
}

/** مفتاح تبديلٍ مقسَّم (Segmented Control) بمؤشّرٍ منزلقٍ. */
function Segmented({ options, value, onChange, ariaLabel }) {
  const n = options.length;
  const idx = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="relative grid rounded-[14px] bg-[var(--fill)] p-[3px]"
      style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}
    >
      <span
        aria-hidden
        className="absolute bottom-[3px] top-[3px] rounded-[11px] bg-[var(--thumb)] shadow-[0_2px_8px_rgba(0,0,0,0.14)] transition-transform duration-300"
        style={{
          width: `calc((100% - 6px) / ${n})`,
          insetInlineStart: 3,
          transform: `translateX(${-idx * 100}%)`,
          transitionTimingFunction: "var(--ease-apple)",
        }}
      />
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.id)}
            className={`relative z-10 flex h-9 items-center justify-center gap-1.5 rounded-[11px] text-[13.5px] transition-colors duration-200 after:absolute after:inset-x-0 after:-inset-y-1 ${
              active ? "font-bold" : "label2 font-semibold"
            }`}
          >
            {o.dot && <span className={`h-2 w-2 rounded-full ${o.dot}`} />}
            <span>{o.label}</span>
            {o.badge != null && (
              <span
                className={`rounded-full px-1.5 text-[11px] font-bold ${
                  active ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--fill)]"
                }`}
              >
                {o.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function SheetAction({ icon: Icon, label, onClick, danger }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`pressable flex h-[54px] w-full items-center gap-3 px-4 text-right text-[16px] font-semibold ${
        danger ? "text-rose-600" : ""
      }`}
    >
      <Icon className={`h-5 w-5 ${danger ? "" : "text-[var(--accent)]"}`} strokeWidth={1.8} />
      <span>{label}</span>
    </button>
  );
}

/** حوار تنبيهٍ مركزيّ بأسلوب iOS (للتأكيدات الحرجة). */
function AlertDialog({ title, children, actions, onClose }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" role="alertdialog" aria-modal="true" aria-label={title}>
      <div className="sheet-backdrop absolute inset-0" onClick={onClose} />
      <div className="dialog-panel glass-strong relative w-full max-w-[310px] overflow-hidden rounded-[24px] text-center">
        <div className="px-5 pb-4 pt-6">
          <h3 className="text-[17px] font-extrabold">{title}</h3>
          <div className="label2 mt-2 text-[13.5px] leading-relaxed">{children}</div>
        </div>
        {actions.map((a, i) => (
          <React.Fragment key={i}>
            <div className="hairline" />
            <button
              type="button"
              onClick={a.onClick}
              className={`pressable h-[50px] w-full text-[16.5px] ${a.bold ? "font-bold" : "font-medium"} ${
                a.danger ? "text-rose-600" : "text-[var(--accent)]"
              }`}
            >
              {a.label}
            </button>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

/** مجموعةٌ في الإعدادات: عنوانٌ صغيرٌ فوق بطاقةٍ من صفوفٍ تفصل بينها خطوطٌ رفيعة. */
function SettingsGroup({ title, footer, children }) {
  const rows = React.Children.toArray(children);
  return (
    <section>
      <h2 className="label2 mb-2 px-3 text-[12.5px] font-semibold">{title}</h2>
      <div className="card overflow-hidden">
        {rows.map((row, i) => (
          <React.Fragment key={i}>
            {i > 0 && <div className="hairline ms-[60px]" />}
            {row}
          </React.Fragment>
        ))}
      </div>
      {footer && <p className="label2 mt-2 px-3 text-[12px] leading-relaxed">{footer}</p>}
    </section>
  );
}

function SettingsRow({ as = "div", icon: Icon, tint, title, desc, value, valueTone, selected, danger, onClick, children }) {
  const Tag = as;
  const interactive = as !== "div";
  return (
    <Tag
      type={as === "button" ? "button" : undefined}
      onClick={onClick}
      className={`flex w-full items-center gap-3 px-4 py-3 text-right ${interactive ? "pressable cursor-pointer" : ""}`}
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-white"
        style={{ background: tint }}
      >
        <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[15.5px] font-semibold ${danger ? "text-rose-600" : ""}`}>{title}</span>
        {desc && <span className="label2 mt-0.5 block text-[12px] leading-snug">{desc}</span>}
      </span>
      {value && (
        <span
          className={`shrink-0 text-[13px] font-semibold ${
            valueTone === "ok" ? "text-emerald-600" : valueTone === "warn" ? "text-amber-600" : "label2"
          }`}
        >
          {value}
        </span>
      )}
      {selected && <Check className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={2.4} />}
      {children}
    </Tag>
  );
}

// ==========================================
// خطوات تثبيت التطبيق على الشاشة الرئيسية
// ==========================================
function detectPlatform() {
  const ua = navigator.userAgent || "";
  // iPadOS الحديث يعرّف نفسه كـ Mac مع شاشة لمس
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const nonSafariIos = ios && /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(ua);
  return { ios, nonSafariIos, android: /Android/.test(ua) };
}

function InstallGuide({ onClose }) {
  const plat = useMemo(detectPlatform, []);
  // الخطوات تُعرض لنوع جهاز المستخدم فقط (آيفون/آيباد ⇒ آيفون، غيره ⇒ أندرويد/كروم).
  const tab = plat.ios ? "ios" : "android";
  const secure = typeof window !== "undefined" && window.isSecureContext;

  const Step = ({ n, children }) => (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[13px] font-bold text-[var(--on-accent)]">
        {toArabicDigits(n)}
      </span>
      <span className="min-w-0 flex-1 text-[15px] leading-relaxed">{children}</span>
    </li>
  );
  const Key = ({ icon: Icon, children }) => (
    <span className="mx-0.5 inline-flex items-center gap-1 rounded-lg bg-[var(--fill)] px-2 py-0.5 align-middle text-[13.5px] font-bold">
      {Icon && <Icon className="h-4 w-4 text-[var(--accent)]" strokeWidth={2} />}
      {children}
    </span>
  );

  return (
    <Sheet title="تثبيت محراب" onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        {tab === "ios" ? (
          <ol className="card flex flex-col gap-4 p-4">
            {plat.nonSafariIos && (
              <li className="rounded-2xl bg-amber-500/15 px-3 py-2 text-[13.5px] font-semibold text-amber-700">
                أنت تستخدم متصفّحاً غير Safari. افتح الرابط في <b>Safari</b> أوّلاً — التثبيت على الآيفون يعمل منه وحده.
              </li>
            )}
            <Step n={1}>
              اضغط زرّ المشاركة <Key icon={Share2}>مشاركة</Key> في شريط Safari السفليّ
              (أو أعلى الشاشة في الآيباد).
            </Step>
            <Step n={2}>
              مرّر القائمة واختر <Key icon={Plus}>إضافة إلى الشاشة الرئيسية</Key>
            </Step>
            <Step n={3}>
              اضغط <Key>إضافة</Key> أعلى الشاشة. ستجد أيقونة «محراب» بين تطبيقاتك.
            </Step>
          </ol>
        ) : (
          <ol className="card flex flex-col gap-4 p-4">
            <Step n={1}>
              اضغط قائمة المتصفّح <Key icon={MoreVertical}>⋮</Key> (أعلى الشاشة أو أسفلها بحسب المتصفّح).
            </Step>
            <Step n={2}>
              اختر <Key icon={Download}>تثبيت التطبيق</Key> أو <Key icon={Plus}>إضافة إلى الشاشة الرئيسية</Key>.
            </Step>
            <Step n={3}>
              اضغط <Key>تثبيت</Key> أو <Key>إضافة</Key> لتأكيد. ستظهر أيقونة «محراب» على الشاشة الرئيسية.
            </Step>
          </ol>
        )}

        {!secure && (
          <p className="rounded-2xl bg-[var(--fill)] px-4 py-3 text-[13px] leading-relaxed">
            <b>ملاحظة:</b> هذا الرابط غير مؤمَّن (http)، فيُضاف كاختصارٍ للموقع. التثبيت الكامل كتطبيقٍ يعمل بلا
            إنترنت يحتاج رابطاً بـ HTTPS.
          </p>
        )}
      </div>
    </Sheet>
  );
}

// ==========================================
// نافذة إضافة / تعديل مقطع قرآني (ورقةٌ سفليّة)
// ==========================================
/** اختيار السورة: زرٌّ يفتح ورقةً فيها بحثٌ (بالاسم أو الرقم) وتحته السور بالترتيب. */
function SurahPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selectedRef = useRef(null);

  const q = normalizeName(query.trim());
  const list = useMemo(() => {
    if (!q) return SURAHS_META;
    const digits = query.trim().replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    return SURAHS_META.filter(
      (s) => normalizeName(s.name).includes(q) || (/^\d+$/.test(digits) && String(s.number) === digits)
    );
  }, [q, query]);

  useEffect(() => {
    if (open) selectedRef.current?.scrollIntoView({ block: "center" });
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const current = SURAHS_META.find((s) => s.number === Number(value));

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="field flex items-center justify-between text-right">
        <span>
          {toArabicDigits(Number(value))}. سورة {current?.name}
        </span>
        <ChevronDown className="label2 h-4 w-4 shrink-0" />
      </button>
      {open && (
        <Sheet title="اختيار السورة" onClose={close}>
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم السورة أو رقمها…"
            className="field mb-3"
          />
          <div className="card mb-2 max-h-[55dvh] overflow-y-auto">
            {list.length === 0 && <p className="label2 px-4 py-6 text-center text-[14px]">لا توجد سورةٌ بهذا الاسم</p>}
            {list.map((s, i) => {
              const selected = s.number === Number(value);
              return (
                <React.Fragment key={s.number}>
                  {i > 0 && <div className="hairline" />}
                  <button
                    type="button"
                    ref={selected ? selectedRef : null}
                    onClick={() => {
                      onChange(s.number);
                      close();
                    }}
                    className="pressable flex h-[50px] w-full items-center justify-between gap-3 px-4 text-right text-[16px] font-semibold"
                  >
                    <span>
                      {toArabicDigits(s.number)}. سورة {s.name}
                    </span>
                    {selected && <Check className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={2.4} />}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </Sheet>
      )}
    </>
  );
}

function RakaFields({ n, title, surah, onSurah, start, setStart, end, setEnd, notes, setNotes, count, clearError }) {
  const labelCls = "label2 mb-1.5 block px-1 text-[12px] font-semibold";
  return (
    <section className="card p-4">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent)] text-[12px] font-bold text-[var(--on-accent)]">
          {toArabicDigits(n)}
        </span>
        <h4 className="text-[15.5px] font-bold">{title}</h4>
      </div>

      <label className={labelCls}>
        السورة <span className="font-normal">· عدد آياتها {toArabicDigits(count)}</span>
      </label>
      <SurahPicker value={surah} onChange={onSurah} />

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>من آية</label>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max={count || undefined}
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              clearError();
            }}
            className="field"
          />
        </div>
        <div>
          <label className={labelCls}>إلى آية</label>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max={count || undefined}
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              clearError();
            }}
            className="field"
          />
        </div>
      </div>

      <label className={`${labelCls} mt-3`}>ملاحظة المتشابهات / الوقف (اختياري)</label>
      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="مثال: الانتباه للوقف أو متشابهات الآية…"
        className="field !font-medium"
      />
    </section>
  );
}

function SectionModal({ initialData, defaultPrayer, onClose, onSave }) {
  const [prayer, setPrayer] = useState(initialData?.prayer || defaultPrayer || "maghrib");
  const [status, setStatus] = useState(initialData?.status || "mastered");

  const [r1Surah, setR1Surah] = useState(initialData?.raka1?.surah || 1);
  const [r1Start, setR1Start] = useState(initialData?.raka1?.startAyah || 1);
  const [r1End, setR1End] = useState(initialData?.raka1?.endAyah || 7);
  const [r1Notes, setR1Notes] = useState(initialData?.raka1?.notes || "");

  const [r2Surah, setR2Surah] = useState(initialData?.raka2?.surah || 1);
  const [r2Start, setR2Start] = useState(initialData?.raka2?.startAyah || 1);
  const [r2End, setR2End] = useState(initialData?.raka2?.endAyah || 7);
  const [r2Notes, setR2Notes] = useState(initialData?.raka2?.notes || "");

  const [formError, setFormError] = useState(null);
  const r1Count = getSurahAyahCount(r1Surah);
  const r2Count = getSurahAyahCount(r2Surah);

  const pickSurah = (setSurah, setStart, setEnd) => (num) => {
    setSurah(num);
    setStart(1);
    setEnd(Math.min(getSurahAyahCount(num) || 5, 15));
    setFormError(null);
  };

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

    onSave({
      ...(initialData || {}),
      prayer,
      status,
      raka1: {
        surah: Number(r1Surah),
        startAyah: s1,
        endAyah: e1,
        notes: r1Notes.trim(),
        estMinutes: calculateEstMinutes(Number(r1Surah), s1, e1),
      },
      raka2: {
        surah: Number(r2Surah),
        startAyah: s2,
        endAyah: e2,
        notes: r2Notes.trim(),
        estMinutes: calculateEstMinutes(Number(r2Surah), s2, e2),
      },
    });
  };

  const labelCls = "label2 mb-1.5 block px-1 text-[12px] font-semibold";

  return (
    <Sheet title={initialData ? "تعديل المقطع" : "مقطع جديد"} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 pb-1">
        <div>
          <span className={labelCls}>الصلاة الجهرية</span>
          <Segmented
            ariaLabel="الصلاة"
            value={prayer}
            onChange={setPrayer}
            options={PRAYER_TABS.map((t) => ({ id: t.id, label: t.label }))}
          />
        </div>

        <div>
          <span className={labelCls}>مستوى الإتقان</span>
          <Segmented
            ariaLabel="مستوى الإتقان"
            value={status}
            onChange={setStatus}
            options={Object.entries(STATUS_META).map(([id, m]) => ({ id, label: m.label, dot: m.dot }))}
          />
        </div>

        <RakaFields
          n={1}
          title="الركعة الأولى"
          surah={r1Surah}
          onSurah={pickSurah(setR1Surah, setR1Start, setR1End)}
          start={r1Start}
          setStart={setR1Start}
          end={r1End}
          setEnd={setR1End}
          notes={r1Notes}
          setNotes={setR1Notes}
          count={r1Count}
          clearError={() => setFormError(null)}
        />
        <RakaFields
          n={2}
          title="الركعة الثانية"
          surah={r2Surah}
          onSurah={pickSurah(setR2Surah, setR2Start, setR2End)}
          start={r2Start}
          setStart={setR2Start}
          end={r2End}
          setEnd={setR2End}
          notes={r2Notes}
          setNotes={setR2Notes}
          count={r2Count}
          clearError={() => setFormError(null)}
        />

        {formError && (
          <p
            role="alert"
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-[13.5px] font-bold text-rose-600"
          >
            {formError}
          </p>
        )}

        <div className="flex items-center gap-3 pt-1">
          <button type="button" onClick={onClose} className="btn-tinted">
            إلغاء
          </button>
          <button type="submit" className="btn-primary flex-1">
            حفظ المقطع في المحراب
          </button>
        </div>
      </form>
    </Sheet>
  );
}

// ==========================================
// إضافة تلاوةٍ إلى السجل أو تعديلها (ورقةٌ سفليّة): اليوم ← الصلاة ← المقطع
// ==========================================
function RecitationSheet({ item, sections, history, defaultPrayer, formatLastRecited, onClose, onSave }) {
  // «اليوم» لحظة فتح اللوحة: يبقى التاريخ المعروض هو المحفوظ ولو جاوزنا منتصف الليل وهي مفتوحة.
  const [today] = useState(getTodayISO);
  const yesterday = shiftISO(today, -1);
  const dayOf = (iso) => (iso === today ? "today" : iso === yesterday ? "yesterday" : "other");

  // الإضافة تبدأ بأمس: تلاوة اليوم تُعتمد عادةً من المقطع نفسه، وهذه لما نُسي.
  const [dateISO, setDateISO] = useState(item?.dateISO ?? yesterday);
  const [day, setDay] = useState(() => dayOf(item?.dateISO ?? yesterday));
  const [prayer, setPrayer] = useState(item?.prayer ?? defaultPrayer);
  const [sectionId, setSectionId] = useState(() =>
    sections.some((s) => s.id === item?.sectionId) ? item.sectionId : null
  );
  const selectedRef = useRef(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  // المقطع المرتبط بالتلاوة يظهر مع صلاتها ولو نُقل لاحقاً إلى صلاةٍ أخرى.
  const list = sections
    .filter((s) => s.prayer === prayer || (item && s.id === item.sectionId && prayer === item.prayer))
    .sort((a, b) => (a.lastRecitedAt || 0) - (b.lastRecitedAt || 0));

  const isRecorded = (id) => isRecordedOn(history, id, dateISO, item?.id);
  const dateError = !dateISO ? "اختر التاريخ" : dateISO > today ? "لا يمكن اختيار تاريخٍ مستقبليّ" : null;
  const ready = !dateError && list.some((s) => s.id === sectionId) && !isRecorded(sectionId);

  const pickDay = (d) => {
    setDay(d);
    if (d !== "other") setDateISO(d === "today" ? today : yesterday);
  };

  const labelCls = "label2 mb-1.5 block px-1 text-[12px] font-semibold";

  return (
    <Sheet title={item ? "تعديل التلاوة" : "إضافة تلاوة"} onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        <div>
          <span className={labelCls}>اليوم</span>
          <Segmented
            ariaLabel="اليوم"
            value={day}
            onChange={pickDay}
            options={[
              { id: "today", label: "اليوم" },
              { id: "yesterday", label: "أمس" },
              { id: "other", label: "تاريخ آخر" },
            ]}
          />
          {day === "other" && (
            <input
              type="date"
              aria-label="تاريخ التلاوة"
              min="2000-01-01"
              max={today}
              value={dateISO}
              onChange={(e) => setDateISO(e.target.value)}
              className="field mt-2.5 min-w-0 appearance-none"
            />
          )}
          <p
            role={dateError ? "alert" : undefined}
            className={`mt-2 px-1 text-[12.5px] font-semibold ${dateError ? "text-rose-600" : "label2"}`}
          >
            {dateError || getFormattedHijri(dateFromISO(dateISO))}
          </p>
        </div>

        <div>
          <span className={labelCls}>الصلاة</span>
          <Segmented
            ariaLabel="الصلاة"
            value={prayer}
            onChange={setPrayer}
            options={PRAYER_TABS.map((t) => ({ id: t.id, label: t.label }))}
          />
        </div>

        <div>
          <span className={labelCls}>المقطع · الأقدم قراءةً أولًا</span>
          <div role="radiogroup" aria-label="المقطع" className="card max-h-[36dvh] overflow-y-auto">
            {list.length === 0 && (
              <p className="label2 px-4 py-6 text-center text-[14px]">لا توجد مقاطع في هذه الصلاة</p>
            )}
            {list.map((s, i) => {
              const recorded = isRecorded(s.id);
              const selected = s.id === sectionId && !recorded;
              return (
                <React.Fragment key={s.id}>
                  {i > 0 && <div className="hairline ms-4" />}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={recorded}
                    ref={selected ? selectedRef : null}
                    onClick={() => setSectionId(s.id)}
                    className={`pressable flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-right ${
                      selected ? "bg-[var(--fill)]" : ""
                    } ${recorded ? "opacity-50" : ""}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold leading-snug">{describeSection(s)}</span>
                      <span className="label2 mt-0.5 block text-[12px] font-medium">
                        {recorded ? "مسجّل في هذا اليوم" : formatLastRecited(s.lastRecitedAt)}
                      </span>
                    </span>
                    {selected && <Check className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={2.4} />}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={!ready}
          onClick={() => onSave({ dateISO, prayer, sectionId })}
          className="btn-primary w-full disabled:opacity-40"
        >
          {item ? "حفظ التعديل" : "إضافة إلى السجل"}
        </button>
      </div>
    </Sheet>
  );
}
