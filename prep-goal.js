/* PrepNucleus points, daily goal and weekly league: window.PREP_GOAL. ES5. Owner 2026-12-13 (Bet 3 of
   vault/plans/prep-competitor-audit-2026-12-12.md): one number for the day and the week instead of five.

   Nucleus points (earned on this phone, synced with the store as gp.<day>): 1 for each answered question and 1 more
   when it is right, 1 for each flashcard graded, 10 for a finished lesson the first time, 10 for The Daily, 20 for a
   boss beaten. Daily goal (store gx): Casual 20, Regular 50, Serious 100, Topper 200; the first default follows the
   plan's minutes a day. Hitting it is celebrated once a day (card, confetti, haptics).

   Weekly league (functions/api/prep/league): every signed-in student is in a group of up to 30 at their tier for the
   IST week; top 7 move up, bottom 5 move down. Shown as "Student 4f2a" until they show their name; Leave deletes it.
   The phone sends this week's points at most every 5 min while studying and when PrepNucleus closes.

   Flag smd_prep_goal: default ON ("0" turns points, goal card and league off on this phone). Pure helpers load
   under node for tests. */
(function (G) {
  "use strict";

  var TIERS = [{ v: 20, k: "Casual" }, { v: 50, k: "Regular" }, { v: 100, k: "Serious" }, { v: 200, k: "Topper" }];
  var PTS = { answer: 1, right: 1, card: 1, lesson: 10, daily: 10, boss: 20 };
  var LEAGUE = ["Intern", "JR1", "JR2", "JR3", "SR", "Fellow", "Consultant", "Professor", "Dean", "Legend"];
  // Tier colours for the league emblem, low to high.
  var TIER_HUE = ["#8aa0b8", "#5fb4a2", "#4fa3e0", "#6f7ff0", "#a06cf0", "#e06cc4", "#f07a5a", "#f0a53c", "#f6c453", "#ffe29a"];
  function goalFromMin(min) { min = Number(min) || 30; return min <= 15 ? 20 : min <= 30 ? 50 : min <= 60 ? 100 : 200; }
  function goalOf(s) { var g = Number(s && s.gx); return TIERS.some(function (t) { return t.v === g; }) ? g : goalFromMin(s && s.pl && s.pl.min); }
  function ptsFor(kind, ok) { return kind === "answer" ? PTS.answer + (ok ? PTS.right : 0) : PTS[kind] || 0; }
  // Monday of the week holding local day number d (day 0, 1970-01-01, was a Thursday).
  function weekStartDay(d) { return d - (d + 3) % 7; }
  function weekPts(gp, today) { var t = 0, w = weekStartDay(today); for (var d = w; d <= today; d++) t += Number((gp || {})[d]) || 0; return t; }
  // Days in a row (ending today, or yesterday when today is not met yet) on which the goal was met. goals: { day: goal }.
  function goalRun(gp, today, goal) {
    var n = 0, d = (Number((gp || {})[today]) || 0) >= goal ? today : today - 1;
    while ((Number((gp || {})[d]) || 0) >= goal) { n++; d--; }
    return n;
  }
  // The trim keeps 70 days of points.
  function trim(gp, today) { var o = {}; for (var k in gp) if (+k > today - 70) o[k] = gp[k]; return o; }
  // League copy for the home line: "JR1 · 4th of 30" and where it puts the student.
  function zoneOf(rank, n, promote, demote, minMoves) {
    if (!rank || n < (minMoves || 10)) return "safe";
    if (rank <= promote) return "up";
    if (rank > n - demote) return "down";
    return "safe";
  }
  var PURE = { TIERS: TIERS, PTS: PTS, LEAGUE: LEAGUE, goalFromMin: goalFromMin, goalOf: goalOf, ptsFor: ptsFor, weekStartDay: weekStartDay, weekPts: weekPts, goalRun: goalRun, trim: trim, zoneOf: zoneOf };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }

  /* ================= browser ================= */
  var API = G.SMD_PREP_LEAGUE_API || "/api/prep/league", H = null, LG = { data: null, at: 0, sentAt: 0, sentPts: -1, busy: false };
  function on() { try { return G.localStorage.getItem("smd_prep_goal") !== "0"; } catch (e) { return false; } }
  function host() { return H || (G.PREP && G.PREP._host) || null; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(n) { var h = host(); return h && h.fmt ? h.fmt(n) : String(n); }
  // The one sign-in (smd-sso.js): signed in and a fresh token, never the Firebase session read directly.
  function user() { try { return !!(G.SMD_SSO && G.SMD_SSO.signedIn()); } catch (e) { return false; } }
  function idToken() { try { return G.SMD_SSO && G.SMD_SSO.token ? Promise.resolve(G.SMD_SSO.token()) : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
  function online() { return !(G.navigator && G.navigator.onLine === false); }
  function reduced() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return true; } }
  function st() { var h = host(); return h && h.store ? h.store() : null; }
  function td() { var h = host(); return h && h.today ? h.today() : Math.floor(Date.now() / 864e5); }

  /* ---------- earning ---------- */
  function add(kind, ok) {
    if (!on()) return;
    var h = host(), s = st(); if (!s || !h) return;
    var n = ptsFor(kind, ok); if (!n) return;
    var d = td(), goal = goalOf(s), before = Number((s.gp || {})[d]) || 0;
    s.gp = trim(s.gp || {}, d); s.gp[d] = before + n;
    if (h.save) h.save();
    if (before < goal && before + n >= goal) goalHit(goal, d);
    pushPts(false);
    paintCard();
  }
  function goalHit(goal, d) {
    var key = "prepgoal:" + d;
    try {
      var run = goalRun(st().gp, d, goal);
      if (G.SMD_CELEBRATE && G.SMD_CELEBRATE.show) G.SMD_CELEBRATE.show({ title: "Daily goal hit", detail: goal + " points today" + (run >= 2 ? " · " + run + " days in a row" : "") + ". Anything more counts for your league.", key: key, big: run >= 3 });
      else if (G.SMD_HAPTICS && G.SMD_HAPTICS.success) G.SMD_HAPTICS.success();
    } catch (e) {}
  }
  function today() { var s = st(); if (!s) return null; var d = td(); return { pts: Number((s.gp || {})[d]) || 0, goal: goalOf(s), week: weekPts(s.gp, d), run: goalRun(s.gp, d, goalOf(s)) }; }

  /* ---------- league network ---------- */
  function api(method, path, body) {
    if (!user()) return Promise.reject(new Error("signin"));
    return idToken().then(function (tok) {
      if (!tok) throw new Error("signin");
      var o = { method: method, headers: { Authorization: "Bearer " + tok }, cache: "no-store" };
      if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
      return G.fetch(API + (path ? "/" + path : ""), o);
    }).then(function (r) { return r.json().then(null, function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || "HTTP " + r.status); e.status = r.status; throw e; } return j; }); });
  }
  function loadLeague(force) {
    if (!on() || !user() || !online()) return Promise.resolve(null);
    if (!force && LG.data && Date.now() - LG.at < 60e3) return Promise.resolve(LG.data);
    return api("GET", "").then(function (j) { LG.data = j && (j.left || (Array.isArray(j.group) && Number(j.endsAt) > 0)) ? j : { off: true }; LG.at = Date.now(); return LG.data; }, function (e) { if (e && e.status === 404) LG.data = { off: true }; return LG.data; });
  }
  function pushPts(force) {
    if (!on() || !user() || !online() || LG.busy || (LG.data && (LG.data.left || LG.data.off))) return;
    var t = today(); if (!t || t.week === LG.sentPts) return;
    if (!force && Date.now() - LG.sentAt < 5 * 60e3) return;
    LG.busy = true; LG.sentAt = Date.now();
    var pts = t.week;
    api("POST", "pts", { pts: pts }).then(function (j) { LG.sentPts = pts; if (LG.data && LG.data.me) { LG.data.me.pts = j.pts; if (j.rank) LG.data.me.rank = j.rank; } }, function () {}).then(function () { LG.busy = false; });
  }

  /* ---------- home: the goal card ---------- */
  function ring(frac, size, stroke, id) {
    var r = (size - stroke) / 2, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac)), off = (C * (1 - f)).toFixed(1);
    return '<svg class="gl-ring" viewBox="0 0 ' + size + " " + size + '" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe29a"/><stop offset=".6" stop-color="#f6c453"/><stop offset="1" stop-color="#ff8a5c"/></linearGradient></defs>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="gl-tr" stroke-width="' + stroke + '"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="gl-ar" stroke="url(#' + id + ')" stroke-width="' + stroke + '" style="--c:' + C.toFixed(1) + ";--o:" + off + '"/></svg>';
  }
  function cardHtml(h) {
    if (h) H = h;
    if (!on()) return "";
    return '<section class="gl-card" id="pnGoal" aria-label="Daily goal">' + cardInner() + "</section>";
  }
  function leagueLine() {
    var d = LG.data;
    if (!user()) return '<button type="button" class="gl-lg" data-act="gl-league"><span class="gl-emb" style="--h:' + TIER_HUE[0] + '">' + shield() + '</span><span><b>Weekly league</b><small>Sign in to join this week’s group</small></span></button>';
    if (!d || d.off) return "";
    if (d.left) return '<button type="button" class="gl-lg" data-act="gl-league"><span class="gl-emb" style="--h:' + TIER_HUE[0] + '">' + shield() + '</span><span><b>Weekly league</b><small>You left. Tap to join again</small></span></button>';
    var me = d.me || {}, n = (d.group || []).length, z = zoneOf(me.rank, n, d.promote, d.demote, d.minForMoves);
    var zt = z === "up" ? "In the move-up zone" : z === "down" ? "In the move-down zone" : n < (d.minForMoves || 10) ? "Your group is filling up" : "Climb " + Math.max(1, (me.rank || 1) - d.promote) + " places to move up";
    return '<button type="button" class="gl-lg z-' + z + '" data-act="gl-league"><span class="gl-emb" style="--h:' + TIER_HUE[d.tier || 0] + '">' + shield() + '</span><span><b>' + esc(d.tierName || LEAGUE[0]) + " league · " + (me.rank ? ordinal(me.rank) + " of " + n : "this week") + "</b><small>" + esc(zt) + " · " + daysLeft(d.endsAt) + "</small></span>" + chev() + "</button>";
  }
  function cardInner() {
    var t = today() || { pts: 0, goal: 50, week: 0, run: 0 }, frac = t.goal ? t.pts / t.goal : 0, met = t.pts >= t.goal;
    var tierName = (TIERS.filter(function (x) { return x.v === t.goal; })[0] || TIERS[1]).k;
    return '<div class="gl-top">' +
      '<button type="button" class="gl-ringb' + (met ? " met" : "") + '" data-act="gl-goal" aria-label="' + t.pts + " of " + t.goal + ' points today. Change daily goal">' + ring(frac, 112, 11, "glGrad") +
      '<span class="gl-mid"><b class="gl-n" data-to="' + t.pts + '">' + t.pts + '</b><small>of ' + t.goal + "</small></span>" + (met ? '<span class="gl-tick" aria-hidden="true">' + tick() + "</span>" : "") + "</button>" +
      '<div class="gl-side"><p class="gl-k">' + (met ? "Goal hit" : "Daily goal") + " · " + esc(tierName) + "</p>" +
      '<p class="gl-t">' + (met ? "Every point now lifts your league rank" : Math.max(0, t.goal - t.pts) + " points to go") + "</p>" +
      '<div class="gl-chips">' + (t.run >= 1 ? '<span class="gl-chip fire">' + flame() + t.run + (t.run === 1 ? " day" : " days") + "</span>" : "") + '<span class="gl-chip">' + fmt(t.week) + " this week</span></div>" +
      '<button type="button" class="gl-go" data-act="solvenext">' + play() + (t.pts ? "Continue" : "Start") + "</button></div></div>" +
      leagueLine();
  }
  function paintCard() { var r = host() && host().root && host().root(), el = r && r.querySelector("#pnGoal"); if (el) el.innerHTML = cardInner(); }
  function homeMounted(h) {
    if (h) H = h;
    if (!on()) return;
    var r = host().root && host().root(), el = r && r.querySelector("#pnGoal .gl-ar");
    if (el && !reduced()) { el.classList.add("draw"); }
    loadLeague(false).then(function (d) { if (d) { paintCard(); checkMove(d); } pushPts(true); });
  }
  /* A new week's first look: last week's move, celebrated once (promotion: confetti card). */
  function checkMove(d) {
    if (!d || !d.last || !d.last.move) return;
    var k = "smd_prep_lgmove", v = d.week;
    try { if (G.localStorage.getItem(k) === v) return; G.localStorage.setItem(k, v); } catch (e) { return; }
    try {
      if (d.last.move > 0 && G.SMD_CELEBRATE) G.SMD_CELEBRATE.show({ title: "Moved up to " + d.tierName, detail: "Finished " + ordinal(d.last.rank) + " of " + d.last.of + " last week. New group, new climb.", key: "preplg:" + v, big: true });
      else if (d.last.move < 0 && host().toast) host().toast("New week in " + d.tierName + ". Seven places up moves you back.");
    } catch (e) {}
  }

  /* ---------- the goal sheet ---------- */
  function openGoal() {
    var h = host(), r = h && h.root && h.root(); if (!r) return;
    closeSheet();
    var s = st(), cur = goalOf(s), el = G.document.createElement("div");
    el.className = "pn-sheet-wrap"; el.id = "glSheet";
    el.innerHTML = '<div class="pn-scrim" data-act="gl-close"></div><section class="pn-sheet gl-sheet" role="dialog" aria-modal="true" aria-labelledby="glSheetT" tabindex="-1"><span class="pn-grab" aria-hidden="true"></span>' +
      '<h2 id="glSheetT">Your daily goal</h2><p class="pn-mut">Points: 1 for each answer, 1 more when it is right, 10 for a lesson or the Daily, 20 for a boss.</p><div class="gl-opts">' +
      TIERS.map(function (t) { return '<button type="button" class="gl-opt' + (t.v === cur ? " on" : "") + '" data-act="gl-set" data-v="' + t.v + '" aria-pressed="' + (t.v === cur) + '"><b>' + t.k + "</b><span>" + t.v + " points a day</span><small>about " + Math.round(t.v / 1.6) + " questions</small></button>"; }).join("") +
      "</div></section>";
    r.appendChild(el);
    try { el.querySelector(".gl-opt.on").focus(); } catch (e) {}
  }
  function closeSheet() { var r = host() && host().root && host().root(), el = r && r.querySelector("#glSheet"); if (el) el.parentNode.removeChild(el); }
  function setGoal(v) {
    var s = st(); if (!s) return;
    s.gx = Number(v); host().save();
    try { if (G.SMD_HAPTICS) G.SMD_HAPTICS.selection(); } catch (e) {}
    closeSheet(); paintCard();
  }

  /* ---------- the league screen ---------- */
  function openLeague() {
    var h = host(); if (!h) return;
    if (!online()) return h.toast("Needs a connection. Practice works offline.");
    if (!user()) return h.toast("Sign in to join the weekly league. Practice works without an account.");
    h.push(renderLeague);
    pushPts(true);
    loadLeague(true).then(function () { if (h.stackTop && h.stackTop() === renderLeague) renderLeague(); });
  }
  function renderLeague() {
    var h = host(), d = LG.data;
    var head = h.bar("Weekly league", d && d.tierName ? esc(d.tierName) : "This week", "back");
    if (!d) return h.paint(head + '<div class="pn-body"><p class="pn-load" role="status">Loading your league…</p></div>');
    if (d.off) return h.paint(head + '<div class="pn-body"><p class="pn-empty">Leagues are not open yet.</p></div>');
    if (d.left) return h.paint(head + '<div class="pn-body gl-lgb"><section class="gl-hero">' + emblem(0, true) + '<h2>Weekly league</h2><p>Groups of 30 at your level. Earn points all week: the top 7 move up a tier, from Intern to Legend.</p><button type="button" class="dy-share gl-join" data-act="gl-join">Join this week</button></section></div>');
    var me = d.me || {}, n = (d.group || []).length, moves = n >= (d.minForMoves || 10);
    var rows = (d.group || []).map(function (x, i) {
      var z = zoneOf(x.rank, n, d.promote, d.demote, d.minForMoves), init = /^Student /.test(String(x.name || "")) ? "S" : String(x.name || "S").charAt(0).toUpperCase();
      var sep = moves && x.rank === d.promote + 1 && i > 0 ? '<li class="gl-sep up" aria-hidden="true"><span>Move-up zone above</span></li>' : moves && x.rank === n - d.demote + 1 && i > 0 ? '<li class="gl-sep down" aria-hidden="true"><span>Move-down zone below</span></li>' : "";
      return sep + '<li class="gl-row z-' + z + (x.me ? " me" : "") + '" style="--i:' + i + '"><span class="gl-rk">' + x.rank + '</span><span class="gl-av" style="--h:' + (x.me ? "#f6c453" : TIER_HUE[(i * 3) % TIER_HUE.length]) + '">' + esc(init) + '</span><span class="gl-nm">' + esc(x.name) + (x.me ? " <small>You</small>" : "") + '</span><span class="gl-pt">' + fmt(x.pts) + "</span></li>";
    }).join("");
    var zone = zoneOf(me.rank, n, d.promote, d.demote, d.minForMoves);
    var msg = !moves ? "Your group is filling up. Moves start at 10 students." : zone === "up" ? "You are in the move-up zone. Hold it till Sunday night." : zone === "down" ? "Move-down zone. A few good sessions lift you out." : "Climb " + Math.max(1, (me.rank || 1) - d.promote) + " places to move up.";
    h.paint(head + '<div class="pn-body gl-lgb">' +
      '<section class="gl-hero">' + emblem(d.tier || 0, false) + '<p class="dy-kick">' + esc(d.tierName) + " league</p>" +
      '<h2><span class="gl-big">' + (me.rank ? ordinal(me.rank) : "-") + "</span> of " + n + "</h2><p>" + esc(msg) + "</p>" +
      '<div class="dy-chips"><span class="dy-chip">' + fmt(me.pts || 0) + ' points this week</span><span class="dy-chip">' + daysLeft(d.endsAt) + "</span></div>" +
      ladder(d.tier || 0) + "</section>" +
      '<ol class="gl-board" aria-label="This week’s group">' + rows + "</ol>" +
      '<div class="pn-group gl-set"><button type="button" class="pn-row" data-act="gl-show"><span class="pn-rb"><b>' + (d.shown ? "Showing your name" : "Show my name") + "</b><small>" + (d.shown ? "Others see your first name and last initial. Tap to hide it." : "You show as " + esc(((d.group || []).filter(function (x) { return x.me; })[0] || {}).name || "Student") + " until you choose.") + "</small></span></button>" +
      '<button type="button" class="pn-row" data-act="gl-leave"><span class="pn-rb"><b>Leave the league</b><small>Deletes your league rows. Points stay on this phone.</small></span></button></div></div>');
  }
  function ladder(t) {
    return '<div class="gl-ladder" aria-label="Tiers">' + LEAGUE.map(function (k, i) { return '<span class="' + (i === t ? "on" : i < t ? "done" : "") + '" style="--h:' + TIER_HUE[i] + '" title="' + k + '"></span>'; }).join("") + "</div>";
  }
  function leagueAct(a, b) {
    var h = host();
    if (a === "gl-show") { var want = !(LG.data && LG.data.shown); api("POST", "show", { shown: want }).then(function () { return loadLeague(true); }).then(renderLeague, function () { h.toast("That did not save. Try again."); }); return; }
    if (a === "gl-leave") {
      if (G.confirm && !G.confirm("Leave the weekly league? Your league rows are deleted. Points stay on this phone.")) return;
      api("DELETE", "").then(function () { LG.data = { left: true }; renderLeague(); paintCard(); }, function () { h.toast("That did not go through. Try again."); }); return;
    }
    if (a === "gl-join") { api("POST", "join", {}).then(function (j) { LG.data = j; LG.at = Date.now(); renderLeague(); pushPts(true); }, function () { h.toast("That did not go through. Try again."); }); return; }
  }

  /* ---------- small art ---------- */
  function shield() { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z" fill="var(--h)"/><path d="M12 6l1.6 3.3 3.6.5-2.6 2.5.6 3.6L12 14.2l-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="#fff" opacity=".9"/></svg>'; }
  function emblem(t, dim) {
    return '<div class="gl-emblem' + (dim ? " dim" : "") + '" style="--h:' + TIER_HUE[t] + '"><svg viewBox="0 0 120 132" aria-hidden="true"><defs><linearGradient id="glEm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="M60 4l50 18v34c0 32-21 58-50 72C31 114 10 88 10 56V22z" fill="var(--h)"/><path d="M60 4l50 18v34c0 32-21 58-50 72C31 114 10 88 10 56V22z" fill="url(#glEm)"/>' +
      '<path d="M60 14l40 14v28c0 26-17 47-40 59-23-12-40-33-40-59V28z" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>' +
      '<text x="60" y="76" text-anchor="middle" font-size="' + (LEAGUE[t].length > 6 ? 17 : 24) + '" font-weight="800" fill="#fff">' + esc(LEAGUE[t]) + "</text></svg></div>";
  }
  function tick() { return '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }
  function flame() { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1 3 5 5 5 10a5 5 0 01-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z" fill="currentColor"/></svg>'; }
  function play() { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'; }
  function chev() { return '<svg class="gl-cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'; }
  function ordinal(n) { n = Math.round(n); var t = n % 100, u = n % 10; return n + (t >= 11 && t <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"); }
  function daysLeft(end) { if (!(Number(end) > 0)) return ""; var ms = Number(end) - Date.now(), d = Math.floor(ms / 864e5), hh = Math.floor(ms % 864e5 / 36e5); return ms <= 0 ? "Week ending" : d >= 1 ? d + (d === 1 ? " day" : " days") + " left" : hh + " h left"; }

  function act(a, b, h) {
    if (h) H = h;
    if (a === "gl-goal") return openGoal();
    if (a === "gl-close") return closeSheet();
    if (a === "gl-set") return setGoal(b.getAttribute("data-v"));
    if (a === "gl-league") return openLeague();
    return leagueAct(a, b);
  }
  function back() { var r = host() && host().root && host().root(); if (r && r.querySelector("#glSheet")) { closeSheet(); return true; } return false; }
  function leave() { pushPts(true); }
  try { G.document.addEventListener("visibilitychange", function () { if (G.document.visibilityState === "hidden") pushPts(true); }); } catch (e) {}
  G.PREP_GOAL = { enabled: on, add: add, today: today, cardHtml: cardHtml, homeMounted: homeMounted, act: act, back: back, leave: leave, openLeague: openLeague, _pure: PURE, _lg: LG };
})(typeof window !== "undefined" ? window : this);
