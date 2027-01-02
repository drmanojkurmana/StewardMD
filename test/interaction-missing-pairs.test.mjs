// 31 of 78 textbook dangerous pairs raised nothing in the checker (2026-12-25): the rule was missing, the combination was written with "/",
// or the name was the Indian or British one. The new rules are drafts, so they are read from the curated file, not the shipped table.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const at = (f) => new URL("../" + f, import.meta.url);
globalThis.window = {};
new Function(fs.readFileSync(at("interaction-rules.js"), "utf8"))();
const R = window.INTERACTION_RULES, have = new Set(R.rules.map((r) => r.id));
const curated = JSON.parse(fs.readFileSync(at("scripts/interactions/curated/mechanism_rules.json"), "utf8")).rules;
R.rules = R.rules.concat(curated.filter((r) => !have.has(r.id)));
new Function(fs.readFileSync(at("interactions.js"), "utf8"))();
const worst = (a, b) => { const r = window.INTERACTIONS.checkInteractions([{ generic: a }, { generic: b }]); return ["critical", "major", "moderate", "minor"].find((k) => (r[k] || []).length) || "nothing"; };

test("contraindicated pairs are critical", () => {
  for (const [a, b] of [["Sacubitril / Valsartan", "Ramipril"], ["Enalapril", "Sacubitril + Valsartan"], ["Riociguat", "Sildenafil"], ["Riociguat", "Isosorbide dinitrate"], ["Pethidine", "Selegiline"], ["Pethidine", "Linezolid"],
    ["Ergotamine", "Clarithromycin"], ["Ergotamine", "Sumatriptan"], ["Ivabradine", "Ketoconazole"], ["Voriconazole", "Rifampicin"], ["Disulfiram", "Metronidazole"], ["Bupropion", "Selegiline"], ["Eplerenone", "Clarithromycin"]])
    assert.equal(worst(a, b), "critical", a + " with " + b);
});
test("major pairs are at least major, in Indian names", () => {
  for (const [a, b] of [["Meropenem", "Sodium valproate"], ["Imipenem", "Valproate"], ["Mercaptopurine", "Allopurinol"], ["Methylene blue", "Fluoxetine"], ["Apixaban", "Rifampicin"], ["Dabigatran etexilate", "Rifampicin"], ["Midazolam", "Clarithromycin"],
    ["Fentanyl", "Clarithromycin"], ["Levonorgestrel + Ethinylestradiol", "Rifampicin"], ["Bedaquiline", "Rifampicin"], ["Ticagrelor", "Clarithromycin"], ["Clozapine", "Carbamazepine"], ["Nevirapine", "Rifampicin"], ["Ivabradine", "Diltiazem"]])
    assert.match(worst(a, b), /critical|major/, a + " with " + b);
});
test("the new split and names raise no false alert", () => {
  for (const [a, b] of [["Sacubitril / Valsartan", "Bisoprolol"], ["Sacubitril / Valsartan", "Paracetamol"], ["Rifampicin", "Paracetamol"], ["Meropenem", "Paracetamol"], ["Sodium valproate", "Amoxicillin"]]) assert.doesNotMatch(worst(a, b), /critical|major/, a + " with " + b);
  assert.equal(worst("Salbutamol 5 mg/ml", "Paracetamol"), "nothing");
});
test("every draft rule names its label and waits for sign-off", () => {
  const signed = Object.fromEntries(JSON.parse(fs.readFileSync(at("scripts/interactions/curated/signoff.json"), "utf8")).signed.map((x) => [x.id, x.status]));
  for (const r of curated.filter((x) => x.reviewDate === "2026-12-25")) { assert.match(r.sourceUrl, /^https:\/\/dailymed\.nlm\.nih\.gov\//, r.id); assert.ok(signed[r.id], r.id); }
});
