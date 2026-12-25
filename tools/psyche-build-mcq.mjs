#!/usr/bin/env node
// Psychē question bank index. Dev-only, never shipped.
//
// The questions are the PrepNucleus psychiatry bank (subject psychiatry). They stay where they are, behind that bank's
// sign-in and free limit, and psyche-bank.js reads them through PrepNucleus. This tool writes only the topic list,
// psyche/decks/mcq/index.json: names in English and Hindi and the counts. No question text is copied.
//
// RUN: node tools/psyche-build-mcq.mjs   (again after the bank version in prep.js changes)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SUBJECT = "psychiatry";
export const OUT = path.join(ROOT, "psyche", "decks", "mcq", "index.json");
export const bankVer = () => /VER = G\.SMD_PREP_BANK_VER \|\| "(v\d+)"/.exec(fs.readFileSync(path.join(ROOT, "prep.js"), "utf8"))[1];
export const source = () => JSON.parse(fs.readFileSync(path.join(ROOT, "prep", "bank", bankVer(), SUBJECT, "index.json"), "utf8"));

// Hindi topic names, ai_drafted. Disease and test names stay in the words used on the ward.
export const HI = {
  "psy-classification-mse": "वर्गीकरण और mental state examination", "psy-psychopathology": "Psychopathology", "psy-neurobiology": "मानसिक बीमारियों की neurobiology",
  "psy-psychology-theories": "मनोविज्ञान के सिद्धांत और defence mechanisms", "psy-psychological-tests": "मनोवैज्ञानिक टेस्ट", "psy-schizophrenia": "Schizophrenia",
  "psy-other-psychoses": "दूसरे psychotic विकार", "psy-depression": "Depression", "psy-bipolar": "Bipolar और उससे जुड़े विकार", "psy-suicide": "आत्महत्या और self-harm",
  "psy-anxiety": "Anxiety विकार", "psy-ocd": "OCD और उससे जुड़े विकार", "psy-stress-trauma": "सदमे और तनाव से जुड़े विकार", "psy-dissociative-somatic": "Dissociative और somatic symptom विकार",
  "psy-alcohol": "शराब की लत", "psy-opioids": "Opioid की लत", "psy-other-substances": "Cannabis, stimulants, nicotine और दूसरे नशे", "psy-delirium": "Delirium", "psy-dementia": "Dementia",
  "psy-personality": "Personality disorders", "psy-sleep": "नींद के विकार", "psy-sexual-gender": "यौन समस्याएँ, paraphilias और gender dysphoria", "psy-eating": "खाने से जुड़े विकार",
  "psy-neurodevelopmental": "Neurodevelopmental विकार", "psy-child-behavioural": "बच्चों के व्यवहार और भावना के विकार", "psy-antipsychotics": "Antipsychotic दवाएँ",
  "psy-antidepressants-mood-stabilisers": "Antidepressants और mood stabilisers", "psy-anxiolytics-hypnotics": "घबराहट और नींद की दवाएँ", "psy-ect-neuromodulation": "ECT और neuromodulation",
  "psy-psychotherapy": "Psychotherapy और behaviour therapy", "psy-legal-community": "मानसिक स्वास्थ्य क़ानून और community psychiatry", "psy-special-populations": "प्रसव के आसपास, बुज़ुर्ग और culture-bound स्थितियाँ", "psy-mixed": "मिला-जुला अभ्यास"
};

export function build(src, ver) {
  return {
    id: "mcq", v: 1, review: "ai_drafted", source: "prepnucleus", bank: ver + "/" + SUBJECT,
    licence: src.licence, citation: src.citation, modifications: src.modifications,
    counts: { total: src.counts.total, d1: src.counts.d1, d2: src.counts.d2, d3: src.counts.d3 },
    topics: src.topics.filter((t) => t.group !== "xlist").map((t) => { // a cross-subject list repeats questions counted elsewhere
      if (!HI[t.id]) throw new Error("no Hindi name for " + t.id);
      return { id: t.id, title: { en: t.title.en, hi: HI[t.id] }, group: t.group, count: t.count, file: `mcq/${t.id}.json` };
    }),
    flagLegend: src.flagLegend,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ix = build(source(), bankVer());
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(ix));
  console.log(`${ix.topics.length} topics, ${ix.counts.total} questions (${ix.bank}) -> ${path.relative(ROOT, OUT)}`);
}
