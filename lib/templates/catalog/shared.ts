// Small builders so each catalog file stays mostly data.
import type { CardKind, OpenQuestion, RuleCard } from "@/lib/types";
import type { GenericRule, TemplateEntity, TemplateField } from "../types";

/** Space separated fields: "order_no* supplier_id>suppliers total# ord_date@ inactive!" (* key, >ref, # number, @ date, ! boolean). */
export function entity(set: string, label: string, description: string, spec: string): TemplateEntity {
  const fields = spec.split(" ").map((token): TemplateField => {
    const [head, ref] = token.split(">");
    const type = head.includes("#") ? "number" : head.includes("@") ? "date" : head.includes("!") ? "boolean" : "string";
    return { name: head.replace(/[*#@!~]/g, ""), type, ...(head.includes("*") && { key: true }), ...(head.includes("~") && { pii: true }), ...(ref && { ref }) };
  });
  return { set, label, description, fields };
}

/** Compact seed rows. `null` means the field is missing, as legacy data often is. */
export function table(columns: string, ...rows: unknown[][]): Record<string, unknown>[] {
  const names = columns.split(" ");
  return rows.map((values) => Object.fromEntries(names.flatMap((n, i) => (values[i] === null || values[i] === undefined ? [] : [[n, values[i]]]))));
}

type Quote = [sourceName: string, quote: string];
type Test = [given: string, when: string, then: string];

export function card(id: string, kind: CardKind, title: string, statement: string, confidence: number, quotes: Quote[], test: Test): RuleCard {
  return {
    id,
    version: 1,
    kind,
    title,
    statement,
    sources: quotes.map(([name, quote]) => ({ sourceId: name, sourceName: name, quote })),
    confidence,
    status: "confirmed",
    test: { given: test[0], when: test[1], then: test[2] },
  };
}

/** The card bound to a rule; it mirrors the rule's tunable params so answering or editing it changes the twin. */
export function ruleCard(rule: GenericRule, title: string, statement: string, confidence: number, quotes: Quote[], test: Test): RuleCard {
  const params: RuleCard["params"] =
    rule.kind === "approval_threshold"
      ? { amount: rule.params.amount, currency: "USD" }
      : rule.kind === "amount_match"
        ? { tolerancePct: rule.params.tolerancePct }
        : undefined;
  return { ...card(rule.cardId!, "rule", title, statement, confidence, quotes, test), ...(params && { params }) };
}

/** Marks the threshold card as contested and returns the one open question about it. */
export function conflict(c: RuleCard, question: string, options: string[]): OpenQuestion {
  c.status = "conflict";
  return { id: `q.conflict.${c.id}`, question, reason: "conflict", cardIds: [c.id], options };
}
