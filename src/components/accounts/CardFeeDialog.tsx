import React, { useState } from 'react';
import { DateField } from '../common/DateField';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { Account } from '../../types';
import { roundMoney } from '../../utils/formatters';
import { Dialog } from '../common/Dialog';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';

const KINDS = ['Interest', 'Late fee', 'Annual fee', 'Tax on interest or fees', 'Other fee'];

/** Records what the bank charged. Never refused for the limit, because the bank has already charged it. */
export const CardFeeDialog: React.FC<{ card: Account; onClose: () => void; onDone: (message: string) => void }> = ({ card, onClose, onDone }) => {
  const { settings, addCardFee } = useExpense();
  const [kind, setKind] = useState(KINDS[0]);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = roundMoney(Number(amount));
    if (!(value > 0)) return setError('Enter an amount above 0.');
    if (!date) return setError('Choose a date.');
    addCardFee(card.id, { title: `${card.name}: ${kind}`, amount: value, date });
    onDone(`Added ${kind.toLowerCase()} to ${card.name}.`);
  };

  return (
    <Dialog title={`Interest or fee on ${card.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <p role="alert" className="p-3 text-sm text-expense-text bg-expense-soft border border-expense-line rounded-xl">{error}</p>}
        <div>
          <label htmlFor="fee-kind" className={LABEL_CLASS}>What was charged</label>
          <select id="fee-kind" value={kind} onChange={(e) => setKind(e.target.value)} className={FIELD_CLASS}>
            {KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="fee-amount" className={LABEL_CLASS}>Amount ({settings.currency.symbol})</label>
            <input id="fee-amount" type="number" step="any" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={FIELD_CLASS} />
          </div>
          <div>
            <label htmlFor="fee-date" className={LABEL_CLASS}>Date</label>
            <DateField id="fee-date" label="Date" value={date} onChange={setDate} />
          </div>
        </div>
        <p className="text-xs text-fg-muted">Copy the exact amount from your card statement. It counts as spending in "Interest & Fees".</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
          <button type="submit" className="btn btn-primary">Add charge</button>
        </div>
      </form>
    </Dialog>
  );
};
