import type { Board, BoardButton, VocabularySet } from "./data";
import type { MyWord } from "./types";
import { buildWordIndex } from "./word-finder";

/**
 * "My board": one home page the family arranges themselves, so words can sit
 * in the rows and columns the person's hands already know from another app.
 * It only places things; every tile is a word, a folder or a personal word.
 */
export type LayoutCell = {
  label: string;
  say?: string;
  /** A bundled symbol. */
  imageId?: string;
  color?: string;
  /** Opens this vocabulary board instead of adding a word. */
  board?: string;
  /** Shows this personal word's photo. */
  wordId?: string;
};
export type MyBoard = {
  rows: number;
  columns: number;
  /** Row by row; null is an empty place. */
  cells: (LayoutCell | null)[];
};

export const MY_BOARD_ID = "my-board";
export const MAX_BOARD_SIDE = 12;

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length <= max;
const isSide = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= MAX_BOARD_SIDE;

function readCell(value: unknown): LayoutCell | null {
  if (value === null) return null;
  if (!value || typeof value !== "object") throw new Error("bad cell");
  const cell = value as Record<string, unknown>;
  const { label, say, imageId, color, board, wordId } = cell;
  if (
    !isText(label, 100) ||
    !label.trim() ||
    (say !== undefined && !isText(say, 2000)) ||
    (imageId !== undefined &&
      !(isText(imageId, 64) && /^\w+$/.test(imageId))) ||
    (color !== undefined &&
      !(isText(color, 40) && /^[\w#(), .%]+$/.test(color))) ||
    (board !== undefined && !isText(board, 100)) ||
    (wordId !== undefined && !isText(wordId, 100))
  )
    throw new Error("bad cell");
  return {
    label,
    ...(say ? { say } : {}),
    ...(imageId ? { imageId } : {}),
    ...(color ? { color } : {}),
    ...(board ? { board } : {}),
    ...(wordId ? { wordId } : {}),
  };
}

/** Null when there is no board; throws on a damaged one so it is not overwritten. */
export function readMyBoard(value: unknown): MyBoard | null {
  if (value === undefined || value === null) return null;
  const failed = new Error("The saved My board could not be read.");
  if (typeof value !== "object") throw failed;
  const { rows, columns, cells } = value as Record<string, unknown>;
  if (
    !isSide(rows) ||
    !isSide(columns) ||
    !Array.isArray(cells) ||
    cells.length !== rows * columns
  )
    throw failed;
  try {
    return { rows, columns, cells: cells.map(readCell) };
  } catch {
    throw failed;
  }
}

export function emptyBoard(rows: number, columns: number): MyBoard {
  return { rows, columns, cells: Array(rows * columns).fill(null) };
}

/** Tiles keep their row and column; ones that no longer fit are dropped. */
export function resizeBoard(
  board: MyBoard,
  rows: number,
  columns: number,
): MyBoard {
  const next = emptyBoard(rows, columns);
  for (let r = 0; r < Math.min(rows, board.rows); r++)
    for (let c = 0; c < Math.min(columns, board.columns); c++)
      next.cells[r * columns + c] = board.cells[r * board.columns + c] ?? null;
  return next;
}

/** The same shape the bundled boards use, so one grid draws both. */
export function toBoard(
  mine: MyBoard,
  set: VocabularySet,
  myWords: readonly MyWord[],
): { board: Board; photos: Record<string, string> } {
  const photos: Record<string, string> = {};
  const buttons: BoardButton[] = [];
  const order: (string | null)[][] = [];
  for (let r = 0; r < mine.rows; r++) {
    const row: (string | null)[] = [];
    for (let c = 0; c < mine.columns; c++) {
      const cell = mine.cells[r * mine.columns + c];
      if (!cell) {
        row.push(null);
        continue;
      }
      const id = `c${r * mine.columns + c}`;
      const photo = cell.wordId
        ? myWords.find((word) => word.id === cell.wordId)?.photo
        : undefined;
      if (photo) photos[id] = photo;
      // A folder from another vocabulary stays as a plain word.
      const link =
        cell.board && set.boards[cell.board] ? cell.board : undefined;
      buttons.push({
        id,
        label: cell.label,
        ...(cell.say ? { vocalization: cell.say } : {}),
        ...(cell.imageId && !photo ? { image_id: cell.imageId } : {}),
        background_color: cell.color ?? "#fff",
        ...(link ? { load_board: { id: link } } : {}),
      });
      row.push(id);
    }
    order.push(row);
  }
  return {
    board: {
      id: MY_BOARD_ID,
      name: "My board",
      grid: { rows: mine.rows, columns: mine.columns, order },
      buttons,
    },
    photos,
  };
}

const key = (text: string) =>
  text.trim().replace(/\s+/g, " ").replace(/[‘’]/g, "'").toLowerCase();

export type TileChoice = LayoutCell & { kind: "mine" | "folder" | "word" };

/** Everything that can be placed: personal words, folders, then board words. */
export function buildTileChoices(
  set: VocabularySet,
  myWords: readonly MyWord[],
): TileChoice[] {
  const choices: TileChoice[] = myWords.map((word) => ({
    kind: "mine",
    label: word.label,
    ...(word.say ? { say: word.say } : {}),
    wordId: word.id,
  }));
  const folders = new Set<string>();
  for (const board of Object.values(set.boards))
    for (const button of board.buttons) {
      const target = button.load_board?.id;
      if (!target || !set.boards[target] || target === set.rootBoard) continue;
      if (folders.has(target)) continue;
      folders.add(target);
      choices.push({
        kind: "folder",
        label: button.label,
        board: target,
        ...(button.image_id ? { imageId: button.image_id } : {}),
        ...(button.background_color ? { color: button.background_color } : {}),
      });
    }
  const words = new Set<string>();
  // Fewest taps first, so the best-known copy of a repeated word wins.
  for (const { button } of buildWordIndex(set)) {
    const label = button.label || button.vocalization || "";
    if (!label || button.character || words.has(key(label))) continue;
    words.add(key(label));
    choices.push({
      kind: "word",
      label,
      ...(button.vocalization && button.vocalization !== label
        ? { say: button.vocalization }
        : {}),
      ...(button.image_id ? { imageId: button.image_id } : {}),
      ...(button.background_color ? { color: button.background_color } : {}),
    });
  }
  return choices;
}

export function searchChoices(choices: TileChoice[], query: string, limit = 8) {
  const term = key(query);
  if (!term) return [];
  const rank = (choice: TileChoice) => {
    const label = key(choice.label);
    return label === term
      ? 0
      : label.startsWith(term)
        ? 1
        : label.includes(term)
          ? 2
          : 3;
  };
  return choices
    .map((choice) => ({ choice, score: rank(choice) }))
    .filter(({ score }) => score < 3)
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ choice }) => choice);
}

