import { Check, Copy, Info, Lightbulb, OctagonAlert, TriangleAlert } from "lucide-react";
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkCjkFriendly from "remark-cjk-friendly";
import remarkGfm from "remark-gfm";
import { normalizeMath, rehypeNumberColumns, remarkAccents } from "../lib/markdown";
import { VISUAL_LANGS } from "../lib/visual";
import { Chart, Diagram, Raw, Stats, StepList, type FigureProps } from "./Figures";
import { Guard } from "./Guard";
import { MindMap } from "./MindMap";
import { useCopy } from "./useCopy";

/** Where in the text the block still being written ends, or -1; and whether to draw without motion. */
const Writing = createContext({ end: -1, still: false });

const FIGURES: Record<string, ComponentType<FigureProps>> = {
  chart: Chart,
  stats: Stats,
  steps: StepList,
  mermaid: Diagram,
  mindmap: MindMap,
};

const textOf = (node: ReactNode): string => {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  return node && typeof node === "object" && "props" in node
    ? textOf((node as ReactElement<{ children?: ReactNode }>).props.children)
    : "";
};

function CodeBlock({ children, end }: ComponentProps<"pre"> & { end: number }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, copy] = useCopy();
  const writing = useContext(Writing);
  const className = (children as ReactElement<{ className?: string }> | undefined)?.props
    ?.className;
  const language = /language-(\S+)/.exec(className ?? "")?.[1] ?? "코드";
  const Figure = FIGURES[language];
  if (Figure) {
    const code = textOf(children).replace(/\n$/, "");
    return (
      <Guard source={code} fallback={<Raw code={code} />}>
        <Figure code={code} open={writing.end >= 0 && end >= writing.end} still={writing.still} />
      </Guard>
    );
  }
  return (
    <div className="code">
      <header>
        {language}
        <button type="button" onClick={() => void copy(ref.current?.textContent ?? "")}>
          {copied ? <Check /> : <Copy />}
          {copied ? "복사됨" : "복사"}
        </button>
      </header>
      <pre ref={ref} tabIndex={0}>
        {children}
      </pre>
    </div>
  );
}

const CALLOUTS = {
  note: ["참고", Info],
  tip: ["도움말", Lightbulb],
  important: ["핵심", Info],
  warning: ["주의", TriangleAlert],
  caution: ["위험", OctagonAlert],
} as const;

const components: Components = {
  pre: ({ children, node }) => (
    <CodeBlock end={node?.position?.end.offset ?? 0}>{children}</CodeBlock>
  ),
  table: ({ children }) => (
    <div className="wide">
      <table>{children}</table>
    </div>
  ),
  aside: ({ children, node }) => {
    const kind = String(node?.properties.dataKind) as keyof typeof CALLOUTS;
    const [label, Icon] = CALLOUTS[kind] ?? CALLOUTS.note;
    return (
      <aside className="callout" data-kind={kind}>
        <b>
          <Icon aria-hidden />
          {label}
        </b>
        <div>{children}</div>
      </aside>
    );
  },
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
};

type Plugins = NonNullable<Options["remarkPlugins"]>;
type MathPlugins = { remark: Plugins; rehype: Plugins };
let mathPlugins: MathPlugins | undefined;

async function loadMath(): Promise<MathPlugins> {
  const [math, katex] = await Promise.all([
    import("remark-math"),
    import("rehype-katex"),
    import("katex/dist/katex.min.css"),
  ]);
  return (mathPlugins ??= {
    remark: [[math.default, { singleDollarTextMath: false }]],
    rehype: [[katex.default, { throwOnError: false, strict: "ignore", errorColor: "var(--bad)" }]],
  });
}

/** Formula support is downloaded with the first formula. */
function useMath(wanted: boolean): MathPlugins | undefined {
  const [plugins, setPlugins] = useState(mathPlugins);
  useEffect(() => {
    if (!wanted || plugins) return;
    let alive = true;
    loadMath().then(
      (p) => alive && setPlugins(p),
      () => undefined, // the formula stays readable as text
    );
    return () => {
      alive = false;
    };
  }, [wanted, plugins]);
  return wanted ? plugins : undefined;
}

// One ~ is a range here ("5~7일"), so only ~~text~~ is struck out.
const remark: Plugins = [[remarkGfm, { singleTilde: false }], remarkCjkFriendly, remarkAccents];
const rehype: Plugins = [
  [rehypeHighlight, { detect: false, plainText: VISUAL_LANGS }],
  rehypeNumberColumns,
];

const Markdown = memo(function Markdown({
  text,
  live = false,
  still = false,
}: {
  text: string;
  /** more text is still coming */
  live?: boolean;
  still?: boolean;
}) {
  const source = useMemo(() => normalizeMath(text), [text]);
  const math = useMath(source.includes("$$"));
  const writing = useMemo(
    () => ({
      end: live && !/\n\s*`{3,}\s*$/.test(source) ? source.trimEnd().length : -1,
      still,
    }),
    [live, source, still],
  );
  return (
    <div className="markdown">
      <Writing value={writing}>
        <ReactMarkdown
          remarkPlugins={math ? [...remark, ...math.remark] : remark}
          rehypePlugins={math ? [...math.rehype, ...rehype] : rehype}
          components={components}
        >
          {source}
        </ReactMarkdown>
      </Writing>
    </div>
  );
});

export default Markdown;
