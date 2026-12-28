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
    <div className="group p-2.5 rounded-2xl bg-tile-mint">
      <div className="flex items-start gap-2">
        <label htmlFor="quick-entry" className="sr-only">Quick entry</label>
        <Zap size={16} aria-hidden="true" className="mt-3.5 ml-1 flex-shrink-0 text-accent-text" />
        <textarea
          ref={field}
          id="quick-entry"
          rows={text.length > 32 ? 3 : 1}
          value={text}
          onChange={(e) => read(e.target.value)}
          aria-describedby="quick-entry-result"
          placeholder="250 lunch gpay"
          className={`${FIELD_CLASS} !py-2.5 resize-none`}
        />
        <button type="button" onClick={paste} aria-label="Paste message" title="Paste message" className="icon-btn flex-shrink-0 text-accent-text">
          <ClipboardPaste size={17} aria-hidden="true" />
        </button>
      </div>
      <div id="quick-entry-result" role="status" className="px-1 text-xs space-y-1 [&>p]:mt-2">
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
        {!preview && !message && <p className="hidden group-focus-within:block text-fg-muted">Type a few words, or paste a bank or UPI SMS. It is read on this device only.</p>}
      </div>
    </div>
  );
};
