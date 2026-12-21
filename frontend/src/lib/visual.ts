/**
 * The text blocks that answers draw as charts, figures, steps and slides.
 *
 * A block is a few `key: value` lines followed by `a | b | c` rows. It costs few tokens, survives
 * small mistakes, and every finished row can be drawn while the rest is still being written.
 */

import { mindmapAsText } from "./mindmap";

export const CHART_TYPES = [
  "bar",
  "hbar",
  "stacked",
  "line",
  "area",
  "donut",
  "scatter",
  "bubble",
  "radar",
  "heatmap",
  "treemap",
  "funnel",
  "waterfall",
  "histogram",
  "box",
  "candle",
  "sankey",
] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export interface Row {
  label: string;
  cells: string[];
  /** null where the cell is empty or not a plain number; never drawn as zero */
  values: (number | null)[];
}

export interface ChartSpec {
  /** null when the rows cannot be drawn honestly; they are shown as a table instead */
  type: ChartType | null;
  title: string;
  note: string;
  unit: string;
  highlight: string[];
  target: { name: string; value: number } | null;
  corner: string;
  columns: string[];
  rows: Row[];
}

const ALIAS: Record<string, ChartType> = {
  column: "bar",
  columns: "bar",
  horizontalbar: "hbar",
  barh: "hbar",
  stackedbar: "stacked",
  stack: "stacked",
  pie: "donut",
  doughnut: "donut",
  spider: "radar",
  boxplot: "box",
  candlestick: "candle",
  ohlc: "candle",
};

const KEYS = /^\s*(type|title|unit|note|highlight|target)\s*:\s*(.*?)\s*$/i;
const CELL =
  /^[$₩€£¥]?\s*([-−+]?)\s*[$₩€£¥]?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(천|만|억|조|[kKMB](?![a-zA-Z]))?[^\d]*$/;

function readCell(text: string): { value: number; scale: string } | null {
  const m = CELL.exec(text.trim());
  if (!m) return null;
  const value = Number(m[2].replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  return { value: m[1] === "-" || m[1] === "−" ? -value : value, scale: m[3] ?? "" };
}

const isYear = (text: string) => /^(19|20)\d\d$/.test(text.trim());
const isDate = (text: string) =>
  /^['’]?\d{2,4}\s*[-./년]|^\d{1,2}\s*[/월일시주]|^(19|20)\d\d$|[1-4]\s*(분기|Q)|Q[1-4]|^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i.test(
    text.trim(),
  );

function splitRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split("|").map((c) => c.trim().replace(/^\*\*(.*)\*\*$/, "$1"));
}

/** `key: value` lines and rows of a block. Pipes may also come as a full Markdown table. */
function readBlock(code: string): { keys: Record<string, string>; rows: string[][] } {
  const keys: Record<string, string> = {};
  const rows: string[][] = [];
  for (const line of code.split("\n")) {
    if (!line.trim()) continue;
    const key = rows.length ? null : KEYS.exec(line);
    if (key) keys[key[1].toLowerCase()] = key[2].replace(/^"(.*)"$/, "$1");
    else if (line.includes("|") && !/^[\s|:-]+$/.test(line)) rows.push(splitRow(line));
  }
  return { keys, rows };
}

/** The part of a block that is safe to draw while it is still being written. */
export function finishedLines(code: string): string {
  return code.slice(0, code.lastIndexOf("\n") + 1);
}

function pickType(asked: string, spec: Omit<ChartSpec, "type">): ChartType | null {
  const { rows, columns } = spec;
  const name = asked.toLowerCase().replace(/[^a-z]/g, "");
  let type = (CHART_TYPES as readonly string[]).includes(name) ? (name as ChartType) : ALIAS[name];
  const dates = rows.length > 1 && rows.every((r) => isDate(r.label));
  type ??= dates && rows.length > 2 ? "line" : "bar";

  const filled = (from: number, to: number) =>
    rows.some((r) => r.values.slice(from, to).every((v) => v !== null) && r.values.length >= to);
  const needs: Partial<Record<ChartType, [number, number]>> = {
    scatter: [0, 2],
    bubble: [0, 3],
    box: [0, 5],
    candle: [0, 4],
    sankey: [1, 2],
  };
  const need = needs[type];
  if (need) return filled(...need) ? type : null;

  const numbers = rows.flatMap((r) => r.values).filter((v) => v !== null);
  if (!numbers.length && type !== "waterfall") return null;
  const first = rows.map((r) => r.values[0] ?? null);
  const negative = first.some((v) => v !== null && v < 0);
  if (type === "donut" || type === "treemap" || type === "funnel") {
    // Shares of a whole cannot be negative, and a single share says nothing.
    if (negative || rows.length < 2 || columns.length > 1)
      type = columns.length > 1 ? "bar" : "hbar";
  }
  if (type === "radar" && rows.length < 3) type = "bar";
  if ((type === "line" || type === "area") && rows.length < 2) type = "bar";
  if (type === "bar" && !dates) {
    const longest = Math.max(...rows.map((r) => [...r.label].length));
    if (rows.length > 8 || (rows.length > 3 && longest * rows.length > 56)) type = "hbar";
  }
  return type;
}

