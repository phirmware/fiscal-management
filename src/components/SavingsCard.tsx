import { useMemo } from "react";
import { RESEARCH } from "../app/research.js";
import { isSavingsAccount, savedInMonth, wealthTrackedFrom } from "../app/saved.js";
import { currentMonth } from "../app/state.js";
import { useAppStore } from "../app/store.js";
import { formatGBP } from "../app/utils/money.js";
import { monthLabel, todayIso } from "../app/utils/month.js";
import { accountViews, monthEnd } from "../app/wealth.js";
import type { Month } from "../types.js";
import { AnimatedGBP } from "./AnimatedNumber.js";
import { InfoButton } from "./Explain.js";
import { explainSavingsRate } from "./explanations.js";

/** Money moved into the accounts tagged as savings, against the month's income. */
export function SavingsCard({ month, income, toBudgetSet }: { month: Month; income: number; toBudgetSet: boolean }) {
  const wealth = useAppStore((s) => s.wealth);
  const transactions = useAppStore((s) => s.budget.transactions);
  const setScreen = useAppStore((s) => s.setSelectedScreen);
  const savingsAccounts = wealth.accounts.filter((a) => !a.archived && isSavingsAccount(a));
  const hasSavingsAccounts = savingsAccounts.length > 0;
  const trackedFrom = useMemo(() => wealthTrackedFrom(wealth), [wealth]);
  // Before the first account activity, nothing moving isn't a miss — it just wasn't tracked.
  const tracked = hasSavingsAccounts && trackedFrom !== null && month >= trackedFrom;
  const saved = useMemo(() => savedInMonth(wealth, month), [wealth, month]);
  const held = useMemo(() => {
    const today = todayIso();
    const asOf = monthEnd(month) < today ? monthEnd(month) : today;
    return accountViews(wealth, asOf, today, transactions)
      .filter((v) => !v.account.archived && isSavingsAccount(v.account) && v.balance !== null)
      .reduce((s, v) => s + (v.balance ?? 0), 0);
  }, [wealth, transactions, month]);

  const name = monthLabel(month).split(" ")[0];
  const isFuture = month > currentMonth();
  const guide = RESEARCH.ruleOfThumb.savingsRate;
  const rate = income > 0 ? saved.movedIn / income : null;
  const fill = rate !== null ? Math.min(100, Math.max(0, (rate / guide) * 100)) : 0;

  return (
    <section className="dashboard-band">
      <h2 className="section-title">Savings</h2>
      <p className="section-sub">Money moved into the accounts you count as savings.</p>

      <dl className="mt-4 grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <dt className="truncate text-[12px] font-medium text-ink-muted">Moved in {name}</dt>
          <dd className={`mt-1 text-display-md stat-num ${tracked ? "text-status-ok" : "text-ink-faint"}`}>
            {tracked ? <AnimatedGBP value={saved.movedIn} /> : "—"}
          </dd>
        </div>
        <div className="min-w-0 text-right">
          <dt className="flex min-w-0 items-center justify-end gap-1 text-[12px] font-medium text-ink-muted">
            {tracked && rate !== null && (
              <InfoButton explain={() => explainSavingsRate(saved.movedIn, income, guide, name ?? "")} />
            )}
            <span className="truncate">Of income</span>
          </dt>
          <dd className="mt-1 text-display-md text-ink stat-num">
            {tracked && rate !== null ? `${Math.round(rate * 100)}%` : "—"}
          </dd>
        </div>
      </dl>

      {tracked && rate !== null && (
        <>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-ink/[0.08]">
            <div className="h-full rounded-full bg-status-ok bar-anim" style={{ width: `${fill}%` }} />
          </div>
          <p className="mt-2 text-[11px]/4 text-ink-muted">
            {rate >= guide
              ? `At or above the ${Math.round(guide * 100)}% rule of thumb.`
              : isFuture
                ? `${formatGBP(income * guide - saved.movedIn)} to go for ${Math.round(guide * 100)}% of income.`
                : `${formatGBP(income * guide - saved.movedIn)} short of ${Math.round(guide * 100)}% of income.`}
          </p>
        </>
      )}
      {tracked && saved.withdrawn > 0 && (
        <p className="mt-2 text-[12px]/5 font-medium text-status-warn">
          {formatGBP(saved.withdrawn)} taken back out · {formatGBP(saved.net)} net
        </p>
      )}
      {!hasSavingsAccounts && (
        <p className="mt-3 text-[12px]/5 text-ink-muted">
          <button type="button" className="font-semibold text-accent hover:underline" onClick={() => setScreen("wealth")}>
            Add a savings account
          </button>{" "}
          in Wealth.{" "}
          {toBudgetSet
            ? "Transfers into it count as saved."
            : `Transfers into it count as saved and take that money out of "not yet assigned".`}
        </p>
      )}
      {hasSavingsAccounts && !tracked && (
        <p className="mt-3 text-[12px]/5 text-ink-muted">Not tracked yet: your accounts start after {name}.</p>
      )}

      {hasSavingsAccounts && (
        <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-ink/[0.07] pt-3 text-[13px]">
          <span className="text-ink-muted">
            Held in {savingsAccounts.length} savings {savingsAccounts.length === 1 ? "account" : "accounts"}
          </span>
          <span className="font-semibold text-ink stat-num">{formatGBP(held)}</span>
        </div>
      )}
    </section>
  );
}
