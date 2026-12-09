/* StewardMD - WhatsApp Share feature flags (mirrors rxchoice-flags.js / queue-flags.js).
 * Resolution: ?query -> localStorage -> default. Exposes window.SMD_WA_SHARE_FLAGS. No PHI, no network.
 *
 * POSTURE: master flag smd_wa_share is DEFAULT OFF (def: false). When off, nothing the user sees
 * or any request changes anywhere in the app. Test on device with ?washare=1 or
 * localStorage.setItem("smd_wa_share", "1").
 */
(function (root) {
  "use strict";
  var G = root;
  var LS = (function () { try { return G.localStorage; } catch (e) { return null; } })();
  var Q = (function () {
    try { return new URLSearchParams((G.location && G.location.search) || ""); }
    catch (e) { return { get: function () { return null; } }; }
  })();

  var DEFS = {
    smd_wa_share: {
      type: "bool",
      def: false,
      query: "washare",
      desc: "Send prescriptions and follow-up / diet / lifestyle sheets to patients or colleagues via WhatsApp (Capacitor Share or wa.me). Default OFF."
    },
    smd_wa_share_footer: {
      type: "bool",
      def: true,
      query: "washarefoot",
      desc: "Include a small 'Sent via StewardMD' line in the WhatsApp footer (toggleable in Settings)."
    }
  };

  function raw(key) {
    var d = DEFS[key];
    if (!d) return null;
    var q = null;
    try { q = Q.get(d.query); } catch (e) {}
    if (q === "1" || q === "true") return "1";
    if (q === "0" || q === "false") return "0";
    var v = null;
    try { v = LS && LS.getItem(key); } catch (e) {}
    if (v === "1" || v === "0") return v;
    return d.def ? "1" : "0";
  }

  function bool(key) { return raw(key) === "1"; }
  function set(key, val) { try { LS && LS.setItem(key, val ? "1" : "0"); } catch (e) {} }
  function on() { return bool("smd_wa_share"); }
  function footerOn() { return bool("smd_wa_share_footer"); }
  function defs() { return DEFS; }

  var API = { bool: bool, set: set, on: on, footerOn: footerOn, defs: defs, _version: 1 };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.SMD_WA_SHARE_FLAGS = API;
})(typeof window !== "undefined" ? window : globalThis);