/** Read a ```chart block. Null when it holds no rows at all. */
export function parseChart(code: string): ChartSpec | null {
  const { keys, rows: raw } = readBlock(code);
  if (!raw.length) return null;
  const width = Math.max(...raw.map((r) => r.length));
  if (width < 2) return null;

  // The first row names the columns, unless it already holds data (years are names).
  const head = raw[0].slice(1);
  const last = head.at(-1) ?? "";
  const named =
    !readCell(last) ||
    head.every(isYear) ||
    /[가-힣a-z]/i.test(last.replace(/[천만억조원%kKMB]+$/, ""));
  const columns = named
    ? head
    : Array.from({ length: width - 1 }, (_, i) => (i ? `값 ${i + 1}` : "값"));
  while (columns.length < width - 1) columns.push(`값 ${columns.length + 1}`);
  const body = named ? raw.slice(1) : raw;
  if (!body.length) return null;

  const read = body.map((r) => columns.map((_, i) => readCell(r[i + 1] ?? "")));
  const scales = new Set(read.flat().flatMap((c) => (c ? [c.scale] : [])));
  const rows = body.map((r, i) => ({
    label: r[0],
    cells: columns.map((_, j) => r[j + 1] ?? ""),
    values: read[i].map((c) => c?.value ?? null),
  }));
  const target = /^(.*?)\s*([-−+]?\d[\d,.]*)\D*$/.exec(keys.target ?? "");
  const scale = [...scales][0] ?? "";
  const spec = {
    title: keys.title ?? "",
    note: keys.note ?? "",
    unit: keys.unit ?? scale,
    highlight: (keys.highlight ?? "").split(",").flatMap((s) => (s.trim() ? [s.trim()] : [])),
    target: target && {
      name: target[1].replace(/[:=]$/, "").trim() || "기준",
      value: readCell(target[2])?.value ?? NaN,
    },
    corner: named ? raw[0][0] : "",
    columns,
    rows,
  };
  if (spec.target && !Number.isFinite(spec.target.value)) spec.target = null;
  // "1억" beside "3,000만": the bars would lie, so show the rows as they are.
  return { type: scales.size > 1 ? null : pickType(keys.type ?? "", spec), ...spec };
}

/** The unit written in a column name, as in "이익률(%)", or the chart's own unit. */
export function columnUnit(spec: ChartSpec, index: number): string {
  return /\(([^()]{1,8})\)\s*$/.exec(spec.columns[index] ?? "")?.[1] ?? spec.unit;
}

/**
 * Columns that can share one axis. Different units, or sizes so far apart that the smaller one would
 * lie flat on the axis, get their own panel instead of a misleading second axis.
 */
export function panels(spec: ChartSpec): number[][] {
  const top = (i: number) => Math.max(0, ...spec.rows.map((r) => Math.abs(r.values[i] ?? 0)));
  const groups: number[][] = [];
  spec.columns.forEach((_, i) => {
    if (!top(i) && spec.rows.every((r) => r.values[i] === null)) return;
    const home = groups.find(([g]) => {
      const [a, b] = [top(g), top(i)].sort((x, y) => x - y);
      return columnUnit(spec, g) === columnUnit(spec, i) && (a === 0 || b / a < 40);
    });
    if (home) home.push(i);
    else groups.push([i]);
  });
  return groups.length > 4 ? [groups.flat()] : groups;
}

/** Slices big enough to see; the rest become one "기타" slice. */
export function slices(spec: ChartSpec, max = 6): { name: string; value: number }[] {
  const all = spec.rows
    .flatMap((r) => (r.values[0] ? [{ name: r.label, value: r.values[0] }] : []))
    .sort((a, b) => b.value - a.value);
  if (all.length <= max) return all;
  const rest = all.slice(max - 1);
  return [
    ...all.slice(0, max - 1),
    { name: `기타 ${rest.length}개`, value: rest.reduce((sum, s) => sum + s.value, 0) },
  ];
}

const trim = (value: number, digits: number) => String(Number(value.toFixed(digits)));

/** Short for axes and marks (120만, 3.4억), full in tables and tooltips. */
export function formatNumber(value: number, unit = "", short = false): string {
  const abs = Math.abs(value);
  let text = value.toLocaleString("ko-KR", { maximumFractionDigits: abs < 1 ? 4 : 2 });
  if (short && abs >= 1e12) text = trim(value / 1e12, 1) + "조";
  else if (short && abs >= 1e8) text = trim(value / 1e8, 1) + "억";
  else if (short && abs >= 1e6) text = Math.round(value / 1e4).toLocaleString("ko-KR") + "만";
  return /^[$₩€£¥]$/.test(unit) ? text.replace(/^-?/, (sign) => sign + unit) : text + unit;
}

