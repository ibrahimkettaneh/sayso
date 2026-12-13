import { useState } from "react";
import {
  ArrowLeft,
  Check,
  Grid2X2,
  Home,
  Keyboard,
  Trash2,
} from "lucide-react";
import type { BoardButton, VocabularySet } from "../../../shared/data";
import {
  editDraftItem,
  getDraftEditStatus,
  PLAYBACK_CHARACTER_LIMIT,
  typedReplacement,
} from "../../../shared/draft-editor";
import { boardItem } from "../../../shared/message";
import type { Item } from "../draft";
import { Button, Input, Modal, Press, symbolUrl } from "../ui";
import type { AAC } from "../use-aac";
import { BoardTiles } from "./board-tiles";
import { MyWords } from "./my-words";

type Change =
  | { kind: "none" }
  | { kind: "remove" }
  | { kind: "tile"; item: Item }
  | { kind: "type"; text: string };

function ItemDetails({ item }: { item: Item }) {
  return (
    <>
      {item.image !== undefined && (
        <img
          alt=""
          src={item.image}
          className="h-12 w-12 flex-none object-contain"
        />
      )}
      <span className="flex flex-1 flex-col text-left">
        <span className="text-lg font-semibold">{item.label}</span>
        {item.say !== item.label && (
          <span className="text-sm">Says “{item.say}”</span>
        )}
      </span>
    </>
  );
}

