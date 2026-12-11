import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readSaved, serializeSaved } from "./model";
import { QUICK_SLOTS, setQuickReply } from "./quick-replies";

test("existing communicators keep their phrases and all five original quick answers on upgrade", () => {
  const intro = {
    id: "intro",
    text: "My own introduction",
    category: "Everyday",
  };
  const restored = readSaved(
    JSON.stringify({ settings: {}, phrases: [intro] }),
  );
  assert.deepEqual(restored.phrases, [intro]);
  assert.deepEqual(restored.settings.quickReplies, {});
  assert.deepEqual(
    QUICK_SLOTS.map((s) => s.label),
    ["Yes", "No", "Maybe", "I don't know", "Wait"],
  );
});

test("changing and restoring one slot preserves the others over a restart", () => {
  const { settings } = readSaved('{"phrases":[]}');
  const [yes, , maybe] = QUICK_SLOTS;
  const personalized = setQuickReply(
    setQuickReply({}, yes, { label: "Yep", say: "Yep!" }),
    maybe,
    { label: "Hold on", say: "I have more to say." },
  );
  const restored = readSaved(
    serializeSaved({ ...settings, quickReplies: personalized }, []),
  );
  assert.deepEqual(restored.settings.quickReplies, personalized);
  assert.deepEqual(setQuickReply(personalized, maybe, maybe), {
    yes: personalized.yes,
  });
});

test("damaged custom speech isn't silently overwritten", () => {
  assert.throws(
    () =>
      readSaved(
        JSON.stringify({
          phrases: [],
          settings: {
            quickReplies: { wait: { label: "Wait", say: "" } },
          },
        }),
      ),
    /quick answer/,
  );
});

test("unchanged Wait wording can still be explicitly configured to show silently", () => {
  const slot = QUICK_SLOTS[4];
  const reply = { label: slot.label, say: slot.say, showOnTap: true as const };
  assert.deepEqual(setQuickReply({}, slot, reply), { wait: reply });
  assert.deepEqual(setQuickReply({ wait: reply }, slot, slot), {});
});
