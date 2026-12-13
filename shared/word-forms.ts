/**
 * Word endings for the last word in the strip, inspired by Weave Chat's
 * always-visible `-s / -ing` row. The person chooses the ending; nothing is
 * inflected for them. English only, small by design.
 */
export const ENDINGS = ["-s", "-ing", "-ed", "-er"] as const;
export type Ending = (typeof ENDINGS)[number];

// Common irregulars for a core AAC vocabulary. Anything missing falls back
// to the regular rules, which the person can hear and undo.
const IRREGULAR: Record<string, Partial<Record<Ending, string>>> = {
  go: { "-s": "goes", "-ed": "went" },
  do: { "-s": "does", "-ed": "did" },
  have: { "-s": "has", "-ed": "had", "-ing": "having" },
  say: { "-s": "says", "-ed": "said" },
  eat: { "-ed": "ate" },
  see: { "-ed": "saw" },
  make: { "-ed": "made" },
  get: { "-ed": "got" },
  give: { "-ed": "gave" },
  take: { "-ed": "took" },
  come: { "-ed": "came" },
  run: { "-ed": "ran" },
  sit: { "-ed": "sat" },
  drink: { "-ed": "drank" },
  sleep: { "-ed": "slept" },
  feel: { "-ed": "felt" },
  find: { "-ed": "found" },
  buy: { "-ed": "bought" },
  good: { "-er": "better" },
  bad: { "-er": "worse" },
  child: { "-s": "children" },
  person: { "-s": "people" },
  man: { "-s": "men" },
  woman: { "-s": "women" },
  foot: { "-s": "feet" },
  tooth: { "-s": "teeth" },
};

const VOWELS = "aeiou";
const isVowel = (c: string) => VOWELS.includes(c);

/** Only plain single lowercase words: never names, phrases or spelled text. */
export function canInflect(word: string): boolean {
  return /^[a-z]{2,}$/.test(word);
}

/** stop -> stopp- : consonant-vowel-consonant doubles before a vowel ending. */
function doubled(word: string): string {
  const [a, b, c] = [word.at(-3)!, word.at(-2)!, word.at(-1)!];
  if (word.length >= 3 && !isVowel(a) && isVowel(b) && !isVowel(c) && !"wxy".includes(c))
    return word + c;
  return word;
}

export function applyEnding(word: string, ending: Ending): string {
  const irregular = IRREGULAR[word]?.[ending];
  if (irregular) return irregular;
  const last = word.at(-1)!;
  const beforeY = word.length >= 2 && last === "y" && !isVowel(word.at(-2)!);
  switch (ending) {
    case "-s":
      if (/(s|x|z|ch|sh)$/.test(word)) return word + "es";
      if (beforeY) return word.slice(0, -1) + "ies";
      return word + "s";
    case "-ing":
      if (word.endsWith("ie")) return word.slice(0, -2) + "ying";
      if (last === "e" && !word.endsWith("ee")) return word.slice(0, -1) + "ing";
      return doubled(word) + "ing";
    case "-ed":
      if (last === "e") return word + "d";
      if (beforeY) return word.slice(0, -1) + "ied";
      return doubled(word) + "ed";
    case "-er":
      if (last === "e") return word + "r";
      if (beforeY) return word.slice(0, -1) + "ier";
      return doubled(word) + "er";
  }
}
