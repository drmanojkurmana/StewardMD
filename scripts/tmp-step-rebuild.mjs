// Temporary (PR 3453): new vectors for the lines of the changed pages; every other line keeps its bytes. Stops unless unchanged lines come out the same.
import { readFileSync, writeFileSync } from "node:fs";
import { docs, hash } from "./build-maik-step-vec.mjs";
const CHANGED = ["bipolar-disorder-and-mania", "schizophrenia-and-first-psychosis"], D = 256, N = 8, J = "kb/ai/maik-step-vec.json", B = "kb/ai/maik-step-vec.i8";
const d = docs(), old = JSON.parse(readFileSync(J, "utf8")), ov = new Int8Array(readFileSync(B)), oat = {}; let n = 0;
for (const [id, k] of old.pages) { oat[id] = [n, k]; n += k; } if (ov.length !== n * D) throw new Error("old file size");
const out = new Int8Array(d.input.length * D), todo = []; let at = 0;
for (const [id, k] of d.pages) {
  if (CHANGED.includes(id)) for (let i = 0; i < k; i++) todo.push([at + i, -1]);
  else { const o = oat[id]; if (!o || o[1] !== k) throw new Error("page changed: " + id); out.set(ov.subarray(o[0] * D, (o[0] + k) * D), at * D); for (let i = 0; i < k; i++) if ((at + i) % 11 === 0) todo.push([at + i, o[0] + i]); }
  at += k;
}
const cos = [];
for (let i = 0; i < todo.length; i += N) {
  const part = todo.slice(i, i + N), r = await fetch("http://localhost:8095/v1/embeddings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: part.map((x) => d.input[x[0]]) }) });
  if (!r.ok) throw new Error(r.status + " " + (await r.text()).slice(0, 300));
  for (const x of (await r.json()).data) {
    const e = x.embedding.slice(0, D), m = Math.max(...e.map(Math.abs)), q = e.map((v) => Math.round((v / m) * 127)), [to, from] = part[x.index];
    if (from < 0) { out.set(q, to * D); continue; }
    let s = 0, a = 0, b = 0; for (let k = 0; k < D; k++) { const w = ov[from * D + k]; s += w * q[k]; a += w * w; b += q[k] * q[k]; } cos.push(s / Math.sqrt(a * b));
  }
}
cos.sort((a, b) => a - b); const mean = cos.reduce((a, b) => a + b, 0) / cos.length;
console.log("RESULT", JSON.stringify({ lines: d.input.length, fresh: todo.length - cos.length, checked: cos.length, mean, min: cos[0], p1: cos[Math.floor(cos.length / 100)] }));
if (!(mean > 0.995 && cos[Math.floor(cos.length / 100)] > 0.98)) throw new Error("the model does not give the same vectors");
writeFileSync(B, out); writeFileSync(J, JSON.stringify({ hash: hash(d), dims: D, pages: d.pages }) + "\n");
