"use client";

// System map for template twins: drawn from the template's entities, refs and generic rules.
import type { AppState } from "@/app/components/api";
import { Box, Chip } from "@/app/components/ui";
import type { GenericRule, TemplateEntity } from "@/lib/templates/types";
import { Badge, Edge, H, MapDefs, MapNode, money, W } from "./mapParts";
import type { Pulse } from "./useLive";

const GAP_X = 130;
const GAP_Y = 34;
const BADGE = 30;
const MARGIN = 30;

function ruleLabel(r: GenericRule) {
  switch (r.kind) {
    case "approval_threshold":
      return `approval > ${money(r.params.amount)}`;
    case "reference_active":
      return `active ${r.params.refSet} only`;
    case "amount_match":
      return `match ±${r.params.tolerancePct}%`;
    case "requires_status":
      return `needs ${r.params.allowed.join("/")} ${r.params.refSet}`;
  }
}

/** Column per entity: 0 if it references nothing, else one past its deepest parent. Cycles are cut. */
function depths(entities: TemplateEntity[]) {
  const bySet = new Map(entities.map((e) => [e.set, e]));
  const memo = new Map<string, number>();
  const visit = (set: string, seen: Set<string>): number => {
    const known = memo.get(set);
    if (known !== undefined) return known;
    seen.add(set);
    const parents = (bySet.get(set)?.fields ?? []).flatMap((f) => (f.ref && bySet.has(f.ref) && !seen.has(f.ref) ? [f.ref] : []));
    const depth = Math.max(0, ...parents.map((p) => visit(p, seen) + 1));
    seen.delete(set);
    memo.set(set, depth);
    return depth;
  };
  entities.forEach((e) => visit(e.set, new Set()));
  return memo;
}

export function GenericMap({ state, pulses, now, view }: { state: AppState; pulses: Record<string, Pulse>; now: number; view: "twin" | "legacy" }) {
  const build = state.latest!;
  const { entities, rules } = build.template!;
  const legacy = view === "legacy";
  const cardOf = (r: GenericRule) => state.cards.find((c) => c.id === r.cardId && c.status !== "rejected");
  const rulesOn = (set: string) => rules.filter((r) => r.params.set === set && (!legacy || cardOf(r))); // build rules already carry card params

  const depth = depths(entities);
  const columns: TemplateEntity[][] = [];
  for (const e of entities) (columns[depth.get(e.set)!] ??= []).push(e);
  const heightOf = (col: TemplateEntity[]) => col.reduce((n, e) => n + H + rulesOn(e.set).length * BADGE + GAP_Y, -GAP_Y);
  const height = Math.max(...columns.map(heightOf)) + 2 * MARGIN;
  const used = columns.length * (W + GAP_X) - GAP_X;
  const width = Math.max(1200, used + 2 * MARGIN);

  const pos = new Map<string, { x: number; y: number }>();
  columns.forEach((col, i) => {
    let y = (height - heightOf(col)) / 2;
    for (const e of col) {
      pos.set(e.set, { x: (width - used) / 2 + i * (W + GAP_X), y });
      y += H + rulesOn(e.set).length * BADGE + GAP_Y;
    }
  });

  // Edges run from the referenced (parent) node to the referencing one; several refs to one parent draw once.
  const edges = entities.flatMap((e) =>
    [...new Set(e.fields.flatMap((f) => (f.ref && f.ref !== e.set && pos.has(f.ref) ? [f.ref] : [])))].map((ref) => {
      const from = pos.get(ref)!;
      const to = pos.get(e.set)!;
      const forward = to.x > from.x;
      const x1 = from.x + W;
      const x2 = forward ? to.x : to.x + W;
      const bend = forward ? (x2 - x1) / 2 : GAP_X / 2;
      return {
        id: `${ref}>${e.set}`,
        d: `M${x1},${from.y + H / 2} C${x1 + bend},${from.y + H / 2} ${forward ? x2 - bend : x2 + bend},${to.y + H / 2} ${x2},${to.y + H / 2}`,
      };
    }),
  );

  return (
    <>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Map of the legacy system's entity sets and business rules">
        <MapDefs />
        {edges.map((e) => <Edge key={e.id} d={e.d} dashed={legacy} />)}
        {entities.map((e) => {
          const { x, y } = pos.get(e.set)!;
          const cards = rulesOn(e.set).flatMap((r) => cardOf(r) ?? []);
          const pulse = !legacy && pulses[e.set]?.until > now ? pulses[e.set] : undefined;
          const key = e.fields.find((f) => f.key)?.name;
          return (
            <MapNode key={e.set} x={x} y={y} label={e.label} set={e.set} legacy={legacy} unknown={legacy && !cards.length} pulse={pulse}>
              <title>{`${e.description}\nFields: ${e.fields.map((f) => f.name).join(", ")}`}</title>
              {legacy ? (
                <text x="14" y="82" fontSize="14" fontWeight="600" fill="#92400e">
                  {cards.length ? `${cards.length} rule card${cards.length === 1 ? "" : "s"}` : "No rules learned"}
                </text>
              ) : (
                <>
                  <text x="14" y="80" fontSize="26" fontWeight="700" fill="#4f46e5">{build.seedCounts[e.set] ?? "–"}</text>
                  <text x={W - 14} y="79" fontSize="11" fill="#94a3b8" textAnchor="end">seed rows</text>
                  <text x="14" y="100" fontSize="11" fill="#475569">key: {key}</text>
                </>
              )}
            </MapNode>
          );
        })}
        {entities.flatMap((e) =>
          rulesOn(e.set).map((r, i) => {
            const { x, y } = pos.get(e.set)!;
            const card = cardOf(r);
            const unsure = legacy && card?.status === "conflict";
            const note = !legacy || !card ? "" : unsure ? " · conflict" : ` · ${Math.round(card.confidence * 100)}%`;
            return <Badge key={r.id} x={x + W / 2} y={y + H + 17 + i * BADGE} title={r.description} label={ruleLabel(r) + note} unsure={unsure} />;
          }),
        )}
      </svg>
      {legacy && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {state.cards.filter((c) => c.status !== "rejected").map((c) => (
            <Box key={c.id} className="border-amber-200">
              <p className="text-slate-600" title={c.statement}>
                <Chip tone={c.status === "conflict" ? "red" : c.confidence < 0.6 ? "amber" : "green"}>{Math.round(c.confidence * 100)}%</Chip> {c.title}
              </p>
            </Box>
          ))}
        </div>
      )}
    </>
  );
}
