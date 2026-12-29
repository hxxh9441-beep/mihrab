// src/data/mushafSvg.js
// تحميل صفحات المصحف (SVG) + قصّ الـviewBox + تعتيم الآيات خارج المقطع.
// المصدر: public/mushaf-svg/*.svg — mushafdatabase (رخصة Sadaqa-e-Jaria).
// مشترك بين «المصحف الكامل» (MushafPage) و«صفحة المقطع» (SectionMushaf) حتى لا
// يتكرّر منطق الجلب والقصّ في مكانين ويتباعد مقياس العرض بينهما.

/** ترقيمٌ ثلاثيٌّ: ١ ⇐ "001". */
export const pad3 = (n) => String(n).padStart(3, '0');

/**
 * محدِّد CSS لكلمات آيةٍ في صفحة SVG. الملفّات تخزّن السورة والآية بثلاث خاناتٍ
 * (data-surah="093" data-aya="005")، فالمطابقة النصّيّة بالرقم المجرّد ("93") لا تجد شيئاً.
 * يقبل رقماً أو نصّاً ("93" أو "093" أو 93).
 */
export const ayahSelector = (surah, ayah) =>
  `[data-surah="${pad3(Number(surah))}"][data-aya="${pad3(Number(ayah))}"]`;

/** مخزنٌ بالذاكرة لنصّ SVG كل صفحةٍ — يمنع إعادة الجلب عند التنقّل ذهابًا وعودة. */
const svgCache = new Map();

export async function fetchPageSvg(pageNum) {
  const key = pad3(pageNum);
  if (svgCache.has(key)) return svgCache.get(key);
  const res = await fetch(`./mushaf-svg/${key}.svg`);
  if (!res.ok) throw new Error(`تعذّر تحميل صفحة SVG رقم ${pageNum}`);
  const text = await res.text();
  svgCache.set(key, text);
  return text;
}

/** هل الصفحة مخزّنةٌ بالذاكرة بعد؟ (لتفادي وميض التحميل عند إعادة العرض) */
export function cachedPageSvg(pageNum) {
  return svgCache.get(pad3(pageNum)) ?? null;
}

const HAS_LETTER = /[\u0621-\u063A\u0641-\u064A\u0671]/;

/** كلمات النصّ وحدها: دون علامات الوقف والحزب والسجدة المفصولة بمسافة. */
export const letterWords = (text) => text.split(/\s+/).filter((w) => HAS_LETTER.test(w));

/**
 * كلمات آيةٍ من نصّ صفحةٍ واحدة: {lines, wordLines, column, complete} أو null إن لم تكن فيها.
 * lines: رسمُ كلّ سطرٍ مطبوع. wordLines: رقم سطر كلّ كلمة (بترتيب letterWords نفسه).
 */
function ayahPartOfPage(svgText, surah, ayah) {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const all = [...doc.querySelectorAll(ayahSelector(surah, ayah))];
  // كلمات الآية وعلامة السجدة؛ دون دائرة رقم الآية وعلامة الحزب.
  const words = all.filter((el) => !['aya-mark', 'juz-star'].includes(el.getAttribute('data-type')));
  if (!words.length) return null;
  const rect = (doc.getElementById('md-page-inner')?.getAttribute('data-rect') ?? '').split(',').map(Number);
  const lines = [];
  const wordLines = [];
  let lineNo = null;
  words.forEach((el) => {
    // المعرّفات مكرّرةٌ مع الصفحة المعروضة خلف النافذة.
    el.removeAttribute('id');
    el.querySelectorAll('[id]').forEach((c) => c.removeAttribute('id'));
    if (el.getAttribute('data-line-number') !== lineNo) {
      lineNo = el.getAttribute('data-line-number');
      lines.push('');
    }
    lines[lines.length - 1] += el.outerHTML;
    // علامة الوقف عنصرٌ مستقلّ، وواو العطف مفصولةٌ عن كلمتها: لا تُعدّان كلمتين.
    if (HAS_LETTER.test(el.getAttribute('data-hafs') ?? '') && !el.hasAttribute('data-waw-alatf')) {
      wordLines.push(lines.length - 1);
    }
  });
  return {
    lines,
    wordLines,
    column: rect.length === 4 && rect.every(Number.isFinite) ? [rect[0], rect[2]] : null,
    complete: all.some((el) => el.getAttribute('data-type') === 'aya-mark'),
  };
}

/**
 * أجزاء آيةٍ من صفحاتها المطبوعة، جزءٌ لكلّ صفحة. دائرة رقم الآية تختمها، فإن غابت عن
 * الصفحة فالآية ممتدّةٌ إلى التالية. يُرفض الوعد إن تعذّر أيّ جزءٍ — لا تُعرض آيةٌ ناقصة.
 */
