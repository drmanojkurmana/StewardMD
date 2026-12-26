/* Psychē drawing tests: spiral, writing, pressure, line bisection, crossing out, copying and tracing. ES5. Flag smd_pencil_tests.
   Strokes: ink-capture.js. Numbers: ink-core.js. Real size: screen-scale.js. Every layout, shape and sentence here is our own; no licensed
   form, card or norm. A result compares one person with themselves on the same device and hand: no cut-off, no diagnosis. */
(function (G) {
  "use strict";
  var host = G.PSYCHE, P = host && host._p, X = host && host._tests, K = host && host._tasks, C = G.INK_CORE;
  if (!P || !X || !K || !C || !G.SMD_INK || !(G.SMD_ACC_FLAGS && G.SMD_ACC_FLAGS.on("smd_pencil_tests"))) return;
  var I = host._internal, D = G.document, T = P.T, esc = I.esc, W = 680;
  var SC = G.SMD_SCALE, HANDS = [["R", T("Right hand", "दायाँ हाथ")], ["L", T("Left hand", "बायाँ हाथ")]];
  var S = { undo: T("Undo", "हटाएँ"), clear: T("Clear", "साफ़ करें"), done: T("Done", "हो गया"), next: T("Next line", "अगली रेखा"), play: T("Replay", "फिर चलाएँ"), fast: T("4 times faster", "4 गुना तेज़"), order: T("Show the order", "क्रम दिखाएँ"), orderNote: T("Colour runs from the first line drawn (blue) to the last (orange).", "रंग पहली रेखा (नीला) से आख़िरी (नारंगी) तक बदलता है।"), few: T("Draw a little more first.", "पहले थोड़ा और बनाएँ।"), pencil: T("Pressure needs an Apple Pencil or another pressure pen. A finger gives none.", "दबाव के लिए Apple Pencil या दबाव वाला पेन चाहिए। उँगली से दबाव नहीं मिलता।") };
  function t(k) { return I.t(S[k]); }
  function draft() { return '<p class="sp-small">' + esc(I.t(T("Draft. Not yet signed by a neurologist.", "ड्राफ़्ट। न्यूरोलॉजिस्ट ने अभी जाँचा नहीं।"))) + "</p>"; }
  function pad(box, h, o, buttons) {
    box.innerHTML = '<canvas id="psyCv" class="psy-cv" width="' + W + '" height="' + h + '" role="img" aria-label="' + esc(o.label) + '"></canvas>' + (buttons || '<div class="psy-two"><button type="button" class="sp-btn sec sp-wide" data-u="u">' + esc(t("undo")) + '</button><button type="button" class="sp-btn sec sp-wide" data-u="c">' + esc(t("clear")) + '</button></div><button type="button" class="sp-btn pri sp-wide" data-u="d">' + esc(t("done")) + "</button>");
    var cv = D.getElementById("psyCv"), ink = G.SMD_INK.attach(cv, o), css = cv.clientWidth / W;
    ink.mm = SC && SC.ppm() ? function (u) { return SC.mm(u * css, cv); } : null; return ink;
  }
  function tools(box, ink, fin) { K.press(box, "[data-u]", function (b) { var a = b.getAttribute("data-u"); if (a === "u") ink.undo(); else if (a === "c") ink.clear(); else if (!ink.strokes().length || C.total(ink.strokes()) < 800) I.toast(t("few")); else fin(ink.strokes()); }); }
  function sec(ms) { return (ms / 1000).toFixed(1) + " seconds"; }
  function size(ink, u) { return ink.mm ? ink.mm(u).toFixed(1) + " mm" : null; }
  function dev(ink) { return ink.pen() ? "Pencil" : "finger"; }
  function bg(cv, fn) { return function (x) { x.fillStyle = "#fbfaf6"; x.fillRect(0, 0, cv.w, cv.h); x.strokeStyle = "#b9b3a2"; x.fillStyle = "#1a1c24"; x.lineWidth = 3; x.lineCap = "round"; fn(x); }; }
  function common(ink, L) { var f = C.facts(L), rows = [["Drawn with", dev(ink)], ["Time", sec(f.ms)], ["Pen lifts", f.lifts], ["Pauses over 1 second", f.pauses.length + (f.longest >= 1000 ? ", longest " + sec(f.longest) : "")]]; if (ink.mm) rows.push(["Average speed", ink.mm(f.speed || 0).toFixed(0) + " mm a second"]); else rows.push(["Real size", "not given: measure this screen once"]); return rows; }
  function pr(L) { var p = C.pressure(L); return p ? [["Pencil pressure, average", Math.round(p.mean * 100) + "% of the most the Pencil can read"], ["Pressure unevenness", p.cv + "%"]] : [["Pressure", "not measured: Apple Pencil only"]]; }
  /* the drawing with replay and order, under any result */
  function show(L, h, back) {
    return function (el) {
      el.innerHTML = '<canvas class="psy-cv" width="' + W + '" height="' + h + '"></canvas><div class="psy-two"><button type="button" class="sp-btn sec sp-wide" data-r="1">' + esc(t("play")) + '</button><button type="button" class="sp-btn sec sp-wide" data-r="4">' + esc(t("fast")) + '</button></div><button type="button" class="sp-btn sec sp-wide" data-r="o" aria-pressed="false">' + esc(t("order")) + '</button><p class="sp-small" data-n hidden>' + esc(t("orderNote")) + "</p>";
      var cv = el.querySelector("canvas"), ink = G.SMD_INK.attach(cv, { background: back }), stop = null, on = false; ink.stop(); L.forEach(function (l) { ink.strokes().push(l); }); ink.paint(); cv.style.touchAction = "auto";
      function col(i) { return "hsl(" + (L.length > 1 ? 215 - i / (L.length - 1) * 190 : 215) + " 85% 38%)"; }
      K.press(el, "[data-r]", function (b) { if (stop) stop(); stop = null; var r = b.getAttribute("data-r"); if (r === "o") { on = !on; b.setAttribute("aria-pressed", on); el.querySelector("[data-n]").hidden = !on; return ink.paint(null, on ? col : null); } stop = ink.replay(+r); });
    };
  }
  function add(x) { X.add({ id: x.id, group: "draw", icon: x.icon, title: x.title, line: x.line, open: function (back) { K.open(x, back); } }); }
  function hand(me) { return me.mode === "R" ? "right" : "left"; }
  function pick() { return K.modes(this.mode, HANDS); }

  /* ---------- spiral ---------- */
  add({ id: "spiral", icon: "route", mode: "R", pick: pick, title: T("Draw a spiral", "स्पाइरल बनाएँ"), line: T("Shake and evenness, 1 minute each hand", "कंपन और समानता, हर हाथ 1 मिनट"), tests: "Tremor of the hand while it draws, and how evenly the turns open out.", tip: "Do both hands. Rest neither the hand nor the forearm on the table, and do it the same way each time.",
    tell: T("Start at the dot. Draw a spiral outwards, about four turns, without lifting. Do not rest your hand on the screen.", "बिंदु से शुरू करें। बिना उठाए, बाहर की ओर लगभग चार चक्कर का स्पाइरल बनाएँ। हाथ स्क्रीन पर न टिकाएँ।"),
    run: function (box, done) {
      var me = this, back = bg({ w: W, h: W }, function (x) { x.beginPath(); x.arc(340, 340, 8, 0, 7); x.fill(); }), ink = pad(box, W, { label: I.t(this.title), background: back });
      tools(box, ink, function (L) {
        var r = C.spiral(L, [L[0][0][0], L[0][0][1]]); if (!r || r.turns < 1.5) return I.toast(t("few")); var w = r.wobble, rows = [["Wobble", w && w.clear ? w.hz + " Hz" + (ink.mm ? ", about " + ink.mm(w.size).toFixed(2) + " mm" : "") : "no steady rhythm found"], ["Turns", r.turns.toFixed(1)]];
        if (ink.mm) rows.push(["Gap between turns", size(ink, r.gap)], ["Unevenness of the turns", size(ink, r.unevenness)]);
        var name = hand(me) + " hand, " + dev(ink); done({ main: w && w.clear ? w.hz : "None clear", unit: (w && w.clear ? "shakes a second, " : "no steady rhythm, ") + name, name: name, rows: rows.concat(common(ink, L), pr(L)), show: show(L, W, back) });
      });
    } });

  /* ---------- writing: loops and a sentence ---------- */
  add({ id: "writing", icon: "edit", mode: "loops", title: T("Loops and a sentence", "लूप और एक वाक्य"), line: T("Size of writing, and whether it shrinks", "लिखावट का आकार, और क्या वह घटता है"), tests: "Size and speed of writing, and whether it gets smaller along the line.", tip: "Use the hand they write with. An iPad with a Pencil is much better than a phone.",
    pick: function () { return K.modes(this.mode, [["loops", T("Loops", "लूप")], ["line", T("A sentence", "एक वाक्य")]]); },
    tell: T("Loops: write joined loops, all the same size, from one side to the other. Sentence: write \"The bus was late again today\" on the line, or any sentence in your own language.", "लूप: एक तरफ़ से दूसरी तरफ़ तक जुड़े हुए, एक ही आकार के लूप बनाएँ। वाक्य: रेखा पर अपनी भाषा का कोई भी वाक्य लिखें, जैसे \"आज बस फिर देर से आई\"।"),
    run: function (box, done) {
      var me = this, H = 380, back = bg({ w: W, h: H }, function (x) { x.beginPath(); x.moveTo(20, 260); x.lineTo(660, 260); x.stroke(); }), ink = pad(box, H, { label: I.t(this.title), background: back });
      tools(box, ink, function (L) {
        var lo = me.mode === "loops", r = lo ? C.loops(L) : C.writing(L); if (!r || r.change == null) return I.toast(t("few")); var name = (lo ? "loops, " : "sentence, ") + dev(ink), rows = [["Last third against the first", r.change > 0 ? r.change + "% bigger" : r.change < 0 ? -r.change + "% smaller" : "the same"]];
        if (ink.mm) rows.push(["Height at the start", size(ink, r.first)], ["Height at the end", size(ink, r.last)]); var k = C.peaks(L); if (k != null) rows.push(["Speed peaks (more means less smooth)", k.toFixed(1) + " a second"]);
        done({ main: (r.change > 0 ? "+" : "") + r.change + "%", unit: "change in height along the line, " + name, name: name, rows: rows.concat(common(ink, L), pr(L)), show: show(L, H, back) });
      });
    } });

  /* ---------- pressure ---------- */
  add({ id: "pressure", icon: "trend", mode: "R", pick: pick, title: T("Pencil pressure", "Pencil का दबाव"), line: T("Hold a steady press for 10 seconds", "10 सेकंड बराबर दबाव"), tests: "How steadily the hand holds a light press on the Pencil.", tip: "The iPad gives pressure as a part of the most the Pencil can read, not in newtons or grams.",
    tell: T("Draw slowly along the line with the Pencil. Keep the same light pressure from start to end.", "Pencil से रेखा पर धीरे-धीरे चलें। शुरू से अंत तक एक जैसा हल्का दबाव रखें।"),
    run: function (box, done) {
      var me = this, H = 300, back = bg({ w: W, h: H }, function (x) { x.beginPath(); x.moveTo(30, 150); x.lineTo(650, 150); x.stroke(); }), ink = pad(box, H, { label: I.t(this.title), background: back });
      tools(box, ink, function (L) {
        var p = C.pressure(L); if (!p) { box.insertAdjacentHTML("afterbegin", '<div class="psy-warn" role="alert"><p>' + esc(t("pencil")) + "</p></div>"); return; } var name = hand(me) + " hand";
        done({ main: p.cv + "%", unit: "unevenness of pressure, " + name, name: name, rows: pr(L).concat([["Most pressure", Math.round(p.max * 100) + "%"]], common(ink, L)), show: function (el) { var w = 600, pts = p.curve.map(function (v, i) { return (i * w / (p.curve.length - 1)).toFixed(1) + " " + (150 - v / Math.max(0.2, p.max) * 130).toFixed(1); }); el.innerHTML = '<svg class="psy-svg" viewBox="-6 0 612 160" role="img" aria-label="Pressure from start to end"><path class="tr" style="opacity:1" d="M' + pts.join("L") + '"/></svg><p class="sp-small">' + esc(I.t(T("Pressure from start to end", "शुरू से अंत तक दबाव"))) + "</p>"; } });
      });
    } });

  /* ---------- line bisection ---------- */
  add({ id: "middle", icon: "target", title: T("Mark the middle", "बीच में निशान लगाएँ"), line: T("Nine lines, 2 minutes", "नौ रेखाएँ, 2 मिनट"), tests: "Attention to the left and right side of space.", tip: "Keep the screen straight in front of the middle of the body. Do not turn it or point to the ends.",
    tell: T("Mark the middle of each line with one small stroke. Then touch Next line.", "हर रेखा के बीचोबीच एक छोटा निशान लगाएँ। फिर अगली रेखा छुएँ।"),
    run: function (box, done) {
      var r = K.seed(), H = 360, LN = [], i, k = 0, res = []; for (i = 0; i < 9; i++) { var len = [360, 460, 560][i % 3], room = W - 40 - len, at = 20 + [0, 0.5, 1][Math.floor(i / 3)] * room; LN.push([at, at + len, 110 + r() * 140]); } LN = G.PSYCHE_CORE.shuffle(LN, r);
      var ink = pad(box, H, { label: I.t(this.title), width: 5, background: function (x) { x.fillStyle = "#fbfaf6"; x.fillRect(0, 0, W, H); var q = LN[k]; if (!q) return; x.strokeStyle = "#1a1c24"; x.lineWidth = 5; x.beginPath(); x.moveTo(q[0], q[2]); x.lineTo(q[1], q[2]); x.stroke(); } }, '<div class="psy-two"><button type="button" class="sp-btn sec sp-wide" data-u="c">' + esc(t("clear")) + '</button><button type="button" class="sp-btn pri sp-wide" data-u="n">' + esc(t("next")) + '</button></div><p class="psy-hint" id="psyH">1 / 9</p>'), mm = ink.mm, pen = dev;
      K.press(box, "[data-u]", function (b) {
        if (b.getAttribute("data-u") === "c") return ink.clear(); var L = ink.strokes(); if (!L.length) return I.toast(t("few"));
        var q = LN[k], l = L[L.length - 1], best = l.reduce(function (m, p) { return Math.abs(p[1] - q[2]) < Math.abs(m[1] - q[2]) ? p : m; }, l[0]), z = C.bisect(q[0], q[1], best[0]); z.len = q[1] - q[0]; z.dev = pen(ink); res.push(z); I.haptic("light"); k++;
        if (k < 9) { ink.clear(); D.getElementById("psyH").textContent = k + 1 + " / 9"; return; }
        var m = res.reduce(function (a, y) { return a + y.pct; }, 0) / 9, side = function (v) { return Math.abs(v).toFixed(1) + "% " + (v > 0 ? "to the right" : v < 0 ? "to the left" : ""); }, rows = [["Average error, of half the line", side(m)]]; if (mm) rows.push(["Average error", Math.abs(mm(res.reduce(function (a, y) { return a + y.off; }, 0) / 9)).toFixed(1) + " mm " + (m > 0 ? "right" : "left")]);
        [360, 460, 560].forEach(function (n, j) { var a = res.filter(function (y) { return Math.abs(y.len - n) < 1; }); rows.push([["Short", "Middle", "Long"][j] + " lines", side(a.reduce(function (s, y) { return s + y.pct; }, 0) / a.length)]); });
        rows.push(["Drawn with", res[0].dev]); done({ main: (m > 0 ? "+" : "") + m.toFixed(1) + "%", unit: "of half the line. Minus is left, plus is right", name: res[0].dev, rows: rows });
      });
    } });

  /* ---------- crossing out ---------- */
  var GLY = { star: "M0-15L4-5L15-4L7 4L9 15L0 9L-9 15L-7 4L-15-4L-4-5Z", drop: "M0-15C10-2 11 3 11 6A11 11 0 0 1-11 6C-11 3-10-2 0-15Z", kite: "M0-15L10 0L0 15L-10 0Z", moon: "M6-14A15 15 0 1 0 6 14A12 12 0 0 1 6-14Z" };
  add({ id: "crossout", icon: "list", title: T("Find every drop", "हर बूँद ढूँढें"), line: T("Search on both sides, 2 minutes", "दोनों ओर खोज, 2 मिनट"), tests: "Searching the whole page, and missing one side of it.", tip: "Watch where they start. Do not point or prompt towards a side.",
    tell: T("Touch or cross out every drop. Leave the other shapes. Say when you have finished.", "हर बूँद को छुएँ या काटें। बाकी आकृतियाँ छोड़ दें। पूरा होने पर बताएँ।"),
    run: function (box, done) {
      var r = K.seed(), H = 860, items = [], c, y; for (y = 0; y < 10; y++) for (c = 0; c < 8; c++) items.push({ x: 42 + c * 85 + (r() - 0.5) * 34, y: 46 + y * 85 + (r() - 0.5) * 34, target: false, g: ["star", "kite", "moon"][Math.floor(r() * 3)] });
      ["l", "r"].forEach(function (side) { G.PSYCHE_CORE.shuffle(items.filter(function (q) { return (q.x < W / 2) === (side === "l"); }), r).slice(0, 14).forEach(function (q) { q.target = true; q.g = "drop"; }); });
      var hit = {}, order = [], t0 = Date.now();
      function mark(p) { items.forEach(function (q, i) { if (!hit[i] && Math.hypot(p[0] - q.x, p[1] - q.y) < 24) { hit[i] = 1; order.push(i); I.haptic("light"); } }); }
      var back = function (x) { x.fillStyle = "#fbfaf6"; x.fillRect(0, 0, W, H); items.forEach(function (q) { x.save(); x.translate(q.x, q.y); x.fillStyle = "#2b2e39"; x.fill(new G.Path2D(GLY[q.g])); x.restore(); }); };
      var ink = pad(box, H, { label: I.t(this.title), width: 4, background: back, point: mark }, '<button type="button" class="sp-btn pri sp-wide" data-u="d">' + esc(t("done")) + "</button>");
      K.press(box, "[data-u]", function () {
        if (!order.length) return I.toast(t("few")); var z = C.cancel(items, hit, W / 2), n = z.left[0] + z.right[0], f = items[order[0]], name = dev(ink), L = ink.strokes();
        done({ main: n + " of 28", unit: "drops found, " + name, name: name, rows: [["Left half", z.left[0] + " of " + z.left[1]], ["Right half", z.right[0] + " of " + z.right[1]], ["Other shapes marked", z.wrong], ["Started on", f.x < W / 2 ? "the left" : "the right"], ["Time", sec(Date.now() - t0)], ["Drawn with", name]], show: show(L, H, function (x) { back(x); x.strokeStyle = "#c2321f"; x.lineWidth = 5; z.missed.forEach(function (i) { x.beginPath(); x.arc(items[i].x, items[i].y, 27, 0, 7); x.stroke(); }); }) });
      });
    } });

  /* ---------- copying and tracing ---------- */
  var FIG = { a: [[[120, 300], [120, 120], [260, 60], [400, 120], [400, 300], [120, 300]], [[260, 60], [260, 300]], [[400, 210], [540, 210], [540, 300], [400, 300]]], b: [[[90, 180], [180, 80], [270, 180], [360, 80], [450, 180], [540, 80], [600, 180]]] };
  add({ id: "copy", icon: "route", mode: "a", title: T("Copy and trace", "देखकर बनाएँ और ऊपर से चलाएँ"), line: T("A shape to copy, a path to trace", "बनाने के लिए आकृति, चलाने के लिए रास्ता"), tests: "Building a shape from its parts, and guiding the hand along a line.", tip: "For copying, look at missing parts, turning and crowding yourself. The phone gives time, lifts and size only.",
    pick: function () { return K.modes(this.mode, [["a", T("Copy", "देखकर बनाएँ")], ["b", T("Trace", "ऊपर से चलाएँ")]]); },
    tell: T("Copy: draw the same shape in the empty space below it. Trace: draw on top of the grey line, as exactly as you can.", "देखकर बनाएँ: नीचे खाली जगह में वही आकृति बनाएँ। ऊपर से चलाएँ: धूसर रेखा के ठीक ऊपर चलाएँ।"),
    run: function (box, done) {
      var me = this, tr = me.mode === "b", H = tr ? 300 : 720, back = bg({ w: W, h: H }, function (x) { x.strokeStyle = tr ? "#c9c2ae" : "#1a1c24"; x.lineWidth = tr ? 10 : 5; x.lineJoin = "round"; FIG[me.mode].forEach(function (l) { x.beginPath(); l.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p[0], p[1] + (tr ? 20 : 0)); }); x.stroke(); }); if (!tr) { x.strokeStyle = "#d8d2c0"; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 350); x.lineTo(W, 350); x.stroke(); } }), ink = pad(box, H, { label: I.t(this.title), background: back });
      tools(box, ink, function (L) {
        var name = (tr ? "trace, " : "copy, ") + dev(ink);
        if (tr) { var z = C.trace(L, FIG.b[0].map(function (p) { return [p[0], p[1] + 20]; }), 22), rows = [["Path covered", z.covered + "%"]]; if (ink.mm) rows.unshift(["Average distance from the line", size(ink, z.mean)], ["Largest distance", size(ink, z.max)]); return done({ main: ink.mm ? ink.mm(z.mean).toFixed(1) : z.covered + "%", unit: (ink.mm ? "mm from the line, " : "of the path covered, ") + name, name: name, rows: rows.concat(common(ink, L)), show: show(L, H, back) }); }
        var f = C.facts(L); done({ main: sec(f.ms).replace(" seconds", ""), unit: "seconds, " + name, name: name, rows: [["Size of the copy against the shape", Math.round(Math.max(f.w / 420, f.h / 240) * 100) + "%"]].concat(common(ink, L)), show: show(L, H, back) });
      });
    } });

  /* ---------- measure this screen ---------- */
  X.add({ id: "screenmm", group: "draw", icon: "grid", title: T("Measure this screen", "यह स्क्रीन मापें"), line: T("Once, with a bank card, so results can be in millimetres", "एक बार, बैंक कार्ड से, ताकि नतीजे मिलीमीटर में आएँ"), open: function (back) { P.screen({ view: "psy-scale", noNote: true, title: I.t(T("Measure this screen", "यह स्क्रीन मापें")), back: back, html: '<div id="psyScale"></div>' }); SC.calibrate(D.getElementById("psyScale"), function () { I.haptic("success"); back(); }, P.hi() ? "hi" : "en"); } });
  host._draw = { show: show, draft: draft };
})(typeof window !== "undefined" ? window : this);
