import assert from "node:assert/strict";
import { test } from "node:test";
import { sets } from "./data";
import {
  editDraftItem,
  getDraftEditStatus,
  typedReplacement,
} from "./draft-editor";
import {
  appendItem,
  appendSpace,
  backspace,
  boardItem,
  messageText,
  type DraftItem,
} from "./message";

const first = {
  label: "person",
  say: "my sister",
  image: { uri: "file:///sister.jpg" },
};
const repeated = {
  label: "person",
  say: "my brother",
  image: { uri: "file:///brother.jpg" },
};
const later = { label: "home", say: "at home", image: 31 };
const draft: DraftItem[] = [first, repeated, later];
const spelled = (say: string): DraftItem => ({
  label: say,
  say,
  spelled: true,
});

test("replace only the chosen occurrence with its new tile image and spoken form", () => {
  const board = sets.communikate20.boards["1_236"];
  const button = board.buttons.find((b) => b.label === "execuse me")!;
  const replacement = boardItem(button, false, 34);
  const edited = editDraftItem(draft, 1, replacement);
  assert.equal(messageText(edited), "my sister excuse me at home");
  assert.equal(edited[0], first);
  assert.deepEqual(edited[1], {
    label: "execuse me",
    say: "excuse me",
    image: 34,
  });
  assert.equal(edited[2], later);
  assert.equal(draft[1], repeated);
  assert.equal(messageText(draft), "my sister my brother at home");
});

test("remove a chosen occurrence or the only item without changing the source draft", () => {
  const edited = editDraftItem(draft, 0, null);
  assert.equal(edited[0], repeated);
  assert.equal(edited[1], later);
  assert.deepEqual(editDraftItem([first], 0, null), []);
  assert.equal(editDraftItem(draft, -1, null), draft);
  assert.equal(editDraftItem(draft, draft.length, null), draft);
  assert.deepEqual(draft, [first, repeated, later]);
});

test("typed changes keep untouched symbols and use the replacement's words for speech", () => {
  assert.equal(typedReplacement(repeated, "  "), undefined);
  assert.equal(typedReplacement(repeated, " my brother "), repeated);
  const changed = typedReplacement(repeated, "  our  friend  ")!;
  assert.deepEqual(changed, { label: "our  friend", say: "our  friend" });
  const edited = editDraftItem(draft, 1, changed);
  assert.equal(edited[0], first);
  assert.equal(edited[2], later);
  assert.equal(messageText(edited), "my sister our  friend at home");
});

test("the editor counts the whole spoken message and keeps an oversized replacement intact", () => {
  const original: DraftItem = { ...later, spaceAfter: true };
  const draft: DraftItem[] = [first, original];
  const text = "x".repeat(2_000 - first.say.length - 2);
  const atLimit = editDraftItem(draft, 1, typedReplacement(original, text)!);
  assert.deepEqual(getDraftEditStatus(draft, atLimit), {
    previewText: `${first.say} ${text} `,
    overLimit: 0,
    canSave: true,
  });

  const pasted = text + "y";
  const tooLong = editDraftItem(draft, 1, typedReplacement(original, pasted)!);
  assert.deepEqual(getDraftEditStatus(draft, tooLong), {
    previewText: `${first.say} ${pasted} `,
    overLimit: 1,
    canSave: false,
  });
});

test("existing overlong drafts can be shortened in stages", () => {
  const text = "x".repeat(2_010);
  const draft = [spelled(text), later];
  const statusAfterTyping = (input: string) => {
    const replacement = typedReplacement(draft[0], input)!;
    return getDraftEditStatus(draft, editDraftItem(draft, 0, replacement));
  };

  assert.equal(getDraftEditStatus(draft, draft).canSave, false);
  assert.equal(statusAfterTyping(text + "y").canSave, false);
  assert.equal(statusAfterTyping("y" + text.slice(1)).canSave, false);
  const shortened = statusAfterTyping(text.slice(1));
  assert.ok(shortened.overLimit > 0);
  assert.equal(shortened.canSave, true);

  const removed = editDraftItem(draft, 1, null);
  const removalStatus = getDraftEditStatus(draft, removed);
  assert.equal(removalStatus.overLimit, 10);
  assert.equal(removalStatus.canSave, true);

  const playable = editDraftItem(removed, 0, spelled(text.slice(0, 2_000)));
  const playableStatus = getDraftEditStatus(removed, playable);
  assert.equal(playableStatus.overLimit, 0);
  assert.equal(playableStatus.canSave, true);
});

test("spelled corrections preserve explicit spaces, punctuation and character backspace", () => {
  const cat = spelled("cat");
  const dog = typedReplacement(cat, "dog")!;
  assert.equal(messageText(backspace(editDraftItem([cat], 0, dog))), "do");
  assert.equal(
    messageText(appendItem(editDraftItem([cat], 0, dog), spelled("s"))),
    "dogs",
  );
  const spaced = appendSpace([cat]);
  const edited = editDraftItem(spaced, 0, dog);
  assert.equal(messageText(edited), "dog ");
  assert.equal(messageText(appendItem(edited, spelled("s"))), "dog s");
  assert.equal(messageText(backspace(edited)), "dog");

  const question = spelled("?");
  assert.equal(
    messageText(editDraftItem([cat, question], 0, later)),
    "at home?",
  );
  assert.equal(
    messageText(editDraftItem([...spaced, question], 0, later)),
    "at home ?",
  );
  assert.equal(
    messageText(editDraftItem([cat, first, spelled("food")], 1, null)),
    "cat food",
  );
});
