import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { VocabularySet } from "../../../shared/data";
import {
  buildWordIndex,
  describeWordLocation,
  MAX_QUERY_LENGTH,
  searchWords,
} from "../../../shared/word-finder";
import { Button, Input, Modal, Press, green, symbolUrl } from "../ui";

export function WordFinder({
  set,
  onNavigate,
  onClose,
  onClue,
}: {
  set: VocabularySet;
  onNavigate(path: string[], buttonId: string): void;
  onClose(): void;
  onClue(): void;
}) {
  const [query, setQuery] = useState("");
  const index = useMemo(() => buildWordIndex(set), [set]);
  const { matches, total } = useMemo(
    () => searchWords(index, query),
    [index, query],
  );

  let summary = `Type a word or phrase to find its tile in ${set.name}.`;
  if (query.trim()) {
    if (!total) summary = "No matching tiles. Try another word or spelling.";
    else if (total > matches.length)
      summary = `Showing ${matches.length} of ${total} matches. Type more to narrow the list.`;
    else summary = `${total} matching ${total === 1 ? "tile" : "tiles"}`;
  }

  return (
    <Modal label="Find a word" onClose={onClose}>
      <div className="mx-auto flex h-full w-full max-w-xl flex-col">
        <div className="flex items-center gap-2 px-4 py-2">
          <h2 className="flex-1 text-2xl font-bold text-[#214f40]">
            Find a word
          </h2>
          <Button
            variant="outline"
            aria-label="Close word finder"
            onPress={onClose}
          >
            Close
          </Button>
        </div>
        <div className="scroll-y flex flex-1 flex-col gap-2.5 px-4 pb-6">
          <Button variant="outline" onPress={onClue}>
            Give a clue
          </Button>
          <Input
            label="Search by tile label or spoken words"
            placeholder="Search words and phrases"
            type="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            autoFocus
            maxLength={MAX_QUERY_LENGTH}
            value={query}
            onText={setQuery}
          />
          <p aria-live="polite" className="text-sm text-[#31513d]">
            {summary}
          </p>
          {matches.map((word) => {
            const { path, button } = word;
            const { label, spoken, displayedPath, accessibilityLabel } =
              describeWordLocation(word);
            return (
              <Press
                key={JSON.stringify([path.at(-1), button.id])}
                aria-label={accessibilityLabel}
                onPress={() => onNavigate(path, button.id)}
                className="flex min-h-16 flex-none items-center gap-3 rounded-xl border border-[#d8dfd7] bg-white p-3 text-left active:opacity-70"
              >
                {!!button.image_id && (
                  <img
                    alt=""
                    src={symbolUrl(button.image_id)}
                    className="h-11 w-11 object-contain"
                  />
                )}
                <span className="flex flex-1 flex-col gap-1">
                  <span className="text-lg font-bold">{label}</span>
                  {!!spoken && <span className="text-sm">Says “{spoken}”</span>}
                  <span className="text-[#31513d]">{displayedPath}</span>
                </span>
                <ChevronRight size={20} color={green} />
              </Press>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
