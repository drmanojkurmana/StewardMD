import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function bootEnv({ project, iecRec, mcRec, manuscript }) {
  const bag = {};
  const ctx = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Promise,
    Error,
    Object,
    Array,
    RegExp,
    String,
    Number,
    Boolean,
    Math,
    Date,
    JSON,
    TextDecoder,
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(bag, k) ? bag[k] : null),
      setItem: (k, v) => { bag[k] = String(v); },
      removeItem: (k) => { delete bag[k]; }
    },
    document: {
      head: { appendChild: () => {} },
      body: { contains: () => true },
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute: () => {} }),
      querySelector: () => null,
      querySelectorAll: () => []
    },
    RMDStore: {
      get: (_pid, kind) => {
        if (kind === "iec") return Promise.resolve(iecRec || null);
        if (kind === "masterchart") return Promise.resolve(mcRec || null);
        return Promise.resolve(null);
      }
    }
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.SMD_RESEARCH = {
    screens: {},
    journeyFor: (p) => /cohort/i.test(String(p?.studyType || ""))
      ? ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"]
      : ["studies", "protocol", "search", "screening", "conflicts", "prisma", "pdf", "extract", "rob", "data", "run", "grade", "manuscript", "checklist", "ready"],
    store: {
      getProject: () => project,
      getActiveProject: () => project,
      getState: () => ({ runs: {} })
    },
    api: {
      request: (_m, url) => {
        if (/\/manuscript$/.test(url)) return Promise.resolve(manuscript ? { manuscript } : { manuscript: { id: "m1", version: 1, status: "draft", sections: [{ id: "abstract", heading: "Abstract", text: "Draft words here." }] } });
        if (/\/manuscript\/versions$/.test(url)) return Promise.resolve({ versions: [] });
        return Promise.resolve({ runs: [], studies: [] });
      }
    },
    p2: {
      loadingHtml: (t) => `<div>${t}</div>`,
      fileSlug: (s) => String(s || "doc").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    },
    ai: {
      state: () => ({ busy: false }),
      barHtml: () => '<button data-rmd-ai="ask">Ask MaiK</button>',
      bind: () => {}
    }
  };
  ctx.SMD = ctx.SMD_RESEARCH;
  vm.createContext(ctx);
  const mcSrc = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  const manSrc = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  assert.equal(/\u2013|\u2014/.test(mcSrc), false);
  assert.equal(/\u2013|\u2014/.test(manSrc), false);
  vm.runInContext(mcSrc, ctx, { filename: "research-screen-masterchart.js" });
  vm.runInContext(manSrc, ctx, { filename: "research-screen-manuscript.js" });
  return { ctx, bag };
}

test("v57 Manuscript blocks prepare-only / unapproved IEC / sample-only / no-data non-tutorial Cohort study from drafting, approving, or exporting", async () => {
  const proj = { id: "p_coh", serverId: "p_coh", title: "Cohort Test", studyType: "Cohort" };
  const { ctx } = bootEnv({
    project: proj,
    iecRec: { status: "none", reference: "Aaaaaaa", date: "" },
    mcRec: null
  });
  let shellBannerLock = null;
  ctx.SMD.setStepBannerGateLock = (scr, lock) => { shellBannerLock = { scr, lock }; };
  const container = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => []
  };
  ctx.SMD.screens.manuscript.render(container, {});
  await new Promise((r) => setTimeout(r, 30));

  const manScreen = ctx.SMD.screens.manuscript;
  const block = manScreen._manuscriptStudyDataBlock(proj);
  assert.equal(block.blocked, true);
  assert.equal(block.iecMissing, true);
  assert.equal(block.iecMismatch, true);
  assert.equal(block.noRealDataset, true);
  assert.match(block.watermark, /PREPARE-ONLY/);
  assert.equal(shellBannerLock?.scr, "manuscript");
  assert.equal(shellBannerLock?.lock?.blocked, true);

  // Ensure zero phone-notice contradiction if phone width renders:
  const rmdSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  const manSrc = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  assert.match(rmdSrc, /Prepare-only \(drafting & approval locked until prerequisites\)/);
  assert.match(rmdSrc, /Fix: Ethics approval/);
  assert.match(manSrc, /Prepare-only mode: tap a section to outline or read\. Drafting, approval, and export are locked\./);

  assert.match(container.innerHTML, /data-rmd-man-prereq-gate="1"/);
  assert.match(container.innerHTML, /data-rmd-man-draft-blocked="1"/);
  assert.match(container.innerHTML, /data-rmd="manuscript-draft-locked"/);
  assert.match(container.innerHTML, /Download Word \(Locked\)/);
  assert.match(container.innerHTML, /Draft PDF \(Locked\)/);
  assert.match(container.innerHTML, /Record ethics approval/);
  assert.match(container.innerHTML, /Open Master chart/);

  await assert.rejects(
    () => manScreen._startManuscriptDraft(),
    (err) => Boolean(err && /Ethics status is|locked/i.test(err.message))
  );

  manScreen._exportDocx(container);
  assert.equal(manScreen._getState().exportNoticeKind, "warn");
  assert.match(manScreen._getState().exportNotice, /Not submitted|Ethics|master chart/i);
});

