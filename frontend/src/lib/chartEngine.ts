/** Draws a parsed chart with ECharts. Loaded only when an answer has a chart. */
import {
  BarChart,
  BoxplotChart,
  CandlestickChart,
  CustomChart,
  FunnelChart,
  HeatmapChart,
  LineChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  TreemapChart,
} from "echarts/charts";
import {
  GridComponent,
  MarkLineComponent,
  RadarComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
} from "echarts/components";
import { init, use as register, type EChartsCoreOption } from "echarts/core";
import { LabelLayout } from "echarts/features";
import { SVGRenderer } from "echarts/renderers";
import { BEFORE_SAVE } from "./save";
import { mix, readTokens, textOn, type Tokens } from "./tokens";
import { columnUnit, formatNumber, panels, slices, type ChartSpec } from "./visual";

register([
  BarChart,
  BoxplotChart,
  CandlestickChart,
  CustomChart,
  FunnelChart,
  HeatmapChart,
  LineChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  TreemapChart,
  GridComponent,
  MarkLineComponent,
  RadarComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  LabelLayout,
  SVGRenderer,
]);

type Option = Record<string, unknown>;
/** Units that belong on every number; others are named once, beside the title. */
const inline = (unit: string) => (/^[$₩€£¥%]$/.test(unit) ? unit : "");
const isNumber = (v: unknown): v is number => typeof v === "number";

/** Tooltip lines as text nodes: names come from the model and must never be read as HTML. */
function tip(...lines: string[]): HTMLElement {
  const box = document.createElement("div");
  for (const text of lines)
    box.append(Object.assign(document.createElement("div"), { textContent: text }));
  return box;
}

/** The colour of a series, or of one row when the block asks to point something out. */
function colour(t: Tokens, spec: ChartSpec, index: number, name: string): string {
  if (spec.highlight.length) {
    return spec.highlight.includes(name) ? t.series[0] : mix(t.edge, t.bg, 0.5);
  }
  return t.series[index] ?? t.edge;
}

