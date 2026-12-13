import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEnding, canInflect } from "./word-forms";

test("regular endings follow English spelling rules", () => {
  assert.equal(applyEnding("apple", "-s"), "apples");
  assert.equal(applyEnding("bus", "-s"), "buses");
  assert.equal(applyEnding("lunch", "-s"), "lunches");
  assert.equal(applyEnding("baby", "-s"), "babies");
  assert.equal(applyEnding("toy", "-s"), "toys");
  assert.equal(applyEnding("make", "-ing"), "making");
  assert.equal(applyEnding("sit", "-ing"), "sitting");
  assert.equal(applyEnding("die", "-ing"), "dying");
  assert.equal(applyEnding("see", "-ing"), "seeing");
  assert.equal(applyEnding("like", "-ed"), "liked");
  assert.equal(applyEnding("carry", "-ed"), "carried");
  assert.equal(applyEnding("stop", "-ed"), "stopped");
  assert.equal(applyEnding("big", "-er"), "bigger");
  assert.equal(applyEnding("nice", "-er"), "nicer");
  assert.equal(applyEnding("happy", "-er"), "happier");
});

test("common irregulars come from the table", () => {
  assert.equal(applyEnding("go", "-ed"), "went");
  assert.equal(applyEnding("go", "-s"), "goes");
  assert.equal(applyEnding("have", "-s"), "has");
  assert.equal(applyEnding("eat", "-ed"), "ate");
  assert.equal(applyEnding("good", "-er"), "better");
  assert.equal(applyEnding("person", "-s"), "people");
});

test("names, phrases and spelled fragments are never inflected", () => {
  assert.ok(canInflect("apple"));
  assert.ok(!canInflect("Grandma"));
  assert.ok(!canInflect("ice cream"));
  assert.ok(!canInflect("don't"));
  assert.ok(!canInflect("a"));
  assert.ok(!canInflect(""));
});
