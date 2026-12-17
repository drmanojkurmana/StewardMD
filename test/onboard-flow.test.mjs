// onboard-flow.js: a leaving screen crumbles to dust (owner 2026-12-05: "like half of the world disappears in Endgame").
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const F = require("../onboard-flow.js");
const SRC = fs.readFileSync(new URL("../onboard-flow.js", import.meta.url), "utf8");
const HTML = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const PM = fs.readFileSync(new URL("../page-motion.js", import.meta.url), "utf8");

test("rng is deterministic per seed and stays in [0,1)", () => {
  const a = F.rng(5), b = F.rng(5);
  for (let i = 0; i < 50; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
});

test("samplePts spreads points inside the rects, weighted by area", () => {
  const rects = [{ x: 0, y: 0, w: 100, h: 100 }, { x: 200, y: 0, w: 10, h: 10 }];
  const pts = F.samplePts(rects, 200, 3);
  assert.ok(Math.abs(pts.length - 200) <= 2);
  let big = 0, small = 0;
  for (const [x, y] of pts) {
    const inBig = x >= 0 && x <= 100 && y >= 0 && y <= 100, inSmall = x >= 200 && x <= 210 && y >= 0 && y <= 10;
    assert.ok(inBig || inSmall, "point outside every rect");
    inBig ? big++ : small++;
  }
  assert.ok(big > small * 5, "the larger rect gets most of the dots");
  assert.ok(small >= 1, "a thin rect still gets a floor of dots");
});

test("samplePts with no area or no budget returns nothing", () => {
  assert.deepEqual(F.samplePts([], 100, 1), []);
  assert.deepEqual(F.samplePts([{ x: 0, y: 0, w: 10, h: 10 }], 0, 1), []);
});

test("maskPts keeps only opaque pixels and centres the box", () => {
  const w = 4, h = 4, data = new Uint8ClampedArray(w * h * 4);
  data[(1 * w + 1) * 4 + 3] = 255; data[(2 * w + 2) * 4 + 3] = 255; data[(0 * w + 3) * 4 + 3] = 50;
  const pts = F.maskPts(data, w, h, 100, 100, 40, 1);
  assert.equal(pts.length, 2);
  assert.deepEqual(pts[0], [90, 90]);
  assert.deepEqual(pts[1], [100, 100]);
});

test("the flow can be turned off and respects reduced motion", () => {
  assert.match(SRC, /smd_ob_flow/);
  assert.match(SRC, /prefers-reduced-motion/);
});

test("index.html loads onboard-flow.js and brings back the StewardMD intro logo; no antibiotic-statistics phase", () => {
  assert.match(HTML, /<script src="\/onboard-flow\.js\?v=[^"]+"><\/script>/);
  assert.match(HTML, /id="ipPhase1"/);
  assert.match(HTML, /class="ip-appname">Steward<span>MD<\/span>/);
  assert.doesNotMatch(HTML, /id="ipPhase2"/);
  assert.match(HTML, /id="ipPhase3"/);
  assert.match(HTML, /#ipPhase1::after\{content:none\}/, "no hand-drawn pulse line under the logo");
});

test("dieAt: the dust goes mostly left to right, in pieces", () => {
  const r = F.rng(9), cols = 40;
  let left = 0, right = 0;
  for (let i = 0; i < 400; i++) { left += F.dieAt(2, cols, r()); right += F.dieAt(37, cols, r()); }
  assert.ok(left / 400 < 0.3 && right / 400 > 0.65, "left crumbles first");
  for (let i = 0; i < 50; i++) { const v = F.dieAt(i % cols, cols, r()); assert.ok(v >= 0 && v <= 1); }
  assert.notEqual(F.dieAt(5, cols, 0.1), F.dieAt(5, cols, 0.9), "same column, different moments");
});

test("no dot splash, no dots gathering into the next screen, nothing carried into the story", () => {
  assert.doesNotMatch(SRC, /sbs-dots/);
  assert.doesNotMatch(SRC, /function splash/);
  assert.match(SRC, /function land\(\) \{ return false; \}/);
  assert.match(SRC, /function take\(\) \{ return \[\]; \}/);
  assert.match(SRC, /smd-dust-ghost/);
});

test("page-motion skips the flow stage and veil so taps do not ghost into them", () => {
  assert.match(PM, /smdFlowStage/);
  assert.match(PM, /smdFlowVeil/);
});

test("no em-dash in the flow source", () => {
  assert.doesNotMatch(SRC, /—/);
});

test("the first onboarding question reads \"Who are you?\" (owner 2026-12-05)", () => {
  const V2 = fs.readFileSync(new URL("../onboard-v2.js", import.meta.url), "utf8");
  assert.match(V2, /<h1 class="ob2-h">Who are you\?<\/h1>/);
  assert.doesNotMatch(V2, /Who is using StewardMD\?/);
});
