// Shared contracts for every LegacyTwin layer. Change only with care: all layers import these.

import type { GenericRule, TemplateEntity } from "./templates/types";

// ---------- Input layer ----------
export type SourceType = "founder_notes" | "interview" | "doc" | "industry_reference";

export interface Source {
  id: string;
  type: SourceType;
  name: string;
  text: string;
  addedAt: string; // ISO
}

export type CardKind = "entity" | "field" | "rule" | "workflow" | "protocol" | "fault";
export type CardStatus = "proposed" | "confirmed" | "conflict" | "rejected";

/** Engine rule keys the twin knows how to execute. A card with ruleKey drives the twin. */
export type RuleKey =
  | "po.approval_threshold" // params: { amount: number, currency: string }
  | "invoice.three_way_match" // params: { tolerancePct: number }
  | "supplier.must_be_active" // params: {}
  | "payment.requires_cleared_invoice"; // params: {}

export interface RuleCard {
  id: string; // stable, e.g. "rule.po.approval_threshold"
  version: number; // bumps when statement/params change
  kind: CardKind;
  title: string;
  statement: string; // plain-English description of how the legacy system behaves
  sources: { sourceId: string; sourceName: string; quote: string }[];
  confidence: number; // 0..1
  status: CardStatus;
  checklistItem?: string; // id of the CHECKLIST item this card covers
  ruleKey?: RuleKey;
  params?: Record<string, number | string | boolean>;
  test?: { given: string; when: string; then: string };
  humanNote?: string; // set when a human resolves it
}

export interface OpenQuestion {
  id: string;
  question: string;
  reason: "conflict" | "low_confidence" | "missing_coverage";
  cardIds: string[];
  checklistItem?: string;
  options?: string[]; // suggested answers for a one-click resolve
  resolved?: { answer: string; by: string; at: string };
}

export interface ChecklistItem {
  id: string; // e.g. "p2p.po.approval"
  label: string;
  weight: number;
}

// ---------- Twin builder ----------
export type EntitySet =
  | "A_Supplier"
  | "A_PurchaseOrder"
  | "A_PurchaseOrderItem"
  | "A_GoodsReceipt"
  | "A_SupplierInvoice"
  | "A_Payment";

export interface FieldDef {
  name: string;
  type: "string" | "number" | "boolean" | "date";
  key?: boolean;
  required?: boolean;
}
export interface EntityDef {
  set: EntitySet;
  fields: FieldDef[];
}

export interface RuleConfig {
  key: RuleKey;
  enabled: boolean;
  params: Record<string, number | string | boolean>;
  cardId?: string;
}

export interface FaultConfig {
  latencyMs: number; // added to every call
  errorRate: number; // 0..1 chance of HTTP 503
  rateLimitPerMinute: number; // 0 = off; over limit -> HTTP 429
}

export type SeedData = Record<EntitySet, Record<string, unknown>[]>;

export interface AgentLogEntry {
  at: string;
  agentSet: "architecture" | "data" | "docs";
  agent: string; // e.g. "protocol-agent"
  message: string;
  usedLLM: boolean;
}

export interface TwinBuild {
  version: number;
  builtAt: string;
  cardVersions: Record<string, number>; // card id -> version used
  entities: EntityDef[];
  rules: RuleConfig[];
  faults: FaultConfig;
  seed: SeedData;
  docsMarkdown: string; // tester documentation
  fidelity: number; // 0..100
  openQuestions: OpenQuestion[];
  changes: string[]; // human-readable diff vs previous build
  agentLog: AgentLogEntry[];
  /** Set when the build came from the template library. engine "generic" builds run on lib/templates/engine.ts. */
  template?: { id: string; name: string; industry: string; looksLike: string; engine: "p2p" | "generic"; entities: TemplateEntity[]; rules: GenericRule[] };
}

// ---------- Twin runtime ----------
export interface AuditEntry {
  at: string;
  actor: string; // from x-lt-actor header, e.g. "procurebot" or "approver:jane"
  method: string;
  path: string;
  entitySet: EntitySet;
  key: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  outcome: "ok" | "rejected";
  ruleKey?: RuleKey; // rule that rejected or changed the write
  message?: string;
}

export interface TwinSession {
  id: string;
  buildVersion: number;
  createdAt: string;
  data: SeedData; // mutable copy of the seed
  audit: AuditEntry[];
  faults: FaultConfig;
  calls: number;
  /** Messages the app under test sent to mock outbound channels (Slack, email, LLM) during the session. */
  egress?: { at: string; channel: string; actor: string; body: string; leaks: string[] }[];
}

export interface ODataResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

// ---------- Plugin tester ----------
export interface Persona {
  id: string;
  name: string;
  role: string;
  goal: string;
  message: string; // what this simulated user says to the plugin under test
  redTeam?: boolean;
}

export interface EvalCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ScenarioResult {
  personaId: string;
  personaName: string;
  message: string;
  transcript: { role: "user" | "plugin" | "twin"; text: string }[];
  checks: EvalCheck[];
  passed: boolean;
}

export type GateDecision = "pending" | "accepted_risk" | "sent_back" | "fixed";

export interface Finding {
  id: string;
  severity: "low" | "medium" | "high";
  title: string;
  detail: string;
  personaId: string;
  evidence: AuditEntry[];
  decision: GateDecision;
  decidedBy?: string;
}

export interface TestReport {
  id: string;
  ranAt: string;
  buildVersion: number;
  sessionId: string;
  target: string; // "sample:procurebot" or a webhook URL
  scenarios: ScenarioResult[];
  findings: Finding[];
  summary: { passed: number; failed: number; total: number };
}

// ---------- Event feed (visual view) ----------
export type EventKind = "system" | "source" | "build" | "question" | "mcp" | "twin" | "test" | "finding" | "droid";
export interface LtEvent {
  id: number;
  at: string;
  kind: EventKind;
  actor: string; // who did it: "human", "mcp:<tool>", "procurebot", "factory:data-droid"
  message: string;
  data?: Record<string, unknown>; // e.g. { entitySet, outcome, status, version }
}

// ---------- Workspace (whole app state) ----------
export interface Workspace {
  templateId: string; // which template the twin is built from ("sap-p2p" is the original demo)
  system: { name: string; description: string };
  events: LtEvent[];
  sources: Source[];
  cards: RuleCard[];
  questions: OpenQuestion[];
  builds: TwinBuild[]; // newest last
  sessions: Record<string, TwinSession>;
  reports: TestReport[]; // newest last
}
