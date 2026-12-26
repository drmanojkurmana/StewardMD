/* test/whisper-android-retry.test.mjs - Android Whisper may decode a block again once, not five times: that took over a minute in Telugu. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Android retries a block once at most", () => {
  const src = readFileSync(new URL("../local-plugins/capacitor-whisper/android/src/main/cpp/whisper_jni.cpp", import.meta.url), "utf8");
  const set = /p\.temperature_inc\s*=\s*([\d.]+)f;/.exec(src);
  assert.ok(set && set.index < src.indexOf("whisper_full(ctx, p"), "set before the decode starts");
  assert.match(src, /p\.entropy_thold\s*=\s*std::string\(p\.language\) == "hi" \? 2\.1f : 1\.8f;/, "normal Telugu must not look like runaway text; a Hindi loop must");
  assert.ok(+set[1] > 0.5 && +set[1] <= 1, "temperatures 0 and one more: whisper.cpp steps up to 1.0");
});

test("only short-window models may answer with nothing, on both phones", () => {
  const read = (f) => readFileSync(new URL("../local-plugins/capacitor-whisper/" + f, import.meta.url), "utf8");
  assert.match(read("android/src/main/cpp/whisper_jni.cpp"), /p\.suppress_blank\s*=\s*windowPad <= 0;/);
  assert.match(read("ios/Sources/WhisperPlugin/WhisperEngine.swift"), /params\.suppress_blank = windowPad <= 0/);
});

test("the iPhone retries a Telugu, Tamil or Kannada block once at most, and leaves English and Hindi alone", () => {
  const src = readFileSync(new URL("../local-plugins/capacitor-whisper/ios/Sources/WhisperPlugin/WhisperEngine.swift", import.meta.url), "utf8");
  const i = src.indexOf('if ["te", "ta", "kn"].contains(language) { params.entropy_thold = 1.8; params.temperature_inc = 0.6 }');
  assert.ok(i > 0 && i < src.indexOf("whisper_full(liveCtx, params"), "set before the decode starts");
  assert.equal(src.split("entropy_thold").length, 2);
});
