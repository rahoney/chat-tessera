/**
 * Mind maps: a Markdown outline read into a tree, and laid out so that no two boxes and no box and line
 * meet. Every place is worked out here from the measured size of each box; drawing only follows it.
 */

export const MIND_LAYOUTS = ["both", "right", "down", "radial"] as const;
export type MindLayout = (typeof MIND_LAYOUTS)[number];

export const LAYOUT_NAMES: Record<MindLayout, string> = {
  both: "양쪽",
  right: "오른쪽",
  down: "아래로",
  radial: "방사형",
};

const LAYOUT_ALIAS: Record<string, MindLayout> = {
  both: "both",
  center: "both",
  양쪽: "both",
  가운데: "both",
  right: "right",
  tree: "right",
  오른쪽: "right",
  down: "down",
  org: "down",
  orgchart: "down",
  vertical: "down",
  아래: "down",
  아래로: "down",
  조직도: "down",
  radial: "radial",
  circle: "radial",
  방사: "radial",
  방사형: "radial",
};

export interface MindNode {
  /** where it stands: "0" is the centre, "0.2.1" the second child's first child */
  id: string;
  text: string;
  children: MindNode[];
}

export interface MindSpec {
  layout: MindLayout;
  /** whether the block named its layout, or it was chosen here */
  asked: boolean;
  root: MindNode | null;
}

const clean = (text: string) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|`|~~|==)/g, "")
    .replace(/^\[[ xX]\]\s+/, "")
    .trim();

/**
 * `# centre`, then a list; `##` headings may stand for the first branches. Without a heading, one
 * top-level item becomes the centre, and several hang from the block's `title:` or an empty centre.
 */
