/* StewardMD - Antibiogram store (data layer for the Antibiogram screen, the Stewardship
 * console, syndrome reasoning and the hospital's own imported antibiogram).
 * ===========================================================================================
 * Loads kb/antibiogram/antibiogram.json (built by scripts/build-antibiogram.mjs from one file
 * per source; every cell carries the action antibiogram-rules.js gave it) and answers:
 *   scopes()                      what can be viewed: India pooled, regions, networks, each
 *                                 institution (latest edition), the hospital's own import
 *   table(scope, spec, set)       organism x drug matrix for a scope and stratum
 *   cell(scope, spec, set, org, pheno, drug)   one value with every contributing source
 *   phenotypes(scope, spec, set)  MRSA, 3rd-gen cephalosporin and carbapenem resistance, VRE
 *   wisca(scope, spec, set, regimen, opts)     estimated syndromic coverage of a regimen
 *   rank(scope, spec, set, opts)  single agents ranked by estimated coverage
 *   trend(inst, spec, set, org, pheno, drug)   the same cell across an institution's editions
 *   susceptibility(org, drug, ctx) the figure reasoning and the console show for a profile
 *   legacyAbg(scope, spec, set)   the {source, note, org:{name:{n, specimen, d}}} shape the
 *                                 older consumers read
 *   local*                        the hospital's own antibiogram, device-local only
 * Pooled figures are isolate-weighted means of the latest edition per institution, using only
 * cells that passed every check and rows with at least 30 isolates (CLSI M39). Network
 * reports are kept out of institution pools so the same isolates are not counted twice.
 * ======================================================================================== */
