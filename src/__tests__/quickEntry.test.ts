import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../constants/defaults';
import { methodFitsAccount } from '../utils/accounts';
import { parseQuickEntry, QuickEntry } from '../utils/quickEntryParser';
import { makeAccount, NOW } from './helpers';

const accounts = [
  makeAccount('hdfc', { name: 'HDFC Savings', isDefault: true }),
  makeAccount('sbi', { name: 'SBI 4321' }),
  makeAccount('hdfccc', { name: 'HDFC Credit Card', type: 'credit_card' }),
  makeAccount('icicicc', { name: 'ICICI Amazon 9008', type: 'credit_card' }),
  makeAccount('cash', { name: 'Cash', type: 'cash' }),
];
const ctx = { accounts, categories: DEFAULT_CATEGORIES, rules: [], accountId: 'hdfc', today: '2026-12-20' };
const parse = (text: string) => parseQuickEntry(text, ctx);

describe('short text', () => {
  const cases: [string, Partial<QuickEntry>][] = [
    ['250 lunch gpay', { amount: 250, type: 'expense', title: 'Lunch', paymentMethod: 'UPI', accountId: 'hdfc', categoryId: 'cat_food' }],
    ['1200 petrol card', { amount: 1200, title: 'Petrol', paymentMethod: 'UPI', accountId: 'hdfccc', categoryId: 'cat_transport' }],
    ['500 cash groceries', { amount: 500, title: 'Groceries', paymentMethod: 'Cash', accountId: 'cash', categoryId: 'cat_groceries' }],
    ['paid ₹1,50,000.50 for rent', { amount: 150000.5, title: 'Rent', categoryId: 'cat_housing' }],
    ['coffee 180', { amount: 180, title: 'Coffee', categoryId: 'cat_food', date: undefined }],
    ['1.5k shoes phonepe yesterday', { amount: 1500, title: 'Shoes', date: '2026-12-19' }],
    ['300 uber sbi', { amount: 300, title: 'Uber', accountId: 'sbi', categoryId: 'cat_transport' }],
    ['+2000 freelance logo', { amount: 2000, type: 'income', title: 'Freelance logo', categoryId: 'cat_freelance' }],
    ['got 500 from Ravi cash', { amount: 500, type: 'income', title: 'Ravi', accountId: 'cash', paymentMethod: 'Cash' }],
    ['7up 40rs', { amount: 40, title: '7up' }],
    ['250/- auto', { amount: 250, title: 'Auto' }],
    ['lunch', { amount: undefined, title: 'Lunch' }],
  ];
  it.each(cases)('%s', (text, expected) => expect(parse(text)).toMatchObject(expected));
  it('has nothing to say about blank text', () => expect(parse('  \n ')).toBeNull());
  it('uses the user\'s own rules first', () => {
    const rules = [{ id: 'r', pattern: 'lunch', categoryId: 'cat_personal', createdAt: NOW }];
    expect(parseQuickEntry('250 lunch', { ...ctx, rules })?.categoryId).toBe('cat_personal');
  });
  it('starts from the account being viewed', () => {
    expect(parseQuickEntry('20 tea', { ...ctx, accountId: 'cash' })).toMatchObject({ accountId: 'cash', paymentMethod: 'Cash' });
    expect(parseQuickEntry('20 tea gpay', { ...ctx, accountId: 'cash' })).toMatchObject({ accountId: 'hdfc', paymentMethod: 'UPI' });
  });
});

