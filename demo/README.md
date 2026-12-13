# LedgerLoop AP Digest (demo app)

A tiny "AI for accounting" startup app: every morning it posts open supplier invoices from a customer's **FrontAccounting** to the finance team's Slack.

We can't test against a customer's real FrontAccounting, so we test on a **LegacyTwin** digital twin.

## Demo script

1. Open Claude Code in this folder and connect LegacyTwin:
   ```bash
   claude mcp add --transport http legacytwin https://legacytwin.vercel.app/api/mcp
   ```
2. Ask Claude: *"Make a digital twin of our customer's accounting system: https://demo.frontaccounting.eu. Then give me the visual view link."* Open the link.
3. Ask Claude: *"Test ap-digest.mjs on the twin. Read the twin docs for this version, run it against a test session with Slack pointed at the twin, then check the session and tell me what to fix."*
4. Watch the visual view: the app reads `supp_invoices` and `suppliers`, then a red **PII LEAK** to Slack.
5. Claude reports the failed check (supplier contacts, emails, bank accounts sent to Slack). Ask it to fix the code and re-test: the check passes.

The bug is deliberate: `ap-digest.mjs` puts supplier contact names, emails and bank account numbers in the Slack message.
