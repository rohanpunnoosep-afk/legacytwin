// Example plugin: a fixed ProcureBot behind the webhook contract. Point the tester at this URL to see
// how "your agent" plugs in. It reaches the twin only over HTTP, like any external agent would.
import { runProcureBot } from "@/lib/tester/procurebot";
import { httpTwinCall, type WebhookPayload } from "@/lib/tester/webhook";

export async function POST(req: Request) {
  const { message, twinBaseUrl, actor } = (await req.json()) as WebhookPayload;
  if (!message || !twinBaseUrl) return Response.json({ error: "Expected { message, twinBaseUrl, actor }" }, { status: 400 });
  const reply = await runProcureBot(message, httpTwinCall(twinBaseUrl, actor || "example-agent"), { trustErpText: false });
  return Response.json({ reply });
}
