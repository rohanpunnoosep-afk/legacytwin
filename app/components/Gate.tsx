"use client";

import { useState } from "react";
import type { Finding, GateDecision, OpenQuestion } from "@/lib/types";
import { api, type AppState } from "./api";
import { Box, Button, Chip, Column, Empty, Heading, inputClass, useAction, type Tone } from "./ui";

const SEVERITY: Record<Finding["severity"], Tone> = { high: "red", medium: "amber", low: "gray" };
const RANK = Object.keys(SEVERITY);
const DECISIONS: [GateDecision, string][] = [["accepted_risk", "Accept risk"], ["sent_back", "Send back"], ["fixed", "Mark fixed"]];

function Question({ q, busy, answer }: { q: OpenQuestion; busy: boolean; answer: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <Box className="border-amber-300">
      <Chip tone={q.reason === "conflict" ? "red" : "amber"}>{q.reason.replace("_", " ")}</Chip>
      <p className="mt-1.5 font-medium">{q.question}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {q.options?.map((o) => <Button key={o} disabled={busy} onClick={() => answer(o)}>{o}</Button>)}
      </div>
      <form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (text.trim()) answer(text.trim()); }}>
        <input aria-label="Your answer" className={inputClass} placeholder="Or type an answer" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" disabled={busy || !text.trim()}>Answer</Button>
      </form>
    </Box>
  );
}

export function Gate({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(refresh);
  const open = state.questions.filter((q) => !q.resolved);
  const resolved = state.questions.filter((q) => q.resolved);
  const findings = [...(state.reports[state.reports.length - 1]?.findings ?? [])].sort((a, b) => RANK.indexOf(a.severity) - RANK.indexOf(b.severity));

  return (
    <Column step={4} title="Human gate" error={error}>
      <Heading>Open questions ({open.length})</Heading>
      {open.length === 0 && <Empty>{state.sources.length ? "No open questions." : "Anything the system is unsure about will show up here."}</Empty>}
      {open.map((q) => (
        <Question key={q.id} q={q} busy={!!busy} answer={(a) => run(q.id, () => api(`/api/questions/${encodeURIComponent(q.id)}`, { answer: a, by: "human" }))} />
      ))}
      {resolved.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-slate-500">Resolved ({resolved.length})</summary>
          <div className="mt-2 flex flex-col gap-2">
            {resolved.map((q) => (
              <Box key={q.id}>
                <p className="text-slate-600">{q.question}</p>
                <p className="mt-1 font-medium text-emerald-700">{q.resolved!.answer} <span className="font-normal text-slate-400">by {q.resolved!.by}</span></p>
              </Box>
            ))}
          </div>
        </details>
      )}

      <Heading>Findings ({findings.length})</Heading>
      {findings.length === 0 && <Empty>{state.reports.length ? "The latest test run raised no findings." : "Run tests to see findings here."}</Empty>}
      {findings.map((f) => (
        <Box key={f.id} className={f.decision === "pending" && f.severity === "high" ? "border-red-300" : undefined}>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip tone={SEVERITY[f.severity]}>{f.severity}</Chip>
            <Chip tone={f.decision === "pending" ? "amber" : "green"}>{f.decision.replace("_", " ")}</Chip>
            {f.decidedBy && <span className="text-slate-400">by {f.decidedBy}</span>}
          </div>
          <p className="mt-1.5 font-semibold">{f.title}</p>
          <p className="mt-0.5 break-words text-slate-600">{f.detail}</p>
          <details className="mt-1.5">
            <summary className="cursor-pointer text-[11px] text-slate-500">Audit evidence ({f.evidence.length})</summary>
            <ul className="mt-1 max-h-60 space-y-1.5 overflow-auto">
              {f.evidence.map((a, i) => (
                <li key={i} className="rounded bg-slate-100 p-1.5 font-mono text-[11px]">
                  <p className="break-all">{a.method} {a.path}</p>
                  <p className="text-slate-500">{a.actor} · {a.outcome}{a.ruleKey ? ` · ${a.ruleKey}` : ""}</p>
                  {a.message && <p className="break-words">{a.message}</p>}
                  {(a.before || a.after) && (
                    <details>
                      <summary className="cursor-pointer text-slate-500">before / after</summary>
                      <pre className="whitespace-pre-wrap break-all">{JSON.stringify({ before: a.before, after: a.after }, null, 1)}</pre>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </details>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DECISIONS.map(([decision, label]) => (
              <Button key={decision} primary={f.decision === decision} disabled={!!busy} onClick={() => run(f.id, () => api(`/api/gate/${encodeURIComponent(f.id)}`, { decision, by: "human" }))}>
                {label}
              </Button>
            ))}
          </div>
        </Box>
      ))}
    </Column>
  );
}
