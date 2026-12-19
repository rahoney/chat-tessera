import { useState } from "react";
import type { Conversation } from "../types";
import { FileTree } from "./FileTree";

export function Sidebar({
  conversations,
  activeId,
  activeFilePath,
  fileRefreshKey,
  onNew,
  onSelect,
  onRename,
  onDelete,
  onOpenFile,
  onOpenSettings,
}: {
  conversations: Conversation[];
  activeId: string | null;
  activeFilePath: string | null;
  fileRefreshKey: number;
  onNew: () => void;
  onSelect: (id: string) => void;
  onRename: (c: Conversation) => void;
  onDelete: (c: Conversation) => void;
  onOpenFile: (path: string) => void;
  onOpenSettings: () => void;
}) {
  const [tab, setTab] = useState<"chats" | "files">("chats");

  return (
    <nav className="sidebar">
      <div className="sidebar-tabs">
        <button
          type="button"
          className={tab === "chats" ? "on" : ""}
          onClick={() => setTab("chats")}
        >
          대화
        </button>
        <button
          type="button"
          className={tab === "files" ? "on" : ""}
          onClick={() => setTab("files")}
        >
          파일
        </button>
      </div>

      {tab === "chats" ? (
        <>
          <button type="button" className="new-chat" onClick={onNew}>
            ＋ 새 대화
          </button>
          <div className="conv-list">
            {conversations.map((c) => (
              <div
                key={c.id}
                className={`conv${c.id === activeId ? " active" : ""}`}
                onClick={() => onSelect(c.id)}
              >
                <span className="title" title={c.title}>
                  {c.title}
                </span>
                <span className="conv-actions">
                  <button
                    type="button"
                    title="이름 변경"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRename(c);
                    }}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    title="삭제"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(c);
                    }}
                  >
                    🗑
                  </button>
                </span>
              </div>
            ))}
            {conversations.length === 0 && <div className="muted empty-list">대화가 없습니다.</div>}
          </div>
        </>
      ) : (
        <FileTree activePath={activeFilePath} refreshKey={fileRefreshKey} onOpenFile={onOpenFile} />
      )}
      <button type="button" className="settings-btn" onClick={onOpenSettings}>
        ⚙ 설정 (API 키 · 로컬 LLM)
      </button>
    </nav>
  );
}
