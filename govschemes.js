/* ============================================================================
   StewardMD — Government Health Schemes browser (window.SMD_GOVSCHEMES)
   Full-screen overlay over India's state/UT/central government health-assurance scheme
   packages (rates, native codes, investigations, provenance). Copies the Drugs Database
   overlay pattern in api.js (search "Drugs Database — full-screen browser overlay"):
   ensureRoot/#gsOverlay/.gs-top with a real Back button (aria-label="Back" so swipe-back.js
   picks it up for free), z-index above home, same-origin fetch. This module's CSS is a real
   file (govschemes.css, linked in index.html) rather than injected from JS - patient-register.js
   uses the same split; api.js injects its own CSS from JS - both patterns exist in this app.

   Flag: smd_govt_schemes (govschemes-flags.js / window.SMD_GOVSCHEMES_FLAGS), default ON as of
   2026-09-04 - see vault/modules/Government Health Schemes.md and vault/decisions/Decisions.md.
   The data is unverified government reference data (admin review pass not yet run), so every
   detail panel shows the source's verification_status and flags an "unverified" source visibly.

   Two entry modes, a segmented tab under the search bar (2026-09-04 redesign - the old
   search-only screen scored 1/10 with the owner: no way to see what's there without already
   knowing what to type):
     - Browse: tap-only drill-down, no typing required. States (with package counts) -> Schemes
       /branches within a state (skipped automatically when a state has exactly one scheme -
       true for 26 of 29 states/UTs today) -> Specialities/categories (chip grid with counts,
       "Other / uncategorised" bucket last for packages with no speciality tag) -> paginated
       package list. A breadcrumb bar appears once drilled past the state level; each crumb is
       tappable to jump back a level.
     - Search: the original free-text / native-code search + optional state filter + compare
       -across-states mode, unchanged in behaviour.

   API contract this module calls (same-origin Cloudflare Pages Functions, functions/api/schemes/,
   field names verified against functions/_schemes_repo.js):
     GET /api/schemes/jurisdictions              -> { jurisdictions: [ { id, name, type, schemes, packages } ] }
     GET /api/schemes/schemes?state=              -> { schemes: [ { id, name, authority, packages } ] }
     GET /api/schemes/specialities?state=&scheme= -> { specialities: [ { code, name, packages } ] }
     GET /api/schemes/browse?state=&scheme=&speciality=&limit=&offset=
                                                   -> { results: [ ...packages ], total }
     GET /api/schemes/search?q=&state=&limit=
                                                   -> { results: [ { package_id, treatment_name, treatment_code,
                                                        speciality_name, package_amount, rate_tier,
                                                        scheme, state, version_label } ] }
     GET /api/schemes/package/<id>                -> { package_id, treatment_name, treatment_code, treatment_type,
                                                        speciality_code, speciality_name, package_code,
                                                        package_name, package_amount, rider_amount, rate_tier,
                                                        los_days, pre_investigation, post_investigation,
                                                        eligibility, documentation, preauth_required,
                                                        implant_criteria, stratification_criteria, icd_code,
                                                        ichi_code, version_label, scheme, state,
                                                        source: { authority, url, retrieved_ts, verification_status } }
     GET /api/schemes/compare?q=                  -> { groups: [ { treatment_name_normalised,
                                                        rows: [ { treatment_name, state, treatment_code,
                                                        package_amount, rate_tier } ] } ] }
   Every fetch fails safe (network error / non-2xx / bad JSON -> null), and every screen shows
   explicit text on empty/error - never a blank panel.
   ========================================================================== */
