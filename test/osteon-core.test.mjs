// Ostéon rules: limits at their edges, clocks, bedside numbers, angles and the phone's sensor maths.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const C = createRequire(import.meta.url)("../osteon-core.js"), J = (f) => JSON.parse(readFileSync("osteon/" + f, "utf8"));
const cards = J("fractures.json").cards, lim = (id) => cards.find((c) => c.id === id).lim, st = (id, v) => C.limits(lim(id), v).state;

test("a child's lower radius: under 20° to 5, under 15° to 10, under 10° to 15 (RCH)", () => {
  const f = (age, a) => st("distal-radius-c", { age: String(age), a: String(a) });
  assert.equal(f(4, 19), "in"); assert.equal(f(4, 20), "out"); assert.equal(f(5, 14), "in"); assert.equal(f(5, 15), "out"); assert.equal(f(10, 9), "in"); assert.equal(f(10, 10), "out");
  assert.equal(C.limits(lim("distal-radius-c"), { a: "10" }).need, "age"); assert.equal(C.limits(lim("distal-radius-c"), { age: "40", a: "10" }).need, "range"); assert.equal(C.limits(lim("distal-radius-c"), { age: "40", a: "10" }).state, "empty");
});
test("adult lower radius: over 10° back, over 3 mm short or over 2 mm step is outside (ICMR)", () => {
  assert.equal(st("distal-radius", { t: "10", s: "3", st: "2" }), "in"); assert.equal(st("distal-radius", { t: "11" }), "out"); assert.equal(st("distal-radius", { s: "3.5" }), "out"); assert.equal(st("distal-radius", { st: "2,5" }), "out"); assert.equal(st("distal-radius", { t: "5" }), "part"); assert.equal(st("distal-radius", {}), "empty"); assert.equal(st("distal-radius", { t: "-15" }), "out", "a minus sign never makes a bad angle good");
});
test("metacarpals ask which one, and each has its own limit", () => {
  assert.equal(C.limits(lim("metacarpal"), { a: "40" }).need, "pick"); assert.equal(st("metacarpal", { ray: "small", a: "50", s: "5" }), "in"); assert.equal(st("metacarpal", { ray: "idx", a: "16" }), "out");
});
test("tibial shaft in a child changes at 8 years", () => { assert.equal(st("tibia-c", { age: "7.9", a: "10", s: "10", r: "10" }), "in"); assert.equal(st("tibia-c", { age: "8", a: "6" }), "out"); });
test("clocks: open fracture marks, a chosen wound, ticks, and the end of the next day", () => {
  const d = J("duty.json").clocks, t = new Date(2026, 11, 26, 22, 30).getTime(), H = C.HOUR;
  assert.deepEqual(C.marks(d.open, t, {}).map((m) => (m.at - t) / H), [1, 24, 72]); assert.deepEqual(C.marks(d.open, t, { deb: 0 }).map((m) => (m.at - t) / H), [1, 0, 72]);
  const c = { start: t, opt: { deb: 12 }, done: { abx: t } }, n = C.nextMark(d.open, c, t + H); assert.equal(n.id, "deb"); assert.equal(n.left, 11 * H); assert.equal(C.nextMark(d.open, c, t + 13 * H).late, true); assert.equal(C.nextMark(d.open, { start: t, done: { abx: 1, deb: 1, cover: 1 } }, t), null);
  const e = new Date(C.marks(d.hipfx, t)[0].at); assert.equal(e.getDate(), 27); assert.equal(e.getHours(), 23); assert.equal(e.getMinutes(), 59);
  assert.equal(C.due(d.comp, { start: t, checks: [] }, t).left, 30 * 60000); assert.equal(C.due(d.comp, { start: t, checks: [{ t: t + H }] }, t + H).left, 60 * 60000);
  assert.equal(C.dur(90 * 60000), "1 h 30 min"); assert.equal(C.dur(H), "1 h"); assert.equal(C.dur(72 * H), "3 days");
});
test("bedside numbers at their edges", () => {
  assert.equal(C.deltaP(70, 40).bad, false); assert.equal(C.deltaP(69, 40).bad, true); assert.equal(C.deltaP(90, 41).bad, true); assert.equal(C.deltaP("", 40), null); assert.equal(C.abi(90, 100).low, false); assert.equal(C.abi(89, 100).low, true); assert.equal(C.abi(90, 0), null);
  assert.equal(C.fluid(150, 10), "normal"); assert.equal(C.fluid(1500, 10), "non"); assert.equal(C.fluid(1500, 40), "odd"); assert.equal(C.fluid(20000, 60), "infl"); assert.equal(C.fluid(20000, 90), "pus"); assert.equal(C.fluid(80000, 60), "sept"); assert.equal(C.fluid(1000, 120), null);
  assert.equal(C.pji(1500, 65), "un"); assert.equal(C.pji(1501, 10), "li"); assert.equal(C.pji(100, 66), "li"); assert.equal(C.pji(3001, 0), "co"); assert.equal(C.pji("", 81), "co"); assert.equal(C.pji("", ""), null);
  assert.equal(C.graf(60), "I"); assert.equal(C.graf(55), "age"); assert.equal(C.graf(55, "", 12), "IIa"); assert.equal(C.graf(55, "", 13), "IIb"); assert.equal(C.graf(45), "beta"); assert.equal(C.graf(45, 77), "IIc"); assert.equal(C.graf(45, 78), "D"); assert.equal(C.graf(42), "III");
  assert.deepEqual([9, 10, 19, 20, 39, 40].map(C.scol), ["no", "obs", "obs", "brace", "brace", "surg"]);
  assert.deepEqual([130, 131, 190, 191].map((x) => C.cuff(x)), [170, 191, 250, 271]); assert.equal(C.cuff(120, true), 170);
  assert.deepEqual(C.ghois({ skin: 4, bone: 4, func: 4 }, 1), { t: 14, band: "sal" }); assert.equal(C.ghois({ skin: 5, bone: 5, func: 5 }, 0).band, "grey"); assert.equal(C.ghois({ skin: 5, bone: 5, func: 5 }, 1).band, "amp"); assert.equal(C.ghois({ skin: 5 }, 0), null);
  assert.equal(C.pirani({ mc: 0.5, mr: 1, mt: 1, hr: 1, he: 1, hd: 1 }).total, 5.5);
  const ages = J("tools.json").walk.chair.ages; assert.deepEqual(C.chair(ages, 72, true, 11), { need: 12, low: true }); assert.deepEqual(C.chair(ages, 72, false, 10), { need: 10, low: false }); assert.equal(C.chair(ages, 50, true, 10), null);
});
test("angles on a picture do not depend on which end was tapped first", () => {
  const p = (x, y) => ({ x, y }), a = [p(0, 0), p(10, 0)], b = [p(0, 0), p(10, 10)]; assert.equal(Math.round(C.between(a, b)), 45); assert.equal(Math.round(C.between(a, [b[1], b[0]])), 45); assert.equal(Math.round(C.between(a, [p(0, 0), p(-10, 10)])), 45); assert.equal(Math.round(C.between(a, [p(3, 0), p(3, 9)])), 90);
  const h = Math.tan(15 * Math.PI / 180) * 10; assert.equal(Math.round(C.bohler([p(0, h), p(10, 0), p(20, h)])), 30); assert.equal(Math.round(C.bohler([p(0, 0), p(10, 0), p(20, 0)])), 0); assert.ok(C.bohler([p(0, 0), p(10, 3), p(20, 0)]) < 0, "a dropped joint reads below zero");
  assert.equal(C.mm([p(0, 0), p(30, 40)], [p(0, 0), p(10, 0)], "6.5"), 32.5); assert.equal(C.mm(a, [p(1, 1), p(1, 1)], 5), null);
});
test("the phone's sensor: turning, the joint past 180, and the long edge", () => {
  const g = (d) => ({ x: Math.sin(d * Math.PI / 180), y: Math.cos(d * Math.PI / 180), z: 0 }); assert.equal(Math.round(C.turn(C.spin(g(135)), C.spin(g(0)))), 135); assert.equal(Math.round(C.turn(C.spin(g(-170)), C.spin(g(170)))), 20);
  assert.equal(Math.round(C.edge({ x: 9.8, y: 0, z: 0 })), 0); assert.equal(Math.round(Math.abs(C.edge({ x: 9.8 * Math.cos(0.1222), y: 9.8 * Math.sin(0.1222), z: 0 }))), 7);
});
test("clinic dates: real days only, soonest first, ticked ones gone", () => {
  assert.equal(C.dayNum("2026-02-30"), null); assert.equal(C.dayStr(C.dayNum("2026-12-26") + 7), "2027-01-02");
  const p = { start: "2026-12-01", steps: [{ k: "cast", day: 28 }, { k: "xray", day: 7 }, { k: "xray", day: 14, done: "2026-12-15" }] }, s = C.steps(p, C.dayNum("2026-12-10")); assert.deepEqual(s.map((x) => [x.k, x.late]), [["xray", 2], ["cast", -19]]);
});
