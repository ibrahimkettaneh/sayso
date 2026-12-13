import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  Camera,
  Check,
  Delete,
  Ear,
  Folder,
  Grid3x3,
  Home,
  Keyboard,
  Maximize2,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Settings2,
  Share,
  Square,
  Star,
  Trash2,
  Undo2,
  Volume2,
  X,
} from "lucide-react";
import { vocabularyFor, type BoardButton } from "../../shared/data";
import { pageSlug, parseLink } from "../../shared/links";
import {
  analyzeHeard,
  applyRank,
  buildListenIndex,
  rankCandidates,
  type Heard,
  type HeardSuggestion,
} from "../../shared/listen";
import {
  appendItem,
  appendSpace,
  backspace,
  boardItem,
  messageText,
} from "../../shared/message";
import { MY_BOARD_ID, toBoard } from "../../shared/my-board";
import { suggestNext } from "../../shared/next-words";
import { QUICK_SLOTS } from "../../shared/quick-replies";
import type { Phrase } from "../../shared/types";
import {
  applyEnding,
  canInflect,
  ENDINGS,
  type Ending,
} from "../../shared/word-forms";
import { callServer } from "./api";
import { ClueBuilder } from "./components/clue-builder";
import { DraftEditor } from "./components/draft-editor";
import { MyBoardEditor } from "./components/my-board-editor";
import { MyWords } from "./components/my-words";
import { Settings } from "./components/settings";
import { WordFinder } from "./components/word-finder";
import type { Item } from "./draft";
import { pickFile, shrinkPicture, toBase64 } from "./files";
import { useListen } from "./listen";
import { photoUrl, pictureFromBase64 } from "./photos";
import { loadSession, saveSession } from "./session";
import {
  Button,
  Card,
  Chip,
  Modal,
  Press,
  TextArea,
  TouchContext,
  cn,
  fitStyle,
  green,
  symbolUrl,
} from "./ui";
import { useAAC } from "./use-aac";
import { useNextWords } from "./use-next-words";

type View = "board" | "phrases" | "mine" | "type";
type Editor = { text: string; id?: string };
type Source = "heard" | "seen";

