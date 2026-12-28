import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Stops the dialog from being closed while something irreversible is running. */
  busy?: boolean;
}

export const Dialog: React.FC<DialogProps> = ({ title, onClose, children, busy = false }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // In an open dropdown, Escape closes only the list
      if (e.target instanceof HTMLOptionElement) return;
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  return (
    <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 animate-scrim">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-sheet bg-surface rounded-t-3xl sm:rounded-2xl border border-line shadow-overlay max-w-md w-full max-h-[92dvh] overflow-y-auto"
      >
        <div className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h3 className="text-base font-semibold text-fg">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="icon-btn -mr-2 disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>
        {children}
        </div>
        <div className="pb-safe" />
      </div>
    </div>
  );
};
