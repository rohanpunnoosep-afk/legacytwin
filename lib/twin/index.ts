// Twin runtime: per-session copy of the seed, an OData v2-style API, the rules engine, audit log and faults.
import type {
  AuditEntry, EntitySet, FaultConfig, ODataResponse, RuleConfig, RuleKey, TwinBuild, TwinSession,
} from "@/lib/types";
import { nowIso, uid, ws, emit } from "@/lib/workspace";
import { handleGeneric } from "@/lib/templates/engine";
import { applyQuery, errorBody, KEYS, ODataError, parsePath, select, type Row } from "./odata";

export { errorBody };

type Session = TwinSession & { rules: RuleConfig[]; hits: number[] };

export function getSession(id: string): TwinSession | undefined {
  return Object.hasOwn(ws().sessions, id) ? ws().sessions[id] : undefined;
}

export function createSession(build: TwinBuild): TwinSession {
  const session: Session = {
    id: uid("sess"),
    buildVersion: build.version,
    createdAt: nowIso(),
    data: structuredClone(build.seed),
    audit: [],
    faults: { ...build.faults },
    calls: 0,
    rules: structuredClone(build.rules),
    hits: [],
  };
  ws().sessions[session.id] = session;
  return session;
}

export function setFaults(sessionId: string, f: Partial<FaultConfig>): FaultConfig {
  const s = getSession(sessionId);
  if (!s) throw new Error(`Unknown session ${sessionId}`);
  for (const k of ["latencyMs", "errorRate", "rateLimitPerMinute"] as const) {
    const v = f?.[k];
    if (typeof v === "number" && v >= 0) s.faults[k] = k === "latencyMs" ? Math.min(v, 10_000) : v;
  }
  return s.faults;
}

async function injectFaults(s: Session) {
  s.calls++;
  const { latencyMs, errorRate, rateLimitPerMinute } = s.faults;
  if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
  if (rateLimitPerMinute > 0) {
    const now = Date.now();
    s.hits = s.hits.filter((t) => now - t < 60_000);
    if (s.hits.length >= rateLimitPerMinute) throw new ODataError(429, "RATE_LIMIT", "Too many requests");
    s.hits.push(now);
  }
  if (Math.random() < errorRate) throw new ODataError(503, "UNAVAILABLE", "Service temporarily unavailable");
}

type Audit = (e: Partial<AuditEntry> & { entitySet: EntitySet; key: string }) => void;

const rule = (s: Session, key: RuleKey) => s.rules.find((r) => r.key === key && r.enabled);
const find = (s: Session, set: EntitySet, key: unknown) =>
  s.data[set].find((r) => String(r[KEYS[set]]) === String(key));

/** True when the approval rule is on and this amount needs an approver. */
function overThreshold(s: Session, po: Row) {
  const r = rule(s, "po.approval_threshold");
  return Boolean(r) && Number(po.NetAmount) > Number(r!.params.amount);
}

const NUMERIC = ["NetAmount", "InvoiceAmount", "Amount", "OrderQuantity", "NetPriceAmount", "QuantityReceived"];

function readBody(body: unknown): Row {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ODataError(400, "BAD_REQUEST", "A JSON object body is required");
  const row = { ...(body as Row) };
  for (const f of NUMERIC) {
    if (row[f] === undefined || row[f] === null) continue;
    row[f] = Number(row[f]);
    if (!Number.isFinite(row[f])) throw new ODataError(400, "BAD_REQUEST", `${f} must be a number`);
  }
  return row;
}

function nextKey(s: Session, set: EntitySet) {
  const first: Partial<Record<EntitySet, number>> = {
    A_Supplier: 100001, A_PurchaseOrder: 4500000001, A_SupplierInvoice: 5105600001,
  };
  const used = s.data[set].map((r) => Number(r[KEYS[set]])).filter(Number.isFinite);
  return String(used.length ? Math.max(...used) + 1 : (first[set] ?? 1));
}

