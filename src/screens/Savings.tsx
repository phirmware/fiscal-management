import { useMemo, useState } from "react";
import { computeMonth } from "../engine.js";
import { useBudgetView } from "../app/effectiveBudget.js";
import { MILESTONES } from "../app/plan.js";
import { RESEARCH } from "../app/research.js";
import {
  isSavingsAccount,
  monthsToTarget,
  savedByAccount,
  savedInMonth,
  savedSeries,
  savingsTrend,
  wealthTrackedFrom,
} from "../app/saved.js";
import { useAppStore } from "../app/store.js";
import { formatGBP } from "../app/utils/money.js";
import { addMonths, monthLabel, todayIso } from "../app/utils/month.js";
import { KIND_META, accountViews, healthReport, monthEnd } from "../app/wealth.js";
import { AnimatedGBP } from "../components/AnimatedNumber.js";
import { SavingsTrendChart } from "../components/SavingsTrendChart.js";

function duration(months: number): string {
  if (months <= 0) return "now";
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"}`;
  const years = months / 12;
  return `${years < 10 ? years.toFixed(1).replace(/\.0$/, "") : Math.round(years)} years`;
}

/**
 * Savings live in Wealth accounts: anything tagged "counts as savings". This
 * screen reads balances and transfers from there and projects forward at the
 * pace you've actually been saving.
 */
