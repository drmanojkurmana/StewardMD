/* test/voice-ambient-telugu-window.test.mjs - the Telugu model gets a shorter window, everything else keeps 15 s.
 * Why: dense Telugu windows of 11-15 s hit whisper's text limit and lose their last words.
 * Drives the real SMD_AMBIENT engine with a fake SMD_VOICE and a fake clock.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../voice-ambient.js", import.meta.url), "utf8");

// say(n) = what the n-th window hears; route(lang) = the app's model for that language.
function run({ say, route, flag, minutes = 4, refineEveryChunks = 8, error }) {
  let now = 0, timers = [], id = 0, n = 0;
  const windows = [], refines = [];
  const root = {
    console: { info() {} },
    localStorage: { getItem: (k) => (k === "smd_scribe_te_window" ? flag || null : null) },
    setTimeout(fn, ms) { timers.push({ id: ++id, at: now + ms, fn }); return id; },
    clearTimeout(x) { timers = timers.filter((t) => t.id !== x); },
  };
  root.SMD_VOICE = {
    pickModel: route,
    listen(o) {
      if (error && o.engine === "clinical") { o.onError("clinical-unavailable"); return null; }
      const start = now, k = n++;
      o.onState("recording");
      return { stop() { windows.push({ ms: now - start, model: o.model, engine: o.engine }); o.onFinal(say(k)); } };
    },
  };
  new Function("window", "self", "globalThis", "setTimeout", "clearTimeout", SRC)(root, root, root, root.setTimeout, root.clearTimeout);
  root.SMD_AMBIENT.start({ speaker: "doctor", language: "auto", chunkMs: 15000, refineEveryChunks, getState: () => ({}), onRefine: () => refines.push(now) });
  while (timers.length) {
    timers.sort((a, b) => a.at - b.at);
    const t = timers.shift();
    if (t.at > minutes * 60000) break;
    now = t.at; t.fn();
  }
  return { windows, refines, api: root.SMD_AMBIENT };
}
const route = (l) => (l === "en" || l === "hi" ? "small-q8_0" : "telugu-small-q8_0");
const TE = () => "జ్వరం ఎన్ని రోజుల నుంచి ఉంది";
const EN = (k) => "patient reports fever number " + k;

test("Telugu windows are 10 s", () => {
  const { windows } = run({ say: TE, route });
  assert.ok(windows.length > 20);
  assert.ok(windows.every((w) => w.ms === 10000 && w.model === "telugu-small-q8_0"));
});

test("English goes back to 15 s once it is heard", () => {
  const { windows } = run({ say: EN, route });
  assert.equal(windows[0].ms, 10000); // Auto opens on the Telugu model
  assert.ok(windows.slice(1).every((w) => w.ms === 15000 && w.model === "small-q8_0"));
});

test("a session that switches language changes window with it", () => {
  const { windows } = run({ say: (k) => (k % 2 ? TE() : EN(k)), route });
  assert.deepEqual(windows.slice(1, 5).map((w) => w.ms), [15000, 10000, 15000, 10000]);
});

test("the note is redrafted on the same clock, not more often", () => {
  const every2min = run({ say: TE, route, minutes: 9 }).refines;
  assert.deepEqual(every2min, [120000, 240000, 360000, 480000]);
  const live = run({ say: TE, route, minutes: 2.1, refineEveryChunks: 2 }).refines;
  assert.deepEqual(live, [30000, 60000, 90000, 120000]);
});

test("flag off keeps 15 s everywhere", () => {
  const { windows, refines } = run({ say: TE, route, flag: "0", minutes: 4.1 });
  assert.ok(windows.every((w) => w.ms === 15000));
  assert.deepEqual(refines, [120000, 240000]);
});

test("the phone's own dictation keeps 15 s", () => {
  const { windows } = run({ say: TE, route, error: true });
  assert.ok(windows.length && windows.every((w) => w.engine === "fast" && w.ms === 15000));
});

test("a caller asking for a shorter window is respected", () => {
  const { api } = run({ say: TE, route, minutes: 0.1 });
  assert.equal(api.windowMs("telugu-small-q8_0", "clinical", 6000), 6000);
  assert.equal(api.windowMs(undefined, "clinical", 15000), 15000);
});
