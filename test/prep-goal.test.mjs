/* Nucleus points and the daily goal (prep-goal.js pure helpers, owner 2026-12-13).
 * node --test --experimental-test-module-mocks --experimental-sqlite test/prep-goal.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const P = createRequire(import.meta.url)("../prep-goal.js");

test("points: 1 an answer, 1 more when right; 10 lesson and Daily; 20 boss; 1 card", () => {
  assert.deepEqual([P.ptsFor("answer", false), P.ptsFor("answer", true), P.ptsFor("lesson"), P.ptsFor("daily"), P.ptsFor("boss"), P.ptsFor("card"), P.ptsFor("nope")], [1, 2, 10, 10, 20, 1, 0]);
});

test("goal: four tiers; default follows minutes a day; a stored tier wins", () => {
  assert.deepEqual([15, 30, 60, 90, 120, undefined].map(P.goalFromMin), [20, 50, 100, 200, 200, 50]);
  assert.equal(P.goalOf({ pl: { min: 60 } }), 100);
  assert.equal(P.goalOf({ gx: 200, pl: { min: 15 } }), 200);
  assert.equal(P.goalOf({ gx: 33, pl: { min: 15 } }), 20, "an unknown stored value falls back");
});

test("week and run: Monday start, goal days in a row ending today or yesterday", () => {
  const mon = 20437;   // 2025-12-15 is a Monday: (20437 + 3) % 7 === 0
  assert.equal((mon + 3) % 7, 0);
  assert.equal(P.weekStartDay(mon + 6), mon);
  assert.equal(P.weekStartDay(mon + 7), mon + 7);
  const gp = { [mon - 1]: 99, [mon]: 10, [mon + 1]: 20, [mon + 2]: 5 };
  assert.equal(P.weekPts(gp, mon + 2), 35, "Sunday's points are last week's");
  assert.equal(P.goalRun({ [mon]: 50, [mon + 1]: 60, [mon + 2]: 10 }, mon + 2, 50), 2, "today not met yet: the run up to yesterday stands");
  assert.equal(P.goalRun({ [mon]: 50, [mon + 1]: 60, [mon + 2]: 50 }, mon + 2, 50), 3);
  assert.equal(P.goalRun({ [mon + 1]: 10 }, mon + 2, 50), 0);
  assert.deepEqual(Object.keys(P.trim({ 1: 5, [mon]: 3 }, mon)), [String(mon)], "70 days kept");
});

test("league zones: up top, down at the bottom, safe in small groups", () => {
  assert.equal(P.zoneOf(3, 30, 7, 5, 10), "up");
  assert.equal(P.zoneOf(8, 30, 7, 5, 10), "safe");
  assert.equal(P.zoneOf(26, 30, 7, 5, 10), "down");
  assert.equal(P.zoneOf(1, 6, 7, 5, 10), "safe");
  assert.equal(P.LEAGUE.length, 10);
});
