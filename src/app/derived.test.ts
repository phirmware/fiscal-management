import { describe, expect, it } from "vitest";
import { computeMonth } from "../engine.js";
import type { BudgetState } from "../types.js";
import {
  categoryRows,
  categoryStatus,
  findPrefillBudget,
  fiftyThirtyTwentyBenchmark,
  groupTotals,
  monthBreakdown,
  notYetAssigned,
  overspends,
  reallocationDonors,
  savedAhead,
  unresolvedOverspends,
} from "./derived.js";
import type { BudgetSource } from "./effectiveBudget.js";

describe("savedAhead", () => {
  const b = { toBudgetSet: false, income: 3000, spendingBudget: 2000 };
  it("is the shortfall when only savings moves push not yet assigned below zero", () => {
    expect(savedAhead({ ...b, notYetAssigned: -400 })).toBe(400);
  });
  it("is 0 when the budget alone is more than income", () => {
    expect(savedAhead({ ...b, spendingBudget: 3200, notYetAssigned: -500 })).toBe(0);
  });
  it("is 0 when not yet assigned isn't negative or an amount to budget is set", () => {
    expect(savedAhead({ ...b, notYetAssigned: 100 })).toBe(0);
    expect(savedAhead({ ...b, toBudgetSet: true, notYetAssigned: -400 })).toBe(0);
  });
});

function srcOf(s: BudgetState): BudgetSource {
  return { baseline: s.budgets, reallocations: [] };
}

const M = "2026-05";
const PREV = "2026-04";
const PRIOR = "2026-03";

function baseState(): BudgetState {
  return {
    categories: [
      {
        id: "rent",
        name: "Rent",
        group: "Needs",
        archived: false,
        typeSegments: [{ fromMonth: M, type: "Limit" }],
      },
      {
        id: "groceries",
        name: "Groceries",
        group: "Needs",
        archived: false,
        typeSegments: [{ fromMonth: M, type: "Limit" }],
      },
      {
        id: "fun",
        name: "Fun money",
        group: "Wants",
        archived: false,
        typeSegments: [{ fromMonth: M, type: "Pot" }],
      },
    ],
    budgets: [
      { categoryId: "rent", month: M, amount: 800 },
      { categoryId: "groceries", month: M, amount: 300 },
      { categoryId: "fun", month: M, amount: 100 },
    ],
    transactions: [
      { id: "t1", categoryId: "rent", date: "2026-05-01", amount: 800 },
      { id: "t2", categoryId: "groceries", date: "2026-05-10", amount: 340 },
      { id: "t3", categoryId: "fun", date: "2026-05-12", amount: 40 },
    ],
    savingsAccounts: [],
    savingsEntries: [],
    income: [{ month: M, netAmount: 2000 }],
  };
}

