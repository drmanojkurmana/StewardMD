// Neûron (Neurology) is a specialty-engine host like Otós: only its loader loads at boot, it has a kill switch, every list
// that names the specialty modules knows it, and all four labs are open.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
const read = (f) => readFileSync(f, "utf8"), J = (f) => JSON.parse(read(f)), req = createRequire(import.meta.url);
const M = req("../neuron-models/lesion.js"), C = J("neuron/lesion/cases.json").cases;

test("app boot loads only neuron-loader.js, at the loader's own token, and every file it names exists", () => {
  const L = read("neuron-loader.js"), v = /var V = "(nrn\d+)"/.exec(L)[1];
  assert.deepEqual(read("index.html").match(/\/neuron[-.\w]*\.(js|css|mjs)\?v=\w+/g), ["/neuron-loader.js?v=" + v]);
  for (const f of L.match(/"[\w-]+\.(js|css)"/g).map((x) => x.slice(1, -1))) assert.ok(existsSync(f), f);
  for (const id of J("neuron/models.json").models) assert.ok(existsSync("neuron-models/" + id + ".js"), id);
});
test("a kill switch in the loader, the host and the Home tile; both levels free", () => {
  const h = read("home.js"), tile = h.slice(h.indexOf('act: "neuron"'), h.indexOf('act: "neuron"') + 220);
  assert.match(tile, /NEURON_LOADER\.enabled\(\)/); assert.match(read("neuron.js"), /flag: "smd_neuron"/);
  assert.match(read("neuron.js"), /levels: \{ free: \["mbbs", "resident"\] \}/);
});
test("everyone sees it (owner 2026-12-24); the switch and the link still hide it", () => {
  const run = (search, stored, owner) => { const G = { location: { search }, localStorage: { getItem: () => stored }, SMD_isOwner: () => owner }; new Function("window", read("neuron-loader.js"))(G); return G.NEURON_LOADER.enabled(); };
  assert.equal(run("", null, true), true); assert.equal(run("", null, false), true); assert.equal(run("", "1", false), true); assert.equal(run("", "0", true), false); assert.equal(run("?neuron=1", null, false), true); assert.equal(run("?neuron=0", null, true), false);
});
test("every list that names the specialty modules names Neûron", () => {
  for (const [f, re] of [["swipe-back.js", /window\.NEURON\.back\(\)/], ["swipe-back.js", /"OTOS", "NEURON"/], ["smd-loader.js", /smdNeuron: "think"/], ["review-desk.js", /NEURON_LOADER/], ["tool-groups.js", /\bneuron: \[/], ["search.js", /\bneuron: "neuron neurology/],
    ["onboard-persona.js", /neuron: \["Neûron"/], ["functions/_kits_share.js", /"neuron"/], ["functions/_module_access.js", /neuron: \{ name: "Neûron", plan: "free"/], ["smd-sso.js", /neuron: \{ name: "Neûron", plan: "free" \}/], ["scripts/build-www.sh", /cp -R neuron-models\/\./], ["scripts/apply-reviews.mjs", /neuron: \{ dir: "neuron"/]]) assert.match(read(f), re, f);
});
test("all four labs are open, and the Stroke Lab keeps its practice lines", () => {
  for (const f of ["lesion", "stroke", "eeg", "nerve"]) assert.ok(!/locked:/.test(read("neuron-" + f + ".js")), f);
  const s = read("neuron-stroke.js"); for (const x of ["This is not NIHSS certification", "Never enter a real patient", "Scans are coming", "Reports cannot teach you"]) assert.ok(s.includes(x), x);
});
test("Review Desk lists the four labs and an approval resolves to the ledger", async () => {
  const R = req("../review-desk.js"), A = await import("../scripts/apply-reviews.mjs");
  assert.deepEqual(R._tokosMore({ models: { lesion: M, stroke: {}, eeg: {}, nerve: {} } }, "neuron").map((x) => x.id), ["lesion", "stroke", "eeg", "nerve"].map((x) => "lab-" + x));
  for (const x of ["lesion", "stroke", "eeg", "nerve"]) assert.deepEqual(A.tokosTarget("lab-" + x, "/r", () => "{}", () => true, "neuron"), { files: [] });
  assert.equal(A.tokosTarget("lab-other", "/r", () => "{}", () => true, "neuron"), null);
  assert.match(A.tokosBump(["neuron"]), /^Neûron content changed: bump the cache token nrn\d+ -> nrn\d+/);
});
test("24 patients: 14 MBBS and 10 Resident, each a place the model knows, in both languages, with no answer in the story", () => {
  assert.equal(C.length, 24); assert.equal(C.filter((c) => c.level === "mbbs").length, 14); assert.equal(new Set(C.map((c) => c.spot)).size, 24);
  const ix = J("neuron/learn/index.json").lessons;
  for (const c of C) {
    const p = M.SPOTS[c.spot]; assert.ok(p, c.id); if (c.stage === "early") assert.ok(p.staged, c.id);
    for (const k of ["hook", "story", "why", "trap"]) { assert.ok(c[k].en, c.id + k); assert.ok(/[\u0900-\u097F]/.test(c[k].hi), c.id + " " + k); }
    assert.ok(!/capsule|thalam|chiasm|medulla|pons|midbrain|cerebell|cauda|plexus|syrin|Wallenberg|peroneal|radial/i.test(c.story.en + c.hook.en), c.id + " gives the answer away");
    assert.ok(ix[c.lesson], c.lesson); assert.ok(c.sources.length && c.sources.every((s) => /^https:\/\//.test(s.url)), c.id);
  }
});
test("a story that names a side agrees with the model", () => {
  const F = (c) => M.findings(M.lesion(c.spot, c.side, c.stage)), has = (id, re) => assert.ok(F(C.find((c) => c.spot === id)).some((x) => re.test(x)), id + " " + re);
  has("capsule", /^weak-arm-R$/); has("aca", /^weak-leg-L$/); has("parietal", /^neglect-L$/); has("thalamus", /^pin-V@L$/); has("occipital", /^field-R:lower-L\+upper-L$/); has("medulla-lateral", /^pin-C2-S5@L$/);
  has("cerebellum", /^ataxia-R$/); has("facial", /^face-whole-L$/); has("cord-hemi", /^weak-leg-R$/); has("cord-hemi", /^pin-T10-S5@L$/); has("radial", /^weak-wristExt-R$/); has("weber", /^third-L$/); has("weber", /^weak-arm-R$/);
  has("pons-ventral", /^weak-arm-L$/); has("medulla-medial", /^tongue-L$/); has("medulla-medial", /^weak-arm-R$/); has("plexus-upper", /^weak-shoulderAbd-L$/); has("plexus-lower", /^horner-R$/); has("peroneal", /^weak-ankleDorsi-L$/);
});
// Only the two stroke lessons may state a dose, and only one the owner has approved. 27 and 50 mg are the wrong answers of the dose-cap question.
const DOSE = /[\d.,]+\s?(?:mg\/kg|units\/kg|units|mg|mcg)\b(?!\/dL)/i, OK_DOSE = {
  "ne2-clot-drug": ["0.25 mg/kg", "25 mg", "0.9 mg/kg", "90 mg", "600 mg", "125 mg", "50 mg", "20 mg", "0.3 mg", "1,000 mg", "10 units", "27 mg"],
  "ne2-bleed-first-hour": ["10 mg", "50 units/kg"] };
test("44 lessons, valid, each with its own picture and Hindi; no doses and no dashes", () => {
  const ix = J("neuron/learn/index.json"), D = req("../specialty-data.js"), pics = new Set(); let n = 0;
  for (const u of ix.units) for (const id of u.lessons) {
    const l = J("neuron/learn/lessons/" + id + ".json"), p = "neuron/learn/" + l.see.diagram; n++;
    assert.deepEqual(D.validateLesson(l, {}), [], id); assert.ok(existsSync(p) && !pics.has(p), p); pics.add(p); assert.equal(l.level, u.level);
    assert.ok(/[\u0900-\u097F]/.test(l.idea.hi), id); assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(l)), id + " dash");
    assert.ok(OK_DOSE[id] || !DOSE.test(JSON.stringify(l)), id + " has a dose");
    for (const d of JSON.stringify(l).match(new RegExp(DOSE, "gi")) || []) assert.ok(OK_DOSE[id].includes(d), id + " unapproved dose " + d);
  }
  assert.equal(n, 44); assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(C))); assert.ok(!/\d\s?(mg|mcg|ml)\b/i.test(JSON.stringify(C)));
});
test("app files are ES5 and dash-free, and the module stays inside its file budget", () => {
  for (const f of ["neuron.js", "neuron-loader.js", "neuron-labs.js", "neuron-lesion.js", "neuron-lesion-art.js", "neuron-stroke.js", "neuron-eeg.js", "neuron-nerve.js", "neuron-bedside.js", ...readdirSync("neuron-models").map((f) => "neuron-models/" + f)]) {
    const s = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
    assert.ok(!/(^|[^.\w"'])(let|const) ([\w$]+ ?[=;,]|[\w$]+ (of|in) |[{[])|=>|`/.test(s), f + " is ES5"); assert.ok(!/[\u2013\u2014]/.test(read(f)), f + " dash");
  }
  let n = 0, b = 0; const walk = (d) => readdirSync(d).forEach((x) => { const p = d + "/" + x, t = statSync(p); if (t.isDirectory()) walk(p); else { n++; b += t.size; } }); walk("neuron"); walk("neuron-models");
  assert.ok(n <= 450, n + " files"); assert.ok(b < 9e6, b + " bytes"); // 25 December 2026: 4e6 until the 3D brain, spine and dissected body (3 MB) and the 3D people with their stool and hammer (3.3 MB) came into the app
});
