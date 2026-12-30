import { savedAhead } from "../app/derived.js";
import type { MonthBreakdown } from "../app/derived.js";
import { formatGBP, roundMoney } from "../app/utils/money.js";
import type { Explanation } from "./Explain.js";
import { carryParts, daysLeftIn, spendStatus } from "./SpendHero.js";
import type { Month } from "../types.js";

const signed = (n: number) => `${n < 0 ? "−" : ""}${formatGBP(Math.abs(n))}`;

export function explainLeftToSpend(b: MonthBreakdown, month: Month, monthName: string): Explanation {
  const status = spendStatus(b);
  const terms: Explanation["terms"] = [
    { label: "Spending budget", note: "What you budgeted across Needs + Wants", value: formatGBP(b.spendingBudget) },
  ];
  const carry = carryParts(b);
  if (carry.surplus > 0) {
    terms.push({ op: "+", label: "Carried in", note: "Unspent money rolled over in Pots", value: formatGBP(carry.surplus) });
  }
  if (carry.debt > 0) {
    terms.push({
      op: "−",
      label: "Earlier overspend",
      note: "Unpaid overspend carried from previous months",
      value: formatGBP(carry.debt),
      tone: "--c-status-over",
    });
  }
  terms.push({ op: "−", label: `Spent in ${monthName}`, note: "Everything logged against Needs + Wants", value: formatGBP(b.spendingSpent) });

  const days = daysLeftIn(month);
  const pct = Math.round(Math.min(999, status.usedFraction * 100));
  const over = b.leftToSpend < 0;
  return {
    title: "Left to spend",
    context: `${pct}% of ${formatGBP(status.reference)} used · ${status.label}`,
    terms,
    result: { label: "Left to spend", value: signed(b.leftToSpend), tone: over ? "--c-status-over" : undefined },
    segments: over
      ? [
          { label: "Covered", value: status.reference, display: formatGBP(status.reference), tone: "--c-ink-faint" },
          { label: "Over", value: -b.leftToSpend, display: formatGBP(-b.leftToSpend), tone: "--c-status-over" },
        ]
      : [
          { label: "Spent", value: b.spendingSpent, display: formatGBP(b.spendingSpent), tone: status.cssVar },
          { label: "Left", value: b.leftToSpend, display: formatGBP(b.leftToSpend), tone: "--c-ink-faint" },
        ],
    note:
      days !== null && b.leftToSpend > 0
        ? `With ${days} ${days === 1 ? "day" : "days"} left in ${monthName}, that's about ${formatGBP(b.leftToSpend / days)} a day.`
        : over
          ? "You've spent more than the spending budget. Move money from another category or cover it from what's not yet assigned."
          : undefined,
  };
}

export function explainLeftThisMonth(b: MonthBreakdown, monthName: string): Explanation {
  const terms: Explanation["terms"] = [
    { label: "Spending budget", note: `What you budgeted for ${monthName} across Needs + Wants`, value: formatGBP(b.spendingBudget) },
  ];
  if (b.spendingDebtCarry < 0) {
    terms.push({
      op: "−",
      label: "Earlier overspend",
      note: "Unpaid overspend carried from previous months",
      value: formatGBP(-b.spendingDebtCarry),
      tone: "--c-status-over",
    });
  }
  terms.push({ op: "−", label: `Spent in ${monthName}`, note: "Everything logged against Needs + Wants", value: formatGBP(b.spendingSpent) });
  const surplus = roundMoney(b.spendingCarry - b.spendingDebtCarry);
  return {
    title: `Left from ${monthName}'s budget`,
    context: "Ignores money carried in from Pots",
    terms,
    result: {
      label: "Left this month",
      value: signed(b.leftThisMonth),
      tone: b.leftThisMonth < 0 ? "--c-status-over" : undefined,
    },
    note:
      surplus > 0
        ? `The ${formatGBP(surplus)} carried in from Pots is still yours — it's counted in Left to spend, just not here.`
        : undefined,
  };
}

