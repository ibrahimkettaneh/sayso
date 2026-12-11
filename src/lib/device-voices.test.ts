import assert from "node:assert/strict";
import { test } from "node:test";
import type { SpeechOptions } from "expo-speech";
import { OperationLane, readSaved, serializeSaved } from "./model";
import {
  deviceVoiceChoices,
  playDeviceVoice,
  searchDeviceVoices,
} from "./device-voices";

const selected = {
  identifier: "en-ca-x-local",
  name: "Voice A",
  language: "en-CA",
};
const network = {
  identifier: "en-ca-x-network",
  name: "Voice B",
  language: "en-CA",
};
const unknown = { identifier: "zzz", name: "Voice C", language: "en-US" };
const words = "  No. I said, “wait!”  ";

function setup() {
  const calls: { text: string; options: SpeechOptions }[] = [];
  const notes: string[] = [];
  const errors: string[] = [];
  let completed = 0;
  const engine = {
    getAvailableVoicesAsync: async () => [selected, unknown, network],
    speak: (text: string, options: SpeechOptions) => {
      calls.push({ text, options });
    },
  };
  const options = {
    text: words,
    rate: 0.8,
    id: selected.identifier,
    current: () => true,
    done: () => {
      completed++;
    },
    notice: (message: string) => {
      notes.push(message);
    },
    fail: (message: string) => {
      errors.push(message);
    },
  };
  return { engine, options, calls, notes, errors, completed: () => completed };
}

test("old saves follow the system default and a chosen voice survives a restart", () => {
  const old = readSaved(
    '{"settings":{"rate":1.2,"voice":"drama"},"phrases":[]}',
  );
  assert.equal(old.settings.deviceVoiceId, undefined);
  const { settings } = readSaved(
    serializeSaved({ ...old.settings, deviceVoiceId: selected.identifier }, []),
  );
  assert.equal(settings.deviceVoiceId, selected.identifier);
  assert.equal(settings.rate, 1.2);
  assert.equal(settings.voice, "drama");
  for (const invalid of [null, {}, " ", "x".repeat(513)]) {
    assert.equal(
      readSaved(
        JSON.stringify({ settings: { deviceVoiceId: invalid }, phrases: [] }),
      ).settings.deviceVoiceId,
      undefined,
    );
  }
});

test("device list deduplicates, prioritizes local voices, skips network voices and searches all pages", () => {
  const remoteWeb = { ...unknown, identifier: "Neural", localService: false };
  const other = { ...selected, identifier: "other", language: "fr-CA" };
  const catalog = deviceVoiceChoices(
    [network, other, unknown, selected, selected, remoteWeb],
    "en-US",
  );
  assert.deepEqual(catalog, [selected, unknown, other]);
  assert.deepEqual(searchDeviceVoices(catalog, "FR-ca VOICE"), [other]);
  const many = Array.from({ length: 300 }, (_, i) => ({
    ...unknown,
    identifier: String(i),
  }));
  assert.deepEqual(
    searchDeviceVoices(deviceVoiceChoices(many, "en-US"), "299"),
    [many[299]],
  );
});

test("explicit preview and normal speech pass the exact wording, identifier and rate", async () => {
  for (const preview of [true, false]) {
    const s = setup();
    await playDeviceVoice(s.engine, { ...s.options, preview });
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].text, words);
    assert.equal(s.calls[0].options.voice, selected.identifier);
    assert.equal(s.calls[0].options.rate, 0.8);
    s.calls[0].options.onDone?.();
    assert.equal(s.completed(), 1);
  }
});

test("default speech skips voice enumeration and omits the identifier", async () => {
  const s = setup();
  s.engine.getAvailableVoicesAsync = () => {
    throw new Error("should not enumerate");
  };
  await playDeviceVoice(s.engine, { ...s.options, id: undefined });
  assert.deepEqual(s.notes, []);
  assert.equal(s.calls.length, 1);
  assert.ok(!("voice" in s.calls[0].options));
});

test("deleted, unavailable and network voices fall back for speech, but never substitute for a preview", async () => {
  for (const id of ["removed", network.identifier]) {
    const s = setup();
    await playDeviceVoice(s.engine, { ...s.options, id, preview: true });
    assert.equal(s.calls.length, 0);
    assert.equal(s.errors.length, 1);
    await playDeviceVoice(s.engine, { ...s.options, id });
    assert.equal(s.calls[0].text, words);
    assert.equal(s.calls[0].options.voice, undefined);
    assert.equal(s.notes.length, 1);
  }
  const s = setup();
  s.engine.getAvailableVoicesAsync = async () => {
    throw new Error("engine unavailable");
  };
  await playDeviceVoice(s.engine, s.options);
  assert.equal(s.calls[0].options.voice, undefined);
  assert.equal(s.notes.length, 1);
});

test("preview rejects a default that the system identifies as remote", async () => {
  const s = setup();
  s.engine.getAvailableVoicesAsync = async () => [
    { ...unknown, isDefault: true, localService: false },
  ];
  await playDeviceVoice(s.engine, {
    ...s.options,
    id: undefined,
    preview: true,
  });
  assert.equal(s.calls.length, 0);
  assert.equal(s.errors.length, 1);
});

test("a selection or dismissal during voice lookup retires the pending preview", async () => {
  const s = setup();
  const lane = new OperationLane();
  let resolve!: (v: (typeof selected)[]) => void;
  s.engine.getAvailableVoicesAsync = () =>
    new Promise((r) => {
      resolve = r;
    });
  const preview = playDeviceVoice(s.engine, {
    ...s.options,
    current: lane.begin().current,
    preview: true,
  });
  lane.cancel();
  resolve([selected]);
  await preview;
  assert.deepEqual(s.calls, []);
  assert.deepEqual(s.errors, []);
});

test("a failing voice can retry once, and partial or superseded speech never repeats", async () => {
  const s = setup();
  await playDeviceVoice(s.engine, s.options);
  s.calls[0].options.onError?.(new Error());
  s.calls[0].options.onDone?.();
  assert.equal(s.calls.length, 2);
  assert.equal(s.calls[1].options.voice, undefined);
  assert.equal(s.calls[1].text, words);
  assert.equal(s.completed(), 0);
  s.calls[1].options.onError?.(new Error());
  assert.equal(s.errors.length, 1);
  assert.equal(s.calls.length, 2);

  const p = setup();
  const lane = new OperationLane();
  await playDeviceVoice(p.engine, {
    ...p.options,
    current: lane.begin().current,
  });
  p.calls[0].options.onStart?.();
  p.calls[0].options.onError?.(new Error());
  assert.equal(p.calls.length, 1);
  assert.equal(p.errors.length, 1);
  await playDeviceVoice(p.engine, {
    ...p.options,
    current: lane.begin().current,
  });
  lane.cancel();
  p.calls[1].options.onError?.(new Error());
  p.calls[1].options.onStopped?.();
  assert.equal(p.calls.length, 2);
  assert.equal(p.errors.length, 1);
  assert.equal(p.completed(), 0);
});
