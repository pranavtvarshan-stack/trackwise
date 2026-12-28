import React, { useState } from 'react';
import { CheckCircle2, Edit3, Plus, Target, Trash2 } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { SavingsGoal } from '../../types';
import { formatCurrency, formatDateDisplay } from '../../utils/formatters';
import { goalProgress } from '../../utils/goals';
import { EmptyState } from '../common/EmptyState';
import { ProgressBar } from '../common/ProgressBar';
import { ContributionDialog, GoalForm, todayIso } from './GoalDialogs';

export const GoalsManager: React.FC = () => {
  const { goals, accounts, settings, deleteGoal } = useExpense();
  const [editing, setEditing] = useState<SavingsGoal | 'new' | null>(null);
  const [contributing, setContributing] = useState<SavingsGoal | null>(null);

  const today = todayIso();
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const rows = goals.map((goal) => ({ goal, progress: goalProgress(goal, today) }));
  const saved = goals.reduce((sum, g) => sum + g.currentAmount, 0);
  const target = goals.reduce((sum, g) => sum + g.targetAmount, 0);
  const monthly = rows.reduce((sum, r) => sum + (r.progress.monthly ?? 0), 0);

  const handleDelete = (goal: SavingsGoal) => {
    if (confirm(`Delete the goal "${goal.name}"? Your accounts and transactions are not affected.`)) deleteGoal(goal.id);
  };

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
            {rows.map(({ goal, progress }) => (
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
                          accountNames.get(goal.linkedAccountId ?? '') && `In ${accountNames.get(goal.linkedAccountId!)}`,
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
                    <button onClick={() => handleDelete(goal)} aria-label={`Delete ${goal.name}`} title="Delete" className="icon-btn hover:text-expense-text">
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xl font-bold text-fg">
                    {money(goal.currentAmount)}{' '}
                    <span className="text-xs font-medium text-fg-muted">of {money(goal.targetAmount)}</span>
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
                <button
                  onClick={() => setContributing(goal)}
                  aria-label={`Add contribution to ${goal.name}`}
                  className={`btn mt-auto ${progress.isReached ? 'btn-secondary' : 'btn-primary'}`}
                >
                  <Plus size={15} aria-hidden="true" />
                  Add contribution
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {editing && <GoalForm goal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {contributing && (
        <ContributionDialog
          goal={contributing}
          suggested={goalProgress(contributing, today).monthly}
          onClose={() => setContributing(null)}
        />
      )}
    </div>
  );
};
