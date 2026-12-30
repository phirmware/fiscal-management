import { useEffect, useState } from "react";
import { useAppStore } from "../app/store.js";
import { showToast } from "./Toast.js";

/**
 * Dev server only: offers the newest gitignored data/*.json export for
 * one-click import. Renders nothing in production builds.
 */
export function LocalDataImport() {
  return import.meta.env.DEV ? <LocalDataCard /> : null;
}

function LocalDataCard() {
  const importJson = useAppStore((s) => s.importJson);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/__local-data")
      .then((r) => (r.ok ? r.json() : null))
      .then((meta: { name: string } | null) => {
        if (live && meta) setName(meta.name);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!name) return null;

  async function load() {
    setBusy(true);
    try {
      const res = await fetch("/__local-data/json");
      importJson(await res.text());
      showToast(`Loaded ${name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not load local data");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-4 flex items-center justify-between gap-3" data-testid="local-data-import">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink tracking-tight">Local data found</p>
        <p className="text-[12px] text-ink-muted truncate">{name} · dev only · replaces current data</p>
      </div>
      <button type="button" className="btn-secondary shrink-0" disabled={busy} onClick={load}>
        {busy ? "Loading…" : "Load"}
      </button>
    </div>
  );
}
