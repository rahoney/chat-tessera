import { useMemo } from "react";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

function Scalar({ value }: { value: string | number | boolean | null }) {
  if (value === null) return <span className="j-null">null</span>;
  if (typeof value === "string") return <span className="j-str">"{value}"</span>;
  if (typeof value === "number") return <span className="j-num">{value}</span>;
  return <span className="j-bool">{String(value)}</span>;
}

function Node({ name, value, depth }: { name?: string; value: Json; depth: number }) {
  const label = name !== undefined ? <span className="j-key">{name}: </span> : null;
  if (value === null || typeof value !== "object") {
    return (
      <div className="j-row">
        {label}
        <Scalar value={value} />
      </div>
    );
  }
  const isArray = Array.isArray(value);
  const entries: [string, Json][] = isArray
    ? value.map((v, i) => [String(i), v])
    : Object.entries(value);
  const [open, close] = isArray ? ["[", "]"] : ["{", "}"];
  return (
    <details open={depth < 2} className="j-node">
      <summary>
        {label}
        <span className="j-brace">{open}</span>
        <span className="muted">
          {" "}
          {entries.length} {isArray ? "items" : "keys"}{" "}
        </span>
        <span className="j-brace j-close-inline">{close}</span>
      </summary>
      <div className="j-children">
        {entries.map(([k, v]) => (
          <Node key={k} name={isArray ? undefined : k} value={v} depth={depth + 1} />
        ))}
      </div>
      <div className="j-brace">{close}</div>
    </details>
  );
}

export function JsonTree({ content }: { content: string }) {
  const result = useMemo(() => {
    try {
      return { ok: true as const, value: JSON.parse(content) as Json };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }, [content]);

  if (!result.ok) {
    return (
      <div>
        <div className="error">JSON 파싱 오류: {result.error}</div>
        <pre className="source">{content}</pre>
      </div>
    );
  }
  return (
    <div className="json-tree">
      <Node value={result.value} depth={0} />
    </div>
  );
}
