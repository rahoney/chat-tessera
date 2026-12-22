import { useEffect, useRef, useState } from "react";
import { joinResults, SPEECH_ERRORS, speechLang, type SpeechResultList } from "../lib/dictation";
import { toast } from "./Feedback";

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: SpeechResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

const Speech: RecognitionCtor | undefined =
  typeof window === "undefined"
    ? undefined
    : ((window as unknown as Record<string, RecognitionCtor | undefined>).SpeechRecognition ??
      (window as unknown as Record<string, RecognitionCtor | undefined>).webkitSpeechRecognition);

/**
 * Voice typing with the browser's own recognizer. Chrome and Edge send the audio to their
 * maker's servers; Firefox has none, so `supported` is false there.
 */
export function useDictation(onSpoken: (spoken: string) => void) {
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const latest = useRef(onSpoken);
  useEffect(() => {
    latest.current = onSpoken;
  });
  useEffect(() => () => rec.current?.abort(), []);

  const start = () => {
    if (!Speech || rec.current) return;
    const r = new Speech();
    r.lang = speechLang(navigator.languages?.length ? navigator.languages : [navigator.language]);
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      if (rec.current === r) latest.current(joinResults(e.results));
    };
    r.onerror = (e) => {
      const message = SPEECH_ERRORS[e.error];
      if (message) toast(message);
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      setListening(false);
    };
    rec.current = r;
    try {
      r.start();
    } catch {
      rec.current = null;
      toast("음성 입력을 시작하지 못했습니다.");
      return;
    }
    setListening(true);
  };

  /** Stop listening; what was heard so far stays. */
  const stop = () => rec.current?.stop();

  /** Stop at once and ignore anything still on its way (the text was sent or edited). */
  const cancel = () => {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    r.abort();
    setListening(false);
  };

  return { supported: Boolean(Speech), listening, start, stop, cancel };
}
