import { resetWorkspace } from "@/lib/workspace";

export async function POST() {
  resetWorkspace();
  return Response.json({ ok: true });
}
