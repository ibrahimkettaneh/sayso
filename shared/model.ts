import { readQuickOverrides } from "./quick-replies";
import { readVoiceId } from "./device-voices";
import { readMyBoard, type MyBoard } from "./my-board";
import type { MyWord, Phrase, Settings } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  serverUrl: "",
  accessToken: "",
  voice: "device",
  rate: 1,
  pitch: 1,
  holdMs: 0,
  repeatGapMs: 0,
  speakOnTap: true,
  quickReplies: {},
  vocabulary: "communikate20",
  listenEnabled: false,
  listenSmart: false,
  suggestNextWords: false,
  seeEnabled: false,
  cloudConsent: false,
};
// Fixed turn-taking and repair phrases: they speak without touching the draft.
export const DEFAULT_PHRASES: Phrase[] = [
  {
    id: "intro",
    text: "Please speak to me directly. I use this app to answer.",
    category: "Everyday",
  },
  { id: "wait", text: "Wait, I am not finished.", category: "Everyday" },
  { id: "not-that", text: "That is not what I meant.", category: "Everyday" },
  { id: "else", text: "Something else.", category: "Everyday" },
  { id: "again", text: "Please say that again.", category: "Everyday" },
  { id: "break", text: "I need a break.", category: "Needs" },
  { id: "help", text: "I need help, please.", category: "Needs" },
  // For when it is too much to build a sentence: one tap each.
  { id: "loud", text: "It is too loud.", category: "Needs" },
  { id: "bright", text: "It is too bright.", category: "Needs" },
  { id: "hurts", text: "Something hurts.", category: "Needs" },
  { id: "toilet", text: "I need the toilet.", category: "Needs" },
  { id: "space", text: "Please give me some space.", category: "Needs" },
  { id: "stay", text: "Please stay with me.", category: "Needs" },
  // Talking is for more than asking for things.
  { id: "guess", text: "Guess what?", category: "Chat" },
  { id: "tell", text: "I want to tell you something.", category: "Chat" },
  { id: "ask", text: "I have a question.", category: "Chat" },
  { id: "funny", text: "That is funny!", category: "Chat" },
  { id: "like", text: "I like that.", category: "Chat" },
  { id: "dislike", text: "I don't like that.", category: "Chat" },
  { id: "change", text: "Can we talk about something else?", category: "Chat" },
];

export const MAX_MY_WORDS = 120;
export const MY_WORDS_PER_PAGE = 20;
export const MY_WORD_COLUMNS = 4;
type WordContent = Omit<MyWord, "slot">;

export function readSaved(value: string): {
  settings: Settings;
  phrases: Phrase[];
  myWords: MyWord[];
  myBoard: MyBoard | null;
} {
  const data: unknown = JSON.parse(value);
  if (!data || typeof data !== "object")
    throw new Error("Saved settings could not be read.");
  const saved = data as {
    settings?: Partial<Settings>;
    phrases?: unknown;
    myWords?: unknown;
    myBoard?: unknown;
  };
  const s = saved.settings;
  const deviceVoiceId = readVoiceId(s?.deviceVoiceId);
  if (
    !Array.isArray(saved.phrases) ||
    saved.phrases.length > 300 ||
    !saved.phrases.every(isPhrase)
  ) {
    throw new Error(
      "Saved phrases could not be read. Existing storage was preserved.",
    );
  }
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      serverUrl:
        typeof s?.serverUrl === "string" ? s.serverUrl.slice(0, 2048) : "",
      voice: s?.voice === "drama" ? "drama" : "device",
      ...(deviceVoiceId ? { deviceVoiceId } : {}),
      rate:
        typeof s?.rate === "number" && s.rate >= 0.5 && s.rate <= 2
          ? s.rate
          : 1,
      pitch: numberIn(s?.pitch, 0.5, 2, 1),
      holdMs: numberIn(s?.holdMs, 0, 2000, 0),
      repeatGapMs: numberIn(s?.repeatGapMs, 0, 5000, 0),
      speakOnTap: s?.speakOnTap !== false,
      quickReplies: readQuickOverrides(s?.quickReplies),
      // The app checks the key against the bundled sets before using it.
      listenEnabled: s?.listenEnabled === true,
      listenSmart: s?.listenSmart === true,
      suggestNextWords: s?.suggestNextWords === true,
      seeEnabled: s?.seeEnabled === true,
      vocabulary:
        typeof s?.vocabulary === "string"
          ? s.vocabulary.slice(0, 64)
          : "communikate20",
      // Cloud processing requires a new choice each launch.
      cloudConsent: false,
    },
    phrases: saved.phrases,
    myWords: readMyWords(saved.myWords),
    myBoard: readMyBoard(saved.myBoard),
  };
}

const numberIn = (
  value: unknown,
  min: number,
  max: number,
  fallback: number,
) =>
  typeof value === "number" && value >= min && value <= max ? value : fallback;

/** A bare file name, so a stored value can never point outside our folder. */
export function isPhotoName(value: unknown): boolean {
  return (
    typeof value === "string" &&
    /^[\w-]{1,80}\.(jpe?g|png|webp|heic)$/i.test(value)
  );
}

function hasWordContent(
  value: unknown,
): value is WordContent & { slot?: unknown } {
  if (!value || typeof value !== "object") return false;
  const w = value as WordContent;
  return (
    typeof w.id === "string" &&
    w.id.length > 0 &&
    w.id.length <= 100 &&
    typeof w.label === "string" &&
    w.label.trim().length > 0 &&
    w.label.length <= 100 &&
    (w.say === undefined ||
      (typeof w.say === "string" && w.say.length <= 2000)) &&
    (w.photo === undefined || isPhotoName(w.photo))
  );
}

