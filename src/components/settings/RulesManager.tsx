import React, { useState } from 'react';
import { Edit2, Trash2, WandSparkles } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { RuleForm } from '../common/RuleForm';

/** Rules that choose a category from a transaction's description. */
export const RulesManager: React.FC = () => {
  const { rules, categories, addRule, updateRule, deleteRule } = useExpense();
  const [editingId, setEditingId] = useState<string | null>(null);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const sorted = [...rules].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="card p-5 sm:p-6 space-y-5">
      <div className="flex items-center gap-2.5 pb-3 border-b border-line">
        <WandSparkles className="text-accent-text" size={18} aria-hidden="true" />
        <div>
          <h3 className="text-base font-semibold text-fg">Category Rules</h3>
          <p className="text-xs text-fg-subtle">
            Choose categories automatically when you import a statement or use Quick entry. Common names such as Swiggy, Uber and Netflix
            already work.
          </p>
        </div>
      </div>

      <div className="p-4 bg-muted rounded-xl border border-line">
        <RuleForm
          idPrefix="new-rule"
          submitLabel="Add Rule"
          onSubmit={(pattern, categoryId) => addRule({ pattern, categoryId })}
        />
      </div>

      {sorted.length > 0 && (
        <ul className="divide-y divide-line border border-line rounded-xl">
          {sorted.map((rule) => {
            const category = categoryById.get(rule.categoryId);
            return (
              <li key={rule.id} className="p-3">
                {editingId === rule.id ? (
                  <RuleForm
                    idPrefix={`rule-${rule.id}`}
                    initialPattern={rule.pattern}
                    initialCategoryId={rule.categoryId}
                    submitLabel="Save"
                    onSubmit={(pattern, categoryId) => {
                      updateRule(rule.id, { pattern, categoryId });
                      setEditingId(null);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 text-xs">
                      <p className="font-semibold text-fg break-words">{rule.pattern}</p>
                      <p className={category ? 'text-fg-muted' : 'text-warn-text'}>
                        {category ? category.name : 'Category was deleted, so this rule is not used'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button type="button" onClick={() => setEditingId(rule.id)} aria-label={`Edit rule ${rule.pattern}`} className="icon-btn hover:text-accent-text">
                        <Edit2 size={14} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => deleteRule(rule.id)} aria-label={`Delete rule ${rule.pattern}`} className="icon-btn hover:text-expense-text">
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
