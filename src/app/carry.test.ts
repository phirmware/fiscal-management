import { describe, expect, it } from "vitest";
import { computeCategoryMonth, computeMonth } from "../engine.js";
import type { BudgetState, Category, OverspendCarry } from "../types.js";
import { categoryRows, countedTransactions, monthBreakdown } from "./derived.js";
import { makeEffectiveBudget } from "./effectiveBudget.js";

const M1 = "2026-01";
const M2 = "2026-02";
const M3 = "2026-03";
const M4 = "2026-04";

function cat(id: string, type: "Pot" | "Limit", group: Category["group"] = "Wants", archived = false): Category {
  return { id, name: id, group, typeSegments: [{ fromMonth: M1, type }], archived };
}

function state(parts: Partial<BudgetState>): BudgetState {
  return {
    categories: [],
    budgets: [],
    transactions: [],
    savingsAccounts: [],
    savingsEntries: [],
    income: [],
    ...parts,
  };
}

const acks = (...months: string[]): OverspendCarry[] => months.map((month) => ({ categoryId: "g", month }));

describe("accepted overspend on a Limit category", () => {
  const base = (carries?: OverspendCarry[]) =>
    state({
      categories: [cat("g", "Limit", "Needs")],
      budgets: [M1, M2, M3, M4].map((month) => ({ categoryId: "g", month, amount: 100 })),
      transactions: [
        { id: "a", categoryId: "g", date: "2026-01-10", amount: 130 }, // −30 in Jan
        { id: "b", categoryId: "g", date: "2026-02-10", amount: 60 },
      ],
      ...(carries ? { overspendCarries: carries } : {}),
    });

  it("is forgotten the next month when it was never accepted (unchanged behaviour)", () => {
    const r = computeCategoryMonth(base(), "g", M2);
    expect(r.carryIn).toBe(0);
    expect(r.available).toBe(40);
  });

  it("carries into the next month once accepted and reduces what's available", () => {
    const r = computeCategoryMonth(base(acks(M1)), "g", M2);
    expect(r.carryIn).toBe(-30);
    expect(r.available).toBe(10); // 100 − 60 − 30
  });

  it("is paid off by the next month's spare budget, then stops carrying", () => {
    const s = base(acks(M1));
    expect(computeCategoryMonth(s, "g", M3).carryIn).toBe(0);
    expect(computeCategoryMonth(s, "g", M3).available).toBe(100);
  });

  it("keeps rolling while it stays negative, without needing to be accepted again", () => {
    const s = base(acks(M1));
    s.transactions.push({ id: "c", categoryId: "g", date: "2026-02-20", amount: 60 }); // Feb: 100 − 120 − 30 = −50
    expect(computeCategoryMonth(s, "g", M2).available).toBe(-50);
    const mar = computeCategoryMonth(s, "g", M3);
    expect(mar.carryIn).toBe(-50);
    expect(mar.available).toBe(50);
  });

  it("is cleared by a positive entry (a credit) in the category", () => {
    const s = base(acks(M1));
    s.transactions.push({ id: "refund", categoryId: "g", date: "2026-01-25", amount: -30 });
    const jan = computeCategoryMonth(s, "g", M1);
    expect(jan.available).toBe(0);
    expect(computeCategoryMonth(s, "g", M2).carryIn).toBe(0);
  });

  it("never carries a surplus (that's what a Pot is for)", () => {
    const r = computeCategoryMonth(base(acks(M2)), "g", M3);
    expect(r.carryIn).toBe(0);
  });
});

