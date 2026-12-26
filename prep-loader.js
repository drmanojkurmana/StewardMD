/* PrepNucleus loader: the only PrepNucleus file loaded at app boot. ES5.
   window.PREP starts as this small stand-in with the module's public surface (open, isOpen, back, close). The first
   open injects the stylesheets, specialty-core.js (FSRS), specialty-bank.js (search helpers), prep.js and the Layer C
   files, in order, at one ?v= token; prep.js replaces window.PREP with the real module and the call that started the load goes through to it.
   Flag smd_prep: default ON (owner 2026-10-06). localStorage smd_prep = "0" or ?prep=0 turns it off,
   "0" or ?prep=0 turns it off (same rule as the home tile in home.js). prep-arena.js (Arena and My stats) always loads; its
   own flag smd_prep_arena (default ON, ?arena=0 off) decides whether the Compete section shows. prep-lessons.js (Lessons) has
   no flag of its own: a module shows its Lesson row only when prep/lessons/v1/index.json lists it. prep-plan.js
   (onboarding, readiness, today's plan) and prep-flash.js (module flashcards) have no flag of their own either.
   prep-acct.js scopes progress to the signed-in account (flag smd_prep_acct, default ON, "0" off); it loads first on the first open, before prep.js reads the store;
   prep-sync.js (encrypted sync, on for a signed-in account unless switched off), prep-nudges.js (smart study nudges, optional) and prep-native.js (reminder,
   widget, Live Activity) load with them. prep-pro.js (free tier gates, pricing; flag smd_prep_pro_enforce, default ON) and prep-social.js are optional: a
   404 skips them. prep-motion.js (springs, ring draw, haptics on answers and finishes; vendor/motion/motion.js fetched on
   first open) is optional too: without it every screen shows its final state through prep.css. prep-viewer.js is the one
   full-screen image viewer (pinch, pan, double tap, swipe down); optional so an older build falls back to the in-screen zoom.
   prep-tide.js is the live background behind the top of each screen (WebGL, optional: without it the page is plain).
   prep-nav.js + prep-nav.css are the floating glass tab bar (Home, Learn, Tests, You; optional: without them home keeps
   its Menu button and nothing else changes). prep-ids.js + prep-ids.css are the share IDs (Share on every question and
   lesson, Open a shared ID; optional: without them no share control shows). prep-qgen.js + prep-qgen.css are "Create a
   module with MaiK" and the owner's Author screen (optional; the entry rows show only when /api/ai/prep-qgen says the
   feature is on for this account). prep-profiles.js (the versioned exam profiles, generated from
   prep/assess/profiles) and prep-assess.js (the assessment engine) load before prep.js, which reads its mock patterns from
   them. prep-coach.js (IQoach capture and deterministic analysis) and prep-knowyouriq-data.js (its
   compiled exam-importance weights) load with them, before prep.js. prep-shuffle.js (option shuffle per attempt, flag
   smd_prep_shuffle default ON, optional) loads just before prep.js.
   prep-tests.js is the Tests tab's test types (flag smd_prep_tests2, default ON since 2026-10-11; optional). prep-nucleus360.js is
   Nucleus360, learn-a-topic-A-to-Z (flag smd_prep_nucleus360, default ON; optional: without it no Nucleus360 entry
   shows and every screen renders as before). prep-reason.js is
   the reasoning explanations and knowledge links (optional: without it every item renders as before). prep-tools.js is the study
   tools (cross out, notes, My notebook, how others answered, reset progress) and prep-timetable.js the revision timetable that
   steers Today's plan (both optional: without them nothing changes). prep-sound-core.js + prep-sound-providers.js +
   prep-sound-web.js + prep-sound.js (+ prep-sound.css) are Sound (focus ambience and provider handoff; flag
   smd_prep_sound, default OFF, requires smd_prep, lazy: without them no Sound section shows and no Sound file
   downloads; prep-sound-spotify.js/.css need smd_prep_sound_spotify too). prep-play.js is Play (swipe feed, spot diagnosis,
   boss battles, quick fire, voice mode, focus room, Wrapped, seasons, mnemonic lab, streak freezes; flag smd_prep_play, optional).
   prep-focus.js + prep-focus.css are Focus (timer, Pomodoro, stopwatch, app blocking through the native SmdFocus plugin;
   flag smd_prep_focus, default ON since 2026-11-28, "0" turns it off, optional: while off the Play Focus room stays as it was).
   prep-welcome.js is the first-win screen after the plan onboarding (warm-up, Focus setup; flag smd_onboard_story, default
   OFF, optional). */
