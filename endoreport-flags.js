/* endoreport-flags.js: Endoscopy Clinical Reporting feature-flag registry (window.SMD_ENDOREPORT_FLAGS).
 *
 * Same shape as kardia-flags.js. Resolution per flag: ?query param wins, else localStorage, else the default.
 *
 * Every flag here is OFF by default. FLIP-BEFORE-RELEASE: none of these may default on until physical-device testing
 * and clinical validation are complete (docs/ENDOSCOPY_CLINICAL_REPORTING_VALIDATION.md).
 *
 * CLINICAL_VALIDATED is a code constant, not a flag, so no device setting can turn it on. While it is false every
 * screen of the module and every page of every report says the build is not validated for clinical use, and signed
 * reports are marked as validation-build signatures. Changing it needs a reviewed code change after validation.
 */
(function () {
  "use strict";
  var CLINICAL_VALIDATED = false;

  var DEFS = {
    smd_endoreport: {
      type: "bool", def: false, query: "endoreport",
      desc: "Endoscopy Clinical Reporting entry in the Endoscopy Lab hub. DEFAULT OFF. A tester turns it on per device with ?endoreport=1 or localStorage smd_endoreport = 1. The Endoscopy Lab simulator is unchanged either way."
    },
    smd_endoreport_cloud: {
      type: "bool", def: false, query: "endoreportcloud",
      desc: "Offer MaiK wording of the draft (minimised text only, never identifiers, audio or images). DEFAULT OFF here, and the server also refuses unless ENDOREPORT_AI=1."
    },
    smd_endoreport_net: {
      type: "bool", def: false, query: "endoreportnet",
      desc: "Offer network video sources (WebRTC from a local device). DEFAULT OFF: no streaming device has been tested."
    }
  };

  function store() { try { return localStorage; } catch (e) { return null; } }
  function search() { try { return (location && location.search) || ""; } catch (e) { return ""; } }
  function rawQuery(alias) {
    if (!alias) return null;
    var m = search().match(new RegExp("[?&]" + alias + "=([^&]+)"));
    return m ? decodeURIComponent(m[1]) : null;
  }
  function coerce(def, raw) {
    if (raw == null) return def.def;
    if (def.type === "bool") return raw === "1" || raw === "on" || raw === "true";
    return raw;
  }
  function get(key) {
    var def = DEFS[key]; if (!def) return null;
    var q = rawQuery(def.query); if (q != null) return coerce(def, q);
    var s = store(), raw = s ? s.getItem(key) : null;
    return coerce(def, raw);
  }
  function set(key, val) {
    var def = DEFS[key], s = store(); if (!def || !s) return false;
    try { s.setItem(key, def.type === "bool" ? (val ? "1" : "0") : String(val)); return true; } catch (e) { return false; }
  }
  function all() { var o = {}; for (var k in DEFS) if (DEFS.hasOwnProperty(k)) o[k] = get(k); return o; }

  var API = { DEFS: DEFS, CLINICAL_VALIDATED: CLINICAL_VALIDATED, get: get, set: set, all: all, bool: function (k) { return !!get(k); } };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_ENDOREPORT_FLAGS = API;
})();
