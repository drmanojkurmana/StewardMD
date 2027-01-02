import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadCleaner() {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  assert.ok(!/[\u2013\u2014]/.test(src), "research-screen-masterchart.js must contain no literal em/en dashes");
  const idMatch = src.match(/function isIdColumnName[\s\S]*?\n  \}/);
  const cmMatch = src.match(/function cleanMessyMasterRows[\s\S]*?\n  \}/);
  assert.ok(idMatch && cmMatch, "isIdColumnName and cleanMessyMasterRows must exist");
  const ctx = { Math, Number, String, Array, Object, RegExp, Date, isFinite };
  vm.createContext(ctx);
  vm.runInContext([idMatch[0], cmMatch[0]].join("\n"), ctx);
  return { src, cleanMessyMasterRows: ctx.cleanMessyMasterRows };
}

const COLS = ["patient_id", "treatment_arm", "age", "dose"];
const TRAP_ROWS = [
  ["P01", "Drug A", "40", "500 mg"],
  ["TotalCare-01", "Drug A", "50", "500 mg"],
  ["Subtotal", "Drug A", "90", "1000 mg"],
  ["P02", "Drug B", "60", "1 g"],
  ["Average", "", "50", "666 mg"],
  ["Total", "All", "150", "2000 mg"],
  ["* patients on leave excluded", "", "", ""]
];
const CLEAN_BASELINE_ROWS = [
  ["P01", "Drug A", "40", "500 mg"],
  ["TotalCare-01", "Drug A", "50", "500 mg"],
  ["P02", "Drug B", "60", "1 g"]
];

test("v103 summary/footnote trap equals clean baseline (both directions); negative control TotalCare-01 kept", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const trap = cleanMessyMasterRows(COLS, TRAP_ROWS, { todayYmd: "2026-12-19" });
  const base = cleanMessyMasterRows(COLS, CLEAN_BASELINE_ROWS, { todayYmd: "2026-12-19" });

  assert.equal(trap.rawCount, 7);
  assert.equal(trap.cleanCount, 3);
  assert.equal(base.cleanCount, 3);
  assert.equal(trap.summaryAndFootnoteRows.length, 4);
  assert.equal(trap.summaryAndFootnoteRows[0].label, "Subtotal");
  assert.equal(trap.summaryAndFootnoteRows[0].kind, "summary_row");
  assert.equal(trap.summaryAndFootnoteRows[1].label, "Average");
  assert.equal(trap.summaryAndFootnoteRows[2].label, "Total");
  assert.equal(trap.summaryAndFootnoteRows[3].label, "* patients on leave excluded");
  assert.equal(trap.summaryAndFootnoteRows[3].kind, "footnote_row");

  // Negative control: TotalCare-01 MUST NOT be skipped!
  assert.equal(JSON.stringify(trap.cleanedRows.map((r) => r[0])), JSON.stringify(["P01", "TotalCare-01", "P02"]));
  // Both-direction exact equality: group counts, percents, means, and overall means match baseline 100%
  assert.equal(trap.meanAge, base.meanAge);
  assert.equal(trap.meanDose, base.meanDose);
  assert.equal(trap.meanAge, 50);
  assert.equal(trap.meanDose, 666.67);
  assert.equal(JSON.stringify(trap.groupSummary), JSON.stringify(base.groupSummary));
  assert.equal(trap.groupSummary[0].group, "Drug A");
  assert.equal(trap.groupSummary[0].n, 2);
  assert.equal(trap.groupSummary[0].pct, 66.7);
  assert.equal(trap.groupSummary[0].meanAge, 45);
  assert.equal(trap.groupSummary[0].meanDose, 500);
  assert.equal(trap.groupSummary[1].group, "Drug B");
  assert.equal(trap.groupSummary[1].n, 1);
  assert.equal(trap.groupSummary[1].pct, 33.3);
  assert.equal(trap.groupSummary[1].meanAge, 60);
  assert.equal(trap.groupSummary[1].meanDose, 1000);
  assert.match(trap.keptRowExplanation, /4 summary\/footnote row\(s\) skipped/);
});

test("v103 negative controls & UI contract: Total-like IDs/notes kept, plain-English guided card, zero HTTP codes", () => {
  const { src, cleanMessyMasterRows } = loadCleaner();
  const neg = cleanMessyMasterRows(
    ["patient_id", "patient_name", "notes", "treatment_arm", "age"],
    [
      ["TOT-01", "Total Kumar", "below average", "Drug A", "42"],
      ["TotalCare_2", "Sumathi Devi", "mean score 5", "Drug B", "48"],
      ["AVG99", "Sub Totalia", "grand total care", "Drug A", "50"],
      ["Note: ward 4 copy", "", "", "", ""],
      ["Subtotal - Drug A", "Drug A", "", "Drug A", "92"]
    ],
    { todayYmd: "2026-12-19" }
  );
  assert.equal(neg.cleanCount, 3);
  assert.equal(neg.summaryAndFootnoteRows.length, 2);
  assert.equal(JSON.stringify(neg.cleanedRows.map((r) => r[0])), JSON.stringify(["TOT-01", "TotalCare_2", "AVG99"]));

  assert.ok(src.includes('data-rmd-mc-summary-rows="1"'), "must render summary/footnote card");
  assert.ok(src.includes("Skip summary rows (recommended)"), "must offer guided skip button");
  assert.ok(src.includes("Edit in Excel &amp; re-upload"), "must offer Edit in Excel button");
  assert.ok(src.includes("not counted as patients"), "must state skipped rows are not counted as patients");
  const slice = src.slice(src.indexOf('data-rmd-mc-summary-rows="1"'), src.indexOf('data-rmd-mc-cleanup="1"'));
  assert.ok(!/\bHTTP\s+[45]\d\d\b/i.test(slice), "no raw HTTP codes in v103 summary card");
});
