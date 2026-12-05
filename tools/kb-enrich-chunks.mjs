/* FASTUP 1.1 - split the Harrison enrichment (kb/dist/kb.enrichment.js + .2.js, about 43 MB of JS) into
 * about 1 MB JSON chunks that kb-loader.js parses one per task, so launch never blocks on two 20 MB scripts.
 *
 * The chunks are DERIVED from the two dist files (not from kb/diseases), so the data is the same object by
 * construction: same ids, same key order, same values. Run by scripts/build-www.sh; nothing is committed.
 *
 *   node tools/kb-enrich-chunks.mjs <outDir> [srcDir=kb/dist]
 *
 * Writes <outDir>/manifest.json  { meta: {version, diseases, enriched, referenceDiseases, totalSearchable},
 *                                   ids: <count>, files: ["c00.<sha10>.json", ...] }
 * and the chunk files. Chunk names carry a content hash, so a stale manifest can never pair with new data;
 * a missing chunk makes the loader fall back to the two scripts. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import vm from "node:vm";

const out = process.argv[2];
const src = process.argv[3] || "kb/dist";
const TARGET = 1024 * 1024;                  // about 1 MB per chunk: a few ms of JSON.parse on a phone

if (!out) { console.error("usage: node tools/kb-enrich-chunks.mjs <outDir> [srcDir]"); process.exit(2); }

function readEnrichment(dir) {
  const ctx = { window: {} };
  vm.createContext(ctx);
  for (const f of ["kb.enrichment.js", "kb.enrichment.2.js"]) {
    vm.runInContext(readFileSync(join(dir, f), "utf8"), ctx, { filename: f });
  }
  const E = ctx.window.KB_ENRICHMENT;
  if (!E || !E.byId) throw new Error("KB_ENRICHMENT not found in " + dir);
  return E;
}

const E = readEnrichment(src);
const meta = {};
for (const k of Object.keys(E)) if (k !== "byId") meta[k] = E[k];
const ids = Object.keys(E.byId);

mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/^c\d+\.[0-9a-f]+\.json$/.test(f) || f === "manifest.json") unlinkSync(join(out, f));

const files = [];
let cur = {}, curLen = 0, n = 0;
function flush() {
  if (!n) return;
  const s = JSON.stringify(cur);
  const name = "c" + String(files.length).padStart(2, "0") + "." + createHash("sha256").update(s).digest("hex").slice(0, 10) + ".json";
  writeFileSync(join(out, name), s);
  files.push(name);
  cur = {}; curLen = 0; n = 0;
}
for (const id of ids) {
  const v = E.byId[id];
  cur[id] = v; n++;
  curLen += id.length + JSON.stringify(v).length + 4;
  if (curLen >= TARGET) flush();
}
flush();

writeFileSync(join(out, "manifest.json"), JSON.stringify({ meta, ids: ids.length, files }));
if (!existsSync(join(out, "manifest.json"))) process.exit(1);
console.log("kb-enrich-chunks: " + ids.length + " entries in " + files.length + " chunks -> " + out);
