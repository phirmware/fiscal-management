import { useState } from "react";
import type { CategoryRow as CategoryRowData, StatusBucket } from "../app/derived.js";
import { formatGBP, parseMoneyInput, roundMoney } from "../app/utils/money.js";
import { useAppStore } from "../app/store.js";
import { monthLabel } from "../app/utils/month.js";

const GROUP_BG: Record<string, string> = {
  Needs: "bg-group-needs",
  Wants: "bg-group-wants",
  Savings: "bg-group-savings",
};

const STATUS_DOT: Record<StatusBucket, string> = {
  ok: "bg-status-ok",
  close: "bg-status-warn",
  full: "bg-status-full",
  over: "bg-status-over",
  empty: "bg-ink-faint",
};

function statusLabel(row: CategoryRowData): string {
  const savings = row.group === "Savings";
  switch (row.status) {
    case "ok":
      return savings ? "To move" : "On track";
    case "close":
      return savings ? "Nearly moved" : "Running low";
    case "full":
      return savings ? "Moved" : "Used up";
    case "over":
      return "Over";
    case "empty":
      return "Not set";
  }
}

// Moving a savings target in full is the plan working, not a warning.
function toneOf(row: CategoryRowData): StatusBucket {
  return row.status === "full" && row.group === "Savings" ? "ok" : row.status;
}

const STATUS_PILL: Record<StatusBucket, string> = {
  ok: "bg-status-okSoft text-status-ok",
  close: "bg-status-warnSoft text-status-warn",
  full: "bg-status-fullSoft text-status-full",
  over: "bg-status-overSoft text-status-over",
  empty: "bg-surface-sunken text-ink-muted",
};

const STATUS_VAR: Record<StatusBucket, string> = {
  ok: "--c-status-ok",
  close: "--c-status-warn",
  full: "--c-status-full",
  over: "--c-status-over",
  empty: "--c-ink-faint",
};

interface Props {
  row: CategoryRowData;
  month: string;
  onResolveOverspend?: () => void;
}

