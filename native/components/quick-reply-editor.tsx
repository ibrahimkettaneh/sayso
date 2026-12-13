import { useState } from "react";
import { Switch, View } from "react-native";
import { Button, Input, Text } from "./ui";
import {
  MAX_QUICK_LABEL,
  MAX_QUICK_SPEECH,
  QUICK_SLOTS,
  setQuickReply,
  type QuickOverrides,
} from "../../shared/quick-replies";

export function QuickReplyEditor({
  value,
  onSave,
}: {
  value: QuickOverrides;
  onSave: (next: QuickOverrides) => void;
}) {
  const [slot, setSlot] = useState<(typeof QUICK_SLOTS)[number] | null>(null);
  const [label, setLabel] = useState("");
  const [say, setSay] = useState("");
  const [showOnTap, setShowOnTap] = useState(false);
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="font-semibold text-[#31513d]">
        Quick answers
      </Text>
      <Text className="text-sm text-[#52604e]">
        Choose a button to change its words.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {QUICK_SLOTS.map((item, i) => {
          const reply = value[item.id] ?? item;
          return (
            <Button
              key={item.id}
              variant={slot?.id === item.id ? "secondary" : "outline"}
              accessibilityLabel={`Edit quick answer ${i + 1}, ${reply.label}`}
              accessibilityState={{ selected: slot?.id === item.id }}
              onPress={() => {
                setSlot(item);
                setLabel(reply.label);
                setSay(reply.say);
                setShowOnTap(value[item.id]?.showOnTap === true);
              }}
            >
              <Text>{reply.label}</Text>
            </Button>
          );
        })}
      </View>
      {slot && (
        <View className="gap-2 rounded-xl border border-[#c6d2c3] bg-white p-3">
          <Text>Button label</Text>
          <Input
            accessibilityLabel="Quick answer button label"
            value={label}
            maxLength={MAX_QUICK_LABEL}
            onChangeText={setLabel}
          />
          <Text>Message</Text>
          <Input
            accessibilityLabel="Quick answer message"
            value={say}
            maxLength={MAX_QUICK_SPEECH}
            onChangeText={setSay}
            multiline
          />
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1">Show silently on tap</Text>
            <Switch accessibilityLabel="Show silently on tap" value={showOnTap} onValueChange={setShowOnTap} />
          </View>
          <View className="flex-row flex-wrap gap-2">
            <Button
              disabled={!label.trim() || !say.trim()}
              onPress={() => {
                onSave(
                  setQuickReply(value, slot, {
                    label: label.trim(),
                    say: say.trim(),
                    ...(showOnTap ? { showOnTap: true } : {}),
                  }),
                );
                setSlot(null);
              }}
            >
              <Text>Save answer</Text>
            </Button>
            <Button variant="outline" onPress={() => setSlot(null)}>
              <Text>Cancel</Text>
            </Button>
            {!!value[slot.id] && (
              <Button
                variant="ghost"
                accessibilityLabel={`Restore original answer, ${slot.label}`}
                onPress={() => {
                  setLabel(slot.label);
                  setSay(slot.say);
                  setShowOnTap(false);
                }}
              >
                <Text>Use original</Text>
              </Button>
            )}
          </View>
        </View>
      )}
    </View>
  );
}
