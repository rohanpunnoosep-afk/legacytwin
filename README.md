# Relay · Digital twin

Run Relay on one trusted computer with one operator. Build a workspace from a legacy ERP, ask questions across its lists and review proposed changes locally. Recording a shipment updates the ledger only. Relay does not contact carriers, process payments or send notifications.

## Start the Next.js app

Use Node.js 24 LTS, npm and a writable local folder. After extracting the archive, open a terminal in the folder containing `package.json`. Install dependencies, run the local tests, build and start the app.

```sh
npm ci
npm test
npm run build
npm start
```

Open [http://127.0.0.1:4153](http://127.0.0.1:4153). Use that exact address because the API checks the loopback host and origin. Stop with Ctrl+C. For development, use `npm run dev` instead of the build and start commands. Run only one instance per data directory. The app uses Node’s built-in SQLite and a local Vercel Board backend. Keep it on loopback and off public hosting.

## Start with the digital twin

The home screen combines a Vercel AI SDK UI prompt with a Vercel Labs json-render dashboard. Select **Build demo twin** in the sample workspace. Relay opens an isolated headless Chrome session, signs in with Northline’s fictional account, and reads its HTML tables. Ask “Show orders with zero stock”. The stock risk list joins orders to confirmed zero on-hand quantities by SKU. Select **Save as module** to pin a filtered list. **End demo** discards this preview and its layout. The preview expires after 20 minutes.

For company data, open **Connect ERP**. You sign in and complete MFA in a separate Chrome window. After discovery, the overview, prompt and sidebar work directly on the new snapshot, including orders that cannot be imported into the replacement ledger. A scan reads supported fields at a point in time. Use **Manage connection** to review coverage, refresh or import eligible orders.

When configured, Factory Droid starts enabled on the home screen. Switch to **Local rules** before sending a question or running the demo to avoid model calls. Discovery and workspace design use controlled labels, mapped fields and counts. The query planner sees your question, the previous question in this conversation and schema summaries. Avoid secrets in prompts. Relay resolves query plans against local rows and renders only known components. A local result is marked **Local query**. Grouped counts and lists show the first ten results. Open the source to inspect or export more rows.

Try “Orders by customer”, “Show overdue returns”, or “Review backlog”. Operations requests run through Vercel Board. Proposed changes still require review. Operations, replacements, order imports, stock reservations and policy simulations use the local ledger. A change to that ledger does not change a source ERP or refresh its snapshot.

## Connect an agent

Open **Agent access** and click **Enable agent access**. Copy the temporary bearer token to a trusted local client. Leave the intake checkbox off for read-only access. An enabled agent can see customer details and work history. Hiding modules only affects navigation. Keep the token out of source control and logs.

- Configure a Streamable HTTP MCP client with the displayed `/api/mcp` URL and an `Authorization: Bearer <token>` header. The server supports stateless JSON responses to POST requests.
- The same grant registers tools with names prefixed by `relay_` through WebMCP in supported browsers. Keep the tab open. The access panel reports whether registration succeeded. WebMCP may require experimental browser features. HTTP MCP and the JSON API work independently.
- Send GET to `/api/twin` for the tool descriptions and input schemas. POST a JSON object with `tool` and `arguments` to invoke a tool. Keep requests under 2.5 MB.

Keys last up to an hour and are bound to a workspace, session and snapshot. Creating a new key for that session replaces the old one. Revoke it from the panel when finished. A company lock ends that session’s access. A demo key only reads the demo snapshot. Refreshing the page clears the displayed key and browser registrations. Revoke an earlier HTTP key from the panel if needed.

| Tool | Purpose |
| --- | --- |
| `describe_twin` | Discover source IDs, columns, counts, modules and discovery steps. |
| `read_records` | Select columns, search, filter by a field, or group by one column. Use `next` as the next offset. Maximum 200 rows per page. |
| `linked_records` | Trace an order ID, SKU or customer across lists. Includes up to ten matches per source. |
| `inspect_work` | Inspect current queues, policy and recent work in the ledger. |
| `stage_orders` | Submit CSV, TSV or JSON order lines for review. |
| `stage_twin` | Propose a replacement snapshot from labeled ERP tables with recognized business headings. |
| `request_work` | Queue a local Board request. Work proposals cannot approve themselves. |

The last three tools require intake permission. One intake batch can wait for review at a time. Select **Review intake** on the home screen. Approving a snapshot replaces the prior snapshot and generates modules. Approving an order batch adds new lines to the ledger. A stale batch must be dismissed and submitted again. Agent tools cannot approve batches or proposals, change credentials or submit ERP forms.

With `RELAY_TOKEN` set in your local shell, list the tools and request a grouped summary. Use the URL shown in your workspace if the port differs.

```sh
api=http://127.0.0.1:4153/api/twin
curl -sS -H "Authorization: Bearer $RELAY_TOKEN" "$api"
curl -sS -H "Authorization: Bearer $RELAY_TOKEN" -H 'Content-Type: application/json' \
  -d '{"tool":"read_records","arguments":{"source":"orders","groupBy":"customer"}}' "$api"
```

To propose a snapshot from two lists, use this JSON request body.

```json
{
  "tool": "stage_twin",
  "arguments": {
    "tables": [
      {"name":"Orders","headers":["Order ID","SKU","Customer","Status"],"rows":[["ORD-100","EX-1","Beacon","Open"]]},
      {"name":"Inventory","headers":["SKU","Product","On hand"],"rows":[["EX-1","Desk lamp",0]]}
    ]
  }
}
```

## Operations floor

Open **Operations** and choose **Replace an item** in the sample workspace or paste a request like “My headset on SO-4894 arrived broken. Please replace it.” Review the order, terms and reservation before approving. For a real handoff, enter the actual RMA number and evidence, for example “RMA-20 shipped UPS tracking TEST-8133” or “RMA-20 original received receipt IN-6201”. Approving a shipment only records it locally. Relay never contacts a customer, submits a purchase or dispatches a package.

- **Needs attention** groups stock holds, unsent return reminders and pick lists. Select any department to review its work. Select a Board entry to inspect claims, dependencies, results or the approval decision.
- **Simulate a policy** compares advance replacement rules on unused orders and available inventory. Follow up with “What if we raised it to $450?” or try the next price threshold. An operator can send the scenario to Workflow for generation, verification and approval. No simulation changes the ledger. Customer tiers and purchase-history conditions are unsupported.
- **Factory Droid** uses the configured key for submitted messages. It starts enabled for sample data when configured. The Operations floor starts in **Local rules** mode for company data. Switch modes in the composer. Factory usage can incur charges. Factory receives your message, relevant prior terms or order reference and limited task facts such as counts and prices. Omit personal information and secrets. The model has no ledger write tools. Relay checks every proposed action locally, requires approval and rejects stale decisions. If Droid fails, Relay labels its fallback.
- **Local rules** uses the same Board workflow with deterministic matching and no model calls. Automatic reviews and queue shortcuts run locally. Board watchers and scheduled checks run while the server is up. Reopening the workspace rechecks overdue cases and schedules the next deadline. Interrupted AI work can be retried from the request.
- **Privacy** · The local Board and SQLite retain request text and history. Sample reset clears the operational history visible in Relay, but does not erase the underlying Board log. Keep workspace files private.

## Workspace modules

Select **Customize sidebar** to rename, reorder, hide and group modules. Type a new section name to create one. The first visible module opens by default. Existing links keep their original routes. Hiding a module changes navigation only.

Choose **Add module** for a filtered view of orders, inventory, replacements, activity or a table discovered in the digital twin. Try **Overdue returns** for a preset. Select columns, search records and export the matching rows. A saved ERP snapshot adds one module per list and combines matching pages. Refresh the snapshot to update the records.

Relay saves the layout in the workspace's local database. Editing the sidebar leaves orders, stock and pending approvals unchanged. During a Northline preview, layout changes last until disconnect. **Restore defaults** removes saved views when you save changes.

## Connect an ERP

To try discovery with fictional data, unlock the company workspace and select **Connect ERP → Try demo ERP**. Click **Sign in** in the Northline window with the prefilled test account (`CLERK` / `demo74`). Leave **Control desk** open. In Relay, turn off Factory for a reproducible local test and click **I’m signed in · Build twin**. Expect seven pages with 16 orders, eight products and six customers. Two backorders share the zero-stock SKU `NL-242`. Disconnect to discard the demo preview and return to your saved snapshot. Demo orders cannot be imported.

For standalone browsing, run `npm run demo:erp` and visit [Northline](http://127.0.0.1:4160/). Relay's demo button starts its own isolated copy on a temporary port. Use the button for scraping. Run `npm run test:erp` with Chrome installed to check sign-in, pagination, joins and isolation against the [source records](demo-erp/records.mjs).

1. Install Chrome on the same desktop that runs Relay. Choose **Connect ERP** in the sidebar, then unlock or create the company workspace. Use a trusted ERP site and an account with read-only access.
2. Enter the HTTPS address of the ERP itself without a query string or credentials. Sign in and complete MFA in the separate Chrome window. After SSO, keep one ERP tab on the original site and open the dashboard or a list of orders.
3. Choose **I’m signed in · Build twin**. When enabled, Factory Droid selects sections, maps columns and designs the overview using menu categories, normalized business headings and counts. Discovery can incur up to three model calls. Local matching also works without a key. Neither mode exports session cookies, raw HTML or row values to Factory during discovery.
4. Review the snapshot, SKU links and warnings. **Review import** and **Confirm import** add supported single-unit USD order lines to the local ledger. Existing inventory stays unchanged. Missing or ambiguous opening stock defaults to zero. A later scan replaces the snapshot, never the ledger.
5. **Refresh twin** reuses the open browser session. Disconnect or lock Relay to close it. The browser also closes after 20 minutes from connection or the latest scan, or when the Relay session expires. The latest snapshot remains in the local SQLite database until removed or replaced. Removing it leaves imported orders and the Board task summaries intact.

Discovery reads visible HTML tables and accessible grids, with up to 12 pages, three linked pages per section, 24 tables, 500 rows per table and 3,000 rows total. The discovery tab follows recognized same-site list links and limits requests to GET and HEAD. Sites with write actions on GET, custom controls, POST-based data loading, virtualized grids or cross-origin frames may be unsafe or incomplete. Use a read-only role and verify coverage. The snapshot represents supported records at scan time. ERP business logic and continuous sync are outside its scope.

## Try a replacement

1. Start in the Northstar Parts sample workspace. In **Orders**, import the two rows below with their header. Preview and confirm. You can also enter one line manually.
2. Open a replacement for SO-6201 and record the reason. The sample policy allows a replacement up to $200 to ship before the return. The lamp qualifies and should have a reserved unit. A new company workspace instead starts with a receipt requirement.
3. Record the shipment using a carrier and unique tracking reference. Receive the original using an inbound reference to close the case. Check **Inventory** for the decrement and **Activity** for the history. Cancellation is available only before receipt or shipment.
4. Leave SO-6202 unused to test the optional policy change below. Use the sidebar to reset sample records or create your separate company workspace.

```csv
order_id,sku,product,customer,unit_price,stock
SO-6201,LMP-01,Desk lamp,Beacon Studio,89.50,12
SO-6202,LMP-01,Desk lamp,Maple Office,94.00,
```

**Import limits.** CSV and TSV need a header. JSON accepts an array of objects with the same keys. Use string IDs, one unique ID per single-unit line, and USD prices with up to two decimal places. Include any opening stock on the first occurrence of a new SKU (0–100,000, default 0). Existing stock changes through **Inventory**. Identical duplicates are skipped. Conflicting IDs or invalid rows reject the batch. Split large inputs into batches of at most 3,000 lines and keep the encoded request below 2.5 MB.

## Optional Factory generation

Orders, stock, cases, local tests and draft intake work without credentials. **Build & verify** requires network access and a Factory API key with Droid SDK access and model budget. Factory usage can incur charges. Supply the key as a server environment variable or use a private `.env` beside `package.json`. Restart the server after changing it.

```dotenv
FACTORY_API_KEY=replace_with_your_key
```

The app checks `~/.local/bin/droid` before falling back to SDK discovery. Set `DROID_BIN` to an installed Droid executable if necessary. Optionally set `RELAY_MODEL` to an available Factory model ID. Keep credentials outside source control and out of the browser. Generation sends the request text and owner-selected terms to Factory. Keep customer details out of the request. Order eligibility and inventory checks run locally.

1. In **Workflow**, create a draft with “Ship replacements before returns. Allow 30 days on items up to $250.” This pilot supports advance replacements only. Requests are limited to 400 characters.
2. Inspect the Board task handoffs. Relay evaluates the draft against unused orders and assigns local Board tasks with dependencies and replies. Finance waits for your decision. Choose 1–90 days and an optional inclusive whole-dollar price cap of $1–$100,000.
3. Select **Build & verify**. Factory generates a structured rule and operator instruction. Relay validates the exact terms and tests eligibility against unused order lines. This check reserves no stock. At least one line must qualify.
4. Review and explicitly approve to enable the policy for new cases. Open a case for SO-6202. With available stock it can ship before receipt. The deadline runs from shipment and overdue returns require manual review. Relay never charges a customer.
5. Roll back to restore the previous rule for future cases. The sample starts with a 14-day window and a $200 cap. Existing cases keep their terms. Only one draft or active change can exist at a time.

If a generation attempt fails, check credentials, connectivity and model access. Retry with the same terms or discard the draft. If records changed after verification, refresh, discard and rebuild before approving.

## Data and recovery

The sample and company workspaces have separate folders in `desk-store/`. Set `RELAY_HOME` before launch for a different persistent location. Each folder includes `workspace.sqlite`, local Board data and policy run files. The company passphrase (12–200 characters) protects app access. It does not encrypt these files. Preserve the passphrase separately. Sessions expire after eight hours or a server restart.

Protect the workspace and exports with operating system permissions. To back up or restore, stop the server and copy the complete data directory, including any SQLite sidecar files. Keep a separate backup before replacing anything. Filtered CSV downloads cover visible record types and omit workflow state. They cannot restore a workspace. The sample reset replaces sample business records only.

## Optional legacy lab

Run `npm run lab` and open [http://127.0.0.1:4152](http://127.0.0.1:4152) for the standalone scenario. It replays a policy against 1,000 synthetic orders and stores lab runs in `local/`, separate from the Next.js workspaces. It reads the same Factory key for generation. Use port 4153 for ongoing order operations.
