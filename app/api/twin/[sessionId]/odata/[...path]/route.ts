import { errorBody, getSession, handleOData } from "@/lib/twin";
import { withWs } from "@/lib/workspace";

type Ctx = { params: Promise<{ sessionId: string; path: string[] }> };

async function handle(request: Request, { params }: Ctx) {
  const { sessionId, path } = await params;
  const session = getSession(sessionId);
  if (!session) return Response.json(errorBody("NO_SESSION", "Unknown session"), { status: 404 });
  const res = await handleOData(session, {
    // Next.js has no MERGE handler, so OData v2 clients tunnel it: POST + X-HTTP-Method.
    method: request.headers.get("x-http-method") ?? request.method,
    path: path.join("/"),
    query: Object.fromEntries(new URL(request.url).searchParams),
    body: await request.json().catch(() => undefined),
    actor: request.headers.get("x-lt-actor") || "anonymous",
  });
  if (res.body === null) return new Response(null, { status: res.status, headers: res.headers });
  return Response.json(res.body, { status: res.status, headers: res.headers });
}

const synced = withWs(handle);
export { synced as GET, synced as POST, synced as PATCH, synced as DELETE };
