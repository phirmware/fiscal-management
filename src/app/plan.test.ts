import { describe, expect, it } from "vitest";
import type { BudgetState, Category } from "../types.js";
import {
  baseline,
  buildPlan,
  completeMonths,
  fiScenarios,
  fiTarget,
  habits,
  milestoneEtas,
  monthsToFi,
  normalMinimumPensionAge,
  reconcile,
  seasonalLoad,
  simulateFi,
} from "./plan.js";
import { setAsideSeries, wealthTrackedFrom } from "./setAside.js";
import { emptyWealthState } from "./state.js";
import type { Movement, WealthState } from "./state.js";

const cats: Category[] = [
  { id: "need", name: "Rent", group: "Needs", typeSegments: [{ fromMonth: "2026-01", type: "Limit" }], archived: false },
  { id: "save", name: "Savings", group: "Savings", typeSegments: [{ fromMonth: "2026-01", type: "Limit" }], archived: false },
];

function budget(months: string[], spend: Record<string, number> = {}, income = 3000, firstDay = "01"): BudgetState {
  return {
    categories: cats,
    budgets: months.flatMap((month) => [
      { categoryId: "need", month, amount: 1500 },
      { categoryId: "save", month, amount: 500 },
    ]),
    transactions: months.map((m, i) => ({
      id: `t${i}`,
      categoryId: "need",
      date: `${m}-${i === 0 ? firstDay : "05"}`,
      amount: spend[m] ?? 1500,
    })),
    savingsAccounts: [],
    savingsEntries: [],
    income: months.map((month) => ({ month, netAmount: income })),
  };
}

const MONTHS = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];

describe("monthsToFi", () => {
  // Mr Money Mustache's table: 5% real return, 4% withdrawal, zero start, saving 50% → ~17y, 10% → ~51y.
  it("reproduces the published savings-rate table within a year", () => {
    const at50 = monthsToFi({ invested: 0, monthlyContribution: 500, annualSpend: 6000, withdrawalRate: 0.04, realReturn: 0.05 })!;
    const at10 = monthsToFi({ invested: 0, monthlyContribution: 100, annualSpend: 10_800, withdrawalRate: 0.04, realReturn: 0.05 })!;
    expect(Math.abs(at50 / 12 - 17)).toBeLessThanOrEqual(1);
    expect(Math.abs(at10 / 12 - 51)).toBeLessThanOrEqual(1);
  });

  it("is zero when the pot already covers the target and null when it can never get there", () => {
    expect(monthsToFi({ invested: 300_000, monthlyContribution: 0, annualSpend: 10_000, withdrawalRate: 0.04, realReturn: 0.05 })).toBe(0);
    expect(monthsToFi({ invested: 0, monthlyContribution: 0, annualSpend: 10_000, withdrawalRate: 0.04, realReturn: 0.05 })).toBeNull();
  });

  it("gets there sooner with a higher return, and the target is spend ÷ rate", () => {
    const rows = fiScenarios({ invested: 10_000, monthlyContribution: 800, annualSpend: 24_000, withdrawalRate: 0.04 });
    const [stress, cautious, historical] = rows.map((r) => r.months!);
    expect(stress).toBeGreaterThan(cautious!);
    expect(cautious).toBeGreaterThan(historical!);
    expect(fiTarget(24_000, 0.04)).toBe(600_000);
  });
});

