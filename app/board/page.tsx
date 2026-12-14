"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, type AppState } from "@/app/components/api";
import { Gate } from "@/app/components/Gate";
import { Inputs } from "@/app/components/Inputs";
import { Tester } from "@/app/components/Tester";
import { Twin } from "@/app/components/Twin";
import { Button, useAction } from "@/app/components/ui";

export default function Home() {
  const [state, setState] = useState<AppState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0); // bumps on reset to clear panel-local state

  const refresh = useCallback(
    () =>
      api<AppState>("/api/state", undefined, "GET").then(
        (s) => { setState(s); setLoadError(null); },
        (e: Error) => setLoadError(e.message),
      ),
    [],
  );
  useEffect(() => { refresh(); }, [refresh]);
  const reset = useAction(refresh);
  const error = loadError ?? reset.error;

  return (
    <main className="mx-auto w-full max-w-[1800px] p-4">
      <header className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">LegacyTwin</h1>
          <p className="text-sm text-slate-500">Test your code and agents against a digital twin of your ERP, never the real one.</p>
        </div>
        <Link href="/twin" className="ml-auto text-xs font-medium text-indigo-600 hover:underline">Open visual view →</Link>
        <Button
          disabled={!!reset.busy}
          onClick={() => reset.run("reset", async () => { await api("/api/reset", {}); setEpoch((n) => n + 1); })}
        >
          Reset
        </Button>
      </header>
      {error && (
        <p role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-700">
          {error} <button type="button" className="cursor-pointer underline" onClick={() => refresh()}>Retry</button>
        </p>
      )}
      {!state ? (
        !loadError && <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <div key={`${epoch}-${state.templateId}`}className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Inputs state={state} refresh={refresh} />
          <Twin state={state} refresh={refresh} />
          <Tester state={state} refresh={refresh} />
          <Gate state={state} refresh={refresh} />
        </div>
      )}
    </main>
  );
}