function isWordSlot(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < MAX_MY_WORDS
  );
}

function readMyWords(value: unknown): MyWord[] {
  if (value === undefined || value === null) return [];
  if (
    !Array.isArray(value) ||
    value.length > MAX_MY_WORDS ||
    !value.every(hasWordContent)
  ) {
    throw new Error(
      "Saved personal words could not be read. Existing storage was preserved.",
    );
  }
  // Reserve known positions before repairing missing or conflicting slots.
  // A legacy list used its array indices as tile positions.
  const used = new Set<number>();
  const positions = value.map(({ slot }) => {
    if (isWordSlot(slot) && !used.has(slot)) {
      used.add(slot);
      return slot;
    }
    return undefined;
  });
  for (let i = 0; i < positions.length; i++) {
    if (positions[i] === undefined && !used.has(i)) {
      positions[i] = i;
      used.add(i);
    }
  }
  let free = 0;
  const ids = new Set(value.map((w) => w.id));
  const seen = new Set<string>();
  let recoveryId = 0;
  return value.map((word, i) => {
    let slot = positions[i];
    if (slot === undefined) {
      while (used.has(free)) free++;
      slot = free++;
    }
    // Old saves allowed duplicate IDs. Keep both tiles independently editable.
    let id = word.id;
    if (seen.has(id)) {
      do {
        id = `recovered-word-${++recoveryId}`;
      } while (ids.has(id));
    }
    seen.add(id);
    return { ...word, id, slot };
  });
}

/** Trimmed and capped; `say` is dropped when it adds nothing to the label. */
export function cleanMyWord(
  id: string,
  label: string,
  say?: string,
  photo?: string,
): WordContent | null {
  const l = label.trim().slice(0, 100);
  const s = say?.trim().slice(0, 2000);
  if (!l) return null;
  return {
    id,
    label: l,
    ...(s && s !== l ? { say: s } : {}),
    ...(photo ? { photo } : {}),
  };
}

export function myWordLayout(words: MyWord[], editing: boolean) {
  const slots: (MyWord | undefined)[] = Array(MAX_MY_WORDS).fill(undefined);
  let last = 0;
  for (const word of words) {
    slots[word.slot] = word;
    last = Math.max(last, word.slot);
  }
  const addSlot = slots.indexOf(undefined);
  const lastVisible = editing ? Math.max(last, addSlot) : last;
  return {
    slots,
    addSlot,
    pages: 1 + Math.floor(lastVisible / MY_WORDS_PER_PAGE),
  };
}

export function myWordPageRows(page: number) {
  const start = page * MY_WORDS_PER_PAGE;
  return Array.from({ length: MY_WORDS_PER_PAGE / MY_WORD_COLUMNS }, (_, row) =>
    Array.from(
      { length: MY_WORD_COLUMNS },
      (_, column) => start + row * MY_WORD_COLUMNS + column,
    ),
  );
}

export function addPersonalWord(words: MyWord[], word: WordContent): MyWord[] {
  const { addSlot } = myWordLayout(words, true);
  if (addSlot < 0)
    throw new Error(`${MAX_MY_WORDS} words is the limit. Delete one first.`);
  return [...words, { ...word, slot: addSlot }];
}

export function updatePersonalWord(
  words: MyWord[],
  word: WordContent,
  to?: number,
): MyWord[] {
  const old = words.find((w) => w.id === word.id);
  if (!old) throw new Error("This word has been deleted.");
  const slot = to ?? old.slot;
  if (!isWordSlot(slot)) throw new Error("Choose a position on the board.");
  return words.map((w) => {
    if (w.id === word.id) return { ...word, slot };
    if (w.slot === slot) return { ...w, slot: old.slot };
    return w;
  });
}

export function deletePersonalWord(words: MyWord[], id: string) {
  return words.filter((w) => w.id !== id);
}

function isPhrase(value: unknown): value is Phrase {
  if (!value || typeof value !== "object") return false;
  const p = value as Phrase;
  return (
    typeof p.id === "string" &&
    p.id.length > 0 &&
    p.id.length <= 100 &&
    typeof p.text === "string" &&
    p.text.trim().length > 0 &&
    p.text.length <= 2000 &&
    typeof p.category === "string" &&
    p.category.length <= 80
  );
}

export function serializeSaved(
  settings: Settings,
  phrases: Phrase[],
  myWords: MyWord[] = [],
  myBoard: MyBoard | null = null,
): string {
  const { accessToken: _token, cloudConsent: _consent, ...local } = settings;
  return JSON.stringify({
    version: 1,
    settings: local,
    phrases,
    myWords,
    ...(myBoard ? { myBoard } : {}),
  });
}

export function serverAddress(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("Set your voice server URL in Settings first.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== "/" && url.pathname !== "")
  ) {
    throw new Error(
      "Use an HTTPS server URL, or HTTP localhost for development.",
    );
  }
  return url.origin;
}

/** Cancellation retires callbacks as well as the network request. */
export class OperationLane {
  private generation = 0;
  private controller: AbortController | undefined;
  begin() {
    this.cancel();
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    return {
      signal: controller.signal,
      current: () =>
        generation === this.generation && !controller.signal.aborted,
    };
  }
  cancel() {
    this.generation++;
    this.controller?.abort();
    this.controller = undefined;
  }
}
