import { Account, Category, CategoryRule, Currency, EntryType, TransactionType } from '../types';
import { accountForMethod, isCashMethod, isUsableAccount, methodFitsAccount } from './accounts';
import { categoryFor } from './categoryRules';
import { parseFlexibleDate, toIsoDate } from './dates';

/**
 * Turns "250 lunch gpay" or a pasted bank message into transaction fields. Works entirely on this
 * device. Anything it cannot find is left out, and the user checks the result before saving.
 */
export interface QuickEntry {
  amount?: number;
  type: TransactionType;
  title?: string;
  paymentMethod: string;
  accountId?: string;
  transferToAccountId?: string;
  categoryId?: string;
  date?: string; // YYYY-MM-DD
  /** Why this may not be a completed payment. */
  warning?: string;
}

export interface QuickEntryContext {
  accounts: Account[];
  categories: Category[];
  rules: CategoryRule[];
  /** Account to use when the text names none. */
  accountId: string;
  today: string; // YYYY-MM-DD
  /** The user's currency, if it is not the rupee. Its symbol and code are then read like ₹. */
  currency?: Currency;
}

function asRupees(text: string, { code, symbol }: Currency): string {
  const marks = [symbol, ...(symbol.endsWith('$') ? ['$'] : [])].map((m) => m.replace('$', '\\$'));
  return text.replace(new RegExp(`${marks.join('|')}|\\b${code}(?![a-z])`, 'gi'), '₹');
}

const NUMBER = '\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+';
const CURRENCY = '(?:₹|\\brs\\b\\.?|\\binr\\b\\.?|\\brupees\\b)';
const MONEY = new RegExp(`${CURRENCY}\\s*(${NUMBER})`, 'gi');
/** SBI writes "debited by 120.0" with no currency. */
const BARE_MONEY = new RegExp(`(?:debited|credited)\\s+(?:by|with|for)\\s+(${NUMBER})(?![\\d/-])`, 'i');
const BALANCE_BEFORE = /(?:\bbal(?:ance)?|\blimit|\blmt|outstanding|total due|min(?:imum)? due)[^\d₹]{0,20}$/i;

const DEBIT = /\b(debited|debit(?!\s*card)|spent|sent|paid|withdrawn|withdrawal|purchase|deducted|transferred|txn|transaction|using|used)\b/i;
const CREDIT = /\b(credited|received|deposited|refund(?:ed)?|reversed|cashback|added)\b/i;
const NOT_DONE: [RegExp, string][] = [
  [/\b(otp|one.?time password|verification code)\b/i, 'This looks like an OTP message, so the payment may not have gone through.'],
  [/\b(declined|failed|unsuccessful|not successful|could not be (?:processed|completed))\b/i, 'This message says the payment did not go through.'],
  [/\b(will be (?:debited|deducted|charged)|is due|due (?:on|by|date)|has requested|requested money|collect request)\b/i, 'This message is about a payment that has not happened yet.'],
];

const CARD_BILL = /\bpayment\b(?=.*\b(?:received|credited)\b)(?=.*\b(?:credit )?card\b)/i;
const CASH_OUT = /\b(atm|cash withdrawal|withdrawn)\b/i;

const toNumber = (text: string): number => Math.round(parseFloat(text.replace(/,/g, '')) * 100) / 100;

