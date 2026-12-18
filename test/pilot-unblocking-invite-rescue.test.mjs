/* test/pilot-unblocking-invite-rescue.test.mjs
 * Proves ResearchMD in-app pilot invite URL onboarding (?rmd_pilot_invite=...&route=...&role=...)
 * and Rescue Recorder ("Record help needed" -> SMD.pilot.recordRescue + #rmdPilotBanner update),
 * plus strict rejection of unauthenticated / rescued sessions from genuine pass counts.
 * Synthetic data only. No em or en dashes.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");

function makeDomEnv(searchQuery) {
  const ls = new Map();
  const helpWrap = {
    innerHTML: "",
    querySelector: function (sel) {
      if (sel === '[data-rmd-action="pilot-rescue"]' && helpWrap.innerHTML.indexOf('data-rmd-action="pilot-rescue"') !== -1) {
        return {
          getAttribute: function (k) { return k === "data-rmd-action" ? "pilot-rescue" : null; }
        };
      }
      return null;
    }
  };

  let clickHandler = null;
  const rootEl = {
    hidden: false,
    className: "",
    classList: {
      _set: new Set(),
      add: function (c) { this._set.add(c); },
      remove: function (c) { this._set.delete(c); },
      contains: function (c) { return this._set.has(c); }
    },
    setAttribute: function () {},
    removeAttribute: function () {},
    focus: function () {},
    getAttribute: function () { return null; },
    addEventListener: function (ev, fn) {
      if (ev === "click") clickHandler = fn;
    },
    querySelector: function (sel) {
      if (sel === "#rmdHelpWrap") return helpWrap;
      if (sel === "#rmdScreenBody" || sel === "#rmdScreen" || sel === "#rmdNav" || sel === "#rmdTitle" || sel === "#rmdSub" || sel === "#rmdProj" || sel === "#rmdBody") {
        return { innerHTML: "", textContent: "", hidden: false, style: {}, classList: { add: function () {}, remove: function () {} }, setAttribute: function () {}, removeAttribute: function () {}, focus: function () {}, querySelector: function () { return null; }, querySelectorAll: function () { return []; } };
      }
      return null;
    },
    querySelectorAll: function () { return []; }
  };

  let createdRoot = false;
  const doc = {
    getElementById: function (id) {
      if (id === "researchMD") return createdRoot ? rootEl : null;
      return null;
    },
    addEventListener: function () {},
    removeEventListener: function () {},
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; },
    createElement: function (tag) {
      if (tag === "div" && !createdRoot) {
        createdRoot = true;
        return rootEl;
      }
      return {
        tagName: tag,
        id: "",
        textContent: "",
        innerHTML: "",
        style: {},
        classList: { add: function () {}, remove: function () {}, contains: function () { return false; } },
        setAttribute: function () {},
        removeAttribute: function () {},
        focus: function () {},
        addEventListener: function () {},
        querySelector: function () { return null; },
        querySelectorAll: function () { return []; },
        appendChild: function () {}
      };
    },
    head: { appendChild: function () {} },
    body: {
      classList: { add: function () {}, remove: function () {}, contains: function () { return false; } },
      appendChild: function () {}
    }
  };

  const win = {
    document: doc,
    location: { origin: "https://stewardmd.in", search: searchQuery },
    localStorage: {
      getItem: function (k) { return ls.has(k) ? ls.get(k) : null; },
      setItem: function (k, v) { ls.set(k, String(v)); }
    },
    history: { replaceState: function () {}, pushState: function () {} },
    addEventListener: function () {},
    Promise: Promise,
    Error: Error,
    Object: Object,
    Array: Array,
    RegExp: RegExp,
    String: String,
    JSON: JSON,
    Math: Math,
    Date: Date,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout
  };
  win.window = win;
  win.globalThis = win;
  return {
    win,
    ls,
    helpWrap,
    dispatchClickOnAction: function (actionName, reason) {
      assert.ok(clickHandler, "clickHandler must be bound on rootEl");
      const btn = {
        getAttribute: function (k) {
          if (k === "data-rmd-action") return actionName;
          if (k === "data-reason") return reason || "";
          return null;
        },
        closest: function (sel) {
          return sel === "[data-rmd-action]" ? btn : null;
        }
      };
      clickHandler({ target: btn, preventDefault: function () {} });
    }
  };
}

test("research.js parses ES5 cleanly via vm.Script", () => {
  assert.doesNotThrow(() => new vm.Script(read("research.js"), { filename: "research.js" }));
});

test("v60 pilot invite query param initializes SMD_RESEARCH.pilot, renders rescue strip, increments rescues, and never marks rescued/unauth session genuine", () => {
  const { win, ls, helpWrap, dispatchClickOnAction } = makeDomEnv("?rmd_pilot_invite=rmd_inv_test&route=thesis&role=pg_thesis_resident");
  const ctx = vm.createContext(win);
  new vm.Script(read("research-phase1-guided.js"), { filename: "research-phase1-guided.js" }).runInContext(ctx);
  new vm.Script(read("research.js"), { filename: "research.js" }).runInContext(ctx);

  const SMD = ctx.SMD_RESEARCH;
  assert.ok(SMD && SMD.pilot, "SMD_RESEARCH.pilot must be exported");

  SMD.open({ screen: "projects" });

  const sess0 = SMD.pilot.getSession();
  assert.equal(sess0.inviteId, "rmd_inv_test");
  assert.equal(sess0.routeKey, "thesis");
  assert.equal(sess0.personaRole, "pg_thesis_resident");
  assert.equal(sess0.isFixture, true);
  assert.equal(sess0.rescues.length, 0);

  assert.match(helpWrap.innerHTML, /rmdPilotBanner/);
  assert.match(helpWrap.innerHTML, /Pilot session rmd_inv_test/);
  assert.match(helpWrap.innerHTML, /Rescues: 0/);
  assert.match(helpWrap.innerHTML, /data-rmd-action="pilot-rescue"/);

  dispatchClickOnAction("pilot-rescue", "Confused on thesis SPSS upload");

  const sess1 = SMD.pilot.getSession();
  assert.equal(sess1.rescues.length, 1);
  assert.equal(sess1.rescues[0].stepId, "projects");
  assert.equal(sess1.rescues[0].reason, "Confused on thesis SPSS upload");
  assert.match(helpWrap.innerHTML, /Rescues: 1/);

  const stored = JSON.parse(ls.get("smd_rmd_pilot_v1"));
  assert.equal(stored.rescues.length, 1);

  const verdict = SMD.phase1.finalizePilotSessionBundle(
    sess1,
    { metrics: { totalPdfWords: 6620, mainBodyWords: 3315 } },
    { finalPackageSha256: "a".repeat(64) }
  );
  assert.equal(verdict.isGenuineUnaidedPass, false);
  assert.equal(verdict.derivedOutcome.wouldPay, false);
  assert.equal(verdict.derivedOutcome.readiness, "RED");
  assert.equal(verdict.derivedOutcome.submissionBlocked, true);
  assert.ok(verdict.rejectionReasons.includes("rescues_required_nonzero"));
  assert.ok(verdict.rejectionReasons.includes("missing_authenticated_clinician_session"));
});

test("v61 createPilotInviteLink distinguishes all 3 personas/checklists and redactPilotInviteForExport redacts live tokens", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const phase1 = require(join(ROOT, "research-phase1-guided.js"));
  const inv1 = phase1.createPilotInviteLink({ role: "pg_thesis_resident", routeKey: "thesis", baseUrl: "https://stewardmd.in/" });
  const inv2 = phase1.createPilotInviteLink({ role: "faculty_low_research", routeKey: "cohort", baseUrl: "https://stewardmd.in/" });
  const inv3 = phase1.createPilotInviteLink({ role: "sr_curious_no_prospero", routeKey: "sr", baseUrl: "https://stewardmd.in/" });

  assert.equal(inv1.personaRole, "pg_thesis_resident");
  assert.equal(inv2.personaRole, "faculty_low_research");
  assert.equal(inv3.personaRole, "sr_curious_no_prospero");
  assert.notEqual(inv1.onboardingChecklist[1], inv2.onboardingChecklist[1]);
  assert.notEqual(inv2.onboardingChecklist[0], inv3.onboardingChecklist[0]);
  assert.match(inv3.onboardingChecklist[0], /PROSPERO/i);

  const red1 = phase1.redactPilotInviteForExport(inv1);
  const red2 = phase1.redactPilotInviteForExport(inv2);
  const red3 = phase1.redactPilotInviteForExport(inv3);
  for (const r of [red1, red2, red3]) {
    assert.equal(r.inviteToken, "[REDACTED]");
    assert.equal(r.inviteId, "rmd_inv_[REDACTED]");
    assert.equal(r.tokenRedacted, true);
    assert.ok(!/rmd_inv_[0-9a-f]{8,}/i.test(r.inviteUrl), "Redacted URL must not expose raw inviteId");
  }
});
