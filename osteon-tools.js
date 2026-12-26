/* Ostéon Tools: theatre, emergency and clinic helpers, plus the app's own operations and scores for orthopaedics. The X-ray
   ruler, goniometer and scoliometer are in osteon-measure.js. ES5. Data: osteon/tools.json. */
(function (G) {
  "use strict";
  var host = G.OSTEON, P = host && host._p, C = G.OSTEON_CORE;
  if (!P || !C) return;
  var I = host._internal, A = I.ACTIONS, D = G.document, esc = I.esc, T = P.T, s = P.s, en = P.en, dat = null, KT = "smd_osteon_tq", tick = 0;
  var STR = {
    tab: T("Tools", "टूल"), line: T("Measure, time and score", "नापें, समय लें, स्कोर करें"), sub: T("Measure, theatre and scores", "नाप, ओटी और स्कोर"), find: T("Search tools", "टूल खोजें"), none: T("No tool has that word.", "इस शब्द का कोई टूल नहीं।"),
    g_measure: T("Measure", "नापें"), g_theatre: T("In theatre", "ऑपरेशन थिएटर में"), g_er: T("In casualty", "कैज़ुअल्टी में"), g_pt: T("With the patient", "मरीज़ के साथ"), ops: T("Operations, step by step", "ऑपरेशन, कदम दर कदम"), calcs: T("Scores and rules", "स्कोर और नियम"),
    ruler: T("X-ray ruler", "एक्स-रे रूलर"), rulerL: T("Angles, Cobb, Böhler and length on a photo", "फ़ोटो पर कोण, Cobb, Böhler और लंबाई"), gonio: T("Joint angle", "जोड़ का कोण"), gonioL: T("Hold the phone along the limb", "फ़ोन को हाथ या पैर के साथ रखें"), scoliometer: T("Scoliometer", "स्कोलियोमीटर"), scoliometerL: T("Rib hump, with the phone on its edge", "पसली का उभार, फ़ोन को किनारे पर रखकर"), angles: T("Normal X-ray angles", "सामान्य एक्स-रे कोण"), anglesL: T("Wrist, hip, knee, ankle, foot", "कलाई, कूल्हा, घुटना, टखना, पंजा"), critoe: T("Elbow growth centres", "कोहनी के growth centres"), critoeL: T("CRITOE ages and lines", "CRITOE उम्र और रेखाएँ"),
    tq: T("Tourniquet timer", "टूर्निकेट टाइमर"), tqL: T("Time, alarms and cuff pressure", "समय, अलार्म और कफ़ प्रेशर"), screws: T("Screws and drill bits", "स्क्रू और ड्रिल बिट"), screwsL: T("Standard, locking, cannulated", "स्टैंडर्ड, लॉकिंग, कैन्युलेटेड"), approaches: T("Surgical approaches", "सर्जिकल अप्रोच"), approachesL: T("Between which muscles, which nerve at risk", "किन मांसपेशियों के बीच, कौन सी नस ख़तरे में"), traction: T("Traction and pins", "ट्रैक्शन और पिन"), tractionL: T("Entry side, weight, what to avoid", "कहाँ से, कितना वज़न, किससे बचें"),
    deltap: T("Compartment pressure", "कम्पार्टमेंट प्रेशर"), deltapL: T("Diastolic minus compartment", "डायस्टोलिक घटा कम्पार्टमेंट"), abi: T("Ankle pressure index", "एंकल प्रेशर इंडेक्स"), abiL: T("After a knee dislocation or leg injury", "घुटना खिसकने या पैर की चोट के बाद"), gustilo: T("Gustilo type", "Gustilo प्रकार"), gustiloL: T("Five questions, open fractures", "पाँच सवाल, खुले फ्रैक्चर"), ghois: T("Ganga open injury score", "गंगा ओपन इंजरी स्कोर"), ghoisL: T("Save the leg or not, tibia", "पैर बचाएँ या नहीं, टिबिया"), gurd: T("Fat embolism (Gurd)", "फैट एम्बोलिज़्म (Gurd)"), gurdL: T("Major and minor signs", "मुख्य और छोटे संकेत"), isncsci: T("Spinal cord chart", "स्पाइनल कॉर्ड चार्ट"), isncsciL: T("Key muscles, key points, ASIA grade", "मुख्य मांसपेशियाँ, बिंदु, ASIA ग्रेड"),
    walk: T("Walking and balance tests", "चलने और संतुलन के टेस्ट"), walkL: T("Timed Up and Go, chair stand, balance", "Timed Up and Go, कुर्सी, संतुलन"), cast: T("Plaster care sheet", "प्लास्टर की देखभाल"), castL: T("To send, in English or Hindi", "भेजने के लिए, अंग्रेज़ी या हिन्दी में"),
    dia: T("Diastolic pressure, mmHg", "डायस्टोलिक प्रेशर, mmHg"), comp: T("Compartment pressure, mmHg", "कम्पार्टमेंट प्रेशर, mmHg"), ankle: T("Ankle pressure, mmHg", "टखने का प्रेशर, mmHg"), arm: T("Arm pressure, mmHg", "बाँह का प्रेशर, mmHg"), start: T("Cuff up: start", "कफ़ चढ़ा: शुरू करें"), stop: T("Cuff down: stop", "कफ़ उतरा: बंद करें"), stopQ: T("Tap again to stop", "बंद करने को फिर छुएँ"), up: T("Cuff up for", "कफ़ चढ़े हुए"), lop: T("Limb occlusion pressure, mmHg", "लिंब ऑक्लूज़न प्रेशर, mmHg"), set: T("Set the cuff to", "कफ़ इतने पर रखें"), chl: T("Child", "बच्चा"), last: T("Last time: {t}", "पिछली बार: {t}"),
    std: T("Standard screws", "स्टैंडर्ड स्क्रू"), lock: T("Locking screws", "लॉकिंग स्क्रू"), can: T("Cannulated screws", "कैन्युलेटेड स्क्रू"), screw: T("Screw", "स्क्रू"), drill: T("Drill", "ड्रिल"), glide: T("Gliding hole", "ग्लाइडिंग होल"), wire: T("Wire", "तार"), kg: T("Body weight, kg", "वज़न, किलो"), clear: T("Clear", "साफ़ करें"), which: T("Tap the first that fits", "जो पहले लागू हो उसे छुएँ"), wash: T("Washout", "धुलाई"), sys: T("Add 2 for each", "हर एक के 2 जोड़ें"),
    tug: T("Timed Up and Go", "Timed Up and Go"), chair: T("30-second chair stand", "30 सेकंड कुर्सी टेस्ट"), bal: T("Four-stage balance", "चार चरण का संतुलन"), go: T("Start", "शुरू करें"), halt: T("Stop", "रोकें"), age: T("Age", "उम्र"), stood: T("Stood up", "खड़े हुए"), f: T("Female", "महिला"), m: T("Male", "पुरुष"), again: T("Start again", "फिर से"), held: T("Held 10 seconds", "10 सेकंड टिके"), fell: T("Could not", "नहीं टिके")
  };
  Object.keys(STR).forEach(function (k) { P.STR["t_" + k] = STR[k]; });
  function S(k, v) { return s("t_" + k, v); }
  function H(k, v) { return esc(S(k, v)); }
  var GROUPS = [["measure", [["ruler", "xray"], ["gonio", "refresh"], ["scoliometer", "sliders"], ["angles", "list"], ["critoe", "baby"]]], ["theatre", [["tq", "clock"], ["screws", "target"], ["approaches", "shield"], ["traction", "scales"]]], ["er", [["deltap", "warn"], ["abi", "pulse"], ["gustilo", "droplet"], ["ghois", "bone"], ["gurd", "warn"], ["isncsci", "list"]]], ["pt", [["walk", "trend"], ["cast", "note"]]]];
  var F = {};

  function render(focusSel) { P.home("tests", STR.sub, "tools.json", function (d) { dat = d; G.setTimeout(wire, 0); return body(d); }, focusSel); }
  function body(d) {
    return P.find("otQ", STR.find) + '<div id="otAll">' + GROUPS.map(function (g) { return '<section data-g><h2 class="sp-h2">' + H("g_" + g[0]) + '</h2><ul class="sp-rows">' + g[1].map(function (x) { return I.row("otool", ' data-t="' + x[0] + '" data-k="' + esc((STR[x[0]].en + " " + STR[x[0] + "L"].en + " " + STR[x[0]].hi).toLowerCase()) + '"', I.tile(x[1]), H(x[0]), H(x[0] + "L"), ""); }).join("") + "</ul></section>"; }).join("") +
      '<section data-g><h2 class="sp-h2">' + H("ops") + "</h2>" + d.ops.map(function (g) { return '<h3 class="ost-q">' + en(g[0]) + "</h3>" + P.links(g[1].map(function (x) { return ["op", x[0], x[1]]; })); }).join("") + '</section><section data-g><h2 class="sp-h2">' + H("calcs") + "</h2>" + d.calcs.map(function (g) { return '<h3 class="ost-q">' + en(g[0]) + "</h3>" + P.links(g[1].map(function (x) { return ["calc", x[0], x[1]]; })); }).join("") + '</section></div><p class="ost-none" id="otNone" hidden>' + H("none") + '</p><p class="sp-note">' + P.h("unit") + "</p>";
  }
  function wire() {
    P.on("otQ", "input", function () {
      var q = P.val("otQ").toLowerCase().split(/\s+/).filter(Boolean), any = false;
      Array.prototype.forEach.call(D.querySelectorAll("#otAll [data-g]"), function (g) { var hit = false; Array.prototype.forEach.call(g.querySelectorAll("[data-act]"), function (b) { var k = b.getAttribute("data-k"), t = k && b.getAttribute("data-act") === "otool" ? k : b.textContent.toLowerCase(), ok = q.every(function (w) { return t.indexOf(w) >= 0; }); (b.closest("li") || b).hidden = !ok; if (ok) hit = any = true; }); Array.prototype.forEach.call(g.querySelectorAll("h3"), function (h) { h.hidden = q.length > 0; }); g.hidden = !hit; });
      D.getElementById("otNone").hidden = any;
    });
  }
  A.otool = function (b) { var t = b.getAttribute("data-t"); open(t, function () { P.toHub("tests", '[data-act=otool][data-t="' + t + '"]'); }); };
  function open(t, back) { if (F[t]) F[t](back); }
  P.go.tool = function (t) { var back = P.returner(); P.load("tools.json").then(function (d) { dat = d; open(t, back); }, function () { I.toast(s("err")); }); };
  function scr(k, back, html, refs, o) { o = o || {}; P.screen({ view: "ost-" + k, keep: !o.fresh, title: S(k), sub: S(k + "L"), again: function (g) { F[k](back, g); }, back: back, leave: o.leave, focus: o.f, noNote: o.noNote, html: html + P.refList(dat.refs, refs || []) }); }
  function live(ids, fn) { var o = D.getElementById("otAns"); function go() { o.innerHTML = fn(); } ids.forEach(function (i) { P.on(i, "input", go); }); go(); }
  var ANS = '<div id="otAns" aria-live="polite"></div>', X = {};
  function table(head, rows) { return '<table class="ost-tab"><thead><tr>' + head.map(function (x) { return "<th>" + H(x) + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + en(c || "") + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>"; }

  /* ---------- numbers ---------- */
  F.deltap = function (back, f) {
    var d = dat.deltap; scr("deltap", back, '<div class="ost-obs">' + P.field("oD", STR.dia, { mode: "numeric" }) + P.field("oC", STR.comp, { mode: "numeric" }) + "</div>" + ANS + '<p class="ost-say">' + en(d.how) + "</p>" + P.links([["duty", "compartment", "Pain out of proportion"], ["op", "leg-fasciotomy", "Leg fasciotomy"]]), d.refs, { f: f });
    live(["oD", "oC"], function () { var r = C.deltaP(P.val("oD"), P.val("oC")); return r ? '<div class="ost-big' + (r.bad ? " late" : "") + '"><span><b>' + r.d + "</b> mmHg</span></div>" + P.answer(d.out[r.bad ? "bad" : "ok"]) : ""; });
  };
  F.abi = function (back, f) {
    var d = dat.abi; scr("abi", back, '<div class="ost-obs">' + P.field("oK", STR.ankle, { mode: "numeric" }) + P.field("oR", STR.arm, { mode: "numeric" }) + "</div>" + ANS + '<p class="ost-say">' + en(d.how) + "</p>" + P.links([["duty", "pulseless", "No pulse after an injury"]]), d.refs, { f: f });
    live(["oK", "oR"], function () { var r = C.abi(P.val("oK"), P.val("oR")); return r ? '<div class="ost-big' + (r.low ? " late" : "") + '"><span><b>' + r.r.toFixed(2) + "</b></span></div>" + P.answer(d[r.low ? "low" : "ok"]) : ""; });
  };
  F.gustilo = function (back, f) {
    var d = dat.gustilo, k = X.gus, o = k && d.out[k];
    scr("gustilo", back, '<p class="ost-lede">' + H("which") + '</p><div class="ost-five">' + d.q.map(function (q) { return '<button type="button" class="ost-opt" data-act="ogus" data-v="' + q[0] + '" aria-pressed="' + (k === q[0]) + '"><b>' + en(q[1]) + "</b></button>"; }).join("") + '</div><div aria-live="polite">' + (o ? P.answer([o[0], o[1], (o[2] ? o[2] + " " : "") + "Washout with " + d.wash[k] + ", in theatre."]) : "") + '</div><p class="sp-small">' + en(d.note) + "</p>" + P.links([["duty", "open", "Open fracture"], ["tool", "ghois", "Ganga score"]]), d.refs, { f: f });
    A.ogus = function (b) { X.gus = b.getAttribute("data-v"); F.gustilo(back, '[data-act=ogus][data-v="' + X.gus + '"]'); };
  };
  F.ghois = function (back, f) {
    var d = dat.ghois, g = X.gh || (X.gh = { v: {}, sys: {} }), n = Object.keys(g.sys).filter(function (k) { return g.sys[k]; }).length, r = C.ghois(g.v, n);
    scr("ghois", back, d.groups.map(function (q) { return '<h2 class="ost-q">' + en(q[1]) + '</h2><div class="ost-five">' + q[2].map(function (o) { return '<button type="button" class="ost-opt row" data-act="ogh" data-v="' + q[0] + ":" + o[0] + '" aria-pressed="' + (g.v[q[0]] === o[0]) + '"><i>' + o[0] + "</i><b>" + en(o[1]) + "</b></button>"; }).join("") + "</div>"; }).join("") + '<h2 class="ost-q">' + H("sys") + '</h2><div class="ost-flags">' + d.sys.map(function (x, i) { return P.chip("oghs", i, en(x), g.sys[i]); }).join("") + '</div><div aria-live="polite">' + (r ? '<div class="ost-big' + (r.band === "amp" ? " late" : "") + '"><span><b>' + r.t + "</b> " + en("points") + "</span></div>" + P.answer(d.bands[r.band]) : "") + '</div><p class="sp-small">' + en(d.note) + "</p>" + P.btn("oghx", STR.clear), d.refs, { f: f });
    A.ogh = function (b) { var v = b.getAttribute("data-v").split(":"); g.v[v[0]] = +v[1]; F.ghois(back, '[data-act=ogh][data-v="' + b.getAttribute("data-v") + '"]'); }; A.oghs = function (b) { var i = b.getAttribute("data-v"); g.sys[i] = !g.sys[i]; F.ghois(back, '[data-act=oghs][data-v="' + i + '"]'); }; A.oghx = function () { X.gh = null; F.ghois(back); };
  };
  F.gurd = function (back, f) {
    var d = dat.gurd, g = X.gurd || (X.gurd = {}), a = d.major.filter(function (x, i) { return g["a" + i]; }).length, b = d.minor.filter(function (x, i) { return g["b" + i]; }).length, yes = a >= 1 && b >= 4;
    function ch(p, l) { return '<div class="ost-flags">' + l.map(function (x, i) { return P.chip("ogurd", p + i, en(x), g[p + i]); }).join("") + "</div>"; }
    scr("gurd", back, '<h2 class="ost-q">' + en("Major") + "</h2>" + ch("a", d.major) + '<h2 class="ost-q">' + en("Minor") + "</h2>" + ch("b", d.minor) + '<div aria-live="polite">' + (a || b ? P.answer([yes ? "stop" : "care", a + " major, " + b + " minor", yes ? d.yes : "Fits with one major and four minor."]) : "") + '</div><p class="sp-small">' + en(d.note) + "</p>" + P.links([["duty", "breathless", "Breathless after a fracture"]]) + P.btn("ogurdx", STR.clear), d.refs, { f: f });
    A.ogurd = function (e) { var k = e.getAttribute("data-v"); g[k] = !g[k]; F.gurd(back, '[data-act=ogurd][data-v="' + k + '"]'); }; A.ogurdx = function () { X.gurd = null; F.gurd(back); };
  };
  F.isncsci = function (back) {
    var d = dat.isncsci; function pairs(l) { return '<ul class="ost-pairs">' + l.map(function (m) { return "<li><b>" + en(m[0]) + "</b><span>" + en(m[1]) + "</span></li>"; }).join("") + "</ul>"; }
    scr("isncsci", back, P.plain(d.always) + '<h2 class="sp-h2">' + en("Key muscles") + "</h2>" + pairs(d.muscles) + '<h2 class="sp-h2">' + en("Key points for feeling") + "</h2>" + pairs(d.points) + '<h2 class="sp-h2">' + en("ASIA grade") + "</h2>" + pairs(d.grades) + P.links([["calc", "asia_impairment", "ASIA grade"], ["duty", "spine", "Spine injury"]]), d.refs, { fresh: true });
  };

  /* ---------- tables ---------- */
  F.angles = function (back) { scr("angles", back, dat.angles.map(function (g) { return '<h2 class="sp-h2">' + en(g[0]) + '</h2><dl class="ost-facts">' + g[1].map(function (r) { return "<div><dt>" + en(r[0]) + "</dt><dd>" + en(r[1]) + "</dd></div>"; }).join("") + "</dl>"; }).join("") + P.links([["tool", "ruler", "Measure on a photo"]]), ["wristrad", "align"], { fresh: true }); };
  F.critoe = function (back) { var d = dat.critoe; scr("critoe", back, '<ul class="ost-pairs">' + d.rows.map(function (r) { return "<li><b>" + r[0] + "</b><span>" + en(r[1]) + "<br><small>" + en(r[2]) + "</small></span></li>"; }).join("") + "</ul>" + P.plain(d.notes) + P.links([["fx", "medial-epicondyle", "Medial epicondyle"], ["fx", "supracondylar", "Supracondylar"], ["fx", "lateral-condyle", "Lateral condyle"]]), d.refs, { fresh: true }); };
  F.screws = function (back) { var d = dat.screws; scr("screws", back, '<p class="ost-warn">' + en(d.note) + '</p><h2 class="sp-h2">' + H("std") + "</h2>" + table(["screw", "drill", "glide"], d.std) + '<h2 class="sp-h2">' + H("lock") + "</h2>" + table(["screw", "drill"], d.lock) + '<h2 class="sp-h2">' + H("can") + "</h2>" + table(["screw", "wire", "drill"], d.can) + '<p class="sp-small">' + en("Drill, wire and hole sizes in mm.") + "</p>", d.refs, { fresh: true }); };
  F.approaches = function (back) { var d = dat.approaches; scr("approaches", back, '<ul class="ost-tests">' + d.rows.map(function (r) { return "<li><b>" + en(r[0]) + "</b><span>" + en("Between: " + r[1]) + '</span><span class="risk">' + en("At risk: " + r[2]) + "</span>" + (r[3] ? '<span class="do">' + en(r[3]) + "</span>" : "") + "</li>"; }).join("") + "</ul>", d.refs, { fresh: true }); };
  F.traction = function (back, f) {
    var d = dat.traction; scr("traction", back, P.field("oKg", STR.kg, { mode: "decimal" }) + ANS + '<p class="ost-say">' + en(d.max) + '</p><ul class="ost-tests">' + d.pins.map(function (r) { return "<li><b>" + en(r[0]) + "</b><span>" + en(r[1] + ". " + r[2]) + '</span><span class="risk">' + en("At risk: " + r[3]) + "</span></li>"; }).join("") + "</ul>" + P.plain(d.care) + P.links(d.links), d.refs, { f: f });
    live(["oKg"], function () { var w = C.num(P.val("oKg")); return w && w > 2 && w < 250 ? P.answer(["ok", "Femur, skeletal: " + C.round(w / 10, 1) + " to " + C.round(w / 7, 1) + " kg", "One tenth to one seventh of body weight. X-ray and adjust."]) : ""; });
  };

  /* ---------- tourniquet ---------- */
  function mins(ms) { var t = Math.floor(ms / 1000), m = Math.floor(t / 60), x = t % 60; return m + ":" + (x < 10 ? "0" : "") + x; }
  function rings(on) { var d = dat.tq, i, n = 0; for (i = d.alarm; i <= d.max + 30; i += d.then) { P.unnotify(7390000 + n); if (on) P.notify(7390000 + n, on + i * 60000, "Tourniquet", i + " minutes. Open Ostéon."); n++; } }
  F.tq = function (back, f) {
    var d = dat.tq, t = P.lsGet(KT, {}), run = t.on, child = false, asked = false;
    scr("tq", back, '<div class="ost-tq' + (run ? "" : " idle") + '" id="oTq"><span>' + H("up") + '</span><b id="oTqT">' + (run ? mins(Date.now() - run) : "0:00") + '</b><small id="oTqN"></small></div>' + P.btn(run ? "otqstop" : "otqgo", run ? STR.stop : STR.start, { kind: "pri", icon: run ? "stop" : "play" }) + (!run && t.last ? '<p class="sp-small">' + H("last", { t: C.dur(t.last) }) + "</p>" : "") + P.list(d.lines, dat.refs, "ost-dots") + '<h2 class="sp-h2">' + H("set") + '</h2><div class="ost-chips">' + P.chip("otqc", "1", H("chl"), X.child) + "</div>" + P.field("oL", STR.lop, { mode: "numeric" }) + ANS, d.refs, { f: f });
    child = X.child; live(["oL"], function () { var p = C.cuff(P.val("oL"), child); return p ? '<div class="ost-big"><span><b>' + p + "</b> mmHg</span></div>" : ""; });
    A.otqc = function () { X.child = !X.child; F.tq(back, "[data-act=otqc]"); };
    A.otqgo = function () { var n = Date.now(); P.lsSet(KT, { on: n }); rings(n); I.haptic("success"); F.tq(back, "[data-act=otqstop]"); };
    A.otqstop = function (b) { if (!asked) { asked = true; b.textContent = S("stopQ"); return; } P.lsSet(KT, { last: Date.now() - run }); rings(0); F.tq(back, "[data-act=otqgo]"); };
    G.clearInterval(tick); if (!run) return; var was = null;
    function show() {
      var e = D.getElementById("oTqT"), b = D.getElementById("oTq"), ms = Date.now() - run, m = Math.floor(ms / 60000); if (!e || !host.isOpen()) return G.clearInterval(tick);
      e.textContent = mins(ms); if (m === was) return;
      b.className = "ost-tq" + (m >= d.alarm ? " late" : m >= d.alarm - 15 ? " care" : ""); D.getElementById("oTqN").textContent = m >= d.max ? "Past " + d.max + " minutes" : m >= d.alarm ? "Past " + d.alarm + " minutes. Let it down if you can." : d.alarm - m + " minutes before the alarm";
      if (was != null && m >= d.alarm && (m - d.alarm) % d.then === 0) I.haptic("warning"); was = m;
    }
    show(); tick = G.setInterval(show, 500);
  };

  /* ---------- walking and balance ---------- */
  F.walk = function (back, f) {
    var w = dat.walk, t = X.walk || "tug", timer = 0, t0 = 0, sc = 0;
    function off() { G.clearInterval(timer); timer = 0; }
    var html = P.seg("owk", [["tug", "Up and Go"], ["chair", "Chair"], ["bal", "Balance"]], t, S("walk")) + '<h2 class="sp-h2">' + H(t) + "</h2><p>" + en(w[t].how) + "</p>" + (t === "chair" ? '<div class="ost-obs">' + P.field("oAg", STR.age, { mode: "numeric", value: X.ag }) + "<div>" + P.seg("osx", [["f", S("f")], ["m", S("m")]], X.sx || "f", "Sex") + "</div></div>" : "") + (t === "bal" ? "" : '<div class="ost-tq idle"><b id="oW">' + (t === "tug" ? "0.0" : "30") + '</b></div><button type="button" class="ost-bigbtn" id="oWb">' + H("go") + "</button>") + '<div id="oWa" aria-live="polite"></div>';
    scr("walk", back, html, w[t].refs, { f: f, noNote: true, leave: off });
    A.owk = function (b) { off(); X.walk = b.getAttribute("data-v"); F.walk(back, '[data-act=owk][data-v="' + X.walk + '"]'); }; A.osx = function (b) { off(); X.ag = P.val("oAg"); X.sx = b.getAttribute("data-v"); F.walk(back, '[data-act=osx][data-v="' + X.sx + '"]'); };
    var out = D.getElementById("oWa"), btn = D.getElementById("oWb"), num = D.getElementById("oW");
    if (t === "tug") btn.onclick = function () { if (timer) { off(); var v = (Date.now() - t0) / 1000; num.textContent = v.toFixed(1); btn.textContent = S("again"); I.haptic("success"); out.innerHTML = P.answer(v >= w.tug.at ? w.tug.out : w.tug.ok); return; } out.innerHTML = ""; t0 = Date.now(); btn.textContent = S("halt"); timer = G.setInterval(function () { num.textContent = ((Date.now() - t0) / 1000).toFixed(1); }, 100); };
    if (t === "chair") btn.onclick = function () {
      if (timer) { sc++; I.haptic("light"); btn.textContent = S("stood") + " " + sc; return; } sc = 0; out.innerHTML = ""; t0 = Date.now(); btn.textContent = S("stood") + " 0";
      timer = G.setInterval(function () { var l = 30 - Math.floor((Date.now() - t0) / 1000); num.textContent = Math.max(0, l); if (l > 0) return; off(); I.haptic("warning"); btn.textContent = S("again"); var r = C.chair(w.chair.ages, P.val("oAg"), (X.sx || "f") === "m", sc); out.innerHTML = P.answer(r ? [r.low ? "care" : "ok", sc + " stands", r.low ? "Below average for this age (" + r.need + " or more). At risk of falling." : "Average is " + r.need + " or more at this age."] : ["ok", sc + " stands", "Enter an age from 60 to 94 before the test to compare."]); }, 200);
    };
    if (t === "bal") {
      var step = 0; (function draw() {
        if (step >= w.bal.stages.length) { out.innerHTML = P.answer(["ok", "Held all four", "Low risk on this test."]) + P.btn("obx", STR.again); return; }
        out.innerHTML = '<div class="ost-card"><span class="ost-tag">' + (step + 1) + " / 4</span><h3>" + en(w.bal.stages[step]) + '</h3><div class="ost-tq idle"><b id="oW">10</b></div><button type="button" class="ost-bigbtn" id="oWb">' + H("go") + "</button></div>"; var b = D.getElementById("oWb"), n = D.getElementById("oW");
        b.onclick = function () {
          if (timer) { off(); return end(false); } t0 = Date.now(); b.textContent = S("fell");
          timer = G.setInterval(function () { var l = 10 - Math.floor((Date.now() - t0) / 1000); n.textContent = Math.max(0, l); if (l <= 0) { off(); I.haptic("success"); step++; draw(); } }, 200);
        };
      })();
      function end() { var low = step < w.bal.need; out.innerHTML = P.answer([low ? "care" : "ok", "Stopped at stage " + (step + 1), low ? "Could not hold heel to toe for 10 seconds: at risk of falling." : "Held heel to toe for 10 seconds. One leg is hard for many older people."]) + P.btn("obx", STR.again); }
      A.obx = function () { F.walk(back); };
    }
  };

  /* ---------- a sheet for the patient ---------- */
  F.cast = function (back, f) {
    var k = X.cl || (P.hi() ? "hi" : "en"), c = dat.cast[k];
    scr("cast", back, P.seg("ocl", [["en", "English"], ["hi", "हिन्दी"]], k, S("cast")) + '<div class="ost-card" lang="' + k + '"><h2>' + esc(c.t) + "</h2>" + '<ul class="ost-dots">' + c.l.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul><p><b>" + esc(c.w) + '</b></p><ul class="ost-dots no">' + c.d.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul></div><div class="ost-two">' + P.btn("ocs", P.STR.share, { icon: "share", kind: "pri" }) + P.btn("occ", P.STR.copy, { icon: "copy" }) + "</div>", [], { f: f });
    function text() { return c.t + "\n\n" + c.l.map(function (x) { return "- " + x; }).join("\n") + "\n\n" + c.w + "\n" + c.d.map(function (x) { return "- " + x; }).join("\n"); }
    A.ocl = function (b) { X.cl = b.getAttribute("data-v"); F.cast(back, '[data-act=ocl][data-v="' + X.cl + '"]'); }; A.ocs = function () { P.share(c.t, text()); }; A.occ = function () { P.copy(text()); };
  };
  host._tools = { F: F, scr: scr, data: function () { return dat; }, S: S, H: H, X: X };
  host.registerHome({ id: "tests", icon: "sliders", title: STR.tab, line: STR.line, render: render });
})(typeof window !== "undefined" ? window : this);
