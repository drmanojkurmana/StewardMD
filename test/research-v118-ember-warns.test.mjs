/* test/research-v118-ember-warns.test.mjs
 * Ember audit v118 WARN fixes:
 * 1. Manuscript load has an 8-second timer that clears the spinner, shows a
 *    plain timeout message with a working Retry action, and invalidates the
 *    late response so it cannot overwrite silently.
 * 2. Checklist CSV export flashes a notice instead of silently returning when
 *    items have not loaded, and names an incomplete export *-checklist-draft.csv.
 * 3. The cover letter sources ethics board/consent from the recorded IEC
 *    record instead of hardcoding a committee name and consent claim.
 * 4. Google Play RTDN verification fails closed (501) when PLAY_RTDN_TOKEN is
 *    unset, and the billing route header no longer calls the implemented
 *    store webhooks "(scaffold)".
 * No literal en/em dashes in any edited source file.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { verifyGooglePlayRtdn } from "../functions/_iap.js";

const require = createRequire(import.meta.url);
const SMD = require("../research.js");
const SUB = require("../research-submission.js");

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const manuscriptSrc = read("research-screen-manuscript.js");
const checklistSrc = read("research-screen-checklist.js");
const researchSrc = read("research.js");
const iapSrc = read("functions/_iap.js");
const billingSrc = read("functions/api/billing/[[path]].js");

test("WARN 1: manuscript load has an 8s _loadTimer timeout with Retry", () => {
  assert.match(manuscriptSrc, /st\._loadTimer/);
  assert.match(manuscriptSrc, /setTimeout\(function \(\) \{[\s\S]{0,900}?8000\)/);
  assert.match(manuscriptSrc, /typeof setTimeout === "function"/);
  assert.match(manuscriptSrc, /typeof clearTimeout === "function"/);
  assert.match(manuscriptSrc, /clearTimeout\(st\._loadTimer\)/);
  assert.match(manuscriptSrc, /clearMyLoadTimer\(\)/);
  assert.match(
    manuscriptSrc,
    /loadError = "Manuscript took too long to load\. Check your connection and tap Retry\."/
  );
  assert.match(manuscriptSrc, /if \(!st\.loading \|\| mySeq !== seq\) return;/);
  assert.match(manuscriptSrc, /data-rmd-action="man-retry"/);
  assert.match(manuscriptSrc, /btnManRetry\.onclick = function \(\) \{\s*load\(container, st\._loadParams \|\| null\);/);
});

test("WARN 2: checklist exportCsv warns when unloaded and drafts incomplete CSVs", () => {
  assert.match(
    checklistSrc,
    /"Checklist items have not loaded yet\. Tap Retry and try again\.", "warn"/
  );
  assert.match(checklistSrc, /var remCount = remainingRequiredCount\(\);/);
  assert.match(checklistSrc, /var isDraft = !st\.approved \|\| remCount !== 0;/);
  assert.match(checklistSrc, /"-checklist" \+ \(isDraft \? "-draft" : ""\) \+ "\.csv"/);
  assert.match(checklistSrc, /Draft checklist CSV ready \(checklist items still incomplete\)\./);
  assert.match(checklistSrc, /Draft checklist CSV ready \(" \+ remCount \+ " required item"/);
  /* Unresolved-token export block stays intact. */
  assert.match(checklistSrc, /Export blocked: checklist CSV contains unresolved analysis tokens\./);
  /* Button copy unchanged. */
  assert.match(checklistSrc, /data-rmd-export="csv">Download CSV<\/button>/);
});

test("WARN 3: cover letter ethics wording comes from the IEC record, not hardcoded", () => {
  const start = researchSrc.indexOf("spCovBtn");
  const end = researchSrc.indexOf("spTitleBtn", start);
  assert.ok(start > 0 && end > start, "spCovBtn handler not found");
  const handler = researchSrc.slice(start, end);
  assert.doesNotMatch(handler, /"Institutional Ethics Committee"/);
  assert.doesNotMatch(handler, /"Written informed consent obtained from patient\."/);
  assert.doesNotMatch(handler, /"Consent status as recorded on the Ethics step\."/);
  assert.match(handler, /buildCoverEthicsArg\(iecRec, iecStatus, iecRef\)/);
  assert.match(researchSrc, /number: ref/);
  assert.match(researchSrc, /iecRec\.number \|\| iecRec\.approvalNumber/);
});

test("WARN 4: billing header drops stale scaffold labels", () => {
  assert.doesNotMatch(billingSrc, /\(scaffold\)/);
  assert.doesNotMatch(billingSrc, /scaffolded here/);
  assert.match(billingSrc, /Apple Root CA - G3 x5c chain validation/);
  assert.match(billingSrc, /stay fail-closed/);
  assert.match(iapSrc, /rtdn-token-not-configured/);
});

