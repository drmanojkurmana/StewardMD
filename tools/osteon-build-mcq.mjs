#!/usr/bin/env node
// Ostéon question bank index. Dev-only, never shipped.
//
// The questions are the PrepNucleus orthopaedics bank (subject orthopaedics). They stay where they are, behind that bank's
// sign-in and free limit, and osteon-bank.js reads them through PrepNucleus. This tool writes only the topic list,
// osteon/decks/mcq/index.json: names in English and Hindi and the counts. No question text is copied.
//
// RUN: node tools/osteon-build-mcq.mjs   (again after the bank version in prep.js changes)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SUBJECT = "orthopaedics";
export const OUT = path.join(ROOT, "osteon", "decks", "mcq", "index.json");
export const bankVer = () => /VER = G\.SMD_PREP_BANK_VER \|\| "(v\d+)"/.exec(fs.readFileSync(path.join(ROOT, "prep.js"), "utf8"))[1];
export const source = () => JSON.parse(fs.readFileSync(path.join(ROOT, "prep", "bank", bankVer(), SUBJECT, "index.json"), "utf8"));

// Hindi topic names, ai_drafted. Disease and test names stay in the words used on the ward.
export const HI = {
  "ort-fracture-principles": "फ्रैक्चर: प्रकार, जुड़ना और इलाज के नियम",
  "ort-fracture-complications": "फ्रैक्चर की जटिलताएँ",
  "ort-nerve-injuries": "नसों की चोट",
  "ort-splints-implants": "Splint, traction, plaster और implant",
  "ort-shoulder-arm-injuries": "कंधे और बाँह की चोट",
  "ort-elbow-injuries": "कोहनी की चोट",
  "ort-forearm-wrist-injuries": "अग्रबाहु और कलाई की चोट",
  "ort-hand-injuries": "हाथ की चोट",
  "ort-pelvis-acetabulum": "Pelvis और acetabulum के फ्रैक्चर",
  "ort-hip-injuries": "कूल्हा: dislocation और फ्रैक्चर",
  "ort-femur-knee-injuries": "जाँघ और घुटने की चोट",
  "ort-leg-ankle-foot-injuries": "पैर, टखने और पंजे की चोट",
  "ort-spinal-injuries": "रीढ़ की चोट",
  "ort-tb-spine": "रीढ़ की TB",
  "ort-scoliosis-kyphosis": "रीढ़ का टेढ़ापन",
  "ort-low-back-pain": "Disc prolapse और कमर दर्द",
  "ort-osteomyelitis": "Osteomyelitis",
  "ort-septic-arthritis-joint-tb": "Septic arthritis और जोड़ों की TB",
  "ort-benign-bone-tumours": "Benign bone tumours",
  "ort-malignant-bone-tumours": "Malignant bone tumours और metastasis",
  "ort-ddh": "कूल्हे का जन्मजात dysplasia (DDH)",
  "ort-ctev": "Clubfoot और पैर की जन्मजात विकृति",
  "ort-perthes-scfe": "Perthes और slipped epiphysis",
  "ort-skeletal-dysplasia": "Skeletal dysplasia",
  "ort-neuromuscular": "Neuromuscular रोग",
  "ort-metabolic-bone": "Metabolic bone disease",
  "ort-osteonecrosis-osteochondritis": "Osteonecrosis और osteochondritis",
  "ort-arthritis": "Arthritis और joint replacement",
  "ort-shoulder-elbow-conditions": "कंधे और कोहनी के रोग",
  "ort-hand-wrist-conditions": "हाथ और कलाई के रोग",
  "ort-knee-foot-conditions": "घुटने और पंजे के रोग",
  "ort-amputation-gait": "Amputation, prosthesis और चाल",
  "ort-mixed": "मिला-जुला अभ्यास"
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
