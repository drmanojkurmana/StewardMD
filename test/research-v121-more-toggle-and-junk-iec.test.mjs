import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), "utf8");
}

function loadIecModule(storeRecord) {
  const ctx = {
    window: null,
    console,
    setTimeout,
    clearTimeout,
    Promise,
    SMD_RESEARCH: {
      screens: {},
      journeyFor: () => ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"],
      store: { getActiveProject: () => ({ id: "p1", title: "Cohort" }) },
    },
    RMDStore: {
      get: async () => storeRecord,
      put: async () => ({ ok: true }),
    },
    document: {
      getElementById: () => null,
      createElement: () => ({ id: "", textContent: "" }),
      head: { appendChild: () => {} },
    },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("research-screen-iec.js"), ctx, { filename: "research-screen-iec.js" });
  return ctx;
}

test("v121: junk IEC regex catches TBD-0000 and variants across iec/research/manuscript with zero false positives", () => {
  const ctx = loadIecModule(null);
  const isJunk = ctx.SMD_RESEARCH.isJunkIecRef;
  assert.equal(typeof isJunk, "function");

  const junkCases = [
    "TBD",
    "TBD-0000",
    "TBD/2026",
    "PENDING-123",
    "TEST-001",
    "DEMO-123",
    "DEMO/2026",
    "SAMPLE 01",
    "TEMP/01",
    "FAKE-1",
    "TODO",
    "IEC-0000",
    "IEC/0000",
    "IEC_000",
    "XYZ-123",
    "ABC-99",
    "0000",
    "12345",
    "AAAA",
    "n/a",
    "nil",
    "ab",
  ];
  const validCases = [
    "",
    "IEC/INST/2026/014",
    "IEC/BMCRI/2026/041",
    "KMC/2024/112",
    "EC-2026-009",
    "INST/IEC/014/2025",
    "NIMS/IEC/2025/001",
  ];

  for (const s of junkCases) {
    assert.equal(isJunk(s), true, `Expected junk IEC ref to be flagged: ${s}`);
  }
  for (const s of validCases) {
    assert.equal(isJunk(s), false, `Expected valid IEC ref NOT to be flagged: ${s}`);
  }

  // Parity check on fallback regexes in research.js and research-screen-manuscript.js
  for (const fn of ["research.js", "research-screen-manuscript.js"]) {
    const src = read(fn);
    const m = src.match(/SMD\.isJunkIecRef\s*\?\s*SMD\.isJunkIecRef\(iecRef\)\s*:\s*\(([^;]+)\)\);/);
    assert.ok(m, `Missing fallback isJunkIecRef expression in ${fn}`);
    const fallbackFn = new Function("iecRef", `return !!(${m[1]});`);
    for (const s of junkCases) {
      assert.equal(fallbackFn(s), true, `${fn} fallback missed junk ref: ${s}`);
    }
    for (const s of validCases.filter(Boolean)) {
      assert.equal(fallbackFn(s), false, `${fn} fallback false-positived valid ref: ${s}`);
    }
  }
});

test("v121: RMDIec.status keeps Chart locked on approved+junk/blank ref and waiver+junk ref", async () => {
  assert.equal(await loadIecModule({ status: "approved", reference: "TBD-0000" }).RMDIec.status("p1"), "none");
  assert.equal(await loadIecModule({ status: "approved", reference: "PENDING-1" }).RMDIec.status("p1"), "none");
  assert.equal(await loadIecModule({ status: "approved", reference: "" }).RMDIec.status("p1"), "none");
  assert.equal(await loadIecModule({ status: "waiver", reference: "TBD-0000" }).RMDIec.status("p1"), "none");
  assert.equal(await loadIecModule({ status: "approved", reference: "IEC/BMCRI/2026/041" }).RMDIec.status("p1"), "approved");
  assert.equal(await loadIecModule({ status: "waiver", reference: "" }).RMDIec.status("p1"), "waiver");
  assert.equal(await loadIecModule({ status: "waiver", reference: "IEC/W/2026/02" }).RMDIec.status("p1"), "waiver");
});

