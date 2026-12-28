import { GoogleUser, SyncDataset, Transaction } from '../types';
import { computeAccountBalances, sumBalances } from '../utils/accounts';
import { normalizePaymentMethod } from '../utils/formatters';
import { googleFetch, jsonPost } from './sheets/googleApi';
import { hasExpiredTombstones, mergeDatasets } from './sheets/merge';
import { syncReceiptFiles } from './sheets/receipts';
import {
  accountsTab,
  attachDetails,
  attachReceipts,
  budgetsTab,
  categoriesTab,
  Cell,
  columnLetter,
  computeSyncFingerprint,
  describeIssues,
  DetailRow,
  detailRowsFor,
  detailsTab,
  goalsTab,
  parseTab,
  paymentMethodsTab,
  planTab,
  ReceiptRow,
  receiptRowFor,
  receiptsTab,
  recurringTab,
  RemoteTab,
  rulesTab,
  SerializeContext,
  SheetIssue,
  TabSpec,
  textCell,
  transactionsTab,
} from './sheets/schema';

const SHEET_TITLE = 'TrackWise Pro - Personal Finance';
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
/** Google's limit for one file. Empty cells inside a tab count too. */
const MAX_CELLS = 10_000_000;
export const NEARLY_FULL_PERCENT = 80;

/** Tabs that hold records, in the order they are read. */
const DATA_TABS = [
  transactionsTab,
  budgetsTab,
  recurringTab,
  accountsTab,
  categoriesTab,
  paymentMethodsTab,
  receiptsTab,
  rulesTab,
  goalsTab,
  detailsTab,
] as const;

/** Read-only views, rebuilt from Transactions whenever it changes. */
const EXPENSE_VIEWS = [
  { title: 'UPI Expenses', paymentMethod: 'UPI', totalLabel: 'TOTAL UPI EXPENSES' },
  { title: 'Cash Expenses', paymentMethod: 'Cash', totalLabel: 'TOTAL CASH EXPENSES' },
];
const EXPENSE_VIEW_HEADERS = ['Date', 'Title', 'Category ID', 'Amount', 'Notes', 'Tags', 'Updated At'];

const ALL_TAB_TITLES = [...DATA_TABS.map((t) => t.title), ...EXPENSE_VIEWS.map((v) => v.title)];

interface RangeWrite {
  range: string;
  values: Cell[][];
}

export interface RemoteData {
  transactions: RemoteTab<Transaction>;
  budgets: RemoteTab<SyncDataset['budgets'][number]>;
  recurring: RemoteTab<SyncDataset['recurring'][number]>;
  accounts: RemoteTab<SyncDataset['accounts'][number]>;
  categories: RemoteTab<SyncDataset['categories'][number]>;
  paymentMethods: RemoteTab<SyncDataset['paymentMethods'][number]>;
  rules: RemoteTab<SyncDataset['rules'][number]>;
  goals: RemoteTab<SyncDataset['goals'][number]>;
  receipts: RemoteTab<ReceiptRow>;
  details: RemoteTab<DetailRow>;
  issues: SheetIssue[];
  percentFull: number;
  /** Core tabs that were missing and had to be created again. */
  restoredTabs: string[];
}

/** Fetch Google User Info using the OAuth2 Access Token */
export async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleUser> {
  const res = await googleFetch(accessToken, 'https://www.googleapis.com/oauth2/v3/userinfo', 'Loading your Google profile');
  const data = await res.json();
  return {
    id: data.sub,
    name: data.name || data.email,
    email: data.email,
    picture: data.picture || '',
  };
}

