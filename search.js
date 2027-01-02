/* search.js - Universal in-app search. Hand-written, ES5. Wraps window.openSearch (a global in
 * app.js) and shows its own panel; never edits app.js. Kill switch: ?usearch=0 or
 * localStorage smd_universal_search=0 (then this file is a no-op and the legacy panel runs). */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : globalThis;

  /* ---------- ranking (pure; unit-tested under node) ---------- */
  var CATS = [
    { key: "tools",    label: "Tools",        icon: "grid",     weight: 5 },
    { key: "calcs",    label: "Calculators",  icon: "calc",     weight: 0 },
    { key: "drugs",    label: "Drugs",        icon: "pills",    weight: 0 },
    { key: "kb",       label: "Diseases",     icon: "book",     weight: -5 },
    { key: "proto",    label: "Protocols",    icon: "list",     weight: 0 },
    { key: "kits",     label: "Specialty kits", icon: "grid",   weight: 0 },
    { key: "learn",    label: "Lessons",      icon: "book",     weight: -3 },
    { key: "syn",      label: "Syndromes",    icon: "microbe",  weight: 0 },
    { key: "icd",      label: "ICD codes",    icon: "list",     weight: -2 },
    { key: "settings", label: "Settings",     icon: "settings", weight: 0 }
  ];
  var CAT_WEIGHT = {}; CATS.forEach(function (c) { CAT_WEIGHT[c.key] = c.weight; });

  function terms(q) {
    return String(q || "").toLowerCase().trim().split(/\s+/).filter(function (t) { return t.length > 0; });
  }
  function lev(a, b) {
    if (typeof G.lev === "function") return G.lev(a, b);      // app.js:20 global when present
    var m = a.length, n = b.length, i, j, prev, cur, tmp;
    if (!m) return n; if (!n) return m;
    prev = []; for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) {
        tmp = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + tmp);
      }
      prev = cur;
    }
    return prev[n];
  }
  function fuzzyWord(t, hay) {
    if (t.length < 4) return false;
    var toks = hay.split(/[^a-z0-9]+/), max = t.length <= 5 ? 1 : 2, i, w;
    for (i = 0; i < toks.length; i++) {
      w = toks[i]; if (!w || w.length < 3) continue;
      if (Math.abs(w.length - t.length) <= max && lev(t, w) <= max) return true;
    }
    return false;
  }
  function termScore(t, title, aux) {
    if (title === t) return 100;
    if (title.indexOf(t) === 0) return 90;
    if ((" " + title).indexOf(" " + t) >= 0) return 80;
    if (title.indexOf(t) >= 0) return 60;
    if (aux.indexOf(t) >= 0) return 40;
    if (fuzzyWord(t, title + " " + aux)) return 25;
    return 0;
  }
  function score(ts, item) {
    if (!ts.length) return 0;
    var title = String(item.title || "").toLowerCase();
    var aux = (String(item.sub || "") + " " + String(item.kw || "")).toLowerCase();
    var sum = 0, i, s;
    for (i = 0; i < ts.length; i++) { s = termScore(ts[i], title, aux); if (!s) return 0; sum += s; }
    return sum / ts.length;
  }
  function rank(q, items, opts) {
    var ts = terms(q), out = [], i, s;
    for (i = 0; i < items.length; i++) { s = score(ts, items[i]); if (s > 0) out.push({ it: items[i], s: s }); }
    out.sort(function (a, b) {
      return (b.s - a.s) || ((CAT_WEIGHT[b.it.cat] || 0) - (CAT_WEIGHT[a.it.cat] || 0)) ||
        (String(a.it.title).localeCompare(String(b.it.title)));
    });
    var lim = (opts && opts.limit) || out.length;
    return out.slice(0, lim).map(function (x) { return x.it; });
  }

  /* ---------- providers ---------- */
  // Static keyword aliases for tools; the tile title alone rarely matches what a doctor types.
  var TOOL_KW = {
    retinalscan: "fundus retina eye fundx",
    kardiox: "kardia echo echocardiography ecg electrocardiogram kardiq heart simulator probelab angiolab",
    kxlearn: "kardia echo echocardiography ecg electrocardiogram kardiq heart simulator probelab angiolab learn quiz",
    thorex: "chest xray cxr radiograph", sknx: "skin derm lesion rash dermatology",
    clinix: "learning students clinical skills viva osce practice exam", ophthalmos: "ophthalmos ophthalmology eye ophthal", tokos: "tokos obgyn obg obstetrics gynaecology gynecology",
    psyche: "psyche psychiatry psychiatrist mental health agitation agitated violent delirium catatonia suicide self harm lithium clozapine depot mental healthcare act capacity personality test big five stroop trail making digit span memory test",
    osteon: "osteon orthopaedics orthopedics orthopaedic orthopedic bone bones fracture fractures break broken limb trauma casualty dislocation compartment syndrome open fracture gustilo plaster cast splint traction tourniquet timer goniometer scoliometer cobb angle bohler x-ray ruler clubfoot pirani ponseti graf joint injection synovial fluid screw drill sizes surgical approach",
    neuron: "neuron neurology lesion lab brain spinal cord stroke localisation localization cranial nerve reflex", otos: "otos ent ear nose throat otology audiogram hearing tuning fork tympanogram vertigo bppv epley otoscope laryngoscopy larynx", narke: "narke anaesthesia anesthesia anaesthetica ventilator lab airway", endolab: "endovision endoscopy scope", prep: "prepnucleus prep nucleus mcq neet pg exam practice", surgx: "surgery surgical notes procedures protocols",
    pglog: "logbook nmc pg residents e-logbook", followcare: "follow up discharge recovery",
    maitri: "maitri patient companion", queue: "opd queue token clinic outpatient",
    oncohome: "oncology cancer oncqis chemo", oncotree: "oncology tree staging",
    dictate: "dictate voice scribe transcription notes", interactions: "scan meds prescription interactions ddi photo",
    guidelines: "guidelines protocols reference", atlas: "radiology anatomy ct mri atlas radioanatome",
    electrolytes: "electrolytes sodium potassium correction", hospital: "hospital hub ward icu opd",
    govschemes: "scheme pmjay arogyasri insurance package rates", icdsearch: "icd code diagnosis coding icd10 icd11",
    icu: "icu critical care patients labs", ward: "ghis ward sync wardsynq labs radiology inpatient",
    connect: "emr hospital connect integration", agentconnect: "connect hospital emr onboarding",
    startcase: "new case antibiotic", reasoning: "differential diagnosis dx reasoning",
    askai: "maik ai ask assistant chat", drugmenu: "drugs medicines brands database prices",
    calculators: "calculator score crcl meld gcs sofa", dosing: "dose dosing bedside",
    insulin: "insulin glucose sliding scale diabetes", syndromes: "antibiotic empirical syndromes infection",
    antibiogram: "antibiogram resistance culture sensitivity",
    neo: "neonatal nicu newborn neonate preterm baby"
  };
  // Actions reachable from ACT (home.js:771-1004) that are not home tiles.
  var EXTRA_TOOLS = [
    { act: "cases", tt: "My Cases", sub: "Saved cases", kw: "cases saved patients" },
    { act: "recent", tt: "Recent", sub: "Last 5 cases", kw: "recent history" },
    { act: "settings", tt: "Settings", sub: "App settings", kw: "settings preferences options" },
    { act: "theme", tt: "Appearance", sub: "Theme and dark mode", kw: "dark mode light theme colour appearance" },
    { act: "about", tt: "About StewardMD", sub: "Version and licence", kw: "about version" },
    { act: "drugs", tt: "Drugs database", sub: "Generics, brands, prices", kw: "drug database drug index drug list brands prices" },
    { act: "adultref", tt: "Adult normal values", sub: "Lab reference ranges with references", kw: "normal values normal range reference range reference ranges lab laboratory adult electrolytes sodium potassium chloride bicarbonate calcium magnesium phosphate creatinine urea bun uric acid lft bilirubin alt ast alp ggt albumin cbc haemoglobin hemoglobin platelets wbc inr pt aptt glucose hba1c lipids cholesterol triglycerides tsh thyroid troponin bnp abg lactate urine ferritin iron crp esr" },
    { act: "alltools", tt: "All tools", sub: "Every tool in one list, open any of them", kw: "all tools list open every tool" },
    { act: "customizetools", tt: "Customize home tools", sub: "Show, hide, reorder tiles", kw: "customize tiles reorder home" }
  ];
  function route(act) { return function () { if (G.SMD_openRoute) G.SMD_openRoute(act); }; }
  function toolsProvider() {
    var out = [], list = [];
    try { list = G.SMD_HOME_TOOLS ? G.SMD_HOME_TOOLS() : []; } catch (e) { list = []; }
    list.forEach(function (t) { out.push({ cat: "tools", id: t.act, title: t.tt, sub: t.sub, kw: TOOL_KW[t.act] || "", open: route(t.act) }); });
    EXTRA_TOOLS.forEach(function (t) { out.push({ cat: "tools", id: t.act, title: t.tt, sub: t.sub, kw: t.kw, open: route(t.act) }); });
    // Each neonatal tool on its own (neo-hub.js; empty while smd_neo is off).
    try { if (G.SMD_NEO_HUB && G.SMD_NEO_HUB.searchItems) G.SMD_NEO_HUB.searchItems().forEach(function (t) { if (t.id !== "neo") out.push({ cat: "tools", id: t.id, title: t.title, sub: t.sub, kw: t.kw, open: t.open }); }); } catch (e) {}
    return out;
  }
  function calcsProvider() {
    var cs = (G.MEDCALC && G.MEDCALC._calcs) || [];
    return cs.map(function (c) {
      return { cat: "calcs", id: c.id, title: c.title, sub: c.cat || "", kw: ((c.desc || "") + " " + [].concat(c.kw || []).join(" ") + " " + c.id),
        open: function () { G.MEDCALC.open(c.id); } };
    });
  }
  function synProvider() {
    var S = G.SYNDROMES || {}, out = [], k, s;
    for (k in S) { s = S[k]; if (!s) continue;
      out.push({ cat: "syn", id: k, title: s.name || k, sub: s.system || "", kw: ((s.aliases || []).join(" ") + " " + (s.tags || []).join(" ") + " " + k),
        open: (function (key) { return function () { if (G.openSynResult) G.openSynResult(key); }; })(k) });
    }
    return out;
  }
  function settingsProvider() {
    var list = [];
    try { list = G.SMD_SETTINGS_INDEX ? G.SMD_SETTINGS_INDEX() : []; } catch (e) { list = []; }
    return list.map(function (t) {
      return { cat: "settings", id: t.key, title: t.title, sub: t.sub || "", kw: t.key.replace(/_/g, " "),
        open: function () {
          if (t.group === "exp" && G.SMD_openExperimental) G.SMD_openExperimental(); else if (G.SMD_openSettings) G.SMD_openSettings();
          setTimeout(function () {                       // scroll the row into view; the title is rendered in .sbr-tg-t
            var els = document.querySelectorAll(".sbr-tg-t"), i;
            for (i = 0; i < els.length; i++) if ((window.SMD_EMOJI_ICONS && SMD_EMOJI_ICONS.same) ? SMD_EMOJI_ICONS.same(els[i].textContent, t.title) : els[i].textContent.trim() === t.title) { els[i].scrollIntoView({ block: "center" }); els[i].classList.add("us-flash"); break; }
          }, 120);
        } };
    });
  }
  function kbProvider(q) {
    // FASTUP 3.1: the KB search worker answers off the main thread (same hits); else the synchronous search
    var mk = function (hits) {
      return (hits || []).map(function (d) {
        var al = d.aliasN || d.aliases || [];
        return { cat: "kb", id: d.id, title: d.name, sub: d.sys || "", kw: al.length ? al.join(" ") : "", open: function () { G.SMD_KB.open(d.id); } };
      });
    };
    try { if (G.SMD_KB && G.SMD_KB.searchAsync) return G.SMD_KB.searchAsync(q, 40).then(mk, function () { return []; }); } catch (e0) {}
    return new Promise(function (res) {
      var hits = [];
      try { hits = (G.SMD_KB && G.SMD_KB.search) ? G.SMD_KB.search(q, 40) : []; } catch (e) { hits = []; }
      res(mk(hits));
    });
  }
  function drugsProvider(q) {
    try {
      if (G.SMD_LAZY_BOOT && G.SMD_LAZY_BOOT.isLazy && G.SMD_LAZY_BOOT.isLazy("drugs_ddi") && !G.SMD_LAZY_BOOT.loaded("drugs_ddi")) {
        G.SMD_LAZY_BOOT.load("drugs_ddi").then(function () { if (isOpen) render(); }, function () {});
      }
    } catch (e) {}
    var local = [], B = (G.SMD_BRANDS && G.SMD_BRANDS.BRANDS) || {}, ql = q.toLowerCase(), k;
    for (k in B) if (k.indexOf(ql) === 0) B[k].forEach(function (gen) {          // brand typed: its generics show instantly
      local.push({ cat: "drugs", id: gen, title: gen, sub: "Brand: " + k, kw: k, open: (function (g) { return function () { G.MEDDB.openComposition(g); }; })(gen) });
    });
    if (!G.MEDAPI || !G.MEDAPI.searchCompositions) return Promise.resolve(local);
    return G.MEDAPI.searchCompositions(q, 12).then(function (d) {
      var seen = {}; local.forEach(function (x) { seen[x.title.toLowerCase()] = 1; });
      ((d && d.results) || []).forEach(function (r) {
        var name = r.composition || ""; if (!name || seen[name.toLowerCase()]) return; seen[name.toLowerCase()] = 1;
        local.push({ cat: "drugs", id: name, title: name, sub: r["class"] || "Generic", kw: "", open: function () { G.MEDDB.openComposition(name); } });
      });
      return local;
    }, function () { return local; });
  }
  // Knowledge Library clinical protocols (kb-protocols.js). The catalogue loads once on first use;
  // aliases ride in kw so "DKA" or "STEMI" finds the protocol. Hidden when smd_kb_protocols is off.
  function protoProvider(q) {
    var P = G.SMD_KBPROTO;
    try { if (!P || !P.loadIndex || (G.SMD_KBPROTO_FLAGS && !G.SMD_KBPROTO_FLAGS.on())) return Promise.resolve([]); } catch (e) { return Promise.resolve([]); }
    return P.loadIndex().then(function () {
      return P.search(q).slice(0, 12).map(function (p) {
        return { cat: "proto", id: p.id, title: p.title, sub: P.subjectLabel(p.subject) + " \u00b7 " + p.population + (P.BASIS && P.BASIS[p.basis] ? " \u00b7 " + P.BASIS[p.basis] : ""), kw: (p.aliases || []).concat(p.sources || []).join(" "), open: function () { P.open({ id: p.id }); } };
      });
    }, function () { return []; });
  }
  // Specialty kits (specialty-kits.js): every kit and every kit tool ("growth chart", "EDD", "burns").
  // The bundle loads once on first use. Hidden when smd_specialty_kits is off.
  function kitsProvider() {
    var K = G.SMD_KITS;
    try { if (!K || !K.loadKits || (K.on && !K.on())) return Promise.resolve([]); } catch (e) { return Promise.resolve([]); }
    return K.loadKits().then(function () {
      var groups = {}, out = [];
      (K.groups() || []).forEach(function (g) { groups[g[0]] = g[1]; });
      (K.kits() || []).forEach(function (k) {
        var toolNames = (k.tools || []).map(function (t) { var T = K._tools[t]; return T ? T.title : ""; });
        out.push({ cat: "kits", id: k.id, title: k.label, sub: "Specialty kit" + (groups[k.group] ? " \u00b7 " + groups[k.group] : ""),
          kw: [k.short, k.id].concat(toolNames, (k.sections || []).map(function (x) { return x.title; })).join(" "),
          open: (function (id) { return function () { K.open({ kit: id }); }; })(k.id) });
        (k.tools || []).forEach(function (t) {
          var T = K._tools[t]; if (!T || T.opdOnly) return;
          out.push({ cat: "kits", id: k.id + ":" + t, title: T.title, sub: "Kit tool \u00b7 " + k.label, kw: (T.kw || "") + " " + t.replace(/-/g, " "),
            open: (function (id, tool) { return function () { K.open({ kit: id, tool: tool }); }; })(k.id, t) });
        });
      });
      return out;
    }, function () { return []; });
  }
  // Every lesson of the learning modules and every CliniX topic ("glaucoma lesson", "squint"): none could be found from outside
  // its module (owner 2026-12-25). The lists load once, on the first search; a module that is switched off is left out.
  var LEARN = [["OPHTHALMOS", "ophthalmos", "Ophthalm\u00f3s"], ["TOKOS", "tokos", "Tok\u00f3s"], ["NARKE", "narke", "Anaesthetica"], ["NEURON", "neuron", "Ne\u00fbron"], ["OTOS", "otos", "Ot\u00f3s"], ["KARDIA", "kardia", "KardiQ X"]];
  var learnP = null;
  function getJ(u) { if (!G.fetch) return Promise.resolve(null); return G.fetch(u).then(function (r) { return r.ok ? r.json() : null; }).then(null, function () { return null; }); }
  function openLesson(key, id) {
    function go() {
      var M = G[key]; if (!M || !M.open) return;
      if (M.openLesson) return M.openLesson(id);
      M.open();
      // Ophthalm\u00f3s is a copy of its own repo and must stay identical, so its lesson row's own action is used once its list has loaded.
      var A = M._internal && M._internal.ACTIONS, n = 0;
      (function wait() {
        if (!M.isOpen()) return;
        if (A && A.lesson && M._st.cfg && M._learn && M._learn.meta(id)) return A.lesson({ getAttribute: function () { return id; } });
        if (++n < 60) setTimeout(wait, 150);
      })();
    }
    var L = G[key + "_LOADER"]; if (L && L.load) L.load().then(go, function () { if (G[key]) G[key].open(); }); else go();
  }
  function lessonItems(ix, m) {
    var out = [];
    ((ix && ix.units) || []).forEach(function (u) {
      var un = (u.title && u.title.en) || "";
      (u.lessons || []).forEach(function (id) {
        var l = ix.lessons && ix.lessons[id], t = l && l.title && l.title.en; if (!t) return;
        out.push({ cat: "learn", id: m[1] + ":" + id, title: t, sub: "Lesson \u00b7 " + m[2] + (un ? " \u00b7 " + un : ""), kw: "learn lessons teach " + m[1] + " " + id.replace(/[-_]/g, " "), open: function () { openLesson(m[0], id); } });
      });
    });
    return out;
  }
  function clinixItems(mf) {
    var out = [];
    ((mf && mf.systems) || []).forEach(function (s) { (s.diseases || []).forEach(function (d) {
      out.push({ cat: "learn", id: "clinix:" + d.id, title: d.title, sub: "Case and viva \u00b7 CliniX \u00b7 " + s.title, kw: "learn lessons teach clinix osce " + (d.subtitle || ""), open: function () { G.CLINIX.openTopic(d.id); } });
    }); });
    return out;
  }
  function learnProvider() {
    if (!learnP) learnP = Promise.all(LEARN.map(function (m) { return getJ((G["SMD_" + m[0] + "_BASE"] || "/" + m[1] + "/") + "learn/index.json").then(function (ix) { return lessonItems(ix, m); }); })
      .concat([getJ("/clinix/manifest.json").then(clinixItems)])).then(function (l) { if (!l.some(function (x) { return x.length; })) learnP = null; return l; });
    return learnP.then(function (l) {
      var out = [];
      l.forEach(function (x, i) {
        var m = LEARN[i], L = m && G[m[0] + "_LOADER"];
        if (m ? G[m[0]] && !(L && L.enabled && !L.enabled()) : G.CLINIX && G.CLINIX.isOn && G.CLINIX.isOn()) out = out.concat(x);
      });
      return out;
    });
  }
  function icdProvider(q) {
    if (!G.SMD_ICD || !G.SMD_ICD.localSearch) return Promise.resolve([]);
    return G.SMD_ICD.localSearch(q, 10).then(function (rows) {
      return (rows || []).map(function (r) { return { cat: "icd", id: r.id, title: r.code + "  " + r.title, sub: r.system || "", kw: "", open: function () { G.SMD_ICD.openCode(r.id); } }; });
    }, function () { return []; });
  }
  function providers() {
    return [
      { cat: "tools", items: toolsProvider }, { cat: "calcs", items: calcsProvider },
      { cat: "drugs", query: drugsProvider, preRanked: true }, { cat: "kb", query: kbProvider, preRanked: true },
      { cat: "proto", query: protoProvider, preRanked: true }, { cat: "kits", query: kitsProvider },
      { cat: "learn", query: learnProvider },
      { cat: "syn", items: synProvider }, { cat: "icd", query: icdProvider, preRanked: true },
      { cat: "settings", items: settingsProvider }
    ];
  }
  function askItem(q) {
    return { cat: "ask", id: "ask", title: 'Ask MaiK about "' + q + '"', sub: "Grounded clinical AI", kw: "",
      open: function () { if (G.SMD_askMaik) G.SMD_askMaik(q); else if (G.SMD_openRoute) G.SMD_openRoute("askai"); } };
  }

  var API = { CATS: CATS, terms: terms, score: score, rank: rank, providers: providers, askItem: askItem, lessonItems: lessonItems, _version: 1 };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.SMD_SEARCH = API;
  if (typeof document === "undefined") return;   // node: ranking only

  /* ---------- kill switch ---------- */
  function killed() {
    try { var m = (location.search.match(/[?&]usearch=([^&]+)/) || [])[1]; if (m != null) return m === "0"; } catch (e) {}
    try { return localStorage.getItem("smd_universal_search") === "0"; } catch (e) { return false; }
  }
  if (killed()) return;

  /* ---------- state ---------- */
  var ST = { q: "", cat: "all", sel: -1, token: 0, async: {}, _flat: [], _ask: null };   // async[cat] = { pending, items }
  var SYNC_LIMIT_ALL = 4, FILTER_LIMIT = 200, ASYNC_DEBOUNCE = 200, MINLEN_ASYNC = 2;
  var RECENT_KEY = "smd_recent_searches", RECENT_MAX = 8;        // same key reasoning.js:3234 already uses
  function ico(n, c) { return (G.ICONS && G.ICONS.get) ? G.ICONS.get(n, c || "us-ico") : ""; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function recentGet() { try { var a = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); return Array.isArray(a) ? a.filter(function (x) { return typeof x === "string"; }) : []; } catch (e) { return []; } }
  function recentPush(q) {
    q = String(q || "").trim(); if (q.length < 2 || q.length > 60) return;
    try { var a = recentGet().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); }); a.unshift(q); localStorage.setItem(RECENT_KEY, JSON.stringify(a.slice(0, RECENT_MAX))); } catch (e) {}
  }
  function recentDel(q) {
    q = String(q || "").trim();
    try { var a = recentGet().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); }); localStorage.setItem(RECENT_KEY, JSON.stringify(a)); } catch (e) {}
    render();
  }
  function recentClear() { try { localStorage.removeItem(RECENT_KEY); } catch (e) {} render(); }

  /* ---------- DOM ---------- */
  var root = null, input = null, body = null, chips = null, clearBtn = null, backdrop = null;
  function ensureDOM() {
    if (root) return;
    backdrop = document.createElement("div"); backdrop.id = "usBackdrop"; backdrop.className = "us-backdrop"; backdrop.hidden = true; backdrop.style.display = "none"; backdrop.style.pointerEvents = "none";
    root = document.createElement("section"); root.id = "usPanel"; root.className = "us-panel"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Search StewardMD"); root.hidden = true; root.style.display = "none"; root.style.pointerEvents = "none";
    root.innerHTML =
      '<header class="us-head">' +
        '<button id="usCancel" class="us-back" type="button" aria-label="Close search">' + ico("chev") + '</button>' +
        '<div class="us-field">' + ico("search") +
          '<input id="usInput" class="us-input" type="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="Search StewardMD" aria-controls="usBody" placeholder="Drugs, scores, diseases, codes" disabled>' +
          '<button id="usClear" class="us-clear" type="button" aria-label="Clear search" hidden>' + ico("x") + '</button>' +
        '</div>' +
      '</header>' +
      '<div id="usChips" class="us-chips" role="group" aria-label="Filter by category"></div>' +
      '<div id="usBody" class="us-body" role="listbox" aria-label="Results"></div>';
    document.body.appendChild(backdrop); document.body.appendChild(root);
    input = root.querySelector("#usInput"); body = root.querySelector("#usBody"); chips = root.querySelector("#usChips"); clearBtn = root.querySelector("#usClear");
    /* FASTUP 2.6 (smd_fastup / smd_fastup_search): rendering the results costs 30-85 ms per keystroke at 4x CPU, so
     * fast typing queued frames behind it. With the flag on the first key renders at once and a burst of keys renders
     * once, 90 ms after the last; any other key (Enter, arrows) first renders what is typed. */
    var fast = false; try { fast = !!(G.SMD_FASTUP && G.SMD_FASTUP.on("search")); } catch (e) {}
    var typeT = 0, lastKeyAt = 0;
    function flushType() { if (!typeT) return; clearTimeout(typeT); typeT = 0; setQuery(input.value); }
    input.addEventListener("input", function () {
      if (!fast) { setQuery(input.value); return; }
      var now = Date.now(), burst = now - lastKeyAt < 250; lastKeyAt = now;
      if (!burst && !typeT) { setQuery(input.value); return; }
      clearTimeout(typeT); typeT = setTimeout(function () { typeT = 0; setQuery(input.value); }, 90);
    });
    input.addEventListener("keydown", function (e) { if (e.key && e.key.length > 1) flushType(); onKey(e); });
    // Hairline under the bar only once the results scroll under it (iOS bar behaviour).
    body.addEventListener("scroll", function () { var on = body.scrollTop > 2; if (root.classList.contains("us-scrolled") !== on) root.classList.toggle("us-scrolled", on); }, { passive: true });
    clearBtn.addEventListener("click", function () { setQuery(""); input.focus(); });
    var cancelBtn = root.querySelector("#usCancel");
    cancelBtn.addEventListener("click", close);
    cancelBtn.addEventListener("touchend", function (e) { e.preventDefault(); close(); });
    backdrop.addEventListener("click", close);
    backdrop.addEventListener("touchend", function (e) { e.preventDefault(); close(); });
    chips.addEventListener("click", function (e) { var b = e.target.closest(".us-chip"); if (b) { ST.cat = b.getAttribute("data-cat"); ST.sel = -1; render(); } });
    body.addEventListener("click", function (e) {
      var more = e.target.closest(".us-more"); if (more) { ST.cat = more.getAttribute("data-cat"); ST.sel = -1; render(); return; }
      var rdel = e.target.closest(".us-recent-del");
      if (rdel) {
        var prc = rdel.closest(".us-recent");
        if (prc) recentDel(prc.getAttribute("data-q"));
        return;
      }
      var rc = e.target.closest(".us-recent"); if (rc) { setQuery(rc.getAttribute("data-q")); return; }
      var cl = e.target.closest("#usRecentClear"); if (cl) { recentClear(); return; }
      var br = e.target.closest(".us-browse"); if (br) { ST.cat = br.getAttribute("data-cat"); render(); return; }
      var row = e.target.closest(".us-row"); if (row) activate(row);
    });
  }

  /* ---------- querying ---------- */
  var asyncTimer = null;
  // FASTUP 1.1b: the Knowledge Base text has arrived and its search index is rebuilt: run the open query again so
  // diseases matched only in their text join the list (names, aliases and abbreviations were already shown).
  try {
    G.addEventListener("smd-kb-index", function () {
      if (input && ST.q && document.body.classList.contains("us-open")) setQuery(ST.q);
    });
  } catch (e) {}
  function setQuery(q) {
    ST.q = q; ST.sel = -1; if (input && input.value !== q) input.value = q;
    clearBtn.hidden = !q;
    clearTimeout(asyncTimer);
    var tok = ++ST.token;
    ST.async = {};
    if (terms(q).join(" ").length >= MINLEN_ASYNC) {
      providers().forEach(function (p) { if (p.query) ST.async[p.cat] = { pending: true, items: [] }; });
      asyncTimer = setTimeout(function () {
        providers().forEach(function (p) {
          if (!p.query) return;
          p.query(q).then(function (items) {
            if (tok !== ST.token) return;                        // stale response; a newer query is live
            ST.async[p.cat] = { pending: false, items: p.preRanked ? (items || []) : rank(q, items) };
            render();
          }).catch(function () {
            if (tok !== ST.token) return;
            ST.async[p.cat] = { pending: false, items: [] };
            render();
          });
        });
      }, ASYNC_DEBOUNCE);
    }
    render();                                                    // local results and skeletons: synchronous, no debounce
  }
  function collect() {                                           // -> { cat: item[] } for the current query
    var out = {}, q = ST.q, hasQ = terms(q).length > 0;
    providers().forEach(function (p) {
      if (p.items) { var its = p.items(); out[p.cat] = hasQ ? rank(q, its) : its.slice().sort(function (a, b) { return String(a.title).localeCompare(String(b.title)); }); }
      else out[p.cat] = ST.async[p.cat] ? ST.async[p.cat].items : [];
    });
    var pre = hasQ ? prefilledCalc(q) : null;
    if (pre) out.calcs = [pre].concat((out.calcs || []).filter(function (it) { return it.id !== pre.id; }));
    if (hasQ) out.tools = problemTools(q, out.tools || []);
    return out;
  }
  /* Problem search (owner 2026-11-07): a doctor types the problem, not the tool's name ("sodium 122", "dose for a
   * child", "stage breast cancer"). tool-groups.js suggest() maps the words to tools; those lead the Tools list,
   * marked "Fits your search", ahead of the title matches. Only tools the user can open (the SMD_HOME_TOOLS list). */
  function problemTools(q, ranked) {
    var TG = G.SMD_TOOL_GROUPS, sug = [];
    try { sug = (TG && TG.suggest) ? TG.suggest(q, 3) : []; } catch (e) { sug = []; }
    if (!sug.length) return ranked;
    var all = toolsProvider(), lead = [];
    sug.forEach(function (s) {
      for (var i = 0; i < all.length; i++) if (all[i].id === s.act) {
        var it = all[i]; lead.push({ cat: "tools", id: it.id, title: it.title, sub: "Fits your search: " + it.sub, kw: it.kw, open: it.open }); break;
      }
    });
    var ids = lead.map(function (x) { return x.id; });
    return lead.concat(ranked.filter(function (it) { return ids.indexOf(it.id) < 0; }));
  }
  /* "crcl 72F 58kg cr 1.4" (flag smd_calc_prefill): the numbers never match a title, so the calculator
   * was not found at all. Find it by the words left after the attributed values are removed, and offer
   * it opened with those values. The result shown is MEDCALC.run's, never a model's. */
  function prefilledCalc(q) {
    try {
      if (localStorage.getItem("smd_calc_prefill") !== "1") return null;
      var M = G.MEDCALC, P = G.SMD_CPARAMS, F = G.SMD_CALC_PREFILL;
      if (!M || !M.find || !P || !F) return null;
      var hit = M.find(P.stripValues(q));
      if (!hit) return null;
      var pf = F.forText(hit.id, q, { calc: M.get(hit.id) });
      if (!pf) return null;
      var vals = pf.used.map(function (u) { return u.label + " " + (typeof u.value === "boolean" ? (u.value ? "yes" : "no") : u.value + (u.unit ? " " + u.unit : "")); }).join(" · ");
      var res = null; try { res = M.run(hit.id, pf.prefill); } catch (e) {}
      var rv = (res && res.value != null && res.value !== "—") ? " → " + res.value + (res.unit ? " " + res.unit : "") + (pf.notStated.length ? " (partial)" : "") : "";
      var miss = pf.notStated.length ? " · not stated: " + pf.notStated.length : "";
      return { cat: "calcs", id: hit.id, title: hit.title + " with your values", sub: vals + rv + miss, kw: "",
        open: function () { M.open(hit.id, F.forText(hit.id, q, { calc: M.get(hit.id) }).prefill); } };
    } catch (e) { return null; }
  }

  /* ---------- rendering ---------- */
  function rowHTML(it, idx, catIcon) {
    return '<button id="us-row-' + idx + '" class="us-row" role="option" type="button" data-cat="' + esc(it.cat) + '" data-id="' + esc(it.id) + '" data-idx="' + idx + '" aria-selected="' + (idx === ST.sel) + '">' +
      // Ask row: spark glyph under the MaiK mark, so a failed mark image never leaves a blank teal square.
      '<span class="us-row-ico">' + (it.cat === "ask" && G.SMD_MAIK_MARK
        ? ico("spark") + G.SMD_MAIK_MARK.html("mark", { size: 20, cls: "us-ico us-ask-mark" }).replace("<img ", '<img onerror="this.style.display=\'none\'" ')
        : ico(catIcon)) + '</span>' +
      '<span class="us-row-txt"><span class="us-row-t">' + (it.cat === "ask" && G.SMD_MAIK_MARK ? G.SMD_MAIK_MARK.label(esc(it.title)) : esc(it.title)) + '</span>' + (it.sub ? '<span class="us-row-s">' + esc(it.sub) + '</span>' : "") + '</span>' +
      ico("chev", "us-ico us-row-chev") + '</button>';
  }
  function skeletonHTML() { return '<div class="us-skel" aria-hidden="true"><i></i><i></i><i></i></div>'; }
  function visibleCat(c) { return ST.cat === "all" || ST.cat === c.key; }
  function render() {
    if (!root) return;
    var q = ST.q, hasQ = terms(q).length > 0, byCat = collect(), html = "", idx = 0, shownCats = [], total = 0, cap = ST.cat === "all" ? SYNC_LIMIT_ALL : FILTER_LIMIT;
    CATS.forEach(function (c) { var n = (byCat[c.key] || []).length, pend = !!(ST.async[c.key] && ST.async[c.key].pending); if (n || pend) { shownCats.push({ c: c, n: n }); total += n; } });
    ST._flat = []; ST._ask = null;
    if (!hasQ && ST.cat === "all") {                             // zero state: recents + browse
      chips.innerHTML = "";
      var rec = recentGet();
      if (rec.length) {
        html += '<div class="us-sec"><div class="us-sec-h">' + ico("clock") + ' Recent searches<button id="usRecentClear" class="us-link" type="button">Clear all</button></div><div class="us-recents">' +
          rec.map(function (r) { return '<span class="us-recent" data-q="' + esc(r) + '"><span class="us-recent-txt">' + esc(r) + '</span><button class="us-recent-del" type="button" aria-label="Remove ' + esc(r) + '">&times;</button></span>'; }).join("") + '</div></div>';
      }
      html += '<div class="us-sec"><div class="us-sec-h">Browse</div><div class="us-browse-grid">' +
        CATS.map(function (c) { return '<button class="us-browse" type="button" data-cat="' + c.key + '">' + ico(c.icon) + '<span>' + esc(c.label) + '</span></button>'; }).join("") + '</div></div>';
      body.innerHTML = html; return;
    }
    var chipX = chips.scrollLeft;                                // the bar scrolls sideways; a repaint must not jump it back
    chips.innerHTML = '<button class="us-chip" type="button" data-cat="all" aria-pressed="' + (ST.cat === "all") + '">All' + (hasQ ? ' <b>' + total + '</b>' : "") + '</button>' +
      (hasQ ? shownCats : CATS.map(function (c) { return { c: c, n: 0 }; })).map(function (x) { return '<button class="us-chip" type="button" data-cat="' + x.c.key + '" aria-pressed="' + (ST.cat === x.c.key) + '">' + esc(x.c.label) + (x.n ? ' <b>' + x.n + '</b>' : "") + '</button>'; }).join("");
    chips.scrollLeft = chipX;
    CATS.forEach(function (c) {
      if (!visibleCat(c)) return;
      var items = byCat[c.key] || [], pend = !!(ST.async[c.key] && ST.async[c.key].pending), shown = items.slice(0, cap);
      if (!items.length && !pend) {
        if (!hasQ && ST.cat === c.key) html += '<div class="us-empty"><div class="us-empty-t">Type to search ' + esc(c.label.toLowerCase()) + '</div></div>';
        return;
      }
      html += '<div class="us-sec" data-cat="' + c.key + '"><div class="us-sec-h">' + ico(c.icon) + " " + esc(c.label) + '</div>';
      if (pend && !items.length) html += skeletonHTML();
      shown.forEach(function (it) { html += rowHTML(it, idx++, c.icon); ST._flat.push(it); });
      if (items.length > cap) html += '<button class="us-more" type="button" data-cat="' + c.key + '">See all ' + items.length + '</button>';
      html += '</div>';
    });
    if (hasQ) {
      if (!total) html += '<div class="us-empty"><div class="us-empty-t">No results for "' + esc(q) + '"</div><div class="us-empty-s">Check the spelling, or try a brand name or a score name.</div></div>';
      ST._ask = askItem(q);
      html += '<div class="us-sec" data-cat="ask"><div class="us-sec-h">' + ico("ai") + ' Ask</div>' + rowHTML(ST._ask, idx++, "spark") + '</div>';
      ST._flat.push(ST._ask);
    }
    body.innerHTML = html;
  }

  /* ---------- activation and keyboard ---------- */
  function activate(rowEl) {
    var i = Number(rowEl.getAttribute("data-idx")), it = ST._flat[i]; if (!it) return;
    if (ST.q) recentPush(ST.q);
    close();
    try { it.open(); } catch (e) {}
  }
  function onKey(e) {
    var rows = body.querySelectorAll(".us-row"), n = rows.length, i;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!n) return; e.preventDefault();
      ST.sel = e.key === "ArrowDown" ? Math.min(n - 1, ST.sel + 1) : Math.max(0, ST.sel - 1);
      for (i = 0; i < n; i++) rows[i].setAttribute("aria-selected", String(i === ST.sel));
      if (input) input.setAttribute("aria-activedescendant", ST.sel >= 0 ? "us-row-" + ST.sel : "");
      rows[ST.sel].scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter") { e.preventDefault(); if (!n) return; activate(rows[ST.sel >= 0 ? ST.sel : 0]); }
  }

  /* ---------- open / close ---------- */
  var closeTimer = null, openTimer = null, openRaf = null, isOpen = false;
  function open() {
    ensureDOM();
    isOpen = true;
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    if (openTimer) { clearTimeout(openTimer); openTimer = null; }
    if (openRaf && typeof cancelAnimationFrame === "function") { cancelAnimationFrame(openRaf); openRaf = null; }
    ST.cat = "all"; ST.sel = -1; ST.async = {};
    if (input) input.disabled = false;
    root.hidden = false; root.style.display = "flex"; root.style.pointerEvents = "";
    if (backdrop) { backdrop.hidden = false; backdrop.style.display = "block"; backdrop.style.pointerEvents = ""; }
    document.body.classList.add("us-open");
    if (typeof requestAnimationFrame === "function") {
      openRaf = requestAnimationFrame(function () {
        openRaf = null;
        if (!isOpen) return;
        if (root) root.classList.add("on");
        if (backdrop) backdrop.classList.add("on");
      });
    }
    openTimer = setTimeout(function () {
      openTimer = null;
      if (!isOpen) return;
      if (root) root.classList.add("on");
      if (backdrop) backdrop.classList.add("on");
    }, 50);   // rAF stalls in background tabs; never leave the panel unstyled
    setQuery("");                                                 // fresh open always starts at zero state (recents + browse)
    if (input) input.focus();                                     // synchronous: same tap, keyboard rises on iOS
    try {
      if (G.SMD_LAZY_BOOT && G.SMD_LAZY_BOOT.isLazy) {
        ["calculators", "drugs_ddi"].forEach(function (mod) {
          if (G.SMD_LAZY_BOOT.isLazy(mod) && !G.SMD_LAZY_BOOT.loaded(mod)) {
            G.SMD_LAZY_BOOT.load(mod).then(function () { if (isOpen) setQuery(ST.q); }, function () {});
          }
        });
      }
    } catch (e) {}
  }
  function close() {
    if (!root) return;
    isOpen = false;
    if (openTimer) { clearTimeout(openTimer); openTimer = null; }
    if (openRaf && typeof cancelAnimationFrame === "function") { cancelAnimationFrame(openRaf); openRaf = null; }
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    root.classList.remove("on");
    if (backdrop) backdrop.classList.remove("on");
    document.body.classList.remove("us-open");
    root.style.pointerEvents = "none";
    if (backdrop) backdrop.style.pointerEvents = "none";
    if (input) {
      try { input.blur(); } catch (e) {}
      input.disabled = true;
    }
    var done = function () {
      if (isOpen) return;         // reopened before transition finished
      if (root) { root.hidden = true; root.style.display = "none"; root.style.pointerEvents = "none"; }
      if (backdrop) { backdrop.hidden = true; backdrop.style.display = "none"; backdrop.style.pointerEvents = "none"; }
      if (root) root.removeEventListener("transitionend", done);
    };
    root.addEventListener("transitionend", done);
    closeTimer = setTimeout(done, 220);   // reduced-motion may never fire transitionend
  }

  API.open = open; API.close = close; API.setQuery = function (q) { ensureDOM(); setQuery(q); };

  /* ---------- wrap the app.js globals ---------- */
  function wrap() {
    // The legacy #smdSearchPanel (app.js) is parked above the screen at z 401 with a 24 px shadow that bled over the
    // top of this panel and of home. It is never shown while this file runs, so hide it (search.css, html.us-on).
    if (document.documentElement && document.documentElement.classList) document.documentElement.classList.add("us-on");
    G.openSearch = open; G.closeSearch = close;                 // header button onclick, ACT.search, kbOpen all route here
    G.doSearch = function (q) { open(); setQuery(q); };
    G.clearSearch = function () { setQuery(""); };
    var btn = document.getElementById("smdSearchBtn"); if (btn) btn.setAttribute("title", "Search anything in StewardMD (Cmd+K)");
    document.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (isOpen) close(); else open();
      }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(wrap, 0); });
  else setTimeout(wrap, 0);                                      // after app.js's own DOMContentLoaded listener
})();
