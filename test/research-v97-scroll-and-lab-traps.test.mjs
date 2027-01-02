import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("v97 sticky tutorial banner fix: #rmdHelpWrap and #rmdTutWrap scroll inside .rmd-shell-body", () => {
  const src = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.ok(src.includes("#researchMD #rmdHelpWrap, #researchMD #rmdTutWrap { flex: 0 0 auto; }"));
  const bodyIdx = src.indexOf("h.push('<div class=\"rmd-shell-body\">');");
  const helpIdx = src.indexOf("h.push('  <div id=\"rmdHelpWrap\"></div>');");
  const tutIdx = src.indexOf("h.push('  <div id=\"rmdTutWrap\"></div>');");
  const screenIdx = src.indexOf("h.push('  <div id=\"rmdScreenBody\"></div>');");
  assert.ok(bodyIdx > 0 && helpIdx > bodyIdx && tutIdx > helpIdx && screenIdx > tutIdx, "rmdHelpWrap and rmdTutWrap must be inside .rmd-shell-body above #rmdScreenBody");
});

test("v97 lab/vital/unicode/category traps: creatinine umol/L, HbA1c mmol/mol, Hb g/L, Unicode minus/fullwidth/apostrophe, SpO2/HR/pH, censored <>, Dead/Expired chaos", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  assert.ok(!/[\u2013\u2014]/.test(src), "research-screen-masterchart.js must contain no em/en dashes");
  const idMatch = src.match(/function isIdColumnName[\s\S]*?\n  \}/);
  const cmMatch = src.match(/function cleanMessyMasterRows[\s\S]*?\n  \}/);
  assert.ok(idMatch && cmMatch);
  const ctx = { Math, Number, String, Array, Object, RegExp, Date, isFinite };
  vm.createContext(ctx);
  vm.runInContext([idMatch[0], cmMatch[0]].join("\n"), ctx);

  const res = ctx.cleanMessyMasterRows(
    ["patient_id", "age", "dose", "creatinine", "hba1c", "hb", "spo2", "hr", "ph", "sex", "outcome"],
    [
      ["L01", "４５", "'500 mg", "106 umol/L", "48 mmol/mol", "120 g/L", "98%", "82", "7.40", "M", "Dead"],
      ["L02", "\u200B55", "250 mg", "1.2 mg/dL", "6.5%", "13.0 g/dL", "105%", "350", "5.8", "Male", "Expired"],
      ["L03", "60", "500 mg", "<0.5", ">14", "135", "96", "76", "7.38", "F", "Alive"],
      ["L04", "−5", "250 mg", "1.0 mg/dL", "7.0%", "12.0 g/dL", "98", "80", "7.40", "F", "Died"]
    ],
    { todayYmd: "2026-12-19" }
  );

  // L04 rejected because Unicode minus "−5" normalized to "-5" -> Impossible age!
  assert.equal(res.cleanCount, 3);
  assert.equal(res.rejected.length, 1);
  assert.match(res.rejected[0].reason, /Impossible age \(-5\)/i);

  assert.equal(res.cleanedUnicodeCells >= 4, true, `Expected >=4 unicode/apostrophe cells cleaned, got ${res.cleanedUnicodeCells}`);
  assert.equal(res.convertedCreatUnits, 1); // 106 umol/L -> 1.2 mg/dL
  assert.equal(res.convertedHba1cUnits, 1); // 48 mmol/mol -> 6.5%
  assert.equal(res.convertedHbUnits, 1); // 120 g/L -> 12 g/dL

  // Exact recomputed safe means on clean rows (L01, L02, L03):
  // age: (45 + 55 + 60) / 3 = 53.33
  assert.equal(res.meanAge, 53.33);
  // creat (excluding censored <0.5): (1.2 + 1.2) / 2 = 1.2
  assert.equal(res.meanCreatMgDl, 1.2);
  // hba1c (excluding censored >14): (6.5 + 6.5) / 2 = 6.5
  assert.equal(res.meanHba1cPct, 6.5);
  // hb (excluding unlabelled 135 > 25): (12 + 13) / 2 = 12.5
  assert.equal(res.meanHbGdL, 12.5);

  // Plain-English warnings present
  assert.ok(res.unitWarnings.some((w) => /L03.*Creatinine '<0\.5'.*comparison sign/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /L03.*HbA1c '>14'.*comparison sign/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /L03.*Hemoglobin '135' looks like g\/L/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /L02.*SpO2 \(105%\).*outside/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /L02.*Heart rate \(350\).*outside/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /L02.*Blood pH \(5\.8\).*outside/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /Column 'sex' mixes different labels.*M, Male/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /Column 'outcome' mixes different labels.*Dead, Expired/i.test(w)));
});
