/* StewardMD - MaiK Proof feature flags (mirrors washare-flags.js / queue-flags.js).
 * Resolution: ?query -> localStorage -> default. Exposes window.SMD_MAIK_PROOF_FLAGS. No PHI, no network.
 *
 * POSTURE: owner request of 2026-12-09 - ships ON behind flag smd_maik_proof (def: true) so it can
 * be switched off with ?maikproof=0 or localStorage.setItem("smd_maik_proof", "0").
 */
(function (root) {
  "use strict";
  var G = root;
  var LS = (function () { try { return G.localStorage; } catch (e) { return null; } })();

  function queryVal(name) {
    try {
      var s = (G.location && G.location.search) || "";
      if (!s) return null;
      return new URLSearchParams(s).get(name);
    } catch (e) {
      return null;
    }
  }

  var DEFS = {
    smd_maik_proof: {
      type: "bool",
      def: true,
      query: "maikproof",
      desc: "Sentence-level source citations, unsupported markers, and passage source sheet on MaiK answers. Default ON."
    },
    smd_maik_evproof: {
      type: "bool",
      def: false,
      query: "maikev",
      desc: "Evidence Review abstract grounding, source sheet citations, and PubMed links. Default OFF."
    }
  };

  function raw(key) {
    var d = DEFS[key];
    if (!d) return null;
    var q = queryVal(d.query);
    if (q === "1" || q === "true") {
      try { LS && LS.removeItem(key); } catch (e) {}
      return "1";
    }
    if (q === "0" || q === "false") {
      try { LS && LS.setItem(key, "0"); } catch (e) {}
      return "0";
    }
    var v = null;
    try { v = LS && LS.getItem(key); } catch (e) {}
    if (v === "1" || v === "0") return v;
    return d.def ? "1" : "0";
  }

  function bool(key) { return raw(key) === "1"; }
  function set(key, val) { try { LS && LS.setItem(key, val ? "1" : "0"); } catch (e) {} }
  function on() { return bool("smd_maik_proof"); }
  function evOn() { return bool("smd_maik_evproof"); }
  function defs() { return DEFS; }

  var API = { bool: bool, set: set, on: on, evOn: evOn, defs: defs, _version: 1 };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.SMD_MAIK_PROOF_FLAGS = API;
})(typeof window !== "undefined" ? window : globalThis);
