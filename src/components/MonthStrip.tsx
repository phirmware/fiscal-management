import type { MonthBreakdown } from "../app/derived.js";
import { formatGBP } from "../app/utils/money.js";

/** The month's plan at a glance: what came in and where it was assigned. */
export function MonthStrip({
  breakdown,
  incomeSet,
  onSetIncome,
}: {
  breakdown: MonthBreakdown;
  incomeSet: boolean;
  onSetIncome: () => void;
}) {
  const { income, spendingBudget, movedToSavings, notYetAssigned } = breakdown;
  const naTone = notYetAssigned < 0 ? "text-status-over" : notYetAssigned === 0 ? "text-ink-soft" : "text-ink";
  const naSub = notYetAssigned < 0 ? "More than income" : notYetAssigned === 0 ? "Every pound has a job" : "No job yet";

  return (
    <section className="@container" aria-label="This month's plan">
      <dl className="stat-strip grid-cols-2 @lg:grid-cols-4">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <dt className="truncate text-[12px] font-medium text-ink-muted">Income</dt>
            <button
              type="button"
              onClick={onSetIncome}
              className="-my-1 rounded-md px-1 text-[12px] font-semibold text-accent hover:underline focus-ring"
            >
              {incomeSet ? "Edit" : "Add"}
            </button>
          </div>
          <dd className="mt-1 truncate text-[18px] font-semibold text-ink stat-num">{formatGBP(income)}</dd>
          <dd className="truncate text-[11px] text-ink-muted">After tax</dd>
        </div>
        <div className="min-w-0">
          <dt className="truncate text-[12px] font-medium text-ink-muted">Spending budget</dt>
          <dd className="mt-1 truncate text-[18px] font-semibold text-ink stat-num">{formatGBP(spendingBudget)}</dd>
          <dd className="truncate text-[11px] text-ink-muted">Needs + Wants</dd>
        </div>
        <div className="min-w-0">
          <dt className="truncate text-[12px] font-medium text-ink-muted">Moved to savings</dt>
          <dd className="mt-1 truncate text-[18px] font-semibold text-status-ok stat-num">{formatGBP(movedToSavings)}</dd>
          <dd className="truncate text-[11px] text-ink-muted">Transfers to savings accounts</dd>
        </div>
        <div className="min-w-0">
          <dt className="truncate text-[12px] font-medium text-ink-muted">Not yet assigned</dt>
          <dd className={`mt-1 truncate text-[18px] font-semibold stat-num ${naTone}`}>
            {notYetAssigned < 0 ? "−" : ""}
            {formatGBP(Math.abs(notYetAssigned))}
          </dd>
          <dd className="truncate text-[11px] text-ink-muted">{naSub}</dd>
        </div>
      </dl>
    </section>
  );
}
