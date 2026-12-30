import type {
  BudgetState,
  Category,
  CategoryMonthResult,
  Group,
  Month,
  MonthSummary,
  Transaction,
} from "../types.js";
import type { BudgetSource } from "./effectiveBudget.js";
import type { OverspendAck } from "./state.js";
import { isAcked } from "./state.js";
import { roundMoney } from "./utils/money.js";

export type StatusBucket = "ok" | "close" | "full" | "over" | "empty";

export interface MonthBreakdown {
  income: number;
  /** The set amount to budget, otherwise income. */
  toBudget: number;
  /** Whether an amount to budget applies to this month. */
  toBudgetSet: boolean;
  /** income − toBudget when an amount to budget is set (negative = budgeting more than income); otherwise 0. */
  keptForSavings: number;
  /** Σ budgeted across this month's categories (archived ones are left out). */
  spendingBudget: number;
  /** Σ spent across this month's categories. */
  spendingSpent: number;
  /** Balances carried in from earlier months (Pot surplus +, any unpaid deficit −). */
  spendingCarry: number;
  /** spendingBudget + spendingCarry − spendingSpent. Equals Σ "available" over all rows. */
  leftToSpend: number;
  /** Σ negative carry-ins only (unpaid overspend from earlier months); always ≤ 0. */
  spendingDebtCarry: number;
  /**
   * What's left from this month's budget alone: spendingBudget + spendingDebtCarry − spendingSpent.
   * Pot surpluses carried in are ignored; earlier overspend still counts.
   */
  leftThisMonth: number;
  /** Money moved into savings accounts for this budget month. */
  movedToSavings: number;
  /** See `notYetAssigned()`. */
  notYetAssigned: number;
}

export interface GroupTotals {
  needs: number;
  wants: number;
  savings: number;
}

export interface FiftyThirtyTwenty {
  needs: number;
  wants: number;
  savings: number;
}

export interface OverspendRow {
  categoryId: string;
  name: string;
  amount: number;
  acknowledged: boolean;
}

/**
 * UI-side view of a category for a month. `budgeted`/`available`/`status` are
 * "display" values: if no MonthlyBudget record exists for this month, they
 * reflect the prefill from the most recent prior month. The engine never sees
 * prefills — they live entirely in this layer.
 */
export interface CategoryRow {
  categoryId: string;
  name: string;
  group: Group;
  type: CategoryMonthResult["type"];
  spent: number;
  carryIn: number;
  budgeted: number;
  available: number;
  status: StatusBucket;
  acknowledged: boolean;
  prefillSourceMonth: Month | null;
  /**
   * This month's one-off adjustments already inside `budgeted` (overspend
   * fixes, category moves). `budgeted − adjustment` is the planned budget.
   */
  adjustment: number;
}

export interface PrefillResult {
  amount: number;
  sourceMonth: Month | null;
}

/**
 * Spends that count in calculations. Archived categories are left out of every
 * month; their entries are kept (and still move account balances).
 */
export function countedTransactions(state: BudgetState): Transaction[] {
  const archived = new Set<string>();
  for (const c of state.categories) if (c.archived) archived.add(c.id);
  return archived.size === 0 ? state.transactions : state.transactions.filter((t) => !archived.has(t.categoryId));
}

/**
 * Money with no job yet.
 *
 * - With an amount to budget set: amount to budget − everything budgeted.
 *   Savings come out of the income kept back, so transfers into savings
 *   accounts don't change it.
 * - Otherwise: income − everything budgeted − money moved into savings
 *   accounts for the month. Moving the rest of your pay there gives it a job
 *   just like a budget does.
 */
export function notYetAssigned(monthSummary: MonthSummary, movedToSavings = 0): number {
  if (monthSummary.toBudgetSet) return roundMoney(monthSummary.unallocated);
  return roundMoney(monthSummary.unallocated - movedToSavings);
}

/**
 * How much of a negative "not yet assigned" comes only from moving more to
 * savings than was left after budgeting (e.g. saving ahead of a card bill
 * that next month's pay will clear). 0 when it's negative because the budget
 * itself is bigger than income, or when an amount to budget is set.
 */
