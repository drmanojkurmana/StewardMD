/* ============================================================================
   StewardMD — National Drug Database client + browser (Cloudflare Worker + D1)
   Composition-centric: search returns GENERICS; opening one shows its shared
   uses/side-effects (a property of the molecule, not the brand) and ALL its
   brands (brand → manufacturer + price), sortable by relevance / price.
   - Universal search: appends a "Drugs · national database" section (generics)
     as a sibling of #spResults (never touches the app's own render).
   - window.MEDDB.openList()/openComposition(): full-screen Drugs Database browser
     (also reachable from the sidebar).
   Lightweight, additive, graceful-offline. Only small JSON is fetched on demand.
   ========================================================================== */
(function () {
  "use strict";

  // Production API (Cloudflare Worker + D1). Dev fallback:
  // https://stewardmd-api.drmanojkurmana.workers.dev
  var API_BASE = "https://api.stewardmd.in";
  var MINLEN = 3, DEBOUNCE = 250, PAGE = 60;

  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  /* Monograph emphasis: bold dose/danger, italic monitoring — rendering only, data unchanged. */
  function emph(v, sec) { return (typeof window !== "undefined" && window.SMD_DRUGS_SAFETY && SMD_DRUGS_SAFETY.emphasise) ? SMD_DRUGS_SAFETY.emphasise(v, sec) : esc(v); }
  function inr(v) { return (v == null || v === "") ? "" : "₹" + v; }
  // Search-match highlight: escaped text with the typed substring marked. Name only, never animated.
  function hl(text, q) {
    var t = String(text == null ? "" : text), qq = String(q == null ? "" : q).trim();
    if (!qq) return esc(t);
    var i = t.toLowerCase().indexOf(qq.toLowerCase());
    if (i < 0) return esc(t);
    return esc(t.slice(0, i)) + '<mark class="db-hl">' + esc(t.slice(i, i + qq.length)) + "</mark>" + esc(t.slice(i + qq.length));
  }

  /* ---------------- fetch client ---------------- */
  function authHeaders() {
    var idP = Promise.resolve("");
    var acP = Promise.resolve("");
    try {
      if (window.SMD_SSO) idP = window.SMD_SSO.savedToken().catch(function () { return ""; });
    } catch (e) {}
    try {
      if (window.firebase && window.firebase.appCheck) {
        acP = window.firebase.appCheck().getToken(false).then(function (r) { return (r && r.token) || ""; }).catch(function () { return ""; });
      }
    } catch (e) {}
    return Promise.all([idP, acP]).then(function (pair) {
      var h = {};
      if (pair[0]) h["Authorization"] = "Bearer " + pair[0];
      if (pair[1]) h["X-Firebase-AppCheck"] = pair[1];
      return h;
    });
  }
  function api(path) {
    var controller = new AbortController();
    var timeoutId = setTimeout(function() { controller.abort(); }, 20000);
    return authHeaders().then(function (headers) {
      return fetch(API_BASE + path, { signal: controller.signal, headers: headers });
    }).then(function (r) { clearTimeout(timeoutId); return r.ok ? r.json() : null; }).catch(function () { clearTimeout(timeoutId); return null; });
  }
  var MEDAPI = {
    base: API_BASE,
    searchCompositions: function (q, limit) { return api("/search?q=" + encodeURIComponent(q || "") + "&limit=" + (limit || 20)).then(function (d) { return d || { results: [], unavailable: true }; }); },
    // Brand-name search — returns individual brands whose name matches q (e.g.
    // "pantocid"). Degrades to empty if the API predates the endpoint (404 → null).
    searchBrands: function (q, limit) { return api("/brand-search?q=" + encodeURIComponent(q || "") + "&limit=" + (limit || 12)).then(function (d) { return d || { results: [], unavailable: true }; }); },
    composition: function (name, sort, tier, limit, offset, q, form) {
      return api("/composition?name=" + encodeURIComponent(name) + "&sort=" + (sort || "relevance") + "&tier=" + (tier || "all") + "&limit=" + (limit || PAGE) + "&offset=" + (offset || 0) + (q ? "&q=" + encodeURIComponent(q) : "") + (form ? "&form=" + encodeURIComponent(form) : ""));
    },
    // A-to-Z browse of molecule names (composition only — no brands). Null if the deployed API
    // predates the endpoint, so the caller can fall back to the on-device formulary.
    compositions: function (letter, limit, offset) {
      return api("/compositions?letter=" + encodeURIComponent(letter || "A") + "&limit=" + (limit || 200) + "&offset=" + (offset || 0));
    },
    // Pharmacological class index + the molecules inside one class (browse by mechanism/class).
    classes: function (limit) { return api("/classes?limit=" + (limit || 1000)); },
    klass: function (name, limit, offset) {
      return api("/class?name=" + encodeURIComponent(name || "") + "&limit=" + (limit || 300) + "&offset=" + (offset || 0));
    },
    drug: function (id) { return api("/drug/" + encodeURIComponent(id)); },
    monograph: function (name) { return api("/monograph?name=" + encodeURIComponent(name)); },
    structured: function (name) { return api("/structured?name=" + encodeURIComponent(name)); },
    // Live total drug/brand count — /health returns {rows}. Memoized so the label never
    // goes stale again (falls back to the constant if the API is unreachable).
    _count: null,
    count: function () {
      var self = this;
      if (self._count != null) return Promise.resolve(self._count);
      return api("/health").then(function (d) { var n = d && typeof d.rows === "number" ? d.rows : null; if (n) self._count = n; return n; });
    }
  };

  /* ============================================================
   * Universal-search hook — composition results under #spResults
   * ============================================================ */
  var box = null, lastQ = "", timer = null;
  function ensureBox() {
    if (box) return box;
    var res = el("spResults"); if (!res || !res.parentNode) return null;
    box = document.createElement("div"); box.id = "smdBrandResults";
    res.parentNode.insertBefore(box, res.nextSibling);
    return box;
  }
  function suppressLocalEmpty(has) {
    var res = el("spResults"); if (!res) return;
    var e = res.querySelector(".sp-empty"); if (e) e.style.display = has ? "none" : "";
  }
  function clearBox() { if (box) box.innerHTML = ""; suppressLocalEmpty(false); }

  function compClass(comp, fallback) {
    if (fallback) return fallback;
    try {
      var g = typeof goldFor === "function" && goldFor(comp);   // bundled gold library first (1,530+ molecules)
      if (g && g.cls) return g.cls;
      var M = window.MEDDRUGS;
      if (!M || !M.findByName) return "";
      var d = M.findByName(comp) || (typeof clinicalKey === "function" && M.findByName(clinicalKey(comp)));
      return (d && d.cls) || "";
    } catch (e) { return ""; }
  }

  function renderSearch(data) {
    if (!ensureBox()) return;
    var list = (data && data.results) || [];
    suppressLocalEmpty(list.length > 0);
    if (!list.length) { box.innerHTML = ""; return; }
    var html = '<div class="sp-section-label">Drugs · national database</div>';
    list.forEach(function (r) {
      var cls = compClass(r.composition, r["class"]);
      var sub = [cls, (r.brands != null ? r.brands.toLocaleString() + " brands" : "")].filter(Boolean).join(" · ");
      html += '<div class="sp-card smddb-hit" data-comp="' + esc(r.composition) + '">' +
        '<div class="sp-card-top"><div><div class="sp-card-type">Generic - tap for brands &amp; prices</div><div class="sp-card-title">' + esc(r.composition) + '</div></div></div>' +
        '<div class="sp-card-desc">' + esc(sub) + '</div></div>';
    });
    box.innerHTML = html;
    box.querySelectorAll(".smddb-hit").forEach(function (c) {
      c.addEventListener("click", function (e) { e.stopPropagation(); MEDDB.openComposition(c.getAttribute("data-comp")); });
    });
  }
  function onInput(v) {
    lastQ = (v || "").trim();
    if (timer) clearTimeout(timer);
    if (lastQ.length < MINLEN) { clearBox(); return; }
    var q = lastQ;
    timer = setTimeout(function () {
      if (q !== lastQ) return;
      MEDAPI.searchCompositions(q).then(function (d) { if (q === lastQ) renderSearch(d); });
    }, DEBOUNCE);
  }

  /* ============================================================
   * Drugs Database — full-screen browser overlay (window.MEDDB)
   * ============================================================ */
  var root = null, q2 = "", t2 = null;
  var st = { name: null, sort: "relevance", tier: "all", info: null, brands: [], total: 0, offset: 0, loading: false, loadingMore: false, bq: "", compSeq: 0, bqSeq: 0 };
  var TIER_LABEL = { all: "", branded: "top-branded", generic: "top-generic" };
  var SORT_LABEL = { relevance: "Relevance", price_asc: "Price: Low to high", price_desc: "Price: High to low" };
  var SORT_SHORT = { relevance: "Relevance", price_asc: "Low to high", price_desc: "High to low" };
  var monoCache = {};
  var nppaBareCache = {};

  // Shared monochrome SVG icon accessor (window.ICONS catalog from home.js); guarded for
  // load order with an empty-string fallback. Keeps the Drugs Database (#dbOverlay) chrome
  // consistent with the rest of the app's icon set instead of stray emoji / ASCII glyphs.
  function dbIco(n, c) { return (window.ICONS && ICONS.get) ? ICONS.get(n, c || "db-ico") : ""; }

  function ensureRoot() {
    if (root) return root;
    injectCSS();
    root = document.createElement("div");
    root.id = "dbOverlay"; root.className = "db-overlay db-sheet";
    root.innerHTML =
      '<div class="db-top">' +
        '<div class="db-grab" id="dbGrab" aria-hidden="true"><i></i></div>' +
        '<button class="db-back" id="dbBack" aria-label="Back">' + dbIco("chev", "db-ico db-back-ic") + '<span>Back</span></button>' +
        '<div class="db-title" id="dbTitle">Drugs Database</div>' +
        '<button class="db-brandbtn" id="dbBrandBtn" style="display:none" aria-label="Available brands">' + dbIco("pills") + ' Brands</button>' +
        // The home button was removed (owner 2026-10-28). "‹ Back" steps back; the app's own
        // back gesture and tab bar leave the database.
      '</div>' +
      '<div class="db-body" id="dbBody"></div>' +
      '<div class="db-scrim" id="dbScrim"></div>' +
      '<aside class="db-drawer" id="dbDrawer" aria-label="Available brands">' +
        '<div class="db-dwh"><span class="db-dwt">' + dbIco("pills") + ' Available brands</span><button class="db-dwx" id="dbDwx" aria-label="Close brands">' + dbIco("close") + '</button></div>' +
        '<div class="db-dwbody" id="dbDwBody"></div>' +
      '</aside>';
    document.body.appendChild(root);
    root.querySelector("#dbBrandBtn").addEventListener("click", openDrawer);
    root.querySelector("#dbDwx").addEventListener("click", closeDrawer);
    root.addEventListener("click", function (e) {
      var row = pickCb && e.target && e.target.closest ? e.target.closest(".db-pick[data-pick-id]") : null;
      if (!row) return;
      var id = row.getAttribute("data-pick-id"), hit = null;
      for (var i = 0; i < st.brands.length; i++) if (String(st.brands[i].id) === id) { hit = st.brands[i]; break; }
      if (!hit) return;
      var cb = pickCb; pickCb = null;
      close();
      try { cb(hit); } catch (err) {}
    });
    root.querySelector("#dbScrim").addEventListener("click", closeDrawer);
    root.querySelector("#dbBack").addEventListener("click", function () {
      closeDrawer(); if (st.name) { st.name = null; renderList(); } else close();
    });
    attachSheetGestures();
    // The bar title fades in once the drug's own heading has scrolled under the bar.
    root.addEventListener("scroll", function (e) {
      var t = e.target; if (!t || !t.classList || !(t.classList.contains("db-body") || t.id === "dbMain")) return;
      if (!root.classList.contains("db-is-detail")) return;
      var g = t.querySelector(".db-gen, .db-bigt"), lim = g ? g.offsetTop + g.offsetHeight - 8 : 40;
      root.classList.toggle("db-scrolled", t.scrollTop > lim);
    }, true);
    return root;
  }
  function setTitle(t, showBack) {
    root.querySelector("#dbTitle").textContent = t;
    // A drug page shows its name as the big heading, and the phone list shows "Drugs" big: the bar title waits until
    // that heading scrolls under the bar (owner 2026-11-11: it said the name twice). iPad's split list has no big title.
    root.classList.toggle("db-is-detail", !!showBack || !isWide()); root.classList.remove("db-scrolled");
    // No top bar on a phone (owner 2026-11-11, "like CliniX and SurgX"): Back and Brands float over the page.
    root.classList.toggle("db-float", !isWide());
    // Lively Drugs v3: hub has no headbar at all (owner 2026-12-20, like SURGx/CliniX) —
    // Rx logo + Drugs + X disc in one compact row inside the wash; detail keeps floating Back/Brands.
    root.classList.toggle("db-hub", !showBack && !isWide());
    root.querySelector("#dbBack").style.visibility = "visible";
  }

  /* ---- dynamic drug-count label (never goes stale) ---- */
  function updateCount() {
    var el = root && root.querySelector("#dbCount"); if (!el) return;
    // When an offline copy is installed, show ITS row count (authoritative for offline).
    try {
      var off = window.SMD_OFFLINEDB;
      if (off && off.installed && off.installed()) { var info = off.info && off.info(); if (info && info.rowCount) { el.dataset.live = "1"; el.textContent = info.rowCount.toLocaleString("en-IN"); return; } }
    } catch (e) {}
    MEDAPI.count().then(function (n) { var e2 = root && root.querySelector("#dbCount"); if (e2 && n) { e2.dataset.live = "1"; e2.textContent = n.toLocaleString("en-IN"); } }).catch(function () {});
  }

  /* ---- A-to-Z molecule browse (the landing view; search-first left it looking empty) ----
   * Composition/molecule NAMES only — brands live inside a molecule, not in this list. Served by
   * /compositions; if that endpoint isn't deployed yet, or the device is offline, it degrades to
   * the on-device formulary so the screen still teaches something instead of showing nothing. */
  var AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  var az = { letter: "A", rows: [], more: false, offset: 0, loading: false, offline: false, seq: 0 };
  var AZ_PAGE = 200;
  function localMolecules(letter) {
    var out = [];
    try {
      ((window.MEDDRUGS && MEDDRUGS._list) || []).forEach(function (d) {
        var g = String(d.generic || "");
        if (g && g.charAt(0).toUpperCase() === letter) out.push({ composition: g.charAt(0).toUpperCase() + g.slice(1), "class": d.cls || "" });
      });
    } catch (e) {}
    out.sort(function (a, b) { return a.composition.localeCompare(b.composition); });
    return out;
  }
  function azStripHTML() {
    return '<div class="db-az">' + AZ.map(function (L) {
      return '<button class="db-azb' + (az.letter === L ? " on" : "") + '" data-az="' + L + '">' + L + "</button>";
    }).join("") + "</div>";
  }
  function azRowHTML(x, i) {
    var sub = x["class"] || "";
    return '<button class="db-comp" style="--i:' + Math.min(i || 0, 6) + '" data-comp="' + esc(x.composition) + '"><span class="db-comp-ic">' + dbIco("flask") + '</span>' +
      '<span class="db-comp-main"><span class="db-comp-name">' + esc(x.composition) + "</span>" +
      (sub ? '<span class="db-comp-sub">' + esc(sub) + "</span>" : "") + "</span>" +
      '<span class="db-chev">' + dbIco("chev") + "</span></button>";
  }
  function renderAZ() {
    var r = root && root.querySelector("#dbResults"); if (!r) return;
    var body;
    if (az.loading && !az.rows.length) body = '<div class="db-empty">Loading ' + esc(az.letter) + "…</div>";
    else if (!az.rows.length) body = '<div class="db-empty">No molecules listed under ' + esc(az.letter) + ".</div>";
    else body = az.rows.map(azRowHTML).join("") +
      (az.more ? '<button class="db-azmore" id="dbAzMore"' + (az.loading ? " disabled" : "") + ">" + (az.loading ? "Loading…" : "Show more") + "</button>" : "");
    r.innerHTML = browseTabsHTML() + '<div class="db-sec-l">' + dbIco("flask") + " Molecules A-Z" +
      (az.offline ? ' <span class="db-azoff">offline list</span>' : "") + "</div>" + azStripHTML() + body;
    bindBrowseTabs(r);
    r.querySelectorAll("[data-az]").forEach(function (b) {
      b.addEventListener("click", function () { azLoad(b.getAttribute("data-az"), true); });
    });
    r.querySelectorAll(".db-comp").forEach(function (b) {
      b.addEventListener("click", function () { openComposition(b.getAttribute("data-comp")); });
    });
    var more = r.querySelector("#dbAzMore"); if (more) more.addEventListener("click", function () { azLoad(az.letter, false); });
  }
  function azLoad(letter, fresh) {
    if (az.loading) return;
    if (fresh) { az.letter = letter; az.rows = []; az.offset = 0; az.more = false; az.offline = false; }
    az.loading = true; renderAZ();
    var seq = ++az.seq, want = az.letter, off = az.offset;
    MEDAPI.compositions(want, AZ_PAGE, off).then(function (d) {
      if (seq !== az.seq || q2.length >= MINLEN) return;
      az.loading = false;
      var rows = (d && d.results) || [];
      if (!rows.length && !az.rows.length) { az.rows = localMolecules(want); az.offline = true; az.more = false; }
      else { az.rows = az.rows.concat(rows); az.more = !!(d && d.more); az.offset = off + rows.length; }
      renderAZ();
    }).catch(function () {
      if (seq !== az.seq) return;
      az.loading = false;
      if (!az.rows.length) { az.rows = localMolecules(want); az.offline = true; az.more = false; }
      renderAZ();
    });
  }

  /* ---- Browse by CLASS / mechanism (how a doctor actually groups drugs: "Cephalosporins: 1st
   * generation", "Beta blocker- Cardioselective", "Calcium channel blockers- Dihydropyridines").
   * Served by /classes + /class over the catalogue's action_class column; degrades to the
   * on-device formulary grouped by its own class labels. */
  var cls = { list: [], sel: null, rows: [], more: false, offset: 0, loading: false, offline: false, seq: 0, q: "" };
  function localClasses() {
    var by = {};
    try {
      ((window.MEDDRUGS && MEDDRUGS._list) || []).forEach(function (d) {
        var c = String(d.cls || "").trim(); if (!c) return;
        (by[c] = by[c] || []).push({ composition: String(d.generic || "").replace(/^./, function (m) { return m.toUpperCase(); }), "class": c });
      });
    } catch (e) {}
    return by;
  }
  function localClassList() {
    var by = localClasses();
    return Object.keys(by).sort(function (a, b) { return a.localeCompare(b); })
      .map(function (n) { return { name: n, molecules: by[n].length }; });
  }
  function clsRowHTML(c, i) {
    return '<button class="db-comp" style="--i:' + Math.min(i || 0, 6) + '" data-cls="' + esc(c.name) + '"><span class="db-comp-ic">' + dbIco("pills") + "</span>" +
      '<span class="db-comp-main"><span class="db-comp-name">' + esc(c.name) + "</span>" +
      '<span class="db-comp-sub">' + (c.molecules != null ? esc(String(c.molecules)) + " molecule" + (c.molecules === 1 ? "" : "s") : "") + "</span></span>" +
      '<span class="db-chev">' + dbIco("chev") + "</span></button>";
  }
  function renderClasses() {
    var r = root && root.querySelector("#dbResults"); if (!r) return;
    var body;
    if (cls.sel) {
      var rows = cls.rows.length ? cls.rows.map(azRowHTML).join("") +
        (cls.more ? '<button class="db-azmore" id="dbClsMore"' + (cls.loading ? " disabled" : "") + ">" + (cls.loading ? "Loading…" : "Show more") + "</button>" : "")
        : (cls.loading ? '<div class="db-empty">Loading…</div>' : '<div class="db-empty">No molecules listed in this class.</div>');
      body = '<button class="db-clsback" id="dbClsBack">' + dbIco("chev", "db-ico db-back-ic") + " All classes</button>" +
        '<div class="db-sec-l">' + esc(cls.sel) + (cls.offline ? ' <span class="db-azoff">offline list</span>' : "") + "</div>" + rows;
    } else if (cls.loading && !cls.list.length) {
      body = '<div class="db-empty">Loading classes…</div>';
    } else {
      function clsBodyHtml() {
        var q = cls.q.toLowerCase();
        var shown = q ? cls.list.filter(function (c) { return c.name.toLowerCase().indexOf(q) >= 0; }) : cls.list;
        return '<div class="db-sec-l">' + dbIco("pills") + " Pharmacological classes" + (cls.offline ? ' <span class="db-azoff">offline list</span>' : "") +
          (shown.length ? ' <span class="db-azoff">' + shown.length + "</span>" : "") + "</div>" +
          (shown.length ? shown.map(clsRowHTML).join("") : '<div class="db-empty">No class matches “' + esc(cls.q) + '”.</div>');
      }
      body = '<div class="db-searchbar db-clsfilter">' + dbIco("search", "db-search-ic") +
          '<input id="dbClsQ" class="db-search" type="text" placeholder="Filter classes (e.g. cephalosporin, blocker)…" autocomplete="off" value="' + esc(cls.q) + '"></div>' +
        '<div id="dbClsOut">' + clsBodyHtml() + "</div>";
    }
    r.innerHTML = browseTabsHTML() + body;
    bindBrowseTabs(r);
    function bindClsRows(scope) {
      scope.querySelectorAll("[data-cls]").forEach(function (b) {
        b.addEventListener("click", function () { clsOpen(b.getAttribute("data-cls")); });
      });
    }
    var ci = r.querySelector("#dbClsQ");
    if (ci) {
      ci.addEventListener("keydown", function (e) { e.stopPropagation(); });
      ci.addEventListener("input", function () {
        cls.q = ci.value;
        var out = r.querySelector("#dbClsOut");
        if (out) { out.innerHTML = clsBodyHtml(); bindClsRows(out); return; }
        var pos = ci.selectionStart; renderClasses();
        var n = root.querySelector("#dbClsQ"); if (n) { try { n.focus(); n.setSelectionRange(pos, pos); } catch (e) {} }
      });
    }
    bindClsRows(r);
    r.querySelectorAll(".db-comp[data-comp]").forEach(function (b) {
      b.addEventListener("click", function () { openComposition(b.getAttribute("data-comp")); });
    });
    var back = r.querySelector("#dbClsBack");
    if (back) back.addEventListener("click", function () { cls.sel = null; cls.rows = []; cls.offset = 0; cls.more = false; renderClasses(); });
    var more = r.querySelector("#dbClsMore"); if (more) more.addEventListener("click", function () { clsOpen(cls.sel, false); });
  }
  function clsLoadList() {
    if (cls.list.length || cls.loading) { renderClasses(); return; }
    cls.loading = true; renderClasses();
    var seq = ++cls.seq;
    MEDAPI.classes(1000).then(function (d) {
      if (seq !== cls.seq) return;
      cls.loading = false;
      var rows = (d && d.results) || [];
      if (!rows.length) { cls.list = localClassList(); cls.offline = true; }
      else { cls.list = rows; cls.offline = false; }
      renderClasses();
    }).catch(function () {
      if (seq !== cls.seq) return;
      cls.loading = false; cls.list = localClassList(); cls.offline = true; renderClasses();
    });
  }
  function clsOpen(name, fresh) {
    if (cls.loading) return;
    if (fresh !== false) { cls.sel = name; cls.rows = []; cls.offset = 0; cls.more = false; }
    if (cls.offline) {   // offline: the class page comes from the same on-device grouping
      var by = localClasses(); cls.rows = by[name] || []; cls.more = false; renderClasses(); return;
    }
    cls.loading = true; renderClasses();
    var seq = ++cls.seq, off = cls.offset;
    MEDAPI.klass(name, 300, off).then(function (d) {
      if (seq !== cls.seq) return;
      cls.loading = false;
      var rows = (d && d.results) || [];
      cls.rows = cls.rows.concat(rows); cls.more = !!(d && d.more); cls.offset = off + rows.length;
      if (!cls.rows.length) { cls.rows = (localClasses()[name] || []); cls.offline = !!cls.rows.length; }
      renderClasses();
    }).catch(function () {
      if (seq !== cls.seq) return;
      cls.loading = false;
      if (!cls.rows.length) { cls.rows = (localClasses()[name] || []); cls.offline = true; }
      renderClasses();
    });
  }

  /* ---- browse mode: A-Z or by class ---- */
  var browseMode = "az";
  function browseTabsHTML() {
    return '<div class="db-btabs">' +
      '<button class="db-btab' + (browseMode === "az" ? " on" : "") + '" data-bmode="az">A-Z</button>' +
      '<button class="db-btab' + (browseMode === "class" ? " on" : "") + '" data-bmode="class">By class</button></div>';
  }
  function bindBrowseTabs(r) {
    r.querySelectorAll("[data-bmode]").forEach(function (b) {
      b.addEventListener("click", function () {
        var m = b.getAttribute("data-bmode"); if (m === browseMode) return;
        browseMode = m; renderBrowse(true);
      });
    });
  }
  function renderBrowse(fresh) {
    var r0 = root && root.querySelector("#dbResults"); if (r0) r0.classList.add("db-browsing");
    if (browseMode === "class") clsLoadList();
    else azLoad(az.letter, fresh !== false);
  }

  /* ---- adaptive layout: split view (option C) on wide screens, single pane (option A) otherwise ----
   * Wide = min-width 820px: iPads (either orientation), landscape phones, large foldables.
   * Only one of #dbBody / (#dbSide + #dbMain) exists at a time, so the shared IDs
   * (#dbSearch, #dbResults, #dbCount) keep resolving without duplication. */
  function isWide() { try { return !!(window.matchMedia && matchMedia("(min-width: 820px)").matches); } catch (e) { return false; } }
  function ensureSplit() {
    var b = root.querySelector("#dbBody");
    if (!b.querySelector("#dbSplit")) b.innerHTML = '<div class="db-split" id="dbSplit"><aside id="dbSide" aria-label="Browse molecules"></aside><main id="dbMain"></main></div>';
    b.classList.add("db-widebody");
  }
  function clearSplit() {
    var b = root.querySelector("#dbBody");
    if (b.querySelector("#dbSplit")) b.innerHTML = "";
    b.classList.remove("db-widebody");
  }
  function listHost() { if (isWide()) { ensureSplit(); return root.querySelector("#dbSide"); } clearSplit(); return root.querySelector("#dbBody"); }
  function detailHost() { if (isWide()) { ensureSplit(); return root.querySelector("#dbMain"); } clearSplit(); return root.querySelector("#dbBody"); }
  function renderMainPlaceholder() {
    var m = root.querySelector("#dbMain"); if (!m) return;
    m.innerHTML = '<div class="db-pick">' + dbIco("flask") + '<div><b>Select a molecule</b><div class="db-pick-s">Search or browse the list: details open here.</div></div></div>' + shortlistHTML();
    m.querySelectorAll("[data-pick]").forEach(function (x) { x.addEventListener("click", function () { openComposition(x.getAttribute("data-pick")); }); });
  }
  // iPad: the right side was empty until a drug was picked. The ward shortlist that the list only counts is laid out there by group.
  function shortlistHTML() {
    var by = {};
    try { ((window.MEDDRUGS && MEDDRUGS._list) || []).forEach(function (d) { var g = String(d.generic || "").trim(); if (g && d.cat) (by[d.cat] = by[d.cat] || []).push(g.charAt(0).toUpperCase() + g.slice(1)); }); } catch (e) {}
    var k = Object.keys(by); if (!k.length) return "";
    return '<div class="db-sec-l db-short-h">' + dbIco("pills") + " Ward shortlist</div>" + '<div class="db-short">' + k.map(function (c) {
      return '<section class="db-short-g"><h3>' + esc(c) + "</h3><div>" + by[c].map(function (n) { return '<button type="button" data-pick="' + esc(n) + '">' + esc(n) + "</button>"; }).join("") + "</div></section>";
    }).join("") + "</div>";
  }
  // Re-render the current view when crossing the breakpoint (rotation, fold, resize).
  function trackWide() {
    try {
      if (!window.matchMedia) return;
      var mq = matchMedia("(min-width: 820px)");
      var onChange = function () {
        if (!root || !root.classList.contains("on")) return;
        if (st.name) openComposition(st.name, st.sort, st.tier);
        else { st.name = null; renderList(); }
      };
      if (mq.addEventListener) mq.addEventListener("change", onChange);
      else if (mq.addListener) mq.addListener(onChange);
    } catch (e) {}
  }

  /* ---- list/search view ---- */
  /* Lively Drugs hub v6 (drgliv6): count-up real counts only, hub/browse only.
     Dose, strength, price and monograph values are never animated. */
  // Real counts immediately (owner 2026-12-21): count-up from 0 flashed "0 Ward molecules /
  // 0 Drug groups" on the phone. A count is a fact, not an animation: final value, first paint.
  function livelyCounts(scope) {
    Array.prototype.forEach.call(scope.querySelectorAll("[data-count]"), function (el) {
      var end = +el.getAttribute("data-count") || 0;
      el.textContent = end > 0 ? end.toLocaleString("en-IN") : "\u2014";
    });
  }
  function renderSideList() {
    var b = listHost();
    var ward = ((window.MEDDRUGS && MEDDRUGS._list) || []);
    var groups = {}; ward.forEach(function (d) { if (d.cat) groups[d.cat] = 1; });
    b.classList.add("db-liv2");
    b.innerHTML =
      '<section class="db-hero">' +
      (isWide() ? '' : '<div class="db-hero-top"><img class="db-rx-logo" src="data:image/webp;base64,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" alt="" aria-hidden="true"><h1 class="db-bigt db-lively-h">Drugs</h1><button class="db-hero-x" id="dbHeroX" aria-label="Close Drugs">' + dbIco("close") + '</button></div><p class="db-lede">Prescribe with <em>clarity.</em> Every molecule, brand and class.</p>') +
      '<div class="db-searchbar db-hero-search">' + dbIco("search", "db-search-ic") + '<input id="dbSearch" class="db-search" type="text" placeholder="Search drug or brand" aria-label="Search drug or brand, for example pantoprazole or augmentin" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search" value="' + esc(q2) + '">' +
      '<button type="button" class="db-search-cancel" id="dbSearchCancel">Cancel</button></div>' +
      '<div class="db-stats"><div class="db-stat-main"><b id="dbCount" data-count="0" aria-label="Indian brand count loading">—</b><span>Indian brands · live count</span></div>' +
      '<div><b data-count="' + ward.length + '">' + (ward.length ? ward.length.toLocaleString("en-IN") : "\u2014") + '</b><span>Ward shortlist</span></div>' +
      '<div><b data-count="' + Object.keys(groups).length + '">' + (Object.keys(groups).length ? Object.keys(groups).length.toLocaleString("en-IN") : "\u2014") + '</b><span>Drug groups</span></div></div></section>' +
      '<div class="db-note"><span class="db-note-dot" aria-hidden="true"></span>⚠ Adult dosing only. Child, pregnancy, severe kidney/liver disease: patient check stops standard dosing.</div>' +
      ((window.SMD_MONO_PLUS && SMD_MONO_PLUS.on()) ? '<div id="dbShelf"' + (q2.length >= MINLEN ? ' hidden' : '') + '>' + SMD_MONO_PLUS.shelfHTML() + '</div>' : '') +
      '<div id="dbResults" class="db-results"></div>';
    livelyCounts(b); updateCount();
    var hx = b.querySelector("#dbHeroX"); if (hx) hx.addEventListener("click", function () { close(); });
    var si = b.querySelector("#dbSearch");
    // Search mode (owner 2026-12-21): focused or typing, the hero/counts/note/shelf collapse
    // so results start under the sticky search field; Cancel restores the full home exactly.
    function setSearching(on) { b.classList.toggle("db-searching", !!on); if (on) { try { b.scrollTop = 0; } catch (e) {} } }
    if (q2) setSearching(true);
    si.addEventListener("focus", function () { setSearching(true); });
    si.addEventListener("blur", function () { setTimeout(function () { if (!si.value.trim()) setSearching(false); }, 120); });
    var sc = b.querySelector("#dbSearchCancel");
    if (sc) {
      sc.addEventListener("mousedown", function (e) { e.preventDefault(); });
      sc.addEventListener("click", function () { si.value = ""; onListInput(""); setSearching(false); si.blur(); });
    }
    si.addEventListener("input", function () { setSearching(true); onListInput(si.value); });
    si.addEventListener("keydown", function (e) { e.stopPropagation(); });
    if (q2.length >= MINLEN) runList(q2);
    else renderBrowse(true);                 // no query → the browser (A-Z or by class), never an empty screen
  }
  function renderList() {
    st.name = null; setTitle("Drugs", false);
    var bb = root.querySelector("#dbBrandBtn"); if (bb) bb.style.display = "none"; closeDrawer();
    if (window.SMD_MONO_PLUS && SMD_MONO_PLUS.mountChrome) { try { SMD_MONO_PLUS.mountChrome(root, null); } catch (e) {} }
    renderSideList();
    if (isWide()) renderMainPlaceholder();
  }
  function onListInput(v) {
    q2 = (v || "").trim();
    if (t2) clearTimeout(t2);
    var shelf = root.querySelector("#dbShelf"); if (shelf) shelf.hidden = q2.length >= MINLEN;   // smd_mono_plus Saved / Recent
    var r = root.querySelector("#dbResults");
    if (q2.length < MINLEN) { az.seq++; renderBrowse(true); return; }       // back to the browser as the query is cleared
    var q = q2;
    if (r) r.innerHTML = '<div class="db-empty">Searching…</div>';
    t2 = setTimeout(function () { if (q === q2) runList(q); }, DEBOUNCE);
  }
  function compCardHTML(x) {
    var cls = compClass(x.composition, x["class"]);
    var sub = [cls, (x.brands != null ? x.brands.toLocaleString() + " brands" : "")].filter(Boolean).join(" · ");
    return '<button class="db-comp" data-comp="' + esc(x.composition) + '" aria-label="Molecule ' + esc(x.composition) + '"><span class="db-comp-ic">' + dbIco("pills") + '</span><span class="db-comp-main"><span class="db-comp-name">' + hl(x.composition, q2) + ' <span class="db-kind">Molecule</span></span><span class="db-comp-sub">' + esc(sub) + (q2 && window.SMD_DRUGS_SAFETY ? ' · ' + esc(SMD_DRUGS_SAFETY.matchWhy(q2, x.composition, "Molecule")) : '') + '</span></span><span class="db-chev">' + dbIco("chev") + '</span></button>';
  }
  // Brand hit: brand name (carries the dose, e.g. "Pantocid 40 Tablet") on top,
  // composition + manufacturer/form/price underneath. Tapping opens its molecule.
  function brandHitHTML(bd) {
    var meta = [bd.manufacturer, bd.form, (bd.mrp != null ? inr(bd.mrp) : "")].filter(Boolean).join(" · ");
    return '<button class="db-comp db-brandhit' + (bd.discontinued ? " disc" : "") + '" data-comp="' + esc(bd.composition || "") + '">' +
      '<span class="db-comp-ic">' + dbIco("pills") + '</span><span class="db-comp-main">' +
        '<span class="db-comp-name">' + hl(bd.brand, q2) + ' <span class="db-kind">Brand</span>' + (bd.discontinued ? ' <span class="db-disc">discontinued</span>' : '') + '</span>' +
        '<span class="db-comp-sub"><b class="db-bh-comp">' + esc(bd.composition || "—") + '</b>' + (meta ? ' · ' + esc(meta) : '') + '</span>' +
      '</span><span class="db-chev">' + dbIco("chev") + '</span></button>';
  }
  // Local/offline search fallback: find matching molecules from the local clinical index or brand aliases.
  function localSearch(q) {
    try { return (window.MEDDRUGS && MEDDRUGS.searchIndex) ? (MEDDRUGS.searchIndex(q) || []) : []; }
    catch (e) { return []; }
  }
  // The bundled monograph library (offline-clinical.js → data/clinical-index.js, 1,645 molecules).
  // drugs.js only knows 109 molecules, so without this a drug we ship a full monograph for — the
  // reported case was a reserve antibiotic with no Indian brand — answered "No drugs match".
  // Never rejects: an unavailable index must cost us extra results, not the screen.
  function goldSearch(q, limit) {
    try {
      var O = window.SMD_OFFLINE_CLINICAL;
      if (!O || typeof O.search !== "function") return Promise.resolve([]);
      return O.search(q, limit || 20).catch(function () { return []; });
    } catch (e) { return Promise.resolve([]); }
  }
  // A molecule we hold a monograph for, rendered as a normal result row. `m` marks the ones that
  // also carry an openFDA monograph; the label says "monograph" rather than a brand count because
  // there are no brands to count — saying "0 brands" would read as "not available".
  function goldHitsHTML(q, rows, shownNames) {
    var seen = {};
    (shownNames || []).forEach(function (n) { seen[String(n).toLowerCase()] = 1; });
    var fresh = (rows || []).filter(function (x) {
      var k = String(x.n || "").toLowerCase();
      if (!k || seen[k]) return false;
      seen[k] = 1; return true;
    });
    if (!fresh.length) return "";
    return '<div class="db-sec-l">' + dbIco("flask") + ' Clinical monographs</div>' + fresh.map(function (x) {
      var sub = [x.c, x.d ? "draft monograph" : "monograph"].filter(Boolean).join(" · ");
      return '<button class="db-comp" data-comp="' + esc(x.n) + '"><span class="db-comp-ic">' + dbIco("pills") +
        '</span><span class="db-comp-main"><span class="db-comp-name">' + hl(x.n, q2) +
        '</span><span class="db-comp-sub">' + esc(sub) + '</span></span><span class="db-chev">' + dbIco("chev") + '</span></button>';
    }).join("");
  }
  // Nothing in the Indian brand catalogue and nothing in the monograph library. Say which of the two
  // it is rather than a bare "No drugs match": the commonest cause is a molecule not marketed in
  // India (the reported case was Oxandrolone), which a doctor otherwise reads as a broken search.
  function emptyHTML(q) {
    return '<div class="db-empty">No drugs match \u201c' + esc(q) + '\u201d.' +
      '<div class="db-empty-sub">Not in the Indian brand list and no StewardMD monograph yet. It may not be marketed in India. Check the spelling, or try the generic or INN name.</div></div>';
  }
  function wireCompButtons(r) {
    r.querySelectorAll(".db-comp").forEach(function (b) { b.addEventListener("click", function () { openComposition(b.getAttribute("data-comp")); }); });
  }
  function renderLocalHits(r, q, local, gold) {
    var brandHits = [], compHits = [], seen = {};
    var ql = (q || "").toLowerCase();
    local.forEach(function (x) {
      var gen = x.generic || "";
      if (!gen || seen[gen.toLowerCase()]) return;
      seen[gen.toLowerCase()] = 1;
      var matchedBrand = (x.brands || []).find(function (b) { return String(b).toLowerCase().indexOf(ql) >= 0; });
      if (matchedBrand) {
        brandHits.push({ brand: titleCase(matchedBrand), composition: gen, manufacturer: "", form: x.form || "", mrp: null });
      }
      compHits.push({ composition: gen, "class": x.cls || "" });
    });
    var html = "";
    if (brandHits.length) {
      html += '<div class="db-sec-l">' + dbIco("pills") + ' Brands matching “' + esc(q) + '”</div>' + brandHits.map(brandHitHTML).join("");
    }
    if (compHits.length) {
      html += '<div class="db-sec-l">' + dbIco("flask") + ' Molecules &amp; compositions</div>' + compHits.map(compCardHTML).join("");
    }
    html += goldHitsHTML(q, gold, brandHits.map(function (b) { return b.composition; }).concat(compHits.map(function (c) { return c.composition; })));
    r.innerHTML = html || emptyHTML(q);
    wireCompButtons(r);
  }
  function runList(q) {
    var r0 = root && root.querySelector("#dbResults"); if (r0) r0.classList.remove("db-browsing");
    // brand-name hits + molecule/composition hits in parallel; brands shown first
    // so doctors who type a brand (e.g. "pantocid") see the brand itself on top.
    // The bundled monograph library is searched alongside them, because the server searches the
    // Indian BRAND catalogue: a molecule nobody sells here has no row there and is invisible to it,
    // however complete our monograph is. Its answer never delays the render.
    Promise.all([MEDAPI.searchBrands(q, 12), MEDAPI.searchCompositions(q, 30)]).then(function (arr) {
      if (q !== q2 || (st.name && !isWide())) return;
      var r = root.querySelector("#dbResults"); if (!r) return;
      var brands = (arr[0] && arr[0].results) || [], comps = (arr[1] && arr[1].results) || [];
      if (!brands.length && !comps.length) {
        var local = localSearch(q);
        goldSearch(q).then(function (gold) {
          if (q !== q2) return;
          var r2 = root.querySelector("#dbResults"); if (!r2) return;
          if (local.length || gold.length) { renderLocalHits(r2, q, local, gold); return; }
          r2.innerHTML = emptyHTML(q);
        });
        // Show what is already in hand rather than a blank pane while the index loads.
        if (local.length) renderLocalHits(r, q, local, []);
        else r.innerHTML = '<div class="db-empty">Searching\u2026</div>';
        return;
      }
      var html = "";
      if (brands.length) html += '<div class="db-sec-l">' + dbIco("pills") + ' Brands matching “' + esc(q) + '”</div>' + brands.map(brandHitHTML).join("");
      if (comps.length) html += '<div class="db-sec-l">' + dbIco("flask") + ' Molecules &amp; compositions</div>' + comps.map(compCardHTML).join("");
      r.innerHTML = html;
      wireCompButtons(r);
      // The server answered, but it answered from brands. If the doctor typed the name of a molecule
      // we hold a monograph for and it is not among those rows, append it rather than let a reserve
      // drug look absent because nobody in India sells it.
      var shown = brands.map(function (b) { return b.composition; }).concat(comps.map(function (c) { return c.composition; }));
      goldSearch(q, 8).then(function (gold) {
        if (q !== q2) return;
        var r3 = root.querySelector("#dbResults"); if (!r3 || r3.innerHTML !== html) return;
        var extra = goldHitsHTML(q, exactish(q, gold), shown);
        if (!extra) return;
        r3.innerHTML = html + extra;
        wireCompButtons(r3);
      });
    }).catch(function () {
      if (q !== q2 || (st.name && !isWide())) return;
      var r = root.querySelector("#dbResults"); if (!r) return;
      var local = localSearch(q);
      goldSearch(q).then(function (gold) {
        if (q !== q2) return;
        var r2 = root.querySelector("#dbResults"); if (!r2) return;
        if (local.length || gold.length) { renderLocalHits(r2, q, local, gold); return; }
        r2.innerHTML = emptyHTML(q);
      });
      if (local.length) renderLocalHits(r, q, local, []);
    });
  }
  // When the server already answered, only a molecule the doctor plainly meant is worth appending:
  // the name matches the query exactly, or begins with it. A class or tag match would bury a good
  // brand list under loosely related molecules.
  function exactish(q, rows) {
    var nq = String(q || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!nq) return [];
    return (rows || []).filter(function (x) {
      var n = String(x.n || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      return n === nq || n.indexOf(nq + " ") === 0;
    });
  }

  // Resolve molecule detail when bare composition has no direct D1 row (e.g. "Tirzepatide")
  function resolveMoleculeDetail(name, seq) {
    var base = (typeof clinicalKey === "function") ? clinicalKey(name) : name;
    MEDAPI.searchCompositions(base, 8).then(function (res) {
      if (seq && seq !== st.compSeq) return;
      var hits = (res && res.results) || [];
      var withBrands = hits.filter(function (h) { return (h.brands || 0) > 0; });
      if (withBrands.length) {
        var top = withBrands[0];
        st._variantComp = top.composition;
        MEDAPI.composition(top.composition, st.sort, st.tier, PAGE, 0, st.bq).then(function (vd) {
          if (seq && seq !== st.compSeq) return;
          if (vd && vd.brands && vd.brands.length) {
            st.info = { composition: name, "class": vd["class"] || compClass(name, ""), action_class: vd.action_class, habit_forming: vd.habit_forming, ceilingPrice: vd.ceilingPrice, usPrice: vd.usPrice };
            st.total = vd.total || vd.brands.length;
            st.brands = sortBrands(vd.brands, st.sort);
            renderDetail();
            return;
          }
          fallbackMoleculeDetail(name);
        }).catch(function () { if (!seq || seq === st.compSeq) fallbackMoleculeDetail(name); });
        return;
      }
      fallbackMoleculeDetail(name);
    }).catch(function () { if (!seq || seq === st.compSeq) fallbackMoleculeDetail(name); });
  }

  function fallbackMoleculeDetail(name) {
    st.info = { composition: name, "class": compClass(name, "") };
    st.total = 0;
    st.brands = [];
    renderDetail();
  }

  /* ---- deterministic brand price sort ---- */
  function sortBrands(brands, sort) {
    var list = (brands || []).slice();
    if (sort !== "price_asc" && sort !== "price_desc") return list;
    var asc = sort === "price_asc";
    list.sort(function (a, b) {
      var av = (a && a.mrp != null && a.mrp !== "") ? Number(a.mrp) : NaN;
      var bv = (b && b.mrp != null && b.mrp !== "") ? Number(b.mrp) : NaN;
      var aOk = typeof av === "number" && isFinite(av);
      var bOk = typeof bv === "number" && isFinite(bv);
      if (aOk !== bOk) return aOk ? -1 : 1;
      if (aOk && av !== bv) return asc ? (av - bv) : (bv - av);
      return String((a && a.brand) || "").localeCompare(String((b && b.brand) || ""));
    });
    return list;
  }

  /* ---- composition detail view ---- */
  function openComposition(name, sort, tier) {
    try { if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("drugs_ddi") && !SMD_LAZY_BOOT.loaded("drugs_ddi")) SMD_LAZY_BOOT.load("drugs_ddi").catch(function () {}); } catch (e) {}
    ensureRoot();
    if (!root.classList.contains("on")) { root.classList.add("on"); document.body.classList.add("db-lock"); }
    if (st.name !== name) { st.bq = ""; st._variantComp = null; }
    st.name = name; st.sort = sort || "relevance"; st.tier = tier || "all"; st.info = null; st.brands = []; st.total = 0; st.offset = 0; st.loadingMore = false;
    setTitle(name, true);
    detailHost().innerHTML = '<div class="db-empty">Loading ' + esc(name) + '…</div>';
    if (isWide() && !root.querySelector("#dbSide #dbSearch")) renderSideList();
    loadComposition(true);
  }
  function loadComposition(first) {
    if (!first && st.loadingMore) return;
    if (first) { st.loading = true; } else { st.loadingMore = true; }
    var seq = first ? ++st.compSeq : st.compSeq;
    var reqSort = st.sort, reqTier = st.tier, reqName = st.name, reqBq = st.bq;
    var compName = (!first && st._variantComp) ? st._variantComp : reqName;
    MEDAPI.composition(compName, reqSort, reqTier, PAGE, st.offset, reqBq).then(function (d) {
      if (seq !== st.compSeq || reqName !== st.name) return;
      st.loading = false; st.loadingMore = false;
      if (!d || (compName !== d.composition && reqName !== d.composition)) {
        if (first) {
          resolveMoleculeDetail(reqName, seq);
          return;
        }
        return;
      }
      if (first) {
        st.info = d;
        st.total = d.total || 0;
        st.brands = sortBrands(d.brands || [], st.sort);
        renderDetail();
      } else {
        st.brands = sortBrands(st.brands.concat(d.brands || []), st.sort);
        if (st.sort === "price_asc" || st.sort === "price_desc") {
          var l = root.querySelector("#dbBrands");
          if (l) l.innerHTML = st.brands.map(brandHTML).join("");
          renderMore();
        } else {
          appendBrands(d.brands || []);
        }
      }
    }).catch(function () {
      if (seq !== st.compSeq || reqName !== st.name) return;
      st.loading = false; st.loadingMore = false;
      if (first) {
        resolveMoleculeDetail(reqName, seq);
      }
    });
  }
  function sortBtn(key, label) {
    var on = st.sort === key;
    return '<button type="button" class="db-sort' + (on ? " on" : "") + '" role="menuitemradio" aria-checked="' + (on ? "true" : "false") + '" data-sort="' + key + '">' +
      '<span class="db-sort-lbl">' + esc(label) + '</span>' +
      '<span class="db-sort-chk" aria-hidden="true">' + (on ? "&#10003;" : "") + '</span></button>';
  }
  function tierBtn(key, label) {
    var on = st.tier === key;
    return '<button type="button" class="db-tier' + (on ? " on" : "") + '" aria-pressed="' + (on ? "true" : "false") + '" data-tier="' + key + '">' + esc(label) + '</button>';
  }
  function brandHTML(b) {
    var meta = [b.form, b.pack, (b.priceDate || b.updatedAt ? "price " + (b.priceDate || b.updatedAt) : "price date not recorded")].filter(Boolean).join(" · ");
    // Pick mode (opened from BugCompass Start war): each brand is a real button that hands the brand back.
    if (pickCb) return '<button type="button" class="db-brand db-pick' + (b.discontinued ? " disc" : "") + '" data-pick-id="' + esc(String(b.id)) + '" aria-label="Use ' + esc(b.brand) + ' in the prescription">' +
      '<span class="db-brand-main"><span class="db-brand-name">' + esc(b.brand) + '</span>' +
      '<span class="db-brand-mfr">' + esc(b.manufacturer || "—") + '</span>' +
      (meta ? '<span class="db-brand-meta">' + esc(meta) + '</span>' : '') + '</span>' +
      '<span class="db-brand-price">' + (b.mrp != null ? esc(inr(b.mrp)) : '<span class="db-na">—</span>') + '</span></button>';
    return '<div class="db-brand' + (b.discontinued ? " disc" : "") + '">' +
      '<div class="db-brand-main"><div class="db-brand-name">' + esc(b.brand) + (b.discontinued ? ' <span class="db-disc">discontinued</span>' : '') + '</div>' +
      '<div class="db-brand-mfr">' + esc(b.manufacturer || "—") + '</div>' +
      (meta ? '<div class="db-brand-meta">' + esc(meta) + '</div>' : '') + '</div>' +
      '<div class="db-brand-price">' + (b.mrp != null ? esc(inr(b.mrp)) : '<span class="db-na">—</span>') + '</div>' +
      '</div>';
  }
  /* Drugs that have an interactive "how it works" figure (fig-viewer.js registry, prep/figures/figures.json) get a card, preset to the
     drug's class. Matching is on the generic's first word, else on the class text (a class phrase the figure lists). */
  function figButtons(ms) {
    return ms.slice(0, 3).map(function (m) {
      return '<button type="button" class="db-fig" data-f="' + esc(m.id) + '" data-q="' + esc(m.query || "") + '"><i class="db-fig-i" aria-hidden="true">&#9654;</i><span><b>' + esc(m.title) + '</b><small>' + esc(m.blurb) + '</small></span></button>';
    }).join("");
  }
  function figMatches(d) {
    var F = window.SMD_FIG; if (!F || !F.forDrugs) return [];
    var ms = F.forDrugs(d.composition);
    if (!ms.length) ms = F.matchText([d["class"], d.action_class].join(" "), 1);
    return ms;
  }
  function figCard(d) { return figButtons(figMatches(d)); }
  function wireFigButtons(host) {
    host.querySelectorAll(".db-fig").forEach(function (fg) { fg.addEventListener("click", function () { window.SMD_FIG.openFig(fg.getAttribute("data-f"), fg.getAttribute("data-q"), fg); }); });
  }
  /* The figure registry (prep/figures/figures.json) loads async, so on a cold open it is
   * usually not ready when the header renders and a drug that HAS an animated mechanism
   * silently shows no Play card. Re-check once it is ready and insert the same card into
   * its slot below the monograph (owner 2027-01-02: pictures always last). */
  function figCardLate(d) {
    var F = window.SMD_FIG;
    if (!F || typeof F.ready !== "function") return;
    var name = d.composition, cls = d["class"], act = d.action_class;
    F.ready().then(function () {
      if (!st.info || st.name !== name) return;
      var host = detailHost(); if (!host || host.querySelector(".db-fig")) return;
      var html = figButtons(figMatches({ composition: name, "class": cls, action_class: act }));
      if (!html) return;
      var slot = host.querySelector("#dbFigs");
      if (!slot) return;
      slot.innerHTML = html;
      wireFigButtons(host);
    });
  }
  function nppaItemLabel(cp) {
    if (!cp) return "";
    var parts = [];
    if (cp.strength) parts.push(String(cp.strength).trim());
    if (cp.form) {
      var f = String(cp.form).trim();
      parts.push(f.charAt(0).toUpperCase() + f.slice(1));
    }
    return parts.join(" ");
  }
  function nppaCeilingInner(cp) {
    if (!cp || cp.price == null || cp.price === "") return "";
    var num = Number(cp.price);
    if (!isFinite(num)) return "";
    var meta = [];
    if (cp.date) meta.push('<span class="db-nppa-nw">Notified ' + esc(cp.date) + '</span>');
    if (cp.soNo) meta.push('<span class="db-nppa-nw">S.O. ' + esc(cp.soNo) + '</span>');
    return '<b>' + esc(inr(cp.price)) + '</b>' +
      (cp.unit ? ' <span class="db-nppa-u">(' + esc(cp.unit) + ')</span>' : '') +
      (meta.length ? ' <span class="db-nppa-d">· ' + meta.join(' · ') + '</span>' : '');
  }
  function nppaCeilingLines(cp) {
    var list = Array.isArray(cp) ? cp : [cp];
    var lines = [];
    for (var i = 0; i < list.length; i++) {
      var inner = nppaCeilingInner(list[i]);
      if (!inner) continue;
      var lbl = (Array.isArray(cp) || (list[i] && list[i].strength)) ? nppaItemLabel(list[i]) : "";
      lines.push((lbl ? '<span class="db-nppa-f">' + esc(lbl) + ':</span> ' : "") + inner);
    }
    return lines;
  }
  function nppaCeilingHTML(cp) {
    var lines = nppaCeilingLines(cp);
    if (!lines.length) return "";
    return '<div class="db-nppa" id="dbNppaCeiling">NPPA ceiling price: ' + lines.join("<br>") + '</div>';
  }
  function nppaDrawerHTML(cp) {
    var list = Array.isArray(cp) ? cp : [cp];
    var rows = [];
    for (var i = 0; i < list.length; i++) {
      var inner = nppaCeilingInner(list[i]);
      if (!inner) continue;
      var lbl = nppaItemLabel(list[i]);
      rows.push('<div class="db-dw-nppa-row">' + (lbl ? '<span class="db-nppa-f">' + esc(lbl) + ':</span> ' : "") + inner + '</div>');
    }
    if (!rows.length) return "";
    return '<div class="db-dw-nppa" id="dbDwNppa" role="region" aria-label="NPPA ceiling price"><div class="db-dw-nppa-h">NPPA ceiling price</div>' + rows.join("") + '</div>';
  }
  /* ---- India / US price switch (flag smd_us_price, DEFAULT ON since 2026-12-22; "0" or ?usprice=0 hides it) ---- */
  function usPriceOn() {
    try { if (/[?&]usprice=0\b/.test(location.search)) return false; return localStorage.getItem("smd_us_price") !== "0"; } catch (e) { return true; }
  }
  function priceRegion() { try { return localStorage.getItem("smd_price_region") === "us" ? "us" : "in"; } catch (e) { return "in"; } }
  var FLAG_IN = '<svg class="db-flag" viewBox="0 0 24 16" aria-hidden="true"><path fill="#ff9933" d="M0 0h24v5.33H0z"/><path fill="#fff" d="M0 5.33h24v5.34H0z"/><path fill="#138808" d="M0 10.67h24V16H0z"/><circle cx="12" cy="8" r="1.9" fill="none" stroke="#000080" stroke-width=".7"/></svg>';
  var FLAG_US = '<svg class="db-flag" viewBox="0 0 24 16" aria-hidden="true"><path fill="#fff" d="M0 0h24v16H0z"/><path stroke="#b22234" stroke-width="1.23" d="M0 .62h24M0 3.08h24M0 5.54h24M0 8h24M0 10.46h24M0 12.92h24M0 15.38h24"/><path fill="#3c3b6e" d="M0 0h10.4v8.6H0z"/><path stroke="#fff" stroke-width=".9" stroke-dasharray=".9 1.3" d="M1.2 1.8h8.4M1.2 4.3h8.4M1.2 6.8h8.4"/></svg>';
  function usd(v) { var n = Number(v); return "$" + (n < 0.01 ? n.toFixed(4) : n.toFixed(2)); }
  // A combination prints each strength beside its own drug: the row order is alphabetical, the title's may not be.
  function usRowLabel(r, showName) {
    var names = String(r.name || "").split(" + "), st1 = String(r.strength || "").split(" + "), out;
    if (names.length > 1 && names.length === st1.length) out = names.map(function (n, i) { return n + " " + fmtStrengthTag(st1[i]); }).join(" + ");
    else out = (showName || names.length > 1 ? r.name + " " : "") + fmtStrengthTag(r.strength);
    out += " " + r.form;
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  function usPriceHTML(up) {
    var rows = ((up && up.rows) || []).filter(function (r) { return r && isFinite(Number(r.price)) && Number(r.price) > 0; });
    if (!rows.length) return '<p class="db-us-none">No US price found for this drug. US prices cover tablets and capsules only.</p>';
    var names = {}, nNames = 0;
    rows.forEach(function (r) { if (!names[r.name]) { names[r.name] = 1; nNames++; } });
    rows = rows.slice().sort(function (a, b) {
      return strengthNum(a.strength) - strengthNum(b.strength) || String(a.form).localeCompare(String(b.form)) ||
        (a.kind === b.kind ? 0 : a.kind === "generic" ? -1 : 1) || String(a.brand).localeCompare(String(b.brand));
    });
    var li = rows.map(function (r, i) {
      var unit = /capsule/.test(r.form) ? "capsule" : "tablet";
      return '<li' + (i >= 6 ? ' class="db-us-x" hidden' : '') + '><span class="db-us-l"><b>' + esc(r.kind === "brand" ? r.brand : "Generic") + '</b><span>' + esc(usRowLabel(r, nNames > 1)) + '</span></span>' +
        '<span class="db-us-p"><b>' + esc(usd(r.price)) + '</b><span>per ' + unit + '</span></span></li>';
    }).join("");
    return '<ul class="db-us-list">' + li + '</ul>' +
      (rows.length > 6 ? '<button type="button" class="db-us-more">Show all ' + rows.length + ' US prices</button>' : '') +
      '<p class="db-us-note">Average paid by US Medicaid in ' + esc(up.year) + ', including the pharmacy fee and before rebates. This is not what a patient pays, and Indian MRP is per pack, so do not compare the two directly.</p>';
  }
  // Brands drawer only. Prescribing (pick mode) never gets the switch: it must hand back an Indian brand.
  function priceSwitchHTML(d, indiaHTML) {
    if (!usPriceOn() || pickCb) return indiaHTML;
    var us = priceRegion() === "us";
    function btn(k, flag, label) {
      return '<button type="button" class="db-reg" data-region="' + k + '" aria-pressed="' + ((k === "us") === us) + '">' + flag + '<span>' + label + '</span></button>';
    }
    return '<div class="db-price" id="dbPrice"><div class="db-regs" role="group" aria-label="Show prices for">' + btn("in", FLAG_IN, "India") + btn("us", FLAG_US, "US") + '</div>' +
      '<div id="dbPriceIn"' + (us ? ' hidden' : '') + '>' + indiaHTML + '</div>' +
      '<div id="dbPriceUs"' + (us ? '' : ' hidden') + '>' + usPriceHTML(d.usPrice) + '</div></div>';
  }
  function wirePriceSwitch(host) {
    var box = host.querySelector("#dbPrice"); if (!box) return;
    box.addEventListener("click", function (e) {
      var b = e.target.closest(".db-reg");
      if (b) {
        var k = b.getAttribute("data-region");
        try { localStorage.setItem("smd_price_region", k); } catch (x) {}
        box.querySelectorAll(".db-reg").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
        box.querySelector("#dbPriceIn").hidden = k !== "in";
        box.querySelector("#dbPriceUs").hidden = k !== "us";
      } else if (e.target.closest(".db-us-more")) {
        var xs = box.querySelectorAll(".db-us-x");
        xs.forEach(function (x) { x.hidden = false; });
        e.target.closest(".db-us-more").remove();
        xs[0].tabIndex = -1; xs[0].focus();
      }
    });
  }
  function hasInlineStrength(comp) {
    return /\([^)]*\d/.test(String(comp || ""));
  }
  function fmtStrengthTag(s) {
    return String(s || "").trim().replace(/(\d+(?:\.\d+)?)\s*(mg|mcg|ug|gm|g|ml|iu|%)\b/gi, function (_, n, u) {
      return n + " " + u.toLowerCase();
    });
  }
  function strengthNum(s) {
    var m = String(s || "").match(/(\d+(?:\.\d+)?)\s*(mg|mcg|ug|gm|g)/i);
    if (!m) return 999999;
    var v = parseFloat(m[1]), u = m[2].toLowerCase();
    if (u === "g" || u === "gm") v *= 1000;
    else if (u === "mcg" || u === "ug") v *= 0.001;
    return v;
  }
  function hasModifiedReleaseBrands(brands) {
    for (var i = 0; i < (brands || []).length; i++) {
      var b = brands[i];
      if (/\b(sr|er|pr|xl|mr|cr|sustained|extended|modified)\b/i.test([b.brand, b.form, b.pack].join(" "))) return true;
    }
    return false;
  }
  function resolveBareCeilingPrice(d) {
    if (!d || !d.composition || d.ceilingPrice) return;
    var comp = String(d.composition).trim();
    if (!comp || hasInlineStrength(comp) || /\s\+\s/.test(comp)) return;
    if (Object.prototype.hasOwnProperty.call(nppaBareCache, comp)) {
      if (nppaBareCache[comp]) applyResolvedCeiling(comp, nppaBareCache[comp]);
      return;
    }
    var reBase = new RegExp("^" + comp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\(([^)]+)\\)$", "i");
    MEDAPI.searchCompositions(comp, 25).then(function (res) {
      var hits = ((res && res.results) || []).filter(function (h) {
        var m = h && h.composition && String(h.composition).match(reBase);
        return !!(m && /\d/.test(m[1]));
      });
      if (!hits.length) { nppaBareCache[comp] = null; return; }
      hits.sort(function (a, b) { return (b.brands || 0) - (a.brands || 0); });
      var top = hits.slice(0, 4);
      var reqs = [];
      var wantMR = hasModifiedReleaseBrands(st.brands);
      top.forEach(function (h, idx) {
        var sm = String(h.composition).match(reBase);
        var stLabel = fmtStrengthTag(sm ? sm[1] : "");
        var baseP = MEDAPI.composition(h.composition, "relevance", "all", 1, 0).then(function (vd) {
          return { strength: stLabel, cp: vd && vd.ceilingPrice, defForm: "tablet" };
        }).catch(function () { return null; });
        reqs.push(baseP);
        if (wantMR && idx < 2) {
          reqs.push(Promise.all([
            baseP,
            MEDAPI.composition(h.composition, "relevance", "all", 1, 0, "", "Modified Release Tablet").catch(function () { return null; })
          ]).then(function (pair) {
            var baseRes = pair[0], vd = pair[1];
            var cp = vd && vd.ceilingPrice;
            if (!cp) return null;
            var bc = baseRes && baseRes.cp;
            if (!Array.isArray(cp) && !Array.isArray(bc) && bc && !cp.form && bc.price === cp.price && (bc.unit || "") === (cp.unit || "") && (bc.soNo || "") === (cp.soNo || "")) {
              return null;
            }
            return { strength: stLabel, cp: cp, defForm: "modified release tablet" };
          }));
        }
      });
      Promise.all(reqs).then(function (results) {
        var out = [], seen = {};
        results.forEach(function (item) {
          if (!item || !item.cp) return;
          var arr = Array.isArray(item.cp) ? item.cp : [item.cp];
          arr.forEach(function (c) {
            if (!c || c.price == null || c.price === "" || !isFinite(Number(c.price))) return;
            var frm = c.form || item.defForm || "";
            var key = [item.strength, frm, c.price, c.unit || "", c.soNo || ""].join("|");
            if (seen[key]) return;
            seen[key] = 1;
            out.push({ strength: item.strength, form: frm, price: c.price, unit: c.unit || "", soNo: c.soNo || "", date: c.date || "", source: c.source || "" });
          });
        });
        out.sort(function (a, b) {
          var ds = strengthNum(a.strength) - strengthNum(b.strength);
          if (ds !== 0) return ds;
          return String(a.form || "").localeCompare(String(b.form || ""));
        });
        nppaBareCache[comp] = out.length ? out : null;
        if (out.length) applyResolvedCeiling(comp, out);
      });
    }).catch(function () {});
  }
  function applyResolvedCeiling(comp, cp) {
    if (!st.info || st.name !== comp) return;
    st.info.ceilingPrice = cp;
    var host = detailHost();
    if (host) {
      var existing = host.querySelector("#dbNppaCeiling");
      var html = nppaCeilingHTML(cp);
      if (html) {
        if (existing) existing.outerHTML = html;
        else {
          var head = host.querySelector(".db-head");
          if (head) head.insertAdjacentHTML("afterend", html);
        }
      }
    }
    var dw = root && root.querySelector("#dbDwBody");
    if (dw) {
      var dwe = dw.querySelector("#dbDwNppa");
      var dwh = nppaDrawerHTML(cp);
      if (dwh) {
        if (dwe) dwe.outerHTML = dwh;
        else {
          var bh = dw.querySelector(".db-brands-h");
          if (bh) bh.insertAdjacentHTML("beforebegin", dwh);
        }
      }
    }
  }
  function closeSortMenu() {
    if (!root) return;
    var m = root.querySelector("#dbSortMenu"), b = root.querySelector("#dbSortBtn");
    if (m) m.hidden = true;
    if (b) b.setAttribute("aria-expanded", "false");
  }
  function syncDrawerControls() {
    var dw = root && root.querySelector("#dbDwBody");
    if (!dw) return;
    dw.querySelectorAll(".db-tier").forEach(function (x) {
      var on = x.getAttribute("data-tier") === st.tier;
      x.classList.toggle("on", on);
      x.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var sb = dw.querySelector("#dbSortBtn");
    if (sb) {
      var sl = sb.querySelector(".db-sort-btn-txt");
      if (sl) sl.textContent = "Sort: " + (SORT_SHORT[st.sort] || "Relevance");
      sb.setAttribute("aria-label", "Sort brands, currently " + (SORT_LABEL[st.sort] || "Relevance"));
    }
    dw.querySelectorAll(".db-sort").forEach(function (x) {
      var on = x.getAttribute("data-sort") === st.sort;
      x.classList.toggle("on", on);
      x.setAttribute("aria-checked", on ? "true" : "false");
      var chk = x.querySelector(".db-sort-chk");
      if (chk) chk.innerHTML = on ? "&#10003;" : "";
    });
  }
  function renderDetail() {
    var d = st.info, b = detailHost();
    if (!d.ceilingPrice && nppaBareCache[d.composition]) d.ceilingPrice = nppaBareCache[d.composition];
    var cls = compClass(d.composition, d["class"]);
    var chips = [cls, d.action_class].filter(Boolean).map(function (c) { return '<span class="db-chip">' + esc(c) + '</span>'; }).join("");
    var brandsBody = st.brands.length ? st.brands.map(brandHTML).join("")
      : '<div class="db-empty">No ' + (TIER_LABEL[st.tier] ? TIER_LABEL[st.tier] + " " : "") + 'brands listed for this generic.</div>';
    var cnt = st.total ? st.total.toLocaleString() : st.brands.length;
    var cntLabel = cnt + (Number(st.total || st.brands.length) === 1 ? " brand" : " brands");
    // monograph + footer disclaimer in the main body (no top banner)
    b.innerHTML =
      '<div class="db-head"><div class="db-gen">' + esc(d.composition) + '</div><div class="db-chips">' + chips + '</div>' +
        ((window.SMD_RENAL_DOSE && SMD_RENAL_DOSE.buttonHTML) ? SMD_RENAL_DOSE.buttonHTML(d.composition) : '') +
        ((window.SMD_DOSECALC && SMD_DOSECALC.buttonHTML) ? SMD_DOSECALC.buttonHTML(d.composition) : '') +
        ((window.SMD_MONO_PLUS && SMD_MONO_PLUS.on()) ? SMD_MONO_PLUS.headHTML(d.composition) : '') + '</div>' +
      nppaCeilingHTML(d.ceilingPrice) +
      (d.habit_forming ? '<div class="db-hf">Habit forming: <b>' + esc(d.habit_forming) + '</b></div>' : '') +
      '<div id="dbMono" class="db-mono"><div class="db-soon">Loading prescribing details…</div></div>' +
      // Owner 2027-01-02: pictures and animations always last, never above the main parts.
      '<div id="dbFigs">' + figCard(d) + '</div>';
    if (window.SMD_MONO_PLUS && SMD_MONO_PLUS.on()) { try { SMD_MONO_PLUS.pushRecent(d.composition); } catch (e) {} }
    wireFigButtons(b);
    figCardLate(d);
    // Shared pictures and animations for this drug and its class, from the one Image Library bank (owner 2026-11-23).
    if (window.SMD_IMGLIB && SMD_IMGLIB.strip) {
      var nm = d.composition;
      SMD_IMGLIB.strip(b, [d.composition, cls, d["class"]]).then(function () {
        if (!st.info || st.info.composition !== nm) { var s0 = b.querySelector(":scope > .igl-strip"); if (s0) s0.remove(); }
      });
    }
    // brands (all filters + sorts preserved) -> right-side slide-in drawer
    var dw = root.querySelector("#dbDwBody");
    dw.innerHTML = priceSwitchHTML(d,
      '<div class="db-dwsearch">' + dbIco("search", "db-dwsearch-ic") + '<input id="dbBrandQ" class="db-dwsearch-i" type="text" placeholder="Search brands by name…" autocomplete="off" value="' + esc(st.bq) + '"></div>' +
      '<div class="db-filters" role="group" aria-label="Filter brands by manufacturer tier"><span class="db-filt-l">Show</span>' + tierBtn("all", "All") + tierBtn("branded", "Top branded") + tierBtn("generic", "Top generic") + '</div>' +
      nppaDrawerHTML(d.ceilingPrice) +
      '<div class="db-brands-h"><span class="db-brands-cnt" role="status" aria-atomic="true">' + cntLabel + '</span>' +
        '<div class="db-sort-wrap" id="dbSortWrap">' +
          '<button type="button" class="db-sort-btn" id="dbSortBtn" aria-haspopup="menu" aria-expanded="false" aria-label="Sort brands, currently ' + esc(SORT_LABEL[st.sort] || "Relevance") + '">' +
            '<span class="db-sort-btn-txt">Sort: ' + esc(SORT_SHORT[st.sort] || "Relevance") + '</span>' +
            dbIco("chev", "db-ico db-sort-chev") +
          '</button>' +
          '<div class="db-sort-menu" id="dbSortMenu" role="menu" aria-label="Sort brands" hidden>' +
            sortBtn("relevance", "Relevance") +
            sortBtn("price_asc", "Price: Low to high") +
            sortBtn("price_desc", "Price: High to low") +
          '</div>' +
        '</div>' +
      '</div>' +
      (pickCb ? '<div class="db-pick-hint">Tap a brand to use it in your prescription</div>' : '') +
      '<div id="dbBrands" class="db-brand-list">' + brandsBody + '</div>' +
      '<div id="dbMore"></div>');
    wirePriceSwitch(dw);
    var bqi = dw.querySelector("#dbBrandQ");
    if (bqi) {
      bqi.addEventListener("keydown", function (e) { e.stopPropagation(); });
      bqi.addEventListener("input", function () {
        var v = bqi.value.trim();
        if (st._bqt) clearTimeout(st._bqt);
        st._bqt = setTimeout(function () { if (v !== st.bq) { st.bq = v; reloadBrands(); } }, DEBOUNCE);
      });
    }
    var sbtn = dw.querySelector("#dbSortBtn"), smenu = dw.querySelector("#dbSortMenu");
    if (sbtn && smenu) {
      sbtn.addEventListener("click", function (e) {
        e.stopPropagation();
        var open = smenu.hidden;
        smenu.hidden = !open;
        sbtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          var act = smenu.querySelector(".db-sort.on") || smenu.querySelector(".db-sort");
          if (act) try { act.focus(); } catch (x) {}
        }
      });
      smenu.addEventListener("keydown", function (e) {
        var items = Array.prototype.slice.call(smenu.querySelectorAll(".db-sort"));
        var idx = items.indexOf(document.activeElement);
        if (e.key === "Escape") { e.stopPropagation(); closeSortMenu(); try { sbtn.focus(); } catch (x) {} }
        else if (e.key === "ArrowDown" && items.length) { e.preventDefault(); items[(idx + 1) % items.length].focus(); }
        else if (e.key === "ArrowUp" && items.length) { e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
      });
    }
    dw.querySelectorAll(".db-sort").forEach(function (x) {
      x.addEventListener("click", function (e) {
        e.stopPropagation();
        var s = x.getAttribute("data-sort");
        closeSortMenu();
        if (s && s !== st.sort) {
          st.sort = s;
          syncDrawerControls();
          reloadBrands();
        }
      });
    });
    dw.querySelectorAll(".db-tier").forEach(function (x) {
      x.addEventListener("click", function () {
        var tt = x.getAttribute("data-tier");
        if (tt && tt !== st.tier) {
          st.tier = tt;
          syncDrawerControls();
          reloadBrands();
        }
      });
    });
    // glowing "Available brands (N)" button in the header
    var bb = root.querySelector("#dbBrandBtn");
    // A molecule with no Indian brand (a reserve antibiotic, an IV-only salt) is not "unavailable",
    // and a glowing pill reading "Available brands 0" says exactly that. Hide it when there is
    // nothing behind it rather than advertise a zero.
    var nBrands = st.total || st.brands.length || 0;
    if (bb) {
      if (!nBrands) { bb.style.display = "none"; }
      else { bb.style.display = ""; bb.setAttribute("aria-label", cnt + (nBrands === 1 ? " brand" : " brands") + " available"); bb.innerHTML = dbIco("pills") + '<span class="db-bb-lbl"><b>' + cnt + '</b>' + (nBrands === 1 ? " brand" : " brands") + '</span>'; }
    }
    // Save sits beside Brands as a bookmark; Renal dose / Dose for a patient join the page's action row.
    if (window.SMD_MONO_PLUS && SMD_MONO_PLUS.mountChrome) { try { SMD_MONO_PLUS.mountChrome(root, d.composition); } catch (e) {} }
    if (dwOpen) openDrawer();
    loadStructured(d.composition);
    resolveBareCeilingPrice(d);
    renderMore();
  }

  var MONO_SECS = [["Indications", "indication"], ["Dosage & administration", "dosage"],
    ["Renal / hepatic & special populations", "specific_pop"], ["Pregnancy & lactation", "pregnancy"],
    ["Adverse effects", "adverse"], ["Interactions (incl. alcohol)", "interactions"],
    ["Warnings & monitoring", "warnings"], ["Forms & strengths", "forms"]];
  function loadMonograph(name) {
    var c = root.querySelector("#dbMono"); if (!c) return;
    if (monoCache[name] !== undefined) { renderMono(c, monoCache[name]); return; }
    clinicalLookup(MEDAPI.monograph, name).then(function (resp) {   // strength-stripped base retry (see clinicalKey)
      monoCache[name] = resp || null;
      if (st.name === name) { var cc = root.querySelector("#dbMono"); if (cc) renderMono(cc, resp || null); }
    });
  }
  function sectionsHTML(mono, openKeys) {
    var html = '<div class="db-msrc">℞ <b>' + esc(mono.source || "openFDA") + '</b><span>Verify against local guidance. Decision support only.</span></div>';
    MONO_SECS.forEach(function (s) {
      var v = mono[s[1]]; if (!v) return; var op = openKeys[s[1]];
      html += '<div class="db-msec db-msec-' + s[1] + '"><button class="db-msec-h' + (op ? " open" : "") + '">' + esc(s[0]) + '<span class="db-msec-x">' + dbIco("chev") + '</span></button>' +
        '<div class="db-msec-b"' + (op ? "" : ' style="display:none"') + '>' + emph(v, s[1]) + '</div></div>';
    });
    return html;
  }
  function wireToggles(c) {
    c.querySelectorAll(".db-msec-h").forEach(function (h) {
      h.addEventListener("click", function () {
        var b = h.nextElementSibling, hidden = b.style.display === "none";
        b.style.display = hidden ? "" : "none"; h.classList.toggle("open", hidden);
        // Chevron orientation is driven by the `.open` class via CSS rotation (no glyph swap).
      });
    });
  }
  function renderMono(c, resp) {
    if (!resp || !resp.found) { c.innerHTML = '<div class="db-mono-none">No prescribing monograph for this molecule yet (India-only or not matched). Brand &amp; price data below.</div>'; return; }
    if (resp.combo) {
      var html = '<div class="db-msrc">Combination product: prescribing details shown per component. Verify against local guidance.</div>';
      (resp.components || []).forEach(function (comp) {
        html += '<div class="db-cmono"><div class="db-cmono-h">' + dbIco("pills") + ' ' + esc(comp.name) + '</div>' +
          (comp.monograph ? sectionsHTML(comp.monograph, { indication: 1 }) : '<div class="db-mono-none">No monograph available for this component yet.</div>') +
          '</div>';
      });
      c.innerHTML = html; wireToggles(c); return;
    }
    c.innerHTML = sectionsHTML(resp.monograph, { indication: 1, dosage: 1 });
    wireToggles(c);
  }
  function appendBrands(arr) {
    var c = root.querySelector("#dbBrands"); if (!c) return;
    c.insertAdjacentHTML("beforeend", arr.map(brandHTML).join(""));
    renderMore();
  }
  function renderMore() {
    var m = root.querySelector("#dbMore"); if (!m) return;
    if (!st.brands.length) { m.innerHTML = ""; return; }
    if (st.brands.length < st.total) {
      m.innerHTML = '<button class="db-more" id="dbMoreBtn">Load more (' + (st.total - st.brands.length).toLocaleString() + ' more)</button>';
      m.querySelector("#dbMoreBtn").addEventListener("click", function () { st.offset = st.brands.length; loadComposition(false); m.innerHTML = '<div class="db-empty">Loading…</div>'; });
    } else m.innerHTML = '<div class="db-allshown">All ' + st.brands.length.toLocaleString() + ' brands shown</div>';
  }

  // Re-query only the brand list for the drawer's search, tier filter, and sort controls.
  // Replaces the list in place (keeps the search input focused); race-safe via monotonic
  // bqSeq so a slower earlier response can't clobber a newer sort, tier, or search.
  function reloadBrands() {
    var seq = ++st.bqSeq;
    var reqName = st.name, reqSort = st.sort, reqTier = st.tier, myq = st.bq;
    st.offset = 0; st.loadingMore = false;
    var list = root.querySelector("#dbBrands"); if (list) list.innerHTML = '<div class="db-empty">Updating…</div>';
    var more = root.querySelector("#dbMore"); if (more) more.innerHTML = "";
    var compName = st._variantComp || reqName;
    MEDAPI.composition(compName, reqSort, reqTier, PAGE, 0, myq).then(function (d) {
      if (seq !== st.bqSeq || reqName !== st.name || !d) return;
      st.total = d.total || 0;
      st.brands = sortBrands(d.brands || [], st.sort);
      var l = root.querySelector("#dbBrands");
      if (l) l.innerHTML = st.brands.length ? st.brands.map(brandHTML).join("")
        : '<div class="db-empty">No ' + (TIER_LABEL[st.tier] ? TIER_LABEL[st.tier] + " " : "") + 'brands' + (st.bq ? ' match “' + esc(st.bq) + '”' : ' listed') + '.</div>';
      var h = root.querySelector(".db-brands-cnt");
      var n = st.total || st.brands.length;
      if (h) h.textContent = (st.total ? st.total.toLocaleString() : st.brands.length) + (n === 1 ? " brand" : " brands");
      renderMore();
    }).catch(function () {
      if (seq !== st.bqSeq || reqName !== st.name) return;
      var l = root.querySelector("#dbBrands");
      if (l) l.innerHTML = '<div class="db-empty">Couldn\'t load brands right now. Please try again.</div>';
    });
  }

  function openList(q) {
    try { if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("drugs_ddi") && !SMD_LAZY_BOOT.loaded("drugs_ddi")) SMD_LAZY_BOOT.load("drugs_ddi").catch(function () {}); } catch (e) {}
    ensureRoot();
    if (st.name) st.name = null;
    if (typeof q === "string" && q.trim()) {
      q2 = q.trim();
    }
    root.style.transform = "";
    root.classList.add("on"); document.body.classList.add("db-lock");
    renderList();
  }
  function close() { pickCb = null; if (root) { closeDrawer(); var bb = root.querySelector("#dbBrandBtn"); if (bb) bb.style.display = "none"; if (window.SMD_MONO_PLUS && SMD_MONO_PLUS.mountChrome) { try { SMD_MONO_PLUS.mountChrome(root, null); } catch (e) {} } root.classList.remove("on"); document.body.classList.remove("db-lock"); root.style.transform = ""; } }
  // Demo-A sheet gesture: 1:1 drag on the grab handle dismisses, with rubber-band resistance.
  function attachSheetGestures() {
    if (!root) return;
    var grab = root.querySelector("#dbGrab");
    if (!grab || grab._dbBound) return; grab._dbBound = true;
    var y0 = 0, dy = 0, drag = false;
    grab.addEventListener("pointerdown", function (e) { drag = true; y0 = e.clientY; dy = 0; try { grab.setPointerCapture(e.pointerId); } catch (x) {} });
    grab.addEventListener("pointermove", function (e) { if (!drag) return; dy = Math.max(0, e.clientY - y0); root.style.transform = dy ? ("translateY(" + (dy * 0.7) + "px)") : ""; });
    grab.addEventListener("pointerup", function () { drag = false; if (dy > 90) { try { window.SMD_HAPTICS && SMD_HAPTICS.selection(); } catch (x) {} close(); } else { root.style.transform = ""; } dy = 0; });
    grab.addEventListener("pointercancel", function () { drag = false; root.style.transform = ""; dy = 0; });
  }
  var dwOpen = false;
  var pickCb = null;
  function openDrawer() { dwOpen = true; if (!root) return; var s = root.querySelector("#dbScrim"), d = root.querySelector("#dbDrawer"); if (s) s.classList.add("on"); if (d) d.classList.add("on"); }
  function closeDrawer() { dwOpen = false; closeSortMenu(); if (!root) return; var s = root.querySelector("#dbScrim"), d = root.querySelector("#dbDrawer"); if (s) s.classList.remove("on"); if (d) d.classList.remove("on"); }
  document.addEventListener("click", function (e) {
    if (!root || !dwOpen) return;
    var wrap = root.querySelector("#dbSortWrap");
    if (wrap && !wrap.contains(e.target)) closeSortMenu();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && root && root.classList.contains("on")) {
      var m = root.querySelector("#dbSortMenu");
      if (m && !m.hidden) { closeSortMenu(); var sb = root.querySelector("#dbSortBtn"); if (sb) try { sb.focus(); } catch (x) {} return; }
      if (dwOpen) { closeDrawer(); return; }
      close();
    }
  });

  /* ---- structured clinical cards (new default) ---- */
  var ST_SECS = [["Indications","summary"],["Dosage","adult_dose"],["Paediatric dose","ped_dose"],
    ["Geriatric","geriatric"],["Mechanism of action","moa"],["Administration","administration"],
    ["Renal adjustment","renal_adjust"],["Hepatic adjustment","hepatic_adjust"],["Pregnancy","pregnancy"],
    ["Lactation","lactation"],["Contraindications","contraindications"],["Boxed warning","boxed_warning"],
    ["Precautions / warnings","precautions"],["Common side effects","common_se"],["Serious effects","serious_se"],
    ["Interactions","interactions"],["Monitoring","monitoring"],["Overdose","overdose"],["Counselling","counseling"]];
  var ST_OPEN = { summary: 1, adult_dose: 1 };
  function firstSent(t) { t = (t || "").trim(); if (!t) return ""; var i = t.indexOf(". "); return (i > 0 && i < 130) ? t.slice(0, i + 1) : t.slice(0, 96); }
  function qfGrid(s) {
    var items = [["Adult dose", firstSent(s.adult_dose), "adult_dose"], ["Meal", s.food_timing, "administration"], ["Pregnancy", firstSent(s.pregnancy), "pregnancy"],
      ["Renal", s.renal_adjust, "renal_adjust"], ["Hepatic", s.hepatic_adjust, "hepatic_adjust"], ["Half-life", s.half_life, "monitoring"], ["Alcohol", s.alcohol, "interactions"], ["Monitoring", s.monitoring, "monitoring"]];
    return '<div class="db-qf">' + items.map(function (p) { return '<div><div class="db-qf-k">' + esc(p[0]) + '</div><div class="db-qf-v">' + emph((p[1] || "—").slice(0, 90), p[2]) + '</div></div>'; }).join("") + '</div>';
  }
  function stSections(s, openKeys) {
    var html = '<div class="db-msrc">℞ <b>Structured from official FDA label (openFDA / DailyMed)</b><span>Faithful summary. US labelling, verify against local guidance.</span></div>';
    ST_SECS.forEach(function (sec) {
      var v = s[sec[1]]; if (!v) return; var op = openKeys[sec[1]];
      html += '<div class="db-msec db-msec-' + sec[1] + '"><button class="db-msec-h' + (op ? " open" : "") + '">' + esc(sec[0]) + '<span class="db-msec-x">' + dbIco("chev") + '</span></button><div class="db-msec-b"' + (op ? "" : ' style="display:none"') + '>' + emph(v, sec[1]) + '</div></div>';
    });
    return html;
  }
  // Bundled gold monograph library (data/gold-monographs.js, 1,530+ molecules).
  // Looked up by the canonical clinical key so strength variants ("Tirzepatide
  // (10mg)") and corrupted composition strings ("Human + Rabies Vaccine") still
  // resolve to the base molecule's full monograph.
  // WAS: a lookup into window.SMD_GOLD_MONOGRAPHS, sourced from data/gold-monographs.js -- a file
  // that has never existed in this repo. It therefore always returned null and every caller fell
  // through, which is why a molecule's class read "" on the screens that ask for it.
  //
  // The library it reached for does exist, under a different name: data/clinical-index.js
  // (window.SMD_CLINICAL_INDEX, 1,645 molecules) carries the authored name, class and tags, and
  // offline-clinical.js loads it. It holds no FULL monograph -- that stays in the gz and arrives
  // through MEDAPI.structured, which offline-clinical.js already wraps -- so this returns only what
  // the index has, and the callers that wanted a whole record were removed rather than fed a stub.
  function goldFor(name) {
    try {
      var I = window.SMD_CLINICAL_INDEX;
      if (!I || typeof I.get !== "function") return null;
      var base = clinicalKey(name), raw = String(name || "").trim();
      var cands = [raw, base, titleCase(base), titleCase(raw)];
      synVariants(base).forEach(function (v) { cands.push(v, titleCase(v)); });
      for (var i = 0; i < cands.length; i++) {
        var hit = cands[i] && I.get(cands[i]);
        if (hit) return { generic: hit.n, cls: hit.c, tags: hit.t };
      }
    } catch (e) {}
    return null;
  }
  // Last resort: a molecule the gold library misses still gets a
  // structured reference card from the database's own class fields — never a dead end.
  // Class/action text only; no dosing is ever invented.
  function synthHTML() {
    var info = st.info || {}, name = st.name || (info.composition || "");
    var chips = [compClass(name, info["class"]), info.action_class].filter(Boolean)
      .map(function (c) { return '<span class="db-chip">' + esc(c) + '</span>'; }).join("");
    return '<div class="db-msrc">℞ <b>Clinical reference</b><span>Full monograph pending for this molecule; class reference below. Verify against local guidance.</span></div>' +
      '<div class="db-msec"><div class="db-msec-h open">Drug class</div><div class="db-msec-b">' +
      (chips || esc(info["class"] || info.action_class || "See brand pack insert")) +
      (info.habit_forming ? '<div style="margin-top:8px">Habit forming: <b>' + esc(info.habit_forming) + '</b></div>' : '') +
      '<div style="margin-top:8px;color:var(--slate-soft,#888)">Dosing, contraindications and monitoring for ' + esc(name) + ' are not in the bundled reference yet: check the pack insert or a full drug reference before prescribing.</div>' +
      '</div></div>';
  }
  function renderStructured(c, resp) {
    if (!resp || !resp.found) {
      // No gold fallback here on purpose: offline-clinical.js wraps MEDAPI.structured and has
      // already merged the bundled record into `resp` when the server had none. Reaching for it a
      // second time is what the dead goldFor() used to do, and it never returned anything.
      c.innerHTML = synthHTML(); return;
    }
    if (resp.combo) {
      var hasAny = resp.components && resp.components.some(function (cp) { return cp && cp.data; });
      if (!hasAny) {
        c.innerHTML = synthHTML(); return;
      }
      var html = '<div class="db-msrc">Combination product: clinical details per component. Verify locally.</div>';
      (resp.components || []).forEach(function (cp) {
        var body;
        if (cp.data) body = (cp.data.gold && parseGold(cp.data.gold)) ? goldHTML(parseGold(cp.data.gold), { brands: st.brands }) : (qfGrid(cp.data) + stSections(cp.data, { summary: 1 }));
        else body = '<div class="db-mono-none">No structured record for this component yet.</div>';
        html += '<div class="db-cmono"><div class="db-cmono-h">' + dbIco("pills") + ' ' + esc(cp.name) + '</div>' + body + '</div>';
      });
      c.innerHTML = html; wireToggles(c); monoPlusAfter(c, null); return;
    }
    var g = resp.data && resp.data.gold && parseGold(resp.data.gold);
    if (g) { c.innerHTML = goldHTML(g, { brands: st.brands }); monoPlusAfter(c, g); return; }
    c.innerHTML = qfGrid(resp.data) + stSections(resp.data, ST_OPEN); wireToggles(c);
  }
  // smd_mono_plus: header badges for this record, then the jump chips + folding on the monograph.
  function monoPlusAfter(c, g) {
    if (!(window.SMD_MONO_PLUS && SMD_MONO_PLUS.on())) return;
    try { SMD_MONO_PLUS.fillBadges(root, g || null); SMD_MONO_PLUS.mount(c); } catch (e) {}
  }
  // Strip strength / concentration / form so a brand-list composition ("Ceftriaxone (1000mg)",
  // "Ceftriaxone 500 mg", "Vitamin D3 (60000IU)") resolves to its BASE molecule's gold record.
  // The clinical DB is keyed by molecule ("Ceftriaxone"); the composition list is keyed WITH strength,
  // so without this a strength variant showed "No structured clinical record" while the plain molecule
  // worked. Verified vs the live API: /structured?name=Ceftriaxone → found; "Ceftriaxone (1000mg)" → not.
  function clinicalKey(name) {
    var s = String(name || "");
    // Canonicalize vaccines and corrupted/scraped Indian brand composition strings
    if (/^sacubitril\s*[\/|+]\s*valsartan/i.test(s)) return "Sacubitril + Valsartan";
    if (/rabies\s*vaccine|human\s*\+\s*rabies|rabies.*human/i.test(s)) return "Rabies Vaccine";
    if (/tetanus\s*toxoid|tdap|\btt\b|adsorbed\s*tetanus/i.test(s)) return "Tetanus Toxoid";
    if (/rotavirus\s*vaccine/i.test(s)) return "Rotavirus Vaccine";
    if (/typhoid\s*vaccine|salmonella\s*typhi|purified\s*vi.*typhoid/i.test(s)) return "Typhoid Vaccine";
    if (/hepatitis\s*b\s*vaccine|aluminium.*hepatitis\s*b/i.test(s)) return "Hepatitis B Vaccine";
    if (/hepatitis\s*a\s*vaccine/i.test(s)) return "Hepatitis A Vaccine";
    if (/influenza\s*vaccine/i.test(s)) return "Influenza Vaccine";
    if (/pneumococc\w*\s*(?:polysaccharide\s*)?conjugate\s*vaccine/i.test(s)) return "Pneumococcal Conjugate Vaccine";
    if (/pneumococc\w*\s*polysaccharide\s*vaccine/i.test(s)) return "Pneumococcal Polysaccharide Vaccine";
    if (/measles.*mumps.*rubella|mmr/i.test(s)) return "MMR Vaccine";
    if (/varicella\s*vaccine/i.test(s)) return "Varicella Vaccine";
    if (/human\s*papilloma\w*|hpv/i.test(s)) return "Human Papillomavirus Vaccine";
    if (/herpes\s*zoster|shingles/i.test(s)) return "Herpes Zoster Vaccine";
    if (/\bbcg\b/i.test(s)) return "BCG Vaccine";
    if (/cholera\s*vaccine/i.test(s)) return "Cholera Vaccine";
    if (/polio\s*vaccine/i.test(s)) return "Polio Vaccine";
    // Generic corrupted-combo rule: a "+" string that contains exactly one known single
    // ("Human + Rabies Vaccine", "Aluminium Hydroxide + Hepatitis B Vaccine", "Oral) +
    // Rotavirus Vaccine (Live Attenuated") is that single, not a combination product.
    // True combos ("Paracetamol + Ibuprofen") match nothing here and pass through.
    if (/\S\s*\+\s*\S/.test(s)) {
      var KNOWN = ["Pneumococcal Conjugate Vaccine", "Pneumococcal Polysaccharide Vaccine",
        "Human Papillomavirus Vaccine", "Herpes Zoster Vaccine", "Hepatitis B Vaccine",
        "Hepatitis A Vaccine", "Rabies Vaccine", "Tetanus Toxoid", "Rotavirus Vaccine",
        "Typhoid Vaccine", "Influenza Vaccine", "MMR Vaccine", "Varicella Vaccine",
        "BCG Vaccine", "Cholera Vaccine", "Polio Vaccine"];
      for (var ki = 0; ki < KNOWN.length; ki++) {
        if (s.toLowerCase().indexOf(KNOWN[ki].toLowerCase()) > -1) return KNOWN[ki];
      }
    }

    s = s.replace(/\s*\([^)]*\)/g, " ");                                                 // ANY parenthetical → base molecule: strength "(1000mg)"/"(5 mg/ml)"/"(60000IU)" OR qualifier "(NA)"/"(Micronized)"/"(Natural Micronized)". Safe because clinicalLookup tries the ORIGINAL name first, so a paren-specific record still wins.
    s = s.replace(/\s+\d+(?:\.\d+)?\s*(?:mg|mcg|µg|ug|g|ml|l|%|iu|units?|meq|mmol)\b/gi, " "); // trailing "500 mg", "1 g", "0.5%"
    return s.replace(/\s*\+\s*/g, " + ").replace(/\s{2,}/g, " ").trim();                 // tidy combo spacing after strips
  }
  // The clinical API is case-SENSITIVE and keyed in Title Case, but the brand list often lowercases
  // trailing words ("Acetic acid", "Azilsartan medoxomil") — try a Title-Cased candidate too.
  function titleCase(s) { return String(s || "").replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); }
  // Curated British/BAN ⇄ INN/US spelling pairs (same molecule) — the gold DB and the Indian brand
  // list often disagree on spelling (e.g. list "Amoxicillin" vs DB "Amoxycillin"), so a base match
  // still missed. Tried in BOTH directions; only found:true responses are ever accepted, so a curated
  // pair can only ADD a correct match, never surface a wrong drug. Add pairs here as more surface.
  var CLIN_SYN = [
    ["Amoxicillin", "Amoxycillin"], ["Furosemide", "Frusemide"], ["Lidocaine", "Lignocaine"],
    ["Rifampicin", "Rifampin"], ["Paracetamol", "Acetaminophen"], ["Salbutamol", "Albuterol"],
    ["Chlorphenamine", "Chlorpheniramine"], ["Cefalexin", "Cephalexin"], ["Cefazolin", "Cephazolin"],
    ["Sulfamethoxazole", "Sulphamethoxazole"], ["Sulfasalazine", "Sulphasalazine"],
    ["Noradrenaline", "Norepinephrine"], ["Adrenaline", "Epinephrine"], ["Beclometasone", "Beclomethasone"],
    ["Guaifenesin", "Guaiphenesin"], ["Oestradiol", "Estradiol"], ["Ciclosporin", "Cyclosporine"],
    ["Glyceryl Trinitrate", "Nitroglycerin"],
    ["Dabigatran", "Dabigatran Etexilate"],
    ["Metoprolol", "Metoprolol Succinate"],
    ["Metoprolol", "Metoprolol Tartrate"],
    ["Chlorpheniramine", "Chlorpheniramine Maleate"],
    ["Levothyroxine", "Thyroxine"],
    ["Insulin", "Human Insulin"],
    ["Magnesium Sulfate", "Magnesium Sulphate"]
  ];
  function synVariants(name) {
    var out = [], nm = String(name || "");
    CLIN_SYN.forEach(function (p) {
      for (var i = 0; i < 2; i++) {
        var from = p[i], to = p[1 - i];
        var re = new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig");
        if (re.test(nm)) { var v = nm.replace(re, to); if (v !== nm && out.indexOf(v) < 0) out.push(v); }
      }
    });
    return out;
  }
  // Resolve a clinical record for a brand-list composition: try the name, then the strength-stripped
  // base, then curated spelling variants — first found:true wins; otherwise the original response is
  // returned (so the honest "no record" state still renders). `fn` = MEDAPI.structured / .monograph.
  function clinicalLookup(fn, name) {
    var base = clinicalKey(name), tries = [], seen = {};
    function add(n) { if (n && !seen[n]) { seen[n] = 1; tries.push(n); } }
    // For name and base: the raw form, its Title-Cased form (case-sensitive API), and curated
    // spelling variants (raw + Title-Cased). Combos ("A + B") are split server-side.
    // `bare` also drops DESCRIPTIVE parentheticals the strength strip keeps — "(Salmon)", "(hCG)",
    // "(HES)", "(Including Pvp)" — which block a match when the plain molecule IS in the DB. Additive
    // (base is still tried first), and only found:true is accepted, so it can't surface a wrong drug.
    var bare = base.replace(/\s*\([^)]*\)/g, " ").replace(/\s*\+\s*/g, " + ").replace(/\s{2,}/g, " ").trim();
    [name, base, bare].forEach(function (n) {
      add(n); add(titleCase(n));
      synVariants(n).forEach(function (v) { add(v); add(titleCase(v)); });
    });
    var first = { done: false };
    function step(i) {
      if (i >= tries.length) return Promise.resolve(first.resp);
      return fn(tries[i]).then(function (resp) {
        if (!first.done) { first.done = true; first.resp = resp; }
        if (resp && resp.found) return resp;
        return step(i + 1);
      });
    }
    return step(0);
  }
  function loadStructured(name) {
    var c = root.querySelector("#dbMono"); if (!c) return;
    if (monoCache["S:" + name] !== undefined) { renderStructured(c, monoCache["S:" + name]); return; }
    clinicalLookup(MEDAPI.structured, name).then(function (resp) {
      monoCache["S:" + name] = resp || null;
      if (st.name === name) { var cc = root.querySelector("#dbMono"); if (cc) renderStructured(cc, resp || null); }
    });
  }

  /* ---- GOLD-STANDARD template renderer (from curated gold JSON) ---- */
  function goldHTML(g, opts) {
    // smd_mono_plus (drug-mono-plus.js, default ON): section keys for the jump chips, plus the boxed,
    // strengths, screening, infusion, lab-calendar and unchecked cards. Flag off = the page as before.
    var MP = (window.SMD_MONO_PLUS && SMD_MONO_PLUS.on()) ? SMD_MONO_PLUS : null;
    function bl(a, sec) { return '<ul class="gd-b">' + (a || []).map(function (x) { return '<li>' + emph(x, sec || "") + '</li>'; }).join("") + '</ul>'; }
    function S(ic, t, q, body, cls) { return '<div class="gd-sec' + (cls ? ' ' + cls : '') + '"' + (MP ? ' data-sec="' + MP.secKey(t) + '"' : '') + '><div class="gd-h">' + esc(t) + (q ? '<span class="gd-q">' + esc(q) + '</span>' : '') + '</div>' + body + '</div>'; }
    var H = "";
    // StewardMD-authored draft (data/authored/, flag smd_drug_drafts): no regulatory label exists for
    // this molecule, so say so above everything else rather than let it read like a label monograph.
    if (g.status === "ai_drafted") H += '<div class="gd-draft"><b>Draft monograph.</b> No US, Canadian or EU drug label exists for this molecule. AI-drafted from published references and awaiting clinician review. Verify before prescribing.</div>';
    if (MP) H += MP.boxedCardHTML(g);
    if (g.quick) H += S('⚡', 'Quick Facts', '10 seconds', '<div class="gd-qf">' + g.quick.map(function (p) { return '<div><div class="gd-qk">' + esc(p[0]) + '</div><div class="gd-qv">' + emph(p[1], "adult_dose") + '</div></div>'; }).join("") + '</div>');
    if (MP) H += MP.formsHTML(g, opts && opts.brands);
    if (g.summary) H += S('📋', 'Summary', 'What is it?', '<div>' + emph(g.summary, "summary") + '</div>');
    if (g.indications) H += S('🎯', 'Indications', 'When?', bl(g.indications, "indication"));
    if (g.dosage) H += S('💊', 'Dosage', 'How much?', '<div class="gd-tw"><table class="gd-t"><tr><th>Condition</th><th>Route</th><th>Dose</th><th>Duration</th><th>Notes</th></tr>' + g.dosage.map(function (r) { return '<tr><td><b>' + esc(r.c) + '</b></td><td>' + esc(r.r) + '</td><td>' + emph(r.d, "adult_dose") + '</td><td>' + emph(r.t, "adult_dose") + '</td><td>' + emph(r.n, "adult_dose") + '</td></tr>'; }).join("")
      .replace(/>([^<]+)</g, function (m, t) { return ">" + t.replace(/\/(?=[A-Za-z]{4})/g, "/<wbr>") + "<"; }) + '</table></div>', 'gd-sec-dosage');   // "hypokalaemia/hypomagnesaemia" may turn the line at its stroke; unbroken, it pushed the Notes column off the card
    if (g.admin) H += S('✓', 'Administration', 'How to give?', '<ul class="gd-chk">' + g.admin.map(function (x) { return '<li>' + emph(x, "administration") + '</li>'; }).join("") + '</ul>');
    if (MP) H += MP.screeningHTML(g) + MP.infusionHTML(g) + MP.labcalHTML(g);
    if (g.moa) H += S('🧭', 'Mechanism', 'How it works', '<div>' + emph(g.moa, "moa") + '</div>');
    if (g.contra) H += S('⛔', 'Contraindications & Cautions', 'Avoid when?', '<div class="gd-sev red"><h4>Absolute</h4>' + bl(g.contra.absolute, "contraindications") + '</div><div class="gd-sev amber"><h4>Relative / precautions</h4>' + bl(g.contra.relative, "precautions") + '</div><div class="gd-sev blue"><h4>Monitor</h4>' + bl(g.contra.monitor, "monitoring") + '</div>');
    H += '<div class="gd-2">' + S('🤰', 'Pregnancy & Lactation', 'Can I use it?', '<div class="gd-kv"><b>Preg</b><span>' + emph(g.preg || '—', "pregnancy") + '</span></div><div class="gd-kv"><b>Lact</b><span>' + emph(g.lact || '—', "lactation") + '</span></div>') + S('🫘', 'Renal / Hepatic', 'Adjust?', '<div class="gd-kv"><b>Renal</b><span>' + emph(g.renal || '—', "renal_adjust") + '</span></div><div class="gd-kv"><b>Hepatic</b><span>' + emph(g.hepatic || '—', "hepatic_adjust") + '</span></div>') + '</div>';
    if (g.interactions) { var ix = g.interactions; H += S('🔗', 'Interactions', 'Worry about?', '<div class="gd-sev red"><h4>Major</h4>' + bl(ix.major, "interactions") + '</div><div class="gd-sev amber"><h4>Moderate</h4>' + bl(ix.moderate, "interactions") + '</div><div class="gd-sev grey"><h4>Minor</h4>' + bl(ix.minor, "interactions") + '</div><div class="gd-kv"><b>Food</b><span>' + emph(ix.food || '—', "interactions") + '</span></div><div class="gd-kv"><b>Alcohol</b><span>' + emph(ix.alcohol || '—', "interactions") + '</span></div>' + (ix.diagnostics ? '<div class="gd-kv"><b>Dx</b><span>' + emph(ix.diagnostics, "interactions") + '</span></div>' : '')); }
    if (g.se) { var s = g.se; H += S('⚠️', 'Side Effects', 'What happens?', '<div class="gd-2"><div class="gd-sev green"><h4>Common</h4>' + bl(s.common, "common_se") + '</div><div class="gd-sev red"><h4>Serious</h4>' + bl(s.serious, "serious_se") + '</div><div class="gd-sev amber"><h4>Rare (long-term)</h4>' + bl(s.rare, "precautions") + '</div><div class="gd-sev red"><h4>Emergency</h4>' + bl(s.emergency, "emergency") + '</div></div>'); }
    if (g.monitoring) H += S('📈', 'Monitoring', 'Follow what?', '<ul class="gd-mon">' + g.monitoring.map(function (x) { return '<li>' + emph(x, "monitoring") + '</li>'; }).join("") + '</ul>');
    H += '<div class="gd-2">' + (g.counsel ? S('🗣', 'Counselling', 'Tell patient', bl(g.counsel, "counseling")) : '') + S('⏱', 'Pharmacokinetics', 'Onset / duration', '<div class="gd-pk">' + (g.pk || []).map(function (p) { return '<div><div class="gd-qk">' + esc(p[0]) + '</div><div class="gd-qv">' + emph(p[1], "monitoring") + '</div></div>'; }).join("") + '</div>' + (g.missed ? '<div class="gd-kv"><b>Missed</b><span>' + emph(g.missed, "adult_dose") + '</span></div>' : '') + (g.overdose ? '<div class="gd-kv"><b>Overdose</b><span>' + emph(g.overdose, "overdose") + '</span></div>' : '')) + '</div>';
    if (g.pearls) H += '<div class="gd-sec gd-pearls"' + (MP ? ' data-sec="pearls"' : '') + '><div class="gd-h">Clinical Pearls <span class="gd-q">Expert tips</span></div>' + bl(g.pearls, "precautions") + '</div>';
    /* FDA-label records (scripts/build-fda-monographs.py): every label section, verbatim, one collapsible each.
     * Shown in the order the label gives them; nothing is rewritten. */
    if (g.label && typeof g.label === "object") {
      H += S('📄', 'Full FDA label', 'Verbatim', Object.keys(g.label).map(function (k) {
        return '<details class="gd-lbl"><summary>' + esc(k) + '</summary><div class="gd-lbl-t">' + emph(g.label[k], k).replace(/\n/g, '<br>') + '</div></details>';
      }).join(""));
    }
    if (MP) H += MP.verifyHTML(g);
    H += S('📚', 'References', 'Reference', '<div class="gd-src">' + (g.refs || []).map(function (r) { return '<a href="' + r[1] + '" target="_blank">' + esc(r[0]) + '</a>'; }).join(" · ") + '</div>' + ((g.refs || []).some(function (r) { return /fda|dailymed/i.test(r[0] + " " + r[1]); }) ? '<div class="gd-foot">Doses are based on the US FDA drug label.</div>' : '') + '<div class="gd-foot">' + esc(g.footer || "Faithful summary - pending clinician sign-off; verify locally. Full official label preserved internally.") + '</div>');
    return H;
  }
  function parseGold(s) { try { return JSON.parse(s); } catch (e) { return null; } }

  /* ---- styles ---- */
  function injectCSS() {
    if (el("smd-db-styles")) return;
    var css = [
      "#smdBrandResults:not(:empty){margin-top:6px}",
      ".db-overlay{position:fixed;inset:0;z-index:1000;background:var(--paper,#f7f7f5);display:none;flex-direction:column;overflow:hidden}",
      ".db-overlay.on{display:flex;animation:dbIn .22s ease}@keyframes dbIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}",
      "body.db-lock{overflow:hidden}",
      ".db-top{position:sticky;top:0;display:flex;align-items:center;gap:10px;padding:calc(12px + env(safe-area-inset-top)) 14px 12px;background:var(--panel,#fff);border-bottom:1px solid var(--line,#e5e5e0);z-index:3}",
      ".db-top{background:var(--panel,#fff);backdrop-filter:blur(20px) saturate(180%);-webkit-backdrop-filter:blur(20px) saturate(180%)}",
      ".db-top{background:color-mix(in srgb,var(--panel,#fff) 72%,transparent)}",
      ".db-title{letter-spacing:-.01em}",
      ".db-comp{transition:transform 120ms ease-out,background 120ms ease-out,border-color 160ms}",
      ".db-comp:active{transform:scale(.99)}",
      ".db-brand,.db-azb,.db-btab{transition:transform 120ms ease-out}",
      ".db-brand:active,.db-azb:active,.db-btab:active{transform:scale(.97)}",
      "@media(prefers-reduced-motion:reduce){.db-overlay.on{animation:none}.db-comp,.db-brand,.db-azb,.db-btab{transition:none}}",
      "@media(prefers-reduced-transparency:reduce){.db-top{background:var(--panel,#fff);backdrop-filter:none;-webkit-backdrop-filter:none}}",
      ".db-back,.db-close{background:transparent;border:1px solid var(--line,#e5e5e0);border-radius:9px;height:34px;padding:0 12px;font:600 13px var(--sans,system-ui);color:var(--ink,#1a1a1a);cursor:pointer}",
      ".db-back{color:var(--teal,#0a9396);border-color:var(--teal,#0a9396)}",
      ".db-title{flex:1;text-align:center;font:800 16px var(--sans,system-ui);color:var(--ink,#1a1a1a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".db-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px;max-width:860px;margin:0 auto;width:100%;box-sizing:border-box;padding-bottom:calc(40px + env(safe-area-inset-bottom))}",
      ".db-search{width:100%;box-sizing:border-box;border:1.5px solid var(--line,#e5e5e0);border-radius:11px;padding:11px 14px;font:500 14px var(--sans,system-ui);background:var(--panel,#fff);color:var(--ink,#1a1a1a)}",
      ".db-search:focus{outline:none;box-shadow:none;border-color:color-mix(in srgb,var(--ink,#1a1a1a) 32%,var(--line,#e5e5e0))}",
      // Shared monochrome SVG icons (BUG 6) — replace stray emoji / ASCII glyphs on #dbOverlay.
      ".db-ico{width:16px;height:16px;flex:0 0 auto;vertical-align:-3px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}",
      ".db-brandbtn .db-ico,.db-close .db-ico,.db-dwx .db-ico{width:17px;height:17px;vertical-align:-3px}",
      ".db-close,.db-dwx{display:inline-flex;align-items:center;justify-content:center}",
      ".db-dwt{display:inline-flex;align-items:center;gap:6px}",
      ".db-searchbar{position:relative}.db-searchbar .db-search{padding-left:44px}",
      ".db-searchbar .db-search-ic{position:absolute;left:14px;top:50%;transform:translateY(-50%);width:18px;height:18px;min-width:18px;max-width:18px;max-height:18px;box-sizing:border-box;flex:none;color:var(--slate-soft,#888);pointer-events:none;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}",
      ".db-dwsearch{position:relative}.db-dwsearch .db-dwsearch-i{padding-left:34px}",
      ".db-dwsearch-ic{position:absolute;left:11px;top:50%;transform:translateY(-50%);width:15px;height:15px;color:var(--slate-soft,#888);pointer-events:none;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}",
      ".db-comp-ic{color:var(--teal,#0a9396);display:inline-flex;align-items:center}.db-comp-ic .db-ico{width:19px;height:19px;vertical-align:middle}",
      ".db-chev .db-ico{width:18px;height:18px;vertical-align:middle}",
      ".db-sec-l .db-ico{width:13px;height:13px;vertical-align:-2px;margin-right:5px}",
      ".db-cmono-h .db-ico{width:15px;height:15px;vertical-align:-2px;margin-right:4px;color:var(--teal,#0a9396)}",
      ".db-msec-x .db-ico{width:15px;height:15px;vertical-align:middle;transition:transform .18s}.db-msec-h.open .db-msec-x .db-ico{transform:rotate(90deg)}",
      ".db-note{font:500 11.5px var(--sans,system-ui);color:var(--slate-soft,#888);margin:8px 2px 12px;line-height:1.5}",
      ".db-empty,.db-allshown{font:500 13px var(--sans,system-ui);color:var(--slate-soft,#888);padding:18px;text-align:center}",
      ".gd-draft{margin:0 0 12px;padding:10px 12px;border-radius:10px;border:1px solid rgba(217,119,6,.45);background:rgba(245,158,11,.10);font:400 13px/1.45 var(--sans,system-ui);color:inherit}",
      ".db-empty-sub{font:400 12.5px/1.45 var(--sans,system-ui);margin:8px auto 0;max-width:34em;opacity:.85}",
      ".db-comp{display:flex;align-items:center;gap:11px;width:100%;text-align:left;background:var(--panel,#fff);border:1px solid var(--line,#e5e5e0);border-radius:11px;padding:11px 13px;margin-bottom:8px;cursor:pointer}",
      ".db-comp-ic{font-size:19px}.db-comp-main{flex:1;min-width:0}",
      ".db-comp-name{display:block;font:700 13.5px var(--sans,system-ui);color:var(--ink,#1a1a1a)}",
      ".db-comp-sub{display:block;font:500 11.5px var(--sans,system-ui);color:var(--slate-soft,#888);margin-top:2px}",
      ".db-chev{color:var(--slate-soft,#888);font-size:18px}",
      ".db-sec-l{font:800 11px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#888);margin:12px 2px 8px}",
      /* A-Z molecule browse */
      ".db-az{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 12px}",
      ".db-azb{min-width:30px;height:30px;padding:0 6px;border:1px solid var(--line,#e5e5e0);background:var(--panel,#fff);color:var(--slate,#2d4356);border-radius:8px;font:700 12.5px var(--sans,system-ui);cursor:pointer}",
      ".db-azb.on{background:var(--teal,#0e6e63);border-color:var(--teal,#0e6e63);color:#fff}",
      ".db-azmore{width:100%;box-sizing:border-box;margin:4px 0 2px;padding:10px;border:1px dashed var(--line,#e5e5e0);background:transparent;color:var(--teal,#0e6e63);border-radius:10px;font:700 12.5px var(--sans,system-ui);cursor:pointer}",
      ".db-azoff{font:600 10px var(--sans,system-ui);color:var(--slate-soft,#888);text-transform:none;letter-spacing:0}",
      ".db-btabs{display:flex;gap:6px;margin:0 0 10px}",
      ".db-btab{flex:1;padding:8px 10px;border:1px solid var(--line,#e5e5e0);background:var(--panel,#fff);color:var(--slate,#2d4356);border-radius:10px;font:700 12.5px var(--sans,system-ui);cursor:pointer}",
      ".db-btab.on{background:var(--teal,#0e6e63);border-color:var(--teal,#0e6e63);color:#fff}",
      ".db-clsfilter{margin-bottom:8px}",
      ".db-clsback{background:transparent;border:none;color:var(--teal,#0e6e63);font:700 12.5px var(--sans,system-ui);padding:4px 2px;cursor:pointer}",
      ".db-back-ic{transform:rotate(180deg);vertical-align:-2px}",
      ".db-sec-l:first-child{margin-top:2px}",
      ".db-brandhit .db-bh-comp{color:var(--teal,#0a9396);font-weight:700}",
      ".db-brandhit.disc{opacity:.6}",
      ".db-dwsearch{margin:2px 2px 10px}",
      ".db-dwsearch-i{width:100%;box-sizing:border-box;border:1.5px solid var(--line,#e5e5e0);border-radius:9px;padding:9px 11px;font:500 13px var(--sans,system-ui);background:var(--paper,#f7f7f5);color:var(--ink,#1a1a1a)}",
      ".db-dwsearch-i:focus{outline:none;box-shadow:none;border-color:color-mix(in srgb,var(--ink,#1a1a1a) 32%,var(--line,#e5e5e0))}",
      ".db-head{margin-bottom:12px}.db-gen{font:800 20px var(--sans,system-ui);color:var(--ink,#1a1a1a);line-height:1.25}",
      ".db-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}",
      ".db-fig{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;margin:10px 0 4px;padding:10px 14px;border:1px solid var(--line,#d7dee3);border-radius:14px;background:var(--panel,#fff);color:var(--ink,#14202b);font:inherit;text-align:left;cursor:pointer}",
      ".db-fig-i{flex:0 0 auto;display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:var(--teal,#0e6e63);color:#fff;font-style:normal;font-size:14px}",
      ".db-fig span{display:flex;flex-direction:column;gap:2px;min-width:0}.db-fig small{color:var(--slate-soft,#5a7184)}",
      ".db-fig:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:2px}",
      ".db-chip{font:700 10.5px var(--sans,system-ui);background:var(--teal-soft,#e0f2f1);color:var(--teal,#0a9396);border-radius:7px;padding:3px 9px;text-transform:capitalize}",
      ".db-sec{background:var(--panel,#fff);border:1px solid var(--line,#e5e5e0);border-radius:11px;padding:11px 13px;margin-bottom:9px}",
      ".db-sec-h{font:700 10.5px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#888);margin-bottom:5px}",
      ".db-sec-note{text-transform:none;letter-spacing:0;font-weight:500;color:var(--slate-soft,#888)}",
      ".db-sec-b{font:500 13px var(--sans,system-ui);color:var(--ink,#1a1a1a);line-height:1.6}",
      ".db-soon{color:var(--slate-soft,#888);font-style:italic}",
      ".db-mono{margin:10px 0 4px}",
      ".db-msrc{font:600 11px var(--sans,system-ui);color:var(--slate,#555);background:var(--teal-soft,#e0f2f1);border:1px solid var(--teal,#0a9396);border-radius:9px;padding:8px 11px;margin-bottom:8px;line-height:1.5}",
      ".db-msrc span{display:block;font-weight:500;color:var(--slate-soft,#888);margin-top:2px}",
      ".db-msec{border:1px solid var(--line,#e5e5e0);border-radius:10px;margin-bottom:7px;overflow:hidden;background:var(--panel,#fff)}",
      ".db-msec-h{width:100%;text-align:left;background:transparent;border:none;display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;font:700 12px var(--sans,system-ui);color:var(--ink,#1a1a1a);cursor:pointer}",
      ".db-msec-h.open{border-bottom:1px solid var(--line,#e5e5e0)}",
      ".db-msec-x{color:var(--teal,#0a9396);font-weight:800;font-size:15px;flex:0 0 auto}",
      ".db-msec-b{padding:10px 12px;font:500 12.5px var(--sans,system-ui);color:var(--slate,#555);line-height:1.6;white-space:pre-line}",
      ".db-mono-none{font:500 12px var(--sans,system-ui);color:var(--slate-soft,#888);background:var(--paper,#f7f7f5);border:1px dashed var(--line,#e5e5e0);border-radius:9px;padding:10px 12px}",
      ".db-cmono{border:1px solid var(--line,#e5e5e0);border-radius:11px;padding:10px;margin-bottom:9px;background:var(--paper,#f7f7f5)}",
      ".db-cmono-h{font:800 13px var(--sans,system-ui);color:var(--ink,#1a1a1a);margin-bottom:7px}",
      ".db-qf{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:4px 0 11px}",
      "@media(min-width:560px){.db-qf{grid-template-columns:repeat(4,minmax(0,1fr))}}",
      ".db-qf>div{background:var(--paper,#f7f7f5);border:1px solid var(--line,#e5e5e0);border-radius:9px;padding:7px 9px}",
      ".db-qf-k{font:700 9.5px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#888)}",
      ".db-qf-v{font:700 12px var(--sans,system-ui);color:var(--ink,#1a1a1a);margin-top:2px;line-height:1.35}",
      // gold-standard template
      ".gd-sec{background:var(--panel,#fff);border:1px solid var(--line,#e4eaed);border-radius:11px;padding:11px 13px;margin-bottom:9px}",
      ".gd-h{font:800 11px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.06em;color:var(--teal,#0a9396);display:flex;align-items:center;gap:6px;margin-bottom:8px}",
      ".gd-h .gd-q{margin-left:auto;font-weight:600;letter-spacing:0;text-transform:none;color:var(--slate-soft,#8aa0ab);font-size:10px}",
      ".gd-2{display:grid;grid-template-columns:minmax(0,1fr);gap:9px}@media(min-width:620px){.gd-2{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}",
      ".gd-b{margin:0;padding-left:16px}.gd-b li{margin:2px 0;font-size:13px}",
      ".gd-qf{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:7px}",   // fits the pane, not the window: in the iPad split view a window-width rule gave 4 columns of 107 px and broke words mid-word
      ".gd-qf>div{background:var(--paper,#f4f7f8);border:1px solid var(--line,#e4eaed);border-radius:8px;padding:7px 9px;min-width:0}",
      ".gd-qk{font:700 9px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#8aa0ab);overflow-wrap:anywhere}",
      ".gd-qv{font:800 12.5px var(--sans,system-ui);color:var(--ink,#15242b);margin-top:2px;line-height:1.3;overflow-wrap:anywhere}",
      ".gd-tw{overflow-x:auto}.gd-t{width:100%;border-collapse:collapse;font-size:12.5px}",
      ".gd-t th{text-align:left;font:700 9px var(--sans,system-ui);text-transform:uppercase;color:var(--slate-soft,#8aa0ab);padding:6px 8px;border-bottom:1px solid var(--line,#e4eaed)}",
      ".gd-t td{padding:6px 8px;border-bottom:1px solid var(--line,#e4eaed);vertical-align:top}",
      ".gd-chk{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:4px}@media(min-width:560px){.gd-chk{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}",
      ".gd-chk li{padding-left:20px;position:relative;font-size:13px}.gd-chk li:before{content:'✓';position:absolute;left:0;color:var(--green,#1f8a4c);font-weight:800}",
      ".gd-mon{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px}",
      ".gd-mon li{padding-left:20px;position:relative;font-size:13px}.gd-mon li:before{content:'☐';position:absolute;left:0;color:#1f6feb;font-weight:700}",
      ".gd-sev{border-radius:8px;padding:8px 10px;margin-bottom:7px}.gd-sev h4{margin:0 0 4px;font:800 10px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em}.gd-sev .gd-b li{font-size:12.5px}",
      ".gd-sev.red{background:#fdecea;border:1px solid #f3c2bb}.gd-sev.red h4{color:#c0392b}",
      ".gd-sev.amber{background:#fff6e0;border:1px solid #f0d9a0}.gd-sev.amber h4{color:#9a6700}",
      ".gd-sev.blue{background:#e9f1fe;border:1px solid #bcd4fb}.gd-sev.blue h4{color:#1f6feb}",
      ".gd-sev.green{background:#e8f6ee;border:1px solid #bfe3cd}.gd-sev.green h4{color:#1f8a4c}",
      ".gd-sev.grey{background:var(--paper,#f4f7f8);border:1px solid var(--line,#e4eaed)}.gd-sev.grey h4{color:var(--slate,#4b5b66)}",
      ".gd-kv{display:grid;grid-template-columns:74px minmax(0,1fr);gap:8px;padding:4px 0;border-top:1px dashed var(--line,#e4eaed);font-size:12.5px}.gd-kv:first-child{border-top:none}.gd-kv b{color:var(--slate-soft,#8aa0ab);font:700 9.5px var(--sans,system-ui);text-transform:uppercase;padding-top:2px}",
      ".gd-pk{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}@media(min-width:560px){.gd-pk{grid-template-columns:repeat(5,minmax(0,1fr))}}",
      ".gd-pk>div{background:var(--paper,#f4f7f8);border:1px solid var(--line,#e4eaed);border-radius:8px;padding:6px;text-align:center;min-width:0}",
      ".gd-pearls{background:linear-gradient(135deg,#e7f3f3,#eef7ee);border:1px solid #bfe3e3}",
      ".gd-lbl{border-top:1px solid var(--line,#e5e5e0);padding:8px 0}.gd-lbl summary{font:700 13px var(--sans,system-ui);color:var(--ink,#1a1a1a);cursor:pointer;padding:4px 0}.gd-lbl-t{font:400 13px/1.55 var(--sans,system-ui);color:var(--ink,#1a1a1a);padding:6px 0 10px;word-break:break-word}",
      ".gd-src a{color:var(--teal,#0a9396)}.gd-foot{font:500 10px var(--sans,system-ui);color:var(--slate-soft,#8aa0ab);margin-top:5px}",
      // severity/pearls blocks have fixed light pastel backgrounds — force dark text so they stay readable in dark mode
      ".gd-sev{color:#1f2d34}.gd-sev .gd-b li{color:#1f2d34}.gd-pearls,.gd-pearls .gd-b li{color:#173a36}",
      ".db-sev{color:#1f2d34}.db-sev .db-b li,.db-sev li{color:#1f2d34}",
      ".db-hf{font:600 12px var(--sans,system-ui);color:var(--slate,#555);margin:0 2px 10px}",
      ".db-nppa{font:600 12px/1.45 var(--sans,system-ui);color:var(--slate,#555);margin:0 2px 10px}",
      ".db-price>[hidden],.db-us-list [hidden]{display:none}",
      ".db-regs{display:flex;gap:8px;margin-bottom:10px}",
      ".db-reg{min-height:47px;padding:0 14px;display:inline-flex;align-items:center;gap:8px;border-radius:10px;border:1px solid var(--line,#d7dee3);background:transparent;color:var(--slate,#2d4356);font:600 13px/1 var(--sans,system-ui);cursor:pointer;touch-action:manipulation;transition:transform 120ms cubic-bezier(.23,1,.32,1)}",
      ".db-reg:active{transform:scale(.97)}.db-reg:focus-visible,.db-us-more:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:2px}",
      ".db-reg[aria-pressed=true]{border-color:var(--teal,#0e6e63);box-shadow:inset 0 0 0 1px var(--teal,#0e6e63);color:var(--ink,#1a1a1a)}",
      ".db-flag{width:24px;height:16px;border-radius:2px;flex:none;box-shadow:0 0 0 1px rgba(127,127,127,.35)}",
      ".db-us-list{list-style:none;margin:0;padding:0}.db-us-list li{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-top:1px solid var(--line,#e5e5e0)}.db-us-list li:first-child{border-top:0;padding-top:2px}.db-us-list li:focus{outline:none}",
      ".db-us-l,.db-us-p{display:flex;flex-direction:column;gap:2px;font:500 12.5px/1.4 var(--sans,system-ui);color:var(--slate,#555);min-width:0}.db-us-l b,.db-us-p b{font-weight:700;font-size:14px;color:var(--ink,#1a1a1a);overflow-wrap:anywhere}.db-us-p{text-align:right;flex:none;font-variant-numeric:tabular-nums}",
      ".db-us-more{min-height:47px;padding:0;border:0;background:none;color:var(--teal,#0e6e63);font:700 13px var(--sans,system-ui);cursor:pointer}",
      ".db-us-note,.db-us-none{margin:6px 0 0;font:500 12px/1.5 var(--sans,system-ui);color:var(--slate,#555)}",
      "@media(prefers-reduced-motion:reduce){.db-reg{transition:none}.db-reg:active{transform:none}}",
      ".db-nppa b{color:var(--teal,#0a9396);font-weight:800}",
      ".db-nppa-d{font-weight:500;color:var(--slate-soft,#888)}",
      ".db-brandbtn{display:inline-flex;align-items:center;gap:6px;background:var(--teal,#0a9396);color:#fff;border:none;border-radius:10px;height:34px;padding:0 13px;font:700 12.5px var(--sans,system-ui);cursor:pointer;animation:dbGlow 1.8s ease-in-out infinite;flex:0 1 auto;min-width:0;overflow:hidden}",
      ".db-bb-lbl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      "@media(max-width:430px){.db-brandbtn{padding:0 10px}.db-bb-long{display:none}}",
      ".db-title{flex:1 1 auto;min-width:0}",
      ".db-brandbtn:hover{filter:brightness(1.06)}",
      ".db-bb-ct{background:rgba(255,255,255,.24);border-radius:6px;padding:1px 7px;font-size:11.5px}",
      "@keyframes dbGlow{0%,100%{box-shadow:0 0 0 0 rgba(10,147,150,.55)}50%{box-shadow:0 0 0 7px rgba(10,147,150,0)}}",
      "@media(prefers-reduced-motion:reduce){.db-brandbtn{animation:none;box-shadow:0 0 0 3px rgba(10,147,150,.35)}}",
      ".db-scrim{position:fixed;inset:0;background:rgba(0,0,0,.34);opacity:0;pointer-events:none;transition:opacity .2s cubic-bezier(.23,1,.32,1);z-index:889}.db-scrim.on{opacity:1;pointer-events:auto}",
      ".db-drawer{position:fixed;top:0;right:0;height:100%;width:390px;max-width:92vw;background:var(--panel,#fff);border-left:1px solid var(--line,#d7dee3);box-shadow:-8px 0 28px rgba(15,23,42,.10);transform:translateX(100%);transition:transform .24s cubic-bezier(.32,.72,0,1);z-index:890;display:flex;flex-direction:column}.db-drawer.on{transform:none}",
      "body.dark #dbOverlay#dbOverlay #dbDrawer{box-shadow:-8px 0 28px rgba(0,0,0,.35)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwh{display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 16px 10px;border-bottom:1px solid var(--line,#d7dee3);background:var(--panel,#fff)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwt{display:inline-flex;align-items:center;gap:8px;font:700 16px/1.2 var(--sans,system-ui);letter-spacing:-.015em;color:var(--ink,#14202b)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwt .db-ico{width:17px;height:17px;color:var(--teal,#0e6e63)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwx{margin-left:auto;background:var(--paper,#f6f7f5);border:1px solid var(--line,#d7dee3);border-radius:10px;height:47px;width:47px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;color:var(--slate,#2d4356);transition:transform 120ms cubic-bezier(.23,1,.32,1),background-color 140ms ease}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwx:active{transform:scale(.96)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwx:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:2px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwbody{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 16px calc(28px + env(safe-area-inset-bottom))}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwsearch{position:relative;margin:0 0 10px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwsearch-ic{position:absolute;left:12px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:var(--slate-soft,#5a7184);pointer-events:none;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwsearch-i{width:100%;box-sizing:border-box;min-height:47px;border:1px solid var(--line,#d7dee3);border-radius:11px;padding:10px 12px 10px 38px;font:500 14px/1.3 var(--sans,system-ui);background:var(--paper,#f6f7f5);color:var(--ink,#14202b);transition:border-color 140ms ease,box-shadow 140ms ease}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwsearch-i::placeholder{color:var(--slate-soft,#5a7184);opacity:1}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dwsearch-i:focus{outline:none;border-color:color-mix(in srgb,var(--ink,#14202b) 32%,var(--line,#d7dee3));box-shadow:none}",
      ".db-disc-foot{font:500 11px var(--sans,system-ui);color:var(--slate-soft,#888);line-height:1.55;margin:14px 2px 4px;padding-top:11px;border-top:1px solid var(--line,#e5e5e0)}.db-disc-foot b{color:var(--slate,#555)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-filters{display:flex;align-items:center;gap:6px;flex-wrap:nowrap;margin:0}",
      "#dbOverlay#dbOverlay #dbDrawer .db-filt-l{font:600 12px var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-right:2px;flex:0 0 auto}",
      "#dbOverlay#dbOverlay #dbDrawer .db-tier{min-height:47px;padding:0 11px;border-radius:999px;border:1px solid var(--line,#d7dee3);background:var(--paper,#f6f7f5);color:var(--slate,#2d4356);font:600 12.5px/1 var(--sans,system-ui);white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:0 1 auto;transition:transform 120ms cubic-bezier(.23,1,.32,1),background-color 140ms ease,border-color 140ms ease,color 140ms ease}",
      "#dbOverlay#dbOverlay #dbDrawer .db-tier:active{transform:scale(.97)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-tier:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:2px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-tier.on{background:var(--teal,#0e6e63);border-color:var(--teal,#0e6e63);color:#fff}",
      "body.dark #dbOverlay#dbOverlay #dbDrawer .db-tier.on{background:var(--teal,#2f9184);border-color:var(--teal,#2f9184);color:#071318}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dw-nppa{margin:10px 0 0;padding:10px 12px;border-radius:10px;border:1px solid var(--line,#d7dee3);background:var(--paper,#f6f7f5);font:500 12px/1.45 var(--sans,system-ui);color:var(--slate,#2d4356)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dw-nppa-h{font:600 11.5px/1.3 var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-bottom:3px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dw-nppa-row{font:500 12px/1.45 var(--sans,system-ui);color:var(--slate,#2d4356);font-variant-numeric:tabular-nums}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dw-nppa-row+.db-dw-nppa-row{margin-top:4px;padding-top:4px;border-top:1px dashed var(--line,#d7dee3)}",
      ".db-nppa-nw{white-space:nowrap}",
      "#dbOverlay#dbOverlay #dbDrawer .db-dw-nppa b{color:var(--teal,#0e6e63);font-weight:700}",
      "body.dark #dbOverlay#dbOverlay #dbDrawer .db-dw-nppa b{color:color-mix(in srgb,var(--teal,#2f9184) 65%,var(--ink,#e8edf2))}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brands-h{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:nowrap;margin:12px 0 8px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brands-cnt{font:600 13px/1.2 var(--sans,system-ui);color:var(--slate,#2d4356);font-variant-numeric:tabular-nums;white-space:nowrap;min-width:0}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-wrap{position:relative;flex:0 0 auto}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-btn{min-height:47px;padding:0 12px;border-radius:10px;border:1px solid var(--line,#d7dee3);background:var(--paper,#f6f7f5);color:var(--ink,#14202b);font:600 12.5px/1 var(--sans,system-ui);display:inline-flex;align-items:center;gap:6px;white-space:nowrap;cursor:pointer;transition:transform 120ms cubic-bezier(.23,1,.32,1),border-color 140ms ease}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-btn:active{transform:scale(.97)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-btn:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:2px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-chev{width:14px;height:14px;color:var(--slate-soft,#5a7184);transform:rotate(90deg);transition:transform 150ms cubic-bezier(.23,1,.32,1)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-btn[aria-expanded=\"true\"] .db-sort-chev{transform:rotate(-90deg)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-menu{position:absolute;right:0;top:calc(100% + 6px);min-width:196px;z-index:20;background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:12px;padding:4px;box-shadow:0 6px 20px rgba(15,23,42,.12);transform-origin:top right;animation:dbSortPop 150ms cubic-bezier(.23,1,.32,1)}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-menu[hidden]{display:none}",
      "body.dark #dbOverlay#dbOverlay #dbDrawer .db-sort-menu{box-shadow:0 8px 24px rgba(0,0,0,.45)}",
      "@keyframes dbSortPop{from{opacity:0;transform:scale(.95)}to{opacity:1;transform:scale(1)}}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort{width:100%;min-height:47px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--ink,#14202b);font:500 13px/1.2 var(--sans,system-ui);display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;cursor:pointer}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort:hover,#dbOverlay#dbOverlay #dbDrawer .db-sort:focus-visible{background:var(--paper,#f6f7f5);outline:none}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort.on{color:var(--teal,#0e6e63);font-weight:700}",
      "body.dark #dbOverlay#dbOverlay #dbDrawer .db-sort.on{color:color-mix(in srgb,var(--teal,#2f9184) 65%,var(--ink,#e8edf2))}",
      "#dbOverlay#dbOverlay #dbDrawer .db-sort-chk{font-size:13px;font-weight:700;flex:0 0 auto}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brand-list{display:flex;flex-direction:column;gap:8px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brand{display:flex;align-items:flex-start;gap:12px;border:1px solid var(--line,#d7dee3);border-radius:12px;background:var(--panel,#fff);padding:12px 14px;box-shadow:0 1px 2px rgba(15,23,42,.03)}",
      "body.dark #dbOverlay#dbOverlay #dbDrawer .db-brand{box-shadow:none}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brand.disc{opacity:.62}",
      "#dbOverlay#dbOverlay #dbDrawer button.db-pick{width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer}",
      "#dbOverlay#dbOverlay #dbDrawer .db-pick .db-brand-main,#dbOverlay#dbOverlay #dbDrawer .db-pick .db-brand-name,#dbOverlay#dbOverlay #dbDrawer .db-pick .db-brand-mfr,#dbOverlay#dbOverlay #dbDrawer .db-pick .db-brand-meta{display:block}",
      "#dbOverlay#dbOverlay #dbDrawer .db-pick .db-brand-main{flex:1;min-width:0}",
      "#dbOverlay#dbOverlay #dbDrawer .db-pick-hint{font-size:13px;color:var(--slate,#5b6b75);margin:0 2px 8px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brand-main{flex:1;min-width:0}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brand-name{font:600 14.5px/1.3 var(--sans,system-ui);color:var(--ink,#14202b);overflow-wrap:anywhere}",
      "#dbOverlay#dbOverlay #dbDrawer .db-disc{font-size:9.5px;font-weight:700;background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c);border-radius:4px;padding:1px 5px;vertical-align:middle;text-transform:uppercase;margin-left:4px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brand-mfr{font:500 12.5px/1.35 var(--sans,system-ui);color:var(--slate,#2d4356);margin-top:3px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brand-meta{font:400 11.5px/1.35 var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-top:2px}",
      "#dbOverlay#dbOverlay #dbDrawer .db-brand-price{font:700 15px/1.3 var(--sans,system-ui);font-variant-numeric:tabular-nums;color:var(--teal,#0e6e63);background:transparent;border-radius:0;padding:0;white-space:nowrap;flex:0 0 auto}",
      "body.dark #dbOverlay#dbOverlay #dbDrawer .db-brand-price{color:color-mix(in srgb,var(--teal,#2f9184) 65%,var(--ink,#e8edf2))}",
      ".db-na{color:var(--slate-soft,#5a7184);font-weight:600}",
      "#dbOverlay#dbOverlay #dbDrawer .db-more{width:100%;min-height:47px;border:1px solid var(--line,#d7dee3);background:var(--paper,#f6f7f5);color:var(--teal,#0e6e63);border-radius:10px;padding:10px 14px;font:600 13px var(--sans,system-ui);cursor:pointer;margin-top:10px}",
      "body.dark #dbOverlay#dbOverlay #dbDrawer .db-more{color:color-mix(in srgb,var(--teal,#2f9184) 65%,var(--ink,#e8edf2))}",
      "@media(prefers-reduced-motion:reduce){.db-scrim,.db-drawer,#dbOverlay#dbOverlay #dbDrawer .db-dwx,#dbOverlay#dbOverlay #dbDrawer .db-tier,#dbOverlay#dbOverlay #dbDrawer .db-sort-btn,#dbOverlay#dbOverlay #dbDrawer .db-sort-chev{transition:none}#dbOverlay#dbOverlay #dbDrawer .db-sort-menu{animation:none}}",
      // Visible Demo-A pass: segmented browse tabs, refined rows, tighter type.
      // Pure CSS, later rules win on equal specificity; no markup or logic touched.
      ".db-btabs{background:var(--panel,#fff);border:1px solid var(--line,#e5e5e0);border-radius:13px;padding:3px;gap:3px}",
      ".db-btab{border:none;background:transparent;border-radius:10px;margin:0}",
      ".db-search{border-radius:14px;padding:12px 14px}",
      ".db-search:focus{outline:none;box-shadow:none}",
      ".db-searchbar .db-search{padding-left:44px}",
      ".db-az{gap:6px}",
      ".db-azb{border-radius:10px;min-width:32px;height:32px}",
      ".db-sec-l{letter-spacing:.06em}",
      ".db-comp{border-radius:14px;padding:13px 14px;margin-bottom:9px;box-shadow:0 1px 2px rgba(15,23,42,.04)}",
      ".db-comp-name{letter-spacing:-.01em;font-size:14px}",
      ".db-gen{letter-spacing:-.015em;font-size:22px}",
      ".db-chip{border-radius:999px}",
      // Dose-first detail: the Dosage section reads as the hero card, price as a pill.
      ".db-msec-dosage{border:1.5px solid var(--teal,#0a9396);background:var(--teal-soft,#e0f2f1)}",
      ".db-msec-adult_dose{border:1.5px solid var(--teal,#0a9396);background:var(--teal-soft,#e0f2f1)}",
      ".gd-sec-dosage{border:1.5px solid var(--teal,#0a9396)}",
      // Demo-A sheet: rounded top, grab handle, drag transform lane.
      ".db-overlay.db-sheet{border-radius:20px 20px 0 0}",
      ".db-overlay.db-sheet .db-top{flex-wrap:wrap}",
      ".db-grab{flex:1 1 100%;display:grid;place-items:center;padding:2px 0 6px;cursor:grab;touch-action:none}",
      // Owner 2026-10-30: no grey pill. The strip stays as an invisible drag handle; the title is centred on the screen,
      // not in what is left after the Back button; the A-Z chip grid is hidden (the right-edge letter strip does that job).
      // The chips stay in the page, clipped, because az-scrubber.js presses THEM.
      ".db-grab i{display:none}",
      ".db-grab{flex:0 0 100%;height:12px;padding:0}",
      ".db-overlay.db-sheet .db-top{display:grid;grid-template-columns:1fr auto 1fr;flex-wrap:nowrap}",
      ".db-overlay.db-sheet .db-top .db-grab{grid-column:1/-1}",
      ".db-overlay.db-sheet .db-top .db-back{justify-self:start}",
      ".db-overlay.db-sheet .db-top .db-title{grid-column:2;text-align:center;min-width:0;max-width:62vw}",
      ".db-overlay.db-sheet .db-top .db-brandbtn{grid-column:3;justify-self:end}",
      ".db-overlay .db-az{height:0;margin:0;padding:0;overflow:hidden;pointer-events:none}",   // keeps its full width: az-scrubber.js shows its strip only when this row reaches the right edge
      ".db-overlay.db-sheet{transition:transform 180ms ease-out}",
      /* Header revamp (owner 2026-11-11: "why so much place left", the Brands button "can look better"). One calm 44 px
         bar under the notch: the drag handle no longer takes a row of its own, Back is a plain chevron and word, the
         title waits for the drug heading to scroll away, and Brands is one solid button ("6 brands") with no pulsing
         glow and no pill inside a pill. High specificity because Home's v3 polish and the Appearance looks restyle it. */
      "html body #dbOverlay#dbOverlay .db-top{display:grid!important;grid-template-columns:1fr auto 1fr!important;align-items:center!important;gap:0 8px!important;min-height:0!important;padding:calc(env(safe-area-inset-top) + 2px) 8px 6px!important;position:relative;background:var(--panel,#fff)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;border:0!important;border-bottom:1px solid var(--line,#e5e5e0)!important;border-radius:0!important;box-shadow:none!important}",
      "html body #dbOverlay#dbOverlay .db-top .db-grab{position:absolute!important;left:0;right:0;top:0;height:calc(env(safe-area-inset-top) + 10px)!important;padding:0!important;margin:0!important;z-index:1}",
      "html body #dbOverlay#dbOverlay .db-back{grid-column:1;justify-self:start;display:inline-flex!important;align-items:center;gap:2px;height:44px!important;padding:0 8px 0 2px!important;margin:0!important;border:0!important;background:transparent!important;box-shadow:none!important;border-radius:10px!important;color:var(--teal,#0a7c6b)!important;font:600 16px var(--sans,system-ui)!important}",
      "html body #dbOverlay#dbOverlay .db-back .db-back-ic{width:22px;height:22px;transform:rotate(180deg);vertical-align:0}",
      "html body #dbOverlay#dbOverlay .db-back:active{opacity:.55}",
      "html body #dbOverlay#dbOverlay .db-title{grid-column:2;max-width:56vw;font:700 16px/1.2 var(--sans,system-ui)!important;transition:opacity .18s ease}",
      "html body #dbOverlay#dbOverlay.db-is-detail:not(.db-scrolled) .db-title{opacity:0}",
      "html body #dbOverlay#dbOverlay .db-brandbtn{grid-column:3;justify-self:end;display:inline-flex;align-items:center;gap:6px;height:36px!important;padding:0 12px!important;margin:0!important;border:0!important;border-radius:10px!important;background:color-mix(in srgb,var(--teal,#0a7c6b) 12%,var(--panel,#fff))!important;color:var(--teal,#0a7c6b)!important;font:600 14px var(--sans,system-ui)!important;animation:none!important;box-shadow:none!important;filter:none!important}",
      "html body #dbOverlay#dbOverlay .db-brandbtn b{font-weight:800;font-variant-numeric:tabular-nums;margin-right:3px}",
      "html body #dbOverlay#dbOverlay .db-brandbtn .db-ico{width:16px;height:16px;vertical-align:0}",
      "html body #dbOverlay#dbOverlay .db-brandbtn:active{background:color-mix(in srgb,var(--teal,#0a7c6b) 20%,var(--panel,#fff))!important}",
      "html body #dbOverlay#dbOverlay .db-brandbtn:focus-visible,html body #dbOverlay#dbOverlay .db-back:focus-visible{outline:2px solid var(--teal,#0a7c6b);outline-offset:2px}",
      "body.dark #dbOverlay#dbOverlay .db-brandbtn{background:rgba(63,196,160,.16)!important;color:#8fe3c8!important}",
      "body.dark #dbOverlay#dbOverlay .db-back{color:#8fe3c8!important}",
      /* Floating controls (phone): the bar is gone, as on the CliniX and SURGX homes. The page's own heading ("Drugs",
         the drug's name) is the title; Back is a round glass button top left, Brands a glass pill top right. */
      "html body #dbOverlay#dbOverlay.db-float .db-top{position:absolute!important;top:0;left:0;right:0;z-index:5;display:flex!important;justify-content:space-between;align-items:center;padding:calc(env(safe-area-inset-top) + 6px) 14px 6px!important;background:transparent!important;border:0!important;box-shadow:none!important;pointer-events:none}",
      "html body #dbOverlay#dbOverlay.db-float .db-top>*{pointer-events:auto}",
      "html body #dbOverlay#dbOverlay.db-float .db-title{display:none!important}",
      "html body #dbOverlay#dbOverlay.db-float .db-back{width:40px;height:40px!important;padding:0!important;justify-content:center;border-radius:50%!important;background:rgba(255,255,255,.72)!important;-webkit-backdrop-filter:blur(12px)!important;backdrop-filter:blur(12px)!important;box-shadow:0 1px 2px rgba(16,48,59,.12),0 0 0 1px rgba(16,48,59,.06)!important;color:var(--ink,#13262b)!important}",
      "html body #dbOverlay#dbOverlay.db-float .db-back span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}",
      "html body #dbOverlay#dbOverlay.db-float .db-back .db-back-ic{width:22px;height:22px;margin-left:-1px}",
      "html body #dbOverlay#dbOverlay.db-float .db-brandbtn{height:40px!important;padding:0 14px!important;border-radius:20px!important;background:rgba(255,255,255,.72)!important;-webkit-backdrop-filter:blur(12px)!important;backdrop-filter:blur(12px)!important;box-shadow:0 1px 2px rgba(16,48,59,.12),0 0 0 1px rgba(16,48,59,.06)!important;color:var(--teal,#0a7c6b)!important}",
      "html body #dbOverlay#dbOverlay.db-float .db-back:active,html body #dbOverlay#dbOverlay.db-float .db-brandbtn:active{transform:scale(.94);opacity:1}",
      "html body #dbOverlay#dbOverlay.db-float .db-body{padding-top:calc(env(safe-area-inset-top) + 54px)!important}",
      "html body #dbOverlay#dbOverlay.db-float.db-scrolled .db-top{background:var(--paper,#f6f7f5)!important;border-bottom:1px solid var(--line,#d7dee3)!important}",
      "html body #dbOverlay#dbOverlay.db-float.db-scrolled .db-title{display:block!important;flex:1;min-width:0;text-align:center;font:700 16px/1.2 var(--sans,system-ui);color:var(--ink,#14202b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      "html body #dbOverlay#dbOverlay.db-float.db-scrolled .db-back,html body #dbOverlay#dbOverlay.db-float.db-scrolled .db-brandbtn,html body #dbOverlay#dbOverlay.db-float.db-scrolled .mp-save-top{background:var(--panel,#fff)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}",
      "body.dark #dbOverlay#dbOverlay.db-float .db-back,body.dark #dbOverlay#dbOverlay.db-float .db-brandbtn{background:rgba(20,36,40,.72)!important;box-shadow:0 0 0 1px rgba(255,255,255,.08)!important}",
      "body.dark #dbOverlay#dbOverlay.db-float .db-back{color:#e8f3ef!important}body.dark #dbOverlay#dbOverlay.db-float .db-brandbtn{color:#8fe3c8!important}",
      "@media(prefers-reduced-transparency:reduce){html body #dbOverlay#dbOverlay.db-float .db-back,html body #dbOverlay#dbOverlay.db-float .db-brandbtn{background:var(--panel,#fff)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}}",
      "@media(prefers-reduced-motion:reduce){.db-overlay.db-sheet{transition:none}}",
      ".db-bh-comp{font-weight:700}",
      // adaptive split view (option C): persistent browse sidebar + detail pane on wide screens
      ".db-body.db-widebody{max-width:1180px}",
      ".db-split{display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;align-items:start}",
      "#dbSide{position:sticky;top:0;max-height:calc(100dvh - 130px);overflow-y:auto;-webkit-overflow-scrolling:touch;background:var(--panel,#fff);border:1px solid var(--line,#e5e5e0);border-radius:14px;padding:12px;box-sizing:border-box}",
      "#dbMain{min-width:0}",
      ".db-pick{display:flex;gap:12px;align-items:flex-start;border:1px dashed var(--line,#e5e5e0);border-radius:14px;background:var(--panel,#fff);padding:22px;color:var(--slate,#555);font:500 13.5px var(--sans,system-ui);margin-top:2px}",
      ".db-pick .db-ico{width:22px;height:22px;color:var(--teal,#0a9396)}",
      // Ward shortlist beside the list (iPad)
      ".db-short-h{margin:22px 2px 10px}",
      ".db-short{column-width:280px;column-gap:14px}",
      ".db-short-g{break-inside:avoid;background:var(--panel,#fff);border:1px solid var(--line,#e5e5e0);border-radius:16px;padding:14px 14px 8px;margin:0 0 14px}",
      ".db-short-g h3{margin:0 0 6px;font:700 14px/1.3 var(--sans,system-ui);color:var(--ink,#1a1a1a)}",
      ".db-short-g div{display:flex;flex-wrap:wrap;gap:0 8px}",
      ".db-short-g button{border:0;background:none;padding:0 6px 0 0;min-height:44px;font:500 15px var(--sans,system-ui);color:var(--teal,#0e6e63);text-align:left;cursor:pointer}",
      ".db-short-g button:active{opacity:.6}",
      ".db-pick-s{color:var(--slate-soft,#888);font-size:12.5px;margin-top:3px}",
      // Option A on narrow screens: large title + iOS-style search field
      ".db-bigt{font:800 30px var(--sans,system-ui);letter-spacing:-.025em;color:var(--ink,#1a1a1a);margin:6px 2px 10px}",
      "@media(max-width:819px){.db-search{background:rgba(120,120,128,.14);border-color:transparent;border-radius:13px;padding:12px 14px}.db-searchbar .db-search{padding-left:42px}}"
,
      /* Lively Drugs hub v6 (drgliv6): no headbar on hub, big Drugs in indigo wash, emerald switch, hub/browse only.
         Dose/strength/price/monograph detail never animated; search rows (brand strengths) never stagger. */
      ".db-liv2{--db-acc:#4338ca;--db-acc2:#6d28d9;--db-amber:#b45309;--db-amber-soft:#fef3c7;--db-wash1:#e0e7ff;--db-wash2:#ede9fe;--db-soft:#eef2ff}",
      ".db-liv2.db-liv2--emerald{--db-acc:#065f46;--db-acc2:#0f766e;--db-amber:#b45309;--db-amber-soft:#fef3c7;--db-wash1:#d1fae5;--db-wash2:#ccfbf1;--db-soft:#ecfdf5}",
      ".db-hero{margin:-14px -14px 0;padding:calc(env(safe-area-inset-top) + 6px) 20px 16px;background:linear-gradient(180deg,var(--db-wash1) 0%,var(--db-wash2) 46%,transparent 100%);animation:dbLiv .55s cubic-bezier(.22,1,.36,1) both}",
      ".db-hero-top{display:flex;align-items:center;gap:12px;margin:0}",
      ".db-rx-logo{width:54px;height:50px;object-fit:contain;flex:none}",
      // Dark mode: the deep indigo accent as TEXT was nearly invisible on black, so words and icons take a light tint of it.
      "body:is(.dark,.v3-dark) .db-liv2 :is(.db-lede em,.db-sec-l,.db-hero-search .db-search-ic),body:is(.dark,.v3-dark) .db-liv2 .db-stats .db-stat-main b{color:color-mix(in srgb,var(--db-acc) 38%,#fff)}body:is(.dark,.v3-dark) .db-rx-logo{filter:brightness(1.7)}",
      "html body #dbOverlay#dbOverlay.db-float.db-hub .db-top{display:none!important}",
      "html body #dbOverlay#dbOverlay.db-float.db-hub .db-body{padding-top:6px!important;-webkit-mask-image:none;mask-image:none}",
      ".db-hero-x{margin-left:auto;flex:none;width:40px;height:40px;border-radius:50%;border:0;display:grid;place-items:center;background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 1px 2px rgba(30,27,75,.12),0 0 0 1px rgba(30,27,75,.06);color:var(--ink,#171321);cursor:pointer}",
      ".db-hero-x .db-ico{width:18px;height:18px}.db-hero-x:active{transform:scale(.94)}",
      "body.dark .db-hero-x,body.v3-dark .db-hero-x{background:rgba(20,20,36,.72);color:#e8edf2;box-shadow:0 0 0 1px rgba(255,255,255,.08)}",
      ".db-lively-h{font-family:'New York','Iowan Old Style',Georgia,'Times New Roman',serif;font-style:italic;font-weight:500;font-size:44px;line-height:.98;letter-spacing:-.01em;margin:0;color:var(--ink,#171321)}",
      ".db-lede em{font-family:'New York','Iowan Old Style',Georgia,'Times New Roman',serif;font-style:italic;font-weight:400;color:var(--db-acc)}",
      ".db-lede{margin:6px 0 14px;font:500 14.5px/1.45 var(--sans,system-ui);color:var(--slate,#4b5563)}",
      ".db-hero-search .db-search{height:54px;border-radius:16px;border:1px solid rgba(255,255,255,.7);background:#fff;font-size:15.5px;box-shadow:0 10px 28px rgba(30,27,75,.14)}",
      ".db-hero-search .db-search:focus{border-color:var(--db-acc);box-shadow:0 0 0 3px var(--db-soft),0 10px 28px rgba(30,27,75,.14)}",
      ".db-hero-search .db-search-ic{color:var(--db-acc);left:16px;width:20px;height:20px}",
      ".db-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0 2px}",
      ".db-stats div{background:var(--panel,#fff);border:1px solid var(--line,#e5e5e0);border-radius:18px;padding:13px 12px;animation:dbLiv .55s cubic-bezier(.22,1,.36,1) both;box-shadow:0 4px 14px rgba(30,27,75,.06)}",
      ".db-stats div:nth-child(2){animation-delay:60ms}.db-stats div:nth-child(3){animation-delay:120ms}",
      ".db-stats b{display:block;font:300 25px/1.08 var(--sans,system-ui);color:var(--ink,#171321);font-variant-numeric:tabular-nums;white-space:nowrap;letter-spacing:-.02em}",
      ".db-stats .db-stat-main b{color:var(--db-acc);font-weight:600;font-size:23px}",
      ".db-stats span{display:block;margin-top:3px;font:600 11px/1.3 var(--sans,system-ui);color:var(--slate-soft,#6b7280)}",
      ".db-note{display:flex;gap:8px;align-items:flex-start;margin:14px 2px 4px;font-size:12px}",
      ".db-note-dot{flex:none;width:8px;height:8px;border-radius:50%;background:#f59e0b;margin-top:4px}",
      ".db-liv2 .db-btabs{background:rgba(120,120,128,.13);border-radius:999px;padding:4px;gap:4px;margin:14px 0 12px}",
      ".db-liv2 .db-btab{border:0;background:transparent;border-radius:999px;padding:10px;min-height:44px;color:var(--slate,#4b5563)}",
      ".db-liv2 .db-btab.on{background:var(--db-acc);color:#fff;box-shadow:0 4px 12px rgba(30,27,75,.22)}",
      ".db-liv2 .db-sec-l{font-size:12px;letter-spacing:.08em;color:var(--db-acc);margin:16px 2px 10px}",
      ".db-liv2 .db-az{flex-wrap:nowrap;overflow-x:auto;padding:2px 2px 10px;scrollbar-width:none}.db-liv2 .db-az::-webkit-scrollbar{display:none}",
      ".db-liv2 .db-azb{flex:none;min-width:38px;height:38px;border-radius:999px;border-color:transparent;background:var(--panel,#fff)}",
      ".db-liv2 .db-azb.on{background:var(--db-amber);border-color:var(--db-amber);color:#fff}",
      ".db-results.db-browsing .db-comp{border-radius:0;margin-bottom:0;border-bottom:0;animation:dbLiv .5s cubic-bezier(.22,1,.36,1) both;padding:14px}",
      ".db-results.db-browsing :not(.db-comp)+.db-comp{border-radius:20px 20px 0 0}",
      ".db-results.db-browsing .db-comp:not(:has(+.db-comp)){border-radius:0 0 20px 20px;border-bottom:1px solid var(--line,#e5e5e0);margin-bottom:10px}",
      ".db-results.db-browsing .db-comp{animation-delay:calc(var(--i,0)*45ms)}",
      ".db-results.db-browsing .db-comp-ic{width:42px;height:42px;border-radius:14px;display:grid;place-items:center;background:var(--db-soft);color:var(--db-acc)}",
      ".db-results.db-browsing .db-comp:nth-child(4n+2) .db-comp-ic{background:#fef3c7;color:#92400e}",
      ".db-results.db-browsing .db-comp:nth-child(4n+3) .db-comp-ic{background:#fce7f3;color:#9d174d}",
      ".db-results.db-browsing .db-comp:nth-child(4n) .db-comp-ic{background:#dbeafe;color:#1d4ed8}",
      ".db-results.db-browsing .db-comp-name{font-size:15px}.db-results.db-browsing .db-comp-sub{font-size:12.5px}",
      ".db-results.db-browsing .db-chev{flex:none;width:32px;height:32px;border-radius:50%;background:var(--db-soft);color:var(--db-acc);display:grid;place-items:center;font-size:15px}",
      ".db-results.db-browsing .db-chev .db-ico{display:none}",
      ".db-results.db-browsing .db-chev::after{content:'\\2197'}",
      "body.dark .db-hero,body.v3-dark .db-hero{background:linear-gradient(180deg,color-mix(in srgb,var(--db-acc) 34%,#0b0b12) 0%,color-mix(in srgb,var(--db-acc2) 20%,#0b0b12) 52%,transparent 100%)}",
      "body.dark .db-hero-search .db-search,body.v3-dark .db-hero-search .db-search{background:rgba(255,255,255,.10);border-color:rgba(255,255,255,.16);color:#fff}",
      "@keyframes dbLiv{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}",
      "@media(min-width:820px){.db-hero{margin:-12px -12px 0;padding:14px 12px}.db-stats{grid-template-columns:1fr 1fr}.db-stats .db-stat-main{grid-column:span 2}}",
      /* Drugs A-Z + search fix (owner 2026-12-21): the old .db-overlay .db-az{height:0} clip
         (chips hidden for the right-edge rail) survived into v6, so the 38px letter discs
         rendered as clipped semicircles over the heading. Disc row is the letter picker now;
         the fixed rail is suppressed inside Drugs so it cannot cover cards or the note line. */
      ".db-liv2 .db-az{height:auto;overflow-x:auto;overflow-y:hidden;pointer-events:auto}",
      "body.db-lock #smdAzStrip{display:none!important}",
      /* Search icon above the opaque input (tab-glide wraps the input after the icon, so the
         icon painted underneath it); X only with text, plain, symmetric inset via alignClear. */
      ".db-hero-search{display:flex;align-items:center;gap:8px}",
      ".db-hero-search .smd-search-wrap{flex:1;min-width:0}",
      ".db-hero-search .db-search-ic{z-index:2;width:20px;height:20px;max-width:20px;max-height:20px}",
      ".db-hero-search .db-search{padding-left:46px;padding-right:52px}",
      "html body .db-hero-search .smd-search-wrap .smd-search-clear{opacity:0;pointer-events:none}",
      "html body .db-hero-search .smd-search-wrap.smd-search-has .smd-search-clear{opacity:1;pointer-events:auto}",
      "body.dark .db-hero-search .db-search-ic,body.v3-dark .db-hero-search .db-search-ic{color:#a5b4fc}",
      ".db-search-cancel{display:none;flex:none;border:0;background:transparent;padding:0 2px;min-height:45px;font:600 15px var(--sans,system-ui);color:var(--db-acc);cursor:pointer}",
      ".db-hl{background:var(--db-amber-soft);color:inherit;border-radius:3px;padding:0 1px}",
      "body.dark .db-hl,body.v3-dark .db-hl{background:rgba(245,158,11,.32)}",
      /* Search mode: results directly under a sticky search field, maximum rows above keyboard. */
      ".db-liv2.db-searching .db-hero-top,.db-liv2.db-searching .db-lede,.db-liv2.db-searching .db-stats,.db-liv2.db-searching .db-note,.db-liv2.db-searching #dbShelf{display:none}",
      ".db-liv2.db-searching .db-hero{position:sticky;top:-14px;z-index:4;margin-bottom:0;padding-top:calc(env(safe-area-inset-top) + 10px);padding-bottom:10px;background:linear-gradient(180deg,var(--db-wash1) 0%,var(--db-wash2) 78%,transparent 100%)}",
      ".db-liv2.db-searching .db-search-cancel{display:block}",
      ".db-liv2.db-searching .db-results{padding-bottom:45vh}",
      "body.dark .db-liv2.db-searching .db-hero,body.v3-dark .db-liv2.db-searching .db-hero{background:linear-gradient(180deg,color-mix(in srgb,var(--db-acc) 34%,#0b0b12) 0%,color-mix(in srgb,var(--db-acc2) 20%,#0b0b12) 82%,transparent 100%)}",
      "body.dark .db-search-cancel,body.v3-dark .db-search-cancel{color:#a5b4fc}",
      "@media(prefers-reduced-motion:reduce){.db-hero,.db-stats div,.db-results.db-browsing .db-comp{animation:none}}"
    ].join("");
    var s = document.createElement("style"); s.id = "smd-db-styles"; s.textContent = css; document.head.appendChild(s);
  }

  /* ---- init ---- */
  function init() {
    injectCSS();
    trackWide();
    var inp = el("smdSearchInput");
    if (inp) {
      ensureBox();
      inp.addEventListener("input", function () { onInput(inp.value); });
      var clr = el("smdSearchClear");
      if (clr) clr.addEventListener("click", function () { lastQ = ""; clearBox(); });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();

  window.MEDAPI = MEDAPI;
  // Opens a molecule with its "Available brands" drawer already open (BugCompass "See all brands").
  // opts.onPick(brand): pick mode. Tapping a brand returns it and closes the Drugs screen (BugCompass Start war).
  function openBrands(name, opts) { pickCb = (opts && typeof opts.onPick === "function") ? opts.onPick : null; dwOpen = true; openComposition(name); }
  var MEDDB = { openList: openList, openComposition: openComposition, openBrands: openBrands, close: close,
    _clinical: { clinicalKey: clinicalKey, goldFor: goldFor, compClass: compClass, nppaCeilingHTML: nppaCeilingHTML, nppaDrawerHTML: nppaDrawerHTML, usPriceHTML: usPriceHTML, sortBrands: sortBrands } };   // test seam (node --test)
  window.MEDDB = MEDDB;
})();
