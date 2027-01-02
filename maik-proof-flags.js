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
      def: true,
      query: "maikev",
      desc: "Evidence Review abstract grounding, source sheet citations, and PubMed links. Default ON (owner, 2026-12-27)."
    },
    smd_maik_cite2: {
      type: "bool",
      def: true,
      query: "maikcite",
      desc: "Second-pass AI citation check, amber Check source / Source disagrees markers, and Best evidence label on MaiK Cloud answers. Default ON (owner, 2026-12-27)."
    }
  };

  function raw(key) {
    var d = DEFS[key];
    if (!d) return null;
    var q = queryVal(d.query);
    if (q === "1" || q === "true") {
      try { LS && LS.removeItem(key); } catch (e) {}
      if (!d.def) {
        try { LS && LS.setItem(key, "1"); } catch (e) {}
      }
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
  function cite2On() { return bool("smd_maik_cite2"); }
  function defs() { return DEFS; }

  var API = { bool: bool, set: set, on: on, evOn: evOn, cite2On: cite2On, defs: defs, _version: 2 };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.SMD_MAIK_PROOF_FLAGS = API;
})(typeof window !== "undefined" ? window : globalThis);