function prettify(raw: string): string | undefined {
  const text = raw
    .replace(/@[\w.]+$/, '') // swiggy@ybl
    .replace(/^(?:vpa|mr|mrs|ms|m\/s)\b\.?\s*/i, '')
    .replace(/[_*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:'"()-]+|[\s.,;:'"(-]+$/g, '')
    .slice(0, 60);
  if (!/\p{L}/u.test(text)) return undefined;
  const isOneCase = text === text.toUpperCase() || text === text.toLowerCase();
  return isOneCase ? text.toLowerCase().replace(/(^|[\s.&/-])(\p{L})/gu, (_, gap, c) => gap + c.toUpperCase()) : text;
}

// ── Choosing the account ─────────────────────────────────────────────────────

const GENERIC = /^(bank|account|acct|ac|card|credit|debit|savings?|salary|current|primary|main|upi|online|wallet|cash|my|the|ltd|limited|new|old)$/;
const words = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

type CardHint = 'credit' | 'bank' | null;

/** The account the text names: by the last digits in its name first, then by bank name. */
function findAccount(text: string, options: Account[], card: CardHint): Account | undefined {
  const present = new Set(words(text));
  // "XX1234", "*1234" and "x1234" all end in the digits people put in an account's name
  const endings = [...text.matchAll(/(\d{3,4})(?!\d)/g)].map((m) => m[1]);
  let best: Account | undefined;
  let bestScore = 0;
  for (const account of options) {
    const parts = words(account.name);
    const digits = parts.some((w) => /^\d{3,4}$/.test(w) && endings.includes(w)) ? 10 : 0;
    const names = parts.filter((w) => w.length > 1 && !GENERIC.test(w) && !/^\d+$/.test(w) && present.has(w)).length * 3;
    if (digits + names === 0) continue;
    const kind = card === null ? 0 : (card === 'credit') === (account.type === 'credit_card') ? 2 : 0;
    // Without the word "card", a bank's message is about the bank account
    const score = digits + names + kind + (card === null && account.type === 'bank' ? 1 : 0);
    if (score > bestScore) [best, bestScore] = [account, score];
  }
  if (best) return best;
  return card === 'credit' ? options.find((a) => a.type === 'credit_card') : undefined;
}

function cardHint(text: string): CardHint {
  if (/\bdebit card\b/i.test(text)) return 'bank';
  return /\b(credit card|card|cc)\b/i.test(text) ? 'credit' : null;
}

// ── Bank and UPI messages ────────────────────────────────────────────────────

/** The amount that moved, ignoring any balance or limit quoted in the same message. */
function messageAmount(text: string): number | undefined {
  for (const m of text.matchAll(MONEY)) {
    if (!BALANCE_BEFORE.test(text.slice(0, m.index))) return toNumber(m[1]);
  }
  const bare = BARE_MONEY.exec(text);
  return bare ? toNumber(bare[1]) : undefined;
}

function messageDate(text: string, today: string): string | undefined {
  const patterns = [
    /\b(\d{4}-\d{1,2}-\d{1,2})\b/,
    /\b(\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2}))\b/,
    /\b(\d{1,2}[\s-]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]*(?:\d{4}|\d{2}))\b/i,
  ];
  for (const pattern of patterns) {
    const found = pattern.exec(text);
    const date = found && parseFlexibleDate(found[1], 'DMY');
    if (date) return date <= today ? date : undefined; // a message cannot be from the future
  }
  return undefined;
}

const STOP =
  '(?=\\s+(?:on|via|ref|refno|upi|not|avl|available|bal|balance|from|using|at|by|for|through|dated|info|if|call|is|has|was|and|thru|w\\.?e\\.?f)\\b|\\s*[;,(]|\\.\\s|\\.?$|\\.(?=upi|not|avl|ref|if|call)|\\s+-|\\s+\\d{1,2}[/-]\\d)';
const NAME = "([\\p{L}\\p{N}@&'*./_ -]{2,60}?)";
const OWN_SIDE = /^(?:your|ur|you|the|a\/?c|acct?|account|bank|card|date|rs|inr|neft|imps|rtgs|upi|dispute|block|report|sms|\d+$)\b/i;

