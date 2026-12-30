import { useEffect } from "react";
import { useAppStore } from "./store.js";
import type { ThemePreference } from "./state.js";

type AppliedTheme = Exclude<ThemePreference, "system">;

function resolveTheme(pref: ThemePreference): AppliedTheme {
  if (pref === "system") {
    if (typeof window === "undefined") return "light";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return pref;
}

function metaColourFor(theme: AppliedTheme): string {
  switch (theme) {
    case "light":
      return "#f3f2ed";
    case "dark":
      return "#0b0b0f";
    case "liquid":
      return "#06070d";
    case "ocean":
      return "#061420";
    case "forest":
      return "#07140f";
    case "plum":
      return "#140a1c";
    case "espresso":
      return "#16100c";
  }
}

function apply(theme: AppliedTheme) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", metaColourFor(theme));
}

export function useTheme(): void {
  const pref = useAppStore((s) => s.ui.theme);
  useEffect(() => {
    apply(resolveTheme(pref));
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => apply(resolveTheme(pref));
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [pref]);
}
