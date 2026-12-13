import React, { useEffect, useRef, useState } from "react";
import { Image, Modal, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowLeft, Star } from "lucide-react-native";
import type { BoardButton, VocabularySet } from "../../shared/data";
import { symbols } from "../symbols";
import { clueTopics } from "../../shared/clues";
import { appendItem, boardItem, messageText } from "../../shared/message";
import type { DraftItem } from "../lib/draft";
import { PLAYBACK_CHARACTER_LIMIT } from "../../shared/draft-editor";
import { BoardTiles } from "./board-tiles";
import { MyWords } from "./my-words";
import { Button, Text } from "./ui";

type Props = {
  set: VocabularySet;
  personalWords: React.ComponentProps<typeof MyWords>["aac"];
  speaking: boolean;
  onSpeak(text: string): void;
  onStop(): void;
  onAdd(items: DraftItem[]): void;
  onClose(): void;
};

export function ClueBuilder({ set, personalWords, speaking, onSpeak, onStop, onAdd, onClose }: Props) {
  const [items, setItems] = useState<DraftItem[]>([]);
  const [path, setPath] = useState<string[]>([]);
  const [personal, setPersonal] = useState(false);
  const [showing, setShowing] = useState(false);
  const spokenHere = useRef(false);
  useEffect(() => () => { if (spokenHere.current) onStop(); }, [onStop]);
  const board = set.boards[path[path.length - 1]];
  const text = messageText(items);

  function select(item: DraftItem) {
    setItems((current) => appendItem(current, item));
    setPath([]);
    setPersonal(false);
  }
  function pick(button: BoardButton) {
    const to = button.load_board?.id;
    if (to === set.rootBoard) return setPath([]);
    if (to) return setPath((current) => [...current, to]);
    select(boardItem(button, false, button.image_id ? symbols[button.image_id] : undefined));
  }
  function back() {
    if (showing) setShowing(false);
    else if (personal) setPersonal(false);
    else if (path.length) setPath(path.slice(0, -1));
    else onClose();
  }

  return (
    <Modal animationType="slide" onRequestClose={back}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f7f8f2" }} accessibilityViewIsModal onAccessibilityEscape={back}>
        <View className="flex-row items-center gap-2 border-b border-[#d8dfd7] bg-white p-2">
          {(personal || board) && !showing && (
            <Button variant="outline" size="icon" accessibilityLabel="Back to previous clue page" onPress={back}>
              <ArrowLeft size={22} color="#214f40" />
            </Button>
          )}
          <Text className="flex-1 text-xl font-bold text-[#214f40]" accessibilityRole="header">
            {showing ? "My clue" : personal ? "My words" : board ? board.name.replace(/^CommuniKate |^Vocal Flair 40 - /, "") : "Give a clue"}
          </Text>
          <Button variant="outline" onPress={showing ? () => setShowing(false) : onClose}>
            <Text>{showing ? "Back to clues" : "Close clues"}</Text>
          </Button>
        </View>

        {showing ? (
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }}>
            <View className="flex-row flex-wrap justify-center gap-3">
              {items.map((item, i) => (
                <View key={i} className="items-center">
                  {item.image !== undefined && <Image accessible={false} source={item.image} resizeMode="contain" style={{ width: 96, height: 96 }} />}
                  <Text className="text-center text-2xl font-bold">{item.label}</Text>
                </View>
              ))}
            </View>
            <Text className="mt-6 text-center text-4xl font-semibold text-black">{text}</Text>
          </ScrollView>
        ) : personal ? (
          <MyWords aac={personalWords} editing={false} onSay={select} />
        ) : board ? (
          <ScrollView contentContainerStyle={{ padding: 4 }}><BoardTiles board={board} set={set} onPick={pick} /></ScrollView>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 12, gap: 10 }}>
            {items.length === 0 ? (
              <Text>Choose a picture that helps describe what you mean.</Text>
            ) : (
              <>
                <View className="flex-row flex-wrap gap-2 rounded-xl border border-[#d8dfd7] bg-white p-2">
                  {items.map((item, i) => (
                    <View key={i} className="items-center">
                      {item.image !== undefined && <Image accessible={false} source={item.image} resizeMode="contain" style={{ width: 48, height: 48 }} />}
                      <Text className="font-semibold">{item.label}</Text>
                    </View>
                  ))}
                </View>
                <View className="flex-row flex-wrap gap-2">
                  <Button onPress={() => { onStop(); setShowing(true); }}><Text>Show clue</Text></Button>
                  <Button variant="outline" disabled={!speaking && text.length > PLAYBACK_CHARACTER_LIMIT}
                    onPress={speaking ? onStop : () => { spokenHere.current = true; onSpeak(text); }}>
                    <Text>{speaking ? "Stop voice" : "Speak clue"}</Text>
                  </Button>
                  <Button variant="outline" onPress={() => onAdd(items)}><Text>Add to message</Text></Button>
                  <Button variant="ghost" onPress={() => setItems(items.slice(0, -1))}><Text>Remove last clue</Text></Button>
                </View>
                {text.length > PLAYBACK_CHARACTER_LIMIT && <Text>Shorten the clue to speak it, or show it in full.</Text>}
              </>
            )}
            <View className="flex-row flex-wrap justify-between gap-y-2">
              {clueTopics(set).map((topic) => (
                <Button key={topic.boardId} variant="outline" style={{ width: "49%", minHeight: 82 }}
                  className="flex-col gap-1" onPress={() => setPath([topic.boardId])}>
                  {topic.imageId && <Image accessible={false} source={symbols[topic.imageId]} resizeMode="contain" style={{ width: 40, height: 40 }} />}
                  <Text>{topic.label}</Text>
                </Button>
              ))}
            </View>
            {personalWords.myWords.length > 0 && (
              <Button variant="outline" onPress={() => setPersonal(true)}>
                <Star size={20} color="#214f40" /><Text>Choose from My words</Text>
              </Button>
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}
