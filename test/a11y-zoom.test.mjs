// Accessibility P1 (audit 08-platform): 44px hit areas, labelled switches. Zoom stays LOCKED (owner rule 2026-12-13).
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

// Owner rule 2026-12-13: the app NEVER zooms (pinch, double-tap or input focus). Do not remove this lock.
test("viewport locks zoom: maximum-scale=1 and user-scalable=no, keeps device width and cover", () => {
  const m = html.match(/<meta name="viewport" content="([^"]+)">/);
  assert.ok(m, "viewport meta present");
  assert.match(m[1], /width=device-width/);
  assert.match(m[1], /viewport-fit=cover/);
  assert.match(m[1], /maximum-scale=1(\.0)?/, "maximum-scale lock (stops double-tap and focus zoom)");
  assert.match(m[1], /user-scalable=no/, "user-scalable lock");
});

test("iOS pinch is blocked by a document-level gesture guard", () => {
  assert.ok(html.includes('["gesturestart","gesturechange","gestureend"].forEach'), "gesture preventDefault listener present");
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
  for (const sel of ["#themeToggle::before", ".smd-search-btn::before", ".sb-menu-btn::before", ".session-signout::before", ".sbr-sw::before", ".smd-nav-sw::before", ".hv-tg::before", ".bc-sw::before", ".mc-switch::before", ".sb-x::before", ".smd-sba-btn::before", ".sb-foot a::before"]) {
    assert.ok(css.includes(sel), sel + " hit-area rule present");
  }
  assert.match(css, /\.hrf-head \.hrf-menu\.hrf-inline \.rds-icon-btn::before\{content:"";position:absolute;inset:-3px\}/, "Home inline menu button keeps a 44px hit area");
  assert.ok(!css.includes(".hrf-menu.hrf-inline .rds-icon-btn::before{content:none"), "hit area no longer stripped");
  assert.match(read("today-history.css"), /\.hrf-date\[data-th\]::before\{content:"";position:absolute;inset:-13px 0\}/, "Home date button keeps a 44px hit area");
  assert.match(read("maik-atmosphere.css"), /\.mk-atmo-pre-btn::before\s*\{[^}]*inset:\s*-8px 0/, "Atmosphere preset chips keep a 44px hit area");
  assert.match(read("maik-atmosphere.css"), /\.mk-atmo-cpick\s*\{[^}]*width:\s*44px;\s*height:\s*44px/, "Atmosphere color pickers are 44x44");
  assert.match(read("maik-atmosphere.css"), /\.mk-atmo-ctxt\s*\{[^}]*min-height:\s*44px;[^}]*16px/, "Atmosphere hex inputs are 44px tall and 16px");
});

test("footer links, Settings, and shared kit buttons/inputs meet the 44px minimum", () => {
  assert.match(html, /\.app-footer-link\{[^}]*min-height:44px/, "base footer link is 44px tall");
  assert.match(read("abx-redesign.css"), /\.app-footer-link \{[^}]*min-height: 44px/, "abx footer link is 44px tall");
  assert.ok(!/min-height: 40px/.test(css), "no 40px min-height buttons left in the shared sheet");
  const sui = read("settings-ui.css");
  assert.match(sui, /\.sbr-sw:before\{[^}]*inset:\s*-11px -3px/, "Settings switch hit area >= 44px");
  assert.match(sui, /\.sbr-xa-btn\{[^}]*min-height:\s*44px/, "Experimental action button >= 44px");
  assert.match(sui, /\.settings-done\{min-width:44px;min-height:44px/, "Display Done button >= 44x44");
  assert.match(read("sidebar-redesign.js"), /\.sbr-row\{[^}]*min-height:44px/, "Sidebar drawer rows >= 44px");
  const kits = read("specialty-kits.css");
  assert.match(kits, /\.kit \.kit-link\s*\{\s*min-height:\s*44px/, "Kit link >= 44px");
  assert.match(kits, /\.kit \.kit-inp\s*\{[^}]*min-height:\s*44px;[^}]*16px/, "Kit input >= 44px and 16px");
  assert.match(kits, /\.kit \.kit-add\s*\{[^}]*min-height:\s*44px/, "Kit primary button >= 44px");
  assert.match(kits, /\.kit \.kit-clear,\s*\.kit \.kit-seg\s*\{\s*min-height:\s*44px/, "Kit secondary/seg buttons >= 44px");
});

test("sign-out icon button has an accessible name", () => {
  assert.match(html, /id="sessionSignOut" title="Sign out" aria-label="Sign out"/);
});
