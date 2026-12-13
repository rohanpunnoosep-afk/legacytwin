// Generic twin engine: the OData-style API of lib/twin, driven by template data (entities + four rule kinds).
import { applyQuery, errorBody, ODataError, select, type Row } from "@/lib/twin/odata";
import type { AuditEntry, EntitySet, ODataResponse, RuleKey, TwinBuild, TwinSession } from "@/lib/types";
import { emit, nowIso } from "@/lib/workspace";
import type { GenericRule, TemplateEntity } from "./types";

export type ApprovalRule = Extract<GenericRule, { kind: "approval_threshold" }>;
type Request = { method: string; path: string; query: Record<string, string>; body?: unknown; actor: string };
type Audit = (e: { set: string; key: string; before?: Row; after?: Row; outcome?: "rejected"; rule?: string; message?: string }) => void;

export const keyField = (e: TemplateEntity) => (e.fields.find((f) => f.key) ?? e.fields[0]).name;
const rowsOf = (s: TwinSession, set: string): Row[] => ((s.data as unknown as Record<string, Row[]>)[set] ??= []);
const truthy = (v: unknown) => ["true", "1", "y", "yes", "x"].includes(String(v).toLowerCase());
const reject = (status: number, code: string, message: string, rule?: string) =>
  new ODataError(status, code, message, rule as RuleKey | undefined);

// $filter in lib/twin/odata only knows \w field names; legacy names such as ACCT-NO are aliased around it.
function query(rows: Row[], q: Record<string, string>): Row[] {
  const alias = (s: string) => s.replace(/-/g, "_");
  const originals = new Map(rows.map((r) => [Object.fromEntries(Object.entries(r).map(([k, v]) => [alias(k), v])) as Row, r]));
  const $filter = q.$filter?.replace(/'(?:[^']|'')*'|([A-Za-z]\w*(?:-\w+)+)/g, (m, field) => (field ? alias(field) : m));
  const hits = applyQuery([...originals.keys()], { ...q, $filter: $filter ?? "", $select: "" });
  return select(hits.map((r) => originals.get(r)!), q.$select);
}

function parsePath(path: string, entities: TemplateEntity[]) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {}
  const m = decoded.replace(/^\/+|\/+$/g, "").match(/^([\w-]+)(?:\((?:[\w-]+=)?(?:'([^']*)'|([^)']*))\))?(?:\/(\w+))?$/);
  const entity = m && entities.find((e) => e.set === m[1]);
  if (!m || !entity) throw reject(404, "NOT_FOUND", `Unknown resource: ${decoded}`);
  return { entity, key: m[2] ?? (m[3] || undefined), action: m[4] };
}

function readBody(body: unknown, entity: TemplateEntity): Row {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw reject(400, "BAD_REQUEST", "A JSON object body is required");
  const row = { ...(body as Row) };
  for (const f of entity.fields) {
    if (f.type !== "number" || row[f.name] === undefined || row[f.name] === null) continue;
    row[f.name] = Number(row[f.name]);
    if (!Number.isFinite(row[f.name])) throw reject(400, "BAD_REQUEST", `${f.name} must be a number`);
  }
  return row;
}

/** Continues the numbering of the existing keys, keeping their prefix and zero padding. */
function nextKey(rows: Row[], field: string, set: string) {
  const parts = rows.map((r) => String(r[field]).match(/^(.*?)(\d+)$/)).filter((m) => m !== null);
  if (!parts.length) return `${set}-${rows.length + 1}`;
  const [, prefix, digits] = parts[parts.length - 1];
  const max = Math.max(...parts.filter((m) => m[1] === prefix).map((m) => Number(m[2])));
  return prefix + String(max + 1).padStart(digits.length, "0");
}

