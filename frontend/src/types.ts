export type Role = "user" | "assistant";

export interface ToolEvent {
  type: "tool";
  id: string;
  name: string;
  summary: string;
  status: "running" | "ok" | "error" | "stopped";
  result?: string;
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

export type MessageEvent = ToolEvent | FileEvent | AttachmentEvent;

export interface Message {
  role: Role;
  content: string;
  events?: MessageEvent[];
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  effort: string;
  created_at: number;
  updated_at: number;
}

export interface ModelInfo {
  id: string;
  label: string;
  available: boolean;
}

export interface Meta {
  models: ModelInfo[];
  efforts: string[];
  default_model: string;
  default_effort: string;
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

export type Segment = { type: "text"; text: string } | ({ type: "artifact" } & Artifact);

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
