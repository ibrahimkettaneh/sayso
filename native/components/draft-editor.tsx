import React, { useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ArrowLeft,
  Check,
  Grid2X2,
  Home,
  Keyboard,
  Trash2,
} from "lucide-react-native";
import { BoardTiles } from "./board-tiles";
import type { BoardButton, VocabularySet } from "../../shared/data";
import { symbols } from "../symbols";
import { MyWords } from "./my-words";
import {
  editDraftItem,
  getDraftEditStatus,
  PLAYBACK_CHARACTER_LIMIT,
  typedReplacement,
} from "../../shared/draft-editor";
import { boardItem } from "../../shared/message";
import type { DraftItem } from "../lib/draft";
import { Button, Input, Text } from "./ui";

const green = "#214f40";
type Change =
  | { kind: "none" }
  | { kind: "remove" }
  | { kind: "tile"; item: DraftItem }
  | { kind: "type"; text: string };

type Props = {
  draft: DraftItem[];
  set: VocabularySet;
  initialPath: string[];
  personalWords: React.ComponentProps<typeof MyWords>["aac"];
  onSave: (items: DraftItem[]) => void;
  onCancel: () => void;
};

function ItemDetails({ item }: { item: DraftItem }) {
  return (
    <>
      {item.image !== undefined && (
        <Image
          accessible={false}
          resizeMode="contain"
          source={item.image}
          style={{ width: 48, height: 48 }}
        />
      )}
      <View className="flex-1">
        <Text className="text-lg font-semibold">{item.label}</Text>
        {item.say !== item.label && (
          <Text className="text-sm">Says “{item.say}”</Text>
        )}
      </View>
    </>
  );
}

