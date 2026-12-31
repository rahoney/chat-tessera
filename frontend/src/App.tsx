import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errorMessage, streamChat, type FileContentResponse } from "./api";
import { ChatView } from "./components/ChatView";
import { ask, QuestionView, toast } from "./components/Feedback";
import { GroupDialog } from "./components/GroupDialog";
import { preloadMarkdown } from "./components/RichText";
import { Sidebar, type SidebarActions } from "./components/Sidebar";
import { Button } from "./components/ui/button";
import { extractArtifacts } from "./lib/artifacts";
import { draftOf, saveDraft } from "./lib/drafts";
import { baseName, chatFolder, newChatId } from "./lib/files";
import { startModel } from "./lib/models";
import { timeTool, upsertToolEvent } from "./lib/sse";
import { store, useMedia, useStable } from "./lib/utils";
import type {
  AttachmentEvent,
  Conversation,
  Group,
  GroupInput,
  Message,
  MessageEvent,
  Meta,
  UploadedFile,
  ViewerItem,
  ViewerTarget,
} from "./types";

const SettingsModal = lazy(() => import("./components/SettingsModal"));
const ViewerPanel = lazy(() => import("./components/ViewerPanel"));

/** Keys of the two chats that are not in the list. */
const NEW = "new";
const TEMP = "temp";
const NONE: Message[] = [];
const FLUSH_MS = 40;

interface View {
  /** conversation id, NEW or TEMP */
  key: string;
  /** group a new conversation will start in */
  groupId: string | null;
  /** changes when the user goes elsewhere, not when a new chat gets its id */
  session: number;
}

type WorkspaceFile = Partial<FileContentResponse> & {
  path: string;
  version: number;
  error?: string;
};

