/* Unit tests for STROBE participant flow screen, arithmetic checks, SVG,
 * observational-only gating, RMDStore persistence, and DOCX integration.
 * No em or en dashes.
 * Run:
 *   node --test test/research-strobe.test.mjs
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";
import { inflateRawSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const require = createRequire(import.meta.url);

const Strobe = require("../research-screen-strobe.js");
const RMDStore = require("../research-idb.js");
const contracts = require("../research-contracts.js");

function createShellSandbox(studyType) {
  const ls = new Map();
  const idb = new Map();
  const win = {
    document: {
      querySelector: function () { return null; },
      querySelectorAll: function () { return []; },
      addEventListener: function () {},
      removeEventListener: function () {},
      createElement: function () { return { id: "", style: {}, setAttribute: function () {} }; },
      getElementById: function () { return null; },
      head: { appendChild: function () {} },
      body: { appendChild: function () {}, classList: { add: function () {}, remove: function () {} } }
    },
    location: { origin: "https://stewardmd.in", search: "" },
    localStorage: {
      getItem: function (k) { return ls.has(k) ? ls.get(k) : null; },
      setItem: function (k, v) { ls.set(k, String(v)); }
    },
    RMDStore: {
      get: async function (pid, kind, id) { return idb.get(pid + "|" + kind + "|" + id) || null; },
      put: async function (pid, kind, id, val) { idb.set(pid + "|" + kind + "|" + id, val); }
    },
    Promise, Error, Object, Array, RegExp, String, JSON, Math, Number, Boolean,
    parseInt, parseFloat, isNaN, isFinite,
    setTimeout, clearTimeout,
    addEventListener: function () {},
    navigator: {}
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  const ctx = vm.createContext(win);
  vm.runInContext(read("research-contracts.js"), ctx);
  vm.runInContext(read("research.js"), ctx);
  vm.runInContext(read("research-screen-strobe.js"), ctx);
  win.SMD_RESEARCH.store = {
    getActiveProject: function () {
      return { id: "prj_obs", serverId: "prj_obs", title: "Obs test", studyType: studyType };
    },
    getState: function () { return { syncState: "synced", offlineQueue: [] }; },
    getQueue: function () { return []; }
  };
  return { win, ctx, idb };
}

function parseZipEntries(bytes) {
  const buf = Buffer.from(bytes);
  const entries = {};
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
    entries[name] = comp === 8 ? inflateRawSync(raw) : raw;
    off = dataStart + csize;
  }
  return entries;
}

describe("STROBE flow model, validation, SVG, and DOCX", () => {
  test("source stays ES5 and contains no em or en dashes", () => {
    const src = read("research-screen-strobe.js");
    for (const tok of ["=>", "let ", "const ", "class ", "`", "async", "await", "\u2014", "\u2013"]) {
      assert.equal(src.indexOf(tok), -1, "research-screen-strobe.js must not contain " + tok);
    }
  });

  test("contracts and RMDStore register strobe record kind", async () => {
    assert.ok(contracts.STORE_KINDS.indexOf("strobe") >= 0, "STORE_KINDS includes strobe");
    assert.equal(contracts.STEP_LABELS.strobe, "STROBE flow");
    await RMDStore._setBackend({ records: {}, local: {} });
    const sample = { potentiallyEligible: "300", examinedForEligibility: "260", excludedTotal: "40", confirmedEligible: "220" };
    await RMDStore.put("prj_s1", "strobe", "flow", sample);
    const got = await RMDStore.get("prj_s1", "strobe", "flow");
    assert.deepEqual(got, sample);
  });

  test("empty flow starts blank with no demo counts, no 0 in empty SVG boxes, and no false warning", () => {
    const d = Strobe.emptyFlowData({ studyType: "Cohort study" });
    assert.equal(d.potentiallyEligible, "");
    assert.equal(d.examinedForEligibility, "");
    assert.equal(d.excludedTotal, "");
    assert.deepEqual(d.excludedReasons, []);
    assert.equal(d.confirmedEligible, "");
    assert.equal(d.includedInStudy, "");
    assert.equal(d.completedFollowUp, "");
    assert.equal(d.lostToFollowUpTotal, "");
    assert.deepEqual(d.lostToFollowUpReasons, []);
    assert.equal(d.analysed, "");
    assert.equal(Strobe.hasData(d), false);

    const arith = Strobe.checkArithmetic(d);
    assert.equal(arith.empty, true);
    assert.equal(arith.ok, true);
    assert.equal(arith.warnings.length, 0);

    const svg = Strobe.generateSvg(d);
    assert.doesNotMatch(svg, /n = 0/, "empty boxes render blank, not 0");
    assert.doesNotMatch(svg, />0<\/text>/, "no bare 0 rendered in empty boxes");

    // Explicit zero entered by user renders n = 0
    const withZero = { ...d, excludedTotal: "0" };
    assert.equal(Strobe.hasData(withZero), true);
    const svgZero = Strobe.generateSvg(withZero);
    assert.match(svgZero, /data-count-for="excludedTotal">n = 0<\/text>/);
  });

  test("arithmetic checks validate every stage and warn without auto-fixing", () => {
    const balanced = {
      potentiallyEligible: "400",
      examinedForEligibility: "320",
      excludedTotal: "70",
      excludedReasons: [
        { reason: "Incomplete records", count: "45" },
        { reason: "Age under 18", count: "25" }
      ],
      confirmedEligible: "250",
      includedInStudy: "230",
      completedFollowUp: "210",
      lostToFollowUpTotal: "20",
      lostToFollowUpReasons: [
        { reason: "Moved away", count: "12" },
        { reason: "Withdrew", count: "8" }
      ],
      analysed: "210"
    };
    const okRes = Strobe.checkArithmetic(balanced);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.empty, false);
    assert.equal(okRes.warnings.length, 0);

    // Examined > potentially eligible
    const badExam = { ...balanced, examinedForEligibility: "450" };
    const r1 = Strobe.checkArithmetic(badExam);
    assert.equal(r1.ok, false);
    assert.ok(r1.warnings.some((w) => /Examined for eligibility \(450\) exceeds potentially eligible \(400\)/.test(w)));
    assert.equal(badExam.examinedForEligibility, "450", "never auto-fixes input");

    // Examined != excluded + confirmed
    const badSplit = { ...balanced, confirmedEligible: "240" };
    const r2 = Strobe.checkArithmetic(badSplit);
    assert.equal(r2.ok, false);
    assert.ok(r2.warnings.some((w) => /Examined for eligibility \(320\) does not equal excluded \(70\) plus confirmed eligible \(240\)/.test(w)));

    // Excluded reasons sum != excluded total
    const badExclReasons = {
      ...balanced,
      excludedReasons: [{ reason: "Incomplete records", count: "40" }]
    };
    const r3 = Strobe.checkArithmetic(badExclReasons);
    assert.equal(r3.ok, false);
    assert.ok(r3.warnings.some((w) => /Excluded reason counts sum \(40\) does not equal excluded total \(70\)/.test(w)));

    // Included > confirmed
    const badIncl = { ...balanced, includedInStudy: "260" };
    const r4 = Strobe.checkArithmetic(badIncl);
    assert.equal(r4.ok, false);
    assert.ok(r4.warnings.some((w) => /Included in study \(260\) exceeds confirmed eligible \(250\)/.test(w)));

    // Included != completed + lost
    const badFollow = { ...balanced, completedFollowUp: "200" };
    const r5 = Strobe.checkArithmetic(badFollow);
    assert.equal(r5.ok, false);
    assert.ok(r5.warnings.some((w) => /Included in study \(230\) does not equal completed follow-up \(200\) plus lost to follow-up \(20\)/.test(w)));

    // Lost reasons sum != lost total
    const badLostReasons = {
      ...balanced,
      lostToFollowUpReasons: [{ reason: "Moved away", count: "5" }]
    };
    const r6 = Strobe.checkArithmetic(badLostReasons);
    assert.equal(r6.ok, false);
    assert.ok(r6.warnings.some((w) => /Lost to follow-up reason counts sum \(5\) does not equal lost to follow-up total \(20\)/.test(w)));

    // Analysed > completed
    const badAna = { ...balanced, analysed: "215" };
    const r7 = Strobe.checkArithmetic(badAna);
    assert.equal(r7.ok, false);
    assert.ok(r7.warnings.some((w) => /Analysed \(215\) exceeds completed follow-up \(210\)/.test(w)));

    // Cross-sectional (blank follow-up): analysed compared against includedInStudy
    const crossSec = {
      potentiallyEligible: "200",
      examinedForEligibility: "180",
      excludedTotal: "30",
      confirmedEligible: "150",
      includedInStudy: "140",
      analysed: "145"
    };
    const r8 = Strobe.checkArithmetic(crossSec);
    assert.equal(r8.ok, false);
    assert.ok(r8.warnings.some((w) => /Analysed \(145\) exceeds included in study \(140\)/.test(w)));
  });

  test("offered only for observational designs (cohort, case-control, cross-sectional)", () => {
    for (const obsType of ["Cohort study", "Case-control study", "Cross-Sectional / Master Chart Study", "Observational Study"]) {
      const sb = createShellSandbox(obsType);
      assert.equal(sb.win.SMD_RESEARCH.isObservationalDesign({ studyType: obsType }), true, obsType + " is observational");
      const el = { innerHTML: "", querySelector: function () { return null; }, querySelectorAll: function () { return []; } };
      sb.win.SMD_RESEARCH.screens.strobe.render(el);
      assert.match(el.innerHTML, /rmd-strobe-form/, obsType + " renders STROBE form");
      assert.match(el.innerHTML, /How to read this:/, obsType + " includes 2-line How to read this");
      assert.match(el.innerHTML, /Potentially eligible \(/, obsType + " uses plain meaning in brackets");
      assert.doesNotMatch(el.innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, ""), /#071318|#42CDB5/, "form uses theme tokens");
    }

    for (const nonObs of ["Randomized Controlled Trial", "Case Report", "Case Series", "Systematic Review & Meta-Analysis", "Observational Cohort Synthesis"]) {
      const sb = createShellSandbox(nonObs);
      assert.equal(sb.win.SMD_RESEARCH.isObservationalDesign({ studyType: nonObs }), false, nonObs + " is not observational");
      const el = { innerHTML: "", querySelector: function () { return null; }, querySelectorAll: function () { return []; } };
      sb.win.SMD_RESEARCH.screens.strobe.render(el);
      assert.equal(el.innerHTML.indexOf("rmd-strobe-form"), -1, nonObs + " does not render STROBE form");
      assert.match(el.innerHTML, /offered only for observational studies/);
    }
  });

  test("SVG light theme emits explicit journal colors, dynamic reason height, and no height=auto", () => {
    const svg = Strobe.generateSvg({
      potentiallyEligible: "500",
      examinedForEligibility: "450",
      excludedTotal: "100",
      excludedReasons: [
        { reason: "Age under 18", count: "40" },
        { reason: "Missing lab", count: "35" },
        { reason: "Prior surgery", count: "25" }
      ],
      confirmedEligible: "350",
      includedInStudy: "320",
      completedFollowUp: "300",
      lostToFollowUpTotal: "20",
      lostToFollowUpReasons: [{ reason: "Moved", count: "20" }],
      analysed: "300"
    }, { theme: "light" });
    assert.match(svg, /^<svg[\s\S]*<\/svg>$/);
    assert.match(svg, /viewBox="0 0 720 \d+"/);
    assert.equal(svg.indexOf('height="auto"'), -1);
    assert.doesNotMatch(svg, /var\(--/, "light theme export has no CSS vars");
    assert.match(svg, /Age under 18: 40/);
    assert.match(svg, /Moved: 20/);
  });

  test("collectDocxExtras includes STROBE figure only when filled for observational studies", async () => {
    const idb = new Map();
    const ctx = {
      console, setTimeout, clearTimeout, setInterval, clearInterval,
      TextEncoder, Uint8Array, Array, Object, Math, Date, Number, String, Boolean, RegExp, JSON, Promise, Error,
      encodeURIComponent, decodeURIComponent, escape, unescape, parseInt, parseFloat, isFinite, isNaN,
      atob: (s) => Buffer.from(s, "base64").toString("binary"),
      Image: function FakeImage() {
        const self = this;
        setTimeout(() => { if (self.onload) self.onload(); }, 0);
      }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    ctx.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    ctx.RMDStore = {
      get: async (pid, kind, id) => idb.get(`${pid}|${kind}|${id}`) || null,
      put: async (pid, kind, id, val) => { idb.set(`${pid}|${kind}|${id}`, val); }
    };
    const fakePng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
      0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
      0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
      0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
      0x42, 0x60, 0x82
    ]);
    const dataUrl = "data:image/png;base64," + Buffer.from(fakePng).toString("base64");
    ctx.document = {
      head: { appendChild() {} },
      body: { contains: () => false },
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      createElement: (tag) => {
        if (tag === "canvas") {
          return {
            width: 100, height: 100,
            getContext: () => ({ fillStyle: "", fillRect() {}, scale() {}, drawImage() {} }),
            toDataURL: () => dataUrl
          };
        }
        return { style: {}, setAttribute() {} };
      },
      addEventListener() {},
      removeEventListener() {}
    };
    const activeProj = { id: "p_obs", serverId: "p_obs", title: "Cohort", studyType: "Cohort study" };
    ctx.SMD = {
      screens: {},
      store: {
        getState: () => ({ runs: {} }),
        getActiveProject: () => activeProj,
        getProject: () => activeProj,
        getStudies: () => []
      },
      api: { request: () => Promise.resolve(null) },
      p2: { fileSlug: (s) => String(s || "file").toLowerCase() },
      ai: { state: () => ({}) }
    };
    ctx.SMD_RESEARCH = ctx.SMD;
    vm.createContext(ctx);
    vm.runInContext(read("research-screen-strobe.js"), ctx);
    vm.runInContext(read("research-screen-manuscript.js"), ctx);

    const man = { id: "m1", title: "Cohort Paper", sections: [{ id: "results", heading: "Results", text: "Cohort results." }], references: [] };
    const m = ctx.SMD.screens.manuscript;

    // Empty STROBE -> no figure
    const exEmpty = await m._collectDocxExtras(man, activeProj);
    assert.equal(exEmpty.figures.length, 0);

    // Filled STROBE -> figure included and embedded in DOCX
    await ctx.RMDStore.put("p_obs", "strobe", "flow", {
      potentiallyEligible: "300",
      examinedForEligibility: "260",
      excludedTotal: "40",
      confirmedEligible: "220",
      includedInStudy: "200",
      completedFollowUp: "190",
      lostToFollowUpTotal: "10",
      analysed: "190"
    });
    const exFilled = await m._collectDocxExtras(man, activeProj);
    assert.equal(exFilled.figures.length, 1);
    assert.equal(exFilled.figures[0].id, "strobe");
    assert.match(exFilled.figures[0].caption, /STROBE participant flow/);

    const docxBytes = m._buildDocxBytes(man, exFilled);
    const zip = parseZipEntries(docxBytes);
    assert.ok(zip["word/media/figure1.png"], "DOCX contains word/media/figure1.png");
    const docXml = zip["word/document.xml"].toString("utf8");
    assert.match(docXml, /Figure 1\.[\s\S]*STROBE participant flow/);
    assert.match(docXml, /illustrated in Figure 1/);

    // Non-observational study -> no STROBE figure even if stored
    const rctProj = { id: "p_obs", serverId: "p_obs", title: "Trial", studyType: "Randomized Controlled Trial" };
    const exRct = await m._collectDocxExtras(man, rctProj);
    assert.equal(exRct.figures.length, 0);
  });
});
