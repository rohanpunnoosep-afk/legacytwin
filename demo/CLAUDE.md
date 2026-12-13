# LedgerLoop AP Digest
Demo startup app that summarizes a customer's open FrontAccounting supplier invoices into Slack (`ap-digest.mjs`, zero dependencies, Node 20+).

## Testing
- Never run against a customer's real FrontAccounting or real Slack. Test on the LegacyTwin MCP server's digital twin.
- To test: `start_test_session` on LegacyTwin, then run
  `ERP_BASE_URL=<twin base URL> SLACK_WEBHOOK_URL=<twin egress URL>/slack node ap-digest.mjs`
  and call `check_session` with that session id. Report every failed check and what code change fixes it.
