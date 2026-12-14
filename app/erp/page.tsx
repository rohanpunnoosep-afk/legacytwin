"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/app/components/api";
import type { TwinData } from "@/app/api/twin/data/route";
import { lastGood, olderBuild, useLive } from "@/app/twin/useLive";
import type { LtEvent } from "@/lib/types";

const RECENT_MS = 3000;
const isLeak = (e: LtEvent) => e.message.startsWith("PII LEAK");
const isAlert = (e: LtEvent) => isLeak(e) || e.kind === "finding" || e.data?.outcome === "rejected" || !!e.data?.bypass;
const FLASH_CSS = `
@keyframes erp-ok { from { background-color: #86efac } }
@keyframes erp-bad { from { background-color: #fca5a5 } }
.erp-ok { animation: erp-ok 2s ease-out }
.erp-bad { animation: erp-bad 2s ease-out }
`;

function useTwinData() {
  const [data, setData] = useState<TwinData | null | undefined>(undefined);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const keep = lastGood<TwinData | null>(olderBuild);
    const tick = async () => {
      try {
        const res = await api<TwinData | null>("/api/twin/data", undefined, "GET");
        if (!stopped) setData(keep(res));
      } catch {
        // useLive reports connection errors
      }
      if (!stopped) timer = setTimeout(tick, 2000);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
  return data;
}

/** How many rows of the current build have been "seeded": restarts at 0 for every new build. */
function useSeeding(build: string, total: number) {
  const [seed, setSeed] = useState({ build: "", n: 0 });
  const shown = seed.build === build ? seed.n : 0;
  const done = shown >= total;
  useEffect(() => {
    if (done) return;
    const timer = setInterval(() => setSeed((s) => ({ build, n: s.build === build ? s.n + 1 : 1 })), 80);
    return () => clearInterval(timer);
  }, [build, done]);
  return { shown, seeding: !done };
}

export default function Erp() {
  const data = useTwinData();
  const { system, events, pulses, now, error } = useLive();
  const [picked, setPicked] = useState("");
  const current = data?.sets.find((s) => s.set === picked) ?? data?.sets[0];
  const total = Math.max(0, ...(data?.sets.map((s) => s.rows.length) ?? []));
  const { shown, seeding } = useSeeding(data ? `${data.version}:${data.builtAt}` : "", total);

  const leak = [...events].reverse().find(isLeak);
  const recent = events.filter((e) => now - Date.parse(e.at) < RECENT_MS);
  const activity = events.filter((e) => e.kind === "twin" || e.kind === "test" || e.kind === "finding" || isLeak(e)).slice(-8).reverse();

  const flash = (set: string) => {
    const p = pulses[set];
    return p && p.until > now ? { id: p.id, className: p.tone === "green" ? "erp-ok" : "erp-bad" } : undefined;
  };

  /** Highlight for one row: a recent write, a read naming its key, or a leak containing its PII. */
  const rowFlash = (row: Record<string, unknown>) => {
    if (!current) return undefined;
    const key = String(row[current.key]);
    const event = [...recent].reverse().find((e) =>
      isLeak(e)
        ? current.fields.some((f) => f.pii && row[f.name] && e.message.includes(String(row[f.name])))
        : e.kind === "twin" && e.data?.entitySet === current.set && e.message.includes(`('${key}')`),
    );
    if (event) return { id: `e${event.id}`, className: isAlert(event) ? "erp-bad" : "erp-ok" };
    const write = [...(data?.changed ?? [])].reverse().find((c) => c.set === current.set && c.key === key);
    return write && { id: `w${write.id}`, className: write.rejected ? "erp-bad" : "erp-ok" };
  };

  // Keys include the flash id so the CSS animation restarts on every new event.
  const nav = (className: (active: boolean) => string, counts = false) =>
    data?.sets.map((s) => {
      const f = flash(s.set);
      return (
        <button
          key={`${s.set}:${f?.id ?? ""}`}
          type="button"
          aria-pressed={s === current}
          onClick={() => setPicked(s.set)}
          className={`cursor-pointer ${className(s === current)} ${f?.className ?? ""}`}
        >
          {s.label}
          {counts && <span className="ml-2 text-slate-500">{Math.min(shown, s.rows.length)}</span>}
        </button>
      );
    });

  return (
    <div className="flex min-h-screen flex-col bg-[#eef1f5] font-[Verdana,Tahoma,sans-serif] text-xs text-slate-800">
      <style>{FLASH_CSS}</style>
      {leak && (
        <div role="alert" className="bg-red-700 px-4 py-2 font-bold break-words text-white">
          {leak.message}
        </div>
      )}
      <header className="flex flex-wrap items-center gap-3 bg-[#2f4a6d] px-4 py-2 text-white">
        <h1 className="text-sm font-bold">{data?.name ?? system?.name ?? "LegacyTwin"}</h1>
        <span className="rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
          Digital twin (synthetic data)
        </span>
        {data && (
          <span className="text-slate-300">
            build v{data.version}
            {data.sessionId ? ` · session ${data.sessionId}` : " · seed data"}
          </span>
        )}
        <Link href="/twin" className="ml-auto underline">System map</Link>
      </header>
      <nav aria-label="Modules" className="flex flex-wrap gap-px border-b-2 border-[#2f4a6d] bg-[#c9d4e3] px-2 pt-1">
        {nav((active) => `rounded-t px-3 py-1.5 ${active ? "bg-[#2f4a6d] font-bold text-white" : "bg-[#dfe6ef] hover:bg-white"}`)}
      </nav>
      {error && <p role="alert" className="bg-red-100 px-4 py-1 text-red-800">{error} (retrying)</p>}

      {!data || !current ? (
        <main className="flex-1 p-8 text-center">
          {data === undefined ? (
            "Loading..."
          ) : (
            <>
              <p className="text-sm font-bold">Build a twin first</p>
              <Link href="/board" className="text-blue-700 underline">Go to the board</Link>
            </>
          )}
        </main>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col sm:flex-row">
          <aside className="shrink-0 border-r border-slate-300 bg-[#e3e8ef] p-2 sm:w-52">
            <p className="mb-1 border-b border-slate-400 pb-1 font-bold text-[#2f4a6d]">Tables</p>
            <div className="flex flex-col">
              {nav((active) => `flex justify-between rounded px-2 py-1 text-left ${active ? "bg-white font-bold" : "hover:bg-white"}`, true)}
            </div>
          </aside>
          <main className="min-w-0 flex-1 p-3">
            <div className="mb-2 flex flex-wrap items-baseline gap-3">
              <h2 className="text-sm font-bold text-[#2f4a6d]">{current.label}</h2>
              <code className="text-slate-500">{current.set}</code>
              {seeding && <span role="status" className="animate-pulse font-bold text-emerald-700">Seeding records...</span>}
            </div>
            <div className="overflow-x-auto border border-slate-400 bg-white">
              <table className="w-full border-collapse text-[11px]">
                <thead className="bg-[#b8c6da]">
                  <tr>
                    {current.fields.map((f) => (
                      <th key={f.name} className="border border-slate-300 px-2 py-1 text-left whitespace-nowrap">
                        {f.name}
                        {f.pii && <span className="ml-1 rounded bg-rose-200 px-1 text-[9px] text-rose-900">PII</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {current.rows.slice(0, shown).map((row, i) => {
                    const f = rowFlash(row);
                    return (
                      <tr
                        key={`${current.set}:${String(row[current.key] ?? i)}:${f?.id ?? ""}`}
                        className={`odd:bg-white even:bg-[#f0f3f8] ${f?.className ?? ""}`}
                      >
                        {current.fields.map((col) => (
                          <td key={col.name} title={String(row[col.name] ?? "")} className="max-w-72 truncate border border-slate-200 px-2 py-0.5">
                            {String(row[col.name] ?? "")}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </main>
        </div>
      )}

      <footer className="sticky bottom-0 border-t-2 border-[#2f4a6d] bg-white px-3 py-1">
        <p className="font-bold text-[#2f4a6d]">Activity</p>
        <ul className="max-h-28 overflow-y-auto font-mono text-[11px]">
          {activity.map((e) => (
            <li key={e.id} title={e.message} className={`truncate ${isAlert(e) ? "font-bold text-red-700" : "text-slate-700"}`}>
              {e.at.slice(11, 19)} [{e.kind}] {e.actor}: {e.message}
            </li>
          ))}
          {!activity.length && <li className="text-slate-500">No activity yet.</li>}
        </ul>
      </footer>
    </div>
  );
}
