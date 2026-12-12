// Accessibility P1 (audit 08-platform): pinch zoom allowed, 44px hit areas, labelled switches.
// Static contract tests over the shipped sources; the rendered scan lives in test/run-a11y-zoom-ui.mjs.
// node --test --experimental-test-module-mocks --experimental-sqlite test/a11y-zoom.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const html = read("index.html");
const home = read("home.js");
const css = read("redesign-system.css");
const bug = read("bug-report.js");

test("viewport allows pinch zoom but keeps device width and cover", () => {
  const m = html.match(/<meta name="viewport" content="([^"]+)">/);
  assert.ok(m, "viewport meta present");
  assert.match(m[1], /width=device-width/);
  assert.match(m[1], /viewport-fit=cover/);
  assert.ok(!/user-scalable/.test(m[1]), "no user-scalable lock");
  assert.ok(!/maximum-scale/.test(m[1]), "no maximum-scale lock");
});

test("no document-level gesture cancellation blocks iOS pinch zoom", () => {
  assert.ok(!/gesturestart/.test(html) || !/preventDefault/.test(html.split("gesturestart")[0].slice(-400)), "gesture guard removed");
  assert.ok(!html.includes('["gesturestart","gesturechange","gestureend"].forEach'), "gesture preventDefault listener gone");
});

test("canvas gesture surfaces keep their own touch-action handling", () => {
  // Study notebook zoom canvas and similar surfaces opt out of browser gestures locally;
  // removing the page-level zoom lock must not strip those.
  assert.match(read("study.css"), /touch-action:\s*none/);
});

test("every Display sheet switch carries switch semantics and a name", () => {
  for (const id of ["hvAuto", "hvHaptics", "hvSounds"]) {
    const m = home.match(new RegExp('<button class="hv-tg" id="' + id + '"([^>]*)>'));
    assert.ok(m, id + " switch rendered");
    assert.match(m[1], /role="switch"/, id + " has role=switch");
    assert.match(m[1], /aria-checked=/, id + " has aria-checked");
    assert.match(m[1], /aria-label="[^"]+"/, id + " has an accessible name");
  }
  assert.match(home, /\[a, hp, sn2\]\.forEach/, "refreshD syncs hvSounds state too");
  assert.match(home, /"Soft interface sounds"/, "hvSounds keeps its label when synced");
});

test("shake-to-report switch reports its state", () => {
  assert.match(bug, /id="bcShake" role="switch" aria-checked="/, "initial aria-checked rendered");
  assert.ok(bug.includes('setAttribute("aria-checked", "false")'), "turning off clears aria-checked");
  assert.ok(bug.includes('setAttribute("aria-checked", String(ok))'), "turning on sets aria-checked from the result");
});

test("shared sub-44px controls gain a 44px hit area without visual change", () => {
  for (const sel of ["#themeToggle::before", ".smd-search-btn::before", ".sb-menu-btn::before", ".session-signout::before", ".sbr-sw::before", ".smd-nav-sw::before", ".hv-tg::before", ".bc-sw::before", ".mc-switch::before"]) {
    assert.ok(css.includes(sel), sel + " hit-area rule present");
  }
  assert.match(css, /\.hrf-head \.hrf-menu\.hrf-inline \.rds-icon-btn::before\{content:"";position:absolute;inset:-3px\}/, "Home inline menu button keeps a 44px hit area");
  assert.ok(!css.includes(".hrf-menu.hrf-inline .rds-icon-btn::before{content:none"), "hit area no longer stripped");
});

test("footer links and 40px shared buttons meet the 44px minimum", () => {
  assert.match(html, /\.app-footer-link\{[^}]*min-height:44px/, "base footer link is 44px tall");
  assert.match(read("abx-redesign.css"), /\.app-footer-link \{[^}]*min-height: 44px/, "abx footer link is 44px tall");
  assert.ok(!/min-height: 40px/.test(css), "no 40px min-height buttons left in the shared sheet");
});

test("sign-out icon button has an accessible name", () => {
  assert.match(html, /id="sessionSignOut" title="Sign out" aria-label="Sign out"/);
});
