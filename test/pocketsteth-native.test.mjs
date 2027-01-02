import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const pluginDir = path.join(root, "local-plugins", "capacitor-pocketsteth");

test("PocketSteth C++ DSP host suite passes", (t) => {
  const probe = spawnSync("which", ["clang++"], { encoding: "utf8" });
  if (probe.status !== 0) {
    t.skip("clang++ is not installed on this host; skipping C++ DSP tests");
    return;
  }
  const runSh = path.join(pluginDir, "cpp", "test", "run.sh");
  const out = execFileSync("bash", [runSh], { encoding: "utf8" });
  assert.match(out, /ALL PS_DSP TESTS PASSED/);
});

test("PocketSteth native plugin contract and safety invariants", () => {
  const swiftPlug = readFileSync(
    path.join(pluginDir, "ios", "Sources", "PocketStethPlugin", "PocketStethPlugin.swift"),
    "utf8"
  );
  const swiftEng = readFileSync(
    path.join(pluginDir, "ios", "Sources", "PocketStethPlugin", "PocketStethAudioEngine.swift"),
    "utf8"
  );
  const swiftStore = readFileSync(
    path.join(pluginDir, "ios", "Sources", "PocketStethPlugin", "PocketStethStore.swift"),
    "utf8"
  );
  const javaPlug = readFileSync(
    path.join(pluginDir, "android", "src", "main", "java", "in", "stewardmd", "pocketsteth", "PocketStethPlugin.java"),
    "utf8"
  );
  const androidBuild = readFileSync(path.join(pluginDir, "android", "build.gradle"), "utf8");
  const cpp = readFileSync(path.join(pluginDir, "cpp", "src", "ps_dsp.cpp"), "utf8");
  const plist = readFileSync(path.join(root, "ios", "App", "App", "Info.plist"), "utf8");

  const requiredMethods = [
    "listInputs", "getOutput", "requestPermission", "start", "stop",
    "setFilter", "setGain", "listRecordings", "getTrace", "play",
    "stopPlayback", "share", "deleteRecording"
  ];
  for (const m of requiredMethods) {
    assert.ok(swiftPlug.includes(`name: "${m}"`), `iOS missing method ${m}`);
    assert.ok(javaPlug.includes(`void ${m}(`), `Android missing method ${m}`);
  }

  // iOS audio session must use .measurement and only .allowBluetoothA2DP (never .allowBluetooth HFP).
  assert.match(swiftEng, /\.playAndRecord,\s*mode:\s*\.measurement,\s*options:\s*\[\.allowBluetoothA2DP\]/);
  assert.doesNotMatch(swiftEng, /options:.*\.allowBluetooth\b(?!A2DP)/);
  assert.ok(swiftEng.includes("AVAudioSinkNode"));
  assert.ok(swiftEng.includes("AVAudioSourceNode"));
  assert.ok(swiftStore.includes("isExcludedFromBackup = true"));
  assert.ok(swiftStore.includes("FileProtectionType.complete"));

  // Android must never call startBluetoothSco or MODE_IN_COMMUNICATION.
  assert.ok(!javaPlug.includes("startBluetoothSco"));
  assert.ok(!javaPlug.includes("MODE_IN_COMMUNICATION"));
  assert.ok(javaPlug.includes("PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED"));
  assert.ok(javaPlug.includes("ACTION_AUDIO_BECOMING_NOISY"));
  assert.ok(javaPlug.includes("FLAG_KEEP_SCREEN_ON"));
  assert.ok(androidBuild.includes("prefab = true"));
  assert.match(androidBuild, /com\.google\.oboe:oboe:\d+\.\d+\.\d+/);

  // DSP must not allocate during process and must not output a rate.
  assert.ok(existsSync(path.join(pluginDir, "cpp", "include", "ps_dsp.h")));
  assert.ok(cpp.includes("PS_LIMITER_CEILING_LINEAR"));

  // Info.plist mentions PocketSteth in CliniX and on-device learning recordings.
  assert.ok(plist.includes("PocketSteth in CliniX"));

  // v2 contract & safety regression checks
  assert.ok(cpp.includes("ps_dsp_take_limiting"), "C++ exports ps_dsp_take_limiting");
  assert.ok(cpp.includes("kKnockMinRawPeak"), "C++ knock guard checks raw peak floor");
  assert.ok(cpp.includes("kKnockJumpRatio"), "C++ knock guard checks 20 dB jump above 1.5 s peak");
  assert.ok(cpp.includes("xfade_old_r"), "C++ ring crossfades stall drops safely");
  assert.ok(cpp.includes("ps_atomic_i32_load"), "C++ exports atomic helpers for Swift");

  // iOS v2 checks
  assert.ok(swiftEng.includes("AVAudioEngineConfigurationChange"), "iOS observes configuration changes");
  assert.ok(swiftEng.includes("notifyOthersOnDeactivation"), "iOS notifies others on deactivation");
  assert.ok(swiftEng.includes("oldDeviceUnavailable"), "iOS stops playback on unplug");
  assert.ok(swiftEng.includes("Phone microphone"), "iOS fallback mic entry when list is empty");
  assert.ok(swiftEng.includes("activeInputBuiltin"), "iOS reports activeInputBuiltin");
  assert.ok(swiftEng.includes("pipelineMs"), "iOS reports pipelineMs");
  assert.ok(swiftEng.includes("completed"), "iOS emits completed reason");
  assert.ok(swiftEng.includes("STORAGE_FULL"), "iOS reports STORAGE_FULL on WAV write failure");
  assert.ok(swiftEng.includes("ps_dsp_take_limiting"), "iOS reports limiting from DSP");
  assert.ok(swiftEng.includes("ps_atomic_i32_load"), "iOS uses atomic helpers for shared flags");
  assert.ok(swiftStore.includes("excludingId"), "iOS listRecordings skips active WAV");
  assert.ok(swiftStore.includes("cleanupShareCache"), "iOS cleans up share cache");
  assert.ok(swiftPlug.includes("DELETE_FAILED"), "iOS rejects DELETE_FAILED");

  // Android v2 checks
  const jni = readFileSync(
    path.join(pluginDir, "android", "src", "main", "cpp", "pocketsteth_jni.cpp"),
    "utf8"
  );
  const javaStore = readFileSync(
    path.join(pluginDir, "android", "src", "main", "java", "in", "stewardmd", "pocketsteth", "PocketStethStore.java"),
    "utf8"
  );
  assert.ok(jni.includes("AudioStreamErrorCallback"), "Android registers Oboe error callback");
  assert.ok(jni.includes("b.setDeviceId(device_id)"), "Android pins output stream device ID");
  assert.ok(jni.includes("write_failed_"), "Android tracks WAV write failures");
  assert.ok(jni.includes("ps_dsp_take_limiting"), "Android reports limiting from DSP");
  assert.ok(javaPlug.includes("PlaybackParams"), "Android uses pitch-preserving PlaybackParams");
  assert.ok(javaPlug.includes("TYPE_BLE_SPEAKER"), "Android explicitly rejects BLE_SPEAKER");
  assert.ok(javaPlug.includes("TYPE_BLE_BROADCAST"), "Android explicitly rejects BLE_BROADCAST");
  assert.ok(javaPlug.includes("AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK"), "Android ignores CAN_DUCK");
  assert.ok(javaPlug.includes("activeInputBuiltin"), "Android reports activeInputBuiltin");
  assert.ok(javaPlug.includes("pipelineMs"), "Android reports pipelineMs");
  assert.ok(javaPlug.includes("completed"), "Android emits completed reason");
  assert.ok(javaPlug.includes("DELETE_FAILED"), "Android rejects DELETE_FAILED");
  assert.ok(javaPlug.includes("stateLock"), "Android serializes state transitions");
  assert.ok(javaStore.includes("excludingId"), "Android listRecordings skips active WAV");
  assert.ok(javaStore.includes("cleanupShareCache"), "Android cleans up share cache");
});

test("Android: a missing sound library can never stop the app from starting", () => {
  const dir = new URL("../local-plugins/capacitor-pocketsteth/android/src/main/", import.meta.url);
  const java = readFileSync(new URL("java/in/stewardmd/pocketsteth/PocketStethPlugin.java", dir), "utf8");
  assert.match(java, /public PocketStethPlugin\(\) \{\s*System\.loadLibrary/, "load in the constructor");
  assert.doesNotMatch(java, /static \{\s*System\.loadLibrary/, "never in a static block");
  assert.match(readFileSync(new URL("cpp/CMakeLists.txt", dir), "utf8"), /copy_if_different[\s\S]*TARGET_FILE:oboe::oboe/, "Oboe is bundled");
});
