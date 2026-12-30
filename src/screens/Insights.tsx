import { useState } from "react";
import { CashFlowScreen } from "./CashFlow.js";
import { CoachScreen } from "./Coach.js";
import { FlowScreen } from "./Flow.js";
import { ReportsScreen } from "./Reports.js";
import { SavingsScreen } from "./Savings.js";

type Tab = "cashflow" | "savings" | "coach" | "flow" | "reports";

const TABS: { id: Tab; label: string }[] = [
  { id: "cashflow", label: "Cash flow" },
  { id: "savings", label: "Savings" },
  { id: "coach", label: "Coach" },
  { id: "flow", label: "Flow" },
  { id: "reports", label: "Reports" },
];

export function InsightsScreen() {
  const [tab, setTab] = useState<Tab>("cashflow");

  return (
    <div className="flex flex-col gap-6">
      <div
        className="seg grid-cols-5 print:hidden"
        role="tablist"
        aria-label="Insights sub-navigation"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className="seg-btn tap !px-1 !py-2.5 !text-[12px]"
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {tab === "cashflow" && <CashFlowScreen />}
      {tab === "savings" && <SavingsScreen />}
      {tab === "coach" && <CoachScreen />}
      {tab === "flow" && <FlowScreen />}
      {tab === "reports" && <ReportsScreen />}
    </div>
  );
}
