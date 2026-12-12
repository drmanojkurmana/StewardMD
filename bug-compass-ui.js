/* StewardMD - BugCompass interactive UI (bug-compass-ui.js).
 * Exposes window.BC_UI. ES5 only, scoped under .bc-, uses app theme tokens.
 * First-run 3-card intro, two plain-language doors (Armoury | Most Wanted),
 * compact settings sheet, hero battle results, spring + FLIP motion. */
(function (root) {
  "use strict";

  var LS_CART = "smd_bc_cart";
  var LS_WANTED = "smd_bc_wanted";
  var LS_VIEW = "smd_bc_view";
  var LS_SITE = "smd_bc_site";
  var LS_LOCAL = "smd_bc_local";
  var LS_SCOPE = "smd_bc_scope";
  var LS_INTRO = "smd_bc_intro_seen";

  var SAFETY_FOOTER = "BugCompass shows expected antibiotic coverage for learning and decision support. It is not a prescription. Coverage does not guarantee the patient's bug is susceptible. Check culture and sensitivity, infection site, source control, dose, allergies, kidney and liver function, and your hospital's guidelines.";

  var STATUS_META = {
    expected: { label: "Killed (covered)", table: "Expected", cls: "exp", icon: "check" },
    variable: { label: "Maybe (depends on lab or local rates)", table: "Variable", cls: "var", icon: "half" },
    contraindicated_at_site: { label: "Blocked at this site", table: "Site gap", cls: "site", icon: "shield" },
    not_expected: { label: "Escaped (not covered)", table: "Not covered", cls: "no", icon: "cross" },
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
    warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.4L14 13H2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6.4v3.2M8 11.4v.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    chev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6l3.5 4 3.5-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sliders: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5h11M2.5 11h11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="6" cy="5" r="1.8" fill="currentColor"/><circle cx="10" cy="11" r="1.8" fill="currentColor"/></svg>',
    plus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>'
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
    screen: "doors",         /* doors | armoury | battle | wanted | army | preview */
    cart: lsJson(LS_CART, []),
    wanted: lsJson(LS_WANTED, []),
    view: lsGet(LS_VIEW, "battle") === "table" ? "table" : "battle",
    site: lsGet(LS_SITE, "general"),
    useLocal: lsGet(LS_LOCAL, "0") === "1",
    scope: lsGet(LS_SCOPE, "india"),
    search: "",
    scopeSearch: "",
    showAllSingles: false,
    showAllPairs: false,
    showTriples: false,
    previewDrugs: null,
    explainTarget: null,
    explainDrugs: null,
    settingsOpen: false,
    settingsFocus: "site",
    introOpen: lsGet(LS_INTRO, "0") !== "1",
    introSlide: 0,
    laneOpen: {},            /* overrides per battleKey + ":" + laneKey */
    animPending: false,
    animPlayedKey: null,
    armyAnimPending: false,
    navAnim: null,           /* "x-pos" | "x-neg" | null */
    cartBump: false,
    pendingFlip: null,       /* { rect, html } captured before render */
    lastFocusSelector: null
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

  function prefersReducedMotion() {
    try {
      return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) { return false; }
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

  function scopeShortLabel(scopeId, scopes) {
    for (var i = 0; i < scopes.length; i++) {
      if (scopes[i].id === scopeId) {
        return scopes[i].label.replace(/\s*\([^)]*\)/g, "");
      }
    }
    return scopeId === "india" ? "India pooled" : scopeId;
  }

  function siteShortLabel(siteObj) {
    if (!siteObj) return "General";
    return siteObj.label.replace(/\s*\([^)]*\)/g, "");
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
    state.door = "armoury";
    if (state.screen === "doors") state.screen = "armoury";
    state.cartBump = true;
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

  /* ------------------------------------------------------------------ Intro Carousel (First-Run) --- */
  var INTRO_SLIDES = [
    {
      title: "Pick your antibiotics",
      body: "Tap drugs into your cart to build a regimen. Check one antibiotic or combine up to four.",
      scene: "cart"
    },
    {
      title: "Watch the battle",
      body: "Sad bugs are killed by your regimen. Grinning bugs escape and explain why.",
      scene: "battle"
    },
    {
      title: "Or start from the bugs",
      body: "Pick the bacteria you suspect on wanted posters. A ranked warrior army lines up for you.",
      scene: "wanted"
    }
  ];

  function renderIntroScene(kind) {
    var art = Art();
    if (kind === "cart") {
      return '<div class="bc-intro-scene bc-iscene-cart" aria-hidden="true">' +
        '<div class="bc-iscene-w1">' + art.warrior("ceph", "Captain", { gen: 3, size: 72, decorative: true }) + '</div>' +
        '<div class="bc-iscene-w2">' + art.warrior("ranger", null, { size: 68, decorative: true }) + '</div>' +
        '<div class="bc-iscene-tray">' + ICONS.cart + '<span>Cart: 2 drugs</span></div>' +
      '</div>';
    }
    if (kind === "battle") {
      return '<div class="bc-intro-scene bc-iscene-battle" aria-hidden="true">' +
        '<div class="bc-iscene-b1">' +
          art.bug("ecoli", "sad", { size: 74, decorative: true }) +
          '<span class="bc-iscene-tag exp">' + ICONS.check + ' Killed</span>' +
        '</div>' +
        '<div class="bc-iscene-b2">' +
          art.bug("mrsa", "smug", { size: 76, decorative: true }) +
          '<span class="bc-iscene-bubble">Methicillin? Cute.</span>' +
        '</div>' +
      '</div>';
    }
    return '<div class="bc-intro-scene bc-iscene-wanted" aria-hidden="true">' +
      '<div class="bc-iscene-posters">' +
        art.bug("ecoli", "idle", { size: 54, decorative: true }) +
        art.bug("bfrag", "idle", { size: 54, decorative: true }) +
      '</div>' +
      '<div class="bc-iscene-arrow">' + ICONS.chev + '</div>' +
      '<div class="bc-iscene-king">' +
        art.warrior("carbapenem", "King", { size: 80, decorative: true }) +
        '<span class="bc-iscene-tag exp">King Meropenem</span>' +
      '</div>' +
    '</div>';
  }

  function renderIntroOverlay() {
    if (!state.introOpen) return "";
    var idx = Math.max(0, Math.min(2, state.introSlide || 0));
    var isLast = idx === INTRO_SLIDES.length - 1;
    var slide = INTRO_SLIDES[idx];

    var slidesHtml = INTRO_SLIDES.map(function (s, i) {
      return '<div class="bc-intro-slide" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + ' of 3: ' + esc(s.title) + '">' +
        renderIntroScene(s.scene) +
        '<h2 class="bc-intro-h">' + esc(s.title) + '</h2>' +
        '<p class="bc-intro-p">' + esc(s.body) + '</p>' +
      '</div>';
    }).join("");

    var dotsHtml = INTRO_SLIDES.map(function (s, i) {
      return '<button type="button" class="bc-intro-dot' + (i === idx ? " on" : "") + '" data-bc="intro-dot" data-idx="' + i + '" aria-label="Slide ' + (i + 1) + ' of 3: ' + esc(s.title) + '" aria-current="' + (i === idx ? "true" : "false") + '"><span></span></button>';
    }).join("");

    return '<div class="bc-intro" role="dialog" aria-modal="true" aria-label="How BugCompass works">' +
      '<div class="bc-intro-top">' +
        '<span class="bc-intro-step">How it works · ' + (idx + 1) + ' of 3</span>' +
        '<button type="button" class="bc-btn-ghost bc-intro-skip" data-bc="intro-close">Skip</button>' +
      '</div>' +
      '<div class="bc-intro-track" id="bcIntroTrack" tabindex="0" role="group" aria-label="Introduction cards">' +
        slidesHtml +
      '</div>' +
      '<p class="sr-only" id="bcIntroLive" role="status" aria-live="polite">Card ' + (idx + 1) + ' of 3: ' + esc(slide.title) + '</p>' +
      '<div class="bc-intro-foot">' +
        '<div class="bc-intro-dots" role="tablist" aria-label="Choose card">' + dotsHtml + '</div>' +
        '<button type="button" class="bc-btn-pri bc-intro-next" data-bc="' + (isLast ? "intro-close" : "intro-next") + '">' +
          (isLast ? "Start" : "Next") +
        '</button>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ Header + Compact Settings Row --- */
  function renderTopBar(ctx, showModeSwitch) {
    var safety = Safety();
    var st = Store();
    var dataOn = abgDataFlagOn();
    var storeLoaded = !!(st && st.loaded && st.loaded());
    var scopes = storeLoaded ? st.scopes() : [{ id: "india", label: "India, pooled", group: "Pooled" }];
    var siteObj = safety.getSite(ctx.site);

    var h = '<div class="bc-top-bar">';
    if (showModeSwitch) {
      h += '<div class="bc-top-row">' +
        '<div class="bc-seg" role="tablist" aria-label="BugCompass mode">' +
          '<button type="button" class="bc-seg-btn' + (state.door === "armoury" ? " on" : "") + '" role="tab" aria-selected="' + (state.door === "armoury") + '" data-bc="door" data-v="armoury">Armoury' + (state.cart.length ? ' <span class="bc-cnt">' + state.cart.length + '</span>' : '') + '</button>' +
          '<button type="button" class="bc-seg-btn' + (state.door === "wanted" ? " on" : "") + '" role="tab" aria-selected="' + (state.door === "wanted") + '" data-bc="door" data-v="wanted">Most Wanted' + (state.wanted.length ? ' <span class="bc-cnt">' + state.wanted.length + '</span>' : '') + '</button>' +
        '</div>' +
        '<button type="button" class="bc-how-link" data-bc="open-intro">How it works</button>' +
      '</div>';
    } else {
      h += '<div class="bc-top-row bc-top-row-doors">' +
        '<span class="bc-brand-sub">Two ways to explore antibiotic coverage</span>' +
        '<button type="button" class="bc-how-link" data-bc="open-intro">How it works</button>' +
      '</div>';
    }

    var dataTxt = !dataOn
      ? "Built-in spectrum"
      : scopeShortLabel(ctx.scope, scopes) + (ctx.useLocal ? " (Local ON)" : "");

    h += '<div class="bc-settings-row">' +
      '<button type="button" class="bc-set-chip" data-bc="open-settings" data-focus="site" aria-label="Change infection site, currently ' + esc(siteObj.label) + '">' +
        '<span class="bc-set-k">Site:</span> <b>' + esc(siteShortLabel(siteObj)) + '</b> <span class="bc-set-chev" aria-hidden="true">' + ICONS.chev + '</span>' +
      '</button>' +
      '<button type="button" class="bc-set-chip' + (ctx.useLocal && dataOn ? " on" : "") + '" data-bc="open-settings" data-focus="scope" aria-label="Change resistance data source, currently ' + esc(dataTxt) + '">' +
        '<span class="bc-set-k">Data:</span> <b>' + esc(dataTxt) + '</b> <span class="bc-set-chev" aria-hidden="true">' + ICONS.chev + '</span>' +
      '</button>' +
      '<button type="button" class="bc-set-icon" data-bc="open-settings" data-focus="site" aria-label="All settings">' +
        ICONS.sliders +
      '</button>' +
    '</div></div>';
    return h;
  }

  /* ------------------------------------------------------------------ Door Choice Screen --- */
  function renderDoors(ctx) {
    var art = Art();
    return '<div class="bc-doors">' +
      '<div class="bc-doors-head">' +
        '<h2 class="bc-doors-q">What would you like to do?</h2>' +
        '<p class="bc-doors-sub">Choose a starting point. You can switch any time.</p>' +
      '</div>' +
      '<div class="bc-door-grid">' +
        '<button type="button" class="bc-door-card" data-bc="door" data-v="armoury">' +
          '<div class="bc-door-art">' +
            art.warrior("ceph", "Captain", { gen: 3, size: 68, decorative: true }) +
          '</div>' +
          '<div class="bc-door-body">' +
            '<div class="bc-door-top">' +
              '<span class="bc-door-kicker">Armoury</span>' +
              (state.cart.length ? '<span class="bc-door-pill">' + state.cart.length + ' in cart</span>' : '') +
            '</div>' +
            '<div class="bc-door-title">Check my antibiotics</div>' +
            '<div class="bc-door-desc">Pick drugs, see which bugs they kill and which escape</div>' +
          '</div>' +
        '</button>' +
        '<button type="button" class="bc-door-card" data-bc="door" data-v="wanted">' +
          '<div class="bc-door-art">' +
            art.bug("mrsa", "idle", { size: 68, decorative: true }) +
          '</div>' +
          '<div class="bc-door-body">' +
            '<div class="bc-door-top">' +
              '<span class="bc-door-kicker">Most Wanted</span>' +
              (state.wanted.length ? '<span class="bc-door-pill">' + state.wanted.length + ' picked</span>' : '') +
            '</div>' +
            '<div class="bc-door-title">Find drugs for a bug</div>' +
            '<div class="bc-door-desc">Pick the bugs you suspect, get a ranked army of antibiotics</div>' +
          '</div>' +
        '</button>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ Settings Bottom Sheet --- */
  function renderSettingsSheet(ctx) {
    if (!state.settingsOpen) return "";
    var safety = Safety();
    var st = Store();
    var dataOn = abgDataFlagOn();
    var storeLoaded = !!(st && st.loaded && st.loaded());
    var scopes = storeLoaded ? st.scopes() : [{ id: "india", label: "India, pooled", group: "Pooled" }];
    var sq = (state.scopeSearch || "").trim().toLowerCase();

    var siteHtml = safety.SITES.map(function (s) {
      var active = s.id === ctx.site;
      return '<button type="button" class="bc-site-opt' + (active ? " on" : "") + '" data-bc="pick-site" data-site="' + esc(s.id) + '" aria-pressed="' + (active ? "true" : "false") + '">' +
        '<span>' + esc(s.label) + '</span>' +
        (s.highRisk ? '<span class="bc-site-hr">High-risk</span>' : '') +
      '</button>';
    }).join("");

    var groups = {}, order = [];
    scopes.forEach(function (s) {
      if (sq && s.label.toLowerCase().indexOf(sq) === -1 && (s.group || "").toLowerCase().indexOf(sq) === -1) return;
      var g = s.group || "Sources";
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(s);
    });

    var scopeListHtml = order.length ? order.map(function (g) {
      return '<div class="bc-scope-grp">' +
        '<div class="bc-scope-grp-h">' + esc(g) + '</div>' +
        groups[g].map(function (s) {
          var sel = s.id === ctx.scope;
          return '<button type="button" class="bc-scope-item' + (sel ? " on" : "") + '" data-bc="pick-scope" data-scope="' + esc(s.id) + '" aria-pressed="' + (sel ? "true" : "false") + '"' + (!dataOn ? " disabled" : "") + '>' +
            '<span>' + esc(s.label) + '</span>' +
            (sel ? ICONS.check : '') +
          '</button>';
        }).join("") +
      '</div>';
    }).join("") : '<div class="bc-scope-empty">No sources match "' + esc(state.scopeSearch) + '"</div>';

    var localNote = !dataOn
      ? "Local data kill switch is off; using built-in spectrum only."
      : ctx.useLocal
        ? "On: built-in coverage drops to Maybe (<80%) or Escaped (<50%) when n >= 30."
        : "Off: built-in spectrum decides coverage; local % is still shown for reference.";

    return '<div class="bc-sheet-backdrop" data-bc="close-settings" role="dialog" aria-modal="true" aria-label="Infection site and resistance data settings">' +
      '<div class="bc-sheet bc-settings-sheet">' +
        '<div class="bc-sheet-grab" data-bc-drag="settings"></div>' +
        '<div class="bc-sheet-head">' +
          '<div class="bc-sheet-titles">' +
            '<div class="bc-sheet-title">Site &amp; resistance data</div>' +
            '<div class="bc-sheet-sub">Adjusts site exclusions and local %S source</div>' +
          '</div>' +
          '<button type="button" class="bc-sheet-close" data-bc="close-settings" aria-label="Close settings">' + ICONS.close + '</button>' +
        '</div>' +
        '<div class="bc-sheet-body">' +
          '<div class="bc-sheet-sec">' +
            '<h4>Infection site</h4>' +
            '<div class="bc-site-grid">' + siteHtml + '</div>' +
          '</div>' +
          '<div class="bc-sheet-sec">' +
            '<h4>Local resistance data</h4>' +
            '<button type="button" class="bc-switch bc-switch-row' + (ctx.useLocal && dataOn ? " on" : "") + '" role="switch" aria-checked="' + (ctx.useLocal && dataOn ? "true" : "false") + '" data-bc="toggle-local"' + (!dataOn ? " disabled" : "") + '>' +
              '<span class="bc-switch-track"><span class="bc-switch-thumb"></span></span>' +
              '<span class="bc-switch-copy">' +
                '<span class="bc-switch-txt">Use local resistance rates</span>' +
                '<span class="bc-switch-sub">' + esc(localNote) + '</span>' +
              '</span>' +
            '</button>' +
          '</div>' +
          '<div class="bc-sheet-sec">' +
            '<h4>Data source (' + scopes.length + ' available)</h4>' +
            '<div class="bc-search-wrap bc-scope-search">' +
              '<span class="bc-search-ic">' + ICONS.search + '</span>' +
              '<input type="search" id="bcScopeSearch" class="bc-search-in" placeholder="Filter India pooled, region, or hospital" value="' + esc(state.scopeSearch) + '" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Filter data sources" />' +
              (state.scopeSearch ? '<button type="button" class="bc-search-clr" data-bc="clear-scope-search" aria-label="Clear filter">' + ICONS.close + '</button>' : '') +
            '</div>' +
            '<div class="bc-scope-list">' + scopeListHtml + '</div>' +
          '</div>' +
          '<div class="bc-sheet-acts">' +
            '<button type="button" class="bc-btn-pri" data-bc="close-settings">Done</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ Helpers --- */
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

  function computeDrugSpectrumCounts(drugId, cols, ctx) {
    var eng = Engine();
    var exp = 0, vari = 0, site = 0, total = cols.length;
    for (var i = 0; i < total; i++) {
      var r = eng.resolve(drugId, cols[i].id, ctx);
      if (r.status === "expected") exp++;
      else if (r.status === "variable") vari++;
      else if (r.status === "contraindicated_at_site") site++;
    }
    return { exp: exp, vari: vari, site: site, total: total };
  }

  function renderSpectrumLine(counts) {
    var total = counts.total || 23;
    var pExp = Math.round((counts.exp / total) * 100);
    var pVar = Math.round((counts.vari / total) * 100);
    var pSite = Math.round((counts.site / total) * 100);
    var parts = ["Kills " + counts.exp];
    if (counts.vari) parts.push("Maybe " + counts.vari);
    if (counts.site) parts.push(counts.site + " blocked at site");

    return '<div class="bc-spec-row">' +
      '<span class="bc-spec-txt">' + esc(parts.join(" · ")) + '</span>' +
      '<span class="bc-spec-bar" aria-hidden="true">' +
        (pExp ? '<i class="bc-sb-exp" style="width:' + pExp + '%"></i>' : '') +
        (pVar ? '<i class="bc-sb-var" style="width:' + pVar + '%"></i>' : '') +
        (pSite ? '<i class="bc-sb-site" style="width:' + pSite + '%"></i>' : '') +
      '</span>' +
    '</div>';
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
        '<input type="search" id="bcSearch" class="bc-search-in" placeholder="Search drug or lab code (CRO, TZP, MEM)" value="' + esc(state.search) + '" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Search antibiotics or lab codes" />' +
        (q ? '<button type="button" class="bc-search-clr" data-bc="clear-search" aria-label="Clear search">' + ICONS.close + '</button>' : '') +
      '</div>' +
      '<div class="bc-spec-legend">' +
        '<span>Tap any drug to add it to your cart. Out of ' + (cols.length || 23) + ' common bugs:</span>' +
        '<span class="bc-leg-item"><i class="bc-leg-dot exp"></i>Kills</span>' +
        '<span class="bc-leg-item"><i class="bc-leg-dot var"></i>Maybe</span>' +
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
      var counts = computeDrugSpectrumCounts(meta.id, cols, ctx);
      cardsHtml += '<div class="bc-drug-card' + (inCart ? " in" : "") + '" data-bc-longpress="' + esc(row.agent) + '">' +
        '<button type="button" class="bc-drug-main" data-bc="toggle-cart" data-drug="' + esc(meta.id) + '" aria-pressed="' + (inCart ? "true" : "false") + '" aria-label="' + esc(meta.short + (inCart ? ", added to cart, tap to remove" : ", tap to add to cart")) + '">' +
          '<span class="bc-drug-art">' + art.warrior(meta.costume, null, { gen: meta.gen, size: 58, decorative: true }) + '</span>' +
          '<span class="bc-drug-info">' +
            '<span class="bc-drug-top">' +
              '<span class="bc-drug-name">' + esc(meta.short) + '</span>' +
              awareBadgeHtml(meta.id) +
            '</span>' +
            (meta.short !== row.agent ? '<span class="bc-drug-sub">' + esc(row.agent) + '</span>' : '') +
            renderSpectrumLine(counts) +
          '</span>' +
          '<span class="bc-drug-toggle' + (inCart ? " on" : "") + '" aria-hidden="true">' +
            (inCart ? ICONS.check + ' Added' : ICONS.plus + ' Add') +
          '</span>' +
        '</button>' +
        '<button type="button" class="bc-details-link" data-bc="open-drug" data-agent="' + esc(row.agent) + '" aria-label="Details for ' + esc(row.agent) + '">Details</button>' +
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

  function renderCartBar(ctx) {
    var safety = Safety();
    var art = Art();
    var count = state.cart.length;
    if (!count) return "";
    var b = Engine().battle(state.cart, null, extend(ctx, { skipFinishThem: true }));
    var surv = b.counts.survivors;
    var avatars = state.cart.map(function (id) {
      var m = safety.getMeta(id);
      return m ? '<span class="bc-cart-av" data-drug-av="' + esc(id) + '">' + art.warrior(m.costume, null, { gen: m.gen, size: 34, decorative: true }) + '</span>' : "";
    }).join("");
    var drugTxt = count + " drug" + (count === 1 ? "" : "s");
    var escapeTxt = surv === 0 ? "all " + b.counts.total + " covered" : surv + " bug" + (surv === 1 ? "" : "s") + " escape";
    return '<div class="bc-cart-dock" aria-live="polite">' +
      '<div class="bc-cart-bar' + (state.cartBump ? " bc-cart-bump" : "") + '">' +
        '<div class="bc-cart-left">' +
          '<div class="bc-cart-avs">' + avatars + '</div>' +
          '<div class="bc-cart-txt">' +
            '<b>' + esc(drugTxt) + ' · ' + esc(escapeTxt) + '</b>' +
          '</div>' +
        '</div>' +
        '<div class="bc-cart-btns">' +
          '<button type="button" class="bc-btn-ghost bc-btn-sm" data-bc="clear-cart" aria-label="Clear cart">Clear</button>' +
          '<button type="button" class="bc-btn-pri" data-bc="open-battle">See the battle</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ Plain-language battle summary --- */
  function buildPlainBattleSummary(b, drugIds, safety) {
    var drugNames = drugIds.map(function (id) {
      var m = safety.getMeta(id);
      return m ? m.short : id;
    }).join(" + ");
    var surv = b.lanes.survivors;
    var shielded = b.lanes.shielded;
    var wounded = b.lanes.wounded;

    if (surv.length === 0 && shielded.length === 0 && wounded.length === 0 && b.lanes.fog.length === 0) {
      return drugNames + " covers all " + b.counts.total + " targets at this site.";
    }
    if (surv.length === 0 && shielded.length > 0) {
      return drugNames + " kills " + b.counts.defeated + " of " + b.counts.total + ", but " + shielded.length + " target" + (shielded.length === 1 ? " is" : "s are") + " blocked at this site.";
    }
    if (surv.length === 0) {
      return drugNames + " kills " + b.counts.defeated + " of " + b.counts.total + " (" + wounded.length + " maybe depending on lab or local rates).";
    }
    var missed = [];
    var hasAnaer = false, hasEntero = false;
    for (var i = 0; i < surv.length; i++) {
      var id = surv[i].targetId;
      if (id === "bfrag" || id === "oralana") { hasAnaer = true; continue; }
      if (id === "efaecalis" || id === "efaecium" || id === "vre" || id === "efaecium_vse") { hasEntero = true; continue; }
      missed.push(surv[i].short || surv[i].label);
    }
    if (hasEntero) missed.splice(Math.min(1, missed.length), 0, "enterococci");
    if (hasAnaer) missed.push("anaerobes");
    var shown = missed.slice(0, 4);
    var tail = missed.length > 4 ? ", and " + (missed.length - 4) + " more" : "";
    var listTxt = shown.length > 1 && !tail
      ? shown.slice(0, -1).join(", ") + " and " + shown[shown.length - 1]
      : shown.join(", ") + tail;
    return drugNames + " misses " + listTxt + ".";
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
        '<b>Pick a drug to test coverage</b>' +
        '<p>Tap any antibiotic in the Armoury to add it to your cart and watch how bacteria respond.</p>' +
      '</div>' +
      '<p class="bc-safety">' + esc(SAFETY_FOOTER) + '</p></div>';
      return h;
    }

    /* Warriors strip + actions */
    h += '<div class="bc-warriors-strip">' +
      '<div class="bc-warriors-list">';
    for (var wi = 0; wi < drugIds.length; wi++) {
      var m = safety.getMeta(drugIds[wi]);
      if (!m) continue;
      var agent = safety.getAgent(m.id);
      h += '<div class="bc-wchip">' +
        '<button type="button" class="bc-wchip-info" data-bc="open-drug" data-agent="' + esc(agent) + '">' +
          art.warrior(m.costume, null, { gen: m.gen, size: 32, decorative: true }) +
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
    var total = b.counts.total || 1;
    var pctExp = (b.counts.defeated / total) * 100;
    var pctVar = (b.counts.wounded / total) * 100;
    var pctSite = (b.counts.shielded / total) * 100;
    var pctNo = (b.counts.survivors / total) * 100;
    var pctUnk = (b.counts.fog / total) * 100;

    var plainSentence = buildPlainBattleSummary(b, drugIds, safety);

    var h = '<div class="' + arenaCls + '" data-bc="skip-anim" data-anim-key="' + esc(animKey) + '">' +
      '<div class="bc-hero-card">' +
        '<div class="bc-hero-top">' +
          '<div class="bc-arena-warriors' + (drugIds.length > 1 ? " multi" : "") + '">' +
            drugIds.map(function (id, idx) {
              var m = safety.getMeta(id);
              return m ? '<span class="bc-arena-w" style="--stagger:' + (idx * 80) + 'ms">' + art.warrior(m.costume, null, { gen: m.gen, size: drugIds.length > 1 ? 76 : 96, decorative: true }) + '</span>' : "";
            }).join("") +
          '</div>' +
          '<div class="bc-hero-score">' +
            '<div class="bc-hero-headline">' +
              'Kills <span class="bc-hero-num" data-target-num="' + b.counts.defeated + '">' + (shouldAnim ? 0 : b.counts.defeated) + '</span> of ' + b.counts.total +
            '</div>' +
            '<p class="bc-hero-sentence">' + esc(plainSentence) + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="bc-meter" aria-hidden="true">' +
          (pctExp > 0 ? '<span class="bc-m-seg exp" style="width:' + pctExp.toFixed(2) + '%"></span>' : '') +
          (pctVar > 0 ? '<span class="bc-m-seg var" style="width:' + pctVar.toFixed(2) + '%"></span>' : '') +
          (pctSite > 0 ? '<span class="bc-m-seg site" style="width:' + pctSite.toFixed(2) + '%"></span>' : '') +
          (pctNo > 0 ? '<span class="bc-m-seg no" style="width:' + pctNo.toFixed(2) + '%"></span>' : '') +
          (pctUnk > 0 ? '<span class="bc-m-seg unk" style="width:' + pctUnk.toFixed(2) + '%"></span>' : '') +
        '</div>' +
        '<div class="bc-arena-counts">' +
          '<span class="bc-stat-pill exp">' + ICONS.check + ' ' + b.counts.defeated + ' killed</span>' +
          '<span class="bc-stat-pill var">' + ICONS.half + ' ' + b.counts.wounded + ' maybe</span>' +
          (b.counts.shielded ? '<span class="bc-stat-pill site">' + ICONS.shield + ' ' + b.counts.shielded + ' blocked</span>' : '') +
          '<span class="bc-stat-pill no">' + ICONS.cross + ' ' + b.counts.survivors + ' escaped</span>' +
          (b.counts.fog ? '<span class="bc-stat-pill unk">' + ICONS.fog + ' ' + b.counts.fog + ' no data</span>' : '') +
        '</div>' +
        (shouldAnim ? '<div class="bc-skip-hint">Tap anywhere to skip animation</div>' : '') +
      '</div>' +
    '</div>';

    if (b.counts.survivors === 0 && b.counts.wounded === 0 && b.counts.shielded === 0 && b.counts.fog === 0) {
      h += '<div class="bc-banner bc-banner-ok">' +
        '<span class="bc-banner-ic">' + ICONS.check + '</span>' +
        '<div><b>All targeted bacteria covered</b> in ' + esc(safety.getSite(b.site).label) + ' (' + b.counts.defeated + '/' + b.counts.total + ').</div>' +
      '</div>';
    }

    /* Render 5 lanes in plain language order: Escaped -> Maybe -> Blocked at this site -> Killed -> Not enough evidence */
    var laneDefs = [
      { key: "survivors", title: "Escaped (not covered)", items: b.lanes.survivors, cls: "no" },
      { key: "wounded", title: "Maybe (depends on lab or local rates)", items: b.lanes.wounded, cls: "var" },
      { key: "shielded", title: "Blocked at this site", items: b.lanes.shielded, cls: "site" },
      { key: "defeated", title: "Killed (covered)", items: b.lanes.defeated, cls: "exp" },
      { key: "fog", title: "Not enough evidence", items: b.lanes.fog, cls: "unk" }
    ];

    var drugsParam = drugIds.join(",");
    for (var li = 0; li < laneDefs.length; li++) {
      var ln = laneDefs[li];
      if (!ln.items.length) continue;
      var laneStateKey = animKey + "::" + ln.key;
      var defaultOpen = !(ln.key === "defeated" && ln.items.length > 6);
      var isOpen = state.laneOpen.hasOwnProperty(laneStateKey) ? !!state.laneOpen[laneStateKey] : defaultOpen;

      h += '<section class="bc-lane bc-lane-' + ln.cls + (isOpen ? " open" : " collapsed") + '" aria-label="' + esc(ln.title) + '">' +
        '<button type="button" class="bc-lane-toggle" data-bc="toggle-lane" data-lane-key="' + esc(laneStateKey) + '" data-default-open="' + (defaultOpen ? "1" : "0") + '" aria-expanded="' + (isOpen ? "true" : "false") + '">' +
          '<span class="bc-lane-ttl"><span class="bc-lane-dot ' + ln.cls + '"></span><b>' + esc(ln.title) + '</b> <span class="bc-lane-cnt">' + ln.items.length + '</span></span>' +
          '<span class="bc-lane-chev" aria-hidden="true">' + ICONS.chev + '</span>' +
        '</button>';

      if (isOpen) {
        h += '<ul class="bc-bug-list">';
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
          var cardCls = "bc-bug-card bc-st-" + stMeta.cls + (item.status === "not_expected" ? " bc-survivor" : "") + (bi < 12 ? " bc-cap-anim" : "");
          h += '<li class="' + cardCls + '" style="--stagger:' + (Math.min(bi, 8) * 45) + 'ms">' +
            '<div class="bc-bug-art">' + art.bug(item.targetId, item.mood, { size: 60, label: a11yName }) + '</div>' +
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
        h += '</ul>';
      }
      h += '</section>';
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
          'Find warriors for these ' + b.lanes.survivors.length + ' escaped bug' + (b.lanes.survivors.length === 1 ? "" : "s") +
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
      h += '<div class="bc-wanted-hint">Pick the bacteria you suspect (one or many) to get a ranked army of antibiotics.</div>';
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
            '<span class="bc-poster-art">' + art.bug(effId, "idle", { size: 60, decorative: true }) + '</span>' +
            '<span class="bc-poster-name">' + esc(dispLabel) + '</span>' +
          '</button>' +
          '<div class="bc-poster-foot">' +
            (picked
              ? '<button type="button" class="bc-must-btn' + (entry.must ? " must" : " nice") + '" data-bc="toggle-must" data-org="' + esc(effId) + '">' + (entry.must ? "Must kill" : "Nice to kill") + '</button>'
              : '<button type="button" class="bc-poster-details" data-bc="open-org" data-org="' + esc(col.id) + '" aria-label="Details for ' + esc(col.label) + '">Details</button>') +
          '</div>' +
        '</div>';
      }
      h += '</div>';
    }

    h += '</div>';
    return h;
  }

  function renderWantedBar() {
    var art = Art();
    var count = state.wanted.length;
    if (!count) return "";
    var avs = state.wanted.slice(0, 4).map(function (w) {
      return '<span class="bc-cart-av">' + art.bug(w.id, "idle", { size: 32, decorative: true }) + '</span>';
    }).join("");
    return '<div class="bc-cart-dock" aria-live="polite">' +
      '<div class="bc-cart-bar">' +
        '<div class="bc-cart-left">' +
          '<div class="bc-cart-avs">' + avs + '</div>' +
          '<div class="bc-cart-txt">' +
            '<b>' + count + ' bug' + (count === 1 ? "" : "s") + ' picked</b>' +
          '</div>' +
        '</div>' +
        '<div class="bc-cart-btns">' +
          '<button type="button" class="bc-btn-ghost bc-btn-sm" data-bc="clear-wanted">Clear</button>' +
          '<button type="button" class="bc-btn-pri" data-bc="assemble-army">Assemble army</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderArmy(ctx, embeddedPane) {
    validateStoredState();
    if (!state.wanted.length) {
      return '<div class="bc-army"><div class="bc-empty"><b>Pick the bugs you suspect</b><p>Select one or more bacteria in Most Wanted to assemble a ranked warrior army.</p></div></div>';
    }

    var eng = Engine();
    var safety = Safety();
    var art = Art();
    var rankCtx = extend(ctx, { includeTriples: state.showTriples });
    var res = eng.rank(state.wanted, rankCtx);

    var h = '<div class="bc-army' + (state.armyAnimPending ? " bc-army-anim" : "") + '">';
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

    /* One-line rank legend (Problem 7) */
    h += '<div class="bc-rank-legend">Title = how many of your bugs this drug kills (King = all · General = most · Captain = >60%)</div>';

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

    /* Problem 8: Lead with the Wise pick hero card when candidates[0].wise is true */
    var wiseHero = (res.candidates.length && res.candidates[0].wise) ? res.candidates[0] : null;
    var wiseKey = wiseHero ? wiseHero.drugIds.join("+") : null;
    var cardIndex = 0;

    if (wiseHero) {
      h += '<div class="bc-cls-head">Recommended first choice</div>';
      h += renderWarriorCard(wiseHero, safety, art, true, cardIndex++);
    }

    var filteredSingles = res.singles.filter(function (c) {
      return !wiseKey || c.drugIds.join("+") !== wiseKey;
    });
    var shownSingles = state.showAllSingles ? filteredSingles : filteredSingles.filter(function (c) { return c.title !== "Recruit"; }).slice(0, 5);
    if (!shownSingles.length && filteredSingles.length) shownSingles = filteredSingles.slice(0, 3);

    var filteredPairs = res.pairs.filter(function (c) {
      return !wiseKey || c.drugIds.join("+") !== wiseKey;
    });
    var shownPairs = state.showAllPairs ? filteredPairs : filteredPairs.filter(function (c) { return c.title !== "Recruit"; }).slice(0, 8);
    if (!shownPairs.length && filteredPairs.length) shownPairs = filteredPairs.slice(0, 5);

    if (shownSingles.length) {
      h += '<div class="bc-cls-head">Single warriors</div><div class="bc-army-list">';
      for (var si = 0; si < shownSingles.length; si++) {
        h += renderWarriorCard(shownSingles[si], safety, art, false, cardIndex++);
      }
      h += '</div>';
      if (filteredSingles.length > shownSingles.length) {
        h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-all-singles">Show all single warriors (' + filteredSingles.length + ')</button>';
      }
    }

    if (shownPairs.length) {
      h += '<div class="bc-cls-head">2-drug squads</div><div class="bc-army-list">';
      for (var pi = 0; pi < shownPairs.length; pi++) {
        h += renderWarriorCard(shownPairs[pi], safety, art, false, cardIndex++);
      }
      h += '</div>';
      if (filteredPairs.length > shownPairs.length) {
        h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-all-pairs">Show all 2-drug squads (' + filteredPairs.length + ')</button>';
      }
    }

    if (state.showTriples && res.triples.length) {
      h += '<div class="bc-cls-head">3-drug squads</div><div class="bc-army-list">';
      for (var tri = 0; tri < Math.min(8, res.triples.length); tri++) {
        h += renderWarriorCard(res.triples[tri], safety, art, false, cardIndex++);
      }
      h += '</div>';
    } else if (!state.showTriples) {
      h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-triples">Show 3-drug squads</button>';
    }

    h += '<p class="bc-safety">' + esc(SAFETY_FOOTER) + '</p></div>';
    return h;
  }

  function renderWarriorCard(cand, safety, art, isHero, idx) {
    var drugsParam = cand.drugIds.join(",");
    var titledName = cand.drugIds.map(function (id, i) {
      var m = safety.getMeta(id);
      var t = i === 0 ? cand.title : "";
      return (t ? t + " " : "") + (m ? m.short : id);
    }).join(" + ");

    var artSize = isHero ? (cand.drugIds.length > 1 ? 56 : 74) : (cand.drugIds.length > 1 ? 46 : 60);
    var artHtml = cand.drugIds.map(function (id, i) {
      var m = safety.getMeta(id);
      return m ? art.warrior(m.costume, i === 0 ? cand.title : null, { gen: m.gen, size: artSize, decorative: true }) : "";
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

    var staggerMs = Math.min(idx || 0, 8) * 40;
    var whyText = isHero
      ? (cand.rankingExplanation[0] || "Covers all your must-kill bugs with the safest stewardship profile")
      : (cand.rankingExplanation[0] || "");

    return '<article class="bc-wcard' + (cand.wise ? " wise" : "") + (isHero ? " hero" : "") + '" style="--stagger:' + staggerMs + 'ms">' +
      '<div class="bc-wcard-top" data-bc="preview-army" data-drugs="' + esc(drugsParam) + '" role="button" tabindex="0">' +
        '<div class="bc-wcard-art' + (cand.drugIds.length > 1 ? " squad" : "") + (isHero ? " hero-art" : "") + '">' + artHtml + '</div>' +
        '<div class="bc-wcard-main">' +
          '<div class="bc-wcard-badges">' +
            (cand.wise ? '<span class="bc-badge-wise">Wise pick</span>' : '') +
            (cand.royalGuard ? '<span class="bc-badge-guard">Royal Guard</span>' : '') +
            (cand.squadType ? '<span class="bc-badge-sq ' + cand.squadType.toLowerCase() + '">' + esc(cand.squadType) + '</span>' : '') +
            awLabels.join("") +
          '</div>' +
          '<div class="bc-wcard-title">' + esc(titledName) + '</div>' +
          (whyText ? '<div class="bc-wcard-why">' + esc(whyText) + '</div>' : '') +
          (cand.royalGuard ? '<div class="bc-guard-note">Strong, but save it for when the wise pick fails</div>' : '') +
          '<div class="bc-wcard-chips">' + chipsHtml + '</div>' +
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
        '<div class="bc-sheet-grab" data-bc-drag="explain"></div>' +
        '<div class="bc-sheet-head">' +
          '<div class="bc-sheet-bug">' + art.bug(targetId, u.mood, { size: 52, decorative: true }) + '</div>' +
          '<div class="bc-sheet-titles">' +
            '<div class="bc-sheet-title">' + esc(info.label) + '</div>' +
            '<div class="bc-sheet-sub">' + esc(stMeta.label) + ' in ' + esc(siteObj.label) + '</div>' +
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
      ["Escaped (not covered)", b.lanes.survivors],
      ["Blocked at this site", b.lanes.shielded],
      ["Maybe (depends on lab or local rates)", b.lanes.wounded],
      ["Killed (covered)", b.lanes.defeated],
      ["Not enough evidence", b.lanes.fog]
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
    var navCls = state.navAnim === "x-pos" ? " bc-enter-x-pos" : state.navAnim === "x-neg" ? " bc-enter-x-neg" : "";
    var mainInert = state.introOpen ? ' aria-hidden="true" inert' : "";
    var h = '<div class="bc">';

    h += '<div class="bc-main-shell"' + mainInert + '>';

    if (state.screen === "doors") {
      h += renderTopBar(ctx, false);
      h += '<div class="bc-stage' + navCls + '">' + renderDoors(ctx) + '</div>';
    } else if (state.screen === "battle") {
      h += renderTopBar(ctx, true);
      h += '<div class="bc-stage' + navCls + '">' + renderBattleScreen(ctx, state.cart, null, false, false) + '</div>';
    } else if (state.screen === "preview") {
      h += renderTopBar(ctx, true);
      h += '<div class="bc-stage' + navCls + '">' + renderBattleScreen(ctx, state.previewDrugs || [], state.wanted.length ? state.wanted : null, true, false) + '</div>';
    } else if (state.screen === "army") {
      h += renderTopBar(ctx, true);
      h += '<div class="bc-stage' + navCls + '"><div class="bc-split bc-army-screen">' +
        '<div class="bc-split-left">' + renderWanted(ctx) + '</div>' +
        '<div class="bc-split-right">' + renderArmy(ctx, false) + '</div>' +
      '</div></div>';
    } else if (state.door === "wanted") {
      h += renderTopBar(ctx, true);
      h += '<div class="bc-stage' + navCls + '"><div class="bc-split">' +
        '<div class="bc-split-left">' + renderWanted(ctx) + '</div>' +
        '<div class="bc-split-right bc-desktop-only">' + renderArmy(ctx, true) + '</div>' +
      '</div></div>';
      h += renderWantedBar();
    } else {
      h += renderTopBar(ctx, true);
      h += '<div class="bc-stage' + navCls + '"><div class="bc-split">' +
        '<div class="bc-split-left">' + renderArmoury(ctx) + '</div>' +
        '<div class="bc-split-right bc-desktop-only">' + renderBattleScreen(ctx, state.cart, null, false, true) + '</div>' +
      '</div></div>';
      h += renderCartBar(ctx);
    }

    h += renderExplainSheet(ctx);
    h += renderSettingsSheet(ctx);
    h += '</div>';
    h += renderIntroOverlay();
    h += '</div>';
    return h;
  }

  /* ------------------------------------------------------------------ Motion & Lifecycle Helpers --- */
  var animTimer = null;
  var countRaf = null;
  var lpTimer = null;
  var lpFired = false;
  var _lastApi = null;

  function runHeroCountUp(bodyEl, arena) {
    if (countRaf) { try { root.cancelAnimationFrame(countRaf); } catch (e) {} countRaf = null; }
    var numEl = arena && arena.querySelector(".bc-hero-num");
    if (!numEl) return;
    var target = parseInt(numEl.getAttribute("data-target-num"), 10);
    if (isNaN(target)) return;
    if (prefersReducedMotion() || target === 0 || !root.requestAnimationFrame) {
      numEl.textContent = String(target);
      return;
    }
    var dur = 600;
    var start = Date.now();
    function step() {
      var t = Math.min(1, (Date.now() - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      numEl.textContent = String(Math.round(target * eased));
      if (t < 1 && arena.classList.contains("bc-anim-play")) {
        countRaf = root.requestAnimationFrame(step);
      } else {
        numEl.textContent = String(target);
        countRaf = null;
      }
    }
    countRaf = root.requestAnimationFrame(step);
  }

  function runCartFlip(bodyEl) {
    var flip = state.pendingFlip;
    state.pendingFlip = null;
    if (!flip || prefersReducedMotion() || !bodyEl || !root.document) return;
    var endAv = bodyEl.querySelector('.bc-cart-av[data-drug-av="' + flip.drugId + '"]');
    if (!endAv || !endAv.getBoundingClientRect) return;
    var endRect = endAv.getBoundingClientRect();
    var startRect = flip.rect;
    if (!startRect || !endRect.width || !startRect.width) return;

    var clone = root.document.createElement("div");
    clone.className = "bc-flip-clone";
    clone.style.left = startRect.left + "px";
    clone.style.top = startRect.top + "px";
    clone.style.width = startRect.width + "px";
    clone.style.height = startRect.height + "px";
    clone.innerHTML = flip.html;
    root.document.body.appendChild(clone);

    var dx = (endRect.left + endRect.width / 2) - (startRect.left + startRect.width / 2);
    var dy = (endRect.top + endRect.height / 2) - (startRect.top + startRect.height / 2);
    var scale = Math.max(0.45, endRect.width / startRect.width);

    if (clone.animate) {
      var anim = clone.animate([
        { transform: "translate3d(0,0,0) scale(1)", opacity: 1 },
        { transform: "translate3d(" + (dx * 0.45) + "px," + (dy * 0.45 - 26) + "px,0) scale(0.92)", opacity: 0.96, offset: 0.45 },
        { transform: "translate3d(" + dx + "px," + dy + "px,0) scale(" + scale + ")", opacity: 0.2 }
      ], { duration: 300, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" });
      anim.onfinish = function () { if (clone.parentNode) clone.parentNode.removeChild(clone); };
    } else {
      setTimeout(function () { if (clone.parentNode) clone.parentNode.removeChild(clone); }, 320);
    }
  }

  function setupIntroEvents(bodyEl) {
    var intro = bodyEl.querySelector(".bc-intro");
    if (!intro || intro.__bcBound) return;
    intro.__bcBound = true;
    var track = intro.querySelector("#bcIntroTrack");
    if (track) {
      /* Sync slide position initially */
      if (track.clientWidth && state.introSlide > 0) {
        track.scrollLeft = state.introSlide * track.clientWidth;
      }
      var scrollT = null;
      track.addEventListener("scroll", function () {
        clearTimeout(scrollT);
        scrollT = setTimeout(function () {
          if (!track.clientWidth) return;
          var nextIdx = Math.round(track.scrollLeft / track.clientWidth);
          nextIdx = Math.max(0, Math.min(2, nextIdx));
          if (nextIdx !== state.introSlide) {
            state.introSlide = nextIdx;
            updateIntroControls(intro, nextIdx);
          }
        }, 70);
      });
    }
  }

  function updateIntroControls(intro, idx) {
    var dots = intro.querySelectorAll(".bc-intro-dot");
    for (var i = 0; i < dots.length; i++) {
      var active = i === idx;
      dots[i].classList.toggle("on", active);
      dots[i].setAttribute("aria-current", active ? "true" : "false");
    }
    var step = intro.querySelector(".bc-intro-step");
    if (step) step.textContent = "How it works · " + (idx + 1) + " of 3";
    var nextBtn = intro.querySelector(".bc-intro-next");
    if (nextBtn) {
      var isLast = idx === 2;
      nextBtn.textContent = isLast ? "Start" : "Next";
      nextBtn.setAttribute("data-bc", isLast ? "intro-close" : "intro-next");
    }
    var live = intro.querySelector("#bcIntroLive");
    if (live && INTRO_SLIDES[idx]) {
      live.textContent = "Card " + (idx + 1) + " of 3: " + INTRO_SLIDES[idx].title;
    }
  }

  function scrollIntroTo(bodyEl, idx) {
    if (!bodyEl) return;
    var intro = bodyEl.querySelector(".bc-intro");
    var track = intro && intro.querySelector("#bcIntroTrack");
    state.introSlide = Math.max(0, Math.min(2, idx));
    if (track && track.clientWidth) {
      try {
        track.scrollTo({
          left: state.introSlide * track.clientWidth,
          behavior: prefersReducedMotion() ? "auto" : "smooth"
        });
      } catch (e) {
        track.scrollLeft = state.introSlide * track.clientWidth;
      }
    }
    if (intro) updateIntroControls(intro, state.introSlide);
  }

  function closeIntro(api) {
    state.introOpen = false;
    lsSet(LS_INTRO, "1");
    api.render();
    setTimeout(function () {
      var focusEl = api.root && (api.root.querySelector(".bc-door-card") || api.root.querySelector(".bc-seg-btn"));
      if (focusEl) focusEl.focus();
    }, 30);
  }

  function bindGlobalKeyAndDrag(bodyEl) {
    if (!bodyEl.__bcLpBound) {
      bodyEl.__bcLpBound = true;

      /* Long-press on Armoury cards */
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

      /* Drag-down to close on sheet grab handle */
      var dragState = null;
      bodyEl.addEventListener("pointerdown", function (e) {
        var grab = e.target.closest && e.target.closest("[data-bc-drag], .bc-sheet-head");
        if (!grab || e.target.closest("button")) return;
        var sheet = grab.closest(".bc-sheet");
        if (!sheet) return;
        dragState = {
          sheet: sheet,
          kind: grab.getAttribute("data-bc-drag") || (sheet.classList.contains("bc-settings-sheet") ? "settings" : "explain"),
          startY: e.clientY,
          lastY: e.clientY,
          startTime: Date.now(),
          dy: 0
        };
        sheet.style.transition = "none";
        try { if (grab.setPointerCapture) grab.setPointerCapture(e.pointerId); } catch (x) {}
      });
      bodyEl.addEventListener("pointermove", function (e) {
        if (!dragState) return;
        var dy = e.clientY - dragState.startY;
        if (dy < 0) dy = dy * 0.2; /* gentle rubber-band up */
        dragState.dy = dy;
        dragState.lastY = e.clientY;
        dragState.sheet.style.transform = "translate3d(0," + dy + "px,0)";
      });
      function finishDrag() {
        if (!dragState) return;
        var ds = dragState;
        dragState = null;
        var elapsed = Math.max(1, Date.now() - ds.startTime);
        var velocity = ds.dy / elapsed;
        ds.sheet.style.transition = "transform 240ms cubic-bezier(0.23, 1, 0.32, 1)";
        if (ds.dy > 90 || velocity > 0.11) {
          ds.sheet.style.transform = "translate3d(0,100%,0)";
          setTimeout(function () {
            if (ds.kind === "settings") state.settingsOpen = false;
            else { state.explainTarget = null; state.explainDrugs = null; }
            if (_lastApi) _lastApi.render();
          }, 180);
        } else {
          ds.sheet.style.transform = "translate3d(0,0,0)";
        }
      }
      bodyEl.addEventListener("pointerup", finishDrag);
      bodyEl.addEventListener("pointercancel", finishDrag);

      /* Keyboard handling: Esc closes intro/sheets; focus trap in intro/dialogs; Enter on card role=button */
      bodyEl.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          if (state.introOpen && _lastApi) {
            e.preventDefault();
            closeIntro(_lastApi);
            return;
          }
          if (state.settingsOpen && _lastApi) {
            e.preventDefault();
            state.settingsOpen = false;
            _lastApi.render();
            return;
          }
          if (state.explainTarget && _lastApi) {
            e.preventDefault();
            state.explainTarget = null;
            state.explainDrugs = null;
            _lastApi.render();
            return;
          }
        }
        /* Focus trap inside active modal/intro */
        if (e.key === "Tab") {
          var modal = bodyEl.querySelector(".bc-intro") || bodyEl.querySelector(".bc-sheet-backdrop");
          if (modal) {
            var focusables = modal.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex="0"]');
            if (focusables.length) {
              var first = focusables[0];
              var last = focusables[focusables.length - 1];
              if (e.shiftKey && root.document && root.document.activeElement === first) {
                e.preventDefault();
                last.focus();
              } else if (!e.shiftKey && root.document && root.document.activeElement === last) {
                e.preventDefault();
                first.focus();
              }
            }
          }
        }
        /* Arrow navigation in intro */
        if (state.introOpen && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
          var delta = e.key === "ArrowRight" ? 1 : -1;
          scrollIntroTo(bodyEl, state.introSlide + delta);
        }
      });
    }
  }

  function mounted(bodyEl, api) {
    if (api) _lastApi = api;
    if (!bodyEl) return;

    bindGlobalKeyAndDrag(bodyEl);
    setupIntroEvents(bodyEl);

    if (state.introOpen) {
      var skipBtn = bodyEl.querySelector(".bc-intro-skip");
      if (skipBtn && root.document && !bodyEl.querySelector(".bc-intro").contains(root.document.activeElement)) {
        try { skipBtn.focus(); } catch (e) {}
      }
    }

    runCartFlip(bodyEl);

    /* One-shot battle animation on open */
    var arena = bodyEl.querySelector(".bc-arena.bc-anim-play");
    if (arena && state.animPending) {
      var key = arena.getAttribute("data-anim-key");
      state.animPlayedKey = key;
      state.animPending = false;
      runHeroCountUp(bodyEl, arena);
      clearTimeout(animTimer);
      animTimer = setTimeout(function () {
        if (arena) {
          arena.classList.remove("bc-anim-play");
          arena.classList.add("bc-anim-done");
        }
      }, 1500);
    }

    state.navAnim = null;
    state.cartBump = false;
    state.armyAnimPending = false;
  }

  function click(e, api) {
    if (lpFired) { lpFired = false; return true; }
    var target = e.target;
    var b = target && target.closest ? target.closest("[data-bc]") : null;
    if (!b) return false;
    var act = b.getAttribute("data-bc");
    var ctx = currentCtx();

    /* Intro controls */
    if (act === "open-intro") {
      state.introOpen = true;
      state.introSlide = 0;
      api.render();
      return true;
    }
    if (act === "intro-next") {
      scrollIntroTo(api.root && api.root.querySelector("#abgBody"), state.introSlide + 1);
      return true;
    }
    if (act === "intro-dot") {
      var dotIdx = parseInt(b.getAttribute("data-idx"), 10) || 0;
      scrollIntroTo(api.root && api.root.querySelector("#abgBody"), dotIdx);
      return true;
    }
    if (act === "intro-close") {
      closeIntro(api);
      return true;
    }

    /* Settings sheet */
    if (act === "open-settings") {
      state.settingsOpen = true;
      state.settingsFocus = b.getAttribute("data-focus") || "site";
      api.render();
      setTimeout(function () {
        var el = api.root && (state.settingsFocus === "scope" ? api.root.querySelector("#bcScopeSearch") : api.root.querySelector(".bc-settings-sheet .bc-sheet-close"));
        if (el) {
          el.focus();
          if (state.settingsFocus === "scope" && el.scrollIntoView) {
            try { el.scrollIntoView({ block: "center" }); } catch (x) {}
          }
        }
      }, 40);
      return true;
    }
    if (act === "close-settings") {
      if (b.classList.contains("bc-sheet-backdrop") && target !== b) return true;
      state.settingsOpen = false;
      api.render();
      return true;
    }
    if (act === "pick-site") {
      state.site = b.getAttribute("data-site") || "general";
      savePrefs();
      haptic("selection");
      api.render();
      return true;
    }
    if (act === "pick-scope") {
      state.scope = b.getAttribute("data-scope") || "india";
      savePrefs();
      haptic("selection");
      api.render();
      return true;
    }
    if (act === "clear-scope-search") {
      state.scopeSearch = "";
      api.render();
      var sEl = api.root && api.root.querySelector("#bcScopeSearch");
      if (sEl) sEl.focus();
      return true;
    }

    /* Door switching */
    if (act === "door") {
      var d = b.getAttribute("data-v") === "wanted" ? "wanted" : "armoury";
      state.navAnim = d === "wanted" ? "x-pos" : "x-neg";
      state.door = d;
      state.screen = d;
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
        state.cartBump = true;
        haptic("light");
      } else {
        if (state.cart.length >= 4) {
          api.toast && api.toast("Cart holds up to 4 drugs (most infections need 1-2)");
          return true;
        }
        /* Capture FLIP source rect before re-render */
        var artEl = b.querySelector && b.querySelector(".bc-drug-art");
        if (artEl && artEl.getBoundingClientRect) {
          state.pendingFlip = {
            drugId: drugId,
            rect: artEl.getBoundingClientRect(),
            html: artEl.innerHTML
          };
        }
        state.cart.push(drugId);
        saveCart();
        state.cartBump = true;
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
      if (!state.cart.length && state.screen === "battle") {
        state.screen = "armoury";
        state.navAnim = "x-neg";
      }
      api.render();
      return true;
    }

    if (act === "clear-cart") {
      state.cart = [];
      saveCart();
      if (state.screen === "battle") {
        state.screen = "armoury";
        state.navAnim = "x-neg";
      }
      haptic("light");
      api.render();
      return true;
    }

    if (act === "open-battle") {
      if (!state.cart.length) return true;
      state.screen = "battle";
      state.navAnim = "x-pos";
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
      if (countRaf) { try { root.cancelAnimationFrame(countRaf); } catch (e0) {} countRaf = null; }
      var arena = api.root && api.root.querySelector(".bc-arena");
      if (arena) {
        arena.classList.remove("bc-anim-play");
        arena.classList.add("bc-anim-done");
        var numEl = arena.querySelector(".bc-hero-num");
        if (numEl) numEl.textContent = numEl.getAttribute("data-target-num") || numEl.textContent;
      }
      return true;
    }

    if (act === "toggle-lane") {
      var lk = b.getAttribute("data-lane-key");
      var defOpen = b.getAttribute("data-default-open") === "1";
      var cur = state.laneOpen.hasOwnProperty(lk) ? !!state.laneOpen[lk] : defOpen;
      state.laneOpen[lk] = !cur;
      api.render();
      return true;
    }

    if (act === "back-armoury") {
      state.door = "armoury";
      state.screen = "armoury";
      state.navAnim = "x-neg";
      api.render();
      return true;
    }

    if (act === "back-wanted") {
      state.door = "wanted";
      state.screen = "wanted";
      state.navAnim = "x-neg";
      api.render();
      return true;
    }

    if (act === "back-army") {
      state.door = "wanted";
      state.screen = "army";
      state.navAnim = "x-neg";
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
      state.navAnim = "x-pos";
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
      state.cartBump = true;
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
      state.navAnim = "x-pos";
      state.armyAnimPending = true;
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
      state.navAnim = "x-pos";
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
        state.navAnim = "x-pos";
      }
      api.render();
      return true;
    }

    if (act === "explain") {
      state.explainTarget = b.getAttribute("data-target");
      var dp = b.getAttribute("data-drugs") || "";
      state.explainDrugs = dp ? dp.split(",").filter(Boolean) : state.cart.slice();
      api.render();
      setTimeout(function () {
        var closeBtn = api.root && api.root.querySelector(".bc-sheet-close");
        if (closeBtn) closeBtn.focus();
      }, 20);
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
    if (id === "bcScopeSearch") {
      state.scopeSearch = e.target.value || "";
      var pos2 = e.target.selectionStart;
      api.render();
      var el2 = api.root && api.root.querySelector("#bcScopeSearch");
      if (el2) {
        el2.focus();
        try { el2.setSelectionRange(pos2, pos2); } catch (x) {}
      }
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ Scoped CSS (.bc-*) --- */
  var css = [
    "@media (max-width:420px){html #abgOverlay.abg-pro.abg:not(#_) .abg-tabs:has([data-tab='compass']){gap:14px;padding:0 16px}html #abgOverlay.abg-pro.abg:not(#_) .abg-tabs:has([data-tab='compass']) .abg-tab{font-size:14px}}",
    ".bc{--bc-ease:cubic-bezier(0.23,1,0.32,1);--bc-spring:cubic-bezier(0.22,1,0.36,1);--bc-spring-snappy:cubic-bezier(0.22,1,0.36,1);display:flex;flex-direction:column;gap:12px;padding-bottom:calc(104px + env(safe-area-inset-bottom,0px));min-width:0;max-width:100%;font-family:var(--f);position:relative;-webkit-tap-highlight-color:transparent}",
    "@supports (transition-timing-function:linear(0,1)){.bc{--bc-spring:linear(0,0.009,0.035 2.1%,0.141,0.281 6.7%,0.723 12.9%,0.938 16.7%,1.017,1.077,1.121,1.149 24.3%,1.159,1.163,1.161,1.154 29.9%,1.129 32.8%,1.051 39.6%,1.017 43.1%,0.991,0.977 51%,0.974 53.8%,0.975 57.1%,0.997 69.8%,1.003 76.9%,1.004 83.8%,1);--bc-spring-snappy:linear(0,0.012,0.048 2.2%,0.188 4.8%,0.779 11.9%,0.985 15.8%,1.069 19.3%,1.091 22.1%,1.079 25.8%,1.018 33.4%,0.992 39.6%,0.99 45%,1.001 60%,1)}}",
    ".bc *{box-sizing:border-box}",
    ".bc button,.bc [role='button']{touch-action:manipulation;user-select:none;-webkit-user-select:none}",
    ".bc button:focus-visible,.bc select:focus-visible,.bc input:focus-visible,[data-bc]:focus-visible,.bc-intro-track:focus-visible{outline:2px solid var(--tl);outline-offset:2px}",
    ".bc-main-shell{display:flex;flex-direction:column;gap:12px}",
    ".bc-main-shell[inert]{display:none}",
    ".bc:has(.bc-intro){padding-bottom:16px}",
    ".bc-stage{display:flex;flex-direction:column;gap:12px}",
    ".bc-stage.bc-enter-x-pos{animation:bcSlidePos 260ms var(--bc-ease) both}",
    ".bc-stage.bc-enter-x-neg{animation:bcSlideNeg 260ms var(--bc-ease) both}",
    "@keyframes bcSlidePos{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}",
    "@keyframes bcSlideNeg{from{opacity:0;transform:translateX(-24px)}to{opacity:1;transform:none}}",

    /* First-run Intro Overlay inside #abgBody */
    ".bc-intro{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:14px 16px 18px;display:flex;flex-direction:column;gap:12px;min-height:460px;animation:bcSheetFade 180ms var(--bc-ease) both}",
    ".bc-intro-top{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-intro-step{font:600 13px var(--f);color:var(--mut);font-variant-numeric:tabular-nums}",
    ".bc-intro-skip{min-height:44px;min-width:56px}",
    ".bc-intro-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;touch-action:pan-y;scrollbar-width:none;-webkit-overflow-scrolling:touch;scroll-behavior:smooth}",
    ".bc-intro-track::-webkit-scrollbar{display:none}",
    ".bc-intro-slide{flex:0 0 100%;scroll-snap-align:center;display:flex;flex-direction:column;align-items:center;text-align:center;padding:8px 8px 12px;gap:10px}",
    ".bc-intro-h{margin:4px 0 0;font:700 20px/1.25 var(--f);color:var(--ink)}",
    ".bc-intro-p{margin:0;font:500 14px/1.5 var(--f);color:var(--mut);max-width:34ch}",
    ".bc-intro-scene{width:100%;max-width:290px;min-height:164px;background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:14px;display:flex;align-items:center;justify-content:center;gap:14px;position:relative;overflow:hidden}",
    ".bc-iscene-cart{flex-direction:column;gap:10px}",
    ".bc-iscene-cart .bc-iscene-w1{position:relative;display:inline-flex;animation:bcIntroHop1 1.6s var(--bc-spring-snappy) infinite alternate}",
    ".bc-iscene-cart .bc-iscene-w2{position:absolute;right:34px;top:16px;animation:bcIntroHop2 1.6s var(--bc-spring-snappy) infinite alternate}",
    "@keyframes bcIntroHop1{0%{transform:translate3d(-12px,0,0)}100%{transform:translate3d(4px,6px,0)}}",
    "@keyframes bcIntroHop2{0%{transform:translate3d(12px,-4px,0)}100%{transform:translate3d(-4px,6px,0)}}",
    ".bc-iscene-tray{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:10px;background:var(--panel);border:1px solid var(--tl);color:var(--ink);font:600 12.5px var(--f)}",
    ".bc-iscene-tray svg{width:15px;height:15px;color:var(--tl)}",
    ".bc-iscene-b1,.bc-iscene-b2{display:flex;flex-direction:column;align-items:center;gap:6px}",
    ".bc-iscene-b1 svg{animation:bcIntroTip 1.8s var(--bc-ease) infinite alternate}",
    ".bc-iscene-b2 svg{animation:bcIntroSmug 1.8s var(--bc-spring-snappy) infinite alternate}",
    "@keyframes bcIntroTip{0%{transform:rotate(0deg)}100%{transform:rotate(-12deg) translateY(3px)}}",
    "@keyframes bcIntroSmug{0%{transform:translateY(0)}100%{transform:translateY(-7px)}}",
    ".bc-iscene-tag{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:6px;font:600 11.5px var(--f)}",
    ".bc-iscene-tag svg{width:12px;height:12px}",
    ".bc-iscene-tag.exp{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-iscene-bubble{background:var(--panel);border:1px solid var(--red-line,#efa9b1);border-radius:8px;padding:3px 8px;font:600 11px var(--f);color:var(--ink)}",
    ".bc-iscene-wanted{justify-content:space-evenly}",
    ".bc-iscene-posters{display:flex;flex-direction:column;gap:8px;padding:8px;background:var(--panel);border:1px solid var(--line);border-radius:10px}",
    ".bc-iscene-arrow{transform:rotate(-90deg);color:var(--tl);display:flex}.bc-iscene-arrow svg{width:20px;height:20px}",
    ".bc-iscene-king{display:flex;flex-direction:column;align-items:center;gap:6px;animation:bcCrownSettle 1.6s var(--bc-spring) infinite alternate}",
    "@keyframes bcCrownSettle{0%{transform:translateY(4px) scale(0.96)}100%{transform:translateY(0) scale(1)}}",
    ".bc-intro-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:auto;padding-top:6px}",
    ".bc-intro-dots{display:flex;align-items:center;gap:4px}",
    ".bc-intro-dot{min-width:30px;min-height:44px;padding:0 4px;border:0;background:none;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
    ".bc-intro-dot span{display:block;width:20px;height:8px;border-radius:999px;background:var(--line);border:1px solid var(--mut);clip-path:inset(0 6px 0 6px round 999px);transition:clip-path 220ms var(--bc-ease),background 180ms var(--bc-ease)}",
    ".bc-intro-dot.on span{background:var(--tl);border-color:var(--tl);clip-path:inset(0 0 0 0 round 999px)}",
    ".bc-intro-next{min-width:112px}",

    /* Top Bar & Compact Settings Row */
    ".bc-top-bar{display:flex;flex-direction:column;gap:8px}",
    ".bc-top-row{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-top-row-doors{padding:2px 2px 0}",
    ".bc-brand-sub{font:500 13px var(--f);color:var(--mut)}",
    ".bc-how-link{min-height:44px;padding:6px 4px;border:0;background:none;color:var(--tl);font:600 13px var(--f);cursor:pointer;white-space:nowrap;flex:none;text-decoration:underline;text-underline-offset:3px}",
    ".bc-seg{flex:1;display:flex;background:var(--track);padding:3px;border-radius:10px;gap:3px}",
    ".bc-seg-sm{flex:none;width:auto}",
    ".bc-seg-btn{flex:1;min-height:40px;padding:6px 10px;border:0;border-radius:7px;background:transparent;color:var(--ink2);font:600 13.5px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .16s var(--bc-ease),color .16s var(--bc-ease),transform 120ms var(--bc-ease)}",
    ".bc-seg-btn:active{transform:scale(0.97)}",
    ".bc-seg-btn.on{background:var(--panel);color:var(--ink);box-shadow:0 1px 2px rgba(15,23,42,.12)}",
    ".bc-cnt{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--tl);color:#fff;font:700 11px var(--f);font-variant-numeric:tabular-nums}",
    "body.dark .bc-cnt{color:#101820}",
    ".bc-settings-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
    ".bc-set-chip{flex:1 1 auto;min-height:44px;padding:6px 10px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink);font:500 12.5px/1.25 var(--f);display:inline-flex;align-items:center;justify-content:space-between;gap:5px;cursor:pointer;min-width:0;text-align:left;transition:border-color 150ms var(--bc-ease),transform 120ms var(--bc-ease)}",
    ".bc-set-chip:active{transform:scale(0.98)}",
    ".bc-set-chip.on{border-color:var(--tl);background:var(--tls)}",
    ".bc-set-k{color:var(--mut);flex:none}",
    ".bc-set-chip b{font-weight:600;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}",
    ".bc-set-chev{display:inline-flex;color:var(--mut);flex:none}.bc-set-chev svg{width:14px;height:14px}",
    ".bc-set-icon{flex:none;width:44px;height:44px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:transform 120ms var(--bc-ease)}",
    ".bc-set-icon:active{transform:scale(0.96)}.bc-set-icon svg{width:17px;height:17px}",

    /* Door Choice Screen */
    ".bc-doors{display:flex;flex-direction:column;gap:14px;padding-top:4px}",
    ".bc-doors-head{display:flex;flex-direction:column;gap:4px;padding:0 2px}",
    ".bc-doors-q{margin:0;font:700 22px/1.2 var(--f);color:var(--ink)}",
    ".bc-doors-sub{margin:0;font:500 13.5px/1.4 var(--f);color:var(--mut)}",
    ".bc-door-grid{display:grid;grid-template-columns:1fr;gap:12px}",
    "@media (min-width:640px){.bc-door-grid{grid-template-columns:1fr 1fr}}",
    ".bc-door-card{display:flex;align-items:center;gap:14px;padding:18px 16px;border:1px solid var(--line);border-radius:16px;background:var(--panel);color:var(--ink);text-align:left;cursor:pointer;min-height:112px;transition:border-color 180ms var(--bc-ease),transform 130ms var(--bc-ease)}",
    ".bc-door-card:active{transform:scale(0.985)}",
    "@media (hover:hover) and (pointer:fine){.bc-door-card:hover,.bc-drug-card:hover,.bc-poster:hover{border-color:var(--tl)}}",
    ".bc-door-art{flex:none;width:72px;height:72px;border-radius:14px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:center}",
    ".bc-door-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}",
    ".bc-door-top{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-door-kicker{font:600 12px var(--f);color:var(--tl)}",
    ".bc-door-pill{padding:2px 8px;border-radius:999px;background:var(--tls);color:var(--tl);font:600 11.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-door-title{font:700 17px/1.25 var(--f);color:var(--ink)}",
    ".bc-door-desc{font:500 13px/1.4 var(--f);color:var(--mut)}",

    /* Settings Sheet Controls */
    ".bc-site-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}",
    ".bc-site-opt{min-height:44px;padding:7px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font:600 12.5px/1.25 var(--f);display:flex;align-items:center;justify-content:space-between;gap:6px;cursor:pointer;text-align:left}",
    ".bc-site-opt.on{border-color:var(--tl);background:var(--tls);color:var(--ink)}",
    ".bc-site-hr{padding:2px 6px;border-radius:4px;background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a);font:600 10.5px var(--f)}",
    ".bc-switch-row{width:100%;display:flex;align-items:flex-start;gap:12px;min-height:48px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);cursor:pointer;text-align:left}",
    ".bc-switch-track{position:relative;width:42px;height:24px;border-radius:999px;background:var(--track);border:1px solid var(--line);transition:background .18s var(--bc-ease);flex:none;margin-top:2px}",
    ".bc-switch-thumb{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:var(--panel);border:1px solid var(--line);transition:transform .2s var(--bc-spring-snappy)}",
    ".bc-switch.on .bc-switch-track{background:var(--tl);border-color:var(--tl)}",
    ".bc-switch.on .bc-switch-thumb{transform:translateX(18px)}",
    ".bc-switch:disabled{opacity:.5;cursor:not-allowed}",
    ".bc-switch-copy{display:flex;flex-direction:column;gap:2px}",
    ".bc-switch-txt{font:600 13.5px var(--f);color:var(--ink)}",
    ".bc-switch-sub{font:500 12px/1.4 var(--f);color:var(--mut)}",
    ".bc-scope-search{margin-bottom:8px}",
    ".bc-scope-list{max-height:240px;overflow-y:auto;border:1px solid var(--line);border-radius:10px;background:var(--bg);padding:6px;display:flex;flex-direction:column;gap:8px}",
    ".bc-scope-grp-h{font:600 11.5px var(--f);color:var(--mut);padding:4px 8px 2px}",
    ".bc-scope-item{width:100%;min-height:44px;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:var(--ink);font:500 13px/1.3 var(--f);display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;text-align:left}",
    ".bc-scope-item.on{background:var(--tls);color:var(--ink);font-weight:600}",
    ".bc-scope-item svg{width:15px;height:15px;color:var(--tl);flex:none}",
    ".bc-scope-empty{padding:16px;text-align:center;font:500 13px var(--f);color:var(--mut)}",

    /* Search (16px prevents iOS zoom) */
    ".bc-search-wrap{display:flex;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:4px 10px;min-height:44px}",
    ".bc-search-wrap:focus-within{border-color:var(--tl)}",
    ".bc-search-ic{display:flex;color:var(--mut)}.bc-search-ic svg{width:16px;height:16px}",
    ".bc-search-in{flex:1;min-width:0;border:0;background:none;color:var(--ink);font:500 16px/1.3 var(--f);padding:7px 0;outline:none}",
    ".bc-search-in::placeholder{color:var(--mut);font-size:14px}",
    ".bc-search-clr{border:0;background:var(--track);color:var(--ink);width:36px;height:36px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
    ".bc-search-clr svg{width:14px;height:14px}",

    /* Armoury legend & cards */
    ".bc-spec-legend{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:8px 2px 2px;font:500 12px/1.4 var(--f);color:var(--mut)}",
    ".bc-leg-item{display:inline-flex;align-items:center;gap:5px;color:var(--ink2);font-weight:600}",
    ".bc-leg-dot{width:8px;height:8px;border-radius:50%;display:inline-block}",
    ".bc-leg-dot.exp{background:var(--green,#1c7a4a)}.bc-leg-dot.var{background:var(--yellow,#92620a)}",
    ".bc-cls-head{font:600 13px var(--f);color:var(--mut);margin:14px 2px 6px}",
    ".bc-drug-grid{display:grid;grid-template-columns:1fr;gap:8px}",
    ".bc-drug-card{display:flex;align-items:stretch;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden;transition:border-color 150ms var(--bc-ease),background 150ms var(--bc-ease)}",
    ".bc-drug-card.in{border-color:var(--tl);background:var(--tls)}",
    ".bc-drug-main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;padding:10px 6px 10px 10px;border:0;background:none;text-align:left;cursor:pointer;min-height:76px;color:var(--ink);transition:transform 120ms var(--bc-ease)}",
    ".bc-drug-main:active{transform:scale(0.985)}",
    ".bc-drug-art{flex:none;width:58px;height:58px;display:flex;align-items:center;justify-content:center}",
    ".bc-drug-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}",
    ".bc-drug-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
    ".bc-drug-name{font:700 15px/1.25 var(--f);color:var(--ink)}",
    ".bc-drug-sub{font:500 12px/1.25 var(--f);color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".bc-aw{display:inline-block;padding:1px 6px;border-radius:4px;font:700 10.5px/1.35 var(--f)}",
    ".bc-aw-A{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-aw-W{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
    ".bc-aw-R{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
    ".bc-spec-row{display:flex;flex-direction:column;gap:4px;margin-top:2px}",
    ".bc-spec-txt{font:600 12px/1.25 var(--f);color:var(--ink2);font-variant-numeric:tabular-nums}",
    ".bc-spec-bar{display:flex;height:4px;width:100%;max-width:140px;border-radius:999px;background:var(--track);overflow:hidden}",
    ".bc-sb-exp{background:var(--green,#1c7a4a);display:block;height:100%}",
    ".bc-sb-var{background:var(--yellow,#92620a);display:block;height:100%}",
    ".bc-sb-site{background:var(--tl);display:block;height:100%}",
    ".bc-drug-toggle{flex:none;min-height:36px;padding:6px 10px;border-radius:9px;border:1px solid var(--tl);background:var(--panel);color:var(--tl);font:600 12.5px var(--f);display:inline-flex;align-items:center;gap:4px;transition:background 150ms var(--bc-ease),color 150ms var(--bc-ease)}",
    ".bc-drug-toggle.on{background:var(--tl);color:#fff}",
    "body.dark .bc-drug-toggle.on{color:#101820}",
    ".bc-drug-toggle svg{width:13px;height:13px}",
    ".bc-details-link{flex:none;min-width:56px;min-height:44px;padding:0 10px;border:0;border-left:1px solid var(--line);background:none;color:var(--tl);font:600 12.5px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center}",
    ".bc-details-link:active{background:var(--track)}",

    /* FLIP Clone */
    ".bc-flip-clone{position:fixed;z-index:990;pointer-events:none;display:flex;align-items:center;justify-content:center;will-change:transform,opacity}",

    /* Safe-area aware bottom bar */
    ".bc-cart-dock{position:fixed;left:0;right:0;bottom:0;z-index:25;padding:8px 14px calc(10px + env(safe-area-inset-bottom,0px));background:var(--bg);border-top:1px solid var(--line)}",
    ".bc-cart-bar{max-width:840px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--panel);border:1px solid var(--tl);border-radius:14px;padding:8px 10px}",
    ".bc-cart-bar.bc-cart-bump{animation:bcBump 280ms var(--bc-spring-snappy)}",
    "@keyframes bcBump{0%{transform:scale(0.97)}50%{transform:scale(1.02)}100%{transform:scale(1)}}",
    ".bc-cart-left{display:flex;align-items:center;gap:9px;min-width:0}",
    ".bc-cart-avs{display:flex;align-items:center;flex:none}",
    ".bc-cart-av{width:34px;height:34px;border-radius:50%;background:var(--bg);border:2px solid var(--panel);display:inline-flex;align-items:center;justify-content:center;margin-left:-8px;overflow:hidden}",
    ".bc-cart-av:first-child{margin-left:0}.bc-cart-av svg{width:30px;height:30px}",
    ".bc-cart-txt{min-width:0;font-variant-numeric:tabular-nums}",
    ".bc-cart-txt b{display:block;font:600 13.5px/1.25 var(--f);color:var(--ink)}",
    ".bc-cart-btns{display:flex;align-items:center;gap:4px;flex:none}",

    /* Shared buttons */
    ".bc-btn,.bc-btn-pri,.bc-btn-ghost{min-height:44px;padding:8px 14px;border-radius:10px;font:600 13.5px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:transform 120ms var(--bc-ease)}",
    ".bc-btn:active,.bc-btn-pri:active,.bc-btn-ghost:active{transform:scale(0.97)}",
    ".bc-btn{border:1px solid var(--line);background:var(--panel);color:var(--ink)}",
    ".bc-btn-pri{border:1px solid var(--tl);background:var(--tl);color:#fff}",
    "body.dark .bc-btn-pri{color:#101820}",
    ".bc-btn-ghost{border:0;background:none;color:var(--mut);padding:8px 10px}",
    ".bc-btn-sm{min-height:44px;padding:6px 12px;font-size:13px}",
    ".bc-btn svg,.bc-btn-pri svg{width:14px;height:14px}",
    ".bc-link-btn{min-height:44px;border:0;background:none;color:var(--tl);font:600 14px var(--f);padding:6px 4px;cursor:pointer}",

    /* Battle & Hero Card */
    ".bc-subbar{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-pane-title{font:600 15px var(--f);color:var(--ink)}",
    ".bc-warriors-strip{display:flex;flex-direction:column;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px}",
    ".bc-warriors-list{display:flex;flex-wrap:wrap;gap:6px}",
    ".bc-wchip{display:inline-flex;align-items:center;background:var(--bg);border:1px solid var(--line);border-radius:9px;overflow:hidden}",
    ".bc-wchip-info{display:inline-flex;align-items:center;gap:6px;border:0;background:none;padding:4px 8px;min-height:44px;color:var(--ink);font:600 13px var(--f);cursor:pointer}",
    ".bc-wchip-info svg{width:30px;height:30px}",
    ".bc-wchip-rm{width:40px;min-height:44px;border:0;border-left:1px solid var(--line);background:none;color:var(--mut);font:700 16px var(--f);cursor:pointer}",
    ".bc-battle-acts{display:flex;flex-wrap:wrap;gap:8px}",
    ".bc-banner{display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border-radius:10px;border:1px solid var(--line);font:500 13px/1.45 var(--f);color:var(--ink)}",
    ".bc-banner-ic{flex:none;display:flex;margin-top:2px}.bc-banner-ic svg{width:16px;height:16px}",
    ".bc-banner-danger{background:var(--red-bg,#fbe7e9);border-color:var(--red-line,#efa9b1)}.bc-banner-danger .bc-banner-ic{color:var(--red,#ab1c2c)}",
    ".bc-banner-warn{background:var(--yellow-bg,#fdf2de);border-color:var(--yellow-line,#f0d49b)}.bc-banner-warn .bc-banner-ic{color:var(--yellow,#92620a)}",
    ".bc-banner-ok,.bc-banner-syn{background:var(--green-bg,#e7f5ec);border-color:var(--green-line,#aedcc1)}.bc-banner-ok .bc-banner-ic,.bc-banner-syn .bc-banner-ic{color:var(--green,#1c7a4a)}",

    ".bc-hero-card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden;cursor:pointer}",
    ".bc-hero-top{display:flex;align-items:center;gap:14px}",
    ".bc-arena-warriors{display:flex;align-items:center;flex:none}",
    ".bc-arena-warriors.multi .bc-arena-w{margin-left:-14px}",
    ".bc-arena-warriors.multi .bc-arena-w:first-child{margin-left:0}",
    ".bc-arena-w{display:inline-flex}",
    ".bc-hero-score{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}",
    ".bc-hero-headline{font:700 22px/1.15 var(--f);color:var(--ink);font-variant-numeric:tabular-nums}",
    ".bc-hero-sentence{margin:0;font:500 13.5px/1.45 var(--f);color:var(--ink2)}",
    ".bc-meter{display:flex;height:10px;width:100%;border-radius:999px;background:var(--track);overflow:hidden;gap:2px}",
    ".bc-m-seg{display:block;height:100%}",
    ".bc-m-seg.exp{background:var(--green,#1c7a4a)}.bc-m-seg.var{background:var(--yellow,#92620a)}.bc-m-seg.site{background:var(--tl)}.bc-m-seg.no{background:var(--red,#ab1c2c)}.bc-m-seg.unk{background:var(--mut)}",
    ".bc-arena-counts{display:flex;flex-wrap:wrap;gap:6px;font-variant-numeric:tabular-nums}",
    ".bc-stat-pill{display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:7px;font:600 12px var(--f)}",
    ".bc-stat-pill svg{width:12px;height:12px}",
    ".bc-stat-pill.exp{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-stat-pill.var{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
    ".bc-stat-pill.site{background:var(--tls);color:var(--tl)}",
    ".bc-stat-pill.no{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
    ".bc-stat-pill.unk{background:var(--track);color:var(--mut)}",
    ".bc-skip-hint{font:500 12px var(--f);color:var(--mut);text-align:right}",
    ".bc-arena.bc-anim-done .bc-skip-hint{display:none}",

    /* Battle Choreography (<=1.6s, transform/opacity only, capped nodes) */
    ".bc-arena.bc-anim-play .bc-arena-w{animation:bcStride 440ms var(--bc-spring-snappy) both;animation-delay:var(--stagger,0ms);will-change:transform,opacity}",
    ".bc-arena.bc-anim-play .bc-hero-card::after{content:'';position:absolute;inset:0;background:var(--tls);opacity:0;pointer-events:none;animation:bcStrikeSweep 460ms var(--bc-ease) 180ms 1}",
    "@keyframes bcStride{0%{opacity:0;transform:translateX(-26px) scale(0.94)}65%{opacity:1;transform:translateX(6px) scale(1.02)}100%{opacity:1;transform:none}}",
    "@keyframes bcStrikeSweep{0%{opacity:0;transform:translateX(-100%)}35%{opacity:0.45}100%{opacity:0;transform:translateX(100%)}}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim{animation:bcBugEnter 320ms var(--bc-ease) both;animation-delay:calc(var(--stagger,0ms) + 220ms);will-change:transform,opacity}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim.bc-st-exp .bc-bug-art{animation:bcBugFall 420ms var(--bc-ease) both;animation-delay:calc(var(--stagger,0ms) + 320ms)}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim.bc-st-exp .bc-tear{animation:bcTearDrop 520ms var(--bc-ease) 440ms both}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim.bc-survivor .bc-bug-art{animation:bcSmugHop 500ms var(--bc-spring) 520ms 1 both}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim.bc-survivor .bc-taunt{transform-origin:left top;animation:bcBubblePop 300ms var(--bc-spring-snappy) 620ms both}",
    "@keyframes bcBugEnter{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:none}}",
    "@keyframes bcBugFall{0%{transform:rotate(0deg)}100%{transform:rotate(-8deg) translateY(2px)}}",
    "@keyframes bcTearDrop{0%{opacity:0;transform:translateY(-3px)}40%{opacity:1}100%{opacity:1;transform:translateY(2px)}}",
    "@keyframes bcSmugHop{0%{transform:translateY(0)}40%{transform:translateY(-8px) scale(1.05)}100%{transform:translateY(0)}}",
    "@keyframes bcBubblePop{0%{opacity:0;transform:scale(0.88)}100%{opacity:1;transform:scale(1)}}",

    /* Lanes */
    ".bc-lane{display:flex;flex-direction:column;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:6px 12px 10px}",
    ".bc-lane.collapsed{padding-bottom:6px}",
    ".bc-lane-toggle{width:100%;min-height:44px;padding:6px 2px;border:0;background:none;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;text-align:left}",
    ".bc-lane-ttl{display:flex;align-items:center;gap:8px;font:600 14.5px var(--f);color:var(--ink)}",
    ".bc-lane-dot{width:9px;height:9px;border-radius:50%;flex:none}",
    ".bc-lane-dot.exp{background:var(--green,#1c7a4a)}.bc-lane-dot.var{background:var(--yellow,#92620a)}.bc-lane-dot.site{background:var(--tl)}.bc-lane-dot.no{background:var(--red,#ab1c2c)}.bc-lane-dot.unk{background:var(--mut)}",
    ".bc-lane-cnt{padding:1px 7px;border-radius:999px;background:var(--track);font:600 12px var(--f);color:var(--ink2);font-variant-numeric:tabular-nums}",
    ".bc-lane-chev{display:inline-flex;color:var(--mut);transition:transform 200ms var(--bc-ease)}",
    ".bc-lane-chev svg{width:16px;height:16px}",
    ".bc-lane.open .bc-lane-chev{transform:rotate(180deg)}",
    ".bc-bug-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}",
    ".bc-bug-card{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--line);border-radius:12px;background:var(--bg)}",
    ".bc-bug-card.bc-st-no{border-color:var(--red-line,#efa9b1);background:var(--red-bg,#fbe7e9)}",
    ".bc-bug-card.bc-st-var{border-color:var(--yellow-line,#f0d49b)}",
    ".bc-bug-art{flex:none;width:60px;height:60px;display:flex;align-items:center;justify-content:center}",
    ".bc-bug-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}",
    ".bc-bug-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px}",
    ".bc-bug-name{font:700 14.5px/1.25 var(--f);color:var(--ink)}",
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
    ".bc-why-btn{flex:none;min-width:52px;min-height:44px;padding:6px 10px;border:1px solid var(--line);border-radius:9px;background:var(--panel);color:var(--tl);font:600 12.5px var(--f);cursor:pointer}",
    ".bc-why-btn:active{background:var(--track)}",

    /* Finish them & handoff */
    ".bc-finish-box{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px}",
    ".bc-finish-h{font:700 14.5px var(--f);color:var(--ink)}",
    ".bc-finish-list{display:flex;flex-direction:column;gap:6px}",
    ".bc-finish-btn{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px;padding:9px 12px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font:600 13px/1.35 var(--f);text-align:left;cursor:pointer}",
    ".bc-finish-btn:active{background:var(--tls);border-color:var(--tl)}",
    ".bc-finish-go{color:var(--tl);flex:none}",
    ".bc-handoff-row{display:flex}.bc-handoff-btn{width:100%}",

    /* Table view */
    ".bc-tbl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;background:var(--panel);border:1px solid var(--line);border-radius:12px}",
    ".bc-tbl{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font:500 12.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-tbl th,.bc-tbl td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:middle}",
    ".bc-tbl th{font:600 12px var(--f);color:var(--mut);background:var(--panel)}",
    ".bc-tbl-org{position:sticky;left:0;background:var(--panel);z-index:2;border-right:1px solid var(--line);min-width:128px;max-width:164px}",
    ".bc-tbl-org-btn{border:0;background:none;color:var(--ink);font:600 12.5px/1.3 var(--f);padding:6px 2px;min-height:44px;text-align:left;cursor:pointer}",
    ".bc-tbl-cell{display:inline-flex;align-items:center;gap:4px;min-height:40px;padding:4px 8px;border:0;border-radius:6px;font:600 12px var(--f);cursor:pointer;white-space:nowrap}",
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
    ".bc-chip{min-height:44px;padding:6px 12px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font:600 12.5px var(--f);cursor:pointer}",
    ".bc-chip.on{background:var(--tl);border-color:var(--tl);color:#fff}",
    "body.dark .bc-chip.on{color:#101820}",
    ".bc-refine-note{font:500 12px/1.4 var(--f);color:var(--mut)}",
    ".bc-poster-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}",
    "@media (min-width:540px){.bc-poster-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}",
    ".bc-poster{display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden;transition:border-color .15s var(--bc-ease)}",
    ".bc-poster.on{border-color:var(--tl);background:var(--tls)}",
    ".bc-poster-main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:12px 8px 8px;border:0;background:none;color:var(--ink);cursor:pointer;min-height:96px;transition:transform 120ms var(--bc-ease)}",
    ".bc-poster-main:active{transform:scale(0.97)}",
    ".bc-poster-art{width:60px;height:60px;display:flex;align-items:center;justify-content:center}",
    ".bc-poster-name{font:600 13px/1.25 var(--f);text-align:center;color:var(--ink)}",
    ".bc-poster-foot{display:flex;justify-content:center;border-top:1px solid var(--line);min-height:44px}",
    ".bc-must-btn{flex:1;min-height:44px;border:0;background:none;font:600 12.5px var(--f);cursor:pointer;padding:4px 8px}",
    ".bc-must-btn.must{color:var(--red,#ab1c2c)}",
    ".bc-must-btn.nice{color:var(--mut)}",
    ".bc-poster-details{flex:1;min-height:44px;border:0;background:none;color:var(--tl);font:600 12.5px var(--f);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",

    /* Army cards + Wise pick hero + Royal Guard inline note */
    ".bc-army{display:flex;flex-direction:column;gap:10px}",
    ".bc-army-count{font:600 12.5px var(--f);color:var(--mut);font-variant-numeric:tabular-nums}",
    ".bc-target-strip{display:flex;flex-wrap:wrap;gap:6px}",
    ".bc-tchip{padding:4px 9px;border-radius:6px;font:600 12px var(--f);background:var(--panel);border:1px solid var(--line);color:var(--ink)}",
    ".bc-tchip.must{border-color:var(--red-line,#efa9b1);color:var(--red,#ab1c2c);background:var(--red-bg,#fbe7e9)}",
    ".bc-rank-legend{font:500 12.5px/1.4 var(--f);color:var(--mut);background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 11px}",
    ".bc-army-list{display:flex;flex-direction:column;gap:10px}",
    ".bc-wcard{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:13px;display:flex;flex-direction:column;gap:10px}",
    ".bc-wcard.wise{border-color:var(--green,#1c7a4a)}",
    ".bc-wcard.hero{padding:16px;border-width:2px}",
    ".bc-army.bc-army-anim .bc-wcard{animation:bcBugEnter 280ms var(--bc-ease) both;animation-delay:var(--stagger,0ms)}",
    ".bc-army.bc-army-anim .bc-wcard.hero .bc-crown{transform-origin:center bottom;animation:bcCrownSettle 380ms var(--bc-spring-snappy) 120ms both}",
    ".bc-wcard-top{display:flex;align-items:flex-start;gap:12px;cursor:pointer}",
    ".bc-wcard-art{flex:none;display:flex;align-items:center;justify-content:center}",
    ".bc-wcard-art.squad svg + svg{margin-left:-10px}",
    ".bc-wcard-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}",
    ".bc-wcard-badges{display:flex;flex-wrap:wrap;gap:5px;align-items:center}",
    ".bc-badge-wise{padding:2px 8px;border-radius:5px;background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a);font:700 11.5px var(--f)}",
    ".bc-badge-guard{padding:2px 8px;border-radius:5px;background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a);font:700 11.5px var(--f)}",
    ".bc-badge-sq{padding:2px 7px;border-radius:5px;font:600 11px var(--f);background:var(--track);color:var(--ink2)}",
    ".bc-badge-sq.synergistic{background:var(--tls);color:var(--tl)}",
    ".bc-wcard-title{font:700 16px/1.25 var(--f);color:var(--ink)}",
    ".bc-wcard.hero .bc-wcard-title{font-size:18px}",
    ".bc-wcard-why{font:500 13px/1.4 var(--f);color:var(--ink2)}",
    ".bc-guard-note{font:500 12px/1.35 var(--f);color:var(--yellow,#92620a);background:var(--yellow-bg,#fdf2de);padding:4px 8px;border-radius:6px;align-self:flex-start}",
    ".bc-wcard-chips{display:flex;flex-wrap:wrap;gap:5px}",
    ".bc-ochip{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:6px;font:500 11.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-ochip svg{width:11px;height:11px}",
    ".bc-ochip.exp{background:var(--green-bg,#e7f5ec);color:var(--green,#1c7a4a)}",
    ".bc-ochip.var{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
    ".bc-ochip.site{background:var(--tls);color:var(--tl)}",
    ".bc-ochip.no{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
    ".bc-ochip.unk{background:var(--track);color:var(--mut)}",
    ".bc-wcard-warn{display:flex;align-items:center;gap:5px;font:600 12px/1.35 var(--f);color:var(--red,#ab1c2c)}",
    ".bc-wcard-warn svg{width:13px;height:13px;flex:none}",
    ".bc-wcard-foot{display:flex;gap:8px;border-top:1px solid var(--line);padding-top:10px}",
    ".bc-wcard-foot button{flex:1}",
    ".bc-show-more{width:100%}",

    /* Empty + quiet readable safety note */
    ".bc-empty{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:24px 16px;text-align:center;color:var(--mut);display:flex;flex-direction:column;gap:8px;align-items:center}",
    ".bc-empty b{font:600 15px var(--f);color:var(--ink)}.bc-empty p{margin:0;font:500 13px/1.45 var(--f);max-width:36ch}",
    ".bc-safety{margin:8px 0 0;padding:12px 4px 0;border-top:1px solid var(--line);font:400 12px/1.55 var(--f);color:var(--mut);max-width:65ch}",

    /* Sheets (Explain + Settings) */
    ".bc-sheet-backdrop{position:fixed;inset:0;z-index:965;background:rgba(16,24,32,.48);display:flex;align-items:flex-end;justify-content:center;animation:bcSheetFade 180ms var(--bc-ease) both}",
    "@keyframes bcSheetFade{from{opacity:0}to{opacity:1}}",
    ".bc-sheet{background:var(--panel);color:var(--ink);width:100%;max-width:600px;max-height:86dvh;border-radius:18px 18px 0 0;display:flex;flex-direction:column;padding:10px 18px calc(20px + env(safe-area-inset-bottom,0px));overflow:hidden;box-shadow:0 -10px 30px rgba(15,23,42,.2);animation:bcSheetUp 260ms var(--bc-spring-snappy) both}",
    "@keyframes bcSheetUp{from{transform:translateY(100%)}to{transform:translateY(0)}}",
    ".bc-sheet-grab{width:38px;height:4px;border-radius:2px;background:var(--line);margin:0 auto 10px;flex:none;touch-action:pan-x}",
    ".bc-sheet-head{display:flex;align-items:center;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--line);touch-action:pan-x}",
    ".bc-sheet-bug svg{width:52px;height:52px}",
    ".bc-sheet-titles{flex:1;min-width:0}.bc-sheet-title{font:700 16px/1.25 var(--f);color:var(--ink)}.bc-sheet-sub{font:500 12.5px var(--f);color:var(--mut)}",
    ".bc-sheet-close{width:44px;height:44px;border:0;border-radius:10px;background:var(--track);color:var(--ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}",
    ".bc-sheet-close svg{width:16px;height:16px}",
    ".bc-sheet-body{overflow-y:auto;overscroll-behavior:contain;padding-top:12px;display:flex;flex-direction:column;gap:14px}",
    ".bc-sheet-sec h4{margin:0 0 8px;font:600 13px var(--f);color:var(--mut)}",
    ".bc-sheet-sec ul{margin:0;padding-left:18px;font:500 13px/1.5 var(--f);color:var(--ink)}",
    ".bc-pd-list{list-style:none!important;padding-left:0!important;display:flex;flex-direction:column;gap:8px}",
    ".bc-pd-list li{padding:9px 11px;border:1px solid var(--line);border-radius:9px;background:var(--bg)}",
    ".bc-pd-row{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-pd-why{font:500 12.5px/1.4 var(--f);color:var(--ink2);margin-top:3px}",
    ".bc-pd-loc{font:500 11.5px var(--f);color:var(--mut);margin-top:2px;font-variant-numeric:tabular-nums}",
    ".bc-sheet-acts{display:flex;gap:8px;padding-top:4px}.bc-sheet-acts button{flex:1}",

    /* Two-pane tablet/landscape layout */
    ".bc-desktop-only{display:none}",
    "@media (max-width:819px){.bc-split.bc-army-screen .bc-split-left{display:none}}",
    "@media (min-width:820px){.bc-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}.bc-desktop-only{display:block;position:sticky;top:12px;max-height:calc(100vh - 180px);overflow:auto}.bc-cart-dock{display:none}.bc-sheet{border-radius:16px;margin-bottom:6vh}.bc-sheet-backdrop{align-items:center}}",

    /* Reduced motion */
    "@media (prefers-reduced-motion:reduce){.bc-stage,.bc-arena.bc-anim-play .bc-arena-w,.bc-arena.bc-anim-play .bc-hero-card::after,.bc-anim-play ~ .bc-lane .bc-bug-card,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-st-exp .bc-bug-art,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-st-exp .bc-tear,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-survivor .bc-bug-art,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-survivor .bc-taunt,.bc-army.bc-army-anim .bc-wcard,.bc-army.bc-army-anim .bc-wcard.hero .bc-crown,.bc-cart-bar.bc-cart-bump,.bc-iscene-cart .bc-iscene-w1,.bc-iscene-cart .bc-iscene-w2,.bc-iscene-b1 svg,.bc-iscene-b2 svg,.bc-iscene-king,.bc-sheet{animation:none!important}.bc-seg-btn,.bc-btn,.bc-btn-pri,.bc-btn-ghost,.bc-switch-thumb,.bc-switch-track,.bc-drug-main,.bc-poster-main,.bc-lane-chev,.bc-m-seg,.bc-intro-dot span{transition:none!important}.bc-intro-track{scroll-behavior:auto!important}.bc-arena.bc-anim-play,.bc-sheet-backdrop,.bc-intro{animation:bcFade 150ms ease both}}",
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
