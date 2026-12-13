import { photoOf, symbolOf, type HeardSuggestion, type ListenIndex } from "./listen";

/**
 * Next-word suggestions, inspired by Spoken's "learns your way of talking" —
 * with the agency rule kept: it learns ONLY from sentences this person has
 * actually spoken with the app, on this phone, and it can only ever suggest
 * tiles and personal words that already exist. Tapping one is the only way
 * a suggestion enters the message.
 */
export type Bigrams = Record<string, Record<string, number>>;

export const MAX_FIRST_WORDS = 300;
export const MAX_NEXT_WORDS = 12;
export const MAX_NEXT_SUGGESTIONS = 3;

const clean = (word: string) => word.trim().toLowerCase();

/** Count consecutive word pairs of one spoken message into a new table. */
export function learnBigrams(
  bigrams: Bigrams,
  words: readonly string[],
): Bigrams {
  const labels = words.map(clean).filter((word) => /^[a-z']{1,40}$/.test(word));
  if (labels.length < 2) return bigrams;
  const next: Bigrams = { ...bigrams };
  for (let i = 0; i < labels.length - 1; i++) {
    const first = labels[i];
    const second = labels[i + 1];
    if (first === undefined || second === undefined) continue;
    const bucket = { ...(next[first] ?? {}) };
    bucket[second] = (bucket[second] ?? 0) + 1;
    // Bound each bucket: drop the rarest when full.
    const keys = Object.keys(bucket);
    if (keys.length > MAX_NEXT_WORDS) {
      const rarest = keys.reduce((a, b) =>
        (bucket[a] ?? 0) <= (bucket[b] ?? 0) ? a : b,
      );
      delete bucket[rarest];
    }
    next[first] = bucket;
  }
  // Bound the table: drop the first word whose best pair is weakest.
  const firsts = Object.keys(next);
  if (firsts.length > MAX_FIRST_WORDS) {
    const best = (word: string) => Math.max(...Object.values(next[word] ?? {}));
    const weakest = firsts.reduce((a, b) => (best(a) <= best(b) ? a : b));
    delete next[weakest];
  }
  return next;
}

/** The person's own most likely next words after `lastWord`, as real tiles. */
export function suggestNext(
  bigrams: Bigrams,
  lastWord: string,
  index: ListenIndex,
): HeardSuggestion[] {
  const bucket = bigrams[clean(lastWord)];
  if (!bucket) return [];
  const ranked = Object.entries(bucket).sort((a, b) => b[1] - a[1]);
  const suggestions: HeardSuggestion[] = [];
  for (const [word] of ranked) {
    if (suggestions.length >= MAX_NEXT_SUGGESTIONS) break;
    const tile = index.words.get(word);
    if (tile) {
      suggestions.push({
        id: `next-${word}`,
        label: tile.label,
        say: tile.say,
        source: "board",
        ...symbolOf(tile.imageId),
      });
      continue;
    }
    const mine = index.myWords.find((item) => clean(item.label) === word);
    if (mine)
      suggestions.push({
        id: `next-${word}`,
        label: mine.label,
        say: mine.say || mine.label,
        source: "my-words",
        ...photoOf(mine.photo),
      });
  }
  return suggestions;
}
