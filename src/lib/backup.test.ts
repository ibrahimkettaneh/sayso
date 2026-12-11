import assert from "node:assert/strict";
import { test } from "node:test";
import {
  makeBackup,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_PHOTO_BYTES,
  readBackup,
} from "./backup";
import { DEFAULT_SETTINGS, MAX_MY_WORDS, readSaved, serializeSaved } from "./model";
import { MAX_QUICK_LABEL, MAX_QUICK_SPEECH } from "./quick-replies";
import type { MyWord, Phrase, Settings } from "./types";

const empty = makeBackup(DEFAULT_SETTINGS, [], [], {});
const { settings: defaultPreferences } = readBackup(empty);
const phrase = { id: "intro", text: "My own introduction", category: "Everyday" };
const word = { id: "person", slot: 34, label: "Éloïse", say: "ay-lo-eez" };
const photoWord = { ...word, photo: "family_1.JPEG" };
const photo = { [photoWord.photo]: "AQI=" };

function backupWith(fields: Record<string, unknown>) {
  return JSON.stringify({ ...JSON.parse(empty), ...fields });
}

test("round trips editable data with shared photos and excludes private app state", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    serverUrl: "https://private.example",
    accessToken: "private-token",
    cloudConsent: true,
    voice: "drama",
    deviceVoiceId: "com.apple.voice.compact.fr-FR.Thomas",
    rate: 1.5,
    speakOnTap: false,
    vocabulary: "vocalflair40",
    quickReplies: {
      maybe: { label: "Peut-être", say: "J’y réfléchis." },
      wait: { label: "One moment", say: "Hold on, please." },
    },
    draft: "private-draft",
    history: ["private-message"],
  } satisfies Settings & { draft: string; history: string[] };
  const phrases = [
    { ...phrase, text: '  "Wait {here}" \\ 💬\nI have more to say.  ' },
    { id: "second", text: "À bientôt.", category: "" },
  ];
  const myWords = [
    { ...photoWord, slot: MAX_MY_WORDS - 1 },
    { ...photoWord, id: "second", slot: 0, label: "La famille", say: undefined },
    { id: "other", slot: 60, label: "Another tile", say: "" },
  ];
  const raw = makeBackup(settings, phrases, myWords, photo);
  const parsed = JSON.parse(raw);
  assert.deepEqual(Object.keys(parsed.photos), [photoWord.photo]);
  assert.equal(parsed.format, "aac-backup");
  assert.equal(parsed.version, 1);
  for (const excluded of [
    "serverUrl", "accessToken", "cloudConsent", "draft", "history",
    "private.example", "private-token", "private-draft", "private-message",
  ]) {
    assert.ok(!raw.includes(excluded), excluded);
  }
  const restored = readBackup(JSON.stringify(parsed, null, 2));
  const expectedWords = [
    myWords[0],
    { id: "second", slot: 0, label: "La famille", photo: photoWord.photo },
    myWords[2],
  ];
  assert.deepEqual(restored, {
    myBoard: null,
    settings: {
      voice: settings.voice,
      deviceVoiceId: settings.deviceVoiceId,
      rate: settings.rate,
      speakOnTap: settings.speakOnTap,
      vocabulary: settings.vocabulary,
      quickReplies: settings.quickReplies,
    },
    phrases,
    myWords: expectedWords,
    photos: photo,
  });
  const saved = readSaved(serializeSaved(
    { ...DEFAULT_SETTINGS, ...restored.settings },
    restored.phrases,
    restored.myWords,
  ));
  assert.deepEqual(saved.phrases, phrases);
  assert.deepEqual(saved.myWords, expectedWords);
  assert.deepEqual(saved.settings.quickReplies, settings.quickReplies);
});

test("an empty backup clears personalization and the selected device voice", () => {
  const restored = readBackup(empty);
  assert.deepEqual(restored.phrases, []);
  assert.deepEqual(restored.myWords, []);
  assert.deepEqual(restored.photos, {});
  assert.deepEqual(restored.settings.quickReplies, {});
  const current = {
    ...DEFAULT_SETTINGS,
    deviceVoiceId: "old-id",
    accessToken: "keep-token",
  };
  const updated = { ...current, ...restored.settings };
  assert.equal(updated.deviceVoiceId, undefined);
  assert.equal(updated.accessToken, "keep-token");
});

