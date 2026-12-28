import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { optionDot } from '../common/optionDot';
import { EntryType } from '../../types';
import {
  buildImportRows,
  ColumnMapping,
  CsvRow,
  detectColumns,
  findHeaderRow,
  isMappingComplete,
  parseCsv,
  RowOverride,
  toConversions,
  toTransactions,
} from '../../utils/csvImport';
import { categoryFor, suggestPattern } from '../../utils/categoryRules';
import { DateOrder, detectDateOrder } from '../../utils/dates';
import { AccountSelect } from '../common/AccountSelect';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';
import { RuleForm } from '../common/RuleForm';
import { PaymentMethodSelect } from '../common/PaymentMethodSelect';
import { AddMoneyDialog } from '../common/AddMoneyDialog';
import { isOverdrawn } from '../../utils/funds';
import { defaultPaymentMethodFor } from '../../utils/accounts';
import { CsvPreviewTable } from './CsvPreviewTable';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface LoadedFile {
  name: string;
  lines: string[][];
}

const NO_HEADER = -1;

const COLUMN_FIELDS: { key: keyof ColumnMapping; label: string }[] = [
  { key: 'date', label: 'Date *' },
  { key: 'description', label: 'Description *' },
  { key: 'reference', label: 'Reference / Cheque no.' },
  { key: 'debit', label: 'Money out (debit / withdrawal)' },
  { key: 'credit', label: 'Money in (credit / deposit)' },
  { key: 'amount', label: 'Single amount column' },
  { key: 'indicator', label: 'Dr/Cr column' },
];

const LINK_BUTTON = 'min-h-[36px] font-semibold text-accent-text hover:underline';

/** Mounting the body only while open means every import starts from a clean state. */
export const CsvImportModal: React.FC<CsvImportModalProps> = ({ isOpen, onClose }) =>
  isOpen ? <CsvImport onClose={onClose} /> : null;

