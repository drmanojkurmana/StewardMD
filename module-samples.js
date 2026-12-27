/* StewardMD: "free sample, full on any paid plan" for six learning modules (owner decision 4, 2026-12-27).
 * Ophthalmos, Tokos, Anaesthetica (Narke), EndoVision, KardiQ X lessons, ResearchMD.
 * RadioAnatome and AnatoMotion are not part of this and never call it.
 *
 * ONE flag: localStorage smd_module_samples = "1" (or ?modulesamples=1 for the current load). DEFAULT OFF.
 * Every call site is written as  SMD_MODULE_SAMPLES.active() && ...  so with the flag off the old code path
 * runs untouched. A Pro account, and a comp Ultimate or Clinician Pro account, is never limited: paid() is the
 * same three-way rule CliniX uses (billing verdict, early access, pro-verified body class).
 *
 * The sample for a module is the first unit (a lesson unit), the first few cases, or the first few ECG lessons.
 * Locked rows stay visible with a lock; a tap calls deny(), which asks the live plan once and otherwise opens
 * SMD_PRO_NOTICE with the module's own reason key (never a key the old Resident locks already use).
 * ES5, dual export (browser global + CommonJS) so test/module-samples.test.mjs can drive it in node.
 */
(function (root) {
  "use strict";

  var FLAG = "smd_module_samples";
  // One reason key per module. pro-notice.js has a label for each.
  var REASONS = {
    ophthalmos: "ophthalmos-sample", tokos: "tokos-sample", narke: "narke-sample",
    endovision: "endovision-sample", kardiqx: "kardiqx-sample", research: "research-sample", kardia: "kardiqx-sample"
  };
  // What a free account keeps. unit: first N lesson units. cases: first N cases of a clinic (or of each route).
  // ecg: first N ECG atlas lessons.
  var LIMITS = { unit: 1, cases: 5, endoCases: 2, ecg: 5 };

  function ls() { try { return root.localStorage || null; } catch (e) { return null; } }
  function query() {
    try { var m = (root.location && root.location.search || "").match(/[?&]modulesamples=([^&]+)/); return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
  }
  function on() {
    var q = query();
    if (q != null) return q === "1" || q === "on" || q === "true";
    var s = ls();
    try { return !!s && s.getItem(FLAG) === "1"; } catch (e) { return false; }
  }
  // Same rule as clinix-screens.js isPro: the billing verdict alone missed comp and early-access plans.
  function paid() {
    try {
      var P = root.SMD_PRO;
      if (P && P.isProSync && P.isProSync()) return true;
      if (P && P.hasEarlyAccess && P.hasEarlyAccess()) return true;
      if (root.document && root.document.body && root.document.body.classList.contains("pro-verified")) return true;
    } catch (e) {}
    return false;
  }
  // True only when this account is limited to the sample.
  function active() { return on() && !paid(); }

  // Pure rules, so the gate is testable without any module.
  function unitLocked(unitIndex) { return active() && unitIndex >= LIMITS.unit; }
  function caseLocked(index, perGroup) { return active() && index >= (perGroup || LIMITS.cases); }
  function ecgLocked(index) { return active() && index >= LIMITS.ecg; }

  function notice(mod) {
    var key = REASONS[mod] || "menu";
    try { if (root.SMD_PRO_NOTICE && root.SMD_PRO_NOTICE.show) { root.SMD_PRO_NOTICE.show(key); return; } } catch (e) {}
    try { if (root.SMD_PRO && root.SMD_PRO.openPaywall) { root.SMD_PRO.openPaywall(key); return; } } catch (e) {}
    try { if (root.toast) root.toast("The full module is part of StewardMD Pro"); } catch (e) {}
  }
  /* A Pro account must never be told to upgrade. paid() is the LAST KNOWN verdict, false on a fresh install
   * or before the account restores, so a refusal is final only after one live /billing/status answer.
   * retry (optional) re-runs the door when that answer is Pro. Same shape as clinix-screens.js showLocked. */
  var checking = false;
  function sessionPending() {
    try {
      var p = root.SMD_ACCOUNT && root.SMD_ACCOUNT.profile && root.SMD_ACCOUNT.profile();
      if (!p || !p.signedIn || p.isGuest) return false;
      return !(root.SMD_AUTH && root.SMD_AUTH.currentUser);
    } catch (e) { return false; }
  }
  function deny(mod, retry) {
    try {
      if (root.SMD_PRO && root.SMD_PRO.isPro && typeof retry === "function") {
        if (checking) return;
        checking = true;
        var done = function () {
          checking = false;
          if (paid()) { try { retry(); } catch (e) {} return; }
          notice(mod);
        };
        var t0 = Date.now();
        (function poll() {
          if (!sessionPending() || Date.now() - t0 > 5000) { root.SMD_PRO.isPro().then(done, done); return; }
          setTimeout(poll, 200);
        })();
        return;
      }
    } catch (e) {}
    notice(mod);
  }

  var api = {
    FLAG: FLAG, LIMITS: LIMITS, REASONS: REASONS,
    on: on, paid: paid, active: active,
    unitLocked: unitLocked, caseLocked: caseLocked, ecgLocked: ecgLocked, deny: deny
  };
  root.SMD_MODULE_SAMPLES = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
