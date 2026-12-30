import { useEffect, useState } from "react";
import { CashFlowScreen } from "./CashFlow.js";
import { CoachScreen } from "./Coach.js";
import { ReportsScreen } from "./Reports.js";
import { SavingsScreen } from "./Savings.js";
import { useAppStore } from "../app/store.js";

export type InsightsTab = "cashflow" | "savings" | "coach" | "reports";

const TABS: { id: InsightsTab; label: string }[] = [
  { id: "cashflow", label: "Cash flow" },
  { id: "savings", label: "Savings" },
  { id: "coach", label: "Coach" },
  { id: "reports", label: "Reports" },
];

// One-shot deep link: read by the next Insights mount, never persisted.
let pendingTab: InsightsTab | null = null;

/** Jump to Insights on a given tab (e.g. from a Home "next move"). */
export function openInsightsTab(tab: InsightsTab): void {
  pendingTab = tab;
  useAppStore.getState().setSelectedScreen("insights");
}

export function InsightsScreen() {
  const [tab, setTab] = useState<InsightsTab>(() => pendingTab ?? "cashflow");
  // Cleared after mount, not in the initializer: StrictMode runs initializers twice.
  useEffect(() => {
    pendingTab = null;
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="seg grid-cols-4 print:hidden" role="tablist" aria-label="Insights sub-navigation">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className="seg-btn tap !px-1 !py-2.5"
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {tab === "cashflow" && <CashFlowScreen />}
      {tab === "savings" && <SavingsScreen />}
      {tab === "coach" && <CoachScreen />}
      {tab === "reports" && <ReportsScreen />}
    </div>
  );
}
