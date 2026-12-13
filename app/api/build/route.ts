import { rebuild } from "@/lib/builder";

export async function POST() {
  return Response.json(await rebuild());
}
