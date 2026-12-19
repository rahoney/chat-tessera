/** Saving a drawn figure as a picture. */

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A file name without the characters Windows refuses. */
export const fileName = (title: string, fallback: string) =>
  title
    .replace(/[\\/:*?"<>|\s]+/g, " ")
    .trim()
    .slice(0, 80) || fallback;

/** The drawing as a file of its own: background, margin, and its title on top. */
function standalone(
  svg: SVGSVGElement,
  title: string,
): { text: string; width: number; height: number } {
  const { width: w, height: h } = svg.getBoundingClientRect();
  const style = getComputedStyle(svg.parentElement ?? svg);
  const get = (name: string) => style.getPropertyValue(`--${name}`).trim();
  const pad = 24;
  const head = title ? 36 : 0;
  const ns = "http://www.w3.org/2000/svg";
  const out = document.createElementNS(ns, "svg");
  const [width, height] = [Math.ceil(w + pad * 2), Math.ceil(h + pad * 2 + head)];
  const set = (e: Element, values: Record<string, string | number>) => {
    for (const [k, v] of Object.entries(values)) e.setAttribute(k, String(v));
  };
  set(out, {
    xmlns: ns,
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    "font-family": style.fontFamily,
  });
  const back = document.createElementNS(ns, "rect");
  set(back, { width: "100%", height: "100%", fill: get("bg") });
  out.append(back);
  if (title) {
    const text = document.createElementNS(ns, "text");
    set(text, { x: pad, y: pad + 16, "font-size": 18, "font-weight": 650, fill: get("ink") });
    text.textContent = title;
    out.append(text);
  }
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute("style");
  set(copy, { x: pad, y: pad + head, width: w, height: h });
  out.append(copy);
  return { text: new XMLSerializer().serializeToString(out), width, height };
}

export function saveSvg(svg: SVGSVGElement, title: string, fallback: string) {
  download(
    new Blob([standalone(svg, title).text], { type: "image/svg+xml" }),
    fileName(title, fallback) + ".svg",
  );
}

export async function savePng(svg: SVGSVGElement, title: string, fallback: string) {
  const { text, width, height } = standalone(svg, title);
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text);
  await image.decode();
  const canvas = Object.assign(document.createElement("canvas"), {
    width: width * 2,
    height: height * 2,
  });
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("canvas");
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("png");
  download(blob, fileName(title, fallback) + ".png");
}