function cartesian(spec: ChartSpec, t: Tokens, width: number, height: number): Option {
  const { rows, type } = spec;
  const flat = type === "hbar";
  const lines = type === "line" || type === "area";
  const stacked = type === "stacked" || (type === "area" && spec.columns.length > 1);
  const groups = stacked || flat ? [spec.columns.map((_, i) => i)] : panels(spec);
  const gap = t.size * 2.4;
  const each = (height - gap * (groups.length - 1)) / groups.length;
  const labels = rows.map((r) => r.label);
  const pointOut = spec.columns.length === 1 && spec.highlight.length > 0;

  const grid: Option[] = [];
  const xAxis: Option[] = [];
  const yAxis: Option[] = [];
  const series: Option[] = [];
  groups.forEach((group, g) => {
    const values = rows.flatMap((r) => group.map((i) => r.values[i])).filter(isNumber);
    const unit = columnUnit(spec, group[0]);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const direct = !stacked && !lines && rows.length * group.length <= (flat ? 24 : 12);
    const titled = groups.length > 1;
    grid.push({
      left: 2,
      // Room for the value written at the end of the longest bar or line.
      right: flat || (lines && !stacked) ? t.size * 3.2 : lines ? t.size : 4,
      top: g * (each + gap) + (titled ? t.size * 2.6 : t.size * 1.4),
      height: each - (titled ? t.size * 2.6 : t.size * 1.4) - 2,
      outerBoundsMode: "same",
      outerBoundsContain: "axisLabel",
    });
    const value: Option = {
      type: "value",
      gridIndex: g,
      splitNumber: titled ? 2 : 4,
      // A line may start near its values; a bar must start at zero.
      scale: type === "line" && low > 0 && high - low < high / 2,
      name: titled ? group.map((i) => spec.columns[i]).join(" · ") : undefined,
      nameLocation: "end",
      nameTextStyle: { align: "left", color: t.ink, fontWeight: 600, fontSize: t.size },
      axisLabel: {
        show: !(flat && direct),
        color: t.soft,
        fontSize: t.size * 0.9,
        formatter: (v: number) => formatNumber(v, inline(unit), true),
      },
      splitLine: { show: !(flat && direct), lineStyle: { color: t.line } },
    };
    const names: Option = {
      type: "category",
      gridIndex: g,
      data: labels,
      inverse: flat,
      boundaryGap: !lines,
      axisTick: { show: false },
      axisLine: { onZero: low >= 0, lineStyle: { color: t.edge } },
      axisLabel: {
        color: flat ? t.ink : t.soft,
        fontSize: t.size * (flat ? 1 : 0.9),
        hideOverlap: true,
        overflow: flat ? "truncate" : "break",
        width: flat ? width * 0.36 : Math.max(36, (width * 0.9) / labels.length),
        ...(!flat && labels.length <= 8 && { interval: 0 }),
      },
    };
    xAxis.push(flat ? value : names);
    yAxis.push(flat ? names : value);

    group.forEach((i, order) => {
      const color = pointOut ? t.series[0] : colour(t, spec, i, spec.columns[i]);
      const own = columnUnit(spec, i);
      const data = rows.map((r) => r.values[i]);
      const common = {
        name: spec.columns[i],
        xAxisIndex: g,
        yAxisIndex: g,
        stack: stacked ? "all" : undefined,
        tooltip: { valueFormatter: (v: unknown) => (isNumber(v) ? formatNumber(v, own) : "–") },
        itemStyle: { color },
        ...(order === 0 &&
          g === 0 &&
          spec.target && {
            markLine: {
              z: 1,
              silent: true,
              symbol: "none",
              lineStyle: { color: t.soft, width: 1.5, type: [6, 4] },
              label: {
                color: t.ink,
                fontSize: t.size * 0.9,
                position: flat ? "end" : "insideEndTop",
                formatter: `${spec.target.name} ${formatNumber(spec.target.value, inline(unit), true)}`,
              },
              data: [flat ? { xAxis: spec.target.value } : { yAxis: spec.target.value }],
            },
          }),
      };
      if (lines) {
        const end = data.findLastIndex((v) => v !== null);
        series.push({
          ...common,
          type: "line",
          data: data.map((v, at) => ({
            value: v,
            symbolSize: !stacked && (at === end || rows.length <= 12) ? 8 : 0,
            ...(at === end &&
              group.length <= 4 &&
              !stacked && {
                label: {
                  show: true,
                  position: "right",
                  color: t.ink,
                  fontWeight: 600,
                  fontSize: t.size * 0.95,
                  formatter: () => formatNumber(v ?? 0, inline(own), true),
                },
              }),
          })),
          symbol: "circle",
          itemStyle: { color, borderColor: t.bg, borderWidth: 2 },
          lineStyle: { width: 2, color, cap: "round", join: "round" },
          labelLayout: { hideOverlap: true, moveOverlap: "shiftY" },
          areaStyle: type === "area" ? { color, opacity: stacked ? 0.55 : 0.12 } : undefined,
        });
        return;
      }
      series.push({
        ...common,
        type: "bar",
        barMaxWidth: type === "histogram" ? undefined : flat ? 18 : t.size * 2.4,
        barCategoryGap: type === "histogram" ? "3%" : undefined,
        barGap: "12%",
        data: data.map((v, at) => ({
          value: v,
          itemStyle: {
            color: pointOut ? colour(t, spec, i, labels[at]) : color,
            // Round only the end that carries the value.
            borderRadius: stacked
              ? 0
              : (v ?? 0) < 0
                ? flat
                  ? [4, 0, 0, 4]
                  : [0, 0, 4, 4]
                : flat
                  ? [0, 4, 4, 0]
                  : [4, 4, 0, 0],
            ...(stacked && { borderColor: t.bg, borderWidth: 1 }),
          },
          label: {
            show: direct,
            position: (v ?? 0) < 0 ? (flat ? "left" : "bottom") : flat ? "right" : "top",
          },
        })),
        label: {
          color: t.ink,
          fontWeight: 600,
          fontSize: t.size * 0.95,
          ...(spec.target && { backgroundColor: t.bg, padding: [1, 3] }),
          formatter: ({ value: v }: { value: unknown }) =>
            isNumber(v) ? formatNumber(v, inline(own), true) : "",
        },
        labelLayout: { hideOverlap: true },
      });
    });
  });
  return {
    grid,
    xAxis,
    yAxis,
    series,
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    tooltip: {
      trigger: "axis",
      axisPointer: {
        type: lines ? "line" : "shadow",
        lineStyle: { color: t.edge, type: "solid" },
        shadowStyle: { color: t.ink, opacity: 0.05 },
      },
    },
  };
}

