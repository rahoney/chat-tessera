import { useEffect, useRef, useState } from "react";
import { fileRawUrl } from "../api";
import { MIME } from "../lib/artifacts";
import type { ArtifactKind, ViewerItem } from "../types";
import { CsvTable } from "./CsvTable";
import { JsonTree } from "./JsonTree";
import { Markdown } from "./Markdown";

type Tab = "preview" | "source";

function Preview({ item }: { item: ViewerItem }) {
  if (item.source === "workspace" && item.loading) {
    return <div className="empty">불러오는 중…</div>;
  }
  if (item.source === "workspace" && item.error) {
    return <div className="error">{item.error}</div>;
  }
  if (item.kind === "image" && item.source === "workspace") {
    return (
      <div className="media-wrap">
        <img src={fileRawUrl(item.path)} alt={item.filename} />
      </div>
    );
  }
  if (item.kind === "pdf" && item.source === "workspace") {
    return <iframe className="html-frame" title={item.filename} src={fileRawUrl(item.path)} />;
  }
  const text = item.content ?? "";
  switch (item.kind) {
    case "csv":
      return <CsvTable content={text} />;
    case "json":
      return <JsonTree content={text} />;
    case "md":
      return <Markdown text={text} />;
    case "html":
      // No allow-same-origin: the page runs in an opaque origin, isolated from this app.
      return (
        <iframe
          className="html-frame"
          title={item.filename}
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          srcDoc={text}
        />
      );
    default:
      return <pre className="source">{text}</pre>;
  }
}

export function ViewerPanel({
  item,
  width,
  onResize,
  onRefresh,
  onClose,
}: {
  item: ViewerItem;
  width: number;
  onResize: (w: number) => void;
  onRefresh?: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("preview");
  const [copied, setCopied] = useState(false);
  const dragging = useRef(false);

  const hasSource = item.content !== null && item.kind !== "text";

  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (dragging.current) onResize(Math.min(Math.max(window.innerWidth - e.clientX, 320), 1200));
    };
    const up = () => {
      dragging.current = false;
      document.body.classList.remove("resizing");
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [onResize]);

  const copy = async () => {
    if (item.content === null) return;
    await navigator.clipboard.writeText(item.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  const download = () => {
    if (item.source === "workspace") {
      const a = document.createElement("a");
      a.href = fileRawUrl(item.path, true);
      a.download = item.filename;
      a.click();
      return;
    }
    const mime = MIME[item.kind as ArtifactKind] ?? "text/plain";
    const url = URL.createObjectURL(new Blob([item.content], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = item.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const titleLabel = item.source === "workspace" ? item.path : item.filename;

  return (
    <aside className="viewer" style={{ width }}>
      <div
        className="resizer"
        onMouseDown={() => {
          dragging.current = true;
          document.body.classList.add("resizing");
        }}
      />
      <header>
        <div className="viewer-title">
          <span className={`badge ${item.kind}`}>{item.kind.toUpperCase()}</span>
          <span className="name" title={titleLabel}>
            {titleLabel}
          </span>
          {item.source === "artifact" && !item.complete && <span className="muted">작성 중…</span>}
          {item.source === "workspace" && item.truncated && (
            <span className="muted">(일부만 표시됨)</span>
          )}
        </div>
        <div className="viewer-actions">
          {hasSource && (
            <div className="tabs">
              <button
                type="button"
                className={tab === "preview" ? "on" : ""}
                onClick={() => setTab("preview")}
              >
                미리보기
              </button>
              <button
                type="button"
                className={tab === "source" ? "on" : ""}
                onClick={() => setTab("source")}
              >
                소스
              </button>
            </div>
          )}
          {item.source === "workspace" && onRefresh && (
            <button type="button" onClick={onRefresh} title="다시 읽기">
              ↻
            </button>
          )}
          {item.content !== null && (
            <button type="button" onClick={copy}>
              {copied ? "복사됨" : "복사"}
            </button>
          )}
          <button type="button" onClick={download}>
            다운로드
          </button>
          <button type="button" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
      </header>
      <div className="viewer-body">
        {hasSource && tab === "source" ? (
          <pre className="source">{item.content}</pre>
        ) : (
          <Preview item={item} />
        )}
      </div>
    </aside>
  );
}
