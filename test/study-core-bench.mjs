/* Benchmark: JS vs WebAssembly outline on 1,000 strokes of 300 points (R9).
   Run: node test/study-core-bench.mjs */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const require = createRequire(import.meta.url);

delete globalThis.STUDY_CORE;
const JS_INK = require("../study-ink.js");
const CORE = require("../study-core.js");
await CORE.initFromBytes(readFileSync(join(ROOT, "assets/study-core.wasm")));

const N_STROKES = 1000;
const N_PTS = 300;
const W = 800, H = 1100;
const opts = { style: "fountain", sens: 0.5, tip: 0.7, w: 0.0032 };

const strokes = [];
for (let s = 0; s < N_STROKES; s++) {
  const pts = [];
  for (let i = 0; i < N_PTS; i++) {
    const t = i / (N_PTS - 1);
    pts.push([
      0.05 + 0.9 * t,
      0.2 + 0.6 * ((s % 10) / 10) + Math.sin(t * 12 + s) * 0.03,
      0.2 + 0.6 * Math.abs(Math.sin(t * Math.PI))
    ]);
  }
  strokes.push(pts);
}

// Warmup JIT & wasm
for (let i = 0; i < 20; i++) {
  JS_INK.outline(strokes[i], opts, W, H);
  CORE.outline(strokes[i], opts, W, H);
}
CORE.outlineMany(strokes.slice(0, 20).map((pts) => ({ pts, opts })), W, H);

const t0 = performance.now();
let jsLen = 0;
for (let i = 0; i < N_STROKES; i++) {
  jsLen += JS_INK.outline(strokes[i], opts, W, H).length;
}
const jsMs = performance.now() - t0;

const t1 = performance.now();
let waLen = 0;
for (let i = 0; i < N_STROKES; i++) {
  waLen += CORE.outline(strokes[i], opts, W, H).length;
}
const waMs = performance.now() - t1;

const batchItems = strokes.map((pts) => ({ pts, opts }));
const t2 = performance.now();
const many = CORE.outlineMany(batchItems, W, H);
let batchLen = 0;
for (let i = 0; i < many.length; i++) batchLen += many[i].length;
const batchMs = performance.now() - t2;

console.log(`study-core bench (${N_STROKES} strokes x ${N_PTS} points):`);
console.log(`  JS outline:            ${jsMs.toFixed(2)} ms (${jsLen} vertices)`);
console.log(`  WASM outline (1-by-1): ${waMs.toFixed(2)} ms (${waLen} vertices)`);
console.log(`  WASM outlineMany:      ${batchMs.toFixed(2)} ms (${batchLen} vertices)`);
