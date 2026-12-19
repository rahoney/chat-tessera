import { useState } from "react";

const TOKENS = ["bg", "side", "fill", "line", "edge", "ink", "soft", "jjok"].concat(
  Array.from({ length: 8 }, (_, i) => `c${i + 1}`),
);

/**
 * The page with nothing that reaches the network: an answer may quote web pages, and a hidden image
 * address must not be able to carry text out when the preview opens by itself.
 */
function guarded(html: string): string {
  const style = getComputedStyle(document.documentElement);
  // A page that uses the app's colours follows light and dark; any other page stands on white paper.
  const own = /var\(--(?:bg|side|fill|line|edge|ink|soft|jjok|c[1-8])\b/.test(html);
  const colours = TOKENS.map((t) => `--${t}:${style.getPropertyValue(`--${t}`)}`).join(";");
  const base = own
    ? `:root{${colours}}body{background:var(--bg);color:var(--ink)}`
    : ":root{color-scheme:light}body{background:#fff;color:#15181d}";
  return (
    `<!doctype html><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">` +
    `<style>${base}body{margin:0;padding:20px;font:16px/1.65 "Pretendard Variable",Pretendard,"Malgun Gothic",system-ui,sans-serif;word-break:keep-all}*{box-sizing:border-box}img,svg{max-width:100%}</style>` +
    html.replace(/^\s*<!doctype[^>]*>/i, "")
  );
}

export function HtmlPreview({ html, title }: { html: string; title: string }) {
  const [height, setHeight] = useState(240);
  return (
    <iframe
      className="page"
      title={title}
      // No scripts run inside, so reading the page's height from here is safe.
      sandbox="allow-same-origin"
      srcDoc={guarded(html)}
      style={{ height }}
      onLoad={(e) => {
        const page = e.currentTarget.contentDocument;
        if (!page?.body) return;
        const measure = () => {
          const root = page.documentElement;
          // A page wider than the answer scrolls sideways; leave room for that scrollbar.
          const bar = root.scrollWidth > root.clientWidth ? 17 : 0;
          setHeight(Math.min(720, Math.max(80, root.offsetHeight + bar)));
        };
        measure();
        // Links would replace the preview with another site.
        page.addEventListener("click", (c) => {
          if ((c.target as Element).closest?.("a[href]")) c.preventDefault();
        });
        new ResizeObserver(measure).observe(page.body);
      }}
    />
  );
}