(function (G) {
  "use strict";
  var V = "prep288-premtrans1";
  // Layer C (prep-source, prep-decks, prep-cards, prep-create) after prep.js; prep-create.js reads the two before it.
  var CSS = ["prep.css", "prep-daily.css", "prep-goal.css", "prep-create.css", "prep-plan.css", "prep-ob2.css", "prep-flash.css", "prep-pro.css", "prep-social.css", "prep-setup.css", "prep-ask.css", "prep-lx.css", "prep-ids.css", "prep-qgen.css", "prep-tests.css", "prep-coach.css", "prep-nav.css", "prep-pearl.css", "prep-action-row.css", "prep-tools.css", "prep-timetable.css", "prep-play.css", "prep-focus.css"];
  var JS = ["prep-acct.js", "prep-bank-client.js", "specialty-core.js", "specialty-bank.js", "prep-profiles.js", "prep-assess.js", "prep-coach.js", "prep-insight.js", "prep-shuffle.js", "prep-knowyouriq-data.js", "prep.js", "prep-listfmt.js", "prep-expfmt.js", "prep-reason.js", "prep-tests.js", "prep-nucleus360.js", "prep-viewer.js", "prep-motion.js", "prep-tide.js", "prep-nav.js", "prep-sync.js", "prep-arena.js", "prep-metrics.js", "prep-goal.js", "prep-action-row.js", "prep-pearl.js", "prep-voice.js", "prep-lessons.js", "prep-imglearn.js", "prep-pyq.js", "prep-rad.js", "prep-pyqss.js", "prep-ids.js", "prep-setup.js", "prep-ss-groups.js", "prep-timetable.js", "prep-ob2.js", "prep-plan.js", "prep-welcome.js", "prep-nudges.js", "prep-native.js", "prep-flash.js", "prep-teacher.js", "prep-ask.js", "prep-pro.js", "prep-social.js", "prep-source.js", "prep-decks.js", "prep-cards.js", "prep-create.js", "prep-qgen.js", "prep-import.js", "prep-tools.js", "prep-play.js", "prep-focus.js", "prep-mascot.js", "prep-mascot-pack.js", "prep-buddy.js"];
  // Optional files: a missing one (404, not yet shipped) is skipped instead of failing PrepNucleus.
  var OPTIONAL = { "prep-shuffle.js": 1, "prep-acct.js": 1, "prep-metrics.js": 1, "prep-daily.css": 1, "prep-goal.js": 1, "prep-goal.css": 1, "prep-cohort.js": 1, "prep-cohort.css": 1, "prep-voice.js": 1, "prep-bank-client.js": 1, "prep-reason.js": 1, "prep-tests.js": 1, "prep-nucleus360.js": 1, "prep-viewer.js": 1, "prep-ask.js": 1, "prep-setup.js": 1, "prep-rad.js": 1, "prep-motion.js": 1, "prep-tide.js": 1, "prep-nav.js": 1, "prep-ids.js": 1, "prep-sync.js": 1, "prep-pro.js": 1, "prep-social.js": 1, "prep-nudges.js": 1, "prep-qgen.js": 1, "prep-import.js": 1, "prep-tools.js": 1, "prep-timetable.js": 1, "prep-play.js": 1, "prep-focus.js": 1, "prep-welcome.js": 1, "prep-ob2.js": 1, "prep-ob2.css": 1, "prep-mascot.js": 1, "prep-mascot-pack.js": 1, "prep-buddy.js": 1, "prep-sound-spotify.js": 1, "prep-medigram-data.js": 1, "prep-medigram-media.js": 1, "prep-medigram-videos.js": 1, "prep-medigram.js": 1, "prep-sound-core.js": 1, "prep-sound-providers.js": 1, "prep-sound-player.js": 1, "prep-sound-native.js": 1, "prep-sound-system.js": 1, "prep-sound-web.js": 1, "prep-sound.js": 1, "prep-sound-player.css": 1, "study.js": 1, "study.css": 1, "study-core.js": 1, "study-ink.js": 1, "study-native.js": 1, "study-ink.css": 1, "study-select.js": 1, "study-select.css": 1, "study-pages.js": 1, "study-insert.js": 1, "study-library.js": 1, "study-media.js": 1 };
  // PrepReels (MediGram, flag smd_prep_medigram, default ON since 2026-11-17, requires smd_prep; "0" turns it off): loaded lazily only when on.
  var MG_CSS = ["prep-medigram.css"], MG_JS = ["prep-medigram-data.js", "prep-medigram-media.js", "prep-medigram-videos.js", "prep-medigram.js"];
  function mgOn() { try { var q = (G.location.search.match(/[?&]medigram=([^&]+)/) || [])[1]; if (q != null) return q === "1" || q === "on" || q === "true"; return enabled() && G.localStorage.getItem("smd_prep_medigram") !== "0"; } catch (e) { return false; } }
  // Sound (flag smd_prep_sound, default OFF, requires smd_prep): same lazy pattern: no Sound
  // file downloads while off. The Spotify mini-player is ON by default and independent of Sound
  // (owner 2026-10-31): only smd_prep_sound_spotify = "0" or ?spotify=0 leaves its files out.
  var SOUND_CSS = ["prep-sound.css", "prep-sound-player.css"], SOUND_JS = ["prep-sound-core.js", "prep-sound-providers.js", "prep-sound-player.js", "prep-sound-native.js", "prep-sound-system.js", "prep-sound-web.js", "prep-sound.js"];
  // Spotify is ON by default (owner 2026-10-31) and does not need Sound; it brings the shared player card with it.
  var SPOTIFY_CSS = ["prep-sound-player.css", "prep-sound-spotify.css"], SPOTIFY_JS = ["prep-sound-player.js", "prep-sound-spotify.js"];
  function soundOn() { try { var q = (G.location.search.match(/[?&]sound=([^&]+)/) || [])[1]; if (q != null) return enabled() && (q === "1" || q === "on" || q === "true"); return enabled() && G.localStorage.getItem("smd_prep_sound") === "1"; } catch (e) { return false; } }
  function spotifyOn() { try { var q = (G.location.search.match(/[?&]spotify=([^&]+)/) || [])[1]; if (q != null) return enabled() && (q === "1" || q === "on" || q === "true"); return enabled() && G.localStorage.getItem("smd_prep_sound_spotify") === "1"; } catch (e) { return false; } }
  /* Spotify is OFF by default (owner 2026-11-11, reversing 2026-10-31): it loads only once turned on in PrepNucleus
     Settings > Sound. loadSpotify() brings its files in at that moment, no restart needed. */
  function loadSpotify() {
    SPOTIFY_CSS.forEach(css);
    return SPOTIFY_JS.reduce(function (p, f) { return p.then(function () { return js(f); }); }, Promise.resolve());
  }
  // Study Studio (flag smd_study, default ON since 2026-11-15 like smd_prep, requires smd_prep; "0" turns it off): lazy like Sound; no study file downloads while off.
  function studyOn() { try { var q = (G.location.search.match(/[?&]study=([^&]+)/) || [])[1]; if (q != null) return enabled() && (q === "1" || q === "on" || q === "true"); return enabled() && G.localStorage.getItem("smd_study") !== "0"; } catch (e) { return false; } }
  // College cohort weekly leaderboards (flag smd_prep_cohort, default OFF, requires smd_prep): lazy-loaded only when on.
  var COHORT_CSS = ["prep-cohort.css"], COHORT_JS = ["prep-cohort.js"];
  function cohortOn() {
    try {
      if (!enabled()) return false;
      if (G.SMD_PREP_COHORT_FLAGS && G.SMD_PREP_COHORT_FLAGS.isOn) return G.SMD_PREP_COHORT_FLAGS.isOn();
      var q = (G.location.search.match(/[?&]cohort=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      return G.localStorage.getItem("smd_prep_cohort") === "1";
    } catch (e) { return false; }
  }
  var loading = null;

  function enabled() {
    try { var q = (G.location.search.match(/[?&]prep=([^&]+)/) || [])[1]; if (q != null) return q === "1" || q === "on" || q === "true"; return G.localStorage.getItem("smd_prep") !== "0"; } catch (e) { return true; }
  }
  function css(href) {
    if (G.document.querySelector('link[data-prep="' + href + '"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/" + href + "?v=" + V; l.setAttribute("data-prep", href);
    G.document.head.appendChild(l);
  }
  // async = false keeps the order; a retry re-adds only what did not load, so nothing runs twice. The engine files may
  // already be on the page (Tokós): each is skipped when its global exists.
  var done = {};
  function js(src) {
    if (done[src] || (src === "specialty-core.js" && G.SPECIALTY_CORE) || (src === "specialty-bank.js" && G.SPECIALTY && G.SPECIALTY.BANK) || (src === "prep-shuffle.js" && G.PREP_SHUFFLE)) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = G.document.createElement("script");
      s.src = "/" + src + "?v=" + V; s.async = false;
      s.onload = function () { done[src] = 1; res(); }; s.onerror = function () { if (OPTIONAL[src]) { done[src] = 1; res(); } else rej(new Error(src)); };
      G.document.head.appendChild(s);
    });
  }
  function load() {
    if (loading) return loading;
    var cssList = CSS.slice(), jsList = JS.slice();
    if (mgOn()) { cssList = cssList.concat(MG_CSS); jsList = jsList.concat(MG_JS); }
    if (soundOn()) { cssList = cssList.concat(SOUND_CSS); jsList = jsList.concat(SOUND_JS); }
    if (studyOn()) { cssList.push("study.css"); cssList.push("study-ink.css"); cssList.push("study-select.css"); jsList.push("study.js"); jsList.push("study-core.js"); jsList.push("study-ink.js"); jsList.push("study-select.js"); jsList.push("study-pages.js"); jsList.push("study-insert.js"); jsList.push("study-library.js"); jsList.push("study-media.js"); jsList.push("study-native.js"); }
    if (spotifyOn()) { cssList = cssList.concat(SPOTIFY_CSS); jsList = jsList.concat(SPOTIFY_JS.filter(function (f) { return jsList.indexOf(f) < 0; })); }
    if (cohortOn()) { cssList = cssList.concat(COHORT_CSS); jsList = jsList.concat(COHORT_JS); }
    cssList.forEach(css);
    loading = Promise.all(jsList.map(js)).then(function () { return G.PREP; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function fail() { try { if (G.PREP_STARTUP) G.PREP_STARTUP.abort(); } catch (e) {} try { if (G.toast) G.toast("PrepNucleus could not load. Check your connection and try again."); } catch (e) {} }
  // Full-screen loader with a medical fact while the files download (smd-loader.js), or the PrepNucleus startup logo reveal.
  function shown(p, opts) {
    var play = false;
    try { play = !!(G.PREP_STARTUP && G.PREP_STARTUP.willPlay && G.PREP_STARTUP.willPlay(opts)); } catch (e) {}
    try { if (G.PREP_STARTUP && G.PREP_STARTUP.noteOpen) G.PREP_STARTUP.noteOpen(); } catch (e) {}
    if (play) {
      G.PREP_STARTUP.play({ opts: opts, pending: true, pendingPromise: p });
      return p.then(function (v) { G.PREP_STARTUP.ready(); return v; }, function (e) { G.PREP_STARTUP.abort(); throw e; });
    }
    return G.SMD_LOADER ? G.SMD_LOADER.during(p, "PREP") : p;
  }
  function real() { return G.PREP && G.PREP !== stub ? G.PREP : null; }

  var stub = {
    // PrepNucleus opens (and loads its home) underneath the startup clip, so the clip fades into a ready screen.
    open: function (opts) { if (!enabled()) return false; shown(load().then(function () { var p = real(); if (!p) throw new Error("prep"); p.open(opts); return p.opened ? p.opened().then(null, function () {}) : null; }), opts).then(null, fail); return true; },
    isOpen: function () { return false; },
    back: function () { return false; },
    close: function () {}
  };
  // Test switch for the opt-in PrepNucleus flags inside the app (no address bar there):
  // stewardmd://prep-flags?sound=1&spotify=1&medigram=1 (0 turns one off). Only these three keys can be set.
  var FLAG_KEYS = { sound: "smd_prep_sound", spotify: "smd_prep_sound_spotify", medigram: "smd_prep_medigram" };
  function applyFlagLink(url) {
    var m = /^stewardmd:\/\/prep-flags\?(.*)$/.exec(String(url || "")); if (!m) return false;
    var n = 0;
    m[1].split("&").forEach(function (kv) { var p = kv.split("="), k = FLAG_KEYS[p[0]];
      if (k && (p[1] === "1" || p[1] === "0")) { try { G.localStorage.setItem(k, p[1]); n++; } catch (e) {} } });
    if (n) try { G.location.reload(); } catch (e) {}
    return n > 0;
  }
  try {
    var AppP = G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.App;
    if (AppP) AppP.addListener("appUrlOpen", function (d) { applyFlagLink(d && d.url); });
  } catch (e) {}
  G.PREP_LOADER = { load: load, loadSpotify: loadSpotify, spotifyOn: spotifyOn, enabled: enabled, V: V, CSS: CSS, JS: JS, applyFlagLink: applyFlagLink };
  if (!G.PREP) G.PREP = stub;
})(typeof window !== "undefined" ? window : this);
