// Neûron Stroke Lab: every NIHSS total against the app's own calculator, every dose against the protocol, and the 20 cases.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const M = createRequire(import.meta.url)("../neuron-models/stroke.js"), J = (f) => JSON.parse(readFileSync(f, "utf8"));
const src = readFileSync("calculators.js", "utf8"), at = src.indexOf('id:"nihss"'), body = src.slice(src.indexOf("compute:function(v){", at) + 20, src.indexOf("} },", at));
const app = new Function("v", body), KEYS = M.ITEMS.map((i) => i.id), zero = Object.fromEntries(KEYS.map((k) => [k, 0]));

test("the 15 parts and their maxima are the calculator's, and totals agree", () => {
  const block = src.slice(at, src.indexOf("compute:", at));
  for (const i of M.ITEMS) { const m = new RegExp(`id:"${i.id}"[^\\n]*`).exec(block)[0]; assert.equal(i.max, Math.max(...[...m.matchAll(/v:"(\d)"/g)].map((x) => +x[1])), i.id); }
  assert.equal(KEYS.length, 15); assert.equal(M.total(M.MAX), 42);
  let s = 7; const rnd = (n) => (s = (s * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 300; k++) { const n = Object.fromEntries(KEYS.map((q) => [q, rnd(M.MAX[q] + 1)])); assert.equal(M.total(n), app(n).v); }
  assert.throws(() => M.total({ ...zero, face: 4 })); assert.throws(() => M.total({}));
});
test("marking: each part by itself, a blank is wrong", () => {
  const t = { ...zero, rarm: 3, face: 2 }, j = M.judge({ ...t, face: 1, lang: undefined }, t);
  assert.equal(j.truth, 5); assert.equal(j.given, 4); assert.equal(j.right, 13); assert.ok(j.near);
  assert.deepEqual(j.items.filter((x) => !x.ok).map((x) => x.id), ["face", "lang"]);
});
test("the drawn patient follows the score", () => {
  assert.equal(M.hold(0, 10), 1); assert.ok(M.hold(1, 10) > 0.4 && M.hold(1, 10) < 0.7); assert.equal(M.hold(2, 10), 0); assert.ok(M.hold(2, 1) > 0); assert.equal(M.hold(3, 0), 0);
  assert.ok(M.hold(1, 5, true) < 1 && M.hold(1, 5, true) > 0);
  const p = M.pose({ ...zero, rarm: 4, rleg: 3, gaze: 2, face: 2 }, "L"); assert.equal(p.weak, "R"); assert.deepEqual(p.eyes, { to: "L", by: 1 }); assert.ok(p.still("rarm") && !p.still("rleg") && !p.brow);
});
test("doses are the protocol's, with the caps, and nothing else can be dosed", () => {
  const P = J("kb/clinical-protocols/acute-ischaemic-stroke.json").drugs.reduce((a, d) => ({ ...a, [d.name]: d.dose }), {});
  assert.match(P.Tenecteplase, /0\.25 mg\/kg.*max 25 mg/); assert.match(P.Alteplase, /0\.9 mg\/kg.*max 90 mg.*10%/);
  assert.equal(M.dose("tenecteplase", 60).mg, 15); assert.deepEqual([M.dose("tenecteplase", 120).mg, M.dose("tenecteplase", 120).capped], [25, true]);
  assert.deepEqual(M.dose("alteplase", 70), { drug: "alteplase", mg: 63, bolus: 6.3, rest: 56.7, capped: false }); assert.equal(M.dose("alteplase", 130).mg, 90);
  for (const x of [["labetalol", 70], ["toString", 70], ["alteplase", 0], ["alteplase", "70"], ["alteplase", NaN]]) assert.equal(M.dose(...x), null);
  assert.ok(M.bpBlocks({ sbp: 185, dbp: 90 }) && M.bpBlocks({ sbp: 170, dbp: 110 }) && !M.bpBlocks({ sbp: 184, dbp: 109 }));
});
test("wording: both languages, no dashes", () => { const s = JSON.stringify(M.ITEMS); assert.ok(!/[\u2013\u2014]/.test(s)); for (const i of M.ITEMS) for (const x of [i.name, ...i.lv]) assert.ok(x.en && /[\u0900-\u097F]/.test(x.hi)); });

test("the 20 cases", { skip: !existsSync("neuron/stroke/cases.json") && "content not written yet" }, () => {
  const C = J("neuron/stroke/cases.json").cases, one = (o, w) => assert.equal(o.filter((x) => x.correct === true).length, 1, w);
  assert.equal(C.length, 20); assert.equal(C.filter((c) => c.type === "bleed").length, 6); assert.equal(new Set(C.map((c) => c.id)).size, 20);
  for (const c of C) {
    const { total, ...n } = c.nihss; assert.equal(M.total(n), total, c.id); assert.equal(app(n).v, total, c.id);
    one(c.ct.options, c.id + " ct"); c.steps.forEach((s) => one(s.options, c.id + " " + s.id));
    if (c.dose) { assert.notEqual(c.type, "bleed", c.id); assert.equal(c.dose.mg, M.dose(c.dose.drug, c.weightKg).mg, c.id); }
    assert.equal(c.review, "ai_drafted"); assert.ok(c.sources.length && c.sources.every((s) => /^https:\/\//.test(s.url)), c.id);
    assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(c)), c.id + " dash");
  }
});
