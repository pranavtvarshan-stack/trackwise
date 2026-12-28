import React, { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, TriangleAlert, X } from 'lucide-react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrencyExact, formatDateDisplay, paymentMethodLabel } from '../../utils/formatters';
import { parseQuickEntry, QuickEntry } from '../../utils/quickEntryParser';
import { NewTransaction } from '../../utils/duplicate';
import { CategoryIcon } from '../common/CategoryIcon';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';

const SAMPLES = ['250 lunch gpay', '500 cash groceries'];

/** What will be saved. It comes from the form, so changes made in Manual show here too. */
export type QuickSummary = Pick<NewTransaction, 'type' | 'title' | 'categoryId' | 'accountId' | 'transferToAccountId' | 'paymentMethod' | 'date'> & {
  amount?: number;
  isSplit: boolean;
  extras: string[];
};

interface QuickEntryTabProps {
  text: string;
  entry: QuickEntry | null;
  onRead: (text: string, entry: QuickEntry | null) => void;
  /** Account to use when the text names none. */
  startAccountId: string;
  summary: QuickSummary;
  onCategory: (categoryId: string) => void;
}

/** Turns a few words or a pasted bank message into a transaction, and shows what it understood. */
export const QuickEntryTab: React.FC<QuickEntryTabProps> = ({ text, entry, onRead, startAccountId, summary, onCategory }) => {
  const { accounts, categories, paymentMethods, rules, settings } = useExpense();
  const [message, setMessage] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);

  // On a phone this would cover half of the form with the keyboard
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) field.current?.focus();
  }, []);

  const read = (value: string) => {
    setMessage('');
    const today = format(new Date(), 'yyyy-MM-dd');
    onRead(value, parseQuickEntry(value, { currency: settings.currency, accounts, categories, rules, accountId: startAccountId, today }));
  };

  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip.trim()) read(clip);
      else setMessage('There is no text to paste.');
    } catch {
      setMessage('Your browser blocked pasting. Press and hold in the box, then choose Paste.');
      field.current?.focus();
    }
  };

  const isTransfer = summary.type === 'transfer';
  const category = categories.find((c) => c.id === summary.categoryId);
  const color = isTransfer ? '#64748b' : category?.color ?? '#64748b';
  const nameOf = (id?: string) => accounts.find((a) => a.id === id)?.name ?? 'choose account';
  const sign = { expense: '-', income: '+', transfer: '' }[summary.type];

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="quick-entry" className={LABEL_CLASS}>Type it, or paste a bank SMS</label>
        <div className="relative">
          <textarea
            ref={field}
            id="quick-entry"
            rows={3}
            value={text}
            onChange={(e) => read(e.target.value)}
            onKeyDown={(e) => {
              // Enter saves on a computer. Phones keep it for new lines.
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || !window.matchMedia('(pointer: fine)').matches) return;
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }}
            aria-describedby="quick-entry-note"
            className={`${FIELD_CLASS} resize-none ${text ? 'pr-11' : ''}`}
          />
          {text && (
            <button
              type="button"
              onClick={() => {
                read('');
                field.current?.focus();
              }}
              aria-label="Clear text"
              title="Clear text"
              className="icon-btn absolute top-0.5 right-0.5"
            >
              <X size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <button type="button" onClick={paste} className="btn btn-secondary">
        <ClipboardPaste size={16} aria-hidden="true" />
        Paste message
      </button>
      {message && <p role="status" className="text-xs font-medium text-warn-text">{message}</p>}

      {!entry && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-fg-muted">Try</span>
          {SAMPLES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                read(sample);
                field.current?.focus();
              }}
              className="min-h-[36px] px-3 rounded-full bg-muted hover:bg-strong text-xs font-medium text-fg transition-colors"
            >
              {sample}
            </button>
          ))}
        </div>
      )}

      <div role="status" className="space-y-3">
        {entry?.warning && (
          <p className="p-3 rounded-xl bg-warn-soft border border-warn-line text-sm font-medium text-warn-text flex gap-2">
            <TriangleAlert size={17} aria-hidden="true" className="flex-shrink-0 mt-0.5" />
            {entry.warning}
          </p>
        )}
        {entry && (
          <div className="p-4 rounded-2xl bg-tile-mint flex items-start gap-3">
            <span
              aria-hidden="true"
              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-surface"
              style={{ color }}
            >
              <CategoryIcon name={isTransfer ? 'ArrowLeftRight' : category?.icon ?? 'Tag'} size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 text-base font-semibold text-fg break-words">{summary.title || (isTransfer ? 'Transfer' : 'No title yet')}</span>
                <span className="text-lg font-bold text-fg">
                  {summary.amount ? `${sign}${formatCurrencyExact(summary.amount, settings.currency, settings.showDecimals)}` : 'No amount yet'}
                </span>
              </div>
              <p className="mt-1 text-xs text-fg-muted">
                {isTransfer
                  ? `Transfer · ${nameOf(summary.accountId)} → ${nameOf(summary.transferToAccountId)}`
                  : `${summary.type === 'income' ? 'Income' : 'Expense'} · ${summary.isSplit ? 'Split across categories' : category?.name ?? 'choose a category below'}`}
              </p>
              <p className="mt-0.5 text-xs text-fg-muted">
                {!isTransfer && `${paymentMethodLabel(summary.paymentMethod, paymentMethods)} · ${nameOf(summary.accountId)} · `}
                {formatDateDisplay(summary.date)}
              </p>
              {summary.extras.length > 0 && <p className="mt-0.5 text-xs font-medium text-fg-muted">{summary.extras.join(', ')}</p>}
            </div>
          </div>
        )}
      </div>

      {/* The words matched nothing, and a guess could go unnoticed */}
      {entry && !isTransfer && !entry.categoryId && !summary.isSplit && (
        <div>
          <label htmlFor="quick-category" className={LABEL_CLASS}>Which category?</label>
          <select id="quick-category" value={summary.categoryId} onChange={(e) => onCategory(e.target.value)} className={FIELD_CLASS}>
            {!summary.categoryId && <option value="">Choose a category</option>}
            {categories
              .filter((c) => c.type === 'both' || c.type === summary.type)
              .map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
          </select>
        </div>
      )}

      <p id="quick-entry-note" className="text-xs text-fg-muted">Read on this device only. Nothing is sent anywhere.</p>
    </div>
  );
};