/** Change or remove one item of the message without rebuilding the rest. */
export function DraftEditor({
  draft,
  set,
  initialPath,
  personalWords,
  onSave,
  onCancel,
}: {
  draft: Item[];
  set: VocabularySet;
  initialPath: string[];
  personalWords: Pick<
    AAC,
    "myWords" | "addMyWord" | "updateMyWord" | "deleteMyWord"
  >;
  onSave(items: Item[]): void;
  onCancel(): void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const [change, setChange] = useState<Change>({ kind: "none" });
  const [pickerPath, setPickerPath] = useState<string[] | null>(null);
  const [pickingPersonal, setPickingPersonal] = useState(false);
  const original = index === null ? undefined : draft[index];
  let replacement: Item | null | undefined;
  if (change.kind === "remove") replacement = null;
  if (change.kind === "tile") replacement = change.item;
  if (change.kind === "type" && original)
    replacement = typedReplacement(original, change.text);
  const preview =
    index !== null && replacement !== undefined
      ? editDraftItem(draft, index, replacement)
      : draft;
  const { previewText, overLimit, canSave } = getDraftEditStatus(
    draft,
    preview,
  );
  const board = pickerPath ? set.boards[pickerPath.at(-1) ?? ""] : undefined;

  function pick(button: BoardButton) {
    const link = button.load_board?.id;
    if (link && pickerPath) {
      const existing = pickerPath.indexOf(link);
      setPickerPath(
        existing < 0
          ? [...pickerPath, link]
          : pickerPath.slice(0, existing + 1),
      );
      return;
    }
    const image = button.image_id ? symbolUrl(button.image_id) : undefined;
    setChange({ kind: "tile", item: boardItem(button, false, image) });
    setPickerPath(null);
  }
  function back() {
    if (pickingPersonal) setPickingPersonal(false);
    else if (pickerPath)
      setPickerPath(pickerPath.length > 1 ? pickerPath.slice(0, -1) : null);
    else setIndex(null);
  }

  return (
    <Modal label="Edit message" onClose={onCancel}>
      <div className="mx-auto flex h-full w-full max-w-2xl flex-col">
        <div className="flex items-center gap-2 border-b border-[#d8dfd7] px-2 py-1">
          {original && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={
                pickerPath || pickingPersonal
                  ? "Back from board"
                  : "Choose a different item"
              }
              onPress={back}
            >
              <ArrowLeft size={24} />
            </Button>
          )}
          <h2 className="flex-1 text-xl font-bold text-[#214f40]">
            {pickingPersonal
              ? "My words"
              : board
                ? "Choose a tile"
                : "Edit message"}
          </h2>
          <Button variant="outline" onPress={onCancel}>
            Cancel
          </Button>
        </div>
        {pickingPersonal ? (
          <div className="min-h-0 flex-1">
            <MyWords
              aac={personalWords}
              editing={false}
              onSay={(item) => {
                setChange({ kind: "tile", item });
                setPickingPersonal(false);
              }}
            />
          </div>
        ) : (
          <div
            key={board?.id ?? index ?? "items"}
            className="scroll-y flex min-h-0 flex-1 flex-col gap-2.5 p-3"
          >
            {board ? (
              <>
                <div className="flex items-center gap-2">
                  <h3 className="flex-1 font-bold">{board.name}</h3>
                  {board.id !== set.rootBoard && (
                    <Button
                      variant="outline"
                      onPress={() => setPickerPath([set.rootBoard])}
                    >
                      <Home size={20} />
                      Home
                    </Button>
                  )}
                </div>
                <BoardTiles board={board} set={set} onPick={pick} />
              </>
            ) : !original || index === null ? (
              <>
                <p className="font-semibold">Choose the item to change.</p>
                {draft.map((item, position) => (
                  <Press
                    key={position}
                    aria-label={`Item ${position + 1} of ${draft.length}, ${item.label}${item.say !== item.label ? `, says ${item.say}` : ""}`}
                    onPress={() => {
                      setIndex(position);
                      setChange({ kind: "none" });
                    }}
                    className="flex min-h-14 flex-none items-center gap-3 rounded-xl border border-[#a8b4aa] bg-white p-3 active:opacity-60"
                  >
                    <span className="font-bold text-[#31513d]">
                      {position + 1}
                    </span>
                    <ItemDetails item={item} />
                  </Press>
                ))}
              </>
            ) : (
              <>
                <p className="font-semibold">
                  Item {index + 1} of {draft.length}
                </p>
                <div className="flex items-center gap-3 rounded-xl bg-white p-3">
                  <ItemDetails item={original} />
                </div>
                <Button
                  variant="outline"
                  onPress={() =>
                    setPickerPath(
                      set.boards[initialPath.at(-1) ?? ""]
                        ? initialPath
                        : [set.rootBoard],
                    )
                  }
                >
                  <Grid2X2 size={20} />
                  Choose a replacement tile
                </Button>
                {personalWords.myWords.length > 0 && (
                  <Button
                    variant="outline"
                    onPress={() => setPickingPersonal(true)}
                  >
                    Choose from My words
                  </Button>
                )}
                <Button
                  variant="outline"
                  onPress={() =>
                    setChange(
                      change.kind === "type"
                        ? change
                        : { kind: "type", text: original.say },
                    )
                  }
                >
                  <Keyboard size={20} />
                  Type a replacement
                </Button>
                {change.kind === "type" && (
                  <Input
                    autoFocus
                    onFocus={(event) => event.target.select()}
                    label="Replacement text"
                    value={change.text}
                    onText={(text) => setChange({ kind: "type", text })}
                  />
                )}
                <Button
                  variant="destructive"
                  aria-pressed={change.kind === "remove"}
                  onPress={() => setChange({ kind: "remove" })}
                >
                  <Trash2 size={20} />
                  Remove item
                </Button>
                {preview !== draft && (
                  <div className="flex flex-col gap-2 rounded-xl bg-[#e7eee9] p-3">
                    <p aria-live="polite" className="font-bold">
                      {change.kind === "remove"
                        ? `Remove “${original.label}”`
                        : "Replacement"}
                    </p>
                    {replacement && (
                      <div className="flex items-center gap-3">
                        <ItemDetails item={replacement} />
                      </div>
                    )}
                    <p>
                      {preview.length
                        ? previewText
                        : "The message will be empty."}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {!board && !pickingPersonal && (original || overLimit > 0) && (
          <div className="border-t border-[#d8dfd7] p-2">
            <div aria-live="polite">
              {overLimit > 0 && (
                <p className="pb-2 text-sm text-[#9f342c]">
                  Shorten the message by at least {overLimit}{" "}
                  {overLimit === 1 ? "character" : "characters"} to fit the{" "}
                  {PLAYBACK_CHARACTER_LIMIT.toLocaleString("en-US")}-character
                  playback limit.
                  {canSave ? " You can save this shorter version." : ""}
                </p>
              )}
            </div>
            {original && (
              <Button
                className="w-full"
                disabled={!canSave}
                onPress={() => onSave(preview)}
              >
                <Check size={20} />
                Save
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
