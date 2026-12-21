import type { FileEvent, MessageEvent, MetricsEvent, ToolEvent } from "../types";

export interface SsePayload {
  user_id?: number;
  delta?: string;
  tool?: Omit<ToolEvent, "type">;
  file?: Omit<FileEvent, "type">;
  metrics?: Omit<MetricsEvent, "type">;
  notice?: string;
  error?: string;
  done?: boolean;
}

/** Parse complete SSE frames from a buffered chunk, returning parsed payloads and remaining tail. */
export function takeSsePayloads(buffer: string): { payloads: SsePayload[]; rest: string } {
  const payloads: SsePayload[] = [];
  let rest = buffer;
  let idx: number;
  while ((idx = rest.indexOf("\n\n")) >= 0) {
    const block = rest.slice(0, idx);
    rest = rest.slice(idx + 2);
    for (const line of block.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const raw = line.slice(5).trim();
      if (!raw) continue;
      payloads.push(JSON.parse(raw) as SsePayload);
    }
  }
  return { payloads, rest };
}

/** Upsert a running->ok/error tool event into an assistant message's event log. */
/** The tool as reported, with the times this browser saw it start and finish. */
export function timeTool(
  events: MessageEvent[] | undefined,
  tool: Omit<ToolEvent, "type">,
  now = Date.now(),
): Omit<ToolEvent, "type"> {
  const seen = events?.find((e): e is ToolEvent => e.type === "tool" && e.id === tool.id);
  const started = seen?.started ?? now;
  return tool.status === "running"
    ? { ...tool, started }
    : { ...tool, started, ended: seen?.ended ?? now };
}

export function upsertToolEvent(
  events: MessageEvent[] | undefined,
  tool: Omit<ToolEvent, "type">,
): MessageEvent[] {
  const next = [...(events ?? [])];
  const entry: ToolEvent = { type: "tool", ...tool };
  const idx = next.findIndex((e) => e.type === "tool" && e.id === tool.id);
  if (idx >= 0) next[idx] = entry;
  else next.push(entry);
  return next;
}
