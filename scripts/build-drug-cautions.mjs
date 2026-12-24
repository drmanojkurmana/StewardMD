/* kb/ai/drug-cautions.json: the firm "do not use" lines of the drug monographs for pregnancy, breastfeeding and liver disease.
 *   node scripts/build-drug-cautions.mjs            write it
 *   node scripts/build-drug-cautions.mjs --check    fail if it is stale
 * Source: worker/data/gold/*.json, the "quick" rows. Text is copied, never reworded. Soft advice ("avoid unless clearly needed") is left out:
 * a warning shown for every drug with thin data would be ignored. */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../", import.meta.url)), SRC = ROOT + "worker/data/gold/", OUT = ROOT + "kb/ai/drug-cautions.json";
const HARD = /^(?:strictly |absolutely |generally )?(?:contraindicated|avoid|not recommended|do not use|must not|discontinue|stop)\b|\bcategory x\b|^boxed warning\b|\babsolutely contraindicated\b|\bteratogenic\b(?! in (?:animals|rabbits|rats))/i;
const SOFT = /\b(?:unless|if possible|clearly needed|benefit (?:outweighs|justifies|exceeds)|insufficient data|data limited|limited (?:human )?data|no (?:adequate )?(?:human )?data|safety not established|not established|unknown|elective)\b/i;
const FIELDS = [["p", "preg"], ["l", "lact"], ["h", "hepatic"]];
export const norm = (n) => String(n).toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\b(?:sodium|potassium|hydrochloride|hcl|sulfate|sulphate|acetate|citrate|maleate|mesylate|tartrate|succinate|phosphate|bromide|chloride|besylate|calcium|magnesium|medoxomil|cilexetil|axetil)\b(?!$^)/g, (w, i) => (i ? " " : w)).replace(/[^a-z0-9]+/g, " ").trim();
export function build() {
  const drugs = {};
  for (const f of readdirSync(SRC).sort()) {
    if (!f.endsWith(".json")) continue;
    const g = JSON.parse(readFileSync(SRC + f, "utf8")), row = {};
    for (const [k, field] of FIELDS) {
      const hit = (g.quick || []).find((r) => String(r[0]).toLowerCase().startsWith(field.slice(0, 3))), t = String((hit && hit[1]) || "").replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
      if (t && HARD.test(t) && !SOFT.test(t)) row[k] = t.slice(0, 220);
    }
    if (Object.keys(row).length) drugs[norm(g.generic)] = row;
  }
  return JSON.stringify({ source: "worker/data/gold (StewardMD monographs)", drugs });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const j = build();
  if (process.argv.includes("--check")) { if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== j) { console.error("STALE: run node scripts/build-drug-cautions.mjs"); process.exit(1); } console.log("OK"); }
  else { writeFileSync(OUT, j); const d = Object.values(JSON.parse(j).drugs), c = (k) => d.filter((x) => x[k]).length; console.log("drugs", d.length, "pregnancy", c("p"), "breastfeeding", c("l"), "liver", c("h"), "bytes", j.length); }
}
