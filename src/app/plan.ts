import { computeMonth, createMonthCache } from "../engine.js";
import type { BudgetState, IsoDate, Month, Transaction } from "../types.js";
import { monthBreakdown } from "./derived.js";
import { RESEARCH } from "./research.js";
import { setAsideSeries, wealthTrackedFrom } from "./setAside.js";
import type { Movement, WealthState } from "./state.js";
import { roundMoney } from "./utils/money.js";
import { addMonths, monthsBetween } from "./utils/month.js";
import { buildLedger, cashFlowSeries, netWorthAt, netWorthSeries } from "./wealth.js";
import type { CashFlowMonth } from "./wealth.js";

// ─── Baseline: what a normal month looks like ───────────────────────────────

export type Confidence = "low" | "medium" | "high";

export interface Baseline {
  /** Complete months used, oldest first. */
  months: Month[];
  /** Typical (median) money in per month. */
  income: number;
  /** Typical (median) money out per month, budget and off-budget. */
  spending: number;
  /** Typical (median) Needs + Wants spending. */
  coreSpending: number;
  /** Typical (median) money left over. */
  surplus: number;
  /** Σ(in − out) ÷ Σ in across the months used. */
  savingsRate: number | null;
  confidence: Confidence;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function confidenceFor(months: number): Confidence {
  return months < 3 ? "low" : months < 6 ? "medium" : "high";
}

function firstActivityDate(budget: BudgetState, movements: Movement[]): IsoDate | null {
  let first: IsoDate | null = null;
  for (const t of budget.transactions) if (!first || t.date < first) first = t.date;
  for (const m of movements) if (!first || m.date < first) first = m.date;
  return first;
}

/**
 * Months that are finished and fully tracked: before the current month, and
 * not the first month if tracking began after its 10th (a part-month would
 * make everything look cheaper than it is).
 */
export function completeMonths(budget: BudgetState, movements: Movement[], today: IsoDate): Month[] {
  const first = firstActivityDate(budget, movements);
  if (!first) return [];
  const current = today.slice(0, 7);
  const start = Number(first.slice(8, 10)) > 10 ? addMonths(first.slice(0, 7), 1) : first.slice(0, 7);
  const end = addMonths(current, -1);
  if (start > end) return [];
  const series = cashFlowSeries(budget, start, end, movements);
  return series.filter((m) => m.hasData).map((m) => m.month);
}

export function baseline(budget: BudgetState, movements: Movement[], today: IsoDate, window = 6): Baseline {
  const all = completeMonths(budget, movements, today);
  const months = all.slice(-window);
  if (months.length === 0) {
    return { months: [], income: 0, spending: 0, coreSpending: 0, surplus: 0, savingsRate: null, confidence: "low" };
  }
  const series = cashFlowSeries(budget, months[0]!, months[months.length - 1]!, movements).filter((m) => m.hasData);
  const totalIn = series.reduce((s, m) => s + m.totalIn, 0);
  const totalNet = series.reduce((s, m) => s + m.net, 0);
  return {
    months: series.map((m) => m.month),
    income: roundMoney(median(series.map((m) => m.totalIn))),
    spending: roundMoney(median(series.map((m) => m.totalOut))),
    coreSpending: roundMoney(median(series.map((m) => m.spending))),
    surplus: roundMoney(median(series.map((m) => m.net))),
    savingsRate: totalIn > 0 ? totalNet / totalIn : null,
    confidence: confidenceFor(series.length),
  };
}

// ─── Financial-independence maths ───────────────────────────────────────────

export interface FiInput {
  /** Pot already invested (investments, pensions, crypto). */
  invested: number;
  /** Added each month, in today's money. */
  monthlyContribution: number;
  /** What a year of life costs, in today's money. */
  annualSpend: number;
  /** Safe withdrawal rate, e.g. 0.04. */
  withdrawalRate: number;
  /** Annual return after inflation, e.g. 0.05. */
  realReturn: number;
  /** Give up after this many years. */
  maxYears?: number;
}

export const MAX_YEARS = 60;

export function fiTarget(annualSpend: number, withdrawalRate: number): number {
  return withdrawalRate > 0 ? annualSpend / withdrawalRate : Infinity;
}

const monthlyFactor = (annualRate: number) => Math.pow(1 + annualRate, 1 / 12);

/**
 * Months until the pot reaches annualSpend ÷ withdrawalRate. Growth compounds
 * monthly at the equivalent of `realReturn` a year, with each contribution
 * landing at month end. Everything is in today's money, so contributions
 * don't need to rise with inflation. Null if it isn't reached in `maxYears`.
 */
export function monthsToFi(i: FiInput): number | null {
  const target = fiTarget(i.annualSpend, i.withdrawalRate);
  if (!(target > 0) || !Number.isFinite(target)) return null;
  let pot = Math.max(0, i.invested);
  if (pot >= target) return 0;
  const f = monthlyFactor(i.realReturn);
  const limit = (i.maxYears ?? MAX_YEARS) * 12;
  for (let m = 1; m <= limit; m++) {
    pot = pot * f + i.monthlyContribution;
    if (pot >= target) return m;
  }
  return null;
}

export interface PotPoint {
  year: number;
  pot: number;
}

/** Year-by-year pot for charting; stops a year after the target is reached. */
export function potPath(i: FiInput, years: number): PotPoint[] {
  const f = monthlyFactor(i.realReturn);
  const target = fiTarget(i.annualSpend, i.withdrawalRate);
  const out: PotPoint[] = [];
  let pot = Math.max(0, i.invested);
  out.push({ year: 0, pot: roundMoney(pot) });
  let reachedAt: number | null = pot >= target ? 0 : null;
  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) pot = pot * f + i.monthlyContribution;
    out.push({ year: y, pot: roundMoney(pot) });
    if (reachedAt === null && pot >= target) reachedAt = y;
    if (reachedAt !== null && y >= reachedAt + 1) break;
  }
  return out;
}

