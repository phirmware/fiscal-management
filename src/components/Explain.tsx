import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { Modal } from "./Modal.js";

export type ExplainOp = "+" | "−" | "×" | "÷";

export interface ExplainTerm {
  /** Operator applied to this term; omit on the first term. */
  op?: ExplainOp;
  label: string;
  note?: string;
  value: string;
  /** CSS colour variable for the value, e.g. "--c-status-over". */
  tone?: string;
}

export interface ExplainSegment {
  label: string;
  value: number;
  display: string;
  /** CSS colour variable, e.g. "--c-status-ok". */
  tone: string;
}

export interface Explanation {
  /** The figure's name, e.g. "Left to spend". */
  title: string;
  /** Context under the result, e.g. "December". */
  context?: string;
  terms: ExplainTerm[];
  result: { label: string; value: string; tone?: string };
  /** Optional proportional bar under the sum. */
  segments?: ExplainSegment[];
  note?: ReactNode;
}

const color = (tone?: string) => (tone ? { color: `rgb(var(${tone}))` } : undefined);

function SegmentBar({ segments }: { segments: ExplainSegment[] }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  if (total <= 0) return null;
  return (
    <div className="mt-5">
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-ink/[0.06]">
        {segments.map((s) =>
          s.value > 0 ? (
            <div
              key={s.label}
              className="bar-anim h-full first:rounded-l-full last:rounded-r-full"
              style={{ width: `${(s.value / total) * 100}%`, background: `rgb(var(${s.tone}))` }}
            />
          ) : null,
        )}
      </div>
      <ul role="list" className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-[12px] text-ink-muted">
            <span className="size-2 shrink-0 rounded-full" style={{ background: `rgb(var(${s.tone}))` }} />
            {s.label}
            <span className="font-semibold text-ink stat-num">{s.display}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExplainBody({ e }: { e: Explanation }) {
  const rise = (i: number) => ({ "--rise-i": i }) as CSSProperties;
  return (
    <div className="pt-1">
      <div className="card-hero relative overflow-hidden rounded-2xl px-5 py-5">
        <p className="section-eyebrow">{e.result.label}</p>
        <p className="mt-1.5 text-display-lg stat-num text-ink" style={color(e.result.tone)}>
          {e.result.value}
        </p>
        {e.context && <p className="mt-1 text-[12px] text-ink-muted">{e.context}</p>}
        {e.segments && <SegmentBar segments={e.segments} />}
      </div>

      <p className="mt-5 text-[12px] font-semibold text-ink-muted">How it's worked out</p>
      <ol role="list" className="mt-2 rounded-2xl bg-surface-sunken/60 px-4 py-1.5 ring-1 ring-inset ring-ink/[0.05]">
        {e.terms.map((t, i) => (
          <li
            key={t.label}
            className="rise flex items-baseline gap-3 border-b border-dashed border-ink/[0.09] py-3 last:border-b-0"
            style={rise(i + 1)}
          >
            <span className="w-4 shrink-0 text-center text-[16px] font-semibold text-ink-muted stat-num" aria-hidden="true">
              {t.op ?? ""}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium text-ink">
                {t.op && <span className="sr-only">{opWord[t.op]} </span>}
                {t.label}
              </p>
              {t.note && <p className="mt-0.5 text-[12px]/4 text-ink-muted text-pretty">{t.note}</p>}
            </div>
            <span className="shrink-0 text-[14px] font-semibold text-ink stat-num" style={color(t.tone)}>
              {t.value}
            </span>
          </li>
        ))}
      </ol>
      <div
        className="rise mt-2 flex items-baseline gap-3 rounded-2xl px-4 py-3.5 ring-1 ring-inset ring-accent/25"
        style={{ ...rise(e.terms.length + 1), background: "rgb(var(--c-accent) / 0.08)" }}
      >
        <span className="w-4 shrink-0 text-center text-[16px] font-semibold text-accent" aria-hidden="true">
          =
        </span>
        <p className="min-w-0 flex-1 text-[14px] font-semibold text-ink">
          <span className="sr-only">equals </span>
          {e.result.label}
        </p>
        <span className="shrink-0 text-[16px] font-semibold text-ink stat-num" style={color(e.result.tone)}>
          {e.result.value}
        </span>
      </div>

      {e.note && <p className="mt-4 text-[12px]/5 text-ink-muted text-pretty">{e.note}</p>}
    </div>
  );
}

const opWord: Record<ExplainOp, string> = { "+": "plus", "−": "minus", "×": "times", "÷": "divided by" };

/** Small ⓘ next to a figure; opens a sheet showing how the figure is calculated. */
export function InfoButton({ explain, className }: { explain: () => Explanation; className?: string }) {
  const [open, setOpen] = useState(false);
  const e = open ? explain() : null;
  return (
    <>
      <button
        type="button"
        onClick={(ev) => {
          ev.stopPropagation();
          setOpen(true);
        }}
        className={`group relative inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle focus-ring ${className ?? ""}`}
        aria-label="How is this calculated?"
        title="How is this calculated?"
      >
        <svg viewBox="0 0 16 16" className="size-4 fill-ink-faint group-hover:fill-ink-soft" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M15 8A7 7 0 1 1 1 8a7 7 0 0 1 14 0ZM9 5a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM6.75 8a.75.75 0 0 0 0 1.5h.75v1.75a.75.75 0 0 0 1.5 0v-2.5A.75.75 0 0 0 8.25 8h-1.5Z"
            clipRule="evenodd"
          />
        </svg>
        <span
          className="absolute left-1/2 top-1/2 size-12 -translate-x-1/2 -translate-y-1/2 [@media(pointer:fine)]:hidden"
          aria-hidden="true"
        />
      </button>
      {e &&
        createPortal(
          <Modal open onClose={() => setOpen(false)} title={`How “${e.title}” is calculated`}>
            <ExplainBody e={e} />
          </Modal>,
          document.body,
        )}
    </>
  );
}
