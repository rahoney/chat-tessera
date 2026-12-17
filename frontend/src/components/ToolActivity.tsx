import { useState } from "react";
import type { FileEvent, MessageEvent, ToolEvent } from "../types";

const TOOL_LABEL: Record<string, { icon: string; text: string }> = {
  web_search: { icon: "🔍", text: "웹 검색" },
  fetch_url: { icon: "🌐", text: "페이지 읽기" },
  list_files: { icon: "📁", text: "폴더 확인" },
  read_file: { icon: "📄", text: "파일 읽기" },
  write_file: { icon: "💾", text: "파일 저장" },
  edit_file: { icon: "✏️", text: "파일 수정" },
};

function kindFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "csv" || ext === "tsv") return "csv";
  if (ext === "md" || ext === "markdown") return "md";
  if (ext === "json" || ext === "jsonl") return "json";
  if (ext === "html" || ext === "htm") return "html";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return "image";
  if (ext === "pdf") return "pdf";
  return "text";
}

function StatusMark({ status }: { status: ToolEvent["status"] }) {
  if (status === "running") return <span className="tool-status running">진행 중…</span>;
  if (status === "error") return <span className="tool-status error">실패</span>;
  if (status === "stopped") return <span className="tool-status muted">중단됨</span>;
  return <span className="tool-status ok">완료</span>;
}

export function ToolActivity({
  events,
  activeWorkspacePath,
  onOpenFile,
}: {
  events: MessageEvent[];
  activeWorkspacePath: string | null;
  onOpenFile: (path: string) => void;
}) {
  const tools = events.filter((e): e is ToolEvent => e.type === "tool");
  // Deduplicate file cards by path, keeping the latest action
  const filesMap = new Map<string, FileEvent>();
  for (const e of events) {
    if (e.type === "file") filesMap.set(e.path, e);
  }
  const files = Array.from(filesMap.values());
  const running = tools.some((t) => t.status === "running");
  const [open, setOpen] = useState(false);

  if (tools.length === 0 && files.length === 0) return null;

  const last = tools[tools.length - 1];
  const lastMeta = last ? (TOOL_LABEL[last.name] ?? { icon: "⚙️", text: last.name }) : null;

  return (
    <div className="activity">
      {tools.length > 0 && (
        <div className="tool-box">
          <button type="button" className="tool-toggle" onClick={() => setOpen((v) => !v)}>
            <span>{open ? "▾" : "▸"}</span>
            <span>
              {running && lastMeta
                ? `${lastMeta.icon} ${lastMeta.text}: ${last.summary}`
                : `도구 ${tools.length}회 실행됨`}
            </span>
            {running && <span className="tool-status running">진행 중</span>}
          </button>
          {(open || running) && (
            <div className="tool-list">
              {tools.map((t) => {
                const meta = TOOL_LABEL[t.name] ?? { icon: "⚙️", text: t.name };
                return (
                  <div key={t.id} className="tool-row">
                    <span className="tool-icon">{meta.icon}</span>
                    <span className="tool-name">{meta.text}</span>
                    <span className="tool-summary" title={t.summary}>
                      {t.summary}
                    </span>
                    <StatusMark status={t.status} />
                    {t.result && <span className="tool-err">{t.result}</span>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {files.map((f) => {
        const kind = kindFromPath(f.path);
        return (
          <button
            key={f.path}
            type="button"
            className={`artifact-card${activeWorkspacePath === f.path ? " active" : ""}`}
            onClick={() => onOpenFile(f.path)}
          >
            <span className={`badge ${kind}`}>{kind.toUpperCase()}</span>
            <span className="name" title={f.path}>
              {f.path}
            </span>
            <span className="muted">
              {f.action === "created" ? "생성됨" : "수정됨"} · 클릭하여 보기
            </span>
          </button>
        );
      })}
    </div>
  );
}
