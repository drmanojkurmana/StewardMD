/* StewardMD first-run onboarding v2 (onboard-v2.js). window.SMD_OB2. ES5, no library.
   Spec: vault/plans/Onboarding-Conversion-v2.md (owner decisions 2026-12-04).

   Six steps after phone verification: 1 Calibration (role, job, obstacle), 2 Workspace (specialty, setting, state,
   exam; a real antibiogram figure from the user's own state), 3 Lock in (verify registration, alerts), 4 Doctors like
   you (consented testimonial or a floored true count; skipped when neither exists), 5 What stays free and what Pro adds,
   6 the paywall (pro-paywall.js with role preselection) or, for exam users, the PrepNucleus pricing screen.

   Who sees it: the server arm (GET /api/onboarding/arm) decides; ON by default for new phone-verified accounts
   (ONBOARD_V2_SPLIT defaults to 100, "0" turns it off). localStorage smd_onboard_v2 = "0" forces off, "1" (or ?ob2=1) forces on for testers.
   Once per account: /api/onboarding/save {done:true} records doneAt server-side, so a second device skips it.

   Honesty rules this file must keep (each is tested): no rupee is rendered here; no price claim, no countdown, no
   testimonial without a consent id, no count below the server floor; the week end date is the server's; unverified and
   pending users never reach a price; "Continue with free" is always visible; no em-dash in any string; no patient
   field exists. Pure helpers load under node (test/onboard-v2.test.mjs). */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================================= pure ================================= */
  var ROLES = [
    { id: "student", label: "MBBS student" }, { id: "intern", label: "Intern" }, { id: "resident", label: "PG resident" },
    { id: "consultant", label: "Consultant in a hospital" }, { id: "clinic", label: "My own clinic or OPD" },
    { id: "mo", label: "Medical officer" }
  ];
  var JOB_LABEL = {
    abx: "Pick the right antibiotic with local resistance data", dose: "Dose safely at the bedside",
    read: "Learn ECGs and cross-sectional imaging", notes: "Write discharge summaries faster", opd: "Run my OPD faster",
    docs: "Write prescriptions and certificates", guide: "Keep up with guideline changes",
    logbook: "Keep my PG eLogbook up to date", exam: "Prepare for NEET-PG / INI-CET", other: "Something else"
  };
  // Students are not offered dosing: role-features.js locks the dosing tools for them.
  var JOBS_BY_ROLE = {
    student: ["exam", "abx", "read", "guide", "other"],
    intern: ["dose", "abx", "exam", "read", "other"],
    resident: ["abx", "dose", "notes", "logbook", "exam", "other"],
    consultant: ["abx", "read", "notes", "guide", "other"],
    clinic: ["opd", "docs", "abx", "read", "other"],
    mo: ["abx", "dose", "docs", "guide", "other"]
  };
  var PAIN_LABEL = {
    slow: "Lookups take too long", check: "I want a second check before I act", paper: "Paperwork eats my evenings",
    change: "Guidelines change faster than I can track", examclose: "My exam is close", other: "Something else"
  };
  var PAINS_BY_JOB = {
    abx: ["check", "slow", "change", "other"], dose: ["check", "slow", "change", "other"], read: ["check", "slow", "other"],
    notes: ["paper", "slow", "other"], opd: ["slow", "paper", "other"], docs: ["paper", "slow", "other"],
    guide: ["change", "slow", "check", "other"], logbook: ["paper", "slow", "other"], exam: ["examclose", "slow", "other"],
    other: ["slow", "check", "paper", "change", "other"]
  };
  function jobLabel(job, role) {
    if (job === "exam" && role === "resident") return "Prepare for NEET-SS / INI-SS";
    return JOB_LABEL[job] || "";
  }
  // One true sentence per job x obstacle (spec 2). Never a number, never an accuracy or speed claim.
  var ANSWER = {
    "abx.check": "StewardMD puts your region's resistance pattern next to the guideline choice, so you can check an empiric pick against local data before you write it.",
    "abx.slow": "Pick the syndrome and the setting, and you get the guideline choice with local susceptibility beside it.",
    "abx.change": "Protocols name the guideline and year they come from, and physician-signed Clinical Bulletins say what changed.",
    "abx": "You get the guideline choice with local resistance data beside it.",
    "dose.check": "Every dose shows the renal and weight adjustment with the working, so you can check it rather than trust it.",
    "dose.slow": "Search the drug, enter weight and creatinine, and the adjusted dose comes back with its reference.",
    "dose": "Doses come with the adjustment and the working shown.",
    "read": "Use the ECG and anatomy atlases at the bedside, with MaiK cloud answers when you want a second check.",
    "notes.paper": "Dictate on the ward and MaiK Scribe drafts the summary. You edit and sign it.",
    "notes": "MaiK Scribe drafts the note from your dictation. You edit and sign it.",
    "opd.slow": "Queue, notes and prescription stay on one screen, so the next patient is one tap away.",
    "opd": "Your OPD queue, notes and prescriptions in one place.",
    "docs.paper": "Certificates, consent and referral letters fill from your profile and registration. You check and sign.",
    "docs": "Prescriptions and certificates fill from your profile. You check and sign.",
    "guide.change": "Clinical Bulletins are signed by physicians and say what changed and where the reference is.",
    "guide": "Protocols name their reference and year, and Clinical Bulletins flag what changed.",
    "logbook.paper": "Log a case on your phone in the NMC PGMER-2023 format your guide verifies.",
    "logbook": "Your NMC PG eLogbook, on your phone, in the format your guide verifies.",
    "exam.examclose": "You get a daily plan sized to the days left, with revision that comes back just before you forget.",
    "exam.slow": "Short daily sessions sized to your exam date, so revision fits between postings.",
    "exam": "A daily plan sized to your exam date.",
    "other": "We will set up the tools that fit your role. You can change them any time."
  };
  function answerLine(job, pain) {
    if (pain === "other" || job === "other") return ANSWER.other;
    return ANSWER[job + "." + pain] || ANSWER[job] || ANSWER.other;
  }
  /* Feature budget (spec 1.1): exactly the capabilities named before the paywall. [label, "F"|"P"]. */
  var BUDGET = {
    abx: [["Antibiogram for your region", "F"], ["Bedside protocols", "F"], ["MaiK cloud answers", "P"]],
    dose: [["Dose calculators and drug database", "F"], ["MaiK cloud answers", "P"], ["Case sync on phone and iPad", "P"]],
    read: [["ECG atlas", "F"], ["Case sync on phone and iPad", "P"], ["MaiK cloud answers", "P"]],
    notes: [["MaiK Scribe", "P"], ["Clinical Documents", "P"], ["Case sync on phone and iPad", "P"]],
    opd: [["OPD Queue and EMR", "P"], ["Prescription pad and RxChoice", "P"], ["MaiK Scribe for OPD notes", "P"]],
    docs: [["Prescription pad and RxChoice", "P"], ["Clinical Documents", "P"], ["FollowCare", "P"]],
    guide: [["Clinical Bulletins", "F"], ["Bedside protocols", "F"], ["MaiK cloud answers", "P"]],
    logbook: [["NMC PG eLogbook", "P"], ["Case sync on phone and iPad", "P"], ["MaiK cloud answers", "P"]],
    exam: [["Daily study plan", "F"], ["Question bank", "F"], ["MaiK explanations", "P"]],
    other: [["Clinical Bulletins", "F"], ["Bedside protocols", "F"], ["MaiK cloud answers", "P"]]
  };
  var PRO_LINE = {   // what the paid feature does for the stated job; benefit lines in Step 6
    "MaiK cloud answers": "Cloud MaiK answers for a second check on your cases",
    "Case sync on phone and iPad": "Your cases on your phone and iPad",
    "MaiK Scribe": "MaiK Scribe drafts your discharge summaries",
    "MaiK Scribe for OPD notes": "MaiK Scribe drafts your OPD notes",
    "Clinical Documents": "Certificates, consent and referral letters ready to sign",
    "OPD Queue and EMR": "OPD Queue and EMR for your clinic",
    "Prescription pad and RxChoice": "Prescription pad and RxChoice",
    "FollowCare": "FollowCare reminders for your patients",
    "NMC PG eLogbook": "Your NMC PG eLogbook",
    "MaiK explanations": "MaiK explanations on every question"
  };
  // The Home tile pinned first after onboarding, per job (home.js SMD_HOME_PIN). "other" pins nothing.
  var PIN_FOR_JOB = { abx: "antibiogram", dose: "dosecalc", read: "atlas", notes: "dictate", opd: "queue", docs: "docs",
    guide: "guidelines", logbook: "pglog", exam: "prep" };
  function budgetFor(job) { return BUDGET[job] || BUDGET.other; }
  function proFeatures(job) { return budgetFor(job).filter(function (b) { return b[1] === "P"; }).map(function (b) { return b[0]; }); }
  function benefitLines(job) { return proFeatures(job).map(function (l) { return PRO_LINE[l] || l; }).slice(0, 3); }

  // Step 6 preselection by role (owner-approved for arm B only). Tier ids are pro-paywall.js ids.
  function paywallFor(role) {
    if (role === "student" || role === "intern") return { preselect: "student", cards: ["student", "pro"] };
    if (role === "resident") return { preselect: "pro", cards: ["coresident", "pro", "physician"] };
    return { preselect: "physician", cards: ["pro", "physician", "physicianpro"] };
  }
  var TIER_NAME = { student: "Trainee", coresident: "Co-Resident", pro: "Pro", physician: "Physician", physicianpro: "Physician Pro" };

  /* The free week and verification, from /api/billing/status (functions/_entitlement.js entitlementState). */
  function weekState(st) {
    st = st || {};
    if (st.pendingReview) return "pending";
    if (st.pro && !st.trial && st.source && /subscription|iap|razorpay|owner|coupon/.test(String(st.source))) return "paid";
    if (st.trial && st.until) return "in";
    if (st.reason === "trial-used") return "used";
    if (st.reason === "verified-week-expired") return "out";
    if (st.reason === "unverified") return "unverified";
    return "none";
  }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  // The server's end time, shown in IST as a plain date and time. Never a countdown.
  function fmtIST(ms, withTime) {
    var t = +ms; if (!isFinite(t) || t <= 0) return "";
    var d = new Date(t + 330 * 60000), h = d.getUTCHours(), m = d.getUTCMinutes();
    var s = DOW[d.getUTCDay()] + " " + d.getUTCDate() + " " + MON[d.getUTCMonth()];
    if (withTime) s += " at " + (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + " " + (h < 12 ? "am" : "pm");
    return s;
  }
  function shortDate(ms) { var t = +ms; if (!isFinite(t) || t <= 0) return ""; var d = new Date(t + 330 * 60000); return d.getUTCDate() + " " + MON[d.getUTCMonth()]; }

  /* States and UTs -> antibiogram region (antibiogram-store.js REGION_LABEL keys). */
  var STATE_REGION = {
    "Andhra Pradesh": "south", "Karnataka": "south", "Kerala": "south", "Tamil Nadu": "south", "Telangana": "south", "Puducherry": "south",
    "Lakshadweep": "south", "Andaman and Nicobar Islands": "south",
    "Delhi": "north", "Haryana": "north", "Punjab": "north", "Chandigarh": "north", "Himachal Pradesh": "north", "Jammu and Kashmir": "north",
    "Ladakh": "north", "Uttarakhand": "north", "Uttar Pradesh": "north", "Rajasthan": "north",
    "Gujarat": "west", "Maharashtra": "west", "Goa": "west", "Madhya Pradesh": "west", "Chhattisgarh": "west",
    "Dadra and Nagar Haveli and Daman and Diu": "west",
    "West Bengal": "east", "Odisha": "east", "Bihar": "east", "Jharkhand": "east", "Assam": "east", "Arunachal Pradesh": "east",
    "Manipur": "east", "Meghalaya": "east", "Mizoram": "east", "Nagaland": "east", "Sikkim": "east", "Tripura": "east"
  };
  var STATES = Object.keys(STATE_REGION).sort();
  var REGION_NAME = { north: "North India", south: "South India", east: "East and North-East India", west: "West and Central India" };

  /* The live sample: E. coli in urine, nitrofurantoin, pooled by isolates tested. rows = ABG_STORE.data().rows
     (expanded: { src:{id,state,region,year}, spec, set, org, n, cells:{drug:{s,act,nt}}, derived }).
     One row per source (the "all" setting, else its largest), only cells the rules engine kept, nothing below
     MIN_N isolates. Falls back state -> region -> India and says which. */
  var MIN_N = 30, DRUG = "nitrofurantoin";
  function poolRows(rows, drug) {
    drug = drug || DRUG;
    var bySrc = {};
    (rows || []).forEach(function (r) {
      if (!r || r.derived || r.org !== "ecoli" || r.spec !== "urine" || !r.src) return;
      var c = r.cells && r.cells[drug];
      if (!c || c.act !== "keep" || typeof c.s !== "number" || !isFinite(c.s)) return;
      var n = +(c.nt || r.n) || 0; if (n <= 0) return;
      var id = r.src.id, cur = bySrc[id];
      var better = !cur || (r.set === "all" && cur.set !== "all") || (r.set === cur.set && n > cur.n) || (cur.set !== "all" && r.set !== "all" && n > cur.n);
      if (better) bySrc[id] = { set: r.set, n: n, s: c.s, year: +r.src.year || 0 };
    });
    var ids = Object.keys(bySrc), tot = 0, w = 0, y0 = 9999, y1 = 0;
    ids.forEach(function (id) { var x = bySrc[id]; tot += x.n; w += x.s * x.n; if (x.year) { y0 = Math.min(y0, x.year); y1 = Math.max(y1, x.year); } });
    if (tot < MIN_N) return null;
    return { pct: Math.round(w / tot), n: tot, sources: ids.length, from: y0 === 9999 ? null : y0, to: y1 || null };
  }
  function sampleFor(rows, state) {
    var region = STATE_REGION[state] || null;
    var r = rows || [];
    if (state) { var s = poolRows(r.filter(function (x) { return x.src && x.src.state === state; })); if (s) { s.scope = "state"; s.label = state; return s; } }
    if (region) { var g = poolRows(r.filter(function (x) { return x.src && x.src.region === region; })); if (g) { g.scope = "region"; g.label = REGION_NAME[region] + ", pooled"; return g; } }
    var a = poolRows(r); if (a) { a.scope = "india"; a.label = "All-India, pooled"; return a; }
    return { scope: "none" };
  }
  // "2026-12-04" -> "4 Dec 2026"; anything else is shown as given.
  function asOfText(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ""));
    if (!m) return String(d || "");
    return (+m[3]) + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m[2] - 1] + " " + m[1];
  }
  function fmtN(n) {
    n = Math.round(+n || 0); var s = String(n), last = s.slice(-3), rest = s.slice(0, -3);
    return rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last : last;
  }
  function years(s) { return !s.from ? "" : s.from === s.to ? String(s.from) : s.from + " to " + s.to; }

  var EXAMS_BY_ROLE = {
    student: [["neetpg", "NEET-PG"], ["inicet", "INI-CET"], ["fmge", "FMGE"]],
    intern: [["neetpg", "NEET-PG"], ["inicet", "INI-CET"], ["fmge", "FMGE"]],
    resident: [["neetss", "NEET-SS"], ["iniss", "INI-SS"]]
  };
  var PREP_EXAM_ID = { neetpg: "neet-pg", inicet: "ini-cet", fmge: "fmge", neetss: "neet-ss", iniss: "ini-ss" };
  // Next 24 months as "YYYY-MM", from now (IST month).
  function monthOptions(now) {
    var d = new Date((now || Date.now()) + 330 * 60000), y = d.getUTCFullYear(), m = d.getUTCMonth(), out = [];
    for (var i = 0; i < 24; i++) { var mm = (m + i) % 12, yy = y + Math.floor((m + i) / 12); out.push([yy + "-" + (mm < 9 ? "0" : "") + (mm + 1), MON[mm] + " " + yy]); }
    return out;
  }
  function daysTo(ym, now) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(ym || "")); if (!m) return null;
    var d = Math.ceil((Date.UTC(+m[1], +m[2] - 1, 1) - (now || Date.now())) / 864e5);
    return d > 0 ? d : null;
  }
  /* Real allowance numbers from GET /api/billing/plans .allowances (functions/_aibudget.js allowanceMatrix, built from
     the functions that enforce the caps). tier: the preselected paywall tier. Null when the server sent none. */
  function allowLines(al, tier) {
    if (!al || !al.free || !al.pro) return null;
    var pro = tier === "physician" || tier === "physicianpro" ? (al.physician || al.pro) : al.pro;
    var fm = +al.free.month || 0, pm = +pro.month || 0, pd = +pro.day || 0;
    if (!pm) return null;
    return {
      free: fm ? fmtN(fm) + " MaiK Tokens a month" + (al.free.needs === "phone" ? ", with your mobile verified" : "") : "No cloud MaiK Tokens",
      pro: fmtN(pm) + " MaiK Tokens a month" + (pd ? ", up to " + fmtN(pd) + " a day" : "")
    };
  }
  /* Profile specialty -> the Medical Updates push workspace (functions/_summarize.js WORKSPACES). Unmatched and
     trainees without a specialty get internal_medicine, the app's own default (home.js defaultWorkspace). */
  var WS_NAME = { internal_medicine: "medicine", surgery: "surgery", ent: "ENT", ophthalmology: "ophthalmology",
    obstetrics_gynaecology: "obstetrics and gynaecology", urology: "urology", dentistry_omfs: "dentistry and OMFS", paediatrics: "paediatrics" };
  function specWorkspace(spec) {
    var x = String(spec || "").toLowerCase();
    if (/otorhino|\bent\b/.test(x)) return "ent";
    if (/ophthal/.test(x)) return "ophthalmology";
    if (/obstet|gynaec/.test(x)) return "obstetrics_gynaecology";
    if (/urolog/.test(x)) return "urology";
    if (/dent|maxillofacial|omfs/.test(x)) return "dentistry_omfs";
    if (/paediatric|pediatric|neonat/.test(x)) return "paediatrics";
    if (/surg|orthop/.test(x)) return "surgery";
    return "internal_medicine";
  }
  function durBucket(ms) { var s = ms / 1000; return s < 60 ? "lt60" : s <= 90 ? "60to90" : s <= 180 ? "90to180" : "gt180"; }

  var PURE = {
    ROLES: ROLES, JOBS_BY_ROLE: JOBS_BY_ROLE, PAINS_BY_JOB: PAINS_BY_JOB, JOB_LABEL: JOB_LABEL, PAIN_LABEL: PAIN_LABEL, ANSWER: ANSWER,
    BUDGET: BUDGET, STATES: STATES, STATE_REGION: STATE_REGION, REGION_NAME: REGION_NAME, MIN_N: MIN_N,
    answerLine: answerLine, jobLabel: jobLabel, budgetFor: budgetFor, proFeatures: proFeatures, benefitLines: benefitLines,
    paywallFor: paywallFor, weekState: weekState, fmtIST: fmtIST, shortDate: shortDate, poolRows: poolRows, sampleFor: sampleFor,
    PIN_FOR_JOB: PIN_FOR_JOB, allowLines: allowLines, specWorkspace: specWorkspace, WS_NAME: WS_NAME, fmtN: fmtN, monthOptions: monthOptions, daysTo: daysTo, durBucket: durBucket, EXAMS_BY_ROLE: EXAMS_BY_ROLE
  };
  if (NODE) { module.exports = PURE; return; }

  /* ================================= browser ================================= */
  var D = G.document, ROOT_ID = "ob2Root", FLAG = "smd_onboard_v2";
  var _animStep = null;
  var S = null, _decision = null, _arm = "none", _doneHere = false, _resolve = null, _root = null, _t0 = 0, _wh = null;

  function flag() {
    try {
      var q = (G.location.search.match(/[?&]ob2=([^&]+)/) || [])[1];
      if (q != null) return q === "1" ? "1" : "0";
      var v = G.localStorage.getItem(FLAG); return v === "1" || v === "0" ? v : "";
    } catch (e) { return ""; }
  }
  function user() { try { return (G.SMD_AUTH && G.SMD_AUTH.currentUser) || null; } catch (e) { return null; } }
  function api(path, opts) {
    var u = user(), base = G.SMD_API_BASE || "";
    var tok = u && typeof u.getIdToken === "function" ? u.getIdToken() : Promise.resolve(null);
    return Promise.resolve(tok).then(function (t) {
      var o = opts || {}, h = { "Content-Type": "application/json" };
      if (t) h.Authorization = "Bearer " + t;
      return fetch(base + path, { method: o.method || "GET", headers: h, body: o.body ? JSON.stringify(o.body) : undefined });
    }).then(function (r) { return r.json().then(function (d) { return { s: r.status, d: d }; }, function () { return { s: r.status, d: null }; }); });
  }
  function track(event, d) {
    try {
      var dd = { arm: _arm === "b" || _arm === "a" ? _arm : undefined };
      for (var k in (d || {})) if (Object.prototype.hasOwnProperty.call(d, k)) dd[k] = d[k];
      fetch((G.SMD_API_BASE || "") + "/api/analytics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: event, d: dd }) }).catch(function () {});
    } catch (e) {}
  }
  function hap() { try { var h = G.SMD_HAPTICS; if (h && h.selection) h.selection(); else if (h && h.light) h.light(); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function skey() { var u = user(); return "smd_ob2_state:" + (u ? u.uid : "anon"); }
  function saveLocal() { if (S && S.pre) return savePre(); try { if (S) G.localStorage.setItem(skey(), JSON.stringify(S)); } catch (e) {} }
  function loadLocal() { try { var v = JSON.parse(G.localStorage.getItem(skey()) || "null"); return v && v.v === 1 && (Date.now() - (v.startedAt || 0)) < 7 * 864e5 ? v : null; } catch (e) { return null; } }

  /* Decide once per app open, after sign-in: run the flow or not. onboarding.js asks shouldRun()/pending(). */
  function decide() {
    if (_decision) return Promise.resolve(_decision);
    var f = flag();
    if (f === "0") { _decision = "skip"; return Promise.resolve(_decision); }
    var u = user(); if (!u) return Promise.resolve(null);
    return api("/api/onboarding/arm").then(function (x) {
      var d = (x && x.d) || {};
      _arm = d.arm || "none";
      if (f === "1") _decision = "run";
      else if (_arm === "b" && !d.doneAt) _decision = "run";
      else _decision = "skip";
      if (_arm === "a" || _arm === "b") {
        try { var ek = "smd_ob2_enrolled:" + u.uid; if (!G.localStorage.getItem(ek)) { G.localStorage.setItem(ek, "1"); track("ob2_enrolled", {}); } } catch (e) {}
      }
      return _decision;
    }, function () { _decision = "skip"; return _decision; });
  }
  // Only a signed-in session waits for the arm; a guest gets today's first run straight away.
  function pending() { return _decision === null && !!user(); }
  function shouldRun() { return _decision === "run"; }

  /* ----------------------------------- style ----------------------------------- */
  function css() {
    if (D.getElementById("ob2Css")) return;
    var st = D.createElement("style"); st.id = "ob2Css";
    st.textContent =
      // Owner palette (2026-12-04): dark on a dark phone, light on a light phone: one accent, no glow, no gradient.
      "#ob2Root{--o-bg:#0a0a0a;--o-card:#141414;--o-card2:#1d1d1d;--o-ink:#f2f2f0;--o-mut:rgba(242,242,240,.66);--o-line:rgba(255,255,255,.11);--o-acc:#f2f2f0;--o-acc-soft:rgba(255,255,255,.12);--o-on:#0d1b26;--o-ease:cubic-bezier(.23,1,.32,1);color-scheme:dark;" +
      "position:fixed;inset:0;z-index:2147482000;background:var(--o-bg);color:var(--o-ink);display:flex;flex-direction:column;--o-f:-apple-system,BlinkMacSystemFont,'SF Pro Text',Roboto,'Segoe UI',sans-serif;font:400 1rem/1.45 var(--o-f);-webkit-text-size-adjust:100%}" +
      "body:not(.dark):not(.v3-dark) #ob2Root{--o-bg:#f6f5f2;--o-card:#ffffff;--o-card2:#efeee9;--o-ink:#141414;--o-mut:rgba(20,20,20,.62);--o-line:rgba(0,0,0,.1);--o-acc:#141414;--o-acc-soft:#efeee9;--o-on:#ffffff;color-scheme:light}" +
      ".ob2-pair{display:flex;gap:10px;margin-top:10px}.ob2-ghost{flex:1 1 0;min-height:48px;border-radius:16px;border:1px solid var(--o-line);background:transparent;color:var(--o-ink);font:600 .9375rem/1.2 var(--o-f);cursor:pointer}.ob2-ghost:active{transform:scale(.97)}" +
      "#ob2Root *{box-sizing:border-box}" +
      ".ob2-top{padding:calc(env(safe-area-inset-top,0px) + 8px) 16px 0;max-width:560px;width:100%;margin:0 auto}" +
      ".ob2-prog{display:flex;gap:4px}.ob2-prog i{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.14);overflow:hidden}.ob2-prog i:after{content:'';display:block;height:100%;background:var(--o-ink);transform:scaleX(0);transform-origin:left;transition:transform .45s var(--o-ease)}.ob2-prog i.on:after{transform:scaleX(1)}" +
      ".ob2-nav{display:flex;justify-content:space-between;align-items:center;min-height:44px}" +
      ".ob2-tbtn{min-height:44px;min-width:44px;padding:0 6px;border:none;background:none;color:var(--o-mut);font:600 .9375rem/1 var(--o-f);cursor:pointer}" +
      ".ob2-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 16px 24px;max-width:560px;width:100%;margin:0 auto}" +
      ".ob2-over{font:600 .8125rem/1.4 var(--o-f);color:var(--o-mut);margin:4px 0 6px}" +
      ".ob2-h{font:700 clamp(1.625rem,7vw,2rem)/1.14 var(--o-f);margin:6px 0 8px;text-wrap:balance}.ob2-sub{color:var(--o-mut);margin:0 0 18px;text-wrap:pretty}" +
      ".ob2-q{font:700 1.0625rem/1.3 var(--o-f);margin:22px 0 10px}" +
      ".ob2-chips{display:flex;flex-wrap:wrap;gap:8px}.ob2-chips.col{flex-direction:column}" +
      ".ob2-chip{min-height:52px;padding:12px 14px;border-radius:16px;border:1.5px solid var(--o-line);background:var(--o-card);color:var(--o-ink);font:600 .9375rem/1.3 var(--o-f);text-align:left;cursor:pointer;display:flex;align-items:center;gap:8px;-webkit-tap-highlight-color:transparent;transition:transform .14s ease,border-color .18s ease,background-color .18s ease}.ob2-chip:active{transform:scale(.97)}" +
      ".ob2-chips:not(.col) .ob2-chip{flex:1 1 calc(50% - 4px)}" +
      ".ob2-chip[aria-pressed=true]{border-color:var(--o-acc);background:var(--o-acc-soft)}" +
      ".ob2-chip .ck{margin-left:auto;flex:none;width:20px;height:20px;border-radius:50%;border:1.5px solid var(--o-line)}" +
      ".ob2-chip .ck{transition:background-color .15s ease,border-color .15s ease}.ob2-chip[aria-pressed=true] .ck{background:var(--o-acc);border-color:var(--o-acc);box-shadow:inset 0 0 0 5px var(--o-acc-soft)}" +
      ".ob2-card{background:var(--o-card);border:1px solid var(--o-line);border-radius:20px;padding:16px;margin-top:14px}" +
      ".ob2-ans{background:var(--o-acc-soft);border-color:var(--o-line);font-weight:600;animation:ob2up .45s var(--o-ease) both}" +
      ".ob2-row{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:48px;padding:10px 0;border-bottom:1px solid var(--o-line);width:100%;background:none;border-left:0;border-right:0;border-top:0;color:var(--o-ink);font:inherit;text-align:left;cursor:pointer}" +
      ".ob2-row:last-child{border-bottom:none}.ob2-row b{font-weight:600}.ob2-row span.v{color:var(--o-mut);text-align:right}" +
      ".ob2-tag{font:700 .6875rem/1 var(--o-f);letter-spacing:.04em;padding:4px 7px;border-radius:6px;background:var(--o-line);color:var(--o-ink)}.ob2-tag.p{background:var(--o-acc);color:var(--o-on)}" +
      ".ob2-mut{color:var(--o-mut);font-size:.875rem}.ob2-big{font:700 1.375rem/1.2 var(--o-f);margin:6px 0}" +
      ".ob2-foot{padding:10px 16px calc(env(safe-area-inset-bottom,0px) + 12px);max-width:560px;width:100%;margin:0 auto;background:var(--o-bg)}" +
      ".ob2-btn{width:100%;min-height:56px;border:none;border-radius:18px;background:var(--o-ink);color:var(--o-bg);font:700 1.0625rem/1 var(--o-f);cursor:pointer;transition:transform .14s ease,opacity .2s ease}.ob2-btn:active{transform:scale(.98)}" +
      ".ob2-btn[disabled]{opacity:.32;cursor:default}.ob2-btn[disabled]:active{transform:none}#ob2Root :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline:2px solid var(--o-acc);outline-offset:2px}#ob2Root .ob2-h:focus,#ob2Root .ob2-h:focus-visible{outline:none}.ob2-h:focus{outline:none}" +
      ".ob2-tonal{min-height:44px;padding:0 16px;border:none;border-radius:12px;background:var(--o-acc-soft);color:var(--o-ink);font:600 .9375rem/1 var(--o-f);cursor:pointer;margin-top:12px}" +
      ".ob2-ref-row{display:flex;gap:8px;margin-top:10px;align-items:stretch}" +
      ".ob2-ref-in{flex:1;min-width:0;min-height:44px;padding:10px 12px;border-radius:12px;border:1.5px solid var(--o-line);background:var(--o-card);color:var(--o-ink);font:600 16px/1.3 var(--o-f);letter-spacing:.06em;text-transform:uppercase}" +
      ".ob2-ref-row .ob2-tonal{margin-top:0;flex:0 0 auto}" +
      ".ob2-link{display:block;width:100%;min-height:44px;margin-top:4px;border:none;background:none;color:var(--o-ink);font:600 .9375rem/1 var(--o-f);cursor:pointer}" +
      ".ob2-pill{font:700 .75rem/1 var(--o-f);padding:5px 9px;border-radius:999px;background:var(--o-line);color:var(--o-ink);white-space:nowrap}.ob2-pill.ok{background:var(--o-acc);color:var(--o-on)}" +
      ".ob2-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10.5rem),1fr));gap:10px}" +
      ".ob2-allow{margin-top:12px;padding-top:10px;border-top:1px solid var(--o-line);display:flex;flex-direction:column;gap:2px}.ob2-allow b{font-variant-numeric:tabular-nums}" +
      ".ob2-cols .ob2-card{margin-top:0}.ob2-li{display:flex;gap:8px;margin-top:8px;font-weight:600}.ob2-li:before{content:'';flex:none;width:8px;height:8px;margin-top:7px;border-radius:50%;background:var(--o-acc)}" +
      ".ob2-sheet{position:fixed;inset:0;z-index:2147482100;background:rgba(0,0,0,.62);display:flex;align-items:flex-end}.ob2-sheet>div{animation:ob2sheet .32s var(--o-ease) both}@keyframes ob2sheet{from{transform:translateY(24px);opacity:0}}" +
      ".ob2-sheet>div{background:var(--o-card);border-top:1px solid var(--o-line);width:100%;max-width:560px;margin:0 auto;max-height:80vh;border-radius:18px 18px 0 0;padding:16px 16px calc(env(safe-area-inset-bottom,0px) + 16px);display:flex;flex-direction:column}" +
      ".ob2-sheet input{min-height:44px;width:100%;padding:10px 12px;border-radius:12px;border:1.5px solid var(--o-line);background:var(--o-card);color:var(--o-ink);font:inherit;margin:10px 0}" +
      ".ob2-sheet .lst{overflow-y:auto;flex:1}" +
      ".ob2-sel{min-height:44px;width:100%;padding:10px 12px;border-radius:12px;border:1.5px solid var(--o-line);background:var(--o-card);color:var(--o-ink);font:inherit}" +
      ".ob2-in>*{animation:ob2up .45s var(--o-ease) both}.ob2-in>*:nth-child(2){animation-delay:50ms}.ob2-in>*:nth-child(3){animation-delay:100ms}.ob2-in>*:nth-child(4){animation-delay:150ms}.ob2-in>*:nth-child(n+5){animation-delay:200ms}" +
      "@keyframes ob2up{from{opacity:0;transform:translateY(10px)}}" +
      "@media (prefers-reduced-motion:reduce){#ob2Root *,#ob2Root *:after{animation:none !important;transition:none !important}}";
    D.head.appendChild(st);
  }

  /* ----------------------------------- frame ----------------------------------- */
  function stepsPlan() {
    if (S && S.pre) return personaOn() ? [10, 11, 12] : [1];
    var list = [1, 2, 3];
    if (S.proofKind && S.proofKind !== "none") list.push(4);
    list.push(5);
    if (S.showPaywall !== false || S.wantPro) list.push(6);
    if (S.step === 10 || S.step === 11) return [10, 11].concat(list);
    return list;
  }
  /* Handovers (onboard-flow.js, owner 2026-12-05 "dots morph"): a screen that leaves turns into dots that the
     next screen, story or demo picks up; a screen that renders while dots are in flight gathers them. */
  function leave() { try { if (G.SMD_FLOW && _root.firstElementChild) G.SMD_FLOW.releaseEl(_root); } catch (e) {} _root.style.display = "none"; }
  function frame(o) {
    if (S && S.pre) o.skip = false;
    var plan = stepsPlan(), idx = plan.indexOf(S.step);
    var prog = plan.map(function (s, i) { return '<i class="' + (i <= idx ? "on" : "") + '"></i>'; }).join("");
    _root.innerHTML =
      '<div class="ob2-top"><div class="ob2-prog" role="progressbar" aria-label="Setup progress" aria-valuemin="1" aria-valuemax="' + plan.length + '" aria-valuenow="' + (idx + 1) + '">' + prog + '</div>' +
      '<div class="ob2-nav">' + (o.back ? '<button class="ob2-tbtn" data-a="back" aria-label="Back">Back</button>' : "<span></span>") +
      (o.skip ? '<button class="ob2-tbtn" data-a="skipall">Skip setup</button>' : "<span></span>") + '</div></div>' +
      '<div class="ob2-body' + (_animStep !== S.step ? " ob2-in" : "") + '" id="ob2Body">' + o.body + '</div>' +
      '<div class="ob2-foot">' + o.foot + '</div>';
    _animStep = S.step;   // enter animation once per step, not on every tap (a re-render replaces the body)
    wire();
    try { if (G.SMD_FLOW) G.SMD_FLOW.land(_root); } catch (e) {}
  }
  function chip(act, val, label, on) {
    return '<button class="ob2-chip" data-a="' + act + '" data-v="' + esc(val) + '" aria-pressed="' + (on ? "true" : "false") + '">' + esc(label) + '<span class="ck" aria-hidden="true"></span></button>';
  }

  /* ----------------------------------- step 0: the story ----------------------------------- */
  /* The particle opener (onboard-story.js track "ob2", which also asks the role) and the playable example case
     (onboard-case.js). Not counted in the progress bar. Skipping the opener skips the case too. */
  function step0() {
    if (S.storyRunning) return;
    S.storyRunning = true;
    leave();
    var ST = G.SMD_STORY, C = G.SMD_CASE;
    var after = function () {
      if (!S || S.finished) return;
      S.storyRunning = false; _root.style.display = ""; S.step = 1; saveLocal(); render();
    };
    var playCase = function () {
      if (!C || typeof C.play !== "function") return after();
      track("ob2_case_view", { role: S.role || undefined });
      Promise.resolve(C.play({ role: S.role, state: S.state, track: track })).then(after, after);
    };
    if (!ST || typeof ST.play !== "function") return playCase();
    track("ob2_story_view", {});
    Promise.resolve(ST.play("ob2")).then(function (r) {
      if (!S || S.finished) return;
      var role = r && r.answers && r.answers.role;
      if (role && JOBS_BY_ROLE[role] && S.role !== role) { S.role = role; S.job = null; S.pain = null; track("ob2_s1_role", { role: role }); saveLocal(); }
      if (r && r.skipped) { track("ob2_story_skip", {}); return after(); }
      track("ob2_story_done", {});
      playCase();
    }, after);
  }

  /* ------------------------------- welcome (after sign-up) ------------------------------- */
  /* Owner, 2026-12-16: a full-screen, interactive welcome (welcome-hero.js, flag smd_welcome_hero, default ON).
     It first opened the before-sign-in onboarding. Owner, 2026-12-18: "Use this after sign up is done", "Not at
     start": it no longer shows before sign-in at all (runPre starts at firstPreStep() again). It shows once per
     account, the first time Home is in front after sign-up: onboarding.js maybeAuto asks welcomeAfter() first.
     Get started carries on to whatever came next before (the setup questions, or the short welcome and tour);
     Skip goes straight to Home. Not shown after "Sign in" with a known account (the returning mark).
     step9 is kept so a resumed pre-sign-in state saved at step 9 still renders, and moves on from there. */
  function welcomeOn() { return !!(G.SMD_WELCOME && G.SMD_WELCOME.enabled && G.SMD_WELCOME.enabled()); }
  function firstPreStep() { return personaOn() ? 10 : storyReady() ? 0 : 1; }
  function whOff() {
    if (_wh) { try { _wh.destroy(); } catch (e) {} _wh = null; }
    D.documentElement.classList.remove("smd-wh-on");
  }
  function step9() {
    if (_wh) return;
    _root.innerHTML = "";
    D.documentElement.classList.add("smd-wh-on");
    _wh = G.SMD_WELCOME.mount(_root, {
      dots: 3, active: 0, hap: hap,
      onNext: function () { if (!S || S.finished) return; track("ob2_welcome_next", {}); S.step = firstPreStep(); render(); },
      onSkip: function () { track("ob2_welcome_skip", {}); finishPre("signin"); }
    });
    if (!S.viewed9) { S.viewed9 = 1; track("ob2_welcome_view", {}); }
  }
  var _whPost = null;
  function welcomeAfter(next) {
    var u = user();
    if (!u || !u.uid || _whPost || !welcomeOn() || !G.SMD_WELCOME.mount) return false;
    var k = "smd_wh_seen:" + u.uid;
    try {
      if (G.localStorage.getItem(k) === "1" || G.localStorage.getItem(RETURNING) === "1") return false;
      G.localStorage.setItem(k, "1");   // once per account on this phone, even if the app is closed on it
    } catch (e) { return false; }
    var box = D.createElement("div"); box.id = "smdWhPost";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Welcome to StewardMD");
    box.style.cssText = "position:fixed;inset:0;z-index:2147482100";
    D.body.appendChild(box);
    var ov = D.body.style.overflow; D.body.style.overflow = "hidden";
    function close(skipped) {
      if (!_whPost) return;
      try { _whPost.destroy(); } catch (e) {}
      _whPost = null;
      try { box.remove(); } catch (e) {}
      D.body.style.overflow = ov;
      try { if (next) next(skipped); } catch (e) {}
    }
    _whPost = G.SMD_WELCOME.mount(box, {
      hap: hap,
      onNext: function () { track("ob2_welcome_next", {}); close(false); },
      onSkip: function () { track("ob2_welcome_skip", {}); close(true); }
    });
    track("ob2_welcome_view", {});
    return true;
  }

  /* ------------------------------- persona: who, toolkit, Pro ------------------------------- */
  /* Owner, 2026-12-04: "first lets ask who they are then start onboarding accordingly". Step 10 asks the role (and
     the specialty for residents, consultants and clinic doctors); that picks a persona (onboard-persona.js) whose
     particle story (onboard-story.js "p_<family>") and playable demo (onboard-case.js or onboard-demos.js) run next.
     Step 11 shows their ranked toolkit, step 12 Pro for their tools (before sign-in only; signed in, Step 6 has the
     plans). Off with localStorage smd_ob2_persona = "0" (back to the one shared story and case). */
  function personaOn() {
    try { if (G.localStorage.getItem("smd_ob2_persona") === "0") return false; } catch (e) {}
    return !!(G.SMD_PERSONA && G.SMD_PERSONA.personaFor);
  }
  function persona() { return G.SMD_PERSONA.personaFor(S.role, S.speciality); }
  function step10() {
    var P = G.SMD_PERSONA; P.css();
    var need = P.needsSpecialty(S.role), ready = !!S.role && (!need || !!S.speciality);
    var b = '<div class="ob2-over">For doctors and medical students</div>' +
      '<h1 class="ob2-h">Who are you?</h1>' +
      '<p class="ob2-sub">Your answer sets what you see first. You can change it later in Profile.</p>' + P.rolesHtml(S.role);
    if (need) b += '<div class="ob2-q" id="ob2qspec">Your specialty</div>' + P.specsHtml(S.speciality);
    frame({ back: false, skip: !S.pre, body: b, foot: '<button class="ob2-btn" data-a="who"' + (ready ? "" : " disabled") + '>Continue</button>' });
  }
  /* The 3D onboarding (onboard-3d.js, owner 2026-12-26) in place of who, story and toolkit. It hands back the role, the
     specialty and the tool that opens first. Another specialty than its twelve, Skip, or a phone that cannot run it:
     the steps below, as before. Once per run. */
  function open3d() {
    var O = G.SMD_OB3D; if (!O || S.saw3d || S.storyRunning || !O.can()) return false;
    S.storyRunning = true; S.saw3d = 1; leave(); track("ob2_story_view", {});
    var after = function (d) {
      if (!S || S.finished) return;
      S.storyRunning = false; _root.style.display = "";
      if (d && JOBS_BY_ROLE[d.role]) {
        if (S.role !== d.role) { S.role = d.role; S.job = null; S.pain = null; S.exam = null; }
        S.speciality = G.SMD_PERSONA.needsSpecialty(d.role) ? d.specialty : null; S.first = d.first || null;
        track("ob2_who_role", { role: d.role });
        if (!d.other) { track("ob2_story_done", {}); track("ob2_toolkit_view", { family: persona().family }); S.step = S.pre ? 12 : 1; }
      }
      saveLocal(); render();
    };
    O.open({ pre: !!S.pre }).then(after, function () { after(null); });
    return true;
  }
  function playPersona() {
    if (S.storyRunning) return;
    var p = persona();
    S.storyRunning = true; leave();
    track("ob2_persona", { role: S.role, family: p.family, demo: p.demo || "none" });
    var after = function () {
      if (!S || S.finished) return;
      S.storyRunning = false; _root.style.display = ""; S.step = 11; saveLocal(); render();
    };
    var demo = function () {
      if (p.demo === "case") {
        var C = G.SMD_CASE; if (!C || typeof C.play !== "function") return after();
        track("ob2_case_view", { role: S.role || undefined });
        return Promise.resolve(C.play({ role: S.role, state: S.state, track: track })).then(after, after);
      }
      var Dm = G.SMD_DEMOS; if (!Dm || typeof Dm.play !== "function") return after();
      Promise.resolve(Dm.play(p.demo, { role: S.role, track: track })).then(after, after);
    };
    var ST = G.SMD_STORY;
    if (!p.demo) demo = after;   // desk specialties: no ward case, straight to their toolkit
    if (!p.story || !ST || typeof ST.play !== "function") return demo();
    track("ob2_story_view", {});
    Promise.resolve(ST.play(p.story, storyOpts())).then(function (r) {
      if (!S || S.finished) return;
      if (r && r.skipped) { track("ob2_story_skip", {}); return after(); }
      track("ob2_story_done", {});
      demo();
    }, after);
  }
  // Before sign-in, every story carries Skip and "Sign up or sign in" at the bottom (owner, 2026-12-04).
  function storyOpts() { return S && S.pre ? { signin: function () { finishPre("signin"); } } : {}; }
  // Owner, 2026-12-05: no Skip / "Sign up or sign in" pair under the screens; Sign in is the glass pill at the top right.
  function preFoot() { return ""; }
  // A tool's own story, from its row on the toolkit; back to the toolkit after.
  function playTool(act) {
    var ST = G.SMD_STORY; if (!ST || S.storyRunning || !ST.play) return;
    S.storyRunning = true; leave(); track("ob2_tool_story", { tool: act });
    var back = function () { if (!S || S.finished) return; S.storyRunning = false; _root.style.display = ""; render(); };
    // Owner 2026-12-05: every story is followed by a real, playable example of the tool (the 3 AM case for the
    // antibiogram; onboard-demos.js "t_<tool>" for the rest). A story that was left early goes straight back.
    var example = function (r) {
      if (!S || S.finished) return;
      if (r && r.skipped) return back();
      try {
        if (act === "antibiogram" && G.SMD_CASE && G.SMD_CASE.play) { track("ob2_tool_example", { tool: act }); return Promise.resolve(G.SMD_CASE.play({ role: S.role, state: S.state, track: track })).then(back, back); }
        var Dm = G.SMD_DEMOS; if (Dm && Dm.has && Dm.has("t_" + act)) { track("ob2_tool_example", { tool: act }); return Promise.resolve(Dm.play("t_" + act, { role: S.role, track: track })).then(back, back); }
      } catch (e) {}
      back();
    };
    Promise.resolve(ST.play("f_" + act, storyOpts())).then(example, back);
  }
  function step11() {
    var P = G.SMD_PERSONA, p = persona(); P.css();
    var b = '<div class="ob2-over">' + esc(p.name) + '</div>' +
      '<h1 class="ob2-h">Your StewardMD, in order.</h1>' +
      '<p class="ob2-sub">' + esc(p.line) + ' Tap any tool to watch its story.</p>' + P.toolkitHtml(p) +
      '<p class="ob2-mut" style="margin-top:14px">' + (S.pre ? "These go first on your Home screen once you sign in." : "These go first on your Home screen.") + ' Everything else is one tap away in All tools.</p>';
    frame({ back: false, skip: !S.pre, body: b, foot: '<button class="ob2-btn" data-a="tk">Continue</button>' + preFoot() });
    P.fixIcons(_root);
    if (!S.viewed11) { S.viewed11 = 1; track("ob2_toolkit_view", { family: p.family }); }
  }
  function step12() {
    var P = G.SMD_PERSONA, p = persona(), tier = p.pro.plan; P.css();
    var b = '<div class="ob2-over">' + esc(p.name) + '</div>' +
      '<h1 class="ob2-h">Pro, for the way you work.</h1>' +
      '<p class="ob2-sub">You have seen what the tools do. Pro adds the parts that save the most time.</p>' + P.proHtml(p, TIER_NAME[tier] || "Pro", S.saw3d);
    frame({ back: true, skip: false, body: b, foot: '<button class="ob2-btn" data-a="profree">Continue free</button><button class="ob2-link" data-a="prowant">Show me Pro after I sign in</button>' + preFoot() });
    if (!S.viewed12) { S.viewed12 = 1; track("ob2_pro_view", { family: p.family, tier: tier }); }
  }

  /* ----------------------------------- step 1 ----------------------------------- */
  function step1() {
    var r = S.role, jobs = r ? JOBS_BY_ROLE[r] : [], pains = S.job ? (PAINS_BY_JOB[S.job] || []) : [];
    var needsSpec = r === "resident" || r === "consultant" || r === "clinic", known = !!(S.saw3d && r && !S.ask1 && (!needsSpec || S.speciality));
    var b = '<div class="ob2-over">For registered doctors and medical students only.</div>' +
      '<h1 class="ob2-h">Let\'s set StewardMD up for your work.</h1>' +
      '<p class="ob2-sub">' + (known ? "Two" : "Three") + ' quick questions. You can change any answer later in Profile.</p>';
    // The 3D tour has just asked who they are: one line that says so, not the same question again.
    if (known) b += '<div class="ob2-card" style="padding:4px 16px"><button class="ob2-row" data-a="rerole"><b>' + esc((ROLES.filter(function (x) { return x.id === r; })[0] || {}).label || "") + (needsSpec && S.speciality ? '<br><span class="ob2-mut" style="font-weight:400">' + esc(S.speciality) + '</span>' : "") + '</b><span class="v">Change</span></button></div>';
    else b += '<div class="ob2-q" id="ob2q1">You are</div><div class="ob2-chips">' + ROLES.map(function (x) { return chip("role", x.id, x.label, r === x.id); }).join("") + '</div>';
    if (needsSpec && !known) b += '<div class="ob2-card" style="padding:4px 16px"><button class="ob2-row" data-a="spec"><b>Your specialty</b><span class="v">' + esc(S.speciality || "Choose specialty") + '</span></button></div>';
    if (r) b += '<div class="ob2-q" id="ob2q2">What do you most want StewardMD to handle?</div><div class="ob2-chips col">' + jobs.map(function (j) { return chip("job", j, jobLabel(j, r), S.job === j); }).join("") + '</div>';
    if (S.job) b += '<div class="ob2-q" id="ob2q3">What is making that hard right now?</div><div class="ob2-chips col">' + pains.map(function (p) { return chip("pain", p, PAIN_LABEL[p], S.pain === p); }).join("") + '</div>';
    if (S.pain) b += '<div class="ob2-card ob2-ans" id="ob2ans">' + esc(answerLine(S.job, S.pain)) + '</div>';
    b += '<p class="ob2-mut" style="margin-top:16px">We use these answers to set up your app. No patient data.</p>';
    var ready = !!(S.role && S.job && S.pain);
    frame({ back: false, skip: true, body: b, foot: '<button class="ob2-btn" data-a="next"' + (ready ? "" : " disabled") + '>Continue</button>' });
  }

  /* ----------------------------------- step 2 ----------------------------------- */
  function sampleHtml() {
    var sm = S.sample;
    if (sm === undefined) return '<div class="ob2-mut" style="margin-top:12px">Loading your antibiogram from the app.</div>';
    if (!sm || sm.scope === "none") return '<div class="ob2-mut" style="margin-top:12px">Your antibiogram is ready under Tools.</div>';
    var pre = sm.scope === "state" ? "" : '<div class="ob2-mut" style="margin-bottom:6px">We do not have a ' + esc(S.state || "state") + ' antibiogram yet. Showing ' + esc(sm.label) + '.</div>';
    return '<div style="border-top:1px solid var(--o-line);margin-top:14px;padding-top:12px">' +
      (S.job === "exam" ? '<div class="ob2-mut" style="margin-bottom:4px">A real number you will use on the wards</div>' : "") + pre +
      '<div style="font-weight:700">E. coli in urine, ' + esc(sm.label) + '</div>' +
      '<div class="ob2-big">Nitrofurantoin: ' + sm.pct + '% susceptible</div>' +
      '<div class="ob2-mut">' + fmtN(sm.n) + ' isolates, ' + sm.sources + (sm.sources === 1 ? " reference" : " references") + (years(sm) ? ", " + years(sm) : "") + '.</div>' +
      '<button class="ob2-tbtn" data-a="sampletap" style="padding:0;color:var(--o-acc)">See the full antibiogram</button></div>';
  }
  function roleLine() {
    var r = ROLES.filter(function (x) { return x.id === S.role; })[0];
    var prac = { govt: "Government hospital", private: "Private hospital", clinic: "Own clinic", icu: "ICU", opd: "OPD" };
    return [r ? r.label : "", S.speciality || "", (S.practice || []).map(function (p) { return prac[p]; }).join(", ")].filter(Boolean).join(" · ");
  }
  function step2() {
    var r = S.role, trainee = r === "student" || r === "intern", exam = S.job === "exam";
    var sub = r === "student" ? "Tell us where you study and what you are preparing for." : r === "clinic" ? "Tell us where you practise. Your state sets your antibiogram." : "Tell us where you work. Your state sets your antibiogram.";
    var prac = trainee ? [["govt", "Government hospital"], ["private", "Private hospital"]] : [["govt", "Government hospital"], ["private", "Private hospital"], ["clinic", "My own clinic"], ["icu", "ICU"], ["opd", "OPD"]];
    var b = '<h1 class="ob2-h">Your workspace</h1><p class="ob2-sub">' + esc(sub) + '</p>' +
      '<div class="ob2-card" style="padding:4px 16px">' +
      (!trainee ? '<button class="ob2-row" data-a="spec"><b>Specialty</b><span class="v">' + esc(S.speciality || "Choose") + '</span></button>' : "") +
      '<button class="ob2-row" data-a="state"><b>State</b><span class="v">' + esc(S.state || "Choose") + '</span></button></div>' +
      '<div class="ob2-q">' + (r === "student" ? "Where you train" : "Where you work") + '</div><div class="ob2-chips">' +
      prac.map(function (p) { return chip("prac", p[0], p[1], (S.practice || []).indexOf(p[0]) > -1); }).join("") + '</div>';
    if (exam) {
      var ex = EXAMS_BY_ROLE[r] || EXAMS_BY_ROLE.student;
      b += '<div class="ob2-q">Target exam</div><div class="ob2-chips col">' + ex.map(function (e) { return chip("exam", e[0], e[1], S.exam === e[0]); }).join("") + '</div>' +
        '<div class="ob2-q">Exam month</div><select class="ob2-sel" id="ob2month" aria-label="Exam month"><option value="undecided"' + (S.examMonth === "undecided" || !S.examMonth ? " selected" : "") + '>Not decided yet</option>' +
        monthOptions().map(function (m) { return '<option value="' + m[0] + '"' + (S.examMonth === m[0] ? " selected" : "") + '>' + m[1] + '</option>'; }).join("") + '</select>';
    }
    var tiles = budgetFor(S.job).map(function (t) { return '<div class="ob2-row" style="cursor:default"><b>' + esc(t[0]) + '</b><span class="ob2-tag' + (t[1] === "P" ? " p" : "") + '">' + (t[1] === "P" ? "PRO" : "FREE") + '</span></div>'; }).join("");
    var region = STATE_REGION[S.state];
    var abgLine = !S.state ? "All-India until you pick a state" : regionScopeOk(region) ? REGION_NAME[region] + ", pooled" : "All-India, pooled";
    var dl = exam ? daysTo(S.examMonth) : null;
    b += '<div class="ob2-card" aria-label="Your StewardMD"><div style="font-weight:700">Your StewardMD</div><div class="ob2-mut">' + esc(roleLine()) + '</div>' +
      '<div style="margin-top:8px">' + tiles + '</div>' +
      '<div class="ob2-row" style="cursor:default"><b>Default antibiogram</b><span class="v">' + esc(abgLine) + '</span></div>' +
      (exam ? '<div class="ob2-row" style="cursor:default"><b>Study plan</b><span class="v">' + (dl ? dl + " days to go, 30 minutes a day" : "30 minutes a day. We size it once you pick a month.") + '</span></div>' : "") +
      sampleHtml() + '</div>' +
      '<p class="ob2-mut" style="margin-top:16px">We save your role, specialty, work setting, state and exam plan to your account to set up the app, and count in aggregate which setups people choose. No patient data. You can change or delete this in Profile.</p>' +
      (S.saveErr ? '<div class="ob2-card" role="status">Saved on this phone. It will sync to your account when you are back online.</div>' : "");
    frame({ back: true, skip: true, body: b, foot: '<button class="ob2-btn" data-a="next">' + (S.saving ? "Saving" : "Save my workspace") + '</button>' });
    if (S.sample === undefined) loadSample();
  }
  // The region default only takes when the store lists that pooled scope (antibiogram-store.js POOL_MIN_K).
  function regionScopeOk(region) {
    try { var st = G.ABG_STORE; if (!region || !st || !st.loaded || !st.loaded()) return false; return st.scopes().some(function (x) { return x.id === "region:" + region; }); } catch (e) { return false; }
  }
  function loadSample() {
    var st = G.ABG_STORE;
    if (!st || typeof st.load !== "function") { S.sample = null; return rerender(2); }
    Promise.resolve(st.load()).then(function () {
      var data = st.data && st.data();
      S.sample = sampleFor((data && data.rows) || [], S.state);
      track("ob2_s2_sample", { scope: S.sample.scope });
      rerender(2);
    }, function () { S.sample = null; rerender(2); });
  }
  function rerender(step) { if (S && S.step === step && _root) { var y = (D.getElementById("ob2Body") || {}).scrollTop || 0; render(); var b = D.getElementById("ob2Body"); if (b) b.scrollTop = y; } }

  /* ----------------------------------- step 3 ----------------------------------- */
  function cardA() {
    var st = S.status || {}, w = weekState(st), trainee = S.role === "student" || S.role === "intern";
    var title = "Verify your registration", body = "", pill = "Not started", btn = trainee && S.role === "student" ? "Verify as a student" : "Verify registration", ok = false;
    if (st.verified || st.traineeVerified) { title = "Registration verified"; body = w === "in" ? "Your free Pro week runs until " + fmtIST(st.until, false) + "." : "You are all set."; pill = "Verified"; btn = ""; ok = true; }
    else if (st.pendingReview) { title = "We are checking your registration"; body = "You keep full access while we check. We will tell you when it is done."; pill = "Checking"; btn = ""; }
    else {
      if (S.role === "student") { title = "Verify as a student"; body = "Upload your college ID card. This keeps your account and confirms you can use the student plan. This is not a payment."; }
      else if (S.role === "intern") body = "Use your provisional registration, or your college ID if it has not been issued yet. This is not a payment.";
      else if (w === "in") body = "Your free Pro week is running until " + fmtIST(st.until, false) + ". Verifying your registration also unlocks the prescription pad and signed documents. This is not a payment.";
      else if (w === "used") body = "The free Pro week has already been used on this registration, number or phone. Verifying still unlocks the prescription pad and signed documents. This is not a payment.";
      else body = "Confirm your NMC or State Medical Council registration and get one free week of Pro. This is not a payment and we do not ask for card details.";
      body += " Accounts without a verified " + (trainee ? "registration or college ID" : "registration") + " are removed after 7 days. We email you on day 5 first.";
    }
    return '<div class="ob2-card"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div style="font-weight:700">' + esc(title) + '</div><span class="ob2-pill' + (ok ? " ok" : "") + '">' + esc(pill) + '</span></div>' +
      '<p style="margin:8px 0 0">' + esc(body) + '</p>' + (btn ? '<button class="ob2-tonal" data-a="verify">' + esc(btn) + '</button>' : "") + '</div>';
  }
  function alertRows() {
    var rows = ["Clinical Bulletins signed by physicians", "Guideline and drug updates in " + WS_NAME[specWorkspace(S.speciality)] + ", at most 3 a week"];
    if (S.job === "exam") rows.push("Your daily study reminder at 7:30 pm");
    return rows;
  }
  function cardB() {
    var p = S.push, rows = alertRows().map(function (r) { return '<div class="ob2-li">' + esc(r) + '</div>'; }).join("");
    var tail;
    if (p === "granted" || p === "already") tail = '<p class="ob2-mut" style="margin:10px 0 0">Alerts on.</p>';
    else if (p === "denied" || p === "dismissed") tail = '<p class="ob2-mut" style="margin:10px 0 0">Alerts off. You can turn them on in Settings.</p>';
    else if (p === "unavailable") tail = '<p class="ob2-mut" style="margin:10px 0 0">Alerts are not available on this device.</p>';
    else tail = '<p class="ob2-mut" style="margin:10px 0 0">No patient details on the lock screen.</p><button class="ob2-tonal" data-a="alerts">Turn on alerts</button>';
    return '<div class="ob2-card"><div style="font-weight:700">Alerts you asked for</div>' + rows + tail + '</div>';
  }
  function cardReferral() {
    var R = G.SMD_REFERRAL;
    if (!(R && R.enabled && R.enabled())) return "";
    var val = S.referralCode || (R.getLocalPending ? R.getLocalPending() : "") || "";
    var msg = S.referralMsg || "";
    return '<div class="ob2-card">' +
      '<label for="ob2RefCode" style="display:block;font-weight:700">Invite code (optional)</label>' +
      '<p class="ob2-mut" style="margin:6px 0 0">Have an invite code from a colleague? Apply it so both of you get 30 days of Pro once your phone and registration are verified.</p>' +
      '<div class="ob2-ref-row"><input id="ob2RefCode" class="ob2-ref-in" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="8-character code" value="' + esc(val) + '">' +
      '<button class="ob2-tonal" type="button" data-a="refapply">Apply</button></div>' +
      '<p class="ob2-mut" id="ob2RefMsg" role="status" aria-live="polite" style="margin:8px 0 0">' + esc(msg) + "</p></div>";
  }
  function step3() {
    var b = '<h1 class="ob2-h">Lock in your workspace</h1><p class="ob2-sub">Optional steps. You can do them later from Profile.</p>' + cardA() + cardB() + cardReferral();
    frame({ back: true, skip: false, body: b, foot: '<button class="ob2-btn" data-a="next">Continue</button><button class="ob2-link" data-a="later">Do these later</button>' });
  }
  function softPush() {
    track("ob2_s3_push_soft_view", {});
    var el = D.createElement("div"); el.className = "ob2-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    el.innerHTML = '<div><div style="font:700 1.25rem/1.3 var(--o-f)">Allow notifications?</div><p style="margin:8px 0 16px">Your phone will ask next. We send only the alerts listed here, and you can turn each off in Settings.</p>' +
      '<button class="ob2-btn" data-s="allow">Allow</button><button class="ob2-link" data-s="no">Not now</button></div>';
    _root.appendChild(el);
    el.onclick = function (e) {
      var t = e.target.closest ? e.target.closest("[data-s]") : null;
      if (!t && e.target === el) t = { getAttribute: function () { return "no"; } };
      if (!t) return;
      var k = t.getAttribute("data-s"); el.remove();
      if (k === "no") { S.push = "dismissed"; track("ob2_s3_push_result", { push: "dismissed" }); return rerender(3); }
      track("ob2_s3_push_soft_allow", {});
      subscribeSpecialty();
      var en = G.SMD_enableNativePush;
      if (typeof en !== "function") { S.push = "unavailable"; track("ob2_s3_push_result", { push: "unavailable" }); return rerender(3); }
      Promise.resolve(en()).then(function (ok) {
        S.push = ok ? "granted" : "denied"; track("ob2_s3_push_result", { push: S.push });
        if (ok && S.job === "exam") setStudyReminder();
        rerender(3);
      }, function () { S.push = "denied"; rerender(3); });
    };
  }
  // Subscribe this phone's updates push to the doctor's specialty, unless they already chose workspaces in Settings.
  function subscribeSpecialty() {
    try {
      var cur = JSON.parse(G.localStorage.getItem("smd_notif_prefs") || "null");
      if (cur && Array.isArray(cur.workspaces) && cur.workspaces.length) return;
      G.localStorage.setItem("smd_notif_prefs", JSON.stringify({ workspaces: [specWorkspace(S.speciality)], branches: [], push_enabled: true }));
    } catch (e) {}
  }
  function checkPushAlready() {
    try {
      var dg = G.SMD_pushDiagnostics;
      if (typeof dg !== "function") return;
      Promise.resolve(dg()).then(function (d) { if (d && d.permission === "granted" && !S.push) { S.push = "already"; rerender(3); } }, function () {});
    } catch (e) {}
  }
  function openVerify() {
    track("ob2_s3_verify_tap", { role: S.role });
    var V = G.SMD_VERIFY;
    if (!V || typeof V.openPanel !== "function") return;
    _root.style.display = "none";
    try { V.openPanel(); } catch (e) { _root.style.display = ""; return; }
    var n = 0, iv = setInterval(function () {
      n++;
      var g = D.getElementById("verifyGate"), up = g && g.offsetParent !== null && G.getComputedStyle(g).display !== "none";
      if (up && n < 2400) return;
      clearInterval(iv);
      _root.style.display = "";
      track("ob2_s3_verify_return", {});
      refreshStatus().then(function () { rerender(3); });
    }, 500);
  }
  function refreshStatus() {
    var sync = (G.SMD_PRO && typeof G.SMD_PRO.sync === "function") ? Promise.resolve(G.SMD_PRO.sync()).catch(function () {}) : Promise.resolve();
    return sync.then(function () { return api("/api/billing/status"); }).then(function (x) { if (x && x.s === 200 && x.d) S.status = x.d; }, function () {});
  }

  /* ----------------------------------- step 4 ----------------------------------- */
  function step4() {
    var p = S.proof || {}, b;
    if (p.kind === "testimonial") {
      b = '<h1 class="ob2-h">Doctors like you use it for this</h1>' + (p.items || []).slice(0, 2).map(function (t) {
        return '<figure class="ob2-card" style="margin:14px 0 0"><blockquote style="margin:0;font-size:1.0625rem">' + esc(t.quote) + '</blockquote>' +
          '<figcaption style="margin-top:12px;display:flex;gap:10px;align-items:center"><span aria-hidden="true" style="flex:none;width:36px;height:36px;border-radius:50%;background:var(--o-acc-soft);display:flex;align-items:center;justify-content:center;font-weight:700">' + esc(String(t.initials).replace(/^Dr\s*/i, "").slice(0, 3)) + '</span>' +
          '<span><b>' + esc(t.initials) + ', ' + esc(t.designation) + '</b><br><span class="ob2-mut">' + esc(t.city) + (t.state ? ", " + esc(t.state) : "") + ' · Registration verified · Shared with permission' + (t.sharedOn ? ", " + esc(t.sharedOn) : "") + '</span></span></figcaption></figure>';
      }).join("");
    } else {
      // Exactly what functions/_onboard_jobs.js counts: verified accounts by the state of their council record.
      var who = p.audience === "student" ? "medical students and interns in " + esc(p.state) + " have verified their ID" : "doctors registered with the " + esc(p.state) + " council have verified their registration";
      b = '<h1 class="ob2-h">You are in good company</h1><div class="ob2-card"><div class="ob2-big">More than ' + fmtN(p.count) + '</div><p style="margin:4px 0 0">' + who + ' on StewardMD.</p>' +
        (p.asOf ? '<p class="ob2-mut" style="margin:8px 0 0">Counted on ' + esc(asOfText(p.asOf)) + '.</p>' : "") + '</div>';
    }
    frame({ back: true, skip: false, body: b, foot: '<button class="ob2-btn" data-a="next">Continue</button>' });
  }

  /* ----------------------------------- step 5 ----------------------------------- */
  // Mirrors prep-pro.js enforce(): ON unless the kill switch smd_prep_pro_enforce = "0" (owner 2026-12-04).
  function prepEnforced() { try { return G.localStorage.getItem("smd_prep_pro_enforce") !== "0"; } catch (e) { return true; } }
  function step5() {
    var st = S.status || {}, w = weekState(st), exam = S.job === "exam";
    if (w === "pending") {
      S.showPaywall = false;
      return frame({ back: true, skip: false, body: '<h1 class="ob2-h">We are checking your registration</h1><p class="ob2-sub">You keep full access while we check. Your workspace is saved.</p>', foot: '<button class="ob2-btn" data-a="finish">Go to home</button>' });
    }
    if (w === "unverified" && !(st.verified || st.traineeVerified)) {
      S.showPaywall = false;
      return frame({ back: true, skip: false, body: '<h1 class="ob2-h">Verify to unlock Pro features</h1><p class="ob2-sub">Pro features need a verified registration. This is not a payment.</p>',
        foot: '<button class="ob2-btn" data-a="s5verify">Verify registration</button><button class="ob2-link" data-a="finish">Continue with free</button>' });
    }
    if (w === "paid") { S.showPaywall = false; return finish(); }
    if (exam && !prepEnforced()) {
      // PrepNucleus Pro is not enforced yet: every limit is open, so there is nothing true to sell. Plan only.
      S.showPaywall = false;
      var dl = daysTo(S.examMonth);
      return frame({ back: true, skip: false, body: '<h1 class="ob2-h">Your plan is saved</h1><p class="ob2-sub">' + (dl ? dl + " days to go. " : "") + 'Open PrepNucleus from home to start today\'s session.</p>',
        foot: '<button class="ob2-btn" data-a="finish">Go to home</button>' });
    }
    S.showPaywall = true;
    var verified = !!(st.verified || st.traineeVerified);
    var pw = paywallFor(S.role), tierName = exam ? "PrepNucleus Pro" : TIER_NAME[pw.preselect];
    var sub = verified ? "It stays on your free account. Here is what " + tierName + " adds for you." : "It stays on your account once your registration is verified. Here is what " + tierName + " adds for you.";
    var banner = w === "in" ? '<div class="ob2-card" role="note">Your free Pro week ends on ' + esc(fmtIST(st.until, true)) + '. After that you move to Free. ' + (verified ? "Nothing you saved is deleted." : "Verify your registration to keep your account.") + '</div>' : "";
    var al = exam ? null : allowLines(S.allow, pw.preselect);
    var num = function (t) { return '<div class="ob2-allow"><span class="ob2-mut">Cloud MaiK</span><b>' + esc(t) + '</b></div>'; };
    var free = '<div class="ob2-card"><div style="font-weight:700">Free, always</div><p style="margin:8px 0 0">Your antibiogram default, your workspace' + (exam ? " and your study plan" : "") + '. Plus the library, calculators, drug lookup and on-device MaiK.</p>' + (al ? num(al.free) : "") + '</div>';
    var pro = '<div class="ob2-card" style="border-color:var(--o-acc)"><div style="font-weight:700">' + esc(tierName) + ' adds</div>' +
      (exam ? ["The full daily plan", "Questions beyond 50 a day", "MaiK explanations"] : proFeatures(S.job)).map(function (f) { return '<div class="ob2-li">' + esc(f) + '</div>'; }).join("") + (al ? num(al.pro) : "") + '</div>';
    var tie = S.pain === "paper" ? "Scribe drafts the note while you dictate. You edit and sign." :
      S.pain === "check" ? "Cloud answers give a second check on every case, not just the first few each month." :
      S.pain === "slow" ? "Case sync means a case you saved on the ward is on your phone in OPD." :
      S.pain === "change" ? "MaiK cloud answers cite the guideline and year they come from." :
      S.pain === "examclose" ? "The full plan is sized to finish before your exam." : "";
    var b = '<h1 class="ob2-h">Your workspace is saved</h1><p class="ob2-sub">' + esc(sub) + '</p>' + banner +
      '<div class="ob2-cols" style="margin-top:14px">' + free + pro + '</div>' + (tie ? '<p style="margin:14px 0 0">' + esc(tie) + '</p>' : "") ;
    track("ob2_s5_view", { week: w, role: S.role });
    frame({ back: true, skip: false, body: b, foot: '<button class="ob2-btn" data-a="plans">See plans</button><button class="ob2-link" data-a="finish">Continue with free</button>' });
  }

  /* ----------------------------------- step 6 ----------------------------------- */
  function step6() {
    var st = S.status || {}, w = weekState(st), exam = S.job === "exam";
    _root.style.display = "none";
    if (exam) {
      track("ob2_s6_view", { tier: "prep", week: w });
      var L = G.PREP_LOADER;
      var go = function () {
        var ok = false;
        try { ok = G.PrepPro.openPricing(); } catch (e) { ok = false; }
        if (!ok) { try { if (G.PREP && typeof G.PREP.open === "function") G.PREP.open(); ok = G.PrepPro.openPricing(); } catch (e) { ok = false; } }
        if (!ok) return finish();
        S.inPrep = true; watchClose();
      };
      if (G.PrepPro && G.PrepPro.openPricing) return go();
      if (L && typeof L.load === "function") return Promise.resolve(L.load()).then(function () { if (G.PrepPro && G.PrepPro.openPricing) go(); else finish(); }, finish);
      return finish();
    }
    var P = G.SMD_PRO;
    if (!P || typeof P.openPaywall !== "function") return finish();
    var pw = paywallFor(S.role), until = shortDate(st.until);
    var title = w === "in" && until ? (pw.preselect === "pro" ? "Keep Pro after " + until : "Keep going after " + until) : "Choose your plan";
    track("ob2_s6_view", { tier: pw.preselect, week: w });
    P.openPaywall("onboarding", false, {
      onboard: true, preselect: pw.preselect, cards: pw.cards, benefits: benefitLines(S.job), title: title,
      track: function (n, d) { track(n, d); },
      onClose: function () { finish(); }
    });
  }
  // The PrepNucleus pricing screen has no close callback: finish when it is gone.
  function watchClose() {
    var n = 0, iv = setInterval(function () {
      n++;
      var open = D.querySelector("#ppPricing");
      if (open && n < 2400) return;
      if (!open && n < 4) return;   // give it a moment to mount
      clearInterval(iv); finish();
    }, 500);
  }

  /* ----------------------------------- sheets ----------------------------------- */
  function pickSheet(title, list, current, onPick) {
    var el = D.createElement("div"); el.className = "ob2-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", title);
    function lst(q) {
      q = String(q || "").toLowerCase();
      var hit = list.filter(function (x) { return !q || x.toLowerCase().indexOf(q) > -1; });
      if (!hit.length) return '<p class="ob2-mut">No match. Try a shorter word' + (list.indexOf("Other") > -1 ? ", or pick Other." : ".") + '</p>';
      return hit.map(function (x) { return '<button class="ob2-row" data-p="' + esc(x) + '"><span>' + esc(x) + '</span>' + (x === current ? '<span class="v">Selected</span>' : "") + '</button>'; }).join("");
    }
    el.innerHTML = '<div><div style="display:flex;justify-content:space-between;align-items:center"><div style="font:700 1.25rem/1.3 var(--o-f)">' + esc(title) + '</div><button class="ob2-tbtn" data-p="__close" aria-label="Close">Close</button></div>' +
      '<input type="search" placeholder="Search" aria-label="Search ' + esc(title) + '"><div class="lst">' + lst("") + '</div></div>';
    _root.appendChild(el);
    var inp = el.querySelector("input"), box = el.querySelector(".lst");
    inp.oninput = function () { box.innerHTML = lst(inp.value); };
    el.onclick = function (e) {
      if (e.target === el) return el.remove();
      var t = e.target.closest ? e.target.closest("[data-p]") : null; if (!t) return;
      var v = t.getAttribute("data-p"); el.remove();
      if (v !== "__close") onPick(v);
    };
  }
  function specialities() { try { var P = G.SMD_PROFILE_SETUP; if (P && P.SPECIALITIES) return P.SPECIALITIES.slice(); } catch (e) {} return ["Internal Medicine", "General Surgery", "Paediatrics", "Obstetrics & Gynaecology", "Other"]; }

  /* ----------------------------------- actions ----------------------------------- */
  function wire() {
    var all = _root.querySelectorAll("[data-a]");
    for (var i = 0; i < all.length; i++) all[i].onclick = onAct;
    var mo = D.getElementById("ob2month");
    if (mo) mo.onchange = function () { S.examMonth = mo.value; saveLocal(); rerender(2); };
    var ri = D.getElementById("ob2RefCode");
    if (ri) ri.oninput = function () { S.referralCode = ri.value; saveLocal(); };
  }
  function onAct(e) {
    var el = e.currentTarget, a = el.getAttribute("data-a"), v = el.getAttribute("data-v");
    if (a === "prole") { hap(); if (S.role !== v) { S.role = v; S.job = null; S.pain = null; S.exam = null; if (!G.SMD_PERSONA.needsSpecialty(v)) S.speciality = null; } track("ob2_who_role", { role: v }); saveLocal(); rerenderKeep(); if (G.SMD_PERSONA.needsSpecialty(v)) scrollTo("ob2qspec"); return; }
    if (a === "pspec") { hap(); S.speciality = v; saveLocal(); return rerenderKeep(); }
    if (a === "pspecmore") return pickSheet("Specialty", specialities(), S.speciality, function (x) { S.speciality = x; saveLocal(); rerenderKeep(); });
    if (a === "who") { if (!S.role) return; hap(); return playPersona(); }
    if (a === "tk") { hap(); return go(S.pre ? 12 : 1); }
    if (a === "ptool") { hap(); return playTool(v); }
    if (a === "preskip" || a === "presignin") { hap(); track(a === "preskip" ? "ob2_pre_skip" : "ob2_pre_signin_btn", { step: String(S.step) }); return finishPre(a === "preskip" ? "done" : "signin"); }
    if (a === "profree" || a === "prowant") {
      hap(); track(a === "profree" ? "ob2_pro_free" : "ob2_pro_want", { tier: persona().pro.plan });
      S.wantPro = a === "prowant"; if (S.pre) return finishPre("done"); return go(1);
    }
    if (a === "role") { hap(); if (S.role !== v) { S.role = v; S.job = null; S.pain = null; S.exam = null; } track("ob2_s1_role", { role: v }); saveLocal(); render(); return scrollTo("ob2q2"); }
    if (a === "job") { hap(); if (S.job !== v) { S.job = v; S.pain = null; } track("ob2_s1_job", { role: S.role, job: v }); saveLocal(); render(); return scrollTo("ob2q3"); }
    if (a === "pain") { hap(); S.pain = v; track("ob2_s1_pain", { job: S.job, pain: v }); saveLocal(); render(); return scrollTo("ob2ans"); }
    if (a === "prac") { hap(); var p = S.practice || [], k = p.indexOf(v); if (k > -1) p.splice(k, 1); else p.push(v); S.practice = p; saveLocal(); return rerender(2); }
    if (a === "exam") { hap(); S.exam = v; saveLocal(); return rerender(2); }
    if (a === "rerole") { S.ask1 = 1; return render(); }
    if (a === "spec") return pickSheet("Specialty", specialities(), S.speciality, function (x) { S.speciality = x; saveLocal(); render(); });
    if (a === "state") return pickSheet("Your state", STATES, S.state, function (x) { S.state = x; S.sample = undefined; saveLocal(); render(); });
    if (a === "sampletap") { track("ob2_s2_sample_tap", {}); return; }
    if (a === "back") return go(prevStep());
    if (a === "skipall") return confirmSkip();
    if (a === "verify" || a === "s5verify") {
      if (a === "s5verify") { track("ob2_s5_verify", {}); try { if (G.SMD_PRO_NOTICE && G.SMD_PRO_NOTICE.show) { G.SMD_PRO_NOTICE.show("onboarding"); return finish(); } } catch (x) {} }
      return openVerify();
    }
    if (a === "alerts") return softPush();
    if (a === "refapply") {
      var R = G.SMD_REFERRAL; if (!R || !R.submitCode) return;
      var inp = D.getElementById("ob2RefCode"), msgEl = D.getElementById("ob2RefMsg");
      var code = R.normCode ? R.normCode(inp && inp.value) : String((inp && inp.value) || "").trim().toUpperCase();
      S.referralCode = code;
      if (!code) { S.referralMsg = R.errorText("code-required"); saveLocal(); if (msgEl) msgEl.textContent = S.referralMsg; return; }
      el.disabled = true;
      if (msgEl) msgEl.textContent = "Checking invite code...";
      return R.submitCode(code).then(function (res) {
        el.disabled = false;
        if (res && res.ok) {
          S.referralMsg = res.pending ? "Code saved. Reward activates once phone and registration are verified." : ("Reward claimed: " + (res.days || 30) + " days of Pro added.");
        } else {
          S.referralMsg = R.errorText(res && res.error, res);
        }
        saveLocal();
        if (msgEl) msgEl.textContent = S.referralMsg;
      });
    }
    if (a === "later") { track("ob2_s3_later", {}); return go(nextStep()); }
    if (a === "plans") { track("ob2_s5_plans", {}); return go(6); }
    if (a === "finish") { if (S.step === 5) track("ob2_s5_free", {}); return finish(); }
    if (a === "next") {
      if (S.step === 1) { if (!(S.role && S.job && S.pain)) return; track("ob2_s1_done", {}); if (S.pre) return finishPre("done"); return go(2); }
      if (S.step === 2) return saveWorkspace(false).then(function () { go(3); });
      return go(nextStep());
    }
  }
  function rerenderKeep() { var y = (D.getElementById("ob2Body") || {}).scrollTop || 0; render(); var b = D.getElementById("ob2Body"); if (b) b.scrollTop = y; }
  function scrollTo(id) { setTimeout(function () { var el = D.getElementById(id); if (el && el.scrollIntoView) try { el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (x) { el.scrollIntoView(); } }, 30); }
  function nextStep() { var p = stepsPlan(), i = p.indexOf(S.step); return p[i + 1] || 0; }
  function prevStep() { var p = stepsPlan(), i = p.indexOf(S.step); return p[Math.max(0, i - 1)]; }
  function go(n) {
    if (!n) return finish();
    S.step = n; saveLocal(); render();
  }
  function confirmSkip() {
    var el = D.createElement("div"); el.className = "ob2-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    el.innerHTML = '<div><div style="font:700 1.25rem/1.3 var(--o-f)">Skip setup?</div><p style="margin:8px 0 16px">You can set this up later from Profile. Nothing is lost.</p>' +
      '<button class="ob2-btn" data-s="keep">Keep going</button><button class="ob2-link" data-s="skip">Skip</button></div>';
    _root.appendChild(el);
    el.onclick = function (e) {
      var t = e.target.closest ? e.target.closest("[data-s]") : null;
      if (e.target === el) return el.remove();
      if (!t) return; el.remove();
      if (t.getAttribute("data-s") === "skip") { track("ob2_skip_all", { step: String(S.step) }); finish(true); }
    };
  }

  /* Save the answers to the account (and the local mirrors the rest of the app reads). Offline: keep going. */
  function saveWorkspace(done) {
    S.saving = true; S.saveErr = false;
    var body = { role: S.role, speciality: S.speciality || "", practice: S.practice || [], state: S.state || "", job: S.job, pain: S.pain,
      exam: S.exam || "", examMonth: S.examMonth || "", done: done === true };
    mirrors();
    return api("/api/onboarding/save", { method: "POST", body: body }).then(function (x) {
      S.saving = false;
      if (x && x.s === 200) { if (!done) track("ob2_s2_saved", {}); }
      else { S.saveErr = true; if (!done) track("ob2_s2_saved_offline", {}); }
      saveLocal();
    }, function () { S.saving = false; S.saveErr = true; if (!done) track("ob2_s2_saved_offline", {}); saveLocal(); });
  }
  function mirrors() {
    try {
      var roleMap = { student: "student", intern: "intern", resident: "resident", consultant: "doctor", clinic: "doctor", mo: "doctor" };
      if (S.role) G.localStorage.setItem("smd_role", roleMap[S.role]);
      var reg = STATE_REGION[S.state];
      if (reg && regionScopeOk(reg)) G.localStorage.setItem("smd_abg_default_scope", "region:" + reg);
      if (S.job === "exam" && S.exam) {
        var raw = G.localStorage.getItem("smd_prep_v1"), ps = null;
        try { ps = JSON.parse(raw || "null"); } catch (e) { ps = null; }
        if (!ps || ps.v !== 1) ps = { v: 1 };
        if (!ps.pl || !ps.pl.ob) {
          var date = /^\d{4}-\d{2}$/.test(S.examMonth || "") ? S.examMonth + "-01" : null;
          ps.pl = { ob: 1, exam: PREP_EXAM_ID[S.exam] || null, date: date, min: 30, rem: (ps.pl && ps.pl.rem) || null };
          G.localStorage.setItem("smd_prep_v1", JSON.stringify(ps));
        }
      }
    } catch (e) {}
  }
  function setStudyReminder() {
    try {
      var ps = JSON.parse(G.localStorage.getItem("smd_prep_v1") || "null");
      if (ps && ps.pl && !ps.pl.rem) { ps.pl.rem = "19:30"; G.localStorage.setItem("smd_prep_v1", JSON.stringify(ps)); }
    } catch (e) {}
  }

  function render() {
    if (!_root) return;
    var n = S.step;
    if (n !== 9) whOff();
    if (n === 9) { return step9(); }
    if (n === 0) { return step0(); }
    if (n === 10 && open3d()) return;
    if (n === 10) { step10(); if (!S.viewed10) { S.viewed10 = 1; track("ob2_who_view", {}); } }
    else if (n === 11) { step11(); }
    else if (n === 12) { step12(); }
    else if (n === 1) { step1(); }
    else if (n === 2) { step2(); }
    else if (n === 3) { step3(); checkPushAlready(); }
    else if (n === 4) { step4(); }
    else if (n === 5) { step5(); }
    else if (n === 6) { step6(); }
    if (!S["viewed" + n] && n !== 5 && n !== 6 && n < 10) { S["viewed" + n] = 1; track("ob2_s" + n + "_view", n === 3 ? { week: weekState(S.status) } : n === 4 ? { kind: (S.proof && S.proof.kind) || "none" } : {}); }
    try { var h = _root.querySelector(".ob2-h"); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } } catch (e) {}
  }

  function finish(skipped) {
    if (!S || S.finished) return;
    S.finished = true;
    track("ob2_done", { dur: durBucket(Date.now() - _t0) });
    saveWorkspace(true);
    if (!skipped) pinHome();
    _doneHere = true;
    try { var u = user(); G.localStorage.setItem("smd_ob2_done:" + (u ? u.uid : "anon"), "1"); G.localStorage.removeItem(skey()); G.localStorage.removeItem(PRE_KEY); } catch (e) {}
    if (_root) { try { if (G.SMD_FLOW) G.SMD_FLOW.releaseEl(_root); } catch (e) {} try { _root.remove(); } catch (e) {} _root = null; }
    D.body.style.overflow = "";
    try { if (G.SMD_FLOW) G.SMD_FLOW.stage(false); } catch (e) {}   // Home shows through as the dots drift away
    var r = _resolve; _resolve = null;
    if (r) r({ done: true, skipped: skipped === true, inPrep: !!S.inPrep });
  }

  // Pin the chosen job's tool first on Home, once per account; home.js may load after this, so retry briefly.
  function pinHome() {
    var act = PIN_FOR_JOB[S.job], per = personaOn() && S.role ? persona() : null; if (!act && !per) return;
    var u = user(), k = "smd_ob2_pinned:" + (u ? u.uid : "anon");
    try { if (G.localStorage.getItem(k)) return; } catch (e) {}
    var n = 0, iv = setInterval(function () {
      n++;
      if (typeof G.SMD_HOME_PIN === "function") {
        clearInterval(iv);
        // The job's tool first, then the persona's top tools on top of it, so Home opens with the toolkit they saw.
        var ok = false; try { ok = act ? G.SMD_HOME_PIN(act) : false; } catch (e) { ok = false; }
        if (ok) track("ob2_home_pin", { job: S.job });
        var pn = 0; if (per) { try { pn = G.SMD_PERSONA.pinTools(per, 4); } catch (e) { pn = 0; } if (pn) track("ob2_persona_pin", { family: per.family }); }
        if (S && S.first) { try { G.SMD_HOME_PIN(S.first); } catch (e) {} }   // the tool they chose to open first (3D onboarding), in front of the rest
        if (ok || pn) { try { G.localStorage.setItem(k, (per && per.tools[0]) || act); } catch (e) {} }
      } else if (n > 40) clearInterval(iv);
    }, 250);
  }

  function loadAllow() { return api("/api/billing/plans").then(function (x) { S.allow = (x && x.s === 200 && x.d && x.d.allowances) || null; }, function () { S.allow = null; }); }

  /* Prefill from the profile the account already has (role, specialty, state). */
  function prefill() {
    return api("/api/auth/my-profile", { method: "POST", body: {} }).then(function (x) {
      var p = (x && x.d && x.d.profile) || {};
      if (!S.speciality && p.speciality && p.speciality !== "Other") S.speciality = String(p.speciality);
      if (!S.state && p.state && STATE_REGION[p.state]) S.state = String(p.state);
    }, function () {});
  }
  function loadProof() {
    var q = "role=" + encodeURIComponent(S.role || "") + "&speciality=" + encodeURIComponent(S.speciality || "") +
      "&practice=" + encodeURIComponent((S.practice || []).join(",")) + "&state=" + encodeURIComponent(S.state || "");
    var done = false;
    return new Promise(function (resolve) {
      setTimeout(function () { if (!done) { done = true; S.proofKind = "none"; resolve(); } }, 1500);
      api("/api/onboarding/proof?" + q).then(function (x) {
        if (done) return; done = true;
        var d = (x && x.s === 200 && x.d) || { kind: "none" };
        if (d.kind === "testimonial" && d.items && d.items.length) { S.proof = d; S.proofKind = "testimonial"; }
        else if (d.kind === "stat" && d.count >= 50) { S.proof = d; S.proofKind = "stat"; }
        else { S.proofKind = "none"; track("ob2_s4_skipped", {}); }
        resolve();
      }, function () { if (!done) { done = true; S.proofKind = "none"; resolve(); } });
    });
  }

  function run() {
    if (_root) return Promise.resolve({ done: false });
    css();
    var resumed = loadLocal();
    S = resumed || { v: 1, step: personaOn() ? 10 : storyReady() ? 0 : 1, role: null, job: null, pain: null, speciality: null, practice: [], state: null, exam: null, examMonth: "undecided", push: null, startedAt: Date.now() };
    S.finished = false; S.saving = false; S.sample = undefined; S.storyRunning = false;
    if (resumed) track("ob2_resume", { step: String(S.step) });
    else seedFromPre();
    _t0 = Date.now();
    _root = D.createElement("div"); _root.id = ROOT_ID; _root.setAttribute("role", "dialog"); _root.setAttribute("aria-modal", "true"); _root.setAttribute("aria-label", "Set up StewardMD");
    D.body.appendChild(_root); D.body.style.overflow = "hidden";
    try { if (G.SMD_FLOW && G.SMD_FLOW.on()) G.SMD_FLOW.stage(true); } catch (e) {}
    var p = new Promise(function (res) { _resolve = res; });
    Promise.all([prefill(), refreshStatus(), loadAllow()]).then(function () { if (S.step > 1 && S.step !== 4) loadProof(); render(); });
    render();
    // Testimonial match needs the role; fetch it in the background once Step 1 is answered.
    var iv = setInterval(function () { if (!S || S.finished) return clearInterval(iv); if (S.role && S.proofKind === undefined) { clearInterval(iv); loadProof(); } }, 700);
    return p;
  }
  function storyReady() { return !!(G.SMD_STORY && typeof G.SMD_STORY.play === "function") || !!(G.SMD_CASE && typeof G.SMD_CASE.play === "function"); }
  function active() { return !!_root; }
  function doneHere() { try { var u = user(); return _doneHere || G.localStorage.getItem("smd_ob2_done:" + (u ? u.uid : "anon")) === "1"; } catch (e) { return _doneHere; } }


  /* ------------------------------- before sign-in ------------------------------- */
  /* Owner, 2026-12-04: everyone who is not signed in goes through onboarding (fresh install, reinstall,
     after signing out), right after the brand intro: the story, the example case and the three
     questions (Step 1). "Sign in" sits at the top right of every one of those screens for people who
     already have an account. The answers wait on the phone (PRE_KEY) and seed the signed-in flow,
     which then starts at Step 2.
     Owner 2026-12-05: "Storyboard should show up till sign in was done". So it comes back on EVERY open until
     there is a signed-in account; PRE_DONE now lives in sessionStorage (this run only, so finishing it does not
     restart it before sign-in), and a localStorage PRE_DONE of "keep" is the only lasting opt-out (test harnesses).
     The old lasting "1" from v902 is dropped so those phones see it again. */
  var PRE_KEY = "smd_ob2_pre", PRE_DONE = "smd_ob2_pre_done", RETURNING = "smd_ob2_returning", BAR_ID = "smdOb2Pre", _bar = null;
  try { if (G.localStorage.getItem(PRE_DONE) === "1") G.localStorage.removeItem(PRE_DONE); } catch (e) {}
  function preDoneNow() {
    try { if (G.sessionStorage.getItem(PRE_DONE) === "1") return true; } catch (e) {}
    try { return G.localStorage.getItem(PRE_DONE) === "keep"; } catch (e) { return false; }
  }
  function preAnswers() {
    try { var v = JSON.parse(G.localStorage.getItem(PRE_KEY) || "null"); return v && (Date.now() - (v.at || 0)) < 30 * 864e5 ? v : null; } catch (e) { return null; }
  }
  function savePre() {
    if (!S) return;
    try { G.localStorage.setItem(PRE_KEY, JSON.stringify({ role: S.role || null, job: S.job || null, pain: S.pain || null, speciality: S.speciality || null, first: S.first || null, story: S.step > 0, wantPro: !!S.wantPro, at: Date.now() })); } catch (e) {}
  }
  function seedFromPre() {
    var pa = preAnswers(); if (!pa || !S) return;
    if (pa.role && JOBS_BY_ROLE[pa.role]) S.role = pa.role;
    if (S.role && pa.job && (JOBS_BY_ROLE[S.role] || []).indexOf(pa.job) > -1) S.job = pa.job;
    if (S.job && pa.pain && (PAINS_BY_JOB[S.job] || []).indexOf(pa.pain) > -1) S.pain = pa.pain;
    if (pa.speciality) S.speciality = pa.speciality;
    if (pa.wantPro) S.wantPro = true;
    if (pa.first) S.first = pa.first;
    S.step = (S.role && S.job && S.pain) ? 2 : 1;   // the story was seen before sign-in
    track("ob2_pre_seed", { complete: S.step === 2 ? "1" : "0" });
  }
  function accountSignedIn() {
    if (user()) return true;
    try { var a = JSON.parse(G.localStorage.getItem("stewardmd_account") || "null"); return !!a && a.type !== "guest" && (a.type === "google" || a.type === "email" || a.type === "apple" || (a.type !== "tester" && !!a.email)); } catch (e) { return false; }
  }
  function isShown(id) {
    var el = D.getElementById(id);
    if (!el || el.classList.contains("hidden") || el.classList.contains("sbs-hide") || el.classList.contains("ip-out")) return false;
    try { var cs = G.getComputedStyle(el); return cs.display !== "none" && cs.visibility !== "hidden"; } catch (e) { return true; }
  }
  function preCss() {
    if (D.getElementById("ob2PreCss")) return;
    var st = D.createElement("style"); st.id = "ob2PreCss";
    st.textContent =
      "#" + BAR_ID + "{position:fixed;top:0;left:0;right:0;z-index:2147482200;display:flex;justify-content:flex-end;padding:calc(env(safe-area-inset-top,0px) + 8px) 16px 0;pointer-events:none}" +
      // Liquid glass (owner, 2026-12-05): clear, blurred and saturated behind, a bright rim on top, a soft drop below.
      "#" + BAR_ID + " button{pointer-events:auto;box-sizing:border-box;height:44px;min-height:44px;margin:0;padding:0 20px;border-radius:22px;border:1px solid rgba(255,255,255,.34);" +
      "background:linear-gradient(160deg,rgba(255,255,255,.26),rgba(255,255,255,.07) 55%,rgba(255,255,255,.12));color:#fff;font:600 15px/1 -apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif;letter-spacing:-.01em;" +
      "-webkit-backdrop-filter:blur(18px) saturate(180%);backdrop-filter:blur(18px) saturate(180%);" +
      "box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -1px 1px rgba(255,255,255,.12),0 6px 18px rgba(0,0,0,.28);" +
      "text-shadow:0 1px 1px rgba(0,0,0,.18);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .15s ease}" +
      "#" + BAR_ID + ".light button{color:#141414;border-color:rgba(255,255,255,.85);background:linear-gradient(160deg,rgba(255,255,255,.78),rgba(255,255,255,.42) 55%,rgba(255,255,255,.6));" +
      "box-shadow:inset 0 1px 0 #fff,inset 0 -1px 1px rgba(0,0,0,.04),0 6px 18px rgba(0,0,0,.12),0 0 0 .5px rgba(0,0,0,.06);text-shadow:none}" +
      "#" + BAR_ID + " button:active{transform:scale(.96)}" +
      "#" + BAR_ID + " button:focus-visible{outline:2px solid #f2f2f0;outline-offset:2px}" +
      "html.smd-ob2pre #smdStory .ss-top,html.smd-ob2pre #smdCase .k-top,html.smd-ob2pre #ob2Root .ob2-top{padding-top:calc(env(safe-area-inset-top,0px) + 60px)}";
    D.head.appendChild(st);
  }
  function preActive() { return !!(S && S.pre && !S.finished); }
  function runPre() {
    if (_root || preActive()) return false;
    css(); preCss();
    D.documentElement.classList.add("smd-ob2pre");
    var pa = preAnswers() || {};
    S = { v: 1, pre: true, step: firstPreStep(), role: pa.role || null, job: pa.job || null, pain: pa.pain || null, speciality: pa.speciality || null,
      practice: [], state: null, exam: null, examMonth: "undecided", push: null, startedAt: Date.now(), finished: false, storyRunning: false };
    _t0 = Date.now(); _animStep = null;
    _root = D.createElement("div"); _root.id = ROOT_ID; _root.setAttribute("role", "dialog"); _root.setAttribute("aria-modal", "true"); _root.setAttribute("aria-label", "Welcome to StewardMD");
    D.body.appendChild(_root); D.body.style.overflow = "hidden";
    try { if (G.SMD_FLOW && G.SMD_FLOW.on()) G.SMD_FLOW.stage(true); } catch (e) {}
    _bar = D.createElement("div"); _bar.id = BAR_ID;
    var bcl = D.body.classList; if (!bcl.contains("dark") && !bcl.contains("v3-dark") && !D.documentElement.classList.contains("smd-ob-teal")) _bar.className = "light";
    _bar.innerHTML = '<button type="button" aria-label="Sign in, I already have an account">Sign in</button>';
    _bar.firstChild.onclick = function () { hap(); finishPre("signin"); };
    D.body.appendChild(_bar);
    track("ob2_pre_start", {});
    render();
    G.setTimeout(function () { try { if (G.SMD_FLOW && G.SMD_FLOW.uncover) G.SMD_FLOW.uncover(); } catch (e) {} }, 60);   // the onboarding is up: the early cover can go
    return true;
  }
  function finishPre(how) {
    if (!preActive()) return;
    var s = S; s.finished = true; savePre();
    try { if (G.SMD_OB3D) G.SMD_OB3D.close(); } catch (e) {}
    try { if (G.SMD_STORY && G.SMD_STORY.abort) G.SMD_STORY.abort(); } catch (e) {}
    try { if (G.SMD_CASE && G.SMD_CASE.abort) G.SMD_CASE.abort(); } catch (e) {}
    try { if (G.SMD_DEMOS && G.SMD_DEMOS.abort) G.SMD_DEMOS.abort(); } catch (e) {}
    track(how === "signin" ? "ob2_pre_signin" : "ob2_pre_done", { dur: durBucket(Date.now() - _t0) });
    try { G.sessionStorage.setItem(PRE_DONE, "1"); } catch (e) {}
    try { if (how === "signin") G.localStorage.setItem(RETURNING, "1"); else G.localStorage.removeItem(RETURNING); } catch (e) {}
    if (_root) { try { if (G.SMD_FLOW) G.SMD_FLOW.releaseEl(_root); } catch (e) {} try { _root.remove(); } catch (e) {} _root = null; }
    whOff();   // after the dust copy of the screen is taken, so the welcome itself crumbles away
    if (_bar) { try { _bar.remove(); } catch (e) {} _bar = null; }
    D.documentElement.classList.remove("smd-ob2pre"); D.body.style.overflow = "";
    S = null;
    toSignIn();
    // The backdrop stays until the sign-in screen (or the disclaimer before it) is up, then the dots land on it
    // and the backdrop fades: Home and the landing never show in between.
    var F = G.SMD_FLOW, n = 0;
    if (F) (function wait() {
      var up = null; ["disclaimerModal", "accountGate", "verifyGate", "splash"].some(function (id) { if (isShown(id)) { up = D.getElementById(id); return true; } return false; });
      if (!up && ++n < 30) return G.setTimeout(wait, 50);
      // The landing scrolls (smoothly) to its disclaimer card; land there once it has arrived.
      var card = up && up.id === "splash" ? D.querySelector(".splash-disclaimer-gate") : null;
      G.setTimeout(function () {
        try { if (up) F.land(card || up.querySelector(".modal-content,.modal,.gate-card,[class*=card]") || up); F.stage(false); } catch (e) {}
      }, card ? 450 : 0);
    })();
  }
  // The welcome now starts behind the start-up logo, so the sign-in screen it leads to can still leave the page (signed in
  // another way, or a harness that strips the first-run screens): then it goes too, quietly, and marks nothing as done.
  function dropPre() {
    try { if (G.SMD_OB3D) G.SMD_OB3D.close(); } catch (e) {}
    if (_root) { _root.remove(); _root = null; } whOff(); if (_bar) { _bar.remove(); _bar = null; }
    D.documentElement.classList.remove("smd-ob2pre"); D.body.style.overflow = ""; S = null;
    try { if (G.SMD_FLOW) G.SMD_FLOW.stage(false); } catch (e) {}
  }
  // Hand over to sign-in: the landing's disclaimer first when it has not been accepted on this phone,
  // otherwise the sign-in screen itself.
  function toSignIn() {
    if (isShown("splash")) {
      // Same as the landing's own button: it opens the disclaimer, which leads to sign-in.
      var cta = D.getElementById("demoCTABtn");
      if (cta) { try { cta.click(); } catch (e) {} return; }
    }
    var g = D.getElementById("accountGate"); if (g) g.classList.remove("hidden");
  }
  // Start once the boot splash and the brand intro are gone, only when nobody is signed in.
  // The 3D tour's opening carries the start-up logo on (onboard-3d.js, owner 2026-12-28): it goes up behind the start-up screen,
  // so its download starts at once and nothing shows in between, and the quote screen is left out on that way in.
  function opens3d() { try { var O = G.SMD_OB3D; return !!(O && O.full && O.full() && personaOn() && O.can()); } catch (e) { return false; } }
  function free() { try { if (G.__smdOb3w && G.__smdOb3w !== "no") { G.__smdOb3w = "no"; var st = D.querySelector("style[data-smd=one-opening]"); if (st) st.remove(); } } catch (e) {} }   // and the quote screen comes back: this phone opens as it did before   // the start-up screen need not wait for it
  function watchPre() {
    var n = 0, iv = 0;
    function tick() {
      n++;
      var done = preDoneNow();
      if (done || accountSignedIn() || flag() === "0" || n > 1800) return stop();
      if (G.SMD_OB3D && G.SMD_OB3D.asking && G.SMD_OB3D.asking()) return;   // the phone is still telling how much memory it has
      var over = opens3d() && !!D.getElementById("accountGate"); if (!over) free();
      if (!over && (isShown("smdBootSplash") || isShown("introPoster"))) return;
      // It leads to sign-in: with no sign-in screen in the page (a harness that strips the first-run
      // screens to test one view) there is nothing to lead to, so it does not start.
      if (!D.getElementById("accountGate")) return;
      if (G.SMD_STORY && G.SMD_STORY.playing && G.SMD_STORY.playing()) return;
      stop(over);
      if (over) { var ip = D.getElementById("introPoster"), sk = D.getElementById("introPosterSkip"); if (ip) ip.classList.add("hidden"); try { if (sk) sk.click(); } catch (e) {} }
      runPre();
      if (over) lead = setInterval(function () { if (!preActive()) return clearInterval(lead); if (!D.getElementById("accountGate")) { clearInterval(lead); dropPre(); } }, 200);
    }
    var lead = 0;
    function stop(over) { clearInterval(iv); if (!over) free(); try { G.removeEventListener("smd:intro-out", tick); } catch (e) {} try { if (!_root && G.SMD_FLOW && G.SMD_FLOW.uncover) G.SMD_FLOW.uncover(); } catch (e) {} }
    // The intro announces it is leaving, so onboarding starts that moment and covers it (no landing between).
    try { G.addEventListener("smd:intro-out", tick); } catch (e) {}
    iv = setInterval(tick, 100);
  }
  // Signing out: the next person on this phone goes through onboarding again.
  ["smd:signout", "smd-signout"].forEach(function (ev) {
    try { G.addEventListener(ev, function () { try { G.localStorage.removeItem(PRE_DONE); G.sessionStorage.removeItem(PRE_DONE); G.localStorage.removeItem(PRE_KEY); G.localStorage.removeItem(RETURNING); } catch (e) {} }); } catch (e) {}
  });

  G.SMD_OB2 = { runPre: runPre, preActive: preActive, welcomeAfter: welcomeAfter, returning: function () { try { return G.localStorage.getItem(RETURNING) === "1"; } catch (e) { return false; } }, decide: decide, pending: pending, shouldRun: shouldRun, run: run, active: active, doneHere: doneHere, _pure: PURE };

  // Decide as soon as the session is signed in, so onboarding.js has an answer by the time home is up.
  function boot() {
    var tries = 0, iv = setInterval(function () {
      tries++;
      if (user()) { clearInterval(iv); decide(); return; }
      // No give-up: sign-in now comes after the pre-sign-in onboarding and can take minutes. (It used to
      // stop after 60 s and mark "skip", so a slow sign-in never got onboarding.) A no-op poll until then.
    }, 500);
    watchPre();
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})(typeof window !== "undefined" ? window : this);
