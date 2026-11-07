// src/data/mushafData.js
// المصحف المدنيّ الكامل (٦٠٤ صفحة، حفص) — محمّل البيانات المحلّية.
// البيانات: public/data/mushaf-pages.json — كلّ آيةٍ تحمل سورتها ورقمها ونصّها،
// وكلّ صفحةٍ رقمها وجزءها، فتطابق الصفحات المطبوعة تماماً.
//
// الأشكال:
//   MushafAyah = { s: رقم السورة, n: رقم الآية, t: النصّ العثمانيّ }
//   MushafPage = { p: رقم الصفحة, j: الجزء, s: سورة أوّل آية, sn: اسمها, a: MushafAyah[] }
//   MushafData = { surahs: { n, name }[], pages: MushafPage[] }

export const TOTAL_PAGES = 604;
export const LINES_PER_PAGE = 15;
export const BASMALAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';

// أرقامٌ هنديّة (353 → ٣٥٣)
export const toArabicDigits = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

// نزع التشكيل وبادئة «سُورَةُ» لمقارنة أسماء السور، مع توحيد صور الهمزة
// والتاء المربوطة والألف المقصورة.
export function normalizeName(s) {
  return s
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u08F0-\u08FF]/g, '')
    .replace(/^\s*سورة\s*/u, '')
    .replace(/[\u0622\u0623\u0625\u0627\u0671]/g, 'ا') // آ أ إ ا ٱ → ا
    .replace(/ة/g, 'ه') // ة → ه
    .replace(/[\u0649\u064A]/g, 'ي') // ى ي → ي
    .replace(/[\u0624\u0626]/g, '\u0621') // ؤ ئ → ء
    .replace(/\s+/g, ' ')
    .trim();
}

let cache = null;
let inflight = null;
// (سورة:آية) → رقم الصفحة
let ayahIndex = null;

function buildIndex(d) {
  ayahIndex = new Map();
  for (const page of d.pages) {
    for (const ay of page.a) ayahIndex.set(`${ay.s}:${ay.n}`, page.p);
  }
}

// ---- إزالة البسملة المكرّرة من نصّ الآية الأولى ---------------------------
// البيانات تحمل البسملة مُلحَقةً بنصّ الآية الأولى، وفي المطبوع هي سطرٌ مستقلٌّ
// أعلى السورة (إلا في الفاتحة حيث هي الآية الأولى) — فنحذفها حتى لا تُرسم مرّتين.
const BASMALAH_WORD_COUNT = 4;

function stripBasmalah(t) {
  const s = t.trimStart();
  if (s.startsWith(BASMALAH)) {
    const rest = s.slice(BASMALAH.length).trimStart();
    if (rest) return rest;
  }
  // احتياط: أربع كلمات تبدأ بـ«بسم» (اختلاف تشكيلٍ محتمل)
  const words = s.split(/\s+/);
  if (words.length > BASMALAH_WORD_COUNT) {
    const bare = words[0].replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
    if (bare === 'بسم') {
      const rest = words.slice(BASMALAH_WORD_COUNT).join(' ').trim();
      if (rest) return rest;
    }
  }
  return t; // لا نُفرغ نصّاً أبداً
}

export async function loadMushaf() {
  if (cache) return cache;
  if (inflight) return inflight;
  inflight = fetch('./data/mushaf-pages.json')
    .then((r) => {
      if (!r.ok) throw new Error('فشل تحميل بيانات المصحف');
      return r.json();
    })
    .then((d) => {
      for (const page of d.pages) {
        for (const ay of page.a) {
          if (ay.t.charCodeAt(0) === 0xfeff) ay.t = ay.t.slice(1);
          if (ay.n === 1 && ay.s !== 1) ay.t = stripBasmalah(ay.t);
        }
      }
      cache = d;
      buildIndex(d);
      return d;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** البيانات المخزّنة (null قبل اكتمال أوّل تحميل). */
export function mushafData() {
  return cache;
}

/** رقم صفحة (سورة، آية)، أو null إن لم تُفهرس بعد. */
export function pageOfAyah(surah, ayah) {
  return ayahIndex?.get(`${surah}:${ayah}`) ?? null;
}

/** أوّل صفحةٍ تُطبع فيها السورة. */
export function firstPageOfSurah(surah) {
  const d = cache;
  if (!d) return null;
  for (const page of d.pages) for (const ay of page.a) if (ay.s === surah) return page.p;
  return null;
}

/** آخر صفحةٍ تُطبع فيها السورة. */
export function lastPageOfSurah(surah) {
  const d = cache;
  if (!d) return null;
  for (let i = d.pages.length - 1; i >= 0; i--) {
    for (const ay of d.pages[i].a) if (ay.s === surah) return d.pages[i].p;
  }
  return null;
}

/** رقم السورة من اسمها العربيّ (بالتشكيل أو دونه). */
export function surahNumberByName(name) {
  const d = cache;
  if (!d) return null;
  const target = normalizeName(name);
  const hit = d.surahs.find((s) => normalizeName(s.name) === target);
  return hit ? hit.n : null;
}

/** هل تفتتح الصفحة سورةً (أوّل آيةٍ فيها رقمها ١). */
export function pageOpensSurah(page) {
  return page.a.length > 0 && page.a[0].n === 1;
}

/** أرقام السور التي تبدأ داخل الصفحة (بعد السورة الأولى). */
export function surahsStartingInside(page) {
  const first = page.a[0]?.s;
  const out = [];
  for (const ay of page.a) {
    if (ay.n === 1 && ay.s !== first && !out.includes(ay.s)) out.push(ay.s);
  }
  return out;
}

/** اسم السورة بالتشكيل الكامل (مثل «سُورَةُ الفَلَقِ»). */
export function surahNameByNumber(n) {
  const hit = cache?.surahs.find((s) => s.n === n);
  return hit ? hit.name : null;
}

/** هل تُرسم البسملة (الصفحة تفتتح سورةً غير الفاتحة والتوبة). */
export function pageShowsBasmalah(page) {
  if (!pageOpensSurah(page)) return false;
  const s = page.a[0].s;
  return s !== 1 && s !== 9;
}
