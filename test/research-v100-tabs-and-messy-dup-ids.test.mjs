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

test("v100 owner tab order: every navigation tab ALWAYS displays icon + text label (no icon-only tabs)", () => {
  const rj = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.ok(!/rmd-tab:not\(\.rmd-tab-active\)\s*\.rmd-tab-lbl\s*\{\s*display:\s*none/i.test(rj), "must NOT hide .rmd-tab-lbl on inactive tabs");
  assert.ok(rj.includes(".rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab .rmd-tab-lbl { display: inline; }"), "mobile CSS must explicitly keep tab text labels visible");
  assert.ok(rj.includes("tabIconSvg(name) + '<span class=\"rmd-tab-lbl\">' + esc(shownLabel) + '</span></button>'"), "every tab button must render icon + text label");
  assert.ok(rj.includes("min-width: 44px; min-height: 44px;"), "mobile tabs must preserve >=44px tap targets");
  assert.ok(rj.includes('manuscript: "Paper"') && rj.includes('checklist: "Check"') && rj.includes('masterchart: "Chart"'), "compact whole-word pill labels prevent mid-word clipping on 390px");
  assert.ok(rj.includes("var shownLabel = pillLabel;"), "consistent whole-word icon+text labels across active and inactive tabs");
});

const COLS = ["patient_id", "age", "dose", "outcome"];
const MESSY_ROWS = [
  ["L01", "45", "500 mg", "Alive"],
  ["l01", "47", "1 g", "Died"],
  ["L01 ", "49", "750 mg", "Alive"],
  ["", "50", "200 mg", "Alive"],
  ["", "60", "400 mg", "Died"],
  ["L02", "55", "250 mg", "Alive"]
];

test("v100 messy dup IDs (Keep first): l01 + 'L01 ' caught as same-ID conflicts; blank-ID rows kept individually", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const res = cleanMessyMasterRows(COLS, MESSY_ROWS, { todayYmd: "2026-12-19", dupPolicy: "keep_first" });

  assert.equal(res.rawCount, 6);
  assert.equal(res.cleanCount, 4);
  assert.equal(res.exactDuplicates.length, 0);
  assert.equal(res.conflictingDuplicates.length, 2);
  assert.equal(res.variantDuplicates.length, 2);

  const c1 = res.conflictingDuplicates[0];
  assert.equal(c1.firstRow, 1);
  assert.equal(c1.row, 2);
  assert.match(c1.idVariantNote, /'L01' vs 'l01'/);
  assert.match(c1.idVariantNote, /different letter case/);
  assert.match(c1.diffText, /outcome: Alive vs Died/);

  const c2 = res.conflictingDuplicates[1];
  assert.equal(c2.firstRow, 1);
  assert.equal(c2.row, 3);
  assert.match(c2.idVariantNote, /'L01' vs 'L01 '/);
  assert.match(c2.idVariantNote, /extra spaces/);
  assert.match(c2.diffText, /age: 45 vs 49/);

  // Blank-ID rows kept separately (NOT merged, NOT vanished)
  assert.equal(res.blankIdRows.length, 2);
  assert.equal(res.blankIdRows[0].row, 4);
  assert.equal(res.blankIdRows[1].row, 5);
  assert.equal(res.cleanedRows[1][1], "50");
  assert.equal(res.cleanedRows[2][1], "60");

  // Means from row 1 (45, 500) + row 4 (50, 200) + row 5 (60, 400) + row 6 (55, 250)
  assert.equal(res.meanAge, 52.5);
  assert.equal(res.meanDose, 337.5);
  assert.match(res.keptRowExplanation, /2 conflicting ID\(s\) resolved via 'Keep first'/);
  assert.match(res.keptRowExplanation, /2 blank-ID row\(s\) kept individually \(not merged\)/);
});

test("v100 messy dup IDs (Keep latest): switches L01 to row 3 ('L01 '), keeps blank IDs individually, exact means", () => {
  const { cleanMessyMasterRows } = loadCleaner();
  const res = cleanMessyMasterRows(COLS, MESSY_ROWS, { todayYmd: "2026-12-19", dupPolicy: "keep_latest" });

  assert.equal(res.cleanCount, 4);
  assert.equal(res.conflictingDuplicates.length, 2);
  assert.equal(res.blankIdRows.length, 2);
  // Latest L01 row is row 3 (49, 750, Alive)
  assert.equal(res.cleanedRows[0][1], "49");
  assert.equal(res.cleanedRows[0][2], "750");
  assert.equal(res.cleanedRows[0][3], "Alive");
  assert.match(res.conflictingDuplicates[1].idVariantNote, /'l01' vs 'L01 '/);
  // Means from row 3 (49, 750) + row 4 (50, 200) + row 5 (60, 400) + row 6 (55, 250)
  assert.equal(res.meanAge, 53.5);
  assert.equal(res.meanDose, 400);
  assert.match(res.keptRowExplanation, /resolved via 'Keep latest'/);
  assert.match(res.keptRowExplanation, /2 blank-ID row\(s\) kept individually \(not merged\)/);
});

test("v100 exact dup with case/space variant + blank-ID UI contract", () => {
  const { src, cleanMessyMasterRows } = loadCleaner();
  const ex = cleanMessyMasterRows(
    COLS,
    [
      ["L01", "45", "500 mg", "Alive"],
      ["l01 ", "45", "500 mg", "Alive"]
    ],
    { todayYmd: "2026-12-19" }
  );
  assert.equal(ex.cleanCount, 1);
  assert.equal(ex.exactDuplicates.length, 1);
  assert.equal(ex.conflictingDuplicates.length, 0);
  assert.match(ex.exactDuplicates[0].idVariantNote, /extra spaces/);
  assert.match(ex.exactDuplicates[0].idVariantNote, /different letter case/);

  assert.ok(src.includes('data-rmd-mc-blank-ids="1"'), "must render blank-ID callout card");
  assert.ok(src.includes("Blank study ID row(s)"), "plain-English blank-ID heading required");
  assert.ok(src.includes("NOT merged into one patient and NOT dropped"), "must clearly explain blank IDs are not merged or vanished");
  const slice = src.slice(src.indexOf('data-rmd-mc-blank-ids="1"'), src.indexOf('data-rmd-mc-cleanup="1"'));
  assert.ok(!/\bHTTP\s+[45]\d\d\b/i.test(slice), "no raw HTTP codes in blank-ID UI");
});
