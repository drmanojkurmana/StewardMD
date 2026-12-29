// onboard-tales.js: one story per specialty and per Home tool; every shape drawn, every tool real, no em-dash.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const T = require("../onboard-tales.js");
const ST = require("../onboard-story.js");
const P = require("../onboard-persona.js");
const home = readFileSync(new URL("../home.js", import.meta.url), "utf8");
const ACTS = new Set([...home.matchAll(/act:\s*"([a-z]+)"/g)].map((m) => m[1]));
const prof = readFileSync(new URL("../profile-setup.js", import.meta.url), "utf8");
const SPECS = JSON.parse("[" + prof.match(/var SPECIALITIES = \[([\s\S]*?)\];/)[1].replace(/\s+/g, " ") + "]");
const story = readFileSync(new URL("../onboard-story.js", import.meta.url), "utf8");
const EXTRA = story.slice(story.indexOf("var EXTRA = {"), story.indexOf("function drawShape"));
const SHAPES = new Set([...story.matchAll(/name === "([a-z-]+)"/g)].map((m) => m[1]).concat([...EXTRA.matchAll(/^ {4}([a-z]+): function/gm)].map((m) => m[1]), ["logo-smd", "logo-prep"]));

test("every specialty has its own story, for residents, consultants and clinics", () => {
  assert.equal(SPECS.length, 56);
  const firsts = new Set();
  for (const s of SPECS) {
    assert.ok(T.SPEC[s], "no story for " + s);
    firsts.add(T.SPEC[s].s.map((x) => x[1]).join("|"));
    for (const r of ["resident", "consultant", "clinic"]) {
      const tr = T.trackFor(s, r); assert.ok(ST.isTrack(tr), tr);
      const sc = ST.scenes(tr); assert.equal(sc[sc.length - 1].id, "go"); assert.ok(sc[sc.length - 1].cta);
    }
  }
  assert.equal(firsts.size, 56, "every specialty story is different");
});
test("the role scene: consultants get FollowCare and MAiTRI in their OPD", () => {
  const c = ST.scenes("s_cardiology_consultant").find((x) => x.id === "role");
  assert.match(c.lines.join(" "), /FollowCare/); assert.match(c.lines.join(" "), /MAiTRI/);
  assert.match(ST.scenes("s_cardiology_resident").find((x) => x.id === "role").lines.join(" "), /eLogbook/);
  assert.match(ST.scenes("s_cardiology_clinic").find((x) => x.id === "role").lines.join(" "), /queue/);
});
test("171 subgroups: no two get the same story sequence", () => {
  const seen = new Map(); let n = 0;
  const rows = [["student"], ["intern"], ["mo"]]; for (const r of ["resident", "consultant", "clinic"]) for (const s of SPECS) rows.push([r, s]);
  for (const [r, s] of rows) { const p = P.personaFor(r, s); const key = JSON.stringify(ST.scenes(p.story).map((x) => x.lines)); assert.ok(!seen.has(key), r + " " + s + " repeats " + seen.get(key)); seen.set(key, r + " " + s); n++; }
  assert.equal(n, 171);
});
test("every Home tool has its own story, and every tool a story names is real", () => {
  for (const a of Object.keys(T.FEATURE)) { assert.ok(ACTS.has(a), "not a Home tool: " + a); assert.ok(ST.isTrack("f_" + a)); }
  for (const s of SPECS) for (const a of T.SPEC[s].tools) assert.ok(ACTS.has(a), s + ": " + a);
  for (const a of ["kxlearn", "maitri", "followcare", "queue", "surgx", "pglog", "research"]) assert.ok(T.FEATURE[a], a);
});
test("every shape is one the story engine draws", () => {
  const all = [].concat(...Object.values(T.SPEC).map((x) => x.s.map((y) => y[0])), ...Object.values(T.FEATURE).map((f) => f[1].map((y) => y[0])), Object.values(T.ROLE).map((y) => y[0]));
  for (const s of SPECS) for (const r of ["resident", "consultant", "clinic"]) all.push(...T.specScenes(s, r).map((x) => x.shape));
  for (const a of Object.keys(T.FEATURE)) all.push(...T.featureScenes(a).map((x) => x.shape));
  for (const sh of all) assert.ok(SHAPES.has(sh), "no shape " + sh);
});
test("no em-dash, and AI tools never claim the last word", () => {
  const src = readFileSync(new URL("../onboard-tales.js", import.meta.url), "utf8");
  assert.ok(!/—/.test(src));
  for (const a of ["kardiox", "thorex", "retinalscan", "sknx"]) assert.match(T.FEATURE[a][1].map((x) => x.join(" ")).join(" "), /You decide|second/);
});

test("problem first: every specialty story shows the mistake, then a sourced number, then the fix", () => {
  for (const s of SPECS) {
    const ids = T.specScenes(s, "resident").map((x) => x.id);
    assert.deepEqual(ids.slice(0, 4), ["s0", "miss", "stat", "fix"], s);
    const sc = T.specScenes(s, "resident"), st = sc[2], fx = sc[3];
    assert.ok(st.broken && fx.spark && st.shape === fx.shape, s + ": the number cracks the shape, the fix re-forms it");
    assert.ok(st.count > 0 && /^Reference: \S/.test(st.src), s + ": a number with its source");
    const em = /<em>([^<]+)<\/em>/.exec(st.lines[0]); assert.ok(em, s + ": the number is in the line");
    assert.equal(em[1], (st.dec ? st.count.toFixed(st.dec) : ST.fmtIN(st.count)) + st.unit, s + ": counts up to what it says");
    assert.equal(st.hap, "scatter"); assert.equal(fx.hap, "bloom");
  }
  const firstMiss = new Set(SPECS.map((s) => T.specScenes(s, "resident")[1].lines.join("|")));
  assert.equal(firstMiss.size, 56, "every mistake is different");
});
test("tool stories with a number put it before the fix, sourced", () => {
  for (const a of Object.keys(T.FSTAT)) {
    const sc = T.featureScenes(a), i = sc.findIndex((x) => x.id === "stat");
    assert.equal(i, 1, a); assert.ok(/^Reference: \S/.test(sc[i].src), a); assert.ok(sc[i + 1].spark, a);
  }
});
test("MaiK: no zero-percent claim; it checks claims against its library", () => {
  const src = readFileSync(new URL("../onboard-tales.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/\b0 ?%/.test(src), "no 0% claims");
  assert.match(T.featureScenes("askai").map((x) => x.lines.join(" ")).join(" "), /checks each claim/);
  assert.match(T.specScenes("Other", "resident")[3].lines.join(" "), /You decide/);
});
