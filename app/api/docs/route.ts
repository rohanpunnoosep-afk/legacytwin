import { connection } from "next/server";
import { latestBuild, withWs, ws } from "@/lib/workspace";

// GET ?version=N for that build's docs (docs are versioned with the twin); latest by default.
export const GET = withWs(async (req: Request) => {
  await connection(); // docs change with every build: never prerender
  const v = new URL(req.url).searchParams.get("version");
  const build = v ? ws().builds.find((b) => b.version === Number(v)) : latestBuild();
  if (!build) return Response.json({ error: v ? `No twin version ${v}.` : "No twin build yet." }, { status: 404 });
  return new Response(build.docsMarkdown, { headers: { "content-type": "text/markdown; charset=utf-8" } });
});
