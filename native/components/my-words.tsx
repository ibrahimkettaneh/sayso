import React, { useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Pencil,
  Sparkles,
  Plus,
  Trash2,
  X,
} from "lucide-react-native";
import { Button, Card, Input, Text, cn } from "./ui";
import { myWordImage, type useAAC } from "../lib/use-aac";
import {
  MAX_MY_WORDS,
  MY_WORD_COLUMNS,
  MY_WORDS_PER_PAGE,
  myWordLayout,
  myWordPageRows,
} from "../../shared/model";
import type { MyWord } from "../../shared/types";

const green = "#214f40";

type Draft = {
  id?: string;
  moveTo?: number;
  label: string;
  say: string;
  /** Saved photo name, or a just-picked file:// URI. */
  photo?: string;
  error?: string;
  confirmDelete?: boolean;
};
const source = (photo: string) =>
  photo.includes("/") ? { uri: photo } : myWordImage(photo);

export function MyWords({
  aac,
  onSay,
  editing,
  makePicture,
}: {
  aac: Pick<
    ReturnType<typeof useAAC>,
    "myWords" | "addMyWord" | "updateMyWord" | "deleteMyWord"
  >;
  onSay(item: { label: string; say: string; image?: { uri: string } }): void;
  editing: boolean;
  /** Present only when the cloud is switched on: draws a picture for a label. */
  makePicture?(label: string): Promise<string>;
}) {
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const { width, height } = useWindowDimensions();
  const tablet = Math.min(width, height) >= 600;
  const words = aac.myWords;
  const { slots, addSlot, pages } = myWordLayout(words, editing);
  const current = Math.min(page, pages - 1);
  const original = draft?.id ? words.find((w) => w.id === draft.id) : undefined;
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
    setDraft((d) => (d ? { ...d, error: undefined, ...partial } : d));

  async function pickPhoto() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "images",
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled) update({ photo: result.assets[0].uri });
    } catch {
      update({ error: "Photos could not be opened." });
    }
  }
  async function drawPicture() {
    if (!draft?.label.trim() || !makePicture || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      update({ photo: await makePicture(draft.label.trim()) });
    } catch (e) {
      update({
        error: e instanceof Error ? e.message : "The picture could not be made.",
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (!draft || saving.current) return;
    saving.current = true;
    setBusy(true);
    const input = { label: draft.label, say: draft.say, photo: draft.photo };
    try {
      if (draft.id) {
        await aac.updateMyWord(draft.id, input, draft.moveTo);
        if (destination !== undefined)
          setPage(Math.floor(destination / MY_WORDS_PER_PAGE));
      } else {
        const slot = await aac.addMyWord(input);
        setPage(Math.floor(slot / MY_WORDS_PER_PAGE));
      }
      setDraft(null);
    } catch (e) {
      update({
        error: e instanceof Error ? e.message : "This word could not be saved.",
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (!words.length && !editing && !draft)
    return (
      <View className="flex-1 items-center justify-center gap-5 p-6">
        <Text className="max-w-md text-center text-lg leading-7 text-[#31513d]">
          Add the words that matter most: names of people, places, foods, shows
          and pets. Each one becomes a tile, with a photo if you like.
        </Text>
        <Button size="lg" onPress={() => edit()}>
          <Plus size={22} color="white" />
          <Text>Add a word</Text>
        </Button>
      </View>
    );

  return (
    <View className="flex-1">
      {/* Keep the same five rows, with full-size targets even on a short screen. */}
      <ScrollView
        key={current}
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1, padding: 2 }}
      >
        {myWordPageRows(current).map((row, r) => (
          <View key={r} className="flex-1 flex-row" style={{ minHeight: 52 }}>
            {row.map((i) => {
              const word = slots[i];
              if (editing && i === addSlot)
                return (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    accessibilityLabel="Add a word"
                    onPress={() => edit()}
                    className="m-0.5 flex-1 items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#214f40] bg-[#f0f3eb] p-1 active:opacity-50"
                  >
                    <Plus size={tablet ? 36 : 28} color={green} />
                    <Text className="text-center text-sm font-semibold text-[#214f40]">
                      Add a word
                    </Text>
                  </Pressable>
                );
              if (!word)
                return (
                  <View
                    key={i}
                    className="m-0.5 flex-1 border-2 border-transparent p-1"
                  />
                );
              return (
                <Pressable
                  key={word.id}
                  accessibilityRole="button"
                  accessibilityLabel={
                    editing ? `Change ${word.label}` : word.label
                  }
                  onPress={() =>
                    editing
                      ? edit(word)
                      : onSay({
                          label: word.label,
                          say: word.say ?? word.label,
                          image: word.photo
                            ? myWordImage(word.photo)
                            : undefined,
                        })
                  }
                  className={cn(
                    "m-0.5 flex-1 items-center justify-center overflow-hidden rounded-xl border-2 border-[#444] bg-white p-1 active:opacity-50 web:focus-visible:ring-2 web:focus-visible:ring-emerald-600",
                    editing && "border-dashed border-[#214f40]",
                  )}
                >
                  {!!word.photo && (
                    <Image
                      source={myWordImage(word.photo)}
                      resizeMode="cover"
                      className="rounded-lg"
                      style={{ flex: 1, width: "100%" }}
                    />
                  )}
                  <Text
                    numberOfLines={word.photo ? 2 : 4}
                    adjustsFontSizeToFit
                    minimumFontScale={0.6}
                    className={cn(
                      "text-center font-semibold text-black",
                      word.photo
                        ? tablet
                          ? "text-lg leading-6"
                          : "text-sm leading-4"
                        : tablet
                          ? "text-3xl"
                          : "text-xl",
                    )}
                  >
                    {word.label}
                  </Text>
                  {editing && (
                    <View className="absolute right-1 top-1 rounded-full bg-white p-1">
                      <Pencil size={14} color={green} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      {pages > 1 && (
        <View className="flex-row items-center gap-2 border-t border-[#d8dfd7] bg-[#f0f3eb] p-1">
          <Button
            variant="outline"
            className="min-h-14 flex-1"
            disabled={current === 0}
            accessibilityLabel="Previous page"
            onPress={() => setPage(current - 1)}
          >
            <ChevronLeft size={28} color={green} />
            <Text>Prev</Text>
          </Button>
          <Text className="px-2 text-sm font-semibold text-[#31513d]">
            {current + 1} / {pages}
          </Text>
          <Button
            variant="outline"
            className="min-h-14 flex-1"
            disabled={current === pages - 1}
            accessibilityLabel="Next page"
            onPress={() => setPage(current + 1)}
          >
            <Text>Next</Text>
            <ChevronRight size={28} color={green} />
          </Button>
        </View>
      )}

      <Modal
        visible={!!draft}
        animationType="fade"
        transparent
        onRequestClose={() => {
          if (!saving.current) setDraft(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1 items-center justify-center bg-black/35 px-5"
        >
          <Card className="max-h-[92%] w-full max-w-lg p-0">
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 24, gap: 16 }}
            >
              <View className="flex-row items-center justify-between">
                <Text
                  accessibilityRole="header"
                  className="flex-1 pr-2 text-xl font-bold text-[#214f40]"
                >
                  {draft?.id ? "Change this word" : "New word"}
                </Text>
                <Button
                  variant="ghost"
                  size="icon"
                  accessibilityLabel="Close"
                  disabled={busy}
                  onPress={() => setDraft(null)}
                >
                  <X size={20} color={green} />
                </Button>
              </View>
              <View className="gap-1">
                <Text className="font-semibold text-[#31513d]">
                  On the tile
                </Text>
                <Input
                  autoFocus={!draft?.id}
                  editable={!busy}
                  accessibilityLabel="Word on the tile"
                  placeholder="Amira, Grandma's house, pizza..."
                  maxLength={100}
                  value={draft?.label ?? ""}
                  onChangeText={(label) => update({ label })}
                />
              </View>
              <View className="gap-1">
                <Text className="font-semibold text-[#31513d]">
                  Say instead (optional)
                </Text>
                <Input
                  accessibilityLabel="Say instead"
                  editable={!busy}
                  placeholder="My sister Amira"
                  maxLength={2000}
                  value={draft?.say ?? ""}
                  onChangeText={(say) => update({ say })}
                />
              </View>
              {(
                <View className="flex-row items-center gap-3">
                  {draft?.photo ? (
                    <Image
                      source={source(draft.photo)}
                      accessibilityLabel="Chosen photo"
                      className="rounded-xl"
                      style={{ width: 88, height: 88 }}
                    />
                  ) : (
                    <View className="h-[88px] w-[88px] items-center justify-center rounded-xl border-2 border-dashed border-[#d8dfd7]">
                      <Text className="text-xs text-[#65705f]">No photo</Text>
                    </View>
                  )}
                  <View className="flex-1 gap-2">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onPress={() => void pickPhoto()}
                    >
                      <ImagePlus size={18} color={green} />
                      <Text>
                        {draft?.photo ? "Change photo" : "Choose photo"}
                      </Text>
                    </Button>
                    {!!makePicture && (
                      <Button
                        variant="outline"
                        disabled={busy || !draft?.label.trim()}
                        accessibilityHint="Sends only the word on the tile to your server, which draws a picture for it"
                        onPress={() => void drawPicture()}
                      >
                        <Sparkles size={18} color={green} />
                        <Text>{busy ? "Drawing…" : "Make a picture"}</Text>
                      </Button>
                    )}
                    {!!draft?.photo && (
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onPress={() => update({ photo: undefined })}
                      >
                        <X size={18} color={green} />
                        <Text>Remove photo</Text>
                      </Button>
                    )}
                  </View>
                </View>
              )}
              {original && destination !== undefined && (
                <View className="gap-2">
                  <Text className="font-semibold text-[#31513d]">
                    Page {Math.floor(destination / MY_WORDS_PER_PAGE) + 1}, row{" "}
                    {Math.floor(
                      (destination % MY_WORDS_PER_PAGE) / MY_WORD_COLUMNS,
                    ) + 1}
                    , column {(destination % MY_WORD_COLUMNS) + 1}
                  </Text>
                  <View className="flex-row items-center gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      disabled={busy || destination === 0}
                      accessibilityLabel="Choose the previous tile position"
                      onPress={() => update({ moveTo: destination - 1 })}
                    >
                      <ArrowLeft size={18} color={green} />
                      <Text>Earlier</Text>
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1"
                      disabled={busy || destination === MAX_MY_WORDS - 1}
                      accessibilityLabel="Choose the next tile position"
                      onPress={() => update({ moveTo: destination + 1 })}
                    >
                      <Text>Later</Text>
                      <ArrowRight size={18} color={green} />
                    </Button>
                  </View>
                  {destination !== original.slot && (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="text-sm text-[#31513d]"
                    >
                      {swap
                        ? `Save to swap places with ${swap.label}.`
                        : "Save to move to this empty position."}
                    </Text>
                  )}
                </View>
              )}
              {!!draft?.error && (
                <Text
                  accessibilityRole="alert"
                  className="text-sm text-red-800"
                >
                  {draft.error}
                </Text>
              )}
              <Button
                disabled={busy || !draft?.label.trim()}
                onPress={() => void save()}
              >
                <Check size={18} color="white" />
                <Text>Save</Text>
              </Button>
              {!!draft?.id && (
                <Button
                  variant="destructive"
                  disabled={busy}
                  onPress={() => {
                    if (!draft.confirmDelete)
                      return update({ confirmDelete: true });
                    aac.deleteMyWord(draft.id!);
                    setDraft(null);
                  }}
                >
                  <Trash2 size={18} color="#9f342c" />
                  <Text>
                    {draft.confirmDelete
                      ? "Tap again to delete"
                      : "Delete word"}
                  </Text>
                </Button>
              )}
            </ScrollView>
          </Card>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
