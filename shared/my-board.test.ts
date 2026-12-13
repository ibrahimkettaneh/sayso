import assert from "node:assert/strict";
import test from "node:test";
import { sets } from "./data";
import { makeBackup, readBackup } from "./backup";
import { DEFAULT_SETTINGS, readSaved, serializeSaved } from "./model";
import {
  MY_BOARD_ID,
  buildTileChoices,
  cellForLabel,
  emptyBoard,
  gridFromText,
  readMyBoard,
  resizeBoard,
  searchChoices,
  toBoard,
  type MyBoard,
} from "./my-board";

const set = sets.communikate20;
const mine = [{ id: "w1", slot: 0, label: "Grandma", photo: "g.jpg" }];
const choices = buildTileChoices(set, mine);

test("a layout keeps each tile's row and column when the grid changes size", () => {
  const board: MyBoard = {
    rows: 2,
    columns: 2,
    cells: [{ label: "a" }, { label: "b" }, null, { label: "d" }],
  };
  const wider = resizeBoard(board, 2, 3);
  assert.deepEqual(
    wider.cells.map((c) => c?.label ?? null),
    ["a", "b", null, null, "d", null],
  );
  assert.deepEqual(resizeBoard(wider, 1, 1).cells, [{ label: "a" }]);
});

test("existing tiles are found by name; unknown words stay as plain text", () => {
  const grandma = cellForLabel(choices, " grandma ");
  assert.equal(grandma.wordId, "w1");
  const folder = choices.find((c) => c.kind === "folder")!;
  assert.equal(
    cellForLabel(choices, folder.label.toUpperCase()).board,
    folder.board,
  );
  assert.deepEqual(cellForLabel(choices, "zzyzx"), { label: "zzyzx" });
  // Punctuation and a plural s do not stop a match.
  assert.equal(cellForLabel(choices, `${folder.label}?`).board, folder.board);
  assert.equal(cellForLabel(choices, "Grandmas").wordId, "w1");
  assert.equal(searchChoices(choices, "gran")[0].label, "Grandma");
  assert.deepEqual(searchChoices(choices, " "), []);
});

test("my board draws through the same board shape, with photos and folder links", () => {
  const folder = choices.find((c) => c.kind === "folder")!;
  const board: MyBoard = {
    rows: 1,
    columns: 4,
    cells: [
      cellForLabel(choices, "Grandma"),
      cellForLabel(choices, folder.label),
      null,
      { label: "x", board: "gone" },
    ],
  };
  const drawn = toBoard(board, set, mine);
  assert.equal(drawn.board.id, MY_BOARD_ID);
  assert.deepEqual(drawn.board.grid.order, [["c0", "c1", null, "c3"]]);
  assert.deepEqual(drawn.photos, { c0: "g.jpg" });
  assert.equal(drawn.board.buttons[1].load_board?.id, folder.board);
  // A folder that this vocabulary does not have is a plain word, not a dead link.
  assert.equal(drawn.board.buttons[2].load_board, undefined);
});

test("my board survives saving and a backup, and damaged data is refused", () => {
  const board: MyBoard = {
    rows: 1,
    columns: 2,
    cells: [{ label: "go", imageId: "abc123", color: "rgb(1, 2, 3)" }, null],
  };
  assert.deepEqual(
    readSaved(serializeSaved(DEFAULT_SETTINGS, [], [], board)).myBoard,
    board,
  );
  assert.equal(
    readSaved(serializeSaved(DEFAULT_SETTINGS, [], [])).myBoard,
    null,
  );
  const raw = makeBackup(DEFAULT_SETTINGS, [], [], {}, board);
  assert.equal(JSON.parse(raw).version, 3);
  assert.deepEqual(readBackup(raw).myBoard, board);
  assert.equal(JSON.parse(makeBackup(DEFAULT_SETTINGS, [], [], {})).version, 1);
  for (const bad of [
    { rows: 1, columns: 2, cells: [null] },
    { rows: 13, columns: 1, cells: Array(13).fill(null) },
    { rows: 1, columns: 1, cells: [{ label: "" }] },
    { rows: 1, columns: 1, cells: [{ label: "a", imageId: "../x" }] },
  ])
    assert.throws(() => readMyBoard(bad));
  assert.equal(emptyBoard(3, 4).cells.length, 12);
});

test("text found in a picture of a grid becomes rows and columns", () => {
  // 3 rows by 4 columns in a 400 x 300 picture, labels at the top of each cell.
  const words = [
    "I",
    "want",
    "more",
    "stop",
    "you",
    "",
    "go",
    "help",
    "ice",
    "People",
    "Food",
    "Places",
  ];
  const lines = words.flatMap((text, i) =>
    text
      ? [
          {
            text,
            x: (i % 4) * 100 + 35,
            y: Math.floor(i / 4) * 100 + 8,
            width: 30,
            height: 12,
          },
        ]
      : [],
  );
  // "ice" has a second line, and one picture has writing inside it.
  lines.push({ text: "cream", x: 28, y: 222, width: 44, height: 12 });
  lines.push({ text: "STOP", x: 330, y: 50, width: 40, height: 20 });
  const grid = gridFromText(lines, 400, 300);
  assert.equal(grid.rows, 3);
  assert.equal(grid.columns, 4);
  assert.deepEqual(grid.labels, [
    "I",
    "want",
    "more",
    "stop",
    "you",
    "",
    "go",
    "help",
    "ice cream",
    "People",
    "Food",
    "Places",
  ]);
  // The family can overrule the guess.
  assert.equal(
    gridFromText(lines, 400, 300, { rows: 3, columns: 2 }).labels.length,
    6,
  );
  assert.deepEqual(gridFromText([], 400, 300), {
    rows: 1,
    columns: 1,
    labels: [""],
  });
});

test("a lower-case caption prefers the word, a capitalised one the folder of the same name", () => {
  const choices = [
    { kind: "folder" as const, label: "help", board: "b1" },
    { kind: "word" as const, label: "help", imageId: "abc" },
    { kind: "folder" as const, label: "food", board: "b2" },
  ];
  assert.deepEqual(cellForLabel(choices, "help"), {
    label: "help",
    imageId: "abc",
  });
  assert.deepEqual(cellForLabel(choices, "Help"), {
    label: "help",
    board: "b1",
  });
  // With no word of that name, the folder is still found.
  assert.deepEqual(cellForLabel(choices, "food"), {
    label: "food",
    board: "b2",
  });
});
