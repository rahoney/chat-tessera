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

export function baseName(path: string): string {
  return path.split("/").pop() || path;
}
