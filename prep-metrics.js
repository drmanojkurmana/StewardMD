/* PrepNucleus usage counters: window.PREP_METRICS. ES5. Owner 2026-12-13 (Bet 1 of
   vault/plans/prep-competitor-audit-2026-12-12.md): enough to read return rates, plan and goal completion, The Daily's
   reach and which surfaces get used, so the rest of the plan can be judged by numbers.

   What leaves the phone: once in a while, for a signed-in student, the day's running totals: answers, right answers,
   today's plan items done / planned, whether the Daily was taken, the streak, points and goal (prep-goal.js), and how
   often each named surface was opened (a fixed list, functions/_prep-metrics.js SURFACES). No question, no answer
   text, no module, no name, no email; the server keys the row by a hash of the account id.

   Flag smd_prep_metrics: default ON ("0" turns it off on this phone). The server answers 404 until the owner sets
   PREP_METRICS_ON=1; on a 404 this phone stops sending until the next day. Sends: at most one every 10 min while
   the app is used, and when PrepNucleus closes or the app goes to the background. Pure helpers load under node. */
(function (G) {
  "use strict";

  var IST = 5.5 * 3600e3, DAY = 86400e3;
  function dnOf(t) { return Math.floor((t + IST) / DAY); }
  // data-act -> surface name; prefixes after exact names. Anything not listed is not counted.
  var EXACT = {
    "a-daily": "daily", "a-dres": "daily", "a-dshare": "daily", solvenext: "solvenext", plan: "plan", goal: "plan", "qotd-why": "qotd",
    custom: "custom", mistakes: "mistakes", mpractice: "mistakes", weak: "weak", bookmarks: "bookmarks", bmpractice: "bookmarks",
    practicebm: "bookmarks", "y-home": "pyq", "k-due": "cards", "c-home": "decks", "x-notebook": "notebook", "n360-hub": "n360",
    "tt-open": "rewise", "v-boss": "boss", "v-quick": "quick", "v-spot": "spot", "v-voice": "voice", "a-battle": "battle",
    "v-season": "season", "v-wrap": "wrapped", "v-feed": "reels", "v-focus": "focus", mocks: "mock", mock: "mock", "l-open": "lessons",
    teach: "ask", "why-ask": "ask", subject: "subjects", module: "subjects", find: "search", "a-stats": "stats", "soc-open": "friends",
    "ch-open": "cohort", "g-open": "league"
  };
  var PREFIX = [["t2-", "tests"], ["mg-", "reels"], ["ky", "coach"], ["fo-", "focus"], ["lg-", "league"], ["gl-", "league"]];
  function surfaceOf(a) {
    a = String(a || "");
    if (Object.prototype.hasOwnProperty.call(EXACT, a)) return EXACT[a];
    for (var i = 0; i < PREFIX.length; i++) if (a.indexOf(PREFIX[i][0]) === 0) return PREFIX[i][1];
    return null;
  }
  // A fresh day's record, or the stored one when it is still today.
  function dayRec(rec, dn) { return rec && rec.dn === dn ? rec : { dn: dn, q: 0, ok: 0, daily: 0, s: {}, sent: 0, last: null, lastAt: 0 }; }
  // One open per surface: a tap on the same surface within 60 s of the last counted one is the same visit.
  function noteSurface(rec, k, now) {
    if (!k) return rec;
    if (rec.last === k && now - rec.lastAt < 60e3) { rec.lastAt = now; return rec; }
    rec.s[k] = (rec.s[k] || 0) + 1; rec.last = k; rec.lastAt = now;
    return rec;
  }
  function body(rec, extra) {
    extra = extra || {};
    return { v: 1, dn: rec.dn, exam: extra.exam || null, q: rec.q, ok: rec.ok, plan: extra.plan || [0, 0], daily: rec.daily ? 1 : 0,
      streak: extra.streak || 0, pts: extra.pts || 0, goal: extra.goal || 0, s: rec.s };
  }
  var PURE = { dnOf: dnOf, surfaceOf: surfaceOf, dayRec: dayRec, noteSurface: noteSurface, body: body };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }

  /* ================= browser ================= */
  var KEY = "smd_prep_mx", OFF = "smd_prep_mx_off", API = G.SMD_PREP_METRICS_API || "/api/prep/metrics", H = null, busy = false;
  function on() { try { return G.localStorage.getItem("smd_prep_metrics") !== "0"; } catch (e) { return false; } }
  function lsGet(k) { try { return G.localStorage.getItem(k); } catch (e) { return null; } }
  function rec() { var r = null; try { r = JSON.parse(lsGet(KEY) || "null"); } catch (e) { r = null; } return dayRec(r, dnOf(Date.now())); }
  function put(r) { try { G.localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) {} }
  // The one sign-in (smd-sso.js): signed in and a fresh token, never the Firebase session read directly.
  function user() { try { return !!(G.SMD_SSO && G.SMD_SSO.signedIn()); } catch (e) { return false; } }
  function idToken() { try { return G.SMD_SSO && G.SMD_SSO.token ? Promise.resolve(G.SMD_SSO.token()) : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
  function host() { return H || (G.PREP && G.PREP._host) || null; }
  // Today's plan (prep-plan.js store `pt`), the streak and the goal, read when sending.
  function extra() {
    var out = {}, h = host();
    try {
      var s = h && h.store ? h.store() : null, P = G.PREP_PLAN, CORE = G.SPECIALTY_CORE;
      if (s) {
        out.exam = s.exam || null;
        var x = P && P.snapshot ? P.snapshot(h) : null;
        if (x && x.items && x.items.length) out.plan = [x.items.filter(function (it) { return it && it.done; }).length, x.items.length];
        if (CORE && CORE.streak && h.today) out.streak = CORE.streak(s, h.today());
      }
      var Gl = G.PREP_GOAL;
      if (Gl && Gl.today) { var g = Gl.today(); if (g) { out.pts = g.pts || 0; out.goal = g.goal || 0; } }
    } catch (e) {}
    return out;
  }
  function flush(force) {
    if (!on() || busy || !user()) return;
    var r = rec(), now = Date.now();
    if (lsGet(OFF) === String(r.dn)) return;
    if (!force && now - (r.sent || 0) < 10 * 60e3) return;
    if (!r.q && !Object.keys(r.s).length && !r.daily) return;
    busy = true; r.sent = now; put(r);
    idToken().then(function (tok) {
      if (!tok) return;
      return G.fetch(API, { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(body(r, extra())), keepalive: true, cache: "no-store" })
        .then(function (res) { if (res && res.status === 404) { try { G.localStorage.setItem(OFF, String(r.dn)); } catch (e) {} } });
    }).then(null, function () {}).then(function () { busy = false; });
  }
  function answer(ok) { if (!on()) return; var r = rec(); r.q++; if (ok) r.ok++; put(r); flush(false); }
  function act(a, b) { if (!on()) return; var k = surfaceOf(a); if (!k && b && b.classList && b.classList.contains("pl-item")) k = "plan"; if (!k) return; put(noteSurface(rec(), k, Date.now())); flush(false); }
  function daily() { if (!on()) return; var r = rec(); r.daily = 1; put(r); flush(true); }
  function opened(h) { if (h) H = h; flush(false); }
  function closed() { flush(true); }
  try { G.document.addEventListener("visibilitychange", function () { if (G.document.visibilityState === "hidden") flush(true); }); } catch (e) {}
  G.PREP_METRICS = { answer: answer, act: act, daily: daily, opened: opened, closed: closed, flush: flush, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
