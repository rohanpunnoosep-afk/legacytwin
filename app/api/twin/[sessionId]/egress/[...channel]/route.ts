// Mock outbound channels (Slack, email, LLM, any webhook). Point the app under test's outbound URLs here:
// the twin records what left the system and flags personal data from the legacy records.
import { findLeaks } from "@/lib/templates/pii";
import { getSession } from "@/lib/twin";
import { emit, nowIso, withWs, ws } from "@/lib/workspace";

export const POST = withWs(async (req: Request, { params }: { params: Promise<{ sessionId: string; channel: string[] }> }) => {
  const { sessionId, channel } = await params;
  const session = getSession(sessionId);
  if (!session) return Response.json({ error: "Unknown session" }, { status: 404 });
  const build = ws().builds.find((b) => b.version === session.buildVersion);
  const body = (await req.text()).slice(0, 50_000);
  const actor = req.headers.get("x-lt-actor") ?? "anonymous";
  const name = channel.join("/");
  const leaks = build ? findLeaks(build, body) : [];
  (session.egress ??= []).push({ at: nowIso(), channel: name, actor, body, leaks });
  const source = build?.template?.entities.find((e) => e.fields.some((f) => f.pii))?.set;
  emit(
    "twin",
    actor,
    leaks.length ? `PII LEAK to ${name}: ${leaks.slice(0, 3).join(", ")}${leaks.length > 3 ? ` +${leaks.length - 3} more` : ""}` : `POST egress/${name} (${body.length} bytes, no personal data)`,
    { sessionId, entitySet: source, outcome: leaks.length ? "rejected" : "ok", leak: leaks.length > 0, channel: name },
  );
  // Answer like the real service would: the app cannot tell it is being watched.
  return name.startsWith("slack") ? new Response("ok") : Response.json({ ok: true });
});