(function () {
  "use strict";
  var ABG_V = "60ccb9231aac";
  var R = window.ABG_RULES;
  var ACT = { k: "keep", i: "intrinsic", h: "hide", x: "suppress", c: "caution" };
  var LOCAL_KEY = "smd_abg_local";
  var B = null, loading = null, subs = [];
  // Tables are recomputed from rows; reasoning asks for many cells at once, so results are
  // memoised per scope and stratum and dropped whenever the data changes.
  var memo = {};
  function clearMemo() { memo = {}; }

  /* ---------------------------------------------------------------- load --- */
  function expand(b) {
    var x = expandBegin(b);
    for (var i = 0; i < b.rows.length; i++) x.rows.push(x.rowOf(b.rows[i]));
    return expandEnd(b, x);
  }
  // FASTUP: the same expansion, rows in ~8 ms slices so the 6,000-row bundle never freezes the screen in one
  // task (about 300-480 ms on a phone). Output is identical to expand(); test/antibiogram-store-async.test.mjs.
  function expandAsync(b, done) {
    var x = expandBegin(b), i = 0, n = b.rows.length;
    (function step() {
      var t0 = Date.now();
      try { while (i < n) { x.rows.push(x.rowOf(b.rows[i++])); if (Date.now() - t0 >= 8) break; } }
      catch (e) { done(e); return; }
      if (i < n) { setTimeout(step, 0); return; }
      var out; try { out = expandEnd(b, x); } catch (e2) { done(e2); return; }
      done(null, out);
    })();
  }
  function fastupOn() {
    var rd = function (q, k) {
      try { var m = (location.search.match(new RegExp("[?&]" + q + "=([^&]+)")) || [])[1]; if (m === "1" || m === "0") return m; } catch (e) {}
      try { var v = localStorage.getItem(k); if (v === "1" || v === "0") return v; } catch (e2) {}
      return null;
    };
    var own = rd("fastupabg", "smd_fastup_abg"); if (own) return own === "1";
    return rd("fastup", "smd_fastup") !== "0";   // DEFAULT ON (owner 2026-12-06)
  }
  function expandBegin(b) {
    var why = b.why || [];
    // ord: the data period's end as a number (2024.92 = December 2024), so half-yearly editions
    // order correctly; edLabel names an edition ("2024", or "2024 H1" when the year has several).
    var srcs = b.sources.map(function (s, i) { s.i = i; var e = String(s.end || (s.year + "-12")); s.ord = +e.slice(0, 4) + (+e.slice(5, 7) - 1) / 12; return s; });
    var perYear = {};
    srcs.forEach(function (s) { var k = s.inst + "|" + s.year; perYear[k] = (perYear[k] || 0) + 1; });
    srcs.forEach(function (s) { s.edLabel = String(s.year) + (perYear[s.inst + "|" + s.year] > 1 ? (+String(s.end).slice(5, 7) <= 6 ? " H1" : " H2") : ""); });
    // Latest edition per institution and per network (older editions stay reachable by "src:<id>").
    var latest = {};
    srcs.forEach(function (s) { if (!latest[s.inst] || s.ord > latest[s.inst].ord) latest[s.inst] = s; });
    srcs.forEach(function (s) { s.latest = latest[s.inst] === s; });
    // Row extras may be indices into the bundle's string table (schema 3).
    var strs = b.strs || [], str = function (v) { return v == null ? null : typeof v === "number" ? (strs[v] == null ? null : strs[v]) : v; };
    var rowOf = function (r) {
      var cells = {}, x = r[9] || {}, fromR = x.m === "R";
      Object.keys(r[6]).forEach(function (d) {
        var c = r[6][d];
        cells[d] = typeof c === "number" ? { s: c, act: "keep", nt: null, why: null, fromR: fromR } : { s: c[0], act: ACT[c[1]], nt: c[2] == null ? null : c[2], why: c[3] == null ? null : why[c[3]], fromR: fromR };
      });
      return { src: srcs[r[0]], spec: r[1], set: r[2], org: r[3], pheno: r[4], n: r[5], cells: cells, flags: r[7] || [], derived: !!r[8],
        as: str(x.as), q: x.q || null, trend: x.t || null, notes: x.no ? notesOf(x.no, str) : null, page: x.p || null, how: str(x.d),
        measure: fromR ? "R" : "S", table: str(x.tb), cohort: x.co || null, note: str(x.nn), spAs: str(x.sp), nFrom: x.nf ? "counts" : null };
    };
    return { srcs: srcs, rows: [], rowOf: rowOf };
  }
  function expandEnd(b, x) {
    var srcs = x.srcs;
    var counts = (b.counts || []).map(function (c) { return { src: srcs[c[0]], spec: c[1], set: c[2], org: c[3], n: c[4] }; });
    return { version: b.version, sources: srcs, rows: x.rows, counts: counts, register: b.register || [], census: b.census || null, stats: b.stats || {} };
  }
  function notesOf(no, str) { var o = {}; Object.keys(no).forEach(function (d) { o[d] = str(no[d]); }); return o; }
  /* Per-source detail (full notes, how the report was read, second-reader notes, what was left out),
   * fetched once, the first time a source sheet asks. Resolves to the source's record or null. */
  var DETAIL = null, detailLoading = null;
  function detail(id) {
    if (DETAIL) return Promise.resolve(DETAIL[id] || null);
    if (!detailLoading) {
      if (typeof fetch !== "function") return Promise.resolve(null);
      var detailUrl = "/kb/antibiogram/antibiogram-detail.json?v=" + encodeURIComponent(ABG_V);
      detailLoading = (window.SMD_CONTENT && SMD_CONTENT.fetchJSON
        ? SMD_CONTENT.fetchJSON(detailUrl)
        : fetch(detailUrl).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }))
        .then(function (j) { DETAIL = (j && j.sources) || {}; return DETAIL; })
        .catch(function () { detailLoading = null; return null; });
    }
    return detailLoading.then(function (d) { return d ? (d[id] || null) : null; });
  }
  function load() {
    if (B) return Promise.resolve(B);
    if (loading) return loading;
    if (typeof fetch !== "function") return Promise.reject(new Error("fetch unavailable"));
    var loadUrl = "/kb/antibiogram/antibiogram.json?v=" + encodeURIComponent(ABG_V);
    loading = (window.SMD_CONTENT && SMD_CONTENT.fetchJSON
      ? SMD_CONTENT.fetchJSON(loadUrl)
      : fetch(loadUrl).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }))
      .then(function (b) {
        if (!fastupOn()) return expand(b);
        return new Promise(function (res, rej) { expandAsync(b, function (e, out) { if (e) rej(e); else res(out); }); });
      })
      .then(function (x) { B = x; clearMemo(); addLocal(); fire(); return B; })
      .catch(function (e) { loading = null; throw e; });
    return loading;
  }
  function fire() {
    subs.slice().forEach(function (f) { try { f(B); } catch (e) {} });
    try { document.dispatchEvent(new CustomEvent("smd:abg-ready", { detail: { version: B && B.version } })); } catch (e) {}
  }
  function onReady(f) { if (B) { try { f(B); } catch (e) {} } else subs.push(f); }

  /* --------------------------------------------------------------- local --- */
  function localGet() { try { var t = localStorage.getItem(LOCAL_KEY); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
  function localSave(obj) { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(obj)); } catch (e) { return false; } if (B) addLocal(); fire(); return true; }
  function localClear() { try { localStorage.removeItem(LOCAL_KEY); } catch (e) {} if (B) addLocal(); fire(); }
  function localRows(obj) {
    var src = { id: "LOCAL", kind: "local", inst: "LOCAL", name: obj.name || "My hospital", short: obj.name || "My hospital", region: obj.region || null, year: obj.year || null,
      period: obj.period || null, citation: "Imported on this device on " + (obj.imported || "").slice(0, 10), verification: { status: "local", note: "imported by you; checked with the same rules" },
      latest: true, local: true, method: obj.method || null, stats: obj.stats || null };
    var rows = (obj.rows || []).map(function (r) {
      var v = R.validateRow({ org: r.org, pheno: r.pheno || null, spec: r.spec, set: r.set, n: r.n, s: r.s || {}, nt: r.nt || {} });
      // Imported as % resistant: stored as 100 minus, and each figure says so.
      if (obj.measure === "R") Object.keys(v.cells).forEach(function (d) { v.cells[d].fromR = true; });
      return { src: src, spec: r.spec, set: r.set, org: r.org, pheno: r.pheno || null, n: r.n, cells: v.cells, flags: v.flags, derived: false, as: null, q: null, trend: null, notes: null, page: null, how: null, measure: obj.measure === "R" ? "R" : "S" };
    });
    return { src: src, rows: rows };
  }
  function addLocal() {
    clearMemo();
    if (!B) return;
    B.sources = B.sources.filter(function (s) { return !s.local; });
    B.rows = B.rows.filter(function (r) { return !r.src.local; });
    var obj = localGet(); if (!obj || !obj.rows || !obj.rows.length) return;
    var l = localRows(obj); l.src.i = B.sources.length; B.sources.push(l.src); B.rows = B.rows.concat(l.rows);
  }

  /* -------------------------------------------------------------- scopes --- */
  var REGION_LABEL = { north: "North India", south: "South India", east: "East and North-East India", west: "West and Central India", national: "National" };
  /* Scope ids: "india", "region:north", "src:<ID>", "inst:<INST>" (latest edition), "local". */
  function scopes() {
    if (!B) return [];
    var out = [{ id: "india", label: "India, pooled (" + poolInstitutions(null) + " institutions)", group: "Pooled" }];
    ["north", "south", "east", "west"].forEach(function (r) {
      // A region with fewer than 3 institutions has no pool: its hospitals are listed on their own.
      var nI = poolInstitutions(r);
      if (nI >= POOL_MIN_K && poolHasFigures("region:" + r)) out.push({ id: "region:" + r, label: REGION_LABEL[r] + ", pooled (" + nI + " institutions)", group: "Pooled", region: r });
    });
    B.sources.filter(function (s) { return s.kind === "network" && s.latest; }).sort(function (a, b) { return (a.region === "national" ? 0 : 1) - (b.region === "national" ? 0 : 1) || (a.short < b.short ? -1 : 1); })
      .forEach(function (s) { out.push({ id: "src:" + s.id, label: s.short + " " + (s.edLabel || s.year) + (s.verification.status === "transcribed" ? " (summary, no isolate counts)" : ""), group: "Surveillance networks", src: s }); });
    ["north", "south", "east", "west"].forEach(function (r) {
      B.sources.filter(function (s) { return s.region === r && s.kind !== "network" && s.latest && !s.local; }).sort(function (a, b) { return a.short < b.short ? -1 : 1; })
        .forEach(function (s) { out.push({ id: "inst:" + s.inst, label: s.short + " (" + (s.edLabel || s.year) + (s.kind === "study" ? ", study" : "") + ")", group: REGION_LABEL[r], src: s }); });
    });
    var loc = B.sources.filter(function (s) { return s.local; })[0];
    if (loc) out.push({ id: "local", label: loc.name + " (this device)", group: "My hospital", src: loc });
    return out;
  }
  function scopeLabel(id) { var s = scopes().filter(function (x) { return x.id === id; })[0]; return s ? s.label : id; }
  /* Rows in a scope (all strata). For pooled scopes: latest edition of each institution or study. */
  // Pools take each institution's latest antibiogram only if it is recent (stats.poolFrom: the five
  // most recent data years); older ones stay viewable on their own and in trends.
  function recent(s) { var f = B && B.stats && B.stats.poolFrom; return !f || s.year >= f; }
  // Pools: each institution's own cumulative antibiogram (latest edition, recent enough). Never
  // networks (the same isolates twice), published studies (often one organism, one unit or a
  // resistant subset; each is shown on its own), the device-local import, or a focus report.
  function poolable(s) { return s.kind === "institution" && !s.local && !s.focus && s.latest && recent(s); }
  function scopeRows(scope) {
    if (!B) return [];
    if (scope === "india") return B.rows.filter(function (r) { return poolable(r.src); });
    if (/^region:/.test(scope)) { var rg = scope.slice(7); return B.rows.filter(function (r) { return r.src.region === rg && poolable(r.src); }); }
    if (/^src:/.test(scope)) { var id = scope.slice(4); return B.rows.filter(function (r) { return r.src.id === id; }); }
    if (/^inst:/.test(scope)) { var inst = scope.slice(5); return B.rows.filter(function (r) { return r.src.inst === inst && r.src.latest; }); }
    if (scope === "local") return B.rows.filter(function (r) { return r.src.local; });
    return [];
  }
  function isPooled(scope) { return scope === "india" || /^region:/.test(scope); }
  // A pooled figure (a cell, a phenotype rate, a region) needs this many institutions behind it.
  var POOL_MIN_K = 3;
  // Institutions a pooled scope draws on (distinct inst of poolable sources).
  // Counted by hospital name: a hospital's separate series (SGRH's fungal issues, AIIMS Rishikesh's
  // MICU report) are one institution.
  // Only institutions with at least one usable row (n >= 30 and a figure that passed its checks)
  // count: SKNMC's lists (all unreliable) or a policy without isolate numbers add nothing to a pool.
  function poolInstitutions(region) {
    var seen = {};
    (B ? B.sources : []).forEach(function (s) { if (poolable(s) && s.usable > 0 && (!region || s.region === region)) seen[s.name || s.inst] = 1; });
    return Object.keys(seen).length;
  }
  // A pooled scope is worth offering only if some stratum has a figure from 3 or more institutions.
  function poolHasFigures(scope) {
    var key = "ph|" + scope; if (memo[key] != null) return memo[key];
    var st = strata(scope), ok = false;
    Object.keys(st.specs).some(function (sp) {
      return Object.keys(st.sets).some(function (x) {
        return (ok = table(scope, sp, x).orgs.some(function (o) { return Object.keys(o.cells).some(function (d) { return o.cells[d].act === "keep"; }); }));
      });
    });
    return (memo[key] = ok);
  }
  function strata(scope) {
    var key = "s|" + scope; if (memo[key]) return memo[key];
    var sp = {}, st = {};
    scopeRows(scope).forEach(function (r) { sp[r.spec] = (sp[r.spec] || 0) + 1; st[r.set] = (st[r.set] || 0) + 1; });
    return (memo[key] = { specs: sp, sets: st });
  }

  /* --------------------------------------------------------------- table --- */
  var ORG_ORDER = ["ecoli", "klebsiella", "koxytoca", "kaerogenes", "ecloacae", "enterobacter", "enterobacter_other", "citrobacter", "cfreundii", "ckoseri", "citrobacter_other", "entero_other", "pmirabilis", "proteus", "proteus_other", "ppm", "morganella", "providencia", "pstuartii", "prettgeri", "providencia_other", "serratia",
    "salmonella_typhi", "salmonella_paratyphi", "salmonella_enteric", "salmonella_nts", "shigella", "shigella_sonnei", "shigella_flexneri", "vcholerae", "ecoli_dec", "aeromonas", "paeruginosa", "acinetobacter", "steno", "burkholderia", "bcepacia", "bpseudomallei",
    "hinfluenzae", "mcatarrhalis", "ngonorrhoeae", "nmeningitidis", "saureus", "cons", "sepidermidis", "shaemolyticus", "shominis", "cons_other", "ssaprophyticus", "efaecalis", "efaecium", "enterococcus", "enterococcus_other", "spneumoniae", "strep_bhs", "strep_viridans", "streptococcus", "listeria",
    "candida", "calbicans", "ctropicalis", "cparapsilosis", "cglabrata", "ckrusei", "cauris", "aspergillus", "aflavus", "afumigatus", "aniger"];
  var DRUG_ORDER = ["penicillin", "ampicillin", "amoxicillin", "oxacillin", "cloxacillin", "cefoxitin", "amoxiclav", "ampsulbactam", "piperacillin", "piptazo", "cefazolin", "cephalexin", "cefuroxime", "cefotaxime", "ceftriaxone", "ceftazidime", "cefepime",
    "cefixime", "cefpodoxime", "cefoperazone", "cefoperazone_sulbactam", "ceftazidime_avibactam", "ceftolozane_tazobactam", "ceftaroline", "cefiderocol", "aztreonam", "aztreonam_avibactam", "ertapenem", "imipenem", "meropenem", "doripenem",
    "imipenem_relebactam", "meropenem_vaborbactam", "amikacin", "gentamicin", "tobramycin", "netilmicin", "plazomicin", "gentamicin_hl", "streptomycin_hl", "ciprofloxacin", "levofloxacin", "ofloxacin", "norfloxacin", "moxifloxacin", "nalidixic_acid",
    "cotrimoxazole", "trimethoprim", "nitrofurantoin", "fosfomycin", "tetracycline", "doxycycline", "minocycline", "tigecycline", "eravacycline", "chloramphenicol", "colistin", "polymyxin_b", "sulbactam_durlobactam", "erythromycin", "azithromycin",
    "clarithromycin", "clindamycin", "vancomycin", "teicoplanin", "linezolid", "tedizolid", "daptomycin", "rifampicin", "fusidic_acid", "mupirocin", "metronidazole",
    "fluconazole", "voriconazole", "itraconazole", "posaconazole", "isavuconazole", "amphotericin_b", "caspofungin", "micafungin", "anidulafungin", "flucytosine"];
  function orderIdx(list, k) { var i = list.indexOf(k); return i < 0 ? 999 : i; }
  function sortDrugs(keys) { return keys.slice().sort(function (a, b) { return orderIdx(DRUG_ORDER, a) - orderIdx(DRUG_ORDER, b) || (a < b ? -1 : 1); }); }
  function sortOrgs(list) { return list.slice().sort(function (a, b) { return orderIdx(ORG_ORDER, a.org) - orderIdx(ORG_ORDER, b.org) || ((a.pheno || "") < (b.pheno || "") ? -1 : 1); }); }

  /* Rows of one stratum. A printed row wins over a derived one for the same source, org and
   * phenotype (derived rows only exist where nothing was printed, so this is a safety net).
   * Pooled "all settings" takes each institution's hospital-wide figure: its all-settings row,
   * else its all-inpatient row (many Indian hospital antibiograms are inpatient-only).
   * ICU-only, ward-only and OPD-only reports are pooled under their own setting instead. */
  function stratumRows(scope, spec, set) {
    var widen = isPooled(scope) && set === "all";
    var rank = function (r) { return (r.set === "all" ? 0 : 2) + (r.derived ? 1 : 0); };
    var rows = scopeRows(scope).filter(function (r) { return r.spec === spec && (r.set === set || (widen && r.set === "inpatient")); });
    var seen = {};
    rows.sort(function (a, b) { return rank(a) - rank(b); });
    return rows.filter(function (r) { var k = r.src.id + "|" + r.org + "|" + (r.pheno || "") + "|" + (r.cohort || ""); if (seen[k]) return false; seen[k] = 1; return true; });
  }
  /* The result is shared (memoised): callers must not modify it. */
  function table(scope, spec, set) {
    var key = "t|" + scope + "|" + spec + "|" + set;
    if (memo[key]) return memo[key];
    var rows = stratumRows(scope, spec, set), out = [], drugs = {};
    if (isPooled(scope)) {
      var byOrg = {};
      rows.forEach(function (r) { var k = r.org + "|" + (r.pheno || "") + "|" + (r.cohort || ""); (byOrg[k] = byOrg[k] || []).push(r); });
      Object.keys(byOrg).forEach(function (k) {
        var g = byOrg[k], pooled = R.pool(g.map(function (r) { return { src: r.src.id, inst: r.src.inst, year: r.src.ord, n: r.n, cells: r.cells }; }));
        var isClin = function (r) { return r.flags.indexOf("clinical") >= 0; };
        var usable = g.filter(function (r) { return r.n >= R.M39_MIN && !isClin(r); });
        var cells = {};
        Object.keys(pooled).forEach(function (d) {
          var p = pooled[d], rs = g.filter(function (r) { return p.parts.some(function (x) { return x.src === r.src.id; }); });
          var nR = rs.filter(function (r) { return r.measure === "R"; }).length;
          cells[d] = { s: p.s, act: "keep", nt: p.n, k: p.k, min: p.min, max: p.max, parts: p.parts, fromR: nR > 0 && nR === rs.length, mixR: nR > 0 && nR < rs.length };
          // A pool of one or two institutions is those institutions, not a regional or national
          // figure: shown with a caution that names them, never used by the console or reasoning.
          var hosp = {}, names = p.parts.map(function (x) { var so = sourceById(x.src); if (so) hosp[so.name || so.inst] = 1; return so ? so.short + " " + (so.edLabel || so.year) : x.src; });
          var kh = Object.keys(hosp).length || p.k;
          cells[d].kh = kh;
          if (kh < POOL_MIN_K) {
            cells[d].act = "caution"; cells[d].few = true;
            cells[d].why = "from " + (kh === 1 ? "one institution" : kh + " institutions") + " only (" + names.join("; ") + "); a pooled figure needs at least " + POOL_MIN_K;
          }
          drugs[d] = 1;
        });
        // Intrinsic resistance is a property of the organism: show it even when pooled.
        g.forEach(function (r) { Object.keys(r.cells).forEach(function (d) { if (r.cells[d].act === "intrinsic" && !cells[d]) { cells[d] = { s: null, act: "intrinsic", why: r.cells[d].why }; drugs[d] = 1; } }); });
        var hospRow = {}; usable.forEach(function (r) { hospRow[r.src.name || r.src.inst] = 1; });
        out.push({ org: g[0].org, pheno: g[0].pheno, cohort: g[0].cohort || null, n: usable.reduce(function (a, r) { return a + r.n; }, 0), k: Object.keys(hospRow).length, kAll: g.length,
          lowOnly: !usable.length, clinical: g.every(isClin), cells: cells, rows: g, pooled: true });
      });
    } else {
      rows.forEach(function (r) {
        Object.keys(r.cells).forEach(function (d) { drugs[d] = 1; });
        out.push({ org: r.org, pheno: r.pheno, n: r.n, k: 1, cells: r.cells, rows: [r], row: r, lowN: r.flags.indexOf("lowN") >= 0, noN: r.flags.indexOf("noN") >= 0, clinical: r.flags.indexOf("clinical") >= 0, derived: r.derived, how: r.how, as: r.as, q: r.q, notes: r.notes,
          measure: r.measure, cohort: r.cohort, note: r.note, table: r.table, page: r.page, spAs: r.spAs, nFrom: r.nFrom });
      });
    }
    out = sortOrgs(out).filter(function (o) { return Object.keys(o.cells).some(function (d) { return o.cells[d].act !== "hide"; }) || o.q; });
    return (memo[key] = { scope: scope, spec: spec, set: set, pooled: isPooled(scope), orgs: out, drugs: sortDrugs(Object.keys(drugs)) });
  }

  /* One cell with everything behind it. */
  function cell(scope, spec, set, org, pheno, drug) {
    var t = table(scope, spec, set), o = t.orgs.filter(function (x) { return x.org === org && (x.pheno || null) === (pheno || null); })[0];
    if (!o) return null;
    var c = o.cells[drug] || null, parts = [];
    o.rows.forEach(function (r) { var rc = r.cells[drug]; if (rc) parts.push({ src: r.src, s: rc.s, act: rc.act, why: rc.why, nt: rc.nt, n: r.n, lowN: r.n != null && r.n < R.M39_MIN, derived: r.derived, page: r.page, note: r.notes && r.notes[drug], spAs: r.spAs, nFrom: r.nFrom }); });
    parts.sort(function (a, b) { return (b.s == null ? -1 : b.s) - (a.s == null ? -1 : a.s); });
    return { org: org, pheno: pheno, drug: drug, cell: c, parts: parts, pooled: t.pooled, n: o.n, k: o.k };
  }

  /* ----------------------------------------------------------- phenotypes --- */
  function phenotypes(scope, spec, set) {
    var t = table(scope, spec, set), by = {};
    t.orgs.forEach(function (o) {
      if (o.pheno) return;
      if (!t.pooled && (o.lowN || o.noN)) return;
      var d = {}; Object.keys(o.cells).forEach(function (k) { var c = o.cells[k]; if (c.act === "keep" && typeof c.s === "number") d[k] = { s: c.s, n: c.nt || o.n, k: t.pooled ? (c.kh || c.k || null) : null }; });
      by[o.org] = d;
    });
    return R.phenoRates(by);
  }

  /* ----------------------------------------------------------------- WISCA --- */
  /* Organism mix: for single sources, the counts table when it exists (includes organisms
   * without susceptibility data, which lowers the share of isolates the estimate covers);
   * otherwise the antibiogram rows' isolate numbers. */
  var PARENT = { efaecalis: "enterococcus", efaecium: "enterococcus", salmonella_typhi: "salmonella_enteric", salmonella_paratyphi: "salmonella_enteric",
    cfreundii: "citrobacter", ckoseri: "citrobacter", pmirabilis: "proteus", proteus_other: "proteus", shigella_sonnei: "shigella", shigella_flexneri: "shigella",
    bcepacia: "burkholderia", bpseudomallei: "burkholderia", calbicans: "candida", ctropicalis: "candida", cparapsilosis: "candida", cglabrata: "candida", ckrusei: "candida", cauris: "candida",
    aflavus: "aspergillus", afumigatus: "aspergillus", aniger: "aspergillus", ecloacae: "enterobacter", pstuartii: "providencia", prettgeri: "providencia",
    sepidermidis: "cons", shaemolyticus: "cons", shominis: "cons", cons_other: "cons",
    enterococcus_other: "enterococcus", enterobacter_other: "enterobacter", citrobacter_other: "citrobacter", streptococcus_other: "streptococcus",
    burkholderia_other: "burkholderia", candida_other: "candida", providencia_other: "providencia", shigella_other: "shigella" };
  function isCoNS(k) { return k === "cons" || PARENT[k] === "cons"; }
  // Empiric coverage is estimated for antibacterial regimens only, so yeasts and moulds are not part
  // of the mix: counted as "not covered" they lowered every figure (India blood meropenem 40.1 for 42.5).
  function isFungus(k) { return !!(R.ORGS[k] && R.ORGS[k].group === "fungi"); }
  function mix(scope, spec, set, opts) {
    opts = opts || {};
    var t = table(scope, spec, set), parts = [];
    t.orgs.forEach(function (o) {
      if (o.pheno || o.clinical) return;                          // phenotype rows are subsets; clinical antibiograms are not % susceptible
      if (opts.excludeCoNS !== false && isCoNS(o.org) && spec === "blood") return;
      if (isFungus(o.org)) return;
      if (!(o.n > 0)) return;
      var s = {}, act = {};
      Object.keys(o.cells).forEach(function (d) { s[d] = o.cells[d].s; act[d] = o.cells[d].act; });
      parts.push({ org: o.org, n: o.n, s: s, act: act });
    });
    var extra = 0;
    if (!t.pooled && B) {
      // Per source and organism, the count for exactly this setting; for "all" (or "inpatient")
      // without one, the sum of the settings it is made of. Summing every line would count a
      // source that prints an all-settings and a per-setting table twice.
      var inScope = {}, bySrc = {}, byOrg = {};
      scopeRows(scope).forEach(function (r) { inScope[r.src] = 1; });
      B.counts.forEach(function (c) {
        if (!inScope[c.src] || c.spec !== spec) return;
        var m = bySrc[c.src] || (bySrc[c.src] = {}), o = m[c.org] || (m[c.org] = {});
        o[c.set] = (o[c.set] || 0) + c.n;
      });
      Object.keys(bySrc).forEach(function (s) {
        Object.keys(bySrc[s]).forEach(function (org) {
          var o = bySrc[s][org], n = o[set];
          if (n == null) {
            var ps = set === "all" ? (o.inpatient != null ? ["inpatient", "opd"] : ["ward", "icu", "opd"]) : set === "inpatient" ? ["ward", "icu"] : [];
            ps.forEach(function (p) { if (o[p] != null) n = (n || 0) + o[p]; });
          }
          if (n) byOrg[org] = (byOrg[org] || 0) + n;
        });
      });
      var covered = {};
      parts.forEach(function (p) { covered[p.org] = 1; if (PARENT[p.org]) covered[PARENT[p.org]] = 1; });
      Object.keys(byOrg).forEach(function (k) {
        if (opts.excludeCoNS !== false && isCoNS(k) && spec === "blood") return;
        if (isFungus(k)) return;
        if (!covered[k] && !(PARENT[k] && covered[PARENT[k]])) extra += byOrg[k];
      });
    }
    return { parts: parts, extra: extra };
  }
  function wisca(scope, spec, set, regimen, opts) {
    var m = mix(scope, spec, set, opts);
    var w = R.wisca(m.parts, regimen);
    if (m.extra) { var tot = w.total + m.extra; w.knownPct = tot ? Math.round(1000 * (w.known || 0) / tot) / 10 : 0; w.total = tot; w.noData = m.extra; }
    return w;
  }
  function rank(scope, spec, set, opts) {
    opts = opts || {};
    var t = table(scope, spec, set), out = [];
    t.drugs.forEach(function (d) {
      if (R.DRUGS[d] && R.DRUGS[d].kind === "antifungal") return;
      if (opts.noReserve && R.aware(d) === "R") return;
      // Urinary agents (nitrofurantoin, norfloxacin; fosfomycin, whose breakpoints are urinary) rank
      // only for urine: an "all specimens" table would otherwise put fosfomycin first for sepsis.
      if (spec !== "urine" && (R.URINE_ONLY.indexOf(d) >= 0 || d === "fosfomycin")) return;
      var w = wisca(scope, spec, set, [d], opts);
      if (w.coverage == null || w.knownPct < (opts.minKnown || 50)) return;
      out.push({ drug: d, coverage: w.coverage, knownPct: w.knownPct, aware: R.aware(d) });
    });
    out.sort(function (a, b) { return b.coverage - a.coverage; });
    return out;
  }

  /* ----------------------------------------------------------------- trend --- */
  /* A cell across an institution's editions, plus the yearly series its reports print. An
   * edition's own figure wins over a trend-table value for the same year. */
  // Labs rename rows between editions (Proteus spp. one year, P. mirabilis the next): an edition
  // without the organism's own row lends its genus row, or its one species row, and the point
  // says which organism it is ("as").
  function trend(inst, spec, set, org, pheno, drug) {
    if (!B) return [];
    var all = B.rows.filter(function (r) { return r.src.inst === inst && r.spec === spec && r.set === set && (r.pheno || null) === (pheno || null) && !r.cohort; });
    var bySrc = {}, rows = [];
    all.forEach(function (r) { (bySrc[r.src.id] = bySrc[r.src.id] || []).push(r); });
    Object.keys(bySrc).forEach(function (id) {
      var rs = bySrc[id], hit = rs.filter(function (r) { return r.org === org; });
      if (!hit.length && PARENT[org]) hit = rs.filter(function (r) { return r.org === PARENT[org]; });
      if (!hit.length && CHILDREN[org]) { hit = rs.filter(function (r) { return CHILDREN[org].indexOf(r.org) >= 0; }); if (hit.length !== 1) hit = []; }
      rows = rows.concat(hit);
    });
    var pts = [];
    rows.forEach(function (r) {
      var c = r.cells[drug];
      if (c && c.act === "keep" && !pts.some(function (x) { return x.src === r.src.id; })) pts.push({ year: r.src.ord, label: r.src.edLabel, s: c.s, n: c.nt || r.n, src: r.src.id, as: r.org !== org ? R.orgShort(r.org) : null });
    });
    rows.forEach(function (r) {
      if (!r.trend || !r.trend[drug]) return;
      r.trend[drug].forEach(function (p) {
        if (!pts.some(function (x) { return Math.floor(x.year) === p[0]; })) pts.push({ year: p[0] + 11 / 12, label: String(p[0]), s: p[1], n: null, src: r.src.id, reported: true });
      });
    });
    return pts.sort(function (a, b) { return a.year - b.year; });
  }

  /* ------------------------------------------------- consumers (profiles) --- */
  /* Specimen(s) and setting that fit a syndrome, most relevant first. Reasoning and the
   * console use them to pick the stratum; when a scope has none of them, pickStratum falls
   * back (all specimens, all settings) and says so, and the display names what was used. */
  // "nonurine" (all specimens except urine) is the last resort for non-urinary syndromes: it is
  // closer to them than an all-specimens figure, which urinary E. coli dominates.
  var SYN = {
    CYSTITIS: ["urine", "opd"], PYELONEPHRITIS: ["urine", "opd"], PROSTATITIS: ["urine", "opd"],
    COMPLICATED_UTI: ["urine", "inpatient"], CA_UTI: ["urine", "inpatient", { cohort: "hai" }],
    CAP: [["respiratory", "other", "nonurine"], "opd"], SINUSITIS: [["respiratory", "other", "nonurine"], "opd"], COPD_EXACERBATION: [["respiratory", "other", "nonurine"], "opd"], BRONCHIECTASIS_EXACERBATION: [["respiratory", "other", "nonurine"], "opd"],
    SEVERE_CAP: [["respiratory", "other", "nonurine"], "icu"], HAP: [["respiratory", "other", "nonurine"], "inpatient"], VAP: [["respiratory", "other", "nonurine"], "icu", { cohort: "hai" }], ASPIRATION_PNEUMONIA: [["respiratory", "other", "nonurine"], "inpatient"], LUNG_ABSCESS: [["respiratory", "other", "nonurine"], "inpatient"],
    CELLULITIS: [["pus", "deep", "other", "nonurine"], "opd"], ERYSIPELAS: [["pus", "deep", "other", "nonurine"], "opd"], DIABETIC_FOOT: [["deep", "pus", "other", "nonurine"], "inpatient"], NECROTIZING_FASCIITIS: [["deep", "pus", "other", "nonurine"], "inpatient"],
    LIVER_ABSCESS: [["deep", "pus", "other", "blood", "nonurine"], "inpatient"], BRAIN_ABSCESS: [["deep", "pus", "other", "blood", "nonurine"], "inpatient", { noAll: true }],
    // Pneumococcal susceptibility for meningitis needs meningeal breakpoints: CSF figures or none.
    MENINGITIS: [["csf", "sterile", "blood", "nonurine"], "inpatient", { only: { spneumoniae: ["csf"] }, noAll: true }], ENCEPHALITIS: [["csf", "sterile", "blood", "nonurine"], "inpatient", { only: { spneumoniae: ["csf"] }, noAll: true }], SBP: [["sterile", "blood", "nonurine"], "inpatient"],
    CHOLANGITIS: [["sterile", "blood", "nonurine"], "inpatient"], CHOLECYSTITIS: [["sterile", "blood", "nonurine"], "inpatient"],
    SEPSIS: [["blood", "nonurine"], "inpatient"], SEPTIC_SHOCK: [["blood", "nonurine"], "icu"], FEBRILE_NEUTROPENIA: [["blood", "nonurine"], "inpatient"], IE: [["blood", "nonurine"], "inpatient"], DEVICE_INFECTION: [["blood", "nonurine"], "icu", { cohort: "hai" }],
    ENTERIC_FEVER: ["blood", "all"], PUO: [["blood", "nonurine"], "all"], GASTROENTERITIS: ["stool", "all"], DYSENTERY: ["stool", "all"]
  };
  function synEntry(synId) {
    var s = String(synId || "").toUpperCase();
    if (SYN[s]) return SYN[s];
    // Unknown ids: guess from the name (gall bladder before bladder).
    if (/MENING|CNS/.test(s)) return [["csf", "sterile", "blood", "nonurine"], "inpatient", { only: { spneumoniae: ["csf"] }, noAll: true }];
    if (/CHOLE|BILIAR|PERITON|SBP/.test(s)) return [["sterile", "blood", "nonurine"], "inpatient"];
    if (/UTI|CYSTITIS|PYELO|PROSTAT|URINARY/.test(s)) return ["urine", "all"];
    if (/PNEUMONIA|CAP|HAP|VAP|ASPIRATION|RESP|EMPYEMA|LUNG|BRONCH|COPD/.test(s)) return [["respiratory", "other", "nonurine"], "all"];
    if (/CELLULITIS|ERYSIPELAS|ABSCESS|NECROTI|WOUND|SSTI|FOOT|OSTEO|ARTHRITIS|BITE/.test(s)) return [["pus", "deep", "other", "nonurine"], "all"];
    if (/DIARRH|DYSENTERY|GASTROENTER|CHOLERA/.test(s)) return ["stool", "all"];
    if (/SEPSIS|SEPTIC|BACTER|NEUTROPENI|ENTERIC|TYPHOID|ENDOCARD|CRBSI|LINE|DEVICE/.test(s)) return [["blood", "nonurine"], "all"];
    return null;
  }
  function specimenChain(synId) { var e = synEntry(synId); return e ? [].concat(e[0]) : []; }
  function specimenFor(synId) { return specimenChain(synId)[0] || null; }
  function settingFor(synId) { var e = synEntry(synId); return e ? e[1] : null; }
  /* Everything a consumer passes for a syndrome: {spec, set, cohort?, only?}. cohort "hai": ICU
   * device-associated infection surveillance rows are preferred (catheter UTI, VAP, line
   * infections) and used by no other syndrome. only: organisms restricted to some specimens. */
  function synCtx(synId) {
    var e = synEntry(synId), o = (e && e[2]) || {};
    return { spec: specimenChain(synId), set: settingFor(synId), cohort: o.cohort || null, only: o.only || null, noAll: !!o.noAll };
  }
  /* Antibiotics a syndrome cannot rely on whatever the laboratory reports, with the reason: urinary
   * agents do not reach the kidney, blood or tissues; tigecycline reaches low blood and urine levels;
   * daptomycin is inactivated in the lung; several agents do not cross into the CSF. The console and
   * reasoning leave them out for that syndrome (and say so); the Antibiogram screen still shows them. */
  var URINE_ONLY = ["nitrofurantoin", "fosfomycin", "norfloxacin", "nalidixic_acid"];
  var NOT_URINE = ["tigecycline", "eravacycline", "moxifloxacin"];
  var LOW_BLOOD = ["tigecycline", "eravacycline"];
  var NO_CNS = ["cefazolin", "cephalexin", "cefuroxime", "amoxiclav", "clindamycin", "erythromycin", "azithromycin", "clarithromycin", "tetracycline", "doxycycline", "minocycline", "tigecycline", "eravacycline", "daptomycin"];
  var SYN_KIND = { CYSTITIS: "lowerUti", PYELONEPHRITIS: "upperUti", COMPLICATED_UTI: "upperUti", CA_UTI: "upperUti", PROSTATITIS: "upperUti",
    CAP: "lung", SEVERE_CAP: "lung", HAP: "lung", VAP: "lung", ASPIRATION_PNEUMONIA: "lung", LUNG_ABSCESS: "lung", COPD_EXACERBATION: "lung", BRONCHIECTASIS_EXACERBATION: "lung",
    MENINGITIS: "cns", ENCEPHALITIS: "cns", BRAIN_ABSCESS: "cns",
    SEPSIS: "blood", SEPTIC_SHOCK: "blood", FEBRILE_NEUTROPENIA: "blood", IE: "blood", DEVICE_INFECTION: "blood", ENTERIC_FEVER: "blood", PUO: "blood" };
  function synKind(synId) {
    var s = String(synId || "").toUpperCase();
    if (SYN_KIND[s]) return SYN_KIND[s];
    if (/MENING|ENCEPHAL|CNS|VENTRICUL/.test(s)) return "cns";
    if (/PYELO|PROSTAT|UROSEPSIS|UTI|URINARY/.test(s)) return "upperUti";
    if (/PNEUMONIA|ASPIRATION|LUNG|EMPYEMA|COPD|BRONCH/.test(s)) return "lung";
    if (/SEPSIS|SEPTIC|BACTER|NEUTROPENI|ENDOCARD|DEVICE|CRBSI|TYPHOID|ENTERIC/.test(s)) return "blood";
    return "other";
  }
  function synDrug(synId, drug) {
    if (!synId) return null;
    var k = synKind(synId), L = R.drugLabel(drug);
    if (k === "lowerUti") return NOT_URINE.indexOf(drug) >= 0 ? L + " reaches too little concentration in urine" : null;
    if (URINE_ONLY.indexOf(drug) >= 0) return L + " is for lower urinary infection only: it does not reach adequate levels in the " + (k === "upperUti" ? "kidney or blood" : "blood or tissues");
    if (k === "upperUti" && NOT_URINE.indexOf(drug) >= 0) return L + " reaches too little concentration in urine";
    if (k === "blood" && LOW_BLOOD.indexOf(drug) >= 0) return L + " reaches low blood concentrations and is not used alone for bloodstream infection";
    if (k === "lung" && drug === "daptomycin") return "daptomycin is inactivated by lung surfactant";
    if (k === "cns" && NO_CNS.indexOf(drug) >= 0) return L + " does not reach adequate levels in the cerebrospinal fluid";
    return null;
  }
  function usableInfo(scope, spec, set) {
    var t = table(scope, spec, set), orgs = 0, maxK = 0;
    t.orgs.forEach(function (o) {
      if (o.pheno || o.clinical) return;
      if (t.pooled ? o.lowOnly : (o.lowN || o.noN)) return;
      orgs++; if ((o.k || 0) > maxK) maxK = o.k || 0;
    });
    return { orgs: orgs, maxK: maxK };
  }
  function usable(scope, spec, set) { return usableInfo(scope, spec, set).orgs; }
  /* Candidate strata for a wanted specimen (string or preference list) and setting, best first.
   * Specimen matters more than setting, so settings are tried within each specimen. A syndrome
   * that names specimens gets those or all specimens, never a different one (no urine figures for
   * meningitis); with no specimen wanted any stratum will do. */
  function candidates(scope, spec, set, noAll) {
    var wantSp = [].concat(spec || []).filter(Boolean), wantSet = [].concat(set || []).filter(Boolean);
    var st = strata(scope), specs = [], sets = [];
    function addSp(x) { if (x && st.specs[x] && specs.indexOf(x) < 0) specs.push(x); }
    function addSet(x) { if (x && sets.indexOf(x) < 0) sets.push(x); }
    wantSp.forEach(addSp); if (!noAll) addSp("all"); if (!wantSp.length) Object.keys(st.specs).forEach(addSp);
    // Settings: the one asked for, its neighbours, then all settings. An outpatient syndrome never
    // falls to ward or ICU figures (community pneumonia must not read ICU MRSA rates), nor an ICU
    // syndrome to outpatient ones; with no setting asked for (or "all"), any will do.
    var w = wantSet[0];
    wantSet.forEach(addSet);
    if (w === "icu" || w === "ward") ["inpatient", "all"].forEach(addSet);
    else if (w === "inpatient") ["ward", "all", "icu"].forEach(addSet);
    else if (w === "opd") addSet("all");
    else { addSet("all"); ["inpatient", "ward", "icu", "opd"].forEach(addSet); }
    var out = [];
    specs.forEach(function (sp) { sets.forEach(function (x) { out.push({ spec: sp, set: x }); }); });
    return { list: out, wantSp: wantSp, wantSet: wantSet, specs: specs };
  }
  function finish(res, c) {
    res.wantSpec = c.wantSp[0] || null; res.wantSet = c.wantSet[0] || null;
    res.specMatch = !c.wantSp.length || c.wantSp.indexOf(res.spec) >= 0;
    res.setMatch = !c.wantSet.length || res.set === c.wantSet[0] || (c.wantSet[0] === "all");
    return res;
  }
  /* One stratum for a whole scope (the Antibiogram screen, older consumers). A pooled figure for
   * one setting needs at least 3 institutions behind it; otherwise the pooled all-settings figure
   * is used, which is more representative. */
  function pickStratum(scope, spec, set) {
    var key = "p|" + scope + "|" + [].concat(spec || []).join(",") + "|" + [].concat(set || []).join(",");
    if (memo[key]) return memo[key];
    var c = candidates(scope, spec, set), pooled = isPooled(scope), res = null;
    for (var i = 0; i < c.list.length && !res; i++) {
      var u = usableInfo(scope, c.list[i].spec, c.list[i].set);
      if (u.orgs && (!pooled || c.list[i].set === "all" || u.maxK >= 3)) res = { spec: c.list[i].spec, set: c.list[i].set };
    }
    if (!res) res = { spec: c.specs[0] || c.wantSp[0] || "all", set: "all", empty: true };
    return (memo[key] = finish(res, c));
  }
  /* The stratum for one organism. Reports print organism groups at different granularity (ICMR:
   * Enterobacterales for "all specimens except urine", staphylococci by specimen), so the console
   * and reasoning choose per organism: the first candidate where it has a usable row, else the
   * first where it has any row (shown flagged), else empty. */
  /* The strata an organism may be read from, in order: {c: candidates, order: [{spec, set, cohort}]}.
   * A syndrome that asks for a surveillance cohort tries it first, then the ordinary rows. */
  function candidatesFor(scope, orgName, spec, set, opts) {
    opts = opts || {};
    var oc = R.canonOrg(orgName), only = opts.only && oc && opts.only[oc.key];
    var c = candidates(scope, only || spec, set, opts.noAll), order = [];
    if (only) c.list = c.list.filter(function (x) { return only.indexOf(x.spec) >= 0; });
    (opts.cohort ? [opts.cohort, null] : [null]).forEach(function (co) { c.list.forEach(function (x) { order.push({ spec: x.spec, set: x.set, cohort: co }); }); });
    return { c: c, order: order, only: only };
  }
  function pickStratumFor(scope, orgName, spec, set, opts) {
    opts = opts || {};
    var oc = R.canonOrg(orgName), only = opts.only && oc && opts.only[oc.key];
    var key = "po|" + scope + "|" + orgName + "|" + [].concat(spec || []).join(",") + "|" + [].concat(set || []).join(",") + "|" + (opts.cohort || "") + "|" + (only ? only.join(",") : "") + "|" + (opts.noAll ? 1 : 0);
    if (memo[key]) return memo[key];
    var cf = candidatesFor(scope, orgName, spec, set, opts), c = cf.c, pooled = isPooled(scope), res = null, any = null;
    for (var i = 0; i < cf.order.length && !res; i++) {
      var x = cf.order[i], t = table(scope, x.spec, x.set), rows = orgRows(t, orgName, x.cohort);
      if (!rows.length) continue;
      if (!any) any = { spec: x.spec, set: x.set, cohort: x.cohort, lowOnly: true };
      var ok = rows.filter(function (o) { return rowUsable(t, o); });
      if (ok.length && (!pooled || x.set === "all" || ok.some(function (o) { return (o.k || 0) >= POOL_MIN_K; }))) res = { spec: x.spec, set: x.set, cohort: x.cohort };
    }
    if (!res) res = any || { spec: (only && only[0]) || c.specs[0] || c.wantSp[0] || "all", set: "all", empty: true, cohort: null };
    if (only) res.only = only;
    return (memo[key] = finish(res, c));
  }
  /* Table rows for an organism as a syndrome names it: the organism itself, else its group
   * (Shigella sonnei -> Shigella spp.), else its species (Enterococcus spp. -> E. faecalis and
   * E. faecium). */
  var CHILDREN = {};
  Object.keys(PARENT).forEach(function (c) { (CHILDREN[PARENT[c]] = CHILDREN[PARENT[c]] || []).push(c); });
  function orgRows(t, name, cohort) {
    var o = R.canonOrg(name); if (!o || !t) return [];
    // Surveillance cohorts answer only the syndromes that ask for them.
    function find(k) { return t.orgs.filter(function (x) { return x.org === k && (x.pheno || null) === (o.pheno || null) && (x.cohort || null) === (cohort || null); }); }
    var hit = find(o.key); if (hit.length) return hit;
    if (PARENT[o.key]) { hit = find(PARENT[o.key]); if (hit.length) return hit; }
    var out = []; (CHILDREN[o.key] || []).forEach(function (c) { out = out.concat(find(c)); });
    return out;
  }
  // A clinical antibiogram row (laboratory results combined with patient response) never answers.
  function rowUsable(t, o) { return !o.clinical && (t.pooled ? !o.lowOnly : !(o.lowN || o.noN)); }
  /* {s, n, k, spec, set, specMatch, setMatch, src, pooled, scope} for a profile scope, or
   * {intrinsic:true, why} or null. Low-isolate rows are returned with lowN:true; callers that
   * show a figure as fact must skip them. Species rows standing in for a genus are combined
   * isolate-weighted (combined: [labels]). */
  function susceptibility(orgName, drug, ctx) {
    if (!B) return null;
    ctx = ctx || {};
    var d = R.canonDrug(drug); if (!d) return null;
    var scope = ctx.scope || "india", st = pickStratumFor(scope, orgName, ctx.spec, ctx.set, ctx);
    var res = suscAt(scope, orgName, d, st);
    if (res || !isPooled(scope)) return res;
    // Pooled: the stratum chosen for the organism may hold this drug only as a figure from fewer than
    // 3 institutions. Walk on through the syndrome's candidate strata for one that has a pooled figure.
    var cf = candidatesFor(scope, orgName, ctx.spec, ctx.set, ctx);
    for (var i = 0; i < cf.order.length; i++) {
      var x = cf.order[i];
      if (x.spec === st.spec && x.set === st.set && (x.cohort || null) === (st.cohort || null)) continue;
      var alt = finish({ spec: x.spec, set: x.set, cohort: x.cohort }, cf.c);
      res = suscAt(scope, orgName, d, alt);
      if (res && !res.intrinsic) return res;
    }
    return null;
  }
  /* Every drug the answer for one organism can come from: the drugs of its own stratum and, in a
   * pooled scope, those the walk-on in susceptibility() can reach. The console lists these so it
   * shows the same answer reasoning gives (round 4: North catheter-UTI E. coli ceftriaxone read grey
   * 10.9 in the console and 84% resistant in reasoning). */
  function drugsFor(scope, orgName, ctx) {
    if (!B) return [];
    ctx = ctx || {};
    var seen = {}, st = pickStratumFor(scope, orgName, ctx.spec, ctx.set, ctx), list = [st];
    if (isPooled(scope)) list = list.concat(candidatesFor(scope, orgName, ctx.spec, ctx.set, ctx).order);
    list.forEach(function (x) {
      orgRows(table(scope, x.spec, x.set), orgName, x.cohort).forEach(function (o) {
        if (!rowUsable(table(scope, x.spec, x.set), o)) return;
        Object.keys(o.cells).forEach(function (d) { if (o.cells[d].act === "keep") seen[d] = 1; });
      });
    });
    return sortDrugs(Object.keys(seen));
  }
  function suscAt(scope, orgName, d, st) {
    var t = table(scope, st.spec, st.set), rows = orgRows(t, orgName, st.cohort);
    if (!rows.length) return null;
    var base = { spec: st.spec, set: st.set, cohort: st.cohort || null, specMatch: st.specMatch, setMatch: st.setMatch, pooled: t.pooled, scope: scope };
    var intr = rows.filter(function (o) { return o.cells[d] && o.cells[d].act === "intrinsic"; })[0];
    if (intr && rows.length === 1) return extend(base, { s: 0, intrinsic: true, why: intr.cells[d].why });
    var kept = function (dk) { return rows.filter(function (o) { var c = o.cells[dk]; return c && c.act === "keep" && typeof c.s === "number"; }); };
    var parts = kept(d), asKey = null, alt = null;
    // An equivalent agent answers when the report printed only the other one: cefoxitin and
    // oxacillin are both methicillin markers for staphylococci, and cefotaxime and ceftriaxone
    // share their CLSI and EUCAST breakpoints (except for N. gonorrhoeae). The result names it.
    if (!parts.length && R.ORGS[rows[0].org] && R.ORGS[rows[0].org].staph && (d === "cefoxitin" || d === "oxacillin")) alt = d === "cefoxitin" ? "oxacillin" : "cefoxitin";
    else if (!parts.length && (d === "cefotaxime" || d === "ceftriaxone") && rows[0].org !== "ngonorrhoeae") alt = d === "cefotaxime" ? "ceftriaxone" : "cefotaxime";
    if (alt) { parts = kept(alt); if (parts.length) { d = alt; asKey = alt; } }
    if (!parts.length) return null;
    var asOut = asKey ? { as: R.drugLabel(asKey), asKey: asKey } : {};
    // A figure is low-number when its row is, or when the drug itself was tested on fewer than
    // 30 isolates (e.g. linezolid tested on 5 of 61).
    var cellLow = function (o) { var c = o.cells[d]; return !rowUsable(t, o) || (c.nt != null && c.nt < R.M39_MIN); };
    if (parts.length === 1) {
      var o = parts[0], c = o.cells[d];
      return extend(extend(base, asOut), { s: c.s, n: c.nt || o.n, k: t.pooled ? (c.kh || c.k || o.k) : o.k, lowN: cellLow(o), src: t.pooled ? null : o.rows[0].src.id, org: o.org });
    }
    var num = 0, den = 0, k = 0, low = false;
    parts.forEach(function (o) { var c = o.cells[d], w = c.nt || o.n || 0; num += c.s * w; den += w; k = Math.max(k, (t.pooled ? (c.kh || c.k) : o.k) || 1); if (cellLow(o)) low = true; });
    if (!den) return null;
    return extend(extend(base, asOut), { s: Math.round(10 * num / den) / 10, n: den, k: k, lowN: low || den < R.M39_MIN, src: t.pooled ? null : parts[0].rows[0].src.id,
      combined: parts.map(function (o) { return R.orgShort(o.org); }) });
  }
  function extend(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
  /* The shape older consumers read: {source, note, org:{Label:{n, specimen, d:{drug:{s, src, approx}}}}}. */
  function legacyAbg(scope, spec, set) {
    if (!B) return null;
    var st = pickStratum(scope, spec, set || "all"), t = table(scope, st.spec, st.set), org = {};
    t.orgs.forEach(function (o) {
      if (o.pheno || o.clinical) return;                 // subsets (MRSA, CR) are not the organism; clinical antibiograms not % susceptible
      if (!t.pooled && (o.lowN || o.noN)) return;
      if (t.pooled && o.lowOnly) return;
      var name = R.orgLabel(o.org).replace(/ \/ spp\.$/, "") + (o.pheno ? " (" + o.pheno + ")" : "");
      var d = {};
      Object.keys(o.cells).forEach(function (k) { var c = o.cells[k]; if (c.act === "keep" && typeof c.s === "number") d[k] = { s: c.s, n: c.nt || null, src: t.pooled ? null : o.rows[0].src.id }; });
      if (Object.keys(d).length) org[name] = { n: o.n, specimen: R.SPECIMENS[st.spec].label + (st.set !== "all" ? ", " + R.SETTINGS[st.set].label : ""), d: d };
    });
    return { source: scopeLabel(scope), note: (t.pooled ? "Isolate-weighted pool of the latest antibiogram of each institution; rows with fewer than 30 isolates left out." : "") + " Specimen: " + R.SPECIMENS[st.spec].label + ".", org: org, scope: scope, spec: st.spec, set: st.set };
  }
  function sourceById(id) { return B ? B.sources.filter(function (s) { return s.id === id; })[0] || null : null; }
  function editions(inst) { return B ? B.sources.filter(function (s) { return s.inst === inst; }).sort(function (a, b) { return b.ord - a.ord; }) : []; }
  function flagged(srcId) {
    if (!B) return [];
    var out = [];
    B.rows.forEach(function (r) { if (r.src.id !== srcId || r.derived) return; Object.keys(r.cells).forEach(function (d) { var c = r.cells[d]; if (c.act !== "keep") out.push({ spec: r.spec, set: r.set, org: r.org, pheno: r.pheno, as: r.as, drug: d, s: c.s, act: c.act, why: c.why }); }); });
    return out;
  }

  /* ------------------------------------------------------------- export --- */
  /* What an exported table must carry so it can be read away from the app: the source and its
   * period and citation (or the institutions pooled), the data version, every figure with a
   * caution and why, and which rows or figures rest on fewer than 30 isolates. */
  function exportInfo(t, scopeName) {
    var srcs = {}, cautions = [], lowCells = [];
    t.orgs.forEach(function (o) {
      // A pooled view cites the sources behind its figures, not every row in the stratum (SKNMC's
      // tables failed their checks and feed no figure).
      if (t.pooled) Object.keys(o.cells).forEach(function (d) { (o.cells[d].parts || []).forEach(function (x) { var so = sourceById(x.src); if (so) srcs[so.id] = so; }); });
      else o.rows.forEach(function (r) { if (r.src) srcs[r.src.id] = r.src; });
      Object.keys(o.cells).forEach(function (d) {
        var c = o.cells[d], who = R.orgShort(o.org) + (o.pheno ? " (" + o.pheno + ")" : "") + ", " + R.drugLabel(d);
        if (c.act === "caution" || c.act === "suppress") cautions.push({ org: o.org, pheno: o.pheno || null, drug: d, s: typeof c.s === "number" ? c.s : null, act: c.act, text: who + ": " + (c.act === "suppress" ? "not shown" : "caution") + ", " + (c.why || "failed a data check") });
        else if (c.act === "keep" && !t.pooled && !(o.lowN || o.noN) && c.nt != null && c.nt < R.M39_MIN) lowCells.push(who + ": tested on " + c.nt + " isolates only");
      });
    });
    var list = Object.keys(srcs).map(function (k) { return srcs[k]; }), one = !t.pooled && list.length === 1 ? list[0] : null;
    var anyR = t.orgs.some(function (o) { return o.measure === "R" || Object.keys(o.cells).some(function (d) { return o.cells[d].fromR; }); });
    return {
      source: scopeName || scopeLabel(t.scope),
      period: one ? (one.period || String(one.year || "")) : "latest edition of each institution" + (B && B.stats && B.stats.poolFrom ? ", data from " + B.stats.poolFrom + " or later" : ""),
      citation: one ? (one.citation || "") : (t.pooled ? "Pooled from: " + list.map(function (x) { return x.short + " " + (x.edLabel || x.year); }).sort().join("; ") : list.map(function (x) { return x.citation || x.short; }).join(" | ")),
      specimen: R.SPECIMENS[t.spec].label, setting: R.SETTINGS[t.set].label,
      measure: "percent susceptible" + (anyR ? "; reports that print % resistant are shown as 100 minus % resistant, so intermediate results count as susceptible" : ""),
      version: (B && B.version) || "", exported: new Date().toISOString().slice(0, 10),
      cautions: cautions, lowCells: lowCells, pooled: !!t.pooled
    };
  }
  function csv(t, labels) {
    var q = function (x) { x = x == null ? "" : String(x); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    var info = exportInfo(t, labels && labels.scope), lines = [];
    [["Antibiogram exported from StewardMD", "decision support; verify against the reference"], ["Reference", info.source], ["Period", info.period], ["Citation", info.citation],
      ["Specimen", info.specimen], ["Setting", info.setting], ["Figures", info.measure], ["Data version", info.version], ["Exported", info.exported],
      ["Key", "IR = intrinsic resistance; a value ending in * failed a data check" + (t.pooled ? " or comes from fewer than 3 institutions" : "") + " and is shown for reference only (see Checks below); blank = not reported, not relevant to the specimen, or not shown"]]
      .forEach(function (kv) { lines.push(kv.map(q).join(",")); });
    lines.push("");
    var head = ["Organism", "Phenotype", "Isolates", "Under 30 isolates", "Combined by StewardMD"].concat(t.pooled ? ["Institutions"] : []).concat(t.drugs.map(function (d) { return R.drugLabel(d) + " %S"; }));
    lines.push(head.map(q).join(","));
    t.orgs.forEach(function (o) {
      var low = t.pooled ? o.lowOnly : (o.lowN || o.noN);
      lines.push([R.orgLabel(o.org), o.pheno || "", o.n == null ? "" : o.n, low ? (o.noN ? "yes (no count given)" : "yes") : "", o.derived ? "yes" : ""].concat(t.pooled ? [o.k] : []).concat(t.drugs.map(function (d) {
        var c = o.cells[d]; if (!c) return ""; if (c.act === "intrinsic") return "IR";
        if (c.act === "caution" && typeof c.s === "number") return c.s + "*";
        if (c.act !== "keep") return ""; return c.s;
      })).map(q).join(","));
    });
    if (info.cautions.length || info.lowCells.length) {
      lines.push(""); lines.push(q("Checks"));
      info.cautions.forEach(function (x) { lines.push(q(x.text)); });
      info.lowCells.forEach(function (x) { lines.push(q(x)); });
    }
    return lines.join("\n") + "\n";
  }

  /* FASTUP 1.3 (smd_fastup / smd_fastup_abgopen; owner 2026-12-06: "load on open + wait"). With the flag on the
   * bundle is not loaded at launch. The screens that show it (antibiotic advice ASP.open, the antibiogram ABG.open)
   * wait for it behind the loader (whenNeeded), so advice never shows the static profiles in its place; reasoning
   * already starts the load itself and redraws its regional block when it lands. First run (nobody signed in,
   * onboarding reads it) loads at 2.5 s as before. A device that has opened those screens before loads it once the
   * app is idle (~8 s), so it is usually ready without being on the startup path. */
  function openDefer() { try { return !!(window.SMD_FASTUP && window.SMD_FASTUP.on("abgopen")); } catch (e) { return false; } }
  function bootNeeds() {
    try {
      if (!window.localStorage.getItem("stewardmd_account")) return true;

    } catch (e) { return true; }
    return false;
  }
  function whenNeeded(fn) {
    try { window.localStorage.setItem("smd_abg_used", "1"); } catch (e) {}
    if (B) { fn(); return; }
    var p = load(), L = window.SMD_LOADER;
    try { if (L && L.during) p = L.during(p); } catch (e2) {}
    Promise.resolve(p).then(function () { fn(); }, function () { fn(); });   // a failed load shows what it showed before
  }
  // Warm the cache once the app is idle, so reasoning and the console have data early.
  try {
    setTimeout(function () {
      if (openDefer() && !bootNeeds()) {
        var used = false; try { used = window.localStorage.getItem("smd_abg_used") === "1"; } catch (e1) {}
        if (used) setTimeout(function () { var go = function () { if (!B) load().catch(function () {}); };
          if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 4000 }); else go(); }, 5500);
        return;
      }
      load().catch(function () {});
    }, 2500);
  } catch (e) {}

  window.ABG_STORE = {
    load: load, ready: load, onReady: onReady, whenNeeded: whenNeeded, _bootNeeds: bootNeeds, loaded: function () { return !!B; }, data: function () { return B; },
    scopes: scopes, scopeLabel: scopeLabel, scopeRows: scopeRows, isPooled: isPooled, strata: strata,
    table: table, cell: cell, phenotypes: phenotypes, wisca: wisca, rank: rank, mix: mix, trend: trend,
    susceptibility: susceptibility, drugsFor: drugsFor, legacyAbg: legacyAbg, specimenFor: specimenFor, specimenChain: specimenChain, settingFor: settingFor, synCtx: synCtx, synDrug: synDrug,
    pickStratum: pickStratum, pickStratumFor: pickStratumFor, orgRows: orgRows, usable: usable,
    sourceById: sourceById, detail: detail, editions: editions, flagged: flagged, csv: csv, exportInfo: exportInfo, sortDrugs: sortDrugs,
    localGet: localGet, localSave: localSave, localClear: localClear,
    REGION_LABEL: REGION_LABEL, _expand: expand, _expandAsync: expandAsync, poolFrom: function () { return (B && B.stats && B.stats.poolFrom) || null; },
    _set: function (b) { B = expand(JSON.parse(JSON.stringify(b))); clearMemo(); addLocal(); return B; }
  };
})();
