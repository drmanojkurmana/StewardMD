/* dutypack-flags.js - Offline Duty Pack feature-flag registry (window.SMD_DUTYPACK_FLAGS).
 * Resolution per flag: ?query param -> localStorage -> default.
 * Dual export: module.exports for node tests, window.SMD_DUTYPACK_FLAGS for the app.
 * Flag smd_duty_pack defaults OFF (?dutypack=1 or localStorage smd_duty_pack="1").
 */
(function () {
  "use strict";

  var DEFS = {
    smd_duty_pack: {
      type: "bool",
      def: false,
      query: "dutypack",
      desc: "Offline Duty Pack: Home status pill and one-tap offline bundle preloader and cache verifier. DEFAULT OFF; ?dutypack=1 or localStorage smd_duty_pack='1' enables."
    }
  };

  function store() { try { return localStorage; } catch (e) { return null; } }
  function search() { try { return (typeof location !== "undefined" && location && location.search) || ""; } catch (e) { return ""; } }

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

  function on() { return get("smd_duty_pack") === true; }

  var API = {
    DEFS: DEFS,
    defs: function () { return DEFS; },
    get: get,
    set: set,
    all: all,
    bool: function (k) { return !!get(k); },
    on: on
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_DUTYPACK_FLAGS = API;
})();
