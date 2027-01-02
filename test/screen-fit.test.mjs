// screen-fit.js: every screen fills the phone or iPad screen exactly (owner 2026-12-17, RadioAnatome CT brain:
// "upper lower white gaps ... make sure the app always locked in fit to screen").
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const F = require("../screen-fit.js");

const SCREEN = { w: 390, h: 844 };
const full = { top: 0, left: 0, right: 390, bottom: 844, width: 390, height: 844 };

test("a screen that fills the glass is not shrunk", () => {
  assert.equal(F.isShrunk(full, SCREEN.w, SCREEN.h), false);
  // Sub-pixel rounding is not a gap.
  assert.equal(F.isShrunk({ top: 0.4, left: 0, right: 390, bottom: 843.6, width: 390, height: 843.2 }, 390, 844), false);
});

test("white bands top and bottom (the reported bug) are caught", () => {
  // A full-width page clipped or scaled to leave 40 px above and below.
  const r = { top: 40, left: 0, right: 390, bottom: 804, width: 390, height: 764 };
  assert.equal(F.isShrunk(r, SCREEN.w, SCREEN.h), true);
  assert.deepEqual(F.gaps(r, SCREEN.w, SCREEN.h), { top: 40, left: 0, right: 0, bottom: 40 });
  // A modal stuck at scale(.94): small bands on every side.
  const s = 0.94, w = 390 * s, h = 844 * s;
  assert.equal(F.isShrunk({ top: (844 - h) / 2, left: (390 - w) / 2, right: (390 + w) / 2, bottom: (844 + h) / 2, width: w, height: h }, 390, 844), true);
});

test("a layer pushed off the screen on purpose (drawer, slide, sink) is left alone", () => {
  assert.equal(F.isShrunk({ top: 0, left: -300, right: 90, bottom: 844, width: 390, height: 844 }, 390, 844), false);
  assert.equal(F.isShrunk({ top: 300, left: 0, right: 390, bottom: 1144, width: 390, height: 844 }, 390, 844), false);
});

test("a card or sheet (under half the screen) is not a screen", () => {
  assert.equal(F.isShrunk({ top: 500, left: 0, right: 390, bottom: 844, width: 390, height: 344 }, 390, 844), false);
});

test("bad input never claims a gap", () => {
  assert.equal(F.isShrunk(null, 390, 844), false);
  assert.equal(F.isShrunk(full, 0, 844), false);
  assert.equal(F.isShrunk({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }, 390, 844), false);
});

test("rects are compared to the screen probe, so the app zoom cannot fake a gap", () => {
  // At html zoom 0.95 an engine may report rects scaled; the probe is scaled the same way.
  const p = { top: 0, left: 0, width: 370.5, height: 801.8 };
  const layer = { top: 0, left: 0, right: 370.5, bottom: 801.8, width: 370.5, height: 801.8 };
  const r = F.relRect(layer, p);
  assert.equal(F.isShrunk(r, p.width, p.height), false);
  const shifted = F.relRect({ top: 10, left: 5, right: 375.5, bottom: 811.8, width: 370.5, height: 801.8 }, { top: 10, left: 5, width: 370.5, height: 801.8 });
  assert.equal(F.isShrunk(shifted, 370.5, 801.8), false);
});

test("only CSS that asks for the whole screen counts as a screen layer", () => {
  assert.equal(F.fillsByCss({ position: "fixed", top: "0px", right: "0px", bottom: "0px", left: "0px" }), true);
  assert.equal(F.fillsByCss({ position: "absolute", top: "0px", right: "0px", bottom: "0px", left: "0px" }), false);
  assert.equal(F.fillsByCss({ position: "fixed", top: "auto", right: "0px", bottom: "0px", left: "0px" }), false, "a bottom sheet");
  assert.equal(F.fillsByCss(null), false);
});

test("identity transforms are not leftovers; a shrink or a move is", () => {
  ["", "none", "translate(0px, 0px)", "translate3d(0px,0px,0px)", "translateY(0px)", "scale(1)", "translateX(0px) scale(1)", "matrix(1, 0, 0, 1, 0, 0)"]
    .forEach((t) => assert.equal(F.movesOrShrinks(t), false, t));
  ["scale(0.97)", "translateY(12px) scale(.994)", "translateY(844px)", "matrix(0.94, 0, 0, 0.94, 11, 25)"]
    .forEach((t) => assert.equal(F.movesOrShrinks(t), true, t));
});

test("residue lists exactly what a stopped animation can leave", () => {
  assert.deepEqual(F.residue({ transform: "", scale: "", translate: "", clipPath: "" }), []);
  assert.deepEqual(F.residue({ transform: "none", scale: "1", translate: "0px 0px", clipPath: "inset(0px 0px 0px 0px round 0px)" }), []);
  const r = F.residue({ transform: "scale(0.97)", scale: "0.2", translate: "0px 120px", clipPath: "inset(212px 16px 520px 16px round 18px)" });
  assert.deepEqual(r.map((x) => x.prop), ["transform", "scale", "translate", "clipPath"]);
  assert.deepEqual(F.residue(null), []);
});

test("off switch: ?fitscreen=0 or smd_fit_screen=0; on by default", () => {
  assert.equal(F.flagOn("", null), true);
  assert.equal(F.flagOn("", "0"), false);
  assert.equal(F.flagOn("?fitscreen=0", null), false);
  assert.equal(F.flagOn("?a=1&fitscreen=off", "1"), false);
  assert.equal(F.flagOn("?fitscreen=1", "0"), true, "the query wins for a one-off test");
});

test("the screen is measured again until it has settled, and motion copies outlive their design life before removal", () => {
  assert.deepEqual(F.SETTLE.slice(0, 1), [0]);
  assert.ok(F.SETTLE[F.SETTLE.length - 1] >= 2000, "rotation and full screen exit can take over a second to settle");
  // smd-motion face copy: at most 320 ms of motion + 1500 ms safety net.
  assert.ok(F.GHOST_MAX_MS > 320 + 1500);
});

test("the app loads it, after the motion scripts it repairs", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const fit = html.indexOf('src="/screen-fit.js?v=');
  assert.ok(fit > 0, "index.html loads screen-fit.js");
  for (const s of ["/dialog-motion.js", "/smd-motion.js", "/page-motion.js", "/keyboard-aware.js"]) {
    const i = html.indexOf('src="' + s);
    assert.ok(i > 0 && i < fit, s + " loads before screen-fit.js");
  }
  assert.match(html.slice(fit - 40, fit + 60), /defer/);
});

test("in the app, element full screen never changes the WebView size (Android cancels it, iOS mis-sizes)", () => {
  const src = readFileSync(new URL("../screen-fit.js", import.meta.url), "utf8");
  assert.match(src, /if \(isNative\(\)\) shimFullscreen\(\);/);
  assert.match(src, /EP\.requestFullscreen = req/);
  assert.match(src, /html,body\{overscroll-behavior:none\}/);
  // The probe never counts as a screen for swipe-back or page-motion.
  assert.match(src, /visibility:hidden;pointer-events:none/);
  assert.match(src, /data-no-motion/);
});
