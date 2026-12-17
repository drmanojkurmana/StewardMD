/* Build kb/ai/maik-freecheck-data.js from StewardMD's own drug & dose data.
 *
 * Sources:
 *   - drug-lexicon.js (generics, brands, combos)
 *   - brand-generics.js (Indian antimicrobial / ward brands)
 *   - drugs.js (MEDDRUGS._list — ward formulary generics, brands, doses)
 *   - data/dose-rules.json.gz (1,534 drug monographs & dosing rows)
 *   - kb/treatments/*.json (curated treatment drugRefs with dosing)
 *   - data/india/nlem2022.json (India NLEM 2022 medicines & strengths)
 *
 * Output: kb/ai/maik-freecheck-data.js (ES5 UMD, pre-extracted normalised dose keys).
 * Run: node scripts/build-freecheck-data.mjs
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import vm from "node:vm";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const FC = require(join(ROOT, "kb/ai/maik-freecheck.js"));
const DRUG_LEXICON = require(join(ROOT, "drug-lexicon.js"));

// Load brand-generics.js in a sandbox
function loadBrandGenerics() {
  const ctx = { window: {} };
  ctx.window = ctx;
  vm.runInNewContext(readFileSync(join(ROOT, "brand-generics.js"), "utf8"), ctx);
  return ctx.BRANDS || ctx.window.BRANDS || (ctx.module && ctx.module.exports && ctx.module.exports.BRANDS) || {};
}

// Load drugs.js in a minimal browser-like sandbox (no DOM access needed at top level)
function loadMedDrugs() {
  const noop = () => {};
  const el = () => ({ addEventListener: noop, querySelector: () => el(), appendChild: noop, classList: { add: noop, remove: noop }, style: {} });
  const ctx = {
    window: {},
    document: { addEventListener: noop, getElementById: () => null, createElement: el, body: el(), head: el() },
    localStorage: { getItem: () => null, setItem: noop },
    navigator: {},
    setTimeout,
    clearTimeout
  };
  ctx.window = ctx;
  vm.runInNewContext(readFileSync(join(ROOT, "drugs.js"), "utf8"), ctx);
  return (ctx.window.MEDDRUGS && ctx.window.MEDDRUGS._list) || [];
}

const brandGenerics = loadBrandGenerics();
const medDrugs = loadMedDrugs();
const doseRules = JSON.parse(gunzipSync(readFileSync(join(ROOT, "data/dose-rules.json.gz"))).toString("utf8"));
const nlem = JSON.parse(readFileSync(join(ROOT, "data/india/nlem2022.json"), "utf8"));

const extraDrugsSet = new Set();
const mergedBrands = Object.assign({}, DRUG_LEXICON.brands || {});
for (const [b, gs] of Object.entries(brandGenerics)) {
  if (!mergedBrands[b]) mergedBrands[b] = gs;
}

// Collect extra drug names from MEDDRUGS, dose-rules, NLEM, kb/treatments
const doses = {}; // canonDrug -> { numSet: Set<string>, rangeMap: Map<string, [fam, lo, hi]> }

function ensureDrug(name) {
  const canon = FC.normalizeDrugName(name);
  if (!canon || canon.length < 3) return null;
  extraDrugsSet.add(canon);
  if (!doses[canon]) doses[canon] = { numSet: new Set(), rangeMap: new Map() };
  return canon;
}

function addDoseText(canon, text) {
  if (!canon || !text) return;
  const facts = FC.extractFacts(String(text));
  const dst = doses[canon];
  for (const item of facts.items) {
    if (!item.isDose && item.fam !== "time") continue;
    if (item.kind === "single") {
      dst.numSet.add(item.fam + ":" + item.v);
      if (item.fam === "mass/kg/dose") dst.numSet.add("mass/kg:" + item.v);
      if (item.fam === "mass/kg") dst.numSet.add("mass/kg/dose:" + item.v);
      if (item.daily) dst.numSet.add(item.daily.fam + ":" + item.daily.v);
    } else if (item.kind === "range") {
      const rk = item.fam + ":" + item.lo + ":" + item.hi;
      dst.rangeMap.set(rk, [item.fam, item.lo, item.hi]);
      dst.numSet.add(item.fam + ":" + item.lo);
      dst.numSet.add(item.fam + ":" + item.hi);
      if (item.fam === "mass/kg/dose") dst.rangeMap.set("mass/kg:" + item.lo + ":" + item.hi, ["mass/kg", item.lo, item.hi]);
      if (item.fam === "mass/kg") dst.rangeMap.set("mass/kg/dose:" + item.lo + ":" + item.hi, ["mass/kg/dose", item.lo, item.hi]);
      if (item.daily) {
        dst.rangeMap.set(item.daily.fam + ":" + item.daily.lo + ":" + item.daily.hi, [item.daily.fam, item.daily.lo, item.daily.hi]);
      }
    } else if (item.kind === "combo") {
      dst.numSet.add("combo:" + item.fam + ":" + item.c1 + "/" + item.c2);
      dst.numSet.add(item.fam + ":" + item.c1);
      dst.numSet.add(item.fam + ":" + item.c2);
    }
  }
}

// 1. dose-rules.json.gz (1,534 monographs)
for (const d of (doseRules.drugs || [])) {
  const rawName = String(d.n || "").replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const canon = ensureDrug(rawName);
  if (!canon) continue;
  const parts = [];
  if (d.q) parts.push(d.q);
  for (const r of (d.rows || [])) {
    if (r.d) parts.push(r.d);
    if (r.t) parts.push(r.t);
    for (const c of (r.cap || [])) if (c.src) parts.push(c.src);
  }
  addDoseText(canon, parts.join(" ; "));
}

// 2. drugs.js (MEDDRUGS._list)
for (const d of medDrugs) {
  const rawName = String(d.generic || "").replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const names = rawName.includes("/") ? rawName.split("/").map((x) => x.trim()) : [rawName];
  for (const nm of names) {
    const canon = ensureDrug(nm);
    if (!canon) continue;
    addDoseText(canon, [d.dose, d.notes].filter(Boolean).join(" ; "));
    for (const b of (d.brands || [])) {
      const bl = String(b || "").toLowerCase().trim();
      if (bl.length >= 3 && !mergedBrands[bl] && names.length === 1) mergedBrands[bl] = canon;
    }
  }
  if (names.length > 1) {
    const full = ensureDrug(rawName.replace(/\s*\/\s*/g, "-"));
    if (full) addDoseText(full, [d.dose, d.notes].filter(Boolean).join(" ; "));
  }
}

