import { useMemo, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import { Check, ImagePlus, Minus, Plus, Trash2, X } from "lucide-react-native";
import { SaysoNative, type ReadText } from "../../modules/sayso-native";
import type { VocabularySet } from "../../shared/data";
import { symbols } from "../symbols";
import {
  MAX_BOARD_SIDE,
  buildTileChoices,
  cellForLabel,
  cellFromChoice,
  emptyBoard,
  gridFromText,
  resizeBoard,
  searchChoices,
  type LayoutCell,
  type MyBoard,
} from "../../shared/my-board";
import { myWordImage, type useAAC } from "../lib/use-aac";
import { Button, Input, Text, cn } from "./ui";

const green = "#214f40";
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
    <View className="flex-1 flex-row items-center gap-1">
      <Text className="flex-1 font-semibold text-[#31513d]">
        {label}: {value}
      </Text>
      <Button
        variant="outline"
        size="icon"
        disabled={value <= 1}
        accessibilityLabel={`Fewer ${label.toLowerCase()}`}
        onPress={() => onChange(value - 1)}
      >
        <Minus size={18} color={green} />
      </Button>
      <Button
        variant="outline"
        size="icon"
        disabled={value >= MAX_BOARD_SIDE}
        accessibilityLabel={`More ${label.toLowerCase()}`}
        onPress={() => onChange(value + 1)}
      >
        <Plus size={18} color={green} />
      </Button>
    </View>
  );
}

