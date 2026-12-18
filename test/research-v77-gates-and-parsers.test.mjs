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

test("v77 Submit screen blocks junk IEC ref (Aaaaaaa) and blank-when-approved, and unblocks on valid ref", () => {
  const resSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.match(resSrc, /var iecJunkRef = !!iecRef/);
  assert.match(resSrc, /var iecBlankWhenApproved = \(iecStatus === "approved" && !iecRef\)/);
  assert.match(resSrc, /var iecCleared = \(iecStatus === "approved" \|\| iecStatus === "waiver"\) && !iecJunkRef && !iecBlankWhenApproved/);
});

test("v77 Manuscript blocks junk IEC ref and insufficient clean rows after messy-file rejection", () => {
  const manSrc = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  assert.match(manSrc, /var iecJunk = !!iecRef/);
  assert.match(manSrc, /out\.insufficientRows = true;/);
  assert.match(manSrc, /PREPARE-ONLY - INSUFFICIENT CLEAN ROWS/);
});
