// src/data/recitations.js
// منطق السجل: إضافة تلاوةٍ وتعديلها وحذفها، وأثر كلٍّ منها على ترتيب المقاطع. دوالّ خالصةٌ بلا واجهةٍ
// ولا تخزين: تأخذ {sections, history} وتُرجع نسخةً جديدةً منهما.
//
// حقول المقطع المتأثّرة:
//   lastRecitedAt     آخر قراءةٍ (مللي ثانية، ٠ = لم يُقرأ) — عليه ترتيب القائمة.
//   todayPickDate     تاريخ اعتماد اليوم — يطابق دائماً وجود تلاوةٍ للمقطع بتاريخ اليوم في السجل.
//   prevLastRecitedAt آخر قراءةٍ قبل تلاوة اليوم — إليه يعود المقطع عند إلغائها. لا معنى له إلّا
//                     ما دام todayPickDate هو اليوم.

/** YYYY-MM-DD بالتوقيت المحلّيّ (لا toISOString التي تُرجع تاريخ UTC). */
export const toLocalISODate = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/** ظهر ذلك اليوم بالتوقيت المحلّيّ — بعيدٌ عن حدّ منتصف الليل وتغيّر التوقيت الصيفيّ. */
export const dateFromISO = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export const shiftISO = (iso, days) => {
  const d = dateFromISO(iso);
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
};

const PRAYER_ORDER = { fajr: 0, maghrib: 1, isha: 2 };

/** ترتيب التلاوات داخل اليوم: الفجر، المغرب، العشاء، ثمّ الأقدم تسجيلاً. */
export const compareInDay = (a, b) =>
  (PRAYER_ORDER[a.prayer] ?? 3) - (PRAYER_ORDER[b.prayer] ?? 3) || Number(a.id) - Number(b.id) || 0;

/** لحظة التلاوة: معرّف الاعتماد هو لحظته نفسها، وما سُجّل ليومٍ آخر فظهرُ ذلك اليوم. */
export const recitationTime = (h) =>
  typeof h.id === 'number' && toLocalISODate(new Date(h.id)) === h.dateISO
    ? h.id
    : dateFromISO(h.dateISO).getTime();

const latestTime = (items) => items.reduce((max, h) => Math.max(max, recitationTime(h)), 0);

/** هل المقطع مسجّلٌ في هذا اليوم؟ (exceptId: التلاوة الجاري تعديلها) */
export const isRecordedOn = (history, sectionId, dateISO, exceptId = null) =>
  history.some((h) => h.sectionId === sectionId && h.dateISO === dateISO && h.id !== exceptId);

/** معرّفٌ جديدٌ غير مستعمل (مفتاح IndexedDB: التكرار يمسح السجلّ الآخر). */
export const newRecitationId = (history, now = Date.now()) => {
  const used = new Set(history.map((h) => h.id));
  let id = now;
  while (used.has(id)) id++;
  return id;
};

/** أثر إضافة تلاوةٍ على مقطعها: آخر قراءةٍ تتقدّم فقط ولا ترجع للخلف. */
const sectionAfterAdd = (s, item, today) => {
  const time = recitationTime(item);
  const last = s.lastRecitedAt || 0;
  const next = { ...s, lastRecitedAt: Math.max(last, time) };
  if (item.dateISO === today) {
    if (s.todayPickDate !== today) {
      next.todayPickDate = today;
      next.prevLastRecitedAt = last;
    }
  } else if (s.todayPickDate === today && s.prevLastRecitedAt !== undefined) {
    // مقطعٌ معتمدٌ اليوم أُضيفت له تلاوةٌ سابقة: إليها يعود إن أُلغي اعتماد اليوم.
    next.prevLastRecitedAt = Math.max(s.prevLastRecitedAt || 0, time);
  }
  return next;
};

/** أثر حذف تلاوةٍ على مقطعها. rest: ما بقي للمقطع في السجل بعد الحذف. */
const sectionAfterRemove = (s, item, rest, today) => {
  if (rest.some((h) => h.dateISO === item.dateISO)) return s; // سجلٌّ مكرّرٌ قديم: اليوم ما زال مسجّلاً
  const pickedToday = s.todayPickDate === today;

  if (item.dateISO === today) {
    const { prevLastRecitedAt, ...next } = s;
    const prev = pickedToday ? prevLastRecitedAt || 0 : 0;
    return { ...next, todayPickDate: null, lastRecitedAt: Math.max(prev, latestTime(rest)) };
  }

  const isLatest = (ts) => ts === item.id || (ts > 0 && toLocalISODate(new Date(ts)) <= item.dateISO);
  if (pickedToday) {
    if (s.prevLastRecitedAt === undefined || !isLatest(s.prevLastRecitedAt)) return s;
    return { ...s, prevLastRecitedAt: latestTime(rest.filter((h) => h.dateISO !== today)) };
  }
  return isLatest(s.lastRecitedAt || 0) ? { ...s, lastRecitedAt: latestTime(rest) } : s;
};

export const addRecitation = ({ sections, history }, item, today) => ({
  sections: sections.map((s) => (s.id === item.sectionId ? sectionAfterAdd(s, item, today) : s)),
  history: [item, ...history],
});

export const removeRecitation = ({ sections, history }, id, today) => {
  const item = history.find((h) => h.id === id);
  if (!item) return { sections, history };
  const nextHistory = history.filter((h) => h !== item);
  const rest = nextHistory.filter((h) => h.sectionId === item.sectionId);
  return {
    sections: sections.map((s) => (s.id === item.sectionId ? sectionAfterRemove(s, item, rest, today) : s)),
    history: nextHistory,
  };
};

/** التعديل = حذف القديمة ثمّ إضافة الجديدة بالمعرّف نفسه، فيتحدّث المقطعان القديم والجديد معاً. */
export const editRecitation = (state, id, patch, today) => {
  const item = state.history.find((h) => h.id === id);
  if (!item) return state;
  const edited = { ...item, ...patch };
  const replace = (history) => history.map((h) => (h.id === id ? edited : h));
  if (edited.sectionId === item.sectionId && edited.dateISO === item.dateISO) {
    return { sections: state.sections, history: replace(state.history) };
  }
  const removed = removeRecitation(state, id, today);
  return { sections: addRecitation(removed, edited, today).sections, history: replace(state.history) };
};

/** إلغاء اعتماد اليوم: تُحذف تلاوة اليوم للمقطع ويعود إلى ما قبلها. */
export const cancelToday = (state, sectionId, today) => {
  const history = state.history.filter((h) => !(h.sectionId === sectionId && h.dateISO === today));
  const rest = history.filter((h) => h.sectionId === sectionId);
  return {
    sections: state.sections.map((s) =>
      s.id === sectionId ? sectionAfterRemove(s, { dateISO: today }, rest, today) : s
    ),
    history,
  };
};
