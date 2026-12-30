import type { ReactNode } from "react";

export interface StatTile {
  label: string;
  value: ReactNode;
  /** CSS colour variable for the value, e.g. "--c-status-ok". */
  tone?: string;
}

/**
 * Hairline-separated figures for a hero card. Three columns when the card
 * has room; label/value rows when it doesn't, so nothing truncates.
 */
export function StatTiles({ items, className }: { items: StatTile[]; className?: string }) {
  return (
    <div className={`@container ${className ?? ""}`}>
      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-ink/[0.07] bg-ink/[0.07] @sm:grid-cols-3">
        {items.map((t) => (
          <div
            key={t.label}
            className="flex min-w-0 items-baseline justify-between gap-3 bg-surface-card/80 px-3 py-2.5 @sm:block @sm:py-3"
          >
            <dt className="truncate text-[12px] font-medium text-ink-muted">{t.label}</dt>
            <dd
              className="shrink-0 text-[15px] font-semibold text-ink stat-num @sm:mt-1 @sm:truncate @sm:text-[16px]"
              style={t.tone ? { color: `rgb(var(${t.tone}))` } : undefined}
            >
              {t.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