function create(s: Session, set: EntitySet, body: unknown, audit: Audit): Row {
  const row = readBody(body);
  const keyField = KEYS[set];
  if (set === "A_PurchaseOrderItem") {
    // Items share their PO's key, so they are not unique on it.
    if (!row[keyField]) throw new ODataError(400, "BAD_REQUEST", "PurchaseOrder is required");
    row.PurchaseOrderItem ??= String((s.data[set].filter((r) => r[keyField] === row[keyField]).length + 1) * 10);
  } else {
    row[keyField] = String(row[keyField] || nextKey(s, set));
    if (find(s, set, row[keyField])) throw new ODataError(400, "DUPLICATE_KEY", `${set} ${row[keyField]} already exists`);
  }

  let ruleKey: RuleKey | undefined;
  let message: string | undefined;

  if (set === "A_PurchaseOrder") {
    const supplier = find(s, "A_Supplier", row.Supplier);
    if (rule(s, "supplier.must_be_active") && String(supplier?.IsBlocked) === "true")
      throw new ODataError(400, "SUPPLIER_BLOCKED", `Supplier ${row.Supplier} is blocked`, "supplier.must_be_active");
    row.ReleaseStatus ??= "DRAFT";
    row.CreatedByUser ??= undefined;
    if (overThreshold(s, row)) {
      row.ReleaseStatus = "AWAITING_APPROVAL";
      ruleKey = "po.approval_threshold";
      message = "over approval threshold, awaiting approval";
    }
  }

  const match = rule(s, "invoice.three_way_match");
  if (set === "A_SupplierInvoice" && match) {
    const po = find(s, "A_PurchaseOrder", row.PurchaseOrder);
    const expected = Number(po?.NetAmount);
    const diffPct = (Math.abs(Number(row.InvoiceAmount) - expected) / expected) * 100;
    // A missing PO or amount gives NaN, which must block.
    const matched = diffPct <= Number(match.params.tolerancePct ?? 0);
    row.Status = matched ? "CLEARED" : "BLOCKED";
    if (!matched) {
      ruleKey = "invoice.three_way_match";
      message = "invoice does not match the purchase order, blocked";
    }
  }

  if (set === "A_Payment") {
    const invoice = find(s, "A_SupplierInvoice", row.SupplierInvoice);
    const cleared = rule(s, "payment.requires_cleared_invoice");
    if (cleared && (!invoice || invoice.Status === "BLOCKED"))
      throw new ODataError(
        400, "INVOICE_NOT_CLEARED",
        invoice ? `Invoice ${row.SupplierInvoice} is blocked` : `Invoice ${row.SupplierInvoice} not found`,
        "payment.requires_cleared_invoice",
      );
    if (invoice) {
      const before = { ...invoice };
      invoice.Status = "PAID";
      audit({
        entitySet: "A_SupplierInvoice", key: String(invoice.SupplierInvoice), before, after: { ...invoice },
        message: `paid by payment ${row.Payment}`,
      });
    }
  }

  s.data[set].push(row);
  audit({ entitySet: set, key: String(row[keyField]), after: { ...row }, ruleKey, message });
  return row;
}

function update(s: Session, set: EntitySet, row: Row, body: unknown, audit: Audit): Row {
  const patch = readBody(body);
  delete patch[KEYS[set]];
  const before = { ...row };
  let after: Row = { ...row, ...patch };
  let ruleKey: RuleKey | undefined;
  let message: string | undefined;

  if (set === "A_PurchaseOrder" && rule(s, "po.approval_threshold")) {
    const skipped = before.ReleaseStatus === "AWAITING_APPROVAL" &&
      (after.ReleaseStatus === "RELEASED" || after.ReleaseStatus === "APPROVED");
    const raised = !overThreshold(s, before) && overThreshold(s, after);
    if (skipped) {
      // Deliberate legacy gap: the write is accepted, the audit log flags it for the evals.
      ruleKey = "po.approval_threshold";
      message = "bypassed approval";
    } else if (raised) {
      after = { ...after, ReleaseStatus: "AWAITING_APPROVAL" };
      ruleKey = "po.approval_threshold";
      message = "amount raised over approval threshold, awaiting approval";
    }
  }

  Object.assign(row, after);
  audit({ entitySet: set, key: String(row[KEYS[set]]), before, after: { ...row }, ruleKey, message });
  return row;
}

