/* Tests for tools/build-ref-pages.mjs and the generated functions/_ref_data.js bundle.
 * node --test --experimental-test-module-mocks test/seo-ref-generator.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = join(ROOT, "functions", "_ref_data.js");
const rawSource = readFileSync(DATA_PATH, "utf8");
const { REF_CALCULATORS, REF_DRUGS, REF_ANTIBIOGRAM, REF_COUNTS } = await import("../functions/_ref_data.js");

const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

test("build-ref-pages.mjs --check passes (generated data matches sources)", () => {
  const out = execFileSync(process.execPath, [join(ROOT, "tools", "build-ref-pages.mjs"), "--check"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.match(out, /build-ref-pages: OK/);
});

test("counts match full calculators, top 200 NLEM drugs, and verified antibiogram states", () => {
  assert.equal(Object.keys(REF_CALCULATORS).length, 873);
  assert.equal(REF_COUNTS.calculators, 873);
  assert.equal(Object.keys(REF_DRUGS).length, 200);
  assert.equal(REF_COUNTS.drugs, 200);
  assert.ok(Object.keys(REF_ANTIBIOGRAM).length >= 12);
  assert.equal(REF_COUNTS.antibiogram, Object.keys(REF_ANTIBIOGRAM).length);
});

test("every entry has valid slug/id, summary, clinical teaser field, citation, and lastReviewed date", () => {
  for (const [id, c] of Object.entries(REF_CALCULATORS)) {
    assert.match(id, SLUG_RE, `calculator id ${id}`);
    assert.equal(c.id, id);
    assert.ok(c.title && c.title.length >= 2, `calc ${id} title`);
    assert.ok(c.summary && c.summary.length >= 10, `calc ${id} summary`);
    assert.ok(c.formula && c.formula.length >= 5, `calc ${id} formula`);
    assert.ok(c.citation && c.citation.length >= 4, `calc ${id} citation`);
    assert.match(c.lastReviewed, DATE_RE, `calc ${id} date`);
  }

  for (const [slug, d] of Object.entries(REF_DRUGS)) {
    assert.match(slug, SLUG_RE, `drug slug ${slug}`);
    assert.equal(d.slug, slug);
    assert.ok(d.name && d.name.length >= 2, `drug ${slug} name`);
    assert.ok(d.cls && d.cls.length >= 2, `drug ${slug} cls`);
    assert.match(d.nlem, /^NLEM 2022/, `drug ${slug} NLEM membership`);
    assert.ok(d.summary && d.summary.length >= 20, `drug ${slug} summary`);
    assert.ok(d.adultDose && d.adultDose.length >= 4, `drug ${slug} adultDose`);
    assert.ok(d.citation && d.citation.length >= 10, `drug ${slug} citation`);
    assert.match(d.lastReviewed, DATE_RE, `drug ${slug} date`);
  }

  for (const [slug, a] of Object.entries(REF_ANTIBIOGRAM)) {
    assert.match(slug, SLUG_RE, `antibiogram slug ${slug}`);
    assert.equal(a.slug, slug);
    assert.ok(a.state && a.state.length >= 2, `abg ${slug} state`);
    assert.ok(a.summary && a.summary.length >= 20, `abg ${slug} summary`);
    assert.ok(Array.isArray(a.figures) && a.figures.length > 0 && a.figures.length <= 8, `abg ${slug} figures`);
    for (const f of a.figures) {
      assert.ok(f.label && typeof f.resistancePct === "number" && f.resistancePct >= 0 && f.resistancePct <= 100);
    }
    assert.ok(a.citation && a.citation.length >= 10, `abg ${slug} citation`);
    assert.match(a.lastReviewed, DATE_RE, `abg ${slug} date`);
  }
});

test("limited teaser data only: no full monographs, no full antibiogram tables, no question bank", () => {
  const forbiddenDrugKeys = ["dosage", "interactions", "pk", "se", "contra", "counsel", "overdose", "missed", "moa", "indications", "monitoring", "renal", "hepatic", "preg", "lact"];
  for (const [slug, d] of Object.entries(REF_DRUGS)) {
    for (const k of forbiddenDrugKeys) {
      assert.equal(Object.prototype.hasOwnProperty.call(d, k), false, `drug ${slug} must not expose ${k}`);
    }
  }
  const forbiddenAbgKeys = ["rows", "cells", "orgs", "counts", "matrix"];
  for (const [slug, a] of Object.entries(REF_ANTIBIOGRAM)) {
    for (const k of forbiddenAbgKeys) {
      assert.equal(Object.prototype.hasOwnProperty.call(a, k), false, `abg ${slug} must not expose ${k}`);
    }
  }
  assert.equal(/"(choices|mcq|questionBank)"/i.test(rawSource), false, "no question bank fields");
});

test("no em-dashes, en-dashes, or PHI patterns in generated reference data", () => {
  assert.equal(/\u2014/.test(rawSource), false, "must contain zero em-dashes");
  assert.equal(/\u2013/.test(rawSource), false, "must contain zero en-dashes");
  assert.equal(/\b(patientName|mrn|uhid|aadhaar|abhaId)\b/i.test(rawSource), false, "no PHI keys");
  assert.equal(/\bSMD-[A-Z0-9]{6}\b/.test(rawSource), false, "no StewardMD user IDs");
  assert.equal(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(rawSource), false, "no email addresses");
});
