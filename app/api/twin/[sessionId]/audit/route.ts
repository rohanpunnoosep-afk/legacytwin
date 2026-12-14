import { errorBody, getSession } from "@/lib/twin";
import { withWs } from "@/lib/workspace";

export const GET = withWs(async (_request: Request, { params }: { params: Promise<{ sessionId: string }> }) => {
  const session = getSession((await params).sessionId);
  if (!session) return Response.json(errorBody("NO_SESSION", "Unknown session"), { status: 404 });
  return Response.json(session.audit);
});