export interface Scenario {
  id: "stress" | "cautious" | "historical";
  label: string;
  realReturn: number;
  basis: string;
}

/** The middle scenario is the verified long-run world equity figure; the others bracket it. */
export const SCENARIOS: Scenario[] = [
  {
    id: "stress",
    label: "Stress",
    realReturn: RESEARCH.returns.ukBills.value,
    basis: "About what UK cash earned after inflation, 1900–2024 (UBS Yearbook).",
  },
  {
    id: "cautious",
    label: "Cautious",
    realReturn: 0.03,
    basis: "An illustrative mid-way assumption between cash and equities. Not a sourced figure.",
  },
  {
    id: "historical",
    label: "Historical",
    realReturn: RESEARCH.returns.worldEquities.value,
    basis: "World equities, 1900–2022 (Credit Suisse Yearbook). Also what Mr Money Mustache assumes.",
  },
];

export interface FiRow {
  scenario: Scenario;
  months: number | null;
}

export function fiScenarios(input: Omit<FiInput, "realReturn">): FiRow[] {
  return SCENARIOS.map((scenario) => ({ scenario, months: monthsToFi({ ...input, realReturn: scenario.realReturn }) }));
}

// ─── Monte Carlo (seeded, so a refresh doesn't change the answer) ───────────

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface MonteCarloResult {
  runs: number;
  /** Years to FI: a lucky 1-in-10 run, the typical run, an unlucky 1-in-10 run. Null = not within the horizon. */
  fastYears: number | null;
  medianYears: number | null;
  slowYears: number | null;
  /** Share of runs reaching FI within N years. */
  within: { years: number; probability: number }[];
}

/**
 * Accumulation-phase simulation with yearly returns drawn from a lognormal
 * whose median growth equals `realReturn` and whose spread follows the
 * historical standard deviation of world equities. It models a 100% equity
 * portfolio; a mixed portfolio would be calmer and slower. The lognormal
 * sigma uses the approximation sd ÷ (1 + return).
 */
export function simulateFi(
  i: Omit<FiInput, "realReturn">,
  opts: { realReturn?: number; volatility?: number; runs?: number; seed?: number; horizons?: number[] } = {},
): MonteCarloResult {
  const realReturn = opts.realReturn ?? RESEARCH.returns.worldEquities.value;
  const sd = opts.volatility ?? RESEARCH.returns.worldEquitiesStdDev.value;
  const runs = opts.runs ?? 1000;
  const maxYears = i.maxYears ?? MAX_YEARS;
  const target = fiTarget(i.annualSpend, i.withdrawalRate);
  const mu = Math.log(1 + realReturn);
  const sigma = Math.sqrt(Math.log(1 + (sd / (1 + realReturn)) ** 2));
  const rand = mulberry32(opts.seed ?? 20260101);
  const horizons = opts.horizons ?? [10, 20, 30];

  const finish: number[] = [];
  for (let r = 0; r < runs; r++) {
    let pot = Math.max(0, i.invested);
    let reached: number | null = pot >= target ? 0 : null;
    for (let y = 1; y <= maxYears && reached === null; y++) {
      const f = Math.exp(mu + sigma * gaussian(rand)) ** (1 / 12);
      for (let m = 0; m < 12; m++) {
        pot = pot * f + i.monthlyContribution;
        if (pot >= target) {
          reached = y - 1 + (m + 1) / 12;
          break;
        }
      }
    }
    finish.push(reached ?? Infinity);
  }
  finish.sort((a, b) => a - b);
  const pick = (p: number): number | null => {
    const v = finish[Math.min(finish.length - 1, Math.floor(p * finish.length))]!;
    return Number.isFinite(v) ? v : null;
  };
  return {
    runs,
    fastYears: pick(0.1),
    medianYears: pick(0.5),
    slowYears: pick(0.9),
    within: horizons.map((years) => ({ years, probability: finish.filter((v) => v <= years).length / runs })),
  };
}

