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

test("My Cases and Drug Interactions top bars are solid in every glass appearance (no ghosting)", () => {
  const css = read("appearance.css");
  const i = css.indexOf("3. Top bars stay solid");
  assert.ok(i > 0, "readability rule 3 is present");
  const rule = css.slice(i);
  assert.match(rule, /#myCasesPanel:not\(#_\):not\(#_\) \.mcp-header/);
  assert.match(rule, /#miOverlay:not\(#_\):not\(#_\) \.ddi-head/);
  assert.match(rule, /background: var\(--panel, #ffffff\) !important/);
  assert.match(read("index.html"), /appearance\.css\?v=[^"]*-uia1"/, "cache token bumped so the phone loads the new file");
});