export function explainNotYetAssigned(b: MonthBreakdown, monthName: string): Explanation {
  let tone: string | undefined = b.notYetAssigned < 0 ? "--c-status-over" : undefined;
  if (b.toBudgetSet) {
    return {
      title: "Not yet assigned",
      context: monthName,
      terms: [
        { label: "To budget", note: "The amount you chose to budget this month", value: formatGBP(b.toBudget) },
        { op: "−", label: "Budgeted", note: "Given a job across your categories", value: formatGBP(b.spendingBudget) },
      ],
      result: { label: "Not yet assigned", value: signed(b.notYetAssigned), tone },
      segments: segmentsOf(b.spendingBudget, b.notYetAssigned),
      note:
        b.keptForSavings > 0
          ? `Savings come from the ${formatGBP(b.keptForSavings)} of income you keep back, so transfers to savings don't change this number.`
          : undefined,
    };
  }
  const terms: Explanation["terms"] = [
    { label: "Income", note: "What you took home after tax", value: formatGBP(b.income) },
    { op: "−", label: "Budgeted", note: "Given a job across your categories", value: formatGBP(b.spendingBudget) },
  ];
  const ahead = savedAhead(b);
  if (ahead > 0) tone = "--c-status-warn";
  if (b.movedToSavings > 0) {
    terms.push({ op: "−", label: "Moved to savings", note: "Transfers into savings accounts", value: formatGBP(b.movedToSavings), tone: "--c-status-ok" });
  }
  return {
    title: "Not yet assigned",
    context: monthName,
    terms,
    result: { label: "Not yet assigned", value: signed(b.notYetAssigned), tone },
    segments: [
      { label: "Budgeted", value: b.spendingBudget, display: formatGBP(b.spendingBudget), tone: "--c-accent" },
      ...(b.movedToSavings > 0
        ? [{ label: "Saved", value: b.movedToSavings, display: formatGBP(b.movedToSavings), tone: "--c-status-ok" }]
        : []),
      ...(b.notYetAssigned > 0
        ? [{ label: "Unassigned", value: b.notYetAssigned, display: formatGBP(b.notYetAssigned), tone: "--c-ink-faint" }]
        : []),
    ],
    note:
      ahead > 0
        ? `This is negative because you moved ${formatGBP(ahead)} more to savings than was left after budgeting. If a card you clear from next month's pay is covering this month's spending, that's expected. Otherwise it's coming out of cash you already had.`
        : b.notYetAssigned < 0
        ? "You've given out more than came in. Trim a budget to bring this back to zero."
        : b.notYetAssigned === 0
          ? "Every pound has a job."
          : "Give this money a job by budgeting it or moving it to savings.",
  };
}

function segmentsOf(budgeted: number, rest: number) {
  return [
    { label: "Budgeted", value: budgeted, display: formatGBP(budgeted), tone: "--c-accent" },
    ...(rest > 0 ? [{ label: "Unassigned", value: rest, display: formatGBP(rest), tone: "--c-ink-faint" }] : []),
  ];
}

export function explainKeptForSavings(b: MonthBreakdown, monthName: string): Explanation {
  return {
    title: "Kept for savings",
    context: monthName,
    terms: [
      { label: "Income", note: "What you took home after tax", value: formatGBP(b.income) },
      { op: "−", label: "To budget", note: "The amount you chose to budget", value: formatGBP(b.toBudget) },
    ],
    result: {
      label: "Kept for savings",
      value: signed(b.keptForSavings),
      tone: b.keptForSavings < 0 ? "--c-status-over" : "--c-status-ok",
    },
    note:
      b.keptForSavings < 0
        ? "You're budgeting more than your income."
        : b.movedToSavings > 0
          ? `${formatGBP(b.movedToSavings)} has been moved into savings accounts so far.`
          : "Nothing has been moved into a savings account yet this month.",
  };
}

export function explainSavingsRate(moved: number, income: number, guide: number, monthName: string): Explanation {
  const rate = income > 0 ? moved / income : 0;
  const target = roundMoney(income * guide);
  return {
    title: "Of income",
    context: monthName,
    terms: [
      { label: `Moved in ${monthName}`, note: "Transfers into savings accounts", value: formatGBP(moved), tone: "--c-status-ok" },
      { op: "÷", label: "Income", note: "What you took home after tax", value: formatGBP(income) },
    ],
    result: { label: "Share of income saved", value: `${Math.round(rate * 100)}%` },
    segments: [
      { label: "Saved", value: Math.min(moved, income), display: formatGBP(moved), tone: "--c-status-ok" },
      { label: "Rest of income", value: Math.max(0, income - moved), display: formatGBP(Math.max(0, income - moved)), tone: "--c-ink-faint" },
    ],
    note:
      rate >= guide
        ? `At or above the ${Math.round(guide * 100)}% rule of thumb (${formatGBP(target)}).`
        : `The ${Math.round(guide * 100)}% rule of thumb would be ${formatGBP(target)}.`,
  };
}

export function explainNetWorth(assets: number, liabilities: number, netWorth: number, asOf: string): Explanation {
  return {
    title: "Net worth",
    context: asOf,
    terms: [
      { label: "Assets", note: "Cash, savings, investments, pensions and property", value: formatGBP(assets) },
      { op: "−", label: "Debts", note: "Loans, credit cards and anything you owe", value: formatGBP(liabilities), tone: "--c-debt" },
    ],
    result: { label: "Net worth", value: signed(netWorth), tone: netWorth < 0 ? "--c-debt" : undefined },
    segments: [
      { label: "Assets", value: assets, display: formatGBP(assets), tone: "--c-asset-invest" },
      { label: "Debts", value: liabilities, display: formatGBP(liabilities), tone: "--c-debt" },
    ],
  };
}
