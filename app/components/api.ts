import type { ChecklistItem, OpenQuestion, RuleCard, Source, TestReport, TwinBuild, Workspace } from "@/lib/types";

/** Shape of GET /api/state. */
export interface AppState {
  templateId: string;
  system: Workspace["system"];
  sources: Source[];
  cards: RuleCard[];
  questions: OpenQuestion[];
  builds: Pick<TwinBuild, "version" | "builtAt" | "fidelity" | "changes">[];
  latest: (Omit<TwinBuild, "seed"> & { seedCounts: Record<string, number> }) | null;
  reports: TestReport[];
  checklist: ChecklistItem[];
}

export async function api<T = unknown>(url: string, body?: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data?.error?.message?.value ?? data?.error?.message ?? data?.error;
    throw new Error(`${url} failed (${res.status})${typeof err === "string" ? `: ${err}` : ""}`);
  }
  return data as T;
}
