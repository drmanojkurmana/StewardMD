/* Ostéon Clinic: a dated follow-up list (next X-ray, plaster off, wires out, clot prevention stops) and quick answers: clot
   prevention, joint fluid, infected joint replacement, injections, clubfoot, baby hip scans, curves, examination, nerves and
   joint movement. ES5. Data: osteon/clinic.json. The list is encrypted on this phone (osteon-ui.js P.clinic), holds a clinic
   number or initials and never a name, and is never synced. Reminders on the lock screen never name a patient. */
(function (G) {
  "use strict";
  var host = G.OSTEON, P = host && host._p, C = G.OSTEON_CORE;
  if (!P || !C) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, D = G.document, esc = I.esc, T = P.T, s = P.s, en = P.en, dat = null, cards = [], L = { list: [], error: false, ready: false }, NID = 7399999;
  var STR = {
    tab: T("Clinic", "क्लिनिक"), line: T("Follow-up dates and quick answers", "फ़ॉलो-अप की तारीखें और तुरंत जवाब"), sub: T("Fracture clinic", "फ्रैक्चर क्लिनिक"),
    mine: T("My patients", "मेरे मरीज़"), add: T("Add a patient", "मरीज़ जोड़ें"), none: T("Add someone and pick the fracture. The next X-ray, plaster and wire dates are worked out for you.", "मरीज़ जोड़ें और फ्रैक्चर चुनें। अगले एक्स-रे, प्लास्टर और तार की तारीखें अपने आप निकलेंगी।"),
    bad: T("The list on this phone could not be opened, so nothing will be saved over it.", "इस फ़ोन की सूची नहीं खुली, इसलिए उस पर कुछ नहीं सहेजा जाएगा।"), wipe: T("Delete the list and start again", "सूची हटाकर फिर शुरू करें"), sure: T("Tap again to delete for good", "हमेशा के लिए हटाने को फिर छुएँ"), keep: T("Encrypted on this phone, never synced. A new phone or a reinstall loses it.", "इस फ़ोन पर एन्क्रिप्टेड, कभी सिंक नहीं। नया फ़ोन या दोबारा इंस्टॉल करने पर मिट जाएगी।"),
    tools: T("Quick answers", "तुरंत जवाब"), vte: T("Clot prevention", "क्लॉट से बचाव"), vteL: T("Which medicine, for how long", "कौन सी दवा, कितने दिन"), fluid: T("Joint fluid", "जोड़ का पानी"), fluidL: T("What the cell count means", "सेल काउंट का मतलब"), pji: T("Infected joint replacement", "कृत्रिम जोड़ में संक्रमण"), pjiL: T("Numbers, signs and what next", "संख्या, संकेत और आगे क्या"),
    inject: T("Joint injections", "जोड़ में इंजेक्शन"), injectL: T("Dose by joint, and when not to", "जोड़ के हिसाब से खुराक, और कब नहीं"), pirani: T("Clubfoot", "मुड़ा हुआ पैर (Clubfoot)"), piraniL: T("Pirani score and Ponseti plan", "Pirani स्कोर और Ponseti योजना"), graf: T("Baby hip scan", "शिशु के कूल्हे का स्कैन"), grafL: T("Graf type from the angles", "कोण से Graf प्रकार"), scol: T("Scoliosis", "रीढ़ का टेढ़ापन"), scolL: T("Watch, brace or refer", "देखें, ब्रेस या रेफ़र"),
    exam: T("Examination tests", "जाँच के टेस्ट"), examL: T("How to do each, and what it means", "हर टेस्ट कैसे करें, और मतलब"), nerves: T("Nerve checks", "नसों की जाँच"), nervesL: T("One movement and one spot each", "हर नस की एक हरकत और एक जगह"), rom: T("Normal movement", "सामान्य गति"), romL: T("By age and sex, with your reading", "उम्र और लिंग से, आपके माप के साथ"),
    scores: T("Scores for clinic", "क्लिनिक के स्कोर"), protos: T("Clinic protocols", "क्लिनिक प्रोटोकॉल"), next: T("Then", "फिर"), remember: T("Remember", "याद रखें"),
    lab: T("Clinic number or initials", "क्लिनिक नंबर या आद्याक्षर"), labPh: T("Never a name", "नाम कभी नहीं"), what: T("What do they have?", "क्या हुआ है?"), date: T("Date of injury or surgery", "चोट या सर्जरी की तारीख"), plan: T("Suggested dates", "सुझाई गई तारीखें"), planL: T("Change the number of days if your plan differs.", "आपकी योजना अलग हो तो दिन बदलें।"), dayN: T("day", "दिन"), dayA: T("Days after the injury", "चोट के बाद दिन"), addStep: T("Add another date", "एक और तारीख जोड़ें"),
    save: T("Save", "सहेजें"), need: T("Enter a clinic number or initials.", "क्लिनिक नंबर या आद्याक्षर दर्ज करें।"), needD: T("Enter the date, today or earlier.", "तारीख दर्ज करें, आज या पहले की।"), needW: T("Choose what they have.", "चुनें कि क्या हुआ है।"), done: T("Done", "हो गया"), due: T("Due {d}", "{d} को देय"), lateBy: T("Late by {n} days", "{n} दिन की देरी"), today: T("Due today", "आज देय"), allDone: T("Nothing due", "कुछ बाकी नहीं"),
    del: T("Remove this patient", "यह मरीज़ हटाएँ"), rm: T("Remove", "हटाएँ"), note: T("Copy a follow-up note", "फ़ॉलो-अप नोट कॉपी करें"), card: T("Open the fracture card", "फ्रैक्चर कार्ड खोलें"), pain: T("Healing today", "आज कैसा भर रहा है"), scoresP: T("Scores over time", "समय के साथ स्कोर"), total: T("Total", "कुल"), addS: T("Add a score", "स्कोर जोड़ें"), openS: T("Open the score", "स्कोर खोलें"), badS: T("That is above the most this score can give ({n}).", "यह इस स्कोर के अधिकतम ({n}) से ज़्यादा है।"),
    wbc: T("White cells per µL", "सफ़ेद सेल प्रति µL"), pmn: T("Neutrophils, %", "न्यूट्रोफ़िल, %"), joint: T("Artificial joint? Use this instead", "कृत्रिम जोड़? यह इस्तेमाल करें"), alpha: T("Alpha angle", "Alpha कोण"), beta: T("Beta angle", "Beta कोण"), weeks: T("Age in weeks", "उम्र, हफ़्तों में"), whoScan: T("Who needs a hip scan", "किसका स्कैन करें"), cobb: T("Cobb angle", "Cobb कोण"),
    f: T("Female", "महिला"), m: T("Male", "पुरुष"), age: T("Age", "उम्र"), avg: T("Average", "औसत"), yours: T("Yours", "आपका"), quick: T("Hand, in five seconds", "हाथ, पाँच सेकंड में"), dose: T("Dose", "खुराक"), notIf: T("Do not inject", "इंजेक्शन न दें"), tell: T("Tell the patient", "मरीज़ को बताएँ")
  };
  Object.keys(STR).forEach(function (k) { P.STR["c_" + k] = STR[k]; });
  function S(k, v) { return s("c_" + k, v); }
  function H(k, v) { return esc(S(k, v)); }
  function today() { return C.dayNum(P.todayStr()); }

  /* ---------- the list ---------- */
  function save() { if (L.error) { I.toast(S("bad")); return Promise.resolve(false); } return P.clinic.write(L.list).then(function (ok) { if (!ok) I.toast(s("noSave")); remind(); return ok; }); }
  function read() { return P.clinic.read().then(function (r) { L.list = r.list; L.error = !!r.error; L.ready = true; L.who = P.clinic.who(); }); }
  // One morning reminder on the next day that something is due (9 am), without saying who.
  function remind() {
    var t = today(), next = null; P.unnotify(NID); L.list.forEach(function (p) { C.steps(p, t).forEach(function (x) { if (x.day > t && (next == null || x.day < next)) next = x.day; }); });
    if (next != null) { var d = C.dayStr(next).split("-"); P.notify(NID, new Date(+d[0], +d[1] - 1, +d[2], 9, 0).getTime(), "Fracture clinic list", "Something on your follow-up list is due today. Open Ostéon."); }
  }
  function dueTxt(x) { return x.late > 0 ? S("lateBy", { n: x.late }) : x.late === 0 ? S("today") : S("due", { d: P.dayTxt(x.day) }); }
  function files() { return Promise.all([P.load("clinic.json"), P.load("fractures.json")]).then(function (r) { dat = r[0]; cards = r[1].cards; }); }
  function name(w) { var c = cards.filter(function (x) { return x.id === w; })[0], o = dat.other.filter(function (x) { return x[0] === w; })[0]; return c ? c.t : o ? o[1] : w; }

  function render(focusSel) {
    if (!cards.length) P.load("fractures.json").then(function (d) { cards = d.cards; if (host.isOpen() && st.view === "hub" && st.prefs.tab === "clinic" && L.list.length) render(focusSel); }, function () {});
    if (!L.ready || L.who !== P.clinic.who()) read().then(function () { if (host.isOpen() && st.view === "hub" && st.prefs.tab === "clinic") render(focusSel); });
    P.home("clinic", STR.sub, "clinic.json", function (d) { dat = d; return body(); }, focusSel);
  }
  function body() {
    var t = today(), l = L.list.map(function (p) { return { p: p, d: C.steps(p, t) }; }).sort(function (a, b) { return (a.d[0] ? a.d[0].day : 1e9) - (b.d[0] ? b.d[0].day : 1e9); });
    return '<h2 class="sp-h2">' + H("mine") + "</h2>" + (L.error ? '<div class="ost-warn" role="alert"><p>' + H("bad") + "</p>" + P.btn("cwipe", STR.wipe) + "</div>" : "") +
      (l.length ? '<ul class="ost-clks">' + l.map(function (x) { var n = x.d[0]; return '<li><button type="button" class="ost-clk' + (n && n.late >= 0 ? " late" : "") + '" data-act="cpt" data-t="' + esc(x.p.id) + '"><span class="ost-clk-b"><b>' + esc(x.p.label) + "</b><span>" + en(name(x.p.what)) + '</span></span><span class="ost-clk-t words">' + (n ? "<b>" + en(dat.kinds[n.k]) + "</b><span>" + esc(dueTxt(n)) + "</span>" : "<span>" + H("allDone") + "</span>") + "</span></button></li>"; }).join("") + "</ul>" : L.error ? "" : '<p class="sp-mut">' + H("none") + "</p>") +
      (L.error ? "" : P.btn("cadd", STR.add, { icon: "plus", kind: l.length ? "sec" : "pri" })) + '<p class="sp-small">' + H("keep") + '</p><h2 class="sp-h2">' + H("tools") + '</h2><ul class="sp-rows">' +
      [["vte", "droplet"], ["fluid", "flask"], ["pji", "shield"], ["inject", "syringe"], ["exam", "steth"], ["nerves", "pulse"], ["rom", "refresh"], ["pirani", "joint"], ["graf", "baby"], ["scol", "trend"]].map(function (x) { return I.row("ctool", ' data-t="' + x[0] + '"', I.tile(x[1]), H(x[0]), H(x[0] + "L"), ""); }).join("") + "</ul>" +
      '<h2 class="sp-h2">' + H("scores") + "</h2>" + P.links(dat.scores.map(function (x) { return ["calc", x[0], x[1]]; })) + '<h2 class="sp-h2">' + H("protos") + "</h2>" + P.links(dat.protos.map(function (x) { return ["proto", x[0], x[1]]; })) + '<p class="sp-note">' + P.h("unit") + "</p>";
  }
  function toClinic(sel) { P.toHub("clinic", sel); }
  function twice(b, fn) { if (b.getAttribute("data-s") !== "1") { b.setAttribute("data-s", "1"); b.textContent = S("sure"); return; } fn(); }
  A.cwipe = function (b) { twice(b, function () { P.clinic.wipe(); L = { list: [], error: false, ready: true, who: P.clinic.who() }; I.renderHub(); }); };

  /* ---------- add or change ---------- */
  function planFor(w) { var o = dat.other.filter(function (x) { return x[0] === w; })[0]; return (dat.plans[w] || (o && o[2]) || [["review", 14, ""]]).map(function (x) { return { k: x[0], day: x[1], note: x[2] }; }); }
  function form(what, back) {
    var p = { id: "p" + Date.now(), label: "", what: what || "", start: P.todayStr(), steps: what ? planFor(what) : [], scores: [] }, q = "";
    function hold() { if (D.getElementById("cLab")) { p.label = P.val("cLab"); p.start = P.val("cSt"); p.steps.forEach(function (x, i) { var n = C.num(P.val("cs-" + i)); if (n != null && n >= 0) x.day = Math.min(1000, Math.round(n)); }); } }
    (function draw(f) {
      var ids = Object.keys(dat.plans).map(function (k) { return [k, name(k) + (/-c$/.test(k) && !/child/i.test(name(k)) ? ", child" : "")]; }).sort(function (a, b) { return a[1] < b[1] ? -1 : 1; }).concat(dat.other), known = !p.what || ids.some(function (x) { return x[0] === p.what; });
      P.screen({ view: "ost-add", keep: true, noNote: true, title: S("add"), again: function (g) { hold(); draw(g); }, back: back, focus: typeof f === "string" ? f : "#cLab", html:
        P.field("cLab", STR.lab, { value: p.label, max: 16, ph: STR.labPh }) + P.select("cWhat", STR.what, [["", "..."]].concat(known ? [] : [[p.what, name(p.what)]]).concat(ids), p.what) + P.field("cSt", STR.date, { type: "date", value: p.start }) +
        (p.what ? '<h2 class="sp-h2">' + H("plan") + '</h2><p class="sp-small">' + H("planL") + '</p><ul class="ost-stepsf">' + p.steps.map(function (x, i) { return '<li><span class="ost-sf-b"><select aria-label="' + H("what") + '" id="ck-' + i + '">' + Object.keys(dat.kinds).map(function (k) { return '<option value="' + k + '"' + (k === x.k ? " selected" : "") + ">" + esc(dat.kinds[k]) + "</option>"; }).join("") + "</select>" + (x.note ? "<small>" + en(x.note) + "</small>" : "") + '</span><label>' + H("dayN") + ' <input id="cs-' + i + '" inputmode="numeric" maxlength="4" value="' + x.day + '"></label><button type="button" class="sp-icon" data-act="crmstep" data-t="' + i + '" aria-label="' + H("rm") + '">' + (I.ico("close") || "×") + "</button></li>"; }).join("") + "</ul>" + P.btn("caddstep", STR.addStep, { icon: "plus" }) : "") +
        P.btn("csave", STR.save, { kind: "pri" }) + '<p class="sp-small">' + H("keep") + "</p>" });
      P.on("cWhat", "change", function () { hold(); p.what = P.val("cWhat"); p.steps = p.what ? planFor(p.what) : []; draw("#cWhat"); });
      p.steps.forEach(function (x, i) { P.on("ck-" + i, "change", function () { x.k = P.val("ck-" + i); x.note = ""; }); });
      A.crmstep = function (b) { hold(); p.steps.splice(+b.getAttribute("data-t"), 1); draw("[data-act=caddstep]"); };
      A.caddstep = function () { hold(); p.steps.push({ k: "review", day: 42, note: "" }); draw("#cs-" + (p.steps.length - 1)); };
      A.csave = function () {
        hold(); var a = C.dayNum(p.start); if (!p.label) { I.toast(S("need")); return D.getElementById("cLab").focus(); } if (!p.what) { I.toast(S("needW")); return D.getElementById("cWhat").focus(); } if (a == null || a > today()) { I.toast(S("needD")); return D.getElementById("cSt").focus(); }
        (L.ready && L.who === P.clinic.who() ? Promise.resolve() : read()).then(function () { L.list.push(p); return save(); }).then(function (ok) { if (ok) { I.haptic("success"); patient(p.id); } else L.list = L.list.filter(function (x) { return x !== p; }); });
      };
    })();
  }
  function ready(fn) { files().then(fn, function () { I.toast(s("err")); }); }
  A.cadd = function () { ready(function () { form("", function () { toClinic("[data-act=cadd]"); }); }); };
  A.cpt = function (b) { var id = b.getAttribute("data-t"); ready(function () { patient(id); }); };

  function find(id) { return L.list.filter(function (p) { return p.id === id; })[0]; }
  function trend(v, max) { if (v.length < 2) return ""; var w = 260, hh = 56, pts = v.map(function (x, i) { return [6 + i * (w - 12) / (v.length - 1), hh - 6 - x / max * (hh - 12)]; }); return '<svg class="ost-trend" viewBox="0 0 ' + w + " " + hh + '" role="img" aria-label="' + esc(v.join(", ")) + '"><polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + '"/>' + pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5"/>'; }).join("") + "</svg>"; }
  var FX = ["Pain settling", "No tenderness at the break", "Bridging bone on X-ray", "Position held", "Pin sites clean", "Fingers or toes move fully", "Stiff joint", "Swollen"], fx = {}, scl = "oxford_knee";
  function patient(id, f) {
    var p = find(id); if (!p) return toClinic(); var t = today(), ds = C.steps(p, t), by = {}, isCard = cards.some(function (c) { return c.id === p.what; });
    (p.scores || []).forEach(function (x) { (by[x.k] = by[x.k] || []).push(x); });
    function sc(k) { return dat.scores.filter(function (q) { return q[0] === k; })[0] || [k, k, 100]; }
    P.screen({ view: "ost-pt", keep: true, noNote: true, title: p.label, sub: name(p.what), again: function (g) { patient(id, g); }, back: function () { fx = {}; toClinic('[data-act=cpt][data-t="' + id + '"]'); }, focus: f, html:
      '<p class="ost-lede">' + en(P.dayTxt(C.dayNum(p.start))) + ", " + en("day " + (t - C.dayNum(p.start))) + "</p>" + (ds.length ? '<ul class="ost-marks">' + ds.map(function (x) { return '<li class="' + (x.late >= 0 ? "late" : "") + '"><div><b>' + en(dat.kinds[x.k]) + "</b><span>" + esc(dueTxt(x)) + (x.note ? ". " + en(x.note) : "") + "</span></div>" + P.btn("cdone", STR.done, { t: x.i, wide: false, icon: "check", kind: x.late >= 0 ? "pri" : "sec" }) + "</li>"; }).join("") + "</ul>" : '<p class="sp-mut">' + H("allDone") + "</p>") +
      '<div class="ost-obs">' + P.select("cNk", STR.addStep, Object.keys(dat.kinds).map(function (k) { return [k, dat.kinds[k]]; }), "review") + P.field("cNd", STR.dayA, { mode: "numeric", max: 4, value: t - C.dayNum(p.start) + 14 }) + "</div>" + P.btn("cnew", STR.addStep, { icon: "plus" }) +
      (isCard ? P.links([["fx", p.what, S("card")]]) : p.what === "club" ? P.links([["clinic", "pirani", "Pirani and Ponseti"]]) : p.what === "scol" ? P.links([["clinic", "scol", "Scoliosis"]]) : /^t[hk]r$/.test(p.what) ? P.links([["clinic", "vte", "Clot prevention"]]) : "") +
      '<h2 class="sp-h2">' + H("pain") + '</h2><div class="ost-chips">' + FX.map(function (x, i) { return P.chip("cfx", i, en(x), fx[i]); }).join("") + "</div>" + P.btn("cnote", STR.note, { icon: "copy", kind: "pri" }) +
      '<h2 class="sp-h2">' + H("scoresP") + "</h2>" + Object.keys(by).map(function (k) { var v = by[k]; return '<div class="ost-score"><b>' + esc(sc(k)[1]) + "</b>" + trend(v.map(function (x) { return x.v; }), sc(k)[2]) + "<span>" + v.slice(-4).map(function (x) { return x.v + " (" + P.dayTxt(C.dayNum(x.d)).replace(/ \d{4}$/, "") + ")"; }).join(", ") + "</span></div>"; }).join("") +
      P.select("cScl", STR.scores, dat.scores.map(function (q) { return [q[0], q[1]]; }), scl) + '<div class="ost-two">' + P.field("cTot", STR.total, { mode: "decimal" }) + P.btn("cscore", STR.addS, { icon: "plus" }) + "</div>" + P.links([["calc", scl, S("openS")]]) + '<p class="sp-small">' + H("keep") + "</p>" + P.btn("cdel", STR.del) });
    P.on("cScl", "change", function () { scl = P.val("cScl"); patient(id, "#cScl"); });
    A.cdone = function (b) { p.steps[+b.getAttribute("data-t")].done = P.todayStr(); save().then(function (ok) { if (ok) I.haptic("success"); patient(id); }); };
    A.cnew = function () { var n = C.num(P.val("cNd")); if (n == null || n < 0) return D.getElementById("cNd").focus(); p.steps.push({ k: P.val("cNk"), day: Math.min(1000, Math.round(n)), note: "" }); save().then(function () { patient(id, "[data-act=cnew]"); }); };
    A.cfx = function (b) { var k = b.getAttribute("data-v"); fx[k] = !fx[k]; patient(id, '[data-act=cfx][data-v="' + k + '"]'); };
    A.cscore = function () { var z = sc(scl), v = C.num(P.val("cTot")); if (v == null || v < 0) return D.getElementById("cTot").focus(); if (v > z[2]) return I.toast(S("badS", { n: z[2] })); p.scores = p.scores || []; p.scores.push({ k: scl, v: v, d: P.todayStr() }); save().then(function () { patient(id, "[data-act=cscore]"); }); };
    A.cnote = function () {
      var o = ["Fracture clinic, " + p.label, name(p.what) + ", day " + (t - C.dayNum(p.start)), ""], e = FX.filter(function (x, i) { return fx[i]; }); if (e.length) o.push("Today: " + e.join(", ").toLowerCase());
      (p.steps || []).filter(function (x) { return x.done; }).forEach(function (x) { o.push(dat.kinds[x.k] + ": done " + P.dayTxt(C.dayNum(x.done))); }); C.steps(p, t).forEach(function (x) { o.push(dat.kinds[x.k] + ": " + (x.late > 0 ? "was due " : "due ") + P.dayTxt(x.day)); });
      Object.keys(by).forEach(function (k) { o.push(sc(k)[1] + ": " + by[k].map(function (x) { return x.v; }).join(", then ")); }); P.copy(o.join("\n"));
    };
    A.cdel = function (b) { twice(b, function () { L.list = L.list.filter(function (x) { return x.id !== id; }); save().then(function () { toClinic(); }); }); };
  }

  /* ---------- quick answers ---------- */
  function answer(x) { return x ? '<div class="ost-ans is-' + x[0] + '"><b>' + en(x[1]) + "</b>" + (x[2] ? "<p>" + en(x[2]) + "</p>" : "") + "</div>" : ""; }
  function live(ids, fn) { var o = D.getElementById("cAns"); function go() { o.innerHTML = fn(); } ids.forEach(function (i) { P.on(i, "input", go); }); go(); }
  function scr(k, back, html, refs, o) { o = o || {}; P.screen({ view: "ost-" + k, keep: true, title: S(k), sub: S(k + "L"), again: function (g) { F[k](back, g); }, back: back, focus: o.f, html: html + P.refList(dat.refs, refs) }); }
  var F = {}, sel = { vte: "", joint: "shoulder", sex: 0, ages: "20-44", pir: {} }, ANS = '<div id="cAns" aria-live="polite"></div>';
  F.vte = function (back, f) {
    var x = dat.vte.filter(function (v) { return v[0] === sel.vte; })[0];
    scr("vte", back, '<div class="ost-chips">' + dat.vte.map(function (v) { return P.chip("cvte", v[0], en(v[1]), sel.vte === v[0]); }).join("") + '</div><div aria-live="polite">' + (x ? '<div class="ost-card">' + P.list(x[2], dat.refs, "ost-dots") + "</div>" : "") + "</div>" + P.links([["calc", "caprini", "Caprini score"], ["proto", "perioperative-vte-prophylaxis", "Clot prevention protocol"], ["proto", "deep-vein-thrombosis", "Leg clot protocol"]]), ["ng89"], { f: f });
    A.cvte = function (b) { sel.vte = b.getAttribute("data-v"); F.vte(back, '[data-act=cvte][data-v="' + sel.vte + '"]'); };
  };
  F.fluid = function (back, f) {
    scr("fluid", back, '<div class="ost-obs">' + P.field("cW", STR.wbc, { mode: "numeric" }) + P.field("cP", STR.pmn, { mode: "decimal" }) + "</div>" + ANS + '<h2 class="sp-h2">' + H("remember") + "</h2>" + P.plain(dat.fluid.notes) + P.links([["clinic", "pji", S("joint")], ["proto", "septic-arthritis", "Septic arthritis protocol"], ["proto", "acute-gout", "Gout protocol"]]), dat.fluid.refs || [], { f: f });
    live(["cW", "cP"], function () { var b = C.fluid(P.val("cW"), P.val("cP")); return !b ? "" : b === "pus" ? answer(["stop", "Treat as infection until the culture says no", "Inflamed count, and over 75 percent neutrophils."]) : b === "odd" ? answer(["care", "Does not fit one group", "Low count but many neutrophils. Early or part-treated infection is possible. Repeat it."]) : answer(dat.fluid.bands[b]); });
  };
  F.pji = function (back, f) {
    var X = dat.pji;
    scr("pji", back, '<div class="ost-obs">' + P.field("cW", STR.wbc, { mode: "numeric" }) + P.field("cP", STR.pmn, { mode: "decimal" }) + "</div>" + ANS + P.plain(X.signs) + '<h2 class="sp-h2">' + H("next") + "</h2>" + P.list(X.plan, dat.refs) + '<h2 class="sp-h2">' + H("remember") + "</h2>" + P.plain(X.notes), X.refs.concat(P.keysOf(X.plan)), { f: f });
    live(["cW", "cP"], function () { var b = C.pji(P.val("cW"), P.val("cP")); return b ? answer(X.cells[b]) : ""; });
  };
  F.inject = function (back, f) {
    var X = dat.inject; scr("inject", back, '<h2 class="sp-h2">' + H("dose") + '</h2><p class="sp-small">' + en(X.drug) + '</p><dl class="ost-facts">' + X.rows.map(function (r) { return "<div><dt><b>" + en(r[0]) + "</b><br>" + en(r[1]) + "</dt><dd>" + en(r[2]) + "</dd></div>"; }).join("") + '</dl><h2 class="sp-h2">' + H("notIf") + "</h2>" + P.plain(X.stop, "ost-dots no") + '<h2 class="sp-h2">' + H("tell") + "</h2>" + P.plain(X.tell) + P.links(X.links), X.refs, { f: f });
  };
  F.pirani = function (back, f) {
    var X = dat.pir, r = C.pirani(sel.pir);
    scr("pirani", back, X.items.map(function (x) { return '<h2 class="ost-q">' + en(x[2]) + ' <span class="ost-tag">' + en(x[1]) + '</span></h2><div class="ost-chips">' + x[3].map(function (t, i) { return P.chip("cpir", x[0] + ":" + i / 2, en(t) + ' <small>' + i / 2 + "</small>", sel.pir[x[0]] === i / 2); }).join("") + "</div>"; }).join("") + '<div aria-live="polite">' + (r.n === 6 ? '<div class="ost-card is-main"><b class="ost-num">' + r.total + "</b> " + en("of 6. Midfoot " + r.mid + ", hindfoot " + r.hind + ".") + (r.mid <= 1 && r.hind >= 1.5 ? "<p>" + en("Midfoot corrected, heel still tight: check for a heel cord cut.") + "</p>" : "") + "</div>" : "") + '</div><h2 class="sp-h2">' + en("Ponseti") + "</h2>" + P.list(X.plan, dat.refs) + P.plain(X.notes) + P.links(X.links) + P.btn("cpirx", s("c_rm") + ": " + S("pirani")), P.keysOf(X.plan), { f: f });
    A.cpir = function (b) { var v = b.getAttribute("data-v").split(":"); sel.pir[v[0]] = +v[1]; F.pirani(back, '[data-act=cpir][data-v="' + b.getAttribute("data-v") + '"]'); }; A.cpirx = function () { sel.pir = {}; F.pirani(back); };
  };
  F.graf = function (back, f) {
    var X = dat.graf; scr("graf", back, '<div class="ost-obs">' + P.field("cAl", STR.alpha, { mode: "decimal" }) + P.field("cBe", STR.beta, { mode: "decimal" }) + P.field("cWk", STR.weeks, { mode: "numeric" }) + "</div>" + ANS + '<h2 class="sp-h2">' + H("whoScan") + "</h2>" + P.plain(X.who) + P.links(X.links), X.refs, { f: f });
    live(["cAl", "cBe", "cWk"], function () { var b = C.graf(P.val("cAl"), P.val("cBe"), P.val("cWk")); return !b ? "" : b === "age" ? answer(["care", "Enter the age in weeks", "50 to 59° means different things before and after 3 months."]) : b === "beta" ? answer(["care", "Enter the beta angle", "43 to 49° needs it."]) : answer(X.types[b]); });
  };
  F.scol = function (back, f) { var X = dat.scol; scr("scol", back, P.field("cCo", STR.cobb, { mode: "decimal" }) + ANS + P.plain(X.notes) + P.links(X.links), X.refs, { f: f }); live(["cCo"], function () { var b = C.scol(P.val("cCo")); return b ? answer(X.bands[b]) : ""; }); };
  F.exam = function (back, f) {
    var j = dat.exam.filter(function (x) { return x.id === sel.joint; })[0];
    scr("exam", back, '<div class="ost-chips">' + dat.exam.map(function (x) { return P.chip("cjt", x.id, en(x.t), x.id === sel.joint); }).join("") + '</div><ul class="ost-tests">' + j.tests.map(function (t) { return "<li><b>" + en(t[0]) + "</b><span>" + en(t[1]) + '</span><span class="do">' + en(t[2]) + "</span></li>"; }).join("") + "</ul>", [], { f: f });
    A.cjt = function (b) { sel.joint = b.getAttribute("data-v"); F.exam(back, '[data-act=cjt][data-v="' + sel.joint + '"]'); };
  };
  F.nerves = function (back, f) {
    scr("nerves", back, '<h2 class="sp-h2">' + H("quick") + '</h2><ul class="ost-rps">' + dat.quick.map(function (q) { return "<li><b>" + en(q[0]) + "</b><span>" + en(q[1]) + "</span></li>"; }).join("") + '</ul><ul class="ost-tests">' + dat.nerves.map(function (n) { return "<li><b>" + en(n[0]) + "</b><span>" + en("Move: " + n[1]) + "</span><span>" + en("Feel: " + n[2]) + '</span><span class="do">' + en(n[3]) + "</span></li>"; }).join("") + "</ul>" + P.links([["duty", "footdrop", "New foot drop or weak hand"], ["tool", "isncsci", "Spinal cord chart"]]), ["umem"], { f: f });
  };
  F.rom = function (back, f) {
    var X = dat.rom, a = X.ages.filter(function (x) { return x[0] === sel.ages; })[0];
    scr("rom", back, P.seg("csex", [["0", S("f")], ["1", S("m")]], String(sel.sex), "Sex") + P.seg("cage", X.ages.map(function (x) { return [x[0], x[1]]; }), sel.ages, S("age")) + '<table class="ost-tab"><thead><tr><th>' + en("Movement") + "</th><th>" + H("avg") + "</th><th>" + H("yours") + "</th></tr></thead><tbody>" + X.moves.map(function (m, i) { var v = Math.round(a[2][i][sel.sex]); return "<tr><td>" + en(m[1]) + "</td><td>" + v + '°</td><td><input inputmode="numeric" maxlength="4" data-rom="' + v + '" aria-label="' + esc(m[1]) + '"><small></small></td></tr>'; }).join("") + "</tbody></table>" + P.links([["tool", "gonio", "Measure with the phone"]]), X.refs, { f: f });
    Array.prototype.forEach.call(I.root().querySelectorAll("[data-rom]"), function (e) { e.addEventListener("input", function () { var n = C.num(e.value), d = n == null ? null : Math.round(n - +e.getAttribute("data-rom")); e.nextSibling.textContent = d == null ? "" : (d > 0 ? "+" : "") + d + "°"; }); });
    A.csex = function (b) { sel.sex = +b.getAttribute("data-v"); F.rom(back, '[data-act=csex][data-v="' + sel.sex + '"]'); }; A.cage = function (b) { sel.ages = b.getAttribute("data-v"); F.rom(back, '[data-act=cage][data-v="' + sel.ages + '"]'); };
  };
  A.ctool = function (b) { var t = b.getAttribute("data-t"); F[t](function () { toClinic('[data-act=ctool][data-t="' + t + '"]'); }); };
  P.go.clinic = function (t) { var back = P.returner(); P.load("clinic.json").then(function (d) { dat = d; if (F[t]) F[t](back); }, function () { I.toast(s("err")); }); };
  P.answer = answer;
  host._clinic = { state: function () { return L; }, add: function (c) { var back = P.returner(); ready(function () { form(c.id, back); }); } };
  host.registerHome({ id: "clinic", icon: "steth", title: STR.tab, line: STR.line, render: render });
})(typeof window !== "undefined" ? window : this);
