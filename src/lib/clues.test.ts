import assert from "node:assert/strict";
import { test } from "node:test";
import { sets } from "../data";
import { clueTopics } from "./clues";

for (const set of Object.values(sets)) {
  test(`every clue topic in ${set.name} uses its original Home folder and symbol`, () => {
    const topics = clueTopics(set);
    assert.deepEqual(topics.map((t) => t.label), ["Who", "Where", "What it does", "What it’s like", "What kind", "When"]);
    for (const topic of topics) {
      const home = set.boards[set.rootBoard];
      const button = home.buttons.find((b) => b.load_board?.id === topic.boardId);
      assert.ok(button && home.grid.order.flat().includes(button.id));
      assert.ok(topic.imageId && topic.imageId === button.image_id);
      const topicBoard = set.boards[topic.boardId];
      const visibleButtons = topicBoard.grid.order.flat().map((id) => topicBoard.buttons.find((b) => b.id === id));
      assert.ok(visibleButtons.some((b) => b && !b.action && b.load_board?.id !== set.rootBoard));
    }
  });
}