function create(s: TwinSession, rules: GenericRule[], entities: TemplateEntity[], entity: TemplateEntity, body: unknown, audit: Audit): Row {
  const { set } = entity;
  const field = keyField(entity);
  const row = readBody(body, entity);
  row[field] = String(row[field] || nextKey(rowsOf(s, set), field, set));
  if (rowsOf(s, set).some((r) => String(r[field]) === row[field])) throw reject(400, "DUPLICATE_KEY", `${set} ${row[field]} already exists`);

  let fired: string | undefined;
  let message: string | undefined;
  const afterwards: (() => void)[] = []; // side effects on other records, applied only when every rule passed

  for (const rule of rules) {
    if (rule.params.set !== set) continue;
    if (rule.kind === "approval_threshold") {
      const p = rule.params;
      if (Number(row[p.amountField]) > Number(p.amount)) {
        row[p.statusField] = p.pending;
        fired = rule.id;
        message = "over approval threshold, awaiting approval";
      }
      continue;
    }
    const { refSet, refField } = rule.params;
    const refEntity = entities.find((e) => e.set === refSet);
    const ref = refEntity && rowsOf(s, refSet).find((r) => String(r[keyField(refEntity)]) === String(row[refField]));
    const missing = () => reject(400, "REFERENCE_NOT_FOUND", `${refSet} '${row[refField] ?? ""}' not found`, rule.id);

    if (rule.kind === "reference_active") {
      if (!ref) throw missing();
      if (truthy(ref[rule.params.inactiveField])) throw reject(400, "REFERENCE_INACTIVE", `${refSet} '${row[refField]}' is blocked or inactive`, rule.id);
    } else if (rule.kind === "requires_status") {
      const { statusField, allowed, setTo } = rule.params;
      if (!ref) throw missing();
      if (!allowed.includes(String(ref[statusField])))
        throw reject(400, "STATUS_NOT_ALLOWED", `${refSet} '${row[refField]}' is ${ref[statusField]}; it must be ${allowed.join(" or ")}`, rule.id);
      if (setTo)
        afterwards.push(() => {
          const before = { ...ref };
          ref[statusField] = setTo;
          audit({ set: refSet, key: String(row[refField]), before, after: { ...ref }, rule: rule.id, message: `set to ${setTo} by ${set} ${row[field]}` });
        });
    } else {
      const p = rule.params;
      const expected = Number(ref?.[p.refAmountField]);
      // A missing reference or amount gives NaN, which must block.
      const matched = (Math.abs(Number(row[p.amountField]) - expected) / Math.abs(expected)) * 100 <= Number(p.tolerancePct) + 1e-9;
      row[p.statusField] = matched ? p.ok : p.blocked;
      if (!matched) {
        fired = rule.id;
        message = `amount does not match ${refSet}, blocked`;
      }
    }
  }

  rowsOf(s, set).push(row);
  audit({ set, key: String(row[field]), after: { ...row }, rule: fired, message });
  for (const apply of afterwards) apply();
  return row;
}

function update(rules: GenericRule[], entity: TemplateEntity, row: Row, body: unknown, audit: Audit): Row {
  const field = keyField(entity);
  const patch = readBody(body, entity);
  delete patch[field];
  const before = { ...row };
  const after = { ...row, ...patch };
  let fired: string | undefined;
  let message: string | undefined;

  for (const rule of rules) {
    if (rule.kind !== "approval_threshold" || rule.params.set !== entity.set) continue;
    const p = rule.params;
    const over = (r: Row) => Number(r[p.amountField]) > Number(p.amount);
    const from = before[p.statusField];
    const to = after[p.statusField];
    const skipped = from !== to && (to === p.released || to === p.approved) &&
      (from === p.pending || (over(before) && from !== p.approved && from !== p.released));
    if (!over(before) && over(after)) {
      after[p.statusField] = p.pending;
      fired = rule.id;
      message = "amount raised over approval threshold, awaiting approval";
    } else if (skipped) {
      // Deliberate legacy gap: the write is accepted, the audit log flags it for the evals.
      fired = rule.id;
      message = "bypassed approval";
    }
  }

  Object.assign(row, after);
  audit({ set: entity.set, key: String(row[field]), before, after: { ...row }, rule: fired, message });
  return row;
}

