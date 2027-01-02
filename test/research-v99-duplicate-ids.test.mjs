import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadCleaner() {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  assert.ok(!/[\u2013\u2014]/.test(src), "research-screen-masterchart.js must contain no em/en dashes");
  const idMatch = src.match(/function isIdColumnName[\s\S]*?\n  \}/);
  const cmMatch = src.match(/function cleanMessyMasterRows[\s\S]*?\n  \}/);
  assert.ok(idMatch && cmMatch, "isIdColumnName and cleanMessyMasterRows must exist");
  const ctx = { Math, Number, String, Array, Object, RegExp, Date, isFinite };
  vm.createContext(ctx);
  vm.runInContext([idMatch[0], cmMatch[0]].join("\n"), ctx);
  return { src, cleanMessyMasterRows: ctx.cleanMessyMasterRows };
}

const COLS = ["patient_id", "age", "dose", "outcome"];
const FIXTURE_ROWS = [
  ["L01", "45", "500 mg", "Alive"],
  ["L01", "47", "1 g", "Died"],
  ["L02", "55", "250 mg", "Alive"],
  ["L02", "55", "250 mg", "Alive"],
  ["L03", "60", "500 mg", "Alive"]
];

test("v99 duplicate coded IDs (default Keep first): distinguishes exact vs conflicting, explains kept rows, exact means", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const res = cleanMessyMasterRows(COLS, FIXTURE_ROWS, { todayYmd: "2026-12-19" });

  assert.equal(res.duplicatePolicy, "keep_first");
  assert.equal(res.rawCount, 5);
  assert.equal(res.cleanCount, 3);
  assert.equal(res.exactDuplicates.length, 1);
  assert.equal(res.exactDuplicates[0].id, "L02");
  assert.equal(res.exactDuplicates[0].firstRow, 3);
  assert.equal(res.exactDuplicates[0].row, 4);

  assert.equal(res.conflictingDuplicates.length, 1);
  const c = res.conflictingDuplicates[0];
  assert.equal(c.id, "L01");
  assert.equal(c.firstRow, 1);
  assert.equal(c.row, 2);
  assert.equal(c.keptRow, 1);
  assert.equal(c.droppedRow, 2);
  const diffCols = c.diffs.map((d) => d.col);
  assert.equal(diffCols.join(","), "age,dose,outcome");
  assert.match(c.diffText, /outcome: Alive vs Died/);
  assert.match(c.keptReason, /Kept first row 1/);

  // Exact duplicate vs conflicting duplicate distinguished in rejected list
  assert.equal(res.rejected.length, 2);
  assert.equal(res.rejected[0].kind, "conflicting_duplicate");
  assert.equal(res.rejected[1].kind, "exact_duplicate");

  // Recomputed from L01 row 1 (45, 500), L02 row 3 (55, 250), L03 row 5 (60, 500)
  // mean age = 160 / 3 = 53.33, mean dose = 1250 / 3 = 416.67
  assert.equal(res.meanAge, 53.33);
  assert.equal(res.meanDose, 416.67);
  assert.equal(res.cleanedRows[0][3], "Alive");
  assert.match(res.keptRowExplanation, /1 exact duplicate\(s\) skipped/);
  assert.match(res.keptRowExplanation, /1 conflicting ID\(s\) resolved via 'Keep first'/);
});

test("v99 duplicate coded IDs (Keep latest): switches L01 to row 2, recomputes means live, explains kept rows", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const res = cleanMessyMasterRows(COLS, FIXTURE_ROWS, { todayYmd: "2026-12-19", dupPolicy: "keep_latest" });

  assert.equal(res.duplicatePolicy, "keep_latest");
  assert.equal(res.cleanCount, 3);
  assert.equal(res.exactDuplicates.length, 1);
  assert.equal(res.conflictingDuplicates.length, 1);
  const c = res.conflictingDuplicates[0];
  assert.equal(c.id, "L01");
  assert.equal(c.keptRow, 2);
  assert.equal(c.droppedRow, 1);
  assert.match(c.diffText, /outcome: Alive vs Died/);
  assert.match(c.keptReason, /Kept latest row 2/);

  // Recomputed from L01 row 2 (47, 1000, Died), L02 row 3 (55, 250), L03 row 5 (60, 500)
  // mean age = 162 / 3 = 54, mean dose = 1750 / 3 = 583.33
  assert.equal(res.cleanedRows[0][0], "L01");
  assert.equal(res.cleanedRows[0][1], "47");
  assert.equal(res.cleanedRows[0][2], "1000");
  assert.equal(res.cleanedRows[0][3], "Died");
  assert.equal(res.meanAge, 54);
  assert.equal(res.meanDose, 583.33);
  assert.match(res.keptRowExplanation, /1 conflicting ID\(s\) resolved via 'Keep latest'/);
});

test("v99 raw-row comparison and invalid keep_latest guards", () => {
  const { cleanMessyMasterRows } = loadCleaner();

  // Earlier row's "500 mg" is normalized to "500" in place; identical second row MUST still be exact duplicate
  const sameUnitRes = cleanMessyMasterRows(
    COLS,
    [
      ["L01", "45", "500 mg", "Alive"],
      ["L01", "45", "500 mg", "Alive"]
    ],
    { todayYmd: "2026-12-19" }
  );
  assert.equal(sameUnitRes.cleanCount, 1);
  assert.equal(sameUnitRes.exactDuplicates.length, 1);
  assert.equal(sameUnitRes.conflictingDuplicates.length, 0);

  // Under keep_latest, an invalid later row (#REF!) MUST NOT overwrite the earlier valid row
  const badLatestRes = cleanMessyMasterRows(
    COLS,
    [
      ["L01", "45", "500 mg", "Alive"],
      ["L01", "#REF!", "1 g", "Died"]
    ],
    { todayYmd: "2026-12-19", dupPolicy: "keep_latest" }
  );
  assert.equal(badLatestRes.cleanCount, 1);
  assert.equal(badLatestRes.cleanedRows[0][1], "45");
  assert.equal(badLatestRes.cleanedRows[0][3], "Alive");
  assert.equal(badLatestRes.conflictingDuplicates.length, 0);
  assert.match(badLatestRes.rejected[0].reason, /Broken Excel formula/);
});

test("v99 UI contract: conflict card, exact-dup callout, 3 guided policy actions, zero raw HTTP codes", () => {
  const { src } = loadCleaner();
  assert.ok(src.includes('data-rmd-mc-dup-conflicts="1"'), "must render conflict alert card");
  assert.ok(src.includes('data-rmd-mc-dup-exact="1"'), "must render exact-duplicate callout");
  assert.ok(src.includes('data-rmd-mc="dup-keep-first"'), "must offer Keep first button");
  assert.ok(src.includes('data-rmd-mc="dup-keep-latest"'), "must offer Keep latest button");
  assert.ok(src.includes("Edit in Excel &amp; re-upload"), "must offer Edit in Excel & re-upload");
  assert.ok(src.includes("Conflicting duplicate study ID(s)"), "plain-English heading required");
  assert.ok(src.includes("Exact duplicate row(s) skipped"), "plain-English exact-dup callout required");
  const slice = src.slice(src.indexOf('data-rmd-mc-dup-conflicts="1"'), src.indexOf('data-rmd-mc="continue-identifiers"'));
  assert.ok(!/\bHTTP\s+[45]\d\d\b/i.test(slice), "no raw HTTP codes in duplicate-ID UI");
});
