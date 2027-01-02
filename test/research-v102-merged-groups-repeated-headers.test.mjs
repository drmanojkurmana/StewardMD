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

const COLS = ["patient_id", "treatment_arm", "age", "dose"];
const ROWS = [
  ["P01", "Drug A", "40", "500 mg"],
  ["P02", "", "50", "500 mg"],
  ["patient_id", "treatment_arm", "age", "dose"],
  ["P03", "Drug B", "60", "1 g"],
  ["P04", "", "70", "500 mg"]
];

test("v102 merged groups + repeated header (default Keep as missing): skips header, never auto-fills or drops blanks, exact per-group stats", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const res = cleanMessyMasterRows(COLS, ROWS, { todayYmd: "2026-12-19" });

  assert.equal(res.rawCount, 5);
  assert.equal(res.cleanCount, 4);
  assert.equal(res.groupBlankPolicy, "keep_missing");
  assert.equal(res.groupColName, "treatment_arm");

  // Repeated header row 3 detected and skipped (not counted as a patient)
  assert.equal(res.repeatedHeaderRows.length, 1);
  assert.equal(res.repeatedHeaderRows[0].row, 3);
  assert.equal(res.rejected.length, 1);
  assert.equal(res.rejected[0].kind, "repeated_header");
  assert.match(res.rejected[0].reason, /Repeated header row detected mid-sheet/);

  // 2 blank group cells flagged (P02 below Drug A, P04 below Drug B) and NOT auto-filled
  assert.equal(res.mergedBlankGroupCells.length, 2);
  assert.equal(res.mergedBlankGroupCells[0].id, "P02");
  assert.equal(res.mergedBlankGroupCells[0].aboveGroup, "Drug A");
  assert.equal(res.mergedBlankGroupCells[0].action, "kept_missing");
  assert.equal(res.mergedBlankGroupCells[1].id, "P04");
  assert.equal(res.mergedBlankGroupCells[1].aboveGroup, "Drug B");
  assert.equal(res.mergedBlankGroupCells[1].action, "kept_missing");
  assert.equal(res.cleanedRows[1][1], "");
  assert.equal(res.cleanedRows[3][1], "");

  // Per-group counts & means under keep_missing
  assert.equal(res.groupSummary.length, 3);
  assert.equal(res.groupSummary[0].group, "Drug A");
  assert.equal(res.groupSummary[0].n, 1);
  assert.equal(res.groupSummary[0].meanAge, 40);
  assert.equal(res.groupSummary[0].meanDose, 500);
  assert.equal(res.groupSummary[1].group, "(missing)");
  assert.equal(res.groupSummary[1].n, 2);
  assert.equal(res.groupSummary[1].meanAge, 60);
  assert.equal(res.groupSummary[1].meanDose, 500);
  assert.equal(res.groupSummary[2].group, "Drug B");
  assert.equal(res.groupSummary[2].n, 1);
  assert.equal(res.groupSummary[2].meanAge, 60);
  assert.equal(res.groupSummary[2].meanDose, 1000);

  assert.equal(res.meanAge, 55);
  assert.equal(res.meanDose, 625);
  assert.match(res.groupAssumptionNote, /NOT auto-filled and NOT dropped/);
  assert.match(res.keptRowExplanation, /1 repeated header row\(s\) skipped/);
  assert.match(res.keptRowExplanation, /2 blank group cell\(s\) kept as missing/);
});

test("v102 merged groups (Fill down from above): assigns blanks to group above and updates per-group counts/means live", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const res = cleanMessyMasterRows(COLS, ROWS, { todayYmd: "2026-12-19", groupBlankPolicy: "fill_down" });

  assert.equal(res.cleanCount, 4);
  assert.equal(res.groupBlankPolicy, "fill_down");
  assert.equal(res.repeatedHeaderRows.length, 1);
  assert.equal(res.mergedBlankGroupCells.length, 2);
  assert.equal(res.cleanedRows[1][1], "Drug A");
  assert.equal(res.cleanedRows[3][1], "Drug B");

  assert.equal(res.groupSummary.length, 2);
  assert.equal(res.groupSummary[0].group, "Drug A");
  assert.equal(res.groupSummary[0].n, 2);
  assert.equal(res.groupSummary[0].meanAge, 45);
  assert.equal(res.groupSummary[0].meanDose, 500);
  assert.equal(res.groupSummary[1].group, "Drug B");
  assert.equal(res.groupSummary[1].n, 2);
  assert.equal(res.groupSummary[1].meanAge, 65);
  assert.equal(res.groupSummary[1].meanDose, 750);

  assert.match(res.groupAssumptionNote, /filled down from group above/);
  assert.match(res.keptRowExplanation, /2 blank group cell\(s\) filled down from above/);
});

test("v102 UI contract: repeated-header card, merged-group toggle card, per-group summary card, zero raw HTTP codes", () => {
  const { src } = loadCleaner();
  assert.ok(src.includes('data-rmd-mc-repeated-headers="1"'), "must render repeated-header card");
  assert.ok(src.includes('data-rmd-mc-merged-groups="1"'), "must render merged-group toggle card");
  assert.ok(src.includes('data-rmd-mc-group-summary="1"'), "must render per-group summary card");
  assert.ok(src.includes('data-rmd-mc="group-keep-missing"'), "must offer Keep as missing button");
  assert.ok(src.includes('data-rmd-mc="group-fill-down"'), "must offer Fill down from above button");
  assert.ok(src.includes("NOT counted as patients"), "repeated-header card must clearly state skipped rows are not patients");
  const slice = src.slice(src.indexOf('data-rmd-mc-repeated-headers="1"'), src.indexOf('data-rmd-mc-cleanup="1"'));
  assert.ok(!/\bHTTP\s+[45]\d\d\b/i.test(slice), "no raw HTTP codes in v102 cards");
});
