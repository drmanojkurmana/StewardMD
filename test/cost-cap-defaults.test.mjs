import test from "node:test";
import assert from "node:assert/strict";
import { dailyCostCap } from "../functions/_credits.js";
import { DEFAULTS } from "../functions/_pricing.js";
import { readFileSync } from "node:fs";

test("role caps default in code once the wrangler.toml vars are gone", async () => {
  assert.equal(await dailyCostCap({}, null, null, "student"), 1.6667);
  assert.equal(await dailyCostCap({}, null, null, "co_resident"), 2);
  assert.equal(await dailyCostCap({}, null, null, "physician_pro"), 8.3333);
});
test("env still overrides the code default; unknown role falls to the global cap", async () => {
  assert.equal(await dailyCostCap({ AI_COST_CAP_STUDENT: "9" }, null, null, "student"), 9);
  assert.equal(await dailyCostCap({ AI_DAILY_COST_CAP_INR: "3" }, null, null, "visitor"), 3);
});
test("plan prices default in code: production has no copy in wrangler.toml (Pages allows 128 bindings)", () => {
  assert.deepEqual(["PRO_PRICE_MONTHLY", "PRO_PRICE_ANNUAL", "STUDENT_PRICE_MONTHLY", "CORESIDENT_PRICE_MONTHLY"].map((k) => DEFAULTS[k]), [59900, 499900, 19900, 29900]);
  const billing = readFileSync(new URL("../functions/api/billing/[[path]].js", import.meta.url), "utf8");
  for (const p of ['"PRO_PRICE_MONTHLY", 59900', '"PRO_PRICE_ANNUAL", 499900', '"STUDENT_PRICE_MONTHLY", 19900', '"STUDENT_PRICE_ANNUAL", 199900', '"CORESIDENT_PRICE_MONTHLY", 29900']) assert.ok(billing.includes("P(" + p + ")"), p);
});
