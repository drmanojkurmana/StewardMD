import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const F = createRequire(import.meta.url)("../module-front.js");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("only what sits above the opened module is hidden (owner 2026-12-25: it opened behind the Antibiogram)", () => {
  const z = { abgOverlay: 950, smdPrep: 885, smdTokos: 880 };
  assert.deepEqual(F.cover("smdPrep", ["abgOverlay", "smdTokos", "smdPrep"], z), ["abgOverlay"]);
  assert.deepEqual(F.cover("abgOverlay", ["abgOverlay", "smdPrep"], z), []);
});
test("on the same layer, the later one in the page covers the earlier one", () => {
  const z = { smdTokos: 880, smdAtlas: 880 };
  assert.deepEqual(F.cover("smdTokos", ["smdTokos", "smdAtlas"], z), ["smdAtlas"]);
  assert.deepEqual(F.cover("smdAtlas", ["smdTokos", "smdAtlas"], z), []);
});
test("a live Code Blue is never hidden", () => {
  assert.deepEqual(F.cover("smdPrep", ["cblRoot", "smdPrep"], { cblRoot: 10000, smdPrep: 885 }), []);
});
test("every route names a known overlay, and the app loads the file", () => {
  Object.keys(F.ROUTE).forEach((r) => assert.ok(F.IDS.includes(F.ROUTE[r]), r));
  assert.match(html, /<script src="\/module-front\.js\?v=/);
});
