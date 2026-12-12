import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

import {
  normalizeIngredientName,
  normalizeSingleStrength,
  normalizeDosageForm,
  buildNormParts,
  parseStewardComposition,
  matchNppaCeiling,
  matchCdscoApproval,
} from "../worker/src/public-drug-match.js";
import { generateSeedSql } from "../tools/public-drug-data/load_d1.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_PATH = path.join(__dirname, "..", "worker", "migrations", "0001_public_drug_data.sql");

function makeNppaCandidate({ generic, strength, form, price = 10, unit = "1 Tablet" }) {
  const n = buildNormParts({ generic, strength, form });
  return {
    generic_name: generic,
    strength,
    dosage_form: form,
    unit,
    ceiling_price: price,
    notification_date: "2026-03-25",
    so_number: "1575(E)",
    norm_generic: n.normGeneric,
    norm_strength: n.normStrength,
    norm_form: n.normForm,
    norm_key: n.normKey,
    source_url: "https://nppaipdms.gov.in/example",
  };
}

function makeCdscoCandidate({ generic, strength, form, year = 2025 }) {
  const n = buildNormParts({ generic, strength, form });
  return {
    composition: `${generic} ${strength} ${form}`.trim(),
    generic_name: generic,
    strength,
    dosage_form: form,
    approved: 1,
    approval_year: year,
    norm_generic: n.normGeneric,
    norm_strength: n.normStrength,
    norm_form: n.normForm,
    norm_key: n.normKey,
    source_url: "https://cdsco.gov.in/example.pdf",
  };
}

test("normalizer handles spelling synonyms, unit conversions, commas, and /1ml", () => {
  assert.equal(normalizeIngredientName("Amoxicillin IP"), "amoxycillin");
  assert.equal(normalizeIngredientName("Acetaminophen"), "paracetamol");
  assert.equal(normalizeIngredientName("Cholecalciferol"), "colecalciferol");
  assert.equal(normalizeSingleStrength("0.5 g"), "500mg");
  assert.equal(normalizeSingleStrength("500 mcg"), "0.5mg");
  assert.equal(normalizeSingleStrength("1,000 mg"), "1000mg");
  assert.equal(normalizeSingleStrength("10 mg / 1 ml"), "10mg/ml");
  assert.equal(normalizeDosageForm("Film-Coated Tablets"), "tablet");
  assert.equal(normalizeDosageForm("Tablet SR"), "sustained release tablet");
  assert.equal(normalizeDosageForm("Tablet DT"), "dispersible tablet");
});

test("exact matcher matches canonicalized single, combo, reversed-order, and slash-combo strengths", () => {
  const nppaRows = [
    makeNppaCandidate({ generic: "AMOXICILLIN (A) + CLAVULANIC ACID (B)", strength: "500 MG (A) + 125 MG (B)", form: "Film Coated Tablet", price: 18.74 }),
    makeNppaCandidate({ generic: "PIPERACILLIN + TAZOBACTAM", strength: "4000/500 MG", form: "INJECTION", price: 409, unit: "Each Vial" }),
    makeNppaCandidate({ generic: "FORMOTERAL + BUDESONIDE", strength: "6/400 MCG", form: "INHALER", price: 7.12, unit: "Per Dose" }),
    makeNppaCandidate({ generic: "Propofol", strength: "10 mg / 1 ml", form: "Injection", price: 8.02, unit: "1 ML" }),
  ];

  // Reversed ingredient order + spelling synonym
  const amoxMatch = matchNppaCeiling(
    { composition: "Potassium Clavulanate (125mg) + Amoxicillin (500mg)", form: "Tablet" },
    nppaRows
  );
  assert.equal(amoxMatch?.ceiling_price, 18.74);

  // Unit conversion (4gm -> 4000mg) + slash NPPA combo
  const pipMatch = matchNppaCeiling(
    { composition: "Piperacillin (4gm) + Tazobactum (500mg)", form: "Injection" },
    nppaRows
  );
  assert.equal(pipMatch?.ceiling_price, 409);

  // Reversed order + mcg/mg conversion + NPPA typo "Formoteral"
  const budMatch = matchNppaCeiling(
    { composition: "Budesonide (400mcg) + Formoterol (6mcg)", form: "Inhaler" },
    nppaRows
  );
  assert.equal(budMatch?.ceiling_price, 7.12);

  // /1ml == /ml
  const propMatch = matchNppaCeiling(
    { composition: "Propofol (10mg/ml)", form: "Injection" },
    nppaRows
  );
  assert.equal(propMatch?.ceiling_price, 8.02);
});

