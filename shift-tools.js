/* shift-tools.js: the phone screens of the ward counters, timers, pulse practice, hand hygiene coach and Duty Wrapped.
 * Sums: shift-core.js. Frame: accessory-shell.js. The Watch and Wear OS have their own copies of the counters. */
(function (G) {
  "use strict";
  var A = G.SMD_ACC, C = G.SHIFT_CORE, t = A.t, esc = A.esc;
  function now() { return Date.now(); }
  function read(k) { try { return JSON.parse(G.localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function write(k, v) { try { G.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function b(act, label, cls, extra) { return '<button type="button" class="b ' + (cls || "") + '" data-a="' + act + '"' + (extra || "") + ">" + label + "</button>"; }
  function mmss(s) { s = Math.max(0, Math.ceil(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x; }

  /* ---------- tap counters ---------- */
  function counter(use, o) {
    var tr = C.tapRate(use), tick = null, done = false, S = {};
    function secs() { return tr.count() ? tr.since(done || now()) : 0; }
    function out(ctx) {
      var r = tr.rate(), n = ctx.el.querySelector(".acc-num"); if (!n) return;
      n.innerHTML = r == null ? "-- <small>" + o.unit() + "</small>" : Math.round(r) + " <small>" + o.unit() + "</small>";
      ctx.el.querySelector(".acc-obs").textContent = r == null ? (tr.count() ? t(tr.need() + " more taps needed", tr.need() + " और टैप चाहिए") : t("Tap to start", "शुरू करने के लिए टैप करें")) : t("Counted over " + tr.seconds().toFixed(0) + " s, " + tr.count() + " taps", tr.seconds().toFixed(0) + " सेकंड में, " + tr.count() + " टैप");
      ctx.el.querySelector(".acc-extra").innerHTML = o.extra ? o.extra(r, S, tr, done) : "";
      if (o.tick) o.tick(ctx, secs());
    }
    return {
      render: function (ctx) {
        S.ctx = ctx;
        return (o.top ? o.top(S) : "") + '<div class="card"><div class="big acc-num"></div><p class="mute acc-obs"></p>' + (o.full ? '<div class="bar" aria-hidden="true"><i style="width:0"></i></div><p class="mute acc-left"></p>' : "") + '</div><button type="button" class="pad" data-a="none" aria-label="' + esc(o.pad()) + '">' + esc(o.pad()) + '</button><div class="rowx">' + b("undo", t("Undo last tap", "पिछला टैप हटाएं")) + b("reset", t("Start again", "फिर से")) + '</div><div class="acc-extra"></div>' + (o.foot ? o.foot() : "");
      },
      mounted: function (ctx) {
        var pad = ctx.el.querySelector(".pad"), last = 0;
        function hit(e) { if (e.type === "click" && e.timeStamp - last < 700) return; last = e.timeStamp; if (done) return; if (tr.tap(now())) A.buzz("tap"); out(ctx); }
        pad.addEventListener("pointerdown", hit); pad.addEventListener("click", hit); // click covers a screen reader and a keyboard
        out(ctx); clearInterval(tick); tick = setInterval(function () { if (o.full && !done && secs() >= o.full) { done = now(); A.buzz("heavy"); ctx.say(t("60 seconds done", "60 सेकंड पूरे")); } out(ctx); }, 250);
      },
      act: function (a, el, ctx) {
        if (a === "undo") { tr.undo(); done = false; out(ctx); } else if (a === "reset") { tr.reset(); done = false; S.saved = false; out(ctx); }
        else if (o.act) { o.act(a, el, S, tr, ctx); out(ctx); }
      },
      closed: function () { clearInterval(tick); }
    };
  }
  function icuOpen() { try { var s = G.ICU && G.ICU.state && G.ICU.state(); return s && s.patient && (s.patient.name || s.patient.diagnosis || s.patient.bed) ? s : null; } catch (e) { return null; } }

  var rr = counter("rr", {
    full: 60, unit: function () { return t("breaths/min", "सांस/मिनट"); }, pad: function () { return t("Tap for each breath", "हर सांस पर टैप करें"); },
    tick: function (ctx, s) { ctx.el.querySelector(".bar i").style.width = Math.min(100, s / 60 * 100) + "%"; ctx.el.querySelector(".acc-left").textContent = s >= 60 ? t("Full 60 second count", "पूरे 60 सेकंड की गिनती") : t(Math.ceil(60 - s) + " s left of a full count", "पूरी गिनती में " + Math.ceil(60 - s) + " सेकंड बाकी"); },
    extra: function (r, S, tr, done) {
      if (r == null) return "";
      var est = !done, h = est ? '<p class="warn">' + t("Estimate: less than 60 seconds counted", "अनुमान: 60 सेकंड से कम गिना गया") + "</p>" : "";
      if (S.saved) return h + '<p class="ok" role="status">' + t("Saved to the open ICU patient", "खुले ICU मरीज में दर्ज") + "</p>";
      if (icuOpen()) h += S.ask ? '<div class="card"><p>' + t("Chart " + Math.round(r) + " breaths/min" + (est ? " (estimate)" : "") + " for the patient open in ICU?", "ICU में खुले मरीज के लिए " + Math.round(r) + " सांस/मिनट" + (est ? " (अनुमान)" : "") + " दर्ज करें?") + '</p><div class="rowx">' + b("yes", t("Confirm", "पुष्टि करें"), "pri") + b("no", t("Cancel", "रद्द करें")) + "</div></div>" : b("save", t("Save to ICU patient", "ICU मरीज में दर्ज करें"), "wide");
      return h;
    },
    act: function (a, el, S, tr) { if (a === "save") S.ask = true; if (a === "no") S.ask = false; if (a === "yes") { var r = tr.rate(); S.ask = false; if (r != null && icuOpen()) { G.ICU.ingestMonitor({ rr: Math.round(r) }); S.saved = true; } } }
  });
  A.add(tool("rr", ["Respiratory rate", "श्वसन दर"], rr));

  A.add(tool("nhr", ["Newborn heart rate", "नवजात की हृदय गति"], counter("nhr", {
    unit: function () { return t("beats/min", "धड़कन/मिनट"); }, pad: function () { return t("Tap with each heartbeat you hear", "हर सुनी धड़कन पर टैप करें"); },
    extra: function (r) {
      var k = C.newbornBand(r); if (!k) return "";
      return '<div class="card" data-band="' + k + '"><b class="' + (k === "atLeast100" ? "ok" : k === "below60" ? "bad" : "warn") + '">' + (k === "below60" ? t("Below 60 per minute", "60 प्रति मिनट से कम") : k === "below100" ? t("60 to 99 per minute", "60 से 99 प्रति मिनट") : t("100 per minute or more", "100 प्रति मिनट या अधिक")) + "</b></div>";
    },
    foot: function () {
      return '<div class="card"><p><b>' + t("ECG is the fast and accurate way to get the heart rate. Listening is a reasonable alternative.", "हृदय गति के लिए ECG तेज़ और सटीक तरीका है। सुनकर गिनना एक उचित विकल्प है।") + "</b></p><p>" + t("Once chest compressions start, use ECG.", "छाती दबाना शुरू होते ही ECG का उपयोग करें।") + "</p><ul><li>" + t("Ventilate within 60 seconds of birth if gasping, not breathing, or the rate stays below 100 per minute despite the initial steps.", "हांफना, सांस न लेना, या शुरुआती कदमों के बाद भी दर 100 से कम रहने पर जन्म के 60 सेकंड के भीतर वेंटिलेशन दें।") + "</li><li>" + t("Start compressions if the rate stays below 60 per minute despite 30 seconds of ventilation that moves the chest.", "छाती उठाने वाले 30 सेकंड के वेंटिलेशन के बाद भी दर 60 से कम रहे तो छाती दबाना शुरू करें।") + '</li></ul><p class="mute">Reference: ' + esc(C.REF.newborn) + "</p></div>";
    }
  })));

  A.add(tool("drip", ["Drip counter", "ड्रिप काउंटर"], counter("drip", {
    unit: function () { return t("drops/min", "बूंद/मिनट"); }, pad: function () { return t("Tap for each drop", "हर बूंद पर टैप करें"); },
    top: function (S) {
      return '<h3 id="dfh">' + t("Drops per mL, printed on the set's packet", "प्रति mL बूंदें, सेट के पैकेट पर छपी") + '</h3><div class="rowx" role="group" aria-labelledby="dfh">' + [10, 15, 20, 60].map(function (f) { return b("fac", String(f), S.fac === f ? "on" : "", ' data-f="' + f + '" aria-pressed="' + (S.fac === f) + '"'); }).join("") + '</div><details><summary class="b" style="display:block">' + t("Compare with an order", "ऑर्डर से मिलाएं") + '</summary><label for="dVol">' + t("Volume (mL)", "मात्रा (mL)") + '</label><input id="dVol" type="number" inputmode="decimal" min="0" value="' + esc(S.vol || "") + '"><label for="dDur">' + t("Over (minutes)", "समय (मिनट)") + '</label><input id="dDur" type="number" inputmode="decimal" min="0" value="' + esc(S.dur || "") + '"></details>';
    },
    extra: function (r, S) {
      var v = S.ctx.el.querySelector("#dVol"), d = S.ctx.el.querySelector("#dDur"); if (v) { S.vol = v.value; S.dur = d.value; }
      var h = "", ml = S.fac ? C.dripMlh(r, S.fac) : null;
      if (r != null) h += ml == null ? '<p class="warn">' + t("Choose the drop factor to see mL per hour.", "mL प्रति घंटा देखने के लिए ड्रॉप फैक्टर चुनें।") + "</p>" : '<div class="card"><div class="big">' + ml.toFixed(ml < 10 ? 1 : 0) + " <small>mL/h</small></div></div>";
      if (S.fac && +S.vol > 0 && +S.dur > 0 && G.MEDCALC) { var o = G.MEDCALC.run("iv_drip", { vol: +S.vol, dur: +S.dur, fac: String(S.fac) }); if (o && !o.raw.err) h += "<p><b>" + t("Order", "ऑर्डर") + ":</b> " + esc(o.value) + " " + esc(o.unit) + ", " + (+S.vol * 60 / +S.dur).toFixed(0) + " mL/h</p>"; }
      return h;
    },
    act: function (a, el, S, tr, ctx) { if (a === "fac") { S.fac = +el.getAttribute("data-f"); ctx.el.querySelectorAll('[data-a="fac"]').forEach(function (x) { var on = x === el; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); }); } },
    foot: function () { return '<p class="mute">' + t("This is a count of what you tapped, not a pump. Recheck after the limb or the clamp moves.", "यह आपके टैप की गिनती है, पंप नहीं। हाथ या क्लैंप हिलने पर फिर जांचें।") + "</p>"; }
  })));
  function tool(id, title, x) { x.id = id; x.title = title; return x; }

  /* ---------- ward timers ---------- */
  var TKEY = "smd_ward_timers", W = C.timers(read(TKEY)), wt = null, rang = {};
  function LN() { try { var c = G.Capacitor; return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.LocalNotifications || null; } catch (e) { return null; } }
  function nid(n) { return 740500 + n; }
  function arm(x) { var L = LN(); if (!L) return; try { L.requestPermissions().then(function () { L.schedule({ notifications: [{ id: nid(x.n), title: "StewardMD", body: C.noteText(x.n, A.lang() === "hi"), schedule: { at: new Date(x.end), allowWhileIdle: true } }] }); }, function () {}); } catch (e) {} }
  function disarm(n) { var L = LN(); if (L) try { L.cancel({ notifications: [{ id: nid(n) }] }); } catch (e) {} }
  A.add({
    id: "timers", title: ["Ward timers", "वार्ड टाइमर"], draft: false,
    render: function () {
      var full = W.all().length >= C.MAX_TIMERS;
      return '<div class="acc-tl">' + (W.all().map(function (x) { return '<div class="card" data-n="' + x.n + '"><b>' + t("Timer", "टाइमर") + " " + x.n + (x.label ? ": " + esc(x.label) : "") + '</b><div class="big" data-end="' + x.end + '"></div><div class="rowx">' + b("again", t("Run again", "फिर चलाएं"), "", ' data-n="' + x.n + '"') + b("del", t("Remove", "हटाएं"), "", ' data-n="' + x.n + '"') + "</div></div>"; }).join("") || '<p class="mute">' + t("No timers running.", "कोई टाइमर नहीं चल रहा।") + "</p>") + "</div>" +
        (full ? '<p class="warn">' + t("8 timers is the limit.", "8 टाइमर की सीमा है।") + "</p>" : "<h3>" + t("New timer", "नया टाइमर") + '</h3><label for="tl">' + t("Bed or task (stays on this phone)", "बेड या काम (इसी फ़ोन पर रहता है)") + '</label><input id="tl" maxlength="40" autocomplete="off"><label for="tm">' + t("Minutes", "मिनट") + '</label><input id="tm" type="number" inputmode="decimal" min="0.5" max="1440" step="any"><div class="rowx">' + [5, 15, 30, 60].map(function (m) { return b("min", m + " min", "", ' data-m="' + m + '"'); }).join("") + "</div>" + b("add", t("Start", "शुरू करें"), "pri wide")) +
        '<p class="mute">' + t("Alerts say only the timer's number, never its name.", "सूचना में केवल टाइमर का नंबर आता है, नाम नहीं।") + "</p>";
    },
    mounted: function (ctx) {
      function p() { ctx.el.querySelectorAll("[data-end]").forEach(function (e) { var s = (+e.getAttribute("data-end") - now()) / 1000, due = s <= 0; e.textContent = due ? t("Due", "समय हो गया") + " " + mmss(-s) : mmss(s); e.classList.toggle("bad", due); }); W.due(now()).forEach(function (x) { if (rang[x.n] !== x.end) { rang[x.n] = x.end; A.buzz("heavy"); ctx.say(C.noteText(x.n, A.lang() === "hi")); } }); }
      p(); clearInterval(wt); wt = setInterval(p, 500);
    },
    act: function (a, el, ctx) {
      var n = +el.getAttribute("data-n"), m = ctx.el.querySelector("#tm");
      if (a === "min") { m.value = el.getAttribute("data-m"); return; }
      if (a === "add") { var x = W.add(ctx.el.querySelector("#tl").value, +m.value * 60, now()); if (!x) { m.focus(); return; } arm(x); }
      if (a === "del") { W.remove(n); disarm(n); }
      if (a === "again") { W.again(n, now()); disarm(n); W.all().forEach(function (y) { if (y.n === n) arm(y); }); }
      write(TKEY, W.dump()); ctx.refresh();
    },
    closed: function () { clearInterval(wt); }
  });

  /* ---------- guess the pulse ---------- */
  var P = { q: null, playing: false, ans: null, right: 0, n: 0, to: [] };
  function stopP() { P.to.forEach(clearTimeout); P.to = []; P.playing = false; }
  function next() { var prev = P.q; do { P.q = C.PULSES[Math.floor(Math.random() * C.PULSES.length)]; } while (P.q === prev); P.ans = null; }
  A.add({
    id: "pulse", title: ["Guess the pulse", "नाड़ी पहचानें"],
    render: function () {
      if (!P.q) next(); var a = P.ans;
      return '<button type="button" class="pad" data-a="play" id="pPad" style="min-height:150px">' + (P.playing ? t("Stop", "रोकें") : t("Feel the pulse", "नाड़ी महसूस करें")) + "</button><p class='mute'>" + t("Rate and rhythm only. A phone or watch cannot copy the shape or volume of a pulse.", "केवल दर और लय। फ़ोन या घड़ी नाड़ी का आकार या भराव नहीं बता सकती।") + '</p><div class="grid2" style="margin-top:12px">' + C.PULSES.map(function (x) { return b("ans", esc(t(x.name)), a ? (x.id === P.q.id ? "on" : "") : "", ' data-p="' + x.id + '"' + (a ? " disabled" : "")); }).join("") + "</div>" +
        (a ? '<div class="card" role="status"><b class="' + (a === P.q.id ? "ok" : "bad") + '">' + (a === P.q.id ? t("Correct", "सही") : t("It was", "यह थी") + ": " + esc(t(P.q.name))) + "</b><p>" + esc(G.CodeBlueECG.RHYTHMS.filter(function (r) { return r.id === P.q.ecg; })[0].name) + '</p><div class="strip">' + G.CodeBlueECG.stripSvg(P.q.ecg, {}) + "</div>" + b("next", t("Next pulse", "अगली नाड़ी"), "pri wide") + "</div>" : "") + (P.n ? "<p>" + P.right + " / " + P.n + "</p>" : "");
    },
    act: function (a, el, ctx) {
      if (a === "play") {
        if (P.playing) { stopP(); ctx.refresh(); return; }
        var bt = C.beats(G.CodeBlueECG, P.q.id), pad = null; P.playing = true; ctx.refresh(); pad = ctx.el.querySelector("#pPad");
        bt.forEach(function (ms) { P.to.push(setTimeout(function () { A.buzz("heavy"); if (pad && pad.animate && !(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches)) pad.animate([{ opacity: .55 }, { opacity: 1 }], 160); }, ms)); });
        P.to.push(setTimeout(function () { stopP(); if (A.current() === "pulse") ctx.refresh(); }, bt[bt.length - 1] + 700));
      }
      if (a === "ans" && !P.ans) { stopP(); P.ans = el.getAttribute("data-p"); P.n++; if (P.ans === P.q.id) P.right++; ctx.refresh(); }
      if (a === "next") { next(); ctx.refresh(); }
    },
    closed: function () { stopP(); }
  });

  /* ---------- hand hygiene coach ---------- */
  var H = { kind: null, i: 0, done: 0, t0: 0, iv: null, stepAt: 0 };
  A.add({
    id: "hands", title: ["Hand hygiene coach", "हाथ की सफाई"],
    render: function () {
      var h = H.kind && C.HANDS[H.kind], ref = '<p class="mute">Reference: ' + esc(C.REF.hands) + "</p>";
      if (!h) return b("go", t("Hand rub, 20 to 30 seconds", "हैंड रब, 20 से 30 सेकंड"), "pri wide", ' data-k="rub"') + b("go", t("Soap and water, 40 to 60 seconds", "साबुन और पानी, 40 से 60 सेकंड"), "wide", ' data-k="wash"') + '<p class="mute">' + t("A buzz marks each step. Tap when you have done it.", "हर चरण पर कंपन होगा। पूरा होने पर टैप करें।") + "</p>" + ref;
      var st = C.handSteps(H.kind);
      if (H.i >= st.length) { var s = C.handScore(H.kind, H.sec, H.done); return '<div class="card" role="status"><div class="big">' + s.seconds + ' <small>s</small></div><p class="' + (s.inTime ? "ok" : "warn") + '">' + t("WHO time: " + s.min + " to " + s.max + " seconds", "WHO समय: " + s.min + " से " + s.max + " सेकंड") + "</p><p>" + t("Steps confirmed: ", "पूरे किए चरण: ") + s.confirmed + " / " + s.steps + '</p><p class="mute">' + t("This counts time and steps you confirmed. It cannot tell if hands are clean.", "यह समय और आपके बताए चरण गिनता है। हाथ साफ हैं या नहीं, यह नहीं बता सकता।") + "</p></div>" + b("again", t("Do it again", "फिर से करें"), "wide") + ref; }
      return '<div class="card"><p class="mute">' + (H.i + 1) + " / " + st.length + '</p><p style="font-size:22px;font-weight:700">' + esc(t(st[H.i])) + '</p><div class="bar"><i style="width:0"></i></div><p class="mute hsec"></p></div>' + b("done", t("Done, next step", "हो गया, अगला चरण"), "pri wide") + b("skip", t("Skip", "छोड़ें"), "wide");
    },
    mounted: function (ctx) { clearInterval(H.iv); if (!H.kind || H.i >= C.handSteps(H.kind).length) return; var each = C.handStepS(H.kind), buzzed = false; H.iv = setInterval(function () { var s = (now() - H.stepAt) / 1000, f = ctx.el.querySelector(".bar i"), x = ctx.el.querySelector(".hsec"); if (!f) return; f.style.width = Math.min(100, s / each * 100) + "%"; x.textContent = Math.floor((now() - H.t0) / 1000) + " s"; if (s >= each && !buzzed) { buzzed = true; A.buzz("heavy"); } }, 200); },
    act: function (a, el, ctx) {
      if (a === "go") { H.kind = el.getAttribute("data-k"); H.i = 0; H.done = 0; H.t0 = H.stepAt = now(); A.buzz("tap"); }
      if (a === "done" || a === "skip") { if (a === "done") H.done++; H.i++; H.stepAt = now(); H.sec = (now() - H.t0) / 1000; A.buzz("tap"); }
      if (a === "again") H.kind = null; ctx.refresh();
    },
    closed: function () { clearInterval(H.iv); H.kind = null; }
  });

  /* ---------- notes spoken on the Watch: drafts only, until the doctor puts one in MaiK Scribe ---------- */
  var box = A.vault("watchnotes"), N = null;
  function keep() { return box.set(N); }
  function noteIn(m) { // from native-watch.js; the answer tells the Watch it may delete its copy
    if (!m || !m.id || !m.text) return Promise.resolve(false);
    return box.get().then(function (v) { N = v || []; if (N.some(function (x) { return x.id === m.id; })) return true; N.unshift({ id: String(m.id), at: +m.at || now(), text: String(m.text).slice(0, 4000) }); N = N.slice(0, 50); return keep(); });
  }
  A.add({
    id: "notes", title: ["Watch notes", "Watch नोट"], draft: false,
    render: function (ctx) {
      if (!N) { box.get().then(function (v) { N = v || []; if (A.current() === "notes") ctx.refresh(); }); return ""; }
      return "<p>" + t("These are drafts. Nothing is filed until you review it. Open the patient in OPD and the MaiK Scribe notes box, then come back and tap Add.", "ये ड्राफ़्ट हैं। आपकी जांच के बिना कुछ दर्ज नहीं होता। OPD में मरीज और MaiK Scribe का नोट बॉक्स खोलें, फिर यहां Add दबाएं।") + "</p>" + (N.map(function (x, i) {
        return '<div class="card"><p class="mute">' + esc(new Date(x.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })) + '</p><label for="wn' + i + '">' + t("Note", "नोट") + '</label><textarea id="wn' + i + '" rows="4" data-i="' + i + '">' + esc(x.text) + '</textarea><div class="rowx">' + b("add", t("Add to MaiK Scribe", "MaiK Scribe में जोड़ें"), "pri", ' data-i="' + i + '"') + b("del", t("Delete", "हटाएं"), "", ' data-i="' + i + '"') + "</div></div>";
      }).join("") || '<p class="mute">' + t("No notes waiting.", "कोई नोट नहीं।") + "</p>") + '<p class="warn nerr" role="alert"></p>';
    },
    act: function (a, el, ctx) {
      var i = +el.getAttribute("data-i"), ta = ctx.el.querySelector("#wn" + i);
      if (a === "add") { var bx = G.document.getElementById("oeNotesEdit"); if (!bx) { ctx.el.querySelector(".nerr").textContent = t("No MaiK Scribe notes box is open. Open the patient first.", "MaiK Scribe का नोट बॉक्स खुला नहीं है। पहले मरीज खोलें।"); return; } bx.value = (bx.value ? bx.value.replace(/\s+$/, "") + "\n" : "") + ta.value; bx.dispatchEvent(new Event("input", { bubbles: true })); }
      if (a === "add" || a === "del") { N.splice(i, 1); keep(); ctx.refresh(); }
    },
    closed: function () { N = null; }
  });

  /* ---------- Duty Wrapped: the Watch counts, the phone draws the card ---------- */
  var DKEY = "smd_duty_last";
  function drawDuty(cv, d) {
    var x = cv.getContext("2d"), w = cv.width = 1080, h = cv.height = 1350, g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, "#0f2a5c"); g.addColorStop(1, "#0b7a75"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = "#fff"; x.textAlign = "left"; x.font = "700 72px system-ui, sans-serif"; x.fillText(t("My duty", "मेरी ड्यूटी"), 90, 170); x.font = "500 44px system-ui, sans-serif"; x.fillText(d.hours + " " + t("hours", "घंटे"), 90, 240);
    [[d.steps, t("steps", "कदम")], [d.floors, t("floors climbed", "मंज़िलें चढ़ीं")], [d.maxHr, t("highest heart rate, beats/min", "सबसे तेज़ हृदय गति, प्रति मिनट")]].forEach(function (r, i) { var y = 470 + i * 270; x.font = "800 150px system-ui, sans-serif"; x.fillText(r[0] == null ? "-" : r[0].toLocaleString("en-IN"), 90, y); x.font = "500 42px system-ui, sans-serif"; x.fillText(r[1], 90, y + 62); });
    x.font = "600 38px system-ui, sans-serif"; x.fillText("StewardMD", 90, h - 70);
  }
  A.add({
    id: "duty", title: ["Duty Wrapped", "ड्यूटी सार"], draft: false,
    render: function () { var d = C.duty(read(DKEY)); return d ? '<canvas id="dCv" style="width:100%;border-radius:18px" role="img" aria-label="' + esc(d.hours + " h, " + d.steps + " steps, " + d.floors + " floors") + '"></canvas>' + b("share", t("Share the card", "कार्ड साझा करें"), "pri wide") + b("clear", t("Delete this duty", "यह ड्यूटी हटाएं"), "wide") + '<p class="mute">' + t("Your own Apple Watch numbers. They stay on this phone until you share the card. The card has no patient or hospital details.", "आपकी अपनी Apple Watch के आंकड़े। साझा करने तक इसी फ़ोन पर रहते हैं। कार्ड में मरीज या अस्पताल की जानकारी नहीं है।") + "</p>" : "<p>" + t("On your Apple Watch, open On shift, then Duty. Tap Start duty and later End duty. The card appears here.", "Apple Watch पर On shift में Duty खोलें। Start duty और बाद में End duty दबाएं। कार्ड यहां दिखेगा।") + "</p>"; },
    mounted: function (ctx) { var cv = ctx.el.querySelector("#dCv"); if (cv) drawDuty(cv, C.duty(read(DKEY))); },
    act: function (a, el, ctx) {
      if (a === "clear") { try { G.localStorage.removeItem(DKEY); } catch (e) {} ctx.refresh(); }
      if (a === "share") ctx.el.querySelector("#dCv").toBlob(function (bl) { A.share(bl, "duty.png"); }, "image/png");
    }
  });
  G.SHIFT_TOOLS = { noteIn: noteIn, DKEY: DKEY, TKEY: TKEY, _timers: W, _P: P };
})(window);