const CsvImport: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { accounts, accountBalances, categories, rules, transactions, importTransactions, addRule } = useExpense();
  const expenseCategories = categories.filter((c) => c.type !== 'income');
  const incomeCategories = categories.filter((c) => c.type !== 'expense');

  const [accountId, setAccountId] = useState('');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [dateOrder, setDateOrder] = useState<DateOrder>('DMY');
  const [overrides, setOverrides] = useState<Record<number, RowOverride>>({});
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [expenseCategoryId, setExpenseCategoryId] = useState(expenseCategories[0]?.id ?? '');
  const [incomeCategoryId, setIncomeCategoryId] = useState(
    (incomeCategories.find((c) => c.id === 'cat_other_income') ?? incomeCategories[0])?.id ?? ''
  );
  // A rule being made from a row
  const [ruleDraft, setRuleDraft] = useState<{ key: number; pattern: string; categoryId: string } | null>(null);
  const [isAddingMoney, setIsAddingMoney] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importedCount, setImportedCount] = useState<number | null>(null);

  const account = accounts.find((a) => a.id === accountId);
  const dataRows = useMemo(() => file?.lines.slice(headerRow + 1) ?? [], [file, headerRow]);
  const columnCount = useMemo(() => Math.max(0, ...(file?.lines.map((l) => l.length) ?? [])), [file]);
  const columnNames = Array.from({ length: columnCount }, (_, i) => {
    const name = headerRow === NO_HEADER ? '' : file?.lines[headerRow]?.[i];
    return name || `Column ${i + 1}`;
  });

  const detectedOrder = useMemo(
    () => detectDateOrder(mapping ? dataRows.map((r) => r[mapping.date] ?? '') : []),
    [dataRows, mapping]
  );

  const rows = useMemo<CsvRow[]>(
    () =>
      accountId && mapping && isMappingComplete(mapping)
        ? buildImportRows(dataRows, {
            mapping,
            dateOrder,
            accountId,
            existing: transactions,
            overrides,
            accounts,
            categorize: (description, type) => categoryFor(description, type, rules, categories),
          })
        : [],
    [accountId, mapping, dataRows, dateOrder, transactions, overrides, accounts, rules, categories]
  );
  const selectedCount = rows.filter((r) => r.selected).length;
  const unresolvedCount = rows.filter((r) => r.unresolved).length;

  const applyMapping = (next: ColumnMapping, data: string[][]) => {
    setMapping(next);
    setDateOrder(detectDateOrder(data.map((r) => r[next.date] ?? '')).order);
    setOverrides({}); // they described rows read with the previous settings
  };

  const applyHeaderRow = (lines: string[][], row: number) => {
    setHeaderRow(row);
    applyMapping(detectColumns(row === NO_HEADER ? [] : lines[row]), lines.slice(row + 1));
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    if (!chosen) return;
    setError(null);
    try {
      const lines = parseCsv(await chosen.text());
      if (lines.length < 2) {
        setError('This file has no transactions. Choose a CSV file with a header row and at least one more row.');
        return;
      }
      setFile({ name: chosen.name, lines });
      applyHeaderRow(lines, findHeaderRow(lines));
    } catch {
      setError('This file could not be read. Please choose it again.');
    }
  };

  const chooseAccount = (id: string) => {
    setAccountId(id);
    setPaymentMethod(defaultPaymentMethodFor(accounts.find((a) => a.id === id)?.type));
  };

  const override = (changes: Record<number, RowOverride>) =>
    setOverrides((prev) => {
      const next = { ...prev };
      for (const [index, change] of Object.entries(changes)) next[+index] = { ...next[+index], ...change };
      return next;
    });
  const overrideRows = (matching: CsvRow[], change: (row: CsvRow) => RowOverride) =>
    override(Object.fromEntries(matching.map((r) => [r.index, change(r)])));

  const needsType = rows.filter((r) => r.status === 'needs_type' && r.unresolved);
  const setAllUnknownTypes = (type: EntryType) => overrideRows(needsType, () => ({ type }));

  // Suggestions that need no further choice
  const easyTransfers = rows.filter((r) => r.transferHint?.otherAccountId && r.transferWith === null && r.status === 'ready');

  const canImport = selectedCount > 0 && unresolvedCount === 0;
  const handleImport = () => {
    if (!canImport || !file) return;
    const defaults = {
      accountId,
      paymentMethod,
      expenseCategoryId,
      incomeCategoryId,
      fileName: file.name,
      accounts,
    };
    const items = toTransactions(rows, defaults);
    const conversions = toConversions(rows, defaults);
    importTransactions(items, conversions);
    setImportedCount(items.length + conversions.length);
  };

  const duplicateCount = rows.filter((r) => r.status === 'duplicate' && !r.selected).length;

  return (
    <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 animate-scrim">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import CSV bank statement"
        className="animate-sheet bg-surface rounded-t-3xl sm:rounded-2xl shadow-overlay max-w-4xl w-full max-h-[92dvh] flex flex-col overflow-hidden border border-line pb-safe sm:pb-0"
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 border-b border-line">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-income-soft text-income-text rounded-xl">
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-fg">Import CSV Bank Statement</h2>
              <p className="text-xs text-fg-subtle">
                Your file is read on this device and never uploaded
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="icon-btn"
          >
            <X size={19} />
          </button>
        </div>

        {importedCount !== null ? (
          <div className="p-8 sm:p-12 text-center space-y-3">
            <CheckCircle2 size={40} className="mx-auto text-income-text" />
            <p className="text-base font-semibold text-fg" role="status">
              {importedCount} transaction{importedCount === 1 ? '' : 's'} added to {account?.name}
            </p>
            <p className="text-xs text-fg-muted">
              You can import this file again safely. Anything already added is recognised and skipped.
            </p>
            {account && isOverdrawn(account, accountBalances.get(account.id) ?? 0) && (
              <div role="alert" className="mx-auto max-w-md p-3 space-y-2 rounded-xl bg-warn-soft border border-warn-line text-xs font-semibold text-warn-text">
                <p>{account.name} is now below zero, so some money is missing.</p>
                <button type="button" onClick={() => setIsAddingMoney(true)} className="btn btn-secondary">Add money</button>
              </div>
            )}
            <button type="button" onClick={onClose} className="btn btn-primary mt-2">
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 text-fg">
              {error && (
                <p role="alert" className="p-3 text-xs font-semibold text-expense-text bg-expense-soft border border-expense-line rounded-xl flex items-center gap-2">
                  <AlertCircle size={16} className="flex-shrink-0" />
                  {error}
                </p>
              )}

              <div>
                <label htmlFor="csv-account" className={LABEL_CLASS}>1. Which account is this statement for? *</label>
                <AccountSelect id="csv-account" value={accountId} onChange={chooseAccount} />
              </div>

              <div>
                <p className={LABEL_CLASS}>2. Statement file *</p>
                {file ? (
                  <div className="flex items-center justify-between gap-3 p-3 bg-muted rounded-xl border border-line text-xs">
                    <span className="font-semibold text-fg truncate">{file.name}</span>
                    <button type="button" onClick={() => setFile(null)} className={`${LINK_BUTTON} flex-shrink-0`}>
                      Change file
                    </button>
                  </div>
                ) : (
                  <label
                    className={`flex flex-col items-center justify-center p-8 border-2 border-dashed rounded-2xl border-line bg-muted transition-colors ${
                      accountId ? 'cursor-pointer hover:border-accent': 'opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <Upload size={24} className="text-accent-text mb-2" />
                    <span className="text-sm font-semibold">{accountId ? 'Choose a CSV file' : 'Choose an account first'}</span>
                    <span className="text-xs text-fg-subtle mt-0.5">
                      Download your statement as CSV from your bank or UPI app
                    </span>
                    <input type="file" accept=".csv,text/csv" disabled={!accountId} onChange={handleFile} className="sr-only" />
                  </label>
                )}
              </div>

              {file && mapping && accountId && (
                <>
                  <details
                    key={file.name}
                    open={!isMappingComplete(mapping) || undefined}
                    className="p-4 bg-muted rounded-xl border border-line"
                  >
                    <summary className="text-xs font-semibold cursor-pointer">Columns and date format</summary>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="csv-header" className={LABEL_CLASS}>Header row</label>
                        <select id="csv-header" value={headerRow} onChange={(e) => applyHeaderRow(file.lines, Number(e.target.value))} className={FIELD_CLASS}>
                          <option value={NO_HEADER}>This file has no header</option>
                          {file.lines.slice(0, 60).map((line, i) => (
                            <option key={i} value={i}>{`${i + 1}: ${line.filter(Boolean).join(', ').slice(0, 60)}`}</option>
                          ))}
                        </select>
                      </div>
                      {COLUMN_FIELDS.map(({ key, label }) => (
                        <div key={key}>
                          <label htmlFor={`csv-${key}`} className={LABEL_CLASS}>{label}</label>
                          <select
                            id={`csv-${key}`}
                            value={mapping[key]}
                            onChange={(e) => applyMapping({ ...mapping, [key]: Number(e.target.value) }, dataRows)}
                            className={FIELD_CLASS}
                          >
                            <option value={-1}>None</option>
                            {columnNames.map((name, i) => (
                              <option key={i} value={i}>{name}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                      <div>
                        <label htmlFor="csv-order" className={LABEL_CLASS}>Dates such as 05/11/2026 are</label>
                        <select id="csv-order" value={dateOrder} onChange={(e) => setDateOrder(e.target.value as DateOrder)} className={FIELD_CLASS}>
                          <option value="DMY">Day first (5 November)</option>
                          <option value="MDY">Month first (May 11)</option>
                        </select>
                      </div>
                    </div>
                  </details>

                  {!isMappingComplete(mapping) ? (
                    <p className="p-3 text-xs font-semibold bg-warn-soft text-warn-text rounded-xl">
                      Some columns were not recognised. Choose the date, the description and at least one amount column
                      above to see a preview.
                    </p>
                  ) : (
                    <>
                      {detectedOrder.ambiguous && (
                        <p className="p-3 text-xs font-medium bg-warn-soft text-warn-text rounded-xl flex items-start gap-2">
                          <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
                          <span>
                            The dates in this file could be day-first or month-first. They are being read as{' '}
                            <strong>{dateOrder === 'DMY' ? 'day-first' : 'month-first'}</strong>.{' '}
                            <button type="button" onClick={() => setDateOrder(dateOrder === 'DMY' ? 'MDY' : 'DMY')} className="font-semibold underline">
                              Read as {dateOrder === 'DMY' ? 'month-first' : 'day-first'}
                            </button>
                          </span>
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label htmlFor="csv-expense-cat" className={LABEL_CLASS}>Other expenses</label>
                          <select id="csv-expense-cat" value={expenseCategoryId} onChange={(e) => setExpenseCategoryId(e.target.value)} className={FIELD_CLASS}>
                            {expenseCategories.map((c) => <option key={c.id} value={c.id} style={optionDot(c.color)}>{c.name}</option>)}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="csv-income-cat" className={LABEL_CLASS}>Other income</label>
                          <select id="csv-income-cat" value={incomeCategoryId} onChange={(e) => setIncomeCategoryId(e.target.value)} className={FIELD_CLASS}>
                            {incomeCategories.map((c) => <option key={c.id} value={c.id} style={optionDot(c.color)}>{c.name}</option>)}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="csv-method" className={LABEL_CLASS}>Payment method</label>
                          <PaymentMethodSelect
                            id="csv-method"
                            value={paymentMethod}
                            onChange={setPaymentMethod}
                            accountType={account?.type}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                        <span className="font-semibold text-fg">3. Check the rows</span>
                        {needsType.length > 0 && (
                          <span>
                            {needsType.length} without a type. Set all to{' '}
                            <button type="button" className={LINK_BUTTON} onClick={() => setAllUnknownTypes('expense')}>expense</button>
                            {' or '}
                            <button type="button" className={LINK_BUTTON} onClick={() => setAllUnknownTypes('income')}>income</button>
                          </span>
                        )}
                        {unresolvedCount > 0 && (
                          <button
                            type="button"
                            className={LINK_BUTTON}
                            onClick={() => overrideRows(rows.filter((r) => r.unresolved), () => ({ include: false }))}
                          >
                            Skip all {unresolvedCount} problem row{unresolvedCount === 1 ? '' : 's'}
                          </button>
                        )}
                        {easyTransfers.length > 0 && (
                          <button
                            type="button"
                            className={LINK_BUTTON}
                            onClick={() => overrideRows(easyTransfers, (r) => ({ transferWith: r.transferHint!.otherAccountId }))}
                          >
                            Mark {easyTransfers.length} likely transfer{easyTransfers.length === 1 ? '' : 's'}
                          </button>
                        )}
                        <button
                          type="button"
                          className={LINK_BUTTON}
                          onClick={() =>
                            overrideRows(rows.filter((r) => r.type !== null), (r) => ({ type: r.type === 'income' ? 'expense' : 'income' }))
                          }
                          title="For statements that show spending as positive amounts"
                        >
                          Swap income and expenses
                        </button>
                      </div>

                      {ruleDraft && (
                        <div className="p-4 bg-muted rounded-xl border border-line animate-fade-in">
                          <p className="mb-3 text-sm font-semibold text-fg">New category rule</p>
                          <RuleForm
                            key={ruleDraft.key}
                            idPrefix="csv-rule"
                            initialPattern={ruleDraft.pattern}
                            initialCategoryId={ruleDraft.categoryId}
                            submitLabel="Save rule"
                            onSubmit={(pattern, categoryId) => {
                              addRule({ pattern, categoryId });
                              setRuleDraft(null);
                            }}
                            onCancel={() => setRuleDraft(null)}
                          />
                        </div>
                      )}

                      <CsvPreviewTable
                        rows={rows}
                        accountId={accountId}
                        defaultCategoryIds={{ expense: expenseCategoryId, income: incomeCategoryId }}
                        onChange={(index, change) => override({ [index]: change })}
                        onAddRule={(row, categoryId) =>
                          setRuleDraft({ key: row.index, pattern: suggestPattern(row.title), categoryId })
                        }
                      />
                    </>
                  )}
                </>
              )}
            </div>

            <div className="px-5 sm:px-6 py-4 border-t border-line flex items-center justify-between gap-3">
              <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">
                Cancel
              </button>
              {rows.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-xs text-fg-muted text-right" role="status">
                    {unresolvedCount > 0
                      ? `Fix or skip ${unresolvedCount} row${unresolvedCount === 1 ? '' : 's'} to continue`
                      : duplicateCount > 0 && `${duplicateCount} already in this account, skipped`}
                  </span>
                  <button
                    type="button"
                    onClick={handleImport}
                    disabled={!canImport}
                    className="btn btn-primary"
                  >
                    Import {selectedCount}
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {isAddingMoney && account && (
        <AddMoneyDialog
          accountId={account.id}
          needed={-(accountBalances.get(account.id) ?? 0)}
          onAdded={() => setIsAddingMoney(false)}
          onClose={() => setIsAddingMoney(false)}
        />
      )}
    </div>
  );
};
