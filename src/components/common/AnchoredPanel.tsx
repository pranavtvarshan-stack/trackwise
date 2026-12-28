import React, { forwardRef, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from './useEscape';

const WIDTH = 320;
const GAP = 8;

interface AnchoredPanelProps {
  label: string;
  /** The button it belongs to. */
  anchor: DOMRect;
  /** A little more than the panel's real height, to decide which side of the button has room. */
  height: number;
  onClose: () => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  children: React.ReactNode;
}

/** A small window next to the button that opened it on a computer, and at the bottom of the screen on a phone. */
export const AnchoredPanel = forwardRef<HTMLDivElement, AnchoredPanelProps>(
  ({ label, anchor, height, onClose, onKeyDown, children }, ref) => {
    const inner = useRef<HTMLDivElement>(null);
    useEscape(onClose);

    const handleKeyDown = (e: React.KeyboardEvent) => {
      e.stopPropagation(); // the app's own shortcuts stay off while this is open
      if (e.key !== 'Tab') return onKeyDown?.(e);
      const items = [...inner.current!.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]):not(:disabled)')];
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    };

    // Below the button, or above it if there is no room. Never outside the window or under its scrollbar.
    const below = anchor.bottom + 6;
    const top = below + height + GAP <= window.innerHeight ? below : Math.max(GAP, Math.min(anchor.top - 6, window.innerHeight - GAP) - height);
    const left = Math.max(GAP, Math.min(anchor.left, document.documentElement.clientWidth - WIDTH - GAP));

    return createPortal(
      <div
        ref={ref}
        className="fixed inset-0 z-[60] max-sm:flex max-sm:items-end max-sm:bg-black/50 animate-scrim"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            e.preventDefault();
            onClose();
          }
        }}
      >
        <div
          ref={inner}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          onKeyDown={handleKeyDown}
          style={{ '--x': `${left}px`, '--y': `${top}px` } as React.CSSProperties}
          className="w-full max-h-[calc(100dvh-16px)] overflow-y-auto p-4 bg-surface border border-line shadow-overlay rounded-t-3xl animate-sheet sm:absolute sm:left-[var(--x)] sm:top-[var(--y)] sm:w-[320px] sm:rounded-3xl sm:border-line-strong"
        >
          {children}
          <div className="pb-safe" />
        </div>
      </div>,
      document.body
    );
  }
);
AnchoredPanel.displayName = 'AnchoredPanel';
