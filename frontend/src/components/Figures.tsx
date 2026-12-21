import { ChartColumn, ImageDown, Table2, Shapes } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { cleanDiagram } from "../lib/markdown";
import { BEFORE_SAVE, savePng, saveSvg } from "../lib/save";
import { mix, readTokens, useDark } from "../lib/tokens";
import {
  finishedLines,
  panels,
  parseChart,
  parseStats,
  parseSteps,
  slices,
  type ChartSpec,
} from "../lib/visual";
import { toast } from "./Feedback";

/** `open`: the block is still being written. `still`: draw at once, without motion (printing). */
export interface FigureProps {
  code: string;
  open: boolean;
  still: boolean;
}

const Drawing = () => <div className="viz viz-wait">그리는 중…</div>;

export function Raw({ code }: { code: string }) {
  return (
    <div className="code">
      <pre className="pt-4!">{code}</pre>
    </div>
  );
}

export function SaveButtons({
  box,
  title,
  fallback,
}: {
  box: RefObject<HTMLElement | null>;
  title: string;
  fallback: string;
}) {
  const save = async (run: typeof savePng | typeof saveSvg) => {
    // the drawing, not one of the icons on the buttons beside it
    const svg = box.current?.querySelector<SVGSVGElement>("svg:not(.lucide)");
    try {
      if (!svg) throw new Error("no drawing");
      svg.dispatchEvent(new Event(BEFORE_SAVE, { bubbles: true }));
      await run(svg, title, fallback);
    } catch {
      toast("그림을 저장하지 못했습니다.");
    }
  };
  return (
    <>
      <button type="button" title="PNG 그림으로 저장" onClick={() => void save(savePng)}>
        <ImageDown aria-hidden />
        PNG
      </button>
      <button type="button" title="SVG 그림으로 저장" onClick={() => void save(saveSvg)}>
        <Shapes aria-hidden />
        SVG
      </button>
    </>
  );
}

const typeHeight = (spec: ChartSpec) => {
  const rows = spec.rows.length;
  if (spec.type === "hbar") return rows * (spec.columns.length * 20 + 14) + 16;
  if (spec.type === "heatmap") return rows * 38 + 34;
  if (spec.type === "funnel") return rows * 46;
  if (spec.type === "sankey") return Math.max(240, Math.min(460, rows * 34));
  return 288;
};

