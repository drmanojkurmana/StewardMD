/* profile-setup.js — THE profile form. Name, phone, place of work, degree, speciality.
 * ============================================================================================
 * WHY: the Profile card already stores these under users/{uid}/profile/self, and the curated
 * institution directory already exists. What was missing is anything that ASKS. So the fields sat
 * empty, the directory looked "gone", and nothing in the app knew the clinician's degree or
 * speciality.
 *
 * ONE FORM, ONE DIRECTORY (2026-09-25). There used to be two. email-auth.js asked a new doctor for
 * their state, city and hospital at sign-up, against one list; this file then asked the SAME doctor
 * on the next app start for their "college / hospital", against a different list. Two questions,
 * two answers, two lists that disagreed. Reported from a real device: "why two times institution is
 * asked, I need one unified institution/hospital directory". email-auth.js now calls
 * SMD_PROFILE_SETUP.open() instead of rendering its own, and both read SMD_INSTITUTIONS
 * (institutions-in.js), which merges every curated list plus what doctors have typed here.
 *
 * Behaviour: on every app start, once auth has resolved, if a signed-in user is missing any of the
 * four fields we open this form. It can be postponed ("Later") but returns on the next start, which
 * is what the owner asked for. It never blocks a guest and never blocks the app.
 *
 * SELF-CONTAINED overlay on purpose: it must be able to run at boot, before/independently of
 * home.js's sheet system, and it must not fight the Profile sheet for the same DOM node.
 *
 * Writes the SAME Firestore doc the Profile card reads, so the two are never out of sync:
 *   users/{uid}/profile/self  ->  { phone, hospital, degree, speciality }
 * Exposes window.SMD_PROFILE_SETUP = { open, needed, missing, DEGREES, SPECIALITIES }.
 * ============================================================================================ */
