import { lazy, Suspense } from "react";

const load = () => import("./Markdown");
const Markdown = lazy(load);

/** Fetch the Markdown renderer ahead of the first answer, without delaying the first screen. */
export function preloadMarkdown(): void {
  setTimeout(() => void load(), 300);
}

/** Markdown that shows its plain text while the renderer is still loading. */
export function RichText({ text }: { text: string }) {
  return (
    <Suspense fallback={<div className="plain">{text}</div>}>
      <Markdown text={text} />
    </Suspense>
  );
}
