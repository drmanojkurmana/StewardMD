/* test/whisper-short-window.test.mjs - only a model marked with windowPad asks the engine for a short window.
 * An untrained model repeats itself or drops words with one, so every other model must send exactly what it did before.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../native-bridge.js", import.meta.url), "utf8");
const read = (p) => readFileSync(new URL("../local-plugins/capacitor-whisper/" + p, import.meta.url), "utf8");

async function sent(model, src = SRC) {
  let args = null;
  const Whisper = {
    addListener() { return { remove() {} }; },
    isModelInstalled: async () => ({ installed: true }),
    startTranscribe: async (a) => { args = a; return { ok: true }; },
  };
  const w = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { Whisper } },
    location: { origin: "capacitor://localhost", href: "capacitor://localhost/", protocol: "capacitor:", hostname: "localhost" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: { userAgent: "" }, console: { info() {}, warn() {}, error() {}, log() {} },
    document: { addEventListener() {}, documentElement: { classList: { add() {} }, style: { setProperty() {} }, setAttribute() {} }, readyState: "complete", querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {} }), head: { appendChild() {} }, body: null },
    addEventListener() {}, setTimeout, clearTimeout, requestAnimationFrame: () => 0, MutationObserver: class { observe() {} disconnect() {} }, setInterval: () => 0, clearInterval() {}, fetch: async () => ({}), URL, Promise,
  };
  w.window = w; w.self = w;
  vm.createContext(w); vm.runInContext(src, w);
  w.SMD_NATIVE.transcribeWhisper({ model, language: "en" });
  for (let i = 0; i < 20 && !args; i++) await new Promise((r) => setTimeout(r, 5));
  return args && { ...args };
}

test("today's models send no window setting", async () => {
  for (const m of ["small-q8_0", "large-v3-turbo-q5_0", "telugu-small-q8_0"]) {
    assert.deepEqual(await sent(m), { model: m, language: "en", initialPrompt: "", silenceEndpointMs: 0 });
  }
});

test("a model trained for it sends its window", async () => {
  const src = SRC.replace('"small-q8_0": { label', '"small-q8_0": { windowPad: 64, label');
  assert.notEqual(src, SRC);
  assert.equal((await sent("small-q8_0", src)).windowPad, 64);
});

test("a short clip gets the same rounded window on both phones, and no setting means the full window", () => {
  assert.match(read("ios/Sources/WhisperPlugin/WhisperEngine.swift"), /pad > 0 \? Int32\(min\(1500, \(samples \/ 320 \+ pad \+ 255\) \/ 256 \* 256\)\) : 0/);
  assert.match(read("android/src/main/cpp/whisper_jni.cpp"), /if \(windowPad > 0\) p\.audio_ctx = std::min\(1500, n >= 8 \* 16000 \? \(int\) n \/ 320 \+ 48\s*: \(\(int\) n \/ 320 \+ \(int\) windowPad \+ 255\) \/ 256 \* 256\)/);
  assert.match(read("ios/Sources/WhisperPlugin/WhisperPlugin.swift"), /call\.getInt\("windowPad"\) \?\? 0/);
  assert.match(read("android/src/main/java/in/stewardmd/whisper/WhisperPlugin.java"), /call\.getInt\("windowPad", 0\)/);
});

test("Android's exact window ships only with the engine correction it needs", () => {
  // Without it whisper.cpp also hears leftovers of an earlier clip: drug names clearly wrong went from 57% to 62%.
  const cmake = read("android/src/main/cpp/CMakeLists.txt");
  assert.match(cmake, /"n_state_head, n_ctx_pad, n_head," "n_state_head, n_ctx, n_head,"/);
  assert.match(cmake, /"n_state_head, n_audio_ctx_pad, n_head," "n_state_head, n_audio_ctx, n_head,"/);
  assert.match(cmake, /FATAL_ERROR/);
  assert.match(cmake, /set_property\(TARGET whisper PROPERTY SOURCES [^)]*whisper-exact\/whisper\.cpp"\)/);
});
