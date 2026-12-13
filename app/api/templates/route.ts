import { TEMPLATES } from "@/lib/templates";

export function GET() {
  return Response.json(
    TEMPLATES.map(({ id, name, industry, looksLike, summary, hero = false, engine, entities, rules }) => ({
      id, name, industry, looksLike, summary, hero, engine, entityCount: entities.length, ruleCount: rules.length,
    })),
  );
}
