#!/usr/bin/env node
// Split nested MaiK Knowledge Base books into separate tickable sources. No passage repeats.
// Usage: node scripts/split-maik-kb-sources.mjs <base.jsonl> [onco1.jsonl] [guide1.jsonl] [outDir]
// Rows are tagged by file: base rows are un-tagged, onco-only rows (past base count) are cancer,
// guide-only rows are guidelines. Dedup: normalised hash + 5-word shingle Jaccard >= 0.8 (kb/ai/maik-kb-sources.js).
// Outputs (gitignored build dir): maik-kb-standard.jsonl, maik-kb-cancer.jsonl, maik-kb-guidelines.jsonl,
// dedup-report.json, manifest.json (bytes + sha256 per file). Then per source:
//   node scripts/build-maik-book-native.mjs <out>/maik-kb-guidelines.jsonl <out>/maik-kb-guidelines
// Vectors (.vec-q8.i8) still need the EmbeddingGemma run; until then manifest marks them PENDING.
import fs from "node:fs";
import crypto from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const SRC = require("../kb/ai/maik-kb-sources.js");

const [baseF, oncoF, guideF, outDir = "build/maik-kb-sources"] = process.argv.slice(2);
if (!baseF) { console.error("usage: split-maik-kb-sources.mjs <base.jsonl> [onco1.jsonl] [guide1.jsonl] [outDir]"); process.exit(2); }
function readJsonl(f) {
  const rows = [];
  for (const line of fs.readFileSync(f, "utf8").split("\n")) if (line.trim()) rows.push(JSON.parse(line));
  return rows;
}
const base = readJsonl(baseF);
let rows = base.map((r) => ({ ...r, source: "standard" }));   // a source is the file a row came from, never a keyword guess
if (oncoF) readJsonl(oncoF).slice(base.length).forEach((r) => rows.push({ ...r, source: "cancer" }));
if (guideF) {
  const prev = oncoF ? readJsonl(oncoF).length : base.length;
  readJsonl(guideF).slice(prev).forEach((r) => rows.push({ ...r, source: "guidelines" }));
}
const { sources, report } = SRC.splitRows(rows);
fs.mkdirSync(outDir, { recursive: true });
const manifest = { generatedFrom: [baseF, oncoF, guideF].filter(Boolean), files: {}, pending: ["maik-kb-guidelines.vec-q8.i8 (EmbeddingGemma vectors)", "sha256/bytes in kb/ai/maik-kb-sources.js stay PENDING until upload"] };
for (const [id, name] of [["standard", "maik-kb-standard.jsonl"], ["cancer", "maik-kb-cancer.jsonl"], ["guidelines", "maik-kb-guidelines.jsonl"]]) {
  const body = sources[id].map((r) => JSON.stringify(r)).join("\n") + (sources[id].length ? "\n" : "");
  const p = `${outDir}/${name}`;
  fs.writeFileSync(p, body);
  manifest.files[name] = { bytes: Buffer.byteLength(body), rows: sources[id].length, sha256: crypto.createHash("sha256").update(body).digest("hex") };
}
fs.writeFileSync(`${outDir}/dedup-report.json`, JSON.stringify(report, null, 2) + "\n");
fs.writeFileSync(`${outDir}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ counts: report.counts, exactRemoved: report.exactRemoved, nearRemoved: report.nearRemoved, pairs: report.pairs, outDir }));
