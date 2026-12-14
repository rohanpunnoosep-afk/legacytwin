import { loadSamples } from "@/lib/input";
import { withWs, ws } from "@/lib/workspace";
import { rebuild } from "@/lib/builder";

export const POST = withWs(async () => {
  await loadSamples();
  // Continuous builder: every input change produces a new twin build.
  const build = await rebuild();
  return Response.json({ cards: ws().cards, questions: ws().questions, buildVersion: build.version });
});
