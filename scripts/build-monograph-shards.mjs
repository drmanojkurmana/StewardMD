/* scripts/build-monograph-shards.mjs — build kb/dist/monographs/<Letter>.json (Job M point 1).
 *
 * One shard per first letter (about 26 files, never one file per drug: the site
 * has a 20,000-file limit) from worker/data/gold/*.json. Every fact is copied
 * word for word from the monograph field it belongs to, one item per fact with
 * its field name: { n: "<Drug>", g: "<generic as written>", refs: <refs as given>,
 * facts: [[field, text], ...] }. Fields: dosage, admin, contra, preg, lact,
 * renal, hepatic, interactions, monitoring, missed, overdose. Nested fields
 * carry their path (contra.absolute, interactions.major). A dosage entry joins
 * its values in source order; no wording is added or paraphrased.
 *
 * Server asset only: functions/_maik_monographs.js loads just the shards a
 * question needs via env.ASSETS.fetch (Node fallback: these files on disk).
 * scripts/build-www.sh copies kb/dist files by name and does not list this
 * directory, so nothing here reaches the phone bundle.
 *
 * Deterministic (sorted files, canonical field order, no timestamps):
 * rebuilding must reproduce the committed shards byte for byte.
 *
 * Usage: node scripts/build-monograph-shards.mjs [--check] [--out dir]
 *   --check  rebuild in memory and fail if any shard on disk differs.
 */
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const MONO_FIELDS = ["dosage", "admin", "contra", "preg", "lact", "renal", "hepatic", "interactions", "monitoring", "missed", "overdose"];

function cleanText(v) {
  return String(v == null ? "" : v).replace(/\s+/g, " ").trim();
}

// One fact per item. Lists of strings give one fact per entry; a dosage-style
// object entry gives one fact joining its values in source order; a nested
// object (contra, interactions) recurses with dotted field names.
function collectFacts(field, value, out) {
  if (value == null) return;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const t = cleanText(value);
    if (t) out.push([field, t]);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => {
      if (typeof item === "string" || typeof item === "number") {
        const t = cleanText(item);
        if (t) out.push([field, t]);
      } else if (Array.isArray(item)) {
        const t = item.map(cleanText).filter(Boolean).join(": ");
        if (t) out.push([field, t]);
      } else if (item && typeof item === "object") {
        const t = Object.keys(item).map((k) => cleanText(item[k])).filter(Boolean).join("; ");
        if (t) out.push([field, t]);
      }
    });
    return;
  }
  if (typeof value === "object") {
    Object.keys(value).forEach((sub) => collectFacts(field + "." + sub, value[sub], out));
  }
}

export async function buildMonographShards(rootDir) {
  const base = rootDir || root;
  const goldDir = join(base, "worker", "data", "gold");
  const files = (await readdir(goldDir)).filter((f) => f.endsWith(".json")).sort();
  const byLetter = new Map();
  for (const f of files) {
    let d;
    try { d = JSON.parse(await readFile(join(goldDir, f), "utf8")); } catch (e) { continue; }
    if (!d || typeof d !== "object") continue;
    const name = f.replace(/\.json$/i, "");
    const letter = (name.charAt(0) || "").toUpperCase();
    if (!/^[A-Z]$/.test(letter)) continue;
    const facts = [];
    MONO_FIELDS.forEach((field) => collectFacts(field, d[field], facts));
    const drug = { n: name, g: cleanText(d.generic) || name, refs: Array.isArray(d.refs) ? d.refs : [], facts };
    let shard = byLetter.get(letter);
    if (!shard) { shard = { v: 1, letter, drugs: [] }; byLetter.set(letter, shard); }
    shard.drugs.push(drug);
  }
  return byLetter;
}

export function serializeShard(shard) {
  return JSON.stringify(shard) + "\n";
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const outDir = outIdx >= 0 ? args[outIdx + 1] : join(root, "kb", "dist", "monographs");
  const shards = await buildMonographShards(root);
  let totalDrugs = 0, totalFacts = 0, totalBytes = 0;
  const letters = [...shards.keys()].sort();
  for (const letter of letters) {
    const shard = shards.get(letter);
    const text = serializeShard(shard);
    totalDrugs += shard.drugs.length;
    shard.drugs.forEach((d) => { totalFacts += d.facts.length; });
    totalBytes += text.length;
    const outPath = join(outDir, letter + ".json");
    if (args.includes("--check")) {
      let onDisk = "";
      try { onDisk = await readFile(outPath, "utf8"); } catch (e) { onDisk = ""; }
      if (onDisk !== text) {
        console.error("monographs/" + letter + ".json is OUT OF DATE with worker/data/gold. Rebuild: node scripts/build-monograph-shards.mjs");
        process.exit(1);
      }
    } else {
      await mkdir(outDir, { recursive: true });
      await writeFile(outPath, text);
    }
  }
  if (args.includes("--check")) {
    console.log("monograph shards up to date: " + totalDrugs + " drugs, " + totalFacts + " facts in " + letters.length + " shards, " + totalBytes + " bytes.");
  } else {
    console.log("Wrote " + letters.length + " shards to " + outDir + ": " + totalDrugs + " drugs, " + totalFacts + " facts, " + totalBytes + " bytes.");
  }
}
