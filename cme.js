/* cme.js - CME/CPD credit tracker module entry.
 * Flag gate + #cmeRoot overlay + window.CME / window.SMD_CME.
 * Sibling of pglog.js / surgx.js / clinix.js.
 *
 * INVARIANT: when smd_cme is OFF (the default), open() and boot() are complete
 * no-ops: #cmeRoot is never created, councils.json is never fetched, and no
 * listener or storage write is performed.
 */
(function () {
  "use strict";

  var ROOT_ID = "cmeRoot";

  function flags() {
    try { return (typeof window !== "undefined" && window.SMD_CME_FLAGS) || null; } catch (e) { return null; }
  }
  function on() {
    var f = flags();
    return !!(f && f.bool("smd_cme"));
  }
  function haptic(k) {
    try { if (window.SMD_HAPTICS && SMD_HAPTICS[k]) SMD_HAPTICS[k](); } catch (e) {}
  }

  function root() {
    var el = document.getElementById(ROOT_ID);
    if (el) return el;
    el = document.createElement("div");
    el.id = ROOT_ID;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "CME Credits");
    document.body.appendChild(el);
    return el;
  }

  function open(routeOrOpts) {
    if (!on()) return;
    var el = root();
    el.classList.add("cme-open");
    document.documentElement.classList.add("cme-lock");
    haptic("light");
    try {
      if (window.SMD_CME_SCREENS && SMD_CME_SCREENS.mount) {
        SMD_CME_SCREENS.mount(el, routeOrOpts);
      }
    } catch (e) {
      try { console.warn("[cme] mount", e); } catch (_) {}
    }
  }

  function close() {
    var el = document.getElementById(ROOT_ID);
    if (el) el.classList.remove("cme-open");
    document.documentElement.classList.remove("cme-lock");
    try {
      if (window.SMD_CME_SCREENS && SMD_CME_SCREENS.onClose) {
        SMD_CME_SCREENS.onClose();
      }
    } catch (e) {}
  }

  function isOpen() {
    var el = document.getElementById(ROOT_ID);
    return !!(el && el.classList.contains("cme-open"));
  }

  function quickLog(prefill) {
    if (!on()) return;
    open({ route: "add", prefill: prefill || {} });
  }

  function recordActivity(act) {
    if (!on()) return;
    try {
      if (window.SMD_CME_SCREENS && SMD_CME_SCREENS.recordRecentActivity) {
        SMD_CME_SCREENS.recordRecentActivity(act);
      }
    } catch (e) {}
  }

  function deepLink() {
    try {
      var m = (location.search || "").match(/[?&]cmeroute=([^&]+)/);
      return m ? decodeURIComponent(m[1]) : "";
    } catch (e) { return ""; }
  }

  function wireActivityEvents() {
    if (wireActivityEvents._wired || typeof document === "undefined") return;
    wireActivityEvents._wired = true;

    document.addEventListener("click", function (ev) {
      if (!on()) return;
      var t = ev.target && ev.target.closest ? ev.target.closest("[data-cme-bulletin]") : null;
      if (!t) return;
      ev.preventDefault();
      var id = t.getAttribute("data-cme-id") || "";
      var title = t.getAttribute("data-cme-title") || "Clinical Bulletin";
      var org = t.getAttribute("data-cme-org") || "StewardMD Clinical Bulletin";
      var dt = t.getAttribute("data-cme-date") || "";
      var prefill = {
        title: title,
        organiser: org,
        date: dt,
        hours: 0.5,
        category: "Clinical Bulletin / Module",
        sourceRef: { type: "bulletin", id: id, label: title }
      };
      recordActivity(prefill);
      quickLog(prefill);
    });

    document.addEventListener("smd:clinix-completed", function (ev) {
      if (!on()) return;
      var d = (ev && ev.detail) || {};
      var label = d.diseaseName ? (d.diseaseName + (d.skillTitle ? " (" + d.skillTitle + ")" : "")) : (d.skillTitle || "CliniX module");
      recordActivity({
        title: "CliniX: " + label,
        organiser: "StewardMD CliniX",
        hours: 0.5,
        category: "Clinical Bulletin / Module",
        sourceRef: { type: "clinix", id: String(d.diseaseId || "") + ":" + String(d.skillId || ""), label: label }
      });
    });
  }

  function boot() {
    if (!on()) return;
    wireActivityEvents();
    var d = deepLink();
    if (d) {
      try { open(d); } catch (e) {}
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else setTimeout(boot, 0);
  }

  var API = {
    open: open,
    close: close,
    isOn: on,
    isOpen: isOpen,
    quickLog: quickLog,
    recordActivity: recordActivity
  };

  if (typeof window !== "undefined") {
    window.CME = API;
    window.SMD_CME = API;
  }
})();
