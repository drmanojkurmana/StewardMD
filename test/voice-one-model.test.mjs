/* One voice model for every language (flag smd_voice_one, DEFAULT OFF) and pieces cut at a pause.
 * node --test test/voice-one-model.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const ONE = "one-small-q8_0";

function voice(store, native) {
  const w = { SMD_NATIVE: Object.assign({ transcribeWhisper(o) { w.asked = o; return () => {}; } }, native), Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true, Plugins: { Whisper: { startTranscribe() {} } } } };
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } };
  const doc = { getElementById: () => null, createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }), head: { appendChild() {} }, addEventListener() {}, documentElement: { appendChild() {} } };
  Object.assign(w, { localStorage: ls, document: doc, addEventListener() {}, navigator: { language: "en-IN", userAgent: "" }, SMD_IS_NATIVE: true });
  new Function("window", "document", "localStorage", "navigator", read("voice.js"))(w, doc, ls, w.navigator);
  return w;
}

test("off by default: every language keeps its own model", () => {
  const V = voice({}).SMD_VOICE;
  for (const l of ["en", "hi", "te", "auto", undefined]) assert.notEqual(V.pickModel(l), ONE);
});

test("on: every language goes to the one model, decoded with en, and the fallback keeps the real language", () => {
  const w = voice({ smd_voice_one: "1" });
  for (const l of ["en", "hi", "te", "auto", undefined]) assert.equal(w.SMD_VOICE.pickModel(l), ONE);
  w.SMD_VOICE.listen({ engine: "clinical", language: "auto" });
  assert.ok(w.asked, "the clinical engine was asked");
  assert.equal(w.asked.model, ONE);
  assert.equal(w.asked.language, "en");
  assert.equal(w.asked.fallbackLanguage, "auto", "if the file is missing, the multilingual model must not be told it is English");
});

test("pause cutting is offered only with the one model on a build that has it", () => {
  const can = { whisperCanFlushAtPause: () => true, flushWhisperAtPause() {} };
  assert.equal(typeof voice({ smd_voice_one: "1" }, can).SMD_VOICE.listen({ engine: "clinical" }).flushAtPause, "function");
  assert.equal(voice({ smd_voice_one: "1" }, { whisperCanFlushAtPause: () => false }).SMD_VOICE.listen({ engine: "clinical" }).flushAtPause, undefined);
  assert.equal(voice({}, can).SMD_VOICE.listen({ engine: "clinical" }).flushAtPause, undefined);
});

test("the model is not published: no checksum, so nothing can download", () => {
  assert.match(read("native-bridge.js"), /"one-small-q8_0": \{[^}]*sha256: ""[^}]*windowPad: 48, noHint: true/);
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

test("English on Android uses the one model once it is on the phone, and the phone's own dictation until then", () => {
  const E = voice({ smd_voice_one: "1" }).SMD_VOICE.scribeEngine;
  assert.equal(E({ whisper: true, android: true, lang: "en", one: true, ready: true }), "clinical");
  assert.equal(E({ whisper: true, android: true, lang: "en", one: true, ready: false }), "fast");
  assert.equal(E({ whisper: true, android: true, lang: "en", one: false, ready: true }), "fast", "flag off: as today");
});
