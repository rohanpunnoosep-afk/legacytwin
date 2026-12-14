import Link from "next/link";
import { Fragment } from "react";

const LINKS = [
  { href: "/board", label: "Open the board" },
  { href: "/build", label: "Watch a live build" },
  { href: "/twin", label: "See the twin" },
  { href: "/erp", label: "Browse the twin ERP" },
];

// Illustrative "production" rows (well-known vendors, made-up figures) and the twin's synthetic stand-ins: same shape, different values.
const REAL_ORDERS = [
  ["PO-1041", "Staples Business Advantage", "2026-11-02", "1,240.00", "Received"],
  ["PO-1042", "W.W. Grainger", "2026-11-09", "6,815.50", "Awaiting approval"],
  ["PO-1043", "Fastenal Company", "2026-11-17", "389.90", "Invoiced"],
  ["PO-1044", "Uline", "2026-11-24", "12,400.00", "Approved"],
  ["PO-1045", "McMaster-Carr", "2026-12-01", "2,075.25", "Open"],
];
const TWIN_ORDERS = [
  ["PO-7301", "Bluefinch Supply Co", "2026-10-14", "980.40", "Received"],
  ["PO-7302", "Quillmark Paper Works", "2026-10-21", "5,302.75", "Awaiting approval"],
  ["PO-7303", "Ironleaf Fasteners", "2026-10-30", "412.60", "Invoiced"],
  ["PO-7304", "Pinecrest Packaging", "2026-11-06", "9,875.00", "Approved"],
  ["PO-7305", "Tallgrass Industrial", "2026-11-13", "1,650.10", "Open"],
];

const NODES = [
  { title: "Inputs", text: "Docs, screenshots, interview notes" },
  { title: "Factory droid builder", text: "Turns evidence into rules, data and APIs" },
  { title: "Digital twin", text: "Synthetic data behind an OData API" },
  { title: "Claude Code", text: "Connects via MCP and runs tests", loop: true },
  { title: "Findings", text: "What broke, and which rule it hit" },
  { title: "Human gate", text: "A person decides what ships", gate: true },
];

const STEPS = [
  ["Describe", "Drop in what you know about the system: docs, screenshots, interview notes. No production records."],
  ["Build", "Droids produce a twin with the same shapes and rules, filled with synthetic data."],
  ["Test", "Point your code or agent at the twin, review the findings, then approve or reject."],
];

const CSS = `
.lt-wire { position: relative; flex: none; align-self: center; width: 2px; height: 2rem; background: #94a3b8 }
.lt-wire i { position: absolute; left: -3px; top: 0; width: 8px; height: 8px; border-radius: 9999px; background: #059669; animation: lt-down 1.6s linear infinite }
.lt-wire i + i { animation-direction: reverse; background: #2f4a6d; animation-delay: -.8s }
@keyframes lt-down { from { top: 0 } to { top: calc(100% - 8px) } }
@keyframes lt-right { from { left: 0 } to { left: calc(100% - 8px) } }
@media (min-width: 1024px) {
  .lt-wire { width: 1.75rem; height: 2px }
  .lt-wire i { left: 0; top: -3px; animation-name: lt-right }
}
@media (prefers-reduced-motion: reduce) { .lt-wire i, .lt-loop { animation: none !important } }
`;

