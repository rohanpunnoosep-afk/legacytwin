import { resetWorkspace, withWs } from "@/lib/workspace";

export const POST = withWs(async () => {
  resetWorkspace();
  return Response.json({ ok: true });
});
