/* StewardMD - Antibiogram screen v2: resistance view, sources and census, the hospital's own
 * antibiogram. Plugs into the Antibiogram overlay (antibiogram.js) through window.ABG_V2:
 *   ABG_V2.on()                  flag smd_abg_v2 (antibiogram-flags.js; ON unless "0" or ?abg2=0,
 *                                which restore the old view)
 *   ABG_V2.tabs()                extra tabs to show
 *   ABG_V2.render(tab, rerender) HTML for "resistance" | "sources" | "mine"
 *   ABG_V2.click(e, api)         handles data-v2 actions; returns true when handled
 *   ABG_V2.change(e, api)        handles select/checkbox/file changes
 *   ABG_V2.css                   styles (injected once by antibiogram.js)
 * Data comes from window.ABG_STORE (antibiogram-store.js) and the rules from
 * window.ABG_RULES (antibiogram-rules.js). Every number on screen has a source one tap away;
 * a figure that failed a check is never shown as if it were fine.
 * Decision support only: the screen says so, and it never picks a drug for the patient.
 * ======================================================================================== */
(function () {
  "use strict";
  var S = function () { return window.ABG_STORE; };
  var R = function () { return window.ABG_RULES; };
  var VIEW_KEY = "smd_abg_view";
  var st = { scope: null, spec: null, set: "all", mode: "s", q: "", drugA: "", drugB: "", cons: false, noReserve: true, srcQ: "", imp: null, impMode: "summary", impMeasure: "S" };
  try { var saved = JSON.parse(localStorage.getItem(VIEW_KEY) || "{}"); ["scope", "spec", "set", "mode", "noReserve"].forEach(function (k) { if (saved[k] != null) st[k] = saved[k]; }); } catch (e) {}
  function persist() { try { localStorage.setItem(VIEW_KEY, JSON.stringify({ scope: st.scope, spec: st.spec, set: st.set, mode: st.mode, noReserve: st.noReserve })); } catch (e) {} }

  function on() {
    if (window.SMD_ABG_FLAGS) return window.SMD_ABG_FLAGS.on();
    try { return localStorage.getItem("smd_abg_v2") !== "0"; } catch (e) { return true; }
  }
  // The 2026-09-27 redesign (flag smd_abg_pro, default on): three tabs, Sources opened from the action row.
  function pro() { try { return window.SMD_ABG_FLAGS && window.SMD_ABG_FLAGS.pro ? window.SMD_ABG_FLAGS.pro() : localStorage.getItem("smd_abg_pro") !== "0"; } catch (e) { return true; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  // Lower-case a label inside a sentence, but keep acronyms ("ICU", "CSF").
  function lc(t) { t = String(t || ""); return /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t; }
  function num(x) { return x == null ? "" : (Math.round(x * 10) / 10).toString(); }
  function fmtN(n) { return n == null ? "n not given" : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  /* Colour bands for %S (CLSI M39 style); the number is always printed, colour is secondary. */
  function band(s) { return s >= 90 ? "b5" : s >= 80 ? "b4" : s >= 60 ? "b3" : s >= 40 ? "b2" : "b1"; }
  function shown(s) { return st.mode === "r" ? Math.round(10 * (100 - s)) / 10 : s; }
  function awareChip(d) {
    var a = R().aware(d); if (!a) return "";
    var t = { A: "Access", W: "Watch", R: "Reserve" }[a];
    return '<span class="v2-aw v2-aw' + a + '" title="WHO AWaRe: ' + t + '">' + a + "</span>";
  }

  /* ---------------------------------------------------------------- scope --- */
  function defaultScope() {
    try { var h = window.HOSPITAL && window.HOSPITAL.current && window.HOSPITAL.current(); if (h && h.abgScope) return h.abgScope; } catch (e) {}
    // The region chosen in first-run setup (onboard-v2.js). ensureState() validates it, else India.
    try { var d = localStorage.getItem("smd_abg_default_scope"); if (d && /^region:(north|south|east|west)$/.test(d)) return d; } catch (e) {}
    return "india";
  }
  var SPEC_ORDER = ["all", "nonurine", "blood", "urine", "respiratory", "pus", "deep", "sterile", "csf", "other", "stool"];
  // Any listed scope, or an older edition opened from the Sources tab ("src:<id>").
  function validScope(id) {
    if (!id) return false;
    if (S().scopes().some(function (x) { return x.id === id; })) return true;
    return /^src:/.test(id) && !!S().sourceById(id.slice(4));
  }
  function ensureState() {
    if (!validScope(st.scope)) st.scope = validScope(defaultScope()) ? defaultScope() : "india";
    var strata = S().strata(st.scope);
    if (!st.spec || !strata.specs[st.spec]) st.spec = SPEC_ORDER.filter(function (x) { return strata.specs[x]; })[0] || Object.keys(strata.specs)[0] || "all";
    var sets = setsFor(st.scope, st.spec);
    if (sets.indexOf(st.set) < 0) st.set = sets[0] || "all";
  }
  function setsFor(scope, spec) {
    var have = {};
    S().scopeRows(scope).forEach(function (r) { if (r.spec === spec) have[r.set] = 1; });
    return ["all", "inpatient", "ward", "icu", "opd"].filter(function (x) { return have[x]; });
  }
  function scopeSelect() {
    var groups = {}, order = [], list = S().scopes();
    if (!list.some(function (x) { return x.id === st.scope; }) && /^src:/.test(st.scope)) {
      var old = S().sourceById(st.scope.slice(4));
      if (old) list = [{ id: st.scope, label: old.short + " " + old.year + " (older edition)", group: "Older edition" }].concat(list);
    }
    list.forEach(function (s) { if (!groups[s.group]) { groups[s.group] = []; order.push(s.group); } groups[s.group].push(s); });
    return '<select class="v2-sel" id="v2Scope" aria-label="Antibiogram reference">' + order.map(function (g) {
      return '<optgroup label="' + esc(g) + '">' + groups[g].map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === st.scope ? " selected" : "") + ">" + esc(s.label) + "</option>"; }).join("") + "</optgroup>";
    }).join("") + "</select>";
  }
  function chips() {
    var strata = S().strata(st.scope), specs = SPEC_ORDER.filter(function (x) { return strata.specs[x]; });
    var sets = setsFor(st.scope, st.spec);
    var h = '<div class="v2-chips" role="group" aria-label="Specimen">' + specs.map(function (x) {
      return '<button class="v2-chip' + (x === st.spec ? " on" : "") + '" data-v2="spec" data-v="' + x + '" aria-pressed="' + (x === st.spec) + '">' + esc(R().SPECIMENS[x].label) + "</button>";
    }).join("") + "</div>";
    if (sets.length > 1) h += '<div class="v2-chips" role="group" aria-label="Setting">' + sets.map(function (x) {
      return '<button class="v2-chip v2-chip2' + (x === st.set ? " on" : "") + '" data-v2="set" data-v="' + x + '" aria-pressed="' + (x === st.set) + '">' + esc(R().SETTINGS[x].label) + "</button>";
    }).join("") + "</div>";
    return h;
  }

  /* --------------------------------------------------------------- resistance --- */
  function metaLine(t) {
    if (t.pooled) {
      // Institutions and isolates behind the figures of this view: a source whose tables failed their
      // checks (SKNMC) feeds no figure and is not counted.
      var inst = {}, iso = 0;
      t.orgs.forEach(function (o) {
        var from = {};
        Object.keys(o.cells).forEach(function (d) { (o.cells[d].parts || []).forEach(function (x) { from[x.src] = 1; }); });
        o.rows.forEach(function (r) { if (from[r.src.id]) { inst[r.src.inst] = r.src; if (!o.pheno && r.n >= 30) iso += r.n; } });
      });
      var k = Object.keys(inst).length;
      var pf = S().poolFrom && S().poolFrom();
      return '<div class="v2-meta"><div class="v2-mt">Pooled from ' + k + " institution" + (k === 1 ? "" : "s") + "</div>" +
        '<div class="v2-ms">Latest edition of each' + (pf ? ", data from " + pf + " or later" : "") + " · " + fmtN(iso) + " isolates in this view</div>" +
        '<div class="v2-mn v2-mut">Each figure is the isolate-weighted mean of the institutions that reported it (tap a figure to see them). Rows under 30 isolates and figures that failed a check are left out. Surveillance network reports are listed separately, so the same isolates are not counted twice.</div></div>';
    }
    var src = (t.orgs[0] && t.orgs[0].rows[0].src) || null;
    if (!src) { var sc = S().scopes().filter(function (x) { return x.id === st.scope; })[0]; src = sc && sc.src; }
    if (!src) return "";
    var eds = src.local ? [] : S().editions(src.inst);
    var v = src.verification || {};
    var vs = v.status === "double-checked" ? "Checked twice against the reference" : v.status === "transcribed" ? "Transcribed summary: isolate counts not given, figures shown but never pooled" : v.status === "local" ? "Imported on this device" : "Checked once";
    var anyR = t.orgs.some(function (o) { return o.measure === "R"; }), hai = t.orgs.some(function (o) { return o.cohort === "hai"; });
    // "Show them" opens this source's sheet, where the disagreements and repeats are listed.
    var showSrc = src.local ? "" : ' <button class="v2-link" data-v2="src" data-id="' + esc(src.id) + '">Show them</button>';
    var notes = [
      src.focus ? "<b>Covers " + esc(src.focus) + " only.</b> It is never pooled with hospital-wide antibiograms or used as a hospital profile." : "",
      anyR ? '<span class="v2-mut">This report prints % resistant. % susceptible is shown as 100 minus % resistant, so intermediate results count as susceptible here.</span>' : "",
      hai ? '<span class="v2-mut">Rows marked ICU HAI come from ICU device-associated infection surveillance (bloodstream, urinary and ventilator-associated infections), not from all ICU isolates.</span>' : "",
      src.checks && src.checks.length ? '<span class="v2-mut">The reference\'s own tables disagree in ' + src.checks.length + " place" + (src.checks.length === 1 ? "" : "s") + ".</span>" + showSrc : "",
      src.copies && src.copies.length ? '<span class="v2-mut">' + src.copies.length + " row" + (src.copies.length === 1 ? " repeats" : "s repeat") + " another row's figures exactly; those figures carry a caution.</span>" + showSrc : ""
    ].filter(Boolean);
    var open = src.url ? '<button class="v2-link" data-v2="open-url" data-url="' + esc(src.url) + '">Open the reference</button>' :
      src.page ? '<button class="v2-link" data-v2="open-url" data-url="' + esc(src.page) + '">Open the web page that lists it</button>' : "";
    var edl = eds.length > 1 ? '<span class="v2-mut">Editions ' + eds.map(function (e) { return esc(e.edLabel || e.year); }).join(", ") + " (tap a figure for its trend)</span>" : "";
    return '<div class="v2-meta"><div class="v2-mt">' + esc(src.name || src.short) + "</div>" +
      '<div class="v2-ms">' + [src.city ? esc(src.city) : "", esc(src.period || src.year || "")].filter(Boolean).join(" · ") + "</div>" +
      '<div class="v2-mn v2-mut">' + esc(vs) + "." + (src.citation ? " " + esc(String(src.citation).replace(/\.+\s*$/, "")) + "." : "") + "</div>" +
      notes.map(function (x) { return '<div class="v2-mn2">' + x + "</div>"; }).join("") +
      (open || edl ? '<div class="v2-ma">' + open + edl + "</div>" : "") + "</div>";
  }
  function phenoStrip() {
    var p = S().phenotypes(st.scope, st.spec, st.set);
    if (!p.length) return "";
    return '<div class="v2-ph" role="list" aria-label="Resistance phenotypes">' + p.map(function (x) {
      var cls = x.pct >= 50 ? "hi" : x.pct >= 20 ? "mid" : "lo";
      // Tapping a headline figure opens the same sheet as its table cell (source, trend across editions).
      var act = x.drug ? ' data-v2="cell" data-org="' + esc(x.org) + '" data-pheno="" data-drug="' + esc(x.drug) + '" tabindex="0" aria-label="' + esc(x.label + ", " + num(x.pct) + "%, open details") + '"' : "";
      return '<div class="v2-phc ' + cls + (x.drug ? " tap" : "") + '" role="listitem"' + act + '><div class="v2-php">' + num(x.pct) + '%</div><div class="v2-phl">' + esc(x.label) + '</div><div class="v2-phn">' + esc(x.basis) + (x.n ? ", " + fmtN(x.n) + " isolates" : "") + (x.k ? ", " + x.k + " institutions" : "") + "</div></div>";
    }).join("") + "</div>";
  }
  function cellHtml(o, d) {
    var c = o.cells[d];
    if (!c) return '<td class="v2-c v2-na"></td>';
    // A real button inside the cell: the table keeps its row and column headers for screen
    // readers, and every figure is reachable by keyboard (Tab, then Enter or Space).
    var who = R().orgShort(o.org) + (o.pheno ? " (" + o.pheno + ")" : "") + ", " + R().drugLabel(d) + ": ";
    var btn = function (cls, label, text, tip) {
      return '<td class="v2-c ' + cls + '"><button class="v2-cb" data-v2="cell" data-org="' + o.org + '" data-pheno="' + esc(o.pheno || "") + '" data-drug="' + d + '" aria-label="' + esc(who + label) + '"' + (tip ? ' title="' + esc(tip) + '"' : "") + ">" + text + "</button></td>";
    };
    if (c.act === "intrinsic") return btn("v2-ir", "intrinsic resistance", "IR", "Intrinsic resistance");
    if (c.act === "hide") return btn("v2-na", "not relevant here, " + (c.why || ""), "", c.why);
    if (c.act === "suppress") return btn("v2-x", "not shown, failed a check", "!", c.why);
    var low = !o.pooled && (o.lowN || o.noN || (c.nt != null && c.nt < 30));
    var v = shown(c.s), cls = low ? "v2-low" : (st.mode === "r" ? band(100 - v) : band(v));
    var word = num(v) + "% " + (st.mode === "r" ? "resistant" : "susceptible");
    var lowTip = low && !(o.lowN || o.noN) ? "tested on " + c.nt + " isolates only" : "";
    // A figure that failed a check is not coloured like a reliable one.
    if (c.act === "caution") return btn("v2-cau", word + (c.few ? ", caution: from too few institutions to pool" : ", caution: failed a data check"), num(v) + "*", c.why);
    return btn(cls, word + (low ? ", fewer than 30 isolates" : ""), num(v), lowTip);
  }
  function orgLabel(o) {
    var R0 = R(), lab = R0.orgShort(o.org) + (o.pheno ? " (" + o.pheno + ")" : "");
    return lab;
  }
  function filterResistance(t) {
    var q = (st.q || "").toLowerCase().trim();
    var drugs = t.drugs.filter(function (d) { return t.orgs.some(function (o) { var c = o.cells[d]; return c && c.act !== "hide"; }); });
    var orgs = t.orgs, qNote = "";
    if (q) {
      var dq = drugs.filter(function (d) { return R().drugLabel(d).toLowerCase().indexOf(q) >= 0 || d.indexOf(q) >= 0; });
      var oq = orgs.filter(function (o) { return (R().orgLabel(o.org) + " " + R().orgShort(o.org) + " " + (o.pheno || "")).toLowerCase().indexOf(q) >= 0; });
      if (dq.length) drugs = dq; if (oq.length) orgs = oq;
      // Say what the search did, including when it matched nothing (the search is kept across sources).
      var clear = ' <button class="v2-link" data-v2="q-clear">Clear the search</button>';
      qNote = !dq.length && !oq.length ? '<div class="v2-note" role="status">Nothing in this table matches "' + esc(st.q) + '", so everything is shown.' + clear + "</div>"
        : '<div class="v2-mut" role="status">Showing ' + [oq.length ? orgs.length + " of " + t.orgs.length + " organisms" : "", dq.length ? drugs.length + " antibiotic" + (drugs.length === 1 ? "" : "s") : ""].filter(Boolean).join(" and ") + ' matching "' + esc(st.q) + '".' + clear + "</div>";
    }
    return { drugs: drugs, orgs: orgs, qNote: qNote };
  }
  function resistanceBodyHtml(t) {
    var f = filterResistance(t), drugs = f.drugs, orgs = f.orgs, h = f.qNote;
    h += metaLine(t);
    h += phenoStrip();
    if (!orgs.length) {
      h += '<div class="v2-empty">No data for this specimen and setting in this reference. Try another specimen or "All settings".</div>';
    } else {
      h += '<div class="v2-tw" tabindex="0" aria-label="Antibiogram table, scrolls sideways"><table class="v2-t"><caption class="sr-only">' + esc(S().scopeLabel(st.scope)) + ", " + esc(R().SPECIMENS[st.spec].label) + ", " + esc(R().SETTINGS[st.set].label) + ", " + (st.mode === "r" ? "percent resistant" : "percent susceptible") + "</caption><thead><tr>" +
        '<th scope="col" class="v2-oh">Organism</th><th scope="col" class="v2-nh">' + (t.pooled ? "Isolates (sites)" : "Isolates") + "</th>" +
        drugs.map(function (d) { return '<th scope="col" class="v2-dh"><button data-v2="drug" data-drug="' + d + '" title="' + esc(R().drugLabel(d)) + '"><span>' + esc(R().drugLabel(d)) + "</span></button>" + awareChip(d) + "</th>"; }).join("") +
        "</tr></thead><tbody>";
      orgs.forEach(function (o) {
        var low = t.pooled ? o.lowOnly : (o.lowN || o.noN);
        h += '<tr class="' + (low ? "v2-lowrow" : "") + '"><th scope="row" class="v2-o"><button data-v2="org" data-org="' + o.org + '" data-pheno="' + esc(o.pheno || "") + '"><i>' + esc(orgLabel(o)) + "</i></button>" +
          (o.derived ? '<span class="v2-der" title="' + esc("Combined by StewardMD from the " + o.how) + '">combined</span>' : "") +
          (o.cohort === "hai" ? '<span class="v2-der" title="ICU device-associated infection surveillance">ICU HAI</span>' : "") + "</th>" +
          '<td class="v2-n">' + (t.pooled ? (o.lowOnly ? '<span class="v2-mut">' + fmtN(o.rows.reduce(function (a, r) { return a + (r.n || 0); }, 0)) + " (under 30 each)</span>" : fmtN(o.n) + " (" + o.k + ")") : (o.n == null ? '<span class="v2-mut">not given</span>' : fmtN(o.n) + (o.n < 30 ? ' <span class="v2-mut">under 30</span>' : ""))) + "</td>" +
          drugs.map(function (d) { return cellHtml(o, d); }).join("") + "</tr>";
      });
      h += "</tbody></table></div>";
      h += '<div class="v2-legend"><div class="v2-lg-row"><span class="v2-lg-t">Colour by % susceptible</span><span><i class="v2-sw b5"></i>90 or more</span><span><i class="v2-sw b4"></i>80 to 89</span><span><i class="v2-sw b3"></i>60 to 79</span><span><i class="v2-sw b2"></i>40 to 59</span><span><i class="v2-sw b1"></i>under 40</span></div>' +
        '<ul class="v2-lg-keys"><li><b>IR</b> intrinsic resistance</li><li><b>*</b> grey: failed a data check' + (t.pooled ? ", or from fewer than 3 institutions" : "") + ", shown for reference</li><li><b>!</b> not shown: failed a check</li><li>Grey rows: under 30 isolates (CLSI M39), not pooled</li><li>Tap any figure for its reference and checks</li></ul></div>";
    }
    h += wiscaHtml(t);
    // Redesign: Sources sits beside the exports (it is where every figure on this screen comes from).
    h += '<div class="v2-foot"><div class="v2-acts"><button class="v2-btn" data-v2="csv">Export CSV</button><button class="v2-btn" data-v2="pdf">' + (nativePdf() ? "Save as PDF" : "Print or save as PDF") + "</button>" +
      (pro() ? '<button class="v2-btn" data-tab="sources">References</button>' : "") + "</div>" +
      '<p class="v2-mut">Cumulative antibiograms describe past isolates; they do not replace a culture for your patient. Intrinsic resistance per CLSI M100 Appendix B and EUCAST expected resistant phenotypes; AWaRe per WHO 2023. Decision support only.</p></div>';
    return h;
  }
  function resistance(rerender) {
    if (!S() || !R()) return '<div class="v2-empty">Antibiogram data is not available.</div>';
    if (!S().loaded()) {
      S().load().then(function () { rerender(); }, function () { rerender(); });
      return '<div class="v2-empty" aria-busy="true"><div class="v2-spin"></div>Loading the antibiogram data...</div>';
    }
    ensureState();
    var t = S().table(st.scope, st.spec, st.set);
    var h = '<div class="v2">';
    h += '<div class="v2-bar"><label class="v2-lab" for="v2Scope">Reference</label>' + scopeSelect() + "</div>";
    h += chips();
    h += '<div class="v2-tools"><input type="search" class="v2-q" id="v2Q" placeholder="Find an organism or antibiotic" value="' + esc(st.q) + '" autocomplete="off" aria-label="Find an organism or antibiotic">' +
      '<div class="v2-seg" role="group" aria-label="Show"><button data-v2="mode" data-v="s" class="' + (st.mode === "s" ? "on" : "") + '" aria-pressed="' + (st.mode === "s") + '">% susceptible</button><button data-v2="mode" data-v="r" class="' + (st.mode === "r" ? "on" : "") + '" aria-pressed="' + (st.mode === "r") + '">% resistant</button></div></div>';
    h += '<div id="v2ResOut">' + resistanceBodyHtml(t) + "</div>";
    h += "</div>";
    return h;
  }

  /* -------------------------------------------------------------------- WISCA --- */
  // "grew from blood specimens", "grew from any specimen": the phrase for a specimen key.
  var SPEC_PHRASE = { all: "any specimen", nonurine: "any specimen except urine and stool", other: "specimens other than blood or urine", pus: "pus, wound and body fluid specimens", deep: "deep specimens (tissue, aspirates)", sterile: "sterile body fluids", csf: "CSF", stool: "stool" };
  function specPhrase(spec) { return SPEC_PHRASE[spec] || lc(R().SPECIMENS[spec].label) + " specimens"; }
  // Antibiotics with a form taken by mouth (owner note on the iPad, 2027-01-01: "Add all drugs other than IV").
  var ORAL = " penicillin ampicillin amoxicillin amoxiclav cloxacillin cephalexin cefuroxime cefixime cefpodoxime ciprofloxacin levofloxacin ofloxacin norfloxacin moxifloxacin cotrimoxazole trimethoprim nitrofurantoin fosfomycin tetracycline doxycycline minocycline chloramphenicol erythromycin azithromycin clarithromycin clindamycin linezolid tedizolid rifampicin fusidic_acid metronidazole ";
  function isOral(d) { return ORAL.indexOf(" " + d + " ") >= 0; }
  // Laboratory screens and skin products: not a treatment to choose here unless the reference itself has them.
  var NOT_A_REGIMEN = { gentamicin_hl: 1, streptomycin_hl: 1, mupirocin: 1, nalidixic_acid: 1, cefoxitin: 1, oxacillin: 1 };
  function wiscaHtml(t) {
    var drugs = t.drugs.filter(function (d) { return !R().DRUGS[d].kind && t.orgs.some(function (o) { var c = o.cells[d]; return c && (c.act === "keep"); }); });
    if (!drugs.length) return "";
    var has = {}; drugs.forEach(function (d) { has[d] = 1; });
    // Every other antibiotic the app knows is listed too, and says that this reference has no figures for it.
    var none = Object.keys(R().DRUGS).filter(function (d) { return !has[d] && !R().DRUGS[d].kind && !NOT_A_REGIMEN[d]; })
      .sort(function (a, b) { return isOral(b) - isOral(a) || (R().drugLabel(a) < R().drugLabel(b) ? -1 : 1); });
    var opt = function (sel) {
      var v = sel === "A" ? st.drugA : st.drugB;
      var grp = function (label, list) {
        return list.length ? '<optgroup label="' + label + '">' + list.map(function (d) { return '<option value="' + d + '"' + (v === d ? " selected" : "") + ">" + esc(R().drugLabel(d)) + (R().aware(d) ? " (" + R().aware(d) + ")" : "") + "</option>"; }).join("") + "</optgroup>" : "";
      };
      return '<option value="">' + (sel === "B" ? "None" : "Choose an antibiotic") + "</option>" +
        grp("Can be given by mouth", drugs.filter(isOral)) + grp("Injection only", drugs.filter(function (d) { return !isOral(d); })) +
        grp("No figures here: by mouth", none.filter(isOral)) + grp("No figures here: injection only", none.filter(function (d) { return !isOral(d); }));
    };
    var h = '<section class="v2-wis" aria-label="Estimated empiric coverage"><h3>Estimated empiric coverage</h3>' +
      '<p class="v2-mut">The share of isolates a regimen would have covered, weighted by how often each organism grew (weighted-incidence method). Bacteria that grew from ' + esc(specPhrase(st.spec)) + " (" + lc(esc(R().SETTINGS[st.set].label)) + ") in this reference.</p>" +
      '<div class="v2-wrow"><label class="v2-wl"><span>Antibiotic</span><select class="v2-sel" id="v2DrugA" aria-label="First antibiotic">' + opt("A") + '</select></label><label class="v2-wl"><span>With a second antibiotic (optional)</span><select class="v2-sel" id="v2DrugB" aria-label="Second antibiotic (optional)">' + opt("B") + "</select></label></div>" +
      (st.spec === "blood" ? '<label class="v2-chk"><input type="checkbox" id="v2Cons"' + (st.cons ? " checked" : "") + "> Count coagulase-negative staphylococci (often contaminants)</label>" : "");
    if (st.drugA) {
      var reg = [st.drugA].concat(st.drugB && st.drugB !== st.drugA ? [st.drugB] : []);
      var blank = reg.filter(function (d) { return !has[d]; });
      reg = reg.filter(function (d) { return has[d]; });
      var names = blank.map(function (d) { return esc(R().drugLabel(d)); }).join(" and ");
      if (blank.length) h += '<div class="v2-wres" role="status"><b>No figures for ' + names + ".</b> This reference did not report how many isolates were susceptible to " + (blank.length > 1 ? "them" : "it") + (reg.length ? ", so the estimate below is for " + esc(R().drugLabel(reg[0])) + " alone." : ", so coverage cannot be estimated here.") + "</div>";
      if (reg.length) {
      var w = S().wisca(st.scope, st.spec, st.set, reg, { excludeCoNS: !st.cons });
      if (w.coverage == null) h += '<div class="v2-wres">Not enough data to estimate coverage for this regimen here.</div>';
      else {
        h += '<div class="v2-wres"><div class="v2-wbig">' + (reg.length > 1 && w.high !== w.low ? num(w.low) + " to " + num(w.high) + "%" : num(w.coverage) + "%") + "</div>" +
          '<div>estimated coverage of ' + fmtN(w.known) + " isolates with data (" + num(w.knownPct) + "% of the " + fmtN(w.total) + " isolates" + (w.noData ? "; the rest grew organisms with no susceptibility data" : "") + ")." +
          (reg.length > 1 ? " A cumulative antibiogram cannot say which isolates are covered by both drugs, so a two-drug regimen is shown as a range." : "") + "</div>" +
          '<table class="v2-wtab"><thead><tr><th scope="col">Organism</th><th scope="col">Isolates</th><th scope="col">Covered</th></tr></thead><tbody>' + w.detail.map(function (x) { return "<tr><td><i>" + esc(R().orgShort(x.org)) + "</i></td><td>" + fmtN(x.n) + "</td><td>" + (x.s == null ? '<span class="v2-mut">no data</span>' : num(x.s) + "%") + "</td></tr>"; }).join("") + "</tbody></table></div>";
      }
      }
    }
    var rk = S().rank(st.scope, st.spec, st.set, { noReserve: st.noReserve, excludeCoNS: !st.cons });
    if (rk.length) {
      h += '<div class="v2-rank"><div class="v2-rankh"><b>Single agents by estimated coverage</b><label class="v2-chk"><input type="checkbox" id="v2NoRes"' + (st.noReserve ? " checked" : "") + "> Hide Reserve antibiotics</label></div><ol class=\"v2-rk\">" +
        rk.slice(0, 10).map(function (x, i) { return '<li><span class="v2-rk-n">' + (i + 1) + '</span><span class="v2-rk-d"><button data-v2="pick-a" data-drug="' + x.drug + '">' + esc(R().drugLabel(x.drug)) + "</button> " + awareChip(x.drug) + '<span class="v2-rk-k">data for ' + num(x.knownPct) + '% of isolates</span></span><span class="v2-rk-v">' + num(x.coverage) + "%</span></li>"; }).join("") +
        '</ol><p class="v2-mut">A ranking, not a recommendation. Prefer the narrowest Access or Watch agent that fits the patient; allergies, site of infection, severity, kidney function and local policy decide.</p></div>';
    }
    return h + "</section>";
  }

  /* ------------------------------------------------------------------- sheets --- */
  function sparkline(pts) {
    if (!pts || pts.length < 2) return "";
    var W = 240, H = 60, x0 = pts[0].year, x1 = pts[pts.length - 1].year, dx = (x1 - x0) || 1;
    var P = pts.map(function (p) { return [8 + (W - 16) * (p.year - x0) / dx, H - 10 - (H - 20) * p.s / 100]; });
    return '<svg class="v2-spark" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Trend: ' + pts.map(function (p) { return (p.label || p.year) + " " + num(p.s) + "%"; }).join(", ") + '">' +
      '<polyline fill="none" stroke="currentColor" stroke-width="2" points="' + P.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + '"/>' +
      P.map(function (p, i) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3"/><text x="' + p[0].toFixed(1) + '" y="' + (p[1] - 6).toFixed(1) + '" font-size="9" text-anchor="middle">' + num(pts[i].s) + "</text>"; }).join("") +
      "</svg>" + '<div class="v2-mut">' + pts.map(function (p) { return (p.label || p.year) + (p.as ? " (reported as " + esc(p.as) + ")" : "") + (p.reported ? " (from the report's trend table)" : ""); }).join(", ") + "</div>";
  }
  // CLSI revisions inside a trend or a pool (antibiogram-rules.js BP_CHANGES): a step there can be
  // the breakpoints, not the bacteria. pts: [{year, src}] with src.bp the standard it states.
  function bpNote(org, drug, pts, kind) {
    if (!pts.length || !R().bpChanges) return "";
    var ys = pts.map(function (p) { return p.year; }), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    if (kind === "trend" && y0 === y1) return "";
    var ch = R().bpChanges(org, drug, y0, y1);
    if (!ch.length) return "";
    var seen = {}, withBp = [], without = 0;
    pts.forEach(function (p) {
      if (!p.src || seen[p.src.id]) return; seen[p.src.id] = 1;
      if (p.src.bp) withBp.push((kind === "pool" ? p.src.short + " " : "") + (p.src.edLabel || p.src.year) + ": " + p.src.bp); else without++;
    });
    var line = withBp.length ? "Breakpoints stated: " + withBp.sort().join("; ") + (without ? "; " + without + " other" + (without === 1 ? " does" : "s do") + " not state an edition" : "") + "."
      : (without === 1 ? "The reference does not state its breakpoint edition." : "None of these references states its breakpoint edition.");
    return '<div class="v2-note">' + esc(ch.map(function (x) { return x.text; }).join(". ")) + ". " +
      (kind === "trend" ? "Part of a change across these years can come from the breakpoints rather than from resistance." : "The institutions pooled here may read their results with different CLSI editions.") +
      '<br><span class="v2-mut">' + esc(line) + "</span></div>";
  }
  // What a percentage cannot tell: breakpoint systems and exposure at the site of infection.
  function drugCaveat(drug, org, spec) {
    var g = R().orgGroup(org), t = "";
    if ((drug === "colistin" || drug === "polymyxin_b") && (g === "entero" || g === "nonferm"))
      t = "CLSI (2020 onward) has no susceptible category for colistin or polymyxin B: a figure here is the share intermediate (wild type, MIC 2 mg/L or less). CLSI advises using them in combination; the 2019 international polymyxin guidelines prefer polymyxin B for systemic infection and colistin for lower urinary infection.";
    else if ((drug === "tigecycline" || drug === "eravacycline") && spec === "blood")
      t = "Tigecycline reaches low blood concentrations; IDSA advises against it alone for bloodstream infection.";
    return t ? '<div class="v2-note">' + esc(t) + "</div>" : "";
  }
  function cellSheet(scope, org, pheno, drug) {
    var R0 = R(), spec = st.spec, set = st.set;
    var c = S().cell(scope, spec, set, org, pheno || null, drug);
    // Comparing from a stratum the target scope does not have (e.g. a network's "all specimens
    // except urine"): use the target's closest stratum and say so.
    if (!c && scope !== st.scope) {
      var alt = S().pickStratum(scope, [spec], set);
      if (!alt.empty) { spec = alt.spec; set = alt.set; c = S().cell(scope, spec, set, org, pheno || null, drug); }
    }
    var title = R0.orgShort(org) + (pheno ? " (" + pheno + ")" : "") + " and " + R0.drugLabel(drug);
    var h = '<div class="v2-sh"><div class="v2-shh"><b>' + esc(title) + '</b><button class="v2-x" data-v2="sheet-close" aria-label="Close">Close</button></div>';
    if (!c) return h + '<p class="v2-mut">' + esc(S().scopeLabel(scope)) + " has no figure for this organism and antibiotic in " + lc(esc(R0.SPECIMENS[st.spec].label)) + ", " + lc(esc(R0.SETTINGS[st.set].label)) + ".</p></div>";
    h += '<div class="v2-mut">' + esc(R0.SPECIMENS[spec].label) + ", " + lc(esc(R0.SETTINGS[set].label)) + " · " + esc(S().scopeLabel(scope)) + " " + awareChip(drug) + "</div>";
    if (spec !== st.spec || set !== st.set) h += '<div class="v2-note">Shown for ' + lc(esc(R0.SPECIMENS[spec].label)) + ", " + lc(esc(R0.SETTINGS[set].label)) + ": " + esc(S().scopeLabel(scope)) + " has no " + lc(esc(R0.SPECIMENS[st.spec].label)) + ", " + lc(esc(R0.SETTINGS[st.set].label)) + " figure.</div>";
    var cc = c.cell;
    if (cc && cc.act === "keep" && typeof cc.s === "number") {
      h += '<div class="v2-big ' + band(cc.s) + '">' + num(cc.s) + "% susceptible</div>";
      h += '<div class="v2-mut">' + (c.pooled ? "Pooled from " + (cc.kh || cc.k) + " institution" + ((cc.kh || cc.k) === 1 ? "" : "s") + ", " + fmtN(cc.nt) + " isolates" + (cc.k > 1 ? "; range " + num(cc.min) + " to " + num(cc.max) + "%" : "") : fmtN(cc.nt || c.n) + " isolates tested") + ".</div>";
      if (c.pooled) h += bpNote(org, drug, c.parts.filter(function (p) { return p.act === "keep"; }).map(function (p) { return { year: p.src.year, src: p.src }; }), "pool");
      if (cc.fromR) h += '<div class="v2-mut">Reported as ' + num(100 - cc.s) + "% resistant; intermediate results are counted as susceptible here.</div>";
      else if (cc.mixR) h += '<div class="v2-mut">Some institutions report % resistant; for those, intermediate results are counted as susceptible.</div>';
      h += drugCaveat(drug, org, spec);
    } else if (cc && cc.act === "intrinsic") {
      h += '<div class="v2-big b1">Intrinsic resistance</div><p>' + esc(cc.why) + ". This antibiotic should not be used for this organism whatever a laboratory figure says.</p>";
    } else if (cc && cc.why) {
      h += '<div class="v2-note">' + (cc.act === "suppress" ? "Not shown: " : cc.act === "hide" ? "Not relevant here: " : "Caution: ") + esc(cc.why) + ".</div>";
    }
    if (c.parts.length) {
      h += '<h4>' + (c.pooled ? "Each institution" : "Reference") + "</h4><ul class=\"v2-parts\">" + c.parts.map(function (p) {
        var ok = p.act === "keep" && !(p.n != null && p.n < 30), w = typeof p.s === "number" ? Math.max(2, p.s) : 0;
        return '<li class="' + (ok ? "" : "v2-dim") + '"><div class="v2-pl"><b>' + esc(p.src.short) + "</b> " + esc(p.src.year) + (p.derived ? " (combined)" : "") + '<span class="v2-mut"> · ' + fmtN(p.nt || p.n) + " isolates" + (p.page ? " · page " + p.page : "") + "</span></div>" +
          (p.act === "intrinsic" ? '<div class="v2-mut">intrinsic resistance</div>' : '<div class="v2-bar2"><span class="v2-trk"><i style="width:' + w + '%"></i></span><span class="v2-bv">' + (typeof p.s === "number" ? num(p.s) + "%" : "") + "</span></div>") +
          (!ok ? '<div class="v2-mut">' + esc(p.act !== "keep" ? (p.why || p.act) : "fewer than 30 isolates: shown, not pooled") + "</div>" : "") +
          (p.spAs ? '<div class="v2-mut">Specimen as printed: ' + esc(p.spAs) + "</div>" : "") +
          (p.src.bp ? '<div class="v2-mut">Breakpoints: ' + esc(p.src.bp) + "</div>" : "") +
          (p.nFrom ? '<div class="v2-mut">Isolate number from the reference\'s organism table.</div>' : "") +
          (p.note ? '<div class="v2-mut">Reference note: ' + esc(p.note) + "</div>" : "") +
          (p.src.url ? '<button class="v2-link" data-v2="open-url" data-url="' + esc(p.src.url) + '">Open reference</button>' :
            p.src.page ? '<button class="v2-link" data-v2="open-url" data-url="' + esc(p.src.page) + '">Open the page that lists it</button>' : "") + "</li>";
      }).join("") + "</ul>";
    }
    if (!c.pooled && c.parts[0] && !c.parts[0].src.local) {
      var tr = S().trend(c.parts[0].src.inst, spec, set, org, pheno || null, drug);
      if (tr.length > 1) h += "<h4>Trend at " + esc(c.parts[0].src.short) + "</h4>" + sparkline(tr) + bpNote(org, drug, tr.map(function (p) { return { year: Math.floor(p.year), src: S().sourceById(p.src) }; }), "trend");
      h += '<button class="v2-btn" data-v2="compare" data-org="' + org + '" data-pheno="' + esc(pheno || "") + '" data-drug="' + drug + '">Compare across India</button>';
    }
    h += '<button class="v2-btn" data-v2="druginfo" data-drug="' + drug + '">About ' + esc(R0.drugLabel(drug)) + "</button></div>";
    return h;
  }
  function orgSheet(org, pheno) {
    var t = S().table(st.scope, st.spec, st.set), o = t.orgs.filter(function (x) { return x.org === org && (x.pheno || "") === (pheno || ""); })[0], R0 = R();
    if (!o) return "";
    var ds = Object.keys(o.cells).filter(function (d) { return o.cells[d].act !== "hide"; });
    ds.sort(function (a, b) { var ca = o.cells[a], cb = o.cells[b]; var va = ca.act === "keep" ? ca.s : (ca.act === "intrinsic" ? -2 : -1), vb = cb.act === "keep" ? cb.s : (cb.act === "intrinsic" ? -2 : -1); return vb - va; });
    var h = '<div class="v2-sh"><div class="v2-shh"><b><i>' + esc(R0.orgLabel(org)) + "</i>" + (pheno ? " (" + esc(pheno) + ")" : "") + '</b><button class="v2-x" data-v2="sheet-close" aria-label="Close">Close</button></div>';
    h += '<div class="v2-mut">' + esc(R0.SPECIMENS[st.spec].label) + ", " + lc(esc(R0.SETTINGS[st.set].label)) + " · " + (o.n != null ? fmtN(o.n) + " isolates" : "isolates not given") + (t.pooled ? " from " + o.k + " institution" + (o.k === 1 ? "" : "s") : "") + "</div>";
    if (o.as && o.as !== R0.orgLabel(o.org)) h += '<div class="v2-mut">Reported as: ' + esc(o.as) + "</div>";
    if (o.spAs) h += '<div class="v2-mut">Specimen as printed: ' + esc(o.spAs) + "</div>";
    if (o.nFrom) h += '<div class="v2-mut">Isolate number from the reference\'s organism table (none is printed beside its susceptibility table).</div>';
    if (o.derived) h += '<div class="v2-note">Combined by StewardMD from the ' + esc(o.how) + ", weighting each by its isolates.</div>";
    if ((t.pooled && o.lowOnly) || (!t.pooled && (o.lowN || o.noN))) h += '<div class="v2-note">Fewer than 30 isolates (or no count given): the percentages are unstable and are not pooled or used by reasoning (CLSI M39).</div>';
    h += '<ul class="v2-parts">' + ds.map(function (d) {
      var c = o.cells[d];
      return '<li><div class="v2-pl"><button class="v2-link" data-v2="cell" data-org="' + org + '" data-pheno="' + esc(pheno || "") + '" data-drug="' + d + '">' + esc(R0.drugLabel(d)) + "</button> " + awareChip(d) + "</div>" +
        (c.act === "keep" ? '<div class="v2-bar2"><span class="v2-trk"><i class="' + band(c.s) + '" style="width:' + Math.max(2, c.s) + '%"></i></span><span class="v2-bv">' + num(c.s) + "%</span></div>" : '<div class="v2-mut">' + (c.act === "intrinsic" ? "intrinsic resistance" : c.act === "caution" ? num(c.s) + "% with a caution: " + esc(c.why) : "not shown: " + esc(c.why)) + "</div>") + "</li>";
    }).join("") + "</ul>";
    h += '<button class="v2-btn" data-v2="dossier" data-org="' + org + '">Microbiology notes</button></div>';
    return h;
  }
  function drugSheet(drug) {
    var t = S().table(st.scope, st.spec, st.set), R0 = R(), rows = t.orgs.filter(function (o) { return o.cells[drug] && o.cells[drug].act !== "hide"; });
    var h = '<div class="v2-sh"><div class="v2-shh"><b>' + esc(R0.drugLabel(drug)) + "</b> " + awareChip(drug) + '<button class="v2-x" data-v2="sheet-close" aria-label="Close">Close</button></div>' +
      '<div class="v2-mut">' + esc(R0.DRUGS[drug].cls) + " · " + esc(R0.SPECIMENS[st.spec].label) + ", " + lc(esc(R0.SETTINGS[st.set].label)) + "</div><ul class=\"v2-parts\">";
    h += rows.map(function (o) {
      var c = o.cells[drug];
      return '<li><div class="v2-pl"><i>' + esc(orgLabel(o)) + "</i> <span class=\"v2-mut\">" + (o.n != null ? fmtN(c.nt || o.n) + " isolates" : "") + "</span></div>" +
        (c.act === "keep" ? '<div class="v2-bar2"><span class="v2-trk"><i class="' + band(c.s) + '" style="width:' + Math.max(2, c.s) + '%"></i></span><span class="v2-bv">' + num(c.s) + "%</span></div>" : '<div class="v2-mut">' + (c.act === "intrinsic" ? "intrinsic resistance" : esc(c.why)) + "</div>") + "</li>";
    }).join("") + "</ul>" + '<button class="v2-btn" data-v2="druginfo" data-drug="' + drug + '">Dosing and details</button></div>';
    return h;
  }

  /* ------------------------------------------------------------------ sources --- */
  function sourcesListHtml(integrated, notInt, q) {
    var groups = [["national", "National networks"], ["north", "North India"], ["south", "South India"], ["east", "East and North-East India"], ["west", "West and Central India"]];
    var h = "";
    // One entry per institution or network (its latest edition); older editions are listed in its sheet.
    groups.forEach(function (g) {
      var list = integrated.filter(function (s) { return s.latest && s.region === g[0] && (!q || (s.name + " " + s.short + " " + (s.city || "") + " " + (s.state || "")).toLowerCase().indexOf(q) >= 0); })
        .sort(function (a, b) { return a.short < b.short ? -1 : a.short > b.short ? 1 : 0; });
      if (!list.length) return;
      h += '<h3 class="v2-gh">' + g[1] + '</h3><ul class="v2-src">' + list.map(function (s) {
        var fl = S().flagged(s.id).length, eds = S().editions(s.inst).length;
        return '<li><button data-v2="src" data-id="' + esc(s.id) + '"><b>' + esc(s.short) + "</b> " + esc(s.edLabel || s.year) + ' <span class="v2-kind">' + esc(s.kind === "institution" ? "antibiogram" : s.kind === "network" ? "network" : "study") + "</span>" +
          '<br><span class="v2-mut">' + esc(s.specs.map(function (x) { return R().SPECIMENS[x].label; }).join(", ")) + " · " + fmtN(s.isolates) + " isolates" + (eds > 1 ? " · " + eds + " editions" : "") + (fl ? " · " + fl + " checks" : "") + (s.verification.status === "transcribed" ? " · transcribed" : "") + "</span></button></li>";
      }).join("") + "</ul>";
    });
    if (notInt.length) {
      h += '<h3 class="v2-gh">Found but not integrated</h3><ul class="v2-src">' + notInt.filter(function (x) { return !q || ((x.institution || "") + " " + (x.city || "") + " " + (x.state || "")).toLowerCase().indexOf(q) >= 0; }).map(function (x) {
        return '<li><div><b>' + esc(x.short || x.institution) + "</b> " + esc(x.year || "") + '<br><span class="v2-mut">' + esc(x.reason || x.status || "") + "</span>" + (x.url ? ' <button class="v2-link" data-v2="open-url" data-url="' + esc(x.url) + '">Open</button>' : "") + "</div></li>";
      }).join("") + "</ul>";
    }
    return h;
  }
  function sources() {
    if (!S().loaded()) return '<div class="v2-empty" aria-busy="true"><div class="v2-spin"></div>Loading...</div>';
    var D = S().data(), reg = D.register || [], q = (st.srcQ || "").toLowerCase();
    var integrated = D.sources.filter(function (s) { return !s.local; });
    var notInt = reg.filter(function (x) { return !x.integrated; });
    var reasons = {};
    notInt.forEach(function (x) { var r = x.reason || x.status || "not integrated"; reasons[r] = (reasons[r] || 0) + 1; });
    var C = D.census || null;
    var kinds = { institution: 0, network: 0, study: 0 }, v = { dc: 0, sc: 0, tr: 0 };
    integrated.forEach(function (x) {
      if (kinds[x.kind] != null) kinds[x.kind]++;
      var k = x.verification && x.verification.status; if (k === "double-checked") v.dc++; else if (k === "transcribed") v.tr++; else v.sc++;
    });
    var stat = function (n, what) { return "<div><b>" + n + "</b><span>" + what + "</span></div>"; };
    // Redesign: Sources opens from the action row, so it carries its own way back.
    var h = '<div class="v2">' + (pro() ? '<div class="v2-subnav"><button class="v2-back" data-tab="resistance" aria-label="Back to resistance">&lsaquo; Resistance</button></div><h2 class="v2-h2">References</h2>' : "") +
      '<section class="v2-card"><h3>Where the numbers come from</h3>' +
      "<p>StewardMD searched Indian hospital, medical college and surveillance-network websites for published antibiograms (the census).</p>" +
      '<div class="v2-stats">' +
        (C && C.websites ? stat(fmtN(C.websites), "websites checked" + (C.pagesCrawled ? " (" + fmtN(C.pagesCrawled) + " pages)" : "")) : "") +
        stat(fmtN(reg.length), "documents found") +
        stat(fmtN(reg.length - notInt.length), "documents integrated") +
        stat(fmtN(D.stats.isolates), "isolates") +
      "</div>" +
      "<p><b>" + integrated.length + "</b> references in use: " + kinds.institution + " institution antibiograms, " + kinds.network + " network reports and " + kinds.study + " published hospital studies" + (C && C.searches ? ". " + fmtN(C.searches) + " search queries logged" : "") + ".</p>" +
      '<p class="v2-mut">Figures were read from each reference document: ' + v.dc + " references checked twice against the document" + (v.sc ? ", " + v.sc + " checked once" : "") + (v.tr ? ", " + v.tr + " transcribed summaries without isolate counts" : "") + ".</p>" +
      '<details class="v2-more"><summary>How every figure is checked</summary><p class="v2-mut">Every cell went through automatic checks: intrinsic resistance, impossible percentages for the isolate count, MRSA consistency, paired antibiotics that must agree, specimen relevance, agreement with the reference\'s own isolate-count tables, and figures repeated value for value from another edition. ' +
        fmtN(D.stats.act.caution) + " figures carry a caution, " + fmtN(D.stats.act.suppress) + " were not shown and " + fmtN(D.stats.act.intrinsic) + " are intrinsic resistance.</p></details>" +
      (Object.keys(reasons).length ? '<details class="v2-more"><summary>Why ' + notInt.length + " documents are not used</summary><ul class=\"v2-reasons\">" + Object.keys(reasons).sort(function (a, b) { return reasons[b] - reasons[a]; }).map(function (r) { return "<li><span>" + esc(r) + "</span><b>" + reasons[r] + "</b></li>"; }).join("") + "</ul></details>" : "") +
      '<p class="v2-mut">Most Indian hospitals do not publish their antibiogram online, and some websites refuse connections from outside India, so a hospital missing here may still have one. Your own laboratory\'s antibiogram can be added under My hospital.</p></section>';
    h += '<input type="search" class="v2-q" id="v2SrcQ" placeholder="Find an institution, city or state" value="' + esc(st.srcQ) + '" aria-label="Find a reference">';
    h += '<div id="v2SrcOut">' + sourcesListHtml(integrated, notInt, q) + "</div>";
    return h + "</div>";
  }
  var CHECKED = {
    "double-checked": "read from the reference and re-read by a second, independent reader against the page images",
    "single-checked": "read from the reference and checked once against the page images",
    transcribed: "transcribed from a published summary table without isolate numbers; never pooled"
  };
  function detailHtml(s, d) {
    if (!d) return '<p class="v2-mut">The detail could not be loaded. Check the connection and open the sheet again.</p>';
    var h = "";
    if (d.notes && d.notes !== s.summary) h += "<h4>About this report</h4><p>" + esc(d.notes) + "</p>";
    if (d.reporting) h += "<h4>What it reports</h4><p>" + esc(d.reporting) + "</p>";
    if (d.method) h += "<h4>Method</h4><p>" + esc(d.method) + "</p>";
    if (d.checking) h += "<h4>How the figures were read</h4><p>" + esc(d.checking) + "</p>";
    if (d.issues && d.issues.length) h += "<h4>Notes from the second reader</h4><ul class=\"v2-parts\">" + d.issues.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>";
    if (d.excluded && d.excluded.length) h += "<h4>Left out at extraction</h4><ul class=\"v2-parts\">" + d.excluded.map(function (x) { return "<li>" + esc(((x.org || "") + " " + (x.drug || "")).trim() || x.what || "") + ": " + esc(x.why) + "</li>"; }).join("") + "</ul>";
    return h || '<p class="v2-mut">Nothing further is recorded for this report.</p>';
  }
  function fillDetail(api) {
    var el = api.root.querySelector("#abgV2Sheet .v2-det"); if (!el) return;
    var id = el.getAttribute("data-src"), s = S().sourceById(id);
    S().detail(id).then(function (d) { if (el.isConnected !== false) el.innerHTML = detailHtml(s, d); });
  }
  function srcSheet(id) {
    var s = S().sourceById(id); if (!s) return "";
    var fl = S().flagged(id), eds = S().editions(s.inst);
    var h = '<div class="v2-sh"><div class="v2-shh"><b>' + esc(s.name) + '</b><button class="v2-x" data-v2="sheet-close" aria-label="Close">Close</button></div>' +
      '<div class="v2-mut">' + esc([s.city, s.state].filter(Boolean).join(", ")) + " · " + esc(s.period || s.year) + " · " + esc(s.sector) + "</div>" +
      "<p>" + esc(s.citation) + "</p>" + (s.summary ? '<p class="v2-mut">' + esc(s.summary) + "</p>" : "") +
      "<p><b>Breakpoints:</b> " + esc(s.bp || "the reference does not state its interpretive standard or edition") + "</p>" +
      "<p><b>Checking:</b> " + esc(CHECKED[s.verification && s.verification.status] || "") + "</p>" +
      (s.url ? '<button class="v2-btn" data-v2="open-url" data-url="' + esc(s.url) + '">Open the reference document</button>' : "") +
      (s.page ? '<button class="v2-btn" data-v2="open-url" data-url="' + esc(s.page) + '">Open the web page that lists it</button>' : "") +
      '<button class="v2-btn" data-v2="view-src" data-id="' + esc(s.id) + '">View this antibiogram</button>';
    if (eds.length > 1) h += "<h4>Editions</h4><ul class=\"v2-parts\">" + eds.map(function (e) { return '<li><button class="v2-link" data-v2="view-src" data-id="' + esc(e.id) + '">' + esc(e.edLabel || e.year) + "</button> " + esc(e.period || "") + "</li>"; }).join("") + "</ul>";
    if (s.checks && s.checks.length) h += "<h4>The reference's own tables disagree</h4><ul class=\"v2-parts\">" + s.checks.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul><p class=\"v2-mut\">Figures are shown as printed. Isolate numbers in these rows come from the antibiogram table.</p>";
    if (s.copies && s.copies.length) h += "<h4>Figures repeated from another table or edition</h4><ul class=\"v2-parts\">" + s.copies.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul><p class=\"v2-mut\">Figures that repeat another row value for value are almost certainly copied, not new data; they are shown with a caution and are not pooled or used by reasoning.</p>";
    // The full notes, how the report was read and what was left out are long and mostly for
    // auditors: collapsed, and fetched only when the sheet opens (detailHtml fills it).
    if (!s.local) h += '<details class="v2-more"><summary>How this report was read, and what was left out</summary><div class="v2-det" data-src="' + esc(s.id) + '">Loading&hellip;</div></details>';
    if (fl.length) h += "<h4>Figures with a check (" + fl.length + ")</h4><ul class=\"v2-parts\">" + fl.map(function (x) {
      return "<li><i>" + esc(R().orgShort(x.org)) + (x.pheno ? " (" + esc(x.pheno) + ")" : "") + "</i>, " + esc(R().drugLabel(x.drug)) + " " + (typeof x.s === "number" ? num(x.s) + "%" : "") + " (" + esc(R().SPECIMENS[x.spec].label) + ", " + lc(esc(R().SETTINGS[x.set].label)) + "): <b>" + esc({ intrinsic: "intrinsic", hide: "not relevant", suppress: "not shown", caution: "caution" }[x.act]) + "</b>, " + esc(x.why) + "</li>";
    }).join("") + "</ul>";
    return h + "</div>";
  }

  /* ---------------------------------------------------------------- my hospital --- */
  function mine() {
    var loc = S().localGet(), R0 = R();
    var h = '<div class="v2"><section class="v2-card"><h3>Your hospital\'s antibiogram</h3>' +
      "<p>Import your laboratory's antibiogram. It then works like any other reference: on this screen, in the stewardship console and in syndrome reasoning once you choose it as the active profile.</p>" +
      '<p class="v2-mut">The file is read and checked on this device; nothing is uploaded. In an isolate list, patient identifiers are used only to keep the first isolate per patient and are then discarded. Only the summary is saved.</p></section>';
    if (loc) {
      h += '<section class="v2-card"><h3>' + esc(loc.name) + "</h3><p>" + esc(loc.period || "") + " · " + esc(loc.method === "isolates" ? "from an isolate list (" + fmtN(loc.stats && loc.stats.isolates) + " isolates, " + fmtN(loc.stats && loc.stats.firstIsolates) + " first isolates per patient)" : "from a summary table") + " · " + loc.rows.length + " rows · saved " + esc((loc.imported || "").slice(0, 10)) + "</p>" +
        '<button class="v2-btn" data-v2="view-local">View it</button><button class="v2-btn" data-v2="use-local">Use as the active profile</button><button class="v2-btn v2-danger" data-v2="del-local">Remove from this device</button></section>';
    }
    h += '<section class="v2-card"><h3>' + (loc ? "Replace it" : "Import") + "</h3>" +
      '<div class="v2-seg" role="group" aria-label="File type"><button data-v2="imp-mode" data-v="summary" class="' + (st.impMode === "summary" ? "on" : "") + '">Summary table</button><button data-v2="imp-mode" data-v="isolates" class="' + (st.impMode === "isolates" ? "on" : "") + '">Isolate list</button></div>' +
      (st.impMode === "summary" ? '<div class="v2-seg" role="group" aria-label="Figures in the file" style="margin-top:8px"><button data-v2="imp-measure" data-v="S" class="' + (st.impMeasure === "S" ? "on" : "") + '" aria-pressed="' + (st.impMeasure === "S") + '">% susceptible</button><button data-v2="imp-measure" data-v="R" class="' + (st.impMeasure === "R" ? "on" : "") + '" aria-pressed="' + (st.impMeasure === "R") + '">% resistant</button></div>' : "") +
      '<p class="v2-mut">' + (st.impMode === "summary" ? "A CSV with one row per organism: organism, specimen, setting, n (isolates), then one column per antibiotic holding " + (st.impMeasure === "R" ? "% resistant (StewardMD stores 100 minus each, so intermediate results count as susceptible)" : "% susceptible") + ". Antibiotic columns may use names or laboratory codes (AMK, TZP, MEM...)." :
        "A CSV with one row per isolate: patient ID, date, specimen, location, organism, then one column per antibiotic holding S, I or R. A WHONET export saved as CSV with interpretations works (columns such as AMK_ND30 or MEM_NM are recognised). StewardMD keeps the first isolate per patient per organism (CLSI M39), applies the MRSA rule to beta-lactams, and computes % susceptible (intermediate counts as not susceptible).") + "</p>" +
      '<button class="v2-btn" data-v2="template">Download a template</button>' +
      '<label class="v2-lab" for="v2Name">Name</label><input class="v2-in" id="v2Name" value="' + esc((st.imp && st.imp.name) || (loc && loc.name) || "") + '" placeholder="e.g. City Hospital 2025">' +
      periodHtml((st.imp && st.imp.period) || (loc && loc.period) || "") +
      '<label class="v2-lab" for="v2File">File (CSV)</label><input type="file" id="v2File" accept=".csv,.txt,text/csv">' +
      '<label class="v2-lab" for="v2Paste">or paste the CSV</label><textarea class="v2-in" id="v2Paste" rows="4" placeholder="organism,specimen,setting,n,AMK,MEM,..."></textarea>' +
      '<button class="v2-btn v2-pri" data-v2="imp-check">Check</button></section>';
    if (st.imp && st.imp.res) {
      var r = st.imp.res;
      h += '<section class="v2-card" aria-live="polite"><h3>Check result</h3>';
      if (r.errors.length) h += '<div class="v2-note">' + r.errors.map(esc).join("<br>") + "</div>";
      // The file reads the other way round (intrinsic resistance printed near 100 as "% susceptible").
      if (r.suggest) h += '<div class="v2-note" role="alert"><b>Check the figures:</b> ' + esc(r.why) + '. <button class="v2-link" data-v2="imp-measure" data-v="' + r.suggest + '" data-rerun="1">Read the file as ' + (r.suggest === "R" ? "% resistant" : "% susceptible") + "</button></div>";
      if (st.impMode === "isolates" && r.isolates != null) h += "<p>" + fmtN(r.isolates) + " isolates read, " + fmtN(r.firstIsolates) + " kept as first isolates per patient and organism.</p>";
      if (r.rows.length) {
        var flags = 0, low = 0;
        r.rows.forEach(function (row) { var v = R0.validateRow(row); if (v.flags.indexOf("lowN") >= 0) low++; Object.keys(v.cells).forEach(function (d) { if (v.cells[d].act !== "keep") flags++; }); });
        h += "<p>" + r.rows.length + " rows ready. " + (low ? low + " rows have fewer than 30 isolates (shown greyed, never pooled). " : "") + (flags ? flags + " figures will carry a check (intrinsic resistance or a data problem); you will see why." : "All figures passed the checks.") + "</p>";
      }
      if (r.warnings.length) h += '<details><summary>' + r.warnings.length + " warnings</summary><ul class=\"v2-parts\">" + r.warnings.slice(0, 60).map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul></details>";
      if (r.rows.length && !r.errors.length) h += '<button class="v2-btn v2-pri" data-v2="imp-save">Save on this device</button>';
      h += "</section>";
    }
    return h + "</div>";
  }

  /* ------------------------------------------------------------------ period --- */
  // SMD-11: the period is picked, not typed: From and To as month and year, stored in one form
  // ("Jan 2025 to Dec 2025") so every saved antibiogram and export reads the same way.
  var MONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function parsePeriod(txt) {
    var m = /^([A-Z][a-z]{2}) (\d{4}) to ([A-Z][a-z]{2}) (\d{4})$/.exec(String(txt || "").trim());
    if (m && MONS.indexOf(m[1]) >= 0 && MONS.indexOf(m[3]) >= 0) return { fm: MONS.indexOf(m[1]), fy: +m[2], tm: MONS.indexOf(m[3]), ty: +m[4] };
    var y = new Date().getFullYear() - 1; return { fm: 0, fy: y, tm: 11, ty: y };
  }
  function fmtPeriod(p) { return MONS[p.fm] + " " + p.fy + " to " + MONS[p.tm] + " " + p.ty; }
  function periodHtml(txt) {
    var p = parsePeriod(txt), now = new Date().getFullYear(), years = [];
    for (var y = now; y >= 2000; y--) years.push(y);
    var mo = function (sel) { return MONS.map(function (m, i) { return '<option value="' + i + '"' + (i === sel ? " selected" : "") + ">" + m + "</option>"; }).join(""); };
    var yo = function (sel) { return years.map(function (y) { return '<option value="' + y + '"' + (y === sel ? " selected" : "") + ">" + y + "</option>"; }).join(""); };
    return '<span class="v2-lab" id="v2PerLab">Period</span><div class="v2-per" role="group" aria-labelledby="v2PerLab">' +
      '<div class="v2-per-r"><span class="v2-per-k">From</span><select class="v2-sel" id="v2PerFm" aria-label="From month">' + mo(p.fm) + '</select><select class="v2-sel" id="v2PerFy" aria-label="From year">' + yo(p.fy) + "</select></div>" +
      '<div class="v2-per-r"><span class="v2-per-k">To</span><select class="v2-sel" id="v2PerTm" aria-label="To month">' + mo(p.tm) + '</select><select class="v2-sel" id="v2PerTy" aria-label="To year">' + yo(p.ty) + "</select></div></div>";
  }
  // { text, err }: the picked period in the standard form, or why it cannot be used.
  function readPeriod(root) {
    var g = function (id) { var el = root.querySelector("#" + id); return el ? +el.value : NaN; };
    var p = { fm: g("v2PerFm"), fy: g("v2PerFy"), tm: g("v2PerTm"), ty: g("v2PerTy") };
    if ([p.fm, p.fy, p.tm, p.ty].some(isNaN)) return { text: "", err: "" };
    if (p.ty * 12 + p.tm < p.fy * 12 + p.fm) return { text: fmtPeriod(p), err: "The period ends before it starts. Check the From and To months." };
    return { text: fmtPeriod(p), err: "" };
  }

  /* ------------------------------------------------------------------- files --- */
  function nativePdf() { return !!(window.SMD_NATIVE && window.SMD_NATIVE.sharePdfFromHtml); }
  function saveText(text, name, mime) {
    var P = window.Capacitor && window.Capacitor.Plugins;
    if (window.SMD_IS_NATIVE && P && P.Filesystem && P.Filesystem.writeFile && P.Filesystem.getUri && P.Share && P.Share.share) {
      return P.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" })
        .then(function () { return P.Filesystem.getUri({ path: name, directory: "CACHE" }); })
        .then(function (r) { try { window.SMD_HAPTICS && SMD_HAPTICS.light(); } catch (e0) {} return P.Share.share({ title: name, files: [r.uri], dialogTitle: "Save or share" }); });
    }
    try {
      var b = new Blob([text], { type: mime || "text/csv" }), u = URL.createObjectURL(b), a = document.createElement("a");
      a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
    } catch (e) {}
    return Promise.resolve();
  }
  // SMD-12: a StewardMD letterhead (mark, source or hospital, period, export date) and a table that
  // always fits a portrait page: fixed layout, the type steps down as columns grow, and past 10
  // antibiotics the heads switch to laboratory codes with a key underneath.
  // The StewardMD SD mark, inlined: the native PDF renderer loads the page with no base URL.
  var PDF_MARK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAABUCAMAAAArteDzAAAAYFBMVEUkY0gkY0gkY0gkY0gkY0gkY0gkY0gkY0gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABrQxRTAAAAIHRSTlMA/G7PTi2ujgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOXRdfwAAAJKSURBVHjaxZlZVsMwDEUTjfvfMS0txE0kR4MP+BPqW1dPk+Vt+9vFBPpYQLyMqLj/LoEVXBqIr6VdLMluLG0xdbcXNg4ru7ugKhDu+3Lqh+bE/PSr4W/U++2jFw3KUUOjswcBlqnk247LVJztK1JhvqtGxZvQqVDfFsWAv1FWegoYXZO/HgOfiQcWRw7x7VmU1v5uBwrno2lZ7RiguP0v9JnAROaFMQmFIZmjW8FSUDjncqGuUITRwkjhCIR4YeRoBKpbwrgWpqdqiyIymoK8E0C02srbl3hWa36KSYz5Ea3gdxvvDRIoYmfTP79Mp6rqvexXGwnUcrCWqj9PHRmLnRr41EGieosSkIibZ7UkwrhpTaohUa5a0ZUqV4ko6QZnqiURpZ3rMwiO5KmtJpAGSZwoqlGR5lF0UMP9CryTkEyiCGvXi3kUcYlqSmQWAcgngmMPQ5NqR5G2qIdE9OFpDSqjG5llqiU7ONVdJlX/6Zt0kUivJgbPUOgYERUAhvYAQp4u3r/MKzkFI13so9K04eK7kmd/o9F0GRK5dwiwg/nScoLBzN/BxuZ47Lc1Mu7xb4v0LTyKkmUYCJSgYAqQWILnzJ0Vp+Fy+aDkDgohqG5LqZhqs2JUTs4BQlTKlpUIFdLNcIAq+Xv9LZUr7fAdVUpDyzkV9tpUY0al8oDZp/4m+M5oVZxGpjQGPtoLsOa1sm0t6iOJ02u0jP3Z+mSw3phnudTOG4A3PpHe3I1l4aOCOZ9f9Fbzwg7PCWtelY4536OZo7UzzOn6ArRoDc6RCuFDAAAAAElFTkSuQmCC";
  function pdfCode(d) {
    var D = R().DRUGS[d] || {}, c = (D.codes || []).filter(function (x) { return /^[A-Z]{2,4}$/.test(x); })[0];
    return c || String(D.label || d).slice(0, 4);
  }
  function pdfHtml() {
    var t = S().table(st.scope, st.spec, st.set), R0 = R(), info = S().exportInfo(t, S().scopeLabel(st.scope));
    var drugs = t.drugs.filter(function (d) { return t.orgs.some(function (o) { var c = o.cells[d]; return c && c.act !== "hide"; }); });
    // Past 14 antibiotics the table is split into stacked blocks (each repeats organism and isolates)
    // rather than shrunk until it cannot be read.
    var PER = 14, blocks = [];
    for (var bi = 0; bi < drugs.length; bi += PER) blocks.push(drugs.slice(bi, bi + PER));
    if (!blocks.length) blocks.push([]);
    var n = Math.max.apply(null, blocks.map(function (x) { return x.length; })), codes = n > 10, fs = n <= 8 ? 10 : n <= 11 ? 9 : 8;
    var orgW = 20, isoW = 10;
    var table = function (ds) {
      var dw = ds.length ? ((100 - orgW - isoW) / ds.length).toFixed(3) : 0;
      var cols = '<colgroup><col style="width:' + orgW + '%"><col style="width:' + isoW + '%">' + ds.map(function () { return '<col style="width:' + dw + '%">'; }).join("") + "</colgroup>";
      var head = "<tr><th class=\"l\">Organism</th><th>Isolates</th>" + ds.map(function (d) { return "<th>" + esc(codes ? pdfCode(d) : R0.drugLabel(d)) + "</th>"; }).join("") + "</tr>";
      var body = t.orgs.map(function (o) {
        var low = t.pooled ? o.lowOnly : (o.lowN || o.noN);
        return "<tr" + (low ? ' class="low"' : "") + '><td class="l"><i>' + esc(orgLabel(o)) + "</i>" + (o.derived ? " (combined)" : "") + "</td><td>" + (o.n == null ? "not given" : fmtN(o.n)) + (low ? " (under 30)" : "") + (t.pooled ? ", " + o.k + " inst." : "") + "</td>" + ds.map(function (d) {
          var c = o.cells[d]; if (!c) return "<td></td>"; if (c.act === "intrinsic") return '<td class="ir">IR</td>'; if (c.act !== "keep" && c.act !== "caution") return "<td></td>";
          return '<td class="' + (c.act === "caution" || low ? "cau" : band(c.s)) + '">' + num(c.s) + (c.act === "caution" ? "*" : "") + "</td>";
        }).join("") + "</tr>";
      }).join("");
      return "<table>" + cols + "<thead>" + head + "</thead><tbody>" + body + "</tbody></table>";
    };
    var tables = blocks.map(function (ds, k) { return (blocks.length > 1 ? '<div class="part">Antibiotics ' + (k * PER + 1) + " to " + (k * PER + ds.length) + " of " + drugs.length + "</div>" : "") + table(ds); }).join("");
    var key = codes ? '<p class="key"><b>Antibiotic codes:</b> ' + drugs.map(function (d) { return "<b>" + esc(pdfCode(d)) + "</b> " + esc(R0.drugLabel(d)); }).join(", ") + ".</p>" : "";
    var checks = info.cautions.map(function (x) { return x.text; }).concat(info.lowCells);
    var mark = '<img class="mk" alt="StewardMD" src="' + PDF_MARK + '">';
    var css = "@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
      "body{font:" + fs + "px/1.35 -apple-system,'SF Pro Text','Helvetica Neue',Segoe UI,Roboto,sans-serif;color:#111;background:#fff;margin:0;padding:18px}" +
      ".lh{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:2px solid #246348;padding-bottom:10px;margin-bottom:12px}" +
      ".brand{display:flex;align-items:center;gap:9px}.mk{width:30px;height:30px;display:block}.wm{font:700 17px -apple-system,'SF Pro Display','Helvetica Neue',sans-serif;letter-spacing:-.01em;color:#0f172a}.wm span{color:#246348}.tag{font:500 9px -apple-system,sans-serif;color:#64748b;text-transform:uppercase;letter-spacing:.08em}" +
      ".meta{text-align:right;font:500 9.5px/1.45 -apple-system,sans-serif;color:#334155;max-width:60%}.meta b{display:block;font:700 12px -apple-system,sans-serif;color:#0f172a}" +
      "h1{font:700 13px -apple-system,sans-serif;margin:0 0 4px}p{color:#334155;margin:0 0 6px;font-size:9px}.key{margin-top:6px}" +
      "table{border-collapse:collapse;width:100%;table-layout:fixed;margin:6px 0}th,td{border:1px solid #cbd5e1;padding:3px 2px;text-align:center;overflow-wrap:anywhere;word-break:break-word}" +
      "th{background:#f1f5f9;font-weight:700;vertical-align:bottom;hyphens:auto}.l{text-align:left;padding-left:4px}thead{display:table-header-group}tr{page-break-inside:avoid}" +
      "td.b5{background:#dcfce7}td.b4{background:#ecfccb}td.b3{background:#fef9c3}td.b2{background:#ffedd5}td.b1{background:#fee2e2}td.ir{color:#64748b}td.cau{color:#64748b}tr.low td{color:#64748b;font-style:italic;background:#fff}" +
      ".part{font:600 9px -apple-system,sans-serif;color:#246348;margin:10px 0 0}h2{font:700 10.5px -apple-system,sans-serif;margin:12px 0 4px}ul{margin:0;padding-left:16px;font-size:8.5px;color:#334155}.ft{margin-top:12px;border-top:1px solid #e2e8f0;padding-top:6px;font-size:8.5px;color:#64748b}";
    return "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Antibiogram</title><style>" + css + "</style></head><body>" +
      '<header class="lh"><div class="brand">' + mark + '<div><div class="wm">Steward<span>MD</span></div><div class="tag">Cumulative antibiogram</div></div></div>' +
      '<div class="meta"><b>' + esc(info.source) + "</b>Period: " + esc(info.period || "not stated") + "<br>Exported " + esc(info.exported) + "</div></header>" +
      "<h1>" + esc(info.specimen) + ", " + lc(esc(info.setting)) + "</h1>" + (info.citation ? "<p>" + esc(info.citation) + "</p>" : "") +
      "<p>Figures: " + esc(info.measure) + ". Shading by % susceptible: 90 or more, 80 to 89, 60 to 79, 40 to 59, under 40. IR = intrinsic resistance; * = failed a data check" + (info.pooled ? " or from fewer than 3 institutions" : "") + ", shown for reference only (listed below); rows in italics rest on fewer than 30 isolates and are unstable (CLSI M39).</p>" +
      tables + key +
      (checks.length ? "<h2>Checks</h2><ul>" + checks.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : "") +
      '<p class="ft">Exported from StewardMD on ' + esc(info.exported) + " (data version " + esc(info.version) + "). Decision support only; verify against the reference. stewardmd.in</p></body></html>";
  }

  /* ------------------------------------------------------------------ events --- */
  function sheet(api, html) { var el = api.root.querySelector("#abgV2Sheet"); if (!el) return; el.innerHTML = html; el.classList.toggle("on", !!html); if (html) { var x = el.querySelector(".v2-x"); if (x) x.focus(); } }
  function click(e, api) {
    var b = e.target.closest && e.target.closest("[data-v2]");
    if (!b) { if (e.target && e.target.id === "abgV2Sheet") { sheet(api, ""); return true; } return false; }
    var a = b.getAttribute("data-v2");
    if (a === "spec") { st.spec = b.getAttribute("data-v"); var sets = setsFor(st.scope, st.spec); if (sets.indexOf(st.set) < 0) st.set = sets[0] || "all"; persist(); api.render(); return true; }
    if (a === "set") { st.set = b.getAttribute("data-v"); persist(); api.render(); return true; }
    if (a === "mode") { st.mode = b.getAttribute("data-v"); persist(); api.render(); return true; }
    if (a === "q-clear") {
      st.q = "";
      var qi = api.root.querySelector("#v2Q");
      var out0 = api.root.querySelector("#v2ResOut");
      if (out0 && S() && R() && S().loaded()) { if (qi) { qi.value = ""; qi.focus(); } out0.innerHTML = resistanceBodyHtml(S().table(st.scope, st.spec, st.set)); return true; }
      api.render(); var qi2 = api.root.querySelector("#v2Q"); if (qi2) qi2.focus(); return true;
    }
    if (a === "cell") { sheet(api, cellSheet(st.scope, b.getAttribute("data-org"), b.getAttribute("data-pheno"), b.getAttribute("data-drug"))); return true; }
    if (a === "compare") { sheet(api, cellSheet("india", b.getAttribute("data-org"), b.getAttribute("data-pheno"), b.getAttribute("data-drug"))); return true; }
    if (a === "org") { sheet(api, orgSheet(b.getAttribute("data-org"), b.getAttribute("data-pheno"))); return true; }
    if (a === "drug") { sheet(api, drugSheet(b.getAttribute("data-drug"))); return true; }
    if (a === "sheet-close") { sheet(api, ""); return true; }
    if (a === "druginfo") { sheet(api, ""); if (api.openDrug) api.openDrug(R().drugLabel(b.getAttribute("data-drug"))); return true; }
    if (a === "dossier") { sheet(api, ""); if (api.openOrg) api.openOrg(R().orgLabel(b.getAttribute("data-org"))); return true; }
    if (a === "open-url") { var u = b.getAttribute("data-url"); try { window.open(u, "_blank", "noopener"); } catch (x) {} return true; }
    if (a === "pick-a") { st.drugA = b.getAttribute("data-drug"); api.render(); var w = api.root.querySelector(".v2-wis"); if (w && w.scrollIntoView) w.scrollIntoView({ block: "start" }); return true; }
    if (a === "csv") { var t = S().table(st.scope, st.spec, st.set); saveText(S().csv(t, { scope: S().scopeLabel(st.scope) }), "antibiogram-" + st.scope.replace(/[^a-z0-9]+/gi, "-") + "-" + st.spec + "-" + st.set + ".csv", "text/csv"); return true; }
    if (a === "pdf") {
      if (nativePdf()) { try { window.SMD_HAPTICS && SMD_HAPTICS.light(); } catch (e0) {} window.SMD_NATIVE.sharePdfFromHtml(pdfHtml(), "antibiogram-" + st.spec, "Antibiogram").catch(function () {}); return true; }
      // Web: open the printable page and the print dialog, where "Save as PDF" is offered.
      var pw = null; try { pw = window.open("", "_blank"); } catch (x) {}
      if (pw && pw.document) { pw.document.open(); pw.document.write(pdfHtml()); pw.document.close(); setTimeout(function () { try { pw.focus(); pw.print(); } catch (x) {} }, 300); }
      else saveText(pdfHtml(), "antibiogram.html", "text/html");
      return true;
    }
    if (a === "src") { sheet(api, srcSheet(b.getAttribute("data-id"))); fillDetail(api); return true; }
    if (a === "view-src") { var s = S().sourceById(b.getAttribute("data-id")); if (s) { st.scope = s.kind === "network" ? "src:" + s.id : (s.latest ? "inst:" + s.inst : "src:" + s.id); st.spec = null; persist(); sheet(api, ""); api.setTab("resistance"); } return true; }
    if (a === "imp-mode") { st.impMode = b.getAttribute("data-v"); st.imp = null; api.render(); return true; }
    if (a === "imp-measure") { st.impMeasure = b.getAttribute("data-v") === "R" ? "R" : "S"; if (b.getAttribute("data-rerun") && st.imp) { rerunImport(api); return true; } st.imp = null; api.render(); return true; }
    if (a === "template") { var R0 = R(); saveText(st.impMode === "summary" ? R0.summaryTemplate() : R0.isolateTemplate(), st.impMode === "summary" ? "antibiogram-summary-template.csv" : "antibiogram-isolates-template.csv", "text/csv"); return true; }
    if (a === "imp-check") { runImport(api); return true; }
    if (a === "imp-save") {
      var r = st.imp && st.imp.res; if (!r || !r.rows.length) return true;
      var obj = { name: (st.imp.name || "My hospital").slice(0, 80), period: (st.imp.period || "").slice(0, 80), method: st.impMode, measure: st.impMode === "summary" ? (r.measure || "S") : "S", imported: new Date().toISOString(), rows: r.rows,
        stats: { isolates: r.isolates || null, firstIsolates: r.firstIsolates || null } };
      if (S().localSave(obj)) { st.imp = null; st.scope = "local"; st.spec = null; persist(); api.toast && api.toast("Saved on this device"); api.setTab("resistance"); }
      else api.toast && api.toast("Could not save on this device (storage full or blocked)");
      return true;
    }
    if (a === "view-local") { st.scope = "local"; st.spec = null; persist(); api.setTab("resistance"); return true; }
    if (a === "use-local") { try { if (window.HOSPITAL && window.HOSPITAL.setProfile) window.HOSPITAL.setProfile("LOCAL"); } catch (x) {} api.toast && api.toast("Your hospital is now the active profile"); return true; }
    if (a === "del-local") {
      // Local-only and exactly restorable: remove now with an Undo card (undo.js) instead of asking first.
      // Without the card (flag off / not loaded) the original confirmation stays.
      var snap = S().localGet(), prevScope = st.scope;
      var gone = function () { S().localClear(); if (st.scope === "local") st.scope = null; api.render(); };
      if (snap && window.SMD_undo && SMD_undo.run({ message: "Antibiogram removed", detail: "From this device", perform: gone,
            restore: function () { S().localSave(snap); st.scope = prevScope; api.render(); } })) return true;
      if (window.confirm && !window.confirm("Remove your hospital's antibiogram from this device?")) return true; gone(); return true;
    }
    return false;
  }
  function runImport(api) {
    var root = api.root, name = (root.querySelector("#v2Name") || {}).value || "", per = readPeriod(root), period = per.text;
    var hapErr = function () { try { window.SMD_HAPTICS && SMD_HAPTICS.error(); } catch (e0) {} };
    if (per.err) { hapErr(); st.imp = { name: name, period: period, res: { rows: [], errors: [per.err], warnings: [] } }; api.render(); return; }
    var file = root.querySelector("#v2File"), paste = (root.querySelector("#v2Paste") || {}).value || "";
    var go = function (text) {
      var res = st.impMode === "summary" ? R().importSummaryCsv(text, { measure: st.impMeasure }) : R().importIsolateCsv(text);
      if (res && res.errors && res.errors.length) hapErr();
      st.imp = { name: name.trim(), period: period.trim(), res: res, text: text }; api.render();
    };
    if (file && file.files && file.files[0]) {
      var f = file.files[0];
      if (f.size > 20 * 1024 * 1024) { hapErr(); st.imp = { name: name, period: period, res: { rows: [], errors: ["The file is larger than 20 MB."], warnings: [] } }; api.render(); return; }
      var fr = new FileReader(); fr.onload = function () { go(String(fr.result || "")); }; fr.onerror = function () { hapErr(); st.imp = { name: name, period: period, res: { rows: [], errors: ["The file could not be read."], warnings: [] } }; api.render(); }; fr.readAsText(f);
    } else if (paste.trim()) go(paste);
    else { hapErr(); st.imp = { name: name, period: period, res: { rows: [], errors: ["Choose a CSV file or paste the table first."], warnings: [] } }; api.render(); }
  }
  // Re-read the text already checked, with the other measure (no need to choose the file again).
  function rerunImport(api) {
    var i = st.imp; if (!i || !i.text) { runImport(api); return; }
    st.imp = { name: i.name, period: i.period, text: i.text, res: R().importSummaryCsv(i.text, { measure: st.impMeasure }) }; api.render();
  }
  function change(e, api) {
    var id = e.target && e.target.id;
    if (id === "v2Scope") { st.scope = e.target.value; st.spec = null; st.drugA = ""; st.drugB = ""; persist(); syncProfile(); api.render(); return true; }
    if (id === "v2DrugA") { st.drugA = e.target.value; api.render(); return true; }
    if (id === "v2DrugB") { st.drugB = e.target.value; api.render(); return true; }
    if (id === "v2Cons") { st.cons = !!e.target.checked; api.render(); return true; }
    if (id === "v2NoRes") { st.noReserve = !!e.target.checked; persist(); api.render(); return true; }
    return false;
  }
  function input(e, api) {
    var id = e.target && e.target.id;
    if (id === "v2Q") {
      st.q = e.target.value;
      var out = api.root.querySelector("#v2ResOut");
      if (out && S() && R() && S().loaded()) { out.innerHTML = resistanceBodyHtml(S().table(st.scope, st.spec, st.set)); return true; }
      var pos = e.target.selectionStart; api.render(); var el = api.root.querySelector("#v2Q"); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (x) {} } return true;
    }
    if (id === "v2SrcQ") {
      st.srcQ = e.target.value;
      var so = api.root.querySelector("#v2SrcOut");
      if (so && S() && S().loaded()) {
        var D = S().data(), reg = D.register || [], integ = D.sources.filter(function (s) { return !s.local; }), nInt = reg.filter(function (x) { return !x.integrated; });
        so.innerHTML = sourcesListHtml(integ, nInt, (st.srcQ || "").toLowerCase());
        return true;
      }
      var p2 = e.target.selectionStart; api.render(); var e2 = api.root.querySelector("#v2SrcQ"); if (e2) { e2.focus(); try { e2.setSelectionRange(p2, p2); } catch (x) {} } return true;
    }
    return false;
  }
  // Keep the app-wide profile (reasoning, stewardship console) in step with the chosen source.
  function syncProfile() {
    try {
      if (!(window.HOSPITAL && window.HOSPITAL.profileForScope && window.HOSPITAL.setProfile)) return;
      var pid = window.HOSPITAL.profileForScope(st.scope); if (pid) window.HOSPITAL.setProfile(pid);
    } catch (e) {}
  }
  function render(tab, rerender) {
    if (tab === "resistance") return resistance(rerender);
    if (tab === "sources") return sources();
    if (tab === "mine") return mine();
    return "";
  }

  var css = [
    ".v2{display:flex;flex-direction:column;gap:12px;padding-bottom:28px}",
    ".v2-per{display:flex;flex-direction:column;gap:8px;margin-top:4px}.v2-per-r{display:flex;align-items:center;gap:8px}.v2-per-k{flex:0 0 40px;font:600 13px var(--f);color:var(--mut)}.v2-per-r .v2-sel{flex:1 1 0}",
    // SMD-13: nothing on these screens may push the page sideways (a long drug pair in the pickers
    // widened the row on iOS and shifted the exports and the footer past the left edge).
    ".v2{min-width:0;max-width:100%;overflow-x:clip}.v2>*{min-width:0;max-width:100%;box-sizing:border-box}.v2-wrow>*,.v2-wl{min-width:0}.v2-foot,.v2-foot p,.v2-wis p{overflow-wrap:anywhere}.v2-acts{max-width:100%}",
    ".v2-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.v2-lab{font:800 11px var(--f);text-transform:uppercase;letter-spacing:.05em;color:var(--mut);display:block;margin-top:6px}",
    ".v2-sel{flex:1;min-width:0;max-width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;font:700 14px var(--f);background:var(--panel);color:var(--ink)}",
    ".v2-chips{display:flex;gap:6px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:2px}.v2-chip{flex:0 0 auto;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:999px;padding:8px 12px;font:700 13px var(--f);min-height:36px}",
    ".v2-chip.on{background:var(--tl);border-color:var(--tl);color:#fff}.v2-chip2.on{background:var(--ink);border-color:var(--ink);color:var(--bg)}",
    ".v2-tools{display:flex;gap:8px;flex-wrap:wrap}.v2-q,.v2-in{flex:1;min-width:180px;border:1px solid var(--line);border-radius:10px;padding:10px;font:500 14px var(--f);background:var(--panel);color:var(--ink);width:100%;box-sizing:border-box}",
    ".v2-seg{display:inline-flex;border:1px solid var(--line);border-radius:10px;overflow:hidden}.v2-seg button{border:0;background:var(--panel);color:var(--ink);padding:8px 12px;font:700 12.5px var(--f);min-height:36px}.v2-seg button.on{background:var(--tl);color:#fff}",
    ".v2-meta{font:500 12.5px/1.5 var(--f);color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px}.v2-mut{color:var(--mut);font:500 12px/1.45 var(--f)}",
    ".v2-link{border:0;background:none;color:var(--tl);font:700 12.5px var(--f);padding:4px 0;text-decoration:underline;cursor:pointer}",
    ".v2-ph{display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:4px}.v2-phc{flex:0 0 150px;border-radius:12px;padding:10px;border:1px solid var(--line);background:var(--panel)}",
    ".v2-phc.hi{border-color:#b91c1c}.v2-phc.mid{border-color:#d97706}.v2-phc.lo{border-color:#15803d}.v2-php{font:800 20px var(--f);color:var(--ink)}.v2-phc.hi .v2-php{color:#b91c1c}.v2-phc.mid .v2-php{color:#b45309}.v2-phc.lo .v2-php{color:#15803d}",
    "body.dark .v2-phc.hi .v2-php{color:#f87171}body.dark .v2-phc.mid .v2-php{color:#fbbf24}body.dark .v2-phc.lo .v2-php{color:#4ade80}",
    ".v2-phl{font:700 12px/1.3 var(--f);color:var(--ink)}.v2-phn{font:500 11px/1.3 var(--f);color:var(--mut);margin-top:3px}",
    ".v2-tw{overflow:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:12px;background:var(--panel);max-height:70vh}",
    ".v2-t{border-collapse:separate;border-spacing:0;font:600 12.5px var(--f);color:var(--ink)}.v2-t th,.v2-t td{border-bottom:1px solid var(--line);padding:0}",
    ".v2-t thead th{position:sticky;top:0;background:var(--panel);z-index:2}.v2-oh,.v2-o{position:sticky;left:0;background:var(--panel);z-index:3;text-align:left;min-width:128px;max-width:150px}",
    ".v2-t thead .v2-oh{z-index:4}.v2-o button{border:0;background:none;color:var(--ink);font:700 12.5px var(--f);text-align:left;padding:8px;cursor:pointer;width:100%}",
    ".v2-nh,.v2-n{font:600 11px var(--f);color:var(--mut);padding:6px!important;white-space:nowrap;text-align:right}",
    ".v2-dh{vertical-align:bottom;height:112px;min-width:40px}.v2-dh button{border:0;background:none;color:var(--ink);font:700 11.5px var(--f);writing-mode:vertical-rl;transform:rotate(180deg);padding:6px 4px;cursor:pointer;white-space:nowrap}",
    ".v2-c{text-align:center;min-width:40px;height:38px;font:800 12.5px var(--f);border-left:1px solid var(--line)}",
    ".v2-cb{display:block;width:100%;min-width:40px;height:38px;border:0;margin:0;padding:0 4px;background:transparent;color:inherit;font:inherit;font-style:inherit;text-decoration:inherit;cursor:pointer}",
    ".v2-cb:focus-visible{outline:2px solid var(--ink);outline-offset:-3px;border-radius:4px}.v2-na .v2-cb{cursor:default}",
    ".v2-c.b5{background:#15803d;color:#fff}.v2-c.b4{background:#65a30d;color:#fff}.v2-c.b3{background:#fde68a;color:#422006}.v2-c.b2{background:#fb923c;color:#1c0a00}.v2-c.b1{background:#b91c1c;color:#fff}",
    ".v2-c.v2-low{background:repeating-linear-gradient(45deg,var(--panel),var(--panel) 4px,var(--line) 4px,var(--line) 5px);color:var(--mut);font-style:italic}",
    ".v2-c.v2-cau{background:repeating-linear-gradient(135deg,var(--panel),var(--panel) 5px,var(--line) 5px,var(--line) 6px);color:var(--ink);text-decoration:underline dotted}.v2-c.v2-ir{color:var(--mut);font:800 10.5px var(--f)}.v2-c.v2-x{color:#b91c1c}",
    ".v2-lowrow .v2-o button{color:var(--mut)}.v2-der{display:inline-block;margin:0 8px 6px;font:700 10px var(--f);color:var(--mut);border:1px solid var(--line);border-radius:6px;padding:1px 5px}",
    ".v2-aw{display:inline-block;font:800 9.5px var(--f);border-radius:5px;padding:1px 4px;margin:2px;color:#fff}.v2-awA{background:#15803d}.v2-awW{background:#b45309}.v2-awR{background:#7c3aed}",
    ".v2-legend{display:flex;flex-direction:column;gap:6px;font:600 11.5px var(--f);color:var(--ink)}.v2-lg-row{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center}.v2-lg-t{color:var(--mut)}",
    ".v2-lg-keys{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 14px;color:var(--mut)}.v2-lg-keys b{color:var(--ink)}.v2-sw{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;margin-right:4px}",
    ".v2-mt{font:700 14px/1.35 var(--f);color:var(--ink)}.v2-ms{font:500 12px/1.4 var(--f);color:var(--mut);margin-top:2px}.v2-mn{margin-top:8px}.v2-mn2{margin-top:4px}.v2-ma{display:flex;flex-wrap:wrap;gap:2px 12px;align-items:baseline;margin-top:6px}",
    ".v2-acts{display:flex;flex-wrap:wrap;gap:0}.v2-subnav{display:flex;align-items:center}.v2-back{border:0;background:none;color:var(--tl);font:700 14px var(--f);padding:4px 0;cursor:pointer}.v2-h2{margin:0;font:800 20px var(--f);color:var(--ink)}",
    ".v2-stats{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:10px;overflow:hidden;margin:10px 0}.v2-stats>div{background:var(--panel);padding:10px 12px}",
    ".v2-stats b{display:block;font:800 18px var(--f);color:var(--ink);font-variant-numeric:tabular-nums}.v2-stats span{font:500 11.5px/1.3 var(--f);color:var(--mut)}",
    ".v2-reasons{list-style:none;margin:6px 0 0;padding:0}.v2-reasons li{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid var(--line);font:500 12.5px/1.4 var(--f);color:var(--ink)}.v2-reasons b{flex:none;color:var(--mut);font-variant-numeric:tabular-nums}",
    ".v2-sw.b5{background:#15803d}.v2-sw.b4{background:#65a30d}.v2-sw.b3{background:#fde68a}.v2-sw.b2{background:#fb923c}.v2-sw.b1{background:#b91c1c}",
    ".v2-wis,.v2-card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px}.v2-wis h3,.v2-card h3{margin:0 0 6px;font:800 15px var(--f);color:var(--ink)}",
    ".v2-card p{font:500 13px/1.5 var(--f);color:var(--ink);margin:6px 0}.v2-wrow{display:grid;grid-template-columns:1fr;gap:8px;margin-top:8px}.v2-wl{display:flex;flex-direction:column;gap:4px;font:600 12px var(--f);color:var(--mut)}.v2-wl .v2-sel{width:100%;box-sizing:border-box}",
    ".v2-chk{display:flex;gap:8px;align-items:center;font:600 12.5px var(--f);color:var(--ink);margin-top:8px}",
    ".v2-wres{margin-top:10px;font:500 13px/1.5 var(--f);color:var(--ink)}.v2-wbig{font:800 26px var(--f);color:var(--tl)}",
    ".v2-wtab{width:100%;border-collapse:collapse;margin-top:8px;font:500 12.5px var(--f);font-variant-numeric:tabular-nums}.v2-wtab th{font:600 11.5px var(--f);color:var(--mut);text-align:left;padding:6px 0;border-bottom:1px solid var(--line)}",
    ".v2-wtab td{padding:6px 0;border-bottom:1px solid var(--line);color:var(--ink)}.v2-wtab th+th,.v2-wtab td+td{text-align:right;padding-left:12px;white-space:nowrap}",
    ".v2-rank{margin-top:14px}.v2-rankh{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;font:600 13px var(--f);color:var(--ink)}",
    ".v2-rk{list-style:none;margin:8px 0;padding:0}.v2-rk li{display:grid;grid-template-columns:22px 1fr auto;gap:0 8px;align-items:baseline;padding:8px 0;border-top:1px solid var(--line)}",
    ".v2-rk-n{font:600 12px var(--f);color:var(--mut);font-variant-numeric:tabular-nums}.v2-rk-d button{border:0;background:none;color:var(--tl);font:600 13.5px var(--f);padding:0;cursor:pointer;text-align:left}",
    ".v2-rk-k{display:block;font:500 11.5px var(--f);color:var(--mut);margin-top:2px}.v2-rk-v{font:700 14px var(--f);color:var(--ink);font-variant-numeric:tabular-nums;text-align:right}",
    ".v2-btn{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:10px;padding:10px 14px;font:700 13px var(--f);margin:6px 6px 0 0;min-height:40px;cursor:pointer}.v2-pri{background:var(--tl);border-color:var(--tl);color:#fff}.v2-danger{color:#b91c1c;border-color:#b91c1c}",
    ".v2-foot p{margin-top:10px}.v2-empty{padding:30px 16px;text-align:center;font:600 14px var(--f);color:var(--mut)}.v2-spin{width:26px;height:26px;border:3px solid var(--line);border-top-color:var(--tl);border-radius:50%;margin:0 auto 10px;animation:v2s 1s linear infinite}",
    "@keyframes v2s{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.v2-spin{animation:none}}",
    ".v2-gh{font:800 13px var(--f);text-transform:uppercase;letter-spacing:.04em;color:var(--mut);margin:14px 0 4px}.v2-src{list-style:none;margin:0;padding:0}.v2-src li{border-bottom:1px solid var(--line)}",
    ".v2-src button,.v2-src li>div{border:0;background:none;width:100%;text-align:left;padding:10px 4px;font:600 13.5px/1.4 var(--f);color:var(--ink);cursor:pointer}.v2-kind{font:700 10px var(--f);border:1px solid var(--line);border-radius:6px;padding:1px 5px;color:var(--mut);text-transform:uppercase}",
    "#abgV2Sheet{position:fixed;inset:0;z-index:960;background:rgba(15,23,42,.45);display:none;align-items:flex-end;justify-content:center}#abgV2Sheet.on{display:flex}",
    ".v2-sh{background:var(--panel);color:var(--ink);width:100%;max-width:640px;max-height:88vh;overflow:auto;border-radius:18px 18px 0 0;padding:16px 16px calc(20px + env(safe-area-inset-bottom));font:500 13.5px/1.5 var(--f)}",
    ".v2-shh{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;font:800 16px/1.3 var(--f)}.v2-x{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:9px;padding:7px 11px;font:700 12.5px var(--f);cursor:pointer}",
    ".v2-big{display:inline-block;margin:10px 0 4px;padding:6px 12px;border-radius:10px;font:800 20px var(--f)}.v2-big.b5{background:#15803d;color:#fff}.v2-big.b4{background:#65a30d;color:#fff}.v2-big.b3{background:#fde68a;color:#422006}.v2-big.b2{background:#fb923c;color:#1c0a00}.v2-big.b1{background:#b91c1c;color:#fff}",
    ".v2-note{margin:10px 0;padding:10px 12px;border-radius:10px;background:rgba(217,119,6,.12);border:1px solid rgba(217,119,6,.4);font:600 12.5px/1.5 var(--f);color:var(--ink)}",
    ".v2-sh h4{margin:14px 0 6px;font:800 12px var(--f);text-transform:uppercase;letter-spacing:.05em;color:var(--mut)}.v2-parts{list-style:none;padding:0;margin:0}.v2-parts li{padding:8px 0;border-bottom:1px solid var(--line)}",
    ".v2-parts li.v2-dim{opacity:.62}.v2-pl{font:600 13px var(--f)}.v2-bar2{display:flex;align-items:center;gap:8px;margin-top:5px}",
    ".v2-trk{position:relative;flex:1;height:8px;background:var(--line);border-radius:4px;overflow:hidden}.v2-trk i{position:absolute;left:0;top:0;bottom:0;background:var(--tl)}",
    ".v2-trk i.b5{background:#15803d}.v2-trk i.b4{background:#65a30d}.v2-trk i.b3{background:#eab308}.v2-trk i.b2{background:#fb923c}.v2-trk i.b1{background:#b91c1c}",
    ".v2-bv{flex:none;min-width:46px;text-align:right;font:700 12.5px var(--f);color:var(--ink);font-variant-numeric:tabular-nums}.v2-spark{width:220px;height:60px;color:var(--tl);margin-top:6px}.v2-spark circle{fill:currentColor}.v2-spark text{fill:var(--ink)}",
    "@media (min-width:760px){.v2-sh{border-radius:18px;margin-bottom:6vh}#abgV2Sheet{align-items:center}}",
    // Phones: a narrower organism column leaves room for more drug columns (names wrap to two lines).
    "@media (max-width:480px){.v2-oh,.v2-o{min-width:96px;max-width:108px}.v2-o button{font-size:12px;padding:7px 6px;white-space:normal;line-height:1.25}.v2-dh{min-width:36px}}",
    ".v2-more{margin-top:14px;border-top:1px solid var(--line);padding-top:10px}.v2-more>summary{cursor:pointer;font:700 13px var(--f);color:var(--ink);padding:6px 0;list-style-position:inside}.v2-det p{margin:6px 0;color:var(--ink)}"
  ].join("") + [
    /* ---- Redesign (flag smd_abg_pro): one quiet theme. Tokens come from the shell (antibiogram.js):
       --ink2 secondary text, --track control track, --h1b..--h5f the tinted heat scale. Numbers stay
       printed in every cell; colour is the second channel, never the only one. */
    ".abg-pro .v2{gap:14px}",
    ".abg-pro .v2-bar{gap:10px}.abg-pro .v2-lab{font:600 12px var(--f);text-transform:none;letter-spacing:0;color:var(--mut);margin-top:12px}.abg-pro .v2-bar .v2-lab{margin-top:0}",
    ".abg-pro .v2-sel,.abg-pro .v2-q,.abg-pro .v2-in{border-radius:8px;min-height:40px;padding:9px 11px;font:500 14px var(--f)}.abg-pro .v2-sel{font-weight:600}",
    ".abg-pro .v2-sel:focus,.abg-pro .v2-q:focus,.abg-pro .v2-in:focus{outline:none;border-color:color-mix(in srgb,var(--ink) 32%,var(--line));box-shadow:none}",
    ".abg-pro .v2-chips{gap:6px;scrollbar-width:none;padding-bottom:0}.abg-pro .v2-chips::-webkit-scrollbar{display:none}",
    ".abg-pro .v2-chip{border-radius:8px;min-height:32px;padding:5px 11px;font:600 12.5px var(--f);color:var(--ink2);background:var(--panel);border:1px solid var(--line)}",
    ".abg-pro .v2-chip.on,.abg-pro .v2-chip2.on{background:var(--tls);border-color:color-mix(in srgb,var(--tl) 42%,transparent);color:var(--tl)}",
    ".abg-pro .v2-tools{gap:10px}.abg-pro .v2-seg{border:0;background:var(--track);padding:2px;border-radius:9px;gap:2px}",
    ".abg-pro .v2-seg button{background:transparent;border-radius:7px;min-height:30px;padding:5px 12px;font:600 12.5px var(--f);color:var(--ink2)}",
    ".abg-pro .v2-seg button.on{background:var(--panel);color:var(--ink);box-shadow:0 1px 2px rgba(15,23,42,.1)}",
    ".abg-pro .v2-meta,.abg-pro .v2-wis,.abg-pro .v2-card{border-radius:10px;padding:14px;box-shadow:none}.abg-pro .v2-meta{font:500 12.5px/1.5 var(--f)}",
    // iPad and wider: form fields keep a readable width instead of stretching across a 1,300 px screen, so the period
    // pickers and the Check button sit together under the label they belong to (owner 2026-10-16, iPad pass).
    "@media (min-width:760px){.abg-pro .v2-card>.v2-in,.abg-pro .v2-card>textarea.v2-in,.abg-pro .v2-card .v2-per{max-width:640px}.abg-pro .v2-card>textarea.v2-in{display:block;width:100%;box-sizing:border-box}.abg-pro .v2-card>.v2-pri{margin-top:12px}.abg-pro .v2-card>p,.abg-pro .v2-card>.v2-mut{max-width:78ch}}",
    ".abg-pro .v2-mt{font:600 14.5px/1.35 var(--f)}.abg-pro .v2-mn{padding-top:8px;border-top:1px solid var(--line)}",
    ".abg-pro .v2-mut{color:var(--mut)}.abg-pro .v2-link{font:600 12.5px var(--f);text-decoration:none;color:var(--tl);padding:4px 0}",
    ".abg-pro .v2-ph{gap:8px;scrollbar-width:none}.abg-pro .v2-ph::-webkit-scrollbar{display:none}",
    ".abg-pro .v2-phc{flex:0 0 156px;border-radius:10px;border:1px solid var(--line);padding:10px 12px}",
    ".v2-phc.tap{cursor:pointer;-webkit-user-select:none;user-select:none}.v2-phc.tap:active{transform:scale(.98)}.v2-phc.tap:focus-visible{outline:2px solid var(--ink);outline-offset:2px}",
    ".abg-pro .v2-php::before{content:'';display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--sev,var(--mut));margin-right:7px;vertical-align:.18em}",
    ".abg-pro .v2-phc.hi{--sev:#c24141}.abg-pro .v2-phc.mid{--sev:#cf8a1f}.abg-pro .v2-phc.lo{--sev:#2f8f5b}",
    ".abg-pro .v2-phc .v2-php,body.dark .abg-pro .v2-phc .v2-php{color:var(--ink);font:700 20px var(--f);font-variant-numeric:tabular-nums}",
    ".abg-pro .v2-phl{font:600 12px/1.35 var(--f);margin-top:2px}.abg-pro .v2-phn{font:500 11px/1.35 var(--f);color:var(--mut)}",
    ".abg-pro .v2-tw{border-radius:10px}.abg-pro .v2-t{font:600 12.5px var(--f);font-variant-numeric:tabular-nums}",
    ".abg-pro .v2-oh,.abg-pro .v2-nh{font:600 11.5px var(--f);color:var(--mut);vertical-align:bottom;padding:8px!important}",
    ".abg-pro .v2-o button{font:600 12.5px var(--f)}.abg-pro .v2-dh button{font:600 11px var(--f);color:var(--ink2)}",
    ".abg-pro .v2-c{font:600 12.5px var(--f)}.abg-pro .v2-c.v2-ir{font:600 10.5px var(--f)}",
    ".abg-pro .v2-c.b5,.abg-pro .v2-sw.b5,.abg-pro .v2-big.b5{background:var(--h5b);color:var(--h5f)}.abg-pro .v2-c.b4,.abg-pro .v2-sw.b4,.abg-pro .v2-big.b4{background:var(--h4b);color:var(--h4f)}",
    ".abg-pro .v2-c.b3,.abg-pro .v2-sw.b3,.abg-pro .v2-big.b3{background:var(--h3b);color:var(--h3f)}.abg-pro .v2-c.b2,.abg-pro .v2-sw.b2,.abg-pro .v2-big.b2{background:var(--h2b);color:var(--h2f)}",
    ".abg-pro .v2-c.b1,.abg-pro .v2-sw.b1,.abg-pro .v2-big.b1{background:var(--h1b);color:var(--h1f)}",
    ".abg-pro .v2-sw{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ink) 10%,transparent)}",
    ".abg-pro .v2-trk{height:6px;background:var(--track)}.abg-pro .v2-trk i.b5{background:var(--h5s)}.abg-pro .v2-trk i.b4{background:var(--h4s)}.abg-pro .v2-trk i.b3{background:var(--h3s)}.abg-pro .v2-trk i.b2{background:var(--h2s)}.abg-pro .v2-trk i.b1{background:var(--h1s)}",
    ".abg-pro .v2-der{border:0;background:var(--track);color:var(--mut);border-radius:4px;font:600 10px var(--f);padding:1px 5px;margin:0 6px 6px}",
    ".abg-pro .v2-aw{border-radius:4px;font:700 9.5px/1.35 var(--f);padding:0 4px;margin:2px}",
    ".abg-pro .v2-awA{background:#e2f1e7;color:#1a6a3e}.abg-pro .v2-awW{background:#fbeed6;color:#865208}.abg-pro .v2-awR{background:#eee6fb;color:#5a35a3}",
    "body.dark .abg-pro .v2-awA{background:#0f2a1b;color:#80d6a1}body.dark .abg-pro .v2-awW{background:#2e2309;color:#f0c160}body.dark .abg-pro .v2-awR{background:#231a3a;color:#c4a9f5}",
    ".abg-pro .v2-legend{font:500 11.5px var(--f);color:var(--mut)}.abg-pro .v2-lg-row{color:var(--ink2)}",
    ".abg-pro .v2-wis h3,.abg-pro .v2-card h3{font:600 15px var(--f);margin:0 0 4px}.abg-pro .v2-card p{font:500 13px/1.5 var(--f)}",
    ".abg-pro .v2-wbig{font:700 26px var(--f);color:var(--ink);font-variant-numeric:tabular-nums}",
    ".abg-pro .v2-rankh{font:600 13px var(--f)}.abg-pro .v2-chk{font:500 12.5px var(--f);color:var(--ink2)}",
    ".abg-pro input[type=checkbox]{accent-color:var(--tl);width:16px;height:16px;margin:0}",
    ".abg-pro .v2-btn{border-radius:8px;min-height:38px;padding:8px 14px;font:600 13px var(--f);color:var(--ink);background:var(--panel);border:1px solid var(--line)}",
    ".abg-pro .v2-btn:active{background:var(--track)}.abg-pro .v2-pri{background:var(--tl);border-color:var(--tl);color:#fff}.abg-pro .v2-danger{color:var(--red,#ab1c2c);border-color:var(--red-line,#efa9b1)}",
    ".abg-pro .v2-acts{gap:8px}.abg-pro .v2-acts .v2-btn{margin:0}.abg-pro .v2-foot{padding-top:2px}.abg-pro .v2-foot p{font:500 11.5px/1.5 var(--f);margin-top:12px}",
    ".abg-pro .v2-note{background:var(--yellow-bg,#fdf2de);border:1px solid var(--yellow-line,#f0d49b);border-radius:8px;font:500 12.5px/1.5 var(--f);color:var(--ink)}",
    ".abg-pro .v2-subnav{margin-bottom:-6px}.abg-pro .v2-h2{font:700 22px/1.2 var(--f);letter-spacing:-.01em}",
    ".abg-pro .v2-stats{border-radius:8px}.abg-pro .v2-stats b{font:700 18px var(--f)}.abg-pro .v2-stats span{display:block;margin-top:2px;line-height:1.35}",
    ".abg-pro .v2-more>summary{font:600 13px var(--f);color:var(--ink);list-style:none;position:relative;padding:8px 0 8px 18px}.abg-pro .v2-more>summary::-webkit-details-marker{display:none}",
    ".abg-pro .v2-more>summary::before{content:'';position:absolute;left:2px;top:50%;width:6px;height:6px;border-right:1.5px solid var(--mut);border-bottom:1.5px solid var(--mut);transform:translateY(-70%) rotate(-45deg);transition:transform .15s}",
    ".abg-pro .v2-more[open]>summary::before{transform:translateY(-70%) rotate(45deg)}",
    ".abg-pro .v2-gh{font:600 12px var(--f);text-transform:none;letter-spacing:0;color:var(--mut);margin:18px 0 6px}",
    ".abg-pro .v2-src{background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden}.abg-pro .v2-src li:last-child{border-bottom:0}",
    ".abg-pro .v2-src button,.abg-pro .v2-src li>div{position:relative;padding:11px 30px 11px 12px;font:600 13.5px/1.4 var(--f)}",
    ".abg-pro .v2-src button::after{content:'';position:absolute;right:14px;top:50%;width:7px;height:7px;border-top:1.5px solid var(--mut);border-right:1.5px solid var(--mut);transform:translateY(-50%) rotate(45deg)}",
    ".abg-pro .v2-src button:active{background:var(--track)}.abg-pro .v2-kind{border:0;background:var(--track);border-radius:4px;font:600 10px var(--f);text-transform:none;padding:1px 5px;margin-left:2px}",
    ".abg-pro #v2File{font:500 13px var(--f);color:var(--mut);margin-top:4px;max-width:100%}",
    ".abg-pro #v2File::file-selector-button{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:8px;padding:8px 12px;font:600 13px var(--f);margin-right:10px;cursor:pointer}",
    ".abg-pro #v2File::-webkit-file-upload-button{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:8px;padding:8px 12px;font:600 13px var(--f);margin-right:10px;cursor:pointer}",
    ".abg-pro textarea.v2-in{min-height:96px;font:500 13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace}",
    ".abg-pro #abgV2Sheet{background:rgba(15,23,42,.36)}",
    ".abg-pro .v2-sh{border-radius:16px 16px 0 0;padding:16px 16px calc(22px + env(safe-area-inset-bottom));box-shadow:0 -10px 30px rgba(15,23,42,.16);font:500 13.5px/1.5 var(--f)}",
    ".abg-pro .v2-shh{font:600 17px/1.3 var(--f);align-items:center}.abg-pro .v2-x{border:0;background:var(--track);border-radius:8px;padding:7px 12px;font:600 13px var(--f);color:var(--ink)}",
    ".abg-pro .v2-sh h4{font:600 12px var(--f);text-transform:none;letter-spacing:0;color:var(--mut);margin:18px 0 6px}",
    ".abg-pro .v2-big{border-radius:8px;padding:6px 12px;font:700 20px var(--f);font-variant-numeric:tabular-nums}",
    ".abg-pro .v2-parts li{padding:10px 0}.abg-pro .v2-sh .v2-btn{margin:10px 8px 0 0}",
    "@media (min-width:760px){.abg-pro .v2-sh{border-radius:16px}}"
  ].join("");

  window.ABG_V2 = { on: on, render: render, click: click, change: change, input: input, css: css, state: st,
    // Redesign: three tabs; Sources opens from the action row under the table.
    tabs: function () { return !on() ? null : pro() ? [["resistance", "Resistance"], ["mine", "My hospital"]] : [["resistance", "Resistance rates"], ["sources", "References"], ["mine", "My hospital"]]; },
    pro: pro,
    _cellSheet: cellSheet, _pdfHtml: pdfHtml, _parsePeriod: parsePeriod, _fmtPeriod: fmtPeriod };
})();