function finishStopped(m: Message): Message {
  const events = (m.events ?? []).map((e) =>
    e.type === "tool" && e.status === "running" ? { ...e, status: "stopped" as const } : e,
  );
  return { ...m, events: [...events, { type: "stopped" }] };
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(
    () => new Set((store.get("openGroups") ?? "").split(",").filter(Boolean)),
  );
  const [view, setView] = useState<View>({ key: NEW, groupId: null, session: 0 });
  const [threads, setThreads] = useState<Record<string, Message[]>>({});
  const [running, setRunning] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set());
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("");

  const [folded, setFolded] = useState(() => store.get("fold") === "1");
  const [drawer, setDrawer] = useState(false);
  const narrow = useMedia("(max-width: 900px)");
  const [settingsPane, setSettingsPane] = useState<number | null>(null);
  const [groupForm, setGroupForm] = useState<{ group: Group | null; moving?: string } | null>(null);

  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null);
  const [wsFile, setWsFile] = useState<WorkspaceFile | null>(null);
  const [viewerWidth, setViewerWidth] = useState(560);
  const [fileRefreshKey, setFileRefreshKey] = useState(0);
  const viewerOpener = useRef<HTMLElement | null>(null);

  /** answers in progress, by conversation key */
  const runs = useRef(new Map<string, AbortController>());
  const selection = useRef(0);
  /** ids the two unlisted chats will be saved under; files go to those folders already */
  const [unsaved, setUnsaved] = useState(() => ({ [NEW]: newChatId(), [TEMP]: newChatId() }));

  const { key } = view;
  const temp = key === TEMP;
  const messages = threads[key] ?? NONE;
  const active = conversations.find((c) => c.id === key);
  const listed = useMemo(
    () => conversations.filter((c) => !deleting.has(c.id)),
    [conversations, deleting],
  );
  const chatId = key === NEW || key === TEMP ? unsaved[key] : key;
  const titles = useMemo(() => new Map(listed.map((c) => [c.id, c.title])), [listed]);
  const groupOf = (id: string | null | undefined) => groups.find((g) => g.id === id) ?? null;

  // ---- loading ----------------------------------------------------------------

  const refreshList = useCallback(async () => {
    try {
      setConversations(await api.list());
    } catch (e) {
      toast(errorMessage(e));
    }
  }, []);
  const bumpFiles = useCallback(() => setFileRefreshKey((k) => k + 1), []);

  const boot = useCallback(async () => {
    try {
      const [m, list, gs] = await Promise.all([api.meta(), api.list(), api.groups()]);
      const saved = store.get("effort");
      setModel(startModel(m, store.get("model")));
      setEffort(saved && m.efforts.includes(saved) ? saved : m.default_effort);
      setConversations(list);
      setGroups(gs);
      setMeta(m);
      setBootError(null);
      preloadMarkdown();
    } catch (e) {
      setBootError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the requests
    void boot();
  }, [boot]);

  const refreshMeta = useStable(async () => {
    try {
      const m = await api.meta();
      setMeta(m);
      // A model that just became usable replaces one that is not, before the first question.
      if (!messages.length && !m.models.some((x) => x.id === model && x.available)) {
        setModel(startModel(m, store.get("model")));
      }
    } catch (e) {
      toast(`모델 목록을 불러오지 못했습니다. ${errorMessage(e)}`);
    }
  });

  /** Run a change on the server; on failure say why and report false. */
  const attempt = async (change: () => Promise<unknown>): Promise<boolean> => {
    try {
      await change();
      return true;
    } catch (e) {
      toast(errorMessage(e));
      return false;
    }
  };

  // ---- answering --------------------------------------------------------------

  const patchLast = (k: string, change: (m: Message) => Message) =>
    setThreads((all) => {
      const list = all[k];
      if (!list?.length) return all;
      return { ...all, [k]: [...list.slice(0, -1), change(list[list.length - 1])] };
    });
  const syncRunning = () => setRunning(new Set(runs.current.keys()));

  const stop = (k: string) => {
    const run = runs.current.get(k);
    if (!run) return;
    runs.current.delete(k);
    run.abort();
    patchLast(k, finishStopped);
    syncRunning();
  };

  /** Ask `text`. With `at`, it replaces the question at that index and everything after it. */
  const send = async (text: string, files: string[], at?: number) => {
    stop(key);
    let k = key;
    let before = threads[k] ?? NONE;
    let replaceFrom: number | undefined;
    let keepCopy = false;

    if (at !== undefined) {
      if (!temp) {
        replaceFrom = before[at].id;
        if (replaceFrom === undefined) {
          // Stopped or failed before the server told us its id.
          const saved = await api.get(k).catch(() => null);
          replaceFrom = saved?.messages[at]?.id;
        }
        keepCopy = before.length > at + 2;
      }
      before = before.slice(0, at);
      setViewerTarget((t) => (t?.type === "artifact" ? null : t));
    }
    if (k === NEW) {
      try {
        const conv = await api.create(unsaved[NEW], model, effort, view.groupId);
        k = conv.id;
        setUnsaved((u) => ({ ...u, [NEW]: newChatId() }));
        setConversations((list) => [conv, ...list]);
      } catch (e) {
        // Nothing was sent: give the text back.
        const kept = draftOf(NEW);
        if (!kept.text) {
          const uploaded = files.map((path) => ({ path, name: path, size: 0, kind: "text" }));
          saveDraft(NEW, { text, files: uploaded as UploadedFile[] });
          setView((v) => (v.session === view.session ? { ...v, session: v.session + 1 } : v));
        }
        toast(errorMessage(e));
        return;
      }
      // Text typed meanwhile belongs to this conversation now.
      saveDraft(k, draftOf(NEW));
      saveDraft(NEW, { text: "", files: [] });
      setView((v) => (v.session === view.session ? { ...v, key: k } : v));
    }

    const events: MessageEvent[] = files.map((path) => ({ type: "attachment", path }));
    setThreads((all) => ({
      ...all,
      [k]: [
        ...before,
        { role: "user", content: text, events },
        { role: "assistant", content: "", events: [], started: Date.now() },
      ],
    }));
    const run = new AbortController();
    runs.current.set(k, run);
    syncRunning();

    const current = () => runs.current.get(k) === run;
    let buffer = "";
    let timer: number | undefined;
    const flush = () => {
      clearTimeout(timer);
      timer = undefined;
      const delta = buffer;
      buffer = "";
      if (delta && current()) patchLast(k, (m) => ({ ...m, content: m.content + delta }));
    };
    const update = (change: (m: Message) => Message) => {
      flush();
      if (current()) patchLast(k, change);
    };
    const add = (event: MessageEvent) =>
      update((m) => ({ ...m, events: [...(m.events ?? []), event] }));

    try {
      await streamChat(
        k === TEMP ? null : k,
        {
          content: text,
          model,
          effort,
          attachments: files,
          ...(k === TEMP
            ? {
                id: unsaved[TEMP],
                history: before.map(({ role, content }) => ({ role, content })),
              }
            : { replace_from: replaceFrom, keep_copy: keepCopy }),
        },
        {
          onUser: (id) => {
            setThreads((all) => {
              const list = all[k];
              if (!list || !current()) return all;
              const i = list.length - 2;
              return { ...all, [k]: list.map((m, j) => (j === i ? { ...m, id } : m)) };
            });
            void refreshList();
            if (keepCopy) toast("수정 전 대화를 사본으로 남겼습니다");
          },
          onDelta: (delta) => {
            buffer += delta;
            timer ??= window.setTimeout(flush, FLUSH_MS);
          },
          onTool: (tool) =>
            update((m) => ({ ...m, events: upsertToolEvent(m.events, timeTool(m.events, tool)) })),
          onFile: (file) => {
            add({ type: "file", ...file });
            bumpFiles();
            setViewerTarget((t) =>
              t?.type === "workspace" && t.path === file.path
                ? { ...t, version: t.version + 1 }
                : t,
            );
          },
          onMetrics: (metrics) => add({ type: "metrics", ...metrics }),
          onNotice: (notice) => add({ type: "notice", text: notice }),
          onError: (message) => add({ type: "error", text: message }),
        },
        run.signal,
      );
    } catch (e) {
      if ((e as Error).name !== "AbortError") add({ type: "error", text: errorMessage(e) });
    } finally {
      flush();
      if (current()) {
        runs.current.delete(k);
        syncRunning();
      }
      if (k !== TEMP) void refreshList();
      bumpFiles();
    }
  };

  // ---- moving between conversations ---------------------------------------------

  const show = (next: string, groupId: string | null = null) => {
    selection.current += 1;
    setView((v) => ({ key: next, groupId, session: v.session + 1 }));
    setViewerTarget(null);
    setDrawer(false);
  };

  const load = async (id: string) => {
    show(id);
    const turn = selection.current;
    const conv = conversations.find((c) => c.id === id);
    if (conv) {
      setModel(conv.model);
      setEffort(conv.effort);
    }
    if (conv?.group_id) setGroupOpen(conv.group_id, true);
    if (runs.current.has(id)) return;
    try {
      const c = await api.get(id);
      if (!runs.current.has(id)) setThreads((all) => ({ ...all, [id]: c.messages }));
      if (selection.current === turn && !conv) {
        setModel(c.model);
        setEffort(c.effort);
      }
    } catch (e) {
      toast(errorMessage(e));
    }
  };

  const keepTemp = async (): Promise<string | null> => {
    let id: string | null = null;
    await attempt(async () => {
      id = (await api.importChat(unsaved[TEMP], model, effort, threads[TEMP] ?? NONE)).id;
    });
    if (!id) return null;
    clearTemp();
    await refreshList();
    return id;
  };
  const clearTemp = () => {
    stop(TEMP);
    saveDraft(TEMP, { text: "", files: [] });
    setThreads((all) => ({ ...all, [TEMP]: [] }));
    setUnsaved((u) => ({ ...u, [TEMP]: newChatId() }));
  };
  const dropTemp = () => {
    clearTemp();
    void attempt(() => api.removeUnsaved(unsaved[TEMP])).then(bumpFiles);
  };
  /** A temporary chat is gone once left, so ask first. */
  const leave = async (): Promise<boolean> => {
    if (!temp || !messages.length) return true;
    const choice = await ask(
      "임시 채팅을 끝낼까요?",
      "나가면 이 대화와 여기서 만들거나 첨부한 파일이 완전히 사라지며 되살릴 수 없습니다.",
      [
        { value: "drop", label: "끝내기", variant: "bad" },
        { value: "stay", label: "계속하기", variant: "line" },
        { value: "keep", label: "저장하고 나가기", variant: "main" },
      ],
    );
    if (choice === "keep") {
      stop(TEMP);
      return (await keepTemp()) !== null;
    }
    if (choice !== "drop") return false;
    dropTemp();
    return true;
  };

  const newChat = async (groupId: string | null) => {
    if (!(await leave())) return;
    if (groupId) setGroupOpen(groupId, true);
    show(NEW, groupId);
  };
  const toggleTemp = () => {
    // Both are empty: carry what has been typed over.
    const next = temp ? NEW : TEMP;
    saveDraft(next, draftOf(key));
    saveDraft(key, { text: "", files: [] });
    setUnsaved((u) => ({ [NEW]: u[TEMP], [TEMP]: u[NEW] })); // attached files are in the folder
    show(next);
  };

  // Neither of them survives the page, so their files need not either.
  const forgetUnsaved = useStable((e: PageTransitionEvent) => {
    if (e.persisted) return;
    const used = (k: string) => (threads[k]?.length ?? 0) > 0 || draftOf(k).files.length > 0;
    for (const k of [NEW, TEMP] as const) {
      if (used(k)) void api.removeUnsaved(unsaved[k]).catch(() => {});
    }
  });
  useEffect(() => {
    window.addEventListener("pagehide", forgetUnsaved);
    return () => window.removeEventListener("pagehide", forgetUnsaved);
  }, [forgetUnsaved]);

  useEffect(() => {
    if (!temp || !messages.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [temp, messages.length]);

  // ---- list and groups -----------------------------------------------------------

  const setGroupOpen = (id: string, open?: boolean) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (open ?? !next.has(id)) next.add(id);
      else next.delete(id);
      store.set("openGroups", [...next].join(","));
      return next;
    });

  const setGroup = async (id: string, groupId: string | null): Promise<boolean> => {
    const ok = await attempt(() => api.patch(id, { group_id: groupId }));
    if (ok) {
      setConversations((l) => l.map((c) => (c.id === id ? { ...c, group_id: groupId } : c)));
    }
    return ok;
  };
  const move = async (id: string, groupId: string | null, name = groupOf(groupId)?.name) => {
    const old = conversations.find((c) => c.id === id)?.group_id ?? null;
    if (old === groupId || !(await setGroup(id, groupId))) return;
    if (groupId) setGroupOpen(groupId, true);
    toast(groupId ? `'${name}' 그룹으로 옮겼습니다` : "그룹에서 뺐습니다", {
      action: "되돌리기",
      onAction: () => void setGroup(id, old),
    });
  };

  const rename = async (c: Conversation, title: string) => {
    if (await attempt(() => api.patch(c.id, { title }))) await refreshList();
  };
  /** Hidden at once, deleted for good when the undo message goes away. */
  const removeConv = async (c: Conversation) => {
    let count = 0;
    const known = await attempt(async () => {
      count = (await api.fileTree(chatFolder(c.id))).files.length;
    });
    if (!known) return;
    if (count) {
      const choice = await ask(
        "대화를 삭제할까요?",
        `이 대화에서 만들거나 첨부한 파일 ${count}개도 함께 삭제됩니다.`,
        [
          { value: "stay", label: "취소", variant: "line" },
          { value: "delete", label: "모두 삭제", variant: "bad" },
        ],
      );
      if (choice !== "delete") return;
    }
    const mark = (on: boolean) =>
      setDeleting((prev) => {
        const next = new Set(prev);
        if (on) next.add(c.id);
        else next.delete(c.id);
        return next;
      });
    stop(c.id);
    if (c.id === key) show(NEW);
    mark(true);
    toast(count ? `대화와 파일 ${count}개를 삭제했습니다` : "대화를 삭제했습니다", {
      action: "되돌리기",
      onAction: () => mark(false),
      onClose: () =>
        void api
          .remove(c.id)
          .then(() => {
            setConversations((l) => l.filter((x) => x.id !== c.id));
            bumpFiles();
          })
          .catch((e: unknown) => {
            mark(false);
            toast(`삭제하지 못했습니다. ${errorMessage(e)}`);
          }),
    });
  };

  const saveGroup = async (input: GroupInput): Promise<boolean> => {
    const { group, moving } = groupForm ?? {};
    let saved: Group | null = null;
    const ok = await attempt(async () => {
      saved = group ? await api.updateGroup(group.id, input) : await api.createGroup(input);
      setGroups(await api.groups());
    });
    const made = saved as Group | null;
    if (!ok || !made) return false;
    if (!group) setGroupOpen(made.id, true);
    if (moving) await move(moving, made.id, made.name);
    else toast(group ? "저장했습니다" : "그룹을 만들었습니다");
    return true;
  };
  const removeGroup = async (g: Group) => {
    const members = conversations.filter((c) => c.group_id === g.id).map((c) => c.id);
    const reload = async () => {
      setGroups(await api.groups());
      await refreshList();
    };
    const ok = await attempt(async () => {
      await api.removeGroup(g.id);
      await reload();
    });
    if (!ok) return;
    setView((v) => (v.groupId === g.id ? { ...v, groupId: null } : v));
    toast("그룹을 풀었습니다. 대화는 남아 있습니다.", {
      action: "되돌리기",
      onAction: () =>
        void attempt(async () => {
          const { name, color, instructions } = g;
          const back = await api.createGroup({ name, color, instructions }, members);
          setGroupOpen(back.id, true);
          await reload();
        }),
    });
  };

  // ---- sidebar, viewer, shortcuts ---------------------------------------------------

  const showSidebar = (on: boolean) => {
    if (narrow) setDrawer(on);
    else {
      setFolded(!on);
      store.set("fold", on ? "" : "1");
    }
  };

  const openViewer = (target: ViewerTarget) => {
    if (!viewerTarget) viewerOpener.current = document.activeElement as HTMLElement | null;
    setViewerTarget(target);
    setDrawer(false);
  };
  const openFile = useStable((path: string) =>
    openViewer({
      type: "workspace",
      path,
      version: viewerTarget?.type === "workspace" ? viewerTarget.version + 1 : 1,
    }),
  );
  const closeViewer = () => {
    setViewerTarget(null);
    viewerOpener.current?.focus();
  };

  useEffect(() => {
    if (viewerTarget?.type !== "workspace") return;
    const { path, version } = viewerTarget;
    let cancelled = false;
    void api
      .fileContent(path)
      .then((res) => !cancelled && setWsFile({ ...res, path, version }))
      .catch((e: unknown) => !cancelled && setWsFile({ path, version, error: errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [viewerTarget]);

  const onKey = useStable((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyB") {
      e.preventDefault();
      showSidebar(narrow ? !drawer : folded);
    } else if (e.key === "Escape") {
      if (drawer) setDrawer(false);
      else if (viewerTarget) closeViewer();
    }
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  const viewerItem: ViewerItem | null = useMemo(() => {
    if (!viewerTarget) return null;
    if (viewerTarget.type === "artifact") {
      const msg = messages[viewerTarget.messageIndex];
      const art = msg ? extractArtifacts(msg.content)[viewerTarget.artifactIndex] : undefined;
      return art ? { source: "artifact", ...art } : null;
    }
    const { path } = viewerTarget;
    const file = wsFile?.path === path ? wsFile : null;
    return {
      source: "workspace",
      kind: file?.kind ?? "text",
      path,
      filename: file?.name ?? baseName(path),
      content: file?.content ?? null,
      truncated: file?.truncated,
      loading: !file,
      error: file?.error,
    };
  }, [viewerTarget, messages, wsFile]);

  // ---- handlers with a fixed identity, so unchanged parts are not drawn again -------------

  const pickModel = useStable((id: string) => {
    setModel(id);
    store.set("model", id);
  });
  const pickEffort = useStable((value: string) => {
    setEffort(value);
    store.set("effort", value);
  });
  const upload = useStable(async (files: File[]): Promise<UploadedFile[]> => {
    let uploaded: UploadedFile[] = [];
    await attempt(async () => {
      uploaded = await api.upload(files, chatFolder(chatId));
      bumpFiles();
    });
    return uploaded;
  });
  const sendNew = useStable((text: string, files: UploadedFile[]) => {
    if (!meta?.models.some((m) => m.available)) {
      saveDraft(key, { text, files });
      setView((v) => ({ ...v, session: v.session + 1 }));
      setSettingsPane(0);
      return;
    }
    void send(
      text,
      files.map((f) => f.path),
    );
  });
  const resend = useStable((index: number, text: string) => {
    const files = (messages[index]?.events ?? [])
      .filter((e): e is AttachmentEvent => e.type === "attachment")
      .map((e) => e.path);
    void send(text, files, index);
  });
  const stopCurrent = useStable(() => stop(key));
  const needKey = useStable(() => setSettingsPane(0));
  const openArtifact = useStable((messageIndex: number, artifactIndex: number) =>
    openViewer({ type: "artifact", messageIndex, artifactIndex }),
  );
  const toggleGroup = useStable((id: string) => setGroupOpen(id));
  const run = useStable(
    <K extends keyof SidebarActions>(name: K, ...args: Parameters<SidebarActions[K]>) => {
      const all: SidebarActions = {
        onNew: (groupId) => void newChat(groupId),
        onSelect: (id) => {
          if (id === key) return setDrawer(false);
          void leave().then((ok) => {
            if (ok) void load(id);
          });
        },
        onRename: (c, title) => void rename(c, title),
        onDelete: (c) => void removeConv(c),
        onMove: (id, groupId) => void move(id, groupId),
        onEditGroup: (group) => setGroupForm({ group }),
        onNewGroup: (moving) => setGroupForm({ group: null, moving }),
        onRemoveGroup: (g) => void removeGroup(g),
        onOpenFile: openFile,
        onOpenSettings: () => setSettingsPane(0),
        onHide: () => showSidebar(false),
      };
      (all[name] as (...a: Parameters<SidebarActions[K]>) => void)(...args);
    },
  );
  const actions = useMemo<SidebarActions>(
    () => ({
      onNew: (...a) => run("onNew", ...a),
      onSelect: (...a) => run("onSelect", ...a),
      onRename: (...a) => run("onRename", ...a),
      onDelete: (...a) => run("onDelete", ...a),
      onMove: (...a) => run("onMove", ...a),
      onEditGroup: (...a) => run("onEditGroup", ...a),
      onNewGroup: (...a) => run("onNewGroup", ...a),
      onRemoveGroup: (...a) => run("onRemoveGroup", ...a),
      onOpenFile: (...a) => run("onOpenFile", ...a),
      onOpenSettings: () => run("onOpenSettings"),
      onHide: () => run("onHide"),
    }),
    [run],
  );

  if (!meta) {
    return (
      <div className="boot">
        {bootError ?? "불러오는 중…"}
        {bootError && <Button onClick={() => void boot()}>다시 시도</Button>}
      </div>
    );
  }

  const activePath = viewerTarget?.type === "workspace" ? viewerTarget.path : null;
  return (
    <div className={`app${folded ? " fold" : ""}${drawer ? " drawer" : ""}`}>
      <Sidebar
        conversations={listed}
        groups={groups}
        activeId={key}
        chatId={chatId}
        titles={titles}
        running={running}
        openGroups={openGroups}
        onToggleGroup={toggleGroup}
        activeFilePath={activePath}
        fileRefreshKey={fileRefreshKey}
        actions={actions}
      />
      <div className="scrim" onClick={() => setDrawer(false)} />
      <ChatView
        session={view.session}
        draftKey={key}
        chatId={chatId}
        titles={titles}
        title={temp ? "임시 채팅" : (active?.title ?? "새 대화")}
        group={groupOf(key === NEW ? view.groupId : active?.group_id)}
        temp={temp}
        ready={meta.models.some((m) => m.available)}
        loading={key !== NEW && !temp && !threads[key]}
        messages={messages}
        streaming={running.has(key)}
        autoFocus={!narrow}
        meta={meta}
        model={model}
        effort={effort}
        fileRefreshKey={fileRefreshKey}
        activeArtifact={viewerTarget?.type === "artifact" && viewerItem ? viewerTarget : null}
        activePath={activePath}
        onModel={pickModel}
        onEffort={pickEffort}
        onRefreshModels={refreshMeta}
        onNeedKey={needKey}
        onSend={sendNew}
        onStop={stopCurrent}
        onUpload={upload}
        onOpenArtifact={openArtifact}
        onOpenFile={openFile}
        onResend={resend}
        onNew={() => void newChat(null)}
        onTemp={toggleTemp}
        onKeep={() =>
          void keepTemp().then((id) => {
            if (!id) return;
            void load(id);
            toast("대화 목록에 저장했습니다");
          })
        }
        onShowSidebar={() => showSidebar(true)}
        onEditGroup={(group) => setGroupForm({ group })}
        onSettings={setSettingsPane}
      />
      <Suspense fallback={null}>
        {viewerItem && (
          <ViewerPanel
            item={viewerItem}
            width={viewerWidth}
            onResize={setViewerWidth}
            onRefresh={
              viewerItem.source === "workspace" ? () => openFile(viewerItem.path) : undefined
            }
            onClose={closeViewer}
          />
        )}
        {settingsPane !== null && (
          <SettingsModal
            initialPane={settingsPane}
            onClose={() => {
              setSettingsPane(null);
              void refreshMeta();
            }}
          />
        )}
      </Suspense>
      {groupForm && (
        <GroupDialog
          isNew={!groupForm.group}
          initial={groupForm.group ?? { name: "", color: groups.length % 6, instructions: "" }}
          onSave={saveGroup}
          onClose={() => setGroupForm(null)}
        />
      )}
      <QuestionView />
    </div>
  );
}
