// src/components/Sheet.jsx
// ورقةٌ سفليّةٌ زجاجيّة مشتركة (شاشة المقاطع، المراجعة، التفسير).
import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/** ورقةٌ سفليّة (Sheet): تنزلق من أسفل الشاشة على الجوّال، وتتوسّط على الشاشات العريضة. */
export default function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet-backdrop absolute inset-0" onClick={onClose} />
      <div className="sheet-panel glass-strong relative flex max-h-[92dvh] w-full flex-col rounded-t-[28px] sm:max-w-xl sm:rounded-[28px]">
        <div className="mx-auto mt-2 h-[5px] w-9 shrink-0 rounded-full bg-[var(--text-quran)]/20 sm:hidden" />
        <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-3">
          <h3 className="text-[18px] font-extrabold">{title}</h3>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="icon-btn relative !h-8 !w-8 after:absolute after:-inset-1.5">
            <X className="h-4 w-4" strokeWidth={2.4} />
          </button>
        </div>
        <div className="custom-scroll overflow-y-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}
