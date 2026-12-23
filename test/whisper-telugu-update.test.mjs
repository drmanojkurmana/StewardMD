/* test/whisper-telugu-update.test.mjs - a phone with the first Telugu file is offered the new one, and never loses it offline. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../native-bridge.js", import.meta.url), "utf8");
const TE = "telugu-small-q8_0", OLD = 264464607, NEW = 265840863;

function phone(files, online = true) {
  const calls = [];
  const Whisper = {
    addListener() { return { remove() {} }; },
    isModelInstalled: async ({ model }) => ({ installed: model in files, bytes: files[model] || 0 }),
    deleteModel: async ({ model }) => { calls.push("delete"); delete files[model]; return { ok: true }; },
    downloadModel: async ({ model, url }) => { calls.push(url.split("/").pop()); files[model] = NEW; return { path: "x" }; },
  };
  const w = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { Whisper } },
    location: { origin: "capacitor://localhost", href: "capacitor://localhost/", protocol: "capacitor:", hostname: "localhost" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: { userAgent: "", onLine: online }, console: { info() {}, warn() {}, error() {}, log() {} },
    document: { addEventListener() {}, documentElement: { classList: { add() {} }, style: { setProperty() {} }, setAttribute() {} }, readyState: "complete", querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {} }), head: { appendChild() {} }, body: null },
    addEventListener() {}, setTimeout, clearTimeout, requestAnimationFrame: () => 0, MutationObserver: class { observe() {} disconnect() {} }, setInterval: () => 0, clearInterval() {}, fetch: async () => ({}), URL, Promise,
  };
  w.window = w; w.self = w;
  vm.createContext(w); vm.runInContext(SRC, w);
  return { N: w.SMD_NATIVE, calls, files };
}

test("the first Telugu file still counts as installed, with an update", async () => {
  const r = await phone({ [TE]: OLD }).N.whisperModelInstalled(TE);
  assert.equal(r.installed, true); assert.equal(r.update, true);
  assert.equal((await phone({ [TE]: NEW }).N.whisperModelInstalled(TE)).update, false);
  assert.equal((await phone({ "small-q8_0": OLD }).N.whisperModelInstalled("small-q8_0")).update, false, "same size, different model");
});

test("updating replaces the old file; a current file is left alone", async () => {
  const p = phone({ [TE]: OLD });
  await p.N.downloadWhisperModel(TE);
  assert.deepEqual(p.calls, ["delete", "ggml-telugu-small-long-q8_0.bin"]);
  await p.N.downloadWhisperModel(TE);
  assert.equal(p.calls.length, 2);
});

test("offline, the old file is kept", async () => {
  const p = phone({ [TE]: OLD }, false);
  await assert.rejects(p.N.downloadWhisperModel(TE));
  assert.deepEqual(p.calls, []); assert.equal(p.files[TE], OLD);
});