describe("derived helpers", () => {
  it("notYetAssigned is income − budgeted − money moved to savings", () => {
    const s = baseState();
    const m = computeMonth(s, M);
    expect(m.unallocated).toBe(2000 - 1200);
    expect(notYetAssigned(m)).toBe(800);
    expect(notYetAssigned(m, 500)).toBe(300);
    expect(notYetAssigned(m, 900)).toBe(-100);
  });

  it("monthBreakdown counts every category as spending and savings transfers as assigned", () => {
    const s = baseState();
    expect(monthBreakdown(computeMonth(s, M), 500)).toEqual({
      income: 2000,
      toBudget: 2000,
      toBudgetSet: false,
      keptForSavings: 0,
      spendingBudget: 1200, // 800 + 300 + 100
      spendingSpent: 1180, // rent 800 + groceries 340 + fun 40
      spendingCarry: 0,
      leftToSpend: 20, // 1200 − 1180
      spendingDebtCarry: 0,
      leftThisMonth: 20,
      movedToSavings: 500,
      notYetAssigned: 300, // 2000 − 1200 − 500
    });
  });

  it("budgets against a set amount to budget from its month on and keeps the rest of income for savings", () => {
    const s: BudgetState = {
      ...baseState(),
      income: ["2026-04", M, "2026-06", "2026-07"].map((month) => ({ month, netAmount: 4100 })),
      amountToBudget: [
        { fromMonth: M, amount: 3500 },
        { fromMonth: "2026-07", amount: null },
      ],
    };
    const may = computeMonth(s, M);
    expect(may).toMatchObject({ income: 4100, toBudget: 3500, toBudgetSet: true, unallocated: 3500 - 1200 });
    // Transfers into savings come out of the 600 kept back, so they don't change what's left to assign.
    expect(monthBreakdown(may, 900)).toMatchObject({ keptForSavings: 600, movedToSavings: 900, notYetAssigned: 2300 });
    expect(computeMonth(s, "2026-06")).toMatchObject({ toBudget: 3500, toBudgetSet: true });
    // Before it was set, and after it's switched off, all income is budgeted and transfers count again.
    for (const month of [PREV, "2026-07"]) {
      const ms = computeMonth(s, month);
      expect(ms).toMatchObject({ toBudget: 4100, toBudgetSet: false });
      expect(monthBreakdown(ms, 900)).toMatchObject({ keptForSavings: 0, notYetAssigned: ms.unallocated - 900 });
    }
  });

  it("overspends flags categories with negative display-available", () => {
    const s = baseState();
    const m = computeMonth(s, M);
    const rows = categoryRows(s, srcOf(s), m, [], M);
    const all = overspends(rows);
    expect(all).toHaveLength(1);
    expect(all[0]!.categoryId).toBe("groceries");
    expect(all[0]!.amount).toBe(40);
    expect(all[0]!.acknowledged).toBe(false);

    const ackedRows = categoryRows(s, srcOf(s), m, [{ categoryId: "groceries", month: M }], M);
    expect(overspends(ackedRows)[0]!.acknowledged).toBe(true);
    expect(unresolvedOverspends(ackedRows)).toHaveLength(0);
  });

  it("categoryStatus buckets correctly", () => {
    expect(
      categoryStatus({
        type: "Limit",
        budgeted: 100,
        spent: 0,
        carryIn: 0,
        available: 100,
      }),
    ).toBe("ok");
    expect(
      categoryStatus({
        type: "Limit",
        budgeted: 100,
        spent: 50,
        carryIn: 0,
        available: 50,
      }),
    ).toBe("ok");
    expect(
      categoryStatus({
        type: "Limit",
        budgeted: 100,
        spent: 80,
        carryIn: 0,
        available: 20,
      }),
    ).toBe("close");
    expect(
      categoryStatus({
        type: "Limit",
        budgeted: 100,
        spent: 95,
        carryIn: 0,
        available: 5,
      }),
    ).toBe("close");
    expect(
      categoryStatus({
        type: "Limit",
        budgeted: 100,
        spent: 100,
        carryIn: 0,
        available: 0,
      }),
    ).toBe("full");
    expect(
      categoryStatus({
        type: "Limit",
        budgeted: 100,
        spent: 130,
        carryIn: 0,
        available: -30,
      }),
    ).toBe("over");
    expect(
      categoryStatus({
        type: "Limit",
        budgeted: 0,
        spent: 0,
        carryIn: 0,
        available: 0,
      }),
    ).toBe("empty");
  });

  it("groupTotals sums spending by group and takes savings from what was saved", () => {
    const s = baseState();
    const totals = groupTotals(s, computeMonth(s, M), 250);
    expect(totals.needs).toBe(1140); // rent 800 + groceries 340
    expect(totals.wants).toBe(40); // fun 40
    expect(totals.savings).toBe(250);
    expect(groupTotals(s, computeMonth(s, M), -100).savings).toBe(0);
  });

  it("fiftyThirtyTwentyBenchmark returns split of income", () => {
    expect(fiftyThirtyTwentyBenchmark(2000)).toEqual({ needs: 1000, wants: 600, savings: 400 });
  });

  it("reallocationDonors lists rows with enough display-available", () => {
    const s = baseState();
    const rows = categoryRows(s, srcOf(s), computeMonth(s, M), [], M);
    const donors = reallocationDonors(rows, "groceries", 40);
    expect(donors.map((d) => d.categoryId)).toContain("fun");
    expect(donors.map((d) => d.categoryId)).not.toContain("groceries");

    const tooBig = reallocationDonors(rows, "groceries", 9999);
    expect(tooBig).toHaveLength(0);
  });
});

