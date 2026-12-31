import { splitPath } from "./files";

export interface ActiveMention {
  start: number;
  end: number;
  query: string;
}

const MENTION_BEFORE_CURSOR = /(?:^|\s)@([^\s@]*)$/;

export function findActiveMention(text: string, cursor: number): ActiveMention | null {
  const before = text.slice(0, cursor);
  const m = MENTION_BEFORE_CURSOR.exec(before);
  if (!m) return null;
  const query = m[1];
  const start = before.length - query.length - 1; // points to '@'
  return { start, end: cursor, query };
}

export function filterPaths(files: string[], query: string, limit = 12): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return files.slice(0, limit);
  const scored = files
    .map((p) => {
      const lp = p.toLowerCase();
      const base = lp.split("/").pop() ?? lp;
      if (base.startsWith(q)) return { p, rank: 0 };
      if (lp.startsWith(q)) return { p, rank: 1 };
      if (base.includes(q)) return { p, rank: 2 };
      if (lp.includes(q)) return { p, rank: 3 };
      return null;
    })
    .filter((x): x is { p: string; rank: number } => x !== null)
    .sort((a, b) => a.rank - b.rank || a.p.length - b.p.length || a.p.localeCompare(b.p));
  return scored.slice(0, limit).map((x) => x.p);
}

/**
 * What the @-picker offers: label → path to insert. This conversation's files come first under
 * their short names, then shared ones, then those of other conversations with their titles.
 */
export function mentionChoices(
  files: string[],
  chatId: string,
  titles: ReadonlyMap<string, string>,
): Map<string, string> {
  const own = new Map<string, string>();
  const shared = new Map<string, string>();
  const others = new Map<string, string>();
  for (const full of files) {
    const { chat, path } = splitPath(full);
    if (chat === chatId) own.set(path, path);
    else if (chat === null) shared.set(path, path);
    else {
      const title = titles.get(chat);
      if (title === undefined) continue; // not a saved conversation
      const label = `${title} / ${path}`;
      others.set(others.has(label) ? `${label} (${chat.slice(0, 6)})` : label, full);
    }
  }
  return new Map([...own, ...[...shared].filter(([label]) => !own.has(label)), ...others]);
}

export function insertMention(
  text: string,
  mention: ActiveMention,
  path: string,
): { text: string; cursor: number } {
  const insertion = `@${path} `;
  const next = text.slice(0, mention.start) + insertion + text.slice(mention.end);
  return { text: next, cursor: mention.start + insertion.length };
}
