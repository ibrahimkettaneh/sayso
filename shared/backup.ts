import { sets } from "./data";
import { readVoiceId } from "./device-voices";
import { isPhotoName, MAX_MY_WORDS } from "./model";
import { MAX_QUICK_LABEL, MAX_QUICK_SPEECH, QUICK_SLOTS } from "./quick-replies";
import { readMyBoard, type MyBoard } from "./my-board";
import type { MyWord, Phrase, Settings } from "./types";

const FORMAT = "aac-backup";
const CARD_VERSION = 2;
/** Adds the optional "myBoard" layout. */
const BOARD_VERSION = 3;
const MAX_PHRASES = 300;

/** Bound the UTF-8 JSON and decoded photos so mobile can process a backup in memory. */
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
export const MAX_BACKUP_PHOTO_BYTES = 12 * 1024 * 1024;

const FILE_TOO_LARGE = "The backup exceeds the 32 MiB file limit.";
const BACKUP_KEYS = [
  "format", "version", "settings", "phrases", "myWords", "photos", "myBoard",
];
const SETTING_KEYS = [
  "voice", "deviceVoiceId", "rate", "speakOnTap", "quickReplies", "vocabulary",
] as const;
const QUICK_KEYS = QUICK_SLOTS.map(({ id }) => id);
const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export type BackupSettings = Pick<Settings, (typeof SETTING_KEYS)[number]>;

export type BackupContents = {
  settings: BackupSettings;
  phrases: Phrase[];
  myWords: MyWord[];
  /** Keys are backup references. Allocate fresh local filenames when restoring. */
  photos: Record<string, string>;
  myBoard: MyBoard | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(
  value: unknown,
  keys: readonly string[],
): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).every((key) => keys.includes(key));
}

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

function isPortablePhotoName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    isPhotoName(value) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(value)
  );
}

function readQuickReplies(value: unknown, version: number): Settings["quickReplies"] {
  if (!hasOnlyKeys(value, QUICK_KEYS))
    throw new Error("Invalid backup quick replies.");
  const replies: Settings["quickReplies"] = {};
  for (const { id } of QUICK_SLOTS) {
    if (!Object.prototype.hasOwnProperty.call(value, id)) continue;
    const reply = value[id];
    if (!hasOnlyKeys(reply, version >= CARD_VERSION ? ["label", "say", "showOnTap"] : ["label", "say"]))
      throw new Error("Invalid backup quick reply.");
    const { label, say } = reply;
    if (
      (reply.showOnTap !== undefined && reply.showOnTap !== true) ||
      !isText(label, MAX_QUICK_LABEL) ||
      !label.trim() ||
      !isText(say, MAX_QUICK_SPEECH) ||
      !say.trim()
    )
      throw new Error("Invalid backup quick reply.");
    replies[id] = { label, say, ...(reply.showOnTap ? { showOnTap: true } : {}) };
  }
  return replies;
}

function readSettings(value: unknown, version: number): BackupSettings {
  if (!hasOnlyKeys(value, SETTING_KEYS))
    throw new Error("Invalid backup settings.");
  const { voice, deviceVoiceId, rate, speakOnTap, vocabulary, quickReplies } = value;
  const voiceId = readVoiceId(deviceVoiceId);
  if (
    (voice !== "device" && voice !== "drama") ||
    (deviceVoiceId !== undefined && voiceId === undefined) ||
    typeof rate !== "number" ||
    !(rate >= 0.5 && rate <= 2) ||
    typeof speakOnTap !== "boolean" ||
    !isText(vocabulary, 64) ||
    !Object.prototype.hasOwnProperty.call(sets, vocabulary)
  )
    throw new Error("Invalid backup settings.");
  // An absent voice ID represents the system default and clears an existing override.
  return {
    voice,
    deviceVoiceId: voiceId,
    rate,
    speakOnTap,
    vocabulary,
    quickReplies: readQuickReplies(quickReplies, version),
  };
}

function readPhrases(value: unknown): Phrase[] {
  if (!Array.isArray(value) || value.length > MAX_PHRASES)
    throw new Error("Invalid backup phrases.");
  const ids = new Set<string>();
  const phrases: Phrase[] = [];
  for (const phrase of value) {
    if (!hasOnlyKeys(phrase, ["id", "text", "category"]))
      throw new Error("Invalid backup phrase.");
    const { id, text, category } = phrase;
    if (
      !isText(id, 100) ||
      !id ||
      !isText(text, 2000) ||
      !text.trim() ||
      !isText(category, 80)
    )
      throw new Error("Invalid backup phrase.");
    if (ids.has(id)) throw new Error("Backup phrases have duplicate IDs.");
    ids.add(id);
    phrases.push({ id, text, category });
  }
  return phrases;
}

function readMyWords(value: unknown): MyWord[] {
  if (!Array.isArray(value) || value.length > MAX_MY_WORDS)
    throw new Error("Invalid backup personal words.");
  const ids = new Set<string>();
  const slots = new Set<number>();
  const words: MyWord[] = [];
  for (const item of value) {
    if (!hasOnlyKeys(item, ["id", "slot", "label", "say", "photo"]))
      throw new Error("Invalid backup personal word.");
    const { id, slot, label, say, photo } = item;
    if (
      !isText(id, 100) ||
      !id ||
      typeof slot !== "number" ||
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= MAX_MY_WORDS ||
      !isText(label, 100) ||
      !label.trim() ||
      (say !== undefined && !isText(say, 2000)) ||
      (photo !== undefined && !isPortablePhotoName(photo))
    )
      throw new Error("Invalid backup personal word.");
    if (ids.has(id) || slots.has(slot))
      throw new Error("Backup personal words have duplicate IDs or slots.");
    ids.add(id);
    slots.add(slot);
    words.push({
      id,
      slot,
      label,
      ...(say !== undefined && { say }),
      ...(photo !== undefined && { photo }),
    });
  }
  return words;
}

