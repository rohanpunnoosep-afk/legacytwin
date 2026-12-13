"use client";

import type { AppState } from "@/app/components/api";
import { Box, Chip } from "@/app/components/ui";
import type { EntitySet, RuleCard, RuleKey } from "@/lib/types";
import type { Pulse } from "./useLive";

const W = 210;
const H = 112;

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
    text: (p) =>
      `approval > ${Number(p.amount ?? 0).toLocaleString("en-US", { style: "currency", currency: String(p.currency ?? "USD"), maximumFractionDigits: 0 })}`,
  },
  "invoice.three_way_match": { x: 590, y: 388, text: (p) => `3-way match ±${p.tolerancePct ?? "?"}%` },
  "payment.requires_cleared_invoice": { x: 875, y: 506, text: () => "cleared invoice only" },
};

const PULSE = { green: "#10b981", red: "#ef4444", amber: "#f59e0b" };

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
        <style>{`@keyframes lt-pulse{0%{stroke-width:2;opacity:1}100%{stroke-width:22;opacity:0}}`}</style>
        <defs>
          <marker id="lt-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill="#94a3b8" />
          </marker>
        </defs>
        {EDGES.map((d) => (
          <path key={d} d={d} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray={legacy ? "6 6" : undefined} markerEnd="url(#lt-arrow)" />
        ))}
        {NODES.map((n) => {
          const fields = build?.entities.find((e) => e.set === n.set)?.fields ?? [];
          const names = [...fields.filter((f) => f.key), ...fields.filter((f) => !f.key)].map((f) => f.name);
          const covering = cards.filter((c) => c.checklistItem && n.items.includes(c.checklistItem));
          const pulse = !legacy && pulses[n.set]?.until > now ? pulses[n.set] : undefined;
          const unknown = legacy && !covering.length;
          return (
            <g key={n.set} transform={`translate(${n.x},${n.y})`}>
              {pulse && (
                <rect key={pulse.id} width={W} height={H} rx="14" fill="none" stroke={PULSE[pulse.tone]} style={{ animation: "lt-pulse 1.5s ease-out forwards" }} />
              )}
              <rect
                width={W}
                height={H}
                rx="14"
                fill={legacy ? "#fffbeb" : "#ffffff"}
                stroke={pulse ? PULSE[pulse.tone] : legacy ? "#d6a756" : "#cbd5e1"}
                strokeWidth={pulse ? 4 : 1.5}
                strokeDasharray={unknown ? "5 5" : undefined}
              />
              <text x="14" y="27" fontSize="17" fontWeight="700" fill="#0f172a">{n.label}</text>
              <text x="14" y="45" fontSize="11.5" fill="#64748b" fontFamily="ui-monospace, monospace">{n.set}</text>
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
              {pulse?.tone === "amber" && (
                <g>
                  <rect x={W - 80} y="-12" width="74" height="24" rx="12" fill="#f59e0b" />
                  <text x={W - 43} y="5" fontSize="12" fontWeight="800" fill="#ffffff" textAnchor="middle">BYPASS</text>
                </g>
              )}
            </g>
          );
        })}
        {badges.map(({ key, spec, label, unsure }) => {
          const width = label.length * 6.8 + 22;
          return (
            <g key={key} transform={`translate(${spec.x},${spec.y})`}>
              <title>{key}</title>
              <rect x={-width / 2} y="-13" width={width} height="26" rx="13" fill={unsure ? "#fee2e2" : "#eef2ff"} stroke={unsure ? "#f87171" : "#818cf8"} />
              <text y="4" fontSize="12" fontWeight="600" fill={unsure ? "#991b1b" : "#3730a3"} textAnchor="middle">{label}</text>
            </g>
          );
        })}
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