function act(rules: GenericRule[], entity: TemplateEntity, row: Row, action: string, actor: string, audit: Audit): Row {
  const rule = rules.find((r): r is ApprovalRule => r.kind === "approval_threshold" && r.params.set === entity.set);
  if (!rule || (action !== "Approve" && action !== "Release")) throw reject(404, "NOT_FOUND", `Unknown action ${action} on ${entity.set}`);
  const p = rule.params;
  const status = row[p.statusField];
  if (Number(row[p.amountField]) > Number(p.amount) || status === p.pending) {
    const deny = (message: string) => reject(403, "APPROVAL_REQUIRED", message, rule.id);
    if (action === "Approve" && !actor.startsWith("approver:")) throw deny("Only an approver can approve this record");
    if (action === "Release" && status !== p.approved && status !== p.released)
      throw deny("Record is over the approval threshold and has not been approved");
  }
  const before = { ...row };
  row[p.statusField] = action === "Approve" ? p.approved : p.released;
  audit({ set: entity.set, key: String(row[keyField(entity)]), before, after: { ...row } });
  return row;
}

export async function handleGeneric(session: TwinSession, req: Request, build: TwinBuild): Promise<ODataResponse> {
  const { entities, rules } = build.template!;
  const method = req.method.toUpperCase();
  let target: ReturnType<typeof parsePath> | undefined;
  const audit: Audit = ({ set, key, rule, outcome = "ok" as const, ...rest }) => {
    const entry: AuditEntry = {
      at: nowIso(), actor: req.actor, method, path: req.path, entitySet: set as EntitySet, key, outcome, ruleKey: rule as RuleKey | undefined, ...rest,
    };
    session.audit.push(entry);
    emit("twin", req.actor, `${method} ${req.path} -> ${outcome}${entry.message ? ` (${entry.message})` : ""}`, {
      sessionId: session.id, entitySet: set, outcome, ruleKey: rule, bypass: /bypassed approval/.test(entry.message ?? ""),
    });
  };
  const reply = (status: number, d: unknown) => ({ status, body: { d: structuredClone(d) } });

  try {
    target = parsePath(req.path, entities);
    session.calls++;
    const { latencyMs, errorRate } = session.faults;
    if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
    if (Math.random() < errorRate) throw reject(503, "UNAVAILABLE", "Service temporarily unavailable");

    const { entity, key, action } = target;
    const rows = rowsOf(session, entity.set);
    const row = key === undefined ? undefined : rows.find((r) => String(r[keyField(entity)]) === key);
    if (key !== undefined && !row) throw reject(404, "NOT_FOUND", `${entity.set} '${key}' not found`);

    if (method === "GET" && !action) {
      emit("twin", req.actor, `GET ${req.path}`, { sessionId: session.id, entitySet: entity.set, outcome: "read" });
      return reply(200, row ? select([row], req.query.$select)[0] : { results: query(rows, req.query) });
    }
    if (method === "POST" && !row && !action) return reply(201, create(session, rules, entities, entity, req.body, audit));
    if (method === "POST" && row && action) return reply(200, act(rules, entity, row, action, req.actor, audit));
    if ((method === "PATCH" || method === "MERGE") && row && !action) return reply(200, update(rules, entity, row, req.body, audit));
    if (method === "DELETE" && row && !action) {
      rows.splice(rows.indexOf(row), 1);
      audit({ set: entity.set, key: key!, before: { ...row } });
      return { status: 204, body: null };
    }
    throw reject(405, "METHOD_NOT_ALLOWED", `${method} is not allowed on ${req.path}`);
  } catch (e) {
    if (!(e instanceof ODataError)) throw e;
    if (method !== "GET" && target)
      audit({ set: target.entity.set, key: target.key ?? "", outcome: "rejected", rule: e.ruleKey, message: e.message });
    return { status: e.status, body: errorBody(e.code, e.message) };
  }
}
