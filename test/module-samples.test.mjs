/* test/module-samples.test.mjs: "free sample, full on any paid plan" for six learning modules.
 * Flag off = everything open (today's behaviour). Flag on + free = sample only. Flag on + paid = everything.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/module-samples.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const require = createRequire(import.meta.url);

// One fake window per case. env: flag ("1" | undefined), query, pro, early, bodyPro, isPro (live answer).
function world(env = {}) {
  const store = {};
  if (env.flag != null) store.smd_module_samples = env.flag;
  const shown = [];
  const win = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    location: { search: env.query || "" },
    SMD_PRO: {
      isProSync: () => !!env.pro,
      hasEarlyAccess: () => !!env.early,
      isPro: () => Promise.resolve(!!env.livePro),
    },
    SMD_PRO_NOTICE: { show: (k) => shown.push(k) },
    document: { body: { classList: { contains: (c) => c === "pro-verified" && !!env.bodyPro } } },
  };
  new Function("window", src("module-samples.js"))(win);
  return { S: win.SMD_MODULE_SAMPLES, win, shown };
}

test("flag off: nothing is limited, for a free account too", () => {
  const { S } = world({});
  assert.equal(S.on(), false);
  assert.equal(S.active(), false);
  assert.equal(S.unitLocked(5), false);
  assert.equal(S.caseLocked(99), false);
  assert.equal(S.ecgLocked(99), false);
});

test("flag explicitly 0 or junk is off", () => {
  assert.equal(world({ flag: "0" }).S.active(), false);
  assert.equal(world({ flag: "true" }).S.active(), false);
});

test("flag on + free: first unit, first cases, first ECG lessons only", () => {
  const { S } = world({ flag: "1" });
  assert.equal(S.active(), true);
  assert.equal(S.unitLocked(0), false);
  assert.equal(S.unitLocked(1), true);
  assert.equal(S.caseLocked(S.LIMITS.cases - 1), false);
  assert.equal(S.caseLocked(S.LIMITS.cases), true);
  assert.equal(S.caseLocked(S.LIMITS.endoCases, S.LIMITS.endoCases), true);
  assert.equal(S.caseLocked(S.LIMITS.endoCases - 1, S.LIMITS.endoCases), false);
  assert.equal(S.ecgLocked(S.LIMITS.ecg - 1), false);
  assert.equal(S.ecgLocked(S.LIMITS.ecg), true);
});

test("?modulesamples=1 turns it on for the load, =0 overrides a stored 1", () => {
  assert.equal(world({ query: "?modulesamples=1" }).S.active(), true);
  assert.equal(world({ flag: "1", query: "?modulesamples=0" }).S.active(), false);
});

test("flag on + paid: everything is open, by every paid signal", () => {
  for (const env of [{ pro: true }, { early: true }, { bodyPro: true }]) {
    const { S } = world({ flag: "1", ...env });
    assert.equal(S.on(), true);
    assert.equal(S.paid(), true, JSON.stringify(env));
    assert.equal(S.active(), false);
    assert.equal(S.unitLocked(9), false);
    assert.equal(S.caseLocked(99), false);
    assert.equal(S.ecgLocked(99), false);
  }
});

test("deny opens the module's own reason key, never a shared one", () => {
  const { S, shown } = world({ flag: "1" });
  ["ophthalmos", "tokos", "narke", "endovision", "kardiqx", "research"].forEach((m) => S.deny(m));
  assert.deepEqual(shown, ["ophthalmos-sample", "tokos-sample", "narke-sample", "endovision-sample", "kardiqx-sample", "research-sample"]);
  const notice = src("pro-notice.js");
  shown.forEach((k) => assert.ok(notice.includes('"' + k + '"'), "pro-notice has a label for " + k));
});

test("deny with a retry asks the live plan: a paid answer re-runs the door, a free one explains", async () => {
  const paidNow = world({ flag: "1", livePro: true });
  let ran = 0;
  // the live answer flips the verdict, as account.js does once /billing/status says Pro
  paidNow.win.SMD_PRO.isPro = () => { paidNow.win.SMD_PRO.isProSync = () => true; return Promise.resolve(true); };
  paidNow.S.deny("tokos", () => { ran++; });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(ran, 1);
  assert.deepEqual(paidNow.shown, []);

  const free = world({ flag: "1", livePro: false });
  free.S.deny("tokos", () => { ran++; });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(ran, 1);
  assert.deepEqual(free.shown, ["tokos-sample"]);
});

test("Ophthalmos (patched from outside, its files stay byte-identical): flag off open; on + free sample; paid all", () => {
  const core = require("../ophthalmos-core.js");
  const load = (env) => {
    const w = world(env);
    w.win.OPHTHALMOS_CORE = core;
    new Function("window", src("ophthalmos-data.js"))(w.win);
    const ran = [];
    w.win.OPHTHALMOS = {
      _internal: { ACTIONS: { lesson: (b) => ran.push("lesson:" + b.getAttribute("data-l")), mcqstart: () => ran.push("mcqstart") } },
      _learn: { _w: { ix: { units: [{ lessons: ["a1", "a2"] }, { lessons: ["b1"] }] } } },
    };
    new Function("window", src("module-samples-ophthalmos.js"))(w.win);
    return { D: w.win.OPHTHALMOS_DATA, A: w.win.OPHTHALMOS._internal.ACTIONS, ran, shown: w.shown };
  };
  const btn = (id) => ({ getAttribute: (k) => (k === "data-l" ? id : null) });
  const cfg = { access: { freeLevels: ["foundation"], freeCases: 10 } };
  const track = { id: "oct" };
  const deck = { items: Array.from({ length: 40 }, (_, i) => ({ id: "x" + i, a: "a" })) };

  const off = load({});
  assert.equal(off.D.caseLocked(cfg, 9, false), false);
  assert.equal(off.D.caseLocked(cfg, 10, false), true);
  assert.equal(off.D.levelDeck(track, deck, "foundation").items.length, 40);
  off.A.lesson(btn("b1")); off.A.mcqstart();
  assert.deepEqual(off.ran, ["lesson:b1", "mcqstart"]);
  assert.deepEqual(off.shown, []);

  const free = load({ flag: "1" });
  assert.equal(free.D.caseLocked(cfg, 4, false), false);
  assert.equal(free.D.caseLocked(cfg, 5, false), true);
  assert.equal(free.D.levelDeck(track, deck, "foundation").items.length, 5);
  free.A.lesson(btn("a2")); free.A.lesson(btn("b1")); free.A.lesson(btn("nope")); free.A.mcqstart();
  assert.deepEqual(free.ran, ["lesson:a2"]);
  assert.deepEqual(free.shown, ["ophthalmos-sample", "ophthalmos-sample", "ophthalmos-sample"]);

  const paid = load({ flag: "1", pro: true });
  assert.equal(paid.D.caseLocked(cfg, 30, true), false);
  assert.equal(paid.D.levelDeck(track, deck, "foundation").items.length, 40);
  paid.A.lesson(btn("b1")); paid.A.mcqstart();
  assert.deepEqual(paid.ran, ["lesson:b1", "mcqstart"]);
});

test("wiring: every door is behind the helper, and flag-off code is untouched", () => {
  const need = {
    "specialty-learn.js": ["sampleLocked(id)", "I.sampleDeny()"],
    "specialty-shell.js": ["cfg.sample && G.SMD_MODULE_SAMPLES", "slice(0, G.SMD_MODULE_SAMPLES.LIMITS.cases)"],
    "specialty-bank.js": ["I.sample && I.sample()"],
    "specialty-tools.js": ["I.sample && I.sample()"],
    "module-samples-ophthalmos.js": ["S.deny(\"ophthalmos\")", "S.active()"],
    "endolab.js": ["sampleLocked(id)", 'deny("endovision")'],
    "kardiox-screens.js": ["ecgSampleLocked", 'deny("kardiqx")'],
    "research.js": ["sampleBlocked()", '"/v1/projects"'],
    "research-screen-projects.js": ["sampleBlocked()"],
  };
  for (const [f, bits] of Object.entries(need)) bits.forEach((b) => assert.ok(src(f).includes(b), f + " must contain " + b));
  // Ophthalmos files are untouched (byte identity with the module repo) and the patch loads last in its lazy block.
  const html = src("index.html");
  assert.match(html, /"\/eye-exam-hub\.js\?v=acc1","\/module-samples-ophthalmos\.js\?v=ms1"\]\)/);
  assert.match(html, /<script src="\/module-samples\.js\?v=ms1" defer><\/script>/);
  // Only the three engine hosts the owner named opt in; Neuron, Osteon, Otos and Psyche never do.
  for (const h of ["tokos", "narke", "kardia"]) assert.match(src(h + ".js"), /sample: true, proFeature/);
  for (const h of ["neuron", "osteon", "otos", "psyche"]) assert.doesNotMatch(src(h + ".js"), /sample: true/);
  // RadioAnatome and AnatoMotion stay free: none of their files may call the helper.
  for (const f of ["atlas.js", "anatomotion.js"]) { try { assert.doesNotMatch(src(f), /SMD_MODULE_SAMPLES/); } catch (e) { if (e.code === "ENOENT") continue; throw e; } }
});

test("server registry knows learning_full on the paid tiers", async () => {
  const F = await import("../functions/_features.js");
  const e = F.registryEntry("learning_full");
  assert.ok(e);
  assert.equal(e.label, "Full learning modules");
  assert.deepEqual(e.tiers, F.registryEntry("clinix_all").tiers);
  assert.ok(!e.tiers.includes("free"));
});

test("new copy has no em dash and the new client code is ES5", () => {
  const lines = (f) => src(f).split("\n");
  assert.ok(!src("module-samples.js").includes("\u2014"));
  const notice = lines("pro-notice.js").filter((l) => l.includes("-sample"));
  notice.forEach((l) => assert.ok(!l.includes("\u2014") && !/[\u{1F300}-\u{1FAFF}]/u.test(l)));
  const m = src("module-samples.js");
  assert.doesNotMatch(m, /=>|\blet\s|\bconst\s|`/);
});
