/* PrepNucleus done ticks (owner 2026-11-28): "anything once read must have a tick", PYQ sets and plan days show done
 * once all their questions are done, and can be redone.
 * What must hold:
 *  - doneRun: a submitted test is done; a practice set is done only when every question was answered or timed out;
 *    withdrawn placeholders (_gone) do not hold it back; an empty set is never done;
 *  - the new store map dn exists in a fresh store and syncs like the other last-writer-wins maps.
 * node --test test/prep-done.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const P = require("../prep.js");

const items = (n) => Array.from({ length: n }, (_, i) => ({ id: "q" + i, a: 0, o: ["a", "b"] }));

test("doneRun: test mode is done once submitted, answered or not", () => {
  assert.equal(P.doneRun({ mode: "exam", items: items(3), ans: [-1, -1, -1] }), true);
});

test("doneRun: practice is done only when every question is answered or timed out", () => {
  assert.equal(P.doneRun({ mode: "study", items: items(3), ans: [0, 1, -1] }), false);
  assert.equal(P.doneRun({ mode: "study", items: items(3), ans: [0, 1, 1] }), true);
  assert.equal(P.doneRun({ mode: "study", items: items(3), ans: [0, 1, -1], qc: { out: [0, 0, 1] } }), true);
  const it = items(3); it[2]._gone = true;
  assert.equal(P.doneRun({ mode: "study", items: it, ans: [0, 1, -1] }), true);
});

test("doneRun: nothing to do is never done", () => {
  assert.equal(P.doneRun({ mode: "study", items: [], ans: [] }), false);
  assert.equal(P.doneRun(null), false);
});

test("store: dn is in a fresh store and synced", () => {
  assert.deepEqual(P.emptyStore().dn, {});
  const src = fs.readFileSync(new URL("../prep-sync.js", import.meta.url), "utf8");
  assert.match(src, /MAPS = \[[^\]]*"dn"\]/);
});
