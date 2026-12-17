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
 * a missing chunk makes the loader fall back to the two scripts.
 *
 * FASTUP 1.1b (flag smd_fastup_kbsplit) adds to the same manifest:
 *   lite:    ["l0.<sha10>.json", ...]  every disease with only the LITE fields (names, aliases, class, system,
 *            source, pages, mimics), in the same id order, a few parts of about 600 KB (parsed one per task);
 *   buckets: ["d000.<sha10>.json", ...] BUCKETS files; a disease's FULL entry is in bucket kbBucket(id).
 * kb-loader.js loads the lite parts at launch, one bucket when a disease is opened, and the full chunks above
 * when search or MaiK needs every disease's text. kbBucket() must match kb-loader.js. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { createRequire } from "node:module";

const out = process.argv[2];
const src = process.argv[3] || "kb/dist";
const TARGET = 1024 * 1024;
const BUCKETS = 256;
const LITE_FIELDS = ["name", "system", "class", "source", "pages", "aliases", "referenceOnly", "chapter", "infectionMimics", "nonInfectiousMimics", "crossLinks"];
function kbBucket(id) {                // same arithmetic as kb-loader.js bucketOf()
  let h = 0; const s = String(id);
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return (h >>> 0) % BUCKETS;
}                  // about 1 MB per chunk: a few ms of JSON.parse on a phone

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
for (const f of readdirSync(out)) if (/^[cldg]\d+\.[0-9a-f]+\.json$/.test(f) || f === "manifest.json") unlinkSync(join(out, f));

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

// FASTUP 1.1b: lite parts and per-disease buckets (see the header)
function named(prefix, n, obj) {
  const str = JSON.stringify(obj);
  const name = prefix + String(n).padStart(prefix === "d" ? 3 : 1, "0") + "." + createHash("sha256").update(str).digest("hex").slice(0, 10) + ".json";
  writeFileSync(join(out, name), str);
  return name;
}
const lite = [];
let lp = {}, lLen = 0;
for (const id of ids) {
  const v = E.byId[id], o = {};
  for (const k of Object.keys(v)) if (LITE_FIELDS.indexOf(k) >= 0) o[k] = v[k];
  lp[id] = o; lLen += id.length + JSON.stringify(o).length + 4;
  if (lLen >= 600 * 1024) { lite.push(named("l", lite.length, lp)); lp = {}; lLen = 0; }
}
if (Object.keys(lp).length) lite.push(named("l", lite.length, lp));
const bk = [];
for (let b = 0; b < BUCKETS; b++) bk.push({});
for (const id of ids) bk[kbBucket(id)][id] = E.byId[id];
const buckets = bk.map((o, b) => named("d", b, o));

// the differential graph kb-search.js related() builds from every disease's differentials ("Related topics"),
// made here from the full data so a reader opened before the full text arrives shows the same related topics
const KS = createRequire(import.meta.url)("../kb-search.js");
const graph = KS.ddxGraph(KS.buildIndex(E.byId, {}), E.byId);
const ddx = named("g", 0, graph);

writeFileSync(join(out, "manifest.json"), JSON.stringify({ meta, ids: ids.length, files, lite, buckets, ddx, liteFields: LITE_FIELDS }));
if (!existsSync(join(out, "manifest.json"))) process.exit(1);
console.log("kb-enrich-chunks: " + ids.length + " entries in " + files.length + " chunks, " + lite.length + " lite parts, " + buckets.length + " buckets -> " + out);
