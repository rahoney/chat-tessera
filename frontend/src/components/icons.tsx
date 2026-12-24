import {
  File,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  MessageSquare,
} from "lucide-react";
import type { CSSProperties } from "react";
import type { FileKind } from "../types";

const FILE_ICON = {
  csv: FileSpreadsheet,
  md: FileText,
  json: FileCode,
  html: FileCode,
  image: FileImage,
  pdf: FileText,
  text: File,
};

export function FileIcon({ kind, className }: { kind: FileKind; className?: string }) {
  const Icon = FILE_ICON[kind];
  return <Icon className={className} aria-hidden strokeWidth={1.6} />;
}

export const GROUP_COLORS = ["쪽", "청록", "이끼", "흙", "자두", "먹"];

const tint = (color: number): CSSProperties => ({ color: `var(--g${color})` });

/** The colour says which group, the shape says its state: open or closed, solid or pale when empty. */
export function GroupIcon({
  color,
  open = false,
  empty = false,
}: {
  color: number;
  open?: boolean;
  empty?: boolean;
}) {
  const Icon = open ? FolderOpen : Folder;
  return (
    <Icon
      aria-hidden
      style={tint(color)}
      fill="currentColor"
      fillOpacity={empty ? 0.2 : open ? 0.35 : 1}
    >
      {open && !empty && (
        // the front flap, solid over the paler back
        <path
          d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4Z"
          fillOpacity={1}
          stroke="none"
        />
      )}
    </Icon>
  );
}

/** Filled in the group's colour inside a group, an empty outline without one. */
export function ChatIcon({ color }: { color: number | null }) {
  return color === null ? (
    <MessageSquare aria-hidden className="text-soft" />
  ) : (
    <MessageSquare aria-hidden style={tint(color)} fill="currentColor" />
  );
}

export type NodeState = "now" | "done" | "ok" | "bad" | "stopped";

/** A stop on the work line beside an answer. */
export function Node({ state }: { state: NodeState }) {
  return (
    <span className={`node ${state}`}>
      <svg viewBox="0 0 18 18" aria-hidden="true">
        {state === "now" && (
          <>
            <circle cx="9" cy="9" r="6" opacity=".25" />
            <circle className="orbit" cx="9" cy="9" r="6" strokeDasharray="12 40" />
          </>
        )}
        {state === "done" && <circle cx="9" cy="9" r="4" />}
        {(state === "ok" || state === "bad" || state === "stopped") && (
          <circle cx="9" cy="9" r="7" />
        )}
        {state === "ok" && <path d="M6 9.2l2.2 2.2L12.2 7" />}
        {state === "bad" && <path d="M9 5.5v4M9 12.3v.01" />}
        {state === "stopped" && <path d="M7 7h4v4H7z" />}
      </svg>
    </span>
  );
}
