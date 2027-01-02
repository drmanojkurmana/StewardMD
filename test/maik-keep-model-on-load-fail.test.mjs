// A failed load must not delete a good model file (phone short of memory, owner 2026-12-22).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const src = fs.readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");
test("first load failure and any image load keep the file", () => {
  const i = src.indexOf('var FK = "smd_maik_loadfail:"');
  assert.ok(i > 0);
  const block = src.slice(i, src.indexOf("M.remove(packId)", i));
  assert.match(block, /fails < 2 \|\| \(loadOpts && loadOpts\.vision\)/);
  assert.match(block, /throw e1/);
});
test("a successful load resets the counter", () => {
  assert.match(src, /_loadedPack = packId; try \{ localStorage\.removeItem\("smd_maik_loadfail:" \+ packId\)/);
});
