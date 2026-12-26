/* The neonatal layer is held back on iOS until its dose data is signed, and a newborn there never gets a child's dose.
 * node --test test/neo-ios-hold.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
const SRC = fs.readFileSync(new URL("../neo-flags.js", import.meta.url), "utf8");
function flags(platform, search = "") {
  const added = [];
  const w = { location: { search }, localStorage: { getItem: () => "1", setItem() {} },
    document: { createElement: () => ({}), head: { appendChild: (s) => added.push(s.src) } } };
  if (platform) w.Capacitor = { getPlatform: () => platform };
  w.window = w; vm.createContext(w); vm.runInContext(SRC, w);
  return { F: w.SMD_NEO_FLAGS, added };
}
test("iOS: off, nothing loads, and no saved setting or link turns it on", () => {
  const { F, added } = flags("ios", "?neo=1&neo_dose=1");
  assert.equal(F.held(), true); assert.equal(F.on(), false); assert.equal(F.feature("dose"), false); assert.equal(added.length, 0);
});
test("Android and web are unchanged", () => {
  for (const p of ["android", null]) { const { F, added } = flags(p); assert.equal(F.held(), false); assert.equal(F.on(), true); assert.equal(added.length, F.FILES.length); }
});
test("a newborn gets no child or adult row while the layer is held back", () => {
  const src = fs.readFileSync(new URL("../dose-calc.js", import.meta.url), "utf8");
  assert.equal((src.match(/neoStrict\(\) \? withNeo\(S\.p\)|strict \? withNeo\(S\.p\)/g) || []).length, 2);
  assert.match(src, /strict = neoStrict\(\)/);
  const E = createRequire(import.meta.url)("../dose-calc.js");
  const drug = { n: "X", rows: [{ pop: "child", l: "c", lines: [] }, { pop: "adult", l: "a", lines: [] }] };
  const eng = E.compute ? E : E.ENGINE || E._engine;
  const r = eng.compute(drug, { ageY: 5 / 365.25, age: 5 / 365.25, weight: 3, neoStrict: true });
  assert.equal(r.strictNeo, true); assert.equal(r.rows.length, 0); assert.deepEqual(r.notes, [eng.NEO_NONE]);
});
