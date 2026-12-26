/* test/voice-kannada-tamil.test.mjs - Kannada and Tamil have their own models, off until smd_voice_kn_ta = "1".
 * node --test test/voice-kannada-tamil.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../voice.js", import.meta.url), "utf8");
function load(store) {
  const s = Object.assign({ smd_voice_tiers: "1", smd_voice_tier: "base" }, store || {});
  const win = { localStorage: { getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => (s[k] = v) }, navigator: { language: "en" }, SMD_NATIVE: {} };
  win.window = win;
  new Function("window", "document", "navigator", "localStorage", SRC)(win, {}, win.navigator, win.localStorage);
  return win.SMD_VOICE;
}
const ON = { smd_voice_kn_ta: "1" }, KN = "kannada-small-q8_0", TA = "tamil-small-q8_0", TIERS = ["base", "pro", "ultimate"];

test("off: neither model is chosen or offered for download", () => {
  for (const tier of TIERS) {
    const V = load({ smd_voice_tier: tier });
    for (const l of ["kn", "ta"]) assert.ok(![KN, TA].includes(V.pickModel(l)), tier + " " + l);
    assert.ok(!V.tierModels(tier).some((k) => k === KN || k === TA), tier);
  }
});

test("on: each language goes to its own model on every tier, and both can be downloaded", () => {
  for (const tier of TIERS) {
    const V = load({ ...ON, smd_voice_tier: tier });
    assert.equal(V.pickModel("kn"), KN); assert.equal(V.pickModel("ta"), TA);
    assert.ok(V.tierModels(tier).includes(KN) && V.tierModels(tier).includes(TA));
  }
  assert.equal(load({ ...ON, smd_voice_tiers: "0" }).pickModel("kn"), KN);
});

test("the switch changes no other language, on or off", () => {
  for (const tier of TIERS) for (const l of ["en", "hi", "te", "auto", ""]) {
    assert.equal(load({ ...ON, smd_voice_tier: tier }).pickModel(l), load({ smd_voice_tier: tier }).pickModel(l), tier + " " + l);
  }
});

test("both files are pinned by checksum, single language, and trained for the short window", () => {
  const B = readFileSync(new URL("../native-bridge.js", import.meta.url), "utf8");
  for (const [k, l] of [[KN, "kn"], [TA, "ta"]]) {
    const e = B.split("\n").find((x) => x.includes('"' + k + '":'));
    assert.match(e, /sha256: "[0-9a-f]{64}", bytes: 265840880, windowPad: 160/); assert.ok(e.includes('onlyLanguage: "' + l + '"'));
  }
});

test("the names shown carry no engine or author name", () => {
  for (const k of [KN, TA]) {
    const m = SRC.split("\n").find((x) => x.includes('"' + k + '":') && x.includes("label:"));
    assert.match(m, /label: "StewardVoice/); assert.doesNotMatch(m.replace(k, ""), /whisper|ggml|q8_0|openai|vasista/i);
  }
});