test("v57 Manuscript blocks sample Master Chart data even when IEC is approved, and unlocks when IEC approved + real Master Chart uploaded", async () => {
  const proj = { id: "p_coh2", serverId: "p_coh2", title: "Sample Cohort Test", studyType: "Cohort" };
  const sampleEnv = bootEnv({
    project: proj,
    iecRec: { status: "approved", reference: "IEC/2026/100", date: "2026-06-01" },
    mcRec: { sample: true, columns: ["Age"], rows: [[50], [60]] }
  });
  const container = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  sampleEnv.ctx.SMD.screens.manuscript.render(container, {});
  await new Promise((r) => setTimeout(r, 30));

  const sampleBlock = sampleEnv.ctx.SMD.screens.manuscript._manuscriptStudyDataBlock(proj);
  assert.equal(sampleBlock.blocked, true);
  assert.equal(sampleBlock.sampleDataOnly, true);
  assert.match(sampleBlock.watermark, /PRACTICE SAMPLE DATA/);
  assert.match(container.innerHTML, /practice sample master chart/i);

  const realEnv = bootEnv({
    project: proj,
    iecRec: { status: "approved", reference: "IEC/2026/100", date: "2026-06-01" },
    mcRec: { sample: false, columns: ["Age"], rows: [[50], [60]] }
  });
  const realContainer = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  realEnv.ctx.SMD.screens.manuscript.render(realContainer, {});
  await new Promise((r) => setTimeout(r, 30));
  const realBlock = realEnv.ctx.SMD.screens.manuscript._manuscriptStudyDataBlock(proj);
  assert.equal(realBlock.blocked, false);
  assert.doesNotMatch(realContainer.innerHTML, /data-rmd-man-prereq-gate="1"/);
});

test("v59 Systemic single-truth step banner locks across Thesis, SR, IPD, and Checklist prerequisites", () => {
  const rootDir = ROOT;

  const checks = [
    ["research-screen-thesis.js", ['needPagesHtml(container, "thesis-type")', 'needPagesHtml(container, "thesis-journal")', 'needPagesHtml(container, "thesis-draft")', 'needPagesHtml(container, "thesis-tables")', 'needPagesHtml(container, "thesis-refs")', 'ctaLabel: "Fix: Upload thesis"', 'targetTab: "thesis"']],
    ["research-screen-grade.js", ['SMD.setStepBannerGateLock("grade"', 'ctaLabel: "Fix: Run meta-analysis"', 'targetTab: "run"']],
    ["research-screen-extract.js", ['SMD.setStepBannerGateLock("extract"', 'ctaLabel: "Fix: Screening"', 'targetTab: "screening"']],
    ["research-screen-screening.js", ['SMD.setStepBannerGateLock("screening"', 'ctaLabel: st.stage === "title_abstract" ? "Fix: Go to Search" : "Fix: Title & Abstract"']],
    ["research-screen-prisma.js", ['SMD.setStepBannerGateLock("prisma"', 'ctaLabel: "Fix: Go to Search"', 'targetTab: "search"']],
    ["research-screen-rob.js", ['SMD.setStepBannerGateLock("rob"', 'ctaLabel: "Fix: Go to Studies"', 'targetTab: "studies"']],
    ["research-screen-run.js", ['SMD.setStepBannerGateLock("run"', 'ctaLabel: "Fix: Go to Studies"', 'targetTab: "studies"']],
    ["research-screen-ipd.js", ['SMD.setStepBannerGateLock("ipd"', 'ctaLabel: "Fix: Ethics approval"', 'targetTab: "iec"']],
    ["research-screen-checklist.js", ['SMD.setStepBannerGateLock("checklist"', 'needsIec ? "Fix: Ethics approval" : "Fix: Complete manuscript"']],
    ["research-screen-manuscript.js", ['targetTab: "pubconsent"', 'ctaLabel: "Fix: Publication consent"']],
    ["sidebar-redesign.js", ['go: "legalSignoff"', 'title: "Legal sign-off sheet"', 'containsDraftingNotes=false']]
  ];

  for (const [relFile, needles] of checks) {
    const src = fs.readFileSync(path.join(rootDir, relFile), "utf8");
    // Verify valid ES5/JS syntax via vm.Script
    new vm.Script(src, { filename: relFile });
    for (const needle of needles) {
      assert.ok(src.includes(needle), `${relFile} must include ${needle}`);
    }
  }
});

test("v59 PRISMA screen runtime render with zero counts sets Fix: Go to Search banner lock without ReferenceError", () => {
  const bannerCalls = [];
  const docEl = {
    getElementById: () => ({ id: "rmdPrismaCss" }),
    createElement: () => ({ id: "", textContent: "" }),
    head: {}
  };
  const ctx = {
    console,
    setTimeout,
    clearTimeout,
    document: docEl,
    SMD_RESEARCH: {
      esc: (s) => String(s == null ? "" : s),
      p2: {
        loadingHtml: () => "<div>Loading</div>",
        errHtml: (e) => "<div>" + String(e) + "</div>",
        fmtTs: (t) => String(t)
      },
      plots: { prismaFlowSvg: () => "<svg></svg>" },
      api: {
        request: () => Promise.resolve({
          prisma: { databasesIdentified: 0, recordsScreened: 0, includedStudies: 0 },
          generatedTs: Date.now()
        })
      },
      store: {
        getActiveProject: () => ({ id: "p_sr_empty", serverId: "p_sr_empty", title: "Empty SR", studyType: "Systematic Review", tutorial: false })
      },
      setStepBannerGateLock: (scr, stObj) => bannerCalls.push({ scr, stObj }),
      screens: {}
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "research-screen-prisma.js"), "utf8"), ctx);

  const container = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  ctx.SMD_RESEARCH.screens.prisma.render(container);
  return new Promise((r) => setTimeout(r, 30)).then(() => {
    const last = bannerCalls[bannerCalls.length - 1];
    assert.ok(last && last.scr === "prisma", "PRISMA render must invoke setStepBannerGateLock");
    assert.equal(last.stObj.blocked, true, "Zero PRISMA counts must lock step banner");
    assert.equal(last.stObj.ctaLabel, "Fix: Go to Search");
    assert.equal(last.stObj.targetTab, "search");
    assert.doesNotMatch(container.innerHTML, /hasData|ReferenceError/i);
  });
});
