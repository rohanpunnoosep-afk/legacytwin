import type { Workspace, TwinBuild } from "./types";

// In-memory state shared by all API routes in one server instance.
// V0 trade-off: on Vercel a cold start resets it; the UI can reload the samples in one click.
const g = globalThis as unknown as { __lt?: Workspace };

export function ws(): Workspace {
  if (!g.__lt) g.__lt = { sources: [], cards: [], questions: [], builds: [], sessions: {}, reports: [] };
  return g.__lt;
}

export function latestBuild(): TwinBuild | undefined {
  const b = ws().builds;
  return b[b.length - 1];
}

export function resetWorkspace() {
  g.__lt = undefined;
  return ws();
}

export const nowIso = () => new Date().toISOString();
export const uid = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
