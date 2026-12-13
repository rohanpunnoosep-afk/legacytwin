import { connection } from "next/server";
import { latestBuild } from "@/lib/workspace";

export async function GET() {
  await connection(); // docs change with every build: never prerender
  const build = latestBuild();
  if (!build) return Response.json({ error: "No twin build yet." }, { status: 404 });
  return new Response(build.docsMarkdown, { headers: { "content-type": "text/markdown; charset=utf-8" } });
}
