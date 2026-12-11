import "./global.css";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import {
  ArrowLeft,
  AudioLines,
  Bookmark,
  Camera,
  Check,
  Delete,
  Ear,
  Folder,
  Grid3x3,
  Home,
  Keyboard,
  LayoutGrid,
  Maximize2,
  Pencil,
  Plus,
  Search,
  Settings2,
  Square,
  Star,
  Trash2,
  Undo2,
  Volume2,
  X,
} from "lucide-react-native";
import { Button, Card, Input, Text, cn } from "./src/components/ui";
import { defaultSet, sets, type BoardButton } from "./src/data";
import { symbols } from "./src/data/symbols";
import {
  appendItem,
  appendSpace,
  backspace,
  boardItem,
  messageText,
  type DraftItem,
} from "./src/lib/message";
import { useAAC, myWordImage } from "./src/lib/use-aac";
import { useListen } from "./src/lib/use-listen";
import {
  analyzeHeard,
  applyRank,
  buildListenIndex,
  rankCandidates,
  type Heard,
  type HeardSuggestion,
} from "./src/lib/listen";
import { voiceRequest } from "./src/lib/api";
import type { Phrase, PictureResponse, RankResponse } from "./src/lib/types";
import * as ImagePicker from "expo-image-picker";
import { SaysoNative } from "./modules/sayso-native";
import { MY_BOARD_ID, toBoard } from "./src/lib/my-board";
import { pageSlug, parseLink } from "./src/lib/links";
import { pictureFromBase64 } from "./src/lib/photos";
import { MyBoardEditor } from "./src/components/my-board-editor";
import { StickerMaker } from "./src/components/sticker-maker";
import { applyEnding, canInflect, ENDINGS } from "./src/lib/word-forms";
import { suggestNext } from "./src/lib/next-words";
import { useNextWords } from "./src/lib/use-next-words";
import { DraftEditor } from "./src/components/draft-editor";
import { MyWords } from "./src/components/my-words";
import { ClueBuilder } from "./src/components/clue-builder";
import { WordFinder } from "./src/components/word-finder";
import { QuickReplyEditor } from "./src/components/quick-reply-editor";
import { VocabularyBackup } from "./src/components/vocabulary-backup";
import { DeviceVoicePicker } from "./src/components/device-voice-picker";
import { QUICK_SLOTS } from "./src/lib/quick-replies";

