/* Parity tests for Rust/WebAssembly study-core vs pure JS study-ink.js (R8).
   Run: node --test test/study-core.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const require = createRequire(import.meta.url);

// Pure JS reference loaded BEFORE STUDY_CORE exists on globalThis
delete globalThis.STUDY_CORE;
const JS_INK = require("../study-ink.js");
const WASM_BYTES = readFileSync(join(ROOT, "assets/study-core.wasm"));
const CORE = require("../study-core.js");

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function closeRel(a, b, tol = 1e-9) {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  const diff = Math.abs(a - b);
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return diff <= tol * scale;
}

function assertArrClose(actual, expected, msg, tol = 1e-9) {
  assert.equal(actual.length, expected.length, msg + " (length)");
  for (let i = 0; i < expected.length; i++) {
    assert.ok(closeRel(actual[i], expected[i], tol), `${msg} [${i}]: ${actual[i]} vs ${expected[i]}`);
  }
}

function assertPtsClose(actual, expected, msg, tol = 1e-9) {
  assert.equal(actual.length, expected.length, msg + " (pts length)");
  for (let i = 0; i < expected.length; i++) {
    assert.equal(actual[i].length, expected[i].length, `${msg} [${i}] tuple len`);
    for (let k = 0; k < expected[i].length; k++) {
      assert.ok(closeRel(actual[i][k], expected[i][k], tol), `${msg} [${i}][${k}]: ${actual[i][k]} vs ${expected[i][k]}`);
    }
  }
}

function buildGeneratedCases() {
  const rand = mulberry32(20261204);
  const styles = ["fountain", "ball", "brush", undefined];
  const pressures = [null, 0, 0.5, 1];
  const widths = [0.0016, 0.0032, 0.0064];
  const sizes = [[390, 550], [800, 1100], [1200, 1600]];
  const cases = [];

  // 1. Fixed edge cases: empty, single point, 2 points, each fixed pressure
  for (const style of styles) {
    for (const p of pressures) {
      cases.push({
        label: `single-${style}-${p}`,
        pts: [[0.5, 0.5, p]],
        opts: { style, sens: 0.5, tip: 0.7, w: 0.0032 },
        W: 800,
        H: 1100,
        kind: "dot"
      });
      cases.push({
        label: `two-${style}-${p}`,
        pts: [[0.2, 0.3, p], [0.7, 0.6, p]],
        opts: { style, sens: 0.8, tip: 0.4, w: 0.0064 },
        W: 800,
        H: 1100,
        kind: "two"
      });
    }
  }

  // 2. 2-element points without pressure field
  cases.push({
    label: "no-pressure-tuple",
    pts: [[0.1, 0.1], [0.4, 0.2], [0.8, 0.5]],
    opts: { style: "fountain", sens: 0.5, tip: 0.7, w: 0.0032 },
    W: 800,
    H: 1100,
    kind: "no-p"
  });

  // 3. Very long strokes (1,200 and 2,500 points, exceeding densify 4000-step threshold)
  for (let li = 0; li < 4; li++) {
    const n = li % 2 === 0 ? 1200 : 2500;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      pts.push([0.05 + 0.9 * t, 0.5 + Math.sin(t * 25 + li) * 0.25, 0.2 + 0.7 * rand()]);
    }
    cases.push({
      label: `long-${n}-${li}`,
      pts,
      opts: { style: styles[li % styles.length], sens: 0.5 + 0.5 * (li % 2), tip: 0.7, w: widths[li % widths.length] },
      W: 1000,
      H: 1400,
      kind: "long"
    });
  }

  // 4. Shape cases: lines, rectangles, ellipses, tiny marks, scribbles (40 total)
  for (let i = 0; i < 10; i++) {
    const pts = [];
    const len = 15 + Math.floor(rand() * 25);
    const x0 = 0.1 + rand() * 0.2, y0 = 0.1 + rand() * 0.6;
    const dx = 0.2 + rand() * 0.4, dy = (rand() - 0.5) * 0.3;
    for (let k = 0; k < len; k++) {
      const t = k / (len - 1);
      pts.push([x0 + dx * t, y0 + dy * t + Math.sin(k) * 0.004, pressures[i % pressures.length]]);
    }
    cases.push({ label: `shape-line-${i}`, pts, opts: { style: "fountain", sens: 0.5, tip: 0.7, w: 0.0032 }, W: 800, H: 1100, kind: "line" });
  }
  for (let i = 0; i < 10; i++) {
    const box = [];
    const x = 0.15 + rand() * 0.2, y = 0.15 + rand() * 0.2, bw = 0.25 + rand() * 0.2, bh = 0.2 + rand() * 0.2;
    for (let k = 0; k <= 12; k++) box.push([x + bw * k / 12, y + (rand() - 0.5) * 0.002, 0.5]);
    for (let k = 0; k <= 10; k++) box.push([x + bw + (rand() - 0.5) * 0.002, y + bh * k / 10, 0.5]);
    for (let k = 0; k <= 12; k++) box.push([x + bw - bw * k / 12, y + bh + (rand() - 0.5) * 0.002, 0.5]);
    for (let k = 0; k <= 10; k++) box.push([x + (rand() - 0.5) * 0.002, y + bh - bh * k / 10, 0.5]);
    cases.push({ label: `shape-rect-${i}`, pts: box, opts: { style: "ball", sens: 0.5, tip: 0.5, w: 0.0032 }, W: 800, H: 1100, kind: "rect" });
  }
  for (let i = 0; i < 10; i++) {
    const ell = [];
    const cx = 0.5, cy = 0.5, rx = 0.12 + rand() * 0.15, ry = 0.1 + rand() * 0.15;
    for (let k = 0; k < 55; k++) {
      const a = (k / 52) * Math.PI * 2;
      ell.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 0.4 + rand() * 0.4]);
    }
    cases.push({ label: `shape-ellipse-${i}`, pts: ell, opts: { style: "brush", sens: 0.7, tip: 0.8, w: 0.004 }, W: 800, H: 1100, kind: "ellipse" });
  }
  for (let i = 0; i < 10; i++) {
    const scr = [];
    for (let k = 0; k < 70; k++) {
      scr.push([0.3 + Math.cos(k * 2.5) * (0.05 + ((k * 37) % 60) / 800), 0.3 + Math.sin(k * 1.4) * (0.04 + ((k * 53) % 70) / 1100), 0.5]);
    }
    scr.push(scr[0]);
    cases.push({ label: `shape-scribble-${i}`, pts: scr, opts: { style: "fountain", sens: 0.5, tip: 0.7, w: 0.0032 }, W: 800, H: 1100, kind: "scribble" });
  }

  // 5. Fill up to 240+ randomized multi-point strokes across all styles/pressures/sizes
  let idx = 0;
  while (cases.length < 240) {
    const n = 3 + Math.floor(rand() * 80);
    const [W, H] = sizes[idx % sizes.length];
    const style = styles[idx % styles.length];
    const sens = Math.round(rand() * 100) / 100;
    const tip = Math.round(rand() * 100) / 100;
    const w = widths[idx % widths.length];
    const pMode = idx % 5;
    const pts = [];
    let x = 0.1 + rand() * 0.6, y = 0.1 + rand() * 0.6;
    for (let k = 0; k < n; k++) {
      x = Math.max(0.01, Math.min(0.99, x + (rand() - 0.48) * 0.06));
      y = Math.max(0.01, Math.min(0.99, y + (rand() - 0.48) * 0.06));
      const p = pMode < 4 ? pressures[pMode] : rand();
      pts.push([x, y, p]);
    }
    cases.push({ label: `rand-${idx}`, pts, opts: { style, sens, tip, w }, W, H, kind: "rand" });
    idx++;
  }
  return cases;
}

test("study-core wasm loads cleanly and handles invalid bytes gracefully", async () => {
  const badOk = await CORE.initFromBytes(new Uint8Array([0, 1, 2, 3]));
  assert.equal(badOk, false);
  assert.equal(CORE.ok, false);

  const ok = await CORE.initFromBytes(WASM_BYTES);
  assert.equal(ok, true);
  assert.equal(CORE.ok, true);
  assert.equal(await CORE.ready, true);
});

test("parity: 240+ generated strokes match JS within 1e-9 across all geometry functions", async () => {
  await CORE.initFromBytes(WASM_BYTES);
  assert.equal(CORE.ok, true);

  const cases = buildGeneratedCases();
  assert.ok(cases.length >= 240, "at least 200 strokes generated");

  // Scalar pressure / pointScale checks
  for (const p of [null, undefined, 0, 0.2, 0.5, 0.8, 1, -0.5, 1.5, NaN]) {
    for (const s of [null, undefined, 0, 0.5, 1]) {
      assert.ok(closeRel(CORE.widthFactor(p, s), JS_INK.widthFactor(p, s)), `widthFactor(${p}, ${s})`);
      assert.ok(closeRel(CORE.effPressure(p, s), JS_INK.effPressure(p, s)), `effPressure(${p}, ${s})`);
    }
  }
  for (const st of ["fountain", "ball", "brush", null]) {
    for (const t of [0, 0.1, 0.5, 0.9, 1]) {
      for (const tip of [0, 0.5, 0.7, 1, null]) {
        assert.ok(closeRel(CORE.pointScale(st, 0.65, t, tip), JS_INK.pointScale(st, 0.65, t, tip)), `pointScale(${st},${t},${tip})`);
      }
    }
  }

  // Empty stroke edge case
  assert.deepEqual(CORE.outline([], { style: "fountain", w: 0.0032 }, 800, 1100), JS_INK.outline([], { style: "fountain", w: 0.0032 }, 800, 1100));
  assert.deepEqual(CORE.densify([], 800, 1100, 2), JS_INK.densify([], 800, 1100, 2));
  assert.equal(CORE.recognizeShape([], 800, 1100), null);

  for (const c of cases) {
    assertArrClose(CORE.strokeWidths(c.pts, c.opts, c.W), JS_INK.strokeWidths(c.pts, c.opts, c.W), `strokeWidths:${c.label}`);
    assertPtsClose(CORE.densify(c.pts, c.W, c.H, 2), JS_INK.densify(c.pts, c.W, c.H, 2), `densify:${c.label}`);
    assertPtsClose(CORE.outline(c.pts, c.opts, c.W, c.H), JS_INK.outline(c.pts, c.opts, c.W, c.H), `outline:${c.label}`);

    const jsShape = JS_INK.recognizeShape(c.pts, c.W, c.H);
    const waShape = CORE.recognizeShape(c.pts, c.W, c.H);
    if (jsShape === null) {
      assert.equal(waShape, null, `recognizeShape null:${c.label}`);
    } else {
      assert.ok(waShape !== null, `recognizeShape non-null:${c.label}`);
      assert.equal(waShape.kind, jsShape.kind, `recognizeShape kind:${c.label}`);
      assertPtsClose(waShape.pts, jsShape.pts, `recognizeShape pts:${c.label}`);
    }
  }

  // Batch outlineMany parity
  const batch = cases.slice(0, 40).map((c) => ({ pts: c.pts, opts: c.opts, W: c.W, H: c.H }));
  const many = CORE.outlineMany(batch);
  assert.equal(many.length, batch.length);
  for (let i = 0; i < batch.length; i++) {
    assertPtsClose(many[i], JS_INK.outline(batch[i].pts, batch[i].opts, batch[i].W, batch[i].H), `outlineMany[${i}]`);
  }
});

test("parity: eraseHits matches JS for circle, segment, gone strokes, and unknown fields", async () => {
  await CORE.initFromBytes(WASM_BYTES);
  const rand = mulberry32(9911);
  const strokes = [];
  for (let i = 0; i < 60; i++) {
    const x0 = 0.05 + rand() * 0.7, y0 = 0.05 + rand() * 0.8;
    const pts = i % 10 === 0
      ? [[x0, y0, 0.5]]
      : Array.from({ length: 8 }, (_, k) => [x0 + k * 0.02, y0 + Math.sin(k) * 0.015, 0.5]);
    strokes.push({
      id: "st_" + i,
      doc: "d1",
      page: "p1",
      tool: i % 4 === 0 ? "hl" : "pen",
      color: "#42cdb5",
      w: i % 3 === 0 ? 0.0064 : 0.0032,
      pts,
      gone: i % 9 === 0,
      t: 1733000000 + i,
      style: "fountain",
      sens: 0.5,
      tip: 0.7,
      extraMeta: { tag: "keep-me", n: i }
    });
  }

  const W = 800, H = 1100;
  for (let i = 0; i < 20; i++) {
    const cx = 0.1 + rand() * 0.8, cy = 0.1 + rand() * 0.8, rad = 6 + (i % 4) * 6;
    assert.deepEqual(CORE.eraseHits(strokes, [cx, cy], rad, W, H), JS_INK.eraseHits(strokes, [cx, cy], rad, W, H), `circle erase ${i}`);
    assert.deepEqual(CORE.eraseHits(strokes, cx, cy, rad, W, H), JS_INK.eraseHits(strokes, cx, cy, rad, W, H), `circle 5-arg erase ${i}`);

    const x2 = 0.1 + rand() * 0.8, y2 = 0.1 + rand() * 0.8;
    assert.deepEqual(CORE.eraseHits(strokes, [[cx, cy], [x2, y2]], rad, W, H), JS_INK.eraseHits(strokes, [[cx, cy], [x2, y2]], rad, W, H), `segment erase ${i}`);
  }
});

test("study-ink.js delegates to STUDY_CORE when ok and falls back with ?studycore=0", async () => {
  await CORE.initFromBytes(WASM_BYTES);
  const prevCore = globalThis.STUDY_CORE;
  const prevLoc = globalThis.location;
  try {
    globalThis.STUDY_CORE = CORE;
    const origOutline = CORE.outline;
    let coreCalls = 0;
    CORE.outline = function () { coreCalls++; return origOutline.apply(this, arguments); };

    const pts = [[0.1, 0.2, 0.5], [0.5, 0.4, 0.7], [0.8, 0.3, 0.4]];
    const p1 = JS_INK.outline(pts, { style: "fountain", sens: 0.5, tip: 0.7, w: 0.0032 }, 800, 1100);
    assert.equal(coreCalls, 1, "delegated to STUDY_CORE when ok=true");

    globalThis.location = { search: "?prep=1&study=1&studycore=0" };
    const p2 = JS_INK.outline(pts, { style: "fountain", sens: 0.5, tip: 0.7, w: 0.0032 }, 800, 1100);
    assert.equal(coreCalls, 1, "?studycore=0 forces JS fallback");
    assertPtsClose(p1, p2, "wasm vs ?studycore=0 fallback");

    CORE.outline = origOutline;
  } finally {
    globalThis.STUDY_CORE = prevCore;
    if (prevLoc === undefined) delete globalThis.location;
    else globalThis.location = prevLoc;
  }
});

test("R3/R4 ABI: sc_stroke_roundtrip preserves all standard and unknown fields over raw wasm ABI", async () => {
  const { instance } = await WebAssembly.instantiate(WASM_BYTES, {});
  const x = instance.exports;
  const stroke = {
    id: "rt_1",
    doc: "doc_2",
    page: "p3",
    tool: "pen",
    color: "#42cdb5",
    w: 0.0032,
    pts: [[0.1, 0.2, 0.5], [0.3, 0.4, null], [0.5, 0.6]],
    gone: false,
    t: 1733000001234,
    style: "fountain",
    sens: 0.5,
    tip: 0.7,
    snap: "rect",
    a: 4.5,
    fill: "25",
    unknownObj: { nested: [1, 2, true] }
  };
  const bytes = new TextEncoder().encode(JSON.stringify(stroke));
  const inPtr = x.sc_alloc(bytes.length);
  new Uint8Array(x.memory.buffer, inPtr, bytes.length).set(bytes);
  const packed = x.sc_stroke_roundtrip(inPtr, bytes.length);
  const outPtr = Number(BigInt.asUintN(32, packed >> BigInt(32)));
  const outLen = Number(BigInt.asUintN(32, packed));
  const outText = new TextDecoder("utf-8").decode(new Uint8Array(x.memory.buffer, outPtr, outLen).slice());
  x.sc_free(inPtr, bytes.length);
  x.sc_free(outPtr, outLen);
  assert.deepEqual(JSON.parse(outText), stroke);
});
