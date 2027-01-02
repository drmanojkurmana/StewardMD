/* Psychē Clinic: a list of patients on clozapine, lithium, valproate or a depot with the next test or injection dated,
   scores over time, a switch planner, late dose helpers and a phone advice note. ES5. Data: psyche/clinic.json.
   The list is encrypted on this phone (psyche-ui.js P.clinic), holds a clinic number or initials and never a name, and is
   never synced. Reminders on the lock screen never name a patient. */
(function (G) {
  "use strict";
  var host = G.PSYCHE, P = host && host._p, C = G.PSYCHE_CORE;
  if (!P || !C) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, D = G.document, esc = I.esc, ico = I.ico, T = P.T, s = P.s, en = P.en, dat = null, L = { list: [], error: false, ready: false };
  var STR = {
    tab: T("Clinic", "क्लिनिक"), line: T("Blood tests, switches and follow-up", "ख़ून की जाँच, दवा बदलना और फ़ॉलो-अप"), sub: T("Follow-up clinic", "फ़ॉलो-अप क्लिनिक"),
    mine: T("My patients", "मेरे मरीज़"), add: T("Add a patient", "मरीज़ जोड़ें"), none: T("Add someone on clozapine, lithium, valproate or a depot, and their next test is dated for you.", "क्लोज़ापीन, लिथियम, वैल्प्रोएट या डिपो वाले मरीज़ को जोड़ें, अगली जाँच की तारीख अपने आप निकलेगी।"),
    bad: T("The list on this phone could not be opened, so nothing will be saved over it.", "इस फ़ोन की सूची नहीं खुली, इसलिए उस पर कुछ नहीं सहेजा जाएगा।"), wipe: T("Delete the list and start again", "सूची हटाकर फिर शुरू करें"), sure: T("Tap again to delete for good", "हमेशा के लिए हटाने को फिर छुएँ"),
    keep: T("Encrypted on this phone, never synced. A new phone or a reinstall loses it.", "इस फ़ोन पर एन्क्रिप्टेड, कभी सिंक नहीं। नया फ़ोन या दोबारा इंस्टॉल करने पर मिट जाएगी।"),
    tools: T("Quick answers", "तुरंत जवाब"), clz: T("Clozapine blood count", "क्लोज़ापीन ख़ून की जाँच"), clzL: T("What this neutrophil count means", "इस न्यूट्रोफ़िल गिनती का मतलब"), miss: T("Missed clozapine doses", "क्लोज़ापीन की छूटी खुराक"), missL: T("Carry on, or start again?", "जारी रखें या फिर से शुरू करें?"), li: T("Lithium level", "लिथियम स्तर"), liL: T("Target, timing and what to do", "लक्ष्य, समय और क्या करें"),
    late: T("Late injection", "देर से लगा इंजेक्शन"), lateL: T("Paliperidone, aripiprazole and usual gaps", "पैलिपेरिडोन, एरिपिप्राज़ोल और सामान्य अंतराल"), sw: T("Switch planner", "दवा बदलने की योजना"), swL: T("From one medicine to another, safely", "एक दवा से दूसरी पर, सुरक्षित रूप से"), ph: T("Phone advice note", "फ़ोन सलाह नोट"), phL: T("Write it while they talk, then copy", "बात करते हुए लिखें, फिर कॉपी करें"),
    region: T("Schedule from", "किस देश की सूची"), anc: T("Neutrophils (ANC), cells per cubic mm", "न्यूट्रोफ़िल (ANC), प्रति घन मिमी"), ancPh: T("for example 2400", "जैसे 2400"), hours: T("Hours since the last dose", "पिछली खुराक के बाद घंटे"), level: T("Level, mEq/L", "स्तर, mEq/L"), older: T("65 or over", "65 या अधिक"), days: T("Days since the last injection", "पिछले इंजेक्शन के बाद दिन"),
    ad: T("Antidepressants", "अवसादरोधी"), ap: T("Antipsychotics", "एंटीसाइकोटिक"), from: T("From", "इससे"), to: T("To", "इस पर"), always: T("Every time", "हर बार"), sched: T("Schedule", "समय-सारणी"), units: T("If the lab gives 2.4 x 10^9/L, that is 2400.", "लैब 2.4 x 10^9/L दे तो वह 2400 है।"), unitQ: T("Did the lab give this in thousands? Then enter {n}.", "क्या लैब ने हज़ार में दिया है? तो {n} लिखें।"),
    lab: T("Clinic number or initials", "क्लिनिक नंबर या आद्याक्षर"), labPh: T("Never a name", "नाम कभी नहीं"), med: T("Medicine", "दवा"), start: T("Started on", "शुरू हुई"), last: T("Last test or injection", "पिछली जाँच या इंजेक्शन"), lastR: T("Last kidney and thyroid test", "पिछली किडनी और थायरॉइड जाँच"), every: T("Days between injections", "इंजेक्शन के बीच दिन"), drug: T("Injection", "इंजेक्शन"),
    save: T("Save", "सहेजें"), need: T("Enter a clinic number or initials.", "क्लिनिक नंबर या आद्याक्षर दर्ज करें।"), needD: T("Enter the start date, today or earlier.", "शुरू की तारीख दर्ज करें, आज या पहले की।"), done: T("Done today", "आज हो गया"), addMed: T("Add a medicine", "दवा जोड़ें"), due: T("Due {d}", "{d} को देय"), lateBy: T("Late by {n} days", "{n} दिन की देरी"), today: T("Due today", "आज देय"),
    before: T("Time before: {x}", "पिछली बार: {x}"),
    scores: T("Scores", "स्कोर"), addS: T("Add a score", "स्कोर जोड़ें"), scale: T("Scale", "स्केल"), total: T("Total", "कुल"), openS: T("Open the scale", "स्केल खोलें"), badS: T("That is above the most this scale can give ({n}).", "यह इस स्केल के अधिकतम ({n}) से ज़्यादा है।"), sfx: T("Side effects today", "आज के दुष्प्रभाव"), note: T("Copy a follow-up note", "फ़ॉलो-अप नोट कॉपी करें"), del: T("Remove this patient", "यह मरीज़ हटाएँ"), rm: T("Remove", "हटाएँ"), saved: T("Saved", "सहेजा गया"), tests: T("Tasks done", "किए गए टास्क"), look: T("See schedule and advice", "समय-सारणी और सलाह देखें")
  };
  Object.keys(STR).forEach(function (k) { P.STR["c_" + k] = STR[k]; });
  function S(k, v) { return s("c_" + k, v); }
  function H(k, v) { return esc(S(k, v)); }
  var KIND = { clozapine: "Clozapine", lithium: "Lithium", valproate: "Valproate", depot: "Depot injection", metabolic: "Antipsychotic: metabolic checks" };
  var WHAT = { anc: "Neutrophil count", level: "Lithium level", renal: "Kidney and thyroid tests", vpa: "Blood count, liver tests, weight", depot: "Injection", metab: "Weight, waist, BP, glucose, lipids" };

  function save() { if (L.error) { I.toast(S("bad")); return Promise.resolve(false); } return P.clinic.write(L.list).then(function (ok) { if (!ok) I.toast(s("noSave")); remind(); return ok; }); }
  function read() { return P.clinic.read().then(function (r) { L.list = r.list; L.error = !!r.error; L.ready = true; L.who = P.clinic.who(); }); }
  function dues(p, t) { var o = []; (p.meds || []).forEach(function (m, i) { C.due(m, t).forEach(function (x) { x.m = m; x.i = i; o.push(x); }); }); return o.sort(function (a, b) { return a.day - b.day; }); }
  function today() { return C.dayNum(P.todayStr()); }
  // One morning reminder on the next day that something is due (9 am), without saying who.
  function remind() {
    var t = today(), next = null; P.unnotify(7199999);
    L.list.forEach(function (p) { dues(p, t).forEach(function (x) { if (x.day > t && (next == null || x.day < next)) next = x.day; }); });
    if (next != null) { var d = C.dayStr(next).split("-"); P.notify(7199999, new Date(+d[0], +d[1] - 1, +d[2], 9, 0).getTime(), "Clinic list", "A blood test or injection on your list is due today. Open Psychē."); }
  }
  function dueTxt(x) { return x.late > 0 ? S("lateBy", { n: x.late }) : x.late === 0 ? S("today") : S("due", { d: P.dayTxt(x.day) }); }

  function render(focusSel) { if (!L.ready || L.who !== P.clinic.who()) read().then(function () { if (host.isOpen() && st.view === "hub" && st.prefs.tab === "clinic") render(focusSel); }); P.home("clinic", STR.sub, "clinic.json", function (d) { dat = d; return body(); }, focusSel); }
  function body() {
    var t = today(), l = L.list.map(function (p) { return { p: p, d: dues(p, t) }; }).sort(function (a, b) { return (a.d[0] ? a.d[0].day : 1e9) - (b.d[0] ? b.d[0].day : 1e9); });
    return '<h2 class="sp-h2">' + H("mine") + "</h2>" + (L.error ? '<div class="psy-warn" role="alert"><p>' + H("bad") + "</p>" + P.btn("cwipe", STR.wipe) + "</div>" : "") +
      (l.length ? '<ul class="psy-clks">' + l.map(function (x) { var n = x.d[0], late = n && n.late >= 0; return '<li><button type="button" class="psy-clk' + (late ? " late" : "") + '" data-act="cpt" data-t="' + esc(x.p.id) + '"><span class="psy-clk-b"><b>' + esc(x.p.label) + "</b><span>" + en((x.p.meds || []).map(function (m) { return m.kind === "depot" ? dat.depot.drugs[m.drug][0] : KIND[m.kind]; }).join(", ")) + '</span></span><span class="psy-clk-t">' + (n ? "<b>" + esc(dueTxt(n)) + "</b><span>" + en(WHAT[n.what]) + "</span>" : "") + "</span></button></li>"; }).join("") + "</ul>" : L.error ? "" : '<p class="sp-mut">' + H("none") + "</p>") +
      (L.error ? "" : P.btn("cadd", STR.add, { icon: "plus", kind: l.length ? "sec" : "pri" })) + '<p class="sp-small">' + H("keep") + '</p><h2 class="sp-h2">' + H("tools") + '</h2><ul class="sp-rows">' +
      [["clozapine", "droplet", "clz"], ["missed", "clock", "miss"], ["lithium", "flask", "li"], ["late", "syringe", "late"], ["switch", "refresh", "sw"], ["phone", "note", "ph"]].map(function (x) { return I.row("ctool", ' data-t="' + x[0] + '"', I.tile(x[1]), H(x[2]), H(x[2] + "L"), ""); }).join("") + '</ul><p class="sp-note">' + P.h("unit") + "</p>";
  }
  function toClinic(sel) { P.toHub("clinic", sel); }
  A.cwipe = function (b) { if (b.getAttribute("data-s") !== "1") { b.setAttribute("data-s", "1"); b.textContent = S("sure"); return; } P.clinic.wipe(); L = { list: [], error: false, ready: true, who: P.clinic.who() }; I.renderHub(); };

  /* ---------- quick answers ---------- */
  function answer(x) { return x ? '<div class="psy-ans is-' + x[0] + '"><b>' + en(x[1]) + "</b><p>" + en(x[2]) + "</p></div>" : ""; }
  function facts(rows) { return '<dl class="psy-facts">' + rows.map(function (r) { return "<div><dt>" + en(r[0]) + "</dt><dd>" + en(r[1]) + "</dd></div>"; }).join("") + "</dl>"; }
  function region() { return st.prefs.clz && dat.clz.regions[st.prefs.clz] ? st.prefs.clz : "india"; }
  function regions(r) { return '<h3 class="psy-q">' + H("region") + "</h3>" + P.seg("creg", Object.keys(dat.clz.regions).map(function (k) { return [k, dat.clz.regions[k].t]; }), r, S("region")); }
  function live(id, fn) { var e = D.getElementById(id), o = D.getElementById("cAns"); if (!e || !o) return; function go() { o.innerHTML = fn(e.value.trim()); } e.addEventListener("input", go); go(); }
  var F = {}, ben = false;
  F.clozapine = function (back, f) {
    var r = region(), R = dat.clz.regions[r];
    P.screen({ view: "psy-clz", keep: true, title: S("clz"), again: function (g) { F.clozapine(back, g); }, back: back, focus: f, html: regions(r) + P.field("cAnc", STR.anc, { mode: "numeric", ph: STR.ancPh, value: F._anc }) + '<p class="sp-small">' + H("units") + "</p>" + (r === "uk" || r === "india" ? "" : '<div class="psy-chips">' + P.chip("cben", "1", en(dat.clz.ben), ben) + "</div>") + '<div id="cAns" aria-live="polite"></div>' +
      '<h2 class="sp-h2">' + H("sched") + "</h2>" + facts(R.rows) + '<p class="sp-small">' + en(R.note) + "</p>" + P.plain(dat.clz.watch) + P.links([["clinic", "missed", "Missed clozapine doses"], ["call", "clozapine", "On clozapine and unwell"]]) + P.refList(dat.refs, R.refs.concat(dat.clz.watchRefs)) });
    live("cAnc", function (v) { F._anc = v; if (!v) return ""; if (+v > 0 && +v < 30) return answer(["care", S("unitQ", { n: Math.round(v * 1000) }), ""]); var b = C.clzAnc(r, v, ben && r !== "uk" && r !== "india"); return b ? answer(dat.clz.bands[b]) : ""; });
    A.creg = function (b) { I.setPref("clz", b.getAttribute("data-v")); if (st.again) st.again('[data-act=creg][data-v="' + b.getAttribute("data-v") + '"]'); };
    A.cben = function () { ben = !ben; F.clozapine(back, "[data-act=cben]"); };
  };
  F.missed = function (back, f) {
    var r = region();
    P.screen({ view: "psy-miss", keep: true, title: S("miss"), again: function (g) { F.missed(back, g); }, back: back, focus: f, html: regions(r) + P.field("cHr", STR.hours, { mode: "numeric" }) + '<div id="cAns" aria-live="polite"></div><p class="psy-say">' + en(dat.clz.gap) + "</p>" + P.refList(dat.refs, ["ukclz", "emaclz", "usclz"]) });
    live("cHr", function (v) { var m = v && C.clzMissed(r, v); return m ? answer(dat.clz.missed[m]) : ""; });
    A.creg = function (b) { I.setPref("clz", b.getAttribute("data-v")); F.missed(back, '[data-act=creg][data-v="' + b.getAttribute("data-v") + '"]'); };
  };
  var old = false;
  F.lithium = function (back, f) {
    P.screen({ view: "psy-li", keep: true, title: S("li"), again: function (g) { F.lithium(back, g); }, back: back, focus: f, html: P.field("cLi", STR.level, { mode: "decimal", value: F._li }) + '<div class="psy-chips">' + P.chip("cold", "1", H("older"), old) + '</div><div id="cAns" aria-live="polite"></div>' + facts(dat.li.facts) + P.links([["call", "lithium", "On lithium and vomiting or shaky"]]) + P.refList(dat.refs, dat.li.refs) });
    live("cLi", function (v) { F._li = v; var b = v && C.liLevel(v, old); return b ? answer(dat.li.bands[b]) : ""; });
    A.cold = function () { old = !old; F.lithium(back, "[data-act=cold]"); };
  };
  F.late = function (back) {
    P.screen({ view: "psy-late", fresh: true, title: S("late"), again: function () { F.late(back); }, back: back, html: '<h2 class="sp-h2">' + en("Paliperidone palmitate, monthly") + "</h2>" + P.field("cDy", STR.days, { mode: "numeric" }) + '<div id="cAns" aria-live="polite"></div><p class="sp-small">' + en(dat.depot.paliNote) + '</p><h2 class="sp-h2">' + en("Aripiprazole, monthly") + "</h2>" + facts(dat.depot.ari) + '<h2 class="sp-h2">' + en("Usual gap between injections") + "</h2>" + facts(Object.keys(dat.depot.drugs).map(function (k) { return dat.depot.drugs[k]; })) + P.refList(dat.refs, ["pali", "ari", "ips25", "olzp", "ris", "halo", "flu"]) });
    live("cDy", function (v) { var m = v && C.paliLate(v); return m ? answer(dat.depot.pali[m]) : ""; });
  };
  var sw = { k: "ad", a: "", b: "" };
  F["switch"] = function (back, f) {
    var X = dat.sw[sw.k], r = sw.a && sw.b ? (sw.k === "ad" ? C.adSwitch : C.apSwitch)(sw.a, sw.b) : null;
    function pick(act, cur) { return '<div class="psy-chips">' + X.classes.map(function (c) { return P.chip(act, c[0], en(c[1]), cur === c[0]); }).join("") + "</div>"; }
    P.screen({ view: "psy-sw", keep: true, title: S("sw"), again: function (g) { F["switch"](back, g); }, back: back, focus: f, html: P.seg("cswk", [["ad", S("ad")], ["ap", S("ap")]], sw.k, S("sw")) + '<h3 class="psy-q">' + H("from") + "</h3>" + pick("cswa", sw.a) + '<h3 class="psy-q">' + H("to") + "</h3>" + pick("cswb", sw.b) +
      '<div aria-live="polite">' + (r ? answer(X.out[r]) + '<h2 class="sp-h2">' + H("always") + "</h2>" + P.plain(X.always) : "") + "</div>" + P.refList(dat.refs, X.refs) });
    A.cswk = function (b) { sw = { k: b.getAttribute("data-v"), a: "", b: "" }; F["switch"](back, '[data-act=cswk][data-v="' + sw.k + '"]'); };
    A.cswa = function (b) { sw.a = b.getAttribute("data-v"); F["switch"](back, '[data-act=cswa][data-v="' + sw.a + '"]'); }; A.cswb = function (b) { sw.b = b.getAttribute("data-v"); F["switch"](back, '[data-act=cswb][data-v="' + sw.b + '"]'); };
  };
  var ph = {};
  F.phone = function (back) {
    var X = dat.phone; function keep() { X.fields.forEach(function (x) { if (D.getElementById("ph-" + x[0])) ph[x[0]] = P.val("ph-" + x[0]); }); }
    P.screen({ view: "psy-ph", keep: true, title: S("ph"), sub: S("phL"), again: function () { keep(); F.phone(back); }, back: function () { ph = {}; back(); }, html: X.fields.map(function (x) { return '<div class="psy-f"><label for="ph-' + x[0] + '">' + en(x[1]) + '</label><textarea id="ph-' + x[0] + '" rows="2">' + esc(ph[x[0]] || "") + "</textarea></div>"; }).join("") + '<div class="psy-two">' + P.btn("cphc", "copy", { icon: "copy", kind: "pri" }) + P.btn("cphs", "share", { icon: "share" }) + "</div>" });
    function text() { keep(); var n = Date.now(); return "Telephone advice, psychiatry\n" + P.dmy(n) + ", " + P.clock(n) + "\n\n" + X.fields.filter(function (x) { return ph[x[0]]; }).map(function (x) { return x[1].split(":")[0].split(",")[0] + ": " + ph[x[0]]; }).join("\n") + "\n\n" + X.foot; }
    A.cphc = function () { P.copy(text()); }; A.cphs = function () { P.share("Telephone advice", text()); };
  };
  A.ctool = function (b) { var t = b.getAttribute("data-t"); F[t](function () { toClinic('[data-act=ctool][data-t="' + t + '"]'); }); };
  P.go.clinic = function (t) { var a = st.again, back = function () { if (a) a(); else toClinic(); }; P.load("clinic.json").then(function (d) { dat = d; if (F[t]) F[t](back); }, function () { I.toast(s("err")); }); };

  /* ---------- patients ---------- */
  function find(id) { return L.list.filter(function (p) { return p.id === id; })[0]; }
  function medForm(p, m) {
    m = m || { kind: "clozapine", region: region(), start: "", last: "" }; var isNew = !p;
    function hold() { if (D.getElementById("cLab")) p_.label = P.val("cLab"); m.start = P.val("cSt"); m.last = P.val("cLa"); if (D.getElementById("cLr")) m.lastRenal = P.val("cLr"); if (D.getElementById("cEv")) m.every = P.val("cEv"); }
    var p_ = p || { id: "p" + Date.now(), label: "", meds: [], scores: [] };
    (function draw(f) {
      var dep = m.kind === "depot"; if (dep && !m.drug) m.drug = "haloperidol";
      P.screen({ view: "psy-med", keep: true, noNote: true, title: S(isNew ? "add" : "addMed"), again: function (g) { hold(); draw(g); }, back: function () { if (isNew) toClinic("[data-act=cadd]"); else patient(p.id); }, focus: typeof f === "string" ? f : isNew ? "#cLab" : null, html:
        (isNew ? P.field("cLab", STR.lab, { value: p_.label, max: 16, ph: STR.labPh }) : "") + '<h3 class="psy-q">' + H("med") + '</h3><div class="psy-chips">' + Object.keys(KIND).map(function (k) { return P.chip("cmk", k, en(KIND[k]), m.kind === k); }).join("") + "</div>" +
        (m.kind === "clozapine" ? regions(m.region || "india") : "") + (dep ? '<h3 class="psy-q">' + H("drug") + '</h3><div class="psy-chips">' + Object.keys(dat.depot.drugs).map(function (k) { return P.chip("cmd", k, en(dat.depot.drugs[k][0]), m.drug === k); }).join("") + "</div>" + P.field("cEv", STR.every, { mode: "numeric", value: m.every || C.DEPOT[m.drug][1] }) : "") +
        P.field("cSt", STR.start, { type: "date", value: m.start }) + P.field("cLa", STR.last, { type: "date", value: m.last }) + (m.kind === "lithium" ? P.field("cLr", STR.lastR, { type: "date", value: m.lastRenal }) : "") + P.btn("cmsave", STR.save, { kind: "pri" }) + '<p class="sp-small">' + H("keep") + "</p>" });
      A.cmk = function (b) { hold(); m.kind = b.getAttribute("data-v"); m.every = ""; draw('[data-act=cmk][data-v="' + m.kind + '"]'); };
      A.creg = function (b) { hold(); m.region = b.getAttribute("data-v"); draw('[data-act=creg][data-v="' + m.region + '"]'); };
      A.cmd = function (b) { hold(); m.drug = b.getAttribute("data-v"); m.every = ""; draw('[data-act=cmd][data-v="' + m.drug + '"]'); };
      A.cmsave = function () {
        hold(); var t = today(), a = C.dayNum(m.start), z = m.last ? C.dayNum(m.last) : null;
        if (!p_.label) { I.toast(S("need")); return D.getElementById("cLab").focus(); }
        if (a == null || a > t || (m.last && (z == null || z > t || z < a))) { I.toast(S("needD")); return D.getElementById("cSt").focus(); }
        if (dep) { var r = C.DEPOT[m.drug]; m.every = Math.max(7, Math.min(90, Math.round(+m.every) || r[1])); }
        p_.meds.push(m); if (isNew) L.list.push(p_); save().then(function (ok) { if (ok) { I.haptic("success"); patient(p_.id); } else { p_.meds.pop(); if (isNew) L.list.pop(); } });
      };
    })();
  }
  A.cadd = function () { medForm(null); };
  A.cpt = function (b) { patient(b.getAttribute("data-t")); };
  // A plain line through the scores, first to last; the numbers are written beside it.
  function trend(v, max) { if (v.length < 2) return ""; var w = 260, hh = 56; var pts = v.map(function (x, i) { return [6 + i * (w - 12) / (v.length - 1), hh - 6 - x / max * (hh - 12)]; }); return '<svg class="psy-trend" viewBox="0 0 ' + w + " " + hh + '" role="img" aria-label="' + esc(v.join(", ")) + '"><polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + '"/>' + pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5"/>'; }).join("") + "</svg>"; }
  var fx = {}, scl = "phq9";
  function patient(id, f) {
    var p = find(id); if (!p) return toClinic(); var t = today(), by = {};
    (p.scores || []).forEach(function (x) { (by[x.k] = by[x.k] || []).push(x); });
    P.screen({ view: "psy-pt", keep: true, title: p.label, sub: S("sub"), again: function (g) { patient(id, g); }, back: function () { fx = {}; toClinic('[data-act=cpt][data-t="' + id + '"]'); }, focus: f, html:
      p.meds.map(function (m, i) { var ds = C.due(m, t); return '<div class="psy-card"><div class="psy-inj-h"><b>' + en(m.kind === "depot" ? dat.depot.drugs[m.drug][0] : KIND[m.kind]) + "</b>" + (m.kind === "clozapine" ? '<span class="psy-tag">' + en(dat.clz.regions[m.region || "india"].t) + "</span>" : "") + '</div><ul class="psy-log">' + ds.map(function (x) { return '<li class="' + (x.late >= 0 ? "now" : "") + '"><b>' + en(WHAT[x.what]) + "</b><span>" + esc(dueTxt(x)) + "</span></li>"; }).join("") + '</ul><div class="psy-two">' + ds.map(function (x) { return P.btn("cdone", ds.length > 1 ? (P.hi() ? S("done") + ": " : S("done") + ": ") + WHAT[x.what] : STR.done, { t: i, v: x.what, icon: "check", kind: x.late >= 0 ? "pri" : "sec" }); }).join("") + "</div>" + P.links([["clinic", m.kind === "clozapine" ? "clozapine" : m.kind === "lithium" ? "lithium" : m.kind === "depot" ? "late" : "facts-" + m.kind, S("look")]]) + '<button type="button" class="sp-link" data-act="crm" data-t="' + i + '">' + H("rm") + "</button></div>"; }).join("") + P.btn("cmore", STR.addMed, { icon: "plus" }) +
      '<h2 class="sp-h2">' + H("scores") + "</h2>" + Object.keys(by).map(function (k) { var z = dat.scales.filter(function (q) { return q[0] === k; })[0], v = by[k]; return '<div class="psy-score"><b>' + esc(z[1]) + "</b>" + trend(v.map(function (x) { return x.v; }), z[2]) + "<span>" + v.slice(-4).map(function (x) { return x.v + " (" + P.dayTxt(C.dayNum(x.d)).replace(/ \d{4}$/, "") + ")"; }).join(", ") + "</span></div>"; }).join("") +
      '<div class="psy-chips">' + dat.scales.map(function (q) { return P.chip("cscl", q[0], esc(q[1]), scl === q[0]); }).join("") + '</div><div class="psy-two">' + P.field("cTot", STR.total, { mode: "numeric" }) + P.btn("cscore", STR.addS, { icon: "plus" }) + "</div>" + P.links([["calc", scl, S("openS")]]) +
      ((p.tests || []).length ? '<h2 class="sp-h2">' + H("tests") + '</h2><ul class="psy-log">' + p.tests.map(function (x, i) { var was = p.tests.slice(0, i).filter(function (y) { return y.id === x.id && y.name === x.name; }).pop(); return { x: x, was: was }; }).reverse().map(function (z) { var x = z.x; return "<li><b>" + en(x.name) + "</b><span>" + en(x.text) + (z.was ? ". " + H("before", { x: z.was.main + ", " + P.dayTxt(C.dayNum(z.was.d)) }) : "") + ", " + P.dayTxt(C.dayNum(x.d)) + "</span></li>"; }).join("") + "</ul>" : "") +
      '<h2 class="sp-h2">' + H("sfx") + '</h2><div class="psy-chips">' + dat.sfx.map(function (x, i) { return P.chip("cfx", i, en(x), fx[i]); }).join("") + "</div>" + P.btn("cnote", STR.note, { icon: "copy", kind: "pri" }) + '<p class="sp-small">' + H("keep") + "</p>" + P.btn("cdel", STR.del) });
    A.cdone = function (b) { var m = p.meds[+b.getAttribute("data-t")], w = b.getAttribute("data-v"), d = P.todayStr(); if (w === "renal") m.lastRenal = d; else { m.last = d; if (w === "level") m.changed = ""; } save().then(function (ok) { if (ok) I.haptic("success"); patient(id); }); };
    A.crm = function (b) { if (b.getAttribute("data-s") !== "1") { b.setAttribute("data-s", "1"); b.textContent = S("sure"); return; } p.meds.splice(+b.getAttribute("data-t"), 1); save().then(function () { patient(id); }); };
    A.cmore = function () { medForm(p); };
    A.cscl = function (b) { scl = b.getAttribute("data-v"); patient(id, '[data-act=cscl][data-v="' + scl + '"]'); };
    A.cscore = function () { var z = dat.scales.filter(function (q) { return q[0] === scl; })[0], v = P.val("cTot"); if (v === "" || !(+v >= 0) || Math.floor(+v) !== +v) return D.getElementById("cTot").focus(); if (+v > z[2]) return I.toast(S("badS", { n: z[2] })); p.scores = p.scores || []; p.scores.push({ k: scl, v: +v, d: P.todayStr() }); save().then(function () { patient(id, "[data-act=cscore]"); }); };
    A.cfx = function (b) { var k = b.getAttribute("data-v"); fx[k] = !fx[k]; patient(id, '[data-act=cfx][data-v="' + k + '"]'); };
    A.cnote = function () {
      var o = ["Psychiatry follow-up, " + p.label, P.dmy(Date.now()), ""]; if (p.meds.length) o.push("Medicines watched: " + p.meds.map(function (m) { return m.kind === "depot" ? dat.depot.drugs[m.drug][0] + ", every " + m.every + " days" : KIND[m.kind]; }).join("; "));
      Object.keys(by).forEach(function (k) { var z = dat.scales.filter(function (q) { return q[0] === k; })[0]; o.push(z[1] + ": " + by[k].map(function (x) { return x.v; }).join(", then ")); });
      var e = dat.sfx.filter(function (x, i) { return fx[i]; }); o.push("Side effects: " + (e.length ? e.join(", ").toLowerCase() : "none asked or reported")); dues(p, t).forEach(function (x) { o.push(WHAT[x.what] + ": " + (x.late > 0 ? "overdue since " : "due ") + P.dayTxt(x.day)); }); P.copy(o.join("\n"));
    };
    A.cdel = function (b) { if (b.getAttribute("data-s") !== "1") { b.setAttribute("data-s", "1"); b.textContent = S("sure"); return; } L.list = L.list.filter(function (x) { return x.id !== id; }); save().then(function () { toClinic(); }); };
  }
  function factsScreen(k, t) { return function (back) { P.screen({ view: "psy-fact", fresh: true, title: t, again: function () { F["facts-" + k](back); }, back: back, html: facts(dat[k === "valproate" ? "vpa" : "metab"].facts) + P.refList(dat.refs, dat[k === "valproate" ? "vpa" : "metab"].refs) }); }; }
  F["facts-valproate"] = factsScreen("valproate", "Valproate"); F["facts-metabolic"] = factsScreen("metabolic", "Metabolic checks");
  // A finished task can be kept with a patient (psyche-tasks.js): {id, name, d, main, unit, text}.
  host._clinic = { state: function () { return L; }, dues: dues, list: function () { return (L.ready && L.who === P.clinic.who() ? Promise.resolve() : read()).then(function () { return L.error ? [] : L.list; }); },
    addTest: function (pid, rec) { var p = find(pid); if (!p) return Promise.resolve(false); (p.tests = p.tests || []).push(rec); return save(); } };
  host.registerHome({ id: "clinic", icon: "steth", title: STR.tab, line: STR.line, render: render });
})(typeof window !== "undefined" ? window : this);
