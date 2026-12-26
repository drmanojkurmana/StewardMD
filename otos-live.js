/* otos-live.js: vertigo coach and live crystals from one AirPod (items 081, 082), one Otós screen. Flag smd_otos_live, off by default. ES5.
 * Angles: head-pose.js. Crystals: otos-models/vertigo.js settle() with live gravity, drawn by otos-labyrinth.mjs.
 * Every position is judged by its own angle, shown as a number beside the target. There is no pass or fail: no published reference gives
 * a tolerance for each position (Scientific Reports 2023, PMC9950366, reports only how far specialists were from the target), and clearing
 * the model's crystals is never taken as proof of a good position. The hold clock runs while the head is still. */
(function (G) {
  "use strict";
  var host = G.OTOS, L = host && host._labs; if (!L || !G.SMD_ACC_FLAGS || !G.SMD_ACC_FLAGS.on("smd_otos_live") || !G.HEAD_POSE || !G.SMD_HEAD) return;
  var I = host._internal, A = I.ACTIONS, esc = I.esc, T = L.T, s = L.s, h = L.h, H = G.HEAD_POSE;
  var S = {
    title: T("Live vertigo coach", "लाइव वर्टिगो कोच"), line: T("Head angles from one AirPod, step by step", "एक AirPod से सिर के कोण, चरण दर चरण"),
    model: T("Model of where crystals would move. It does not see the patient's ear.", "यह मॉडल दिखाता है कि कण कहां जाएंगे। यह मरीज का कान नहीं देखता।"),
    eyes: T("Watch the eyes and the patient, not the phone. The voice tells you the angle.", "फ़ोन नहीं, मरीज और उसकी आंखें देखें। आवाज़ कोण बताती है।"),
    care: T("Before you start", "शुरू करने से पहले"), agree: T("I have checked for these", "मैंने ये जांच लिए हैं"), man: T("Manoeuvre", "मैन्यूवर"), ear: T("Affected ear", "प्रभावित कान"), R: T("Right", "दायां"), L: T("Left", "बायां"),
    bud: T("Put one clean AirPod in the patient's ear. The ear that stays up is easier.", "मरीज के कान में एक साफ़ AirPod लगाएं। जो कान ऊपर रहे वह आसान है।"), none: T("AirPods motion is not available on this phone or with these earphones.", "इस फ़ोन या इन ईयरफ़ोन पर AirPods की गति उपलब्ध नहीं है।"),
    c1: T("Patient sitting, looking straight ahead. Keep still, then tap.", "मरीज बैठा है, सीधे सामने देख रहा है। स्थिर रहें, फिर टैप करें।"), c2: T("Now chin down on the chest. Keep still, then tap.", "अब ठुड्डी छाती की ओर। स्थिर रहें, फिर टैप करें।"), c3: T("Look straight ahead again, then tap to begin.", "फिर सीधे सामने देखें, और शुरू करने के लिए टैप करें।"),
    set: T("Set this position", "यह स्थिति दर्ज करें"), go: T("Begin", "शुरू करें"), chin: T("The chin needs to go further down. Try again.", "ठुड्डी को और नीचे ले जाएं। फिर कोशिश करें।"), far: T("That was too far for chin down. Start again.", "यह बहुत ज़्यादा था। फिर शुरू करें।"),
    off: T("from the target", "लक्ष्य से"), turn: T("Turn", "घुमाव"), tilt: T("Neck back", "गर्दन पीछे"), target: T("target", "लक्ष्य"), toR: T("right", "दाएं"), toL: T("left", "बाएं"),
    drift: T("While the patient sits, the turn comes from a sensor that drifts. Check it by eye.", "बैठे मरीज में घुमाव ऐसे सेंसर से आता है जो धीरे-धीरे भटकता है। आंख से भी जांचें।"),
    held: T("Held still", "स्थिर रहे"), of: T("of {n} s", "{n} में से सेकंड"), next: T("Next position", "अगली स्थिति"), end: T("Finish", "समाप्त"), again: T("Calibrate again", "फिर से सेट करें"),
    stop: T("The AirPod signal stopped or the AirPod moved. Calibrate again.", "AirPod का संकेत रुका या AirPod हिला। फिर से सेट करें।"), noTol: T("No reference gives an exact limit for each position, so the app shows the angle and does not say pass or fail.", "किसी संदर्भ में हर स्थिति की सटीक सीमा नहीं है, इसलिए ऐप कोण दिखाता है, सही या गलत नहीं कहता।"),
    inC: T("Model: still in the canal", "मॉडल: कण कैनाल में हैं"), outC: T("Model: out of the canal. This does not show the positions were right.", "मॉडल: कण बाहर। इससे स्थितियां सही थीं, यह सिद्ध नहीं होता।"), step: T("Step {a} of {b}", "चरण {a} / {b}"), sayOff: T("{n} degrees to go", "{n} डिग्री बाकी"), sayHold: T("Hold still", "स्थिर रखें"), sayDone: T("{n} seconds held", "{n} सेकंड हो गए"), voice: T("Voice", "आवाज़")
  };
  var KIND = { epley: "p", bbq: "h", "gufoni-geo": "h", "gufoni-apo": "h-front" }, IDS = ["epley", "semont", "bbq", "gufoni-geo", "gufoni-apo"];
  var U = null, MAN = null, tick = 0, V = null, last = null;
  function M() { return G.OTOS_MODELS.vertigo; }
  function man() { return MAN.filter(function (m) { return m.id === U.id; })[0]; }
  function say(k, v) { if (!U.voice) return; var t = s(S[k], v); try { if (G.SMD_SPEAK) G.SMD_SPEAK.say(t); else { var u = new G.SpeechSynthesisUtterance(t); u.lang = I.L && I.L() === "hi" ? "hi-IN" : "en-IN"; G.speechSynthesis.speak(u); } } catch (e) {} }
  function leave() { G.clearInterval(tick); if (G.SMD_HEAD.active()) G.SMD_HEAD.stop(); if (V) { try { V.dispose(); } catch (e) {} V = null; } }
  function screen(html, sub) { L.screen({ view: "ovlive", title: s(S.title), sub: sub || "", again: paint, leave: leave, back: function () { leave(); L.toLabs("vertigo-live"); }, html: html }); }
  function open() { L.withData("ovlive0", s(S.title), ["vertigo/manoeuvres.json"], function (m) { MAN = m.manoeuvres; U = { id: "epley", ear: "R", stage: "care", voice: true, msg: "" }; G.SMD_HEAD.status().then(function (x) { U.ok = !!(x && x.supported); if (host.isOpen()) paint(); }); }); }
  function btn(act, k, cls, extra) { return '<button type="button" class="sp-btn ' + (cls || "sec") + ' sp-wide" data-act="' + act + '"' + (extra || "") + ">" + h(S[k]) + "</button>"; }
  function paint() {
    var m = man(), msg = U.msg ? '<p class="ol-warn" role="alert">' + h(S[U.msg]) + "</p>" : "", top = '<p class="ol-lede">' + h(S.model) + "</p><p>" + h(S.eyes) + "</p>";
    if (U.stage === "care") return screen(top + '<h2 class="sp-h2">' + h(S.man) + "</h2>" + L.seg("ovlid", IDS.map(function (x) { return [x, I.t(MAN.filter(function (q) { return q.id === x; })[0].title).replace(/ (manoeuvre|roll manoeuvre)/i, "")]; }), U.id, s(S.man)) + '<h2 class="sp-h2">' + h(S.ear) + "</h2>" + L.seg("ovlear", [["R", s(S.R)], ["L", s(S.L)]], U.ear, s(S.ear)) +
      '<h2 class="sp-h2">' + h(S.care) + '</h2><p class="ol-warn">' + esc(I.t(m.caution)) + "</p>" + (U.ok ? btn("ovlok", "agree", "pri") : '<p class="ol-empty" role="status">' + h(S.none) + "</p>") + "<p>" + h(S.noTol) + "</p>" + L.sources(m.sources));
    if (U.stage === "c1" || U.stage === "c2" || U.stage === "c3") return screen(msg + "<p>" + h(S.bud) + '</p><p class="ol-story">' + h(S[U.stage]) + "</p>" + btn("ovlset", U.stage === "c3" ? "go" : "set", "pri"));
    var steps = m.steps[U.ear], st = steps[U.i];
    screen(msg + '<p class="ol-story">' + esc(I.t(st.do)) + '</p><div class="ovl-num" role="group"><div><b id="ovlOff">--</b><span>' + h(S.off) + '</span></div><div><b id="ovlHold">0</b><span>' + h(S.held) + ", " + h(S.of, { n: st.holdSec }) + '</span></div></div><p id="ovlParts"></p>' + (st.body === "sitting" ? '<p class="ov-w">' + h(S.drift) + "</p>" : "") +
      (KIND[U.id] ? '<figure class="ov-canal"><canvas id="ovCanal" role="img" aria-label="' + h(S.model) + '"></canvas><figcaption id="ovlC"></figcaption></figure>' : "") + '<p class="ol-lede">' + h(S.model) + "</p>" + btn("ovlnext", U.i === steps.length - 1 ? "end" : "next", "pri") + btn("ovlagain", "again") +
      '<button type="button" class="oh-toggle" data-act="ovlvoice" aria-pressed="' + U.voice + '">' + h(S.voice) + "</button><canvas id=\"ovPatient\" hidden></canvas><canvas id=\"ovEyes\" hidden></canvas>", s(S.step, { a: U.i + 1, b: steps.length }));
    ear3d();
  }
  function ear3d() {
    var k = KIND[U.id], cv = G.document.getElementById("ovCanal"); if (!k || !cv) return;
    function show() { if (!V || !cv.isConnected) return; V.showCanal(cv, { canal: k, ear: U.ear, a: U.p.a, out: U.p.out }, true, { canals: M().CANALS, words: { cupula: "Cupula", out: "Utricle" }, read: function () { return H.room(last ? last.g : [0, 0, -1]); } }).then(function (ok) { if (ok) cv.parentNode.classList.add("ready"); }, function () { cv.hidden = true; }); }
    if (V) return show();
    L.patient3d().then(function (m) { return m.vertigoView({ who: "man2", couch: G.document.getElementById("ovPatient"), eyes: G.document.getElementById("ovEyes"), now: function () { return null; }, still: true }); }).then(function (v) { if (!host.isOpen() || !U || U.stage !== "run") return v && v.dispose(); V = v; show(); }, function () { cv.hidden = true; });
  }
  function sample(m) {
    if (U.stage !== "run") { U.raw = m; return; }
    var n = U.track.add(m); if (n.lost) { G.SMD_HEAD.stop(); return; } last = n;
    var k = KIND[U.id]; if (k && U.t0 != null) U.p = M().settle(k, U.ear, U.p, n.g, Math.min(0.2, m.t - U.t0)); U.t0 = m.t; U.now = n;
  }
  function show() {
    if (!U || U.stage !== "run" || !U.now || !G.document.getElementById("ovlOff")) return;
    var st = man().steps[U.ear][U.i], c = H.compare(st, U.now), off = Math.round(c.off), held = Math.floor(U.now.still), g = function (id) { return G.document.getElementById(id); };
    g("ovlOff").textContent = off + "°"; g("ovlHold").textContent = held + " s";
    function side(v) { return Math.abs(Math.round(v)) + "° " + (Math.round(v) === 0 ? "" : s(v > 0 ? S.toR : S.toL)); }
    g("ovlParts").textContent = (c.turnNow != null ? s(S.turn) + ": " + side(c.turnNow) + " (" + s(S.target) + " " + side(c.turnTarget) + ")" : "") + (c.tiltNow != null ? ". " + s(S.tilt) + ": " + Math.round(c.tiltNow) + "° (" + s(S.target) + " " + c.tiltTarget + "°)" : "");
    if (g("ovlC")) g("ovlC").textContent = s(U.p.out ? S.outC : S.inC); ear3d();
    var t = Date.now(); if (t - U.said > 4000) { U.said = t; if (held < 2 && off >= 10) say("sayOff", { n: off }); else if (held >= 2 && !U.told) { U.told = 1; say("sayHold"); } } if (held >= st.holdSec && U.told !== 2) { U.told = 2; say("sayDone", { n: st.holdSec }); I.haptic("success"); }
  }
  A.ovlid = function (b) { U.id = b.getAttribute("data-v"); paint(); }; A.ovlear = function (b) { U.ear = b.getAttribute("data-v"); paint(); };
  A.ovlvoice = function (b) { U.voice = !U.voice; b.setAttribute("aria-pressed", U.voice); };
  A.ovlok = function () { U.stage = "c1"; U.msg = ""; paint(); G.SMD_HEAD.start(sample, function (why) { if (why === "stopped" || why === "replaced" || !U) return; G.clearInterval(tick); U.stage = "c1"; U.raw = null; U.msg = "stop"; U.dead = true; if (host.isOpen()) paint(); }).then(null, function () { U.ok = false; U.stage = "care"; paint(); }); };
  A.ovlset = function () {
    if (U.dead) { U.dead = false; return A.ovlok(); } if (!U.raw) return; U.msg = "";
    if (U.stage === "c1") { U.ahead = U.raw.g; U.stage = "c2"; } else if (U.stage === "c2") { var c = H.calibrate(U.ahead, U.raw.g); if (c.error) U.msg = c.error === "too-far" ? "far" : "chin"; else { U.cal = c; U.stage = "c3"; } }
    else { U.track = H.tracker(U.cal); U.stage = "run"; U.i = 0; U.t0 = null; U.now = null; U.said = 0; U.told = 0; var k = KIND[U.id]; U.p = { a: k ? M().CANALS[k].rest : 0, out: false }; G.clearInterval(tick); tick = G.setInterval(show, 250); }
    I.haptic("light"); paint();
  };
  A.ovlnext = function () { var n = man().steps[U.ear].length; if (U.i === n - 1) { leave(); U.stage = "care"; return paint(); } U.i++; U.told = 0; U.said = 0; U.track.resetStill(); paint(); };
  A.ovlagain = function () { U.stage = "c1"; U.msg = ""; G.clearInterval(tick); paint(); };
  L.add({ id: "vertigo-live", title: S.title, line: S.line, count: 0, open: open, thumb: '<svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="20" fill="none" stroke="#42cdb5" stroke-width="4"/><path d="M36 36 50 24" stroke="#f0a93a" stroke-width="4"/></svg>' });
  host._live = { state: function () { return U; }, show: show };
})(typeof window !== "undefined" ? window : this);
