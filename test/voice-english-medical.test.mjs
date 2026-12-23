/* test/voice-english-medical.test.mjs - English uses the medical models; Hindi, Auto and the probe do not; an old model stands in until the download is done. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const VOICE = readFileSync(new URL("../voice.js", import.meta.url), "utf8"), NB = readFileSync(new URL("../native-bridge.js", import.meta.url), "utf8");
const SMALL = "small-med2-q8_0", BIG = "large-v3-turbo-med2-q5_0";
function voice(store, platform) {
  const s = Object.assign({ smd_voice_tier_mode: "manual", smd_voice_tier: "base" }, store);
  const win = { localStorage: { getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => (s[k] = v) }, navigator: { language: "en" }, SMD_NATIVE: {}, Capacitor: { getPlatform: () => platform || "ios" } };
  win.window = win;
  new Function("window", "document", "navigator", "localStorage", VOICE)(win, {}, win.navigator, win.localStorage);
  return win.SMD_VOICE;
}

test("English goes to the medical model the phone can run", () => {
  assert.equal(voice().pickModel("en"), SMALL);
  assert.equal(voice({ smd_voice_tier: "ultimate" }).pickModel("en"), BIG);
  assert.equal(voice({ smd_voice_tier: "ultimate" }, "android").pickModel("en"), SMALL, "Turbo is too slow on Android");
});

test("Hindi, Telugu, Auto and the probe never use an English-only model", () => {
  for (const t of ["base", "ultimate"]) for (const l of ["hi", "te", "auto", ""]) assert.ok(![SMALL, BIG].includes(voice({ smd_voice_tier: t }).pickModel(l)), t + l);
  assert.equal(voice().probeModel(), "small-q8_0");
});

test("the switch goes back to the previous English models", () => {
  assert.equal(voice({ smd_voice_en_med: "0" }).pickModel("en"), "small-q8_0");
  assert.equal(voice({ smd_voice_en_med: "0", smd_voice_tier: "ultimate" }).pickModel("en"), "large-v3-turbo-q5_0");
});

async function start(model, files) {
  const sent = [];
  const Whisper = {
    addListener: () => ({ remove() {} }),
    isModelInstalled: async ({ model: m }) => ({ installed: files.includes(m), bytes: 1 }),
    downloadModel: async ({ model: m }) => { sent.push("download " + m); return {}; },
    startTranscribe: async (a) => { sent.push(a); return { ok: true }; },
  };
  const w = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { Whisper } },
    location: { origin: "capacitor://localhost", href: "capacitor://localhost/", protocol: "capacitor:", hostname: "localhost" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: { userAgent: "" }, console: { info() {}, warn() {}, error() {}, log() {} },
    document: { addEventListener() {}, documentElement: { classList: { add() {} }, style: { setProperty() {} }, setAttribute() {} }, readyState: "complete", querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {} }), head: { appendChild() {} }, body: null },
    addEventListener() {}, setTimeout, clearTimeout, requestAnimationFrame: () => 0, MutationObserver: class { observe() {} disconnect() {} }, setInterval: () => 0, clearInterval() {}, fetch: async () => ({}), URL, Promise,
  };
  w.window = w; w.self = w; vm.createContext(w); vm.runInContext(NB, w);
  w.SMD_NATIVE.transcribeWhisper({ model, language: "en" });
  await new Promise((r) => setTimeout(r, 20));
  return sent[0];
}

test("until the new file is on the phone, the model already there is used, at its full window", async () => {
  let a = await start(BIG, ["large-v3-turbo-q5_0", "small-q8_0"]); assert.equal(a.model, "large-v3-turbo-q5_0"); assert.equal(a.windowPad, undefined);
  a = await start(BIG, ["small-q8_0"]); assert.equal(a.model, "small-q8_0"); assert.equal(a.windowPad, undefined);
  assert.equal(await start(BIG, []), "download " + BIG);
  a = await start(BIG, [BIG]); assert.equal(a.model, BIG); assert.equal(a.windowPad, 160);
  const HI = "hindi-small-q8_0";
  a = await start(HI, ["small-q8_0"]); assert.equal(a.model, "small-q8_0"); assert.equal(a.windowPad, undefined);
  a = await start(HI, [HI]); assert.equal(a.model, HI); assert.equal(a.windowPad, 160);
});