const green = "#214f40";
type Editor = { text: string; id?: string };
type View_ = "board" | "phrases" | "mine" | "type";
/** Black or white label, whichever contrasts more with the tile colour (WCAG). */
function ink(color = "") {
  const [r, g, b] = (color.match(/\d+/g) ?? [255, 255, 255]).map((value) => {
    const c = Number(value) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
}

function AACApp() {
  const [draft, setDraft] = useState<DraftItem[]>([]);
  const [cleared, setCleared] = useState<DraftItem[] | null>(null);
  const heldPhotoUris = useMemo(() => {
    const uris = new Set<string>();
    for (const item of [...draft, ...(cleared ?? [])]) {
      const image = item.image;
      if (image && typeof image === "object" && "uri" in image && image.uri)
        uris.add(image.uri);
    }
    return uris;
  }, [draft, cleared]);
  const aac = useAAC(heldPhotoUris);
  const set = sets[aac.settings.vocabulary] ?? sets[defaultSet];
  // "My board" is an extra first page in front of the vocabulary's own home.
  const mine = useMemo(
    () => (aac.myBoard ? toBoard(aac.myBoard, set, aac.myWords) : null),
    [aac.myBoard, set, aac.myWords],
  );
  const rootBoard = mine ? MY_BOARD_ID : set.rootBoard;
  const [path, setPath] = useState([rootBoard]);
  const [editingDraft, setEditingDraft] = useState(false);
  const [shifted, setShifted] = useState(false);
  const [view, setView] = useState<View_>("board");
  const [editingMine, setEditingMine] = useState(false);
  const [typed, setTyped] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  // ponytail: this session only; persist if they want yesterday's messages.
  const [recent, setRecent] = useState<string[]>([]);
  const [cluesOpen, setCluesOpen] = useState(false);
  const [heard, setHeard] = useState<Heard | null>(null);
  const [heardFrom, setHeardFrom] = useState<"heard" | "seen">("heard");
  const [seeError, setSeeError] = useState("");
  const [boardEditorOpen, setBoardEditorOpen] = useState(false);
  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const canSee = aac.settings.seeEnabled && !!SaysoNative;
  const [practice, setPractice] = useState("");
  const listenIndex = useMemo(
    () => buildListenIndex(set, aac.myWords, aac.phrases),
    [set, aac.myWords, aac.phrases],
  );
  // Phrases shown under their categories (the field always existed; the
  // Speech Assistant comparison showed how much the grouping itself helps).
  const phraseGroups = useMemo(() => {
    const groups = new Map<string, Phrase[]>();
    for (const phrase of aac.phrases) {
      const category = phrase.category || "My phrases";
      groups.set(category, [...(groups.get(category) ?? []), phrase]);
    }
    return [...groups.entries()];
  }, [aac.phrases]);
  const heardSeq = useRef(0);
  const listen = useListen(aac.settings.listenEnabled, onHeardText);
  const nextWords = useNextWords(aac.settings.suggestNextWords);
  /** Local suggestions appear instantly; the server decider may re-rank the
      same candidates afterwards. It only ever picks existing tile ids. */
  function onHeardText(text: string, from: "heard" | "seen" = "heard") {
    const local = analyzeHeard(listenIndex, text);
    setHeard(local);
    setHeardFrom(from);
    const seq = ++heardSeq.current;
    const settings = aac.settings;
    if (
      !local.text ||
      !settings.listenSmart ||
      !settings.cloudConsent ||
      !settings.accessToken.trim()
    )
      return;
    voiceRequest<RankResponse>(
      settings,
      "/rank",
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
        // Best effort: the offline suggestions are already on screen.
      });
  }
  const [finderOpen, setFinderOpen] = useState(false);
  const [foundId, setFoundId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [gearHint, setGearHint] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const { width, height } = useWindowDimensions();
  // A phone on its side has short tiles: put the picture beside the label.
  const short = height < 520;
  const tablet = Math.min(width, height) >= 600;
  const strip = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // A new vocabulary starts at its home board.
  useEffect(() => goTo([rootBoard]), [rootBoard]);
  const board =
    (path[path.length - 1] === MY_BOARD_ID
      ? mine?.board
      : set.boards[path[path.length - 1]]) ??
    mine?.board ??
    set.boards[set.rootBoard];
  const atMyBoard = !!mine && board.id === MY_BOARD_ID;
  // The page a sticker made now would open.
  const here =
    view === "mine"
      ? { label: "My words", slug: "my-words" }
      : view === "phrases"
        ? { label: "Phrases", slug: "phrases" }
        : view === "type"
          ? { label: "", slug: null }
          : path.length < 2
            ? { label: "Home", slug: "home" }
            : (() => {
                const folder = listenIndex.folders.find(
                  (item) => item.path[item.path.length - 1] === board.id,
                );
                return folder
                  ? { label: folder.label, slug: pageSlug(folder.label) }
                  : { label: "", slug: null };
              })();
  useEffect(() => {
    if (!board.buttons.some((button) => button.character)) setShifted(false);
  }, [board]);
  const buttons = useMemo(
    () => new Map(board.buttons.map((button) => [button.id, button])),
    [board],
  );
  const message = messageText(draft);
  const lastItem = draft.at(-1);
  const nextUp = useMemo(
    () =>
      aac.settings.suggestNextWords && lastItem && !lastItem.spelled
        ? suggestNext(nextWords.bigrams, lastItem.label, listenIndex)
        : [],
    [aac.settings.suggestNextWords, lastItem, nextWords.bigrams, listenIndex],
  );

  function appendToDraft(item: DraftItem) {
    setDraft((old) => appendItem(old, item));
    setShifted(false);
    setCleared(null);
  }
  function add(item: DraftItem) {
    appendToDraft(item);
    if (aac.settings.speakOnTap) void aac.speak(item.say);
  }
  function clearMessage() {
    setCleared(draft);
    setDraft([]);
    setShifted(false);
  }
  /** Speak a whole message and keep it in "Recently said". */
  function sayAll(value: string) {
    const text = value.trim();
    if (!text) return;
    setRecent((old) => [text, ...old.filter((r) => r !== text)].slice(0, 20));
    // Speaking a composed sentence is the only thing suggestions learn from.
    if (value === message && draft.length > 1)
      nextWords.learn(draft.filter((item) => !item.spelled).map((i) => i.label));
    void aac.speak(text);
  }
  /** The person chose an ending for their last word (never applied for them). */
  function inflectLast(ending: (typeof ENDINGS)[number]) {
    setDraft((old) => {
      const last = old.at(-1);
      if (!last) return old;
      const word = applyEnding(last.label.toLowerCase(), ending);
      if (aac.settings.speakOnTap) void aac.speak(word);
      return [...old.slice(0, -1), { ...last, label: word, say: word }];
    });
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
    const photo = atMyBoard ? mine.photos[button.id] : undefined;
    const image = button.image_id
      ? symbols[button.image_id]
      : photo
        ? myWordImage(photo)
        : undefined;
    add(boardItem(button, shifted, image));
  }
  function pressHeard(suggestion: HeardSuggestion) {
    if (suggestion.source === "folder" && suggestion.path)
      return goTo(suggestion.path);
    add({
      label: suggestion.label,
      say: suggestion.say || suggestion.label,
      image: suggestion.imageId
        ? symbols[suggestion.imageId]
        : suggestion.photo
          ? myWordImage(suggestion.photo)
          : undefined,
    });
  }
  function tryHeard(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    onHeardText(trimmed);
    setPractice("");
    setSettingsOpen(false);
  }
  function goTo(next: string[]) {
    setFoundId(null);
    setGearHint(false);
    setView("board");
    setEditingMine(false);
    // Paths from search, Listening and stickers start at the vocabulary's home.
    setPath(mine && next[0] !== MY_BOARD_ID ? [MY_BOARD_ID, ...next] : next);
  }
  /** Take or choose a photo and point to tiles for what it shows. */
  async function see(fromLibrary: boolean) {
    if (!SaysoNative) return;
    setSeeError("");
    setGearHint(false);
    try {
      if (!fromLibrary) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted)
          return setSeeError("Allow the camera in the phone's settings to use this.");
      }
      const options = { mediaTypes: "images" as const, quality: 0.5 };
      const result = fromLibrary
        ? await ImagePicker.launchImageLibraryAsync(options)
        : await ImagePicker.launchCameraAsync(options);
      if (result.canceled) return;
      const labels = await SaysoNative.labelImage(result.assets[0].uri);
      const words = labels
        .filter((item) => item.confidence >= 0.5)
        .slice(0, 6)
        .map((item) => item.label);
      onHeardText(words.join(", ") || "nothing I know", "seen");
    } catch (error) {
      setSeeError(
        error instanceof Error ? error.message : "The photo could not be read.",
      );
    }
  }
  /** A sticker or link asked for a page. It only opens it; nothing is said. */
  function openPage(slug: string) {
    setSettingsOpen(false);
    if (slug === "my-words") return setView("mine");
    if (slug === "phrases") return setView("phrases");
    const folder = listenIndex.folders.find(
      (item) => pageSlug(item.label) === slug,
    );
    goTo(folder ? folder.path : [rootBoard]);
  }
  useEffect(() => {
    const open = (url?: string | null) => {
      const slug = url ? parseLink(url) : null;
      if (slug) setPendingLink(slug);
    };
    Linking.getInitialURL().then(open).catch(() => {});
    const subscription = Linking.addEventListener("url", (event) => open(event.url));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!pendingLink || !aac.hydrated) return;
    openPage(pendingLink);
    setPendingLink(null);
  }, [pendingLink, aac.hydrated]);
  const makePicture = aac.cloudReady
    ? async (label: string) => {
        const result = await voiceRequest<PictureResponse>(
          aac.settings,
          "/picture",
          { label },
          new AbortController().signal,
          "application/json",
          60_000,
        );
        if (
          typeof result.imageBase64 !== "string" ||
          result.imageBase64.length > 16_000_000 ||
          !["image/png", "image/jpeg", "image/webp"].includes(result.mimeType)
        )
          throw new Error("The server returned no usable picture.");
        return pictureFromBase64(result.imageBase64, result.mimeType);
      }
    : undefined;
  function toggle(next: View_) {
    setShifted(false);
    setFoundId(null);
    setGearHint(false);
    setEditingMine(false);
    setView(view === next ? "board" : next);
  }
  function openSettings() {
    setGearHint(false);
    void aac.stop();
    setSettingsOpen(true);
  }
  function saveEditor() {
    const text = editor?.text.trim();
    if (!editor || !text) return;
    if (editor.id) aac.updatePhrase(editor.id, text);
    else aac.savePhrase(text);
    setEditor(null);
  }

  return (
    <SafeAreaView className="flex-1 bg-[#f7f8f2]">
      <StatusBar style="dark" />

      {/* Message strip: the chosen symbols, in order. Tap it to speak. */}
      <View className="h-24 flex-row gap-1 border-b border-[#d8dfd7] bg-white p-1">
        <ScrollView
          ref={strip}
          horizontal
          className="flex-1 rounded-xl border border-[#d8dfd7] bg-[#fcfdf8]"
          contentContainerStyle={{ flexGrow: 1 }}
          onContentSizeChange={() => strip.current?.scrollToEnd()}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              message ? `Speak message: ${message}` : "Message is empty"
            }
            onPress={() => sayAll(message)}
            className="flex-grow flex-row items-center gap-2 px-2"
          >
            {draft.map((item, index) => (
              <View key={index} className="max-w-48 items-center">
                {item.image !== undefined && (
                  <Image
                    source={item.image}
                    resizeMode="contain"
                    style={{ width: 48, height: 48 }}
                  />
                )}
                <Text
                  numberOfLines={item.image === undefined ? 3 : 1}
                  className={cn(
                    "text-center font-semibold text-black",
                    item.image === undefined ? "text-lg" : "text-xs",
                  )}
                >
                  {item.label}
                </Text>
              </View>
            ))}
            {lastItem?.spaceAfter && (
              <Text className="text-lg text-black">␣</Text>
            )}
          </Pressable>
          {/* Word endings for the last word, always one tap (as in Weave
              Chat's core row). Chosen by the person, never applied for them. */}
          {lastItem &&
            !lastItem.spelled &&
            lastItem.label === lastItem.say &&
            canInflect(lastItem.label.toLowerCase()) && (
              <View className="w-28 flex-row flex-wrap content-center justify-center gap-1 px-1">
                {ENDINGS.map((ending) => (
                  <Pressable
                    key={ending}
                    accessibilityRole="button"
                    accessibilityLabel={`Change ${lastItem.label} with ending ${ending}`}
                    onPress={() => inflectLast(ending)}
                    className="h-7 min-w-11 items-center justify-center rounded-md border border-[#b9c4b6] bg-[#eef3ea] px-1.5 active:opacity-50"
                  >
                    <Text className="text-xs font-bold text-[#31513d]">
                      {ending}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
        </ScrollView>
        {draft.length > 0 && (
          <Button
            variant="secondary"
            className="h-full w-12 flex-col gap-1 px-0"
            accessibilityLabel="Edit message"
            onPress={() => setEditingDraft(true)}
          >
            <Pencil size={22} color={green} />
            <Text className="text-sm">Edit</Text>
          </Button>
        )}
        <View>
          <Button
            variant="ghost"
            className="h-11 min-h-0 w-12 px-0 py-0"
            disabled={!draft.length}
            accessibilityLabel={
              lastItem?.spaceAfter
                ? "Remove space"
                : lastItem?.spelled
                  ? "Remove last character"
                  : "Remove last word"
            }
            onPress={() => setDraft(backspace)}
          >
            <Delete size={24} color={green} />
          </Button>
          {cleared && !draft.length ? (
            <Button
              variant="ghost"
              className="h-11 min-h-0 w-12 px-0 py-0"
              accessibilityLabel="Bring back cleared message"
              onPress={() => {
                setDraft(cleared);
                setCleared(null);
              }}
            >
              <Undo2 size={22} color={green} />
            </Button>
          ) : (
            <Button
              variant="ghost"
              className="h-11 min-h-0 w-12 px-0 py-0"
              disabled={!draft.length}
              accessibilityLabel="Clear message"
              onPress={clearMessage}
            >
              <Trash2 size={22} color={green} />
            </Button>
          )}
        </View>
        {/* One big button: Speak, or Stop while the voice is talking. */}
        {aac.speaking ? (
          <Button
            variant="destructive"
            className="h-full w-20 flex-col gap-1 px-0"
            accessibilityLabel="Stop the voice"
            onPress={() => void aac.stop()}
          >
            <Square size={26} color="#9f342c" />
            <Text className="text-sm">Stop</Text>
          </Button>
        ) : (
          <Button
            className="h-full w-20 flex-col gap-1 px-0"
            disabled={!message}
            accessibilityLabel="Speak message"
            onPress={() => sayAll(message)}
          >
            <Volume2 size={28} color="white" />
            <Text className="text-sm">Speak</Text>
          </Button>
        )}
      </View>

      {/* Fixed controls: same place on every board. */}
      <View className="flex-row items-center border-b border-[#d8dfd7] bg-[#f0f3eb] px-1">
        <Button
          variant="ghost"
          size="icon"
          accessibilityLabel={
            atMyBoard && view === "board" ? "All words" : "Home board"
          }
          accessibilityHint={
            mine ? "From My board, opens the full set of words" : undefined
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
            <Grid3x3 size={24} color={green} />
          ) : (
            <Home size={24} color={green} />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          disabled={path.length < 2 && view === "board"}
          accessibilityLabel="Back"
          onPress={() => goTo(view !== "board" ? path : path.slice(0, -1))}
        >
          <ArrowLeft size={24} color={green} />
        </Button>
        <Text
          numberOfLines={2}
          className="flex-1 px-1 text-xs font-semibold text-[#31513d]"
        >
          {
            {
              phrases: "Phrases",
              mine: "My words",
              type: "Type",
              board:
                path.length < 2
                  ? mine
                    ? "My board"
                    : "Home"
                  : board.id === set.rootBoard
                    ? "All words"
                    : board.name
                      .replace(set.name, "")
                      .replace(/^CommuniKate /, "")
                      .replace(/^[\s-]+/, ""),
            }[view]
          }
        </Text>
        <Button
          variant={view === "phrases" ? "secondary" : "ghost"}
          size="icon"
          accessibilityLabel="My phrases"
          accessibilityState={{ selected: view === "phrases" }}
          onPress={() => toggle("phrases")}
        >
          <Bookmark size={24} color={green} />
        </Button>
        <Button
          variant={view === "mine" ? "secondary" : "ghost"}
          size="icon"
          accessibilityLabel="My words"
          accessibilityHint="Hold to add or change your words"
          accessibilityState={{ selected: view === "mine" }}
          delayLongPress={800}
          onPress={() => toggle("mine")}
          onLongPress={() => {
            setGearHint(false);
            setView("mine");
            setEditingMine(true);
          }}
        >
          <Star size={24} color={green} />
        </Button>
        <Button
          variant={view === "type" ? "secondary" : "ghost"}
          size="icon"
          accessibilityLabel="Keyboard and word finder"
          accessibilityHint="Tap to type or find a word. Hold to go straight to word search."
          delayLongPress={800}
          onLongPress={() => setFinderOpen(true)}
          accessibilityState={{ selected: view === "type" }}
          onPress={() => toggle("type")}
        >
          <Keyboard size={24} color={green} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          disabled={!(view === "type" ? typed : message).trim()}
          accessibilityLabel="Show the message in big letters"
          onPress={() => setShown(view === "type" ? typed : message)}
        >
          <Maximize2 size={22} color={green} />
        </Button>
        {aac.settings.listenEnabled && (
          <Button
            variant={listen.active ? "secondary" : "ghost"}
            size="icon"
            accessibilityLabel={
              listen.active ? "Stop listening" : "Listen for questions"
            }
            accessibilityState={{ selected: listen.active }}
            onPress={() => {
              setGearHint(false);
              if (listen.active) listen.stop();
              else void listen.start();
            }}
          >
            <Ear size={24} color={listen.active ? "#9f342c" : green} />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          accessibilityLabel="Settings"
          accessibilityHint="Tap for settings controls or hold to open directly"
          delayLongPress={800}
          onPress={() => setGearHint(true)}
          onLongPress={openSettings}
        >
          <Settings2 size={22} color="#7d877a" />
        </Button>
      </View>

      {/* Quick answers: same place on every screen, spoken at once, message untouched. */}
      <View className="h-12 flex-row border-b border-[#d8dfd7] bg-white p-0.5">
        {QUICK_SLOTS.map((slot) => {
          const override = aac.settings.quickReplies[slot.id];
          const item = override ?? slot;
          const showCard = () => {
            void aac.stop();
            setShown(item.say);
          };
          return (
            <Pressable
              key={slot.id}
              accessibilityRole="button"
              accessibilityLabel={`${override?.showOnTap ? "Show" : "Say"}: ${item.say}`}
              accessibilityHint={
                override?.showOnTap
                  ? "Show this card in large type"
                  : "Hold to show these words in large type"
              }
              delayLongPress={650}
              onLongPress={showCard}
              onPress={() => {
                setGearHint(false);
                if (override?.showOnTap) showCard();
                else void aac.speak(item.say);
              }}
              className="m-0.5 flex-1 items-center justify-center rounded-lg border-2 border-[#444] px-1 active:opacity-50 web:focus-visible:ring-2 web:focus-visible:ring-emerald-600"
              style={{ backgroundColor: slot.bg }}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                className="text-center text-base font-bold text-black"
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* What was just heard, answered with what already exists: the
          partner's own choices, personal words, real tiles and folders.
          Always present while the feature is on, so toggling the ear or
          hearing a question never shifts the tiles below. */}
      {(aac.settings.listenEnabled || canSee) && (
        <View className="h-14 flex-row items-center gap-1 border-b border-[#d8dfd7] bg-[#fbfdf7] px-1">
          {aac.settings.listenEnabled && (
            <Ear size={16} color={listen.active ? "#9f342c" : "#7d877a"} />
          )}
          {canSee && (
            <Button
              variant="outline"
              size="icon"
              accessibilityLabel="Take a photo to find tiles"
              accessibilityHint="Hold to choose a photo instead"
              delayLongPress={650}
              onPress={() => void see(false)}
              onLongPress={() => void see(true)}
            >
              <Camera size={22} color={green} />
            </Button>
          )}
          {heard && heard.suggestions.length > 0 ? (
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 4, alignItems: "center" }}
              className="flex-1"
            >
              {heard.suggestions.map((suggestion) => (
                <Pressable
                  key={suggestion.id}
                  accessibilityRole="button"
                  accessibilityLabel={
                    suggestion.source === "folder"
                      ? `Open ${suggestion.label}`
                      : `${heardFrom === "seen" ? "Seen" : "Heard answer"}: ${suggestion.label}`
                  }
                  onPress={() => pressHeard(suggestion)}
                  className={cn(
                    "h-11 flex-row items-center gap-1.5 rounded-lg border-2 border-[#444] bg-white px-2 active:opacity-50",
                    suggestion.source === "their-words" && "bg-[#fff2c4]",
                  )}
                >
                  {!!suggestion.imageId && (
                    <Image
                      accessible={false}
                      source={symbols[suggestion.imageId]}
                      resizeMode="contain"
                      style={{ width: 32, height: 32 }}
                    />
                  )}
                  {!!suggestion.photo && (
                    <Image
                      accessible={false}
                      source={myWordImage(suggestion.photo)}
                      resizeMode="cover"
                      style={{ width: 32, height: 32, borderRadius: 6 }}
                    />
                  )}
                  {suggestion.source === "folder" && (
                    <Folder size={16} color="#111" fill="white" />
                  )}
                  <Text
                    numberOfLines={1}
                    className="max-w-44 text-base font-bold text-black"
                  >
                    {suggestion.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <Text
              numberOfLines={1}
              className="flex-1 px-1 text-sm italic text-[#65705f]"
            >
              {heard
                ? `${heardFrom === "seen" ? "Saw" : "Heard"}: “${heard.text}” — no matching tiles`
                : listen.active
                  ? "Listening. Tiles will appear when a question is heard."
                  : aac.settings.listenEnabled
                    ? "Tap the ear when someone asks you something."
                    : "Tap the camera to find tiles for what you see."}
            </Text>
          )}
          {!!heard && (
            <Button
              variant="ghost"
              size="icon"
              accessibilityLabel="Clear heard suggestions"
              onPress={() => setHeard(null)}
            >
              <X size={18} color={green} />
            </Button>
          )}
        </View>
      )}
      {!!(listen.error || seeError) && (
        <Text className="border-b border-amber-200 bg-amber-50 px-3 py-1 text-sm text-amber-950">
          {listen.error || seeError}
        </Text>
      )}

      {/* The person's own likely next words (learned from their spoken
          sentences on this phone). The slot is always present while the
          feature is on, so the first tap never shifts the tiles; a tap is the
          only way a suggestion is used. */}
      {aac.settings.suggestNextWords && (
        <View className="h-14 flex-row items-center gap-1 border-b border-[#d8dfd7] bg-[#fbfdf7] px-2">
          <Text className="text-xs font-semibold text-[#65705f]">Next:</Text>
          {nextUp.length ? (
            nextUp.map((suggestion) => (
              <Pressable
                key={suggestion.id}
                accessibilityRole="button"
                accessibilityLabel={`Next word: ${suggestion.label}`}
                onPress={() =>
                  add({
                    label: suggestion.label,
                    say: suggestion.say || suggestion.label,
                    image: suggestion.imageId
                      ? symbols[suggestion.imageId]
                      : suggestion.photo
                        ? myWordImage(suggestion.photo)
                        : undefined,
                  })
                }
                className="h-11 flex-row items-center gap-1.5 rounded-lg border-2 border-[#444] bg-white px-2 active:opacity-50"
              >
                {!!suggestion.imageId && (
                  <Image
                    accessible={false}
                    source={symbols[suggestion.imageId]}
                    resizeMode="contain"
                    style={{ width: 32, height: 32 }}
                  />
                )}
                {!!suggestion.photo && (
                  <Image
                    accessible={false}
                    source={myWordImage(suggestion.photo)}
                    resizeMode="cover"
                    style={{ width: 32, height: 32, borderRadius: 6 }}
                  />
                )}
                <Text
                  numberOfLines={1}
                  className="max-w-44 text-base font-bold text-black"
                >
                  {suggestion.label}
                </Text>
              </Pressable>
            ))
          ) : (
            <Text className="text-sm italic text-[#8a948a]">
              Your usual next words will appear here.
            </Text>
          )}
        </View>
      )}

      {gearHint ? (
        <View className="flex-row items-center gap-2 border-b border-[#d8dfd7] bg-white px-2 py-1">
          <Button variant="outline" className="flex-1" onPress={openSettings}>
            <Settings2 size={18} color={green} />
            <Text>Open settings</Text>
          </Button>
          <Button
            variant="ghost"
            accessibilityLabel="Close settings controls"
            onPress={() => setGearHint(false)}
          >
            <X size={18} color={green} />
          </Button>
        </View>
      ) : (
        view === "mine" &&
        editingMine && (
          <Text className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-sm text-amber-950">
            Editing your words. Tap the star when done.
          </Text>
        )
      )}
      {/* In the flow, not floating: a notice must never cover a tile. */}
      {!!aac.error && (
        <View
          accessibilityRole="alert"
          className="flex-row items-center gap-2 border-b border-red-200 bg-red-50 py-1 pl-3"
        >
          <Text
            numberOfLines={2}
            className="flex-1 text-sm leading-5 text-red-900"
          >
            {aac.error}
          </Text>
          <Button
            size="icon"
            variant="ghost"
            onPress={aac.dismissError}
            accessibilityLabel="Dismiss message"
          >
            <X size={18} color="#9f342c" />
          </Button>
        </View>
      )}
      <View className="flex-1">
        {view === "mine" ? (
          <MyWords
            aac={aac}
            editing={editingMine}
            onSay={add}
            makePicture={makePicture}
          />
        ) : view === "type" ? (
          // Buttons sit right under the text, so the keyboard can't cover them.
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8, padding: 8 }}
          >
            <Button variant="outline" onPress={() => setFinderOpen(true)}>
              <Search size={18} color={green} />
              <Text>Find a board word</Text>
            </Button>
            <Input
              autoFocus
              multiline
              accessibilityLabel="Type what you want to say"
              placeholder="Type here. The keyboard suggests words."
              autoCapitalize="sentences"
              maxLength={2000}
              value={typed}
              onChangeText={setTyped}
              textAlignVertical="top"
              className="h-36 text-2xl leading-8"
            />
            <View className="flex-row gap-2">
              <Button
                className="flex-1"
                disabled={!typed.trim()}
                onPress={() => sayAll(typed)}
              >
                <Volume2 size={20} color="white" />
                <Text>Speak</Text>
              </Button>
              <Button
                variant="outline"
                disabled={!typed.trim()}
                accessibilityLabel="Add typed words to the message"
                onPress={() => {
                  appendToDraft({ label: typed.trim(), say: typed.trim() });
                  setTyped("");
                  setView("board");
                }}
              >
                <Plus size={18} color={green} />
                <Text>Add</Text>
              </Button>
              <Button
                variant="ghost"
                disabled={!typed}
                accessibilityLabel="Clear typed text"
                onPress={() => setTyped("")}
              >
                <Trash2 size={20} color={green} />
              </Button>
            </View>
          </ScrollView>
        ) : view === "phrases" ? (
          <ScrollView contentContainerStyle={{ padding: 10, gap: 10 }}>
            <Button variant="outline" onPress={() => setCluesOpen(true)}>
              <Search size={20} color={green} />
              <Text>Give a clue</Text>
            </Button>
            {phraseGroups.map(([category, phrases]) => (
              <View key={category} className="gap-2">
                {phraseGroups.length > 1 && (
                  <Text className="mt-1 text-sm font-bold uppercase tracking-wide text-[#65705f]">
                    {category}
                  </Text>
                )}
                {phrases.map((phrase) => (
              <View key={phrase.id} className="flex-row items-stretch gap-1">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Say: ${phrase.text}`}
                  accessibilityHint="Hold to edit"
                  delayLongPress={800}
                  onPress={() => void aac.speak(phrase.text)}
                  onLongPress={() =>
                    setEditor({ id: phrase.id, text: phrase.text })
                  }
                  className="min-h-16 flex-1 justify-center rounded-xl border-2 border-[#444] bg-white px-4 py-3 active:opacity-60 web:focus-visible:ring-2 web:focus-visible:ring-emerald-600"
                >
                  <Text className="text-xl font-semibold text-black">
                    {phrase.text}
                  </Text>
                </Pressable>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-auto"
                  accessibilityLabel={`Add phrase to message: ${phrase.text}`}
                  onPress={() => {
                    appendToDraft({ label: phrase.text, say: phrase.text });
                    goTo(path);
                  }}
                >
                  <Plus size={20} color={green} />
                </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-auto"
                      accessibilityLabel={`Show phrase in big letters: ${phrase.text}`}
                      onPress={() => setShown(phrase.text)}
                    >
                      <Maximize2 size={20} color={green} />
                    </Button>
                  </View>
                ))}
              </View>
            ))}
            <View className="flex-row gap-2">
              <Button
                variant="outline"
                className="flex-1"
                disabled={!message}
                onPress={() => aac.savePhrase(message)}
              >
                <Bookmark size={18} color={green} />
                <Text>Save my message</Text>
              </Button>
              <Button
                variant="outline"
                accessibilityLabel="Add a new phrase"
                onPress={() => setEditor({ text: "" })}
              >
                <Plus size={18} color={green} />
                <Text>New</Text>
              </Button>
            </View>
            <Text className="text-center text-xs text-[#65705f]">
              Tap a phrase to speak, + to add it to your message, or expand to
              show it. Hold the phrase to edit.
            </Text>
            {recent.length > 0 && (
              <>
                <Text className="mt-2 font-semibold text-[#31513d]">
                  Said recently. Tap to say again, hold to save.
                </Text>
                {recent.map((text) => (
                  <Pressable
                    key={text}
                    accessibilityRole="button"
                    accessibilityLabel={`Say again: ${text}`}
                    accessibilityHint="Hold to save as a phrase"
                    delayLongPress={800}
                    onPress={() => void aac.speak(text)}
                    onLongPress={() => aac.savePhrase(text)}
                    className="min-h-12 justify-center rounded-xl border border-[#999] bg-[#fcfdf8] px-4 py-2 active:opacity-60"
                  >
                    <Text className="text-lg text-black">{text}</Text>
                  </Pressable>
                ))}
              </>
            )}
          </ScrollView>
        ) : (
          // The grid fills the screen and never scrolls; empty slots stay empty
          // so every tile keeps its place.
          <View className="flex-1 p-0.5">
            {board.grid.order.map((row, rowIndex) => (
              <View key={rowIndex} className="flex-1 flex-row">
                {row.map((id, column) => {
                  const button = id === null ? undefined : buttons.get(id);
                  if (!button)
                    // Same box as a tile, so columns line up on every row.
                    return (
                      <View
                        key={column}
                        className="m-0.5 flex-1 border-2 border-transparent p-1"
                      />
                    );
                  const color = ink(button.background_color);
                  const photo = atMyBoard ? mine.photos[button.id] : undefined;
                  const image = button.image_id
                    ? symbols[button.image_id]
                    : photo
                      ? myWordImage(photo)
                      : undefined;
                  const label =
                    shifted && button.character
                      ? button.character.toUpperCase()
                      : button.label;
                  const activeShift = button.action === "shift" && shifted;
                  return (
                    <Pressable
                      key={column}
                      accessibilityRole="button"
                      accessibilityLabel={
                        button.load_board ? `Open ${button.label}` : label
                      }
                      accessibilityState={
                        button.action === "shift"
                          ? { selected: shifted }
                          : undefined
                      }
                      accessibilityHint={
                        foundId === button.id
                          ? "Found word. Tap to add it to your message."
                          : undefined
                      }
                      onPress={() => press(button)}
                      className={cn(
                        "m-0.5 flex-1 items-center justify-center overflow-hidden rounded-xl border-2 p-1 active:opacity-50 web:focus-visible:ring-2 web:focus-visible:ring-emerald-600",
                        button.load_board && "rounded-tr-none",
                        short && "flex-row gap-1",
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
                        <Image
                          source={image}
                          resizeMode={photo ? "cover" : "contain"}
                          // Inline, so it overrides the image's own pixel size.
                          style={
                            short
                              ? { height: "100%", width: "30%" }
                              : { flex: 1, width: "100%" }
                          }
                        />
                      )}
                      <Text
                        // At most one line per word, so the text shrinks
                        // instead of splitting a word ("ques / tions").
                        numberOfLines={Math.min(
                          button.label.split(/\s+/).length,
                          image && !short ? 3 : 6,
                        )}
                        adjustsFontSizeToFit
                        minimumFontScale={0.4}
                        className={cn(
                          "text-center font-semibold",
                          tablet ? "text-lg leading-6" : "text-sm leading-4",
                          short && "flex-1",
                        )}
                        style={{ color }}
                      >
                        {label}
                      </Text>
                      {foundId === button.id && (
                        <View
                          pointerEvents="none"
                          accessible={false}
                          className="absolute inset-0 rounded-lg border-4 border-[#1649a5]"
                        >
                          <View className="absolute left-0 top-0 rounded-br bg-[#1649a5] p-0.5">
                            <Search size={14} color="white" />
                          </View>
                        </View>
                      )}
                      {!!button.load_board && (
                        <View className="absolute right-0.5 top-0.5">
                          <Folder size={14} color={color} />
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        )}
      </View>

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
          onSpeak={aac.speak}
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

      <Modal
        visible={settingsOpen}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!backupBusy) setSettingsOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1 justify-end bg-black/35"
        >
          <View
            pointerEvents={backupBusy ? "none" : "auto"}
            className="max-h-[92%] w-full max-w-xl self-center rounded-t-[32px] bg-[#f8faf4] p-6"
          >
            <View className="mb-5 flex-row items-center justify-between">
              <Text
                accessibilityRole="header"
                className="flex-1 text-2xl font-bold text-[#214f40]"
              >
                Voice & settings
              </Text>
              <Button
                variant="ghost"
                size="icon"
                accessibilityLabel="Close settings"
                disabled={backupBusy}
                onPress={() => setSettingsOpen(false)}
              >
                <X size={22} color={green} />
              </Button>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 30, gap: 20 }}
            >
              <View>
                <Text className="mb-3 font-semibold text-[#31513d]">
                  Vocabulary
                </Text>
                <View className="flex-row gap-2">
                  {Object.entries(sets).map(([key, item]) => (
                    <Button
                      key={key}
                      className="flex-1 px-2"
                      variant={set === item ? "default" : "outline"}
                      accessibilityState={{ selected: set === item }}
                      onPress={() => aac.updateSettings({ vocabulary: key })}
                    >
                      <Text className="text-sm">{item.name}</Text>
                    </Button>
                  ))}
                </View>
                <Text className="mt-2 text-xs leading-5 text-[#65705f]">
                  CommuniKate 20 has 20 big tiles a page. Vocal Flair 40 has 40
                  smaller tiles and about 2,200 words. Changing it moves every
                  tile, so choose once and keep it.
                </Text>
              </View>
              <View className="gap-2">
                <Text className="font-semibold text-[#31513d]">My board</Text>
                <Text className="text-xs leading-5 text-[#65705f]">
                  One home page you arrange yourself, so words can sit in the
                  rows and columns their hands already know from another app.
                </Text>
                <Button
                  variant="outline"
                  onPress={() => {
                    setSettingsOpen(false);
                    setBoardEditorOpen(true);
                  }}
                >
                  <LayoutGrid size={18} color={green} />
                  <Text>{aac.myBoard ? "Change my board" : "Set up my board"}</Text>
                </Button>
              </View>
              {settingsOpen && Platform.OS !== "ios" && (
                <VocabularyBackup aac={aac} onBusy={setBackupBusy} />
              )}
              {settingsOpen && (
                <QuickReplyEditor
                  value={aac.settings.quickReplies}
                  onSave={(quickReplies) =>
                    aac.updateSettings({ quickReplies })
                  }
                />
              )}
              <View>
                <Text className="mb-3 font-semibold text-[#31513d]">
                  Speaking voice
                </Text>
                <View className="flex-row gap-2">
                  {(
                    [
                      ["device", "Device", Volume2],
                      ["drama", "Drama 3", AudioLines],
                    ] as const
                  ).map(([voice, label, Icon]) => (
                    <Button
                      key={voice}
                      className="flex-1"
                      variant={
                        aac.settings.voice === voice ? "default" : "outline"
                      }
                      accessibilityState={{
                        selected: aac.settings.voice === voice,
                      }}
                      onPress={() => aac.updateSettings({ voice })}
                    >
                      <Icon
                        size={18}
                        color={aac.settings.voice === voice ? "#fff" : green}
                      />
                      <Text>{label}</Text>
                    </Button>
                  ))}
                </View>
                <Text className="mt-2 text-xs leading-5 text-[#65705f]">
                  {aac.settings.voice === "drama" && !aac.cloudReady
                    ? "Drama 3 is not connected yet, so the device voice is being used. Turn on the cloud voice below."
                    : "Device uses your system’s speech engine. Drama 3 sends each message to Fish Audio through your server, and falls back to the device voice if that fails."}
                </Text>
                {settingsOpen && aac.settings.voice === "device" && (
                  <DeviceVoicePicker
                    value={aac.settings.deviceVoiceId}
                    speaking={aac.speaking}
                    onPreview={aac.previewDeviceVoice}
                    onStop={aac.stop}
                    onSave={(deviceVoiceId) =>
                      aac.updateSettings({ deviceVoiceId })
                    }
                  />
                )}
              </View>
              <View>
                <Text className="mb-3 font-semibold text-[#31513d]">
                  Speaking pace
                </Text>
                <View className="flex-row gap-2">
                  {[
                    { rate: 0.8, label: "Slower" },
                    { rate: 1, label: "Natural" },
                    { rate: 1.2, label: "Faster" },
                  ].map((item) => (
                    <Button
                      key={item.rate}
                      className="flex-1 px-2"
                      variant={
                        aac.settings.rate === item.rate
                          ? "secondary"
                          : "outline"
                      }
                      accessibilityState={{
                        selected: aac.settings.rate === item.rate,
                      }}
                      onPress={() => aac.updateSettings({ rate: item.rate })}
                    >
                      <Text className="text-sm">{item.label}</Text>
                    </Button>
                  ))}
                </View>
              </View>
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1">
                  <Text className="font-semibold text-[#31513d]">
                    Say each word when tapped
                  </Text>
                  <Text className="mt-1 text-xs text-[#65705f]">
                    Off builds the message silently until Speak.
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Say each word when tapped"
                  value={aac.settings.speakOnTap}
                  onValueChange={(speakOnTap) =>
                    aac.updateSettings({ speakOnTap })
                  }
                  trackColor={{ false: "#d9dfd2", true: "#709367" }}
                  thumbColor="#fff"
                />
              </View>
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1">
                  <Text className="font-semibold text-[#31513d]">
                    Suggest my next word
                  </Text>
                  <Text className="mt-1 text-xs text-[#65705f]">
                    Shows up to three of your own tiles you usually tap next.
                    Learns only from sentences you have spoken, only on this
                    phone. Nothing is ever added without your tap.
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Suggest my next word"
                  value={aac.settings.suggestNextWords}
                  onValueChange={(suggestNextWords) =>
                    aac.updateSettings({ suggestNextWords })
                  }
                  trackColor={{ false: "#d9dfd2", true: "#709367" }}
                  thumbColor="#fff"
                />
              </View>
              {!!SaysoNative && (
                <View className="flex-row items-center justify-between gap-3">
                  <View className="flex-1">
                    <Text className="font-semibold text-[#31513d]">
                      Camera choices
                    </Text>
                    <Text className="mt-1 text-xs text-[#65705f]">
                      Adds a camera button. Take a photo of what is in front of
                      you and Sayso points to tiles and folders you already
                      have for it. The photo is read on this phone and is not
                      kept. It recognises broad things (food, a cup, a dog),
                      not exact ones.
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="Camera choices"
                    value={aac.settings.seeEnabled}
                    onValueChange={(seeEnabled) => {
                      aac.updateSettings({ seeEnabled });
                      if (!seeEnabled && heardFrom === "seen") setHeard(null);
                    }}
                    trackColor={{ false: "#d9dfd2", true: "#709367" }}
                    thumbColor="#fff"
                  />
                </View>
              )}
              {settingsOpen && <StickerMaker label={here.label} slug={here.slug} />}
              <Card className="gap-3 bg-white">
                <View className="flex-row items-center justify-between gap-3">
                  <View className="flex-1">
                    <Text className="font-semibold text-[#31513d]">
                      Listening
                    </Text>
                    <Text className="mt-1 text-xs text-[#65705f]">
                      Point to answers when someone asks a question.
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="Enable listening"
                    value={aac.settings.listenEnabled}
                    onValueChange={(listenEnabled) => {
                      aac.updateSettings({ listenEnabled });
                      if (!listenEnabled) setHeard(null);
                    }}
                    trackColor={{ false: "#d9dfd2", true: "#709367" }}
                    thumbColor="#fff"
                  />
                </View>
                <Text className="text-sm leading-6 text-[#65775b]">
                  When on, an ear button appears. While the ear is red, the
                  phone turns the other person&rsquo;s speech into text and
                  Sayso points to matching answers: the choices they offered in
                  their own words, your words, and tiles or folders you already
                  have. It never writes new sentences and never speaks on its
                  own. Speech is recognised by the phone itself, not by the
                  Sayso server, and is not recorded.
                </Text>
                <View className="flex-row items-center justify-between gap-3">
                  <View className="flex-1">
                    <Text className="font-semibold text-[#31513d]">
                      Smarter ranking
                    </Text>
                    <Text className="mt-1 text-xs text-[#65705f]">
                      Needs cloud voice. Sends what was heard and your tile
                      names to your own server, which picks the best of your
                      existing tiles. It can only choose, never write.
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="Rank listening suggestions with the server"
                    value={aac.settings.listenSmart}
                    disabled={!aac.settings.cloudConsent}
                    onValueChange={(listenSmart) =>
                      aac.updateSettings({ listenSmart })
                    }
                    trackColor={{ false: "#d9dfd2", true: "#709367" }}
                    thumbColor="#fff"
                  />
                </View>
                <View className="flex-row gap-2">
                  <Input
                    accessibilityLabel="Try a sentence someone might say"
                    placeholder='Try it: "Do you want tea or coffee?"'
                    value={practice}
                    maxLength={300}
                    onChangeText={setPractice}
                    onSubmitEditing={() => tryHeard(practice)}
                    className="flex-1"
                  />
                  <Button
                    variant="outline"
                    disabled={!practice.trim()}
                    accessibilityLabel="Show answers for the typed sentence"
                    onPress={() => tryHeard(practice)}
                  >
                    <Text>Try</Text>
                  </Button>
                </View>
              </Card>
              <Card className="gap-3 bg-white">
                <View className="flex-row items-center justify-between gap-3">
                  <View className="flex-1">
                    <Text className="font-semibold text-[#31513d]">
                      Cloud voice
                    </Text>
                    <Text className="mt-1 text-xs text-[#65705f]">
                      Starts off each launch. Used by the Drama 3 voice, smarter
                      ranking and &ldquo;Make a picture&rdquo; for your words.
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="Allow cloud voice"
                    value={aac.settings.cloudConsent}
                    onValueChange={(cloudConsent) =>
                      aac.updateSettings({ cloudConsent })
                    }
                    trackColor={{ false: "#d9dfd2", true: "#709367" }}
                    thumbColor="#fff"
                  />
                </View>
                <Text className="text-sm leading-6 text-[#65775b]">
                  When on, words spoken with Drama 3 go to your server, then
                  OpenRouter and Fish Audio. Their retention policies apply.
                  Nothing is recorded, and the microphone is used only by
                  Listening, only while the ear is on.
                </Text>
                <Input
                  accessibilityLabel="Voice server URL"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  placeholder="https://your-voice-server.example"
                  value={aac.settings.serverUrl}
                  onChangeText={(serverUrl) =>
                    aac.updateSettings({ serverUrl })
                  }
                />
                <Input
                  accessibilityLabel="Voice server access token"
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  placeholder="Server access token"
                  value={aac.settings.accessToken}
                  onChangeText={(accessToken) =>
                    aac.updateSettings({ accessToken })
                  }
                />
              </Card>
              <Text className="text-xs leading-5 text-[#65705f]">
                {set.name}. {set.licence} Symbols include Mulberry (CC BY-SA),
                ARASAAC (Sergio Palao, Government of Aragón, CC BY-NC-SA) and
                Sclera (CC BY-NC). Non-commercial use only.
              </Text>
              <Button onPress={() => setSettingsOpen(false)}>
                <Check size={19} color="white" />
                <Text>Done</Text>
              </Button>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={!!editor}
        animationType="fade"
        transparent
        onRequestClose={() => setEditor(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1 items-center justify-center bg-black/35 px-5"
        >
          <Card className="w-full max-w-lg gap-5 p-6">
            <View className="flex-row items-center justify-between">
              <Text
                accessibilityRole="header"
                className="flex-1 pr-2 text-xl font-bold text-[#214f40]"
              >
                {editor?.id ? "Change this phrase" : "New phrase"}
              </Text>
              <Button
                variant="ghost"
                size="icon"
                accessibilityLabel="Close"
                onPress={() => setEditor(null)}
              >
                <X size={20} color={green} />
              </Button>
            </View>
            <Input
              autoFocus
              accessibilityLabel="Phrase"
              maxLength={2000}
              multiline
              value={editor?.text ?? ""}
              onChangeText={(text) =>
                setEditor((current) => (current ? { ...current, text } : null))
              }
            />
            <Button disabled={!editor?.text.trim()} onPress={saveEditor}>
              <Check size={18} color="white" />
              <Text>Save</Text>
            </Button>
            {!!editor?.id && (
              <Button
                variant="destructive"
                onPress={() => {
                  aac.deletePhrase(editor.id!);
                  setEditor(null);
                }}
              >
                <Trash2 size={18} color="#9f342c" />
                <Text>Delete phrase</Text>
              </Button>
            )}
          </Card>
        </KeyboardAvoidingView>
      </Modal>
      {/* For the listener: the message in letters as big as fit. Tap to close. */}
      <Modal
        visible={shown !== null}
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShown(null)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${shown ?? ""}. Tap to close`}
          onPress={() => setShown(null)}
          className="flex-1 items-center justify-center bg-white p-6"
        >
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.2}
            numberOfLines={12}
            className="text-center text-6xl font-bold leading-[72px] text-black"
          >
            {shown}
          </Text>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AACApp />
    </SafeAreaProvider>
  );
}
