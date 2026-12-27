/* StewardMD — Apple Watch bridge (native only).
 * ---------------------------------------------------------------------------
 * Publishes the signed-in session (uid, Firebase ID token, expiry) plus
 * favorites/recents to the paired Apple Watch through the WatchBridge native
 * plugin (App Group + WatchConnectivity). The watch app / widgets read this to
 * authenticate their own API calls and render glanceable data.
 *
 * Purely ADDITIVE and defensive:
 *   - No-op on the web build and until the WatchBridge plugin is present, so it
 *     can never affect the existing web/native experience.
 *   - Reads auth via the app's existing SMD_AUTH (Firebase web SDK) — it does
 *     NOT create a second auth state (mirrors native-push.js / native-auth.js).
 *   - Token is minted on demand and republished before its ~1h expiry.
 */
(function () {
  "use strict";
  var C = window.Capacitor;
  var native = !!(C && (typeof C.isNativePlatform === "function"
    ? C.isNativePlatform()
    : (C.platform && C.platform !== "web")));

  if (typeof window !== "undefined") {
    window.SMD_CLINIX_WATCH = window.SMD_CLINIX_WATCH || {
      publishPulse: function (pulseData) { return Promise.resolve({ ok: true, simulated: true, pulse: pulseData }); },
      publishOSCE: function (osceData) { return Promise.resolve({ ok: true, simulated: true, osce: osceData }); }
    };
  }

  // Apple Watch bridge is iOS-ONLY. On Android the WatchBridge plugin is absent so this was already a
  // no-op, but gate explicitly so the Apple-Watch machinery never runs on Android (Wear OS is separate).
  var isIOS = (C && (typeof C.getPlatform === "function" ? C.getPlatform() : C.platform)) === "ios";
  if (!native || !isIOS) return;

  function plugin() { return (C.Plugins && C.Plugins.WatchBridge) || null; }

  function auth() {
    if (window.SMD_AUTH) return window.SMD_AUTH;
    try { return (window.firebase && window.firebase.auth) ? window.firebase.auth() : null; }
    catch (e) { return null; }
  }

  function favorites() {
    try { return (window.SMD_FAV && window.SMD_FAV.get) ? (window.SMD_FAV.get() || []) : []; }
    catch (e) { return []; }
  }

  function recents() {
    try { return (window.SMD_RECENT && window.SMD_RECENT.get) ? (window.SMD_RECENT.get() || []) : []; }
    catch (e) { return []; }
  }

  // ---- Shared-unit (group mode) live cache ----------------------------------
  // Subscribe to ALL the doctor's shared units and their patients/tasks, so the
  // watch mirrors "ICU and my ward" — not just the one open unit. Reads only the
  // PUBLIC SMD_ICU_GROUPS API (never icu.js internals). Re-publishes (debounced)
  // on any snapshot change.
  var _grp = { groups: [], patients: {}, tasks: {}, role: {}, meta: {}, subs: [], ptSubs: {} };
  var localSourcesAllowed = true, sourceVersion = 0;
  var owner = null, generation = 0, loaded = false, retryPublish = false;
  function changeOwner(user) {
    var next = user && user.uid || null;
    if (owner === next && next) return;
    generation++;
    _grp.subs.splice(0).forEach(function (off) { try { off(); } catch (e) {} });
    Object.keys(_grp.ptSubs).forEach(teardownGroup);
    _grp.groups = []; _grp.tasks = {}; _grp.patients = {}; _grp.role = {}; _grp.meta = {};
    loaded = false;
    var previous = owner;
    owner = next;
    try {
      previous = previous || localStorage.getItem("smd_watch_owner");
      if (next) localStorage.setItem("smd_watch_owner", next);
      else localStorage.removeItem("smd_watch_owner");
      if (!next || previous !== next) localStorage.removeItem("smd_watch_last_sync");
    } catch (e) {}
    if (!next || (previous && previous !== next)) {
      if (previous) localSourcesAllowed = false;
      var bridge = plugin();
      if (bridge && bridge.clear) Promise.resolve(bridge.clear()).catch(function () {});
    }
  }
  function snapshotReady() {
    if (!groupsOn()) return !localSourcesAllowed || !!openState() || !!(window.ICU && ICU.listPatients) || !!(window.GHIS && GHIS.getPatients);
    return loaded && _grp.groups.every(function (g) {
      var slot = _grp.ptSubs[g.id];
      return slot && Array.isArray(_grp.patients[g.id]) &&
        Object.keys(slot.taskOffs).every(function (pid) { return Array.isArray(_grp.tasks[g.id + "/" + pid]); });
    });
  }
  var _grpMax = 6;            // cap live units
  var _grpPtMax = 40;         // cap total patients we hold task listeners for
  function groupsApi() { try { return window.SMD_ICU_GROUPS || null; } catch (e) { return null; } }
  function groupsOn() { var a = groupsApi(); try { return !!(a && a.enabled && a.enabled()); } catch (e) { return !!a; } }

  var _repubT = null;
  function republishSoon() {
    sourceVersion++;
    if (_repubT) return;
    _repubT = setTimeout(function () { _repubT = null; autoPublish(); }, 400);
  }

  function startGroupSync() {
    var api = groupsApi();
    if (!api || !api.subscribeGroups || !groupsOn()) return;
    if (_grp.subs.length) return;                 // idempotent — subscribe once
    // subscribeGroups bails (empty, no listener, no retry) if there's no uid yet,
    // so only subscribe once Firebase auth has resolved a currentUser. start()
    // calls this again on every auth-state change, so it self-heals post-login.
    try { if (!(auth() && auth().currentUser)) return; } catch (e) { return; }
    // one groups listener; (re)build per-group patient + task listeners on change
    var epoch = generation;
    _grp.subs.push(api.subscribeGroups(function (groups) {
      if (epoch !== generation || !Array.isArray(groups)) return;
      loaded = true;
      _grp.groups = (groups || []).slice(0, _grpMax);
      _grp.role = {};
      _grp.meta = {};
      _grp.groups.forEach(function (g) {
        _grp.role[g.id] = g.myRole || null;
        _grp.meta[g.id] = { name: g.name || "", kind: g.kind || "" };
      });
      rebuildGroupPatientSubs();
      republishSoon();
    }, function () {
      if (epoch !== generation) return;
      loaded = false;
      republishSoon();
    }));
  }

  function rebuildGroupPatientSubs() {
    var api = groupsApi(); if (!api) return;
    var wanted = {};
    _grp.groups.forEach(function (g) {
      wanted[g.id] = 1;
      if (!_grp.ptSubs[g.id]) {
        var slot = _grp.ptSubs[g.id] = { patientsOff: null, taskOffs: {} };
        _grp.ptSubs[g.id].patientsOff = api.subscribePatients(g.id, function (pts) {
          if (slot !== _grp.ptSubs[g.id] || !Array.isArray(pts)) return;
          _grp.patients[g.id] = pts;
          syncTaskSubs(g.id, pts || []);
          republishSoon();
        }, function () {
          if (slot !== _grp.ptSubs[g.id]) return;
          delete _grp.patients[g.id];
          republishSoon();
        });
      }
    });
    // tear down units we've left
    Object.keys(_grp.ptSubs).forEach(function (gid) {
      if (!wanted[gid]) { teardownGroup(gid); }
    });
  }

  function syncTaskSubs(gid, pts) {
    var api = groupsApi(); if (!api || !api.subscribeTasks) return;
    var slot = _grp.ptSubs[gid]; if (!slot) return;
    var want = {};
    var total = 0; Object.keys(_grp.ptSubs).forEach(function (k) { total += Object.keys(_grp.ptSubs[k].taskOffs).length; });
    pts.forEach(function (p) {
      if (!p || !p.id) return;
      want[p.id] = 1;
      if (!slot.taskOffs[p.id] && total < _grpPtMax) {
        total++;
        slot.taskOffs[p.id] = api.subscribeTasks(gid, p.id, function (tasks) {
          if (slot !== _grp.ptSubs[gid] || !Array.isArray(tasks) || !(_grp.patients[gid] || []).some(function (pt) { return pt.id === p.id; })) return;
          _grp.tasks[gid + "/" + p.id] = tasks;
          republishSoon();
        }, function () {
          if (slot !== _grp.ptSubs[gid]) return;
          delete _grp.tasks[gid + "/" + p.id];
          republishSoon();
        });
      }
    });
    Object.keys(slot.taskOffs).forEach(function (pid) {
      if (!want[pid]) { try { slot.taskOffs[pid](); } catch (e) {} delete slot.taskOffs[pid]; delete _grp.tasks[gid + "/" + pid]; }
    });
  }

  function teardownGroup(gid) {
    var slot = _grp.ptSubs[gid]; if (!slot) return;
    try { slot.patientsOff && slot.patientsOff(); } catch (e) {}
    Object.keys(slot.taskOffs).forEach(function (pid) { try { slot.taskOffs[pid](); } catch (e) {} delete _grp.tasks[gid + "/" + pid]; });
    delete _grp.ptSubs[gid]; delete _grp.patients[gid];
  }

  // Latest vitals snapshot for a patient-glance tile grid. state.vitals is a
  // time-series array; take the most recent by ts (fallback last). Returns the
  // classic four tiles (HR / BP / SpO2 / Temp), omitting absent values, with a
  // simple abnormal flag for coloring. null when no vitals are recorded.
  function vitalsFrom(st) {
    try {
      var arr = (st && st.vitals) || [];
      if (!arr.length) return null;
      var lv = arr[0];
      for (var i = 1; i < arr.length; i++) { if ((arr[i].ts || 0) >= (lv.ts || 0)) lv = arr[i]; }
      var out = [];
      function num(x) { return (typeof x === "number" && isFinite(x)); }
      if (num(lv.hr)) out.push({ id: "HR", value: String(Math.round(lv.hr)), abnormal: lv.hr < 50 || lv.hr > 110 });
      if (num(lv.sbp)) out.push({ id: "BP", value: Math.round(lv.sbp) + (num(lv.dbp) ? "/" + Math.round(lv.dbp) : ""), abnormal: lv.sbp < 100 || lv.sbp > 180 });
      if (num(lv.spo2)) out.push({ id: "SpO2", value: String(Math.round(lv.spo2)), abnormal: lv.spo2 < 93 });
      if (num(lv.temp)) out.push({ id: "Temp", value: (Math.round(lv.temp * 10) / 10).toFixed(1), abnormal: lv.temp < 36 || lv.temp > 38 });
      return out.length ? out : null;
    } catch (e) { return null; }
  }

  // The currently-open ICU patient (the one the clinician is actively viewing).
  // Available even when nothing is saved to the roster and the GHIS cache is
  // empty — which is the common case — so it's the PRIMARY watchlist source.
  function openState() {
    if (!localSourcesAllowed) return null;
    try { return (window.ICU && ICU.state) ? ICU.state() : null; } catch (e) { return null; }
  }
  function news2Of(st) {
    var scores = (st && st.scores) || [];
    for (var i = 0; i < scores.length; i++) {
      if (scores[i] && scores[i].id === "news2" && scores[i].value != null) return Math.round(scores[i].value);
    }
    return null;
  }

  // Patient watchlist for the watch's "My patients". Sources, deduped by source ID:
  //   1. the OPEN ICU patient (ICU.state()) — live scores/vitals,
  //   2. the saved ICU roster (ICU.listPatients()) — NEWS2 + vitals,
  //   3. GHIS worklist fallback (demographics/bed only).
  // All reads are synchronous, in-memory, side-effect-free. Capped for the WC payload.
  function watchlist() {
    var out = [], seen = {};
    function push(e) {
      if (!e || !e.id) return;
      var k = JSON.stringify([e.unitKind || "local", e.id]);
      if (seen[k]) return; seen[k] = 1; out.push(e);
    }
    // 1. Open patient
    try {
      var st = openState(), pt = st && st.patient;
      if (pt && pt.name) {
        push({
          id: String(pt.mrn || pt.name || "current"),
          name: String(pt.name),
          bed: String(pt.bed || ""),
          news2: news2Of(st),
          flag: String(pt.diagnosis || "") || null,
          updatedAt: resultTime({ ts: st.meta && st.meta.savedAt }),
          vitals: vitalsFrom(st)
        });
      }
    } catch (e) {}
    // 1b. Shared-unit patients (group mode) — ALL the doctor's units.
    try {
      Object.keys(_grp.patients).forEach(function (gid) {
        var m = _grp.meta[gid] || {};
        var kind = m.kind || "";
        var unitName = m.name || (kind === "ward" ? "Ward" : "ICU");
        (_grp.patients[gid] || []).forEach(function (p) {
          if (!p) return;
          var st2 = p.state || {};
          push({
            id: String(gid + ":" + (p.id || "")),
            name: String(p.name || (st2.patient && st2.patient.name) || "Patient"),
            bed: String(p.bed || (st2.patient && st2.patient.bed) || ""),
            news2: news2Of(st2),
            flag: String(p.dx || (st2.patient && st2.patient.diagnosis) || "") || null,
            updatedAt: resultTime({ ts: p.savedAt }),
            vitals: vitalsFrom(st2),
            unit: unitName,
            unitKind: kind || null
          });
        });
      });
    } catch (e) {}
    // 2. Saved ICU roster
    try {
      if (localSourcesAllowed && window.ICU && ICU.listPatients) {
        (ICU.listPatients() || []).forEach(function (e) {
          if (!e) return;
          var st2 = e.state || {}, pt2 = st2.patient || {};
          push({
            id: String(e.id || pt2.mrn || e.name || ""),
            name: String(e.name || pt2.name || "Patient"),
            bed: String(e.bed || pt2.bed || ""),
            news2: news2Of(st2),
            flag: String(e.dx || pt2.diagnosis || "") || null,
            updatedAt: resultTime({ ts: e.savedAt }),
            vitals: vitalsFrom(st2)
          });
        });
      }
    } catch (e) {}
    // 3. GHIS worklist fallback (only if we still have nothing)
    try {
      if (localSourcesAllowed && !out.length && window.GHIS && GHIS.getPatients) {
        (GHIS.getPatients() || []).forEach(function (p) {
          if (!p) return;
          push({
            id: String(p.patientId || p.episodeId || ""),
            name: String(p.patientFirstName || "Patient"),
            bed: String(p.bedName || ""),
            news2: null,
            flag: String(p.deptDescription || "") || null
          });
        });
      }
    } catch (e) {}
    return out.slice(0, 30);
  }

  // Critical alerts for the watch's "Critical labs". The OPEN ICU patient's live
  // alert list (ICU.state().alerts) carries the crit/warn flags (e.g. K⁺ >6.5 →
  // "Critical hyperkalaemia"). severity "crit"/"warn" → the watch's
  // "critical"/"warning". Roster patients' saved alerts are stripped, so only the
  // open patient's criticals are relayed today.
  // Map an alert's title/msg → an ICU labs.trends key so the watch detail can show
  // a recent trend. First match wins; null when unmappable.
  function analyteKeyFor(text) {
    var t = String(text || "").toLowerCase();
    if (/hyperkal|hypokal|potassium|\bk[\s⁺+]/.test(t)) return "k";
    if (/hypernatr|hyponatr|sodium|\bna[\s⁺+]/.test(t)) return "na";
    if (/gluc|glyca?emi|\bbsl\b|\brbs\b/.test(t)) return "glu";
    if (/creatin|\baki\b|\bckd\b/.test(t)) return "creat";
    if (/bicarb|hco3|acidos|alkalos/.test(t)) return "hco3";
    if (/calc|\bca[\s²⁺+]/.test(t)) return "ca";
    if (/magnes|\bmg[\s²⁺+]/.test(t)) return "mg";
    if (/phosph|\bpo4\b/.test(t)) return "po4";
    if (/chlorid|\bcl[\s⁻-]/.test(t)) return "cl";
    if (/h(a)?emoglob|an(a)?emi|\bhb\b/.test(t)) return "hb";
    if (/platelet|thrombocyt|\bplt\b/.test(t)) return "plt";
    if (/leu?k(o|a)?cyt|\bwbc\b|neutrop/.test(t)) return "wbc";
    if (/\binr\b|coagulop/.test(t)) return "inr";
    if (/album/.test(t)) return "alb";
    return null;
  }
  function trendFor(st, key) {
    try {
      if (!key || !st || !st.labs || !st.labs.trends) return null;
      var vals = [];
      st.labs.trends.forEach(function (r) { if (r && typeof r[key] === "number" && isFinite(r[key])) vals.push(r[key]); });
      if (vals.length < 2) return null;
      return vals.slice(-8);   // last 8 readings, oldest→newest
    } catch (e) { return null; }
  }

  function resultTime(a) {
    var raw = a.collectedAt || a.reportedAt || a.ts;
    var ms = typeof raw === "number" ? (raw < 1e11 ? raw * 1000 : raw) :
      typeof raw === "string" && /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(raw) ? Date.parse(raw) : NaN;
    return ms > 0 && ms <= Date.now() ? Math.floor(ms / 1000) : null;
  }

  async function criticals() {
    var rows = [], seen = {};
    function collect(st, pt, gid, pid) {
      if (!st || !pt || !Array.isArray(st.alerts)) return;
      st.alerts.forEach(function (a) {
        if (!a || (a.severity !== "crit" && a.severity !== "warn")) return;
        var result = a.resultId || a.observationId, ts = resultTime(a);
        var verified = !!(gid && pid && typeof result === "string" && result.trim());
        var label = [pt.bed ? "Bed " + pt.bed : null, pt.name].filter(Boolean).join(" · ");
        var identity = JSON.stringify([owner, gid, pid || pt.mrn || label, result, a.revision, ts, a.title, a.msg, a.value, a.units]);
        if (seen[identity]) return;
        seen[identity] = true;
        var key = analyteKeyFor(a.title);
        var value = a.value != null ? String(a.value) : String(a.msg || "");
        rows.push({ identity: identity, verified: verified, alert: {
          analyte: String(a.title || "Alert"), value: value, units: a.value != null ? a.units || null : null,
          patientLabel: label || null, severity: a.severity === "crit" ? "critical" : "warning",
          ts: ts, trend: trendFor(st, key), groupId: verified ? gid : null, patientId: verified ? pid : null
        } });
      });
    }
    var st = openState();
    if (st) collect(st, st.patient, null, null);
    Object.keys(_grp.patients).forEach(function (gid) {
      _grp.patients[gid].forEach(function (pt) { collect(pt.state, pt, gid, pt.id); });
    });
    rows.sort(function (a, b) { return Number(b.alert.severity === "critical") - Number(a.alert.severity === "critical"); });
    return Promise.all(rows.slice(0, 20).map(async function (row) {
      var bytes = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(row.identity));
      row.alert.id = (row.verified ? "icu-result-" : "icu-review-") + Array.from(new Uint8Array(bytes), function (v) {
        return ("0" + v.toString(16)).slice(-2);
      }).join("");
      return row.alert;
    }));
  }

  // Flatten every shared unit's tasks into the relay shape. assignedTo carries
  // the executor uid; role gates visibility on the watch. id IS the raw Firestore
  // task id (globally unique) so the watch can write status back with it.
  function tasks() {
    var out = [];
    try {
      Object.keys(_grp.patients).forEach(function (gid) {
        var pts = _grp.patients[gid] || [];
        var byId = {}; pts.forEach(function (p) { if (p && p.id) byId[p.id] = p; });
        Object.keys(_grp.tasks).forEach(function (key) {
          if (key.indexOf(gid + "/") !== 0) return;
          var pid = key.slice((gid + "/").length), p = byId[pid] || {};
          var label = [p.bed ? ("Bed " + p.bed) : null, p.name].filter(Boolean).join(" · ");
          (_grp.tasks[key] || []).forEach(function (t) {
            if (!t || !t.id) return;
            var instructor = ["head", "professor", "assistant", "senior_resident"].indexOf(_grp.role[gid]) >= 0;
            if (!instructor && t.assignedTo && t.assignedTo !== owner) return;
            out.push({
              id: String(t.id),
              groupId: String(gid), patientId: String(pid),
              patientLabel: label || null,
              text: String(t.text || ""), priority: String(t.priority || "moderate"),
              status: String(t.status || "pending"),
              assignedByName: t.assignedByName || null, assignedToUid: t.assignedTo || null,
              dueAt: (typeof t.dueAt === "number" ? Math.floor(t.dueAt / 1000) : null),
              ts: (typeof t.ts === "number" ? Math.floor(t.ts / 1000) : null)
            });
          });
        });
      });
    } catch (e) {}
    return out.slice(0, 100);
  }
  // The doctor's most-senior role across their units (watch-side visibility gate;
  // instruct roles see all unit tasks).
  function roleForRelay() {
    try {
      var order = ["head", "professor", "assistant", "senior_resident", "junior_resident", "intern"];
      var best = null, bestRank = 99;
      Object.keys(_grp.role).forEach(function (gid) {
        var idx = order.indexOf(_grp.role[gid]);
        if (idx >= 0 && idx < bestRank) { bestRank = idx; best = _grp.role[gid]; }
      });
      return best;
    } catch (e) { return null; }
  }

  // Calculators the doctor starred on the phone (localStorage) → relayed as
  // {id,title,category,inputs,computeSrc}. The watch renders the inputs and has
  // the PHONE compute the result (watchOS has no JS engine). Types are coerced so
  // the Swift CalcField decodes cleanly (step/min/def as numbers).
  function calcFavIds() {
    try { var a = JSON.parse(localStorage.getItem("smd_watch_calc_favs") || "[]"); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function calcDefs() {
    var out = [];
    try {
      var mc = window.MEDCALC; if (!mc || !mc._calcs) return out;
      var favs = calcFavIds(); if (!favs.length) return out;
      var byId = {}, seen = {}; mc._calcs.forEach(function (c) { if (c && c.id) byId[c.id] = c; });
      favs.forEach(function (id) {
        var c = (mc.get ? mc.get(id) : null) || byId[id];
        if (!c || typeof c.compute !== "function" || seen[c.id]) return;
        seen[c.id] = 1;
        var inputs = (c.inputs || []).map(function (f) {
          var o = { id: String(f.id), label: String(f.label || f.id), type: String(f.type || "number") };
          if (f.unit != null) o.unit = String(f.unit);
          if (f.step != null && !isNaN(parseFloat(f.step))) o.step = parseFloat(f.step);
          if (f.min != null && !isNaN(parseFloat(f.min))) o.min = parseFloat(f.min);
          if (f.def != null && !isNaN(parseFloat(f.def))) o.def = parseFloat(f.def);
          if (Array.isArray(f.opts)) o.opts = f.opts.map(function (op) { return { v: String(op.v), t: String(op.t) }; });
          return o;
        });
        out.push({ id: String(c.id), title: String(c.title || c.id), category: String(c.cat || ""),
                   inputs: inputs, computeSrc: String(c.compute.toString()) });
      });
    } catch (e) {}
    return out.slice(0, 40);
  }

  // Ward Sync census. patientCount is the deduped watchlist size (so the open
  // patient counts even with an empty roster/GHIS cache). No true bed denominator
  // or task count exists client-side, so we don't invent them.
  function census(wl, crit, tk) {
    try {
      var patientCount = (wl && wl.length) || 0;
      // Highest-acuity watchlist entry → the ICU tile's NEWS2 hero (icon + number + colour).
      var topWl = null;
      (wl || []).forEach(function (e) {
        if (!e) return;
        var n = (typeof e.news2 === "number") ? e.news2 : -1;
        if (!topWl || n > topWl._n) topWl = { _n: n, name: e.name, bed: e.bed };
      });
      // Rounds checklist progress for the currently-open patient (real; {0,0} when none open).
      var rp = { done: 0, total: 0 };
      try {
        if (localSourcesAllowed && window.ICU && ICU.roundsProgress && ICU.state && ICU.state() && ICU.state().patient) rp = ICU.roundsProgress();
      } catch (e) {}
      var occupied = 0;
      if (localSourcesAllowed && window.GHIS && GHIS.getPatients) {
        occupied = (GHIS.getPatients() || []).filter(function (p) { return p && /occupied/i.test(String(p.queueStatus || "")); }).length;
      }
      var critList = (crit || []).filter(function (c) { return c && c.severity === "critical"; });
      var critCount = critList.length, taskCount = (tk && tk.length) || 0;

      var ward = "";
      try { if (localSourcesAllowed && window.ICU && ICU.currentUnitLabel) ward = ICU.currentUnitLabel() || ""; } catch (e) {}
      var top = null;
      if (critList.length) {
        var c0 = critList[0];
        top = [c0.analyte, [c0.value, c0.units].filter(Boolean).join(" "), c0.patientLabel].filter(Boolean).join(" · ") || null;
      }
      // Emit the COMPLETE GlanceState shape — the widget/watch decode it strictly (Swift Codable), so
      // every non-optional key (criticalCount, tasksDue, rounds*, census*, onCall, updatedAt) MUST be
      // present or the decode fails and the tile shows an empty snapshot.
      return {
        criticalCount: critCount,
        topCritical: top,
        patientCount: patientCount || 0,
        tasksDue: taskCount,
        roundsDone: rp.done,
        roundsTotal: rp.total,
        censusOccupied: occupied || patientCount || 0,
        censusTotal: patientCount || 0,
        onCall: false,
        ward: ward,
        watchlistTop: topWl ? [topWl.bed ? "Bed " + topWl.bed : null, topWl.name].filter(Boolean).join(" · ") : null,
        watchlistNews: (topWl && topWl._n >= 0) ? topWl._n : null,
        updatedAt: Math.floor(Date.now() / 1000)
      };
    } catch (e) { return null; }
  }

  // Automatic sync is on unless the user turned it off in Settings → Apple Watch.
  function autoSyncOn() {
    try { return localStorage.getItem("smd_watch_autosync") !== "0"; } catch (e) { return true; }
  }
  function lowPower() {
    try { return localStorage.getItem("smd_watch_lowpower") === "1"; } catch (e) { return false; }
  }
  function lastSyncMs() {
    try { return parseInt(localStorage.getItem("smd_watch_last_sync") || "0", 10) || 0; } catch (e) { return 0; }
  }
  function markSynced() {
    try { localStorage.setItem("smd_watch_last_sync", String(Date.now())); } catch (e) {}
  }
  // Notification-tier preferences (relayed to the watch; Settings → Apple Watch).
  function notifPrefs() {
    function on(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v === "1"; } catch (e) { return d; } }
    return { critical: on("smd_watch_notif_critical", true), warning: on("smd_watch_notif_warning", true), info: on("smd_watch_notif_info", false) };
  }

  var publishing = false;
  async function publish() {
    if (publishing) {
      retryPublish = true;
      return false;
    }
    var p = plugin(); var a = auth();
    if (!p) return false;
    if (!a) return false;
    var u = a.currentUser;
    if (!u) { try { await p.clear(); } catch (e) {} return false; }
    if (u.uid !== owner) return false;
    var epoch = generation;
    publishing = true;
    try {
      var res = await u.getIdTokenResult();
      var payload = {
        uid: u.uid,
        idToken: res.token,
        expiresAt: Math.floor(new Date(res.expirationTime).getTime() / 1000),
        favorites: favorites(),
        recents: recents(),
        notifPrefs: notifPrefs(),
        accessoryFlags: window.SMD_ACC_FLAGS ? window.SMD_ACC_FLAGS.all() : {},
        codeKinds: ["recognised"] // new Code Blue event kinds this phone can read
      };
      var version = sourceVersion;
      var privateMode = localStorage.getItem("smd_watch_private") === "1";
      var ready = !privateMode && snapshotReady();
      var wl = ready ? watchlist() : [], tk = ready ? tasks() : [], crit = ready ? await criticals() : [];
      if (version !== sourceVersion || privateMode !== (localStorage.getItem("smd_watch_private") === "1")) {
        retryPublish = true;
        return false;
      }
      payload.snapshotReady = ready || privateMode;
      payload.privateMode = privateMode;
      payload.homeTool = localStorage.getItem("smd_watch_home") || "calculators";
      if (ready || privateMode) {
        payload.watchlist = privateMode ? [] : wl;
        payload.criticals = privateMode ? [] : crit;
        payload.tasks = privateMode ? [] : tk;
        payload.glance = census(payload.watchlist, payload.criticals, payload.tasks);
        if (privateMode && payload.glance) {
          payload.glance.ward = ""; payload.glance.censusOccupied = 0;
          payload.glance.roundsDone = 0; payload.glance.roundsTotal = 0;
        }
      }
      payload.role = privateMode ? "" : roleForRelay() || "";
      payload.calcDefs = calcDefs();
      if (privateMode || !localSourcesAllowed) payload.recents = [];
      // W2: doctor's name for the watch home header (below the StewardMD wordmark).
      // NOTE: don't send HOSPITAL.current() — that's the antibiogram data source (e.g. "ICMR"),
      // not the doctor's hospital, so it would mislabel the watch. Name only.
      try { var dn = (u.displayName || "").trim(); if (dn) payload.doctorName = dn; } catch (e) {}
      if (generation !== epoch || !a.currentUser || a.currentUser.uid !== u.uid) return false;
      await p.publish(payload);
      if (generation !== epoch) return false;
      if (payload.snapshotReady) markSynced();
      return true;
    } catch (e) {
      // Never surface — the watch degrades to cached/offline on a stale token.
      return false;
    } finally {
      publishing = false;
      if (retryPublish) { retryPublish = false; republishSoon(); }
    }
  }

  // Manual sync from the Settings → Apple Watch page always runs (ignores the
  // auto-sync toggle). Returns a promise resolving to whether it succeeded.
  window.SMD_APPLE_WATCH_SYNC = function () { return publish(); };

  // The signed-in doctor's most-senior clinical role across their units, for role-aware UI
  // (e.g. Notification preferences locks task / critical-value alerts ON for JR/interns).
  // Reuses roleForRelay() over the live ICU-group subscription; null when the user is in no
  // unit yet (unrestricted). isRestricted() = a junior resident or intern anywhere.
  /* ADD to window.SMD_ROLE - never replace it. role-features.js owns that object (current, labelOf,
   * allows, isVerified, lockReason ...) and loads BEFORE this file. This used to assign a fresh
   * object, so on every phone - this code is native-only, which is why a browser never showed it -
   * the whole role API vanished. Profile then threw "SMD_ROLE.labelOf is not a function" before its
   * sheet opened, and the sidebar's try/catch swallowed it: the owner's "Profile not opening after
   * repeated clicks", and every role-based lock silently gone with it. */
  var _role = window.SMD_ROLE || (window.SMD_ROLE = {});
  _role.seniorMost = function () { return roleForRelay(); };
  _role.isRestricted = function () { var r = roleForRelay(); return r === "junior_resident" || r === "intern"; };

  window.SMD_CLINIX_WATCH = {
    publishPulse: function (pulseData) {
      try {
        var p = plugin();
        if (p && p.publishPulse) return p.publishPulse(pulseData);
        if (p && p.sendMessage) return p.sendMessage({ type: "clinix_pulse", pulse: pulseData });
        return Promise.resolve({ ok: true, simulated: true, pulse: pulseData });
      } catch (e) {
        return Promise.resolve({ ok: false, error: e.message });
      }
    },
    publishOSCE: function (osceData) {
      try {
        var p = plugin();
        if (p && p.publishOSCE) return p.publishOSCE(osceData);
        if (p && p.sendMessage) return p.sendMessage({ type: "clinix_osce", osce: osceData });
        return Promise.resolve({ ok: true, simulated: true, osce: osceData });
      } catch (e) {
        return Promise.resolve({ ok: false, error: e.message });
      }
    }
  };
  // Auto-triggered sync respects the toggle and battery-optimization throttle
  // (min 2h between background syncs when low-power is on).
  window.SMD_WATCH_CHART = function () {
    var api = groupsApi(), open;
    try { open = api && api.currentOpenPatient && api.currentOpenPatient(); } catch (e) { return {}; }
    if (!open || !owner || !open.gid || !open.pid || !loaded) return {};
    var match = (_grp.patients[open.gid] || []).filter(function (p) { return p.id === open.pid; });
    if (match.length !== 1 || !match[0].name) return {};
    var pt = match[0];
    return { uid: owner, gid: open.gid, pid: open.pid,
      chartLabel: [pt.bed ? "Bed " + pt.bed : "", pt.name].filter(Boolean).join(" · ") };
  };
  function autoPublish() {
    if (!autoSyncOn()) return;
    if (lowPower() && (Date.now() - lastSyncMs()) < 2 * 60 * 60 * 1000) return;
    publish();
  }

  // Defer heavy Firestore work past the initial hot path so attaching the shared-unit
  // collectionGroup Listen channel doesn't contend with a first MaiK/scan/AI call on the single JS
  // thread (the account-agnostic slowness — a signed-in session's Firestore sync starves the AI
  // request; guest has none). startGroupSync is idempotent + re-armed on auth-change and a 50-min
  // interval, so a few seconds' delay is harmless to ward/watch sync.
  function deferIdle(fn) {
    try { if (window.requestIdleCallback) { window.requestIdleCallback(fn, { timeout: 6000 }); return; } } catch (e) {}
    setTimeout(fn, 4000);
  }
  function start() {
    var a = auth();
    // Attach the shared-unit sync on auth-state change too: subscribeGroups needs a
    // resolved currentUser, which isn't ready at boot. startGroupSync() is idempotent,
    // so firing it here (login) + below (in case auth already resolved) is safe.
    if (a && a.onAuthStateChanged) { a.onAuthStateChanged(function (user) { changeOwner(user); deferIdle(function () { startGroupSync(); autoPublish(); }); }); }
    else { setTimeout(start, 1500); return; }        // Firebase not booted yet — retry

    // Live shared-unit sync (ICU + ward) — publishes on any snapshot change. Deferred to idle so the
    // collectionGroup listener attaches after the app is interactive, not during the first AI/scan.
    deferIdle(startGroupSync);

    // Refresh well before the ~1h ID-token expiry.
    setInterval(autoPublish, 50 * 60 * 1000);

    // Republish when the recent-cases list changes (recent.js exposes onChange).
    try { if (window.SMD_RECENT && window.SMD_RECENT.onChange) window.SMD_RECENT.onChange(autoPublish); }
    catch (e) {}

    // Republish when the app returns to the foreground (token may be near expiry).
    document.addEventListener("visibilitychange", function () { if (!document.hidden) autoPublish(); });

    // The watch can ask for a fresh token (plugin re-emits the WC request) —
    // always honor a token request even if auto-sync is off.
    var p = plugin();
    try { if (p && p.addListener) p.addListener("tokenRequested", function () { if (autoSyncOn()) publish(); }); }
    catch (e) {}

    async function replay(kind, action) {
      var account = auth(), user = account && account.currentUser;
      if (!user || !action || action.uid !== user.uid || !action.operationId) return;
      var body = { gid: action.groupId, pid: action.patientId, operationId: action.operationId };
      if (!body.gid || !body.pid) return;
      if (kind === "task") {
        if (!action.taskId || !action.status) return;
        body.taskId = action.taskId; body.status = action.status;
      } else {
        if (!/^icu-result-[a-f0-9]{64}$/.test(action.labId)) return;
        body.title = action.title; body.detail = action.labId;
      }
      try {
        var token = await user.getIdToken();
        if (account.currentUser !== user || !token) return;
        var response = await fetch((window.SMD_API_BASE || "") + "/api/watch/" + kind, {
          method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });
        if (response.ok && account.currentUser === user) republishSoon();
      } catch (e) {
        // The watch retains unconfirmed actions for retry.
      }
    }
    if (p && p.addListener) {
      p.addListener("taskStatus", function (a) { return replay("task", a); });
      p.addListener("labAck", function (a) { return replay("timeline", a); });
      // Notes spoken on the Watch and one duty's own numbers (accessory-shell.js, shift-tools.js). Both stay on this phone.
      p.addListener("watchShift", function (m) {
        var A = window.SMD_ACC; if (!A || !m) return;
        if (m.what === "note" && A.flag("smd_watch_shift")) A.load("notes").then(function () { return window.SHIFT_TOOLS.noteIn(m); }).then(function (kept) { if (kept && p.watchShiftKept) p.watchShiftKept({ id: m.id }); }, function () {});
        if (m.what === "duty" && A.flag("smd_duty_wrapped")) { try { localStorage.setItem("smd_duty_last", JSON.stringify({ start: m.start, end: m.end, steps: m.steps, floors: m.floors, maxHr: m.maxHr })); if (p.watchShiftKept) p.watchShiftKept({ id: m.id }); } catch (e) {} }
      });
    }

    // Code Blue alert banner — appears center-screen when a code is started on the
    // watch: a blue StewardMD badge flips in with a blinking "CODE BLUE". Tap the
    // badge to open the Command Center; tap the backdrop to dismiss (the code keeps
    // running). Driven by the plugin's `codeBlueActive` event (native + watch only).
    try {
      var cbShownForCode = false;   // shown once per code — don't nag after dismiss
      function cbEnsure() {
        if (document.getElementById("cbAlert")) return;
        var css = document.createElement("style");
        css.textContent =
          "#cbAlert{position:fixed;inset:0;z-index:10000;display:none;align-items:center;justify-content:center;" +
          "background:rgba(2,6,23,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}" +
          "#cbAlert.show{display:flex}" +
          "#cbAlert .cbc{cursor:pointer;text-align:center;padding:30px 38px;border-radius:22px;" +
          "background:linear-gradient(160deg,#0b3a8f,#1e40af 58%,#2563eb);" +
          "box-shadow:0 18px 50px rgba(37,99,235,.55),inset 0 0 0 1px rgba(255,255,255,.12);" +
          "animation:cbFlip .7s cubic-bezier(.2,.7,.2,1) both,cbPulse 1.6s ease-in-out .7s infinite;transform-style:preserve-3d}" +
          "#cbAlert .cbmark{width:56px;height:56px;margin:0 auto 8px;background:#fff;" +
          "-webkit-mask:url(/logo.png) center/contain no-repeat;mask:url(/logo.png) center/contain no-repeat}" +
          "#cbAlert .cbl{font:800 30px system-ui,-apple-system,sans-serif;color:#fff;letter-spacing:.5px}" +
          "#cbAlert .cbl span{color:#93c5fd}" +
          "#cbAlert .cbf{margin-top:10px;font:900 42px system-ui,-apple-system,sans-serif;letter-spacing:3px;color:#fff;" +
          "text-shadow:0 0 18px rgba(147,197,253,.9);animation:cbBlink 1s steps(1,end) infinite}" +
          "#cbAlert .cbh{margin-top:12px;font:600 14px system-ui;color:#dbeafe;opacity:.9}" +
          "@keyframes cbFlip{0%{transform:rotateY(90deg) scale(.82);opacity:0}100%{transform:rotateY(0) scale(1);opacity:1}}" +
          "@keyframes cbPulse{0%,100%{box-shadow:0 18px 50px rgba(37,99,235,.45),inset 0 0 0 1px rgba(255,255,255,.12)}" +
          "50%{box-shadow:0 18px 72px rgba(59,130,246,.9),inset 0 0 0 1px rgba(255,255,255,.22)}}" +
          "@keyframes cbBlink{0%,49%{opacity:1}50%,100%{opacity:.25}}";
        document.head.appendChild(css);
        var el = document.createElement("div");
        el.id = "cbAlert"; el.setAttribute("role", "alertdialog");
        el.setAttribute("aria-label", "Code Blue active: tap to open the Command Center");
        el.innerHTML = '<div class="cbc"><div class="cbmark"></div><div class="cbl">Steward<span>MD</span></div>' +
          '<div class="cbf">CODE BLUE</div><div class="cbh">Tap to join the code</div></div>';
        el.addEventListener("click", function (e) {
          if (e.target.closest(".cbc")) {
            try {
              if (window.CodeBlueLive && window.CodeBlueLive.open) window.CodeBlueLive.open({ join: true });
              else if (p && p.openCodeBlue) p.openCodeBlue(window.SMD_WATCH_CHART()).catch(function () {});
            } catch (err) { if (p && p.openCodeBlue) p.openCodeBlue(window.SMD_WATCH_CHART()).catch(function () {}); }
          }
          el.classList.remove("show");   // tapping the card (opened) or the backdrop (dismiss) both hide it
        });
        document.body.appendChild(el);
      }
      function cbShow() { cbEnsure(); var el = document.getElementById("cbAlert"); if (el) el.classList.add("show"); }
      function cbHide() { var el = document.getElementById("cbAlert"); if (el) el.classList.remove("show"); }
      if (p && p.addListener) p.addListener("codeBlueActive", function (ev) {
        var running = !!(ev && ev.running);
        if (running) { if (!cbShownForCode) { cbShownForCode = true; cbShow(); } }
        else { cbShownForCode = false; cbHide(); }
      });

      // The export must still match the chart confirmed in Command Center.
      if (p && p.addListener) p.addListener("codeBlueExport", function (ev) {
        try {
          var v2 = (ev && (ev.payload || ev.json)) || null;
          if (v2 && window.CodeBlueSheet && window.CodeBlueSheet.open) {
            try { window.CodeBlueSheet.open(v2); } catch (e2) {}
          }
        } catch (e3) {}
        var target = window.SMD_WATCH_CHART();
        var api = groupsApi();
        if (!ev || !ev.detail || !ev.gid || !ev.pid || !ev.uid || !auth() || !auth().currentUser ||
            ev.uid !== auth().currentUser.uid || ev.uid !== target.uid || ev.gid !== target.gid ||
            ev.pid !== target.pid || ev.chartLabel !== target.chartLabel || !api || !api.addTimelineEvent) {
          if (window.toast) window.toast("Patient changed. Record kept on iPhone.");
          return;
        }
        return api.addTimelineEvent(ev.gid, ev.pid, { type: "codeblue", title: "Code Blue summary", detail: ev.detail })
          .then(function () { if (window.toast) window.toast("Record exported"); },
                function () { if (window.toast) window.toast("Export failed. Record kept on iPhone."); });
      });
    } catch (e) {}

    // Watch → phone: register the watch's APNs token with the backend so the
    // wrist can be pushed directly (platform "watch"; server topic differs).
    try {
      if (p && p.addListener) p.addListener("watchPushToken", function (t) {
        try {
          var tok = t && t.token; if (!tok) return;
          var a2 = auth(), u2 = a2 && a2.currentUser;
          if (!u2 || !u2.getIdToken) return;
          u2.getIdToken().then(function (jwt) {
            var headers = { "Content-Type": "application/json" };
            if (jwt) headers["Authorization"] = "Bearer " + jwt;
            return fetch(((window.SMD_API_BASE || "") + "/api/push/register-native"), {
              method: "POST", headers: headers,
              body: JSON.stringify({ token: tok, platform: "watch" })
            });
          }).catch(function () {});
        } catch (e) {}
      });
    } catch (e) {}

    autoPublish();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