/** Black or white label, whichever contrasts more with the tile colour (WCAG). */
function ink(color = "") {
  const [r = 1, g = 1, b = 1] = (color.match(/\d+/g) ?? []).map((value) => {
    const c = Number(value) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
}

/** The picture of a suggestion: a board symbol, or one of the person's own photos. */
const suggestionImage = (suggestion: HeardSuggestion) =>
  suggestion.imageId
    ? symbolUrl(suggestion.imageId)
    : suggestion.photo
      ? photoUrl(suggestion.photo)
      : undefined;
const suggestionItem = (suggestion: HeardSuggestion): Item => {
  const image = suggestionImage(suggestion);
  return {
    label: suggestion.label,
    say: suggestion.say || suggestion.label,
    ...(image ? { image } : {}),
  };
};

/**
 * For the listener: the message in letters as big as fit. Tap to close.
 * It can be turned round for someone sitting opposite, without handing the phone over.
 */
function BigText({ text, onClose }: { text: string; onClose(): void }) {
  const box = useRef<HTMLButtonElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const [turned, setTurned] = useState(false);
  useLayoutEffect(() => {
    const fit = () => {
      const outer = box.current;
      const inner = words.current;
      if (!outer || !inner) return;
      // The largest size at which every word still fits on the screen.
      let low = 14;
      let high = 260;
      while (high - low > 1) {
        const size = (low + high) / 2;
        inner.style.overflowWrap = "normal";
        inner.style.fontSize = `${size}px`;
        if (
          inner.scrollWidth <= outer.clientWidth - 48 &&
          inner.scrollHeight <= outer.clientHeight - 48
        )
          low = size;
        else high = size;
      }
      inner.style.fontSize = `${low}px`;
      // Words stay whole while shrinking; only one too long for the screen at the smallest size is broken.
      inner.style.overflowWrap = low <= 15 ? "anywhere" : "normal";
    };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [text]);
  return (
    <Modal
      label="Message in big letters"
      onClose={onClose}
      className="!bg-white"
    >
      <div className="flex h-full flex-col">
        <button
          ref={box}
          type="button"
          aria-label={`${text}. Tap to close`}
          onClick={onClose}
          className="flex min-h-0 w-full flex-1 items-center justify-center bg-white p-6"
        >
          <span
            ref={words}
            className={cn(
              "block max-w-full text-center font-bold leading-tight text-black",
              turned && "rotate-180",
            )}
          >
            {text}
          </span>
        </button>
        <div className="flex flex-none justify-end p-3">
          <Button
            variant="outline"
            aria-pressed={turned}
            onPress={() => setTurned(!turned)}
          >
            <RotateCw size={18} />
            Turn it round
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function App() {
  const [draft, setDraft] = useState<Item[]>([]);
  const [cleared, setCleared] = useState<Item[] | null>(null);
  // Photos still shown in the message must not be deleted under it.
  const heldPhotoUrls = useMemo(
    () =>
      new Set(
        [...draft, ...(cleared ?? [])].flatMap((item) =>
          item.image ? [item.image] : [],
        ),
      ),
    [draft, cleared],
  );
  const aac = useAAC(heldPhotoUrls);
  const { settings } = aac;
  const set = vocabularyFor(settings.vocabulary);
  // "My board" is an extra first page in front of the vocabulary's own home.
  const mine = useMemo(
    () => (aac.myBoard ? toBoard(aac.myBoard, set, aac.myWords) : null),
    [aac.myBoard, set, aac.myWords],
  );
  const rootBoard = mine ? MY_BOARD_ID : set.rootBoard;
  const [path, setPath] = useState([rootBoard]);
  const [view, setView] = useState<View>("board");
  const [shifted, setShifted] = useState(false);
  const [editingDraft, setEditingDraft] = useState(false);
  const [editingMine, setEditingMine] = useState(false);
  const [typed, setTyped] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  // ponytail: this visit only; persist if they want yesterday's messages.
  const [recent, setRecent] = useState<string[]>([]);
  const [cluesOpen, setCluesOpen] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const [foundId, setFoundId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [boardEditorOpen, setBoardEditorOpen] = useState(false);
  const [gearHint, setGearHint] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);
  const [heardFrom, setHeardFrom] = useState<Source>("heard");
  const [seeing, setSeeing] = useState(false);
  const [seeError, setSeeError] = useState("");
  const [sendNote, setSendNote] = useState("");
  const pickedUp = useRef(false);
  const [pendingLink, setPendingLink] = useState<string | null>(() =>
    parseLink(location.href),
  );
  const canSee = settings.seeEnabled && aac.cloudReady;
  const listenIndex = useMemo(
    () => buildListenIndex(set, aac.myWords, aac.phrases),
    [set, aac.myWords, aac.phrases],
  );
  const phraseGroups = useMemo(() => {
    const groups = new Map<string, Phrase[]>();
    for (const phrase of aac.phrases) {
      const category = phrase.category || "My phrases";
      groups.set(category, [...(groups.get(category) ?? []), phrase]);
    }
    return [...groups.entries()];
  }, [aac.phrases]);
  const heardSeq = useRef(0);
  const listen = useListen(settings.listenEnabled, onHeardText);
  const nextWords = useNextWords(settings.suggestNextWords);
  const strip = useRef<HTMLDivElement>(null);

  /** Local suggestions appear at once; the server's decider may re-rank the
      same candidates afterwards. It only ever picks existing tile ids. */
  function onHeardText(text: string, from: Source = "heard") {
    const local = analyzeHeard(listenIndex, text);
    setHeard(local);
    setHeardFrom(from);
    const seq = ++heardSeq.current;
    if (!local.text || !settings.listenSmart || !aac.cloudReady) return;
    callServer(
      settings,
      "rank",
      { heard: local.text, candidates: rankCandidates(listenIndex) },
      new AbortController().signal,
    )
      .then((ranked) => {
        if (heardSeq.current !== seq) return;
        setHeard((old) =>
          old && old.text === local.text
            ? applyRank(listenIndex, old, ranked.ids)
            : old,
        );
      })
      .catch(() => {
        // Best effort: the suggestions worked out in the browser are already on screen.
      });
  }

  // A new vocabulary starts at its home board.
  useEffect(() => goTo([rootBoard]), [rootBoard]);
  const boardId = path.at(-1);
  const board =
    (boardId === MY_BOARD_ID ? mine?.board : set.boards[boardId ?? ""]) ??
    mine?.board ??
    set.boards[set.rootBoard];
  const atMyBoard = !!mine && board?.id === MY_BOARD_ID;
  // The page a sticker made now would open.
  const here = ((): { label: string; slug: string | null } => {
    if (view === "mine") return { label: "My words", slug: "my-words" };
    if (view === "phrases") return { label: "Phrases", slug: "phrases" };
    if (view === "type") return { label: "", slug: null };
    if (path.length < 2) return { label: "Home", slug: "home" };
    const folder = listenIndex.folders.find(
      (item) => item.path.at(-1) === board?.id,
    );
    return folder
      ? { label: folder.label, slug: pageSlug(folder.label) }
      : { label: "", slug: null };
  })();
  const hasLetters = !!board?.buttons.some((button) => button.character);
  useEffect(() => {
    if (!hasLetters) setShifted(false);
  }, [hasLetters]);
  const buttons = useMemo(
    () => new Map(board?.buttons.map((button) => [button.id, button])),
    [board],
  );
  const message = messageText(draft);
  const lastItem = draft.at(-1);
  const nextUp = useMemo(
    () =>
      settings.suggestNextWords && lastItem && !lastItem.spelled
        ? suggestNext(nextWords.bigrams, lastItem.label, listenIndex)
        : [],
    [settings.suggestNextWords, lastItem, nextWords.bigrams, listenIndex],
  );
  // The newest word is always in view.
  useEffect(() => {
    strip.current?.scrollTo({ left: strip.current.scrollWidth });
  }, [draft]);

  function appendToDraft(item: Item) {
    setDraft((old) => appendItem(old, item));
    setShifted(false);
    setCleared(null);
  }
  function add(item: Item) {
    appendToDraft(item);
    if (settings.speakOnTap) void aac.speak(item.say);
  }
  function clearMessage() {
    setCleared(draft);
    setDraft([]);
    setShifted(false);
  }
  /** Speak a whole message and keep it in "Said recently". */
  function sayAll(value: string) {
    const text = value.trim();
    if (!text) return;
    setRecent((old) =>
      [text, ...old.filter((item) => item !== text)].slice(0, 20),
    );
    // Speaking a composed sentence is the only thing suggestions learn from.
    if (value === message && draft.length > 1)
      nextWords.learn(
        draft.filter((item) => !item.spelled).map((item) => item.label),
      );
    void aac.speak(text);
  }
  /** The person chose an ending for their last word (never applied for them). */
  function inflectLast(ending: Ending) {
    const last = draft.at(-1);
    if (!last) return;
    const word = applyEnding(last.label.toLowerCase(), ending);
    setDraft([...draft.slice(0, -1), { ...last, label: word, say: word }]);
    if (settings.speakOnTap) void aac.speak(word);
  }
  function tileImage(button: BoardButton) {
    const photo = atMyBoard ? mine.photos[button.id] : undefined;
    return {
      photo: !!photo,
      image: button.image_id
        ? symbolUrl(button.image_id)
        : photo
          ? photoUrl(photo)
          : undefined,
    };
  }
  function press(button: BoardButton) {
    setFoundId(null);
    setGearHint(false);
    if (button.action === "backspace") return setDraft(backspace);
    if (button.action === "clear") return clearMessage();
    if (button.action === "shift") return setShifted((old) => !old);
    if (button.action === "space") {
      setShifted(false);
      return setDraft(appendSpace);
    }
    const link = button.load_board?.id;
    if (link)
      return setPath((old) =>
        link === rootBoard
          ? [link]
          : old.includes(link)
            ? old.slice(0, old.indexOf(link) + 1)
            : [...old, link],
      );
    add(boardItem(button, shifted, tileImage(button).image));
  }
  function goTo(next: string[]) {
    setFoundId(null);
    setGearHint(false);
    setView("board");
    setEditingMine(false);
    // Paths from search, Listening and stickers start at the vocabulary's home.
    setPath(mine && next[0] !== MY_BOARD_ID ? [MY_BOARD_ID, ...next] : next);
  }
  function toggle(next: View) {
    setShifted(false);
    setFoundId(null);
    setGearHint(false);
    setEditingMine(false);
    setView(view === next ? "board" : next);
  }
  function openSettings() {
    setGearHint(false);
    aac.stop();
    setSettingsOpen(true);
  }

  /** Take or choose a photo and point to tiles for what it shows. */
  async function see(fromLibrary: boolean) {
    if (seeing) return;
    setSeeError("");
    setGearHint(false);
    try {
      const file = await pickFile(
        "image/*",
        fromLibrary ? undefined : "environment",
      );
      if (!file) return;
      setSeeing(true);
      const photo = await shrinkPicture(file, 768, { quality: 0.8 });
      const { labels } = await callServer(
        settings,
        "see",
        { imageBase64: await toBase64(photo), mimeType: "image/jpeg" },
        new AbortController().signal,
      );
      onHeardText(labels.join(", ") || "nothing I know", "seen");
    } catch (error) {
      setSeeError(
        error instanceof Error ? error.message : "The photo could not be read.",
      );
    } finally {
      setSeeing(false);
    }
  }

  // Pick up where they were if Safari reloaded the page behind their back.
  useEffect(() => {
    if (!aac.hydrated || pickedUp.current) return;
    pickedUp.current = true;
    const session = loadSession();
    if (!session) return;
    setDraft(session.draft);
    setTyped(session.typed);
    setRecent(session.recent);
    const known = (id: string) => id === MY_BOARD_ID || !!set.boards[id];
    if (session.path[0] === rootBoard && session.path.every(known))
      setPath(session.path);
  }, [aac.hydrated]);
  useEffect(() => {
    if (pickedUp.current) saveSession({ draft, path, typed, recent });
  }, [draft, path, typed, recent]);

  /** A sticker or link asked for a page. It only opens it; nothing is said. */
  useEffect(() => {
    if (!pendingLink || !aac.hydrated) return;
    setPendingLink(null);
    history.replaceState(null, "", location.pathname);
    setSettingsOpen(false);
    if (pendingLink === "my-words") return setView("mine");
    if (pendingLink === "phrases") return setView("phrases");
    const folder = listenIndex.folders.find(
      (item) => pageSlug(item.label) === pendingLink,
    );
    goTo(folder ? folder.path : [rootBoard]);
  }, [pendingLink, aac.hydrated]);

  const makePicture = aac.cloudReady
    ? async (label: string) => {
        const result = await callServer(
          settings,
          "picture",
          { label },
          new AbortController().signal,
        );
        return pictureFromBase64(result.imageBase64, result.mimeType);
      }
    : undefined;

  /** Their message as text, through the phone's own share sheet: Messages, mail, anything. */
  async function sendAsText() {
    const text = message.trim();
    if (!text) return;
    setSendNote("");
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setSendNote("Copied. Paste it into a message.");
      }
    } catch (error) {
      // Closing the share sheet is a choice, not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setSendNote("The message could not be shared from this browser.");
    }
  }

  function saveEditor() {
    const text = editor?.text.trim();
    if (!editor || !text) return;
    if (editor.id) aac.updatePhrase(editor.id, text);
    else aac.savePhrase(text);
    setEditor(null);
  }

  const title = {
    phrases: "Phrases",
    mine: "My words",
    type: "Type",
    board:
      path.length < 2
        ? mine
          ? "My board"
          : "Home"
        : board?.id === set.rootBoard
          ? "All words"
          : (board?.name ?? "")
              .replace(set.name, "")
              .replace(/^CommuniKate /, "")
              .replace(/^[\s-]+/, ""),
  }[view];
  const notice = listen.error || seeError || sendNote;

  return (
    <TouchContext.Provider
      value={{ holdMs: settings.holdMs, repeatGapMs: settings.repeatGapMs }}
    >
      <div className="app flex flex-col bg-[#f7f8f2]">
        {/* Message strip: the chosen symbols, in order. Tap it to speak. */}
        <div className="flex h-24 flex-none gap-1 border-b border-[#d8dfd7] bg-white p-1 short:h-16">
          <div
            ref={strip}
            className="scroll-x flex min-w-0 flex-1 rounded-xl border border-[#d8dfd7] bg-[#fcfdf8]"
          >
            <Press
              aria-label={
                message ? `Speak message: ${message}` : "Message is empty"
              }
              onPress={() => sayAll(message)}
              className="flex flex-grow shrink-0 items-center gap-2 px-2"
            >
              {draft.map((item, index) => (
                <span
                  key={index}
                  className="flex max-w-48 flex-none flex-col items-center"
                >
                  {item.image !== undefined && (
                    <img
                      alt=""
                      src={item.image}
                      className="h-12 w-12 object-contain"
                    />
                  )}
                  <span
                    className={cn(
                      "text-center font-semibold text-black",
                      item.image === undefined
                        ? "line-clamp-3 text-lg leading-6"
                        : "truncate text-xs",
                    )}
                  >
                    {item.label}
                  </span>
                </span>
              ))}
              {lastItem?.spaceAfter && (
                <span className="text-lg text-black">␣</span>
              )}
            </Press>
            {/* Word endings for the last word, always one tap. Chosen by the
              person, never applied for them. */}
            {lastItem &&
              !lastItem.spelled &&
              lastItem.label === lastItem.say &&
              canInflect(lastItem.label.toLowerCase()) && (
                <div className="flex w-28 flex-none flex-wrap content-center justify-center gap-1 px-1">
                  {ENDINGS.map((ending) => (
                    <Press
                      tile
                      key={ending}
                      aria-label={`Change ${lastItem.label} with ending ${ending}`}
                      onPress={() => inflectLast(ending)}
                      className="flex h-7 min-w-11 items-center justify-center rounded-md border border-[#b9c4b6] bg-[#eef3ea] px-1.5 text-xs font-bold text-[#31513d] active:opacity-50"
                    >
                      {ending}
                    </Press>
                  ))}
                </div>
              )}
          </div>
          {draft.length > 0 && (
            <div className="flex flex-none flex-col">
              <Button
                variant="ghost"
                className="min-h-0 w-12 flex-1 px-0 py-0"
                aria-label="Edit message"
                onPress={() => setEditingDraft(true)}
              >
                <Pencil size={22} />
              </Button>
              <Button
                variant="ghost"
                className="min-h-0 w-12 flex-1 px-0 py-0"
                aria-label="Send the message as text"
                onPress={() => void sendAsText()}
              >
                <Share size={22} />
              </Button>
            </div>
          )}
          <div className="flex flex-none flex-col">
            <Button
              variant="ghost"
              className="min-h-0 w-12 flex-1 px-0 py-0"
              disabled={!draft.length}
              aria-label={
                lastItem?.spaceAfter
                  ? "Remove space"
                  : lastItem?.spelled
                    ? "Remove last character"
                    : "Remove last word"
              }
              onPress={() => setDraft(backspace)}
            >
              <Delete size={24} />
            </Button>
            {cleared && !draft.length ? (
              <Button
                variant="ghost"
                className="min-h-0 w-12 flex-1 px-0 py-0"
                aria-label="Bring back cleared message"
                onPress={() => {
                  setDraft(cleared);
                  setCleared(null);
                }}
              >
                <Undo2 size={22} />
              </Button>
            ) : (
              <Button
                variant="ghost"
                className="min-h-0 w-12 flex-1 px-0 py-0"
                disabled={!draft.length}
                aria-label="Clear message"
                onPress={clearMessage}
              >
                <Trash2 size={22} />
              </Button>
            )}
          </div>
          {/* One big button: Speak, or Stop while the voice is talking. */}
          {aac.speaking ? (
            <Button
              variant="destructive"
              className="h-full w-20 flex-none flex-col gap-1 px-0 text-sm"
              aria-label="Stop the voice"
              onPress={aac.stop}
            >
              <Square size={26} />
              Stop
            </Button>
          ) : (
            <Button
              className="h-full w-20 flex-none flex-col gap-1 px-0 text-sm"
              disabled={!message}
              aria-label="Speak message"
              onPress={() => sayAll(message)}
            >
              <Volume2 size={28} />
              Speak
            </Button>
          )}
        </div>

        {/* Fixed controls: same place on every board. */}
        <div className="bar flex flex-none items-center border-b border-[#d8dfd7] bg-[#f0f3eb] px-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={
              atMyBoard && view === "board" ? "All words" : "Home board"
            }
            onPress={() =>
              goTo(
                atMyBoard && view === "board"
                  ? [MY_BOARD_ID, set.rootBoard]
                  : [rootBoard],
              )
            }
          >
            {atMyBoard && view === "board" ? (
              <Grid3x3 size={24} />
            ) : (
              <Home size={24} />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={path.length < 2 && view === "board"}
            aria-label="Back"
            onPress={() => goTo(view !== "board" ? path : path.slice(0, -1))}
          >
            <ArrowLeft size={24} />
          </Button>
          <span className="bar-title">
            <span className="line-clamp-2 px-1 text-xs font-semibold text-[#31513d]">
              {title}
            </span>
          </span>
          <Button
            variant={view === "phrases" ? "secondary" : "ghost"}
            size="icon"
            aria-label="My phrases"
            aria-pressed={view === "phrases"}
            onPress={() => toggle("phrases")}
          >
            <Bookmark size={24} />
          </Button>
          <Button
            variant={view === "mine" ? "secondary" : "ghost"}
            size="icon"
            aria-label="My words"
            title="Hold to add or change your words"
            aria-pressed={view === "mine"}
            onPress={() => toggle("mine")}
            onLongPress={() => {
              setGearHint(false);
              setView("mine");
              setEditingMine(true);
            }}
          >
            <Star size={24} />
          </Button>
          <Button
            variant={view === "type" ? "secondary" : "ghost"}
            size="icon"
            aria-label="Keyboard and word finder"
            title="Tap to type or find a word. Hold to go straight to word search."
            aria-pressed={view === "type"}
            onPress={() => toggle("type")}
            onLongPress={() => setFinderOpen(true)}
          >
            <Keyboard size={24} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={!(view === "type" ? typed : message).trim()}
            aria-label="Show the message in big letters"
            onPress={() => setShown(view === "type" ? typed : message)}
          >
            <Maximize2 size={22} />
          </Button>
          {settings.listenEnabled && (
            <Button
              variant={listen.active ? "secondary" : "ghost"}
              size="icon"
              aria-label={
                listen.active ? "Stop listening" : "Listen for questions"
              }
              aria-pressed={listen.active}
              onPress={() => {
                setGearHint(false);
                if (listen.active) listen.stop();
                else listen.start();
              }}
            >
              <Ear size={24} color={listen.active ? "#9f342c" : green} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Settings"
            title="Tap for settings controls or hold to open directly"
            onPress={() => setGearHint(true)}
            onLongPress={openSettings}
          >
            <Settings2 size={22} color="#7d877a" />
          </Button>
        </div>

        {/* Quick answers: same place on every screen, spoken at once, message untouched. */}
        <div className="flex h-12 flex-none gap-1 border-b border-[#d8dfd7] bg-white p-1 short:h-10">
          {QUICK_SLOTS.map((slot) => {
            const override = settings.quickReplies[slot.id];
            const item = override ?? slot;
            const showCard = () => {
              aac.stop();
              setShown(item.say);
            };
            return (
              <Press
                tile
                key={slot.id}
                aria-label={`${override?.showOnTap ? "Show" : "Say"}: ${item.say}`}
                title={
                  override?.showOnTap
                    ? "Show this card in large type"
                    : "Hold to show these words in large type"
                }
                holdMs={650}
                onLongPress={showCard}
                onPress={() => {
                  setGearHint(false);
                  if (override?.showOnTap) showCard();
                  else void aac.speak(item.say);
                }}
                className="fit-row flex min-w-0 flex-1 items-center justify-center rounded-lg border-2 border-[#444] px-1 active:opacity-50"
                style={{ backgroundColor: slot.bg }}
              >
                <span
                  className="fit whitespace-nowrap text-center font-bold text-black"
                  style={{
                    "--fit-chars": item.label.length,
                    "--fit-max": "1rem",
                  }}
                >
                  {item.label}
                </span>
              </Press>
            );
          })}
        </div>

        {/* On a phone held sideways the two suggestion rows share one line, to leave the tiles room. */}
        <div className="flex flex-none flex-col short:flex-row">
          {/* What was just heard or seen, answered with what already exists.
          Always present while the feature is on, so the tiles below never shift. */}
          {(settings.listenEnabled || canSee) && (
            <div className="flex h-14 flex-none items-center gap-1 border-b border-[#d8dfd7] bg-[#fbfdf7] px-1 short:h-12 short:min-w-0 short:flex-1">
              {settings.listenEnabled && (
                <Ear
                  size={16}
                  className="flex-none"
                  color={listen.active ? "#9f342c" : "#7d877a"}
                />
              )}
              {canSee && (
                <Button
                  variant="outline"
                  size="icon"
                  disabled={seeing}
                  aria-label="Take a photo to find tiles"
                  title="Hold to choose a photo instead"
                  holdMs={650}
                  onPress={() => void see(false)}
                  onLongPress={() => void see(true)}
                >
                  <Camera size={22} />
                </Button>
              )}
              {heard && heard.suggestions.length > 0 ? (
                <div className="scroll-x flex min-w-0 flex-1 items-center gap-1">
                  {heard.suggestions.map((suggestion) => (
                    <Chip
                      key={suggestion.id}
                      label={suggestion.label}
                      image={suggestionImage(suggestion)}
                      cover={!!suggestion.photo}
                      aria-label={
                        suggestion.source === "folder"
                          ? `Open ${suggestion.label}`
                          : `${heardFrom === "seen" ? "Seen" : "Heard answer"}: ${suggestion.label}`
                      }
                      onPress={() =>
                        suggestion.source === "folder" && suggestion.path
                          ? goTo(suggestion.path)
                          : add(suggestionItem(suggestion))
                      }
                      className={cn(
                        suggestion.source === "their-words" && "bg-[#fff2c4]",
                      )}
                    >
                      {suggestion.source === "folder" && (
                        <Folder size={16} color="#111" fill="white" />
                      )}
                    </Chip>
                  ))}
                </div>
              ) : (
                <span className="min-w-0 flex-1 truncate px-1 text-sm italic text-[#65705f]">
                  {seeing
                    ? "Looking at the photo…"
                    : heard
                      ? `${heardFrom === "seen" ? "Saw" : "Heard"}: “${heard.text}” — no matching tiles`
                      : listen.active
                        ? "Listening. Tiles will appear when a question is heard."
                        : settings.listenEnabled
                          ? "Tap the ear when someone asks you something."
                          : "Tap the camera to find tiles for what you see."}
                </span>
              )}
              {!!heard && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Clear heard suggestions"
                  onPress={() => setHeard(null)}
                >
                  <X size={18} />
                </Button>
              )}
            </div>
          )}

          {/* The person's own likely next words. The slot is always present while
          the feature is on; a tap is the only way a suggestion is used. */}
          {settings.suggestNextWords && (
            <div className="scroll-x flex h-14 flex-none items-center gap-1 border-b border-[#d8dfd7] bg-[#fbfdf7] px-2 short:h-12 short:min-w-0 short:flex-1">
              <span className="text-xs font-semibold text-[#65705f]">
                Next:
              </span>
              {nextUp.length ? (
                nextUp.map((suggestion) => (
                  <Chip
                    key={suggestion.id}
                    label={suggestion.label}
                    image={suggestionImage(suggestion)}
                    cover={!!suggestion.photo}
                    aria-label={`Next word: ${suggestion.label}`}
                    onPress={() => add(suggestionItem(suggestion))}
                  />
                ))
              ) : (
                <span className="truncate text-sm italic text-[#8a948a]">
                  Your usual next words will appear here.
                </span>
              )}
            </div>
          )}
        </div>

        {!!notice && (
          <p className="flex-none border-b border-amber-200 bg-amber-50 px-3 py-1 text-sm text-amber-950">
            {notice}
          </p>
        )}
        {gearHint ? (
          <div className="flex flex-none items-center gap-2 border-b border-[#d8dfd7] bg-white px-2 py-1">
            <Button variant="outline" className="flex-1" onPress={openSettings}>
              <Settings2 size={18} />
              Open settings
            </Button>
            <Button
              variant="ghost"
              aria-label="Close settings controls"
              onPress={() => setGearHint(false)}
            >
              <X size={18} />
            </Button>
          </div>
        ) : (
          view === "mine" &&
          editingMine && (
            <p className="flex-none border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-sm text-amber-950">
              Editing your words. Tap the star when done.
            </p>
          )
        )}
        {/* In the flow, not floating: a notice must never cover a tile. */}
        {!!aac.error && (
          <div
            role="alert"
            className="flex flex-none items-center gap-2 border-b border-red-200 bg-red-50 py-1 pl-3"
          >
            <span className="line-clamp-2 flex-1 text-sm leading-5 text-red-900">
              {aac.error}
            </span>
            <Button
              size="icon"
              variant="ghost"
              onPress={aac.dismissError}
              aria-label="Dismiss message"
            >
              <X size={18} color="#9f342c" />
            </Button>
          </div>
        )}

        <main className="min-h-0 flex-1">
          {view === "mine" ? (
            <MyWords
              aac={aac}
              editing={editingMine}
              onSay={add}
              makePicture={makePicture}
            />
          ) : view === "type" ? (
            // Buttons sit right under the text, so the keyboard can't cover them.
            <div className="scroll-y flex h-full flex-col gap-2 p-2">
              <Button variant="outline" onPress={() => setFinderOpen(true)}>
                <Search size={18} />
                Find a board word
              </Button>
              <TextArea
                autoFocus
                label="Type what you want to say"
                placeholder="Type here. The keyboard suggests words."
                autoCapitalize="sentences"
                maxLength={2000}
                value={typed}
                onText={setTyped}
                className="h-36 flex-none text-2xl leading-8"
              />
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  disabled={!typed.trim()}
                  onPress={() => sayAll(typed)}
                >
                  <Volume2 size={20} />
                  Speak
                </Button>
                <Button
                  variant="outline"
                  disabled={!typed.trim()}
                  aria-label="Add typed words to the message"
                  onPress={() => {
                    appendToDraft({ label: typed.trim(), say: typed.trim() });
                    setTyped("");
                    setView("board");
                  }}
                >
                  <Plus size={18} />
                  Add
                </Button>
                <Button
                  variant="ghost"
                  disabled={!typed}
                  aria-label="Clear typed text"
                  onPress={() => setTyped("")}
                >
                  <Trash2 size={20} />
                </Button>
              </div>
            </div>
          ) : view === "phrases" ? (
            <div className="scroll-y flex h-full flex-col gap-2.5 p-2.5">
              <Button variant="outline" onPress={() => setCluesOpen(true)}>
                <Search size={20} />
                Give a clue
              </Button>
              {phraseGroups.map(([category, phrases]) => (
                <section key={category} className="flex flex-col gap-2">
                  {phraseGroups.length > 1 && (
                    <h2 className="mt-1 text-sm font-bold uppercase tracking-wide text-[#65705f]">
                      {category}
                    </h2>
                  )}
                  {phrases.map((phrase) => (
                    <div key={phrase.id} className="flex items-stretch gap-1">
                      <Press
                        tile
                        aria-label={`Say: ${phrase.text}`}
                        title="Hold to edit"
                        onPress={() => void aac.speak(phrase.text)}
                        onLongPress={() =>
                          setEditor({ id: phrase.id, text: phrase.text })
                        }
                        className="min-h-16 flex-1 rounded-xl border-2 border-[#444] bg-white px-4 py-3 text-left text-xl font-semibold text-black active:opacity-60"
                      >
                        {phrase.text}
                      </Press>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-auto"
                        aria-label={`Add phrase to message: ${phrase.text}`}
                        onPress={() => {
                          appendToDraft({
                            label: phrase.text,
                            say: phrase.text,
                          });
                          goTo(path);
                        }}
                      >
                        <Plus size={20} />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-auto"
                        aria-label={`Show phrase in big letters: ${phrase.text}`}
                        onPress={() => setShown(phrase.text)}
                      >
                        <Maximize2 size={20} />
                      </Button>
                    </div>
                  ))}
                </section>
              ))}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={!message}
                  onPress={() => aac.savePhrase(message)}
                >
                  <Bookmark size={18} />
                  Save my message
                </Button>
                <Button
                  variant="outline"
                  aria-label="Add a new phrase"
                  onPress={() => setEditor({ text: "" })}
                >
                  <Plus size={18} />
                  New
                </Button>
              </div>
              <p className="text-center text-xs text-[#65705f]">
                Tap a phrase to speak, + to add it to your message, or expand to
                show it. Hold the phrase to edit.
              </p>
              {recent.length > 0 && (
                <>
                  <h2 className="mt-2 font-semibold text-[#31513d]">
                    Said recently. Tap to say again, hold to save.
                  </h2>
                  {recent.map((text) => (
                    <Press
                      tile
                      key={text}
                      aria-label={`Say again: ${text}`}
                      title="Hold to save as a phrase"
                      onPress={() => void aac.speak(text)}
                      onLongPress={() => aac.savePhrase(text)}
                      className="min-h-12 flex-none rounded-xl border border-[#999] bg-[#fcfdf8] px-4 py-2 text-left text-lg text-black active:opacity-60"
                    >
                      {text}
                    </Press>
                  ))}
                </>
              )}
            </div>
          ) : (
            // The grid fills the screen and never scrolls; empty places stay
            // empty, so every tile keeps its row and column.
            board && (
              <div
                className="grid h-full gap-1 p-1"
                style={{
                  gridTemplateColumns: `repeat(${board.grid.columns}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${board.grid.rows}, minmax(0, 1fr))`,
                }}
              >
                {board.grid.order.flatMap((row, rowIndex) =>
                  row.map((id, column) => {
                    const key = `${rowIndex}-${column}`;
                    const button = id === null ? undefined : buttons.get(id);
                    if (!button) return <div key={key} />;
                    const color = ink(button.background_color);
                    const { image, photo } = tileImage(button);
                    const label =
                      shifted && button.character
                        ? button.character.toUpperCase()
                        : button.label;
                    const activeShift = button.action === "shift" && shifted;
                    return (
                      <Press
                        tile
                        key={key}
                        aria-label={
                          button.load_board ? `Open ${button.label}` : label
                        }
                        {...(button.action === "shift"
                          ? { "aria-pressed": shifted }
                          : {})}
                        {...(foundId === button.id
                          ? {
                              title:
                                "Found word. Tap to add it to your message.",
                            }
                          : {})}
                        onPress={() => press(button)}
                        className={cn(
                          "fit-box relative flex min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl border-2 p-1 active:opacity-50 short:flex-row short:gap-1",
                          button.load_board && "rounded-tr-none",
                        )}
                        style={{
                          backgroundColor: button.background_color ?? "#fff",
                          borderColor: activeShift
                            ? green
                            : (button.border_color ?? "#444"),
                          borderWidth: activeShift ? 4 : 2,
                        }}
                      >
                        {!!image && (
                          <img
                            alt=""
                            src={image}
                            decoding="async"
                            className={cn(
                              "min-h-0 w-full flex-1 short:h-full short:w-[30%] short:flex-none",
                              photo
                                ? "rounded-lg object-cover"
                                : "object-contain",
                            )}
                          />
                        )}
                        <span
                          className="fit max-w-full text-center font-semibold short:flex-1"
                          style={{
                            color,
                            ...fitStyle(
                              label,
                              "clamp(0.875rem, 2.4vmin, 1.25rem)",
                              image ? "40cqb" : "88cqb",
                            ),
                          }}
                        >
                          {label}
                        </span>
                        {foundId === button.id && (
                          <span className="pointer-events-none absolute inset-0 rounded-lg border-4 border-[#1649a5]">
                            <span className="absolute left-0 top-0 rounded-br bg-[#1649a5] p-0.5">
                              <Search size={14} color="white" />
                            </span>
                          </span>
                        )}
                        {!!button.load_board && (
                          <Folder
                            size={14}
                            color={color}
                            className="absolute right-0.5 top-0.5"
                          />
                        )}
                      </Press>
                    );
                  }),
                )}
              </div>
            )
          )}
        </main>

        {editingDraft && (
          <DraftEditor
            draft={draft}
            set={set}
            initialPath={path.filter((id) => id !== MY_BOARD_ID)}
            personalWords={aac}
            onCancel={() => setEditingDraft(false)}
            onSave={(items) => {
              setDraft(items);
              setCleared(null);
              setShifted(false);
              setEditingDraft(false);
            }}
          />
        )}
        {cluesOpen && (
          <ClueBuilder
            set={set}
            personalWords={aac}
            speaking={aac.speaking}
            onSpeak={(text) => void aac.speak(text)}
            onStop={aac.stop}
            onClose={() => setCluesOpen(false)}
            onAdd={(items) => {
              setDraft((current) => items.reduce(appendItem, current));
              setCleared(null);
              setShifted(false);
              setCluesOpen(false);
              setView("board");
            }}
          />
        )}
        {boardEditorOpen && (
          <MyBoardEditor
            aac={aac}
            set={set}
            onClose={() => setBoardEditorOpen(false)}
          />
        )}
        {finderOpen && (
          <WordFinder
            set={set}
            onClose={() => setFinderOpen(false)}
            onClue={() => {
              setFinderOpen(false);
              setCluesOpen(true);
            }}
            onNavigate={(nextPath, buttonId) => {
              goTo(nextPath);
              setFoundId(buttonId);
              setFinderOpen(false);
            }}
          />
        )}
        {settingsOpen && (
          <Settings
            aac={aac}
            set={set}
            here={here}
            onClose={() => setSettingsOpen(false)}
            onEditBoard={() => {
              setSettingsOpen(false);
              setBoardEditorOpen(true);
            }}
            onTryHeard={(text) => {
              onHeardText(text);
              setSettingsOpen(false);
            }}
            onListeningOff={() => setHeard(null)}
            onSeeingOff={() => {
              if (heardFrom === "seen") setHeard(null);
            }}
          />
        )}
        {editor && (
          <Modal
            kind="center"
            label={editor.id ? "Change this phrase" : "New phrase"}
            onClose={() => setEditor(null)}
          >
            <Card className="flex w-full max-w-lg flex-col gap-5 p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex-1 pr-2 text-xl font-bold text-[#214f40]">
                  {editor.id ? "Change this phrase" : "New phrase"}
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close"
                  onPress={() => setEditor(null)}
                >
                  <X size={20} />
                </Button>
              </div>
              <TextArea
                autoFocus
                label="Phrase"
                maxLength={2000}
                value={editor.text}
                onText={(text) => setEditor({ ...editor, text })}
              />
              <Button disabled={!editor.text.trim()} onPress={saveEditor}>
                <Check size={18} />
                Save
              </Button>
              {!!editor.id && (
                <Button
                  variant="destructive"
                  onPress={() => {
                    if (editor.id) aac.deletePhrase(editor.id);
                    setEditor(null);
                  }}
                >
                  <Trash2 size={18} />
                  Delete phrase
                </Button>
              )}
            </Card>
          </Modal>
        )}
        {shown !== null && (
          <BigText text={shown} onClose={() => setShown(null)} />
        )}
      </div>
    </TouchContext.Provider>
  );
}
