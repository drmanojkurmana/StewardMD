/* digest-flags.js — feature-flag registry for Morning rounds and night-duty digest (SMD_DIGEST_FLAGS).
 * Resolution per flag: ?query param -> localStorage -> default. Persistence is localStorage only.
 * Dual export: module.exports for node tests, window.SMD_DIGEST_FLAGS for the browser.
 * Flag smd_digest defaults OFF. With the flag off, digest.js is a complete no-op: nothing is
 * scheduled, no API requests are made, and no Settings or home UI changes.
 */
(function () {
  "use strict";

  var DEFS = {
    smd_digest: {
      type: "bool",
      def: false,
      query: "digest",
      desc: "Morning rounds (07:30) and night-duty (20:00) twice-daily local digest reminder. Default OFF."
    }
  };

  function store()  { try { return localStorage; } catch (e) { return null; } }
  function search() { try { return (location && location.search) || ""; } catch (e) { return ""; } }

  function rawQuery(alias) {
    if (!alias) return null;
    var m = search().match(new RegExp("[?&]" + alias + "=([^&]+)"));
    return m ? decodeURIComponent(m[1]) : null;
  }
  function truthy(v) { return v === "1" || v === "true" || v === "on" || v === "yes"; }
  function falsy(v)  { return v === "0" || v === "false" || v === "off" || v === "no"; }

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

  function on() { return get("smd_digest") === true; }

  var API = {
    DEFS: DEFS,
    defs: function () { return DEFS; },
    get: get,
    set: set,
    all: all,
    bool: function (k) { return !!get(k); },
    on: on,
    _version: 1
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_DIGEST_FLAGS = API;
})();
