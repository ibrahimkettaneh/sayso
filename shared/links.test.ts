import assert from "node:assert/strict";
import test from "node:test";
import { appLink, pageSlug, parseLink, webLink } from "./links";

test("sticker links name a page and nothing else", () => {
  assert.equal(pageSlug("  Personal Care! "), "personal-care");
  assert.equal(parseLink(appLink(pageSlug("Food"))), "food");
  assert.equal(parseLink(webLink("my-words")), "my-words");
  assert.equal(parseLink("https://example.org/app/?x=1&open=Places#top"), "places");
  for (const bad of [
    "sayso://open/",
    "sayso://speak/hello",
    "sayso://open/../../etc",
    "https://example.org/?opened=food",
    "javascript:alert(1)",
    "",
  ])
    assert.equal(parseLink(bad), null, bad);
});
