"use client";

import type { ReactNode } from "react";
import type { AppState } from "@/app/components/api";
import { Box, Chip, Empty, type Tone } from "@/app/components/ui";
import type { AgentLogEntry, EventKind, LtEvent } from "@/lib/types";
import { ago } from "./useLive";

export function Panel({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const SETS: { id: AgentLogEntry["agentSet"]; label: string }[] = [
  { id: "architecture", label: "Architecture" },
  { id: "data", label: "Data" },
  { id: "docs", label: "Docs" },
];

const DROID_TONE: Record<string, Tone> = { running: "blue", done: "green", failed: "red" };

/** Latest status, message and check count per droid, from "droid" events. */
function droidRuns(events: LtEvent[]) {
  const runs = new Map<string, { status: string; message: string; checks: number }>();
  for (const e of events) {
    if (e.kind !== "droid") continue;
    const run = runs.get(e.actor) ?? { status: "running", message: "", checks: 0 };
    const status = e.data?.status;
    if (status === "running") run.checks = 0;
    if (status === "check") run.checks++;
    else if (typeof status === "string") run.status = status;
    run.message = e.message;
    runs.set(e.actor, run);
  }
  return [...runs].map(([actor, run]) => ({ actor, ...run }));
}

function Lane({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-slate-100 py-2 first:border-t-0 sm:flex-row sm:items-start">
      <h3 className="w-28 shrink-0 pt-0.5 text-xs font-semibold text-slate-600">{title}</h3>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs">{children}</div>
    </div>
  );
}

function Agent({ name, title, live, children }: { name: string; title?: string; live?: boolean; children?: ReactNode }) {
  return (
    <span title={title} className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 ${live ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-slate-50"}`}>
      {live && <span className="h-2 w-2 shrink-0 animate-ping rounded-full bg-sky-500" />}
      <span className="truncate font-mono text-[11px] text-slate-700">{name}</span>
      {children}
    </span>
  );
}

const waiting = <span className="text-slate-400">Waiting…</span>;

export function Lanes({ state, events, now }: { state: AppState; events: LtEvent[]; now: number }) {
  const runs = droidRuns(events);
  const setOf = (actor: string) => SETS.find((s) => actor.includes(s.id))?.id;
  const droids = (list: typeof runs) =>
    list.map((d) => (
      <Agent key={d.actor} name={d.actor} title={d.message} live={d.status === "running"}>
        <Chip tone={DROID_TONE[d.status] ?? "gray"}>
          droid {d.status}
          {d.checks > 0 && ` · ${d.checks} checks`}
        </Chip>
      </Agent>
    ));
  const sources = events.filter((e) => e.kind === "source").slice(-4);
  const calls = events.filter((e) => e.kind === "mcp").slice(-4).reverse();
  const other = runs.filter((d) => !setOf(d.actor));

  return (
    <Panel title="Agents at work">
      <Lane title="Input layer">
        {sources.map((e) => (
          <Agent key={e.id} name={e.message.replace(/^Read /, "")} title={e.message} />
        ))}
        {!sources.length && (state.sources.length ? <span className="text-slate-500">{state.sources.length} sources read</span> : waiting)}
      </Lane>
      {SETS.map((set) => {
        const log = state.latest?.agentLog.filter((a) => a.agentSet === set.id) ?? [];
        const agents = [...new Map(log.map((a) => [a.agent, a])).values()];
        const live = runs.filter((d) => setOf(d.actor) === set.id);
        return (
          <Lane key={set.id} title={set.label}>
            {agents.map((a) => (
              <Agent key={a.agent} name={a.agent} title={a.message}>
                {a.agent.startsWith("factory:") ? <Chip tone="blue">Factory droid</Chip> : a.usedLLM ? <Chip tone="green">LLM</Chip> : <Chip>fallback</Chip>}
              </Agent>
            ))}
            {droids(live)}
            {!agents.length && !live.length && waiting}
          </Lane>
        );
      })}
      {other.length > 0 && <Lane title="Factory">{droids(other)}</Lane>}
      <Lane title="MCP">
        {calls.map((e, i) => (
          <Agent key={e.id} name={e.actor.replace(/^mcp:/, "")} title={e.message} live={i === 0 && now - Date.parse(e.at) < 6000}>
            <span className="shrink-0 text-[10px] text-slate-400">{ago(e.at, now)}</span>
          </Agent>
        ))}
        {!calls.length && <span className="text-slate-400">No coding agent has called yet.</span>}
      </Lane>
    </Panel>
  );
}

const KINDS: Record<EventKind, { icon: string; color: string }> = {
  system: { icon: "⚙", color: "bg-slate-100 text-slate-700" },
  source: { icon: "📄", color: "bg-amber-100 text-amber-800" },
  build: { icon: "🔨", color: "bg-indigo-100 text-indigo-800" },
  question: { icon: "?", color: "bg-purple-100 text-purple-800" },
  mcp: { icon: "⌘", color: "bg-sky-100 text-sky-800" },
  twin: { icon: "⇄", color: "bg-emerald-100 text-emerald-800" },
  test: { icon: "✓", color: "bg-teal-100 text-teal-800" },
  finding: { icon: "!", color: "bg-red-100 text-red-800" },
  droid: { icon: "🤖", color: "bg-blue-100 text-blue-800" },
};

export function Feed({ events, now }: { events: LtEvent[]; now: number }) {
  return (
    <Panel title="Live activity">
      {!events.length && <Empty>Nothing has happened yet.</Empty>}
      <ol className="max-h-[32rem] space-y-1 overflow-y-auto text-xs xl:max-h-[52rem]">
        {[...events].reverse().map((e) => {
          const rejected = e.data?.outcome === "rejected" || e.data?.status === "failed";
          const bypass = e.data?.bypass === true;
          return (
            <li key={e.id} className={`flex gap-2 rounded-lg p-1.5 ${bypass ? "bg-amber-50" : rejected ? "bg-red-50" : ""}`}>
              <span role="img" aria-label={e.kind} className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${KINDS[e.kind]?.color}`}>
                {KINDS[e.kind]?.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex justify-between gap-2">
                  <span className="truncate font-semibold text-slate-700">{e.actor}</span>
                  <span className="shrink-0 text-slate-400">{ago(e.at, now)}</span>
                </p>
                <p className={`break-words ${rejected ? "text-red-700" : "text-slate-600"}`}>
                  {bypass && <Chip tone="amber">BYPASS</Chip>} {e.message}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

export function Timeline({ builds }: { builds: AppState["builds"] }) {
  return (
    <Panel title="Version timeline">
      {!builds.length && <Empty>No versions yet.</Empty>}
      <ol className="flex flex-col gap-3 sm:flex-row sm:overflow-x-auto sm:pb-2">
        {builds.map((b, i) => (
          <li key={b.version} className="shrink-0 sm:w-64">
            <Box className={i === builds.length - 1 ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200"}>
              <p className="flex items-baseline justify-between">
                <span className="text-base font-bold">v{b.version}</span>
                <a href={`/api/docs?version=${b.version}`} target="_blank" rel="noreferrer" className="text-indigo-600 underline">
                  docs
                </a>
              </p>
              <p className="text-slate-500">
                Fidelity {Math.round(b.fidelity)} · {new Date(b.builtAt).toLocaleTimeString()}
              </p>
              <ul className="mt-1 list-disc pl-4 text-slate-600">
                {b.changes.slice(0, 3).map((c, j) => (
                  <li key={j}>{c}</li>
                ))}
              </ul>
              {b.changes.length > 3 && (
                <p className="text-slate-400" title={b.changes.slice(3).join("\n")}>
                  +{b.changes.length - 3} more
                </p>
              )}
            </Box>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
