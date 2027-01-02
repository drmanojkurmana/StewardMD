import test from "node:test";
import assert from "node:assert/strict";
import { dailyCostCap } from "../functions/_credits.js";

test("role caps default in code once the wrangler.toml vars are gone", async () => {
  assert.equal(await dailyCostCap({}, null, null, "student"), 1.6667);
  assert.equal(await dailyCostCap({}, null, null, "co_resident"), 2);
  assert.equal(await dailyCostCap({}, null, null, "physician_pro"), 8.3333);
});
test("env still overrides the code default; unknown role falls to the global cap", async () => {
  assert.equal(await dailyCostCap({ AI_COST_CAP_STUDENT: "9" }, null, null, "student"), 9);
  assert.equal(await dailyCostCap({ AI_DAILY_COST_CAP_INR: "3" }, null, null, "visitor"), 3);
});
