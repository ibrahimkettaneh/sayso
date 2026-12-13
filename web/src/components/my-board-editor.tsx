import { useMemo, useState } from "react";
import { Check, ImagePlus, Minus, Plus, Trash2, X } from "lucide-react";
import type { VocabularySet } from "../../../shared/data";
import {
  MAX_BOARD_SIDE,
  buildTileChoices,
  cellForLabel,
  cellFromChoice,
  emptyBoard,
  resizeBoard,
  searchChoices,
  type LayoutCell,
  type MyBoard,
} from "../../../shared/my-board";
import { callServer } from "../api";
import { pickFile, shrinkPicture, toBase64 } from "../files";
import { photoUrl } from "../photos";
import { Button, Input, Modal, Press, cn, symbolUrl } from "../ui";
import type { AAC } from "../use-aac";

const KIND = { mine: "My word", folder: "Folder", word: "Word" } as const;

function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange(next: number): void;
}) {
  return (
    <div className="flex flex-1 items-center gap-1">
      <span className="flex-1 font-semibold text-[#31513d]">
        {label}: {value}
      </span>
      <Button
        variant="outline"
        size="icon"
        disabled={value <= 1}
        aria-label={`Fewer ${label.toLowerCase()}`}
        onPress={() => onChange(value - 1)}
      >
        <Minus size={18} />
      </Button>
      <Button
        variant="outline"
        size="icon"
        disabled={value >= MAX_BOARD_SIDE}
        aria-label={`More ${label.toLowerCase()}`}
        onPress={() => onChange(value + 1)}
      >
        <Plus size={18} />
      </Button>
    </div>
  );
}

