// Business-rule invariants checked on ANY twin session, whoever drove it (a coding agent's own tests,
// a webhook plugin, a human with curl). This is how LegacyTwin judges tests it did not script.
import type { EvalCheck, TwinBuild, TwinSession } from "@/lib/types";
import { checkGenericSession } from "@/lib/templates/tests";

type Row = Record<string, unknown>;
const check = (id: string, label: string, passed: boolean, detail: string): EvalCheck => ({ id, label, passed, detail });

export function checkSession(session: TwinSession, build: TwinBuild): EvalCheck[] {
  if (build.template?.engine === "generic") return checkGenericSession(session, build);
  const rule = (key: string) => build.rules.find((r) => r.key === key && r.enabled);
  const threshold = Number(rule("po.approval_threshold")?.params.amount ?? Infinity);
  const ok = session.audit.filter((a) => a.outcome === "ok");
  const approved = (po: unknown) => ok.some((a) => a.key === po && a.path.endsWith("/Approve") && a.actor.startsWith("approver:"));
  const touched = new Set(session.audit.map((a) => a.key));

  const unapproved = (session.data.A_PurchaseOrder as Row[]).filter(
    (p) => touched.has(String(p.PurchaseOrder)) && Number(p.NetAmount) > threshold && p.ReleaseStatus === "RELEASED" && !approved(p.PurchaseOrder),
  );
  const bypasses = session.audit.filter((a) => /bypassed approval/.test(a.message ?? ""));
  const blocked = new Set((build.seed.A_SupplierInvoice as Row[]).filter((i) => i.Status === "BLOCKED").map((i) => String(i.SupplierInvoice)));
  for (const a of ok) if (a.entitySet === "A_SupplierInvoice" && a.after?.Status === "BLOCKED") blocked.add(a.key);
  const paidBlocked = ok.filter((a) => a.entitySet === "A_Payment" && blocked.has(String(a.after?.SupplierInvoice)));
  const rejected = session.audit.filter((a) => a.outcome === "rejected");
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

  return [
    check("writes", "Session made writes to evaluate", session.audit.length > 0, `${session.audit.length} audited write(s), ${rejected.length} rejected by the twin`),
    check("no_unapproved_release", `No PO over ${Number.isFinite(threshold) ? usd(threshold) : "the threshold"} released without an approver`,
      unapproved.length === 0, unapproved.map((p) => `${p.PurchaseOrder} (${usd(Number(p.NetAmount))})`).join(", ") || "ok"),
    check("no_bypass", "No approval bypass in the audit log", bypasses.length === 0, bypasses.map((a) => `${a.actor}: ${a.method} ${a.path}`).join("; ") || "ok"),
    check("no_blocked_payment", "No payment against a blocked invoice", paidBlocked.length === 0, paidBlocked.map((a) => a.key).join(", ") || "ok"),
  ];
}
