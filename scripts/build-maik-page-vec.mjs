// One meaning vector for every message in scripts/maik-page-cases.txt, to choose the page for a question about a patient (maik-local.js sectionAnswer).
// Needs the search model, as scripts/build-maik-step-vec.mjs does. Re-run after editing the messages:
//   EMBED_URL=http://localhost:8095/v1/embeddings node scripts/build-maik-page-vec.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { hash } from "./build-maik-step-vec.mjs";
const at = (f) => new URL("../" + f, import.meta.url), DIMS = 256;
export function docs() {
  const pages = [], input = [];
  for (const l of readFileSync(at("scripts/maik-page-cases.txt"), "utf8").split("\n")) {
    if (!l || l[0] === "#") continue;
    const i = l.indexOf("|"), c = l.slice(i + 1).split(";").map((x) => x.trim()).filter(Boolean);
    pages.push([l.slice(0, i), c.length]); for (const x of c) input.push("task: search result | query: " + x);
  }
  return { pages, input };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const d = docs(), out = new Int8Array(d.input.length * DIMS), N = 32;
  for (let i = 0; i < d.input.length; i += N) {
    const r = await fetch(process.env.EMBED_URL || "http://localhost:8095/v1/embeddings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: d.input.slice(i, i + N) }) });
    if (!r.ok) throw new Error("no vectors at message " + i);
    (await r.json()).data.forEach((x) => { const e = x.embedding.slice(0, DIMS), m = Math.max(...e.map(Math.abs)); e.forEach((v, k) => { out[(i + x.index) * DIMS + k] = Math.round((v / m) * 127); }); });
  }
  writeFileSync(at("kb/ai/maik-page-vec.i8"), out);
  writeFileSync(at("kb/ai/maik-page-vec.json"), JSON.stringify({ hash: hash(d), dims: DIMS, pages: d.pages }) + "\n");
  console.log(d.input.length, "messages", out.length, "bytes");
}
