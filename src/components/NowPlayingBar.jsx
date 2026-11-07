// src/components/NowPlayingBar.jsx
// مشغّل «الآن يُشغَّل» بأسلوب Apple — موحَّدٌ بين «صفحة المقطع» و«المصحف الكامل»:
// تقديم/تأخير بالآية، تشغيل/إيقاف، تكرار، واسم القارئ (نقرةٌ تفتح قائمة تبديله).
// inline: يندمج داخل لوحةٍ أخرى (شاشة المراجعة) بدل أن يطفو فوق الشاشة (المصحف الكامل).
import React, { useState } from 'react';
import { Check, Pause, Play, Repeat, SkipBack, SkipForward, X } from 'lucide-react';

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

  // inline = صفٌّ مضغوطٌ بارتفاع صفّ أزرار شاشة المراجعة (٥٢px) يحلّ محلّه أثناء التشغيل،
  // فلا يغطّي المصحف ولا يغيّر مساحته. غير inline = لوحةٌ عائمةٌ (المصحف الكامل).
  const ghostBtn = `flex ${
    inline ? 'h-8 w-8' : 'h-9 w-9'
  } shrink-0 items-center justify-center rounded-full text-[var(--accent)] transition active:scale-[0.9] disabled:opacity-30`;
  const iconBtn = inline ? 'h-8 w-8' : 'h-9 w-9';

  const panel = (
    <div
      className={`pointer-events-auto flex w-full items-center ${
        inline
          ? 'rise-in h-[52px] min-w-0 flex-1 gap-0.5 rounded-2xl bg-[var(--fill)] px-1.5'
          : 'glass-strong max-w-lg gap-1.5 rounded-[24px] px-2.5 py-2 shadow-[0_14px_40px_-12px_rgba(40,20,5,0.4)]'
      }`}
    >
      <button type="button" onClick={onPrev} disabled={!canPrev} aria-label="الآية السابقة" className={ghostBtn}>
        <SkipBack className="h-[17px] w-[17px]" strokeWidth={1.9} fill="currentColor" />
      </button>

      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={isPlaying ? 'إيقافٌ مؤقّت' : 'تشغيل'}
        className={`flex ${inline ? 'h-10 w-10' : 'h-11 w-11'} shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] transition active:scale-[0.92]`}
      >
        {isPlaying ? (
          <Pause className="h-5 w-5" strokeWidth={2} fill="currentColor" />
        ) : (
          <Play className="h-5 w-5" strokeWidth={2} fill="currentColor" />
        )}
      </button>

      <button type="button" onClick={onNext} disabled={!canNext} aria-label="الآية التالية" className={ghostBtn}>
        <SkipForward className="h-[17px] w-[17px]" strokeWidth={1.9} fill="currentColor" />
      </button>

      <div className="relative mx-1 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setPickerOpen((v) => !v)}
          aria-expanded={pickerOpen}
          className="flex w-full min-w-0 flex-col items-start text-right"
        >
          <span className="w-full truncate text-[13px] font-bold leading-tight">{title}</span>
          <span className="w-full truncate text-[11px] font-semibold leading-tight text-[var(--accent)]">
            {reciterName} {subtitle ? `· ${subtitle}` : ''}
          </span>
        </button>

        {pickerOpen && (
          <>
            <button
              type="button"
              aria-label="إغلاق قائمة القرّاء"
              className="fixed inset-0 z-10 cursor-default"
              onClick={() => setPickerOpen(false)}
            />
            <div className="dialog-panel glass-strong absolute bottom-full right-0 z-20 mb-2 max-h-64 w-60 overflow-y-auto rounded-2xl p-1.5 shadow-[0_16px_40px_-10px_rgba(0,0,0,0.4)]">
              {reciters.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onPickReciter(r.id);
                    setPickerOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-right text-[13.5px] font-semibold transition active:bg-[var(--fill)]"
                >
                  <span>{r.name}</span>
                  {r.id === currentReciterId && (
                    <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={2.6} />
                  )}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={onToggleRepeat}
        aria-label="تكرار الآية"
        aria-pressed={repeatOne}
        className={`flex ${iconBtn} shrink-0 items-center justify-center rounded-full transition active:scale-[0.9] ${
          repeatOne ? 'bg-[var(--fill-strong)] text-[var(--accent)]' : 'label2'
        }`}
      >
        <Repeat className="h-4 w-4" strokeWidth={1.9} />
      </button>

      <button
        type="button"
        onClick={onClose}
        aria-label="إغلاق المشغّل"
        className={`label2 flex ${iconBtn} shrink-0 items-center justify-center rounded-full transition active:scale-[0.9]`}
      >
        <X className="h-4 w-4" strokeWidth={2} />
      </button>
    </div>
  );

  if (inline) return panel;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-2 pb-[max(12px,env(safe-area-inset-bottom))]"
    >
      {panel}
    </div>
  );
}
