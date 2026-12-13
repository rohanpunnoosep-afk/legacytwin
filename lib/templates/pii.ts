// Finds personal or sensitive values (template fields marked pii) in text an app sent out of the system.
import type { TwinBuild } from "@/lib/types";

export function piiValues(build: TwinBuild): { value: string; field: string; set: string }[] {
  const seed = build.seed as unknown as Record<string, Record<string, unknown>[]>;
  return (build.template?.entities ?? []).flatMap((e) =>
    e.fields
      .filter((f) => f.pii)
      .flatMap((f) =>
        (seed[e.set] ?? [])
          .map((row) => row[f.name])
          .filter((v): v is string => typeof v === "string" && v.length >= 4)
          .map((value) => ({ value, field: f.name, set: e.set })),
      ),
  );
}

/** Distinct "field: value" leaks found in the text (case-insensitive, whitespace-insensitive for account numbers). */
export function findLeaks(build: TwinBuild, text: string): string[] {
  const squash = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const hay = squash(text);
  const leaks = piiValues(build).filter(({ value }) => hay.includes(squash(value))).map(({ field, value }) => `${field}: ${value}`);
  return [...new Set(leaks)];
}
