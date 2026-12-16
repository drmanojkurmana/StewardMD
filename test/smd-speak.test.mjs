/* smd-speak.js: the app's one voice. Phonon 31M (PREP_VOICE) when ready, the system voice until then, never waiting.
 * node --test test/smd-speak.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const P = createRequire(import.meta.url)("../smd-speak.js");

test("chunks: sentences, markdown stripped, long ones split at a space", () => {
  assert.deepEqual(P.chunks("**pH** first. Then PaCO2!"), ["pH first.", "Then PaCO2!"]);
  assert.deepEqual(P.chunks(""), []);
  const long = P.chunks("word ".repeat(120), 100);
  assert.ok(long.length > 1 && long.every((c) => c.length <= 100));
});

function boot(voice) {
  const said = [], sys = [];
  const G = {
    document: { querySelector: () => ({}), createElement: () => ({}), head: { appendChild() {} } },
    PREP_VOICE: voice,
    speechSynthesis: { speak(u) { sys.push(u.text); setTimeout(() => u.onend && u.onend(), 0); }, cancel() {} },
    SpeechSynthesisUtterance: function (t) { this.text = t; }
  };
  new Function("window", read("smd-speak.js"))(G);
  return { S: G.SMD_SPEAK, said, sys };
}
const phonon = (ready, said, opts = {}) => ({ available: () => true, usable: () => ready, saved: () => true, init: () => Promise.resolve(ready), download: () => Promise.resolve(), unlock() {}, stop() {}, prefetch() {},
  say: (t) => { if (opts.fail) return Promise.reject(new Error("audio")); said.push(t); return Promise.resolve(); } });

test("Phonon speaks when it is ready", async () => {
  const said = [];
  const { S, sys } = boot(phonon(true, said));
  await S.say("One. Two.");
  assert.deepEqual(said, ["One.", "Two."]);
  assert.deepEqual(sys, []);
  assert.equal(S.engine(), "phonon");
});

test("until Phonon is ready the system voice speaks at once (no waiting)", async () => {
  const said = [];
  const { S, sys } = boot(phonon(false, said));
  await S.say("Hello there.");
  assert.deepEqual(said, []);
  assert.deepEqual(sys, ["Hello there."]);
  assert.equal(S.engine(), "system");
});

test("a sentence Phonon fails on is read by the system voice", async () => {
  const { S, sys } = boot(phonon(true, [], { fail: true }));
  await S.say("Fallback please.");
  assert.deepEqual(sys, ["Fallback please."]);
});

test("stop ends speech: speaking() is false and later sentences are dropped", async () => {
  const said = [];
  const { S } = boot(phonon(true, said));
  const p = S.say("A. B. C.");
  S.stop();
  await p;
  assert.equal(S.speaking(), false);
  assert.ok(said.length <= 1);
});

test("wiring: PrepReels, CliniX and FundX speak through SMD_SPEAK; Code Blue keeps its instant system voice", () => {
  assert.match(read("index.html"), /<script src="\/smd-speak\.js\?v=[^"]+" defer><\/script>/);
  assert.match(read("prep-medigram.js"), /G\.SMD_SPEAK\.say\(/);
  assert.doesNotMatch(read("prep-medigram.js"), /speechSynthesis/);
  assert.match(read("clinix-screens.js"), /SP\.say\(txt, \{ natural: true/, "the CliniX spoken script reads the PrepNucleus way");
  assert.match(read("fundx.js"), /window\.SMD_SPEAK\.say\(text/);
  assert.match(read("prep-voice.js"), /if \(G\.PREP_VOICE\) return;/, "a second copy of prep-voice.js never replaces the loaded model");
  assert.doesNotMatch(read("codeblue-audio.js"), /SMD_SPEAK/);
});

/* Natural reads: the PrepNucleus Voice mode way (CliniX spoken script, owner 2026-12-16).
   Wait for Phonon (showing a first download's progress), one voice per read, system voice only as a fallback. */
function loadingVoice(said, opts = {}) {
  let st = opts.state || "loading";
  return { available: () => true, state: () => st, usable: () => st === "ready", saved: () => !!opts.saved, progress: () => 0,
    init: () => Promise.resolve(st === "ready"), unlock() {}, stop() {}, prefetch() {},
    download: (cb) => { if (cb) { cb(0.4); cb(1); } st = opts.failDownload ? "error" : "ready"; return opts.failDownload ? Promise.reject(new Error("net")) : Promise.resolve(); },
    say: (t) => { if (opts.failAll) return Promise.reject(new Error("audio")); said.push(t); return Promise.resolve(); } };
}

test("voiceChoice matches PrepNucleus: phonon when ready, wait while loading, system on error or none", () => {
  assert.equal(P.voiceChoice(null), "system");
  assert.equal(P.voiceChoice({ available: false }), "system");
  assert.equal(P.voiceChoice({ available: true, state: "error" }), "system");
  assert.equal(P.voiceChoice({ available: true, state: "ready", usable: true }), "phonon");
  assert.equal(P.voiceChoice({ available: true, state: "ready", usable: false }), "system");
  assert.equal(P.voiceChoice({ available: true, state: "loading" }), "wait");
  assert.ok(P.watchdogMs("x".repeat(10000), 1) <= 60000);
});

test("natural read waits for the first download, reports its progress, then Phonon reads it all", async () => {
  const said = [], seen = [];
  const { S, sys } = boot(loadingVoice(said));
  await S.say("One. Two.", { natural: true, onProgress: (p) => seen.push(p) });
  assert.deepEqual(said, ["One.", "Two."]);
  assert.deepEqual(sys, [], "no phone voice while the natural voice loads");
  assert.deepEqual(seen, [0, 0.4, 1, null]);
  assert.equal(S.engine(), "phonon");
});

test("natural read with the voice already saved loads quietly (no progress card)", async () => {
  const said = [], seen = [];
  const { S } = boot(loadingVoice(said, { saved: true }));
  await S.say("Quiet.", { natural: true, onProgress: (p) => seen.push(p) });
  assert.deepEqual(said, ["Quiet."]);
  assert.deepEqual(seen, [null]);
});

test("natural read falls back to the system voice when the download fails", async () => {
  const said = [];
  const { S, sys } = boot(loadingVoice(said, { failDownload: true }));
  await S.say("Back up.", { natural: true });
  assert.deepEqual(said, []);
  assert.deepEqual(sys, ["Back up."]);
});

test("natural read: Phonon failing twice moves the rest of the read to the system voice", async () => {
  const { S, sys } = boot(loadingVoice([], { state: "ready", failAll: true }));
  await S.say("A one. B two.", { natural: true });
  assert.deepEqual(sys, ["A one.", "B two."]);
});
