/* test/voice-quiet-text.test.mjs - text the models make up on silence becomes an empty chunk; real speech is untouched.
 * node --test test/voice-quiet-text.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const V = readFileSync(new URL("../voice.js", import.meta.url), "utf8");
const src = V.slice(V.indexOf("  var QUIET = "), V.indexOf("  // Wrap a transcript callback"));
const quiet = new Function(src + "return isQuietText;")();
const drop = new Function("isGarbled", "window", src + V.slice(V.indexOf("  function dropGarbled(fn) {"), V.indexOf("  var _active = null;")) + "return dropGarbled;")(() => false, {});

test("made-up text on silence is recognised", () => {
  for (const t of ["you", " You.", "(soft music)", "(no audio)", "प्राप्त", "प्रादेशिक समाचारों के लिए आपका विशेष रूप से अधिक जानकारी"]) assert.equal(quiet(t), true, t);
});
test("real speech is not", () => {
  for (const t of ["", "Do you have fever?", "thank you", "you take this twice a day", "BP (sitting) 120/80", "रिपोर्ट प्राप्त हुई", "दवा सुबह शाम लेनी है"]) assert.equal(quiet(t), false, t);
});
test("the session still hears that the chunk ended, with the other arguments kept", () => {
  const got = []; const f = drop((...a) => got.push(a));
  f("you", { flush: 1 }); f("BP is 120/80", 2);
  assert.deepEqual(got, [["", { flush: 1 }], ["BP is 120/80", 2]]);
});
