// src/components/AyahFromPage.jsx
// آيةٌ واحدةٌ مقتطعةٌ من صفحتها المطبوعة (SVG) بأسطرها ومواضع كلماتها — لا خطّ ولا ترميز.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { loadAyahParts } from '../data/mushafSvg';

// عرض عمود النصّ في صفحات المصحف (بوحدات SVG): مقياسٌ واحدٌ لكلّ الآيات، فلا تتضخّم القصيرة.
const COLUMN_WIDTH = 246;
const PAD = 1.5;
// شبكةٌ معلَّقة: بعد هذه المهلة يظهر النصّ البديل، وتحلّ الصفحة محلّه إن وصلت لاحقاً.
const SLOW_MS = 4000;

function PagePart({ part, single }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const svg = ref.current;
    const b = svg.getBBox();
    let x0 = b.x;
    let x1 = b.x + b.width;
    // أكثر من سطر: عرض العمود كاملاً حتى تبقى أوائل الأسطر وأواخرها في مواضعها المطبوعة.
    if (part.column && !(single && part.lineCount === 1)) {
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
      style={{ display: 'block', height: 'auto', marginInline: 'auto' }}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: part.html }}
    />
  );
}

/**
 * @param {{surah:number, ayah:number, page:number, label?:string, className?:string, fallback:React.ReactNode}} props
 *   fallback: يُعرض إن تعذّر تحميل الصفحة. (استعمل key لكلّ آيةٍ حتى تُعاد الحالة.)
 */
export default function AyahFromPage({ surah, ayah, page, label, className, fallback }) {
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

  if (parts) {
    return (
      <div className={className} role="img" aria-label={label}>
        {parts.map((part, i) => (
          <PagePart key={i} part={part} single={parts.length === 1} />
        ))}
      </div>
    );
  }
  if (useFallback) return fallback ? <div className={className}>{fallback}</div> : null;
  return (
    <div className={className}>
      <p className="label2 animate-pulse">جارٍ تحميل الآية…</p>
    </div>
  );
}