function readPhoto(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length % 4 !== 0) {
    throw new Error("Invalid backup photo base64.");
  }
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  if (value.length / 4 * 3 - padding > MAX_BACKUP_PHOTO_BYTES) {
    throw new Error("A backup photo exceeds the 12 MiB photo limit.");
  }
  const lastSextet = BASE64_ALPHABET.indexOf(value[value.length - padding - 1] ?? "\0");
  const paddingMask = (1 << (2 * padding)) - 1;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || (lastSextet & paddingMask) !== 0) {
    throw new Error("Invalid backup photo base64.");
  }
  return value;
}

function readPhotos(value: unknown, myWords: MyWord[]): Record<string, string> {
  if (!isRecord(value)) throw new Error("Invalid backup photos.");
  const missing = new Set(
    myWords.flatMap(({ photo }) => (photo === undefined ? [] : [photo])),
  );
  const photos: Record<string, string> = {};
  let encodedSize = 0;
  for (const name of Object.keys(value)) {
    if (!isPortablePhotoName(name))
      throw new Error("Invalid backup photo filename.");
    if (!missing.delete(name))
      throw new Error("The backup contains an unreferenced photo.");
    const photo = readPhoto(value[name]);
    encodedSize += photo.length;
    if (encodedSize > MAX_BACKUP_BYTES) throw new Error(FILE_TOO_LARGE);
    photos[name] = photo;
  }
  if (missing.size) throw new Error("The backup is missing a referenced photo.");
  return photos;
}

function readContents(data: Record<string, unknown>, version: number): BackupContents {
  const settings = readSettings(data.settings, version);
  const phrases = readPhrases(data.phrases);
  const myWords = readMyWords(data.myWords);
  const photos = readPhotos(data.photos, myWords);
  if (data.myBoard !== undefined && version < BOARD_VERSION)
    throw new Error("Invalid AAC backup.");
  let myBoard: MyBoard | null;
  try {
    myBoard = readMyBoard(data.myBoard);
  } catch {
    throw new Error("Invalid backup My board.");
  }
  return { settings, phrases, myWords, photos, myBoard };
}

function checkSize(raw: string) {
  if (raw.length > MAX_BACKUP_BYTES) throw new Error(FILE_TOO_LARGE);
  // Each UTF-16 code unit contributes at most three UTF-8 bytes.
  if (raw.length * 3 <= MAX_BACKUP_BYTES) return;
  let bytes = 0;
  for (let i = 0; i < raw.length; i++) {
    const code = raw.codePointAt(i)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (bytes > MAX_BACKUP_BYTES) throw new Error(FILE_TOO_LARGE);
    if (code >= 0x10000) i++;
  }
}

/** Scan valid JSON for duplicate keys that JSON.parse would silently overwrite. */
function checkDuplicateKeys(raw: string) {
  const scopes: Set<string>[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "{") scopes.push(new Set());
    else if (raw[i] === "}") scopes.pop();
    else if (raw[i] === '"') {
      const start = i;
      while (true) {
        i = raw.indexOf('"', i + 1);
        let before = i;
        while (raw[before - 1] === "\\") before--;
        if ((i - before) % 2 === 0) break;
      }
      let next = i + 1;
      while (
        raw[next] === " " || raw[next] === "\t" ||
        raw[next] === "\n" || raw[next] === "\r"
      ) next++;
      if (raw[next] === ":") {
        const key: string = JSON.parse(raw.slice(start, i + 1));
        const scope = scopes.at(-1);
        if (!scope || scope.has(key)) throw new Error("The backup contains duplicate JSON keys.");
        scope.add(key);
      }
    }
  }
}

export function makeBackup(
  settings: Settings,
  phrases: readonly Phrase[],
  myWords: readonly MyWord[],
  photos: Readonly<Record<string, string>>,
  myBoard: MyBoard | null = null,
): string {
  const { voice, deviceVoiceId, rate, speakOnTap, quickReplies, vocabulary } = settings;
  // Retain compatibility with older readers when no silent card needs storing.
  const version = myBoard
    ? BOARD_VERSION
    : Object.values(quickReplies).some((reply) => reply?.showOnTap) ? CARD_VERSION : 1;
  const contents = readContents({
    settings: { voice, deviceVoiceId, rate, speakOnTap, quickReplies, vocabulary },
    phrases,
    myWords,
    photos,
    ...(myBoard ? { myBoard } : {}),
  }, version);
  const { myBoard: board, ...rest } = contents;
  const raw = JSON.stringify({ format: FORMAT, version, ...rest, ...(board ? { myBoard: board } : {}) });
  checkSize(raw);
  return raw;
}

export function readBackup(raw: string): BackupContents {
  if (typeof raw !== "string") throw new Error("The backup must be a JSON file.");
  checkSize(raw);
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("The backup is not valid JSON.");
  }
  if (!hasOnlyKeys(data, BACKUP_KEYS) || data.format !== FORMAT)
    throw new Error("Invalid AAC backup.");
  if (data.version !== 1 && data.version !== CARD_VERSION && data.version !== BOARD_VERSION) throw new Error("Unsupported AAC backup version.");
  const contents = readContents(data, data.version);
  checkDuplicateKeys(raw);
  return contents;
}