describe("simulateFi", () => {
  const input = { invested: 20_000, monthlyContribution: 700, annualSpend: 24_000, withdrawalRate: 0.04 };

  it("is repeatable and ordered: lucky ≤ typical ≤ unlucky", () => {
    const a = simulateFi(input);
    expect(simulateFi(input)).toEqual(a);
    expect(a.fastYears!).toBeLessThanOrEqual(a.medianYears!);
    expect(a.medianYears!).toBeLessThanOrEqual(a.slowYears!);
  });

  it("collapses to the deterministic path when there is no volatility", () => {
    const det = monthsToFi({ ...input, realReturn: 0.05 })! / 12;
    const flat = simulateFi(input, { volatility: 0, runs: 50 });
    expect(flat.fastYears).toBeCloseTo(det, 10);
    expect(flat.slowYears).toBeCloseTo(det, 10);
  });

  it("shows a wide spread with historical equity volatility, centred near the deterministic answer", () => {
    const det = monthsToFi({ ...input, realReturn: 0.05 })! / 12;
    const mc = simulateFi(input);
    expect(Math.abs(mc.medianYears! - det)).toBeLessThan(4);
    expect(mc.slowYears! - mc.fastYears!).toBeGreaterThan(10);
  });

  it("gives non-decreasing odds the longer the horizon", () => {
    const p = simulateFi(input).within.map((w) => w.probability);
    expect(p[0]!).toBeLessThanOrEqual(p[1]!);
    expect(p[1]!).toBeLessThanOrEqual(p[2]!);
  });
});

describe("milestoneEtas", () => {
  it("marks reached targets and projects the rest", () => {
    const etas = milestoneEtas({ netWorth: 60_000, invested: 40_000, monthlyContribution: 1000, realReturn: 0.05 });
    expect(etas.find((e) => e.target === 50_000)).toMatchObject({ reached: true, months: 0 });
    const next = etas.find((e) => e.target === 100_000)!;
    // £40k needed at £1k/month plus growth on £40k: roughly 2.5–3 years.
    expect(next.months!).toBeGreaterThan(24);
    expect(next.months!).toBeLessThan(36);
  });
});

describe("complete months and baseline", () => {
  it("excludes the month in progress", () => {
    expect(completeMonths(budget(MONTHS), [], "2026-06-15")).toEqual(MONTHS.slice(0, 5));
  });

  it("drops a first month that began after the 10th", () => {
    expect(completeMonths(budget(MONTHS, {}, 3000, "20"), [], "2026-07-01")).toEqual(MONTHS.slice(1));
    expect(completeMonths(budget(MONTHS, {}, 3000, "03"), [], "2026-07-01")).toEqual(MONTHS);
  });

  it("uses the median so one spike month doesn't define 'normal'", () => {
    const b = baseline(budget(MONTHS, { "2026-03": 4000 }), [], "2026-07-01");
    expect(b.spending).toBe(1500);
    expect(b.confidence).toBe("high");
  });

  it("flags short histories as low confidence", () => {
    expect(baseline(budget(MONTHS.slice(0, 2)), [], "2026-03-15").confidence).toBe("low");
  });
});

describe("seasonalLoad", () => {
  it("measures how far a month ran over a normal one and names the one-offs", () => {
    const b = budget([...MONTHS, "2026-07"], { "2026-07": 1700 });
    const gift: Movement = { id: "g", type: "expense", date: "2026-07-12", amount: 500, accountId: "a", note: "Wedding gift", loggedAt: 0 };
    const s = seasonalLoad(b, [gift], "2026-07")!;
    expect(s.typical).toBe(1500);
    expect(s.actual).toBe(2200);
    expect(s.excess).toBe(700);
    expect(s.monthlyFund).toBe(58.33);
    expect(s.topOneOffs[0]).toMatchObject({ note: "Wedding gift", amount: 500 });
  });
});

