"use client";

import { useState, type FormEvent } from "react";
import type { CardStatus, SourceType } from "@/lib/types";
import { api, type AppState } from "./api";
import { Templates } from "./Templates";
import { Box, Button, Chip, Column, Empty, Heading, inputClass, useAction, type Tone } from "./ui";

const SOURCE_TYPES: Record<SourceType, string> = {
  founder_notes: "Founder notes",
  interview: "Interview",
  doc: "Doc",
  industry_reference: "Industry reference",
};
const STATUS_TONE: Record<CardStatus, Tone> = { conflict: "red", proposed: "amber", confirmed: "green", rejected: "gray" };
const ORDER = Object.keys(STATUS_TONE);

export function Inputs({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(refresh);
  const [type, setType] = useState<SourceType>("founder_notes");
  const [name, setName] = useState("");
  const [text, setText] = useState("");

  function add(e: FormEvent) {
    e.preventDefault();
    run("add", async () => {
      await api("/api/input", { sources: [{ type, name: name.trim(), text }] });
      setName("");
      setText("");
    });
  }

  const cards = [...state.cards].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));

  return (
    <Column step={1} title="Inputs" error={error}>
      <Templates active={state.latest ? state.templateId : null} busy={busy} run={run} />

      {/* The samples are the SAP P2P demo: from another template, switch back to it first. */}
      <Button primary disabled={!!busy} onClick={() => run("samples", () => api(state.templateId === "sap-p2p" ? "/api/input/samples" : "/api/templates/sap-p2p", {}))}>
        {busy === "samples" ? "Loading samples…" : "Load samples"}
      </Button>

      <details>
        <summary className="cursor-pointer text-xs font-medium text-slate-600">Add a source</summary>
        <form onSubmit={add} className="mt-2 flex flex-col gap-2">
          <select aria-label="Source type" className={inputClass} value={type} onChange={(e) => setType(e.target.value as SourceType)}>
            {Object.entries(SOURCE_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <input aria-label="Source name" className={inputClass} placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <textarea aria-label="Source text" className={`${inputClass} h-28`} placeholder="Paste notes, a transcript or a doc (synthetic data only)" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" disabled={!!busy || !name.trim() || !text.trim()}>{busy === "add" ? "Adding…" : "Add source"}</Button>
        </form>
      </details>

      <Heading>Sources ({state.sources.length})</Heading>
      {state.sources.length === 0 && <Empty>No sources yet. Click “Load samples” to start the demo, or add your own.</Empty>}
      {state.sources.map((s) => (
        <Box key={s.id}>
          <details>
            <summary className="cursor-pointer break-words">
              <span className="font-medium">{s.name}</span> <Chip>{SOURCE_TYPES[s.type]}</Chip>
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-[11px] text-slate-600">{s.text}</pre>
          </details>
        </Box>
      ))}

      <Heading>Rule cards ({cards.length})</Heading>
      {cards.length === 0 && <Empty>Rule cards appear here once a source is ingested.</Empty>}
      {cards.map((c) => (
        <Box key={c.id} className={c.status === "conflict" ? "border-red-300" : undefined}>
          <div className="flex items-start justify-between gap-2">
            <span className="font-semibold">{c.title}</span>
            <Chip tone={STATUS_TONE[c.status]}>{c.status}</Chip>
          </div>
          <p className="mt-1 text-slate-600">{c.statement}</p>
          <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
            <div className="h-1.5 flex-1 rounded bg-slate-200" title="Confidence">
              <div className={`h-full rounded ${c.confidence < 0.6 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${c.confidence * 100}%` }} />
            </div>
            {Math.round(c.confidence * 100)}% · v{c.version}
          </div>
          <details className="mt-1">
            <summary className="cursor-pointer text-[11px] text-slate-500">Source quotes ({c.sources.length})</summary>
            {c.sources.map((q, i) => (
              <blockquote key={i} className="mt-1 border-l-2 border-slate-300 pl-2 text-slate-600">
                “{q.quote}” <span className="text-slate-400">— {q.sourceName}</span>
              </blockquote>
            ))}
            {c.humanNote && <p className="mt-1 text-emerald-700">Human: {c.humanNote}</p>}
          </details>
        </Box>
      ))}
    </Column>
  );
}
