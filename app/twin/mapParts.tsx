"use client";

// SVG pieces shared by the P2P map (SystemMap) and the template map (GenericMap).
import type { ReactNode } from "react";
import type { Pulse } from "./useLive";

export const W = 210;
export const H = 112;
const PULSE = { green: "#10b981", red: "#ef4444", amber: "#f59e0b" };

export function MapDefs() {
  return (
    <>
      <style>{`@keyframes lt-pulse{0%{stroke-width:2;opacity:1}100%{stroke-width:22;opacity:0}}`}</style>
      <defs>
        <marker id="lt-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#94a3b8" />
        </marker>
      </defs>
    </>
  );
}

export function Edge({ d, dashed }: { d: string; dashed: boolean }) {
  return <path d={d} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray={dashed ? "6 6" : undefined} markerEnd="url(#lt-arrow)" />;
}

interface NodeProps {
  x: number;
  y: number;
  label: string;
  set: string;
  legacy: boolean;
  unknown: boolean;
  pulse?: Pulse;
  children: ReactNode;
}

export function MapNode({ x, y, label, set, legacy, unknown, pulse, children }: NodeProps) {
  return (
    <g transform={`translate(${x},${y})`}>
      {pulse && <rect key={pulse.id} width={W} height={H} rx="14" fill="none" stroke={PULSE[pulse.tone]} style={{ animation: "lt-pulse 1.5s ease-out forwards" }} />}
      <rect
        width={W}
        height={H}
        rx="14"
        fill={legacy ? "#fffbeb" : "#ffffff"}
        stroke={pulse ? PULSE[pulse.tone] : legacy ? "#d6a756" : "#cbd5e1"}
        strokeWidth={pulse ? 4 : 1.5}
        strokeDasharray={unknown ? "5 5" : undefined}
      />
      <text x="14" y="27" fontSize="17" fontWeight="700" fill="#0f172a">{label}</text>
      <text x="14" y="45" fontSize="11.5" fill="#64748b" fontFamily="ui-monospace, monospace">{set}</text>
      {children}
      {pulse?.tone === "amber" && (
        <g>
          <rect x={W - 80} y="-12" width="74" height="24" rx="12" fill="#f59e0b" />
          <text x={W - 43} y="5" fontSize="12" fontWeight="800" fill="#ffffff" textAnchor="middle">BYPASS</text>
        </g>
      )}
    </g>
  );
}

export function Badge({ x, y, title, label, unsure }: { x: number; y: number; title: string; label: string; unsure: boolean }) {
  const width = label.length * 6.8 + 22;
  return (
    <g transform={`translate(${x},${y})`}>
      <title>{title}</title>
      <rect x={-width / 2} y="-13" width={width} height="26" rx="13" fill={unsure ? "#fee2e2" : "#eef2ff"} stroke={unsure ? "#f87171" : "#818cf8"} />
      <text y="4" fontSize="12" fontWeight="600" fill={unsure ? "#991b1b" : "#3730a3"} textAnchor="middle">{label}</text>
    </g>
  );
}

export const money = (amount: unknown, currency: unknown = "USD") =>
  Number(amount ?? 0).toLocaleString("en-US", { style: "currency", currency: String(currency), maximumFractionDigits: 0 });
