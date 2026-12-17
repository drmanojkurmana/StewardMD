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
  assert.match(read("index.html"), /appearance\.css\?v=[^"]*-uia\d[\w-]*"/, "cache token bumped so the phone loads the new file");
});

test("Neonatal: text on the teal accent stays readable in dark mode (was white on light teal, 2.45:1)", () => {
  const js = read("neo-hub.js");
  assert.match(js, /body\.dark #neoHub,body\.v3-dark #neoHub\{[^}]*--nh-on-acc:#06211e/);
  assert.match(js, /#neoHub \.nh-btn\.pri\{background:var\(--nh-acc\);color:var\(--nh-on-acc,#fff\)\}/);
  assert.match(js, /\.nh-beta\{[^}]*color:var\(--nh-on-acc,#fff\)/);
  assert.ok(!/background:var\(--nh-acc\)[^}]*color:#fff\}/.test(js) && !/color:#fff;background:var\(--nh-acc\)/.test(js), "no fixed white text on the accent");
  const flags = read("neo-flags.js"), ver = flags.match(/var VER = "([^"]+)"/)[1];
  assert.ok(read("index.html").includes("neo-flags.js?v=" + ver + '"'), "neo-flags token matches VER");
});

test("OPD Queue: the Personal clinic button keeps white text on its dark green (was 1.79:1 in dark mode)", () => {
  assert.match(read("queue.js"), /data-q-act="typeclinic" style="margin-top:10px;background:#0b5c56;color:#fff"/);
});

test("Knowledge Library: the selected filter chip is readable in dark mode (was white on lavender, 1.8:1)", () => {
  const css = read("appearance.css");
  assert.match(css.slice(css.indexOf("4. Knowledge Library filter chips")), /body\.dark #sbrefOverlay:not\(#_\):not\(#_\) \.kblib-discover \.kblib-f\.on \{\s*color: #17153a !important;/);
  assert.match(read("knowledge-library.css"), /body\.dark \.kblib-discover \{ --kl-accent:#bebaff; \}/, "the dark accent this fix is paired with");
});

test("back swipe presses the real button when the back icon is an SVG", () => {
  const s = read("swipe-back.js");
  assert.match(s, /instanceof HTMLElement/, "SVG matches are mapped to their button");
  assert.match(s, /press\(ctrl\)/, "goBack presses through a helper that works for any element");
  assert.match(read("index.html"), /swipe-back\.js\?v=[^"]*-uia\d[\w-]*"/, "cache token bumped");
});

test("AgentConnect Done button can be reached by the back swipe", () => {
  assert.match(read("home.js"), /closeBtn\.setAttribute\("data-act", "close"\)/);
  assert.match(read("index.html"), /\/home\.js\?v=[^"]*-uia2[\w-]*"/, "cache token bumped");
});
