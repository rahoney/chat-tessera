import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { filterPaths, findActiveMention, insertMention } from "../lib/mentions";
import { groupModels } from "../lib/models";
import type { Message, Meta, UploadedFile } from "../types";
import { AttachmentsBar } from "./Attachments";
import { MessageView } from "./MessageView";
import { PathPicker } from "./PathPicker";

export function ChatView({
  messages,
  streaming,
  error,
  meta,
  model,
  effort,
  fileRefreshKey,
  onModel,
  onEffort,
  onRefreshModels,
  onSend,
  onStop,
  onFilesUploaded,
  activeArtifact,
  activeWorkspacePath,
  onOpenArtifact,
  onOpenWorkspaceFile,
}: {
  messages: Message[];
  streaming: boolean;
  error: string | null;
  meta: Meta;
  model: string;
  effort: string;
  fileRefreshKey: number;
  onModel: (m: string) => void;
  onEffort: (e: string) => void;
  onRefreshModels: () => void;
  onSend: (text: string, attachments: string[]) => void;
  onStop: () => void;
  onFilesUploaded: () => void;
  activeArtifact: { messageIndex: number; artifactIndex: number } | null;
  activeWorkspacePath: string | null;
  onOpenArtifact: (messageIndex: number, artifactIndex: number) => void;
  onOpenWorkspaceFile: (path: string) => void;
}) {
  const [text, setText] = useState("");
  const [cursor, setCursor] = useState(0);
  const [attachments, setAttachments] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([]);
  const [pickIdx, setPickIdx] = useState(0);

  const dragDepth = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, error]);

  useEffect(() => {
    void api
      .fileTree()
      .then((r) => setWorkspaceFiles(r.files))
      .catch(() => {});
  }, [fileRefreshKey]);

  const activeMention = useMemo(() => findActiveMention(text, cursor), [text, cursor]);
  const mentionMatches = useMemo(
    () => (activeMention ? filterPaths(workspaceFiles, activeMention.query) : []),
    [activeMention, workspaceFiles],
  );
  const safePickIdx = mentionMatches.length ? Math.min(pickIdx, mentionMatches.length - 1) : 0;

  const pickMention = (path: string) => {
    if (!activeMention) return;
    const res = insertMention(text, activeMention, path);
    setText(res.text);
    setCursor(res.cursor);
    setPickIdx(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(res.cursor, res.cursor);
      }
    });
  };

  const handleFiles = async (files: FileList | File[]) => {
    if (!files.length) return;
    setUploading(true);
    setUploadError(null);
    try {
      const uploaded = await api.upload(files);
      setAttachments((prev) => [...prev, ...uploaded]);
      onFilesUploaded();
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const submit = () => {
    const value = text.trim();
    if (!value || streaming || uploading) return;
    const paths = attachments.map((a) => a.path);
    setText("");
    setCursor(0);
    setAttachments([]);
    stick.current = true;
    onSend(value, paths);
  };

  return (
    <main
      className="chat"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      {dragging && (
        <div className="drop-overlay">
          <div className="drop-card">여기에 파일을 놓으면 workspace/ 에 저장됩니다</div>
        </div>
      )}

      <div
        className="messages"
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className="messages-inner">
          {messages.length === 0 && (
            <div className="welcome">
              <h1>무엇을 도와드릴까요?</h1>
              <p className="muted">
                웹 검색, <code>workspace/</code> 파일 생성·편집, 드래그앤드롭 첨부,{" "}
                <code>@파일</code> 지정을 지원합니다.
              </p>
            </div>
          )}
          {messages.map((m, i) => (
            <MessageView
              key={i}
              message={m}
              activeArtifact={
                activeArtifact?.messageIndex === i ? activeArtifact.artifactIndex : null
              }
              activeWorkspacePath={activeWorkspacePath}
              onOpenArtifact={(a) => onOpenArtifact(i, a)}
              onOpenWorkspaceFile={onOpenWorkspaceFile}
              pending={streaming && i === messages.length - 1}
            />
          ))}
          {(error || uploadError) && <div className="error">⚠ {error ?? uploadError}</div>}
        </div>
      </div>

      <div className="composer-wrap">
        <div className="composer">
          <PathPicker items={mentionMatches} selectedIndex={safePickIdx} onPick={pickMention} />
          <AttachmentsBar
            items={attachments}
            uploading={uploading}
            onOpen={onOpenWorkspaceFile}
            onRemove={(p) => setAttachments((prev) => prev.filter((a) => a.path !== p))}
          />
          <textarea
            ref={textareaRef}
            value={text}
            rows={1}
            placeholder="메시지 입력 (@로 파일 선택, 드래그앤드롭 첨부, Enter 전송)"
            onChange={(e) => {
              setText(e.target.value);
              setCursor(e.target.selectionStart ?? e.target.value.length);
              setPickIdx(0);
            }}
            onClick={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
            onKeyUp={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files);
              if (files.length) {
                e.preventDefault();
                void handleFiles(files);
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (mentionMatches.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setPickIdx((i) => (i + 1) % mentionMatches.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setPickIdx((i) => (i - 1 + mentionMatches.length) % mentionMatches.length);
                  return;
                }
                if (e.key === "Tab" || e.key === "Enter") {
                  e.preventDefault();
                  pickMention(mentionMatches[safePickIdx]);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setCursor(-1);
                  return;
                }
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <div className="composer-bar">
            <div className="selectors">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) void handleFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="attach-btn"
                title="파일 첨부 (workspace/에 저장)"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                📎 첨부
              </button>
              <label>
                모델
                <select
                  value={model}
                  onChange={(e) => onModel(e.target.value)}
                  disabled={streaming}
                >
                  {groupModels(meta).map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.models.map((m) => (
                        <option key={m.id} value={m.id} disabled={!m.available}>
                          {m.label}
                          {m.available ? "" : " (키 없음 — 설정에서 입력)"}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  {!meta.models.some((m) => m.id === model) && (
                    <option value={model}>
                      {model.replace(/^(local|custom:[^:]*):/, "")} (목록에 없음)
                    </option>
                  )}
                </select>
                <button
                  type="button"
                  className="mini-btn"
                  title={
                    meta.local.error
                      ? `로컬 서버 연결 실패: ${meta.local.error}\n클릭하여 목록 새로고침`
                      : "로컬 모델 목록 새로고침"
                  }
                  onClick={onRefreshModels}
                  disabled={streaming}
                >
                  ↻
                </button>
              </label>
              <label>
                Effort
                <select
                  value={effort}
                  onChange={(e) => onEffort(e.target.value)}
                  disabled={streaming}
                >
                  {meta.efforts.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {streaming ? (
              <button type="button" className="send stop" onClick={onStop}>
                ■ 중지
              </button>
            ) : (
              <button
                type="button"
                className="send"
                onClick={submit}
                disabled={!text.trim() || uploading}
              >
                전송
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