function waterfall(spec: ChartSpec, t: Tokens, width: number): Option {
  // "=" marks a level (a start or a sum); other rows are changes that move it.
  let level = 0;
  const bars = spec.rows.flatMap((r) => {
    const sum = r.cells[0].trim().startsWith("=") || /^(합계|총계|total)$/i.test(r.label);
    const given = sum
      ? /\d/.test(r.cells[0])
        ? Number(r.cells[0].replace(/[^\d.-]/g, ""))
        : level
      : r.values[0];
    if (given === null || !Number.isFinite(given)) return [];
    const from = sum ? 0 : level;
    level = sum ? given : level + given;
    return [{ label: r.label, from, to: level, change: given, sum }];
  });
  const shown = (b: (typeof bars)[number]) =>
    (b.sum || b.change < 0 ? "" : "+") + formatNumber(b.change, inline(spec.unit), true);
  return {
    grid: {
      left: 2,
      right: 4,
      top: t.size * 1.8,
      bottom: 2,
      outerBoundsMode: "same",
      outerBoundsContain: "axisLabel",
    },
    xAxis: {
      type: "category",
      data: bars.map((b) => b.label),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: t.edge } },
      axisLabel: {
        color: t.soft,
        fontSize: t.size * 0.9,
        interval: 0,
        overflow: "break",
        width: (width * 0.85) / Math.max(1, bars.length),
      },
    },
    yAxis: {
      type: "value",
      splitNumber: 4,
      axisLabel: {
        color: t.soft,
        fontSize: t.size * 0.9,
        formatter: (v: number) => formatNumber(v, "", true),
      },
      splitLine: { lineStyle: { color: t.line } },
    },
    tooltip: {
      trigger: "item",
      formatter: ({ dataIndex }: { dataIndex: number }) => {
        const b = bars[dataIndex];
        return tip(b.label, b.sum ? shown(b) : `${shown(b)} → ${formatNumber(b.to, spec.unit)}`);
      },
    },
    series: [
      {
        type: "custom",
        encode: { x: 0, y: [1, 2] },
        data: bars.map((b, i) => [i, b.from, b.to]),
        renderItem: (
          { dataIndex }: { dataIndex: number },
          api: { coord: (p: number[]) => number[]; size: (p: number[]) => number[] },
        ) => {
          const b = bars[dataIndex];
          const [x, y1] = api.coord([dataIndex, b.from]);
          const y2 = api.coord([dataIndex, b.to])[1];
          const w = Math.min(t.size * 2.8, api.size([1, 0])[0] * 0.6);
          const top = Math.min(y1, y2);
          return {
            type: "group",
            children: [
              {
                type: "rect",
                shape: {
                  x: x - w / 2,
                  y: top,
                  width: w,
                  height: Math.max(1.5, Math.abs(y1 - y2)),
                  r: 3,
                },
                style: { fill: b.sum ? t.series[0] : b.change < 0 ? t.series[6] : t.series[2] },
              },
              {
                type: "text",
                style: {
                  text: shown(b),
                  x,
                  y: top - 4,
                  align: "center",
                  verticalAlign: "bottom",
                  fill: t.ink,
                  font: `600 ${t.size * 0.95}px ${t.font}`,
                },
              },
            ],
          };
        },
      },
    ],
  };
}

