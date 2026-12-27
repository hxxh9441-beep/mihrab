// src/components/NowPlayingBar.jsx
// مشغّل «الآن يُشغَّل» بأسلوب Apple — موحَّدٌ بين «صفحة المقطع» و«المصحف الكامل»:
// تقديم/تأخير بالآية، تشغيل/إيقاف، تكرار، واسم القارئ (نقرةٌ تفتح قائمة تبديله).
// inline: يندمج داخل لوحةٍ أخرى (شاشة المراجعة) بدل أن يطفو فوق الشاشة (المصحف الكامل).
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pause, Play, Repeat, SkipBack, SkipForward, X } from 'lucide-react';
import Sheet from './Sheet';

export default function NowPlayingBar({
  visible,
  title,
  subtitle,
  reciterName,
  reciters,
  currentReciterId,
  onPickReciter,
  isPlaying,
  onTogglePlay,
  onPrev,
  onNext,
  canPrev = true,
  canNext = true,
  repeatOne,
  onToggleRepeat,
  onClose,
  inline = false,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  if (!visible) return null;

  // inline = صفٌّ كاملٌ مستقلٌّ داخل لوحة شاشة المراجعة (ضمن تدفّق الصفحة فلا يغطّي المصحف).
  // غير inline = لوحةٌ عائمةٌ (المصحف الكامل). على الشاشات الضيّقة تُختصر الفراغات لا الأزرار،
  // حتى يبقى لاسم السورة والقارئ متّسعٌ.
  // الترتيب RTL (السابق يميناً والتالي يساراً) وأيقونات lucide مرسومةٌ لـLTR فتُعكس لتشير إلى الخارج.
  const btnSize = inline ? 'h-8 w-8 min-[360px]:h-9 min-[360px]:w-9' : 'h-9 w-9';
  // مساحة اللمس في inline: ٤٤px عرضاً على الأقلّ — تمتدّ (after) إلى حافّة اللوحة أو طرف خانة الاسم،
  // فلا تتّسع الأزرار نفسها على حساب اسم السورة.
  const hit = (side) =>
    inline ? `relative after:absolute after:inset-y-[-8px] ${side === 'start' ? 'after:-right-4 after:left-0' : 'after:-left-4 after:right-0'}` : '';
  const ghostBtn = `flex ${btnSize} shrink-0 items-center justify-center rounded-full text-[var(--accent)] transition active:scale-[0.9] disabled:opacity-30`;

  const panel = (
    <div
      className={`pointer-events-auto flex w-full items-center ${
        inline
          ? 'rise-in h-12 min-w-0 rounded-[15px] bg-[var(--fill)] px-1 min-[380px]:gap-0.5 min-[380px]:px-1.5'
          : 'glass-strong max-w-lg rounded-[24px] px-1 py-2 min-[390px]:gap-1.5 min-[390px]:px-2.5 shadow-[0_14px_40px_-12px_rgba(40,20,5,0.4)]'
      }`}
    >
      <button type="button" onClick={onPrev} disabled={!canPrev} aria-label="الآية السابقة" className={`${ghostBtn} ${hit('start')}`}>
        <SkipBack className="h-[17px] w-[17px] -scale-x-100" strokeWidth={1.9} fill="currentColor" />
      </button>

      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={isPlaying ? 'إيقافٌ مؤقّت' : 'تشغيل'}
        className={`flex ${inline ? 'relative z-10 h-[38px] w-[38px] after:absolute after:-inset-x-[3px] after:-inset-y-[5px]' : 'h-11 w-11'} shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] transition active:scale-[0.92]`}
      >
        {isPlaying ? (
          <Pause className="h-5 w-5" strokeWidth={2} fill="currentColor" />
        ) : (
          <Play className="h-5 w-5" strokeWidth={2} fill="currentColor" />
        )}
      </button>

      <button type="button" onClick={onNext} disabled={!canNext} aria-label="الآية التالية" className={`${ghostBtn} ${hit('end')}`}>
        <SkipForward className="h-[17px] w-[17px] -scale-x-100" strokeWidth={1.9} fill="currentColor" />
      </button>

      <div className="mx-0.5 min-w-0 flex-1 self-stretch min-[380px]:mx-1">
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={pickerOpen}
          className="flex h-full w-full min-w-0 flex-col items-start justify-center text-right"
        >
          <span className="w-full truncate text-[13px] font-bold leading-tight max-[359px]:text-[11.5px]">{title}</span>
          <span className="w-full truncate text-[11px] font-semibold leading-tight text-[var(--accent)] max-[339px]:text-[10.5px]">
            {reciterName} {subtitle ? `· ${subtitle}` : ''}
          </span>
        </button>

      </div>

      <button
        type="button"
        onClick={onToggleRepeat}
        aria-label="تكرار الآية"
        aria-pressed={repeatOne}
        className={`flex ${btnSize} ${hit('start')} shrink-0 items-center justify-center rounded-full transition active:scale-[0.9] ${
          repeatOne ? 'bg-[var(--fill-strong)] text-[var(--accent)]' : 'label2'
        }`}
      >
        <Repeat className="h-4 w-4" strokeWidth={1.9} />
      </button>

      <button
        type="button"
        onClick={onClose}
        aria-label="إغلاق المشغّل"
        className={`label2 flex ${btnSize} ${hit('end')} shrink-0 items-center justify-center rounded-full transition active:scale-[0.9]`}
      >
        <X className="h-4 w-4" strokeWidth={2} />
      </button>
    </div>
  );

  // في body مباشرةً: اللوحة الزجاجيّة (backdrop-filter) تحبس العناصر fixed داخلها، فكانت القائمة تُقصّ
  // عند حافّة الشاشة ولا تُغلقها اللمسة خارجها.
  const picker =
    pickerOpen &&
    createPortal(
      <Sheet title="اختيار القارئ" onClose={() => setPickerOpen(false)}>
        <div className="card mb-2 overflow-hidden">
          {reciters.map((r, i) => (
            <React.Fragment key={r.id}>
              {i > 0 && <div className="hairline" />}
              <button
                type="button"
                onClick={() => {
                  onPickReciter(r.id);
                  setPickerOpen(false);
                }}
                className="pressable flex min-h-[50px] w-full items-center justify-between gap-3 px-4 py-2 text-right text-[16px] font-semibold"
              >
                <span>{r.name}</span>
                {r.id === currentReciterId && (
                  <Check className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={2.4} />
                )}
              </button>
            </React.Fragment>
          ))}
        </div>
      </Sheet>,
      document.body,
    );

  if (inline)
    return (
      <>
        {panel}
        {picker}
      </>
    );

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-2 pb-[max(12px,env(safe-area-inset-bottom))]"
    >
      {panel}
      {picker}
    </div>
  );
}
