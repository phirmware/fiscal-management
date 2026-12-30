import { useMemo, useState } from "react";
import { computeMonth } from "../engine.js";
import { coachFit, coachPlan } from "../app/coach.js";
import type { CoachRow } from "../app/coach.js";
import { categoryRows } from "../app/derived.js";
import { useBudgetView, linkedIncome } from "../app/effectiveBudget.js";
import { detectRecurringSpend, detectRepeatSpends } from "../app/recurringSpend.js";
import { setAsideSeries } from "../app/setAside.js";
import { useAppStore } from "../app/store.js";
import { formatGBP } from "../app/utils/money.js";
import { addMonths, monthLabel, shortMonthLabel, todayIso } from "../app/utils/month.js";
import { showToast } from "../components/Toast.js";

const gbp0 = (n: number) => (n < 0 ? "−" : "") + formatGBP(Math.round(Math.abs(n))).replace(/\.00$/, "");
const gbp = (n: number) => (n < 0 ? "−" : "") + formatGBP(Math.abs(n));
const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + formatGBP(Math.abs(n)).replace(/\.00$/, "");

const VERDICT_LABEL: Record<CoachRow["verdict"], string> = {
  raise: "Budget too tight",
  lower: "Room to free up",
  ok: "About right",
  unknown: "Too new to judge",
};

