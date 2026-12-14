import { errorBody, getSession, setFaults } from "@/lib/twin";
import { withWs } from "@/lib/workspace";

export const PATCH = withWs(async (request: Request, { params }: { params: Promise<{ sessionId: string }> }) => {
  const { sessionId } = await params;
  if (!getSession(sessionId)) return Response.json(errorBody("NO_SESSION", "Unknown session"), { status: 404 });
  return Response.json(setFaults(sessionId, await request.json().catch(() => ({}))));
});
