import assert from "node:assert/strict";
import { test } from "node:test";
import type { VocabularySet } from "../data";
import {
  analyzeHeard,
  applyRank,
  buildListenIndex,
  rankCandidates,
} from "./listen";
import { DEFAULT_PHRASES } from "./model";
import type { MyWord } from "./types";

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
        { id: "b2", label: "Drinks", load_board: { id: "drinks" } },
        { id: "b3", label: "Places", load_board: { id: "places" } },
      ],
    },
    drinks: {
      id: "drinks",
      name: "Drinks",
      grid: { rows: 1, columns: 3, order: [["d1", "d2", "d3"]] },
      buttons: [
        { id: "d1", label: "tea", image_id: "img-tea" },
        { id: "d2", label: "coffee", image_id: "img-coffee" },
        { id: "d3", label: "water", vocalization: "water please" },
      ],
    },
    places: {
      id: "places",
      name: "Places",
      grid: { rows: 1, columns: 2, order: [["p1", "p2"]] },
      buttons: [
        { id: "p1", label: "park" },
        { id: "p2", label: "shop" },
      ],
    },
  },
};
const myWords: MyWord[] = [
  { id: "g", slot: 0, label: "Grandma", say: "Grandma", photo: "g.jpg" },
];
const index = buildListenIndex(set, myWords, DEFAULT_PHRASES);

test("a choice question offers the partner's own options, tied to real tiles", () => {
  const heard = analyzeHeard(index, "Do you want tea or coffee?");
  assert.equal(heard.kind, "choice");
  const [first, second] = heard.suggestions;
  assert.deepEqual(
    [first.label, first.source, first.imageId],
    ["tea", "their-words", "img-tea"],
  );
  assert.deepEqual([second.label, second.imageId], ["coffee", "img-coffee"]);
});

test("choices the board lacks are still offered verbatim", () => {
  const heard = analyzeHeard(index, "Shall we take the bus or walk?");
  assert.equal(heard.kind, "choice");
  const labels = heard.suggestions.map((s) => s.label);
  assert.ok(labels.includes("bus") && labels.includes("walk"), labels.join());
  assert.ok(
    heard.suggestions
      .filter((s) => ["bus", "walk"].includes(s.label))
      .every((s) => s.source === "their-words" && !s.imageId),
  );
});

test("a mentioned personal word comes first after choices", () => {
  const heard = analyzeHeard(index, "Is Grandma coming today?");
  assert.equal(heard.kind, "yesno");
  assert.equal(heard.suggestions[0]?.label, "Grandma");
  assert.equal(heard.suggestions[0]?.source, "my-words");
  assert.equal(heard.suggestions[0]?.photo, "g.jpg");
});

test("where-questions open the Places board; content words match tiles", () => {
  const heard = analyzeHeard(index, "Where do you want to go?");
  assert.equal(heard.kind, "wh");
  const folder = heard.suggestions.find((s) => s.source === "folder");
  assert.deepEqual(folder?.path, ["home", "places"]);
  // Question-stem verbs like "want" are stop words: one tap on Home already.
  assert.ok(!heard.suggestions.some((s) => s.label === "want"));
  const park = analyzeHeard(index, "Where is the park?");
  assert.ok(park.suggestions.some((s) => s.label === "park"));
});

test("plural and spoken forms still find their tile", () => {
  const heard = analyzeHeard(index, "Did you visit the shops?");
  const tile = heard.suggestions.find((s) => s.source === "board");
  assert.equal(tile?.label, "shop");
  const water = analyzeHeard(index, "More water?");
  assert.equal(water.suggestions[0]?.say, "water please");
});

test("statements and junk stay quiet instead of guessing", () => {
  assert.equal(analyzeHeard(index, "").suggestions.length, 0);
  const heard = analyzeHeard(index, "lovely weather we are having");
  assert.equal(heard.kind, "other");
  assert.equal(heard.suggestions.length, 0);
  const long = analyzeHeard(index, "or ".repeat(400));
  assert.ok(long.suggestions.length <= 5);
});

test("the decider candidate pool holds only existing things, ids resolve back", () => {
  const candidates = rankCandidates(index);
  const ids = candidates.map((c) => c.id);
  assert.ok(ids.includes("mine-g") && ids.includes("folder-places"));
  assert.ok(ids.includes("board-tea") && ids.includes("phrase-break"));
  assert.ok(candidates.length <= 350);
});

test("applyRank keeps the partner's verbatim choices first and drops junk ids", () => {
  const heard = analyzeHeard(index, "Do you want tea or coffee?");
  const ranked = applyRank(index, heard, [
    "board-water",
    "board-tea", // duplicate of the pinned their-words chip: skipped
    "made-up-id",
    "folder-places",
  ]);
  assert.deepEqual(
    ranked.suggestions.map((s) => s.label),
    ["tea", "coffee", "water", "Places"],
  );
  assert.equal(ranked.suggestions[0].source, "their-words");
  // An empty or useless ranking changes nothing.
  assert.deepEqual(applyRank(index, heard, ["nope"]), heard);
});

test("a saved phrase surfaces when the question shares a content word", () => {
  const heard = analyzeHeard(index, "Do you need a break now?");
  const phrase = heard.suggestions.find((s) => s.source === "phrase");
  assert.ok(phrase && /break/i.test(phrase.say));
});
