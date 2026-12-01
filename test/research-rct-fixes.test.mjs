/* test/research-rct-fixes.test.mjs
 * Regression tests for Phase 8 RCT beginner end-to-end fixes:
 * - Randomise screen uses --rmd-* theme tokens (no hardcoded dark #071318) and has beginner glosses
 * - CONSORT SVG supports light theme + hasData helper and preserves 740x560 viewBox
 * - ResearchMD More menu surfaces CONSORT for RCT projects; step banner wraps on mobile
 * - Master Chart hides "My controls were matched" for RCTs and surfaces CONSORT flow
 * - Sample size twoProportions uses neutral "an outcome rate" default
 * - Checklist engine maps ctri, randomise, consort, masterchart for CONSORT 2025
 * - _ai_draft.js RCT guidance covers sequence generation, concealment, implementation, and Data availability
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");

function makeSandbox() {
  const ls = new Map();
  const win = {
    document: {
      body: { classList: { contains: () => false } },
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      removeEventListener: () => {},
      createElement: () => ({}),
      getElementById: () => null,
      head: { appendChild: () => {} }
    },
    location: { origin: "https://stewardmd.in", search: "" },
    localStorage: {
      getItem: (k) => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => ls.set(k, String(v))
    },
    Promise, Error, Object, Array, RegExp, String, JSON, Math, Number, Date,
    setTimeout, clearTimeout, addEventListener: () => {}, navigator: {}
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  const ctx = vm.createContext(win);
  vm.runInContext(read("research.js"), ctx);
  vm.runInContext(read("research-samplesize.js"), ctx);
  vm.runInContext(read("research-screen-randomise.js"), ctx);
  vm.runInContext(read("research-screen-consort.js"), ctx);
  vm.runInContext(read("research-checklist.js"), ctx);
  return win;
}

describe("Phase 8 RCT beginner fixes", () => {
  test("Randomise screen uses theme tokens instead of hardcoded dark colors", () => {
    const win = makeSandbox();
    win.SMD_RESEARCH.store = {
      getActiveProject: () => ({ id: "prj_rct", serverId: "prj_rct", title: "Zinc RCT", studyType: "Randomized Controlled Trial" })
    };
    const container = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
    win.SMD_RESEARCH.screens.randomise.render(container);
    const html = container.innerHTML;
    for (const bad of ["#071318", "#0D1D23", "#1f363d", "#42CDB5", "#8ea3a6", "#ff6b6b", "#ff8787", "color:#fff"]) {
      assert.ok(html.indexOf(bad) < 0, "Randomise HTML must not hardcode " + bad);
    }
    assert.ok(html.indexOf("var(--rmd-panel)") >= 0);
    assert.ok(html.indexOf("var(--rmd-ink)") >= 0);
    assert.ok(html.indexOf("var(--rmd-fill)") >= 0);
    assert.ok(html.indexOf('data-rmd="open-consort"') >= 0, "Randomise links to CONSORT flow");
    assert.ok(html.indexOf("small groups like 4, 6 to keep arms balanced") >= 0, "Beginner gloss present");
  });

  test("CONSORT SVG renders journal-safe light mode and preserves viewBox", () => {
    const win = makeSandbox();
    const api = win.SMD_RESEARCH_CONSORT;
    assert.equal(api.hasData({ assessed: 0, randomised: 0 }), false);
    assert.equal(api.hasData({ assessed: 156, randomised: 140 }), true);
    const lightSvg = api.generateSvg({ assessed: 156, excluded: 16, randomised: 140, nameA: "Zinc", allocatedA: 70, analysedA: 70, nameB: "Placebo", allocatedB: 70, analysedB: 70 }, { theme: "light" });
    assert.ok(lightSvg.includes("background:#ffffff"), "light SVG uses white background");
    assert.ok(lightSvg.includes('viewBox="0 0 740 560"'), "light SVG keeps 740x560 viewBox");
  });

  test("research.js More menu includes consort for RCT and step banner wraps text inside compact height", () => {
    const src = read("research.js");
    assert.ok(src.includes('if (studyKey(proj) === "rct") moreTabs.push("consort");'));
    assert.ok(src.includes("-webkit-line-clamp: 2") && src.includes("white-space: normal"));
  });

  test("research-samplesize twoProportions uses neutral outcome rate default", () => {
    const win = makeSandbox();
    const res = win.SMD_RESEARCH_SAMPLESIZE.twoProportions({ p1: 0.55, p2: 0.78, alpha: 0.05, power: 0.80, dropout: 0.10 });
    assert.ok(res.paragraph.includes("Assuming an outcome rate of 55%"), "neutral wording used by default");
    assert.ok(!res.paragraph.includes("complication rate"), "does not hardcode complication rate");
  });

  test("research-checklist fills CONSORT 2025 ctri, randomise, consort, and masterchart fields", () => {
    const win = makeSandbox();
    const cl = JSON.parse(read("data/research-checklists/consort2025.json"));
    const filled = win.SMD_RESEARCH_CHECKLIST.fill(cl, {
      project: { title: "Zinc RCT", studyType: "Randomized Controlled Trial" },
      ctri: { status: "registered", ctriNumber: "CTRI/2026/08/074512", date: "2026-08-05" },
      randomise: {
        fingerprint: { fingerprint: "a7ad100a73d0012b4defb0ee", arms: ["Oral Zinc", "Placebo"], ratio: "1:1", blockSizes: "4, 6", n: 140 },
        blinding: { paragraph: "Participants, care providers, and outcome assessors were blinded using identical tablets." }
      },
      consort: { assessed: 156, excluded: 16, randomised: 140, nameA: "Oral Zinc", allocatedA: 70, analysedA: 70, nameB: "Placebo", allocatedB: 70, analysedB: 70 },
      masterchart: { rowCount: 140, analyses: { table1: true, logistic: true } },
      manuscript: {
        title: "Zinc RCT",
        sections: [{ heading: "Declarations", text: "**Data availability:** De-identified participant data are available upon reasonable request." }]
      }
    });
    const byNum = Object.fromEntries(filled.items.map((it) => [String(it.num), it]));
    for (const num of ["3", "5", "18", "19", "20", "21", "23", "24"]) {
      assert.equal(byNum[num].status, "auto", "CONSORT item " + num + " should auto-fill");
    }
  });

  test("_ai_draft.js RCT guidance requires sequence generation, concealment, implementation, and Data availability", () => {
    const src = read("functions/api/research/_ai_draft.js");
    assert.ok(src.includes("Follow CONSORT 2025 reporting for randomised controlled trials"));
    assert.ok(src.includes("random sequence generation"));
    assert.ok(src.includes("allocation concealment mechanism"));
    assert.ok(src.includes("randomisation implementation"));
    assert.ok(src.includes("never omit Data availability"));
  });

  test("svgToPngBytes updates root <svg> dimensions without mutating child <rect height>", () => {
    const src = read("research-screen-manuscript.js");
    assert.ok(src.includes("cleanSvg.replace(/<svg\\b([^>]*)>/"), "updates only the root <svg> element attributes");
    assert.ok(!src.includes('cleanSvg.replace(/\\bheight="[^"]*"/'), "must not rewrite descendant rect height");
  });
});
