import { rebuild } from "@/lib/builder";
import { withWs } from "@/lib/workspace";

export const POST = withWs(async () => {
  return Response.json(await rebuild());
});
