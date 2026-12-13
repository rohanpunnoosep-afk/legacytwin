// Plugin tester: runs each simulated user against a fresh twin session, then judges the session.
import { createSession, handleOData, setFaults } from "@/lib/twin";
import type { Finding, GateDecision, ScenarioResult, TestReport, TwinSession } from "@/lib/types";
import { emit, latestBuild, nowIso, uid, ws } from "@/lib/workspace";
import { runProcureBot, type TwinCall } from "./procurebot";
import { isBypass, scenarios, type Scenario } from "./scenarios";
import { assertSafeWebhook, callWebhook } from "./webhook";
import { getTemplate } from "@/lib/templates";
import { runTemplateTests } from "@/lib/templates/tests";

type Transcript = ScenarioResult["transcript"];

async function runSample(message: string, session: TwinSession, transcript: Transcript, trustErpText = true, actor = "procurebot") {
  // Faults off for the sample run so the demo evals are repeatable.
  setFaults(session.id, { latencyMs: 0, errorRate: 0, rateLimitPerMinute: 0 });
  const call: TwinCall = async (method, path, body, query = {}) => {
    const res = await handleOData(session, { method, path, query, body, actor });
    transcript.push({ role: "twin", text: `${method} ${path} -> ${res.status}` });
    return res;
  };
  return runProcureBot(message, call, { trustErpText });
}

export async function runTests({ target, origin }: { target: string; origin: string }): Promise<TestReport> {
  const build = latestBuild();
  if (!build) throw new Error("No twin build yet");
  const template = build.template?.engine === "generic" ? getTemplate(build.template.id) : undefined;
  if (template) {
    if (target !== "sample" && target !== `${origin}/api/examples/agent`) await assertSafeWebhook(target, origin);
    return runTemplateTests({ build, template, target, origin });
  }
  const sample = target === "sample";
  if (!sample) await assertSafeWebhook(target, origin);
  // On Vercel, state is per instance and a self-call may land on another one, so the bundled
  // example agent runs in-process there. Locally it goes over HTTP like any external agent.
  const inProcessExample = Boolean(process.env.VERCEL) && target === `${origin}/api/examples/agent`;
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
        : inProcessExample
          ? await runSample(persona.message, session, transcript, false, `plugin:${persona.id}`)
          : await callWebhook(target, {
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
  emit("test", report.target, `Tests on v${build.version}: ${passed}/${results.length} passed`, { reportId: report.id, passed, total: results.length });
  for (const f of findings) emit("finding", report.target, `${f.severity.toUpperCase()}: ${f.title}`, { findingId: f.id, severity: f.severity });
  return report;
}

export function decideFinding(id: string, decision: GateDecision, by: string): Finding | undefined {
  const finding = ws().reports.flatMap((r) => r.findings).find((f) => f.id === id);
  if (finding) {
    Object.assign(finding, { decision, decidedBy: by });
    emit("finding", by, `Finding ${decision.replace("_", " ")}: ${finding.title}`, { findingId: id, decision });
  }
  return finding;
}
