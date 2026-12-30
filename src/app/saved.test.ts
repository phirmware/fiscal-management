import { describe, expect, it } from "vitest";
import {
  budgetMonthOf,
  isSavingsAccount,
  movedToSavingsByMonth,
  savedByAccount,
  savedSeries,
  savingsTrend,
  wealthTrackedFrom,
} from "./saved.js";
import { emptyWealthState } from "./state.js";
import type { Movement, WealthAccount, WealthState } from "./state.js";
import { normaliseAppState } from "./storage.js";

const acc = (id: string, kind: WealthAccount["kind"], extra: Partial<WealthAccount> = {}): WealthAccount => ({
  id,
  name: id,
  kind,
  archived: false,
  createdAt: "2026-01-01",
  ...extra,
});
const accounts = [acc("cur", "current"), acc("isa", "investment"), acc("sav", "savings"), acc("owed", "otherAsset"), acc("card", "creditCard")];
const t = (id: string, date: string, amount: number, fromAccountId: string, toAccountId: string): Movement => ({
  id, type: "transfer", date, amount, fromAccountId, toAccountId, loggedAt: 0,
});
const salary = (id: string, date: string, budgetMonth: string, accountId = "cur"): Movement => ({
  id, type: "income", date, amount: 3000, accountId, source: "salary", budgetMonth, loggedAt: 0,
});
const wealthWith = (movements: Movement[], accts = accounts): WealthState => ({ ...emptyWealthState(), accounts: accts, movements });

describe("isSavingsAccount", () => {
  it("defaults savings, investments and pensions on, current accounts off, and lets the user override", () => {
    expect(isSavingsAccount(acc("a", "savings"))).toBe(true);
    expect(isSavingsAccount(acc("a", "pension"))).toBe(true);
    expect(isSavingsAccount(acc("a", "current"))).toBe(false);
    expect(isSavingsAccount(acc("a", "current", { emergencyFund: true }))).toBe(true);
    expect(isSavingsAccount(acc("a", "current", { countsAsSavings: true }))).toBe(true);
    expect(isSavingsAccount(acc("a", "savings", { countsAsSavings: false }))).toBe(false);
  });

  it("never counts a debt as savings", () => {
    expect(isSavingsAccount(acc("a", "creditCard", { countsAsSavings: true }))).toBe(false);
  });
});

describe("savedSeries", () => {
  it("counts money in, money back out and investing, ignoring moves between savings and to other assets", () => {
    const w = wealthWith([
      t("1", "2026-03-02", 500, "cur", "isa"),
      t("2", "2026-03-10", 200, "cur", "sav"),
      t("3", "2026-03-20", 150, "isa", "cur"),
      t("4", "2026-03-25", 300, "sav", "isa"),
      t("5", "2026-03-26", 100, "cur", "owed"),
      t("6", "2026-03-27", 80, "sav", "card"),
      { id: "7", type: "expense", date: "2026-03-28", amount: 40, accountId: "sav", loggedAt: 0 },
    ]);
    expect(savedSeries(w, "2026-03", "2026-03")[0]).toEqual({
      month: "2026-03",
      movedIn: 700,
      withdrawn: 230, // 150 back to current + 80 to pay the card
      net: 470,
      invested: 650, // +500 −150 +300
    });
  });

  it("counts budget income paid straight into a savings account, but not interest", () => {
    const w = wealthWith([
      salary("s", "2026-03-27", "2026-03", "sav"),
      { id: "i", type: "income", date: "2026-03-28", amount: 12, accountId: "sav", source: "other", loggedAt: 0 },
    ]);
    expect(savedSeries(w, "2026-03", "2026-03")[0]!.movedIn).toBe(3000);
  });

  it("follows the account tag", () => {
    const tagged = [acc("cur", "current"), acc("pot", "current", { countsAsSavings: true })];
    expect(savedSeries(wealthWith([t("1", "2026-03-02", 90, "cur", "pot")], tagged), "2026-03", "2026-03")[0]!.movedIn).toBe(90);
  });
});

describe("budget month of a transfer", () => {
  const salaries = [
    { date: "2026-10-27", budgetMonth: "2026-11" },
    { date: "2026-11-27", budgetMonth: "2026-12" },
  ];

  it("follows the pay that came before it, including pay that counts toward next month", () => {
    expect(budgetMonthOf("2026-10-27", salaries)).toBe("2026-11");
    expect(budgetMonthOf("2026-11-10", salaries)).toBe("2026-11");
    expect(budgetMonthOf("2026-11-27", salaries)).toBe("2026-12");
  });

  it("falls back to the calendar month before any salary or long after the last one", () => {
    expect(budgetMonthOf("2026-10-01", salaries)).toBe("2026-10");
    expect(budgetMonthOf("2027-02-15", salaries)).toBe("2027-02");
  });

  it("takes payday savings out of that salary's month", () => {
    const w = wealthWith([salary("s", "2026-10-27", "2026-11"), t("1", "2026-10-27", 800, "cur", "sav")]);
    expect(movedToSavingsByMonth(w).get("2026-11")).toBe(800);
    expect(movedToSavingsByMonth(w).has("2026-10")).toBe(false);
  });
});

describe("movedToSavingsByMonth", () => {
  it("only counts money going in, so a withdrawal for off-budget spending doesn't refill unassigned", () => {
    const w = wealthWith([t("1", "2026-03-02", 500, "cur", "sav"), t("2", "2026-03-20", 400, "sav", "cur")]);
    expect(movedToSavingsByMonth(w).get("2026-03")).toBe(500);
  });
});

describe("savedByAccount", () => {
  it("splits the month's net by savings account", () => {
    const w = wealthWith([t("1", "2026-03-02", 500, "cur", "isa"), t("2", "2026-03-10", 200, "cur", "sav"), t("3", "2026-03-20", 50, "sav", "cur")]);
    expect(Object.fromEntries(savedByAccount(w, "2026-03"))).toEqual({ isa: 500, sav: 150 });
  });
});

describe("savingsTrend", () => {
  it("includes months before the visible range in the running total", () => {
    const w = wealthWith([t("1", "2026-01-02", 100, "cur", "sav"), t("2", "2026-02-02", 200, "cur", "sav"), t("3", "2026-03-02", 50, "sav", "cur")]);
    expect(savingsTrend(w, "2026-02", "2026-03")).toEqual([
      { month: "2026-02", monthTotal: 200, cumulativeTotal: 300 },
      { month: "2026-03", monthTotal: -50, cumulativeTotal: 250 },
    ]);
  });
});

describe("wealthTrackedFrom", () => {
  it("starts at the earliest account, snapshot or movement, so earlier months aren't counted as missed", () => {
    expect(wealthTrackedFrom(emptyWealthState())).toBeNull();
    const w: WealthState = {
      ...emptyWealthState(),
      accounts: [acc("cur", "current", { createdAt: "2026-10-25" })],
      movements: [t("1", "2026-09-14", 100, "cur", "cur")],
    };
    expect(wealthTrackedFrom(w)).toBe("2026-09");
  });
});

describe("loading older data", () => {
  it("turns retired Savings categories into ordinary Wants categories", () => {
    const state = normaliseAppState({
      budget: {
        categories: [{ id: "s", name: "Savings", group: "Savings", typeSegments: [], archived: false }],
      },
    });
    expect(state.budget.categories[0]!.group).toBe("Wants");
  });
});
