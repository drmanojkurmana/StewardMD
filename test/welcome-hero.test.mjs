// welcome-hero.js: the before-sign-in welcome screen (owner, 2026-12-16).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const W = require(join(ROOT, "welcome-hero.js"));

test("copy is StewardMD's own: headline, the brand intro's tagline, no invented claims", () => {
  assert.equal(W.COPY.title1 + " " + W.COPY.title2, "Welcome to StewardMD!");
  assert.equal(W.TAGLINE, "CLINICAL DECISION SUPPORT");
  const intro = readFileSync(join(ROOT, "index.html"), "utf8");
  assert.ok(intro.includes("CLINICAL DECISION SUPPORT PLATFORM"), "tagline comes from the brand intro");
  assert.ok(!/\d/.test(W.COPY.sub), "no numbers or counts in the subtitle");
});

test("no em-dash in the file (app-facing text rule)", () => {
  const src = readFileSync(join(ROOT, "welcome-hero.js"), "utf8");
  assert.ok(!src.includes("—"), "em-dash found");
});

test("ring repeats whole taglines and fills the circle at every phone and tablet size", () => {
  for (const s of [160, 260, 320, 380, 420, 600]) {
    const r = W.ring(s);
    const unit = W.TAGLINE + " • ";
    assert.equal(r.text.length % unit.length, 0, "whole repeats at " + s);
    assert.equal(r.n, r.text.length);
    assert.ok(Math.abs(r.step * r.n - 360) < 1e-9);
    const spacing = (2 * Math.PI * r.R) / r.n;
    assert.ok(spacing > r.fs * 0.45 && spacing < r.fs * 1.1, `letters ${spacing.toFixed(1)}px apart at font ${r.fs}px (s=${s})`);
    assert.ok(r.R < s / 2, "ring stays inside the scene");
  }
});

test("flag: default on, smd_welcome_hero=0 or ?wh=0 turns it off", () => {
  const ls = (v) => ({ getItem: () => v });
  assert.equal(W.flagOn(ls(null), ""), true);
  assert.equal(W.flagOn(ls("0"), ""), false);
  assert.equal(W.flagOn(ls("false"), ""), false);
  assert.equal(W.flagOn(ls(null), "?wh=0"), false);
  assert.equal(W.flagOn(ls("0"), "?wh=1"), true);
});

test("onboarding wiring: not before sign-in; once after sign-up, ahead of the usual first run (owner 2026-12-18)", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const a = html.indexOf("/welcome-hero.js?v="), b = html.indexOf("/onboard-v2.js?v=");
  assert.ok(a > 0 && b > a, "welcome-hero.js loads in the onboard block ahead of onboard-v2.js");
  const ob = readFileSync(join(ROOT, "onboard-v2.js"), "utf8");
  assert.ok(ob.includes("pre: true, step: firstPreStep(),") && !ob.includes("welcomeOn() ? 9"), "runPre no longer starts at the welcome");
  assert.ok(/function firstPreStep\(\) \{ return personaOn\(\) \? 10 : storyReady\(\) \? 0 : 1; \}/.test(ob), "falls back to the old first step");
  assert.ok(/function welcomeAfter\(next\)/.test(ob) && ob.includes("welcomeAfter: welcomeAfter"), "after-sign-up welcome exposed");
  assert.ok(ob.includes('"smd_wh_seen:" + u.uid') && ob.includes("G.localStorage.getItem(RETURNING) === \"1\""), "once per account, not for Sign in with a known account");
  assert.ok(ob.includes("onNext: function () { track(\"ob2_welcome_next\", {}); close(false); }") && ob.includes("onSkip: function () { track(\"ob2_welcome_skip\", {}); close(true); }"));
  const oj = readFileSync(join(ROOT, "onboarding.js"), "utf8");
  assert.ok(oj.includes("O.welcomeAfter(function (skipped) { if (!skipped) firstRun(O); })) return;\n      firstRun(O);"), "Get started carries on to the usual first run, Skip goes Home");
  assert.ok(html.includes("dsh1-wh1\"") && html.includes("paywallcut1-wh2\""), "onboarding.js and onboard-v2.js tokens bumped");
  const an = readFileSync(join(ROOT, "functions/_analytics.js"), "utf8");
  for (const e of ["ob2_welcome_view", "ob2_welcome_next", "ob2_welcome_skip"]) assert.ok(an.includes('"' + e + '"'), e + " is allow-listed");
});

