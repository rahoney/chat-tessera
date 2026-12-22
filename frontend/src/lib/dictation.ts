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

/** Messages for the errors worth telling the user about; the rest end quietly. */
export const SPEECH_ERRORS: Record<string, string> = {
  "not-allowed": "마이크 사용이 막혀 있습니다. 주소창의 마이크 권한을 허용해 주세요.",
  "service-not-allowed": "이 브라우저에서는 음성 입력을 쓸 수 없습니다.",
  "audio-capture": "마이크를 찾지 못했습니다. 연결을 확인해 주세요.",
  network: "음성 인식 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.",
  "language-not-supported": "이 언어의 음성 입력을 지원하지 않습니다.",
};