(function () {
  "use strict";

  var MINLEN = 2, DEBOUNCE = 250, PAGE = 40;

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function el(id) { return document.getElementById(id); }
  // Shared monochrome SVG icon accessor (window.ICONS catalog from home.js), guarded for load
  // order exactly like api.js's dbIco() - empty-string fallback keeps layout intact if ICONS
  // isn't loaded yet (home.js loads before this module, but degrade gracefully regardless).
  function gsIco(n, cls) { return (window.ICONS && ICONS.get) ? ICONS.get(n, cls || "gs-ico") : ""; }
  function inr(n) {
    var v = Number(n);
    // >= Rs 1 crore is never a real package price in this data - it is the
    // concatenated-digits parse defect (Telangana, 2026-10-04). Same rule MaiK
    // uses: show "Amount not stated", never the absurd number.
    if (!isFinite(v) || v <= 0 || v >= 10000000) return "";
    return "₹" + v.toLocaleString("en-IN");
  }
  function g(o, k) { return (o && o[k] != null) ? o[k] : ""; }
  // A field the source genuinely did not state: empty, or a placeholder the
  // importer kept verbatim ("-", "NA", ...). Such fields are hidden, never
  // shown as "-"/"not stated" - and never filled in by guessing (Telangana
  // publishes no ICD code / rate tier for most rows; absence is the truth).
  function present(v) {
    if (v == null) return false;
    var t = String(v).trim();
    return t !== "" && !/^(-+|na|n\/a|null|xxx)$/i.test(t);
  }
  function pkgName(x) {
    if (present(g(x, "treatment_name"))) return x.treatment_name;
    if (present(g(x, "package_name"))) return x.package_name;
    if (present(g(x, "treatment_code"))) return x.treatment_code;
    return "Unnamed package";
  }

  function api(path) {
    var headers = {};
    var hp = (async function(){ try{ var tk=window.SMD_SSO&&await window.SMD_SSO.savedToken(); if(tk) headers.Authorization='Bearer '+tk; }catch(e){} try{ if(window.firebase&&window.firebase.appCheck){ var r=await window.firebase.appCheck().getToken(false); if(r&&r.token) headers['X-Firebase-AppCheck']=r.token; } }catch(e){} })();
    return hp.then(function(){ return fetch(path,{headers:headers}); }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  var GSAPI = {
    jurisdictions: function () { return api("/api/schemes/jurisdictions"); },
    schemesFor: function (stateId) { return api("/api/schemes/schemes?state=" + encodeURIComponent(stateId)); },
    specialities: function (stateId, schemeId) {
      var p = "/api/schemes/specialities?state=" + encodeURIComponent(stateId);
      if (schemeId) p += "&scheme=" + encodeURIComponent(schemeId);
      return api(p);
    },
    browse: function (opts) {
      opts = opts || {};
      var p = "/api/schemes/browse?limit=" + (opts.limit || PAGE) + "&offset=" + (opts.offset || 0);
      p += "&state=" + encodeURIComponent(opts.stateId);
      if (opts.schemeId) p += "&scheme=" + encodeURIComponent(opts.schemeId);
      if (opts.speciality != null) p += "&speciality=" + encodeURIComponent(opts.speciality);
      return api(p);
    },
    search: function (q, jurisdiction, limit) {
      var p = "/api/schemes/search?q=" + encodeURIComponent(q) + "&limit=" + (limit || 40);
      if (jurisdiction) p += "&state=" + encodeURIComponent(jurisdiction);
      return api(p);
    },
    pkg: function (id) { return api("/api/schemes/package/" + encodeURIComponent(id)); },
    compare: function (q) { return api("/api/schemes/compare?q=" + encodeURIComponent(q)); }
  };

  var root = null, timer = null, seq = 0, filterTimer = null;

  // The 2026-11 look (flag smd_ref_ui2, default on, ref-ui.js + ref-ui.css). U2 is read on every open();
  // with the flag off, or ref-ui.js missing from the bundle, every branch below renders the earlier screen.
  var R = null, U2 = false;
  function readU2() { R = window.SMD_REFUI || null; U2 = !!(R && R.on()); }
  var DOWN = "Could not reach the government schemes service. Check your connection and try again.";
  function loading(text) { return U2 ? R.skeleton(text.replace(/…$/, "")) : '<div class="gs-hint">' + text + '</div>'; }
  // title / text are already-escaped HTML; legacy is the earlier screen's one-line message.
  function note(cls, legacy, title, text, action) { return U2 ? R.state(cls, title, text, action) : '<div class="' + cls + '">' + legacy + '</div>'; }
  function down(box, retry) {
    box.innerHTML = note("gs-err", DOWN, "Could not reach the schemes service", "Check your connection, then try again.", retry ? "retry" : "");
    var btn = box.querySelector('[data-r2="retry"]'); if (btn && retry) btn.addEventListener("click", retry);
  }
  function group(rows) { return U2 ? '<div class="r2-list">' + rows + '</div>' : rows; }
  function count(n, word) { return (n || 0).toLocaleString("en-IN") + " " + word + (n === 1 ? "" : "s"); }
  var st = {
    view: "list", mode: "browse", q: "", jurisdiction: "", compare: false, jur: null,
    // browse.level: "states" | "schemes" | "specialities" | "packages"
    // browse.filter: the inline "search within this screen" text box, one per level - reset
    // whenever the level itself changes (jumpToLevel/pickState/pickScheme/pickSpeciality) so a
    // filter typed for one state's schemes doesn't silently linger when browsing another.
    browse: { level: "states", stateId: "", stateName: "", schemes: null, schemeId: "", schemeName: "",
      specialities: null, speciality: null, specialityName: "", rows: [], total: 0, offset: 0, filter: "" }
  };

  function ensureRoot() {
    if (root) return root;
    root = document.createElement("div");
    root.id = "gsOverlay"; root.className = "gs-overlay";
    root.innerHTML =
      '<div class="gs-top">' +
        '<button class="gs-back" id="gsBack" aria-label="Back">‹ Back</button>' +
        '<div class="gs-title" id="gsTitle">Scheme Search</div>' +
        '<span class="gs-top-sp"></span>' +
      '</div>' +
      '<div class="gs-body" id="gsBody"></div>';
    document.body.appendChild(root);
    root.querySelector("#gsBack").addEventListener("click", function () {
      if (st.view === "detail") { st.view = "list"; renderList(); return; }
      if (st.mode === "browse" && st.browse.level !== "states") { browseUp(); return; }
      close();
    });
    loadJurisdictions();
    return root;
  }
  function setTitle(t) { var e = root.querySelector("#gsTitle"); if (e) e.textContent = t; }

  function loadJurisdictions() {
    st.jur = null;
    GSAPI.jurisdictions().then(function (d) {
      st.jur = (d && d.jurisdictions) || [];
      var sel = root.querySelector("#gsState");
      if (sel) fillStateSelect(sel);
      if (st.mode === "browse" && st.browse.level === "states") renderBrowseBody();
    });
  }
  function fillStateSelect(sel) {
    var cur = sel.value;
    sel.innerHTML = '<option value="">All India</option>' +
      (st.jur || []).map(function (j) { return '<option value="' + esc(j.id) + '">' + esc(j.name) + "</option>"; }).join("");
    sel.value = cur || st.jurisdiction || "";
  }

  /* ---------------- shell: tabs + breadcrumb + body ---------------- */
  function renderList() {
    clearSplit();
    setTitle("Scheme Search");
    var b = root.querySelector("#gsBody");
    b.innerHTML =
      '<div class="gs-tabs">' +
        '<button type="button" class="gs-tab' + (st.mode === "browse" ? " on" : "") + '" data-m="browse" aria-pressed="' + (st.mode === "browse") + '">Browse</button>' +
        '<button type="button" class="gs-tab' + (st.mode === "search" ? " on" : "") + '" data-m="search" aria-pressed="' + (st.mode === "search") + '">Search</button>' +
      '</div>' +
      '<div id="gsCrumbs"></div>' +
      '<div id="gsMode"></div>';
    b.querySelectorAll(".gs-tab").forEach(function (t) {
      t.addEventListener("click", function () { if (U2 && st.mode !== t.getAttribute("data-m")) R.hap("selection"); st.mode = t.getAttribute("data-m"); renderList(); });
    });
    if (st.mode === "browse") renderBrowseShell(); else renderSearchShell();
  }

  function renderCrumbs() {
    var c = root.querySelector("#gsCrumbs"); if (!c) return;
    if (st.mode !== "browse" || st.browse.level === "states") { c.innerHTML = ""; return; }
    var parts = [];
    parts.push({ t: st.browse.stateName, lvl: "states" });
    if (st.browse.schemes && st.browse.schemes.length > 1) parts.push({ t: st.browse.level === "schemes" ? "Scheme" : st.browse.schemeName, lvl: "schemes" });
    if (st.browse.level === "specialities" || st.browse.level === "packages") {
      parts.push({ t: st.browse.level === "packages" ? (st.browse.specialityName || "All categories") : "Category", lvl: "specialities", current: st.browse.level === "specialities" });
    }
    c.innerHTML = '<div class="gs-crumbs">' + parts.map(function (p, i) {
      var last = i === parts.length - 1;
      return '<button type="button" class="gs-crumb' + (last ? " cur" : "") + '" data-lvl="' + p.lvl + '"' + (last ? " disabled" : "") + '>' + esc(p.t) + '</button>' +
        (last ? "" : '<span class="gs-crumb-sep">›</span>');
    }).join("") + '</div>';
    c.querySelectorAll(".gs-crumb:not([disabled])").forEach(function (btn) {
      btn.addEventListener("click", function () { jumpToLevel(btn.getAttribute("data-lvl")); });
    });
  }
  function jumpToLevel(lvl) {
    st.browse.filter = "";
    if (lvl === "states") { st.browse.level = "states"; st.browse.stateId = ""; }
    else if (lvl === "schemes") { st.browse.level = "schemes"; }
    else if (lvl === "specialities") { st.browse.level = "specialities"; }
    renderBrowseBody();
  }
  // Shared "search within this screen" bar for every Browse level - a lightweight client-side
  // filter over whatever's already on screen (states/schemes/specialities are never paginated;
  // packages filters the loaded page and whatever "Show more" has pulled in since). Renders once;
  // the input listener only replaces #gsBrowseList so typing never loses focus.
  function filterBarHTML(placeholder) {
    if (U2) return R.searchBar({ id: "gsBrowseFilter", cls: "gs-search", wrap: "gs-searchbar gs-inline-search", placeholder: placeholder, value: st.browse.filter }) + '<div id="gsBrowseList"></div>';
    return '<div class="gs-searchbar gs-inline-search">' + gsIco("search", "gs-ico gs-search-ic") +
      '<input id="gsBrowseFilter" class="gs-search" type="text" autocomplete="off" placeholder="' + esc(placeholder) + '" value="' + esc(st.browse.filter) + '"></div>' +
      '<div id="gsBrowseList"></div>';
  }
  function wireFilterBar(m, renderListFn) {
    var fi = m.querySelector("#gsBrowseFilter");
    if (!fi) return;
    fi.addEventListener("keydown", function (e) { e.stopPropagation(); });
    if (U2) R.wireClear(fi, function () { if (filterTimer) clearTimeout(filterTimer); st.browse.filter = ""; renderListFn(); });
    fi.addEventListener("input", function () {
      var v = fi.value;
      if (filterTimer) clearTimeout(filterTimer);
      filterTimer = setTimeout(function () { st.browse.filter = v.trim(); renderListFn(); }, 150);
    });
  }
  function norm(s) { return String(s || "").toLowerCase(); }
  function browseUp() {
    var lvl = st.browse.level;
    if (lvl === "packages") jumpToLevel(st.browse.schemes && st.browse.schemes.length > 1 ? "schemes" : (st.browse.specialities ? "specialities" : "schemes"));
    else if (lvl === "specialities") jumpToLevel(st.browse.schemes && st.browse.schemes.length > 1 ? "schemes" : "states");
    else if (lvl === "schemes") jumpToLevel("states");
    else close();
  }

  /* ---------------- Browse: states -> schemes -> specialities -> packages ---------------- */
  function renderBrowseShell() {
    var m = root.querySelector("#gsMode");
    m.innerHTML = '<div id="gsBrowse" class="gs-browse"></div>';
    renderCrumbs();
    renderBrowseBody();
  }
  function renderBrowseBody() {
    var m = root.querySelector("#gsBrowse"); if (!m) return;
    clearSplit();
    renderCrumbs();
    if (st.browse.level === "states") return renderStatesGrid(m);
    if (st.browse.level === "schemes") return renderSchemesList(m);
    if (st.browse.level === "specialities") return renderSpecialitiesGrid(m);
    if (st.browse.level === "packages") return renderBrowsePackages(m);
  }
  function renderStatesGrid(m) {
    if (!st.jur) { m.innerHTML = loading("Loading states…"); return; }
    if (!st.jur.length) { down(m, function () { loadJurisdictions(); renderBrowseBody(); }); return; }
    m.innerHTML = filterBarHTML("Search states or UTs");
    wireFilterBar(m, function () { renderStatesList(m); });
    renderStatesList(m);
  }
  function renderStatesList(m) {
    var list = m.querySelector("#gsBrowseList"); if (!list) return;
    var q = norm(st.browse.filter);
    var rows = q ? st.jur.filter(function (j) { return norm(j.name).indexOf(q) >= 0; }) : st.jur;
    if (!rows.length) { list.innerHTML = note("gs-empty", 'No state or UT matches “' + esc(st.browse.filter) + '”.', 'No state or UT matches “' + esc(st.browse.filter) + '”', "Check the spelling or clear the search."); return; }
    list.innerHTML = '<div class="gs-cat-grid' + (U2 ? " r2-list" : "") + '">' + rows.map(function (j) {
      return '<button type="button" class="gs-cat" data-id="' + esc(j.id) + '" data-name="' + esc(j.name) + '">' +
        '<span class="gs-cat-name">' + esc(j.name) + '</span>' +
        '<span class="gs-cat-count">' + (U2 ? (j.packages || 0).toLocaleString("en-IN") : count(j.packages, "package")) + '</span>' +
        (U2 ? R.CHEV : "") +
      '</button>';
    }).join("") + '</div>';
    list.querySelectorAll(".gs-cat").forEach(function (c) {
      c.addEventListener("click", function () { pickState(c.getAttribute("data-id"), c.getAttribute("data-name")); });
    });
  }
  function pickState(id, name) {
    st.browse.stateId = id; st.browse.stateName = name;
    st.browse.level = "schemes"; st.browse.schemes = null; st.browse.filter = "";
    renderBrowseBody();
    GSAPI.schemesFor(id).then(function (d) {
      if (st.browse.stateId !== id) return;
      var list = (d && d.schemes) || [];
      st.browse.schemes = list;
      if (list.length <= 1) {
        st.browse.schemeId = list[0] ? list[0].id : "";
        st.browse.schemeName = list[0] ? list[0].name : "";
        pickScheme(st.browse.schemeId, st.browse.schemeName, true);
      } else {
        renderBrowseBody();
      }
    });
  }
  function renderSchemesList(m) {
    if (st.browse.schemes == null) { m.innerHTML = loading('Loading schemes in ' + esc(st.browse.stateName) + '…'); return; }
    if (!st.browse.schemes.length) { m.innerHTML = note("gs-empty", 'No schemes on file yet for ' + esc(st.browse.stateName) + '. Try Search instead.', 'No schemes on file for ' + esc(st.browse.stateName), "Nothing has been loaded for this state yet. The Search tab looks across every state."); return; }
    m.innerHTML = filterBarHTML(U2 ? "Search schemes" : "Search schemes in " + st.browse.stateName);
    wireFilterBar(m, function () { renderSchemesInner(m); });
    renderSchemesInner(m);
  }
  function renderSchemesInner(m) {
    var list = m.querySelector("#gsBrowseList"); if (!list) return;
    var q = norm(st.browse.filter);
    var rows = q ? st.browse.schemes.filter(function (s) { return norm(s.name).indexOf(q) >= 0 || norm(s.authority).indexOf(q) >= 0; }) : st.browse.schemes;
    if (!rows.length) { list.innerHTML = note("gs-empty", 'No scheme matches “' + esc(st.browse.filter) + '”.', 'No scheme matches “' + esc(st.browse.filter) + '”', "Check the spelling or clear the search."); return; }
    list.innerHTML = group(rows.map(function (s) {
      return '<button type="button" class="gs-card gs-schemecard" data-id="' + esc(s.id) + '" data-name="' + esc(s.name) + '">' +
        (U2 ? '<span class="r2-main">' : "") +
        '<div class="gs-card-name">' + esc(s.name) + '</div>' +
        (s.authority ? '<div class="gs-scheme-auth">' + esc(s.authority) + '</div>' : "") +
        '<div class="gs-cat-count">' + count(s.packages, "package") + '</div>' +
        (U2 ? '</span>' + R.CHEV : "") +
      '</button>';
    }).join(""));
    list.querySelectorAll(".gs-schemecard").forEach(function (c) {
      c.addEventListener("click", function () { pickScheme(c.getAttribute("data-id"), c.getAttribute("data-name")); });
    });
  }
  function pickScheme(id, name, skipRender) {
    st.browse.schemeId = id; st.browse.schemeName = name;
    st.browse.level = "specialities"; st.browse.specialities = null; st.browse.filter = "";
    if (!skipRender) renderBrowseBody(); else renderCrumbs();
    GSAPI.specialities(st.browse.stateId, id).then(function (d) {
      if (st.browse.schemeId !== id) return;
      var list = (d && d.specialities) || [];
      st.browse.specialities = list;
      // No real category data for this scheme (source never carried a speciality tag) - the
      // grid would only ever show "All categories" next to an identical "Other" bucket, so skip
      // straight to the package list rather than making the clinician pick between duplicates.
      if (list.length === 1 && list[0].code === "" && list[0].name === "Other / uncategorised") {
        pickSpeciality(null, "", true);
      } else if (st.browse.level === "specialities") {
        renderBrowseBody();
      }
    });
  }
  function renderSpecialitiesGrid(m) {
    if (st.browse.specialities == null) { m.innerHTML = loading("Loading categories…"); return; }
    if (!st.browse.specialities.length) { pickSpeciality(null, "", true); return; }
    m.innerHTML = filterBarHTML("Search categories");
    wireFilterBar(m, function () { renderSpecialitiesInner(m); });
    renderSpecialitiesInner(m);
  }
  function renderSpecialitiesInner(m) {
    var list = m.querySelector("#gsBrowseList"); if (!list) return;
    var q = norm(st.browse.filter);
    var sps = q ? st.browse.specialities.filter(function (sp) { return norm(sp.name).indexOf(q) >= 0; }) : st.browse.specialities;
    var chips = q ? "" : '<button type="button" class="gs-cat gs-cat-all" data-spec="">' +
      '<span class="gs-cat-name">All categories</span>' +
      '<span class="gs-cat-count">' + (U2 ? "Every package" : "Browse every package") + '</span>' + (U2 ? R.CHEV : "") + '</button>';
    chips += sps.map(function (sp) {
      return '<button type="button" class="gs-cat" data-spec="' + esc(sp.name === "Other / uncategorised" ? "" : sp.name) + '" data-label="' + esc(sp.name) + '">' +
        '<span class="gs-cat-name">' + esc(sp.name) + '</span>' +
        '<span class="gs-cat-count">' + (sp.packages || 0).toLocaleString("en-IN") + '</span>' + (U2 ? R.CHEV : "") + '</button>';
    }).join("");
    if (!chips) { list.innerHTML = note("gs-empty", 'No category matches “' + esc(st.browse.filter) + '”.', 'No category matches “' + esc(st.browse.filter) + '”', "Check the spelling or clear the search."); return; }
    list.innerHTML = '<div class="gs-cat-grid' + (U2 ? " r2-list" : "") + '">' + chips + '</div>';
    list.querySelectorAll(".gs-cat").forEach(function (c) {
      c.addEventListener("click", function () {
        var spec = c.hasAttribute("data-spec") && c.getAttribute("data-spec") !== "" ? c.getAttribute("data-spec") : (c.classList.contains("gs-cat-all") ? null : "");
        var label = c.classList.contains("gs-cat-all") ? "" : (c.getAttribute("data-label") || "");
        pickSpeciality(spec, label);
      });
    });
  }
  // spec: null = no filter (All categories), "" = the Other/uncategorised bucket, else exact speciality_name.
  function pickSpeciality(spec, label, skipRender) {
    st.browse.speciality = spec; st.browse.specialityName = label;
    st.browse.level = "packages"; st.browse.rows = null; st.browse.total = 0; st.browse.offset = 0; st.browse.filter = "";
    if (!skipRender) renderBrowseBody(); else renderCrumbs();
    loadBrowsePage(true);
  }
  function loadBrowsePage(reset) {
    var mySeq = ++seq;
    var opts = { stateId: st.browse.stateId, schemeId: st.browse.schemeId, speciality: st.browse.speciality, offset: reset ? 0 : st.browse.offset };
    GSAPI.browse(opts).then(function (d) {
      if (mySeq !== seq) return;
      if (d == null) { renderBrowsePackagesError(); return; }
      if (reset) st.browse.rows = (d.results || []); else st.browse.rows = st.browse.rows.concat(d.results || []);
      st.browse.total = d.total || 0;
      st.browse.offset = st.browse.rows.length;
      var m = root.querySelector("#gsBrowse"); if (m) renderBrowsePackages(m);
    });
  }
  function renderBrowsePackagesError() {
    var m = root.querySelector("#gsBrowse"); if (!m) return;
    down(m, function () { st.browse.rows = null; renderBrowsePackages(m); loadBrowsePage(true); });
  }
  function renderBrowsePackages(m) {
    if (st.browse.rows === null) { m.innerHTML = loading("Loading packages…"); return; }
    if (!st.browse.rows.length) {
      m.innerHTML = note("gs-empty", 'No packages in this category yet. Try "All categories" or Search instead.', "No packages in this category", "Go back and pick All categories, or use the Search tab.");
      return;
    }
    m.innerHTML = filterBarHTML("Search within " + (st.browse.specialityName || "this category"));
    wireFilterBar(m, function () { renderPackagesInner(m); });
    renderPackagesInner(m);
  }
  // Filters what's already loaded (this page + everything "Show more" has pulled in so far) by
  // name/code - a scoped, instant search inside the current state/branch/category, distinct from
  // the Search tab's server-side query across all of India. "Show more" stays available while
  // filtering, so typing a rarer term is still a hint to load more rather than a dead end.
  function renderPackagesInner(m) {
    var list = m.querySelector("#gsBrowseList"); if (!list) return;
    var q = norm(st.browse.filter);
    var rows = q ? st.browse.rows.filter(function (x) { return norm(x.treatment_name).indexOf(q) >= 0 || norm(x.treatment_code).indexOf(q) >= 0; }) : st.browse.rows;
    var moreLeft = st.browse.rows.length < st.browse.total;
    var html = rows.length ? group(rows.map(function (x) { return rowHTML(x, { showSpeciality: !st.browse.speciality && st.browse.speciality !== "" }); }).join(""))
      : note("gs-empty", 'No loaded package matches “' + esc(st.browse.filter) + '”' + (moreLeft ? " yet - try Show more, or use the Search tab." : "."),
          'No loaded package matches “' + esc(st.browse.filter) + '”', moreLeft ? "Only part of this list is loaded. Show more below, or use the Search tab." : "Check the spelling or clear the search.");
    if (st.browse.rows.length < st.browse.total) {
      html += '<button type="button" class="gs-more" id="gsMore">Show more (' + (st.browse.total - st.browse.rows.length).toLocaleString("en-IN") + ' left)</button>';
    }
    if (U2 && rows.length && !q) {
      html = '<p class="r2-countline">' + (moreLeft ? "Showing " + st.browse.rows.length.toLocaleString("en-IN") + " of " : "") + count(st.browse.total, "package") + '</p>' + html;
    }
    list.innerHTML = html;
    list.querySelectorAll(".gs-card[data-id]").forEach(function (c) { c.addEventListener("click", function () { openDetail(c.getAttribute("data-id")); }); });
    markSel(list);
    var more = list.querySelector("#gsMore");
    if (more) more.addEventListener("click", function () { more.textContent = U2 ? "Loading" : "Loading…"; more.disabled = true; loadBrowsePage(false); });
  }

  /* ---------------- Search: free text + state filter + compare toggle ---------------- */
  function renderSearchShell() {
    var m = root.querySelector("#gsMode");
    m.innerHTML =
      (U2 ? R.searchBar({ id: "gsSearch", cls: "gs-search", wrap: "gs-searchbar", placeholder: "Disease, procedure or code", value: st.q, label: "Search scheme packages by disease, procedure or government code" })
        : '<div class="gs-searchbar">' + gsIco("search", "gs-ico gs-search-ic") +
          '<input id="gsSearch" class="gs-search" type="text" autocomplete="off" ' +
          'placeholder="Disease, procedure or govt code, e.g. mastectomy, S7.1.5.1" value="' + esc(st.q) + '"></div>') +
      '<div class="gs-row2">' +
        '<select id="gsState" class="gs-state" aria-label="State or UT"' + (st.compare ? " disabled" : "") + '><option value="">All India</option></select>' +
        '<label class="gs-cmp"><input type="checkbox" id="gsCmp"' + (st.compare ? " checked" : "") + '> Compare across states</label>' +
      '</div>' +
      '<div id="gsResults" class="gs-results"></div>';
    var sel = m.querySelector("#gsState");
    if (st.jur) fillStateSelect(sel); else sel.value = "";
    var si = m.querySelector("#gsSearch");
    si.addEventListener("input", function () { onQueryInput(si.value); });
    si.addEventListener("keydown", function (e) { e.stopPropagation(); });
    if (U2) R.wireClear(si, function () { if (timer) clearTimeout(timer); st.q = ""; runQuery(); });
    sel.addEventListener("change", function () { st.jurisdiction = sel.value; runQuery(); });
    m.querySelector("#gsCmp").addEventListener("change", function (e) { st.compare = e.target.checked; renderSearchShell(); runQuery(); });
    setTimeout(function () { try { si.focus(); } catch (e) {} }, 50);
    runQuery();
  }
  function onQueryInput(v) {
    st.q = (v || "").trim();
    if (timer) clearTimeout(timer);
    timer = setTimeout(runQuery, DEBOUNCE);
  }
  function runQuery() {
    var r = root.querySelector("#gsResults"); if (!r) return;
    if (st.q.length < MINLEN) {
      seq++;
      r.innerHTML = note("gs-hint", 'Type a disease, procedure or government code to search scheme packages - or switch to Browse to look without typing.',
        st.compare ? "Compare one procedure across states" : "Search every scheme package", "Type a disease, a procedure or a government code. Browse lists them without typing.");
      return;
    }
    r.innerHTML = loading("Searching…");
    var mySeq = ++seq, q = st.q;
    var p = st.compare ? GSAPI.compare(q) : GSAPI.search(q, st.jurisdiction);
    p.then(function (d) {
      if (mySeq !== seq || q !== st.q) return;
      if (d == null) { down(r, runQuery); return; }
      st.compare ? renderCompareResults(r, d, q) : renderSearchResults(r, d, q);
    });
  }
  function renderSearchResults(r, d, q) {
    var rows = (d && d.results) || [];
    if (!rows.length) { r.innerHTML = note("gs-empty", 'No scheme packages match “' + esc(q) + '”. Try a shorter term, or switch to Browse.', 'No package matches “' + esc(q) + '”', "Try a shorter term" + (st.jurisdiction ? ", search All India," : "") + " or switch to Browse."); return; }
    r.innerHTML = group(rows.map(function (x) { return rowHTML(x, { showState: true, showScheme: true }); }).join(""));
    r.querySelectorAll(".gs-card[data-id]").forEach(function (c) { c.addEventListener("click", function () { openDetail(c.getAttribute("data-id")); }); });
    markSel(r);
  }
  // opts: { showState, showScheme, showSpeciality } - which context pills to show. Browse views
  // already filtered to one state/scheme so those pills would be redundant noise there; Search
  // results span states so they need the pills instead. Amount is always shown (or honestly
  // "Amount not stated"); code/tier only when the source actually states them.
  function rowHTML(x, opts) {
    opts = opts || {};
    var amt = inr(x.package_amount);
    var tier = present(g(x, "rate_tier")) ? x.rate_tier : "";
    var code = present(g(x, "treatment_code")) ? x.treatment_code : "";
    var pills = "";
    if (opts.showScheme && present(g(x, "scheme"))) pills += '<span class="gs-pill">' + esc(x.scheme) + '</span>';
    if (opts.showState && present(g(x, "state"))) pills += '<span class="gs-pill">' + esc(x.state) + '</span>';
    if (opts.showSpeciality && present(g(x, "speciality_name"))) pills += '<span class="gs-pill">' + esc(x.speciality_name) + '</span>';
    if (U2) {
      // Name, then what it pays and at which tier, then the quiet context: code, scheme, state.
      return '<button type="button" class="gs-card" data-id="' + esc(x.package_id) + '"><span class="r2-main">' +
        '<span class="gs-card-name">' + esc(pkgName(x)) + '</span>' +
        '<span class="gs-amtrow">' +
          (amt ? '<span class="gs-amt">' + amt + '</span>' : '<span class="gs-amt unset">Amount not stated</span>') +
          (tier ? '<span class="gs-tier">' + esc(tier) + '</span>' : "") +
        '</span>' +
        ((code || pills) ? '<span class="gs-pills">' + (code ? '<span class="gs-card-code">' + esc(code) + '</span>' : "") + pills + '</span>' : "") +
        '</span>' + R.CHEV + '</button>';
    }
    return '<button type="button" class="gs-card" data-id="' + esc(x.package_id) + '">' +
      (code ? '<div class="gs-card-code">' + esc(code) + '</div>' : "") +
      '<div class="gs-card-name">' + esc(pkgName(x)) + '</div>' +
      (pills ? '<div class="gs-pills">' + pills + '</div>' : "") +
      '<div class="gs-amtrow">' +
        (amt ? '<span class="gs-amt">' + amt + '</span>' : '<span class="gs-amt unset">Amount not stated</span>') +
        (tier ? '<span class="gs-tier">' + esc(tier) + '</span>' : "") +
      '</div></button>';
  }

  /* ---------------- compare mode ---------------- */
  function renderCompareResults(r, d, q) {
    var groups = (d && d.groups) || [];
    if (!groups.length) { r.innerHTML = note("gs-empty", 'No state-by-state comparison found for “' + esc(q) + '”.', 'Nothing to compare for “' + esc(q) + '”', "No two states list this procedure under a matching name. Try a shorter term."); return; }
    r.innerHTML = groups.map(cmpCardHTML).join("");
  }
  function cmpCardHTML(c) {
    var states = c.rows || [];
    var name = states[0] ? pkgName(states[0]) : (present(g(c, "treatment_name_normalised")) ? c.treatment_name_normalised : "Unnamed package");
    return '<div class="gs-cmpcard"><div class="gs-cmpname">' + esc(name) + '</div>' +
      (states.length ? states.map(cmpRowHTML).join("") : '<div class="gs-hint">No states report this procedure.</div>') +
      '</div>';
  }
  function cmpRowHTML(s) {
    var amt = inr(s.package_amount), tier = present(g(s, "rate_tier")) ? s.rate_tier : "";
    return '<div class="gs-cmprow"><span class="gs-cmpstate">' + esc(g(s, "state")) + '</span>' +
      (present(g(s, "treatment_code")) ? '<span class="gs-pill gs-pill-code">' + esc(s.treatment_code) + '</span>' : "") +
      (amt ? '<span class="gs-amt">' + amt + '</span>' : '<span class="gs-amt unset">Amount not stated</span>') +
      (tier ? '<span class="gs-tier">' + esc(tier) + '</span>' : "") +
      '</div>';
  }

  /* ---------------- detail view ---------------- */
  // iPad regular width (vault/plans/iPad-Standards.md): a package picked from a list opens in a pane beside the list
  // (.gs-split, styled in ipad-clinical.css) instead of replacing it. Phones and narrow Split View never take this path.
  var dseq = 0, splitId = null;
  function splitOn() {
    return document.documentElement.classList.contains("smd-tablet") && window.innerWidth >= 1000;
  }
  function clearSplit() {
    splitId = null; dseq++;
    if (root) root.classList.remove("gs-split");
  }
  function markSel(scope) {
    if (!splitId || !scope) return;
    scope.querySelectorAll(".gs-card[data-id]").forEach(function (c) { c.classList.toggle("sel", c.getAttribute("data-id") === splitId); });
  }
  function openDetailSplit(id) {
    var pane = root.querySelector(".gs-pane");
    if (!pane) { pane = document.createElement("div"); pane.className = "gs-pane"; pane.setAttribute("aria-live", "polite"); root.appendChild(pane); }
    splitId = id;
    root.classList.add("gs-split");
    markSel(root.querySelector("#gsBody"));
    pane.innerHTML = loading("Loading…");
    pane.scrollTop = 0;
    var mySeq = ++dseq;
    GSAPI.pkg(id).then(function (d) {
      if (mySeq !== dseq || splitId !== id) return;
      if (d == null) { pkgError(pane, function () { openDetailSplit(id); }); return; }
      renderDetail(pane, d);
      setTitle("Scheme Search");
    });
  }
  function pkgError(box, retry) {
    box.innerHTML = note("gs-err", "Could not load this package. Check your connection and try again.", "Could not load this package", "Check your connection, then try again.", "retry");
    var btn = box.querySelector('[data-r2="retry"]'); if (btn) btn.addEventListener("click", retry);
  }
  function openDetail(id) {
    if (splitOn() && st.view === "list") { openDetailSplit(id); return; }
    st.view = "detail"; st.detailId = id;
    setTitle("Package detail");
    var b = root.querySelector("#gsBody");
    b.innerHTML = loading("Loading…");
    b.scrollTop = 0;
    var mySeq = ++seq;
    GSAPI.pkg(id).then(function (d) {
      if (mySeq !== seq || st.view !== "detail" || st.detailId !== id) return;
      if (d == null) { pkgError(b, function () { openDetail(id); }); return; }
      renderDetail(b, d);
    });
  }
  function kv(label, val, mono) {
    if (!present(val)) return "";
    return '<div class="gs-kv' + (String(val).length > 40 ? " long" : "") + '"><b>' + esc(label) + '</b><span>' + (mono ? '<code>' + esc(val) + '</code>' : esc(val)) + '</span></div>';
  }
  function renderDetail(b, d) {
    setTitle(U2 ? "Package" : pkgName(d));
    var amt = inr(d.package_amount), rider = inr(d.rider_amount);
    var tier = present(g(d, "rate_tier")) ? d.rate_tier : "";
    var src = d.source || {};
    // The API may nest verification_status under source (matches the sources table) or flatten it
    // onto the package payload - read both. No status at all fails SAFE (shows the warning): this
    // is safety-critical financial/eligibility data and silence must never read as "verified".
    var vstatus = g(src, "verification_status") || g(d, "verification_status") || "";
    var unverified = vstatus !== "verified";

    var html = '<div class="gs-dhead"><div class="gs-dname">' + esc(pkgName(d)) + '</div>' +
      '<div class="gs-pills">' +
        (present(g(d, "scheme")) ? '<span class="gs-pill">' + esc(d.scheme) + '</span>' : "") +
        (present(g(d, "state")) ? '<span class="gs-pill">' + esc(d.state) + '</span>' : "") +
        (present(g(d, "version_label")) ? '<span class="gs-pill">v' + esc(d.version_label) + '</span>' : "") +
      '</div>' +
      '<div class="gs-amtrow gs-amtrow-d">' +
        (amt ? '<span class="gs-amt gs-amt-lg">' + amt + '</span>' : '<span class="gs-amt unset">Amount not stated</span>') +
        (tier ? '<span class="gs-tier">' + esc(tier) + '</span>' : "") +
      '</div></div>';

    if (unverified) {
      html += '<div class="gs-warn">' + gsIco("warn") +
        '<span>Unverified government reference data - confirm with the scheme portal before relying on it.</span></div>';
    }

    var specParts = [g(d, "speciality_code"), g(d, "speciality_name")].filter(present);
    var codesHtml =
      kv("Speciality", specParts.join(" - ")) +
      kv("Treatment code", g(d, "treatment_code"), true) +
      kv("Treatment type", g(d, "treatment_type")) +
      kv("Package code", g(d, "package_code"), true) +
      kv("Package name", g(d, "package_name")) +
      kv("ICHI code", g(d, "ichi_code"), true);
    if (codesHtml) html += '<div class="gs-sec"><div class="gs-sec-h">Codes</div>' + codesHtml + '</div>';

    // All applicable ICD codes (crosswalk, API icd_codes[]). Hidden entirely
    // when the source published none - most packages today; never guessed.
    var icdCodes = (d.icd_codes || []).filter(function (c) { return c && present(c.icd_code); });
    if (icdCodes.length) {
      html += '<div class="gs-sec"><div class="gs-sec-h">ICD codes</div><div class="gs-pills">' +
        icdCodes.map(function (c) {
          return '<span class="gs-pill gs-pill-code">' + esc(c.icd_code) +
            (present(c.icd_system) && c.icd_system !== "source" ? ' <span class="gs-tier">' + esc(c.icd_system) + '</span>' : "") +
            '</span>';
        }).join("") + '</div></div>';
    }

    // Pre-authorisation: importers do not set preauth_required, so the schema
    // default 0 means "unknown", not "not required" - only a truthy value is
    // shown. Rate tier likewise only when the source publishes one.
    var preauth = d.preauth_required === 1 || d.preauth_required === true || d.preauth_required === "1";
    var amountHtml =
      kv("Rate tier", tier) +
      (rider ? kv("Rider / top-up amount", rider) : "") +
      kv("Length of stay", Number(d.los_days) > 0 ? d.los_days + " day" + (Number(d.los_days) === 1 ? "" : "s") : "") +
      kv("Pre-authorisation", preauth ? "Required" : "");
    if (amountHtml) html += '<div class="gs-sec"><div class="gs-sec-h">Amount &amp; stay</div>' + amountHtml + '</div>';

    var invHtml = kv("Pre-investigation", g(d, "pre_investigation")) + kv("Post-investigation", g(d, "post_investigation")) +
      kv("Eligibility", g(d, "eligibility")) + kv("Documentation", g(d, "documentation")) +
      kv("Implant criteria", g(d, "implant_criteria")) + kv("Stratification criteria", g(d, "stratification_criteria"));
    if (invHtml) html += '<div class="gs-sec"><div class="gs-sec-h">Investigations &amp; eligibility</div>' + invHtml + '</div>';

    var retrieved = "";
    try { var ts = Number(g(src, "retrieved_ts") || g(d, "retrieved_ts")); if (ts) retrieved = new Date(ts).toLocaleDateString("en-IN"); } catch (e) {}
    var authority = present(g(src, "authority")) ? src.authority
      : (present(g(d, "scheme_authority")) ? d.scheme_authority : "");
    var refParts = [];
    if (authority || !unverified) {
      refParts.push((authority ? esc(authority) : "") +
        (unverified ? "" : '<span class="gs-verified">verified</span>'));
    }
    if (present(g(src, "url"))) {
      refParts.push('<a href="' + esc(src.url) + '" target="_blank" rel="noopener noreferrer">' + esc(src.url) + "</a>");
    }
    if (retrieved) refParts.push("Retrieved " + esc(retrieved));
    if (refParts.length) {
      html += '<div class="gs-sec"><div class="gs-sec-h">Reference</div><div class="gs-src">' +
        refParts.join("<br>") + '</div></div>';
    }

    b.innerHTML = html;
  }

  function open() {
    ensureRoot();
    readU2();
    root.classList.toggle("r2", U2);
    root.querySelector("#gsBack").innerHTML = U2 ? R.backHTML() : "‹ Back";
    root.classList.add("on");
    document.body.classList.add("gs-lock");
    st.view = "list";
    renderList();
  }
  function close() {
    if (!root) return;
    root.classList.remove("on");
    document.body.classList.remove("gs-lock");
  }

  window.SMD_GOVSCHEMES = { open: open, close: close };
})();