function Orders({ rows, head, cell }: { rows: string[][]; head: string; cell: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[11px] whitespace-nowrap">
        <thead className={head}>
          <tr>
            {["PO #", "Supplier", "Date", "Total", "Status"].map((h) => (
              <th key={h} className={cell}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="even:bg-slate-50">
              {row.map((v, i) => (
                <td key={i} className={`${cell} ${i === 3 ? "text-right tabular-nums" : ""}`}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-800">
      <style>{CSS}</style>

      <section className="bg-[#2f4a6d] px-4 py-16 text-center text-white">
        <h1 className="text-4xl font-bold sm:text-6xl">LegacyTwin</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-200">
          A digital twin of your legacy ERP, so builders and agents can test without touching the confidential system.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {LINKS.slice(0, 3).map((l, i) => (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded-lg px-5 py-2.5 font-semibold ${i === 0 ? "bg-emerald-400 text-slate-900 hover:bg-emerald-300" : "border border-white/40 hover:bg-white/10"}`}
            >
              {l.label}
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="Legacy system and its twin" className="mx-auto grid max-w-6xl items-center gap-4 px-4 py-12 lg:grid-cols-[1fr_auto_1fr]">
        <figure className="min-w-0">
          <figcaption className="mb-2 text-sm font-bold text-slate-600">Legacy ERP (confidential, production)</figcaption>
          <div className="border border-slate-500 bg-[#eef1f5] font-[Verdana,Tahoma,sans-serif] text-xs shadow">
            <div className="bg-[#2f4a6d] px-3 py-2 font-bold text-white">FrontAccounting · Acme Manufacturing</div>
            <div className="flex flex-wrap gap-px border-b-2 border-[#2f4a6d] bg-[#c9d4e3] px-2 pt-1">
              {["Sales", "Purchases", "Items & Inventory", "Banking", "GL"].map((tab) => (
                <span key={tab} className={`rounded-t px-2 py-1 ${tab === "Purchases" ? "bg-[#2f4a6d] font-bold text-white" : "bg-[#dfe6ef]"}`}>
                  {tab}
                </span>
              ))}
            </div>
            <div className="p-3">
              <p className="mb-2 font-bold text-[#2f4a6d]">Purchase Orders</p>
              <div className="border border-slate-400 bg-white">
                <Orders rows={REAL_ORDERS} head="bg-[#b8c6da]" cell="border border-slate-300 px-2 py-1" />
              </div>
            </div>
          </div>
        </figure>

        <div className="flex flex-col items-center text-emerald-700">
          <span aria-hidden className="text-3xl rotate-90 lg:rotate-0">→</span>
          <span className="text-xs font-semibold">mirrors</span>
        </div>

        <figure className="min-w-0">
          <figcaption className="mb-2 text-sm font-bold text-emerald-700">LegacyTwin (safe, synthetic)</figcaption>
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-lg">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="mr-auto text-sm">Purchase Orders</span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">synthetic data</span>
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sky-900">OData API</span>
            </div>
            <Orders rows={TWIN_ORDERS} head="text-slate-500" cell="border-b border-slate-100 px-2 py-1.5" />
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {["3-way match", "Approval > 5,000"].map((rule) => (
                <span key={rule} className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-800">{rule}</span>
              ))}
            </div>
            <code className="mt-3 block rounded-lg bg-slate-900 px-3 py-2 text-[11px] break-all text-emerald-300">
              GET /api/twin/{"{session}"}/odata/PurchaseOrders
            </code>
          </div>
        </figure>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-8">
        <h2 className="mb-6 text-center text-2xl font-bold">From evidence to approved change</h2>
        <div className="flex flex-col items-stretch lg:flex-row">
          {NODES.map((n, i) => (
            <Fragment key={n.title}>
              {i > 0 && (
                // The twin <-> Claude Code wire carries traffic both ways.
                <span aria-hidden className="lt-wire">
                  <i />
                  {n.loop && <i />}
                </span>
              )}
              <div className={`min-w-0 flex-1 rounded-xl border-2 bg-white p-3 text-center shadow-sm ${n.gate ? "border-amber-400" : n.loop ? "border-emerald-500" : "border-slate-200"}`}>
                <p className="text-sm font-bold text-[#2f4a6d]">{n.title}</p>
                <p className="mt-1 text-xs text-slate-600">{n.text}</p>
                {n.loop && (
                  <p className="mt-2 flex items-center justify-center gap-1 text-xs font-semibold text-emerald-700">
                    <span aria-hidden className="lt-loop inline-block animate-spin text-lg leading-none [animation-duration:3s]">↻</span>
                    test loop
                  </p>
                )}
                {n.gate && (
                  <p className="mt-2 flex justify-center gap-1 text-xs font-semibold">
                    <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">✓ approve</span>
                    <span className="rounded bg-red-100 px-2 py-0.5 text-red-800">✕ reject</span>
                  </p>
                )}
              </div>
            </Fragment>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <h2 className="mb-6 text-center text-2xl font-bold">How it works</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="rounded-xl border border-slate-200 bg-white p-5">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#2f4a6d] font-bold text-white">{i + 1}</span>
              <h3 className="mt-3 font-bold">{title}</h3>
              <p className="mt-1 text-sm text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <footer className="flex flex-wrap justify-center gap-6 border-t border-slate-200 bg-white px-4 py-6 text-sm">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="text-[#2f4a6d] underline">{l.label}</Link>
        ))}
      </footer>
    </main>
  );
}
