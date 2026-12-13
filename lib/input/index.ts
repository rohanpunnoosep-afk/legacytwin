import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { CHECKLIST } from "@/lib/checklist";
import type { OpenQuestion, RuleCard, SourceType } from "@/lib/types";
import { emit, nowIso, uid, ws } from "@/lib/workspace";
import { extract } from "./extract";
import { SPECS, money, type Params } from "./specs";

export async function ingest(sources: { type: SourceType; name: string; text: string }[]): Promise<void> {
  for (const input of sources) {
    // Re-adding an identical source would undo human decisions, so skip it.
    if (ws().sources.some((s) => s.name === input.name && s.text === input.text)) continue;
    const source = { ...input, id: uid("src"), addedAt: nowIso() };
    ws().sources.push(source);
    const cards = await extract(source);
    for (const card of cards) merge(card);
    emit("source", "input-layer", `Read ${source.name}: ${cards.length} rule cards`, { type: source.type, cards: cards.length });
  }
  refreshQuestions();
}

export async function loadSamples(): Promise<void> {
  const dir = path.join(process.cwd(), "samples");
  const names = (await readdir(dir)).filter((n) => /\.(md|txt)$/.test(n)).sort();
  const typeOf = (n: string): SourceType =>
    n.startsWith("founder") ? "founder_notes" : n.startsWith("interview") ? "interview" : n.includes("industry") ? "industry_reference" : "doc";
  await ingest(await Promise.all(names.map(async (name) => ({ type: typeOf(name), name, text: await readFile(path.join(dir, name), "utf8") }))));
}

const label = (p: Params) => ("amount" in p ? money(p) : "tolerancePct" in p ? `${p.tolerancePct}%` : JSON.stringify(p));

const sameParams = (a: Params = {}, b: Params = {}) => Object.keys(b).every((k) => a[k] === b[k]);

function merge(next: RuleCard) {
  const card = ws().cards.find((c) => c.id === next.id);
  if (!card) {
    ws().cards.push(next);
    return;
  }
  const isNewSource = !card.sources.some((s) => s.sourceId === next.sources[0].sourceId);
  if (isNewSource) card.sources.push(...next.sources);
  if (sameParams(card.params, next.params)) {
    if (isNewSource && card.status !== "conflict") card.confidence = Math.min(0.95, Math.max(card.confidence, next.confidence) + 0.1);
    return;
  }
  card.status = "conflict";
  card.confidence = 0.5;
  const id = `q.conflict.${card.id}`;
  let q = ws().questions.find((x) => x.id === id);
  if (!q || q.resolved) {
    ws().questions = ws().questions.filter((x) => x.id !== id);
    q = {
      id,
      question: `Sources disagree on "${card.title}". Which is correct today?`,
      reason: "conflict",
      cardIds: [card.id],
      checklistItem: card.checklistItem,
      options: [label(card.params!)],
    };
    ws().questions.push(q);
  }
  if (!q.options!.includes(label(next.params!))) q.options!.push(label(next.params!));
}

/** Keeps conflicts and resolved questions; recomputes low-confidence and coverage gaps. */
function refreshQuestions() {
  const keep = ws().questions.filter((q) => q.resolved || q.reason === "conflict");
  const fresh: OpenQuestion[] = [
    ...ws().cards.filter((c) => c.status === "proposed" && c.confidence < 0.6).map((c): OpenQuestion => ({
      id: `q.low.${c.id}`,
      question: `Is this right? ${c.statement}`,
      reason: "low_confidence",
      cardIds: [c.id],
      checklistItem: c.checklistItem,
      options: ["Yes, that is correct", "No, reject it"],
    })),
    // The P2P checklist only applies to the SAP P2P demo; library templates ship their own coverage.
    ...CHECKLIST.filter(() => ws().templateId === "sap-p2p").filter((i) => !ws().cards.some((c) => c.checklistItem === i.id && c.status !== "rejected")).map((i): OpenQuestion => ({
      id: `q.missing.${i.id}`,
      question: `No source covers "${i.label}". How does your system handle it?`,
      reason: "missing_coverage",
      cardIds: [],
      checklistItem: i.id,
    })),
  ];
  ws().questions = [...keep, ...fresh.filter((q) => !keep.some((k) => k.id === q.id))];
}

/** Applies a human answer. Throws on an unknown or resolved question, or an answer with no usable value. */
export function resolveQuestion(id: string, answer: string, by: string): void {
  const q = ws().questions.find((x) => x.id === id);
  if (!q || q.resolved) throw new Error(`No open question: ${id}`);
  const card = ws().cards.find((c) => c.id === q.cardIds[0]);

  if (q.reason === "missing_coverage") {
    const item = CHECKLIST.find((i) => i.id === q.checklistItem)!;
    const cardId = `human.${item.id}`;
    ws().cards.push({
      id: cardId, version: 1, kind: "workflow", title: item.label, statement: answer,
      sources: [{ sourceId: "human", sourceName: by, quote: answer }],
      confidence: 0.95, status: "confirmed", checklistItem: item.id, humanNote: `${by}: ${answer}`,
    });
    q.cardIds = [cardId];
  } else if (card) {
    const rejected = q.reason === "low_confidence" && /^no\b/i.test(answer.trim());
    const key = ["amount", "tolerancePct"].find((k) => card.params && k in card.params);
    if (q.reason === "conflict" && key) {
      const m = answer.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k\b)?/i);
      if (!m) throw new Error("The answer needs a number");
      card.params = { ...card.params, [key]: Number(m[1]) * (m[2] ? 1000 : 1) };
      const spec = SPECS.find((s) => s.id === card.id);
      if (spec) {
        card.statement = spec.statement(card.params);
        card.test = spec.test(card.params);
      }
    }
    card.status = rejected ? "rejected" : "confirmed";
    if (!rejected) card.confidence = 0.95;
    card.version += 1;
    card.humanNote = `${by}: ${answer}`;
  }
  q.resolved = { answer, by, at: nowIso() };
  emit("question", by, `Answered "${q.question}" with ${answer}`, { questionId: id });
  refreshQuestions();
}
