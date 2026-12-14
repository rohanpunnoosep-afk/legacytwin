"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Button, Chip } from "@/app/components/ui";
import { GenericMap } from "./GenericMap";
import { Feed, Lanes, Panel, Timeline } from "./Panels";
import { SystemMap } from "./SystemMap";
import { useLive } from "./useLive";

const VIEWS = [
  { id: "twin", label: "Digital twin" },
  { id: "legacy", label: "Legacy system" },
] as const;

const noSubscribe = () => () => {};

export default function TwinView() {
  const { state, system, events, pulses, now, error } = useLive();
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("twin");
  const [copied, setCopied] = useState(false);
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const build = state?.latest;
  const command = `claude mcp add --transport http legacytwin ${origin}/api/mcp`;
  const open = state?.questions.filter((q) => !q.resolved).length ?? 0;
  const sessionId = [...events].reverse().find((e) => e.kind === "twin" && e.data?.sessionId)?.data?.sessionId;
  const fidelity = Math.round(build?.fidelity ?? 0);

  return (
    <main className="min-h-screen bg-slate-50 p-4">
      <div className="mx-auto flex max-w-[1800px] flex-col gap-4">
        <header className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="min-w-0">
            <nav className="flex gap-3 text-xs text-indigo-600">
              <Link href="/board" className="hover:underline">← Board</Link>
              <Link href="/build" className="hover:underline">Build</Link>
              <a href="/erp" className="hover:underline">ERP view</a>
            </nav>
            <h1 className="text-lg font-bold">{system?.name ?? "LegacyTwin"}</h1>
            {build?.template && (
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <Chip tone="blue">{build.template.industry}</Chip> Looks like {build.template.looksLike}
              </p>
            )}
          </div>
          <span className="text-2xl font-bold text-indigo-600">{build ? `v${build.version}` : "no twin"}</span>
          <div className="w-40 text-xs">
            <p className="flex justify-between text-slate-500">
              Fidelity <span className="font-semibold text-slate-800">{build ? `${fidelity}/100` : "–"}</span>
            </p>
            <div role="meter" aria-label="Fidelity" aria-valuemin={0} aria-valuemax={100} aria-valuenow={fidelity} className="mt-1 h-2 rounded-full bg-slate-200">
              <div className="h-2 rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${fidelity}%` }} />
            </div>
          </div>
          <Chip tone={open ? "amber" : "green"}>
            {open} open question{open === 1 ? "" : "s"}
          </Chip>
          <div className="ml-auto min-w-0 max-w-full text-xs">
            <div className="flex items-center gap-2">
              <code className="min-w-0 overflow-x-auto whitespace-nowrap rounded-md bg-slate-900 px-2 py-1.5 text-slate-100">{command}</code>
              <Button
                onClick={() =>
                  navigator.clipboard.writeText(command).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                }
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            {typeof sessionId === "string" && (
              <p className="mt-1 break-all text-slate-500">
                Active twin URL: {origin}/api/twin/{sessionId}/odata
              </p>
            )}
          </div>
        </header>

        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-700">{error} (retrying)</p>}

        {!state ? (
          !error && <p className="text-sm text-slate-500">Loading…</p>
        ) : (
          <>
            {!build && (
              <div className="rounded-2xl border border-dashed border-indigo-300 bg-indigo-50 p-4 text-sm text-indigo-900">
                <p className="font-semibold">No twin yet.</p>
                <p className="break-words">
                  Connect from Claude Code: <code className="break-all">{command}</code>, or{" "}
                  <Link href="/board" className="underline">load the demo on the board</Link>.
                </p>
              </div>
            )}
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="flex min-w-0 flex-col gap-4">
                <Panel
                  title="Legacy system map"
                  aside={
                    <div role="group" aria-label="Twin vs legacy" className="flex gap-1 rounded-lg bg-slate-100 p-1">
                      {VIEWS.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          aria-pressed={view === v.id}
                          onClick={() => setView(v.id)}
                          className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium ${view === v.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  }
                >
                  {build?.template?.engine === "generic" ? (
                    <GenericMap state={state} pulses={pulses} now={now} view={view} />
                  ) : (
                    <SystemMap state={state} pulses={pulses} now={now} view={view} />
                  )}
                </Panel>
                <Lanes state={state} events={events} now={now} />
              </div>
              <Feed events={events} now={now} />
            </div>
            <Timeline builds={state.builds} />
          </>
        )}
      </div>
    </main>
  );
}
