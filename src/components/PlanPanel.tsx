import { useMemo, useState } from "react";
import { useBudgetView } from "../app/effectiveBudget.js";
import {
  SCENARIOS,
  buildPlan,
  habits,
  milestoneEtas,
  reconcile,
  seasonalLoad,
  simulateFi,
} from "../app/plan.js";
import { RESEARCH, RESEARCH_SOURCES } from "../app/research.js";
import { useAppStore } from "../app/store.js";
import { formatGBP, parseMoneyInput } from "../app/utils/money.js";
import { addMonths, monthLabel, shortMonthLabel, todayIso } from "../app/utils/month.js";

const gbp0 = (n: number) => (n < 0 ? "−" : "") + formatGBP(Math.round(Math.abs(n))).replace(/\.00$/, "");
const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + formatGBP(Math.round(Math.abs(n))).replace(/\.00$/, "");
const pct = (n: number) => `${Math.round(n * 100)}%`;

function span(months: number | null): string {
  if (months === null) return "60+ years";
  if (months === 0) return "Now";
  if (months < 12) return `${months} month${months === 1 ? "" : "s"}`;
  return `${(months / 12).toFixed(1)} years`;
}

function yearOf(today: string, months: number | null): string {
  if (months === null) return "";
  return String(Number(today.slice(0, 4)) + Math.floor((Number(today.slice(5, 7)) - 1 + months) / 12));
}

function ConfidenceBadge({ level, months }: { level: "low" | "medium" | "high"; months: number }) {
  const tone =
    level === "high" ? "bg-status-ok/15 text-status-ok" : level === "medium" ? "bg-status-info/15 text-status-info" : "bg-status-warn/15 text-status-warn";
  return (
    <span className={`pill ${tone}`}>
      {level === "high" ? "Solid data" : level === "medium" ? "Fair data" : "Early days"} · {months} month{months === 1 ? "" : "s"}
    </span>
  );
}

