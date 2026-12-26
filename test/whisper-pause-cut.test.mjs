/* test/whisper-pause-cut.test.mjs - the pause cutter of the Android and iPhone voice plugin (PauseCut.java, PauseCut.swift).
 * Runs the real code where a compiler is present (Java in CI, both on the Mac) and skips where it is not.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const P = fileURLToPath(new URL("../local-plugins/capacitor-whisper/", import.meta.url));
const JAVA = P + "android/src/main/java/in/stewardmd/whisper/", IOS = P + "ios/Sources/WhisperPlugin/";
const dir = mkdtempSync(join(tmpdir(), "pausecut-"));
const jbr = "/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/";
const works = (cmd, args) => { try { execFileSync(cmd, args, { stdio: "ignore" }); return true; } catch { return false; } };
const jbin = works("javac", ["-version"]) ? "" : works(jbr + "javac", ["-version"]) ? jbr : null;

// [seconds, loudness] parts as 16 kHz sound; loud parts are a tone, quiet ones a faint hiss.
function sound(parts) {
  const out = []; let r = 7;
  for (const [sec, amp] of parts) for (let i = 0; i < sec * 16000; i++) { r = (r * 16807) % 2147483647; out.push(amp ? amp * Math.sin(i / 9) : (r / 2147483647 - 0.5) * 0.002); }
  const f = join(dir, "s" + Math.random().toString(36).slice(2) + ".raw"); writeFileSync(f, Buffer.from(new Float32Array(out).buffer)); return f;
}
const CASES = {
  short: [[4, 0.2], [1, 0]],                                   // under 5 s: wait
  smallPause: [[6, 0.2], [0.45, 0], [2, 0.2]],                 // a small pause at 6 s: wait for a longer one
  turnChange: [[6, 0.2], [0.9, 0], [1, 0.2]],                  // a long pause: cut in its middle
  fullWindow: [[6, 0.2], [0.4, 0], [4, 0.2], [0.6, 0], [4.2, 0.2]], // 15 s with small pauses: the longest wins
  noPause: [[9, 0.2], [0.2, 0.05], [6, 0.2]],                  // 15 s without one: the quietest moment
  silence: [[16, 0]],
  steady: [[16, 0.2]],                                         // talk without a gap: never thrown away
};
const files = Object.values(CASES).map(sound);

function java() {
  const src = join(dir, "in/stewardmd/whisper"); mkdirSync(src, { recursive: true }); copyFileSync(JAVA + "PauseCut.java", join(src, "PauseCut.java"));
  writeFileSync(join(src, "Run.java"), `package in.stewardmd.whisper; import java.nio.*; import java.nio.file.*;
    public class Run { public static void main(String[] v) throws Exception { for (String f : v) { FloatBuffer b = ByteBuffer.wrap(Files.readAllBytes(Paths.get(f))).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer(); float[] a = new float[b.remaining()]; b.get(a); for (int[] c : new int[][] { PauseCut.find(a), PauseCut.find(a, 67, 266, 15) }) System.out.println(c == null ? "wait" : c[0] + " " + c[1] + " " + c[2]); } } }`);
  execFileSync(jbin + "javac", ["-d", dir, join(src, "PauseCut.java"), join(src, "Run.java")]);
  return execFileSync(jbin + "java", ["-cp", dir, "in.stewardmd.whisper.Run", ...files], { encoding: "utf8" }).trim().split("\n");
}

test("cuts at long pauses, waits at small ones, never past 15 s, skips silence", { skip: jbin === null && "no Java here" }, () => {
  const got = Object.fromEntries(Object.keys(CASES).map((k, i) => [k, i]).map(([k, i], _, all) => [k, (java.out ||= java())[2 * i]]));
  const sec = (k) => got[k].split(" ").map((v) => v / 16000), near = (a, b, d = 0.06) => assert.ok(Math.abs(a - b) <= d, a + " is not near " + b);
  assert.equal(got.short, "wait"); assert.equal(got.smallPause, "wait");
  near(sec("turnChange")[0], 6.45); near(sec("turnChange")[2], 6.15);
  near(sec("fullWindow")[0], 10.7);
  near(sec("noPause")[0], 9.1, 0.1);
  assert.ok(sec("steady")[2] - sec("steady")[1] >= 8 && sec("steady")[2] <= 15.1);
  assert.equal(got.silence.split(" ").slice(1).join(" "), "0 0"); assert.ok(sec("silence")[0] >= 5);
});

test("live dictation cuts sooner: after 2 s at a short pause, never past 8 s", { skip: jbin === null && "no Java here" }, () => {
  const got = Object.keys(CASES).map((k, i) => (java.out ||= java())[2 * i + 1]), cut = (k) => got[Object.keys(CASES).indexOf(k)].split(" ")[0] / 16000;
  assert.ok(Math.abs(cut("short") - 4.5) < 0.06); assert.ok(Math.abs(cut("turnChange") - 6.45) < 0.06); assert.ok(cut("steady") >= 4 && cut("steady") <= 16);
});

test("iPhone and Android cut at the same samples", { skip: (jbin === null || process.platform !== "darwin" || !works("xcrun", ["-f", "swiftc"])) && "needs Java and Swift" }, () => {
  copyFileSync(IOS + "PauseCut.swift", join(dir, "PauseCut.swift"));
  writeFileSync(join(dir, "main.swift"), `import Foundation
for f in CommandLine.arguments.dropFirst() { let a = FileManager.default.contents(atPath: f)!.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }; for r in [PauseCut.find(a), PauseCut.find(a, lo: 67, hi: 266, longPause: 15)] { if let c = r { print(c.cut, c.from, c.to) } else { print("wait") } } }`);
  execFileSync("xcrun", ["swiftc", "-O", join(dir, "PauseCut.swift"), join(dir, "main.swift"), "-o", join(dir, "sw")]);
  assert.deepEqual(execFileSync(join(dir, "sw"), files, { encoding: "utf8" }).trim().split("\n"), java.out ||= java());
});

test("new plugin methods are registered last: the list is positional", () => {
  const ios = readFileSync(IOS + "WhisperPlugin.swift", "utf8"), names = [...ios.matchAll(/CAPPluginMethod\(name: "(\w+)"/g)].map((m) => m[1]);
  assert.equal(names.at(-1), "flushAtPause");
  assert.equal([...readFileSync(JAVA + "WhisperPlugin.java", "utf8").matchAll(/public void (\w+)\(PluginCall/g)].at(-1)[1], "flushAtPause");
});
