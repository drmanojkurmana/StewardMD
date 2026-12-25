/* scripts/build-kb-table-index.mjs — name index for the MaiK KB-table loader
 * (functions/_maik_kb_tables.js, Job R point 3).
 *
 * Reads the existing KB records in kb/reference/*.json (id, name, aliases)
 * and keeps only the ids that exist in kb/dist/v2/b*.json, so every index
 * entry has a loadable topic. Output: kb/dist/kb-table-index.json
 * ({version, topics:[{id,name,aliases}]}, sorted by id). Names only; no
 * medical content is copied or changed. */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function v2Ids() {
  const ids = new Set();
  const dir = path.join(root, "kb", "dist", "v2");
  const files = (await readdir(dir)).filter((f) => /^b\d\d\.json$/.test(f)).sort();
  for (const f of files) {
    const data = JSON.parse(await readFile(path.join(dir, f), "utf8"));
    Object.keys(data || {}).forEach((id) => ids.add(id));
  }
  return ids;
}

function cleanAliases(v) {
  const raw = Array.isArray(v) ? v : (v ? [String(v)] : []);
  const out = [], seen = new Set();
  raw.forEach((a) => {
    const s = String(a || "").replace(/\s+/g, " ").trim();
    const k = s.toLowerCase();
    if (!s || seen.has(k)) return;
    seen.add(k);
    out.push(s);
  });
  return out;
}

async function main() {
  const live = await v2Ids();
  const dir = path.join(root, "kb", "reference");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  const topics = [];
  for (const f of files) {
    let rec = null;
    try { rec = JSON.parse(await readFile(path.join(dir, f), "utf8")); } catch (e) { continue; }
    if (!rec || typeof rec.id !== "string" || !rec.id || !live.has(rec.id)) continue;
    const name = String(rec.name || "").replace(/\s+/g, " ").trim();
    if (!name) continue;
    topics.push({ id: rec.id, name, aliases: cleanAliases(rec.aliases) });
  }
  topics.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out = { version: 1, topics };
  const dest = path.join(root, "kb", "dist", "kb-table-index.json");
  await writeFile(dest, JSON.stringify(out));
  console.log("kb-table-index: " + topics.length + " topics -> kb/dist/kb-table-index.json");
}

await main();
