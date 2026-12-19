import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripHtmlToText, extractGuidelineLimits, fetchGuidelineRoute } from "../functions/api/research/_guideline_fetch.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadPhase1() {
  const ctx = { console, Math, Date, RegExp, Object, Array, String, Number, Boolean, isNaN, isFinite, parseInt, parseFloat, JSON, Uint8Array };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.SMD_RESEARCH = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "research-phase1-guided.js"), "utf8"), ctx);
  return ctx.SMD_RESEARCH.phase1;
}

test("v93 _guideline_fetch strips HTML and extracts real journal limits", () => {
  const html = `
    <html><head><style>body{color:red}</style><script>alert(1)</script></head>
    <body><h1>Instructions for Authors</h1>
    <p>Original Articles: Structured abstract should not exceed 250 words. Main text maximum of 3,500 words excluding references.</p>
    <p>Maximum of 40 references in Vancouver style. Up to 5 tables and 4 figures.</p></body></html>
  `;
  const plain = stripHtmlToText(html);
  assert.ok(!plain.includes("alert(1)"));
  assert.ok(!plain.includes("color:red"));
  const lim = extractGuidelineLimits(plain);
  assert.equal(lim.maxAbstractWords, 250);
  assert.equal(lim.maxMainWords, 3500);
  assert.equal(lim.maxReferences, 40);
  assert.equal(lim.maxTables, 5);
  assert.equal(lim.maxFigures, 4);
  assert.equal(lim.referenceStyle, "vancouver");
});

test("v93 _guideline_fetch rejects SSRF/http URLs and reports HTTP 403 honestly", async () => {
  const badRes = await fetchGuidelineRoute({}, { url: "http://localhost:8080/secret" });
  assert.equal(badRes.status, 400);
  const ipRes = await fetchGuidelineRoute({}, { url: "https://192.168.1.1/guidelines" });
  assert.equal(ipRes.status, 400);

  const res403 = await fetchGuidelineRoute({
    fetchImpl: async () => new Response("Forbidden", { status: 403, headers: { "content-type": "text/html" } })
  }, { url: "https://bmjopen.bmj.com/pages/authors" });
  const body403 = await res403.json();
  assert.equal(body403.status, "BLOCKED_BY_HTTP_403");
  assert.equal(body403.httpStatus, 403);
  assert.equal(body403.sha256, "");
  assert.match(body403.note, /paste\/upload/i);

  const res200 = await fetchGuidelineRoute({
    fetchImpl: async () => new Response("<p>Structured abstract max 300 words. Manuscript maximum of 4,000 words. Up to 50 references, Vancouver style.</p>", { status: 200, headers: { "content-type": "text/html" } })
  }, { url: "https://www.ijmr.org.in/authors" });
  const body200 = await res200.json();
  assert.equal(body200.status, "CAPTURED_LIVE_200");
  assert.match(body200.sha256, /^[0-9a-f]{64}$/);
  assert.equal(body200.extractedLimits.maxAbstractWords, 300);
  assert.equal(body200.extractedLimits.maxMainWords, 4000);
  assert.equal(body200.extractedLimits.maxReferences, 50);
  assert.equal(body200.extractedLimits.referenceStyle, "vancouver");
});

test("v93 phase1 parseGuidelineLimitsFromText matches server parser", () => {
  const p1 = loadPhase1();
  const sample = "Case Report: 200-word abstract. Main text limit 1,500 words, maximum of 15 references (AMA style).";
  const lim = p1.parseGuidelineLimitsFromText(sample);
  assert.equal(lim.maxAbstractWords, 200);
  assert.equal(lim.maxMainWords, 1500);
  assert.equal(lim.maxReferences, 15);
  assert.equal(lim.referenceStyle, "ama");
});

