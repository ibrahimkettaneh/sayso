import type { VocabularySet } from "./data";
import type { MyWord, Phrase } from "./types";
import { buildWordIndex } from "./word-finder";

export const MAX_HEARD_LENGTH = 300;
export const MAX_SUGGESTIONS = 5;

/**
 * One tappable answer to something a conversation partner just said.
 * Never composed by a model: it is either the partner's own words (a choice
 * they offered), or a tile/phrase the person already owns.
 */
export type HeardSuggestion = {
  id: string;
  label: string;
  say: string;
  source: "their-words" | "my-words" | "board" | "folder" | "phrase";
  /** Board symbol, when the suggestion matches a real tile. */
  imageId?: string;
  /** My-words photo file name. */
  photo?: string;
  /** For folders: the board path to open. */
  path?: string[];
};

export type Heard = {
  text: string;
  kind: "choice" | "yesno" | "wh" | "other";
  suggestions: HeardSuggestion[];
};

type BoardWordEntry = {
  key: string;
  label: string;
  say: string;
  imageId?: string;
  taps: number;
};
type FolderEntry = { key: string; label: string; path: string[] };

export type ListenIndex = {
  words: Map<string, BoardWordEntry>;
  folders: FolderEntry[];
  myWords: MyWord[];
  phrases: Phrase[];
};

const STOP_WORDS = new Set(
  (
    "a an the this that these those some any no not and or but if then so to of in on at from with for by about as into over after before up down out off " +
    "i you he she it we they me him her us them my your his its our their mine yours " +
    "do does did is are was were am be been being have has had can could will would should shall may might must " +
    "what where who when which why how whose whom " +
    "want wants like likes prefer prefers need needs fancy choose pick get got go going come coming " +
    "there here now today tonight tomorrow yesterday please ok okay right well just really very bit little lot " +
    "one thing things something anything nothing everything someone anyone"
  ).split(" "),
);

const WH_FOLDER_HINTS: Record<string, string[]> = {
  where: ["places", "place"],
  who: ["people", "person"],
  when: ["time"],
  how: ["feelings", "feeling"],
};

/** Optional fields are left out, never set to undefined. */
export const symbolOf = (imageId?: string) => (imageId ? { imageId } : {});
export const photoOf = (photo?: string) => (photo ? { photo } : {});