/** Find the existing TrackWise spreadsheet or create a new one */
export async function findOrCreateTrackWiseSheet(
  accessToken: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; wasCreated: boolean }> {
  const query = encodeURIComponent(
    `name='${SHEET_TITLE}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`
  );
  const found = await googleFetch(
    accessToken,
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink)`,
    'Looking for your TrackWise Sheet'
  );
  const existing = (await found.json()).files?.[0];
  if (existing) {
    return {
      spreadsheetId: existing.id,
      spreadsheetUrl: existing.webViewLink || `https://docs.google.com/spreadsheets/d/${existing.id}/edit`,
      wasCreated: false,
    };
  }

  const created = await googleFetch(
    accessToken,
    SHEETS_API,
    'Creating your TrackWise Sheet',
    jsonPost({
      properties: { title: SHEET_TITLE },
      sheets: ALL_TAB_TITLES.map((title) => ({ properties: { title } })),
    })
  );
  const { spreadsheetId, spreadsheetUrl } = await created.json();
  // Headers are written by the first sync, which sees the tabs are empty.
  return {
    spreadsheetId,
    spreadsheetUrl: spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    wasCreated: true,
  };
}

/** Creates any missing tabs and returns their titles, with how full the Sheet is. */
async function ensureTabsExist(
  accessToken: string,
  spreadsheetId: string
): Promise<{ created: string[]; percentFull: number }> {
  const res = await googleFetch(
    accessToken,
    `${SHEETS_API}/${spreadsheetId}?fields=sheets(properties(title,gridProperties(rowCount,columnCount)))`,
    'Opening your TrackWise Sheet'
  );
  const meta = await res.json();
  type Tab = { properties?: { title?: string; gridProperties?: { rowCount?: number; columnCount?: number } } };
  const tabs: Tab[] = meta.sheets || [];
  const existing = new Set(tabs.map((s) => s.properties?.title));
  const cells = tabs.reduce((sum, { properties }) => {
    const grid = properties?.gridProperties;
    return sum + (grid?.rowCount ?? 0) * (grid?.columnCount ?? 0);
  }, 0);
  const missing = ALL_TAB_TITLES.filter((title) => !existing.has(title));
  if (missing.length > 0) {
    await googleFetch(
      accessToken,
      `${SHEETS_API}/${spreadsheetId}:batchUpdate`,
      'Adding tabs to your TrackWise Sheet',
      jsonPost({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) })
    );
  }
  return { created: missing, percentFull: Math.min(100, (cells / MAX_CELLS) * 100) };
}

/**
 * Reads every data tab. Row numbers come straight from this response, so none are ever cached.
 * Throws SheetStructureError, before anything is written, if a tab's columns were changed.
 */
export async function pullDataFromSheet(accessToken: string, spreadsheetId: string): Promise<RemoteData> {
  const { created, percentFull } = await ensureTabsExist(accessToken, spreadsheetId);
  const ranges = DATA_TABS.map(
    (tab) => `ranges=${encodeURIComponent(`'${tab.title}'!A1:${columnLetter(tab.headers.length)}`)}`
  ).join('&');
  // Unformatted numbers stay correct even if the user applies a currency or locale format.
  const res = await googleFetch(
    accessToken,
    `${SHEETS_API}/${spreadsheetId}/values:batchGet?${ranges}` +
      '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING',
    'Reading your TrackWise Sheet'
  );
  const valueRanges: { values?: Cell[][] }[] = (await res.json()).valueRanges ?? [];
  if (valueRanges.length !== DATA_TABS.length) {
    throw new Error('Google Sheets returned an incomplete response. Nothing was changed.');
  }
  const read = <T extends { id: string }>(spec: TabSpec<T>): RemoteTab<T> => {
    const index = DATA_TABS.findIndex((tab) => tab.title === spec.title);
    return parseTab(spec, valueRanges[index].values ?? []);
  };

  const receipts = read(receiptsTab);
  const transactions = read(transactionsTab);
  const details = read(detailsTab);
  const recurring = read(recurringTab);
  const accounts = read(accountsTab);
  transactions.items = attachDetails('transaction', attachReceipts(transactions.items, receipts.items), details.items);
  recurring.items = attachDetails('recurring', recurring.items, details.items);
  accounts.items = attachDetails('account', accounts.items, details.items);
  const tabs = {
    transactions,
    budgets: read(budgetsTab),
    recurring,
    accounts,
    categories: read(categoriesTab),
    paymentMethods: read(paymentMethodsTab),
    rules: read(rulesTab),
    goals: read(goalsTab),
    receipts,
    details,
  };
  // The other tabs are expected to be missing from a Sheet made by an older version.
  const coreTabs: string[] = [transactionsTab.title, budgetsTab.title];
  return {
    ...tabs,
    percentFull,
    issues: Object.values(tabs).flatMap((tab) => tab.issues),
    restoredTabs: created.length < ALL_TAB_TITLES.length ? created.filter((t) => coreTabs.includes(t)) : [],
  };
}