export async function loadAyahParts(surah, ayah, startPage) {
  const parts = [];
  for (let page = startPage; ; page += 1) {
    const part = ayahPartOfPage(await fetchPageSvg(page), surah, ayah);
    if (!part) throw new Error(`الآية ${surah}:${ayah} غير مكتملةٍ في الصفحة ${page}`);
    parts.push(part);
    if (part.complete) return parts;
  }
}

/**
 * مقتطفٌ من سطرين: سطر الكلمة رقم word والذي يليه من الآية،
 * أو الذي قبله إن كانت في آخر سطر. إن خالف عددُ كلمات النصّ (count)
 * عددَ كلمات الصفحة فموضع الكلمة غير مؤكّد ⇒ أوّل سطرين بلا تخمين.
 * cutStart/cutEnd: بقي من الآية شيءٌ قبل المقتطف/بعده.
 */
export function excerptParts(parts, { word, count }) {
  let part = parts[0];
  let from = 0;
  if (parts.reduce((n, p) => n + p.wordLines.length, 0) === count) {
    let w = word;
    for (const p of parts) {
      if (w < p.wordLines.length) {
        part = p;
        from = Math.max(0, Math.min(p.wordLines[w], p.lines.length - 2));
        break;
      }
      w -= p.wordLines.length;
    }
  }
  return [
    {
      ...part,
      lines: part.lines.slice(from, from + 2),
      cutStart: part !== parts[0] || from > 0,
      cutEnd: part !== parts[parts.length - 1] || from + 2 < part.lines.length,
    },
  ];
}

// هامش صندوق المحتوى — عموديّ آمن، وأفقيّ موجبٌ يضبط مقياس «المصحف الكامل» (~١٥٠٪).
// انظر التعليق المطوّل في MushafPage.jsx قبل تغييره.
const BBOX_MARGIN_Y = 4;
const BBOX_MARGIN_X = 7.36;

// عناصر غير قرآنيّةٍ تُخفى تماماً: ترويسة اسم السورة واسم الجزء، رقم الصفحة، علامات الحزب
// (۞ داخل السطر وعلامة الهامش)، وملاحظات الهامش (سجدة/سكتة). لا تحمل أيّ كلمةٍ من الآيات.
const HIDDEN_SELECTOR =
  '[data-type="juz-star"], [id*="margin-juz"], [id*="margin-sajda"], [id*="margin-sakta"], ' +
  '[id*="header-surah-name"], [id*="header-juz-name"], [id*="non-quranic-page-number"]';

// علامة السجدة (۩) وخطّها تبقيان ظاهرتين (من علامات المصحف في السطر) لكن لا تدخلان حساب
// صندوق القصّ، فلا تُزحزحان التوسيط.
const MEASURE_EXCLUDED_SELECTOR = '[data-type="sajda-mehrab"], [id^="md-sajda-line-"], [data-band-layer]';

/**
 * يضبط viewBox الصفحة على صندوق النصّ القرآنيّ الحقيقيّ (getBBox فعليّ، لا تقريب).
 * @param {SVGElement} svgEl
 * @param {{hideSurahNameLines?: boolean}} opts — hideSurahNameLines: تُخفى أسطر اسم
 *   السورة الداخلية (لوحتا ١ و٢ فقط) فتبقى البسملة والآيات وحدها متمركزة.
 */
export function cropSvgViewBox(svgEl, opts = {}) {
  if (!svgEl) return;
  try {
    if (opts.hideSurahNameLines) {
      svgEl.querySelectorAll('[data-type="surah-name"]').forEach((lineGroup) => {
        lineGroup.style.display = 'none';
      });
    }

    svgEl.querySelectorAll(HIDDEN_SELECTOR).forEach((el) => {
      el.style.display = 'none';
    });
    const excluded = svgEl.querySelectorAll(MEASURE_EXCLUDED_SELECTOR);
    const prevDisplay = [];
    excluded.forEach((el) => {
      prevDisplay.push(el.style.display);
      el.style.display = 'none';
    });
    const bodyBB = svgEl.getBBox();
    excluded.forEach((el, i) => {
      el.style.display = prevDisplay[i];
    });

    if (bodyBB && bodyBB.width > 0 && bodyBB.height > 0) {
      const x = bodyBB.x - BBOX_MARGIN_X;
      const y = bodyBB.y - BBOX_MARGIN_Y;
      const w = bodyBB.width + BBOX_MARGIN_X * 2;
      const h = bodyBB.height + BBOX_MARGIN_Y * 2;
      svgEl.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
    }
  } catch {
    /* getBBox قد يفشل نادراً قبل اكتمال التخطيط — نُبقي viewBox الأصليّ وقتها */
  }
}

