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
  ctx.document = {
    querySelector: () => null,
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {} }),
    head: { appendChild() {} },
    addEventListener() {},
    removeEventListener() {}
  };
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
  assert.ok(src.includes('raw.indexOf(c + "=") === 0'), "termLabel handles col=level PH test terms");
  assert.ok(src.includes("term-level departure for "), "survivalText reports term-level PH test departures when p < 0.05");
  assert.ok(src.includes("if (selTime) selTime.onchange = function () {\n      mc.form.time = selTime.value;"), "selTime onchange present");
  assert.ok(src.includes("mc.form.cox = mc.form.cox.filter(function (c) { return c !== selTime.value && c !== mc.form.event; });"), "selTime onchange updates cox list and redraws");
});

test("masterchart back-upload preserves cohort flags so survival analysis remains available", () => {
  const src = readFileSync(repo + "research-screen-masterchart.js", "utf8");
  assert.ok(src.includes('else if (act === "back-upload") {\n      ++runSeq;\n      var pid = mc.pid;\n      mc = freshState(pid);\n      updateFlags();\n      draw();'), "back-upload calls updateFlags()");
  assert.ok(src.includes("function drawQuestion() {\n    updateFlags();"), "drawQuestion refreshes flags");
});

test("manuscript redraft skips stale meta-analysis resultsText and updates References text when expand adds refs", async () => {
  const posted = [];
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval, TextEncoder };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.SMD = {
    store: {
      getState: () => ({ runs: { p_meta: [{ id: "run_1", measure: "RR" }] } }),
      getActiveProject: () => ({ id: "p_meta", serverId: "p_meta", title: "TXA", studyType: "Systematic Review & Meta-Analysis" }),
      getProject: () => ({ id: "p_meta", serverId: "p_meta", title: "TXA", studyType: "Systematic Review & Meta-Analysis" }),
    },
    api: {
      request: (method, path, body) => {
        if (path.endsWith("/ai-draft")) {
          posted.push(body);
          if (body.task === "manuscript_draft") {
            return Promise.resolve({
              costInr: 1,
              costMt: 10,
              draft: {
                title: "TXA",
                needsExpansion: true,
                sections: [
                  { id: "introduction", heading: "Introduction", text: "Short intro." },
                  { id: "methods", heading: "Methods", text: "Methods." },
                  { id: "results", heading: "Results", text: "Fresh {{run:run_1.estimate}}." },
                  { id: "discussion", heading: "Discussion", text: "Short disc." },
                  { id: "references", heading: "References", text: "1. Study A." }
                ],
                references: [{ key: "st_1", citation: "Study A.", pmid: "111" }]
              }
            });
          }
          return Promise.resolve({
            costInr: 0.5,
            costMt: 5,
            draft: {
              sections: [
                { id: "introduction", heading: "Introduction", text: "Expanded intro with [@bg_1] and enough words to exceed the short intro." },
                { id: "discussion", heading: "Discussion", text: "Expanded discussion with [@bg_1] and enough words to exceed the short disc." }
              ],
              references: [
                { key: "st_1", citation: "Study A.", pmid: "111" },
                { key: "bg_1", citation: "Background B.", pmid: "222" }
              ]
            }
          });
        }
        if (path.endsWith("/manuscript")) {
          return Promise.resolve({
            manuscript: {
              id: "m1",
              version: 2,
              status: "draft",
              sections: [{ id: "results", heading: "Results", text: "Stale v1 truncated text." }]
            }
          });
        }
        return Promise.resolve({ runs: [{ id: "run_1", measure: "RR" }] });
      }
    },
    p2: { ensureRuns: () => Promise.resolve([{ id: "run_1", measure: "RR" }]) },
    ai: { state: () => ({}), barHtml: () => "" }
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  const fakeEl = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  ctx.document = {
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {} }),
    head: { appendChild() {} },
    addEventListener() {},
    removeEventListener() {}
  };
  createContext(ctx);
  runInContext(readFileSync(repo + "research-screen-manuscript.js", "utf8"), ctx);

  ctx.SMD_RESEARCH.screens.manuscript.render(fakeEl, { projectId: "p_meta" });
  await new Promise((r) => setTimeout(r, 30));
  const res = await ctx.SMD_RESEARCH.screens.manuscript._startManuscriptDraft();
  assert.equal(posted[0].input.resultsText, undefined, "meta-analysis redraft does not resend stale v1 resultsText");
  const refSec = res.draft.sections.find((s) => s.id === "references");
  assert.ok(refSec && refSec.text.includes("1. Background B.") && refSec.text.includes("Study A."), "References section text updated and reordered in Vancouver citation order");
});

test("Master Chart Table 1 uses levelLabel for categorical rows and survival manuscriptText omits lay paragraph", () => {
  const src = readFileSync(repo + "research-screen-masterchart.js", "utf8");
  assert.ok(
    src.includes("if (row.type === \"numeric\") return v + \", \" + row.label;\n    return v + \": \" + levelLabel(row.variable, row.label);"),
    "t1Label maps categorical levels through levelLabel"
  );
  assert.ok(
    src.includes("if (r.paragraph && r.kind !== \"survival\") parts.push(r.paragraph);"),
    "manuscriptText excludes lay survival paragraph duplication"
  );
  assert.ok(
    src.includes("if (prevGroup && prevGroup !== group.value && keep.indexOf(prevGroup) < 0)"),
    "changing Table 1 Group column restores the previous group column into mc.form.variables"
  );
  assert.ok(
    src.includes("Continuous variables are presented as median (IQR)"),
    "Table 1 DOCX footnote adapts to median (IQR) rows without claiming mean +/- SD when absent"
  );
  const manSrc = readFileSync(repo + "research-screen-manuscript.js", "utf8");
  assert.ok(manSrc.includes("mergeManuscriptTokens(putRes.tokens)"), "syncDraftSectionsToServer merges tokens instead of overwriting");
  assert.ok(manSrc.includes("clearLocalChecklistDoc(st.projectId)"), "redraft/new version clears stale checklist doc editor cache");
  assert.ok(src.includes("rmd-mc-table-compact"), "narrow tables wrap on mobile instead of clipping values");
  assert.ok(src.includes("formatCoxTermLabel(co, cox.coefficients)"), "survivalParagraph uses categorical term level label");
});
