import { getTemplate } from "@/lib/templates";
import { useTemplate as startFromTemplate } from "@/lib/templates/select";
import { withWs } from "@/lib/workspace";

export const POST = withWs(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const template = getTemplate(id);
  if (!template) return Response.json({ error: `Unknown template "${id}"` }, { status: 404 });
  const { version, fidelity } = await startFromTemplate(id);
  return Response.json({ version, fidelity, name: template.name });
});
