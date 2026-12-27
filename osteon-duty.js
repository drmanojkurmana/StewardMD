/* Ostéon Duty: "Limb in danger" (tap what you see, get the steps in order), limb clocks with deadlines, eighteen ward calls
   and a phone handover note. ES5. Data: osteon/duty.json. A clock is kept on this phone under a bed number, never a name. */
(function (G) {
  "use strict";
  var host = G.OSTEON, P = host && host._p, C = G.OSTEON_CORE;
  if (!P || !C) return;
  var I = host._internal, A = I.ACTIONS, D = G.document, esc = I.esc, ico = I.ico, T = P.T, s = P.s, en = P.en, KC = "smd_osteon_clocks", dat = null, tick = 0, pick = {}, hand = {};
  var STR = {
    tab: T("Duty", "ड्यूटी"), line: T("On call: danger, clocks, ward calls", "ऑन कॉल: ख़तरा, घड़ी, वार्ड की कॉल"), sub: T("Orthopaedics on call", "ऑर्थोपेडिक्स ऑन कॉल"),
    sos: T("Limb in danger", "हाथ या पैर ख़तरे में"), sosL: T("Tap what you see, get the steps in order", "जो दिखे उसे छुएँ, क्रम से कदम पाएँ"), what: T("What do you see? Tap all that fit.", "क्या दिख रहा है? जो लागू हो सब छुएँ।"), nothing: T("None of these", "इनमें से कुछ नहीं"),
    clocks: T("Running clocks", "चल रही घड़ियाँ"), start: T("Start a clock", "घड़ी शुरू करें"), startL: T("Deadlines for a limb, with a reminder", "समय-सीमा और याद दिलाना"), which: T("Which clock?", "कौन सी घड़ी?"), bed: T("Bed or initials", "बेड या आद्याक्षर"), bedPh: T("Never a name", "नाम कभी नहीं"), at: T("When did it happen?", "यह कब हुआ?"), go: T("Start", "शुरू करें"),
    needBed: T("Enter a bed number or initials.", "बेड नंबर या आद्याक्षर दर्ज करें।"), needAt: T("Enter a time that is not in the future.", "ऐसा समय दर्ज करें जो भविष्य का न हो।"), calls: T("What have you been called for?", "किसलिए बुलाया गया है?"), find: T("Search calls", "कॉल खोजें"), none: T("No call card has that word. Try fewer letters, or open Fractures.", "इस शब्द का कोई कार्ड नहीं। कम अक्षर लिखें, या फ्रैक्चर टैब खोलें।"),
    ask: T("Ask on the phone", "फ़ोन पर पूछें"), todo: T("Do", "करें"), avoid: T("Do not", "न करें"), open: T("Open next", "आगे खोलें"), late: T("late by {t}", "{t} की देरी"), left: T("time left", "समय बाकी"), over: T("overdue", "देर हो गई"), allDone: T("All done", "सब पूरा"), done: T("Done", "हो गया"), undo: T("Undo", "वापस लें"), by: T("by {t}", "{t} तक"), doneAt: T("done {t}", "{t} पर हुआ"),
    check: T("Checked now", "अभी जाँचा"), next: T("Next check", "अगली जाँच"), checks: T("Checks", "जाँचें"), noChecks: T("None yet", "अभी कोई नहीं"), stop: T("Stop this clock", "यह घड़ी बंद करें"), stopQ: T("Tap again to delete it", "हटाने को फिर छुएँ"), stopped: T("Clock deleted", "घड़ी हटाई गई"), keep: T("Kept on this phone only, for a week.", "केवल इस फ़ोन पर, एक हफ़्ते तक।"), dp: T("Pressure measured?", "प्रेशर नापा?"), dia: T("Diastolic", "डायस्टोलिक"), comp: T("Compartment", "कम्पार्टमेंट"),
    hand: T("Phone handover", "फ़ोन पर हैंडओवर"), handL: T("Fill it, copy it, send it", "भरें, कॉपी करें, भेजें"), clear: T("Clear", "साफ़ करें"), red: T("Act now", "अभी करें")
  };
  Object.keys(STR).forEach(function (k) { P.STR["d_" + k] = STR[k]; });
  function S(k, v) { return s("d_" + k, v); }
  function H(k, v) { return esc(S(k, v)); }

  /* ---------- clocks on the phone ---------- */
  function clocks() { var now = Date.now(), l = P.lsGet(KC, []); l = Array.isArray(l) ? l : []; var k = l.filter(function (c) { return c && c.id && c.start && now - Math.max(c.start, c.made || 0) < 7 * C.DAY; }); if (k.length !== l.length) P.lsSet(KC, k); return k; }
  function saveClock(c) { var l = clocks().filter(function (x) { return x.id !== c.id; }); l.unshift(c); return P.lsSet(KC, l.slice(0, 20)); }
  function find(id) { return clocks().filter(function (c) { return c.id === id; })[0]; }
  function nid(c) { var n = 0, i; for (i = 0; i < c.id.length; i++) n = (n * 31 + c.id.charCodeAt(i)) % 90000; return 7300000 + n; } // its own range of notification ids
  // A deadline rings half an hour early when there is that much left; a compartment check rings on time.
  function plan(c) {
    P.unnotify(nid(c)); var def = dat.clocks[c.k], x = C.due(def, c, Date.now()); if (!x || x.late) return;
    P.notify(nid(c), !def.every && x.left > C.HOUR ? x.at - 1800000 : x.at, def.every ? "Limb check due" : "Limb clock", "A limb you are watching needs you. Open Ostéon.");
  }
  function clkTxt(c) {
    var def = dat.clocks[c.k], x = C.due(def, c, Date.now()); if (!x) return "<b>" + H("allDone") + "</b>";
    return "<b>" + esc(C.dur(x.left)) + "</b><span>" + en(def.every ? "Next check" : x.label) + ", " + (x.late ? H("over") : H("left")) + "</span>";
  }
  function isLate(c) { var x = C.due(dat.clocks[c.k], c, Date.now()); return !!x && x.late; }
  function beat() {
    G.clearInterval(tick); if (!clocks().length) return; var was = {}; clocks().forEach(function (c) { was[c.id] = isLate(c); });
    tick = G.setInterval(function () {
      if (!host.isOpen()) return G.clearInterval(tick); var els = I.root().querySelectorAll("[data-clk]"); if (!els.length) return G.clearInterval(tick);
      Array.prototype.forEach.call(els, function (e) { var c = find(e.getAttribute("data-clk")); if (!c) return; e.innerHTML = clkTxt(c); var l = isLate(c), box = e.closest(".ost-clk, .ost-big"); if (box) box.classList.toggle("late", l); if (l && !was[c.id]) { was[c.id] = true; I.haptic("warning"); } });
    }, 5000);
  }

  /* ---------- the tab ---------- */
  function render(focusSel) { G.clearInterval(tick); P.home("bedside", STR.sub, "duty.json", function (d) { dat = d; G.setTimeout(wire, 0); return body(d); }, focusSel); }
  function body(d) {
    var cs = clocks();
    return '<button type="button" class="ost-sos" data-act="osos">' + ico("siren") + "<span>" + H("sos") + "<span>" + H("sosL") + "</span></span></button>" +
      (cs.length ? '<h2 class="sp-h2">' + H("clocks") + '</h2><ul class="ost-clks">' + cs.map(function (c) { return '<li><button type="button" class="ost-clk' + (isLate(c) ? " late" : "") + '" data-act="oclk" data-t="' + esc(c.id) + '"><span class="ost-clk-b"><b>' + esc(c.bed) + "</b><span>" + en(d.clocks[c.k].t) + '</span></span><span class="ost-clk-t" data-clk="' + esc(c.id) + '">' + clkTxt(c) + "</span></button></li>"; }).join("") + "</ul>" : "") +
      '<ul class="sp-rows">' + I.row("onew", "", I.tile("clock"), H("start"), H("startL"), "") + I.row("ohand", "", I.tile("note"), H("hand"), H("handL"), "") + "</ul>" +
      '<h2 class="sp-h2">' + H("calls") + "</h2>" + P.find("ostQ", STR.find) +
      '<ul class="ost-grid" id="ostGrid">' + d.calls.map(function (c) { return '<li data-k="' + esc((c.t + " " + c.line + " " + c.ask.join(" ") + " " + c.do.map(function (x) { return x.t; }).join(" ") + " " + c.links.map(function (l) { return l[2]; }).join(" ")).toLowerCase()) + '"><button type="button" class="ost-call' + (c.sev === "red" ? " red" : "") + '" data-act="ocall" data-t="' + c.id + '">' + ico(c.icon) + "<b>" + en(c.t) + "</b><span>" + en(c.line) + "</span></button></li>"; }).join("") + "</ul>" +
      '<p class="ost-none" id="ostNone" hidden>' + H("none") + '</p><p class="sp-note">' + P.h("unit") + "</p>";
  }
  function wire() { P.filter("ostQ", "#ostGrid > li", "ostNone"); beat(); }
  function toDuty(sel) { P.toHub("bedside", sel); }

  /* ---------- limb in danger ---------- */
  function sos(focus) {
    var X = dat.danger, on = X.flags.filter(function (f) { return pick[f[0]]; }), refs = [];
    P.screen({ view: "ost-sos", keep: true, title: S("sos"), again: sos, back: function () { pick = {}; toDuty("[data-act=osos]"); }, focus: typeof focus === "string" ? focus : null, html:
      '<h2 class="ost-q">' + H("what") + '</h2><div class="ost-flags">' + X.flags.map(function (f) { return P.chip("oflag", f[0], en(f[1]), pick[f[0]]); }).join("") + P.chip("oflag", "no", H("nothing"), pick.no) + '</div><div aria-live="polite">' +
      (on.length ? on.map(function (f, i) { var p = X.plans[f[0]]; refs = refs.concat(P.keysOf(p.do)); return '<section class="ost-plan"><h2><i aria-hidden="true">' + (i + 1) + "</i>" + en(p.t) + "</h2>" + P.list(p.do, dat.refs) + (p.clock ? P.btn("ostart", S("start") + ": " + dat.clocks[p.clock].t, { t: p.clock, icon: "clock" }) : "") + "</section>"; }).join("") + P.btn("ocopysos", P.STR.copy, { icon: "copy" }) : pick.no ? '<div class="ost-ans is-ok">' + P.list(X.none, dat.refs, "ost-dots") + "</div>" : "") + "</div>" + P.refList(dat.refs, refs) });
  }
  A.osos = function () { sos(); };
  A.oflag = function (b) { var k = b.getAttribute("data-v"); if (k === "no") pick = pick.no ? {} : { no: true }; else { delete pick.no; pick[k] = !pick[k]; } I.haptic("light"); sos('[data-act=oflag][data-v="' + k + '"]'); };
  A.ocopysos = function () { var X = dat.danger; P.copy(X.flags.filter(function (f) { return pick[f[0]]; }).map(function (f, i) { var p = X.plans[f[0]]; return (i + 1) + ". " + p.t + "\n" + p.do.map(function (x) { return "- " + x.t; }).join("\n"); }).join("\n\n")); };

  /* ---------- a call ---------- */
  function call(id, back) {
    var c = dat.calls.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    P.screen({ view: "ost-call", fresh: true, title: c.t, sub: c.line, again: function () { call(id, back); }, back: back, html:
      (c.sev === "red" ? '<p class="ost-now">' + ico("siren") + H("red") + "</p>" : "") + '<h2 class="sp-h2">' + H("ask") + "</h2>" + P.plain(c.ask) + '<h2 class="sp-h2">' + H("todo") + "</h2>" + P.list(c.do, dat.refs) + (c.clock ? P.btn("ostart", S("start") + ": " + dat.clocks[c.clock].t, { t: c.clock, icon: "clock", kind: "pri" }) : "") +
      '<h2 class="sp-h2">' + H("avoid") + "</h2>" + P.plain(c.avoid, "ost-dots no") + '<h2 class="sp-h2">' + H("open") + "</h2>" + P.links(c.links) + P.btn("ocopycall", P.STR.copy, { icon: "copy" }) + P.refList(dat.refs, P.keysOf(c.do)) });
    A.ocopycall = function () { P.copy(c.t + "\n\nAsk\n" + c.ask.map(function (x) { return "- " + x; }).join("\n") + "\n\nDo\n" + c.do.map(function (x, i) { return (i + 1) + ". " + x.t; }).join("\n") + "\n\nDo not\n" + c.avoid.map(function (x) { return "- " + x; }).join("\n")); };
  }
  A.ocall = function (b) { var t = b.getAttribute("data-t"); call(t, function () { toDuty('[data-act=ocall][data-t="' + t + '"]'); }); };
  P.go.duty = function (t) { var a = P.returner(); P.load("duty.json").then(function (d) { dat = d; call(t, a); }, function () { I.toast(s("err")); }); };

  /* ---------- a clock ---------- */
  var nw = null;
  A.onew = function () { nw = { k: "", at: Date.now(), bed: "", o: "", back: function () { toDuty("[data-act=onew]"); } }; form(); };
  A.ostart = function (b) { nw = { k: b.getAttribute("data-t"), at: Date.now(), bed: "", o: "", back: P.returner() }; form(); };
  function hold() { if (D.getElementById("oBed")) { nw.bed = P.val("oBed"); nw.at = Date.parse(P.val("oAt")) || nw.at; } }
  function form(focus) {
    var X = dat.clocks, d = X[nw.k];
    P.screen({ view: "ost-new", keep: true, noNote: true, title: S("start"), again: function (f) { hold(); form(f); }, back: nw.back, focus: typeof focus === "string" ? focus : nw.k ? "#oBed" : null, html:
      '<h2 class="ost-q">' + H("which") + '</h2><div class="ost-chips">' + Object.keys(X).map(function (k) { return P.chip("okind", k, en(X[k].t), nw.k === k); }).join("") + "</div>" +
      (d ? (d.opt ? '<h2 class="ost-q">' + en(d.q) + '</h2><div class="ost-chips">' + d.opt.concat([["", d.base]]).map(function (o) { return P.chip("oopt", o[0], en(o[1]), nw.o === o[0]); }).join("") + "</div>" : "") + P.field("oBed", STR.bed, { value: nw.bed, max: 16, ph: STR.bedPh }) + '<div class="ost-f"><label for="oAt">' + H("at") + '</label><input id="oAt" type="datetime-local" value="' + P.local(nw.at) + '"></div>' + (d.note ? '<p class="sp-small">' + en(d.note) + "</p>" : "") + P.btn("ogo", STR.go, { kind: "pri", icon: "clock" }) + '<p class="sp-small">' + H("keep") + "</p>" : "") });
  }
  A.okind = function (b) { hold(); nw.k = b.getAttribute("data-v"); nw.o = ""; form('[data-act=okind][data-v="' + nw.k + '"]'); };
  A.oopt = function (b) { hold(); nw.o = b.getAttribute("data-v"); form('[data-act=oopt][data-v="' + nw.o + '"]'); };
  A.ogo = function () {
    hold(); var d = dat.clocks[nw.k], o = {}; if (!nw.bed) { I.toast(S("needBed")); return D.getElementById("oBed").focus(); } if (nw.at > Date.now() + 60000) { I.toast(S("needAt")); return D.getElementById("oAt").focus(); }
    (d.opt || []).forEach(function (x) { if (x[0] === nw.o) o[x[2]] = x[3]; });
    var c = { id: "l" + Date.now(), k: nw.k, bed: nw.bed, start: nw.at, made: Date.now(), opt: o, done: {}, checks: [] }; if (!saveClock(c)) return I.toast(s("noSave")); plan(c); I.haptic("success"); clockScreen(c.id);
  };
  A.oclk = function (b) { clockScreen(b.getAttribute("data-t")); };
  function note(c) {
    var d = dat.clocks[c.k], o = [d.t + ", " + c.bed, "Injury or start: " + P.dmy(c.start) + ", " + P.clock(c.start)];
    C.marks(d, c.start, c.opt).forEach(function (m) { var t = c.done[m.id]; o.push(m.label + ": " + (t ? "done " + P.dmy(t) + ", " + P.clock(t) + " (" + C.dur(t - c.start) + " after)" : "due by " + P.dmy(m.at) + ", " + P.clock(m.at))); });
    (c.checks || []).forEach(function (k) { o.push(P.clock(k.t) + "  Checked. " + (k.x || "")); }); return o.join("\n");
  }
  var SGN = ["Pain out of proportion", "Pain on stretch", "Tense", "Numb", "Weak"], sg = {}, stopQ = false;
  function clockScreen(id, focus) {
    var c = find(id); if (!c) return toDuty(); var d = dat.clocks[c.k], now = Date.now(); stopQ = false;
    P.screen({ view: "ost-clock", keep: true, title: c.bed, sub: d.t, again: function (f) { clockScreen(id, f); }, back: function () { sg = {}; toDuty('[data-act=oclk][data-t="' + id + '"]'); }, focus: focus, html:
      '<div class="ost-big' + (isLate(c) ? " late" : "") + '"><span data-clk="' + esc(id) + '">' + clkTxt(c) + "</span></div>" +
      (d.every ? '<h2 class="ost-q">' + en(d.note) + '</h2><div class="ost-chips">' + SGN.map(function (x, i) { return P.chip("osgn", i, en(x), sg[i]); }).join("") + "</div>" + P.btn("ochk", STR.check, { kind: "pri", icon: "check" }) + P.links([["tool", "deltap", S("dp")], ["duty", "compartment", "Pain out of proportion"]]) +
        '<h2 class="sp-h2">' + H("checks") + "</h2>" + (c.checks.length ? '<ul class="ost-log">' + c.checks.slice().reverse().map(function (k) { return "<li><b>" + P.clock(k.t) + "</b> <span>" + en(k.x) + "</span></li>"; }).join("") + "</ul>" : '<p class="sp-mut">' + H("noChecks") + "</p>")
        : '<ul class="ost-marks">' + C.marks(d, c.start, c.opt).map(function (m) { var t = c.done[m.id], l = !t && m.at <= now; return '<li class="' + (t ? "ok" : l ? "late" : "") + '"><div><b>' + en(m.label) + "</b><span>" + (t ? H("doneAt", { t: P.clock(t) }) : H("by", { t: P.clock(m.at) + ", " + P.dmy(m.at).replace(/ \d{4}$/, "") })) + "</span></div>" + P.btn("omark", t ? STR.undo : STR.done, { t: m.id, wide: false, kind: t ? "sec" : "pri", icon: t ? "" : "check" }) + "</li>"; }).join("") + "</ul>" + (d.note ? '<p class="sp-small">' + en(d.note) + "</p>" : "")) +
      '<div class="ost-two">' + P.btn("ocopyc", P.STR.copy, { icon: "copy" }) + P.btn("ostop", STR.stop) + '</div><p class="sp-small">' + H("keep") + "</p>" + P.refList(dat.refs, (d.refs || []).concat((d.marks || []).map(function (m) { return m[3]; }))) });
    beat();
    A.osgn = function (b) { var i = b.getAttribute("data-v"); sg[i] = !sg[i]; clockScreen(id, '[data-act=osgn][data-v="' + i + '"]'); };
    A.ochk = function () { var y = find(id), x = SGN.filter(function (q, i) { return sg[i]; }); y.checks.push({ t: Date.now(), x: x.length ? x.join(", ") : "No warning signs" }); saveClock(y); plan(y); sg = {}; I.haptic(x.length ? "warning" : "success"); if (x.length) I.toast("Warning signs. Call a senior now."); clockScreen(id, "[data-act=ochk]"); };
    A.omark = function (b) { var y = find(id), m = b.getAttribute("data-t"); if (y.done[m]) delete y.done[m]; else y.done[m] = Date.now(); saveClock(y); plan(y); I.haptic("success"); clockScreen(id, '[data-act=omark][data-t="' + m + '"]'); };
    A.ocopyc = function () { P.copy(note(find(id))); };
    A.ostop = function (b) { if (!stopQ) { stopQ = true; b.textContent = S("stopQ"); return; } P.unnotify(nid(c)); P.lsSet(KC, clocks().filter(function (z) { return z.id !== id; })); I.toast(S("stopped")); toDuty(); };
  }

  /* ---------- phone handover ---------- */
  A.ohand = function () {
    var X = dat.hand; function keepIt() { X.fields.forEach(function (x) { if (D.getElementById("oh-" + x[0])) hand[x[0]] = P.val("oh-" + x[0]); }); }
    (function draw() {
      P.screen({ view: "ost-hand", keep: true, noNote: true, title: S("hand"), sub: S("handL"), again: function () { keepIt(); draw(); }, back: function () { keepIt(); toDuty("[data-act=ohand]"); }, html: X.fields.map(function (x) { return '<div class="ost-f"><label for="oh-' + x[0] + '">' + en(x[1]) + '</label><textarea id="oh-' + x[0] + '" rows="1">' + esc(hand[x[0]] || "") + "</textarea></div>"; }).join("") + '<div class="ost-two">' + P.btn("ohc", P.STR.copy, { icon: "copy", kind: "pri" }) + P.btn("ohs", P.STR.share, { icon: "share" }) + "</div>" + P.btn("ohx", STR.clear) });
      function text() { keepIt(); var n = Date.now(); return "Orthopaedic handover, " + P.dmy(n) + ", " + P.clock(n) + "\n" + X.fields.filter(function (x) { return hand[x[0]]; }).map(function (x) { return x[1].split(/[:,]/)[0] + ": " + hand[x[0]]; }).join("\n") + "\n" + X.foot; }
      A.ohc = function () { P.copy(text()); }; A.ohs = function () { P.share("Orthopaedic handover", text()); }; A.ohx = function () { hand = {}; X.fields.forEach(function (x) { D.getElementById("oh-" + x[0]).value = ""; }); };
    })();
  };
  host.registerHome({ id: "bedside", icon: "siren", title: STR.tab, line: STR.line, render: render });
})(typeof window !== "undefined" ? window : this);