function normalize(text: string) {
  return text
    .slice(0, MAX_HEARD_LENGTH)
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Light stemming so "shops" finds "shop" and "walking" finds "walk". */
function stems(word: string): string[] {
  const out = [word];
  if (word.length > 4 && word.endsWith("ing")) out.push(word.slice(0, -3));
  if (word.length > 3 && word.endsWith("ed")) out.push(word.slice(0, -2));
  if (word.length > 3 && word.endsWith("es")) out.push(word.slice(0, -2));
  if (word.length > 2 && word.endsWith("s")) out.push(word.slice(0, -1));
  return out;
}

/** Precompute once per vocabulary/personal-words change. */
export function buildListenIndex(
  set: VocabularySet,
  myWords: readonly MyWord[],
  phrases: readonly Phrase[],
): ListenIndex {
  const words = new Map<string, BoardWordEntry>();
  const folders: FolderEntry[] = [];
  const seenFolder = new Set<string>();
  for (const location of buildWordIndex(set)) {
    const label = location.button.label || location.button.vocalization || "";
    const key = normalize(label);
    if (!key) continue;
    const taps = location.path.length;
    const existing = words.get(key);
    if (!existing || taps < existing.taps)
      words.set(key, {
        key,
        label,
        say: location.button.vocalization || label,
        ...symbolOf(location.button.image_id),
        taps,
      });
    // Each board a word lives on is also a navigation target.
    const boardId = location.path.at(-1);
    const folderLabel = location.steps.at(-2);
    if (
      boardId !== undefined &&
      folderLabel !== undefined &&
      !seenFolder.has(boardId) &&
      location.path.length > 1
    ) {
      seenFolder.add(boardId);
      folders.push({
        key: normalize(folderLabel),
        label: folderLabel,
        path: location.path,
      });
    }
  }
  return { words, folders, myWords: [...myWords], phrases: [...phrases] };
}

function cleanOption(option: string) {
  return option
    .replace(/^(a|an|the|some|to|go to|have|get)\s+/g, "")
    .replace(/\s+(instead|maybe|then|please)$/g, "")
    .trim();
}

/** "tea or coffee?" -> ["tea", "coffee"]; the partner's words, verbatim. */
function choiceOptions(text: string): string[] {
  if (!/\bor\b/.test(text)) return [];
  // Work on the clause that contains the final "or".
  const clause = text
    .split(/\bor\b/)
    .slice(-2)
    .join(" or ");
  void clause;
  const parts = text
    .split(/\bor\b|,/)
    .map((part) => cleanOption(part))
    .filter(Boolean);
  if (parts.length < 2) return [];
  // The first part still carries the question stem ("do you want tea"):
  // keep only its trailing words that are not stopwords.
  const first = (parts[0] ?? "").split(" ");
  let start = first.length;
  while (
    start > 0 &&
    !STOP_WORDS.has(first[start - 1] ?? "") &&
    first.length - start < 4
  )
    start--;
  const options = [first.slice(start).join(" "), ...parts.slice(1)]
    .map(cleanOption)
    .filter((option) => option && option.split(" ").length <= 4);
  return [...new Set(options)].slice(0, 4);
}

function questionKind(text: string, options: string[]): Heard["kind"] {
  if (options.length >= 2) return "choice";
  const first = text.split(" ")[0] ?? "";
  if (/^(what|where|who|when|which|why|how|whose|whom)$/.test(first))
    return "wh";
  if (
    /^(do|does|did|is|are|was|were|am|can|could|will|would|should|shall|have|has|had|may|might)$/.test(
      first,
    )
  )
    return "yesno";
  return "other";
}

/**
 * Turn a partner's utterance into tappable answers from what already exists.
 * Pure ranking over the person's own tiles; nothing here writes sentences.
 */
export function analyzeHeard(index: ListenIndex, rawText: string): Heard {
  const text = normalize(rawText);
  if (!text) return { text: "", kind: "other", suggestions: [] };
  const options = choiceOptions(text);
  const kind = questionKind(text, options);
  const suggestions: HeardSuggestion[] = [];
  const used = new Set<string>();
  const push = (suggestion: HeardSuggestion) => {
    const key = normalize(suggestion.say) || normalize(suggestion.label);
    if (used.has(key) || suggestions.length >= MAX_SUGGESTIONS) return;
    used.add(key);
    suggestions.push(suggestion);
  };

  // 1. A choice the partner offered: their words, spoken back verbatim.
  for (const option of options) {
    const tile = index.words.get(option);
    push({
      id: `their-${option}`,
      label: tile?.label ?? option,
      say: tile?.say ?? option,
      source: "their-words",
      ...symbolOf(tile?.imageId),
    });
  }

  const tokens = text.split(" ");
  const content = tokens.filter(
    (token) => token.length > 1 && !STOP_WORDS.has(token),
  );

  // 2. Their people: a personal word mentioned by name.
  for (const word of index.myWords) {
    const key = normalize(word.label);
    if (key && tokens.includes(key))
      push({
        id: `mine-${word.id}`,
        label: word.label,
        say: word.say || word.label,
        source: "my-words",
        ...photoOf(word.photo),
      });
  }

  // 3. Board tiles whose label is a content word of the question.
  for (const token of content) {
    for (const stem of stems(token)) {
      const tile = index.words.get(stem);
      if (tile) {
        push({
          id: `board-${stem}`,
          label: tile.label,
          say: tile.say,
          source: "board",
          ...symbolOf(tile.imageId),
        });
        break;
      }
    }
  }

  // 4. Folders: a content word names a board ("shop" -> Shopping), or the
  // question word implies one (where -> Places).
  const folderKeys = [...content.flatMap(stems)];
  for (const hint of WH_FOLDER_HINTS[tokens[0] ?? ""] ?? []) folderKeys.push(hint);
  for (const key of folderKeys) {
    const folder = index.folders.find(
      (entry) => entry.key === key || entry.key.startsWith(`${key} `),
    );
    if (folder)
      push({
        id: `folder-${folder.key}`,
        label: folder.label,
        say: "",
        source: "folder",
        path: folder.path,
      });
  }

  // 5. A saved phrase that shares a rarer content word with the question.
  for (const phrase of index.phrases) {
    const phraseTokens = new Set(normalize(phrase.text).split(" "));
    if (content.some((token) => phraseTokens.has(token)))
      push({
        id: `phrase-${phrase.id}`,
        label: phrase.text,
        say: phrase.text,
        source: "phrase",
      });
  }

  return { text: normalize(rawText), kind, suggestions };
}

export const MAX_RANK_CANDIDATES = 350;

/**
 * Everything the person could tap, as ids the server decider may choose
 * among. The decider can only ever return a subset of these ids, so it can
 * rank but never compose. Board words are capped fewest-taps-first.
 */
export function rankCandidates(
  index: ListenIndex,
): { id: string; label: string }[] {
  const candidates: { id: string; label: string }[] = [];
  for (const word of index.myWords)
    candidates.push({ id: `mine-${word.id}`, label: word.label });
  for (const folder of index.folders)
    candidates.push({ id: `folder-${folder.key}`, label: folder.label });
  for (const phrase of index.phrases)
    candidates.push({ id: `phrase-${phrase.id}`, label: phrase.text });
  const words = [...index.words.values()].sort((a, b) => a.taps - b.taps);
  for (const word of words) {
    if (candidates.length >= MAX_RANK_CANDIDATES) break;
    candidates.push({ id: `board-${word.key}`, label: word.label });
  }
  return candidates.slice(0, MAX_RANK_CANDIDATES);
}

/**
 * Apply the decider's ranking. The partner's verbatim choices always stay
 * first; ids that don't resolve to something the person owns are dropped.
 */
export function applyRank(
  index: ListenIndex,
  heard: Heard,
  ids: string[],
): Heard {
  const pinned = heard.suggestions.filter(
    (suggestion) => suggestion.source === "their-words",
  );
  const used = new Set(
    pinned.map((s) => normalize(s.say) || normalize(s.label)),
  );
  const ranked: HeardSuggestion[] = [];
  for (const id of ids) {
    if (pinned.length + ranked.length >= MAX_SUGGESTIONS) break;
    const suggestion = resolveCandidate(index, id);
    if (!suggestion) continue;
    const key = normalize(suggestion.say) || normalize(suggestion.label);
    if (used.has(key)) continue;
    used.add(key);
    ranked.push(suggestion);
  }
  // A ranking that resolved to nothing beyond the pins is no improvement.
  if (!ranked.length) return heard;
  return { ...heard, suggestions: [...pinned, ...ranked] };
}

function resolveCandidate(
  index: ListenIndex,
  id: string,
): HeardSuggestion | null {
  if (id.startsWith("board-")) {
    const tile = index.words.get(id.slice(6));
    if (!tile) return null;
    return {
      id,
      label: tile.label,
      say: tile.say,
      source: "board",
      ...symbolOf(tile.imageId),
    };
  }
  if (id.startsWith("mine-")) {
    const word = index.myWords.find((item) => item.id === id.slice(5));
    if (!word) return null;
    return {
      id,
      label: word.label,
      say: word.say || word.label,
      source: "my-words",
      ...photoOf(word.photo),
    };
  }
  if (id.startsWith("folder-")) {
    const folder = index.folders.find((item) => item.key === id.slice(7));
    if (!folder) return null;
    return { id, label: folder.label, say: "", source: "folder", path: folder.path };
  }
  if (id.startsWith("phrase-")) {
    const phrase = index.phrases.find((item) => item.id === id.slice(7));
    if (!phrase) return null;
    return { id, label: phrase.text, say: phrase.text, source: "phrase" };
  }
  return null;
}
