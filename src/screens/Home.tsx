import { useMemo, useState } from "react";
import { computeMonth } from "../engine.js";
import {
  categoryRows,
  fiftyThirtyTwentyBenchmark,
  groupTotals,
  monthBreakdown,
  unresolvedOverspends,
} from "../app/derived.js";
import type { CategoryRow } from "../app/derived.js";
import { savedInMonth } from "../app/saved.js";
import { useAppStore } from "../app/store.js";
import { linkedIncome, useBudgetView } from "../app/effectiveBudget.js";
import { friendlyDayLabel, monthLabel } from "../app/utils/month.js";
import { formatGBP, parseMoneyInput, roundMoney } from "../app/utils/money.js";
import { Modal } from "../components/Modal.js";
import { MonthStrip } from "../components/MonthStrip.js";
import { NextMoves } from "../components/NextMoves.js";
import { OverspendPrompt } from "../components/OverspendPrompt.js";
import { SavingsCard } from "../components/SavingsCard.js";
import { SpendHero } from "../components/SpendHero.js";
import { showToast } from "../components/Toast.js";
import { WealthGlance } from "../components/WealthGlance.js";

const GROUP_VAR: Record<string, string> = {
  Needs: "--c-group-needs",
  Wants: "--c-group-wants",
};

function GroupComparisonRow({
  label,
  actual,
  benchmark,
  groupVar,
  higherIsBetter = false,
}: {
  label: string;
  actual: number;
  benchmark: number;
  groupVar: string;
  /** Savings: going past the benchmark is a win, not an overspend. */
  higherIsBetter?: boolean;
}) {
  const overVar = higherIsBetter ? "--c-status-ok" : "--c-status-over";
  const ratio = benchmark <= 0 ? 0 : actual / benchmark;
  const fillPct = Math.min(100, Math.max(0, ratio * 100));
  const overshootPct = Math.max(0, ratio - 1) * 100;
  const overshootDisplay = Math.min(100, overshootPct);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <div className="flex items-center gap-2">
          <span
            className="w-2 h-2 rounded-full"
            style={{ background: `rgb(var(${groupVar}))` }}
            aria-hidden="true"
          />
          <span className="text-[13px] font-semibold text-ink tracking-tight">{label}</span>
        </div>
        <span className="stat-num text-[13px] text-ink-soft">
          <span className="font-semibold text-ink">{formatGBP(actual)}</span>{" "}
          <span className="text-ink-muted">/ {formatGBP(benchmark)}</span>
          {overshootPct > 0 && (
            <span className={`ml-1.5 font-semibold ${higherIsBetter ? "text-status-ok" : "text-status-over"}`}>
              +{Math.round(overshootPct)}%
            </span>
          )}
        </span>
      </div>
      <div className="mt-2 relative h-2 w-full rounded-full bg-surface-sunken overflow-hidden flex">
        <div
          className="h-full rounded-full bar-anim transition-[width] duration-500 ease-out"
          style={{
            width: `${fillPct}%`,
            background: `linear-gradient(90deg,
              rgb(var(${groupVar}) / 0.75) 0%,
              rgb(var(${groupVar})) 100%)`,
          }}
        />
        {overshootDisplay > 0 && (
          <div
            className="h-full bar-anim"
            style={{
              width: `${overshootDisplay * 0.5}%`,
              background: `linear-gradient(90deg,
                rgb(var(${overVar}) / 0.8) 0%,
                rgb(var(${overVar})) 100%)`,
              boxShadow: `0 0 0 1px rgb(var(${overVar}) / 0.35)`,
            }}
            title={`${Math.round(overshootPct)}% ${higherIsBetter ? "above" : "over"} benchmark`}
          />
        )}
      </div>
    </div>
  );
}

