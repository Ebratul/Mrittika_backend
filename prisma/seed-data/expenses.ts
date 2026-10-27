import { ExpenseCategoryCode, RecurrenceFrequency } from '../../src/generated/prisma/client.js';

export interface ExpenseCategorySeed {
  code: ExpenseCategoryCode;
  nameBn: string;
  nameEn: string;
}

/** Daily Accounts expense columns in sheet order, then RIDER and OTHER. */
export const EXPENSE_CATEGORIES: readonly ExpenseCategorySeed[] = [
  { code: ExpenseCategoryCode.MARKETING, nameBn: 'মার্কেটিং', nameEn: 'Marketing' },
  { code: ExpenseCategoryCode.DAILY_COST, nameBn: 'দৈনিক খরচ', nameEn: 'Daily Cost' },
  { code: ExpenseCategoryCode.GAS, nameBn: 'গ্যাস', nameEn: 'Gas' },
  { code: ExpenseCategoryCode.TRANSPORT, nameBn: 'যাতায়াত', nameEn: 'Transport' },
  { code: ExpenseCategoryCode.SNACKS, nameBn: 'নাস্তা', nameEn: 'Snacks' },
  { code: ExpenseCategoryCode.UTILITIES, nameBn: 'ইউটিলিটি বিল', nameEn: 'Utilities' },
  { code: ExpenseCategoryCode.RIDER, nameBn: 'রাইডার', nameEn: 'Rider' },
  { code: ExpenseCategoryCode.OTHER, nameBn: 'অন্যান্য', nameEn: 'Other' },
];

export interface RecurringExpenseSeed {
  code: ExpenseCategoryCode;
  amount: string;
  frequency: RecurrenceFrequency;
}

/** business-rules.md §4.4. */
export const RECURRING_EXPENSES: readonly RecurringExpenseSeed[] = [
  { code: ExpenseCategoryCode.MARKETING, amount: '3000.00', frequency: RecurrenceFrequency.DAILY },
  { code: ExpenseCategoryCode.DAILY_COST, amount: '5050.00', frequency: RecurrenceFrequency.DAILY },
];

/** First day the recurring expenses are posted; the owner confirms the go-live date. */
export const RECURRING_START_DATE = '2026-10-01';
