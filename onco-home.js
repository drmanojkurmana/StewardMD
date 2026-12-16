/* onco-home.js — Onco Home reference workbench (window.SMD_ONCOHOME). Phase 8 P0.
 * Buildless ES5 IIFE. Full-screen overlay (#smdOncoHome) with open()/close(), a delegated click
 * handler and a paint()-style render, mirroring queue.js/opd-emr.js.
 *
 * This is a REFERENCE / TOOL LIBRARY (global search + a grouped tool grid), the complement to the
 * existing onco-*.js patient TREATMENT-PLAN executor. It never stores clinical content of its own —
 * every card/result deep-links into an EXISTING StewardMD asset:
 *   - Calculators & Prognostic Scores -> window.MEDCALC        (calculators.js, 405 calcs incl.
 *     ECOG/Karnofsky/Khorana/Calvert/Cockcroft-Gault — MEDCALC.list()/.open(id)/.openList(cat))
 *   - Diseases / Knowledge Base       -> window.KB_ENRICHMENT.byId (kb-loader.js-injected KB),
 *     filtered to oncology-tagged entries; opened via window.DX.openRef(id) (reasoning.js)
 *   - Drugs & Interactions            -> window.MEDDRUGS       (drugs.js ward formulary +
 *     interaction checker — MEDDRUGS.searchIndex(q)/.openList()/.openInteractions())
 *   - Protocols                       -> kb/protocols/index.json (id/name/lifecycleState metadata
 *     only) + window.OPDEMR.openProfile({tab:"onco"}) for the patient-scoped treatment-plan matrix
 *     (onco-protocols.js) — protocols are per-patient, so this needs a Ward Sync patient selected.
 *   - TNM cancer staging, CTCAE, IO toxicity -> full modules; sites/content not yet added render as
 *     labelled honest gaps, never fabricated tables.
 *
 * Search is a pure, deterministic function (substring + a small abbreviation map) — NO LLM ever
 * decides a dose/stage/score here. Flag: smd_onco_home (queue-flags.js), default OFF.
 * window.SMD_ONCOHOME + module.exports (the pure search fn, for node --test). */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : globalThis;

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  // Material Symbols Rounded, self-hosted (never emoji). The shared onco-home.css styles these spans.
  function ms(name) { return '<span class="material-symbols-rounded">' + name + "</span>"; }

  /* ==========================================================================================
   * Deterministic query expansion — a small oncology abbreviation/synonym map. Most KB entries
   * already contain the abbreviation verbatim (e.g. "NSCLC" appears in Lung Cancer's text), so
   * this is defense-in-depth for the entries/buckets that don't spell it out.
   * ========================================================================================== */
  var ABBR = {
    nsclc: "non small cell lung cancer", sclc: "small cell lung cancer",
    egfr: "epidermal growth factor receptor", alk: "anaplastic lymphoma kinase",
    her2: "human epidermal growth factor receptor 2", "her-2": "human epidermal growth factor receptor 2",
    pdl1: "programmed death ligand 1", "pd-l1": "programmed death ligand 1", pd1: "programmed death 1",
    cll: "chronic lymphocytic leukaemia", aml: "acute myeloid leukaemia", all: "acute lymphoblastic leukaemia",
    cml: "chronic myeloid leukaemia", nhl: "non hodgkin lymphoma", hl: "hodgkin lymphoma",
    dlbcl: "diffuse large b cell lymphoma", rcc: "renal cell carcinoma",
    hcc: "hepatocellular carcinoma", crc: "colorectal cancer", gist: "gastrointestinal stromal tumour",
    mds: "myelodysplastic syndrome", vte: "venous thromboembolism", cup: "carcinoma of unknown primary",
    tnm: "tumour node metastasis staging", ctcae: "common terminology criteria for adverse events",
    rchop: "r-chop", "r-chop": "rchop"
  };
  function expandTerms(qLower) {
    var out = [qLower];
    if (ABBR[qLower]) out.push(ABBR[qLower]);
    return out;
  }
  // Short terms (<=4 chars, e.g. "ecog") need a WORD-BOUNDARY match — a plain substring test lets
  // "ecog" false-positive-match inside "Recognition" (R-ECOG-nition). Longer terms/phrases stay a
  // simple substring test (mirrors the rest of the app's search — kbHasTok in reasoning.js applies
  // the same short-token whole-word rule).
  function hasTerm(text, term) {
    if (!term) return false;
    if (term.length > 4 || term.indexOf(" ") >= 0) return text.indexOf(term) >= 0;
    try { return new RegExp("\\b" + term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(text); } catch (e) { return text.indexOf(term) >= 0; }
  }
  function hay(text, terms) {
    text = (text || "").toLowerCase();
    for (var i = 0; i < terms.length; i++) { if (terms[i] && hasTerm(text, terms[i])) return true; }
    return false;
  }

  /* ==========================================================================================
   * Adapters over EXISTING data sources. Never a local copy of clinical content — these read the
   * live globals injected by calculators.js / kb-loader.js / drugs.js and cache only a cheap index.
   * ========================================================================================== */
  function calcCatalog() { try { return (G.MEDCALC && G.MEDCALC.list) ? G.MEDCALC.list() : []; } catch (e) { return []; } }

  var ONCO_KB_RE = /onco|cancer|leukaemia|leukemia|lymphoma|myelom|carcinom|sarcoma|neoplas|malignan/i;
  var _kbIdx = null;
  function kbIndex() {
    if (_kbIdx && _kbIdx.length) return _kbIdx;   // never cache an empty index — the KB script may still be loading
    var H = (G.KB_ENRICHMENT && G.KB_ENRICHMENT.byId) || {};
    var arr = [];
    for (var id in H) {
      if (!Object.prototype.hasOwnProperty.call(H, id)) continue;
      var d = H[id] || {};
      if (!ONCO_KB_RE.test((d.system || "") + " " + (d.name || ""))) continue;
      var extra = [].concat(d.clinicalPearls || [], d.pathophysiology || [], d.redFlags || []).join(" ");
      var text = ((d.name || "") + " " + id.replace(/_/g, " ") + " " + (d.system || "") +
        " " + (d.aliases || []).join(" ") + " " + extra).toLowerCase();
      arr.push({ id: id, name: d.name || id, system: d.system || "", text: text });
    }
    arr.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    // FASTUP 1.1b: made from lite entries (names, aliases) until the full text arrives; rebuilt then
    var K = G.SMD_KBDATA; if (K && K.allFull && !K.allFull()) arr.lite = true;
    if (arr.length) _kbIdx = arr;
    return arr;
  }
  try {
    G.addEventListener("smd-kb-full", function () {
      if (!_kbIdx || !_kbIdx.lite) return;
      _kbIdx = null;
      try { if (st.q && document.getElementById("ohSearch")) renderResults(); } catch (e) {}
    });
  } catch (e) {}

  function drugSearch(qLower) { try { return (G.MEDDRUGS && G.MEDDRUGS.searchIndex) ? G.MEDDRUGS.searchIndex(qLower) : []; } catch (e) { return []; } }

  // Protocol metadata only (id/name/diseaseId/lifecycleState) — the actual template content
  // (drugs/doses) lives server-side and is never fetched/duplicated here.
  var _protocols = [], _protoLoaded = false;
  function loadProtocols() {
    if (!G.fetch) { _protoLoaded = true; return; }
    try {
      var idxUrl = "/kb/protocols/index.json";
      ((G.SMD_CONTENT && G.SMD_CONTENT.fetchJSON)
        ? G.SMD_CONTENT.fetchJSON(idxUrl, { optional: true })
        : G.fetch(idxUrl).then(function (r) { return (r && r.ok) ? r.json() : null; }))
        .then(function (j) { var all = (j && (j.protocols || j)) || []; if (!(all instanceof Array)) all = []; _protocols = all; })   // show the full library; each row carries a lifecycle/DRAFT badge, and the detail view is labelled reference-only (was filtered to non-experimental -> looked empty since 123/124 are experimental)
        .catch(function () {})
        .then(function () { _protoLoaded = true; renderResults(); });   // resolve any skeleton once the index arrives
    } catch (e) { _protoLoaded = true; }
  }

  /* ==========================================================================================
   * PURE, deterministic, unit-testable categorized search. No LLM, ever — every hit routes to an
   * existing tool that owns the real computation/content.
   * ========================================================================================== */
  /* Animated drug mechanism figures for oncology (fig-viewer.js registry): one per anticancer drug, plus the class figures. */
  var ONC_FIG = /-mechanism-adverse-effects$|^immune-checkpoint-inhibitors|^tyrosine-kinase-inhibitors|^cml-philadelphia/;
  function oncFigs() { var L = []; try { L = (G.SMD_FIG && G.SMD_FIG.list && G.SMD_FIG.list()) || []; } catch (e) {} return L.filter(function (f) { return ONC_FIG.test(f.id); }); }
  function figRowHtml(f) { return '<button class="oh-row" data-oh-act="fig:' + esc(f.id) + '"><span class="oh-row-t">' + esc(f.title) + '</span><span class="oh-row-s">' + esc(f.blurb || "Animated: how it works and why side effects happen") + "</span></button>"; }
  function drugMechHtml() {
    var L = oncFigs();
    return '<button class="oh-back-inline" data-oh-act="home-dash">&lsaquo; Back</button>' +
      '<div class="oh-sec-h">Anticancer drug mechanisms</div>' +
      '<div class="oh-ctx-note">Animated: how each drug works on the tumour and why its side effects happen. Move the course slider and choose a protective measure to see the difference.</div>' +
      '<div class="oh-sec">' + (L.length ? L.map(figRowHtml).join("") : emptyHtml("animation", "Figures are still loading. Try again in a moment.")) + "</div>";
  }
  function search(q) {
    q = String(q == null ? "" : q).trim().toLowerCase();
    if (!q) return { diseases: [], calculators: [], drugs: [], protocols: [], figs: [] };
    var terms = expandTerms(q);

    var calculators = calcCatalog().filter(function (c) {
      return hay((c.title || "") + " " + (c.desc || "") + " " + (c.cat || "") + " " + (c.id || ""), terms);
    }).sort(function (a, b) {
      var ao = a.cat === "Oncology" ? 0 : 1, bo = b.cat === "Oncology" ? 0 : 1;
      if (ao !== bo) return ao - bo;
      return String(a.title || "").localeCompare(String(b.title || ""));
    }).map(function (c) { return { id: c.id, title: c.title, cat: c.cat, desc: c.desc }; });

    var _ki = kbIndex(); if (_ki.lite && G.SMD_KBDATA) G.SMD_KBDATA.full();   // text hits join when it arrives
    var diseases = _ki.filter(function (d) { return hay(d.text, terms); })
      .map(function (d) { return { id: d.id, name: d.name, system: d.system }; });

    var drugsOut = [], seenGen = {};
    for (var ti = 0; ti < terms.length; ti++) {
      drugSearch(terms[ti]).forEach(function (d) {
        if (seenGen[d.generic]) return;
        seenGen[d.generic] = true;
        drugsOut.push({ generic: d.generic, cls: d.cls, brands: d.brands, dose: d.dose });
      });
    }

    var protocols = (_protocols || []).filter(function (p) {
      return hay((p.name || "") + " " + (p.id || "") + " " + (p.diseaseId || ""), terms);
    }).map(function (p) { return { id: p.id, name: p.name, diseaseId: p.diseaseId, lifecycleState: p.lifecycleState }; });

    var figs = oncFigs().filter(function (f) { return hay((f.title || "") + " " + (f.blurb || "") + " " + (f.id || ""), terms); });

    return { diseases: diseases, calculators: calculators, drugs: drugsOut, protocols: protocols, figs: figs };
  }

  /* ==========================================================================================
   * Overlay UI — mirrors queue.js: #smdOncoHome, open()/close(), one delegated click handler.
   * The header + search input are painted ONCE (paintShell); only #ohResults is repainted per
   * keystroke, so typing never blurs the input (same fix queue.js applies to its live search).
   * ========================================================================================== */
  var st = { q: "", ctx: null, mode: null, favIndex: {} };

  /* ---- Feature 4: Favorites + Recent (onco-favorites.js). Pure UX, no clinical content. Star a tool
   * card / disease / calculator, and a recent-items list across Onco Home. Star rendering + recording
   * are entirely no-op unless the flag is on AND window.SMD_ONCOFAV loaded (private-mode safe). ---- */
  function favOn() { return flag("smd_onco_favorites") && !!G.SMD_ONCOFAV; }
  function starHtml(item) {
    if (!favOn()) return "";
    st.favIndex[item.id] = item;
    var on = false; try { on = G.SMD_ONCOFAV.has(item.id); } catch (e) {}
    return '<button class="oh-star' + (on ? " on" : "") + '" data-oh-fav="' + esc(item.id) + '" aria-label="' + (on ? "Remove favourite" : "Add favourite") + '">' + ms("star") + "</button>";
  }
  // Wrap navigational HTML with a star sibling (never nested inside the button) when favorites is on.
  function wrapStar(inner, item, cls) { var s = starHtml(item); return s ? '<div class="' + (cls || "oh-star-row") + '">' + inner + s + "</div>" : inner; }
  function favRowHtml(item) {
    st.favIndex[item.id] = item;
    var inner = '<button class="oh-favchip" data-oh-act="' + esc(item.act) + '"><span class="oh-favchip-t">' + esc(item.label) + "</span></button>";
    return wrapStar(inner, item, "oh-star-row");
  }
  function favSection() {
    if (!favOn()) return "";
    var favs = [];
    try { favs = G.SMD_ONCOFAV.all() || []; } catch (e) {}
    if (!favs.length) return "";
    return '<div class="oh-grp"><div class="oh-grp-h">Favourites</div><div class="oh-favlist">' + favs.map(favRowHtml).join("") + "</div></div>";
  }
  function toggleFav(id) {
    try { if (G.SMD_ONCOFAV) G.SMD_ONCOFAV.toggle(st.favIndex[id] || { id: id, label: id, act: "" }); } catch (e) {}
    renderResults();
  }

  function flagOn() { try { return !!(G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_onco_home")); } catch (e) { return false; } }
  function flag(name) { try { return !!(G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool(name)); } catch (e) { return false; } }
  // Tall-man (item 2): applied only when smd_onco_tallman is on; a no-op otherwise. Never fabricates.
  function tallman(name) { try { return (G.SMD_ONCOTALLMAN && flag("smd_onco_tallman")) ? G.SMD_ONCOTALLMAN.apply(name) : name; } catch (e) { return name; } }
  function rootEl() { var el = document.getElementById("smdOncoHome"); if (!el) { el = document.createElement("div"); el.id = "smdOncoHome"; el.className = "oh-overlay"; document.body.appendChild(el); } return el; }
  function toast(m) { try { var f = G.toast || G.SMD_toast; if (f) f(m); } catch (e) {} }

  // Best-effort identity-only read of the Ward Sync selected patient (name/mrn — GHIS exposes no
  // vitals/labs accessor today; see the "concerns" note in the PR/report). Callers may instead pass
  // an explicit ctx to open({...}) — this is the primary, fully-tested path (unit + CDP).
  function livePatientContext() {
    try {
      if (G.SMD_ONCO_ORGAN_DOSE && G.SMD_ONCO_ORGAN_DOSE.fetchWardSyncPatientLabs) {
        var wsq = G.SMD_ONCO_ORGAN_DOSE.fetchWardSyncPatientLabs(G);
        if (wsq && wsq.patient && wsq.patient.id) {
          return {
            patient: { name: wsq.patient.name, patientId: wsq.patient.id },
            heightCm: wsq.vitals.heightCm,
            weightKg: wsq.vitals.weightKg,
            age: wsq.vitals.age,
            sex: wsq.vitals.sex,
            creatinine: wsq.labs.serumCreatinine,
            renal: wsq.labs.crcl ? "CrCl " + wsq.labs.crcl + " mL/min" : null
          };
        }
      }
      var p = G.GHISMEDS && G.GHISMEDS.getSelectedPatient && G.GHISMEDS.getSelectedPatient();
      if (p && p.patientId) return { patient: { name: p.name, patientId: p.patientId } };
    } catch (e) {}
    return null;
  }

  function chip(label, kind) { return '<span class="oh-chip oh-chip-' + esc(kind || "") + '">' + esc(label) + "</span>"; }
  function bsaChip(ctx) {
    if (!ctx || !(ctx.heightCm > 0) || !(ctx.weightKg > 0)) return "";
    var bsa = null;
    try { bsa = (G.SMD_ONCODOSE && G.SMD_ONCODOSE.bsaMosteller) ? G.SMD_ONCODOSE.bsaMosteller(ctx.heightCm, ctx.weightKg) : null; } catch (e) {}
    if (bsa == null) return "";
    return chip("BSA " + (Math.round(bsa * 100) / 100) + " m2 (computed)", "calc");
  }
  // Patient-context strip: VERIFY/EDIT chips only — never an auto-decision. Hidden entirely when
  // no context is available (nothing to show beats a fabricated default).
  function contextStrip(ctx) {
    if (!ctx) return "";
    var chips = [];
    if (ctx.patient && ctx.patient.name) chips.push(chip(ctx.patient.name + (ctx.patient.patientId ? " #" + ctx.patient.patientId : ""), "id"));
    if (ctx.age != null) chips.push(chip(ctx.age + " yrs", "verify"));
    if (ctx.sex) chips.push(chip(String(ctx.sex).toUpperCase(), "verify"));
    if (ctx.heightCm != null) chips.push(chip(ctx.heightCm + " cm", "verify"));
    if (ctx.weightKg != null) chips.push(chip(ctx.weightKg + " kg", "verify"));
    if (ctx.creatinine != null) chips.push(chip("Creat " + ctx.creatinine + " mg/dL", "verify"));
    if (ctx.renal) chips.push(chip(ctx.renal, "verify"));
    if (ctx.diagnosis) chips.push(chip(ctx.diagnosis, "verify"));
    var bsa = bsaChip(ctx);
    if (!chips.length && !bsa) return "";
    return '<section class="oh-ctx"><div class="oh-ctx-h">Patient data<span class="oh-ctx-tag">verify / edit</span></div>' +
      '<div class="oh-ctx-row">' + chips.join("") + bsa + "</div>" +
      '<div class="oh-ctx-note">For reference only. StewardMD never auto-decides a dose, stage or score from this.</div></section>';
  }

  function evForCalc(c) { try { return (G.SMD_ONCOEV && G.SMD_ONCOEV.forCalculator) ? G.SMD_ONCOEV.forCalculator({ id: c.id, title: c.title, cat: c.cat, interpretation: c.desc }) : ""; } catch (e) { return ""; } }
  function evForDisease(d) { try { return (G.SMD_ONCOEV && G.SMD_ONCOEV.forDisease) ? G.SMD_ONCOEV.forDisease(d) : ""; } catch (e) { return ""; } }

  // Loading + empty presentation (shared): shimmering skeleton rows, and an iconful empty state.
  function skelRows(n) { var s = ""; for (var i = 0; i < (n || 5); i++) s += '<div class="oh-skel"></div>'; return s; }
  function emptyHtml(icon, text) { return '<div class="oh-empty">' + ms(icon) + "<span>" + esc(text) + "</span></div>"; }
  function resultSection(label, itemsHtml) { return itemsHtml ? '<div class="oh-sec"><div class="oh-sec-h">' + esc(label) + "</div>" + itemsHtml + "</div>" : ""; }
  function calcRowHtml(c) { var inner = '<button class="oh-row" data-oh-act="calc:' + esc(c.id) + '"><span class="oh-row-t">' + esc(c.title) + '</span><span class="oh-row-s">' + esc(c.cat || "") + "</span>" + evForCalc(c) + "</button>"; return wrapStar(inner, { id: "calc:" + c.id, label: c.title, act: "calc:" + c.id }, "oh-star-row"); }
  function diseaseRowHtml(d) { var inner = '<button class="oh-row" data-oh-act="kb:' + esc(d.id) + '"><span class="oh-row-t">' + esc(d.name) + '</span><span class="oh-row-s">' + esc(d.system || "") + "</span>" + evForDisease(d) + "</button>"; return wrapStar(inner, { id: "kb:" + d.id, label: d.name, act: "kb:" + d.id }, "oh-star-row"); }
  function drugRowHtml(d) { return '<button class="oh-row" data-oh-act="drug-browse"><span class="oh-row-t">' + esc(d.generic) + '</span><span class="oh-row-s">' + esc(d.cls || "") + "</span></button>"; }
  function protocolRowHtml(p) { return '<button class="oh-row" data-oh-act="protodetail:' + esc(p.id) + '"><span class="oh-row-t">' + esc(p.name || p.id) + '</span><span class="oh-row-s">' + esc(p.lifecycleState || "") + "</span></button>"; }

  function searchResultsHtml(r) {
    var any = r.calculators.length || r.diseases.length || r.drugs.length || r.protocols.length || (r.figs && r.figs.length);
    if (!any) return emptyHtml("search_off", "No matches. Try a drug name, a calculator (e.g. Khorana), or a disease/abbreviation (e.g. NSCLC).");
    return resultSection("Calculators & Scores", r.calculators.map(calcRowHtml).join("")) +
      resultSection("Diseases", r.diseases.map(diseaseRowHtml).join("")) +
      resultSection("Drug mechanisms (animated)", (r.figs || []).map(figRowHtml).join("")) +
      resultSection("Drugs", r.drugs.map(drugRowHtml).join("")) +
      resultSection("Protocols", r.protocols.map(protocolRowHtml).join(""));
  }

  var GRID = [
    { group: "Diagnosis & Staging", cards: [
      { title: "Diseases & knowledge base", sub: "Oncology reference (KB)", act: "kb-browse", icon: "book_2" },
      { title: "Cancer staging (TNM)", sub: "Full TNM staging by cancer site", act: "staging-open", flag: "smd_onco_staging", icon: "stairs" }
    ] },
    { group: "Treatment", cards: [
      { title: "OncoTree", sub: "NCCN disease pathway navigator & standard protocols", act: "oncotree-open", icon: "account_tree" },
      { title: "Treatment Protocols", sub: "Standardized regimens, patient dose calculator & printable sheet", act: "protocol-open", icon: "clinical_notes" }
    ] },
    { group: "Monitoring", cards: [
      { title: "Toxicity / CTCAE", sub: "CTCAE v5.0 grading", act: "ctcae-open", flag: "smd_onco_ctcae", icon: "warning" },
      { title: "IO toxicity (irAE)", sub: "irAE management principles (ASCO / NCCN / SITC)", act: "iotox-open", flag: "smd_onco_iotox", icon: "immunology" }
    ] },
    { group: "Calculators & tools", cards: [
      { title: "RECIST 1.1", sub: "Target-lesion response calculator", act: "recist-open", flag: "smd_onco_recist", icon: "straighten" },
      { title: "Drug info & interaction", sub: "Formulary + interaction checker", act: "drug-onco", icon: "pill" },
      { title: "Drug mechanisms", sub: "Animated: how each drug works and why side effects happen", act: "drug-mech", icon: "animation" },
      // Scores and formulas open the same oncology calculator list, so they are one entry.
      { title: "Calculators & scores", sub: "ECOG, Karnofsky, Khorana, IPI, BSA, Calvert, Cockcroft-Gault", act: "calc-cat", icon: "calculate" }
    ] }
  ];
  function cardHtml(c) {
    // Flag-gated tool: render its tile ONLY when the flag is on. A flag-off (or placeholder) tool is
    // omitted entirely — no greyed "coming soon" tile, never lead the landing with disabled cards.
    if (c.flag && !flag(c.flag)) return "";
    if (c.placeholder) return "";
    var inner = '<button class="oh-card" data-oh-act="' + esc(c.act) + '">' +
      '<span class="oh-card-ic">' + ms(c.icon || "chevron_right") + "</span>" +
      '<div class="oh-card-body"><span class="oh-card-t">' + esc(c.title) + '</span><span class="oh-card-s">' + esc(c.sub) + "</span></div>" +
      '<span class="oh-card-go">' + ms("chevron_right") + "</span></button>";
    return wrapStar(inner, { id: "card:" + c.act, label: c.title, act: c.act }, "oh-card-wrap");
  }
  function gridHtml() {
    return GRID.map(function (g) { return '<div class="oh-grp"><div class="oh-grp-h">' + esc(g.group) + '</div><div class="oh-grid">' + g.cards.map(cardHtml).join("") + "</div></div>"; }).join("");
  }
  // ponytail: KB skeleton resolves on the next render, not a KB-ready event (none exists). KB is
  // normally injected before Onco Home opens; wire a listener only if late-load shimmer is ever seen.
  function kbLoading() { return !(G.KB_ENRICHMENT && G.KB_ENRICHMENT.byId); }
  function kbBrowseHtml() {
    var back = '<button class="oh-back-inline" data-oh-act="kb-browse">&lsaquo; Back</button>';
    if (kbLoading()) return back + '<div class="oh-sec-h">Oncology diseases</div>' + skelRows(6);
    var list = kbIndex();
    if (!list.length) return back + emptyHtml("book_2", "No oncology entries in the knowledge base yet.");
    return back + '<div class="oh-sec-h">Oncology diseases (' + list.length + ")</div>" + list.map(diseaseRowHtml).join("");
  }

  /* ---- Feature 3: oncology drug + interaction view (reuses MEDDRUGS + onco-tallman, never a new DB) ---- */
  // Supportive-care filter over the REAL ward formulary (drugs.js) — no doses invented, no drug added.
  var ONCO_SUPPORT_RE = /antiemetic|ondansetron|metoclopramide|domperidone|dexamethasone|prednisolone|methylprednisolone|hydrocortisone|corticosteroid|enoxaparin|heparin|dalteparin|morphine|fentanyl|tramadol|lorazepam|allopurinol|filgrastim|granisetron|palonosetron|aprepitant/i;
  function oncoSupportive(list) {
    return (list || []).filter(function (d) { return ONCO_SUPPORT_RE.test((d.generic || "") + " " + (d.cls || "")); });
  }
  function drugOncoHtml() {
    var tm = (G.SMD_ONCOTALLMAN && G.SMD_ONCOTALLMAN.MAP) || {};
    var tmOn = flag("smd_onco_tallman"), tmRows = "";
    for (var gen in tm) {
      if (!Object.prototype.hasOwnProperty.call(tm, gen)) continue;
      var disp = tmOn ? tm[gen].tallman : (gen.charAt(0).toUpperCase() + gen.slice(1));
      var partners = (G.SMD_ONCOTALLMAN.confusedWith(gen) || []).join(", ");
      tmRows += '<div class="oh-row oh-row-static"><span class="oh-row-t">' + esc(disp) + '</span><span class="oh-row-s">Look-alike name: confused with ' + esc(partners) + "</span></div>";
    }
    var tmEv = "";
    try { tmEv = (G.SMD_ONCOEV && G.SMD_ONCOEV.build) ? G.SMD_ONCOEV.build([{ kind: "guideline", why: "Tall-man lettering reduces look-alike drug-name errors.", source: { name: (G.SMD_ONCOTALLMAN && G.SMD_ONCOTALLMAN.SOURCE) || "ISMP" } }]) : ""; } catch (e) {}
    var list = []; try { list = (G.MEDDRUGS && G.MEDDRUGS._list) || []; } catch (e) {}
    var supRows = oncoSupportive(list).map(function (d) {
      return '<button class="oh-row" data-oh-act="drug-formulary"><span class="oh-row-t">' + esc(tallman(d.generic)) + '</span><span class="oh-row-s">' + esc(d.cls || "") + "</span></button>";
    }).join("");
    return '<button class="oh-back-inline" data-oh-act="home-dash">&lsaquo; Back</button>' +
      '<div class="oh-sec-h">Oncology drugs &amp; interactions</div>' +
      '<div class="oh-quick"><button class="oh-qa" data-oh-act="drug-interactions">' + ms("compare_arrows") + 'Interaction check</button><button class="oh-qa" data-oh-act="drug-formulary">' + ms("medication") + "Full formulary</button></div>" +
      '<div class="oh-sec"><div class="oh-sec-h">Antineoplastic agents (tall-man names)</div>' + (tmRows || emptyHtml("medication", "Tall-man table unavailable.")) + tmEv + "</div>" +
      '<div class="oh-sec"><div class="oh-sec-h">Oncology supportive care (from formulary)</div>' + (supRows || emptyHtml("medication", "No supportive-care drugs found in the formulary.")) + "</div>" +
      '<div class="oh-ctx-note">Names shown for look-alike safety. Formulary doses are adult reference values, verify before use. No prescription is created here.</div>';
  }

  /* ---- Feature 4: protocol reference library (read-only; distinct from the per-patient matrix) ---- */
  function protoBadge(state) {
    if (state === "draft") return '<span class="oh-badge oh-badge-draft">DRAFT - not activated</span>';
    return state ? '<span class="oh-badge">' + esc(state) + "</span>" : "";
  }
  function protoRefHtml() {
    var rows = (_protocols || []).map(function (p) {
      return '<button class="oh-row" data-oh-act="protodetail:' + esc(p.id) + '"><span class="oh-row-t">' + esc(p.name || p.id) + " " + protoBadge(p.lifecycleState) + '</span><span class="oh-row-s">' + esc((p.diseaseId || "") + (p.version ? " · v" + p.version : "")) + "</span></button>";
    }).join("");
    var body = rows || (_protoLoaded ? emptyHtml("clinical_notes", "No protocols in the reference library.") : skelRows(5));
    return '<button class="oh-back-inline" data-oh-act="home-dash">&lsaquo; Back</button>' +
      '<div class="oh-sec-h">Protocol library</div>' +
      '<div class="oh-ctx-note" style="margin-bottom:12px">Reference only. Not for ordering or administration. Tap a protocol for its full regimen, an optional patient-dose calculator and a printable sheet. No hospital or patient record needed.</div>' +
      body;
  }

  // ---- Universal protocol sheet (ONE protocol system): tapping a protocol anywhere in ONCQIS
  // (library list or search results) opens window.SMD_PROTOSHEET directly - the same engine OncoTree
  // uses, reading the same /kb/protocols/ source of truth. No ad-hoc second renderer lives here. ----
  var _protoFull = {};
  function loadProtoFull(id, cb) {
    if (_protoFull[id]) { cb(_protoFull[id]); return; }
    if (!G.fetch) { cb(null); return; }
    var protoUrl = "/kb/protocols/" + encodeURIComponent(id) + ".json";
    ((G.SMD_CONTENT && G.SMD_CONTENT.fetchJSON)
      ? G.SMD_CONTENT.fetchJSON(protoUrl, { optional: true })
      : G.fetch(protoUrl).then(function (r) { return (r && r.ok) ? r.json() : null; }))
      .then(function (j) { if (j) _protoFull[id] = j; cb(j || null); })
      .catch(function () { cb(null); });
  }
  function todayStr() {
    try { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); } catch (e) { return ""; }
  }
  // Map the home context (open(ctx) shape or the Ward Sync identity read) onto the sheet's patient
  // shape. Fields stay empty when unknown - never invented.
  function toSheetPatient(ctx) {
    ctx = ctx || {};
    var wp = ctx.patient || {};
    return {
      caseNo: wp.patientId || ctx.caseNo || "", name: wp.name || ctx.name || "",
      age: (ctx.age != null ? ctx.age : (wp.age != null ? wp.age : "")),
      sex: ctx.sex || wp.sex || "", planNo: ctx.planNo || "",
      heightCm: (ctx.heightCm != null ? ctx.heightCm : ""), weightKg: (ctx.weightKg != null ? ctx.weightKg : ""),
      creatinine: (ctx.creatinine != null ? ctx.creatinine : ""),
      diagnosis: ctx.diagnosis || "", intent: ctx.intent || "", consultant: ctx.consultant || ""
    };
  }
  function openSheetNow(p) {
    if (G.SMD_PROTOSHEET && G.SMD_PROTOSHEET.open) {
      G.SMD_PROTOSHEET.open({ protocol: p, patient: toSheetPatient(st.ctx || livePatientContext()), today: todayStr() });
    } else {
      toast("Protocol sheet is still loading - try again in a moment.");
    }
  }
  function openUniversalSheet(id) {
    if (_protoFull[id]) { openSheetNow(_protoFull[id]); return; }
    toast("Loading protocol...");
    loadProtoFull(id, function (p) {
      if (p) openSheetNow(p);
      else toast("Could not load protocol " + id + ".");
    });
  }

  // PURE: state -> HTML (repainted into #ohResults only, never the search input's shell).
  function bodyHtml(state) {
    state = state || {};
    var q = String(state.q || "").trim();
    if (q) return searchResultsHtml(search(q));
    if (state.mode === "kb") return kbBrowseHtml();
    if (state.mode === "drugonco") return drugOncoHtml();
    if (state.mode === "drugmech") return drugMechHtml();
    if (state.mode === "protoref") return protoRefHtml();
    // One entry per tool: the old quick-action row repeated five of the grid's tools (and ignored their flags).
    return favSection() + contextStrip(state.ctx) + gridHtml();
  }

  // Round icon key (the visible label stays for screen readers and tests).
  function backLabel() { return st.mode ? '<span class="material-symbols-rounded" aria-hidden="true">arrow_back</span><span class="oh-sr">Back</span>' : '<span class="material-symbols-rounded" aria-hidden="true">close</span><span class="oh-sr">Close</span>'; }
  // At the ONCQIS home the key is Close and sits top-right beside Search (owner 2026-12-16, as CliniX); inside a list it
  // is Back and stays top-left. .oh-top--end moves it with CSS order, so the button and its handler never change.
  function renderResults() { var box = document.getElementById("ohResults"); if (box) box.innerHTML = bodyHtml(st); var el = document.getElementById("smdOncoHome"); var back = el && el.querySelector ? el.querySelector(".oh-back") : null; if (back) back.innerHTML = backLabel(); var top = el && el.querySelector ? el.querySelector(".oh-top") : null; if (top && top.classList) top.classList.toggle("oh-top--end", !st.mode); }

  // Protocols now open through the ONE universal sheet (SMD_PROTOSHEET), which carries its own
  // Ward Sync fetch + Assign handoff - so no separate per-patient matrix jump lives here.

  function onClick(e) {
    var t = e.target;
    var star = (t && t.closest) ? t.closest("[data-oh-fav]") : null;
    if (star) { if (e.preventDefault) e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); toggleFav(star.getAttribute("data-oh-fav")); return; }
    var b = (t && t.closest) ? t.closest("[data-oh-act]") : null;
    if (!b) return;
    var act = b.getAttribute("data-oh-act") || "";
    var i = act.indexOf(":"), verb = i >= 0 ? act.slice(0, i) : act, arg = i >= 0 ? act.slice(i + 1) : "";
    // These verbs open a SEPARATE full-screen overlay. Onco Home is z-index 875; the calculators (870),
    // drugs (872) and onco sub-views (staging/CTCAE/irAE/RECIST) sit at/below it. Rather than CLOSING
    // Onco Home (which dropped the user to the app home when the sub-view was dismissed), we BACKGROUND
    // it (z-index 865, still mounted) so the sub-view renders above and dismissing it returns HERE. Any
    // other interaction foregrounds it again. In-place modes (kb-browse / protoref /
    // drugonco / home-dash) repaint inside this overlay and never background it. Protocol taps
    // (protodetail:*) open the universal SMD_PROTOSHEET overlay instead of an in-place view.
    var OPENS_OVERLAY = { calc: 1, "calc-cat": 1, kb: 1, "staging-open": 1, "oncotree-open": 1, "ctcae-open": 1, "iotox-open": 1, "recist-open": 1, "drug-formulary": 1, "drug-interactions": 1, fig: 1 };
    if (OPENS_OVERLAY[verb]) background(); else foreground();

    /* Every one of these verbs used to read `try { MOD && MOD.fn && MOD.fn(arg); } catch (e2) {}` -
     * and each had ALREADY called background(), dropping this screen to z-index 865. So when the
     * target module was not loaded yet, or threw, the tap did nothing visible: no overlay appeared,
     * no message, and the screen the doctor was looking at had just been pushed behind. That is the
     * reported "nothing open on click" on the disease list. The happy path here is identical; the
     * failure path brings Onco Home back to the front and says what is still loading, so a tap can
     * never again be silently swallowed. */
    function openOverlay(label, available, run) {
      if (available) { try { run(); return true; } catch (e2) {} }
      foreground();
      try { G.toast && G.toast(label + " is still loading - try again in a moment."); } catch (e3) {}
      return false;
    }
    if (verb === "close") { if (st.mode) { st.mode = null; renderResults(); return; } close(); return; }
    if (verb === "find") { var bd = document.querySelector("#smdOncoHome .oh-body"), si = document.getElementById("ohSearch"); if (bd) bd.scrollTop = 0; if (si) si.focus(); return; }
    if (verb === "calc-cat") { openOverlay("Calculators", G.MEDCALC && G.MEDCALC.openList, function () { G.MEDCALC.openList("Oncology"); }); return; }
    if (verb === "calc") { openOverlay("Calculators", G.MEDCALC && G.MEDCALC.open, function () { G.MEDCALC.open(arg); }); return; }
    if (verb === "kb-browse") { st.mode = (st.mode === "kb") ? null : "kb"; renderResults(); return; }
    if (verb === "kb") { openOverlay("The knowledge base", G.DX && G.DX.openRef, function () { G.DX.openRef(arg, { from: "onco-home", standalone: true, onBack: function () { foreground(); } }); }); return; }
    if (verb === "home-dash") { st.mode = null; renderResults(); return; }
    // Drug tile -> the in-overlay onco drug view, which offers BOTH "Interaction check"
    // (-> MEDDRUGS.openInteractions) and "Full formulary" (-> MEDDRUGS.openList). Search-result drug
    // rows keep drug-browse below (open MEDDRUGS directly for that drug).
    if (verb === "drug-mech") { st.mode = "drugmech"; renderResults(); return; }
    if (verb === "fig") { openOverlay("The figure", G.SMD_FIG && G.SMD_FIG.openFig, function () { G.SMD_FIG.openFig(arg, "", b); }); return; }
    if (verb === "drug-onco") { st.mode = "drugonco"; renderResults(); return; }
    // Drug SEARCH result / quick action: open the real MEDDRUGS browse overlay (flag routes to the split view).
    if (verb === "drug-browse") { if (flag("smd_onco_drugview")) { st.mode = "drugonco"; renderResults(); } else { try { G.MEDDRUGS && G.MEDDRUGS.openList && G.MEDDRUGS.openList(); } catch (e2) {} } return; }
    if (verb === "drug-formulary") { openOverlay("The drug formulary", G.MEDDRUGS && G.MEDDRUGS.openList, function () { G.MEDDRUGS.openList(); }); return; }
    if (verb === "drug-interactions") { openOverlay("The interaction checker", G.MEDDRUGS && G.MEDDRUGS.openInteractions, function () { G.MEDDRUGS.openInteractions(); }); return; }
    if (verb === "protoref-open") { st.mode = "protoref"; renderResults(); return; }
    if (verb === "protodetail") { openUniversalSheet(arg); return; }
    if (verb === "staging-open") { openOverlay("Staging", G.SMD_ONCOSTAGING && G.SMD_ONCOSTAGING.openList, function () { G.SMD_ONCOSTAGING.openList(); }); return; }
    if (verb === "ctcae-open") { openOverlay("CTCAE grading", G.SMD_ONCOCTCAE && G.SMD_ONCOCTCAE.openList, function () { G.SMD_ONCOCTCAE.openList(); }); return; }
    if (verb === "iotox-open") { openOverlay("Immunotherapy toxicity", G.SMD_ONCOIOTOX && G.SMD_ONCOIOTOX.openList, function () { G.SMD_ONCOIOTOX.openList(); }); return; }
    if (verb === "recist-open") { openOverlay("RECIST", G.SMD_ONCORECIST && G.SMD_ONCORECIST.open, function () { G.SMD_ONCORECIST.open(); }); return; }
    // OncoTree (z-index 14000) opens over ONCQIS, which stays mounted behind it, so closing OncoTree
    // returns here instead of dropping to the app home. ONCQIS is the single oncology entry point.
    if (verb === "oncotree-open") { openOverlay("OncoTree", G.SMD_ONCOTREE && G.SMD_ONCOTREE.open, function () { G.SMD_ONCOTREE.open(); }); return; }
    if (verb === "protocol-open") { st.mode = "protoref"; renderResults(); return; }   // browse the library -> tap a protocol for its regimen/calc/PDF (no hospital needed)
  }

  // Landing identity: a plain title and the safety line above the persistent search. It used to be a
  // gradient card with an eyebrow label and a watermark logo, which pushed the tools below the fold.
  // ONCQIS mark (assets/oncqis-mark.svg, vector redraw of the owner's logo). Two files because the light
  // mark's deep-teal lattice disappears on the dark ground; CSS shows the one matching the theme.
  function oqMark(cls) { return '<span class="oq-logo ' + cls + '" aria-hidden="true"><img class="oq-l" src="/assets/oncqis-mark.svg" alt=""><img class="oq-d" src="/assets/oncqis-mark-dark.svg" alt=""></span>'; }
  // Large brand title at rest (mark + name, like CliniX); it hands over to the compact bar on scroll.
  function heroHtml() {
    return '<section class="oh-hero">' +
      '<div class="oh-hero-brand">' + oqMark("oh-hero-mark") + '<div class="oh-hero-word"><h1 class="oh-hero-title">ONCQIS</h1><span class="oh-hero-tag">Oncology Clinical Intelligence System</span></div></div>' +
      '<p class="oh-hero-sub">The Cancer Library: staging, toxicity, protocols, drugs and calculators in one place. StewardMD never invents a dose, stage or score.</p>' +
      "</section>";
  }
  function paintShell() {
    var el = rootEl();
    el.innerHTML =
      // Header in the PrepNucleus pattern: round keys, mark + name + subtitle. Transparent over the
      // large title at rest; a frosted bar fades in behind it once the page scrolls (.oh-scrolled).
      '<div class="oh-top' + (st.mode ? "" : " oh-top--end") + '"><button class="oh-back" data-oh-act="close" aria-label="Close">' + backLabel() + '</button>' +
      '<div class="oh-title">' + oqMark("oh-title-mark") + '<span class="oh-title-txt"><b>ONCQIS</b><small>The Cancer Library</small></span></div>' +
      '<button class="oh-hbtn" data-oh-act="find" aria-label="Search">' + ms("search") + '</button></div>' +
      '<div class="oh-body">' + heroHtml() +
      '<input id="ohSearch" class="oh-search" type="text" placeholder="Explore tools, drugs and content" autocomplete="off" value="' + esc(st.q) + '">' +
      '<div id="ohResults"></div></div>';
    var si = el.querySelector("#ohSearch");
    if (si) si.addEventListener("input", function () { st.q = si.value; renderResults(); });
    renderResults();
  }

  // open(ctx): ctx is optional — { patient:{name,patientId}, heightCm, weightKg, age, sex,
  // creatinine, renal, diagnosis }. Falls back to a best-effort Ward Sync identity read; hides the
  // strip entirely if nothing is available.
  function open(ctx) {
    if (!flagOn()) { toast("ONCQIS is off"); return; }
    st.q = ""; st.mode = null; st.ctx = ctx || livePatientContext();
    loadProtocols();
    var el = rootEl();
    el.removeEventListener("click", onClick); el.addEventListener("click", onClick);
    paintShell();
    el.classList.add("on"); el.classList.remove("oh-bg"); document.body.classList.add("oh-lock");
  }
  function close() { var el = document.getElementById("smdOncoHome"); if (el) { el.classList.remove("on"); el.classList.remove("oh-bg"); } document.body.classList.remove("oh-lock"); }
  // Background: keep ONCQIS mounted but below a sub-view overlay (so dismissing the sub returns here).
  function background() { var el = document.getElementById("smdOncoHome"); if (el) el.classList.add("oh-bg"); }
  // Foreground: restore full z-index once the user interacts with ONCQIS again (returned from a sub-view).
  function foreground() { var el = document.getElementById("smdOncoHome"); if (el) el.classList.remove("oh-bg"); }

  try { document.addEventListener("keydown", function (e) { if (e.key === "Escape" && document.getElementById("smdOncoHome") && document.getElementById("smdOncoHome").classList.contains("on")) close(); }); } catch (e) {}

  // Collapsing header for every onco overlay (ONCQIS, staging, CTCAE, irAE, RECIST): .oh-scrolled
  // switches the frosted bar on once the page leaves the large title. One capture listener for all of
  // them; it only touches a class when the state changes. Re-checked after a tap because a module
  // repaint resets its scroll to the top without firing a scroll event.
  function syncScrolled(body) {
    var ov = body && body.parentNode;
    if (!ov || !ov.classList || !ov.classList.contains("oh-overlay")) return;
    var on = body.scrollTop > 28;
    if (ov.classList.contains("oh-scrolled") !== on) ov.classList.toggle("oh-scrolled", on);
  }
  try {
    document.addEventListener("scroll", function (e) { var t = e.target; if (t && t.classList && t.classList.contains("oh-body")) syncScrolled(t); }, true);
    document.addEventListener("click", function () { setTimeout(function () { var bs = document.querySelectorAll(".oh-overlay.on > .oh-body"); for (var i = 0; i < bs.length; i++) syncScrolled(bs[i]); }, 0); }, true);
  } catch (e) {}

  // Testing/launch hook (mirrors queue.js): with the flag on, ?oncohome=1 auto-opens.
  try {
    if (G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.bool && G.SMD_QUEUE_FLAGS.bool("smd_onco_home") && /[?&]oncohome=1\b/.test((G.location && G.location.search) || "")) {
      G.addEventListener("DOMContentLoaded", function () { open(); });
    }
  } catch (e) {}

  G.SMD_ONCOHOME = { open: open, close: close, foreground: foreground, search: search, _render: bodyHtml, _kbIndex: kbIndex, _oncoSupportive: oncoSupportive, _protoBadge: protoBadge, _st: st, _version: "1.0" };
  if (typeof module !== "undefined" && module.exports) module.exports = { search: search, _render: bodyHtml, _oncoSupportive: oncoSupportive, _protoBadge: protoBadge };
})();
