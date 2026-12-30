import { useMemo } from "react";
import { useBudgetView } from "../app/effectiveBudget.js";
import { setAsideSeries, wealthTrackedFrom } from "../app/setAside.js";
import { currentMonth } from "../app/state.js";
import { useAppStore } from "../app/store.js";
import { formatGBP, roundMoney } from "../app/utils/money.js";
import { monthLabel } from "../app/utils/month.js";
import type { Month } from "../types.js";
import { AnimatedGBP } from "./AnimatedNumber.js";

/**
 * Savings intent (the budget's Savings categories) next to reality (money
 * that actually left day-to-day accounts for savings, investments or pensions).
 */
export function SavingsCard({
  month,
  planned,
  cumulative,
  hasSavingsCategories,
}: {
  month: Month;
  planned: number;
  cumulative: number;
  hasSavingsCategories: boolean;
}) {
  const wealth = useAppStore((s) => s.wealth);
  const setScreen = useAppStore((s) => s.setSelectedScreen);
  const { effective } = useBudgetView();
  const hasAccounts = wealth.accounts.length > 0;
  const trackedFrom = useMemo(() => wealthTrackedFrom(wealth), [wealth]);
  // Before the first account activity, nothing moving isn't a miss — it just wasn't tracked.
  const tracked = hasAccounts && trackedFrom !== null && month >= trackedFrom;
  const moved = useMemo(
    () => (tracked ? setAsideSeries(effective, wealth, month, month)[0]?.setAside ?? 0 : null),
    [tracked, effective, wealth, month],
  );
  const name = monthLabel(month).split(" ")[0];
  const now = currentMonth();
  const isNow = month === now;
  const isFuture = month > now;

  let note: { tone: string; text: string } | null = null;
  if (moved !== null && planned > 0) {
    const short = roundMoney(planned - moved);
    if (moved < 0) {
      note = {
        tone: "text-status-over",
        text: `More came out of savings than went in. Spending saved money on a planned goal is fine, but it isn't saving.`,
      };
    } else if (short > 0.5) {
      note = {
        tone: isFuture ? "text-ink-muted" : "text-status-warn",
        text: isNow
          ? `${formatGBP(short)} still to move this month.`
          : isFuture
            ? `${formatGBP(short)} to move once ${name} starts.`
            : `Fell ${formatGBP(short)} short of the plan.`,
      };
    } else {
      note = { tone: "text-status-ok", text: "Plan met. Money moved matches what you budgeted." };
    }
  }
  const fill = moved !== null && planned > 0 ? Math.min(100, Math.max(0, (moved / planned) * 100)) : 0;

  return (
    <section className="dashboard-band">
      <h2 className="section-title">Savings</h2>
      <p className="section-sub">Planned in your budget vs money actually moved into savings and investments.</p>

      <dl className="mt-4 grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <dt className="truncate text-[12px] font-medium text-ink-muted">Planned in {name}</dt>
          <dd className="mt-1 text-display-md text-ink stat-num">
            <AnimatedGBP value={planned} />
          </dd>
        </div>
        <div className="min-w-0 text-right">
          <dt className="truncate text-[12px] font-medium text-ink-muted">Actually moved</dt>
          <dd
            className={`mt-1 text-display-md stat-num ${
              moved === null ? "text-ink-faint" : moved < 0 ? "text-status-over" : "text-status-ok"
            }`}
          >
            {moved === null ? "—" : <AnimatedGBP value={moved} />}
          </dd>
        </div>
      </dl>

      {moved !== null && planned > 0 && (
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-ink/[0.08]">
          <div className="h-full rounded-full bg-status-ok bar-anim" style={{ width: `${fill}%` }} />
        </div>
      )}
      {note && <p className={`mt-3 text-[12px]/5 font-medium text-pretty ${note.tone}`}>{note.text}</p>}
      {moved === null && hasAccounts && (
        <p className="mt-3 text-[12px]/5 text-ink-muted">Not tracked yet: your accounts start after {name}.</p>
      )}
      {!hasAccounts && (
        <p className="mt-3 text-[12px]/5 text-ink-muted">
          <button type="button" className="font-semibold text-accent hover:underline" onClick={() => setScreen("wealth")}>
            Add your accounts
          </button>{" "}
          to see what actually moved.
        </p>
      )}
      {!hasSavingsCategories && (
        <p className="mt-3 text-[12px]/5 text-ink-muted">
          No Savings categories yet. Add one from Budget → + Category and tag it Savings.
        </p>
      )}

      <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-ink/[0.07] pt-3 text-[13px]">
        <span className="text-ink-muted">Saved in Savings categories to date</span>
        <span className="font-semibold text-ink stat-num">{formatGBP(cumulative)}</span>
      </div>
    </section>
  );
}
