import React, { useMemo, useState } from "react";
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
import { ChevronRight } from "lucide-react-native";
import type { VocabularySet } from "../../shared/data";
import { symbols } from "../symbols";
import {
  buildWordIndex,
  describeWordLocation,
  MAX_QUERY_LENGTH,
  searchWords,
} from "../../shared/word-finder";
import { Button, Input, Text } from "./ui";

type Props = {
  set: VocabularySet;
  onNavigate: (path: string[], buttonId: string) => void;
  onClose: () => void;
  onClue: () => void;
};

export function WordFinder({ set, onNavigate, onClose, onClue }: Props) {
  const [query, setQuery] = useState("");
  const index = useMemo(() => buildWordIndex(set), [set]);
  const { matches, total } = useMemo(
    () => searchWords(index, query),
    [index, query],
  );

  let summary = `Type a word or phrase to find its tile in ${set.name}.`;
  if (query.trim()) {
    if (!total) summary = "No matching tiles. Try another word or spelling.";
    else if (total > matches.length)
      summary = `Showing ${matches.length} of ${total} matches. Type more to narrow the list.`;
    else summary = `${total} matching ${total === 1 ? "tile" : "tiles"}`;
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f7f8f2" }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          className="w-full max-w-xl flex-1 self-center"
        >
          <View className="flex-row items-center gap-2 px-4 py-2">
            <Text
              accessibilityRole="header"
              className="flex-1 text-2xl font-bold text-[#214f40]"
            >
              Find a word
            </Text>
            <Button
              variant="outline"
              accessibilityLabel="Close word finder"
              onPress={onClose}
            >
              <Text>Close</Text>
            </Button>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: 24,
              gap: 10,
            }}
          >
            <Button variant="outline" onPress={onClue}>
              <Text>Give a clue</Text>
            </Button>
            <Input
              accessibilityLabel="Search by tile label or spoken words"
              placeholder="Search words and phrases"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              maxLength={MAX_QUERY_LENGTH}
              value={query}
              onChangeText={setQuery}
            />
            <Text
              accessibilityLiveRegion="polite"
              className="text-sm text-[#31513d]"
            >
              {summary}
            </Text>
            {matches.map((word) => {
              const { path, button } = word;
              const { label, spoken, displayedPath, accessibilityLabel } =
                describeWordLocation(word);
              return (
                <Pressable
                  key={JSON.stringify([path[path.length - 1], button.id])}
                  accessibilityRole="button"
                  accessibilityLabel={accessibilityLabel}
                  onPress={() => onNavigate(path, button.id)}
                  className="min-h-16 flex-row items-center gap-3 rounded-xl border border-[#d8dfd7] bg-white p-3 active:opacity-70 web:focus-visible:ring-2 web:focus-visible:ring-emerald-600"
                >
                  {!!button.image_id && (
                    <Image
                      source={symbols[button.image_id]}
                      accessible={false}
                      resizeMode="contain"
                      style={{ width: 44, height: 44 }}
                    />
                  )}
                  <View className="flex-1 gap-1">
                    <Text className="text-lg font-bold">{label}</Text>
                    {!!spoken && (
                      <Text className="text-sm">Says “{spoken}”</Text>
                    )}
                    <Text className="text-[#31513d]">{displayedPath}</Text>
                  </View>
                  <ChevronRight size={20} color="#214f40" />
                </Pressable>
              );
            })}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
