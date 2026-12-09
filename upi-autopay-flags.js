/* upi-autopay-flags.js — UPI AutoPay monthly subscriptions feature-flag registry.
 * Resolution: ?query -> localStorage -> default (OFF).
 * Exposes window.SMD_UPI_AUTOPAY_FLAGS (and module.exports for Node tests).
 * Additive: with smd_upi_autopay OFF, paywall and Settings render identically to baseline.
 */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : globalThis;
  var DEFS = {
    smd_upi_autopay: {
      type: "bool",
      def: false,
      query: "upiautopay",
      desc: "Offer 'Pay monthly with UPI AutoPay' on monthly plans (web/Android) and show mandate status in Settings when server RZP_SUBS_ON==='1'. Default OFF."
    }
  };

  function store() { try { return G.localStorage || null; } catch (e) { return null; } }
  function searchStr() { try { return (G.location && G.location.search) || ""; } catch (e) { return ""; } }
  function rawQuery(alias) {
    if (!alias) return null;
    var s = searchStr();
    var m = s.match(new RegExp("[?&]" + alias + "=([^&]+)"));
    return m ? decodeURIComponent(m[1]) : null;
  }
  function coerce(def, raw) {
    if (raw == null) return def.def;
    var s = String(raw).toLowerCase();
    if (def.type === "bool") {
      if (s === "1" || s === "on" || s === "true") return true;
      if (s === "0" || s === "off" || s === "false") return false;
      return def.def;
    }
    return raw;
  }
  function get(key) {
    var def = DEFS[key]; if (!def) return null;
    var q = rawQuery(def.query);
    if (q != null) return coerce(def, q);
    var st = store();
    return coerce(def, st ? st.getItem(key) : null);
  }
  function set(key, val) {
    var def = DEFS[key], st = store();
    if (!def || !st) return false;
    var out = def.type === "bool" ? (val ? "1" : "0") : String(val);
    try { st.setItem(key, out); return true; } catch (e) { return false; }
  }
  function bool(key) { return !!get(key); }
  function on() { return bool("smd_upi_autopay"); }
  function all() {
    var o = {};
    for (var k in DEFS) { if (Object.prototype.hasOwnProperty.call(DEFS, k)) o[k] = get(k); }
    return o;
  }
  function defs() { return DEFS; }

  var API = { get: get, set: set, bool: bool, on: on, all: all, defs: defs };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_UPI_AUTOPAY_FLAGS = API;
  else G.SMD_UPI_AUTOPAY_FLAGS = API;
})();
