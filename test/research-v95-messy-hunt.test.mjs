import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("v95 masterchart: skips summary/footer rows, converts g/mcg->mg, parses composite ages, rejects negative age & case dup", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  assert.ok(!/[\u2013\u2014]/.test(src), "research-screen-masterchart.js must contain no em/en dashes");
  const idMatch = src.match(/function isIdColumnName[\s\S]*?\n  \}/);
  const cmMatch = src.match(/function cleanMessyMasterRows[\s\S]*?\n  \}/);
  assert.ok(idMatch && cmMatch);
  const ctx = { Math, Number, String, Array, Object, RegExp, isFinite };
  vm.createContext(ctx);
  vm.runInContext([idMatch[0], cmMatch[0]].join("\n"), ctx);

  const res = ctx.cleanMessyMasterRows(
    ["uhid", "age", "dose", "group"],
    [
      ["UHID-101", "45 y 6 m", "500 mg", "Tx"],
      ["UHID-102", "58", "1 g", "Ctrl"],
      ["uhid-101", "45 y 6 m", "500 mg", "Tx"],
      ["UHID-103", "62", "500 mcg", "Tx"],
      ["UHID-104", "-5", "250 mg", "Ctrl"],
      ["Total", "165", "1750", ""],
      ["Average", "55", "583.3", ""]
    ],
    {}
  );
  assert.equal(res.cleanCount, 3);
  assert.equal(res.rejected.length, 4);
  assert.equal(res.convertedDoseUnits, 2); // 1 g -> 1000 mg, 500 mcg -> 0.5 mg
  assert.equal(res.meanAge, 55.17); // (45.5 + 58 + 62) / 3
  assert.equal(res.meanDose, 500.17); // (500 + 1000 + 0.5) / 3
  assert.match(res.rejected[0].reason, /Duplicate patient ID/i);
  assert.match(res.rejected[1].reason, /Impossible age \(-5\)/i);
  assert.match(res.rejected[2].reason, /Summary\/footer row \(Total\)/i);
  assert.match(res.rejected[3].reason, /Summary\/footer row \(Average\)/i);

  // Also test paediatric months-only age
  const paed = ctx.cleanMessyMasterRows(
    ["patient_id", "age", "dose"],
    [["P1", "18 months", "50 mg"], ["P2", "2 yrs", "100 mg"]],
    {}
  );
  assert.equal(paed.cleanCount, 2);
  assert.equal(paed.meanAge, 1.75); // (1.5 + 2) / 2
});

test("v95 IEC junk reference check catches TBD/PENDING/XYZ-123/trailing-0000 consistently in iec, manuscript, and research.js", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-iec.js"), "utf8");
  const reM = src.match(/var JUNK_IEC_RE = .*?;/);
  const fnM = src.match(/function checkJunkIecRef[\s\S]*?\n  \}/);
  assert.ok(reM && fnM, "checkJunkIecRef missing in research-screen-iec.js");
  assert.ok(/getAttribute\("data-rmd-iec-field"\) === "reference"\) \{\s*els\[i\]\.oninput/.test(src), "IEC reference change must re-draw warning live");
  assert.ok(src.includes("cleared() && !isJunkRef"), "IEC screen must hide Keep-the-letter copy when ref is junk");
  const manSrc = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  const rjSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.ok(manSrc.includes("SMD.isJunkIecRef") && manSrc.includes("(?:xyz|abc)[\\s_-]*\\d*"), "manuscript must share widened junk IEC guard");
  assert.ok(rjSrc.includes("SMD.isJunkIecRef") && rjSrc.includes("(?:xyz|abc)[\\s_-]*\\d*"), "research.js Submit must share widened junk IEC guard");
  const fn = new Function("val", reM[0] + "\n" + fnM[0] + "\nreturn checkJunkIecRef(val);");
  for (const bad of ["Aaaaaaa", "TBD", "TBD-0000", "pending", "PENDING-2026", "XYZ-123", "ABC-45", "asdf", "qwerty", "IEC/XXXX/0000", "IEC-0000", "0000", "na"]) {
    assert.equal(fn(bad), true, `Expected junk ref flagged: ${bad}`);
  }
  for (const good of ["IEC/BMCRI/2026/041", "JSS/2023/114", "KMC/IEC/2025/09", "ECR/1234/Inst/KA/2024"]) {
    assert.equal(fn(good), false, `Expected real ref allowed: ${good}`);
  }
});
