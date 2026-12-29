/* clinix-sounds.js - CliniX listening courses: "Heart sounds" and "Lung sounds", one engine for both.
 * Owner 2026-12-16: "the heart sounds module is so boring ... build the best interactive heart sounds learning",
 * then the respiratory pack: the same experience for breath sounds. Both courses look and work the same.
 *
 * Lazy: loads with the other CliniX scripts, before clinix-screens.js, which routes these screens here:
 *   hs  / rs    Course home: progress ring, continue, reviews due, lessons, the listening test, drills, compare, glossary
 *   hsl / rsl   A lesson, one step at a time: read, then hear the recording it describes. A live trace scrolls as it plays,
 *               the whole clip sits below with its playhead. A drawing of one heartbeat (or one breath) shows where the
 *               sound falls. Then "What to remember" with a map of where to listen, and the pack's MCQs with instant
 *               feedback. The listening test (hs09, rs13) is the same screen: hear each sound, pick its name, see why.
 *   hsd / rsd   Drills on every single-finding recording: "Name the sound" and "Time the sound", 5 a round
 *   hsc / rsc   Compare two similar sounds side by side
 *   hsg / rsg   Glossary (terms in lesson text are tappable as well)
 *
 * CONTENT: every word, answer and timing comes from the owner's packs (clinix/heart-sounds/, clinix/lung-sounds/, built by
 * tools/clinix-ausc-pack.mjs). The drawings (timing of one cycle, where to listen) draw what
 * the pack states for each lesson and say they are drawings, not the recording. S1 and S2 are not labelled on the trace:
 * finding them automatically was tested and was not reliable enough to teach from.
 * AUDIO: clinix/<course>/audio/<lesson>/<clip>.mp4 (AAC only). In a build with SMD_REMOTE_MEDIA=1 the clips are not in the app;
 * SMD_REMOTE_MEDIA.resolve() loads each for a signed-in user and keeps it on the phone. Each lung clip carries its source,
 * shown behind the small "Sound attribution and license" line (smd-attrib.js).
 * Store: localStorage smd_clinix_hs_v1 / smd_clinix_rs_v1 (per person: wiped on sign-out with the other CliniX keys).
 * Flags: smd_clinix_heartsounds, smd_clinix_lungsounds (clinix-flags.js). Off: that course's row is hidden.
 * READ ALOUD (owner 2026-12-28, automatic 2026-12-29): a lesson step (and "What to remember") is read out
 * automatically on lesson start and on every Next/Back, with PrepNucleus Voice mode's reader,
 * SMD_SPEAK.say(..., { natural: true }) - the on-device Phonon voice, system voice only when Phonon cannot
 * run here, exactly as the presentation script read in clinix-screens.js. The tap that opens the lesson
 * (or taps Next/Back) unlocks audio first, so reading begins on the start screen itself. Stop reading
 * silences that step only; the next step reads again. The listening test's question steps and the quiz
 * are never read, so nothing gives an answer away, and reading and a recording never play together.
 */
