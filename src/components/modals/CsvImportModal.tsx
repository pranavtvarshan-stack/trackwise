import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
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
  toTransactions,
} from '../../utils/csvImport';
import { DateOrder, detectDateOrder } from '../../utils/dates';
import { AccountSelect } from '../common/AccountSelect';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';
import { PaymentMethodSelect } from '../common/PaymentMethodSelect';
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

const LINK_BUTTON = 'font-bold text-indigo-600 dark:text-indigo-400 hover:underline';

/** Mounting the body only while open means every import starts from a clean state. */
export const CsvImportModal: React.FC<CsvImportModalProps> = ({ isOpen, onClose }) =>
  isOpen ? <CsvImport onClose={onClose} /> : null;

const CsvImport: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { accounts, categories, transactions, addTransactions } = useExpense();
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
        ? buildImportRows(dataRows, { mapping, dateOrder, accountId, existing: transactions, overrides })
        : [],
    [accountId, mapping, dataRows, dateOrder, transactions, overrides]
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

  const canImport = selectedCount > 0 && unresolvedCount === 0;
  const handleImport = () => {
    if (!canImport || !file) return;
    const items = toTransactions(rows, {
      accountId,
      paymentMethod,
      expenseCategoryId,
      incomeCategoryId,
      fileName: file.name,
    });
    addTransactions(items);
    setImportedCount(items.length);
  };

  const duplicateCount = rows.filter((r) => r.status === 'duplicate' && !r.selected).length;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import CSV bank statement"
        className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92dvh] flex flex-col overflow-hidden border border-slate-100 dark:border-slate-800 pb-safe sm:pb-0"
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-xl">
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-800 dark:text-white">Import CSV Bank Statement</h2>
              <p className="text-[11px] sm:text-xs text-slate-400 dark:text-slate-500">
                Your file is read on this device and never uploaded
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X size={19} />
          </button>
        </div>

        {importedCount !== null ? (
          <div className="p-8 sm:p-12 text-center space-y-3">
            <CheckCircle2 size={40} className="mx-auto text-emerald-500" />
            <p className="text-base font-bold text-slate-800 dark:text-white" role="status">
              {importedCount} transaction{importedCount === 1 ? '' : 's'} added to {account?.name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You can import this file again safely. Anything already added is recognised and skipped.
            </p>
            <button type="button" onClick={onClose} className="mt-2 px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl">
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 text-slate-700 dark:text-slate-300">
              {error && (
                <p role="alert" className="p-3 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/60 rounded-xl flex items-center gap-2">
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
                  <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{file.name}</span>
                    <button type="button" onClick={() => setFile(null)} className={`${LINK_BUTTON} flex-shrink-0`}>
                      Change file
                    </button>
                  </div>
                ) : (
                  <label
                    className={`flex flex-col items-center justify-center p-8 border-2 border-dashed rounded-2xl border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 transition ${
                      accountId ? 'cursor-pointer hover:border-indigo-400' : 'opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <Upload size={24} className="text-indigo-600 dark:text-indigo-400 mb-2" />
                    <span className="text-sm font-bold">{accountId ? 'Choose a CSV file' : 'Choose an account first'}</span>
                    <span className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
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
                    className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/80"
                  >
                    <summary className="text-xs font-bold cursor-pointer">Columns and date format</summary>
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
                    <p className="p-3 text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 rounded-xl">
                      Some columns were not recognised. Choose the date, the description and at least one amount column
                      above to see a preview.
                    </p>
                  ) : (
                    <>
                      {detectedOrder.ambiguous && (
                        <p className="p-3 text-xs font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 rounded-xl flex items-start gap-2">
                          <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
                          <span>
                            The dates in this file could be day-first or month-first. They are being read as{' '}
                            <strong>{dateOrder === 'DMY' ? 'day-first' : 'month-first'}</strong>.{' '}
                            <button type="button" onClick={() => setDateOrder(dateOrder === 'DMY' ? 'MDY' : 'DMY')} className="font-bold underline">
                              Read as {dateOrder === 'DMY' ? 'month-first' : 'day-first'}
                            </button>
                          </span>
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label htmlFor="csv-expense-cat" className={LABEL_CLASS}>Category for expenses</label>
                          <select id="csv-expense-cat" value={expenseCategoryId} onChange={(e) => setExpenseCategoryId(e.target.value)} className={FIELD_CLASS}>
                            {expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="csv-income-cat" className={LABEL_CLASS}>Category for income</label>
                          <select id="csv-income-cat" value={incomeCategoryId} onChange={(e) => setIncomeCategoryId(e.target.value)} className={FIELD_CLASS}>
                            {incomeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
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
                        <span className="font-bold text-slate-800 dark:text-slate-200">3. Check the rows</span>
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

                      <CsvPreviewTable rows={rows} onChange={(index, change) => override({ [index]: change })} />
                    </>
                  )}
                </>
              )}
            </div>

            <div className="px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition">
                Cancel
              </button>
              {rows.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 text-right" role="status">
                    {unresolvedCount > 0
                      ? `Fix or skip ${unresolvedCount} row${unresolvedCount === 1 ? '' : 's'} to continue`
                      : duplicateCount > 0 && `${duplicateCount} already in this account, skipped`}
                  </span>
                  <button
                    type="button"
                    onClick={handleImport}
                    disabled={!canImport}
                    className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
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
    </div>
  );
};
