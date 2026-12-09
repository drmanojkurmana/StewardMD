/* referral-flags.js: Two-sided referral program feature-flag registry (SMD_REFERRAL_FLAGS).
 * Resolution per flag: ?query param -> localStorage -> default. Persistence is localStorage only.
 * Dual export: module.exports for node tests, window.SMD_REFERRAL_FLAGS for the app.
 *
 * smd_referral2 defaults OFF. With it off, nothing the user sees or any request changes.
 */
(function () {
  "use strict";

  var DEFS = {
    smd_referral2: {
      type: "bool",
      def: false,
      query: "referral2",
      desc: "Two-sided referral program (30 days StewardMD Pro or PrepNucleus Pro for both referrer and verified referee). DEFAULT OFF."
    }
  };

  function store() { try { return localStorage; } catch (e) { return null; } }
  function search() { try { return (location && location.search) || ""; } catch (e) { return ""; } }

  function rawQuery(alias) {
    if (!alias) return null;
    var m = search().match(new RegExp("[?&]" + alias + "=([^&]+)"));
    return m ? decodeURIComponent(m[1]) : null;
  }

  function truthy(v) { return v === "1" || v === "true" || v === "on" || v === "yes"; }
  function falsy(v) { return v === "0" || v === "false" || v === "off" || v === "no"; }

  function get(name) {
    var def = DEFS[name];
    if (!def) return null;
    var q = rawQuery(def.query);
    if (q !== null) {
      if (truthy(q)) return true;
      if (falsy(q)) return false;
    }
    var s = store();
    if (s) {
      try {
        var v = s.getItem(name);
        if (v !== null) {
          if (truthy(v)) return true;
          if (falsy(v)) return false;
        }
      } catch (e) {}
    }
    return def.def;
  }

  function set(name, on) {
    var s = store();
    if (!s || !DEFS[name]) return false;
    try { s.setItem(name, on ? "1" : "0"); return true; } catch (e) { return false; }
  }

  function all() {
    var out = {};
    for (var k in DEFS) if (Object.prototype.hasOwnProperty.call(DEFS, k)) out[k] = get(k);
    return out;
  }

  var API = {
    DEFS: DEFS,
    defs: DEFS,
    get: get,
    set: set,
    all: all,
    bool: function (k) { return !!get(k); }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_REFERRAL_FLAGS = API;
})();
