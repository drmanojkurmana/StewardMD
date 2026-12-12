import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const SCHEMA_SQL = fs.readFileSync(path.join(ROOT, "worker", "schema.sql"), "utf8");
const MIGRATION_SQL = fs.readFileSync(path.join(ROOT, "worker", "migrations", "0001_public_drug_data.sql"), "utf8");
const WORKER_SRC = fs.readFileSync(path.join(ROOT, "worker", "src", "index.js"), "utf8");

// Mock auth.js so `jose` is not required when running unit tests outside worker/node_modules (e.g. CI).
mock.module("../worker/src/auth.js", {
  namedExports: {
    verifyFirebaseToken: async () => ({ uid: "test-uid", email: "doc@test.in", pro: true }),
    requirePro: async () => ({ uid: "test-uid", email: "doc@test.in", pro: true }),
  },
});

globalThis.caches = {
  default: {
    match: async () => null,
    put: async () => {},
  },
};

const { default: worker } = await import("../worker/src/index.js?public-drug-worker");

function makeD1Adapter(sqliteDb) {
  return {
    prepare(sql) {
      let params = [];
      const stmt = sqliteDb.prepare(sql);
      const bound = {
        bind(...args) {
          params = args;
          return bound;
        },
        async all() {
          return { results: stmt.all(...params) };
        },
        async first() {
          return stmt.get(...params) || null;
        },
      };
      return bound;
    },
  };
}

