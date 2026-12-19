import { Check, Copy } from "lucide-react";
import { memo, useRef, type ComponentProps, type ReactElement } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { useCopy } from "./useCopy";

function CodeBlock({ children }: ComponentProps<"pre">) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, copy] = useCopy();
  const className = (children as ReactElement<{ className?: string }> | undefined)?.props
    ?.className;
  const language = /language-(\S+)/.exec(className ?? "")?.[1] ?? "코드";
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

const components: Components = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  table: ({ children }) => (
    <div className="wide">
      <table>{children}</table>
    </div>
  ),
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
};

const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false }]]}
        components={components}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});

export default Markdown;