(function (G) {
  "use strict";

  var GAPS = [1, 3, 7, 14, 30];    // spaced review, days after the last pass (the same gaps as the CliniX plan)
  var ROUND = 5;                   // recordings in one drill round
  var LEVELS = "0123456789abcdefghijklmnopqrstuvwxyz";

  /* ---------- the two courses ---------- */
  var COURSES = {
    heart: {
      id: "heart", pre: "hs", key: "smd_clinix_hs_v1", base: "/clinix/heart-sounds/", dataV: "hs3", flag: "smd_clinix_heartsounds",
      title: "Heart sounds", unit: "heartbeat", scope: 4, test: "hs09",
      groups: [["Start here", ["hs01"]], ["Valve murmurs", ["hs02", "hs03", "hs04", "hs05", "hs06"]], ["Extra heart sounds", ["hs07", "hs08", "hs13", "hs14"]],
        ["More conditions", ["hs10", "hs11", "hs12", "hs15", "hs16"]]],
      drill: ["hs01", "hs02", "hs03", "hs04", "hs05", "hs06", "hs07", "hs08", "hs10", "hs11", "hs12", "hs13", "hs14", "hs15", "hs16"],
      hero: "From normal lub-dub to every murmur that matters",
      tip: "Heart sounds are low-pitched and a phone speaker loses most of them.",
      nameCue: "Find S1 and S2 first. Then listen for what is added.",
      timeQ: "When does the extra sound come?", timeCue: "Find S1 and S2 first, then place the extra sound or murmur.",
      when: [["sys", "In systole", "Between S1 and S2"], ["early", "Early in diastole", "Starts soon after S2"], ["late", "Late in diastole", "Just before S1"]],
      // From each lesson's own timing line. Normal, continuous (PDA), two-timing (snap and click), triphasic (rub) and
      // ASD (murmur plus split S2) are left out of this drill.
      whenOf: { hs02: "sys", hs03: "sys", hs04: "sys", hs10: "sys", hs12: "sys", hs13: "sys", hs05: "early", hs06: "early", hs08: "early", hs07: "late" },
      pairs: [
        ["hs01", "hs02", 0],
        ["hs02", "hs03", "Both systolic. MR is a flat murmur filling systole at the apex. AS rises and falls and stops before S2, at the base."],
        ["hs02", "hs10", 0],
        ["hs03", "hs12", 0],
        ["hs05", "hs06", "Both diastolic. AR is high-pitched and fades from S2. MS is a low rumble after an opening snap, at the apex."],
        ["hs08", "hs07", "Both low extra sounds, best with the bell at the apex. S3 comes just after S2, S4 just before S1."],
        ["hs04", "hs03", "Both systolic at the base. The innocent murmur is soft and peaks early. AS is harsh and peaks later."],
        ["hs11", "hs10", 0],
        ["hs15", "hs01", 0]
      ],
      prep: { hs02: "rheumatic-heart-disease", hs03: "rheumatic-heart-disease", hs05: "rheumatic-heart-disease", hs06: "rheumatic-heart-disease",
        hs01: "cvs-exam", hs04: "cvs-exam", hs07: "cvs-exam", hs08: "congestive-cardiac-failure", hs13: "cvs-exam", hs14: "cvs-exam" },
      prepAll: ["cvs-exam", "Cardiovascular examination MCQs"],
      wave: "M0 20 H40 L44 8 L48 32 L52 20 H92 L95 12 L98 28 L101 20 H160 L164 8 L168 32 L172 20 H212 L215 12 L218 28 L221 20 H300"
    },
    lung: {
      id: "lung", pre: "rs", key: "smd_clinix_rs_v1", base: "/clinix/lung-sounds/", dataV: "rs2", flag: "smd_clinix_lungsounds",
      title: "Lung sounds", unit: "breath", scope: 6, test: "rs13",
      groups: [["Normal breath sounds", ["rs01", "rs02", "rs03", "rs04"]], ["Added sounds", ["rs05", "rs06", "rs07", "rs08", "rs09", "rs10"]],
        ["Putting it together", ["rs11", "rs12"]]],
      drill: ["rs01", "rs02", "rs03", "rs04", "rs05", "rs06", "rs07", "rs08", "rs09", "rs10"],
      hero: "Breath sounds, from normal to emergency",
      tip: "Breath sounds are soft, and a phone speaker loses much of them.",
      nameCue: "Listen to a few whole breaths. Is it normal, or is there an added sound?",
      timeQ: "When in the breath is the added sound?", timeCue: "Follow each breath in and out, then place the added sound.",
      when: [["in", "Mainly breathing in", "Inspiration"], ["out", "Mainly breathing out", "Expiration"], ["both", "Breathing in and out", "Both phases"]],
      // From each lesson's own timing line. Coarse crackles ("early inspiration, sometimes both") are left out of this drill.
      whenOf: { rs05: "out", rs07: "in", rs09: "in", rs06: "both", rs10: "both" },
      pairs: [["rs01", "rs03", 0], ["rs07", "rs08", 0], ["rs06", "rs05", 0], ["rs09", "rs05", 0], ["rs10", "rs07", 0]],   // 0: the first lesson's own "compare with" line
      prep: { rs01: "resp-exam", rs02: "resp-exam", rs03: "resp-exam", rs04: "resp-exam", rs05: "bronchial-asthma", rs06: "copd",
        rs07: "resp-exam", rs08: "pneumonia", rs09: "resp-exam", rs10: "pleural-effusion", rs11: "pneumonia", rs12: "pneumonia" },
      prepAll: ["resp-exam", "Respiratory examination MCQs"],
      wave: "M0 20 C20 20 30 6 60 8 C80 9 84 20 96 20 C104 20 108 26 120 26 C128 26 132 20 150 20 C170 20 180 6 210 8 C230 9 234 20 246 20 C254 20 258 26 270 26 C278 26 282 20 300 20"
    }
  };
  function courseOf(key) { key = String(key || ""); return key.indexOf("rs") === 0 ? COURSES.lung : key.indexOf("hs") === 0 ? COURSES.heart : null; }
  function order(c) { var o = []; c.groups.forEach(function (g) { o = o.concat(g[1]); }); return o; }

  /* ---------- pure helpers (exported for test/clinix-sounds.test.mjs) ---------- */
  function decodePeaks(s) {
    var out = new Array((s || "").length);
    for (var i = 0; i < out.length; i++) { var v = LEVELS.indexOf(s.charAt(i)); out[i] = v < 0 ? 0 : v / 35; }
    return out;
  }
  // The steps a learner walks: the core pass, or every step (the heart pack's second pass repeats each clip).
  function visibleSteps(lesson, full) {
    return ((lesson && lesson.steps) || []).filter(function (s) { return s.type !== "answer" && (full || !s.repeat); });
  }
  // What Read aloud says for one step: its title, then the words on the card. Question steps say nothing.
  function stepSayText(step, easy) {
    if (!step || step.type === "question") return "";
    var out = [step.title || ""];
    if (step.type === "text") {
      var sent = easy ? (step.sentences_easy && step.sentences_easy.length ? step.sentences_easy : [step.body_easy])
        : (step.sentences && step.sentences.length ? step.sentences : [step.body]);
      out = out.concat(sent || []);
    } else {
      out.push(easy ? step.cue_easy : step.cue);
      var lf = easy ? step.listen_for_easy : step.listen_for;
      if (lf) out.push("Listen for. " + lf);
    }
    return out.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }
  function summarySayText(lesson, easy) {
    if (!lesson) return "";
    var kp = (easy ? lesson.key_points_easy : lesson.key_points) || [];
    var out = ["What to remember."].concat(kp);
    [["Timing", lesson.timing], ["Pitch", lesson.pitch], ["Character", lesson.character], ["Best heard at", lesson.best_site],
     ["Position", lesson.position], ["Stethoscope", lesson.stethoscope]].forEach(function (r) {
      if (r[1] && !/^mixed$/i.test(r[1])) out.push(r[0] + ": " + r[1] + ".");
    });
    return out.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }
  function fmt(t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ":" + (t % 60 < 10 ? "0" : "") + (t % 60); }
  function dayNum(now) {
    try { if (!now && G.SMD_STUDY && G.SMD_STUDY.today) return G.SMD_STUDY.today(); } catch (e) {}
    var d = now ? new Date(now) : new Date();
    return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
  }
  // Spaced review after a pass: at least two thirds right moves to the next gap, less starts again from tomorrow.
  function nextReview(rev, score, total, today) {
    var i = rev ? rev[0] : -1;
    var good = total ? score / total >= 0.66 : true;
    var ni = good ? Math.min(i + 1, GAPS.length - 1) : 0;
    return [ni, today + GAPS[ni]];
  }
  function dueList(store, ids, today) {
    return ids.filter(function (id) { var r = store.rev[id]; return !!(r && r[1] <= today); });
  }
  // n clips for a round: different lessons first, never the same clip twice.
  function pickRound(clips, n, rnd) {
    rnd = rnd || Math.random;
    var pool = clips.slice(), out = [], used = {};
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    pool.forEach(function (c) { if (out.length < n && !used[c.lesson]) { used[c.lesson] = 1; out.push(c); } });
    pool.forEach(function (c) { if (out.length < n && out.indexOf(c) < 0) out.push(c); });
    return out;
  }
  function drillPool(c, index, mode) {
    return ((index && index.clips) || []).filter(function (x) {
      return c.drill.indexOf(x.lesson) >= 0 && (mode !== "time" || !!c.whenOf[x.lesson]);
    });
  }
  // Glossary terms as they are written in running text.
  var TERM_ALIAS = { "S1 / S2": null, "Bell of stethoscope": "bell", "Left lateral position": "left lateral", "Handgrip maneuver": "handgrip",
    "Diamond-shaped": "diamond", "Plateau-shaped": "plateau", "Crackles (crepitations)": "crackles", "Pleural friction rub": "pleural rub" };
  function aliasOf(term) { return Object.prototype.hasOwnProperty.call(TERM_ALIAS, term) ? TERM_ALIAS[term] : term; }
  function termRe(gloss) {
    var alts = [];
    (gloss || []).forEach(function (g) { var w = aliasOf(g.term); if (w) alts.push(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")); });
    alts.sort(function (a, b) { return b.length - a.length; });
    return alts.length ? new RegExp("\\b(" + alts.join("|") + ")\\b", "gi") : null;
  }
  function termFor(gloss, word) {
    var w = String(word || "").toLowerCase();
    for (var i = 0; i < (gloss || []).length; i++) { var a = aliasOf(gloss[i].term); if (a && a.toLowerCase() === w) return gloss[i]; }
    return null;
  }

  /* ---------- store (one per course) ---------- */
  var mem = {};
  function blank() { return { v: 1, easy: true, full: false, tip: 0, pos: {}, done: {}, best: {}, rev: {}, test: null, drill: { name: 0, time: 0 }, played: 0 }; }
  function load(c) {
    if (mem[c.id]) return mem[c.id];
    var m = null;
    try { m = JSON.parse(G.localStorage.getItem(c.key) || "null"); } catch (e) { m = null; }
    if (!m || m.v !== 1) m = blank();
    var b = blank();
    for (var k in b) if (!Object.prototype.hasOwnProperty.call(m, k)) m[k] = b[k];
    return (mem[c.id] = m);
  }
  function save(c) { try { G.localStorage.setItem(c.key, JSON.stringify(load(c))); } catch (e) {} }
  function wipe() {
    mem = {}; stop(); voiceStop();
    for (var k in COURSES) { try { G.localStorage.removeItem(COURSES[k].key); } catch (e) {} }
  }
  function flagOn(cid) {
    var c = COURSES[cid || "heart"];
    try { return !!(c && G.SMD_CLINIX_FLAGS && G.SMD_CLINIX_FLAGS.bool(c.flag)); } catch (e) { return false; }
  }

  /* ---------- data ---------- */
  var DATA = {};
  function dataOf(c) { return DATA[c.id] || (DATA[c.id] = { index: null, lessons: {}, pending: {} }); }
  function getJSON(c, path) {
    if (!G.fetch) return Promise.reject(new Error("no fetch"));
    return G.fetch(c.base + path + "?v=" + c.dataV).then(function (r) { if (!r || !r.ok) throw new Error("http " + (r && r.status)); return r.json(); });
  }
  function loadIndex(c) {
    var d = dataOf(c);
    if (d.index) return Promise.resolve(d.index);
    if (d.pending.index) return d.pending.index;
    return (d.pending.index = getJSON(c, "index.json").then(function (j) { d.index = j; delete d.pending.index; return j; },
      function (e) { delete d.pending.index; throw e; }));
  }
  function loadLesson(c, id) {
    var d = dataOf(c);
    if (d.lessons[id]) return Promise.resolve(d.lessons[id]);
    if (d.pending[id]) return d.pending[id];
    return (d.pending[id] = getJSON(c, "lessons/" + id + ".json").then(function (j) { d.lessons[id] = j; delete d.pending[id]; return j; },
      function (e) { delete d.pending[id]; throw e; }));
  }
  function meta(c, id) {
    var l = dataOf(c).index && dataOf(c).index.lessons;
    for (var i = 0; l && i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  /* ---------- the player: one audio element for both courses ---------- */
  var au = null, reg = {}, cur = { src: null, state: "idle", why: null }, opts = { loop: false, slow: false }, raf = 0, lastT = 0;
  function el() {
    if (au) return au;
    if (typeof G.Audio !== "function") return null;
    au = new G.Audio();
    au.preload = "auto";
    au.addEventListener("ended", function () { if (!au.loop) { cur.state = "ended"; sync(); } });
    au.addEventListener("pause", function () { if (cur.state === "playing") { cur.state = "paused"; sync(); } });
    au.addEventListener("error", function () { if (cur.src && cur.state !== "idle") { cur.state = "error"; cur.why = cur.why || "gone"; sync(); } });
    return au;
  }
  function urlFor(src) {
    var p = "/" + src, R = G.SMD_REMOTE_MEDIA;
    return R && R.resolve ? Promise.resolve(R.resolve(p)) : Promise.resolve(p);
  }
  function rate(a) {
    a.playbackRate = opts.slow ? 0.75 : 1;
    try { a.preservesPitch = true; a.webkitPreservesPitch = true; } catch (e) {}
    a.loop = !!opts.loop;
  }
  function start(src, at) {
    if (!src) return;
    var a = el();
    if (!a) return;
    if (cur.src === src && (cur.state === "paused" || cur.state === "ended") && a.getAttribute("src")) {
      if (cur.state === "ended") { try { a.currentTime = 0; } catch (e) {} }
      return play(a, src);
    }
    try { a.pause(); } catch (e) {}
    cur = { src: src, state: "loading", why: null };
    lastT = 0;
    sync();
    urlFor(src).then(function (u) {
      if (cur.src !== src || cur.state !== "loading") return;
      a.setAttribute("src", u);
      rate(a);
      if (at) { try { a.currentTime = at; } catch (e) {} }
      play(a, src);
    }, function (e) {
      if (cur.src !== src) return;
      cur.state = "error"; cur.why = (e && e.why) || "offline"; sync();
    });
  }
  function play(a, src) {
    rate(a);
    var pr;
    try { pr = a.play(); } catch (e) { pr = null; }
    cur.state = "playing"; sync(); loop();
    if (pr && pr.catch) pr.catch(function () { if (cur.src === src && cur.state === "playing") { cur.state = "paused"; sync(); } });
  }
  function pause() { if (au && cur.state === "playing") { try { au.pause(); } catch (e) {} cur.state = "paused"; sync(); } }
  function stop() {
    if (au) { try { au.pause(); } catch (e) {} }
    if (raf) { try { G.cancelAnimationFrame(raf); } catch (e) {} raf = 0; }
    if (cur.state === "playing" || cur.state === "loading") cur.state = "paused";
    sync();
  }
  function toggle(src) { if (cur.src === src && cur.state === "playing") pause(); else start(src); }
  function now() { return au && cur.src ? (au.currentTime || 0) : 0; }

  function players() { var d = G.document; return d ? d.querySelectorAll("#clinixRoot .cxhs-player") : []; }
  var BTN = { idle: ["play_arrow", "Play"], paused: ["play_arrow", "Play"], ended: ["replay", "Play again"], loading: ["hourglass_top", "Loading"], playing: ["pause", "Pause"], error: ["refresh", "Try again"] };
  var WHY = {
    signin: "Sign in to StewardMD to hear this recording.",
    offline: "Connect to the internet to load this recording. It stays on your phone after the first play.",
    gone: "This recording could not be loaded. Try again in a moment."
  };
  function sync() {
    var all = players();
    for (var i = 0; i < all.length; i++) {
      var p = all[i], mine = p.getAttribute("data-src") === cur.src, st = mine ? cur.state : "idle";
      p.setAttribute("data-state", st);
      var b = p.querySelector(".cxhs-play");
      if (b) {
        var lab = BTN[st] || BTN.idle;
        b.innerHTML = '<span class="material-symbols-rounded" aria-hidden="true">' + lab[0] + "</span>";
        b.setAttribute("aria-label", lab[1] + " the recording");
      }
      var m = p.querySelector(".cxhs-msg");
      if (m) { var err = mine && st === "error"; m.textContent = err ? (WHY[cur.why] || WHY.gone) : ""; m.hidden = !err; }
      var lp = p.querySelector('[data-act="cx-snd-loop"]'); if (lp) lp.setAttribute("aria-pressed", opts.loop ? "true" : "false");
      var sl = p.querySelector('[data-act="cx-snd-slow"]'); if (sl) sl.setAttribute("aria-pressed", opts.slow ? "true" : "false");
      drawPlayer(p, mine ? now() : 0, mine && st !== "idle" && st !== "error");
    }
  }
  function loop() {
    if (raf || !G.requestAnimationFrame) return;
    var step = function () {
      raf = 0;
      if (cur.state !== "playing" || !au) return;
      var t = now(), all = players(), mm = reg[cur.src];
      for (var i = 0; i < all.length; i++) {
        if (all[i].getAttribute("data-src") !== cur.src) continue;
        drawPlayer(all[i], t, true);
        if (mm && mm.markers && !all[i].hasAttribute("data-hide")) {
          for (var k = 0; k < mm.markers.length; k++) {
            var m = mm.markers[k];
            if ((lastT < m.at && t >= m.at) || (t < lastT && t >= m.at && t - m.at < 0.2)) flash(all[i], m.label);
          }
        }
      }
      lastT = t;
      raf = G.requestAnimationFrame(step);
    };
    raf = G.requestAnimationFrame(step);
  }
  function flash(p, text) {
    var f = p.querySelector(".cxhs-flash"); if (!f) return;
    f.textContent = text;
    f.classList.remove("cxhs-flash--on"); void f.offsetWidth; f.classList.add("cxhs-flash--on");
  }

  /* ---------- drawing the trace ---------- */
  function cssVar(node, name, dflt) {
    try { var v = G.getComputedStyle(node).getPropertyValue(name); return (v && v.trim()) || dflt; } catch (e) { return dflt; }
  }
  function fit(cv) {
    var dpr = Math.min(3, G.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return dpr;
  }
  function drawPlayer(p, t, active) {
    var m = reg[p.getAttribute("data-src")]; if (!m) return;
    var acc = cssVar(p, "--cxhs-acc", "#004e64"), faint = cssVar(p, "--cxhs-faint", "#c5d0d6"), grid = cssVar(p, "--cxhs-grid", "rgba(0,78,100,.1)"), mk = cssVar(p, "--cxhs-mark", "#c2410c");
    var sc = p.querySelector("canvas.cxhs-scope"), wv = p.querySelector("canvas.cxhs-wave");
    if (sc && sc.clientWidth) drawScope(sc, m, t, active, acc, grid);
    if (wv && wv.clientWidth) drawWave(wv, m, t, active, acc, faint, mk);
    var tm = p.querySelector(".cxhs-time"); if (tm) tm.textContent = fmt(active ? t : 0) + " / " + fmt(m.dur);
  }
  // Live trace: the last few seconds, newest at the right, on a moving 0.2 s grid (like ECG paper).
  function drawScope(cv, m, t, active, acc, grid) {
    var dpr = fit(cv), x = cv.getContext("2d"); if (!x) return;
    var w = cv.width, h = cv.height, mid = h / 2, pk = m.pk, per = 80, secs = m.scope || 4;
    x.clearRect(0, 0, w, h);
    var t0 = t - secs, pxs = w / secs;
    x.lineWidth = dpr; x.strokeStyle = grid;
    for (var g = Math.ceil(t0 * 5) / 5; g <= t; g += 0.2) {
      var gx = (g - t0) * pxs;
      x.globalAlpha = Math.abs(g - Math.round(g)) < 0.01 ? 1 : 0.4;
      x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, h); x.stroke();
    }
    x.globalAlpha = 1;
    x.beginPath(); x.moveTo(0, mid); x.lineTo(w, mid); x.stroke();
    if (!active) return;
    x.fillStyle = acc;
    var top = [], step = Math.max(1, Math.round(dpr));
    for (var px = 0; px <= w; px += step) {
      var tt = t0 + px / pxs;
      if (tt < 0) continue;
      var i = Math.floor(tt * per), a = i < pk.length ? pk[i] : 0;
      top.push([px, a * (mid - 3 * dpr)]);
    }
    if (top.length) {
      x.beginPath();
      x.moveTo(top[0][0], mid - top[0][1]);
      for (var k = 1; k < top.length; k++) x.lineTo(top[k][0], mid - top[k][1]);
      for (k = top.length - 1; k >= 0; k--) x.lineTo(top[k][0], mid + top[k][1]);
      x.closePath(); x.globalAlpha = 0.85; x.fill(); x.globalAlpha = 1;
    }
    x.beginPath(); x.arc(w - 4 * dpr, mid, 3.5 * dpr, 0, Math.PI * 2); x.fill();
  }
  // The whole clip: the played part in the accent, the rest faint, a mark where the pack says the murmur starts.
  function drawWave(cv, m, t, active, acc, faint, mk) {
    var dpr = fit(cv), x = cv.getContext("2d"); if (!x) return;
    var w = cv.width, h = cv.height, mid = h / 2, pk = m.pk, n = pk.length;
    x.clearRect(0, 0, w, h);
    var bw = Math.max(1, Math.round(2 * dpr)), gap = Math.max(1, Math.round(dpr)), cols = Math.floor(w / (bw + gap));
    var played = active ? Math.min(1, t / (m.dur || 1)) : 0;
    for (var i = 0; i < cols; i++) {
      var a0 = Math.floor(i / cols * n), a1 = Math.max(a0 + 1, Math.floor((i + 1) / cols * n)), v = 0;
      for (var j = a0; j < a1 && j < n; j++) if (pk[j] > v) v = pk[j];
      var bh = Math.max(dpr, v * (h - 6 * dpr));
      x.fillStyle = (i + 0.5) / cols <= played ? acc : faint;
      x.fillRect(i * (bw + gap), mid - bh / 2, bw, bh);
    }
    if (!(m.hideMarks)) (m.markers || []).forEach(function (mm) {
      var mx = Math.round(mm.at / m.dur * w);
      x.fillStyle = mk;
      x.beginPath(); x.moveTo(mx - 5 * dpr, 0); x.lineTo(mx + 5 * dpr, 0); x.lineTo(mx, 7 * dpr); x.closePath(); x.fill();
      x.fillRect(mx - dpr / 2, 7 * dpr, Math.max(1, dpr), h - 7 * dpr);
    });
    if (active) { x.fillStyle = acc; x.fillRect(Math.min(w - 2 * dpr, played * w), 0, 2 * dpr, h); }
  }
  function mount(host) {
    var ps = host.querySelectorAll(".cxhs-player");
    for (var i = 0; i < ps.length; i++) {
      (function (p) {
        var wv = p.querySelector("canvas.cxhs-wave");
        if (wv) wv.addEventListener("click", function (e) {
          var src = p.getAttribute("data-src"), m = reg[src]; if (!m) return;
          var r = wv.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))), at = f * m.dur;
          if (cur.src === src && au && au.getAttribute("src") && cur.state !== "error" && cur.state !== "loading") {
            try { au.currentTime = at; } catch (er) {}
            lastT = at;
            if (cur.state !== "playing") start(src); else sync();
          } else start(src, at);
        });
      })(ps[i]);
    }
    sync();
    if (cur.state === "playing") loop();
  }
  var resizeWired = false;
  function wireResize() {
    if (resizeWired || !G.addEventListener) return;
    resizeWired = true;
    G.addEventListener("resize", function () { sync(); });
  }

  /* ---------- read aloud: PrepNucleus Voice mode's reader (SMD_SPEAK natural), automatic ---------- */
  // curKey/curText: the step on screen. autoKey: the step automatic reading already handled (running,
  // finished or failed), so a repaint never restarts it. mutedKey: the step the learner stopped (Stop
  // reading, or pressing play on the recording) - that step stays silent, the next step reads again.
  // pending: automatic reading is waiting on the voice (first download / audio unlock); the first tap
  // anywhere in the lesson unlocks audio and, if the start was blocked, starts it then.
  var voice = { run: null, dl: null, curKey: null, curText: "", autoKey: null, mutedKey: null, pending: null, toasted: false };
  function voiceStop() {
    voice.pending = null;
    if (!voice.run) return;
    voice.run = null; voice.dl = null;
    try { if (G.SMD_SPEAK) G.SMD_SPEAK.stop(); } catch (e) {}
  }
  function voiceClear() { voiceStop(); voice.curKey = null; voice.curText = ""; voice.autoKey = null; voice.mutedKey = null; }
  // Inside the tap that opens the lesson / moves a step: iOS lets audio start only from a tap, so the
  // entry tap itself unlocks the voice and reading then begins on the start screen with no second tap.
  function voiceUnlock() { try { if (G.SMD_SPEAK && G.SMD_SPEAK.unlock) G.SMD_SPEAK.unlock(); } catch (e) {} }
  var unlockWired = false;
  function wireVoiceUnlock() {
    if (unlockWired || !G.document || !G.document.addEventListener) return;
    unlockWired = true;
    G.document.addEventListener("pointerdown", function (e) {
      if (!voice.pending) return;
      var root = G.document.getElementById("clinixRoot");
      if (!root || !e.target || !root.contains(e.target)) return;
      voiceUnlock();
      var p = voice.pending;
      if (p && p.blocked && !voice.run && voice.curKey === p.key && voice.mutedKey !== p.key) {
        voice.pending = null; voice.autoKey = null; autoRead(p.key, p.text, p.after);
      }
    }, true);
  }
  function voicePaint() {
    var root = G.document && G.document.getElementById("clinixRoot"); if (!root) return;
    var on = !!voice.run, pct = voice.dl;
    var btn = root.querySelector('[data-act="cx-snd-read"]');
    if (btn) {
      btn.setAttribute("aria-pressed", String(on));
      btn.classList.toggle("cxhs-read--on", on);
      btn.innerHTML = ic(on ? "stop_circle" : "record_voice_over") + "<span>" + (on ? "Stop reading" : "Read aloud") + "</span>";
    }
    var dl = root.querySelector(".cxhs-dl");
    if (dl) {
      dl.hidden = pct == null;
      var fill = dl.querySelector(".cxhs-dl-fill"), t = dl.querySelector(".cxhs-dl-pct");
      if (fill) fill.style.width = Math.round((pct || 0) * 100) + "%";
      if (t) t.textContent = Math.round((pct || 0) * 100) + "%";
    }
  }
  function readBtn() {
    var on = !!voice.run;
    return '<button type="button" class="cxhs-read' + (on ? " cxhs-read--on" : "") + '" data-act="cx-snd-read" aria-pressed="' + on + '">' +
      ic(on ? "stop_circle" : "record_voice_over") + "<span>" + (on ? "Stop reading" : "Read aloud") + "</span></button>";
  }
  // First use only: the one-time natural voice download, as in PrepNucleus Voice mode. The lesson stays
  // fully usable while it downloads; reading starts by itself when the voice is ready.
  function readDl() {
    var pct = voice.dl;
    return '<div class="cxhs-dl" role="status"' + (pct == null ? " hidden" : "") + '><div class="cxhs-dl-t"><b>Getting the natural voice</b>' +
      '<span>One time, 65 MB. Reading starts when it is ready. <span class="cxhs-dl-pct">' + Math.round((pct || 0) * 100) + '%</span></span></div>' +
      '<div class="cxhs-dl-bar"><div class="cxhs-dl-fill" style="width:' + Math.round((pct || 0) * 100) + '%"></div></div></div>';
  }
  // Start reading one step. auto: started by opening/moving, not by the pill - a failure then waits for
  // the first tap instead of nagging, and toasts at most once. after: run when the read finishes by
  // itself (Next into a listen step then plays its recording, as Next always did, never over the voice).
  function readStart(key, text, auto, after) {
    var SP = G.SMD_SPEAK;
    if (!SP || !text) {
      if (auto && !SP) {   // no reader at all: say so once, and do not hold the recording hostage
        if (!voice.toasted) { voice.toasted = true; X.toast("Reading aloud is not available on this device"); }
        if (after) after();
      } else if (!auto) X.toast("Reading aloud is not available on this device");
      return;
    }
    stop();   // never talk over the recording
    var run = {}; voice.run = run; voice.dl = null;
    if (auto) voice.pending = { key: key, text: text, after: after, blocked: false };
    voicePaint();
    SP.say(text, { natural: true, rate: 0.95, onProgress: function (p) { if (voice.run !== run) return; voice.dl = p; voicePaint(); } })
      .then(function () {
        if (voice.run !== run) return;
        voice.run = null; voice.dl = null; voice.pending = null; voicePaint();
        if (after && voice.curKey === key && voice.mutedKey !== key) after();
      }, function () {
        if (voice.run !== run) return;
        voice.run = null; voice.dl = null; voicePaint();
        if (auto) {
          voice.pending = { key: key, text: text, after: after, blocked: true };
          if (!voice.toasted) { voice.toasted = true; X.toast("Tap anywhere and reading will start"); }
        } else X.toast("Reading aloud is not available on this device");
      });
  }
  // Automatic reading for the step now on screen. Called on every lesson render; the guards make it
  // start once per step - on lesson start, on Next/Back, and on "What to remember" - and never again
  // for a step already read, finished, or stopped by the learner.
  function autoRead(key, text, after) {
    voice.curKey = key; voice.curText = text || "";
    if (voice.mutedKey && voice.mutedKey !== key) voice.mutedKey = null;   // a stop silences that step only
    if (!text) { voice.autoKey = null; voiceStop(); return; }   // question steps: silence, no answer given away
    if (voice.autoKey === key || voice.mutedKey === key) return;
    voice.autoKey = key;
    wireVoiceUnlock();
    readStart(key, text, true, after);
  }
  function readToggle(text) {
    if (voice.run) { voice.mutedKey = voice.curKey; voiceStop(); voicePaint(); return; }
    voice.mutedKey = null; voice.autoKey = voice.curKey;
    voiceUnlock();   // inside the tap: iOS lets audio start only from a tap
    readStart(voice.curKey, text, false, null);
  }

  /* ---------- markup ---------- */
  var X = null, K = null;   // the screens' helpers (ic, esc, header, ...) and the current course, set on every render
  function ic(n) { return X.ic(n); }
  function esc(s) { return X.esc(s); }
  function credit(audio) {
    var cr = audio && audio.credit && dataOf(K).index && dataOf(K).index.credits && dataOf(K).index.credits[audio.credit];
    if (!cr || !G.SMD_ATTRIB) return "";
    return G.SMD_ATTRIB.link({ cr: cr.cr, li: cr.li, u: cr.u, audio: 1 }, "cxhs-attrib");
  }
  function player(audio, o) {
    o = o || {};
    reg[audio.src] = { dur: audio.dur, pk: decodePeaks(audio.peaks), markers: audio.markers || [], scope: K.scope, hideMarks: !!o.hide };
    var label = o.label || "the recording";
    var marks = (!o.hide && audio.markers && audio.markers.length) ? '<div class="cxhs-marks">' + audio.markers.map(function (m) {
      return '<span class="cxhs-mk">' + ic("arrow_drop_down") + "<span>" + esc(m.label) + " (" + fmt(m.at) + ")</span></span>";
    }).join("") + "</div>" : "";
    return '<div class="cxhs-player" data-src="' + esc(audio.src) + '"' + (o.hide ? " data-hide" : "") + ' data-state="idle">' +
      '<div class="cxhs-scope-wrap"><canvas class="cxhs-scope" role="img" aria-label="Live trace of ' + esc(label) + ' as it plays"></canvas>' +
      '<div class="cxhs-flash" aria-live="polite"></div><div class="cxhs-scope-hint">Press play. The trace moves as you listen.</div></div>' +
      '<canvas class="cxhs-wave" role="img" aria-label="Whole recording. Tap a point to jump there."></canvas>' + marks +
      '<div class="cxhs-ctl">' +
        '<button type="button" class="cxhs-play" data-act="cx-snd-play" data-src="' + esc(audio.src) + '" aria-label="Play the recording">' + ic("play_arrow") + "</button>" +
        '<span class="cxhs-time">0:00 / ' + fmt(audio.dur) + "</span>" +
        '<span class="cxhs-sp"></span>' +
        '<button type="button" class="cxhs-tog" data-act="cx-snd-slow" aria-pressed="' + (opts.slow ? "true" : "false") + '">' + ic("slow_motion_video") + "<span>Slow</span></button>" +
        '<button type="button" class="cxhs-tog" data-act="cx-snd-loop" aria-pressed="' + (opts.loop ? "true" : "false") + '">' + ic("repeat") + "<span>Repeat</span></button>" +
      "</div>" +
      '<div class="cxhs-msg" role="status" hidden></div>' + (o.hide ? "" : credit(audio)) + "</div>";
  }

  /* ---------- drawings: one cycle, and where to listen ---------- */
  function svgFig(vb, aria, body, cap) {
    return '<figure class="cxhs-dg"><svg viewBox="' + vb + '" role="img" aria-label="' + esc(aria) + '">' + body + "</svg><figcaption>" + esc(cap) + "</figcaption></figure>";
  }
  var DRAWN = ". A drawing of the timing, not this recording.";
  // One heartbeat: S1, systole, S2, diastole, and where this lesson's sound falls (timing from the pack).
  function heartBeat(id) {
    var y = 78, s1 = 34, s2 = 150, s1b = 290;
    var bar = function (cx, hh, cls) { return '<rect class="' + (cls || "cxhs-dg-s") + '" x="' + (cx - 4) + '" y="' + (y - hh) + '" width="8" height="' + hh + '" rx="2"/>'; };
    var lab = function (cx, t, cls) { return '<text x="' + cx + '" y="' + (y + 16) + '" class="' + (cls || "cxhs-dg-l") + '" text-anchor="middle">' + t + "</text>"; };
    var extra = "", note = "";
    if (id === "hs02") { extra = '<rect class="cxhs-dg-m" x="' + (s1 + 7) + '" y="' + (y - 26) + '" width="' + (s2 - s1 - 14) + '" height="26" rx="2"/>'; note = "Flat murmur from S1 right up to S2"; }
    else if (id === "hs03") { extra = '<path class="cxhs-dg-m" d="M' + (s1 + 10) + " " + y + " L" + ((s1 + s2) / 2 - 2) + " " + (y - 34) + " L" + (s2 - 14) + " " + y + ' Z"/>'; note = "Rises then falls (diamond), ends before S2"; }
    else if (id === "hs04") { extra = '<path class="cxhs-dg-m" d="M' + (s1 + 10) + " " + y + " L" + (s1 + 34) + " " + (y - 18) + " L" + (s1 + 80) + " " + y + ' Z"/>'; note = "Soft, peaks early in systole"; }
    else if (id === "hs05") { extra = '<path class="cxhs-dg-m" d="M' + (s2 + 7) + " " + y + " L" + (s2 + 7) + " " + (y - 30) + " L" + (s2 + 104) + " " + y + ' Z"/>'; note = "Starts at S2 and fades through diastole"; }
    else if (id === "hs06") {
      var r = "M" + (s2 + 40) + " " + y;
      for (var k = 0; k < 12; k++) r += " L" + (s2 + 44 + k * 8) + " " + (y - (k % 2 ? 6 : 13));
      r += " L" + (s2 + 136) + " " + y + " Z";
      extra = bar(s2 + 26, 30, "cxhs-dg-x") + '<path class="cxhs-dg-m" d="' + r + '"/>' + lab(s2 + 26, "OS", "cxhs-dg-l cxhs-dg-lx");
      note = "Opening snap (OS) after S2, then a low rumble";
    }
    else if (id === "hs08") { extra = bar(s2 + 32, 22, "cxhs-dg-x") + lab(s2 + 32, "S3", "cxhs-dg-l cxhs-dg-lx"); note = "Extra low sound just after S2"; }
    else if (id === "hs07") { extra = bar(s1b - 24, 22, "cxhs-dg-x") + lab(s1b - 24, "S4", "cxhs-dg-l cxhs-dg-lx"); note = "Extra low sound just before S1"; }
    else if (id === "hs01") { note = "Normal: S1 starts systole, S2 starts diastole"; }
    else if (id === "hs10") { extra = '<rect class="cxhs-dg-m" x="' + (s1 + 7) + '" y="' + (y - 28) + '" width="' + (s2 - s1 - 14) + '" height="28" rx="2"/>'; note = "Harsh murmur from S1 right up to S2 (pansystolic)"; }
    else if (id === "hs11") { extra = '<path class="cxhs-dg-m" d="M' + (s1 + 7) + " " + y + " L" + s2 + " " + (y - 32) + " L" + (s1b - 7) + " " + y + ' Z"/>'; note = "Continuous murmur through systole and diastole, loudest at S2"; }
    else if (id === "hs12") { extra = '<path class="cxhs-dg-m" d="M' + (s1 + 12) + " " + y + " L" + ((s1 + s2) / 2) + " " + (y - 32) + " L" + (s2 - 12) + " " + y + ' Z"/>'; note = "Diamond-shaped ejection murmur in systole"; }
    else if (id === "hs13") { var ck = s1 + 70; extra = bar(ck, 26, "cxhs-dg-x") + lab(ck, "C", "cxhs-dg-l cxhs-dg-lx") + '<rect class="cxhs-dg-m" x="' + (ck + 6) + '" y="' + (y - 16) + '" width="' + (s2 - ck - 12) + '" height="16" rx="2"/>'; note = "Click (C) in mid to late systole, then a late systolic murmur"; }
    else if (id === "hs14") { extra = bar(s1 + 18, 24, "cxhs-dg-x") + lab(s1 + 20, "EC", "cxhs-dg-l cxhs-dg-lx") + bar(s2 + 22, 24, "cxhs-dg-x") + lab(s2 + 24, "OS", "cxhs-dg-l cxhs-dg-lx"); note = "Ejection click (EC) just after S1; opening snap (OS) just after S2"; }
    else if (id === "hs15") {
      var zz = function (a, len) { var d = "M" + a + " " + (y - 4); for (var q = 0; q < len; q += 6) d += " L" + (a + q + 3) + " " + (y - 20) + " L" + (a + q + 6) + " " + (y - 4); return '<path class="cxhs-dg-w" d="' + d + '"/>'; };
      extra = zz(s1 + 24, 60) + zz(s2 + 14, 36) + zz(s1b - 50, 30); note = "Three scratchy parts: systole, early diastole and atrial contraction";
    }
    else if (id === "hs16") { extra = '<path class="cxhs-dg-m" d="M' + (s1 + 14) + " " + y + " L" + ((s1 + s2) / 2 - 6) + " " + (y - 18) + " L" + (s2 - 18) + " " + y + ' Z"/>' + bar(s2 + 12, 30) + '<text x="' + (s2 + 12) + '" y="' + (y - 36) + '" class="cxhs-dg-l cxhs-dg-lx" text-anchor="middle">P2</text>'; note = "Soft ejection murmur, and S2 split into two (A2, P2) with the gap fixed"; }
    else return "";
    var br = function (x1, x2, t) { return '<path class="cxhs-dg-br" d="M' + x1 + " 24 L" + x1 + " 18 L" + x2 + " 18 L" + x2 + ' 24"/><text x="' + ((x1 + x2) / 2) + '" y="13" class="cxhs-dg-t" text-anchor="middle">' + t + "</text>"; };
    return svgFig("0 0 320 100", "Diagram of one heartbeat. " + note,
      br(s1 + 6, s2 - 6, "Systole") + br(s2 + 6, s1b - 6, "Diastole") +
      '<line class="cxhs-dg-base" x1="8" y1="' + y + '" x2="312" y2="' + y + '"/>' +
      extra + bar(s1, 40) + bar(s2, 34) + bar(s1b, 40) + lab(s1, "S1") + lab(s2, "S2") + lab(s1b, "S1"), note + DRAWN);
  }
  // One breath: breathing in, then out, with the lesson's I:E ratio and where the added sound sits (timing from the pack).
  function breath(id) {
    var y = 80, x0 = 14, insp = 150, gap = 0, exp = 50, ih = 40, eh = 24, soft = false, add = "", note = "";
    if (id === "rs01") { note = "Breathing in is about 3 times longer than breathing out"; }
    else if (id === "rs02") { insp = 120; exp = 120; ih = 36; eh = 36; note = "Breathing in and out about equal"; }
    else if (id === "rs03") { insp = 100; gap = 20; exp = 130; ih = 44; eh = 50; note = "Loud; breathing out as long or longer, with a gap between"; }
    else if (id === "rs04") { soft = true; note = "Same timing as vesicular, but softer (diminished) or rougher (harsh)"; }
    else if (id === "rs05") { note = "Musical whistle mostly while breathing out"; }
    else if (id === "rs06") { note = "Low snoring sound breathing in and out"; }
    else if (id === "rs07") { note = "Fine crackles late in breathing in"; }
    else if (id === "rs08") { note = "Coarse crackles early in breathing in"; }
    else if (id === "rs09") { note = "Harsh noise mainly while breathing in"; }
    else if (id === "rs10") { note = "Creaking in both breathing in and out"; }
    else return "";
    var xi = x0, xe = x0 + insp + gap, xend = xe + exp;
    var hump = function (a, len, hh, cls) { return '<path class="' + cls + '" d="M' + a + " " + y + " Q" + (a + len * 0.5) + " " + (y - hh * 2) + " " + (a + len) + " " + y + ' Z"/>'; };
    var wavy = function (a, len, yy, amp, stepw) { var d = "M" + a + " " + yy; for (var q = a; q < a + len; q += stepw) d += " Q" + (q + stepw / 4) + " " + (yy - amp) + " " + (q + stepw / 2) + " " + yy + " T" + (q + stepw) + " " + yy; return '<path class="cxhs-dg-w" d="' + d + '"/>'; };
    var dots = function (a, len, n, r) { var s = ""; for (var q = 0; q < n; q++) s += '<circle class="cxhs-dg-dot" cx="' + (a + (q + 0.5) * len / n) + '" cy="' + (y - 14 - (q % 2) * 7) + '" r="' + r + '"/>'; return s; };
    var zig = function (a, len, yy) { var d = "M" + a + " " + yy; for (var q = 0; q < len; q += 8) d += " L" + (a + q + 4) + " " + (yy - 8) + " L" + (a + q + 8) + " " + yy; return '<path class="cxhs-dg-w" d="' + d + '"/>'; };
    if (id === "rs05") add = wavy(xe + 4, exp - 8, y - 26, 6, 10);
    if (id === "rs06") add = wavy(xi + 10, insp - 20, y - 22, 5, 18) + wavy(xe + 4, exp - 8, y - 22, 5, 18);
    if (id === "rs07") add = dots(xi + insp * 0.55, insp * 0.42, 7, 2.2);
    if (id === "rs08") add = dots(xi + insp * 0.06, insp * 0.42, 5, 4);
    if (id === "rs09") add = zig(xi + 8, insp - 16, y - 30);
    if (id === "rs10") add = zig(xi + 20, insp - 40, y - 20) + zig(xe + 6, exp - 12, y - 20);
    var br = function (a, b, t) { return '<path class="cxhs-dg-br" d="M' + a + " 24 L" + a + " 18 L" + b + " 18 L" + b + ' 24"/><text x="' + ((a + b) / 2) + '" y="13" class="cxhs-dg-t" text-anchor="middle">' + t + "</text>"; };
    var body = br(xi + 2, xi + insp - 2, "In") + br(xe + 2, xend - 2, "Out") +
      '<line class="cxhs-dg-base" x1="6" y1="' + y + '" x2="314" y2="' + y + '"/>' +
      (soft ? hump(xi, insp, ih, "cxhs-dg-ghost") + hump(xe, exp, eh, "cxhs-dg-ghost") + hump(xi, insp, ih * 0.45, "cxhs-dg-s") + hump(xe, exp, eh * 0.45, "cxhs-dg-s")
        : hump(xi, insp, ih, "cxhs-dg-s cxhs-dg-soft") + hump(xe, exp, eh, "cxhs-dg-s cxhs-dg-soft")) + add +
      '<text x="' + (xi + insp / 2) + '" y="' + (y + 16) + '" class="cxhs-dg-l" text-anchor="middle">Inspiration</text>' +
      '<text x="' + (xe + exp / 2) + '" y="' + (y + 16) + '" class="cxhs-dg-l" text-anchor="middle">Expiration</text>';
    return svgFig("0 0 320 100", "Diagram of one breath. " + note, body, note + DRAWN);
  }
  function cycle(id) { return K.id === "lung" ? breath(id) : heartBeat(id); }

  // Where to listen: a front view (and for the lungs a back view) with the pack's best site marked.
  var HEART_AREAS = { A: [44, 38, "Aortic area: 2nd right space"], P: [76, 38, "Pulmonary area: 2nd left space"], E: [78, 56, "3rd or 4th left space"],
    T: [66, 76, "Lower left sternal edge"], M: [94, 88, "Apex"] };
  var HEART_SITE = { hs01: ["M", "A", "P"], hs02: ["M"], hs03: ["A"], hs04: ["A", "P"], hs05: ["E"], hs06: ["M"], hs07: ["M"], hs08: ["M"],
    hs10: ["T"], hs11: ["P"], hs12: ["T", "M"], hs13: ["M"], hs14: ["M", "A"], hs15: ["T"], hs16: ["P"] };
  var LUNG_SITE = { rs01: "periph", rs02: "bv", rs03: "trachea", rs04: "periph", rs05: "periph", rs06: "central", rs07: "bases", rs08: "periph", rs09: "neck", rs10: "lateral" };
  function torso(dx, label, inner) {
    return '<g transform="translate(' + dx + ' 0)"><path class="cxhs-mp-body" d="M44 6 h32 v10 c18 2 34 8 38 20 l4 76 h-116 l4 -76 c4 -12 20 -18 38 -20 z"/>' + inner +
      '<text x="60" y="126" class="cxhs-dg-l" text-anchor="middle">' + label + "</text></g>";
  }
  function siteMap(id, site) {
    if (K.id === "heart") {
      var on = HEART_SITE[id]; if (!on) return "";
      var dots = "", names = [];
      for (var k in HEART_AREAS) {
        var a = HEART_AREAS[k], hot = on.indexOf(k) >= 0;
        dots += '<circle class="' + (hot ? "cxhs-mp-hot" : "cxhs-mp-dot") + '" cx="' + a[0] + '" cy="' + a[1] + '" r="' + (hot ? 7 : 3.5) + '"/>';
        if (hot) names.push(a[2]);
      }
      var heart = '<path class="cxhs-mp-organ" d="M52 46 c10 -8 30 -6 40 6 c8 10 8 26 0 36 l-6 4 c-10 2 -24 -2 -32 -12 c-6 -8 -8 -24 -2 -34 z"/><rect class="cxhs-mp-bone" x="56" y="18" width="8" height="64" rx="3"/>';
      return svgFig("0 0 120 132", "Where to listen: " + (site || names.join(", ")), torso(0, "Front", heart + dots), "Best heard at: " + (site || names.join(", ")) + ". A drawing.");
    }
    var z = LUNG_SITE[id]; if (!z) return "";
    var lungsF = '<path class="cxhs-mp-organ" d="M54 22 c-10 4 -30 14 -34 40 l-2 40 c10 4 26 4 34 0 z M66 22 c10 4 30 14 34 40 l2 40 c-10 4 -26 4 -34 0 z"/>';
    var lungsB = '<path class="cxhs-mp-organ" d="M54 20 c-10 4 -32 14 -36 42 l-2 44 c12 4 28 4 36 0 z M66 20 c10 4 32 14 36 42 l2 44 c-12 4 -28 4 -36 0 z"/>';
    var hot = function (d) { return '<path class="cxhs-mp-zone" d="' + d + '"/>'; };
    var front = "", backz = "", trachea = '<rect class="cxhs-mp-bone" x="57" y="4" width="6" height="22" rx="3"/>';
    if (z === "periph") { front = hot("M30 50 c-6 14 -8 34 -8 50 c8 3 18 3 26 0 l0 -54 z M90 50 c6 14 8 34 8 50 c-8 3 -18 3 -26 0 l0 -54 z"); backz = hot("M28 46 c-6 16 -10 36 -10 56 c10 3 22 3 32 0 l0 -58 z M92 46 c6 16 10 36 10 56 c-10 3 -22 3 -32 0 l0 -58 z"); }
    else if (z === "bv") { front = hot("M44 26 h12 v22 h-12 z M64 26 h12 v22 h-12 z"); backz = hot("M48 30 h24 v34 h-24 z"); }
    else if (z === "trachea") { front = hot("M54 2 h12 v30 h-12 z"); }
    else if (z === "neck") { front = hot("M50 0 h20 v24 h-20 z"); }
    else if (z === "central") { front = hot("M42 36 h36 v30 h-36 z"); backz = hot("M42 34 h36 v30 h-36 z"); }
    else if (z === "bases") { front = hot("M22 82 h30 v20 c-10 3 -22 3 -30 0 z M68 82 h30 v20 c-8 3 -20 3 -30 0 z"); backz = hot("M18 82 h34 v24 c-12 3 -24 3 -34 0 z M68 82 h34 v24 c-10 3 -22 3 -34 0 z"); }
    else if (z === "lateral") { front = hot("M16 70 h14 v34 h-14 z M90 70 h14 v34 h-14 z"); backz = hot("M14 72 h14 v34 h-14 z M92 72 h14 v34 h-14 z"); }
    return svgFig("0 0 250 132", "Where to listen: " + site, torso(0, "Front", lungsF + trachea + front) + torso(130, "Back", lungsB + backz), "Best heard: " + site + ". A drawing.");
  }

  // Text with glossary terms made tappable (the first time each appears on the screen).
  var seen = {};
  function gloss(text) {
    var s = esc(text || ""), ix = dataOf(K).index, re = ix && termRe(ix.glossary);
    if (!re) return s;
    return s.replace(re, function (w) {
      var k = w.toLowerCase(); if (seen[k]) return w; seen[k] = 1;
      return '<button type="button" class="cxhs-term" data-act="cx-snd-term" data-term="' + esc(w) + '">' + w + "</button>";
    });
  }
  function loading(host, title) { host.innerHTML = X.header(title || K.title) + '<div class="cxhs cxhs-load" aria-busy="true" aria-label="Loading"><i></i><i></i><i></i></div>'; }
  function failed(host, title) {
    host.innerHTML = X.header(title || K.title) + '<div class="cxhs"><div class="cxhs-card cxhs-empty">' + ic("wifi_off") +
      "<b>This could not open</b><span>Check the connection and try again.</span>" +
      '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-retry">Try again</button></div></div>';
  }
  // Load what a screen needs, then repaint if the learner is still on it.
  function need(host, key, ps, title) {
    loading(host, title);
    Promise.all(ps).then(function () { if (X && X.top() === key) X.repaint(); }, function () { if (X && X.top() === key) failed(host, title); });
  }

  /* ---------- per-course screen state ---------- */
  var S = {};
  function ss(c) { return S[c.id] || (S[c.id] = { L: { id: null, phase: "steps", q: 0, picked: null, score: 0, review: false, test: { picks: {}, right: 0 } }, D: { mode: "name", list: [], i: 0, picked: null, right: 0 }, C: { pair: 0 } }); }

  /* ---------- screen: course home ---------- */
  function renderHub(host) {
    var c = K, d = dataOf(c);
    if (!d.index) return need(host, c.pre, [loadIndex(c)]);
    var st = load(c), t = dayNum(), ids = order(c), done = ids.filter(function (id) { return st.done[id]; }).length, due = dueList(st, ids, t);
    var nextId = null, resume = null;
    ids.forEach(function (id) { if (!nextId && !st.done[id]) nextId = id; });
    ids.forEach(function (id) { if (!resume && st.pos[id] && st.pos[id].i > 0 && !st.done[id]) resume = id; });
    var goId = resume || nextId, gm = goId && meta(c, goId), tm = meta(c, c.test);
    var all = done === ids.length;
    var h = X.header(c.title, "Listen, learn, then test your ear") + '<div class="cxhs">';
    h += '<section class="cxhs-hero"><div class="cxhs-hero-top">' + ring(done, ids.length) +
      '<div class="cxhs-hero-txt"><b>' + esc(all ? "Every lesson done" : done ? "Lessons done" : c.hero) + "</b>" +
      "<span>" + esc(all ? "Keep your ear sharp with the drills and the listening test." : "Real recordings. Each lesson explains a sound, then lets you hear it.") + "</span></div></div>" +
      '<svg class="cxhs-beat" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true"><path d="' + c.wave + '"/></svg>' +
      (gm ? '<button type="button" class="cx-btn cx-btn--primary cxhs-go" data-act="cx-snd-open" data-id="' + esc(goId) + '">' + ic("play_arrow") +
        "<span>" + (resume ? "Continue: " : "Start: ") + esc(gm.title) + "</span></button>" :
        '<button type="button" class="cx-btn cx-btn--primary cxhs-go" data-act="cx-snd-open" data-id="' + esc(c.test) + '">' + ic("quiz") + "<span>Take the listening test</span></button>") +
      "</section>";
    if (!st.tip) {
      h += '<div class="cxhs-tip">' + ic("headphones") + "<span><b>Use earphones or headphones.</b> " + esc(c.tip) + "</span>" +
        '<button type="button" class="cxhs-x" data-act="cx-snd-tip" aria-label="Hide this tip">' + ic("close") + "</button></div>";
    }
    if (due.length) {
      h += '<section class="cxhs-sec"><h3 class="cxhs-sec-h">Due for review today</h3><div class="cxhs-card cxhs-list">' + due.map(function (id) {
        return lessonRow(meta(c, id), "cx-snd-review", "Listen once more and answer the questions", "event_repeat");
      }).join("") + "</div></section>";
    }
    c.groups.forEach(function (g) {
      h += '<section class="cxhs-sec"><h3 class="cxhs-sec-h">' + esc(g[0]) + '</h3><div class="cxhs-card cxhs-list">' + g[1].map(function (id) {
        var m = meta(c, id); if (!m) return "";
        var pos = st.pos[id], sub = m.mins + " min · " + m.clips + (m.clips === 1 ? " recording" : " recordings");
        if (st.done[id]) sub = m.quiz ? "Done · best " + (st.best[id] || 0) + " of " + m.quiz : "Done";
        else if (pos && pos.i > 0) sub = "Step " + (pos.i + 1) + " of " + (st.full ? m.full : m.core);
        return lessonRow(m, "cx-snd-open", sub, null, st.done[id]);
      }).join("") + "</div></section>";
    });
    var testN = tm ? tm.clips : 0;
    h += '<section class="cxhs-sec"><h3 class="cxhs-sec-h">Practise</h3><div class="cxhs-tiles">' +
      tile("cx-snd-open", c.test, "quiz", "Listening test", st.test != null ? "Best " + st.test + " of " + testN : testN + " recordings, name each") +
      tile("cx-snd-drill", "name", "hearing", "Name the sound", st.drill.name ? "Best " + st.drill.name + " of " + ROUND : "Hear it, pick what it is") +
      tile("cx-snd-drill", "time", "timer", "Time the sound", st.drill.time ? "Best " + st.drill.time + " of " + ROUND : (c.id === "lung" ? "In or out?" : "Systole or diastole?")) +
      tile("cx-snd-compare", "0", "compare_arrows", "Compare two", "Similar sounds, side by side") +
      "</div></section>";
    var hasFull = d.index.lessons.some(function (l) { return l.full > l.core; });
    h += '<section class="cxhs-sec"><h3 class="cxhs-sec-h">Settings</h3><div class="cxhs-card">' +
      seg("Lesson text", "cx-snd-easy", [["1", "Easy English"], ["0", "Original"]], st.easy ? "1" : "0") +
      (hasFull ? seg("Lesson length", "cx-snd-full", [["0", "Short"], ["1", "Full, every clip twice"]], st.full ? "1" : "0") : "") + "</div></section>";
    h += '<section class="cxhs-sec"><div class="cxhs-card cxhs-list">' +
      X.row("cx-snd-gloss", "menu_book", "Glossary", d.index.glossary.length + " words used in the lessons, in plain English") +
      (X.prepOn() ? X.row("cx-snd-prep", "quiz", c.prepAll[1], "Practise in PrepNucleus") : "") +
      X.row("cx-soundlab", "graphic_eq", "Sound lab", "Generated heart and lung sound models") + "</div></section>";
    h += "</div>";
    host.innerHTML = h;
  }
  function lessonRow(m, act, sub, icon, done) {
    return '<button type="button" class="cxhs-lrow' + (done ? " cxhs-lrow--done" : "") + '" data-act="' + act + '" data-id="' + esc(m.id) + '">' +
      '<span class="cxhs-badge">' + (done ? ic("check") : esc(m.short)) + "</span>" +
      '<span class="cxhs-lrow-txt"><b>' + esc(m.title) + "</b><span>" + esc(sub) + "</span></span>" + ic(icon || "chevron_right") + "</button>";
  }
  function tile(act, id, icon, title, sub) {
    return '<button type="button" class="cxhs-tile" data-act="' + act + '" data-id="' + esc(id) + '">' + ic(icon) + "<b>" + esc(title) + "</b><span>" + esc(sub) + "</span></button>";
  }
  function seg(label, act, list, on) {
    return '<div class="cxhs-seg-row"><span>' + esc(label) + '</span><div class="cxhs-seg" role="group" aria-label="' + esc(label) + '">' + list.map(function (o) {
      return '<button type="button" data-act="' + act + '" data-id="' + o[0] + '" aria-pressed="' + (o[0] === on ? "true" : "false") + '">' + esc(o[1]) + "</button>";
    }).join("") + "</div></div>";
  }
  function ring(n, of) {
    var p = of ? Math.round(n / of * 100) : 0;
    return '<div class="cxhs-ring" style="--p:' + p + '" role="img" aria-label="' + n + " of " + of + '"><b>' + n + "</b><span>of " + of + "</span></div>";
  }

  /* ---------- screen: a lesson (and the listening test) ---------- */
  function openLesson(c, id, o) {
    o = o || {};
    voiceClear(); voice.toasted = false;
    voiceUnlock();   // the entry tap unlocks audio, so automatic reading starts on the start screen
    try { if (G.SMD_SPEAK && G.SMD_SPEAK.load) G.SMD_SPEAK.load(); } catch (e) {}
    var st = load(c), s = ss(c);
    s.L = { id: id, phase: o.review ? "sum" : "steps", q: 0, picked: null, score: 0, review: !!o.review, test: { picks: {}, right: 0 } };
    if (id === c.test || (st.done[id] && !o.review && !(st.pos[id] && st.pos[id].i))) st.pos[id] = { i: 0 };
    if (!st.pos[id]) st.pos[id] = { i: 0 };
    save(c);
  }
  function renderLesson(host) {
    var c = K, L = ss(c).L, id = L.id, d = dataOf(c), key = c.pre + "l";
    if (!id) return X.back();
    if (!d.index || !d.lessons[id]) return need(host, key, [loadIndex(c), loadLesson(c, id)], (meta(c, id) || {}).title);
    var lesson = d.lessons[id];
    seen = {};
    var st = load(c), isTest = id === c.test, steps = visibleSteps(lesson, st.full || isTest), pos = st.pos[id] || { i: 0 };
    var i = Math.max(0, Math.min(pos.i || 0, steps.length - 1));
    if (L.phase !== "steps") return renderEnd(host, lesson, steps);
    var s = steps[i], easy = st.easy;
    var h = X.header(lesson.title, isTest ? "Listening test" : cap(lesson.category)) + '<div class="cxhs cxhs-lesson">';
    h += '<div class="cxhs-stepbar" aria-hidden="true">' + steps.map(function (x, k) { return "<i" + (k < i ? ' class="on"' : k === i ? ' class="cur"' : "") + "></i>"; }).join("") + "</div>";
    h += '<div class="cxhs-stepn">Step ' + (i + 1) + " of " + steps.length + "</div>";
    h += '<article class="cxhs-card cxhs-step" data-step="' + esc(s.id) + '">';
    var kind = s.type === "text" ? ["menu_book", "Read"] : s.type === "question" ? ["quiz", "Name this sound"] : ["headphones", "Listen"];
    h += '<div class="cxhs-stephead"><div class="cxhs-kick">' + ic(kind[0]) + esc(kind[1]) + "</div>" +
      (stepSayText(s, easy) ? readBtn() : "") + "</div>" + readDl() + "<h2>" + esc(s.title) + "</h2>";
    if (s.type === "text") {
      var sent = easy ? (s.sentences_easy && s.sentences_easy.length ? s.sentences_easy : [s.body_easy]) : (s.sentences && s.sentences.length ? s.sentences : [s.body]);
      h += '<div class="cxhs-text">' + sent.filter(Boolean).map(function (x, k) { return '<p style="--d:' + Math.min(k, 8) + '">' + gloss(x) + "</p>"; }).join("") + "</div>";
    } else {
      h += '<p class="cxhs-cue">' + gloss(easy ? s.cue_easy : s.cue) + "</p>";
      h += player(s.audio, { label: lesson.title });
      if (s.type === "question") h += testPick(c, s);
      else {
        var lf = easy ? s.listen_for_easy : s.listen_for;
        if (lf) h += '<div class="cxhs-lf">' + ic("hearing") + "<div><b>Listen for</b><span>" + gloss(lf) + "</span></div></div>";
        h += cycle(id);
      }
    }
    h += "</article>";
    var last = i === steps.length - 1, blockNext = s.type === "question" && L.test.picks[s.id] == null;
    h += '<div class="cxhs-nav"><button type="button" class="cx-btn cx-btn--ghost" data-act="cx-snd-prev"' + (i === 0 ? " disabled" : "") + ">" + ic("arrow_back") + "<span>Back</span></button>" +
      '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-next"' + (blockNext ? " disabled" : "") + "><span>" + (last ? (isTest ? "See your score" : "What to remember") : "Next") + "</span>" + ic("arrow_forward") + "</button></div>";
    h += "</div>";
    host.innerHTML = h;
    mount(host);
    preloadNext(steps, i);
    var afterSrc = (L.autoPlay && L.autoPlay === s.id && s.audio) ? s.audio.src : null;
    L.autoPlay = null;
    autoRead(c.id + ":" + id + ":step:" + s.id + ":" + (easy ? "easy" : "orig"), stepSayText(s, easy),
      afterSrc ? function () { start(afterSrc); } : null);
  }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function testPick(c, s) {
    var L = ss(c).L, picked = L.test.picks[s.id], answered = picked != null;
    var h = '<div class="cxhs-opts' + ((s.options || []).length > 7 ? " cxhs-opts--2" : "") + '" role="group" aria-label="What is this sound?">' + (s.options || []).map(function (o, k) {
      var cls = answered ? (o === s.answer ? " cxhs-opt--ok" : k === picked ? " cxhs-opt--bad" : " cxhs-opt--dim") : "";
      return '<button type="button" class="cxhs-opt' + cls + '" data-act="cx-snd-tpick" data-i="' + k + '"' + (answered ? " disabled" : "") + ">" + esc(o) + "</button>";
    }).join("") + "</div>";
    if (answered) {
      var ok = s.options[picked] === s.answer, m = meta(c, s.answer_lesson);
      var why = s.explain || (m && m.listen_for) || "";
      h += '<div class="cxhs-fb ' + (ok ? "cxhs-fb--ok" : "cxhs-fb--bad") + '" role="status">' + ic(ok ? "check_circle" : "cancel") +
        "<div><b>" + (ok ? "Correct" : "Not quite") + "</b><span>This is " + esc(s.answer) + "." + (why ? " " + esc(why) : "") + "</span>" +
        (m ? '<button type="button" class="cxhs-link" data-act="cx-snd-open" data-id="' + esc(m.id) + '">Revise ' + esc(m.title) + "</button>" : "") + "</div></div>";
    }
    return h;
  }
  function preloadNext(steps, i) {
    var R = G.SMD_REMOTE_MEDIA; if (!(R && R.resolve)) return;
    for (var k = i + 1; k < Math.min(steps.length, i + 3); k++) if (steps[k].audio) { try { Promise.resolve(R.resolve("/" + steps[k].audio.src)).catch(function () {}); } catch (e) {} return; }
  }
  function firstClip(lesson) {
    var s = visibleSteps(lesson, false).filter(function (x) { return x.audio; })[0];
    return s ? s.audio : null;
  }
  function factsHtml(lesson) {
    var rows = [["Timing", lesson.timing], ["Pitch", lesson.pitch], ["Character", lesson.character], ["Best heard at", lesson.best_site],
      ["Position", lesson.position], ["Stethoscope", lesson.stethoscope], ["Spreads to", lesson.radiates_to],
      ["What changes it", (lesson.maneuvers || []).join(". ")], ["Common causes", (lesson.causes || []).join(", ")], ["Compare", lesson.compare_with]];
    return '<dl class="cxhs-facts">' + rows.filter(function (r) { return r[1] && !/^mixed$/i.test(r[1]); }).map(function (r) {
      return "<div><dt>" + esc(r[0]) + "</dt><dd>" + gloss(r[1]) + "</dd></div>";
    }).join("") + "</dl>";
  }
  function renderEnd(host, lesson, steps) {
    var c = K, L = ss(c).L, st = load(c), id = lesson.id;
    var h = X.header(lesson.title, L.review ? "Review" : cap(lesson.category)) + '<div class="cxhs cxhs-lesson">';
    if (id === c.test) {
      var right = L.test.right, total = steps.filter(function (s) { return s.type === "question"; }).length;
      h += '<section class="cxhs-card cxhs-score">' + ring(right, total) + "<h2>" + (right === total ? "Every sound named" : right >= total - 2 ? "A good ear" : "Worth another listen") + "</h2>" +
        "<p>You named " + right + " of " + total + " recordings. " + (right < total ? "Revise the ones you missed from their lessons." : "Try the drills to keep it sharp.") + "</p>" +
        '<div class="cxhs-btns"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-open" data-id="' + esc(c.test) + '">Take it again</button>' +
        '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-snd-home">' + esc(c.title) + "</button></div></section></div>";
      host.innerHTML = h; return;
    }
    if (L.phase === "sum") {
      var kp = st.easy ? lesson.key_points_easy : lesson.key_points;
      if (L.review) { var cl = firstClip(lesson); if (cl) h += '<section class="cxhs-card"><div class="cxhs-kick">' + ic("headphones") + "Listen once more</div>" + player(cl, { label: lesson.title }) + "</section>"; }
      h += '<section class="cxhs-card"><div class="cxhs-stephead"><div class="cxhs-kick">' + ic("lightbulb") + "What to remember</div>" + readBtn() + "</div>" + readDl() + '<ul class="cxhs-kp">'  + (kp || []).map(function (k) { return "<li>" + gloss(k) + "</li>"; }).join("") + "</ul>" +
        factsHtml(lesson) + figs(id, lesson.best_site) + "</section>";
      h += '<div class="cxhs-nav">' + (L.review ? "" : '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-snd-relisten">' + ic("replay") + "<span>Listen again</span></button>") +
        '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-quiz"><span>' + (lesson.quiz.length ? lesson.quiz.length + " questions" : "Finish") + "</span>" + ic("arrow_forward") + "</button></div>";
    } else if (L.phase === "quiz") {
      var q = lesson.quiz[L.q], ans = L.picked != null;
      h += '<div class="cxhs-stepn">Question ' + (L.q + 1) + " of " + lesson.quiz.length + "</div>";
      h += '<section class="cxhs-card cxhs-quiz"><h2>' + esc(q.question) + '</h2><div class="cxhs-opts">' + q.options.map(function (o, k) {
        var cls = ans ? (k === q.answer_index ? " cxhs-opt--ok" : k === L.picked ? " cxhs-opt--bad" : " cxhs-opt--dim") : "";
        return '<button type="button" class="cxhs-opt' + cls + '" data-act="cx-snd-pick" data-i="' + k + '"' + (ans ? " disabled" : "") + ">" + esc(o) + "</button>";
      }).join("") + "</div>";
      if (ans) {
        var ok = L.picked === q.answer_index;
        h += '<div class="cxhs-fb ' + (ok ? "cxhs-fb--ok" : "cxhs-fb--bad") + '" role="status">' + ic(ok ? "check_circle" : "cancel") + "<div><b>" + (ok ? "Correct" : "The answer is " + esc(q.options[q.answer_index])) + "</b><span>" + gloss(q.explanation) + "</span></div></div>";
      }
      h += "</section>";
      if (ans) h += '<div class="cxhs-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-qnext"><span>' + (L.q + 1 < lesson.quiz.length ? "Next question" : "See your score") + "</span>" + ic("arrow_forward") + "</button></div>";
    } else {
      var total2 = lesson.quiz.length, sc = L.score, ids = order(c), k2 = ids.indexOf(id), nx = ids[k2 + 1], due = st.rev[id];
      h += '<section class="cxhs-card cxhs-score">' + (total2 ? ring(sc, total2) : '<div class="cxhs-ring" style="--p:100">' + ic("check") + "</div>") +
        "<h2>" + (!total2 || sc === total2 ? "All correct" : sc >= total2 - 1 ? "Good. One to look at again." : "Worth another listen") + "</h2>" +
        "<p>" + esc(lesson.title) + (L.review ? " reviewed." : " done.") + (due ? " Next review " + whenText(due[1] - dayNum()) + "." : "") + "</p>" +
        '<div class="cxhs-btns">' + (nx ? '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-open" data-id="' + nx + '">Next: ' + esc((meta(c, nx) || {}).title || "") + "</button>" :
          '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-open" data-id="' + esc(c.test) + '">Take the listening test</button>') +
        (X.prepOn() && c.prep[id] ? '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-snd-prep" data-id="' + c.prep[id] + '">MCQs in PrepNucleus</button>' : "") +
        '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-snd-home">' + esc(c.title) + "</button></div></section>";
    }
    h += "</div>";
    host.innerHTML = h;
    mount(host);
    if (L.phase === "sum" && id !== c.test) autoRead(c.id + ":" + id + ":sum:" + (st.easy ? "easy" : "orig"), summarySayText(lesson, st.easy), null);
    else { voice.curKey = null; voice.curText = ""; voice.autoKey = null; voiceStop(); }
  }
  function figs(id, site) { var f = cycle(id) + siteMap(id, site); return f ? '<div class="cxhs-figs">' + f + "</div>" : ""; }
  function whenText(dd) { return dd <= 0 ? "today" : dd === 1 ? "tomorrow" : "in " + dd + " days"; }
  function finishLesson(c, lesson) {
    var L = ss(c).L, st = load(c), id = lesson.id, t = dayNum(), first = !st.done[id];
    st.best[id] = Math.max(st.best[id] || 0, L.score);
    if (first) st.done[id] = t;
    st.rev[id] = nextReview(first && !L.review ? null : st.rev[id], L.score, lesson.quiz.length, t);
    st.pos[id] = { i: 0 };
    save(c);
    X.note("lesson");
    if (first && !X.celebrate("Lesson completed", lesson.title, "cxsnd:" + id)) X.haptic("success");
  }

  /* ---------- screen: drills ---------- */
  function newRound(c, mode) {
    var s = ss(c);
    s.D = { mode: mode, list: pickRound(drillPool(c, dataOf(c).index, mode), ROUND), i: 0, picked: null, right: 0 };
  }
  function drillOpts(c, mode) {
    return mode === "name" ? c.drill.map(function (id) { var m = meta(c, id) || {}; return [id, m.name || m.title || id]; }) : c.when;
  }
  function renderDrill(host) {
    var c = K, d = dataOf(c), key = c.pre + "d";
    if (!d.index) return need(host, key, [loadIndex(c)]);
    var D = ss(c).D;
    if (!D.list.length) { newRound(c, D.mode); D = ss(c).D; }
    var title = D.mode === "name" ? "Name the sound" : "Time the sound";
    var h = X.header(title, "Drill: " + D.list.length + " recordings") + '<div class="cxhs cxhs-lesson">';
    if (D.i >= D.list.length) {
      h += '<section class="cxhs-card cxhs-score">' + ring(D.right, D.list.length) + "<h2>" + (D.right === D.list.length ? "Perfect round" : D.right >= D.list.length - 1 ? "Nearly all" : "Keep listening") + "</h2>" +
        "<p>You got " + D.right + " of " + D.list.length + ". Each round picks new recordings.</p>" +
        '<div class="cxhs-btns"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-drill" data-id="' + D.mode + '">Another round</button>' +
        '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-snd-drill" data-id="' + (D.mode === "name" ? "time" : "name") + '">' + (D.mode === "name" ? "Time the sound" : "Name the sound") + "</button>" +
        '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-snd-home">' + esc(c.title) + "</button></div></section></div>";
      host.innerHTML = h; return;
    }
    var clip = D.list[D.i], lesson = d.lessons[clip.lesson];
    if (!lesson) return need(host, key, [loadLesson(c, clip.lesson)], title);
    var step = null;
    lesson.steps.forEach(function (s) { if (s.id === clip.step) step = s; });
    if (!step) { D.i++; return renderDrill(host); }
    var ans = D.picked != null, m = meta(c, clip.lesson), right = D.mode === "name" ? clip.lesson : c.whenOf[clip.lesson], options = drillOpts(c, D.mode);
    h += '<div class="cxhs-stepbar" aria-hidden="true">' + D.list.map(function (x, k) { return "<i" + (k < D.i ? ' class="on"' : k === D.i ? ' class="cur"' : "") + "></i>"; }).join("") + "</div>";
    h += '<div class="cxhs-stepn">Recording ' + (D.i + 1) + " of " + D.list.length + " · " + D.right + " right so far</div>";
    h += '<section class="cxhs-card"><h2>' + esc(D.mode === "name" ? "What is this sound?" : c.timeQ) + "</h2>" +
      '<p class="cxhs-cue">' + esc(D.mode === "name" ? c.nameCue : c.timeCue) + "</p>" +
      player(step.audio, { hide: !ans, label: "this recording" }) +
      '<div class="cxhs-opts' + (options.length > 7 ? " cxhs-opts--2" : "") + '" role="group" aria-label="' + esc(D.mode === "name" ? "What is this sound?" : c.timeQ) + '">' + options.map(function (o) {
        var cls = ans ? (o[0] === right ? " cxhs-opt--ok" : o[0] === D.picked ? " cxhs-opt--bad" : " cxhs-opt--dim") : "";
        return '<button type="button" class="cxhs-opt' + cls + '" data-act="cx-snd-dpick" data-id="' + o[0] + '"' + (ans ? " disabled" : "") + ">" + esc(o[1]) + (o[2] ? "<small>" + esc(o[2]) + "</small>" : "") + "</button>";
      }).join("") + "</div>";
    if (ans) {
      var ok = D.picked === right;
      h += '<div class="cxhs-fb ' + (ok ? "cxhs-fb--ok" : "cxhs-fb--bad") + '" role="status">' + ic(ok ? "check_circle" : "cancel") + "<div><b>" + (ok ? "Correct" : "Not quite") + "</b><span>" +
        esc(m.title) + (m.timing ? ": " + esc(m.timing) : "") + "." + (m.listen_for ? " " + esc(m.listen_for) : "") + "</span>" +
        '<button type="button" class="cxhs-link" data-act="cx-snd-open" data-id="' + esc(m.id) + '">Open the lesson</button></div></div>';
    }
    h += "</section>";
    if (ans) h += '<div class="cxhs-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-snd-dnext"><span>' + (D.i + 1 < D.list.length ? "Next recording" : "See your score") + "</span>" + ic("arrow_forward") + "</button></div>";
    h += "</div>";
    host.innerHTML = h;
    mount(host);
    var nx = D.list[D.i + 1]; if (nx) loadLesson(c, nx.lesson).catch(function () {});
  }

  /* ---------- screen: compare two sounds ---------- */
  function renderCompare(host) {
    var c = K, d = dataOf(c), C = ss(c).C, pr = c.pairs[C.pair] || c.pairs[0], a = pr[0], b = pr[1], key = c.pre + "c";
    if (!d.index || !d.lessons[a] || !d.lessons[b]) return need(host, key, [loadIndex(c), loadLesson(c, a), loadLesson(c, b)], "Compare two sounds");
    seen = {};
    var la = d.lessons[a], lb = d.lessons[b], note = typeof pr[2] === "string" ? pr[2] : la.compare_with;
    var h = X.header("Compare two sounds", "Play one, then the other") + '<div class="cxhs cxhs-lesson">';
    h += '<div class="cxhs-chips" role="group" aria-label="Pairs">' + c.pairs.map(function (p, k) {
      return '<button type="button" class="cxhs-chip" data-act="cx-snd-pair" data-id="' + k + '" aria-pressed="' + (k === C.pair ? "true" : "false") + '">' +
        esc((meta(c, p[0]) || {}).name || (meta(c, p[0]) || {}).short) + " vs " + esc((meta(c, p[1]) || {}).name || (meta(c, p[1]) || {}).short) + "</button>";
    }).join("") + "</div>";
    if (note) h += '<p class="cxhs-pairnote">' + gloss(note) + "</p>";
    h += '<div class="cxhs-cmp">' + [la, lb].map(function (l) {
      var cl = firstClip(l);
      return '<section class="cxhs-card"><div class="cxhs-kick"><span class="cxhs-badge cxhs-badge--sm">' + esc(l.short) + "</span>" + esc(cap(l.category)) + "</div><h2>" + esc(l.title) + "</h2>" +
        (cl ? player(cl, { label: l.title }) : "") + cycle(l.id) + factsHtml({ timing: l.timing, pitch: l.pitch, character: l.character, best_site: l.best_site }) + "</section>";
    }).join("") + "</div>";
    if (a === "hs04") {
      var both = null;
      la.steps.forEach(function (s) { if (!both && s.audio && /^compare/i.test(s.title) && !s.repeat) both = s; });
      if (both) h += '<section class="cxhs-card"><div class="cxhs-kick">' + ic("headphones") + "Both in one recording</div><h2>" + esc(both.title) + "</h2>" + player(both.audio, { label: both.title }) + "</section>";
    }
    h += "</div>";
    host.innerHTML = h;
    mount(host);
  }

  /* ---------- screen: glossary ---------- */
  function renderGloss(host) {
    var c = K, d = dataOf(c);
    if (!d.index) return need(host, c.pre + "g", [loadIndex(c)], "Glossary");
    host.innerHTML = X.header("Glossary", c.title + " in plain English") + '<div class="cxhs"><dl class="cxhs-card cxhs-gl">' + d.index.glossary.map(function (g) {
      return "<div><dt>" + esc(g.term) + "</dt><dd>" + esc(g.meaning) + "</dd></div>";
    }).join("") + "</dl></div>";
  }

  /* ---------- glossary pop-up ---------- */
  function popClose() { var p = G.document && G.document.querySelector("#clinixRoot .cxhs-pop"); if (p && p.parentNode) p.parentNode.removeChild(p); }
  function popOpen(word) {
    var ix = dataOf(K).index, g = ix && termFor(ix.glossary, word); if (!g) return;
    popClose();
    var root = G.document.getElementById("clinixRoot"); if (!root) return;
    var dv = G.document.createElement("div");
    dv.className = "cxhs-pop"; dv.setAttribute("role", "dialog"); dv.setAttribute("aria-label", g.term);
    dv.innerHTML = '<div class="cxhs-pop-card"><div class="cxhs-pop-h"><b>' + esc(g.term) + '</b><button type="button" class="cxhs-x" data-act="cx-snd-pop-close" aria-label="Close">' + ic("close") + "</button></div><p>" + esc(g.meaning) + "</p></div>";
    dv.addEventListener("click", function (e) { if (e.target === dv) popClose(); });
    root.appendChild(dv);
    try { dv.querySelector(".cxhs-x").focus(); } catch (e) {}
  }

  /* ---------- routing ---------- */
  function render(key, host, ctx) {
    var c = courseOf(key); if (!c) return;
    X = ctx; K = c; css(); wireResize(); popClose();
    if (key.slice(2) !== "l") voiceClear();
    var sfx = key.slice(2);
    if (sfx === "") return renderHub(host);
    if (sfx === "l") return renderLesson(host);
    if (sfx === "d") return renderDrill(host);
    if (sfx === "c") return renderCompare(host);
    if (sfx === "g") return renderGloss(host);
  }
  function open(cid, ctx) {
    var c = COURSES[cid]; if (!c) return;
    X = ctx; K = c; css();
    try { if (G.SMD_SPEAK && G.SMD_SPEAK.load) G.SMD_SPEAK.load(); } catch (e) {}
    loadIndex(c).catch(function () {});
    ctx.go(c.pre);
  }

  // Actions from clinix-screens.js onClick (data-act starting cx-snd-). Returns true when handled.
  function act(a, t, ctx) {
    var c = courseOf(ctx.top()); if (!c) return false;
    X = ctx; K = c;
    var id = t && t.getAttribute("data-id"), st = load(c), s = ss(c), L = s.L, D = s.D, pre = c.pre;
    switch (a) {
      case "cx-snd-play": X.haptic("light"); voice.mutedKey = voice.curKey; voiceStop(); voicePaint(); toggle(t.getAttribute("data-src")); return true;
      case "cx-snd-loop": opts.loop = !opts.loop; if (au) au.loop = opts.loop; sync(); return true;
      case "cx-snd-slow": opts.slow = !opts.slow; if (au) rate(au); sync(); X.toast(opts.slow ? "Playing at three quarters speed. The pitch stays the same." : "Normal speed"); return true;
      case "cx-snd-open": X.haptic("light"); stop(); openLesson(c, id); if (X.top() === pre + "l") { X.repaint(); scrollTop(); } else X.go(pre + "l"); return true;
      case "cx-snd-review": X.haptic("light"); openLesson(c, id, { review: true }); X.go(pre + "l"); return true;
      case "cx-snd-home": X.haptic("light"); stop(); voiceStop(); X.toScreen(pre); return true;
      case "cx-snd-retry": X.repaint(); return true;
      case "cx-snd-tip": st.tip = 1; save(c); X.repaint(); return true;
      case "cx-snd-easy": st.easy = id === "1"; save(c); X.repaint(); return true;
      case "cx-snd-full": st.full = id === "1"; save(c); X.repaint(); return true;
      case "cx-snd-gloss": X.haptic("light"); X.go(pre + "g"); return true;
      case "cx-snd-prep": X.haptic("light"); stop(); voiceStop(); if (!X.openPrep(id || c.prepAll[0])) X.toast("PrepNucleus is not available right now"); return true;
      case "cx-snd-term": popOpen(t.getAttribute("data-term")); return true;
      case "cx-snd-pop-close": popClose(); return true;
      case "cx-snd-compare": X.haptic("light"); s.C.pair = 0; X.go(pre + "c"); return true;
      case "cx-snd-pair": X.haptic("light"); stop(); voiceStop(); s.C.pair = +id || 0; X.repaint(); return true;
      case "cx-snd-drill":
        X.haptic("light"); stop(); voiceStop(); newRound(c, id === "time" ? "time" : "name");
        if (X.top() === pre + "d") { X.repaint(); scrollTop(); } else X.go(pre + "d");
        autoplayDrill(c); return true;
      case "cx-snd-dpick": {
        if (D.picked != null || !D.list[D.i]) return true;
        var clip = D.list[D.i], right = D.mode === "name" ? clip.lesson : c.whenOf[clip.lesson];
        D.picked = id; if (id === right) D.right++;
        X.haptic(id === right ? "success" : "warning"); X.repaint(); return true;
      }
      case "cx-snd-dnext":
        X.haptic("light"); stop(); D.i++; D.picked = null;
        if (D.i >= D.list.length) {
          if (D.right > (st.drill[D.mode] || 0)) { st.drill[D.mode] = D.right; save(c); }
          X.note("drill");
        }
        X.repaint(); scrollTop(); autoplayDrill(c); return true;
      default: break;
    }
    var lesson = dataOf(c).lessons[L.id];
    if (!lesson) return false;
    var isTest = L.id === c.test, steps = visibleSteps(lesson, st.full || isTest), pos = st.pos[L.id] || (st.pos[L.id] = { i: 0 });
    switch (a) {
      case "cx-snd-read": {
        X.haptic("light");
        readToggle(L.phase === "sum" ? summarySayText(lesson, st.easy) : stepSayText(steps[Math.max(0, Math.min(pos.i || 0, steps.length - 1))], st.easy));
        return true;
      }
      case "cx-snd-next": {
        X.haptic("light"); stop(); voiceStop(); voiceUnlock();
        if (pos.i >= steps.length - 1) {
          L.phase = "sum";
          if (isTest) {
            var tot = steps.filter(function (x) { return x.type === "question"; }).length;
            st.test = Math.max(st.test || 0, L.test.right); st.pos[L.id] = { i: 0 }; save(c); X.note("drill");
            if (L.test.right === tot) X.celebrate("Listening test", "All " + tot + " sounds named", "cxsnd-test:" + c.id + ":" + dayNum());
          }
        } else { pos.i++; save(c); }
        var ns = steps[pos.i];
        // The new step reads itself first; its recording then plays, as Next always played it.
        L.autoPlay = (L.phase === "steps" && ns && ns.audio && stepSayText(ns, st.easy)) ? ns.id : null;
        X.repaint(); scrollTop();
        if (L.phase === "steps" && ns && ns.audio && !stepSayText(ns, st.easy)) start(ns.audio.src);
        return true;
      }
      case "cx-snd-prev": X.haptic("light"); stop(); voiceStop(); voiceUnlock(); if (pos.i > 0) { pos.i--; save(c); } X.repaint(); scrollTop(); return true;
      case "cx-snd-relisten": {
        X.haptic("light"); stop(); voiceStop(); voiceUnlock(); L.phase = "steps";
        for (var k = 0; k < steps.length; k++) if (steps[k].audio) { pos.i = k; break; }
        save(c); X.repaint(); scrollTop(); return true;
      }
      case "cx-snd-quiz":
        X.haptic("light"); stop(); voiceStop();
        if (!lesson.quiz.length) { L.phase = "done"; finishLesson(c, lesson); }
        else { L.phase = "quiz"; L.q = 0; L.picked = null; L.score = 0; }
        X.repaint(); scrollTop(); return true;
      case "cx-snd-pick": {
        if (L.phase !== "quiz" || L.picked != null) return true;
        var q = lesson.quiz[L.q], i = +t.getAttribute("data-i");
        L.picked = i; if (i === q.answer_index) L.score++;
        X.haptic(i === q.answer_index ? "success" : "warning"); X.repaint(); return true;
      }
      case "cx-snd-qnext":
        X.haptic("light");
        if (L.q + 1 < lesson.quiz.length) { L.q++; L.picked = null; }
        else { L.phase = "done"; finishLesson(c, lesson); }
        X.repaint(); scrollTop(); return true;
      case "cx-snd-tpick": {
        var sq = steps[pos.i]; if (!sq || sq.type !== "question" || L.test.picks[sq.id] != null) return true;
        var k2 = +t.getAttribute("data-i"); L.test.picks[sq.id] = k2;
        var ok = sq.options[k2] === sq.answer; if (ok) L.test.right++;
        X.haptic(ok ? "success" : "warning"); X.repaint(); return true;
      }
      default: return false;
    }
  }
  function autoplayDrill(c) { var D = ss(c).D, cl = D.list[D.i]; if (cl && D.picked == null) start(cl.src); }
  function scrollTop() { try { var h = G.document.getElementById("clinixScroll"); if (h) h.scrollTop = 0; } catch (e) {} }

  /* ---------- styles (scoped under #clinixRoot, injected once) ---------- */
  var cssDone = false;
  function css() {
    if (cssDone || !G.document || !G.document.head) return;
    cssDone = true;
    if (G.document.querySelector('link[href^="/clinix-sounds.css"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/clinix-sounds.css?v=cxsnd4-autoread1";
    G.document.head.appendChild(l);
  }

  var API = {
    on: flagOn, open: open, render: render, act: act, stop: function () { stop(); voiceClear(); }, wipe: wipe, owns: function (key) { return !!courseOf(key); },
    store: function (cid) { return load(COURSES[cid || "heart"]); }, COURSES: COURSES,
    _pure: { decodePeaks: decodePeaks, visibleSteps: visibleSteps, fmt: fmt, nextReview: nextReview, dueList: dueList, pickRound: pickRound, drillPool: drillPool,
      termRe: termRe, termFor: termFor, order: order, courseOf: courseOf, stepSayText: stepSayText, summarySayText: summarySayText, GAPS: GAPS, HEART_SITE: HEART_SITE, LUNG_SITE: LUNG_SITE },
    _state: function () { return { S: S, cur: cur, opts: opts, DATA: DATA, voice: voice }; },
    _reset: function () { mem = {}; DATA = {}; S = {}; voiceClear(); }
  };
  G.SMD_CLINIX_SOUNDS = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
