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

function parseTitle(info: string): string | undefined {
  const m = /(?:title|filename|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(info);
  const name = m?.[1] ?? m?.[2] ?? m?.[3];
  return name?.trim() || undefined;
}

/**
 * Split markdown into plain-text segments and file-like artifact segments
 * (fenced blocks tagged csv/md/json/html). Tolerates an unterminated fence so it
 * can be called on partially streamed text. A closing fence must be at least as
 * long as the opening one, so ````md can contain ``` blocks.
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
    if (!kind) {
      otherFence = fence.length; // opens an ordinary code block
      text.push(line);
      continue;
    }

    // artifact block: collect until a closing fence
    const body: string[] = [];
    let complete = false;
    let j = i + 1;
    for (; j < lines.length; j++) {
      const close = /^ {0,3}(`{3,})\s*$/.exec(lines[j]);
      if (close && close[1].length >= fence.length) {
        complete = true;
        break;
      }
      body.push(lines[j]);
    }
    flushText();
    const artifact: Artifact = {
      kind,
      filename: parseTitle(info) ?? `artifact-${artifactCount + 1}.${EXT[kind]}`,
      content: body.join("\n"),
      complete,
      index: artifactCount++,
    };
    segments.push({ type: "artifact", ...artifact });
    i = j; // skip closing fence (or end of input)
  }
  flushText();
  return segments;
}

export function extractArtifacts(source: string): Artifact[] {
  return parseSegments(source).flatMap((s) => (s.type === "artifact" ? [s] : []));
}
