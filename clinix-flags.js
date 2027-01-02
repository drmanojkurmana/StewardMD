/* clinix-flags.js — CliniX · flag registry. Sibling of thorex-flags.js / sknx-flags.js.
 *
 * NOTE (2026-08-23, owner decision): smd_clinix and smd_clinix_draft both default ON. The app is
 * distributed only to the owner and testers, so gating CliniX behind a flag only cost them time.
 * The per-lesson "Draft, pending clinician review" line and the source citations stay on every
 * screen, so nothing claims to be approved that is not.
 *
 * RELEASED (2026-09-25, owner decision): CliniX is on for ALL users by default and is no longer
 * labelled Beta. smd_clinix_draft stays ON because every pathway is still ai_drafted; the per-lesson
 * "Draft, pending clinician review" line therefore stays until R1 clinical sign-off marks content
 * approved. Do not remove that line to make the module look finished.
 *
 * Resolution order: ?query param -> localStorage -> default. Persistence is localStorage only.
 * Dual export: module.exports for node tests, window.SMD_CLINIX_FLAGS for the browser.
 *
 * PUBLIC-RELEASE-GATE: smd_clinix is the master flag. It is currently def:TRUE (owner decision,
 * 2026-08-23, recorded at the top of this file) because the app ships only to testers. Flag off
 * must be a COMPLETE no-op (clinix.js returns before touching DOM).
 *
 * smd_clinix_draft is the one that matters for safety: with it OFF the runtime refuses to render
 * any content object whose review.status is not approved/published. It is currently def:TRUE, so
 * unreviewed content DOES render today, badged "Draft, pending clinician review". That is
 * deliberate for testers and is the single flag that must be flipped to false before any public
 * release - do not read the default as a safety guarantee.
 */
