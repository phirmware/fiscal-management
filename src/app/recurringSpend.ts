import type { Category, IsoDate, Transaction } from "../types.js";

export type Cadence = "weekly" | "fortnightly" | "monthly" | "annual";

export interface RecurringSpend {
  /** Normalised note — the grouping key. */
  key: string;
  /** How the note was most often written. */
  label: string;
  categoryId: string;
  count: number;
  /** Distinct calendar months it appeared in. */
  months: number;
  /** Median amount of one payment. */
  amount: number;
  cadence: Cadence;
  perMonth: number;
  perYear: number;
  firstDate: IsoDate;
  lastDate: IsoDate;
  /** Paid recently enough that it's probably still running. */
  active: boolean;
}

export interface RepeatSpend {
  key: string;
  label: string;
  categoryId: string;
  count: number;
  total: number;
  average: number;
  median: number;
  /** Total spread over the months between first and last purchase (inclusive). */
  perMonth: number;
}

interface Group {
  key: string;
  labels: Map<string, number>;
  categories: Map<string, number>;
  txns: Transaction[];
}

const PERIOD_DAYS: Record<Cadence, number> = { weekly: 7, fortnightly: 14, monthly: 30.4, annual: 365 };
const PER_YEAR: Record<Cadence, number> = { weekly: 52, fortnightly: 26, monthly: 12, annual: 1 };

export function normaliseNote(note: string | undefined): string {
  return (note ?? "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dayNumber(iso: IsoDate): number {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function topKey(map: Map<string, number>): string {
  let best = "";
  let bestN = -1;
  for (const [k, n] of map) {
    if (n > bestN) {
      best = k;
      bestN = n;
    }
  }
  return best;
}

function group(transactions: Transaction[], categories: Category[]): Group[] {
  const savingsIds = new Set(categories.filter((c) => c.group === "Savings").map((c) => c.id));
  const groups = new Map<string, Group>();
  for (const t of transactions) {
    if (savingsIds.has(t.categoryId) || !(t.amount > 0)) continue;
    const key = normaliseNote(t.note);
    if (key.length < 3) continue;
    let g = groups.get(key);
    if (!g) {
      g = { key, labels: new Map(), categories: new Map(), txns: [] };
      groups.set(key, g);
    }
    const label = (t.note ?? "").trim();
    g.labels.set(label, (g.labels.get(label) ?? 0) + 1);
    g.categories.set(t.categoryId, (g.categories.get(t.categoryId) ?? 0) + 1);
    g.txns.push(t);
  }
  for (const g of groups.values()) g.txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return [...groups.values()];
}

function cadenceFor(gaps: number[], count: number, months: number): Cadence | null {
  const gap = median(gaps);
  if (count >= 4 && gap >= 5 && gap <= 9) return "weekly";
  if (count >= 4 && gap >= 12 && gap <= 16) return "fortnightly";
  if (count >= 3 && months >= 3 && gap >= 26 && gap <= 35) return "monthly";
  if (count >= 2 && gap >= 340 && gap <= 390) return "annual";
  return null;
}

/**
 * Payments that look like subscriptions or standing orders: the same note,
 * a steady gap and (near) the same amount. Detection is by what you typed in
 * the note, so it only finds what you've labelled consistently.
 */
export function detectRecurringSpend(
  transactions: Transaction[],
  categories: Category[],
  today: IsoDate,
): RecurringSpend[] {
  const out: RecurringSpend[] = [];
  const todayN = dayNumber(today);
  for (const g of group(transactions, categories)) {
    const n = g.txns.length;
    if (n < 2) continue;
    const amounts = g.txns.map((t) => t.amount);
    const med = median(amounts);
    // A fixed payment: every instance within 10% of the median.
    if (!amounts.every((a) => Math.abs(a - med) <= med * 0.1)) continue;
    const days = g.txns.map((t) => dayNumber(t.date));
    const gaps = days.slice(1).map((d, i) => d - days[i]!);
    const months = new Set(g.txns.map((t) => t.date.slice(0, 7))).size;
    const cadence = cadenceFor(gaps, n, months);
    if (!cadence) continue;
    const last = g.txns[n - 1]!.date;
    const perYear = round2(med * PER_YEAR[cadence]);
    out.push({
      key: g.key,
      label: topKey(g.labels),
      categoryId: topKey(g.categories),
      count: n,
      months,
      amount: round2(med),
      cadence,
      perMonth: round2(perYear / 12),
      perYear,
      firstDate: g.txns[0]!.date,
      lastDate: last,
      active: todayN - dayNumber(last) <= PERIOD_DAYS[cadence] * 1.6,
    });
  }
  return out.sort((a, b) => b.perYear - a.perYear);
}

/**
 * Things you keep buying at varying amounts (rides, takeaways, parking):
 * not subscriptions, but together they add up. Excludes anything already
 * detected as a fixed recurring payment.
 */
export function detectRepeatSpends(
  transactions: Transaction[],
  categories: Category[],
  recurring: RecurringSpend[],
  minCount = 5,
): RepeatSpend[] {
  const fixed = new Set(recurring.map((r) => r.key));
  const out: RepeatSpend[] = [];
  for (const g of group(transactions, categories)) {
    if (fixed.has(g.key) || g.txns.length < minCount) continue;
    const amounts = g.txns.map((t) => t.amount);
    const total = round2(amounts.reduce((s, a) => s + a, 0));
    const first = g.txns[0]!.date.slice(0, 7);
    const last = g.txns[g.txns.length - 1]!.date.slice(0, 7);
    const span = (Number(last.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(last.slice(5)) - Number(first.slice(5)) + 1;
    out.push({
      key: g.key,
      label: topKey(g.labels),
      categoryId: topKey(g.categories),
      count: g.txns.length,
      total,
      average: round2(total / g.txns.length),
      median: round2(median(amounts)),
      perMonth: round2(total / Math.max(1, span)),
    });
  }
  return out.sort((a, b) => b.total - a.total);
}
