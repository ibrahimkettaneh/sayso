import assert from "node:assert/strict";
import { test } from "node:test";
import {
  sets,
  type Board,
  type BoardButton,
  type VocabularySet,
} from "../data";
import {
  buildWordIndex,
  describeWordLocation,
  MAX_QUERY_LENGTH,
  MAX_WORD_RESULTS,
  searchWords,
} from "./word-finder";

test("both vocabularies give the printed labels of every tap from Home", () => {
  for (const set of Object.values(sets)) {
    const words = buildWordIndex(set);
    assert.ok(words.length > 0);
    for (const { path, steps, button, row, column } of words) {
      assert.equal(path[0], set.rootBoard);
      assert.equal(steps[0], "Home");
      assert.equal(steps.length, path.length + 1);
      let current = set.boards[set.rootBoard];
      for (let i = 1; i < path.length; i++) {
        const slots = current.grid.order.flat();
        assert.ok(
          current.buttons.some(
            (tile) =>
              slots.includes(tile.id) &&
              tile.label === steps[i] &&
              tile.load_board?.id === path[i] &&
              !tile.action,
          ),
        );
        current = set.boards[path[i]];
      }
      assert.equal(current.grid.order[row - 1][column - 1], button.id);
      assert.ok(current.buttons.includes(button));
      assert.equal(steps.at(-1), button.label);
      assert.ok(!button.action && !button.load_board);
    }
  }
});

test("CommuniKate finds a spoken phrase under its printed spelling and keeps both pizza locations", () => {
  const index = buildWordIndex(sets.communikate20);
  const { matches } = searchWords(index, "  EXCUSE    me  ");
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].steps, ["Home", "Chatting", "execuse me"]);
  assert.deepEqual(searchWords(index, "execuse").matches, matches);
  assert.deepEqual(
    searchWords(index, "pizza").matches.map((w) => w.steps),
    [
      ["Home", "Food", "Meals", "pizza"],
      ["Home", "Food", "Fast Food", "pizza"],
    ],
  );
});

test("Vocal Flair follows the visible links even when consecutive tiles share a label", () => {
  const index = buildWordIndex(sets.vocalflair40);
  const [pizza] = searchWords(index, "pizza").matches;
  assert.deepEqual(pizza.steps, [
    "Home",
    "categories",
    "meals",
    "meals",
    "pizza",
  ]);
});

test("Vocal Flair distinguishes the two questions tiles for ‘will’ in both result labels", () => {
  const index = buildWordIndex(sets.vocalflair40);
  const { matches } = searchWords(index, "will");
  const will = matches.filter(({ button }) => button.label === "will");
  assert.deepEqual(
    will.map((word) => {
      const { displayedPath, accessibilityLabel } = describeWordLocation(word);
      return [displayedPath, accessibilityLabel];
    }),
    [
      [
        "Home → questions → will (row 1, column 2)",
        "Show will on the board. Home, then questions, then will, row 1, column 2",
      ],
      [
        "Home → questions → will (row 4, column 2)",
        "Show will on the board. Home, then questions, then will, row 4, column 2",
      ],
      [
        "Home → actions → verbs a-z → u-v-w → will",
        "Show will on the board. Home, then actions, then verbs a-z, then u-v-w, then will",
      ],
    ],
  );
});

function board(
  id: string,
  slots: (string | null)[],
  buttons: BoardButton[],
): Board {
  return {
    id,
    name: id,
    grid: { rows: 1, columns: slots.length, order: [slots] },
    buttons,
  };
}

function link(id: string, label: string, target: string): BoardButton {
  return { id, label, load_board: { id: target } };
}

test("cycles, shared destinations, hidden slots and editor actions preserve the shortest playable route", () => {
  const set: VocabularySet = {
    name: "Test",
    licence: "",
    rootBoard: "root",
    boards: {
      root: board(
        "root",
        ["detour", null, "direct", "alias", "clear", "broken", "missing"],
        [
          link("alias", "Other entrance", "target"),
          link("detour", "Detour", "side"),
          link("direct", "Shortcut", "target"),
          { ...link("clear", "Clear", "hidden"), action: "clear" },
          link("broken", "Broken link", "absent"),
          link("offgrid", "Hidden link", "hidden"),
          { id: "unused", label: "Hidden word" },
        ],
      ),
      side: board(
        "side",
        ["longer"],
        [link("longer", "A longer route", "target")],
      ),
      target: board(
        "target",
        ["home", "word", "word", "undo"],
        [
          link("home", "Start again", "root"),
          { id: "word", label: "Friend" },
          { id: "undo", label: "Undo", action: "backspace" },
        ],
      ),
      hidden: board(
        "hidden",
        ["unused"],
        [{ id: "unused", label: "Unreachable" }],
      ),
    },
  };
  const words = buildWordIndex(set);
  assert.equal(words.length, 1);
  assert.deepEqual(words[0].steps, ["Home", "Shortcut", "Friend"]);
  assert.deepEqual(words[0].path, ["root", "target"]);
  assert.equal(words[0].button.id, "word");
});

test("the result cap keeps exact and prefix matches ahead of earlier partial matches", () => {
  const tiles = Array.from({ length: MAX_WORD_RESULTS + 1 }, (_, i) => ({
    id: String(i),
    label: `my cat ${i}`,
  }));
  tiles.push({ id: "prefix", label: "catalog" }, { id: "exact", label: "cat" });
  const longLabel = "x".repeat(MAX_QUERY_LENGTH);
  tiles.push({ id: "long", label: longLabel });
  const index = buildWordIndex({
    rootBoard: "root",
    name: "Test",
    licence: "",
    boards: {
      root: board(
        "root",
        tiles.map((t) => t.id),
        tiles,
      ),
    },
  });
  const { matches, total } = searchWords(index, "cat");
  assert.equal(total, MAX_WORD_RESULTS + 3);
  assert.equal(matches.length, MAX_WORD_RESULTS);
  assert.deepEqual(
    matches.slice(0, 2).map((w) => w.button.id),
    ["exact", "prefix"],
  );
  assert.equal(
    searchWords(index, longLabel + "extra").matches[0].button.id,
    "long",
  );
  for (const query of ["", "   ", "nowhere"]) {
    assert.deepEqual(searchWords(index, query), { matches: [], total: 0 });
  }
});
