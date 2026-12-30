import { useMemo } from "react";
import type { CSSProperties } from "react";
import { computeMonth } from "../engine.js";
import { buildFlow } from "../app/insights.js";
import { useAppStore } from "../app/store.js";
import { useBudgetView } from "../app/effectiveBudget.js";
import { monthLabel } from "../app/utils/month.js";
import { formatGBP, roundMoney } from "../app/utils/money.js";
import { FlowDiagram } from "../components/FlowDiagram.js";

/** Where the selected month's income went — shown inside the Cash flow tab. */
export function FlowSection({ style }: { style?: CSSProperties }) {
  const { effective, movedToSavings } = useBudgetView();
  const month = useAppStore((s) => s.ui.selectedMonth);
  const moved = movedToSavings.get(month) ?? 0;

  const flow = useMemo(() => {
    const m = computeMonth(effective, month);
    return buildFlow(effective, m, moved);
  }, [effective, month, moved]);

  const allocated = roundMoney(
    flow.nodes
      .filter((n) => n.column === 1 && n.id !== "unassigned")
      .reduce((s, n) => s + n.amount, 0),
  );
  const unassigned = flow.nodes.find((n) => n.id === "unassigned")?.amount ?? 0;

  return (
    <section className="dashboard-band rise" style={style}>
      <div className="mb-4">
        <h2 className="section-title">Where {monthLabel(month)}'s income went</h2>
        <p className="section-sub">
          {flow.totalIncome <= 0
            ? "Set this month's income on Home to see where the money is going."
            : `${formatGBP(flow.totalIncome)} in · ${formatGBP(allocated)} allocated · ${formatGBP(unassigned)} not yet assigned`}
        </p>
      </div>
      {flow.totalIncome > 0 && (
        <>
          <FlowDiagram graph={flow} />
          <p className="mt-3 text-[11px] leading-snug text-ink-muted">
            Ribbon thickness reflects amount. Needs and Wants use what was spent; Saved is what you moved into savings
            accounts.
          </p>
        </>
      )}
    </section>
  );
}
