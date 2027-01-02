/* Mai-Voice V2 Live: the parts that do not need a graphics chip. The model maths itself is checked against
 * the reference texts in a real browser and on the phone (see vault/modules/MaiK Scribe.md). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createHash, webcrypto } from "node:crypto";

const SRC = fs.readFileSync(new URL("../mai-voice-v2-live.js", import.meta.url), "utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");

// The smallest IndexedDB that this file uses: one store, get / put / count.
function fakeIdb(data = new Map(), failPut = false) {
  const later = (fn) => setTimeout(fn, 0);
  return {
    data,
    open() {
      const rq = {}, db = { createObjectStore() {}, close() {}, transaction() {
        const tx = {}, done = (result) => { const q = { result }; later(() => tx.oncomplete()); return q; };
        tx.objectStore = () => ({ get: (k) => done(data.get(k)), count: (k) => done(data.has(k) ? 1 : 0), put: (v, k) => {
          if (failPut) { tx.error = Object.assign(new Error("full"), { name: "QuotaExceededError" }); later(() => tx.onabort()); return {}; }
          data.set(k, v); return done(k); } });
        return tx; } };
      later(() => { rq.result = db; rq.onupgradeneeded?.(); rq.onsuccess(); });
      return rq;
    },
    deleteDatabase(name) { const rq = {}; later(() => { if (name !== "smd_mai_voice_v2_live_v1") data.clear(); if (rq.onsuccess) rq.onsuccess(); }); return rq; },
  };
}
function boot({ gpu, idb = fakeIdb(), fetch, busy } = {}) {
  const store = new Map(busy ? [["smd_mai_voice_v2_live_busy", "1"]] : []);
  const w = { navigator: { gpu }, indexedDB: idb, fetch, crypto: webcrypto, setTimeout, clearTimeout, addEventListener() {}, document: { addEventListener() {}, hidden: false },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  w.window = w;
  vm.runInNewContext(SRC, Object.assign(w, { TextDecoder, Uint8Array, Uint16Array, Uint32Array, Float32Array, Float64Array, Promise, Math, JSON, Error, Array, Number, String }));
  return { api: w.SMD_MAI_VOICE_V2_LIVE, w, store, idb };
}
const chip = { requestAdapter: async () => ({}) };

// A tiny two-part pack, so the real download path runs without 260 MB.
function pack(api) {
  const files = { "part00.bin": Buffer.from("first part"), "part01.bin": Buffer.from("second part!") };
  const index = Buffer.from(JSON.stringify({ parts: Object.entries(files).map(([name, b]) => ({ name, bytes: b.length, sha256: sha(b) })) }));
  files["index.json"] = index;
  api.PACK.index.bytes = index.length; api.PACK.index.sha256 = sha(index);
  api.PACK.totalBytes = Object.values(files).reduce((n, b) => n + b.length, 0);
  return files;
}
const server = (files, asked, spoil) => async (url) => {
  const name = url.split("/").pop(); asked.push(name);
  const b = Buffer.from(files[name]); if (spoil === name) b[0] ^= 1;
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
};

test("the pack points at our own model storage and pins the index", () => {
  const { api } = boot();
  assert.equal(api.PACK.baseUrl, "https://models.stewardmd.in/voice/mai-voice-v2.2-live-v1");
  assert.match(api.PACK.index.sha256, /^[0-9a-f]{64}$/);
  assert.match(api.PACK.licence, /MIT/);
});

test("offered only on a phone whose graphics chip answers", async () => {
  assert.equal((await boot().api.ready, boot().api.supported), false);
  const none = boot({ gpu: { requestAdapter: async () => null } }).api; await none.ready; assert.equal(none.supported, false);
  const yes = boot({ gpu: chip }).api; await yes.ready; assert.equal(yes.supported, true);
});

test("says once when the page died while the model was busy", () => {
  const a = boot({ gpu: chip, busy: true }); assert.equal(a.api.diedLastTime, true);
  assert.equal(a.store.has("smd_mai_voice_v2_live_busy"), false, "the mark is cleared, so it is said only once");
  assert.equal(boot({ gpu: chip }).api.diedLastTime, false);
});

test("download saves every part, reports progress, and does not fetch twice", async () => {
  const asked = [], b = boot({ gpu: chip }), files = pack(b.api), seen = []; b.w.fetch = server(files, asked);
  assert.equal(await b.api.isInstalled(), false);
  await b.api.download({ onProgress: (p) => seen.push(p) });
  assert.equal(await b.api.isInstalled(), true);
  assert.deepEqual(asked, ["index.json", "part00.bin", "part01.bin"]);
  assert.equal(seen.at(-1), 1);
  await b.api.download(); assert.equal(asked.length, 3);
  assert.equal(await b.api.remove(), true); assert.equal(await b.api.isInstalled(), false);
});

test("a damaged part is refused, and the next try goes on from there", async () => {
  const asked = [], b = boot({ gpu: chip }), files = pack(b.api); b.w.fetch = server(files, asked, "part01.bin");
  await assert.rejects(b.api.download(), { code: "bad-hash" });
  assert.equal(await b.api.isInstalled(), false); assert.equal(b.idb.data.has("part01.bin"), false);
  b.w.fetch = server(files, asked); await b.api.download();
  assert.equal(asked.filter((n) => n === "part00.bin").length, 1, "the good part is kept");
  assert.equal(await b.api.isInstalled(), true);
});

test("a full phone reports an error instead of claiming it is installed", async () => {
  const b = boot({ gpu: chip, idb: fakeIdb(new Map(), true) }), files = pack(b.api); b.w.fetch = server(files, []);
  await assert.rejects(b.api.download()); assert.equal(await b.api.isInstalled(), false);
});

test("sound is cut exactly as the makers cut it: 105 frames, then 9 remembered + 112 new, whatever the block size", async () => {
  const { stream } = boot().api._internal, run = async (block) => {
    const cuts = [], eng = { win: new Float32Array(400).fill(1), fb: new Float32Array(128 * 257).fill(0.01), pieces: [], chunk: async (st, mel, frames, first) => { cuts.push([frames, first, mel.slice(0, 256)]); } };
    const s = stream(eng), x = Float32Array.from({ length: 16000 * 4 }, (_, i) => Math.sin(i / 9) * 0.3 + Math.sin(i * i / 1e5) * 0.1);
    for (let i = 0; i < x.length; i += block) s.push(x.subarray(i, i + block)); await s.finish(); return cuts;
  };
  const a = await run(4096), b = await run(777);
  assert.deepEqual(a.map((c) => c.slice(0, 2)), [[105, true], [121, false], [121, false], [80, false]]);
  assert.deepEqual(b.map((c) => c[0]), a.map((c) => c[0]));
  assert.ok(a[0][2].every(Number.isFinite));
});

test("a clip too short to hear gives no chunk and no error", async () => {
  const { stream } = boot().api._internal; let n = 0;
  const s = stream({ win: new Float32Array(400), fb: new Float32Array(128 * 257), pieces: [], chunk: async () => { n++; } });
  await s.push(new Float32Array(100)); assert.equal(await s.finish(), ""); assert.equal(n, 0);
});

test("word pieces join into text, Indian letters sent as bytes included", () => {
  const { text } = boot().api._internal;
  assert.equal(text(["\u2581fever", "\u2581జ్వ", "రం", "<0xE0>", "<0xA4>", "<0x95>"], [0, 1, 2, 3, 4, 5]), "fever జ్వరంक");
});

// ---- how the app offers it ----
function voiceEnv({ tier = "ultimate", supported = true, installed = true, died = false, use = null } = {}) {
  const ls = new Map([["smd_voice_tier_auto", tier]]); if (use) ls.set("smd_mai_voice_mini_use", use);
  const calls = { v2: 0, mini: 0, whisper: 0, toast: [] };
  const mock = (k) => ({ supported, diedLastTime: died, ready: Promise.resolve(supported), isInstalled: async () => installed, download: async () => true, remove: async () => true,
    startStream: (o) => { calls[k]++; if (o.onState) o.onState("listening"); return { stop() {}, flush() {}, flushLive() {} }; } });
  const el = { getElementById: () => null, createElement: () => ({ setAttribute() {} }), head: { appendChild() {} }, documentElement: { appendChild() {} } };
  const win = { navigator: { userAgent: "Mozilla/5.0 (iPhone)", language: "en-IN", maxTouchPoints: 5 }, document: el, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    Capacitor: { Plugins: { Whisper: { startTranscribe() {} }, Llama: { available: async () => ({ totalMemory: tier === "ultimate" ? 8e9 : 6e9 }) } }, getPlatform: () => "ios" },
    SMD_NATIVE: { whisperModelInstalled: async () => ({ installed: false }), transcribeWhisper: () => { calls.whisper++; return () => {}; } },
    SMD_MAI_VOICE_MINI: mock("mini"), SMD_MAI_VOICE_V2_LIVE: mock("v2"), confirm: () => true, toast: (t) => calls.toast.push(t) };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(new URL("../voice.js", import.meta.url), "utf8"), { ...win, console });
  return { V: win.SMD_VOICE, ls, calls, settle: () => new Promise((r) => setTimeout(r, 5)) };
}

test("the app keeps its usual model until V2 Live is chosen, and Mini and V2 Live are never both on", async () => {
  const { V, calls, settle } = voiceEnv(); await settle();
  assert.notEqual(V.pickModel("en"), "mai-voice-v2-live");
  V.live.v2.use(true);
  assert.equal(V.pickModel("te"), "mai-voice-v2-live"); assert.equal(V.miniUseOn(), false); assert.equal(V.livePick().id, "v2");
  assert.equal(V.listen({ engine: "clinical", language: "hi" }).engine, "Mai-Voice V2.2 (on-device)");
  assert.deepEqual([calls.v2, calls.mini, calls.whisper], [1, 0, 0]);
  V.setMiniUse(true); assert.equal(V.livePick().id, "mini");
  V.listen({ engine: "clinical" }); assert.deepEqual([calls.v2, calls.mini], [1, 1]);
});

test("a chosen model wins over the switch, and Fast stays Fast", async () => {
  const { V, calls, settle } = voiceEnv({ use: "v2" }); await settle();
  V.listen({ engine: "mai-voice-mini" }); V.listen({ engine: "clinical", model: "small-q8_0" });
  assert.deepEqual([calls.v2, calls.mini, calls.whisper], [0, 1, 1]);
});

test("V2 Live is not offered on a smaller phone or without the graphics support, and the old model answers", async () => {
  for (const o of [{ tier: "base" }, { supported: false }]) {
    const { V, calls, settle } = voiceEnv({ ...o, use: "v2" }); await settle();
    assert.equal(V.live.v2.api(), null); assert.equal(V.livePick(), null); assert.doesNotMatch(V.modelSettingsHTML(), /V2\.2/);
    V.listen({ engine: "clinical" }); assert.deepEqual([calls.v2, calls.whisper], [0, 1]);
  }
});

test("after iOS closed the app for memory, V2 Live is off and the doctor is told once", async () => {
  const { V, ls, calls, settle } = voiceEnv({ died: true, use: "v2" }); await settle();
  assert.equal(ls.get("smd_mai_voice_mini_use"), "0"); assert.equal(calls.toast.length, 1); await V.live.v2.check(); assert.equal(calls.toast.length, 1);
});

test("MaiK's mic and the clinic screen offer it, with no em dash in the new words", () => {
  const src = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
  assert.match(src("home.js"), /data-eng="mai-voice-v2-live"/); assert.match(src("opd-emr.js"), /Mai-Voice V2\.2 \(/); assert.match(src("index.html"), /"\/mai-voice-v2-live\.js\?v=/);
  for (const f of ["home.js", "opd-emr.js", "voice.js", "endoreport-voice.js"]) for (const l of src(f).split("\n")) if (/V2\.2|mai-voice-live/.test(l) && !/^\s*\/\//.test(l)) assert.doesNotMatch(l, /\u2014/, f);
});

test("endoreport-voice routes to Mai-Voice V2.2 when picked and ready, and falls back to Whisper on start failure", () => {
  const subs = { whisper: 0, stream: 0, stop: 0 };
  let failOnStart = false;
  const w = { Math, JSON, Date, Promise, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => {} };
  w.window = w;
  w.Capacitor = { Plugins: { Whisper: {} } };
  w.SMD_NATIVE = { transcribeWhisper() { subs.whisper++; return () => {}; }, whisperCanFlush: () => true, flushWhisper() {}, stopWhisper() {}, cancelWhisper() {} };
  w.SMD_VOICE = {
    livePick: () => ({
      api: () => ({ startStream(o) { subs.stream++; if (failOnStart) { o.onError("model-unavailable"); return null; } o.onState("listening"); o.onPartial("antrum ulcer"); o.onFinal("Antrum clean ulcer."); return { stop() { subs.stop++; } }; } }),
      ready: () => true
    })
  };
  vm.runInNewContext(fs.readFileSync(new URL("../endoreport-voice.js", import.meta.url), "utf8"), w);
  const got = [], part = [];
  const s = new w.ENDOREPORT_VOICE.Session({ language: "en", onUtterance: (u) => got.push(u), onPartial: (t) => part.push(t) });
  assert.equal(s.start(), "mai-voice-live");
  assert.equal(subs.stream, 1); assert.equal(subs.whisper, 0);
  assert.equal(got[0].text, "Antrum clean ulcer.");
  s.stop(); assert.equal(subs.stop, 1);
  failOnStart = true;
  const s2 = new w.ENDOREPORT_VOICE.Session({ language: "en", onUtterance: () => {} });
  s2.start();
  assert.equal(s2.engine, "whisper-flush"); assert.equal(subs.whisper, 1);
});