export function DraftEditor({
  draft,
  set,
  initialPath,
  personalWords,
  onSave,
  onCancel,
}: Props) {
  const [index, setIndex] = useState<number | null>(null);
  const [change, setChange] = useState<Change>({ kind: "none" });
  const [pickerPath, setPickerPath] = useState<string[] | null>(null);
  const [pickingPersonal, setPickingPersonal] = useState(false);
  const original = index === null ? undefined : draft[index];
  let replacement: DraftItem | null | undefined;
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
  const board = pickerPath
    ? set.boards[pickerPath[pickerPath.length - 1]]
    : undefined;

  function selectItem(position: number) {
    setIndex(position);
    setChange({ kind: "none" });
  }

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
    const image = button.image_id ? symbols[button.image_id] : undefined;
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
    <Modal animationType="slide" onRequestClose={onCancel}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f7f8f2" }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          accessibilityViewIsModal
          onAccessibilityEscape={onCancel}
          className="w-full max-w-2xl flex-1 self-center"
        >
          <View className="flex-row items-center gap-2 border-b border-[#d8dfd7] px-2 py-1">
            {original && (
              <Button
                variant="ghost"
                size="icon"
                accessibilityLabel={
                  pickerPath || pickingPersonal
                    ? "Back from board"
                    : "Choose a different item"
                }
                onPress={back}
              >
                <ArrowLeft size={24} color={green} />
              </Button>
            )}
            <Text
              accessibilityRole="header"
              className="flex-1 text-xl font-bold text-[#214f40]"
            >
              {pickingPersonal
                ? "My words"
                : board
                  ? "Choose a tile"
                  : "Edit message"}
            </Text>
            <Button variant="outline" onPress={onCancel}>
              <Text>Cancel</Text>
            </Button>
          </View>
          {pickingPersonal ? (
            <MyWords
              aac={personalWords}
              editing={false}
              onSay={(item) => {
                setChange({ kind: "tile", item });
                setPickingPersonal(false);
              }}
            />
          ) : (
            <ScrollView
              key={board?.id ?? index ?? "items"}
              keyboardShouldPersistTaps="handled"
              className="flex-1"
              contentContainerStyle={{ padding: 12, gap: 10 }}
            >
              {board ? (
                <>
                  <View className="flex-row items-center gap-2">
                    <Text
                      accessibilityRole="header"
                      className="flex-1 font-bold"
                    >
                      {board.name}
                    </Text>
                    {board.id !== set.rootBoard && (
                      <Button
                        variant="outline"
                        onPress={() => setPickerPath([set.rootBoard])}
                      >
                        <Home size={20} color={green} />
                        <Text>Home</Text>
                      </Button>
                    )}
                  </View>
                  <BoardTiles board={board} set={set} onPick={pick} />
                </>
              ) : !original || index === null ? (
                <>
                  <Text className="font-semibold">
                    Choose the item to change.
                  </Text>
                  {draft.map((item, position) => (
                    <Pressable
                      key={position}
                      accessibilityRole="button"
                      accessibilityLabel={`Item ${position + 1} of ${draft.length}, ${item.label}${item.say !== item.label ? `, says ${item.say}` : ""}`}
                      onPress={() => selectItem(position)}
                      className="min-h-14 flex-row items-center gap-3 rounded-xl border border-[#a8b4aa] bg-white p-3 active:opacity-60 web:focus-visible:ring-2 web:focus-visible:ring-emerald-600"
                    >
                      <Text className="font-bold text-[#31513d]">
                        {position + 1}
                      </Text>
                      <ItemDetails item={item} />
                    </Pressable>
                  ))}
                </>
              ) : (
                <>
                  <Text className="font-semibold">
                    Item {index + 1} of {draft.length}
                  </Text>
                  <View className="flex-row items-center gap-3 rounded-xl bg-white p-3">
                    <ItemDetails item={original} />
                  </View>
                  <Button
                    variant="outline"
                    onPress={() =>
                      setPickerPath(
                        set.boards[initialPath[initialPath.length - 1]]
                          ? initialPath
                          : [set.rootBoard],
                      )
                    }
                  >
                    <Grid2X2 size={20} color={green} />
                    <Text>Choose a replacement tile</Text>
                  </Button>
                  {personalWords.myWords.length > 0 && (
                    <Button
                      variant="outline"
                      onPress={() => setPickingPersonal(true)}
                    >
                      <Text>Choose from My words</Text>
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
                    <Keyboard size={20} color={green} />
                    <Text>Type a replacement</Text>
                  </Button>
                  {change.kind === "type" && (
                    <Input
                      autoFocus
                      selectTextOnFocus
                      accessibilityLabel="Replacement text"
                      value={change.text}
                      onChangeText={(text) => setChange({ kind: "type", text })}
                    />
                  )}
                  <Button
                    variant="destructive"
                    accessibilityState={{ selected: change.kind === "remove" }}
                    onPress={() => setChange({ kind: "remove" })}
                  >
                    <Trash2 size={20} color="#9f342c" />
                    <Text>Remove item</Text>
                  </Button>
                  {preview !== draft && (
                    <View className="gap-2 rounded-xl bg-[#e7eee9] p-3">
                      <Text
                        accessibilityLiveRegion="polite"
                        className="font-bold"
                      >
                        {change.kind === "remove"
                          ? `Remove “${original.label}”`
                          : "Replacement"}
                      </Text>
                      {replacement && (
                        <View className="flex-row items-center gap-3">
                          <ItemDetails item={replacement} />
                        </View>
                      )}
                      <Text>
                        {preview.length
                          ? previewText
                          : "The message will be empty."}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </ScrollView>
          )}
          {!board && !pickingPersonal && (
            <View
              className={
                original || overLimit > 0
                  ? "border-t border-[#d8dfd7] p-2"
                  : undefined
              }
            >
              <View accessibilityLiveRegion="polite">
                {overLimit > 0 && (
                  <Text className="pb-2 text-sm text-[#9f342c]">
                    Shorten the message by at least {overLimit}{" "}
                    {overLimit === 1 ? "character" : "characters"} to fit the{" "}
                    {PLAYBACK_CHARACTER_LIMIT.toLocaleString("en-US")}-character
                    playback limit.
                    {canSave ? " You can save this shorter version." : ""}
                  </Text>
                )}
              </View>
              {original && (
                <Button disabled={!canSave} onPress={() => onSave(preview)}>
                  <Check size={20} color="white" />
                  <Text>Save</Text>
                </Button>
              )}
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
