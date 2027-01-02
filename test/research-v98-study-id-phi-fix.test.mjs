import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadPhiHelpers() {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  assert.ok(!/[\u2013\u2014]/.test(src), "research-screen-masterchart.js must contain no em/en dashes");
  const idM = src.match(/function isIdColumnName[\s\S]*?\n  \}/);
  const hospM = src.match(/function isDirectHospitalIdName[\s\S]*?\n  \}/);
  const hiM = src.match(/function isHindiDirectPhiName[\s\S]*?\n  \}/);
  const valM = src.match(/function hasRealPhiValues[\s\S]*?\n  \}/);
  assert.ok(idM && hospM && hiM && valM, "All PHI classification helpers must exist");
  const ctx = { Array, String, RegExp };
  vm.createContext(ctx);
  vm.runInContext([idM[0], hospM[0], hiM[0], valM[0]].join("\n"), ctx);
  return { src, ...ctx };
}

test("v98 study ID false-positive fix: L01/P001/serial are NOT flagged as PHI; clinical text 'Standard Care' is safe", () => {
  const { src, isIdColumnName, isDirectHospitalIdName, isHindiDirectPhiName, hasRealPhiValues } = loadPhiHelpers();
  assert.ok(src.includes("codedIdCols"), "masterchart must track codedIdCols separately from phiCols");
  assert.ok(src.includes("No personal identifiers found."), "drawIdentifiers must show calm blue info note for coded study IDs");
  assert.ok(src.includes("kept only for duplicate checks and left out of statistics"), "must explain why coded IDs are kept");

  for (const col of ["patient_id", "study_id", "subject_id", "case_id", "record_id", "id"]) {
    assert.equal(isIdColumnName(col), true, `${col} should be recognized as ID column`);
    assert.equal(isDirectHospitalIdName(col), false, `${col} must NOT be treated as direct hospital identifier`);
  }
  assert.equal(hasRealPhiValues(["L01", "L02", "L03"], true), false);
  assert.equal(hasRealPhiValues(["P001", "P002", "P003"], true), false);
  assert.equal(hasRealPhiValues(["1", "2", "3"], true), false);
  assert.equal(hasRealPhiValues(["S-01", "S-02", "C-03"], true), false);
  assert.equal(hasRealPhiValues(["Standard Care", "Active Drug", "Room Air"], false), false);
  assert.equal(isHindiDirectPhiName("age"), false);
});

test("v98 real PHI still flagged & excluded: phone, Aadhaar, email, human names inside patient_id, UHID/MRN, Hindi headers", () => {
  const { isDirectHospitalIdName, isHindiDirectPhiName, hasRealPhiValues } = loadPhiHelpers();

  for (const col of ["mrn", "uhid", "op_no", "ip_no", "hospital_no", "hospital_number", "abha", "aadhaar"]) {
    assert.equal(isDirectHospitalIdName(col), true, `${col} MUST stay flagged as direct hospital/govt ID`);
  }
  for (const col of ["नाम", "रोगी_नाम", "मोबाइल", "फोन", "आधार", "पता"]) {
    assert.equal(isHindiDirectPhiName(col), true, `${col} MUST stay flagged as Hindi direct PHI`);
  }
  // Unambiguous PHI caught even in ANY column (includeNames=false)
  assert.equal(hasRealPhiValues(["9876543210"], false), true, "10-digit Indian mobile must be flagged");
  assert.equal(hasRealPhiValues(["+91 98765 43210"], false), true, "+91 mobile must be flagged");
  assert.equal(hasRealPhiValues(["1234 5678 9012"], false), true, "12-digit Aadhaar must be flagged");
  assert.equal(hasRealPhiValues(["ramesh@example.com"], false), true, "email must be flagged");
  // Human names caught inside ID/name candidate columns (includeNames=true)
  assert.equal(hasRealPhiValues(["Ramesh Kumar"], true), true, "2-word name inside patient_id must be flagged");
  assert.equal(hasRealPhiValues(["Dr Priya Sharma"], true), true, "titled name inside patient_id must be flagged");
});
