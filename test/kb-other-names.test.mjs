// Other names shown under every disease (kb/other-names.json -> kb/dist/kb.othernames.js) and searched like aliases.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { check, render, pageNames, norm } from "../kb/tools/build-other-names.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const src = JSON.parse(read("kb/other-names.json")), pages = pageNames();

test("every entry is a real page; no name repeats the title, is listed twice or holds a dash or markup", () => {
  assert.deepEqual(check(src, pages).errors, []);
});
test("the checker catches bad entries", () => {
  const p = { a: "Alpha disease", b: "Beta" }, e = (names, none) => check({ names, none: none || [] }, p).errors.length;
  assert.equal(e({ a: ["A1"] }), 0);
  for (const bad of [{ a: ["alpha  Disease"] }, { a: ["X y", "x Y"] }, { a: ["one \u2014 two"] }, { a: ["<b>x</b>"] }, { a: [] }, { zzz: ["Q q"] }]) assert.equal(e(bad), 1, JSON.stringify(bad));
  assert.equal(e({ a: ["A1"] }, ["a"]), 1);
  assert.deepEqual(check({ names: { a: ["A1"] }, none: [] }, p).todo, ["b"]);
});
test("the built file matches the reviewed list", () => {
  assert.equal(read("kb/dist/kb.othernames.js"), render(src));
});
test("names that mean something else stay out", () => {
  const has = (id, n) => (src.names[id] || []).some((x) => norm(x) === norm(n));
  assert.ok(has("young_syndrome", "Barry-Perkins-Young syndrome"));
  assert.ok(has("allergic_rhinitis", "Hay fever"));
  assert.ok(!has("strongyloidiasis", "threadworm infection"));       // that is pinworm in the UK and India
  assert.ok(!has("hypertrophic_cardiomyopathy", "hypertrophic obstructive cardiomyopathy"));   // one form of it
});
test("loader, worker, offline pack and native build all carry the file", () => {
  const url = read("kb-loader.js").match(/\/kb\/dist\/kb\.othernames\.js\?v=([\w-]+)/);
  assert.ok(url);
  assert.match(read("dutypack-core.js"), new RegExp(`kbOtherVer: "${url[1]}"`));
  const b = read("scripts/build-www.sh");
  assert.ok(b.split("kb/dist/kb.othernames.js").length >= 3, "copied into www and in the encrypted list");
  assert.match(read("kb-search-worker.js"), /importScripts\(m\.other\)/);
});
test("search finds a disease by each of its other names", () => {
  const require = createRequire(import.meta.url);
  globalThis.window = globalThis;
  for (const f of ["kb/dist/kb.othernames.js", "kb/dist/kb.enrichment.js", "kb/dist/kb.enrichment.2.js"]) (0, eval)(read(f));
  const K = require("../kb-search.js"), H = globalThis.KB_ENRICHMENT.byId, idx = K.buildIndex(H, {});
  const ids = Object.keys(src.names).filter((id) => H[id]);
  const miss = [];
  for (let i = 0; i < ids.length; i += 23) for (const n of src.names[ids[i]]) if (n.length > 5 && !K.search(idx, n, { limit: 12 }).some((x) => x.d.id === ids[i])) miss.push(`${ids[i]}: ${n}`);
  assert.deepEqual(miss, []);
});
