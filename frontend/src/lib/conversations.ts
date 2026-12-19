import type { Conversation } from "../types";

const DAY = 86_400_000;

/** Split conversations (newest first) under 오늘 / 어제 / 지난 7일 / 이전. */
export function byDate(
  items: Conversation[],
  now: Date = new Date(),
): { label: string; items: Conversation[] }[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const out: { label: string; items: Conversation[] }[] = [];
  for (const c of items) {
    const t = c.updated_at * 1000;
    const label =
      t >= today ? "오늘" : t >= today - DAY ? "어제" : t >= today - 7 * DAY ? "지난 7일" : "이전";
    const last = out[out.length - 1];
    if (last?.label === label) last.items.push(c);
    else out.push({ label, items: [c] });
  }
  return out;
}
