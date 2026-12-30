import { useEffect, useSyncExternalStore } from "react";
import { useAppStore } from "../app/store.js";
import { EntryModal } from "./EntryModal.js";
import type { EntryKind } from "./EntryModal.js";

/**
 * Global "new entry" sheet. A module-level store (like Toast) so any screen,
 * the dock, or the sidebar can open it without prop plumbing.
 */
interface QuickAddState {
  open: boolean;
  kind: EntryKind | null;
}

let current: QuickAddState = { open: false, kind: null };
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): QuickAddState {
  return current;
}

export function openQuickAdd(kind?: EntryKind): void {
  current = { open: true, kind: kind ?? null };
  emit();
}

function closeQuickAdd(): void {
  current = { ...current, open: false };
  emit();
}

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

export function QuickAddHost() {
  const s = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const categories = useAppStore((st) => st.budget.categories);
  const month = useAppStore((st) => st.ui.selectedMonth);
  const lastCategoryId = useAppStore((st) => st.ui.lastUsedCategoryId);

  // "N" opens a new entry from anywhere, unless the user is typing or a dialog is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (isTypingTarget(e.target) || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      openQuickAdd();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <EntryModal
      open={s.open}
      onClose={closeQuickAdd}
      editing={null}
      month={month}
      categories={categories}
      defaultCategoryId={lastCategoryId ?? categories[0]?.id ?? null}
      initialKind={s.kind ?? (categories.length === 0 ? "income" : "spend")}
    />
  );
}

export function PlusIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path className="stroke-current fill-none" strokeWidth={2.2} strokeLinecap="round" d="M12 5v14M5 12h14" />
    </svg>
  );
}
