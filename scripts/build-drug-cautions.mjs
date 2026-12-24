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
/* Conditions a doctor names in a question, matched against each drug's ABSOLUTE contraindications here and against the question in maik-local.js. */
export const CONDITIONS = [
  "porphyri", "myasthenia", "parkinson(?!\\w*[- ]white)", "ph(?:a)?eochromocytoma", "(?:angle[- ]closure|narrow[- ]angle|closed[- ]angle|acute) glaucoma|glaucoma", "asthma|bronchospas", "(?:heart|av|a-v|atrioventricular)[- ]?block", "sick sinus|sinus node", "bradycardi",
  "cardiogenic shock|(?:in|with) shock|\\bhypotensi", "decompensated heart failure|(?:acute|severe|class iii|nyha (?:class )?(?:iii|iv)|overt) (?:or iv )?(?:cardiac|heart) failure|heart failure|\\bchf\\b|\\bhfref\\b", "peptic ulcer|gastric ulcer|duodenal ulcer|gi (?:bleed|ha?emorrhag)|gastrointestinal (?:bleed|ha?emorrhag)", "ha?emophili|bleeding disorder|bleeding diathes", "active (?:pathological |major |internal )?bleeding",
  "intracranial (?:bleed|ha?emorrhag)|ha?emorrhagic stroke|cerebral ha?emorrhag", "\\bmaois?\\b|\\bmao inhibitor|monoamine oxidase inhibitor|\\blinezolid\\b", "epilep|seizure disorder", "urinary retention", "(?:bowel|intestinal|gastrointestinal|gi|mechanical) obstruction|\\bileus\\b", "toxic megacolon", "\\bg-?6-?pd\\b", "hyperkal(?:a)?emi", "hypokal(?:a)?emi", "hypercalc(?:a)?emi",
  "(?:long|prolonged) qtc?|qt prolong|torsade", "migraine with (?:focal )?aura|migraine with focal", "\\bdvt\\b|deep vein thromb|pulmonary embol|thromboembol|\\bvte\\b", "breast (?:cancer|carcinoma)", "\\banuri", "pre-?eclampsia|eclampsia|toxemia", "raised (?:icp|intracranial)|increased intracranial|elevated intracranial", "(?:severe |marked )?respiratory (?:depression|insufficiency)", "thyrotoxic|hyperthyroid", "addison|adrenal insufficiency", "\\bpde-?5\\b|sildenafil|tadalafil",
  "hypertrophic (?:obstructive )?cardiomyopathy|\\bhocm\\b", "aortic stenosis", "\\btamponade", "\\bdextrocardia|wolff|\\bwpw\\b", "malignant hyperthermia", "ulcerative colitis", "pancreatitis", "(?:aspirin|nsaid)[- ](?:exacerbated|sensitive|induced)|samter|asthma[^.?]{0,40}polyp|polyps?[^.?]{0,40}asthma", "(?:recent|acute) myocardial infarction", "\\bgout\\b", "sickle", "medullary thyroid|\\bmen ?-?2", "bladder cancer", "blood dyscrasia|bone marrow (?:depression|suppression)|agranulocyt", "coronary artery disease|isch(?:a)?emic heart|\\bangina\\b|\\bihd\\b", "uncontrolled hypertension|severe hypertension", "child(?:ren)? (?:under|below|younger than|less than|<) ?12 (?:years|yrs)", "(?:mechanical|prosthetic|metallic)[^.;,?]{0,25}valve", "dialysis|end[- ]stage renal|\\besrd\\b"
];
const CR = CONDITIONS.map((c) => new RegExp(c.replace(/\\\\/g, "\\"), "i"));
const NOT_ONE_FACT = /\bAND\b|\b(?:in combination with|when (?:combined|used) with|together with)\b|[Hh]ypersensitiv|[Aa]llerg/;   // needs two facts at once, or is an allergy the doctor would know
const NOT_A_STATE = /^(?:use (?:of|in)\b|primary treatment|body weight)|prophylaxis only|pregnan|lactat|breast-?feed|fet(?:us|al)|child-?bearing/i;   // pregnancy and breastfeeding have their own lines
const ALIAS = [["phenobarbitone", "phenobarbital"], ["pethidine", "meperidine"], ["methylergometrine", "methylergonovine"], ["suxamethonium", "succinylcholine"], ["frusemide", "furosemide"], ["adrenaline", "epinephrine"], ["noradrenaline", "norepinephrine"],
  ["paracetamol", "acetaminophen"], ["salbutamol", "albuterol"], ["lignocaine", "lidocaine"], ["glibenclamide", "glyburide"], ["rifampicin", "rifampin"], ["ciclosporin", "cyclosporine"], ["cephalexin", "cefalexin"], ["amoxycillin", "amoxicillin"], ["isoprenaline", "isoproterenol"],
  ["dicycloverine", "dicyclomine"], ["sodium valproate", "valproic acid"], ["glyceryl trinitrate", "nitroglycerin"]];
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
    const abs = ((g.contra && g.contra.absolute) || []).map((t) => String(t).replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim())
      .filter((t) => t && (!NOT_ONE_FACT.test(t) || /aspirin-exacerbated/i.test(t)) && !NOT_A_STATE.test(t)).map((t) => [t.slice(0, 200), CR.map((r, i) => (r.test(t) ? i : -1)).filter((i) => i >= 0)]).filter((x) => x[1].length);
    if (abs.length) row.c = abs;
    if (Object.keys(row).length) drugs[norm(g.generic)] = row;
  }
  // "dabigatran etexilate" was the only key, so "dabigatran" found nothing.
  for (const k of Object.keys(drugs)) { const b = k.replace(/ (?:bisulfate|etexilate|hydrobromide|disodium|decanoate)$/, ""); if (!drugs[b]) drugs[b] = drugs[k]; }
  for (const [a, b] of ALIAS) { if (drugs[a] && !drugs[b]) drugs[b] = drugs[a]; else if (drugs[b] && !drugs[a]) drugs[a] = drugs[b]; }
  return JSON.stringify({ source: "worker/data/gold (StewardMD monographs)", conditions: CONDITIONS.map((c) => c.replace(/\\\\/g, "\\")), drugs });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const j = build();
  if (process.argv.includes("--check")) { if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== j) { console.error("STALE: run node scripts/build-drug-cautions.mjs"); process.exit(1); } console.log("OK"); }
  else { writeFileSync(OUT, j); const d = Object.values(JSON.parse(j).drugs), c = (k) => d.filter((x) => x[k]).length; console.log("drugs", d.length, "pregnancy", c("p"), "breastfeeding", c("l"), "liver", c("h"), "with a named contraindication", c("c"), "bytes", j.length); }
}
