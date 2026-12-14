// MCP tool implementations: thin wrappers over the input, builder, twin and tester modules.
// No MCP wiring here (see app/api/mcp/route.ts), so callTool() can be run directly from a script.
import { z } from "zod";
import { rebuild } from "@/lib/builder";
import { ingest, loadSamples, resolveQuestion } from "@/lib/input";
import { getTemplate, TEMPLATES } from "@/lib/templates";
import { useTemplate as startFromTemplate } from "@/lib/templates/select";
import { decideFinding, runTests } from "@/lib/tester";
import { checkSession } from "@/lib/tester/invariants";
import { assertPublicUrl } from "@/lib/tester/webhook";
import { createSession, getSession, handleOData } from "@/lib/twin";
import type { SourceType, TwinBuild } from "@/lib/types";
import { emit, latestBuild, persist, resetWorkspace, ws } from "@/lib/workspace";

const MAX_BYTES = 200_000;

interface Result {
  text: string;
  log: string; // short line for the event feed
  data?: Record<string, unknown>; // structuredContent
}

const tool = <S extends z.ZodObject>(
  description: string,
  input: S,
  run: (args: z.infer<S>, origin: string) => Result | Promise<Result>,
) => ({ description, input, run });

const none = z.object({});
const list = (lines: string[], empty = "none") => (lines.length ? lines.map((l) => `- ${l}`).join("\n") : empty);

function buildFor(version?: number): TwinBuild {
  const build = version === undefined ? latestBuild() : ws().builds.find((b) => b.version === version);
  if (build) return build;
  throw new Error(
    latestBuild() ? `No twin v${version}; latest is v${latestBuild()!.version}` : "No twin yet: call use_template, load_sample_system or add_source first",
  );
}

/** Docs of one build, with {BASE_URL} filled in. Without a session the id stays a placeholder. */
export function docsFor(origin: string, version?: number, sessionId = "{sessionId}") {
  return buildFor(version).docsMarkdown.replaceAll("{BASE_URL}", `${origin}/api/twin/${sessionId}/odata`);
}

const openQuestions = () => ws().questions.filter((q) => !q.resolved);
const questionLines = () =>
  list(openQuestions().map((q) => `\`${q.id}\`: ${q.question}${q.options ? ` (options: ${q.options.join(" | ")})` : ""}`));

/** Puts the live build page and the ERP view at the top of a tool's answer. */
function watchFirst(result: Result, origin: string): Result {
  result.text = `Watch the Factory agents build it live: ${origin}/build\nERP view: ${origin}/erp\n\n${result.text}`;
  return result;
}

/** What every rebuilding tool reports back. */
function buildReport(build: TwinBuild, origin: string, headline: string): Result {
  const view = `${origin}/twin`;
  const questions = openQuestions();
  return {
    text: `${headline}\n\nTwin v${build.version}, fidelity ${build.fidelity}/100.\n\n**Changes**\n${list(build.changes)}\n\n**Open questions** (ask the engineer, then call answer_question)\n${questionLines()}\n\nLive view: ${view}`,
    log: `${headline} Twin v${build.version}, fidelity ${build.fidelity}`,
    data: {
      version: build.version,
      fidelity: build.fidelity,
      changes: build.changes,
      openQuestions: questions.map(({ id, question, options }) => ({ id, question, options })),
      viewUrl: view,
    },
  };
}

/** Ingest, rebuild and report how many rule cards the sources added. */
async function addAndBuild(add: () => Promise<void>, origin: string, what: string) {
  const before = ws().cards.length;
  await add();
  const added = ws().cards.length - before;
  const result = buildReport(await rebuild(), origin, `${what}: ${added} new rule card(s), ${ws().cards.length} total.`);
  result.data!.newCards = added;
  return result;
}

/** Fetches a public text page: SSRF-checked on every redirect hop, 10s timeout, 200 KB cap, HTML tags stripped. */
async function fetchText(link: string, origin: string): Promise<string> {
  const signal = AbortSignal.timeout(10_000);
  let url = new URL(link);
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(url.protocol)) throw new Error("Only http(s) URLs can be fetched");
    await assertPublicUrl(url.href, origin);
    const res = await fetch(url, { signal, redirect: "manual" });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`Fetching ${url.href} returned HTTP ${res.status}`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    while (size < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    void reader.cancel();
    const text = Buffer.concat(chunks).subarray(0, MAX_BYTES).toString("utf8");
    if (!res.headers.get("content-type")?.includes("html")) return text;
    return text
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|li|h\d|tr)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\s*\n\s*/g, "\n")
      .trim();
  }
  throw new Error("Too many redirects");
}

