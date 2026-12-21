import { ChevronsDownUp, ChevronsUpDown, ImageDown } from "lucide-react";
import { useRef, useState } from "react";
import { withOwnBase } from "../lib/artifacts";
import { KIT_CSS, usesAppLook } from "../lib/infographic";
import { savePagePng } from "../lib/save";
import { toast } from "./Feedback";

const TOKENS = ["bg", "side", "fill", "line", "edge", "ink", "soft", "jjok"].concat(
  Array.from({ length: 8 }, (_, i) => `c${i + 1}`),
);

/**
 * The page with nothing that reaches the network: an answer may quote web pages, and a hidden image
 * address must not be able to carry text out when the preview opens by itself.
 */
function guarded(html: string): string {
  const style = getComputedStyle(document.documentElement);
  // A page that uses the app's colours or its infographic parts follows light and dark; any other page
  // stands on white paper. `html` as well as `:root`: saved as a picture, the page is not the root.
  const colours = TOKENS.map((t) => `--${t}:${style.getPropertyValue(`--${t}`)}`).join(";");
  const base = usesAppLook(html)
    ? `:root,html{${colours};background:var(--bg)}body{background:var(--bg);color:var(--ink)}`
    : ":root,html{color-scheme:light;background:#fff}body{background:#fff;color:#15181d}";
  return withOwnBase(
    `<!doctype html><meta charset="utf-8">` +
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">` +
      `<style>${base}body{margin:0;padding:20px;font:16px/1.65 "Pretendard Variable",Pretendard,"Malgun Gothic",system-ui,sans-serif;word-break:keep-all}*{box-sizing:border-box}img,svg{max-width:100%}${KIT_CSS}</style>` +
      html.replace(/^\s*<!doctype[^>]*>/i, ""),
  );
}

/** Taller pages scroll inside the answer until the reader opens them out. */
const TALL = 720;

export function HtmlPreview({ html, title }: { html: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(240);
  const [full, setFull] = useState(false);
  const save = async () => {
    try {
      const page = frame.current?.contentDocument;
      if (!page) throw new Error("no page");
      await savePagePng(page, title.replace(/\.html?$/i, ""), "인포그래픽");
    } catch {
      toast("그림을 저장하지 못했습니다.");
    }
  };
  return (
    <figure className="viz viz-open viz-page">
      <div className="viz-tools">
        {height > TALL && (
          <button type="button" aria-expanded={full} onClick={() => setFull((v) => !v)}>
            {full ? <ChevronsDownUp aria-hidden /> : <ChevronsUpDown aria-hidden />}
            {full ? "접기" : "펼치기"}
          </button>
        )}
        <button type="button" title="PNG 그림으로 저장" onClick={() => void save()}>
          <ImageDown aria-hidden />
          PNG
        </button>
      </div>
      <iframe
        ref={frame}
        className="page"
        title={title}
        // No scripts run inside, so reading the page's height from here is safe.
        sandbox="allow-same-origin"
        srcDoc={guarded(html)}
        style={{ height: full ? height : Math.min(TALL, height) }}
        onLoad={(e) => {
          const page = e.currentTarget.contentDocument;
          if (!page?.body) return;
          const measure = () => {
            const root = page.documentElement;
            // A page wider than the answer scrolls sideways; leave room for that scrollbar.
            const bar = root.scrollWidth > root.clientWidth ? 17 : 0;
            setHeight(Math.max(80, root.offsetHeight + bar));
          };
          measure();
          // Links would replace the preview with another site; those to a part of the page may go.
          page.addEventListener("click", (c) => {
            const link = (c.target as Element).closest?.("a[href]");
            if (link && !link.getAttribute("href")?.startsWith("#")) c.preventDefault();
          });
          new ResizeObserver(measure).observe(page.body);
        }}
      />
    </figure>
  );
}