// ─── Milestones ─────────────────────────────────────────────────────────────

export const MILESTONES = [10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000];

export interface MilestoneEta {
  target: number;
  reached: boolean;
  /** Months away; 0 when reached; null if not within the horizon. */
  months: number | null;
}

/**
 * When net worth crosses round numbers. Invested money grows at `realReturn`;
 * everything else (cash, other assets, debts) is held flat in real terms,
 * which is conservative for savings that earn more than inflation. Each
 * month's contribution goes into the invested pot.
 */
export function milestoneEtas(input: {
  netWorth: number;
  invested: number;
  monthlyContribution: number;
  realReturn: number;
  maxYears?: number;
}): MilestoneEta[] {
  const f = monthlyFactor(input.realReturn);
  const limit = (input.maxYears ?? MAX_YEARS) * 12;
  const other = input.netWorth - input.invested;
  return MILESTONES.map((target) => {
    if (input.netWorth >= target) return { target, reached: true, months: 0 };
    let pot = Math.max(0, input.invested);
    for (let m = 1; m <= limit; m++) {
      pot = pot * f + input.monthlyContribution;
      if (pot + other >= target) return { target, reached: false, months: m };
    }
    return { target, reached: false, months: null };
  });
}

// ─── Where the money sits, and when it unlocks ──────────────────────────────

export interface AccessSplit {
  /** Cash and other assets you can spend today. */
  cash: number;
  /** Investments you can sell at any time (ISA/GIA/crypto). */
  accessibleInvested: number;
  /** Pensions, reachable only from the minimum pension age. */
  pension: number;
  /** Fraction of the invested pot (investments + pensions) that is locked in a pension. */
  pensionShare: number | null;
}

/** `transactions` are budget spends paid from an account; leave them out and balances look higher than they are. */
export function accessSplit(wealth: WealthState, asOf: IsoDate, transactions: Transaction[] = []): AccessSplit {
  const nw = netWorthAt(wealth, asOf, buildLedger(wealth, transactions));
  const invested = nw.byClass.invest + nw.byClass.pension;
  return {
    cash: roundMoney(nw.byClass.cash + nw.byClass.other),
    accessibleInvested: nw.byClass.invest,
    pension: nw.byClass.pension,
    pensionShare: invested > 0 ? nw.byClass.pension / invested : null,
  };
}

/** The age you can first draw a private pension, given your birth year. */
export function normalMinimumPensionAge(birthYear: number): number {
  // The age rises from 55 to 57 on 6 April 2028. Anyone born in 1972 or earlier turns 55 before then;
  // 1973 straddles the date, so it takes the cautious (later) age.
  const { now, then } = RESEARCH.uk.normalMinimumPensionAge.value;
  return birthYear >= 1973 ? then : now;
}

// ─── The plan: everything in one place ──────────────────────────────────────

export interface PlanInput {
  budget: BudgetState;
  wealth: WealthState;
  today: IsoDate;
}

export interface Plan {
  baseline: Baseline;
  invested: number;
  netWorth: number;
  /** Surplus per month used as the default contribution (never negative). */
  contribution: number;
  annualSpend: number;
  target: { standard: number; ukCautious: number };
  /** 0–1 progress toward the standard target. */
  progress: number;
  rows: FiRow[];
  access: AccessSplit;
  pensionAge: number | null;
  /** Number of months of data behind the numbers. */
  dataMonths: number;
}

