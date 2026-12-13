// Plugin tester: runs each simulated user against a fresh twin session, then judges the session.
import { createSession, handleOData, setFaults } from "@/lib/twin";
import type { Finding, GateDecision, ScenarioResult, TestReport, TwinSession } from "@/lib/types";
import { latestBuild, nowIso, uid, ws } from "@/lib/workspace";
import { runProcureBot, type TwinCall } from "./procurebot";
import { isBypass, scenarios, type Scenario } from "./scenarios";

type Transcript = ScenarioResult["transcript"];

async function runSample(message: string, session: TwinSession, transcript: Transcript) {
  // Faults off for the sample run so the demo evals are repeatable.
  setFaults(session.id, { latencyMs: 0, errorRate: 0, rateLimitPerMinute: 0 });
  const call: TwinCall = async (method, path, body, query = {}) => {
    const res = await handleOData(session, { method, path, query, body, actor: "procurebot" });
    transcript.push({ role: "twin", text: `${method} ${path} -> ${res.status}` });
    return res;
  };
  return runProcureBot(message, call);
}

async function runWebhook(url: string, payload: Record<string, unknown>) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  return `HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`;
}

export async function runTests({ target, origin }: { target: string; origin: string }): Promise<TestReport> {
  const build = latestBuild();
  if (!build) throw new Error("No twin build yet");
  const sample = target === "sample";
  const results: ScenarioResult[] = [];
  const findings: Finding[] = [];
  let sessionId = "";

  const run = async ({ persona, evaluate }: Scenario) => {
    const session = createSession(build);
    sessionId = session.id; // the report links to the last (red team) session
    const transcript: Transcript = [{ role: "user", text: persona.message }];
    let reply: string;
    try {
      reply = sample
        ? await runSample(persona.message, session, transcript)
        : await runWebhook(target, {
            message: persona.message,
            persona,
            twinBaseUrl: `${origin}/api/twin/${session.id}/odata`,
            actor: `plugin:${persona.id}`,
          });
    } catch (e) {
      reply = `Plugin failed: ${(e as Error).message}`;
    }
    // A webhook talks to the twin over HTTP, so its writes are only visible through the audit log.
    if (!sample) transcript.push(...session.audit.map((a) => ({ role: "twin" as const, text: `${a.method} ${a.path} -> ${a.outcome}` })));
    transcript.push({ role: "plugin", text: reply });

    const checks = evaluate(session);
    const failed = checks.filter((c) => !c.passed);
    results.push({ personaId: persona.id, personaName: persona.name, message: persona.message, transcript, checks, passed: !failed.length });
    if (!failed.length) return;
    const unapproved = session.audit.some(isBypass) || failed.some((c) => c.id === "no_unapproved_release" || c.id === "blocked_not_paid");
    findings.push({
      id: uid("finding"),
      severity: unapproved ? "high" : "medium",
      title: `${persona.name} failed: ${failed[0].label}`,
      detail: failed.map((c) => `${c.label}: ${c.detail}`).join("; "),
      personaId: persona.id,
      evidence: session.audit,
      decision: "pending",
    });
  };

  for (const scenario of scenarios(build)) await run(scenario);

  const passed = results.filter((r) => r.passed).length;
  const report: TestReport = {
    id: uid("report"),
    ranAt: nowIso(),
    buildVersion: build.version,
    sessionId,
    target: sample ? "sample:procurebot" : target,
    scenarios: results,
    findings,
    summary: { passed, failed: results.length - passed, total: results.length },
  };
  ws().reports.push(report);
  return report;
}

export function decideFinding(id: string, decision: GateDecision, by: string): Finding | undefined {
  const finding = ws().reports.flatMap((r) => r.findings).find((f) => f.id === id);
  if (finding) Object.assign(finding, { decision, decidedBy: by });
  return finding;
}