test("exact matcher refuses near-misses on strength (both NPPA and CDSCO)", () => {
  const nppa = [makeNppaCandidate({ generic: "Paracetamol", strength: "500 mg", form: "Tablet", price: 0.99 })];
  const cdsco = [makeCdscoCandidate({ generic: "Brexpiprazole", strength: "2 mg", form: "Tablet", year: 2026 })];
  const comboNppa = [makeNppaCandidate({ generic: "Amoxycillin + Clavulanic Acid", strength: "500mg + 125mg", form: "Tablet", price: 18.74 })];

  assert.equal(matchNppaCeiling({ composition: "Paracetamol (650mg)", form: "Tablet" }, nppa), null);
  assert.equal(matchNppaCeiling({ composition: "Paracetamol (5000mg)", form: "Tablet" }, nppa), null);
  assert.equal(matchCdscoApproval({ composition: "Brexpiprazole (4mg)", form: "Tablet" }, cdsco), null);
  // Swapped combo strengths must refuse
  assert.equal(matchNppaCeiling({ composition: "Amoxycillin (125mg) + Clavulanic Acid (500mg)", form: "Tablet" }, comboNppa), null);
});

test("exact matcher refuses salt and ingredient count mismatches", () => {
  const nppa = [
    makeNppaCandidate({ generic: "Metoprolol Succinate", strength: "50mg", form: "Tablet", price: 5.5 }),
    makeNppaCandidate({ generic: "Diclofenac Sodium", strength: "50mg", form: "Tablet", price: 2.1 }),
    makeNppaCandidate({ generic: "Amoxycillin", strength: "500mg", form: "Capsule", price: 7.54 }),
  ];
  const cdsco = [
    makeCdscoCandidate({ generic: "Diclofenac Potassium", strength: "50mg", form: "Tablet", year: 2001 }),
    makeCdscoCandidate({ generic: "Dapagliflozin + Linagliptin", strength: "5mg + 2.5mg", form: "Tablet", year: 2024 }),
  ];

  // Different salts of same base molecule must refuse
  assert.equal(matchNppaCeiling({ composition: "Metoprolol Tartrate (50mg)", form: "Tablet" }, nppa), null);
  assert.equal(matchNppaCeiling({ composition: "Metoprolol (50mg)", form: "Tablet" }, nppa), null);
  assert.equal(matchNppaCeiling({ composition: "Diclofenac Potassium (50mg)", form: "Tablet" }, nppa), null);
  assert.equal(matchCdscoApproval({ composition: "Diclofenac Sodium (50mg)", form: "Tablet" }, cdsco), null);

  // Single vs combo ingredient mismatch must refuse
  assert.equal(matchNppaCeiling({ composition: "Amoxycillin (500mg) + Clavulanic Acid (125mg)", form: "Capsule" }, nppa), null);
  assert.equal(matchCdscoApproval({ composition: "Dapagliflozin (5mg)", form: "Tablet" }, cdsco), null);
  assert.equal(matchCdscoApproval({ composition: "Dapagliflozin (5mg) + Linagliptin (2.5mg) + Metformin (500mg)", form: "Tablet" }, cdsco), null);
});

test("exact matcher refuses dosage form and release-form near-misses", () => {
  const nppa = [
    makeNppaCandidate({ generic: "Metformin", strength: "500mg", form: "Tablet", price: 2.07 }),
    makeNppaCandidate({ generic: "Ceftriaxone", strength: "1000mg", form: "Powder for Injection", price: 59.8 }),
    makeNppaCandidate({ generic: "Amoxycillin", strength: "500mg", form: "Capsule", price: 7.54 }),
  ];
  const cdsco = [
    makeCdscoCandidate({ generic: "Letermovir", strength: "240mg", form: "Tablet", year: 2025 }),
  ];

  // Different dosage forms
  assert.equal(matchNppaCeiling({ composition: "Amoxycillin (500mg)", form: "Tablet" }, nppa), null);
  assert.equal(matchNppaCeiling({ composition: "Ceftriaxone (1000mg)", form: "Injection" }, nppa), null);
  assert.equal(matchCdscoApproval({ composition: "Letermovir (240mg)", form: "Injection" }, cdsco), null);

  // Release-form variants must NOT match plain Tablet
  for (const relForm of [
    "Tablet SR",
    "Sustained Release Tablet",
    "Tablet ER",
    "Extended Release Tablet",
    "Tablet XL",
    "Tablet MR",
    "Modified Release Tablet",
    "Tablet CR",
    "Tablet DR",
    "Dispersible Tablet",
    "Tablet DT",
    "Chewable Tablet",
    "Enteric Coated Tablet",
  ]) {
    assert.equal(
      matchNppaCeiling({ composition: "Metformin (500mg)", form: relForm }, nppa),
      null,
      `must refuse release/special form: ${relForm}`
    );
  }
  // Inline SR qualifier in composition must also refuse plain Tablet
  assert.equal(matchNppaCeiling({ composition: "Metformin SR (500mg)", form: "Tablet" }, nppa), null);
});

