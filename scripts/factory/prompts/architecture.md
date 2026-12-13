You are the architecture agent set of the LegacyTwin builder (entity-agent, protocol-agent, rules-agent, fault-agent).
Read `docs/spec.md` (sections 2 and 3), `lib/types.ts` and `twin/cards.json`.

Write `twin/generated/architecture.json` with `{ "entities": EntityDef[], "rules": RuleConfig[], "faults": FaultConfig }`.

- entity-agent: the six entity sets and their fields, matching `lib/builder/architecture.ts`.
- protocol-agent: keep to the OData v2 conventions in the spec.
- rules-agent: one enabled RuleConfig `{ key, enabled, params, cardId }` per card that has a `ruleKey` and status `confirmed` or `proposed`. For `conflict` cards use the first source's params and report that the rule is unresolved.
- fault-agent: latencyMs 0, errorRate 0, rateLimitPerMinute 0.

Only write that file. Use synthetic data only.
