import { takeSsePayloads } from "./lib/sse";
import type {
  Conversation,
  FileEntry,
  FileKind,
  FileEvent,
  FoundServer,
  Group,
  GroupInput,
  Message,
  Meta,
  MetricsEvent,
  ProviderInput,
  SettingsData,
  TestRequest,
  TestResult,
  ToolEvent,
  UploadedFile,
} from "./types";

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

async function remove(url: string): Promise<void> {
  // keepalive: a delayed delete still goes out while the page is closing
  const res = await fetch(url, { method: "DELETE", keepalive: true });
  if (!res.ok && res.status !== 404) throw new Error(`${res.status} ${await res.text()}`);
}

/** Something a person can act on, from any request failure. */
export function errorMessage(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (e instanceof TypeError)
    return "서버에 연결할 수 없습니다. 백엔드가 실행 중인지 확인해 주세요.";
  try {
    const detail = (JSON.parse(text.replace(/^\d+ /, "")) as { detail?: unknown }).detail;
    return typeof detail === "string" ? detail : text;
  } catch {
    return text;
  }
}

const JSON_HEADERS = { "Content-Type": "application/json" };

export interface FileContentResponse {
  path: string;
  name: string;
  kind: FileKind;
  size: number;
  content: string | null;
  truncated?: boolean;
}

export function fileRawUrl(path: string, download = false): string {
  const qs = new URLSearchParams({ path });
  if (download) qs.set("download", "1");
  return `/api/files/raw?${qs.toString()}`;
}

export const api = {
  meta: () => fetch("/api/models").then(json<Meta>),
  list: () => fetch("/api/conversations").then(json<Conversation[]>),
  /** ids of the conversations with the text in a message, or with a word that sounds like it */
  search: (q: string) =>
    fetch(`/api/conversations/search?${new URLSearchParams({ q }).toString()}`).then(
      json<{ ids: string[]; alike: string[] }>,
    ),
  create: (id: string, model: string, effort: string, group_id: string | null = null) =>
    fetch("/api/conversations", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ id, model, effort, group_id }),
    }).then(json<Conversation>),
  get: (id: string) =>
    fetch(`/api/conversations/${id}`).then(json<Conversation & { messages: Message[] }>),
  patch: (
    id: string,
    body: Partial<Pick<Conversation, "title" | "model" | "effort" | "group_id">>,
  ) =>
    fetch(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify(body),
    }).then(json<Conversation>),
  remove: (id: string) => remove(`/api/conversations/${id}`),
  files: (path = ".") =>
    fetch(`/api/files?${new URLSearchParams({ path }).toString()}`).then(
      json<{ path: string; entries: FileEntry[] }>,
    ),
  fileTree: (path = ".") =>
    fetch(`/api/files/tree?${new URLSearchParams({ path }).toString()}`).then(
      json<{ files: string[] }>,
    ),
  /** drop the files of a chat that was never saved */
  removeUnsaved: (id: string) => remove(`/api/unsaved/${id}`),
  fileContent: (path: string) =>
    fetch(`/api/files/content?${new URLSearchParams({ path }).toString()}`).then(
      json<FileContentResponse>,
    ),
  settings: () => fetch("/api/settings").then(json<SettingsData>),
  saveSettings: (values: Record<string, string | null>, providers: ProviderInput[]) =>
    fetch("/api/settings", {
      method: "PUT",
      headers: JSON_HEADERS,
      body: JSON.stringify({ values, providers }),
    }).then(json<SettingsData>),
  testConnection: (body: TestRequest) =>
    fetch("/api/settings/test", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify(body),
    }).then(json<TestResult>),
  scanLocal: () =>
    fetch("/api/settings/scan-local", { method: "POST" }).then(json<{ servers: FoundServer[] }>),
  groups: () => fetch("/api/groups").then(json<Group[]>),
  createGroup: (group: GroupInput, conversation_ids: string[] = []) =>
    fetch("/api/groups", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ ...group, conversation_ids }),
    }).then(json<Group>),
  updateGroup: (id: string, group: GroupInput) =>
    fetch(`/api/groups/${id}`, {
      method: "PUT",
      headers: JSON_HEADERS,
      body: JSON.stringify(group),
    }).then(json<Group>),
  removeGroup: (id: string) => remove(`/api/groups/${id}`),
  importChat: (id: string, model: string, effort: string, messages: Message[]) =>
    fetch("/api/conversations/import", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ id, model, effort, messages }),
    }).then(json<Conversation>),
  upload: async (files: FileList | File[], dir: string): Promise<UploadedFile[]> => {
    const form = new FormData();
    form.append("dir", dir);
    for (const f of Array.from(files)) form.append("files", f);
    const data = await fetch("/api/files/upload", { method: "POST", body: form }).then(
      json<{ uploaded: UploadedFile[] }>,
    );
    return data.uploaded;
  },
};

export interface StreamHandlers {
  onUser: (messageId: number) => void;
  onDelta: (text: string) => void;
  onTool: (tool: Omit<ToolEvent, "type">) => void;
  onFile: (file: Omit<FileEvent, "type">) => void;
  onMetrics: (metrics: Omit<MetricsEvent, "type">) => void;
  onNotice: (text: string) => void;
  onError: (message: string) => void;
}

export interface ChatBody {
  content: string;
  model: string;
  effort: string;
  attachments: string[];
  replace_from?: number;
  keep_copy?: boolean;
  /** temporary chats only: the server does not keep them; `id` names the folder for files */
  id?: string;
  history?: Pick<Message, "role" | "content">[];
}

/** POST a user message and consume the SSE stream. `convId` null is a temporary chat. */
export async function streamChat(
  convId: string | null,
  body: ChatBody,
  handlers: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(convId ? `/api/conversations/${convId}/chat` : "/api/temp-chat", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    handlers.onError(errorMessage(new Error(`${res.status} ${await res.text()}`)));
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let ended = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { payloads, rest } = takeSsePayloads(buffer);
    buffer = rest;
    for (const payload of payloads) {
      if (payload.user_id) handlers.onUser(payload.user_id);
      if (payload.delta) handlers.onDelta(payload.delta);
      if (payload.tool) handlers.onTool(payload.tool);
      if (payload.file) handlers.onFile(payload.file);
      if (payload.metrics) handlers.onMetrics(payload.metrics);
      if (payload.notice) handlers.onNotice(payload.notice);
      if (payload.error) handlers.onError(payload.error);
      if (payload.error || payload.done) ended = true;
    }
  }
  if (!ended) handlers.onError("답변을 받는 중에 서버와 연결이 끊겼습니다.");
}
