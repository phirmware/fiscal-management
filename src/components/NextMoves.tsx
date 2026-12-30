import { useMemo } from "react";
import type { ReactNode } from "react";
import { computeMonth } from "../engine.js";
import { coachPlan } from "../app/coach.js";
import { categoryRows, savedAhead } from "../app/derived.js";
import type { MonthBreakdown } from "../app/derived.js";
import { useBudgetView } from "../app/effectiveBudget.js";
import { isSavingsAccount } from "../app/saved.js";
import { currentMonth } from "../app/state.js";
import { useAppStore } from "../app/store.js";
import { formatGBP, roundMoney } from "../app/utils/money.js";
import { addMonths, friendlyDayLabel, monthLabel, parseIsoDateLocal, todayIso } from "../app/utils/month.js";
import type { Month } from "../types.js";
import { openInsightsTab } from "../screens/Insights.js";
import { openQuickAdd } from "./QuickAdd.js";
import { daysLeftIn } from "./SpendHero.js";

interface Move {
  id: string;
  tone: string;
  icon: ReactNode;
  title: string;
  detail: string;
  cta: string;
  onClick: () => void;
}

const CHECK_IN_DAYS = 30;

const ICON = "size-[18px] stroke-current fill-none";
const icons = {
  income: (
    <svg viewBox="0 0 20 20" className={ICON} strokeWidth={1.7} strokeLinecap="round" aria-hidden="true">
      <path d="M10 4v12M4 10h12" />
    </svg>
  ),
  assign: (
    <svg viewBox="0 0 20 20" className={ICON} strokeWidth={1.7} aria-hidden="true">
      <circle cx="10" cy="10" r="6.5" />
      <circle cx="10" cy="10" r="2.5" />
    </svg>
  ),
  save: (
    <svg viewBox="0 0 20 20" className={ICON} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 15 15 5M8 5h7v7" />
    </svg>
  ),
  plan: (
    <svg viewBox="0 0 20 20" className={ICON} strokeWidth={1.7} strokeLinecap="round" aria-hidden="true">
      <rect x="3.5" y="4.5" width="13" height="12" rx="2.5" />
      <path d="M3.5 8.5h13M7 3v3M13 3v3" />
    </svg>
  ),
  checkIn: (
    <svg viewBox="0 0 20 20" className={ICON} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 10a6 6 0 1 1-1.76-4.24M16 4v3h-3" />
    </svg>
  ),
};

