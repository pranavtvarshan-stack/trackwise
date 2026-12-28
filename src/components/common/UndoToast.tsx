import React, { useEffect, useState } from 'react';
import { Undo2, X } from 'lucide-react';

interface UndoToastProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

const VISIBLE_MS = 10_000;

/** Offers to undo the last action. It leaves after 10 seconds, but waits while pointed at or focused. */
export const UndoToast: React.FC<UndoToastProps> = ({ message, onUndo, onDismiss }) => {
  const [isHeld, setIsHeld] = useState(false);

  useEffect(() => {
    if (isHeld) return;
    const timer = setTimeout(onDismiss, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [isHeld, onDismiss]);

  return (
    <div
      role="status"
      onMouseEnter={() => setIsHeld(true)}
      onMouseLeave={() => setIsHeld(false)}
      onFocus={() => setIsHeld(true)}
      onBlur={() => setIsHeld(false)}
      className="on-hero max-w-full pl-4 pr-1.5 py-1.5 bg-hero text-hero-fg text-sm font-medium rounded-2xl shadow-overlay flex items-center gap-2 animate-fade-in"
    >
      <span className="min-w-0">{message}</span>
      <button
        type="button"
        onClick={onUndo}
        className="min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 font-semibold text-hero-gold hover:bg-hero-line transition-colors"
      >
        <Undo2 size={16} aria-hidden="true" />
        Undo
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="w-10 h-11 flex-shrink-0 rounded-xl inline-flex items-center justify-center text-hero-muted hover:text-hero-fg hover:bg-hero-line transition-colors"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
};
