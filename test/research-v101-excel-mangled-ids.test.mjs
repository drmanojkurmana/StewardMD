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
const ROWS = [
  ["001", "40", "500 mg", "Alive"],
  ["1", "44", "1 g", "Died"],
  ["MAR1", "50", "250 mg", "Alive"],
  ["1/2", "56", "500 mg", "Alive"],
  ["SEPT2", "60", "500 mg", "Alive"],
  ["1.23E+11", "65", "250 mg", "Alive"]
];

test("v101 Excel-mangled IDs (Keep first): flags MAR1/1/2/SEPT2 date-like + 1.23E+11 scientific + 001 vs 1 conflict; never rewrites IDs", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const res = cleanMessyMasterRows(COLS, ROWS, { todayYmd: "2026-12-19", dupPolicy: "keep_first" });

  assert.equal(res.rawCount, 6);
  assert.equal(res.cleanCount, 5);
  assert.equal(res.exactDuplicates.length, 0);
  assert.equal(res.conflictingDuplicates.length, 1);

  const c = res.conflictingDuplicates[0];
  assert.equal(c.firstRow, 1);
  assert.equal(c.row, 2);
  assert.match(c.idVariantNote, /'001' vs '1'/);
  assert.match(c.idVariantNote, /leading zeros stripped\/different/);
  assert.match(c.diffText, /outcome: Alive vs Died/);

  // 4 Excel-mangled IDs flagged in plain words
  assert.equal(res.excelMangledIds.length, 4);
  assert.equal(res.excelMangledIds[0].id, "MAR1");
  assert.equal(res.excelMangledIds[0].kind, "date_like");
  assert.equal(res.excelMangledIds[1].id, "1/2");
  assert.equal(res.excelMangledIds[1].kind, "date_like");
  assert.equal(res.excelMangledIds[2].id, "SEPT2");
  assert.equal(res.excelMangledIds[2].kind, "date_like");
  assert.equal(res.excelMangledIds[3].id, "1.23E+11");
  assert.equal(res.excelMangledIds[3].kind, "scientific_notation");

  // NEVER silently rewrite an ID to a guessed original
  assert.equal(res.cleanedRows[0][0], "001");
  assert.equal(res.cleanedRows[1][0], "MAR1");
  assert.equal(res.cleanedRows[2][0], "1/2");
  assert.equal(res.cleanedRows[3][0], "SEPT2");
  assert.equal(res.cleanedRows[4][0], "1.23E+11");

  // Exact means: age = 271/5 = 54.2, dose = 2000/5 = 400
  assert.equal(res.meanAge, 54.2);
  assert.equal(res.meanDose, 400);
  assert.match(res.keptRowExplanation, /1 conflicting ID\(s\) resolved via 'Keep first'/);
  assert.match(res.keptRowExplanation, /4 Excel-mangled ID\(s\) flagged for review \(not rewritten\)/);
});

test("v101 Excel-mangled IDs (Keep latest): switches to row 2 ('1', Died, 44, 1000 mg), exact means", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const res = cleanMessyMasterRows(COLS, ROWS, { todayYmd: "2026-12-19", dupPolicy: "keep_latest" });

  assert.equal(res.cleanCount, 5);
  assert.equal(res.conflictingDuplicates.length, 1);
  assert.equal(res.cleanedRows[0][0], "1");
  assert.equal(res.cleanedRows[0][1], "44");
  assert.equal(res.cleanedRows[0][2], "1000");
  assert.equal(res.cleanedRows[0][3], "Died");
  // Exact means: age = 275/5 = 55, dose = 2500/5 = 500
  assert.equal(res.meanAge, 55);
  assert.equal(res.meanDose, 500);
  assert.match(res.keptRowExplanation, /resolved via 'Keep latest'/);
});

test("v101 edge guards: ISO/month-day dates flagged, alphanumeric '01A' vs '1A' stays distinct, UI contract & zero HTTP codes", () => {
  const { src, cleanMessyMasterRows } = loadCleaner();
  const edge = cleanMessyMasterRows(
    COLS,
    [
      ["01A", "40", "500 mg", "Alive"],
      ["1A", "45", "500 mg", "Alive"],
      ["2026-03-01", "50", "250 mg", "Alive"],
      ["01-Mar-2026", "55", "250 mg", "Alive"],
      ["9.876e+12", "60", "250 mg", "Alive"]
    ],
    { todayYmd: "2026-12-19" }
  );
  // 01A and 1A are alphanumeric codes — MUST NOT be collapsed as numeric leading-zero dup!
  assert.equal(edge.cleanCount, 5);
  assert.equal(edge.conflictingDuplicates.length, 0);
  assert.equal(edge.excelMangledIds.length, 3);
  assert.equal(edge.excelMangledIds[0].kind, "date_like");
  assert.equal(edge.excelMangledIds[1].kind, "date_like");
  assert.equal(edge.excelMangledIds[2].kind, "scientific_notation");

  assert.ok(src.includes('data-rmd-mc-excel-mangled-ids="1"'), "must render Excel-mangled ID card");
  assert.ok(src.includes("Nothing was rewritten automatically."), "must state IDs were not rewritten");
  assert.ok(src.includes("format the ID column as Text"), "must guide formatting column as Text in Excel");
  const slice = src.slice(src.indexOf('data-rmd-mc-excel-mangled-ids="1"'), src.indexOf('data-rmd-mc-cleanup="1"'));
  assert.ok(!/\bHTTP\s+[45]\d\d\b/i.test(slice), "no raw HTTP codes in Excel-mangled ID card");
});
