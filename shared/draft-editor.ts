import { messageText, type DraftItem } from "./message";

// Match the playback guard in use-aac.ts.
export const PLAYBACK_CHARACTER_LIMIT = 2_000;

export function getDraftEditStatus(
  draft: readonly DraftItem[],
  preview: readonly DraftItem[],
) {
  const previewText = messageText(preview);
  const overLimit = Math.max(0, previewText.length - PLAYBACK_CHARACTER_LIMIT);
  return {
    previewText,
    overLimit,
    canSave:
      preview !== draft &&
      (overLimit === 0 || previewText.length < messageText(draft).length),
  };
}

/** A typed correction to a spelling key sequence still supports character backspace. */
export function typedReplacement<Image>(
  original: DraftItem<Image>,
  input: string,
): DraftItem<Image> | undefined {
  const text = input.trim();
  if (!text) return undefined;
  if (text === original.say) return original;
  return original.spelled
    ? { label: text, say: text, spelled: true }
    : { label: text, say: text };
}

/** Edit one strip position. Its explicit space belongs to the boundary after it. */
export function editDraftItem<Image>(
  draft: DraftItem<Image>[],
  index: number,
  replacement: DraftItem<Image> | null,
): DraftItem<Image>[] {
  const original = draft[index];
  if (!original || original === replacement) return draft;
  const next = draft.slice();
  if (replacement === null) next.splice(index, 1);
  else
    next[index] = original.spaceAfter
      ? { ...replacement, spaceAfter: true }
      : replacement;
  return next;
}
