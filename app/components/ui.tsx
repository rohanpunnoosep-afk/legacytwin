"use client";

import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";

/** One async action at a time per panel: tracks which is busy, shows its error, refetches state after. */
export function useAction(refresh: () => Promise<void>) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
    await refresh();
    setBusy(null);
  }
  return { busy, error, run };
}

export function Column({ step, title, error, children }: { step: number; title: string; error?: string | null; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-700">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-slate-900 text-xs text-white">{step}</span>
        {title}
      </h2>
      {error && <p role="alert" className="break-words rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700">{error}</p>}
      {children}
    </section>
  );
}

export function Button({ primary, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  const look = primary ? "border-slate-900 bg-slate-900 text-white hover:bg-slate-700" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100";
  return <button type="button" {...props} className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium disabled:cursor-default disabled:opacity-50 ${look} ${className}`} />;
}

const TONES = {
  gray: "bg-slate-200 text-slate-700",
  green: "bg-emerald-100 text-emerald-800",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-800",
  blue: "bg-sky-100 text-sky-800",
};
export type Tone = keyof typeof TONES;

export function Chip({ tone = "gray", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${TONES[tone]}`}>{children}</span>;
}

export function Box({ className = "border-slate-200", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-lg border bg-white p-2.5 text-xs ${className}`}>{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">{children}</p>;
}

export function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mt-1 text-xs font-semibold text-slate-600">{children}</h3>;
}

export const inputClass = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs";
