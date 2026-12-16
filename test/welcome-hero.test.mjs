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

test("onboarding wiring: loaded before onboard-v2, step 9 first, the old first step after it", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const a = html.indexOf("/welcome-hero.js?v="), b = html.indexOf("/onboard-v2.js?v=");
  assert.ok(a > 0 && b > a, "welcome-hero.js loads in the onboard block ahead of onboard-v2.js");
  const ob = readFileSync(join(ROOT, "onboard-v2.js"), "utf8");
  assert.ok(ob.includes("step: welcomeOn() ? 9 : firstPreStep()"), "runPre starts at the welcome when it is on");
  assert.ok(/function firstPreStep\(\) \{ return personaOn\(\) \? 10 : storyReady\(\) \? 0 : 1; \}/.test(ob), "falls back to the old first step");
  assert.ok(ob.includes('finishPre("signin")') && ob.includes("ob2_welcome_skip"), "Skip goes to sign-in like the Sign in pill");
  const an = readFileSync(join(ROOT, "functions/_analytics.js"), "utf8");
  for (const e of ["ob2_welcome_view", "ob2_welcome_next", "ob2_welcome_skip"]) assert.ok(an.includes('"' + e + '"'), e + " is allow-listed");
});
