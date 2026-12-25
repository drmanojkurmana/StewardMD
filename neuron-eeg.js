/* Neûron EEG Lab: a drawn trace on canvas in real units. Drag to scroll, tap to mark, then name the pattern. ES5. */
(function (G) {
  "use strict";
  var host = G.NEURON, L = host && host._labs;
  if (!L) return;
  var I = host._internal, A = I.ACTIONS, esc = I.esc, ico = I.ico, T = L.T, s = L.s, h = L.h, K = I.KEYS, REAL = G.SPECIALTY_REAL.create(host);
  function M() { return G.NEURON_MODELS && G.NEURON_MODELS.eeg; }
  function $(id) { return G.document.getElementById(id); }
  var S = {
    title: T("EEG Lab", "EEG लैब"), line: T("Read drawn traces, mark the pattern, name it", "बनाई गई trace पढ़ें, pattern पर निशान लगाएँ, नाम बताएँ"),
    intro: T("Drag along each record, tap the pattern to mark it, then name it.", "हर record को खींचकर देखें, pattern छूकर निशान लगाएँ, फिर उसका नाम बताएँ।"),
    patient: T("Patient {n}", "मरीज़ {n}"), awake: T("awake", "जागे हुए"), drowsy: T("drowsy", "उनींदी अवस्था"), asleep: T("asleep", "नींद में"), coma: T("in coma", "coma में"), sedated: T("sedated", "दवा से बेहोश"),
    trace: T("EEG trace", "EEG trace"), keys: T("Keyboard: left and right arrows scroll. On the trace, Enter marks the middle of the view, up and down change the channel.", "Keyboard: बाएँ और दाएँ arrow से आगे-पीछे जाएँ। Trace पर Enter बीच में निशान लगाता है, ऊपर और नीचे के arrow channel बदलते हैं।"),
    prev: T("Go back", "पीछे जाएँ"), next: T("Go forward", "आगे जाएँ"), pos: T("Place in the record", "Record में जगह"), page: T("{a} to {b} s of {n} s", "{n} में से {a} से {b} सेकंड"),
    hint: T("Drag to scroll. Tap the pattern to mark it.", "आगे-पीछे जाने के लिए खींचें। निशान लगाने के लिए pattern छुएँ।"), none: T("Nothing abnormal to mark", "निशान लगाने लायक कुछ असामान्य नहीं"), noneYes: T("You marked nothing abnormal: right", "आपने कुछ असामान्य नहीं माना: सही"), noneNo: T("There was nothing abnormal to mark here.", "यहाँ निशान लगाने लायक कुछ असामान्य नहीं था।"), missed: T("There was a pattern to mark. The green part shows it.", "यहाँ एक pattern था। हरा भाग वही है।"), 
    marked: T("Marked at {t} s, {c}", "{t} s पर निशान, {c}"), move: T("Tap again or drag the line to move it.", "बदलने के लिए दूसरी जगह छुएँ या रेखा खींचें।"), whereQ: T("Where is it largest?", "यह सबसे बड़ा कहाँ है?"), whole: T("Whole head", "पूरा सिर"), clear: T("Remove mark", "निशान मिटाएँ"), first: T("First mark the pattern, or choose nothing abnormal. Then answer.", "पहले pattern पर निशान लगाएँ, या कुछ असामान्य नहीं चुनें। फिर उत्तर दें।"),
    montage: T("Montage", "Montage"), banana: T("Banana", "Banana"), transverse: T("Transverse", "Transverse"), average: T("Average", "Average"),
    lf: T("Low filter", "Low filter"), hf: T("High filter", "High filter"), notch: T("Notch filter", "Notch filter"), sens: T("Sensitivity", "Sensitivity"), off: T("Off", "बंद"), perMm: T("{n} uV/mm", "{n} uV/mm"),
    scale: T("Negative is up. More uV per mm makes the waves smaller.", "Negative ऊपर की ओर है। uV/mm बढ़ाने पर waves छोटी दिखती हैं।"),
    you: T("Your mark", "आपका निशान"), timeOk: T("Time: right", "समय: सही"), timeNo: T("Time: not right. The green part is the pattern.", "समय: सही नहीं। हरा भाग ही pattern है।"), placeOk: T("Place: right", "जगह: सही"), placeNo: T("Place: not right. It is largest at {c}.", "जगह: सही नहीं। यह {c} पर सबसे बड़ा है।"), placeGen: T("Place: this pattern is everywhere, so any channel is right.", "जगह: यह pattern पूरे सिर पर है, इसलिए कोई भी channel सही है।"), L: T("the left side", "बाईं ओर"), R: T("the right side", "दाईं ओर"),
    realP: T("an EEG", "EEG"), realNote: T("To mark the pattern, go back to the drawn view.", "Pattern पर निशान लगाने के लिए बने हुए चित्र पर लौटें।"),
    see: T("See it on the trace", "Trace पर देखें"), whyH: T("Why", "क्यों"), trapH: T("Do not mix it up with", "इससे न मिलाएँ"), flat: T("A flat trace never proves brain death on its own.", "केवल सपाट trace से brain death कभी साबित नहीं होती।"), nextR: T("Next record", "अगला record"), allR: T("All records", "सभी record"),
    p1: T("Practice traces drawn by the app. Never load a real patient's recording.", "App की बनाई practice trace। असली मरीज़ की recording कभी न डालें।")
  };
  // Rows in each block and the block's name, in the order the model lists its channels.
  var CHAIN = [[3, T("Front pole", "Front pole")], [4, T("Frontal", "Frontal")], [4, T("Central", "Central")], [4, T("Parietal", "Parietal")], [3, T("Occipital", "Occipital")]];
  var GROUPS = {
    banana: [[4, T("Left temporal", "बायाँ temporal")], [4, T("Right temporal", "दायाँ temporal")], [4, T("Left central", "बायाँ central")], [4, T("Right central", "दायाँ central")], [2, T("Midline", "बीच की रेखा")]],
    transverse: CHAIN, average: [2, 5, 5, 5, 2].map(function (n, i) { return [n, CHAIN[i][1]]; })
  };
  var SENS = [3, 5, 7, 10, 15, 20, 30, 50], MM = 3.78; // CSS pixels in a millimetre
  var D = null, c = null, U = null, rec = null, cache = {}, geo = null;

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function channels() {
    var m = M(), key = [U.mont, U.lf, U.hf, U.notch].join("|");
    if (!cache[key]) cache[key] = m.montage(rec, U.mont).map(function (ch) { return { label: ch.label.replace("-Av", ""), data: m.filter(ch.data, m.FS, { lf: U.lf, hf: U.hf, notch: U.notch ? 50 : 0 }) }; });
    return cache[key];
  }
  /* The recipe repeats some patterns (blinks, spikes) and starts others before the stored mark, so a mark is right on any
     stretch where that pattern is drawn. Blinks and whole-scalp muscle are the same on both sides. */
  function stretches() {
    var k = c.ask.mark, ev, main;
    if (!k) return [];
    ev = c.trace.events; main = ev.slice().sort(function (a, b) { return Math.abs(a.t - k.t0) - Math.abs(b.t - k.t0); })[0];
    return ev.filter(function (e) { return e.type === main.type; }).map(function (e) {
      var on = e === main && ev.filter(function (x) { return x.type === e.type; }).length < 2, f = [k.focus];
      if (e.type === "blink") f = ["Fp1", "Fp2"]; else if (e.type === "muscle" && e.focus === "gen") f = ["T3", "T4", "gen"];
      return { t0: on ? Math.min(e.t, k.t0) : e.t, t1: Math.min(c.trace.sec, on ? Math.max(e.t + e.dur, k.t1) : e.t + Math.max(e.dur, 0.8)), foci: f };
    });
  }
  function judge() {
    var best = { time: false, place: false, right: false };
    if (!c.ask.mark) return { time: !U.mark, place: !U.mark, right: !U.mark };
    if (U.mark) stretches().forEach(function (x) { x.foci.forEach(function (f) { var j = M().judgeMark({ t0: x.t0, t1: x.t1, focus: f }, { t0: U.mark.t0, focus: U.mark.focus }); if (2 * j.time + j.place > 2 * best.time + best.place) best = j; }); });
    return best;
  }
  // The patient's side of the pattern, for a real recording: odd electrodes are left, even ones right. Blinks and whole-head patterns have none.
  function sideOf() {
    var k = c.ask.mark, f = k && k.focus, n = f && /\d$/.exec(f), two = stretches().some(function (x) { return x.foci.length > 1; });
    return !f || two ? null : f === "L" || f === "R" ? f : n ? (n[0] % 2 ? "L" : "R") : null;
  }
  function placeName(f) { return f === "gen" ? s(S.whole) : f === "L" || f === "R" ? s(S[f]) : f; }

  /* ---------- drawing ---------- */
  function layout(cv) {
    var W = cv.clientWidth || 340, low = (G.innerHeight || 800) < 500, big = W >= 600, rh = low ? 17 : big ? 25 : 22, gap = low ? 6 : 16, top = 18, y = top, rows = channels(), mids = [], heads = [];
    GROUPS[U.mont].forEach(function (g) { heads.push([y + 9, s(g[1])]); y += gap; for (var k = 0; k < g[0]; k++) { mids.push(y + rh / 2); y += rh; } });
    geo = { W: W, H: y + 46, x0: big ? 58 : 50, x1: W - 8, rh: rh, mids: mids, heads: low ? [] : heads, bottom: y + 4, top: top, span: Math.min(big ? 10 : 5, c.trace.sec), rows: rows };
    U.t = clamp(U.t, 0, c.trace.sec - geo.span);
    return geo;
  }
  function X(t) { return geo.x0 + (t - U.t) / geo.span * (geo.x1 - geo.x0); }
  function rowY(r, uv) { return geo.mids[r] + uv * MM / U.sens; } // the model is positive at the scalp, and an EEG is drawn negative up
  function draw() {
    var cv = $("neTrace"); if (!cv || !rec) return;
    var g = layout(cv), dpr = Math.max(1, G.devicePixelRatio || 1), q = cv.getContext("2d"), css = G.getComputedStyle(cv), fs = M().FS, px = MM / U.sens, k, t, x, y, m = U.mark;
    function col(n) { return css.getPropertyValue(n).trim(); }
    if (cv.width !== Math.round(g.W * dpr) || cv.height !== Math.round(g.H * dpr)) { cv.style.height = g.H + "px"; cv.width = Math.round(g.W * dpr); cv.height = Math.round(g.H * dpr); }
    var ink = col("--sp-text"), mut = col("--sp-mut"), acc = col("--sp-acc"), okc = col("--sp-ok"), font = " 'Inter', system-ui, sans-serif";
    q.setTransform(dpr, 0, 0, dpr, 0, 0); q.globalAlpha = 1; q.fillStyle = col("--ot-plate"); q.fillRect(0, 0, g.W, g.H); q.textBaseline = "middle";
    q.save(); q.beginPath(); q.rect(g.x0, 0, g.x1 - g.x0, g.H); q.clip();
    if (U.chosen != null) stretches().forEach(function (z) {
      var a = X(z.t0), w = Math.max(3, X(z.t1) - a); if (a > g.x1 || a + w < g.x0) return;
      q.fillStyle = okc; q.globalAlpha = 0.2; q.fillRect(a, g.top, w, g.bottom - g.top); q.globalAlpha = 1; q.fillRect(a, g.top, w, 2);
    });
    q.strokeStyle = mut; q.fillStyle = mut; q.lineWidth = 1; q.font = "500 11px" + font;
    for (t = Math.ceil(U.t); t <= U.t + g.span + 0.001; t++) { x = Math.round(X(t)) + 0.5; q.globalAlpha = 0.22; q.beginPath(); q.moveTo(x, g.top); q.lineTo(x, g.bottom); q.stroke(); q.globalAlpha = 1; if (x < g.x1 - 20) q.fillText(t + (t === Math.ceil(U.t) ? " s" : ""), x + 3, 9); }
    if (m && m.focus !== "gen") { k = rowOf(m); if (k >= 0) { x = X(m.t0); q.fillStyle = acc; q.globalAlpha = 0.28; q.fillRect(x - 14, g.mids[k] - g.rh / 2, 28, g.rh); q.globalAlpha = 1; } }
    q.strokeStyle = ink; q.lineWidth = 1; q.lineJoin = "round";
    var from = Math.max(0, Math.floor(U.t * fs)), to = Math.ceil((U.t + g.span) * fs) + 1;
    g.rows.forEach(function (ch, r) { q.beginPath(); for (k = from; k < to && k < ch.data.length; k++) { x = X(k / fs); y = rowY(r, ch.data[k]); if (k === from) q.moveTo(x, y); else q.lineTo(x, y); } q.stroke(); });
    if (m) {
      x = X(m.t0); q.strokeStyle = acc; q.fillStyle = acc; q.lineWidth = 2; q.beginPath(); q.moveTo(x, g.top); q.lineTo(x, g.bottom); q.stroke();
      q.font = "600 11px" + font; var lab = s(S.you), lw = q.measureText(lab).width + 12, lx = clamp(x - lw / 2, g.x0, g.x1 - lw);
      if (x >= g.x0 && x <= g.x1) { q.fillRect(lx, 0, lw, 18); q.fillStyle = col("--ot-on-acc"); q.fillText(lab, lx + 6, 9.5); }
    }
    q.restore();
    // The label column stays put while the trace scrolls.
    q.fillStyle = mut; q.font = "500 11px" + font; g.rows.forEach(function (ch, r) { q.fillText(ch.label, 6, g.mids[r]); });
    q.font = "600 11px" + font; g.heads.forEach(function (d) { var w = q.measureText(d[1]).width; q.fillStyle = col("--ot-plate"); q.globalAlpha = 0.85; q.fillRect(4, d[0] - 7, w + 6, 14); q.globalAlpha = 1; q.fillStyle = mut; q.fillText(d[1], 6, d[0]); });
    // Scale bar: a round number of microvolts that fits, and one second.
    var uv = U.sens >= 30 ? 200 : 100; [50, 20].forEach(function (v) { if (uv * px > 40) uv = v; });
    var sw = (g.x1 - g.x0) / g.span, bx = g.x1 - 4, by = g.H - 6; q.strokeStyle = ink; q.fillStyle = ink; q.lineWidth = 1.5; q.beginPath(); q.moveTo(bx - sw, by); q.lineTo(bx, by); q.lineTo(bx, by - uv * px); q.stroke();
    q.textAlign = "right"; q.fillText(uv + " uV, 1 s", bx - sw - 8, by - 6); q.textAlign = "left";
    strip();
  }
  function rowOf(m) { var i, l = geo.rows.map(function (r) { return r.label; }); if ((i = l.indexOf(m.ch)) >= 0) return i; for (i = 0; i < l.length; i++) if (l[i].split("-").indexOf(m.focus) >= 0) return i; return -1; }
  // The overview bar: its handle is as wide as the part in view.
  function strip() {
    var r = $("neOv"), n = c.trace.sec, w, html = ""; if (!r) return;
    w = r.parentNode.clientWidth; r.max = n - geo.span; r.value = U.t; r.style.setProperty("--ne-w", Math.max(28, geo.span / n * w) + "px");
    var txt = s(S.page, { a: r1(U.t), b: r1(U.t + geo.span), n: n }); r.setAttribute("aria-valuetext", txt); $("nePage").textContent = txt;
    if (U.chosen != null) stretches().forEach(function (z) { html += '<i class="t" style="left:' + z.t0 / n * 100 + "%;width:" + Math.max(1, (z.t1 - z.t0) / n * 100) + '%"></i>'; });
    if (U.mark) html += '<i class="m" style="left:' + U.mark.t0 / n * 100 + '%"></i>';
    $("neTicks").innerHTML = html;
    $("nePrev").disabled = U.t <= 0; $("neNext").disabled = U.t >= n - geo.span - 0.001;
  }
  function scroll(t) { U.t = clamp(t, 0, c.trace.sec - geo.span); draw(); }

  /* ---------- the screen ---------- */
  function optsHtml(opts, chosen) {
    return '<div class="ol-opts" role="group">' + opts.map(function (o) {
      var on = chosen === o.id, cls = chosen == null ? "" : o.correct ? " ok" : on ? " no" : " off";
      return '<button type="button" class="ol-opt' + cls + '" data-act="neans" data-o="' + esc(o.id) + '"' + (chosen == null ? "" : ' aria-disabled="true"') + '><span class="ol-opt-h">' + esc(I.t(o.text)) + (chosen == null || !(o.correct || on) ? "" : '<span class="ol-tag">' + (o.correct ? ico("check") + h("right") : h("notRight")) + "</span>") + "</span>" + (chosen != null && (o.correct || on) && o.feedback ? '<span class="ol-opt-n">' + esc(I.t(o.feedback)) + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  }
  function pick(id, label, items, cur) { return '<label class="ne-f"><span>' + h(label) + '</span><select data-ne="' + id + '">' + items.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === cur ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join("") + "</select></label>"; }
  function hz(a) { return a.map(function (x) { return [x, x + " Hz"]; }); }
  function markHtml() {
    var m = U.mark, list;
    if (U.chosen != null) {
      if (!c.ask.mark || !m) { var fine = !c.ask.mark && !m; return '<ul class="ne-ticks" role="status"><li class="' + (fine ? "ok" : "no") + '">' + ico(fine ? "check" : "close") + "<span>" + h(fine ? S.noneYes : m ? S.noneNo : S.missed) + "</span></li></ul>"; }
      var f = c.ask.mark.focus, j = judge();
      return '<ul class="ne-ticks" role="status">' + [[j.time, j.time ? S.timeOk : S.timeNo], [j.place, f === "gen" ? S.placeGen : j.place ? S.placeOk : S.placeNo]].map(function (x) { return '<li class="' + (x[0] ? "ok" : "no") + '">' + ico(x[0] ? "check" : "close") + "<span>" + h(x[1], { c: placeName(f) }) + "</span></li>"; }).join("") + "</ul>";
    }
    if (!m) return '<p class="ne-hint' + (U.nudge ? " warn" : "") + '" role="status">' + h(U.nudge ? S.first : S.hint) + '</p><button type="button" class="sp-btn sec ne-none" data-act="nenone" aria-pressed="' + !!U.none + '">' + (U.none ? ico("check") + " " : "") + h(S.none) + "</button>";
    list = m.ch.split("-").map(function (e) { return [e, e]; }).concat([["gen", s(S.whole)]]);
    return '<div class="ne-marked"><p role="status"><b>' + h(S.marked, { t: m.t0, c: placeName(m.focus) }) + "</b><span>" + h(S.move) + '</span></p><button type="button" class="sp-btn sec" data-act="neclear">' + h(S.clear) + '</button></div><p class="ne-lab">' + h(S.whereQ) + "</p>" + L.seg("neplace", list, m.focus, s(S.whereQ));
  }
  function show(focus) {
    var done = U.chosen != null, nx = L.nextOf(D, c.id), flat = c.trace.events.some(function (e) { return e.type === "flat"; });
    var html = '<p class="ne-story">' + esc(I.t(c.story)) + "</p>" +
      REAL.html('<canvas id="neTrace" class="ne-trace" role="application" tabindex="0" aria-label="' + h(S.trace) + ". " + h(S.keys) + '"></canvas>' +
      '<div class="ne-nav"><button type="button" id="nePrev" class="ne-step" data-act="nego" data-v="-1" aria-label="' + h(S.prev) + '">' + ico("chev") + '</button><div class="ne-ov"><span id="neTicks" aria-hidden="true"></span><input type="range" id="neOv" min="0" step="0.1" aria-label="' + h(S.pos) + '"></div><button type="button" id="neNext" class="ne-step" data-act="nego" data-v="1" aria-label="' + h(S.next) + '">' + ico("chev") + '</button></div><p class="ne-page" id="nePage"></p>', { key: "eeg-trace", lab: "eeg", id: c.id, tab: "trace", side: sideOf(), done: done, part: S.realP, note: S.realNote, wide: true }) +
      '<div id="neMark" class="ne-mark">' + markHtml() + "</div>" +
      '<div class="ne-set"><div class="ne-f ne-mont"><span>' + h(S.montage) + "</span>" + L.seg("nemont", [["banana", s(S.banana)], ["transverse", s(S.transverse)], ["average", s(S.average)]], U.mont, s(S.montage)) + "</div>" +
      '<div class="ne-fs">' + pick("lf", S.lf, hz([0.5, 1, 5]), U.lf) + pick("hf", S.hf, hz([15, 35, 70]), U.hf) + pick("notch", S.notch, [[0, s(S.off)], [50, "50 Hz"]], U.notch) + pick("sens", S.sens, SENS.map(function (x) { return [x, s(S.perMm, { n: x })]; }), U.sens) + "</div></div>" +
      '<p class="ne-note">' + h(S.scale) + " " + h(S.p1) + "</p>" + '<h2 class="ol-q">' + esc(I.t(c.ask.q)) + "</h2>" + optsHtml(c.ask.options, U.chosen);
    if (done) html += '<h3 class="nl-h3">' + h(S.whyH) + '</h3><p class="ol-p">' + esc(I.t(c.why)) + "</p>" + (flat ? '<p class="ol-p">' + h(S.flat) + "</p>" : "") + '<h3 class="nl-h3">' + h(S.trapH) + '</h3><p class="ol-p">' + esc(I.t(c.trap)) + '</p><div class="ol-btns ne-btns">' + (nx ? '<button type="button" class="sp-btn pri" data-act="necase" data-t="' + nx.id + '">' + h(S.nextR) + "</button>" : "") + (c.ask.mark ? '<button type="button" class="sp-btn sec" data-act="nesee">' + h(S.see) + "</button>" : "") + (c.lesson ? L.lessonBtn(c.lesson) : "") + '<button type="button" class="sp-btn sec" data-act="necase" data-t="' + c.id + '">' + h("again") + "</button></div>" + L.sources(c.sources);
    L.screen({ view: "nec", title: s(S.patient, { n: D.indexOf(c) + 1 }), sub: L.who(c) + (S[c.state] ? ", " + s(S[c.state]) : ""), again: function () { show(focus); }, focus: focus, backLabel: s(S.allR), back: toList, html: html });
    draw(); wire();
  }
  function toList() { list('[data-act=necase][data-t="' + c.id + '"]'); }
  function setMark(t, row) { var lab = geo.rows[row].label, was = U.mark; U.mark = { t0: r1(clamp(t, 0, c.trace.sec)), ch: lab, focus: was && was.focus === "gen" ? "gen" : was && was.ch === lab ? was.focus : lab.split("-")[0] }; U.nudge = U.none = false; }
  function refresh() { $("neMark").innerHTML = markHtml(); draw(); }
  function wire() {
    var cv = $("neTrace"), d = null, free = U.chosen != null;
    function at(e) { var r = cv.getBoundingClientRect(), k = geo.W / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k, best = 0; // the app scales its pages, so screen and drawing pixels differ
      geo.mids.forEach(function (m, i) { if (Math.abs(m - y) < Math.abs(geo.mids[best] - y)) best = i; }); return { x: x, k: k, t: U.t + (x - geo.x0) / (geo.x1 - geo.x0) * geo.span, row: best }; }
    cv.addEventListener("pointerdown", function (e) { d = { id: e.pointerId, x: e.clientX, y: e.clientY, t: U.t, far: false, line: !free && U.mark && Math.abs(X(U.mark.t0) - at(e).x) < 22 }; try { cv.setPointerCapture(e.pointerId); } catch (err) {} });
    cv.addEventListener("pointermove", function (e) {
      if (!d || e.pointerId !== d.id || !d.far && Math.abs(e.clientX - d.x) < 8) return;
      d.far = true;
      if (d.line) { U.mark.t0 = r1(clamp(at(e).t, U.t, U.t + geo.span)); draw(); } else scroll(d.t - (e.clientX - d.x) * at(e).k / (geo.x1 - geo.x0) * geo.span);
    });
    cv.addEventListener("pointercancel", function () { d = null; });
    cv.addEventListener("pointerup", function (e) {
      var o = d, p; d = null; if (!o || e.pointerId !== o.id || free) return;
      if (o.far) { if (o.line) refresh(); return; }
      p = at(e); if (Math.abs(e.clientY - o.y) > 8 || p.x < geo.x0) return;
      setMark(p.t, p.row); I.haptic("light"); refresh();
    });
    cv.addEventListener("keydown", function (e) {
      if (free) return; var row = U.mark ? Math.max(0, rowOf(U.mark)) : 0;
      if (e.key === "Enter" || e.key === " ") setMark(U.t + geo.span / 2, row);
      else if (U.mark && (e.key === "ArrowUp" || e.key === "ArrowDown")) setMark(U.mark.t0, clamp(row + (e.key === "ArrowUp" ? -1 : 1), 0, geo.rows.length - 1));
      else return;
      e.preventDefault(); refresh();
    });
    $("neOv").addEventListener("input", function () { scroll(+this.value); });
    [].forEach.call(G.document.querySelectorAll("[data-ne]"), function (x) { x.addEventListener("change", function () { U[x.getAttribute("data-ne")] = +x.value; draw(); }); });
  }
  G.addEventListener("resize", function () { if ($("neTrace")) draw(); });
  A.nemont = function (b) { U.mont = b.getAttribute("data-v"); [].forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); draw(); };
  A.neplace = function (b) { U.mark.focus = b.getAttribute("data-v"); refresh(); var x = G.document.querySelector('[data-act=neplace][data-v="' + U.mark.focus + '"]'); if (x) x.focus({ preventScroll: true }); };
  A.nego = function (b) { scroll(U.t + b.getAttribute("data-v") * geo.span / 2); };
  A.nenone = function () { U.none = !U.none; U.nudge = false; refresh(); G.document.querySelector("[data-act=nenone]").focus({ preventScroll: true }); };
  A.neclear = function () { U.mark = null; refresh(); $("neTrace").focus({ preventScroll: true }); };
  A.nesee = function () { REAL.show("eeg-trace", false); $("neTrace").scrollIntoView({ block: "center", behavior: L.reduced() ? "auto" : "smooth" }); };
  A.neans = function (b) {
    if (U.chosen != null) return;
    if (!U.mark && !U.none) { REAL.show("eeg-trace", false); U.nudge = true; refresh(); $("neTrace").scrollIntoView({ block: "end" }); $("neTrace").focus({ preventScroll: true }); return; }
    U.chosen = b.getAttribute("data-o");
    var z = stretches(), hit = z.filter(function (x) { return U.mark && U.mark.t0 >= x.t0 - 1.5 && U.mark.t0 <= x.t1; })[0] || z[0];
    if (hit) U.t = (U.mark && U.mark.t0 >= hit.t0 && U.mark.t0 <= hit.t1 ? U.mark.t0 : hit.t0) - 1;
    L.record("eeg", c.id, judge().right && c.ask.options.filter(function (o) { return o.id === U.chosen; })[0].correct === true);
    show('[data-act=neans][data-o="' + U.chosen + '"]');
  };
  K.nec = function (e) { var n = e.target && e.target.tagName; if (n === "INPUT" || n === "SELECT") return; if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); scroll(U.t + (e.key === "ArrowRight" ? 1 : -1)); } };
  function open(id) { L.withData("nel", s(S.title), ["eeg/cases.json"], function (d) { D = d.cases; if (!M()) return; REAL.load("real.json").then(function () { if (!host.isOpen()) return; if (id) start(id); else list(); }); }); }
  function list(focus) { L.screen({ view: "nel", title: s(S.title), again: list, back: function () { L.toLabs("eeg"); }, focus: focus, html: '<p class="ol-lede">' + h(S.intro) + '</p><p class="ne-note">' + h(S.p1) + "</p>" + L.caseList("eeg", D, { act: "necase", name: function (x) { return s(S.patient, { n: D.indexOf(x) + 1 }); }, line: function (x) { return L.who(x) + ". " + I.t(x.hook); } }) }); }
  A.necase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) {
    c = D.filter(function (x) { return x.id === id; })[0]; if (!c) return list();
    rec = M().make(c.trace); cache = {};
    U = { mont: c.montage || "banana", lf: 1, hf: 70, notch: 0, sens: 10, t: 0, mark: null, chosen: null, nudge: false, none: false };
    show();
  }
  // For the tests: where a channel sits on the screen at a time, against its own baseline.
  host._eeg = { offset: function (label, t) { var r = geo.rows.map(function (x) { return x.label; }).indexOf(label); return rowY(r, geo.rows[r].data[Math.round(t * M().FS)]) - geo.mids[r]; }, at: function (t) { scroll(t); }, x: function (t) { return X(t); }, y: function (label) { return geo.mids[geo.rows.map(function (x) { return x.label; }).indexOf(label)]; } };
  L.add({ id: "eeg", title: S.title, line: S.line, count: 24, open: open, thumb: '<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M6 36h12l4-12 6 24 5-18 4 6h29" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>' });
})(typeof window !== "undefined" ? window : this);
