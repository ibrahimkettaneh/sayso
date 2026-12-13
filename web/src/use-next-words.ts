import { useEffect, useRef, useState } from "react";
import { learnBigrams, type Bigrams } from "../../shared/next-words";

// Derived usage statistics, deliberately outside the backup: losing them
// only resets suggestions, never the person's words.
const KEY = "aac.nextwords.v1";

/** Only word pairs with whole-number counts are believed. */
function readBigrams(saved: string | null): Bigrams {
  const value: unknown = saved ? JSON.parse(saved) : null;
  if (!value || typeof value !== "object") return {};
  const table: Bigrams = {};
  for (const [first, bucket] of Object.entries(value)) {
    if (!bucket || typeof bucket !== "object") continue;
    const counts = Object.entries(bucket).filter(
      (pair): pair is [string, number] => Number.isSafeInteger(pair[1]),
    );
    if (counts.length) table[first] = Object.fromEntries(counts);
  }
  return table;
}

export function useNextWords(enabled: boolean) {
  const [bigrams, setBigrams] = useState<Bigrams>({});
  const loaded = useRef(false);
  useEffect(() => {
    if (!enabled || loaded.current) return;
    loaded.current = true;
    try {
      setBigrams(readBigrams(localStorage.getItem(KEY)));
    } catch {
      // Suggestions just start empty.
    }
  }, [enabled]);

  function learn(words: readonly string[]) {
    if (!enabled) return;
    setBigrams((old) => {
      const next = learnBigrams(old, words);
      if (next !== old)
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          // Storage is full: the suggestions stay for this visit only.
        }
      return next;
    });
  }

  return { bigrams, learn };
}