/** Arrange one home page by hand, or start from a picture of another app's page. */
export function MyBoardEditor({
  aac,
  set,
  onClose,
}: {
  aac: Pick<ReturnType<typeof useAAC>, "myBoard" | "setMyBoard" | "myWords">;
  set: VocabularySet;
  onClose(): void;
}) {
  const [draft, setDraft] = useState<MyBoard | null>(aac.myBoard);
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  // The text read from a picture, kept until the family edits a tile by hand.
  const [scan, setScan] = useState<ReadText | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { width } = useWindowDimensions();
  // Every place the same width, however long its word.
  const cellWidth = draft ? Math.max(54, (width - 32) / draft.columns - 4) : 54;
  const choices = useMemo(
    () => buildTileChoices(set, aac.myWords),
    [set, aac.myWords],
  );
  const results = useMemo(() => searchChoices(choices, query), [choices, query]);

  const fromScan = (read: ReadText, size?: { rows: number; columns: number }) => {
    const grid = gridFromText(read.lines, read.width, read.height, size);
    return {
      rows: grid.rows,
      columns: grid.columns,
      cells: grid.labels.map((label) =>
        label ? cellForLabel(choices, label) : null,
      ),
    };
  };
  async function readPicture() {
    if (!SaysoNative) return;
    setNotice("");
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "images",
        allowsEditing: true,
        quality: 1,
      });
      if (picked.canceled) return;
      setBusy(true);
      const read = await SaysoNative.readText(picked.assets[0].uri);
      if (!read.lines.length)
        return setNotice("No words were found in that picture. Try a sharper one, cropped to the buttons.");
      setScan(read);
      setDraft(fromScan(read));
      setSelected(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The picture could not be read.");
    } finally {
      setBusy(false);
    }
  }
  function resize(rows: number, columns: number) {
    if (!draft) return;
    setSelected(null);
    setDraft(scan ? fromScan(scan, { rows, columns }) : resizeBoard(draft, rows, columns));
  }
  function setCell(cell: LayoutCell | null) {
    if (!draft || selected === null) return;
    setScan(null);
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
      ? myWordImage(photo)
      : item.imageId
        ? symbols[item.imageId]
        : undefined;
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-[#f8faf4]">
        <View className="flex-row items-center justify-between px-4 py-2">
          <Text
            accessibilityRole="header"
            className="flex-1 text-2xl font-bold text-[#214f40]"
          >
            My board
          </Text>
          <Button
            variant="ghost"
            size="icon"
            accessibilityLabel="Close without saving"
            onPress={onClose}
          >
            <X size={22} color={green} />
          </Button>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 14 }}
        >
          {!draft ? (
            <>
              <Text className="text-base leading-7 text-[#31513d]">
                Arrange one home page yourself, so the words sit in the rows
                and columns their hands already know. It becomes the first page
                of the board. Every other page stays where it is.
              </Text>
              <Button onPress={() => setDraft(emptyBoard(4, 5))}>
                <Plus size={18} color="white" />
                <Text>Start with an empty grid</Text>
              </Button>
              {!!SaysoNative && (
                <>
                  <Text className="text-base leading-7 text-[#31513d]">
                    Or copy the places from another app: take a screenshot of
                    its home page, send it to this phone, and crop it to just
                    the buttons. Sayso reads the words and puts its own tiles
                    in the same places. The picture is read on this phone and
                    is not kept.
                  </Text>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onPress={() => void readPicture()}
                  >
                    <ImagePlus size={18} color={green} />
                    <Text>{busy ? "Reading…" : "Copy places from a screenshot"}</Text>
                  </Button>
                </>
              )}
            </>
          ) : (
            <>
              <View className="flex-row gap-4">
                <Stepper
                  label="Rows"
                  value={draft.rows}
                  onChange={(rows) => resize(rows, draft.columns)}
                />
                <Stepper
                  label="Columns"
                  value={draft.columns}
                  onChange={(columns) => resize(draft.rows, columns)}
                />
              </View>
              <Text className="text-sm leading-5 text-[#65705f]">
                {scan
                  ? "Read from your picture. If the grid is the wrong size, change the rows and columns. Then tap any tile to correct it."
                  : "Tap a place to put a word, a folder or one of your words there."}
              </Text>
              <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
                <View>
                  {Array.from({ length: draft.rows }, (_, r) => (
                    <View key={r} className="flex-row">
                      {Array.from({ length: draft.columns }, (_, c) => {
                        const index = r * draft.columns + c;
                        const item = draft.cells[index];
                        const image = item ? picture(item) : undefined;
                        return (
                          <Pressable
                            key={c}
                            accessibilityRole="button"
                            accessibilityLabel={`Row ${r + 1}, column ${c + 1}: ${item?.label ?? "empty"}`}
                            accessibilityState={{ selected: selected === index }}
                            onPress={() => {
                              setSelected(index);
                              setQuery(item?.label ?? "");
                            }}
                            style={{
                              width: cellWidth,
                              backgroundColor: item?.color ?? "#fff",
                            }}
                            className={cn(
                              "m-0.5 h-16 items-center justify-center rounded-lg border-2 border-[#444] p-0.5",
                              !item && "border-dashed border-[#b9c4b6] bg-[#f0f3eb]",
                              selected === index && "border-4 border-[#1649a5]",
                            )}
                          >
                            {!!image && (
                              <Image
                                accessible={false}
                                source={image}
                                resizeMode="contain"
                                style={{ width: "100%", height: 26 }}
                              />
                            )}
                            <Text
                              numberOfLines={2}
                              className="rounded bg-white/80 px-0.5 text-center text-xs font-semibold text-black"
                            >
                              {item?.label ?? "+"}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </ScrollView>

              {selected !== null && (
                <View className="gap-2 rounded-2xl border border-[#d8dfd7] bg-white p-3">
                  <Text className="font-semibold text-[#31513d]">
                    Row {Math.floor(selected / draft.columns) + 1}, column{" "}
                    {(selected % draft.columns) + 1}
                  </Text>
                  <Input
                    autoFocus
                    accessibilityLabel="Word or folder for this place"
                    placeholder="Type a word or a folder name"
                    maxLength={100}
                    value={query}
                    onChangeText={setQuery}
                  />
                  {results.map((choice, i) => {
                    const image = picture(choice);
                    return (
                      <Pressable
                        key={i}
                        accessibilityRole="button"
                        accessibilityLabel={`${KIND[choice.kind]}: ${choice.label}`}
                        onPress={() => setCell(cellFromChoice(choice))}
                        className="min-h-12 flex-row items-center gap-2 rounded-lg border border-[#b9c4b6] bg-[#fcfdf8] px-2 active:opacity-50"
                      >
                        {image ? (
                          <Image
                            accessible={false}
                            source={image}
                            resizeMode="contain"
                            style={{ width: 36, height: 36 }}
                          />
                        ) : (
                          <View style={{ width: 36 }} />
                        )}
                        <Text className="flex-1 text-base font-semibold text-black">
                          {choice.label}
                        </Text>
                        <Text className="text-xs text-[#65705f]">
                          {KIND[choice.kind]}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <View className="flex-row gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      disabled={!plain}
                      onPress={() => setCell({ label: plain })}
                    >
                      <Text numberOfLines={1}>Words only, no picture</Text>
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={!cell}
                      onPress={() => setCell(null)}
                    >
                      <Trash2 size={18} color={green} />
                      <Text>Empty</Text>
                    </Button>
                  </View>
                </View>
              )}

              <Button
                onPress={() => {
                  aac.setMyBoard(draft);
                  onClose();
                }}
              >
                <Check size={18} color="white" />
                <Text>Save my board</Text>
              </Button>
              {!!SaysoNative && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onPress={() => void readPicture()}
                >
                  <ImagePlus size={18} color={green} />
                  <Text>{busy ? "Reading…" : "Start again from a screenshot"}</Text>
                </Button>
              )}
              {!!aac.myBoard && (
                <Button
                  variant="destructive"
                  onPress={() => {
                    if (!confirmRemove) return setConfirmRemove(true);
                    aac.setMyBoard(null);
                    onClose();
                  }}
                >
                  <Trash2 size={18} color="#9f342c" />
                  <Text>
                    {confirmRemove
                      ? "Tap again to remove it"
                      : "Remove my board"}
                  </Text>
                </Button>
              )}
            </>
          )}
          {!!notice && (
            <Text accessibilityRole="alert" className="text-sm text-red-800">
              {notice}
            </Text>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