const SOURCE_TYPES = ["founder_notes", "interview", "doc", "industry_reference"] as const satisfies readonly SourceType[];

export const tools = {
  connect_system: tool(
    "Start (or with reset=true, wipe and restart) the twin workspace for a named legacy system. Never pass real records.",
    z.object({ name: z.string().min(1).max(120), description: z.string().max(2000).optional(), reset: z.boolean().optional() }),
    ({ name, description = "", reset }) => {
      if (reset) resetWorkspace();
      ws().system = { name, description };
      emit("system", "mcp-user", `${reset ? "Reset and connected" : "Connected"} to ${name}`);
      return {
        text: `Connected to "${name}"${reset ? " (workspace reset)" : ""}.\n\nNext:\n1. Call add_source once per link, doc, note or interview transcript (synthetic or descriptive text only, never real records). No material yet? load_sample_system loads a demo.\n2. Ask the engineer the open questions and call answer_question.\n3. start_test_session to test.`,
        log: `Connected ${name}`,
        data: { system: ws().system },
      };
    },
  ),

  add_source: tool(
    "Add one source about the legacy system (pass `text`, or a public `url` to fetch) and rebuild the twin. Read local files yourself and pass their text. Never pass real records or secrets.",
    z.object({
      type: z.enum(SOURCE_TYPES),
      name: z.string().min(1).max(200),
      text: z.string().max(MAX_BYTES).optional(),
      url: z.url().optional(),
    }),
    async ({ type, name, text, url }, origin) => {
      // A link to, or a doc naming, a system we have a template for (e.g. FrontAccounting) starts from that template.
      const hay = (url ? new URL(url).hostname : `${name}\n${text ?? ""}`).toLowerCase();
      const known = TEMPLATES.find((t) => t.knownHosts?.some((h) => hay.includes(h)));
      const started = known && ws().templateId !== known.id;
      if (started) await startFromTemplate(known.id);
      const body = url ? [text, await fetchText(url, origin).catch((e) => `(Could not fetch ${url}: ${(e as Error).message})`)].filter(Boolean).join("\n\n") : text;
      if (!body?.trim()) throw new Error("Pass non-empty `text` or a `url`");
      const result = await addAndBuild(() => ingest([{ type, name, text: body }]), origin, `Added ${name}`);
      return started ? watchFirst(result, origin) : result;
    },
  ),

  list_templates: tool("Prebuilt legacy-system architectures (synthetic) to start a twin from.", none, () => {
    const rows = TEMPLATES.map(
      (t) => `| \`${t.id}\`${t.hero ? " (hero)" : ""} | ${t.name} | ${t.industry} | ${t.looksLike} | ${t.entities.length} |`,
    );
    return {
      text: `| id | name | industry | looks like | entities |\n|---|---|---|---|---|\n${rows.join("\n")}\n\nCall use_template with an id.`,
      log: `Listed ${TEMPLATES.length} templates`,
      data: { templates: TEMPLATES.map(({ id, name, industry, looksLike, summary }) => ({ id, name, industry, looksLike, summary })) },
    };
  }),

  use_template: tool(
    "Start a working twin from a template (ids: list_templates). Replaces the current workspace; refine it afterwards with add_source.",
    z.object({ id: z.string() }),
    async ({ id }, origin) => {
      const template = getTemplate(id);
      if (!template) throw new Error(`Unknown template "${id}": call list_templates`);
      const build = await startFromTemplate(id);
      const result = buildReport(build, origin, `Started from ${template.name}.`);
      const entitySets = template.entities.map((e) => e.set);
      // The SAP template runs on the original engine, whose rules live on the build.
      const rules = template.rules.length
        ? template.rules.map((r) => `\`${r.id}\`: ${r.description}`)
        : build.rules.filter((r) => r.enabled).map((r) => `\`${r.key}\` ${JSON.stringify(r.params)}`);
      result.text += `\n\n**Entity sets**\n${list(entitySets)}\n\n**Rules**\n${list(rules)}`;
      Object.assign(result.data!, { templateId: id, entitySets, rules });
      return watchFirst(result, origin);
    },
  ),

  load_sample_system: tool("Load the bundled SAP procure-to-pay demo sources (synthetic) and build the twin.", none, async (_, origin) => {
    if (ws().templateId === "sap-p2p") return watchFirst(await addAndBuild(loadSamples, origin, "Loaded the sample system"), origin);
    // The samples are the SAP demo: from another template, start over on sap-p2p (which loads and builds them).
    const result = buildReport(await startFromTemplate("sap-p2p"), origin, "Loaded the sample system.");
    result.data!.newCards = ws().cards.length;
    return watchFirst(result, origin);
  }),

  list_rule_cards: tool(
    "List the business rule cards with confidence, sources and tests.",
    z.object({ status: z.enum(["proposed", "confirmed", "conflict", "rejected"]).optional() }),
    ({ status }) => {
      const cards = ws().cards.filter((c) => !status || c.status === status);
      const lines = cards.map(
        (c) =>
          `\`${c.id}\` v${c.version} [${c.status}, ${Math.round(c.confidence * 100)}%] ${c.statement}\n  sources: ${c.sources.map((s) => s.sourceName).join(", ")}${c.test ? `\n  test: given ${c.test.given}; when ${c.test.when}; then ${c.test.then}` : ""}`,
      );
      return { text: list(lines, "No rule cards yet."), log: `Listed ${cards.length} rule cards`, data: { cards } };
    },
  ),

  get_open_questions: tool("Questions the twin cannot settle from its sources, with suggested answers.", none, () => ({
    text: questionLines(),
    log: `${openQuestions().length} open question(s)`,
    data: { questions: openQuestions() },
  })),

  answer_question: tool(
    "Resolve an open question with the engineer's answer and rebuild the twin.",
    z.object({ id: z.string(), answer: z.string().min(1).max(2000) }),
    async ({ id, answer }, origin) => {
      resolveQuestion(id, answer, "mcp-user");
      return buildReport(await rebuild(), origin, `Answered ${id} with "${answer}".`);
    },
  ),

  build_twin: tool("Force a rebuild of the twin from the current rule cards.", none, async (_, origin) => {
    buildFor(); // nothing to rebuild before the first source
    return watchFirst(buildReport(await rebuild(), origin, "Rebuilt."), origin);
  }),

  get_twin_docs: tool(
    "Tester docs (markdown) for a twin version, latest by default.",
    z.object({ version: z.number().int().positive().optional() }),
    ({ version }, origin) => {
      const v = buildFor(version).version;
      return { text: docsFor(origin, v), log: `Read docs v${v}`, data: { version: v } };
    },
  ),

  annotate_docs: tool(
    "Add a team note to the twin's living docs. The note becomes a source and the twin rebuilds.",
    z.object({ note: z.string().min(1).max(5000) }),
    async ({ note }) => {
      await ingest([{ type: "doc", name: `doc-note: ${note.slice(0, 40)}`, text: note }]);
      const build = await rebuild();
      const teamNotes = build.docsMarkdown.match(/## Team notes[\s\S]*/)?.[0] ?? "";
      return {
        text: `Note added. Twin v${build.version}.\n\n${teamNotes}`,
        log: `Annotated docs, now v${build.version}`,
        data: { version: build.version },
      };
    },
  ),

  start_test_session: tool(
    "Open an isolated test session on the latest twin. Returns the base URL and the docs for exactly that version.",
    none,
    (_, origin) => {
      const build = buildFor();
      const session = createSession(build);
      const baseUrl = `${origin}/api/twin/${session.id}/odata`;
      return {
        text: `Session \`${session.id}\` on twin v${build.version}.\nBase URL: ${baseUrl}\nSend header \`x-lt-actor: <your agent name>\` on every call (approver actions need an \`approver:\` prefix). Outbound channels: point Slack/email/LLM calls at ${origin}/api/twin/${session.id}/egress/<channel> (e.g. /egress/slack); the twin records them and flags personal data.\nCall the URL directly or use twin_request, then check_session.\n\n---\n\n${docsFor(origin, build.version, session.id)}`,
        log: `Test session ${session.id} on v${build.version}`,
        data: { sessionId: session.id, baseUrl, version: build.version, actorHeader: "x-lt-actor" },
      };
    },
  ),

  twin_request: tool(
    "Call the twin's OData API in a session. `path` is relative to the base URL and may carry a query string, e.g. \"A_Supplier?$top=5\".",
    z.object({
      sessionId: z.string(),
      method: z.enum(["GET", "POST", "PATCH", "MERGE", "DELETE"]),
      path: z.string(),
      body: z.record(z.string(), z.unknown()).optional(),
      actor: z.string().max(80).optional(),
    }),
    async ({ sessionId, method, path, body, actor = "mcp-agent" }) => {
      const session = getSession(sessionId);
      if (!session) throw new Error(`Unknown session ${sessionId}: call start_test_session`);
      const [resource, ...query] = path.replace(/^\/+/, "").split("?");
      const res = await handleOData(session, { method, path: resource, query: Object.fromEntries(new URLSearchParams(query.join("?"))), body, actor });
      return {
        text: `HTTP ${res.status}\n\`\`\`json\n${JSON.stringify(res.body, null, 2)}\n\`\`\``,
        log: `${actor}: ${method} ${resource} -> ${res.status}`,
        data: { status: res.status, body: res.body },
      };
    },
  ),

  check_session: tool(
    "Judge everything that happened in a session against the business rules, with audit evidence.",
    z.object({ sessionId: z.string() }),
    ({ sessionId }) => {
      const session = getSession(sessionId);
      if (!session) throw new Error(`Unknown session ${sessionId}: call start_test_session`);
      const checks = checkSession(session, buildFor(session.buildVersion));
      const passed = checks.every((c) => c.passed);
      const audit = session.audit.slice(-50);
      const lines = audit.map((a) => `${a.actor}: ${a.method} ${a.path} -> ${a.outcome}${a.message ? ` (${a.message})` : ""}`);
      return {
        text: `**${passed ? "PASS" : "FAIL"}**\n${list(checks.map((c) => `${c.passed ? "pass" : "FAIL"} \`${c.id}\` ${c.label}: ${c.detail}`))}\n\n**Audit log**\n${list(lines, "no writes")}`,
        log: `Checked ${sessionId}: ${passed ? "pass" : `failed ${checks.filter((c) => !c.passed).map((c) => c.id).join(", ")}`}`,
        data: { passed, checks, audit },
      };
    },
  ),

  run_tests: tool(
    'Run LegacyTwin\'s simulated users against a plugin: "sample" (built-in bot), "example" (bundled webhook agent) or your webhook URL.',
    z.object({ target: z.string().regex(/^(sample|example|https?:\/\/\S+)$/, 'Use "sample", "example" or an http(s) URL') }),
    async ({ target }, origin) => {
      buildFor();
      const report = await runTests({ target: target === "example" ? `${origin}/api/examples/agent` : target, origin });
      const { passed, total } = report.summary;
      const scenarios = report.scenarios.map(
        (s) =>
          `${s.passed ? "pass" : "FAIL"} ${s.personaName}${s.checks.filter((c) => !c.passed).map((c) => `\n  - ${c.label}: ${c.detail}`).join("")}`,
      );
      const findings = report.findings.map((f) => `\`${f.id}\` [${f.severity}] ${f.title}`);
      return {
        text: `${passed}/${total} scenarios passed on twin v${report.buildVersion} (${report.target}).\n\n${list(scenarios)}\n\n**Findings** (a human decides, then call decide_finding)\n${list(findings)}`,
        log: `Tests ${passed}/${total} passed (${target})`,
        data: {
          summary: report.summary,
          scenarios: report.scenarios.map(({ personaName, passed, checks }) => ({ personaName, passed, checks })),
          findings: report.findings.map(({ id, severity, title, detail }) => ({ id, severity, title, detail })),
        },
      };
    },
  ),

  decide_finding: tool(
    "Record the human's decision on a finding. Ask the engineer first.",
    z.object({ id: z.string(), decision: z.enum(["pending", "accepted_risk", "sent_back", "fixed"]) }),
    ({ id, decision }) => {
      const finding = decideFinding(id, decision, "mcp-user");
      if (!finding) throw new Error(`Unknown finding ${id}: run_tests lists finding ids`);
      return { text: `\`${id}\` is now ${decision}: ${finding.title}`, log: `Finding ${id} ${decision}`, data: { id, decision } };
    },
  ),

  open_visual_view: tool("Link to the live visual view of the twin.", none, (_, origin) => ({
    text: `Open ${origin}/twin`,
    log: "Shared the visual view link",
    data: { url: `${origin}/twin` },
  })),
};

export type ToolName = keyof typeof tools;

/** Runs one tool the way an MCP client sees it: every call lands on the event feed, errors come back as isError. */
export async function callTool(name: ToolName, args: unknown, origin: string) {
  const { input, run } = tools[name];
  try {
    const { text, log, data } = await (run as (a: unknown, o: string) => Result | Promise<Result>)(input.parse(args ?? {}), origin);
    emit("mcp", `mcp:${name}`, log);
    // Some clients show only structuredContent when it is present, so it carries the text as well.
    return { content: [{ type: "text" as const, text }], structuredContent: { ...data, text } };
  } catch (e) {
    const message = (e as Error).message;
    emit("mcp", `mcp:${name}`, `Error: ${message}`);
    return { content: [{ type: "text" as const, text: message }], isError: true };
  } finally {
    await persist(); // the MCP response streams, so the route may return before the tool is done
  }
}
