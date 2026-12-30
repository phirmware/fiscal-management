import { computeMonth, createMonthCache } from "../engine.js";
import type { CategoryMonthCache } from "../engine.js";
import type {
  BudgetState,
  Category,
  CategoryMonthResult,
  Group,
  Month,
  MonthSummary,
} from "../types.js";
import type { BudgetSource } from "./effectiveBudget.js";
import type { OverspendAck } from "./state.js";
import { isAcked } from "./state.js";
import { nextMonth } from "./utils/month.js";
import { roundMoney } from "./utils/money.js";

export type StatusBucket = "ok" | "close" | "full" | "over" | "empty";

export interface MonthBreakdown {
  income: number;
  /** Budget for Needs + Wants categories only. */
  spendingBudget: number;
  /** Σ spent across Needs + Wants categories this month. */
  spendingSpent: number;
  /** Balances carried in from earlier months (Pot surplus +, any unpaid deficit −). */
  spendingCarry: number;
  /** spendingBudget + spendingCarry − spendingSpent. Equals Σ "available" over Needs + Wants rows. */
  leftToSpend: number;
  /** Sum of budgets for Savings-tagged categories. */
  savingsAllocated: number;
  /** Net savings activity this month: Σ (budgeted − spent) for Savings categories. */
  savingsThisMonth: number;
  /** Income minus the full budgeted total. Equals engine.unallocated. */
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
  /** Archived categories only appear in months where money was budgeted into or spent from them. */
  archived: boolean;
}

export interface PrefillResult {
  amount: number;
  sourceMonth: Month | null;
}

export function notYetAssigned(monthSummary: MonthSummary): number {
  // Savings now lives in categories, so the budgeted total already accounts
  // for it — no extra subtraction needed beyond engine.unallocated.
  return roundMoney(monthSummary.unallocated);
}

export function savingsCategoryIds(state: BudgetState): Set<string> {
  const ids = new Set<string>();
  for (const c of state.categories) {
    if (c.group === "Savings") ids.add(c.id);
  }
  return ids;
}

/** Σ budgeted for Savings-tagged categories (planning intent). */
export function savingsAllocated(state: BudgetState, monthSummary: MonthSummary): number {
  const ids = savingsCategoryIds(state);
  let total = 0;
  for (const r of monthSummary.categories) {
    if (ids.has(r.categoryId)) total += r.budgeted;
  }
  return roundMoney(total);
}

/**
 * Per-category savings amount for the month: max(budgeted, spent).
 *
 * This covers both workflows users have:
 *  - Set a budget and don't log a transaction (budget is the savings amount).
 *  - Log a transaction as the deposit (no budget needed).
 *  - Do both — no double-counting.
 *
 * The downside is that a legitimate large withdrawal (spent ≫ budget) is
 * read as "deposited the larger amount", but that's an unusual case for
 * Savings categories and the Pot's `available` still tells the true story.
 */
export function savingsThisMonth(state: BudgetState, monthSummary: MonthSummary): number {
  const ids = savingsCategoryIds(state);
  let total = 0;
  for (const r of monthSummary.categories) {
    if (ids.has(r.categoryId)) total += Math.max(r.budgeted, r.spent);
  }
  return roundMoney(total);
}

function earliestRelevantMonth(state: BudgetState, ids: Set<string>): Month | null {
  let earliest: Month | null = null;
  const consider = (m: Month) => {
    if (!earliest || m < earliest) earliest = m;
  };
  for (const b of state.budgets) if (ids.has(b.categoryId)) consider(b.month);
  for (const t of state.transactions) if (ids.has(t.categoryId)) consider(t.date.slice(0, 7));
  for (const c of state.categories) {
    if (!ids.has(c.id)) continue;
    const first = c.typeSegments[0];
    if (first) consider(first.fromMonth);
  }
  return earliest;
}

/** First month that has any savings-related record — the natural start of the savings story. */
export function earliestSavingsMonth(state: BudgetState): Month | null {
  const ids = savingsCategoryIds(state);
  if (ids.size === 0) return null;
  return earliestRelevantMonth(state, ids);
}

/** Cumulative savings from inception through (and including) `throughMonth`. */
export function cumulativeSavings(
  state: BudgetState,
  throughMonth: Month,
  cache: CategoryMonthCache = createMonthCache(),
): number {
  const ids = savingsCategoryIds(state);
  if (ids.size === 0) return 0;
  const earliest = earliestRelevantMonth(state, ids);
  if (!earliest || earliest > throughMonth) return 0;
  let total = 0;
  let m: Month = earliest;
  while (m <= throughMonth) {
    total += savingsThisMonth(state, computeMonth(state, m, cache));
    if (m === throughMonth) break;
    m = nextMonth(m);
  }
  return roundMoney(total);
}

/**
 * Σ spent across Needs + Wants categories this month.
 *
 * Excludes Savings categories: a "deposit" or "withdrawal" against a savings pot
 * isn't day-to-day spend, so it shouldn't reduce the "left to spend" figure.
 */
function spendingSpent(state: BudgetState, monthSummary: MonthSummary): number {
  const savingsIds = savingsCategoryIds(state);
  let total = 0;
  for (const r of monthSummary.categories) {
    if (savingsIds.has(r.categoryId)) continue;
    total += r.spent;
  }
  return roundMoney(total);
}

/**
 * Σ balances brought in from earlier months across Needs + Wants categories:
 * Pot surpluses add to what you can spend, and any deficit (an overspent Pot,
 * or a Limit overspend you accepted) takes away from it until it's paid off.
 */
function spendingCarry(state: BudgetState, monthSummary: MonthSummary): number {
  const savingsIds = savingsCategoryIds(state);
  let total = 0;
  for (const r of monthSummary.categories) {
    if (savingsIds.has(r.categoryId)) continue;
    total += r.carryIn;
  }
  return roundMoney(total);
}

export function monthBreakdown(
  state: BudgetState,
  monthSummary: MonthSummary,
): MonthBreakdown {
  const allocated = savingsAllocated(state, monthSummary);
  const net = savingsThisMonth(state, monthSummary);
  const spendBudget = roundMoney(monthSummary.totalBudgeted - allocated);
  const spent = spendingSpent(state, monthSummary);
  const carry = spendingCarry(state, monthSummary);
  return {
    income: roundMoney(monthSummary.income),
    spendingBudget: spendBudget,
    spendingSpent: spent,
    spendingCarry: carry,
    leftToSpend: roundMoney(spendBudget + carry - spent),
    savingsAllocated: allocated,
    savingsThisMonth: net,
    notYetAssigned: notYetAssigned(monthSummary),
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
      archived: cat.archived,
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

export function groupTotals(
  state: BudgetState,
  monthSummary: MonthSummary,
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
    // Savings actual = net savings activity from Savings categories.
    savings: roundMoney(Math.max(0, savingsThisMonth(state, monthSummary))),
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
    if (r.categoryId === exceptCategoryId || r.archived) continue;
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
