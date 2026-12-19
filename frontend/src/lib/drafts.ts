import type { UploadedFile } from "../types";

export interface Draft {
  text: string;
  files: UploadedFile[];
}

const drafts = new Map<string, Draft>();

/** Unsent text per conversation, so that looking at another one loses nothing. */
export const draftOf = (key: string): Draft => drafts.get(key) ?? { text: "", files: [] };

export function saveDraft(key: string, draft: Draft): void {
  if (draft.text || draft.files.length) drafts.set(key, draft);
  else drafts.delete(key);
}
