/* test/voice-med-english.test.mjs - English medical words come out in English letters in Telugu and Tamil transcripts, and nothing else changes. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const M = createRequire(import.meta.url)("../voice-med-english.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("same answer as the converter that was measured on real recordings", () => {
  for (const [w, e] of JSON.parse(read("test/fixtures/voice-med-english.json"))) assert.equal(M.word(w, /[\u0b80-\u0bff]/.test(w) ? "ta" : "te"), e, w);
});

test("a sentence keeps its words, order and punctuation; only the medical words change", () => {
  assert.equal(M.fix("ఈ బ్లడ్ కిడ్నీకి వెళ్తుంది, డాక్టర్."), "ఈ blood kidneyకి వెళ్తుంది, doctor.");
  assert.equal(M.fix("ஹார்ட்டுக்கு டெஸ்ட் எடுக்கணும்."), "heartக்கு test எடுக்கணும்.");
});

test("look-alike words, English, Hindi and already converted text are left alone", () => {
  for (const t of ["கட்டு இருக்கு", "చేస్తుంది", "Take Crocin 650", "ब्लड टेस्ट", "", "kidneyకి వెళ్తుంది"]) assert.equal(M.fix(t), t);
  const once = M.fix("ఇమ్యూనిటీని పెంచే మెడిసిన్స్"); assert.equal(M.fix(once), once);
  assert.equal(M.fix(null), "");
});

test("drug names: exact spellings convert, a misheard name stays as heard", () => {
  assert.equal(M.fix("సైక్లోపామ్ టాబ్లెట్, డోలో 650"), "Cyclopam tablet, Dolo 650");
  assert.equal(M.fix("பாராசிட்டமால் மாத்திரை"), "paracetamol மாத்திரை");
  for (const t of ["సైక్లోబామ్", "సైకిల్ పామ్", "డైసైక్లోమాన్"]) assert.equal(M.fix(t), t);
});

test("voice.js converts finished on-device speech, and the switch turns it off", () => {
  assert.match(read("voice.js"), /M = window\.SMD_VOICEMEDENGLISH; if \(M && typeof t === "string"\) a\[0\] = M\.fix\(t\)/);
  assert.ok(read("index.html").indexOf('"/voice-med-english.js?v=') < read("index.html").indexOf('"/voice.js?v='), "loaded before voice.js");
  const win = { localStorage: { getItem: (k) => (k === "smd_voice_med_english" ? "0" : null) } };
  new Function("window", "module", read("voice-med-english.js"))(win, undefined);
  assert.equal(win.SMD_VOICEMEDENGLISH.fix("బ్లడ్"), "బ్లడ్");
});
