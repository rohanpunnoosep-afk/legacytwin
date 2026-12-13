import type { EventKind, LtEvent, Workspace, TwinBuild } from "./types";

// In-memory state shared by all API routes in one server instance.
// V0 trade-off: on Vercel a cold start resets it; the UI can reload the samples in one click.
const g = globalThis as unknown as { __lt?: Workspace };

export function ws(): Workspace {
  if (!g.__lt)
    g.__lt = {
      templateId: "sap-p2p",
      system: { name: "SAP procure-to-pay (demo)", description: "" },
      events: [],
      sources: [],
      cards: [],
      questions: [],
      builds: [],
      sessions: {},
      reports: [],
    };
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

const MAX_EVENTS = 500;
/** Append to the event feed the visual view renders. Keeps the newest MAX_EVENTS. */
export function emit(kind: EventKind, actor: string, message: string, data?: Record<string, unknown>): LtEvent {
  const events = ws().events;
  const event = { id: (events[events.length - 1]?.id ?? 0) + 1, at: nowIso(), kind, actor, message, data };
  events.push(event);
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
  return event;
}
