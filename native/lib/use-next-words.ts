import { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { learnBigrams, type Bigrams } from "../../shared/next-words";

// Derived usage statistics, deliberately outside the backup: losing them
// only resets suggestions, never the person's words.
const KEY = "aac.nextwords.v1";

export function useNextWords(enabled: boolean) {
  const [bigrams, setBigrams] = useState<Bigrams>({});
  const loaded = useRef(false);
  useEffect(() => {
    if (!enabled || loaded.current) return;
    loaded.current = true;
    AsyncStorage.getItem(KEY)
      .then((saved) => {
        if (!saved) return;
        const value = JSON.parse(saved);
        if (value && typeof value === "object") setBigrams(value as Bigrams);
      })
      .catch(() => {
        // Suggestions just start empty.
      });
  }, [enabled]);

  function learn(words: readonly string[]) {
    if (!enabled) return;
    setBigrams((old) => {
      const next = learnBigrams(old, words);
      if (next !== old)
        AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }

  return { bigrams, learn };
}
