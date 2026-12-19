import { useSyncExternalStore } from "react";

/** Colours and type that drawn figures take from the page, read where the figure stands. */
export interface Tokens {
  ink: string;
  soft: string;
  line: string;
  edge: string;
  bg: string;
  raise: string;
  fill: string;
  /** colours of series, in a fixed order */
  series: string[];
  font: string;
  size: number;
}

export function readTokens(element: Element): Tokens {
  const style = getComputedStyle(element);
  const get = (name: string) => style.getPropertyValue(`--${name}`).trim();
  return {
    ink: get("ink"),
    soft: get("soft"),
    line: get("line"),
    edge: get("edge"),
    bg: get("bg"),
    raise: get("raise"),
    fill: get("fill"),
    series: Array.from({ length: 8 }, (_, i) => get(`c${i + 1}`)),
    font: style.fontFamily,
    size: parseFloat(style.fontSize),
  };
}

/** Also reads `#fff`: the build shortens the colours of the style sheet. */
function rgb(hex: string): number[] {
  const full = hex.length === 4 ? hex.replace(/[^#]/g, "$&$&") : hex;
  return [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16));
}

/** `share` (0–1) of colour `a` on top of colour `b`; both `#rrggbb`. */
export function mix(a: string, b: string, share: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return (
    "#" +
    x
      .map((v, i) =>
        Math.round(v * share + y[i] * (1 - share))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Text that stays readable on a filled shape. */
export function textOn(fill: string): string {
  const l = luminance(fill);
  return 1.05 / (l + 0.05) > (l + 0.05) / (luminance("#15181d") + 0.05) ? "#ffffff" : "#15181d";
}

const scheme = matchMedia("(prefers-color-scheme: dark)");
const subscribe = (notify: () => void) => {
  scheme.addEventListener("change", notify);
  return () => scheme.removeEventListener("change", notify);
};

/** Redraws the caller when the system switches between light and dark. */
export const useDark = () => useSyncExternalStore(subscribe, () => scheme.matches);
