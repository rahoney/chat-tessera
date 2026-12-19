import { takeSsePayloads } from "./lib/sse";
import type {
  Conversation,
  FileEntry,
  FileKind,
  FileEvent,
  FoundServer,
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
  create: (model: string, effort: string) =>
    fetch("/api/conversations", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ model, effort }),
    }).then(json<Conversation>),
  get: (id: string) =>
    fetch(`/api/conversations/${id}`).then(json<Conversation & { messages: Message[] }>),
  patch: (id: string, body: Partial<Pick<Conversation, "title" | "model" | "effort">>) =>
    fetch(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify(body),
    }).then(json<Conversation>),
  remove: async (id: string) => {
    const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error(`${res.status}`);
  },
  files: (path = ".") =>
    fetch(`/api/files?${new URLSearchParams({ path }).toString()}`).then(
      json<{ path: string; entries: FileEntry[] }>,
    ),
  fileTree: () => fetch("/api/files/tree").then(json<{ files: string[] }>),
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
  upload: async (files: FileList | File[], dir = "."): Promise<UploadedFile[]> => {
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
  onDelta: (text: string) => void;
  onTool: (tool: Omit<ToolEvent, "type">) => void;
  onFile: (file: Omit<FileEvent, "type">) => void;
  onMetrics: (metrics: Omit<MetricsEvent, "type">) => void;
  onNotice: (text: string) => void;
  onError: (message: string) => void;
}

/** POST a user message and consume the SSE stream. Resolves when the stream ends. */
export async function streamChat(
  convId: string,
  body: { content: string; model: string; effort: string; attachments?: string[] },
  handlers: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(`/api/conversations/${convId}/chat`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    handlers.onError(`${res.status} ${await res.text()}`);
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { payloads, rest } = takeSsePayloads(buffer);
    buffer = rest;
    for (const payload of payloads) {
      if (payload.delta) handlers.onDelta(payload.delta);
      if (payload.tool) handlers.onTool(payload.tool);
      if (payload.file) handlers.onFile(payload.file);
      if (payload.metrics) handlers.onMetrics(payload.metrics);
      if (payload.notice) handlers.onNotice(payload.notice);
      if (payload.error) handlers.onError(payload.error);
    }
  }
}
