import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const P = require("../premium-motion.js");

test("success tick overlaps circle/tick, total 470ms (v2, no stop-start)", () => {
  const s = P.tickSegments(470);
  assert.equal(s.total, 470);
  assert.ok(s.tickDelay < s.circle, "tick starts before circle finishes");
  assert.equal(s.tickDelay + s.tick, 470);
});

test("ICU vitals are deliberate-none, clinical numbers still swap", () => {
  assert.ok(P.NUM_NEVER.some((s) => s.includes("icu")));
  assert.ok(!P.NUM_CLINICAL.some((s) => s.includes("icu")));
  assert.equal(P.numKindFor(true, false, true), null);
  assert.equal(P.numKindFor(true, false, false), "clinical");
});

test("accordion expand is 320ms, press scales by scene", () => {
  assert.equal(P.EXPAND_MS, 320);
  assert.equal(P.pressScale(390, 60, true), 0.98);
  assert.equal(P.pressScale(390, 60, false), 0.97);
  assert.equal(P.pressScale(120, 44, false), 0.95);
});

test("tab fade only peer bars, never current/emergency", () => {
  assert.equal(P.TAB_FADE_MS, 200);
  assert.equal(P.tabFadeAllowed(true, false, false, false), true);
  assert.equal(P.tabFadeAllowed(true, true, false, false), false);
  assert.equal(P.tabFadeAllowed(true, false, true, false), false);
  assert.equal(P.tabFadeAllowed(true, false, false, true), false);
});