test("accepts exact app field and collection limits", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    deviceVoiceId: "v".repeat(512),
    rate: 0.5,
    quickReplies: {
      yes: { label: "l".repeat(MAX_QUICK_LABEL), say: "s".repeat(MAX_QUICK_SPEECH) },
    },
  };
  const phrases: Phrase[] = Array.from({ length: 300 }, (_, i) => ({
    id: String(i).padStart(100, "p"),
    text: "界".repeat(2000),
    category: "c".repeat(80),
  }));
  const words: MyWord[] = Array.from({ length: MAX_MY_WORDS }, (_, slot) => ({
    id: String(slot).padStart(100, "w"),
    slot,
    label: "l".repeat(100),
    say: "s".repeat(2000),
  }));
  const restored = readBackup(makeBackup(settings, phrases, words, {}));
  assert.deepEqual(restored.phrases, phrases);
  assert.deepEqual(restored.myWords, words);
  assert.deepEqual(restored.settings.quickReplies, settings.quickReplies);
  assert.equal(restored.settings.deviceVoiceId, settings.deviceVoiceId);
  assert.equal(restored.settings.rate, 0.5);
  assert.equal(readBackup(makeBackup({ ...settings, rate: 2 }, [], [], {})).settings.rate, 2);
});

test("rejects malformed, incomplete, foreign, or ambiguous JSON envelopes", () => {
  for (const raw of ["{", "null", "[]", '{"version":1}', empty.replace('"photos":{}', '"photos":null')]) {
    assert.throws(() => readBackup(raw));
  }
  assert.throws(() => readBackup(backupWith({ version: 4 })), /version/);
  for (const field of ["draft", "history", "accessToken"]) {
    assert.throws(() => readBackup(backupWith({ [field]: "unexpected" })), /Invalid AAC backup/);
  }
  assert.throws(
    () => readBackup(empty.replace('"version":1', '"version":7,"vers\\u0069on":1')),
    /duplicate JSON keys/,
  );
  const withPhoto = makeBackup(DEFAULT_SETTINGS, [], [photoWord], photo);
  assert.throws(
    () => readBackup(withPhoto.replace('"AQI="', '"AAAA","family_1.JPEG":"AQI="')),
    /duplicate JSON keys/,
  );
});

test("rejects preference values the app would drop, replace, or truncate", () => {
  const badSettings = [
    { voice: "other" }, { voice: undefined },
    { deviceVoiceId: " " }, { deviceVoiceId: null }, { deviceVoiceId: "v".repeat(513) },
    { rate: 0.49 }, { rate: 2.01 }, { rate: "1" }, { rate: undefined },
    { speakOnTap: 0 }, { speakOnTap: undefined },
    { vocabulary: "future-board" }, { vocabulary: "constructor" },
    { quickReplies: [] }, { quickReplies: undefined },
    { quickReplies: { later: { label: "Later", say: "Speak later." } } },
    { quickReplies: { no: null } },
    { quickReplies: { no: { label: "", say: "No." } } },
    { quickReplies: { no: { label: "No", say: " " } } },
    { quickReplies: { no: { label: "l".repeat(MAX_QUICK_LABEL + 1), say: "No." } } },
    { quickReplies: { no: { label: "No", say: "s".repeat(MAX_QUICK_SPEECH + 1) } } },
    { quickReplies: { no: { label: "No", say: "No.", color: "red" } } },
    { serverUrl: "" }, { cloudConsent: false }, { accessToken: "" },
  ];
  for (const patch of badSettings) {
    const raw = backupWith({ settings: { ...defaultPreferences, ...patch } });
    assert.throws(() => readBackup(raw), /backup (settings|quick repl)/, raw);
  }
});

test("rejects invalid phrases without silently dropping or rewriting them", () => {
  for (const patch of [
    { id: "" }, { id: "i".repeat(101) }, { text: " " }, { text: "p".repeat(2001) },
    { category: "c".repeat(81) }, { category: undefined }, { private: true },
  ]) {
    assert.throws(() => readBackup(backupWith({ phrases: [{ ...phrase, ...patch }] })), /phrase/);
  }
  assert.throws(
    () => readBackup(backupWith({ phrases: [phrase, { ...phrase, text: "Different text" }] })),
    /duplicate IDs/,
  );
  assert.throws(
    () => readBackup(backupWith({ phrases: Array(301).fill(phrase) })),
    /invalid backup phrases/i,
  );
});

test("rejects damaged personal words and never guesses IDs or slots", () => {
  for (const patch of [
    { id: "" }, { id: "i".repeat(101) }, { slot: -1 }, { slot: 1.5 },
    { slot: "5" }, { slot: MAX_MY_WORDS }, { slot: undefined }, { label: " " },
    { label: "l".repeat(101) }, { say: "s".repeat(2001) }, { say: null },
    { photo: null }, { color: "red" },
  ]) {
    assert.throws(() => readBackup(backupWith({ myWords: [{ ...word, ...patch }] })), /personal word/);
  }
  for (const other of [{ ...word, slot: 35 }, { ...word, id: "other" }]) {
    assert.throws(
      () => readBackup(backupWith({ myWords: [word, other] })),
      /duplicate IDs or slots/,
    );
  }
  assert.throws(
    () => readBackup(backupWith({ myWords: Array(MAX_MY_WORDS + 1).fill(word) })),
    /invalid backup personal words/i,
  );
});

