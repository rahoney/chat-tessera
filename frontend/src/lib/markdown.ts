/** Small additions to Markdown: callouts, ==highlights==, number columns and formulas. */

interface Node {
  type: string;
  value?: string;
  tagName?: string;
  children?: Node[];
  properties?: Record<string, unknown>;
  data?: Record<string, unknown>;
}

const CALLOUT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n?/i;

/** `> [!TIP]` quotes become callouts and `==text==` becomes a highlight. */
export function remarkAccents() {
  const walk = (node: Node) => {
    if (node.type === "blockquote") {
      const first = node.children?.[0]?.children?.[0];
      const mark = first?.type === "text" ? CALLOUT.exec(first.value ?? "") : null;
      if (first && mark) {
        first.value = first.value?.slice(mark[0].length);
        node.data = {
          hName: "aside",
          hProperties: { className: ["callout"], dataKind: mark[1].toLowerCase() },
        };
      }
    }
    if (!node.children) return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== "text" || !child.value?.includes("==")) {
        walk(child);
        return [child];
      }
      return child.value
        .split(/==(?=\S)([^=\n]+?)(?<=\S)==/)
        .map((value, i): Node =>
          i % 2
            ? { type: "emphasis", data: { hName: "mark" }, children: [{ type: "text", value }] }
            : { type: "text", value },
        );
    });
  };
  return walk;
}

const textOf = (node: Node): string => node.value ?? (node.children ?? []).map(textOf).join("");
const NUMBER = /^[-−+±▲▼△▽~약≈<>≤≥\s]*[$₩€£¥]?\s*[-−+]?\d[\d,.]*\s*[^\d\s]{0,6}$/;

/** Columns that hold only numbers are right-aligned, so their digits line up. */
export function rehypeNumberColumns() {
  const all = (node: Node, tag: string): Node[] =>
    (node.children ?? []).flatMap((c) => (c.tagName === tag ? [c] : all(c, tag)));
  const cells = (row: Node) =>
    (row.children ?? []).filter((c) => c.tagName === "td" || c.tagName === "th");
  return (tree: Node) => {
    for (const table of all(tree, "table")) {
      const rows = all(table, "tr").map(cells);
      const body = rows.slice(1);
      rows[0]?.forEach((_, i) => {
        const texts = body.map((r) => (r[i] ? textOf(r[i]).trim() : ""));
        const filled = texts.filter((t) => t && !/^[-–—]$/.test(t));
        if (!filled.length || !filled.every((t) => NUMBER.test(t))) return;
        for (const row of rows) {
          if (row[i]) row[i].properties = { ...row[i].properties, className: ["num"] };
        }
      });
    }
  };
}

/**
 * Bring the ways models write formulas to the `$$` form. Code is left alone, and so are prices:
 * `$5 and $10` is not a formula.
 */
export function normalizeMath(text: string): string {
  if (!/\\[([]|\$/.test(text)) return text;
  return text
    .split(/((?:^|\n) {0,3}(`{3,})[\s\S]*?(?:\n {0,3}\2`*[ \t]*(?=\n|$)|$)|`[^`\n]+`)/)
    .map((part, i) => {
      if (i % 3 === 2) return ""; // the fence itself, already in the part before
      if (i % 3 === 1 || !part) return part;
      return part
        .replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => `\n$$\n${m.trim()}\n$$\n`)
        .replace(/^[ \t]*\$\$([^$\n]+)\$\$[ \t]*$/gm, (_, m: string) => `$$\n${m.trim()}\n$$`)
        .replace(/\\\((.+?)\\\)/g, (_, m: string) => `$$${m.trim()}$$`)
        .replace(
          /(?<![\\$\w])\$(?![\s\d$])([a-zA-Z]|[^$\n]*[\\^_=+][^$\n]*?)(?<!\s)\$(?![\w$])/g,
          (_, m: string) => `$$${m}$$`,
        );
    })
    .join("");
}

/** Labels that Mermaid cannot read unless they are quoted. */
const RISKY = /[()[\]{}:;,%&#/<>'"~가-힣]/;
const quote = (label: string) => `"${label.trim().replace(/^"|"$/g, "").replace(/"/g, "'")}"`;

// Double marks first, so that `A([x])` is not read as `A(` with `[x]` inside.
const SHAPES = [
  ["([", "])"],
  ["[[", "]]"],
  ["[(", ")]"],
  ["((", "))"],
  ["{{", "}}"],
  ["[", "]"],
  ["(", ")"],
  ["{", "}"],
];
const literal = (marks: string) => [...marks].map((c) => "\\" + c).join("");
const NODE = new RegExp(
  "(\\b[\\w-]+)(?:" +
    SHAPES.map(([open, close]) => literal(open) + "(.+?)" + literal(close)).join("|") +
    ")(?=\\s*(?:$|[-=<&;~.]))",
  "g",
);

/** Fix the slips models make in flowcharts, and drop colours so that the app's own are used. */
export function cleanDiagram(source: string): string {
  const code = source
    .replace(/%%\{[\s\S]*?\}%%/g, "")
    .replace(/[“”]/g, '"')
    .trim();
  if (!/^(flowchart|graph)\b/.test(code)) return code;
  return code
    .replace(/"[^"]*"/g, (s) => s.replace(/\n\s*/g, "<br/>"))
    .split("\n")
    .filter((l) => !/^\s*(classDef|class|style|linkStyle)\s/.test(l))
    .map((l) => {
      const group = /^(\s*subgraph\s+)([^["\n]+)$/.exec(l);
      if (group && RISKY.test(group[2])) return `${group[1]}${quote(group[2])}`;
      return l
        .replace(/:::[\w-]+/g, "")
        .replace(/\|([^|"\n]+)\|/g, (m, s: string) => (RISKY.test(s) ? `|${quote(s)}|` : m))
        .replace(NODE, (m: string, id: string, ...found: (string | undefined)[]) => {
          const at = SHAPES.findIndex((_, i) => found[i] !== undefined);
          const label = found[at] ?? "";
          if (/^".*"$/.test(label) || /^[/\\]/.test(label) || !RISKY.test(label)) return m;
          return id + SHAPES[at][0] + quote(label) + SHAPES[at][1];
        });
    })
    .join("\n");
}