(function () {
  "use strict";

  var ROOT_ID = "pfSetupRoot";
  var SNOOZE_KEY = "smd_profile_setup_snoozed_at";   // per-app-open postponement only

  /* ONBOARDING ORDER (2026-11-26).
   * This form is optional ("Later"), but it used to open within ~1.6 s of the first sign-in, on
   * top of the verification gate, the app-lock chooser and phone verification. New order: the app
   * reaches its first screen, and at most ONE optional onboarding sheet is shown per session.
   * Reversible without a rebuild:
   *   localStorage smd_onb_legacy="1" restores the old immediate profile prompt.
   * The session budget is shared by any optional sheet that adopts it (see
   * docs/research/ONBOARDING_ORDER.md). sessionStorage, so it resets on the next app open. */
  var ONB_LEGACY = "smd_onb_legacy";
  var ONB_OPTIONAL = "smd_onb_optional_shown";
  var ONB_POLLS = 120;   // 120 x 500 ms: give up until the next app open, never block the app

  function legacyOrder() { try { return localStorage.getItem(ONB_LEGACY) === "1"; } catch (e) { return false; } }
  function optionalShown() { try { return sessionStorage.getItem(ONB_OPTIONAL) === "1"; } catch (e) { return false; } }
  function markOptionalShown() { try { sessionStorage.setItem(ONB_OPTIONAL, "1"); } catch (e) {} }

  /* Pure sequencing decision, also the unit-test seam (SMD_PROFILE_SETUP._onb.decide).
   * legacy wins so a device can always get the old order back; the per-session budget comes next
   * so no second optional sheet can stack; then we wait for the first screen; a caller that has
   * not already decided (force=false) still asks needed(). */
  function decideOnb(st) {
    st = st || {};
    if (st.legacy) return "open-now";
    if (st.shown) return "skip-session";
    if (!st.foreground) return "wait";
    if (!st.force && st.needed === false) return "skip-not-needed";
    return "open";
  }

  function onScreen(el) {
    if (!el) return false;
    var cs; try { cs = getComputedStyle(el); } catch (e) { return false; }
    if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return false;
    var r; try { r = el.getBoundingClientRect(); } catch (e) { return false; }
    return !!(r && r.width > 2 && r.height > 2);
  }
  function preHomeGate() {
    var ids = ["accountGate", "introPoster", "verifyGate", "splash", "smdBootSplash"];
    for (var i = 0; i < ids.length; i++) { if (onScreen(document.getElementById(ids[i]))) return true; }
    return false;
  }
  /* Anything the doctor is already doing: a security sheet, the sign-in flow, a module overlay or
   * the guided tour. The profile prompt must never stack on these, and must not land over
   * ResearchMD while the doctor is working in it. */
  function appBusy() {
    if (preHomeGate()) return true;
    try { var EA = window.SMD_EMAIL_AUTH; if (EA && EA.flowOpen && EA.flowOpen()) return true; } catch (e) {}
    var byId = ["smdApplock", "phvRoot", "pfSetupRoot", "ob2Root"];
    for (var i = 0; i < byId.length; i++) {
      var el = document.getElementById(byId[i]);
      if (!onScreen(el)) continue;
      if (byId[i] === "phvRoot" && !el.classList.contains("on")) continue;
      return true;
    }
    var bySel = ["#researchMD", "#icuRoot.on", "#hvSheet.on", "#maikSheet.on", "#mcOverlay.on"];
    for (var j = 0; j < bySel.length; j++) {
      var node; try { node = document.querySelector(bySel[j]); } catch (e) { node = null; }
      if (!onScreen(node)) continue;
      if (bySel[j] === "#researchMD" && node.hasAttribute("hidden")) continue;
      return true;
    }
    var wel; try { wel = document.querySelector(".smdt-wel"); } catch (e) { wel = null; }
    if (wel && wel.style && wel.style.display === "flex") return true;
    var card; try { card = document.querySelector(".smdt-card"); } catch (e) { card = null; }
    if (card && card.style && card.style.display === "block") return true;
    return false;
  }
  function firstScreenReady() {
    if (typeof document === "undefined") return false;
    if (preHomeGate()) return false;
    var h; try { h = document.getElementById("homeV2"); } catch (e) { h = null; }
    if (!h) return true;   // shell without the home container: gates clear is enough
    return h.classList.contains("on") && onScreen(h);
  }
  function whenFirstScreen(cb) {
    var n = 0;
    (function tick() {
      if (firstScreenReady() && !appBusy()) { cb(true); return; }
      if (++n > ONB_POLLS) { cb(false); return; }
      setTimeout(tick, 500);
    })();
  }

  /* Postgraduate qualifications as they are actually written in India. MBBS is included even though
   * the request listed only the PG degrees: this form is mandatory-ish, and an intern, house officer
   * or medical officer holding only MBBS must be able to complete it truthfully rather than pick a
   * degree they do not hold. */
  var DEGREES = ["MBBS", "MD", "MS", "DM", "MCh", "DNB", "DrNB", "Diploma", "Other"];

  /* The Role box (owner, 2026-09-26): who the user is decides which Home tools open for them
   * (role-features.js). Stored on the profile doc as the KEY (student|intern|resident|doctor); the
   * form shows the label. A registration verification later overrides the declared role. */
  var ROLE_OPTS = [
    { key: "student", label: "Medical student (UG)" }, { key: "intern", label: "Intern" },
    { key: "resident", label: "PG Resident" }, { key: "doctor", label: "Doctor (practising)" }
  ];
  var ROLE_LABELS = ROLE_OPTS.map(function (r) { return r.label; });
  function roleKey(v) {
    var s = String(v == null ? "" : v).trim().toLowerCase();
    for (var i = 0; i < ROLE_OPTS.length; i++) if (s === ROLE_OPTS[i].key || s === ROLE_OPTS[i].label.toLowerCase()) return ROLE_OPTS[i].key;
    return "";
  }
  function roleLabel(v) { var k = roleKey(v); for (var i = 0; i < ROLE_OPTS.length; i++) if (ROLE_OPTS[i].key === k) return ROLE_OPTS[i].label; return ""; }
  function isTraineeRole(v) { var k = roleKey(v); return k === "student" || k === "intern"; }

  /* Broad but finite. Covers the MD/MS/DNB, DM/MCh/DrNB and the common diploma tracks. */
  var SPECIALITIES = [
    "Internal Medicine", "General Surgery", "Paediatrics", "Obstetrics & Gynaecology",
    "Anaesthesiology", "Orthopaedics", "Radiodiagnosis", "Pathology", "Microbiology",
    "Pharmacology", "Physiology", "Anatomy", "Biochemistry", "Forensic Medicine",
    "Community Medicine", "Dermatology, Venereology & Leprosy", "Psychiatry",
    "Otorhinolaryngology (ENT)", "Ophthalmology", "Respiratory Medicine", "Emergency Medicine",
    "Family Medicine", "Geriatric Medicine", "Hospital Administration", "Nuclear Medicine",
    "Radiation Oncology", "Transfusion Medicine", "Sports Medicine", "Palliative Medicine",
    "Cardiology", "Neurology", "Nephrology", "Gastroenterology", "Hepatology", "Endocrinology",
    "Medical Oncology", "Clinical Haematology", "Rheumatology", "Clinical Immunology",
    "Infectious Diseases", "Critical Care Medicine", "Neonatology", "Paediatric Cardiology",
    "Cardiothoracic & Vascular Surgery", "Neurosurgery", "Urology", "Surgical Oncology",
    "Plastic & Reconstructive Surgery", "Paediatric Surgery", "Surgical Gastroenterology",
    "Vascular Surgery", "Endocrine Surgery", "Trauma Surgery", "Dentistry / OMFS",
    "Physical Medicine & Rehabilitation", "Other"
  ];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function toast(m) { try { if (window.toast) window.toast(m); } catch (e) {} }
  function uid() { try { return (window.SMD_AUTH && SMD_AUTH.currentUser && SMD_AUTH.currentUser.uid) || null; } catch (e) { return null; } }
  /* "male", "female", or "" when the doctor has not chosen. Nothing is written for them: the app already treats an
   * unset gender as Male (boss-cele.js SMD_GENDER), which is all the owner's "Male when not chosen" rule needs. */
  function genderOf(d) { var g = d && d.gender; return g === "female" || g === "male" ? g : ""; }
  /* Save through the server (POST /api/auth/save-profile) with the signed-in user's token. Resolves true
   * on success. Bounded at 15 s: CapacitorHttp ignores AbortController. */
  function saveViaServer(d) {
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 15000);
      function end(v) { if (!done) { done = true; clearTimeout(t); resolve(v); } }
      try {
        var u = window.SMD_AUTH && SMD_AUTH.currentUser;
        if (!u || typeof u.getIdToken !== "function") { end(false); return; }
        u.getIdToken().then(function (tok) {
          var rk = roleKey(d.role);
          return fetch((window.SMD_API_BASE || "") + "/api/auth/save-profile", {
            method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok },
            body: JSON.stringify({ role: rk, gender: genderOf(d), name: d.name, phone: d.phone, state: d.state, city: d.city, hospital: d.hospital, degree: d.degree, speciality: d.speciality })
          });
        }).then(function (r) { end(!!(r && r.ok)); }).catch(function () { end(false); });
      } catch (e) { end(false); }
    });
  }
  function db() { try { return window.SMD_DB || null; } catch (e) { return null; } }
  function docRef() { var u = uid(), d = db(); return (u && d) ? d.collection("users").doc(u).collection("profile").doc("self") : null; }

  /* Getting to that ref, rather than giving up on it.
   *
   * Owner, from a device with full signal: "not able to save after being online" - Save answered
   * "You are offline. Try again once you are connected." on a filled-in form. Nothing about that
   * was true. Save read window.SMD_DB once and, finding it empty, blamed the network.
   *
   * SMD_DB is set by SMD_bootFirebase, and Firebase is LAZY (index.html SMD_loadFirebase, kicked
   * once from requestIdleCallback). Two ways that leaves this sheet with no db:
   *   - this form opens ~800ms after boot and can simply beat the idle load;
   *   - if that ONE attempt failed (booted on a dead network), the loader resets and waits for
   *     somebody to call it again. Nothing here ever did, so the SDK stayed absent for the rest of
   *     the session however good the signal later became. That is the reported bug exactly.
   * So: load it on demand, and wait for auth to restore before concluding anything, because
   * currentUser is empty until the persisted session comes back. */
  function ensureRef(cb) {
    var r = docRef();
    if (r) { cb(r, null); return; }
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      var ref = docRef();
      // Tell the two apart: signed out is the doctor's to fix, no SDK is ours.
      cb(ref, ref ? null : (db() ? "auth" : "sdk"));
    }
    if (!window.SMD_loadFirebase) { finish(); return; }
    try {
      window.SMD_loadFirebase(function () {
        var a = null;
        try { a = window.SMD_AUTH; } catch (e) {}
        if (a && !a.currentUser && a.onAuthStateChanged) {
          try {
            var un = a.onAuthStateChanged(function () { try { if (un) un(); } catch (e) {} finish(); });
            setTimeout(finish, 4000);
            return;
          } catch (e) {}
        }
        finish();
      });
    } catch (e) { finish(); return; }
    // The loader calls back on failure too, but not if a script load hangs outright.
    setTimeout(finish, 8000);
  }

  /* The whole profile, asked once. `req` marks what Save insists on; state and city are helpers for
   * finding the institution, so they are offered but never block a doctor whose hospital is already
   * named. */
  var FIELDS = [
    { key: "role", label: "I am a", kind: "choice", opts: ROLE_LABELS, ph: "Choose your role", req: true, title: "What best describes you?" },
    { key: "name", label: "Full name", kind: "text", ph: "Dr Jane Doe", req: true },
    /* Owner 2026-11-11: Male or Female, Male when not chosen. Only picks which doctor plays the "You are the boss"
       celebration; never blocks Save. 2027-01-02: nothing is shown as chosen until the doctor taps one. */
    { key: "gender", label: "Gender", kind: "seg", opts: [["male", "Male"], ["female", "Female"]] },
    { key: "phone", label: "Phone number", kind: "tel", ph: "10-digit mobile number", req: true },
    { key: "state", label: "State / UT", kind: "state", ph: "Choose your state" },
    { key: "city", label: "City / district", kind: "city", ph: "Search your city" },
    { key: "hospital", label: "Hospital / institution", kind: "hospital", ph: "Search the directory", req: true },
    { key: "degree", label: "Degree", kind: "choice", opts: DEGREES, ph: "Choose your qualification", req: true },
    { key: "speciality", label: "Speciality", kind: "choice", opts: SPECIALITIES, ph: "Choose your speciality", req: true }
  ];

  function missing(d) {
    d = d || {};
    var out = [];
    for (var i = 0; i < FIELDS.length; i++) {
      if (!FIELDS[i].req) continue;                 // state/city help the search; they never block
      // A medical student or intern holds no PG degree or speciality yet: never block them on those.
      if ((FIELDS[i].key === "degree" || FIELDS[i].key === "speciality") && isTraineeRole(d.role)) continue;
      var v = FIELDS[i].key === "role" ? roleKey(d.role) : d[FIELDS[i].key];
      if (v == null || String(v).trim() === "") out.push(FIELDS[i].key);
    }
    return out;
  }
  function INST() { try { return window.SMD_INSTITUTIONS || null; } catch (e) { return null; } }

  /* ── the overlay ──────────────────────────────────────────────────────────────────────────── */
  function styleOnce() {
    if (document.getElementById("pfSetupCss")) return;
    var st = document.createElement("style");
    st.id = "pfSetupCss";
    st.textContent = [
      "#" + ROOT_ID + "{position:fixed;inset:0;z-index:17000;display:none;align-items:flex-end;justify-content:center;box-sizing:border-box;padding-bottom:var(--pfs-kb,0px);background:rgba(15,23,42,.46);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);transition:padding-bottom .2s cubic-bezier(.2,.8,.2,1)}",
      "#" + ROOT_ID + ".on{display:flex}",
      "#" + ROOT_ID + " .pfs-card{width:100%;max-width:560px;max-height:92vh;overflow:auto;-webkit-overflow-scrolling:touch;background:var(--hpanel,#fff);color:var(--hink,#0f172a);border-radius:20px 20px 0 0;padding:18px 16px calc(var(--sai-bottom,env(safe-area-inset-bottom,0px)) + 18px);box-shadow:0 -8px 40px -8px rgba(15,23,42,.4);font-family:var(--v3-font,-apple-system,'Segoe UI',Roboto,system-ui,sans-serif)}",
      "#" + ROOT_ID + " .pfs-t{font:800 18px/1.25 var(--v3-font,system-ui);margin:2px 0 4px}",
      "#" + ROOT_ID + " .pfs-s{font:500 13px/1.45 var(--v3-font,system-ui);color:var(--hmut,#64748b);margin:0 0 14px}",
      /* THE FORM (owner, 2027-01-02, Android: "Can't scroll and worst UI"). Title and Save stay put and only the
       * middle scrolls, so Save is always on screen: over the home bar, and over the keyboard. Nine identical boxes
       * became three short groups: who you are, where you work, your training. */
      "#" + ROOT_ID + " .pfs-card{box-sizing:border-box;max-height:min(92vh,calc(100vh - var(--sai-top,env(safe-area-inset-top,0px)) - 12px));max-height:min(92dvh,calc(100dvh - var(--sai-top,env(safe-area-inset-top,0px)) - 12px))}",
      "#" + ROOT_ID + " .pfs-card.pfs-form{display:flex;flex-direction:column;overflow:hidden;padding:0;border-radius:24px 24px 0 0;background:var(--v3-bg,#f8fafc);color:var(--v3-ink,#0f172a)}",
      "#" + ROOT_ID + " .pfs-head{flex:0 0 auto;padding:20px 16px 12px}",
      "#" + ROOT_ID + " .pfs-form .pfs-t{font-size:22px;line-height:28px;margin:0 0 4px}",
      "#" + ROOT_ID + " .pfs-form .pfs-s{font-size:14px;line-height:20px;color:var(--v3-muted,#64748b);margin:0}",
      "#" + ROOT_ID + " .pfs-prog{display:flex;align-items:center;gap:12px;margin-top:12px;font:600 13px/16px var(--v3-font,system-ui);color:var(--v3-muted,#64748b)}",
      "#" + ROOT_ID + " .pfs-prog i{flex:1;height:4px;border-radius:999px;overflow:hidden;background:var(--v3-border,#e2e8f0)}",
      "#" + ROOT_ID + " .pfs-prog i b{display:block;height:100%;width:0;border-radius:999px;background:var(--v3-primary,#0f766e);transition:width .25s cubic-bezier(.2,.8,.2,1)}",
      "#" + ROOT_ID + " .pfs-scroll{flex:1 1 auto;min-height:0;overflow-x:hidden;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;padding:4px 16px 20px}",
      "#" + ROOT_ID + " .pfs-gh{margin:16px 4px 8px;font:700 13px/16px var(--v3-font,system-ui);color:var(--v3-muted,#64748b)}",
      "#" + ROOT_ID + " .pfs-col:first-child>.pfs-gh:first-child{margin-top:4px}",
      "#" + ROOT_ID + " .pfs-group{border:1px solid var(--v3-border,#e2e8f0);border-radius:16px;background:var(--v3-panel,#fff);overflow:hidden}",
      "#" + ROOT_ID + " .pfs-group .pfs-f+.pfs-f{border-top:1px solid var(--v3-border,#e2e8f0)}",
      "#" + ROOT_ID + " .pfs-row{position:relative;display:flex;align-items:center;gap:12px;min-height:52px;padding:0 16px}",
      "#" + ROOT_ID + " .pfs-l{flex:0 0 112px;font:500 14px/18px var(--v3-font,system-ui);color:var(--v3-muted,#64748b)}",
      "#" + ROOT_ID + " .pfs-in,#" + ROOT_ID + " .pfs-pick{width:100%;box-sizing:border-box;padding:12px;border:1px solid var(--hbd,#e2e8f0);border-radius:12px;font:600 16px var(--v3-font,system-ui);background:var(--hpanel,#fff);color:var(--hink,#0f172a);text-align:left;min-height:48px}",
      "#" + ROOT_ID + " .pfs-row .pfs-in,#" + ROOT_ID + " .pfs-row .pfs-pick{flex:1 1 0;width:auto;min-width:0;min-height:50px;margin:0;padding:14px 0;border:0;border-radius:0;outline:0;box-shadow:none;background:transparent;color:var(--v3-ink,#0f172a);font-size:16px;line-height:22px;-webkit-appearance:none;appearance:none}",
      "#" + ROOT_ID + " .pfs-pick{cursor:pointer}",
      /* a row that opens a list: the arrow says so, and the whole row is the button */
      "#" + ROOT_ID + " .pfs-row .pfs-pick{padding-right:24px}",
      "#" + ROOT_ID + " .pfs-row .pfs-pick::before{content:'';position:absolute;inset:0}",
      "#" + ROOT_ID + " .pfs-row .pfs-pick::after{content:'';position:absolute;right:18px;top:50%;width:8px;height:8px;margin-top:-5px;border:solid var(--v3-muted,#64748b);border-width:2px 2px 0 0;transform:rotate(45deg)}",
      "#" + ROOT_ID + " .pfs-row:has(.pfs-pick:active),#" + ROOT_ID + " .pfs-role:active{background:var(--v3-panel-2,#f1f5f9)}",
      "#" + ROOT_ID + " .pfs-row:focus-within{box-shadow:inset 0 0 0 2px var(--v3-primary,#0f766e);border-radius:15px}",
      "#" + ROOT_ID + " .pfs-in::placeholder,#" + ROOT_ID + " .pfs-pick.unset{color:var(--v3-muted,#64748b);font-weight:500;opacity:1}",
      /* who you are: four choices on the form itself, no list to open */
      "#" + ROOT_ID + " .pfs-roles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}",
      "#" + ROOT_ID + " .pfs-role{min-height:52px;padding:8px 12px;border:1px solid var(--v3-border,#e2e8f0);border-radius:12px;background:var(--v3-panel,#fff);color:var(--v3-ink,#0f172a);font:600 14px/18px var(--v3-font,system-ui);text-align:left;cursor:pointer}",
      "#" + ROOT_ID + " .pfs-role.on{border-color:var(--v3-primary,#0f766e);box-shadow:inset 0 0 0 1px var(--v3-primary,#0f766e);background:var(--v3-primary-soft,#ccfbf1)}",
      "#" + ROOT_ID + " .pfs-seg{flex:1 1 0;display:flex;gap:4px;padding:4px;margin-right:-8px;border-radius:12px;background:var(--v3-panel-2,#f1f5f9)}",
      "#" + ROOT_ID + " .pfs-seg button{flex:1;min-height:44px;border:0;border-radius:9px;background:transparent;font:600 14px var(--v3-font,system-ui);color:var(--v3-muted,#64748b);cursor:pointer}",
      "#" + ROOT_ID + " .pfs-seg button.on{background:var(--v3-primary,#0f766e);color:#fff}",
      "#" + ROOT_ID + " .pfs-err{font:600 13px/18px var(--v3-font,system-ui);color:#b91c1c;display:none}",
      "#" + ROOT_ID + " .pfs-row+.pfs-err{padding:0 16px 12px 140px;margin-top:-6px}",
      "#" + ROOT_ID + " .pfs-roles+.pfs-err{margin:8px 4px 0}",
      "#" + ROOT_ID + " .pfs-f.bad .pfs-err{display:block}",
      "#" + ROOT_ID + " .pfs-f.bad .pfs-role{border-color:#b91c1c}",
      "#" + ROOT_ID + " .pfs-acts{display:flex;gap:10px;margin-top:16px}",
      "#" + ROOT_ID + " .pfs-form>.pfs-acts{flex:0 0 auto;gap:12px;margin:0;padding:12px 16px max(16px,calc(8px + var(--sai-bottom,env(safe-area-inset-bottom,0px))));border-top:1px solid var(--v3-border,#e2e8f0);background:var(--v3-bg,#f8fafc)}",
      "#" + ROOT_ID + ".kb .pfs-form>.pfs-acts{padding-bottom:12px}",
      "#" + ROOT_ID + " .pfs-btn{flex:1;border:0;border-radius:12px;padding:13px;font:700 16px/22px var(--v3-font,system-ui);cursor:pointer;min-height:50px}",
      "#" + ROOT_ID + " .pfs-save{background:var(--v3-primary,#0f766e);color:#fff}",
      "#" + ROOT_ID + " .pfs-save:disabled{opacity:.6}",
      "#" + ROOT_ID + " .pfs-later{background:none;border:1px solid var(--v3-border,#e2e8f0);color:var(--v3-ink,#0f172a);flex:0 0 112px}",
      /* keyboard up, or a very short screen: give the room to the fields */
      "#" + ROOT_ID + ".kb .pfs-form .pfs-s,#" + ROOT_ID + ".kb .pfs-prog{display:none}",
      "#" + ROOT_ID + ".kb .pfs-head{padding:12px 16px 4px}",
      "@media (max-height:560px){#" + ROOT_ID + " .pfs-form .pfs-s,#" + ROOT_ID + " .pfs-prog{display:none}#" + ROOT_ID + " .pfs-head{padding:12px 16px 4px}}",
      "@media (max-width:350px){#" + ROOT_ID + " .pfs-l{flex-basis:92px}#" + ROOT_ID + " .pfs-row+.pfs-err{padding-left:120px}}",
      "#" + ROOT_ID + " .pfs-list{max-height:52vh;overflow:auto;-webkit-overflow-scrolling:touch;margin-top:8px}",
      /* THE PICKER SHEET, with the keyboard up (owner, screenshot: "cant scroll and cant see
       * option"). Two faults, both of them here. (a) 52vh is a slice of the LAYOUT viewport,
       * which iOS does not shrink for the keyboard, so the list was sized for a screen half of
       * which was behind the keys. (b) the card scrolled as one block, so the search field
       * scrolled away under the keyboard accessory bar and the rows had nowhere to go. As a
       * flex column the header and the Back button are fixed and the list is the single
       * scrolling region, sized to whatever is actually visible. */
      "#" + ROOT_ID + " .pfs-card.pfs-choose{display:flex;flex-direction:column;overflow:hidden;min-height:0}",
      "#" + ROOT_ID + " .pfs-card.pfs-choose>.pfs-t," + "#" + ROOT_ID + " .pfs-card.pfs-choose>.pfs-s," + "#" + ROOT_ID + " .pfs-card.pfs-choose>.pfs-in," + "#" + ROOT_ID + " .pfs-card.pfs-choose>.pfs-acts{flex:0 0 auto}",
      "#" + ROOT_ID + " .pfs-card.pfs-choose>.pfs-list{flex:1 1 auto;min-height:0;max-height:none}",
      "#" + ROOT_ID + ".kb .pfs-card{max-height:calc(100% - max(var(--sai-top,env(safe-area-inset-top,0px)),8px))}",
      "#" + ROOT_ID + ".kb .pfs-s{margin-bottom:8px}",
      "#" + ROOT_ID + " .pfs-opt{display:block;position:relative;width:100%;text-align:left;border:0;border-top:1px solid var(--hbd,#e2e8f0);background:none;padding:12px 36px 12px 4px;cursor:pointer;min-height:48px}",
      "#" + ROOT_ID + " .pfs-opt.on::after{content:'';position:absolute;right:12px;top:50%;width:7px;height:13px;margin-top:-9px;border:solid var(--v3-primary,#0f766e);border-width:0 2.5px 2.5px 0;transform:rotate(45deg)}",
      "#" + ROOT_ID + " .pfs-opt b{display:block;font:600 16px/22px var(--v3-font,system-ui);color:var(--hink,#0f172a)}",
      "#" + ROOT_ID + " .pfs-opt span{display:block;font:500 13px/18px var(--v3-font,system-ui);color:var(--hmut,#64748b)}",
      "#" + ROOT_ID + " .pfs-opt:active{background:rgba(15,23,42,.05)}",
      "#" + ROOT_ID + " .pfs-none{padding:14px 4px;font:500 12.5px/1.5 var(--v3-font,system-ui);color:var(--hmut,#64748b)}",
      "#" + ROOT_ID + " .pfs-hint{font:500 11.5px/1.5 var(--v3-font,system-ui);color:var(--hmut,#64748b);margin:8px 2px 0}",
      "#" + ROOT_ID + " .pfs-use{margin-top:10px;width:100%}",
      /* DARK MODE. Reported from a device: the degree and speciality pickers showed bright
       * separator lines and NO TEXT. The rows set their colour from --hink / --hmut, which are the
       * LIGHT theme's near-black on a card this block had already repainted #111b2e, so every label
       * was black on black while the --hbd borders stayed light. Every colour inside the sheet is
       * restated here; none of them may be left to inherit a light-theme token. */
      "body.dark #" + ROOT_ID + " .pfs-card{background:var(--v3-panel,#111b2e);color:var(--v3-ink,#e7edf5)}",
      "body.dark #" + ROOT_ID + " .pfs-card.pfs-form,body.dark #" + ROOT_ID + " .pfs-form>.pfs-acts{background:var(--v3-panel,#111b2e)}",
      "body.dark #" + ROOT_ID + " .pfs-group,body.dark #" + ROOT_ID + " .pfs-role{background:var(--v3-panel-2,#0f1a2b)}",
      "body.dark #" + ROOT_ID + " .pfs-role.on{background:var(--v3-primary-soft,#0c2e2a)}",
      "body.dark #" + ROOT_ID + " .pfs-seg{background:var(--v3-panel,#111b2e)}",
      "body.dark #" + ROOT_ID + " .pfs-in,body.dark #" + ROOT_ID + " .pfs-pick{background:var(--v3-panel-2,#0b1220);color:var(--v3-ink,#e7edf5);border-color:var(--v3-border,#1e2b43)}",
      "body.dark #" + ROOT_ID + " .pfs-row .pfs-in,body.dark #" + ROOT_ID + " .pfs-row .pfs-pick{background:transparent}",
      "body.dark #" + ROOT_ID + " .pfs-in::placeholder{color:var(--v3-muted,#8797ad)}",
      "body.dark #" + ROOT_ID + " .pfs-row .pfs-pick.unset{color:var(--v3-muted,#8797ad)}",
      "body.dark #" + ROOT_ID + " .pfs-t{color:var(--v3-ink,#f2f6fb)}",
      "body.dark #" + ROOT_ID + " .pfs-s,body.dark #" + ROOT_ID + " .pfs-l{color:var(--v3-muted,#9fb0c6)}",
      "body.dark #" + ROOT_ID + " .pfs-opt{border-top-color:var(--v3-border,#1e2b43)}",
      "body.dark #" + ROOT_ID + " .pfs-opt b{color:var(--v3-ink,#e7edf5)}",
      "body.dark #" + ROOT_ID + " .pfs-opt span{color:var(--v3-muted,#9fb0c6)}",
      "body.dark #" + ROOT_ID + " .pfs-opt:active{background:var(--v3-panel-2,#16223a)}",
      "body.dark #" + ROOT_ID + " .pfs-later{border-color:var(--v3-border,#1e2b43);color:var(--v3-ink,#e7edf5)}",
      "body.dark #" + ROOT_ID + " .pfs-none{color:var(--v3-muted,#9fb0c6)}",
      "body.dark #" + ROOT_ID + " .pfs-hint{color:var(--v3-muted,#8797ad)}",
      "body.dark #" + ROOT_ID + " .pfs-err{color:#ff9b95}body.dark #" + ROOT_ID + " .pfs-f.bad .pfs-role{border-color:#ff9b95}"
    ].join("\n");
    (document.head || document.documentElement).appendChild(st);
  }
  function root() {
    var el = document.getElementById(ROOT_ID);
    if (el) return el;
    styleOnce();
    el = document.createElement("div");
    el.id = ROOT_ID;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Complete your professional details");
    document.body.appendChild(el);
    return el;
  }
  /* ── keyboard ─────────────────────────────────────────────────────────────────────────────────
   * Owner, screenshot of the city picker: "cant scroll and cant see option". A position:fixed,
   * bottom-anchored sheet is laid out against the LAYOUT viewport, which iOS does not shrink when
   * the keyboard rises - so the search field ended up behind the keyboard's accessory bar and the
   * results had no room left. window.visualViewport is the part the doctor can actually see; its
   * missing height becomes the scrim's bottom padding, so the card sits ON the keyboard. The scrim
   * itself stays full screen, or the app's own chrome shows through the gap. Android's WebView
   * resizes the layout viewport itself, where this is a no-op. Same fix, same shape, as
   * phone-verify.js - see its note; these two sheets must behave identically. */
  var _vvOn = false, _vvTest = null;
  function fitViewport(vv) {
    // An explicitly passed viewport sticks (null clears it): a headless browser has no soft
    // keyboard, so the test feeds the shrunken viewport in this way.
    if (vv !== undefined) _vvTest = vv;
    var el = document.getElementById(ROOT_ID);
    if (!el || !el.classList.contains("on")) return;
    vv = _vvTest || window.visualViewport;
    if (!vv || !vv.height) return;
    var ih = window.innerHeight || vv.height;
    var kb = Math.max(0, ih - vv.height - (vv.offsetTop || 0));
    el.style.setProperty("--pfs-kb", Math.round(kb) + "px");
    el.classList.toggle("kb", kb > 80);
    // Keep whatever is being typed in on screen inside the now shorter card.
    try {
      var a = document.activeElement;
      if (kb > 80 && a && el.contains(a)) setTimeout(function () { try { a.scrollIntoView({ block: "nearest" }); } catch (e) {} }, 60);
    } catch (e) {}
  }
  function onVv() { fitViewport(undefined); }
  function bindViewport() {
    if (_vvOn || !window.visualViewport) return;
    _vvOn = true;
    try { window.visualViewport.addEventListener("resize", onVv); window.visualViewport.addEventListener("scroll", onVv); } catch (e) {}
    fitViewport();
  }
  function unbindViewport() {
    if (_vvOn) { try { window.visualViewport.removeEventListener("resize", onVv); window.visualViewport.removeEventListener("scroll", onVv); } catch (e) {} _vvOn = false; }
    _vvTest = null;
    var el = document.getElementById(ROOT_ID);
    if (el) { el.style.removeProperty("--pfs-kb"); el.classList.remove("kb"); }
  }
  function close() { var el = document.getElementById(ROOT_ID); if (el) { el.classList.remove("on"); el.innerHTML = ""; } unbindViewport(); }

  /* A searchable chooser rendered INSIDE our own overlay, so it never fights the app's sheet. */
  function chooser(title, items, current, onPick, onCancel, sub, isHospital) {
    var el = root(); el.classList.add("on");
    /* An option is EITHER a plain string ("MBBS") or an object ({name, sub}). Reading it.sub off a
     * string is the legacy String.prototype.sub trap: that native method is TRUTHY, so `it.sub || ""`
     * never fell back and every row rendered the subtitle "function sub() { [native code] }" under
     * its label - reported from a real device on both the degree and speciality pickers. `it.name`
     * escaped only by luck, since strings have no .name. Read properties from OBJECTS only.
     * (Same family as .big/.blink/.bold/.link/.sup - never probe them on an unknown value.) */
    function optName(it) { return (it && typeof it === "object") ? (it.name || "") : String(it == null ? "" : it); }
    function optSub(it) { return (it && typeof it === "object") ? (it.sub || "") : ""; }
    function rows(q) {
      q = String(q || "").toLowerCase().trim();
      var hits = [], i;
      for (i = 0; i < items.length; i++) {
        var it = items[i], name = optName(it), sub = optSub(it);
        if (!q || (name + " " + sub).toLowerCase().indexOf(q) >= 0) hits.push(it);
        if (hits.length >= 80) break;
      }
      var out = hits.map(function (it) {
        var name = optName(it), sub = optSub(it);
        return '<button type="button" class="pfs-opt' + (name === current ? " on" : "") + '" data-v="' + esc(name) + '"><b>' + esc(name) + "</b>" +
          (sub ? "<span>" + esc(sub) + "</span>" : "") + "</button>";
      }).join("");
      /* NOBODY IS BLOCKED BY A LIST SOMEBODY ELSE WROTE. No bundled directory holds every hospital
       * in India, so whatever was typed is always offered as an answer — under the hits when there
       * are some, on its own when there are none. What is typed here is remembered (see onPick), so
       * the next colleague at that hospital finds it. */
      if (!hits.length) {
        out = '<div class="pfs-none">' + (q ? "Nothing in the directory matches that." : "Start typing to search.") + "</div>";
      }
      if (q) {
        out += '<button type="button" class="pfs-btn pfs-save pfs-use" data-custom="1">Use &ldquo;' + esc(q) + '&rdquo;</button>' +
          (isHospital ? '<div class="pfs-hint">Your hospital is added to the directory on this device, so you only type it once.</div>' : "");
      }
      return out;
    }
    el.innerHTML = '<div class="pfs-card pfs-choose">' +
      '<div class="pfs-t">' + esc(title) + "</div>" +
      (sub ? '<p class="pfs-s">' + esc(sub) + "</p>" : "") +
      '<input class="pfs-in" id="pfsQ" type="search" autocomplete="off" placeholder="Search" value="">' +
      '<div class="pfs-list" id="pfsL">' + rows("") + "</div>" +
      '<div class="pfs-acts"><button type="button" class="pfs-btn pfs-later" id="pfsBack">Back</button></div></div>';
    var q = el.querySelector("#pfsQ"), list = el.querySelector("#pfsL");
    bindViewport();
    if (q) q.addEventListener("input", function () { list.innerHTML = rows(q.value); });
    el.querySelector("#pfsBack").addEventListener("click", function () { onCancel(); });
    list.addEventListener("click", function (e) {
      var c = e.target.closest && e.target.closest("[data-custom]");
      if (c) { onPick(String((q && q.value) || "").trim()); return; }
      var b = e.target.closest && e.target.closest(".pfs-opt");
      if (b) onPick(b.getAttribute("data-v"));
    });
  }

  /* The ONE directory. Institutions in the doctor's own state (and city, when they gave one) come
   * first, because a doctor in Visakhapatnam should not scroll past Delhi to reach KGH. Everything
   * else follows, so the list is still complete. */
  function hospitalItems() {
    var I = INST();
    if (!I) {
      // institutions-in.js not loaded (it is lazy): fall back to the raw curated list.
      try {
        var api = window.SMD_HOSPITALS, raw = (api && api.all) ? api.all() : [];
        return raw.map(function (h) { return { name: h.name, sub: subFor(h) }; });
      } catch (e) { return []; }
    }
    var st = String(draft.state || ""), ct = String(draft.city || "");
    var near = [], rest = [], seen = {};
    function push(list, h) {
      var k = I._norm(h.name) + "|" + I._norm(h.city);
      if (seen[k]) return;
      seen[k] = 1;
      list.push({ name: h.name, sub: subFor(h) });
    }
    if (st || ct) I.search("", { state: st, city: ct, limit: 4000 }).forEach(function (h) { push(near, h); });
    I.all().forEach(function (h) { push(rest, h); });
    return near.concat(rest);
  }
  function subFor(h) {
    return (h.city || "") + (h.state ? ", " + h.state : "") + (h.type === "medical_college" ? " · Medical college" : "");
  }
  function cityItems() {
    var I = INST(); if (!I) return [];
    var st = String(draft.state || "");
    return (st ? I.cities(st) : I.allCities()).map(function (c) {
      return st ? { name: c, sub: st } : { name: c, sub: I.stateOf(c) || "" };
    });
  }

  var draft = {};

  /* institutions-in.js merges the curated lists; both it and hospitals-in.js are lazy, so a doctor
   * who never opens this form never downloads them.
   *
   * THIS IS THE "can't see and can't search college" BUG. The old code called the bare global
   * `smdLazy(...)`, but lazy-load.js is not among the scripts index.html loads — so the call threw
   * ReferenceError inside the click handler and the picker simply never opened. The field looked
   * focused and did nothing, on every device, for every doctor. Never reach for a global the page
   * does not definitely define: this loads the script itself when the helper is absent. */
  var _loaded = {};
  function loadScript(src) {
    if (_loaded[src]) return _loaded[src];
    _loaded[src] = new Promise(function (resolve) {
      try {
        if (typeof window.smdLazy === "function") {
          Promise.resolve(window.smdLazy(src)).then(function () { resolve(true); }, function () { resolve(false); });
          return;
        }
        var el = document.createElement("script");
        el.src = src;
        el.onload = function () { resolve(true); };
        el.onerror = function () { resolve(false); };
        (document.head || document.documentElement).appendChild(el);
      } catch (e) { resolve(false); }
    });
    return _loaded[src];
  }
  /* SMD_INSTITUTIONS ships with the app and pulls the heavy data in itself, so this is one call.
   * The script load below is only for the case where that module failed to load at all. */
  function loadDirectory() {
    var I = INST();
    if (I && I.ensure) return I.ensure().then(function () { return true; });
    return loadScript("/institutions-in.js?v=inst1").then(function () {
      var J = INST();
      return J && J.ensure ? J.ensure().then(function () { return true; }) : false;
    });
  }

  // Where the form was scrolled to, so a trip to a list comes back to the same row and not to the top.
  var _formTop = 0;
  function phoneOk(v) { return String(v || "").replace(/\D/g, "").length >= 7; }
  function stillNeeded() {
    var bad = missing(draft);
    if (!phoneOk(draft.phone) && bad.indexOf("phone") < 0) bad.push("phone");
    return bad;
  }
  function showProgress(el) {
    var total = missing({ role: draft.role }).length + (roleKey(draft.role) ? 1 : 0), done = Math.max(0, total - stillNeeded().length);
    var bar = el.querySelector(".pfs-prog b"), txt = el.querySelector("#pfsDone");
    if (bar) bar.style.width = Math.round(done / total * 100) + "%";
    if (txt) txt.textContent = done + " of " + total + " done";
  }

  function form(force) {
    var el = root(); el.classList.add("on");
    bindViewport();
    var trainee = isTraineeRole(draft.role);
    function field(key) {
      var f = FIELDS.filter(function (x) { return x.key === key; })[0], v = draft[key] || "", id = "pfs_" + key;
      var err = '<div class="pfs-err" id="' + id + '_e">' + (key === "phone" ? "Enter a valid phone number."
        : key === "name" ? "Enter your name."
        : key === "hospital" ? "Choose your hospital, or type its name."
        : "Please choose one.") + "</div>";
      if (key === "role") {
        return '<div class="pfs-f" data-f="role"><div class="pfs-roles" role="radiogroup" aria-label="' + esc(f.label) + '">' + ROLE_OPTS.map(function (r) {
          var on = roleKey(v) === r.key;
          return '<button type="button" role="radio" aria-checked="' + on + '" class="pfs-role' + (on ? " on" : "") + '" data-role-tile="' + r.key + '">' + esc(r.label) + "</button>";
        }).join("") + "</div>" + err + "</div>";
      }
      var ctl;
      if (f.kind === "seg") {
        ctl = '<div class="pfs-seg" role="radiogroup" aria-labelledby="' + id + '_l">' + f.opts.map(function (o) {
          return '<button type="button" role="radio" aria-checked="' + (v === o[0]) + '" class="' + (v === o[0] ? "on" : "") + '" data-seg="' + f.key + '" data-v="' + o[0] + '">' + esc(o[1]) + "</button>";
        }).join("") + "</div>";
      } else if (f.kind === "tel") {
        ctl = '<input class="pfs-in" id="' + id + '" data-k="' + f.key + '" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="done" placeholder="' + esc(f.ph) + '" value="' + esc(v) + '">';
      } else if (f.kind === "text") {
        ctl = '<input class="pfs-in" id="' + id + '" data-k="' + f.key + '" type="text" autocomplete="name" enterkeyhint="next" placeholder="' + esc(f.ph) + '" value="' + esc(v) + '">';
      } else {
        ctl = '<button type="button" id="' + id + '" aria-labelledby="' + id + '_l ' + id + '" class="pfs-pick' + (v ? "" : " unset") + '" data-pick="' + f.key + '">' + esc(v || (!f.req || (trainee && key !== "hospital") ? "Optional" : "Choose")) + "</button>";
      }
      return '<div class="pfs-f" data-f="' + f.key + '"><div class="pfs-row"><label class="pfs-l" id="' + id + '_l"' + (f.kind === "seg" ? "" : ' for="' + id + '"') + ">" + esc(f.label) + "</label>" + ctl + "</div>" + err + "</div>";
    }
    function group(title, keys) {
      return '<div class="pfs-gh">' + title + '</div><div class="pfs-group">' + keys.map(field).join("") + "</div>";
    }
    var invite = window.SMD_REFERRAL && SMD_REFERRAL.enabled && SMD_REFERRAL.enabled()
      ? '<div class="pfs-gh">Invite code (optional)</div><div class="pfs-group"><div class="pfs-f" data-f="referralCode"><div class="pfs-row"><label class="pfs-l" for="pfsRefCode">Code</label>' +
        '<input id="pfsRefCode" class="pfs-in" data-k="referralCode" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" maxlength="12" placeholder="8 characters" value="' + esc(draft.referralCode || "") + '"></div></div></div>' +
        '<div class="pfs-hint">If a colleague shared an invite code, enter it here. Both of you get 30 days of Pro once your phone and registration are verified.</div>'
      : "";
    el.innerHTML = '<div class="pfs-card pfs-form">' +
      '<div class="pfs-head"><div class="pfs-t">Complete your profile</div>' +
        '<p class="pfs-s">Personalises your workspace and shows colleagues who you are. Stored on your account, never shared publicly.</p>' +
        '<div class="pfs-prog"><i aria-hidden="true"><b></b></i><span id="pfsDone"></span></div></div>' +
      '<div class="pfs-scroll">' +
        '<div class="pfs-col"><div class="pfs-gh">I am a</div>' + field("role") + group("About you", ["name", "gender", "phone"]) + "</div>" +
        '<div class="pfs-col">' + group("Where you work", ["state", "city", "hospital"]) + group("Your training", ["degree", "speciality"]) + invite + "</div>" +
      "</div>" +
      '<div class="pfs-acts">' +
        '<button type="button" class="pfs-btn pfs-later" id="pfsLater">Later</button>' +
        '<button type="button" class="pfs-btn pfs-save" id="pfsSave">Save</button>' +
      "</div></div>";
    var sc = el.querySelector(".pfs-scroll");
    sc.scrollTop = _formTop;
    sc.addEventListener("scroll", function () { _formTop = sc.scrollTop; }, { passive: true });
    showProgress(el);
    function touched(key) {
      showProgress(el);
      var row = el.querySelector('.pfs-f.bad[data-f="' + key + '"]');
      if (row && stillNeeded().indexOf(key) < 0) row.classList.remove("bad");
    }

    el.querySelectorAll("[data-k]").forEach(function (i) {
      i.addEventListener("input", function () { draft[i.getAttribute("data-k")] = i.value; touched(i.getAttribute("data-k")); });
      i.addEventListener("keydown", function (e) {
        if (e.key !== "Enter") return;
        e.preventDefault();
        var next = i.getAttribute("data-k") === "name" ? el.querySelector('[data-k="phone"]') : null;
        if (next) next.focus(); else i.blur();
      });
      // Android shrinks the page for the keyboard: once it has, bring the box being typed in back into view.
      i.addEventListener("focus", function () { setTimeout(function () { try { if (document.activeElement === i) i.scrollIntoView({ block: "nearest" }); } catch (e) {} }, 350); });
    });
    el.querySelectorAll("[data-role-tile]").forEach(function (b) {
      b.addEventListener("click", function () {
        draft.role = roleLabel(b.getAttribute("data-role-tile"));
        _formTop = sc.scrollTop;
        form(force);                       // a student or an intern is not asked for a degree: those rows turn optional
        var again = el.querySelector('[data-role-tile="' + b.getAttribute("data-role-tile") + '"]');
        try { if (again) again.focus({ preventScroll: true }); } catch (e) {}
      });
    });
    el.querySelectorAll("[data-seg]").forEach(function (b) {
      b.addEventListener("click", function () {
        draft[b.getAttribute("data-seg")] = b.getAttribute("data-v");
        b.parentNode.querySelectorAll("button").forEach(function (x) { var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", String(on)); });
      });
    });
    el.querySelectorAll("[data-pick]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-pick");
        var f = FIELDS.filter(function (x) { return x.key === k; })[0];
        var needsDir = (f.kind === "hospital" || f.kind === "city" || f.kind === "state");
        var p = needsDir ? loadDirectory() : Promise.resolve();
        p.then(function () {
          var I = INST();
          var items, title, sub = "";
          if (f.kind === "hospital") {
            items = hospitalItems();
            title = "Choose your hospital or college";
            sub = (draft.city || draft.state)
              ? ("Showing " + [draft.city, draft.state].filter(Boolean).join(", ") + " first. Search anywhere in India, or type your own.")
              : "Search any hospital or medical college in India, or type your own.";
          } else if (f.kind === "city") {
            items = cityItems();
            title = "Choose your city or district";
            sub = draft.state ? ("Districts and towns of " + draft.state + ".") : "Type to search anywhere in India.";
          } else if (f.kind === "state") {
            items = (I ? I.states() : []);
            title = "Choose your state or union territory";
          } else {
            items = f.opts;
            title = f.title || ("Choose your " + f.label.toLowerCase());
          }
          chooser(title, items, draft[k], function (v) {
            if (v) {
              draft[k] = v;
              /* Picking a state invalidates a city from a different one; picking a city fills the
               * state in, so the doctor never has to answer the same geography twice. */
              if (k === "state") { if (draft.city && I && I.stateOf(draft.city) !== v) draft.city = ""; }
              if (k === "city" && I && !draft.state) { var g = I.stateOf(v); if (g) draft.state = g; }
              /* A hospital the doctor typed is added to THIS DEVICE's directory, so the next
               * colleague at the same hospital finds it instead of typing it again. */
              if (k === "hospital" && I && I.remember) {
                var known = I.search(v, { limit: 3 }).some(function (h) { return I._norm(h.name) === I._norm(v); });
                if (!known) I.remember(v, draft.city, draft.state);
              }
            }
            form(force);
          }, function () { form(force); }, sub, f.kind === "hospital");
        });
      });
    });
    el.querySelector("#pfsLater").addEventListener("click", function () {
      try { sessionStorage.setItem(SNOOZE_KEY, "1"); } catch (e) {}
      close();
    });
    function finishSaved() {
      try { var rk0 = roleKey(draft.role); if (rk0 && window.SMD_ROLE) SMD_ROLE.set(rk0); } catch (e) {}
      try {
        if (draft.referralCode && window.SMD_REFERRAL && SMD_REFERRAL.enabled && SMD_REFERRAL.enabled() && SMD_REFERRAL.submitCode) {
          SMD_REFERRAL.submitCode(draft.referralCode);
        }
      } catch (e) {}
      close(); toast("Profile saved");
      // phone-verify.js waits for this to ask for the code, so the two sheets never stack.
      try { document.dispatchEvent(new CustomEvent("smd:profile-saved", { detail: { phone: draft.phone } })); } catch (e) {}
      announce(draft);
    }
    el.querySelector("#pfsSave").addEventListener("click", function () {
      // Read the live inputs first: a typed phone may not have fired input on some keyboards.
      el.querySelectorAll("[data-k]").forEach(function (i) { draft[i.getAttribute("data-k")] = String(i.value || "").trim(); });
      var bad = stillNeeded();
      el.querySelectorAll(".pfs-f").forEach(function (f) { f.classList.toggle("bad", bad.indexOf(f.getAttribute("data-f")) >= 0); });
      if (bad.length) {
        // Go to the first one that is missing: it can be above or below what is on screen.
        var first = el.querySelector(".pfs-f.bad");
        try { first.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
        toast(bad.length === 1 ? "One thing left to fill in." : bad.length + " things left to fill in.");
        return;
      }
      if (genderOf(draft)) try { if (window.SMD_GENDER) SMD_GENDER.set(draft.gender); else localStorage.setItem("smd_gender", draft.gender); } catch (e) {}
      var btn = el.querySelector("#pfsSave"); btn.disabled = true; btn.textContent = "Saving…";
      ensureRef(function (ref, why) {
      if (!ref) {
        /* No Firestore SDK (it does not run in the iOS WebView: owner, 2026-10-10, "Couldn't reach your
         * account" on a phone with full signal). Signed in is enough: the server writes the same document. */
        if (why !== "auth") {
          saveViaServer(draft).then(function (ok) {
            if (ok) { finishSaved(); return; }
            btn.disabled = false; btn.textContent = "Save";
            toast("Couldn't reach your account. Check your connection and try again.");
          });
          return;
        }
        btn.disabled = false; btn.textContent = "Save";
        toast("Sign in to save your profile.");
        return;
      }
      /* The SAME doc email-auth.js used to write, with the same keys, so a profile created by
       * either path is one profile. profileComplete is what email-auth's own prompt checks. */
      var rk = roleKey(draft.role);
      try { if (rk && window.SMD_ROLE) SMD_ROLE.set(rk); } catch (e) {}
      var out = {
        role: rk,
        name: draft.name || "", phone: draft.phone || "",
        state: draft.state || "", city: draft.city || "",
        hospital: draft.hospital || "", degree: draft.degree || "", speciality: draft.speciality || "",
        profileComplete: true, updatedAt: Date.now()
      };
      if (genderOf(draft)) out.gender = genderOf(draft);
      Promise.race([ref.set(out, { merge: true }), new Promise(function (_, rej) { setTimeout(function () { rej({ code: "sdk-timeout" }); }, 8000); })])
        .then(finishSaved)
        .catch(function () {
          // The SDK write failed or hung: the server writes the same document.
          saveViaServer(draft).then(function (ok) {
            if (ok) { finishSaved(); return; }
            btn.disabled = false; btn.textContent = "Save"; toast("Couldn't save. Check your connection.");
          });
        });
      });
    });
    return el;
  }

  /* Open the form, pre-filled with whatever is already stored. guard=true is used only by the
   * deferred first-run path: if the doctor has opened another screen while the profile was loading,
   * drop this prompt instead of landing on top of it. */
  function open(guard) {
    _formTop = 0;
    function show() { if (guard && appBusy()) return; form(true); }
    ensureRef(function (ref) {
      if (!ref) { draft = {}; show(); return; }
      ref.get().then(function (snap) {
        draft = (snap && snap.exists && snap.data()) || {};
        draft.role = roleLabel(draft.role);
        show();
      }).catch(function () { draft = {}; show(); });
    });
  }

  /* Tell the rest of the app the clinician's degree and speciality (specialty-kits.js personalises
   * Home, the default kit and MaiK from it). Professional details only, never patient data. */
  function announce(d) {
    try { if (d && (d.gender === "male" || d.gender === "female")) { if (window.SMD_GENDER) SMD_GENDER.set(d.gender); else localStorage.setItem("smd_gender", d.gender); } } catch (e) {}
    try { document.dispatchEvent(new CustomEvent("smd:profile-loaded", { detail: { degree: (d && d.degree) || "", speciality: (d && d.speciality) || "", role: roleKey(d && d.role) } })); } catch (e) {}
  }
  /* Should we ask? Signed in, not snoozed this app-open, and something is genuinely missing. */
  function needed(cb) {
    var ref = docRef();
    if (!ref) { cb(false); return; }
    try { if (sessionStorage.getItem(SNOOZE_KEY)) { cb(false); return; } } catch (e) {}
    ref.get().then(function (snap) {
      var d = (snap && snap.exists && snap.data()) || {};
      announce(d);
      cb(missing(d).length > 0, d);
    }).catch(function () { cb(false); });
  }

  /* ── auto-prompt on app start ─────────────────────────────────────────────────────────────────
   * Waits for auth to resolve rather than guessing a timeout, then schedules the optional form.
   * New sequence (unless smd_onb_legacy="1"): the first screen must be up and nothing else may be
   * on top of it, then at most one optional onboarding sheet is shown this session. */
  function legacyAsk() {
    needed(function (yes, d) {
      if (!yes) return;
      draft = d || {};
      draft.role = roleLabel(draft.role);
      setTimeout(function () { form(true); }, 400);
    });
  }
  function presentOptional(opts) {
    if (optionalShown()) return;
    if (opts.force) { markOptionalShown(); open(true); return; }
    needed(function (yes, d) {
      var act = decideOnb({ legacy: false, shown: optionalShown(), foreground: true, force: false, needed: yes });
      if (act !== "open") return;
      markOptionalShown();
      draft = d || {};
      draft.role = roleLabel(draft.role);
      setTimeout(function () {
        if (appBusy()) return;   // something opened in the settle window: skip, never stack
        form(true);
      }, 400);
    });
  }
  var _autoPending = false, _autoForce = false;
  function request(opts) {
    opts = opts || {};
    if (legacyOrder()) { if (opts.force) open(); else legacyAsk(); return; }
    if (optionalShown()) return;
    if (firstScreenReady() && !appBusy()) { presentOptional(opts); return; }
    if (_autoPending) { if (opts.force) _autoForce = true; return; }
    _autoPending = true;
    _autoForce = opts.force === true;
    whenFirstScreen(function (ok) {
      var force = _autoForce;
      _autoPending = false; _autoForce = false;
      if (!ok) return;
      if (legacyOrder()) { if (force) open(); else legacyAsk(); return; }
      presentOptional({ force: force });
    });
  }
  var _asked = false;
  function maybeAsk() {
    if (_asked) return;
    var ref = docRef(); if (!ref) return;      // not signed in yet; the auth listener will call back
    _asked = true;
    request({ force: false });
  }
  function start() {
    try {
      if (window.SMD_AUTH && SMD_AUTH.onAuthStateChanged) {
        SMD_AUTH.onAuthStateChanged(function (u) { if (u) setTimeout(maybeAsk, 1200); });
        return;
      }
    } catch (e) {}
    // Firebase not booted yet — poll briefly, then give up quietly (a guest never sees this).
    var n = 0;
    var t = setInterval(function () {
      n++;
      try { if (window.SMD_AUTH && SMD_AUTH.onAuthStateChanged) { clearInterval(t); start(); return; } } catch (e) {}
      if (n > 40) clearInterval(t);
    }, 500);
  }
  if (document.readyState !== "loading") setTimeout(start, 800);
  else document.addEventListener("DOMContentLoaded", function () { setTimeout(start, 800); });

  window.SMD_PROFILE_SETUP = {
    open: open, request: request, needed: needed, missing: missing, close: close, _fit: fitViewport,
    DEGREES: DEGREES, SPECIALITIES: SPECIALITIES, FIELDS: FIELDS,
    ROLE_OPTS: ROLE_OPTS, roleKey: roleKey, roleLabel: roleLabel,
    // Test seam for the onboarding sequence (test/research-onboarding-order.test.mjs).
    _onb: {
      FLAG: ONB_LEGACY, OPTIONAL_KEY: ONB_OPTIONAL,
      decide: decideOnb, legacy: legacyOrder, shown: optionalShown,
      markShown: markOptionalShown, firstScreen: firstScreenReady, busy: appBusy
    }
  };
})();
