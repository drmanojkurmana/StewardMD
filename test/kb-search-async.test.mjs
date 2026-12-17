// test/kb-search-async.test.mjs - FASTUP 3.1: kb-search.js buildIndexAsync (slices, used at idle by reasoning.js
// when smd_fastup_kbidx is on) builds exactly the index buildIndex builds, on the real shipped KB.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const KS = require("../kb-search.js");
const A = new URL("../kb/dist/kb.enrichment.js", import.meta.url), B = new URL("../kb/dist/kb.enrichment.2.js", import.meta.url);
const HAVE = existsSync(A) && existsSync(B);
function kb() { const w = {}; const c = { window: w }; vm.createContext(c); vm.runInContext(readFileSync(A, "utf8"), c); vm.runInContext(readFileSync(B, "utf8"), c); return w.KB_ENRICHMENT.byId; }
const flat = (x) => JSON.stringify({ arr: x.map((e) => e), vocab: x.vocab, byLen: x.byLen, ids: Object.keys(x.byId) });
const branch = (s) => (s || "").slice(0, 3);
test("buildIndexAsync === buildIndex on the shipped KB", { skip: !HAVE }, async () => {
  const H = kb();
  const a = KS.buildIndex(H, { branch });
  const b = await new Promise((res, rej) => KS.buildIndexAsync(H, { branch }, (e, out) => (e ? rej(e) : res(out))));
  assert.ok(a.length > 5000);
  assert.equal(b.length, a.length);
  assert.equal(flat(b), flat(a));
  assert.deepEqual(KS.search(b, "dka", { limit: 5 }).map((x) => x.d.id), KS.search(a, "dka", { limit: 5 }).map((x) => x.d.id));
});
test("buildIndexAsync yields between slices (does not finish synchronously)", async () => {
  const H = {}; for (let i = 0; i < 3000; i++) H["d" + i] = { name: "Disease number " + i + " with a longer name", aliases: ["alias " + i], clinicalPearls: ["pearl ".repeat(200)] };
  let done = false; const p = new Promise((r) => KS.buildIndexAsync(H, {}, (e, out) => { done = true; r(out); }));
  assert.equal(done, false);
  const out = await p; assert.equal(out.length, 3000);
});
