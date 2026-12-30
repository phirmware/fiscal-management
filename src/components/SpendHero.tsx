import type { MonthBreakdown } from "../app/derived.js";
import { currentMonth } from "../app/state.js";
import { formatGBP, roundMoney } from "../app/utils/money.js";
import { monthLabel, todayIso } from "../app/utils/month.js";
import type { Month } from "../types.js";
import { AnimatedGBP } from "./AnimatedNumber.js";
import { InfoButton } from "./Explain.js";
import { explainLeftThisMonth, explainLeftToSpend } from "./explanations.js";

export interface SpendStatus {
  /** Needs + Wants budget plus or minus what's carried in. */
  reference: number;
  usedFraction: number;
  key: "over" | "full" | "close" | "ok";
  cssVar: string;
  label: string;
}

/** Shared by Home and Budget so "left to spend" reads the same everywhere. */
export function spendStatus(b: MonthBreakdown): SpendStatus {
  const reference = roundMoney(b.spendingBudget + b.spendingCarry);
  const usedFraction = reference > 0 ? b.spendingSpent / reference : b.spendingSpent > 0 ? 1.1 : 0;
  const key = b.leftToSpend < 0 ? "over" : usedFraction >= 1 ? "full" : usedFraction >= 0.75 ? "close" : "ok";
  const meta = {
    over: { cssVar: "--c-status-over", label: "Over budget" },
    full: { cssVar: "--c-status-full", label: "Fully used" },
    close: { cssVar: "--c-status-warn", label: "Running low" },
    ok: { cssVar: "--c-status-ok", label: "On track" },
  }[key];
  return { reference, usedFraction, key, ...meta };
}

/** Pot surplus carried in (≥ 0) and unpaid overspend carried in (≥ 0), kept apart rather than netted. */
export function carryParts(b: MonthBreakdown): { surplus: number; debt: number } {
  return { surplus: roundMoney(b.spendingCarry - b.spendingDebtCarry), debt: roundMoney(-b.spendingDebtCarry) };
}

/** Days left in `month` including today, or null when it isn't the month in progress. */
export function daysLeftIn(month: Month, today = todayIso()): number | null {
  if (month !== currentMonth()) return null;
  const [y, m] = month.split("-").map(Number) as [number, number];
  const dim = new Date(y, m, 0).getDate();
  return dim - Number(today.slice(8, 10)) + 1;
}

export function StatusPill({ status }: { status: Pick<SpendStatus, "cssVar" | "label"> }) {
  return (
    <span
      className="pill shrink-0 gap-1.5 whitespace-nowrap px-2.5 py-1"
      style={{ background: `rgb(var(${status.cssVar}) / 0.14)`, color: `rgb(var(${status.cssVar}))` }}
    >
      <span className="size-1.5 rounded-full" style={{ background: `rgb(var(${status.cssVar}))` }} aria-hidden="true" />
      {status.label}
    </span>
  );
}

export function SpendHero({
  month,
  breakdown,
  incomeSet,
  onSetIncome,
  onPlan,
}: {
  month: Month;
  breakdown: MonthBreakdown;
  incomeSet: boolean;
  onSetIncome: () => void;
  onPlan: () => void;
}) {
  const { leftToSpend, spendingBudget, spendingSpent } = breakdown;
  const name = monthLabel(month).split(" ")[0];

  if (spendingBudget <= 0 && spendingSpent <= 0) {
    return (
      <section className="card-hero p-6 sm:p-7">
        <p className="section-eyebrow">{monthLabel(month)}</p>
        <h2 className="mt-3 font-display text-[2.5rem]/[1.05] tracking-tight text-ink text-balance">
          Give {name} a plan.
        </h2>
        <p className="mt-2 max-w-prose text-[15px]/6 text-ink-soft text-pretty">
          {incomeSet
            ? "Income is in. Set budgets for Needs and Wants to see what's left to spend."
            : "Start with what you'll take home this month, then give every pound a job."}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {!incomeSet && (
            <button type="button" className="btn-accent" onClick={onSetIncome}>
              Add income
            </button>
          )}
          <button type="button" className={incomeSet ? "btn-accent" : "btn-secondary"} onClick={onPlan}>
            Set budgets
          </button>
        </div>
      </section>
    );
  }

  const status = spendStatus(breakdown);
  const fillPct = Math.min(100, Math.max(0, status.usedFraction * 100));
  const daysLeft = daysLeftIn(month);
  const perDay = daysLeft && leftToSpend > 0 ? leftToSpend / daysLeft : null;
  const isOver = status.key === "over";
  const carry = carryParts(breakdown);

  return (
    <section className="card-hero p-6 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <p className="section-eyebrow">Left to spend in {name}</p>
          <InfoButton explain={() => explainLeftToSpend(breakdown, month, name ?? "")} />
        </div>
        <StatusPill status={status} />
      </div>
      <p className={`mt-3 text-display-xl stat-num sm:text-display-2xl ${isOver ? "text-status-over" : "text-ink"}`}>
        <AnimatedGBP value={leftToSpend} />
      </p>
      <p className="mt-2 text-[14px]/5 text-ink-muted stat-num">
        of {formatGBP(status.reference)}
        {daysLeft !== null && (
          <>
            {" "}
            · {daysLeft} {daysLeft === 1 ? "day" : "days"} left
            {perDay !== null && <> · about {formatGBP(perDay)} a day</>}
          </>
        )}
      </p>

      {breakdown.leftThisMonth !== leftToSpend && (
        <div className="mt-3 flex items-center gap-2 text-[14px]/5 stat-num">
          <span
            className="grid size-6 shrink-0 place-items-center rounded-full bg-ink/[0.06] text-ink-soft"
            aria-hidden="true"
          >
            <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
              <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
              <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
              <circle cx="8" cy="10" r="1" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <span className="text-ink-muted">From {name}'s budget alone</span>
          <span className={`font-semibold ${breakdown.leftThisMonth < 0 ? "text-status-over" : "text-ink"}`}>
            {breakdown.leftThisMonth < 0 ? "−" : ""}
            {formatGBP(Math.abs(breakdown.leftThisMonth))}
          </span>
          <InfoButton explain={() => explainLeftThisMonth(breakdown, name ?? "")} />
        </div>
      )}

      <div className="mt-5 h-2 overflow-hidden rounded-full bg-ink/[0.08]">
        <div
          className="h-full rounded-full bar-anim transition-[width] duration-500 ease-out"
          style={{ width: `${fillPct}%`, background: `rgb(var(${status.cssVar}))` }}
          role="img"
          aria-label={`${Math.round(fillPct)}% of the spending budget used`}
        />
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-3 text-[13px] text-ink-muted stat-num">
        <span>
          <span className="font-semibold text-ink">{formatGBP(spendingSpent)}</span> spent on Needs + Wants
        </span>
        <span>{Math.round(Math.min(999, status.usedFraction * 100))}% used</span>
      </div>
      {(carry.surplus > 0 || carry.debt > 0) && (
        <p className="mt-3 border-t border-ink/[0.07] pt-3 text-[12px]/5 text-ink-muted stat-num text-pretty">
          {formatGBP(spendingBudget)} budgeted
          {carry.surplus > 0 && (
            <>
              {" "}+ <span className="font-semibold text-ink">{formatGBP(carry.surplus)}</span> carried in from Pots
            </>
          )}
          {carry.debt > 0 && (
            <>
              {" "}− <span className="font-semibold text-status-over">{formatGBP(carry.debt)}</span> unpaid overspend from
              earlier months
            </>
          )}
        </p>
      )}
    </section>
  );
}
