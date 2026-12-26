/* codeblue-report.js: pauses, fraction and time to first compression from logged events only. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const R = createRequire(import.meta.url)("../codeblue-report.js");
const e = (elapsed, kind, label) => ({ elapsed, kind, label: label || kind });

test("each pause carries its start, length and what was logged around it", () => {
  const r = R.build([e(0, "cprStart"), e(60, "pauseStart"), e(62, "rhythm", "VF"), e(66, "shock", "Shock 200 J"), e(70, "resume"), e(200, "pauseStart"), e(204, "resume")], 300);
  assert.equal(r.pauseCount, 2);
  assert.deepEqual(r.pauses[0].around, ["Rhythm: VF", "Shock 200 J"]);
  assert.equal(r.pauses[0].start, 60); assert.equal(r.pauses[0].seconds, 10);
  assert.equal(r.longestSeconds, 10); assert.equal(r.pauseSeconds, 14);
  assert.equal(r.fractionPct, Math.round(286 / 300 * 100));
});
test("time to first compression needs the recognised tap and is never estimated", () => {
  const none = R.build([e(0, "cprStart")], 60);
  assert.equal(none.toFirstCompression, null); assert.equal(R.toFirstText(none), "Not recorded");
  const tap = R.build([e(0, "recognised"), e(14, "cprStart")], 60);
  assert.equal(tap.toFirstCompression, 14); assert.match(R.toFirstText(tap), /CPR start tap/);
  const watch = R.build([e(0, "recognised"), e(14, "cprStart")], 60, { firstCompressionAt: 15.5 });
  assert.equal(watch.toFirstCompression, 15.5); assert.match(R.toFirstText(watch), /watch/);
  assert.equal(R.build([e(0, "recognised")], 60).toFirstCompression, null);
});
test("the fraction leaves out time before CPR and after ROSC, and an open pause ends with the code", () => {
  const r = R.build([e(0, "recognised"), e(20, "cprStart"), e(100, "rosc"), e(150, "reArrest"), e(180, "pauseStart")], 200);
  assert.equal(r.cprSeconds, 130); assert.equal(r.pauseSeconds, 20); assert.equal(r.fractionPct, 85);
});
test("nothing logged gives no fraction and no invented figure", () => {
  const r = R.build([e(0, "recognised")], 0);
  assert.equal(r.fractionPct, null); assert.equal(r.pauseCount, 0); assert.equal(r.longest, null);
  assert.ok(!/source/i.test(R.lines(r).join(" ")), "app text says Reference");
});