const strip = ({ kind: _kind, ...cell }: TileChoice): LayoutCell => cell;

/**
 * The existing tile with this exact name, or the bare text when there is none.
 * When a word and a folder share the name, the caption's own capital decides:
 * boards write words in lower case ("help") and folders with a capital ("Help").
 */
export function cellForLabel(choices: TileChoice[], label: string): LayoutCell {
  // "Questions?" finds Questions; "Actions" finds Action, and the reverse.
  const term = key(label)
    .replace(/[^\p{L}\p{N}' ]+/gu, "")
    .trim();
  const wordFirst = /^\p{Ll}/u.test(label.trim());
  const pool = wordFirst
    ? [
        ...choices.filter((choice) => choice.kind !== "folder"),
        ...choices.filter((choice) => choice.kind === "folder"),
      ]
    : choices;
  const match = [term, term.replace(/s$/, ""), `${term}s`]
    .map((wanted) => pool.find((choice) => key(choice.label) === wanted))
    .find(Boolean);
  return match ? strip(match) : { label: label.trim().slice(0, 100) };
}
export const cellFromChoice = strip;

export type TextLine = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Merge the lines of one two-line label ("ice" over "cream"). */
function mergeStacked(lines: TextLine[]): TextLine[] {
  const sorted = [...lines].sort((a, b) => a.y - b.y);
  const merged: TextLine[] = [];
  for (const line of sorted) {
    const above = merged.find((other) => {
      const gap = line.y - (other.y + other.height);
      const overlap =
        Math.min(line.x + line.width, other.x + other.width) -
        Math.max(line.x, other.x);
      return (
        gap > -line.height * 0.5 &&
        gap < line.height * 0.6 &&
        overlap > Math.min(line.width, other.width) * 0.5
      );
    });
    if (!above) {
      merged.push({ ...line });
      continue;
    }
    const right = Math.max(above.x + above.width, line.x + line.width);
    above.text = `${above.text} ${line.text}`;
    above.x = Math.min(above.x, line.x);
    above.width = right - above.x;
    above.height = line.y + line.height - above.y;
  }
  return merged;
}

/**
 * How many equal steps fit across `size`. Labels sit at the same place in
 * every cell, so with the right count their offsets within a cell agree.
 * A multiple of the right count agrees just as well: take the smallest.
 */
function countSteps(centres: number[], size: number): number {
  if (!centres.length) return 1;
  const agreement = (count: number) => {
    let x = 0;
    let y = 0;
    for (const centre of centres) {
      const angle = (centre / (size / count)) * 2 * Math.PI;
      x += Math.cos(angle);
      y += Math.sin(angle);
    }
    return Math.hypot(x, y) / centres.length;
  };
  const scores = Array.from({ length: MAX_BOARD_SIDE }, (_, i) =>
    agreement(i + 1),
  );
  const best = Math.max(...scores);
  return scores.findIndex((score) => score >= best * 0.85) + 1;
}

/**
 * Turn the text found in a picture of a symbol grid into rows and columns.
 * The picture must be cropped to the grid itself.
 * ponytail: equal-sized cells and centred labels are assumed; the family
 * corrects the row and column counts by hand when the guess is off.
 */
export function gridFromText(
  lines: TextLine[],
  width: number,
  height: number,
  size?: { rows: number; columns: number },
): { rows: number; columns: number; labels: string[] } {
  const labels = mergeStacked(
    lines.filter(
      (line) =>
        /[\p{L}\p{N}]/u.test(line.text) && line.text.trim().length <= 40,
    ),
  );
  const columns =
    size?.columns ??
    countSteps(
      labels.map((l) => l.x + l.width / 2),
      width,
    );
  const rows =
    size?.rows ??
    countSteps(
      labels.map((l) => l.y + l.height / 2),
      height,
    );
  const cells: string[] = Array(rows * columns).fill("");
  // Top to bottom: the first text in a cell is its label; anything lower is
  // writing inside the picture (a STOP sign, a clock face).
  for (const label of labels.sort((a, b) => a.y - b.y)) {
    const column = Math.min(
      columns - 1,
      Math.max(0, Math.floor(((label.x + label.width / 2) / width) * columns)),
    );
    const row = Math.min(
      rows - 1,
      Math.max(0, Math.floor(((label.y + label.height / 2) / height) * rows)),
    );
    cells[row * columns + column] ||= label.text.trim().replace(/\s+/g, " ");
  }
  return { rows, columns, labels: cells };
}
