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
  assert.ok(idMatch && cmMatch);
  const ctx = { Math, Number, String, Array, Object, RegExp, Date, isFinite };
  vm.createContext(ctx);
  vm.runInContext([idMatch[0], cmMatch[0]].join("\n"), ctx);
  return { src, cleanMessyMasterRows: ctx.cleanMessyMasterRows };
}

test("v96 unit traps: mL/L, mmol/L vs mg/dL glucose, kg/g, cm/m + BMI, infant age wks/days, BD/TDS/OD, BP 140/90, F vs C", () => {
  const { cleanMessyMasterRows } = loadCleaner();

  const res = cleanMessyMasterRows(
    ["patient_id", "age", "dose", "glucose", "weight", "height", "bmi", "fluid_volume", "temp", "bp"],
    [
      ["P01", "6 weeks", "500 mg BD", "7.0 mmol/L", "3200 g", "1.70 m", "24.2", "1.5 L", "98.6 °F", "140/90"],
      ["P02", "10 days", "1 g TDS", "126 mg/dL", "70 kg", "170 cm", "45.0", "500 mL", "37.0 °C", "90/140"],
      ["P03", "4 w 3 d", "BD", "5.5 mmol/L", "68000 g", "1.65", "25.0", "2 L", "100.4 F", "120/80"],
      ["P04", "6 m 15 d", "2 L", "180 mg/dL", "70000", "160 cm", "27.3", "1000 mL", "101.2", "140/"]
    ],
    { todayYmd: "2026-12-19" }
  );

  // P03 rejected because dose is frequency-only "BD"
  assert.equal(res.cleanCount, 3);
  assert.equal(res.rejected.length, 1);
  assert.match(res.rejected[0].reason, /Dose frequency only \(BD\)/i);

  // Conversions verified accurately
  assert.equal(res.convertedAgeUnits, 3); // P01 6 weeks, P02 10 days, P04 6 m 15 d (P03 rejected)
  assert.equal(res.convertedDoseUnits, 1); // P02 1 g -> 1000 mg
  assert.equal(res.convertedGlucoseUnits, 1); // P01 7.0 mmol/L -> 126.1 mg/dL
  assert.equal(res.convertedWeightUnits, 1); // P01 3200 g -> 3.2 kg
  assert.equal(res.convertedHeightUnits, 1); // P01 1.70 m -> 170 cm
  assert.equal(res.convertedVolumeUnits, 2); // P01 1.5 L -> 1500 mL + P04 2 L -> 2000 mL
  assert.equal(res.convertedTempUnits, 1); // P01 98.6 F -> 37 C

  // Exact recomputed means on clean rows (P01, P02, P04)
  // glucose: (126.1 + 126 + 180) / 3 = 144.03 -> 144.0
  assert.equal(res.meanGlucose, 144);
  // volume: (1500 + 500 + 1000) / 3 = 1000.0
  assert.equal(res.meanVolumeMl, 1000);
  // age: (0.115 + 0.027 + 0.541) / 3 = 0.2276 -> 0.23
  assert.equal(res.meanAge, 0.23);

  // Warnings present for every trap
  assert.equal(res.doseFreqRows, 2); // P01 BD, P02 TDS
  assert.ok(res.doseFrequencyWarnings.some((w) => /500 mg BD.*NOT multiplied/i.test(w)));
  assert.ok(res.doseFrequencyWarnings.some((w) => /1 g TDS.*NOT multiplied/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /mixes mass units.*with volume units/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /P01.*BMI.*does not match/i.test(w))); // 3.2kg / 1.7^2 != 24.2
  assert.ok(res.unitWarnings.some((w) => /P02.*BMI.*does not match/i.test(w))); // 70kg / 1.7^2 = 24.2 != 45.0
  assert.ok(res.unitWarnings.some((w) => /P04.*Weight '70000' looks like grams/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /P04.*Temperature '101.2' looks like Fahrenheit/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /P01.*Combined BP '140\/90'/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /P02.*Blood pressure '90\/140' looks swapped/i.test(w)));
  assert.ok(res.unitWarnings.some((w) => /P04.*Incomplete blood pressure reading '140\/'/i.test(w)));

  // Separate SBP/DBP swapped check + unitless mixed glucose warning
  const sbpRes = cleanMessyMasterRows(
    ["patient_id", "glucose", "sbp", "dbp"],
    [
      ["S1", "6.2", "85", "130"],
      ["S2", "180", "130", "85"]
    ],
    { todayYmd: "2026-12-19" }
  );
  assert.ok(sbpRes.unitWarnings.some((w) => /mixes values below 25 and above 80/i.test(w)));
  assert.ok(sbpRes.unitWarnings.some((w) => /Systolic BP \(85\) is not higher than Diastolic BP \(130\)/i.test(w)));
});

test("v96 date traps: swapped admit/discharge, future dates, age vs DOB mismatch, follow-up before baseline, invalid calendar date", () => {
  const { cleanMessyMasterRows } = loadCleaner();

  const res = cleanMessyMasterRows(
    ["patient_id", "age", "dob", "admit_date", "discharge_date", "baseline_date", "follow_up_date"],
    [
      ["D01", "72", "1990-01-01", "2026-03-10", "2026-03-01", "2026-02-01", "2026-01-05"],
      ["D02", "45", "1981-05-10", "2027-01-15", "2026-02-30", "2026-06-01", "2026-08-01"],
      ["D03", "36", "1990-05-10", "10/06/2026", "15/06/2026", "10/06/2026", "10/09/2026"]
    ],
    { todayYmd: "2026-12-19" }
  );

  // Non-destructive: all 3 patients kept, loud plain-English date warnings raised
  assert.equal(res.cleanCount, 3);
  assert.equal(res.dateIssues.swappedAdmitDischarge, 1);
  assert.equal(res.dateIssues.followUpBeforeBaseline, 1);
  assert.equal(res.dateIssues.ageDobMismatches, 1);
  assert.equal(res.dateIssues.futureDates, 1);
  assert.equal(res.dateIssues.invalidDates, 1);

  assert.ok(res.dateWarnings.some((w) => /D01.*Discharge date.*before admission date/i.test(w)));
  assert.ok(res.dateWarnings.some((w) => /D01.*Follow-up date.*before baseline date/i.test(w)));
  assert.ok(res.dateWarnings.some((w) => /D01.*Age \(72 yrs\) does not match DOB/i.test(w)));
  assert.ok(res.dateWarnings.some((w) => /D02.*Future date '2027-01-15'/i.test(w)));
  assert.ok(res.dateWarnings.some((w) => /D02.*Invalid date '2026-02-30'/i.test(w)));
  // D03 clean row generates zero warnings
  assert.equal(res.dateWarnings.some((w) => /^D03:/.test(w)), false);
});
