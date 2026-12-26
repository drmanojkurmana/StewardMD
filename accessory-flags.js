/* accessory-flags.js: flags for the Watch, AirPods, Pencil, camera and screen features (window.SMD_ACC_FLAGS).
 * Same shape as endoreport-flags.js. Per flag: ?query wins, else localStorage, else the default. "0" is always the kill switch.
 * Off by default = not yet tried on a real device, or it needs a specialist or regulatory answer first
 * (vault/plans/Accessory-Features-Mac-Plan.md, sections 5 and 7). Turning one on by default needs the owner's word. */
(function () {
  "use strict";
  var DEFS = {
    smd_code_team: { def: true, query: "codeteam", desc: "Code Blue team: one lead phone, others join with a code and pick a role; one merged log." },
    smd_code_prompts: { def: false, query: "codeprompts", desc: "Role prompts in a real code. In a team drill they are always on. DEFAULT OFF." },
    smd_code_fatigue: { def: false, query: "codefatigue", desc: "Drills only: a cue to consider switching when the compression rate falls or turns uneven. DEFAULT OFF." },
    smd_watch_shift: { def: true, query: "watchshift", desc: "Watch counters, named timers, voice notes, pulse practice and hand hygiene coach." },
    smd_duty_wrapped: { def: true, query: "dutywrapped", desc: "Duty Wrapped: the doctor's own steps, floors and highest heart rate for one duty." },
    smd_head_motion: { def: false, query: "headmotion", desc: "Head gestures from AirPods in SURGX and EndoScribe. DEFAULT OFF." },
    smd_otos_live: { def: false, query: "otoslive", desc: "Live vertigo coach and crystal model from one AirPod. DEFAULT OFF." },
    smd_pencil_tests: { def: true, query: "penciltests", desc: "Psyche Pencil and finger drawing tests." },
    smd_neuron_exam: { def: true, query: "neuronexam", desc: "Neuron cranial nerve kit." },
    smd_vibration_foot: { def: false, query: "footvib", desc: "Research: foot vibration steps from the phone. DEFAULT OFF." },
    smd_eye_exam: { def: true, query: "eyeexam", desc: "Ophthalmos acuity, near, colour and contrast tests on a measured screen." },
    smd_pupil: { def: false, query: "pupil", desc: "Research: pupil light response from the camera. DEFAULT OFF." },
    smd_burn_paint: { def: true, query: "burnpaint", desc: "Paint a burn on a body chart; fills the Lund and Browder calculator." },
    smd_wound_lidar: { def: false, query: "woundlidar", desc: "Research: wound area with LiDAR on iPhone Pro. DEFAULT OFF." },
    smd_ecg_calipers: { def: true, query: "ecgcalipers", desc: "ECG calipers on a photo or PDF, calibrated by the doctor on the grid." },
    smd_time_machine: { def: true, query: "timemachine", desc: "ICU timeline: what was charted at each hour, by organ system." },
    smd_alarm_listen: { def: false, query: "alarmlisten", desc: "Research: name a monitor alarm by its sound. Testers only, DEFAULT OFF." },
    smd_glasses: { def: false, query: "glasses", desc: "Research: photo from smart glasses. Testers only, DEFAULT OFF." }
  };
  function store() { try { return localStorage; } catch (e) { return null; } }
  function query(alias) {
    try { var m = ((location && location.search) || "").match(new RegExp("[?&]" + alias + "=([^&]+)")); return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
  }
  function yes(raw) { return raw === "1" || raw === "on" || raw === "true"; }
  function get(key) {
    var d = DEFS[key]; if (!d) return false;
    var q = query(d.query); if (q != null) return yes(q);
    var s = store(), raw = null; try { raw = s ? s.getItem(key) : null; } catch (e) {}
    return raw == null ? d.def : yes(raw);
  }
  function set(key, on) { try { if (!DEFS[key]) return false; store().setItem(key, on ? "1" : "0"); return true; } catch (e) { return false; } }
  function all() { var o = {}; Object.keys(DEFS).forEach(function (k) { o[k] = get(k); }); return o; }
  var API = { DEFS: DEFS, get: get, on: get, set: set, all: all };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_ACC_FLAGS = API;
})();
