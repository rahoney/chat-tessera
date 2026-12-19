import { ChevronLeft, ChevronRight, Maximize2, Printer } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { parseSlides, type Slide } from "../lib/visual";
import { toast } from "./Feedback";
import Markdown from "./Markdown";

/** One 16:9 slide. All sizes follow its width; crowded slides shrink their text until it fits. */
function SlidePage({ slide, live, still }: { slide: Slide; live: boolean; still: boolean }) {
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = page.current;
    const body = box?.querySelector<HTMLElement>(".slide-body");
    if (!box || !body) return;
    const fit = () => {
      let size = 1;
      box.style.setProperty("--fit", "1");
      while (size > 0.6 && body.scrollHeight > body.clientHeight + 2) {
        size -= 0.05;
        box.style.setProperty("--fit", size.toFixed(2));
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    // Diagrams and formulas arrive later and change the height.
    const late = new MutationObserver(fit);
    late.observe(body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      late.disconnect();
    };
  }, [slide]);
  return (
    <div className={`slide is-${slide.layout}`} ref={page}>
      <div className="slide-page">
        {slide.title && <h3>{slide.title}</h3>}
        <div className="slide-body">
          {slide.text && <Markdown text={slide.text} live={live && !slide.visual} still={still} />}
          {slide.visual && <Markdown text={slide.visual} live={live} still={still} />}
        </div>
      </div>
    </div>
  );
}

/** Every slide on its own page, printed (or saved as PDF) by the browser. */
function PrintDeck({ slides, onDone }: { slides: Slide[]; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    const start = Date.now();
    const go = () => {
      if (!alive) return;
      if (root.current?.querySelector(".viz-wait") && Date.now() - start < 6000) {
        setTimeout(go, 100);
        return;
      }
      window.print();
      onDone();
    };
    void document.fonts.ready.then(() => setTimeout(go, 250));
    return () => {
      alive = false;
    };
  }, [onDone]);
  return createPortal(
    <div className="print-deck" ref={root} aria-hidden>
      {slides.map((s, i) => (
        <SlidePage key={i} slide={s} live={false} still />
      ))}
    </div>,
    document.body,
  );
}

export default function Deck({
  content,
  title,
  live,
}: {
  content: string;
  title: string;
  live: boolean;
}) {
  const slides = useMemo(() => parseSlides(content), [content]);
  // Null follows the newest slide while the deck is written, and starts at the first one after.
  const [chosen, setChosen] = useState<number | null>(null);
  const [printing, setPrinting] = useState(false);
  const [done] = useState(() => () => setPrinting(false));
  const box = useRef<HTMLElement>(null);
  const count = slides.length;
  if (!count) return <div className="viz viz-wait">슬라이드를 만드는 중…</div>;
  const at = Math.min(chosen ?? (live ? count - 1 : 0), count - 1);
  const go = (to: number) => setChosen(Math.max(0, Math.min(count - 1, to)));
  const name = title || slides[0].title || "슬라이드";

  return (
    <section
      className="deck"
      ref={box}
      tabIndex={0}
      aria-roledescription="슬라이드"
      aria-label={`${name}, ${count}장 중 ${at + 1}장`}
      onKeyDown={(e) => {
        const step = { ArrowRight: 1, PageDown: 1, " ": 1, ArrowLeft: -1, PageUp: -1 }[e.key];
        if (step === undefined || (e.key === " " && e.target !== e.currentTarget)) return;
        e.preventDefault();
        go(at + step);
      }}
    >
      <SlidePage key={at} slide={slides[at]} live={live && at === count - 1} still={false} />
      <footer>
        <button type="button" aria-label="이전 장" disabled={at === 0} onClick={() => go(at - 1)}>
          <ChevronLeft />
        </button>
        <span className="tabular-nums" aria-live="polite">
          {at + 1} / {count}
        </span>
        <button
          type="button"
          aria-label="다음 장"
          disabled={at === count - 1}
          onClick={() => go(at + 1)}
        >
          <ChevronRight />
        </button>
        <i />
        {!live && (
          <button
            type="button"
            disabled={printing}
            title="PDF로 저장하거나 인쇄"
            onClick={() => setPrinting(true)}
          >
            <Printer aria-hidden />
            <span>PDF·인쇄</span>
          </button>
        )}
        {document.fullscreenEnabled && (
          <button
            type="button"
            title="전체 화면"
            onClick={() => {
              const change = document.fullscreenElement
                ? document.exitFullscreen()
                : box.current?.requestFullscreen();
              change?.then(
                () => box.current?.focus(),
                () => toast("전체 화면을 열지 못했습니다."),
              );
            }}
          >
            <Maximize2 aria-hidden />
            <span>전체 화면</span>
          </button>
        )}
      </footer>
      {printing && <PrintDeck slides={slides} onDone={done} />}
    </section>
  );
}
