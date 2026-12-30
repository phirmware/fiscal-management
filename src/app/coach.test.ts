import { describe, expect, it } from "vitest";
import { computeMonth } from "../engine.js";
import type { BudgetState, Category } from "../types.js";
import { coachFit, coachPlan } from "./coach.js";
import { categoryRows } from "./derived.js";

const M = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];
const TARGET = "2026-07";
const TODAY = "2026-07-02";

const cat = (id: string, group: Category["group"], type: "Pot" | "Limit", fromMonth = M[0]!, archived = false): Category => ({
  id,
  name: id,
  group,
  typeSegments: [{ fromMonth, type }],
  archived,
});

function fixture(): BudgetState {
  const spend: Record<string, number[]> = {
    groc: [300, 320, 310, 330, 290, 340],
    fun: [30, 40, 50, 45, 35, 20],
    gift: [0, 0, 0, 0, 0, 200],
  };
  const budgets = { groc: 250, fun: 100, gift: 40, save: 500 } as Record<string, number>;
  return {
    categories: [
      cat("groc", "Needs", "Limit"),
      cat("fun", "Wants", "Limit"),
      cat("gift", "Wants", "Pot"),
      cat("new", "Wants", "Limit", "2026-05"),
      cat("save", "Savings", "Limit"),
      cat("old", "Wants", "Limit", M[0]!, true),
    ],
    budgets: [...M, TARGET].flatMap((month) =>
      [...Object.entries(budgets), ["new", 60] as [string, number]].map(([categoryId, amount]) => ({ categoryId, month, amount })),
    ),
    transactions: M.flatMap((m, i) => [
      ...Object.entries(spend).map(([categoryId, list]) => ({ id: `${categoryId}${i}`, categoryId, date: `${m}-05`, amount: list[i]! })),
      ...(i >= 4 ? [{ id: `new${i}`, categoryId: "new", date: `${m}-06`, amount: 80 }] : []),
    ]).filter((t) => t.amount > 0),
    savingsAccounts: [],
    savingsEntries: [],
    income: [...M, TARGET].map((month) => ({ month, netAmount: 3000 })),
  };
}

describe("coachPlan", () => {
  const s = fixture();
  const rows = categoryRows(s, { baseline: s.budgets, reallocations: [] }, computeMonth(s, TARGET), [], TARGET);
  const plan = coachPlan({ budget: s, rows, movements: [], today: TODAY });
  const row = (id: string) => plan.rows.find((r) => r.categoryId === id)!;

  it("uses the complete months only", () => {
    expect(plan.basedOn).toEqual(M);
  });

  it("raises a Limit that is regularly overspent to the typical month, rounded up to £5", () => {
    expect(row("groc")).toMatchObject({ verdict: "raise", current: 250, typical: 315, suggested: 315, delta: 65, held: 0, months: 6 });
  });

  it("lowers a budget only when you never needed more than it", () => {
    expect(row("fun")).toMatchObject({ verdict: "lower", suggested: 40, delta: -60, highest: 50 });
  });

  it("averages a Pot instead of reacting to one lumpy month", () => {
    expect(row("gift")).toMatchObject({ typical: 33.33, verdict: "ok", suggested: 40, delta: 0 });
  });

  it("never trims a Pot on a short window: it may be saving for a yearly bill", () => {
    const base = fixture();
    const withCar: BudgetState = {
      ...base,
      categories: [...base.categories, cat("car", "Needs", "Pot")],
      budgets: [...base.budgets, ...[...M, TARGET].map((month) => ({ categoryId: "car", month, amount: 50 }))],
    };
    const carRows = categoryRows(withCar, { baseline: withCar.budgets, reallocations: [] }, computeMonth(withCar, TARGET), [], TARGET);
    const car = coachPlan({ budget: withCar, rows: carRows, movements: [], today: TODAY }).rows.find((r) => r.categoryId === "car")!;
    expect(car).toMatchObject({ typical: 0, verdict: "ok", suggested: 50, delta: 0 });
  });

  it("makes no call on a category with fewer than three months of use, and skips Savings and archived", () => {
    expect(row("new").verdict).toBe("unknown");
    expect(plan.rows.map((r) => r.categoryId)).not.toContain("save");
    expect(plan.rows.map((r) => r.categoryId)).not.toContain("old");
  });
});

describe("coachFit", () => {
  const s = fixture();
  const rows = categoryRows(s, { baseline: s.budgets, reallocations: [] }, computeMonth(s, TARGET), [], TARGET);

  it("shows what is left once spending and savings are taken from income, with overrides applied", () => {
    expect(coachFit(3000, rows, new Map())).toMatchObject({ spending: 450, savings: 500, unassigned: 2050 });
    expect(coachFit(3000, rows, new Map([["groc", 315]])).unassigned).toBe(1985);
  });
});
