"use client";

import { useEffect, useState } from "react";
import { api, type AppState } from "@/app/components/api";
import type { LtEvent, Workspace } from "@/lib/types";

const KEEP = 200;
/** Disagreeing polls in a row before a reply is believed (each serverless instance holds its own workspace). */
const CONFIRM = 4;
export type Pulse = { id: number; tone: "green" | "red" | "amber"; until: number };

/** Runs `tick` again `ms` after it finishes, so slow responses never pile up. */
function poll(tick: () => Promise<void>, ms: number) {
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const loop = async () => {
    await tick();
    if (!stopped) timer = setTimeout(loop, ms);
  };
  loop();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/** Keeps the last good reply: a stale one is only accepted after CONFIRM polls in a row (a genuine reset). */
export function lastGood<T>(stale: (prev: T, next: T) => boolean) {
  let prev: T | undefined;
  let misses = 0;
  return (next: T): T => {
    if (prev !== undefined && stale(prev, next) && ++misses < CONFIRM) return prev;
    misses = 0;
    return (prev = next);
  };
}

type Build = { version: number; builtAt: string } | null;
export const olderBuild = (prev: Build, next: Build) =>
  !!prev && (!next || next.version < prev.version || (next.version === prev.version && next.builtAt < prev.builtAt));

export function useLive() {
  const [state, setState] = useState<AppState | null>(null);
  const [system, setSystem] = useState<Workspace["system"] | null>(null);
  const [events, setEvents] = useState<LtEvent[]>([]); // oldest first
  const [pulses, setPulses] = useState<Record<string, Pulse>>({});
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const keep = lastGood<AppState>((a, b) => olderBuild(a.latest, b.latest));
    return poll(async () => {
      try {
        setState(keep(await api<AppState>("/api/state", undefined, "GET")));
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
    }, 2000);
  }, []);

  useEffect(() => {
    let last: LtEvent | undefined;
    let primed = false; // the backlog from the first fetch does not pulse
    let misses = 0;
    return poll(async () => {
      setNow(Date.now());
      try {
        // Re-read the last event: if it is gone or different, another instance answered or the workspace was reset.
        const res = await api<{ system: Workspace["system"]; events: LtEvent[] }>(
          `/api/events?since=${last ? last.id - 1 : 0}`,
          undefined,
          "GET",
        );
        const seen = last;
        if (seen && !res.events.some((e) => e.id === seen.id && e.at === seen.at)) {
          if (++misses < CONFIRM) return;
          misses = 0;
          last = undefined;
          setEvents([]);
          setPulses({});
          return;
        }
        misses = 0;
        setSystem((old) => res.system ?? old);
        const fresh = res.events.filter((e) => !seen || e.id > seen.id).sort((a, b) => a.id - b.id);
        const wasPrimed = primed;
        primed = true;
        if (!fresh.length) return;
        last = fresh[fresh.length - 1];
        setEvents((old) => [...new Map([...old, ...fresh].map((e) => [e.id, e])).values()].sort((a, b) => a.id - b.id).slice(-KEEP));
        if (!wasPrimed) return;
        const until = Date.now() + 1500;
        const next: Record<string, Pulse> = {};
        for (const e of fresh) {
          const set = e.data?.entitySet;
          if (e.kind !== "twin" || typeof set !== "string") continue;
          const tone = e.data?.bypass ? "amber" : e.data?.outcome === "rejected" ? "red" : "green";
          // Within one batch, a bypass or rejection outranks a later plain read.
          if (tone === "green" && next[set] && next[set].tone !== "green") continue;
          next[set] = { id: e.id, tone, until };
        }
        setPulses((old) => ({ ...old, ...next }));
      } catch {
        // the state poll reports connection errors
      }
    }, 1500);
  }, []);

  return { state, system, events, pulses, now, error };
}

export function ago(at: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(at)) / 1000));
  return s < 5 ? "just now" : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : `${Math.floor(s / 3600)}h ago`;
}