describe("budget prefill", () => {
  function withPriorBudgets(): BudgetState {
    const s: BudgetState = {
      categories: [
        {
          id: "rent",
          name: "Rent",
          group: "Needs",
          archived: false,
          typeSegments: [{ fromMonth: PRIOR, type: "Limit" }],
        },
        {
          id: "fun",
          name: "Fun",
          group: "Wants",
          archived: false,
          typeSegments: [{ fromMonth: PRIOR, type: "Pot" }],
        },
      ],
      budgets: [
        { categoryId: "rent", month: PRIOR, amount: 700 },
        { categoryId: "rent", month: PREV, amount: 800 },
        { categoryId: "fun", month: PRIOR, amount: 50 },
      ],
      transactions: [],
      savingsAccounts: [],
      savingsEntries: [],
      income: [],
    };
    return s;
  }

  it("findPrefillBudget returns null when a record exists for the month", () => {
    const s = withPriorBudgets();
    expect(findPrefillBudget(srcOf(s), "rent", PREV)).toBeNull();
  });

  it("findPrefillBudget returns the most recent prior amount when no record exists", () => {
    const s = withPriorBudgets();
    expect(findPrefillBudget(srcOf(s), "rent", M)).toEqual({ amount: 800, sourceMonth: PREV });
    expect(findPrefillBudget(srcOf(s), "fun", M)).toEqual({ amount: 50, sourceMonth: PRIOR });
  });

  it("findPrefillBudget returns 0 with no source when there is no prior history", () => {
    const s = withPriorBudgets();
    s.categories.push({
      id: "phone",
      name: "Phone",
      group: "Needs",
      archived: false,
      typeSegments: [{ fromMonth: PRIOR, type: "Limit" }],
    });
    expect(findPrefillBudget(srcOf(s), "phone", M)).toEqual({ amount: 0, sourceMonth: null });
  });

  it("categoryRows shows the prefilled amount and source month", () => {
    const s = withPriorBudgets();
    const m = computeMonth(s, M);
    const rows = categoryRows(s, srcOf(s), m, [], M);
    const rent = rows.find((r) => r.categoryId === "rent")!;
    expect(rent.budgeted).toBe(800);
    expect(rent.prefillSourceMonth).toBe(PREV);
    expect(rent.available).toBe(800);

    const fun = rows.find((r) => r.categoryId === "fun")!;
    expect(fun.budgeted).toBe(50);
    expect(fun.prefillSourceMonth).toBe(PRIOR);
  });

  it("prefilled rows do not flow into engine output (engine still sees raw records)", () => {
    const s = withPriorBudgets();
    const m = computeMonth(s, M);
    expect(m.totalBudgeted).toBe(0);
    expect(m.unallocated).toBe(0);
  });

  it("explicit zero record suppresses prefill", () => {
    const s = withPriorBudgets();
    s.budgets.push({ categoryId: "rent", month: M, amount: 0 });
    expect(findPrefillBudget(srcOf(s), "rent", M)).toBeNull();
    const rows = categoryRows(s, srcOf(s), computeMonth(s, M), [], M);
    const rent = rows.find((r) => r.categoryId === "rent")!;
    expect(rent.budgeted).toBe(0);
    expect(rent.prefillSourceMonth).toBeNull();
  });

  it("editing an earlier month does not rewrite a later month that has its own record", () => {
    const s = withPriorBudgets();
    s.budgets.find((b) => b.categoryId === "rent" && b.month === PRIOR)!.amount = 999;
    expect(findPrefillBudget(srcOf(s), "rent", PREV)).toBeNull();
    const m = computeMonth(s, PREV);
    expect(m.totalBudgeted).toBe(800);
  });
});
