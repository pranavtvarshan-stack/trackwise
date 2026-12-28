import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { defaultPaymentMethodFor, isUsableAccount, methodFitsAccount } from '../../utils/accounts';
import { formatCurrency, formatDateDisplay } from '../../utils/formatters';
import { pendingSettlements, Settlement } from '../../utils/shares';
import { Dialog } from './Dialog';
import { FIELD_CLASS, LABEL_CLASS } from './formStyles';
import { MethodAccountFields } from './MethodAccountFields';

const SettleDialog: React.FC<{ item: Settlement; onClose: () => void }> = ({ item, onClose }) => {
  const { accounts, defaultAccount, settings, settleShare } = useExpense();
  // Friends rarely pay into a credit card, so start with where the money came from only if it is not one
  const source = accounts.find((a) => a.id === item.tx.accountId && isUsableAccount(a) && a.type !== 'credit_card');
  const start = source ?? defaultAccount;
  const [accountId, setAccountId] = useState(start?.id ?? '');
  const [method, setMethod] = useState(defaultPaymentMethodFor(start?.type));
  const [amount, setAmount] = useState(String(item.remaining));
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = parseFloat(amount);
    const account = accounts.find((a) => a.id === accountId);
    if (!(value > 0) || value > item.remaining) {
      return setError(`Enter an amount up to ${formatCurrency(item.remaining, settings.currency, true)}.`);
    }
    if (!account || !methodFitsAccount(method, account.type)) return setError('Choose the account the money came into.');
    if (!date) return setError('Choose a date.');
    settleShare(item, { amount: value, accountId, paymentMethod: method, date });
    onClose();
  };

  return (
    <Dialog title={`${item.share.person} paid you back`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <p role="alert" className="p-3 text-xs font-semibold text-expense-text bg-expense-soft rounded-xl">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="settle-amount" className={LABEL_CLASS}>Amount ({settings.currency.symbol})</label>
            <input id="settle-amount" type="number" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className={FIELD_CLASS} />
          </div>
          <div>
            <label htmlFor="settle-date" className={LABEL_CLASS}>Date</label>
            <input id="settle-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={FIELD_CLASS} />
          </div>
        </div>
        <MethodAccountFields
          idPrefix="settle"
          paymentMethod={method}
          accountId={accountId}
          onChange={(nextMethod, nextAccount) => {
            setMethod(nextMethod);
            setAccountId(nextAccount);
          }}
        />
        <p className="text-xs text-fg-muted">
          This raises the account's balance. It does not count as income, because your share was already taken off your spending.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
          <button type="submit" className="btn btn-primary">Log payback</button>
        </div>
      </form>
    </Dialog>
  );
};

/** What friends still owe, from any period. Renders nothing when everything is settled. */
export const PendingSettlements: React.FC = () => {
  const { transactions, settings } = useExpense();
  const pending = useMemo(() => pendingSettlements(transactions), [transactions]);
  const [settling, setSettling] = useState<Settlement | null>(null);
  if (pending.length === 0 && !settling) return null;
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);

  return (
    <section aria-labelledby="settlements-title" className="card p-5">
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <h3 id="settlements-title" className="text-base font-semibold text-fg">Pending settlements</h3>
        <span className="text-sm font-semibold text-fg">
          {money(pending.reduce((sum, s) => sum + s.remaining, 0))} <span className="text-xs font-medium text-fg-muted">owed to you</span>
        </span>
      </div>
      <ul className="divide-y divide-line max-h-80 overflow-y-auto">
        {pending.map((s) => (
          <li key={s.share.id} className="py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg truncate">
                {s.share.person} · {money(s.remaining)}
              </p>
              <p className="text-xs text-fg-muted truncate">
                {s.tx.title}, {formatDateDisplay(s.tx.date)}
                {s.paid > 0 && ` · ${money(s.paid)} already paid`}
              </p>
            </div>
            <button
              onClick={() => setSettling(s)}
              aria-label={`Mark ${s.share.person} settled for ${s.tx.title}`}
              className="btn btn-secondary px-3 sm:px-4 flex-shrink-0"
            >
              Mark settled
            </button>
          </li>
        ))}
      </ul>
      {settling && <SettleDialog item={settling} onClose={() => setSettling(null)} />}
    </section>
  );
};