test("requires every photo to use a portable name and have a matching word", () => {
  for (const name of [
    "../family.jpg", "/family.jpg", "folder\\family.jpg", "file:///family.jpg",
    "%2e%2e%2ffamily.jpg", "family.svg", "family.jpg.exe", "family.jpg\n",
    "ñ.jpg", "a".repeat(81) + ".jpg", "CON.jpg",
  ]) {
    assert.throws(
      () => readBackup(backupWith({ myWords: [{ ...word, photo: name }], photos: { [name]: "AA==" } })),
      /personal word/,
    );
    assert.throws(() => readBackup(backupWith({ photos: { [name]: "AA==" } })), /photo filename/);
  }
  assert.throws(() => readBackup(backupWith({ myWords: [photoWord] })), /missing a referenced photo/);
  assert.throws(() => readBackup(backupWith({ photos: photo })), /unreferenced photo/);
  assert.throws(() => makeBackup(DEFAULT_SETTINGS, [], [photoWord], {}), /missing a referenced photo/);
  assert.throws(() => makeBackup(DEFAULT_SETTINGS, [], [], photo), /unreferenced photo/);
});

test("requires canonical padded base64 including zero unused bits", () => {
  for (const encoded of [
    "", "Zg", "Zh==", "Zm9=", "A===", "=AAA", "AA=A", "AAA\n", " AA=", "_A==",
    "data:image/jpeg;base64,AA==", 10,
  ]) {
    assert.throws(
      () => readBackup(backupWith({ myWords: [photoWord], photos: { [photoWord.photo]: encoded } })),
      /base64/,
      String(encoded),
    );
  }
  for (const encoded of ["Zg==", "Zm8=", "Zm9v", "+/8="]) {
    const photos = { [photoWord.photo]: encoded };
    assert.deepEqual(readBackup(makeBackup(DEFAULT_SETTINGS, [], [photoWord], photos)).photos, photos);
  }
});

test("checks decoded photo and total UTF-8 file limits on export and import", () => {
  const exactPhoto = "A".repeat(MAX_BACKUP_PHOTO_BYTES / 3 * 4);
  const atLimit = makeBackup(DEFAULT_SETTINGS, [{ ...phrase, text: "é💬" }], [photoWord], {
    [photoWord.photo]: exactPhoto,
  });
  assert.equal(readBackup(atLimit).photos[photoWord.photo].length, exactPhoto.length);

  const oversizedPhoto = { [photoWord.photo]: exactPhoto + "AA==" };
  assert.throws(
    () => makeBackup(DEFAULT_SETTINGS, [], [photoWord], oversizedPhoto), /photo limit/,
  );
  assert.throws(
    () => readBackup(backupWith({ myWords: [photoWord], photos: oversizedPhoto })), /photo limit/,
  );

  const padded = atLimit + " ".repeat(MAX_BACKUP_BYTES - Buffer.byteLength(atLimit));
  assert.equal(readBackup(padded).phrases[0].text, "é💬");
  assert.throws(() => readBackup(padded + " "), /file limit/);
  const second = { ...word, id: "another", slot: 35, photo: "another.jpg" };
  assert.throws(
    () => makeBackup(DEFAULT_SETTINGS, [], [photoWord, second], {
      ...{ [photoWord.photo]: exactPhoto },
      [second.photo]: exactPhoto,
    }),
    /file limit/,
  );
});

test("a silent card persists on restart and restores with its action and exact wording", () => {
  const quickReplies = { wait: { label: "My card", say: "Please wait for me.", showOnTap: true as const } };
  const settings = { ...DEFAULT_SETTINGS, quickReplies };
  assert.deepEqual(readSaved(serializeSaved(settings, [])).settings.quickReplies, quickReplies);
  const raw = makeBackup(settings, [], [], {});
  assert.equal(JSON.parse(raw).version, 2);
  assert.deepEqual(readBackup(raw).settings.quickReplies, quickReplies);
  assert.throws(() => readBackup(raw.replace('"version":2', '"version":1')));
  assert.throws(() => readBackup(raw.replace('"showOnTap":true', '"showOnTap":"yes"')));
  assert.equal(JSON.parse(empty).version, 1);
});
