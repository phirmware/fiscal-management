import type { ReactNode } from "react";
import { useAppStore } from "../app/store.js";
import type { Screen } from "../app/store.js";
import { BottomNav, SideNav } from "./BottomNav.js";
import { MonthSwitcher } from "./MonthSwitcher.js";

function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="3" className="stroke-current fill-none" strokeWidth={1.8} />
      <path
        className="stroke-current fill-none"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.4 15a1.6 1.6 0 0 0 .3 1.7l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.6 1.6 0 0 0-1.7-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.7.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.6 1.6 0 0 0 .3-1.7 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.7l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.6 1.6 0 0 0 1.7.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5h.1a1.6 1.6 0 0 0 1.7-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.6 1.6 0 0 0-.3 1.7v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z"
      />
    </svg>
  );
}

const SCREEN_TITLES: Record<Screen, string> = {
  home: "Home",
  budget: "Budget",
  transactions: "Activity",
  wealth: "Wealth",
  insights: "Insights",
  settings: "Settings",
};

export function AppShell({ children }: { children: ReactNode }) {
  const screen = useAppStore((s) => s.selectedScreen);
  const setSelectedScreen = useAppStore((s) => s.setSelectedScreen);
  const onSettings = screen === "settings";
  return (
    <div className="isolate relative flex min-h-full flex-col antialiased lg:pl-64">
      <aside className="app-sidebar fixed inset-y-0 left-0 z-20 flex w-64 flex-col gap-8 px-4 py-6 max-lg:hidden print:hidden">
        <div className="flex items-center gap-2.5 px-3">
          <img src="/icon.svg" alt="" className="size-7 shrink-0 rounded-lg" />
          <span className="text-[15px] font-semibold tracking-tight text-ink">Budget</span>
        </div>
        <SideNav />
        <div className="mt-auto">
          <button
            type="button"
            onClick={() => setSelectedScreen("settings")}
            aria-current={onSettings ? "page" : undefined}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm/6 font-medium focus-ring ${
              onSettings ? "bg-ink/[0.06] text-ink" : "text-ink-soft hover:bg-ink/[0.04] hover:text-ink"
            }`}
          >
            <SettingsIcon className={`size-5 shrink-0 ${onSettings ? "text-accent" : "text-ink-muted"}`} />
            Settings
          </button>
        </div>
      </aside>

      {/*
        Header spans the full content width so the blurred background extends edge-to-edge
        on wide screens; its content is the one that's centered + capped.
      */}
      <header
        className="app-chrome sticky top-0 z-10 w-full
          after:content-[''] after:absolute after:inset-x-0 after:bottom-0
          after:h-px after:bg-surface-border/60"
      >
        <div className="mx-auto flex max-w-phone items-center gap-2 px-4 pb-3.5 pt-3 lg:max-w-content lg:gap-6 lg:px-8 lg:py-4">
          <h1 className="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight text-ink max-lg:hidden">
            {SCREEN_TITLES[screen]}
          </h1>
          <div className="min-w-0 flex-1 lg:w-80 lg:flex-none">
            <MonthSwitcher />
          </div>
          <button
            type="button"
            onClick={() => setSelectedScreen(onSettings ? "home" : "settings")}
            className={`btn-icon !min-h-[52px] !min-w-[52px] rounded-[18px] border transition lg:hidden
              ${onSettings ? "bg-accent/15 text-accent border-accent/25" : "bg-surface-card/60 border-surface-border/70 text-ink-soft"}`}
            style={{ boxShadow: "var(--shadow-card)" }}
            aria-label={onSettings ? "Close settings" : "Settings"}
            aria-pressed={onSettings}
          >
            <SettingsIcon className="size-5 shrink-0" />
          </button>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-phone flex-1 flex-col lg:max-w-content">
        <main className="flex-1 overflow-y-auto px-4 pb-32 pt-6 lg:px-8 lg:pb-16 lg:pt-8">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