function messageParty(text: string, type: EntryType): string | undefined {
  const sources =
    type === 'expense'
      ? [
          `\\btrf to\\s+${NAME}${STOP}`,
          `;\\s*${NAME}\\s+credited\\b`, // ICICI: "debited for Rs 500; SWIGGY credited"
          `\\bupi[/-](?:p2[ma]|dr|cr)[/-]\\d+[/-]${NAME}(?=[/\\n;,]|\\s+not\\b|\\s*$)`,
          `\\b(?:to|at)\\s+(?:vpa\\s+)?${NAME}${STOP}`,
          `\\b(?:for|towards|info:?)\\s+${NAME}${STOP}`,
        ]
      : [
          `\\bupi[/-](?:p2[ma]|dr|cr)[/-]\\d+[/-]${NAME}(?=[/\\n;,]|\\s+not\\b|\\s*$)`,
          `\\b(?:from|by)\\s+(?:vpa\\s+)?${NAME}${STOP}`,
          `\\b(?:towards|info:?)\\s+${NAME}${STOP}`,
        ];
  for (const source of sources) {
    const pattern = new RegExp(source, 'giu');
    for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
      pattern.lastIndex = m.index + 1; // a rejected name can contain the start of the right one
      const name = m[1].trim();
      if (OWN_SIDE.test(name) || /\b(?:bank|a\/c|acct?|card)\b.*\d{3,}/i.test(name)) continue;
      const pretty = prettify(name);
      if (pretty) return pretty;
    }
  }
  return undefined;
}

function parseMessage(text: string, ctx: QuickEntryContext): QuickEntry {
  const usable = ctx.accounts.filter(isUsableAccount);
  const debitAt = text.search(DEBIT);
  const creditAt = text.search(CREDIT);
  // "debited ... SWIGGY credited" is a payment: whichever comes first is about this account
  const type: EntryType = creditAt >= 0 && (debitAt < 0 || creditAt < debitAt) ? 'income' : 'expense';
  const hint = cardHint(text);
  const entry: QuickEntry = {
    type,
    amount: messageAmount(text),
    date: messageDate(text, ctx.today),
    paymentMethod: 'UPI',
    warning: NOT_DONE.find(([pattern]) => pattern.test(text))?.[1],
  };

  if (CARD_BILL.test(text)) {
    const card = findAccount(text, usable.filter((a) => a.type === 'credit_card'), 'credit');
    const from = accountForMethod(usable.filter((a) => a.type !== 'credit_card'), 'UPI', ctx.accountId);
    if (card && from) {
      return { ...entry, type: 'transfer', title: 'Card bill payment', accountId: from, transferToAccountId: card.id };
    }
  }

  const named = findAccount(text, usable.filter((a) => a.type !== 'cash'), hint);
  const accountId = accountForMethod(ctx.accounts, 'UPI', named?.id ?? ctx.accountId);
  if (type === 'expense' && CASH_OUT.test(text)) {
    const cash = usable.find((a) => a.type === 'cash');
    if (cash && accountId) {
      return { ...entry, type: 'transfer', title: 'ATM withdrawal', accountId, transferToAccountId: cash.id };
    }
  }

  const party = messageParty(text, type);
  const isRefund = /\brefund(?:ed)?\b/i.test(text);
  const isSalary = /\bsalary\b/i.test(text);
  return {
    ...entry,
    accountId: accountId || undefined,
    title: party ? `${isRefund ? 'Refund from ' : ''}${party}` : isSalary ? 'Salary' : isRefund ? 'Refund' : undefined,
    // The rest of the message can mention things the money was not for, so only the payee counts
    categoryId: categoryFor(isSalary ? `salary ${party ?? ''}` : party ?? '', type, ctx.rules, ctx.categories),
  };
}

// ── Short text ───────────────────────────────────────────────────────────────

const ONLINE_WORDS = /\b(g ?pay|google pay|phone ?pe|paytm|bhim|upi|online|net ?banking|neft|imps|debit card|credit card|card|cc)\b/gi;
const CASH_WORDS = /\bcash\b/gi;
const INCOME_WORDS = /\b(received|recd|got|earned|income|credited|refund|salary|cashback)\b/i;
const FILLER = /^(?:(?:i|paid|pay|spent|spend|bought|buy|gave|got|received|recd|earned|income|credited|for|on|to|at|from|by|via|with|using|in|of|a|the|and)\s+)+|(?:\s+(?:for|on|to|at|from|by|via|with|using|in|of|and))+$/i;
const SHORT_AMOUNT = new RegExp(`(^|[\\s+])(?:${CURRENCY}\\s*)?(${NUMBER})\\s?(k|l|lakhs?)?(?:\\s*(?:/-|rs\\b\\.?|rupees\\b|inr\\b|₹))?(?=$|\\s|,)`, 'i');

