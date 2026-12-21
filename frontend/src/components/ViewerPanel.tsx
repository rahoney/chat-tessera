import { Check, Copy, Download, RefreshCw, X } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { fileRawUrl } from "../api";
import { MIME, withOwnBase } from "../lib/artifacts";
import type { ArtifactKind, ViewerItem } from "../types";
import { CsvTable } from "./CsvTable";
import { JsonTree } from "./JsonTree";
import { FileIcon } from "./icons";
import Markdown from "./Markdown";
import { IconButton } from "./ui/button";
import { useCopy } from "./useCopy";

type Tab = "preview" | "source";

function Preview({ item }: { item: ViewerItem }) {
  if (item.source === "workspace" && item.loading) {
    return <div className="muted">불러오는 중…</div>;
  }
  if (item.source === "workspace" && item.error) {
    return <div className="error">{item.error}</div>;
  }
  if (item.kind === "image" && item.source === "workspace") {
    return (
      <div>
        <img src={fileRawUrl(item.path)} alt={item.filename} />
      </div>
    );
  }
  if (item.kind === "pdf" && item.source === "workspace") {
    return <iframe className="frame" title={item.filename} src={fileRawUrl(item.path)} />;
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
          className="frame"
          title={item.filename}
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          srcDoc={withOwnBase(text)}
        />
      );
    default:
      return <pre className="source">{text}</pre>;
  }
}

export default function ViewerPanel({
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
  const [copied, copy] = useCopy();

  const hasSource = item.content !== null && item.kind !== "text";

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

  const fullName = item.source === "workspace" ? item.path : item.filename;
  const note =
    item.source === "artifact"
      ? item.complete
        ? ""
        : "작성 중…"
      : item.truncated
        ? "일부만 표시됨"
        : "";

  return (
    <aside
      className="viewer"
      style={{ "--w": `${width}px` } as CSSProperties}
      aria-label="파일 보기"
    >
      <div
        className="resizer"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          document.body.classList.add("resizing");
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            onResize(Math.min(Math.max(window.innerWidth - e.clientX, 320), 1200));
        }}
        onLostPointerCapture={() => document.body.classList.remove("resizing")}
      />
      <header>
        <FileIcon kind={item.kind} />
        <h2 title={fullName}>{item.filename}</h2>
        {onRefresh && (
          <IconButton label="다시 읽기" onClick={onRefresh}>
            <RefreshCw />
          </IconButton>
        )}
        {item.content !== null && (
          <IconButton
            label={copied ? "복사됨" : "내용 복사"}
            onClick={() => void copy(item.content ?? "")}
          >
            {copied ? <Check /> : <Copy />}
          </IconButton>
        )}
        <IconButton label="다운로드" onClick={download}>
          <Download />
        </IconButton>
        <IconButton label="파일 닫기" autoFocus onClick={onClose}>
          <X />
        </IconButton>
      </header>
      {(hasSource || note) && (
        <div className="viewer-bar">
          {hasSource && (
            <div className="seg">
              {(["preview", "source"] as const).map((t) => (
                <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t === "preview" ? "미리보기" : "원본"}
                </button>
              ))}
            </div>
          )}
          <span className="muted">{note}</span>
        </div>
      )}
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
