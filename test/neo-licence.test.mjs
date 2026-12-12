/* Neonatal licence fix (licneo): no dose or threshold number may change while copied
 * text is rewritten in our own words, every file carries full citations (name, year,
 * URL), and the four high-alert drugs trigger the second-check gate.
 *
 * node --test --experimental-test-module-mocks test/neo-licence.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fingerprintAll } from "../scripts/neo/licneo-numbers.mjs";

const DIR = new URL("../data/neo/", import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith(".json")).sort();
const load = (f) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));

test("no dose or threshold number changed since the licence-fix baseline", () => {
  const base = JSON.parse(readFileSync(new URL("neo-licence-baseline.json", import.meta.url), "utf8"));
  const now = fingerprintAll();
  assert.deepEqual(Object.keys(now).sort(), Object.keys(base).sort(), "file list differs from baseline");
  for (const f of Object.keys(base)) {
    assert.equal(now[f].count, base[f].count, f + ": numeric value count changed");
    assert.equal(now[f].sha256, base[f].sha256, f + ": numeric values changed (see scripts/neo/licneo-numbers.mjs --check)");
  }
});

test("every file cites each source by name, year (accessed) and URL", () => {
  for (const f of files) {
    const d = load(f);
    if (d.kind === "neo-monograph") {
      assert.ok(d.source, f + ": monograph file must name its source");
      continue;
    }
    const S = d.sources || {};
    assert.ok(Object.keys(S).length, f + ": no sources");
    for (const [id, s] of Object.entries(S)) {
      assert.ok(s.title, f + ":" + id + " missing title");
      assert.ok(s.licence, f + ":" + id + " missing licence");
      assert.match(String(s.accessed || ""), /^\d{4}-\d{2}-\d{2}$/, f + ":" + id + " accessed must be a YYYY-MM-DD date (the citation year)");
      assert.ok(s.url || (s.document === true && s.url === null), f + ":" + id + " missing url");
    }
  }
});

test("gentamicin, vancomycin, amikacin and phenobarbital are high-alert (audit 02)", () => {
  const want = { "dose-bands-ai.json": ["gentamicin", "vancomycin", "amikacin"], "dose-bands-other.json": ["phenobarbital"] };
  for (const [f, ids] of Object.entries(want)) {
    const byId = {};
    (load(f).drugs || []).forEach((dr) => { byId[dr.id] = dr; });
    for (const id of ids) {
      assert.ok(byId[id], f + ": " + id + " not found");
      assert.equal(byId[id].highAlert, true, f + ": " + id + " must be highAlert:true so the second-check gate fires");
    }
  }
});
