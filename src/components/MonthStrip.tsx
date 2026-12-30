import type { ReactNode } from "react";
import { savedAhead } from "../app/derived.js";
import type { MonthBreakdown } from "../app/derived.js";
import { formatGBP } from "../app/utils/money.js";
import { InfoButton } from "./Explain.js";
import type { Explanation } from "./Explain.js";
import { explainKeptForSavings, explainNotYetAssigned } from "./explanations.js";

function Tile({
  label,
  action,
  value,
  tone = "text-ink",
  sub,
  explain,
}: {
  label: string;
  explain?: () => Explanation;
  action?: { label: string; onClick: () => void };
  value: ReactNode;
  tone?: string;
  sub: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <dt className="flex min-w-0 items-center gap-1 text-[12px] font-medium text-ink-muted">
          <span className="truncate">{label}</span>
          {explain && <InfoButton explain={explain} />}
        </dt>
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="-my-1 rounded-md px-1 text-[12px] font-semibold text-accent hover:underline focus-ring"
          >
            {action.label}
          </button>
        )}
      </div>
      <dd className={`mt-1 truncate text-[18px] font-semibold stat-num ${tone}`}>{value}</dd>
      <dd className="truncate text-[11px] text-ink-muted">{sub}</dd>
    </div>
  );
}

const signedGBP = (n: number) => `${n < 0 ? "−" : ""}${formatGBP(Math.abs(n))}`;

/** The month's plan at a glance: what came in and where it was assigned. */
export function MonthStrip({
  monthName,
  breakdown,
  incomeSet,
  onSetIncome,
  onSetToBudget,
}: {
  monthName: string;
  breakdown: MonthBreakdown;
  incomeSet: boolean;
  onSetIncome: () => void;
  onSetToBudget: () => void;
}) {
  const { income, toBudget, toBudgetSet, keptForSavings, spendingBudget, movedToSavings, notYetAssigned } = breakdown;
  const ahead = savedAhead(breakdown);
  const naTone =
    ahead > 0
      ? "text-status-warn"
      : notYetAssigned < 0
        ? "text-status-over"
        : notYetAssigned === 0
          ? "text-ink-soft"
          : "text-ink";
  const naSub =
    ahead > 0
      ? `${formatGBP(ahead)} saved ahead of next pay`
      : notYetAssigned < 0
      ? toBudgetSet
        ? "More than you budget"
        : "More than income"
      : notYetAssigned === 0
        ? "Every pound has a job"
        : "No job yet";

  return (
    <section className="@container" aria-label="This month's plan">
      <dl className="stat-strip grid-cols-2 @lg:grid-cols-4">
        {toBudgetSet ? (
          <Tile
            label="To budget"
            action={{ label: "Edit", onClick: onSetToBudget }}
            value={formatGBP(toBudget)}
            sub={incomeSet ? `of ${formatGBP(income)} income` : "Income not added yet"}
          />
        ) : (
          <Tile
            label="Income"
            action={{ label: incomeSet ? "Edit" : "Add", onClick: onSetIncome }}
            value={formatGBP(income)}
            sub="After tax"
          />
        )}
        <Tile label="Spending budget" value={formatGBP(spendingBudget)} sub="Needs + Wants" />
        {toBudgetSet ? (
          <Tile
            label="Kept for savings"
            explain={incomeSet ? () => explainKeptForSavings(breakdown, monthName) : undefined}
            value={incomeSet ? signedGBP(keptForSavings) : "—"}
            tone={incomeSet && keptForSavings < 0 ? "text-status-over" : "text-status-ok"}
            sub={
              !incomeSet
                ? "Income minus what you budget"
                : keptForSavings < 0
                  ? "Budgeting more than income"
                  : movedToSavings > 0
                    ? `${formatGBP(movedToSavings)} moved so far`
                    : "Nothing moved yet"
            }
          />
        ) : (
          <Tile
            label="Moved to savings"
            value={formatGBP(movedToSavings)}
            tone="text-status-ok"
            sub="Transfers to savings accounts"
          />
        )}
        <Tile
          label="Not yet assigned"
          explain={() => explainNotYetAssigned(breakdown, monthName)}
          value={signedGBP(notYetAssigned)} tone={naTone} sub={naSub} />
      </dl>
    </section>
  );
}
