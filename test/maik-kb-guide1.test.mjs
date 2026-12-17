// Guideline book selection (2026-11-30): explicit switch wins; with no switch it follows MAiK Clinical; other packs keep their book.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const STORE = require.resolve("../kb/ai/maik-lite-kb-store.js");

function load(kv) {
  globalThis.localStorage = { getItem: (k) => (k in kv ? kv[k] : null), setItem() {}, removeItem() {} };
  delete require.cache[STORE];
  return require(STORE);
}

test("guideline book follows MAiK Clinical when no switch is set", () => {
  assert.equal(load({ "stewardmd.maikPack": "maik-clinical" }).GUIDE, true);
  assert.equal(load({ "stewardmd.maikPack": "clinical-kompact-v1" }).GUIDE, true, "trained on book notes, so it needs the book");
  assert.equal(load({ "stewardmd.maikPack": "maik-clinical" }).NAME, "maik-kb-guide1.jsonl");
  assert.equal(load({ "stewardmd.maikPack": "maik-mxcore" }).GUIDE, false);
  assert.equal(load({}).NAME, "maik-lite-kb.jsonl", "default book unchanged");
});

test("explicit switch wins over the active pack", () => {
  assert.equal(load({ "stewardmd.maikPack": "maik-clinical", smd_maik_kb_guide1: "0" }).GUIDE, false);
  assert.equal(load({ "stewardmd.maikPack": "maik-lite", smd_maik_kb_guide1: "1" }).GUIDE, true);
  assert.equal(load({ smd_maik_kb_guide1: "0", smd_maik_kb_onco: "1" }).NAME, "maik-lite-kb-onco1.jsonl", "onco switch still works");
});

test("warm() never downloads: a book that is not on the phone resolves null and nothing is loading", async () => {
  const KB = load({ "stewardmd.maikPack": "maik-clinical" });
  assert.equal(KB.ready(), false);
  assert.equal(await KB.warm({ Book: function () {} }), null);
  assert.equal(KB.loading(), false);
  assert.equal(await KB.warm(null), null, "no RAG module: nothing to build");
});

test("crash-loop guard: a guideline build that died falls back to the cancer book until Try again (owner 2026-11-30)", () => {
  const kv = { "stewardmd.maikPack": "maik-clinical", smd_maik_kb_build_inflight: "maik-kb-guide1.jsonl" };
  globalThis.localStorage = { getItem: (k) => (k in kv ? kv[k] : null), setItem: (k, v) => { kv[k] = String(v); }, removeItem: (k) => { delete kv[k]; } };
  delete require.cache[STORE];
  let KB = require(STORE);
  assert.equal(KB.GUIDE, false);
  assert.equal(KB.GUIDE_CRASHED, true);
  assert.equal(KB.NAME, "maik-lite-kb-onco1.jsonl");
  assert.equal(kv.smd_maik_kb_build_inflight, undefined, "inflight marker cleared");
  delete require.cache[STORE]; KB = require(STORE);
  assert.equal(KB.GUIDE, false, "still off on the next start: no loop");
  KB.retryGuide();
  delete require.cache[STORE]; KB = require(STORE);
  assert.equal(KB.GUIDE, true, "Try again restores the guideline book");
});

test("iOS: the guideline book uses the native Rust search when the app has it, and never the JS build without it", () => {
  const kv = { "stewardmd.maikPack": "maik-clinical" };
  const ios = (plugins) => { globalThis.window = { Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true, Plugins: plugins } }; };
  try {
    ios({ MaikBook: {} });
    let KB = load(kv);
    assert.equal(KB.GUIDE, true); assert.equal(KB.NATIVE, true);
    assert.equal(KB.TOTAL_BYTES, 154827810 + 150050814 + 8045472 + 30630656, "book + index + dictionary + vectors");
    ios({});   // 2.1 (66) and older: no MaikBook plugin
    KB = load(kv);
    assert.equal(KB.GUIDE, false); assert.equal(KB.GUIDE_NEEDS_UPDATE, true);
    assert.equal(KB.NAME, "maik-lite-kb-onco1.jsonl", "keeps the cancer book instead of the memory-heavy build");
    assert.equal(KB.TOTAL_BYTES, KB.BYTES);
  } finally { delete globalThis.window; }
});

