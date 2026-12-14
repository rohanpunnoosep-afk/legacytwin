import { decideFinding } from "@/lib/tester";
import type { GateDecision } from "@/lib/types";
import { withWs } from "@/lib/workspace";

const DECISIONS: GateDecision[] = ["pending", "accepted_risk", "sent_back", "fixed"];

export const POST = withWs(async (req: Request, { params }: { params: Promise<{ findingId: string }> }) => {
  const { findingId } = await params;
  const { decision, by = "human" } = (await req.json().catch(() => ({}))) as { decision?: GateDecision; by?: string };
  if (!decision || !DECISIONS.includes(decision)) {
    return Response.json({ error: `decision must be one of ${DECISIONS.join(", ")}` }, { status: 400 });
  }
  const finding = decideFinding(findingId, decision, by);
  return finding ? Response.json(finding) : Response.json({ error: "Unknown finding" }, { status: 404 });
});
