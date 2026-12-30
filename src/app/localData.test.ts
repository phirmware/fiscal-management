import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeRange } from "../engine.js";
import { makeEffectiveBudget } from "./effectiveBudget.js";
import { importAppStateJson } from "./storage.js";
import { useAppStore } from "./store.js";
import { buildLedger, cashFlowSeries, healthReport } from "./wealth.js";

// Smoke test against a real export dropped in the gitignored data/ folder.
// Skipped automatically when there isn't one (CI, fresh clones).
const dir = `${process.cwd()}/data`;
const file = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort().pop() : undefined;

describe.skipIf(!file)("real export in data/", () => {
  const raw = file ? readFileSync(`${dir}/${file}`, "utf8") : "{}";
  const original = JSON.parse(raw);
  const state = importAppStateJson(raw);

  it("imports without dropping records", () => {
    expect(state.budget.categories).toHaveLength(original.budget.categories.length);
    expect(state.budget.transactions).toHaveLength(original.budget.transactions.length);
    expect(state.wealth.accounts).toHaveLength(original.wealth.accounts.length);
    expect(state.wealth.movements).toHaveLength(original.wealth.movements.length);
    expect(state.wealth.moves).toHaveLength(original.wealth.moves.length);
  });

  it("only references categories and accounts that exist", () => {
    const cats = new Set(state.budget.categories.map((c) => c.id));
    const accounts = new Set(state.wealth.accounts.map((a) => a.id));
    for (const t of state.budget.transactions) {
      expect(cats.has(t.categoryId)).toBe(true);
      if (t.accountId) expect(accounts.has(t.accountId)).toBe(true);
    }
    for (const m of state.wealth.moves) {
      expect(cats.has(m.fromCategoryId) && cats.has(m.toCategoryId)).toBe(true);
    }
    for (const m of state.wealth.movements) {
      const ids = m.type === "transfer" ? [m.fromAccountId, m.toAccountId] : [m.accountId];
      for (const id of ids) expect(accounts.has(id)).toBe(true);
    }
  });

  it("round-trips through the app's own import and export with every original value intact", () => {
    useAppStore.getState().importJson(raw);
    const exported = JSON.parse(useAppStore.getState().exportJson());
    // Every key/value in the original file must come back identical; the app may only add optional keys.
    const missing: string[] = [];
    const walk = (a: unknown, b: unknown, path: string) => {
      if (a !== null && typeof a === "object") {
        if (b === null || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return void missing.push(path);
        if (Array.isArray(a)) {
          if (a.length !== (b as unknown[]).length) missing.push(`${path}.length`);
          a.forEach((v, i) => walk(v, (b as unknown[])[i], `${path}[${i}]`));
        } else {
          for (const k of Object.keys(a)) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
        }
      } else if (a !== b) missing.push(path);
    };
    // The one deliberate rewrite: the retired "Savings" group becomes "Wants".
    const expected = structuredClone(original);
    for (const c of expected.budget?.categories ?? []) if (c.group === "Savings") c.group = "Wants";
    walk(expected, exported, "$");
    expect(missing).toEqual([]);
  });

  it("computes every month, the ledger and the health report with finite numbers", () => {
    const eff = makeEffectiveBudget(state.budget, state.reallocations, state.wealth.movements, state.wealth.moves);
    const months = eff.transactions.map((t) => t.date.slice(0, 7)).sort();
    const from = months[0]!;
    const to = state.ui.selectedMonth;
    for (const m of computeRange(eff, from, to)) {
      for (const v of [m.income, m.totalBudgeted, m.totalSpent, m.unallocated]) expect(Number.isFinite(v)).toBe(true);
    }
    for (const c of cashFlowSeries(eff, from, to, state.wealth.movements)) expect(Number.isFinite(c.net)).toBe(true);
    expect(buildLedger(state.wealth, eff.transactions).flows.size).toBeGreaterThan(0);
    const report = healthReport({ wealth: state.wealth, budget: eff, month: to, today: `${to}-28` });
    expect(Number.isFinite(report.current.netWorth)).toBe(true);
  });
});
