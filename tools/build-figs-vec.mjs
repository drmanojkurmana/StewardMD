#!/usr/bin/env node
/**
 * tools/build-figs-vec.mjs — Build bundled figure corpus + int8 EmbeddingGemma 2 vectors for MaiK.
 *
 * Reads kb/imglib/redraw-figures.json (stripping internal provenance) and writes:
 *   kb/ai/maik-figs-data.json   — compact metadata for BM25 + display (id, s, t, c, a, tg, sys, k, ar)
 *   kb/ai/maik-figs-vec.json    — vector metadata (ids, dims, scale, model, prefixes, sha256)
 *   kb/ai/maik-figs-vec.i8      — row-major Int8Array (N x 768)
 *
 * Uses the same model and int8 quantisation as kb/ai/maik-book-vec.js and kb/ai/embed-local.js:
 *   docPrefix   = "title: none | text: "
 *   queryPrefix = "task: search result | query: "
 *
 * Usage:
 *   node tools/build-figs-vec.mjs [--data-only] [--url http://127.0.0.1:8096/v1/embeddings]
 *                                 [--model /Users/mkk/emb-bench/embeddinggemma-2-UD-Q5_K_XL.gguf]
 *                                 [--server /Users/mkk/emb-bench/llama.cpp/build/bin/llama-server]
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DOC_PREFIX = "title: none | text: ";
export const QUERY_PREFIX = "task: search result | query: ";
export const DIMS = 768;
export const DEFAULT_MODEL = "/Users/mkk/emb-bench/embeddinggemma-2-UD-Q5_K_XL.gguf";
export const DEFAULT_SERVER = "/Users/mkk/emb-bench/llama.cpp/build/bin/llama-server";

export function compactFigure(it) {
  return {
    id: String(it.id || ""),
    s: String(it.src || ""),
    t: String(it.title || ""),
    c: String(it.caption || ""),
    a: String(it.alt || ""),
    tg: Array.isArray(it.tags) ? it.tags.map(String) : [],
    sys: String(it.system || ""),
    k: String(it.kind || ""),
    ar: typeof it.ar === "number" ? it.ar : (it.w && it.h ? +(it.w / it.h).toFixed(4) : 1)
  };
}

export function figureDocText(it) {
  const t = it.t != null ? it.t : it.title;
  const c = it.c != null ? it.c : it.caption;
  const tg = it.tg != null ? it.tg : it.tags;
  return [String(t || "").trim(), String(c || "").trim(), Array.isArray(tg) ? tg.join(", ") : ""]
    .filter(Boolean)
    .join(". ");
}

export function quantiseRows(matrix, dims = DIMS) {
  const n = matrix.length;
  if (!n) throw new Error("empty matrix");
  const norm = new Float32Array(n * dims);
  let maxAbs = 0;
  for (let i = 0; i < n; i++) {
    const row = matrix[i];
    if (!row || row.length !== dims) throw new Error(`row ${i} dims ${row && row.length} != ${dims}`);
    let ss = 0;
    for (let d = 0; d < dims; d++) {
      const v = Number(row[d]);
      if (!Number.isFinite(v)) throw new Error(`non-finite value at row ${i} dim ${d}`);
      ss += v * v;
    }
    const inv = 1 / (Math.sqrt(ss) + 1e-9);
    const off = i * dims;
    for (let d = 0; d < dims; d++) {
      const u = row[d] * inv;
      norm[off + d] = u;
      const av = Math.abs(u);
      if (av > maxAbs) maxAbs = av;
    }
  }
  const scale = maxAbs > 0 ? 127.0 / maxAbs : 1.0;
  const q = new Int8Array(n * dims);
  for (let i = 0; i < n * dims; i++) {
    const r = Math.round(norm[i] * scale);
    q[i] = r > 127 ? 127 : (r < -127 ? -127 : r);
  }
  return { scale, q, norm };
}

function topKOverlap(norm, q, n, dims, sampleCount = 100, k = 5) {
  const step = Math.max(1, Math.floor(n / Math.min(n, sampleCount)));
  let total = 0, count = 0;
  for (let i = 0; i < n && count < sampleCount; i += step) {
    const s32 = new Float32Array(n);
    const s8 = new Float32Array(n);
    const qi = i * dims;
    for (let j = 0; j < n; j++) {
      const jo = j * dims;
      let a = 0, b = 0;
      for (let d = 0; d < dims; d++) {
        a += norm[qi + d] * norm[jo + d];
        b += q[qi + d] * q[jo + d];
      }
      s32[j] = a;
      s8[j] = b;
    }
    const idx32 = Array.from({ length: n }, (_, x) => x).sort((a, b) => s32[b] - s32[a]).slice(0, k);
    const idx8 = new Set(Array.from({ length: n }, (_, x) => x).sort((a, b) => s8[b] - s8[a]).slice(0, k));
    let hit = 0;
    for (const x of idx32) if (idx8.has(x)) hit++;
    total += hit / k;
    count++;
  }
  return count ? total / count : 1;
}

async function healthOk(baseUrl) {
  try {
    const r = await fetch(baseUrl.replace(/\/v1\/embeddings$/, "") + "/health");
    return r.ok;
  } catch {
    return false;
  }
}

async function embedBatch(url, inputs) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: inputs })
  });
  if (!r.ok) throw new Error(`embeddings HTTP ${r.status}: ${await r.text()}`);
  const j = await r.json();
  if (!j || !Array.isArray(j.data) || j.data.length !== inputs.length) {
    throw new Error("unexpected embeddings response shape");
  }
  return j.data.sort((a, b) => (a.index || 0) - (b.index || 0)).map((d) => d.embedding);
}

async function ensureServer(url, serverBin, modelPath) {
  if (await healthOk(url)) return null;
  if (!existsSync(serverBin)) throw new Error(`llama-server not found at ${serverBin}`);
  if (!existsSync(modelPath)) throw new Error(`EmbeddingGemma model not found at ${modelPath}`);
  const u = new URL(url);
  const port = u.port || "8096";
  const proc = spawn(serverBin, [
    "-m", modelPath,
    "--embeddings",
    "--host", u.hostname || "127.0.0.1",
    "--port", String(port),
    "-c", "8192",
    "-b", "2048",
    "-ub", "2048"
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", (d) => { stderr = (stderr + d.toString()).slice(-4000); });
  for (let i = 0; i < 120; i++) {
    if (proc.exitCode !== null) throw new Error(`llama-server exited (${proc.exitCode}): ${stderr}`);
    if (await healthOk(url)) return proc;
    await sleep(250);
  }
  proc.kill("SIGTERM");
  throw new Error(`llama-server failed to become healthy within 30s: ${stderr}`);
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : d; };
  const has = (k) => args.includes(k);

  const srcPath = opt("--src", join(ROOT, "kb/imglib/redraw-figures.json"));
  const dataOut = opt("--data-out", join(ROOT, "kb/ai/maik-figs-data.json"));
  const vecMetaOut = opt("--meta-out", join(ROOT, "kb/ai/maik-figs-vec.json"));
  const vecBinOut = opt("--vec-out", join(ROOT, "kb/ai/maik-figs-vec.i8"));
  const url = opt("--url", "http://127.0.0.1:8096/v1/embeddings");
  const modelPath = opt("--model", DEFAULT_MODEL);
  const serverBin = opt("--server", DEFAULT_SERVER);
  const dataOnly = has("--data-only");

  const src = JSON.parse(readFileSync(srcPath, "utf8"));
  const rawItems = (Array.isArray(src.items) ? src.items : []).filter((it) => !it.libraryOnly);
  if (!rawItems.length) throw new Error(`no items in ${srcPath}`);

  const items = rawItems.map(compactFigure);
  writeFileSync(dataOut, JSON.stringify({ v: 1, total: items.length, items }));
  console.log(`wrote ${dataOut} (${items.length} items)`);
  if (dataOnly) return;

  let proc = null;
  try {
    proc = await ensureServer(url, serverBin, modelPath);
    const t0 = Date.now();
    const docs = items.map((it) => DOC_PREFIX + figureDocText(it));
    const rows = [];
    for (let i = 0; i < docs.length; i += 16) {
      const batch = await embedBatch(url, docs.slice(i, i + 16));
      for (const v of batch) rows.push(v);
      if ((i / 16) % 20 === 0 || i + 16 >= docs.length) {
        console.log(`embedded ${Math.min(i + 16, docs.length)}/${docs.length} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      }
    }
    const { scale, q, norm } = quantiseRows(rows, DIMS);
    const overlap = topKOverlap(norm, q, items.length, DIMS);
    console.log(`quantised ${items.length}x${DIMS} int8, scale=${scale.toFixed(6)}, fp32-vs-int8 top5 overlap=${overlap.toFixed(4)}`);

    const buf = Buffer.from(q.buffer, q.byteOffset, q.byteLength);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    writeFileSync(vecBinOut, buf);
    writeFileSync(vecMetaOut, JSON.stringify({
      v: 1,
      ids: items.map((it) => it.id),
      rows: items.length,
      dims: DIMS,
      scale,
      model: "embeddinggemma-2-UD-Q5_K_XL",
      docPrefix: DOC_PREFIX,
      queryPrefix: QUERY_PREFIX,
      sha256
    }));
    console.log(`wrote ${vecBinOut} (${buf.length} bytes) + ${vecMetaOut} (sha256=${sha256.slice(0, 16)})`);
  } finally {
    if (proc && proc.exitCode === null) proc.kill("SIGTERM");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
}