function TopSpendingSection({ rows }: { rows: CategoryRow[] }) {
  const top = useMemo(() => {
    const spenders = rows
      .filter((r) => r.spent > 0)
      .sort((a, b) => b.spent - a.spent);
    const total = roundMoney(spenders.reduce((s, r) => s + r.spent, 0));
    return { list: spenders.slice(0, 3), total };
  }, [rows]);

  if (top.list.length === 0 || top.total <= 0) return null;

  return (
    <section className="dashboard-band">
      <div className="section-row mb-4">
        <div>
          <h2 className="section-title">Biggest spends</h2>
          <p className="section-sub">
            Where the money actually went this month.
          </p>
        </div>
      </div>
      <ul role="list" className="space-y-3.5">
        {top.list.map((r, i) => {
          const share = Math.round((r.spent / top.total) * 100);
          const groupVar = GROUP_VAR[r.group] ?? "--c-accent";
          return (
            <li key={r.categoryId}>
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-5 h-5 rounded-md flex items-center justify-center
                      text-[10px] font-semibold shrink-0"
                    style={{
                      background: `rgb(var(${groupVar}) / 0.14)`,
                      color: `rgb(var(${groupVar}))`,
                    }}
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <span className="text-[13px] font-semibold text-ink tracking-tight truncate">
                    {r.name}
                  </span>
                </div>
                <span className="stat-num text-[13px] whitespace-nowrap">
                  <span className="font-semibold text-ink">{formatGBP(r.spent)}</span>
                  <span className="text-ink-muted ml-1.5">{share}%</span>
                </span>
              </div>
              <div className="mt-1.5 ml-7 h-1.5 rounded-full bg-surface-sunken overflow-hidden">
                <div
                  className="h-full rounded-full bar-anim"
                  style={{
                    width: `${Math.min(100, (r.spent / top.total) * 100)}%`,
                    background: `rgb(var(${groupVar}) / 0.85)`,
                  }}
                  aria-hidden="true"
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function HomeScreen() {
  const { effective, source, movedToSavings } = useBudgetView();
  const acks = useAppStore((s) => s.overspendAcks);
  const month = useAppStore((s) => s.ui.selectedMonth);
  const accounts = useAppStore((s) => s.wealth.accounts);
  const setIncome = useAppStore((s) => s.setIncome);
  const setSelectedScreen = useAppStore((s) => s.setSelectedScreen);
  const movements = useAppStore((s) => s.wealth.movements);
  const manualIncome = useAppStore((s) => s.budget.income.find((i) => i.month === month)?.netAmount ?? null);
  const linked = useMemo(() => linkedIncome(movements).get(month) ?? [], [movements, month]);

  const monthSummary = useMemo(() => computeMonth(effective, month), [effective, month]);
  const rows = useMemo(
    () => categoryRows(effective, source, monthSummary, acks, month),
    [effective, source, monthSummary, acks, month],
  );
  const moved = movedToSavings.get(month) ?? 0;
  const breakdown = useMemo(() => monthBreakdown(monthSummary, moved), [monthSummary, moved]);
  const netSaved = useMemo(() => savedInMonth({ accounts, movements }, month).net, [accounts, movements, month]);
  const totals = useMemo(() => groupTotals(effective, monthSummary, netSaved), [effective, monthSummary, netSaved]);
  const benchmark = fiftyThirtyTwentyBenchmark(monthSummary.income);
  const unresolved = unresolvedOverspends(rows);

  const [incomeOpen, setIncomeOpen] = useState(false);
  const [draftIncome, setDraftIncome] = useState<string>(String(monthSummary.income || ""));

  function saveIncome() {
    const v = parseMoneyInput(draftIncome);
    if (v !== null) {
      setIncome(month, v);
      showToast(`Income set to ${formatGBP(v)}`);
    }
    setIncomeOpen(false);
  }

  let riseIndex = 0;
  const rise = () => ({ ["--rise-i" as string]: riseIndex++ });

  const openIncome = () => {
    setDraftIncome(String(monthSummary.income || ""));
    setIncomeOpen(true);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-5 lg:items-stretch">
        <div className="rise lg:col-span-3" style={rise()}>
          <SpendHero
            month={month}
            breakdown={breakdown}
            incomeSet={monthSummary.incomeSet}
            onSetIncome={openIncome}
            onPlan={() => setSelectedScreen("budget")}
          />
        </div>
        <div className="rise max-lg:order-1 lg:col-span-2" style={rise()}>
          <NextMoves month={month} breakdown={breakdown} incomeSet={monthSummary.incomeSet} onSetIncome={openIncome} />
        </div>
        <div className="rise lg:col-span-5" style={rise()}>
          <MonthStrip breakdown={breakdown} incomeSet={monthSummary.incomeSet} onSetIncome={openIncome} />
        </div>
      </div>

      {unresolved.length > 0 && (
        <div className="rise" style={rise()}>
          <OverspendPrompt rows={unresolved} month={month} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2 lg:items-stretch">
        <div className="rise flex flex-col [&>*]:flex-1" style={rise()}>
          <SavingsCard month={month} income={monthSummary.income} />
        </div>
        <div className="rise flex flex-col [&>*]:flex-1" style={rise()}>
          <WealthGlance />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <section className="dashboard-band rise" style={rise()}>
          <div className="section-row mb-4">
            <div>
              <h2 className="section-title">Money split</h2>
              <p className="section-sub">
                How your spending compares to the 50 / 30 / 20 benchmark.
              </p>
            </div>
          </div>
          {monthSummary.income > 0 ? (
            <div className="space-y-4">
              <GroupComparisonRow
                label="Needs"
                actual={totals.needs}
                benchmark={benchmark.needs}
                groupVar="--c-group-needs"
              />
              <GroupComparisonRow
                label="Wants"
                actual={totals.wants}
                benchmark={benchmark.wants}
                groupVar="--c-group-wants"
              />
              <GroupComparisonRow
                label="Savings"
                actual={totals.savings}
                benchmark={benchmark.savings}
                groupVar="--c-group-savings"
                higherIsBetter
              />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-sunken/60 px-4 py-3.5">
              <p className="text-[12px] text-ink-soft leading-snug">
                Set this month's income to unlock the benchmark comparison.
              </p>
              <button
                type="button"
                className="btn-secondary btn-sm shrink-0"
                onClick={() => {
                  setDraftIncome("");
                  setIncomeOpen(true);
                }}
              >
                Set income
              </button>
            </div>
          )}
        </section>

        <div className="rise" style={rise()}>
          <TopSpendingSection rows={rows} />
        </div>
      </div>

      {linked.length > 0 ? (
        <Modal
          open={incomeOpen}
          onClose={() => setIncomeOpen(false)}
          title="Income for this month"
          footer={
            <>
              <button type="button" className="btn-ghost" onClick={() => setIncomeOpen(false)}>
                Close
              </button>
              <button
                type="button"
                className="btn-accent"
                onClick={() => {
                  setIncomeOpen(false);
                  setSelectedScreen("transactions");
                }}
              >
                Open Activity
              </button>
            </>
          }
        >
          <p className="text-[13px] text-ink-soft leading-snug">
            {monthLabel(month)}'s income comes from what you've logged:
          </p>
          <ul role="list" className="mt-3 divide-y divide-surface-border/70 rounded-2xl border border-surface-border">
            {linked.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-ink">
                    {m.note?.trim() || (m.source === "salary" ? "Salary" : "Income")}
                  </p>
                  <p className="text-[11px] text-ink-muted">{friendlyDayLabel(m.date)}</p>
                </div>
                <p className="text-[14px] font-semibold text-status-ok stat-num">+{formatGBP(m.amount)}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-baseline justify-between text-[13px] font-semibold text-ink stat-num">
            <span>Total</span>
            <span>{formatGBP(monthSummary.income)}</span>
          </p>
          <p className="text-[12px] text-ink-muted mt-3 leading-snug">
            To change it, edit or add income in Activity.
            {manualIncome !== null && ` Your manually set ${formatGBP(manualIncome)} is kept and returns if these entries are removed.`}
          </p>
        </Modal>
      ) : (
      <Modal
        open={incomeOpen}
        onClose={() => setIncomeOpen(false)}
        title="Income for this month"
        onSubmit={saveIncome}
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setIncomeOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-accent">
              Save
            </button>
          </>
        }
      >
        <label htmlFor="income-input" className="block text-[13px] font-medium text-ink-soft mb-2">
          Net (after-tax) income
        </label>
        <div className="relative">
          <span
            className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-muted
              text-xl font-semibold pointer-events-none stat-num"
            aria-hidden="true"
          >
            £
          </span>
          <input
            id="income-input"
            name="income"
            type="text"
            inputMode="decimal"
            className="input-base !pl-9 text-2xl font-semibold stat-num"
            value={draftIncome}
            onChange={(e) => setDraftIncome(e.target.value)}
            placeholder="2500"
            autoFocus
          />
        </div>
        <p className="text-[12px] text-ink-muted mt-2 leading-snug">
          Applies only to this month. Set per-month so a raise or side-hustle flows through. Or log your salary in
          Activity and it fills this in automatically.
        </p>
      </Modal>
      )}
    </div>
  );
}
