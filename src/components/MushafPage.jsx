// src/components/MushafPage.jsx
// «المصحف الكامل» — قارئٌ مستقلّ للمصحف المدنيّ (٦٠٤ صفحات، طبعة مجمع الملك فهد).
//   • شريطٌ علويّ: إغلاق + فهرس · العنوان وترقيم الصفحة · بحث.
//   • الصفحة بتخطيط المطبوع (١٥ سطراً): ترويسة السورة والجزء، أسطر الآيات بفواصلها،
//     إطار اسم السورة والبسملة سطران مستقلّان، ورقم الصفحة أسفلها.
//   • تصفّح بالأزرار والأسهم والسحب، وفهرسٌ منبثق فيه بحثٌ بالاسم/النصّ وانتقالٌ برقم صفحة.
//   • آخِر صفحةٍ تُحفظ في localStorage فيعود القارئ حيث ترك.
// منقولٌ من MushafReader.tsx + الدوالّ المشتركة من MushafView.tsx (مشروع quran-circle).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, List, ListMusic, Pause, Play, Search, X } from 'lucide-react';
import {
  BASMALAH,
  LINES_PER_PAGE,
  TOTAL_PAGES,
  loadMushaf,
  surahNameByNumber,
  surahsStartingInside,
  toArabicDigits,
} from '../data/mushafData';
import TafsirSheet from './TafsirSheet';
import { AyahExcerpt } from './AyahFromPage';
import { cachedPageSvg, fetchPageSvg, cropSvgViewBox, ayahSelector, findWordAtPoint, paintAyahBand, clearAyahBand, letterWords } from '../data/mushafSvg';
import { RECITERS, DEFAULT_RECITER_ID, resolveReciterId } from '../data/reciters';
import NowPlayingBar from './NowPlayingBar';
import AYAH_PAGE_INDEX from '../data/ayah-page-index.json';
export {
  AYAH_MEDALLION_ASPECT,
  AYAH_MEDALLION_CENTRE,
  AYAH_MEDALLION_PATH,
  AYAH_MEDALLION_VIEWBOX,
} from './mushafOrnaments';
import {
  AYAH_MEDALLION_ASPECT,
  AYAH_MEDALLION_CENTRE,
  AYAH_MEDALLION_PATH,
  AYAH_MEDALLION_VIEWBOX,
} from './mushafOrnaments';

const PAGE_KEY = 'mihrab:mushaf:page';

/** عائلة خطّ الآيات — يجب أن تطابق .quran-fixed-text في App.jsx (القياس والرسم معاً). */
const QURAN_FONT_FAMILY = "'KFGQPC Uthmanic Script HAFS', 'Amiri Quran', 'Traditional Arabic', serif";

/** مقاس اسم السورة الأصليّ (px) — يُصغَّر تكيّفاً إن ضاق السطر. */
const SURAH_TITLE_SIZE_PX = 17;
const BASMALAH_SIZE = '16px';

/** نسبة العرض التي يملؤها أطول سطرٍ في الصفحة — بهامش قراءةٍ صغير. */
const FILL_RATIO = 0.94;

/** ما بلغ ٨٠٪ من عرض عمود القراءة يُمدَّد إليه، وما دونه يُوسَّط بلا تمدّد. */
const PAGE_FULL_RATIO = 0.8;

/** مسافة صفحتَي اللوحة (١ و٢): سطرٌ طبيعيّ = ٢× الخطّ. */
const VIGNETTE_LEADING = 2;

/** أسماء الأجزاء الثلاثين. */
const JUZ_NAMES = [
  'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
  'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر',
  'الثامن عشر', 'التاسع عشر', 'العشرون', 'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون',
  'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون',
  'التاسع والعشرون', 'الثلاثون',
];

// ============================================================================
// الدوالّ المشتركة (منقولة من MushafView.tsx)
// ============================================================================

// مقياسٌ تقريبيّ لعرض الكلمة: الحروف الأساسية + جزءٌ من علامات التشكيل.
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
export const massOf = (t) => {
  const marks = (t.match(MARKS) ?? []).length;
  const base = t.replace(MARKS, '').length || 1;
  return base + marks * 0.4;
};

/** نصٌّ مجرّد من التشكيل وعلامات الوقف. */
const stripMarks = (t) => t.replace(MARKS, '').replace(/[\u0623\u0625\u0622\u0671]/g, 'ا').replace(/ى/g, 'ي');
/** نصّ المقارنة في البحث: علامة الوقف المحذوفة تترك مسافتين، فنوحّد المسافات. */
const bare = (t) => stripMarks(t).replace(/\s+/g, ' ').trim();

const MAX_HITS = 24;

/**
 * الآيات التي تحوي العبارة q (بعد bare)، بترتيب المصحف. ما لا يتطابق إلّا عبر علامة وقفٍ له حدٌّ
 * مستقلّ، حتى لا يُخرج من القائمة نتيجةً متّصلةً بلا وقف.
 */
export function searchAyahs(pages, q) {
  const out = [];
  let direct = 0;
  let acrossWaqf = 0;
  for (const pg of pages) {
    for (const ay of pg.a) {
      const t = bare(ay.t ?? '');
      const at = t.indexOf(q);
      if (at < 0) continue;
      const isDirect = stripMarks(ay.t).includes(q);
      if (!isDirect && acrossWaqf >= MAX_HITS) continue;
      // رقم الكلمة التي يبدأ عندها التطابق: ما قبلها من كلماتٍ تامّة.
      const word = letterWords(t.slice(0, t.lastIndexOf(' ', at) + 1)).length;
      out.push({ surah: ay.s, ayah: ay.n, page: pg.p, text: ay.t, excerpt: { word, count: letterWords(ay.t).length } });
      if (!isDirect) acrossWaqf += 1;
      else if ((direct += 1) >= MAX_HITS) return out;
    }
  }
  return out;
}

/** اسم السورة للعرض: «سُورَةُ ٱلْفَاتِحَةِ» ⇒ «الفاتحة». */
const displayName = (raw) =>
  (raw ?? '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/ٱ/g, 'ا')
    .replace(/^سورة\s+/, '')
    .replace(/^ال عمران$/, 'آل عمران')
    .trim();

// علامةٌ مركّبة بلا حرفٍ أساسيّ تُرسم وحدها دائرةً منقّطة (◌) — فتُلحق بجارتها.
const ORPHAN_MARK =
  /^[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0640\u200B-\u200F]+$/;
const DOTTED_CIRCLE = /\u25CC/g;

export function wordsOf(text) {
  const raw = text.replace(DOTTED_CIRCLE, '').split(/\s+/).filter(Boolean);
  const out = [];
  for (const tok of raw) {
    if (ORPHAN_MARK.test(tok) && out.length) out[out.length - 1] += tok;
    else out.push(tok);
  }
  if (out.length > 1 && ORPHAN_MARK.test(out[0])) {
    out[1] = out[0] + out[1];
    out.shift();
  }
  return out;
}

// فصل علامة الوقف الأخيرة (U+06D6–U+06DC) عن الكلمة لتُرسم مرفوعةً كالمطبوع.
const WAQF_TAIL = /^([\s\S]*?)([\u06D6-\u06DC]+)$/;
export function splitWaqf(text) {
  const m = text.match(WAQF_TAIL);
  if (!m || !m[1]) return [text, ''];
  return [m[1], m[2]];
}

// عرض ميدالية الآية بوحدات المرجع (100px) نفسها التي تُقاس بها الكلمات.
const MEDALLION_REF = 145;

// قياس عرض كلّ كلمةٍ الحقيقيّ بخطّ المصحف (بمقاسٍ مرجعيّ — العرض يتناسب خطّيّاً).
export function measureWordWidths(page) {
  const map = new Map();
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) throw new Error('no 2d ctx');
    ctx.font = `100px ${QURAN_FONT_FAMILY}`;
    for (const ay of page.a) {
      wordsOf(ay.t).forEach((w, i) => {
        const width = ctx.measureText(w).width;
        map.set(`${ay.s}:${ay.n}:${i}`, width > 1 ? width : massOf(w) * 10);
      });
    }
  } catch {
    /* احتياط: مقياس الكتلة */
  }
  return map;
}

// LineItem = { kind: 'word' | 'marker', ayah, text?, wordKey? }
// PageRow  = { kind: 'band', surah } | { kind: 'basmalah', surah }
//          | { kind: 'text', tokens: LineItem[], centered?: boolean }

