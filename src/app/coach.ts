import { computeMonth, createMonthCache } from "../engine.js";
import type { BudgetState, Month } from "../types.js";
import type { CategoryRow } from "./derived.js";
import { completeMonths, median } from "./plan.js";
import type { Movement } from "./state.js";
import { roundMoney } from "./utils/money.js";

export type CoachVerdict = "raise" | "lower" | "ok" | "unknown";

export interface CoachRow {
  categoryId: string;
  name: string;
  group: CategoryRow["group"];
  type: CategoryRow["type"];
  /** Planned budget for the target month (one-off adjustments excluded). */
  current: number;
  /** What a normal month costs: median for Limits, mean for Pots (which smooth lumpy spending). */
  typical: number;
  /** Largest month in the window. */
  highest: number;
  /** Months, out of `months`, that fit within the current budget. */
  held: number;
  months: number;
  suggested: number;
  delta: number;
  verdict: CoachVerdict;
}

export interface CoachPlan {
  /** Complete months the advice is based on. */
  basedOn: Month[];
  rows: CoachRow[];
}

const ceil5 = (n: number) => Math.ceil(n / 5 - 1e-9) * 5;

/**
 * Per-category budget advice from what you actually spent in recent complete
 * months. The month in progress is ignored, and so are months before a
 * category started being used. A budget is only lowered when you've never
 * needed more than the current figure in the window, so freed money is safe.
 */
export function coachPlan(args: {
  budget: BudgetState;
  rows: CategoryRow[];
  movements: Movement[];
  today: string;
  window?: number;
}): CoachPlan {
  const months = completeMonths(args.budget, args.movements, args.today).slice(-(args.window ?? 6));
  const cache = createMonthCache();
  const spendBy = new Map<string, number[]>();
  for (const m of months) {
    const summary = computeMonth(args.budget, m, cache);
    for (const r of summary.categories) {
      const list = spendBy.get(r.categoryId) ?? [];
      // A category counts from the first month it had a budget or any spending.
      if (list.length > 0 || r.budgeted > 0 || r.spent > 0) list.push(r.spent);
      spendBy.set(r.categoryId, list);
    }
  }

  const rows: CoachRow[] = [];
  for (const row of args.rows) {
    const current = roundMoney(row.budgeted - row.adjustment);
    const spent = spendBy.get(row.categoryId) ?? [];
    const n = spent.length;
    const mean = n ? spent.reduce((s, v) => s + v, 0) / n : 0;
    const typical = row.type === "Pot" ? mean : median(spent);
    const highest = n ? Math.max(...spent) : 0;
    const suggested = ceil5(typical);
    const held = spent.filter((v) => v <= current + 0.005).length;
    let verdict: CoachVerdict = "ok";
    if (n < 3) verdict = "unknown";
    else if (suggested > current + Math.max(10, current * 0.1)) verdict = "raise";
    // A short window can't see a yearly bill or a seasonal spike, so never trim a Pot on less than a year of history.
    else if ((row.type !== "Pot" || n >= 12) && suggested < current - Math.max(15, current * 0.2) && highest <= current) verdict = "lower";
    const change = verdict === "raise" || verdict === "lower";
    rows.push({
      categoryId: row.categoryId,
      name: row.name,
      group: row.group,
      type: row.type,
      current,
      typical: roundMoney(typical),
      highest: roundMoney(highest),
      held,
      months: n,
      suggested: change ? suggested : current,
      delta: change ? roundMoney(suggested - current) : 0,
      verdict,
    });
  }
  const order: Record<CoachVerdict, number> = { raise: 0, lower: 1, ok: 2, unknown: 3 };
  rows.sort((a, b) => order[a.verdict] - order[b.verdict] || Math.abs(b.delta) - Math.abs(a.delta));
  return { basedOn: months, rows };
}

export interface CoachFit {
  /** What the budgets are measured against: the amount to budget, otherwise income. */
  toBudget: number;
  spending: number;
  /** Money moved into savings accounts this month that counts as assigned (0 once an amount to budget is set). */
  savings: number;
  /** toBudget − spending − savings: what's left to assign (negative = the plan doesn't fit). */
  unassigned: number;
}

/** Whether the money to budget covers spending plus what's been moved to savings under a set of per-category budgets. */
export function coachFit(
  toBudget: number,
  rows: CategoryRow[],
  overrides: Map<string, number>,
  movedToSavings = 0,
): CoachFit {
  let spending = 0;
  for (const r of rows) {
    spending += overrides.get(r.categoryId) ?? roundMoney(r.budgeted - r.adjustment);
  }
  return {
    toBudget: roundMoney(toBudget),
    spending: roundMoney(spending),
    savings: roundMoney(movedToSavings),
    unassigned: roundMoney(toBudget - spending - movedToSavings),
  };
}
