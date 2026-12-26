/* Psychē tasks: twelve original memory, attention and planning tasks for a patient to do on the phone. ES5.
   Built from public methods with our own layouts, words, shapes and code; no publisher's test, item, card or norm is used, and none
   carries a publisher's test name. A result is raw numbers for the same person over time: no cut-off, no diagnosis.
   Rules and scoring: psyche-core.js. Every task: {id, icon, title, line, tests, tell, tip?, run(box, done, extra)}; done({main, unit, better, rows: [[label, value]]}). */
(function (G) {
  "use strict";
  var host = G.PSYCHE, P = host && host._p, C = G.PSYCHE_CORE, X = host && host._tests;
  if (!P || !C || !X) return;
  var I = host._internal, A = I.ACTIONS, D = G.document, esc = I.esc, ico = I.ico, T = P.T, s = P.s, en = P.en;
  var STR = {
    looks: T("What it looks at", "यह क्या देखता है"), tip: T("For you", "आपके लिए"), begin: T("Start", "शुरू करें"), stop: T("Stop", "रोकें"), res: T("Result", "परिणाम"), prev: T("Last time on this phone: {x}", "इस फ़ोन पर पिछली बार: {x}"), again: T("Do it again", "फिर करें"), copy: T("Copy the result", "परिणाम कॉपी करें"), keep: T("Keep with a patient", "मरीज़ के साथ रखें"), kept: T("Kept", "रखा गया"),
    note: T("Compare only with the same person on the same phone, rested, at a similar time of day. Tiredness, sedatives, eyesight, schooling and language all change it.", "केवल उसी व्यक्ति से, उसी फ़ोन पर, आराम के बाद और दिन के लगभग उसी समय तुलना करें। थकान, नींद की दवा, नज़र, पढ़ाई और भाषा सब असर डालते हैं।"),
    ready: T("Ready", "तैयार"), go: T("Tap", "छुएँ"), same: T("Same", "वही"), enter: T("Enter", "दर्ज करें"), undo: T("Undo", "हटाएँ"), watch: T("Watch", "देखें"), now: T("Now you", "अब आप"), right: T("Right", "सही"), wrong: T("Not that one", "यह नहीं"), done: T("Done", "हो गया"), clear: T("Clear", "साफ़ करें"), next: T("Next", "अगला")
  };
  Object.keys(STR).forEach(function (k) { P.STR["k_" + k] = STR[k]; });
  function S(k, v) { return s("k_" + k, v); }
  function H(k, v) { return esc(S(k, v)); }
  var last = {}; // this session only: which patient it was is not known, so nothing is written to the phone

  /* one timer set per run, cleared when the task is left */
  function Run() { var t = [], live = true; return { at: function (fn, ms) { t.push(G.setTimeout(function () { if (live && host.isOpen()) fn(); }, ms)); }, end: function () { live = false; t.forEach(G.clearTimeout); }, live: function () { return live; } }; }
  function open(task, back) {
    X.data().then(function (dat) { intro(); function intro() {
      P.screen({ view: "psy-task-" + task.id, fresh: true, noNote: true, title: I.t(task.title), sub: I.t(task.line), again: intro, back: back, html: '<h2 class="sp-h2">' + X.H("tell") + '</h2><p class="psy-tell">' + esc(I.t(task.tell)) + "</p>" + (task.pick ? task.pick() : "") + P.btn("kgo", STR.begin, { kind: "pri", icon: "play" }) + '<h2 class="sp-h2">' + H("looks") + "</h2><p>" + en(task.tests) + "</p>" + (task.tip ? '<h2 class="sp-h2">' + H("tip") + "</h2><p>" + en(task.tip) + "</p>" : "") + '<p class="sp-small">' + H("note") + "</p>" + P.refList(dat.refs, ["dig", "dev"]) });
      A.kpick = function (b) { task.mode = b.getAttribute("data-v"); intro(); var e = I.root().querySelector('[data-act=kpick][data-v="' + task.mode + '"]'); if (e) e.focus(); };
      A.kgo = start;
    }
    function start() {
      var R = Run();
      P.screen({ view: "psy-run", fresh: true, noNote: true, cls: "psy-run", title: I.t(task.title), back: function () { R.end(); intro(); }, leave: R.end, html: '<div id="psyBox"></div>' });
      task.run(D.getElementById("psyBox"), function (r) { R.end(); result(r); }, R, dat);
    }
    function result(r) {
      var key = task.id + (task.mode || ""), was = last[key], txt = r.rows.map(function (x) { return x[0] + ": " + x[1]; }).join("; "), name = I.STR && task.title.en + (r.name ? ", " + r.name : "");
      (function draw() {
        P.screen({ view: "psy-res", fresh: true, noNote: true, title: S("res"), sub: I.t(task.title), again: draw, back: back, html: '<div class="psy-main"><b>' + esc(r.main) + "</b><span>" + en(r.unit) + "</span></div>" + (was != null ? '<p class="sp-small">' + H("prev", { x: was + " " + r.unit }) + "</p>" : "") + '<dl class="psy-facts">' + r.rows.map(function (x) { return "<div><dt>" + en(x[0]) + "</dt><dd>" + en(x[1]) + "</dd></div>"; }).join("") + '</dl><div id="psyShow"></div><div id="psyKeep"></div><div class="psy-two">' + P.btn("kcopy", STR.copy, { icon: "copy", kind: "pri" }) + P.btn("kre", STR.again) + '</div><p class="sp-small">' + H("note") + "</p>" });
        if (host._clinic) host._clinic.list().then(function (l) { var e = D.getElementById("psyKeep"); if (e && l.length) e.innerHTML = '<h2 class="sp-h2">' + H("keep") + '</h2><div class="psy-chips">' + l.map(function (p) { return P.chip("kkeep", p.id, esc(p.label), false); }).join("") + "</div>"; });
        if (r.show) r.show(D.getElementById("psyShow"));
        A.kcopy = function () { P.copy(name + ", " + P.dmy(Date.now()) + "\n" + r.rows.map(function (x) { return x[0] + ": " + x[1]; }).join("\n") + "\nRaw result on a phone, for comparison in the same person. Not a diagnosis."); };
        A.kre = function () { last[key] = r.main; start(); };
        A.kkeep = function (b) { host._clinic.addTest(b.getAttribute("data-v"), { id: task.id, name: name, d: P.todayStr(), main: r.main, unit: r.unit, text: txt }).then(function (ok) { if (!ok) return; I.haptic("success"); I.toast(S("kept")); var e = D.getElementById("psyKeep"); if (e) e.innerHTML = ""; }); };
      })();
    } });
  }
  function add(t) { X.add({ id: t.id, group: "think", icon: t.icon, title: t.title, line: t.line, open: function (back) { open(t, back); } }); }
  function press(box, sel, fn) { box.addEventListener("pointerdown", function (e) { var b = e.target.closest && e.target.closest(sel); if (b) { e.preventDefault(); b._pd = Date.now(); fn(b, e); } }); box.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest(sel); if (b && !(b._pd && Date.now() - b._pd < 800)) fn(b, e); }); } // the click half serves a keyboard or a screen reader
  function secs(ms) { return (ms / 1000).toFixed(1); }
  function seed() { return C.rng(Date.now() % 4294967296); }
  function modes(cur, l) { return '<div class="psy-chips">' + l.map(function (x) { return P.chip("kpick", x[0], esc(I.t(x[1])), cur === x[0]); }).join("") + "</div>"; }

  /* ---------- 1. trail ---------- */
  var trail = { id: "trail", icon: "route", mode: "a", title: T("Join the numbers", "संख्याएँ जोड़ें"), line: T("Trail making, 2 to 5 minutes", "ट्रेल मेकिंग, 2 से 5 मिनट"), tests: "Speed, visual search, and in part B switching between two rules.", tip: "Do part A, then part B. The gap between them says more than either time alone.",
    tell: T("Touch the circles in order, as fast as you can. Part A: 1, 2, 3. Part B: 1, A, 2, B, 3, C.", "गोलों को क्रम से, जितनी जल्दी हो सके छुएँ। भाग A: 1, 2, 3। भाग B: 1, A, 2, B, 3, C।"),
    pick: function () { return modes(this.mode, [["a", T("Part A: numbers", "भाग A: संख्याएँ")], ["b", T("Part B: numbers and letters", "भाग B: संख्याएँ और अक्षर")]].concat(G.SMD_INK && host._draw ? [["ap", T("Part A, draw the line", "भाग A, रेखा खींचें")], ["bp", T("Part B, draw the line", "भाग B, रेखा खींचें")]] : [])); },
    run: function (box, done) {
      var partB = this.mode.charAt(0) === "b", pen = this.mode.charAt(1) === "p", n = partB ? 24 : 25, lab = C.trailLabels(n, partB), pt = C.trail(n, seed(), 340, 460, 52), i = 0, err = 0, t0 = 0, me = this;
      box.innerHTML = '<svg class="psy-svg" viewBox="0 0 340 460" id="psySvg"><path id="psyPath" class="tr" d=""/>' + pt.map(function (p, k) { return '<g class="dot" data-i="' + k + '" tabindex="0" role="button" aria-label="' + lab[k] + '"><circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="18"/><text x="' + p[0].toFixed(1) + '" y="' + (p[1] + 5).toFixed(1) + '">' + lab[k] + "</text></g>"; }).join("") + "</svg>";
      if (pen) return trailInk(box, done, pt, lab, partB);
      press(box, ".dot", function (g) {
        var k = +g.getAttribute("data-i"); if (k < i) return; if (k !== i) { if (t0) err++; g.classList.add("bad"); G.setTimeout(function () { g.classList.remove("bad"); }, 300); I.haptic("warning"); return; }
        if (!t0) t0 = Date.now(); g.classList.add("hit"); i++; D.getElementById("psyPath").setAttribute("d", "M" + pt.slice(0, i).map(function (p) { return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join("L"));
        if (i === n) { var ms = Date.now() - t0, rows = [["Time", secs(ms) + " seconds"], ["Wrong touches", err]]; me["_" + me.mode] = ms; if (me.mode === "b" && me._a) rows.push(["Part B minus part A", secs(ms - me._a) + " seconds"]); done({ main: secs(ms), unit: "seconds, part " + me.mode.toUpperCase(), name: "part " + me.mode.toUpperCase(), rows: rows }); }
      });
    } };
  add(trail);
  /* the same circles, joined by drawing: a circle counts when the line reaches it; lifts and wrong circles are logged */
  function trailInk(box, done, pt, lab, partB) {
    var W = 680, HH = 920, i = 0, bad = {}, err = 0, was = -1, t0 = 0, n = pt.length;
    box.innerHTML = '<canvas id="psyCv" class="psy-cv" width="' + W + '" height="' + HH + '" role="img" aria-label="' + esc(I.t(trail.title)) + '"></canvas>';
    function back(x) { x.fillStyle = "#fbfaf6"; x.fillRect(0, 0, W, HH); x.textAlign = "center"; x.textBaseline = "middle"; x.font = "700 30px system-ui, sans-serif"; pt.forEach(function (p, k) { x.beginPath(); x.arc(p[0] * 2, p[1] * 2, 36, 0, 7); x.fillStyle = k < i ? "#0a7a6c" : "#fff"; x.fill(); x.lineWidth = bad[k] ? 7 : 3; x.strokeStyle = bad[k] ? "#c2321f" : "#5b5f6c"; x.stroke(); x.fillStyle = k < i ? "#fff" : "#1a1c24"; x.fillText(lab[k], p[0] * 2, p[1] * 2 + 2); }); }
    var ink = G.SMD_INK.attach(D.getElementById("psyCv"), { width: 5, background: back, up: function () { was = -1; }, point: function (p) {
      var k = -1, j; for (j = 0; j < n; j++) if (Math.hypot(p[0] - pt[j][0] * 2, p[1] - pt[j][1] * 2) < 34) { k = j; break; } if (k === was) return; was = k; if (k < 0 || k < i || i >= n) return;
      if (k !== i) { if (i) { err++; bad[k] = 1; I.haptic("warning"); } return; } if (!i) t0 = p[2]; i++; I.haptic("light"); if (i < n) return;
      var L = ink.strokes().map(function (l) { return l.slice(); }), f = G.INK_CORE.facts(L), ms = p[2] - t0, name = "part " + (partB ? "B" : "A") + ", drawn, " + (ink.pen() ? "Pencil" : "finger"); ink.stop();
      done({ main: secs(ms), unit: "seconds, " + name, name: name, rows: [["Time", secs(ms) + " seconds"], ["Wrong circles entered", err], ["Pen lifts", f.lifts], ["Pauses over 1 second", f.pauses.length], ["Longest pause", f.longest ? secs(f.longest) + " seconds" : "none"]], show: host._draw.show(L, HH, back) });
    } });
  }

  /* ---------- 2. colour and word ---------- */
  var COL = [["red", "#d0342c", "RED", "लाल"], ["blue", "#2563c9", "BLUE", "नीला"], ["green", "#1d8a46", "GREEN", "हरा"], ["yellow", "#c79200", "YELLOW", "पीला"]];
  add({ id: "colours", icon: "eye", title: T("Colour, not word", "रंग, शब्द नहीं"), line: T("Stroop method, 2 minutes", "स्ट्रूप विधि, 2 मिनट"), tests: "Holding back an automatic answer (reading) in favour of the harder one (naming the ink).", tip: "Ask about colour blindness first.",
    tell: T("You will see the name of a colour. Do not read it. Touch the colour of the ink.", "आपको किसी रंग का नाम दिखेगा। उसे पढ़ें नहीं। स्याही का रंग छुएँ।"),
    run: function (box, done, R) {
      var r = seed(), L = [], i, k = 0, t0, rt = { m: [], x: [] }, ok = { m: 0, x: 0 }, all = { m: 0, x: 0 };
      for (i = 0; i < 40; i++) { var ink = Math.floor(r() * 4), w = i % 2 ? ink : (ink + 1 + Math.floor(r() * 3)) % 4; L.push([ink, w]); } L = C.shuffle(L, r);
      box.innerHTML = '<div class="psy-stage"><span id="psyW"></span></div><div class="psy-cols">' + COL.map(function (c, j) { return '<button type="button" data-c="' + j + '"><i style="background:' + c[1] + '"></i>' + (P.hi() ? c[3] : c[0]) + "</button>"; }).join("") + "</div>";
      var e = D.getElementById("psyW");
      function show() { if (k >= L.length) { var a = C.median(rt.m), b = C.median(rt.x); return done({ main: a != null && b != null ? Math.round(b - a) : "-", unit: "ms slower when word and ink differ", rows: [["Right when they match", ok.m + " of " + all.m], ["Right when they differ", ok.x + " of " + all.x], ["Usual time, match", a == null ? "-" : Math.round(a) + " ms"], ["Usual time, differ", b == null ? "-" : Math.round(b) + " ms"]] }); } e.textContent = ""; t0 = 0; R.at(function () { e.textContent = COL[L[k][1]][P.hi() ? 3 : 2]; e.style.color = COL[L[k][0]][1]; t0 = Date.now(); }, 450); }
      press(box, "[data-c]", function (b) { if (!t0) return; var g = L[k][0] === L[k][1] ? "m" : "x"; all[g]++; if (+b.getAttribute("data-c") === L[k][0]) { ok[g]++; rt[g].push(Date.now() - t0); I.haptic("light"); } else I.haptic("warning"); k++; show(); });
      show();
    } });

  /* ---------- 3 and 4. spans ---------- */
  var digits = { id: "digits", icon: "keypad", mode: "f", title: T("Remember the numbers", "संख्याएँ याद रखें"), line: T("Digit span, forward or backward", "डिजिट स्पैन, सीधा या उल्टा"), tests: "Forward: attention and short-term memory. Backward: working memory.", tip: "It stops after two misses at one length. Read the numbers aloud yourself, one each second, if eyesight is poor.",
    tell: T("Numbers will show one at a time. When they stop, enter them in the same order. For backward, enter the last one first.", "संख्याएँ एक-एक करके दिखेंगी। रुकने पर उसी क्रम में दर्ज करें। उल्टे के लिए आख़िरी संख्या पहले।"),
    pick: function () { return modes(this.mode, [["f", T("Forward", "सीधा")], ["b", T("Backward", "उल्टा")]]); },
    run: function (box, done, R) {
      var me = this, r = seed(), len = me.mode === "b" ? 2 : 3, tr = 0, miss = 0, best = 0, right = 0, seq, ent = [];
      function trial() { seq = C.digits(len, r); ent = []; box.innerHTML = '<div class="psy-stage big"><span id="psyW" aria-live="assertive"></span></div><p class="psy-hint">' + H("watch") + "</p>"; var e = D.getElementById("psyW"); seq.forEach(function (d, i) { R.at(function () { e.textContent = d; }, 700 + i * 1000); R.at(function () { e.textContent = ""; }, 700 + i * 1000 + 750); }); R.at(pad, 700 + seq.length * 1000 + 200); }
      function pad() { box.innerHTML = '<div class="psy-stage"><span id="psyE" class="psy-ent">' + "_ ".repeat(seq.length) + '</span></div><p class="psy-hint">' + H("now") + '</p><div class="psy-pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (d) { return '<button type="button" data-d="' + d + '">' + d + "</button>"; }).join("") + '<button type="button" data-d="u" class="wide">' + H("undo") + "</button></div>"; }
      press(box, "[data-d]", function (b) {
        var d = b.getAttribute("data-d"); if (d === "u") ent.pop(); else if (ent.length < seq.length) ent.push(+d); D.getElementById("psyE").textContent = seq.map(function (x, i) { return ent[i] == null ? "_" : ent[i]; }).join(" ");
        if (ent.length === seq.length) { var want = me.mode === "b" ? seq.slice().reverse() : seq, ok = want.join() === ent.join(); if (ok) { best = len; right++; } else miss++; tr++; if (tr === 2) { if (miss === 2 || len === 9) return done({ main: best, unit: "numbers, " + (me.mode === "b" ? "backward" : "forward"), name: me.mode === "b" ? "backward" : "forward", rows: [["Longest list right", best], ["Lists right", right]] }); len++; tr = 0; miss = 0; } R.at(trial, 500); }
      });
      trial();
    } };
  add(digits);
  add({ id: "blocks", icon: "grid", title: T("Tap the squares", "चौकोर छुएँ"), line: T("Spatial span, 3 minutes", "स्थानिक याददाश्त, 3 मिनट"), tests: "Short-term memory for places. It does not need reading or numbers.", tip: "In one study the phone version agreed poorly with the examiner's version, so do not swap one for the other.",
    tell: T("Some squares will light up, one after another. Then touch the same squares in the same order.", "कुछ चौकोर एक-एक करके चमकेंगे। फिर वही चौकोर उसी क्रम में छुएँ।"),
    run: function (box, done, R) {
      var r = seed(), pos = C.trail(9, r, 340, 380, 92), len = 2, tr = 0, miss = 0, best = 0, right = 0, seq, ent, open_ = false;
      box.innerHTML = '<svg class="psy-svg" viewBox="0 0 340 380">' + pos.map(function (p, i) { return '<rect class="blk" data-b="' + i + '" tabindex="0" role="button" aria-label="' + (i + 1) + '" x="' + (p[0] - 29).toFixed(1) + '" y="' + (p[1] - 29).toFixed(1) + '" width="58" height="58" rx="12"/>'; }).join("") + '</svg><p class="psy-hint" id="psyH" aria-live="polite"></p>';
      var B = box.querySelectorAll(".blk"), hint = D.getElementById("psyH"); function lit(i, ms) { B[i].classList.add("on"); R.at(function () { B[i].classList.remove("on"); }, ms); }
      function trial() { seq = C.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], r).slice(0, len); ent = []; open_ = false; hint.textContent = S("watch"); seq.forEach(function (b, i) { R.at(function () { lit(b, 600); }, 700 + i * 1000); }); R.at(function () { open_ = true; hint.textContent = S("now"); }, 700 + len * 1000); }
      press(box, ".blk", function (b) { if (!open_) return; var i = +b.getAttribute("data-b"); ent.push(i); lit(i, 180); I.haptic("light"); if (ent.length === len) { open_ = false; var ok = ent.join() === seq.join(); if (ok) { best = len; right++; } else miss++; tr++; if (tr === 2) { if (miss === 2 || len === 9) return R.at(function () { done({ main: best, unit: "squares", rows: [["Longest run right", best], ["Runs right", right]] }); }, 250); len++; tr = 0; miss = 0; } R.at(trial, 600); } });
      trial();
    } });

  /* ---------- 5. go or stop ---------- */
  add({ id: "gostop", icon: "bolt", title: T("Go or stop", "छुएँ या रुकें"), line: T("Reaction and attention, 2 minutes", "प्रतिक्रिया और ध्यान, 2 मिनट"), tests: "Speed, steady attention, and stopping an action once it has started.", tip: "Look at how uneven the times are, not only at the average.",
    tell: T("Touch the screen as soon as you see a circle. If you see a square, do not touch.", "गोला दिखते ही स्क्रीन छुएँ। चौकोर दिखे तो न छुएँ।"),
    run: function (box, done, R) {
      var r = seed(), L = [], i, k = -1, t0 = 0, rt = [], miss = 0, fa = 0, early = 0, hit = false; for (i = 0; i < 60; i++) L.push(i % 4 !== 3); L = C.shuffle(L, r);
      box.innerHTML = '<button type="button" class="psy-tap" id="psyT"><svg viewBox="0 0 200 200" aria-hidden="true"><g id="psyS"></g></svg><span class="sp-sr">' + H("go") + "</span></button>"; var g = D.getElementById("psyS");
      function next() { if (k >= 0) { if (L[k] && !hit) miss++; } k++; g.innerHTML = ""; t0 = 0; hit = false; if (k >= L.length) { var m = C.median(rt), v = C.sd(rt); return done({ main: m == null ? "-" : Math.round(m), unit: "ms, usual time", rows: [["Circles touched", rt.length + " of 45"], ["Circles missed", miss], ["Squares touched by mistake", fa + " of 15"], ["Unevenness (standard deviation)", v == null ? "-" : Math.round(v) + " ms"], ["Too early", early]] }); }
        R.at(function () { t0 = Date.now(); g.innerHTML = L[k] ? '<circle cx="100" cy="100" r="62" class="go"/>' : '<rect x="42" y="42" width="116" height="116" rx="10" class="nogo"/>'; R.at(next, 1000); }, 500 + Math.floor(r() * 700)); }
      press(box, "#psyT", function () { if (!t0) { early++; return; } if (hit) return; hit = true; var d = Date.now() - t0; if (L[k]) { if (d < 120) { early++; } else rt.push(d); } else fa++; I.haptic(L[k] ? "light" : "warning"); });
      R.at(next, 600);
    } });

  /* ---------- 6. the one before ---------- */
  var GL = ['<circle cx="50" cy="50" r="30"/>', '<path d="M50 16L84 80H16Z"/>', '<rect x="21" y="21" width="58" height="58" rx="4"/>', '<path d="M50 14L62 40L88 50L62 60L50 86L38 60L12 50L38 40Z"/>', '<path d="M38 14H62V38H86V62H62V86H38V62H14V38H38Z"/>', '<path d="M18 62A32 32 0 1 1 82 62Z"/>', '<path d="M50 14L86 50L50 86L14 50Z"/>', '<path d="M22 22H78L62 50L78 78H22L38 50Z"/>', '<path d="M30 14H70L88 50L70 86H30L12 50Z"/>'];
  function gl(i, c) { return '<svg viewBox="0 0 100 100" class="psy-gl' + (c ? " " + c : "") + '" aria-hidden="true">' + GL[i] + "</svg>"; }
  add({ id: "back", icon: "refresh", mode: "1", title: T("Same as before?", "क्या पहले जैसा?"), line: T("One back or two back, 2 minutes", "एक पीछे या दो पीछे, 2 मिनट"), tests: "Working memory: keeping the last few things in mind and updating them.", tip: "Start with one back. Go to two back only if that is easy.",
    tell: T("Shapes come one by one. One back: touch Same if it matches the shape just before. Two back: touch Same if it matches the one before that.", "आकृतियाँ एक-एक करके आएँगी। एक पीछे: ठीक पिछली जैसी हो तो वही छुएँ। दो पीछे: उससे पहले वाली जैसी हो तो वही छुएँ।"),
    pick: function () { return modes(this.mode, [["1", T("One back", "एक पीछे")], ["2", T("Two back", "दो पीछे")]]); },
    run: function (box, done, R) {
      var n = +this.mode, L = C.nback(n, 32, 6, seed()), k = -1, pressed = false, hit = 0, fa = 0, tot = 0, rest = 0;
      box.innerHTML = '<div class="psy-stage big" id="psyG"></div>' + P.btn("kn", STR.same, { kind: "pri" }); var g = D.getElementById("psyG"), b = box.querySelector(".sp-btn"); b.removeAttribute("data-act"); b.id = "psySame";
      function next() { if (k >= n) { var m = L[k] === L[k - n]; if (m) { tot++; if (pressed) hit++; } else { rest++; if (pressed) fa++; } } k++; pressed = false; b.classList.remove("on"); if (k >= L.length) return done({ main: hit + " of " + tot, unit: "matches found", name: n + " back", rows: [["Matches found", hit + " of " + tot], ["Same pressed by mistake", fa + " of " + rest]] }); g.innerHTML = gl(L[k]); R.at(function () { g.innerHTML = ""; }, 1100); R.at(next, 2300); }
      press(box, "#psySame", function () { pressed = true; b.classList.add("on"); I.haptic("light"); }); R.at(next, 500);
    } });

  /* ---------- 7. shapes to numbers ---------- */
  add({ id: "code", icon: "list", title: T("Shapes to numbers", "आकृति से संख्या"), line: T("Speed of thinking, 90 seconds", "सोचने की गति, 90 सेकंड"), tests: "Speed, attention and learning a new code. One of the first things to change with illness, sedatives or recovery.",
    tell: T("Each shape has a number at the top. For the big shape, touch its number. Do as many as you can in 90 seconds.", "ऊपर हर आकृति की एक संख्या है। बड़ी आकृति की संख्या छुएँ। 90 सेकंड में जितने हो सकें करें।"),
    run: function (box, done, R) {
      var r = seed(), key = C.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], r), cur = -1, ok = 0, bad = 0, t0 = Date.now();
      box.innerHTML = '<div class="psy-key">' + key.map(function (g, i) { return "<span>" + gl(g) + "<b>" + (i + 1) + "</b></span>"; }).join("") + '</div><div class="psy-bar"><i id="psyT2" style="width:100%"></i></div><div class="psy-stage" id="psyG"></div><div class="psy-pad">' + key.map(function (g, i) { return '<button type="button" data-n="' + i + '">' + (i + 1) + "</button>"; }).join("") + "</div>"; var g = D.getElementById("psyG");
      function next() { var x; do { x = Math.floor(r() * 9); } while (x === cur); cur = x; g.innerHTML = gl(key[cur]); }
      press(box, "[data-n]", function (b) { if (+b.getAttribute("data-n") === cur) { ok++; I.haptic("light"); } else { bad++; I.haptic("warning"); } next(); });
      (function beat() { var left = 90000 - (Date.now() - t0); if (left <= 0) return done({ main: ok, unit: "right in 90 seconds", rows: [["Right", ok], ["Wrong", bad]] }); D.getElementById("psyT2").style.width = left / 900 + "%"; R.at(beat, 250); })(); next();
    } });

  /* ---------- 8. find the rule ---------- */
  var CC = ["#d0342c", "#2563c9", "#1d8a46", "#c79200"], SH = ['<circle r="13"/>', '<path d="M0-15L14 11H-14Z"/>', '<rect x="-12" y="-12" width="24" height="24" rx="2"/>', '<path d="M0-16L5-5L16 0L5 5L0 16L-5 5L-16 0L-5-5Z"/>'], AT = [[[50, 70]], [[50, 45], [50, 95]], [[50, 38], [32, 92], [68, 92]], [[32, 45], [68, 45], [32, 95], [68, 95]]];
  function card(c) { return '<svg viewBox="0 0 100 140" aria-hidden="true"><g fill="' + CC[c[0]] + '">' + AT[c[2]].map(function (p) { return '<g transform="translate(' + p[0] + " " + p[1] + ')">' + SH[c[1]] + "</g>"; }).join("") + "</g></svg>"; }
  var CN = ["red", "blue", "green", "yellow"], SN = ["circle", "triangle", "square", "star"];
  function cname(c) { return c[2] + 1 + " " + CN[c[0]] + " " + SN[c[1]]; }
  add({ id: "rules", icon: "target", title: T("Find the rule", "नियम खोजें"), line: T("Card sorting, 5 to 8 minutes", "कार्ड छाँटना, 5 से 8 मिनट"), tests: "Working out a rule from right and wrong, and letting go of it when it changes.", tip: "Do not tell them that the rule changes. Keeping to an old rule is the thing to watch.",
    tell: T("Put the card at the bottom with one of the four at the top. I cannot tell you the rule. The phone will say if you are right.", "नीचे वाले कार्ड को ऊपर के चार में से एक के साथ रखें। नियम मैं नहीं बता सकता या सकती। सही है या नहीं, फ़ोन बताएगा।"),
    run: function (box, done, R) {
      var r = seed(), Q = C.sorter(), piles = [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]], cur, busy = false;
      box.innerHTML = '<div class="psy-piles">' + piles.map(function (p, i) { return '<button type="button" data-p="' + i + '" aria-label="' + cname(p) + '">' + card(p) + "</button>"; }).join("") + '</div><p class="psy-hint" id="psyH" role="status"></p><div class="psy-cardbig" id="psyC"></div>'; var hint = D.getElementById("psyH"), e = D.getElementById("psyC");
      // The three features always point to three different piles, so every choice shows which rule was used.
      function deal() { var x = C.shuffle([0, 1, 2, 3], r); cur = [x[0], x[1], x[2]]; e.innerHTML = card(cur); e.setAttribute("aria-label", cname(cur)); hint.textContent = ""; hint.className = "psy-hint"; busy = false; }
      press(box, "[data-p]", function (b) { if (busy) return; busy = true; var ok = Q.answer(cur, piles[+b.getAttribute("data-p")]); hint.textContent = S(ok ? "right" : "wrong"); hint.className = "psy-hint " + (ok ? "ok" : "no"); I.haptic(ok ? "light" : "warning"); if (Q.done) return R.at(function () { done({ main: Q.found + " of 6", unit: "rules found", rows: [["Rules found", Q.found + " of 6"], ["Cards used", Q.n], ["Right", Q.right], ["Kept to an old rule", Q.stuck]] }); }, 600); R.at(deal, 750); }); deal();
    } });

  /* ---------- 9. patterns ---------- */
  var FS = ["none", "var(--psy-half)", "currentColor"], PS = ['<circle r="9"/>', '<path d="M0-11L10 8H-10Z"/>', '<rect x="-8" y="-8" width="16" height="16"/>'], PA = [[[0, 0]], [[-13, 0], [13, 0]], [[0, -13], [-13, 11], [13, 11]]];
  function pcell(c) { return '<svg viewBox="-32 -32 64 64" aria-hidden="true"><g fill="' + FS[c[2]] + '" stroke="currentColor" stroke-width="2.5">' + PA[c[1]].map(function (p) { return '<g transform="translate(' + p[0] + " " + p[1] + ')">' + PS[c[0]] + "</g>"; }).join("") + "</g></svg>"; }
  add({ id: "patterns", icon: "grid", title: T("Finish the pattern", "पैटर्न पूरा करें"), line: T("Reasoning, 12 pictures", "तर्क, 12 चित्र"), tests: "Reasoning with shapes, with no words needed.", tip: "This is not an IQ test and gives no IQ.",
    tell: T("One box is empty. Touch the picture that finishes the pattern. Take your time.", "एक खाना खाली है। जो चित्र पैटर्न पूरा करे उसे छुएँ। आराम से करें।"),
    run: function (box, done) {
      var r = seed(), k = 0, ok = [0, 0, 0, 0], q, t0 = Date.now();
      function next() { if (k === 12) { var sum = ok.reduce(function (a, b) { return a + b; }, 0); return done({ main: sum + " of 12", unit: "right", rows: [["One rule", ok[0] + " of 3"], ["Two rules", ok[1] + " of 3"], ["Two rules, one diagonal", ok[2] + " of 3"], ["Three rules", ok[3] + " of 3"], ["Time", secs(Date.now() - t0) + " seconds"]] }); } q = C.pattern(Math.floor(k / 3), r);
        box.innerHTML = '<p class="psy-hint">' + X.H("q", { i: k + 1, n: 12 }) + '</p><div class="psy-mat">' + q.cells.map(function (c) { return "<span>" + pcell(c) + "</span>"; }).join("") + '<span class="q">?</span></div><div class="psy-popt">' + q.options.map(function (c, i) { return '<button type="button" data-o="' + i + '" aria-label="' + (i + 1) + '">' + pcell(c) + "</button>"; }).join("") + "</div>"; }
      press(box, "[data-o]", function (b) { if (+b.getAttribute("data-o") === q.answer) ok[Math.floor(k / 3)]++; I.haptic("light"); k++; G.setTimeout(next, 120); }); next();
    } });

  /* ---------- 10. tower ---------- */
  var BC = { R: "#d0342c", G: "#1d8a46", B: "#2563c9" };
  add({ id: "tower", icon: "trend", title: T("Move the balls", "गेंदें हटाएँ"), line: T("Planning, 8 puzzles", "योजना बनाना, 8 पहेलियाँ"), tests: "Thinking ahead before acting.", tip: "Watch whether they stop to plan or start at once.",
    tell: T("Make the bottom look like the top. Touch a peg to lift its top ball, then a peg to put it down. Use as few moves as you can.", "नीचे को ऊपर जैसा बनाएँ। ऊपर वाली गेंद उठाने के लिए खंभा छुएँ, फिर रखने के लिए दूसरा खंभा। कम से कम चालें लें।"),
    run: function (box, done, R) {
      var r = seed(), need = [2, 2, 3, 3, 4, 4, 5, 5], k = 0, st_, goal, mv, held, t0, first, plan = [], perfect = 0, extra = 0, solved = 0;
      function pegs(x, live) { var p = x.split("|"); return '<svg viewBox="0 0 300 120" class="psy-svg tw">' + p.map(function (balls, i) { var cx = 50 + i * 100, top = 108 - C.CAP[i] * 30; return "<g" + (live ? ' class="peg' + (held === i ? " up" : "") + '" data-g="' + i + '" tabindex="0" role="button" aria-label="' + (i + 1) + ": " + (balls || "-") + '"' : "") + '><rect class="hit" x="' + (cx - 48) + '" y="0" width="96" height="120"/><rect class="pole" x="' + (cx - 3) + '" y="' + top + '" width="6" height="' + (108 - top) + '" rx="3"/><rect class="pole" x="' + (cx - 30) + '" y="108" width="60" height="6" rx="3"/>' + balls.split("").map(function (b, j) { return '<circle cx="' + cx + '" cy="' + (94 - j * 28 - (held === i && j === balls.length - 1 && live ? 10 : 0)) + '" r="13.5" fill="' + BC[b] + '"/><text x="' + cx + '" y="' + (98.5 - j * 28 - (held === i && j === balls.length - 1 && live ? 10 : 0)) + '">' + b + "</text>"; }).join("") + "</g>"; }).join("") + "</svg>"; }
      function draw() { box.innerHTML = '<p class="psy-hint">' + X.H("q", { i: k + 1, n: 8 }) + '</p><div class="psy-goal">' + pegs(goal, false) + "</div>" + pegs(st_, true) + '<p class="psy-hint">' + mv + '</p><div class="psy-two">' + '<button type="button" class="sp-btn sec sp-wide" data-skip="1">' + X.H("skip") + "</button></div>"; }
      function next() { if (k === 8) return done({ main: perfect + " of 8", unit: "solved in the fewest moves", rows: [["Solved", solved + " of 8"], ["Solved in the fewest moves", perfect + " of 8"], ["Extra moves", extra], ["Usual wait before the first move", plan.length ? secs(C.median(plan)) + " seconds" : "-"]] }); st_ = C.shuffle(["RGB||", "RG|B|", "R|GB|", "RB||G", "B|R|G"], r)[0]; goal = C.towerGoal(st_, need[k], r); mv = 0; held = null; first = false; t0 = Date.now(); draw(); }
      press(box, ".peg", function (g) { var i = +g.getAttribute("data-g"), p = st_.split("|"); if (!first) { first = true; plan.push(Date.now() - t0); }
        if (held == null) { if (!p[i]) return; held = i; } else if (held === i) held = null; else if (p[i].length < C.CAP[i]) { p[i] += p[held].slice(-1); p[held] = p[held].slice(0, -1); st_ = p.join("|"); held = null; mv++; I.haptic("light"); } else { I.haptic("warning"); held = null; }
        draw(); if (st_ === goal) { solved++; if (mv === need[k]) perfect++; else extra += mv - need[k]; k++; R.at(next, 700); } else if (mv >= 20) { k++; R.at(next, 300); } });
      press(box, "[data-skip]", function () { k++; next(); }); next();
    } });

  /* ---------- 11. word list, scored by the examiner ---------- */
  add({ id: "words", icon: "note", mode: "0", title: T("Learn the words", "शब्द याद करें"), line: T("Ten words, three tries, then later", "दस शब्द, तीन बार, फिर बाद में"), tests: "Learning new words, and keeping them after a delay.", tip: "You read the words and tick what they say. Use the other list next time. The words follow the language of the screen.",
    tell: T("I will read ten words. When I stop, tell me all you can remember, in any order. We will do it three times, and once more later.", "मैं दस शब्द पढ़ूँगा या पढ़ूँगी। रुकने पर जितने याद हों बताएँ, किसी भी क्रम में। यह तीन बार होगा, और एक बार बाद में।"),
    pick: function () { return modes(this.mode, [["0", T("List 1", "सूची 1")], ["1", T("List 2", "सूची 2")]]); },
    run: function (box, done, R, dat) {
      var w = dat.words[P.hi() ? "hi" : "en"][+this.mode], k = 0, got = [], ex = 0, tEnd = 0;
      function draw() { got[k] = got[k] || {}; box.innerHTML = '<p class="psy-hint">' + (k < 3 ? X.H("q", { i: k + 1, n: 3 }) : en("Later: do not read the words again")) + '</p><div class="psy-ticks">' + w.map(function (x, i) { return '<label class="psy-tick"><input type="checkbox" data-w="' + i + '"' + (got[k][i] ? " checked" : "") + "><span><b>" + esc(x) + "</b></span></label>"; }).join("") + '</div><button type="button" class="sp-btn sec sp-wide" data-ex="1">' + en("A word not on the list") + " (" + ex + ')</button><button type="button" class="sp-btn pri sp-wide" data-nx="1">' + H(k === 3 ? "done" : "next") + "</button>"; }
      function wait() { box.innerHTML = '<div class="psy-stage"><span id="psyW"></span></div><p class="psy-hint">' + en("Talk or do another task for at least 5 minutes, then ask for the words again. Keep this screen open.") + '</p><button type="button" class="sp-btn pri sp-wide" data-late="1">' + en("Ask for the words now") + "</button>"; (function b() { var e = D.getElementById("psyW"); if (!e) return; e.textContent = C.hms(Date.now() - tEnd); R.at(b, 1000); })(); }
      function n(o) { return Object.keys(o || {}).filter(function (i) { return o[i]; }).length; }
      box.addEventListener("change", function (e) { var i = e.target.getAttribute && e.target.getAttribute("data-w"); if (i != null) got[k][i] = e.target.checked; });
      press(box, "[data-ex]", function (b) { ex++; b.textContent = "A word not on the list (" + ex + ")"; });
      press(box, "[data-nx]", function () { if (k === 3) return done({ main: n(got[3]) + " of 10", unit: "words later", rows: [["Try 1, 2 and 3", [0, 1, 2].map(function (i) { return n(got[i]); }).join(", ") + " of 10"], ["Later (" + Math.max(1, Math.round((got.t - tEnd) / 60000)) + " min)", n(got[3]) + " of 10"], ["Words not on the list", ex]] }); k++; if (k === 3) { tEnd = Date.now(); wait(); } else draw(); });
      press(box, "[data-late]", function () { got.t = Date.now(); draw(); }); draw();
    } });

  /* ---------- 12. clock drawing, scored by the examiner ---------- */
  var CK = ["The circle is closed and round enough", "All twelve numbers are there, none repeated", "The numbers are in order and spaced round the clock", "There are two hands from near the centre", "The hands show ten past eleven"];
  add({ id: "clock", icon: "clock", title: T("Draw a clock", "घड़ी बनाएँ"), line: T("On the screen, 3 minutes", "स्क्रीन पर, 3 मिनट"), tests: "Planning, space, and understanding numbers.", tip: "Paper is better if the hand is shaky or the screen is small. This checklist is ours and has no cut-off.",
    tell: T("Draw a clock face with your finger. Put in all the numbers. Then set the hands to ten past eleven.", "उँगली से घड़ी बनाएँ। सारी संख्याएँ लिखें। फिर सुइयाँ ग्यारह बजकर दस मिनट पर लगाएँ।"),
    run: function (box, done) {
      box.innerHTML = '<canvas id="psyCv" class="psy-cv" width="680" height="680" aria-label="' + esc(I.t(this.title)) + '"></canvas><div class="psy-two"><button type="button" class="sp-btn sec sp-wide" data-u="u">' + H("undo") + '</button><button type="button" class="sp-btn sec sp-wide" data-u="c">' + H("clear") + '</button></div><button type="button" class="sp-btn pri sp-wide" data-u="d">' + H("done") + "</button>";
      var got = {}; if (G.SMD_INK && host._draw) return clockInk(box, done, got);
      var cv = D.getElementById("psyCv"), x = cv.getContext("2d"), L = [], cur = null, t0 = 0;
      function paint() { x.fillStyle = "#fbfaf6"; x.fillRect(0, 0, 680, 680); x.strokeStyle = "#1a1c24"; x.lineWidth = 7; x.lineCap = x.lineJoin = "round"; L.forEach(function (l) { x.beginPath(); l.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else { x.moveTo(p[0], p[1]); x.lineTo(p[0] + 0.1, p[1]); } }); x.stroke(); }); }
      function pt(e) { var b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * 680 / b.width, (e.clientY - b.top) * 680 / b.height]; }
      cv.addEventListener("pointerdown", function (e) { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (z) {} if (!t0) t0 = Date.now(); cur = [pt(e)]; L.push(cur); paint(); }); cv.addEventListener("pointermove", function (e) { if (cur) { cur.push(pt(e)); paint(); } }); ["pointerup", "pointercancel"].forEach(function (n) { cv.addEventListener(n, function () { cur = null; }); }); paint();
      press(box, "[data-u]", function (b) { var a = b.getAttribute("data-u"); if (a === "u") { L.pop(); return paint(); } if (a === "c") { L = []; return paint(); } if (!L.length) return; var ms = Date.now() - t0, img = cv.toDataURL("image/png");
        box.innerHTML = '<img class="psy-cv" alt="" src="' + img + '"><div class="psy-ticks">' + CK.map(function (c, i) { return '<label class="psy-tick"><input type="checkbox" data-k="' + i + '"><span>' + en(c) + "</span></label>"; }).join("") + '</div><button type="button" class="sp-btn pri sp-wide" data-fin="1">' + H("done") + "</button>";
        box.addEventListener("change", function (e) { got[e.target.getAttribute("data-k")] = e.target.checked; });
        press(box, "[data-fin]", function () { done({ main: CK.filter(function (c, i) { return got[i]; }).length + " of 5", unit: "parts right", rows: CK.map(function (c, i) { return [c, got[i] ? "Yes" : "No"]; }).concat([["Time", secs(ms) + " seconds"]]) }); }); });
    } });
  /* the clock with its strokes kept: replay, order and pauses (psyche-draw.js draws them) */
  function clockInk(box, done, got) {
    var N = G.INK_CORE, ink = G.SMD_INK.attach(D.getElementById("psyCv"), { width: 7 });
    press(box, "[data-u]", function (b) {
      var a = b.getAttribute("data-u"); if (a === "u") return ink.undo(); if (a === "c") return ink.clear(); var L = ink.strokes(); if (!L.length) return; ink.stop(); var f = N.facts(L), see = host._draw.show(L, 680);
      box.innerHTML = '<div id="psyClk"></div><div class="psy-ticks">' + CK.map(function (c, i) { return '<label class="psy-tick"><input type="checkbox" data-k="' + i + '"><span>' + en(c) + "</span></label>"; }).join("") + '</div><button type="button" class="sp-btn pri sp-wide" data-fin="1">' + H("done") + "</button>"; see(D.getElementById("psyClk"));
      box.addEventListener("change", function (e) { got[e.target.getAttribute("data-k")] = e.target.checked; });
      press(box, "[data-fin]", function () { done({ main: CK.filter(function (c, i) { return got[i]; }).length + " of 5", unit: "parts right", rows: CK.map(function (c, i) { return [c, got[i] ? "Yes" : "No"]; }).concat([["Time", secs(f.ms) + " seconds"], ["Lines drawn", f.strokes], ["Pauses over 1 second", f.pauses.length], ["Longest pause", f.longest ? secs(f.longest) + " seconds" : "none"], ["Drawn with", ink.pen() ? "Pencil" : "finger"]]), show: see }); });
    });
  }
  host._tasks = { open: open, Run: Run, press: press, seed: seed, modes: modes };
})(typeof window !== "undefined" ? window : this);
