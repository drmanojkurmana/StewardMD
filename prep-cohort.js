/* PrepNucleus College Cohort weekly leaderboards client: window.PREP_COHORT. ES5 IIFE.
 * Loaded lazily by prep-loader.js ONLY when smd_prep_cohort is enabled (?cohort=1 or localStorage smd_prep_cohort = "1").
 * Drawn through PREP._host (the same overlay, back stack, tokens and store as prep.js and prep-arena.js).
 *
 * Server: /api/prep/cohort/* (Bearer Firebase ID token on every call), SMD_PREP_COHORT_API overrides.
 * Privacy: never reads/sends emails or uids; server derives identity and formats names as First Name + Last Initial.
 * Opt-in: can hide/unhide on the board or leave anytime (wiping membership and daily cohort counts). */
(function (G) {
  "use strict";

  var DAY_MS = 86400e3;
  var IST_MS = 19800e3;
  var MAX_DAILY_ANSWERED = 500;
  var LOOKBACK_DAYS = 14;
  var KEEP_LOCAL_DAYS = 30;
  var SYNC_DEBOUNCE_MS = 2500;
  var COHORT_CODE_RE = /^[A-Z0-9]{6,12}$/;

  /* ================= pure ================= */
  function enabled(search, get) {
    try {
      var q = (String(search || "").match(/[?&]cohort=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      if (G && G.SMD_PREP_COHORT_FLAGS && typeof G.SMD_PREP_COHORT_FLAGS.isOn === "function") {
        // When explicit args are passed in unit tests, prefer those; in browser SMD_PREP_COHORT_FLAGS reads location/storage.
        if (search === undefined && get === undefined) return !!G.SMD_PREP_COHORT_FLAGS.isOn();
      }
      return !!(get && get("smd_prep_cohort") === "1");
    } catch (e) { return false; }
  }

  function istDayStr(ms) {
    var t = typeof ms === "number" && isFinite(ms) ? ms : Date.now();
    return new Date(t + IST_MS).toISOString().slice(0, 10);
  }

  function dayNumOf(ms, tzOffsetMin) {
    return Math.floor((ms - (tzOffsetMin || 0) * 60000) / DAY_MS);
  }

  function noteAnswer(store, ok, now) {
    if (!store || typeof store !== "object") return null;
    var t = typeof now === "number" && isFinite(now) ? now : Date.now();
    var day = istDayStr(t);
    var chd = store.chd || (store.chd = {});
    var cur = chd[day];
    var a = (Array.isArray(cur) ? Number(cur[0]) || 0 : 0) + 1;
    var c = (Array.isArray(cur) ? Number(cur[1]) || 0 : 0) + (ok ? 1 : 0);
    chd[day] = [a, Math.min(a, c)];
    var cut = istDayStr(t - KEEP_LOCAL_DAYS * DAY_MS);
    var keys = Object.keys(chd);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] < cut) delete chd[keys[i]];
    }
    return chd[day];
  }

  function daysPayload(store, now, tzOffsetMin) {
    var t = typeof now === "number" && isFinite(now) ? now : Date.now();
    var tz = typeof tzOffsetMin === "number" && isFinite(tzOffsetMin) ? tzOffsetMin : new Date(t).getTimezoneOffset();
    var chd = (store && store.chd) || {};
    var days = (store && store.days) || {};
    var out = [];
    for (var k = LOOKBACK_DAYS - 1; k >= 0; k--) {
      var tk = t - k * DAY_MS;
      var ds = istDayStr(tk);
      var pair = chd[ds];
      var a1 = Array.isArray(pair) ? Math.max(0, Math.floor(Number(pair[0]) || 0)) : 0;
      var c1 = Array.isArray(pair) ? Math.max(0, Math.floor(Number(pair[1]) || 0)) : 0;
      var dn = dayNumOf(tk, tz);
      var dCount = Math.max(0, Math.floor(Number(days[dn]) || 0));
      var answered = Math.min(MAX_DAILY_ANSWERED, Math.max(a1, dCount));
      if (answered > 0) {
        out.push({ day: ds, answered: answered, correct: Math.min(answered, c1) });
      }
    }
    return out;
  }

  function cleanCode(raw) {
    return String(raw || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);
  }

  function batchYearOptions(now) {
    var t = typeof now === "number" && isFinite(now) ? now : Date.now();
    var curYear = new Date(t + IST_MS).getUTCFullYear();
    var maxY = Math.min(2035, Math.max(2026, curYear + 2));
    var opts = [
      { value: "intern", label: "Interns" },
      { value: "pg", label: "PG Batch" }
    ];
    for (var y = maxY; y >= 2015; y--) {
      opts.push({ value: String(y), label: "Batch " + y });
    }
    return opts;
  }

  function fmtWeek(weekStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(weekStr || ""))) return "";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var parts = String(weekStr).split("-");
    var m = Number(parts[1]) - 1;
    var d = Number(parts[2]);
    if (m < 0 || m > 11 || !d) return String(weekStr);
    return d + " " + months[m];
  }

  function errWord(status, code) {
    if (status === 401) return "Sign in to join your college batch.";
    if (status === 404 && code === "not_found") return "No batch matches that code. Check the code and try again.";
    if (status === 404) return "College batch leaderboards are not available right now.";
    if (status === 403 && (code === "verified_college_required" || code === "verified_profile_required")) {
      return "Verify your profile with a college to join without a code, or enter a batch code.";
    }
    if (status === 403 && code === "not_joined") return "Join a college batch first.";
    if (status === 400 && code === "bad-batch-year") return "Choose a valid batch year, Interns, or PG Batch.";
    if (status === 409 && code === "limit") return "You have reached the limit of 3 created batches.";
    if (status === 429) return "Too many requests. Wait a few minutes and try again.";
    if (status === 503) return "Batch leaderboards are temporarily unavailable.";
    return "Could not reach the batch server. Check your connection and try again.";
  }

  var PURE = {
    enabled: enabled,
    istDayStr: istDayStr,
    dayNumOf: dayNumOf,
    noteAnswer: noteAnswer,
    daysPayload: daysPayload,
    cleanCode: cleanCode,
    batchYearOptions: batchYearOptions,
    fmtWeek: fmtWeek,
    errWord: errWord,
    COHORT_CODE_RE: COHORT_CODE_RE,
    MAX_DAILY_ANSWERED: MAX_DAILY_ANSWERED
  };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }

  /* ================= browser ================= */
  if (G.PREP_COHORT) return;

  var H = null;
  var S = {
    uid: null,
    status: null,
    statusAt: 0,
    board: null,
    boardAt: 0,
    loadingStatus: false,
    loadingBoard: false,
    err: null,
    formErr: {},
    joinTab: "college",
    syncTimer: 0,
    syncAt: 0,
    sheet: null,
    busy: false
  };

  function apiBase() {
    if (G.SMD_PREP_COHORT_API) return String(G.SMD_PREP_COHORT_API).replace(/\/$/, "");
    return String(G.SMD_API_BASE || "").replace(/\/$/, "") + "/api/prep/cohort";
  }

  function on() {
    try { return enabled(G.location && G.location.search, function (k) { return G.localStorage.getItem(k); }); }
    catch (e) { return false; }
  }
  function user() {
    try { var a = G.SMD_AUTH || (G.firebase && G.firebase.auth && G.firebase.auth()); return (a && a.currentUser) || null; }
    catch (e) { return null; }
  }
  function uidNow() { var u = user(); return (u && u.uid) || ""; }
  function online() { return !(G.navigator && G.navigator.onLine === false); }
  function esc(s) { return H && H.esc ? H.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(n) { if (H && H.fmt) return H.fmt(n); n = Number(n) || 0; try { return n.toLocaleString("en-IN"); } catch (e) { return String(n); } }
  function ico(n) { return H && H.ico ? H.ico(n) : ""; }
  function root() { return H && H.root ? H.root() : null; }
  function onScreen() { return !!(H && H.stackTop && H.stackTop() === renderScreen); }
  function onHome() { return !!(H && H.stackTop && H.stackTop() === H.home); }

  function resetAccountState(nextUid) {
    if (S.syncTimer) { G.clearTimeout(S.syncTimer); S.syncTimer = 0; }
    S.uid = nextUid || "";
    S.status = null;
    S.statusAt = 0;
    S.board = null;
    S.boardAt = 0;
    S.loadingStatus = false;
    S.loadingBoard = false;
    S.err = null;
    S.formErr = {};
    S.joinTab = "college";
    S.syncAt = 0;
    S.busy = false;
    closeSheet();
  }

  function ensureUidSync() {
    var u = uidNow();
    if (S.uid !== u) resetAccountState(u);
    return u;
  }

  function api(method, path, body) {
    var u = user();
    var tp;
    try { tp = u && u.getIdToken ? u.getIdToken() : Promise.resolve(null); } catch (e) { tp = Promise.resolve(null); }
    return tp.then(function (tok) {
      if (!tok) { var e0 = new Error("sign-in-required"); e0.status = 401; throw e0; }
      var o = { method: method, headers: { Authorization: "Bearer " + tok }, cache: "no-store" };
      if (body !== undefined) {
        o.headers["Content-Type"] = "application/json";
        o.body = JSON.stringify(body);
      }
      var url = apiBase() + (path ? "/" + String(path).replace(/^\//, "") : "");
      return G.fetch(url, o);
    }).then(function (r) {
      return r.json().then(null, function () { return {}; }).then(function (j) {
        if (!r.ok) {
          var e = new Error((j && j.error) || ("HTTP " + r.status));
          e.status = r.status;
          e.code = j && j.error;
          e.body = j;
          throw e;
        }
        return j || {};
      });
    });
  }

  function errText(e) {
    if (!online()) return "Needs a connection. Practice works offline.";
    if (e && e.status === 403 && e.code === "not_joined") {
      S.status = { joined: false, eligible: (S.status && S.status.eligible) || { verified: false, college: null, state: null }, member: null, batch: null };
      S.board = null;
    }
    return errWord(e && e.status, e && e.code);
  }

  function storeDays() {
    try {
      var st = H && H.store ? H.store() : null;
      if (!st) {
        st = JSON.parse(G.localStorage.getItem("smd_prep_v1") || "null");
      }
      return daysPayload(st, Date.now());
    } catch (e) { return []; }
  }

  /* ---------- data loaders ---------- */
  function refreshHome() {
    if (!onHome() || !root()) return;
    var box = root().querySelector("#pnCohortHome");
    if (box) box.innerHTML = homeHtml(H);
  }

  function loadStatus(force) {
    var u = ensureUidSync();
    if (!u || !online()) return Promise.resolve(null);
    if (!force && S.status && Date.now() - S.statusAt < 60e3) return Promise.resolve(S.status);
    S.loadingStatus = true;
    S.err = null;
    return api("GET", "").then(function (j) {
      S.loadingStatus = false;
      S.status = j;
      S.statusAt = Date.now();
      refreshHome();
      if (j && j.joined) {
        return loadBoard(true).then(function () { return j; });
      }
      S.board = null;
      if (onScreen()) renderScreen();
      return j;
    }, function (e) {
      S.loadingStatus = false;
      S.err = errText(e);
      refreshHome();
      if (onScreen()) renderScreen();
      return null;
    });
  }

  function loadBoard(force) {
    var u = ensureUidSync();
    if (!u || !online()) return Promise.resolve(null);
    if (!force && S.board && Date.now() - S.boardAt < 30e3) return Promise.resolve(S.board);
    S.loadingBoard = true;
    return api("GET", "board").then(function (b) {
      S.loadingBoard = false;
      S.board = b;
      S.boardAt = Date.now();
      S.err = null;
      refreshHome();
      if (onScreen()) renderScreen();
      return b;
    }, function (e) {
      S.loadingBoard = false;
      if (e && e.status === 403 && e.code === "not_joined") {
        S.status = { joined: false, eligible: (S.status && S.status.eligible) || { verified: false, college: null, state: null }, member: null, batch: null };
        S.board = null;
      } else {
        S.err = errText(e);
      }
      refreshHome();
      if (onScreen()) renderScreen();
      return null;
    });
  }

  function syncDays(refreshAfter) {
    var u = ensureUidSync();
    if (!u || !online() || !(S.status && S.status.joined)) return Promise.resolve(null);
    var days = storeDays();
    if (!days.length) {
      return refreshAfter ? loadBoard(true) : Promise.resolve({ ok: true, accepted: 0 });
    }
    S.syncAt = Date.now();
    return api("POST", "sync", { days: days }).then(function (res) {
      if (refreshAfter) return loadBoard(true).then(function () { return res; });
      return res;
    }, function () { return null; });
  }

  function scheduleSync() {
    if (!on() || !uidNow() || !online()) return;
    if (!(S.status && S.status.joined)) return;
    if (S.syncTimer) G.clearTimeout(S.syncTimer);
    S.syncTimer = G.setTimeout(function () {
      S.syncTimer = 0;
      syncDays(onScreen() || onHome());
    }, SYNC_DEBOUNCE_MS);
  }

  /* ---------- home card ---------- */
  function homeHtml(host) {
    H = host;
    if (!on()) return "";
    ensureUidSync();
    if (!online()) {
      return '<div class="pn-group">' +
        H.row("ch-retryhome", ico("off"), "College batch", "Needs a connection. Practice works offline.") +
        "</div>";
    }
    if (!user()) {
      return '<div class="pn-group">' +
        H.row("ch-open", ico("user"), "College batch", "Sign in to join your college batch leaderboard") +
        "</div>";
    }
    if (!S.status) {
      return '<div class="pn-group">' +
        H.row("ch-open", ico("trophy"), "College batch", S.err ? esc(S.err) : "Loading your weekly batch leaderboard…") +
        "</div>";
    }
    if (!S.status.joined) {
      var el = S.status.eligible || {};
      var sub = el.verified && el.college
        ? "Join " + esc(el.college) + " for weekly questions, accuracy and streak"
        : "Join your college batch with a batch code";
      return '<div class="pn-group">' +
        H.row("ch-open", ico("trophy"), "College batch", sub) +
        "</div>";
    }

    var b = S.status.batch || {}, m = S.status.member || {}, bd = S.board || null;
    var me = (bd && bd.me) || null;
    var hidden = !!(m.hidden || (me && me.hidden));
    var rankTxt = hidden ? "Hidden" : (me && me.rank ? "#" + fmt(me.rank) : "-");
    var ansTxt = me ? fmt(me.answered) + " Q" : "0 Q";
    var accTxt = me && me.accuracy != null ? me.accuracy + "%" : "-";
    var strkTxt = me ? me.streak + "d" : "0d";
    var topRows = (bd && bd.rows ? bd.rows.slice(0, 3) : []);

    return '<section class="pn-ch-home" aria-label="College batch">' +
      '<button type="button" class="pn-ch-hbtn" data-act="ch-open">' +
      '<div class="pn-ch-htop">' +
      '<span class="pn-ri" aria-hidden="true">' + ico("trophy") + "</span>" +
      '<span class="pn-ch-htitles"><b>' + esc(b.label || "College batch") + "</b><small>" + esc(b.college || "") + " · " + fmt(b.memberCount || 0) + (Number(b.memberCount) === 1 ? " member" : " members") + "</small></span>" +
      (hidden ? '<span class="pn-ch-pill">Hidden</span>' : "") +
      ico("chev") +
      "</div>" +
      '<div class="pn-ch-hstats" aria-label="Your weekly batch summary">' +
      '<span><small>Rank</small><b>' + esc(rankTxt) + "</b></span>" +
      '<span><small>This week</small><b>' + esc(ansTxt) + "</b></span>" +
      '<span><small>Accuracy</small><b>' + esc(accTxt) + "</b></span>" +
      '<span><small>Streak</small><b>' + esc(strkTxt) + "</b></span>" +
      "</div>" +
      (topRows.length ? '<ol class="pn-ch-mini" aria-label="Top in batch this week">' + topRows.map(function (r) {
        return '<li class="' + (r.me ? "me" : "") + '"><span class="pn-ch-mr">' + fmt(r.rank) + '</span><span class="pn-ch-mn">' + esc(r.name) + (r.me ? " (You)" : "") + '</span><span class="pn-ch-mv">' + fmt(r.answered) + " Q</span></li>";
      }).join("") + "</ol>" : "") +
      "</button></section>";
  }

  function homeMounted(host) {
    H = host;
    if (!on()) return;
    ensureUidSync();
    if (!online() || !user()) return;
    loadStatus(false);
  }

  /* ---------- full screen ---------- */
  function open(host) {
    if (host) H = host;
    if (!on() || !H) return;
    ensureUidSync();
    S.err = null;
    S.formErr = {};
    H.push(renderScreen);
    if (user() && online()) {
      loadStatus(true).then(function (st) {
        if (st && st.joined) syncDays(true);
      });
    }
  }

  function msgHtml(id) {
    var m = S.formErr[id];
    return '<p class="pn-ch-msg' + (m && m.ok ? " ok" : "") + '" id="' + id + '" role="status"' + (m ? "" : " hidden") + ">" + (m ? esc(m.t) : "") + "</p>";
  }

  function say(id, text, ok) {
    S.formErr[id] = text ? { t: text, ok: !!ok } : null;
    var el = root() && root().querySelector("#" + id);
    if (el) {
      el.textContent = text || "";
      el.hidden = !text;
      el.className = "pn-ch-msg" + (ok ? " ok" : "");
    }
  }

  function privacyFactsHtml() {
    return '<ul class="pn-facts">' +
      '<li><span class="pn-ic xs" aria-hidden="true">' + ico("user") + '</span><span><b>First name and last initial</b><small>Only your short name is shown to batchmates. Emails and StewardMD IDs are never shared.</small></span></li>' +
      '<li><span class="pn-ic xs" aria-hidden="true">' + ico("stats") + '</span><span><b>Weekly counts only</b><small>Questions answered, accuracy, and daily streak for the current IST week.</small></span></li>' +
      '<li><span class="pn-ic xs" aria-hidden="true">' + ico("leave") + '</span><span><b>Hide or leave anytime</b><small>Hide yourself on the board or leave to delete all your batch data.</small></span></li>' +
      "</ul>";
  }

  function joinScreenHtml() {
    var el = (S.status && S.status.eligible) || {};
    var canCollege = !!(el.verified && el.college);
    var tab = canCollege ? (S.joinTab === "code" ? "code" : "college") : "code";
    var years = batchYearOptions(Date.now());
    var h = "";

    if (canCollege) {
      h += '<div class="pn-tabs" role="tablist" aria-label="How to join">' +
        '<button type="button" role="tab" class="pn-tab' + (tab === "college" ? " on" : "") + '" aria-selected="' + (tab === "college") + '" data-act="ch-jtab" data-v="college">My college</button>' +
        '<button type="button" role="tab" class="pn-tab' + (tab === "code" ? " on" : "") + '" aria-selected="' + (tab === "code") + '" data-act="ch-jtab" data-v="code">Batch code</button>' +
        "</div>";
    }

    if (tab === "college" && canCollege) {
      h += '<section class="pn-panel pn-ch-intro">' +
        '<p class="pn-ch-tag">Verified college</p>' +
        '<h2>' + esc(el.college) + (el.state ? ", " + esc(el.state) : "") + "</h2>" +
        '<p class="pn-mut">Pick your batch year to join your classmates. If your batch has no board yet, joining creates it and gives you an invite code.</p>' +
        "</section>" +
        '<form class="pn-ch-form" data-cform="ch-join-college" novalidate>' +
        '<label for="chBatchYear">Batch year</label>' +
        '<select class="pn-in" id="chBatchYear" name="batchYear" required aria-describedby="chYearHelp chCollegeMsg">' +
        '<option value="">Choose batch year…</option>' +
        years.map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + "</option>"; }).join("") +
        "</select>" +
        '<small class="pn-mut" id="chYearHelp">Students choose MBBS admission year (2015 to 2035), Interns, or PG Batch.</small>' +
        '<label for="chBatchLabel">Batch name (optional)</label>' +
        '<input class="pn-in" id="chBatchLabel" name="label" type="text" maxlength="40" autocomplete="off" enterkeyhint="done" placeholder="e.g. Batch 2021">' +
        '<button type="submit" class="pn-btn pri">Join college batch</button>' +
        '<button type="button" class="pn-btn" data-act="ch-create-batch">Create separate batch and get code</button>' +
        msgHtml("chCollegeMsg") +
        "</form>";
    } else {
      h += '<section class="pn-panel pn-ch-intro">' +
        '<h2>Join with a batch code</h2>' +
        '<p class="pn-mut">' + (canCollege
          ? "Enter an invite code shared by a batch admin."
          : "Enter a 6 to 12 character batch code shared by a batch admin in your college. Verified profiles with a college can also join directly without a code.") +
        "</p></section>" +
        '<form class="pn-ch-form" data-cform="ch-join-code" novalidate>' +
        '<label for="chCode">Batch code</label>' +
        '<div class="pn-ch-inrow">' +
        '<input class="pn-in pn-ch-code-in" id="chCode" name="code" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" required aria-describedby="chCodeHelp chCodeMsg">' +
        '<button type="submit" class="pn-btn pri">Join</button>' +
        "</div>" +
        '<small class="pn-mut" id="chCodeHelp">Ask your batch admin for their code, for example ABCD2345.</small>' +
        msgHtml("chCodeMsg") +
        "</form>";
    }

    h += privacyFactsHtml();
    return h;
  }

  function boardScreenHtml() {
    var st = S.status || {};
    var b = (S.board && S.board.batch) || st.batch || {};
    var m = st.member || {};
    var bd = S.board || null;
    var me = (bd && bd.me) || null;
    var hidden = !!(me ? me.hidden : m.hidden);
    var weekLabel = bd && bd.week ? "Week of " + fmtWeek(bd.week) : "This week";
    var visCount = b.visibleCount != null ? b.visibleCount : null;
    var countLine = fmt(b.memberCount || 0) + (Number(b.memberCount) === 1 ? " member" : " members") +
      (visCount != null ? " · " + fmt(visCount) + " visible" : "");

    var h = '<section class="pn-panel pn-ch-head" aria-label="Batch summary">' +
      '<div class="pn-ch-headtop">' +
      '<div><p class="pn-ch-tag">' + esc(weekLabel) + "</p>" +
      '<h2>' + esc(b.label || "College batch") + "</h2>" +
      '<p class="pn-mut pn-small">' + esc(b.college || "") + (b.state ? ", " + esc(b.state) : "") + " · " + countLine + "</p></div>" +
      (hidden ? '<span class="pn-ch-pill">Hidden</span>' : "") +
      "</div>";

    if (me) {
      h += '<div class="pn-rec pn-ch-rec" aria-label="Your weekly progress">' +
        '<div><b>' + (hidden ? "Hidden" : (me.rank ? "#" + fmt(me.rank) : "-")) + '</b><small>Rank</small></div>' +
        '<div><b>' + fmt(me.answered) + '</b><small>Answered</small></div>' +
        '<div><b>' + (me.accuracy != null ? me.accuracy + "%" : "-") + '</b><small>Accuracy</small></div>' +
        '<div><b>' + fmt(me.streak) + 'd</b><small>Streak</small></div>' +
        "</div>";
    }
    h += "</section>";

    if (m.isAdmin && b.code) {
      h += '<section class="pn-panel pn-ch-share" aria-label="Batch invite code">' +
        '<span><small>Batch invite code</small><b class="pn-ch-code" translate="no">' + esc(b.code) + "</b></span>" +
        '<button type="button" class="pn-btn sm pri" data-act="ch-share" data-v="' + esc(b.code) + '">Share code</button>' +
        "</section>";
    }

    h += '<section class="pn-panel pn-ch-vis" aria-label="Leaderboard visibility">' +
      '<div class="pn-ch-vis-copy"><b>' + (hidden ? "Hidden from batchmates" : "Visible as " + esc(m.displayName || (me && me.name) || "Student")) + "</b>" +
      "<small>" + (hidden
        ? "Only you can see your weekly progress. Show yourself anytime."
        : "Batchmates see your short name, weekly answered count, accuracy and streak.") + "</small></div>" +
      '<button type="button" class="pn-btn sm" data-act="ch-vis" aria-pressed="' + hidden + '">' + (hidden ? "Show me" : "Hide me") + "</button>" +
      "</section>";

    h += '<h2 class="pn-sec">Weekly leaderboard</h2>';
    if (!bd && S.loadingBoard) {
      h += '<p class="pn-load" role="status">Loading weekly leaderboard…</p>';
    } else if (!bd) {
      h += '<p class="pn-empty">Leaderboard unavailable. Tap Sync progress to retry.</p>';
    } else if (!(bd.rows || []).length) {
      h += '<p class="pn-empty">No visible members on this week\'s board yet. Answer questions or tap Show me.</p>';
    } else {
      h += '<ol class="pn-board pn-ch-board" aria-label="Weekly batch leaderboard">' + bd.rows.map(function (r) {
        var acc = r.accuracy != null ? r.accuracy + "% accuracy" : "No accuracy yet";
        return '<li class="pn-lb' + (r.me ? " me" : "") + '">' +
          '<span class="pn-lb-r">' + fmt(r.rank) + "</span>" +
          '<span class="pn-lb-n">' + esc(r.name) + (r.me ? " <small>You</small>" : "") +
          '<span class="pn-ch-rmeta">' + esc(acc) + " · " + fmt(r.streak) + "d streak</span></span>" +
          '<span class="pn-lb-v">' + fmt(r.answered) + ' <small>Q</small></span>' +
          "</li>";
      }).join("") + "</ol>";
    }

    h += '<div class="pn-ch-foot">' +
      '<button type="button" class="pn-btn" data-act="ch-sync">Sync progress now</button>' +
      '<button type="button" class="pn-link pn-danger" data-act="ch-leave-ask">' + ico("leave") + " Leave batch</button>" +
      "</div>";
    return h;
  }

  function keepFormState() {
    var r = root(), vals = {}, act = G.document && G.document.activeElement, sel = null;
    if (r) {
      Array.prototype.forEach.call(r.querySelectorAll(".pn-ch-body input[id], .pn-ch-body select[id]"), function (el) {
        vals[el.id] = el.value;
      });
    }
    if (act && act.id && r && r.contains(act)) sel = "#" + act.id;
    return {
      sel: sel,
      restore: function () {
        var r2 = root(); if (!r2) return;
        Object.keys(vals).forEach(function (id) {
          var el = r2.querySelector("#" + id);
          if (el && !el.value) el.value = vals[id];
        });
      }
    };
  }

  function renderScreen() {
    if (!H) return;
    ensureUidSync();
    var sub = "Weekly progress";
    if (S.status && S.status.joined && S.status.batch) {
      sub = S.status.batch.label + " · " + S.status.batch.college;
    }
    var body = "";
    if (!online()) {
      body = '<div class="pn-panel pn-ch-intro"><h2>Needs a connection</h2><p class="pn-mut">Batch leaderboards sync online. Practice on this phone keeps tracking your answers for when you reconnect.</p></div>' +
        '<button type="button" class="pn-btn pri" data-act="ch-reload">Try again</button>';
    } else if (!user()) {
      body = '<div class="pn-panel pn-ch-intro"><h2>Sign in to join your batch</h2><p class="pn-mut">Compare weekly questions answered, accuracy, and streak with classmates in your college batch.</p></div>' +
        privacyFactsHtml();
    } else if (S.err && !S.status) {
      body = '<p class="pn-err" role="alert">' + esc(S.err) + '</p><button type="button" class="pn-btn" data-act="ch-reload">Try again</button>';
    } else if (!S.status || S.loadingStatus) {
      body = '<p class="pn-load" role="status">Loading your batch…</p>';
    } else if (!S.status.joined) {
      body = joinScreenHtml();
    } else {
      body = (S.err ? '<p class="pn-err" role="alert">' + esc(S.err) + "</p>" : "") + boardScreenHtml();
    }

    var keep = keepFormState();
    var focusSel = S.sheet ? "#pnChSheet button[data-act=ch-leave-no]" : keep.sel;
    H.paint(H.bar("College batch", esc(sub), "back") + '<div class="pn-body pn-ch-body">' + body + "</div>", focusSel);
    keep.restore();
  }

  /* ---------- leave confirm sheet ---------- */
  function openLeaveSheet() {
    var r = root(); if (!r) return;
    closeSheet();
    var b = (S.status && S.status.batch) || {};
    S.sheet = { prev: G.document.activeElement };
    var wrap = G.document.createElement("div");
    wrap.className = "pn-sheet-wrap";
    wrap.id = "pnChSheet";
    wrap.__pnKeep = 1;
    wrap.innerHTML = '<div class="pn-scrim" data-act="ch-leave-no"></div>' +
      '<section class="pn-sheet" role="dialog" aria-modal="true" aria-labelledby="pnChSheetT" tabindex="-1">' +
      '<span class="pn-grab" aria-hidden="true"></span>' +
      '<h2 id="pnChSheetT">Leave ' + esc(b.label || "this batch") + "?</h2>" +
      '<p class="pn-mut">Your membership and weekly batch stats are removed from the batch leaderboard. Your practice progress on this phone is kept.</p>' +
      '<div class="pn-sheet-act">' +
      '<button type="button" class="pn-btn pn-ch-danger-btn" data-act="ch-leave-yes">Leave batch</button>' +
      '<button type="button" class="pn-btn" data-act="ch-leave-no">Keep my spot</button>' +
      "</div></section>";
    r.appendChild(wrap);
    try { wrap.querySelector("button[data-act=ch-leave-no]").focus(); } catch (e) {}
  }

  function closeSheet() {
    var r = root(), el = r && r.querySelector("#pnChSheet");
    if (el && el.parentNode) el.parentNode.removeChild(el);
    var sh = S.sheet;
    S.sheet = null;
    try { if (sh && sh.prev && sh.prev.isConnected) sh.prev.focus(); } catch (e) {}
    return !!el;
  }

  /* ---------- actions & forms ---------- */
  function setBtnBusy(btn, busy, label) {
    if (!btn) return;
    if (busy) {
      btn.setAttribute("data-orig", btn.textContent);
      btn.disabled = true;
      btn.textContent = label || "Working…";
    } else {
      btn.disabled = false;
      var orig = btn.getAttribute("data-orig");
      if (orig) btn.textContent = orig;
    }
  }

  function submitJoinCollege(createNew, btn) {
    var r = root(); if (!r) return;
    var yEl = r.querySelector("#chBatchYear");
    var lEl = r.querySelector("#chBatchLabel");
    var batchYear = yEl ? String(yEl.value || "").trim() : "";
    var label = lEl ? String(lEl.value || "").trim().slice(0, 40) : "";
    if (!batchYear) {
      say("chCollegeMsg", "Choose your batch year first.");
      if (yEl) { yEl.setAttribute("aria-invalid", "true"); try { yEl.focus(); } catch (e) {} }
      try { G.SMD_HAPTICS && G.SMD_HAPTICS.error(); } catch (e0) {}
      return;
    }
    if (yEl) yEl.removeAttribute("aria-invalid");
    say("chCollegeMsg", "");
    setBtnBusy(btn, true, createNew ? "Creating…" : "Joining…");
    var endpoint = createNew ? "create" : "join";
    var payload = { batchYear: batchYear, days: storeDays() };
    if (label) payload.label = label;
    api("POST", endpoint, payload).then(function (res) {
      setBtnBusy(btn, false);
      S.status = {
        joined: true,
        eligible: (S.status && S.status.eligible) || { verified: true, college: res.batch && res.batch.college, state: res.batch && res.batch.state },
        member: res.member,
        batch: res.batch
      };
      S.statusAt = Date.now();
      S.err = null;
      refreshHome();
      loadBoard(true);
      if (onScreen()) renderScreen();
    }, function (e) {
      setBtnBusy(btn, false);
      say("chCollegeMsg", errText(e));
    });
  }

  function submitJoinCode(btn) {
    var r = root(); if (!r) return;
    var cEl = r.querySelector("#chCode");
    var code = cleanCode(cEl ? cEl.value : "");
    if (!COHORT_CODE_RE.test(code)) {
      say("chCodeMsg", "Enter the 6 to 12 character code shared by your batch admin.");
      if (cEl) { cEl.setAttribute("aria-invalid", "true"); try { cEl.focus(); } catch (e) {} }
      try { G.SMD_HAPTICS && G.SMD_HAPTICS.error(); } catch (e0) {}
      return;
    }
    if (cEl) cEl.removeAttribute("aria-invalid");
    say("chCodeMsg", "");
    setBtnBusy(btn, true, "Joining…");
    api("POST", "join", { code: code, days: storeDays() }).then(function (res) {
      setBtnBusy(btn, false);
      S.status = {
        joined: true,
        eligible: (S.status && S.status.eligible) || { verified: false, college: null, state: null },
        member: res.member,
        batch: res.batch
      };
      S.statusAt = Date.now();
      S.err = null;
      refreshHome();
      loadBoard(true);
      if (onScreen()) renderScreen();
    }, function (e) {
      setBtnBusy(btn, false);
      say("chCodeMsg", errText(e));
    });
  }

  function toggleVisibility(btn) {
    if (!(S.status && S.status.joined)) return;
    var cur = !!(S.status.member && S.status.member.hidden);
    var next = !cur;
    setBtnBusy(btn, true, next ? "Hiding…" : "Updating…");
    api("POST", "visibility", { hidden: next }).then(function (res) {
      if (S.status && S.status.member) S.status.member.hidden = !!res.hidden;
      if (S.board && S.board.me) S.board.me.hidden = !!res.hidden;
      if (H && H.toast) H.toast(res.hidden ? "You are now hidden from the batch leaderboard." : "You are visible on the batch leaderboard.");
      refreshHome();
      loadBoard(true);
    }, function (e) {
      setBtnBusy(btn, false);
      if (H && H.toast) H.toast(errText(e));
    });
  }

  function confirmLeave(btn) {
    setBtnBusy(btn, true, "Leaving…");
    api("POST", "leave", {}).then(function () {
      closeSheet();
      var elig = (S.status && S.status.eligible) || { verified: false, college: null, state: null };
      S.status = { joined: false, eligible: elig, member: null, batch: null };
      S.statusAt = Date.now();
      S.board = null;
      S.err = null;
      if (H && H.toast) H.toast("You left the batch.");
      refreshHome();
      if (onScreen()) renderScreen();
    }, function (e) {
      setBtnBusy(btn, false);
      if (H && H.toast) H.toast(errText(e));
    });
  }

  function shareCode(code) {
    var text = "Join my PrepNucleus college batch in StewardMD. Batch code: " + code;
    try { if (G.navigator && G.navigator.share) { try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {} return G.navigator.share({ text: text }).then(null, function () {}); } } catch (e) {}
    try {
      if (G.navigator && G.navigator.clipboard && G.navigator.clipboard.writeText) {
        return G.navigator.clipboard.writeText(text).then(function () { try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {} if (H && H.toast) H.toast("Batch code copied."); }, function () { if (H && H.toast) H.toast("Batch code: " + code); });
      }
    } catch (e) {}
    if (H && H.toast) H.toast("Batch code: " + code);
  }

  function act(a, b, host) {
    if (host) H = host;
    if (a === "ch-open") return open(H);
    if (a === "ch-retryhome") return loadStatus(true);
    if (a === "ch-reload") { S.err = null; renderScreen(); return loadStatus(true); }
    if (a === "ch-jtab") { S.joinTab = b.getAttribute("data-v") === "code" ? "code" : "college"; if (H && H.nav) H.nav(0); return renderScreen(); }
    if (a === "ch-create-batch") return submitJoinCollege(true, b);
    if (a === "ch-vis") return toggleVisibility(b);
    if (a === "ch-sync") {
      setBtnBusy(b, true, "Syncing…");
      return syncDays(true).then(function () { setBtnBusy(b, false); if (H && H.toast) H.toast("Weekly progress synced."); });
    }
    if (a === "ch-share") return shareCode(b.getAttribute("data-v") || (S.status && S.status.batch && S.status.batch.code) || "");
    if (a === "ch-leave-ask") return openLeaveSheet();
    if (a === "ch-leave-no") return closeSheet();
    if (a === "ch-leave-yes") return confirmLeave(b);
  }

  function back() {
    if (closeSheet()) return true;
    return false;
  }

  function leave() {
    if (S.syncTimer) { G.clearTimeout(S.syncTimer); S.syncTimer = 0; }
    closeSheet();
  }

  function noteAnswerHook(store, ok) {
    noteAnswer(store, ok, Date.now());
    scheduleSync();
  }

  if (G.document) {
    G.document.addEventListener("submit", function (e) {
      var f = e && e.target;
      var kind = f && f.getAttribute && f.getAttribute("data-cform");
      if (!kind) return;
      var r = root();
      if (!r || !r.contains(f)) return;
      e.preventDefault();
      var btn = f.querySelector("[type=submit]");
      if (kind === "ch-join-college") submitJoinCollege(false, btn);
      else if (kind === "ch-join-code") submitJoinCode(btn);
    });
    G.document.addEventListener("input", function (e) {
      var t = e && e.target;
      if (!t || !root() || !root().contains(t)) return;
      if (t.id === "chCode") { t.removeAttribute("aria-invalid"); say("chCodeMsg", ""); }
      if (t.id === "chBatchYear") { t.removeAttribute("aria-invalid"); say("chCollegeMsg", ""); }
    });
  }

  try {
    if (G.PREP_ACCT && G.PREP_ACCT.onChange) {
      G.PREP_ACCT.onChange(function () { resetAccountState(uidNow()); refreshHome(); });
    }
    if (G.PREP_SYNC && G.PREP_SYNC.onChange) {
      G.PREP_SYNC.onChange(function () { if (on() && S.status && S.status.joined) syncDays(onScreen() || onHome()); });
    }
  } catch (e) {}

  G.PREP_COHORT = {
    enabled: on,
    open: open,
    act: act,
    back: back,
    leave: leave,
    homeHtml: homeHtml,
    homeMounted: homeMounted,
    noteAnswer: noteAnswerHook,
    sync: syncDays,
    _pure: PURE,
    _s: S
  };
})(typeof window !== "undefined" ? window : this);
