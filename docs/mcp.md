# Connect your coding agent to LegacyTwin

LegacyTwin is an MCP server (Streamable HTTP) at `/api/mcp`. Deployed: `https://legacytwin.vercel.app/api/mcp`. Local: `http://localhost:3000/api/mcp`.

The endpoint has no auth in V1 and everyone shares one workspace. Send it descriptive or synthetic text only: no real records, no credentials.

## Claude Code

```bash
claude mcp add --transport http legacytwin https://legacytwin.vercel.app/api/mcp
```

## Codex

In `~/.codex/config.toml`:

```toml
[mcp_servers.legacytwin]
url = "https://legacytwin.vercel.app/api/mcp"
```

## Cursor

In `.cursor/mcp.json` (project) or `~/.cursor/mcp.json`:

```json
{ "mcpServers": { "legacytwin": { "url": "https://legacytwin.vercel.app/api/mcp" } } }
```

## Try it

Ask your agent:

> Load the LegacyTwin sample system, ask me the open questions, then start a test session, create a purchase order over the approval threshold and check the session.

## Workflow

1. `connect_system` (`reset: true` starts clean)
2. `add_source` per file, note or public URL (or `load_sample_system`)
3. `get_open_questions`, then `answer_question`
4. `start_test_session` (returns the base URL and the docs for that twin version)
5. Test over HTTP or with `twin_request`, then `check_session`. Or `run_tests` with `sample`, `example` or your webhook URL, then `decide_finding`
6. `open_visual_view` for the live page

Also: `list_rule_cards`, `build_twin`, `get_twin_docs`, `annotate_docs`. Docs are also MCP resources: `legacytwin://docs/latest` and `legacytwin://docs/v{n}`.

State is in memory: a server cold start empties the workspace.
