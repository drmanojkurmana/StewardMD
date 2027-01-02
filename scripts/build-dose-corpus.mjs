/* scripts/build-dose-corpus.mjs — build kb/dist/dose-corpus.json (Job L point 1).
 *
 * One compact grouped file from the same data functions/_maik_dose_sources.js reads
 * in Node: every clinical-protocol section item + protocol drug line, and every
 * treatment dosing/drugRef line. Groups share title/kind/searchText so the file
 * stays small. Deterministic (sorted files, first-seen order, no timestamps):
 * rebuilding must reproduce the committed file byte for byte.
 *
 * The live server loads this via env.ASSETS.fetch (functions/_maik_dose_sources.js
 * loadDoseCorpusFromAssets); Node tests read the same file. It is a server asset,
 * NOT part of the phone bundle: scripts/build-www.sh copies kb/dist files by name
 * and does not list dose-corpus.json.
 *
 * Usage: node scripts/build-dose-corpus.mjs [--check] [--out path]
 *   --check  rebuild in memory and fail if the file on disk differs.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { labelSectionItem } from "../functions/_maik_protocol_pick.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function dosingLine(d) {
  if (!d || !(d.drug || d.composition)) return "";
  const parts = [d.dose, d.route, d.freq || d.frequency, d.duration && ("for " + d.duration)].filter(Boolean);
  return (d.composition || d.drug) + (parts.length ? ": " + parts.join(" ") : "") + (d.why ? " - " + d.why : "");
}

export async function buildDoseCorpus(rootDir) {
  const base = rootDir || root;
  const entries = [];
  const protoDir = join(base, "kb", "clinical-protocols");
  const files = (await readdir(protoDir)).filter((f) => f.endsWith(".json") && f !== "index.json").sort();
  for (const f of files) {
    let d;
    try { d = JSON.parse(await readFile(join(protoDir, f), "utf8")); } catch (e) { continue; }
    if (!d || !d.id) continue;
    const searchText = [d.title, d.id.replace(/-/g, " "), (d.aliases || []).join(" "), d.subject || ""].join(" ").replace(/\s+/g, " ").trim();
    const title = d.title || d.id;
    (d.sections || []).forEach((s) => {
      (s.items || []).forEach((item) => {
        const raw = String(item || "").replace(/\s+/g, " ").trim();
        // Job T: mistake/caution items carry their label into the corpus.
        const line = labelSectionItem(s.title || "", raw);
        if (raw.length >= 12) entries.push({ title, kind: "protocol", searchText, line });
      });
    });
    (d.drugs || []).forEach((x) => {
      if (!x || !x.name) return;
      const line = (x.name + ": " + (x.dose || "") + (x.notes ? ". " + x.notes : "")).replace(/\s+/g, " ").trim();
      entries.push({ title, kind: "protocol", searchText, line });
    });
  }
  const treatDir = join(base, "kb", "treatments");
  const tfiles = (await readdir(treatDir)).filter((f) => f.endsWith(".json")).sort();
  for (const f of tfiles) {
    let d;
    try { d = JSON.parse(await readFile(join(treatDir, f), "utf8")); } catch (e) { continue; }
    const searchText = [String((d && d.diseaseId) || "").replace(/_/g, " "), (d && d.id) || ""].join(" ").replace(/\s+/g, " ").trim();
    ((d && d.recommendations) || []).forEach((r) => {
      const st = [searchText, r.line || "", r.regimenLabel || ""].join(" ").replace(/\s+/g, " ").trim();
      const add = (dr) => { const line = dosingLine(dr); if (line) entries.push({ title: "StewardMD Drug Index", kind: "drugindex", searchText: st, line }); };
      ((r && r.drugRefs) || []).forEach(add);
      ((r && r.dosing) || []).forEach(add);
    });
  }
  // Compact grouping, deduped by title+line, first-seen order preserved.
  const groups = [];
  const byKey = new Map();
  const seenLine = new Set();
  entries.forEach((e) => {
    const lk = (e.title + "\n" + e.line).toLowerCase();
    if (seenLine.has(lk)) return;
    seenLine.add(lk);
    const gk = e.title + "\n" + e.kind + "\n" + e.searchText;
    let g = byKey.get(gk);
    if (!g) { g = { t: e.title, k: e.kind, s: e.searchText, lines: [] }; byKey.set(gk, g); groups.push(g); }
    g.lines.push(e.line);
  });
  return { v: 1, groups };
}

export function serializeDoseCorpus(data) {
  return JSON.stringify(data) + "\n";
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const outPath = outIdx >= 0 ? args[outIdx + 1] : join(root, "kb", "dist", "dose-corpus.json");
  const data = await buildDoseCorpus(root);
  const text = serializeDoseCorpus(data);
  const lines = data.groups.reduce((n, g) => n + g.lines.length, 0);
  if (args.includes("--check")) {
    let onDisk = "";
    try { onDisk = await readFile(outPath, "utf8"); } catch (e) { onDisk = ""; }
    if (onDisk !== text) {
      console.error("dose-corpus.json is OUT OF DATE with kb/clinical-protocols + kb/treatments. Rebuild: node scripts/build-dose-corpus.mjs");
      process.exit(1);
    }
    console.log("dose-corpus.json up to date: " + lines + " lines in " + data.groups.length + " groups, " + text.length + " bytes.");
  } else {
    await writeFile(outPath, text);
    console.log("Wrote " + outPath + ": " + lines + " lines in " + data.groups.length + " groups, " + text.length + " bytes.");
  }
}
