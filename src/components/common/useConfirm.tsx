import React, { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from './Dialog';

export interface Question {
  title: string;
  message: string;
  /** The button that goes ahead. Without `onConfirm` there is only an OK button. */
  confirmLabel?: string;
  onConfirm?: () => void;
}

/**
 * The app's own version of the browser's confirm() and alert(). Render `dialog`, and call `ask` to open it.
 * It needs no app context, so the crash screen can use it too.
 */
export function useConfirm(): { ask: (question: Question) => void; dialog: React.ReactNode } {
  const [question, setQuestion] = useState<Question | null>(null);
  const opener = useRef<Element | null>(null);

  const ask = useCallback((next: Question) => {
    opener.current = document.activeElement;
    setQuestion(next);
  }, []);

  const close = () => {
    setQuestion(null);
    if (opener.current instanceof HTMLElement) opener.current.focus();
  };

  const dialog =
    question &&
    // In the body, so that no part of the page can cover it
    createPortal(
      <Dialog title={question.title} onClose={close}>
        <p className="text-sm text-fg-muted leading-relaxed break-words">{question.message}</p>
        <div className="flex justify-end gap-2">
          {question.onConfirm ? (
            <>
              <button type="button" autoFocus onClick={close} className="btn btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  question.onConfirm?.();
                }}
                className="btn bg-expense hover:bg-expense-hover text-white"
              >
                {question.confirmLabel ?? 'Delete'}
              </button>
            </>
          ) : (
            <button type="button" autoFocus onClick={close} className="btn btn-primary">
              OK
            </button>
          )}
        </div>
      </Dialog>,
      document.body
    );

  return { ask, dialog };
}
