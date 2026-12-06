// test/antibiogram-store-async.test.mjs - FASTUP: antibiogram-store.js expandAsync (rows in ~8 ms slices, used by
// load() when smd_fastup / smd_fastup_abg is on) gives exactly what expand() gives, on the real shipped bundle;
// and load() publishes the same data with the flag off and on.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLE = path.join(ROOT, "kb/antibiogram/antibiogram.json");
const HAVE = fs.existsSync(BUNDLE);

function ctx(flag) {
  const ls = flag ? { smd_fastup: flag } : {};
  const g = { console, setTimeout, Promise, Date, CustomEvent: function () {}, location: { search: "" },
    document: { dispatchEvent() {}, addEventListener() {} },
    localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem() {}, removeItem() {} },
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(fs.readFileSync(BUNDLE, "utf8"))) }) };
  g.window = g; g.self = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "antibiogram-rules.js"), "utf8"), g);
  // the store's own 2.5 s warm-up timer is harmless here: load() is shared and idempotent
  vm.runInContext(fs.readFileSync(path.join(ROOT, "antibiogram-store.js"), "utf8"), g);
  return g;
}
const fresh = () => JSON.parse(fs.readFileSync(BUNDLE, "utf8"));
const flat = (B) => JSON.stringify(B, (k, v) => (k === "src" && v && typeof v === "object" ? "#" + v.i : v));

test("expandAsync === expand on the shipped bundle", { skip: !HAVE }, async () => {
  const g = ctx(null);
  const a = g.ABG_STORE._expand(fresh());
  const b = await new Promise((res, rej) => g.ABG_STORE._expandAsync(fresh(), (e, out) => (e ? rej(e) : res(out))));
  assert.ok(a.rows.length > 1000);
  assert.equal(b.rows.length, a.rows.length);
  assert.equal(flat(b), flat(a));
  assert.ok(b.rows.every((r) => b.sources.includes(r.src)), "rows point at the bundle's own source objects");
});

test("load(): flag off and smd_fastup=1 publish the same data", { skip: !HAVE }, async () => {
  const off = ctx(null), on = ctx("1");
  const A = await off.ABG_STORE.load(), B = await on.ABG_STORE.load();
  assert.equal(flat(B), flat(A));
  assert.equal(JSON.stringify(on.ABG_STORE.scopes().map((x) => x.id)), JSON.stringify(off.ABG_STORE.scopes().map((x) => x.id)));
});
