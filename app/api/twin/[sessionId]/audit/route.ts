import { errorBody, getSession } from "@/lib/twin";

export async function GET(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const session = getSession((await params).sessionId);
  if (!session) return Response.json(errorBody("NO_SESSION", "Unknown session"), { status: 404 });
  return Response.json(session.audit);
}
