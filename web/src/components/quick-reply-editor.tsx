import { useState } from "react";
import {
  MAX_QUICK_LABEL,
  MAX_QUICK_SPEECH,
  QUICK_SLOTS,
  setQuickReply,
  type QuickOverrides,
} from "../../../shared/quick-replies";
import { Button, Input, Switch, TextArea } from "../ui";

export function QuickReplyEditor({
  value,
  onSave,
}: {
  value: QuickOverrides;
  onSave(next: QuickOverrides): void;
}) {
  const [slot, setSlot] = useState<(typeof QUICK_SLOTS)[number] | null>(null);
  const [label, setLabel] = useState("");
  const [say, setSay] = useState("");
  const [showOnTap, setShowOnTap] = useState(false);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-semibold text-[#31513d]">Quick answers</h3>
      <p className="text-sm text-[#52604e]">
        Choose a button to change its words.
      </p>
      <div className="flex flex-wrap gap-2">
        {QUICK_SLOTS.map((item, i) => {
          const reply = value[item.id] ?? item;
          return (
            <Button
              key={item.id}
              variant={slot?.id === item.id ? "secondary" : "outline"}
              aria-label={`Edit quick answer ${i + 1}, ${reply.label}`}
              aria-pressed={slot?.id === item.id}
              onPress={() => {
                setSlot(item);
                setLabel(reply.label);
                setSay(reply.say);
                setShowOnTap(value[item.id]?.showOnTap === true);
              }}
            >
              {reply.label}
            </Button>
          );
        })}
      </div>
      {slot && (
        <div className="flex flex-col gap-2 rounded-xl border border-[#c6d2c3] bg-white p-3">
          <span>Button label</span>
          <Input
            label="Quick answer button label"
            value={label}
            maxLength={MAX_QUICK_LABEL}
            onText={setLabel}
          />
          <span>Message</span>
          <TextArea
            label="Quick answer message"
            value={say}
            maxLength={MAX_QUICK_SPEECH}
            onText={setSay}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="flex-1">Show silently on tap</span>
            <Switch
              label="Show silently on tap"
              checked={showOnTap}
              onChange={setShowOnTap}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!label.trim() || !say.trim()}
              onPress={() => {
                onSave(
                  setQuickReply(value, slot, {
                    label: label.trim(),
                    say: say.trim(),
                    ...(showOnTap ? { showOnTap: true as const } : {}),
                  }),
                );
                setSlot(null);
              }}
            >
              Save answer
            </Button>
            <Button variant="outline" onPress={() => setSlot(null)}>
              Cancel
            </Button>
            {!!value[slot.id] && (
              <Button
                variant="ghost"
                aria-label={`Restore original answer, ${slot.label}`}
                onPress={() => {
                  setLabel(slot.label);
                  setSay(slot.say);
                  setShowOnTap(false);
                }}
              >
                Use original
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
