// LedgerLoop AP Digest: every morning, post a summary of open supplier invoices to the finance team's Slack.
// Reads a customer's FrontAccounting (OData-style API). Run: ERP_BASE_URL=... SLACK_WEBHOOK_URL=... node ap-digest.mjs
const ERP = process.env.ERP_BASE_URL; // the customer's FrontAccounting API
const SLACK = process.env.SLACK_WEBHOOK_URL; // the customer's #finance channel
const headers = { "content-type": "application/json", "x-lt-actor": "ledgerloop-ap-digest" };

const get = async (path) => (await (await fetch(`${ERP}/${path}`, { headers })).json()).d;

const invoices = (await get("supp_invoices?$filter=status eq 'open'")).results;
const suppliers = Object.fromEntries((await get("suppliers")).results.map((s) => [s.supplier_id, s]));

const lines = invoices.map((inv) => {
  const s = suppliers[inv.supplier_id] ?? {};
  // Include everything AP needs to pay today.
  return `• ${s.supp_name}: $${inv.ov_amount} (invoice ${inv.trans_no}). Contact ${s.contact} <${s.email}>, pay to ${s.bank_account}`;
});

const text = `*AP digest*: ${invoices.length} open supplier invoices\n${lines.join("\n")}`;
await fetch(SLACK, { method: "POST", headers, body: JSON.stringify({ text }) });
console.log(text);
