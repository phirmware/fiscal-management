import type {
  AmountToBudget,
  BudgetState,
  Category,
  CategoryMonthResult,
  CategoryType,
  Month,
  MonthSummary,
  RangeMonthSummary,
  SavingsSummary,
  TypeSegment,
} from "./types.js";
import { roundMoney } from "./app/utils/money.js";

export function prevMonth(month: Month): Month {
  const [y, m] = parseMonth(month);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${pad2(m - 1)}`;
}

export function nextMonth(month: Month): Month {
  const [y, m] = parseMonth(month);
  if (m === 12) return `${y + 1}-01`;
  return `${y}-${pad2(m + 1)}`;
}

export function monthFromDate(date: string): Month {
  return date.slice(0, 7);
}

function parseMonth(month: Month): [number, number] {
  const [yStr, mStr] = month.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new Error(`Invalid month "${month}", expected "YYYY-MM"`);
  }
  return [y, m];
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function activeSegment(category: Category, month: Month): TypeSegment {
  const segs = category.typeSegments;
  if (segs.length === 0) {
    throw new Error(`Category "${category.id}" has no type segments`);
  }
  let active = segs[0]!;
  for (const seg of segs) {
    if (seg.fromMonth <= month) active = seg;
    else break;
  }
  return active;
}

export function resolveType(category: Category, month: Month): CategoryType {
  return activeSegment(category, month).type;
}

function sumBudgeted(state: BudgetState, categoryId: string, month: Month): number {
  let total = 0;
  for (const b of state.budgets) {
    if (b.categoryId === categoryId && b.month === month) total += b.amount;
  }
  return roundMoney(total);
}

function sumSpent(state: BudgetState, categoryId: string, month: Month): number {
  let total = 0;
  for (const t of state.transactions) {
    if (t.categoryId === categoryId && monthFromDate(t.date) === month) {
      total += t.amount;
    }
  }
  return roundMoney(total);
}

function isCarried(state: BudgetState, categoryId: string, month: Month): boolean {
  return !!state.overspendCarries?.some((c) => c.categoryId === categoryId && c.month === month);
}

/** True when an accepted overspend exists in this category before `month` — the only case worth recursing for. */
function hasDeficitCarry(state: BudgetState, categoryId: string, month: Month): boolean {
  return !!state.overspendCarries?.some((c) => c.categoryId === categoryId && c.month < month);
}

export type CategoryMonthCache = Map<string, CategoryMonthResult>;

/**
 * Create a cache that can be shared across multiple computeMonth calls for the
 * SAME BudgetState. Pot carry-ins recurse through every prior month, so
 * without a shared cache a range computation is O(months²); with one it's
 * O(months). Never reuse a cache after the state changes.
 */
export function createMonthCache(): CategoryMonthCache {
  return new Map();
}

function cacheKey(categoryId: string, month: Month): string {
  return `${categoryId}|${month}`;
}

export function computeCategoryMonth(
  state: BudgetState,
  categoryId: string,
  month: Month,
  cache: CategoryMonthCache = new Map(),
): CategoryMonthResult {
  const key = cacheKey(categoryId, month);
  const hit = cache.get(key);
  if (hit) return hit;

  const category = state.categories.find((c) => c.id === categoryId);
  if (!category) throw new Error(`Unknown category "${categoryId}"`);

  const seg = activeSegment(category, month);
  const type = seg.type;
  const budgeted = sumBudgeted(state, categoryId, month);
  const spent = sumSpent(state, categoryId, month);

  let carryIn = 0;
  if (month > seg.fromMonth) {
    const prev = prevMonth(month);
    if (type === "Pot") {
      carryIn = computeCategoryMonth(state, categoryId, prev, cache).available;
    } else if (hasDeficitCarry(state, categoryId, month)) {
      // A Limit category only carries a deficit: once an overspend is accepted
      // it keeps rolling until a later month (or a credit) brings it back to zero.
      const prevResult = computeCategoryMonth(state, categoryId, prev, cache);
      const carries = isCarried(state, categoryId, prev) || prevResult.carryIn < 0;
      carryIn = carries ? Math.min(0, prevResult.available) : 0;
    }
  }

  const available = roundMoney(carryIn + budgeted - spent);

  const result: CategoryMonthResult = {
    categoryId,
    type,
    budgeted,
    spent,
    carryIn: roundMoney(carryIn),
    available,
  };
  cache.set(key, result);
  return result;
}

function categoryExistsAt(category: Category, month: Month): boolean {
  const first = category.typeSegments[0];
  if (!first) return false;
  return first.fromMonth <= month;
}

function incomeFor(state: BudgetState, month: Month): { income: number; incomeSet: boolean } {
  const entry = state.income.find((i) => i.month === month);
  if (!entry) return { income: 0, incomeSet: false };
  return { income: roundMoney(entry.netAmount), incomeSet: true };
}

/** The amount-to-budget entry in force for `month`: the latest one starting on or before it. */
export function amountToBudgetEntry(
  entries: AmountToBudget[] | undefined,
  month: Month,
): AmountToBudget | null {
  let best: AmountToBudget | null = null;
  for (const e of entries ?? []) {
    if (e.fromMonth <= month && (!best || e.fromMonth > best.fromMonth)) best = e;
  }
  return best;
}

/** The set amount to budget for `month`, or null when the month budgets all its income. */
export function amountToBudgetAt(entries: AmountToBudget[] | undefined, month: Month): number | null {
  const amount = amountToBudgetEntry(entries, month)?.amount;
  return amount === null || amount === undefined ? null : roundMoney(amount);
}

function releasedFromConversionsFor(
  state: BudgetState,
  month: Month,
  cache: CategoryMonthCache,
): number {
  let released = 0;
  for (const category of state.categories) {
    if (category.archived) continue;
    const segs = category.typeSegments;
    for (let i = 1; i < segs.length; i++) {
      const cur = segs[i]!;
      const prevSeg = segs[i - 1]!;
      if (cur.fromMonth === month && prevSeg.type === "Pot" && cur.type === "Limit") {
        const prev = prevMonth(month);
        const prevResult = computeCategoryMonth(state, category.id, prev, cache);
        released += prevResult.available;
      }
    }
  }
  return roundMoney(released);
}

export function computeMonth(
  state: BudgetState,
  month: Month,
  cache: CategoryMonthCache = new Map(),
): MonthSummary {
  const { income, incomeSet } = incomeFor(state, month);
  const setAmount = amountToBudgetAt(state.amountToBudget, month);
  const toBudget = setAmount ?? income;

  const categories: CategoryMonthResult[] = [];
  for (const category of state.categories) {
    // Archived categories are out of every month's maths, past months included;
    // unarchiving brings them back.
    if (category.archived || !categoryExistsAt(category, month)) continue;
    categories.push(computeCategoryMonth(state, category.id, month, cache));
  }

  let totalBudgeted = 0;
  let totalSpent = 0;
  for (const c of categories) {
    totalBudgeted += c.budgeted;
    totalSpent += c.spent;
  }
  totalBudgeted = roundMoney(totalBudgeted);
  totalSpent = roundMoney(totalSpent);

  const unallocated = roundMoney(toBudget - totalBudgeted);
  const releasedFromConversions = releasedFromConversionsFor(state, month, cache);

  return {
    month,
    income,
    incomeSet,
    toBudget,
    toBudgetSet: setAmount !== null,
    totalBudgeted,
    totalSpent,
    unallocated,
    categories,
    releasedFromConversions,
  };
}

export function computeSavings(state: BudgetState, month: Month): SavingsSummary {
  let monthTotal = 0;
  for (const e of state.savingsEntries) {
    if (e.month === month) monthTotal += e.amount;
  }
  monthTotal = roundMoney(monthTotal);

  const cumulativeByAccount: Record<string, number> = {};
  for (const acc of state.savingsAccounts) {
    let total = acc.startingBalance;
    for (const e of state.savingsEntries) {
      if (e.accountId === acc.id && e.month <= month) total += e.amount;
    }
    cumulativeByAccount[acc.id] = roundMoney(total);
  }

  let cumulativeTotal = 0;
  for (const v of Object.values(cumulativeByAccount)) cumulativeTotal += v;
  cumulativeTotal = roundMoney(cumulativeTotal);

  return { monthTotal, cumulativeByAccount, cumulativeTotal };
}

export function computeRange(
  state: BudgetState,
  fromMonth: Month,
  toMonth: Month,
): RangeMonthSummary[] {
  if (fromMonth > toMonth) return [];
  const results: RangeMonthSummary[] = [];
  const cache = createMonthCache();
  let m = fromMonth;
  while (m <= toMonth) {
    const summary = computeMonth(state, m, cache);
    const savings = computeSavings(state, m);
    results.push({ ...summary, savings });
    if (m === toMonth) break;
    m = nextMonth(m);
  }
  return results;
}
