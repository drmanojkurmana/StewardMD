/* StewardMD KB T2-display — compile the clinical DISPLAY artifact: kb/dist/kb.clinical.js
 *
 * window.KB_CLINICAL = { version, syndromes:{id:{...display fields...}}, ddxNi:[{...}] }
 * Holds the EXACT clinical fields the stewardship page reads from SYNDROMES/DDX_NI
 * (captured verbatim from the live engine via JSON round-trip => byte-identical).
 * The engine rebuilds window.SYNDROMES / window.DDX_NI from this + kb.core at load,
 * so the runtime reads display data exclusively from the KB. Drugs are referenced
 * by composition only (the regimen text here is treatment guidance, not pharmacology
 * data — no Drug Index content is duplicated).
 *
 * USAGE: node kb/tools/build-kb-clinical.mjs <engine-tx.json> <engine-dump.json> <kbVersion>
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const argv = process.argv.slice(2);
const fromKbFlag = argv.includes("--from-kb");
const posArgs = argv.filter((a) => !a.startsWith("--"));

const defaultTx = join(process.env.CLAUDE_JOB_DIR || "/tmp", "engine-tx.json");
const defaultDump = join(process.env.CLAUDE_JOB_DIR || "/tmp", "engine-dump.json");
const txPath = fromKbFlag ? null : (posArgs[0] || defaultTx);
const dumpPath = fromKbFlag ? null : (posArgs[1] || defaultDump);
const haveEngineDumps = !fromKbFlag && existsSync(txPath) && existsSync(dumpPath);
const outPath = join(ROOT, "kb", "dist", "kb.clinical.js");

function mapDrugRef(r) {
  const o = { drug: r.regimenLabel || r.composition };
  if (r.dose != null && r.dose !== "") o.dose = r.dose;
  if (r.route != null && r.route !== "") o.route = r.route;
  if (r.freq != null && r.freq !== "") o.frequency = r.freq;
  if (r.duration != null && r.duration !== "") o.duration = r.duration;
  if (r.why != null && r.why !== "") o.why = r.why;
  if (r.coverage != null && r.coverage !== "") o.coverage = r.coverage;
  return o;
}

let kbVersion = (fromKbFlag ? posArgs[0] : posArgs[2]) || "";
let syndromes = {};
let ddxNi = [];

if (haveEngineDumps) {
  const tx = JSON.parse(readFileSync(txPath, "utf8"));
  const dump = JSON.parse(readFileSync(dumpPath, "utf8"));
  kbVersion = kbVersion || "1";

  // infective: exact display fields, ordered to MATCH the live SYNDROMES object key order
  // (so an object-level comparison is also identical, not just per-field).
  for (const id of Object.keys(dump.syndromes)) {
    const d = dump.syndromes[id];      // name, system
    const s = tx.syndromes[id];        // clinical fields
    const o = {};
    o.id = id; o.name = d.name; o.system = d.system;
    o.decisionStatus = s.decisionStatus; o.decisionLabel = s.decisionLabel;
    o.toxicityFactors = s.toxicityFactors;
    o.pathogens = s.pathogens;
    o.firstLine = s.firstLine;
    o.alternatives = s.alternatives;
    o.coverageMatrix = s.coverageMatrix;
    o.stewardship = s.stewardship;
    o.investigations = s.investigations;
    o.deescalation = s.deescalation;
    o.references = s.references;
    o.regimens = s.regimens;
    o.antibioticRelevant = s.antibioticRelevant;
    syndromes[id] = o;
  }

  // non-infective: the full DDX_NI objects verbatim (pure data, no closures)
  ddxNi = (dump.ddx_ni || []).map((d) => JSON.parse(JSON.stringify(d)));
} else {
  if (!existsSync(outPath)) {
    throw new Error(`No engine dumps (${txPath}, ${dumpPath}) and no existing ${outPath} to source syndrome order / ddxNi.`);
  }
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(outPath, "utf8"), sandbox);
  const prev = sandbox.window.KB_CLINICAL || {};
  const prevSyns = prev.syndromes || {};
  kbVersion = kbVersion || prev.version || "1";
  ddxNi = prev.ddxNi || [];

  for (const id of Object.keys(prevSyns)) {
    const p = prevSyns[id];
    const txFile = join(ROOT, "kb", "treatments", `${id}.json`);
    const dzFile = join(ROOT, "kb", "diseases", `${id}.json`);
    if (!existsSync(txFile) || !existsSync(dzFile)) {
      syndromes[id] = p;
      continue;
    }
    const txJson = JSON.parse(readFileSync(txFile, "utf8"));
    const dzJson = JSON.parse(readFileSync(dzFile, "utf8"));
    const firstLine = [];
    const alternatives = [];
    for (const rec of txJson.recommendations || []) {
      const drugs = (rec.drugRefs || []).map(mapDrugRef);
      if (rec.line === "alternative") alternatives.push(...drugs);
      else if (rec.line === "empiric" || rec.line === "definitive") firstLine.push(...drugs);
    }
    const st = txJson.stewardship || {};
    const dec = txJson.decision || {};
    const o = {};
    o.id = id;
    o.name = dzJson.name || p.name;
    o.system = dzJson.system || p.system;
    o.decisionStatus = dec.status || p.decisionStatus;
    o.decisionLabel = dec.label !== undefined ? dec.label : p.decisionLabel;
    o.toxicityFactors = st.toxicityFactors !== undefined ? st.toxicityFactors : p.toxicityFactors;
    o.pathogens = dzJson.pathogens !== undefined ? dzJson.pathogens : p.pathogens;
    o.firstLine = firstLine;
    o.alternatives = alternatives;
    o.coverageMatrix = st.coverageMatrix !== undefined ? st.coverageMatrix : p.coverageMatrix;
    o.stewardship = st.framework !== undefined ? st.framework : p.stewardship;
    o.investigations = dzJson.investigations !== undefined ? dzJson.investigations : p.investigations;
    o.deescalation = st.deescalation !== undefined ? st.deescalation : p.deescalation;
    o.references = txJson.references !== undefined ? txJson.references : p.references;
    o.regimens = Array.isArray(st.regimens) ? st.regimens : p.regimens;
    o.antibioticRelevant = txJson.antibioticRelevant === false ? false : (p && p.antibioticRelevant === null ? null : Boolean(txJson.antibioticRelevant));
    syndromes[id] = o;
  }
}

mkdirSync(join(ROOT, "kb", "dist"), { recursive: true });
const out = "/* GENERATED by kb/tools/build-kb-clinical.mjs — do not edit by hand. */\n" +
  "window.KB_CLINICAL = " + JSON.stringify({ version: kbVersion, syndromes, ddxNi }) + ";\n";
writeFileSync(outPath, out);
console.log(`kb.clinical.js (${haveEngineDumps ? "engine-dump" : "from-kb"}): ${Object.keys(syndromes).length} infective + ${ddxNi.length} non-infective, ${(out.length / 1024).toFixed(1)} KB`);
