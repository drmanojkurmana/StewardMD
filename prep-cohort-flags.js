/* prep-cohort-flags.js — PrepNucleus College Cohort Leaderboards flag registry.
 * Sibling of clinix-flags.js / pglog-flags.js — same DEFS/get/set/all shape,
 * same resolution order: ?query param -> localStorage -> default. Persistence is localStorage only.
 * Dual export: module.exports for node tests, window.SMD_PREP_COHORT_FLAGS for the browser.
 *
 * Default OFF (smd_prep_cohort = false). ?cohort=1 or localStorage.smd_prep_cohort = "1" turns it on.
 */
(function (G) {
  "use strict";

  var DEFS = {
    smd_prep_cohort: {
      type: "bool",
      def: false,
      query: "cohort",
      desc: "College cohort weekly leaderboards in PrepNucleus (opt-in, default OFF). " +
        "When off, no Cohort UI renders and no /api/prep/cohort requests are sent."
    }
  };

  function store() { try { return G.localStorage; } catch (e) { return null; } }
  function search() { try { return (G.location && G.location.search) || ""; } catch (e) { return ""; } }

  function rawQuery(alias) {
    if (!alias) return null;
    var m = search().match(new RegExp("[?&]" + alias + "=([^&]+)"));
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return null; }
  }

  function coerce(def, raw) {
    if (raw == null) return def.def;
    if (def.type === "bool") return raw === "1" || raw === "on" || raw === "true";
    return raw;
  }

  function get(key) {
    var def = DEFS[key];
    if (!def) return null;
    var q = rawQuery(def.query);
    if (q != null) return coerce(def, q);
    var s = store();
    return coerce(def, s ? s.getItem(key) : null);
  }

  function set(key, val) {
    var def = DEFS[key], s = store();
    if (!def || !s) return false;
    var out = val ? "1" : "0";
    try { s.setItem(key, out); return true; } catch (e) { return false; }
  }

  function isOn(key) { return !!get(key || "smd_prep_cohort"); }

  function all() {
    var out = {}, k;
    for (k in DEFS) if (Object.prototype.hasOwnProperty.call(DEFS, k)) out[k] = get(k);
    return out;
  }

  var API = { DEFS: DEFS, get: get, set: set, isOn: isOn, all: all };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) module.exports = API;
  else G.SMD_PREP_COHORT_FLAGS = API;
})(typeof window !== "undefined" ? window : this);
