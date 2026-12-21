import type { Artifact, ArtifactKind, Segment } from "../types";

const KIND_BY_LANG: Record<string, ArtifactKind> = {
  csv: "csv",
  md: "md",
  markdown: "md",
  json: "json",
  html: "html",
};

const EXT: Record<ArtifactKind, string> = { csv: "csv", md: "md", json: "json", html: "html" };

export const MIME: Record<ArtifactKind, string> = {
  csv: "text/csv",
  md: "text/markdown",
  json: "application/json",
  html: "text/html",
};

const OPEN_RE = /^ {0,3}(`{3,})\s*([\w+-]*)\s*(.*)$/;

/** Pages of only HTML and CSS are shown in the answer; others run when the user opens them. */
export const isStaticHtml = (html: string) =>
  !/<(?:script|iframe|object|embed|link|base|form)\b|<meta[^>]+refresh|\son\w+\s*=/i.test(html);

/**
 * A page given as text takes the address of the page around it, so its `#section` links would load
 * this app inside the frame, which then shows white. Its own base address keeps them in the page.
 * A page that names its own base keeps it.
 */
export function withOwnBase(html: string): string {
  if (/<base\b/i.test(html)) return html;
  const tag = '<base href="about:srcdoc">';
  const head = /<head\b[^>]*>/i.exec(html);
  if (head)
    return (
      html.slice(0, head.index + head[0].length) + tag + html.slice(head.index + head[0].length)
    );
  // after a doctype, so the page keeps its standards mode; the parser moves it into the head
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  return doctype ? doctype[0] + tag + html.slice(doctype[0].length) : tag + html;
}

function parseTitle(info: string): string | undefined {
  const m = /(?:title|filename|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(info);
  const name = m?.[1] ?? m?.[2] ?? m?.[3];
  return name?.trim() || undefined;
}

/**
 * Split markdown into plain-text segments and file-like artifact segments
 * (fenced blocks tagged csv/md/json/html). Tolerates an unterminated fence so it
 * can be called on partially streamed text. A closing fence must be at least as
 * long as the opening one, so ````md can contain ``` blocks. Slides hold charts, so inside them a
 * tagged fence opens a block of its own even when the outer fence is just as short.
 */
export function parseSegments(source: string): Segment[] {
  const segments: Segment[] = [];
  const lines = source.split("\n");
  let text: string[] = [];
  let artifactCount = 0;
  let otherFence: number | null = null; // length of an open non-artifact fence

  const flushText = () => {
    if (text.length) segments.push({ type: "text", text: text.join("\n") });
    text = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const open = OPEN_RE.exec(line);

    if (otherFence !== null) {
      text.push(line);
      const close = /^ {0,3}(`{3,})\s*$/.exec(line);
      if (close && close[1].length >= otherFence) otherFence = null;
      continue;
    }
    if (!open) {
      text.push(line);
      continue;
    }

    const [, fence, lang, info] = open;
    const kind = KIND_BY_LANG[lang.toLowerCase()];
    const slides = lang.toLowerCase() === "slides";
    if (!kind && !slides) {
      otherFence = fence.length; // opens an ordinary code block
      text.push(line);
      continue;
    }

    // artifact block: collect until a closing fence
    const body: string[] = [];
    let complete = false;
    let j = i + 1;
    let inner = 0; // length of a fence opened inside slides
    for (; j < lines.length; j++) {
      const close = /^ {0,3}(`{3,})\s*$/.exec(lines[j]);
      if (slides) {
        const tagged = /^ {0,3}(`{3,})\s*\w/.exec(lines[j]);
        if (tagged || (inner && close && close[1].length >= inner)) {
          inner = tagged ? tagged[1].length : 0;
          body.push(lines[j]);
          continue;
        }
      }
      if (close && close[1].length >= fence.length) {
        complete = true;
        break;
      }
      body.push(lines[j]);
    }
    flushText();
    i = j; // skip closing fence (or end of input)
    if (!kind) {
      segments.push({
        type: "slides",
        title: parseTitle(info) ?? "",
        content: body.join("\n"),
        complete,
      });
      continue;
    }
    const artifact: Artifact = {
      kind,
      filename: parseTitle(info) ?? `artifact-${artifactCount + 1}.${EXT[kind]}`,
      content: body.join("\n"),
      complete,
      index: artifactCount++,
    };
    segments.push({ type: "artifact", ...artifact });
  }
  flushText();
  return segments;
}

export function extractArtifacts(source: string): Artifact[] {
  return parseSegments(source).flatMap((s) => (s.type === "artifact" ? [s] : []));
}