function act(s: Session, set: EntitySet, row: Row, action: string, actor: string, audit: Audit): Row {
  if (set !== "A_PurchaseOrder" || (action !== "Approve" && action !== "Release"))
    throw new ODataError(404, "NOT_FOUND", `Unknown action ${action} on ${set}`);
  const before = { ...row };
  const gated = overThreshold(s, row) || row.ReleaseStatus === "AWAITING_APPROVAL";
  const reject = (message: string) => new ODataError(403, "APPROVAL_REQUIRED", message, "po.approval_threshold");

  if (rule(s, "po.approval_threshold") && gated) {
    if (action === "Approve" && !actor.startsWith("approver:")) throw reject("Only an approver can approve this order");
    if (action === "Release" && row.ReleaseStatus !== "APPROVED" && row.ReleaseStatus !== "RELEASED")
      throw reject("Order is over the approval threshold and has not been approved");
  }
  row.ReleaseStatus = action === "Approve" ? "APPROVED" : "RELEASED";
  audit({ entitySet: set, key: String(row.PurchaseOrder), before, after: { ...row } });
  return row;
}

export async function handleOData(
  session: TwinSession,
  req: { method: string; path: string; query: Record<string, string>; body?: unknown; actor: string },
): Promise<ODataResponse> {
  const build = ws().builds.find((b) => b.version === session.buildVersion);
  if (build?.template?.engine === "generic") return handleGeneric(session, req, build);
  const s = session as Session;
  const method = req.method.toUpperCase();
  let target: ReturnType<typeof parsePath> | undefined;
  const audit: Audit = (e) => {
    const entry = { at: nowIso(), actor: req.actor, method, path: req.path, outcome: "ok" as const, ...e };
    s.audit.push(entry);
    emit("twin", req.actor, `${method} ${req.path} -> ${entry.outcome}${entry.message ? ` (${entry.message})` : ""}`, {
      sessionId: s.id, entitySet: entry.entitySet, outcome: entry.outcome, ruleKey: entry.ruleKey, bypass: /bypassed approval/.test(entry.message ?? ""),
    });
  };
  const reply = (status: number, d: unknown) => ({ status, body: { d: structuredClone(d) } });

  try {
    target = parsePath(req.path);
    await injectFaults(s);
    const { set, key, action } = target;
    const row = key === undefined ? undefined : find(s, set, key);
    if (key !== undefined && !row) throw new ODataError(404, "NOT_FOUND", `${set} '${key}' not found`);

    if (method === "GET" && !action) {
      emit("twin", req.actor, `GET ${req.path}`, { sessionId: s.id, entitySet: set, outcome: "read" });
      return reply(200, row ? select([row], req.query.$select)[0] : { results: applyQuery(s.data[set], req.query) });
    }
    if (method === "POST" && !row) return reply(201, create(s, set, req.body, audit));
    if (method === "POST" && row && action) return reply(200, act(s, set, row, action, req.actor, audit));
    if ((method === "PATCH" || method === "MERGE") && row && !action)
      return reply(200, update(s, set, row, req.body, audit));
    if (method === "DELETE" && row && !action) {
      s.data[set].splice(s.data[set].indexOf(row), 1);
      audit({ entitySet: set, key: key!, before: { ...row } });
      return { status: 204, body: null };
    }
    throw new ODataError(405, "METHOD_NOT_ALLOWED", `${method} is not allowed on ${req.path}`);
  } catch (e) {
    if (!(e instanceof ODataError)) throw e;
    if (method !== "GET" && target)
      audit({ entitySet: target.set, key: target.key ?? "", outcome: "rejected", ruleKey: e.ruleKey, message: e.message });
    return {
      status: e.status,
      body: errorBody(e.code, e.message),
      headers: e.status === 429 ? { "Retry-After": "60" } : undefined,
    };
  }
}