export interface Stat {
  label: string;
  value: string;
  change: string;
  note: string;
}

export function parseStats(code: string): { title: string; items: Stat[] } {
  const { keys, rows } = readBlock(code);
  const items = rows.map(([label = "", value = "", change = "", note = ""]) =>
    // "지난 분기 대비" in the change column is a note, not a change.
    change && !/\d/.test(change)
      ? { label, value, change: "", note: note || change }
      : { label, value, change, note },
  );
  return { title: keys.title ?? "", items: items.filter((s) => s.value) };
}

export function parseSteps(code: string): {
  title: string;
  items: { name: string; text: string }[];
} {
  const { keys } = readBlock(code);
  const items = code.split("\n").flatMap((line) => {
    if (!line.trim() || KEYS.test(line) || /^[\s|:-]+$/.test(line)) return [];
    const [name, ...text] = splitRow(line.replace(/^\s*(?:\d+[.)]|[-*])\s+/, ""));
    return name ? [{ name, text: text.join(" ") }] : [];
  });
  return { title: keys.title ?? "", items };
}

export const VISUAL_LANGS = ["chart", "stats", "steps", "mermaid", "mindmap"];

export interface Slide {
  layout: "cover" | "split" | "plain";
  title: string;
  text: string;
  /** the block drawn beside the text of a split slide */
  visual: string;
}

const FENCE = /^ {0,3}(`{3,})\s*([\w-]*)/;

/** Slides are Markdown between `---` lines; each gets a layout from what it holds. */
export function parseSlides(source: string): Slide[] {
  const pages: string[][] = [[]];
  let fence = 0;
  for (const line of source.split("\n")) {
    const mark = FENCE.exec(line);
    if (fence) {
      if (mark && !mark[2] && mark[1].length >= fence) fence = 0;
    } else if (mark) fence = mark[1].length;
    if (!fence && /^\s*-{3,}\s*$/.test(line)) pages.push([]);
    else pages.at(-1)?.push(line);
  }
  return pages
    .map((lines) => lines.join("\n").trim())
    .filter(Boolean)
    .map((page, index) => {
      const heading = /^#{1,3}\s+(.+)$/m.exec(page);
      const atTop = heading && !page.slice(0, heading.index).trim();
      const title = atTop ? heading[1].replace(/[*_`]/g, "") : "";
      const rest = (atTop ? page.slice(heading[0].length) : page).trim();
      const blocks = [
        ...rest.matchAll(
          /^(`{3,})(chart|mermaid|mindmap)\b[^\n]*\n[\s\S]*?(?:^\1\s*$|$(?![\s\S]))/gm,
        ),
      ];
      if (blocks.length === 1) {
        const visual = blocks[0][0];
        const text = rest.replace(visual, "").trim();
        if (text && !/^(`{3,}|\|)/m.test(text)) return { layout: "split", title, text, visual };
      }
      const short = rest.split("\n").filter((l) => l.trim()).length <= (index ? 1 : 3);
      const plainText = !/^(\s*[-*+]\s|\s*\d+[.)]\s|`{3}|\||>|\$\$)/m.test(rest);
      const cover = !!title && short && plainText && rest.length < 160;
      return { layout: cover ? "cover" : "plain", title, text: rest, visual: "" };
    });
}

const cell = (text: string) => text.replace(/\|/g, "\\|");
const line = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;

/** A copied answer keeps its figures as tables and lists, readable where nothing draws them. */
export function visualsAsText(source: string): string {
  return source
    .replace(
      /^(`{3,})(chart|stats|steps)[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm,
      (block, _f, kind, code) => {
        const bold = (title: string) => (title ? `**${title}**\n\n` : "");
        if (kind === "chart") {
          const spec = parseChart(code);
          if (!spec) return block;
          return (
            bold([spec.title, spec.unit && `(${spec.unit})`].filter(Boolean).join(" ")) +
            [
              line([spec.corner, ...spec.columns]),
              line(["---", ...spec.columns.map(() => "---:")]),
              ...spec.rows.map((r) => line([r.label, ...r.cells])),
            ].join("\n") +
            (spec.note ? `\n\n${spec.note}` : "")
          );
        }
        if (kind === "stats") {
          const { title, items } = parseStats(code);
          const list = items.map((s) => {
            const more = [s.change, s.note].filter(Boolean).join(", ");
            return `- **${s.label}**: ${s.value}${more ? ` (${more})` : ""}`;
          });
          return items.length ? bold(title) + list.join("\n") : block;
        }
        const { title, items } = parseSteps(code);
        const list = items.map((s, i) => `${i + 1}. **${s.name}**${s.text ? `: ${s.text}` : ""}`);
        return items.length ? bold(title) + list.join("\n") : block;
      },
    )
    .replace(
      /^(`{3,})mindmap[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm,
      (block, _f, code) => mindmapAsText(code) ?? block,
    )
    .replace(/==(?=\S)([^=\n]+?)(?<=\S)==/g, "$1");
}
