import React, { useMemo, useState } from 'react';
import { DateField } from './DateField';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { defaultPaymentMethodFor, isUsableAccount } from '../../utils/accounts';
import { NewTransaction } from '../../utils/duplicate';
import { formatCurrency, roundMoney } from '../../utils/formatters';
import { Loan, openLoans } from '../../utils/loans';
import { Dialog } from './Dialog';
import { FIELD_CLASS, LABEL_CLASS } from './formStyles';
import { FundsGate } from './FundsGate';

const RepayDialog: React.FC<{ loan: Loan; onClose: () => void }> = ({ loan, onClose }) => {
  const { accounts, accountBalances, categories, defaultAccount, settings, addTransaction } = useExpense();
  const usable = accounts.filter((a) => isUsableAccount(a) && a.type !== 'credit_card');
  const [amount, setAmount] = useState(String(loan.remaining));
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [accountId, setAccountId] = useState((usable.find((a) => a.id === defaultAccount?.id) ?? usable[0])?.id ?? '');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<NewTransaction | null>(null);
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = roundMoney(Number(amount));
    if (!(value > 0) || value > loan.remaining) return setError(`Enter an amount up to ${money(loan.remaining)}.`);
    if (!accountId) return setError('Choose an account.');
    if (!date) return setError('Choose a date.');
    const spending = categories.filter((c) => c.type !== 'income');
    setPending({
      title: `Repaid ${loan.person}`,
      amount: value,
      type: 'expense',
      categoryId: (spending.find((c) => c.id === 'cat_personal') ?? spending[0])?.id ?? '',
      date,
      accountId,
      paymentMethod: defaultPaymentMethodFor(accounts.find((a) => a.id === accountId)?.type),
      tags: [],
      loan: loan.person,
    });
  };

  return (
    <>
      <Dialog title={`Repay ${loan.person}`} onClose={onClose}>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <p role="alert" className="p-3 text-sm text-expense-text bg-expense-soft border border-expense-line rounded-xl">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="repay-amount" className={LABEL_CLASS}>Amount ({settings.currency.symbol})</label>
              <input id="repay-amount" type="number" step="any" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} className={FIELD_CLASS} />
            </div>
            <div>
              <label htmlFor="repay-date" className={LABEL_CLASS}>Date</label>
              <DateField id="repay-date" label="Date" value={date} onChange={setDate} />
            </div>
          </div>
          <div>
            <label htmlFor="repay-from" className={LABEL_CLASS}>From account</label>
            <select id="repay-from" value={accountId} onChange={(e) => setAccountId(e.target.value)} className={FIELD_CLASS}>
              {usable.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({money(accountBalances.get(a.id) ?? 0)})</option>
              ))}
            </select>
          </div>
          <p className="text-xs text-fg-muted">This lowers the balance but does not count as spending.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
            <button type="submit" className="btn btn-primary">Repay</button>
          </div>
        </form>
      </Dialog>
      {pending && (
        <FundsGate
          change={(txs) => [{ ...pending, id: 'new', createdAt: '' }, ...txs]}
          date={date}
          onReady={() => {
            addTransaction(pending);
            onClose();
          }}
          onChangeAccount={() => setPending(null)}
          onClose={() => setPending(null)}
        />
      )}
    </>
  );
};

/** People the user borrowed from. Renders nothing when everything is repaid. */
export const BorrowedMoney: React.FC = () => {
  const { transactions, settings } = useExpense();
  const loans = useMemo(() => openLoans(transactions), [transactions]);
  const [repaying, setRepaying] = useState<Loan | null>(null);
  if (loans.length === 0 && !repaying) return null;
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);

  return (
    <section aria-labelledby="borrowed-title" className="card p-5">
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <h3 id="borrowed-title" className="text-base font-semibold text-fg">Borrowed money</h3>
        <span className="text-sm font-semibold text-fg">
          {money(loans.reduce((sum, l) => sum + l.remaining, 0))} <span className="text-xs font-medium text-fg-muted">you owe</span>
        </span>
      </div>
      <ul className="divide-y divide-line max-h-80 overflow-y-auto">
        {loans.map((l) => (
          <li key={l.person.toLowerCase()} className="py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg truncate">You owe {l.person} {money(l.remaining)}</p>
              {l.repaid > 0 && <p className="text-xs text-fg-muted truncate">{money(l.repaid)} of {money(l.borrowed)} repaid</p>}
            </div>
            <button onClick={() => setRepaying(l)} aria-label={`Repay ${l.person}`} className="btn btn-secondary px-3 sm:px-4 flex-shrink-0">
              Repay
            </button>
          </li>
        ))}
      </ul>
      {repaying && <RepayDialog loan={repaying} onClose={() => setRepaying(null)} />}
    </section>
  );
};
