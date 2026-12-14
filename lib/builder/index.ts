import { CHECKLIST } from "@/lib/checklist";
import type { AgentLogEntry, OpenQuestion, RuleCard, RuleConfig, TwinBuild } from "@/lib/types";
import { emit, latestBuild, nowIso, ws } from "@/lib/workspace";
import { buildArchitecture } from "./architecture";
import { buildData } from "./data";
import { buildDocs } from "./docs";
import type { Log } from "./log";
import { getTemplate } from "@/lib/templates";
import { buildFromTemplate, emitAgent } from "@/lib/templates/build";

const CONFLICT_PENALTY = 5;

/** Weighted checklist coverage x mean confidence of covering cards, minus a penalty per unresolved conflict. */
function fidelityOf(cards: RuleCard[]): number {
  const live = cards.filter((c) => c.status !== "rejected");
  const covering = live.filter((c) => CHECKLIST.some((i) => i.id === c.checklistItem));
  if (!covering.length) return 0;
  const total = CHECKLIST.reduce((sum, i) => sum + i.weight, 0);
  const covered = CHECKLIST.filter((i) => covering.some((c) => c.checklistItem === i.id)).reduce((sum, i) => sum + i.weight, 0);
  const confidence = covering.reduce((sum, c) => sum + c.confidence, 0) / covering.length;
  const conflicts = live.filter((c) => c.status === "conflict").length;
  return Math.max(0, Math.min(100, Math.round((covered / total) * confidence * 100 - conflicts * CONFLICT_PENALTY)));
}

function diff(prev: TwinBuild | undefined, rules: RuleConfig[], fidelity: number, cardVersions: Record<string, number>): string[] {
  if (!prev) return [`Initial build: ${rules.length} rules enabled, fidelity ${fidelity}.`];
  const changes: string[] = [];
  for (const rule of rules) {
    const old = prev.rules.find((r) => r.key === rule.key);
    if (!old) changes.push(`Rule enabled: ${rule.key} ${JSON.stringify(rule.params)}`);
    else
      for (const [name, value] of Object.entries(rule.params))
        if (old.params[name] !== value) changes.push(`${rule.key} ${name}: ${old.params[name]} -> ${value}`);
  }
  for (const old of prev.rules) if (!rules.some((r) => r.key === old.key)) changes.push(`Rule disabled: ${old.key}`);
  for (const [id, version] of Object.entries(cardVersions)) {
    const old = prev.cardVersions[id];
    if (old === undefined) changes.push(`New card: ${id}`);
    else if (old !== version) changes.push(`Card ${id}: v${old} -> v${version}`);
  }
  for (const id of Object.keys(prev.cardVersions)) if (!(id in cardVersions)) changes.push(`Card removed: ${id}`);
  if (prev.fidelity !== fidelity) changes.push(`Fidelity: ${prev.fidelity} -> ${fidelity}`);
  return changes.length ? changes : ["No changes."];
}

/** Parts produced outside the app (Factory Droids). Each one replaces the matching in-app agent set's output. */
export type BuildParts = Partial<Pick<TwinBuild, "entities" | "rules" | "faults" | "seed" | "docsMarkdown">>;

export async function buildTwin(cards: RuleCard[], questions: OpenQuestion[], prev?: TwinBuild, parts: BuildParts = {}): Promise<TwinBuild> {
  const agentLog: AgentLogEntry[] = [];
  const logFor =
    (agentSet: AgentLogEntry["agentSet"]): Log =>
    (agent, message, usedLLM = false) => {
      const entry = { at: nowIso(), agentSet, agent, message, usedLLM };
      agentLog.push(entry);
      emitAgent(entry);
    };

  const version = (prev?.version ?? 0) + 1;
  const arch = parts.entities && parts.rules ? { entities: parts.entities, rules: parts.rules, faults: parts.faults ?? { latencyMs: 0, errorRate: 0, rateLimitPerMinute: 0 } } : buildArchitecture(cards, logFor("architecture"));
  const { entities, rules, faults } = arch;
  const seed = parts.seed ?? buildData(rules, logFor("data"));
  const fidelity = fidelityOf(cards);
  const docsMarkdown = parts.docsMarkdown ?? (await buildDocs({ version, fidelity, entities, rules, faults, cards }, logFor("docs")));
  const cardVersions = Object.fromEntries(cards.map((c) => [c.id, c.version]));

  return {
    version,
    builtAt: nowIso(),
    cardVersions,
    entities,
    rules,
    faults,
    seed,
    docsMarkdown,
    fidelity,
    openQuestions: questions.filter((q) => !q.resolved),
    changes: diff(prev, rules, fidelity, cardVersions),
    agentLog,
  };
}

export async function rebuild(parts: BuildParts = {}, log: AgentLogEntry[] = []): Promise<TwinBuild> {
  const template = getTemplate(ws().templateId);
  emit("build", "twin-builder", `Factory: starting twin build for ${template?.name ?? ws().system.name}`, { status: "start" });
  log.forEach(emitAgent); // entries produced outside this process (Factory import)
  const build =
    template?.engine === "generic"
      ? await buildFromTemplate(template, ws().cards, ws().questions, latestBuild())
      : await buildTwin(ws().cards, ws().questions, latestBuild(), parts);
  if (template && !build.template)
    build.template = { id: template.id, name: template.name, industry: template.industry, looksLike: template.looksLike, engine: template.engine, entities: template.entities, rules: template.rules };
  build.agentLog.unshift(...log);
  emit("build", "twin-builder", `Twin v${build.version} built, fidelity ${build.fidelity}`, { version: build.version, fidelity: build.fidelity, changes: build.changes });
  ws().builds.push(build);
  return build;
}
