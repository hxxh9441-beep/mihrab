// src/components/NowPlayingBar.jsx
// شريط تحكّمٍ عائمٌ بأسلوب iOS (Now Playing) — موحَّدٌ بين «صفحة المقطع» و«المصحف الكامل»:
// تقديم/تأخير بالآية، تشغيل/إيقاف، تكرار، واسم القارئ (نقرةٌ تفتح قائمة تبديله).
import React, { useState } from 'react';
import { Pause, Play, Repeat, SkipBack, SkipForward, X } from 'lucide-react';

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
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  if (!visible) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-1.5 pb-[max(10px,env(safe-area-inset-bottom))]"
      style={{ pointerEvents: 'none' }}
    >
      <div
        className="pointer-events-auto flex w-full max-w-lg items-center gap-2 rounded-[18px] px-3 py-2 backdrop-blur-2xl"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-card) 68%, transparent)',
          boxShadow: '0 8px 28px -6px rgba(0,0,0,0.28), 0 0 0 1px var(--glass-border, var(--border))',
        }}
      >
        <button
          type="button"
          onClick={onPrev}
          disabled={!canPrev}
          aria-label="الآية السابقة"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--accent)] transition active:scale-[0.92] disabled:opacity-30"
        >
          <SkipBack className="h-4 w-4" strokeWidth={1.9} />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'إيقافٌ مؤقّت' : 'تشغيل'}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] transition active:scale-[0.93]"
        >
          {isPlaying ? (
            <Pause className="h-4.5 w-4.5" strokeWidth={2} />
          ) : (
            <Play className="h-4.5 w-4.5" strokeWidth={2} />
          )}
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={!canNext}
          aria-label="الآية التالية"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--accent)] transition active:scale-[0.92] disabled:opacity-30"
        >
          <SkipForward className="h-4 w-4" strokeWidth={1.9} />
        </button>

        <div className="relative mx-1 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="flex w-full min-w-0 flex-col items-start text-right"
          >
            <span className="w-full truncate text-[12.5px] font-semibold leading-tight">
              {title}
            </span>
            <span className="w-full truncate text-[10.5px] font-medium leading-tight text-[var(--accent)]">
              {reciterName} {subtitle ? `· ${subtitle}` : ''}
            </span>
          </button>

          {pickerOpen && (
            <div
              className="absolute bottom-full right-0 z-10 mb-2 max-h-56 w-56 overflow-y-auto rounded-2xl p-1.5"
              style={{
                backgroundColor: 'var(--bg-card)',
                boxShadow: '0 10px 30px -6px rgba(0,0,0,0.3), 0 0 0 1px var(--border)',
              }}
            >
              {reciters.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onPickReciter(r.id);
                    setPickerOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[12.5px] font-medium transition ${
                    r.id === currentReciterId ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
                  }`}
                >
                  {r.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleRepeat}
          aria-label="تكرار الآية"
          aria-pressed={repeatOne}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition active:scale-[0.92] ${
            repeatOne ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : 'text-[var(--text-quran)]/50'
          }`}
        >
          <Repeat className="h-3.5 w-3.5" strokeWidth={1.9} />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق المشغّل"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-quran)]/50 transition active:scale-[0.92]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.9} />
        </button>
      </div>
    </div>
  );
}
