// src/components/SectionMushaf.jsx
// عرض مقطع الركعة على صفحة المصحف الحقيقيّة (SVG) مع تعتيم ما خارج المقطع.
// لماذا SVG لا النصّ المتدفّق؟ النصّ المتدفّق يعيد توزيع الكلمات على أسطرٍ من عندنا،
// فيقع تكرار البسملة وتفكّك الأسطر وانزياح رقم الآية؛ ملفّ الصفحة يحمل فواصل المطبعة
// نفسها ورسمها العثمانيّ كما هو، فلا شيء يُعاد تركيبه.
//
// مقطعٌ قد يمتدّ على صفحتين مطبوعتين (مثل الشرح ١-٨: نهايتها ٥٩٦ وبدايتها ٥٩٧) — تُعرض
// الصفحتان كـ"دفّةٍ" Carousel أفقيّةٍ قابلةٍ للسحب، بمؤشّر نقاطٍ Apple-style، وتنتقل
// تلقائيّاً للصفحة التالية لمّا تبلغ التلاوة أوّل آيةٍ منها (Auto-flip أثناء الاستماع).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import AYAH_PAGE_INDEX from '../data/ayah-page-index.json';
import { toArabicDigits } from '../data/mushafData';
import { cachedPageSvg, fetchPageSvg, cropSvgViewBox, applySectionDim, ayahSelector, findWordAtPoint, paintAyahBand, clearAyahBand } from '../data/mushafSvg';

/** صفحات السورة من أوّل آية المقطع إلى آخرها (قد يمتدّ المقطع على صفحتين). */
function pagesForRange(surah, startAyah, endAyah) {
  const arr = AYAH_PAGE_INDEX[String(surah)];
  if (!arr) return [];
  const from = arr[Math.max(0, startAyah - 1)];
  const to = arr[Math.min(arr.length - 1, endAyah - 1)] ?? from;
  if (!from) return [];
  const a = Math.min(from, to ?? from);
  const b = Math.max(from, to ?? from);
  const out = [];
  for (let p = a; p <= b; p++) out.push(p);
  return out;
}

/** أيّ صفحةٍ (من قائمة pages) تحمل آيةً معيّنةً — للتنقّل الآليّ مع الصوت. */
function pageIndexForAyah(surah, ayah, pages) {
  const arr = AYAH_PAGE_INDEX[String(surah)];
  if (!arr || ayah == null) return -1;
  const page = arr[Math.min(arr.length - 1, Math.max(0, ayah - 1))];
  return pages.indexOf(page);
}

