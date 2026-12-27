/* One voice model for every language (flag smd_voice_one, DEFAULT OFF) and pieces cut at a pause.
 * node --test test/voice-one-model.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const ONE = "one-small-q8_0";

function voice(store, native, net) {
  const w = { SMD_NATIVE: Object.assign({ transcribeWhisper(o) { w.asked = o; return () => {}; } }, native), Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true, Plugins: { Whisper: { startTranscribe() {} } } } };
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } };
  const doc = { getElementById: () => null, createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }), head: { appendChild() {} }, addEventListener() {}, documentElement: { appendChild() {} } };
  Object.assign(w, { localStorage: ls, document: doc, addEventListener() {}, navigator: { language: "en-IN", userAgent: "", connection: net }, SMD_IS_NATIVE: true });
  new Function("window", "document", "localStorage", "navigator", read("voice.js"))(w, doc, ls, w.navigator);
  return w;
}

const on = { whisperModelInstalled: async (k) => ({ installed: k === ONE }) };
const ready = async (store, native) => { const w = voice(store, Object.assign({}, on, native)); await delay(5); return w; };

test("until the file is on the phone every language keeps the route it has today", async () => {
  const off = voice({ smd_voice_one: "0" }, on).SMD_VOICE, missing = voice({}, { whisperModelInstalled: async () => ({ installed: false }) }).SMD_VOICE; await delay(5);
  for (const l of ["en", "hi", "te", "auto", undefined]) { assert.notEqual(missing.pickModel(l), ONE); assert.equal(missing.pickModel(l), off.pickModel(l)); }
  assert.equal(missing.oneModelReady(), false);
});

test("once it is there: Auto, Hindi and Telugu use it, English picked by hand keeps the English model", async () => {
  const w = await ready({}), V = w.SMD_VOICE;
  assert.equal(V.oneModelReady(), true);
  for (const l of ["hi", "te", "auto", undefined]) assert.equal(V.pickModel(l), ONE);
  assert.match(V.pickModel("en"), /med2/);
  V.listen({ engine: "clinical", language: "te" });
  assert.equal(w.asked.model, ONE); assert.equal(w.asked.language, "en"); assert.equal(w.asked.fallbackLanguage, "te", "if the file vanished, the multilingual model gets the real language");
  V.listen({ engine: "clinical", language: "en" });
  assert.notEqual(w.asked.model, ONE);
});

test("switched off, the file is ignored", async () => { assert.notEqual((await ready({ smd_voice_one: "0" })).SMD_VOICE.pickModel("te"), ONE); });

test("the background download: only when missing, never twice, and only when this is Wi-Fi for sure", async () => {
  let n = 0, have = false; const N = { whisperModelInstalled: async (k) => ({ installed: k === ONE && have }), downloadWhisperModel: async (k) => { n++; assert.equal(k, ONE); have = true; return {}; } }, wifi = { type: "wifi" };
  const V = voice({}, N, wifi).SMD_VOICE;
  assert.equal(await V.prepareOneModel(), true); assert.equal(n, 1); assert.equal(V.pickModel("te"), ONE);
  await V.prepareOneModel(); assert.equal(n, 1);
  n = 0; have = false;
  assert.equal(await voice({ smd_voice_autodl: "0" }, N, wifi).SMD_VOICE.prepareOneModel(), false, "switched off by the doctor");
  assert.equal(await voice({}, N, { type: "cellular" }).SMD_VOICE.prepareOneModel(), false, "mobile data");
  assert.equal(await voice({}, N, { type: "wifi", saveData: true }).SMD_VOICE.prepareOneModel(), false, "data saver");
  assert.equal(await voice({}, N, undefined).SMD_VOICE.prepareOneModel(), false, "an iPhone does not say, so it is never assumed");
  assert.equal(n, 0);
});

test("a lone full stop from a silent room never reaches the note", async () => {
  const w = await ready({}), got = []; w.SMD_VOICE.listen({ engine: "clinical", language: "auto", onFinal: (t) => got.push(t) });
  for (const t of [".", " . ", "you", "ఓకే.", "ஆமாம்."]) w.asked.onFinal(t);
  assert.deepEqual(got, ["", "", "", "ఓకే.", "ஆமாம்."]);
});

test("pause cutting is offered only with the one model on a build that has it", async () => {
  const can = { whisperCanFlushAtPause: () => true, flushWhisperAtPause() {} };
  assert.equal(typeof (await ready({}, can)).SMD_VOICE.listen({ engine: "clinical", language: "auto" }).flushAtPause, "function");
  assert.equal((await ready({}, can)).SMD_VOICE.listen({ engine: "clinical", language: "en" }).flushAtPause, undefined);
  assert.equal((await ready({})).SMD_VOICE.listen({ engine: "clinical", language: "auto" }).flushAtPause, undefined);
});

test("the file is pinned by its checksum and size", () => {
  assert.match(read("native-bridge.js"), /"one-small-q8_0": \{[^}]*sha256: "b543f3d0155908e05a14775a271578db543b12bca4a67ab0ff633c755d1602ca", bytes: 264522468, windowPad: 48, noHint: true/);
});

test("Auto stays on the one model after an English sentence", async () => {
  const root = { setTimeout, clearTimeout, console, localStorage: { getItem: () => null } }, asked = [];
  root.SMD_VOICE = { oneModelReady: () => true, pickModel: (l) => (l === "en" ? "english" : ONE), modelCode: (k) => k, listen(o) { asked.push(o); return { stop() { o.onFinal("the patient has fever"); } }; } };
  new Function("window", "self", "globalThis", read("voice-ambient.js"))(root, root, root);
  const c = root.SMD_AMBIENT.start({ speaker: "doctor", language: "auto", chunkMs: 10, getState: () => ({}), llmExtract: null, onUpdate() {}, onTranscript() {}, onState() {}, onError() {} });
  asked[0].onState("listening"); await delay(40); c.stop();
  assert.ok(asked.length > 1); assert.ok(asked.every((o) => o.model === ONE), asked.map((o) => o.model).join());
});

function ambient({ atPause, every = 2, chunkMs = 60 }) {
  const root = { setTimeout, clearTimeout, console, localStorage: { getItem: () => null } }, calls = [];
  root.SMD_VOICE = { pickModel: () => ONE, modelCode: (k) => k, listen(o) {
    const s = { opts: o, stops: 0, asks: 0, stop() { s.stops++; o.onFinal(s.tail || ""); } };
    if (atPause) s.flushAtPause = () => { s.asks++; };
    calls.push(s); return s;
  } };
  new Function("window", "self", "globalThis", read("voice-ambient.js"))(root, root, root);
  const seen = { text: "", refines: [] };
  const ctl = root.SMD_AMBIENT.start({ speaker: "doctor", language: "auto", chunkMs, pausePollMs: 10, refineEveryChunks: every, getState: () => ({}), llmExtract: null,
    onUpdate() {}, onTranscript: (t) => { seen.text = t; }, onRefine: (t) => seen.refines.push(t), onState() {}, onError() {}, onModel() {} });
  calls[0].opts.onState("listening");
  return { calls, ctl, seen };
}

test("the phone is asked again and again, the mic is never stopped, and pieces join into one transcript", async () => {
  const { calls, ctl, seen } = ambient({ atPause: true });
  await delay(80);
  assert.ok(calls[0].asks >= 3, "asked " + calls[0].asks);
  calls[0].opts.onFlush("fever for three days"); calls[0].opts.onFlush("no vomiting");
  await delay(40);
  const n = calls[0].asks; await delay(60);
  assert.ok(calls[0].asks > n && calls[0].asks - n <= 8, "still one steady clock after two pieces: " + (calls[0].asks - n));
  assert.equal(calls[0].stops, 0); assert.equal(calls.length, 1);
  calls[0].tail = "and cough"; ctl.stop();
  assert.match(seen.text, /fever for three days no vomiting and cough/);
  const after = calls[0].asks; await delay(40); assert.equal(calls[0].asks, after, "no asking after Stop");
});

test("pause stops the asking; an older build keeps today's windows", async () => {
  const a = ambient({ atPause: true }); await delay(30); a.ctl.pause(); const n = a.calls[0].asks; await delay(40); assert.equal(a.calls[0].asks, n); a.ctl.stop();
  const b = ambient({ atPause: false }); await delay(90); assert.ok(b.calls[0].stops === 1 && b.calls.length > 1); b.ctl.stop();
});

test("short pieces do not make the note redraft more often", async () => {
  const { calls, ctl, seen } = ambient({ atPause: true, every: 2, chunkMs: 100 });
  for (let i = 0; i < 12; i++) calls[0].opts.onFlush("piece " + i);
  assert.equal(seen.refines.length, 0, "twelve quick pieces, no time passed");
  await delay(230); calls[0].opts.onFlush("later piece"); calls[0].opts.onFlush("one more");
  assert.equal(seen.refines.length, 1); ctl.stop();
});

test("the recordings behind the model are credited in the app", () => { assert.match(read("voice.js"), /Voice training credits:[^<]*IndicVoices[^<]*AI4Bharat[^<]*Spoken Tutorial health lessons, IIT Bombay/); });

test("live dictation: every on-device model gets it on a build that can cut at a pause, with its own short limits", async () => {
  const sent = [], can = { whisperCanFlushAtPause: () => true, flushWhisperAtPause: (l) => sent.push(l) };
  for (const language of ["te", "auto", "en"]) { const s = (await ready({}, can)).SMD_VOICE.listen({ engine: "clinical", language }); assert.equal(typeof s.flushLive, "function"); s.flushLive(); }
  assert.deepEqual(sent, Array(3).fill({ minMs: 2000, maxMs: 8000, pauseMs: 450 }));
  assert.equal((await ready({})).SMD_VOICE.listen({ engine: "clinical", language: "te" }).flushLive, undefined, "older builds write after Stop, as before");
});
