import { useState } from "react";
import type { WealthGrowth } from "../app/wealth.js";
import { formatGBP, formatGBPShort } from "../app/utils/money.js";
import { monthLabel, shortMonthLabel } from "../app/utils/month.js";

export type GrowthWindow = 6 | 12 | 0;
const WINDOWS: GrowthWindow[] = [6, 12, 0];

/** Fewer month-on-month changes than this and compounding them says nothing reliable. */
const MIN_PROJECTION_INTERVALS = 6;

function formatPct(fraction: number, digits = 1): string {
  const v = fraction * 100;
  const abs = Math.abs(v);
  const shown = abs >= 100 ? Math.round(abs).toLocaleString("en-GB") : abs.toFixed(digits);
  if (Number(shown.replace(/,/g, "")) === 0) return `${(0).toFixed(digits)}%`;
  return `${v > 0 ? "+" : "−"}${shown}%`;
}

function signedGBP(n: number, short = false): string {
  const body = short ? formatGBPShort(Math.abs(n)) : formatGBP(Math.abs(n)).replace(/\.00$/, "");
  return (n > 0 ? "+" : n < 0 ? "−" : "") + body;
}

function money(n: number): string {
  return (n < 0 ? "−" : "") + formatGBP(Math.round(Math.abs(n))).replace(/\.00$/, "");
}

const tone = (n: number | null) => (n === null || n === 0 ? "text-ink" : n > 0 ? "text-status-ok" : "text-status-over");

/**
 * How fast net worth is growing month to month, and where it would land if
 * that pace held. Rendering only — the numbers come from `wealthGrowth`.
 */
