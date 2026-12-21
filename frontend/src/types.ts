export type Role = "user" | "assistant";

export interface ToolEvent {
  type: "tool";
  id: string;
  name: string;
  summary: string;
  status: "running" | "ok" | "error" | "stopped";
  result?: string;
  /** when this browser saw it start and finish (ms); only while the answer is being written */
  started?: number;
  ended?: number;
}

export interface FileEvent {
  type: "file";
  path: string;
  action: "created" | "edited";
}

export interface AttachmentEvent {
  type: "attachment";
  path: string;
}

export interface MetricsEvent {
  type: "metrics";
  ttft_ms: number | null;
  total_ms: number;
  input_tokens: number | null;
  output_tokens: number | null;
  tps: number | null;
  steps: number;
}

export interface NoticeEvent {
  type: "notice";
  text: string;
}

export interface ErrorEvent {
  type: "error";
  text: string;
}

export interface StoppedEvent {
  type: "stopped";
}

export type MessageEvent =
  ToolEvent | FileEvent | AttachmentEvent | MetricsEvent | NoticeEvent | ErrorEvent | StoppedEvent;

export interface Message {
  /** database id; missing until saved, and in temporary chats */
  id?: number;
  role: Role;
  content: string;
  events?: MessageEvent[];
  /** when this browser asked for the answer (ms), so its timers survive leaving the conversation */
  started?: number;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  effort: string;
  created_at: number;
  updated_at: number;
  group_id: string | null;
}

export interface GroupInput {
  name: string;
  /** 0-5, see --g0 to --g5 in styles.css */
  color: number;
  instructions: string;
}

export interface Group extends GroupInput {
  id: string;
}

export interface ModelInfo {
  id: string;
  label: string;
  available: boolean;
  provider: "openai" | "exaone" | "local" | "custom";
  /** display name of the user-added API (custom only) */
  group?: string;
}

export interface LocalStatus {
  base_url: string;
  count: number;
  error: string | null;
}

export interface Meta {
  models: ModelInfo[];
  local: LocalStatus;
  efforts: string[];
  default_model: string;
  default_effort: string;
}

export interface SecretSetting {
  name: string;
  label: string;
  group: "models" | "local" | "search";
  configured: boolean;
  masked: string;
}

export interface LocalSettings {
  base_url: string;
  default_base_url: string;
}

/** A user-added OpenAI-compatible API. */
export interface ProviderSetting {
  id: string;
  name: string;
  base_url: string;
  models: string[];
  configured: boolean;
  masked: string;
}

export interface ProviderInput {
  id: string | null;
  name: string;
  base_url: string;
  models: string[];
  api_key: string | null;
  clear_key: boolean;
}

export interface SettingsData {
  secrets: SecretSetting[];
  local: LocalSettings;
  providers: ProviderSetting[];
}

/** true/false when the server reports it, null when unknown (found out on first use) */
export interface ModelCaps {
  name: string;
  tools: boolean | null;
  reasoning: boolean | null;
  vision: boolean | null;
}

export type TestTarget = "openai" | "exaone" | "naver" | "brave" | "local" | "custom";

export interface TestRequest {
  target: TestTarget;
  values?: Record<string, string>;
  base_url?: string;
  api_key?: string;
  provider_id?: string | null;
  model?: string;
  list_only?: boolean;
}

export interface TestResult {
  ok: boolean;
  message: string;
  ms: number;
  models: ModelCaps[];
}

export interface FoundServer {
  name: string;
  base_url: string;
  count: number;
}

export type ArtifactKind = "csv" | "md" | "json" | "html";
export type FileKind = ArtifactKind | "image" | "pdf" | "text";

export interface Artifact {
  kind: ArtifactKind;
  filename: string;
  content: string;
  /** false while the closing fence has not streamed in yet */
  complete: boolean;
  /** 0-based index among the artifacts of its message */
  index: number;
}

export type Segment =
  | { type: "text"; text: string }
  | { type: "slides"; title: string; content: string; complete: boolean }
  | ({ type: "artifact" } & Artifact);

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
  mtime: number;
}

export interface UploadedFile {
  path: string;
  name: string;
  size: number;
  kind: FileKind;
}

export type ViewerTarget =
  | { type: "artifact"; messageIndex: number; artifactIndex: number }
  | { type: "workspace"; path: string; version: number };

export type ViewerItem =
  | {
      source: "artifact";
      kind: ArtifactKind;
      filename: string;
      content: string;
      complete: boolean;
    }
  | {
      source: "workspace";
      kind: FileKind;
      path: string;
      filename: string;
      content: string | null;
      truncated?: boolean;
      loading?: boolean;
      error?: string;
    };
