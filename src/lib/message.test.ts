import assert from "node:assert/strict";
import { test } from "node:test";
import { sets, type Board } from "../data";
import {
  appendItem,
  appendSpace,
  backspace,
  boardItem,
  messageText,
  type DraftItem,
} from "./message";

function keys(board: Board) {
  const byId = new Map(board.buttons.map((button) => [button.id, button]));
  return board.grid.order.flatMap((row) =>
    row.flatMap((id) => (id === null ? [] : [byId.get(id)!])),
  );
}

const ck = sets.communikate20.boards;
const vf = sets.vocalflair40.boards;
const keyboards = [
  { name: "CommuniKate", pages: [ck["1_276"], ck["1_317"]], punctuation: "?" },
  { name: "Vocal Flair", pages: [vf["1_1543057"]], punctuation: "." },
];

for (const { name, pages, punctuation } of keyboards) {
  test(`${name} spells, spaces, shifts and corrects using its actual grid`, () => {
    const buttons = pages.flatMap(keys);
    const letters = buttons.filter((b) => b.character && /^[a-z]$/.test(b.character));
    assert.equal(letters.map((b) => b.character).sort().join(""), "abcdefghijklmnopqrstuvwxyz");
    for (const page of pages) {
      assert.ok(keys(page).some((b) => b.label === "space" && b.action === "space"));
      assert.ok(keys(page).some((b) => b.label === "shift" && b.action === "shift"));
    }
    let draft: DraftItem[] = [];
    const pressKey = (label: string, shift = false) => {
      const button = buttons.find((b) => b.label === label);
      assert.ok(button?.character);
      draft = appendItem(draft, boardItem(button, shift));
    };
    for (const letter of "cat") pressKey(letter);
    assert.deepEqual(draft.map((item) => item.label), ["cat"]);
    assert.equal(messageText(draft), "cat");
    draft = appendSpace(draft);
    assert.equal(messageText(draft), "cat ");
    pressKey("z", true);
    pressKey("a");
    pressKey("t");
    draft = backspace(draft);
    pressKey("p");
    pressKey(punctuation);
    assert.equal(messageText(draft), "cat Zap" + punctuation);
    assert.deepEqual(draft.map((item) => item.label), ["cat", "Zap" + punctuation]);
    for (let i = 0; i < 4; i++) draft = backspace(draft);
    assert.equal(messageText(draft), "cat ");
    draft = backspace(draft);
    pressKey("s");
    assert.equal(messageText(draft), "cats");
  });
}

test("ordinary words, symbols, typed text and phrases retain their spoken text and deletion unit", () => {
  const select = (board: Board, label: string, image?: number) =>
    boardItem(keys(board).find((b) => b.label === label)!, false, image);
  const pronoun = select(ck["1_235"], "I", 12);
  const article = select(ck["1_241"], "a");
  const corrected = select(ck["1_236"], "execuse me", 34);
  const letter = select(ck["1_276"], "c");
  const suggestion = select(vf["1_1543057"], "the");
  const typed = { label: "two  words", say: "two  words" };
  const phrase = { label: "a full phrase", say: "a full phrase" };
  let draft: DraftItem[] = [];
  for (const item of [pronoun, article, letter, letter, suggestion, corrected, typed, phrase]) {
    draft = appendItem(draft, item);
  }
  assert.equal(messageText(draft), "I a cc the excuse me two  words a full phrase");
  assert.deepEqual(draft[0], { label: "I", say: "I", image: 12 });
  assert.deepEqual(draft[4], { label: "execuse me", say: "excuse me", image: 34 });
  assert.equal(messageText(backspace(backspace(draft))), "I a cc the excuse me");

  const question = select(ck["1_276"], "?");
  assert.equal(messageText(appendItem([typed], question)), "two  words?");
  assert.equal(messageText(appendItem(appendSpace([typed]), question)), "two  words ?");
  assert.deepEqual(backspace(appendItem([typed], question)), [typed]);
  assert.deepEqual(backspace([]), []);
  assert.deepEqual(appendSpace([]), []);
  assert.equal(messageText(appendSpace(appendSpace([article]))), "a ");
});

test("the corrected z has its own symbol and the original x stays in place", () => {
  const board = ck["1_317"];
  const x = board.buttons.find((b) => b.id === board.grid.order[2][3])!;
  const z = board.buttons.find((b) => b.id === board.grid.order[3][1])!;
  assert.equal(x.character, "x");
  assert.equal(z.character, "z");
  assert.ok(x.image_id && z.image_id && x.image_id !== z.image_id);
});