/** عناصر المقطع: كلمة + ما يتبعها (ميدالية الآية) — لا يُكسر شيء. */
function itemsOf(ayahs, widths) {
  const items = [];
  for (const ay of ayahs) {
    wordsOf(ay.t).forEach((w, i) => {
      const tk = { kind: 'word', ayah: ay, text: w, wordKey: `${ay.s}:${ay.n}:${i}` };
      items.push({ toks: [tk], w: widths?.get(tk.wordKey) ?? massOf(w) * 10 });
    });
    const mk = { kind: 'marker', ayah: ay };
    if (items.length === 0) items.push({ toks: [mk], w: MEDALLION_REF });
    else {
      items[items.length - 1].toks.push(mk);
      items[items.length - 1].w += MEDALLION_REF;
    }
  }
  return items;
}

// توزيع المقطع على L سطراً بالضبط (برمجةٌ ديناميكيّة تقلّل انحراف عرض كلّ سطرٍ عن الهدف).
function partitionItems(items, L, commonTarget) {
  const n = items.length;
  if (n === 0) return [];
  if (n <= L) return items.map((it) => it.toks);

  const ps = new Array(n + 1).fill(0);
  for (let i = 0; i < n; i++) ps[i + 1] = ps[i] + items[i].w;
  const target = commonTarget && commonTarget > 0 ? commonTarget : ps[n] / L;

  let prev = new Array(n + 1).fill(Infinity);
  for (let i = 1; i <= n; i++) prev[i] = (ps[i] - target) ** 2;
  const splits = [new Array(n + 1).fill(0)];
  for (let k = 2; k <= L; k++) {
    const cur = new Array(n + 1).fill(Infinity);
    const sp = new Array(n + 1).fill(0);
    for (let i = k; i <= n; i++) {
      for (let j = k - 1; j < i; j++) {
        const cost = prev[j] + (ps[i] - ps[j] - target) ** 2;
        if (cost < cur[i]) {
          cur[i] = cost;
          sp[i] = j;
        }
      }
    }
    prev = cur;
    splits.push(sp);
  }

  const bounds = [];
  let i = n;
  for (let k = L; k >= 1; k--) {
    bounds.unshift(i);
    i = splits[k - 1][i];
  }
  bounds.unshift(0);

  const lines = [];
  for (let k = 0; k < L; k++) {
    const out = [];
    for (let idx = bounds[k]; idx < bounds[k + 1]; idx++) out.push(...items[idx].toks);
    lines.push(out);
  }
  return lines;
}

/** أسطر الصفحة كاملة: إطارات + بسملات + آيات، مجموعها ١٥ سطراً. */
export function buildRows(page, widths) {
  // ١) المقاطع: كلّ آيةٍ رقمها ١ تبدأ مقطعاً جديداً (سورة جديدة في الصفحة)
  const segs = [];
  for (const ay of page.a) {
    if (ay.n === 1 || segs.length === 0) segs.push([ay]);
    else segs[segs.length - 1].push(ay);
  }
  const parts = segs.map((ayahs) => {
    const starts = ayahs[0].n === 1;
    const surah = ayahs[0].s;
    const items = itemsOf(ayahs, widths);
    return {
      surah,
      band: starts,
      basmalah: starts && surah !== 1 && surah !== 9,
      items,
      w: items.reduce((s, it) => s + it.w, 0) || 1,
    };
  });

  // ٢) رصيد أسطر الآيات = ١٥ − (أسطر الإطارات والبسملات)
  const extras = parts.reduce((s, p) => s + (p.band ? 1 : 0) + (p.basmalah ? 1 : 0), 0);
  const budget = Math.max(parts.length, LINES_PER_PAGE - extras);

  // ٣) توزيع الرصيد على المقاطع بنسبة ثقلها، ثم ضبط المجموع = budget بالضبط
  const total = parts.reduce((s, p) => s + p.w, 0) || 1;
  const alloc = parts.map((p) => Math.max(1, Math.round((budget * p.w) / total)));
  const capOf = (i) => Math.max(1, parts[i].items.length);
  const ratioOf = (i) => parts[i].w / alloc[i];
  let sum = alloc.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (sum > budget && guard++ < 4000) {
    let pick = -1;
    let best = -Infinity;
    parts.forEach((_, i) => {
      if (alloc[i] <= 1) return;
      const r = ratioOf(i);
      if (r > best) {
        best = r;
        pick = i;
      }
    });
    if (pick < 0) break;
    alloc[pick] -= 1;
    sum -= 1;
  }
  guard = 0;
  while (sum < budget && guard++ < 4000) {
    let pick = -1;
    let best = Infinity;
    parts.forEach((_, i) => {
      if (alloc[i] >= capOf(i)) return;
      const r = ratioOf(i);
      if (r < best) {
        best = r;
        pick = i;
      }
    });
    if (pick < 0) break;
    alloc[pick] += 1;
    sum += 1;
  }

  // ٤) السطور: إطارٌ ⇒ بسملةٌ ⇒ آيات السورة، وآخر سطرٍ في كلّ سورةٍ يُوسَّط
  const commonTarget = total / budget;
  const rows = [];
  parts.forEach((p, i) => {
    if (p.band) rows.push({ kind: 'band', surah: p.surah });
    if (p.basmalah) rows.push({ kind: 'basmalah', surah: p.surah });
    const segLines = partitionItems(p.items, alloc[i], commonTarget);
    segLines.forEach((ln, li) => {
      rows.push({ kind: 'text', tokens: ln, centered: li === segLines.length - 1 });
    });
  });
  while (rows.length < LINES_PER_PAGE) rows.push({ kind: 'text', tokens: [], centered: true });
  return rows;
}

/** العرض المرجعيّ لسطرٍ نصّيّ (بوحدات 100px) — يُقاس به امتلاء السطر. */
export function rowRefWidth(row, widths) {
  if (row.kind !== 'text') return 0;
  let sum = 0;
  let k = 0;
  for (const t of row.tokens) {
    if (t.kind === 'marker') {
      sum += MEDALLION_REF;
      continue;
    }
    // علامة الوقف تبقى ضمن الكلمة (لا تُفصل) — فعرضها داخلٌ في قياس الكلمة نفسه
    sum += widths?.get(t.wordKey) ?? massOf(t.text ?? '') * 10;
    k++;
  }
  return sum + k * 8;
}

/**
 * فواصل أسطر صفحتَي اللوحة (الفاتحة وبداية البقرة) كما في المطبوع المدنيّ —
 * لكلّ سطر: [رقم الآية، عدد كلماتها في هذا السطر].
 */
const PRINTED_BREAKS = {
  1: [
    [[1, 4]],
    [[2, 4]],
    [[3, 2], [4, 3]],
    [[5, 4], [6, 1]],
    [[6, 2], [7, 3]],
    [[7, 4]],
    [[7, 2]],
  ],
  2: [
    [[1, 1], [2, 6]],
    [[2, 1], [3, 5]],
    [[3, 3], [4, 4]],
    [[4, 8]],
    [[5, 6]],
    [[5, 2]],
  ],
};

function printedRows(page, breaks) {
  const rows = [];
  for (const ay of page.a) {
    if (ay.n === 1) {
      rows.push({ kind: 'band', surah: ay.s });
      if (ay.s !== 1 && ay.s !== 9) rows.push({ kind: 'basmalah', surah: ay.s });
    }
  }
  const idx = new Map();
  for (const ay of page.a) idx.set(ay.n, { ay, words: wordsOf(ay.t ?? ''), used: 0 });

  for (const line of breaks) {
    const tokens = [];
    for (const [n, count] of line) {
      const e = idx.get(n);
      if (!e) continue;
      const slice = e.words.slice(e.used, e.used + count);
      slice.forEach((w, i) =>
        tokens.push({ kind: 'word', ayah: e.ay, text: w, wordKey: `${e.ay.s}:${n}:${e.used + i}` }),
      );
      e.used += slice.length;
      if (e.used >= e.words.length) tokens.push({ kind: 'marker', ayah: e.ay });
    }
    if (tokens.length) rows.push({ kind: 'text', tokens });
  }
  return rows;
}

// ---- عناصر الزخرفة (SVG مضمّن: لا انعكاس ثنائيّ الاتّجاه) ----

export function Diamond({ size = 6, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" className={className} aria-hidden="true">
      <path d="M5 0 L10 5 L5 10 L0 5 Z" fill="currentColor" />
    </svg>
  );
}

