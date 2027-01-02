// Ostéon (Orthopaedics) is a specialty-engine host like Neûron: only its loader loads at boot, it has a kill switch, and every
// list that names the specialty modules knows it.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const read = (f) => readFileSync(f, "utf8"), req = createRequire(import.meta.url);

test("app boot loads only osteon-loader.js, at the loader's own token, and every file it names exists", () => {
  const L = read("osteon-loader.js"), v = /V = "(ost\d+)"/.exec(L)[1];
  assert.deepEqual(read("index.html").match(/\/osteon[-.\w]*\.(js|css|mjs)\?v=\w+/g), ["/osteon-loader.js?v=" + v]);
  for (const f of L.match(/"[\w-]+\.(js|css)"/g).map((x) => x.slice(1, -1))) assert.ok(existsSync(f), f);
});
test("shown by default; the switch or the link hides it", () => {
  const run = (search, stored) => { const G = { location: { search }, localStorage: { getItem: () => stored }, SMD_isOwner: () => false }; new Function("window", read("osteon-loader.js"))(G); return G.OSTEON_LOADER.enabled(); };
  assert.equal(run("", null), true, "shown to every doctor"); assert.equal(run("", "1"), true); assert.equal(run("?osteon=1", null), true); assert.equal(run("", "0"), false); assert.equal(run("?osteon=0", "1"), false);
  const h = read("home.js"), i = h.indexOf('act: "osteon"'); assert.match(h.slice(i, i + 260), /OSTEON_LOADER\.enabled\(\)/);
});
test("every list that names the specialty modules names Ostéon", () => {
  for (const [f, re] of [["swipe-back.js", /window\.OSTEON\.back\(\)/], ["swipe-back.js", /"PSYCHE", "OSTEON"/], ["smd-loader.js", /smdOsteon: "scope"/], ["smd-loader.js", /"ost-root": "scope"/], ["review-desk.js", /OSTEON_LOADER/], ["tool-groups.js", /\bosteon: \[/], ["search.js", /\bosteon: "osteon orthopaedics/],
    ["onboard-persona.js", /osteon: \["Ostéon"/], ["onboard-tales.js", /osteon: \["Ostéon"/], ["functions/_kits_share.js", /"osteon"/], ["functions/_module_access.js", /osteon: \{ name: "Ostéon", plan: "free"/], ["smd-sso.js", /osteon: \{ name: "Ostéon", plan: "free" \}/], ["scripts/build-www.sh", /cp -R osteon\/\./], ["scripts/apply-reviews.mjs", /osteon: \{ dir: "osteon"/]]) assert.match(read(f), re, f);
});
test("Review Desk lists the lessons and the five content files, and an approval resolves to the ledger", async () => {
  const R = req("../review-desk.js"), A = await import("../scripts/apply-reviews.mjs"), ids = R._tokosMore({ learn: JSON.parse(read("osteon/learn/index.json")) }, "osteon").map((x) => x.id);
  assert.deepEqual(ids, ["unit-os1", "unit-os2", "lab-duty", "lab-fractures", "lab-clinic", "lab-tools", "lab-films"]);
  for (const x of ["duty", "fractures", "clinic", "tools", "films"]) assert.deepEqual(A.tokosTarget("lab-" + x, ".", (f) => read(f), (f) => existsSync(f), "osteon"), { files: [] });
  assert.equal(A.tokosTarget("lab-other", ".", (f) => read(f), (f) => existsSync(f), "osteon"), null); assert.match(A.tokosBump(["osteon"]), /^Ostéon content changed: bump the cache token ost\d+ -> ost\d+/);
});
test("patient labels stay out of notifications and out of plain storage, and no picture leaves the phone", () => {
  const ui = read("osteon-ui.js"), cl = read("osteon-clinic.js"), du = read("osteon-duty.js"), ms = read("osteon-measure.js"); assert.match(ui, /SMD_CLINIC_CRYPTO/); assert.ok(!/localStorage|lsSet/.test(cl + ms));
  for (const m of (cl + du + read("osteon-tools.js")).matchAll(/P\.notify\(([^;]+);/g)) assert.ok(!/label|\.bed/.test(m[1]), m[1]);
  assert.ok(!/fetch\(|XMLHttp|toDataURL/.test(cl + du + ms + read("osteon-tools.js") + read("osteon-bones.js")), "nothing is sent anywhere"); assert.match(ms, /revokeObjectURL/);
});
test("Quiz leaves the tab bar only for a host that asks, and stays one tap away in Learn", () => { const s = read("specialty-learn.js"); assert.match(s, /hideTabs/); assert.match(s, /quizCard\(\) \+/); assert.ok(!/hideTabs/.test(["neuron", "otos", "tokos", "psyche", "narke", "kardia"].map((f) => read(f + ".js")).join(""))); assert.match(read("osteon.js"), /hideTabs: \["test"\]/); });
test("notification ids do not meet another module's", () => { const ids = (f) => [...read(f).matchAll(/\b(7[1-9]\d{5})\b/g)].map((m) => +m[1]); const mine = ["osteon-duty.js", "osteon-clinic.js", "osteon-tools.js"].flatMap(ids), theirs = ["psyche-duty.js", "psyche-clinic.js"].flatMap(ids); assert.ok(mine.length >= 3 && theirs.length >= 2); assert.ok(Math.min(...mine) >= 7300000 && Math.max(...theirs) < 7300000); });
test("every icon the module names is one the app draws", () => {
  const h = read("home.js"), used = new Set(JSON.parse(read("osteon/duty.json")).calls.map((c) => c.icon));
  for (const f of ["osteon.js", "osteon-ui.js", "osteon-duty.js", "osteon-bones.js", "osteon-clinic.js", "osteon-tools.js", "osteon-measure.js", "osteon-films.js"]) for (const m of read(f).matchAll(/icon: ?"(\w+)"|ico\("(\w+)"\)|\["[a-z]+", "([a-z]{3,})"\](?=,|\])/g)) used.add(m[1] || m[2] || m[3]);
  ["drill", "glide"].forEach((x) => used.delete(x)); assert.ok(used.size > 15); for (const u of used) assert.match(h, new RegExp(`["']?\\b${u}\\b["']?\\s*:`), u);
});
