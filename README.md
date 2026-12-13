# Relay · Replacement operations

Run Relay on one trusted computer with one operator. It tracks replacement cases and stock in its own local workspace. Recording a shipment updates the ledger only. Relay has no carrier, payment, notification or external ERP connection.

## Start the Next.js app

Use Node.js 24 LTS, npm and a writable local folder. After extracting the archive, open a terminal in the folder containing `package.json`. Install dependencies, run the local tests, build and start the app.

```sh
npm ci
npm test
npm run build
npm start
```

Open [http://127.0.0.1:4153](http://127.0.0.1:4153). Use that exact address because the API checks the loopback host and origin. Stop with Ctrl+C. For development, use `npm run dev` instead of the build and start commands. Run only one instance per data directory. The app uses Node’s built-in SQLite and a local Vercel Board backend. Keep it on loopback and off public hosting.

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
2. Inspect the Board task handoffs. Relay scripts the department roles using local Board tasks, dependencies and replies. Finance waits for your decision. Choose 1–90 days and an optional inclusive whole-dollar price cap of $1–$100,000.
3. Select **Build & verify**. Factory generates a structured rule and operator instruction. Relay validates the exact terms and tests eligibility against unused order lines. This check reserves no stock. At least one line must qualify.
4. Review and explicitly approve to enable the policy for new cases. Open a case for SO-6202. With available stock it can ship before receipt. The deadline runs from shipment and overdue returns require manual review. Relay never charges a customer.
5. Roll back to restore the previous rule for future cases. The sample starts with a 14-day window and a $200 cap. Existing cases keep their terms. Only one draft or active change can exist at a time.

If a generation attempt fails, check credentials, connectivity and model access. Retry with the same terms or discard the draft. If records changed after verification, refresh, discard and rebuild before approving.

## Data and recovery

The sample and company workspaces have separate folders in `desk-store/`. Set `RELAY_HOME` before launch for a different persistent location. Each folder includes `workspace.sqlite`, local Board data and policy run files. The company passphrase (12–200 characters) protects app access. It does not encrypt these files. Preserve the passphrase separately. Sessions expire after eight hours or a server restart.

Protect the workspace and exports with operating system permissions. To back up or restore, stop the server and copy the complete data directory, including any SQLite sidecar files. Keep a separate backup before replacing anything. Filtered CSV downloads cover visible record types and omit workflow state. They cannot restore a workspace. The sample reset replaces sample business records only.

## Optional legacy lab

Run `npm run lab` and open [http://127.0.0.1:4152](http://127.0.0.1:4152) for the standalone scenario. It replays a policy against 1,000 synthetic orders and stores lab runs in `local/`, separate from the Next.js workspaces. It reads the same Factory key for generation. Use port 4153 for ongoing order operations.