export function WealthGrowthPanel({
  growth,
  window,
  onWindowChange,
}: {
  growth: WealthGrowth | null;
  window: GrowthWindow;
  onWindowChange: (w: GrowthWindow) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="section-title">Growth rate</h2>
        <p className="section-sub">
          How fast your net worth is growing, and where it’s heading.
        </p>
      </div>
      {growth && (
        <div className="seg grid-cols-3 shrink-0" role="radiogroup" aria-label="Growth window">
          {WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={window === w}
              onClick={() => {
                setPicked(null);
                onWindowChange(w);
              }}
              className="seg-btn px-3 !py-1.5 text-[12px]"
            >
              {w === 0 ? "All" : `${w}m`}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (!growth) {
    return (
      <section className="dashboard-band">
        {header}
        <p className="mt-4 rounded-2xl bg-surface-sunken/70 px-4 py-3 text-sm/5 text-ink-soft text-pretty">
          Update your balances in at least two different months and your growth rate and projections will show up
          here.
        </p>
      </section>
    );
  }

  const changes = growth.months.slice(1);
  const selected = changes.find((m) => m.month === picked) ?? changes[changes.length - 1]!;
  const span = `${growth.intervals} month${growth.intervals === 1 ? "" : "s"}`;
  const since = `Since ${shortMonthLabel(growth.months[0]!.month).replace(/ (\d\d)(\d\d)$/, " ’$2")}`;
  const byRate = growth.method === "rate";
  const valueOf = (m: (typeof changes)[number]) => (byRate ? (m.pct ?? 0) : (m.change ?? 0));
  const maxPos = Math.max(0, ...changes.map(valueOf));
  const maxNeg = Math.max(0, ...changes.map((m) => -valueOf(m)));
  // Split the chart height between gains and losses in proportion, so both share one scale.
  const posShare = maxPos + maxNeg > 0 ? maxPos / (maxPos + maxNeg) : 1;
  const showEvery = Math.max(1, Math.ceil(changes.length / 6));

  const stats: { label: string; value: string; sub: string; n: number | null }[] = byRate
    ? [
        {
          label: "Per month",
          value: formatPct(growth.monthlyPct!, 2),
          sub: `${signedGBP(growth.avgMonthlyChange, true)} avg`,
          n: growth.monthlyPct,
        },
        { label: "Per year", value: formatPct(growth.annualPct!), sub: "Annualised", n: growth.annualPct },
        {
          label: since,
          value: formatPct(growth.totalPct!),
          sub: `${signedGBP(growth.totalChange, true)} total`,
          n: growth.totalPct,
        },
      ]
    : [
        {
          label: "Per month",
          value: signedGBP(growth.avgMonthlyChange, true),
          sub: "On average",
          n: growth.avgMonthlyChange,
        },
        {
          label: "Per year",
          value: signedGBP(growth.avgMonthlyChange * 12, true),
          sub: "Annualised",
          n: growth.avgMonthlyChange,
        },
        { label: since, value: signedGBP(growth.totalChange, true), sub: `In ${span}`, n: growth.totalChange },
      ];

  return (
    <section className="dashboard-band">
      {header}

      <div className="@container mt-5">
        <dl className="grid grid-cols-3">
          {stats.map((s, i) => (
            <div
              key={s.label}
              className={`min-w-0 ${i === 0 ? "pr-3 @md:pr-5" : "border-l border-ink/10 pl-3 @md:pl-5"} ${
                i === 1 ? "pr-3 @md:pr-5" : ""
              }`}
            >
              <dt className="truncate text-[13px] font-medium text-ink-muted">{s.label}</dt>
              <dd className={`mt-1 truncate text-xl font-semibold tracking-tight stat-num @md:text-2xl ${tone(s.n)}`}>
                {s.value}
              </dd>
              <dd className="mt-0.5 truncate text-[13px] text-ink-muted stat-num">{s.sub}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-6">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[13px] font-medium text-ink-muted">{monthLabel(selected.month)}</p>
          <p className="text-[13px] stat-num text-ink-soft">
            <span className={`font-semibold ${tone(selected.change)}`}>
              {selected.pct !== null ? formatPct(selected.pct) : "—"}
            </span>
            {selected.change !== null && <span className="text-ink-muted"> · {signedGBP(selected.change)}</span>}
          </p>
        </div>
        <div
          className="mt-2 flex h-28 items-stretch gap-1"
          role="group"
          aria-label="Month-on-month growth. Choose a month to see its change."
        >
          {changes.map((m) => {
            const v = valueOf(m);
            const active = m.month === selected.month;
            const bar = `block w-full bg-current ${active ? "" : "opacity-50 group-hover:opacity-75"}`;
            return (
              <button
                key={m.month}
                type="button"
                onClick={() => setPicked(m.month)}
                aria-pressed={active}
                aria-label={`${monthLabel(m.month)}: ${m.pct !== null ? formatPct(m.pct) : "no rate"}${
                  m.change !== null ? `, ${signedGBP(m.change)}` : ""
                }`}
                className={`group flex min-w-0 flex-1 flex-col rounded-md focus-ring ${active ? "bg-ink/5" : ""}`}
              >
                {maxPos > 0 && (
                  <span className="flex flex-col justify-end text-status-ok" style={{ flexGrow: posShare }}>
                    {v > 0 && <span className={`${bar} rounded-t-[4px]`} style={{ height: `max(2px, ${(v / maxPos) * 100}%)` }} />}
                  </span>
                )}
                {maxPos > 0 && maxNeg > 0 && <span className="h-px w-full shrink-0 bg-ink/20" aria-hidden="true" />}
                {maxNeg > 0 && (
                  <span className="flex flex-col justify-start text-status-over" style={{ flexGrow: 1 - posShare }}>
                    {v < 0 && <span className={`${bar} rounded-b-[4px]`} style={{ height: `max(2px, ${(-v / maxNeg) * 100}%)` }} />}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-1" aria-hidden="true">
          {changes.map((m, i) => (
            <span
              key={m.month}
              className={`min-w-0 flex-1 truncate text-center text-[10px] ${
                m.month === selected.month ? "font-semibold text-ink" : "text-ink-muted"
              }`}
            >
              {i % showEvery === 0 || i === changes.length - 1 ? shortMonthLabel(m.month).split(" ")[0] : ""}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-6 border-t border-ink/10 pt-5">
        <h3 className="text-[15px] font-semibold text-ink">If this pace holds</h3>
        {growth.intervals < MIN_PROJECTION_INTERVALS ? (
          <p className="mt-2 rounded-2xl bg-surface-sunken/70 px-4 py-3 text-sm/5 text-ink-soft text-pretty">
            {growth.intervals} month{growth.intervals === 1 ? "" : "s"} of change is too little to extrapolate: a
            couple of good months would compound into a number that means nothing. This appears after{" "}
            {MIN_PROJECTION_INTERVALS} months of check-ins. For a projection built on your spending, savings and
            long-run market returns, see the Plan tab.
          </p>
        ) : (
          <>
        <p className="section-sub">
          {byRate
            ? `From ${money(growth.current)} in ${monthLabel(growth.months[growth.months.length - 1]!.month)}, growing ${formatPct(growth.monthlyPct!, 2)} a month.`
            : `From ${money(growth.current)} in ${monthLabel(growth.months[growth.months.length - 1]!.month)}, changing by ${signedGBP(growth.avgMonthlyChange)} a month.`}
        </p>
        <div className="@container mt-3">
          <ul role="list" className="grid grid-cols-1 @2xl:grid-cols-4">
            {growth.projections.map((p, i) => {
              const gain = p.value - growth.current;
              return (
                <li
                  key={p.years}
                  className={`flex items-baseline justify-between gap-3 py-3 @2xl:flex-col @2xl:items-start @2xl:justify-start @2xl:gap-1 @2xl:py-1 ${
                    i === 0 ? "pt-0 @2xl:pr-5" : "border-t border-ink/10 @2xl:border-l @2xl:border-t-0 @2xl:px-5"
                  } ${i === growth.projections.length - 1 ? "pb-0 @2xl:pr-0" : ""}`}
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium text-ink sm:text-sm">
                      In {p.years} year{p.years === 1 ? "" : "s"}
                    </p>
                    <p className="text-[13px] text-ink-muted">{monthLabel(p.month)}</p>
                  </div>
                  <div className="text-right @2xl:text-left">
                    <p className="text-[15px] font-semibold text-ink stat-num sm:text-sm @2xl:text-lg">{money(p.value)}</p>
                    <p className={`text-[13px] stat-num ${tone(gain)}`}>{signedGBP(gain, true)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
          </>
        )}
      </div>

      <p className="mt-4 text-[12px]/4 text-ink-muted text-pretty">
        Growth includes money you pay in and debt you pay off, not just investment returns. Accounts are only
        compared with themselves, so adding a new one doesn’t count as growth.
        {growth.excludesCurrentMonth && " This month is left out until you update a balance."} A projection, not a
        promise.
      </p>
    </section>
  );
}
