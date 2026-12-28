import React, { useState } from 'react';
import { LucideIcon } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency } from '../../utils/formatters';
import { SpendGroup } from '../../utils/insights';
import { EmptyState } from '../common/EmptyState';

interface SpendRankingProps {
  title: string;
  description: string;
  icon: LucideIcon;
  groups: SpendGroup[];
  emptyTitle: string;
}

const SHOWN = 6;

/** Spending by name, biggest first, with a bar comparing each to the biggest. */
export const SpendRanking: React.FC<SpendRankingProps> = ({ title, description, icon: Icon, groups, emptyTitle }) => {
  const { settings } = useExpense();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? groups : groups.slice(0, SHOWN);

  return (
    <section aria-label={title} className="card p-5 sm:p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-base font-semibold text-fg tracking-tight">{title}</h3>
          <p className="text-xs text-fg-subtle font-medium">{description}</p>
        </div>
        <Icon size={18} aria-hidden="true" className="text-fg-subtle flex-shrink-0" />
      </div>
      {groups.length === 0 ? (
        <EmptyState icon={Icon} title={emptyTitle} />
      ) : (
        <>
          <ol className={`space-y-3 ${showAll ? 'max-h-96 overflow-y-auto pr-1' : ''}`}>
            {shown.map((g) => (
              <li key={g.key}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium text-fg" title={g.name}>{g.name}</span>
                  <span className="flex-shrink-0 font-semibold text-fg">
                    <span className="mr-2 text-xs font-medium text-fg-subtle">{g.count}×</span>
                    {formatCurrency(g.amount, settings.currency, false)}
                  </span>
                </div>
                <div aria-hidden="true" className="mt-1.5 h-2">
                  <div
                    className="h-full rounded-r bg-accent-vivid"
                    style={{ width: `${Math.max(1, (g.amount / groups[0].amount) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
          {groups.length > SHOWN && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="mt-3 min-h-[36px] text-xs font-semibold text-accent-text hover:underline"
            >
              {showAll ? 'Show fewer' : `Show all ${groups.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
};
