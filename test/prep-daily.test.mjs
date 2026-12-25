/* The Daily client helpers (prep-arena.js, owner 2026-12-13): 19:00 to 23:00 IST for every signed-in student.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/prep-daily.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const P = require("../prep-arena.js");

const ev = (id, start, end, entry) => P.normEvent({ id, kind: "daily", startsAt: start, endsAt: end, n: 20, secs: 1200, entry });
const D14 = Date.parse("2026-12-14T13:30:00Z"), E14 = Date.parse("2026-12-14T17:30:00Z");
const D15 = Date.parse("2026-12-15T13:30:00Z"), E15 = Date.parse("2026-12-15T17:30:00Z");

test("dailyState: soon, live, done, result for 20 h after the close, then the next one", () => {
  const evs = (e14) => [ev("daily-neet-pg-20261214", D14, E14, e14), ev("daily-neet-pg-20261215", D15, E15, null)];
  assert.equal(P.dailyState(evs(null), D14 - 60e3).k, "soon");
  assert.equal(P.dailyState(evs(null), D14 + 60e3).k, "live");
  assert.equal(P.dailyState(evs("started"), D14 + 60e3).ev.started, true);
  assert.equal(P.dailyState(evs("submitted"), D14 + 600e3).k, "done");
  const r = P.dailyState(evs("submitted"), E14 + 60e3);
  assert.deepEqual([r.k, r.ev.id], ["result", "daily-neet-pg-20261214"]);
  assert.equal(P.dailyState(evs("submitted"), D15 + 60e3).k, "live", "tomorrow's open Daily wins over last night's result");
  assert.equal(P.dailyState(evs(null), E14 + 60e3).k, "soon", "not taken: no result card, the next Daily");
  assert.equal(P.dailyState([], D14).k, "none");
  const old = [ev("daily-neet-pg-20261213", Date.parse("2026-12-13T14:30:00Z"), Date.parse("2026-12-13T14:50:00Z"), "submitted")];
  assert.notEqual(P.dailyState(old, Date.parse("2026-12-13T15:00:00Z")).k, "result", "the old 20:00 sprint has no result screen");
});

test("eventLine: a taken Daily waits for 11 pm", () => {
  assert.equal(P.eventLine(ev("daily-neet-pg-20261214", D14, E14, "submitted"), D14 + 60e3), "Taken. Your percentile comes at 11 pm");
});

test("dailyGrid and dailyShare: squares only, rows of 5, no answers; ordinal suffixes", () => {
  const items = [0, 1, 2, 3, 0, 1, 2].map((a) => ({ a }));
  const g = P.dailyGrid(items, [0, 1, 0, -1, 0, 3, 2]);
  assert.equal(g, "■■□□■\n□■");
  const t = P.dailyShare("14 Dec", { r: 4, n: 7, g }, 92);
  assert.equal(t, "PrepNucleus Daily, 14 Dec\n4/7 right, 92nd percentile\n" + g + "\nPractise free on StewardMD");
  assert.ok(!/—/.test(t) && !/\p{Extended_Pictographic}/u.test(t), "no em-dash, no emoji");
  assert.ok(!P.dailyShare("14 Dec", { r: 4, n: 7, g }, null).includes("percentile"));
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 100, 101].map(P.ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "100th", "101st"]);
});
