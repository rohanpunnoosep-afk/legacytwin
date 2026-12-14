"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLive } from "@/app/twin/useLive";
import type { LtEvent } from "@/lib/types";

const LANES = [
  { id: "architecture", title: "Architecture droid" },
  { id: "data", title: "Data droid" },
  { id: "docs", title: "Docs droid" },
] as const;
const STAGGER_MS = 350;

const laneOf = (e: LtEvent) => /architecture|data|docs/.exec(String(e.data?.agentSet ?? e.actor))?.[0] ?? "validator";
const isStart = (e: LtEvent) => e.data?.status === "start";
const isBuilt = (e: LtEvent) => e.actor === "twin-builder" && typeof e.data?.version === "number";

/** Events of the newest build. A Factory run begins with the architecture droid, before the app's own start event. */
function latestRun(all: LtEvent[]) {
  const events = all.filter((e) => e.kind === "build" || e.kind === "droid");
  const droidStart = (e: LtEvent) => e.actor === "factory:architecture-droid" && e.data?.status === "running";
  let from = events.findLastIndex((e) => isStart(e) || droidStart(e));
  if (from > 0 && isStart(events[from])) {
    const previous = events.slice(0, from).findLastIndex(isBuilt);
    const droid = events.findIndex((e, i) => i > previous && i < from && droidStart(e));
    if (droid >= 0) from = droid;
  }
  return events.slice(Math.max(0, from));
}

/** Reveals one more event every STAGGER_MS, so an instant build still plays out step by step. */
function useStagger(run: LtEvent[]) {
  const id = run[0]?.id ?? 0;
  const [reveal, setReveal] = useState({ id: 0, count: 0 });
  const count = reveal.id === id ? Math.min(reveal.count, run.length) : 0;
  const more = count < run.length;
  useEffect(() => {
    if (!more) return;
    const timer = setTimeout(() => setReveal({ id, count: count + 1 }), STAGGER_MS);
    return () => clearTimeout(timer);
  }, [id, count, more]);
  return count;
}

function Spinner() {
  return (
    <span className="flex items-center gap-1.5 text-xs font-medium text-indigo-600">
      <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
      working...
    </span>
  );
}

export default function BuildView() {
  const { state, system, events, error } = useLive();
  const run = latestRun(events);
  const count = useStagger(run);
  const shown = run.slice(0, count);
  const queued = run.slice(count);
  const building = run.some((e) => isStart(e) || e.kind === "droid") && !run.some(isBuilt) && !run.some((e) => e.data?.status === "failed");
  const busy = (lane: string) =>
    queued.some((e) => laneOf(e) === lane) ||
    shown.findLast((e) => e.kind === "droid" && laneOf(e) === lane)?.data?.status === "running" ||
    (building && lane !== "validator");
  const done = !building && !queued.length && run.length ? state?.latest : null;
  const checks = shown.filter((e) => laneOf(e) === "validator");

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
        <header className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="min-w-0">
            <Link href="/board" className="text-xs text-indigo-600 hover:underline">← Board</Link>
            <h1 className="text-lg font-bold">{system?.name ?? "LegacyTwin"}</h1>
            <p className="text-xs text-slate-500">Factory agents building the digital twin</p>
          </div>
          <span className="text-2xl font-bold text-indigo-600">
            {done ? `v${done.version} · fidelity ${Math.round(done.fidelity)}/100` : run.length ? "building..." : "no build yet"}
          </span>
          <nav className="ml-auto flex flex-wrap gap-2 text-sm font-semibold">
            <a href="/erp" className="rounded-lg bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">Open the ERP view</a>
            <Link href="/twin" className="rounded-lg border border-indigo-600 px-4 py-2 text-indigo-700 hover:bg-indigo-50">Open the live system map</Link>
          </nav>
        </header>

        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-700">{error} (retrying)</p>}

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          {LANES.map((lane) => {
            const steps = shown.filter((e) => laneOf(e) === lane.id);
            return (
              <section key={lane.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="mb-3 flex items-center justify-between gap-2 text-sm font-bold">
                  {lane.title}
                  {busy(lane.id) ? <Spinner /> : steps.length > 0 && <span className="text-xs font-medium text-emerald-600">✓ done</span>}
                </h2>
                <ol aria-live="polite" className="flex flex-col gap-2">
                  {steps.map((e) => (
                    <li key={e.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs">
                      <p className="font-semibold text-slate-500">{e.actor.slice(e.actor.indexOf(":") + 1)}</p>
                      <p className="break-words">{e.message}</p>
                    </li>
                  ))}
                </ol>
              </section>
            );
          })}
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-2 flex items-center gap-3 text-sm font-bold">
            Validator
            {busy("validator") && <Spinner />}
          </h2>
          <ul className="flex flex-col gap-1 text-xs">
            {checks.map((e) => (
              <li key={e.id} className={e.data?.status === "failed" ? "text-red-700" : isBuilt(e) ? "font-semibold text-emerald-700" : "text-slate-600"}>
                {e.message}
              </li>
            ))}
            {!run.length && <li className="text-slate-500">Waiting for a build. Start one from Claude Code with use_template.</li>}
          </ul>
        </section>
      </div>
    </main>
  );
}