test("v93 masterchart handles photo/PDF rejection, Hindi/typo headers, and case/row duplicates", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  assert.ok(src.includes("detectNonTableKind"));
  assert.ok(src.includes("NON_TABLE_HINT"));
  assert.ok(src.includes("isHindiDirectPhiName"));
  assert.ok(src.includes("seenRowKeys"));
  assert.ok(src.includes("pid.toLowerCase().replace"));

  // Extract the pure helpers directly to run behavioral assertions
  const idMatch = src.match(/function isIdColumnName[\s\S]*?\n  \}/);
  const hiMatch = src.match(/function isHindiDirectPhiName[\s\S]*?\n  \}/);
  const dtMatch = src.match(/function detectNonTableKind[\s\S]*?\n  \}/);
  const cmMatch = src.match(/function cleanMessyMasterRows[\s\S]*?\n  \}/);
  assert.ok(idMatch && hiMatch && dtMatch && cmMatch);

  const ctx = { Math, Number, String, Array, Object, RegExp, isFinite };
  vm.createContext(ctx);
  vm.runInContext([idMatch[0], hiMatch[0], dtMatch[0], cmMatch[0]].join("\n"), ctx);

  // Photo / PDF / legacy .xls / binary magic bytes rejected cleanly
  assert.equal(ctx.detectNonTableKind("ward_photo.jpg", "image/jpeg", ""), "photo or image");
  assert.equal(ctx.detectNonTableKind("table_shot.png", "", ""), "photo or image");
  assert.equal(ctx.detectNonTableKind("scan.pdf", "application/pdf", ""), "PDF document");
  assert.equal(ctx.detectNonTableKind("renamed.csv", "text/csv", "%PDF-1.4\n..."), "PDF document");
  assert.equal(ctx.detectNonTableKind("renamed.csv", "text/csv", "\x89PNG\r\n\x1a\n\x00\x00"), "photo or image");
  assert.match(ctx.detectNonTableKind("old.xls", "", ""), /\.xls/);
  assert.equal(ctx.detectNonTableKind("clean.csv", "text/csv", "patient_id,age\nP001,50"), "");

  // Hindi headers: ID flagged, PHI flagged, impossible age rejected, duplicate row rejected
  assert.equal(ctx.isIdColumnName("रोगी_आईडी"), true);
  assert.equal(ctx.isIdColumnName("Ptnt ID"), true);
  assert.equal(ctx.isHindiDirectPhiName("नाम"), true);
  assert.equal(ctx.isHindiDirectPhiName("मोबाइल"), true);

  const hiRes = ctx.cleanMessyMasterRows(
    ["रोगी_आईडी", "आयु (वर्ष)", "खुराक", "लिंग"],
    [
      ["P001", "54", "100 mg", "पुरुष"],
      ["P002", "60", "80 mg", "महिला"],
      ["p002 ", "60", "80 mg", "महिला"],
      ["P003", "155", "50 mg", "पुरुष"]
    ],
    {}
  );
  assert.equal(hiRes.cleanCount, 2);
  assert.equal(hiRes.rejected.length, 2);
  assert.equal(hiRes.meanAge, 57);
  assert.equal(hiRes.meanDose, 90);

  // Typo headers + case/space duplicate IDs
  const typoRes = ctx.cleanMessyMasterRows(
    ["Ptnt ID", "Aeg (yrs)", "Doss"],
    [
      ["p001 ", "50", "100 mg"],
      ["P001", "50", "100 mg"],
      ["P002", "60", "120 mg"],
      ["P003", "999", "50 mg"]
    ],
    {}
  );
  assert.equal(typoRes.cleanCount, 2);
  assert.equal(typoRes.rejected.length, 2);
  assert.equal(typoRes.meanAge, 55);
  assert.equal(typoRes.meanDose, 110);

  // Exact full-row duplicates even with NO ID column
  const noIdRes = ctx.cleanMessyMasterRows(
    ["age", "sex", "outcome"],
    [["55", "M", "1"], ["55", "M", "1"], ["65", "F", "0"]],
    {}
  );
  assert.equal(noIdRes.cleanCount, 2);
  assert.equal(noIdRes.rejected.length, 1);
  assert.match(noIdRes.rejected[0].reason, /Exact duplicate row/);
});

test("v93 invite cards mask tokens by default and keep 0/3 pilot honesty", () => {
  const scr = fs.readFileSync(path.join(ROOT, "research-screen-screening.js"), "utf8");
  const prj = fs.readFileSync(path.join(ROOT, "research-screen-projects.js"), "utf8");
  const man = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  assert.ok(scr.includes("Team &amp; dual-screening invites"));
  assert.ok(scr.includes("/invitations/accept"));
  assert.ok(scr.includes("[hidden]"));
  assert.ok(prj.includes("Pilot invite readiness (external doctors: 0/3)"));
  assert.ok(prj.includes("rmd_pilot_invite=[REDACTED]"));
  assert.ok(man.includes("readiness-fetch-guideline-url"));
  assert.ok(man.includes("rmd_qf_guideline_file"));
  assert.ok(man.includes("Confirm &amp; Bind Guidelines"));
});
