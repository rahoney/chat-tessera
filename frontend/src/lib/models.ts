import type { Meta, ModelInfo } from "../types";

export const EFFORT_LABEL: Record<string, string> = {
  low: "낮음",
  medium: "보통",
  high: "높음",
  xhigh: "최고",
};

/** Name to show for a model id, also when it is no longer in the list. */
export function modelName(meta: Meta, id: string): string {
  return meta.models.find((m) => m.id === id)?.label ?? id.replace(/^(local|custom:[^:]*):/, "");
}

/** Model to start with: the last one used, else the default, else any that works. */
export function startModel(meta: Meta, saved: string | null): string {
  const usable = (id: string | null) => meta.models.some((m) => m.id === id && m.available);
  if (saved && usable(saved)) return saved;
  if (usable(meta.default_model)) return meta.default_model;
  return meta.models.find((m) => m.available)?.id ?? meta.default_model;
}

/** Model picker groups: built-in APIs, each user-added API, then the local server. */
export function groupModels(meta: Meta): { label: string; models: ModelInfo[] }[] {
  const groups = new Map<string, ModelInfo[]>([["API", []]]);
  const local: ModelInfo[] = [];
  for (const m of meta.models) {
    if (m.provider === "local") {
      local.push(m);
      continue;
    }
    const label = m.provider === "custom" ? (m.group ?? "추가 API") : "API";
    groups.set(label, [...(groups.get(label) ?? []), m]);
  }
  const localLabel = meta.local.error ? "로컬 (연결 안 됨)" : `로컬 (${meta.local.count}개)`;
  return [
    ...Array.from(groups, ([label, models]) => ({ label, models })),
    { label: localLabel, models: local },
  ];
}