/**
 * تعتيم كل ما هو خارج نطاق المقطع، وإبقاء المقطع (وترويسة سورته وبسملتها) واضحاً.
 *
 * يعتمد على وسوم الكلمات الموجودة أصلاً بملفّ SVG: `data-surah` و`data-aya`.
 * أسطر الترويسة/البسملة لا تحمل وسماً بسورتها، فنسبتها تُستنتج من أقرب سطرٍ نصّيّ
 * يليها (هي تسبق آيات سورتها دائماً في ترتيب الأسطر).
 *
 * @param {SVGElement} svgEl
 * @param {{surah:number, startAyah:number, endAyah:number, dimOpacity?:number}} range
 */
export function applySectionDim(svgEl, range) {
  if (!svgEl || !range) return;
  const surah = Number(range.surah);
  const from = Number(range.startAyah);
  const to = Number(range.endAyah);
  const dim = range.dimOpacity ?? 0.22;

  // ١) الكلمات: داخل النطاق ⇒ واضحة، خارجها ⇒ معتمة.
  svgEl.querySelectorAll('[data-surah][data-aya]').forEach((wordEl) => {
    const s = Number(wordEl.getAttribute('data-surah'));
    const a = Number(wordEl.getAttribute('data-aya'));
    const inRange = s === surah && a >= from && a <= to;
    wordEl.classList.toggle('mushaf-dim', !inRange);
    wordEl.classList.toggle('mushaf-in-range', inRange);
  });

  // ٢) أسطر الترويسة والبسملة: نسبتُها لسورتها من أوّل سطرٍ نصّيّ بعدها.
  const lineGroups = Array.from(svgEl.querySelectorAll('g[id^="md-line-"]'));
  lineGroups.forEach((lineEl, idx) => {
    const type = lineEl.getAttribute('data-type');
    if (type === 'text' || type === 'empty') return;
    let lineSurah = null;
    const probe = lineEl.querySelector('[data-surah]');
    if (probe) lineSurah = Number(probe.getAttribute('data-surah'));
    if (lineSurah == null) {
      for (let i = idx + 1; i < lineGroups.length; i++) {
        const w = lineGroups[i].querySelector('[data-surah][data-aya]');
        if (w) {
          lineSurah = Number(w.getAttribute('data-surah'));
          break;
        }
      }
    }
    // ترويسة الزاوية (الهامش) تتبع آخر سورةٍ بالصفحة عادةً — نُبقيها واضحةً دائماً
    // إن كانت من سورة المقطع أو بلا نسبةٍ مؤكّدة.
    const dimmed = lineSurah != null && lineSurah !== surah;
    lineEl.classList.toggle('mushaf-dim', dimmed);
  });

  // ٣) نجمة الجزء/علامات الهامش تبقى خفيفةً دائماً (ليست آياتٍ ولا تُشوِّش المقطع).
  svgEl.querySelectorAll('[data-type="juz-star"], [data-type="sajda-mehrab"]').forEach((el) => {
    el.classList.add('mushaf-dim');
  });
}

/**
 * يُطبّق قصّ الـviewBox + التعتيم على عنصر SVG مُدرَجٍ حديثاً، ثم يُعيده.
 * @param {SVGElement} svgEl
 * @param {{focus?: {surah:number,startAyah:number,endAyah:number}, hideSurahNameLines?: boolean}} opts
 */
export function prepareSvgPage(svgEl, opts = {}) {
  cropSvgViewBox(svgEl, { hideSurahNameLines: opts.hideSurahNameLines });
  if (opts.focus) applySectionDim(svgEl, opts.focus);
}

/**
 * أقرب كلمةٍ (عنصر [data-surah][data-aya]) لنقطةٍ على الشاشة.
 *
 * SVG لا يستقبل النقر إلا على الأجزاء المرسومة فعلاً من الحرف (visiblePainted)، فالنقر بين
 * الحروف أو الكلمات أو فوق السطر لا يصل لأيّ عنصر — كانت ٨٪ فقط من النقرات داخل النصّ تُصيب.
 * هنا نحسب المسافة من النقطة إلى مستطيل كل كلمةٍ؛ داخل المستطيل ⇒ المسافة ٠ (الأقرب لمركزها
 * يفوز عند التقاطع بين مستطيلات الكلمات)، ومن خارجه الأقرب بشرط ألّا يبعد أكثر من maxDist.
 *
 * @param {Element} root عنصر SVG (أو حاويته)
 * @param {number} maxDist أقصى بعدٍ مقبولٍ بالبكسل
 * @returns {Element|null}
 */
