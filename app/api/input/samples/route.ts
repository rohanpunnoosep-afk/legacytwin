import { loadSamples } from "@/lib/input";
import { ws } from "@/lib/workspace";
import { rebuild } from "@/lib/builder";

export async function POST() {
  await loadSamples();
  // Continuous builder: every input change produces a new twin build.
  const build = await rebuild();
  return Response.json({ cards: ws().cards, questions: ws().questions, buildVersion: build.version });
}
