import { connection } from "next/server";
import { latestBuild, withWs, ws } from "@/lib/workspace";
import type { TwinSession } from "@/lib/types";

type Row = Record<string, unknown>;

/** Shape of GET /api/twin/data: the latest build's records as the ERP screen shows them. */
export interface TwinData {
  name: string;
  version: number;
  builtAt: string;
  sessionId: string | null;
  sets: { set: string; label: string; key: string; fields: { name: string; pii: boolean }[]; rows: Row[] }[];
  /** Writes (accepted or rejected) from the last few seconds, for row highlighting. */
  changed: { id: string; set: string; key: string; rejected: boolean }[];
}

/** The most recently active session of this build, so writes show up. */
function activeSession(version: number): TwinSession | undefined {
  const { events, sessions } = ws();
  const current = Object.values(sessions).filter((s) => s.buildVersion === version);
  for (let i = events.length - 1; i >= 0; i--) {
    const hit = current.find((s) => s.id === events[i].data?.sessionId);
    if (hit) return hit;
  }
  return current[current.length - 1];
}

export const GET = withWs(async () => {
  await connection(); // live in-memory state: never prerender
  const build = latestBuild();
  if (!build) return Response.json(null);
  const session = activeSession(build.version);
  const data = (session?.data ?? build.seed) as unknown as Record<string, Row[]>;
  // Builds without template entities (original P2P engine) derive their columns from the rows.
  const entities = build.template?.entities.length
    ? build.template.entities
    : Object.entries(data).map(([set, rows]) => ({
        set,
        label: set.replace(/^A_/, ""),
        fields: Object.keys(rows[0] ?? {}).map((name) => ({ name, key: false, pii: false })),
      }));
  const now = Date.now();
  const body: TwinData = {
    name: build.template?.name ?? ws().system.name,
    version: build.version,
    builtAt: build.builtAt,
    sessionId: session?.id ?? null,
    sets: entities.map((e) => ({
      set: e.set,
      label: e.label,
      key: (e.fields.find((f) => f.key) ?? e.fields[0])?.name ?? "",
      fields: e.fields.map((f) => ({ name: f.name, pii: "pii" in f && !!f.pii })),
      rows: data[e.set] ?? [],
    })),
    changed: (session?.audit ?? []).flatMap((a, i) =>
      now - Date.parse(a.at) < 4000
        ? [{ id: `${i}`, set: String(a.entitySet), key: a.key, rejected: a.outcome === "rejected" || /bypassed/.test(a.message ?? "") }]
        : [],
    ),
  };
  return Response.json(body);
});