export function Triangle({ dir, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={dir === 'left' ? 'M18 3 L6 12 L18 21 Z' : 'M6 3 L18 12 L6 21 Z'} fill="currentColor" />
    </svg>
  );
}

/** ميدالية نهاية الآية — رسم المطبوع المدنيّ نفسه، والرقم في جوفها. */
export function AyahBadge({ n, h }) {
  const w = h * AYAH_MEDALLION_ASPECT;
  const cx = AYAH_MEDALLION_CENTRE.x;
  const cy = AYAH_MEDALLION_CENTRE.y;
  const HOLLOW_W = 11.56;
  const DIGIT_EM = 0.585;
  const digits = String(n).length;
  const fs = Math.min(7.3, (HOLLOW_W * 0.71) / (digits * DIGIT_EM));
  return (
    <svg
      width={Math.round(w * 100) / 100}
      height={h}
      viewBox={AYAH_MEDALLION_VIEWBOX}
      className="block overflow-visible"
      aria-hidden="true"
    >
      <path d={AYAH_MEDALLION_PATH} fill="currentColor" fillRule="nonzero" />
      <text
        x={cx - 0.36}
        y={cy + 0.11 + fs * 0.26}
        textAnchor="middle"
        fontSize={fs}
        className="mushaf-badge-num"
      >
        {toArabicDigits(n)}
      </text>
    </svg>
  );
}

/** رقم الصفحة بين هلالين (dir=ltr كي لا ينعكس الهلالان). */
export function PageNumber({ n, className = '' }) {
  return (
    <span dir="ltr" className={`mushaf-digit whitespace-nowrap ${className}`}>
      (<span className="px-[0.18em]">{toArabicDigits(n)}</span>)
    </span>
  );
}

export function BasmalahLine() {
  return (
    <span className="mushaf-basmalah quran-fixed-text whitespace-nowrap">
      {BASMALAH}
    </span>
  );
}

/** سطر اسم السورة: الاسم وحده بين هلالين. */
export function SurahTitle({ name, rowPx, titleCap = SURAH_TITLE_SIZE_PX }) {
  const fs = Math.max(10, Math.min(titleCap, Math.round(rowPx * 0.5)));
  return (
    <span className="block whitespace-nowrap text-center font-bold leading-snug" style={{ fontSize: fs }}>
      ( {name} )
    </span>
  );
}

/** إطار اسم السورة بزخرفة هادئة (خطّان رقيقان ومعيّنان). */
export function SurahBand({ name, rowPx, titleCap = SURAH_TITLE_SIZE_PX }) {
  const fs = Math.max(10, Math.min(titleCap, Math.round((rowPx || 34) * 0.5)));
  return (
    <div className="flex w-full items-center justify-center gap-2 px-1 sm:gap-3">
      <span className="h-px flex-1 bg-current opacity-30" />
      <Diamond size={5} className="mushaf-orn shrink-0 opacity-75" />
      <span className="whitespace-nowrap font-bold leading-snug" style={{ fontSize: fs }}>
        ( {name} )
      </span>
      <Diamond size={5} className="mushaf-orn shrink-0 opacity-75" />
      <span className="h-px flex-1 bg-current opacity-30" />
    </div>
  );
}

// ============================================================================
// صفحة SVG الأصليّة (مطابقةٌ للمطبوع حرفيًّا — مصدر mushafdatabase، رخصة Sadaqa-e-Jaria)
// ============================================================================

/**
 * عرض الصفحة بتخطيطها الطباعيّ الأصليّ (SVG عن مجمع الملك فهد، رخصة Sadaqa-e-Jaria —
 * انظر public/mushaf-svg/LICENSE-mushafdatabase.txt). يحمّل صفحة الطلب ويُسبِّق تحميل
 * المجاورتين (السابقة والتالية) لتنقّلٍ سلسٍ، ويتراجع صامتاً لو تعذّر الجلب.
 */
/** القارئ المحفوظ من الصفحة الرئيسيّة (نفس المفتاح الذي يستخدمه App.jsx). لو كان قارئاً
 *  غير معروفٍ (أو أُزيل من القائمة) يُستعمل الافتراضيّ. */
function savedReciterId() {
  try {
    return resolveReciterId(localStorage.getItem('mihrab_reciter'));
  } catch {
    return DEFAULT_RECITER_ID;
  }
}
/** رابط تلاوة آيةٍ مفردةٍ — نفس نمط everyayah.com المستخدم بصفحة محراب الرئيسيّة. */
function ayahAudioUrl(surah, ayah, reciterId) {
  const s = String(surah).padStart(3, '0');
  const a = String(ayah).padStart(3, '0');
  return `https://everyayah.com/data/${reciterId}/${s}${a}.mp3`;
}