test("Android: the guideline book uses the Rust search only with the new plugin; older builds keep the WebView book (owner 2026-12-13)", () => {
  const kv = { "stewardmd.maikPack": "maik-clinical" };
  const android = (plugins) => { globalThis.window = { Capacitor: { getPlatform: () => "android", isNativePlatform: () => true, Plugins: plugins } }; };
  try {
    android({ MaikBook: {} });
    let KB = load(kv);
    assert.equal(KB.GUIDE, true); assert.equal(KB.NATIVE, true); assert.equal(KB.GUIDE_NEEDS_UPDATE, false);
    assert.equal(KB.TOTAL_BYTES, 154827810 + 150050814 + 8045472 + 30630656, "same files as iPhone");
    android({});   // Android build without the plugin: exactly the old behaviour
    KB = load(kv);
    assert.equal(KB.GUIDE, true); assert.equal(KB.NATIVE, false); assert.equal(KB.GUIDE_NEEDS_UPDATE, false);
    assert.equal(KB.TOTAL_BYTES, KB.BYTES);
    android({ MaikBook: {} });
    assert.equal(load({ ...kv, smd_maik_book_native_off: "1" }).NATIVE, false, "a phone whose Rust library failed stays on the WebView book");
    assert.equal(load({ ...kv, smd_maik_book_native_android: "0" }).NATIVE, false, "switch off keeps the WebView book");
  } finally { delete globalThis.window; }
});

// Every guideline file pre-installed (markers + sizes), the Rust open failing in a given way; returns what loadBook did.
async function nativeOpenFails(platform, failure) {
  const G = { "maik-kb-guide1.jsonl": [154827810, "9842b4269611edaa9c3d24c91c87f43d6391e37396a26651b6725eb041bc8303", ""],
    "maik-kb-guide1.mbx": [317960438, "3a5b2a682d22a1761ef3c818c3e5e623c42a9d1a2148c2f936e9afbcca0b4524", ":maik-kb-guide1.mbx"],
    "maik-kb-guide1.mbd": [8045472, "ecf6e746718673a97ec23715c347912706c157118a630a61d983656f9cad23ca", ":maik-kb-guide1.mbd"],
    "maik-kb-guide1.vec-q8.i8": [91891968, "12e012f9a9d21af256047efa8b75c912f717b102094631bd2f46d74b564f1c74", ":maik-kb-guide1.vec-q8.i8"] };
  const kv = { "stewardmd.maikPack": "maik-clinical" };
  for (const [, [, sha, sfx]] of Object.entries(G)) { kv["smd_maik_kb_installed" + sfx] = "1"; kv["smd_maik_kb_sha" + sfx] = sha; }
  const base = (p) => p.split("/").pop();
  const did = { open: 0, readFile: 0 };
  const Filesystem = {
    stat: async (o) => ({ size: G[base(o.path)][0] }), mkdir: async () => ({}),
    getUri: async (o) => ({ uri: "file:///data/" + o.path }),
    readFile: async () => { did.readFile++; return { data: '{"i":0,"text":"a","headings":["A"],"pages":[1]}\n' }; },
    deleteFile: async () => ({})
  };
  const MaikBook = { open: async () => { did.open++; throw new Error(failure); }, close: async () => ({}) };
  globalThis.window = { Capacitor: { getPlatform: () => platform, isNativePlatform: () => true, Plugins: { Filesystem, MaikBook } }, SMD_MAIK_BOOK_NATIVE: {} };
  globalThis.localStorage = { getItem: (k) => (k in kv ? kv[k] : null), setItem: (k, v) => { kv[k] = String(v); }, removeItem: (k) => { delete kv[k]; } };
  delete require.cache[STORE];
  try {
    const KB = require(STORE);
    assert.equal(KB.NATIVE, true);
    let err = null;
    await KB.loadBook({ Book: function () {} }).catch((e) => { err = e; });
    return { ...did, err: err && err.message, off: kv.smd_maik_book_native_off, lastError: KB.lastError() };
  } finally { delete globalThis.window; }
}

