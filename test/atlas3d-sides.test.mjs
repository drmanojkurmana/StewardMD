// 3D Anatomy: names against places. Left is +x, up is +y, front is +z (metres).
// Run: node --test test/atlas3d-sides.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const man = JSON.parse(readFileSync(new URL("../atlas/3d/manifest.json", import.meta.url), "utf8")), P = man.parts, mid = (p, a) => (p[8][a] + p[8][a + 3]) / 2;
// These cross the midline or belong to a one-sided organ: the name says whose branch or lobe it is, not where it lies.
const FREE = /lobe|segment|liver|colic|ventric|atri|coronary|gastr|hepatic|heart|bronch|marginal|colon|crus|cusp|leaflet|mesenter|flexure|brachioceph|duct|valve|aort|pulmon|lymph|omental|testicular|ovarian|carotid|subclav|conus artery|portal vein|vagus/i;
test("every paired part lies on the side it is named for", () => {
  let n = 0; const wrong = [];
  for (const p of P) { const m = /\b(left|right)\b/i.exec(p[1]); if (!m || FREE.test(p[1])) continue; n++; const x = mid(p, 0); if (Math.abs(x) > 0.004 && x > 0 !== (m[1].toLowerCase() === "left")) wrong.push(`${p[0]} ${p[1]} at ${(x * 100).toFixed(1)} cm`); }
  assert.ok(n > 3500, String(n)); assert.deepEqual(wrong, []);
});
test("a part and the concept of its own name agree after the corrections", () => {
  for (const id of ["FJ1469", "FJ1469M", "FJ2190", "FJ3493", "FJ3589", "FJ1735", "FJ1736", "FJ2742", "FJ2754"]) { const i = P.findIndex((p) => p[0] === id), c = man.concepts.find((q) => q[0] === P[i][2]); assert.ok(c && c[2].includes(i) && c[1].toLowerCase() === P[i][1].toLowerCase(), id); }
});
test("vertebrae and ribs stand in order, organs beside, before and behind each other as they should", () => {
  const f = (rx) => P.find((p) => rx.test(p[1])), N = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"];
  for (const [t, k] of [["^# thoracic vertebra$", 12], ["^# lumbar vertebra$", 5], ["^Left # rib$", 12]]) { const y = N.slice(0, k).map((n) => mid(f(new RegExp(t.replace("#", n), "i")), 1)); assert.deepEqual(y, y.slice().sort((a, b) => b - a), t); }
  const is = (a, b, ax) => assert.ok(mid(f(a), ax) > mid(f(b), ax), `${a} ${b}`);
  is(/^spleen$/i, /^liver/i, 0); is(/^left kidney/i, /^right kidney/i, 1); is(/^left radius$/i, /^left ulna$/i, 0); is(/^left fibula$/i, /^left tibia$/i, 0); is(/^left patella$/i, /^left femur$/i, 2); is(/^urinary bladder/i, /^rectum/i, 2);
});
