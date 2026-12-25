// One meaning vector for every line of every protocol, so "I'll give X, ok?" can be answered from the lines about X (kb/ai/maik-step.js).
// Needs the search model behind an OpenAI-style /v1/embeddings, as scripts/build-maik-proto-vec.mjs does. Re-run after editing a protocol:
//   EMBED_URL=http://localhost:8095/v1/embeddings node scripts/build-maik-step-vec.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
const at = (f) => new URL("../" + f, import.meta.url), DIMS = 256;
export function docs() {
  const pages = [], input = [], rd = (f) => JSON.parse(readFileSync(at("kb/clinical-protocols/" + f + ".json"), "utf8"));
  for (const p of rd("index").protocols) {
    const t = p.title.split(/[:(]/)[0].trim(), lines = rd(p.id).sections.flatMap((s) => s.items);
    pages.push([p.id, lines.length]); for (const x of lines) input.push(`title: ${t} | text: ${String(x).slice(0, 600)}`);
  }
  return { pages, input };
}
export const hash = (d) => createHash("sha256").update(JSON.stringify(d)).digest("hex").slice(0, 16);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const d = docs(), out = new Int8Array(d.input.length * DIMS), N = 16;
  const one = async (i) => {
    const r = await fetch(process.env.EMBED_URL || "http://localhost:8095/v1/embeddings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: d.input.slice(i, i + N) }) });
    if (!r.ok) throw new Error("no vectors at line " + i);
    (await r.json()).data.forEach((x) => { const e = x.embedding.slice(0, DIMS), m = Math.max(...e.map(Math.abs)); e.forEach((v, k) => { out[(i + x.index) * DIMS + k] = Math.round((v / m) * 127); }); });
  };
  for (let i = 0; i < d.input.length; i += N * 4) await Promise.all([0, 1, 2, 3].map((k) => i + k * N).filter((x) => x < d.input.length).map(one));
  writeFileSync(at("kb/ai/maik-step-vec.i8"), out);
  writeFileSync(at("kb/ai/maik-step-vec.json"), JSON.stringify({ hash: hash(d), dims: DIMS, pages: d.pages }) + "\n");
  console.log(d.input.length, "lines", out.length, "bytes");
}
