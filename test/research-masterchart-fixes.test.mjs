import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const repo = fileURLToPath(new URL("../", import.meta.url));

function extractZipEntry(bytes, targetName) {
  const buf = Buffer.from(bytes);
  let off = 0;
  while (off + 30 <= buf.length) {
    if (buf.readUInt32LE(off) !== 0x04034b50) break;
    const comp = buf.readUInt16LE(off + 8);
    const csize = buf.readUInt32LE(off + 18);
    const nlen = buf.readUInt16LE(off + 26);
    const elen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nlen).toString("utf8");
    const dataStart = off + 30 + nlen + elen;
    const raw = buf.subarray(dataStart, dataStart + csize);
    if (name === targetName) {
      return comp === 8 ? inflateRawSync(raw).toString("utf8") : raw.toString("utf8");
    }
    off = dataStart + csize;
  }
  return null;
}

test("docxFromSections converts inline **bold** markers into Word <w:b/> runs", () => {
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval, TextEncoder };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.SMD = {
    store: { getState: () => ({ runs: {} }), getActiveProject: () => ({ id: "p1", serverId: "p1" }) },
    api: { request: () => Promise.resolve(null) },
    p2: {}, ai: { state: () => ({}) }
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.document = { querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  createContext(ctx);
  runInContext(readFileSync(repo + "research-screen-manuscript.js", "utf8"), ctx);

  const bytes = ctx.SMD.docxFromSections("Cohort Paper", [
    { id: "abstract", heading: "Abstract", text: "**Background:** Cohort study. **Results:** 299 patients." }
  ]);
  const xml = extractZipEntry(bytes, "word/document.xml");
  assert.ok(xml, "word/document.xml exists");
  assert.equal(xml.indexOf("**"), -1, "no raw ** markdown markers remain in DOCX XML");
  assert.ok(xml.includes("<w:rPr><w:b/></w:rPr><w:t xml:space=\"preserve\">Background:</w:t>"), "Background: rendered as bold run");
  assert.ok(xml.includes("<w:rPr><w:b/></w:rPr><w:t xml:space=\"preserve\">Results:</w:t>"), "Results: rendered as bold run");
});

test("masterchart survivalText avoids double 'p = p =' and survival summary covers all Cox terms without 'people who got'", () => {
  const src = readFileSync(repo + "research-screen-masterchart.js", "utf8");
  assert.equal(src.indexOf("Log-rank p = "), -1, "no double p = prefix before pStr()");
  assert.ok(src.includes("Log-rank \" + pStr(r.lr.p)"), "Log-rank uses single pStr prefix");
  assert.ok(src.includes("humanColumnLabel(r.sgroup)"), "survivalText names the grouping variable using human label");
  assert.ok(src.includes("function survivalParagraph(cox, eventName)"), "shared survivalParagraph helper exists");
  assert.ok(src.includes("riskFactor: true"), "survivalParagraph sets riskFactor: true");
});

test("primary study types show primary-study Methods and Results hints instead of meta-analysis wording", () => {
  const src = readFileSync(repo + "research-screen-manuscript.js", "utf8");
  assert.ok(src.includes("PRIMARY_IMRAD_HINTS"), "primary IMRAD hints table defined");
  assert.ok(src.includes("Study design, setting, participants, variables, and statistical analysis."), "primary Methods hint present");
  assert.ok(src.includes("Participant characteristics and main study findings."), "primary Results hint present");
});

test("masterchart termLabel trims colon level spacing and survival time/event onchange redraws Cox checklist", () => {
  const src = readFileSync(repo + "research-screen-masterchart.js", "utf8");
  assert.ok(src.includes("raw.slice(c.length + 1).trim()"), "termLabel trims space after colon in binary terms");
  assert.ok(src.includes("if (selTime) selTime.onchange = function () {\n      mc.form.time = selTime.value;"), "selTime onchange present");
  assert.ok(src.includes("mc.form.cox = mc.form.cox.filter(function (c) { return c !== selTime.value && c !== mc.form.event; });"), "selTime onchange updates cox list and redraws");
});