test("exact matcher refuses missing strength or missing form (both NPPA and CDSCO)", () => {
  const nppa = [
    makeNppaCandidate({ generic: "Amoxycillin", strength: "500mg", form: "Capsule", price: 7.54 }),
    makeNppaCandidate({ generic: "Condom", strength: "", form: "Condom", price: 11.65 }),
  ];
  const cdsco = [
    makeCdscoCandidate({ generic: "Brexpiprazole", strength: "2mg", form: "Tablet", year: 2026 }),
    makeCdscoCandidate({ generic: "Brexpiprazole Bulk", strength: "", form: "", year: 2026 }),
  ];

  // Missing strength in query
  assert.equal(matchNppaCeiling({ composition: "Amoxycillin", form: "Capsule" }, nppa), null);
  assert.equal(matchCdscoApproval({ composition: "Brexpiprazole", form: "Tablet" }, cdsco), null);
  assert.equal(matchCdscoApproval({ composition: "Brexpiprazole", form: "" }, cdsco), null);

  // Partial strength in combo query
  assert.equal(
    matchNppaCeiling({ composition: "Amoxycillin (500mg) + Clavulanic Acid", form: "Tablet" }, nppa),
    null
  );

  // Missing form in query
  assert.equal(matchNppaCeiling({ composition: "Amoxycillin (500mg)", form: "" }, nppa), null);
  assert.equal(matchCdscoApproval({ composition: "Brexpiprazole (2mg)", form: "" }, cdsco), null);

  // Missing strength on candidate
  assert.equal(matchNppaCeiling({ composition: "Condom", form: "Condom" }, nppa), null);
  assert.equal(matchCdscoApproval({ composition: "Brexpiprazole (2mg)", form: "Tablet" }, [cdsco[1]]), null);

  // Empty/null query
  assert.deepEqual(parseStewardComposition("", ""), { normGeneric: "", normStrength: "", normForm: "", normKey: "||" });
  assert.equal(matchNppaCeiling({ composition: "", form: "" }, nppa), null);
  assert.equal(matchCdscoApproval({ composition: "", form: "" }, cdsco), null);
});

test("load_d1.mjs generates valid idempotent SQL and executes cleanly in SQLite", () => {
  const { sql, nppaCount, cdscoCount } = generateSeedSql({
    nppaRecords: [
      {
        generic_name: "AMOXICILLIN (A) + CLAVULANIC ACID (B)",
        strength: "500 MG (A) + 125 MG (B)",
        dosage_form: "TABLET",
        unit: "1 Tablet",
        ceiling_price: 18.74,
        notification_date: "2026-03-25",
        so_number: "1575(E)",
        nlem_version: "2022",
        source_url: "https://nppaipdms.gov.in/example",
        fetched_at: "2026-12-12T12:00:00Z",
      },
      // Duplicate row should be deduped
      {
        generic_name: "AMOXICILLIN (A) + CLAVULANIC ACID (B)",
        strength: "500 MG (A) + 125 MG (B)",
        dosage_form: "TABLET",
        unit: "1 Tablet",
        ceiling_price: 18.74,
        notification_date: "2026-03-25",
        so_number: "1575(E)",
        nlem_version: "2022",
        source_url: "https://nppaipdms.gov.in/example",
        fetched_at: "2026-12-12T12:00:00Z",
      },
    ],
    cdscoRecords: [
      {
        composition: "Brexpiprazole 2mg Tablet's",
        generic_name: "Brexpiprazole",
        strength: "2mg",
        dosage_form: "tablet",
        approval_type: "new_drug",
        approved: 1,
        approval_date: "2026-02-16",
        approval_year: 2026,
        indication: "Treatment of schizophrenia",
        source_url: "https://cdsco.gov.in/2026.pdf",
        source_title: "List of New Drugs 2026",
        fetched_at: "2026-12-12T12:00:00Z",
      },
    ],
  });

  assert.equal(nppaCount, 1);
  assert.equal(cdscoCount, 1);
  assert.ok(!/\bBEGIN\b|\bCOMMIT\b/i.test(sql), "D1 seed SQL must not contain BEGIN/COMMIT");

  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(MIGRATION_PATH, "utf8"));
  db.exec(sql);
  // Re-run seed to verify idempotency (DELETE + INSERT)
  db.exec(sql);

  const nRow = db.prepare("SELECT * FROM drug_nppa_ceiling").get();
  assert.equal(nRow.norm_key, "amoxycillin + clavulanic acid|500mg + 125mg|tablet");
  assert.equal(nRow.ceiling_price, 18.74);

  const cRow = db.prepare("SELECT * FROM drug_cdsco_approval").get();
  assert.equal(cRow.norm_key, "brexpiprazole|2mg|tablet");
  assert.equal(cRow.approval_year, 2026);
});