function SvgPage({ pageNum, focus, onAyahTap, playingAyah }) {
  const [svg, setSvg] = useState(() => cachedPageSvg(pageNum));
  const [failed, setFailed] = useState(false);
  const hostRef = useRef(null);

  useEffect(() => {
    let alive = true;
    if (!svg && !failed) {
      fetchPageSvg(pageNum)
        .then((t) => alive && setSvg(t))
        .catch(() => alive && setFailed(true));
    }
    return () => {
      alive = false;
    };
  }, [pageNum, svg, failed]);

  // عودة الاتصال تعيد المحاولة تلقائياً.
  useEffect(() => {
    if (!failed) return undefined;
    const retry = () => setFailed(false);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failed]);

  /**
   * ملاءمة الصفحة للصندوق المتاح: العرض ١٠٠٪ يحكم على الجوال، لكن على الشاشات
   * العريضة/القصيرة يُقيَّد العرض بنسبة الصفحة × الارتفاع المتاح، فلا تُقتطع الصفحة
   * ولا تحتاج تمريراً عموديّاً (نفس سلوك «المصحف الكامل» الذي يملأ بلا قصّ).
   */
  const fitToBox = () => {
    const host = hostRef.current;
    const svgEl = host?.querySelector('svg');
    const box = host?.parentElement;
    if (!svgEl || !box) return;
    const vb = svgEl.viewBox && svgEl.viewBox.baseVal;
    if (!vb || !vb.width || !vb.height) return;
    const ratio = vb.width / vb.height;
    // العرض المتاح بعد حشوة الحاوية الأفقيّة (px-1)، وإلّا تجاوزت الصفحة حافّة الشاشة.
    const cs = getComputedStyle(box);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const availW = (box.clientWidth || host.clientWidth) - padX;
    const availH = box.clientHeight;
    if (!availW || !availH) return;
    const w = Math.min(availW, availH * ratio);
    svgEl.style.width = `${Math.round(w)}px`;
    svgEl.style.height = 'auto';
  };

  // القصّ + التعتيم بعد الإدراج مباشرةً (نفس قصّ «المصحف الكامل» حتى يتطابق المقياس).
  useEffect(() => {
    const el = hostRef.current?.querySelector('svg');
    if (!el) return;
    cropSvgViewBox(el);
    applySectionDim(el, focus);
    // فيضٌ/تمييز الآية الجاري تشغيلها
    el.querySelectorAll('.mushaf-playing').forEach((n) => n.classList.remove('mushaf-playing'));
    clearAyahBand(el, 'play');
    if (playingAyah != null) {
      el.querySelectorAll(ayahSelector(focus.surah, playingAyah)).forEach((n) =>
        n.classList.add('mushaf-playing'),
      );
      paintAyahBand(el, focus.surah, playingAyah, 'play');
    }
    fitToBox();
  }, [svg, focus, playingAyah]);

  useEffect(() => {
    // نراقب الصندوق نفسه لا النافذة: ظهور صفّ المشغّل يقلّص المساحة دون تغيّر حجم الشاشة.
    const box = hostRef.current?.parentElement;
    if (!box) return undefined;
    const ro = new ResizeObserver(fitToBox);
    ro.observe(box);
    return () => ro.disconnect();
  }, [svg]);

  const handleClick = (e) => {
    const wordEl =
      e.target.closest?.('[data-surah][data-aya]') ||
      findWordAtPoint(hostRef.current, e.clientX, e.clientY);
    if (!wordEl) return;
    const s = Number(wordEl.getAttribute('data-surah'));
    const a = Number(wordEl.getAttribute('data-aya'));
    if (s !== Number(focus.surah)) return;
    if (a < focus.startAyah || a > focus.endAyah) return;
    onAyahTap?.(a);
  };

  if (!svg && failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-[14px] font-semibold">تعذّر تحميل الصفحة — تأكّد من الاتصال بالإنترنت</p>
        <button type="button" onClick={() => setFailed(false)} className="btn-tinted">
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <p className="animate-pulse text-sm opacity-60">جارٍ تحميل الصفحة…</p>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full items-center justify-center overflow-hidden px-1">
      <div
        ref={hostRef}
        onClick={handleClick}
        className="section-mushaf-svg w-full select-none"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}

export default function SectionMushaf({ surah, startAyah, endAyah, onAyahTap, playingAyah }) {
  const pages = useMemo(() => pagesForRange(surah, startAyah, endAyah), [surah, startAyah, endAyah]);
  const focus = useMemo(
    () => ({
      surah: Number(surah),
      startAyah: Number(startAyah),
      endAyah: Number(endAyah),
    }),
    [surah, startAyah, endAyah],
  );
  const multiPage = pages.length > 1;

  const [index, setIndex] = useState(0);
  // الصفحة الحاليّة تُعاد للصفحة الأولى عند تغيّر المقطع نفسه (ركعةٌ جديدة).
  useEffect(() => setIndex(0), [surah, startAyah, endAyah]);

  // Auto-flip: لمّا تنتقل التلاوة لآيةٍ تقع في الصفحة التالية/السابقة، نقلب تلقائيّاً.
  useEffect(() => {
    if (!multiPage || playingAyah == null) return;
    const i = pageIndexForAyah(focus.surah, playingAyah, pages);
    if (i >= 0 && i !== index) setIndex(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingAyah]);

  // ===== السحب اللمسيّ/الفأريّ بين صفحات المقطع (Carousel أفقيّ، RTL آمن) =====
  const trackRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, dx: 0 });
  const [dragDx, setDragDx] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (e) => {
    if (!multiPage) return;
    dragRef.current = { active: true, startX: e.clientX, dx: 0 };
    setDragging(true);
  };
  const onPointerMove = (e) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    dragRef.current.dx = dx;
    setDragDx(dx);
  };
  const endDrag = () => {
    if (!dragRef.current.active) return;
    const dx = dragRef.current.dx;
    const w = trackRef.current?.clientWidth || 1;
    const threshold = w * 0.18;
    // المصحف مجلَّدٌ من اليمين: الصفحة الأولى يميناً والتالية على يسارها. فسحبُ الصفحة
    // لليمين (dx > 0) يكشف التالية، وسحبها لليسار (dx < 0) يرجع للسابقة — كقلب المصحف الورقيّ.
    if (dx > threshold && index < pages.length - 1) setIndex(index + 1);
    else if (dx < -threshold && index > 0) setIndex(index - 1);
    dragRef.current = { active: false, startX: 0, dx: 0 };
    setDragging(false);
    setDragDx(0);
  };

  // التعتيم الناعم: أيّ كلمةٍ خارج المقطع تصير 0.22 بشفافيةٍ متحرّكة.
  const css = `
    .section-mushaf-svg svg { width: 100%; height: auto; display: block; margin-inline: auto; }
    .section-mushaf-svg svg path { fill: currentColor !important; }
    .section-mushaf-svg svg [data-surah][data-aya] { transition: opacity .3s ease; cursor: pointer; }
    .section-mushaf-svg svg .mushaf-dim { opacity: .22; }
    .section-mushaf-svg svg .mushaf-in-range { opacity: 1; }
    .section-mushaf-svg svg .mushaf-playing { opacity: 1 !important; }
    .section-mushaf-svg svg .mushaf-band rect { fill: var(--accent); opacity: 0.26; }
  `;

  if (!pages.length) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <p className="text-sm opacity-60">تعذّر تحديد صفحة المقطع</p>
      </div>
    );
  }

  // الشرائح مرتَّبةٌ عكسيّاً (الصفحة ٠ في أقصى اليمين)، فالصفحة index تبعد عن الحافّة اليمنى
  // بـ(n-1-index) شريحةً: نزيح المسار بقدرها، ويكبر الإزاحة (إلى اليمين) كلّما تقدّمنا.
  const baseOffsetPercent = -(pages.length - 1 - index) * 100;
  const dragOffsetPercent = trackRef.current?.clientWidth
    ? (dragDx / trackRef.current.clientWidth) * 100
    : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <style>{css}</style>
      <div
        ref={trackRef}
        dir="ltr"
        className="relative min-h-0 flex-1 touch-pan-y overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
      >
        {/*
          dir="ltr" هنا مقصودٌ: المسار نفسه بنيةٌ هندسيّةٌ بحتة (شرائح متتابعة + translateX)،
          لا نصّاً — لو تُرك موروثاً RTL من الصفحة، يعكس Flexbox ترتيب الشرائح بصريّاً
          (الشريحة الأولى تُرسَم على اليمين لا اليسار)، فيتعارض مع حساب translateX السالب
          ويخرج كلا الشريحتين عن نافذة العرض (هذا كان سبب "الصفحة البيضاء الفارغة" الحقيقيّ).
          محتوى كل شريحةٍ (صفحة SVG) غير متأثّرٍ بهذا — الاتّجاه هنا للحاوية فقط.
        */}
        <div
          className="flex h-full"
          style={{
            width: `${pages.length * 100}%`,
            transform: `translateX(${baseOffsetPercent / pages.length + dragOffsetPercent / pages.length}%)`,
            transition: dragging ? 'none' : 'transform 0.32s cubic-bezier(0.25,0.46,0.45,0.94)',
          }}
        >
          {[...pages].reverse().map((p) => (
            // كل شريحةٍ عرضها = ١/عدد الصفحات بالضبط من عرض المسار (لا ١٠٠٪ كاملة) —
            // هذا هو إصلاح علّة "الصفحة الثانية فارغة": عرضٌ خاطئ (١٠٠٪) كان يجعل كل
            // شريحةٍ بعرض المسار الكامل (= عرض الشاشة × عدد الصفحات)، فيقع المحتوى
            // المُمركَز داخلها خارج نافذة العرض المرئيّة بعد الانزلاق.
            <div
              key={p}
              className="h-full shrink-0"
              style={{ width: `${100 / pages.length}%` }}
            >
              <SvgPage
                pageNum={p}
                focus={focus}
                onAyahTap={onAyahTap}
                playingAyah={playingAyah}
              />
            </div>
          ))}
        </div>
      </div>

      {/* خانةٌ محجوزةٌ دائماً (١٨px) حتى يتطابق حجم الصفحة سواءٌ كان المقطع في وجهٍ أو أكثر.
          الرقم من ترقيم المصحف الشريف (لا "صفحة ١ من ٢")، والنقاط عند تعدّد الأوجه فقط. */}
      <div className="flex h-[18px] shrink-0 items-center justify-center gap-1.5">
        {multiPage &&
          pages.map((p, i) => (
            <button
              key={p}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`الانتقال إلى صفحة ${toArabicDigits(p)}`}
              aria-current={i === index}
              className="flex h-full items-center justify-center px-0.5"
            >
              <span
                className="rounded-full transition-all duration-200"
                style={{
                  width: i === index ? 14 : 6,
                  height: 6,
                  backgroundColor:
                    i === index ? 'var(--accent)' : 'color-mix(in srgb, var(--text-quran) 30%, transparent)',
                }}
              />
            </button>
          ))}
        <span className="text-[10px] font-semibold leading-none tabular-nums opacity-60">
          {toArabicDigits(pages[index] ?? pages[0])}
        </span>
      </div>
    </div>
  );
}