test("Android: a Rust library that will not load falls back to the WebView book, now and in later sessions", async () => {
  const r = await nativeOpenFails("android", "native book search is not available on this phone: dlopen failed");
  assert.equal(r.open, 1);
  assert.equal(r.readFile, 1, "the book file was read for the WebView build");
  assert.match(r.err, /KB file corrupt/, "the WebView build ran (the 1-row test file is then rejected by its row check)");
  assert.equal(r.off, "1");
});

test("Android: any other Rust open failure also falls back for this session, without switching Rust off for good", async () => {
  const r = await nativeOpenFails("android", "open index: bad file");
  assert.equal(r.readFile, 1);
  assert.match(r.err, /KB file corrupt/);
  assert.equal(r.off, undefined);
});

test("iOS keeps its behaviour: a Rust open failure is reported, never a WebView build", async () => {
  const r = await nativeOpenFails("ios", "open index: bad file");
  assert.equal(r.readFile, 0);
  assert.equal(r.err, "open index: bad file");
  assert.equal(r.lastError, "open index: bad file");
  assert.equal(r.off, undefined);
});

test("smaller search files: new phones get them, a phone that already has the full index keeps it (2026-12-18)", () => {
  const full = { "stewardmd.maikPack": "clinical-kompact-v1", "smd_maik_kb_installed:maik-kb-guide1.mbx": "1",
    "smd_maik_kb_sha:maik-kb-guide1.mbx": "3a5b2a682d22a1761ef3c818c3e5e623c42a9d1a2148c2f936e9afbcca0b4524" };
  globalThis.window = { Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true, Plugins: { MaikBook: {} } } };
  try {
    assert.equal(load(full).TOTAL_BYTES, 154827810 + 317960438 + 8045472 + 91891968, "no second download");
    assert.equal(load({ ...full, "smd_maik_kb_installed:maik-kb-guide1.mbx": "0" }).TOTAL_BYTES, 154827810 + 150050814 + 8045472 + 30630656);
  } finally { delete globalThis.window; }
});

test("the query vector is cut to the vector file's size and kept at unit length", async () => {
  const sent = {};
  const MaikBook = { open: async () => ({}), close: async () => ({}), openVec: async (o) => { sent.dims = o.dims; return {}; },
    vecSearch: async (o) => { sent.req = JSON.parse(o.req); return { json: '{"hits":[[0.9,7]]}' }; } };
  const size = { "maik-kb-guide1.jsonl": 154827810, "maik-kb-guide1-s.mbx": 150050814, "maik-kb-guide1.mbd": 8045472, "maik-kb-guide1-s.vec-q8.i8": 30630656 };
  const Filesystem = { stat: async (o) => ({ size: size[o.path.split("/").pop()] || 0 }), mkdir: async () => ({}), getUri: async (o) => ({ uri: "file:///" + o.path }), deleteFile: async () => ({}) };
  const kv = { "stewardmd.maikPack": "clinical-kompact-v1" };
  globalThis.window = { Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true, convertFileSrc: (u) => u, Plugins: { Filesystem, MaikBook } },
    SMD_MAIK_BOOK_NATIVE: { parseDict: () => ({}), NativeBook: function (d, be) { this.be = be; this.n = 119651; } } };
  const oldFetch = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) });
  try {
    load(kv);   // learn the pinned hashes from the source, then mark every file as installed
    const src = (await import("node:fs")).readFileSync(STORE, "utf8");
    for (const n of Object.keys(size)) { const sha = src.match(new RegExp('name: "' + n.replace(/\./g, "\\.") + '"[^}]*?sha: "([0-9a-f]{64})"'))[1]; const x = n.endsWith(".jsonl") ? "" : ":" + n; kv["smd_maik_kb_installed" + x] = "1"; kv["smd_maik_kb_sha" + x] = sha; }
    const book = await load(kv).loadBook({});
    const hits = await book.be.vec(Array.from({ length: 768 }, (_, i) => (i < 256 ? 0.05 : 0.02)), 30);
    assert.deepEqual(hits, [[0.9, 7]]);
    assert.equal(sent.dims, 256); assert.equal(sent.req.q.length, 256); assert.equal(sent.req.scale, 245.62649536132812);
    assert.ok(Math.abs(Math.hypot(...sent.req.q) - 1) < 1e-9);
  } finally { delete globalThis.window; globalThis.fetch = oldFetch; }
});
