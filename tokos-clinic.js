/* Tokós Clinic: a bedside home beside Learn and Test (host.registerHome). ES5.
   One screen a doctor can use on the ward: four emergency cards (numbered steps, drug doses with cautions, the
   guideline each line comes from), a dating line (gestational age and EDD from the LMP), quick reference cards,
   the calculators grouped by when they are used, and the bedside explorers. Search filters everything as you type.
   Every clinical value lives in tokos/clinic.json, each with the named guideline it was checked against; a value that
   could not be confirmed from a current guideline was left out rather than guessed (the decision log lists them).
   Clinical text stays in English so doses read exactly as the guideline gives them; the screen chrome is bilingual.
   Also: the antenatal visit schedule with the visit due now (from the LMP), a tickable every-visit checklist, contraception
   by condition (all six methods from the US MEC chart at once), a maternal cardiac arrest card, and a by-problem navigator
   that only points at the app's own cards, calculators, drills and explorers.
   Kill switch: localStorage smd_tokos_clinic = "0", or ?tokosclinic=0 for this load. The newer parts (visits, checklist,
   contraception table, by-problem list, copy buttons) have their own: smd_tokos_clinic_more = "0", or ?tokosmore=0. All content is review "ai_drafted".
   Pure helpers are exported under node (module.exports) and as window.TOKOS_CLINIC in the browser. */
