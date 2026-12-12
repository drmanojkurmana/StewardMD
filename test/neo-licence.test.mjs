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

test("every quoted object in every file carries own-words text, never the quote verbatim", () => {
  // Phases 2 and 3 (2026-12-12 sessions 2 and 3) covered all files except growth-preterm;
  // phase 4 (session 4) added growth-preterm, so this now loops over every data file
  // (monograph-neonatal.json has no quote fields and simply checks zero).
  let checked = 0;
  for (const f of files) {
    const stack = [load(f)];
    while (stack.length) {
      const n = stack.pop();
      if (Array.isArray(n)) { stack.push.apply(stack, n); continue; }
      if (!n || typeof n !== "object") continue;
      if (typeof n.quote === "string") {
        checked++;
        assert.ok(typeof n.text === "string" && n.text.trim(), f + ": quoted object has no own-words text: " + String(n.quote).slice(0, 60));
        assert.notEqual(n.text.trim(), n.quote.trim(), f + ": text must not copy the quote verbatim");
        assert.ok(!/[—–]/.test(n.text), f + ": text has an em dash or en dash: " + n.text.slice(0, 60));
      }
      Object.values(n).forEach((v) => stack.push(v));
    }
  }
  assert.ok(checked > 1200, "expected phases 2 to 4 quoted objects to be checked, got " + checked);
});

test("the app never displays a source quote (hub source line, paediatric dose block, growth reflex parts)", () => {
  const hub = readFileSync(new URL("../neo-hub.js", import.meta.url), "utf8");
  const dose = readFileSync(new URL("../neo-dose.js", import.meta.url), "utf8");
  const growth = readFileSync(new URL("../neo-growth.js", import.meta.url), "utf8");
  assert.ok(!hub.includes("item.quote"), "neo-hub srcLine must not print item.quote");
  assert.ok(!dose.includes("p.quote"), "neo-dose must not print the paediatric register quote");
  assert.ok(!growth.includes("x.quote"), "neo-growth reflex part() must not fall back to the source quote");
  assert.ok(growth.includes("being prepared"), "neo-growth must say plainly when an own-words summary is pending");
  assert.ok(hub.includes("being prepared"), "neo-hub must say plainly when an own-words summary is pending");
});

test("growth and bilirubin curves are drawn by our own code from numeric values, with no copied chart images (phase 4)", () => {
  const growth = readFileSync(new URL("../neo-growth.js", import.meta.url), "utf8");
  const bili = readFileSync(new URL("../neo-bili.js", import.meta.url), "utf8");
  for (const [name, src] of [["neo-growth.js", growth], ["neo-bili.js", bili]]) {
    assert.ok(!/<img[\s>]/i.test(src), name + " must not embed a chart image");
    assert.ok(!/\.(png|jpe?g|gif|webp)["']/i.test(src), name + " must not reference a chart image file");
  }
  assert.ok(bili.includes("<svg"), "neo-bili must draw its threshold curves with its own SVG code");
  assert.ok(growth.includes("zVals") && growth.includes("postnatal"), "neo-growth must read the published numeric tables in its own engine");
  // The published numeric values themselves stay in the data files, each block naming its source table.
  const gp = load("growth-preterm.json");
  assert.ok((gp.charts || []).length >= 3, "growth-preterm: INTERGROWTH charts on file");
  for (const c of gp.charts) {
    const blocks = Object.values(c.sexes || {}).flatMap((s) => Object.values(s || {}));
    assert.ok(blocks.length, "growth-preterm " + c.id + ": no sex and measure blocks");
    for (const b of blocks) {
      assert.ok(b.table_src, "growth-preterm " + c.id + ": table block missing its source table citation");
      assert.ok(Array.isArray(b.table) && b.table.length, "growth-preterm " + c.id + ": table block has no numeric values");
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
