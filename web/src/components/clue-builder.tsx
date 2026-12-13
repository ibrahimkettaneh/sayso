import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Star } from "lucide-react";
import { clueTopics } from "../../../shared/clues";
import type { BoardButton, VocabularySet } from "../../../shared/data";
import { PLAYBACK_CHARACTER_LIMIT } from "../../../shared/draft-editor";
import { appendItem, boardItem, messageText } from "../../../shared/message";
import type { Item } from "../draft";
import { Button, Modal, symbolUrl } from "../ui";
import type { AAC } from "../use-aac";
import { BoardTiles } from "./board-tiles";
import { MyWords } from "./my-words";

/** When the word will not come: describe it with pictures (who, where, what it does). */
export function ClueBuilder({
  set,
  personalWords,
  speaking,
  onSpeak,
  onStop,
  onAdd,
  onClose,
}: {
  set: VocabularySet;
  personalWords: Pick<
    AAC,
    "myWords" | "addMyWord" | "updateMyWord" | "deleteMyWord"
  >;
  speaking: boolean;
  onSpeak(text: string): void;
  onStop(): void;
  onAdd(items: Item[]): void;
  onClose(): void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [path, setPath] = useState<string[]>([]);
  const [personal, setPersonal] = useState(false);
  const [showing, setShowing] = useState(false);
  const spokenHere = useRef(false);
  useEffect(
    () => () => {
      if (spokenHere.current) onStop();
    },
    [onStop],
  );
  const board = set.boards[path.at(-1) ?? ""];
  const text = messageText(items);

  function select(item: Item) {
    setItems((current) => appendItem(current, item));
    setPath([]);
    setPersonal(false);
  }
  function pick(button: BoardButton) {
    const to = button.load_board?.id;
    if (to === set.rootBoard) return setPath([]);
    if (to) return setPath((current) => [...current, to]);
    select(
      boardItem(
        button,
        false,
        button.image_id ? symbolUrl(button.image_id) : undefined,
      ),
    );
  }
  function back() {
    if (showing) setShowing(false);
    else if (personal) setPersonal(false);
    else if (path.length) setPath(path.slice(0, -1));
    else onClose();
  }
  const pictures = (size: string, textSize: string) =>
    items.map((item, i) => (
      <div key={i} className="flex flex-col items-center">
        {item.image !== undefined && (
          <img alt="" src={item.image} className={`${size} object-contain`} />
        )}
        <span className={`text-center font-semibold ${textSize}`}>
          {item.label}
        </span>
      </div>
    ));

  return (
    <Modal label="Give a clue" onClose={back}>
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 border-b border-[#d8dfd7] bg-white p-2">
          {(personal || board) && !showing && (
            <Button
              variant="outline"
              size="icon"
              aria-label="Back to previous clue page"
              onPress={back}
            >
              <ArrowLeft size={22} />
            </Button>
          )}
          <h2 className="flex-1 text-xl font-bold text-[#214f40]">
            {showing
              ? "My clue"
              : personal
                ? "My words"
                : board
                  ? board.name.replace(/^CommuniKate |^Vocal Flair 40 - /, "")
                  : "Give a clue"}
          </h2>
          <Button
            variant="outline"
            onPress={showing ? () => setShowing(false) : onClose}
          >
            {showing ? "Back to clues" : "Close clues"}
          </Button>
        </div>

        {showing ? (
          <div className="scroll-y flex min-h-0 flex-1 flex-col justify-center p-5">
            <div className="flex flex-wrap justify-center gap-3">
              {pictures("h-24 w-24", "text-2xl font-bold")}
            </div>
            <p className="mt-6 text-center text-4xl font-semibold text-black">
              {text}
            </p>
          </div>
        ) : personal ? (
          <div className="min-h-0 flex-1">
            <MyWords aac={personalWords} editing={false} onSay={select} />
          </div>
        ) : board ? (
          <div className="scroll-y min-h-0 flex-1 p-1">
            <BoardTiles board={board} set={set} onPick={pick} />
          </div>
        ) : (
          <div className="scroll-y flex min-h-0 flex-1 flex-col gap-2.5 p-3">
            {items.length === 0 ? (
              <p>Choose a picture that helps describe what you mean.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 rounded-xl border border-[#d8dfd7] bg-white p-2">
                  {pictures("h-12 w-12", "")}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onPress={() => {
                      onStop();
                      setShowing(true);
                    }}
                  >
                    Show clue
                  </Button>
                  <Button
                    variant="outline"
                    disabled={
                      !speaking && text.length > PLAYBACK_CHARACTER_LIMIT
                    }
                    onPress={
                      speaking
                        ? onStop
                        : () => {
                            spokenHere.current = true;
                            onSpeak(text);
                          }
                    }
                  >
                    {speaking ? "Stop voice" : "Speak clue"}
                  </Button>
                  <Button variant="outline" onPress={() => onAdd(items)}>
                    Add to message
                  </Button>
                  <Button
                    variant="ghost"
                    onPress={() => setItems(items.slice(0, -1))}
                  >
                    Remove last clue
                  </Button>
                </div>
                {text.length > PLAYBACK_CHARACTER_LIMIT && (
                  <p>Shorten the clue to speak it, or show it in full.</p>
                )}
              </>
            )}
            <div className="grid grid-cols-2 gap-2">
              {clueTopics(set).map((topic) => (
                <Button
                  key={topic.boardId}
                  variant="outline"
                  className="min-h-20 flex-col gap-1"
                  onPress={() => setPath([topic.boardId])}
                >
                  {topic.imageId && (
                    <img
                      alt=""
                      src={symbolUrl(topic.imageId)}
                      className="h-10 w-10 object-contain"
                    />
                  )}
                  {topic.label}
                </Button>
              ))}
            </div>
            {personalWords.myWords.length > 0 && (
              <Button variant="outline" onPress={() => setPersonal(true)}>
                <Star size={20} />
                Choose from My words
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
