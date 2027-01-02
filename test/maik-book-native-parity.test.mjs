// Native book parity (owner 2026-11-30, native Rust book search): the JS Book and NativeBook + the Rust core must return the
// same passages with the same scores, and cite() the same text, on real questions over the real book.
// Needs the release CLI (cd rust/maik-book && cargo build --release) and a book; skips cleanly otherwise (CI).
//   MAIK_NATIVE_BOOK=<book.jsonl> MAIK_NATIVE_PREFIX=<built prefix> MAIK_NATIVE_QS=<jsonl with "question"> MAIK_NATIVE_N=650
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import readline from "node:readline";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAG = require(path.join(ROOT, "kb/ai/maik-lite-rag.js"));
const NB = require(path.join(ROOT, "kb/ai/maik-book-native.js"));
const CLI = path.join(ROOT, "rust/maik-book/target/release/maik-book-cli");
const HOME = os.homedir();
const BOOK = process.env.MAIK_NATIVE_BOOK || path.join(HOME, "medgemma-train/lookup/guide1_out/maik-kb-guide1.jsonl");
const QS = process.env.MAIK_NATIVE_QS || path.join(HOME, "medgemma-train/ruler/ruler.jsonl");
const N = Number(process.env.MAIK_NATIVE_N || 650);
const have = fs.existsSync(CLI) && fs.existsSync(BOOK) && fs.existsSync(QS);

function cliBackend(prefix, book) {
  const p = spawn(CLI, [prefix + ".mbx", book], { stdio: ["pipe", "pipe", "inherit"] });
  const rl = readline.createInterface({ input: p.stdout });
  const waiting = [];
  rl.on("line", (l) => waiting.shift()(JSON.parse(l)));
  const call = (o) => new Promise((res) => { waiting.push(res); p.stdin.write(JSON.stringify(o) + "\n"); });
  return {
    search: (req) => call({ op: "search", req }).then((r) => r.hits),
    rows: (ids) => call({ op: "rows", ids }).then((r) => r.rows),
    close: () => p.kill(),
  };
}

test("native book ranks and cites exactly like the JS Book on real questions", { skip: !have && "needs rust CLI + book + questions" }, async () => {
  let prefix = process.env.MAIK_NATIVE_PREFIX;
  if (!prefix) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mbx-"));
    prefix = path.join(dir, "book");
    execFileSync(process.execPath, ["--max-old-space-size=12000", path.join(ROOT, "scripts/build-maik-book-native.mjs"), BOOK, prefix]);
  }
  const text = fs.readFileSync(BOOK, "utf8");
  const rows = [];
  for (let a = 0, b; a < text.length; a = b + 1) { b = text.indexOf("\n", a); if (b < 0) b = text.length; if (b > a) rows.push(JSON.parse(text.slice(a, b))); }
  const js = new RAG.Book(rows, RAG.buildIndex(rows));
  const be = cliBackend(prefix, BOOK);
  const nb = new NB.NativeBook(NB.parseDict(new Uint8Array(fs.readFileSync(prefix + ".mbd")).buffer), be, RAG);
  const qs = fs.readFileSync(QS, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).question).filter(Boolean).slice(0, N);
  let n = 0, cited = 0;
  try {
    for (const q of qs) {
      const want = js.search(q, 20);
      const got = await nb.searchP(q, 20);
      assert.deepEqual(got, want, "ranking differs for: " + q);
      await nb.loadRows(got.map((h) => h[1]));
      for (const h of got.slice(0, 5)) { assert.deepEqual(nb.cite(h[1]), js.cite(h[1]), "cite differs for row " + h[1]); cited++; }
      for (const w of ["hypertension", "hypertensiom", "anaemia", "tuberculosis"]) assert.equal(nb.us(w), js.us(w));
      n++;
    }
  } finally { be.close(); }
  assert.ok(n >= Math.min(N, 50), "too few questions checked: " + n);
  console.log(`parity: ${n} questions, ${cited} citations identical`);
});

const VEC = process.env.MAIK_NATIVE_VEC || path.join(HOME, "medgemma-train/lookup/guide1_out/maik-kb-guide1.vec-q8");
test("native meaning search returns the same top rows and scores as maik-book-vec.js topRowsFor", { skip: !(fs.existsSync(CLI) && fs.existsSync(BOOK) && fs.existsSync(VEC + ".i8")) && "needs rust CLI + book + vectors" }, async () => {
  const BV = require(path.join(ROOT, "kb/ai/maik-book-vec.js"));
  let prefix = process.env.MAIK_NATIVE_PREFIX;
  if (!prefix) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mbx-"));
    prefix = path.join(dir, "book");
    execFileSync(process.execPath, ["--max-old-space-size=12000", path.join(ROOT, "scripts/build-maik-book-native.mjs"), BOOK, prefix]);
  }
  const meta = JSON.parse(fs.readFileSync(VEC + ".json", "utf8"));
  const buf = fs.readFileSync(VEC + ".i8"), vec = new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const dict = NB.parseDict(new Uint8Array(fs.readFileSync(prefix + ".mbd")).buffer);
  const rowOk = (i) => dict.textLen[i] >= RAG.MIN_CHUNK;
  const p = spawn(CLI, [prefix + ".mbx", BOOK, VEC + ".i8", String(meta.dims)], { stdio: ["pipe", "pipe", "inherit"] });
  const rl = readline.createInterface({ input: p.stdout }), waiting = [];
  rl.on("line", (l) => waiting.shift()(JSON.parse(l)));
  const call = (o) => new Promise((res) => { waiting.push(res); p.stdin.write(JSON.stringify(o) + "\n"); });
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) - 0.5;
  try {
    for (let t = 0; t < 60; t++) {
      // a real row's vector plus noise, unit length, rounded to float32 like the native embedder's output
      const r = Math.floor((t * 1993) % meta.rows), q = new Array(meta.dims);
      let nrm = 0;
      for (let d = 0; d < meta.dims; d++) { q[d] = vec[r * meta.dims + d] / meta.scale + rnd() * 0.05; nrm += q[d] * q[d]; }
      for (let d = 0; d < meta.dims; d++) q[d] = Math.fround(q[d] / Math.sqrt(nrm));
      const want = BV.topRowsFor(q, vec, meta, 40, rowOk);
      const got = await call({ op: "vec", req: { q, k: 40, scale: meta.scale } });
      assert.deepEqual(got.hits, want, "vector ranking differs on query " + t);
    }
  } finally { p.kill(); }
});
