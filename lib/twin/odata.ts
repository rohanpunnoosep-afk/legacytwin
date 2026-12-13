// OData v2 plumbing: errors, resource paths and query options. No business rules here.
import type { EntitySet, RuleKey } from "@/lib/types";

export type Row = Record<string, unknown>;

export class ODataError extends Error {
  constructor(public status: number, public code: string, message: string, public ruleKey?: RuleKey) {
    super(message);
  }
}

export const errorBody = (code: string, message: string) => ({ error: { code, message: { value: message } } });

/** Key field per entity set. */
export const KEYS: Record<EntitySet, string> = {
  A_Supplier: "Supplier",
  A_PurchaseOrder: "PurchaseOrder",
  A_PurchaseOrderItem: "PurchaseOrder",
  A_GoodsReceipt: "MaterialDocument",
  A_SupplierInvoice: "SupplierInvoice",
  A_Payment: "Payment",
};

/** "A_PurchaseOrder('4500000001')/Release" -> { set, key, action } */
export function parsePath(path: string) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {}
  const m = decoded.replace(/^\/+|\/+$/g, "").match(/^(\w+)(?:\((?:\w+=)?(?:'([^']*)'|([^)']*))\))?(?:\/(\w+))?$/);
  if (!m || !Object.hasOwn(KEYS, m[1])) throw new ODataError(404, "NOT_FOUND", `Unknown resource: ${decoded}`);
  return { set: m[1] as EntitySet, key: m[2] ?? (m[3] || undefined), action: m[4] };
}

// One "Field op literal" clause followed by "and" or the end of the string.
const CLAUSE = /\s*(\w+)\s+(eq|gt|lt)\s+('(?:[^']|'')*'|-?\d+(?:\.\d+)?|true|false)\s*(?:and\s+|$)/y;

function parseFilter(filter: string): ((r: Row) => boolean)[] {
  const tests: ((r: Row) => boolean)[] = [];
  CLAUSE.lastIndex = 0;
  do {
    const m = CLAUSE.exec(filter);
    if (!m) throw new ODataError(400, "BAD_FILTER", `Unsupported $filter: ${filter}`);
    const [, field, op, raw] = m;
    const lit = raw.startsWith("'") ? raw.slice(1, -1).replace(/''/g, "'") : raw;
    tests.push((r) => {
      const v = r[field];
      if (v === undefined || v === null) return false;
      if (op === "eq") return raw.startsWith("'") || typeof v !== "number" ? String(v) === lit : v === Number(lit);
      return op === "gt" ? Number(v) > Number(lit) : Number(v) < Number(lit);
    });
  } while (CLAUSE.lastIndex < filter.length);
  return tests;
}

/** Applies $filter, $skip, $top and $select to a collection. */
export function applyQuery(rows: Row[], query: Record<string, string>): Row[] {
  let out = rows;
  if (query.$filter) {
    const tests = parseFilter(query.$filter);
    out = out.filter((r) => tests.every((t) => t(r)));
  }
  const skip = Number(query.$skip) || 0;
  out = out.slice(skip, query.$top === undefined ? undefined : skip + (Number(query.$top) || 0));
  return select(out, query.$select);
}

export function select(rows: Row[], fields?: string): Row[] {
  if (!fields) return rows;
  const names = fields.split(",").map((f) => f.trim());
  return rows.map((r) => Object.fromEntries(names.filter((n) => n in r).map((n) => [n, r[n]])));
}
