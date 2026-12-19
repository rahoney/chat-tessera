import { lazy, Suspense, type ComponentProps } from "react";
import { Guard } from "./Guard";
import type DeckView from "./Deck";

const load = () => import("./Markdown");
const Markdown = lazy(load);
const LazyDeck = lazy(() => import("./Deck"));

/** Fetch the Markdown renderer ahead of the first answer, without delaying the first screen. */
export function preloadMarkdown(): void {
  setTimeout(() => void load(), 300);
}

/** Markdown that shows its plain text while the renderer is still loading. */
export function RichText({ text, live }: { text: string; live: boolean }) {
  const plain = <div className="plain">{text}</div>;
  return (
    <Guard source={text} fallback={plain}>
      <Suspense fallback={plain}>
        <Markdown text={text} live={live} />
      </Suspense>
    </Guard>
  );
}

export function Deck(props: ComponentProps<typeof DeckView>) {
  return (
    <Guard source={props.content} fallback={<div className="plain">{props.content}</div>}>
      <Suspense fallback={<div className="viz viz-wait">슬라이드를 만드는 중…</div>}>
        <LazyDeck {...props} />
      </Suspense>
    </Guard>
  );
}
