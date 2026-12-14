import { z } from "zod";
import { ingest } from "@/lib/input";
import { withWs, ws } from "@/lib/workspace";
import { rebuild } from "@/lib/builder";

const body = z.object({
  sources: z
    .array(z.object({
      type: z.enum(["founder_notes", "interview", "doc", "industry_reference"]),
      name: z.string().min(1),
      text: z.string().min(1).max(50_000),
    }))
    .min(1)
    .max(10),
});

export const POST = withWs(async (request: Request) => {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { sources: [{ type, name, text }] }" }, { status: 400 });
  await ingest(parsed.data.sources);
  // Continuous builder: every input change produces a new twin build.
  const build = await rebuild();
  return Response.json({ cards: ws().cards, questions: ws().questions, buildVersion: build.version });
});
