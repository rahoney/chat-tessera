import { memo, useMemo } from "react";
import { parseSegments } from "../lib/artifacts";
import { formatMetrics } from "../lib/metrics";
import type { Artifact, AttachmentEvent, Message, MetricsEvent, NoticeEvent } from "../types";
import { Markdown } from "./Markdown";
import { ToolActivity } from "./ToolActivity";

function ArtifactCard({
  artifact,
  active,
  onOpen,
}: {
  artifact: Artifact;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <button type="button" className={`artifact-card${active ? " active" : ""}`} onClick={onOpen}>
      <span className={`badge ${artifact.kind}`}>{artifact.kind.toUpperCase()}</span>
      <span className="name">{artifact.filename}</span>
      <span className="muted">{artifact.complete ? "클릭하여 보기" : "작성 중…"}</span>
    </button>
  );
}

export const MessageView = memo(function MessageView({
  message,
  activeArtifact,
  activeWorkspacePath,
  onOpenArtifact,
  onOpenWorkspaceFile,
  pending,
}: {
  message: Message;
  /** artifactIndex of this message currently shown in the viewer, if any */
  activeArtifact: number | null;
  activeWorkspacePath: string | null;
  onOpenArtifact: (artifactIndex: number) => void;
  onOpenWorkspaceFile: (path: string) => void;
  pending: boolean;
}) {
  const segments = useMemo(
    () => (message.role === "assistant" ? parseSegments(message.content) : []),
    [message.role, message.content],
  );

  const notices = (message.events ?? []).filter((e): e is NoticeEvent => e.type === "notice");
  const metrics = (message.events ?? []).find((e): e is MetricsEvent => e.type === "metrics");

  if (message.role === "user") {
    const attachments = (message.events ?? []).filter(
      (e): e is AttachmentEvent => e.type === "attachment",
    );
    return (
      <div className="msg user">
        <div className="user-col">
          {attachments.length > 0 && (
            <div className="msg-attachments">
              {attachments.map((a) => (
                <button
                  key={a.path}
                  type="button"
                  className="msg-att-chip"
                  onClick={() => onOpenWorkspaceFile(a.path)}
                  title={a.path}
                >
                  📎 {a.path}
                </button>
              ))}
            </div>
          )}
          <div className="bubble">{message.content}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="msg assistant">
      <div className="assistant-body">
        {message.events && message.events.length > 0 && (
          <ToolActivity
            events={message.events}
            activeWorkspacePath={activeWorkspacePath}
            onOpenFile={onOpenWorkspaceFile}
          />
        )}
        {segments.map((s, i) =>
          s.type === "text" ? (
            <Markdown key={i} text={s.text} />
          ) : (
            <ArtifactCard
              key={i}
              artifact={s}
              active={activeArtifact === s.index}
              onOpen={() => onOpenArtifact(s.index)}
            />
          ),
        )}
        {pending && <span className="cursor" />}
        {notices.map((n) => (
          <div key={n.text} className="notice">
            ℹ {n.text}
          </div>
        ))}
        {metrics && !pending && <div className="metrics">⏱ {formatMetrics(metrics)}</div>}
      </div>
    </div>
  );
});
