// Otós real pictures (otos/real.json, built by tools/otos-real-pictures.py): only CC BY or CC0, always credited, neutral file
// names (the address is in the page before the answer), and every picture belongs to a case that exists.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
const J = (f) => JSON.parse(readFileSync(f, "utf8")), items = J("otos/real.json").items, sc = J("otos/scope/content.json");
const ids = { ear: J("otos/ear/findings.json").findings.map((x) => x.id), scope: sc.nose.concat(sc.larynx).map((x) => x.id), vertigo: J("otos/vertigo/cases.json").cases.map((x) => x.id) };
test("every picture is free to use and says whose it is", () => {
  assert.ok(items.length >= 40);
  for (const x of items) { assert.match(x.licence, /^(CC BY \d\.\d|CC0 1\.0)$/, x.src); assert.match(x.url, /^https:\/\/(pmc\.ncbi\.nlm\.nih\.gov\/articles\/PMC\d+\/|commons\.wikimedia\.org\/wiki\/File:)/, x.src); assert.ok(x.credit.length > 12 && /\((cropped|made smaller)\)$/.test(x.credit), x.src); }
});
test("each picture belongs to a real case and has words in both languages", () => {
  for (const x of items) { for (const c of x.cases) assert.ok(ids[x.lab].includes(c), x.lab + " " + c); for (const t of [x.caption, x.alt]) assert.ok(t.en && /[ऀ-ॿ]/.test(t.hi) && !/—/.test(t.en + t.hi), x.src); assert.ok(x.w >= 200 && x.h >= 200 && [undefined, "R", "L"].includes(x.side), x.src); }
});
test("file names give nothing away, and list and folder agree", () => {
  for (const x of items) { assert.match(x.src, /^real\/p\d{3}\.webp$/); assert.ok(existsSync("otos/" + x.src), x.src); }
  assert.deepEqual(readdirSync("otos/real").sort(), items.map((x) => x.src.slice(5)).sort());
});
test("the labs show them through the shared button, loaded before the labs", () => {
  const L = readFileSync("otos-loader.js", "utf8"); assert.ok(L.indexOf('"specialty-real.js"') > 0 && L.indexOf('"specialty-real.js"') < L.indexOf('"otos-labs.js"') && L.includes('"specialty-real.css"'));
  for (const f of ["otos-ear.js", "otos-scope.js", "otos-vertigo.js"]) assert.match(readFileSync(f, "utf8"), /L\.real\(/, f);
});