function ChartCanvas({
  spec,
  panelCount,
  still,
  onFail,
}: {
  spec: ChartSpec;
  panelCount: number;
  still: boolean;
  onFail: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drawing = useRef<{ update: (s: ChartSpec) => void; dispose: () => void } | null>(null);
  const latest = useRef(spec);
  const fail = useRef(onFail);
  const [ready, setReady] = useState(false);
  const dark = useDark();

  useEffect(() => {
    let alive = true;
    void import("../lib/chartEngine")
      .then(({ drawChart }) => {
        if (!alive || !box.current) return;
        drawing.current = drawChart(box.current, latest.current, still);
        setReady(true);
      })
      .catch(() => alive && fail.current());
    return () => {
      alive = false;
      drawing.current?.dispose();
      drawing.current = null;
    };
  }, [still]);

  useEffect(() => {
    latest.current = spec;
    fail.current = onFail;
    try {
      drawing.current?.update(spec);
    } catch {
      onFail();
    }
  }, [spec, dark, onFail]);

  const height = panelCount > 1 ? panelCount * 190 : typeHeight(spec);
  return (
    <div
      ref={box}
      className={`viz-canvas${ready ? "" : " viz-wait"}`}
      style={{ "--h": `${height}px` } as CSSProperties}
      role="img"
      aria-label={`${spec.title || "차트"}. 값은 표로 볼 수 있습니다.`}
    />
  );
}

function DataTable({ spec }: { spec: ChartSpec }) {
  return (
    <div className="wide">
      <table>
        <thead>
          <tr>
            <th>{spec.corner}</th>
            {spec.columns.map((c, i) => (
              <th key={i} className={spec.rows.some((r) => r.values[i] !== null) ? "num" : ""}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spec.rows.map((r, i) => (
            <tr key={i}>
              <td>{r.label}</td>
              {r.cells.map((c, j) => (
                <td key={j} className={r.values[j] !== null ? "num" : ""}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Names and shares of a donut, shown where the drawing is too narrow to hold them. */
function Shares({ spec }: { spec: ChartSpec }) {
  const parts = slices(spec);
  const total = parts.reduce((sum, s) => sum + s.value, 0);
  return (
    <ul className="viz-legend viz-shares">
      {parts.map((s, i) => {
        const strong = !spec.highlight.length || spec.highlight.includes(s.name);
        return (
          <li key={s.name + i}>
            <i
              style={{
                background: strong ? `var(--c${spec.highlight.length ? 1 : i + 1})` : FADED,
              }}
            />
            {s.name}
            <b>{Number(((s.value / total) * 100).toFixed(1))}%</b>
          </li>
        );
      })}
    </ul>
  );
}

const FADED = "color-mix(in srgb, var(--edge) 50%, var(--bg))";
const NAMED_BY_SHAPE = [
  "donut",
  "treemap",
  "funnel",
  "heatmap",
  "waterfall",
  "box",
  "candle",
  "sankey",
];

export function Chart({ code, open, still }: FigureProps) {
  const ready = open ? finishedLines(code) : code;
  const spec = useMemo(() => parseChart(ready), [ready]);
  const [table, setTable] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fail] = useState(() => () => setFailed(true));
  const figure = useRef<HTMLElement>(null);
  if (!spec) return open ? <Drawing /> : <Raw code={code} />;

  const drawable = spec.type !== null && !failed;
  const groups = ["bar", "line", "histogram"].includes(spec.type ?? "") ? panels(spec) : [[0]];
  const byPoint = spec.type === "scatter" || spec.type === "bubble";
  const names = byPoint
    ? [...new Set(spec.rows.map((r) => r.cells[spec.type === "bubble" ? 3 : 2] ?? ""))].filter(
        Boolean,
      )
    : NAMED_BY_SHAPE.includes(spec.type ?? "") || groups.every((g) => g.length === 1)
      ? spec.columns.length > 1 && groups.length === 1 && !NAMED_BY_SHAPE.includes(spec.type ?? "")
        ? spec.columns
        : []
      : spec.columns;
  const unit = spec.type && spec.unit && !/^[$₩€£¥%]$/.test(spec.unit) ? `단위: ${spec.unit}` : "";
  return (
    <figure className="viz" ref={figure}>
      <figcaption className={spec.title || unit || drawable ? "" : "hidden"}>
        <div>
          {spec.title && <b>{spec.title}</b>}
          {unit && <small>{unit}</small>}
        </div>
        {!open && (
          <div className="viz-tools">
            {drawable && (
              <button type="button" onClick={() => setTable((v) => !v)}>
                {table ? <ChartColumn aria-hidden /> : <Table2 aria-hidden />}
                {table ? "차트" : "표"}
              </button>
            )}
            {drawable && !table && <SaveButtons box={figure} title={spec.title} fallback="차트" />}
          </div>
        )}
      </figcaption>
      {drawable && !table && names.length > 1 && (
        <ul className="viz-legend">
          {names.map((name, i) => (
            <li key={name + i}>
              <i
                style={{
                  background:
                    spec.highlight.length && !spec.highlight.includes(name)
                      ? FADED
                      : `var(--c${spec.highlight.length ? 1 : i + 1}, var(--edge))`,
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      )}
      {drawable && !table ? (
        <ChartCanvas spec={spec} panelCount={groups.length} still={still} onFail={fail} />
      ) : (
        <DataTable spec={spec} />
      )}
      {drawable && !table && spec.type === "donut" && <Shares spec={spec} />}
      {spec.note && <p className="viz-note">{spec.note}</p>}
    </figure>
  );
}

const Titled = ({ title, children }: { title: string; children: ReactNode }) => (
  <figure className="viz viz-open">
    {title && (
      <figcaption>
        <b>{title}</b>
      </figcaption>
    )}
    {children}
  </figure>
);

export function Stats({ code, open }: FigureProps) {
  const { title, items } = parseStats(open ? finishedLines(code) : code);
  if (!items.length) return open ? <Drawing /> : <Raw code={code} />;
  return (
    <Titled title={title}>
      <dl className="stats">
        {items.map((s, i) => (
          <div key={i}>
            <dt>{s.label}</dt>
            <dd>
              <b>{s.value}</b>
            </dd>
            {(s.change || s.note) && (
              <dd>
                {s.change && <em>{s.change}</em>}
                {s.note && <span>{s.note}</span>}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </Titled>
  );
}

export function StepList({ code, open }: FigureProps) {
  const { title, items } = parseSteps(code);
  if (!items.length) return open ? <Drawing /> : <Raw code={code} />;
  return (
    <Titled title={title}>
      <ol className="stages">
        {items.map((s, i) => (
          <li key={i}>
            <b>{s.name}</b>
            {s.text && <p>{s.text}</p>}
          </li>
        ))}
      </ol>
    </Titled>
  );
}

/** Mermaid keeps one global setup, so drawings wait for each other. */
let queue: Promise<unknown> = Promise.resolve();

async function drawDiagram(box: HTMLElement, id: string, code: string): Promise<string> {
  const { default: mermaid } = await import("mermaid");
  const t = readTokens(box);
  const soft = (i: number, share = 0.16) => mix(t.series[i], t.bg, share);
  const scale = Object.fromEntries(
    t.series.flatMap((c, i) => [
      [`cScale${i}`, soft(i, 0.3)],
      [`cScaleLabel${i}`, t.ink],
      [`cScaleInv${i}`, c],
      [`pie${i + 1}`, c],
      [`fillType${i}`, soft(i)],
    ]),
  );
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: "base",
    // Text as SVG text: pictures with HTML inside cannot be saved as PNG.
    htmlLabels: false,
    flowchart: { curve: "basis", nodeSpacing: 40, rankSpacing: 46, padding: 14 },
    themeVariables: {
      fontFamily: t.font,
      fontSize: "15px",
      useGradient: false,
      dropShadow: "none",
      background: t.bg,
      primaryColor: soft(0, 0.12),
      primaryBorderColor: mix(t.series[0], t.bg, 0.7),
      primaryTextColor: t.ink,
      secondaryColor: soft(1),
      secondaryBorderColor: mix(t.series[1], t.bg, 0.7),
      secondaryTextColor: t.ink,
      tertiaryColor: soft(2),
      tertiaryBorderColor: mix(t.series[2], t.bg, 0.7),
      tertiaryTextColor: t.ink,
      lineColor: t.edge,
      textColor: t.ink,
      clusterBkg: mix(t.fill, t.bg, 0.45),
      clusterBorder: t.line,
      edgeLabelBackground: t.bg,
      noteBkgColor: soft(1),
      noteBorderColor: mix(t.series[1], t.bg, 0.5),
      noteTextColor: t.ink,
      git0: soft(0, 0.5),
      gitBranchLabel0: t.ink,
      pieStrokeColor: t.bg,
      pieOuterStrokeColor: t.bg,
      ...scale,
    },
  });
  for (const source of new Set([cleanDiagram(code), code])) {
    if (await mermaid.parse(source, { suppressErrors: true })) {
      return (await mermaid.render(id, source)).svg;
    }
  }
  throw new Error("diagram");
}

export function Diagram({ code, open }: FigureProps) {
  const id = "d" + useId().replace(/\W/g, "");
  const figure = useRef<HTMLElement>(null);
  const [svg, setSvg] = useState("");
  const [failed, setFailed] = useState(false);
  const dark = useDark();
  useEffect(() => {
    if (open) return;
    let alive = true;
    queue = queue
      .then(async () => {
        if (!alive || !figure.current) return;
        const out = await drawDiagram(figure.current, id, code);
        if (alive) setSvg(out);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [code, open, id, dark]);
  if (failed) return <Raw code={code} />;
  const title = /^\s*title:?\s+(.+)$/m.exec(code)?.[1] ?? "";
  return (
    <figure className="viz" ref={figure}>
      {svg ? (
        <>
          <div className="viz-tools">
            <SaveButtons box={figure} title={title} fallback="흐름도" />
          </div>
          {/* Mermaid's strict mode has already removed scripts, links and HTML. */}
          <div className="viz-diagram" dangerouslySetInnerHTML={{ __html: svg }} />
        </>
      ) : (
        <div className="viz-wait">그리는 중…</div>
      )}
    </figure>
  );
}