export function CategoryRow({ row, month, onResolveOverspend }: Props) {
  const setBudget = useAppStore((s) => s.setBudget);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>("");

  const isPrefilled = row.prefillSourceMonth !== null;
  const reference = Math.max(0, row.budgeted + row.carryIn);
  const rawUsedPct = reference <= 0 ? (row.spent > 0 ? 100 : 0) : (row.spent / reference) * 100;
  const usedPct = Math.min(100, rawUsedPct);
  const groupSpine = GROUP_BG[row.group] ?? "bg-ink-faint";
  const tone = toneOf(row);
  const statusVar = STATUS_VAR[tone];

  // The input edits the planned budget. This month's moves and overspend
  // fixes sit on top of it, so they aren't baked into the plan on save.
  const planned = roundMoney(row.budgeted - row.adjustment);

  function startEdit() {
    setDraft(planned > 0 ? String(planned) : "");
    setEditing(true);
  }

  function commit() {
    const v = parseMoneyInput(draft);
    if (v !== null) setBudget(row.categoryId, month, v);
    setEditing(false);
  }

  const availableNegative = row.available < 0;
  const showGlow = tone === "full" || tone === "over";

  return (
    <div className="ledger-row">
      <div className={`ledger-rail ${groupSpine}`} aria-hidden="true" />

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-[15px] font-semibold tracking-tight text-ink truncate">
                {row.name}
              </h3>
              <span className="text-[11px] text-ink-muted whitespace-nowrap">{row.type}</span>
              {row.archived && (
                <span className="pill bg-surface-sunken text-ink-muted" title="Archived — shown because money moved through it this month">
                  archived
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span
                className={`text-display-md stat-num ${
                  availableNegative ? "text-status-over" : "text-ink"
                } ${isPrefilled ? "italic" : ""}`}
              >
                {availableNegative ? "−" : ""}
                {formatGBP(Math.abs(row.available))}
              </span>
              <span className="text-[12px] text-ink-muted">
                {availableNegative ? "over" : "available"}
              </span>
            </div>
          </div>
          <span
            className={`pill ${STATUS_PILL[tone]} gap-1.5 px-2 py-0.5 border border-current/10`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[tone]}`}
              aria-hidden="true"
            />
            {statusLabel(row)}
          </span>
        </div>

        <div
          className="mt-3 relative h-2.5 rounded-full bg-surface-sunken/80 overflow-hidden"
          style={
            showGlow
              ? { boxShadow: `inset 0 0 0 1px rgb(var(${statusVar}) / 0.18)` }
              : undefined
          }
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full bar-anim transition-[width] duration-500 ease-out"
            style={{
              width: `${usedPct}%`,
              background: `linear-gradient(90deg,
                rgb(var(${statusVar}) / 0.78) 0%,
                rgb(var(${statusVar})) 100%)`,
              boxShadow: showGlow
                ? `0 0 0 1px rgb(var(${statusVar}) / 0.35), 0 4px 12px -2px rgb(var(${statusVar}) / 0.4)`
                : undefined,
            }}
            aria-hidden="true"
          />
          {/* Subtle inner highlight on the bar fill */}
          {usedPct > 0 && (
            <div
              className="absolute inset-0 rounded-full pointer-events-none"
              style={{
                background:
                  "linear-gradient(180deg, rgb(255 255 255 / 0.22), rgb(255 255 255 / 0) 55%)",
                width: `${usedPct}%`,
              }}
              aria-hidden="true"
            />
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-[12px]">
          <div className="text-ink-muted stat-num">
            <span className="font-semibold text-ink">{formatGBP(row.spent)}</span>
            <span className="mx-1.5 text-ink-faint">of</span>
            {editing ? (
              <input
                className="input-base !inline !w-24 !py-1 !px-2 !text-[13px] !font-semibold stat-num"
                type="text"
                name={`budget-${row.categoryId}`}
                inputMode="decimal"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onFocus={(e) => e.target.select()}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commit();
                  if (e.key === "Escape") setEditing(false);
                }}
                aria-label={`Budget for ${row.name}`}
              />
            ) : row.budgeted === 0 && row.adjustment === 0 ? (
              <button
                type="button"
                onClick={startEdit}
                className="font-semibold text-accent hover:underline underline-offset-2
                  focus-ring rounded"
              >
                Set budget
              </button>
            ) : (
              <button
                type="button"
                onClick={startEdit}
                className={`font-semibold border-b border-dashed focus-ring rounded
                  ${
                    isPrefilled
                      ? "text-ink-soft border-accent/50 italic"
                      : "text-ink border-ink-faint"
                  }`}
              >
                {formatGBP(row.budgeted)}
              </button>
            )}
            {row.group === "Savings" && row.budgeted !== 0 && !editing && <span className="ml-1">moved</span>}
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            {row.carryIn !== 0 && (
              <span
                className={`pill ${
                  row.carryIn > 0
                    ? "bg-status-okSoft text-status-ok"
                    : "bg-status-overSoft text-status-over"
                }`}
                title={
                  row.carryIn > 0
                    ? "Carried in from previous months"
                    : "Unpaid overspend carried in from previous months — it comes off what you can spend until paid off"
                }
              >
                {row.carryIn > 0 ? "+" : "−"}
                {formatGBP(Math.abs(row.carryIn))} carried
              </span>
            )}
            {row.adjustment !== 0 && (
              <span
                className="pill bg-surface-sunken text-ink-soft stat-num"
                title={`Planned ${formatGBP(planned)} · moved this month ${row.adjustment > 0 ? "+" : "−"}${formatGBP(Math.abs(row.adjustment))}`}
              >
                {row.adjustment > 0 ? "+" : "−"}
                {formatGBP(Math.abs(row.adjustment))} moved
              </span>
            )}
            {isPrefilled && row.budgeted > 0 && (
              <span className="pill bg-accent-soft text-accent">
                from {monthLabel(row.prefillSourceMonth!)}
              </span>
            )}
          </div>
        </div>

        {editing && row.adjustment !== 0 && (
          <p className="mt-2 text-[11px] text-ink-muted">
            Editing the planned budget. This month's {row.adjustment > 0 ? "+" : "−"}
            {formatGBP(Math.abs(row.adjustment))} moved stays on top.
          </p>
        )}

        {isPrefilled && row.budgeted > 0 && !availableNegative && (
          <p className="mt-2 text-[11px] text-ink-muted">
            Showing last month's budget — tap to confirm or change.
          </p>
        )}

        {availableNegative && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-status-over/20 bg-status-overSoft/40 px-3 py-2">
            <span className="text-[12px] text-status-over font-medium">
              {row.acknowledged
                ? "Overspend accepted — it carries forward until paid off."
                : `Over by ${formatGBP(-row.available)}`}
            </span>
            {onResolveOverspend && (
              <button type="button" className="btn-secondary btn-sm" onClick={onResolveOverspend}>
                {row.acknowledged ? "Pay off" : "Resolve"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
