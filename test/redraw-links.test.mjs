/* test/redraw-links.test.mjs — CliniX & PrepNucleus redrawn figure links (tools/build-redraw-links.mjs,
 * kb/imglib/redraw-figures-links.json, prep-lessons.js assignRedrawSteps, flag-off & ES5 checks). */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  norm,
  stemWord,
  words,
  compatSystemsFor,
  compatForKbSystem,
  inferSubjectFromKey,
  buildMatcher,
} from "../tools/build-redraw-links.mjs";

const require = createRequire(import.meta.url);
const PREP_LESSONS_PURE = require("../prep-lessons.js");

test("build-redraw-links: norm, stemWord and words preserve -is/-us/-os and normalise UK/US spelling", () => {
  assert.equal(norm("Paediatric Anaemia & Oedema"), "pediatric anemia edema");
  assert.equal(norm("Gynaecology: Caesarean Tumour"), "gynecology cesarean tumor");
  assert.equal(stemWord("sepsis"), "sepsis");
  assert.equal(stemWord("plexus"), "plexus");
  assert.equal(stemWord("fractures"), "fracture");
  assert.equal(stemWord("arteries"), "artery");
  assert.deepEqual(words("Coronary arteries & sepsis"), ["coronary", "artery", "sepsis"]);
});

test("build-redraw-links: compatSystemsFor and inferSubjectFromKey map subjects accurately", () => {
  const resp = compatSystemsFor("pulmonology");
  assert.ok(resp && resp.has("Respiratory") && !resp.has("Obstetrics and Gynaecology"));
  const obg = compatSystemsFor("plab-obstetrics-gynaecology");
  assert.ok(obg && obg.has("Obstetrics and Gynaecology"));
  assert.equal(compatSystemsFor("medicine"), null);
  assert.equal(compatSystemsFor("adult-health-medicine"), null);

  assert.equal(inferSubjectFromKey("med-acs"), "medicine");
  assert.equal(inferSubjectFromKey("sur-breast-cancer"), "surgery");
  assert.equal(inferSubjectFromKey("oph-glaucoma"), "ophthalmology");
  assert.equal(inferSubjectFromKey("ana-axilla-plexus"), "anatomy");
  assert.equal(inferSubjectFromKey("unknown-topic"), "");

  assert.ok(compatForKbSystem("Paediatrics").has("Paediatrics"));
  assert.ok(compatForKbSystem("Obstetrics").has("Obstetrics and Gynaecology"));
  assert.ok(compatForKbSystem("Ophthalmology").has("Eye"));
  assert.ok(compatForKbSystem("Orthopaedics").has("Orthopaedics and Rheumatology"));
  assert.ok(compatForKbSystem("Dermatology").has("Dermatology"));
  assert.equal(compatForKbSystem("Internal Medicine"), null);

  const neoHint = compatSystemsFor(new Set(["Paediatrics"]));
  assert.ok(neoHint && neoHint.has("Paediatrics") && neoHint.size === 1);
});

