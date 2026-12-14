import { createSession, errorBody } from "@/lib/twin";
import { latestBuild, withWs } from "@/lib/workspace";

export const POST = withWs(async (request: Request) => {
  const build = latestBuild();
  if (!build) return Response.json(errorBody("NO_BUILD", "Build the twin first"), { status: 409 });
  const { id } = createSession(build);
  return Response.json({ sessionId: id, baseUrl: `${new URL(request.url).origin}/api/twin/${id}/odata` });
});
