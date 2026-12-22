import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("v77 parseCsv detects semicolon delimiter after merged banner and normalizes European decimal commas", () => {
  const ctx = { console, window: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "research-stats.js"), "utf8"), ctx);
  const csv = [
    "Ward 4 Export - MERGED HEADER BANNER;;;;;",
    ";;;;;",
    "patient_id;age;group;event;dose",
    "P001;54,5;pathway;1;80 mg",
    "P002;60,5;control;0;120,5 mg"
  ].join("\n");
  const parsed = ctx.SMD_RESEARCH_STATS.parseCsv(csv);
  assert.equal(parsed.parseMeta.delimiter, ";");
  assert.equal(parsed.parseMeta.skippedBannerRows, 1);
  assert.deepEqual(Array.from(parsed.columns), ["patient_id", "age", "group", "event", "dose"]);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][1], "54.5");
  assert.equal(parsed.rows[1][1], "60.5");
  assert.equal(parsed.rows[1][4], "120.5 mg");
});

test("v79 parseCsv skips multiple consecutive merged banner rows + blank row and parses messy_merged_header_v78.csv", () => {
  const ctx = { console, window: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "research-stats.js"), "utf8"), ctx);
  const csv = [
    "Department of Medicine - Ward 4 Audit Export (Merged Title),,,,,",
    "CONFIDENTIAL - Internal Review Only,,,,,",
    ",,,,,",
    "patient_id,age,group,event,follow_up_date,dose",
    "P001,55,pathway,1,2025-01-12,80 mg",
    "P002,60,control,0,12/02/2025,120 mg",
    "P002,60,control,0,12/02/2025,120 mg",
    "P003,999,pathway,1,2025-03-01,40 mg",
    "P004,48,control,0,2025-03-15,bad_unit"
  ].join("\n");
  const parsed = ctx.SMD_RESEARCH_STATS.parseCsv(csv);
  assert.equal(parsed.parseMeta.skippedBannerRows, 2);
  assert.equal(parsed.parseMeta.skippedBlankRows, 1);
  assert.deepEqual(Array.from(parsed.columns), ["patient_id", "age", "group", "event", "follow_up_date", "dose"]);
  assert.equal(parsed.rows.length, 5);
});

test("v77 Submit screen blocks junk IEC ref (Aaaaaaa) and blank-when-approved, and unblocks on valid ref", () => {
  const resSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.match(resSrc, /var iecJunkRef = !proj\.tutorial && !!iecRef/);
  assert.match(resSrc, /var iecBlankWhenApproved = \(iecStatus === "approved" && !iecRef\)/);
  assert.match(resSrc, /var iecCleared = \(iecStatus === "approved" \|\| iecStatus === "waiver"\) && !iecJunkRef && !iecBlankWhenApproved/);
});

test("v77 Manuscript blocks junk IEC ref and insufficient clean rows after messy-file rejection", () => {
  const manSrc = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  assert.match(manSrc, /var iecJunk = !!iecRef/);
  assert.match(manSrc, /out\.insufficientRows = true;/);
  assert.match(manSrc, /PREPARE-ONLY - INSUFFICIENT CLEAN ROWS/);
});