export function findWordAtPoint(root, clientX, clientY, maxDist = 16) {
  if (!root) return null;
  let best = null;
  let bestD = Infinity;
  let bestC = Infinity;
  root.querySelectorAll('[data-surah][data-aya]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return; // مخفيٌّ (علامة الحزب…)
    const dx = Math.max(r.left - clientX, 0, clientX - r.right);
    const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
    const d = Math.hypot(dx, dy);
    const c = Math.hypot(r.left + r.width / 2 - clientX, r.top + r.height / 2 - clientY);
    if (d < bestD || (d === bestD && c < bestC)) {
      best = el;
      bestD = d;
      bestC = c;
    }
  });
  return bestD <= maxDist ? best : null;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** يمسح شريط التظليل من نوعٍ معيّن ('tap' للآية المضغوطة، 'play' للآية الجارية). */
export function clearAyahBand(svgEl, kind) {
  svgEl?.querySelector(`[data-band-layer="${kind}"]`)?.remove();
}

/**
 * يرسم شريطاً ملوّناً شفّافاً خلف سطور الآية — تظليلٌ حقيقيٌّ كما في المصاحف الإلكترونيّة، بدل
 * الاكتفاء بتغيير لون الحرف (كان خفيّاً على النصّ الأسود). لكلّ سطرٍ تقع فيه كلماتُ الآية
 * مستطيلٌ يمتدّ من أوّل كلمةٍ منها إلى آخرها وبارتفاع السطر، وبين كلّ سطرين متتاليين مستطيلٌ
 * يصلهما. يُرسم في طبقةٍ خلف النصّ. المستطيلات بلونٍ كامل والشفافيّة على المجموعة (.mushaf-band)
 * في CSS، فلا يتضاعف اللون حيث تتداخل — لا تنقل الشفافيّة إلى rect.
 * (ملفّات SVG بلا transform، فإحداثيّات getBBox للكلمة والسطر في فضاءٍ واحد.)
 */
export function paintAyahBand(svgEl, surah, ayah, kind = 'tap') {
  if (!svgEl) return;
  clearAyahBand(svgEl, kind);
  const words = [...svgEl.querySelectorAll(ayahSelector(surah, ayah))];
  if (!words.length) return;

  const byLine = new Map();
  for (const w of words) {
    const line = w.closest('g[id^="md-line-"]');
    if (!line || !w.getBoundingClientRect().width) continue;
    if (!byLine.has(line)) byLine.set(line, []);
    byLine.get(line).push(w);
  }

  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('data-band-layer', kind);
  layer.setAttribute('class', `mushaf-band mushaf-band-${kind}`);
  layer.setAttribute('pointer-events', 'none');
  const PAD_X = 2.2;
  const PAD_Y = 1.2;
  const RADIUS = 3;
  const EDGE_SNAP = 3;
  const extent = (els) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    for (const el of els) {
      const b = el.getBBox();
      if (!b.width) continue;
      x0 = Math.min(x0, b.x);
      x1 = Math.max(x1, b.x + b.width);
    }
    return [x0, x1];
  };
  const addRect = (x0, x1, y0, y1, rx) => {
    const r = document.createElementNS(SVG_NS, 'rect');
    r.setAttribute('x', x0);
    r.setAttribute('y', y0);
    r.setAttribute('width', x1 - x0);
    r.setAttribute('height', y1 - y0);
    if (rx) r.setAttribute('rx', rx);
    layer.appendChild(r);
  };

  // أطراف السطور الممتلئة تتفاوت بأقلّ من وحدتين، فنحاذيها لعمود النصّ حتى تستقيم حافّة التظليل.
  const [colX0, colX1] = extent(svgEl.querySelectorAll('[data-surah][data-aya]'));
  const bands = [...byLine]
    .map(([line, ws]) => {
      const lb = line.getBBox();
      const [x0, x1] = extent(ws);
      return {
        x0: (x0 - colX0 < EDGE_SNAP ? colX0 : x0) - PAD_X,
        x1: (colX1 - x1 < EDGE_SNAP ? colX1 : x1) + PAD_X,
        y0: lb.y - PAD_Y,
        y1: lb.y + lb.height + PAD_Y,
      };
    })
    .sort((a, b) => a.y0 - b.y0);

  bands.forEach((b, i) => {
    addRect(b.x0, b.x1, b.y0, b.y1, RADIUS);
    const next = bands[i + 1];
    if (!next) return;
    // الوصلة من منتصف السطر إلى منتصف التالي: تسدّ الفراغ بينهما وتجاويف الزوايا المدوّرة.
    const x0 = Math.max(b.x0, next.x0);
    const x1 = Math.min(b.x1, next.x1);
    if (x1 - x0 > RADIUS * 2) addRect(x0, x1, (b.y0 + b.y1) / 2, (next.y0 + next.y1) / 2);
  });
  // خلف كلّ شيء: قبل أوّل عنصرٍ مرسوم (بعد title/desc)
  const firstDrawn = [...svgEl.children].find((c) => c.tagName === 'g');
  svgEl.insertBefore(layer, firstDrawn || null);
}