test("build-redraw-links: buildMatcher enforces tag specificity, system compatibility, population guards and max-2 cap", () => {
  const sample = [
    {
      id: "rdf-acs-1",
      title: "Acute Coronary Syndrome Evaluation and Management Algorithm",
      system: "Cardiology",
      tags: ["acute coronary syndrome", "stemi", "nstemi", "ecg", "troponin", "antiplatelet"],
    },
    {
      id: "rdf-acs-2",
      title: "Acute Coronary Syndrome Evaluation and Management Algorithm",
      system: "Cardiology",
      tags: ["acute coronary syndrome", "stemi", "unstable angina", "chest pain", "pci", "aspirin"],
    },
    {
      id: "rdf-acs-3",
      title: "ECG Localization in Acute Coronary Syndrome",
      system: "Cardiology",
      tags: ["acute coronary syndrome", "anterior wall mi", "inferior wall mi", "st elevation", "coronary artery", "leads"],
    },
    {
      id: "rdf-preg-asthma",
      title: "Management of Asthma in Pregnancy",
      system: "Obstetrics and Gynaecology",
      tags: ["asthma", "pregnancy", "bronchodilator", "inhaled corticosteroid", "obstetrics", "dyspnea"],
    },
    {
      id: "rdf-testis-1",
      title: "Testicular Torsion Anatomy and Doppler Findings",
      system: "Surgery",
      tags: ["testicular torsion", "scrotal pain", "male", "spermatic cord", "doppler", "urology"],
    },
    {
      id: "rdf-generic-only",
      title: "Approach to Fever",
      system: "Medicine",
      tags: ["fever", "infection", "pain", "edema", "shock", "anemia"],
    },
  ];
  const { matchTarget } = buildMatcher(sample);

  // Max-2 cap + deduplicates identical titles (rdf-acs-1 and rdf-acs-2 share title, so rdf-acs-3 takes 2nd slot)
  const acsHits = matchTarget(["Acute Coronary Syndrome"], "cardiology", 2);
  assert.equal(acsHits.length, 2);
  assert.equal(acsHits[0], "rdf-acs-1");
  assert.equal(acsHits[1], "rdf-acs-3");

  // Pregnancy figure must not attach to a non-pregnancy adult asthma target
  assert.deepEqual(matchTarget(["Bronchial Asthma"], "respiratory", 2), []);
  // Generic single-word tags alone ("fever") must not attach
  assert.deepEqual(matchTarget(["Fever"], "medicine", 2), []);
  // Male anatomy figure must not attach to female/pelvic gynaecology topic
  assert.deepEqual(matchTarget(["Female pelvic pain"], "obgyn", 2), []);
});

test("redraw-figures-links.json: schema, counts, no provenance leak, no em/en dashes, valid targets", () => {
  const links = JSON.parse(readFileSync(new URL("../kb/imglib/redraw-figures-links.json", import.meta.url), "utf8"));
  assert.equal(links.v, 1);
  assert.equal(links.origin, "StewardMD redrawn figure");

  const figIds = Object.keys(links.figures);
  const buckets = [
    "clinix", "clinixSkills", "clinixStations",
    "lessons", "modules", "atlases",
    "kb", "protocols",
    "narke", "tokos", "ophthalmos", "neo",
  ];

  assert.equal(links.counts.figures, figIds.length);
  for (const b of buckets) {
    assert.ok(links[b] && typeof links[b] === "object", `missing bucket ${b}`);
    assert.equal(links.counts[b], Object.keys(links[b]).length, `counts.${b} mismatch`);
    assert.ok(Object.keys(links[b]).length > 0, `expected non-empty bucket ${b}`);
  }
  assert.ok(figIds.length >= 500, `expected >= 500 linked figures, got ${figIds.length}`);
  assert.ok(Object.keys(links.clinix).length >= 30);
  assert.ok(Object.keys(links.clinixSkills).length >= 50);
  assert.ok(Object.keys(links.clinixStations).length >= 20);
  assert.ok(Object.keys(links.lessons).length >= 800);
  assert.ok(Object.keys(links.modules).length >= 400);
  assert.ok(Object.keys(links.kb).length >= 500);
  assert.ok(Object.keys(links.protocols).length >= 40);
  assert.ok(Object.keys(links.atlases).length >= 10);

  const referenced = new Set();
  for (const b of buckets) {
    for (const [k, ids] of Object.entries(links[b])) {
      assert.ok(Array.isArray(ids) && ids.length >= 1 && ids.length <= 2, `${b}.${k}: expected 1..2 ids`);
      for (const id of ids) {
        assert.ok(links.figures[id], `missing figure ${id} referenced by ${b}.${k}`);
        referenced.add(id);
      }
    }
  }
  assert.equal(referenced.size, figIds.length, "no orphan figures in dictionary");

  for (const [id, fig] of Object.entries(links.figures)) {
    assert.equal(fig.id, id);
    assert.match(fig.s, /^\/api\/prep\/bank\/figs-redraw\/[a-z0-9-]+\/[a-z0-9_-]+\.webp$/);
    assert.ok(fig.t && fig.c && Array.isArray(fig.tg) && fig.tg.length >= 6);
    assert.equal("provenance" in fig, false, `${id} must not expose provenance`);
    assert.equal("book" in fig, false, `${id} must not expose book`);
    assert.equal("page" in fig, false, `${id} must not expose page`);
    const text = [fig.t, fig.c, fig.a, ...(fig.tg || [])].join(" ");
    assert.equal(/[\u2013\u2014]/.test(text), false, `${id} has em/en dash`);
  }

  // Spot-check real linked targets used in the app
  assert.ok(links.lessons["med-acs"] && links.lessons["med-acs"].length >= 1);
  assert.ok(links.clinix["copd"] && links.clinix["copd"].length >= 1);
  assert.ok(links.clinixSkills["skill.approach.hygiene"] && links.clinixSkills["skill.approach.hygiene"].length >= 1);
  assert.ok(links.clinixStations["osce.rhd.history"] && links.clinixStations["osce.rhd.history"].length >= 1);
  assert.ok(links.modules["med-acs"] && links.modules["med-acs"].length >= 1);
  assert.ok(links.atlases["ecg"] && links.atlases["ecg"].length >= 1);
  assert.ok(links.kb["COPD_EXACERBATION"] && links.kb["COPD_EXACERBATION"].length >= 1);
  assert.ok(links.protocols["acute-compartment-syndrome"] && links.protocols["acute-compartment-syndrome"].length >= 1);
  assert.ok(links.neo["bili"] && links.neo["bili"].length >= 1);
});

