// native-feel.css: app-wide native behaviour (owner 2026-10-16: "it should feel like a mobile app, not a webpage").
//   node --test test/native-feel.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const CSS = readFileSync(new URL("../native-feel.css", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("loaded early, after the design system and before any module stylesheet, with a kill switch", () => {
  const nf = HTML.indexOf("/native-feel.css?v="), ds = HTML.indexOf("/redesign-system.css?v=");
  assert.ok(nf > 0 && ds > 0 && nf > ds, "after redesign-system.css");
  assert.ok(nf < HTML.indexOf("/clinix.css?v="), "before module stylesheets");
  assert.match(HTML, /localStorage\.getItem\("smd_native_feel"\)==="0"\)document\.documentElement\.classList\.add\("no-native-feel"\)/);
});

test("every rule is scoped to html:not(.no-native-feel), so the switch turns all of it off", () => {
  const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.trim()).filter(Boolean);
  for (const r of rules) assert.match(r, /^(?::where\()?html:not\(\.no-native-feel\)/, "unscoped rule: " + r.slice(0, 60));
});

test("controls: no double-tap zoom, no selection, no callout; inputs stay selectable", () => {
  assert.match(CSS, /:is\(button,[^)]*\[data-act\][^)]*\)\s*\{[^}]*user-select: none;[^}]*-webkit-touch-callout: none;/);
  // touch-action lives in a zero-specificity :where() rule so a control's own touch-action (swipe pan-y,
  // sheet grab none) wins; at normal specificity it broke drags on Android (2026-12-15).
  assert.match(CSS, /:where\(html:not\(\.no-native-feel\)\) :where\(button,[^)]*\[data-act\][^)]*\)\s*\{\s*touch-action: manipulation;/);
  assert.match(CSS, /:is\(input, textarea, \[contenteditable\][^)]*\)\s*\{[^}]*user-select: text;/);
});

test("behaviour only: no colours, sizes or layout, so no module's look changes", () => {
  const body = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/(color|background|width|height|margin|padding|font|display|position)\s*:/.test(body.replace(/-webkit-tap-highlight-color/g, "")), "only behaviour properties");
});

test("Android drags: no button-wide touch-action rule outranks a control's own touch-action (2026-12-15)", () => {
  // A (0,1,1) ".bc button{touch-action:manipulation}" beat ".bc-swipe{touch-action:pan-y}", so Android Chrome
  // cancelled the Start war swipe mid-drag (iOS fires no such pointercancel). Both defaults must be :where().
  const BC = readFileSync(new URL("../bug-compass-ui.js", import.meta.url), "utf8");
  assert.ok(!/["']\.bc button,[^"']*touch-action:manipulation/.test(BC), "BugCompass button default must not be specific");
  assert.match(BC, /:where\(\.bc,\.bc-dlg\) :where\(button,\[role='button'\]\)\{touch-action:manipulation/);
  assert.match(BC, /\.bc-swipe\{[^"]*touch-action:pan-y/);
  assert.ok(!/^html:not\(\.no-native-feel\) :is\([^)]*\)\s*\{[^}]*touch-action/m.test(CSS), "native-feel touch-action only in :where()");
});