describe("setAsideSeries", () => {
  const accounts: WealthState["accounts"] = [
    { id: "cur", name: "Current", kind: "current", archived: false, createdAt: "2026-01-01" },
    { id: "isa", name: "ISA", kind: "investment", archived: false, createdAt: "2026-01-01" },
    { id: "sav", name: "Savings", kind: "savings", archived: false, createdAt: "2026-01-01" },
  ];
  const t = (id: string, date: string, amount: number, fromAccountId: string, toAccountId: string): Movement => ({
    id, type: "transfer", date, amount, fromAccountId, toAccountId, loggedAt: 0,
  });

  it("counts real transfers into reserves, nets withdrawals, and ignores moves between reserves", () => {
    const wealth: WealthState = {
      ...emptyWealthState(),
      accounts,
      movements: [
        t("1", "2026-03-02", 500, "cur", "isa"),
        t("2", "2026-03-10", 200, "cur", "sav"),
        t("3", "2026-03-20", 150, "isa", "cur"),
        t("4", "2026-03-25", 300, "sav", "isa"),
        { id: "5", type: "expense", date: "2026-03-26", amount: 40, accountId: "sav", loggedAt: 0 },
      ],
    };
    const [row] = setAsideSeries(budget(["2026-03"]), wealth, "2026-03", "2026-03");
    // Set aside: +500 +200 −150 −40 = 510 (savings→ISA doesn't change it). Invested: +500 −150 +300 = 650.
    expect(row).toMatchObject({ month: "2026-03", setAside: 510, invested: 650, planned: 500, gap: 10 });
  });
  it("ignores moves between savings and Other assets, so lending money doesn't look like saving", () => {
    const wealth: WealthState = {
      ...emptyWealthState(),
      accounts: [...accounts, { id: "owed", name: "Owed to me", kind: "otherAsset", archived: false, createdAt: "2026-01-01" }],
      movements: [t("1", "2026-03-02", 300, "cur", "owed")],
    };
    expect(setAsideSeries(budget(["2026-03"]), wealth, "2026-03", "2026-03")[0]).toMatchObject({ setAside: 0, invested: 0 });
  });
  it("starts tracking at the earliest account, snapshot or movement, so earlier months aren't counted as missed", () => {
    expect(wealthTrackedFrom(emptyWealthState())).toBeNull();
    const wealth: WealthState = {
      ...emptyWealthState(),
      accounts: [{ id: "cur", name: "Current", kind: "current", archived: false, createdAt: "2026-10-25" }],
      movements: [t("1", "2026-09-14", 100, "cur", "cur")],
    };
    expect(wealthTrackedFrom(wealth)).toBe("2026-09");
  });
});

describe("buildPlan", () => {
  it("takes card and account spending since the last check-in off net worth and cash", () => {
    const b = budget(MONTHS);
    const paid: BudgetState = {
      ...b,
      transactions: [...b.transactions, { id: "card", categoryId: "need", date: "2026-07-03", amount: 400, accountId: "cur", loggedAt: 1 }],
    };
    const wealth: WealthState = {
      ...emptyWealthState(),
      accounts: [
        { id: "cur", name: "Current", kind: "current", archived: false, createdAt: "2026-01-01" },
        { id: "isa", name: "ISA", kind: "investment", archived: false, createdAt: "2026-01-01" },
      ],
      snapshots: [
        { id: "a", accountId: "cur", date: "2026-07-01", balance: 2000 },
        { id: "b", accountId: "isa", date: "2026-07-01", balance: 10000 },
      ],
    };
    const plan = buildPlan({ budget: paid, wealth, today: "2026-07-10" });
    expect(plan.netWorth).toBe(11600);
    expect(plan.access).toMatchObject({ cash: 1600, accessibleInvested: 10000 });
    expect(plan.invested).toBe(10000);
  });
});

describe("normalMinimumPensionAge", () => {
  it("is 55 for people who reach it before April 2028 and 57 otherwise", () => {
    expect(normalMinimumPensionAge(1970)).toBe(55);
    expect(normalMinimumPensionAge(1972)).toBe(55);
    expect(normalMinimumPensionAge(1990)).toBe(57);
  });
});

