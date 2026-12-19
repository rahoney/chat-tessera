import type { MetricsEvent } from "../types";

function seconds(ms: number): string {
  return ms < 10_000 ? `${(ms / 1000).toFixed(2)}s` : `${(ms / 1000).toFixed(1)}s`;
}

/** Compact one-line summary, e.g. "TTFT 0.42s · 총 3.1s · 입력 812 / 출력 240 tok · 38.5 tok/s". */
export function formatMetrics(m: Omit<MetricsEvent, "type">): string {
  const parts: string[] = [];
  if (m.ttft_ms !== null) parts.push(`TTFT ${seconds(m.ttft_ms)}`);
  parts.push(`총 ${seconds(m.total_ms)}`);
  if (m.input_tokens !== null || m.output_tokens !== null) {
    parts.push(`입력 ${m.input_tokens ?? "?"} / 출력 ${m.output_tokens ?? "?"} tok`);
  }
  if (m.tps !== null) parts.push(`${m.tps.toFixed(1)} tok/s`);
  if (m.steps > 1) parts.push(`${m.steps}단계`);
  return parts.join(" · ");
}
