/* test/voice-cut-repeats.test.mjs - a phrase the speech model repeats over and over is kept once; real speech and doses are untouched.
 * node --test test/voice-cut-repeats.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const V = readFileSync(new URL("../voice.js", import.meta.url), "utf8");
const src = V.slice(V.indexOf("  function cutRepeats(t) {"), V.indexOf("  // Wrap a transcript callback"));
const cut = new Function(src + "return cutRepeats;")();
const drop = new Function("isGarbled", "isQuietText", "window", src + V.slice(V.indexOf("  function dropGarbled(fn) {"), V.indexOf("  var _active = null;")) + "return dropGarbled;")(() => false, () => false, {});   // no English-letters module loaded

test("a stuck phrase is kept once and the speech around it stays", () => {
  assert.equal(cut("and lots of them, a lot of them, a lot of them, a lot of them, a lot of them, a lot"), "and lots of them, a lot");
  assert.equal(cut("take rest and drink take rest and drink take rest and drink take rest and drink water"), "take rest and drink water");
  assert.equal(cut("used for Parkinsons. आई आई आई आई आई आई आई आई"), "used for Parkinsons. आई");
  assert.equal(cut("అవును సార్ అవును సార్ అవును సార్ అవును సార్ మందు వేసుకోండి"), "అవును సార్ మందు వేసుకోండి");
});
test("doses and other numbers are never cut", () => {
  for (const t of ["Tablet 1 1 1 1 for five days", "0 0 0 0 0 0 0", "500 mg 500 mg 500 mg 500 mg", "१ १ १ १ १ १ १", "౧ ౧ ౧ ౧ ౧ ౧ ౧", "one one one one", "1-1-1-1 1-1-1-1 1-1-1-1 1-1-1-1"]) assert.equal(cut(t), t);
});
test("ordinary repetition in speech is untouched, spacing included", () => {
  for (const t of ["", "no no no pain", "ok ok ok ok ok", "twice daily twice daily twice daily", "जी जी जी बोलिए", "BP  is\n120/80"]) assert.equal(cut(t), t);
});
test("the app's callback gets the cut text and its other arguments", () => {
  const got = []; const f = drop((...a) => got.push(a));
  f("go home go home go home go home", { flush: 1 }); f("BP is 120/80", 2); f(undefined);
  assert.deepEqual(got, [["go home", { flush: 1 }], ["BP is 120/80", 2], [undefined]]);
});
