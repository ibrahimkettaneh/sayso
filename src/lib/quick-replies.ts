/** Slot order belongs to the communicator. Editing a reply never moves a tile. */
export const QUICK_SLOTS = [
  { id: "yes", label: "Yes", say: "Yes.", bg: "#d6efcf" },
  { id: "no", label: "No", say: "No.", bg: "#f7d6d2" },
  { id: "maybe", label: "Maybe", say: "Maybe.", bg: "#fff" },
  { id: "unsure", label: "I don't know", say: "I don't know.", bg: "#fff" },
  {
    id: "wait",
    label: "Wait",
    say: "Please wait, I'm answering.",
    bg: "#fff2c4",
  },
] as const;

type Slot = (typeof QUICK_SLOTS)[number];
export type QuickReply = { label: string; say: string; showOnTap?: true };
export type QuickOverrides = Partial<Record<Slot["id"], QuickReply>>;
export const MAX_QUICK_LABEL = 24;
export const MAX_QUICK_SPEECH = 240;

export function readQuickOverrides(value: unknown): QuickOverrides {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Saved quick answers could not be read.");
  const result: QuickOverrides = {};
  for (const slot of QUICK_SLOTS) {
    const reply: unknown = (value as Record<string, unknown>)[slot.id];
    if (reply === undefined) continue;
    if (
      !reply ||
      typeof reply !== "object" ||
      !("label" in reply) ||
      !("say" in reply) ||
      typeof reply.label !== "string" ||
      typeof reply.say !== "string" ||
      ("showOnTap" in reply && reply.showOnTap !== true) ||
      !reply.label.trim() ||
      !reply.say.trim() ||
      reply.label.length > MAX_QUICK_LABEL ||
      reply.say.length > MAX_QUICK_SPEECH
    )
      throw new Error("Saved quick answer could not be read.");
    result[slot.id] = { label: reply.label.trim(), say: reply.say.trim(), ...("showOnTap" in reply && reply.showOnTap ? { showOnTap: true as const } : {}) };
  }
  return result;
}

export function setQuickReply(
  current: QuickOverrides,
  slot: Slot,
  reply?: QuickReply,
): QuickOverrides {
  const next = { ...current };
  if (!reply || (reply.label === slot.label && reply.say === slot.say && !reply.showOnTap))
    delete next[slot.id];
  else next[slot.id] = reply;
  return next;
}
