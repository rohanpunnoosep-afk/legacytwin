// Start the workspace from a template: its sources, prebuilt rule cards and open questions, then build.
import { rebuild } from "@/lib/builder";
import { loadSamples } from "@/lib/input";
import type { TwinBuild } from "@/lib/types";
import { emit, nowIso, uid, ws } from "@/lib/workspace";
import { getTemplate } from "./index";

export async function useTemplate(id: string): Promise<TwinBuild> {
  const t = getTemplate(id);
  if (!t) throw new Error(`Unknown template "${id}"`);
  const w = ws();
  Object.assign(w, { templateId: t.id, system: { name: t.name, description: t.summary }, sources: [], cards: [], questions: [], builds: [], sessions: {}, reports: [] });
  emit("system", "template-library", `Started from template: ${t.name} (${t.looksLike})`, { templateId: t.id });

  if (t.engine === "p2p") {
    await loadSamples(); // the original SAP demo goes through the input layer's extractor
  } else {
    w.sources = t.sampleSources.map((s) => ({ ...s, id: uid("src"), addedAt: nowIso() }));
    w.cards = structuredClone(t.cards);
    w.questions = structuredClone(t.questions);
    for (const s of w.sources) emit("source", "template-library", `Loaded ${s.name}`, { type: s.type });
  }
  return rebuild();
}