// 3. kb/treatments/*.json (curated treatment drugRefs)
const txDir = join(ROOT, "kb/treatments");
for (const f of readdirSync(txDir).sort()) {
  if (!f.endsWith(".json")) continue;
  const j = JSON.parse(readFileSync(join(txDir, f), "utf8"));
  for (const r of (j.recommendations || [])) {
    for (const dr of (r.drugRefs || [])) {
      if (!dr || typeof dr !== "object" || !dr.composition) continue;
      const comp = String(dr.composition).replace(/\s*\([^)]*\)/g, "").trim();
      const doseTxt = [dr.dose, dr.route, dr.freq, dr.duration].filter(Boolean).join(" ");
      const canon = ensureDrug(comp);
      if (canon) addDoseText(canon, doseTxt);
      if (comp.includes("+") || comp.includes("/") || comp.includes("-")) {
        for (const sub of comp.split(/\s*[+\/]\s*/)) {
          const sc = ensureDrug(sub);
          if (sc) addDoseText(sc, doseTxt);
        }
      }
    }
  }
}

// 4. NLEM 2022 (India essential medicines)
for (const m of (nlem.medicines || [])) {
  const canon = ensureDrug(m.name || m.key);
  if (canon && Array.isArray(m.forms)) addDoseText(canon, m.forms.join(" ; "));
  for (const comp of (m.components || [])) {
    const cc = ensureDrug(comp);
    if (cc && Array.isArray(m.forms)) addDoseText(cc, m.forms.join(" ; "));
  }
}

// Serialize compactly
const genericSet = new Set((DRUG_LEXICON.generics || []).map((g) => FC.normalizeDrugName(g)).filter(Boolean));
const extraDrugs = Array.from(extraDrugsSet).filter((d) => !genericSet.has(d)).sort();

const compactDoses = {};
for (const k of Object.keys(doses).sort()) {
  const { numSet, rangeMap } = doses[k];
  if (!numSet.size && !rangeMap.size) continue;
  const entry = {};
  if (numSet.size) entry.k = Array.from(numSet).sort();
  if (rangeMap.size) entry.r = Array.from(rangeMap.values());
  compactDoses[k] = entry;
}

const out = {
  version: "1",
  generics: DRUG_LEXICON.generics || [],
  extraDrugs,
  brands: mergedBrands,
  combos: DRUG_LEXICON.combos || {},
  doses: compactDoses
};

const js =
  "/* kb/ai/maik-freecheck-data.js — GENERATED by scripts/build-freecheck-data.mjs. Do not edit by hand.\n" +
  " * Compact drug-lexicon + normalised dose index from StewardMD drugs.js, dose-rules.json.gz, kb/treatments, and NLEM 2022. */\n" +
  "(function (root) {\n" +
  "  var D = " + JSON.stringify(out) + ";\n" +
  "  if (typeof module !== \"undefined\" && module.exports) module.exports = D;\n" +
  "  if (root) root.SMD_FREECHECK_DATA = D;\n" +
  "})(typeof window !== \"undefined\" ? window : (typeof self !== \"undefined\" ? self : null));\n";

writeFileSync(join(ROOT, "kb/ai/maik-freecheck-data.js"), js, "utf8");
console.log(JSON.stringify({
  generics: out.generics.length,
  extraDrugs: out.extraDrugs.length,
  brands: Object.keys(out.brands).length,
  combos: Object.keys(out.combos).length,
  drugsWithDoses: Object.keys(out.doses).length,
  bytes: js.length
}));
