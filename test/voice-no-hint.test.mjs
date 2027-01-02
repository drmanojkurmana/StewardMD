/* test/voice-no-hint.test.mjs - the small medical English model gets no general word hint; every other model, and any special hint, is unchanged.
 * node --test test/voice-no-hint.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const B = readFileSync(new URL("../native-bridge.js", import.meta.url), "utf8"), V = readFileSync(new URL("../voice.js", import.meta.url), "utf8");
const line = (k) => B.split("\n").find((l) => l.includes('"' + k + '": {'));
const rule = /initialPrompt: (m\.noHint[^,]*(?:"")?[^,]*),/.exec(B)[1];
const sent = (m, opts) => new Function("m", "opts", "return " + rule)(m, opts);

test("only the small medical English model and the one model for all languages are marked", () => {
  assert.match(line("small-med2-q8_0"), /noHint: true/);
  assert.match(line("one-small-q8_0"), /noHint: true/);
  assert.equal((B.match(/noHint: true/g) || []).length, 2);
});

test("the general hint is dropped for it and kept for a stand-in model", () => {
  assert.equal(sent({ noHint: true }, { initialPrompt: "words", generalHint: true }), "");
  assert.equal(sent({}, { initialPrompt: "words", generalHint: true }), "words");
});

test("a special hint from a screen always goes through, and no hint stays empty", () => {
  assert.equal(sent({ noHint: true }, { initialPrompt: "A B C D", generalHint: false }), "A B C D");
  assert.equal(sent({}, {}), "");
});

test("voice.js says which of the two it sends", () => assert.match(V, /generalHint: !opts\.initialPrompt,/));
