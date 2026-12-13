import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  MAX_MY_WORDS,
  MY_WORD_COLUMNS,
  MY_WORDS_PER_PAGE,
  myWordLayout,
  myWordPageRows,
} from "../../../shared/model";
import type { MyWord } from "../../../shared/types";
import type { Item } from "../draft";
import { pickFile, shrinkPicture } from "../files";
import { photoUrl, pictureUrl, previewUrl } from "../photos";
import { Button, Card, Input, Modal, Press, cn, fitStyle, green } from "../ui";
import type { AAC } from "../use-aac";

type Draft = {
  id?: string;
  moveTo?: number;
  label: string;
  say: string;
  /** A saved photo's name, or the address of one just picked or drawn. */
  photo?: string | undefined;
  error?: string | undefined;
  confirmDelete?: boolean;
};

export function MyWords({
  aac,
  onSay,
  editing,
  makePicture,
}: {
  aac: Pick<AAC, "myWords" | "addMyWord" | "updateMyWord" | "deleteMyWord">;
  onSay(item: Item): void;
  editing: boolean;
  /** Present only when the server is switched on: draws a picture for a label. */
  makePicture?: ((label: string) => Promise<string>) | undefined;
}) {
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const words = aac.myWords;
  const { slots, addSlot, pages } = myWordLayout(words, editing);
  const current = Math.min(page, pages - 1);
  const original = draft?.id
    ? words.find((word) => word.id === draft.id)
    : undefined;
  const destination = draft?.moveTo ?? original?.slot;
  const swap = destination === undefined ? undefined : slots[destination];

  const edit = (word?: MyWord) =>
    setDraft(
      word
        ? {
            id: word.id,
            label: word.label,
            say: word.say ?? "",
            photo: word.photo,
          }
        : { label: "", say: "" },
    );
  const update = (partial: Partial<Draft>) =>
    setDraft((old) => (old ? { ...old, error: undefined, ...partial } : old));

  /** One thing at a time: a second tap while saving or drawing does nothing. */
  async function exclusive(action: () => Promise<void>, failure: string) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      update({
        error:
          error instanceof Error && error.message ? error.message : failure,
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const choosePhoto = () =>
    exclusive(async () => {
      const file = await pickFile("image/*");
      if (!file) return;
      // A square a few hundred pixels wide is all a tile shows.
      const small = await shrinkPicture(file, 640, { square: true });
      update({ photo: previewUrl(small) });
    }, "That photo could not be opened. Try another one.");
  const drawPicture = () =>
    exclusive(async () => {
      const label = draft?.label.trim();
      if (label && makePicture) update({ photo: await makePicture(label) });
    }, "The picture could not be made.");
  const save = () =>
    exclusive(async () => {
      if (!draft) return;
      const input = { label: draft.label, say: draft.say, photo: draft.photo };
      if (draft.id) {
        await aac.updateMyWord(draft.id, input, draft.moveTo);
        if (destination !== undefined)
          setPage(Math.floor(destination / MY_WORDS_PER_PAGE));
      } else {
        const slot = await aac.addMyWord(input);
        setPage(Math.floor(slot / MY_WORDS_PER_PAGE));
      }
      setDraft(null);
    }, "This word could not be saved.");

  return (
    <div className="flex h-full flex-col">
      {!words.length && !editing ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6">
          <p className="max-w-md text-center text-lg leading-7 text-[#31513d]">
            Add the words that matter most: names of people, places, foods,
            shows and pets. Each one becomes a tile, with a photo if you like.
          </p>
          <Button size="lg" onPress={() => edit()}>
            <Plus size={22} />
            Add a word
          </Button>
        </div>
      ) : (
        // Always the same five rows of four, with full-size targets even on a short screen.
        <div
          key={current}
          className="scroll-y grid min-h-0 flex-1 gap-1 p-0.5"
          style={{
            gridTemplateColumns: `repeat(${MY_WORD_COLUMNS}, minmax(0, 1fr))`,
            gridAutoRows: "minmax(52px, 1fr)",
          }}
        >
          {myWordPageRows(current)
            .flat()
            .map((i) => {
              const word = slots[i];
              if (editing && i === addSlot)
                return (
                  <Press
                    key={i}
                    aria-label="Add a word"
                    onPress={() => edit()}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#214f40] bg-[#f0f3eb] p-1 active:opacity-50"
                  >
                    <Plus size={28} color={green} />
                    <span className="text-center text-sm font-semibold text-[#214f40]">
                      Add a word
                    </span>
                  </Press>
                );
              if (!word) return <div key={i} />;
              return (
                <Press
                  tile={!editing}
                  key={word.id}
                  aria-label={editing ? `Change ${word.label}` : word.label}
                  onPress={() =>
                    editing
                      ? edit(word)
                      : onSay({
                          label: word.label,
                          say: word.say ?? word.label,
                          ...(word.photo
                            ? { image: photoUrl(word.photo) }
                            : {}),
                        })
                  }
                  className={cn(
                    "fit-box relative flex min-h-0 flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-[#444] bg-white p-1 active:opacity-50",
                    editing && "border-dashed border-[#214f40]",
                  )}
                >
                  {!!word.photo && (
                    <img
                      alt=""
                      src={photoUrl(word.photo)}
                      className="min-h-0 w-full flex-1 rounded-lg object-cover"
                    />
                  )}
                  <span
                    className="fit text-center font-semibold text-black"
                    style={fitStyle(
                      word.label,
                      word.photo ? "1rem" : "1.5rem",
                      word.photo ? "36cqb" : "88cqb",
                    )}
                  >
                    {word.label}
                  </span>
                  {editing && (
                    <span className="absolute right-1 top-1 rounded-full bg-white p-1">
                      <Pencil size={14} color={green} />
                    </span>
                  )}
                </Press>
              );
            })}
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center gap-2 border-t border-[#d8dfd7] bg-[#f0f3eb] p-1">
          <Button
            variant="outline"
            className="min-h-14 flex-1"
            disabled={current === 0}
            aria-label="Previous page"
            onPress={() => setPage(current - 1)}
          >
            <ChevronLeft size={28} />
            Prev
          </Button>
          <span className="px-2 text-sm font-semibold text-[#31513d]">
            {current + 1} / {pages}
          </span>
          <Button
            variant="outline"
            className="min-h-14 flex-1"
            disabled={current === pages - 1}
            aria-label="Next page"
            onPress={() => setPage(current + 1)}
          >
            Next
            <ChevronRight size={28} />
          </Button>
        </div>
      )}

      {draft && (
        <Modal
          kind="center"
          label={draft.id ? "Change this word" : "New word"}
          onClose={() => {
            if (!saving.current) setDraft(null);
          }}
        >
          <Card className="scroll-y flex max-h-[92%] w-full max-w-lg flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="flex-1 pr-2 text-xl font-bold text-[#214f40]">
                {draft.id ? "Change this word" : "New word"}
              </h2>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close"
                disabled={busy}
                onPress={() => setDraft(null)}
              >
                <X size={20} />
              </Button>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[#31513d]">On the tile</span>
              <Input
                autoFocus={!draft.id}
                disabled={busy}
                label="Word on the tile"
                placeholder="Amira, Grandma's house, pizza..."
                maxLength={100}
                value={draft.label}
                onText={(label) => update({ label })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[#31513d]">
                Say instead (optional)
              </span>
              <Input
                label="Say instead"
                disabled={busy}
                placeholder="My sister Amira"
                maxLength={2000}
                value={draft.say}
                onText={(say) => update({ say })}
              />
            </label>
            <div className="flex items-center gap-3">
              {draft.photo ? (
                <img
                  alt="Chosen photo"
                  src={pictureUrl(draft.photo)}
                  className="h-[88px] w-[88px] flex-none rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-[88px] w-[88px] flex-none items-center justify-center rounded-xl border-2 border-dashed border-[#d8dfd7] text-xs text-[#65705f]">
                  No photo
                </div>
              )}
              <div className="flex flex-1 flex-col gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onPress={() => void choosePhoto()}
                >
                  <ImagePlus size={18} />
                  {draft.photo ? "Change photo" : "Choose photo"}
                </Button>
                {!!makePicture && (
                  <Button
                    variant="outline"
                    disabled={busy || !draft.label.trim()}
                    title="Sends only the word on the tile to your server, which draws a picture for it"
                    onPress={() => void drawPicture()}
                  >
                    <Sparkles size={18} />
                    {busy ? "Working…" : "Make a picture"}
                  </Button>
                )}
                {!!draft.photo && (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onPress={() => update({ photo: undefined })}
                  >
                    <X size={18} />
                    Remove photo
                  </Button>
                )}
              </div>
            </div>
            {original && destination !== undefined && (
              <div className="flex flex-col gap-2">
                <p className="font-semibold text-[#31513d]">
                  Page {Math.floor(destination / MY_WORDS_PER_PAGE) + 1}, row{" "}
                  {Math.floor(
                    (destination % MY_WORDS_PER_PAGE) / MY_WORD_COLUMNS,
                  ) + 1}
                  , column {(destination % MY_WORD_COLUMNS) + 1}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={busy || destination === 0}
                    aria-label="Choose the previous tile position"
                    onPress={() => update({ moveTo: destination - 1 })}
                  >
                    <ArrowLeft size={18} />
                    Earlier
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={busy || destination === MAX_MY_WORDS - 1}
                    aria-label="Choose the next tile position"
                    onPress={() => update({ moveTo: destination + 1 })}
                  >
                    Later
                    <ArrowRight size={18} />
                  </Button>
                </div>
                {destination !== original.slot && (
                  <p aria-live="polite" className="text-sm text-[#31513d]">
                    {swap
                      ? `Save to swap places with ${swap.label}.`
                      : "Save to move to this empty position."}
                  </p>
                )}
              </div>
            )}
            {!!draft.error && (
              <p role="alert" className="text-sm text-red-800">
                {draft.error}
              </p>
            )}
            <Button
              disabled={busy || !draft.label.trim()}
              onPress={() => void save()}
            >
              <Check size={18} />
              Save
            </Button>
            {!!draft.id && (
              <Button
                variant="destructive"
                disabled={busy}
                onPress={() => {
                  if (!draft.confirmDelete)
                    return update({ confirmDelete: true });
                  if (draft.id) aac.deleteMyWord(draft.id);
                  setDraft(null);
                }}
              >
                <Trash2 size={18} />
                {draft.confirmDelete ? "Tap again to delete" : "Delete word"}
              </Button>
            )}
          </Card>
        </Modal>
      )}
    </div>
  );
}