function expenseViewWrites(transactions: Transaction[], nowIso: string): RangeWrite[] {
  return EXPENSE_VIEWS.map((view) => {
    const rows: Cell[][] = transactions
      .filter((t) => !t.isDeleted && t.type === 'expense' && normalizePaymentMethod(t.paymentMethod) === view.paymentMethod)
      .map((t) => [
        t.date,
        textCell(t.title),
        t.categoryId,
        t.amount,
        textCell(t.notes),
        textCell((t.tags || []).join(';')),
        t.updatedAt || t.createdAt || nowIso,
      ]);
    const total =
      '=SUMIFS(Transactions!F2:F, Transactions!D2:D, "expense", ' +
      `Transactions!G2:G, "${view.paymentMethod}", Transactions!K2:K, FALSE)`;
    return {
      range: `'${view.title}'!A1:G`,
      values: [EXPENSE_VIEW_HEADERS, ...rows, ['', view.totalLabel, '', total, '', '', '']],
    };
  });
}

/**
 * Brings the Sheet up to date with the merged data, writing only the rows that differ.
 * When `purge` is set the data tabs are cleared and rewritten to drop old tombstones.
 */
export async function pushDataToSheet(
  accessToken: string,
  spreadsheetId: string,
  data: SyncDataset,
  remote: RemoteData,
  purge: boolean,
  currencySymbol: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const balances = computeAccountBalances(data.accounts, data.transactions);
  const ctx: SerializeContext = { nowIso, currencySymbol, balances };
  const receipts = data.transactions.map(receiptRowFor).filter((r): r is ReceiptRow => r !== null);

  const clears: string[] = [];
  const writes: RangeWrite[] = [];
  const appends: { title: string; lastColumn: string; rows: Cell[][] }[] = [];

  const add = <T extends { id: string }>(spec: TabSpec<T>, items: T[], tab: RemoteTab<T>, rewriteAll = false) => {
    const last = columnLetter(spec.headers.length);
    if (purge) {
      clears.push(`'${spec.title}'!A2:${last}`);
      writes.push({ range: `'${spec.title}'!A1:${last}`, values: [spec.headers, ...items.map((i) => spec.serialize(i, ctx))] });
      return true;
    }
    if (tab.headerNeedsWrite) writes.push({ range: `'${spec.title}'!A1:${last}1`, values: [spec.headers] });
    const plan = planTab(spec, items, tab, ctx, rewriteAll);
    for (const u of plan.updates) writes.push({ range: `'${spec.title}'!A${u.row}:${last}${u.row}`, values: [u.values] });
    if (plan.appends.length > 0) appends.push({ title: spec.title, lastColumn: last, rows: plan.appends });
    return plan.updates.length + plan.appends.length > 0;
  };

  const ledgerChanged = add(transactionsTab, data.transactions, remote.transactions);
  add(budgetsTab, data.budgets, remote.budgets);
  add(recurringTab, data.recurring, remote.recurring);
  add(categoriesTab, data.categories, remote.categories);
  add(paymentMethodsTab, data.paymentMethods, remote.paymentMethods);
  add(rulesTab, data.rules, remote.rules);
  add(goalsTab, data.goals, remote.goals);
  add(receiptsTab, receipts, remote.receipts);
  add(detailsTab, detailRowsFor(data), remote.details);
  // Rows written by an older version hold only a balance summary, which the new rows replace.
  if (remote.accounts.headerNeedsWrite && !purge) clears.push("'Accounts'!A2:D");
  const accountsChanged = add(accountsTab, data.accounts, remote.accounts, ledgerChanged);

  if (writes.length === 0 && appends.length === 0) return; // already identical

  if (ledgerChanged) {
    clears.push(...EXPENSE_VIEWS.map((v) => `'${v.title}'!A2:H`));
    writes.push(...expenseViewWrites(data.transactions, nowIso));
  }
  if (ledgerChanged || accountsChanged) {
    writes.push({ range: "'Accounts'!P1:Q1", values: [['Total Balance', sumBalances(balances)]] });
  }

  const valuesUrl = `${SHEETS_API}/${spreadsheetId}/values`;
  if (clears.length > 0) {
    await googleFetch(accessToken, `${valuesUrl}:batchClear`, 'Updating your TrackWise Sheet', jsonPost({ ranges: clears }));
  }
  if (writes.length > 0) {
    await googleFetch(
      accessToken,
      `${valuesUrl}:batchUpdate`,
      'Updating your TrackWise Sheet',
      jsonPost({ valueInputOption: 'USER_ENTERED', data: writes })
    );
  }
  for (const { title, lastColumn, rows } of appends) {
    await googleFetch(
      accessToken,
      `${valuesUrl}/${encodeURIComponent(`'${title}'!A:${lastColumn}`)}:append?valueInputOption=USER_ENTERED`,
      'Adding rows to your TrackWise Sheet',
      jsonPost({ values: rows })
    );
  }
}