describe("left to spend", () => {
  it("equals the sum of every category's 'available' and drops by an unpaid Pot deficit", () => {
    const s = state({
      categories: [cat("pot", "Pot"), cat("lim", "Limit", "Needs")],
      budgets: [
        { categoryId: "pot", month: M1, amount: 50 },
        { categoryId: "pot", month: M2, amount: 50 },
        { categoryId: "lim", month: M2, amount: 200 },
      ],
      transactions: [
        { id: "1", categoryId: "pot", date: "2026-01-05", amount: 80 }, // Pot ends Jan at −30
        { id: "2", categoryId: "lim", date: "2026-02-05", amount: 120 },
        { id: "3", categoryId: "pot", date: "2026-02-06", amount: 10 },
      ],
      income: [{ month: M2, netAmount: 1000 }],
    });
    const summary = computeMonth(s, M2);
    const b = monthBreakdown(summary);
    expect(b.spendingCarry).toBe(-30);
    expect(b.leftToSpend).toBe(250 + -30 - 130); // 90

    const rows = categoryRows(s, { baseline: s.budgets, reallocations: [] }, summary, [], M2);
    const sumAvailable = rows.reduce((t, r) => t + r.available, 0);
    expect(b.leftToSpend).toBe(sumAvailable);
  });

  it("left this month ignores Pot surpluses carried in but keeps earlier overspend", () => {
    const s = state({
      categories: [cat("pot", "Pot"), cat("debt", "Pot", "Needs")],
      budgets: [
        { categoryId: "pot", month: M1, amount: 100 },
        { categoryId: "pot", month: M2, amount: 50 },
        { categoryId: "debt", month: M1, amount: 20 },
        { categoryId: "debt", month: M2, amount: 100 },
      ],
      transactions: [
        { id: "1", categoryId: "pot", date: "2026-01-05", amount: 40 }, // +60 carried
        { id: "2", categoryId: "debt", date: "2026-01-06", amount: 45 }, // −25 carried
        { id: "3", categoryId: "debt", date: "2026-02-06", amount: 30 },
      ],
      income: [{ month: M2, netAmount: 1000 }],
    });
    const b = monthBreakdown(computeMonth(s, M2));
    expect(b.spendingCarry).toBe(35);
    expect(b.spendingDebtCarry).toBe(-25);
    expect(b.leftToSpend).toBe(150 + 35 - 30); // 155
    expect(b.leftThisMonth).toBe(150 - 25 - 30); // 95
  });
});

describe("archived categories", () => {
  const live = cat("live", "Limit", "Needs");
  const old = cat("old", "Pot", "Wants", true);
  const withActivity = (categories: Category[]) =>
    state({
      categories,
      budgets: [
        { categoryId: "live", month: M1, amount: 500 },
        { categoryId: "live", month: M2, amount: 500 },
        { categoryId: "old", month: M1, amount: 40 },
      ],
      transactions: [
        { id: "l1", categoryId: "live", date: "2026-01-08", amount: 120 },
        { id: "o1", categoryId: "old", date: "2026-01-12", amount: 25 },
        { id: "o2", categoryId: "old", date: "2026-02-03", amount: 5 },
      ],
      income: [
        { month: M1, netAmount: 1000 },
        { month: M2, netAmount: 1000 },
      ],
    });

  it("are left out of every month, even ones where money was budgeted, spent or carried", () => {
    const s = withActivity([live, old]);
    for (const month of [M1, M2]) {
      const ms = computeMonth(s, month);
      expect(ms.categories.map((c) => c.categoryId)).toEqual(["live"]);
      expect(ms.totalBudgeted).toBe(500);
      expect(ms.unallocated).toBe(500);
    }
    const jan = monthBreakdown(computeMonth(s, M1));
    expect(jan.spendingSpent).toBe(120);
    expect(jan.leftToSpend).toBe(380);
    // Without "old" there's no Pot balance to carry into February.
    const feb = monthBreakdown(computeMonth(s, M2));
    expect(feb.spendingCarry).toBe(0);
    expect(feb.leftToSpend).toBe(500);
    expect(countedTransactions(s).map((t) => t.id)).toEqual(["l1"]);
  });

  it("count again once unarchived", () => {
    const s = withActivity([live, { ...old, archived: false }]);
    const jan = computeMonth(s, M1);
    expect(jan.totalBudgeted).toBe(540);
    expect(jan.totalSpent).toBe(145);
    expect(monthBreakdown(computeMonth(s, M2)).spendingCarry).toBe(15);
    expect(countedTransactions(s)).toBe(s.transactions);
  });

  it("a move into one still takes the money out of the active category", () => {
    const s = state({
      categories: [cat("gifts", "Pot"), old],
      budgets: [{ categoryId: "gifts", month: M1, amount: 100 }],
      income: [{ month: M1, netAmount: 1000 }],
    });
    const eff = makeEffectiveBudget(s, [], [], [
      { id: "mv", date: "2026-01-10", amount: 30, fromCategoryId: "gifts", toCategoryId: "old", loggedAt: 0 },
    ]);
    const jan = computeMonth(eff, M1);
    expect(jan.categories.map((c) => c.categoryId)).toEqual(["gifts"]);
    const b = monthBreakdown(jan);
    expect(b.leftToSpend).toBe(70);
    expect(b.notYetAssigned).toBe(930);
  });

  it("keep the income identity: budgeted + moved to savings + not yet assigned = income", () => {
    const b = monthBreakdown(computeMonth(withActivity([live, old]), M1), 300);
    expect(b.spendingBudget + b.movedToSavings + b.notYetAssigned).toBe(b.income);
  });
});
