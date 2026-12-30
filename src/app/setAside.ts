import { computeMonth, createMonthCache } from "../engine.js";
import type { BudgetState, Month } from "../types.js";
import { savingsThisMonth } from "./derived.js";
import type { AccountKind, WealthState } from "./state.js";
import { roundMoney } from "./utils/money.js";
import { monthsBetween } from "./utils/month.js";

export interface SetAsideMonth {
  month: Month;
  /** What the Savings categories say was saved (budget intent, or logged deposits if higher). */
  planned: number;
  /** Net money actually moved out of day-to-day accounts into savings, investments and pensions. */
  setAside: number;
  /** Net money moved into investments and pensions specifically. */
  invested: number;
  /** setAside − planned: negative means the plan outran reality. */
  gap: number;
}

const RESERVE_KINDS = new Set<AccountKind>(["savings", "investment", "pension", "crypto"]);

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
const GROWTH_KINDS = new Set<AccountKind>(["investment", "pension", "crypto"]);

/**
 * Plan vs reality for saving. The Savings categories record intent; this
 * counts what actually moved: transfers from a current account into savings
 * or investments (less anything pulled back out), and off-budget spending
 * paid straight from a savings account. Interest and market growth aren't
 * "set aside", so they're left out.
 */
export function setAsideSeries(
  state: BudgetState,
  wealth: WealthState,
  fromMonth: Month,
  toMonth: Month,
): SetAsideMonth[] {
  const kindOf = new Map(wealth.accounts.map((a) => [a.id, a.kind] as const));
  const setAside = new Map<Month, number>();
  const invested = new Map<Month, number>();
  const add = (map: Map<Month, number>, month: Month, v: number) => map.set(month, (map.get(month) ?? 0) + v);

  const transfer = (date: string, amount: number, from: string, to: string) => {
    const fk = kindOf.get(from);
    const tk = kindOf.get(to);
    if (!fk || !tk || !(amount > 0)) return;
    const month = date.slice(0, 7);
    if (fk === "current" && RESERVE_KINDS.has(tk)) add(setAside, month, amount);
    else if (RESERVE_KINDS.has(fk) && tk === "current") add(setAside, month, -amount);
    if (!GROWTH_KINDS.has(fk) && GROWTH_KINDS.has(tk)) add(invested, month, amount);
    else if (GROWTH_KINDS.has(fk) && !GROWTH_KINDS.has(tk)) add(invested, month, -amount);
  };

  for (const m of wealth.movements) {
    if (m.type === "transfer") transfer(m.date, m.amount, m.fromAccountId, m.toAccountId);
    else if (m.type === "expense") {
      const k = kindOf.get(m.accountId);
      if (k && RESERVE_KINDS.has(k) && m.amount > 0) add(setAside, m.date.slice(0, 7), -m.amount);
    }
  }
  for (const mv of wealth.moves) {
    if (mv.fromAccountId && mv.toAccountId) transfer(mv.date, mv.amount, mv.fromAccountId, mv.toAccountId);
  }

  const cache = createMonthCache();
  return monthsBetween(fromMonth, toMonth).map((month) => {
    const planned = savingsThisMonth(state, computeMonth(state, month, cache));
    const actual = roundMoney(setAside.get(month) ?? 0);
    return {
      month,
      planned,
      setAside: actual,
      invested: roundMoney(invested.get(month) ?? 0),
      gap: roundMoney(actual - planned),
    };
  });
}