function points(spec: ChartSpec, t: Tokens): Option {
  const bubble = spec.type === "bubble";
  const at = bubble ? 3 : 2;
  const groups = [...new Set(spec.rows.map((r) => r.cells[at] ?? ""))];
  const biggest = Math.max(...spec.rows.map((r) => Math.abs(r.values[2] ?? 0)), 0) || 1;
  const axis = (i: number, extra: Option) => ({
    type: "value",
    scale: true,
    splitNumber: 4,
    name: spec.columns[i],
    nameTextStyle: { color: t.soft, fontSize: t.size * 0.9 },
    axisLabel: {
      color: t.soft,
      fontSize: t.size * 0.9,
      formatter: (v: number) => formatNumber(v, "", true),
    },
    axisLine: { show: false },
    splitLine: { lineStyle: { color: t.line } },
    // Room so that the biggest marks and their names are not cut.
    boundaryGap: bubble ? ["14%", "14%"] : ["6%", "6%"],
    ...extra,
  });
  return {
    grid: {
      left: 2,
      right: t.size * 2,
      top: t.size * 2.4,
      bottom: t.size * 2,
      outerBoundsMode: "same",
      outerBoundsContain: "axisLabel",
    },
    xAxis: axis(0, { nameLocation: "middle", nameGap: t.size * 2 }),
    yAxis: axis(1, {
      nameLocation: "end",
      nameTextStyle: { color: t.soft, fontSize: t.size * 0.9, align: "left" },
    }),
    tooltip: {
      trigger: "item",
      formatter: ({ data }: { data: { row: number } }) => {
        const r = spec.rows[data.row];
        return tip(r.label, ...spec.columns.slice(0, at).map((c, i) => `${c}: ${r.cells[i]}`));
      },
    },
    series: groups.map((name, g) => ({
      type: "scatter",
      name,
      itemStyle: {
        color: t.series[g] ?? t.edge,
        opacity: bubble ? 0.72 : 1,
        borderColor: t.bg,
        borderWidth: 2,
      },
      data: spec.rows.flatMap((r, row) => {
        const [x, y, size] = r.values;
        if ((r.cells[at] ?? "") !== name || !isNumber(x) || !isNumber(y)) return [];
        // The area, not the width, follows the value.
        const symbolSize = bubble ? 12 + 44 * Math.sqrt(Math.abs(size ?? 0) / biggest) : 12;
        return [{ value: [x, y], name: r.label, row, symbolSize }];
      }),
      label: {
        show: spec.rows.length <= 14,
        position: "top",
        color: t.ink,
        fontSize: t.size * 0.9,
        formatter: "{b}",
      },
      labelLayout: { hideOverlap: true },
    })),
  };
}