/** Budget coach, recurring payments and saved-vs-planned. Advice comes from `app/coach.ts` and friends. */
export function CoachScreen() {
  const { effective, source } = useBudgetView();
  const acks = useAppStore((s) => s.overspendAcks);
  const wealth = useAppStore((s) => s.wealth);
  const setBudget = useAppStore((s) => s.setBudget);
  const setIncome = useAppStore((s) => s.setIncome);
  const today = todayIso();
  const thisMonth = today.slice(0, 7);

  const [target, setTarget] = useState<"next" | "this">("next");
  const targetMonth = target === "next" ? addMonths(thisMonth, 1) : thisMonth;
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [useIncome, setUseIncome] = useState(true);

  const rows = useMemo(
    () => categoryRows(effective, source, computeMonth(effective, targetMonth), acks, targetMonth),
    [effective, source, acks, targetMonth],
  );
  const plan = useMemo(
    () => coachPlan({ budget: effective, rows, movements: wealth.movements, today }),
    [effective, rows, wealth.movements, today],
  );

  const targetIncome = computeMonth(effective, targetMonth).income;
  const lastIncome = computeMonth(effective, addMonths(targetMonth, -1)).income;
  // Logged salary for the month overrides a manual figure, so setting one would change nothing.
  const incomeLogged = linkedIncome(wealth.movements).has(targetMonth);
  const incomeSuggestion = !incomeLogged && Math.abs(lastIncome - targetIncome) >= 50 && lastIncome > 0 ? lastIncome : null;
  const incomeToUse = useIncome && incomeSuggestion !== null ? incomeSuggestion : targetIncome;

  const actionable = plan.rows.filter((r) => r.verdict === "raise" || r.verdict === "lower");
  const chosen = actionable.filter((r) => !skipped.has(r.categoryId));
  const overrides = useMemo(() => new Map(chosen.map((r) => [r.categoryId, r.suggested])), [chosen]);
  const before = coachFit(targetIncome, rows, new Map());
  const after = coachFit(incomeToUse, rows, overrides);

  const recurring = useMemo(
    () =>
      detectRecurringSpend(effective.transactions, effective.categories, today).sort(
        (a, b) => Number(b.active) - Number(a.active) || b.perYear - a.perYear,
      ),
    [effective.transactions, effective.categories, today],
  );
  const repeats = useMemo(
    () => detectRepeatSpends(effective.transactions, effective.categories, recurring).slice(0, 5),
    [effective.transactions, effective.categories, recurring],
  );
  const names = new Map(effective.categories.map((c) => [c.id, c.name]));
  const recurringYear = recurring.filter((r) => r.active).reduce((s, r) => s + r.perYear, 0);

  const saved = useMemo(
    () => setAsideSeries(effective, wealth, addMonths(thisMonth, -5), thisMonth),
    [effective, wealth, thisMonth],
  );
  const hasTransfers = saved.some((m) => m.setAside !== 0);
  const firstTracked = saved.findIndex((m) => m.setAside !== 0);

  function apply() {
    const before = useAppStore.getState();
    const prevBudgets = before.budget.budgets;
    const prevIncome = before.budget.income;
    const prevReallocations = before.reallocations;
    const ids = new Set(chosen.map((r) => r.categoryId));
    // setBudget clears a cell's one-off reallocations; the coach changes the plan, not those, so put them back.
    const oneOffs = prevReallocations.filter((r) => r.month === targetMonth && ids.has(r.categoryId));
    for (const r of chosen) setBudget(r.categoryId, targetMonth, r.suggested);
    if (oneOffs.length) useAppStore.setState((s) => ({ reallocations: [...s.reallocations, ...oneOffs] }));
    if (useIncome && incomeSuggestion !== null) setIncome(targetMonth, incomeSuggestion);
    showToast(`Updated ${monthLabel(targetMonth)}`, {
      actionLabel: "Undo",
      onAction: () =>
        useAppStore.setState((s) => ({
          budget: { ...s.budget, budgets: prevBudgets, income: prevIncome },
          reallocations: prevReallocations,
        })),
    });
    setSkipped(new Set());
  }

  const toggle = (id: string) =>
    setSkipped((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const changeCount = chosen.length + (useIncome && incomeSuggestion !== null ? 1 : 0);

  return (
    <div className="flex flex-col gap-6">
      <section className="dashboard-band">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="section-title">Budget coach</h2>
            <p className="section-sub text-pretty">
              Compares each budget with what you really spent in your last {plan.basedOn.length} finished months
              {plan.basedOn.length > 0
                ? ` (${shortMonthLabel(plan.basedOn[0]!)} to ${shortMonthLabel(plan.basedOn[plan.basedOn.length - 1]!)})`
                : ""}
              . The month in progress is ignored, so a heavy December doesn't distort January.
            </p>
          </div>
          <div className="seg grid-cols-2 shrink-0" role="radiogroup" aria-label="Month to plan">
            {(
              [
                ["next", monthLabel(addMonths(thisMonth, 1)).split(" ")[0]!],
                ["this", "This month"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={target === id}
                onClick={() => {
                  setTarget(id);
                  setSkipped(new Set());
                }}
                className="seg-btn px-3 !py-1.5 text-[12px]"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {plan.basedOn.length < 3 ? (
          <p className="mt-4 rounded-2xl bg-surface-sunken/70 px-4 py-3 text-sm/5 text-ink-soft text-pretty">
            Advice needs at least three finished months of spending. Keep logging and it will appear here.
          </p>
        ) : (
          <>
            {incomeSuggestion !== null && (
              <label className="mt-4 flex items-start gap-3 rounded-2xl bg-surface-sunken/70 px-4 py-3 text-sm/5 text-ink-soft">
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-[rgb(var(--c-accent))]"
                  checked={useIncome}
                  onChange={(e) => setUseIncome(e.target.checked)}
                />
                <span className="text-pretty">
                  <span className="font-medium text-ink">
                    Set {monthLabel(targetMonth)} income to {gbp0(incomeSuggestion)}
                  </span>
                  <br />
                  It's {targetIncome > 0 ? gbp0(targetIncome) : "not set"} now, but {monthLabel(addMonths(targetMonth, -1))}{" "}
                  brought in {gbp0(lastIncome)}. Unset income hides how much you can really assign.
                </span>
              </label>
            )}

            {actionable.length === 0 ? (
              <p className="mt-4 text-sm/5 text-ink-soft text-pretty">
                Your budgets match how you actually spend. Nothing to change.
              </p>
            ) : (
              <ul role="list" className="mt-4 divide-y divide-ink/10">
                {actionable.map((r) => (
                  <li key={r.categoryId} className="py-3">
                    <label className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-[rgb(var(--c-accent))]"
                        checked={!skipped.has(r.categoryId)}
                        onChange={() => toggle(r.categoryId)}
                        aria-label={`Apply change to ${r.name}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="text-[15px] font-medium text-ink">{r.name}</span>
                          <span className="stat-num text-sm font-semibold">
                            {gbp0(r.current)} →{" "}
                            <span className={r.delta > 0 ? "text-status-warn" : "text-status-ok"}>{gbp0(r.suggested)}</span>
                          </span>
                        </span>
                        <span className="mt-0.5 flex items-baseline justify-between gap-3 text-[12px]/4 text-ink-muted">
                          <span className="text-pretty">
                            {VERDICT_LABEL[r.verdict]}: {r.type === "Pot" ? "averages" : "typically"} {gbp0(r.typical)} a
                            month; fit the budget in {r.held} of {r.months} months
                            {r.verdict === "lower" ? `, never above ${gbp0(r.highest)}` : ""}.
                          </span>
                          <span className="shrink-0 stat-num">{signed(r.delta)}</span>
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 rounded-2xl bg-surface-sunken/70 px-4 py-3 text-sm/5">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 stat-num">
                <dt className="text-ink-muted">Income</dt>
                <dd className="text-right">{gbp0(after.income)}</dd>
                <dt className="text-ink-muted">Spending budgets</dt>
                <dd className="text-right">
                  {gbp0(after.spending)}
                  {after.spending !== before.spending && <span className="text-ink-muted"> (was {gbp0(before.spending)})</span>}
                </dd>
                <dt className="text-ink-muted">Savings budgets</dt>
                <dd className="text-right">{gbp0(after.savings)}</dd>
                <dt className="font-medium text-ink">Left to assign</dt>
                <dd className={`text-right font-semibold ${after.unassigned < 0 ? "text-status-over" : "text-status-ok"}`}>
                  {gbp0(after.unassigned)}
                </dd>
              </dl>
              {after.unassigned < 0 && (
                <p className="mt-2 text-[12px]/4 text-status-over text-pretty">
                  These budgets add up to more than your income. Something has to give: free up a Want, or lower what you
                  plan to save.
                </p>
              )}
              {after.unassigned > 0 && (
                <p className="mt-2 text-[12px]/4 text-ink-muted text-pretty">
                  Money without a job tends to get spent. Pay yourself first: give it to a Savings category.
                </p>
              )}
            </div>

            <button type="button" className="btn-primary mt-4 w-full" disabled={changeCount === 0} onClick={apply}>
              {changeCount === 0
                ? "Nothing selected"
                : `Apply ${changeCount} change${changeCount === 1 ? "" : "s"} to ${monthLabel(targetMonth)}`}
            </button>
          </>
        )}
      </section>

      <section className="dashboard-band">
        <h2 className="section-title">Subscriptions &amp; regular payments</h2>
        <p className="section-sub text-pretty">
          Found by matching the notes on your spending: same label, steady amount, steady gap.
        </p>
        {recurring.length === 0 ? (
          <p className="mt-3 text-sm/5 text-ink-soft">
            Nothing found yet. Label your payments the same way each time (e.g. "Netflix") and they'll show up.
          </p>
        ) : (
          <>
            <ul role="list" className="mt-3 divide-y divide-ink/10">
              {recurring.map((r) => (
                <li key={r.key} className="flex items-baseline justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium text-ink">
                      {r.label}
                      {!r.active && <span className="ml-2 text-[12px] font-normal text-ink-muted">stopped?</span>}
                    </p>
                    <p className="text-[12px]/4 text-ink-muted">
                      {gbp(r.amount)} {r.cadence} · {names.get(r.categoryId) ?? "Uncategorised"} · {r.count} payments
                    </p>
                  </div>
                  <div className="shrink-0 text-right stat-num">
                    <p className="text-[15px] font-semibold">{gbp0(r.perYear)}</p>
                    <p className="text-[12px] text-ink-muted">a year</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-ink-soft stat-num">
              Running ones add up to <span className="font-semibold text-ink">{gbp0(recurringYear)}</span> a year.
            </p>
          </>
        )}

        {repeats.length > 0 && (
          <div className="mt-5 border-t border-ink/10 pt-4">
            <h3 className="text-[15px] font-semibold text-ink">Small habits that add up</h3>
            <ul role="list" className="mt-1 divide-y divide-ink/10">
              {repeats.map((r) => (
                <li key={r.key} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0 truncate text-ink">
                    {r.label} <span className="text-ink-muted">· {r.count}× at about {gbp(r.average)}</span>
                  </span>
                  <span className="shrink-0 font-medium stat-num">{gbp0(r.perMonth)}/mo</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="dashboard-band">
        <h2 className="section-title">Planned vs actually saved</h2>
        <p className="section-sub text-pretty">
          Savings budgets show your intention. This counts money that actually moved from current accounts into savings,
          investments or pensions (net of what you took back out).
        </p>
        {!hasTransfers ? (
          <p className="mt-3 text-sm/5 text-ink-soft text-pretty">
            No transfers into savings or investments logged yet. Record each one as a Transfer so this can show the real
            number.
          </p>
        ) : (
          <ul role="list" className="mt-3 divide-y divide-ink/10">
            {saved.map((m, i) => (
              <li key={m.month} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[15px] font-medium text-ink">{monthLabel(m.month)}</p>
                  {i < firstTracked ? (
                    <p className="text-[13px] text-ink-muted">No transfers logged</p>
                  ) : (
                    <p className="text-[15px] font-semibold stat-num">{signed(m.setAside)}</p>
                  )}
                </div>
                <p className="text-[12px]/4 text-ink-muted stat-num">
                  Planned {gbp0(m.planned)}
                  {i >= firstTracked && m.invested !== 0 ? ` · of which invested ${signed(m.invested)}` : ""}
                  {i >= firstTracked && m.setAside < 0 ? " · more came out than went in" : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