function MushafSvgPage({ pageNum, onFailed, nowPlayingKey, onPlay, onPlaySurah, onTafsir, onAyahsDiscovered, audioEnabled = true }) {
  const [svg, setSvg] = useState(() => cachedPageSvg(pageNum) ?? null);
  const hostRef = useRef(null);
  // نافذة الخيارات: {x,y (نسبة%ً داخل الحاوية)، surah, ayah} أو null.
  const [ayahMenu, setAyahMenu] = useState(null);

  const clearHighlight = useCallback(() => {
    hostRef.current
      ?.querySelectorAll('.mushaf-ayah-active')
      .forEach((el) => el.classList.remove('mushaf-ayah-active'));
    clearAyahBand(hostRef.current?.querySelector('svg'), 'tap');
  }, []);

  const highlightAyah = useCallback((surah, ayah) => {
    clearHighlight();
    hostRef.current
      ?.querySelectorAll(ayahSelector(surah, ayah))
      .forEach((el) => el.classList.add('mushaf-ayah-active'));
    paintAyahBand(hostRef.current?.querySelector('svg'), surah, ayah, 'tap');
  }, [clearHighlight]);

  // الضغط على كلمةٍ (تحمل data-surah/data-aya) يفتح قائمة خياراتٍ عندها، ولا يُبدِّل
  // الوضع الغامر (نوقف انتشار الحدث لأعلى صريحاً).
  const handleWordClick = useCallback(
    (e) => {
      if (!hostRef.current) return;
      // نقرةٌ مباشرةٌ على الحرف تكفي، وإلّا فأقرب كلمةٍ للنقطة (النقر بين الحروف شائع).
      const wordEl =
        e.target.closest?.('[data-surah][data-aya]') ||
        findWordAtPoint(hostRef.current, e.clientX, e.clientY);
      if (!wordEl) return;
      e.stopPropagation();
      const surah = wordEl.getAttribute('data-surah');
      const ayah = wordEl.getAttribute('data-aya');
      const hostRect = hostRef.current.getBoundingClientRect();
      const wordRect = wordEl.getBoundingClientRect();
      highlightAyah(surah, ayah);
      setAyahMenu({
        surah,
        ayah,
        xPct: ((wordRect.left + wordRect.width / 2 - hostRect.left) / hostRect.width) * 100,
        yPct: ((wordRect.top - hostRect.top) / hostRect.height) * 100,
        yBotPct: ((wordRect.bottom - hostRect.top) / hostRect.height) * 100,
      });
    },
    [highlightAyah],
  );

  const closeMenu = useCallback(() => {
    setAyahMenu(null);
    clearHighlight();
  }, [clearHighlight]);

  // «الآن يُشغَّل» يُدار بالكامل عند الأب (MushafPage) — صفحةٌ واحدةٌ معروضةٌ دائماً فلا
  // حاجة لعنصر <audio> مستقلٍّ هنا؛ القائمة المنبثقة فقط تطلب التشغيل من الأب.
  const handlePlayClick = useCallback(() => {
    if (!ayahMenu) return;
    const { surah, ayah } = ayahMenu;
    closeMenu();
    onPlay?.(surah, ayah);
  }, [ayahMenu, onPlay, closeMenu]);

  useEffect(() => {
    let alive = true;
    fetchPageSvg(pageNum)
      .then((text) => alive && setSvg(text))
      .catch(() => alive && onFailed?.());
    // تسبيقٌ هادئ للصفحتين المجاورتين (لا ينتظره أحد، ولا يُفسد المخزن عند الفشل).
    if (pageNum > 1) fetchPageSvg(pageNum - 1).catch(() => {});
    if (pageNum < TOTAL_PAGES) fetchPageSvg(pageNum + 1).catch(() => {});
    return () => {
      alive = false;
    };
  }, [pageNum, onFailed]);

  // قصّ viewBox على صندوق النصّ القرآنيّ الحقيقيّ لهذي الصفحة (+ إعداد الصفحتين ١ و٢
  // الخاص بإخفاء سطر اسم السورة الداخليّ) — المنطق مشتركٌ في data/mushafSvg.js.
  // وأيضاً تبليغ الأب بكل آياتٍ موجودةٍ في هذي الصفحة (بترتيب ظهورها) لتمكين التقديم/
  // التأخير بمشغّل «الآن يُشغَّل» ضمن حدود الصفحة المعروضة فعلاً.
  useEffect(() => {
    const svgEl = hostRef.current?.querySelector('svg');
    if (!svgEl) return;
    cropSvgViewBox(svgEl, { hideSurahNameLines: pageNum === 1 || pageNum === 2 });

    const seen = new Set();
    const list = [];
    svgEl.querySelectorAll('[data-surah][data-aya]').forEach((el) => {
      const s = Number(el.getAttribute('data-surah'));
      const a = Number(el.getAttribute('data-aya'));
      const key = `${s}:${a}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push({ surah: s, ayah: a });
      }
    });
    onAyahsDiscovered?.(list);
  }, [svg, pageNum, onAyahsDiscovered]);

  // تمييزٌ بصريٌّ للآية الجاري تشغيلها فعليّاً (قد تختلف عن آية القائمة المفتوحة).
  useEffect(() => {
    const svgEl = hostRef.current?.querySelector('svg');
    if (!svgEl) return;
    svgEl.querySelectorAll('.mushaf-now-playing').forEach((el) => el.classList.remove('mushaf-now-playing'));
    clearAyahBand(svgEl, 'play');
    if (nowPlayingKey) {
      const [s, a] = nowPlayingKey.split(':');
      svgEl.querySelectorAll(ayahSelector(s, a)).forEach((el) =>
        el.classList.add('mushaf-now-playing'),
      );
      paintAyahBand(svgEl, s, a, 'play');
    }
  }, [svg, nowPlayingKey]);

  if (!svg) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <p className="animate-pulse opacity-70">جارٍ تحميل الصفحة…</p>
      </div>
    );
  }

  return (
    // لا flex/items-center هنا عمداً: محاذاة flex تمنع SVG من أخذ height:100% الحقيقيّ
    // (align-items غير stretch ⇒ يرتدّ الارتفاع لحجمه الذاتيّ) — بلوكٌ بسيطٌ بكامل المساحة
    // كافٍ، و preserveAspectRatio="xMidYMid meet" بجوف الملفّ نفسه يتولّى الاحتواء والتوسيط.
    <div className="relative h-full w-full min-h-0 flex-1 overflow-hidden">
      <div
        ref={hostRef}
        onClick={handleWordClick}
        className="mushaf-svg-page h-full w-full min-h-0 flex-1 overflow-hidden text-[var(--text-quran)]"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {ayahMenu && (
        <>
          {/* لمسةٌ خارج القائمة تُغلقها — طبقةٌ شفّافةٌ خلفها، لا تُبدِّل الوضع الغامر
              (توقف الانتشار) ولا تُغلق نفسها بالخطأ عبر فقاعة النقر على القائمة. */}
          <div
            className="absolute inset-0 z-10"
            onClick={(e) => {
              e.stopPropagation();
              closeMenu();
            }}
          />
          {/* الغلاف وحده يحمل الموضع والـtransform؛ لو وُضعا على اللوحة نفسها لَغَلَبَهما
              keyframe الظهور (dialogIn) أثناء الحركة فتقفز القائمة من الزاوية إلى مكانها. */}
          <div
            className="absolute z-20"
            // فوق الكلمة المنقورة كي لا تحجبها، وتحتها إن كانت قرب أعلى الصفحة.
            style={{
              left: `${Math.min(78, Math.max(22, ayahMenu.xPct))}%`,
              ...(ayahMenu.yPct > 24
                ? { top: `${ayahMenu.yPct}%`, transform: 'translate(-50%, calc(-100% - 10px))' }
                : { top: `${ayahMenu.yBotPct}%`, transform: 'translate(-50%, 10px)' }),
            }}
            onClick={(e) => e.stopPropagation()}
          >
          <div
            role="menu"
            className="dialog-panel glass-strong flex min-w-[11rem] flex-col overflow-hidden rounded-2xl text-[14.5px] font-semibold shadow-[0_16px_40px_-10px_rgba(0,0,0,0.4)]"
          >
            {audioEnabled && (
              <>
            <button
              type="button"
              role="menuitem"
              onClick={handlePlayClick}
              className="pressable flex h-12 items-center gap-3 px-4 text-right text-[var(--accent)]"
            >
              {nowPlayingKey === `${Number(ayahMenu.surah)}:${Number(ayahMenu.ayah)}` ? (
                <Pause className="h-[18px] w-[18px]" fill="currentColor" strokeWidth={1.5} />
              ) : (
                <Play className="h-[18px] w-[18px]" fill="currentColor" strokeWidth={1.5} />
              )}
              <span>
                {nowPlayingKey === `${Number(ayahMenu.surah)}:${Number(ayahMenu.ayah)}` ? 'إيقاف التلاوة' : 'تلاوة الآية'}
              </span>
            </button>
            <div className="hairline" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const { surah, ayah } = ayahMenu;
                closeMenu();
                onPlaySurah?.(Number(surah), Number(ayah));
              }}
              className="pressable flex h-12 items-center gap-3 px-4 text-right text-[var(--accent)]"
            >
              <ListMusic className="h-[18px] w-[18px]" strokeWidth={1.8} />
              <span>تلاوة السورة</span>
            </button>
            <div className="hairline" />
              </>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const { surah, ayah } = ayahMenu;
                closeMenu();
                onTafsir?.(Number(surah), Number(ayah));
              }}
              className="pressable flex h-12 items-center gap-3 px-4 text-right text-[var(--accent)]"
            >
              <BookOpen className="h-[18px] w-[18px]" strokeWidth={1.8} />
              <span>التفسير الميسر</span>
            </button>
          </div>
          </div>
        </>
      )}
    </div>
  );
}

/** نتيجة بحثٍ في الآيات. «…» في سطر المعلومات (خارج النصّ القرآنيّ) إن كان المعروض بعض الآية. */
function AyahHit({ hit: h, onOpen }) {
  const [shown, setShown] = useState(null);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mb-1 flex w-full flex-col gap-0.5 rounded-xl px-2.5 py-2 text-right transition hover:bg-[var(--bg-card)]"
    >
      <span className="text-[11px] font-extrabold text-[var(--accent)]">
        {shown?.[0].cutStart && '… '}
        سورة {displayName(surahNameByNumber(h.surah))} · الآية {toArabicDigits(h.ayah)} · صفحة{' '}
        {toArabicDigits(h.page)}
        {shown?.[0].cutEnd && ' …'}
      </span>
      <AyahExcerpt
        surah={h.surah}
        ayah={h.ayah}
        page={h.page}
        label={h.text}
        excerpt={h.excerpt}
        onShown={setShown}
        fallback={<span className="mushaf-hit quran-fixed-text line-clamp-2">{h.text}</span>}
      />
    </button>
  );
}

// ============================================================================
// القارئ
// ============================================================================

export default function MushafPage({ onClose, audioEnabled = true, onReciterChange }) {
  const [data, setData] = useState(null);
  const [loadErr, setLoadErr] = useState(null);
  const [pageNum, setPageNum] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(PAGE_KEY));
      if (Number.isFinite(saved) && saved >= 1 && saved <= TOTAL_PAGES) return saved;
    } catch {
      /* لا شيء */
    }
    return 1;
  });
  const [indexOpen, setIndexOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [jumpVal, setJumpVal] = useState('');
  const [fontPx, setFontPx] = useState(20);
  const [rowPx, setRowPx] = useState(30);
  const [colMax, setColMax] = useState(null);
  const [colPx, setColPx] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const [fitTick, setFitTick] = useState(0);
  // تعذّر جلب SVG الصفحة (أوفلاين/ملفٌّ ناقص) ⇒ تراجعٌ صامتٌ للعرض النصّيّ القديم.
  const [svgFailedPages, setSvgFailedPages] = useState(() => new Set());
  const handleSvgFailed = useCallback(() => {
    setSvgFailedPages((prev) => {
      if (prev.has(pageNum)) return prev;
      const next = new Set(prev);
      next.add(pageNum);
      return next;
    });
  }, [pageNum]);
  const useSvgPage = !svgFailedPages.has(pageNum);
  // الوضع الغامر أُلغي بطلب المستخدم — الشريط العلويّ وأسهم التنقّل ثابتان دائماً،
  // لا يختفيان بأي نقرةٍ على الصفحة.
  const immersive = false;

  const bodyRef = useRef(null);
  const touchX = useRef(null);
  const [tafsirFor, setTafsirFor] = useState(null); // {surah, ayah} أو null
  const searchRef = useRef(null);

  // ===== مشغّل «الآن يُشغَّل» — موحَّدٌ بنفس خيارات صفحة المقطع (استماعٌ لآيةٍ من الصفحة
  // المعروضة حاليّاً، بتقديمٍ/تأخيرٍ ضمن آيات هذي الصفحة وتكرارٍ واختيار قارئٍ). =====
  const audioRef = useRef(null);
  const [reciterId, setReciterId] = useState(() => savedReciterId());
  const [nowPlaying, setNowPlaying] = useState(null); // {surah, ayah} أو null
  const [isPaused, setIsPaused] = useState(false);
  const [audioMsg, setAudioMsg] = useState(null);
  const [repeatOne, setRepeatOne] = useState(false);
  const repeatOneRef = useRef(false);
  const [pageAyahList, setPageAyahList] = useState([]); // [{surah,ayah}] بترتيب ظهورها بالصفحة الحاليّة

  // وضع «تشغيل السورة»: عند انتهاء الآية تُشغَّل التالية في السورة، وتُقلَّب الصفحة تلقائياً
  // عند الحاجة. surahModeRef = السورة الجاري تتابعها (أو null)، autoNavRef = قلبُ صفحةٍ آليّ.
  const surahModeRef = useRef(null);
  const autoNavRef = useRef(false);
  const pageNumRef = useRef(1);
  const startAyahRef = useRef(null);

  const closePlayer = useCallback(() => {
    surahModeRef.current = null;
    audioRef.current?.pause();
    setNowPlaying(null);
    setIsPaused(false);
    setAudioMsg(null);
  }, []);

  /** يشغّل العنصر، ويعيد تحميله أوّلاً إن سبقه خطأ شبكة (play() وحده لا يكفي بعده). */
  const startAudio = useCallback((audio) => {
    setAudioMsg(null);
    if (audio.error) audio.load();
    audio.play().catch((e) => {
      if (e?.name === 'AbortError') return; // استُبدل بتشغيلٍ أحدث
      setIsPaused(true);
      setAudioMsg('تعذّر تشغيل الصوت — تأكد من الاتصال بالإنترنت ثمّ اضغط تشغيل للمتابعة من نفس الآية');
    });
    setIsPaused(false);
  }, []);

  const playAyahAt = useCallback((surah, ayah, keepSurahMode = false, force = false) => {
    if (!keepSurahMode) surahModeRef.current = null;
    // السورة/الآية قد تأتي نصّاً مبطَّناً من سمات SVG ("093") — نوحّدها رقماً قبل المقارنة.
    const key = `${Number(surah)}:${Number(ayah)}`;
    const current = nowPlaying ? `${nowPlaying.surah}:${nowPlaying.ayah}` : null;
    if (!force && current === key && !isPaused) {
      // نفس الآية تُشغَّل حاليّاً ⇒ اعتبرها تبديل إيقافٍ مؤقّت
      audioRef.current?.pause();
      setIsPaused(true);
      return;
    }
    if (!audioRef.current) {
      const a = new Audio();
      a.onerror = () => {
        // يبقى المشغّل واقفاً عند آيته (ووضع السورة كما هو) ليُستأنف منها بعد عودة الشبكة.
        setIsPaused(true);
        setAudioMsg('تعذّر تشغيل الصوت — تأكد من الاتصال بالإنترنت ثمّ اضغط تشغيل للمتابعة من نفس الآية');
      };
      // النظام قد يوقف الصوت من خارج التطبيق (مكالمة، سمّاعة، شاشة القفل) — الزرّ يتبع الحالة الفعليّة.
      a.onpause = () => {
        if (a.paused && !a.ended) setIsPaused(true);
      };
      a.onplaying = () => setIsPaused(false);
      audioRef.current = a;
    }
    const audio = audioRef.current;
    audio.pause();
    audio.src = ayahAudioUrl(surah, ayah, reciterId);
    audio.onended = () => {
      if (repeatOneRef.current) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }
      const mode = surahModeRef.current;
      if (mode && Number(ayah) < mode.count) {
        startAyahRef.current?.(mode.surah, Number(ayah) + 1);
        return;
      }
      surahModeRef.current = null;
      setNowPlaying(null);
      setIsPaused(false);
    };
    startAudio(audio);
    setNowPlaying({ surah: Number(surah), ayah: Number(ayah) });
  }, [nowPlaying, isPaused, reciterId, startAudio]);

  // يبدأ آيةً ضمن وضع السورة، ويقلب الصفحة إن وقعت الآية على صفحةٍ أخرى.
  const startSurahAyah = useCallback((surah, ayah, force = false) => {
    const page = AYAH_PAGE_INDEX[String(surah)]?.[ayah - 1];
    if (page && page !== pageNumRef.current) {
      autoNavRef.current = true;
      setPageNum(page);
    }
    playAyahAt(surah, ayah, true, force);
  }, [playAyahAt]);
  startAyahRef.current = startSurahAyah;

  const playSurahFrom = useCallback((surah, ayah) => {
    const count = AYAH_PAGE_INDEX[String(surah)]?.length;
    if (!count) return;
    // تشغيلٌ جديدٌ دائماً: لا نعامل نفس الآية الجارية كإيقافٍ مؤقّت.
    audioRef.current?.pause();
    setNowPlaying(null);
    setIsPaused(false);
    surahModeRef.current = { surah, count };
    startSurahAyah(surah, ayah, true);
  }, [startSurahAyah]);

  const togglePlayerPlayPause = useCallback(() => {
    if (!audioRef.current || !nowPlaying) return;
    if (isPaused) {
      startAudio(audioRef.current);
    } else {
      audioRef.current.pause();
      setIsPaused(true);
    }
  }, [nowPlaying, isPaused, startAudio]);

  const stepPlayerAyah = useCallback((direction) => {
    if (!nowPlaying) return;
    // وضع تلاوة السورة: التنقّل بين آيات السورة كلّها (مع قلب الصفحة) ويبقى التتابع.
    const mode = surahModeRef.current;
    if (mode && nowPlaying.surah === mode.surah) {
      const target = nowPlaying.ayah + direction;
      if (target >= 1 && target <= mode.count) startSurahAyah(mode.surah, target, true);
      return;
    }
    if (!pageAyahList.length) return;
    const idx = pageAyahList.findIndex(
      (x) => x.surah === nowPlaying.surah && x.ayah === nowPlaying.ayah,
    );
    if (idx < 0) return;
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= pageAyahList.length) return;
    const next = pageAyahList[nextIdx];
    playAyahAt(next.surah, next.ayah);
  }, [nowPlaying, pageAyahList, playAyahAt, startSurahAyah]);

  const togglePlayerRepeat = useCallback(() => {
    repeatOneRef.current = !repeatOneRef.current;
    setRepeatOne(repeatOneRef.current);
  }, []);

  // تبديل القارئ أثناء التلاوة: يُكمل الجديد من نفس الآية، ويبقى الموقوف موقوفاً.
  const pickReciter = useCallback((id) => {
    if (id === reciterId) return;
    setReciterId(id);
    onReciterChange?.(id);
    if (nowPlaying && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = ayahAudioUrl(nowPlaying.surah, nowPlaying.ayah, id);
      if (!isPaused) startAudio(audioRef.current);
    }
    try {
      localStorage.setItem('mihrab_reciter', id);
    } catch {
      /* لا شيء */
    }
  }, [reciterId, nowPlaying, isPaused, startAudio, onReciterChange]);

  // إيقاف الصوت عند إغلاق المصحف أو تغيير الصفحة (لا يبقى صوتٌ لصفحةٍ غير معروضة).
  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);
  useEffect(() => {
    pageNumRef.current = pageNum;
    if (autoNavRef.current) {
      // قلبٌ آليٌّ أثناء تشغيل السورة: يستمرّ الصوت.
      autoNavRef.current = false;
    } else {
      closePlayer();
    }
    setPageAyahList([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageNum]);

  useEffect(() => {
    let alive = true;
    loadMushaf()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setLoadErr(String(e?.message ?? e)));
    return () => {
      alive = false;
    };
  }, []);

  // الخطّ العثمانيّ يُحمَّل بـfont-display: swap — فننتظره قبل قياس الكلمات وإلا
  // حُسب التوزيع على مقاسات الخطّ البديل ثم فاض السطر بعد التبديل.
  useEffect(() => {
    let alive = true;
    const done = () => {
      if (!alive) return;
      setFontsReady(true);
      setFitTick((t) => t + 1);
    };
    const fonts = document.fonts;
    if (!fonts) {
      done();
      return;
    }
    fonts
      .load("20px 'KFGQPC Uthmanic Script HAFS'", BASMALAH)
      .catch(() => {})
      .finally(done);
    fonts.addEventListener('loadingdone', done);
    return () => {
      alive = false;
      fonts.removeEventListener('loadingdone', done);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PAGE_KEY, String(pageNum));
    } catch {
      /* لا شيء */
    }
  }, [pageNum]);

  const page = data ? (data.pages[pageNum - 1] ?? null) : null;

  // اتّجاه التقليب لحركة الانتقال: التالية تدخل من اليسار (المصحف مجلَّدٌ من اليمين)
  // والسابقة من اليمين. مرجعٌ يُحدَّث أثناء العرض ليكون جاهزاً مع أوّل رسمٍ للصفحة الجديدة.
  const prevPageRef = useRef(pageNum);
  const flipDirRef = useRef('next');
  if (prevPageRef.current !== pageNum) {
    flipDirRef.current = pageNum > prevPageRef.current ? 'next' : 'prev';
    prevPageRef.current = pageNum;
  }

  const goPrev = useCallback(() => setPageNum((p) => Math.max(1, p - 1)), []);
  const goNext = useCallback(() => setPageNum((p) => Math.min(TOTAL_PAGES, p + 1)), []);

  // لوحة المفاتيح: يمين ⇒ التالية، يسار ⇒ السابقة (اتّجاه المصحف الورقيّ)، Esc ⇒ إغلاق.
  useEffect(() => {
    const onKey = (e) => {
      if (indexOpen) {
        if (e.key === 'Escape') setIndexOpen(false);
        return;
      }
      if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext, indexOpen, onClose]);

  // ── أسطر الصفحة ──
  const widths = useMemo(() => (page && fontsReady ? measureWordWidths(page) : undefined), [page, fontsReady]);
  const breaks = pageNum <= 2 ? PRINTED_BREAKS[pageNum] : undefined;
  const natural = !!breaks;
  const rows = useMemo(
    () => (page ? (breaks ? printedRows(page, breaks) : buildRows(page, widths)) : []),
    [page, widths, breaks],
  );
  const rowRefs = useMemo(() => rows.map((r) => rowRefWidth(r, widths)), [rows, widths]);

  // ── ملاءمة الصفحة للشاشة: مقاس خطٍّ واحد للأسطر كلّها يملأ العرض والارتفاع ──
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !rows.length) return;
    const raf = requestAnimationFrame(() => {
      const vw = window.innerWidth;
      let widestRow = 0;
      for (const r of Array.from(body.querySelectorAll('.mushaf-line'))) {
        let w = 0;
        for (const el of Array.from(r.children)) w += el.getBoundingClientRect().width;
        widestRow = Math.max(widestRow, w);
      }
      if (!widestRow) return;
      const availW = Math.max(120, vw - 24);
      const evenRow = Math.max(12, Math.floor(body.clientHeight / LINES_PER_PAGE));
      const rowCount = Math.max(1, rows.length);
      const byWidth = Math.max(9, Math.floor((availW * FILL_RATIO * fontPx) / widestRow));
      const byHeight = natural
        ? Math.floor(body.clientHeight / (rowCount * VIGNETTE_LEADING))
        : Math.floor(evenRow / 1.5);
      const next = Math.max(9, Math.min(64, byWidth, byHeight));
      setFontPx(next);
      setRowPx(natural ? Math.max(20, Math.round(next * VIGNETTE_LEADING)) : evenRow);
      const capped = Math.max(160, Math.min(vw, Math.ceil((widestRow * next) / fontPx / FILL_RATIO) + 8));
      setColMax((prev) => (prev !== null && Math.abs(prev - capped) < 3 ? prev : capped));
      const innerW = Math.max(80, body.clientWidth - 8);
      setColPx((prev) => (Math.abs(prev - innerW) < 2 ? prev : innerW));
    });
    return () => cancelAnimationFrame(raf);
  }, [rows, pageNum, fitTick, fontPx, natural]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setFitTick((t) => t + 1));
    ro.observe(body);
    return () => ro.disconnect();
  }, [data]);

  // ── قائمة السور (الاسم · عدد الآيات · الصفحات · الجزء) ──
  const surahs = useMemo(() => {
    if (!data) return [];
    const map = new Map();
    for (const pg of data.pages) {
      for (const ay of pg.a) {
        const e = map.get(ay.s);
        if (!e) {
          map.set(ay.s, {
            n: ay.s,
            name: displayName(surahNameByNumber(ay.s)),
            ayahs: ay.n,
            first: pg.p,
            last: pg.p,
            juz: pg.j,
          });
        } else {
          e.ayahs = Math.max(e.ayahs, ay.n);
          e.last = pg.p;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.n - b.n);
  }, [data]);

  // السورة المعروضة: آخر سورةٍ تبدأ داخل الصفحة، وإلا سورة أوّل آية.
  const startSurahs = page ? surahsStartingInside(page) : [];
  const currentSurah = startSurahs.length ? startSurahs[startSurahs.length - 1] : (page?.a[0]?.s ?? 1);
  const currentJuz = page?.j ?? 1;

  // ── البحث: السور بالاسم/الرقم + نصّ الآيات ──
  const q = bare(query.trim().toLowerCase());
  const surahHits = useMemo(() => {
    if (!q) return surahs;
    return surahs.filter(
      (s) => bare(s.name).includes(q) || String(s.n) === q || toArabicDigits(s.n) === query.trim(),
    );
  }, [q, surahs, query]);

  const ayahHits = useMemo(() => {
    if (!data || q.length < 3) return [];
    return searchAyahs(data.pages, q);
  }, [data, q]);

  const jumpTo = useCallback((p) => {
    if (!Number.isFinite(p)) return;
    setPageNum(Math.max(1, Math.min(TOTAL_PAGES, Math.round(p))));
    setIndexOpen(false);
    setJumpVal('');
  }, []);

  const openIndex = (focusSearch) => {
    setIndexOpen(true);
    setQuery('');
    if (focusSearch) setTimeout(() => searchRef.current?.focus(), 60);
  };

  // سحبٌ: يميناً ⇒ التالية، يساراً ⇒ السابقة (ويمنع الزرّ السريع «click» الآتي بعده —
  // preventDefault — فلا يتكرّر تبديل الوضع الغامر). نقرةٌ بلا سحبٍ تبقى فتُعالَج بـonClick
  // العاديّ (يعمل بالفأرة وباللمس معاً، فلا حاجةٍ لتبديلٍ يدويٍّ هنا).
  const onTouchStart = (e) => {
    touchX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e) => {
    if (touchX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) < 45) return;
    e.preventDefault();
    if (dx > 0) goNext();
    else goPrev();
  };
  // أزرار التنقّل والفهرس — توقيف انتشارٍ لا داعي له الآن (لا وضع غامرٌ يتأثّر)، أُبقيه
  // لأن أزرار القائمة المنبثقة لآية مضغوطةٍ (MushafSvgPage) لا تزال تحتاج توقيف انتشارٍ مماثل.
  const stopAnd = (fn) => (e) => {
    e.stopPropagation();
    fn(e);
  };

  const iconBtn =
    'flex h-10 w-10 items-center justify-center rounded-full text-[var(--accent)] transition hover:bg-[var(--bg-card)]';

  return (
    <div
      dir="rtl"
      className="mushaf-page fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--bg-main)] text-[var(--text-quran)]"
      // المشغّل العائم يأخذ مساحته أسفل الصفحة فلا يغطّي آخر الآيات ولا سهمَي التقليب.
      style={{ height: '100dvh', paddingBottom: nowPlaying ? 'calc(64px + max(12px, env(safe-area-inset-bottom)))' : undefined }}
    >
      {/* .quran-fixed-text يفرض ١.٥rem بـ!important — نرفع الخصوصيّة هنا ليتبع الخطُّ مقاسَ
          السطر المحسوب (صفحةٌ بـ١٥ سطراً تملأ الشاشة)، مع بقاء عائلة الخطّ نفسها. */}
      <style>{`
        .mushaf-page .mushaf-line .quran-fixed-text {
          font-size: inherit !important;
          line-height: 1 !important;
          word-spacing: normal;
        }
        .mushaf-page .mushaf-basmalah.quran-fixed-text {
          font-size: ${BASMALAH_SIZE} !important;
          line-height: 1 !important;
        }
        .mushaf-page .mushaf-hit.quran-fixed-text {
          font-size: 1.05rem !important;
          line-height: 1.9 !important;
          text-align: right;
        }
        .mushaf-page .mushaf-digit,
        .mushaf-page .mushaf-badge-num {
          /* لا خطّ المصحف للأرقام: يرسمها KFGQPC زخارفَ دائريّة */
          font-family: 'Amiri Quran', 'Noto Naskh Arabic', serif;
          font-weight: 500;
        }
        .mushaf-page .mushaf-badge-num { fill: var(--text-quran); }
        .mushaf-page .mushaf-orn { color: var(--accent); }
        /* صفحة SVG الأصليّة: لا fill صريحٌ بالملفّ (أسودٌ افتراضيّ) ⇒ نفرضه ليتبع لون النصّ/الوضع الليليّ */
        .mushaf-svg-page svg {
          width: 100%;
          height: 100%;
          max-width: 100%;
          max-height: 100%;
        }
        .mushaf-svg-page svg path {
          fill: currentColor !important;
        }
        .mushaf-svg-page svg [data-surah][data-aya] {
          cursor: pointer;
        }
        /* التظليل: شريطٌ شفّافٌ خلف الآية (يُرسم في mushafSvg.js) + بقاء الحرف بلونه الأصليّ
           مقروءاً — لا تلوين الحرف وحده (كان خفيّاً). المشغَّلة أقوى قليلاً من المضغوطة. */
        .mushaf-svg-page svg .mushaf-band { fill: var(--accent); }
        .mushaf-svg-page svg .mushaf-band-tap { opacity: 0.2; }
        .mushaf-svg-page svg .mushaf-band-play { opacity: 0.28; }
      `}</style>

      {/* ===== شريط التطبيق — يُطوى في الوضع الغامر ===== */}
      <header
        className={`shrink-0 border-b border-[var(--border)] bg-[var(--bg-card)] px-2 py-1.5 ${
          immersive ? 'hidden' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={onClose} aria-label="إغلاق المصحف" className={iconBtn}>
              <X className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => openIndex(false)} aria-label="فهرس المصحف" className={iconBtn}>
              <List className="h-5 w-5" />
            </button>
          </div>

          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-sm font-extrabold leading-tight max-[339px]:text-[13px]">📖 المصحف الكامل</p>
            <p className="text-[11px] font-bold leading-tight opacity-65">
              صفحة {toArabicDigits(pageNum)} من {toArabicDigits(TOTAL_PAGES)}
            </p>
            {/* الجزء يميناً · اسم السورة يساراً — سطرٌ مستقلٌّ تحت رقم الصفحة، بعرضٍ
                محدودٍ ممركزٍ (لا عرض الشريط كاملاً) كي يبقى الاسمان متجاورين تحت
                النصّ أعلاهما، لا متباعدين على حافّتَي الشريط. */}
            <div className="mx-auto mt-0.5 flex w-fit max-w-full items-center gap-3 text-[10px] font-bold leading-tight opacity-60">
              <span className="truncate">الجزء {JUZ_NAMES[currentJuz - 1] ?? toArabicDigits(currentJuz)}</span>
              <span className="truncate">{displayName(surahNameByNumber(currentSurah))}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => openIndex(true)}
              aria-label="بحث في السور والآيات"
              className={iconBtn}
            >
              <Search className="h-5 w-5" />
            </button>
            {/* موازنةٌ بصريّة لزرَّي اليمين */}
            <span className="h-10 w-10" aria-hidden="true" />
          </div>
        </div>
      </header>

      {/* ===== الصفحة نفسها — نقرةٌ عليها تبدّل الوضع الغامر ===== */}
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="flex min-h-0 w-full flex-1 flex-col"
      >
        <div
          style={{ maxWidth: useSvgPage ? undefined : (colMax ?? 544) }}
          className="mx-auto flex min-h-0 w-full flex-1 flex-col px-[10px] pt-1 pb-1"
        >
          {loadErr ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
              <p className="font-bold text-rose-600">{loadErr}</p>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-2 font-bold"
              >
                رجوع
              </button>
            </div>
          ) : !data || !page ? (
            <div className="flex flex-1 items-center justify-center">
              <p className="animate-pulse opacity-70">جارٍ تحميل المصحف…</p>
            </div>
          ) : (
            <>
              {/* ترويسة الصفحة: الجزء يميناً · اسم السورة يساراً — مكرّرةٌ مع ترويسة SVG نفسها، فتُخفى في وضع SVG */}
              {!useSvgPage && (
                <>
                  <div className="flex shrink-0 items-center justify-between gap-2 px-2.5 pb-0.5 text-[0.78rem] font-bold opacity-80 sm:text-sm">
                    <span className="flex items-center gap-1.5">
                      <span>الجزء {JUZ_NAMES[currentJuz - 1] ?? toArabicDigits(currentJuz)}</span>
                      <Diamond size={4} className="mushaf-orn shrink-0 opacity-70" />
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Diamond size={4} className="mushaf-orn shrink-0 opacity-70" />
                      <span>{displayName(surahNameByNumber(currentSurah))}</span>
                    </span>
                  </div>
                  <div className="mushaf-orn mx-2 mb-1 flex shrink-0 items-center gap-1.5 opacity-40">
                    <span className="h-px flex-1 bg-current" />
                    <Diamond size={4} className="shrink-0" />
                    <span className="h-px flex-1 bg-current" />
                  </div>
                </>
              )}

              <div
                ref={bodyRef}
                dir="rtl"
                className={
                  useSvgPage
                    ? 'relative flex min-h-0 w-full flex-1'
                    : 'relative flex min-h-0 flex-1 flex-col justify-center px-1'
                }
              >
                {useSvgPage ? (
                  <div
                    key={pageNum}
                    className={`flex min-h-0 w-full flex-1 ${
                      flipDirRef.current === 'next' ? 'page-flip-next' : 'page-flip-prev'
                    }`}
                  >
                    <MushafSvgPage
                      pageNum={pageNum}
                      onFailed={handleSvgFailed}
                      nowPlayingKey={nowPlaying ? `${nowPlaying.surah}:${nowPlaying.ayah}` : null}
                      onPlay={playAyahAt}
                      onPlaySurah={playSurahFrom}
                      audioEnabled={audioEnabled}
                      onTafsir={(sn, an) => setTafsirFor({ surah: sn, ayah: an })}
                      onAyahsDiscovered={setPageAyahList}
                    />
                  </div>
                ) : (
                rows.map((row, li) => {
                  if (row.kind === 'band') {
                    const nm = surahNameByNumber(row.surah);
                    return (
                      <div
                        key={`band-${row.surah}`}
                        className="flex w-full shrink-0 items-center justify-center"
                        style={{ height: `${rowPx}px`, fontSize: `${fontPx}px`, lineHeight: 1 }}
                      >
                        {nm ? (
                          <SurahBand name={nm} rowPx={rowPx} titleCap={natural ? 24 : SURAH_TITLE_SIZE_PX} />
                        ) : null}
                      </div>
                    );
                  }
                  if (row.kind === 'basmalah') {
                    return (
                      <div
                        key={`bas-${row.surah}`}
                        className="flex w-full shrink-0 items-center justify-center"
                        style={{ height: `${rowPx}px`, fontSize: `${fontPx}px`, lineHeight: 1 }}
                      >
                        <BasmalahLine />
                      </div>
                    );
                  }
                  // سطرٌ بلغ ٨٠٪ من عرض العمود يُمدَّد إليه، وما دونه يُوسَّط.
                  const naturalPx = ((rowRefs[li] ?? 0) * fontPx) / 100;
                  const col = colPx || colMax || 320;
                  const centered = !!row.centered || naturalPx < col * PAGE_FULL_RATIO;
                  return (
                    <div
                      key={`t-${li}`}
                      className={`mushaf-line flex w-full shrink-0 items-center whitespace-nowrap ${
                        centered ? 'justify-center' : 'justify-between'
                      }`}
                      style={{ fontSize: `${fontPx}px`, height: `${rowPx}px`, lineHeight: 1 }}
                    >
                      {row.tokens.map((t) => {
                        if (t.kind === 'word') {
                          // الكلمة كاملةً في عنصرٍ واحد: خطّ KFGQPC يضع علامة الوقف بنفسه، وفصلُها
                          // بمقاسٍ آخر (splitWaqf/.mushaf-waqf كما في مُدَبِّر) يكسر التشكيل فتظهر ◌.
                          return (
                            <span
                              key={t.wordKey}
                              className="quran-fixed-text inline-block shrink-0 whitespace-nowrap px-[0.04em]"
                            >
                              {t.text}
                            </span>
                          );
                        }
                        const h = Math.max(16, Math.round(fontPx * 1.48));
                        return (
                          <span key={`m-${t.ayah.s}:${t.ayah.n}`} className="mushaf-orn mx-[0.12em] shrink-0 leading-none">
                            <span className="block">
                              <AyahBadge n={t.ayah.n} h={h} />
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  );
                })
                )}
              </div>

              {/* أسفل الصفحة: سهما التقليب يميناً، ورقم الصفحة في المنتصف — يُطويان في الوضع الغامر */}
              <div
                className={`relative flex shrink-0 items-center justify-start pt-0.5 ${
                  immersive ? 'hidden' : ''
                }`}
              >
                <span className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={stopAnd(goPrev)}
                    disabled={pageNum <= 1}
                    aria-label="الصفحة السابقة"
                    title="الصفحة السابقة"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--accent)] transition hover:bg-[var(--bg-card)] disabled:opacity-25"
                  >
                    <Triangle dir="right" size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={stopAnd(goNext)}
                    disabled={pageNum >= TOTAL_PAGES}
                    aria-label="الصفحة التالية"
                    title="الصفحة التالية"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--accent)] transition hover:bg-[var(--bg-card)] disabled:opacity-25"
                  >
                    <Triangle dir="left" size={16} />
                  </button>
                </span>
                {/* رقم الصفحة مطبوعٌ أصلاً داخل SVG — لا يُكرَّر خارجه */}
                {!useSvgPage && (
                  <span className="pointer-events-none absolute left-1/2 -translate-x-1/2">
                    <PageNumber n={page.p} className="text-[0.9rem] opacity-75" />
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* ===== فهرس المصحف (نافذة منبثقة) ===== */}
      {indexOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-label="فهرس المصحف"
          onClick={(e) => e.target === e.currentTarget && setIndexOpen(false)}
        >
          <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-main)] shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
              <p className="text-base font-extrabold">فهرس المصحف</p>
              <button
                type="button"
                onClick={() => setIndexOpen(false)}
                aria-label="إغلاق"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[var(--bg-main)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 border-b border-[var(--border)] px-3 py-2">
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1.5">
                <Search className="h-4 w-4 shrink-0 opacity-60" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ابحث عن سورة بالاسم أو رقمها، أو نصّ آية…"
                  className="w-full bg-transparent text-sm font-semibold outline-none placeholder:opacity-50"
                />
                {query && (
                  <button type="button" onClick={() => setQuery('')} aria-label="مسح البحث" className="opacity-60">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={jumpVal}
                  onChange={(e) => setJumpVal(e.target.value.replace(/[^\d]/g, ''))}
                  onKeyDown={(e) => e.key === 'Enter' && jumpVal && jumpTo(Number(jumpVal))}
                  inputMode="numeric"
                  placeholder={`رقم الصفحة (١ - ${toArabicDigits(TOTAL_PAGES)})`}
                  aria-label="رقم الصفحة"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-2 text-sm font-bold outline-none placeholder:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => jumpTo(Number(jumpVal))}
                  disabled={!jumpVal}
                  className="shrink-0 rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-extrabold text-[var(--on-accent)] disabled:opacity-40"
                >
                  انتقل
                </button>
              </div>
            </div>

            <div className="custom-scroll min-h-0 flex-1 overflow-y-auto px-2 py-1.5">
              {!data ? (
                <p className="py-8 text-center text-sm font-semibold opacity-60">جارٍ التحميل…</p>
              ) : surahHits.length === 0 && ayahHits.length === 0 ? (
                <p className="py-8 text-center text-sm font-semibold opacity-60">لا نتائج</p>
              ) : (
                <>
                  {surahHits.map((s) => {
                    const active = s.n === currentSurah;
                    return (
                      <button
                        type="button"
                        key={s.n}
                        onClick={() => jumpTo(s.first)}
                        className={`mb-1 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-right transition ${
                          active ? 'bg-[var(--accent)]/15 ring-1 ring-inset ring-[var(--accent)]' : 'hover:bg-[var(--bg-card)]'
                        }`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-card)] text-xs font-extrabold text-[var(--accent)]">
                          {toArabicDigits(s.n)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-extrabold">سورة {s.name}</span>
                            {active && (
                              <span className="shrink-0 rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--on-accent)]">
                                الحالية
                              </span>
                            )}
                          </span>
                          <span className="block text-[11px] font-semibold opacity-65">
                            {toArabicDigits(s.ayahs)} آية · صفحة {toArabicDigits(s.first)}
                            {s.last !== s.first ? ` - ${toArabicDigits(s.last)}` : ''} · الجزء{' '}
                            {JUZ_NAMES[s.juz - 1] ?? toArabicDigits(s.juz)}
                          </span>
                        </span>
                      </button>
                    );
                  })}

                  {ayahHits.length > 0 && (
                    <>
                      <p className="mt-2 px-2 text-[11px] font-extrabold opacity-60">نتائج في الآيات</p>
                      {ayahHits.map((h) => (
                        <AyahHit key={`${h.surah}:${h.ayah}`} hit={h} onOpen={() => jumpTo(h.page)} />
                      ))}
                    </>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-center gap-1.5 border-t border-[var(--border)] py-1.5 text-[11px] font-bold opacity-60">
              <BookOpen className="h-3.5 w-3.5" />
              المصحف المدنيّ · {toArabicDigits(TOTAL_PAGES)} صفحة
            </div>
          </div>
        </div>
      )}

      {/* مشغّل «الآن يُشغَّل» — نفس شريط صفحة المقطع تماماً، موحَّدٌ بين الشاشتين */}
      {audioMsg && (
        <button
          type="button"
          onClick={() => setAudioMsg(null)}
          className="glass-strong fixed inset-x-3 bottom-24 z-[60] rounded-2xl px-4 py-3 text-right text-[13.5px] font-semibold text-rose-600"
        >
          {audioMsg}
        </button>
      )}
      <NowPlayingBar
        visible={!!nowPlaying}
        title={
          nowPlaying
            ? `${displayName(surahNameByNumber(nowPlaying.surah))} · آية ${toArabicDigits(nowPlaying.ayah)}`
            : ''
        }
        reciterName={RECITERS.find((r) => r.id === reciterId)?.name ?? ''}
        reciters={RECITERS}
        currentReciterId={reciterId}
        onPickReciter={pickReciter}
        isPlaying={!!nowPlaying && !isPaused}
        onTogglePlay={togglePlayerPlayPause}
        onPrev={() => stepPlayerAyah(-1)}
        onNext={() => stepPlayerAyah(1)}
        canPrev={
          !!nowPlaying &&
          (surahModeRef.current
            ? nowPlaying.ayah > 1
            : pageAyahList.findIndex((x) => x.surah === nowPlaying.surah && x.ayah === nowPlaying.ayah) > 0)
        }
        canNext={
          !!nowPlaying &&
          (surahModeRef.current
            ? nowPlaying.ayah < surahModeRef.current.count
            : pageAyahList.findIndex((x) => x.surah === nowPlaying.surah && x.ayah === nowPlaying.ayah) <
              pageAyahList.length - 1)
        }
        repeatOne={repeatOne}
        onToggleRepeat={togglePlayerRepeat}
        onClose={closePlayer}
      />

      {tafsirFor && (
        <TafsirSheet surah={tafsirFor.surah} ayah={tafsirFor.ayah} onClose={() => setTafsirFor(null)} />
      )}
    </div>
  );
}