describe("reconcile", () => {
  const wealth: WealthState = {
    ...emptyWealthState(),
    accounts: [{ id: "cur", name: "Current", kind: "current", archived: false, createdAt: "2026-01-01" }],
    snapshots: [
      { id: "a", accountId: "cur", date: "2026-01-31", balance: 1000 },
      { id: "b", accountId: "cur", date: "2026-02-28", balance: 2500 },
      { id: "c", accountId: "cur", date: "2026-03-31", balance: 2800 },
    ],
  };

  it("matches logged surplus to the change in balances and exposes what's missing", () => {
    const rows = reconcile(budget(["2026-01", "2026-02", "2026-03"]), wealth, "2026-02", "2026-03", "2026-04-15");
    expect(rows[0]).toMatchObject({ month: "2026-02", logged: 1500, balanceChange: 1500, gap: 0, partial: false });
    // Balances rose £300 but the log says £1,500 was kept: about £1,200 of spending never made it in.
    expect(rows[1]).toMatchObject({ month: "2026-03", balanceChange: 300, gap: -1200 });
  });

  it("ignores months without a balance at both ends", () => {
    expect(reconcile(budget(["2026-01", "2026-02"]), wealth, "2026-01", "2026-01", "2026-04-15")).toEqual([]);
  });

  it("does not report money moved into a pension as unlogged spending", () => {
    const withPension: WealthState = {
      ...emptyWealthState(),
      accounts: [
        { id: "cur", name: "Current", kind: "current", archived: false, createdAt: "2026-01-01" },
        { id: "pen", name: "Pension", kind: "pension", archived: false, createdAt: "2026-01-01" },
      ],
      snapshots: [
        { id: "a", accountId: "cur", date: "2026-01-31", balance: 1000 },
        { id: "b", accountId: "cur", date: "2026-02-28", balance: 2000 },
        { id: "c", accountId: "pen", date: "2026-01-31", balance: 5000 },
        { id: "d", accountId: "pen", date: "2026-02-28", balance: 5500 },
      ],
      movements: [{ id: "t", type: "transfer", date: "2026-02-10", amount: 500, fromAccountId: "cur", toAccountId: "pen", loggedAt: 0 }],
    };
    // £1,500 kept; £500 of it went to the pension, so the current account only rose £1,000.
    const [row] = reconcile(budget(["2026-01", "2026-02"]), withPension, "2026-02", "2026-02", "2026-04-15");
    expect(row).toMatchObject({ logged: 1500, balanceChange: 1500, gap: 0 });
  });
});

describe("habits", () => {
  it("breaks the streak on a month with nothing logged instead of skipping it", () => {
    const b = budget(["2026-01", "2026-02", "2026-04", "2026-05"]);
    const list = habits({ budget: b, wealth: emptyWealthState(), today: "2026-06-10" });
    const budgetHabit = list.find((h) => h.id === "under-budget")!;
    expect(budgetHabit.recent.map((r) => [r.month, r.met])).toEqual([
      ["2026-01", true],
      ["2026-02", true],
      ["2026-03", false],
      ["2026-04", true],
      ["2026-05", true],
    ]);
    expect(budgetHabit.streak).toBe(2);
  });

  it("marks account habits as not tracked before the first account existed", () => {
    const wealth: WealthState = {
      ...emptyWealthState(),
      snapshots: [{ id: "s", accountId: "x", date: "2026-05-02", balance: 1 }],
    };
    const list = habits({ budget: budget(MONTHS), wealth, today: "2026-07-01" });
    const checkIn = list.find((h) => h.id === "check-in")!;
    expect(checkIn.recent.map((r) => r.met)).toEqual([null, null, null, null, true, false]);
    // Budget habits don't depend on accounts, so early months still count as missed or met.
    expect(list.find((h) => h.id === "logging")!.recent.every((r) => r.met !== null)).toBe(true);
  });
});

describe("habits", () => {
  it("counts consecutive recent months that met each bar", () => {
    const wealth: WealthState = {
      ...emptyWealthState(),
      snapshots: ["2026-01", "2026-02", "2026-04", "2026-05"].map((m, i) => ({ id: `s${i}`, accountId: "x", date: `${m}-28`, balance: 1 })),
    };
    const list = habits({ budget: budget(MONTHS), wealth, today: "2026-07-01" });
    const checkIn = list.find((h) => h.id === "check-in")!;
    expect(checkIn.streak).toBe(0); // June has no check-in
    expect(checkIn.recent.map((r) => r.met)).toEqual([true, true, false, true, true, false]);
    // Spending exactly on budget each month counts as within budget.
    expect(list.find((h) => h.id === "under-budget")!.streak).toBe(6);
  });
});
