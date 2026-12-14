import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import type { ReactNode } from "react";

// Unlisted static page: its URL is pasted into add_source, so everything is server-rendered text.
export const metadata: Metadata = {
  title: "FrontAccounting purchasing: architecture (synthetic)",
  robots: { index: false, follow: false },
};

function inline(text: string): ReactNode[] {
  // split() with a capture group puts the matched tokens at odd indexes
  return text.split(/(!\[[^\]]*\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith("`")) return <code key={i} className="rounded bg-zinc-100 px-1 font-mono text-[0.9em]">{part.slice(1, -1)}</code>;
    if (part.startsWith("**")) return <strong key={i}>{inline(part.slice(2, -2))}</strong>;
    const [, alt, src] = part.match(/!\[([^\]]*)\]\(([^)]+)\)/)!;
    // eslint-disable-next-line @next/next/no-img-element
    return <img key={i} src={src.replace(/^screenshots\//, "/demo-input/frontaccounting/")} alt={alt} className="w-full min-w-64 border border-zinc-300" />;
  });
}

const headingStyles = ["text-3xl font-bold", "mt-10 border-b border-zinc-200 pb-1 text-2xl font-semibold", "mt-6 text-lg font-semibold"];
const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

function render(markdown: string): ReactNode[] {
  const lines = markdown.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;
  const takeWhile = (test: RegExp) => {
    const taken: string[] = [];
    while (i < lines.length && test.test(lines[i])) taken.push(lines[i++]);
    return taken;
  };
  while (i < lines.length) {
    const key = i;
    const line = lines[i];
    const heading = line.match(/^(#{1,3}) (.*)/);
    if (!line.trim()) {
      i++;
    } else if (line.startsWith("```")) {
      i++;
      const code = takeWhile(/^(?!```)/);
      i++;
      blocks.push(<pre key={key} className="overflow-x-auto rounded border border-zinc-200 bg-zinc-50 p-4 font-mono text-sm">{code.join("\n")}</pre>);
    } else if (heading) {
      i++;
      const Tag = `h${heading[1].length}` as "h1" | "h2" | "h3";
      blocks.push(<Tag key={key} className={headingStyles[heading[1].length - 1]}>{inline(heading[2])}</Tag>);
    } else if (line.startsWith("|")) {
      const [head, , ...rows] = takeWhile(/^\|/).map(cells);
      const row = (values: string[], Cell: "th" | "td", k: number) => (
        <tr key={k}>{values.map((v, j) => <Cell key={j} className="border border-zinc-300 px-3 py-1.5 text-left align-top">{inline(v)}</Cell>)}</tr>
      );
      blocks.push(
        <div key={key} className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-zinc-100">{row(head, "th", 0)}</thead>
            <tbody>{rows.map((r, k) => row(r, "td", k))}</tbody>
          </table>
        </div>,
      );
    } else if (line.startsWith("- ")) {
      const items = takeWhile(/^- /);
      blocks.push(<ul key={key} className="list-disc space-y-1 pl-6">{items.map((item, k) => <li key={k}>{inline(item.slice(2))}</li>)}</ul>);
    } else {
      i++;
      blocks.push(<p key={key}>{inline(line)}</p>);
    }
  }
  return blocks;
}

export default function FrontAccountingSource() {
  const markdown = fs.readFileSync(path.join(process.cwd(), "demo/frontaccounting/architecture.md"), "utf8");
  return (
    <main className="min-h-screen bg-white text-zinc-900">
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-10 leading-7">
        <header className="text-sm text-zinc-500">Source document for LegacyTwin: FrontAccounting purchasing (synthetic data)</header>
        {render(markdown)}
      </div>
    </main>
  );
}
