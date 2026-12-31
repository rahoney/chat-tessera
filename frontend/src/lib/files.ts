import type { FileKind } from "../types";

const KIND: Record<string, FileKind> = {
  csv: "csv",
  tsv: "csv",
  md: "md",
  markdown: "md",
  json: "json",
  jsonl: "json",
  html: "html",
  htm: "html",
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  svg: "image",
  pdf: "pdf",
};

export function kindFromPath(path: string): FileKind {
  return KIND[path.split(".").pop()?.toLowerCase() ?? ""] ?? "text";
}

/** Folder of a conversation's files, see backend/workspace.py. */
export const chatFolder = (id: string): string => `chats/${id}`;

const IN_CHAT = /^chats\/([0-9a-f]{32})(?:\/(.*))?$/;

/** Which conversation a file belongs to (null: shared by all) and its path in there. */
export function splitPath(path: string): { chat: string | null; path: string } {
  const m = IN_CHAT.exec(path);
  return m ? { chat: m[1], path: m[2] ?? "" } : { chat: null, path };
}

/** Id for a conversation that is not saved yet, in the form the server uses. */
export function newChatId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function baseName(path: string): string {
  return path.split("/").pop() || path;
}
