import type { BoardButton, VocabularySet } from "../data";

export const MAX_QUERY_LENGTH = 100;
export const MAX_WORD_RESULTS = 24;
const PATH_SEPARATOR = " → ";

type WordLocation = {
  button: BoardButton;
  /** Board IDs from Home through the board containing this tile. */
  path: string[];
  /** Visible labels in selection order, including the final word. */
  steps: string[];
  row: number;
  column: number;
  ambiguousPath: boolean;
  labelKey: string;
  spokenKey: string;
};

function normalize(text: string) {
  return text.trim().replace(/\s+/g, " ").replace(/[‘’]/g, "'").toLowerCase();
}

/** Breadth-first traversal chooses the fewest taps, breaking ties in grid order. */
export function buildWordIndex(set: VocabularySet): WordLocation[] {
  const words: WordLocation[] = [];
  const firstByDisplayedPath = new Map<string, WordLocation>();
  const visited = new Set([set.rootBoard]);
  const queue = [{ path: [set.rootBoard], steps: ["Home"] }];
  for (const { path, steps } of queue) {
    const board = set.boards[path[path.length - 1]];
    if (!board) continue;
    const buttons = new Map(board.buttons.map((button) => [button.id, button]));
    for (const [rowIndex, row] of board.grid.order.entries()) {
      for (const [columnIndex, slot] of row.entries()) {
        if (slot === null) continue;
        const button = buttons.get(slot);
        if (!button || button.action) continue;
        buttons.delete(slot);
        const target = button.load_board?.id;
        if (target) {
          if (set.boards[target] && !visited.has(target)) {
            visited.add(target);
            queue.push({
              path: [...path, target],
              steps: [...steps, button.label],
            });
          }
        } else {
          const word: WordLocation = {
            button,
            path,
            steps: [...steps, button.label || button.vocalization || ""],
            row: rowIndex + 1,
            column: columnIndex + 1,
            ambiguousPath: false,
            labelKey: normalize(button.label),
            spokenKey: normalize(button.vocalization ?? ""),
          };
          const displayedPath = word.steps.join(PATH_SEPARATOR);
          const first = firstByDisplayedPath.get(displayedPath);
          if (first) {
            first.ambiguousPath = true;
            word.ambiguousPath = true;
          } else {
            firstByDisplayedPath.set(displayedPath, word);
          }
          words.push(word);
        }
      }
    }
  }
  return words;
}

export function describeWordLocation({
  button,
  steps,
  row,
  column,
  ambiguousPath,
}: WordLocation) {
  const label = button.label || button.vocalization;
  const spoken =
    button.vocalization && button.vocalization !== label
      ? button.vocalization
      : undefined;
  const position = ambiguousPath ? `row ${row}, column ${column}` : "";
  return {
    label,
    spoken,
    displayedPath: `${steps.join(PATH_SEPARATOR)}${position ? ` (${position})` : ""}`,
    accessibilityLabel: `Show ${label} on the board. ${spoken ? `Says ${spoken}. ` : ""}${steps.join(", then ")}${position ? `, ${position}` : ""}`,
  };
}

export function searchWords(index: WordLocation[], query: string) {
  const term = normalize(query.slice(0, MAX_QUERY_LENGTH));
  const exact: WordLocation[] = [];
  const prefix: WordLocation[] = [];
  const partial: WordLocation[] = [];
  let total = 0;
  if (term) {
    for (const word of index) {
      const { labelKey, spokenKey } = word;
      let matches: WordLocation[];
      if (labelKey === term || spokenKey === term) matches = exact;
      else if (labelKey.startsWith(term) || spokenKey.startsWith(term))
        matches = prefix;
      else if (labelKey.includes(term) || spokenKey.includes(term))
        matches = partial;
      else continue;
      total++;
      if (matches.length < MAX_WORD_RESULTS) matches.push(word);
    }
  }
  return {
    matches: [...exact, ...prefix, ...partial].slice(0, MAX_WORD_RESULTS),
    total,
  };
}
