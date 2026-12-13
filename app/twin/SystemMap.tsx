"use client";

import type { AppState } from "@/app/components/api";
import { Box, Chip } from "@/app/components/ui";
import type { EntitySet, RuleCard, RuleKey } from "@/lib/types";
import { Badge, Edge, MapDefs, MapNode, money, W } from "./mapParts";
import type { Pulse } from "./useLive";

const NODES: { set: EntitySet; label: string; x: number; y: number; items: string[] }[] = [
  { set: "A_Supplier", label: "Suppliers", x: 10, y: 214, items: ["p2p.supplier"] },
  { set: "A_PurchaseOrder", label: "Purchase orders", x: 430, y: 214, items: ["p2p.po", "p2p.po.approval"] },
  { set: "A_PurchaseOrderItem", label: "Order items", x: 800, y: 30, items: ["p2p.po"] },
  { set: "A_GoodsReceipt", label: "Goods receipts", x: 800, y: 214, items: ["p2p.gr"] },
  { set: "A_SupplierInvoice", label: "Supplier invoices", x: 560, y: 450, items: ["p2p.invoice.match"] },
  { set: "A_Payment", label: "Payments", x: 980, y: 450, items: ["p2p.payment"] },
];

const EDGES = [
  "M220,270 L430,270", // supplier -> PO
  "M640,250 C720,250 720,86 800,86", // PO -> item
  "M640,270 L800,270", // PO -> goods receipt
  "M535,326 C535,400 665,380 665,450", // PO -> invoice
  "M770,506 L980,506", // invoice -> payment
];

// Where each rule's badge sits: on the node or edge it guards.
const RULES: Record<RuleKey, { x: number; y: number; text: (p: Record<string, unknown>) => string }> = {
  "supplier.must_be_active": { x: 325, y: 270, text: () => "supplier must be active" },
  "po.approval_threshold": {
    x: 535,
    y: 196,
    text: (p) => `approval > ${money(p.amount, p.currency ?? "USD")}`,
  },
  "invoice.three_way_match": { x: 590, y: 388, text: (p) => `3-way match ±${p.tolerancePct ?? "?"}%` },
  "payment.requires_cleared_invoice": { x: 875, y: 506, text: () => "cleared invoice only" },
};

const percent = (cards: RuleCard[]) => Math.round((cards.reduce((n, c) => n + c.confidence, 0) / cards.length) * 100);

export function SystemMap({ state, pulses, now, view }: { state: AppState; pulses: Record<string, Pulse>; now: number; view: "twin" | "legacy" }) {
  const build = state.latest;
  const legacy = view === "legacy";
  const cards = state.cards.filter((c) => c.status !== "rejected");

  const badges = (Object.keys(RULES) as RuleKey[]).flatMap((key) => {
    const spec = RULES[key];
    if (!legacy) {
      const rule = build?.rules.find((r) => r.key === key && r.enabled);
      return rule ? [{ key, spec, label: spec.text(rule.params), unsure: false }] : [];
    }
    const matching = cards.filter((c) => c.ruleKey === key);
    const card = matching.find((c) => c.status === "confirmed") ?? matching[0];
    if (!card) return [];
    const unsure = card.status === "conflict";
    return [{ key, spec, label: `${spec.text(card.params ?? {})} · ${unsure ? "conflict" : `${Math.round(card.confidence * 100)}%`}`, unsure }];
  });

  return (
    <>
      <svg viewBox="0 0 1200 572" className="h-auto w-full" role="img" aria-label="Map of the legacy system's entity sets and business rules">
        <MapDefs />
        {EDGES.map((d) => <Edge key={d} d={d} dashed={legacy} />)}
        {NODES.map((n) => {
          const fields = build?.entities.find((e) => e.set === n.set)?.fields ?? [];
          const names = [...fields.filter((f) => f.key), ...fields.filter((f) => !f.key)].map((f) => f.name);
          const covering = cards.filter((c) => c.checklistItem && n.items.includes(c.checklistItem));
          const pulse = !legacy && pulses[n.set]?.until > now ? pulses[n.set] : undefined;
          const unknown = legacy && !covering.length;
          return (
            <MapNode key={n.set} x={n.x} y={n.y} label={n.label} set={n.set} legacy={legacy} unknown={unknown} pulse={pulse}>
              {legacy ? (
                <>
                  <text x="14" y="78" fontSize="15" fontWeight="600" fill="#92400e">
                    {unknown ? "Nothing learned yet" : `${covering.length} rule card${covering.length === 1 ? "" : "s"}`}
                  </text>
                  {!unknown && <text x="14" y="99" fontSize="12" fill="#92400e">{percent(covering)}% confidence</text>}
                </>
              ) : (
                <>
                  <text x="14" y="80" fontSize="26" fontWeight="700" fill="#4f46e5">{build?.seedCounts[n.set] ?? "–"}</text>
                  <text x={W - 14} y="79" fontSize="11" fill="#94a3b8" textAnchor="end">seed rows</text>
                  <text x="14" y="100" fontSize="11" fill="#475569">
                    <title>{names.join(", ")}</title>
                    {names.slice(0, 2).join(" · ")}
                    {names.length > 2 ? ` +${names.length - 2}` : ""}
                  </text>
                </>
              )}
            </MapNode>
          );
        })}
        {badges.map(({ key, spec, label, unsure }) => <Badge key={key} x={spec.x} y={spec.y} title={key} label={label} unsure={unsure} />)}
      </svg>
      {legacy && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {state.checklist.map((item) => {
            const covering = cards.filter((c) => c.checklistItem === item.id);
            const node = NODES.find((n) => n.items.includes(item.id));
            return (
              <Box key={item.id} className={covering.length ? "border-amber-200" : "border-dashed border-slate-300"}>
                <p className="font-semibold text-slate-800">{item.label}</p>
                <p className="mb-1 text-[11px] text-slate-400">{node?.label ?? "Whole API"}</p>
                {!covering.length && <p className="text-slate-500">Not covered by any source.</p>}
                {covering.map((c) => (
                  <p key={c.id} className="mt-1 text-slate-600" title={c.statement}>
                    <Chip tone={c.status === "conflict" ? "red" : c.confidence < 0.6 ? "amber" : "green"}>{Math.round(c.confidence * 100)}%</Chip> {c.title}
                  </p>
                ))}
              </Box>
            );
          })}
        </div>
      )}
    </>
  );
}