test("v121: toggle-more uses in-place DOM toggle without wiping active screen or calling navigate()", () => {
  const rSrc = read("research.js");
  assert.match(rSrc, /if\s*\(!\(SMD\._toggleMoreInPlace\s*&&\s*SMD\._toggleMoreInPlace\(\)\)\)\s*navigate\(currentScreen,\s*\{\},\s*true\);/);
  assert.match(rSrc, /id="rmdIecRefAlert"|rmd-more-search/);

  const iecSrc = read("research-screen-iec.js");
  assert.match(iecSrc, /id="rmdIecRefAlert"/);

  // Extract _toggleMoreInPlace logic shape and verify it inserts sDiv before mDiv and removes both cleanly on second toggle
  const children = [];
  function mkEl(tag) {
    return {
      tagName: tag.toUpperCase(),
      className: "",
      innerHTML: "",
      attrs: {},
      parentNode: null,
      setAttribute(k, v) { this.attrs[k] = v; },
      getAttribute(k) { return this.attrs[k]; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
    };
  }
  const parentNode = {
    insertBefore(node, before) {
      node.parentNode = parentNode;
      const idx = before ? children.indexOf(before) : -1;
      if (idx >= 0) children.splice(idx, 0, node);
      else children.push(node);
    },
    removeChild(node) {
      const idx = children.indexOf(node);
      if (idx >= 0) children.splice(idx, 1);
      node.parentNode = null;
    },
  };
  const mainWrap = mkEl("div");
  mainWrap.attrs["data-rmd-tabs-wrap"] = "1";
  mainWrap.parentNode = parentNode;
  Object.defineProperty(mainWrap, "nextSibling", {
    get() {
      const idx = children.indexOf(mainWrap);
      return idx >= 0 ? (children[idx + 1] || null) : null;
    },
  });
  const shellBody = mkEl("div");
  shellBody.className = "rmd-shell-body";
  shellBody.innerHTML = "<p>Checklist loaded 3/34</p>";
  shellBody.parentNode = parentNode;
  children.push(mainWrap, shellBody);

  const toggleBtn = mkEl("button");
  toggleBtn.attrs["data-rmd-action"] = "toggle-more";
  toggleBtn.attrs["aria-expanded"] = "false";

  const fakeRoot = {
    querySelector(sel) {
      if (sel === '[data-rmd-tabs-wrap="1"]') return mainWrap;
      if (sel === '[data-rmd-action="toggle-more"]') return toggleBtn;
      if (sel === ".rmd-more-search") return children.find((c) => c.className === "rmd-more-search") || null;
      if (sel === '[data-rmd-tabs-wrap="more"]') return children.find((c) => c.attrs["data-rmd-tabs-wrap"] === "more") || null;
      return null;
    },
  };

  // Extract body of SMD._toggleMoreInPlace from research.js and execute directly against fakeRoot
  const fnStart = rSrc.indexOf("SMD._toggleMoreInPlace = function () {");
  const fnEnd = rSrc.indexOf("\n    };\n", fnStart);
  assert.ok(fnStart > 0 && fnEnd > fnStart, "Could not locate SMD._toggleMoreInPlace");
  const fnCode = rSrc.slice(fnStart, fnEnd + 6);
  const state = { moreOpen: true, featureQuery: "" };
  const harness = new Function(
    "SMD", "root", "G", "moreOpen", "featureQuery", "esc", "renderMoreTabButtons", "journeyFor",
    "bindTabWrapCues", "bindTabButtons", "bindMoreSearchInput", "updateTabScrollCues",
    `${fnCode}; return SMD._toggleMoreInPlace();`
  );
  const runToggle = (open) => {
    const smd = {};
    const ok = harness(
      smd,
      fakeRoot,
      { document: { createElement: mkEl } },
      open,
      "",
      (s) => String(s),
      () => '<button data-rmd-tab="timeline">Timeline</button>',
      () => [],
      () => {},
      () => {},
      () => {},
      () => {}
    );
    return ok;
  };

  assert.equal(runToggle(true), true);
  assert.equal(children.length, 4);
  assert.equal(children[1].className, "rmd-more-search");
  assert.equal(children[2].attrs["data-rmd-tabs-wrap"], "more");
  assert.equal(children[3], shellBody, "Active .rmd-shell-body node identity must be preserved!");
  assert.equal(toggleBtn.attrs["aria-expanded"], "true");

  assert.equal(runToggle(false), true);
  assert.equal(children.length, 2);
  assert.equal(children[1], shellBody, "Active .rmd-shell-body node identity must survive closing More!");
  assert.equal(toggleBtn.attrs["aria-expanded"], "false");
});

test("v121: zero literal em/en dashes introduced in edited source files", () => {
  for (const fn of ["research-screen-iec.js", "research.js", "research-screen-manuscript.js"]) {
    const lines = read(fn).split("\n");
    lines.forEach((l, i) => {
      if (l.includes("rmdIecRefAlert") || l.includes("_toggleMoreInPlace") || l.includes("dummy|fake|todo")) {
        assert.equal(/[\u2013\u2014]/.test(l), false, `${fn}:${i + 1} contains literal em/en dash`);
      }
    });
  }
});