export function savedAhead(b: Pick<MonthBreakdown, "toBudgetSet" | "income" | "spendingBudget" | "notYetAssigned">): number {
  if (b.toBudgetSet || b.notYetAssigned >= 0) return 0;
  if (roundMoney(b.income - b.spendingBudget) < 0) return 0;
  return roundMoney(-b.notYetAssigned);
}

function sumRows(monthSummary: MonthSummary, pick: (r: CategoryMonthResult) => number): number {
  let total = 0;
  for (const r of monthSummary.categories) total += pick(r);
  return roundMoney(total);
}

/**
 * `movedToSavings` is money moved into savings accounts for the month (see
 * `app/saved.ts`); the budget engine itself never sees it.
 */
export function monthBreakdown(monthSummary: MonthSummary, movedToSavings = 0): MonthBreakdown {
  const budget = roundMoney(monthSummary.totalBudgeted);
  const spent = sumRows(monthSummary, (r) => r.spent);
  const carry = sumRows(monthSummary, (r) => r.carryIn);
  const debtCarry = sumRows(monthSummary, (r) => Math.min(0, r.carryIn));
  return {
    income: roundMoney(monthSummary.income),
    toBudget: roundMoney(monthSummary.toBudget),
    toBudgetSet: monthSummary.toBudgetSet,
    keptForSavings: monthSummary.toBudgetSet ? roundMoney(monthSummary.income - monthSummary.toBudget) : 0,
    spendingBudget: budget,
    spendingSpent: spent,
    spendingCarry: carry,
    leftToSpend: roundMoney(budget + carry - spent),
    spendingDebtCarry: debtCarry,
    leftThisMonth: roundMoney(budget + debtCarry - spent),
    movedToSavings: roundMoney(movedToSavings),
    notYetAssigned: notYetAssigned(monthSummary, movedToSavings),
  };
}

export function categoryStatus(input: {
  budgeted: number;
  spent: number;
  carryIn: number;
  available: number;
  type: CategoryMonthResult["type"];
}): StatusBucket {
  const budgeted = roundMoney(input.budgeted);
  const spent = roundMoney(input.spent);
  const carryIn = roundMoney(input.carryIn);
  const available = roundMoney(input.available);
  if (budgeted === 0 && spent === 0 && carryIn === 0) return "empty";
  if (available < 0) return "over";
  const reference = roundMoney(input.type === "Pot" ? budgeted + carryIn : budgeted);
  if (reference <= 0) return available < 0 ? "over" : "ok";
  const usedFraction = (reference - available) / reference;
  // At/over the line but not yet overspent — distinct visual from "almost".
  if (usedFraction >= 1) return "full";
  if (usedFraction >= 0.75) return "close";
  return "ok";
}

/**
 * Returns the prefill that should drive the input for (categoryId, month).
 * Uses *baseline* budgets only — reallocations are one-month adjustments and
 * are deliberately ignored as a prefill source so a fix in month M doesn't
 * leak into M+1's prefilled budget.
 *
 * - `null` ⇢ a baseline budget or a reallocation exists for this month; no prefill.
 * - `{ amount, sourceMonth: Month }` ⇢ no record, prefilled from a prior baseline.
 * - `{ amount: 0, sourceMonth: null }` ⇢ no record, no prior baseline found.
 */
export function findPrefillBudget(
  source: BudgetSource,
  categoryId: string,
  month: Month,
): PrefillResult | null {
  let best: { amount: number; month: Month } | null = null;
  let recordExists = false;

  for (const b of source.baseline) {
    if (b.categoryId !== categoryId) continue;
    if (b.month === month) {
      recordExists = true;
      continue;
    }
    if (b.month > month) continue;
    if (!best || b.month > best.month) best = { amount: b.amount, month: b.month };
  }

  // A reallocation for this month also counts as "set" — no prefill needed.
  if (!recordExists) {
    for (const r of source.reallocations) {
      if (r.categoryId === categoryId && r.month === month) {
        recordExists = true;
        break;
      }
    }
  }

  if (recordExists) return null;
  if (!best) return { amount: 0, sourceMonth: null };
  return { amount: best.amount, sourceMonth: best.month };
}

