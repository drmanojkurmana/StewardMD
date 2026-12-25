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
   Fourth round (smd_tokos_clinic_x = "0" or ?tokosx=0 hides it): twelve emergency cards with a dark emergency mode and one
   event timer, decision trees, a protocol library, favourites, a note per card and your own cards (all on this phone only),
   share and print, and a contraction timer.
   Fifth round (smd_tokos_clinic_y = "0" or ?tokosy=0 hides it): the cards built from the answers to the twelve open questions
   (severe BP first hour, CTG in NICE and ACOG views, low-dose oxytocin, lab values, Doppler, BPP, IVF dating, fullPIERS,
   sFlt-1/PlGF) with their calculators, and a second guideline folded under a card.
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
  var CALCS = ["fullpiers", "sflt", "ivf", "oxy"];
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
      if (q.note) {
        if (!q.note.title || !Array.isArray(q.note.rows) || !q.note.rows.length) p.push(w + " note: title and rows are required");
        (q.note.rows || []).forEach(function (r) { if (!Array.isArray(r) || r.length !== 2 || !r[0] || !r[1]) p.push(w + " note: each row is [label, value]"); });
        refList(w + " note", q.note.refs, false);
      }
      if (q.calc) {
        if (CALCS.indexOf(q.calc.kind) < 0) p.push(w + ": unknown calculator " + q.calc.kind);
        refList(w + " calculator", q.calc.refs, false);
      }
    });
    var EMS = (d.emergencies || []).map(function (x) { return x.id; }), QS = (d.quick || []).map(function (x) { return x.id; }),
      TREES = (d.trees || []).map(function (x) { return x.id; });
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
        k === "drill" ? has("drills", l.id) : k === "explorer" ? has("explorers", l.id) : k === "mec" ? has("mec", l.id) : k === "tree" ? TREES.indexOf(l.id) >= 0 : false;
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
      (n.xlinks || []).forEach(function (l) { link(w, l); });
      (n.ylinks || []).forEach(function (l) { link(w, l); });
    });
    (d.quick || []).forEach(function (q) { (q.links || []).forEach(function (l) { link("reference " + q.id + " links", l); }); });
    (d.emergencies || []).forEach(function (e) { (e.related || []).forEach(function (l) { link("emergency " + e.id + " related", l); }); });
    // "learn": lesson ids in Learn (tokos/learn/index.json); checked when the lesson list is known.
    ["emergencies", "quick", "trees"].forEach(function (arr) {
      (d[arr] || []).forEach(function (x) {
        if (x.learn == null) return;
        if (!Array.isArray(x.learn) || !x.learn.length) return p.push(arr + " " + x.id + ": learn must be a list of lesson ids");
        if (known.lessons) x.learn.forEach(function (l) { if (known.lessons.indexOf(l) < 0) p.push(arr + " " + x.id + ": unknown lesson " + l); });
      });
    });
    // A tick-box checker on a quick card: groups of items, each with how many ticks are enough.
    (d.quick || []).forEach(function (q) {
      var c = q.check;
      if (c == null) return;
      var w = "quick " + q.id + " check";
      if (!Array.isArray(c.groups) || !c.groups.length || !c.yes || !c.no) return p.push(w + ": groups, yes and no are required");
      c.groups.forEach(function (g, i) {
        if (!g.label || !(g.need >= 1) || Math.floor(g.need) !== g.need || !Array.isArray(g.items) || g.items.length < g.need) p.push(w + " group " + i + ": label, a whole need and at least that many items");
      });
      refList(w, c.refs);
    });
    // A decision tree: every answer leads to a node that exists, every node can be reached from the start, and every
    // outcome names its guideline (or is marked generic, as "refer" or "examine" advice that needs none).
    (d.trees || []).forEach(function (t) {
      var w = "tree " + t.id, nodes = t.nodes || {}, seen = {}, stack = nodes[t.start] ? [t.start] : [];
      if (!t.id || !t.title || !t.group || !t.start || !nodes[t.start]) p.push(w + ": id, title, group and a start node are required");
      refList(w, t.refs, true);
      while (stack.length) {
        var at = stack.pop();
        if (seen[at]) continue;
        seen[at] = 1;
        ((nodes[at] && nodes[at].opts) || []).forEach(function (o) { if (Array.isArray(o) && nodes[o[1]]) stack.push(o[1]); });
      }
      Object.keys(nodes).forEach(function (k) {
        var nd = nodes[k] || {}, ww = w + " node " + k;
        if (!seen[k]) p.push(ww + ": cannot be reached from the start");
        if (k.charAt(0) === "@") {
          if (!nd.out) p.push(ww + ": an outcome needs text");
          if (nd.refs || !nd.generic) refList(ww, nd.refs, !!nd.generic);
          (nd.links || []).forEach(function (l) { link(ww, l); });
        } else {
          if (!nd.q || !Array.isArray(nd.opts) || nd.opts.length < 2) p.push(ww + ": a question needs text and at least two answers");
          (nd.opts || []).forEach(function (o) { if (!Array.isArray(o) || o.length !== 2 || !o[0] || !nodes[o[1]]) p.push(ww + ": each answer is [label, an existing node]"); });
        }
      });
    });
    (d.library || []).forEach(function (l, i) {
      if (!l || (l.kind !== "proto" && l.kind !== "path")) return p.push("library " + (i + 1) + ": kind must be proto or path");
      appLink("library " + (l.title || i + 1), l, true);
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

  // fullPIERS (von Dadelszen 2011): chance of an adverse maternal outcome within 48 hours. Creatinine in umol/L, platelets x10^9/L.
  function fullpiers(i) {
    var ga = +i.ga, sp = +i.spo2, pl = +i.plt, cr = +i.cr, ast = +i.ast;
    if ([i.ga, i.spo2, i.plt, i.cr, i.ast].some(function (v) { return v == null || String(v).trim() === ""; })) return null;
    if (!(ga >= 20 && ga <= 44 && sp >= 50 && sp <= 100 && pl > 0 && pl < 1500 && cr > 0 && cr < 2000 && ast >= 0 && ast < 5000)) return null;
    var z = 2.68 - 0.0541 * ga + 1.23 * (i.cp ? 1 : 0) - 0.0271 * cr + 0.207 * pl + 0.00004 * pl * pl + 0.0101 * ast - 0.00000305 * ast * ast +
      0.00025 * cr * pl - 0.0000699 * pl * ast - 0.00256 * pl * sp;
    return 1 / (1 + Math.exp(-z));
  }
  // sFlt-1/PlGF (Roche Elecsys only), cut-offs as NICE gives them.
  function sflt(i) {
    if (i.assay !== "elecsys") return { err: "assay" };
    var w = +i.weeks, dd = +(i.days || 0), r = +i.ratio;
    if (i.ratio == null || String(i.ratio).trim() === "" || String(i.weeks == null ? "" : i.weeks).trim() === "" ||
      !(w >= 0 && w <= 44 && dd >= 0 && dd <= 6 && r >= 0 && isFinite(r))) return { err: "input" };
    var g = w * 7 + dd;
    if (g < 140) return { err: "early" };
    var hi = g < 238 ? 85 : 110;
    return { dx: r <= 33 ? "low" : r >= hi ? "high" : "mid", hi: hi, pr: g >= 168 && g <= 258 ? (r <= 38 ? "out" : "in") : null };
  }
  function ymd(x) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(x || "")); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; }
  // ACOG CO 700: the due date is 263 days after a day-3 transfer and 261 days after a day-5 transfer.
  function ivfDue(transfer, day, today) {
    var t = ymd(transfer), n = ymd(today), add = +day === 3 ? 263 : +day === 5 ? 261 : 0;
    if (!add || isNaN(t) || isNaN(n)) return { err: "input" };
    var e = t + add * 864e5, ga = 280 - Math.round((e - n) / 864e5);
    if (ga < 280 - add) return { err: "future" };
    if (ga > 300) return { err: "past" };
    return { edd: new Date(e).toISOString().slice(0, 10), weeks: Math.floor(ga / 7), days: ga % 7 };
  }
  // Pump rate for an oxytocin dose: mL/h = mU/min x 60 x bag mL / (bag IU x 1000).
  function oxyRate(mu, iu, ml) {
    mu = +mu; iu = +iu; ml = +ml;
    if (!(mu > 0 && mu <= 100 && iu > 0 && iu <= 100 && ml > 0 && ml <= 2000)) return null;
    return { mlh: Math.round(mu * 60 * ml / (iu * 1000) * 10) / 10, per: Math.round(iu * 1000 / ml * 100) / 100, high: mu > 20 };
  }
  var API = { fullpiers: fullpiers, sflt: sflt, ivfDue: ivfDue, oxyRate: oxyRate, dayNum: dayNum, dayStr: dayStr, dating: dating, fmtDate: fmtDate, matches: matches, visitAt: visitAt, validate: validate };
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
    searchPh: T("Search clinic", "क्लिनिक खोजें"),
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
    back: T("Back", "वापस"),
    sos: T("Emergency", "आपात"),
    sosLine: T("Every emergency card, large and dark", "हर आपात कार्ड, बड़ा और डार्क"),
    sosTitle: T("Emergency mode", "आपात मोड"),
    trees: T("Decide step by step", "चरण दर चरण निर्णय"),
    treeLine: T("{n} questions or fewer", "अधिकतम {n} प्रश्न"),
    treeBack: T("Previous question", "पिछला प्रश्न"),
    treeAgain: T("Start again", "फिर से शुरू करें"),
    treeOut: T("What to do", "क्या करें"),
    treeSoFar: T("Your answers", "आपके उत्तर"),
    library: T("Disease library", "रोग पुस्तकालय"),
    libProto: T("Protocol", "प्रोटोकॉल"),
    libPath: T("Clinical pathway", "क्लिनिकल पाथवे"),
    favs: T("Favourites", "पसंदीदा"),
    favAdd: T("Add to favourites", "पसंदीदा में जोड़ें"),
    favDel: T("Remove from favourites", "पसंदीदा से हटाएँ"),
    myNote: T("My note", "मेरा नोट"),
    noteWarn: T("Saved on this phone only and never synced. Never write patient details.", "केवल इस फ़ोन पर सहेजा जाता है, कभी सिंक नहीं होता। मरीज़ की जानकारी कभी न लिखें।"),
    noteSave: T("Save note", "नोट सहेजें"),
    noteSaved: T("Note saved", "नोट सहेजा गया"),
    noteOff: T("This phone cannot save notes.", "यह फ़ोन नोट सहेज नहीं सकता।"),
    mine: T("My protocol cards", "मेरे प्रोटोकॉल कार्ड"),
    mineLine: T("Your unit's own steps, on this phone only", "आपकी यूनिट के अपने कदम, केवल इस फ़ोन पर"),
    mineNew: T("New card", "नया कार्ड"),
    mineT: T("Title", "शीर्षक"),
    mineB: T("Steps or notes", "कदम या नोट"),
    mineSave: T("Save card", "कार्ड सहेजें"),
    mineEdit: T("Edit card", "कार्ड बदलें"),
    mineDel: T("Delete card", "कार्ड हटाएँ"),
    mineDelQ: T("Delete this card from this phone?", "यह कार्ड इस फ़ोन से हटाएँ?"),
    learnThis: T("Learn this", "यह सीखें"),
    checkT: T("Check her risk", "जोखिम जाँचें"),
    checkNote: T("Ticks stay on this screen only and are not saved.", "टिक केवल इसी स्क्रीन पर रहते हैं, सेव नहीं होते।"),
    checkNone: T("Tick what applies.", "जो लागू हो उसे टिक करें।"),
    learnLine: T("The lessons behind this card, in Learn", "इस कार्ड के पीछे के पाठ, Learn में"),
    sosShort: T("Emergency", "आपातकाल"),
    mineEmpty: T("No cards yet. Add your unit's own protocol.", "अभी कोई कार्ड नहीं। अपनी यूनिट का प्रोटोकॉल जोड़ें।"),
    mineNeed: T("Enter a title.", "शीर्षक दर्ज करें।"),
    mineFull: T("You can keep 40 cards. Delete one first.", "आप 40 कार्ड रख सकते हैं। पहले एक हटाएँ।"),
    mineFoot: T("Written by you. Not checked by StewardMD.", "आपके द्वारा लिखा गया। StewardMD द्वारा जाँचा नहीं गया।"),
    share: T("Share", "शेयर करें"),
    print: T("Print", "प्रिंट करें"),
    shareFoot: T("From StewardMD Tokós. Check against your unit's protocol.", "StewardMD Tokós से। अपनी यूनिट के प्रोटोकॉल से मिलाएँ।"),
    timer: T("Event timer", "घटना टाइमर"),
    timerStart: T("Start timer", "टाइमर शुरू करें"),
    timerStop: T("Stop timer", "टाइमर रोकें"),
    timerMark: T("Mark a step", "कदम चिह्नित करें"),
    timerReset: T("Reset timer", "टाइमर रीसेट करें"),
    timerNote: T("For the record of the event. Times are not saved.", "घटना के रिकॉर्ड के लिए। समय सहेजे नहीं जाते।"),
    timerMarkAt: T("Step at {t}", "{t} पर कदम"),
    tools: T("Bedside tools", "बेडसाइड टूल"),
    ctx: T("Contraction timer", "संकुचन टाइमर"),
    ctxLine: T("Time contractions and count them in 10 minutes", "संकुचन का समय और 10 मिनट में गिनती"),
    ctxGo: T("Contraction started", "संकुचन शुरू हुआ"),
    ctxEnd: T("Contraction ended", "संकुचन खत्म हुआ"),
    ctxNow: T("Contraction for {t}", "संकुचन {t} से"),
    ctxCount: T("{n} in the last 10 minutes", "पिछले 10 मिनट में {n}"),
    ctxLast: T("Last one lasted {d} seconds", "पिछला {d} सेकंड चला"),
    ctxGap: T("{t} from the start of one to the next", "एक की शुरुआत से अगले तक {t}"),
    ctxReset: T("Clear all", "सब हटाएँ"),
    ctxNote: T("Timing only, kept in memory and never saved. Read it with the partograph or Labour Care Guide and your unit's protocol.",
      "केवल समय, मेमोरी में रखा जाता है, कभी सहेजा नहीं जाता। इसे पार्टोग्राफ़ या लेबर केयर गाइड और अपनी यूनिट के प्रोटोकॉल के साथ पढ़ें।"),
    ctxNone: T("No contractions timed yet.", "अभी कोई संकुचन नहीं मापा गया।"),
    drugQ: T("Search the drug database for \u201c{q}\u201d", "दवा डेटाबेस में \u201c{q}\u201d खोजें"),
    cfT: T("Calculator", "कैलकुलेटर"),
    cfNone: T("Fill in every box.", "हर बॉक्स भरें।"),
    cfGa: T("Gestation (weeks)", "गर्भावधि (सप्ताह)"),
    cfCp: T("Chest pain or breathlessness", "सीने में दर्द या साँस फूलना"),
    cfSp: T("SpO2 (%)", "SpO2 (%)"),
    cfPl: T("Platelets (x10^9/L)", "प्लेटलेट (x10^9/L)"),
    cfCr: T("Creatinine", "क्रिएटिनिन"),
    cfUnit: T("Creatinine unit", "क्रिएटिनिन की इकाई"),
    cfAst: T("AST (U/L)", "AST (U/L)"),
    cfPiers: T("Chance of a serious maternal complication within 48 hours: {p}%. This is not a rule for when to deliver.",
      "48 घंटे के भीतर माँ में गंभीर जटिलता की संभावना: {p}%। यह प्रसव कब कराना है, इसका नियम नहीं है।"),
    cfAssay: T("Assay", "जाँच (एसे)"),
    cfPick: T("Choose", "चुनें"),
    cfOther: T("Another assay", "कोई और जाँच"),
    cfAssayNo: T("These cut-offs are for Roche Elecsys only. Read another assay against its own cut-offs.",
      "ये कट-ऑफ़ केवल Roche Elecsys के लिए हैं। किसी और जाँच को उसके अपने कट-ऑफ़ से पढ़ें।"),
    cfWeeks: T("Gestation, weeks", "गर्भावधि, सप्ताह"),
    cfDays: T("and days", "और दिन"),
    cfRatio: T("sFlt-1/PlGF ratio", "sFlt-1/PlGF अनुपात"),
    cfEarly: T("No cut-off before 20 weeks.", "20 सप्ताह से पहले कोई कट-ऑफ़ नहीं।"),
    cfLow: T("33 or less: pre-eclampsia unlikely.", "33 या कम: प्री-एक्लेम्पसिया की संभावना कम।"),
    cfHigh: T("{h} or more: supports pre-eclampsia.", "{h} या अधिक: प्री-एक्लेम्पसिया का समर्थन करता है।"),
    cfMid: T("Between 34 and {h}: neither rules in nor out. Go by the clinical picture.",
      "34 और {h} के बीच: न पुष्टि, न खंडन। क्लिनिकल स्थिति के अनुसार चलें।"),
    cfPrOut: T("38 or less: pre-eclampsia ruled out for the next week.", "38 या कम: अगले सप्ताह के लिए प्री-एक्लेम्पसिया की संभावना नहीं।"),
    cfPrIn: T("Over 38: points to pre-eclampsia within 4 weeks.", "38 से अधिक: 4 सप्ताह के भीतर प्री-एक्लेम्पसिया की ओर इशारा।"),
    cfTransfer: T("Embryo transfer date", "भ्रूण ट्रांसफ़र की तारीख"),
    cfEmbryo: T("Embryo age at transfer", "ट्रांसफ़र के समय भ्रूण की आयु"),
    cfDay5: T("Day 5 (blastocyst)", "दिन 5 (ब्लास्टोसिस्ट)"),
    cfDay3: T("Day 3", "दिन 3"),
    cfFuture: T("The transfer date is after today.", "ट्रांसफ़र की तारीख आज के बाद की है।"),
    cfPast: T("That transfer is more than 43 weeks ago.", "वह ट्रांसफ़र 43 सप्ताह से अधिक पहले का है।"),
    cfDose: T("Dose (mU a minute)", "खुराक (mU प्रति मिनट)"),
    cfIu: T("Oxytocin in the bag (IU)", "बैग में ऑक्सीटोसिन (IU)"),
    cfMl: T("Bag volume (mL)", "बैग की मात्रा (mL)"),
    cfRate: T("Pump at {r} mL an hour ({c} mU in each mL).", "पंप {r} mL प्रति घंटा ({c} mU प्रति mL)।"),
    cfHighDose: T("Above 20 mU a minute: only with senior review and a written unit protocol.",
      "20 mU प्रति मिनट से अधिक: केवल वरिष्ठ समीक्षा और लिखित यूनिट प्रोटोकॉल के साथ।"),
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
  // The fourth round (smd_tokos_clinic_x "0" hides it): the cards marked x in clinic.json, decision trees, the disease
  // library, emergency mode, favourites, notes, your own protocol cards, share and print, and the timers.
  function xOn() { return wide() && flag("tokosx", "smd_tokos_clinic_x"); }
  // The fifth round (smd_tokos_clinic_y "0" hides it): the cards marked y in clinic.json, built from the answers to the
  // twelve open clinical questions, with their calculators (fullPIERS, sFlt-1/PlGF, IVF due date, oxytocin rate).
  function yOn() { return xOn() && flag("tokosy", "smd_tokos_clinic_y"); }
  function vis(x) { return !!x && (!x.x || xOn()) && (!x.y || yOn()); }
  function mecModel() { var m = G.TOKOS_MODELS && G.TOKOS_MODELS.mec; return m && m.matrix && m.inputs && m.inputs[0] ? m : null; }

  var C = { data: null, loading: null, err: false, q: "" };
  function known() {
    return {
      tools: host._tools.map(function (x) { return x.id; }),
      drills: host._sims.map(function (x) { return x.id; }),
      explorers: host._explore.map(function (x) { return x.id; }),
      mec: mecModel() ? mecModel().inputs[0].options.map(function (o) { return o.value; }) : [],
      lessons: C.lessons ? Object.keys(C.lessons) : null
    };
  }
  function load() {
    if (C.loading) return C.loading;
    C.err = false;
    C.loading = I.getJSON("clinic.json").then(function (d) {
      C.data = d;
      // The Review Desk ledger: a card a named reviewer approved says so. A missing ledger changes nothing.
      return Promise.resolve(I.getJSON("reviews.json")).then(function (r) { C.ledger = (r && r.items) || {}; }, function () { C.ledger = {}; })
        // The Learn index gives the "Learn this" links their titles; without it the links are simply left off.
        .then(function () { return Promise.resolve(I.getJSON("learn/index.json")).then(function (x) { C.lessons = (x && x.lessons) || null; }, function () { C.lessons = null; }); })
        .then(function () { return d; });
    }, function () { C.err = true; C.loading = null; return null; });
    return C.loading;
  }
  function onClinic() { return I.root() && st.view === "hub" && st.prefs && st.prefs.tab === "clinic"; }
  function todayStr() { var x = new Date(); return x.getFullYear() + "-" + ("0" + (x.getMonth() + 1)).slice(-2) + "-" + ("0" + x.getDate()).slice(-2); }
  function tool(id) { for (var i = 0; i < host._tools.length; i++) if (host._tools[i].id === id) return host._tools[i]; return null; }
  function sim(id) { for (var i = 0; i < host._sims.length; i++) if (host._sims[i].id === id) return host._sims[i]; return null; }
  function exp(id) { for (var i = 0; i < host._explore.length; i++) if (host._explore[i].id === id) return host._explore[i]; return null; }
  function em(id) { var r = null; (C.data.emergencies || []).forEach(function (x) { if (x.id === id && vis(x)) r = x; }); return r; }
  function qref(id) { var r = null; (C.data.quick || []).forEach(function (x) { if (x.id === id && vis(x)) r = x; }); return r; }
  function tree(id) { var r = null; if (xOn()) (C.data.trees || []).forEach(function (x) { if (x.id === id && vis(x)) r = x; }); return r; }
  function navLinks(n) { return n.links.concat(xOn() && n.xlinks ? n.xlinks : [], yOn() && n.ylinks ? n.ylinks : []); }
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
    var grid = (d.emergencies || []).filter(vis).map(function (e) {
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
    (d.quick || []).forEach(function (q) { if (vis(q) && groups.indexOf(q.group) < 0) groups.push(q.group); });
    var quick = groups.map(function (g) {
      return '<h3 class="tcl-h3">' + en(g) + '</h3><ul class="sp-rows">' + d.quick.filter(function (q) { return q.group === g && vis(q); }).map(function (q) {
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
    if (more()) (d.navigator || []).forEach(function (n) { if (vis(n) && navGroups.indexOf(n.group) < 0) navGroups.push(n.group); });
    var nav = navGroups.map(function (g) {
      var rows = d.navigator.map(function (n, i) {
        if (n.group !== g || !vis(n)) return "";
        var names = navLinks(n).map(linkName).filter(Boolean);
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
    var X = xOn() ? xHome(d) : {};
    frame(s("sub"),
      '<div class="tcl-search"><span aria-hidden="true">' + ico("search") + '</span><input type="search" id="tclQ" autocomplete="off" aria-label="' + s("search") +
        '" placeholder="' + s("searchPh") + '" value="' + esc(C.q) + '"></div>' + (X.sos || "") +
      '<p class="tcl-none sp-mut" id="tclNone" role="status" hidden>' + s("noHits") + "</p>" + (X.drugQ || "") +
      (L() === "hi" ? '<p class="sp-small tcl-ennote">' + s("enNote") + "</p>" : "") + (X.favs || "") +
      // Behind the Emergency button, these cards show on the home only as search results; without the button they always show.
      '<section data-sec="1"' + (X.sos ? ' data-find="1" hidden' : "") + ' aria-labelledby="tclEmH"><h2 class="sp-h2" id="tclEmH">' + s("emerg") + '</h2><ul class="tcl-grid">' + grid + "</ul></section>" +
      dt + boardRow + an + (X.trees || "") +
      (quick ? '<section data-sec="1" aria-labelledby="tclQrH"><h2 class="sp-h2" id="tclQrH">' + s("quick") + "</h2>" + quick + "</section>" : "") +
      (nav ? '<section data-sec="1" aria-labelledby="tclPrH"><h2 class="sp-h2" id="tclPrH">' + s("problems") + "</h2>" + nav + "</section>" : "") +
      (X.tools || "") +
      (calcs ? '<section data-sec="1" aria-labelledby="tclCaH"><h2 class="sp-h2" id="tclCaH">' + s("calcs") + "</h2>" + calcs + "</section>" : "") +
      drugRow + (X.library || "") + (X.mine || "") + wideHtml +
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
  // Titles that live in clinic.json are plain English strings; the app's own titles are {en, hi}.
  function own(k) { return k === "ref" || k === "em" || k === "tree"; }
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
    var x = l.kind === "ref" ? qref(l.id) : l.kind === "em" ? em(l.id) : l.kind === "tool" ? tool(l.id) : l.kind === "drill" ? sim(l.id) :
      l.kind === "explorer" ? exp(l.id) : l.kind === "tree" ? tree(l.id) : null;
    if (l.kind === "mec") return mecModel() ? D_t(STR.mecTitle) : "";
    if (!x) return "";
    return own(l.kind) ? x.title : D_t(x.title);
  }
  function linkBtn(l) {
    var name = linkName(l);
    if (!name) return "";
    if (isApp(l.kind)) return appBtn(l, "sp-btn sec sp-wide");
    var act = { ref: "tclref", em: "tclem", tool: "tcltool", drill: "tcldrill", explorer: "exopen", mec: "tclmec", tree: "tcltree" }[l.kind];
    var icon = { ref: "list", em: "siren", tool: "calc", drill: "target", explorer: "compass", mec: "shield", tree: "check" }[l.kind];
    return '<button type="button" class="sp-btn sec sp-wide" data-act="' + act + '" ' + (l.kind === "explorer" ? "data-x" : "data-t") + '="' + esc(l.id) + '">' +
      ico(icon) + " " + (own(l.kind) ? en(name) : esc(name)) + "</button>";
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
    var el = I.root(), any = false, blank = !String(C.q || "").trim();
    if (!el) return;
    Array.prototype.forEach.call(el.querySelectorAll(".tcl [data-k]"), function (x) { x.hidden = !matches(C.q, x.getAttribute("data-k")) || (blank && !!x.closest("[data-find]")); });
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
    var dq = G.document.getElementById("tclDrugQ"), q = String(C.q || "").trim();
    if (dq) {
      dq.hidden = q.length < 2;
      var b = dq.querySelector("button");
      if (b) { b.setAttribute("data-t", q); b.innerHTML = ico("search") + " " + s("drugQ", { q: q }); }
    }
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
  // opts (with the fourth round on): { fav: "em:pph" (star, share, print and a note of your own), dark: true (emergency mode) }.
  function card(view, again, title, sub, body, focusSel, foot, reviewId, opts) {
    I.leave();
    st.view = view; st.again = again;
    opts = xOn() && opts ? opts : {};
    var r = reviewId && C.ledger && C.ledger[reviewId];
    var note = foot != null ? foot : r && r.status === "reviewed" && r.reviewer ? s("reviewed", { r: r.reviewer }) : s("note", { d: fmtDate(C.data.checked) });
    I.paint(I.top(D_t(STR.backClinic), en(title), sub ? en(sub) : "", I.langBtn()) +
      '<div class="sp-scroll sp-pad' + (opts.dark && G.document.body.classList.contains("dark") || opts.dark && G.document.body.classList.contains("v3-dark") ? " tcl-dark" : opts.dark ? " tcl-emerg" : "") + '"><div class="sp-col tcl tcl-card">' + (L() === "hi" ? '<p class="sp-small tcl-ennote">' + s("enNote") + "</p>" : "") +
      (opts.fav ? toolsBar(opts.fav, title) : "") + '<div class="tcl-body">' + body + "</div>" + (opts.fav ? learnHtml(opts.fav) + noteHtml(opts.fav) : "") +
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
      (xOn() ? timerHtml(id) : "") +
      '<section class="tcl-recog"><h2 class="sp-h2">' + s("recognise") + "</h2><p>" + en(e.recognise) + refChips(e.recogniseRefs) + "</p></section>" +
      '<h2 class="sp-h2">' + s("steps") + '</h2><ol class="tcl-steps">' + steps + "</ol>" +
      (drugs ? '<h2 class="sp-h2">' + s("drugs") + '</h2><ul class="tcl-drugs">' + drugs + "</ul>" : "") +
      (acts ? '<div class="tcl-acts">' + acts + "</div>" : "") + (xOn() ? linksHtml(e.related) : "") + refSection(keys), focusSel, null, "clinic-em-" + id,
      { fav: "em:" + id, dark: true });
    if (xOn()) timerWire(id);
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
      (q.check && vis(q.check) ? checkHtml(q.check) : "") +
      (q.calc && yOn() ? calcHtml(q.calc) : "") +
      (q.note && yOn() ? guideNoteHtml(q.note) : "") +
      (q.links && yOn() ? linksHtml(q.links) : "") +
      refSection(q.refs.concat(q.check && vis(q.check) ? q.check.refs : [], q.calc && yOn() ? q.calc.refs : [], q.note && yOn() ? q.note.refs : [])),
      focusSel, null, "clinic-ref-" + id, { fav: "ref:" + id });
    if (q.check && vis(q.check)) checkWire(q.check);
    if (q.calc && yOn()) calcWire(q.calc);
  }
  // A tick-box checker (fourth round): nothing is stored; the result updates as boxes are ticked.
  function checkHtml(c) {
    return '<section class="tcl-check" aria-labelledby="tclChkH"><h2 class="sp-h2" id="tclChkH">' + s("checkT") + '</h2><form id="tclChk">' +
      c.groups.map(function (g, gi) {
        return '<fieldset class="tcl-chkg"><legend>' + en(g.label) + "</legend>" + g.items.map(function (it, ii) {
          return '<label class="tcl-chki"><input type="checkbox" data-g="' + gi + '" value="' + ii + '"> <span>' + en(it) + "</span></label>";
        }).join("") + "</fieldset>";
      }).join("") + '</form><p class="tcl-chkout" id="tclChkOut" role="status" aria-live="polite">' + s("checkNone") + "</p>" +
      '<p class="sp-small">' + s("checkNote") + refChips(c.refs) + "</p></section>";
  }
  function checkResult(c, ticked) {
    var any = false, n = c.groups.map(function () { return 0; });
    ticked.forEach(function (g) { n[g]++; any = true; });
    if (!any) return null;
    return c.groups.some(function (g, i) { return n[i] >= g.need; });
  }
  function checkWire(c) {
    var f = G.document.getElementById("tclChk");
    if (!f) return;
    f.addEventListener("change", function () {
      var t = [].filter.call(f.querySelectorAll("input"), function (x) { return x.checked; }).map(function (x) { return +x.getAttribute("data-g"); });
      var r = checkResult(c, t), out = G.document.getElementById("tclChkOut");
      if (!out) return;
      out.className = "tcl-chkout" + (r === true ? " yes" : "");
      out.innerHTML = r === null ? s("checkNone") : en(r ? c.yes : c.no);
    });
  }


  /* ---------- fifth round: a second guideline folded under a card, and calculators (nothing is stored) ---------- */
  function guideNoteHtml(n) {
    var rows = n.rows.map(function (r) { return '<tr><th scope="row">' + en(r[0]) + "</th><td>" + en(r[1]) + "</td></tr>"; }).join("");
    return '<details class="tcl-note"><summary>' + en(n.title) + '</summary><table class="tcl-table"><tbody>' + rows + "</tbody></table>" +
      '<p class="sp-small">' + refChips(n.refs) + "</p></details>";
  }
  function num(id, label, attrs) {
    return '<label class="tcl-calci"><span>' + s(label) + '</span><input type="number" inputmode="decimal" id="' + id + '" ' + (attrs || "") + "></label>";
  }
  function calcHtml(c) {
    var k = c.kind, f;
    if (k === "fullpiers") f = num("tcfGa", "cfGa", 'min="20" max="44" step="0.1"') +
      '<label class="tcl-chki"><input type="checkbox" id="tcfCp"> <span>' + s("cfCp") + "</span></label>" +
      num("tcfSp", "cfSp", 'min="50" max="100"') + num("tcfPl", "cfPl", 'min="1" max="1500"') +
      '<label class="tcl-calci"><span>' + s("cfCr") + '</span><span class="tcl-calcu"><input type="number" inputmode="decimal" id="tcfCr" min="0" step="any">' +
      '<select id="tcfCu" aria-label="' + s("cfUnit") + '"><option value="umol">\u00b5mol/L</option><option value="mg">mg/dL</option></select></span></label>' +
      num("tcfAst", "cfAst", 'min="0" max="5000"');
    else if (k === "sflt") f = '<label class="tcl-calci"><span>' + s("cfAssay") + '</span><select id="tcfAs"><option value="">' + s("cfPick") +
      '</option><option value="elecsys">Roche Elecsys</option><option value="other">' + s("cfOther") + "</option></select></label>" +
      num("tcfW", "cfWeeks", 'min="20" max="42"') + num("tcfD", "cfDays", 'min="0" max="6" value="0"') + num("tcfR", "cfRatio", 'min="0" step="any"');
    else if (k === "ivf") f = '<label class="tcl-calci"><span>' + s("cfTransfer") + '</span><input type="date" id="tcfT"></label>' +
      '<label class="tcl-calci"><span>' + s("cfEmbryo") + '</span><select id="tcfE"><option value="5">' + s("cfDay5") + '</option><option value="3">' +
      s("cfDay3") + "</option></select></label>";
    else f = num("tcfMu", "cfDose", 'min="0.5" max="40" step="0.5" value="2"') + num("tcfIu", "cfIu", 'min="1" max="100" value="5"') +
      num("tcfMl", "cfMl", 'min="1" max="2000" value="500"');
    return '<section class="tcl-check tcl-calc" aria-labelledby="tclCfH"><h2 class="sp-h2" id="tclCfH">' + s("cfT") + '</h2><form id="tclCf">' + f +
      '</form><p class="tcl-chkout" id="tclCfOut" role="status" aria-live="polite">' + s("cfNone") + '</p><p class="sp-small">' + s("checkNote") +
      refChips(c.refs) + "</p></section>";
  }
  function val(id) { var e = G.document.getElementById(id); return e ? (e.type === "checkbox" ? e.checked : e.value) : ""; }
  function calcOut(k) {
    if (k === "fullpiers") {
      var cr = val("tcfCr"), p = fullpiers({ ga: val("tcfGa"), cp: val("tcfCp"), spo2: val("tcfSp"), plt: val("tcfPl"),
        cr: String(cr).trim() === "" ? "" : val("tcfCu") === "mg" ? +cr * 88.4 : cr, ast: val("tcfAst") });
      return p == null ? [s("cfNone"), false] : [s("cfPiers", { p: (Math.round(p * 1000) / 10).toFixed(1) }), false];
    }
    if (k === "sflt") {
      var r = sflt({ assay: val("tcfAs"), weeks: val("tcfW"), days: val("tcfD"), ratio: val("tcfR") });
      if (r.err) return [s(r.err === "assay" ? (val("tcfAs") ? "cfAssayNo" : "cfNone") : r.err === "early" ? "cfEarly" : "cfNone"), false];
      return [s(r.dx === "low" ? "cfLow" : r.dx === "high" ? "cfHigh" : "cfMid", { h: r.hi }) +
        (r.pr ? "<br>" + s(r.pr === "out" ? "cfPrOut" : "cfPrIn") : ""), r.dx === "high" || r.pr === "in"];
    }
    if (k === "ivf") {
      var v = ivfDue(val("tcfT"), val("tcfE"), todayStr());
      if (v.err) return [s(v.err === "future" ? "cfFuture" : v.err === "past" ? "cfPast" : "cfNone"), false];
      return [s("edd", { e: fmtDate(v.edd) }) + "<br>" + s("ga", { w: v.weeks, d: v.days }), false];
    }
    var o = oxyRate(val("tcfMu"), val("tcfIu"), val("tcfMl"));
    if (!o) return [s("cfNone"), false];
    return [s("cfRate", { r: o.mlh, c: o.per }) + (o.high ? "<br>" + s("cfHighDose") : ""), o.high];
  }
  function calcWire(c) {
    var f = G.document.getElementById("tclCf");
    if (!f) return;
    function go() {
      var out = G.document.getElementById("tclCfOut"), r = calcOut(c.kind);
      if (!out) return;
      out.className = "tcl-chkout" + (r[1] ? " warn" : "");
      out.innerHTML = r[0];
    }
    f.addEventListener("input", go); f.addEventListener("change", go);
    f.addEventListener("submit", function (ev) { ev.preventDefault(); go(); });
    go();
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
    if (!n || !vis(n)) return;
    card("tclprob", function (f) { probCard(i, f); }, n.title, n.group, '<div class="tcl-acts tcl-links">' + navLinks(n).map(linkBtn).join("") + "</div>", focusSel, null, "clinic-nav");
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
  A.tclprob = function (b) { chain(function () { probCard(+b.getAttribute("data-t")); }); };
  A.tclretry = function () { C.loading = null; C.err = false; render("[data-act=tab][data-t=clinic]"); };
  A.tclem = function (b) { chain(function () { openEm(b.getAttribute("data-t")); }); };
  A.tclref = function (b) { chain(function () { openRef(b.getAttribute("data-t")); }); };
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


  /* ================= the fourth round (xOn) ================= */
  // Back from a card opened from another card goes to that card, and from there on to where it came from.
  function chain(open) {
    var from = xOn() && st.view !== "hub" ? st.again : null, ret = st.ret, lab = st.retLabel;
    open();
    if (from && from !== st.again) I.setRet(function () { from(); if (ret) I.setRet(ret, lab && lab.t); }, D_t(STR.back));
  }
  // Re-render the same card without losing where back goes.
  function keepRet(fn) { var r = st.ret, lab = st.retLabel; fn(); if (r) I.setRet(r, lab && lab.t); }

  /* ---------- on-device stores: favourites, notes, your own cards (never synced) ---------- */
  function lsGet(key, dflt) { try { var v = JSON.parse(G.localStorage.getItem(key) || "null"); return v == null ? dflt : v; } catch (e) { return dflt; } }
  function lsSet(key, v) { try { G.localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }
  var FAV_KEY = "smd_tokos_favs", NOTE_KEY = "smd_tokos_notes", MINE_KEY = "smd_tokos_mine", MINE_MAX = 40;
  function favs() { var f = lsGet(FAV_KEY, []); return Array.isArray(f) ? f.filter(function (x) { return typeof x === "string"; }).slice(0, 60) : []; }
  function isFav(k) { return favs().indexOf(k) >= 0; }
  function toggleFav(k) { var f = favs(), i = f.indexOf(k); if (i >= 0) f.splice(i, 1); else f.unshift(k); lsSet(FAV_KEY, f); return i < 0; }
  function notes() { var n = lsGet(NOTE_KEY, {}); return n && typeof n === "object" && !Array.isArray(n) ? n : {}; }
  function mine() { var m = lsGet(MINE_KEY, null); return m && Array.isArray(m.items) ? m.items.filter(function (x) { return x && x.id && x.title; }) : []; }
  function mineGet(id) { var r = null; mine().forEach(function (x) { if (x.id === id) r = x; }); return r; }
  function mineSave(id, title, body) {
    title = String(title || "").trim().slice(0, 80); body = String(body || "").slice(0, 4000);
    if (!title) return { err: "mineNeed" };
    var items = mine(), at = Date.now(), x = null;
    items.forEach(function (y) { if (y.id === id) x = y; });
    if (!x) { if (items.length >= MINE_MAX) return { err: "mineFull" }; x = { id: at.toString(36) + Math.random().toString(36).slice(2, 6) }; items.unshift(x); }
    x.title = title; x.body = body; x.at = at;
    return lsSet(MINE_KEY, { v: 1, items: items }) ? { id: x.id } : { err: "noteOff" };
  }
  function mineDrop(id) {
    lsSet(MINE_KEY, { v: 1, items: mine().filter(function (x) { return x.id !== id; }) });
    var f = favs().filter(function (k) { return k !== "mine:" + id; }); lsSet(FAV_KEY, f);
    var n = notes(); delete n["mine:" + id]; lsSet(NOTE_KEY, n);
  }
  // What a favourite key points at, or null when it is gone or switched off.
  function favItem(k) {
    var m = /^(em|ref|tree|mine):(.+)$/.exec(k || ""), x;
    if (!m) return null;
    if (m[1] === "em") return (x = em(m[2])) ? { act: "tclem", id: x.id, title: x.title, line: x.line, icon: "siren" } : null;
    if (m[1] === "ref") return (x = qref(m[2])) ? { act: "tclref", id: x.id, title: x.title, line: x.group, icon: "list" } : null;
    if (m[1] === "tree") return (x = tree(m[2])) ? { act: "tcltree", id: x.id, title: x.title, line: x.group, icon: "check" } : null;
    return (x = mineGet(m[2])) ? { act: "tclmine", id: x.id, title: x.title, line: D_t(STR.mine), icon: "note", mine: true } : null;
  }

  /* ---------- the extra parts of the Clinic home ---------- */
  function xHome(d) {
    var X = {};
    X.sos = '<button type="button" class="tcl-sos" data-act="tclsos"><span aria-hidden="true">' + ico("siren") + "</span><span><b>" + s("sos") + "</b></span></button>";
    X.drugQ = drugOn() ? '<p class="tcl-drugq" id="tclDrugQ" hidden><button type="button" class="sp-btn sec sp-wide" data-act="tcldrugq" data-t=""></button></p>' : "";
    var fl = favs().map(function (k) { var x = favItem(k); return x ? { k: k, x: x } : null; }).filter(Boolean);
    X.favs = fl.length ? '<section data-sec="1" aria-labelledby="tclFvH"><h2 class="sp-h2" id="tclFvH">' + s("favs") + '</h2><ul class="sp-rows">' + fl.map(function (f) {
      return I.row(f.x.act, ' data-t="' + esc(f.x.id) + '"', I.tile(f.x.icon), f.x.mine ? esc(f.x.title) : en(f.x.title), f.x.mine ? esc(f.x.line) : en(f.x.line), "")
        .replace("<li>", '<li data-k="' + esc(f.x.title + " " + f.x.line + " favourite") + '">');
    }).join("") + "</ul></section>" : "";
    var tg = [];
    (d.trees || []).forEach(function (t) { if (vis(t) && tg.indexOf(t.group) < 0) tg.push(t.group); });
    X.trees = tg.length ? '<section data-sec="1" aria-labelledby="tclTrH"><h2 class="sp-h2" id="tclTrH">' + s("trees") + "</h2>" + tg.map(function (g) {
      return '<h3 class="tcl-h3">' + en(g) + '</h3><ul class="sp-rows">' + d.trees.filter(function (t) { return vis(t) && t.group === g; }).map(function (t) {
        var txt = Object.keys(t.nodes).map(function (k) { var n = t.nodes[k]; return (n.q || "") + " " + (n.out || ""); }).join(" ");
        return I.row("tcltree", ' data-t="' + esc(t.id) + '"', I.tile("check"), en(t.title), s("treeLine", { n: depth(t) }), "")
          .replace("<li>", '<li data-k="' + esc(t.title + " " + g + " decide decision tree algorithm " + txt) + '">');
      }).join("") + "</ul>";
    }).join("") + "</section>" : "";
    X.tools = '<section data-sec="1" aria-labelledby="tclToH"><h2 class="sp-h2" id="tclToH">' + s("tools") + '</h2><ul class="sp-rows">' +
      I.row("tclctx", "", I.tile("clock"), s("ctx"), s("ctxLine"), "").replace("<li>", '<li data-k="' + esc("contraction timer labour frequency duration 10 minutes tocometry " + plain(STR.ctx)) + '">') +
      "</ul></section>";
    var lib = (d.library || []).filter(function (l) { return appOn(l.kind); });
    X.library = lib.length ? '<section data-sec="1" aria-labelledby="tclLbH"><h2 class="sp-h2" id="tclLbH">' + s("library") + '</h2><ul class="sp-rows">' + lib.map(function (l) {
      var line = D_t(l.kind === "proto" ? STR.libProto : STR.libPath);
      return I.row("tclapp", appAttrs(l), I.tile(APP_ICON[l.kind]), esc(l.title), esc(line), "").replace("<li>", '<li data-k="' + esc(l.title + " " + line + " disease library") + '">');
    }).join("") + "</ul></section>" : "";
    var my = mine();
    X.mine = '<section data-sec="1" aria-labelledby="tclMyH"><h2 class="sp-h2" id="tclMyH">' + s("mine") + '</h2><ul class="sp-rows">' + my.map(function (x) {
      return I.row("tclmine", ' data-t="' + esc(x.id) + '"', I.tile("note"), esc(x.title), esc(String(x.body || "").split("\n")[0].slice(0, 80)), "")
        .replace("<li>", '<li data-k="' + esc(x.title + " " + x.body + " my protocol card") + '">');
    }).join("") + I.row("tclmineedit", ' data-t=""', I.tile("plus"), s("mineNew"), s("mineLine"), "")
      .replace("<li>", '<li data-k="' + esc("my protocol cards new card own unit " + plain(STR.mine)) + '">') + "</ul></section>";
    return X;
  }
  // The longest run of questions from the start to an outcome.
  function depth(t) {
    function go(k, seen) {
      var n = t.nodes[k];
      if (!n || !n.opts || seen[k]) return 0;
      seen[k] = 1;
      var m = 0;
      n.opts.forEach(function (o) { m = Math.max(m, go(o[1], seen)); });
      seen[k] = 0;
      return 1 + m;
    }
    return go(t.start, {});
  }

  /* ---------- star, share, print and a note of your own on a card ---------- */
  function native() { try { return !!(G.Capacitor && G.Capacitor.isNativePlatform && G.Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function toolsBar(k, title) {
    var on = isFav(k);
    return '<div class="tcl-tools">' +
      '<button type="button" class="tcl-tool" data-act="tclfav" data-t="' + esc(k) + '" aria-pressed="' + on + '">' + ico("star") + "<span>" + s(on ? "favDel" : "favAdd") + "</span></button>" +
      '<button type="button" class="tcl-tool" data-act="tclshare" data-t="' + esc(title) + '">' + ico("share") + "<span>" + s("share") + "</span></button>" +
      (!native() && typeof G.print === "function" ? '<button type="button" class="tcl-tool" data-act="tclprint">' + ico("print") + "<span>" + s("print") + "</span></button>" : "") +
      (k.indexOf("em:") === 0 ? "" : '<button type="button" class="tcl-tool tcl-tool-sos" data-act="tclsos">' + ico("siren") + "<span>" + s("sosShort") + "</span></button>") +
      "</div>";
  }
  // "Learn this": the Learn lessons a card names (its "learn" list), opened in Learn. Lessons the index does not know are left off.
  function learnHtml(k) {
    var m = /^(em|ref|tree):(.+)$/.exec(k || ""), x = null;
    if (!m || !C.lessons) return "";
    x = m[1] === "em" ? em(m[2]) : m[1] === "ref" ? qref(m[2]) : tree(m[2]);
    var b = ((x && x.learn) || []).filter(function (l) { return C.lessons[l]; }).map(function (l) {
      var t = C.lessons[l].title, name = t && typeof t === "object" ? (t[L()] || t.en) : t;
      return '<button type="button" class="sp-btn sec sp-wide" data-act="lesson" data-l="' + esc(l) + '">' + ico("book") + " " + esc(name || l) + "</button>";
    }).join("");
    return b ? '<section class="tcl-learn"><h2 class="sp-h2">' + s("learnThis") + '</h2><p class="sp-small">' + s("learnLine") + '</p><div class="tcl-acts">' + b + "</div></section>" : "";
  }
  function noteHtml(k) {
    var t = notes()[k] || "";
    return '<section class="tcl-mynote"><h2 class="sp-h2"><label for="tclNote">' + s("myNote") + "</label></h2>" +
      '<p class="sp-small">' + s("noteWarn") + "</p>" +
      '<textarea id="tclNote" class="tcl-ta" rows="3" maxlength="1000">' + esc(t) + "</textarea>" +
      '<button type="button" class="sp-btn sec" data-act="tclnote" data-t="' + esc(k) + '">' + ico("save") + " " + s("noteSave") + "</button>" +
      '<p class="sp-small" id="tclNoteMsg" role="status" aria-live="polite"></p></section>';
  }
  A.tclfav = function (b) {
    var on = toggleFav(b.getAttribute("data-t"));
    b.setAttribute("aria-pressed", String(on));
    var sp = b.querySelector("span");
    if (sp) sp.textContent = D_t(on ? STR.favDel : STR.favAdd);
  };
  A.tclnote = function (b) {
    var ta = G.document.getElementById("tclNote"), msg = G.document.getElementById("tclNoteMsg"), n = notes(), k = b.getAttribute("data-t");
    var v = ta ? String(ta.value || "").slice(0, 1000) : "";
    if (v.trim()) n[k] = v; else delete n[k];
    var ok = lsSet(NOTE_KEY, n);
    if (msg) msg.textContent = D_t(ok ? STR.noteSaved : STR.noteOff);
  };
  function cardText() {
    var el = I.root(), b = el && el.querySelector(".tcl-card .tcl-body");
    if (!b) return "";
    var t = b.innerText != null && b.innerText !== "" ? b.innerText : b.textContent;
    return String(t || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 6000);
  }
  A.tclshare = function (b) {
    var title = b.getAttribute("data-t") || "", text = title + "\n\n" + cardText() + "\n\n" + D_t(STR.shareFoot);
    var cap = G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.Share;
    function copy() { copyText(text, function () { try { if (I.toast) I.toast(D_t(STR.copied)); } catch (e) {} }); }
    try {
      if (native() && cap && cap.share) { Promise.resolve(cap.share({ title: title, text: text, dialogTitle: title })).catch(function () {}); return; }
      if (G.navigator && G.navigator.share) { G.navigator.share({ title: title, text: text }).catch(function () {}); return; }
    } catch (e) {}
    copy();
  };
  A.tclprint = function () { try { G.print(); } catch (e) {} };

  /* ---------- emergency mode: every emergency card, large and dark ---------- */
  function sosCard(focusSel) {
    if (!C.data) return;
    var g = (C.data.emergencies || []).filter(vis).map(function (e) {
      return '<li><button type="button" class="tcl-em" data-act="tclem" data-t="' + esc(e.id) + '"><span class="tcl-em-i" aria-hidden="true">' + (ico(e.icon) || ico("siren")) +
        "</span><span class=\"tcl-em-tx\"><b>" + en(e.title) + "</b><span>" + en(e.line) + "</span></span><span class=\"tcl-em-chev\" aria-hidden=\"true\">›</span></button></li>";
    }).join("");
    card("tclsos", function (f) { sosCard(f); }, D_t(STR.sosTitle), "", '<ul class="tcl-grid tcl-sosgrid">' + g + "</ul>", focusSel || ".tcl-sosgrid button", "", null, { dark: true });
  }
  A.tclsos = function () { sosCard(); };

  /* ---------- event timer on an emergency card (memory only) ---------- */
  var TM = { id: null, start: 0, stop: 0, marks: [], tick: null, lock: null };
  function mmss(ms) { var t = Math.max(0, Math.floor(ms / 1000)); return ("0" + Math.floor(t / 60)).slice(-2) + ":" + ("0" + (t % 60)).slice(-2); }
  function tmRun() { return TM.start && !TM.stop; }
  function tmNow() { return TM.start ? (TM.stop || Date.now()) - TM.start : 0; }
  function timerHtml(id) {
    TM.id = id; // one timer for the whole event: it keeps running across the emergency cards
    var run = tmRun();
    return '<section class="tcl-timer" aria-labelledby="tclTmH"><h2 class="sp-h2" id="tclTmH">' + s("timer") + "</h2>" +
      '<p class="tcl-tm" id="tclTm" role="timer" aria-live="off">' + mmss(tmNow()) + "</p>" +
      '<div class="tcl-tmb"><button type="button" class="sp-btn ' + (run ? "sec" : "pri") + '" data-act="tcltm">' + ico(run ? "stop" : "play") + " " + s(run ? "timerStop" : "timerStart") + "</button>" +
      (run ? '<button type="button" class="sp-btn sec" data-act="tcltmmark">' + ico("check") + " " + s("timerMark") + "</button>" : "") +
      (TM.start && !run ? '<button type="button" class="sp-btn sec" data-act="tcltmreset">' + ico("refresh") + " " + s("timerReset") + "</button>" : "") + "</div>" +
      (TM.marks.length ? '<ol class="tcl-marks">' + TM.marks.map(function (m) { return "<li>" + s("timerMarkAt", { t: mmss(m) }) + "</li>"; }).join("") + "</ol>" : "") +
      '<p class="sp-small">' + s("timerNote") + "</p></section>";
  }
  function lockOn() {
    try { if (!TM.lock && G.navigator && G.navigator.wakeLock && G.navigator.wakeLock.request) G.navigator.wakeLock.request("screen").then(function (l) { TM.lock = l; }, function () {}); } catch (e) {}
  }
  function lockOff() { try { if (TM.lock) TM.lock.release(); } catch (e) {} TM.lock = null; }
  function tmClear() { if (TM.tick) { clearInterval(TM.tick); TM.tick = null; } }
  function timerWire() {
    tmClear();
    if (!tmRun()) return;
    lockOn();
    TM.tick = setInterval(function () {
      var el = G.document.getElementById("tclTm");
      if (!el) { tmClear(); lockOff(); return; }
      el.textContent = mmss(tmNow());
    }, 1000);
    st.onLeave = function () { tmClear(); lockOff(); };
  }
  function timerRedo() { var id = TM.id; keepRet(function () { openEm(id, "[data-act=tcltm]"); }); }
  A.tcltm = function () { if (tmRun()) { TM.stop = Date.now(); lockOff(); } else { TM.start = Date.now() - (TM.stop ? TM.stop - TM.start : 0); TM.stop = 0; } timerRedo(); };
  A.tcltmmark = function () { if (tmRun()) { TM.marks.push(tmNow()); timerRedo(); } };
  A.tcltmreset = function () { TM.start = 0; TM.stop = 0; TM.marks = []; timerRedo(); };

  /* ---------- contraction timer (memory only) ---------- */
  var CX = { list: [], cur: 0, tick: null };
  function ctxSummary() {
    var now = Date.now(), done = CX.list, last = done[done.length - 1], prev = done[done.length - 2];
    var n10 = done.filter(function (x) { return now - x.s <= 600000; }).length + (CX.cur && now - CX.cur <= 600000 ? 1 : 0);
    return '<p class="tcl-ctxn"><b>' + s("ctxCount", { n: n10 }) + "</b></p>" +
      (last ? "<p>" + s("ctxLast", { d: Math.round((last.e - last.s) / 1000) }) + "</p>" : "") +
      (prev ? "<p>" + s("ctxGap", { t: mmss(last.s - prev.s) }) + "</p>" : "");
  }
  function ctxCard(focusSel) {
    if (!C.data) return;
    var rows = CX.list.slice(-10).reverse().map(function (x, i, arr) {
      var before = arr[i + 1];
      return "<tr><td>" + esc(new Date(x.s).toTimeString().slice(0, 8)) + "</td><td>" + Math.round((x.e - x.s) / 1000) + " s</td><td>" + (before ? mmss(x.s - before.s) : "-") + "</td></tr>";
    }).join("");
    keepRet(function () {
      card("tclctx", function (f) { ctxCard(f); }, D_t(STR.ctx), D_t(STR.ctxLine),
        '<button type="button" class="tcl-ctxbtn' + (CX.cur ? " on" : "") + '" data-act="tclctxgo" aria-pressed="' + !!CX.cur + '">' + s(CX.cur ? "ctxEnd" : "ctxGo") + "</button>" +
        '<p class="tcl-tm" id="tclCx" role="timer" aria-live="off">' + (CX.cur ? s("ctxNow", { t: mmss(Date.now() - CX.cur) }) : "") + "</p>" +
        '<div id="tclCxSum" aria-live="polite">' + (CX.list.length || CX.cur ? ctxSummary() : '<p class="sp-mut">' + s("ctxNone") + "</p>") + "</div>" +
        (rows ? '<table class="tcl-table tcl-ctxt"><tbody>' + rows + "</tbody></table>" : "") +
        (CX.list.length || CX.cur ? '<div class="tcl-acts"><button type="button" class="sp-btn sec sp-wide" data-act="tclctxreset">' + ico("refresh") + " " + s("ctxReset") + "</button></div>" : "") +
        '<p class="sp-small">' + s("ctxNote") + "</p>", focusSel || "[data-act=tclctxgo]", "");
    });
    if (CX.tick) clearInterval(CX.tick);
    CX.tick = setInterval(function () {
      var el = G.document.getElementById("tclCx"), sum = G.document.getElementById("tclCxSum");
      if (!el) { clearInterval(CX.tick); CX.tick = null; return; }
      if (CX.cur) el.textContent = D_t(STR.ctxNow).replace("{t}", mmss(Date.now() - CX.cur));
      if (sum && (CX.list.length || CX.cur)) sum.innerHTML = ctxSummary();
    }, 1000);
    st.onLeave = function () { if (CX.tick) { clearInterval(CX.tick); CX.tick = null; } };
  }
  A.tclctx = function () { chain(function () { ctxCard(); }); };
  A.tclctxgo = function () {
    var t = Date.now();
    if (CX.cur) { CX.list.push({ s: CX.cur, e: t }); if (CX.list.length > 200) CX.list.shift(); CX.cur = 0; } else CX.cur = t;
    ctxCard();
  };
  A.tclctxreset = function () { CX.list = []; CX.cur = 0; ctxCard(); };

  /* ---------- decision trees ---------- */
  function treeCard(id, path, picks, focusSel) {
    var t = C.data && tree(id);
    if (!t) return;
    path = path && path.length ? path : [t.start]; picks = picks || [];
    var at = path[path.length - 1], n = t.nodes[at];
    if (!n) { path = [t.start]; picks = []; at = t.start; n = t.nodes[at]; }
    C.tree = { id: id, path: path, picks: picks };
    var so = picks.length ? '<h2 class="sp-h2">' + s("treeSoFar") + '</h2><ol class="tcl-sofar">' + picks.map(function (p, i) {
      return "<li>" + en(t.nodes[path[i]].q) + " <b>" + en(p) + "</b></li>";
    }).join("") + "</ol>" : "";
    var body, keys = (t.refs || []).slice();
    if (n.opts) {
      body = '<h2 class="sp-h2 tcl-q" id="tclQ1">' + en(n.q) + '</h2><div class="tcl-acts">' + n.opts.map(function (o, i) {
        return '<button type="button" class="sp-btn sec sp-wide tcl-ans" data-act="tclans" data-t="' + i + '">' + en(o[0]) + "</button>";
      }).join("") + "</div>";
    } else {
      keys = keys.concat(n.refs || []);
      body = '<section class="tcl-out"><h2 class="sp-h2">' + s("treeOut") + "</h2><p>" + en(n.out) + refChips(n.refs) + "</p></section>" + linksHtml(n.links);
    }
    var nav = (path.length > 1 ? '<button type="button" class="sp-btn sec" data-act="tclprevq">' + s("treeBack") + "</button>" : "") +
      (path.length > 1 ? '<button type="button" class="sp-btn sec" data-act="tclrestart">' + ico("refresh") + " " + s("treeAgain") + "</button>" : "");
    card("tcltree", function (f) { treeCard(id, C.tree.path, C.tree.picks, f); }, t.title, t.group,
      so + body + (nav ? '<div class="tcl-vnav">' + nav + "</div>" : "") + refSection(keys), focusSel || (n.opts ? ".tcl-ans" : ".tcl-out"), null, "clinic-tree-" + id, { fav: "tree:" + id });
  }
  A.tcltree = function (b) { chain(function () { treeCard(b.getAttribute("data-t")); }); };
  A.tclans = function (b) {
    var c = C.tree, t = c && tree(c.id), n = t && t.nodes[c.path[c.path.length - 1]], o = n && n.opts && n.opts[+b.getAttribute("data-t")];
    if (!o) return;
    keepRet(function () { treeCard(c.id, c.path.concat([o[1]]), c.picks.concat([o[0]])); });
  };
  A.tclprevq = function () { var c = C.tree; if (c && c.path.length > 1) keepRet(function () { treeCard(c.id, c.path.slice(0, -1), c.picks.slice(0, -1)); }); };
  A.tclrestart = function () { var c = C.tree; if (c) keepRet(function () { treeCard(c.id); }); };

  /* ---------- your own protocol cards ---------- */
  function mineCard(id, focusSel) {
    var x = mineGet(id);
    if (!x) return;
    card("tclmine", function (f) { mineCard(id, f); }, x.title, D_t(STR.mine),
      '<div class="tcl-minebody">' + esc(x.body || "").replace(/\n/g, "<br>") + "</div>" +
      '<div class="tcl-acts"><button type="button" class="sp-btn sec sp-wide" data-act="tclmineedit" data-t="' + esc(id) + '">' + ico("edit") + " " + s("mineEdit") + "</button>" +
      '<button type="button" class="sp-btn sec sp-wide" data-act="tclminedel" data-t="' + esc(id) + '">' + ico("trash") + " " + s("mineDel") + "</button></div>",
      focusSel, s("mineFoot"), null, { fav: "mine:" + id });
  }
  function mineForm(id, msg, focusSel) {
    var x = id ? mineGet(id) : null;
    card("tclmineedit", function (f) { mineForm(id, null, f); }, x ? x.title : D_t(STR.mineNew), D_t(STR.mine),
      '<p class="tcl-caution"><span aria-hidden="true">' + ico("warn") + "</span>" + s("noteWarn") + "</p>" +
      '<form class="tcl-bform" id="tclMform" novalidate><label for="tclMt">' + s("mineT") + '</label><input id="tclMt" maxlength="80" autocomplete="off" value="' + esc(x ? x.title : "") + '">' +
      '<label for="tclMb">' + s("mineB") + '</label><textarea id="tclMb" class="tcl-ta" rows="10" maxlength="4000">' + esc(x ? x.body : "") + "</textarea>" +
      '<p class="tcl-none" id="tclMmsg" role="alert"' + (msg ? "" : " hidden") + ">" + (msg ? s(msg) : "") + "</p>" +
      '<button type="submit" class="sp-btn pri sp-wide">' + ico("save") + " " + s("mineSave") + "</button></form>", focusSel || "#tclMt", s("mineFoot"));
    var f = G.document.getElementById("tclMform");
    if (f) f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var r = mineSave(id, G.document.getElementById("tclMt").value, G.document.getElementById("tclMb").value);
      if (r.err) return keepRet(function () { mineForm(id, r.err, "#tclMt"); });
      I.renderHub("[data-act=tclmine][data-t=\"" + r.id + "\"]");
    });
  }
  A.tclmine = function (b) { chain(function () { mineCard(b.getAttribute("data-t")); }); };
  A.tclmineedit = function (b) { var id = b.getAttribute("data-t") || ""; chain(function () { mineForm(id); }); };
  A.tclminedel = function (b) { try { if (G.confirm && !G.confirm(D_t(STR.mineDelQ))) return; } catch (e) {} mineDrop(b.getAttribute("data-t")); I.renderHub("[data-act=tclmineedit]"); };

  /* ---------- global search: hand the words to the drug database ---------- */
  A.tcldrugq = function (b) { C.dq = b.getAttribute("data-t") || ""; dfrom(); drugFinder(); };

  A.tcltool = function (b) { goFrom(tool(b.getAttribute("data-t"))); };
  A.tcldrill = function (b) { goFrom(sim(b.getAttribute("data-t"))); };

  host.registerHome({ id: "clinic", icon: "steth", title: STR.clinic, line: STR.clinicLine, enabled: enabled, render: render });
  host._clinicHome = { calcs: { fullpiers: fullpiers, sflt: sflt, ivf: ivfDue, oxy: oxyRate }, yOn: yOn, checkResult: checkResult, load: load, state: C, known: known, board: BOARD, xOn: xOn, trees: { depth: depth }, validate: function () { return C.data ? validate(C.data, known()) : ["not loaded"]; } };
})(typeof window !== "undefined" ? window : this);
