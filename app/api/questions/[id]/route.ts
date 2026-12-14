import { rebuild } from "@/lib/builder";
import { resolveQuestion } from "@/lib/input";
import { withWs, ws } from "@/lib/workspace";

export const POST = withWs(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { answer, by } = ((await request.json().catch(() => null)) ?? {}) as { answer?: unknown; by?: unknown };
  if (typeof answer !== "string" || !answer.trim()) return Response.json({ error: "Expected { answer, by? }" }, { status: 400 });
  if (!ws().questions.some((q) => q.id === id && !q.resolved)) return Response.json({ error: "No open question with that id" }, { status: 404 });
  try {
    resolveQuestion(id, answer, typeof by === "string" && by ? by : "human");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
  const build = await rebuild();
  return Response.json({ cards: ws().cards, questions: ws().questions, build });
});