function adjustmentFor(source: BudgetSource, categoryId: string, month: Month): number {
  let sum = 0;
  for (const r of source.reallocations) if (r.categoryId === categoryId && r.month === month) sum += r.delta;
  return roundMoney(sum);
}

export function categoryRows(
  state: BudgetState,
  source: BudgetSource,
  monthSummary: MonthSummary,
  acks: OverspendAck[],
  month: Month,
): CategoryRow[] {
  const byId = new Map<string, Category>();
  for (const c of state.categories) byId.set(c.id, c);

  const rows: CategoryRow[] = [];
  for (const r of monthSummary.categories) {
    const cat = byId.get(r.categoryId);
    if (!cat) continue;

    const prefill = findPrefillBudget(source, r.categoryId, month);
    const displayBudgeted = roundMoney(prefill ? prefill.amount : r.budgeted);
    const displayAvailable = roundMoney(r.carryIn + displayBudgeted - r.spent);
    const status = categoryStatus({
      budgeted: displayBudgeted,
      spent: roundMoney(r.spent),
      carryIn: roundMoney(r.carryIn),
      available: displayAvailable,
      type: r.type,
    });

    rows.push({
      categoryId: r.categoryId,
      name: cat.name,
      group: cat.group,
      type: r.type,
      spent: roundMoney(r.spent),
      carryIn: roundMoney(r.carryIn),
      budgeted: displayBudgeted,
      available: displayAvailable,
      status,
      acknowledged: isAcked(acks, r.categoryId, month),
      prefillSourceMonth: prefill?.sourceMonth ?? null,
      adjustment: prefill ? 0 : adjustmentFor(source, r.categoryId, month),
    });
  }
  return rows;
}

export function overspends(rows: CategoryRow[]): OverspendRow[] {
  const out: OverspendRow[] = [];
  for (const r of rows) {
    const available = roundMoney(r.available);
    if (available >= 0) continue;
    out.push({
      categoryId: r.categoryId,
      name: r.name,
      amount: roundMoney(-available),
      acknowledged: r.acknowledged,
    });
  }
  return out;
}

export function unresolvedOverspends(rows: CategoryRow[]): OverspendRow[] {
  return overspends(rows).filter((r) => !r.acknowledged);
}

/** Needs/Wants spending, plus `saved` (net money moved into savings accounts). */
export function groupTotals(
  state: BudgetState,
  monthSummary: MonthSummary,
  saved = 0,
): GroupTotals {
  const byId = new Map<string, Category>();
  for (const c of state.categories) byId.set(c.id, c);

  let needs = 0;
  let wants = 0;
  for (const r of monthSummary.categories) {
    const cat = byId.get(r.categoryId);
    if (!cat) continue;
    if (cat.group === "Needs") needs += r.spent;
    else if (cat.group === "Wants") wants += r.spent;
  }
  return {
    needs: roundMoney(needs),
    wants: roundMoney(wants),
    savings: roundMoney(Math.max(0, saved)),
  };
}

export function fiftyThirtyTwentyBenchmark(income: number): FiftyThirtyTwenty {
  return {
    needs: roundMoney(income * 0.5),
    wants: roundMoney(income * 0.3),
    savings: roundMoney(income * 0.2),
  };
}

export interface DonorCandidate {
  categoryId: string;
  name: string;
  group: Group;
  available: number;
}

export function reallocationDonors(
  rows: CategoryRow[],
  exceptCategoryId: string,
  minAvailable: number,
): DonorCandidate[] {
  const donors: DonorCandidate[] = [];
  for (const r of rows) {
    const available = roundMoney(r.available);
    if (r.categoryId === exceptCategoryId) continue;
    if (available < minAvailable) continue;
    donors.push({
      categoryId: r.categoryId,
      name: r.name,
      group: r.group,
      available,
    });
  }
  donors.sort((a, b) => b.available - a.available);
  return donors;
}
