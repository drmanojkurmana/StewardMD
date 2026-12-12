/* StewardMD - BugCompass interactive UI (bug-compass-ui.js).
 * Exposes window.BC_UI. ES5 only, scoped under .bc-, uses app theme tokens.
 * Two doors (Armoury | Most Wanted), one battle engine, equal Battle/Table views. */
(function (root) {
  "use strict";

  var LS_CART = "smd_bc_cart";
  var LS_WANTED = "smd_bc_wanted";
  var LS_VIEW = "smd_bc_view";
  var LS_SITE = "smd_bc_site";
  var LS_LOCAL = "smd_bc_local";
  var LS_SCOPE = "smd_bc_scope";

  var SAFETY_FOOTER = "BugCompass shows expected antibiotic coverage for learning and decision support. It is not a prescription. Coverage does not guarantee the patient's bug is susceptible. Check culture and sensitivity, infection site, source control, dose, allergies, kidney and liver function, and your hospital's guidelines.";

  var STATUS_META = {
    expected: { label: "Killed", table: "Expected", cls: "exp", icon: "check" },
    variable: { label: "Maybe: depends on lab result / local rates", table: "Variable", cls: "var", icon: "half" },
    contraindicated_at_site: { label: "Drug fails at this site", table: "Site gap", cls: "site", icon: "shield" },
    not_expected: { label: "Not covered", table: "Not covered", cls: "no", icon: "cross" },
    unknown: { label: "Not enough evidence", table: "Unknown", cls: "unk", icon: "fog" }
  };

  var ICONS = {
    check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.2l3.1 3.1 6.5-6.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    half: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 2.8a5.2 5.2 0 0 1 0 10.4z" fill="currentColor"/></svg>',
    shield: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2l5 2v4c0 3.2-2.2 5.2-5 6.2-2.8-1-5-3-5-6.2v-4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M5.5 10.5l5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    cross: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    fog: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-dasharray="2.5 2"/></svg>',
    info: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 7.2v4M8 4.8v.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    search: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10.5 10.5l3.3 3.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    cart: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h2l1.4 6.5h6.8l1.3-4.5H5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.5" cy="12.5" r="1.1" fill="currentColor"/><circle cx="11.5" cy="12.5" r="1.1" fill="currentColor"/></svg>',
    share: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7M5.5 5L8 2.5 10.5 5M3.5 9.5v3.2c0 .5.4.8.9.8h7.2c.5 0 .9-.3.9-.8V9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.4L14 13H2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6.4v3.2M8 11.4v.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
  };

  /* ------------------------------------------------------------------ Persistent State --- */
  function lsGet(k, def) {
    try { var v = root.localStorage.getItem(k); return v == null ? def : v; } catch (e) { return def; }
  }
  function lsSet(k, v) {
    try { root.localStorage.setItem(k, v); } catch (e) {}
  }
  function lsJson(k, def) {
    try { var v = root.localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; }
  }

  var state = {
    door: "armoury",         /* armoury | wanted */
    screen: "armoury",       /* armoury | battle | wanted | army | preview */
    cart: lsJson(LS_CART, []),
    wanted: lsJson(LS_WANTED, []),
    view: lsGet(LS_VIEW, "battle") === "table" ? "table" : "battle",
    site: lsGet(LS_SITE, "general"),
    useLocal: lsGet(LS_LOCAL, "0") === "1",
    scope: lsGet(LS_SCOPE, "india"),
    search: "",
    showAllSingles: false,
    showAllPairs: false,
    showTriples: false,
    previewDrugs: null,
    explainTarget: null,
    explainDrugs: null,
    animPending: false,
    animPlayedKey: null,
    lastFlyDrug: null
  };

  function validateStoredState() {
    var safety = root.BC_SAFETY;
    if (!safety) return;
    if (!Array.isArray(state.cart)) state.cart = [];
    state.cart = state.cart.filter(function (id) { return !!safety.getMeta(id); }).slice(0, 4);
    if (!Array.isArray(state.wanted)) state.wanted = [];
    state.wanted = state.wanted.filter(function (w) { return w && typeof w.id === "string"; }).map(function (w) {
      return { id: w.id, must: w.must !== false };
    });
    if (!safety.getSite(state.site)) state.site = "general";
  }

  function saveCart() { lsSet(LS_CART, JSON.stringify(state.cart)); }
  function saveWanted() { lsSet(LS_WANTED, JSON.stringify(state.wanted)); }
  function savePrefs() {
    lsSet(LS_VIEW, state.view);
    lsSet(LS_SITE, state.site);
    lsSet(LS_LOCAL, state.useLocal ? "1" : "0");
    lsSet(LS_SCOPE, state.scope);
  }

  function on() {
    try {
      if (root.SMD_ABG_FLAGS && root.SMD_ABG_FLAGS.bool) return root.SMD_ABG_FLAGS.bool("smd_abg_compass");
    } catch (e) {}
    try {
      var m = (root.location && root.location.search || "").match(/[?&]compass=([^&]+)/);
      if (m && (m[1] === "0" || m[1] === "false")) return false;
      if (root.localStorage && root.localStorage.getItem("smd_abg_compass") === "0") return false;
    } catch (e2) {}
    return true;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function haptic(kind) {
    try {
      var H = root.SMD_HAPTICS;
      if (H && typeof H[kind] === "function") H[kind]();
    } catch (e) {}
  }

  function playSound(kind) {
    try {
      var S = root.SMD_SOUND;
      if (S && S.enabled && S.enabled() && S.play) S.play(kind);
    } catch (e) {}
  }

  function abgData() { return (root.ABG && root.ABG._data) || { COVERAGE: [], COLS: [] }; }
  function Store() { return root.ABG_STORE || null; }
  function Rules() { return root.ABG_RULES || null; }
  function Safety() { return root.BC_SAFETY; }
  function Engine() { return root.BC_ENGINE; }
  function Art() { return root.BC_ART; }

  function abgDataFlagOn() {
    try {
      if (root.SMD_ABG_FLAGS && typeof root.SMD_ABG_FLAGS.data === "function") return root.SMD_ABG_FLAGS.data();
    } catch (e) {}
    return true;
  }

  function extend(a, b) {
    var out = {}, k;
    if (a) for (k in a) if (a.hasOwnProperty(k)) out[k] = a[k];
    if (b) for (k in b) if (b.hasOwnProperty(k)) out[k] = b[k];
    return out;
  }

  function currentCtx() {
    validateStoredState();
    var scope = state.scope || "india";
    var st = Store();
    if (st && st.loaded && st.loaded() && st.scopes) {
      var list = st.scopes();
      var found = false;
      for (var i = 0; i < list.length; i++) if (list[i].id === scope) { found = true; break; }
      if (!found && list.length) scope = "india";
    }
    return {
      site: state.site || "general",
      scope: scope,
      useLocal: !!state.useLocal,
      abgDataOn: abgDataFlagOn()
    };
  }

  /* ------------------------------------------------------------------ Public cross-door helpers --- */
  function addToCart(drugIdOrAgent, api) {
    validateStoredState();
    var m = Safety().getMeta(drugIdOrAgent);
    if (!m) return false;
    var idx = state.cart.indexOf(m.id);
    if (idx !== -1) {
      if (api && api.toast) api.toast(m.short + " is already in cart");
      return true;
    }
    if (state.cart.length >= 4) {
      if (api && api.toast) api.toast("Cart holds up to 4 drugs (most infections need 1-2)");
      return false;
    }
    state.cart.push(m.id);
    saveCart();
    state.lastFlyDrug = m.id;
    haptic("light");
    playSound("tick");
    if (state.cart.length === 4 && api && api.toast) {
      api.toast("Most infections need 1-2 drugs");
    } else if (api && api.toast) {
      api.toast("Added " + m.short + " to cart");
    }
    return true;
  }

  function addToWanted(orgId, api) {
    validateStoredState();
    if (!orgId) return false;
    var exists = false;
    for (var i = 0; i < state.wanted.length; i++) {
      if (state.wanted[i].id === orgId) { exists = true; break; }
    }
    if (!exists) {
      state.wanted.push({ id: orgId, must: true });
      saveWanted();
    }
    state.door = "wanted";
    state.screen = "wanted";
    haptic("light");
    if (api && api.toast) api.toast("Added " + Engine().getTargetInfo(orgId).label + " to Most Wanted");
    return true;
  }

  /* ------------------------------------------------------------------ Rendering Helpers --- */
  function renderContextBar(ctx) {
    var safety = Safety();
    var st = Store();
    var dataOn = abgDataFlagOn();
    var storeLoaded = !!(st && st.loaded && st.loaded());
    var scopes = storeLoaded ? st.scopes() : [{ id: "india", label: "India, pooled", group: "Pooled" }];

    var siteOpts = safety.SITES.map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (s.id === ctx.site ? " selected" : "") + '>' + esc(s.label) + '</option>';
    }).join("");

    var groups = {}, order = [];
    scopes.forEach(function (s) {
      var g = s.group || "Sources";
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(s);
    });
    var scopeOpts = order.map(function (g) {
      return '<optgroup label="' + esc(g) + '">' + groups[g].map(function (s) {
        return '<option value="' + esc(s.id) + '"' + (s.id === ctx.scope ? " selected" : "") + '>' + esc(s.label) + '</option>';
      }).join("") + '</optgroup>';
    }).join("");

    var chipText = !dataOn
      ? "Using built-in spectrum only"
      : !storeLoaded
        ? "Built-in spectrum active (local antibiogram loading)"
        : ctx.useLocal
          ? "Local resistance gate ON: " + scopeShortLabel(ctx.scope, scopes)
          : "Built-in spectrum active (local % shown for " + scopeShortLabel(ctx.scope, scopes) + ")";

    return '<div class="bc-top-controls">' +
      '<div class="bc-seg" role="tablist" aria-label="BugCompass mode">' +
        '<button type="button" class="bc-seg-btn' + (state.door === "armoury" ? " on" : "") + '" role="tab" aria-selected="' + (state.door === "armoury") + '" data-bc="door" data-v="armoury">Armoury</button>' +
        '<button type="button" class="bc-seg-btn' + (state.door === "wanted" ? " on" : "") + '" role="tab" aria-selected="' + (state.door === "wanted") + '" data-bc="door" data-v="wanted">Most Wanted' + (state.wanted.length ? ' <span class="bc-cnt">' + state.wanted.length + '</span>' : '') + '</button>' +
      '</div>' +
      '<div class="bc-ctx-row">' +
        '<label class="bc-field">' +
          '<span class="bc-field-lbl">Infection site</span>' +
          '<select id="bcSite" class="bc-sel" aria-label="Infection site">' + siteOpts + '</select>' +
        '</label>' +
        '<label class="bc-field">' +
          '<span class="bc-field-lbl">Local data scope</span>' +
          '<select id="bcScope" class="bc-sel" aria-label="Local resistance scope"' + (!dataOn ? " disabled" : "") + '>' + scopeOpts + '</select>' +
        '</label>' +
      '</div>' +
      '<div class="bc-local-bar">' +
        '<button type="button" class="bc-switch' + (ctx.useLocal && dataOn ? " on" : "") + '" role="switch" aria-checked="' + (ctx.useLocal && dataOn ? "true" : "false") + '" data-bc="toggle-local"' + (!dataOn ? " disabled" : "") + '>' +
          '<span class="bc-switch-track"><span class="bc-switch-thumb"></span></span>' +
          '<span class="bc-switch-txt">Use local resistance</span>' +
        '</button>' +
        '<span class="bc-data-chip">' + esc(chipText) + '</span>' +
      '</div>' +
    '</div>';
  }

  function scopeShortLabel(scopeId, scopes) {
    for (var i = 0; i < scopes.length; i++) {
      if (scopes[i].id === scopeId) {
        return scopes[i].label.replace(/\s*\([^)]*\)/g, "");
      }
    }
    return scopeId === "india" ? "India pooled" : scopeId;
  }

  function awareBadgeHtml(drugId) {
    var aw = Safety().getAware(drugId);
    if (!aw) return "";
    var lbl = Safety().awareLabel(aw);
    return '<span class="bc-aw bc-aw-' + aw + '" title="WHO AWaRe: ' + esc(lbl) + '">' + esc(lbl) + '</span>';
  }

  function drugMatchesQuery(row, meta, q) {
    if (!q) return true;
    var ql = q.toLowerCase();
    if (row.agent.toLowerCase().indexOf(ql) !== -1) return true;
    if (row.cls.toLowerCase().indexOf(ql) !== -1) return true;
    if (meta.short.toLowerCase().indexOf(ql) !== -1) return true;
    if (meta.id.toLowerCase().indexOf(ql) !== -1) return true;
    var R = Rules();
    if (R && R.canonDrug && R.DRUGS) {
      var k = R.canonDrug(meta.local) || R.canonDrug(meta.short);
      if (k && R.DRUGS[k] && R.DRUGS[k].codes) {
        var codes = R.DRUGS[k].codes;
        for (var i = 0; i < codes.length; i++) {
          if (codes[i].toLowerCase().indexOf(ql) !== -1) return true;
        }
      }
    }
    return false;
  }

  function renderMiniSpectrumDots(drugId, cols, ctx) {
    var eng = Engine();
    var dots = "";
    for (var i = 0; i < cols.length; i++) {
      var r = eng.resolve(drugId, cols[i].id, ctx);
      var c = r.status === "expected" ? "d-on" : r.status === "variable" ? "d-var" : r.status === "contraindicated_at_site" ? "d-site" : "d-no";
      dots += '<i class="bc-dot ' + c + '"></i>';
    }
    return '<span class="bc-dots" aria-hidden="true">' + dots + '</span>';
  }

  /* ------------------------------------------------------------------ Door 1: Armoury --- */
  function renderArmoury(ctx) {
    var data = abgData();
    var rows = data.COVERAGE || [];
    var cols = data.COLS || [];
    var safety = Safety();
    var art = Art();
    var q = (state.search || "").trim();

    var h = '<div class="bc-armoury">' +
      '<div class="bc-search-wrap">' +
        '<span class="bc-search-ic">' + ICONS.search + '</span>' +
        '<input type="search" id="bcSearch" class="bc-search-in" placeholder="Search antibiotic or lab code (CRO, TZP, MEM)" value="' + esc(state.search) + '" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Search antibiotics or lab codes" />' +
        (q ? '<button type="button" class="bc-search-clr" data-bc="clear-search" aria-label="Clear search">' + ICONS.close + '</button>' : '') +
      '</div>';

    var cardsHtml = "";
    var lastCls = null;
    var matchCount = 0;

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var meta = safety.getMeta(row.agent);
      if (!meta) continue;
      if (!drugMatchesQuery(row, meta, q)) continue;
      matchCount++;
      if (row.cls !== lastCls) {
        if (lastCls !== null) cardsHtml += '</div>';
        cardsHtml += '<div class="bc-cls-head">' + esc(row.cls) + '</div><div class="bc-drug-grid">';
        lastCls = row.cls;
      }
      var inCart = state.cart.indexOf(meta.id) !== -1;
      var flyCls = state.lastFlyDrug === meta.id ? " bc-card-pop" : "";
      cardsHtml += '<div class="bc-drug-card' + (inCart ? " in" : "") + flyCls + '" data-bc-longpress="' + esc(row.agent) + '">' +
        '<button type="button" class="bc-drug-main" data-bc="toggle-cart" data-drug="' + esc(meta.id) + '" aria-pressed="' + (inCart ? "true" : "false") + '" aria-label="' + esc(meta.short + (inCart ? ", in cart, tap to remove" : ", tap to add to cart")) + '">' +
          '<span class="bc-drug-art">' + art.warrior(meta.costume, null, { gen: meta.gen, decorative: true }) + '</span>' +
          '<span class="bc-drug-info">' +
            '<span class="bc-drug-top">' +
              '<span class="bc-drug-name">' + esc(meta.short) + '</span>' +
              awareBadgeHtml(meta.id) +
            '</span>' +
            (meta.short !== row.agent ? '<span class="bc-drug-sub">' + esc(row.agent) + '</span>' : '') +
            renderMiniSpectrumDots(meta.id, cols, ctx) +
          '</span>' +
          '<span class="bc-drug-act">' + (inCart ? ICONS.check + ' In cart' : '+ Add') + '</span>' +
        '</button>' +
        '<button type="button" class="bc-info-btn" data-bc="open-drug" data-agent="' + esc(row.agent) + '" aria-label="Details for ' + esc(row.agent) + '">' + ICONS.info + '</button>' +
      '</div>';
    }
    if (lastCls !== null) cardsHtml += '</div>';

    if (!matchCount) {
      cardsHtml = '<div class="bc-empty">' +
        '<b>No antibiotics match "' + esc(q) + '"</b>' +
        '<p>Try a generic name (meropenem) or a lab code (MEM, CRO, TZP).</p>' +
        '<button type="button" class="bc-btn" data-bc="clear-search">Clear search</button>' +
      '</div>';
    }

    h += cardsHtml + '</div>';
    return h;
  }

  function renderCartPill(ctx) {
    var safety = Safety();
    var art = Art();
    var count = state.cart.length;
    if (!count) {
      return '<div class="bc-cart-dock" aria-live="polite">' +
        '<div class="bc-cart-pill empty">' +
          '<span class="bc-cart-ic">' + ICONS.cart + '</span>' +
          '<span class="bc-cart-msg">Pick a warrior to start</span>' +
        '</div>' +
      '</div>';
    }
    var b = Engine().battle(state.cart, null, extend(ctx, { skipFinishThem: true }));
    var surv = b.counts.survivors;
    var avatars = state.cart.map(function (id) {
      var m = safety.getMeta(id);
      return m ? '<span class="bc-cart-av">' + art.warrior(m.costume, null, { gen: m.gen, decorative: true }) + '</span>' : "";
    }).join("");
    var verdict = surv === 0 ? "All covered" : surv + " survivor" + (surv === 1 ? "" : "s");
    return '<div class="bc-cart-dock" aria-live="polite">' +
      '<div class="bc-cart-pill ready">' +
        '<div class="bc-cart-left">' +
          '<div class="bc-cart-avs">' + avatars + '</div>' +
          '<div class="bc-cart-txt">' +
            '<b>' + count + ' in cart</b>' +
            '<span>' + esc(verdict) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="bc-cart-btns">' +
          '<button type="button" class="bc-btn-ghost" data-bc="clear-cart" aria-label="Clear cart">Clear</button>' +
          '<button type="button" class="bc-btn-pri" data-bc="open-battle">Open battle</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ Battle + Table View --- */
  function renderBattleScreen(ctx, drugIds, targetSpec, isPreview, embeddedPane) {
    var safety = Safety();
    var eng = Engine();
    var art = Art();
    var b = eng.battle(drugIds, targetSpec, ctx);
    var siteObj = safety.getSite(ctx.site);

    var h = '<div class="bc-battle' + (embeddedPane ? " bc-pane-battle" : "") + '">';

    if (!embeddedPane) {
      var backAct = isPreview ? "back-army" : "back-armoury";
      var backLbl = isPreview ? "Back to Army" : "Back to Armoury";
      h += '<div class="bc-subbar">' +
        '<button type="button" class="bc-link-btn" data-bc="' + backAct + '">&lsaquo; ' + backLbl + '</button>' +
        '<div class="bc-seg bc-seg-sm" role="group" aria-label="Result view">' +
          '<button type="button" class="bc-seg-btn' + (state.view === "battle" ? " on" : "") + '" data-bc="set-view" data-v="battle" aria-pressed="' + (state.view === "battle") + '">Battle</button>' +
          '<button type="button" class="bc-seg-btn' + (state.view === "table" ? " on" : "") + '" data-bc="set-view" data-v="table" aria-pressed="' + (state.view === "table") + '">Table</button>' +
        '</div>' +
      '</div>';
    } else {
      h += '<div class="bc-subbar">' +
        '<span class="bc-pane-title">Live Battle</span>' +
        '<div class="bc-seg bc-seg-sm" role="group" aria-label="Result view">' +
          '<button type="button" class="bc-seg-btn' + (state.view === "battle" ? " on" : "") + '" data-bc="set-view" data-v="battle" aria-pressed="' + (state.view === "battle") + '">Battle</button>' +
          '<button type="button" class="bc-seg-btn' + (state.view === "table" ? " on" : "") + '" data-bc="set-view" data-v="table" aria-pressed="' + (state.view === "table") + '">Table</button>' +
        '</div>' +
      '</div>';
    }

    if (!drugIds.length) {
      h += '<div class="bc-empty">' +
        '<b>Pick a warrior to start</b>' +
        '<p>Tap any antibiotic in the Armoury to add it to your cart and watch how bacteria respond.</p>' +
      '</div>' +
      '<p class="bc-safety">' + esc(SAFETY_FOOTER) + '</p></div>';
      return h;
    }

    /* Warriors row + actions */
    h += '<div class="bc-warriors-strip">' +
      '<div class="bc-warriors-list">';
    for (var wi = 0; wi < drugIds.length; wi++) {
      var m = safety.getMeta(drugIds[wi]);
      if (!m) continue;
      var agent = safety.getAgent(m.id);
      h += '<div class="bc-wchip">' +
        '<button type="button" class="bc-wchip-info" data-bc="open-drug" data-agent="' + esc(agent) + '">' +
          art.warrior(m.costume, null, { gen: m.gen, decorative: true }) +
          '<span>' + esc(m.short) + '</span>' +
          awareBadgeHtml(m.id) +
        '</button>' +
        (!isPreview ? '<button type="button" class="bc-wchip-rm" data-bc="remove-cart" data-drug="' + esc(m.id) + '" aria-label="Remove ' + esc(m.short) + '">&times;</button>' : '') +
      '</div>';
    }
    h += '</div>' +
      '<div class="bc-battle-acts">' +
        (isPreview ? '<button type="button" class="bc-btn-pri bc-btn-sm" data-bc="preview-add-cart">Add to cart</button>' : '') +
        '<button type="button" class="bc-btn bc-btn-sm" data-bc="share-report">' + ICONS.share + ' Report</button>' +
        (!isPreview ? '<button type="button" class="bc-btn bc-btn-sm" data-bc="clear-cart">Clear</button>' : '') +
      '</div>' +
    '</div>';

    /* Pair hazards banner */
    if (b.hazards.length) {
      for (var hi = 0; hi < b.hazards.length; hi++) {
        var hz = b.hazards[hi];
        h += '<div class="bc-banner bc-banner-danger" role="alert">' +
          '<span class="bc-banner-ic">' + ICONS.warn + '</span>' +
          '<div><b>' + (hz.severity === "hard_exclude" ? "Avoid combination: " : "Safety warning: ") + '</b>' + esc(hz.text) + '</div>' +
        '</div>';
      }
    }

    /* High-risk site safety callout */
    if (siteObj && siteObj.highRisk) {
      h += '<div class="bc-banner bc-banner-warn">' +
        '<span class="bc-banner-ic">' + ICONS.info + '</span>' +
        '<div><b>High-risk site (' + esc(siteObj.label) + '):</b> check the syndrome pathway and discuss with ID / microbiology.</div>' +
      '</div>';
    }

    /* Synergy banner */
    if (b.synergies.length) {
      for (var si = 0; si < b.synergies.length; si++) {
        h += '<div class="bc-banner bc-banner-syn">' +
          '<span class="bc-banner-ic">' + ICONS.check + '</span>' +
          '<div><b>Synergistic squad:</b> ' + esc(b.synergies[si].reason) + '</div>' +
        '</div>';
      }
    }

    if (state.view === "table") {
      h += renderBattleTable(b);
    } else {
      h += renderBattleLanes(b, drugIds, isPreview);
    }

    h += '<p class="bc-safety">' + esc(SAFETY_FOOTER) + '</p></div>';
    return h;
  }

  function renderBattleLanes(b, drugIds, isPreview) {
    var safety = Safety();
    var art = Art();
    var animKey = drugIds.join("+") + "|" + b.site + "|" + (b.useLocal ? 1 : 0) + "|" + b.scope + "|" + (state.screen);
    var shouldAnim = state.animPending && state.animPlayedKey !== animKey;
    var arenaCls = "bc-arena" + (shouldAnim ? " bc-anim-play" : " bc-anim-done");

    var h = '<div class="' + arenaCls + '" data-bc="skip-anim" data-anim-key="' + esc(animKey) + '">' +
      '<div class="bc-arena-head">' +
        '<div class="bc-arena-warriors">' +
          drugIds.map(function (id, idx) {
            var m = safety.getMeta(id);
            return m ? '<span class="bc-arena-w" style="--stagger:' + (idx * 60) + 'ms">' + art.warrior(m.costume, null, { gen: m.gen, decorative: true }) + '</span>' : "";
          }).join("") +
        '</div>' +
        '<div class="bc-arena-vs">vs</div>' +
        '<div class="bc-arena-counts">' +
          '<span class="bc-stat-pill exp">' + b.counts.defeated + ' killed</span>' +
          '<span class="bc-stat-pill var">' + b.counts.wounded + ' maybe</span>' +
          (b.counts.shielded ? '<span class="bc-stat-pill site">' + b.counts.shielded + ' site gap</span>' : '') +
          '<span class="bc-stat-pill no">' + b.counts.survivors + ' survive</span>' +
        '</div>' +
      '</div>' +
      (shouldAnim ? '<div class="bc-skip-hint">Tap anywhere to skip animation</div>' : '') +
    '</div>';

    if (b.counts.survivors === 0 && b.counts.wounded === 0 && b.counts.shielded === 0 && b.counts.fog === 0) {
      h += '<div class="bc-banner bc-banner-ok">' +
        '<span class="bc-banner-ic">' + ICONS.check + '</span>' +
        '<div><b>All targeted pathogens covered</b> in ' + esc(safety.getSite(b.site).label) + ' (' + b.counts.defeated + '/' + b.counts.total + ').</div>' +
      '</div>';
    }

    /* Render the 5 lanes in clinical priority */
    var laneDefs = [
      { key: "survivors", title: "Survivors", sub: STATUS_META.not_expected.label, items: b.lanes.survivors, cls: "no" },
      { key: "shielded", title: "Shielded here", sub: STATUS_META.contraindicated_at_site.label, items: b.lanes.shielded, cls: "site" },
      { key: "wounded", title: "Wounded", sub: STATUS_META.variable.label, items: b.lanes.wounded, cls: "var" },
      { key: "defeated", title: "Defeated", sub: STATUS_META.expected.label, items: b.lanes.defeated, cls: "exp" },
      { key: "fog", title: "In the fog", sub: STATUS_META.unknown.label, items: b.lanes.fog, cls: "unk" }
    ];

    var drugsParam = drugIds.join(",");
    for (var li = 0; li < laneDefs.length; li++) {
      var ln = laneDefs[li];
      if (!ln.items.length) continue;
      h += '<section class="bc-lane bc-lane-' + ln.cls + '" aria-label="' + esc(ln.title) + '">' +
        '<div class="bc-lane-head">' +
          '<div class="bc-lane-ttl"><span class="bc-lane-dot ' + ln.cls + '"></span><b>' + esc(ln.title) + '</b> <span class="bc-lane-cnt">' + ln.items.length + '</span></div>' +
          '<span class="bc-lane-sub">' + esc(ln.sub) + '</span>' +
        '</div>' +
        '<ul class="bc-bug-list">';

      for (var bi = 0; bi < ln.items.length; bi++) {
        var item = ln.items[bi];
        var stMeta = STATUS_META[item.status] || STATUS_META.not_expected;
        var a11yName = item.label + ", " + stMeta.label + ": " + item.taunt;
        var localTxt = item.localPct != null ? (Math.round(item.localPct) + "% S (n=" + (item.n || "?") + ")") : "";
        var killerNames = [];
        if (item.status === "expected") {
          for (var pi = 0; pi < item.perDrug.length; pi++) {
            if (item.perDrug[pi].status === "expected") {
              var km = safety.getMeta(item.perDrug[pi].drugId);
              if (km) killerNames.push(km.short);
            }
          }
        }
        var cardCls = "bc-bug-card bc-st-" + stMeta.cls + (item.status === "not_expected" ? " bc-survivor" : "");
        h += '<li class="' + cardCls + '" style="--stagger:' + (Math.min(bi, 10) * 45) + 'ms">' +
          '<div class="bc-bug-art">' + art.bug(item.targetId, item.mood, { label: a11yName }) + '</div>' +
          '<div class="bc-bug-body">' +
            '<div class="bc-bug-top">' +
              '<span class="bc-bug-name">' + esc(item.label) + '</span>' +
              (item.unrefined ? '<span class="bc-q-badge" title="Type not known: assuming the toughest">?</span>' : '') +
              '<span class="bc-state-chip ' + stMeta.cls + '">' + ICONS[stMeta.icon] + ' ' + esc(stMeta.table) + '</span>' +
            '</div>' +
            (item.status === "not_expected"
              ? '<div class="bc-taunt">' + esc(item.taunt) + '</div>'
              : '<div class="bc-bug-reason">' +
                  (item.status === "expected" && killerNames.length ? "Covered by " + esc(killerNames.join(", ")) : esc(item.reasonTexts[0] || item.taunt)) +
                '</div>') +
            (localTxt ? '<div class="bc-local-meta">Local: ' + esc(localTxt) + (item.localWarning ? ' · ' + esc(item.localWarning) : '') + '</div>' : (item.localWarning ? '<div class="bc-local-meta">' + esc(item.localWarning) + '</div>' : '')) +
          '</div>' +
          '<button type="button" class="bc-why-btn" data-bc="explain" data-target="' + esc(item.targetId) + '" data-drugs="' + esc(drugsParam) + '" aria-label="Why ' + esc(item.label) + ' is ' + esc(stMeta.table) + '">Why?</button>' +
        '</li>';
      }
      h += '</ul></section>';
    }

    /* Finish them + Hand-off to Most Wanted (for Armoury cart battle) */
    if (!isPreview && b.lanes.survivors.length > 0) {
      if (b.finishThem && b.finishThem.suggestions && b.finishThem.suggestions.length) {
        h += '<div class="bc-finish-box">' +
          '<div class="bc-finish-h">Finish them</div>' +
          '<div class="bc-finish-list">' +
          b.finishThem.suggestions.map(function (sg) {
            return '<button type="button" class="bc-finish-btn" data-bc="apply-finish" data-mode="' + esc(sg.mode) + '" data-add="' + esc(sg.addDrug) + '" data-rem="' + esc(sg.removeDrug || "") + '">' +
              '<span>' + esc(sg.label) + '</span>' +
              '<span class="bc-finish-go">Apply</span>' +
            '</button>';
          }).join("") +
          '</div>' +
        '</div>';
      }
      h += '<div class="bc-handoff-row">' +
        '<button type="button" class="bc-btn-pri bc-handoff-btn" data-bc="handoff-wanted" data-survivors="' + esc(b.lanes.survivors.map(function (s) { return s.targetId; }).join(",")) + '">' +
          'Find warriors for these ' + b.lanes.survivors.length + ' survivor' + (b.lanes.survivors.length === 1 ? "" : "s") +
        '</button>' +
      '</div>';
    }

    return h;
  }

  function renderBattleTable(b) {
    var safety = Safety();
    var drugs = b.drugIds;
    var drugsParam = drugs.join(",");
    var h = '<div class="bc-tbl-wrap"><table class="bc-tbl"><thead><tr>' +
      '<th class="bc-tbl-org">Organism</th>' +
      drugs.map(function (id) {
        var m = safety.getMeta(id);
        return '<th>' + esc(m ? m.short : id) + '</th>';
      }).join("") +
      '<th>Regimen</th><th>Local %S</th></tr></thead><tbody>';

    for (var i = 0; i < b.results.length; i++) {
      var r = b.results[i];
      var um = STATUS_META[r.status] || STATUS_META.not_expected;
      var localTxt = r.localPct != null ? (Math.round(r.localPct) + "% (n=" + (r.n || "?") + ")") : "-";
      h += '<tr>' +
        '<td class="bc-tbl-org"><button type="button" class="bc-tbl-org-btn" data-bc="explain" data-target="' + esc(r.targetId) + '" data-drugs="' + esc(drugsParam) + '">' +
          esc(r.label) + (r.unrefined ? ' <span class="bc-q-badge">?</span>' : '') +
        '</button></td>';
      for (var j = 0; j < r.perDrug.length; j++) {
        var pd = r.perDrug[j];
        var pm = STATUS_META[pd.status] || STATUS_META.not_expected;
        h += '<td><button type="button" class="bc-tbl-cell ' + pm.cls + '" data-bc="explain" data-target="' + esc(r.targetId) + '" data-drugs="' + esc(drugsParam) + '">' +
          ICONS[pm.icon] + '<span>' + esc(pm.table) + '</span></button></td>';
      }
      h += '<td><button type="button" class="bc-tbl-cell ' + um.cls + '" data-bc="explain" data-target="' + esc(r.targetId) + '" data-drugs="' + esc(drugsParam) + '">' +
        ICONS[um.icon] + '<span>' + esc(um.table) + '</span></button></td>' +
        '<td class="bc-tbl-loc">' + esc(localTxt) + '</td>' +
      '</tr>';
    }

    h += '</tbody></table></div>';
    return h;
  }

  /* ------------------------------------------------------------------ Door 2: Most Wanted + Army --- */
  function wantedEntryFor(targetId) {
    for (var i = 0; i < state.wanted.length; i++) {
      if (state.wanted[i].id === targetId) return state.wanted[i];
    }
    return null;
  }

  function findCreChoice() {
    var ids = ["cre", "cre_kpc", "cre_oxa48", "cre_mbl"];
    for (var i = 0; i < ids.length; i++) if (wantedEntryFor(ids[i])) return ids[i];
    return null;
  }

  function findEfaeciumChoice() {
    var ids = ["efaecium", "efaecium_vse", "vre"];
    for (var i = 0; i < ids.length; i++) if (wantedEntryFor(ids[i])) return ids[i];
    return null;
  }

  function renderWanted(ctx) {
    var data = abgData();
    var groups = data.GROUPS || [];
    var art = Art();

    var h = '<div class="bc-wanted">';

    if (!state.wanted.length) {
      h += '<div class="bc-wanted-hint">Pick the bugs you suspect (one or many) to assemble a ranked warrior army.</div>';
    }

    /* Refinement inline chips if CRE or E. faecium is picked */
    var crePicked = findCreChoice();
    if (crePicked) {
      var creOpts = [
        { id: "cre_kpc", label: "KPC" },
        { id: "cre_oxa48", label: "OXA-48" },
        { id: "cre_mbl", label: "NDM / MBL" },
        { id: "cre", label: "Not known" }
      ];
      h += '<div class="bc-refine-card">' +
        '<div class="bc-refine-q">CRE: which carbapenemase?</div>' +
        '<div class="bc-refine-chips">' +
        creOpts.map(function (o) {
          return '<button type="button" class="bc-chip' + (crePicked === o.id ? " on" : "") + '" data-bc="refine-wanted" data-family="cre" data-id="' + o.id + '">' + esc(o.label) + '</button>';
        }).join("") +
        '</div>' +
        (crePicked === "cre" ? '<div class="bc-refine-note">Type not known: assuming the toughest across KPC, OXA-48 and NDM/MBL.</div>' : '') +
      '</div>';
    }

    var efPicked = findEfaeciumChoice();
    if (efPicked) {
      var efOpts = [
        { id: "vre", label: "VRE" },
        { id: "efaecium_vse", label: "VSE (vancomycin-susceptible)" },
        { id: "efaecium", label: "Not known" }
      ];
      h += '<div class="bc-refine-card">' +
        '<div class="bc-refine-q">E. faecium: VRE status?</div>' +
        '<div class="bc-refine-chips">' +
        efOpts.map(function (o) {
          return '<button type="button" class="bc-chip' + (efPicked === o.id ? " on" : "") + '" data-bc="refine-wanted" data-family="efaecium" data-id="' + o.id + '">' + esc(o.label) + '</button>';
        }).join("") +
        '</div>' +
        (efPicked === "efaecium" ? '<div class="bc-refine-note">Type not known: assuming VRE until confirmed.</div>' : '') +
      '</div>';
    }

    for (var gi = 0; gi < groups.length; gi++) {
      var g = groups[gi];
      h += '<div class="bc-cls-head">' + esc(g.name) + '</div><div class="bc-poster-grid">';
      for (var ci = 0; ci < g.cols.length; ci++) {
        var col = g.cols[ci];
        var effId = col.id === "cre" ? (crePicked || "cre") : col.id === "efaecium" ? (efPicked || "efaecium") : col.id;
        var entry = wantedEntryFor(effId);
        var picked = !!entry;
        var info = Engine().getTargetInfo(effId);
        var dispLabel = picked && effId !== col.id ? info.label : col.label;

        h += '<div class="bc-poster' + (picked ? " on" : "") + '">' +
          '<button type="button" class="bc-poster-main" data-bc="toggle-wanted" data-org="' + esc(effId) + '" data-base="' + esc(col.id) + '" aria-pressed="' + (picked ? "true" : "false") + '">' +
            '<span class="bc-poster-art">' + art.bug(effId, "idle", { decorative: true }) + '</span>' +
            '<span class="bc-poster-name">' + esc(dispLabel) + '</span>' +
          '</button>' +
          '<div class="bc-poster-foot">' +
            (picked
              ? '<button type="button" class="bc-must-btn' + (entry.must ? " must" : " nice") + '" data-bc="toggle-must" data-org="' + esc(effId) + '">' + (entry.must ? "Must kill" : "Nice to kill") + '</button>'
              : '<button type="button" class="bc-poster-info" data-bc="open-org" data-org="' + esc(col.id) + '" aria-label="Microbiology notes for ' + esc(col.label) + '">' + ICONS.info + '</button>') +
          '</div>' +
        '</div>';
      }
      h += '</div>';
    }

    h += '</div>';
    return h;
  }

  function renderWantedBar() {
    var count = state.wanted.length;
    if (!count) {
      return '<div class="bc-cart-dock" aria-live="polite">' +
        '<div class="bc-cart-pill empty">' +
          '<span class="bc-cart-msg">Pick the bugs you suspect</span>' +
        '</div>' +
      '</div>';
    }
    return '<div class="bc-cart-dock" aria-live="polite">' +
      '<div class="bc-cart-pill ready">' +
        '<div class="bc-cart-txt">' +
          '<b>' + count + ' bug' + (count === 1 ? "" : "s") + ' wanted</b>' +
          '<span>Tap to rank warrior army</span>' +
        '</div>' +
        '<div class="bc-cart-btns">' +
          '<button type="button" class="bc-btn-ghost" data-bc="clear-wanted">Clear</button>' +
          '<button type="button" class="bc-btn-pri" data-bc="assemble-army">Assemble army</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderArmy(ctx, embeddedPane) {
    validateStoredState();
    if (!state.wanted.length) {
      return '<div class="bc-army"><div class="bc-empty"><b>Pick the bugs you suspect</b><p>Select one or more organisms in Most Wanted to assemble a ranked warrior army.</p></div></div>';
    }

    var eng = Engine();
    var safety = Safety();
    var art = Art();
    var rankCtx = extend(ctx, { includeTriples: state.showTriples });
    var res = eng.rank(state.wanted, rankCtx);

    var h = '<div class="bc-army">';
    if (!embeddedPane) {
      h += '<div class="bc-subbar">' +
        '<button type="button" class="bc-link-btn" data-bc="back-wanted">&lsaquo; Edit Most Wanted</button>' +
        '<span class="bc-army-count">' + res.pickedTargets.length + ' target' + (res.pickedTargets.length === 1 ? "" : "s") + '</span>' +
      '</div>';
    } else {
      h += '<div class="bc-subbar"><span class="bc-pane-title">Warrior Army</span><span class="bc-army-count">' + res.pickedTargets.length + ' target' + (res.pickedTargets.length === 1 ? "" : "s") + '</span></div>';
    }

    /* Target summary strip */
    h += '<div class="bc-target-strip">';
    for (var ti = 0; ti < res.pickedTargets.length; ti++) {
      var pt = res.pickedTargets[ti];
      var info = eng.getTargetInfo(pt.id);
      h += '<span class="bc-tchip' + (pt.must ? " must" : " nice") + '">' +
        esc(info.short || info.label) + (pt.must ? "" : " (nice)") +
      '</span>';
    }
    h += '</div>';

    if (res.hasUnrefined) {
      h += '<div class="bc-banner bc-banner-warn">' +
        '<span class="bc-banner-ic">' + ICONS.info + '</span>' +
        '<div><b>Type not known: assuming the toughest.</b> Refine carbapenemase or VRE status in Most Wanted for narrower options.</div>' +
      '</div>';
    }

    var anyFullCover = res.candidates.some(function (c) { return c.allMustExpected; });
    if (!anyFullCover) {
      h += '<div class="bc-banner bc-banner-danger">' +
        '<span class="bc-banner-ic">' + ICONS.warn + '</span>' +
        '<div><b>No 1- or 2-drug option covers all must-kill bugs.</b> Showing closest partial options. ' +
        (!state.showTriples ? 'Try 3-drug squads below or talk to ID / microbiology.' : 'Talk to ID / microbiology for targeted therapy.') +
        '</div>' +
      '</div>';
    }

    var shownSingles = state.showAllSingles ? res.singles : res.singles.filter(function (c) { return c.title !== "Recruit"; }).slice(0, 5);
    if (!shownSingles.length && res.singles.length) shownSingles = res.singles.slice(0, 3);
    var shownPairs = state.showAllPairs ? res.pairs : res.pairs.filter(function (c) { return c.title !== "Recruit"; }).slice(0, 8);
    if (!shownPairs.length && res.pairs.length) shownPairs = res.pairs.slice(0, 5);

    if (shownSingles.length) {
      h += '<div class="bc-cls-head">Single warriors</div><div class="bc-army-list">';
      for (var si = 0; si < shownSingles.length; si++) {
        h += renderWarriorCard(shownSingles[si], safety, art);
      }
      h += '</div>';
      if (res.singles.length > shownSingles.length) {
        h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-all-singles">Show all single warriors (' + res.singles.length + ')</button>';
      }
    }

    if (shownPairs.length) {
      h += '<div class="bc-cls-head">2-drug squads</div><div class="bc-army-list">';
      for (var pi = 0; pi < shownPairs.length; pi++) {
        h += renderWarriorCard(shownPairs[pi], safety, art);
      }
      h += '</div>';
      if (res.pairs.length > shownPairs.length) {
        h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-all-pairs">Show all 2-drug squads (' + res.pairs.length + ')</button>';
      }
    }

    if (state.showTriples && res.triples.length) {
      h += '<div class="bc-cls-head">3-drug squads</div><div class="bc-army-list">';
      for (var tri = 0; tri < Math.min(8, res.triples.length); tri++) {
        h += renderWarriorCard(res.triples[tri], safety, art);
      }
      h += '</div>';
    } else if (!state.showTriples) {
      h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-triples">Show 3-drug squads</button>';
    }

    h += '<p class="bc-safety">' + esc(SAFETY_FOOTER) + '</p></div>';
    return h;
  }

  function renderWarriorCard(cand, safety, art) {
    var drugsParam = cand.drugIds.join(",");
    var titledName = cand.drugIds.map(function (id, idx) {
      var m = safety.getMeta(id);
      var t = idx === 0 ? cand.title : "";
      return (t ? t + " " : "") + (m ? m.short : id);
    }).join(" + ");

    var artHtml = cand.drugIds.map(function (id, idx) {
      var m = safety.getMeta(id);
      return m ? art.warrior(m.costume, idx === 0 ? cand.title : null, { gen: m.gen, decorative: true }) : "";
    }).join("");

    var chipsHtml = cand.results.map(function (r) {
      var u = r.union;
      var sm = STATUS_META[u.status] || STATUS_META.not_expected;
      var info = Engine().getTargetInfo(r.target.id);
      var loc = u.localPct != null ? (" " + Math.round(u.localPct) + "% (n=" + (u.n || "?") + ")") : "";
      return '<span class="bc-ochip ' + sm.cls + '">' + ICONS[sm.icon] + ' <b>' + esc(info.short || info.label) + '</b>' + esc(loc) + '</span>';
    }).join("");

    var awLabels = [];
    cand.drugIds.forEach(function (id) {
      var aw = safety.getAware(id);
      if (aw) awLabels.push(awareBadgeHtml(id));
    });

    return '<article class="bc-wcard' + (cand.wise ? " wise" : "") + '">' +
      '<div class="bc-wcard-top" data-bc="preview-army" data-drugs="' + esc(drugsParam) + '" role="button" tabindex="0">' +
        '<div class="bc-wcard-art' + (cand.drugIds.length > 1 ? " squad" : "") + '">' + artHtml + '</div>' +
        '<div class="bc-wcard-main">' +
          '<div class="bc-wcard-badges">' +
            (cand.wise ? '<span class="bc-badge-wise">Wise pick</span>' : '') +
            (cand.royalGuard ? '<span class="bc-badge-guard">Royal Guard</span>' : '') +
            (cand.squadType ? '<span class="bc-badge-sq ' + cand.squadType.toLowerCase() + '">' + esc(cand.squadType) + '</span>' : '') +
            awLabels.join("") +
          '</div>' +
          '<div class="bc-wcard-title">' + esc(titledName) + '</div>' +
          '<div class="bc-wcard-chips">' + chipsHtml + '</div>' +
          (cand.rankingExplanation.length ? '<div class="bc-wcard-why">' + esc(cand.rankingExplanation[0]) + '</div>' : '') +
          (cand.highWarnings.length ? '<div class="bc-wcard-warn">' + ICONS.warn + ' ' + esc(cand.highWarnings[0].text) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="bc-wcard-foot">' +
        '<button type="button" class="bc-btn bc-btn-sm" data-bc="preview-army" data-drugs="' + esc(drugsParam) + '">Preview battle</button>' +
        '<button type="button" class="bc-btn-pri bc-btn-sm" data-bc="army-add-cart" data-drugs="' + esc(drugsParam) + '">Add to cart</button>' +
      '</div>' +
    '</article>';
  }

  /* ------------------------------------------------------------------ Why? Explanation Sheet --- */
  function renderExplainSheet(ctx) {
    if (!state.explainTarget) return "";
    var targetId = state.explainTarget;
    var drugIds = state.explainDrugs && state.explainDrugs.length ? state.explainDrugs : state.cart;
    var safety = Safety();
    var eng = Engine();
    var art = Art();
    var info = eng.getTargetInfo(targetId);
    var u = eng.union(drugIds, targetId, ctx);
    var stMeta = STATUS_META[u.status] || STATUS_META.not_expected;
    var siteObj = safety.getSite(ctx.site);

    var h = '<div class="bc-sheet-backdrop" data-bc="close-explain" role="dialog" aria-modal="true" aria-label="Coverage explanation">' +
      '<div class="bc-sheet">' +
        '<div class="bc-sheet-grab"></div>' +
        '<div class="bc-sheet-head">' +
          '<div class="bc-sheet-bug">' + art.bug(targetId, u.mood, { decorative: true }) + '</div>' +
          '<div class="bc-sheet-titles">' +
            '<div class="bc-sheet-title">' + esc(info.label) + '</div>' +
            '<div class="bc-sheet-sub">' + esc(stMeta.table) + ' in ' + esc(siteObj.label) + '</div>' +
          '</div>' +
          '<button type="button" class="bc-sheet-close" data-bc="close-explain" aria-label="Close">' + ICONS.close + '</button>' +
        '</div>' +
        '<div class="bc-sheet-body">';

    if (u.unrefined) {
      h += '<div class="bc-banner bc-banner-warn"><span class="bc-banner-ic">' + ICONS.info + '</span><div>Type not known: assuming the toughest mechanism across subtypes.</div></div>';
    }

    h += '<div class="bc-sheet-sec"><h4>Why this verdict</h4><ul>' +
      u.reasonTexts.map(function (rt) { return '<li>' + esc(rt) + '</li>'; }).join("") +
    '</ul></div>';

    if (u.perDrug.length) {
      h += '<div class="bc-sheet-sec"><h4>Per-antibiotic breakdown</h4><ul class="bc-pd-list">';
      for (var i = 0; i < u.perDrug.length; i++) {
        var pd = u.perDrug[i];
        var m = safety.getMeta(pd.drugId);
        var pm = STATUS_META[pd.status] || STATUS_META.not_expected;
        var loc = pd.localPct != null ? (Math.round(pd.localPct) + "% S (n=" + (pd.n || "?") + ")") : "No local data for this bug";
        h += '<li>' +
          '<div class="bc-pd-row"><b>' + esc(m ? m.short : pd.drugId) + '</b><span class="bc-state-chip ' + pm.cls + '">' + esc(pm.table) + '</span></div>' +
          '<div class="bc-pd-why">' + esc(pd.reasonTexts[0] || "") + '</div>' +
          '<div class="bc-pd-loc">' + esc(loc) + '</div>' +
        '</li>';
      }
      h += '</ul></div>';
    }

    var dossierId = safety.SUB_TARGETS[targetId] ? safety.SUB_TARGETS[targetId].parent : targetId;
    h += '<div class="bc-sheet-acts">' +
      '<button type="button" class="bc-btn" data-bc="open-org" data-org="' + esc(dossierId) + '">Open microbiology dossier</button>' +
      '<button type="button" class="bc-btn-pri" data-bc="close-explain">Done</button>' +
    '</div></div></div></div>';
    return h;
  }

  /* ------------------------------------------------------------------ PDF / Share Report --- */
  function buildBattleReportHtml(ctx) {
    var safety = Safety();
    var eng = Engine();
    var drugIds = state.screen === "preview" && state.previewDrugs ? state.previewDrugs : state.cart;
    var targetSpec = state.screen === "preview" && state.wanted.length ? state.wanted : null;
    var b = eng.battle(drugIds, targetSpec, ctx);
    var st = Store();
    var ver = (st && st.loaded && st.loaded() && st.data() && st.data().version) || "builtin";
    var drugList = drugIds.map(function (id) { var m = safety.getMeta(id); return m ? m.short : id; }).join(" + ") || "None";

    var lanesHtml = [
      ["Survivors (Not covered)", b.lanes.survivors],
      ["Shielded at site", b.lanes.shielded],
      ["Wounded (Variable)", b.lanes.wounded],
      ["Defeated (Killed)", b.lanes.defeated],
      ["In the fog", b.lanes.fog]
    ].map(function (pair) {
      if (!pair[1].length) return "";
      return '<h3>' + esc(pair[0]) + ' (' + pair[1].length + ')</h3><ul>' +
        pair[1].map(function (item) {
          var loc = item.localPct != null ? " | Local: " + Math.round(item.localPct) + "% S (n=" + (item.n || "?") + ")" : "";
          return '<li><b>' + esc(item.label) + '</b>: ' + esc(item.reasonTexts[0] || item.taunt) + esc(loc) + '</li>';
        }).join("") +
      '</ul>';
    }).join("");

    return '<!doctype html><html><head><meta charset="utf-8"><title>BugCompass Battle Report</title>' +
      '<style>body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#101820;padding:24px;line-height:1.45}' +
      'h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:14px 0 6px}h3{font-size:13px;margin:12px 0 4px}' +
      '.meta{font-size:12px;color:#475569;margin-bottom:12px;border-bottom:1px solid #cbd5e1;padding-bottom:8px}' +
      '.haz{background:#fbe7e9;border:1px solid #efa9b1;padding:8px 10px;border-radius:6px;margin:8px 0;font-size:12px}' +
      'ul{margin:4px 0 10px;padding-left:18px;font-size:12px}li{margin:3px 0}' +
      '.ft{margin-top:18px;border-top:1px solid #cbd5e1;padding-top:8px;font-size:11px;color:#475569}</style></head><body>' +
      '<h1>StewardMD BugCompass Battle Report</h1>' +
      '<div class="meta"><b>Regimen:</b> ' + esc(drugList) + '<br>' +
      '<b>Site:</b> ' + esc(safety.getSite(b.site).label) + ' | <b>Scope:</b> ' + esc(b.scopeLabel) +
      ' | <b>Local gate:</b> ' + (b.useLocal ? "ON" : "OFF") + ' | <b>KB version:</b> ' + esc(ver) + '</div>' +
      b.hazards.map(function (hz) { return '<div class="haz"><b>Warning:</b> ' + esc(hz.text) + '</div>'; }).join("") +
      lanesHtml +
      '<div class="ft">' + esc(SAFETY_FOOTER) + '</div></body></html>';
  }

  function shareBattleReport(ctx, api) {
    var html = buildBattleReportHtml(ctx);
    try {
      if (root.SMD_NATIVE && typeof root.SMD_NATIVE.sharePdfFromHtml === "function") {
        root.SMD_NATIVE.sharePdfFromHtml(html, "bugcompass-battle", "BugCompass Battle Report").catch(function () {});
        return;
      }
    } catch (e) {}
    try {
      var pw = root.open("", "_blank");
      if (pw && pw.document) {
        pw.document.open(); pw.document.write(html); pw.document.close();
        setTimeout(function () { try { pw.focus(); pw.print(); } catch (x) {} }, 250);
        return;
      }
    } catch (e2) {}
    if (api && api.toast) api.toast("Battle report ready");
  }

  /* ------------------------------------------------------------------ Main Render --- */
  function render() {
    validateStoredState();
    var ctx = currentCtx();
    var h = '<div class="bc">';
    h += renderContextBar(ctx);

    if (state.screen === "battle") {
      h += renderBattleScreen(ctx, state.cart, null, false, false);
    } else if (state.screen === "preview") {
      h += renderBattleScreen(ctx, state.previewDrugs || [], state.wanted.length ? state.wanted : null, true, false);
    } else if (state.screen === "army") {
      h += '<div class="bc-split">' +
        '<div class="bc-split-left">' + renderWanted(ctx) + '</div>' +
        '<div class="bc-split-right">' + renderArmy(ctx, false) + '</div>' +
      '</div>';
    } else if (state.door === "wanted") {
      h += '<div class="bc-split">' +
        '<div class="bc-split-left">' + renderWanted(ctx) + '</div>' +
        '<div class="bc-split-right bc-desktop-only">' + renderArmy(ctx, true) + '</div>' +
      '</div>';
      h += renderWantedBar();
    } else {
      h += '<div class="bc-split">' +
        '<div class="bc-split-left">' + renderArmoury(ctx) + '</div>' +
        '<div class="bc-split-right bc-desktop-only">' + renderBattleScreen(ctx, state.cart, null, false, true) + '</div>' +
      '</div>';
      h += renderCartPill(ctx);
    }

    h += renderExplainSheet(ctx);
    h += '</div>';
    return h;
  }

  /* ------------------------------------------------------------------ Lifecycle & Events --- */
  var animTimer = null;
  var lpTimer = null;
  var lpFired = false;
  var _lastApi = null;

  function mounted(bodyEl, api) {
    if (api) _lastApi = api;
    if (!bodyEl) return;
    /* One-shot battle animation on open */
    var arena = bodyEl.querySelector(".bc-arena.bc-anim-play");
    if (arena && state.animPending) {
      var key = arena.getAttribute("data-anim-key");
      state.animPlayedKey = key;
      state.animPending = false;
      clearTimeout(animTimer);
      animTimer = setTimeout(function () {
        if (arena) {
          arena.classList.remove("bc-anim-play");
          arena.classList.add("bc-anim-done");
        }
      }, 1400);
    }
    state.lastFlyDrug = null;

    /* Long-press handler for Armoury drug cards */
    if (!bodyEl.__bcLpBound) {
      bodyEl.__bcLpBound = true;
      bodyEl.addEventListener("pointerdown", function (e) {
        var card = e.target.closest && e.target.closest("[data-bc-longpress]");
        if (!card || e.target.closest("[data-bc='open-drug']")) return;
        lpFired = false;
        clearTimeout(lpTimer);
        var agent = card.getAttribute("data-bc-longpress");
        lpTimer = setTimeout(function () {
          lpFired = true;
          haptic("medium");
          if (_lastApi && _lastApi.openDrug) _lastApi.openDrug(agent);
          else if (root.ABG && root.ABG._openDrug) root.ABG._openDrug(agent);
        }, 480);
      });
      ["pointerup", "pointercancel", "pointermove"].forEach(function (ev) {
        bodyEl.addEventListener(ev, function () { clearTimeout(lpTimer); });
      });
    }
  }

  function click(e, api) {
    if (lpFired) { lpFired = false; return true; }
    var target = e.target;
    var b = target && target.closest ? target.closest("[data-bc]") : null;
    if (!b) return false;
    var act = b.getAttribute("data-bc");
    var ctx = currentCtx();

    if (act === "door") {
      var d = b.getAttribute("data-v");
      state.door = d === "wanted" ? "wanted" : "armoury";
      state.screen = state.door;
      haptic("selection");
      api.render();
      return true;
    }

    if (act === "toggle-local") {
      state.useLocal = !state.useLocal;
      savePrefs();
      haptic("selection");
      api.render();
      return true;
    }

    if (act === "clear-search") {
      state.search = "";
      api.render();
      var si = api.root && api.root.querySelector("#bcSearch");
      if (si) si.focus();
      return true;
    }

    if (act === "open-drug") {
      var agent = b.getAttribute("data-agent");
      if (agent && api.openDrug) api.openDrug(agent);
      return true;
    }

    if (act === "open-org") {
      var oid = b.getAttribute("data-org");
      if (oid) {
        if (api.openOrgId) api.openOrgId(oid);
        else if (api.openOrg) api.openOrg(Engine().getTargetInfo(oid).label || oid);
      }
      return true;
    }

    if (act === "toggle-cart") {
      var drugId = b.getAttribute("data-drug");
      var idx = state.cart.indexOf(drugId);
      if (idx !== -1) {
        state.cart.splice(idx, 1);
        saveCart();
        haptic("light");
      } else {
        if (state.cart.length >= 4) {
          api.toast && api.toast("Cart holds up to 4 drugs (most infections need 1-2)");
          return true;
        }
        state.cart.push(drugId);
        saveCart();
        state.lastFlyDrug = drugId;
        haptic("light");
        playSound("tick");
        if (state.cart.length === 4 && api.toast) {
          api.toast("Most infections need 1-2 drugs");
        }
      }
      api.render();
      return true;
    }

    if (act === "remove-cart") {
      var rId = b.getAttribute("data-drug");
      state.cart = state.cart.filter(function (x) { return x !== rId; });
      saveCart();
      haptic("light");
      if (!state.cart.length && state.screen === "battle") state.screen = "armoury";
      api.render();
      return true;
    }

    if (act === "clear-cart") {
      state.cart = [];
      saveCart();
      if (state.screen === "battle") state.screen = "armoury";
      haptic("light");
      api.render();
      return true;
    }

    if (act === "open-battle") {
      if (!state.cart.length) return true;
      state.screen = "battle";
      state.animPending = true;
      state.animPlayedKey = null;
      var battleRes = Engine().battle(state.cart, null, extend(ctx, { skipFinishThem: true }));
      if (battleRes.counts.survivors === 0) {
        haptic("success");
        playSound("success");
      } else {
        haptic("warning");
        playSound("error");
      }
      api.render();
      return true;
    }

    if (act === "skip-anim") {
      state.animPending = false;
      var arena = api.root && api.root.querySelector(".bc-arena");
      if (arena) {
        arena.classList.remove("bc-anim-play");
        arena.classList.add("bc-anim-done");
      }
      return true;
    }

    if (act === "back-armoury") {
      state.door = "armoury";
      state.screen = "armoury";
      api.render();
      return true;
    }

    if (act === "back-wanted") {
      state.door = "wanted";
      state.screen = "wanted";
      api.render();
      return true;
    }

    if (act === "back-army") {
      state.door = "wanted";
      state.screen = "army";
      api.render();
      return true;
    }

    if (act === "set-view") {
      state.view = b.getAttribute("data-v") === "table" ? "table" : "battle";
      savePrefs();
      api.render();
      return true;
    }

    if (act === "apply-finish") {
      var mode = b.getAttribute("data-mode");
      var addId = b.getAttribute("data-add");
      var remId = b.getAttribute("data-rem");
      if (mode === "swap" && remId) {
        state.cart = state.cart.map(function (x) { return x === remId ? addId : x; });
      } else if (addId && state.cart.indexOf(addId) === -1) {
        state.cart.push(addId);
      }
      saveCart();
      state.animPending = true;
      state.animPlayedKey = null;
      haptic("light");
      playSound("tick");
      api.render();
      return true;
    }

    if (act === "handoff-wanted") {
      var rawSurv = b.getAttribute("data-survivors") || "";
      var ids = rawSurv ? rawSurv.split(",").filter(Boolean) : [];
      state.wanted = ids.map(function (id) { return { id: id, must: true }; });
      saveWanted();
      state.door = "wanted";
      state.screen = "wanted";
      haptic("selection");
      api.render();
      return true;
    }

    if (act === "share-report") {
      shareBattleReport(ctx, api);
      return true;
    }

    if (act === "toggle-wanted") {
      var wOrg = b.getAttribute("data-org");
      var existing = wantedEntryFor(wOrg);
      if (existing) {
        state.wanted = state.wanted.filter(function (w) { return w.id !== wOrg; });
      } else {
        state.wanted.push({ id: wOrg, must: true });
      }
      saveWanted();
      haptic("light");
      api.render();
      return true;
    }

    if (act === "toggle-must") {
      var mOrg = b.getAttribute("data-org");
      state.wanted = state.wanted.map(function (w) {
        return w.id === mOrg ? { id: w.id, must: !w.must } : w;
      });
      saveWanted();
      haptic("selection");
      api.render();
      return true;
    }

    if (act === "refine-wanted") {
      var fam = b.getAttribute("data-family");
      var newId = b.getAttribute("data-id");
      var famIds = fam === "cre" ? ["cre", "cre_kpc", "cre_oxa48", "cre_mbl"] : ["efaecium", "efaecium_vse", "vre"];
      var keptMust = true;
      state.wanted = state.wanted.filter(function (w) {
        if (famIds.indexOf(w.id) !== -1) { keptMust = w.must; return false; }
        return true;
      });
      state.wanted.push({ id: newId, must: keptMust });
      saveWanted();
      haptic("selection");
      api.render();
      return true;
    }

    if (act === "clear-wanted") {
      state.wanted = [];
      saveWanted();
      state.screen = "wanted";
      haptic("light");
      api.render();
      return true;
    }

    if (act === "assemble-army") {
      if (!state.wanted.length) return true;
      state.showAllSingles = false;
      state.showAllPairs = false;
      state.showTriples = false;
      state.screen = "army";
      haptic("medium");
      api.render();
      return true;
    }

    if (act === "show-all-singles") { state.showAllSingles = true; api.render(); return true; }
    if (act === "show-all-pairs") { state.showAllPairs = true; api.render(); return true; }
    if (act === "show-triples") { state.showTriples = true; api.render(); return true; }

    if (act === "preview-army") {
      var pDrugs = (b.getAttribute("data-drugs") || "").split(",").filter(Boolean);
      if (!pDrugs.length) return true;
      state.previewDrugs = pDrugs;
      state.screen = "preview";
      state.animPending = true;
      state.animPlayedKey = null;
      api.render();
      return true;
    }

    if (act === "army-add-cart" || act === "preview-add-cart") {
      var addDrugs = act === "preview-add-cart"
        ? (state.previewDrugs || [])
        : (b.getAttribute("data-drugs") || "").split(",").filter(Boolean);
      addDrugs.forEach(function (id) {
        if (state.cart.indexOf(id) === -1 && state.cart.length < 4) state.cart.push(id);
      });
      saveCart();
      haptic("success");
      playSound("tick");
      api.toast && api.toast("Added to cart (" + state.cart.length + " in cart)");
      if (act === "preview-add-cart") {
        state.door = "armoury";
        state.screen = "battle";
      }
      api.render();
      return true;
    }

    if (act === "explain") {
      state.explainTarget = b.getAttribute("data-target");
      var dp = b.getAttribute("data-drugs") || "";
      state.explainDrugs = dp ? dp.split(",").filter(Boolean) : state.cart.slice();
      api.render();
      var closeBtn = api.root && api.root.querySelector(".bc-sheet-close");
      if (closeBtn) closeBtn.focus();
      return true;
    }

    if (act === "close-explain") {
      if (b.classList.contains("bc-sheet-backdrop") && target !== b) return true;
      state.explainTarget = null;
      state.explainDrugs = null;
      api.render();
      return true;
    }

    return false;
  }

  function change(e, api) {
    var id = e.target && e.target.id;
    if (id === "bcSite") {
      state.site = e.target.value || "general";
      savePrefs();
      api.render();
      return true;
    }
    if (id === "bcScope") {
      state.scope = e.target.value || "india";
      savePrefs();
      api.render();
      return true;
    }
    return false;
  }

  function input(e, api) {
    var id = e.target && e.target.id;
    if (id === "bcSearch") {
      state.search = e.target.value || "";
      var pos = e.target.selectionStart;
      api.render();
      var el = api.root && api.root.querySelector("#bcSearch");
      if (el) {
        el.focus();
        try { el.setSelectionRange(pos, pos); } catch (x) {}
      }
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ Scoped CSS (.bc-*) --- */
  var css = [
    "@media (max-width:420px){html #abgOverlay.abg-pro.abg:not(#_) .abg-tabs:has([data-tab='compass']){gap:14px;padding:0 16px}html #abgOverlay.abg-pro.abg:not(#_) .abg-tabs:has([data-tab='compass']) .abg-tab{font-size:14px}}",
    ".bc{display:flex;flex-direction:column;gap:12px;padding-bottom:84px;min-width:0;max-width:100%;font-family:var(--f)}",
    ".bc *{box-sizing:border-box}",
    ".bc button:focus-visible,.bc select:focus-visible,.bc input:focus-visible,[data-bc]:focus-visible{outline:2px solid var(--tl);outline-offset:2px}",
    ".bc-top-controls{display:flex;flex-direction:column;gap:10px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px}",
    ".bc-seg{display:flex;background:var(--track);padding:3px;border-radius:9px;gap:3px}",
    ".bc-seg-sm{flex:none;width:auto}",
    ".bc-seg-btn{flex:1;min-height:40px;padding:8px 12px;border:0;border-radius:7px;background:transparent;color:var(--ink2);font:600 13.5px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .15s ease-out,color .15s ease-out,transform 120ms ease-out}",
    ".bc-seg-btn:active{transform:scale(0.97)}",
    ".bc-seg-btn.on{background:var(--panel);color:var(--ink);box-shadow:0 1px 2px rgba(15,23,42,.12)}",
    ".bc-cnt{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--tl);color:#fff;font:700 11px var(--f);font-variant-numeric:tabular-nums}",
    "body.dark .bc-cnt{color:#101820}",
    ".bc-ctx-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}",
    "@media (max-width:440px){.bc-ctx-row{grid-template-columns:1fr}}",
    ".bc-field{display:flex;flex-direction:column;gap:4px;min-width:0}",
    ".bc-field-lbl{font:600 12px var(--f);color:var(--mut)}",
    ".bc-sel{width:100%;min-height:44px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:600 13.5px var(--f)}",
    ".bc-local-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;border-top:1px solid var(--line)}",
    ".bc-switch{display:inline-flex;align-items:center;gap:9px;min-height:44px;padding:4px 0;border:0;background:none;color:var(--ink);font:600 13px var(--f);cursor:pointer;text-align:left}",
    ".bc-switch-track{position:relative;width:40px;height:24px;border-radius:999px;background:var(--track);border:1px solid var(--line);transition:background .18s ease-out;flex:none}",
    ".bc-switch-thumb{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:var(--panel);border:1px solid var(--line);transition:transform .18s cubic-bezier(.23,1,.32,1)}",
    ".bc-switch.on .bc-switch-track{background:var(--tl);border-color:var(--tl)}",
    ".bc-switch.on .bc-switch-thumb{transform:translateX(16px)}",
    ".bc-switch:disabled{opacity:.5;cursor:not-allowed}",
    ".bc-data-chip{font:500 12px/1.35 var(--f);color:var(--mut)}",
    /* Search */
    ".bc-search-wrap{display:flex;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:4px 10px;min-height:44px}",
    ".bc-search-wrap:focus-within{border-color:var(--tl)}",
    ".bc-search-ic{display:flex;color:var(--mut)}.bc-search-ic svg{width:16px;height:16px}",
    ".bc-search-in{flex:1;min-width:0;border:0;background:none;color:var(--ink);font:500 14px var(--f);padding:8px 0;outline:none}",
    ".bc-search-in::placeholder{color:var(--mut)}",
    ".bc-search-clr{border:0;background:var(--track);color:var(--ink);width:36px;height:36px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
    ".bc-search-clr svg{width:14px;height:14px}",
    /* Class headers & drug cards */
    ".bc-cls-head{font:600 12.5px var(--f);color:var(--mut);margin:14px 2px 6px}",
    ".bc-drug-grid{display:grid;grid-template-columns:1fr;gap:8px}",
    ".bc-drug-card{display:flex;align-items:stretch;background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;transition:border-color .15s ease-out,transform 140ms ease-out}",
    ".bc-drug-card.in{border-color:var(--tl);background:var(--tls)}",
    ".bc-drug-card.bc-card-pop{animation:bcPop 260ms cubic-bezier(.23,1,.32,1)}",
    "@keyframes bcPop{0%{transform:scale(0.96)}60%{transform:scale(1.02)}100%{transform:scale(1)}}",
    ".bc-drug-main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;padding:10px 8px 10px 10px;border:0;background:none;text-align:left;cursor:pointer;min-height:60px;color:var(--ink)}",
    ".bc-drug-main:active{transform:scale(0.985)}",
    ".bc-drug-art{flex:none;width:44px;height:44px;display:flex;align-items:center;justify-content:center}",
    ".bc-drug-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}",
    ".bc-drug-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
    ".bc-drug-name{font:600 14.5px/1.25 var(--f);color:var(--ink)}",
    ".bc-drug-sub{font:500 11.5px/1.25 var(--f);color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".bc-aw{display:inline-block;padding:1px 6px;border-radius:4px;font:700 10.5px/1.35 var(--f)}",
    ".bc-aw-A{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-aw-W{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
    ".bc-aw-R{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
    ".bc-dots{display:flex;flex-wrap:wrap;gap:2.5px;margin-top:2px}",
    ".bc-dot{width:5px;height:5px;border-radius:50%;display:inline-block}",
    ".bc-dot.d-on{background:var(--green,#1c7a4a)}.bc-dot.d-var{background:var(--yellow,#92620a)}.bc-dot.d-site{background:var(--tl)}.bc-dot.d-no{background:var(--track)}",
    ".bc-drug-act{flex:none;font:600 12.5px var(--f);color:var(--tl);display:inline-flex;align-items:center;gap:4px;padding:4px 6px;border-radius:6px}",
    ".bc-drug-act svg{width:13px;height:13px}",
    ".bc-info-btn{flex:none;width:44px;min-height:44px;border:0;border-left:1px solid var(--line);background:none;color:var(--mut);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
    ".bc-info-btn:active{background:var(--track);color:var(--ink)}.bc-info-btn svg{width:17px;height:17px}",
    /* Sticky cart pill */
    ".bc-cart-dock{position:sticky;bottom:calc(8px + env(safe-area-inset-bottom));z-index:12;margin-top:8px}",
    ".bc-cart-pill{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px 12px;box-shadow:0 6px 20px rgba(15,23,42,.12)}",
    ".bc-cart-pill.empty{justify-content:center;min-height:48px;color:var(--mut);font:500 13.5px var(--f)}",
    ".bc-cart-pill.ready{border-color:var(--tl)}",
    ".bc-cart-ic{display:flex;color:var(--mut)}.bc-cart-ic svg{width:16px;height:16px}",
    ".bc-cart-left{display:flex;align-items:center;gap:8px;min-width:0}",
    ".bc-cart-avs{display:flex;align-items:center}",
    ".bc-cart-av{width:28px;height:28px;border-radius:50%;background:var(--bg);border:1px solid var(--line);display:inline-flex;align-items:center;justify-content:center;margin-left:-6px;overflow:hidden}",
    ".bc-cart-av:first-child{margin-left:0}.bc-cart-av svg{width:24px;height:24px}",
    ".bc-cart-txt{display:flex;flex-direction:column;min-width:0;font-variant-numeric:tabular-nums}",
    ".bc-cart-txt b{font:600 13.5px/1.2 var(--f);color:var(--ink)}",
    ".bc-cart-txt span{font:500 12px/1.25 var(--f);color:var(--mut)}",
    ".bc-cart-btns{display:flex;align-items:center;gap:6px;flex:none}",
    /* Shared buttons */
    ".bc-btn,.bc-btn-pri,.bc-btn-ghost{min-height:44px;padding:8px 14px;border-radius:8px;font:600 13.5px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:transform 120ms ease-out}",
    ".bc-btn:active,.bc-btn-pri:active,.bc-btn-ghost:active{transform:scale(0.97)}",
    ".bc-btn{border:1px solid var(--line);background:var(--panel);color:var(--ink)}",
    ".bc-btn-pri{border:1px solid var(--tl);background:var(--tl);color:#fff}",
    "body.dark .bc-btn-pri{color:#101820}",
    ".bc-btn-ghost{border:0;background:none;color:var(--mut);padding:8px 10px}",
    ".bc-btn-sm{min-height:40px;padding:6px 11px;font-size:12.5px}",
    ".bc-btn svg,.bc-btn-pri svg{width:14px;height:14px}",
    ".bc-link-btn{min-height:44px;border:0;background:none;color:var(--tl);font:600 14px var(--f);padding:6px 4px;cursor:pointer}",
    /* Battle */
    ".bc-subbar{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-pane-title{font:600 15px var(--f);color:var(--ink)}",
    ".bc-warriors-strip{display:flex;flex-direction:column;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px}",
    ".bc-warriors-list{display:flex;flex-wrap:wrap;gap:6px}",
    ".bc-wchip{display:inline-flex;align-items:center;background:var(--bg);border:1px solid var(--line);border-radius:8px;overflow:hidden}",
    ".bc-wchip-info{display:inline-flex;align-items:center;gap:6px;border:0;background:none;padding:4px 8px;min-height:40px;color:var(--ink);font:600 13px var(--f);cursor:pointer}",
    ".bc-wchip-info svg{width:28px;height:28px}",
    ".bc-wchip-rm{width:36px;min-height:40px;border:0;border-left:1px solid var(--line);background:none;color:var(--mut);font:700 16px var(--f);cursor:pointer}",
    ".bc-battle-acts{display:flex;flex-wrap:wrap;gap:8px}",
    ".bc-banner{display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border-radius:10px;border:1px solid var(--line);font:500 13px/1.45 var(--f);color:var(--ink)}",
    ".bc-banner-ic{flex:none;display:flex;margin-top:2px}.bc-banner-ic svg{width:16px;height:16px}",
    ".bc-banner-danger{background:var(--red-bg,#fbe7e9);border-color:var(--red-line,#efa9b1)}.bc-banner-danger .bc-banner-ic{color:var(--red,#ab1c2c)}",
    ".bc-banner-warn{background:var(--yellow-bg,#fdf2de);border-color:var(--yellow-line,#f0d49b)}.bc-banner-warn .bc-banner-ic{color:var(--yellow,#92620a)}",
    ".bc-banner-ok,.bc-banner-syn{background:var(--green-bg,#e7f5ec);border-color:var(--green-line,#aedcc1)}.bc-banner-ok .bc-banner-ic,.bc-banner-syn .bc-banner-ic{color:var(--green,#1c7a4a)}",
    ".bc-arena{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;cursor:pointer}",
    ".bc-arena-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}",
    ".bc-arena-warriors{display:flex;align-items:center;gap:6px}",
    ".bc-arena-w svg{width:40px;height:40px}",
    ".bc-arena-vs{font:700 12px var(--f);color:var(--mut)}",
    ".bc-arena-counts{display:flex;flex-wrap:wrap;gap:6px;font-variant-numeric:tabular-nums}",
    ".bc-stat-pill{padding:4px 8px;border-radius:6px;font:600 12px var(--f)}",
    ".bc-stat-pill.exp{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-stat-pill.var{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
    ".bc-stat-pill.site{background:var(--tls);color:var(--tl)}",
    ".bc-stat-pill.no{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
    ".bc-skip-hint{font:500 11.5px var(--f);color:var(--mut);margin-top:6px;text-align:right}",
    ".bc-arena.bc-anim-play .bc-arena-w{animation:bcCharge 520ms cubic-bezier(.23,1,.32,1) both;animation-delay:var(--stagger,0ms)}",
    "@keyframes bcCharge{0%{opacity:0;transform:translateX(-18px) scale(0.95)}65%{opacity:1;transform:translateX(8px)}100%{opacity:1;transform:none}}",
    /* Lanes */
    ".bc-lane{display:flex;flex-direction:column;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px}",
    ".bc-lane-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}",
    ".bc-lane-ttl{display:flex;align-items:center;gap:7px;font:600 14.5px var(--f);color:var(--ink)}",
    ".bc-lane-dot{width:8px;height:8px;border-radius:50%;flex:none}",
    ".bc-lane-dot.exp{background:var(--green,#1c7a4a)}.bc-lane-dot.var{background:var(--yellow,#92620a)}.bc-lane-dot.site{background:var(--tl)}.bc-lane-dot.no{background:var(--red,#ab1c2c)}.bc-lane-dot.unk{background:var(--mut)}",
    ".bc-lane-cnt{font:600 12.5px var(--f);color:var(--mut);font-variant-numeric:tabular-nums}",
    ".bc-lane-sub{font:500 12px var(--f);color:var(--mut)}",
    ".bc-bug-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}",
    ".bc-bug-card{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--bg)}",
    ".bc-bug-card.bc-st-no{border-color:var(--red-line,#efa9b1);background:var(--red-bg,#fbe7e9)}",
    ".bc-bug-card.bc-st-var{border-color:var(--yellow-line,#f0d49b)}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card{animation:bcBugEnter 360ms cubic-bezier(.23,1,.32,1) both;animation-delay:calc(var(--stagger,0ms) + 260ms)}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-survivor .bc-bug-art{animation:bcSmugBounce 700ms cubic-bezier(.23,1,.32,1) 600ms 1 both}",
    "@keyframes bcBugEnter{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:none}}",
    "@keyframes bcSmugBounce{0%{transform:translateY(0)}40%{transform:translateY(-6px) scale(1.04)}75%{transform:translateY(1px)}100%{transform:translateY(0)}}",
    ".bc-bug-art{flex:none;width:48px;height:48px;display:flex;align-items:center;justify-content:center}",
    ".bc-bug-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}",
    ".bc-bug-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px}",
    ".bc-bug-name{font:600 14px/1.25 var(--f);color:var(--ink)}",
    ".bc-q-badge{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:var(--ink);color:var(--bg);font:700 11px var(--f)}",
    ".bc-state-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;font:600 11.5px var(--f)}",
    ".bc-state-chip svg{width:12px;height:12px}",
    ".bc-state-chip.exp{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-state-chip.var{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
    ".bc-state-chip.site{background:var(--tls);color:var(--tl)}",
    ".bc-state-chip.no{background:var(--panel);border:1px solid var(--red-line,#efa9b1);color:var(--red,#ab1c2c)}",
    ".bc-state-chip.unk{background:var(--track);color:var(--mut)}",
    ".bc-taunt{display:inline-block;align-self:flex-start;background:var(--panel);border:1px solid var(--red-line,#efa9b1);border-radius:8px;padding:4px 9px;font:600 12.5px/1.35 var(--f);color:var(--ink);margin-top:2px}",
    ".bc-bug-reason{font:500 12.5px/1.4 var(--f);color:var(--ink2)}",
    ".bc-local-meta{font:500 11.5px/1.35 var(--f);color:var(--mut);font-variant-numeric:tabular-nums}",
    ".bc-why-btn{flex:none;min-width:48px;min-height:44px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--tl);font:600 12.5px var(--f);cursor:pointer}",
    ".bc-why-btn:active{background:var(--track)}",
    /* Finish them & handoff */
    ".bc-finish-box{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px}",
    ".bc-finish-h{font:600 14px var(--f);color:var(--ink)}",
    ".bc-finish-list{display:flex;flex-direction:column;gap:6px}",
    ".bc-finish-btn{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px;padding:9px 12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:600 13px/1.35 var(--f);text-align:left;cursor:pointer}",
    ".bc-finish-btn:active{background:var(--tls);border-color:var(--tl)}",
    ".bc-finish-go{color:var(--tl);flex:none}",
    ".bc-handoff-row{display:flex}.bc-handoff-btn{width:100%}",
    /* Table view */
    ".bc-tbl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;background:var(--panel);border:1px solid var(--line);border-radius:12px}",
    ".bc-tbl{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font:500 12.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-tbl th,.bc-tbl td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:middle}",
    ".bc-tbl th{font:600 12px var(--f);color:var(--mut);background:var(--panel)}",
    ".bc-tbl-org{position:sticky;left:0;background:var(--panel);z-index:2;border-right:1px solid var(--line);min-width:128px;max-width:164px}",
    ".bc-tbl-org-btn{border:0;background:none;color:var(--ink);font:600 12.5px/1.3 var(--f);padding:6px 2px;min-height:36px;text-align:left;cursor:pointer}",
    ".bc-tbl-cell{display:inline-flex;align-items:center;gap:4px;min-height:36px;padding:4px 8px;border:0;border-radius:6px;font:600 12px var(--f);cursor:pointer;white-space:nowrap}",
    ".bc-tbl-cell svg{width:12px;height:12px}",
    ".bc-tbl-cell.exp{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-tbl-cell.var{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
    ".bc-tbl-cell.site{background:var(--tls);color:var(--tl)}",
    ".bc-tbl-cell.no{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
    ".bc-tbl-cell.unk{background:var(--track);color:var(--mut)}",
    ".bc-tbl-loc{white-space:nowrap;color:var(--mut)}",
    /* Most Wanted */
    ".bc-wanted-hint{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 12px;font:500 13px/1.45 var(--f);color:var(--mut)}",
    ".bc-refine-card{background:var(--panel);border:1px solid var(--tl);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;margin-bottom:4px}",
    ".bc-refine-q{font:600 13.5px var(--f);color:var(--ink)}",
    ".bc-refine-chips{display:flex;flex-wrap:wrap;gap:6px}",
    ".bc-chip{min-height:40px;padding:6px 12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:600 12.5px var(--f);cursor:pointer}",
    ".bc-chip.on{background:var(--tl);border-color:var(--tl);color:#fff}",
    "body.dark .bc-chip.on{color:#101820}",
    ".bc-refine-note{font:500 12px/1.4 var(--f);color:var(--mut)}",
    ".bc-poster-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}",
    "@media (min-width:540px){.bc-poster-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}",
    ".bc-poster{display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;transition:border-color .15s ease-out}",
    ".bc-poster.on{border-color:var(--tl);background:var(--tls)}",
    ".bc-poster-main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:10px 8px 6px;border:0;background:none;color:var(--ink);cursor:pointer;min-height:84px}",
    ".bc-poster-main:active{transform:scale(0.97)}",
    ".bc-poster-art{width:48px;height:48px;display:flex;align-items:center;justify-content:center}",
    ".bc-poster-name{font:600 13px/1.25 var(--f);text-align:center;color:var(--ink)}",
    ".bc-poster-foot{display:flex;justify-content:center;border-top:1px solid var(--line);min-height:38px}",
    ".bc-must-btn{flex:1;min-height:38px;border:0;background:none;font:600 12px var(--f);cursor:pointer;padding:4px 8px}",
    ".bc-must-btn.must{color:var(--red,#ab1c2c)}",
    ".bc-must-btn.nice{color:var(--mut)}",
    ".bc-poster-info{flex:1;min-height:38px;border:0;background:none;color:var(--mut);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
    ".bc-poster-info svg{width:15px;height:15px}",
    /* Army cards */
    ".bc-army{display:flex;flex-direction:column;gap:10px}",
    ".bc-army-count{font:600 12.5px var(--f);color:var(--mut);font-variant-numeric:tabular-nums}",
    ".bc-target-strip{display:flex;flex-wrap:wrap;gap:6px}",
    ".bc-tchip{padding:4px 9px;border-radius:6px;font:600 12px var(--f);background:var(--panel);border:1px solid var(--line);color:var(--ink)}",
    ".bc-tchip.must{border-color:var(--red-line,#efa9b1);color:var(--red,#ab1c2c);background:var(--red-bg,#fbe7e9)}",
    ".bc-army-list{display:flex;flex-direction:column;gap:10px}",
    ".bc-wcard{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px}",
    ".bc-wcard.wise{border-color:var(--green,#1c7a4a)}",
    ".bc-wcard-top{display:flex;align-items:flex-start;gap:10px;cursor:pointer}",
    ".bc-wcard-art{flex:none;display:flex;align-items:center}.bc-wcard-art svg{width:46px;height:46px}",
    ".bc-wcard-art.squad svg{width:36px;height:36px}",
    ".bc-wcard-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}",
    ".bc-wcard-badges{display:flex;flex-wrap:wrap;gap:5px;align-items:center}",
    ".bc-badge-wise{padding:2px 7px;border-radius:5px;background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a);font:700 11px var(--f)}",
    ".bc-badge-guard{padding:2px 7px;border-radius:5px;background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a);font:700 11px var(--f)}",
    ".bc-badge-sq{padding:2px 7px;border-radius:5px;font:600 11px var(--f);background:var(--track);color:var(--ink2)}",
    ".bc-badge-sq.synergistic{background:var(--tls);color:var(--tl)}",
    ".bc-wcard-title{font:700 15.5px/1.25 var(--f);color:var(--ink)}",
    ".bc-wcard-chips{display:flex;flex-wrap:wrap;gap:5px}",
    ".bc-ochip{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:6px;font:500 11.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-ochip svg{width:11px;height:11px}",
    ".bc-ochip.exp{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-ochip.var{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
    ".bc-ochip.site{background:var(--tls);color:var(--tl)}",
    ".bc-ochip.no{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
    ".bc-ochip.unk{background:var(--track);color:var(--mut)}",
    ".bc-wcard-why{font:500 12.5px/1.4 var(--f);color:var(--ink2)}",
    ".bc-wcard-warn{display:flex;align-items:center;gap:5px;font:600 12px/1.35 var(--f);color:var(--red,#ab1c2c)}",
    ".bc-wcard-warn svg{width:13px;height:13px;flex:none}",
    ".bc-wcard-foot{display:flex;gap:8px;border-top:1px solid var(--line);padding-top:10px}",
    ".bc-wcard-foot button{flex:1}",
    ".bc-show-more{width:100%}",
    /* Empty + safety footer */
    ".bc-empty{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:24px 16px;text-align:center;color:var(--mut);display:flex;flex-direction:column;gap:8px;align-items:center}",
    ".bc-empty b{font:600 15px var(--f);color:var(--ink)}.bc-empty p{margin:0;font:500 13px/1.45 var(--f);max-width:36ch}",
    ".bc-safety{margin:8px 0 0;padding:12px;border-top:1px solid var(--line);font:500 11.5px/1.5 var(--f);color:var(--mut)}",
    /* Why? sheet */
    ".bc-sheet-backdrop{position:fixed;inset:0;z-index:965;background:rgba(16,24,32,.48);display:flex;align-items:flex-end;justify-content:center}",
    ".bc-sheet{background:var(--panel);color:var(--ink);width:100%;max-width:600px;max-height:85vh;border-radius:18px 18px 0 0;display:flex;flex-direction:column;padding:10px 18px calc(20px + env(safe-area-inset-bottom));overflow:hidden;box-shadow:0 -10px 30px rgba(15,23,42,.2)}",
    ".bc-sheet-grab{width:36px;height:4px;border-radius:2px;background:var(--line);margin:0 auto 10px;flex:none}",
    ".bc-sheet-head{display:flex;align-items:center;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--line)}",
    ".bc-sheet-bug svg{width:44px;height:44px}",
    ".bc-sheet-titles{flex:1;min-width:0}.bc-sheet-title{font:700 16px/1.25 var(--f);color:var(--ink)}.bc-sheet-sub{font:500 12.5px var(--f);color:var(--mut)}",
    ".bc-sheet-close{width:40px;height:40px;border:0;border-radius:8px;background:var(--track);color:var(--ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
    ".bc-sheet-close svg{width:16px;height:16px}",
    ".bc-sheet-body{overflow-y:auto;padding-top:12px;display:flex;flex-direction:column;gap:12px}",
    ".bc-sheet-sec h4{margin:0 0 6px;font:600 12.5px var(--f);color:var(--mut)}",
    ".bc-sheet-sec ul{margin:0;padding-left:18px;font:500 13px/1.5 var(--f);color:var(--ink)}",
    ".bc-pd-list{list-style:none!important;padding-left:0!important;display:flex;flex-direction:column;gap:8px}",
    ".bc-pd-list li{padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg)}",
    ".bc-pd-row{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-pd-why{font:500 12px/1.4 var(--f);color:var(--ink2);margin-top:3px}",
    ".bc-pd-loc{font:500 11.5px var(--f);color:var(--mut);margin-top:2px;font-variant-numeric:tabular-nums}",
    ".bc-sheet-acts{display:flex;gap:8px;padding-top:6px}.bc-sheet-acts button{flex:1}",
    /* Two-pane tablet/landscape layout */
    ".bc-desktop-only{display:none}",
    "@media (min-width:820px){.bc-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}.bc-desktop-only{display:block;position:sticky;top:12px;max-height:calc(100vh - 180px);overflow:auto}.bc-cart-dock{display:none}.bc-sheet{border-radius:16px;margin-bottom:6vh}.bc-sheet-backdrop{align-items:center}}",
    /* Reduced motion */
    "@media (prefers-reduced-motion:reduce){.bc-arena.bc-anim-play .bc-arena-w,.bc-anim-play ~ .bc-lane .bc-bug-card,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-survivor .bc-bug-art,.bc-drug-card.bc-card-pop{animation:none!important}.bc-seg-btn,.bc-btn,.bc-btn-pri,.bc-btn-ghost,.bc-switch-thumb,.bc-switch-track,.bc-drug-main,.bc-poster-main{transition:none!important}.bc-arena.bc-anim-play{animation:bcFade 150ms ease both}}",
    "@keyframes bcFade{from{opacity:0}to{opacity:1}}"
  ].join("");

  var API = {
    on: on,
    render: render,
    click: click,
    change: change,
    input: input,
    mounted: mounted,
    addToCart: addToCart,
    addToWanted: addToWanted,
    css: css,
    _state: state
  };

  root.BC_UI = API;
})(typeof window !== "undefined" ? window : globalThis);