function heatmap(spec: ChartSpec, t: Tokens): Option {
  const values = spec.rows.flatMap((r) => r.values).filter(isNumber);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const both = low < 0 && high > 0;
  const edge = Math.max(Math.abs(low), Math.abs(high));
  const faint = mix(t.series[0], t.bg, 0.1);
  const ramp = both ? [t.series[6], mix(t.edge, t.bg, 0.15), t.series[0]] : [faint, t.series[0]];
  const shade = (v: number) => {
    if (both) return mix(v < 0 ? ramp[0] : ramp[2], ramp[1], Math.abs(v) / edge);
    return mix(t.series[0], faint, high === low ? 1 : (v - low) / (high - low));
  };
  const axis = { type: "category", axisTick: { show: false }, axisLine: { show: false } };
  const label = { color: t.ink, fontSize: t.size * 0.9 };
  return {
    grid: {
      left: 2,
      right: 2,
      top: 2,
      bottom: 2,
      outerBoundsMode: "same",
      outerBoundsContain: "axisLabel",
    },
    xAxis: {
      ...axis,
      position: "top",
      data: spec.columns,
      axisLabel: { ...label, hideOverlap: true },
    },
    yAxis: { ...axis, inverse: true, data: spec.rows.map((r) => r.label), axisLabel: label },
    visualMap: {
      show: false,
      type: "continuous",
      min: both ? -edge : low,
      max: both ? edge : high === low ? high + 1 : high,
      inRange: { color: ramp },
    },
    tooltip: {
      trigger: "item",
      formatter: ({ value: [x, y, v] }: { value: number[] }) =>
        tip(`${spec.rows[y].label} · ${spec.columns[x]}`, formatNumber(v, spec.unit)),
    },
    series: [
      {
        type: "heatmap",
        itemStyle: { borderColor: t.bg, borderWidth: 2, borderRadius: 4 },
        data: spec.rows.flatMap((r, y) =>
          r.values.flatMap((v, x) =>
            v === null ? [] : [{ value: [x, y, v], label: { color: textOn(shade(v)) } }],
          ),
        ),
        label: {
          show: values.length <= 84,
          fontSize: t.size * 0.9,
          formatter: ({ value }: { value: number[] }) => formatNumber(value[2], "", true),
        },
      },
    ],
  };
}

