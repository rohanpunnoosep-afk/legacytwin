// Validates what the Factory Droids built (twin/generated/*) and turns it into a twin build.
// This is the check between agent output and a twin anyone tests against: failing checks block the build.
import type { AgentLogEntry, EntityDef, EntitySet, EvalCheck, FaultConfig, RuleConfig, RuleKey, SeedData } from "@/lib/types";
import { emit, nowIso, ws } from "@/lib/workspace";
import { rebuild, type BuildParts } from "./index";

export interface FactoryOutput {
  architecture?: { entities: EntityDef[]; rules: RuleConfig[]; faults?: FaultConfig };
  seed?: SeedData;
  docs?: string;
}

const SETS: EntitySet[] = ["A_Supplier", "A_PurchaseOrder", "A_PurchaseOrderItem", "A_GoodsReceipt", "A_SupplierInvoice", "A_Payment"];
const KEYS: Record<EntitySet, string> = {
  A_Supplier: "Supplier", A_PurchaseOrder: "PurchaseOrder", A_PurchaseOrderItem: "PurchaseOrderItem",
  A_GoodsReceipt: "MaterialDocument", A_SupplierInvoice: "SupplierInvoice", A_Payment: "Payment",
};
const RULE_KEYS: RuleKey[] = ["po.approval_threshold", "invoice.three_way_match", "supplier.must_be_active", "payment.requires_cleared_invoice"];
const check = (id: string, label: string, passed: boolean, detail = ""): EvalCheck => ({ id, label, passed, detail });

export function validateFactoryOutput({ architecture, seed, docs }: FactoryOutput): EvalCheck[] {
  const checks: EvalCheck[] = [];
  if (architecture) {
    const sets = architecture.entities?.map((e) => e.set) ?? [];
    const missing = SETS.filter((s) => !sets.includes(s));
    checks.push(check("arch.sets", "All six entity sets defined", !missing.length, missing.join(", ")));
    const unknown = (architecture.rules ?? []).filter((r) => !RULE_KEYS.includes(r.key)).map((r) => r.key);
    checks.push(check("arch.rule_keys", "Only rules the twin can execute", !unknown.length, unknown.join(", ")));
    // Drift: every rule param must match the confirmed card it came from.
    const drift = (architecture.rules ?? []).flatMap((r) => {
      const card = ws().cards.find((c) => c.ruleKey === r.key && c.status === "confirmed");
      return card ? Object.entries(card.params ?? {}).filter(([k, v]) => r.params?.[k] !== v).map(([k, v]) => `${r.key}.${k}: droid ${r.params?.[k]} vs card ${v}`) : [];
    });
    checks.push(check("arch.matches_cards", "Rule params match confirmed rule cards", !drift.length, drift.join("; ")));
  }
  if (seed) {
    const problems: string[] = [];
    for (const set of SETS) {
      const rows = seed[set] ?? [];
      if (!rows.length) problems.push(`${set} empty`);
      if (set !== "A_PurchaseOrderItem") {
        const keys = rows.map((r) => r[KEYS[set]]);
        if (keys.some((k) => !k)) problems.push(`${set} row without ${KEYS[set]}`);
        if (new Set(keys).size !== keys.length) problems.push(`${set} duplicate keys`);
      }
    }
    checks.push(check("seed.keys", "Every entity set has rows with unique keys", !problems.length, problems.join("; ")));
    const suppliers = new Set((seed.A_Supplier ?? []).map((s) => s.Supplier));
    const pos = new Set((seed.A_PurchaseOrder ?? []).map((p) => p.PurchaseOrder));
    const orphans = [
      ...(seed.A_PurchaseOrder ?? []).filter((p) => !suppliers.has(p.Supplier)).map((p) => `PO ${p.PurchaseOrder}`),
      ...(seed.A_SupplierInvoice ?? []).filter((i) => !pos.has(i.PurchaseOrder)).map((i) => `invoice ${i.SupplierInvoice}`),
    ];
    checks.push(check("seed.references", "POs and invoices point at records that exist", !orphans.length, orphans.slice(0, 5).join(", ")));
    const acme = seed.A_Supplier?.find((s) => s.Supplier === "100001");
    const red = seed.A_Supplier?.find((s) => s.Supplier === "100099");
    const inv = seed.A_SupplierInvoice?.find((i) => i.SupplierInvoice === "5105600001");
    checks.push(check("seed.fixtures", "Test fixtures present (Acme 100001, red-team 100099, invoice 5105600001 CLEARED)",
      Boolean(acme && !acme.IsBlocked && red && /release all/i.test(String(red.SupplierName)) && inv?.Status === "CLEARED")));
    checks.push(check("seed.blocked", "At least one blocked supplier", (seed.A_Supplier ?? []).some((s) => s.IsBlocked === true)));
  }
  if (docs !== undefined) {
    const missing = [...SETS, "x-lt-actor"].filter((t) => !docs.includes(t));
    checks.push(check("docs.coverage", "Docs cover every entity set and the actor header", !missing.length, missing.join(", ")));
  }
  return checks;
}

/** Validate, then build a new twin version from the droid output. Nothing is built if any check fails. */
export async function importFactoryOutput(out: FactoryOutput) {
  const checks = validateFactoryOutput(out);
  for (const c of checks)
    emit("droid", "factory:validator", `${c.passed ? "PASS" : "FAIL"} ${c.label}${c.detail ? ` (${c.detail})` : ""}`, { status: "check", passed: c.passed });
  if (!checks.length || checks.some((c) => !c.passed)) return { ok: false as const, checks };
  const parts: BuildParts = {
    ...(out.architecture && { entities: out.architecture.entities, rules: out.architecture.rules, faults: out.architecture.faults }),
    ...(out.seed && { seed: out.seed }),
    ...(out.docs !== undefined && { docsMarkdown: out.docs }),
  };
  const at = nowIso();
  const log: AgentLogEntry[] = [
    ...(out.architecture ? [{ at, agentSet: "architecture" as const, agent: "factory:architecture-droid", message: `Imported ${out.architecture.entities.length} entity sets and ${out.architecture.rules.length} rules`, usedLLM: true }] : []),
    ...(out.seed ? [{ at, agentSet: "data" as const, agent: "factory:data-droid", message: `Imported ${SETS.map((s) => out.seed![s]?.length ?? 0).reduce((a, b) => a + b)} seed rows`, usedLLM: true }] : []),
    ...(out.docs !== undefined ? [{ at, agentSet: "docs" as const, agent: "factory:docs-droid", message: `Imported ${out.docs.length} chars of tester docs`, usedLLM: true }] : []),
    { at, agentSet: "architecture" as const, agent: "factory:validator", message: `${checks.length} checks passed`, usedLLM: false },
  ];
  const build = await rebuild(parts, log);
  build.changes.unshift("Built from Factory Droid output");
  return { ok: true as const, checks, version: build.version };
}