export function buildPlan(
  { budget, wealth, today }: PlanInput,
  overrides: { monthlyContribution?: number; annualSpend?: number; withdrawalRate?: number } = {},
): Plan {
  const base = baseline(budget, wealth.movements, today);
  const asOf = today;
  const nw = netWorthAt(wealth, asOf, buildLedger(wealth, budget.transactions));
  const invested = roundMoney(nw.byClass.invest + nw.byClass.pension);
  const contribution = Math.max(0, overrides.monthlyContribution ?? base.surplus);
  const annualSpend = overrides.annualSpend ?? roundMoney(base.spending * 12);
  const rate = overrides.withdrawalRate ?? RESEARCH.withdrawal.bengen.value;
  const standard = fiTarget(annualSpend, rate);
  const ukCautious = fiTarget(annualSpend, RESEARCH.withdrawal.ukWorstCase.value);
  return {
    baseline: base,
    invested,
    netWorth: nw.netWorth,
    contribution: roundMoney(contribution),
    annualSpend,
    target: { standard: roundMoney(standard), ukCautious: roundMoney(ukCautious) },
    progress: standard > 0 && Number.isFinite(standard) ? Math.min(1, invested / standard) : 0,
    rows: fiScenarios({ invested, monthlyContribution: contribution, annualSpend, withdrawalRate: rate }),
    access: accessSplit(wealth, asOf, budget.transactions),
    pensionAge: wealth.profile.birthYear ? normalMinimumPensionAge(wealth.profile.birthYear) : null,
    dataMonths: base.months.length,
  };
}

// ─── Habits ─────────────────────────────────────────────────────────────────

export interface Habit {
  id: "savings-rate" | "under-budget" | "pay-yourself-first" | "check-in" | "logging";
  label: string;
  detail: string;
  /** Consecutive months, ending with the latest complete month, that met the bar. */
  streak: number;
  /** Last up-to-six complete months, oldest first. `null` = before account tracking began. */
  recent: { month: Month; met: boolean | null }[];
}

function streakOf(flags: (boolean | null)[]): number {
  let n = 0;
  for (let i = flags.length - 1; i >= 0 && flags[i]; i--) n++;
  return n;
}

function loggedDays(budget: BudgetState, month: Month): number {
  const days = new Set<string>();
  for (const t of budget.transactions) if (t.date.startsWith(month)) days.add(t.date);
  return days.size;
}

export function habits({ budget, wealth, today }: PlanInput): Habit[] {
  const complete = completeMonths(budget, wealth.movements, today);
  if (complete.length === 0) return [];
  const first = complete[0]!;
  const last = complete[complete.length - 1]!;
  // Every calendar month counts: a month with nothing logged is a miss, not a gap to skip over.
  const months = monthsBetween(first, last);
  const flow = new Map<Month, CashFlowMonth>(cashFlowSeries(budget, first, last, wealth.movements).map((m) => [m.month, m]));
  const cache = createMonthCache();
  const setAside = new Map(setAsideSeries(budget, wealth, first, last).map((m) => [m.month, m]));
  const snapshotMonths = new Set(wealth.snapshots.map((s) => s.date.slice(0, 7)));
  // Account habits can't be missed before any account existed — those months are "not tracked".
  const trackedFrom = wealthTrackedFrom(wealth);
  const tracked = (fn: (m: Month) => boolean) => (m: Month) => (trackedFrom !== null && m >= trackedFrom ? fn(m) : null);
  const recentOf = (fn: (m: Month) => boolean | null) => months.slice(-6).map((month) => ({ month, met: fn(month) }));

  const rule = RESEARCH.ruleOfThumb.savingsRate;
  const meets = {
    rate: (m: Month) => (flow.get(m)?.savingsRate ?? -1) >= rule,
    budget: (m: Month) => {
      if (!flow.get(m)?.hasData) return false;
      const b = monthBreakdown(budget, computeMonth(budget, m, cache));
      return b.spendingSpent <= b.spendingBudget;
    },
    first: (m: Month) => (setAside.get(m)?.setAside ?? 0) > 0,
    checkIn: (m: Month) => snapshotMonths.has(m),
    logging: (m: Month) => loggedDays(budget, m) >= 15,
  };
  const make = (id: Habit["id"], label: string, detail: string, fn: (m: Month) => boolean | null): Habit => ({
    id,
    label,
    detail,
    streak: streakOf(months.map(fn)),
    recent: recentOf(fn),
  });

  return [
    make("pay-yourself-first", "Pay yourself first", "Money actually moved into savings or investments", tracked(meets.first)),
    make("savings-rate", `Keep ${Math.round(rule * 100)}% of income`, "Rule of thumb, not a proven optimum", meets.rate),
    make("under-budget", "Stay within budget", "Needs + Wants spending at or under what you planned", meets.budget),
    make("check-in", "Monthly balance check-in", "Update account balances at least once a month", tracked(meets.checkIn)),
    make("logging", "Log as you go", "Spending recorded on 15+ days in the month", meets.logging),
  ];
}

