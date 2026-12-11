import type { ImageSourcePropType } from "react-native";
import type { BoardButton } from "../data";

/** One word, symbol, or phrase in the strip. Spelled words can be edited a character at a time. */
export type DraftItem = {
  label: string;
  say: string;
  image?: ImageSourcePropType;
  spelled?: boolean;
  spaceAfter?: boolean;
};

export function boardItem(
  button: BoardButton,
  shifted: boolean,
  image?: ImageSourcePropType,
): DraftItem {
  if (button.character) {
    const text = shifted ? button.character.toUpperCase() : button.character;
    return { label: text, say: text, spelled: true };
  }
  return { label: button.label, say: button.vocalization || button.label, image };
}

export function appendItem(draft: DraftItem[], item: DraftItem): DraftItem[] {
  const last = draft.at(-1);
  if (item.spelled && last?.spelled && !last.spaceAfter) {
    const word = last.say + item.say;
    return [...draft.slice(0, -1), { label: word, say: word, spelled: true }];
  }
  return [...draft, item];
}

export function appendSpace(draft: DraftItem[]): DraftItem[] {
  const last = draft.at(-1);
  if (!last || last.spaceAfter) return draft;
  return [...draft.slice(0, -1), { ...last, spaceAfter: true }];
}

export function backspace(draft: DraftItem[]): DraftItem[] {
  const last = draft.at(-1);
  if (!last) return draft;
  const rest = draft.slice(0, -1);
  if (last.spaceAfter) return [...rest, { ...last, spaceAfter: false }];
  if (last.spelled) {
    const word = Array.from(last.say).slice(0, -1).join("");
    if (word) return [...rest, { ...last, label: word, say: word }];
  }
  return rest;
}

export function messageText(draft: DraftItem[]): string {
  let text = "";
  for (const [index, item] of draft.entries()) {
    // A punctuation key can finish a selected symbol or a typed phrase.
    const punctuation = item.spelled && /^[.!?,:;]/.test(item.say);
    if (index > 0 && (!punctuation || draft[index - 1].spaceAfter)) text += " ";
    text += item.say;
  }
  return draft.at(-1)?.spaceAfter ? text + " " : text;
}
