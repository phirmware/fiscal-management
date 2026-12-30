import { describe, expect, it } from "vitest";
import type { Category, Transaction } from "../types.js";
import { detectRecurringSpend, detectRepeatSpends, normaliseNote } from "./recurringSpend.js";

const cats: Category[] = [
  { id: "shop", name: "Shopping", group: "Wants", typeSegments: [{ fromMonth: "2026-01", type: "Pot" }], archived: false },
  { id: "save", name: "Savings", group: "Savings", typeSegments: [{ fromMonth: "2026-01", type: "Pot" }], archived: false },
];

let n = 0;
const tx = (date: string, amount: number, note: string, categoryId = "shop"): Transaction => ({
  id: String(n++),
  categoryId,
  date,
  amount,
  note,
});

describe("detectRecurringSpend", () => {
  it("finds a monthly fixed payment and annualises it", () => {
    const list = ["2026-06-03", "2026-07-03", "2026-08-02", "2026-09-03", "2026-10-03"].map((d) => tx(d, 18, "Anthropic"));
    const [r] = detectRecurringSpend(list, cats, "2026-10-20");
    expect(r).toMatchObject({ label: "Anthropic", cadence: "monthly", amount: 18, perYear: 216, perMonth: 18, count: 5, active: true });
  });

  it("finds a weekly habit with a steady amount", () => {
    const list = ["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22", "2026-10-29"].map((d) => tx(d, 5, "Footy Addicts"));
    const [r] = detectRecurringSpend(list, cats, "2026-11-02");
    expect(r?.cadence).toBe("weekly");
    expect(r?.perYear).toBe(260);
  });

  it("ignores variable amounts, one-offs and Savings categories", () => {
    const list = [
      ...["2026-06-03", "2026-07-03", "2026-08-03"].map((d, i) => tx(d, 10 + i * 8, "Uber")),
      tx("2026-06-10", 50, "Dentist"),
      ...["2026-06-05", "2026-07-05", "2026-08-05"].map((d) => tx(d, 100, "ISA top up", "save")),
    ];
    expect(detectRecurringSpend(list, cats, "2026-08-10")).toEqual([]);
  });

  it("marks a long-silent payment as no longer active", () => {
    const list = ["2026-01-03", "2026-02-03", "2026-03-03"].map((d) => tx(d, 9.99, "Old gym"));
    expect(detectRecurringSpend(list, cats, "2026-09-01")[0]?.active).toBe(false);
  });

  it("normalises notes so casing and punctuation don't split a group", () => {
    expect(normaliseNote("  Amazon  Prime! ")).toBe("amazon prime");
  });
});

describe("detectRepeatSpends", () => {
  it("surfaces frequent variable purchases and skips fixed recurring ones", () => {
    const rides = [6, 9, 4, 12, 7, 20].map((a, i) => tx(`2026-0${5 + (i % 3)}-1${i}`, a, "uber"));
    const subs = ["2026-06-03", "2026-07-03", "2026-08-03"].map((d) => tx(d, 18, "Anthropic"));
    const recurring = detectRecurringSpend([...rides, ...subs], cats, "2026-08-10");
    const repeats = detectRepeatSpends([...rides, ...subs], cats, recurring);
    expect(repeats.map((r) => r.key)).toEqual(["uber"]);
    expect(repeats[0]).toMatchObject({ count: 6, total: 58, average: 9.67 });
  });
});
