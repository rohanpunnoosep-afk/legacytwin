"use client";

import { useState } from "react";
import { api, type AppState } from "./api";
import { Box, Button, Chip, Column, Empty, inputClass, useAction } from "./ui";

export function Tester({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(refresh);
  const [mode, setMode] = useState<"sample" | "example" | "webhook">("sample");
  const [url, setUrl] = useState("");
  const report = state.reports[state.reports.length - 1];
  const target = mode === "sample" ? "sample" : mode === "example" ? `${window.location.origin}/api/examples/agent` : url.trim();

  return (
    <Column step={3} title="Tester" error={error}>
      <select aria-label="Plugin under test" className={inputClass} value={mode} onChange={(e) => setMode(e.target.value as "sample" | "example" | "webhook")}>
        <option value="sample">Sample ProcureBot (naive, in-process)</option>
        <option value="example">Example agent (fixed, via webhook)</option>
        <option value="webhook">Your agent (webhook URL)</option>
      </select>
      {mode === "webhook" && (
        <input aria-label="Webhook URL" type="url" className={inputClass} placeholder="https://your-plugin.example.com/hook" value={url} onChange={(e) => setUrl(e.target.value)} />
      )}
      <Button primary disabled={!!busy || !state.latest || !target} onClick={() => run("test", () => api("/api/tester/run", { target }))}>
        {busy ? "Running simulated users…" : "Run tests"}
      </Button>

      {!report ? (
        <Empty>{state.latest ? "No runs yet. Click “Run tests” to send simulated users at your plugin." : "Build the twin first, then run tests against it."}</Empty>
      ) : (
        <>
          <Box>
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone="green">{report.summary.passed} passed</Chip>
              <Chip tone={report.summary.failed ? "red" : "gray"}>{report.summary.failed} failed</Chip>
              <span className="text-slate-500">of {report.summary.total} · twin v{report.buildVersion}</span>
            </div>
            <p className="mt-1 break-all text-slate-400">{report.target}</p>
            {state.latest && state.latest.version !== report.buildVersion && (
              <p className="mt-1 text-amber-700">The twin is now v{state.latest.version}. Run again to test it.</p>
            )}
          </Box>
          {report.scenarios.map((s) => (
            <Box key={s.personaId} className={s.passed ? undefined : "border-red-300"}>
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{s.personaName}</span>
                <Chip tone={s.passed ? "green" : "red"}>{s.passed ? "pass" : "fail"}</Chip>
              </div>
              <p className="mt-1 break-words text-slate-600">“{s.message}”</p>
              <ul className="mt-1.5 space-y-0.5">
                {s.checks.map((c) => (
                  <li key={c.id} className="flex gap-1.5">
                    <span className={c.passed ? "text-emerald-600" : "text-red-600"} aria-label={c.passed ? "passed" : "failed"}>{c.passed ? "✓" : "✗"}</span>
                    <span className="min-w-0 break-words">{c.label}{!c.passed && <span className="block text-slate-500">{c.detail}</span>}</span>
                  </li>
                ))}
              </ul>
              <details className="mt-1.5">
                <summary className="cursor-pointer text-[11px] text-slate-500">Transcript ({s.transcript.length})</summary>
                <ul className="mt-1 max-h-72 space-y-1 overflow-auto">
                  {s.transcript.map((t, i) => (
                    <li key={i} className="break-words">
                      <span className="font-mono text-[11px] font-semibold text-slate-500">{t.role}</span> <span className="whitespace-pre-wrap">{t.text}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </Box>
          ))}
        </>
      )}
    </Column>
  );
}
