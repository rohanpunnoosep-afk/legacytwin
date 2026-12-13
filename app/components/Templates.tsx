"use client";

import { useEffect, useState } from "react";
import { api } from "./api";
import { Box, Button, Chip, Heading } from "./ui";

interface TemplateCard {
  id: string;
  name: string;
  industry: string;
  looksLike: string;
  summary: string;
  hero: boolean;
  entityCount: number;
}

interface Props {
  active: string | null; // template the current twin was built from
  busy: string | null;
  run: (key: string, fn: () => Promise<unknown>) => Promise<void>;
}

export function Templates({ active, busy, run }: Props) {
  const [templates, setTemplates] = useState<TemplateCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<TemplateCard[]>("/api/templates", undefined, "GET").then(setTemplates, (e: Error) => setError(e.message));
  }, []);

  return (
    <>
      <Heading>Start from a template</Heading>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex flex-col gap-1.5">
        {templates.map((t) => (
          <Box key={t.id} className={t.id === active ? "border-indigo-500 ring-2 ring-indigo-100" : t.hero ? "border-indigo-300" : "border-slate-200"}>
            <div className="flex items-start justify-between gap-2" title={t.summary}>
              <div className="min-w-0">
                <p className={`font-semibold ${t.hero ? "text-sm" : ""}`}>{t.name}</p>
                <p className="mt-0.5 flex flex-wrap gap-1">
                  {t.hero && <Chip tone="blue">Hero</Chip>}
                  <Chip>{t.industry}</Chip>
                  {t.id === active && <Chip tone="green">Active</Chip>}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">{t.looksLike}</p>
                {t.hero && <p className="text-[11px] text-slate-400">{t.entityCount} entity sets, ready to test</p>}
              </div>
              <Button primary={t.hero} disabled={!!busy} onClick={() => run(`template:${t.id}`, () => api(`/api/templates/${t.id}`, {}))}>
                {busy === `template:${t.id}` ? "Building…" : "Use"}
              </Button>
            </div>
          </Box>
        ))}
      </div>
    </>
  );
}
