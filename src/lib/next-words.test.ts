import assert from "node:assert/strict";
import { test } from "node:test";
import type { VocabularySet } from "../data";
import { buildListenIndex } from "./listen";
import {
  learnBigrams,
  MAX_NEXT_WORDS,
  suggestNext,
  type Bigrams,
} from "./next-words";

const set: VocabularySet = {
  name: "Test",
  licence: "",
  rootBoard: "home",
  boards: {
    home: {
      id: "home",
      name: "Home",
      grid: { rows: 1, columns: 3, order: [["b1", "b2", "b3"]] },
      buttons: [
        { id: "b1", label: "want" },
        { id: "b2", label: "water", image_id: "img-water" },
        { id: "b3", label: "tea" },
      ],
    },
  },
};
const index = buildListenIndex(
  set,
  [{ id: "g", slot: 0, label: "Grandma", say: "Grandma", photo: "g.jpg" }],
  [],
);

test("suggestions come from the person's own spoken pairs, as real tiles", () => {
  let bigrams: Bigrams = {};
  bigrams = learnBigrams(bigrams, ["I", "want", "water"]);
  bigrams = learnBigrams(bigrams, ["I", "want", "water"]);
  bigrams = learnBigrams(bigrams, ["I", "want", "tea"]);
  const next = suggestNext(bigrams, "want", index);
  assert.deepEqual(
    next.map((s) => [s.label, s.imageId]),
    [
      ["water", "img-water"],
      ["tea", undefined],
    ],
  );
  // A learned word with no tile is never suggested; unknown words are quiet.
  bigrams = learnBigrams(bigrams, ["want", "unicorns"]);
  assert.ok(!suggestNext(bigrams, "want", index).some((s) => s.label === "unicorns"));
  assert.deepEqual(suggestNext(bigrams, "zebra", index), []);
});

test("personal words surface with their photo", () => {
  const bigrams = learnBigrams({}, ["visit", "grandma"]);
  const next = suggestNext(bigrams, "visit", index);
  assert.equal(next[0]?.label, "Grandma");
  assert.equal(next[0]?.photo, "g.jpg");
});

test("the table stays bounded", () => {
  let bigrams: Bigrams = {};
  for (let i = 0; i < MAX_NEXT_WORDS + 5; i++)
    bigrams = learnBigrams(bigrams, ["want", String.fromCharCode(97 + i).repeat(3)]);
  assert.ok(Object.keys(bigrams.want).length <= MAX_NEXT_WORDS);
  // One-word messages and junk teach nothing.
  assert.equal(learnBigrams(bigrams, ["water"]), bigrams);
});
