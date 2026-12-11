import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { sets } from "../data";
import {
  DEFAULT_PHRASES,
  DEFAULT_SETTINGS,
  OperationLane,
  readSaved,
  serializeSaved,
  serverAddress,
} from "./model";

test("persisted phrases survive while credentials and consent do not persist", () => {
  const saved = serializeSaved(
    { ...DEFAULT_SETTINGS, accessToken: "private-token", cloudConsent: true },
    DEFAULT_PHRASES,
  );
  assert.ok(!saved.includes("private-token"));
  const restored = readSaved(saved);
  assert.deepEqual(restored.phrases, DEFAULT_PHRASES);
  assert.equal(restored.settings.cloudConsent, false);
  assert.equal(restored.settings.accessToken, "");
  const quiet = readSaved(
    serializeSaved({ ...DEFAULT_SETTINGS, speakOnTap: false }, []),
  );
  assert.equal(quiet.settings.speakOnTap, false);
  const flair = readSaved(
    serializeSaved({ ...DEFAULT_SETTINGS, vocabulary: "vocalflair40" }, []),
  );
  assert.equal(flair.settings.vocabulary, "vocalflair40");
  assert.equal(readSaved(saved).settings.vocabulary, "communikate20");
});

test("corrupt saved phrases are rejected rather than silently replaced", () => {
  assert.throws(() => readSaved("{"));
  assert.throws(() =>
    readSaved(JSON.stringify({ phrases: [{ id: "x", text: 5 }] })),
  );
  assert.deepEqual(readSaved(serializeSaved(DEFAULT_SETTINGS, [])).phrases, []);
});

test("credentials are sent only to a clean HTTPS origin or loopback", () => {
  assert.equal(
    serverAddress("https://voice.example/"),
    "https://voice.example",
  );
  assert.equal(serverAddress("http://127.0.0.1:8787"), "http://127.0.0.1:8787");
  for (const url of [
    "http://voice.example",
    "https://user:pass@voice.example",
    "https://voice.example/?key=x",
    "https://voice.example/api",
    "file:///tmp/server",
  ])
    assert.throws(() => serverAddress(url));
});

test("Stop and new operations prevent stale provider results from being adopted", () => {
  const lane = new OperationLane();
  const first = lane.begin();
  assert.equal(first.current(), true);
  const second = lane.begin();
  assert.equal(first.signal.aborted, true);
  assert.equal(first.current(), false);
  assert.equal(second.current(), true);
  lane.cancel();
  assert.equal(second.signal.aborted, true);
  assert.equal(second.current(), false);
});

test("every board tile resolves in every set: grid slots, symbols and links", () => {
  assert.ok(sets.communikate20);
  for (const [key, { name, licence, rootBoard, boards }] of Object.entries(sets)) {
    assert.ok(name && licence && boards[rootBoard], key);
    for (const [id, board] of Object.entries(boards)) {
      const where = `${key}/${board.name}`;
      assert.equal(board.id, id, where);
      const ids = new Set(board.buttons.map((button) => button.id));
      assert.equal(ids.size, board.buttons.length, where);
      assert.equal(board.grid.order.length, board.grid.rows, where);
      for (const row of board.grid.order) {
        assert.equal(row.length, board.grid.columns, where);
        for (const slot of row) assert.ok(slot === null || ids.has(slot), where);
      }
      for (const button of board.buttons) {
        assert.ok(button.label || button.image_id, where);
        if (button.load_board) assert.ok(boards[button.load_board.id], where);
        if (button.image_id)
          assert.ok(existsSync(`assets/symbols/${button.image_id}.png`), where);
      }
    }
  }
});