function option(spec: ChartSpec, t: Tokens, width: number, height: number): Option {
  const { rows, type, unit } = spec;
  const one = rows.flatMap((r) => (r.values[0] ? [{ name: r.label, value: r.values[0] }] : []));
  const item = {
    trigger: "item",
    formatter: ({ name, value }: { name: string; value: number }) =>
      tip(name, formatNumber(value, unit)),
  };
  switch (type) {
    case "donut": {
      const parts = slices(spec);
      const total = parts.reduce((sum, s) => sum + s.value, 0);
      const share = (v: number) => `${Number(((v / total) * 100).toFixed(1))}%`;
      return {
        tooltip: {
          trigger: "item",
          formatter: ({ name, value }: { name: string; value: number }) =>
            // Values that are already shares of 100 need no second percentage.
            tip(
              name,
              formatNumber(value, unit) + (Math.abs(total - 100) < 0.6 ? "" : ` · ${share(value)}`),
            ),
        },
        series: [
          {
            type: "pie",
            radius: width >= 440 ? ["46%", "74%"] : ["56%", "90%"],
            center: ["50%", "50%"],
            startAngle: 90,
            itemStyle: { borderColor: t.bg, borderWidth: 2, borderRadius: 4 },
            // Where names do not fit beside the ring, a list below it carries them (see .viz-shares).
            label: {
              show: width >= 440,
              color: t.ink,
              fontSize: t.size,
              lineHeight: t.size * 1.5,
              formatter: ({ name, value }: { name: string; value: number }) =>
                `{b|${share(value)}}  ${name}`,
              rich: { b: { fontWeight: 650, fontSize: t.size * 1.15, color: t.ink } },
            },
            labelLine: { lineStyle: { color: t.edge }, length: 10, length2: 10 },
            data: parts.map((s, i) => ({ ...s, itemStyle: { color: colour(t, spec, i, s.name) } })),
          },
        ],
      };
    }
    case "treemap":
      return {
        tooltip: item,
        series: [
          {
            type: "treemap",
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            itemStyle: { borderColor: t.bg, borderWidth: 0, gapWidth: 2 },
            // Large areas in full colour are loud, so they are toned down.
            data: [...one]
              .sort((a, b) => b.value - a.value)
              .map((s, i) => {
                const color = mix(colour(t, spec, i, s.name), t.bg, 0.8);
                return {
                  ...s,
                  itemStyle: { color, borderRadius: 4 },
                  label: { color: textOn(color) },
                };
              }),
            label: {
              fontSize: t.size,
              lineHeight: t.size * 1.5,
              formatter: ({ name, value }: { name: string; value: number }) =>
                `${name}\n${formatNumber(value, unit, true)}`,
            },
          },
        ],
      };
    case "funnel": {
      const top = one[0]?.value ?? 1;
      return {
        tooltip: item,
        series: [
          {
            type: "funnel",
            sort: "none",
            gap: 3,
            left: 0,
            width: "56%",
            top: 0,
            bottom: 0,
            minSize: "8%",
            itemStyle: { borderWidth: 0 },
            labelLine: { length: 14, lineStyle: { color: t.edge } },
            label: {
              position: "right",
              color: t.ink,
              fontSize: t.size,
              formatter: ({ name, value }: { name: string; value: number }) =>
                `${name}  {b|${formatNumber(value, unit, true)}}  {s|${Math.round((value / top) * 100)}%}`,
              rich: {
                b: { fontWeight: 650, color: t.ink, fontSize: t.size },
                s: { color: t.soft, fontSize: t.size },
              },
            },
            data: one.map((s, i) => ({
              ...s,
              itemStyle: { color: mix(t.series[0], t.bg, 1 - (i / Math.max(one.length, 4)) * 0.6) },
            })),
          },
        ],
      };
    }
    case "radar": {
      const all = rows.flatMap((r) => r.values).filter(isNumber);
      return {
        tooltip: {
          trigger: "item",
          valueFormatter: (v: unknown) => (isNumber(v) ? formatNumber(v, unit) : "–"),
        },
        radar: {
          radius: "72%",
          splitNumber: 4,
          indicator: rows.map((r) => ({
            name: r.label,
            max: Math.max(...all),
            min: Math.min(0, ...all),
          })),
          axisName: { color: t.ink, fontSize: t.size },
          splitArea: { show: false },
          splitLine: { lineStyle: { color: t.line } },
          axisLine: { lineStyle: { color: t.line } },
        },
        series: [
          {
            type: "radar",
            symbolSize: 6,
            data: spec.columns.map((name, i) => {
              const color = colour(t, spec, i, name);
              return {
                name,
                value: rows.map((r) => r.values[i]),
                itemStyle: { color },
                lineStyle: { width: 2, color },
                areaStyle: { color, opacity: 0.12 },
              };
            }),
          },
        ],
      };
    }
    case "sankey": {
      const names = [...new Set(rows.flatMap((r) => [r.label, r.cells[0]]))];
      return {
        tooltip: {
          trigger: "item",
          formatter: ({
            name,
            value,
            data,
          }: {
            name: string;
            value: number;
            data: Record<string, string>;
          }) =>
            tip(data.source ? `${data.source} → ${data.target}` : name, formatNumber(value, unit)),
        },
        series: [
          {
            type: "sankey",
            left: 0,
            right: t.size * 7,
            top: 4,
            bottom: 4,
            nodeWidth: 12,
            nodeGap: 12,
            draggable: false,
            lineStyle: { color: "source", opacity: 0.28 },
            label: {
              color: t.ink,
              fontSize: t.size,
              formatter: ({ name, value }: { name: string; value: number }) =>
                `${name} {v|${formatNumber(value, inline(unit), true)}}`,
              rich: { v: { color: t.soft, fontSize: t.size } },
            },
            data: names.map((name, i) => ({
              name,
              itemStyle: { color: t.series[i] ?? t.edge, borderWidth: 0 },
            })),
            links: rows.flatMap((r) =>
              r.values[1] ? [{ source: r.label, target: r.cells[0], value: r.values[1] }] : [],
            ),
          },
        ],
      };
    }
    case "box":
    case "candle": {
      const full = rows.filter((r) => r.values.slice(0, type === "box" ? 5 : 4).every(isNumber));
      return {
        grid: {
          left: 2,
          right: 4,
          top: t.size,
          bottom: 2,
          outerBoundsMode: "same",
          outerBoundsContain: "axisLabel",
        },
        xAxis: {
          type: "category",
          data: full.map((r) => r.label),
          axisTick: { show: false },
          axisLine: { lineStyle: { color: t.edge } },
          axisLabel: { color: t.soft, fontSize: t.size * 0.9, hideOverlap: true },
        },
        yAxis: {
          type: "value",
          scale: true,
          boundaryGap: ["6%", "6%"],
          splitNumber: 4,
          axisLabel: {
            color: t.soft,
            fontSize: t.size * 0.9,
            formatter: (v: number) => formatNumber(v, "", true),
          },
          splitLine: { lineStyle: { color: t.line } },
        },
        tooltip: {
          trigger: "item",
          formatter: ({ dataIndex }: { dataIndex: number }) =>
            tip(
              full[dataIndex].label,
              ...spec.columns.map((c, i) => `${c}: ${full[dataIndex].cells[i]}`),
            ),
        },
        series: [
          type === "box"
            ? {
                type: "boxplot",
                boxWidth: [8, 36],
                itemStyle: {
                  color: mix(t.series[0], t.bg, 0.18),
                  borderColor: t.series[0],
                  borderWidth: 1.5,
                },
                data: full.map((r) => r.values.slice(0, 5)),
              }
            : {
                type: "candlestick",
                barMaxWidth: 16,
                // Korean markets: warm for a rise, cool for a fall.
                itemStyle: {
                  color: t.series[3],
                  borderColor: t.series[3],
                  color0: t.series[0],
                  borderColor0: t.series[0],
                },
                // Rows are open, high, low, close; ECharts wants open, close, low, high.
                data: full.map(({ values: [open, high, low, close] }) => [open, close, low, high]),
              },
        ],
      };
    }
    case "waterfall":
      return waterfall(spec, t, width);
    case "scatter":
    case "bubble":
      return points(spec, t);
    case "heatmap":
      return heatmap(spec, t);
    default:
      return cartesian(spec, t, width, height);
  }
}

