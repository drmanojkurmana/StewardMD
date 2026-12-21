// Meaning vectors for the clinical protocols, so a question that names no illness can still find its page (maik-local.js near()).
// Needs the search model (EmbeddingGemma 300M, the one the phone uses) behind an OpenAI-style /v1/embeddings. Re-run after editing a protocol:
//   EMBED_URL=http://localhost:8095/v1/embeddings node scripts/build-maik-proto-vec.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
const at = (f) => new URL("../" + f, import.meta.url), OUT = "kb/ai/maik-proto-vec.json";
/** Two texts a protocol: what it is called and says in short, and how to recognise it. Then the typed cases ("-" = no protocol for it). */
export function docs() {
  const out = [], rd = (f) => JSON.parse(readFileSync(at("kb/clinical-protocols/" + f + ".json"), "utf8"));
  for (const p of rd("index").protocols) {
    const rec = rd(p.id).sections.filter((s) => s.kind === "recognise").flatMap((s) => s.items).join(" ");
    out.push([p.id, `title: ${p.title} | text: ${((p.aliases || []).join(", ") + ". " + p.summary).slice(0, 900)}`]);
    if (rec) out.push([p.id, `title: ${p.title} | text: ${rec.slice(0, 1200)}`]);
  }
  out.pages = out.length;
  for (const l of readFileSync(at("scripts/maik-proto-cases.txt"), "utf8").split("\n")) {
    if (!l || l[0] === "#") continue;
    const i = l.indexOf("|"); for (const c of l.slice(i + 1).split(";")) if (c.trim()) out.push([l.slice(0, i), "task: search result | query: " + c.trim()]);
  }
  return out;
}
export const hash = (d) => createHash("sha256").update(JSON.stringify(d)).digest("hex").slice(0, 16);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const d = docs(), v = [];
  for (const [id, input] of d) {
    const r = await fetch(process.env.EMBED_URL || "http://localhost:8095/v1/embeddings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input }) });
    const e = r.ok ? (await r.json()).data[0].embedding : null; if (!e || e.length !== 768) throw new Error("no vector for " + id);
    const m = Math.max(...e.map(Math.abs)); for (const x of e) v.push(Math.round((x / m) * 127));
  }
  writeFileSync(at(OUT), JSON.stringify({ hash: hash(d), dims: 768, pages: d.pages, ids: d.map((x) => x[0]), v: Buffer.from(Int8Array.from(v).buffer).toString("base64") }) + "\n");
  console.log(OUT, d.length, "vectors");
}