(function (G) {
  "use strict";
  var node = typeof module !== "undefined" && module.exports;

  /* ================= pure helpers ================= */
  var DAY = 86400000;
  // "YYYY-MM-DD" -> days since 1970-01-01 (UTC), or null for anything that is not a real calendar date.
  function dayNum(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ""));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], t = Date.UTC(y, mo - 1, d), x = new Date(t);
    if (x.getUTCFullYear() !== y || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return null;
    return Math.round(t / DAY);
  }
  function dayStr(n) {
    var x = new Date(n * DAY);
    return x.getUTCFullYear() + "-" + ("0" + (x.getUTCMonth() + 1)).slice(-2) + "-" + ("0" + x.getUTCDate()).slice(-2);
  }
  // Gestational age today and EDD (LMP + 280 days, Naegele's rule for a 28-day cycle). err: "bad" (not a date),
  // "future" (LMP after today) or "far" (more than 44 weeks ago, so not a current pregnancy).
  function dating(lmp, today) {
    var a = dayNum(lmp), b = dayNum(today);
    if (a == null || b == null) return { err: "bad" };
    var days = b - a;
    if (days < 0) return { err: "future" };
    if (days > 44 * 7) return { err: "far" };
    return { weeks: Math.floor(days / 7), days: days % 7, edd: dayStr(a + 280), toGo: a + 280 - b };
  }
  // "2027-07-15" -> "15 Jul 2027": day first, month in letters, so no reader confuses day and month.
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(str) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || "")); return m ? +m[3] + " " + MON[+m[2] - 1] + " " + m[1] : ""; }
  // Lower-case words of the query must all appear in the text.
  function matches(q, text) {
    var words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean), t = String(text || "").toLowerCase();
    for (var i = 0; i < words.length; i++) if (t.indexOf(words[i]) < 0) return false;
    return true;
  }
  // The antenatal visit a gestational age in days falls in: the visit whose window holds it, otherwise the next one.
  // Visits are [{from, to}] in days from the LMP, in order. Returns {i, now} (now: inside the window) or null past the last.
  function visitAt(gaDays, visits) {
    if (!visits || !visits.length || typeof gaDays !== "number" || gaDays < 0) return null;
    for (var i = 0; i < visits.length; i++) if (gaDays <= visits[i].to) return { i: i, now: gaDays >= visits[i].from };
    return null;
  }
  // Checks the clinic data. known: {tools: [], drills: [], explorers: [], mec: []} ids the app has (any list may be omitted).
  // Returns a list of problems; an empty list means the data is fit to show.
  function validate(d, known) {
    var p = [];
    known = known || {};
    if (!d || typeof d !== "object") return ["no data"];
    var refs = d.refs || {};
    Object.keys(refs).forEach(function (k) {
      var r = refs[k];
      if (!r || !r.label || !r.short) p.push("ref " + k + ": label and short are required");
      if (!r || !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//i.test(r.url || "")) p.push("ref " + k + ": url must be https");
    });
    function refList(where, list, mayBeEmpty) {
      if (!Array.isArray(list)) return p.push(where + ": refs missing");
      if (!list.length && !mayBeEmpty) p.push(where + ": no reference");
      list.forEach(function (k) { if (!refs[k]) p.push(where + ": unknown ref " + k); });
    }
    function has(kind, id) { return !known[kind] || known[kind].indexOf(id) >= 0; }
    (d.emergencies || []).forEach(function (e) {
      var w = "emergency " + e.id;
      if (!e.id || !e.title || !e.recognise || !Array.isArray(e.steps) || !e.steps.length) p.push(w + ": id, title, recognise and steps are required");
      refList(w + " recognise", e.recogniseRefs, !!e.recogniseGeneric);
      (e.steps || []).forEach(function (x, i) { if (!x.t) p.push(w + " step " + (i + 1) + ": text missing"); refList(w + " step " + (i + 1), x.refs, !!x.generic); });
      (e.drugs || []).forEach(function (x) { if (!x.name || !x.dose) p.push(w + ": drug name and dose required"); refList(w + " drug " + x.name, x.refs, false); });
      if (e.drill && !has("drills", e.drill)) p.push(w + ": unknown drill " + e.drill);
      if (e.tool && !has("tools", e.tool)) p.push(w + ": unknown tool " + e.tool);
    });
    (d.quick || []).forEach(function (q) {
      var w = "reference " + q.id;
      if (!q.id || !q.title || !q.group || !Array.isArray(q.rows) || !q.rows.length) p.push(w + ": id, title, group and rows are required");
      (q.rows || []).forEach(function (r) { if (!Array.isArray(r) || r.length !== 2 || !r[0] || !r[1]) p.push(w + ": each row is [label, value]"); });
      refList(w, q.refs, false);
      if (q.tool && !has("tools", q.tool)) p.push(w + ": unknown tool " + q.tool);
      if (q.drill && !has("drills", q.drill)) p.push(w + ": unknown drill " + q.drill);
    });
    var EMS = (d.emergencies || []).map(function (x) { return x.id; }), QS = (d.quick || []).map(function (x) { return x.id; });
    // Links into the rest of StewardMD carry their own title; an id is checked when a list of known ids is given.
    var APPK = { calc: "calc", proto: "proto", path: "path", kit: "kit", neo: "", drug: "drugs", adultref: "" };
    function appLink(where, l, needId) {
      var k = l.kind;
      if (!l.title) p.push(where + ": a " + k + " link needs a title");
      if (needId && !l.id && k !== "neo" && k !== "adultref") p.push(where + ": a " + k + " link needs an id");
      if (l.id && APPK[k] && k !== "kit" && !has(APPK[k], l.id)) p.push(where + ": unknown " + k + " " + l.id);
      if (k === "kit" && l.tool && !has("kitTools", l.tool)) p.push(where + ": unknown kit tool " + l.tool);
    }
    function link(where, l) {
      if (l && Object.prototype.hasOwnProperty.call(APPK, l.kind)) return appLink(where, l, l.kind !== "kit");
      if (!l || !l.kind || !l.id) return p.push(where + ": a link needs kind and id");
      var k = l.kind, ok = k === "ref" ? QS.indexOf(l.id) >= 0 : k === "em" ? EMS.indexOf(l.id) >= 0 : k === "tool" ? has("tools", l.id) :
        k === "drill" ? has("drills", l.id) : k === "explorer" ? has("explorers", l.id) : k === "mec" ? has("mec", l.id) : false;
      if (!ok) p.push(where + ": unknown " + k + " " + l.id);
    }
    if (d.antenatal) {
      var a = d.antenatal, prev = -1;
      if (a.noteRefs) refList("antenatal note", a.noteRefs, false);
      if (!Array.isArray(a.visits) || !a.visits.length) p.push("antenatal: visits are required");
      (a.visits || []).forEach(function (v) {
        var w = "visit " + v.id;
        if (!v.id || !v.title || !v.when || !Array.isArray(v.items) || !v.items.length) p.push(w + ": id, title, when and items are required");
        if (typeof v.from !== "number" || typeof v.to !== "number" || v.to < v.from) p.push(w + ": from and to are days, to not before from");
        else { if (v.from !== prev + 1) p.push(w + ": its window must start the day after the last one ends"); prev = v.to; }
        (v.items || []).forEach(function (x, i) { if (!x.t) p.push(w + " item " + (i + 1) + ": text missing"); refList(w + " item " + (i + 1), x.refs, false); });
        (v.links || []).forEach(function (l) { link(w, l); });
      });
      if (!Array.isArray(a.every) || !a.every.length) p.push("antenatal: the every-visit list is required");
      (a.every || []).forEach(function (x, i) { if (!x.t) p.push("every visit " + (i + 1) + ": text missing"); refList("every visit " + (i + 1), x.refs, false); });
    }
    (d.navigator || []).forEach(function (n, i) {
      var w = "problem " + (n.title || i + 1);
      if (!n.title || !n.group || !Array.isArray(n.links) || !n.links.length) p.push(w + ": title, group and links are required");
      (n.links || []).forEach(function (l) { link(w, l); });
    });
    if (d.mecRefs) refList("contraception table", d.mecRefs, false);
    (d.calcGroups || []).forEach(function (g) { (g.tools || []).forEach(function (id) { if (!has("tools", id)) p.push("calculators " + g.title + ": unknown tool " + id); }); });
    (d.explorers || []).forEach(function (id) { if (!has("explorers", id)) p.push("explorers: unknown " + id); });
    if (d.dating && d.dating.tool && !has("tools", d.dating.tool)) p.push("dating: unknown tool " + d.dating.tool);
    (d.apps || []).forEach(function (l, i) {
      if (!l || !Object.prototype.hasOwnProperty.call(APPK, l.kind)) return p.push("app " + (i + 1) + ": unknown kind");
      if (!l.line) p.push("app " + l.title + ": a line is required");
      appLink("app " + (l.title || i + 1), l, false);
    });
    (d.appCalcs || []).forEach(function (g) {
      if (!g.group || !Array.isArray(g.ids) || !g.ids.length) p.push("app calculators: group and ids are required");
      (g.ids || []).forEach(function (x) {
        if (!Array.isArray(x) || x.length !== 2 || !x[0] || !x[1]) return p.push("app calculators " + g.group + ": each is [id, title]");
        if (!has("calc", x[0])) p.push("app calculators " + g.group + ": unknown calc " + x[0]);
      });
    });
    (d.drugChips || []).forEach(function (n) { if (!n || !has("drugs", n)) p.push("drug chips: unknown drug " + n); });
    return p;
  }

  var API = { dayNum: dayNum, dayStr: dayStr, dating: dating, fmtDate: fmtDate, matches: matches, visitAt: visitAt, validate: validate };
  if (node) { module.exports = API; return; }
  G.TOKOS_CLINIC = API;

  /* ================= the Clinic home ================= */
  var host = G.TOKOS;
  if (!host || !host.registerHome || !G.document) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, ico = I.ico;

  function T(en, hi) { return { en: en, hi: hi }; }
  var STR = {
    clinic: T("Clinic", "क्लिनिक"),
    clinicLine: T("Bedside: emergencies, doses, calculators", "बेडसाइड: आपात स्थिति, खुराक, कैलकुलेटर"),
    sub: T("Bedside reference", "बेडसाइड संदर्भ"),
    search: T("Search emergencies, references, calculators", "आपात स्थिति, संदर्भ, कैलकुलेटर खोजें"),
    noHits: T("Nothing matches. Try another word.", "कुछ नहीं मिला। कोई दूसरा शब्द आज़माएँ।"),
    emerg: T("Emergencies", "आपात स्थिति"),
    dating: T("Dates", "तिथियाँ"),
    lmp: T("First day of last period (LMP)", "अंतिम माहवारी का पहला दिन (LMP)"),
    ga: T("Gestational age today: {w} weeks {d} days", "आज गर्भावधि: {w} सप्ताह {d} दिन"),
    edd: T("EDD: {e}", "प्रसव की अनुमानित तिथि (EDD): {e}"),
    future: T("That date is after today.", "यह तिथि आज के बाद की है।"),
    far: T("That is more than 44 weeks ago. Check the date.", "यह 44 सप्ताह से पहले की है। तिथि जाँचें।"),
    bad: T("Enter a date.", "तिथि दर्ज करें।"),
    eddTool: T("Full EDD calculator", "पूरा EDD कैलकुलेटर"),
    quick: T("Quick reference", "त्वरित संदर्भ"),
    calcs: T("Calculators", "कैलकुलेटर"),
    explore: T("Bedside explorers", "बेडसाइड एक्सप्लोरर"),
    recognise: T("Recognise", "पहचानें"),
    steps: T("Steps", "कदम"),
    drugs: T("Drugs and doses", "दवाएँ और खुराक"),
    caution: T("Caution", "सावधानी"),
    reference: T("Reference", "संदर्भ"),
    refShort: T("Ref", "संदर्भ"),
    drill: T("Practise the drill", "ड्रिल का अभ्यास करें"),
    openTool: T("Open the calculator", "कैलकुलेटर खोलें"),
    backClinic: T("Back to Clinic", "क्लिनिक पर वापस"),
    loading: T("Loading the clinic", "क्लिनिक लोड हो रहा है"),
    loadErr: T("The clinic could not load. Check your connection and try again.", "क्लिनिक लोड नहीं हो सका। अपना कनेक्शन जाँचें और फिर से कोशिश करें।"),
    retry: T("Try again", "फिर से कोशिश करें"),
    note: T("Values checked against the named guidelines on {d}. A draft awaiting review by an obstetrician: follow your unit's protocol.",
      "मान {d} को नामित दिशानिर्देशों से जाँचे गए। प्रसूति विशेषज्ञ की समीक्षा बाकी है: अपनी यूनिट के प्रोटोकॉल का पालन करें।"),
    visits: T("Antenatal visits", "प्रसवपूर्व जाँच"),
    every: T("Every visit checklist", "हर जाँच की सूची"),
    everyLine: T("BP, urine, fundal height, movements", "BP, मूत्र, फंडल ऊँचाई, गतिविधि"),
    dueNow: T("Due now", "अभी देय"),
    nextVisit: T("Next", "अगली"),
    visitNote: T("Visit for {g} weeks", "{g} सप्ताह की जाँच"),
    prevV: T("Previous visit", "पिछली जाँच"),
    nextV: T("Next visit", "अगली जाँच"),
    ticks: T("Ticks are not saved. Nothing about the patient is stored.", "टिक सहेजे नहीं जाते। मरीज़ की कोई जानकारी संग्रहीत नहीं होती।"),
    clearTicks: T("Clear ticks", "टिक हटाएँ"),
    related: T("Related", "संबंधित"),
    problems: T("By problem", "समस्या के अनुसार"),
    mecTitle: T("Contraception by condition", "स्थिति के अनुसार गर्भनिरोधक"),
    mecLine: T("All six methods for one condition (US MEC 2024)", "एक स्थिति के लिए सभी छह विधियाँ (US MEC 2024)"),
    condition: T("Condition", "स्थिति"),
    initCont: T("{i} to start, {c} to continue", "शुरू करने पर {i}, जारी रखने पर {c}"),
    notClassified: T("Not classified for this row", "इस पंक्ति के लिए वर्गीकृत नहीं"),
    clar: T("see the chart's note", "चार्ट का नोट देखें"),
    categories: T("Categories", "श्रेणियाँ"),
    whoNote: T("India follows WHO MEC 2015, and some categories differ from US MEC.", "भारत WHO MEC 2015 अपनाता है, और कुछ श्रेणियाँ US MEC से अलग हैं।"),
    copy: T("Copy", "कॉपी करें"),
    copied: T("Copied", "कॉपी हो गया"),
    across: T("Across StewardMD", "StewardMD में और"),
    acrossCalcs: T("More calculators", "और कैलकुलेटर"),
    drugTitle: T("Drugs in pregnancy and breastfeeding", "गर्भावस्था और स्तनपान में दवाएँ"),
    drugLine: T("Search the StewardMD drug database", "StewardMD दवा डेटाबेस में खोजें"),
    drugSearch: T("Search a drug by name or class", "नाम या वर्ग से दवा खोजें"),
    drugCommon: T("Common in obstetrics and gynaecology", "प्रसूति और स्त्री रोग में आम"),
    drugNone: T("No drug matches. Try another spelling.", "कोई दवा नहीं मिली। दूसरी वर्तनी आज़माएँ।"),
    drugLoading: T("Looking up the drug", "दवा खोजी जा रही है"),
    drugMissing: T("The drug database has no pregnancy or breastfeeding entry for this drug.", "इस दवा के लिए दवा डेटाबेस में गर्भावस्था या स्तनपान की जानकारी नहीं है।"),
    drugErr: T("The drug could not load. Check your connection and try again.", "दवा लोड नहीं हो सकी। अपना कनेक्शन जाँचें और फिर से कोशिश करें।"),
    drugClass: T("Class", "वर्ग"),
    preg: T("Pregnancy", "गर्भावस्था"),
    lact: T("Breastfeeding", "स्तनपान"),
    drugPage: T("Open the full drug page", "दवा का पूरा पेज खोलें"),
    drugFoot: T("From the StewardMD drug database, built from the drug label. Check the current label and your unit's protocol before prescribing.",
      "StewardMD दवा डेटाबेस से, जो दवा के लेबल पर आधारित है। लिखने से पहले वर्तमान लेबल और अपनी यूनिट का प्रोटोकॉल देखें।"),
    board: T("Patient board", "मरीज़ बोर्ड"),
    boardLine: T("Your shift list, on this phone only", "आपकी शिफ्ट सूची, केवल इस फ़ोन पर"),
    boardWarn: T("Saved on this phone only and never synced. It clears itself 48 hours after each entry. Use a bed number or initials, never a name.",
      "केवल इस फ़ोन पर सहेजा जाता है, कभी सिंक नहीं होता। हर प्रविष्टि 48 घंटे बाद अपने आप हट जाती है। बेड नंबर या आद्याक्षर लिखें, नाम कभी नहीं।"),
    boardLabel: T("Bed or initials", "बेड या आद्याक्षर"),
    boardLmp: T("LMP (optional)", "LMP (वैकल्पिक)"),
    boardNote: T("Note (optional)", "नोट (वैकल्पिक)"),
    boardAdd: T("Add to the board", "बोर्ड में जोड़ें"),
    boardEmpty: T("Nobody on the board yet.", "बोर्ड पर अभी कोई नहीं।"),
    boardRemove: T("Remove", "हटाएँ"),
    boardClear: T("Clear the board", "बोर्ड साफ़ करें"),
    boardFull: T("The board holds 30 entries. Remove one first.", "बोर्ड में 30 प्रविष्टियाँ आती हैं। पहले एक हटाएँ।"),
    boardNeed: T("Enter a bed number or initials.", "बेड नंबर या आद्याक्षर दर्ज करें।"),
    boardGa: T("{w} weeks {d} days", "{w} सप्ताह {d} दिन"),
    boardOff: T("This phone cannot save the board.", "यह फ़ोन बोर्ड सहेज नहीं सकता।"),
    reviewed: T("Reviewed by {r}. Follow your unit's protocol.", "{r} द्वारा समीक्षित। अपनी यूनिट के प्रोटोकॉल का पालन करें।"),
    enNote: T("", "क्लिनिकल पाठ अंग्रेज़ी में है, ताकि खुराक दिशानिर्देश के शब्दों से मेल खाए।")
  };
  function L() { return I.lang(); }
  function s(key, v) {
    var o = STR[key];
    return esc(o ? (o[L()] || o.en) : key).replace(/\{(\w)\}/g, function (m, x) { return v && v[x] != null ? esc(v[x]) : m; });
  }
  function en(text) { return L() === "hi" ? '<span lang="en">' + esc(text) + "</span>" : esc(text); }

  function enabled() {
    try {
      var q = (G.location.search.match(/[?&]tokosclinic=([^&]+)/) || [])[1];
      if (q != null) return !(q === "0" || q === "off" || q === "false");
      return G.localStorage.getItem("smd_tokos_clinic") !== "0";
    } catch (e) { return true; }
  }

  function more() {
    try {
      var q = (G.location.search.match(/[?&]tokosmore=([^&]+)/) || [])[1];
      if (q != null) return !(q === "0" || q === "off" || q === "false");
      return G.localStorage.getItem("smd_tokos_clinic_more") !== "0";
    } catch (e) { return true; }
  }
  function flag(param, key) {
    try {
      var q = (G.location.search.match(new RegExp("[?&]" + param + "=([^&]+)")) || [])[1];
      if (q != null) return !(q === "0" || q === "off" || q === "false");
      return G.localStorage.getItem(key) !== "0";
    } catch (e) { return true; }
  }
  // The links into the rest of StewardMD, the drug finder and the newer reference cards (smd_tokos_clinic_wide "0" hides them).
  function wide() { return more() && flag("tokoswide", "smd_tokos_clinic_wide"); }
  function boardOn() { return wide() && flag("tokosboard", "smd_tokos_board"); }
  function mecModel() { var m = G.TOKOS_MODELS && G.TOKOS_MODELS.mec; return m && m.matrix && m.inputs && m.inputs[0] ? m : null; }

  var C = { data: null, loading: null, err: false, q: "" };
  function known() {
    return {
      tools: host._tools.map(function (x) { return x.id; }),
      drills: host._sims.map(function (x) { return x.id; }),
      explorers: host._explore.map(function (x) { return x.id; }),
      mec: mecModel() ? mecModel().inputs[0].options.map(function (o) { return o.value; }) : []
    };
  }
  function load() {
    if (C.loading) return C.loading;
    C.err = false;
    C.loading = I.getJSON("clinic.json").then(function (d) {
      C.data = d;
      // The Review Desk ledger: a card a named reviewer approved says so. A missing ledger changes nothing.
      return Promise.resolve(I.getJSON("reviews.json")).then(function (r) { C.ledger = (r && r.items) || {}; }, function () { C.ledger = {}; }).then(function () { return d; });
    }, function () { C.err = true; C.loading = null; return null; });
    return C.loading;
  }
  function onClinic() { return I.root() && st.view === "hub" && st.prefs && st.prefs.tab === "clinic"; }
  function todayStr() { var x = new Date(); return x.getFullYear() + "-" + ("0" + (x.getMonth() + 1)).slice(-2) + "-" + ("0" + x.getDate()).slice(-2); }
  function tool(id) { for (var i = 0; i < host._tools.length; i++) if (host._tools[i].id === id) return host._tools[i]; return null; }
  function sim(id) { for (var i = 0; i < host._sims.length; i++) if (host._sims[i].id === id) return host._sims[i]; return null; }
  function exp(id) { for (var i = 0; i < host._explore.length; i++) if (host._explore[i].id === id) return host._explore[i]; return null; }
  function em(id) { var r = null; (C.data.emergencies || []).forEach(function (x) { if (x.id === id) r = x; }); return r; }
  function qref(id) { var r = null; (C.data.quick || []).forEach(function (x) { if (x.id === id) r = x; }); return r; }
  function plain(o) { return o && typeof o === "object" ? (o.en || "") + " " + (o.hi || "") : String(o || ""); }

  function frame(sub, body, focusSel) {
    I.paint(I.markTop(sub) + '<div class="sp-scroll sp-pad"><div class="sp-col tcl">' + (host._learn ? host._learn.tabs("clinic") : "") + body + "</div></div>", focusSel);
  }
  function render(focusSel) {
    st.view = "hub";
    if (!C.data) {
      if (C.err) {
        return frame(s("sub"), '<div class="sp-err" role="alert"><p>' + s("loadErr") + '</p><button type="button" class="sp-btn pri" data-act="tclretry">' +
          ico("refresh") + " " + s("retry") + "</button></div>", "[data-act=tclretry]");
      }
      frame(s("sub"), '<div class="sp-loading" aria-busy="true"><span class="sp-sk sp-sk-a"></span><span class="sp-sk sp-sk-b"></span><span class="sp-sr" role="status">' + s("loading") + "</span></div>", focusSel);
      load().then(function () { if (onClinic()) render(focusSel); });
      return;
    }
    var d = C.data;
    var grid = (d.emergencies || []).map(function (e) {
      var k = [e.title, e.line, e.id, e.recognise].concat((e.drugs || []).map(function (x) { return x.name; }), e.steps.map(function (x) { return x.t; })).join(" ");
      return '<li data-k="' + esc(k) + '"><button type="button" class="tcl-em" data-act="tclem" data-t="' + esc(e.id) + '">' +
        '<span class="tcl-em-i" aria-hidden="true">' + (ico(e.icon) || ico("siren")) + "</span><b>" + en(e.title) + "</b><span>" + en(e.line) + "</span></button></li>";
    }).join("");
    var dt = d.dating ? '<section class="tcl-date" data-sec="1" aria-labelledby="tclDateH"><h2 class="sp-h2" id="tclDateH">' + s("dating") + "</h2>" +
      '<div class="tcl-date-b" data-k="dates lmp edd gestational age due date naegele"><label for="tclLmp">' + s("lmp") + "</label>" +
      '<input type="date" id="tclLmp" max="' + todayStr() + '" value="' + esc(C.lmp || "") + '">' +
      '<p class="tcl-date-out" id="tclDateOut" role="status" aria-live="polite">' + datingHtml() + "</p>" +
      '<p class="sp-small">' + en(d.dating.note) + "</p>" +
      (d.dating.tool && tool(d.dating.tool) ? '<button type="button" class="sp-btn sec" data-act="tcltool" data-t="' + esc(d.dating.tool) + '">' + ico("calc") + " " + s("eddTool") + "</button>" : "") +
      "</div></section>" : "";
    var groups = [];
    (d.quick || []).forEach(function (q) { if (groups.indexOf(q.group) < 0) groups.push(q.group); });
    var quick = groups.map(function (g) {
      return '<h3 class="tcl-h3">' + en(g) + '</h3><ul class="sp-rows">' + d.quick.filter(function (q) { return q.group === g; }).map(function (q) {
        var k = q.title + " " + g + " " + q.rows.map(function (r) { return r.join(" "); }).join(" ");
        return I.row("tclref", ' data-t="' + esc(q.id) + '"', I.tile("list"), en(q.title), en(q.rows[0][0] + ": " + q.rows[0][1]), "").replace("<li>", '<li data-k="' + esc(k) + '">');
      }).join("") + (g === "Gynaecology" && more() && mecModel() ? I.row("tclmec", "", I.tile("shield"), s("mecTitle"), s("mecLine"), "")
        .replace("<li>", '<li data-k="contraception mec eligibility iud implant dmpa pill combined condition ' + esc(plain(STR.mecTitle)) + '">') : "") + "</ul>";
    }).join("");
    var calcs = (d.calcGroups || []).map(function (g) {
      var rows = g.tools.map(tool).filter(Boolean).map(function (x) {
        return I.row("tcltool", ' data-t="' + esc(x.id) + '"', I.tile(x.icon || "calc"), I.tx(x.title), x.sub ? I.tx(x.sub) : "", "")
          .replace("<li>", '<li data-k="' + esc(plain(x.title) + " " + plain(x.sub) + " " + g.title + " " + x.id) + '">');
      }).join("");
      return rows ? '<h3 class="tcl-h3">' + en(g.title) + '</h3><ul class="sp-rows">' + rows + "</ul>" : "";
    }).join("");
    var exs = (d.explorers || []).map(exp).filter(Boolean).map(function (x) {
      return I.row("exopen", ' data-x="' + esc(x.id) + '"', I.tile(x.icon || "compass"), I.tx(x.title), I.tx(x.line), "")
        .replace("<li>", '<li data-k="' + esc(plain(x.title) + " " + plain(x.line)) + '">');
    }).join("");
    var an = more() && d.antenatal ? '<section data-sec="1" aria-labelledby="tclAnH"><h2 class="sp-h2" id="tclAnH">' + s("visits") + '</h2><ul class="sp-rows">' +
      I.row("tclevery", "", I.tile("check"), s("every"), s("everyLine"), "").replace("<li>", '<li data-k="' + esc("every visit checklist bp blood pressure urine protein fundal height sfh fetal movements " + plain(STR.every)) + '">') +
      d.antenatal.visits.map(function (v) {
        var due = dueVisit(), tag = due && due.v.id === v.id ? ' <span class="tcl-due">' + s(due.now ? "dueNow" : "nextVisit") + "</span>" : "";
        var k = "antenatal visit schedule " + v.title + " " + v.when + " " + v.items.map(function (x) { return x.t; }).join(" ");
        return I.row("tclvisit", ' data-t="' + esc(v.id) + '"', I.tile("pregnant"), en(v.title) + tag, en(v.when), "").replace("<li>", '<li data-k="' + esc(k) + '">');
      }).join("") + "</ul></section>" : "";
    var navGroups = [];
    if (more()) (d.navigator || []).forEach(function (n) { if (navGroups.indexOf(n.group) < 0) navGroups.push(n.group); });
    var nav = navGroups.map(function (g) {
      var rows = d.navigator.map(function (n, i) {
        if (n.group !== g) return "";
        var names = n.links.map(linkName).filter(Boolean);
        if (!names.length) return "";
        return I.row("tclprob", ' data-t="' + i + '"', I.tile("compass"), en(n.title), names.join(", "), "").replace("<li>", '<li data-k="' + esc(n.title + " " + g + " " + names.join(" ")) + '">');
      }).join("");
      return rows ? '<h3 class="tcl-h3">' + en(g) + '</h3><ul class="sp-rows">' + rows + "</ul>" : "";
    }).join("");
    var wideHtml = wide() ? acrossHtml(d) : "";
    var boardRow = boardOn() ? '<section data-sec="1" aria-labelledby="tclBdH"><h2 class="sp-h2" id="tclBdH">' + s("board") + '</h2><ul class="sp-rows">' +
      I.row("tclboard", "", I.tile("user"), s("board"), s("boardLine") + boardCount(), "").replace("<li>", '<li data-k="' + esc("patient board shift list handover beds " + plain(STR.board)) + '">') + "</ul></section>" : "";
    var drugRow = wide() && drugOn() ? '<section data-sec="1" aria-labelledby="tclDrH"><h2 class="sp-h2" id="tclDrH">' + s("drugTitle") + '</h2><ul class="sp-rows">' +
      I.row("tcldrugs", "", I.tile("drug"), s("drugTitle"), s("drugLine"), "").replace("<li>", '<li data-k="' + esc("drugs medicines pregnancy breastfeeding lactation safety category " + (d.drugChips || []).join(" ") + " " + plain(STR.drugTitle)) + '">') + "</ul></section>" : "";
    I.root() && G.document.documentElement.classList.remove("tcl-lift");
    frame(s("sub"),
      '<div class="tcl-search"><span aria-hidden="true">' + ico("search") + '</span><input type="search" id="tclQ" autocomplete="off" aria-label="' + s("search") +
        '" placeholder="' + s("search") + '" value="' + esc(C.q) + '"></div>' +
      '<p class="tcl-none sp-mut" id="tclNone" role="status" hidden>' + s("noHits") + "</p>" +
      (L() === "hi" ? '<p class="sp-small tcl-ennote">' + s("enNote") + "</p>" : "") +
      '<section data-sec="1" aria-labelledby="tclEmH"><h2 class="sp-h2" id="tclEmH">' + s("emerg") + '</h2><ul class="tcl-grid">' + grid + "</ul></section>" +
      dt + boardRow + an +
      (quick ? '<section data-sec="1" aria-labelledby="tclQrH"><h2 class="sp-h2" id="tclQrH">' + s("quick") + "</h2>" + quick + "</section>" : "") +
      (calcs ? '<section data-sec="1" aria-labelledby="tclCaH"><h2 class="sp-h2" id="tclCaH">' + s("calcs") + "</h2>" + calcs + "</section>" : "") +
      (nav ? '<section data-sec="1" aria-labelledby="tclPrH"><h2 class="sp-h2" id="tclPrH">' + s("problems") + "</h2>" + nav + "</section>" : "") +
      drugRow + wideHtml +
      (exs ? '<section data-sec="1" aria-labelledby="tclExH"><h2 class="sp-h2" id="tclExH">' + s("explore") + '</h2><ul class="sp-rows">' + exs + "</ul></section>" : "") +
      '<p class="sp-note">' + s("note", { d: fmtDate(d.checked) }) + "</p>", focusSel);
    wire();
  }
  function datingHtml() {
    if (!C.lmp) return "";
    var r = dating(C.lmp, todayStr());
    if (r.err) return s(r.err);
    var due = dueVisit();
    return "<b>" + s("ga", { w: r.weeks, d: r.days }) + "</b><br>" + s("edd", { e: fmtDate(r.edd) }) +
      (due ? '<br><button type="button" class="sp-btn sec tcl-duebtn" data-act="tclvisit" data-t="' + esc(due.v.id) + '">' + ico("pregnant") + " " +
        s(due.now ? "dueNow" : "nextVisit") + ": " + en(due.v.title) + "</button>" : "");
  }
  // The visit due now (or next) for the LMP entered, or null with no LMP, no schedule, or the newer parts switched off.
  function dueVisit() {
    if (!C.lmp || !C.data || !C.data.antenatal || !more()) return null;
    var r = dating(C.lmp, todayStr());
    if (r.err) return null;
    var x = visitAt(r.weeks * 7 + r.days, C.data.antenatal.visits);
    return x ? { v: C.data.antenatal.visits[x.i], now: x.now } : null;
  }
  // The display name of a link, or "" when what it points at is not in the app (so it is left out, never a dead button).
  var APP_ICON = { calc: "calc", proto: "book", path: "route", kit: "steth", neo: "baby", drug: "drug", adultref: "flask" };
  function isApp(k) { return Object.prototype.hasOwnProperty.call(APP_ICON, k); }
  function drugOn() { return !!((G.MEDAPI && G.MEDAPI.structured) || (G.SMD_OFFLINE_CLINICAL && G.SMD_OFFLINE_CLINICAL.structured)); }
  // Whether the part of StewardMD a link opens is in this build (and switched on); a link to a missing part is left out.
  function appOn(k) {
    try {
      if (!wide()) return false;
      if (k === "calc") return !!(G.MEDCALC && G.MEDCALC.open);
      if (k === "proto") return !!(G.SMD_KBPROTO && G.SMD_KBPROTO.open);
      if (k === "path") return !!(G.SMD_WS && G.SMD_WS.openSpecialty);
      if (k === "kit") return !!(G.SMD_KITS && G.SMD_KITS.open && (!G.SMD_KITS.on || G.SMD_KITS.on()));
      if (k === "neo") return !!(G.SMD_NEO_HUB && G.SMD_NEO_HUB.open && (!G.SMD_NEO_HUB.on || G.SMD_NEO_HUB.on()));
      if (k === "drug") return drugOn();
      if (k === "adultref") return !!(G.SMD_ADULT_REF && G.SMD_ADULT_REF.open);
    } catch (e) {}
    return false;
  }
  function linkName(l) {
    if (isApp(l.kind)) return appOn(l.kind) ? l.title : "";
    var x = l.kind === "ref" ? qref(l.id) : l.kind === "em" ? em(l.id) : l.kind === "tool" ? tool(l.id) : l.kind === "drill" ? sim(l.id) : l.kind === "explorer" ? exp(l.id) : null;
    if (l.kind === "mec") return mecModel() ? D_t(STR.mecTitle) : "";
    if (!x) return "";
    return l.kind === "ref" || l.kind === "em" ? x.title : D_t(x.title);
  }
  function linkBtn(l) {
    var name = linkName(l);
    if (!name) return "";
    if (isApp(l.kind)) return appBtn(l, "sp-btn sec sp-wide");
    var act = { ref: "tclref", em: "tclem", tool: "tcltool", drill: "tcldrill", explorer: "exopen", mec: "tclmec" }[l.kind];
    var icon = { ref: "list", em: "siren", tool: "calc", drill: "target", explorer: "compass", mec: "shield" }[l.kind];
    return '<button type="button" class="sp-btn sec sp-wide" data-act="' + act + '" ' + (l.kind === "explorer" ? "data-x" : "data-t") + '="' + esc(l.id) + '">' +
      ico(icon) + " " + (l.kind === "ref" || l.kind === "em" ? en(name) : esc(name)) + "</button>";
  }
  function linksHtml(list) {
    var b = (list || []).map(linkBtn).join("");
    return b ? '<h2 class="sp-h2">' + s("related") + '</h2><div class="tcl-acts tcl-links">' + b + "</div>" : "";
  }
  function wire() {
    var q = G.document.getElementById("tclQ"), lmp = G.document.getElementById("tclLmp");
    if (q) { q.addEventListener("input", function () { C.q = q.value; filter(); }); if (C.q) filter(); }
    if (lmp) lmp.addEventListener("change", function () { C.lmp = lmp.value; render("#tclLmp"); });
  }
  function filter() {
    var el = I.root(), any = false;
    if (!el) return;
    Array.prototype.forEach.call(el.querySelectorAll(".tcl [data-k]"), function (x) { x.hidden = !matches(C.q, x.getAttribute("data-k")); });
    Array.prototype.forEach.call(el.querySelectorAll(".tcl [data-sec]"), function (sec) {
      var shown = Array.prototype.some.call(sec.querySelectorAll("[data-k]"), function (x) { return !x.hidden; });
      sec.hidden = !shown; if (shown) any = true;
      Array.prototype.forEach.call(sec.querySelectorAll("ul"), function (ul) {
        var vis = Array.prototype.some.call(ul.children, function (x) { return !x.hidden; }), h = ul.previousElementSibling;
        ul.hidden = !vis; if (h && h.classList.contains("tcl-h3")) h.hidden = !vis;
      });
    });
    var n = G.document.getElementById("tclNone");
    if (n) n.hidden = any;
  }

  /* ---------- emergency and reference cards ---------- */
  function refChips(list) {
    if (!list || !list.length) return "";
    return ' <span class="tcl-ref">' + s("refShort") + ": " + list.map(function (k) { return esc(C.data.refs[k].short); }).join(", ") + "</span>";
  }
  function refSection(keys) {
    var seen = [];
    keys.forEach(function (k) { if (seen.indexOf(k) < 0 && C.data.refs[k]) seen.push(k); });
    if (!seen.length) return "";
    return '<h2 class="sp-h2">' + s("reference") + '</h2><ul class="sp-sources">' + seen.map(function (k) {
      var r = C.data.refs[k];
      return '<li><a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + en(r.label) + "</a></li>";
    }).join("") + "</ul>";
  }
  // foot: the closing line; by default the "checked against the guidelines" note, or the reviewer's name once the
  // Review Desk ledger marks this item (reviewId) reviewed.
  function card(view, again, title, sub, body, focusSel, foot, reviewId) {
    I.leave();
    st.view = view; st.again = again;
    var r = reviewId && C.ledger && C.ledger[reviewId];
    var note = foot != null ? foot : r && r.status === "reviewed" && r.reviewer ? s("reviewed", { r: r.reviewer }) : s("note", { d: fmtDate(C.data.checked) });
    I.paint(I.top(D_t(STR.backClinic), en(title), sub ? en(sub) : "", I.langBtn()) +
      '<div class="sp-scroll sp-pad"><div class="sp-col tcl tcl-card">' + (L() === "hi" ? '<p class="sp-small tcl-ennote">' + s("enNote") + "</p>" : "") + body +
      (note ? '<p class="sp-note">' + note + "</p>" : "") + "</div></div>", focusSel);
  }
  function D_t(o) { return o[L()] || o.en; }
  function openEm(id, focusSel) {
    var e = C.data && em(id);
    if (!e) return;
    var keys = (e.recogniseRefs || []).slice();
    var steps = e.steps.map(function (x) { keys = keys.concat(x.refs); return "<li>" + en(x.t) + refChips(x.refs) + "</li>"; }).join("");
    var drugs = (e.drugs || []).map(function (x) {
      keys = keys.concat(x.refs);
      return '<li class="tcl-drug"><b>' + en(x.name) + "</b>" + (more() ? copyBtn(x.name + ": " + x.dose) : "") + "<p>" + en(x.dose) + refChips(x.refs) + "</p>" +
        (x.caution ? '<p class="tcl-caution"><span aria-hidden="true">' + ico("warn") + "</span><b>" + s("caution") + ":</b> " + en(x.caution) + "</p>" : "") + "</li>";
    }).join("");
    var acts = (e.drill && sim(e.drill) ? '<button type="button" class="sp-btn pri sp-wide" data-act="tcldrill" data-t="' + esc(e.drill) + '">' + ico("target") + " " + s("drill") + "</button>" : "") +
      (e.tool && tool(e.tool) ? '<button type="button" class="sp-btn sec sp-wide" data-act="tcltool" data-t="' + esc(e.tool) + '">' + ico("calc") + " " + s("openTool") + "</button>" : "");
    card("tclem", function (f) { openEm(id, f); }, e.title, e.line,
      '<section class="tcl-recog"><h2 class="sp-h2">' + s("recognise") + "</h2><p>" + en(e.recognise) + refChips(e.recogniseRefs) + "</p></section>" +
      '<h2 class="sp-h2">' + s("steps") + '</h2><ol class="tcl-steps">' + steps + "</ol>" +
      (drugs ? '<h2 class="sp-h2">' + s("drugs") + '</h2><ul class="tcl-drugs">' + drugs + "</ul>" : "") +
      (acts ? '<div class="tcl-acts">' + acts + "</div>" : "") + refSection(keys), focusSel, null, "clinic-em-" + id);
  }
  function openRef(id, focusSel) {
    var q = C.data && qref(id);
    if (!q) return;
    var rows = q.rows.map(function (r) { return '<tr><th scope="row">' + en(r[0]) + "</th><td>" + en(r[1]) + "</td></tr>"; }).join("");
    card("tclref", function (f) { openRef(id, f); }, q.title, q.group,
      '<table class="tcl-table"><tbody>' + rows + "</tbody></table>" +
      ((q.tool && tool(q.tool)) || (q.drill && sim(q.drill)) ? '<div class="tcl-acts">' +
        (q.tool && tool(q.tool) ? '<button type="button" class="sp-btn sec sp-wide" data-act="tcltool" data-t="' + esc(q.tool) + '">' + ico("calc") + " " + s("openTool") + "</button>" : "") +
        (q.drill && sim(q.drill) ? '<button type="button" class="sp-btn sec sp-wide" data-act="tcldrill" data-t="' + esc(q.drill) + '">' + ico("target") + " " + s("drill") + "</button>" : "") +
        "</div>" : "") +
      refSection(q.refs), focusSel, null, "clinic-ref-" + id);
  }

  function copyBtn(text) {
    return '<button type="button" class="tcl-copy" data-act="tclcopy" data-c="' + esc(text) + '" aria-label="' + s("copy") + ": " + esc(text) + '">' + ico("copy") + "<span>" + s("copy") + "</span></button>";
  }
  function visitCard(id, focusSel) {
    var a = C.data && C.data.antenatal, list = a ? a.visits : [], i = -1;
    list.forEach(function (v, k) { if (v.id === id) i = k; });
    if (i < 0) return;
    var v = list[i], keys = [], due = dueVisit();
    var items = v.items.map(function (x) { keys = keys.concat(x.refs); return "<li>" + en(x.t) + refChips(x.refs) + "</li>"; }).join("");
    var nav = (i > 0 ? '<button type="button" class="sp-btn sec" data-act="tclvisit" data-t="' + esc(list[i - 1].id) + '">' + s("prevV") + ": " + en(list[i - 1].title) + "</button>" : "") +
      (i < list.length - 1 ? '<button type="button" class="sp-btn sec" data-act="tclvisit" data-t="' + esc(list[i + 1].id) + '">' + s("nextV") + ": " + en(list[i + 1].title) + "</button>" : "");
    card("tclvisit", function (f) { visitCard(id, f); }, v.title, v.when,
      (due && due.v.id === v.id ? '<p class="tcl-due tcl-due-b">' + s(due.now ? "dueNow" : "nextVisit") + "</p>" : "") +
      '<ul class="tcl-items">' + items + "</ul>" +
      '<p class="sp-small">' + s("every") + ": " + '<button type="button" class="tcl-inl" data-act="tclevery">' + s("everyLine") + "</button></p>" +
      linksHtml(v.links) + '<div class="tcl-vnav">' + nav + "</div>" +
      '<p class="sp-small">' + en(a.note) + refChips(a.noteRefs) + "</p>" + refSection(keys.concat(a.noteRefs || [])), focusSel, null, "clinic-antenatal");
  }
  function everyCard(focusSel) {
    var a = C.data && C.data.antenatal;
    if (!a) return;
    var keys = [];
    var items = a.every.map(function (x, i) {
      keys = keys.concat(x.refs);
      return '<li><label for="tclTick' + i + '"><input type="checkbox" id="tclTick' + i + '"><span>' + en(x.t) + refChips(x.refs) + "</span></label></li>";
    }).join("");
    card("tclevery", function (f) { everyCard(f); }, D_t(STR.every), "",
      '<ul class="tcl-tick">' + items + "</ul>" + '<p class="sp-small">' + s("ticks") + "</p>" +
      '<div class="tcl-acts"><button type="button" class="sp-btn sec sp-wide" data-act="tclclear">' + ico("refresh") + " " + s("clearTicks") + "</button></div>" +
      refSection(keys), focusSel, null, "clinic-antenatal");
  }
  function mecCard(cond, focusSel) {
    var M = mecModel();
    if (!M) return;
    var opts = M.inputs[0].options, want = cond || C.mec, r = want ? M.matrix(want) : { ok: false };
    if (!r.ok) { want = opts[0].value; r = M.matrix(want); }
    C.mec = want;
    var cat = M.categories || {};
    var rows = r.cells.map(function (c) {
      var v = c.i === null ? s("notClassified") : c.i === c.c ? esc(c.i) : s("initCont", { i: c.i, c: c.c });
      return '<tr class="tcl-b-' + (c.band || "none") + '"><th scope="row">' + I.tx(c.label) + '</th><td><b class="tcl-cat">' + v + "</b>" +
        (c.star ? ' <span class="tcl-ref">' + s("clar") + "</span>" : "") + "</td></tr>";
    }).join("");
    var legend = [1, 2, 3, 4].filter(function (k) { return cat[k]; }).map(function (k) {
      return '<li><b class="tcl-cat tcl-b-' + (k === 1 ? "normal" : k === 4 ? "danger" : "caution") + '">' + k + "</b> " + esc(L() === "hi" ? cat[k][1] : cat[k][0]) + "</li>";
    }).join("");
    card("tclmec", function (f) { mecCard(C.mec, f); }, D_t(STR.mecTitle), D_t(STR.mecLine),
      '<label class="tcl-lab" for="tclMec">' + s("condition") + '</label><select id="tclMec" class="tcl-sel">' + opts.map(function (o) {
        return '<option value="' + esc(o.value) + '"' + (o.value === C.mec ? " selected" : "") + ">" + I.tx(o.label) + "</option>";
      }).join("") + "</select>" +
      '<table class="tcl-table tcl-mec" aria-live="polite"><tbody>' + rows + "</tbody></table>" +
      '<h2 class="sp-h2">' + s("categories") + '</h2><ul class="tcl-legend">' + legend + "</ul>" +
      '<p class="sp-small">' + s("whoNote") + "</p>" +
      (tool("mec") ? '<div class="tcl-acts"><button type="button" class="sp-btn sec sp-wide" data-act="tcltool" data-t="mec">' + ico("calc") + " " + s("openTool") + "</button></div>" : "") +
      refSection(C.data.mecRefs || []), focusSel);
    var sel = G.document.getElementById("tclMec");
    if (sel) sel.addEventListener("change", function () { mecCard(sel.value, "#tclMec"); });
  }
  function probCard(i, focusSel) {
    var n = C.data && C.data.navigator && C.data.navigator[i];
    if (!n) return;
    card("tclprob", function (f) { probCard(i, f); }, n.title, n.group, '<div class="tcl-acts tcl-links">' + n.links.map(linkBtn).join("") + "</div>", focusSel, null, "clinic-nav");
  }
  function copyText(text, done) {
    var nav = G.navigator;
    if (nav && nav.clipboard && nav.clipboard.writeText) { nav.clipboard.writeText(text).then(done, function () { fallback(); }); return; }
    fallback();
    function fallback() {
      try {
        var t = G.document.createElement("textarea");
        t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
        G.document.body.appendChild(t); t.select(); var ok = G.document.execCommand("copy"); G.document.body.removeChild(t);
        if (ok) done();
      } catch (e) {}
    }
  }
  A.tclcopy = function (b) {
    copyText(b.getAttribute("data-c") || "", function () {
      var sp = b.querySelector("span");
      if (sp) sp.textContent = D_t(STR.copied);
      try { if (I.toast) I.toast(D_t(STR.copied)); } catch (e) {}
    });
  };
  A.tclvisit = function (b) { visitCard(b.getAttribute("data-t")); };
  A.tclevery = function () { everyCard(); };
  A.tclclear = function () { var el = I.root(); if (el) Array.prototype.forEach.call(el.querySelectorAll(".tcl-tick input"), function (x) { x.checked = false; }); };
  A.tclmec = function (b) { var t = b.getAttribute("data-t"); mecCard(t || C.mec); };
  A.tclprob = function (b) { probCard(+b.getAttribute("data-t")); };
  A.tclretry = function () { C.loading = null; C.err = false; render("[data-act=tab][data-t=clinic]"); };
  A.tclem = function (b) { openEm(b.getAttribute("data-t")); };
  A.tclref = function (b) { openRef(b.getAttribute("data-t")); };
  // A calculator or drill opened from here comes back here: to the card it was opened from, or to the Clinic home.
  function goFrom(x) {
    if (!x || !x.open) return;
    var from = st.view === "hub" ? null : st.again;
    x.open();
    if (st.view !== "hub") I.setRet(function () { if (from) from(); else I.renderHub(); }, D_t(STR.backClinic));
  }

  /* ---------- links into the rest of StewardMD ---------- */
  // data-kind, not data-k: the search filter treats every [data-k] as a searchable item.
  function appAttrs(l) { return ' data-kind="' + esc(l.kind) + '" data-t="' + esc(l.id || "") + '"' + (l.tool ? ' data-o="' + esc(l.tool) + '"' : ""); }
  function appBtn(l, cls) {
    return '<button type="button" class="' + cls + '" data-act="tclapp"' + appAttrs(l) + ">" + ico(APP_ICON[l.kind]) + " " + esc(l.title) + "</button>";
  }
  function acrossHtml(d) {
    var apps = (d.apps || []).filter(function (l) { return appOn(l.kind); }).map(function (l) {
      return I.row("tclapp", appAttrs(l), I.tile(APP_ICON[l.kind]), esc(l.title), esc(l.line), "").replace("<li>", '<li data-k="' + esc(l.title + " " + l.line + " " + l.kind) + '">');
    }).join("");
    var calcs = appOn("calc") ? (d.appCalcs || []).map(function (g) {
      return '<h3 class="tcl-h3">' + en(g.group) + '</h3><ul class="sp-rows">' + g.ids.map(function (x) {
        return I.row("tclapp", appAttrs({ kind: "calc", id: x[0] }), I.tile("calc"), esc(x[1]), "", "").replace("<li>", '<li data-k="' + esc(x[1] + " " + x[0].replace(/_/g, " ") + " " + g.group) + '">');
      }).join("") + "</ul>";
    }).join("") : "";
    return (calcs ? '<section data-sec="1" aria-labelledby="tclXcH"><h2 class="sp-h2" id="tclXcH">' + s("acrossCalcs") + "</h2>" + calcs + "</section>" : "") +
      (apps ? '<section data-sec="1" aria-labelledby="tclXaH"><h2 class="sp-h2" id="tclXaH">' + s("across") + '</h2><ul class="sp-rows">' + apps + "</ul></section>" : "");
  }
  // Another part of StewardMD opens above Tokós (html.tcl-lift raises the overlays that sit lower); closing it shows Tokós again.
  function openApp(k, id, t) {
    if (k === "drug") { if (!id) return drugFinder(); dfrom(); return drugCard(id); }
    if (!appOn(k)) return;
    try { G.document.documentElement.classList.add("tcl-lift"); } catch (e) {}
    try {
      if (k === "calc") G.MEDCALC.open(id);
      else if (k === "proto") G.SMD_KBPROTO.open(id ? { id: id } : undefined);
      else if (k === "path") G.SMD_WS.openSpecialty("obstetrics_gynaecology", id || undefined);
      else if (k === "kit") G.SMD_KITS.open(t ? { kit: id || "obgyn", tool: t } : { kit: id || "obgyn" });
      else if (k === "neo") G.SMD_NEO_HUB.open(id || undefined);
      else if (k === "adultref") G.SMD_ADULT_REF.open(id ? { q: id } : undefined);
    } catch (e) {}
  }
  A.tclapp = function (b) { openApp(b.getAttribute("data-kind"), b.getAttribute("data-t") || "", b.getAttribute("data-o") || ""); };

  /* ---------- drug finder: a front end on the StewardMD drug database (MEDAPI, offline monographs) ---------- */
  function goldOf(x) {
    var g = x && x.gold;
    if (typeof g === "string") { try { g = JSON.parse(g); } catch (e) { g = null; } }
    return g && typeof g === "object" ? g : null;
  }
  // [{ name, gold }] from a structured answer (one drug or each part of a combination), or [] when nothing usable came back.
  function goldList(r, name) {
    if (!r) return [];
    if (r.combo && Array.isArray(r.components)) return r.components.map(function (c) { return { name: c.name, gold: goldOf(c.data) }; }).filter(function (c) { return c.gold; });
    var g = goldOf(r.data);
    return g ? [{ name: name, gold: g }] : [];
  }
  function lookup(name) {
    var api = G.MEDAPI && G.MEDAPI.structured, off = G.SMD_OFFLINE_CLINICAL && G.SMD_OFFLINE_CLINICAL.structured;
    function viaOff() { return off ? Promise.resolve(G.SMD_OFFLINE_CLINICAL.structured(name)).then(function (r) { return goldList(r, name); }) : Promise.resolve([]); }
    if (!api) return viaOff();
    return Promise.resolve().then(function () { return G.MEDAPI.structured(name); }).then(function (r) {
      var l = goldList(r, name);
      return l.some(function (x) { return x.gold.preg || x.gold.lact; }) ? l : viaOff().then(function (o) { return o.length ? o : l; });
    }, viaOff);
  }
  function searchDrugs(q) {
    var ps = [];
    if (G.SMD_OFFLINE_CLINICAL && G.SMD_OFFLINE_CLINICAL.search) {
      ps.push(Promise.resolve(G.SMD_OFFLINE_CLINICAL.search(q, 15)).then(function (r) { return (r || []).map(function (x) { return { n: x.n, c: x.c }; }); }, function () { return []; }));
    }
    if (G.MEDAPI && G.MEDAPI.searchCompositions) {
      ps.push(Promise.resolve().then(function () { return G.MEDAPI.searchCompositions(q, 15); }).then(function (r) {
        return r && Array.isArray(r.results) ? r.results.map(function (x) { return { n: x.composition, c: x.class }; }) : [];
      }, function () { return []; }));
    }
    return Promise.all(ps).then(function (lists) {
      var seen = {}, out = [];
      lists.forEach(function (l) { l.forEach(function (x) { var k = String(x.n || "").toLowerCase(); if (k && !seen[k]) { seen[k] = 1; out.push(x); } }); });
      return out.slice(0, 20);
    });
  }
  function drugRows(list) {
    return list.map(function (x) {
      return I.row("tcldrug", ' data-t="' + esc(x.n) + '"', I.tile("drug"), esc(x.n), x.c ? esc(x.c) : "", "");
    }).join("");
  }
  function drugFinder(focusSel) {
    if (!C.data) return;
    var chips = (C.data.drugChips || []).map(function (n) { return '<button type="button" class="tcl-chip" data-act="tcldrug" data-t="' + esc(n) + '">' + esc(n) + "</button>"; }).join("");
    card("tcldrugs", function (f) { drugFinder(f); }, D_t(STR.drugTitle), D_t(STR.drugLine),
      '<div class="tcl-search"><span aria-hidden="true">' + ico("search") + '</span><input type="search" id="tclDq" autocomplete="off" aria-label="' + s("drugSearch") +
        '" placeholder="' + s("drugSearch") + '" value="' + esc(C.dq || "") + '"></div>' +
      '<p class="tcl-none sp-mut" id="tclDnone" role="status" hidden>' + s("drugNone") + "</p>" +
      '<ul class="sp-rows" id="tclDres" aria-live="polite"></ul>' +
      (chips ? '<h2 class="sp-h2">' + s("drugCommon") + '</h2><div class="tcl-chips">' + chips + "</div>" : ""), focusSel || "#tclDq", s("drugFoot"));
    var inp = G.document.getElementById("tclDq"), timer = null;
    function run() {
      var q = (C.dq || "").trim(), seq = C.dseq = (C.dseq || 0) + 1, ul = G.document.getElementById("tclDres"), none = G.document.getElementById("tclDnone");
      if (!ul) return;
      if (q.length < 2) { ul.innerHTML = ""; if (none) none.hidden = true; return; }
      searchDrugs(q).then(function (list) {
        if (seq !== C.dseq || !G.document.getElementById("tclDres")) return;
        ul.innerHTML = drugRows(list);
        if (none) none.hidden = list.length > 0;
      });
    }
    if (inp) inp.addEventListener("input", function () { C.dq = inp.value; if (timer) clearTimeout(timer); timer = setTimeout(run, 250); });
    if (C.dq) run();
  }
  function drugCard(name, focusSel) {
    if (!C.data || !name) return;
    var again = function (f) { drugCard(name, f); };
    card("tcldrug", again, name, D_t(STR.drugTitle),
      '<div class="sp-loading" aria-busy="true"><span class="sp-sk sp-sk-a"></span><span class="sp-sr" role="status">' + s("drugLoading") + "</span></div>", focusSel, s("drugFoot"));
    dret();
    var token = C.dtoken = {};
    lookup(name).then(function (list) {
      if (C.dtoken !== token || st.view !== "tcldrug") return;
      drugShow(name, list, again);
    }, function () {
      if (C.dtoken !== token || st.view !== "tcldrug") return;
      card("tcldrug", again, name, D_t(STR.drugTitle), '<div class="sp-err" role="alert"><p>' + s("drugErr") + '</p><button type="button" class="sp-btn pri" data-act="tcldrug" data-t="' +
        esc(name) + '">' + ico("refresh") + " " + s("retry") + "</button></div>", "[data-act=tcldrug]", s("drugFoot"));
      dret();
    });
  }
  function drugShow(name, list, again) {
    var have = list.filter(function (x) { return x.gold.preg || x.gold.lact; });
    var body = have.length ? have.map(function (x) {
      var g = x.gold, refs = (Array.isArray(g.refs) ? g.refs : []).filter(function (r) { return Array.isArray(r) && r[0] && /^https:\/\//i.test(String(r[1] || "")); });
      return (have.length > 1 ? '<h2 class="sp-h2">' + esc(x.name) + "</h2>" : "") +
        '<table class="tcl-table"><tbody>' +
        (g.cls ? '<tr><th scope="row">' + s("drugClass") + "</th><td>" + en(g.cls) + "</td></tr>" : "") +
        '<tr><th scope="row">' + s("preg") + "</th><td>" + en(g.preg || "-") + "</td></tr>" +
        '<tr><th scope="row">' + s("lact") + "</th><td>" + en(g.lact || "-") + "</td></tr></tbody></table>" +
        (refs.length ? '<h2 class="sp-h2">' + s("reference") + '</h2><ul class="sp-sources">' + refs.map(function (r) {
          return '<li><a href="' + esc(r[1]) + '" target="_blank" rel="noopener noreferrer">' + en(String(r[0])) + "</a></li>";
        }).join("") + "</ul>" : "");
    }).join("") : '<p class="sp-mut">' + s("drugMissing") + "</p>";
    var page = G.MEDDB && G.MEDDB.openComposition ? '<div class="tcl-acts"><button type="button" class="sp-btn sec sp-wide" data-act="tcldrugpage" data-t="' + esc(name) + '">' +
      ico("drug") + " " + s("drugPage") + "</button></div>" : "";
    card("tcldrug", again, name, D_t(STR.drugTitle), body + page, undefined, s("drugFoot"));
    dret();
  }
  A.tcldrugs = function () { drugFinder(); };
  // A drug opened from the finder or from a card goes back there; from the Clinic home it goes back home.
  function dfrom() { C.dfrom = st.view === "hub" || st.view === "tcldrug" ? null : st.again; }
  function dret() { var f = C.dfrom; if (f) I.setRet(function () { f(); }, D_t(STR.backClinic)); }
  A.tcldrug = function (b) { dfrom(); drugCard(b.getAttribute("data-t")); };
  A.tcldrugpage = function (b) {
    try { G.document.documentElement.classList.add("tcl-lift"); G.MEDDB.openComposition(b.getAttribute("data-t")); } catch (e) {}
  };

  /* ---------- patient board: this phone only, never synced, cleared 48 hours after each entry ---------- */
  var BOARD = (function () {
    var KEY = "smd_tokos_board", MAX = 30, TTL = 48 * 3600 * 1000;
    function now() { return Date.now(); }
    function read() {
      var raw = null;
      try { raw = JSON.parse(G.localStorage.getItem(KEY) || "null"); } catch (e) { raw = null; }
      var items = raw && Array.isArray(raw.items) ? raw.items : [], t = now();
      var keep = items.filter(function (x) { return x && typeof x.at === "number" && t - x.at < TTL && x.at <= t + 60000 && x.label; });
      if (keep.length !== items.length) write(keep);
      return keep;
    }
    function write(items) { try { G.localStorage.setItem(KEY, JSON.stringify({ v: 1, items: items })); return true; } catch (e) { return false; } }
    function add(label, lmp, note) {
      label = String(label || "").trim().slice(0, 12); note = String(note || "").trim().slice(0, 80); lmp = /^\d{4}-\d{2}-\d{2}$/.test(lmp || "") ? lmp : "";
      if (!label) return "boardNeed";
      var items = read();
      if (items.length >= MAX) return "boardFull";
      items.push({ id: now().toString(36) + Math.random().toString(36).slice(2, 6), label: label, lmp: lmp, note: note, at: now() });
      return write(items) ? "" : "boardOff";
    }
    function drop(id) { write(read().filter(function (x) { return x.id !== id; })); }
    function clear() { write([]); }
    return { KEY: KEY, MAX: MAX, TTL: TTL, read: read, add: add, drop: drop, clear: clear };
  })();
  function boardCount() { var n = BOARD.read().length; return n ? " (" + n + ")" : ""; }
  function boardCard(focusSel, msg) {
    if (!C.data) return;
    var items = BOARD.read(), visits = C.data.antenatal && C.data.antenatal.visits, today = todayStr();
    var list = items.length ? '<ul class="tcl-board">' + items.map(function (x) {
      var r = x.lmp ? dating(x.lmp, today) : null, due = r && !r.err && visits ? visitAt(r.weeks * 7 + r.days, visits) : null;
      return '<li><div><b>' + esc(x.label) + "</b>" +
        (r && !r.err ? " <span>" + s("boardGa", { w: r.weeks, d: r.days }) + ", EDD " + esc(fmtDate(r.edd)) + "</span>" : "") +
        (due ? '<br><button type="button" class="tcl-inl" data-act="tclvisit" data-t="' + esc(visits[due.i].id) + '">' + s(due.now ? "dueNow" : "nextVisit") + ": " + en(visits[due.i].title) + "</button>" : "") +
        (x.note ? "<p>" + esc(x.note) + "</p>" : "") + "</div>" +
        '<button type="button" class="sp-btn sec" data-act="tclbdel" data-t="' + esc(x.id) + '" aria-label="' + s("boardRemove") + ": " + esc(x.label) + '">' + s("boardRemove") + "</button></li>";
    }).join("") + "</ul>" : '<p class="sp-mut">' + s("boardEmpty") + "</p>";
    card("tclboard", function (f) { boardCard(f); }, D_t(STR.board), D_t(STR.boardLine),
      '<p class="tcl-caution"><span aria-hidden="true">' + ico("warn") + "</span>" + s("boardWarn") + "</p>" +
      '<form class="tcl-bform" id="tclBform" novalidate>' +
        '<label for="tclBl">' + s("boardLabel") + '</label><input id="tclBl" maxlength="12" autocomplete="off" autocapitalize="characters">' +
        '<label for="tclBd">' + s("boardLmp") + '</label><input type="date" id="tclBd" max="' + today + '">' +
        '<label for="tclBn">' + s("boardNote") + '</label><input id="tclBn" maxlength="80" autocomplete="off">' +
        '<p class="tcl-none" id="tclBmsg" role="alert"' + (msg ? "" : " hidden") + ">" + (msg ? s(msg) : "") + "</p>" +
        '<button type="submit" class="sp-btn pri sp-wide">' + s("boardAdd") + "</button></form>" +
      list + (items.length ? '<div class="tcl-acts"><button type="button" class="sp-btn sec sp-wide" data-act="tclbclear">' + s("boardClear") + "</button></div>" : ""),
      focusSel, "");
    var f = G.document.getElementById("tclBform");
    if (f) f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var err = BOARD.add(G.document.getElementById("tclBl").value, G.document.getElementById("tclBd").value, G.document.getElementById("tclBn").value);
      boardCard("#tclBl", err);
    });
  }
  A.tclboard = function () { boardCard(); };
  A.tclbdel = function (b) { BOARD.drop(b.getAttribute("data-t")); boardCard("#tclBl"); };
  A.tclbclear = function () { BOARD.clear(); boardCard("#tclBl"); };

  A.tcltool = function (b) { goFrom(tool(b.getAttribute("data-t"))); };
  A.tcldrill = function (b) { goFrom(sim(b.getAttribute("data-t"))); };

  host.registerHome({ id: "clinic", icon: "steth", title: STR.clinic, line: STR.clinicLine, enabled: enabled, render: render });
  host._clinicHome = { load: load, state: C, known: known, board: BOARD, validate: function () { return C.data ? validate(C.data, known()) : ["not loaded"]; } };
})(typeof window !== "undefined" ? window : this);