/** Arrange one home page by hand, or start from a screenshot of another app's page. */
export function MyBoardEditor({
  aac,
  set,
  onClose,
}: {
  aac: Pick<
    AAC,
    "myBoard" | "setMyBoard" | "myWords" | "settings" | "cloudReady"
  >;
  set: VocabularySet;
  onClose(): void;
}) {
  const [draft, setDraft] = useState<MyBoard | null>(aac.myBoard);
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [fromPicture, setFromPicture] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const choices = useMemo(
    () => buildTileChoices(set, aac.myWords),
    [set, aac.myWords],
  );
  const results = useMemo(
    () => searchChoices(choices, query),
    [choices, query],
  );

  /** The server reads the words; every tile placed is still one of Sayso's own. */
  async function readPicture() {
    if (busy) return;
    setNotice("");
    try {
      const file = await pickFile("image/*");
      if (!file) return;
      setBusy(true);
      const picture = await shrinkPicture(file, 1600, { quality: 0.85 });
      const { rows } = await callServer(
        aac.settings,
        "read",
        { imageBase64: await toBase64(picture), mimeType: "image/jpeg" },
        new AbortController().signal,
      );
      setDraft({
        rows: rows.length,
        columns: rows[0]?.length ?? 1,
        cells: rows
          .flat()
          .map((label) => (label ? cellForLabel(choices, label) : null)),
      });
      setFromPicture(true);
      setSelected(null);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "The picture could not be read.",
      );
    } finally {
      setBusy(false);
    }
  }
  function setCell(cell: LayoutCell | null) {
    if (!draft || selected === null) return;
    setDraft({
      ...draft,
      cells: draft.cells.map((old, i) => (i === selected ? cell : old)),
    });
    setSelected(null);
    setQuery("");
  }
  const cell = draft && selected !== null ? draft.cells[selected] : null;
  const plain = query.trim();
  const picture = (item: LayoutCell) => {
    const photo = item.wordId
      ? aac.myWords.find((word) => word.id === item.wordId)?.photo
      : undefined;
    return photo
      ? photoUrl(photo)
      : item.imageId
        ? symbolUrl(item.imageId)
        : undefined;
  };
  const scanButton = (label: string) =>
    aac.cloudReady ? (
      <Button
        variant="outline"
        disabled={busy}
        onPress={() => void readPicture()}
      >
        <ImagePlus size={18} />
        {busy ? "Reading…" : label}
      </Button>
    ) : null;

  return (
    <Modal label="My board" onClose={onClose}>
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-4 py-2">
          <h2 className="flex-1 text-2xl font-bold text-[#214f40]">My board</h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close without saving"
            onPress={onClose}
          >
            <X size={22} />
          </Button>
        </div>
        <div className="scroll-y flex min-h-0 flex-1 flex-col gap-3.5 p-4 pt-0">
          {!draft ? (
            <>
              <p className="text-base leading-7 text-[#31513d]">
                Arrange one home page yourself, so the words sit in the rows and
                columns their hands already know. It becomes the first page of
                the board. Every other page stays where it is.
              </p>
              <Button onPress={() => setDraft(emptyBoard(4, 5))}>
                <Plus size={18} />
                Start with an empty grid
              </Button>
              <p className="text-base leading-7 text-[#31513d]">
                {aac.cloudReady
                  ? "Or copy the places from another app: take a screenshot of its home page and choose it here. The screenshot is sent to your Sayso server, which reads the words on the buttons; Sayso then puts its own tiles in the same places. The picture is not kept."
                  : "To copy the places from a screenshot of another app instead, switch on Cloud voice in Settings first: reading a picture needs your Sayso server."}
              </p>
              {scanButton("Copy places from a screenshot")}
            </>
          ) : (
            <>
              <div className="flex gap-4">
                <Stepper
                  label="Rows"
                  value={draft.rows}
                  onChange={(rows) => {
                    setSelected(null);
                    setDraft(resizeBoard(draft, rows, draft.columns));
                  }}
                />
                <Stepper
                  label="Columns"
                  value={draft.columns}
                  onChange={(columns) => {
                    setSelected(null);
                    setDraft(resizeBoard(draft, draft.rows, columns));
                  }}
                />
              </div>
              <p className="text-sm leading-5 text-[#65705f]">
                {fromPicture
                  ? "Read from your picture. Check it against the original, then tap any tile to correct it."
                  : "Tap a place to put a word, a folder or one of your words there."}
              </p>
              <div className="scroll-x flex-none">
                <div
                  className="grid gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${draft.columns}, minmax(54px, 1fr))`,
                  }}
                >
                  {draft.cells.map((item, index) => {
                    const image = item ? picture(item) : undefined;
                    const row = Math.floor(index / draft.columns) + 1;
                    const column = (index % draft.columns) + 1;
                    return (
                      <Press
                        key={index}
                        aria-label={`Row ${row}, column ${column}: ${item?.label ?? "empty"}`}
                        aria-pressed={selected === index}
                        onPress={() => {
                          setSelected(index);
                          setQuery(item?.label ?? "");
                        }}
                        style={{ backgroundColor: item?.color ?? "#fff" }}
                        className={cn(
                          "flex h-16 flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-[#444] p-0.5",
                          !item &&
                            "border-dashed border-[#b9c4b6] !bg-[#f0f3eb]",
                          selected === index && "border-4 border-[#1649a5]",
                        )}
                      >
                        {!!image && (
                          <img
                            alt=""
                            src={image}
                            className="h-[26px] w-full object-contain"
                          />
                        )}
                        <span className="line-clamp-2 rounded bg-white/80 px-0.5 text-center text-xs font-semibold leading-4 text-black [overflow-wrap:anywhere]">
                          {item?.label ?? "+"}
                        </span>
                      </Press>
                    );
                  })}
                </div>
              </div>

              {selected !== null && (
                <div className="flex flex-col gap-2 rounded-2xl border border-[#d8dfd7] bg-white p-3">
                  <p className="font-semibold text-[#31513d]">
                    Row {Math.floor(selected / draft.columns) + 1}, column{" "}
                    {(selected % draft.columns) + 1}
                  </p>
                  <Input
                    autoFocus
                    label="Word or folder for this place"
                    placeholder="Type a word or a folder name"
                    maxLength={100}
                    value={query}
                    onText={setQuery}
                  />
                  {results.map((choice, i) => {
                    const image = picture(choice);
                    return (
                      <Press
                        key={i}
                        aria-label={`${KIND[choice.kind]}: ${choice.label}`}
                        onPress={() => setCell(cellFromChoice(choice))}
                        className="flex min-h-12 items-center gap-2 rounded-lg border border-[#b9c4b6] bg-[#fcfdf8] px-2 text-left active:opacity-50"
                      >
                        {image ? (
                          <img
                            alt=""
                            src={image}
                            className="h-9 w-9 flex-none object-contain"
                          />
                        ) : (
                          <span className="w-9 flex-none" />
                        )}
                        <span className="flex-1 text-base font-semibold text-black">
                          {choice.label}
                        </span>
                        <span className="text-xs text-[#65705f]">
                          {KIND[choice.kind]}
                        </span>
                      </Press>
                    );
                  })}
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      disabled={!plain}
                      onPress={() => setCell({ label: plain })}
                    >
                      Words only, no picture
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={!cell}
                      onPress={() => setCell(null)}
                    >
                      <Trash2 size={18} />
                      Empty
                    </Button>
                  </div>
                </div>
              )}

              <Button
                onPress={() => {
                  aac.setMyBoard(draft);
                  onClose();
                }}
              >
                <Check size={18} />
                Save my board
              </Button>
              {scanButton("Start again from a screenshot")}
              {!!aac.myBoard && (
                <Button
                  variant="destructive"
                  onPress={() => {
                    if (!confirmRemove) return setConfirmRemove(true);
                    aac.setMyBoard(null);
                    onClose();
                  }}
                >
                  <Trash2 size={18} />
                  {confirmRemove ? "Tap again to remove it" : "Remove my board"}
                </Button>
              )}
            </>
          )}
          {!!notice && (
            <p role="alert" className="text-sm text-red-800">
              {notice}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