export function SavingsScreen() {
  const { effective } = useBudgetView();
  const wealth = useAppStore((s) => s.wealth);
  const month = useAppStore((s) => s.ui.selectedMonth);
  const setSelectedScreen = useAppStore((s) => s.setSelectedScreen);
  const today = todayIso();
  const asOf = monthEnd(month) < today ? monthEnd(month) : today;

  const [trendRange, setTrendRange] = useState<6 | 12 | 24>(12);
  const trendFrom = addMonths(month, -(trendRange - 1));
  const trend = useMemo(() => savingsTrend(wealth, trendFrom, month), [wealth, trendFrom, month]);

  const income = useMemo(() => computeMonth(effective, month).income, [effective, month]);
  const thisMonth = useMemo(() => savedInMonth(wealth, month), [wealth, month]);
  const perAccount = useMemo(() => savedByAccount(wealth, month), [wealth, month]);

  const views = useMemo(
    () =>
      accountViews(wealth, asOf, today, effective.transactions).filter(
        (v) => !v.account.archived && isSavingsAccount(v.account),
      ),
    [wealth, asOf, today, effective.transactions],
  );
  const held = views.reduce((s, v) => s + (v.balance ?? 0), 0);

  // Pace: average net saved over the last six months the app could see, not counting the one in progress.
  const pace = useMemo(() => {
    const from = wealthTrackedFrom(wealth);
    if (!from) return null;
    const window = savedSeries(wealth, addMonths(month, -6), addMonths(month, -1)).filter((m) => m.month >= from);
    if (window.length === 0) return null;
    return { perMonth: window.reduce((s, m) => s + m.net, 0) / window.length, months: window.length };
  }, [wealth, month]);

  const health = useMemo(
    () => (views.length > 0 ? healthReport({ wealth, budget: effective, month, today }) : null),
    [views.length, wealth, effective, month, today],
  );
  const target = wealth.profile.emergencyMonthsTarget || 6;
  const emergency =
    health && health.monthlyEssentials > 0
      ? {
          months: health.emergencyFund / health.monthlyEssentials,
          goal: health.monthlyEssentials * target,
          fund: health.emergencyFund,
        }
      : null;
  const nextMilestone = MILESTONES.find((m) => m > held) ?? null;
  const guide = RESEARCH.ruleOfThumb.savingsRate;
  const rate = income > 0 ? thisMonth.movedIn / income : null;

  if (views.length === 0) {
    return (
      <div className="card p-6 text-center rise" style={{ "--rise-i": 0 } as React.CSSProperties}>
        <h2 className="section-title">No savings accounts yet</h2>
        <p className="mt-2 text-[13px] text-ink-soft leading-snug text-pretty">
          Add your savings, ISAs, investments or pension in Wealth, or switch on "Counts as savings" for an existing
          account. Transfers into them count as saved, and that money stops showing as unassigned in your budget.
        </p>
        <button type="button" className="btn-primary mt-4" onClick={() => setSelectedScreen("wealth")}>
          Go to Wealth
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="card-hero p-6 rise" style={{ "--rise-i": 0 } as React.CSSProperties}>
        <span className="section-eyebrow">In savings</span>
        <div className="mt-2">
          <h2 className="text-display-xl text-balance-gradient stat-num">
            <AnimatedGBP value={held} />
          </h2>
        </div>
        <p className="mt-1 text-[12px] text-ink-muted">
          Across {views.length} {views.length === 1 ? "account" : "accounts"} you count as savings
        </p>
        <dl className="mt-5 pt-4 border-t border-surface-border grid grid-cols-3 gap-3">
          <div className="min-w-0">
            <dt className="section-eyebrow text-ink-muted truncate">Moved in</dt>
            <dd className="mt-1.5 text-[18px] font-semibold stat-num text-status-ok">
              <AnimatedGBP value={thisMonth.movedIn} />
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="section-eyebrow text-ink-muted truncate">Taken out</dt>
            <dd className="mt-1.5 text-[18px] font-semibold stat-num text-ink">
              <AnimatedGBP value={thisMonth.withdrawn} />
            </dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="section-eyebrow text-ink-muted truncate">Of income</dt>
            <dd className="mt-1.5 text-[18px] font-semibold stat-num text-ink">
              {rate === null ? "—" : `${Math.round(rate * 100)}%`}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-[11px] text-ink-muted leading-snug">
          {monthLabel(month)}. Transfers count toward the budget month of the pay that came before them.
        </p>
      </section>

      <section className="px-1 rise" style={{ "--rise-i": 1 } as React.CSSProperties}>
        <div className="section-row mb-4">
          <div>
            <h2 className="section-title">Estimates</h2>
            <p className="section-sub">
              {pace
                ? `At your pace of ${formatGBP(pace.perMonth)}/mo (last ${pace.months} ${pace.months === 1 ? "month" : "months"}), before interest or growth.`
                : "Log a month of transfers to see projections."}
            </p>
          </div>
        </div>
        <ul role="list" className="flex flex-col gap-2.5">
          {emergency && (
            <li className="card p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[14px] font-semibold text-ink">Emergency fund</span>
                <span className="text-[14px] font-semibold stat-num text-ink">
                  {emergency.months >= 10 ? Math.round(emergency.months) : emergency.months.toFixed(1)} months
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/[0.08]">
                <div
                  className="h-full rounded-full bg-status-ok bar-anim"
                  style={{ width: `${Math.min(100, (emergency.months / target) * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-[12px]/5 text-ink-muted text-pretty">
                {formatGBP(emergency.fund)} covers {formatGBP(health!.monthlyEssentials)}/mo of essentials. Target{" "}
                {target} months ({formatGBP(emergency.goal)})
                {emergency.fund >= emergency.goal
                  ? ": reached."
                  : (() => {
                      const n = pace ? monthsToTarget(emergency.fund, emergency.goal, pace.perMonth) : null;
                      return n === null ? "." : `: about ${duration(n)} away at your pace.`;
                    })()}
              </p>
            </li>
          )}
          {pace && pace.perMonth > 0 && (
            <li className="card p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[14px] font-semibold text-ink">In a year</span>
                <span className="text-[14px] font-semibold stat-num text-ink">{formatGBP(held + pace.perMonth * 12)}</span>
              </div>
              <p className="mt-1 text-[12px]/5 text-ink-muted">
                +{formatGBP(pace.perMonth * 12)} on today's {formatGBP(held)}
                {nextMilestone !== null && (
                  <>
                    {" "}
                    · {formatGBP(nextMilestone)} in about{" "}
                    {duration(monthsToTarget(held, nextMilestone, pace.perMonth) ?? 0)}
                  </>
                )}
              </p>
            </li>
          )}
          {income > 0 && (
            <li className="card p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[14px] font-semibold text-ink">{Math.round(guide * 100)}% of income</span>
                <span className="text-[14px] font-semibold stat-num text-ink">{formatGBP(income * guide)}</span>
              </div>
              <p className="mt-1 text-[12px]/5 text-ink-muted">
                {thisMonth.movedIn >= income * guide
                  ? `Met for ${monthLabel(month)}.`
                  : `${formatGBP(income * guide - thisMonth.movedIn)} more would hit it for ${monthLabel(month)}.`}{" "}
                A rule of thumb, not a proven optimum.
              </p>
            </li>
          )}
        </ul>
      </section>

      <section className="px-1 rise" style={{ "--rise-i": 2 } as React.CSSProperties}>
        <div className="section-row mb-4">
          <h2 className="section-title">Savings accounts</h2>
          <button
            type="button"
            className="text-[12px] font-medium text-accent hover:underline underline-offset-2"
            onClick={() => setSelectedScreen("wealth")}
          >
            Manage in Wealth →
          </button>
        </div>
        <ul role="list" className="flex flex-col gap-2.5">
          {views
            .slice()
            .sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0))
            .map((v) => {
              const moved = perAccount.get(v.account.id) ?? 0;
              return (
                <li key={v.account.id} className="card p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold tracking-tight text-ink truncate">{v.account.name}</p>
                      <p className="text-[11px] text-ink-muted truncate">
                        {KIND_META[v.account.kind].label}
                        {v.account.emergencyFund && " · Emergency fund"}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[15px] font-semibold stat-num text-ink">
                        {v.balance === null ? "—" : formatGBP(v.balance)}
                      </p>
                      {moved !== 0 && (
                        <p className={`text-[11px] stat-num ${moved > 0 ? "text-status-ok" : "text-status-warn"}`}>
                          {moved > 0 ? "+" : "−"}
                          {formatGBP(Math.abs(moved))} this month
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
        </ul>
      </section>

      <section className="px-1 rise" style={{ "--rise-i": 3 } as React.CSSProperties}>
        <div className="section-row mb-4">
          <div>
            <h2 className="section-title">Trend</h2>
            <p className="section-sub">
              {monthLabel(trendFrom)} – {monthLabel(month)}
            </p>
          </div>
          <div className="flex gap-1 p-1 rounded-xl bg-surface-sunken border border-surface-border/60">
            {([6, 12, 24] as const).map((n) => {
              const active = trendRange === n;
              return (
                <button
                  key={n}
                  type="button"
                  className={`text-[12px] px-2.5 py-1 rounded-lg transition font-semibold focus-ring ${
                    active ? "pill-active" : "text-ink-muted hover:text-ink"
                  }`}
                  onClick={() => setTrendRange(n)}
                  aria-pressed={active}
                >
                  {n}m
                </button>
              );
            })}
          </div>
        </div>
        <div className="card p-4">
          <SavingsTrendChart points={trend} />
          <p className="text-[11px] text-ink-muted mt-2 leading-snug px-2">
            Bars: net moved into savings each month. Line: running total since you started logging transfers.
          </p>
        </div>
      </section>
    </div>
  );
}
