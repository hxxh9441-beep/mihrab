// src/components/AyahFromPage.jsx
// آيةٌ واحدةٌ مقتطعةٌ من صفحتها المطبوعة (SVG) بأسطرها ومواضع كلماتها — لا خطّ ولا ترميز.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { excerptParts, loadAyahParts } from '../data/mushafSvg';

// عرض عمود النصّ في صفحات المصحف (بوحدات SVG): مقياسٌ واحدٌ لكلّ الآيات، فلا تتضخّم القصيرة.
const COLUMN_WIDTH = 246;
const PAD = 1.5;
// شبكةٌ معلَّقة: بعد هذه المهلة يظهر النصّ البديل، وتحلّ الصفحة محلّه إن وصلت لاحقاً.
const SLOW_MS = 4000;

function PagePart({ part, single, align }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const svg = ref.current;
    const b = svg.getBBox();
    let x0 = b.x;
    let x1 = b.x + b.width;
    // أكثر من سطر: عرض العمود كاملاً حتى تبقى أوائل الأسطر وأواخرها في مواضعها المطبوعة.
    if (part.column && !(single && part.lines.length === 1)) {
      x0 = Math.min(x0, part.column[0]);
      x1 = Math.max(x1, part.column[1]);
    }
    const w = x1 - x0 + PAD * 2;
    svg.setAttribute('viewBox', `${x0 - PAD} ${b.y - PAD} ${w} ${b.height + PAD * 2}`);
    svg.style.width = `${Math.min(100, (w / COLUMN_WIDTH) * 100)}%`;
  }, [part, single]);
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      fill="currentColor"
      style={{ display: 'block', height: 'auto', marginInline: align === 'start' ? '0 auto' : 'auto' }}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: part.lines.join('') }}
    />
  );
}

/**
 * onShown: يُستدعى بالأجزاء المعروضة فعلاً (لا مع البديل النصّيّ).
 * @param {{surah:number, ayah:number, page:number, label?:string, className?:string, align?:'center'|'start', excerpt?:{word:number,count:number}, loading?:React.ReactNode, fallback:React.ReactNode}} props
 *   excerpt: {word, count} لعرض سطرين حول كلمةٍ بدل الآية كاملة (انظر excerptParts).
 *   loading: ما يُعرض أثناء التحميل. fallback: يُعرض إن تعذّر تحميل الصفحة. (استعمل key لكلّ آيةٍ حتى تُعاد الحالة.)
 */
export default function AyahFromPage({
  surah,
  ayah,
  page,
  label,
  className,
  align = 'center',
  excerpt,
  loading = <p className="label2 animate-pulse">جارٍ تحميل الآية…</p>,
  fallback,
  onShown,
}) {
  const [parts, setParts] = useState(null);
  const [useFallback, setUseFallback] = useState(false);

  useLayoutEffect(() => {
    let alive = true;
    const slow = setTimeout(() => alive && setUseFallback(true), SLOW_MS);
    loadAyahParts(surah, ayah, page)
      .then((p) => alive && setParts(p))
      .catch(() => alive && setUseFallback(true))
      .finally(() => clearTimeout(slow));
    return () => {
      alive = false;
      clearTimeout(slow);
    };
  }, [surah, ayah, page]);

  const word = excerpt?.word;
  const count = excerpt?.count;
  const shown = useMemo(
    () => (parts && word != null ? excerptParts(parts, { word, count }) : parts),
    [parts, word, count],
  );

  useLayoutEffect(() => {
    if (shown) onShown?.(shown);
  }, [shown, onShown]);

  if (shown) {
    return (
      <div
        className={className}
        // سطرٌ واحدٌ في مكانٍ محجوزٍ لسطرين (AyahExcerpt): يتوسّطه.
        style={excerpt && shown[0].lines.length === 1 ? { marginBlock: 'auto' } : undefined}
        role="img"
        aria-label={label}
      >
        {shown.map((part, i) => (
          <PagePart key={i} part={part} single={shown.length === 1} align={align} />
        ))}
      </div>
    );
  }
  if (useFallback) return fallback ? <div className={className}>{fallback}</div> : null;
  return <div className={className}>{loading}</div>;
}

// ارتفاع أعلى سطرين متتاليين من آيةٍ في المصحف كلّه (بوحدات SVG)، مع الهامش.
const EXCERPT_HEIGHT = 66;
// مهلةٌ قصيرة قبل التحميل، فلا تُجلب صفحاتُ نتائجٍ عابرةٍ أثناء الكتابة أو التمرير السريع.
const SETTLE_MS = 150;

/**
 * سطران من آيةٍ في قائمة: مكانٌ محجوزٌ ثابت الارتفاع، ولا تُحمَّل الصفحة إلّا عند ظهوره على الشاشة.
 */
export function AyahExcerpt(props) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (visible) return undefined;
    let timer = null;
    const io = new IntersectionObserver(([e]) => {
      clearTimeout(timer);
      if (e.isIntersecting) timer = setTimeout(() => setVisible(true), SETTLE_MS);
    });
    io.observe(ref.current);
    return () => {
      clearTimeout(timer);
      io.disconnect();
    };
  }, [visible]);
  return (
    // ٤rem: ارتفاع سطرَي النصّ البديل، فلا تقفز القائمة إن حلّ محلّ الرسم.
    <div ref={ref} className="flex w-full flex-col" style={{ aspectRatio: `${COLUMN_WIDTH} / ${EXCERPT_HEIGHT}`, minHeight: '4rem' }}>
      {visible && <AyahFromPage align="start" loading={null} {...props} />}
    </div>
  );
}
