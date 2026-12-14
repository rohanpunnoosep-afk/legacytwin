import { connection } from "next/server";
import type { EventKind, LtEvent, Workspace, TwinBuild } from "./types";

// In-memory state shared by all API routes in one server instance.
// With Upstash/Vercel KV env vars set it is also shared through Redis, so all instances see it (last write wins).
// Without them, a cold start resets it; the UI can reload the samples in one click.
type Stored = Workspace & { rev?: number };
const g = globalThis as unknown as { __lt?: Stored; __ltTimer?: ReturnType<typeof setTimeout>; __ltSaving?: Promise<unknown> };

const KEY = "lt:ws";
const REDIS_URL = process.env.KV_REST_API_URL || process.env.STORAGE_KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.STORAGE_KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const shared = Boolean(REDIS_URL && REDIS_TOKEN);
let warned = false;

/** One Upstash REST command. Errors are logged once and swallowed: a Redis outage never breaks a request. */
async function redis(...command: string[]): Promise<string | null> {
  try {
    const res = await fetch(REDIS_URL!, {
      method: "POST",
      headers: { authorization: `Bearer ${REDIS_TOKEN}` },
      body: JSON.stringify(command),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return ((await res.json()) as { result: string | null }).result;
  } catch (e) {
    if (!warned) console.warn(`Shared workspace unavailable: ${(e as Error).message}`);
    warned = true;
    return null;
  }
}

/** Takes the shared workspace if it is newer than ours. Unsaved local changes are not overwritten. */
export async function hydrate() {
  if (!shared) return;
  const json = await redis("GET", KEY);
  if (!json || g.__ltTimer) return;
  const remote = JSON.parse(json) as Stored;
  // Assigned in place, so a running build holding ws() keeps writing to the live object.
  if ((remote.rev ?? 0) > (ws().rev ?? 0)) Object.assign(ws(), remote);
}

export async function persist() {
  if (!shared) return;
  clearTimeout(g.__ltTimer);
  g.__ltTimer = undefined;
  const state = ws();
  // Time-based, so two instances never produce the same rev.
  state.rev = Math.max((state.rev ?? 0) + 1, Date.now());
  const json = JSON.stringify(state);
  // Chained, so an older snapshot never lands after a newer one.
  g.__ltSaving = Promise.resolve(g.__ltSaving).then(() => redis("SET", KEY, json));
  await g.__ltSaving;
}

/** Debounced, so progress from long builds is shared while they run. */
function schedulePersist() {
  if (shared) g.__ltTimer ??= setTimeout(persist, 300);
}

/** Wraps a route handler: load the shared workspace first, save it after anything that may have changed it. */
export function withWs<A extends unknown[]>(handler: (...args: A) => Response | Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    if (!shared) return handler(...args);
    await connection(); // live state: never prerender
    await hydrate();
    try {
      return await handler(...args);
    } finally {
      if ((args[0] as Request).method !== "GET" || g.__ltTimer) await persist();
    }
  };
}

export function ws(): Stored {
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
  const rev = g.__lt?.rev;
  g.__lt = undefined;
  const fresh = ws();
  fresh.rev = rev; // keeps the reset newer than the copy it replaces
  schedulePersist();
  return fresh;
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
  schedulePersist();
  return event;
}