(function () {
  "use strict";

  // type: bool | int | tri (true/false/null) | enum. def: default when unset. query: ?alias (or null).
  var DEFS = {
    smd_clinix: {
      type: "bool", def: true, query: "clinix",
      desc: "CliniX clinical-learning module master flag. ON by default for ALL users, no longer " +
        "Beta (owner decision 2026-09-25; first turned on for testers 2026-08-23)."
    },
    smd_clinix_draft: {
      type: "bool", def: true, query: "clinixdraft",
      desc: "Kept for compatibility only. Owner decision 2026-09-28: CliniX shows all content, with no " +
        "draft or review notes, whatever this flag says."
    },
    smd_clinix_tutor: {
      type: "bool", def: true, query: "clinixtutor",
      desc: "MaiK tutor turns inside a lesson (Phase 2). Off = deterministic content only. " +
        "Turned ON by owner decision 2026-08-26: the feature is complete and read through the " +
        "registry, so the default is the only thing that was holding it back."
    },
    smd_clinix_ai_patient: {
      type: "bool", def: true, query: "clinixaipatient",
      desc: "Let MaiK role-play the case patient for a question the script does not match. ON by owner " +
        "decision 2026-09-27, once it ran on its own server endpoint (/clinix-patient: the role and " +
        "rules live server side, answers only from the case's authored facts, never a new symptom, " +
        "CliniX quota bucket, cheap model). Scripted matches are still answered deterministically " +
        "first; ?clinixaipatient=0 restores the scripted fallback plus did-you-mean only."
    },
    smd_clinix_lazy: {
      type: "bool", def: true, query: "clinixlazy",
      desc: "Load the CliniX scripts on the first open instead of on every app launch (2026-09-27). " +
        "Off = the old eager load at startup (clinix.js). Either way flag-off CliniX loads nothing."
    },
    smd_clinix_pn: {
      type: "bool", def: true, query: "clinixpn",
      desc: "PrepNucleus look for CliniX (owner 2026-10-16: clean, neat, professional, like PrepNucleus): " +
        "the PrepNucleus layout (top wash, round header buttons, grouped cards, capsule buttons) in CliniX's " +
        "own palette: Candle, Juniper, Coral, Leaf. Off (?clinixpn=0) restores the teal CliniX look. CSS only, scoped to #clinixRoot.cx-pn."
    },
    smd_clinix_habit: {
      type: "bool", def: true, query: "clinixhabit",
      desc: "Daily habit (owner 2026-12-16): the Today card on CliniX home (learn, practise, spaced review, MCQs), " +
        "the study plan, the CliniX reminders and the streak CliniX shares with PrepNucleus (clinix-habit.js, " +
        "clinix-bridge.js). Honest by design: every tick comes from real activity. Off (?clinixhabit=0): none of it shows."
    },
    smd_clinix_bridge: {
      type: "bool", def: true, query: "clinixbridge",
      desc: "PrepNucleus <-> CliniX links (owner 2026-12-16): a topic's MCQs in PrepNucleus, a PrepNucleus answer's " +
        "CliniX topic, the CliniX row on PrepNucleus home (clinix-bridge.js). Off (?clinixbridge=0): no cross links."
    },
    smd_clinix_heartsounds: {
      type: "bool", def: true, query: "clinixheart",
      desc: "Heart sounds course (owner 2026-12-16, his recorded lessons): step lessons that explain then play each sound, " +
        "a live trace, timing drawings, drills, compare and the listening test (clinix-sounds.js). Off (?clinixheart=0): the row is hidden."
    },
    smd_clinix_lungsounds: {
      type: "bool", def: true, query: "clinixlung",
      desc: "Lung sounds course (owner 2026-12-16, his recorded lessons), the same engine as the heart course, with a breath " +
        "drawing and a chest map (clinix-sounds.js). Off (?clinixlung=0): the row is hidden."
    },
    smd_pocketsteth: { // pocketsteth
      type: "bool", def: true, query: "pocketsteth", // pocketsteth
      desc: "PocketSteth phone-microphone learning tool (owner 2026-12-26: on for everyone). Off (?pocketsteth=0): the row is hidden." // pocketsteth
    }, // pocketsteth
    smd_clinix_haptics: {
      type: "bool", def: true, query: "clinixhaptics",
      desc: "Haptic feedback on lesson turns and answer checks (iOS native only)."
    },
    smd_clinix_uncleared_media: {
      type: "bool", def: true, query: "clinixmedia",
      desc: "Render media whose licence is not cleared. ON by explicit owner instruction 2026-09-28 " +
        "(the owner takes responsibility for the media shown; disclosed in Terms/Disclaimer v3.2)."
    },
    smd_clinix_viva_tier: {
      type: "enum", values: ["mbbs", "pg"], def: "mbbs", query: "clinixtier",
      desc: "Viva difficulty ceiling. mbbs = levels 1-3 (basics through bedside application). " +
        "pg = starts at level 2 and reaches level 4 (postgraduate). A student preference, not a flag " +
        "an author flips - persisted so it survives between viva sessions."
    },
    smd_clinix_viva_voice: {
      type: "bool", def: true, query: "clinixvoice",
      desc: "Spoken viva: MaiK speaks the question aloud (native TTS) and the student answers by " +
        "voice (on-device Whisper via SMD_VOICE, same STT already used by MaiK Ask - falls back to " +
        "the device's default on-device recognizer if Whisper is not built for this platform). " +
        "On by default; a student can turn it off per device."
    }
  };

  function store() { try { return localStorage; } catch (e) { return null; } }
  function search() { try { return (location && location.search) || ""; } catch (e) { return ""; } }

  function rawQuery(alias) {
    if (!alias) return null;
    var m = search().match(new RegExp("[?&]" + alias + "=([^&]+)"));
    if (!m) return null;
    // A malformed escape (?clinix=%E0) must not throw out of every isOn()/bool() call.
    try { return decodeURIComponent(m[1]); } catch (e) { return null; }
  }

  function coerce(def, raw) {
    if (raw == null) return def.def;
    switch (def.type) {
      case "bool": return raw === "1" || raw === "on" || raw === "true";
      case "int": { var n = parseInt(raw, 10); return isNaN(n) ? def.def : n; }
      case "tri": return raw === "1" ? true : raw === "0" ? false : def.def;
      case "enum": return def.values && def.values.indexOf(raw) >= 0 ? raw : def.def;
      default: return raw;
    }
  }

  function get(key) {
    var def = DEFS[key]; if (!def) return null;
    var q = rawQuery(def.query); if (q != null) return coerce(def, q);   // ?query wins
    var s = store(); return coerce(def, s ? s.getItem(key) : null);
  }

  function set(key, val) {
    var def = DEFS[key], s = store(); if (!def || !s) return false;
    var out = def.type === "bool" ? (val ? "1" : "0")
      : def.type === "tri" ? (val === true ? "1" : val === false ? "0" : "")
      : String(val);
    try { s.setItem(key, out); return true; } catch (e) { return false; }
  }

  function all() {
    var o = {};
    for (var k in DEFS) { if (Object.prototype.hasOwnProperty.call(DEFS, k)) o[k] = get(k); }
    return o;
  }

  var API = {
    DEFS: DEFS, get: get, set: set, all: all,
    bool: function (k) { return !!get(k); },
    int: function (k) { var v = get(k); return typeof v === "number" ? v : (DEFS[k] ? DEFS[k].def : 0); }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_CLINIX_FLAGS = API;
})();
