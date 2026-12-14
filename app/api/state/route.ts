import { connection } from "next/server";
import { CHECKLIST } from "@/lib/checklist";
import { latestBuild, withWs, ws } from "@/lib/workspace";
import type { AppState } from "@/app/components/api";

export const GET = withWs(async () => {
  await connection(); // live in-memory state: never prerender
  const { templateId, system, sources, cards, questions, builds, reports } = ws();
  let latest: AppState["latest"] = null;
  const build = latestBuild();
  if (build) {
    const { seed, ...rest } = build;
    latest = { ...rest, seedCounts: Object.fromEntries(Object.entries(seed).map(([set, rows]) => [set, rows.length])) };
  }
  const state: AppState = {
    templateId,
    system,
    sources,
    cards,
    questions,
    builds: builds.map(({ version, builtAt, fidelity, changes }) => ({ version, builtAt, fidelity, changes })),
    latest,
    reports,
    checklist: CHECKLIST,
  };
  return Response.json(state);
});
