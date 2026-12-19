import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, streamChat } from "./api";
import { ChatView } from "./components/ChatView";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { ViewerPanel } from "./components/ViewerPanel";
import { extractArtifacts } from "./lib/artifacts";
import { upsertToolEvent } from "./lib/sse";
import type { Conversation, FileKind, Message, Meta, ViewerItem, ViewerTarget } from "./types";

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null);
  const [wsFile, setWsFile] = useState<{
    path: string;
    version: number;
    name: string;
    kind: FileKind;
    content: string | null;
    truncated?: boolean;
    error?: string;
  } | null>(null);
  const [viewerWidth, setViewerWidth] = useState(560);
  const [fileRefreshKey, setFileRefreshKey] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const refreshList = useCallback(async () => setConversations(await api.list()), []);
  const refreshMeta = useCallback(async () => {
    try {
      setMeta(await api.meta());
    } catch (e) {
      setError(`모델 목록을 불러오지 못했습니다: ${(e as Error).message}`);
    }
  }, []);
  const bumpFiles = useCallback(() => setFileRefreshKey((k) => k + 1), []);

  useEffect(() => {
    void (async () => {
      try {
        const m = await api.meta();
        setMeta(m);
        setModel(m.default_model);
        setEffort(m.default_effort);
        await refreshList();
      } catch (e) {
        setError(`서버에 연결할 수 없습니다: ${(e as Error).message}`);
      }
    })();
  }, [refreshList]);

  useEffect(() => {
    if (viewerTarget?.type !== "workspace") return;
    const { path, version } = viewerTarget;
    let cancelled = false;
    void api
      .fileContent(path)
      .then((res) => {
        if (!cancelled) {
          setWsFile({
            path: res.path,
            version,
            name: res.name,
            kind: res.kind,
            content: res.content,
            truncated: res.truncated,
          });
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setWsFile({
            path,
            version,
            name: path.split("/").pop() ?? path,
            kind: "text",
            content: null,
            error: (e as Error).message,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [viewerTarget]);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const openWorkspaceFile = useCallback((path: string) => {
    setViewerTarget((prev) => ({
      type: "workspace",
      path,
      version: prev?.type === "workspace" ? prev.version + 1 : 1,
    }));
  }, []);

  const newChat = () => {
    stop();
    setActiveId(null);
    setMessages([]);
    setViewerTarget(null);
    setError(null);
  };

  const select = async (id: string) => {
    stop();
    setViewerTarget(null);
    setError(null);
    try {
      const c = await api.get(id);
      setActiveId(c.id);
      setMessages(
        c.messages.map(({ role, content, events }) => ({ role, content, events: events ?? [] })),
      );
      setModel(c.model);
      setEffort(c.effort);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const rename = async (c: Conversation) => {
    const title = window.prompt("대화 이름", c.title)?.trim();
    if (!title || title === c.title) return;
    await api.patch(c.id, { title });
    await refreshList();
  };

  const remove = async (c: Conversation) => {
    if (!window.confirm(`"${c.title}" 대화를 삭제할까요?`)) return;
    await api.remove(c.id);
    if (c.id === activeId) newChat();
    await refreshList();
  };

  const send = async (text: string, attachments: string[]) => {
    setError(null);
    let id = activeId;
    try {
      if (!id) {
        id = (await api.create(model, effort)).id;
        setActiveId(id);
      }
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    const userEvents = attachments.map((path) => ({ type: "attachment" as const, path }));
    setMessages((prev) => [
      ...prev,
      { role: "user", content: text, events: userEvents },
      { role: "assistant", content: "", events: [] },
    ]);
    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    try {
      await streamChat(
        id,
        { content: text, model, effort, attachments },
        {
          onDelta: (delta) =>
            setMessages((prev) => {
              const next = prev.slice();
              const last = next[next.length - 1];
              next[next.length - 1] = { ...last, content: last.content + delta };
              return next;
            }),
          onTool: (tool) =>
            setMessages((prev) => {
              const next = prev.slice();
              const last = next[next.length - 1];
              next[next.length - 1] = { ...last, events: upsertToolEvent(last.events, tool) };
              return next;
            }),
          onFile: (file) => {
            setMessages((prev) => {
              const next = prev.slice();
              const last = next[next.length - 1];
              const events = [...(last.events ?? []), { type: "file" as const, ...file }];
              next[next.length - 1] = { ...last, events };
              return next;
            });
            bumpFiles();
            setViewerTarget((vt) =>
              vt?.type === "workspace" && vt.path === file.path
                ? { ...vt, version: vt.version + 1 }
                : vt,
            );
          },
          onMetrics: (metrics) =>
            setMessages((prev) => {
              const next = prev.slice();
              const last = next[next.length - 1];
              next[next.length - 1] = {
                ...last,
                events: [...(last.events ?? []), { type: "metrics" as const, ...metrics }],
              };
              return next;
            }),
          onNotice: (text) =>
            setMessages((prev) => {
              const next = prev.slice();
              const last = next[next.length - 1];
              next[next.length - 1] = {
                ...last,
                events: [...(last.events ?? []), { type: "notice" as const, text }],
              };
              return next;
            }),
          onError: setError,
        },
        controller.signal,
      );
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      setStreaming(false);
      abortRef.current = null;
      setMessages((prev) =>
        prev.length &&
        prev[prev.length - 1].role === "assistant" &&
        !prev[prev.length - 1].content &&
        !(prev[prev.length - 1].events?.length ?? 0)
          ? prev.slice(0, -1)
          : prev,
      );
      void refreshList();
      bumpFiles();
    }
  };

  const viewerItem: ViewerItem | null = useMemo(() => {
    if (!viewerTarget) return null;
    if (viewerTarget.type === "artifact") {
      const msg = messages[viewerTarget.messageIndex];
      const art = msg ? extractArtifacts(msg.content)[viewerTarget.artifactIndex] : undefined;
      if (!art) return null;
      return {
        source: "artifact",
        kind: art.kind,
        filename: art.filename,
        content: art.content,
        complete: art.complete,
      };
    }
    const loading = !wsFile || wsFile.path !== viewerTarget.path;
    return {
      source: "workspace",
      kind: loading ? "text" : wsFile.kind,
      path: viewerTarget.path,
      filename: loading ? (viewerTarget.path.split("/").pop() ?? viewerTarget.path) : wsFile.name,
      content: loading ? null : wsFile.content,
      truncated: loading ? undefined : wsFile.truncated,
      loading,
      error: loading ? undefined : wsFile.error,
    };
  }, [viewerTarget, messages, wsFile]);

  if (!meta) return <div className="boot">{error ?? "불러오는 중…"}</div>;

  return (
    <div className="app">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        activeFilePath={viewerTarget?.type === "workspace" ? viewerTarget.path : null}
        fileRefreshKey={fileRefreshKey}
        onNew={newChat}
        onSelect={(id) => void select(id)}
        onRename={(c) => void rename(c)}
        onDelete={(c) => void remove(c)}
        onOpenFile={openWorkspaceFile}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <ChatView
        messages={messages}
        streaming={streaming}
        error={error}
        meta={meta}
        model={model}
        effort={effort}
        fileRefreshKey={fileRefreshKey}
        onModel={setModel}
        onEffort={setEffort}
        onRefreshModels={() => void refreshMeta()}
        onSend={(t, a) => void send(t, a)}
        onStop={stop}
        onFilesUploaded={bumpFiles}
        activeArtifact={
          viewerTarget?.type === "artifact" && viewerItem
            ? { messageIndex: viewerTarget.messageIndex, artifactIndex: viewerTarget.artifactIndex }
            : null
        }
        activeWorkspacePath={viewerTarget?.type === "workspace" ? viewerTarget.path : null}
        onOpenArtifact={(messageIndex, artifactIndex) =>
          setViewerTarget({ type: "artifact", messageIndex, artifactIndex })
        }
        onOpenWorkspaceFile={openWorkspaceFile}
      />
      {viewerItem && (
        <ViewerPanel
          item={viewerItem}
          width={viewerWidth}
          onResize={setViewerWidth}
          onRefresh={
            viewerItem.source === "workspace" ? () => openWorkspaceFile(viewerItem.path) : undefined
          }
          onClose={() => setViewerTarget(null)}
        />
      )}
      {settingsOpen && (
        <SettingsModal onClose={() => setSettingsOpen(false)} onSaved={() => void refreshMeta()} />
      )}
    </div>
  );
}
