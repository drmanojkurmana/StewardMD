/* test/ui-audit-fixes.test.mjs - guards for the fixes from the whole-app UI audit (owner 2026-12-16:
 * "Audit whole app and fix all UI mistakes or bugs please"). Source checks; the live layout checks are in
 * test/run-app-ui-audit.mjs (CI job "App UI audit"). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("../", import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, "utf8");

test("the stewardmd://home route steps back out of open screens (closeAllModules does not exist)", () => {
  const home = read("home.js");
  assert.ok(!/closeAllModules\s*&&\s*closeAllModules\(\)/.test(home), "no call to the missing closeAllModules");
  assert.match(home, /key === "home"\) \{[\s\S]{0,400}SMD_SWIPE_BACK[\s\S]{0,200}goBack\(\)/);
});