/** The few actions that matter most this month, worked out from the data. */
export function NextMoves({
  month,
  breakdown,
  incomeSet,
  onSetIncome,
}: {
  month: Month;
  breakdown: MonthBreakdown;
  incomeSet: boolean;
  onSetIncome: () => void;
}) {
  const { effective, source } = useBudgetView();
  const acks = useAppStore((s) => s.overspendAcks);
  const wealth = useAppStore((s) => s.wealth);
  const setScreen = useAppStore((s) => s.setSelectedScreen);
  const today = todayIso();
  const isNow = month === currentMonth();
  const daysLeft = daysLeftIn(month, today);
  const planAhead = isNow && daysLeft !== null && daysLeft <= 7;
  const nextMonth = addMonths(month, 1);

  const coachChanges = useMemo(() => {
    if (!planAhead) return null;
    const rows = categoryRows(effective, source, computeMonth(effective, nextMonth), acks, nextMonth);
    const plan = coachPlan({ budget: effective, rows, movements: wealth.movements, today });
    return plan.rows.filter((r) => r.verdict === "raise" || r.verdict === "lower").length;
  }, [planAhead, effective, source, acks, nextMonth, wealth.movements, today]);

  const liveAccounts = wealth.accounts.filter((a) => !a.archived);
  const hasSavingsAccounts = liveAccounts.some(isSavingsAccount);

  const lastCheckIn = wealth.snapshots.reduce<string | null>((a, s) => (!a || s.date > a ? s.date : a), null);
  const daysSinceCheckIn = useMemo(() => {
    const last = lastCheckIn ? parseIsoDateLocal(lastCheckIn) : null;
    const now = parseIsoDateLocal(today);
    return last && now ? Math.floor((now.getTime() - last.getTime()) / 86_400_000) : null;
  }, [lastCheckIn, today]);

  const moves: Move[] = [];
  if (!incomeSet) {
    moves.push({
      id: "income",
      tone: "--c-accent",
      icon: icons.income,
      title: `Add ${monthLabel(month).split(" ")[0]}'s income`,
      detail: "Everything else is measured against it.",
      cta: "Add",
      onClick: onSetIncome,
    });
  }
  if (breakdown.toBudgetSet) {
    // Savings come out of what's kept back, so moving money doesn't change what's left to assign.
    if (breakdown.notYetAssigned >= 1) {
      moves.push({
        id: "assign",
        tone: "--c-accent",
        icon: icons.assign,
        title: `Give ${formatGBP(breakdown.notYetAssigned)} a job`,
        detail: "Budget it, or lower your amount to budget to keep it for savings.",
        cta: "Assign",
        onClick: () => setScreen("budget"),
      });
    } else if (breakdown.notYetAssigned <= -1) {
      moves.push({
        id: "assign",
        tone: "--c-status-over",
        icon: icons.assign,
        title: `Budgets are ${formatGBP(-breakdown.notYetAssigned)} over your amount to budget`,
        detail: "Trim a budget, or raise the amount to budget.",
        cta: "Fix",
        onClick: () => setScreen("budget"),
      });
    }
    const toMove = roundMoney(breakdown.keptForSavings - breakdown.movedToSavings);
    if (incomeSet && hasSavingsAccounts && breakdown.keptForSavings >= 1 && toMove >= 1) {
      moves.push({
        id: "keep",
        tone: "--c-status-ok",
        icon: icons.save,
        title: `Move ${formatGBP(toMove)} to savings`,
        detail: `You're keeping ${formatGBP(breakdown.keptForSavings)} of your pay for savings. Pay yourself first.`,
        cta: "Move",
        onClick: () => openQuickAdd("transfer"),
      });
    }
  } else if (breakdown.notYetAssigned >= 1 && hasSavingsAccounts) {
    moves.push({
      id: "assign",
      tone: "--c-status-ok",
      icon: icons.save,
      title: `Give ${formatGBP(breakdown.notYetAssigned)} a job`,
      detail: "Budget it, or pay yourself first: a transfer into a savings account counts as assigned.",
      cta: "Move to savings",
      onClick: () => openQuickAdd("transfer"),
    });
  } else if (breakdown.notYetAssigned >= 1) {
    moves.push({
      id: "assign",
      tone: "--c-accent",
      icon: icons.assign,
      title: `Give ${formatGBP(breakdown.notYetAssigned)} a job`,
      detail: "People save more when money is earmarked for a named goal (Soman & Cheema, 2011).",
      cta: "Assign",
      onClick: () => setScreen("budget"),
    });
  } else if (savedAhead(breakdown) >= 1) {
    moves.push({
      id: "assign",
      tone: "--c-status-warn",
      icon: icons.assign,
      title: `${formatGBP(savedAhead(breakdown))} saved ahead of next pay`,
      detail: "You moved more to savings than was left after budgeting. Fine if a card you clear from next pay covers it; otherwise trim a budget.",
      cta: "Review",
      onClick: () => setScreen("budget"),
    });
  } else if (breakdown.notYetAssigned <= -1) {
    moves.push({
      id: "assign",
      tone: "--c-status-over",
      icon: icons.assign,
      title: `Budgets exceed income by ${formatGBP(-breakdown.notYetAssigned)}`,
      detail: "Trim a budget so the plan adds up.",
      cta: "Fix",
      onClick: () => setScreen("budget"),
    });
  }
  if (planAhead && coachChanges !== null) {
    moves.push({
      id: "plan",
      tone: "--c-status-info",
      icon: icons.plan,
      title: `Plan ${monthLabel(nextMonth).split(" ")[0]}`,
      detail:
        coachChanges > 0
          ? `${coachChanges} budget ${coachChanges === 1 ? "change" : "changes"} suggested from how you actually spend`
          : "Your budgets match how you actually spend",
      cta: "Review",
      onClick: () => openInsightsTab("coach"),
    });
  }
  if (isNow && liveAccounts.length > 0 && (daysSinceCheckIn === null || daysSinceCheckIn > CHECK_IN_DAYS)) {
    moves.push({
      id: "check-in",
      tone: "--c-status-warn",
      icon: icons.checkIn,
      title: "Update your balances",
      detail: lastCheckIn ? `Last check-in ${friendlyDayLabel(lastCheckIn)}` : "No balances recorded yet",
      cta: "Update",
      onClick: () => setScreen("wealth"),
    });
  }

  return (
    <section className="card h-full p-5">
      <h2 className="section-title">Next moves</h2>
      <p className="section-sub">What would make the biggest difference right now.</p>
      {moves.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 text-[13px] font-medium text-ink-soft">
          <span className="dot bg-status-ok" aria-hidden="true" />
          All caught up for {monthLabel(month).split(" ")[0]}
        </p>
      ) : (
        <ul role="list" className="mt-2 divide-y divide-ink/[0.07]">
          {moves.slice(0, 4).map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-3 last:pb-0">
              <span
                className="grid size-9 shrink-0 place-items-center rounded-xl"
                style={{ background: `rgb(var(${m.tone}) / 0.14)`, color: `rgb(var(${m.tone}))` }}
              >
                {m.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px]/5 font-semibold text-ink stat-num">{m.title}</p>
                <p className="text-[12px]/4 text-ink-muted text-pretty stat-num">{m.detail}</p>
              </div>
              <button type="button" className="btn-secondary btn-sm shrink-0" onClick={m.onClick}>
                {m.cta}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
