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

export function insertMention(
  text: string,
  mention: ActiveMention,
  path: string,
): { text: string; cursor: number } {
  const insertion = `@${path} `;
  const next = text.slice(0, mention.start) + insertion + text.slice(mention.end);
  return { text: next, cursor: mention.start + insertion.length };
}
