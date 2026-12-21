import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  LAYOUT_NAMES,
  MIND_LAYOUTS,
  TYPE,
  kindOf,
  layoutMindmap,
  parseMindmap,
  type BoxKind,
  type MindLayout,
  type PlacedNode,
} from "../lib/mindmap";
import { mix, readTokens, useDark, type Tokens } from "../lib/tokens";
import { finishedLines } from "../lib/visual";
import { Raw, SaveButtons, type FigureProps } from "./Figures";

/** Text widths from the browser, in the type the picture is drawn in. */
function measurer(font: string) {
  const pen = document.createElement("canvas").getContext("2d");
  const known = new Map<string, number>();
  return (text: string, kind: BoxKind) => {
    const key = kind + text;
    let width = known.get(key);
    if (width === undefined) {
      const t = TYPE[kind];
      if (pen) pen.font = `${t.weight} ${t.size}px ${font}`;
      width = pen ? pen.measureText(text).width : text.length * t.size;
      known.set(key, width);
    }
    return width;
  };
}

/** Width the drawing may take, followed as the answer narrows or widens. */
function useWidth(box: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // it reports the first size as soon as it starts watching
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, [box]);
  return width;
}

/** Fonts arriving after the first drawing change every width: measure again then. */
function useFontsReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void document.fonts?.ready.then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

/** Pictures this much narrower than they would be stay readable; wider ones scroll sideways. */
const SMALLEST = 0.72;

export function MindMap({ code, open }: FigureProps) {
  const ready = open ? finishedLines(code) : code;
  const spec = useMemo(() => parseMindmap(ready), [ready]);
  const [chosen, setChosen] = useState<MindLayout | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const figure = useRef<HTMLElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  const dark = useDark();
  const fonts = useFontsReady();
  const room = useWidth(drawing);
  const [tokens, setTokens] = useState<Tokens | null>(null);

  useLayoutEffect(() => {
    if (figure.current) setTokens(readTokens(figure.current));
  }, [dark]);

  const layout = chosen ?? spec.layout;
  const measure = useMemo(
    () => (tokens ? measurer(tokens.font) : null),
    // the fonts' arrival changes what the same font measures
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tokens, fonts],
  );
  const picture = useMemo(
    () => (spec.root && measure ? layoutMindmap(spec.root, layout, measure, folded) : null),
    [spec, layout, measure, folded],
  );

  if (!spec.root) {
    return open ? <div className="viz viz-wait">그리는 중…</div> : <Raw code={code} />;
  }

  const toggle = (id: string) =>
    setFolded((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const scale = picture && room ? Math.min(1, Math.max(SMALLEST, room / picture.width)) : 1;

  return (
    <figure className="viz viz-mind" ref={figure}>
      {!open && (
        <div className="viz-tools">
          <span className="mind-shapes" role="group" aria-label="모양">
            {MIND_LAYOUTS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === layout}
                onClick={() => setChosen(l)}
              >
                {LAYOUT_NAMES[l]}
              </button>
            ))}
          </span>
          <SaveButtons box={drawing} title={spec.root.text} fallback="마인드맵" />
        </div>
      )}
      <div className="mind-drawing" ref={drawing}>
        {picture && tokens && (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${picture.width} ${picture.height}`}
            width={Math.round(picture.width * scale)}
            height={Math.round(picture.height * scale)}
            fontFamily={tokens.font}
            role="group"
            aria-label={`마인드맵: ${spec.root.text}`}
          >
            <g fill="none" strokeLinecap="round">
              {picture.edges.map((e) => (
                <path
                  key={e.id}
                  d={e.d}
                  stroke={mix(branchColor(tokens, e.branch), tokens.bg, e.depth > 1 ? 0.5 : 0.75)}
                  strokeWidth={e.depth > 1 ? 1.5 : 2.4}
                />
              ))}
            </g>
            {picture.nodes.map((n) => (
              <Node
                key={n.id}
                node={n}
                tokens={tokens}
                onToggle={open || !n.kids || !n.depth ? undefined : () => toggle(n.id)}
              />
            ))}
          </svg>
        )}
      </div>
    </figure>
  );
}

const branchColor = (t: Tokens, branch: number) =>
  branch < 0 ? t.edge : t.series[branch % t.series.length] || t.edge;

function Node({
  node: n,
  tokens: t,
  onToggle,
}: {
  node: PlacedNode;
  tokens: Tokens;
  onToggle?: () => void;
}) {
  const kind = kindOf(n.depth);
  const type = TYPE[kind];
  const colour = branchColor(t, n.branch);
  const [fill, stroke, ink] =
    kind === 0
      ? [t.ink, t.ink, t.bg]
      : kind === 1
        ? [mix(colour, t.bg, 0.14), mix(colour, t.bg, 0.5), mix(colour, t.ink, 0.62)]
        : [t.bg, mix(colour, t.bg, 0.4), t.ink];
  const [left, top] = [n.x - n.w / 2, n.y - n.h / 2];
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onToggle?.();
    }
  };
  // the mark for a folded branch sits just past the box, where its lines would leave
  const dx = n.out.x - n.x;
  const dy = n.out.y - n.y;
  const away = Math.hypot(dx, dy) || 1;
  const mark = { x: n.out.x + (dx / away) * 12, y: n.out.y + (dy / away) * 12 };
  return (
    <g
      className={onToggle ? "mind-node" : undefined}
      role={onToggle ? "button" : undefined}
      tabIndex={onToggle ? 0 : undefined}
      aria-expanded={onToggle ? !n.hidden : undefined}
      aria-label={onToggle ? `${n.lines.join(" ")}, ${n.hidden ? "펼치기" : "접기"}` : undefined}
      onClick={onToggle}
      onKeyDown={onToggle ? keys : undefined}
    >
      <rect
        x={left}
        y={top}
        width={n.w}
        height={n.h}
        rx={kind === 0 ? Math.min(n.h / 2, 20) : kind === 1 ? 9 : 7}
        fill={fill}
        stroke={stroke}
        strokeWidth={kind === 2 ? 1 : 1.4}
      />
      <text
        x={n.x}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={type.size}
        fontWeight={type.weight}
        fill={ink}
      >
        {n.lines.map((line, i) => (
          <tspan
            key={i}
            x={n.x}
            y={top + type.py + type.line * (i + 0.5)}
            // A saved picture may stand in another font: it is held to the width the box was made for.
            textLength={n.widths[i]}
            lengthAdjust="spacingAndGlyphs"
          >
            {line}
          </tspan>
        ))}
      </text>
      {n.hidden > 0 && (
        <g>
          <circle cx={mark.x} cy={mark.y} r={10} fill={t.bg} stroke={stroke} strokeWidth={1.4} />
          <text
            x={mark.x}
            y={mark.y}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={11}
            fontWeight={700}
            fill={mix(colour, t.ink, 0.7)}
          >
            {n.hidden > 99 ? "99+" : n.hidden}
          </text>
        </g>
      )}
    </g>
  );
}
