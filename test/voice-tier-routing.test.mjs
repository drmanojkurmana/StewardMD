/* test/voice-tier-routing.test.mjs — on-device dictation model routing per tier + language.
 * Telugu must ALWAYS route to the Telugu specialist; en/hi to the tier's Whisper; the undetected
 * Auto chunk to a multilingual-capable model (never English-only Turbo). node --test test/voice-tier-routing.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../voice.js", import.meta.url), "utf8");
// A tier picked by hand in Settings (since 2026-12-16 the default is automatic, by device memory).
function load(tier, extra) {
  const store = Object.assign({ smd_voice_tiers: "1", smd_voice_tier: tier, smd_voice_tier_mode: "manual" }, extra || {});
  const win = { localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = v) }, navigator: { language: "en" }, SMD_NATIVE: {} };
  win.window = win;
  new Function("window", "document", "navigator", "localStorage", SRC)(win, {}, win.navigator, win.localStorage);
  return win.SMD_VOICE;
}
const code = (V, l) => V.modelCode(V.pickModel(l));

test("Telugu always routes to the Telugu specialist on every tier", () => {
  for (const tier of ["base", "pro", "ultimate"]) assert.equal(code(load(tier), "te"), "SV-Telugu", tier);
});

test("English routes to the tier's Whisper (never the Telugu specialist)", () => {
  assert.equal(code(load("base"), "en"), "SV-Multi");
  assert.equal(code(load("pro"), "en"), "SV-Multi");
  assert.equal(code(load("ultimate"), "en"), "SV-Ultra");
});

test("Auto/undetected chunk opens on the Telugu specialist on every tier (multilingual small hallucinates on Telugu)", () => {
  for (const tier of ["base", "pro", "ultimate"]) assert.equal(code(load(tier), "auto"), "SV-Telugu", tier);
});

// ---- Automatic model by device (owner 2026-12-16: "small processor and ram use base, where as good
// one gets better models automatically") ----
function loadAuto(store, plat, mem) {
  const win = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)) },
    navigator: { language: "en", userAgent: "" }, SMD_NATIVE: {},
    Capacitor: plat ? { getPlatform: () => plat, Plugins: mem != null ? { Llama: { available: async () => ({ totalMemory: mem }) } } : {} } : undefined
  };
  win.window = win;
  new Function("window", "document", "navigator", "localStorage", SRC)(win, {}, win.navigator, win.localStorage);
  return win.SMD_VOICE;
}

test("tierForDevice: iPhone/iPad with 7 GB+ get Best, everything else Standard; unknown never upgrades", () => {
  const V = load("base");
  assert.equal(V.tierForDevice({ platform: "ios", totalMemory: 8.2e9 }), "ultimate");
  assert.equal(V.tierForDevice({ platform: "ios", totalMemory: 16e9 }), "ultimate");
  assert.equal(V.tierForDevice({ platform: "ios", totalMemory: 6.1e9 }), "base");
  assert.equal(V.tierForDevice({ platform: "ios", totalMemory: 3.9e9 }), "base");
  assert.equal(V.tierForDevice({ platform: "ios", totalMemory: 0 }), "base");
  assert.equal(V.tierForDevice({ platform: "android", totalMemory: 12e9 }), "base");
  assert.equal(V.tierForDevice({}), "base");
});

test("automatic: a strong iPad reads its memory at start-up and routes English to Ultra", async () => {
  const store = { smd_voice_tiers: "1" };
  const V = loadAuto(store, "ios", 8.4e9);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(V.voiceTier(), "ultimate");
  assert.equal(code(V, "en"), "SV-Ultra");
  assert.equal(store.smd_voice_tier_auto, "ultimate", "cached for the next launch");
  assert.equal(code(V, "te"), "SV-Telugu", "Telugu still goes to its specialist");
});

test("automatic: a 4 GB iPhone stays on the standard multilingual model", async () => {
  const V = loadAuto({ smd_voice_tiers: "1" }, "ios", 3.9e9);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(V.voiceTier(), "base");
  assert.equal(code(V, "en"), "SV-Multi");
});

test("automatic: an old stored 'ultimate' pick no longer forces Best unless it was a manual choice", async () => {
  const V = loadAuto({ smd_voice_tiers: "1", smd_voice_tier: "ultimate" }, "ios", 4e9);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(V.voiceTier(), "base");
  const M = loadAuto({ smd_voice_tiers: "1", smd_voice_tier: "ultimate", smd_voice_tier_mode: "manual" }, "ios", 4e9);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(M.voiceTier(), "ultimate", "a manual choice in Settings still wins");
});

test("automatic: before memory is read, the cached answer from the last launch is used", () => {
  const V = loadAuto({ smd_voice_tiers: "1", smd_voice_tier_auto: "ultimate" }, "ios", null);
  assert.equal(V.voiceTier(), "ultimate");
});

test("Scribe engine choice: no buttons, chosen for the device and language", () => {
  const V = load("base");
  const E = V.scribeEngine;
  assert.equal(E({ whisper: false, lang: "te" }), "fast", "no on-device model plugin: the phone's own speech");
  assert.equal(E({ whisper: true, lang: "te" }), "clinical", "Telugu needs the on-device model");
  assert.equal(E({ whisper: true, lang: "auto" }), "clinical");
  assert.equal(E({ whisper: true, lang: "hi", android: true }), "clinical");
  assert.equal(E({ whisper: true, lang: "en", ready: true }), "clinical", "English on iOS once the model is on the device");
  assert.equal(E({ whisper: true, lang: "en", ready: false }), "fast", "English while the model downloads: live phone speech");
  assert.equal(E({ whisper: true, lang: "en", ready: true, android: true }), "fast", "Android English: phone speech (CPU model is slow)");
  assert.equal(E({ whisper: true, lang: "te", force: "fast" }), "fast", "a failed engine is replaced for the rest of the sheet");
});

test("Scribe waits for a transcript in proportion to the clip, not a fixed 45 s", () => {
  const W = load("base").decodeWaitMs;
  assert.deepEqual(W(5), { soft: 15000, hard: 45000 });
  assert.equal(W(60).hard, 170000, "a 60 s clip gets 170 s before the sheet gives up");
  assert.equal(W(90).hard, 180000, "capped at 3 minutes");
  assert.equal(W(60).soft, 42000);
  assert.ok(W(90).hard > 45000, "the old fixed 45 s guard fired while long decodes were still running");
});

test("Auto pins Telugu only for the specialist; the multilingual fallback decodes auto", () => {
  assert.match(SRC, /fallbackLanguage: decodeLang !== reqLang \? \(reqLang \|\| "auto"\) : undefined/);
  const NB = readFileSync(new URL("../native-bridge.js", import.meta.url), "utf8");
  assert.match(NB, /if \(opts\.fallbackLanguage\) lang = opts\.fallbackLanguage;/);
});
