import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const U = require("../narke-explore-ui.js");
const derm = require("../narke-models/explorer-dermatomes.js");
const vent = require("../narke-models/explorer-ventilator.js");
const circ = require("../narke-models/explorer-circuit.js");

test("pathOf maps points into the box, y up, clamped to the range", () => {
  const box = { x: 10, y: 0, w: 100, h: 50 };
  assert.equal(U.pathOf([{ a: 0, b: 0 }, { a: 10, b: 100 }, { a: 5, b: 200 }], "a", "b", box, [0, 10], [0, 100]), "M10.0 50.0L110.0 0.0L60.0 0.0");
});

test("twoBreaths repeats the breath once, continuing in time", () => {
  const r = vent.breath({}, 10), two = U.twoBreaths(r.points);
  assert.equal(two.length, 21);
  assert.equal(two[20].t, +(2 * r.points[10].t).toFixed(3));
  assert.deepEqual(two[11].paw, r.points[1].paw);
});

test("dermatome body: three rendered views, every level labelled somewhere, landmarks in order", () => {
  const D = U.DERM, all = new Set();
  assert.deepEqual(D.LEVELS, derm.levels, "same levels as the model, same order");
  for (const v of ["front", "back", "side"]) {
    const o = D.VIEWS[v], file = new URL("../narke/derm/derm-" + v + ".webp", import.meta.url), b = readFileSync(file);
    assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12), "RIFFWEBP", v + ": a WebP image");
    assert.ok(b.length < 140000, v + ": small enough to ship");
    assert.equal(b.readUInt32LE(4) + 8, b.length, v + ": whole file");
    for (const [lv, a] of Object.entries(o.at)) {
      assert.ok(derm.levels.includes(lv), v + ": unknown level " + lv);
      assert.ok(a[0] > 0 && a[0] < 1 && a[1] > 0 && a[1] < 1 && a[2] > 0, v + ": " + lv + " label on the figure");
      all.add(lv);
    }
  }
  assert.deepEqual([...all].sort(), [...derm.levels].sort(), "every level has a label in some view");
  const f = D.VIEWS.front.at, k = D.VIEWS.back.at;
  // Front, top to bottom: T4 (nipples), T6 (xiphoid), T10 (umbilicus), L1 (groin).
  assert.ok(f.T4[1] < f.T6[1] && f.T6[1] < f.T10[1] && f.T10[1] < f.L1[1]);
  // The saddle, S3 to S5, is seen from behind, not from the front.
  for (const lv of ["S3", "S4", "S5"]) assert.ok(k[lv] && !(f[lv] && D.shown(lv, f[lv][2])), lv + " labelled on the back only");
  for (const lv of ["S3", "S4"]) assert.ok(D.shown(lv, k[lv][2]), lv + " label shown on the back");
  // Two views for each switch position.
  for (const p of ["ant", "post", "lat"]) for (const v of D.PAIRS[p]) assert.ok(D.VIEWS[v], p + ": " + v);
});

test("dermatome painting: code decoded from green, levels above the block faded, chosen border white", () => {
  const D = U.DERM, w = 4, h = 1, src = new Uint8ClampedArray(w * h * 4);
  // Pixels: outside, plain skin, T3 (code 10), T4 (code 11).
  [[0, 0, 0, 0], [200, 0, 0, 255], [200, 80, 0, 255], [200, 88, 0, 255]].forEach((p, i) => src.set(p, i * 4));
  const P = D.prep(src, w, h);
  assert.deepEqual([...P.code], [255, 0, 10, 11]);
  assert.deepEqual([...P.seam], [0, 1, 1, 1]);
  const out = D.paint(src, P, derm.levels.indexOf("T4"), new Uint8ClampedArray(w * h * 4));
  assert.equal(out[3], 0, "outside stays clear");
  assert.deepEqual([...out.slice(8, 11)], [255, 255, 255], "T3 next to T4 (chosen): white border");
  const P2 = { w: 3, h: 1, code: new Uint8Array([10, 10, 25]), seam: new Uint8Array(3) }, s2 = new Uint8ClampedArray([180, 0, 0, 255, 180, 0, 0, 255, 180, 0, 0, 255]);
  const t4 = D.paint(s2, P2, derm.levels.indexOf("T4"), new Uint8ClampedArray(12)), t2 = D.paint(s2, P2, derm.levels.indexOf("T2"), new Uint8ClampedArray(12));
  const sat = (o) => Math.max(o[0], o[1], o[2]) - Math.min(o[0], o[1], o[2]);
  assert.ok(sat(t2.slice(0, 3)) > sat(t4.slice(0, 3)), "T3 faded when the block is T4, full when it is T2");
});

test("dermatome colours are hex, and neighbouring levels differ", () => {
  const cs = derm.levels.map((l) => U.dermColor(l));
  for (const c of cs) assert.match(c, /^#[0-9a-f]{6}$/);
  for (let i = 1; i < cs.length; i++) assert.notEqual(cs[i], cs[i - 1]);
});

test("fresh gas steps are valid model inputs and include 1 L/min and a flow equal to the default minute ventilation", () => {
  for (const f of U.FGF_STEPS) assert.equal(circ.state({ fgf: f }).ok, true);
  assert.ok(U.FGF_STEPS.includes(1) && U.FGF_STEPS.includes(circ.constants.defaults.ve));
});

test("lessonsFor: fixed first, then lessons naming the explorer; graceful without an index", () => {
  const ix = { units: [{ id: "as4", level: "mbbs", lessons: ["a"] }, { id: "asr7", level: "resident", lessons: ["b"] }],
    lessons: { a: { title: { en: "A" }, test: { explorer: "mac" } }, b: { title: { en: "B" }, test: { explorer: "mac" } } } };
  assert.deepEqual(U.lessonsFor("mac", ix, []).map((x) => x.level), ["mbbs", "resident"]);
  assert.deepEqual(U.lessonsFor("mac", null, ["a"]), []);
});

test("shipped UI: ES5, no dashes, registers into NARKE, CSS scoped to .nrk-root with reduced motion", () => {
  const js = readFileSync(new URL("../narke-explore-ui.js", import.meta.url), "utf8"), css = readFileSync(new URL("../narke-explore-ui.css", import.meta.url), "utf8");
  assert.ok(!/\b(let|const|class)\s/.test(js) && !/=>/.test(js) && !/`/.test(js) && !/\.includes\(/.test(js), "ES5");
  const DASH = new RegExp("[" + String.fromCharCode(0x2014, 0x2013) + "]");
  assert.ok(!DASH.test(js) && !DASH.test(css));
  assert.match(js, /var host = G\.NARKE;/);
  assert.match(js, /host\.registerExplorer\(/);
  assert.ok(!/<text/.test(js), "no text inside the SVG pictures");
  assert.match(css, /prefers-reduced-motion: reduce/);
  for (const rule of css.split("}").map((r) => r.trim()).filter((r) => r && !r.startsWith("@") && !r.startsWith("/*") && /\{/.test(r))) {
    const sel = rule.split("{")[0].replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (!sel || /^(from|to)$/.test(sel) || /^@/.test(sel)) continue;
    assert.ok(sel.split(",").every((s) => /\.nrk-root/.test(s)), "scoped: " + sel);
  }
});