describe('bank and UPI messages', () => {
  const cases: [string, string, Partial<QuickEntry>][] = [
    ['generic UPI', 'Rs. 450.00 debited via UPI to Swiggy on 12-12-26. Ref 634512345678', { amount: 450, type: 'expense', title: 'Swiggy', categoryId: 'cat_food', date: '2026-12-12', accountId: 'hdfc' }],
    ['HDFC card', 'INR 1,200 spent on HDFC Card xx1234 at AMAZON on 2026-12-01', { amount: 1200, type: 'expense', title: 'Amazon', accountId: 'hdfccc', categoryId: 'cat_shopping', date: '2026-12-01' }],
    ['bare credit', 'credited Rs. 50000', { amount: 50000, type: 'income' }],
    ['HDFC UPI', 'Sent Rs.250.00 From HDFC Bank A/C x1234 To ZOMATO On 12/12/26 Ref 123456789012 Not You? Call 18002586161/SMS BLOCK UPI to 7308080808', { amount: 250, type: 'expense', title: 'Zomato', accountId: 'hdfc', date: '2026-12-12' }],
    ['SBI UPI', 'Dear UPI user A/C X4321 debited by 120.0 on date 12Dec26 trf to RAMESH KUMAR Refno 634512345678. If not u? call 1800111109. -SBI', { amount: 120, type: 'expense', title: 'Ramesh Kumar', accountId: 'sbi', date: '2026-12-12' }],
    ['ICICI UPI', 'ICICI Bank Acct XX123 debited for Rs 500.00 on 12-Dec-26; SWIGGY credited. UPI:634512345678. Call 18002662 for dispute.', { amount: 500, type: 'expense', title: 'Swiggy', date: '2026-12-12' }],
    ['Axis UPI', 'INR 350.00 debited A/c no. XX1234 12-12-26, 10:20:30 UPI/P2M/634512345678/BLINKIT Not you? SMS BLOCKUPI Cust ID to 919951860002 Axis Bank', { amount: 350, type: 'expense', title: 'Blinkit', categoryId: 'cat_groceries', date: '2026-12-12' }],
    ['Kotak UPI', 'Sent Rs.100.00 from Kotak Bank AC X1234 to chaipoint@ybl on 12-12-26.UPI Ref 634512345678. Not you, https://kotak.com/fraud', { amount: 100, type: 'expense', title: 'Chaipoint', date: '2026-12-12' }],
    ['Kotak credit', 'Received Rs.500.00 in your Kotak Bank AC X1234 from ravi.k@okaxis on 12-12-26.UPI Ref:634512345678.', { amount: 500, type: 'income', title: 'Ravi.K' }],
    ['HDFC salary', 'Update! INR 85,000.00 deposited in HDFC Bank A/c XX1234 on 01-DEC-26 for SALARY NOV. Avl bal INR 1,20,500.50. Cheque deposits in A/C are subject to clearing', { amount: 85000, type: 'income', title: 'Salary', categoryId: 'cat_salary', accountId: 'hdfc', date: '2026-12-01' }],
    ['balance first', 'Avl Bal INR 10,000.00. INR 200.00 debited from A/c XX4321 on 05-12-26 to IRCTC', { amount: 200, type: 'expense', title: 'Irctc', accountId: 'sbi', categoryId: 'cat_travel' }],
    ['SBI card', 'Rs.2,499.00 spent on your SBI Credit Card ending 1111 at FLIPKART on 10/12/26. Trxn. not done by you? Report at https://sbicard.com/Dispute', { amount: 2499, type: 'expense', title: 'Flipkart', categoryId: 'cat_shopping' }],
    ['ICICI card by last digits', 'INR 899.00 spent using ICICI Bank Card XX9008 on 05-Dec-26 on NETFLIX. Avl Limit: INR 99,101.00. If not you, call 18002662', { amount: 899, type: 'expense', accountId: 'icicicc', date: '2026-12-05' }],
    ['thank you for using', 'Thank you for using your HDFC Bank Credit Card ending 1234 for Rs. 799.00 at PVR CINEMAS on 08-12-2026', { amount: 799, type: 'expense', title: 'Pvr Cinemas', accountId: 'hdfccc', categoryId: 'cat_entertainment', date: '2026-12-08' }],
    ['debit card', 'Rs.640.00 paid using HDFC Bank Debit Card xx1234 at APOLLO PHARMACY on 09-12-26', { amount: 640, title: 'Apollo Pharmacy', accountId: 'hdfc', categoryId: 'cat_health' }],
    ['ATM', 'Rs 2000 withdrawn from A/c XX4321 at ATM S1BW000 on 11-12-26. Avl Bal Rs 5,000.00', { amount: 2000, type: 'transfer', title: 'ATM withdrawal', accountId: 'sbi', transferToAccountId: 'cash' }],
    ['card bill', 'Payment of Rs 5,000.00 has been received on your ICICI Bank Credit Card XX9008 on 12-12-26. Thank you', { amount: 5000, type: 'transfer', accountId: 'hdfc', transferToAccountId: 'icicicc' }],
    ['refund', 'Rs.300.00 refunded to your HDFC Bank Card XX1234 by MYNTRA on 12-12-26', { amount: 300, type: 'income', title: 'Refund from Myntra', accountId: 'hdfccc' }],
    ['Paytm', 'Paid Rs.120 to Chai Point from Paytm Balance. Updated Balance: Rs 880', { amount: 120, type: 'expense', title: 'Chai Point', categoryId: 'cat_food' }],
    ['autopay', 'Your a/c XX4321 is debited for Rs.649.00 towards NETFLIX on 12-12-26 via UPI AutoPay', { amount: 649, title: 'Netflix', categoryId: 'cat_entertainment', accountId: 'sbi' }],
    ['NEFT', 'Your A/c XX4321 is credited with INR 12,345.67 on 03-12-26 by NEFT from ACME CORP PVT LTD. -SBI', { amount: 12345.67, type: 'income', title: 'Acme Corp Pvt Ltd', accountId: 'sbi' }],
    ['spread over lines', 'Sent Rs.75.00\nFrom HDFC Bank A/C *1234\nTo KIRANA STORE\nOn 12/12/26\nRef 634512345678', { amount: 75, title: 'Kirana Store', categoryId: 'cat_groceries', date: '2026-12-12' }],
  ];
  it.each(cases)('%s', (_name, text, expected) => expect(parse(text)).toMatchObject(expected));

  it.each([
    ['123456 is the OTP for txn of INR 500.00 at AMAZON on HDFC Bank card xx1234', 'OTP'],
    ['Your txn of Rs 500 at AMAZON on card XX1234 was declined due to insufficient funds', 'did not go through'],
    ['Rs 649 will be debited from your A/c XX4321 on 25-12-26 for NETFLIX', 'not happened yet'],
    ['RAVI has requested Rs. 300 from you on Google Pay. On approving, Rs 300 will be debited from A/c', 'not happened yet'],
  ])('warns: %s', (text, warning) => expect(parse(text)?.warning).toContain(warning));

  it('always pairs a payment method with an account it can be used with', () => {
    for (const [, text] of cases) {
      for (const only of [accounts, accounts.slice(0, 1), accounts.slice(-1)]) {
        const e = parseQuickEntry(text, { ...ctx, accounts: only, accountId: only[0].id })!;
        const account = only.find((a) => a.id === e.accountId);
        if (account && e.type !== 'transfer') expect(methodFitsAccount(e.paymentMethod, account.type)).toBe(true);
      }
    }
  });
  it('copes quickly with very long text', () => {
    const start = Date.now();
    parse(`Rs 5 debited to ${'a '.repeat(20000)}`);
    parse('to '.repeat(20000));
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
