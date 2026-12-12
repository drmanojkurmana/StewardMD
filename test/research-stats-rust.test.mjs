// Rust Cox kernel (owner 2026-12-13: "switch stats to Rust where faster and same results"). research-stats-rust.js runs
// rust/research-stats/src/cox_core.rs, a line-for-line port of cox()'s Newton loop. Here every cox() result through Rust
// must equal the JS result: same iterations, convergence and warnings, numbers equal to 1e-10 relative, on the R
// fixtures (lung, veteran) and on random data with ties, categorical predictors, separation and no events.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const STATS = require("../research-stats.js");
const RUST = require("../research-stats-rust.js");

function csv(name) {
  const lines = readFileSync(new URL("./fixtures/survival/" + name, import.meta.url), "utf8").trim().split(/\r?\n/);
  const split = (l) => { const out = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out; };
  const head = split(lines[0]);
  return lines.slice(1).map((l) => { const c = split(l), o = {}; head.forEach((h, i) => { o[h] = c[i]; }); return o; });
}
const num = (s) => (s === "" || s === "NA" || s == null ? null : Number(s));

function close(a, b, path) {
  if (typeof a === "number" && typeof b === "number") {
    if (a === b) return;
    assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b)), path + ": rust " + a + " vs js " + b);
    return;
  }
  if (Array.isArray(a)) { assert.equal(a.length, b.length, path); a.forEach((v, i) => close(v, b[i], path + "[" + i + "]")); return; }
  if (a && typeof a === "object") { assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), path); for (const k of Object.keys(a)) close(a[k], b[k], path + "." + k); return; }
  assert.deepEqual(a, b, path);
}
function both(rows, spec, label) {
  STATS._useRust(RUST);
  const r = STATS.cox(rows, spec);
  const engine = STATS._coxEngine();
  const j = STATS.cox(rows, { ...spec, engine: "js" });
  assert.equal(STATS._coxEngine(), "js");
  STATS._useRust(null);
  close(r, j, label);
  return { r, engine };
}

test("the kernel loads", async () => {
  assert.equal(await RUST.whenReady(5000), true, String(RUST.error()));
});

test("R fixtures: lung and veteran, Efron and Breslow, through Rust equal the JS (which matches R)", async () => {
  await RUST.whenReady(5000);
  const lung = csv("lung.csv").map((r) => ({ time: num(r.time), status: num(r.status), age: num(r.age), sex: num(r.sex), "ph.ecog": num(r["ph.ecog"]) }));
  const vet = csv("veteran.csv").map((r) => ({ time: Number(r.time), status: Number(r.status), trt: Number(r.trt), celltype: r.celltype }));
  const P = (name, type, ref) => ({ name, type, reference: ref });
  for (const ties of ["efron", "breslow"]) {
    const a = both(lung, { time: "time", event: "status", predictors: [P("sex", "numeric")], ties }, "lung sex " + ties);
    assert.equal(a.engine, "rust");
    assert.equal(a.r.ok, true);
    both(lung, { time: "time", event: "status", predictors: [P("age", "numeric"), P("sex", "numeric"), P("ph.ecog", "numeric")], ties, maxIter: 100 }, "lung multi " + ties);
    const v = both(vet, { time: "time", event: "status", predictors: [P("trt", "numeric"), P("celltype", "categorical", "squamous")], ties, confLevel: 0.9 }, "veteran " + ties);
    assert.equal(v.r.coefficients.length, 4);
  }
});

test("random data: ties, categorical levels, many sizes, through Rust equal the JS", async () => {
  await RUST.whenReady(5000);
  let seed = 2026;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let compared = 0;
  for (let k = 0; k < 60; k++) {
    const n = 20 + Math.floor(rnd() * 400), p = 1 + (k % 4);
    const rows = [];
    for (let i = 0; i < n; i++) {
      const o = { e: rnd() < 0.6 ? 1 : 0, g: ["a", "b", "c"][Math.floor(rnd() * 3)] };
      let lp = 0;
      for (let c = 0; c < p; c++) { o["x" + c] = Math.round((rnd() * 4 - 2) * 100) / 100; lp += 0.3 * o["x" + c]; }
      o.t = Math.max(1, Math.round(-Math.log(rnd() + 1e-9) * 30 / Math.exp(lp)));   // integer times: many ties
      if (k % 7 === 0) o.x0 = i % 9 === 0 ? "" : o.x0;                                // some missing values
      rows.push(o);
    }
    const predictors = [];
    for (let c = 0; c < p; c++) predictors.push({ name: "x" + c, type: "numeric" });
    if (k % 3 === 0) predictors.push({ name: "g", type: "categorical" });
    both(rows, { time: "t", event: "e", predictors, ties: k % 2 ? "breslow" : "efron", maxIter: 100 }, "random " + k);
    compared++;
  }
  assert.equal(compared, 60);
});