/** One full Pull → Merge → Push cycle. `local` is never modified. */
export async function syncWithSheet(
  accessToken: string,
  spreadsheetId: string,
  local: SyncDataset,
  currencySymbol: string
): Promise<{ merged: SyncDataset; changed: boolean; warnings: string[]; percentFull: number }> {
  const remote = await pullDataFromSheet(accessToken, spreadsheetId);
  // A purge clears whole tabs, so skip it while any row is unreadable: that row may be the only copy.
  const purge =
    remote.issues.length === 0 &&
    hasExpiredTombstones(
      local.transactions, local.budgets, local.recurring, local.rules, local.goals,
      remote.transactions.items, remote.budgets.items, remote.recurring.items, remote.rules.items,
      remote.goals.items
    );
  const merged = mergeDatasets(
    local,
    {
      transactions: remote.transactions.items,
      budgets: remote.budgets.items,
      recurring: remote.recurring.items,
      accounts: remote.accounts.items,
      categories: remote.categories.items,
      paymentMethods: remote.paymentMethods.items,
      rules: remote.rules.items,
      goals: remote.goals.items,
    },
    // Without a purge, old deletions must still reach the Sheet or the deleted rows would return.
    { keepTombstones: !purge }
  );

  const files = await syncReceiptFiles(accessToken, merged.transactions);
  merged.transactions = files.transactions;

  await pushDataToSheet(accessToken, spreadsheetId, merged, remote, purge, currencySymbol);

  const warnings = describeIssues(remote.issues);
  if (remote.restoredTabs.length > 0) {
    warnings.push(
      `The "${remote.restoredTabs.join('" and "')}" tab was missing from your Sheet, so it was rebuilt from this device.`
    );
  }
  if (files.failedUploads > 0) {
    warnings.push(
      `${files.failedUploads} receipt photo${files.failedUploads === 1 ? ' is' : 's are'} too large for the Sheet and ` +
        'could not be copied to Google Drive. The photos are safe on this device.'
    );
  }
  return {
    merged,
    changed: files.downloaded || computeSyncFingerprint(merged) !== computeSyncFingerprint(local),
    warnings,
    percentFull: remote.percentFull,
  };
}
