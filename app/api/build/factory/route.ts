import { importFactoryOutput, type FactoryOutput } from "@/lib/builder/factory";
import { withWs } from "@/lib/workspace";

// POST { architecture?, seed?, docs? } from scripts/factory/build-twin.sh. 422 with the failed checks if validation fails.
export const POST = withWs(async (req: Request) => {
  const body = (await req.json().catch(() => null)) as FactoryOutput | null;
  if (!body) return Response.json({ error: "Expected { architecture?, seed?, docs? }" }, { status: 400 });
  const result = await importFactoryOutput(body);
  return Response.json(result, { status: result.ok ? 200 : 422 });
});
