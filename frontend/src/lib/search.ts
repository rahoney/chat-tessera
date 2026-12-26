/** Finding conversations by name: the same letters, or letters that sound the same. */

// The backend ignores the same characters, see _SEPARATORS in db.py. "+" and "#" stay: C++, C#.
const SEPARATORS = /[\s\-_.,:;·/~'"()[\]]+/g;

/** Lower case without spaces and separators, so "마인드 맵" and "mind-map" are one word. */
export function squash(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(SEPARATORS, "");
}

export function contains(text: string, query: string): boolean {
  if (text.toLowerCase().includes(query.toLowerCase())) return true;
  const q = squash(query);
  return q !== "" && squash(text).includes(q);
}

// Sounds are written k t p c s h m n r; "." is a vowel and is dropped at the end.
// Initials ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ
const INITIAL = ["k", "k", "n", "t", "t", "r", "m", "p", "p", "s", "s", "", "c", "c", "c", "k", "t", "p", "h"]; // prettier-ignore
// Finals as they are pronounced: (none)ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ
const FINAL = ["", "k", "k", "k", "n", "n", "n", "t", "r", "k", "m", "r", "r", "r", "p", "r", "m", "p", "p", "t", "t", "n", "t", "t", "k", "t", "p", ""]; // prettier-ignore

function hangulSounds(word: string): string {
  let out = "";
  for (const ch of word) {
    const code = ch.charCodeAt(0) - 0xac00;
    out += `${INITIAL[Math.floor(code / 588)]}.${FINAL[code % 28]}`;
  }
  return out;
}

/** English spelling to the sounds Korean writes it with; applied in order, capitals are done. */
const SPELLING: [RegExp, string][] = [
  [/github/g, "KTHP"], // read as git-hub, not with a "th"
  [/tion/g, "S.N"],
  [/sch/g, "SK"],
  [/tch|ch/g, "C"],
  [/ph/g, "P"],
  [/sh|th/g, "S"],
  [/gh/g, ""],
  [/wh/g, "."],
  [/ng$/g, "N"],
  [/ck|q/g, "K"],
  [/x/g, "KS"],
  [/c(?=[eiy])/g, "S"],
  [/g(?=[eiy])/g, "C"],
  [/r+(?![aeiouyr])/g, ""], // chart is 차트, server is 서버
  [/[cgk]/g, "K"],
  [/[dt]/g, "T"],
  [/[bfpv]/g, "P"],
  [/[jz]/g, "C"],
  [/[lr]/g, "R"],
  [/[aeiouwy]/g, "."],
];

function latinSounds(word: string): string {
  return SPELLING.reduce((w, [from, to]) => w.replace(from, to), word).toLowerCase();
}

interface Word {
  hangul: boolean;
  sound: string;
}

function words(text: string): Word[] {
  const found =
    text
      .normalize("NFC")
      .toLowerCase()
      .match(/[가-힣]+|[a-z]+|\d+/g) ?? [];
  return found.map((w) => {
    const hangul = w >= "가";
    const sound = hangul ? hangulSounds(w) : latinSounds(w);
    return { hangul, sound: sound.replace(/([a-z])\1+/g, "$1").replaceAll(".", "") };
  });
}

/**
 * Whether some words of the text start with the sounds of the query: "마인드맵" and "mindmap" are
 * both m-n-t-m-p. Two sounds say little, so they only count for a whole word in the other script
 * (차트, chart).
 */
export function soundsLike(text: string, query: string): boolean {
  const asked = words(query);
  const key = asked.map((w) => w.sound).join("");
  const size = key.replace(/\d/g, "").length;
  if (size < 2) return false;
  const there = words(text);
  if (size === 2) {
    return asked.length === 1 && there.some((w) => w.sound === key && w.hangul !== asked[0].hangul);
  }
  return there.some((_, i) =>
    there
      .slice(i)
      .map((w) => w.sound)
      .join("")
      .startsWith(key),
  );
}
