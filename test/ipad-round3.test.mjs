/* Whole-app iPad pass of 2027-01-02: one guard per shared fault that code alone can check. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync as r, readdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

test("no phone-on-its-side rule can reach an iPad whose keyboard is open", () => {
  // Sideways with the keyboard open an iPad is about 420 px tall: "landscape and short" is not only a phone.
  const bad = [];
  for (const f of ["antibiogram.js", "best-smdui.css"]) {
    for (const m of r(f, "utf8").matchAll(/@media ?\(orientation: ?landscape\) and [^{]*max-height: ?5\d\dpx\) ?\{([\s\S]{0,400})/g)) if (!/^[^{}]*html:not\(\.smd-tablet\)/.test(m[1].replace(/\/\*[\s\S]*?\*\//g, ""))) bad.push(f);
  }
  assert.deepEqual(bad, []);
  assert.match(r("surgx-screens.js", "utf8"), /innerHeight < 520 && !document\.documentElement\.classList\.contains\("smd-tablet"\)/);
});

test("the field being typed in is brought back when the keyboard shortens the app", () => {
  const K = require("../keyboard-aware.js");
  assert.equal(K.inView({ top: 100, bottom: 148, height: 48 }, 420, null), true);
  assert.equal(K.inView({ top: 500, bottom: 548, height: 48 }, 420, null), false, "below the new bottom edge");
  assert.equal(K.inView({ top: 60, bottom: 108, height: 48 }, 420, { top: 90, bottom: 420 }), false, "under the page's header");
  assert.equal(K.inView({ top: 0, bottom: 900, height: 900 }, 420, null), true, "a long note is already on the screen");
});

test("every list that sits beside an open item has a layout for the iPad turned upright", () => {
  const css = r("ipad-turn.css", "utf8"), all = readdirSync(".").filter((f) => /^ipad-.*\.css$/.test(f) && f !== "ipad-turn.css").map((f) => r(f, "utf8")).join("\n");
  for (const c of [".sgx-split-list", ".pgl-split-list", ".fc-split-list", ".w-ipad-rail", ".rv-split", ".icd-split", ".gs-split"]) { assert.ok(all.includes(c), c + " is drawn"); assert.ok(css.includes(c), c + " has an upright layout"); }
  assert.match(r("index.html", "utf8"), /ipad-care\.css[^>]*>.*\/ipad-turn\.css\?v=/);
});

test("a lesson is found by any words of its name or its unit, accents aside", () => {
  const F = require("../lesson-find.js");
  assert.ok(F.hit("placenta", "The placenta, cord and liquor", "Physiology of pregnancy"));
  assert.ok(F.hit("liquor pregnancy", "The placenta, cord and liquor", "Physiology of pregnancy"));
  assert.ok(F.hit("sjogren", "Sjögren and the dry eye", "Lids"));
  assert.ok(!F.hit("ctg", "The placenta, cord and liquor", "Physiology of pregnancy"));
  assert.match(r("index.html", "utf8"), /<script src="\/lesson-find\.js\?v=/);
});
