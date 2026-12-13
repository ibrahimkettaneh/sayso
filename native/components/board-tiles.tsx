import { Image, Pressable, ScrollView, View } from "react-native";
import { Folder } from "lucide-react-native";
import type { Board, BoardButton, VocabularySet } from "../../shared/data";
import { symbols } from "../symbols";
import { Text } from "./ui";

/** Keep every tile in its familiar row and column, with room to scroll on a narrow phone. */
export function BoardTiles({
  board,
  set,
  onPick,
}: {
  board: Board;
  set: VocabularySet;
  onPick: (button: BoardButton) => void;
}) {
  const buttons = new Map(board.buttons.map((button) => [button.id, button]));
  return (
    <ScrollView
      horizontal
      nestedScrollEnabled
      contentContainerStyle={{ flexGrow: 1 }}
    >
      <View style={{ minWidth: board.grid.columns * 52, flexGrow: 1 }}>
        {board.grid.order.map((row, rowIndex) => (
          <View key={rowIndex} className="flex-row">
            {row.map((id, column) => {
              const button = id === null ? undefined : buttons.get(id);
              const link = button?.load_board?.id;
              if (!button || button.action || (link && !set.boards[link]))
                return (
                  <View
                    key={column}
                    className="m-0.5 flex-1 border-2 border-transparent p-0.5"
                  />
                );
              const label =
                button.label || button.vocalization || button.character;
              return (
                <Pressable
                  key={column}
                  accessibilityRole="button"
                  accessibilityLabel={
                    link ? `Open ${label}` : `Choose ${label}`
                  }
                  onPress={() => onPick(button)}
                  style={{
                    backgroundColor: button.background_color ?? "white",
                    borderColor: button.border_color ?? "#697669",
                  }}
                  className="m-0.5 min-h-20 flex-1 items-center justify-center gap-1 rounded-lg border-2 p-0.5 active:opacity-60 web:focus-visible:ring-2 web:focus-visible:ring-emerald-600"
                >
                  {!!button.image_id && (
                    <Image
                      accessible={false}
                      source={symbols[button.image_id]}
                      resizeMode="contain"
                      style={{ width: "100%", height: 44 }}
                    />
                  )}
                  {link && <Folder size={16} color="#111" fill="white" />}
                  <Text className="rounded bg-white px-0.5 text-center text-sm font-semibold text-black">
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
