// Vancomycin infusion rate shown to doctors: 10 mg/min or less, over at least 60 minutes (FDA label, section 2.1).
// An hours-per-gram rule (1 hour per gram is about 17 mg/min) must not come back in these places.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
globalThis.window = globalThis;
const C = createRequire(import.meta.url)("../maik-cards.js");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
globalThis.fetch = async (p) => ({ ok: true, json: async () => JSON.parse(read(String(p).replace(/^\//, "").split("?")[0])) });
const RATE = /10 mg(?:\/min| per minute)/;
const PER_GRAM = /hours? per (?:gram|g\b)|1 g(?:ram)? per [\d.]+ (?:to [\d.]+ )?h|≥2 hours for doses >1 g|Minimum 2-Hour Infusion/i;

test('offline MaiK card: "red man treatment" gives the label rate', async () => {
  const t = (await C.answer("red man treatment", [], null)).text;
  assert.match(t, RATE); assert.match(t, /60 minutes/); assert.doesNotMatch(t, PER_GRAM);
});
test("reaction pathway: every infusion length comes with the rate", () => {
  const t = read("kb/pathways/vancomycin-infusion-red-man-reaction-total-management-idsa-aaaai.html");
  assert.doesNotMatch(t, PER_GRAM);
  for (const m of t.matchAll(/(?:Resume|Infusion|Infuse|Re-Challenge|duration to)[^"!]{0,24}2(?:–4)? ?h(?:ours?)?\b/gi)) {
    assert.match(t.slice(m.index, m.index + m[0].length + 40), RATE, t.slice(m.index, m.index + 90));
  }
  for (const [mg, h] of [[1500, 2.5], [2000, 3.5]]) assert.ok(mg / (h * 60) <= 10 && t.includes(mg / 1000 + " g: ≥" + h + " h"));
});
test("exam lesson: red man syndrome is prevented by the label rate", () => {
  const t = read("prep/lessons/v1/phm-other-antibacterials-vancomycin.json");
  assert.match(t, RATE); assert.doesNotMatch(t, PER_GRAM);
});
