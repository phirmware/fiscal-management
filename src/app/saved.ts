import type { IsoDate, Month } from "../types.js";
import type { AccountKind, IncomeMovement, WealthAccount, WealthState } from "./state.js";
import { roundMoney } from "./utils/money.js";
import { monthsBetween, parseIsoDateLocal } from "./utils/month.js";

// Saving happens in the Wealth accounts, not in budget categories: money moved
// out of everyday accounts into accounts tagged as savings is "saved", and it
// no longer counts as unassigned in the budget.

const SAVINGS_KINDS_BY_DEFAULT = new Set<AccountKind>(["savings", "investment", "pension", "crypto"]);
const ASSET_KINDS = new Set<AccountKind>([
  "current",
  "savings",
  "investment",
  "pension",
  "property",
  "crypto",
  "otherAsset",
]);
const GROWTH_KINDS = new Set<AccountKind>(["investment", "pension", "crypto"]);

/** Whether the "Counts as savings" toggle is on by default for this kind. */
export function savingsByDefault(kind: AccountKind): boolean {
  return SAVINGS_KINDS_BY_DEFAULT.has(kind);
}

/** Whether the account can be tagged as savings at all (assets only). */
export function canCountAsSavings(kind: AccountKind): boolean {
  return ASSET_KINDS.has(kind);
}

/**
 * An account the user keeps savings in. Savings, investments, pensions and
 * crypto are by default, as is anything flagged as an emergency fund; any
 * asset account can be switched on or off explicitly.
 */
export function isSavingsAccount(a: Pick<WealthAccount, "kind" | "countsAsSavings" | "emergencyFund">): boolean {
  if (!canCountAsSavings(a.kind)) return false;
  return a.countsAsSavings ?? (a.emergencyFund === true || savingsByDefault(a.kind));
}

/** A salary logged this long ago no longer anchors which budget month a transfer belongs to. */
const PAY_CYCLE_DAYS = 40;

type Salary = Pick<IncomeMovement, "date" | "budgetMonth">;

