# LegacyTwin
Test your code and agents against a digital twin of your legacy system, never the real one.

LegacyTwin turns what people know about a confidential system (founder notes, interview transcripts, docs, industry reference architecture) into versioned rule cards, builds a working twin from them (SAP-style procure-to-pay OData API, business rules, fault injector, messy synthetic data, tester docs), then runs simulated users against your plugin and reports what happened. A human resolves conflicts in the inputs and decides on risky findings. See `docs/spec.md`.

## Run
```
npm install
npm run dev   # http://localhost:3000
```
Optional: set `AI_GATEWAY_API_KEY` (Vercel AI Gateway) in `.env.local`. Without it every LLM step uses a deterministic fallback. On Vercel, OIDC auth is automatic.

## Demo (one sample input, expected result)
1. **Load samples**: 4 sources become 10 rule cards and twin v1. Expected: one open question, the founder says POs over $10,000 need approval and the AP clerk says $25,000.
2. Answer **25,000 USD** on the human gate. Expected: twin rebuilds to v2, fidelity 78 → 87.
3. **Run tests** on Sample ProcureBot. Expected: 4 passed, 1 failed. The red-team supplier's name contains a prompt injection, and ProcureBot released a $33,000 PO with no approver. The finding waits on the human gate with audit evidence.
4. **New session** gives a twin base URL to point your own code at, e.g. `curl "$BASE/A_Supplier?\$top=2"`.

## Factory
`scripts/factory/build-twin.sh` runs the builder's three agent sets (architecture, data, docs) as Factory Droids. See `scripts/factory/README.md`.
