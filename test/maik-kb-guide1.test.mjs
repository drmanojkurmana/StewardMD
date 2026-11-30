// Guideline book selection (2026-11-30): explicit switch wins; with no switch it follows MAiK Clinical; other packs keep their book.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const STORE = require.resolve("../kb/ai/maik-lite-kb-store.js");

function load(kv) {
  globalThis.localStorage = { getItem: (k) => (k in kv ? kv[k] : null), setItem() {}, removeItem() {} };
  delete require.cache[STORE];
  return require(STORE);
}

test("guideline book follows MAiK Clinical when no switch is set", () => {
  assert.equal(load({ "stewardmd.maikPack": "maik-clinical" }).GUIDE, true);
  assert.equal(load({ "stewardmd.maikPack": "maik-clinical" }).NAME, "maik-kb-guide1.jsonl");
  assert.equal(load({ "stewardmd.maikPack": "maik-mxcore" }).GUIDE, false);
  assert.equal(load({}).NAME, "maik-lite-kb.jsonl", "default book unchanged");
});

test("explicit switch wins over the active pack", () => {
  assert.equal(load({ "stewardmd.maikPack": "maik-clinical", smd_maik_kb_guide1: "0" }).GUIDE, false);
  assert.equal(load({ "stewardmd.maikPack": "maik-lite", smd_maik_kb_guide1: "1" }).GUIDE, true);
  assert.equal(load({ smd_maik_kb_guide1: "0", smd_maik_kb_onco: "1" }).NAME, "maik-lite-kb-onco1.jsonl", "onco switch still works");
});

test("warm() never downloads: a book that is not on the phone resolves null and nothing is loading", async () => {
  const KB = load({ "stewardmd.maikPack": "maik-clinical" });
  assert.equal(KB.ready(), false);
  assert.equal(await KB.warm({ Book: function () {} }), null);
  assert.equal(KB.loading(), false);
  assert.equal(await KB.warm(null), null, "no RAG module: nothing to build");
});
