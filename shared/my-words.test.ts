import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PHRASES,
  DEFAULT_SETTINGS,
  MAX_MY_WORDS,
  MY_WORDS_PER_PAGE,
  addPersonalWord,
  cleanMyWord,
  deletePersonalWord,
  isPhotoName,
  myWordLayout,
  myWordPageRows,
  readSaved,
  serializeSaved,
  updatePersonalWord,
} from "./model";
import type { MyWord } from "./types";

const settings = { ...DEFAULT_SETTINGS, serverUrl: "", rate: 1 };
const saved = (myWords: unknown) =>
  JSON.stringify({ version: 1, settings, phrases: DEFAULT_PHRASES, myWords });
const reload = (words: MyWord[]) =>
  readSaved(serializeSaved(DEFAULT_SETTINGS, DEFAULT_PHRASES, words)).myWords;
const legacyBoard = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: String(i),
    label: `Word ${i}`,
  }));

test("old saves without personal words still load", () => {
  const old = JSON.stringify({
    version: 1,
    settings,
    phrases: DEFAULT_PHRASES,
  });
  assert.deepEqual(readSaved(old).myWords, []);
  assert.deepEqual(readSaved(old).phrases, DEFAULT_PHRASES);
});

test("legacy words retain their positions, wording and photos after migration and reload", () => {
  const words = [
    { id: "a", label: "Amira", say: "My sister Amira", photo: "1-abc.jpg" },
    { id: "b", label: "Pizza" },
  ];
  const restored = readSaved(saved(words)).myWords;
  assert.deepEqual(
    restored,
    words.map((w, slot) => ({ ...w, slot })),
  );
  assert.deepEqual(reload(restored), restored);
});

test("partial slot metadata is recovered without displacing a valid slot", () => {
  const slots = [undefined, 0, 0, 120, -1, 2.5, "4", 119];
  const words = legacyBoard(slots.length).map((w, i) => ({
    ...w,
    slot: slots[i],
  }));
  const restored = readSaved(saved(words)).myWords;
  assert.deepEqual(
    restored.map((w) => w.slot),
    [1, 0, 2, 3, 4, 5, 6, 119],
  );
  assert.deepEqual(
    restored.map((w) => w.id),
    words.map((w) => w.id),
  );
  assert.deepEqual(reload(restored), restored);
});

test("two legacy tiles with the same ID remain independently editable", () => {
  const restored = readSaved(
    saved([
      { id: "a", label: "Mum" },
      { id: "a", label: "Dad" },
      { id: "recovered-word-1", label: "Dog" },
    ]),
  ).myWords;
  assert.equal(new Set(restored.map((w) => w.id)).size, 3);
  assert.deepEqual(
    deletePersonalWord(restored, restored[1].id).map((w) => w.label),
    ["Mum", "Dog"],
  );
  assert.deepEqual(reload(restored), restored);
});

test("malformed personal words are refused, not dropped", () => {
  for (const bad of [
    "nope",
    [{ id: "a" }],
    [{ id: "", label: "x" }],
    [{ id: "a", label: "   " }],
    [{ id: "a", label: "x".repeat(101) }],
    [{ id: "a", label: "x", say: 5 }],
    // Photo names can never reach outside the app's photo folder.
    [{ id: "a", label: "x", photo: "../../databases/x.jpg" }],
    [{ id: "a", label: "x", photo: "file:///sdcard/x.jpg" }],
    Array.from({ length: MAX_MY_WORDS + 1 }, (_, i) => ({
      id: String(i),
      label: "x",
    })),
  ])
    assert.throws(() => readSaved(saved(bad)), /personal words/);
});

test("photo names and tile cleaning", () => {
  assert.ok(isPhotoName("1712-abc123.png"));
  assert.ok(!isPhotoName("a/b.jpg"));
  assert.ok(!isPhotoName("x.exe"));
  assert.equal(cleanMyWord("a", "  "), null);
  assert.deepEqual(cleanMyWord("a", " Mum ", " Mum "), {
    id: "a",
    label: "Mum",
  });
  assert.deepEqual(cleanMyWord("a", "Mum", "My mum", "p.jpg"), {
    id: "a",
    label: "Mum",
    say: "My mum",
    photo: "p.jpg",
  });
});

