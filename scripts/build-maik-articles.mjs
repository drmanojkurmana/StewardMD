/* Writes kb/dist/articles/bNN.json, the PubMed article shown for each disease page.
 * USAGE: node scripts/build-maik-articles.mjs picks.json   ({ id: { pmid, title, journal, year, types, line } }) */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { bucketOf } from "../functions/_maik_kb_tables.js";
const DIR = new URL("../kb/dist/articles/", import.meta.url), src = JSON.parse(readFileSync(process.argv[2], "utf8")), out = Array.from({ length: 64 }, () => ({}));
for (const id of Object.keys(src).sort()) out[bucketOf(id)][id] = src[id];
mkdirSync(DIR, { recursive: true });
out.forEach((b, i) => writeFileSync(new URL("b" + String(i).padStart(2, "0") + ".json", DIR), JSON.stringify(b)));
console.log(Object.keys(src).length + " articles in 64 files");
