import React, { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, Zap } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrencyExact, formatDateDisplay, paymentMethodLabel } from '../../utils/formatters';
import { parseQuickEntry, QuickEntry } from '../../utils/quickEntryParser';
import { FIELD_CLASS } from '../common/formStyles';
import { format } from 'date-fns';

interface QuickEntryBoxProps {
  /** Account to use when the text names none. */
  accountId: string;
  autoFocus: boolean;
  onParsed: (entry: QuickEntry) => void;
}

/** Fills in the form below it from a few words or a pasted bank message. */
export const QuickEntryBox: React.FC<QuickEntryBoxProps> = ({ accountId, autoFocus, onParsed }) => {
  const { accounts, categories, paymentMethods, rules, settings } = useExpense();
  const [text, setText] = useState('');
  const [entry, setEntry] = useState<QuickEntry | null>(null);
  const [message, setMessage] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  // Fixed when the form opens: the form's own account changes as text is read
  const startAccountId = useRef(accountId);

  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);

  const read = (value: string) => {
    setText(value);
    setMessage('');
    const parsed = parseQuickEntry(value, {
      currency: settings.currency,
      accounts,
      categories,
      rules,
      accountId: startAccountId.current,
      today: format(new Date(), 'yyyy-MM-dd'),
    });
    setEntry(parsed);
    if (parsed) onParsed(parsed);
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

  const nameOf = (id?: string) => accounts.find((a) => a.id === id)?.name;
  const preview = entry && [
    entry.amount !== undefined && formatCurrencyExact(entry.amount, settings.currency, settings.showDecimals),
    { expense: 'Expense', income: 'Income', transfer: 'Transfer' }[entry.type],
    entry.title,
    entry.type === 'transfer'
      ? `${nameOf(entry.accountId)} → ${nameOf(entry.transferToAccountId)}`
      : [paymentMethodLabel(entry.paymentMethod, paymentMethods), nameOf(entry.accountId)].filter(Boolean).join(' · '),
    entry.type !== 'transfer' && categories.find((c) => c.id === entry.categoryId)?.name,
    entry.date && formatDateDisplay(entry.date),
  ].filter(Boolean);

  return (
    <div className="p-3.5 rounded-2xl bg-tile-mint space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="quick-entry" className="flex items-center gap-1.5 text-sm font-semibold text-fg">
          <Zap size={15} aria-hidden="true" />
          Quick entry
        </label>
        <button type="button" onClick={paste} className="min-h-[36px] px-2 -mr-1 flex items-center gap-1.5 text-xs font-semibold text-accent-text hover:underline">
          <ClipboardPaste size={14} aria-hidden="true" />
          Paste message
        </button>
      </div>
      <textarea
        ref={field}
        id="quick-entry"
        rows={2}
        value={text}
        onChange={(e) => read(e.target.value)}
        aria-describedby="quick-entry-result"
        placeholder="250 lunch gpay, or paste a bank or UPI SMS"
        className={`${FIELD_CLASS} resize-none`}
      />
      <div id="quick-entry-result" role="status" className="text-xs space-y-1">
        {message && <p className="font-medium text-warn-text">{message}</p>}
        {entry?.warning && <p className="font-semibold text-warn-text">{entry.warning}</p>}
        {preview && (
          <p className="text-fg">
            <span className="font-semibold">{preview.join(' · ')}</span>
            <span className="block text-fg-muted">
              {entry?.amount === undefined ? 'No amount found. Enter it below.' : 'Check the details below, then save.'}
            </span>
          </p>
        )}
        {!preview && !message && <p className="text-fg-muted">Read on this device only. Nothing is sent anywhere.</p>}
      </div>
    </div>
  );
};
