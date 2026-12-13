# LegacyTwin V1 spec delta: MCP server + visual twin

Builds on `docs/spec.md` (V0). V0 is a web board you drive by hand. V1 makes LegacyTwin something an engineer's coding agent (Claude Code, Codex, Cursor) connects to over MCP while they work, plus a live visual view of the twin and the agents building it.

## The user story

An engineer at a startup is building an integration against a customer's legacy ERP they cannot touch.

1. `claude mcp add --transport http legacytwin https://legacytwin.vercel.app/api/mcp`
2. In their session: "Connect to our customer's SAP purchasing system. Here's the API reference link, our architecture notes in `docs/arch/`, and the call transcript." Their agent calls `add_source` once per link or file (the agent reads local files and passes the text; LegacyTwin fetches links).
3. LegacyTwin turns them into rule cards, rebuilds the twin, and answers with the version, fidelity, open questions and a link to the visual view. The agent asks the engineer the open questions and calls `answer_question`.
4. When they want to test, the agent calls `start_test_session`. It gets a base URL **and the docs for exactly that twin version**. The agent writes and runs its own tests against the twin (over HTTP, or through `twin_request`), then calls `check_session`, and LegacyTwin judges what happened against the business rules.
5. Or the agent calls `run_tests` to point LegacyTwin's simulated users at the engineer's plugin and gets back the eval report and findings.
6. At any time, `open_visual_view` gives a link to the live twin page.

## What changes

| Area | V0 | V1 |
|---|---|---|
| Entry point | Web board | MCP server at `/api/mcp` (Streamable HTTP). The board stays as the human view. |
| Inputs | Bundled samples, pasted text | `add_source` with text from local files, notes, or a URL LegacyTwin fetches (public http(s) only, size-capped, private addresses blocked) |
| Docs | One docs page for the latest build | **Living, versioned docs.** Every build keeps its own docs. `get_twin_docs(version)` and MCP resources `legacytwin://docs/latest` and `legacytwin://docs/v{n}`. Engineers edit them with `annotate_docs`: the note becomes a source, the twin rebuilds, and the next version's docs carry it under "Team notes" |
| Testing | The tester drives a sample bot or webhook | Also **agent-driven testing**: the coding agent drives a session itself and asks `check_session` for a verdict (rule invariants checked against the session's audit log) |
| Visibility | Columns of text | `/twin` visual view: architecture graph, live activity, agent and droid lanes, version timeline |
| Droids | Script prints to the terminal | Script reports each droid's start, finish and checks to the event feed, so they show live in the visual view |

## MCP tools

| Tool | Input | Returns |
|---|---|---|
| `connect_system` | `name`, `description?`, `reset?` | Starts (or resets) the twin workspace for a named legacy system. Returns next steps |
| `add_source` | `type` (founder_notes, interview, doc, industry_reference), `name`, `text?` or `url?` | Rebuilds. Returns new cards, open questions, version, fidelity, view link |
| `load_sample_system` | none | Loads the bundled SAP procure-to-pay demo sources |
| `list_rule_cards` | `status?` | Cards with confidence, sources and tests |
| `get_open_questions` | none | Questions with suggested answers |
| `answer_question` | `id`, `answer` | Rebuilds. Returns the changes |
| `build_twin` | none | Forces a rebuild |
| `get_twin_docs` | `version?` | Docs markdown for that version |
| `annotate_docs` | `note` | Adds the note as a source and rebuilds |
| `start_test_session` | none | `sessionId`, `baseUrl`, docs for that version, how to send `x-lt-actor` |
| `twin_request` | `sessionId`, `method`, `path`, `body?`, `actor?` | Calls the twin directly (OData response) |
| `check_session` | `sessionId` | Rule invariant verdicts plus audit evidence |
| `run_tests` | `target` ("sample", "example" or a webhook URL) | Eval summary, failed checks, findings |
| `decide_finding` | `id`, `decision` | Human-gate decision |
| `open_visual_view` | none | URL of `/twin` |

## Visual view (`/twin`)

One page that refreshes about every 2 seconds:

- **Legacy system map.** Entity sets as nodes (`A_Supplier → A_PurchaseOrder → A_PurchaseOrderItem`, `A_GoodsReceipt`, `A_SupplierInvoice → A_Payment`) with row counts, plus the active business rules drawn on the edges they guard (the approval threshold on the PO, three-way match on invoice, and so on). A node pulses when a twin call touches it.
- **Agent lanes.** One lane per builder agent set (architecture, data, docs), with each agent shown as a chip: LLM, fallback, or Factory droid. Droid runs from the script show as running, then done, with their checks.
- **Live activity feed.** Sources added, builds, MCP tool calls, twin writes (rejected ones in red, approval bypasses flagged), test runs and findings.
- **Version timeline.** v1, v2, v3 with fidelity and changes, and a link to each version's docs.
- **Header.** System name, current version, fidelity, open questions, the MCP connect command, and the twin base URL.

## Event feed (shared plumbing)

`ws().events` is an append-only list of `{ at, kind, actor, message, data? }` with kinds `source | build | question | mcp | twin | test | finding | droid`. `GET /api/events?since=` serves it. `POST /api/events` accepts droid status from the Factory script. Everything already logged elsewhere (twin audit, agent log) also gets a short event, so the view needs one source.

## Out of scope for V1

Multiple workspaces (one shared workspace stays), auth on the MCP endpoint, hosted droids (they run from the engineer's machine, and LegacyTwin hosts and checks the result), PDFs and recordings (text only).

## Build plan (today)

1. Shared: events in `lib/types.ts` and `lib/workspace.ts`, emitters in input, builder, twin, tester. `lib/tester/invariants.ts` for `check_session`. Team notes in docs. Events API. (Opus, done first)
2. MCP server: `lib/mcp/**` and `app/api/mcp/route.ts`. (Sonnet agent)
3. Visual view: `app/twin/**` and a link from the board. (Sonnet agent)
4. Droid script posts status to `/api/events`. (Opus)
5. Integrate, connect Claude Code to the local and deployed MCP, deploy, merge to main.