test("deletion leaves a hole and adding fills it without moving later pages", () => {
  const words = readSaved(saved(legacyBoard(22))).myWords;
  const remaining = reload(deletePersonalWord(words, "3"));
  const board = myWordLayout(remaining, false);
  assert.equal(board.addSlot, 3);
  assert.equal(board.slots[3], undefined);
  assert.equal(board.pages, 2);
  for (const w of remaining) assert.deepEqual(board.slots[Number(w.id)], w);
  const added = reload(addPersonalWord(remaining, { id: "new", label: "New" }));
  assert.deepEqual(
    added.filter((w) => w.id !== "new"),
    remaining,
  );
  assert.equal(myWordLayout(added, true).slots[3]?.id, "new");
});

test("an explicit move swaps only the destination, even across pages", () => {
  const words = readSaved(saved(legacyBoard(22))).myWords;
  const edited = {
    ...words[18],
    label: "Amira",
    say: "My sister Amira",
    photo: "a.jpg",
  };
  const swapped = reload(updatePersonalWord(words, edited, 21));
  assert.equal(words[18].slot, 18);
  assert.equal(words[21].slot, 21);
  assert.deepEqual(myWordLayout(swapped, false).slots[21], {
    ...edited,
    slot: 21,
  });
  assert.deepEqual(myWordLayout(swapped, false).slots[18], {
    ...words[21],
    slot: 18,
  });
  for (const w of words.filter((w) => w.id !== "18" && w.id !== "21"))
    assert.deepEqual(
      swapped.find((s) => s.id === w.id),
      w,
    );
  const renamed = updatePersonalWord(swapped, { ...edited, label: "Amira K." });
  assert.equal(myWordLayout(renamed, false).slots[21]?.label, "Amira K.");
});

test("moving into a vacant position leaves the old position empty after reload", () => {
  const words = readSaved(saved(legacyBoard(2))).myWords;
  const moved = reload(updatePersonalWord(words, words[0], 119));
  const board = myWordLayout(moved, false);
  assert.equal(board.pages, 6);
  assert.equal(board.addSlot, 0);
  assert.equal(board.slots[0], undefined);
  assert.deepEqual(board.slots[119], { ...words[0], slot: 119 });
  assert.deepEqual(board.slots[1], words[1]);
  assert.equal(myWordLayout(deletePersonalWord(moved, "0"), false).pages, 1);
  for (const slot of [-1, 120, 3.5]) {
    assert.throws(() => updatePersonalWord(moved, words[0], slot), /position/);
  }
});

test("four columns and five rows per page, with an add page only when needed", () => {
  assert.deepEqual(myWordPageRows(0), [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [8, 9, 10, 11],
    [12, 13, 14, 15],
    [16, 17, 18, 19],
  ]);
  assert.deepEqual(myWordPageRows(1)[0], [20, 21, 22, 23]);
  assert.equal(myWordPageRows(5)[4][3], 119);
  assert.equal(myWordLayout([], true).pages, 1);
  const words = readSaved(saved(legacyBoard(MY_WORDS_PER_PAGE))).myWords;
  assert.equal(myWordLayout(words, false).pages, 1);
  assert.equal(myWordLayout(words, true).pages, 2);
  assert.equal(myWordLayout(words, true).addSlot, 20);
  const next = addPersonalWord(words, { id: "more", label: "More" });
  assert.equal(myWordLayout(next, false).slots[20]?.id, "more");
  assert.equal(myWordLayout(deletePersonalWord(words, "0"), true).pages, 1);

  const full = readSaved(saved(legacyBoard(MAX_MY_WORDS))).myWords;
  assert.equal(myWordLayout(full, true).addSlot, -1);
  assert.equal(myWordLayout(full, true).pages, 6);
  assert.throws(
    () => addPersonalWord(full, { id: "over", label: "Over" }),
    /limit/,
  );
  const refilled = addPersonalWord(deletePersonalWord(full, "19"), {
    id: "last",
    label: "Last",
  });
  assert.equal(myWordLayout(reload(refilled), true).slots[19]?.id, "last");
});
