/* Psychē On duty: the violent patient flow, the observation clock, the Mental Healthcare Act guide with dated deadlines,
   ward-call cards and a safety plan. ES5. Data: psyche/duty.json, rules: psyche-core.js.
   Clocks and Act dates stay on this phone under a bed number or initials, are never synced, and clear themselves: a clock
   48 hours after its last entry, an Act record 7 days after its last deadline. */
(function (G) {
  "use strict";
  var host = G.PSYCHE, P = host && host._p, C = G.PSYCHE_CORE;
  if (!P || !C) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, D = G.document, esc = I.esc, ico = I.ico, T = P.T, s = P.s, h = P.h, en = P.en;
  var KC = "smd_psyche_clocks", KL = "smd_psyche_act", dat = null, tick = 0, lastBuzz = {};
  var STR = {
    tab: T("Duty", "ड्यूटी"), line: T("Agitation, the Act and ward calls", "उत्तेजना, कानून और वार्ड कॉल"), sub: T("Psychiatry on call", "ऑन-कॉल मनोचिकित्सा"),
    agit: T("Violent or agitated patient", "हिंसक या उत्तेजित मरीज़"), agitL: T("Safety, words, tablet, injection, clock", "सुरक्षा, बातचीत, गोली, इंजेक्शन, घड़ी"),
    clocks: T("Being watched now", "अभी निगरानी में"), due: T("Check due", "जाँच का समय"), late: T("Late by {t}", "{t} की देरी"), next: T("Next check in {t}", "अगली जाँच {t} में"), start: T("Start a clock", "घड़ी शुरू करें"), startL: T("After any injection or restraint", "इंजेक्शन या रोक के बाद"),
    act: T("Mental Healthcare Act", "मानसिक स्वास्थ्य देखरेख अधिनियम"), actL: T("Section, form and dated deadlines", "धारा, फ़ॉर्म और तारीख वाली समय-सीमा"), actHide: T("Hide the Act (outside India)", "कानून छिपाएँ (भारत के बाहर)"), actShow: T("Show India's Mental Healthcare Act", "भारत का मानसिक स्वास्थ्य अधिनियम दिखाएँ"),
    calls: T("Ward calls", "वार्ड कॉल"), search: T("Search calls and scales", "कॉल और स्केल खोजें"), none: T("Nothing matches. Try another word.", "कुछ नहीं मिला। दूसरा शब्द आज़माएँ।"), more: T("Protocols and scores", "प्रोटोकॉल और स्कोर"),
    s1: T("1. Make it safe", "1. जगह सुरक्षित करें"), s2: T("2. Rule out a medical cause", "2. शारीरिक कारण देखें"), s3: T("3. Talk", "3. बात करें"), s4: T("4. Offer a tablet", "4. गोली दें"), s5: T("5. Injection", "5. इंजेक्शन"), s6: T("6. Then watch", "6. फिर निगरानी"),
    tap: T("Tap all that apply. The choices change.", "जो लागू हो उसे छुएँ। विकल्प बदलेंगे।"), first: T("Fits best", "सबसे उपयुक्त"), alt: T("Another option", "दूसरा विकल्प"), care: T("With care", "सावधानी से"), no: T("Not for this patient", "इस मरीज़ के लिए नहीं"), low: T("Low dose", "कम खुराक"), gave: T("Given now", "अभी दिया"), delStop: T("Possible delirium: look for the cause first. A small dose of haloperidol by mouth is the usual medicine, and only for danger or severe distress. The injections below are written for violence in mental illness.", "Delirium हो सकता है: पहले कारण खोजें। आम दवा मुँह से haloperidol की छोटी खुराक है, और केवल ख़तरे या गहरी तकलीफ़ में। नीचे के इंजेक्शन मानसिक बीमारी में हिंसा के लिए हैं।"), nmsStop: T("Fever with stiffness: stop and open the NMS card.", "बुखार और अकड़न: रुकें और NMS कार्ड खोलें।"),
    bed: T("Bed number or initials", "बेड नंबर या आद्याक्षर"), bedPh: T("Never a name", "नाम कभी नहीं"), what: T("What was given", "क्या दिया गया"), why15: T("Any of these? Then every 15 minutes", "इनमें से कुछ? तो हर 15 मिनट पर"), run: T("Start the clock", "घड़ी शुरू करें"), needBed: T("Enter a bed number or initials.", "बेड नंबर या आद्याक्षर दर्ज करें।"),
    every: T("Every {n} minutes", "हर {n} मिनट"), save: T("Save this check", "यह जाँच सहेजें"), checks: T("Checks", "जाँचें"), noChecks: T("No check yet.", "अभी कोई जाँच नहीं।"), bad: T("Look at the highlighted numbers again.", "रंगे हुए नंबर फिर देखें।"), stop: T("Stop this clock", "यह घड़ी रोकें"), stopQ: T("Tap again to stop it", "रोकने के लिए फिर छुएँ"), stopped: T("Clock stopped", "घड़ी रुकी"),
    see: T("Go to the patient now", "अभी मरीज़ के पास जाएँ"), awake: T("Awake", "जागा हुआ"), sleepy: T("Sleepy, wakes to voice", "नींद में, आवाज़ पर जागता है"), hard: T("Hard to wake", "मुश्किल से जागता है"), restr: T("Restraint", "रोक"), restrOn: T("Restraint started", "रोक शुरू"), restrOff: T("Restraint ended", "रोक ख़त्म"), method: T("Method and reason", "तरीका और कारण"), by: T("Authorised by", "किसने अनुमति दी"),
    keep: T("On this phone only, never synced. Clears itself 48 hours after the last entry.", "केवल इस फ़ोन पर, कभी सिंक नहीं। आख़िरी प्रविष्टि के 48 घंटे बाद अपने आप हट जाता है।"), alarm: T("The phone will remind you if you allow notifications. Keep your unit's own chart as well.", "नोटिफ़िकेशन की अनुमति हो तो फ़ोन याद दिलाएगा। अपनी यूनिट का चार्ट भी भरें।"), second: T("Another dose", "एक और खुराक"), secondQ: T("Dose given now", "खुराक अभी दी"),
    guide: T("Which section fits?", "कौन सी धारा लागू है?"), where: T("Where are you?", "आप कहाँ हैं?"), mhe: T("Mental health establishment", "मानसिक स्वास्थ्य संस्थान"), other: T("Emergency or general ward, not registered under the Act", "इमरजेंसी या सामान्य वार्ड, जो इस कानून में पंजीकृत नहीं"), age: T("Age", "उम्र"), adult: T("18 or over", "18 या अधिक"), minor: T("Under 18", "18 से कम"),
    canQ: T("Can they decide about admission?", "क्या वे भर्ती का फ़ैसला कर सकते हैं?"), yes: T("Yes", "हाँ"), noo: T("No", "नहीं"), unsure: T("Not assessed", "जाँचा नहीं"), wantQ: T("Do they want admission?", "क्या वे भर्ती चाहते हैं?"), needQ: T("Danger to self or others, or cannot care for themselves?", "ख़ुद या दूसरों को ख़तरा, या अपनी देखभाल नहीं कर सकते?"), backQ: T("Discharged from section 89 in the last 7 days?", "पिछले 7 दिन में धारा 89 से छुट्टी?"), longQ: T("Already 30 days under section 89?", "धारा 89 में 30 दिन पूरे?"),
    form: T("Form", "फ़ॉर्म"), track: T("Date the deadlines", "समय-सीमा की तारीख निकालें"), at: T("Admission or treatment began", "भर्ती या इलाज शुरू"), woman: T("Woman", "महिला"), man: T("Man", "पुरुष"), otherSex: T("Other", "अन्य"), gender: T("Patient", "मरीज़"), keepD: T("Keep these dates", "ये तारीखें रखें"), tracked: T("Dates being kept", "रखी गई तारीखें"), del: T("Remove", "हटाएँ"), passed: T("passed", "बीत गई"), kept: T("Dates kept", "तारीखें रखी गईं"), capT: T("The three capacity questions", "क्षमता के तीन सवाल"),
    legal: T("A guide, not legal advice. Check the Act and your State's rules.", "यह मार्गदर्शिका है, कानूनी सलाह नहीं। कानून और राज्य के नियम देखें।"), ask: T("Ask on the phone", "फ़ोन पर पूछें"), do: T("Do", "करें"), avoid: T("Avoid", "न करें"), open: T("Open", "खोलें"),
    safety: T("Safety plan", "सुरक्षा योजना"), safetyL: T("Six steps to write with the patient", "मरीज़ के साथ लिखने के छह कदम"), lor: T("Lorazepam challenge", "लोराज़ेपाम चैलेंज"), lorL: T("Signs before and after, timed", "पहले और बाद के संकेत, समय के साथ"), before: T("Before", "पहले"), after: T("After", "बाद में"), given: T("Dose given now", "खुराक अभी दी"), result: T("Signs before {a}, now {b}", "पहले {a} संकेत, अब {b}")
  };
  Object.keys(STR).forEach(function (k) { P.STR["d_" + k] = STR[k]; });
  function S(k, v) { return s("d_" + k, v); }
  function H(k, v) { return esc(S(k, v)); }

  /* ---------- kept on this phone ---------- */
  function clocks() {
    var now = Date.now(), l = P.lsGet(KC, []); if (!Array.isArray(l)) l = [];
    var k = l.filter(function (c) { return c && c.id && c.start && now - Math.max(c.start, (c.checks || []).length ? c.checks[c.checks.length - 1].t : 0) < 48 * C.HOUR; });
    if (k.length !== l.length) P.lsSet(KC, k); return k;
  }
  function saveClock(c) { var l = clocks().filter(function (x) { return x.id !== c.id; }); l.unshift(c); return P.lsSet(KC, l.slice(0, 20)); }
  function acts() {
    var now = Date.now(), l = P.lsGet(KL, []); if (!Array.isArray(l)) l = [];
    var k = l.filter(function (a) { return a && a.dl && a.dl.length && now < a.dl[a.dl.length - 1].at + 7 * C.DAY; });
    if (k.length !== l.length) P.lsSet(KL, k); return k;
  }
  function nid(c) { var n = 0, i; for (i = 0; i < c.id.length; i++) n = (n * 31 + c.id.charCodeAt(i)) % 90000; return 7100000 + n; } // its own range of notification ids
  function plan(c) { P.unnotify(nid(c)); if (!c.stopped) P.notify(nid(c), C.nextCheck(c), "Check due", "A patient you are watching is due a check. Open Psychē."); }

  /* ---------- the tab ---------- */
  function render(focusSel) { G.clearInterval(tick); P.home("bedside", STR.sub, "duty.json", function (d) { dat = d; G.setTimeout(wire, 0); return body(d); }, focusSel); }
  function clockRow(c) {
    var x = C.clockState(c, Date.now());
    return '<li><button type="button" class="psy-clk' + (x.late ? " late" : "") + '" data-act="pclk" data-t="' + esc(c.id) + '"><span class="psy-clk-b"><b>' + esc(c.bed) + "</b><span>" + en(c.drug || "") + '</span></span><span class="psy-clk-t" data-clk="' + esc(c.id) + '">' + clkTxt(x) + "</span></button></li>";
  }
  function clkTxt(x) { return x.late ? "<b>" + H("due") + "</b><span>" + H("late", { t: C.hms(-x.left) }) + "</span>" : "<b>" + C.hms(x.left) + "</b><span>" + H("every", { n: x.every }) + "</span>"; }
  function body(d) {
    var cl = clocks(), al = acts(), showAct = st.prefs.act !== false, now = Date.now();
    var out = '<button type="button" class="psy-sos" data-act="pagit">' + ico("siren") + "<span><b>" + H("agit") + "</b><span>" + H("agitL") + "</span></span></button>";
    if (cl.length) out += '<h2 class="sp-h2">' + H("clocks") + '</h2><ul class="psy-clks">' + cl.map(clockRow).join("") + "</ul>";
    out += '<ul class="sp-rows psy-top">' + I.row("pnew", "", I.tile("clock"), H("start"), H("startL"), "") +
      (showAct ? I.row("pact", "", I.tile("scales"), H("act"), H("actL"), al.length ? al.map(function (a) { var n = a.dl.filter(function (x) { return x.at > now; })[0]; return esc(a.bed) + ": " + (n ? en(dat.actx.dl[n.k]) + ", " + esc(P.dmy(n.at)) : H("passed")); }).join("<br>") : "") : "") +
      I.row("psafe", "", I.tile("shield"), H("safety"), H("safetyL"), "") + "</ul>";
    out += '<h2 class="sp-h2">' + H("calls") + '</h2><div class="psy-find">' + ico("search") + '<input type="search" id="psyQ" autocomplete="off" aria-label="' + H("search") + '" placeholder="' + H("search") + '"></div><p class="sp-mut psy-none" id="psyNone" role="status" hidden>' + H("none") + "</p>" +
      '<ul class="psy-grid" id="psyGrid">' + d.calls.map(function (c) { return '<li data-k="' + esc((c.t + " " + c.line + " " + c.ask.join(" ") + " " + c.links.map(function (l) { return l[2]; }).join(" ")).toLowerCase()) + '"><button type="button" class="psy-call" data-act="pcall" data-t="' + esc(c.id) + '">' + ico(c.icon) + "<b>" + en(c.t) + "</b><span>" + en(c.line) + "</span></button></li>"; }).join("") + "</ul>";
    out += '<p class="sp-note">' + h("unit") + '</p><p class="sp-note"><button type="button" class="sp-link" data-act="pacthide">' + H(showAct ? "actHide" : "actShow") + "</button></p>";
    return out;
  }
  function wire() {
    P.on("psyQ", "input", function () {
      var q = P.val("psyQ").toLowerCase().split(/\s+/).filter(Boolean), any = false;
      Array.prototype.forEach.call(D.querySelectorAll("#psyGrid > li"), function (li) { var k = li.getAttribute("data-k"), ok = q.every(function (w) { return k.indexOf(w) >= 0; }); li.hidden = !ok; if (ok) any = true; });
      D.getElementById("psyNone").hidden = any;
    });
    beat();
  }
  // One heartbeat for every clock on screen; it buzzes once a minute while a check is late.
  function beat() {
    G.clearInterval(tick);
    if (!clocks().length) return;
    tick = G.setInterval(function () {
      if (!host.isOpen()) return G.clearInterval(tick);
      var now = Date.now(), els = I.root().querySelectorAll("[data-clk]");
      clocks().forEach(function (c) {
        var x = C.clockState(c, now), i;
        for (i = 0; i < els.length; i++) if (els[i].getAttribute("data-clk") === c.id) { els[i].innerHTML = clkTxt(x); var p = els[i].closest(".psy-clk,.psy-big"); if (p) p.classList.toggle("late", x.late); }
        if (x.late && now - (lastBuzz[c.id] || 0) > 60000) { lastBuzz[c.id] = now; I.haptic("warning"); }
      });
    }, 1000);
  }
  A.pacthide = function () { I.setPref("act", st.prefs.act === false); I.renderHub("[data-act=pacthide]"); };
  function toDuty(sel) { P.toHub("bedside", sel); }

  /* ---------- the violent patient ---------- */
  var FLAGS = [["naive", "No history, or never had an antipsychotic"], ["heart", "Heart disease, long QTc or no ECG"], ["drink", "Alcohol, opioid or sedative on board"], ["withdraw", "Alcohol or benzodiazepine withdrawal"], ["delirium", "Confused: possible delirium"], ["old", "65 or over, or frail"],
    ["lewy", "Parkinson's or Lewy body disease"], ["breath", "Poor breathing or low oxygen"], ["nms", "Fever with stiffness, or past NMS"], ["olz", "Olanzapine injection in the last hour"], ["bzd", "Benzodiazepine injection in the last hour"], ["preg", "Pregnant"]];
  var ctx = {}, med = {};
  function injHtml(a) {
    var r = C.rapid(ctx), w = { first: 0, ok: 1, alt: 2, care: 3, no: 4 };
    r.sort(function (x, y) { return (x.first ? 0 : w[x.state]) - (y.first ? 0 : w[y.state]); });
    return (ctx.nms ? '<div class="psy-warn" role="alert"><p>' + H("nmsStop") + "</p>" + P.links([["call", "nms", "Fever and stiffness"]]) + "</div>" : "") + (ctx.delirium && !ctx.withdraw ? '<div class="psy-warn" role="alert"><p>' + H("delStop") + "</p>" + P.links([["call", "confused", "Confused and pulling lines"]]) + "</div>" : "") + '<ul class="psy-inj">' + r.map(function (x) {
      var i = a.inj[x.id], low = ctx.old && x.state !== "no", tag = x.first ? "first" : x.state === "no" ? "no" : x.state === "care" ? "care" : x.state === "alt" ? "alt" : "";
      return '<li class="is-' + (x.first ? "first" : x.state) + '"><div class="psy-inj-h"><b>' + en(i.name) + "</b>" + (tag ? '<span class="psy-tag">' + H(tag) + "</span>" : "") + "</div>" +
        (x.state === "no" ? "" : '<p class="psy-dose">' + en(low && i.old ? i.old : i.dose) + (low && i.old ? ' <span class="psy-tag">' + H("low") + "</span>" : "") + ' <span class="psy-ref">' + esc(P.shorts(dat.refs, i.refs)) + "</span></p>") +
        (x.why.length ? '<ul class="psy-dots">' + x.why.map(function (k) { return "<li>" + en(a.why[k]) + "</li>"; }).join("") + "</ul>" : "") +
        (x.state === "no" ? "" : '<p class="sp-small">' + en(i.again) + (i.ips && !low ? ". " + en(i.ips) : "") + "</p>" + P.btn("pgave", STR.gave, { t: x.id, icon: "syringe", kind: x.first ? "pri" : "sec" })) + "</li>";
    }).join("") + "</ul>";
  }
  function agitated(focus) {
    var a = dat.agitated;
    P.screen({ view: "psy-agit", keep: true, title: S("agit"), sub: S("agitL"), again: agitated, back: function () { ctx = {}; med = {}; toDuty("[data-act=pagit]"); }, focus: typeof focus === "string" ? focus : null, html:
      '<h2 class="sp-h2">' + H("s1") + "</h2>" + P.list(a.safe, dat.refs) + '<h2 class="sp-h2">' + H("s2") + '</h2><div class="psy-ticks">' + a.medical.map(function (m, i) { return '<label class="psy-tick"><input type="checkbox" data-med="' + i + '"' + (med[i] ? " checked" : "") + "><span><b>" + en(m[0]) + "</b><span>" + en(m[1]) + "</span></span></label>"; }).join("") + "</div>" +
      '<h2 class="sp-h2">' + H("s3") + "</h2>" + P.list(a.talk, dat.refs) + '<h2 class="sp-h2">' + H("s4") + '</h2><ul class="psy-inj">' + a.oral.map(function (o) { return "<li><b>" + en(o[0]) + '</b><p class="psy-dose">' + en(o[1]) + ' <span class="psy-ref">' + esc(P.shorts(dat.refs, o[2])) + '</span></p><p class="sp-small">' + en(o[3]) + "</p></li>"; }).join("") + "</ul>" +
      '<h2 class="sp-h2">' + H("s5") + '</h2><p class="sp-small">' + H("tap") + '</p><div class="psy-chips">' + FLAGS.map(function (f) { return P.chip("pflag", f[0], en(f[1]), ctx[f[0]]); }).join("") + "</div>" + injHtml(a) +
      '<h2 class="sp-h2">' + H("s6") + "</h2>" + P.list(a.after, dat.refs) + P.btn("pnew", STR.start, { icon: "clock" }) + (st.prefs.act !== false ? P.links([["act", "restraint", "Restraint under the Act (section 97)"]]) : "") + P.links([["proto", "acute-agitation", "Acute agitation protocol"]]) +
      P.refList(dat.refs, P.keysOf(a.safe).concat(P.keysOf(a.talk), a.medicalRefs, ["beta", "ips25"])) });
    Array.prototype.forEach.call(I.root().querySelectorAll("[data-med]"), function (x) { x.addEventListener("change", function () { med[x.getAttribute("data-med")] = x.checked; }); });
  }
  A.pagit = function () { agitated(); };
  A.pflag = function (b) { var k = b.getAttribute("data-v"); ctx[k] = !ctx[k]; agitated('[data-act=pflag][data-v="' + k + '"]'); };
  A.pgave = function (b) { var i = dat.agitated.inj[b.getAttribute("data-t")]; newClock({ drug: i.name + ", " + (ctx.old && i.old && /\d/.test(i.old) ? i.old : i.dose), flags: { drugs: ctx.drink, ill: ctx.delirium || ctx.breath || ctx.heart } }); };

  /* ---------- the clock ---------- */
  var WHY = [["asleep", "Asleep or sedated"], ["drugs", "Alcohol or drugs taken"], ["ill", "A physical illness"], ["overmax", "Above the usual maximum dose"], ["harmed", "Hurt during restraint"]], draft = null, obs = {};
  A.pnew = function () { newClock({ drug: "", flags: {} }); };
  function newClock(d) { draft = d; draftScreen(); }
  function draftScreen(focus) {
    function keepIt() { if (D.getElementById("psyBed")) { draft.bed = P.val("psyBed"); draft.drug = P.val("psyDrug"); } }
    P.screen({ view: "psy-new", keep: true, title: S("start"), sub: S("startL"), again: function (f) { keepIt(); draftScreen(f); }, back: function () { toDuty("[data-act=pnew]"); }, focus: focus || "#psyBed", html:
      P.field("psyBed", STR.bed, { value: draft.bed, max: 16, ph: STR.bedPh }) + P.field("psyDrug", STR.what, { value: draft.drug, max: 90 }) + '<h2 class="sp-h2">' + H("why15") + '</h2><div class="psy-chips">' + WHY.map(function (f) { return P.chip("pwhy", f[0], en(f[1]), draft.flags[f[0]]); }).join("") + "</div>" +
      '<p class="psy-say"><b>' + H("every", { n: C.every(draft.flags) }) + '</b> <span class="psy-ref">NICE NG10</span></p>' + P.btn("prun", STR.run, { kind: "pri", icon: "play" }) + '<p class="sp-small">' + H("alarm") + " " + H("keep") + "</p>" + P.refList(dat.refs, ["ng10", "news2"]) });
    A.pwhy = function (b) { keepIt(); var k = b.getAttribute("data-v"); draft.flags[k] = !draft.flags[k]; draftScreen('[data-act=pwhy][data-v="' + k + '"]'); };
    A.prun = function () { keepIt(); if (!draft.bed) { I.toast(S("needBed")); var e = D.getElementById("psyBed"); if (e) e.focus(); return; }
      var now = Date.now(), c = { id: "c" + now, bed: draft.bed, drug: draft.drug, start: now, flags: draft.flags, checks: [], log: [{ t: now, x: draft.drug || "Clock started" }] }; saveClock(c); plan(c); I.haptic("success"); obs = {}; clockScreen(c.id); };
  }
  function find(id) { return clocks().filter(function (c) { return c.id === id; })[0]; }
  A.pclk = function (b) { obs = {}; clockScreen(b.getAttribute("data-t")); };
  var LBL = { hr: ["Pulse", "/min"], sbp: ["Systolic BP", "mmHg"], rr: ["Breaths", "/min"], spo2: ["SpO2", "%"], temp: ["Temperature", "°C"] };
  function obsTxt(o) { return C.OBS.map(function (x) { return o[x[0]] == null ? "" : LBL[x[0]][0] + " " + o[x[0]] + (x[0] === "spo2" || x[0] === "temp" ? LBL[x[0]][1] : ""); }).filter(Boolean).concat(o.cons ? [o.cons] : []).join(", "); }
  function note(c) {
    var ev = c.log.map(function (l) { return [l.t, l.x]; }).concat(c.checks.map(function (k) { return [k.t, "Check: " + (obsTxt(k.o) || "seen")]; })).sort(function (a, b) { return a[0] - b[0]; });
    return "Observation record, " + c.bed + "\n" + P.dmy(c.start) + "\n" + ev.map(function (e) { return P.clock(e[0]) + "  " + e[1]; }).join("\n");
  }
  function clockScreen(id, focus) {
    var c = find(id); if (!c) return toDuty();
    var x = C.clockState(c, Date.now()), bad = obs._bad || [], last = c.checks[c.checks.length - 1], al = last ? C.alarm(last.o) : [], hard = last && last.o.cons === "Hard to wake", stopQ = false;
    P.screen({ view: "psy-clock", keep: true, title: c.bed, sub: c.drug, again: function (f) { take(); clockScreen(id, f); }, back: function () { toDuty('[data-act=pclk][data-t="' + id + '"]'); }, focus: focus, html:
      '<div class="psy-big' + (x.late ? " late" : "") + '"><span data-clk="' + esc(id) + '">' + clkTxt(x) + "</span></div>" + (al.length || hard ? '<div class="psy-warn" role="alert"><p><b>' + H("see") + ".</b> " + en(al.map(function (k) { return LBL[k][0] + " " + last.o[k]; }).concat(hard ? ["Hard to wake"] : []).join(", ")) + ' <span class="psy-ref">NEWS2</span></p>' + (al.indexOf("temp") >= 0 ? P.links([["call", "nms", "Fever and stiffness"]]) : "") + "</div>" : "") +
      '<div class="psy-obs">' + C.OBS.map(function (o) { return '<div class="psy-f' + (bad.indexOf(o[0]) >= 0 ? " bad" : "") + '"><label for="ob-' + o[0] + '">' + en(LBL[o[0]][0]) + ' <span>' + LBL[o[0]][1] + '</span></label><input id="ob-' + o[0] + '" inputmode="decimal" autocomplete="off" value="' + esc(obs[o[0]] == null ? "" : obs[o[0]]) + '"' + (bad.indexOf(o[0]) >= 0 ? ' aria-invalid="true"' : "") + "></div>"; }).join("") + "</div>" +
      '<div class="psy-chips">' + [["Awake", "awake"], ["Sleepy", "sleepy"], ["Hard to wake", "hard"]].map(function (q) { return P.chip("pcons", q[0], H(q[1]), obs.cons === q[0]); }).join("") + "</div>" + P.btn("pchk", STR.save, { kind: "pri", icon: "check" }) +
      '<div class="psy-chips psy-gap">' + WHY.map(function (f) { return P.chip("pwhy2", f[0], en(f[1]), c.flags[f[0]]); }).join("") + "</div>" +
      '<details class="psy-more"' + (c.restraint && !c.restraint.end ? " open" : "") + "><summary>" + H("restr") + "</summary>" + (c.restraint && !c.restraint.end ? "<p>" + en(c.restraint.how) + ", " + P.clock(c.restraint.at) + "</p>" + P.btn("prestr", STR.restrOff) : P.area("psyHow", STR.method, "", 2) + P.field("psyBy", STR.by, { max: 60 }) + P.btn("prestr", STR.restrOn)) + (st.prefs.act !== false ? P.links([["act", "restraint", "What section 97 asks for"]]) : "") + "</details>" +
      '<details class="psy-more"><summary>' + H("second") + "</summary>" + P.field("psyD2", STR.what, { max: 90 }) + P.btn("pdose", STR.secondQ, { icon: "syringe" }) + "</details>" +
      '<h2 class="sp-h2">' + H("checks") + "</h2>" + (c.checks.length ? '<ul class="psy-log">' + c.checks.slice().reverse().map(function (k) { return "<li><b>" + P.clock(k.t) + "</b><span>" + en(obsTxt(k.o) || "Seen") + "</span></li>"; }).join("") + "</ul>" : '<p class="sp-mut">' + H("noChecks") + "</p>") +
      '<div class="psy-two">' + P.btn("pcopyc", "copy", { icon: "copy" }) + P.btn("pstop", STR.stop) + '</div><p class="sp-small">' + H("keep") + "</p>" });
    beat();
    function take() { C.OBS.forEach(function (o) { var e = D.getElementById("ob-" + o[0]); if (e) obs[o[0]] = e.value; }); }
    A.pcons = function (b) { take(); obs.cons = obs.cons === b.getAttribute("data-v") ? null : b.getAttribute("data-v"); clockScreen(id, '[data-act=pcons][data-v="' + b.getAttribute("data-v") + '"]'); };
    A.pchk = function () {
      take(); var r = C.readObs(obs); if (r.bad.length) { obs._bad = r.bad; I.toast(S("bad")); I.haptic("warning"); return clockScreen(id, "#ob-" + r.bad[0]); }
      if (obs.cons) r.obs.cons = obs.cons; var y = find(id); y.checks.push({ t: Date.now(), o: r.obs }); saveClock(y); plan(y); obs = {}; I.haptic(C.alarm(r.obs).length ? "warning" : "success"); clockScreen(id, "[data-act=pchk]");
    };
    A.pwhy2 = function (b) { take(); var y = find(id), k = b.getAttribute("data-v"); y.flags[k] = !y.flags[k]; saveClock(y); plan(y); clockScreen(id, '[data-act=pwhy2][data-v="' + k + '"]'); };
    A.prestr = function () {
      var y = find(id), now = Date.now();
      if (y.restraint && !y.restraint.end) { y.restraint.end = now; y.log.push({ t: now, x: "Restraint ended after " + Math.max(1, Math.round((now - y.restraint.at) / 60000)) + " minutes" }); }
      else { var how = P.val("psyHow"), by = P.val("psyBy"); y.restraint = { at: now, how: how || "Restraint" }; y.log.push({ t: now, x: "Restraint started: " + (how || "method not written") + (by ? ", authorised by " + by : "") + ". Tell the nominated representative by " + P.clock(now + C.DAY) + " on " + P.dmy(now + C.DAY) }); }
      saveClock(y); take(); clockScreen(id);
    };
    A.pdose = function () { var v = P.val("psyD2"); if (!v) { var e = D.getElementById("psyD2"); if (e) e.focus(); return; } take(); var y = find(id); y.log.push({ t: Date.now(), x: v }); y.drug = v; y.checks.push({ t: Date.now(), o: {} }); saveClock(y); plan(y); clockScreen(id); };
    A.pcopyc = function () { P.copy(note(find(id))); };
    A.pstop = function (b) { if (!stopQ) { stopQ = true; b.textContent = S("stopQ"); return; } P.unnotify(nid(c)); P.lsSet(KC, clocks().filter(function (z) { return z.id !== id; })); I.toast(S("stopped")); toDuty(); };
  }

  /* ---------- the Act ---------- */
  var q = null;
  function row2(act, label, items, cur) { return '<h3 class="psy-q">' + H(label) + "</h3>" + '<div class="psy-chips">' + items.map(function (x) { return P.chip(act, x[0], H(x[1]), cur === x[0]); }).join("") + "</div>"; }
  function actHome(focus) {
    var al = acts(), X = dat.actx, now = Date.now(); q = null;
    P.screen({ view: "psy-act", title: S("act"), sub: S("actL"), fresh: true, again: actHome, back: function () { toDuty("[data-act=pact]"); }, focus: typeof focus === "string" ? focus : null, html:
      P.btn("pguide", STR.guide, { kind: "pri", icon: "target" }) + (al.length ? '<h2 class="sp-h2">' + H("tracked") + "</h2>" + al.map(function (a) {
        return '<div class="psy-card"><div class="psy-inj-h"><b>' + esc(a.bed) + '</b><span class="psy-tag">' + en(X.sections[a.sec].n) + '</span></div><ul class="psy-log">' + a.dl.map(function (z) { return "<li" + (z.at < now ? ' class="past"' : "") + "><b>" + P.dmy(z.at) + ", " + P.clock(z.at) + "</b><span>" + en(X.dl[z.k]) + (z.at < now ? " (" + H("passed") + ")" : "") + "</span></li>"; }).join("") + "</ul>" + P.btn("pactdel", STR.del, { t: a.id }) + "</div>"; }).join("") : "") +
      '<ul class="sp-rows psy-top">' + I.row("ppage", ' data-t="cap"', I.tile("check"), H("capT"), en("Section 4"), "") + X.pages.map(function (p) { return I.row("ppage", ' data-t="' + p.id + '"', I.tile(p.id === "forms" ? "file" : "scales"), en(p.t), en(p.line), ""); }).join("") + '</ul><p class="sp-small">' + H("legal") + "</p>" + P.refList(dat.refs, X.refs) });
  }
  A.pact = function () { actHome(); };
  A.pactdel = function (b) { P.lsSet(KL, acts().filter(function (a) { return a.id !== b.getAttribute("data-t"); })); actHome(); };
  A.ppage = function (b) { page(b.getAttribute("data-t"), actHome); };
  function page(id, back) {
    var X = dat.actx, p = X.pages.filter(function (z) { return z.id === id; })[0];
    P.screen({ view: "psy-page", fresh: true, title: p ? p.t : S("capT"), sub: p ? p.line : "Section 4", again: function () { page(id, back); }, back: back, html: (p ? P.plain(p.rows, "psy-steps") : P.list(X.cap, dat.refs) + '<p class="psy-say">' + en(X.capNote) + "</p>" + P.links([["act", "guide", "Which section fits"]])) + P.refList(dat.refs, X.refs) });
  }
  A.pguide = function () { q = { where: "mhe", minor: false }; guide(); };
  function guide(focus) {
    var X = dat.actx, sec = C.section(q), R = X.sections[sec], ready = q.where === "other" || q.minor || q.capacity != null && (q.capacity ? q.willing != null : q.need != null) || q.after30, extra = q.showD;
    P.screen({ view: "psy-guide", keep: true, title: S("guide"), again: guide, back: actHome, focus: typeof focus === "string" ? focus : null, html:
      row2("pgw", "where", [["mhe", "mhe"], ["other", "other"]], q.where) + (q.where === "mhe" ? row2("pga", "age", [["adult", "adult"], ["minor", "minor"]], q.minor ? "minor" : "adult") + (q.minor ? "" :
        row2("pgl", "longQ", [["n", "noo"], ["y", "yes"]], q.after30 ? "y" : "n") + (q.after30 ? "" : row2("pgc", "canQ", [["y", "yes"], ["n", "noo"]], q.capacity == null ? "" : q.capacity ? "y" : "n") + '<p class="psy-links"><button type="button" class="psy-link" data-act="psygo" data-k="act" data-t="cap">' + ico("arrow") + "<span>" + H("capT") + "</span></button></p>" +
        (q.capacity === true ? row2("pgv", "wantQ", [["y", "yes"], ["n", "noo"]], q.willing == null ? "" : q.willing ? "y" : "n") : q.capacity === false ? row2("pgn", "needQ", [["y", "yes"], ["n", "noo"]], q.need == null ? "" : q.need ? "y" : "n") + (q.need ? row2("pgr", "backQ", [["n", "noo"], ["y", "yes"]], q.repeat ? "y" : "n") : "") : ""))) : "") +
      (ready || sec === "ask" ? '<div class="psy-card is-main" id="psyAns"><span class="psy-tag">' + en(R.n) + "</span><h2>" + en(R.t) + "</h2>" + (R.form ? "<p><b>" + H("form") + ":</b> " + en(R.form) + "</p>" : "") + P.plain(R.steps, "psy-steps") + "</div>" +
        (/^s/.test(sec) && sec !== "s86" ? (extra ? '<div class="psy-card"><div class="psy-f"><label for="psyAt">' + H("at") + '</label><input id="psyAt" type="datetime-local" value="' + P.local(q.at || Date.now()) + '"></div>' + (sec === "s89" ? row2("pgs", "gender", [["w", "woman"], ["m", "man"], ["o", "otherSex"]], q.sex || "") : "") + '<ul class="psy-log" id="psyDl">' + dlHtml(sec) + "</ul>" + P.field("psyABed", STR.bed, { max: 16, ph: STR.bedPh, value: q.bed }) + P.btn("pkeep", STR.keepD, { kind: "pri" }) + "</div>" : P.btn("pdl", STR.track, { icon: "clock", kind: "pri" })) : "") : "") +
      '<p class="sp-small">' + H("legal") + "</p>" + P.refList(dat.refs, X.refs) });
    if (extra) P.on("psyAt", "change", function () { var t = Date.parse(P.val("psyAt")); if (t) { q.at = t; D.getElementById("psyDl").innerHTML = dlHtml(sec); } });
    function hold() { if (D.getElementById("psyABed")) q.bed = P.val("psyABed"); }
    function set(act, key, map) { A[act] = function (b) { hold(); var v = b.getAttribute("data-v"); q[key] = map[v]; guide("[data-act=" + act + '][data-v="' + v + '"]'); }; }
    set("pgw", "where", { mhe: "mhe", other: "other" }); set("pga", "minor", { adult: false, minor: true }); set("pgl", "after30", { y: true, n: false }); set("pgc", "capacity", { y: true, n: false }); set("pgv", "willing", { y: true, n: false }); set("pgn", "need", { y: true, n: false }); set("pgr", "repeat", { y: true, n: false }); set("pgs", "sex", { w: "w", m: "m", o: "o" });
    A.pdl = function () { q.showD = true; q.at = Date.now(); guide("#psyAt"); };
    A.pkeep = function () {
      hold(); if (!q.bed) { I.toast(S("needBed")); D.getElementById("psyABed").focus(); return; }
      var l = acts(); l.unshift({ id: "a" + Date.now(), bed: q.bed, sec: sec, at: q.at, dl: C.deadlines(sec, q.at, { woman: q.sex === "w", minor: q.minor }) }); P.lsSet(KL, l.slice(0, 20)); I.haptic("success"); I.toast(S("kept")); actHome();
    };
  }
  function dlHtml(sec) { return C.deadlines(sec, q.at, { woman: q.sex === "w", minor: q.minor }).map(function (z) { return "<li><b>" + P.dmy(z.at) + ", " + P.clock(z.at) + "</b><span>" + en(dat.actx.dl[z.k]) + "</span></li>"; }).join(""); }

  /* ---------- ward calls ---------- */
  function call(id, back) {
    var c = dat.calls.filter(function (z) { return z.id === id; })[0]; if (!c) return;
    var ls = c.links.filter(function (l) { return l[0] !== "act" || st.prefs.act !== false; });
    P.screen({ view: "psy-call", fresh: true, title: c.t, sub: c.line, again: function () { call(id, back); }, back: back || function () { toDuty('[data-act=pcall][data-t="' + id + '"]'); }, html:
      '<h2 class="sp-h2">' + H("ask") + "</h2>" + P.plain(c.ask) + '<h2 class="sp-h2">' + H("do") + "</h2>" + P.list(c.do, dat.refs) + '<h2 class="sp-h2">' + H("avoid") + "</h2>" + P.plain(c.avoid, "psy-dots no") + P.links(ls) +
      '<div class="psy-two">' + P.btn("pcopyk", "copy", { icon: "copy" }) + "</div>" + P.refList(dat.refs, P.keysOf(c.do)) });
    A.pcopyk = function () { P.copy(c.t + "\n\nAsk:\n" + c.ask.map(function (x) { return "- " + x; }).join("\n") + "\n\nDo:\n" + c.do.map(function (x, i) { return i + 1 + ". " + x.t; }).join("\n") + "\n\nAvoid:\n" + c.avoid.map(function (x) { return "- " + x; }).join("\n")); };
  }
  A.pcall = function (b) { call(b.getAttribute("data-t")); };

  /* ---------- safety plan and lorazepam challenge ---------- */
  var plan6 = [];
  function safety(back) {
    var p = dat.safety;
    P.screen({ view: "psy-safe", fresh: true, title: S("safety"), sub: S("safetyL"), again: function () { keep(); safety(back); }, back: back || function () { plan6 = []; toDuty("[data-act=psafe]"); }, html: '<p class="sp-small">' + en(p.note) + "</p>" + p.steps.map(function (x, i) { return '<div class="psy-f"><label for="sp' + i + '">' + (i + 1) + ". " + en(x) + '</label><textarea id="sp' + i + '" rows="2">' + esc(plan6[i] || "") + "</textarea></div>"; }).join("") +
      '<p class="psy-say">' + en(p.tele) + '</p><div class="psy-two">' + P.btn("pscopy", "copy", { icon: "copy" }) + P.btn("psshare", "share", { icon: "share" }) + "</div>" + P.refList(dat.refs, p.refs) });
    function keep() { p.steps.forEach(function (x, i) { plan6[i] = P.val("sp" + i); }); }
    function text() { keep(); return "Safety plan\n\n" + p.steps.map(function (x, i) { return i + 1 + ". " + x + "\n" + (plan6[i] || "-"); }).join("\n\n") + "\n\n" + p.tele; }
    A.pscopy = function () { P.copy(text()); }; A.psshare = function () { P.share("Safety plan", text()); };
  }
  A.psafe = function () { safety(); };
  // The signs DSM-5 lists for catatonia, in plain words (no rating scale is reproduced).
  var SIGNS = ["Stupor: no movement, not relating to surroundings", "Catalepsy: holds a posture you place", "Waxy flexibility: even resistance to moving a limb", "Mutism: little or no speech", "Negativism: opposes or does not respond", "Posturing: holds a posture on their own", "Mannerism: odd version of a normal act", "Stereotypy: repeated act with no aim", "Agitation not driven by surroundings", "Grimacing", "Echolalia: repeats your words", "Echopraxia: copies your movements"];
  var lz = null;
  function challenge(back) {
    lz = lz || { a: {}, b: {}, t: 0 };
    function n(o) { return Object.keys(o).filter(function (k) { return o[k]; }).length; }
    function draw(f) {
      var w = lz.t ? "b" : "a";
      P.screen({ view: "psy-lz", keep: true, title: S("lor"), sub: S("lorL"), again: draw, back: function () { lz = null; if (back) back(); else toDuty(); }, focus: typeof f === "string" ? f : null, html: '<p class="psy-say">' + en("Lorazepam 1 to 2 mg IV or IM, or 2 mg by mouth. Watch breathing. Look again after 5 minutes for IV, 15 for IM, 30 by mouth.") + ' <span class="psy-ref">BAP 2023</span></p>' +
        (lz.t ? '<div class="psy-big"><span><b id="psyLz">' + C.hms(Date.now() - lz.t) + "</b><span>" + H("result", { a: n(lz.a), b: n(lz.b) }) + "</span></span></div>" : "") + '<h2 class="sp-h2">' + H(lz.t ? "after" : "before") + '</h2><div class="psy-ticks">' + SIGNS.map(function (x, i) { return '<label class="psy-tick"><input type="checkbox" data-lz="' + i + '"' + (lz[w][i] ? " checked" : "") + "><span>" + en(x) + "</span></label>"; }).join("") + "</div>" +
        (lz.t ? P.btn("plzcopy", "copy", { icon: "copy", kind: "pri" }) : P.btn("plz", STR.given, { icon: "syringe", kind: "pri", off: !n(lz.a) })) + P.refList(dat.refs, ["bapcat"]), leave: function () { G.clearInterval(tk); } });
      Array.prototype.forEach.call(I.root().querySelectorAll("[data-lz]"), function (x) { x.addEventListener("change", function () { lz[w][x.getAttribute("data-lz")] = x.checked; var g = I.root().querySelector("[data-act=plz]"); if (g) g.disabled = !n(lz.a); }); });
    }
    var tk = G.setInterval(function () { var e = D.getElementById("psyLz"); if (e && lz) e.textContent = C.hms(Date.now() - lz.t); if (!host.isOpen()) G.clearInterval(tk); }, 1000);
    A.plz = function () { lz.t = Date.now(); lz.b = JSON.parse(JSON.stringify(lz.a)); I.haptic("success"); draw(); };
    A.plzcopy = function () { function l(o) { return SIGNS.filter(function (x, i) { return o[i]; }).map(function (x) { return "- " + x; }).join("\n") || "- none"; } P.copy("Lorazepam challenge, " + P.dmy(lz.t) + "\nDose at " + P.clock(lz.t) + ", seen again at " + P.clock(Date.now()) + "\n\nBefore:\n" + l(lz.a) + "\n\nAfter:\n" + l(lz.b)); };
    draw();
  }

  // Links from any card. The way back is the screen the link was pressed on.
  function here() { var a = st.again; return function () { if (a) a(); else toDuty(); }; }
  function withData(fn) { return function (t) { var b = here(); P.load("duty.json").then(function (d) { dat = d; fn(t, b); }, function () { I.toast(s("err")); }); }; }
  P.go.call = withData(function (t, b) { call(t, b); });
  P.go.act = withData(function (t, b) { if (t === "guide") { q = { where: "mhe", minor: false }; guide(); } else page(t, b); });
  P.go.duty = withData(function (t, b) { if (t === "safety") safety(b); else challenge(b); });
  host._duty = { clocks: clocks, acts: acts };
  host.registerHome({ id: "bedside", icon: "siren", title: STR.tab, line: STR.line, render: render });
})(typeof window !== "undefined" ? window : this);