test("prep-lessons assignRedrawSteps: places up to 2 figures on best-matching non-image steps", () => {
  const { assignRedrawSteps } = PREP_LESSONS_PURE;
  const steps = [
    { tx: "Overview with an existing picture.", vis: { kind: "image", src: "a.webp", alt: "A" } },
    { tx: "Troponin and **ECG** criteria confirm acute coronary syndrome.", say: "Check ST elevation on ECG." },
    { tx: "Dual antiplatelet therapy and heparin anticoagulation." },
  ];
  const figs = [
    { id: "f1", t: "Acute Coronary Syndrome ECG Algorithm", tg: ["ecg", "troponin", "stemi"] },
    { id: "f2", t: "Antiplatelet Therapy in ACS", tg: ["antiplatelet", "heparin"] },
    { id: "f3", t: "Third Figure Should Be Ignored", tg: ["overview"] },
  ];
  const res = assignRedrawSteps(steps, figs);
  assert.equal(res.all.length, 2, "capped at 2 figures");
  assert.equal(res.byStep[1][0].id, "f1", "matched step 1 by ECG/troponin");
  assert.equal(res.byStep[2][0].id, "f2", "matched step 2 by antiplatelet/heparin");
  assert.equal(res.byStep[0], undefined, "avoided step with existing image");
  assert.deepEqual(assignRedrawSteps([], figs), { byStep: {}, all: [] });
  assert.deepEqual(assignRedrawSteps(steps, []), { byStep: {}, all: [] });
});

test("client integration files stay ES5-clean (no let/const/arrow/class/template literals)", () => {
  const files = [
    "../image-library.js",
    "../lazy-boot.js",
    "../reasoning.js",
    "../kb-protocols.js",
    "../clinix.js",
    "../clinix-screens.js",
    "../prep-loader.js",
    "../prep.js",
    "../prep-lessons.js",
    "../prep-flash.js",
    "../prep-imglearn.js",
    "../specialty-learn.js",
    "../specialty-bank.js",
    "../narke-loader.js",
    "../tokos-loader.js",
    "../ophthalmos-learn.js",
    "../ophthalmos-notes.js",
    "../ophthalmos-mcq.js",
    "../neo-flags.js",
    "../neo-hub.js",
    "../neo-bili.js",
    "../neo-scores.js",
    "../neo-growth.js",
    "../kb/ai/maik-figs.js",
  ];
  for (const rel of files) {
    const raw = readFileSync(new URL(rel, import.meta.url), "utf8");
    const stripped = raw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:\\])\/\/.*$/gm, "$1")
      .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');
    assert.equal(/(?:^|[;{(\n,])\s*(?:let|const|class)\s+[A-Za-z_$]/.test(stripped), false, `${rel} contains let/const/class`);
    assert.equal(/=>|`/.test(stripped), false, `${rel} contains arrow function or template literal`);
  }
});
