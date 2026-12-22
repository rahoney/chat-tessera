/** Browser speech recognition (Web Speech API): the pieces that need no browser. */

export interface SpeechResultList {
  readonly length: number;
  readonly [index: number]: { readonly [index: number]: { readonly transcript: string } };
}

/** Everything heard in one session, final and still changing parts alike. */
export function joinResults(results: SpeechResultList): string {
  const parts: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const said = results[i][0]?.transcript.trim();
    if (said) parts.push(said);
  }
  return parts.join(" ");
}

/** Put what was said at the cursor, with a space on each side where words would touch. */
export function spliceSpeech(
  base: string,
  at: number,
  spoken: string,
): { text: string; cursor: number } {
  const before = base.slice(0, at);
  const after = base.slice(at);
  if (!spoken) return { text: base, cursor: at };
  const lead = before && !/\s$/.test(before) ? " " : "";
  const tail = after && !/^\s/.test(after) ? " " : "";
  const head = before + lead + spoken;
  return { text: head + tail + after, cursor: head.length };
}

const REGION: Record<string, string> = {
  ko: "ko-KR",
  en: "en-US",
  ja: "ja-JP",
  zh: "zh-CN",
  de: "de-DE",
  fr: "fr-FR",
  es: "es-ES",
};

/**
 * The language to listen for, always with a region ("ko-KR", not "ko"): Edge's recognizer
 * fails with a "network" error on a bare language, which is what Edge reports for Korean.
 */
export function speechLang(languages: readonly string[]): string {
  const first = languages[0] ?? "";
  const base = first.toLowerCase().split("-")[0];
  if (!base) return "ko-KR";
  if (first.includes("-")) return first;
  // The same language with a region further down the list, else its usual region.
  const regional = languages.find((l) => l.toLowerCase().startsWith(`${base}-`));
  return regional ?? REGION[base] ?? "ko-KR";
}

/** Messages for the errors worth telling the user about; the rest end quietly. */
export const SPEECH_ERRORS: Record<string, string> = {
  "not-allowed": "마이크 사용이 막혀 있습니다. 주소창의 마이크 권한을 허용해 주세요.",
  "service-not-allowed": "이 브라우저에서는 음성 입력을 쓸 수 없습니다.",
  "audio-capture": "마이크를 찾지 못했습니다. 연결을 확인해 주세요.",
  network: "음성 인식 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.",
  "language-not-supported": "이 언어의 음성 입력을 지원하지 않습니다.",
};