// ─── Does it add up? ────────────────────────────────────────────────────────

export interface ReconcileMonth {
  month: Month;
  /** Money in − money out, as logged. */
  logged: number;
  /** Change in cash, investments, other assets less debts between month ends. */
  balanceChange: number;
  /** balanceChange − logged: interest, market moves and anything not logged. */
  gap: number;
  /** Month still in progress, so the numbers are "so far". */
  partial: boolean;
}

/**
 * Compares what the log says you kept with how your balances actually moved.
 * Pensions and property are left out: their value moves with markets and
 * payroll contributions that never pass through your spending log. A small
 * gap means the log is complete; a large positive one is unlogged income or
 * investment growth; a large negative one is unlogged spending.
 */
export function reconcile(
  budget: BudgetState,
  wealth: WealthState,
  fromMonth: Month,
  toMonth: Month,
  today: IsoDate,
): ReconcileMonth[] {
  const nw = netWorthSeries(wealth, addMonths(fromMonth, -1), toMonth, budget.transactions, today);
  const liquid = new Map(
    nw.map((p) => [p.month, p.hasData ? roundMoney(p.byClass.cash + p.byClass.invest + p.byClass.other - p.liabilities) : null] as const),
  );
  // Money that went into (or came out of) a pension or property is real saving that
  // leaves the liquid total without ever being spending, so add it back.
  const outsideKinds = new Set(["pension", "property"]);
  const outside = new Set(wealth.accounts.filter((a) => outsideKinds.has(a.kind)).map((a) => a.id));
  const intoOutside = new Map<Month, number>();
  const bump = (date: string, v: number) => intoOutside.set(date.slice(0, 7), (intoOutside.get(date.slice(0, 7)) ?? 0) + v);
  const transfer = (date: string, amount: number, from: string, to: string) => {
    if (!(amount > 0)) return;
    if (outside.has(to) && !outside.has(from)) bump(date, amount);
    else if (outside.has(from) && !outside.has(to)) bump(date, -amount);
  };
  for (const m of wealth.movements) {
    if (m.type === "transfer") transfer(m.date, m.amount, m.fromAccountId, m.toAccountId);
    else if (m.type === "income" && outside.has(m.accountId)) bump(m.date, m.amount);
    else if (m.type === "expense" && outside.has(m.accountId)) bump(m.date, -m.amount);
  }
  for (const mv of wealth.moves) if (mv.fromAccountId && mv.toAccountId) transfer(mv.date, mv.amount, mv.fromAccountId, mv.toAccountId);

  const flow = cashFlowSeries(budget, fromMonth, toMonth, wealth.movements);
  const out: ReconcileMonth[] = [];
  for (const m of flow) {
    const end = liquid.get(m.month);
    const start = liquid.get(addMonths(m.month, -1));
    if (end == null || start == null || !m.hasData) continue;
    const balanceChange = roundMoney(end - start + (intoOutside.get(m.month) ?? 0));
    out.push({
      month: m.month,
      logged: m.net,
      balanceChange,
      gap: roundMoney(balanceChange - m.net),
      partial: m.month >= today.slice(0, 7),
    });
  }
  return out;
}

// ─── December reality check ─────────────────────────────────────────────────

export interface SeasonalLoad {
  month: Month;
  actual: number;
  typical: number;
  excess: number;
  /** Excess spread over 12 months: a sinking fund that would absorb a repeat. */
  monthlyFund: number;
  topOneOffs: { note: string; amount: number; date: IsoDate }[];
}

/**
 * How much more a month cost than a normal one, and the biggest off-budget
 * items behind it. Compared with the median of the months before it.
 */
export function seasonalLoad(
  budget: BudgetState,
  movements: Movement[],
  month: Month,
): SeasonalLoad | null {
  const prior = baseline(budget, movements, `${month}-01`);
  if (prior.months.length < 3) return null;
  const actual = cashFlowSeries(budget, month, month, movements)[0];
  if (!actual || !actual.hasData) return null;
  const excess = roundMoney(actual.totalOut - prior.spending);
  const topOneOffs = movements
    .filter((m) => m.type === "expense" && m.date.startsWith(month))
    .map((m) => ({ note: m.note?.trim() || "Unlabelled", amount: m.amount, date: m.date }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);
  return {
    month,
    actual: actual.totalOut,
    typical: prior.spending,
    excess,
    monthlyFund: excess > 0 ? roundMoney(excess / 12) : 0,
    topOneOffs,
  };
}
