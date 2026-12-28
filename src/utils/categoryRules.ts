import { Category, CategoryRule, EntryType } from '../types';

/** Keywords that work without any setup. The user's own rules always come first. Never stored or synced. */
const BUILT_IN_RULES: [categoryId: string, pattern: string][] = [
  ['cat_food', 'SWIGGY|ZOMATO|DOMINOS|MCDONALD|\\bKFC\\b|PIZZA|BURGER|RESTAURANT|\\bCAFE|STARBUCKS|COFFEE|\\bTEA\\b|\\bCHAI\\b|LUNCH|DINNER|BREAKFAST|SNACKS?\\b|BIRYANI'],
  ['cat_groceries', 'INSTAMART|BIGBASKET|BIG BASKET|BLINKIT|ZEPTO|\\bD ?MART\\b|JIOMART|GROCER|KIRANA|SUPERMARKET|VEGETABLES|\\bMILK\\b'],
  ['cat_transport', '\\bUBER\\b|\\bOLA\\b|RAPIDO|\\bMETRO\\b|PETROL|DIESEL|\\bFUEL\\b|FASTAG|\\bHPCL\\b|\\bBPCL\\b|\\bIOCL\\b|INDIAN ?OIL|PARKING|\\bCAB\\b|\\bTAXI\\b'],
  ['cat_utilities', 'ELECTRICITY|BESCOM|\\bTNEB\\b|TANGEDCO|MSEB|BROADBAND|AIRTEL|\\bJIO\\b|VODAFONE|\\bBSNL\\b|RECHARGE|WATER BILL|\\bLPG\\b'],
  ['cat_entertainment', 'NETFLIX|SPOTIFY|HOTSTAR|PRIME VIDEO|BOOKMYSHOW|\\bPVR\\b|\\bINOX\\b|YOUTUBE|\\bMOVIE'],
  ['cat_shopping', 'AMAZON|FLIPKART|MYNTRA|\\bAJIO\\b|MEESHO|NYKAA'],
  ['cat_health', 'APOLLO|PHARMEASY|\\b1MG\\b|PHARMACY|HOSPITAL|MEDICAL|MEDICINE|CLINIC|\\bGYM\\b|CULT ?FIT'],
  ['cat_travel', '\\bIRCTC\\b|MAKEMYTRIP|GOIBIBO|\\bINDIGO\\b|AIR ?INDIA|\\bOYO\\b|REDBUS'],
  ['cat_housing', '\\bRENT\\b'],
  ['cat_education', 'UDEMY|COURSERA|SCHOOL|COLLEGE|TUITION'],
  ['cat_personal', 'SALON|HAIRCUT|\\bSPA\\b'],
  ['cat_salary', '\\bSALARY\\b|PAYROLL'],
  ['cat_investment', 'DIVIDEND|\\bINTEREST\\b|\\bINT ?PD\\b'],
];

const MAX_PATTERN = 200;
const MAX_TEXT = 300;
/** A repeated group that itself repeats, such as (a+)+, can take forever on some text. */
const NESTED_REPEAT = /\([^)]*[+*{][^)]*\)\s*[+*{]/;

const compiled = new Map<string, RegExp | null>();

/** Keywords separated by "|", or any regular expression. Capital letters do not matter. Null if unusable. */
export function compilePattern(pattern: string): RegExp | null {
  const source = pattern.trim();
  if (compiled.has(source)) return compiled.get(source)!;
  let regex: RegExp | null = null;
  if (source && source.length <= MAX_PATTERN && !NESTED_REPEAT.test(source)) {
    try {
      regex = new RegExp(source, 'i');
    } catch {
      // Not a valid expression, for example "C++", so look for the words exactly as written
      regex = new RegExp(source.split('|').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
    }
    if (regex.test('')) regex = null; // would match everything
  }
  compiled.set(source, regex);
  return regex;
}

const matchLength = (pattern: string, text: string): number => compilePattern(pattern)?.exec(text)?.[0].length ?? 0;

const fits = (category: Category | undefined, type: EntryType): category is Category =>
  category !== undefined && !category.isDeleted && (category.type === type || category.type === 'both');

/**
 * The category for a description, or undefined. Saved rules beat the built-in keywords. When several
 * match, the longest matched text wins ("INSTAMART" over "SWIGGY"), then the newest rule.
 */
export function categoryFor(
  description: string,
  type: EntryType,
  rules: CategoryRule[],
  categories: Category[]
): string | undefined {
  const text = description.slice(0, MAX_TEXT);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const best = (candidates: { categoryId: string; pattern: string }[]): string | undefined => {
    let winner: string | undefined;
    let longest = 0;
    for (const rule of candidates) {
      if (!fits(byId.get(rule.categoryId), type)) continue;
      const length = matchLength(rule.pattern, text);
      if (length > longest) [winner, longest] = [rule.categoryId, length];
    }
    return winner;
  };
  const saved = rules.filter((r) => !r.isDeleted).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return best(saved) ?? best(BUILT_IN_RULES.map(([categoryId, pattern]) => ({ categoryId, pattern })));
}

const NOISE = /^(upi|imps|neft|rtgs|pos|ecom|ach|nach|billpay|bil|inb|mob|txn|ref|no|dr|cr|debit|credit|card|payment|paid|purchase|to|from|by|at|for|the|pvt|ltd|limited|india|bank|p2m|p2a|p2p)$/i;

/** A starting point for a new rule: the first real word of a bank narration, usually the merchant. */
export function suggestPattern(description: string): string {
  const words = description.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/\d/.test(w) && !NOISE.test(w));
  return (words[0] ?? description.trim().split(/\s+/)[0] ?? '').toUpperCase();
}