export function parseMindmap(code: string): MindSpec {
  let layout: MindLayout | undefined;
  let title = "";
  let root: MindNode | null = null;
  const tops: MindNode[] = [];
  // Open items, deepest last: each with the indent its line had and the depth it stands at.
  let open: { indent: number; depth: number; node: MindNode }[] = [];
  let base = 0; // depth of the last heading

  const attach = (node: MindNode, depth: number) => {
    const parent = open.findLast((o) => o.depth < depth)?.node;
    (parent ? parent.children : tops).push(node);
  };

  for (const raw of code.split("\n")) {
    if (!raw.trim() || /^\s*```/.test(raw)) continue;
    const key = /^\s*(layout|title|type)\s*:\s*(.*?)\s*$/i.exec(raw);
    if (key && !root && !tops.length && !open.length) {
      const name = key[1].toLowerCase();
      if (name === "title") title = clean(key[2]);
      else layout ??= LAYOUT_ALIAS[key[2].toLowerCase().replace(/[\s_-]/g, "")];
      continue;
    }
    const heading = /^\s*(#{1,6})\s+(.*)$/.exec(raw);
    if (heading) {
      const text = clean(heading[2]);
      if (!text) continue;
      const level = heading[1].length;
      if (level === 1 && !root && !tops.length) {
        root = { id: "", text, children: [] };
        open = [{ indent: -1, depth: 0, node: root }];
        base = 0;
        continue;
      }
      const depth = Math.max(1, level - 1);
      const node = { id: "", text, children: [] };
      open = open.filter((o) => o.depth < depth && o.indent < 0);
      attach(node, depth);
      open.push({ indent: -1, depth, node });
      base = depth;
      continue;
    }
    const item = /^(\s*)(?:[-*+•]|\d+[.)])\s+(.*)$/.exec(raw) ?? /^(\s+)(\S.*)$/.exec(raw);
    const text = clean(item ? item[2] : raw);
    if (!text) continue;
    const indent = item ? item[1].replace(/\t/g, "    ").length : 0;
    // Items nest by indent alone, however many spaces a level takes.
    const lists = open.filter((o) => o.indent >= 0);
    const holder = lists.findLast((o) => o.indent < indent);
    const depth = holder ? holder.depth + 1 : base + 1;
    const node = { id: "", text, children: [] };
    open = open.filter((o) => o.depth < depth && (o.indent < indent || o.indent < 0));
    attach(node, depth);
    open.push({ indent, depth, node });
  }

  if (!root) {
    if (tops.length === 1 && !title) root = tops[0];
    else if (tops.length) root = { id: "", text: title || "주제", children: tops };
  } else if (tops.length) root.children.unshift(...tops);
  if (root) number(root, "0");
  const asked = layout !== undefined;
  return { layout: layout ?? "both", asked, root };
}

function number(node: MindNode, id: string) {
  node.id = id;
  node.children.forEach((c, i) => number(c, `${id}.${i}`));
}

/** The outline again as plain Markdown, for copying where nothing draws it. */
export function mindmapAsText(code: string): string | null {
  const { root } = parseMindmap(code);
  if (!root) return null;
  const lines = [`**${root.text}**`, ""];
  const walk = (n: MindNode, depth: number) =>
    n.children.forEach((c) => {
      lines.push(`${"  ".repeat(depth)}- ${c.text}`);
      walk(c, depth + 1);
    });
  walk(root, 0);
  return lines.join("\n");
}

/* ---------------------------------------------------------------- layout */

/** Three kinds of box: the centre, the first branches, and everything further out. */
export type BoxKind = 0 | 1 | 2;
export const kindOf = (depth: number): BoxKind => (depth > 1 ? 2 : (depth as BoxKind));

export const TYPE: Record<
  BoxKind,
  { size: number; weight: number; line: number; px: number; py: number }
> = {
  0: { size: 17, weight: 700, line: 24, px: 18, py: 10 },
  1: { size: 15, weight: 650, line: 21, px: 12, py: 7 },
  2: { size: 14, weight: 450, line: 20, px: 10, py: 5 },
};

/** Width of `text` in pixels, in the type of that kind of box. */
export type Measure = (text: string, kind: BoxKind) => number;

export interface PlacedNode {
  id: string;
  lines: string[];
  /** measured width of each line, which the drawing holds it to in any font */
  widths: number[];
  depth: number;
  /** which first branch it belongs to, -1 for the centre: picks its colour */
  branch: number;
  /** centre of the box */
  x: number;
  y: number;
  w: number;
  h: number;
  /** children it has, shown or not */
  kids: number;
  /** all that is hidden under it while it is folded */
  hidden: number;
  /** the side its children grow towards: where a fold mark goes */
  out: { x: number; y: number };
}

export interface PlacedEdge {
  id: string;
  d: string;
  depth: number;
  branch: number;
}

export interface MindPicture {
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  width: number;
  height: number;
}

/** Longest line of a box, before it wraps. */
const WRAP: Record<MindLayout, number> = { both: 210, right: 230, down: 132, radial: 150 };
const MARGIN = 16;

/** Lines of at most `max` pixels: whole words where they fit, otherwise broken inside the word. */
export function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (width(next) <= max) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const char of word) {
      if (line && width(line + char) > max) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

interface Box {
  node: MindNode;
  depth: number;
  branch: number;
  lines: string[];
  widths: number[];
  w: number;
  h: number;
  kids: Box[];
  /** children it has, folded or not */
  count: number;
  hidden: number;
  x: number;
  y: number;
  /** height of the band its subtree takes (sideways layouts) or width (downwards) */
  span: number;
}

const descendants = (n: MindNode): number =>
  n.children.reduce((sum, c) => sum + 1 + descendants(c), 0);

function boxes(
  root: MindNode,
  layout: MindLayout,
  measure: Measure,
  folded: ReadonlySet<string>,
): Box {
  const make = (node: MindNode, depth: number, branch: number): Box => {
    const kind = kindOf(depth);
    const t = TYPE[kind];
    const lines = wrap(node.text, depth ? WRAP[layout] : Math.max(WRAP[layout], 200), (s) =>
      measure(s, kind),
    );
    const widths = lines.map((l) => measure(l, kind));
    const text = Math.max(...widths);
    const shut = folded.has(node.id) && depth > 0;
    return {
      node,
      depth,
      branch,
      lines,
      widths,
      // a little room for the type the picture is saved in, which may run wider
      w: Math.ceil(text + t.px * 2 + 4),
      h: lines.length * t.line + t.py * 2,
      kids: shut ? [] : node.children.map((c, i) => make(c, depth + 1, depth ? branch : i)),
      count: node.children.length,
      hidden: shut ? descendants(node) : 0,
      x: 0,
      y: 0,
      span: 0,
    };
  };
  return make(root, 0, -1);
}

/* Sideways: each subtree takes a band of its own, so nothing in one band can meet another. */

const GAP_X = 44;
const gapY = (depth: number) => (depth <= 1 ? 16 : 8);

function band(b: Box): number {
  const inner =
    b.kids.reduce((sum, k) => sum + band(k), 0) +
    Math.max(0, b.kids.length - 1) * gapY(b.depth + 1);
  b.span = Math.max(b.h, inner);
  return b.span;
}

/** Lays `kids` out from the edge `x` towards `side`, centred on `y`. */
function sideways(kids: Box[], x: number, y: number, side: 1 | -1) {
  const total =
    kids.reduce((sum, k) => sum + k.span, 0) +
    Math.max(0, kids.length - 1) * gapY(kids[0]?.depth ?? 1);
  let top = y - total / 2;
  for (const k of kids) {
    k.x = x + (side * k.w) / 2;
    k.y = top + k.span / 2;
    sideways(k.kids, x + side * (k.w + GAP_X), k.y, side);
    top += k.span + gapY(k.depth);
  }
}

/** Splits the first branches into two sides of about the same height, keeping their order. */
function halves(kids: Box[]): [Box[], Box[]] {
  if (kids.length < 2) return [kids, []];
  const total = kids.reduce((sum, k) => sum + k.span, 0);
  let sum = 0;
  let cut = 0;
  let best = Infinity;
  for (let i = 1; i < kids.length; i++) {
    sum += kids[i - 1].span;
    const diff = Math.abs(total - 2 * sum);
    if (diff < best) [best, cut] = [diff, i];
  }
  return [kids.slice(0, cut), kids.slice(cut)];
}

/*
 * Downwards: an organisation chart. The first branches stand in a row under the centre; under each,
 * the rest of its branch is an indented column, as in a file tree, so the chart stays narrow.
 */

const GAP_DOWN = 34;
const GAP_ACROSS = 18;
const INDENT = 18;

const stacked = (b: Box) => b.depth >= 1 && b.kids.length > 0;

function width(b: Box): number {
  if (!b.kids.length) b.span = b.w;
  else if (stacked(b)) b.span = Math.max(b.w, INDENT + Math.max(...b.kids.map(width)));
  else {
    const row = b.kids.reduce((sum, k) => sum + width(k), 0) + (b.kids.length - 1) * GAP_ACROSS;
    b.span = Math.max(b.w, row);
  }
  return b.span;
}

/** Places a box at its left edge and top, its branch below it; gives back where the branch ends. */
function column(b: Box, left: number, top: number): number {
  b.x = left + b.w / 2;
  b.y = top + b.h / 2;
  let y = top + b.h;
  for (const k of b.kids) y = column(k, left + INDENT, y + 8);
  return y;
}

function downwards(b: Box, left: number, top: number) {
  b.y = top + b.h / 2;
  if (!b.kids.length) {
    b.x = left + b.span / 2;
    return;
  }
  if (stacked(b)) {
    column(b, left, top);
    return;
  }
  const row = b.kids.reduce((sum, k) => sum + k.span, 0) + (b.kids.length - 1) * GAP_ACROSS;
  let x = left + (b.span - row) / 2;
  for (const k of b.kids) {
    downwards(k, x, top + b.h + GAP_DOWN);
    x += k.span + GAP_ACROSS;
  }
  // over the middle of its children, as far as its own box allows
  const middle = (b.kids[0].x + b.kids.at(-1)!.x) / 2;
  b.x = Math.min(left + b.span - b.w / 2, Math.max(left + b.w / 2, middle));
}

/* Radial: rings far enough apart, and wide enough, that the boxes on them cannot touch. */

function radial(root: Box) {
  const rings: Box[][] = [];
  const leaves = (b: Box): number =>
    b.kids.length ? b.kids.reduce((sum, k) => sum + leaves(k), 0) : 1;
  const angles = new Map<Box, number>();
  const place = (b: Box, from: number, to: number) => {
    angles.set(b, (from + to) / 2);
    (rings[b.depth] ??= []).push(b);
    const all = leaves(b);
    let at = from;
    for (const k of b.kids) {
      const share = ((to - from) * leaves(k)) / all;
      place(k, at, at + share);
      at += share;
    }
  };
  // start at the top and go round clockwise
  place(root, -Math.PI / 2, (Math.PI * 3) / 2);
  const reach = (b: Box) => Math.hypot(b.w, b.h) / 2;
  const radii = [0];
  for (let d = 1; d < rings.length; d++) {
    const ring = rings[d];
    let r = radii[d - 1] + Math.max(...rings[d - 1].map(reach)) + Math.max(...ring.map(reach)) + 26;
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      if (a === b) break;
      let step = Math.abs(angles.get(b)! - angles.get(a)!);
      if (i === ring.length - 1) step = Math.PI * 2 - step;
      step = Math.min(step, Math.PI * 2 - step);
      // the chord between neighbours must hold both boxes
      const need = reach(a) + reach(b) + 6;
      if (step > 0 && step < Math.PI) r = Math.max(r, need / (2 * Math.sin(step / 2)));
    }
    radii.push(r);
  }
  for (const [b, angle] of angles) {
    b.x = radii[b.depth] * Math.cos(angle);
    b.y = radii[b.depth] * Math.sin(angle);
  }
  return { angles, radii };
}

/* ---------------------------------------------------------------- the whole picture */

const f = (n: number) => Math.round(n * 10) / 10;

export function layoutMindmap(
  root: MindNode,
  layout: MindLayout,
  measure: Measure,
  folded: ReadonlySet<string> = new Set(),
): MindPicture {
  const top = boxes(root, layout, measure, folded);
  const all: Box[] = [];
  const collect = (b: Box) => {
    all.push(b);
    b.kids.forEach(collect);
  };
  collect(top);

  // Places first.
  let angles = new Map<Box, number>();
  let radii: number[] = [];
  const sideOf = new Map<Box, 1 | -1>();
  if (layout === "both" || layout === "right") {
    band(top);
    const [right, left] = layout === "both" ? halves(top.kids) : [top.kids, []];
    sideways(right, top.w / 2 + GAP_X, 0, 1);
    sideways(left, -top.w / 2 - GAP_X, 0, -1);
    const mark = (b: Box, side: 1 | -1) => {
      sideOf.set(b, side);
      b.kids.forEach((k) => mark(k, side));
    };
    right.forEach((k) => mark(k, 1));
    left.forEach((k) => mark(k, -1));
  } else if (layout === "down") {
    width(top);
    downwards(top, 0, 0);
  } else {
    ({ angles, radii } = radial(top));
  }

  // Then everything moved so the picture starts at the margin.
  const minX = Math.min(...all.map((b) => b.x - b.w / 2)) - MARGIN;
  const minY = Math.min(...all.map((b) => b.y - b.h / 2)) - MARGIN;
  const maxX = Math.max(...all.map((b) => b.x + b.w / 2)) + MARGIN;
  const maxY = Math.max(...all.map((b) => b.y + b.h / 2)) + MARGIN;
  for (const b of all) {
    b.x -= minX;
    b.y -= minY;
  }

  // Then the lines, from the edge of one box to the edge of the next.
  const edges: PlacedEdge[] = [];
  const outs = new Map<Box, { x: number; y: number }>();
  const link = (b: Box, d: string) =>
    edges.push({ id: b.node.id, d, depth: b.depth, branch: b.branch });
  const curve = (x1: number, y1: number, x2: number, y2: number) => {
    const m = (x1 + x2) / 2;
    return `M${f(x1)} ${f(y1)}C${f(m)} ${f(y1)} ${f(m)} ${f(y2)} ${f(x2)} ${f(y2)}`;
  };

  if (layout === "both" || layout === "right") {
    for (const b of all) {
      const side = sideOf.get(b) ?? 1;
      outs.set(b, { x: b.x + (side * b.w) / 2, y: b.y });
      for (const k of b.kids) {
        const s = b === top ? (sideOf.get(k) ?? 1) : side;
        link(k, curve(b.x + (s * b.w) / 2, b.y, k.x - (s * k.w) / 2, k.y));
      }
    }
  } else if (layout === "down") {
    for (const b of all) {
      const bottom = b.y + b.h / 2;
      outs.set(b, { x: b.x, y: bottom });
      if (!b.kids.length) continue;
      if (stacked(b)) {
        const x = b.x - b.w / 2 + INDENT / 2;
        for (const k of b.kids) {
          const left = k.x - k.w / 2;
          link(
            k,
            `M${f(x)} ${f(bottom)}V${f(k.y - 6)}Q${f(x)} ${f(k.y)} ${f(x + 6)} ${f(k.y)}H${f(left)}`,
          );
        }
        continue;
      }
      const mid = bottom + GAP_DOWN / 2;
      for (const k of b.kids) {
        const kt = k.y - k.h / 2;
        if (Math.abs(k.x - b.x) < 1) {
          link(k, `M${f(b.x)} ${f(bottom)}V${f(kt)}`);
          continue;
        }
        const turn = Math.min(8, Math.abs(k.x - b.x) / 2);
        const dir = Math.sign(k.x - b.x);
        link(
          k,
          `M${f(b.x)} ${f(bottom)}V${f(mid - turn)}Q${f(b.x)} ${f(mid)} ${f(b.x + dir * turn)} ${f(mid)}` +
            `H${f(k.x - dir * turn)}Q${f(k.x)} ${f(mid)} ${f(k.x)} ${f(mid + turn)}V${f(kt)}`,
        );
      }
    }
  } else {
    const polar = (angle: number, r: number) => [
      r * Math.cos(angle) - minX,
      r * Math.sin(angle) - minY,
    ];
    for (const b of all) {
      const a = angles.get(b)!;
      const [ox, oy] = polar(a, radii[b.depth] + Math.hypot(b.w, b.h) / 2);
      outs.set(b, b.depth ? { x: ox, y: oy } : { x: b.x, y: b.y + b.h / 2 });
      for (const k of b.kids) {
        const mid = (radii[b.depth] + radii[k.depth]) / 2;
        const [c1x, c1y] = b.depth ? polar(a, mid) : polar(angles.get(k)!, radii[k.depth] / 3);
        const [c2x, c2y] = polar(angles.get(k)!, mid);
        link(k, `M${f(b.x)} ${f(b.y)}C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(k.x)} ${f(k.y)}`);
      }
    }
  }

  return {
    nodes: all.map((b) => {
      const out = outs.get(b)!;
      return {
        id: b.node.id,
        lines: b.lines,
        widths: b.widths.map(f),
        depth: b.depth,
        branch: b.branch,
        x: f(b.x),
        y: f(b.y),
        w: b.w,
        h: b.h,
        kids: b.count,
        hidden: b.hidden,
        out: { x: f(out.x), y: f(out.y) },
      };
    }),
    edges,
    width: Math.ceil(maxX - minX),
    height: Math.ceil(maxY - minY),
  };
}