test("polish pass (owner 2026-12-18): turning capsule, tap to spin, motes, legible ring, still under reduced motion", () => {
  const src = readFileSync(join(ROOT, "welcome-hero.js"), "utf8");
  // the subtitle no longer repeats the ring's tagline
  assert.ok(!W.COPY.sub.toLowerCase().includes("clinical decision support"), "subtitle repeats the ring");
  // the mark rolls round the cap, clipped to it, and hides on the far half of each turn
  assert.ok(/class="wh-roll"/.test(src) && src.includes("@keyframes whRoll") && /50%,100%\{transform:translateX\(50px\) scaleX\(\.06\);opacity:0\}/.test(src));
  assert.ok(src.includes('kc)"><g class="wh-roll">'), "mark clipped to the cap");
  // the ring uses the display font's real top weight (800), not a faux bold
  assert.ok(src.includes("font:800 var(--wh-fs)") && !src.includes("font:900 var(--wh-fs)"));
  // tap to spin, and every animation pauses while the app is in the background
  assert.ok(src.includes('sw.addEventListener("click", twirl)') && src.includes("@keyframes whTwirl"));
  assert.ok(src.includes('D.addEventListener("visibilitychange", onVis)') && src.includes('D.removeEventListener("visibilitychange", onVis)'));
  // reduced motion: roll, drop and motes are still, both via the class and the media query
  for (const sel of [".wh-rm .wh-roll", ".wh-rm .wh-drop", ".wh-rm .wh-motes{display:none}", "@media (prefers-reduced-motion:reduce){"]) assert.ok(src.includes(sel), sel);
  assert.ok(/@media \(prefers-reduced-motion:reduce\)\{[^"]*\.wh-roll[^"]*\.wh-motes\{display:none\}/.test(src), "media query covers roll and motes");
  // the new build reaches phones: version token bumped
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  assert.ok(html.includes("/welcome-hero.js?v=wh4"), "cache-bust token");
});

test("owner's answers AACBB (2026-12-18): real 3D capsule with a fallback, one wide Get started button", () => {
  const src = readFileSync(join(ROOT, "welcome-hero.js"), "utf8");
  assert.equal(W.COPY.sub, "Built for doctors and medical students.");
  assert.equal(W.COPY.nextLabel, "Get started");
  // no step dots on a single screen; the button carries its own words
  assert.ok(!src.includes("wh-dots") && src.includes('class="wh-next"><span>'), "dots gone, labelled button");
  // the 3D capsule: own WebGL1 shader, no library, and the drawn capsule whenever WebGL cannot be used
  assert.ok(src.includes("failIfMajorPerformanceCaveat: true") && src.includes('"webglcontextlost"') && src.includes("WEBGL_lose_context"));
  assert.ok(src.includes("if (!gl3) svgFallback()") && src.includes("drop.innerHTML = capsuleSvg(opts.markSrc)"), "falls back to the SVG capsule");
  assert.ok(!/three(\.min)?\.js|import\s/.test(src), "no library");
  assert.ok(src.includes("Math.min(2, G.devicePixelRatio || 1)"), "at most 2x pixels");
  assert.ok(src.includes("if (gl3) gl3.pause(true)") && src.includes("gl3.pause(!!D.hidden || leaving)"), "stops when hidden or leaving");
  assert.ok(src.includes("if (gl3) { gl3.kick(); return; }"), "tap spins the 3D capsule");
  // flag smd_welcome_gl: default on, "0" or ?whgl=0 keeps the drawn capsule
  const ls = (v) => ({ getItem: () => v });
  assert.equal(W.glOn(ls(null), ""), true);
  assert.equal(W.glOn(ls("0"), ""), false);
  assert.equal(W.glOn(ls(null), "?whgl=0"), false);
  assert.equal(W.glOn(ls("0"), "?whgl=1"), true);
  // the capsule's shape: the cap is wider than the body it sleeves, the band sits at the cap's rim
  const C = W.CAPSULE;
  assert.ok(C.cap[2] > C.body[2] && C.body[1] > C.cap[0] && C.body[0] < C.cap[0] && C.band > 0 && C.band < 0.2);
  assert.ok(C.logo[0] > C.cap[0] + C.band && C.logo[1] < C.cap[1] + C.cap[2], "the mark sits on the cap");
});
