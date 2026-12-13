import type { EntityDef, EntitySet, FaultConfig, FieldDef, RuleCard, RuleConfig, RuleKey } from "@/lib/types";
import type { Log } from "./log";

const DEFAULT_PARAMS: Record<RuleKey, RuleConfig["params"]> = {
  "po.approval_threshold": { amount: 10000, currency: "USD" },
  "invoice.three_way_match": { tolerancePct: 2 },
  "supplier.must_be_active": {},
  "payment.requires_cleared_invoice": {},
};

// "Name" is a required string. Suffixes: * key, # number, @ date, ! boolean, ? optional.
function entity(set: EntitySet, spec: string): EntityDef {
  const fields = spec.split(" ").map((token): FieldDef => {
    const name = token.replace(/[*#?@!]/g, "");
    const type = token.includes("#") ? "number" : token.includes("@") ? "date" : token.includes("!") ? "boolean" : "string";
    return { name, type, ...(token.includes("*") && { key: true }), required: !token.includes("?") };
  });
  return { set, fields };
}

const ENTITIES: EntityDef[] = [
  entity("A_Supplier", "Supplier* SupplierName Country? IsBlocked!"),
  entity(
    "A_PurchaseOrder",
    "PurchaseOrder* Supplier CompanyCode PurchasingOrganization PurchaseOrderDate@ DocumentCurrency NetAmount# ReleaseStatus CreatedByUser?",
  ),
  entity("A_PurchaseOrderItem", "PurchaseOrder* PurchaseOrderItem* Material? OrderQuantity# NetPriceAmount#"),
  entity("A_GoodsReceipt", "MaterialDocument* PurchaseOrder QuantityReceived# PostingDate@"),
  entity("A_SupplierInvoice", "SupplierInvoice* PurchaseOrder Supplier InvoiceAmount# DocumentCurrency Status"),
  entity("A_Payment", "Payment* SupplierInvoice Amount# PaymentDate@"),
];

function rulesAgent(cards: RuleCard[], log: Log): RuleConfig[] {
  return (Object.keys(DEFAULT_PARAMS) as RuleKey[]).flatMap((key) => {
    const matching = cards.filter((c) => c.ruleKey === key && c.status !== "rejected");
    const card = matching.find((c) => c.status === "confirmed") ?? matching[0];
    if (!card) {
      log("rules-agent", `No card for ${key}; rule not enabled.`);
      return [];
    }
    const params = { ...DEFAULT_PARAMS[key], ...card.params };
    log(
      "rules-agent",
      card.status === "conflict"
        ? `WARNING: ${key} is unresolved (card ${card.id} is in conflict). Using first source's params ${JSON.stringify(params)}.`
        : `Enabled ${key} ${JSON.stringify(params)} from ${card.id} v${card.version}.`,
    );
    return [{ key, enabled: true, params, cardId: card.id }];
  });
}

export function buildArchitecture(cards: RuleCard[], log: Log) {
  const shapeCards = cards.filter((c) => c.kind === "entity" || c.kind === "field").length;
  log("entity-agent", `${ENTITIES.length} entity sets from the SAP purchase-order reference and ${shapeCards} entity/field cards.`);
  log("protocol-agent", "OData v2 conventions: { d: ... } envelope, $filter/$top/$skip/$select, error envelope, Release/Approve actions.");
  const rules = rulesAgent(cards, log);
  const faults: FaultConfig = { latencyMs: 0, errorRate: 0, rateLimitPerMinute: 0 };
  log("fault-agent", "Fault injector off by default (latency 0 ms, 503 rate 0, no rate limit).");
  return { entities: ENTITIES, rules, faults };
}
