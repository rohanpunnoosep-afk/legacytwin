"use client";

import { useState } from "react";
import type { AgentLogEntry } from "@/lib/types";
import { api, type AppState } from "./api";
import { Box, Button, Chip, Column, Empty, Heading, useAction } from "./ui";

const AGENT_SETS: AgentLogEntry["agentSet"][] = ["architecture", "data", "docs"];

export function Twin({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(refresh);
  const [session, setSession] = useState<{ sessionId: string; baseUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const build = state.latest;
  const previous = state.builds[state.builds.length - 2];
  const delta = build && previous ? Math.round(build.fidelity - previous.fidelity) : 0;
  const firstSet = Object.keys(build?.seedCounts ?? {})[0] ?? "A_PurchaseOrder";
  const curl = session && `curl '${session.baseUrl}/${firstSet}?$top=3'`;

  return (
    <Column step={2} title="Twin" error={error}>
      <Button primary disabled={!!busy || state.cards.length === 0} onClick={() => run("build", () => api("/api/build", {}))}>
        {busy === "build" ? "Building…" : build ? "Rebuild twin" : "Build twin"}
      </Button>

      {!build ? (
        <Empty>No twin yet. {state.cards.length ? "Click “Build twin”." : "Load inputs first, then build."}</Empty>
      ) : (
        <>
          <Box>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-bold">v{build.version}</span>
              <span className="text-slate-400">{new Date(build.builtAt).toLocaleTimeString()}</span>
            </div>
            <div className="mt-1 flex justify-between text-slate-600">
              <span>Fidelity</span>
              <span className="font-semibold">
                {Math.round(build.fidelity)}/100
                {delta !== 0 && <span className={delta > 0 ? "text-emerald-600" : "text-red-600"}> {delta > 0 ? "+" : ""}{delta}</span>}
              </span>
            </div>
            <div role="meter" aria-label="Fidelity" aria-valuemin={0} aria-valuemax={100} aria-valuenow={build.fidelity} className="mt-1 h-2.5 rounded-full bg-slate-200">
              <div className={`h-full rounded-full ${build.fidelity >= 80 ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${build.fidelity}%` }} />
            </div>
            <a href="/api/docs" target="_blank" className="mt-2 inline-block font-medium text-sky-700 underline">Open docs</a>
          </Box>

          <Heading>Changes</Heading>
          <Box>
            {build.changes.length === 0 ? <span className="text-slate-500">No changes from the previous build.</span> : (
              <ul className="list-disc space-y-0.5 pl-4">{build.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
            )}
          </Box>

          <Heading>Agent log</Heading>
          {AGENT_SETS.map((set) => {
            const entries = build.agentLog.filter((e) => e.agentSet === set);
            return (
              <Box key={set}>
                <details>
                  <summary className="cursor-pointer font-medium"><span className="capitalize">{set}</span> agents ({entries.length})</summary>
                  <ul className="mt-2 space-y-1.5">
                    {entries.map((e, i) => (
                      <li key={i}>
                        <span className="font-mono text-[11px] font-semibold">{e.agent}</span> <Chip tone={e.usedLLM ? "blue" : "gray"}>{e.usedLLM ? "LLM" : "fallback"}</Chip>
                        <p className="break-words text-slate-600">{e.message}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              </Box>
            );
          })}

          <Heading>Seed data (synthetic)</Heading>
          <Box>
            {Object.entries(build.seedCounts).map(([set, count]) => (
              <div key={set} className="flex justify-between"><span className="font-mono">{set}</span><span>{count}</span></div>
            ))}
          </Box>

          <Heading>Connect your code</Heading>
          <Button
            disabled={!!busy}
            onClick={() => run("session", async () => {
              setSession(await api("/api/twin/sessions", {}));
              setCopied(false);
            })}
          >
            {busy === "session" ? "Creating…" : "New session"}
          </Button>
          {session && (
            <Box>
              <p className="text-slate-500">Base URL</p>
              <p className="break-all font-mono">{session.baseUrl}</p>
              <Button className="mt-1" onClick={() => navigator.clipboard.writeText(session.baseUrl).then(() => setCopied(true), () => setCopied(false))}>
                {copied ? "Copied" : "Copy"}
              </Button>
              <pre className="mt-2 whitespace-pre-wrap break-all rounded bg-slate-900 p-2 text-[11px] text-slate-100">{curl}</pre>
            </Box>
          )}
        </>
      )}
    </Column>
  );
}
