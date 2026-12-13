import type { VocabularySet } from "./data";

// Both bundled sets expose these folders directly from Home. Resolve their
// actual button so the communicator sees their own board's symbol and words.
const topics = [
  { label: "Who", folders: ["people"] },
  { label: "Where", folders: ["places"] },
  { label: "What it does", folders: ["action", "actions"] },
  { label: "What it’s like", folders: ["describe"] },
  { label: "What kind", folders: ["things", "categories"] },
  { label: "When", folders: ["time"] },
];

export function clueTopics(set: VocabularySet) {
  const root = set.boards[set.rootBoard];
  if (!root) return [];
  return topics.flatMap(({ label, folders }) => {
    const button = root.buttons.find((item) =>
      item.load_board && set.boards[item.load_board.id] && folders.includes(item.label.toLowerCase()),
    );
    return button?.load_board
      ? [{ label, boardId: button.load_board.id, imageId: button.image_id }]
      : [];
  });
}
