import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, Edit3, Plus, Target, Trash2 } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { SavingsGoal } from '../../types';
import { isUsableAccount } from '../../utils/accounts';
import { FIELD_CLASS } from '../common/formStyles';
import { formatCurrency, formatDateDisplay, roundMoney } from '../../utils/formatters';
import { GoalBalance, goalProgress } from '../../utils/goals';
import { FundsGate } from '../common/FundsGate';
import { EmptyState } from '../common/EmptyState';
import { ProgressBar } from '../common/ProgressBar';
import { DeleteGoalDialog, GoalForm, MoveGoalMoneyDialog, todayIso } from './GoalDialogs';

const NO_FUNDS: GoalBalance = { saved: 0, spent: 0, byAccount: new Map(), movements: [] };

export const GoalsManager: React.FC = () => {
  const { goals, goalFunds, accounts, settings, updateGoal, deleteTransactions } = useExpense();
  const [editing, setEditing] = useState<SavingsGoal | 'new' | null>(null);
  const [moving, setMoving] = useState<{ goal: SavingsGoal; mode: 'in' | 'out' } | null>(null);
  const [deleting, setDeleting] = useState<SavingsGoal | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [openHistory, setOpenHistory] = useState<string | null>(null);

  const today = todayIso();
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const rows = goals.map((goal) => {
    const funds = goalFunds.get(goal.id) ?? NO_FUNDS;
    return { goal, funds, progress: goalProgress(goal, today, roundMoney(funds.saved + funds.spent)) };
  });
  const saved = rows.reduce((sum, r) => sum + r.funds.saved, 0);
  const target = goals.reduce((sum, g) => sum + g.targetAmount, 0);
  const monthly = rows.reduce((sum, r) => sum + (r.progress.monthly ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-fg">Savings Goals</h2>
          <p className="text-xs text-fg-muted">Put money aside for something, and see how close you are</p>
        </div>
        <button onClick={() => setEditing('new')} className="btn btn-primary self-start sm:self-auto">
          <Plus size={16} aria-hidden="true" />
          New goal
        </button>
      </div>

      {goals.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Target}
            title="No savings goals yet"
            description="Set a target for an emergency fund, a trip, or a yearly bill you want to be ready for."
          >
            <button onClick={() => setEditing('new')} className="btn btn-primary">Create your first goal</button>
          </EmptyState>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-tile-mint p-4 sm:p-5 rounded-3xl">
              <dt className="text-sm font-semibold text-fg">Saved</dt>
              <dd className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-fg break-words">{money(saved)}</dd>
            </div>
            <div className="bg-tile-sky p-4 sm:p-5 rounded-3xl">
              <dt className="text-sm font-semibold text-fg">All targets</dt>
              <dd className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-fg break-words">{money(target)}</dd>
            </div>
            <div className="bg-tile-butter p-4 sm:p-5 rounded-3xl col-span-2 lg:col-span-1">
              <dt className="text-sm font-semibold text-fg">To save each month</dt>
              <dd className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-fg break-words">{money(monthly)}</dd>
            </div>
          </dl>

          <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rows.map(({ goal, funds, progress }) => {
              const places = [...funds.byAccount.keys()].map((id) => accountNames.get(id)).filter(Boolean);
              const isUnplaced = funds.byAccount.has('');
              return (
              <li key={goal.id} className="card p-5 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-tile-mint text-fg flex items-center justify-center flex-shrink-0">
                      {progress.isReached ? <CheckCircle2 size={20} aria-hidden="true" /> : <Target size={20} aria-hidden="true" />}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-fg break-words">{goal.name}</h3>
                      <p className="text-xs text-fg-muted">
                        {[
                          goal.targetDate && `By ${formatDateDisplay(goal.targetDate)}`,
                          places.length > 0 && `In ${places.join(' and ')}`,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'No target date'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center flex-shrink-0 -mr-2 -mt-1">
                    <button onClick={() => setEditing(goal)} aria-label={`Edit ${goal.name}`} title="Edit" className="icon-btn hover:text-accent-text">
                      <Edit3 size={15} aria-hidden="true" />
                    </button>
                    <button onClick={() => setDeleting(goal)} aria-label={`Delete ${goal.name}`} title="Delete" className="icon-btn hover:text-expense-text">
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xl font-bold text-fg">
                    {money(funds.saved)}{' '}
                    <span className="text-xs font-medium text-fg-muted">
                      {funds.spent > 0 ? `left, ${money(funds.spent)} spent, target ` : 'of '}
                      {money(goal.targetAmount)}
                    </span>
                  </p>
                  <ProgressBar percentage={progress.percentage} label={`${goal.name} saved`} tone={progress.isReached ? 'income' : 'accent'} />
                  <div className="flex flex-wrap justify-between gap-x-3 text-xs font-medium text-fg-muted">
                    <span>{progress.percentage}% saved</span>
                    <span>{progress.isReached ? 'Goal reached' : `${money(progress.remaining)} to go`}</span>
                  </div>
                </div>

                {progress.monthly !== undefined && (
                  <p className="p-3 rounded-xl bg-muted text-xs text-fg">
                    Put aside <strong>{money(progress.monthly)}</strong> a month for {progress.monthsLeft} month
                    {progress.monthsLeft === 1 ? '' : 's'} to get there on time.
                  </p>
                )}
                {progress.isPastDue && (
                  <p className="p-3 rounded-xl bg-warn-soft text-xs font-medium text-warn-text">
                    The target date has passed. Edit the goal to choose a new one.
                  </p>
                )}
                {isUnplaced && (
                  <div className="p-3 rounded-xl bg-warn-soft border border-warn-line space-y-2">
                    <label htmlFor={`goal-place-${goal.id}`} className="block text-xs font-semibold text-warn-text">
                      Which account is the {money(funds.byAccount.get('')!)} in?
                    </label>
                    <select
                      id={`goal-place-${goal.id}`}
                      value=""
                      onChange={(e) => updateGoal(goal.id, { linkedAccountId: e.target.value })}
                      className={FIELD_CLASS}
                    >
                      <option value="" disabled>Choose an account</option>
                      {accounts
                        .filter((a) => isUsableAccount(a) && a.type !== 'credit_card')
                        .map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="mt-auto flex flex-wrap gap-2">
                  <button
                    onClick={() => setMoving({ goal, mode: 'in' })}
                    aria-label={`Add contribution to ${goal.name}`}
                    className={`btn flex-1 ${progress.isReached ? 'btn-secondary' : 'btn-primary'}`}
                  >
                    <Plus size={15} aria-hidden="true" />
                    Add contribution
                  </button>
                  {places.length > 0 && (
                    <button
                      onClick={() => setMoving({ goal, mode: 'out' })}
                      aria-label={`Take money out of ${goal.name}`}
                      className="btn btn-secondary flex-1"
                    >
                      Take money out
                    </button>
                  )}
                </div>

                {funds.movements.length > 0 && (
                  <div className="border-t border-line pt-2">
                    <button
                      onClick={() => setOpenHistory(openHistory === goal.id ? null : goal.id)}
                      aria-expanded={openHistory === goal.id}
                      className="w-full min-h-[36px] flex items-center justify-between text-xs font-semibold text-accent-text"
                    >
                      History ({funds.movements.length})
                      <ChevronDown size={15} aria-hidden="true" className={`transition-transform ${openHistory === goal.id ? 'rotate-180' : ''}`} />
                    </button>
                    {openHistory === goal.id && (
                      <ul className="max-h-60 overflow-y-auto divide-y divide-line">
                        {funds.movements.map(({ tx, kind, amount }) => (
                          <li key={tx.id} className="py-1.5 flex items-center gap-2 text-xs">
                            <span className="flex-1 min-w-0">
                              <span className="block font-medium text-fg truncate">
                                {kind === 'in' ? 'Added' : kind === 'out' ? 'Taken out' : tx.title}
                              </span>
                              <span className="block text-fg-muted truncate">
                                {formatDateDisplay(tx.date)} · {accountNames.get(tx.accountId)}
                                {tx.type === 'transfer' && tx.transferToAccountId !== tx.accountId && ` → ${accountNames.get(tx.transferToAccountId ?? '')}`}
                              </span>
                            </span>
                            <span className={`font-semibold ${kind === 'in' ? 'text-income-text' : 'text-fg'}`}>
                              {kind === 'in' ? '+' : '-'}{money(amount)}
                            </span>
                            <button
                              onClick={() => setRemoving(tx.id)}
                              aria-label={`Delete ${kind === 'spent' ? tx.title : `${money(amount)} from ${formatDateDisplay(tx.date)}`}`}
                              title="Delete this and its transaction"
                              className="icon-btn hover:text-expense-text"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
              );
            })}
          </ul>
        </>
      )}

      {editing && <GoalForm goal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {removing && (
        <FundsGate
          change={(txs) => txs.filter((tx) => tx.id !== removing)}
          kinds={['short']}
          onReady={() => {
            deleteTransactions(new Set([removing]));
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
      {deleting && <DeleteGoalDialog goal={deleting} onClose={() => setDeleting(null)} />}
      {moving && (
        <MoveGoalMoneyDialog
          goal={moving.goal}
          mode={moving.mode}
          suggested={moving.mode === 'in' ? rows.find((r) => r.goal.id === moving.goal.id)?.progress.monthly : undefined}
          onClose={() => setMoving(null)}
        />
      )}
    </div>
  );
};
