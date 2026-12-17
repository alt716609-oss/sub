import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function ModalShell({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  children,
}: ModalShellProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#05070d]/80 backdrop-blur-md animate-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClass} bg-gradient-to-b from-[#131b2d] to-[#0c111d] border border-white/[0.1] rounded-2xl shadow-[0_28px_70px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden animate-modal-enter max-h-[90vh] supports-[height:100dvh]:max-h-[90dvh] flex flex-col`}
      >
        {(title || subtitle) && (
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/[0.07] bg-white/[0.015] flex items-center justify-between gap-3 sm:gap-4 shrink-0">
            <div className="min-w-0">
              {title && <h2 className="font-display text-base sm:text-lg font-bold text-white tracking-tight">{title}</h2>}
              {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="btn-surface w-8 h-8 rounded-lg text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