/** Where you're heading and whether the habits behind it are holding. Numbers come from `app/plan.ts`. */
export function PlanPanel() {
  const wealth = useAppStore((s) => s.wealth);
  const setScreen = useAppStore((s) => s.setSelectedScreen);
  const { effective } = useBudgetView();
  const today = todayIso();
  const thisMonth = today.slice(0, 7);

  const [investInput, setInvestInput] = useState("");
  const [rateId, setRateId] = useState<"bengen" | "uk">("bengen");
  const [sourcesOpen, setSourcesOpen] = useState(false);

  const override = parseMoneyInput(investInput);
  const withdrawalRate = rateId === "bengen" ? RESEARCH.withdrawal.bengen.value : RESEARCH.withdrawal.ukWorstCase.value;

  const plan = useMemo(
    () =>
      buildPlan(
        { budget: effective, wealth, today },
        { withdrawalRate, ...(override !== null ? { monthlyContribution: override } : {}) },
      ),
    [effective, wealth, today, withdrawalRate, override],
  );
  const mc = useMemo(
    () =>
      simulateFi({
        invested: plan.invested,
        monthlyContribution: plan.contribution,
        annualSpend: plan.annualSpend,
        withdrawalRate,
      }),
    [plan.invested, plan.contribution, plan.annualSpend, withdrawalRate],
  );
  const cautious = SCENARIOS.find((s) => s.id === "cautious")!;
  const milestones = useMemo(
    () =>
      milestoneEtas({
        netWorth: plan.netWorth,
        invested: plan.invested,
        monthlyContribution: plan.contribution,
        realReturn: cautious.realReturn,
      }),
    [plan.netWorth, plan.invested, plan.contribution, cautious.realReturn],
  );
  const habitList = useMemo(() => habits({ budget: effective, wealth, today }), [effective, wealth, today]);
  const recon = useMemo(
    () => reconcile(effective, wealth, addMonths(thisMonth, -5), thisMonth, today),
    [effective, wealth, thisMonth, today],
  );
  const load = useMemo(() => seasonalLoad(effective, wealth.movements, thisMonth), [effective, wealth.movements, thisMonth]);

  if (plan.dataMonths === 0) {
    return (
      <section className="dashboard-band">
        <h2 className="section-title">Plan</h2>
        <p className="mt-3 rounded-2xl bg-surface-sunken/70 px-4 py-3 text-sm/5 text-ink-soft text-pretty">
          Projections need at least one finished month of spending and income. Keep logging and this page will fill in.
        </p>
      </section>
    );
  }

  const upcoming = milestones.filter((m) => !m.reached).slice(0, 3);
  const reachedLast = [...milestones].reverse().find((m) => m.reached);
  const access = plan.access;
  const total = access.cash + access.accessibleInvested + access.pension;
  const years = (y: number | null) => span(y === null ? null : Math.round(y * 12));

  return (
    <div className="flex flex-col gap-6">
      <section className="card-hero p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="section-eyebrow">Financial independence</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">In today's money, after inflation</p>
          </div>
          <ConfidenceBadge level={plan.baseline.confidence} months={plan.dataMonths} />
        </div>
        <h2 className="mt-2 text-display-xl text-balance-gradient stat-num">{pct(plan.progress)}</h2>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-sunken" role="img" aria-label={`${pct(plan.progress)} of the way`}>
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(1, plan.progress * 100)}%` }} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-ink-muted">Invested today</dt>
            <dd className="font-semibold stat-num">{gbp0(plan.invested)}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Pot needed</dt>
            <dd className="font-semibold stat-num">{gbp0(plan.target.standard)}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Typical year's spending</dt>
            <dd className="font-semibold stat-num">{gbp0(plan.annualSpend)}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Withdrawal rate</dt>
            <dd className="font-semibold stat-num">{(withdrawalRate * 100).toFixed(2).replace(/\.?0+$/, "")}%</dd>
          </div>
        </dl>
        <p className="mt-3 text-[12px]/4 text-ink-muted text-pretty">
          Spending is the median of your last {plan.dataMonths} finished months, so a one-off like a December doesn't set
          the bar. Pot needed = yearly spending ÷ withdrawal rate.
        </p>
      </section>

      <section className="dashboard-band">
        <h2 className="section-title">When could you get there?</h2>
        <p className="section-sub">Change the inputs and every number on this page follows.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="plan-invest" className="block text-[13px] font-medium text-ink-muted">
              Invested each month
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true">
                £
              </span>
              <input
                id="plan-invest"
                name="plan-invest"
                type="text"
                inputMode="decimal"
                className="input-base !pl-8 stat-num"
                placeholder={String(Math.max(0, Math.round(plan.baseline.surplus)))}
                value={investInput}
                onChange={(e) => setInvestInput(e.target.value)}
              />
            </div>
            <p className="mt-1 text-[12px] text-ink-muted">
              Blank uses your typical monthly surplus ({gbp0(plan.baseline.surplus)}, median of the last {plan.dataMonths}{" "}
              finished months).
            </p>
          </div>
          <div>
            <span className="block text-[13px] font-medium text-ink-muted">Withdrawal rate</span>
            <div className="seg mt-1 grid-cols-2" role="radiogroup" aria-label="Withdrawal rate">
              {(
                [
                  ["bengen", "4% classic"],
                  ["uk", "3.77% UK cautious"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={rateId === id}
                  onClick={() => setRateId(id)}
                  className="seg-btn !py-2 !text-[12px]"
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-ink-muted">
              4% survived every 30-year US period tested (Bengen 1994). 3.77% is the worst UK case (Pfau 2010).
            </p>
          </div>
        </div>

        <ul role="list" className="mt-5 divide-y divide-ink/10">
          {plan.rows.map(({ scenario, months }) => (
            <li key={scenario.id} className="flex items-baseline justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-ink">
                  {scenario.label}{" "}
                  <span className="text-ink-muted">· {(scenario.realReturn * 100).toFixed(1).replace(/\.0$/, "")}% a year</span>
                </p>
                <p className="text-[12px]/4 text-ink-muted text-pretty">{scenario.basis}</p>
              </div>
              <div className="shrink-0 whitespace-nowrap text-right">
                <p className="text-[15px] font-semibold stat-num">{span(months)}</p>
                {months !== null && months > 0 && (
                  <p className="text-[12px] text-ink-muted stat-num">around {yearOf(today, months)}</p>
                )}
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 rounded-2xl bg-surface-sunken/70 px-4 py-3 text-sm/5 text-ink-soft text-pretty">
          <p className="font-medium text-ink">If markets are bumpy</p>
          <p className="mt-1">
            Across {mc.runs.toLocaleString("en-GB")} simulated futures of 100% world equities (1900–2022 average and
            volatility), a lucky run gets there in {years(mc.fastYears)}, a typical one in {years(mc.medianYears)} and an
            unlucky one in {years(mc.slowYears)}. Chance of arriving within{" "}
            {mc.within.map((w) => `${w.years} years: ${pct(w.probability)}`).join(" · ")}.
          </p>
          <p className="mt-1 text-[12px]/4 text-ink-muted">
            A mixed portfolio of shares and bonds would swing less and grow slower. Past returns don't guarantee future ones.
          </p>
        </div>
      </section>

      <section className="dashboard-band">
        <h2 className="section-title">Next milestones</h2>
        <p className="section-sub">
          Net worth, using the {cautious.label.toLowerCase()} {Math.round(cautious.realReturn * 100)}% scenario.
        </p>
        {reachedLast && <p className="mt-3 text-sm text-ink-soft">Passed {gbp0(reachedLast.target)}.</p>}
        <ul role="list" className="mt-2 divide-y divide-ink/10">
          {upcoming.map((m) => (
            <li key={m.target} className="flex items-baseline justify-between py-3">
              <span className="text-[15px] font-medium stat-num">{gbp0(m.target)}</span>
              <span className="text-sm text-ink-soft stat-num">
                {m.months === null ? "60+ years" : `${span(m.months)} · ${yearOf(today, m.months)}`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="dashboard-band">
        <h2 className="section-title">Where your money sits</h2>
        <div
          className="mt-3 flex h-3 overflow-hidden rounded-full bg-surface-sunken"
          role="img"
          aria-label="Cash, accessible investments and pension"
        >
          {[
            { v: access.cash, c: "bg-asset-cash" },
            { v: access.accessibleInvested, c: "bg-asset-invest" },
            { v: access.pension, c: "bg-asset-pension" },
          ].map((p, i) => (
            <span key={i} className={p.c} style={{ width: `${total > 0 ? (p.v / total) * 100 : 0}%` }} />
          ))}
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-ink-muted">Cash &amp; other</dt>
            <dd className="font-semibold stat-num">{gbp0(access.cash)}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Invested, accessible</dt>
            <dd className="font-semibold stat-num">{gbp0(access.accessibleInvested)}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Pension, locked</dt>
            <dd className="font-semibold stat-num">{gbp0(access.pension)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-[13px]/5 text-ink-soft text-pretty">
          {plan.pensionAge !== null ? (
            <>
              Private pensions open at {plan.pensionAge} for someone born in {wealth.profile.birthYear}
              {plan.pensionAge === 57 ? " (the minimum age rises from 55 to 57 on 6 April 2028)" : ""}. State Pension age is 68 for
              anyone born 1990–95 under current law.
              {access.pensionShare !== null &&
                ` ${pct(access.pensionShare)} of what you've invested is in a pension, so retiring early needs the accessible part to carry you until then.`}
            </>
          ) : (
            <>
              {access.pensionShare !== null &&
                `${pct(access.pensionShare)} of what you've invested is in a pension, which can't be touched until the minimum pension age (55, rising to 57 in April 2028). `}
              <button
                type="button"
                className="font-medium text-accent underline underline-offset-2"
                onClick={() => setScreen("settings")}
              >
                Add your birth year in Settings
              </button>{" "}
              to see when it unlocks.
            </>
          )}
        </p>
      </section>

      {habitList.length > 0 && (
        <section className="dashboard-band">
          <h2 className="section-title">Habits that build wealth</h2>
          <p className="section-sub">Counted from your own data, one finished month at a time.</p>
          <ul role="list" className="mt-3 divide-y divide-ink/10">
            {habitList.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-ink">{h.label}</p>
                  <p className="text-[12px]/4 text-ink-muted text-pretty">{h.detail}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[15px] font-semibold stat-num">
                    {h.streak} {h.streak === 1 ? "month" : "months"}
                  </p>
                  <div
                    className="mt-1 flex justify-end gap-1"
                    role="img"
                    aria-label={`Last ${h.recent.length} months: ${h.recent
                      .map((r) => `${shortMonthLabel(r.month)} ${r.met === null ? "not tracked" : r.met ? "met" : "missed"}`)
                      .join(", ")}`}
                  >
                    {h.recent.map((r) => (
                      <span
                        key={r.month}
                        className={`size-2.5 rounded-full ${
                          r.met === null ? "border border-dashed border-ink/30" : r.met ? "bg-status-ok" : "bg-ink/15"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px]/4 text-ink-muted text-pretty">
            Plans that say when and how ("on payday I move £X") are more likely to be followed: a meta-analysis of 94 tests
            found a medium-to-large effect (Gollwitzer &amp; Sheeran, 2006). Saving rose from 3.5% to 13.6% over 40 months
            when future pay rises were committed in advance (Thaler &amp; Benartzi, 2004). The 20% bar is the 50/30/20 rule
            of thumb, popular but not proven optimal.
          </p>
        </section>
      )}

      {recon.length > 0 && (
        <section className="dashboard-band">
          <h2 className="section-title">Does it add up?</h2>
          <p className="section-sub">
            What you logged keeping versus how your balances actually moved (pensions and property excluded).
          </p>
          <ul role="list" className="mt-3 divide-y divide-ink/10">
            {recon.map((r) => {
              const tight = Math.abs(r.gap) <= 150;
              return (
                <li key={r.month} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[15px] font-medium text-ink">
                      {monthLabel(r.month)}
                      {r.partial && <span className="ml-2 text-[12px] font-normal text-ink-muted">so far</span>}
                    </p>
                    <p className={`text-sm font-semibold stat-num ${tight ? "text-status-ok" : "text-status-warn"}`}>
                      {tight ? "Adds up" : `${signed(r.gap)} unexplained`}
                    </p>
                  </div>
                  <p className="text-[12px]/4 text-ink-muted stat-num">
                    Logged {signed(r.logged)} · balances moved {signed(r.balanceChange)}
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[12px]/4 text-ink-muted text-pretty">
            Within about £150 means your log is complete; interest and market moves explain small gaps. A big positive gap is
            income or growth you didn't log; a big negative one is spending you didn't.
          </p>
        </section>
      )}

      {load && load.excess > 0 && (
        <section className="dashboard-band">
          <h2 className="section-title">{monthLabel(load.month)} reality check</h2>
          <p className="mt-2 text-sm/5 text-ink-soft text-pretty">
            {monthLabel(load.month)} has cost {gbp0(load.actual)}: {gbp0(load.excess)} more than a typical month (
            {gbp0(load.typical)}). If that repeats each year, setting aside {gbp0(load.monthlyFund)} a month would cover it
            without touching your normal budget.
          </p>
          <ul role="list" className="mt-3 divide-y divide-ink/10">
            {load.topOneOffs.map((o, i) => (
              <li key={`${o.date}-${i}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate text-ink">{o.note}</span>
                <span className="shrink-0 font-medium stat-num">{gbp0(o.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px]/4 text-ink-muted text-pretty">
            Lent someone money? Record it as a transfer to an "Other asset" account called "Owed to me" instead of an
            expense, so it isn't counted as spending and still shows in your net worth.
          </p>
        </section>
      )}

      <section className="dashboard-band">
        <button
          type="button"
          className="flex w-full items-center justify-between rounded-lg text-left focus-ring"
          aria-expanded={sourcesOpen}
          onClick={() => setSourcesOpen((v) => !v)}
        >
          <span className="section-title">Where these numbers come from</span>
          <span className="text-ink-muted" aria-hidden="true">
            {sourcesOpen ? "−" : "+"}
          </span>
        </button>
        {sourcesOpen && (
          <div className="mt-3 text-sm/5 text-ink-soft">
            <ul role="list" className="list-disc space-y-1 pl-5">
              {RESEARCH_SOURCES.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px]/4 text-ink-muted text-pretty">
              Withdrawal rates and market returns come from historical studies, not guarantees. The "Cautious" scenario and
              the 20% savings bar are rules of thumb, not research findings. All projections are in today's money and ignore
              tax, fees and changes in your income.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
