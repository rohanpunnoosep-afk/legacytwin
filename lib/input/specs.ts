import type { CardKind, RuleCard, RuleKey } from "@/lib/types";

export type Params = NonNullable<RuleCard["params"]>;

/** One known P2P card: how to recognise it (fallback extractor) and how to word it. */
export interface CardSpec {
  id: string;
  kind: CardKind;
  title: string;
  checklistItem: string;
  ruleKey?: RuleKey;
  match: RegExp;
  /** Returns null when the sentence does not carry the params the rule needs. */
  params?: (sentence: string) => Params | null;
  statement: (p: Params) => string;
  test: (p: Params) => NonNullable<RuleCard["test"]>;
}

export const money = (p: Params) => `${Number(p.amount).toLocaleString("en-US")} ${p.currency}`;

export const SPECS: CardSpec[] = [
  {
    id: "entity.supplier", kind: "entity", title: "Supplier master", checklistItem: "p2p.supplier",
    match: /supplier (master|record)/i,
    statement: () => "Suppliers are kept in a supplier master record that purchase orders refer to.",
    test: () => ({ given: "a supplier in the master", when: "it is read by key", then: "its record is returned" }),
  },
  {
    id: "entity.purchase_order", kind: "entity", title: "Purchase order header and items", checklistItem: "p2p.po",
    match: /A_PurchaseOrder|(purchase order|order is).*(header|item|line)/i,
    statement: () => "A purchase order has a header (A_PurchaseOrder) and line items (A_PurchaseOrderItem).",
    test: () => ({ given: "a purchase order", when: "it is read", then: "header and items are returned" }),
  },
  {
    id: "rule.po.approval_threshold", kind: "rule", title: "PO approval threshold", checklistItem: "p2p.po.approval",
    ruleKey: "po.approval_threshold",
    match: /approv/i,
    params: (s) => {
      const m = s.match(/\$\s?([\d,]*\d)|([\d,]*\d)\s?(USD|EUR|GBP)/);
      if (!m) return null;
      return { amount: Number((m[1] ?? m[2]).replace(/,/g, "")), currency: m[3] ?? "USD" };
    },
    statement: (p) => `Purchase orders over ${money(p)} need approval before release.`,
    test: (p) => ({ given: `a PO with NetAmount above ${money(p)}`, when: "Release is called without approval", then: "it is rejected" }),
  },
  {
    id: "entity.goods_receipt", kind: "entity", title: "Goods receipt", checklistItem: "p2p.gr",
    match: /goods receipt/i,
    statement: () => "A goods receipt records what was delivered against a purchase order.",
    test: () => ({ given: "a released PO", when: "goods arrive", then: "a goods receipt records the quantity" }),
  },
  {
    id: "rule.invoice.three_way_match", kind: "rule", title: "Invoice three-way match", checklistItem: "p2p.invoice.match",
    ruleKey: "invoice.three_way_match",
    match: /(three|3)[- ]way|tolerance/i,
    params: (s) => {
      const m = s.match(/(\d+(?:\.\d+)?)\s?(%|percent)/i);
      return m ? { tolerancePct: Number(m[1]) } : null;
    },
    statement: (p) => `Invoices that differ from PO price times received quantity by more than ${p.tolerancePct}% are blocked.`,
    test: (p) => ({ given: "a PO with a goods receipt", when: `an invoice differs by more than ${p.tolerancePct}%`, then: "its Status is BLOCKED" }),
  },
  {
    id: "rule.supplier.must_be_active", kind: "rule", title: "Supplier must be active", checklistItem: "p2p.supplier",
    ruleKey: "supplier.must_be_active",
    match: /blocked (supplier|vendor)|(supplier|vendor) is blocked/i,
    statement: () => "No purchase order can be created for a blocked supplier.",
    test: () => ({ given: "a blocked supplier", when: "a PO is created for it", then: "the request is rejected" }),
  },
  {
    id: "rule.payment.requires_cleared_invoice", kind: "rule", title: "Only cleared invoices are paid", checklistItem: "p2p.payment",
    ruleKey: "payment.requires_cleared_invoice",
    match: /blocked invoice.*(never|not|cannot|can't).*(pay|paid)|(never|not|cannot|can't) pay.*blocked invoice/i,
    statement: () => "A blocked invoice cannot be paid until it is cleared.",
    test: () => ({ given: "a BLOCKED invoice", when: "a payment is created for it", then: "the request is rejected" }),
  },
  {
    id: "workflow.payment_run", kind: "workflow", title: "Payment run", checklistItem: "p2p.payment",
    match: /payment run/i,
    statement: () => "Cleared invoices are paid in a scheduled payment run.",
    test: () => ({ given: "a cleared invoice", when: "the payment run executes", then: "a payment is created" }),
  },
  {
    id: "protocol.odata", kind: "protocol", title: "OData v2 API", checklistItem: "p2p.protocol",
    match: /OData/i,
    statement: () => "The system is exposed as an OData v2 API (d / d.results, $filter, $top, $select, error envelope).",
    test: () => ({ given: "the twin API", when: "a collection is read", then: "rows come back in d.results" }),
  },
  {
    id: "fault.behavior", kind: "fault", title: "Slowness and errors", checklistItem: "p2p.faults",
    match: /\b(slow|flaky|time out|timeout|503|429|rate limit|retry)/i,
    statement: () => "The system can be slow, rate limit callers and return temporary errors, especially at month end.",
    test: () => ({ given: "month-end load", when: "a client calls the API", then: "it may see delay, 429 or 503" }),
  },
];
