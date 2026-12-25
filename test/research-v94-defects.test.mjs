import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchGuidelineRoute } from "../functions/api/research/_guideline_fetch.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("v94 guard: zero user-visible HTTP 4xx/5xx codes across research UI, phase1, gates, and guideline fetch notes", async () => {
  const files = fs.readdirSync(ROOT).filter((f) => /^research.*\.js$/.test(f));
  const leaks = [];
  for (const fn of files) {
    const lines = fs.readFileSync(path.join(ROOT, fn), "utf8").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (/^\s*(\/\/|\*|\/\*)/.test(ln)) continue;
      if (/HTTP[\s-](?:4\d\d|5\d\d)/i.test(ln)) {
        const cleaned = ln.replace(/BLOCKED_BY_HTTP_\d+|FETCH_HTTP_\d+|HTTP_403/g, "");
        if (/HTTP[\s-](?:4\d\d|5\d\d)/i.test(cleaned)) {
          leaks.push(`${fn}:${i + 1}: ${ln.trim().slice(0, 120)}`);
        }
      }
    }
  }
  assert.deepEqual(leaks, [], `User-visible HTTP status code leaks found:\n${leaks.join("\n")}`);

  // Behavioral check on _guideline_fetch.js 403 note
  const res403 = await fetchGuidelineRoute({
    fetchImpl: async () => new Response("Forbidden", { status: 403, headers: { "content-type": "text/html" } })
  }, { url: "https://bmjopen.bmj.com/pages/authors/" });
  const body = await res403.json();
  assert.equal(body.status, "BLOCKED_BY_HTTP_403");
  assert.ok(!/HTTP\s*\d{3}/i.test(body.note), `Raw HTTP code leaked in user-visible note: ${body.note}`);
  assert.match(body.note, /blocked automatic reading/i);
});

test("v94 defect 2: Preview-before-Confirm gate disables empty, enables after preview, re-disables on edit", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  assert.ok(src.includes("guidelineDraftKey"));
  assert.ok(src.includes("hasAnyGuidelineLimit"));
  assert.ok(src.includes("invalidateGuidelinePreview"));
  assert.ok(src.includes('disabled aria-disabled="true"'));
  assert.ok(src.includes("Values changed. Tap Preview limits again before saving."));
  assert.ok(src.includes("Preview first: paste the guidelines paragraph and tap Preview limits"));

  const keyFn = src.match(/function guidelineDraftKey[\s\S]*?\n  \}/);
  const hasFn = src.match(/function hasAnyGuidelineLimit[\s\S]*?\n  \}/);
  assert.ok(keyFn && hasFn);
  const ctx = { String, Boolean };
  vm.createContext(ctx);
  vm.runInContext([keyFn[0], hasFn[0]].join("\n"), ctx);

  // State 1: Empty placeholder fields -> blocked
  assert.equal(ctx.hasAnyGuidelineLimit({ maxAbstractWords: "", maxMainWords: "", maxReferences: "", referenceStyle: "" }), false);

  // State 2: Preview fills real values -> matches key -> enabled
  const txt = "Structured abstract should not exceed 250 words. Main text maximum of 3,500 words excluding references.";
  const previewKey = ctx.guidelineDraftKey(txt, "https://example.org", 250, 3500, "", "");
  assert.equal(ctx.hasAnyGuidelineLimit({ maxAbstractWords: 250, maxMainWords: 3500 }), true);
  assert.equal(previewKey === ctx.guidelineDraftKey(txt, "https://example.org", 250, 3500, "", ""), true);

  // State 3: User edits main word limit after preview -> key changes -> re-disabled!
  const editedKey = ctx.guidelineDraftKey(txt, "https://example.org", 250, 4000, "", "");
  assert.notEqual(previewKey, editedKey);
});

test("v94 fresh messy-input hunt: Excel formula errors, '54 yrs', '1,000 mg', '100 mg/day', and missing tokens", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  const idMatch = src.match(/function isIdColumnName[\s\S]*?\n  \}/);
  const cmMatch = src.match(/function cleanMessyMasterRows[\s\S]*?\n  \}/);
  assert.ok(idMatch && cmMatch);
  const ctx = { Math, Number, String, Array, Object, RegExp, isFinite };
  vm.createContext(ctx);
  vm.runInContext([idMatch[0], cmMatch[0]].join("\n"), ctx);

  const res = ctx.cleanMessyMasterRows(
    ["patient_id", "age", "dose", "group"],
    [
      ["P001", "54 yrs", "100 mg/day", "Tx"],
      ["P002", "#REF!", "80 mg", "Ctrl"],
      ["P003", "60", "#DIV/0!", "Tx"],
      ["P004", "48 years", "1,000 mg", "Ctrl"],
      ["P005", "N/A", "nil", "Tx"],
      ["P006", "52 y", "200 mg BD", "Ctrl"]
    ],
    {}
  );
  assert.equal(res.cleanCount, 3);
  assert.equal(res.rejected.length, 3);
  assert.equal(res.normalizedUnits, 6);
  assert.equal(res.meanAge, 51.33); // (54 + 48 + 52) / 3
  assert.equal(res.meanDose, 433.33); // (100 + 1000 + 200) / 3
  assert.match(res.rejected[0].reason, /Broken Excel formula \(#REF!\).*Paste Values/i);
  assert.match(res.rejected[1].reason, /Broken Excel formula \(#DIV\/0!\).*Paste Values/i);
  assert.match(res.rejected[2].reason, /Missing value \(N\/A\)/i);
});