function seedBaseDrugs(db) {
  db.exec(SCHEMA_SQL);
  const ins = db.prepare(
    `INSERT INTO drugs (brand, composition, class, chem_class, action_class, manufacturer, form, pack, mrp, uses, side_effects, habit_forming, discontinued)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  // 1. Exact NPPA + CDSCO match
  ins.run("Augmentin 625 Duo", "Amoxycillin (500mg) + Clavulanic Acid (125mg)", "Anti-Infectives", "Penicillins", "Beta-lactamase inhibitor combo", "GSK", "Tablet", "10 Tablets", 223.0, "Bacterial infections", "Nausea", "No", 0);
  ins.run("Moxikind-CV 625", "Amoxycillin (500mg) + Clavulanic Acid (125mg)", "Anti-Infectives", "Penicillins", "Beta-lactamase inhibitor combo", "Mankind", "Film Coated Tablet", "10 Tablets", 190.0, "Bacterial infections", "Nausea", "No", 0);
  // 2. Unit conversion + slash NPPA combo + spelling synonym
  ins.run("Tazact 4.5gm", "Piperacillin (4gm) + Tazobactum (500mg)", "Anti-Infectives", "Penicillins", "Beta-lactamase inhibitor combo", "Cipla", "Injection", "1 Vial", 450.0, "Severe infections", "Rash", "No", 0);
  // 3. Strength near-miss (650mg vs NPPA 500mg)
  ins.run("Dolo 650", "Paracetamol (650mg)", "Analgesic", "Anilide", "Antipyretic", "Micro Labs", "Tablet", "15 Tablets", 33.0, "Fever", "Rare", "No", 0);
  // 4. Release-form mismatch (Tablet SR vs NPPA Tablet)
  ins.run("Glycomet-SR 500", "Metformin (500mg)", "Anti-Diabetic", "Biguanide", "Insulin sensitizer", "USV", "Tablet SR", "20 Tablets", 42.0, "Type 2 DM", "GI upset", "No", 0);
  // 5. Ambiguous forms in drugs (Tablet + Capsule under same composition string)
  ins.run("Novamox 500 Cap", "Amoxycillin (500mg)", "Anti-Infectives", "Penicillins", "Aminopenicillin", "Cipla", "Capsule", "15 Capsules", 95.0, "Bacterial infections", "Diarrhea", "No", 0);
  ins.run("Amoxil 500 Tab", "Amoxycillin (500mg)", "Anti-Infectives", "Penicillins", "Aminopenicillin", "Abbott", "Tablet", "10 Tablets", 80.0, "Bacterial infections", "Diarrhea", "No", 0);
  // 6. Bare composition without strength
  ins.run("Bare Amox", "Amoxycillin", "Anti-Infectives", "Penicillins", "Aminopenicillin", "Generic", "Capsule", "10 Capsules", 50.0, "Bacterial infections", "Diarrhea", "No", 0);
}

function seedPublicTables(db) {
  db.exec(MIGRATION_SQL);
  const insNppa = db.prepare(
    `INSERT INTO drug_nppa_ceiling
      (generic_name, strength, dosage_form, unit, ceiling_price, notification_date, so_number, nlem_version, norm_generic, norm_strength, norm_form, norm_key, source_url, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insNppa.run(
    "AMOXICILLIN (A) + CLAVULANIC ACID (B)", "500 MG (A) + 125 MG (B)", "TABLET",
    "1 Tablet", 18.74, "2026-03-25", "1575(E)", "2022",
    "amoxycillin + clavulanic acid", "500mg + 125mg", "tablet",
    "amoxycillin + clavulanic acid|500mg + 125mg|tablet",
    "https://nppaipdms.gov.in/compendium", "2026-12-12T12:00:00Z"
  );
  insNppa.run(
    "PIPERACILLIN + TAZOBACTAM", "4000/500 MG", "INJECTION",
    "Per Dual chamber bag with special feature", 470.34, "2026-03-25", "1584(E)", "special",
    "piperacillin + tazobactam", "4000mg + 500mg", "injection",
    "piperacillin + tazobactam|4000mg + 500mg|injection",
    "https://nppaipdms.gov.in/compendium", "2026-12-12T12:00:00Z"
  );
  insNppa.run(
    "PIPERACILLIN + TAZOBACTAM", "4000/500 MG", "INJECTION",
    "Each Vial", 409.0, "2026-03-25", "1581(E)", "2022",
    "piperacillin + tazobactam", "4000mg + 500mg", "injection",
    "piperacillin + tazobactam|4000mg + 500mg|injection",
    "https://nppaipdms.gov.in/compendium", "2026-12-12T12:00:00Z"
  );
  insNppa.run(
    "Paracetamol", "500 mg", "Tablet",
    "1 Tablet", 0.99, "2026-03-25", "1575(E)", "2022",
    "paracetamol", "500mg", "tablet", "paracetamol|500mg|tablet",
    "https://nppaipdms.gov.in/compendium", "2026-12-12T12:00:00Z"
  );
  insNppa.run(
    "Metformin", "500 mg", "Tablet",
    "1 Tablet", 2.07, "2026-03-25", "1575(E)", "2022",
    "metformin", "500mg", "tablet", "metformin|500mg|tablet",
    "https://nppaipdms.gov.in/compendium", "2026-12-12T12:00:00Z"
  );
  insNppa.run(
    "Amoxycillin", "500 mg", "Capsule",
    "1 Capsule", 7.54, "2026-03-25", "1575(E)", "2022",
    "amoxycillin", "500mg", "capsule", "amoxycillin|500mg|capsule",
    "https://nppaipdms.gov.in/compendium", "2026-12-12T12:00:00Z"
  );

  const insCdsco = db.prepare(
    `INSERT INTO drug_cdsco_approval
      (composition, generic_name, strength, dosage_form, approval_type, approved, approval_date, approval_year, indication, norm_generic, norm_strength, norm_form, norm_key, source_url, source_title, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insCdsco.run(
    "Amoxycillin 500mg + Clavulanic Acid 125mg Tablet",
    "Amoxycillin + Clavulanic Acid", "500mg + 125mg", "tablet",
    "fdc", 1, "2002-05-10", 2002, "Infections",
    "amoxycillin + clavulanic acid", "500mg + 125mg", "tablet",
    "amoxycillin + clavulanic acid|500mg + 125mg|tablet",
    "https://cdsco.gov.in/fdc-2002.pdf", "FDC Approvals", "2026-12-12T12:00:00Z"
  );
  insCdsco.run(
    "Amoxycillin Bulk", "Amoxycillin", "", "",
    "new_drug", 1, "1985-01-01", 1985, "Infections",
    "amoxycillin", "", "", "amoxycillin||",
    "https://cdsco.gov.in/1985.pdf", "1985 Approvals", "2026-12-12T12:00:00Z"
  );
}

async function callWorker(db, pathAndQuery) {
  const req = new Request(`https://api.stewardmd.in${pathAndQuery}`, {
    headers: { Origin: "https://stewardmd.in" },
  });
  const ctx = { waitUntil() {} };
  const res = await worker.fetch(req, { DB: makeD1Adapter(db) }, ctx);
  const body = await res.json();
  return { status: res.status, headers: res.headers, body };
}

test("GET /composition exposes ceilingPrice and cdsco on exact normalized match", async () => {
  const db = new DatabaseSync(":memory:");
  seedBaseDrugs(db);
  seedPublicTables(db);

  const res = await callWorker(db, "/composition?name=" + encodeURIComponent("Amoxycillin (500mg) + Clavulanic Acid (125mg)"));
  assert.equal(res.status, 200);
  assert.equal(res.body.brands.length, 2);
  assert.deepEqual(res.body.ceilingPrice, {
    price: 18.74,
    unit: "1 Tablet",
    soNo: "1575(E)",
    date: "2026-03-25",
    source: "https://nppaipdms.gov.in/compendium",
  });
  assert.deepEqual(res.body.cdsco, {
    approved: true,
    year: 2002,
    source: "https://cdsco.gov.in/fdc-2002.pdf",
  });
});

test("GET /composition prefers non-special NLEM row for Piperacillin + Tazobactam", async () => {
  const db = new DatabaseSync(":memory:");
  seedBaseDrugs(db);
  seedPublicTables(db);

  const res = await callWorker(db, "/composition?name=" + encodeURIComponent("Piperacillin (4gm) + Tazobactum (500mg)"));
  assert.equal(res.status, 200);
  assert.equal(res.body.ceilingPrice?.price, 409);
  assert.equal(res.body.ceilingPrice?.unit, "Each Vial");
  assert.equal(res.body.ceilingPrice?.soNo, "1581(E)");
  assert.equal(res.body.cdsco, undefined);
});

test("GET /composition refuses near-misses (strength, release-form, missing strength, ambiguous form)", async () => {
  const db = new DatabaseSync(":memory:");
  seedBaseDrugs(db);
  seedPublicTables(db);

  // Strength mismatch: Paracetamol 650mg vs NPPA 500mg
  const r1 = await callWorker(db, "/composition?name=" + encodeURIComponent("Paracetamol (650mg)"));
  assert.equal(r1.status, 200);
  assert.equal(r1.body.ceilingPrice, undefined);

  // Release-form mismatch: Metformin 500mg Tablet SR vs NPPA Tablet
  const r2 = await callWorker(db, "/composition?name=" + encodeURIComponent("Metformin (500mg)"));
  assert.equal(r2.status, 200);
  assert.equal(r2.body.ceilingPrice, undefined);

  // Ambiguous forms (both Capsule and Tablet exist under "Amoxycillin (500mg)"): never guess
  const r3 = await callWorker(db, "/composition?name=" + encodeURIComponent("Amoxycillin (500mg)"));
  assert.equal(r3.status, 200);
  assert.equal(r3.body.ceilingPrice, undefined);

  // Explicit ?form=Capsule resolves ambiguity cleanly
  const r4 = await callWorker(db, "/composition?name=" + encodeURIComponent("Amoxycillin (500mg)") + "&form=Capsule");
  assert.equal(r4.status, 200);
  assert.equal(r4.body.ceilingPrice?.price, 7.54);
  assert.equal(r4.body.ceilingPrice?.unit, "1 Capsule");

  // Missing strength ("Amoxycillin"): never matches bulk or capsule rows
  const r5 = await callWorker(db, "/composition?name=" + encodeURIComponent("Amoxycillin"));
  assert.equal(r5.status, 200);
  assert.equal(r5.body.ceilingPrice, undefined);
  assert.equal(r5.body.cdsco, undefined);
});

test("GET /composition gracefully falls back when public drug tables are not yet migrated", async () => {
  const db = new DatabaseSync(":memory:");
  seedBaseDrugs(db); // NOTE: NO seedPublicTables(db)

  const res = await callWorker(db, "/composition?name=" + encodeURIComponent("Amoxycillin (500mg) + Clavulanic Acid (125mg)"));
  assert.equal(res.status, 200);
  assert.equal(res.body.brands.length, 2);
  assert.equal(res.body.ceilingPrice, undefined);
  assert.equal(res.body.cdsco, undefined);
});

test("worker CACHE_VERSION is bumped past 10 and /health works", async () => {
  const m = WORKER_SRC.match(/const CACHE_VERSION = "(\d+)"/);
  assert.ok(m && parseInt(m[1], 10) >= 11, "CACHE_VERSION bumped");

  const db = new DatabaseSync(":memory:");
  seedBaseDrugs(db);
  const res = await callWorker(db, "/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.dbReady, true);
});
