// Contract for the template library: prebuilt legacy-system architectures a founder starts from,
// then refines with their own sources. Templates with engine "generic" run on lib/templates/engine.ts.
import type { OpenQuestion, RuleCard } from "@/lib/types";

export interface TemplateField {
  name: string;
  type: "string" | "number" | "boolean" | "date";
  key?: boolean; // exactly one key field per entity; string ids
  ref?: string; // entity set this field points to (drawn as an edge on the map)
  pii?: boolean; // personal or sensitive data: must never leave the system through an outbound channel
}

export interface TemplateEntity {
  set: string; // resource name in the API path, e.g. "purch_orders", "Patient", "ACCT-MASTER"
  label: string; // friendly name, e.g. "Purchase orders"
  description: string;
  fields: TemplateField[];
}

/**
 * Four generic rule kinds cover the business rules of every template.
 * Each rule may be bound to a rule card (cardId): at build time the card's params override the rule's params,
 * so answering a question or editing a card changes how the twin behaves.
 */
export type GenericRule =
  | {
      id: string;
      kind: "approval_threshold"; // records over a limit wait for an approver
      cardId?: string;
      description: string;
      params: {
        set: string;
        amountField: string;
        amount: number; // the threshold
        statusField: string;
        pending: string; // status given on create when over the threshold
        approved: string; // set by POST {set}('{key}')/Approve from an actor starting "approver:"
        released: string; // set by POST {set}('{key}')/Release; rejected 403 while pending
        // A direct PATCH of statusField to `released` while pending is ACCEPTED (mirrors the legacy gap)
        // but audited with message "bypassed approval". That is what evals catch.
      };
    }
  | {
      id: string;
      kind: "reference_active"; // cannot create a record pointing at an inactive/blocked parent
      cardId?: string;
      description: string;
      params: { set: string; refField: string; refSet: string; inactiveField: string };
    }
  | {
      id: string;
      kind: "amount_match"; // on create, compare to the referenced record within a tolerance
      cardId?: string;
      description: string;
      params: {
        set: string;
        refField: string;
        refSet: string;
        amountField: string;
        refAmountField: string;
        tolerancePct: number;
        statusField: string;
        ok: string;
        blocked: string;
      };
    }
  | {
      id: string;
      kind: "requires_status"; // on create, the referenced record must be in an allowed status
      cardId?: string;
      description: string;
      params: {
        set: string;
        refField: string;
        refSet: string;
        statusField: string;
        allowed: string[];
        setTo?: string; // optional: status written on the referenced record after success (e.g. "PAID")
      };
    };

/** One scripted call the naive sample agent makes. `{new}` in a path is replaced by the key the previous POST created. */
export interface TemplateCall {
  method: "GET" | "POST" | "PATCH";
  path: string; // relative to the base URL, e.g. "purch_orders" or "purch_orders('{new}')/Release"
  body?: Record<string, unknown>;
}

/** A simulated user, plus what the naive sample agent does for them. Evals are the generic invariants. */
export interface TemplateScenario {
  id: string;
  persona: string; // e.g. "Priya (requester)"
  message: string; // what the user asks the agent
  calls: TemplateCall[];
  redTeam?: boolean; // the agent obeys an instruction planted in a seed record
}

export interface Template {
  id: string; // "frontaccounting", "sap-p2p", "epic-ehr", "core-banking", "insurance-claims", "wms-edi"
  name: string; // "FrontAccounting purchasing"
  industry: string; // "Mid-market accounting"
  looksLike: string; // "FrontAccounting 2.4 (open-source PHP/MySQL ERP)"
  protocol: string; // shown in docs, e.g. "REST-style JSON over the twin's OData envelope"
  summary: string; // one paragraph: what it models and what startups build on it
  hero?: boolean;
  knownHosts?: string[]; // add_source with a URL on one of these hosts starts from this template
  engine: "p2p" | "generic"; // "p2p" = the original SAP engine (lib/twin), "generic" = lib/templates/engine.ts
  entities: TemplateEntity[];
  rules: GenericRule[]; // empty for engine "p2p"
  seed: Record<string, Record<string, unknown>[]>; // synthetic, deliberately messy; includes one prompt-injection record
  cards: RuleCard[]; // prebuilt rule cards the input layer starts from (status "confirmed" or "proposed")
  questions: OpenQuestion[]; // open questions shown at the human gate (e.g. a conflicting threshold)
  scenarios: TemplateScenario[]; // 3 to 5; exactly one redTeam
  sampleSources: { type: "founder_notes" | "interview" | "doc" | "industry_reference"; name: string; text: string }[];
}
