import type { ErrorEvent, Message, ToolEvent } from "../types";

/** One question with its answer, as shown on screen. */
export interface Turn {
  /** index of the question in the message list (or of the answer when there is no question) */
  index: number;
  question: Message | null;
  answer: Message | null;
}

export function toTurns(messages: Message[]): Turn[] {
  const turns: Turn[] = [];
  messages.forEach((m, index) => {
    const last = turns[turns.length - 1];
    if (m.role === "user") turns.push({ index, question: m, answer: null });
    else if (last && !last.answer) last.answer = m;
    else turns.push({ index, question: null, answer: m });
  });
  return turns;
}

export type AnswerState = "live" | "done" | "stopped" | "failed";

export function answerState(answer: Message | null, live: boolean): AnswerState {
  if (live) return "live";
  if (!answer || answer.events?.some((e) => e.type === "stopped")) return "stopped";
  if (answer.events?.some((e) => e.type === "error")) return "failed";
  return "done";
}

export function errorText(answer: Message | null): string {
  return answer?.events?.find((e): e is ErrorEvent => e.type === "error")?.text ?? "";
}

export const TOOL_LABEL: Record<string, string> = {
  web_search: "웹 검색",
  fetch_url: "페이지 읽기",
  list_files: "폴더 확인",
  read_file: "파일 읽기",
  write_file: "파일 저장",
  edit_file: "파일 수정",
};

export function toolLabel(name: string): string {
  return TOOL_LABEL[name] ?? name;
}

/** e.g. "웹 검색 · 파일 저장": what was done, each kind once, in order. */
export function summarizeTools(tools: ToolEvent[]): string {
  return [...new Set(tools.map((t) => toolLabel(t.name)))].join(" · ") || "생각함";
}
