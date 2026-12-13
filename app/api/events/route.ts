import { connection } from "next/server";
import { z } from "zod";
import { emit, ws } from "@/lib/workspace";

// GET ?since=<id>: events newer than that id (the visual view polls this).
export async function GET(req: Request) {
  await connection();
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0);
  return Response.json({ system: ws().system, events: ws().events.filter((e) => e.id > since) });
}

// POST: droid status from scripts/factory/build-twin.sh.
const Body = z.object({
  actor: z.string().max(80),
  message: z.string().max(500),
  status: z.enum(["running", "done", "failed", "check"]).optional(),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { actor, message, status? }" }, { status: 400 });
  const { actor, message, status } = parsed.data;
  return Response.json(emit("droid", actor, message, { status }));
}
