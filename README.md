# LegacyTwin
Test your code and agents against a digital twin of your legacy system, never the real one.

LegacyTwin turns what people know about a confidential system (founder notes, interview transcripts, docs, industry reference architecture) into versioned rule cards, builds a working twin from them (SAP-style procure-to-pay OData API, business rules, fault injector, messy synthetic data, tester docs), then runs simulated users against your plugin and reports what happened. A human resolves conflicts in the inputs and decides on risky findings. See `docs/spec.md`.

Live: https://legacytwin.vercel.app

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

## Plug in your own agent
The tester sends each simulated user to your agent as `POST { message, persona, twinBaseUrl, actor }` and expects `{ reply }`. Your agent works against `twinBaseUrl` with `x-lt-actor: <actor>`; the evals then read the twin's state and audit log.
- **Example agent (fixed)**: pick "Example agent" in the Tester column. It is the sample bot with the injection fix, reached over the webhook, and passes 5/5.
- **Your agent**: start from `examples/my-agent/server.mjs` (zero deps, LLM tool-calling agent on AI Gateway by default), run `node examples/my-agent/server.mjs`, and test `http://localhost:4100/`. Set `LT_ALLOW_PRIVATE_WEBHOOKS=1` for localhost targets; public deployments block private addresses.

## Factory
`scripts/factory/build-twin.sh` runs the builder's three agent sets (architecture, data, docs) as Factory Droids, then the app validates their output (rule params vs confirmed cards, keys, references, fixtures, docs coverage) before it becomes a twin version. See `scripts/factory/README.md`.