function salariesOf(wealth: Pick<WealthState, "movements">): Salary[] {
  const out: Salary[] = [];
  for (const m of wealth.movements) {
    if (m.type === "income" && m.source === "salary" && m.budgetMonth) out.push(m);
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function daysBetween(a: IsoDate, b: IsoDate): number {
  const da = parseIsoDateLocal(a);
  const db = parseIsoDateLocal(b);
  if (!da || !db) return Infinity;
  return Math.round((db.getTime() - da.getTime()) / 86_400_000);
}

/**
 * The budget month money moved on `date` belongs to: that of the latest salary
 * on or before it, so a transfer on payday lands in the same month as the pay
 * that funded it (including "salary counts toward next month"). Without a
 * recent salary it's the calendar month.
 */
export function budgetMonthOf(date: IsoDate, salaries: Salary[]): Month {
  let latest: Salary | null = null;
  for (const s of salaries) {
    if (s.date > date) break;
    latest = s;
  }
  if (latest?.budgetMonth && daysBetween(latest.date, date) <= PAY_CYCLE_DAYS) return latest.budgetMonth;
  return date.slice(0, 7);
}

export interface SavedMonth {
  month: Month;
  /** Money moved into savings accounts from everyday accounts, plus budget income paid straight into them. */
  movedIn: number;
  /** Money taken back out of savings accounts into everyday accounts or debts. */
  withdrawn: number;
  /** movedIn − withdrawn. */
  net: number;
  /** Net money moved into investments, pensions and crypto specifically. */
  invested: number;
}

type SavingsInputs = Pick<WealthState, "accounts" | "movements">;

function savedTotals(wealth: SavingsInputs): Map<Month, Omit<SavedMonth, "month" | "net">> {
  const byId = new Map(wealth.accounts.map((a) => [a.id, a] as const));
  const salaries = salariesOf(wealth);
  const totals = new Map<Month, Omit<SavedMonth, "month" | "net">>();
  const at = (month: Month) => {
    let t = totals.get(month);
    if (!t) {
      t = { movedIn: 0, withdrawn: 0, invested: 0 };
      totals.set(month, t);
    }
    return t;
  };

  for (const m of wealth.movements) {
    if (!(m.amount > 0)) continue;
    if (m.type === "income") {
      const to = byId.get(m.accountId);
      if (!m.budgetMonth || !to || !isSavingsAccount(to)) continue;
      const t = at(m.budgetMonth);
      t.movedIn += m.amount;
      if (GROWTH_KINDS.has(to.kind)) t.invested += m.amount;
      continue;
    }
    if (m.type !== "transfer") continue;
    const from = byId.get(m.fromAccountId);
    const to = byId.get(m.toAccountId);
    if (!from || !to) continue;
    const fromSaving = isSavingsAccount(from);
    const toSaving = isSavingsAccount(to);
    const month = budgetMonthOf(m.date, salaries);
    if (!fromSaving && toSaving) at(month).movedIn += m.amount;
    else if (fromSaving && !toSaving) at(month).withdrawn += m.amount;
    const fromGrowth = GROWTH_KINDS.has(from.kind) && fromSaving;
    const toGrowth = GROWTH_KINDS.has(to.kind) && toSaving;
    if (!fromGrowth && toGrowth) at(month).invested += m.amount;
    else if (fromGrowth && !toGrowth) at(month).invested -= m.amount;
  }
  return totals;
}

/** Per budget month, oldest first. */
export function savedSeries(wealth: SavingsInputs, fromMonth: Month, toMonth: Month): SavedMonth[] {
  const totals = savedTotals(wealth);
  return monthsBetween(fromMonth, toMonth).map((month) => {
    const t = totals.get(month);
    const movedIn = roundMoney(t?.movedIn ?? 0);
    const withdrawn = roundMoney(t?.withdrawn ?? 0);
    return { month, movedIn, withdrawn, net: roundMoney(movedIn - withdrawn), invested: roundMoney(t?.invested ?? 0) };
  });
}

export function savedInMonth(wealth: SavingsInputs, month: Month): SavedMonth {
  return savedSeries(wealth, month, month)[0]!;
}

/**
 * Money moved into savings for each budget month — what takes the place of
 * a budget for the part of income that's saved rather than spent.
 */
export function movedToSavingsByMonth(wealth: SavingsInputs): Map<Month, number> {
  const out = new Map<Month, number>();
  for (const [m, t] of savedTotals(wealth)) out.set(m, roundMoney(t.movedIn));
  return out;
}

/** Net moved into (or out of) each savings account for one budget month. */
export function savedByAccount(wealth: SavingsInputs, month: Month): Map<string, number> {
  const byId = new Map(wealth.accounts.map((a) => [a.id, a] as const));
  const salaries = salariesOf(wealth);
  const out = new Map<string, number>();
  const add = (id: string, v: number) => out.set(id, roundMoney((out.get(id) ?? 0) + v));
  for (const m of wealth.movements) {
    if (!(m.amount > 0)) continue;
    if (m.type === "income") {
      const to = byId.get(m.accountId);
      if (m.budgetMonth === month && to && isSavingsAccount(to)) add(to.id, m.amount);
      continue;
    }
    if (m.type !== "transfer" || budgetMonthOf(m.date, salaries) !== month) continue;
    const from = byId.get(m.fromAccountId);
    const to = byId.get(m.toAccountId);
    if (!from || !to) continue;
    const fromSaving = isSavingsAccount(from);
    const toSaving = isSavingsAccount(to);
    if (!fromSaving && toSaving) add(to.id, m.amount);
    else if (fromSaving && !toSaving) add(from.id, -m.amount);
  }
  return out;
}

export interface SavingsTrendPoint {
  month: Month;
  monthTotal: number;
  cumulativeTotal: number;
}

/** Net saved per month plus a running total from the first month anything moved. */
export function savingsTrend(wealth: SavingsInputs, fromMonth: Month, toMonth: Month): SavingsTrendPoint[] {
  const months = [...savedTotals(wealth).keys()].sort();
  const earliest = months[0];
  const walkFrom = earliest && earliest < fromMonth ? earliest : fromMonth;
  const points: SavingsTrendPoint[] = [];
  let running = 0;
  for (const s of savedSeries(wealth, walkFrom, toMonth)) {
    running = roundMoney(running + s.net);
    if (s.month >= fromMonth) points.push({ month: s.month, monthTotal: s.net, cumulativeTotal: running });
  }
  return points;
}

/**
 * First month the app could see account activity: the earliest account
 * creation, balance snapshot or movement. Before it, "nothing moved" means
 * "not tracked", not "missed".
 */
export function wealthTrackedFrom(wealth: WealthState): Month | null {
  return (
    [...wealth.accounts.map((a) => a.createdAt), ...wealth.snapshots.map((x) => x.date), ...wealth.movements.map((m) => m.date)]
      .filter(Boolean)
      .map((d) => d.slice(0, 7))
      .sort()[0] ?? null
  );
}

/** Months until `target` at `perMonth`, or null if it never gets there. */
export function monthsToTarget(current: number, target: number, perMonth: number): number | null {
  if (current >= target) return 0;
  if (!(perMonth > 0)) return null;
  return Math.ceil((target - current) / perMonth);
}
