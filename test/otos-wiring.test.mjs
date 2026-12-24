// Otós (Ear, Nose and Throat) is a specialty-engine host: only its loader loads at boot, everything is free and ON for all
// (owner 2026-12-24), and every list that names the specialty modules knows it. "photos" contains "otos": match whole words.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
const read = (f) => readFileSync(f, "utf8"), J = (f) => JSON.parse(read(f)), req = createRequire(import.meta.url);

test("app boot loads only otos-loader.js, at the loader's own token, and every file it names exists", () => {
  const L = read("otos-loader.js"), v = /var V = "(oto\d+)"/.exec(L)[1];
  assert.deepEqual(read("index.html").match(/\/otos[-.\w]*\.(js|css|mjs)\?v=\w+/g), ["/otos-loader.js?v=" + v]);
  for (const f of L.match(/"[\w-]+\.(js|css)"/g).map((x) => x.slice(1, -1))) assert.ok(existsSync(f), f);
  assert.ok(L.indexOf('"specialty-notes.js"') < L.indexOf('"otos.js"') && L.indexOf('"otos.js"') < L.indexOf('"otos-labs.js"') && L.indexOf('"otos-labs.js"') < L.indexOf('"otos-hearing.js"'));
  assert.ok(!/narke|tokos/i.test(L));
});
test("ON for all, with a kill switch in the loader, the host and the Home tile", () => {
  const h = read("home.js"), i = h.indexOf('act: "otos"'), tile = h.slice(i, i + 420);
  assert.ok(i > 0 && !/defOn: false/.test(tile) && /smd_otos"\) !== "0"/.test(tile) && /\[\?&\]otos=/.test(tile));
  assert.ok(/\n    otos: function \(\) \{\n      if \(window\.OTOS && OTOS\.open\) OTOS\.open\(\)/.test(h));
  assert.ok(/smd_otos"\) !== "0"/.test(read("otos-loader.js")) && /flag: "smd_otos"/.test(read("otos.js")));
});
test("everything is free: both levels open without Pro, on the client and the server", async () => {
  assert.match(read("otos.js"), /levels: \{ free: \["mbbs", "resident"\] \}/);
  const D = req("../specialty-data.js"), cfg = { levels: { free: ["mbbs", "resident"] } };
  assert.equal(D.levelLocked(cfg, "resident", false), false);
  assert.equal(D.trialState({ trials: {} }, "exam", !D.levelLocked(cfg, "resident", false)), "open");
  assert.match(read("smd-sso.js"), /otos: \{ name: "Otós", plan: "free" \}/);
  const A = await import("../functions/_module_access.js");
  assert.equal(A.MODULES.otos.plan, "free");
});
test("every list that names the specialty modules names Otós", () => {
  for (const [f, re] of [["swipe-back.js", /window\.OTOS\.back\(\)/], ["swipe-back.js", /"NARKE", "OTOS"/], ["smd-loader.js", /smdOtos: "scope"/], ["review-desk.js", /OTOS_LOADER/],
    ["tool-groups.js", /\botos: \[/], ["search.js", /\botos: "otos ent/], ["onboard-persona.js", /"Otorhinolaryngology \(ENT\)": \["otos"/], ["functions/_kits_share.js", /"otos"/],
    ["scripts/build-www.sh", /cp -R otos-models\/\./], ["scripts/apply-reviews.mjs", /otos: \{ dir: "otos"/]]) assert.match(read(f), re, f);
  assert.match(read("scripts/build-www.sh"), /rm -rf "\$WWW\/otos\/learn\/units"/);
});
test("Review Desk lists the four labs; a drill approval resolves to its file and rebuild", async () => {
  const R = req("../review-desk.js"), ids = R._tokosMore({ models: { hearing: {}, vertigo: {}, ear: {}, scope: {} } }, "otos").map((x) => x.id);
  assert.deepEqual(ids, ["lab-hearing", "lab-vertigo", "lab-ear", "lab-scope"]);
  const A = await import("../scripts/apply-reviews.mjs"), t = A.tokosTarget("drill-epistaxis", "/r", () => "{}", () => true, "otos");
  assert.equal(t.files[0].file, "/r/otos/drill/epistaxis.json");
  assert.match(t.build, /--host otos/);
  assert.deepEqual(A.tokosTarget("lab-hearing", "/r", () => "{}", () => true, "otos"), { files: [] });
  assert.match(A.tokosBump(["otos"]), /^Otós content changed/);
});
test("models listed exist, drill files are in step with their JSON", async () => {
  const ids = J("otos/models.json").models;
  assert.equal(ids[0], "drill-core");
  for (const id of ids) assert.ok(existsSync("otos-models/" + id + ".js"), id);
  const B = await import("../tools/tokos-build-drills.mjs"), drills = B.drillIds("otos");
  assert.equal(drills.length, 7);
  for (const id of drills) {
    assert.ok(ids.includes("drill-" + id), id);
    assert.equal(read("otos-models/drill-" + id + ".js"), B.render(J("otos/drill/" + id + ".json"), "otos"), id + " is stale");
  }
  assert.equal(read("otos-models/drill-core.js"), read("tokos-models/drill-core.js"));
});
test("Learn: 8 units, 74 lessons, each with its own picture, a bank topic and Hindi", () => {
  const ix = J("otos/learn/index.json"), topics = new Set(J("otos/decks/mcq/index.json").topics.map((t) => t.id)), D = req("../specialty-data.js"), g = J("otos/learn/glossary.json").terms, pics = new Set();
  assert.equal(ix.units.length, 8);
  assert.equal(Object.keys(ix.lessons).length, 74);
  for (const u of ix.units) for (const id of u.lessons) {
    const l = J("otos/learn/lessons/" + id + ".json"), p = l.see.img ? "otos/" + l.see.img : "otos/learn/" + l.see.diagram;
    assert.deepEqual(D.validateLesson(l, g), [], id);
    assert.ok(existsSync(p), p);
    assert.ok(!pics.has(p), "picture used twice " + p);
    pics.add(p);
    assert.ok(topics.has(l.test.mcqTopic), id);
    assert.equal(l.level, u.level, id);
    assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(l)), id + " dash");
    assert.ok(/[\u0900-\u097F]/.test(l.idea.hi), id);
  }
});
test("lesson links in the labs point at real lessons", () => {
  const ix = J("otos/learn/index.json").lessons, src = ["otos-hearing.js", "otos-vertigo.js", "otos-ear.js", "otos-scope.js"].map(read).join("");
  for (const id of src.match(/"enr?\d-[a-z-]+"/g).map((x) => x.slice(1, -1))) assert.ok(ix[id], id);
});
test("app files are ES5 and dash-free, and the module stays inside its file and size budget", () => {
  for (const f of ["otos.js", "otos-loader.js", "otos-labs.js", "otos-hearing.js", "otos-vertigo.js", "otos-ear.js", "otos-scope.js", "otos-models/hearing.js", "otos-models/vertigo.js", "otos-models/scope.js"]) {
    const s = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
    assert.ok(!/(^|[^.\w"'])(let|const) [a-zA-Z{[]|=>|`/.test(s), f + " is ES5");
    assert.ok(!/[\u2013\u2014]/.test(read(f)), f + " dash");
  }
  let n = 0, b = 0;
  const walk = (d) => readdirSync(d).forEach((x) => { const p = d + "/" + x, t = statSync(p); if (t.isDirectory()) walk(p); else { n++; b += t.size; } });
  walk("otos"); walk("otos-models");
  assert.ok(n <= 340, n + " files"); // 59 real photographs since 2026-12-25
  assert.ok(b < 14e6, b + " bytes");
});
test("every reference in the labs and drills reads as text, never a file name", () => {
  const src = read("otos-labs.js"), at = src.indexOf("  function refOf("), refOf = new Function(src.slice(at, src.indexOf("  function sources(", at)) + "return refOf;")();
  let n = 0;
  const walk = (o, k) => {
    if (Array.isArray(o)) { if (k === "sources") for (const x of o) { const r = refOf(x); n++; assert.ok(r.label && r.label.length > 8 && !/undefined|https?:/.test(r.label), JSON.stringify(x)); assert.ok(!/\.(json|md)\b|\bkb\/|docs\//.test(r.label), r.label); } o.forEach((x) => walk(x)); }
    else if (o && typeof o === "object") for (const [a, b] of Object.entries(o)) walk(b, a);
  };
  for (const f of ["otos/hearing/cases.json", "otos/vertigo/cases.json", "otos/vertigo/manoeuvres.json", "otos/ear/findings.json", "otos/scope/content.json", ...readdirSync("otos/drill").map((x) => "otos/drill/" + x)]) walk(JSON.parse(read(f)));
  assert.ok(n > 150, n + " references checked");
});
test("every NMC 2024 ENT competency is taught by at least one lesson, and no lesson names an unknown code", () => {
  const codes = J("otos/learn/competencies.json").items.map((x) => x.code), taught = {};
  assert.equal(codes.length, 63);
  for (const f of readdirSync("otos/learn/lessons")) for (const c of J("otos/learn/lessons/" + f).competencies) { assert.ok(codes.includes(c), f + " " + c); taught[c] = 1; }
  assert.deepEqual(codes.filter((c) => !taught[c]), []);
});
test("no lesson reference is a placeholder", () => {
  for (const f of readdirSync("otos/learn/lessons")) {
    const s = J("otos/learn/lessons/" + f).sources; assert.ok(s.length > 0, f);
    for (const x of s) assert.ok(!/\bverify\b|to be confirmed|\bTODO\b|Standard ENT clinical references|reference principles/i.test(x), f + ": " + x);
  }
});
test("a patient's sex is written the way the labs read it, and fits the story", () => {
  for (const f of ["otos/vertigo/cases.json", "otos/hearing/cases.json"]) for (const c of J(f).cases) {
    assert.ok(c.sex === "f" || c.sex === "m", f + " " + c.id + " " + c.sex);
    const w = JSON.stringify(c).match(/year-old (?:\w+ ){0,2}?(woman|man|girl|boy)\b/); if (w) assert.equal(c.sex, /^(woman|girl)$/.test(w[1]) ? "f" : "m", c.id);
  }
});