function parseShort(input: string, ctx: QuickEntryContext): QuickEntry {
  let text = ` ${input.trim()} `;
  let amount: number | undefined;
  const found = SHORT_AMOUNT.exec(text);
  if (found) {
    const unit = found[3]?.toLowerCase();
    amount = toNumber(found[2]) * (unit === 'k' ? 1000 : unit ? 100000 : 1);
    amount = Math.round(amount * 100) / 100;
    text = `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`;
  }

  let date: string | undefined;
  text = text.replace(/\b(today|yesterday)\b/i, (word) => {
    const [y, m, d] = ctx.today.split('-').map(Number);
    const day = new Date(Date.UTC(y, m - 1, d - (word.toLowerCase() === 'yesterday' ? 1 : 0)));
    date = toIsoDate(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()) ?? undefined;
    return ' ';
  });

  const type: EntryType = /^\s*\+/.test(input) || INCOME_WORDS.test(input) ? 'income' : 'expense';
  const usable = ctx.accounts.filter(isUsableAccount);
  const isCash = /\bcash\b/i.test(text);
  const isOnline = !isCash && text.search(ONLINE_WORDS) >= 0;
  const named = findAccount(input, usable, cardHint(text));
  // With no method named, the account decides it
  const start = named ?? usable.find((a) => a.id === ctx.accountId);
  const paymentMethod = isCash || (!isOnline && start?.type === 'cash') ? 'Cash' : 'UPI';
  const accountId = accountForMethod(ctx.accounts, paymentMethod, start?.id ?? '');

  text = text.replace(ONLINE_WORDS, ' ').replace(CASH_WORDS, ' ');
  if (named && named.type !== 'cash') {
    const nameWords = new Set(words(named.name).filter((w) => !GENERIC.test(w)));
    text = text.split(/\s+/).filter((w) => !nameWords.has(w.toLowerCase())).join(' ');
  }
  const clean = text.replace(/\s+/g, ' ').replace(/^[\s+,.-]+|[\s,.-]+$/g, '').replace(FILLER, '').replace(FILLER, '');
  const title = clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : undefined;
  const byName = ctx.categories.find(
    (c) => !c.isDeleted && (c.type === type || c.type === 'both') && words(c.name).some((w) => w.length > 3 && words(clean).includes(w))
  );
  return {
    type,
    amount,
    title,
    paymentMethod,
    accountId: accountId || undefined,
    categoryId: categoryFor(clean || input, type, ctx.rules, ctx.categories) ?? byName?.id,
    date,
  };
}

const LOOKS_LIKE_MESSAGE =
  /\b(debited|credited|withdrawn|a\/c|acct|avl|refno|vpa|txn|otp|ending|xx+\d+)\b|\b(?:sent|spent|received|paid|deposited|refund(?:ed)?|purchase|payment|using)\b.*(?:₹|\brs\b|\binr\b)|(?:₹|\brs\b\.?|\binr\b).*\b(?:sent|spent|received|paid|deposited|refunded|using)\b/is;

/** Null when there is nothing to read. */
export function parseQuickEntry(input: string, ctx: QuickEntryContext): QuickEntry | null {
  const plain = input.replace(/\s+/g, ' ').trim().slice(0, 1000);
  const text = ctx.currency && ctx.currency.code !== 'INR' ? asRupees(plain, ctx.currency) : plain;
  if (!text) return null;
  const entry = LOOKS_LIKE_MESSAGE.test(text) && text.split(' ').length > 3 ? parseMessage(text, ctx) : parseShort(text, ctx);
  if (entry.amount !== undefined && !(entry.amount > 0)) entry.amount = undefined;
  // The method and account must always go together, whatever was matched
  const account = ctx.accounts.find((a) => a.id === entry.accountId);
  if (account && entry.type !== 'transfer' && !methodFitsAccount(entry.paymentMethod, account.type)) {
    entry.paymentMethod = isCashMethod(entry.paymentMethod) ? 'UPI' : 'Cash';
  }
  return entry;
}
