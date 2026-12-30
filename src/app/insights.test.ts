import { describe, expect, it } from "vitest";
import { computeMonth, createMonthCache } from "../engine.js";
import type { BudgetState } from "../types.js";
import { buildFlow, rangeSummary, releasesFor, unresolvedReleases } from "./insights.js";
import type { ReleaseAck } from "./state.js";

function makeBudget(): BudgetState {
  return {
    categories: [
      {
        id: "rent",
        name: "Rent",
        group: "Needs",
        archived: false,
        typeSegments: [{ fromMonth: "2026-01", type: "Limit" }],
      },
      {
        id: "fun",
        name: "Fun",
        group: "Wants",
        archived: false,
        typeSegments: [{ fromMonth: "2026-01", type: "Limit" }],
      },
      {
        id: "eatout",
        name: "Eating out",
        group: "Wants",
        archived: false,
        typeSegments: [
          { fromMonth: "2026-01", type: "Pot" },
          { fromMonth: "2026-03", type: "Limit" },
        ],
      },
    ],
    budgets: [
      { categoryId: "rent", month: "2026-01", amount: 800 },
      { categoryId: "rent", month: "2026-02", amount: 800 },
      { categoryId: "rent", month: "2026-03", amount: 800 },
      { categoryId: "fun", month: "2026-01", amount: 100 },
      { categoryId: "fun", month: "2026-02", amount: 100 },
      { categoryId: "fun", month: "2026-03", amount: 100 },
      { categoryId: "eatout", month: "2026-01", amount: 100 },
      { categoryId: "eatout", month: "2026-02", amount: 100 },
      { categoryId: "eatout", month: "2026-03", amount: 50 },
    ],
    transactions: [
      { id: "r1", categoryId: "rent", date: "2026-01-01", amount: 800 },
      { id: "r2", categoryId: "rent", date: "2026-02-01", amount: 800 },
      { id: "r3", categoryId: "rent", date: "2026-03-01", amount: 800 },
      { id: "f1", categoryId: "fun", date: "2026-01-12", amount: 40 },
      { id: "e1", categoryId: "eatout", date: "2026-01-10", amount: 30 },
      { id: "e2", categoryId: "eatout", date: "2026-02-10", amount: 50 },
    ],
    savingsAccounts: [],
    savingsEntries: [],
    income: [
      { month: "2026-01", netAmount: 2000 },
      { month: "2026-02", netAmount: 2000 },
      { month: "2026-03", netAmount: 2000 },
    ],
  };
}

describe("insights helpers", () => {
  it("buildFlow: Needs/Wants by spent, Saved from money moved to savings, unassigned closes", () => {
    const b = makeBudget();
    const m = computeMonth(b, "2026-01");
    const flow = buildFlow(b, m, 600);

    const groupTotal = (g: string) => flow.nodes.find((n) => n.id === `group:${g}`)?.amount ?? 0;
    expect(groupTotal("Needs")).toBe(800); // rent spent
    expect(groupTotal("Wants")).toBe(70); // fun 40 + eatout 30
    expect(flow.nodes.find((n) => n.id === "saved")?.amount).toBe(600);

    const unassigned = flow.nodes.find((n) => n.id === "unassigned")?.amount ?? 0;
    expect(unassigned).toBe(2000 - (800 + 70 + 600));

    const col2 = flow.nodes.filter((n) => n.column === 2).map((n) => n.label);
    expect(col2).toEqual(expect.arrayContaining(["Rent", "Fun", "Eating out"]));
  });

  it("releasesFor surfaces the Pot→Limit released amount with category info", () => {
    const b = makeBudget();
    // Eating out: M1 budget 100, spent 30 → available 70 going into M2
    //             M2 budget 100, spent 50 → available 70 + 100 - 50 = 120 at end of M2
    // At M3 the Pot converts to Limit → released = 120
    const r = releasesFor(b, "2026-03", []);
    expect(r).toHaveLength(1);
    expect(r[0]!.categoryId).toBe("eatout");
    expect(r[0]!.categoryName).toBe("Eating out");
    expect(r[0]!.amount).toBe(120);
    expect(r[0]!.acknowledged).toBe(false);
  });

  it("acknowledged releases are filtered out of unresolvedReleases", () => {
    const b = makeBudget();
    const acks: ReleaseAck[] = [{ categoryId: "eatout", month: "2026-03" }];
    const all = releasesFor(b, "2026-03", acks);
    expect(all[0]!.acknowledged).toBe(true);
    expect(unresolvedReleases(b, "2026-03", acks)).toHaveLength(0);
  });

  it("rangeSummary aggregates correctly across months", () => {
    const b = makeBudget();
    const saved = new Map([
      ["2025-12", 999],
      ["2026-01", 100],
      ["2026-03", -50],
    ]);
    const r = rangeSummary(b, "2026-01", "2026-03", saved);
    expect(r.monthCount).toBe(3);
    expect(r.totalIncome).toBe(6000);
    expect(r.totalBudgeted).toBe(2400 + 300 + 250);
    expect(r.totalSpent).toBe(2400 + 40 + 80);
    expect(r.totalSaved).toBe(50); // only months in range
  });

  it("releasesFor skips conversions whose pot ended at exactly zero", () => {
    const b = makeBudget();
    // Drain the eatout pot to exactly 0 by end of Feb: 70 + 100 - 170 = 0.
    b.transactions.push({ id: "e3", categoryId: "eatout", date: "2026-02-20", amount: 120 });
    const r = releasesFor(b, "2026-03", []);
    expect(r).toHaveLength(0);
  });

  it("computeMonth with a shared cache matches fresh computation exactly", () => {
    const b = makeBudget();
    const cache = createMonthCache();
    for (const m of ["2026-01", "2026-02", "2026-03"]) {
      expect(computeMonth(b, m, cache)).toEqual(computeMonth(b, m));
    }
  });
});
