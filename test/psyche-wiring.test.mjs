// Psychē (Psychiatry) is a specialty-engine host like Neûron: only its loader loads at boot, it has a kill switch, and every
// list that names the specialty modules knows it.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const read = (f) => readFileSync(f, "utf8"), req = createRequire(import.meta.url);

test("app boot loads only psyche-loader.js, at the loader's own token, and every file it names exists", () => {
  const L = read("psyche-loader.js"), v = /V = "(psy\d+)"/.exec(L)[1];
  assert.deepEqual(read("index.html").match(/\/psyche[-.\w]*\.(js|css|mjs)\?v=\w+/g), ["/psyche-loader.js?v=" + v]);
  for (const f of L.match(/"[\w-]+\.(js|css)"/g).map((x) => x.slice(1, -1))) assert.ok(existsSync(f), f);
});
test("hidden by default; the switch or the link shows it", () => {
  const run = (search, stored) => { const G = { location: { search }, localStorage: { getItem: () => stored }, SMD_isOwner: () => false }; new Function("window", read("psyche-loader.js"))(G); return G.PSYCHE_LOADER.enabled(); };
  assert.equal(run("", null), false, "hidden until a psychiatrist has checked it"); assert.equal(run("", "1"), true); assert.equal(run("?psyche=1", null), true); assert.equal(run("", "0"), false); assert.equal(run("?psyche=0", "1"), false);
  const h = read("home.js"), i = h.indexOf('act: "psyche"'); assert.match(h.slice(i, i + 260), /PSYCHE_LOADER\.enabled\(\)/);
});
test("every list that names the specialty modules names Psychē", () => {
  for (const [f, re] of [["swipe-back.js", /window\.PSYCHE\.back\(\)/], ["swipe-back.js", /"NEURON", "PSYCHE"/], ["smd-loader.js", /smdPsyche: "think"/], ["smd-loader.js", /"psy-root": "think"/], ["review-desk.js", /PSYCHE_LOADER/], ["tool-groups.js", /\bpsyche: \[/], ["search.js", /\bpsyche: "psyche psychiatry/],
    ["onboard-persona.js", /psyche: \["Psychē"/], ["onboard-tales.js", /psyche: \["Psychē"/], ["functions/_kits_share.js", /"psyche"/], ["functions/_module_access.js", /psyche: \{ name: "Psychē", plan: "free"/], ["smd-sso.js", /psyche: \{ name: "Psychē", plan: "free" \}/], ["scripts/build-www.sh", /cp -R psyche\/\./], ["scripts/apply-reviews.mjs", /psyche: \{ dir: "psyche"/]]) assert.match(read(f), re, f);
});
test("Review Desk lists the lessons and the four content files, and an approval resolves to the ledger", async () => {
  const R = req("../review-desk.js"), A = await import("../scripts/apply-reviews.mjs"), ids = R._tokosMore({ learn: JSON.parse(read("psyche/learn/index.json")) }, "psyche").map((x) => x.id);
  assert.deepEqual(ids, ["unit-ps1", "unit-ps2", "lab-duty", "lab-clinic", "lab-tests", "lab-mse"]);
  for (const x of ["duty", "clinic", "tests", "mse"]) assert.deepEqual(A.tokosTarget("lab-" + x, ".", (f) => read(f), (f) => existsSync(f), "psyche"), { files: [] });
  assert.equal(A.tokosTarget("lab-other", ".", (f) => read(f), (f) => existsSync(f), "psyche"), null); assert.match(A.tokosBump(["psyche"]), /^Psychē content changed: bump the cache token psy\d+ -> psy\d+/);
});
test("patient labels stay out of notifications and out of plain storage", () => {
  const ui = read("psyche-ui.js"), cl = read("psyche-clinic.js"), t = read("psyche-tasks.js"); assert.match(ui, /SMD_CLINIC_CRYPTO/); assert.ok(!/localStorage/.test(cl) && !/localStorage|lsSet/.test(t));
  for (const m of cl.matchAll(/P\.notify\(([^;]+);/g)) assert.ok(!/label/.test(m[1]), m[1]);
  assert.ok(!/fetch\(/.test(cl + t + read("psyche-tests.js") + read("psyche-move.js")), "nothing is sent anywhere");
});
test("the shared engine still has its old tabs for the other modules", () => { const s = read("specialty-learn.js"); assert.match(s, /tabOrder/); assert.ok(!/tabOrder/.test(read("neuron.js") + read("otos.js") + read("tokos.js"))); });
test("every icon the module names is one the app draws", () => {
  const h = read("home.js"), used = new Set(JSON.parse(read("psyche/duty.json")).calls.map((c) => c.icon));
  for (const f of ["psyche.js", "psyche-ui.js", "psyche-duty.js", "psyche-clinic.js", "psyche-tests.js", "psyche-tasks.js", "psyche-move.js", "psyche-mse.js"]) for (const m of read(f).matchAll(/icon: ?"(\w+)"|ico\("(\w+)"\)|row\("tpers", "\w+", "(\w+)"/g)) used.add(m[1] || m[2] || m[3]);
  assert.ok(used.size > 15); for (const u of used) assert.match(h, new RegExp(`["']?\\b${u}\\b["']?\\s*:`), u);
});