/** Draw into `box` and follow its size. `still` skips motion, for printing. */
export function drawChart(
  box: HTMLElement,
  first: ChartSpec,
  still: boolean,
): { update: (spec: ChartSpec) => void; dispose: () => void } {
  let chart: ReturnType<typeof init> | undefined;
  let spec = first;
  const calm = still || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const draw = () => {
    if (!box.clientWidth || !box.clientHeight) return;
    if (chart) chart.resize();
    else chart = init(box, null, { renderer: "svg" });
    const t = readTokens(box);
    const { tooltip, ...rest } = option(spec, t, box.clientWidth, box.clientHeight);
    const full: EChartsCoreOption = {
      animation: !calm,
      animationDuration: 420,
      animationDurationUpdate: 260,
      textStyle: { fontFamily: t.font },
      ...rest,
      tooltip: {
        confine: true,
        backgroundColor: t.raise,
        borderColor: t.line,
        borderWidth: 1,
        padding: [8, 12],
        textStyle: { color: t.ink, fontSize: 13 },
        extraCssText: "box-shadow: var(--pop); border-radius: 10px;",
        ...(tooltip as Option),
      },
    };
    chart.setOption(full, { notMerge: true });
  };
  const observer = new ResizeObserver(draw);
  observer.observe(box);
  // Saving takes the drawing as it stands: the mark of a bar last pointed at must go first.
  const clean = () => {
    chart?.dispatchAction({ type: "hideTip" });
    chart?.dispatchAction({ type: "updateAxisPointer", currTrigger: "leave" });
    chart?.getZr().refreshImmediately();
  };
  box.addEventListener(BEFORE_SAVE, clean);
  return {
    update: (next) => {
      spec = next;
      draw();
    },
    dispose: () => {
      observer.disconnect();
      box.removeEventListener(BEFORE_SAVE, clean);
      chart?.dispose();
    },
  };
}
