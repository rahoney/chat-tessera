import type { Meta, ModelInfo } from "../types";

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
