/* digest.js — Morning rounds (07:30) and night-duty (20:00) local digest builder and scheduler.
 *
 * Flag: smd_digest (digest-flags.js, default OFF). When the flag is off, this module does nothing:
 * no notifications are scheduled, no permissions are asked, and no network calls are made.
 *
 * Content is built ON THE DEVICE from:
 *   - ICU: open patients and pending tasks (icu.js live state / localStorage stores)
 *   - FollowCare: red-flag replies awaiting review (FollowCare._api.episodes)
 *   - PrepNucleus: cards due today (smd_prep_v1 FSRS store) and today's clinical pearl
 *   - Colleagues: handovers waiting acknowledgement (SMD_SHARE.handoversWaiting / /api/kits/msg/list)
 *
 * Privacy invariant: notification title and body contain counts, module names, and a static
 * general clinical pearl ONLY — never patient names, MRNs, bed numbers, phone numbers, or diagnoses.
 * No em-dash or en-dash in any user-facing text. Buildless ES5 IIFE; dual export for Node tests.
 */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  var LS_PREFS = "smd_digest_prefs";
  var DEFAULT_MORNING = "07:30";
  var DEFAULT_EVENING = "20:00";
  // Non-overlapping with native-push.js (1..2147483000), prep-nudges.js (2147483001..2147483060),
  // and prep-native.js (2147483100). Fits inside 32-bit signed Java int (<= 2147483647).
  var NOTIF_IDS = { morning: 2147483201, evening: 2147483202 };
  var SECTION_KEYS = ["icu", "followcare", "prep", "colleagues"];

  // Curated, PHI-free clinical pearls (mirrored from MaiKCompanion.PEARLS, no em/en-dashes).
  var PEARLS = [
    "Auscultate twice, order once.",
    "The best test is the one that changes management.",
    "Treat the patient, not the number.",
    "A good history beats a hundred tests.",
    "Common things are common.",
    "If in doubt, examine again.",
    "Trends tell you more than single values.",
    "Kindness is a clinical skill.",
    "Ask one more question than you think you need.",
    "The chart is not the patient.",
    "Write notes a tired colleague can read at 3 am.",
    "Good handovers are good medicine.",
    "Stay hydrated. You, not just the patient.",
    "Coffee is not a fluid bolus, Doctor.",
    "Rest is part of good care too.",
    "Listen to the patient. They are telling you the diagnosis.",
    "Hoofbeats? Think horses. Then look for zebras.",
    "A normal result is still a result.",
    "Check the dose, then check it again.",
    "Your calm is contagious. Use it."
  ];

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function countInt(n) { var x = parseInt(n, 10); return isFinite(x) && x > 0 ? x : 0; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function stripDashes(s) { return String(s == null ? "" : s).replace(/[\u2013\u2014]/g, "-"); }

  /* ---------------- pure time & timezone scheduling ---------------- */
  function parseTime(str) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(str == null ? "" : str).trim());
    if (!m) return null;
    var h = parseInt(m[1], 10), min = parseInt(m[2], 10);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return { h: h, m: min, hhmm: pad2(h) + ":" + pad2(min) };
  }

  // Resolve JS-style timezone offset (UTC - Local, in minutes) for a given epoch ms.
  // tz may be undefined/null (native local Date), a fixed number (e.g. -330 for IST),
  // or a function(ms) -> offsetMin (for testing DST shifts deterministically).
  function offsetFor(ms, tz) {
    if (typeof tz === "function") return Number(tz(ms)) || 0;
    if (typeof tz === "number" && isFinite(tz)) return tz;
    return new Date(ms).getTimezoneOffset();
  }

  function localParts(ms, tz) {
    if (tz == null) {
      var d = new Date(ms);
      return {
        y: d.getFullYear(), mo: d.getMonth(), day: d.getDate(),
        h: d.getHours(), min: d.getMinutes(), sec: d.getSeconds(), ms: d.getMilliseconds()
      };
    }
    var off = offsetFor(ms, tz);
    var s = new Date(ms - off * 60000);
    return {
      y: s.getUTCFullYear(), mo: s.getUTCMonth(), day: s.getUTCDate(),
      h: s.getUTCHours(), min: s.getUTCMinutes(), sec: s.getUTCSeconds(), ms: s.getUTCMilliseconds()
    };
  }

  function localToEpoch(y, mo, day, h, min, tz, refMs) {
    if (tz == null) return new Date(y, mo, day, h, min, 0, 0).getTime();
    if (typeof tz === "number" && isFinite(tz)) {
      return Date.UTC(y, mo, day, h, min, 0, 0) + tz * 60000;
    }
    // Dynamic tz function: refine offset twice so DST boundaries settle accurately.
    var off1 = offsetFor(refMs != null ? refMs : Date.UTC(y, mo, day, h, min, 0, 0), tz);
    var t = Date.UTC(y, mo, day, h, min, 0, 0) + off1 * 60000;
    var off2 = offsetFor(t, tz);
    if (off2 !== off1) t = Date.UTC(y, mo, day, h, min, 0, 0) + off2 * 60000;
    return t;
  }

  function ymd(ms, tz) {
    var p = localParts(ms, tz);
    return p.y + "-" + pad2(p.mo + 1) + "-" + pad2(p.day);
  }

  // Matches SPECIALTY_CORE.dayNum(ms, tzOffsetMin) so "due today" flips at local midnight.
  function dayNum(ms, tz) {
    var off = offsetFor(ms, tz);
    return Math.floor((ms - off * 60000) / 86400000);
  }

  // Next occurrence of local wall-clock "HH:MM" strictly after nowMs.
  function nextOccurrence(hhmm, nowMs, tz) {
    var parsed = parseTime(hhmm);
    if (!parsed || !isFinite(nowMs)) return null;
    var p = localParts(nowMs, tz);
    var t0 = localToEpoch(p.y, p.mo, p.day, parsed.h, parsed.m, tz, nowMs);
    if (t0 > nowMs) return t0;
    return localToEpoch(p.y, p.mo, p.day + 1, parsed.h, parsed.m, tz, nowMs + 86400000);
  }

  function defaultPrefs() {
    return {
      enabled: false,
      morning: DEFAULT_MORNING,
      evening: DEFAULT_EVENING,
      sections: { icu: true, followcare: true, prep: true, colleagues: true }
    };
  }

  function normalizePrefs(raw) {
    var def = defaultPrefs();
    if (!raw || typeof raw !== "object") return def;
    var m = parseTime(raw.morning), e = parseTime(raw.evening), sec = raw.sections || {};
    return {
      enabled: !!raw.enabled,
      morning: m ? m.hhmm : def.morning,
      evening: e ? e.hhmm : def.evening,
      sections: {
        icu: sec.icu !== false,
        followcare: sec.followcare !== false,
        prep: sec.prep !== false,
        colleagues: sec.colleagues !== false
      }
    };
  }

  function buildSchedule(prefs, nowMs, tz) {
    var p = normalizePrefs(prefs);
    if (!p.enabled) return [];
    var slots = [
      { slot: "morning", id: NOTIF_IDS.morning, hhmm: p.morning, at: nextOccurrence(p.morning, nowMs, tz) },
      { slot: "evening", id: NOTIF_IDS.evening, hhmm: p.evening, at: nextOccurrence(p.evening, nowMs, tz) }
    ].filter(function (s) { return s.at != null; });
    slots.sort(function (a, b) { return a.at - b.at; });
    return slots;
  }

  /* ---------------- pure PHI safety & pearl picker ---------------- */
  var PHI_PATTERNS = [
    /\b(?:MRN|UHID|CRN|IPD|OPD)\s*[:#-]?\s*[A-Za-z0-9-]{3,}/i,
    /\b\d{10,14}\b/,
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
    /\bbed\s*#?\s*\d+[A-Za-z]?\b/i,
    /\b(?:Mr|Mrs|Ms|Smt|Shri)\.?\s+[A-Z][a-z]{1,}/
  ];

  function containsPotentialPhi(text, extraForbidden) {
    var s = String(text || "");
    if (!s) return false;
    for (var i = 0; i < PHI_PATTERNS.length; i++) {
      if (PHI_PATTERNS[i].test(s)) return true;
    }
    if (Array.isArray(extraForbidden)) {
      var low = s.toLowerCase();
      for (var j = 0; j < extraForbidden.length; j++) {
        var tok = String(extraForbidden[j] || "").trim().toLowerCase();
        if (tok.length >= 3 && low.indexOf(tok) >= 0) return true;
      }
    }
    return false;
  }

  function safePearlText(candidate) {
    var s = stripDashes(String(candidate || "").replace(/[\r\n]+/g, " ").trim());
    if (!s || s.length > 160 || containsPotentialPhi(s)) return PEARLS[0];
    return s;
  }

  function todaysPearl(nowMs, tz, pearlsList) {
    var list = (Array.isArray(pearlsList) && pearlsList.length) ? pearlsList : PEARLS;
    var d = dayNum(nowMs, tz);
    var idx = ((d % list.length) + list.length) % list.length;
    return safePearlText(list[idx]);
  }

  /* ---------------- pure on-device data readers ---------------- */
  function safeJson(str) { try { return str ? JSON.parse(str) : null; } catch (e) { return null; } }

  function icuUnitSuffix(unitObj) {
    var u = unitObj && unitObj.unit ? unitObj.unit : unitObj;
    var c = (u && u.cat) || "icu", t = (u && u.type) || "";
    if (c === "icu" && (t === "ICU" || t === "")) return "";
    return ":" + (c + "-" + t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function icuStateHasData(st) {
    if (!st || typeof st !== "object") return false;
    if (st.labs && st.labs.recent && Object.keys(st.labs.recent).length) return true;
    if (Array.isArray(st.vitals) && st.vitals.length) return true;
    if (st.abg && Object.keys(st.abg).filter(function (k) { return k !== "ts"; }).length) return true;
    if (st.ventilator && Object.keys(st.ventilator).length) return true;
    if (Array.isArray(st.imaging) && st.imaging.length) return true;
    if (Array.isArray(st.infusions) && st.infusions.length) return true;
    if (Array.isArray(st.treatment) && st.treatment.length) return true;
    if (Array.isArray(st.findings) && st.findings.length) return true;
    if (st.patient && (st.patient.name || st.patient.diagnosis)) return true;
    return false;
  }

  function countPendingTasksInState(st) {
    if (!st || typeof st !== "object") return 0;
    var n = 0;
    if (Array.isArray(st.tasks)) {
      for (var i = 0; i < st.tasks.length; i++) {
        if (st.tasks[i] && st.tasks[i].status !== "done") n++;
      }
    }
    if (st.rounds && typeof st.rounds === "object") {
      var keys = Object.keys(st.rounds);
      for (var j = 0; j < keys.length; j++) {
        var r = st.rounds[keys[j]];
        if (r && r.done === false) n++;
      }
    }
    return n;
  }

  // Reads icu.js localStorage stores safely without exposing patient names/MRNs/diagnoses.
  function countIcuFromStorage(ls, ownerOverride) {
    if (!ls || typeof ls.getItem !== "function") return { patients: 0, tasks: 0 };
    var owner = ownerOverride || ls.getItem("stewardmd_icu_owner") || "anon";
    var pref = safeJson(ls.getItem("smd_icu_unit:" + owner));
    var suffix = icuUnitSuffix(pref);
    var rosterRaw = ls.getItem("stewardmd_icu_patients:" + owner + suffix);
    if (!rosterRaw && suffix === "") rosterRaw = ls.getItem("stewardmd_icu_patients");
    var roster = safeJson(rosterRaw);
    if (!Array.isArray(roster)) roster = [];

    var seenIds = {};
    var patients = 0;
    var tasks = 0;
    for (var i = 0; i < roster.length; i++) {
      var entry = roster[i];
      if (!entry || typeof entry !== "object") continue;
      if (entry.id) seenIds[entry.id] = 1;
      patients++;
      tasks += countPendingTasksInState(entry.state || entry);
    }

    var bufRaw = ls.getItem("stewardmd_icu_state:" + owner + suffix);
    if (!bufRaw && suffix === "") bufRaw = ls.getItem("stewardmd_icu_state");
    var buf = safeJson(bufRaw);
    if (icuStateHasData(buf)) {
      var curId = (buf.patient && buf.patient._id) || "cur";
      if (!seenIds[curId]) {
        patients++;
        tasks += countPendingTasksInState(buf);
      }
    }
    return { patients: patients, tasks: tasks };
  }

  // Reads PrepNucleus FSRS store (respecting prep-acct.js per-uid stashing).
  function countPrepFromStorage(ls, nowMs, tz, accountUid) {
    if (!ls || typeof ls.getItem !== "function") return { cardsDue: 0, questionsDue: 0, dueToday: 0 };
    var owner = ls.getItem("smd_prep_owner") || "";
    var raw = null;
    if (accountUid && owner && owner !== accountUid) {
      raw = safeJson(ls.getItem("smd_prep_v1:" + accountUid));
    } else {
      raw = safeJson(ls.getItem("smd_prep_v1"));
      if (!raw && accountUid) raw = safeJson(ls.getItem("smd_prep_v1:" + accountUid));
    }
    if (!raw || typeof raw !== "object" || !raw.cards || typeof raw.cards !== "object") {
      return { cardsDue: 0, questionsDue: 0, dueToday: 0 };
    }
    var today = dayNum(nowMs, tz);
    var cardsDue = 0, questionsDue = 0;
    var keys = Object.keys(raw.cards);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.indexOf("p:") !== 0) continue;
      var row = raw.cards[k];
      if (!Array.isArray(row) || row.length < 4) continue;
      if (Number(row[3]) <= today) {
        var parts = k.split(":");
        if (parts.length === 4 && parts[2] === "c") cardsDue++;
        else questionsDue++;
      }
    }
    return { cardsDue: cardsDue, questionsDue: questionsDue, dueToday: cardsDue + questionsDue };
  }

  // Filters FollowCare episode summaries (from GET /api/followcare/episodes) to count red-flag replies awaiting review.
  function countFollowCareEpisodes(episodes) {
    var list = Array.isArray(episodes) ? episodes : [];
    var redFlags = 0, awaitingReview = 0;
    for (var i = 0; i < list.length; i++) {
      var ep = list[i];
      if (!ep || ep.status === "recovered" || ep.status === "closed") continue;
      if (ep.escalation === "red") redFlags++;
      if (ep.escalation === "red" || ep.escalation === "orange" || ep.needsReview === true) awaitingReview++;
    }
    return { redFlags: redFlags, awaitingReview: awaitingReview };
  }

  // Filters Colleagues inbox rows (from GET /api/kits/msg/list) to count handovers waiting acknowledgement.
  function countColleaguesHandovers(inboxRows) {
    var list = Array.isArray(inboxRows) ? inboxRows : [];
    var waiting = 0;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || m.kind !== "handover") continue;
      if (m.status === "sent" || m.status === "seen") waiting++;
    }
    return { handoversWaiting: waiting };
  }

  /* ---------------- pure digest text builder (PHI-free by construction) ---------------- */
  function buildDigestContent(data, slot, prefs, nowMs, tz, pearlsList) {
    var p = normalizePrefs(prefs);
    var d = data || {};
    var icuIn = d.icu || {};
    var fcIn = d.followcare || {};
    var prepIn = d.prep || {};
    var colIn = d.colleagues || {};

    var icuPatients = countInt(icuIn.patients);
    var icuTasks = countInt(icuIn.tasks);
    var fcRedFlags = countInt(fcIn.redFlags);
    var fcAwaiting = countInt(fcIn.awaitingReview != null ? fcIn.awaitingReview : fcRedFlags);
    var prepCards = countInt(prepIn.dueToday != null ? prepIn.dueToday : prepIn.cardsDue);
    var colHandovers = countInt(colIn.handoversWaiting);
    var pearl = p.sections.prep ? safePearlText(prepIn.pearl || todaysPearl(nowMs, tz, pearlsList)) : "";

    var lines = [];
    if (p.sections.icu) {
      var icuLine = "ICU: " + plural(icuPatients, "open patient", "open patients");
      if (icuTasks > 0) icuLine += ", " + plural(icuTasks, "pending task", "pending tasks");
      lines.push(icuLine);
    }
    if (p.sections.followcare) {
      var fcCount = fcRedFlags > 0 ? fcRedFlags : fcAwaiting;
      var fcLabel = fcRedFlags > 0 || fcCount === 0
        ? plural(fcCount, "red-flag reply", "red-flag replies") + " awaiting review"
        : plural(fcCount, "reply", "replies") + " awaiting review";
      lines.push("FollowCare: " + fcLabel);
    }
    if (p.sections.prep) {
      lines.push("PrepNucleus: " + plural(prepCards, "card", "cards") + " due today");
      if (pearl) lines.push("Pearl: " + pearl);
    }
    if (p.sections.colleagues) {
      lines.push("Colleagues: " + plural(colHandovers, "handover", "handovers") + " waiting");
    }

    var isEvening = slot === "evening";
    var title = isEvening ? "Night-duty digest" : "Morning rounds digest";
    var body = lines.length ? lines.join("\n") : "All digest sections are turned off.";
    title = stripDashes(title);
    body = stripDashes(body);

    return {
      slot: isEvening ? "evening" : "morning",
      id: isEvening ? NOTIF_IDS.evening : NOTIF_IDS.morning,
      title: title,
      body: body,
      lines: lines.map(stripDashes),
      pearl: pearl,
      counts: {
        icuPatients: icuPatients,
        icuTasks: icuTasks,
        followcareRedFlags: fcRedFlags,
        followcareAwaiting: fcAwaiting,
        prepCardsDue: prepCards,
        colleaguesHandovers: colHandovers
      },
      hasAnyPending: (icuPatients + icuTasks + fcAwaiting + prepCards + colHandovers) > 0
    };
  }

  var PURE = {
    LS_PREFS: LS_PREFS,
    DEFAULT_MORNING: DEFAULT_MORNING,
    DEFAULT_EVENING: DEFAULT_EVENING,
    NOTIF_IDS: NOTIF_IDS,
    SECTION_KEYS: SECTION_KEYS,
    PEARLS: PEARLS,
    parseTime: parseTime,
    dayNum: dayNum,
    ymd: ymd,
    nextOccurrence: nextOccurrence,
    defaultPrefs: defaultPrefs,
    normalizePrefs: normalizePrefs,
    buildSchedule: buildSchedule,
    containsPotentialPhi: containsPotentialPhi,
    safePearlText: safePearlText,
    todaysPearl: todaysPearl,
    countIcuFromStorage: countIcuFromStorage,
    countPrepFromStorage: countPrepFromStorage,
    countFollowCareEpisodes: countFollowCareEpisodes,
    countColleaguesHandovers: countColleaguesHandovers,
    buildDigestContent: buildDigestContent
  };

  if (NODE) {
    module.exports = PURE;
    return;
  }

  /* ---------------- browser / Capacitor runtime ---------------- */
  var _state = { lastScheduleKey: "", perm: "unknown", busy: false };

  function ls() { try { return G.localStorage || null; } catch (e) { return null; } }
  function cap() { return G.Capacitor || null; }
  function isNative() {
    var C = cap();
    return !!(C && (typeof C.isNativePlatform === "function" ? C.isNativePlatform() : (C.platform && C.platform !== "web")));
  }
  function localNotifications() {
    var C = cap();
    return (C && C.Plugins && C.Plugins.LocalNotifications) || null;
  }
  function isFeatureEnabled() {
    try { return !!(G.SMD_DIGEST_FLAGS && G.SMD_DIGEST_FLAGS.on()); } catch (e) { return false; }
  }
  function currentUid() {
    try {
      var a = G.SMD_AUTH || (G.firebase && G.firebase.auth && G.firebase.auth());
      return (a && a.currentUser && a.currentUser.uid) || null;
    } catch (e) { return null; }
  }
  function getPrefs() {
    var s = ls();
    var raw = s ? safeJson(s.getItem(LS_PREFS)) : null;
    return normalizePrefs(raw);
  }
  function merge(a, b) {
    var out = {}, k;
    if (a) for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = a[k];
    if (b) for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) out[k] = b[k];
    return out;
  }
  function savePrefs(patch) {
    var cur = getPrefs();
    var merged = {
      enabled: patch && "enabled" in patch ? !!patch.enabled : cur.enabled,
      morning: patch && "morning" in patch ? patch.morning : cur.morning,
      evening: patch && "evening" in patch ? patch.evening : cur.evening,
      sections: merge(cur.sections, patch && patch.sections)
    };
    var norm = normalizePrefs(merged);
    var s = ls();
    if (s) {
      try { s.setItem(LS_PREFS, JSON.stringify(norm)); } catch (e) {}
    }
    return norm;
  }

  function gatherIcu() {
    try {
      if (G.ICU && typeof G.ICU.digestCounts === "function") {
        var live = G.ICU.digestCounts();
        if (live && typeof live.patients === "number") return { patients: countInt(live.patients), tasks: countInt(live.tasks) };
      }
    } catch (e) {}
    return countIcuFromStorage(ls(), currentUid() || "anon");
  }

  function gatherPrep(nowMs) {
    var s = ls();
    try {
      if (s && s.getItem("smd_prep") === "0") return { cardsDue: 0, questionsDue: 0, dueToday: 0, pearl: todaysPearl(nowMs, null, pearlPool()) };
    } catch (e) {}
    var counts = countPrepFromStorage(s, nowMs, null, currentUid());
    counts.pearl = todaysPearl(nowMs, null, pearlPool());
    return counts;
  }

  function pearlPool() {
    try {
      if (G.MaiKCompanion && Array.isArray(G.MaiKCompanion.PEARLS) && G.MaiKCompanion.PEARLS.length) {
        return G.MaiKCompanion.PEARLS;
      }
    } catch (e) {}
    return PEARLS;
  }

  function gatherFollowCare() {
    var uid = currentUid();
    try {
      if (!uid || !G.FollowCare || !G.FollowCare.enabled || !G.FollowCare.enabled()) {
        return Promise.resolve({ redFlags: 0, awaitingReview: 0, available: false });
      }
      var ready = (G.FollowCare.__lazyBoot && G.SMD_LAZY_BOOT && G.SMD_LAZY_BOOT.load)
        ? G.SMD_LAZY_BOOT.load("followcare")
        : Promise.resolve();
      return ready.then(function () {
        if (!G.FollowCare || !G.FollowCare._api || !G.FollowCare._api.episodes) {
          return { redFlags: 0, awaitingReview: 0, available: false };
        }
        return G.FollowCare._api.episodes().then(function (res) {
          if (!res || res.status !== 200 || !res.body) return { redFlags: 0, awaitingReview: 0, available: false };
          var c = countFollowCareEpisodes(res.body.episodes || []);
          c.available = true;
          return c;
        }, function () {
          return { redFlags: 0, awaitingReview: 0, available: false };
        });
      }, function () {
        return { redFlags: 0, awaitingReview: 0, available: false };
      });
    } catch (e) {
      return Promise.resolve({ redFlags: 0, awaitingReview: 0, available: false });
    }
  }

  function gatherColleagues() {
    var uid = currentUid();
    try {
      if (!uid || !G.SMD_SHARE || !G.SMD_SHARE.on || !G.SMD_SHARE.on()) {
        return Promise.resolve({ handoversWaiting: 0, available: false });
      }
      if (typeof G.SMD_SHARE.handoversWaiting === "function") {
        return G.SMD_SHARE.handoversWaiting().then(function (res) {
          if (!res || !res.ok) return { handoversWaiting: 0, available: false };
          return { handoversWaiting: countInt(res.count), available: true };
        }, function () {
          return { handoversWaiting: 0, available: false };
        });
      }
      return Promise.resolve({ handoversWaiting: 0, available: false });
    } catch (e) {
      return Promise.resolve({ handoversWaiting: 0, available: false });
    }
  }

  function gatherAll(prefs, nowMs) {
    var p = normalizePrefs(prefs || getPrefs());
    var t = nowMs != null ? nowMs : Date.now();
    var icu = p.sections.icu ? gatherIcu() : { patients: 0, tasks: 0 };
    var prep = p.sections.prep ? gatherPrep(t) : { cardsDue: 0, questionsDue: 0, dueToday: 0, pearl: "" };
    var fcP = p.sections.followcare ? gatherFollowCare() : Promise.resolve({ redFlags: 0, awaitingReview: 0, available: false });
    var colP = p.sections.colleagues ? gatherColleagues() : Promise.resolve({ handoversWaiting: 0, available: false });
    return Promise.all([fcP, colP]).then(function (res) {
      return {
        nowMs: t,
        icu: icu,
        followcare: res[0],
        prep: prep,
        colleagues: res[1]
      };
    });
  }

  function cancelScheduled(LN) {
    _state.lastScheduleKey = "";
    if (!LN || typeof LN.cancel !== "function") return Promise.resolve();
    try {
      return Promise.resolve(LN.cancel({
        notifications: [{ id: NOTIF_IDS.morning }, { id: NOTIF_IDS.evening }]
      })).catch(function () {});
    } catch (e) {
      return Promise.resolve();
    }
  }

  function reschedule(opts) {
    opts = opts || {};
    var LN = localNotifications();
    if (!isFeatureEnabled()) return cancelScheduled(LN).then(function () { return { ok: false, reason: "flag_off", scheduled: [] }; });
    var prefs = getPrefs();
    if (!prefs.enabled) return cancelScheduled(LN).then(function () { return { ok: true, enabled: false, scheduled: [] }; });

    var nowMs = Date.now();
    var slots = buildSchedule(prefs, nowMs, null);
    return gatherAll(prefs, nowMs).then(function (data) {
      var notifications = slots.map(function (s) {
        var content = buildDigestContent(data, s.slot, prefs, s.at, null, pearlPool());
        return {
          id: s.id,
          title: content.title,
          body: content.body,
          schedule: { at: new Date(s.at), allowWhileIdle: true },
          extra: { route: "digest", slot: s.slot }
        };
      });

      if (!LN || !isNative()) {
        return { ok: true, native: false, scheduled: notifications, data: data };
      }

      var key = JSON.stringify(notifications.map(function (n) { return [n.id, n.schedule.at.getTime(), n.title, n.body]; }));
      if (!opts.force && key === _state.lastScheduleKey) {
        return { ok: true, native: true, unchanged: true, scheduled: notifications, data: data };
      }

      return Promise.resolve(LN.checkPermissions()).then(function (perm) {
        var display = perm && perm.display;
        _state.perm = display || "unknown";
        if (display !== "granted") {
          return { ok: false, reason: "permission_" + _state.perm, scheduled: [] };
        }
        return cancelScheduled(LN).then(function () {
          if (!notifications.length) return;
          return LN.schedule({ notifications: notifications });
        }).then(function () {
          _state.lastScheduleKey = key;
          return { ok: true, native: true, scheduled: notifications, data: data };
        });
      }).catch(function () {
        return { ok: false, reason: "schedule_error", scheduled: [] };
      });
    });
  }

  function setEnabled(on) {
    if (!isFeatureEnabled()) return Promise.resolve({ ok: false, reason: "flag_off" });
    if (!on) {
      savePrefs({ enabled: false });
      return cancelScheduled(localNotifications()).then(function () {
        return { ok: true, enabled: false };
      });
    }
    var LN = localNotifications();
    if (!LN || !isNative()) {
      savePrefs({ enabled: true });
      return reschedule({ force: true }).then(function (r) {
        return merge({ ok: true, enabled: true, native: false }, r);
      });
    }
    return Promise.resolve(LN.checkPermissions()).then(function (p) {
      var d = p && p.display;
      if (d === "granted" || d === "denied") return d;
      return Promise.resolve(LN.requestPermissions()).then(function (q) { return q && q.display; });
    }).then(function (d) {
      _state.perm = d || "denied";
      if (_state.perm !== "granted") {
        savePrefs({ enabled: false });
        return { ok: false, reason: "permission_denied", permission: _state.perm };
      }
      savePrefs({ enabled: true });
      return reschedule({ force: true }).then(function (r) {
        return merge({ ok: true, enabled: true, permission: "granted" }, r);
      });
    }, function () {
      _state.perm = "denied";
      savePrefs({ enabled: false });
      return { ok: false, reason: "permission_denied", permission: "denied" };
    });
  }

  function preview(slot) {
    if (!isFeatureEnabled()) return Promise.resolve(null);
    var prefs = getPrefs();
    var nowMs = Date.now();
    var targetSlot = slot || (new Date(nowMs).getHours() >= 14 ? "evening" : "morning");
    return gatherAll(prefs, nowMs).then(function (data) {
      return buildDigestContent(data, targetSlot, prefs, nowMs, null, pearlPool());
    });
  }

  function boot() {
    if (!isFeatureEnabled()) return;
    var prefs = getPrefs();
    if (prefs.enabled) reschedule({ force: false });
    if (G.document && G.document.addEventListener && !G.__smdDigestBooted) {
      G.__smdDigestBooted = true;
      G.document.addEventListener("visibilitychange", function () {
        if (G.document.visibilityState === "visible" && isFeatureEnabled() && getPrefs().enabled) {
          reschedule({ force: false });
        }
      });
    }
  }

  if (G.document && !NODE) {
    (G.requestIdleCallback || function (fn) { return G.setTimeout(fn, 2500); })(boot, { timeout: 6000 });
  }

  var API = {
    on: isFeatureEnabled,
    getPrefs: getPrefs,
    savePrefs: savePrefs,
    setEnabled: setEnabled,
    gatherAll: gatherAll,
    preview: preview,
    reschedule: reschedule,
    cancel: function () { return cancelScheduled(localNotifications()); },
    _pure: PURE,
    _state: _state
  };

  G.SMD_DIGEST = API;
})(typeof window !== "undefined" ? window : globalThis);
