export type Group = "Needs" | "Wants";

export type CategoryType = "Pot" | "Limit";

export type Month = string;

export type IsoDate = string;

export interface TypeSegment {
  fromMonth: Month;
  type: CategoryType;
}

export interface Category {
  id: string;
  name: string;
  group: Group;
  typeSegments: TypeSegment[];
  archived: boolean;
  annualTarget?: number;
}

export interface MonthlyBudget {
  categoryId: string;
  month: Month;
  amount: number;
}

export interface Transaction {
  id: string;
  categoryId: string;
  date: IsoDate;
  amount: number;
  note?: string;
  /** Wealth account it was paid with. Ignored by the engine; moves that account's estimated balance. */
  accountId?: string;
  /** Epoch ms when logged — orders same-day entries against balance check-ins. */
  loggedAt?: number;
  /** Repeating rule this was logged from — marks that month's occurrence as done. */
  recurringId?: string;
}

export interface SavingsAccount {
  id: string;
  name: string;
  startingBalance: number;
}

export interface SavingsEntry {
  accountId: string;
  month: Month;
  amount: number;
}

export interface IncomeEntry {
  month: Month;
  netAmount: number;
}

/**
 * How much of the month's income to budget, from `fromMonth` until the next
 * entry. The rest of the income is kept for savings. `amount: null` switches
 * it off again (budget all income).
 */
export interface AmountToBudget {
  fromMonth: Month;
  amount: number | null;
}

/**
 * An accepted overspend: the deficit a category closed this month with rolls
 * into the next month (and keeps rolling while it stays negative). Pots do
 * this by nature; this makes Limit categories do it too, once accepted.
 */
export interface OverspendCarry {
  categoryId: string;
  month: Month;
}

export interface BudgetState {
  categories: Category[];
  budgets: MonthlyBudget[];
  transactions: Transaction[];
  savingsAccounts: SavingsAccount[];
  savingsEntries: SavingsEntry[];
  income: IncomeEntry[];
  /** Optional: a set amount to budget instead of all income (see AmountToBudget). */
  amountToBudget?: AmountToBudget[];
  /** Optional: accepted overspends that roll forward (see OverspendCarry). */
  overspendCarries?: OverspendCarry[];
}

export interface CategoryMonthResult {
  categoryId: string;
  type: CategoryType;
  budgeted: number;
  spent: number;
  carryIn: number;
  available: number;
}

export interface MonthSummary {
  month: Month;
  income: number;
  incomeSet: boolean;
  /** What the budgets are measured against: the set amount to budget, otherwise income. */
  toBudget: number;
  /** Whether an amount to budget applies to this month. */
  toBudgetSet: boolean;
  totalBudgeted: number;
  totalSpent: number;
  /** toBudget − totalBudgeted. */
  unallocated: number;
  categories: CategoryMonthResult[];
  releasedFromConversions: number;
}

export interface SavingsSummary {
  monthTotal: number;
  cumulativeByAccount: Record<string, number>;
  cumulativeTotal: number;
}

export interface RangeMonthSummary extends MonthSummary {
  savings: SavingsSummary;
}
