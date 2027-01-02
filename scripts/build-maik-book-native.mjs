#!/usr/bin/env node
// Build the native MaiK book files from a book .jsonl (owner 2026-11-30, native Rust book search).
//   node --max-old-space-size=8000 scripts/build-maik-book-native.mjs <book.jsonl> <out-prefix>
//   -> <out-prefix>.mbx  (Rust, memory-mapped on the phone: postings + per-row arrays + line offsets)
//      <out-prefix>.mbd  (JS: term dictionary, idf, topics, text lengths; parsed by kb/ai/maik-book-native.js)
// The index comes from the app's own RAG.buildIndex and the per-row topic/head/noise from RAG.Book, so the phone ranks
// exactly as the JS Book does. All integers little-endian.
//
// .mbx: "MBX1", u32 n, u32 T, u32 P, u32 0, f64 avg, then u32 off[T+1], u32 pd[P], u16 pf[P] (+pad to 4),
//       u32 len[n], u32 topic[n], u32 intent[n], i32 pg[n], u32 flags[n] (1 noise, 2 short), (pad to 8) u64 line[n+1]
//       f64 idf[T], u32 tbyte[T+1] (byte starts of each term in the blob; tbyte[T] = blob length), utf8 terms blob (sorted)
// .mbd: "MBD1", u32 header length, header JSON {n,T:U,avg,topics,termsBytes}, pad to 8, f64 idf[U], i32 starts[U+1],
//       u32 topicIds[n], u32 textLen[n], "\n"-joined single-word terms (U of them; word pairs live only in the .mbx)
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const RAG = require("../kb/ai/maik-lite-rag.js");

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error("usage: build-maik-book-native.mjs <book.jsonl> <out-prefix>"); process.exit(2); }

const buf = fs.readFileSync(src);
const rows = [], line = [];
for (let a = 0; a < buf.length;) {
  let b = buf.indexOf(10, a); if (b < 0) b = buf.length;
  if (b > a) { rows.push(JSON.parse(buf.toString("utf8", a, b))); line.push(a); }
  a = b + 1;
}
const n = rows.length;
line.push(buf.length);   // line[i+1] may include the "\n" of row i: the reader trims it
const idx = RAG.buildIndex(rows);
const book = new RAG.Book(rows, idx);
const T = idx.idf.length, P = idx.pd.length;
if (P >= 2 ** 32) throw new Error("postings exceed u32");

// topics: distinct strings, by first appearance
const topicId = new Map(), topics = [], topicOf = new Uint32Array(n);
for (let i = 0; i < n; i++) {
  const t = book.topic[i] || "";
  if (!topicId.has(t)) { topicId.set(t, topics.length); topics.push(t); }
  topicOf[i] = topicId.get(t);
}
const intent = new Uint32Array(n), pg = new Int32Array(n), flags = new Uint32Array(n), len = new Uint32Array(n), textLen = new Uint32Array(n);
for (let i = 0; i < n; i++) {
  for (let j = 0; j < RAG.INTENT.length; j++) if (RAG.INTENT[j][1].test(book.head[i])) intent[i] |= 1 << j;
  const pages = rows[i].pages;
  pg[i] = (pages && pages.length) ? Math.min(...pages) : (-1 - i);
  textLen[i] = rows[i].text.length;
  flags[i] = (book.noise[i] ? 1 : 0) | (textLen[i] < RAG.MIN_CHUNK ? 2 : 0);
  if (idx.len[i] !== Math.floor(idx.len[i]) || idx.len[i] >= 2 ** 32) throw new Error("len not u32");
  len[i] = idx.len[i];
}

function pad(parts, to) { const sz = parts.reduce((s, p) => s + p.length, 0); if (sz % to) parts.push(Buffer.alloc(to - (sz % to))); }
const B = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength);

// .mbx
{
  const h = Buffer.alloc(24); h.write("MBX1", 0, "latin1"); h.writeUInt32LE(n, 4); h.writeUInt32LE(T, 8); h.writeUInt32LE(P, 12); h.writeDoubleLE(idx.avg, 16);
  const parts = [h, B(Uint32Array.from(idx.off)), B(Uint32Array.from(idx.pd)), B(Uint16Array.from(idx.pf))];
  pad(parts, 4);
  parts.push(B(len), B(topicOf), B(intent), B(pg), B(flags));
  pad(parts, 8);
  parts.push(B(BigUint64Array.from(line.map(BigInt))));
  parts.push(B(Float64Array.from(idx.idf)));
  const all = idx.terms.split("\n"), tbyte = new Uint32Array(T + 1);
  if (all.length !== T) throw new Error("term count");
  let pos = 0;
  for (let t = 0; t < T; t++) { if (!/^[a-z0-9_]+$/.test(all[t])) throw new Error("non [a-z0-9_] term: byte order would differ from JS order"); tbyte[t] = pos; pos += all[t].length; }
  tbyte[T] = pos;
  parts.push(B(tbyte), Buffer.from(all.join(""), "latin1"));
  fs.writeFileSync(out + ".mbx", Buffer.concat(parts));
}
// .mbd
{
  // Single words only: the synchronous idfOf()/us() lookups in JS need them; the 5 M word pairs stay native.
  const all = idx.terms.split("\n"), uni = [], uidf = [];
  for (let t = 0; t < all.length; t++) if (all[t].indexOf("_") < 0) { uni.push(all[t]); uidf.push(idx.idf[t]); }
  const U = uni.length, ustarts = new Int32Array(U + 1);
  let p2 = 0; for (let t = 0; t < U; t++) { ustarts[t] = p2; p2 += uni[t].length + (t < U - 1 ? 1 : 0); } ustarts[U] = p2;
  const terms = Buffer.from(uni.join("\n"), "utf8");
  const hj = Buffer.from(JSON.stringify({ n, T: U, avg: idx.avg, topics, termsBytes: terms.length }), "utf8");
  const h = Buffer.alloc(8); h.write("MBD1", 0, "latin1"); h.writeUInt32LE(hj.length, 4);
  const parts = [h, hj]; pad(parts, 8);
  parts.push(B(Float64Array.from(uidf)), B(ustarts), B(topicOf), B(textLen), terms);
  fs.writeFileSync(out + ".mbd", Buffer.concat(parts));
}
const mb = (f) => (fs.statSync(f).size / 1e6).toFixed(1) + " MB";
console.log(JSON.stringify({ rows: n, terms: T, postings: P, topics: topics.length, mbx: mb(out + ".mbx"), mbd: mb(out + ".mbd") }));