test("edge cases: separation, no events, a constant predictor, maxIter 0 and 1 give the same result through Rust", async () => {
  await RUST.whenReady(5000);
  const sepRows = [];
  for (let i = 0; i < 40; i++) sepRows.push({ t: i + 1, e: 1, x: i < 20 ? 1 : 0 });   // x=1 always dies first: separation
  const s = both(sepRows, { time: "t", event: "e", predictors: [{ name: "x", type: "numeric" }], maxIter: 100 }, "separation");
  assert.equal(s.r.converged, false);
  const none = sepRows.map((r) => ({ ...r, e: 0 }));
  both(none, { time: "t", event: "e", predictors: [{ name: "x", type: "numeric" }] }, "no events");
  const constant = sepRows.map((r, i) => ({ ...r, x: 2, z: i % 3 }));
  both(constant, { time: "t", event: "e", predictors: [{ name: "x", type: "numeric" }, { name: "z", type: "numeric" }] }, "constant predictor");
  for (const maxIter of [0, 1]) both(sepRows.map((r, i) => ({ ...r, z: (i * 7) % 5 })), { time: "t", event: "e", predictors: [{ name: "z", type: "numeric" }], maxIter }, "maxIter " + maxIter);
  // a huge spread of linear predictors takes the per-block path in both
  const wide = []; for (let i = 0; i < 60; i++) wide.push({ t: (i % 17) + 1, e: i % 3 ? 1 : 0, x: (i % 2 ? 1 : -1) * (i * 20) });
  both(wide, { time: "t", event: "e", predictors: [{ name: "x", type: "numeric" }], maxIter: 100 }, "wide predictors");
});

test("switch: engine 'js' and a kernel that is not ready both use the JS loop", () => {
  STATS._useRust({ ready: () => false, coxFit: () => { throw new Error("must not run"); } });
  STATS.cox([{ t: 1, e: 1, x: 1 }, { t: 2, e: 1, x: 0 }, { t: 3, e: 0, x: 1 }], { time: "t", event: "e", predictors: [{ name: "x", type: "numeric" }] });
  assert.equal(STATS._coxEngine(), "js");
  STATS._useRust({ ready: () => true, coxFit: () => { throw new Error("broken"); } });
  const r = STATS.cox([{ t: 1, e: 1, x: 1 }, { t: 2, e: 1, x: 0 }, { t: 3, e: 0, x: 1 }], { time: "t", event: "e", predictors: [{ name: "x", type: "numeric" }] });
  assert.equal(STATS._coxEngine(), "js", "a kernel that throws falls back to JS");
  assert.equal(typeof r.ok, "boolean");
  STATS._useRust(null);
});

test("stats worker: loads the kernel with importScripts and a Cox fit waits for it, then runs through Rust", async () => {
  const vm = await import("node:vm");
  const fs = await import("node:fs");
  const url = await import("node:url");
  const root = url.fileURLToPath(new URL("../", import.meta.url));
  const posted = [];
  const self = { setTimeout, clearTimeout, WebAssembly, atob, Uint8Array, Float64Array, Promise, Math, JSON, Object, Array, String, Number, Error, isFinite, isNaN, console };
  self.self = self;
  self.postMessage = (m) => posted.push(m);
  const loaded = [];
  self.importScripts = (u) => { const f = u.replace(/^\//, "").split("?")[0]; loaded.push(f); vm.runInContext(fs.readFileSync(root + f, "utf8"), ctx, { filename: f }); };
  const ctx = vm.createContext(self);
  vm.runInContext(fs.readFileSync(root + "research-stats-worker.js", "utf8"), ctx);
  assert.deepEqual(loaded, ["research-stats-rust.js", "research-stats.js"]);
  assert.equal(self.SMD_RESEARCH_STATS_RUST.ready(), false, "still compiling right after start");
  const rows = []; for (let i = 0; i < 80; i++) rows.push({ t: (i % 23) + 1, e: i % 4 ? 1 : 0, x: (i * 37) % 11 });
  const spec = { time: "t", event: "e", predictors: [{ name: "x", type: "numeric" }], maxIter: 100 };
  self.onmessage({ data: { id: 9, fn: "cox", args: [rows, spec] } });
  for (let i = 0; i < 100 && !posted.length; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(posted.length, 1);
  assert.equal(posted[0].ok, true);
  assert.equal(self.SMD_RESEARCH_STATS._coxEngine(), "rust");
  close(posted[0].result, STATS.cox(rows, { ...spec, engine: "js" }), "worker");
  self.onmessage({ data: { id: 10, fn: "cox", args: [rows, { ...spec, engine: "js" }] } });
  assert.equal(self.SMD_RESEARCH_STATS._coxEngine(), "js", "engine js (flag 0) from the page keeps the JS loop");
});