test("WARN 4: verifyGooglePlayRtdn fails closed when PLAY_RTDN_TOKEN is unset", async () => {
  const body = {
    message: {
      messageId: "m1",
      data: Buffer.from(JSON.stringify({ packageName: "in.stewardmd.app" })).toString("base64")
    }
  };
  const req = new Request("https://stewardmd.in/api/billing/google/rtdn", { method: "POST" });

  const missing = await verifyGooglePlayRtdn({}, body, req);
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 501);
  assert.equal(missing.reason, "rtdn-token-not-configured");

  const blank = await verifyGooglePlayRtdn({ PLAY_RTDN_TOKEN: "   " }, body, req);
  assert.equal(blank.ok, false);
  assert.equal(blank.status, 501);
  assert.equal(blank.reason, "rtdn-token-not-configured");

  /* With a token configured, a missing/wrong supplied token is still 401. */
  const wrong = await verifyGooglePlayRtdn({ PLAY_RTDN_TOKEN: "good-tok" }, body, req);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.status, 401);
  assert.equal(wrong.reason, "invalid-rtdn-token");
});

test("behavioural: buildCoverEthicsArg feeds SUB.declarations with the real IEC reference", () => {
  assert.equal(typeof SMD.p2.buildCoverEthicsArg, "function");
  const build = SMD.p2.buildCoverEthicsArg;

  const approvedArg = build(
    { status: "approved", reference: "IEC/INST/2026/014", date: "2026-01-10" },
    "approved",
    "IEC/INST/2026/014"
  );
  assert.equal(approvedArg.number, "IEC/INST/2026/014");
  assert.equal(approvedArg.board, "");
  const approvedDecl = SUB.declarations({
    funding: "Self funded.", conflicts: "None.", ethics: approvedArg,
    dataAvailability: "On request.", aiUse: { used: false }
  });
  assert.ok(approvedDecl.text.includes("Ethics reference IEC/INST/2026/014."), approvedDecl.text);
  assert.ok(!approvedDecl.text.includes("as recorded on the Ethics step"), approvedDecl.text);

  const boardArg = build(
    { status: "approved", board: "Institutional Ethics Committee", consent: "Written consent obtained.", reference: "IEC/1" },
    "approved",
    "IEC/1"
  );
  const boardDecl = SUB.declarations({ ethics: boardArg });
  assert.ok(boardDecl.text.includes("Reviewed by Institutional Ethics Committee (IEC/1)."), boardDecl.text);
  assert.ok(boardDecl.text.includes("Consent: Written consent obtained."), boardDecl.text);

  const waiverArg = build({ status: "waiver", reference: "WVR/2026/7" }, "waiver", "WVR/2026/7");
  assert.equal(waiverArg.notRequired, true);
  const waiverDecl = SUB.declarations({ ethics: waiverArg });
  assert.ok(waiverDecl.text.includes("Ethics review was not required."), waiverDecl.text);
  assert.ok(waiverDecl.text.includes("(WVR/2026/7)"), waiverDecl.text);

  const emptyDecl = SUB.declarations({ ethics: build(null, "none", "") });
  assert.equal(emptyDecl.ethics.status, "missing");
  assert.ok(emptyDecl.missing.includes("Ethics"), emptyDecl.text);
});

function bootVmEnv(extraCtx) {
  const bag = {};
  const ctx = Object.assign({
    console,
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
    setInterval,
    clearInterval,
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
    RMDStore: { get: () => Promise.resolve(null) }
  }, extraCtx || {});
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  return ctx;
}

