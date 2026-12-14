import { runTests } from "@/lib/tester";
import { latestBuild, withWs } from "@/lib/workspace";

export const POST = withWs(async (req: Request) => {
  const { target = "sample" } = (await req.json().catch(() => ({}))) as { target?: string };
  if (target !== "sample" && !/^https?:\/\//.test(target)) {
    return Response.json({ error: 'target must be "sample" or an http(s) URL' }, { status: 400 });
  }
  if (!latestBuild()) return Response.json({ error: "No twin build yet. Load inputs and build first." }, { status: 409 });
  try {
    return Response.json(await runTests({ target, origin: new URL(req.url).origin }));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
});