test("behavioural: manuscript 8s timer shows Retry and a late resolution does not overwrite", async () => {
  const timers = [];
  let nextId = 1;
  const deferred = {};
  deferred.promise = new Promise((resolve) => { deferred.resolve = resolve; });
  const ctx = bootVmEnv({
    setTimeout: (fn, ms) => { const id = nextId++; timers.push({ fn, ms, id }); return id; },
    clearTimeout: (id) => {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
    SMD_RESEARCH: {
      screens: {},
      esc: (s) => String(s == null ? "" : s),
      store: {
        getProject: () => ({ id: "p1", title: "Timer Study" }),
        getActiveProject: () => ({ id: "p1", title: "Timer Study" }),
        getState: () => ({ runs: {} })
      },
      api: { request: () => deferred.promise },
      p2: {
        loadingHtml: (t) => "<div>" + t + "</div>",
        fileSlug: (s) => String(s || "doc").toLowerCase().replace(/[^a-z0-9]+/g, "-")
      },
      ai: { state: () => ({ busy: false }), barHtml: () => "", bind: () => {} }
    }
  });
  ctx.SMD = ctx.SMD_RESEARCH;
  vm.runInContext(manuscriptSrc, ctx, { filename: "research-screen-manuscript.js" });

  const container = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  ctx.SMD_RESEARCH.screens.manuscript.render(container, {});
  assert.ok(container.innerHTML.includes("Loading manuscript"), container.innerHTML.slice(0, 200));
  const timer = timers.find((t) => t.ms === 8000);
  assert.ok(timer, "8000ms load timer was not registered");

  timer.fn();
  assert.ok(
    container.innerHTML.includes("Manuscript took too long to load. Check your connection and tap Retry."),
    container.innerHTML.slice(0, 400)
  );
  assert.ok(container.innerHTML.includes('data-rmd-action="man-retry"'), container.innerHTML.slice(0, 400));
  const afterTimeout = container.innerHTML;

  deferred.resolve({
    manuscript: {
      id: "m1", version: 1, status: "draft", title: "Late Title",
      sections: [{ id: "abstract", heading: "Abstract", text: "Late resolving words." }]
    }
  });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(container.innerHTML, afterTimeout);
});

function bootChecklistEnv() {
  const notices = [];
  const downloads = [];
  SMD.p2.flashNotice = (container, msg, kind) => { notices.push({ msg, kind }); };
  SMD.p2.downloadText = (name, content) => { downloads.push({ name, content }); return Promise.resolve(); };
  SMD.p2.friendlyError = () => ({ message: "Download failed. Try again." });
  SMD.store = {
    getActiveProject: () => ({ id: "p1", title: "My Study" }),
    getProject: () => ({ id: "p1", title: "My Study" })
  };
  const ctx = bootVmEnv({
    setTimeout,
    clearTimeout,
    SMD_RESEARCH: SMD,
    SMD_RESEARCH_CHECKLIST: { toCsv: () => "num,text\n1,Hello" }
  });
  ctx.SMD = ctx.SMD_RESEARCH;
  vm.runInContext(checklistSrc, ctx, { filename: "research-screen-checklist.js" });
  return { notices, downloads, checklist: ctx.SMD_RESEARCH.screens.checklist };
}

async function runExport(env, filled, approved) {
  const st = env.checklist._getState();
  st.filled = filled;
  st.approved = approved;
  env.notices.length = 0;
  env.downloads.length = 0;
  env.checklist._exportCsv();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
}

test("behavioural: checklist exportCsv executed for unloaded, incomplete, empty and complete states", async () => {
  const env = bootChecklistEnv();
  assert.equal(typeof env.checklist._exportCsv, "function");

  await runExport(env, null, false);
  assert.equal(env.downloads.length, 0);
  assert.equal(env.notices.length, 1);
  assert.equal(env.notices[0].kind, "warn");
  assert.ok(env.notices[0].msg.includes("Checklist items have not loaded yet."), env.notices[0].msg);

  await runExport(env, { items: [{ num: 1, status: "partial", filled: "" }, { num: 2, status: "partial", filled: "" }] }, true);
  assert.equal(env.downloads.length, 1);
  assert.ok(env.downloads[0].name.endsWith("-checklist-draft.csv"), env.downloads[0].name);
  assert.ok(!env.notices[0].msg.includes("not yet approved"), env.notices[0].msg);
  assert.ok(env.notices[0].msg.includes("required items left"), env.notices[0].msg);

  await runExport(env, { items: [] }, true);
  assert.equal(env.downloads.length, 1);
  assert.ok(env.downloads[0].name.endsWith("-checklist-draft.csv"), env.downloads[0].name);
  assert.ok(!env.notices[0].msg.includes("not yet approved"), env.notices[0].msg);
  assert.ok(env.notices[0].msg.includes("checklist items still incomplete"), env.notices[0].msg);

  await runExport(env, { items: [{ num: 1, status: "auto", filled: "Done" }] }, true);
  assert.equal(env.downloads.length, 1);
  assert.ok(env.downloads[0].name.endsWith("-checklist.csv"), env.downloads[0].name);
  assert.ok(!env.downloads[0].name.endsWith("-checklist-draft.csv"), env.downloads[0].name);
  assert.equal(env.notices[0].msg, "Your file is ready to save or share.");

  await runExport(env, { items: [{ num: 1, status: "partial", filled: "" }] }, false);
  assert.ok(env.downloads[0].name.endsWith("-checklist-draft.csv"), env.downloads[0].name);
  assert.ok(env.notices[0].msg.includes("not yet approved; 1 required item left"), env.notices[0].msg);

  await runExport(env, { items: [{ num: 1, status: "auto", filled: "Done" }] }, false);
  assert.ok(env.downloads[0].name.endsWith("-checklist-draft.csv"), env.downloads[0].name);
  assert.ok(env.notices[0].msg.includes("not yet approved; tap Approve when finished"), env.notices[0].msg);
});

test("no literal en/em dashes in edited source files", () => {
  const files = {
    "research-screen-manuscript.js": manuscriptSrc,
    "research-screen-checklist.js": checklistSrc,
    "research.js": researchSrc,
    "functions/_iap.js": iapSrc,
    "functions/api/billing/[[path]].js": billingSrc
  };
  for (const [rel, src] of Object.entries(files)) {
    assert.equal(src.includes("\u2013"), false, rel + " contains a literal en dash");
    assert.equal(src.includes("\u2014"), false, rel + " contains a literal em dash");
  }
});
