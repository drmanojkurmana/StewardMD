/* StewardMD - BugCompass interactive UI (bug-compass-ui.js).
 * Exposes window.BC_UI. Pure ES5 IIFE, scoped under .bc-, uses app theme tokens.
 * Top-layer <dialog> sheets/intro, 3D WebP characters, fixed breadth titles,
 * designed battle report card + data-URI PDF, partial search updates, plain English, motion. */
(function (root) {
  "use strict";

  var LS_CART = "smd_bc_cart";
  var LS_WANTED = "smd_bc_wanted";
  var LS_VIEW = "smd_bc_view";
  var LS_SITE = "smd_bc_site";
  var LS_LOCAL = "smd_bc_local";
  var LS_SCOPE = "smd_bc_scope";
  var LS_INTRO = "smd_bc_intro_seen";

  var SAFETY_FOOTER = "BugCompass shows expected antibiotic coverage for teaching and decision support, not a prescription. Coverage does not guarantee the patient's bug is susceptible. Always check lab culture results, body site, source control, dose, allergies, kidney and liver function, and your hospital guidelines.";

  var STATUS_META = {
    expected: { label: "Killed (covered)", table: "Killed", cls: "exp", icon: "check" },
    variable: { label: "Maybe (depends on lab or local numbers)", table: "Maybe", cls: "var", icon: "half" },
    contraindicated_at_site: { label: "Doesn't work in this part of the body", table: "Blocked here", cls: "site", icon: "shield" },
    not_expected: { label: "Escaped (not covered)", table: "Escaped", cls: "no", icon: "cross" },
    unknown: { label: "Not enough data yet", table: "No data", cls: "unk", icon: "fog" }
  };

  var BUG_GLOSS = {
    escappm: "AmpC bugs (Enterobacter and friends)",
    esbl: "ESBL bugs (extended-spectrum beta-lactamase)",
    cre: "CRE (carbapenem-resistant Enterobacterales)",
    cre_kpc: "CRE · KPC (serine carbapenemase)",
    cre_oxa48: "CRE · OXA-48 (oxacillinase carbapenemase)",
    cre_mbl: "CRE · NDM / MBL (metallo-beta-lactamase)",
    mrsa: "MRSA (methicillin-resistant Staph)",
    mssa: "MSSA (methicillin-susceptible Staph)",
    vre: "VRE (vancomycin-resistant Enterococcus)",
    efaecium: "E. faecium",
    efaecium_vse: "E. faecium (VSE, vancomycin-susceptible)",
    bfrag: "B. fragilis (gut anaerobe)",
    oralana: "Oral anaerobes (mouth and throat)",
    atyp: "Mycoplasma / Chlamydia (atypicals)",
    steno: "S. maltophilia (intrinsically carbapenem-resistant)"
  };

  var TITLE_LADDER = [
    { rank: "Emperor", word: "Emperor / Empress", img: "media/bugcompass/warriors/emperor-m.webp", imgF: "media/bugcompass/warriors/emperor-f.webp", desc: "Emperor: last-resort super drugs (WHO Reserve for CRE). Keep them for the toughest bugs." },
    { rank: "King", word: "King / Queen", img: "media/bugcompass/warriors/king-m.webp", imgF: "media/bugcompass/warriors/king-f.webp", desc: "King: widest-reaching powerhouse drugs that cover many bug families." },
    { rank: "Prince", word: "Prince / Princess", img: "media/bugcompass/warriors/prince-m.webp", imgF: "media/bugcompass/warriors/prince-f.webp", desc: "Prince: broad-cover drugs active against most common bacteria." },
    { rank: "Duke", word: "Duke / Duchess", img: "media/bugcompass/warriors/duke-m.webp", imgF: "media/bugcompass/warriors/duke-f.webp", desc: "Duke: strong targeted drugs covering a solid group of bugs." },
    { rank: "Knight", word: "Knight", img: "media/bugcompass/warriors/knight-m.webp", imgF: "media/bugcompass/warriors/knight-f.webp", desc: "Knight: steady mid-range drugs built for specific bug types." },
    { rank: "Soldier", word: "Soldier", img: "media/bugcompass/warriors/soldier-m.webp", imgF: "media/bugcompass/warriors/soldier-f.webp", desc: "Soldier: focused drugs with a smaller set of targets." },
    { rank: "Squire", word: "Squire", img: "media/bugcompass/warriors/squire-m.webp", imgF: "media/bugcompass/warriors/squire-f.webp", desc: "Squire: specialist drugs aimed at just one or two bug types." }
  ];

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
    trash: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3.2h3v1.3M4.6 4.5l.6 8.3c0 .5.4.7.8.7h4c.4 0 .8-.2.8-.7l.6-8.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    swords: '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="bc-sw-l"><path d="M4 4l10.5 10.5M4 4h3.2L17 13.8M4 4v3.2l9.8 9.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 17.5l3.5-3.5M16 19.5l1.8-1.8 1.7 1.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></g><g class="bc-sw-r"><path d="M20 4L9.5 14.5M20 4h-3.2L7 13.8M20 4v3.2l-9.8 9.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 17.5L6.5 14M8 19.5l-1.8-1.8-1.7 1.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></g></svg>',
    share: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7M5.5 5L8 2.5 10.5 5M3.5 9.5v3.2c0 .5.4.8.9.8h7.2c.5 0 .9-.3.9-.8V9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.4L14 13H2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6.4v3.2M8 11.4v.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    chev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6l3.5 4 3.5-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    help: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6.3 6.3a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.9.7-.9 1.3v.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11.6" r=".9" fill="currentColor"/></svg>',
    sliders: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5h11M2.5 11h11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="6" cy="5" r="1.8" fill="currentColor"/><circle cx="10" cy="11" r="1.8" fill="currentColor"/></svg>',
    plus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    crown: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 12.5l1.3-6.5 3.1 2.8L8 4l1.6 4.8L12.7 6 14 12.5z" fill="currentColor"/></svg>',
    pdf: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h5l3.5 3.5v7.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 2.5V6h3.5M5.5 9.5h5M5.5 11.8h3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    table: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2.2 6.5h11.6M6.8 6.5v6.7" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    battle: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2l5 2v3.9c0 3.2-2.2 5.2-5 6.2-2.8-1-5-3-5-6.2V4.2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M5.8 8l1.6 1.6 3-3.1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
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
    door: "armoury",
    screen: "doors",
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
    titlesOpen: false,
    reportOpen: false,
    introOpen: lsGet(LS_INTRO, "0") !== "1",
    introSlide: 0,
    laneOpen: {},
    hazardsExpanded: false,
    undoBanner: null,
    animPending: false,
    animPlayedKey: null,
    armyAnimPending: false,
    navAnim: null,
    cartBump: false,
    addedDrugId: null,
    pendingFlip: null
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

  /* Swipe-to-start war (owner design 2026-12-13): drag the swords thumb right; past 78% of the travel the swords clash,
     a shockwave and sparks fire, then the prescription opens. A plain tap nudges the thumb as a hint;
     keyboard and VoiceOver activation run the swipe for you. Reduced motion skips straight to the prescription. */
  var SW_CHEV = '<svg viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2.5L7.5 8L2 13.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SW_COMMIT = 0.78;
  /* The travel is a thumb's reach, not the track: on an upright iPad 78% of the track was a 530 px drag, so every
     normal swipe sprang back. A phone track is shorter than this, so phones feel the same as before. */
  var SW_TRAVEL = 280;
  var SW_SPARK = ["#FEF08A", "#FBBF24", "#F97316", "#EF4444"];
  function swParts(sw) {
    if (!sw.__p) {
      sw.__p = { thumb: sw.querySelector(".bc-swipe-thumb"), trail: sw.querySelector(".bc-swipe-trail"), idle: sw.querySelector(".bc-swipe-idle"),
        l: sw.querySelector(".bc-swipe-thumb .bc-sw-l"), r: sw.querySelector(".bc-swipe-thumb .bc-sw-r"), x: 0 };
    }
    return sw.__p;
  }
  function swMax(sw) { return Math.max(1, sw.clientWidth - swParts(sw).thumb.offsetWidth - 12); }
  function swProgress(sw, x) { return Math.min(1, x / Math.min(swMax(sw), SW_TRAVEL)); }
  function swReplay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function swRender(sw, x) {
    var p = swParts(sw), max = swMax(sw);
    x = Math.max(0, Math.min(max, x));
    p.x = x;
    var t = swProgress(sw, x), ready = t >= SW_COMMIT, wasReady = sw.classList.contains("is-ready");
    sw.classList.toggle("is-ready", ready);
    if (ready && !wasReady && sw.__drag && !sw.__busy && !sw.__readyTick) {
      sw.__readyTick = true;
      haptic("selection");
    } else if (!ready) {
      sw.__readyTick = false;
    }
    p.thumb.style.transform = "translate3d(" + x + "px,0,0) scale(" + (ready ? 1.06 : 1 + t * 0.025) + ")";
    p.trail.style.width = x > 1 ? (x + p.thumb.offsetWidth * 0.65 + 6) + "px" : "0px";
    p.trail.style.opacity = String(Math.min(1, t * 1.35));
    p.idle.style.opacity = String(Math.max(0, 1 - t * 1.45));
    p.idle.style.transform = "translate3d(" + (t * 18) + "px,0,0)";
    if (p.l) p.l.style.transform = "rotate(" + (-t * 22) + "deg) translate(" + (-t * 3.8) + "px," + (-t * 1.2) + "px)";
    if (p.r) p.r.style.transform = "rotate(" + (t * 22) + "deg) translate(" + (t * 3.8) + "px," + (-t * 1.2) + "px)";
    if (sw.__drag && t > 0.12 && Math.random() < 0.45 + t * 0.4) swSparks(sw, x, 1, false);
  }
  /* Particles live on one canvas per Start war stage; the loop stops as soon as the last spark fades. */
  function swFx(sw) {
    var stage = sw.parentNode, c = stage.__fx;
    if (!c) {
      c = root.document.createElement("canvas");
      c.className = "bc-swipe-fx";
      c.setAttribute("aria-hidden", "true");
      stage.appendChild(c);
      stage.__fx = c;
      stage.__pts = [];
    }
    var cr = c.getBoundingClientRect(), sr = sw.getBoundingClientRect(), dpr = Math.min(root.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(cr.width * dpr) || c.height !== Math.round(cr.height * dpr)) {
      c.width = Math.round(cr.width * dpr);
      c.height = Math.round(cr.height * dpr);
    }
    var ctx = c.getContext && c.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { stage: stage, ctx: ctx, w: cr.width, h: cr.height, ox: sr.left - cr.left, oy: sr.top - cr.top, sh: sr.height, sw: sr.width };
  }
  function swSparks(sw, x, n, burst) {
    if (prefersReducedMotion()) return;
    var fx = swFx(sw);
    if (!fx.ctx) return;
    var pts = fx.stage.__pts, i, a, v;
    for (i = 0; i < n; i++) {
      if (burst) {
        a = Math.random() * Math.PI * 2;
        v = 2 + Math.random() * 5.6;
        pts.push({ x: fx.ox + fx.sw * 0.42 + (Math.random() - 0.5) * 10, y: fx.oy + fx.sh / 2 + (Math.random() - 0.5) * 10,
          vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.5, s: 1.5 + Math.random() * 2.5, a: 1, d: 0.022 + Math.random() * 0.024,
          g: 1, c: i % 5 === 0 ? "#FFFFFF" : SW_SPARK[i % 4] });
      } else {
        pts.push({ x: fx.ox + 6 + x + 8, y: fx.oy + fx.sh / 2 + (Math.random() - 0.5) * 30,
          vx: -(0.8 + Math.random() * 1.8), vy: (Math.random() - 0.5) * 1.2, s: 1.2 + Math.random() * 2, a: 0.9,
          d: 0.032 + Math.random() * 0.024, g: 0, c: SW_SPARK[Math.floor(Math.random() * 4)] });
      }
    }
    if (fx.stage.__loop) return;
    fx.stage.__loop = true;
    (function step() {
      var ctx = fx.ctx, j, q;
      ctx.clearRect(0, 0, fx.w, fx.h);
      for (j = pts.length - 1; j >= 0; j--) {
        q = pts[j];
        q.x += q.vx;
        q.y += q.vy;
        if (q.g) { q.vx *= 0.94; q.vy = q.vy * 0.94 + 0.08; } else { q.vx *= 0.95; q.vy -= 0.02; }
        q.a -= q.d;
        if (q.a <= 0) { pts.splice(j, 1); continue; }
        ctx.globalAlpha = q.a;
        ctx.fillStyle = q.c;
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.s, 0, 6.2832);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (pts.length) root.requestAnimationFrame(step);
      else { fx.stage.__loop = false; ctx.clearRect(0, 0, fx.w, fx.h); }
    })();
  }
  function swSpring(sw) {
    var p = swParts(sw), pos = p.x, v = 0;
    root.cancelAnimationFrame(sw.__raf);
    sw.classList.add("is-springing");
    (function step() {
      v = (v - pos * 0.22) * 0.72;
      pos += v;
      if (Math.abs(pos) < 0.35 && Math.abs(v) < 0.35) { sw.classList.remove("is-springing"); swRender(sw, 0); return; }
      if (pos >= 0) swRender(sw, pos);
      else { p.thumb.style.transform = "translate3d(" + (pos * 0.35) + "px,0,0)"; p.trail.style.width = "0px"; }
      sw.__raf = root.requestAnimationFrame(step);
    })();
  }
  function swReset(sw) {
    root.cancelAnimationFrame(sw.__raf);
    sw.__busy = false;
    sw.__drag = false;
    sw.__readyTick = false;
    sw.classList.remove("is-war", "is-clashing", "is-dragging", "is-springing", "is-ready");
    var rings = sw.parentNode.querySelectorAll(".bc-swipe-ring"), i;
    for (i = 0; i < rings.length; i++) rings[i].classList.remove("fire");
    swRender(sw, 0);
  }
  /* Finish the swipe from wherever the thumb is, clash, then hand over to the prescription. */
  function swCommit(sw, done) {
    if (sw.__busy) return;
    sw.__busy = true;
    root.cancelAnimationFrame(sw.__raf);
    if (prefersReducedMotion()) { done(); setTimeout(function () { swReset(sw); }, 400); return; }
    var max = swMax(sw), from = swParts(sw).x, dur = Math.max(160, 680 * (1 - from / max)), t0 = Date.now();
    sw.__drag = true;
    sw.classList.add("is-dragging");
    (function step() {
      var k = Math.min(1, (Date.now() - t0) / dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      swRender(sw, from + (max - from) * e);
      if (k < 1) { sw.__raf = root.requestAnimationFrame(step); return; }
      sw.__drag = false;
      sw.classList.remove("is-dragging");
      sw.classList.add("is-war");
      swReplay(sw, "is-clashing");
      var rings = sw.parentNode.querySelectorAll(".bc-swipe-ring"), i;
      for (i = 0; i < rings.length; i++) swReplay(rings[i], "fire");
      haptic("heavy");
      var host = sw.closest ? sw.closest(".bc-battle") : null;
      if (host) host.classList.add("bc-charge");
      setTimeout(function () { swReplay(sw.querySelector(".bc-swipe-flash"), "fire"); swSparks(sw, 0, 32, true); }, 120);
      setTimeout(function () {
        if (host) host.classList.remove("bc-charge");
        done();
        setTimeout(function () { swReset(sw); }, 700);
      }, 680);
    })();
  }
  function swHint(sw) {
    var sub = sw.querySelector(".bc-swipe-tx small");
    swReplay(sw, "is-hint");
    haptic("light");
    if (!sub) return;
    sub.textContent = "Swipe right, or tap again";
    clearTimeout(sw.__ht);
    sw.__hintAt = Date.now();
    sw.__ht = setTimeout(function () { sub.textContent = "Doses, cost and add to patient"; sw.classList.remove("is-hint"); }, 2400);
  }
  /* 1:1 drag with pointer capture; a mostly vertical move is left to the page scroll (touch-action: pan-y). */
  function swDragStart(sw, e) {
    if (sw.__busy || (e.button && e.button !== 0)) return;
    root.cancelAnimationFrame(sw.__raf);
    sw.__downAt = Date.now();
    sw.__moved = false;
    sw.__readyTick = false;
    var x0 = e.clientX, start = swParts(sw).x, id = e.pointerId, lastX = x0, lastT = Date.now(), speed = 0;
    try { sw.setPointerCapture(id); } catch (eCap) {}
    function move(ev) {
      if (ev.pointerId !== id) return;
      var dx = ev.clientX - x0, now = Date.now();
      if (now > lastT) { speed = speed * 0.4 + ((ev.clientX - lastX) / (now - lastT)) * 0.6; lastX = ev.clientX; lastT = now; }
      if (!sw.__moved && Math.abs(dx) < 6) return;
      if (!sw.__moved) { sw.__moved = true; sw.__drag = true; sw.classList.add("is-dragging"); sw.classList.remove("is-springing", "is-hint"); }
      swRender(sw, start + dx);
    }
    /* Once the swords are moving, the finger belongs to the swipe: the page must not start scrolling under it. */
    function hold(ev) { if (sw.__moved && ev.cancelable) ev.preventDefault(); }
    function end(ev) {
      if (ev.pointerId !== id) return;
      sw.removeEventListener("touchmove", hold);
      sw.removeEventListener("pointermove", move);
      sw.removeEventListener("pointerup", end);
      sw.removeEventListener("pointercancel", end);
      if (!sw.__moved) return;
      sw.__dragEndAt = Date.now();
      sw.__drag = false;
      sw.classList.remove("is-dragging");
      /* The click handler holds the prescription logic, so a finished swipe goes through it too. */
      var at = swProgress(sw, swParts(sw).x), flick = ev.type === "pointerup" && at >= 0.3 && speed > 0.6 && Date.now() - lastT < 80;
      if (at >= SW_COMMIT || flick) { sw.__swiped = true; sw.click(); }
      else swSpring(sw);
    }
    sw.addEventListener("touchmove", hold, { passive: false });
    sw.addEventListener("pointermove", move);
    sw.addEventListener("pointerup", end);
    sw.addEventListener("pointercancel", end);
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
    if (!siteObj) return "Any site";
    if (siteObj.id === "general") return "Any site";
    return siteObj.label.replace(/\s*\([^)]*\)/g, "");
  }

  function siteRowCopy(siteObj) {
    if (!siteObj || siteObj.id === "general") return { title: "General (any body site)", sub: "" };
    if (siteObj.id === "pneumonia") return { title: "Pneumonia", sub: "" };
    if (siteObj.id === "bacteraemia") return { title: "Bloodstream", sub: "Bacteraemia, sepsis" };
    if (siteObj.id === "lower_uti") return { title: "Bladder", sub: "Lower UTI, cystitis" };
    if (siteObj.id === "pyelonephritis") return { title: "Kidney, complicated urine infection", sub: "Pyelonephritis" };
    if (siteObj.id === "intra_abdominal") return { title: "Belly and gut", sub: "Intra-abdominal" };
    if (siteObj.id === "cns") return { title: "Brain and spinal fluid", sub: "Meningitis, CNS" };
    if (siteObj.id === "endocarditis") return { title: "Endocarditis", sub: "" };
    if (siteObj.id === "ssti") return { title: "Skin and soft tissue", sub: "" };
    return { title: plainSiteLabel(siteObj), sub: "" };
  }

  function localNoteText(ctx, dataOn) {
    if (!dataOn) return "Local lab data is turned off; using standard antibiotic rules only.";
    return ctx.useLocal
      ? "On: standard cover drops to Maybe (under 80% treatable) or Escaped (under 50%) when 30 or more lab tests exist."
      : "Off: standard antibiotic rules decide; local lab numbers are still shown as extra info.";
  }

  function plainSiteLabel(siteObj) {
    if (!siteObj || siteObj.id === "general") return "General (any body site)";
    if (siteObj.id === "bacteraemia") return "Bloodstream (bacteraemia / sepsis)";
    if (siteObj.id === "cns") return "Brain / spinal fluid (CNS / meningitis)";
    if (siteObj.id === "lower_uti") return "Bladder (lower UTI / cystitis)";
    if (siteObj.id === "pyelonephritis") return "Kidney / complicated urine infection (pyelonephritis)";
    if (siteObj.id === "intra_abdominal") return "Belly / gut (intra-abdominal)";
    if (siteObj.id === "ssti") return "Skin and soft tissue";
    return siteObj.label;
  }

  function plainBugLabel(targetId, fallback) {
    if (BUG_GLOSS[targetId]) return BUG_GLOSS[targetId];
    return fallback || targetId;
  }

  function plainDrugName(drugId) {
    var safety = Safety();
    var eng = Engine();
    var m = safety.getMeta(drugId);
    var t = eng && eng.titleFor ? eng.titleFor(drugId) : null;
    var shortName = m ? m.short : drugId;
    return t && t.word ? (t.word + " " + shortName) : shortName;
  }

  function plainSquadLabel(squadType) {
    if (squadType === "Synergistic") return "Stronger together";
    if (squadType === "Complementary") return "Covers each other's gaps";
    if (squadType === "Overlapping") return "Covers the same bugs";
    return squadType || "";
  }

  function plainCopy(text) {
    if (!text) return "";
    var s = String(text);
    if (s.indexOf("Wise pick: covers all must-kill") === 0) {
      return "Best first choice: covers all your bugs with the least harm.";
    }
    if (s.indexOf("Closest available regimen:") === 0) {
      return s.replace("Closest available regimen: covers ", "Best partial match: covers ").replace(/must-kill target\(s\)/g, "must-cover bugs");
    }
    if (s.indexOf("Type not known: assuming the toughest") === 0) {
      return "We don't know which kind yet, so we assume the toughest one.";
    }
    if (s.indexOf("Royal Guard:") === 0) {
      return "Strong backup drug: save it for when the best first choice fails.";
    }
    if (s.indexOf("Reserve antibiotic: keep for confirmed resistance;") === 0) {
      return s.replace("Reserve antibiotic: keep for confirmed resistance;", "Last-resort drug (WHO Reserve): keep for proven resistant bugs;");
    }
    if (s.indexOf("Inactivated by pulmonary surfactant") !== -1) {
      return "Doesn't work in the lungs (broken down by lung fluid).";
    }
    if (s.indexOf("Inadequate CSF penetration") !== -1) {
      return "Doesn't work in this part of the body (doesn't reach brain fluid well enough).";
    }
    if (s.indexOf("Aminoglycoside monotherapy fails in CNS") !== -1) {
      return "Doesn't work alone in brain or spinal infections (levels are too low).";
    }
    if (s.indexOf("Lower UTI only:") !== -1) {
      return "Doesn't work in this part of the body (only reaches high levels in bladder urine).";
    }
    if (s.indexOf("Oral fosfomycin is lower UTI only") !== -1) {
      return "Doesn't work in this part of the body (oral fosfomycin stays in the bladder).";
    }
    if (s.indexOf("Low urinary recovery") !== -1) {
      return "Doesn't work well in urine infections (too little drug reaches the bladder).";
    }
    if (s.indexOf("Low serum and urinary concentrations") !== -1) {
      return "Doesn't work in this part of the body (levels in blood and urine are too low).";
    }
    if (s.indexOf("MERINO trial:") !== -1) {
      return "Maybe: in bloodstream ESBL infections, meropenem did better than Pip-Taz (MERINO trial).";
    }
    if (s.indexOf("Urine-only drug:") !== -1) {
      return "Bladder-only drug: pick your body site above to see if it works there.";
    }
    if (s.indexOf("Never monotherapy:") !== -1) {
      return "Never use alone: bacteria quickly grow resistant to rifampicin by itself.";
    }
    if (s.indexOf("Synergy partner only for Gram-positives") !== -1) {
      return "Needs a partner drug for Gram-positive bugs; never use alone.";
    }
    if (s.indexOf("Expected activity in reference spectrum") !== -1) {
      return "Usually kills this bug.";
    }
    if (s.indexOf("Variable or partial activity") !== -1 || s === "Variable activity") {
      return "Maybe: works against some strains, check lab results.";
    }
    if (s.indexOf("Not active against this target") !== -1 || s === "Not active") {
      return "Doesn't kill this bug.";
    }
    if (s.indexOf("Insufficient evidence") !== -1) {
      return "Not enough evidence for this bug yet.";
    }
    if (s.indexOf("AmpC switches on during treatment") !== -1) {
      return "Can turn on the bug's AmpC shield during treatment, making it fail.";
    }
    if (s.indexOf("Enterococci are intrinsically resistant") !== -1) {
      return "Enterococcus is naturally immune to cephalosporins, clindamycin and TMP-SMX.";
    }
    if (s.indexOf("Listeria has intrinsic resistance") !== -1) {
      return "Listeria is naturally immune to all cephalosporins.";
    }
    if (s.indexOf("Intrinsic L1 metallo-beta-lactamase") !== -1) {
      return "This bug breaks down all carbapenems naturally.";
    }
    s = s.replace(/must-kill targets?/g, "must-cover bugs")
         .replace(/must-kill/g, "must-cover")
         .replace(/contraindicated at site/g, "doesn't work in this part of the body")
         .replace(/no local susceptibility data/gi, "no local numbers yet")
         .replace(/local susceptibility/gi, "local success rate")
         .replace(/nephrotoxicity or pair-hazard penalty/g, "higher kidney or side-effect risk")
         .replace(/higher WHO AWaRe tier/g, "broader antibiotic tier (WHO AWaRe)");
    return s;
  }

  function clashHtml(drugIds) {
    var safety = Safety(), map = (safety && safety.MED_CLASH) || {}, items = [];
    for (var i = 0; i < drugIds.length; i++) {
      var m = safety.getMeta(drugIds[i]);
      if (map[drugIds[i]]) items.push('<li><b>' + esc(m ? m.short : drugIds[i]) + ':</b> ' + esc(map[drugIds[i]]) + '</li>');
    }
    if (!items.length) return '';
    return '<details class="bc-clash"><summary>Check the patient\'s other medicines</summary><ul>' + items.join('') + '</ul></details>';
  }
  function hazardDisplayParts(hz) {
    if (!hz) return { title: "Safety caution", body: "" };
    if (hz.title && hz.body) {
      return { title: hz.title, body: plainCopy(hz.body) };
    }
    var raw = plainCopy(hz.text || "");
    var prefixRe = /^(?:Do not combine|Don't combine these|Don't combine same family|Don't double up on anaerobes|Don't combine Gram-positive drugs|Don't combine|Kidney alarm|Safety warning|Safety note|Safety caution)\s*:\s*/i;
    while (prefixRe.test(raw)) {
      raw = raw.replace(prefixRe, "");
    }
    var title = hz.severity === "hard_exclude"
      ? "Don't combine these"
      : (hz.type === "nephrotoxicity" || /kidney/i.test(hz.text || "")) ? "Kidney alarm" : "Safety caution";
    return { title: title, body: raw };
  }

  function plainTaunt(item) {
    var code = item.reasons && item.reasons[0];
    if (code === "local_low" && item.localPct != null) {
      return "Only " + Math.round(item.localPct) + "% of local samples are killed (" + (item.n || "?") + " tested).";
    }
    if (code === "esbl") return "My ESBL shield blocks that drug.";
    if (code === "ampc") return "My AmpC shield turns on against that drug.";
    if (code === "kpc") return "My KPC shield breaks that drug down.";
    if (code === "oxa48") return "My OXA-48 shield blocks that drug.";
    if (code === "mbl") return "My NDM/MBL shield destroys it.";
    if (code === "cre") return "My carbapenemase shield stops it.";
    if (code === "mrsa") return "Methicillin? Cute. Doesn't touch me.";
    if (code === "vre") return "Vancomycin doesn't work on my VanA/VanB shield.";
    if (code === "no_wall") return "I have no cell wall for that drug to hit.";
    if (code === "site_surfactant") return "Lung fluid breaks that drug down.";
    if (code === "site_csf") return "That drug can't reach brain fluid.";
    if (code === "site_urine_only") return "That drug stays in the bladder and can't reach here.";
    if (code === "site_low_levels" || code === "site_low_urine") return "Too little drug reaches this part of the body.";
    if (code === "merino") return "Risky in blood infections (MERINO trial).";
    if (code === "local_moderate" && item.localPct != null) {
      return "Only " + Math.round(item.localPct) + "% local success (" + (item.n || "?") + " tested).";
    }
    if (code === "synergy_only") return "Needs a partner drug to break through.";
    if (code === "never_alone") return "Resistance grows fast if used alone.";
    if (code === "intrinsic") return "I'm naturally immune to that drug.";
    return item.taunt || "Not covered by your choices.";
  }

  /* ------------------------------------------------------------------ Public cross-door helpers --- */
  function addToCart(drugIdOrAgent, api) {
    validateStoredState();
    var m = Safety().getMeta(drugIdOrAgent);
    if (!m) return false;
    var idx = state.cart.indexOf(m.id);
    if (idx !== -1) {
      if (api && api.toast) api.toast(plainDrugName(m.id) + " is already in your cart");
      return true;
    }
    if (state.cart.length >= 4) {
      if (api && api.toast) api.toast("Cart holds up to 4 drugs (most infections need 1-2)");
      return false;
    }
    state.cart.push(m.id);
    state.addedDrugId = m.id;
    saveCart();
    state.door = "armoury";
    if (state.screen === "doors") state.screen = "armoury";
    state.cartBump = true;
    haptic("light");
    playSound("tick");
    if (state.cart.length === 4 && api && api.toast) {
      api.toast("Most infections need only 1-2 drugs");
    } else if (api && api.toast) {
      api.toast("Added " + plainDrugName(m.id) + " to cart");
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
    if (api && api.toast) api.toast("Added " + plainBugLabel(orgId, Engine().getTargetInfo(orgId).label) + " to Most Wanted");
    return true;
  }

  /* ------------------------------------------------------------------ Intro Carousel (Full-Screen Top-Layer Modal) --- */
  var INTRO_SLIDES = [
    {
      title: "Pick your antibiotics",
      body: "Tap antibiotics into your cart. Test one drug or combine up to four.",
      scene: "cart"
    },
    {
      title: "Watch the battle",
      body: "Sad bugs are killed by your choice. Grinning bugs escape and explain why.",
      scene: "battle"
    },
    {
      title: "Or start from the bugs",
      body: "Pick the bugs you suspect on wanted posters. A ranked team of drugs lines up for you.",
      scene: "wanted"
    }
  ];

  function renderIntroScene(kind) {
    var art = Art();
    if (kind === "cart") {
      return '<div class="bc-intro-scene bc-iscene-cart" aria-hidden="true">' +
        '<div class="bc-iscene-pair bc-parallax">' +
          '<div class="bc-iscene-w1">' + art.warrior3d("ceftriaxone", null, { size: 152, decorative: true }) + '</div>' +
          '<div class="bc-iscene-w2">' + art.warrior3d("metronidazole", null, { size: 132, decorative: true }) + '</div>' +
        '</div>' +
        '<div class="bc-iscene-tray bc-glass">' + ICONS.cart + '<span>2 drugs in cart</span></div>' +
      '</div>';
    }
    if (kind === "battle") {
      return '<div class="bc-intro-scene bc-iscene-battle" aria-hidden="true">' +
        '<div class="bc-iscene-b1 bc-parallax">' +
          art.bug3d("ecoli", "sad", { size: 140, decorative: true }) +
          '<span class="bc-iscene-tag bc-glass exp"><i class="bc-glass-ic">' + ICONS.check + '</i>Killed</span>' +
        '</div>' +
        '<div class="bc-iscene-b2 bc-parallax">' +
          art.bug3d("mrsa", "smug", { size: 140, decorative: true }) +
          '<span class="bc-iscene-bubble bc-glass"><i class="bc-glass-dot"></i>\u201CMethicillin? Cute.\u201D</span>' +
        '</div>' +
      '</div>';
    }
    return '<div class="bc-intro-scene bc-iscene-wanted" aria-hidden="true">' +
      '<div class="bc-iscene-posters bc-parallax">' +
        art.bug3d("ecoli", "idle", { size: 78, decorative: true }) +
        art.bug3d("bfrag", "idle", { size: 78, decorative: true }) +
      '</div>' +
      '<div class="bc-iscene-arrow">' + ICONS.chev + '</div>' +
      '<div class="bc-iscene-king bc-parallax">' +
        art.warrior3d("meropenem", null, { size: 164, decorative: true }) +
        '<span class="bc-iscene-tag bc-glass bc-glass-king"><i class="bc-glass-ic">' + ICONS.check + '</i>King Meropenem</span>' +
      '</div>' +
    '</div>';
  }

  function renderIntroHtml() {
    var idx = Math.max(0, Math.min(2, state.introSlide || 0));
    var isLast = idx === INTRO_SLIDES.length - 1;
    var slide = INTRO_SLIDES[idx];

    var slidesHtml = INTRO_SLIDES.map(function (s, i) {
      return '<div class="bc-intro-slide' + (i === idx ? " on" : "") + '" data-slide="' + i + '" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + ' of 3: ' + esc(s.title) + '">' +
        renderIntroScene(s.scene) +
        '<div class="bc-intro-copy">' +
          '<h1 class="bc-intro-h">' + esc(s.title) + '</h1>' +
          '<p class="bc-intro-p">' + esc(s.body) + '</p>' +
        '</div>' +
      '</div>';
    }).join("");

    var dotsHtml = INTRO_SLIDES.map(function (s, i) {
      return '<button type="button" class="bc-intro-dot' + (i === idx ? " on" : "") + '" data-bc="intro-dot" data-idx="' + i + '" aria-label="Card ' + (i + 1) + ' of 3: ' + esc(s.title) + '" aria-current="' + (i === idx ? "true" : "false") + '"><span></span></button>';
    }).join("");

    return '<div class="bc-intro">' +
      '<div class="bc-intro-top">' +
        '<span class="bc-intro-step">How it works · ' + (idx + 1) + ' of 3</span>' +
        '<button type="button" class="bc-intro-skip bc-glass" data-bc="intro-close">Skip</button>' +
      '</div>' +
      '<div class="bc-intro-track" id="bcIntroTrack" tabindex="0" role="group" aria-label="Introduction cards">' +
        slidesHtml +
      '</div>' +
      '<p class="sr-only" id="bcIntroLive" role="status" aria-live="polite">Card ' + (idx + 1) + ' of 3: ' + esc(slide.title) + '</p>' +
      '<div class="bc-intro-foot">' +
        '<div class="bc-intro-dots bc-glass" role="tablist" aria-label="Choose card">' + dotsHtml + '</div>' +
        '<button type="button" class="bc-intro-next" data-bc="' + (isLast ? "intro-close" : "intro-next") + '">' +
          '<span>' + (isLast ? "Start" : "Next") + '</span><i class="bc-intro-next-ic" aria-hidden="true">' + ICONS.chev + '</i>' +
        '</button>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ Header + Single-Row Settings Bar --- */
  function renderTopBar(ctx, showModeSwitch) {
    var safety = Safety();
    var st = Store();
    var dataOn = abgDataFlagOn();
    var storeLoaded = !!(st && st.loaded && st.loaded());
    var scopes = storeLoaded ? st.scopes() : [{ id: "india", label: "India, pooled", group: "Pooled" }];
    var siteObj = safety.getSite(ctx.site);

    var dataTxt = !dataOn
      ? "Standard rules"
      : scopeShortLabel(ctx.scope, scopes) + (ctx.useLocal ? " (local on)" : "");
    /* Owner 2026-12-13: How it works and the Site / Data row become two icon buttons on the mode row.
       A short caption shows the context only when it is not the default, so it is never hidden. */
    var nonDefault = (ctx.site && ctx.site !== "general") || (dataOn && ((ctx.scope && ctx.scope !== "india") || ctx.useLocal));
    var setLabel = "Site and data: " + plainSiteLabel(siteObj) + ", " + dataTxt;
    var icons = '<div class="bc-top-icons">' +
        '<button type="button" class="bc-icon-btn" data-bc="open-intro" aria-label="How it works" title="How it works">' + ICONS.help + '</button>' +
        '<button type="button" class="bc-icon-btn" data-bc="open-settings" data-focus="site" aria-label="' + esc(setLabel) + '" title="Site and data">' + ICONS.sliders +
          (nonDefault ? '<span class="bc-icon-dot" aria-hidden="true"></span>' : '') + '</button>' +
      '</div>';

    var h = '<div class="bc-top-bar">';
    if (showModeSwitch) {
      h += '<div class="bc-top-row">' +
        '<div class="bc-seg" role="tablist" aria-label="BugCompass mode">' +
          '<button type="button" class="bc-seg-btn' + (state.door === "armoury" ? " on" : "") + '" role="tab" aria-selected="' + (state.door === "armoury") + '" data-bc="door" data-v="armoury">Armoury' + (state.cart.length ? ' <span class="bc-cnt">' + state.cart.length + '</span>' : '') + '</button>' +
          '<button type="button" class="bc-seg-btn' + (state.door === "wanted" ? " on" : "") + '" role="tab" aria-selected="' + (state.door === "wanted") + '" data-bc="door" data-v="wanted">Most Wanted' + (state.wanted.length ? ' <span class="bc-cnt">' + state.wanted.length + '</span>' : '') + '</button>' +
        '</div>' + icons +
      '</div>';
    } else {
      h += '<div class="bc-top-row bc-top-row-doors">' +
        '<span class="bc-brand-sub">Two ways to check antibiotic cover</span>' + icons +
      '</div>';
    }
    if (nonDefault) {
      h += '<button type="button" class="bc-ctx-line" data-bc="open-settings" data-focus="site">Site: ' + esc(siteShortLabel(siteObj)) + ' · Data: ' + esc(dataTxt) + '</button>';
    }
    h += '</div>';
    return h;
  }

  /* ------------------------------------------------------------------ Door Choice Screen --- */
  function renderDoors(ctx) {
    var art = Art();
    return '<div class="bc-doors">' +
      '<div class="bc-doors-head">' +
        '<h2 class="bc-doors-q">Where would you like to start?</h2>' +
        '<p class="bc-doors-sub">Pick a door below. You can switch any time.</p>' +
      '</div>' +
      '<div class="bc-door-grid">' +
        '<button type="button" class="bc-door-card" data-bc="door" data-v="armoury">' +
          '<div class="bc-door-art">' +
            art.warrior3d("ceftriaxone", null, { size: 72, decorative: true, breathe: true, phase: 0 }) +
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
            art.bug3d("mrsa", "idle", { size: 72, decorative: true, breathe: true, phase: 2 }) +
          '</div>' +
          '<div class="bc-door-body">' +
            '<div class="bc-door-top">' +
              '<span class="bc-door-kicker">Most Wanted</span>' +
              (state.wanted.length ? '<span class="bc-door-pill">' + state.wanted.length + ' picked</span>' : '') +
            '</div>' +
            '<div class="bc-door-title">Find drugs for a bug</div>' +
            '<div class="bc-door-desc">Pick the bugs you suspect, get a ranked list of antibiotics</div>' +
          '</div>' +
        '</button>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ Settings Top-Layer Sheet --- */
  function renderScopeListInner(ctx) {
    var st = Store();
    var dataOn = abgDataFlagOn();
    var storeLoaded = !!(st && st.loaded && st.loaded());
    var scopes = storeLoaded ? st.scopes() : [{ id: "india", label: "India, pooled", group: "Pooled" }];
    var sq = (state.scopeSearch || "").trim().toLowerCase();

    var groups = {}, order = [];
    scopes.forEach(function (s) {
      if (sq && s.label.toLowerCase().indexOf(sq) === -1 && (s.group || "").toLowerCase().indexOf(sq) === -1) return;
      var g = s.group || "References";
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(s);
    });

    if (!order.length) {
      return '<div class="bc-set-group"><div class="bc-scope-empty">No data references match "' + esc(state.scopeSearch) + '".</div></div>';
    }
    return order.map(function (g) {
      return '<div class="bc-scope-grp">' +
        '<div class="bc-scope-grp-h">' + esc(g) + '</div>' +
        '<div class="bc-set-group">' +
          groups[g].map(function (s) {
            var sel = s.id === ctx.scope;
            return '<button type="button" class="bc-set-row bc-scope-item' + (sel ? " on" : "") + '" role="radio" aria-checked="' + (sel ? "true" : "false") + '" data-bc="pick-scope" data-scope="' + esc(s.id) + '"' + (!dataOn ? " disabled" : "") + '>' +
              '<span class="bc-scope-lbl">' + esc(s.label) + '</span>' +
              '<span class="bc-row-chk" aria-hidden="true">' + ICONS.check + '</span>' +
            '</button>';
          }).join("") +
        '</div>' +
      '</div>';
    }).join("");
  }

  function renderSettingsSiteAndToggleHtml(ctx) {
    var safety = Safety();
    var dataOn = abgDataFlagOn();

    var siteHtml = safety.SITES.map(function (s) {
      var active = s.id === ctx.site;
      var copy = siteRowCopy(s);
      return '<button type="button" class="bc-set-row bc-site-opt' + (active ? " on" : "") + '" role="radio" aria-checked="' + (active ? "true" : "false") + '" data-bc="pick-site" data-site="' + esc(s.id) + '">' +
        '<span class="bc-site-copy">' +
          '<span class="bc-site-title">' + esc(copy.title) + '</span>' +
          (copy.sub ? '<span class="bc-site-sub">' + esc(copy.sub) + '</span>' : '') +
        '</span>' +
        '<span class="bc-site-trail">' +
          (s.highRisk ? '<span class="bc-site-hr"><span class="bc-site-hr-dot" aria-hidden="true"></span>High risk</span>' : '') +
          '<span class="bc-row-chk" aria-hidden="true">' + ICONS.check + '</span>' +
        '</span>' +
      '</button>';
    }).join("");

    var localNote = localNoteText(ctx, dataOn);

    return '<div class="bc-sheet-sec" id="bcSettingsSiteSec">' +
      '<h4 class="bc-set-hdr" id="bcSettingsSiteLbl">Where is the infection?</h4>' +
      '<div class="bc-set-group bc-site-list" role="radiogroup" aria-labelledby="bcSettingsSiteLbl">' + siteHtml + '</div>' +
    '</div>' +
    '<div class="bc-sheet-sec" id="bcSettingsLocalSec">' +
      '<h4 class="bc-set-hdr" id="bcSettingsLocalLbl">Local hospital lab numbers</h4>' +
      '<div class="bc-set-group">' +
        '<button type="button" class="bc-set-row bc-switch bc-switch-row' + (ctx.useLocal && dataOn ? " on" : "") + '" role="switch" aria-checked="' + (ctx.useLocal && dataOn ? "true" : "false") + '" aria-describedby="bcLocalFoot" data-bc="toggle-local"' + (!dataOn ? " disabled" : "") + '>' +
          '<span class="bc-switch-txt">Use local resistance</span>' +
          '<span class="bc-switch-track" aria-hidden="true"><span class="bc-switch-thumb"></span></span>' +
        '</button>' +
      '</div>' +
      '<p class="bc-set-foot" id="bcLocalFoot">' + esc(localNote) + '</p>' +
    '</div>';
  }

  function renderSettingsHtml(ctx) {
    var sq = (state.scopeSearch || "").trim();

    return '<div class="bc-sheet-chrome">' +
        '<div class="bc-sheet-grab-hit" data-bc-drag="settings"><div class="bc-sheet-grab"></div></div>' +
        '<div class="bc-sheet-head" data-bc-drag="settings">' +
          '<div class="bc-sheet-titles">' +
            '<h1 class="bc-sheet-title" id="bcSettingsTitle" tabindex="-1">Site &amp; resistance data</h1>' +
            '<div class="bc-sheet-sub">Pick the body site and local hospital numbers</div>' +
          '</div>' +
          '<button type="button" class="bc-sheet-close" data-bc="close-settings" aria-label="Close settings">' + ICONS.close + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="bc-sheet-body bc-settings-sheet">' +
        '<div class="bc-settings-top" id="bcSettingsTopWrap">' + renderSettingsSiteAndToggleHtml(ctx) + '</div>' +
        '<div class="bc-sheet-sec" id="bcSettingsScopeSec">' +
          '<h4 class="bc-set-hdr" id="bcSettingsScopeLbl">Pick a hospital or region</h4>' +
          '<div class="bc-search-wrap bc-scope-search">' +
            '<span class="bc-search-ic">' + ICONS.search + '</span>' +
            '<input type="search" id="bcScopeSearch" class="bc-search-in" placeholder="Filter India pooled, region, or hospital" value="' + esc(state.scopeSearch) + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Filter data references" />' +
            '<button type="button" id="bcScopeSearchClr" class="bc-search-clr" data-bc="clear-scope-search" aria-label="Clear filter"' + (sq ? '' : ' hidden') + '>' + ICONS.close + '</button>' +
          '</div>' +
          '<div class="bc-scope-list" id="bcScopeList" role="radiogroup" aria-labelledby="bcSettingsScopeLbl">' + renderScopeListInner(ctx) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="bc-sheet-foot">' +
        '<button type="button" class="bc-btn-pri" data-bc="close-settings">Done</button>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ Helpers --- */
  function awareBadgeHtml(drugId) {
    var aw = Safety().getAware(drugId);
    if (!aw) return "";
    var lbl = Safety().awareLabel(aw);
    return '<span class="bc-aw bc-aw-' + aw + '" title="WHO AWaRe tier: ' + esc(lbl) + '">' + esc(lbl) + '</span>';
  }

  function drugMatchesQuery(row, meta, titleObj, q) {
    if (!q) return true;
    var ql = q.toLowerCase();
    if (row.agent.toLowerCase().indexOf(ql) !== -1) return true;
    if (row.cls.toLowerCase().indexOf(ql) !== -1) return true;
    if (meta.short.toLowerCase().indexOf(ql) !== -1) return true;
    if (meta.id.toLowerCase().indexOf(ql) !== -1) return true;
    if (titleObj && titleObj.word && (titleObj.word + " " + meta.short).toLowerCase().indexOf(ql) !== -1) return true;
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
    if (counts.site) parts.push(counts.site + " blocked here");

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
  function renderArmouryResults(ctx) {
    var data = abgData();
    var rows = data.COVERAGE || [];
    var cols = data.COLS || [];
    var safety = Safety();
    var eng = Engine();
    var art = Art();
    var q = (state.search || "").trim();

    var cardsHtml = "";
    var lastCls = null;
    var matchCount = 0;

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var meta = safety.getMeta(row.agent);
      if (!meta) continue;
      var tObj = eng.titleFor(meta.id);
      if (!drugMatchesQuery(row, meta, tObj, q)) continue;
      matchCount++;
      if (row.cls !== lastCls) {
        if (lastCls !== null) cardsHtml += '</div>';
        cardsHtml += '<div class="bc-cls-head">' + esc(row.cls) + '</div><div class="bc-drug-grid">';
        lastCls = row.cls;
      }
      var inCart = state.cart.indexOf(meta.id) !== -1;
      var counts = computeDrugSpectrumCounts(meta.id, cols, ctx);
      var titledName = tObj.word + " " + meta.short;
      cardsHtml += '<div class="bc-drug-card' + (inCart ? " in" : "") + '" data-bc-longpress="' + esc(row.agent) + '">' +
        '<button type="button" class="bc-drug-main" data-bc="toggle-cart" data-drug="' + esc(meta.id) + '" aria-pressed="' + (inCart ? "true" : "false") + '" aria-label="' + esc(titledName + (inCart ? ", in cart, tap to remove" : ", tap to add to cart")) + '">' +
          /* Owner 2026-12-13: bigger warrior with its rank on a plate underneath; the name stays the drug. */
          '<span class="bc-drug-art">' + art.warrior3d(meta.id, tObj, { size: 88, lazy: matchCount > 8, decorative: true, breathe: matchCount <= 24, phase: matchCount % 6 }) +
            '<span class="bc-rank bc-rank-' + (/^(Emperor|King)$/.test(tObj.rank) ? "gold" : (/^(Prince|Duke)$/.test(tObj.rank) ? "silver" : "bronze")) + '">' + esc(tObj.word) + '</span>' +
          '</span>' +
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
        '<p>Try a drug name (like meropenem) or a lab code (like MEM, CRO, TZP).</p>' +
        '<button type="button" class="bc-btn" data-bc="clear-search">Clear search</button>' +
      '</div>';
    }
    return cardsHtml;
  }

  function renderArmoury(ctx) {
    var cols = abgData().COLS || [];
    var q = (state.search || "").trim();

    return '<div class="bc-armoury">' +
      '<div class="bc-search-wrap">' +
        '<span class="bc-search-ic">' + ICONS.search + '</span>' +
        '<input type="search" id="bcSearch" class="bc-search-in" placeholder="Search by drug name or lab code (MEM, CRO)" value="' + esc(state.search) + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Search antibiotics or lab codes" />' +
        '<button type="button" id="bcSearchClr" class="bc-search-clr" data-bc="clear-search" aria-label="Clear search"' + (q ? '' : ' hidden') + '>' + ICONS.close + '</button>' +
      '</div>' +
      '<div class="bc-spec-legend">' +
        '<span>Tap a drug to test it. Out of ' + (cols.length || 23) + ' common bugs:</span>' +
        '<span class="bc-leg-item"><i class="bc-leg-dot exp"></i>Kills</span>' +
        '<span class="bc-leg-item"><i class="bc-leg-dot var"></i>Maybe</span>' +
      '</div>' +
      '<div id="bcArmouryResults" class="bc-armoury-results">' + renderArmouryResults(ctx) + '</div>' +
    '</div>';
  }

  function renderCartBar(ctx) {
    var eng = Engine();
    var art = Art();
    var count = state.cart.length;
    if (!count) return "";
    var b = eng.battle(state.cart, null, extend(ctx, { skipFinishThem: true }));
    var surv = b.counts.survivors;
    var avatars = state.cart.map(function (id) {
      var tObj = eng.titleFor(id);
      var bumpCls = (state.cartBump && state.addedDrugId === id) ? " bc-av-bump" : "";
      return '<span class="bc-cart-av' + bumpCls + '" data-drug-av="' + esc(id) + '">' + art.warrior3d(id, tObj, { size: 34, decorative: true, noShadow: true }) + '</span>';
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
  function buildPlainBattleSummary(b, drugIds) {
    var sMeta = Safety();
    var plural = drugIds.length > 1;
    var drugNames = drugIds.length > 2 ? ("Your " + drugIds.length + " drugs") : drugIds.map(function (d) { var m = sMeta.getMeta(d); return m ? m.short : d; }).join(" + ");
    var vCover = plural ? " cover all " : " covers all ", vKill = plural ? " kill " : " kills ", vMiss = plural ? " miss " : " misses ";
    var surv = b.lanes.survivors;
    var shielded = b.lanes.shielded;
    var wounded = b.lanes.wounded;

    if (surv.length === 0 && shielded.length === 0 && wounded.length === 0 && b.lanes.fog.length === 0) {
      return drugNames + vCover + b.counts.total + " bugs in this body site.";
    }
    if (surv.length === 0 && shielded.length > 0) {
      return drugNames + vKill + b.counts.defeated + " of " + b.counts.total + ", and " + shielded.length + (shielded.length === 1 ? " bug is blocked here." : " bugs are blocked here.");
    }
    if (surv.length === 0) {
      return drugNames + vKill + b.counts.defeated + " of " + b.counts.total + " (" + wounded.length + " maybe, depending on lab or local numbers).";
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
    return drugNames + vMiss + listTxt + ".";
  }

  /* ------------------------------------------------------------------ Battle + Table View --- */
  function renderBattleScreen(ctx, drugIds, targetSpec, isPreview, embeddedPane) {
    var safety = Safety();
    var eng = Engine();
    var art = Art();
    var b = eng.battle(drugIds, targetSpec, ctx);
    var siteObj = safety.getSite(ctx.site);

    var h = '<div class="bc-battle' + (embeddedPane ? " bc-pane-battle" : "") + (drugIds.length ? " bc-has-cart" : "") + '">';

    var viewBtnHtml = "";
    if (drugIds.length) {
      var nextView = state.view === "battle" ? "table" : "battle";
      viewBtnHtml = '<button type="button" class="bc-view-toggle bc-icon-btn" title="' + (nextView === "table" ? "Table view" : "Battle view") + '" data-bc="set-view" data-v="' + nextView + '" aria-label="Switch to ' + (nextView === "table" ? "table view" : "battle view") + '">' +
        ICONS[nextView === "table" ? "table" : "battle"] +
      '</button>';
    }

    if (!embeddedPane) {
      var backAct = isPreview ? "back-army" : "back-armoury";
      var backLbl = isPreview ? "Back to Army" : "Back to Armoury";
      /* Owner 2026-12-13: Report and Clear move up next to the view icon; the cart card ends with Start war. */
      var toolsHtml = (drugIds.length
          ? '<button type="button" class="bc-icon-btn" data-bc="share-report" aria-label="Report" title="Report">' + ICONS.share + '</button>' +
            (!isPreview ? '<button type="button" class="bc-icon-btn" data-bc="clear-cart" aria-label="Clear cart" title="Clear cart">' + ICONS.trash + '</button>' : '')
          : '') + viewBtnHtml;
      h += '<div class="bc-subbar">' +
        '<button type="button" class="bc-link-btn" data-bc="' + backAct + '">&lsaquo; ' + backLbl + '</button>' +
        '<div class="bc-top-icons">' + toolsHtml + '</div>' +
      '</div>';
    } else {
      h += '<div class="bc-subbar">' +
        '<span class="bc-pane-title">Live Battle</span>' +
        viewBtnHtml +
      '</div>';
    }

    if (!drugIds.length) {
      if (state.undoBanner) {
        h += '<div class="bc-undo-toast" role="status" aria-live="polite">' +
          '<span class="bc-undo-txt">' + esc(state.undoBanner.message) + '</span>' +
          '<button type="button" class="bc-undo-btn" data-bc="undo-extras">Undo</button>' +
        '</div>';
      }
      h += '<div class="bc-empty">' +
        '<b>Pick a drug to test coverage</b>' +
        '<p>Tap any antibiotic in the Armoury to add it to your cart and watch which bugs it covers.</p>' +
      '</div>' +
      '<p class="bc-safety">' + esc(SAFETY_FOOTER) + '</p></div>';
      return h;
    }

    /* Tidy cart list inside card + compact action footer */
    h += '<div class="bc-warriors-strip">' +
      '<ul class="bc-cart-rows" aria-label="Selected antibiotics">';
    for (var wi = 0; wi < drugIds.length; wi++) {
      var m = safety.getMeta(drugIds[wi]);
      if (!m) continue;
      var agent = safety.getAgent(m.id);
      var titled = plainDrugName(m.id);
      h += '<li class="bc-cart-row">' +
        '<button type="button" class="bc-cart-row-btn" data-bc="open-drug" data-agent="' + esc(agent) + '">' +
          '<span class="bc-cart-row-art">' + art.warrior3d(m.id, null, { size: 40, decorative: true, noShadow: true }) + '</span>' +
          '<span class="bc-cart-row-name">' + esc(titled) + '</span>' +
          awareBadgeHtml(m.id) +
        '</button>' +
        (!isPreview ? '<button type="button" class="bc-cart-row-rm" data-bc="remove-cart" data-drug="' + esc(m.id) + '" aria-label="Remove ' + esc(titled) + '">' + ICONS.close + '</button>' : '') +
      '</li>';
    }
    var canStartWar = !isPreview && drugIds.length >= 1 && drugIds.length <= 4 && root.BC_RX && root.BC_RX.on && root.BC_RX.on();
    h += '</ul>' +
      (canStartWar
        ? '<div class="bc-startwar-wrap"><div class="bc-swipe-stage">' +
          '<span class="bc-swipe-ring" aria-hidden="true"></span><span class="bc-swipe-ring r2" aria-hidden="true"></span>' +
          '<button type="button" class="bc-swipe" data-bc="start-war" data-no-swipe data-no-vt aria-label="Start war: doses, cost and add to patient. Swipe right, or double tap.">' +
            '<span class="bc-swipe-trail" aria-hidden="true"></span><span class="bc-swipe-warbg" aria-hidden="true"></span><span class="bc-swipe-shine" aria-hidden="true"></span>' +
            '<span class="bc-swipe-idle" aria-hidden="true"><span class="bc-swipe-tx"><b>Start war</b><small>Doses, cost and add to patient</small></span>' +
              '<span class="bc-swipe-chev">' + SW_CHEV + SW_CHEV + SW_CHEV + '</span></span>' +
            '<span class="bc-swipe-thumb" aria-hidden="true">' + ICONS.swords + '</span>' +
            '<span class="bc-swipe-war" aria-hidden="true"><i><span class="bc-swipe-flash"></span>' + ICONS.swords + '</i><b>WAR</b></span>' +
          '</button></div></div>'
        : '') +
      (isPreview ? '<div class="bc-battle-acts is-preview"><button type="button" class="bc-btn-pri bc-btn-sm" data-bc="preview-add-cart">Add to cart</button></div>' : '') +
    '</div>';

    if (state.undoBanner) {
      h += '<div class="bc-undo-toast" role="status" aria-live="polite">' +
        '<span class="bc-undo-txt">' + esc(state.undoBanner.message) + '</span>' +
        '<button type="button" class="bc-undo-btn" data-bc="undo-extras">Undo</button>' +
      '</div>';
    }

    var battleClash = clashHtml(drugIds);
    /* Grouped, calm hazard banners (hard_exclude red, caution/kidney amber; max 2 visible) */
    if (b.hazards.length) {
      var sortedHaz = b.hazards.slice().sort(function (a, c) {
        var sa = a.severity === "hard_exclude" ? 0 : 1;
        var sc = c.severity === "hard_exclude" ? 0 : 1;
        return sa - sc;
      });
      var showAllHaz = !!state.hazardsExpanded || sortedHaz.length <= 2;
      var visibleHaz = showAllHaz ? sortedHaz : sortedHaz.slice(0, 2);
      var hiddenHazCount = sortedHaz.length - visibleHaz.length;

      for (var hi = 0; hi < visibleHaz.length; hi++) {
        var hz = visibleHaz[hi];
        var hParts = hazardDisplayParts(hz);
        var isHard = hz.severity === "hard_exclude";
        var canRemExtras = isHard && !isPreview && hz.drugs && hz.drugs.length > 1;
        var keepId = canRemExtras ? hz.drugs[0] : "";
        var remIds = canRemExtras ? hz.drugs.slice(1) : [];
        h += '<div class="bc-banner ' + (isHard ? "bc-banner-danger" : "bc-banner-warn") + '" role="alert">' +
          '<span class="bc-banner-ic">' + ICONS.warn + '</span>' +
          '<div class="bc-banner-content">' +
            '<div class="bc-banner-title">' + esc(hParts.title) + '</div>' +
            '<div class="bc-banner-body">' + esc(hParts.body) + '</div>' +
            (canRemExtras
              ? '<div class="bc-banner-acts">' +
                  '<button type="button" class="bc-banner-act" data-bc="remove-hazard-extras" data-keep="' + esc(keepId) + '" data-remove="' + esc(remIds.join(",")) + '">Remove extras</button>' +
                '</div>'
              : '') +
          '</div>' +
        '</div>';
      }
      if (sortedHaz.length > 2) {
        h += '<button type="button" class="bc-banner-more" data-bc="toggle-hazards" aria-expanded="' + (state.hazardsExpanded ? "true" : "false") + '">' +
          (state.hazardsExpanded
            ? 'Show fewer warnings'
            : '+' + hiddenHazCount + ' more warning' + (hiddenHazCount === 1 ? '' : 's')) +
        '</button>';
      }
    }
    h += battleClash;

    /* High-risk site safety callout */
    if (siteObj && siteObj.highRisk) {
      h += '<div class="bc-banner bc-banner-warn">' +
        '<span class="bc-banner-ic">' + ICONS.info + '</span>' +
        '<div class="bc-banner-content">' +
          '<div class="bc-banner-title">High-risk infection (' + esc(plainSiteLabel(siteObj)) + ')</div>' +
          '<div class="bc-banner-body">Check the full treatment guide and discuss with infectious diseases or microbiology.</div>' +
        '</div>' +
      '</div>';
    }

    /* Synergy banner */
    if (b.synergies.length) {
      for (var si = 0; si < b.synergies.length; si++) {
        h += '<div class="bc-banner bc-banner-syn">' +
          '<span class="bc-banner-ic">' + ICONS.check + '</span>' +
          '<div class="bc-banner-content">' +
            '<div class="bc-banner-title">Stronger together (synergy)</div>' +
            '<div class="bc-banner-body">' + esc(plainCopy(b.synergies[si].reason)) + '</div>' +
          '</div>' +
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

    var plainSentence = buildPlainBattleSummary(b, drugIds);
    var shownDrugs = drugIds.slice(0, 4);
    var heroSize = shownDrugs.length >= 4 ? 74 : shownDrugs.length === 3 ? 80 : shownDrugs.length === 2 ? 88 : 96;
    var warCls = "bc-arena-warriors" + (shownDrugs.length > 2 ? " overlap" : (shownDrugs.length > 1 ? " pair" : ""));

    var h = '<div class="' + arenaCls + '" data-bc="skip-anim" data-anim-key="' + esc(animKey) + '">' +
      '<div class="bc-hero-card">' +
        '<div class="bc-hero-top">' +
          '<div class="' + warCls + '">' +
            shownDrugs.map(function (id, idx) {
              return '<span class="bc-arena-w" style="--stagger:' + (idx * 70) + 'ms">' + art.warrior3d(id, null, { size: heroSize, decorative: true, breathe: !shouldAnim }) + '</span>';
            }).join("") +
          '</div>' +
          '<div class="bc-hero-score">' +
            '<div class="bc-hero-headline">' +
              'Kills <span class="bc-hero-num" data-target-num="' + b.counts.defeated + '">' + (shouldAnim ? 0 : b.counts.defeated) + '</span> of ' + b.counts.total + ' bugs' +
            '</div>' +
            '<p class="bc-hero-sentence">' + esc(plainSentence) + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="bc-meter" aria-hidden="true">' +
          '<div class="bc-meter-fill">' +
            (pctExp > 0 ? '<span class="bc-m-seg exp" style="width:' + pctExp.toFixed(2) + '%"></span>' : '') +
            (pctVar > 0 ? '<span class="bc-m-seg var" style="width:' + pctVar.toFixed(2) + '%"></span>' : '') +
            (pctSite > 0 ? '<span class="bc-m-seg site" style="width:' + pctSite.toFixed(2) + '%"></span>' : '') +
            (pctNo > 0 ? '<span class="bc-m-seg no" style="width:' + pctNo.toFixed(2) + '%"></span>' : '') +
            (pctUnk > 0 ? '<span class="bc-m-seg unk" style="width:' + pctUnk.toFixed(2) + '%"></span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="bc-arena-counts">' +
          '<span class="bc-stat-pill exp">' + ICONS.check + ' ' + b.counts.defeated + ' killed</span>' +
          '<span class="bc-stat-pill var">' + ICONS.half + ' ' + b.counts.wounded + ' maybe</span>' +
          (b.counts.shielded ? '<span class="bc-stat-pill site">' + ICONS.shield + ' ' + b.counts.shielded + ' blocked here</span>' : '') +
          '<span class="bc-stat-pill no">' + ICONS.cross + ' ' + b.counts.survivors + ' escaped</span>' +
          (b.counts.fog ? '<span class="bc-stat-pill unk">' + ICONS.fog + ' ' + b.counts.fog + ' no data</span>' : '') +
        '</div>' +
        (shouldAnim ? '<div class="bc-skip-hint">Tap to skip animation</div>' : '') +
      '</div>' +
    '</div>';

    if (b.counts.survivors === 0 && b.counts.wounded === 0 && b.counts.shielded === 0 && b.counts.fog === 0) {
      h += '<div class="bc-banner bc-banner-ok">' +
        '<span class="bc-banner-ic">' + ICONS.check + '</span>' +
        '<div class="bc-banner-content">' +
          '<div class="bc-banner-title">All selected bugs covered</div>' +
          '<div class="bc-banner-body">Covers ' + b.counts.defeated + ' of ' + b.counts.total + ' for ' + esc(plainSiteLabel(safety.getSite(b.site))) + '.</div>' +
        '</div>' +
      '</div>';
    }

    var laneDefs = [
      { key: "survivors", title: "Escaped (not covered)", items: b.lanes.survivors, cls: "no" },
      { key: "wounded", title: "Maybe (depends on lab or local numbers)", items: b.lanes.wounded, cls: "var" },
      { key: "shielded", title: "Doesn't work in this part of the body", items: b.lanes.shielded, cls: "site" },
      { key: "defeated", title: "Killed (covered)", items: b.lanes.defeated, cls: "exp" },
      { key: "fog", title: "Not enough data yet", items: b.lanes.fog, cls: "unk" }
    ];

    var drugsParam = drugIds.join(",");
    var animBudgetLeft = 18;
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
          var bugLabel = plainBugLabel(item.targetId, item.label);
          var tauntMsg = plainTaunt(item);
          var a11yName = bugLabel + ", " + stMeta.table.toLowerCase();
          var localTxt = item.localPct != null ? ("Local lab: " + Math.round(item.localPct) + "% treatable (" + (item.n || "?") + " samples)") : "";
          var killerNames = [];
          if (item.status === "expected") {
            for (var pi = 0; pi < item.perDrug.length; pi++) {
              if (item.perDrug[pi].status === "expected") {
                killerNames.push(plainDrugName(item.perDrug[pi].drugId));
              }
            }
          }
          var useAnim = animBudgetLeft > 0;
          if (useAnim) animBudgetLeft--;
          var cardCls = "bc-bug-card bc-st-" + stMeta.cls + (item.status === "not_expected" ? " bc-survivor" : "") + (useAnim ? " bc-cap-anim" : "");
          h += '<li class="' + cardCls + '" style="--stagger:' + (Math.min(bi, 8) * 45) + 'ms">' +
            '<div class="bc-bug-art">' + art.bug3d(item.targetId, item.mood, { size: 64, lazy: bi > 4, alt: a11yName }) + '</div>' +
            '<div class="bc-bug-body">' +
              '<div class="bc-bug-top">' +
                '<span class="bc-bug-name">' + esc(bugLabel) + '</span>' +
                (item.unrefined ? '<span class="bc-q-badge" title="We don\'t know which kind yet, so we assume the toughest one">?</span>' : '') +
                '<span class="bc-state-chip ' + stMeta.cls + '">' + ICONS[stMeta.icon] + ' ' + esc(stMeta.table) + '</span>' +
              '</div>' +
              (item.status === "not_expected"
                ? '<div class="bc-taunt">' + esc(tauntMsg) + '</div>'
                : '<div class="bc-bug-reason">' +
                    (item.status === "expected" && killerNames.length ? "Covered by " + esc(killerNames.join(", ")) : esc(plainCopy(item.reasonTexts[0] || item.taunt))) +
                  '</div>') +
              (localTxt ? '<div class="bc-local-meta">' + esc(localTxt) + (item.localWarning ? ' · ' + esc(plainCopy(item.localWarning)) : '') + '</div>' : (item.localWarning ? '<div class="bc-local-meta">' + esc(plainCopy(item.localWarning)) + '</div>' : '')) +
            '</div>' +
            '<button type="button" class="bc-why-btn" data-bc="explain" data-target="' + esc(item.targetId) + '" data-drugs="' + esc(drugsParam) + '" aria-label="Why ' + esc(bugLabel) + ' is ' + esc(stMeta.table) + '">Why?</button>' +
          '</li>';
        }
        h += '</ul>';
      }
      h += '</section>';
    }

    if (!isPreview && b.lanes.survivors.length > 0) {
      if (b.finishThem && b.finishThem.suggestions && b.finishThem.suggestions.length) {
        h += '<div class="bc-finish-box">' +
          '<div class="bc-finish-h">Finish them (cover the remaining bugs)</div>' +
          '<div class="bc-finish-list">' +
          b.finishThem.suggestions.map(function (sg) {
            return finishButtonHtml(sg, drugIds);
          }).join("") +
          '</div>' +
        '</div>';
      }
      h += '<div class="bc-handoff-row">' +
        '<button type="button" class="bc-btn-pri bc-handoff-btn" data-bc="handoff-wanted" data-survivors="' + esc(b.lanes.survivors.map(function (s) { return s.targetId; }).join(",")) + '">' +
          'Find drugs for these ' + b.lanes.survivors.length + ' escaped bug' + (b.lanes.survivors.length === 1 ? "" : "s") +
        '</button>' +
      '</div>';
    }

    return h;
  }

  function formatFinishSuggestion(sg) {
    var safety = Safety();
    var addIds = (sg.addDrugs && sg.addDrugs.length) ? sg.addDrugs : [sg.addDrug];
    var addTitle = addIds.map(plainDrugName).join(" + ");
    var awSeen = {}, awParts = [];
    addIds.forEach(function (id) {
      var lbl = safety.awareLabel(safety.getAware(id));
      if (lbl && !awSeen[lbl]) { awSeen[lbl] = 1; awParts.push(lbl); }
    });
    var aw = awParts.length ? " (" + awParts.join(" + ") + ")" : "";
    var coverTxt = (sg.totalSurvivors === 1 && sg.killedCount === 1)
      ? " — covers this bug"
      : " to cover " + sg.killedCount + " of " + sg.totalSurvivors + " escaped bug" + (sg.totalSurvivors === 1 ? "" : "s");
    if (sg.mode === "swap" && sg.removeDrug) {
      return "Swap " + plainDrugName(sg.removeDrug) + " for " + addTitle + aw + coverTxt;
    }
    return "Add " + addTitle + aw + coverTxt;
  }

  function finishButtonHtml(sg, baseIds) {
    var addIds = (sg.addDrugs && sg.addDrugs.length) ? sg.addDrugs : [sg.addDrug];
    return '<button type="button" class="bc-finish-btn" data-bc="apply-finish" data-mode="' + esc(sg.mode) +
      '" data-add="' + esc(addIds.join(",")) + '" data-rem="' + esc(sg.removeDrug || "") +
      '" data-base="' + esc((baseIds || []).join(",")) + '">' +
      '<span>' + esc(formatFinishSuggestion(sg)) + '</span>' +
      '<span class="bc-finish-go">Apply</span>' +
    '</button>';
  }

  function renderBattleTable(b) {
    var drugs = b.drugIds;
    var drugsParam = drugs.join(",");
    var h = '<div class="bc-tbl-wrap"><table class="bc-tbl"><thead><tr>' +
      '<th class="bc-tbl-org">Bug</th>' +
      drugs.map(function (id) {
        return '<th>' + esc(plainDrugName(id)) + '</th>';
      }).join("") +
      '<th>Combined</th><th>Local % treatable</th></tr></thead><tbody>';

    for (var i = 0; i < b.results.length; i++) {
      var r = b.results[i];
      var um = STATUS_META[r.status] || STATUS_META.not_expected;
      var localTxt = r.localPct != null ? (Math.round(r.localPct) + "% (" + (r.n || "?") + " tests)") : "No local data";
      var bugLabel = plainBugLabel(r.targetId, r.label);
      h += '<tr>' +
        '<td class="bc-tbl-org"><button type="button" class="bc-tbl-org-btn" data-bc="explain" data-target="' + esc(r.targetId) + '" data-drugs="' + esc(drugsParam) + '">' +
          esc(bugLabel) + (r.unrefined ? ' <span class="bc-q-badge">?</span>' : '') +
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

  /* Most Wanted search (owner note on the iPad, 2027-01-01): other names a doctor may type for each bug. Names only. */
  var BUG_ALIAS = {
    mrsa: "staphylococcus aureus staph methicillin resistant gram positive cocci", mssa: "staphylococcus aureus staph methicillin susceptible sensitive gram positive cocci",
    strep: "streptococcus pneumoniae pneumococcus pyogenes group a group b viridans", efaecalis: "enterococcus faecalis", efaecium: "enterococcus faecium vre vse vancomycin resistant",
    listeria: "listeria monocytogenes", ecoli: "escherichia coli", kleb: "klebsiella pneumoniae oxytoca", pmir: "proteus mirabilis",
    escappm: "ampc enterobacter citrobacter serratia morganella providencia escappm", esbl: "extended spectrum beta lactamase", cre: "carbapenem resistant enterobacterales kpc oxa 48 ndm mbl vim metallo",
    pseud: "pseudomonas aeruginosa", acineto: "acinetobacter baumannii", steno: "stenotrophomonas maltophilia", hflu: "haemophilus influenzae", morax: "moraxella catarrhalis",
    ngon: "neisseria gonorrhoeae gonococcus gonorrhoea", nmen: "neisseria meningitidis meningococcus", bfrag: "bacteroides fragilis anaerobe", oralana: "oral anaerobes peptostreptococcus fusobacterium prevotella",
    atyp: "mycoplasma chlamydia chlamydophila atypical", legio: "legionella pneumophila atypical"
  };
  function searchNorm(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/^ | $/g, ""); }
  function bugMatches(q, col, label) {
    q = searchNorm(q);
    if (!q) return true;
    var hay = " " + searchNorm([col.label, label, BUG_ALIAS[col.id] || ""].join(" "));
    return q.split(" ").every(function (w) { return hay.indexOf(" " + w) !== -1; });
  }
  /* Filters the posters in place, so the field keeps its focus and the keyboard stays up. */
  function applyWantedFilter(doc) {
    var box = doc && doc.querySelector(".bc-wanted"); if (!box) return;
    var total = 0;
    [].forEach.call(box.querySelectorAll(".bc-poster-grid"), function (g) {
      var n = 0;
      [].forEach.call(g.children, function (p) { var ok = bugMatches(state.wantedSearch, { id: p.getAttribute("data-col"), label: p.getAttribute("data-lab") }, p.textContent); p.hidden = !ok; if (ok) n++; });
      g.hidden = !n; if (g.previousElementSibling) g.previousElementSibling.hidden = !n;
      total += n;
    });
    var e = box.querySelector(".bc-wanted-none"); if (e) e.hidden = !!total;
    var c = box.querySelector("#bcWantedClr"); if (c) c.hidden = !String(state.wantedSearch || "").trim();
  }
  function renderWanted(ctx) {
    var data = abgData();
    var groups = data.GROUPS || [];
    var art = Art();

    var wq = state.wantedSearch || "", hits = 0;
    var h = '<div class="bc-wanted">' +
      '<div class="bc-search-wrap">' +
        '<span class="bc-search-ic">' + ICONS.search + '</span>' +
        '<input type="search" id="bcWantedSearch" class="bc-search-in" placeholder="Search bugs" value="' + esc(wq) + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Search bugs" />' +
        '<button type="button" id="bcWantedClr" class="bc-search-clr" data-bc="clear-wanted-search" aria-label="Clear search"' + (String(wq).trim() ? '' : ' hidden') + '>' + ICONS.close + '</button>' +
      '</div>';

    if (!state.wanted.length) {
      h += '<div class="bc-wanted-hint">Tap the bugs you suspect (one or many) to get a ranked team of antibiotics.</div>';
    }

    var crePicked = findCreChoice();
    if (crePicked) {
      var creOpts = [
        { id: "cre_kpc", label: "KPC" },
        { id: "cre_oxa48", label: "OXA-48" },
        { id: "cre_mbl", label: "NDM / MBL" },
        { id: "cre", label: "Not known yet" }
      ];
      h += '<div class="bc-refine-card">' +
        '<div class="bc-refine-q">Which kind of CRE (carbapenem-resistant bug)?</div>' +
        '<div class="bc-refine-chips">' +
        creOpts.map(function (o) {
          return '<button type="button" class="bc-chip' + (crePicked === o.id ? " on" : "") + '" data-bc="refine-wanted" data-family="cre" data-id="' + o.id + '">' + esc(o.label) + '</button>';
        }).join("") +
        '</div>' +
        (crePicked === "cre" ? '<div class="bc-refine-note">We don\'t know which kind yet, so we assume the toughest one (KPC, OXA-48, or NDM/MBL).</div>' : '') +
      '</div>';
    }

    var efPicked = findEfaeciumChoice();
    if (efPicked) {
      var efOpts = [
        { id: "vre", label: "VRE (vancomycin-resistant)" },
        { id: "efaecium_vse", label: "VSE (vancomycin-susceptible)" },
        { id: "efaecium", label: "Not known yet" }
      ];
      h += '<div class="bc-refine-card">' +
        '<div class="bc-refine-q">Does this E. faecium resist vancomycin?</div>' +
        '<div class="bc-refine-chips">' +
        efOpts.map(function (o) {
          return '<button type="button" class="bc-chip' + (efPicked === o.id ? " on" : "") + '" data-bc="refine-wanted" data-family="efaecium" data-id="' + o.id + '">' + esc(o.label) + '</button>';
        }).join("") +
        '</div>' +
        (efPicked === "efaecium" ? '<div class="bc-refine-note">We don\'t know yet, so we assume the tougher vancomycin-resistant kind (VRE).</div>' : '') +
      '</div>';
    }

    var posterCount = 0;
    for (var gi = 0; gi < groups.length; gi++) {
      var g = groups[gi];
      var anyHit = g.cols.some(function (c) { return bugMatches(wq, c, plainBugLabel(c.id, c.label)); });
      h += '<div class="bc-cls-head"' + (anyHit ? "" : " hidden") + '>' + esc(g.name) + '</div><div class="bc-poster-grid"' + (anyHit ? "" : " hidden") + '>';
      for (var ci = 0; ci < g.cols.length; ci++) {
        var col = g.cols[ci];
        var effId = col.id === "cre" ? (crePicked || "cre") : col.id === "efaecium" ? (efPicked || "efaecium") : col.id;
        var entry = wantedEntryFor(effId);
        var picked = !!entry;
        var info = Engine().getTargetInfo(effId);
        var dispLabel = plainBugLabel(effId, picked && effId !== col.id ? info.label : col.label);
        posterCount++;

        var hit = bugMatches(wq, col, dispLabel);
        if (hit) hits++;
        h += '<div class="bc-poster' + (picked ? " on" : "") + '" data-col="' + esc(col.id) + '" data-lab="' + esc(col.label) + '"' + (hit ? "" : " hidden") + '>' +
          '<button type="button" class="bc-poster-main" data-bc="toggle-wanted" data-org="' + esc(effId) + '" data-base="' + esc(col.id) + '" aria-pressed="' + (picked ? "true" : "false") + '">' +
            '<span class="bc-poster-art">' + art.bug3d(effId, "idle", { size: 88, lazy: posterCount > 8, decorative: true, breathe: posterCount <= 24, phase: posterCount % 6 }) + '</span>' +
            '<span class="bc-poster-name">' + esc(dispLabel) + '</span>' +
          '</button>' +
          '<div class="bc-poster-foot">' +
            (picked
              ? '<button type="button" class="bc-must-btn' + (entry.must ? " must" : " nice") + '" data-bc="toggle-must" data-org="' + esc(effId) + '">' + (entry.must ? "Must cover" : "Nice to cover") + '</button>'
              : '<button type="button" class="bc-poster-details" data-bc="open-org" data-org="' + esc(col.id) + '" aria-label="Details for ' + esc(dispLabel) + '">Details</button>') +
          '</div>' +
        '</div>';
      }
      h += '</div>';
    }
    h += '<div class="bc-empty bc-wanted-none"' + (hits ? " hidden" : "") + '><b>No bug by that name</b><p>Try the full name or a short one, such as E. coli or MRSA.</p></div>';

    h += '</div>';
    return h;
  }

  function renderWantedBar() {
    var art = Art();
    var count = state.wanted.length;
    if (!count) return "";
    var avs = state.wanted.slice(0, 4).map(function (w) {
      return '<span class="bc-cart-av">' + art.bug3d(w.id, "idle", { size: 32, decorative: true, noShadow: true }) + '</span>';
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
          '<button type="button" class="bc-btn-pri" data-bc="assemble-army">Find drugs</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderArmy(ctx, embeddedPane) {
    validateStoredState();
    if (!state.wanted.length) {
      return '<div class="bc-army"><div class="bc-empty"><b>Pick the bugs you suspect</b><p>Tap one or more bacteria in Most Wanted to see the best antibiotic choices.</p></div></div>';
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
        '<span class="bc-army-count">' + res.pickedTargets.length + ' bug' + (res.pickedTargets.length === 1 ? "" : "s") + '</span>' +
      '</div>';
    } else {
      h += '<div class="bc-subbar"><span class="bc-pane-title">Best choices</span><span class="bc-army-count">' + res.pickedTargets.length + ' bug' + (res.pickedTargets.length === 1 ? "" : "s") + '</span></div>';
    }

    h += '<div class="bc-target-strip">';
    for (var ti = 0; ti < res.pickedTargets.length; ti++) {
      var pt = res.pickedTargets[ti];
      var info = eng.getTargetInfo(pt.id);
      h += '<span class="bc-tchip' + (pt.must ? " must" : " nice") + '">' +
        esc(info.short || info.label) + (pt.must ? " (must cover)" : " (nice to cover)") +
      '</span>';
    }
    h += '</div>';

    h += '<div class="bc-titles-link-row">' +
      '<button type="button" class="bc-titles-link" data-bc="open-titles">' + ICONS.info + ' What do the titles mean?</button>' +
    '</div>';

    if (res.hasUnrefined) {
      h += '<div class="bc-banner bc-banner-warn">' +
        '<span class="bc-banner-ic">' + ICONS.info + '</span>' +
        '<div><b>We don\'t know which kind yet, so we assume the toughest one.</b> Pick the exact CRE or VRE subtype in Most Wanted for narrower options.</div>' +
      '</div>';
    }

    var anyFullCover = res.candidates.some(function (c) { return c.allMustExpected; });
    if (!anyFullCover) {
      h += '<div class="bc-banner bc-banner-danger">' +
        '<span class="bc-banner-ic">' + ICONS.warn + '</span>' +
        '<div><b>No 1- or 2-drug option covers all your must-cover bugs.</b> Showing closest partial options. ' +
        (!state.showTriples ? 'Try 3-drug options below or talk to infectious diseases or microbiology.' : 'Talk to infectious diseases or microbiology for targeted advice.') +
        '</div>' +
      '</div>';
    }

    var wiseHero = null;
    for (var wi = 0; wi < res.candidates.length; wi++) { if (res.candidates[wi].wise) { wiseHero = res.candidates[wi]; break; } }
    var wiseKey = wiseHero ? wiseHero.drugIds.join("+") : null;
    var cardIndex = 0;

    if (wiseHero) {
      h += '<div class="bc-cls-head">Best first choice</div>';
      h += renderWarriorCard(wiseHero, safety, eng, art, true, cardIndex++);
    }

    var SECS = [
      { key: "e", every: true, title: "Everyday options", sub: "Commonly used antibiotics, best coverage first" },
      { key: "s", every: false, title: "Specialist and last-resort options", sub: "Use when everyday options miss a bug, or on expert advice" }
    ];
    for (var sx = 0; sx < SECS.length; sx++) {
      var sec = SECS[sx];
      var inSec = function (c) { return (!!c.everyday === sec.every) && (!wiseKey || c.drugIds.join("+") !== wiseKey); };
      var fS = res.singles.filter(inSec), fP = res.pairs.filter(inSec);
      var allS = !!state["showAllSingles_" + sec.key], allP = !!state["showAllPairs_" + sec.key];
      var sS = allS ? fS : fS.filter(function (c) { return c.firepower >= 0.35; }).slice(0, 5);
      if (!sS.length && fS.length) sS = fS.slice(0, 3);
      var sP = allP ? fP : fP.filter(function (c) { return c.firepower >= 0.35; }).slice(0, 8);
      if (!sP.length && fP.length) sP = fP.slice(0, 5);
      if (!sS.length && !sP.length) continue;
      h += '<div class="bc-sec-head"><div class="bc-sec-title">' + sec.title + '</div><div class="bc-sec-sub">' + sec.sub + '</div></div>';
      if (sS.length) {
        h += '<div class="bc-cls-head">Single antibiotics</div><div class="bc-army-list">';
        for (var si = 0; si < sS.length; si++) h += renderWarriorCard(sS[si], safety, eng, art, false, cardIndex++);
        h += '</div>';
        if (fS.length > sS.length) h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-all-singles" data-sec="' + sec.key + '">Show all single antibiotics (' + fS.length + ')</button>';
      }
      if (sP.length) {
        h += '<div class="bc-cls-head">2-drug combinations</div><div class="bc-army-list">';
        for (var pi = 0; pi < sP.length; pi++) h += renderWarriorCard(sP[pi], safety, eng, art, false, cardIndex++);
        h += '</div>';
        if (fP.length > sP.length) h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-all-pairs" data-sec="' + sec.key + '">Show all 2-drug combinations (' + fP.length + ')</button>';
      }
    }

    if (state.showTriples && res.triples.length) {
      h += '<div class="bc-cls-head">3-drug combinations</div><div class="bc-army-list">';
      for (var tri = 0; tri < Math.min(8, res.triples.length); tri++) {
        h += renderWarriorCard(res.triples[tri], safety, eng, art, false, cardIndex++);
      }
      h += '</div>';
    } else if (!state.showTriples) {
      h += '<button type="button" class="bc-btn bc-show-more" data-bc="show-triples">Show 3-drug combinations</button>';
    }

    h += '<p class="bc-safety">' + esc(SAFETY_FOOTER) + '</p></div>';
    return h;
  }

  function renderWarriorCard(cand, safety, eng, art, isHero, idx) {
    var drugsParam = cand.drugIds.join(",");
    var titledName = cand.drugIds.map(plainDrugName).join(" + ");

    var artSize = 64;
    var artHtml = cand.drugIds.map(function (id, i) {
      var tObj = (cand.titles && cand.titles[i]) || eng.titleFor(id);
      return art.warrior3d(id, tObj, { size: artSize, lazy: idx > 6, decorative: true });
    }).join("");

    var totalTargets = cand.results.length;
    var coveredCount = cand.allExpected;
    var medalText = "Covers " + coveredCount + " of your " + totalTargets + " " + (totalTargets === 1 ? "bug" : "bugs");
    if (cand.allVariable > 0) {
      medalText += " (" + cand.allVariable + " maybe)";
    }

    var chipsHtml = cand.results.map(function (r) {
      var u = r.union;
      var sm = STATUS_META[u.status] || STATUS_META.not_expected;
      var info = eng.getTargetInfo(r.target.id);
      var loc = u.localPct != null ? (" " + Math.round(u.localPct) + "% (" + (u.n || "?") + " tests)") : "";
      return '<span class="bc-ochip ' + sm.cls + '">' + ICONS[sm.icon] + ' <b>' + esc(info.short || info.label) + '</b>' + esc(loc) + '</span>';
    }).join("");

    var awLabels = [];
    cand.drugIds.forEach(function (id) {
      var aw = safety.getAware(id);
      if (aw) awLabels.push(awareBadgeHtml(id));
    });

    var staggerMs = Math.min(idx || 0, 10) * 40;
    var whyRaw = isHero
      ? (cand.rankingExplanation[0] || "Best first choice: covers all your bugs with the least harm")
      : (cand.rankingExplanation[0] || "");
    var whyText = plainCopy(whyRaw);

    var hazWarnHtml = "";
    if (cand.highWarnings.length) {
      var hwParts = hazardDisplayParts(cand.highWarnings[0]);
      hazWarnHtml = '<div class="bc-wcard-warn">' + ICONS.warn + ' <span><b>' + esc(hwParts.title) + ':</b> ' + esc(hwParts.body) + '</span></div>';
    }
    /* Honest when even the best option is weak locally (India Klebsiella): culture first, then narrow. */
    if (isHero && cand.minLocalPct != null && cand.minLocalPct < 50) {
      hazWarnHtml += '<div class="bc-wcard-warn">' + ICONS.warn + ' <span><b>Local data is weak:</b> only ' + Math.round(cand.minLocalPct) + '% of ' + esc(cand.minLocalTarget || "one bug") + ' samples are killed by this choice. Send cultures before the first dose and narrow when results arrive.</span></div>';
    }

    return '<article class="bc-wcard' + (cand.wise ? " wise" : "") + (isHero ? " hero" : "") + '" style="--stagger:' + staggerMs + 'ms">' +
      '<div class="bc-wcard-top" data-bc="preview-army" data-drugs="' + esc(drugsParam) + '" role="button" tabindex="0">' +
        '<div class="bc-wcard-badges">' +
          (cand.wise ? '<span class="bc-badge-wise bc-crown">' + ICONS.crown + ' Best first choice</span>' : '') +
          '<span class="bc-badge-medal' + (coveredCount === totalTargets ? " full" : "") + '">' + esc(medalText) + '</span>' +
          (cand.royalGuard ? '<span class="bc-badge-guard">Backup guard (save for last)</span>' : '') +
          (cand.squadType ? '<span class="bc-badge-sq ' + cand.squadType.toLowerCase() + '">' + esc(plainSquadLabel(cand.squadType)) + '</span>' : '') +
          awLabels.join("") +
        '</div>' +
        '<div class="bc-wcard-head">' +
          '<div class="bc-wcard-art' + (cand.drugIds.length > 1 ? " squad" : "") + (isHero ? " hero-art" : "") + '">' + artHtml + '</div>' +
          '<div class="bc-wcard-title">' + esc(titledName) + '</div>' +
        '</div>' +
        '<div class="bc-wcard-main">' +
          (whyText ? '<div class="bc-wcard-why">' + esc(whyText) + '</div>' : '') +
          (cand.royalGuard ? '<div class="bc-guard-note">Strong drug, but save it for when the best first choice fails.</div>' : '') +
          '<div class="bc-wcard-chips">' + chipsHtml + '</div>' +
          hazWarnHtml +
          clashHtml(cand.drugIds) +
        '</div>' +
      '</div>' +
      '<div class="bc-wcard-foot">' +
        '<button type="button" class="bc-btn bc-btn-sm" data-bc="preview-army" data-drugs="' + esc(drugsParam) + '">Preview battle</button>' +
        (cand.drugIds.every(function (d) { return state.cart.indexOf(d) !== -1; }) && root.BC_RX && root.BC_RX.on && root.BC_RX.on()
          ? '<button type="button" class="bc-btn-pri bc-btn-sm" data-bc="start-war-drugs" data-drugs="' + esc(drugsParam) + '">Start war</button>'
          : '<button type="button" class="bc-btn-pri bc-btn-sm" data-bc="army-add-cart" data-drugs="' + esc(drugsParam) + '">Add to cart</button>') +
      '</div>' +
    '</article>';
  }

  /* ------------------------------------------------------------------ Titles Ladder Sheet --- */
  function renderTitlesHtml() {
    var art = Art();
    var rowsHtml = TITLE_LADDER.map(function (row) {
      return '<div class="bc-ladder-row">' +
        '<div class="bc-ladder-arts">' +
          art.warrior3d(row.rank, { rank: row.rank, word: row.rank, img: row.img }, { size: 56, decorative: true }) +
          art.warrior3d(row.rank, { rank: row.rank, word: row.rank, img: row.imgF }, { size: 56, decorative: true }) +
        '</div>' +
        '<div class="bc-ladder-copy">' +
          '<div class="bc-ladder-name">' + esc(row.word) + '</div>' +
          '<div class="bc-ladder-desc">' + esc(row.desc) + '</div>' +
        '</div>' +
      '</div>';
    }).join("");

    return '<div class="bc-sheet-chrome">' +
        '<div class="bc-sheet-grab-hit" data-bc-drag="titles"><div class="bc-sheet-grab"></div></div>' +
        '<div class="bc-sheet-head" data-bc-drag="titles">' +
          '<div class="bc-sheet-titles">' +
            '<h1 class="bc-sheet-title" id="bcTitlesTitle">What do the titles mean?</h1>' +
            '<div class="bc-sheet-sub">Every drug has a fixed rank by how many bugs it covers (not which is best).</div>' +
          '</div>' +
          '<button type="button" class="bc-sheet-close" data-bc="close-titles" aria-label="Close title guide">' + ICONS.close + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="bc-sheet-body">' +
        '<p class="bc-ladder-note">A higher rank means a wider spectrum, not a better first choice. Always pick the narrowest drug that covers your bugs.</p>' +
        '<div class="bc-ladder-list">' + rowsHtml + '</div>' +
        '<div class="bc-sheet-acts">' +
          '<button type="button" class="bc-btn-pri" data-bc="close-titles">Got it</button>' +
        '</div>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ Why? Explanation Top-Layer Sheet --- */
  function renderExplainHtml(ctx) {
    if (!state.explainTarget) return "";
    var targetId = state.explainTarget;
    var drugIds = state.explainDrugs && state.explainDrugs.length ? state.explainDrugs : state.cart;
    var safety = Safety();
    var eng = Engine();
    var art = Art();
    var info = eng.getTargetInfo(targetId);
    var bugLabel = plainBugLabel(targetId, info.label);
    var u = eng.union(drugIds, targetId, ctx);
    var stMeta = STATUS_META[u.status] || STATUS_META.not_expected;
    var siteObj = safety.getSite(ctx.site);

    var h = '<div class="bc-sheet-chrome">' +
        '<div class="bc-sheet-grab-hit" data-bc-drag="explain"><div class="bc-sheet-grab"></div></div>' +
        '<div class="bc-sheet-head" data-bc-drag="explain">' +
          '<div class="bc-sheet-bug">' + art.bug3d(targetId, u.mood, { size: 56, decorative: true }) + '</div>' +
          '<div class="bc-sheet-titles">' +
            '<h1 class="bc-sheet-title" id="bcExplainTitle">' + esc(bugLabel) + '</h1>' +
            '<div class="bc-sheet-sub">' + esc(stMeta.label) + ' · ' + esc(plainSiteLabel(siteObj)) + '</div>' +
          '</div>' +
          '<button type="button" class="bc-sheet-close" data-bc="close-explain" aria-label="Close">' + ICONS.close + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="bc-sheet-body">';

    if (u.unrefined) {
      h += '<div class="bc-banner bc-banner-warn"><span class="bc-banner-ic">' + ICONS.info + '</span><div>We don\'t know which kind yet, so we assume the toughest one across subtypes.</div></div>';
    }

    /* Owner 2026-12-23: "You told what escapes but what to add so they dont
       escape you didnt tell." Answer that first, on this sheet — add, or swap
       when adding on top cannot work (Pip-Taz vs CRE). */
    if (u.status === "not_expected") {
      var cover = eng.finishThem(drugIds, [{ id: targetId, must: true }], ctx);
      h += '<div class="bc-sheet-sec bc-cover-sec"><h4>What to add so it doesn\'t escape</h4>';
      if (cover.suggestions && cover.suggestions.length) {
        var coverIntro = cover.mode === "swap"
          ? (drugIds.length >= 3
            ? "Swap one drug out instead of adding a fourth:"
            : "Adding on top won't cover it. Swap one drug out instead:")
          : "Add one of these:";
        h += '<p class="bc-cover-intro">' + esc(coverIntro) + '</p>' +
          '<div class="bc-finish-list">' +
          cover.suggestions.map(function (sg) { return finishButtonHtml(sg, drugIds); }).join("") +
          '</div>';
        if (targetId === "cre" || targetId === "cre_mbl") {
          h += '<p class="bc-cover-note">In India, ceftazidime-avibactam + aztreonam is usually given as two separate products.</p>';
        }
      } else {
        h += '<p class="bc-cover-intro">No drug in this list reliably covers this bug as an add-on or a swap. A “Maybe” drug may still work if the lab says the bug is susceptible — check the bug guide.</p>';
      }
      h += '<p class="bc-cover-note">Expected cover only. Confirm the exact type, culture susceptibility, body site, dose and hospital policy before using it.</p></div>';
    }

    h += '<div class="bc-sheet-sec"><h4>Why this result</h4><ul>' +
      u.reasonTexts.map(function (rt) { return '<li>' + esc(plainCopy(rt)) + '</li>'; }).join("") +
    '</ul></div>';

    if (u.perDrug.length) {
      h += '<div class="bc-sheet-sec"><h4>Each drug on its own</h4><ul class="bc-pd-list">';
      for (var i = 0; i < u.perDrug.length; i++) {
        var pd = u.perDrug[i];
        var pm = STATUS_META[pd.status] || STATUS_META.not_expected;
        var loc = pd.localPct != null ? ("Local lab: " + Math.round(pd.localPct) + "% treatable (" + (pd.n || "?") + " samples)") : "No local numbers for this bug yet";
        h += '<li>' +
          '<div class="bc-pd-row"><b>' + esc(plainDrugName(pd.drugId)) + '</b><span class="bc-state-chip ' + pm.cls + '">' + esc(pm.table) + '</span></div>' +
          '<div class="bc-pd-why">' + esc(plainCopy(pd.reasonTexts[0] || "")) + '</div>' +
          '<div class="bc-pd-loc">' + esc(loc) + '</div>' +
        '</li>';
      }
      h += '</ul></div>';
    }

    var dossierId = safety.SUB_TARGETS[targetId] ? safety.SUB_TARGETS[targetId].parent : targetId;
    h += '<div class="bc-sheet-acts">' +
      '<button type="button" class="bc-btn" data-bc="open-org" data-org="' + esc(dossierId) + '">Open bug guide</button>' +
      '<button type="button" class="bc-btn-pri" data-bc="close-explain">Done</button>' +
    '</div></div>';
    return h;
  }

  /* ------------------------------------------------------------------ Designed Battle Report Card & PDF --- */
  function formatReportDate() {
    try {
      return new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function currentBattleInputs() {
    var drugIds = state.screen === "preview" && state.previewDrugs ? state.previewDrugs : state.cart;
    var targetSpec = state.screen === "preview" && state.wanted.length ? state.wanted : null;
    return { drugIds: drugIds || [], targetSpec: targetSpec };
  }

  function renderReportCardBody(ctx, uriMap, isPdf) {
    var safety = Safety();
    var eng = Engine();
    var art = Art();
    var inp = currentBattleInputs();
    var drugIds = inp.drugIds;
    var b = eng.battle(drugIds, inp.targetSpec, ctx);
    var siteObj = safety.getSite(b.site);
    var total = b.counts.total || 1;
    var pctExp = (b.counts.defeated / total) * 100;
    var pctVar = (b.counts.wounded / total) * 100;
    var pctSite = (b.counts.shielded / total) * 100;
    var pctNo = (b.counts.survivors / total) * 100;
    var pctUnk = (b.counts.fog / total) * 100;
    var logoPath = "media/bugcompass/logo-128.webp";
    var logoSrc = (uriMap && uriMap[logoPath]) || logoPath;
    var warSize = isPdf ? 56 : 64;
    var bugSize = isPdf ? 28 : 34;

    var cartCardsHtml = drugIds.map(function (id) {
      var m = safety.getMeta(id);
      var t = eng.titleFor(id);
      var aw = safety.getAware(id);
      var awLbl = safety.awareLabel(aw);
      return '<div class="bcr-drug">' +
        '<div class="bcr-drug-art">' + art.warrior3d(id, t, { size: warSize, decorative: true, noShadow: true, uriMap: uriMap }) + '</div>' +
        '<div class="bcr-drug-meta">' +
          '<div class="bcr-drug-name">' + esc(t.word + " " + (m ? m.short : id)) + '</div>' +
          (aw ? '<span class="bcr-aw bcr-aw-' + esc(aw) + '">' + esc(awLbl) + '</span>' : '') +
        '</div>' +
      '</div>';
    }).join("");

    var maybeCombined = b.lanes.wounded.concat(b.lanes.shielded).concat(b.lanes.fog);

    function renderCol(title, cls, items, emptyText) {
      var listHtml = items.length
        ? items.map(function (item) {
            var lbl = plainBugLabel(item.targetId, item.short || item.label);
            return '<div class="bcr-bug">' +
              art.bug3d(item.targetId, item.mood, { size: bugSize, decorative: true, noShadow: true, uriMap: uriMap }) +
              '<span class="bcr-bug-n">' + esc(lbl) + '</span>' +
            '</div>';
          }).join("")
        : '<div class="bcr-none">' + esc(emptyText) + '</div>';
      return '<div class="bcr-col bcr-col-' + cls + '">' +
        '<div class="bcr-col-h"><span>' + esc(title) + '</span><b>' + items.length + '</b></div>' +
        '<div class="bcr-col-list">' + listHtml + '</div>' +
      '</div>';
    }

    var finishHtml = "";
    if (b.finishThem && b.finishThem.suggestions && b.finishThem.suggestions.length) {
      finishHtml = '<div class="bcr-finish">' +
        '<div class="bcr-finish-h">Finish them (ways to cover escaped bugs)</div>' +
        '<ul>' + b.finishThem.suggestions.map(function (sg) {
          return '<li>' + esc(formatFinishSuggestion(sg)) + '</li>';
        }).join("") + '</ul>' +
      '</div>';
    }

    var hazHtml = b.hazards.length
      ? b.hazards.map(function (hz) {
          var parts = hazardDisplayParts(hz);
          var cls = hz.severity === "hard_exclude" ? "bcr-warn" : "bcr-warn bcr-warn-amber";
          return '<div class="' + cls + '"><b>' + esc(parts.title) + ':</b> ' + esc(parts.body) + '</div>';
        }).join("")
      : "";

    var plainSentence = buildPlainBattleSummary(b, drugIds);

    return '<div class="bcr-card">' +
      '<div class="bcr-head">' +
        '<div class="bcr-brand">' +
          '<img class="bcr-logo" src="' + esc(logoSrc) + '" width="36" height="36" alt="StewardMD" />' +
          '<div>' +
            '<div class="bcr-wordmark">StewardMD · BugCompass</div>' +
            '<div class="bcr-title">BugCompass battle report</div>' +
          '</div>' +
        '</div>' +
        '<div class="bcr-date">' + esc(formatReportDate()) + '</div>' +
      '</div>' +
      '<div class="bcr-ctx">' +
        '<span><b>Body site:</b> ' + esc(plainSiteLabel(siteObj)) + '</span>' +
        '<span><b>Data:</b> ' + esc(b.scopeLabel) + (b.useLocal ? " (local lab filter on)" : " (standard rules)") + '</span>' +
      '</div>' +
      '<div class="bcr-cart">' + cartCardsHtml + '</div>' +
      hazHtml +
      '<div class="bcr-hero">' +
        '<div class="bcr-hero-num">Kills ' + b.counts.defeated + ' of ' + b.counts.total + ' bugs</div>' +
        '<div class="bcr-meter">' +
          (pctExp > 0 ? '<span class="bcr-m exp" style="width:' + pctExp.toFixed(2) + '%"></span>' : '') +
          (pctVar > 0 ? '<span class="bcr-m var" style="width:' + pctVar.toFixed(2) + '%"></span>' : '') +
          (pctSite > 0 ? '<span class="bcr-m site" style="width:' + pctSite.toFixed(2) + '%"></span>' : '') +
          (pctNo > 0 ? '<span class="bcr-m no" style="width:' + pctNo.toFixed(2) + '%"></span>' : '') +
          (pctUnk > 0 ? '<span class="bcr-m unk" style="width:' + pctUnk.toFixed(2) + '%"></span>' : '') +
        '</div>' +
        '<div class="bcr-hero-sub">' + esc(plainSentence) + '</div>' +
      '</div>' +
      '<div class="bcr-cols">' +
        renderCol("Killed", "exp", b.lanes.defeated, "None killed") +
        renderCol("Maybe", "var", maybeCombined, "None") +
        renderCol("Escaped", "no", b.lanes.survivors, "None escaped") +
      '</div>' +
      finishHtml +
      '<div class="bcr-foot">' +
        '<div>' + esc(SAFETY_FOOTER) + '</div>' +
        '<div class="bcr-foot-line">For teaching and decision support, not a prescription.</div>' +
      '</div>' +
    '</div>';
  }

  var REPORT_DOC_CSS = [
    "@page{size:A4 portrait;margin:10mm}",
    "*{box-sizing:border-box}",
    "body{margin:0;padding:12px;background:#ffffff;color:#071318;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}",
    ".bcr-card{max-width:740px;margin:0 auto;border:1px solid #d5e0e4;border-radius:14px;padding:14px 16px;background:#ffffff}",
    ".bcr-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:10px;border-bottom:2px solid #0D1D23}",
    ".bcr-brand{display:flex;align-items:center;gap:10px}",
    ".bcr-logo{width:34px;height:34px;border-radius:8px;object-fit:contain;flex:none}",
    ".bcr-wordmark{font-size:11px;font-weight:700;color:#0E6E63;letter-spacing:0.01em}",
    ".bcr-title{font-size:16px;font-weight:800;color:#071318;line-height:1.15}",
    ".bcr-date{font-size:11.5px;font-weight:600;color:#475569;font-variant-numeric:tabular-nums;white-space:nowrap}",
    ".bcr-ctx{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:11px;color:#0D1D23;background:#F4F8F9;border:1px solid #d5e0e4;border-radius:8px;padding:6px 10px;margin-top:10px}",
    ".bcr-cart{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:10px}",
    ".bcr-drug{display:flex;align-items:center;gap:8px;border:1px solid #d5e0e4;border-radius:10px;padding:6px 8px;background:#ffffff;break-inside:avoid}",
    ".bcr-drug-art{flex:none;display:flex;align-items:center;justify-content:center}",
    ".bcr-drug-meta{min-width:0;display:flex;flex-direction:column;gap:3px}",
    ".bcr-drug-name{font-size:11.5px;font-weight:700;color:#071318;line-height:1.2}",
    ".bcr-aw{display:inline-block;align-self:flex-start;padding:1px 6px;border-radius:4px;font-size:9.5px;font-weight:700}",
    ".bcr-aw-A{background:#e7f5ec;color:#1c7a4a}.bcr-aw-W{background:#fdf2de;color:#92620a}.bcr-aw-R{background:#fbe7e9;color:#ab1c2c}",
    ".bcr-warn{margin-top:8px;padding:6px 10px;border-radius:8px;background:#fbe7e9;border:1px solid #efa9b1;color:#7c1522;font-size:11px}",
    ".bcr-warn-amber{background:#fdf2de;border-color:#f0d49b;color:#784f08}",
    ".bcr-hero{margin-top:10px;padding:10px 12px;border-radius:10px;background:#071318;color:#ffffff}",
    ".bcr-hero-num{font-size:17px;font-weight:800;font-variant-numeric:tabular-nums}",
    ".bcr-meter{display:flex;height:8px;border-radius:999px;background:#1A2F36;overflow:hidden;gap:2px;margin:7px 0 6px}",
    ".bcr-m{display:block;height:100%}.bcr-m.exp{background:#42CDB5}.bcr-m.var{background:#EAB308}.bcr-m.site{background:#38BDF8}.bcr-m.no{background:#EF4444}.bcr-m.unk{background:#64748B}",
    ".bcr-hero-sub{font-size:11.5px;color:#D8E4E8;line-height:1.35}",
    ".bcr-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}",
    ".bcr-col{border:1px solid #d5e0e4;border-radius:10px;padding:8px;background:#ffffff}",
    ".bcr-col-h{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:800;padding-bottom:5px;margin-bottom:6px;border-bottom:1px solid #e2e8f0}",
    ".bcr-col-exp .bcr-col-h{color:#1c7a4a}.bcr-col-var .bcr-col-h{color:#92620a}.bcr-col-no .bcr-col-h{color:#ab1c2c}",
    ".bcr-col-list{display:flex;flex-direction:column;gap:4px}",
    ".bcr-bug{display:flex;align-items:center;gap:5px;font-size:10.5px;line-height:1.2;color:#0D1D23}",
    ".bcr-bug-n{min-width:0;overflow-wrap:anywhere}",
    ".bcr-none{font-size:10.5px;color:#64748B;font-style:italic}",
    ".bcr-finish{margin-top:8px;padding:7px 10px;border:1px solid #42CDB5;border-radius:8px;background:#F2FBF9}",
    ".bcr-finish-h{font-size:11px;font-weight:800;color:#0D1D23;margin-bottom:3px}",
    ".bcr-finish ul{margin:0;padding-left:16px;font-size:10.5px;color:#0D1D23}",
    ".bcr-foot{margin-top:10px;padding-top:8px;border-top:1px solid #d5e0e4;font-size:9.5px;color:#475569;line-height:1.35}",
    ".bcr-foot-line{margin-top:4px;font-weight:700;color:#071318}",
    ".bc-art3d{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none}",
    ".bc-art-img{display:block;width:100%;height:100%;object-fit:contain}",
    "@media print{body{padding:0}.bcr-card{border:0;padding:0;max-width:none}}"
  ].join("");

  function buildBattleReportHtml(ctx, uriMap) {
    var body = renderReportCardBody(ctx, uriMap || {}, true);
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>BugCompass battle report</title>' +
      '<style>' + REPORT_DOC_CSS + '</style></head><body>' + body + '</body></html>';
  }

  var _dataUriCache = {};
  function fetchAsDataUri(url) {
    if (_dataUriCache[url]) return Promise.resolve(_dataUriCache[url]);
    if (typeof root.fetch !== "function" || typeof root.FileReader === "undefined") {
      return Promise.resolve(null);
    }
    return root.fetch(url).then(function (resp) {
      if (!resp || !resp.ok) return null;
      return resp.blob().then(function (blob) {
        return new Promise(function (resolve) {
          var fr = new root.FileReader();
          fr.onloadend = function () {
            var res = typeof fr.result === "string" ? fr.result : null;
            if (res) _dataUriCache[url] = res;
            resolve(res);
          };
          fr.onerror = function () { resolve(null); };
          fr.readAsDataURL(blob);
        });
      });
    }).catch(function () { return null; });
  }

  function collectReportImageUrls(ctx) {
    var eng = Engine();
    var art = Art();
    var inp = currentBattleInputs();
    var b = eng.battle(inp.drugIds, inp.targetSpec, ctx);
    var seen = {};
    var urls = ["media/bugcompass/logo-128.webp"];
    seen["media/bugcompass/logo-128.webp"] = 1;
    inp.drugIds.forEach(function (id) {
      var u = eng.titleFor(id).img;
      if (u && !seen[u]) { seen[u] = 1; urls.push(u); }
    });
    b.results.forEach(function (r) {
      var u = art.bugImgPath(r.targetId, r.mood);
      if (u && !seen[u]) { seen[u] = 1; urls.push(u); }
    });
    return urls;
  }

  function buildBattleReportHtmlAsync(ctx) {
    var urls = collectReportImageUrls(ctx);
    var uriMap = {};
    return Promise.all(urls.map(function (u) {
      return fetchAsDataUri(u).then(function (dataUri) {
        if (dataUri) uriMap[u] = dataUri;
      });
    })).then(function () {
      return buildBattleReportHtml(ctx, uriMap);
    });
  }

  function renderReportPreviewHtml(ctx) {
    return '<div class="bc-sheet-chrome">' +
        '<div class="bc-sheet-grab-hit" data-bc-drag="report"><div class="bc-sheet-grab"></div></div>' +
        '<div class="bc-sheet-head" data-bc-drag="report">' +
          '<div class="bc-sheet-titles">' +
            '<h1 class="bc-sheet-title" id="bcReportTitle">BugCompass battle report</h1>' +
            '<div class="bc-sheet-sub">Ready to share or save as a one-page PDF</div>' +
          '</div>' +
          '<button type="button" class="bc-sheet-close" data-bc="close-report" aria-label="Close report">' + ICONS.close + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="bc-sheet-body bc-report-preview-body">' +
        renderReportCardBody(ctx, null, false) +
        '<div class="bc-sheet-acts bc-report-acts">' +
          '<button type="button" class="bc-btn" data-bc="report-share">' + ICONS.share + ' Share</button>' +
          '<button type="button" class="bc-btn-pri" data-bc="report-pdf">' + ICONS.pdf + ' Save PDF</button>' +
        '</div>' +
      '</div>';
  }

  function exportBattleReport(ctx, api, mode) {
    if (mode === "share" && !(root.SMD_NATIVE && typeof root.SMD_NATIVE.sharePdfFromHtml === "function")) {
      if (root.navigator && typeof root.navigator.share === "function") {
        var inp = currentBattleInputs();
        var b = Engine().battle(inp.drugIds, inp.targetSpec, ctx);
        var summary = "BugCompass battle report: Kills " + b.counts.defeated + " of " + b.counts.total + " bugs. " + buildPlainBattleSummary(b, inp.drugIds);
        root.navigator.share({ title: "BugCompass battle report", text: summary }).catch(function () {});
        haptic("light");
        return;
      }
    }
    buildBattleReportHtmlAsync(ctx).then(function (html) {
      try {
        if (root.SMD_NATIVE && typeof root.SMD_NATIVE.sharePdfFromHtml === "function") {
          haptic("light");
          root.SMD_NATIVE.sharePdfFromHtml(html, "bugcompass-battle", "BugCompass battle report").catch(function () {});
          return;
        }
      } catch (e) {}
      try {
        var pw = root.open("", "_blank");
        if (pw && pw.document) {
          pw.document.open();
          pw.document.write(html);
          pw.document.close();
          setTimeout(function () { try { pw.focus(); pw.print(); } catch (x) {} }, 220);
          return;
        }
      } catch (e2) {}
      try {
        if (typeof root.print === "function") { root.print(); return; }
      } catch (e3) {}
      if (api && api.toast) api.toast("Battle report ready");
    });
  }

  /* ------------------------------------------------------------------ Top-Layer <dialog> Management --- */
  var _dialogIds = {
    intro: "bcIntroDialog",
    settings: "bcSettingsDialog",
    explain: "bcExplainDialog",
    titles: "bcTitlesDialog",
    report: "bcReportDialog"
  };
  var _lastOpener = null;
  var _lastApi = null;
  var _overlayObserverBound = false;

  function activeDialogKind() {
    if (state.introOpen) return "intro";
    if (state.reportOpen) return "report";
    if (state.titlesOpen) return "titles";
    if (state.explainTarget) return "explain";
    if (state.settingsOpen) return "settings";
    return null;
  }

  function closeKind(kind) {
    if (kind === "intro") {
      state.introOpen = false;
      lsSet(LS_INTRO, "1");
    } else if (kind === "settings") {
      state.settingsOpen = false;
    } else if (kind === "explain") {
      state.explainTarget = null;
      state.explainDrugs = null;
    } else if (kind === "titles") {
      state.titlesOpen = false;
    } else if (kind === "report") {
      state.reportOpen = false;
    }
  }

  function isDialogOpen(dlg) {
    return !!(dlg && (dlg.open || dlg.classList.contains("bc-dlg-open")));
  }

  function closeDialogElement(dlg) {
    if (!dlg) return;
    if (dlg.open && typeof dlg.close === "function") {
      try { dlg.close(); } catch (e) {}
    }
    dlg.classList.remove("bc-dlg-open");
    dlg.removeAttribute("open");
    dlg.style.transform = "";
    dlg.style.transition = "";
  }

  function openDialogElement(dlg) {
    if (!dlg || isDialogOpen(dlg)) return;
    if (typeof dlg.showModal === "function") {
      try {
        dlg.showModal();
        return;
      } catch (e) {}
    }
    dlg.classList.add("bc-dlg-open", "bc-dlg-fallback");
    dlg.setAttribute("open", "");
  }

  function bindDialogEvents(dlg, kind) {
    if (!dlg || dlg.__bcDlgBound) return;
    dlg.__bcDlgBound = true;

    dlg.addEventListener("click", function (e) {
      if (_lastApi) click(e, _lastApi);
    });

    dlg.addEventListener("input", function (e) {
      if (_lastApi) input(e, _lastApi);
    });

    dlg.addEventListener("change", function (e) {
      if (_lastApi) change(e, _lastApi);
    });

    dlg.addEventListener("cancel", function (e) {
      e.preventDefault();
      closeKind(kind);
      closeDialogElement(dlg);
      if (_lastApi) {
        _lastApi.render();
      }
      restoreFocusAfterClose();
    });

    dlg.addEventListener("keydown", function (e) {
      if (kind === "intro" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        var delta = e.key === "ArrowRight" ? 1 : -1;
        scrollIntroTrackTo(dlg, state.introSlide + delta);
      }
      if (e.key === "Escape" && !dlg.open) {
        e.preventDefault();
        closeKind(kind);
        closeDialogElement(dlg);
        if (_lastApi) _lastApi.render();
        restoreFocusAfterClose();
      }
    });

    /* Light-dismiss backdrop tap (covers Safari/iOS where closedby="any" is unsupported) */
    if (kind !== "intro") {
      var pressedOut = false;
      var outside = function (ev) {
        if (ev.target !== dlg) return false;
        var r = dlg.getBoundingClientRect ? dlg.getBoundingClientRect() : null;
        if (!r || !r.width) return false;
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      dlg.addEventListener("pointerdown", function (ev) {
        pressedOut = outside(ev);
      });
      dlg.addEventListener("pointerup", function (ev) {
        if (pressedOut && outside(ev)) {
          pressedOut = false;
          closeKind(kind);
          closeDialogElement(dlg);
          if (_lastApi) _lastApi.render();
          restoreFocusAfterClose();
        }
        pressedOut = false;
      });
    }

    /* Drag-handle drag-to-close on bottom sheets */
    if (kind !== "intro") {
      var ds = null;
      dlg.addEventListener("pointerdown", function (e) {
        var grab = e.target && e.target.closest ? e.target.closest("[data-bc-drag]") : null;
        if (!grab || (e.target.closest && e.target.closest("button"))) return;
        ds = {
          startY: e.clientY,
          startTime: Date.now(),
          dy: 0
        };
        dlg.style.transition = "none";
        try { if (grab.setPointerCapture) grab.setPointerCapture(e.pointerId); } catch (x) {}
      });
      dlg.addEventListener("pointermove", function (e) {
        if (!ds) return;
        var dy = e.clientY - ds.startY;
        if (dy < 0) dy = dy * 0.2;
        ds.dy = dy;
        dlg.style.transform = "translate3d(0," + dy + "px,0)";
      });
      var finishDrag = function () {
        if (!ds) return;
        var cur = ds;
        ds = null;
        var elapsed = Math.max(1, Date.now() - cur.startTime);
        var vel = cur.dy / elapsed;
        dlg.style.transition = "transform 240ms cubic-bezier(0.23, 1, 0.32, 1)";
        if (cur.dy > 84 || vel > 0.11) {
          haptic("selection");
          dlg.style.transform = "translate3d(0,100%,0)";
          setTimeout(function () {
            closeKind(kind);
            closeDialogElement(dlg);
            if (_lastApi) _lastApi.render();
            restoreFocusAfterClose();
          }, 180);
        } else {
          dlg.style.transform = "translate3d(0,0,0)";
        }
      };
      dlg.addEventListener("pointerup", finishDrag);
      dlg.addEventListener("pointercancel", finishDrag);
    }
  }

  function restoreFocusAfterClose() {
    var target = _lastOpener;
    _lastOpener = null;
    setTimeout(function () {
      try {
        if (target && target.isConnected && typeof target.focus === "function") {
          target.focus();
          return;
        }
        var doc = root.document;
        var fallback = doc && (doc.querySelector("#abgOverlay .bc-door-card") || doc.querySelector("#abgOverlay .bc-seg-btn"));
        if (fallback && typeof fallback.focus === "function") fallback.focus();
      } catch (e) {}
    }, 30);
  }

  function ensureDialog(kind) {
    var doc = root.document;
    if (!doc || !doc.body) return null;
    var id = _dialogIds[kind];
    var dlg = doc.getElementById ? doc.getElementById(id) : null;
    if (!dlg) {
      dlg = doc.createElement("dialog");
      dlg.id = id;
      dlg.className = "bc-dlg " + (kind === "intro" ? "bc-dlg-full" : "bc-dlg-sheet bc-dlg-" + kind) + " no-druglink smd-books-keep";
      dlg.setAttribute("data-own-motion", "");
      dlg.setAttribute("data-no-sheet-drag", "");
      if (kind !== "intro") {
        dlg.setAttribute("closedby", "any");
        dlg.setAttribute("aria-labelledby", kind === "settings" ? "bcSettingsTitle" : kind === "explain" ? "bcExplainTitle" : kind === "titles" ? "bcTitlesTitle" : "bcReportTitle");
      } else {
        dlg.setAttribute("aria-label", "How BugCompass works");
      }
      doc.body.appendChild(dlg);
      bindDialogEvents(dlg, kind);
    }
    return dlg;
  }

  function syncDialogs(api) {
    var doc = root.document;
    if (!doc || !doc.body) return;
    var active = activeDialogKind();

    /* Close inactive dialogs first */
    var kinds = ["intro", "settings", "explain", "titles", "report"];
    for (var i = 0; i < kinds.length; i++) {
      var k = kinds[i];
      if (k !== active) {
        var existing = doc.getElementById ? doc.getElementById(_dialogIds[k]) : null;
        if (existing && isDialogOpen(existing)) closeDialogElement(existing);
      }
    }

    if (!active) return;

    var dlg = ensureDialog(active);
    if (!dlg) return;

    /* Capture opener if not already inside a dialog */
    if (!isDialogOpen(dlg) && doc.activeElement && (!dlg.contains || !dlg.contains(doc.activeElement))) {
      _lastOpener = doc.activeElement;
    }

    var ctx = currentCtx();
    var alreadyOpen = isDialogOpen(dlg);

    if (active === "intro") {
      if (!alreadyOpen || !dlg.querySelector("#bcIntroTrack")) {
        dlg.innerHTML = renderIntroHtml();
        setupIntroEvents(dlg);
      }
    } else if (active === "settings") {
      if (alreadyOpen && dlg.querySelector("#bcSettingsTopWrap") && dlg.querySelector("#bcScopeList")) {
        /* Partial / in-place update: keeps switch & checkmark transitions smooth, preserves search focus & scrollTop */
        var siteBtns = dlg.querySelectorAll ? dlg.querySelectorAll("#bcSettingsSiteSec [data-bc='pick-site']") : [];
        var swBtn = dlg.querySelector ? dlg.querySelector("#bcSettingsLocalSec [data-bc='toggle-local']") : null;
        var footEl = dlg.querySelector ? dlg.querySelector("#bcLocalFoot") : null;
        if (siteBtns && siteBtns.length && swBtn && footEl) {
          var dataOn = abgDataFlagOn();
          for (var si = 0; si < siteBtns.length; si++) {
            var sBtn = siteBtns[si];
            var sAct = sBtn.getAttribute("data-site") === ctx.site;
            sBtn.classList.toggle("on", sAct);
            sBtn.setAttribute("aria-checked", sAct ? "true" : "false");
          }
          var swOn = !!(ctx.useLocal && dataOn);
          swBtn.classList.toggle("on", swOn);
          swBtn.setAttribute("aria-checked", swOn ? "true" : "false");
          swBtn.disabled = !dataOn;
          footEl.textContent = localNoteText(ctx, dataOn);
        } else {
          dlg.querySelector("#bcSettingsTopWrap").innerHTML = renderSettingsSiteAndToggleHtml(ctx);
        }
        var scopeBtns = dlg.querySelectorAll ? dlg.querySelectorAll("#bcScopeList [data-bc='pick-scope']") : [];
        if (scopeBtns && scopeBtns.length) {
          var dataOn2 = abgDataFlagOn();
          for (var ki = 0; ki < scopeBtns.length; ki++) {
            var kBtn = scopeBtns[ki];
            var kSel = kBtn.getAttribute("data-scope") === ctx.scope;
            kBtn.classList.toggle("on", kSel);
            kBtn.setAttribute("aria-checked", kSel ? "true" : "false");
            kBtn.disabled = !dataOn2;
          }
        } else {
          dlg.querySelector("#bcScopeList").innerHTML = renderScopeListInner(ctx);
        }
      } else {
        dlg.innerHTML = renderSettingsHtml(ctx);
      }
    } else if (active === "explain") {
      dlg.innerHTML = renderExplainHtml(ctx);
    } else if (active === "titles") {
      dlg.innerHTML = renderTitlesHtml();
    } else if (active === "report") {
      dlg.innerHTML = renderReportPreviewHtml(ctx);
    }

    if (!alreadyOpen) {
      openDialogElement(dlg);
      if (active === "intro") {
        setTimeout(function () {
          try {
            var sk = dlg.querySelector(".bc-intro-skip");
            if (sk) sk.focus();
          } catch (e) {}
        }, 25);
      } else if (active === "settings" && state.settingsFocus === "scope") {
        setTimeout(function () {
          try {
            var target = dlg.querySelector("#bcScopeSearch");
            if (target) {
              target.focus();
              if (target.scrollIntoView) target.scrollIntoView({ block: "center" });
            }
          } catch (e) {}
        }, 25);
      } else {
        try {
          var titleEl = dlg.querySelector(".bc-sheet-title");
          if (titleEl) {
            if (!titleEl.hasAttribute("tabindex")) titleEl.setAttribute("tabindex", "-1");
            titleEl.focus({ preventScroll: true });
          } else {
            if (!dlg.hasAttribute("tabindex")) dlg.setAttribute("tabindex", "-1");
            dlg.focus({ preventScroll: true });
          }
        } catch (e) {}
      }
    }
  }

  function closeAllDialogs() {
    var doc = root.document;
    if (!doc || !doc.getElementById) return;
    ["intro", "settings", "explain", "titles", "report"].forEach(function (k) {
      var dlg = doc.getElementById(_dialogIds[k]);
      if (dlg && isDialogOpen(dlg)) closeDialogElement(dlg);
    });
  }

  /* ------------------------------------------------------------------ Main Render --- */
  function render() {
    validateStoredState();
    var ctx = currentCtx();
    var navCls = state.navAnim === "x-pos" ? " bc-enter-x-pos" : state.navAnim === "x-neg" ? " bc-enter-x-neg" : "";
    var h = '<div class="bc"><div class="bc-main-shell">';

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

    h += '</div></div>';
    return h;
  }

  /* ------------------------------------------------------------------ Motion & Lifecycle Helpers --- */
  var animTimer = null;
  var countRaf = null;
  var lpTimer = null;
  var lpFired = false;

  function runHeroCountUp(arena) {
    if (countRaf) { try { root.cancelAnimationFrame(countRaf); } catch (e) {} countRaf = null; }
    var numEl = arena && arena.querySelector(".bc-hero-num");
    if (!numEl) return;
    var target = parseInt(numEl.getAttribute("data-target-num"), 10);
    if (isNaN(target)) return;
    if (prefersReducedMotion() || target === 0 || !root.requestAnimationFrame) {
      numEl.textContent = String(target);
      return;
    }
    var dur = 620;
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
        { transform: "translate3d(0,0,0) scale(1) rotate(0deg)", opacity: 1 },
        { transform: "translate3d(" + (dx * 0.45) + "px," + (dy * 0.45 - 30) + "px,0) scale(0.92) rotate(-10deg)", opacity: 0.96, offset: 0.45 },
        { transform: "translate3d(" + dx + "px," + dy + "px,0) scale(" + scale + ") rotate(12deg)", opacity: 0.25 }
      ], { duration: 360, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" });
      anim.onfinish = function () { if (clone.parentNode) clone.parentNode.removeChild(clone); };
    } else {
      setTimeout(function () { if (clone.parentNode) clone.parentNode.removeChild(clone); }, 380);
    }
  }

  function setupIntroEvents(dlg) {
    if (!dlg || dlg.__bcIntroTrackBound) return;
    var track = dlg.querySelector("#bcIntroTrack");
    if (!track) return;
    dlg.__bcIntroTrackBound = true;
    if (track.clientWidth && state.introSlide > 0) {
      track.scrollLeft = state.introSlide * track.clientWidth;
    }
    var scrollT = null;
    var parallaxRaf = null;
    track.addEventListener("scroll", function () {
      if (!prefersReducedMotion() && root.requestAnimationFrame && !parallaxRaf) {
        parallaxRaf = root.requestAnimationFrame(function () {
          parallaxRaf = null;
          var w = track.clientWidth || 1;
          var slides = track.querySelectorAll(".bc-intro-slide");
          for (var i = 0; i < slides.length; i++) {
            var sl = slides[i];
            var rel = (sl.offsetLeft - track.scrollLeft) / w;
            var px = Math.max(-1, Math.min(1, rel)) * 24;
            var arts = sl.querySelectorAll(".bc-parallax");
            for (var j = 0; j < arts.length; j++) {
              arts[j].style.transform = "translate3d(" + px.toFixed(1) + "px,0,0)";
            }
          }
        });
      }
      clearTimeout(scrollT);
      scrollT = setTimeout(function () {
        if (!track.clientWidth) return;
        var nextIdx = Math.round(track.scrollLeft / track.clientWidth);
        nextIdx = Math.max(0, Math.min(2, nextIdx));
        if (nextIdx !== state.introSlide) {
          state.introSlide = nextIdx;
          updateIntroControls(dlg, nextIdx);
        }
      }, 65);
    }, { passive: true });
  }

  function updateIntroControls(dlg, idx) {
    var dots = dlg.querySelectorAll(".bc-intro-dot");
    for (var i = 0; i < dots.length; i++) {
      var active = i === idx;
      dots[i].classList.toggle("on", active);
      dots[i].setAttribute("aria-current", active ? "true" : "false");
    }
    var slides = dlg.querySelectorAll(".bc-intro-slide");
    for (var s = 0; s < slides.length; s++) {
      slides[s].classList.toggle("on", s === idx);
    }
    var step = dlg.querySelector(".bc-intro-step");
    if (step) step.textContent = "How it works · " + (idx + 1) + " of 3";
    var nextBtn = dlg.querySelector(".bc-intro-next");
    if (nextBtn) {
      var isLast = idx === 2;
      var nextLbl = nextBtn.querySelector("span");
      (nextLbl || nextBtn).textContent = isLast ? "Start" : "Next";
      nextBtn.setAttribute("data-bc", isLast ? "intro-close" : "intro-next");
    }
    var live = dlg.querySelector("#bcIntroLive");
    if (live && INTRO_SLIDES[idx]) {
      live.textContent = "Card " + (idx + 1) + " of 3: " + INTRO_SLIDES[idx].title;
    }
  }

  function scrollIntroTrackTo(dlg, idx) {
    if (!dlg) return;
    var track = dlg.querySelector("#bcIntroTrack");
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
    updateIntroControls(dlg, state.introSlide);
  }

  function bindBodyEvents(bodyEl) {
    if (!bodyEl.__bcBodyBound) {
      bodyEl.__bcBodyBound = true;
      bodyEl.addEventListener("pointerdown", function (e) {
        var swipe = e.target && e.target.closest ? e.target.closest(".bc-swipe") : null;
        if (swipe) { swDragStart(swipe, e); return; }
        var card = e.target && e.target.closest ? e.target.closest("[data-bc-longpress]") : null;
        if (!card || (e.target.closest && e.target.closest("[data-bc='open-drug']"))) return;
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

    if (!_overlayObserverBound && root.document && root.document.getElementById) {
      var ov = root.document.getElementById("abgOverlay");
      if (ov && typeof root.MutationObserver === "function") {
        _overlayObserverBound = true;
        var mo = new root.MutationObserver(function () {
          if (!ov.classList.contains("on")) closeAllDialogs();
        });
        mo.observe(ov, { attributes: true, attributeFilter: ["class"] });
      }
    }
  }

  function mounted(bodyEl, api) {
    if (api) _lastApi = api;
    if (!bodyEl) return;

    bindBodyEvents(bodyEl);
    syncDialogs(api);
    runCartFlip(bodyEl);

    var arena = bodyEl.querySelector(".bc-arena.bc-anim-play");
    if (arena && state.animPending) {
      var key = arena.getAttribute("data-anim-key");
      state.animPlayedKey = key;
      state.animPending = false;
      runHeroCountUp(arena);
      clearTimeout(animTimer);
      animTimer = setTimeout(function () {
        if (arena) {
          arena.classList.remove("bc-anim-play");
          arena.classList.add("bc-anim-done");
        }
      }, 1700);
    }

    state.navAnim = null;
    state.cartBump = false;
    state.addedDrugId = null;
    state.armyAnimPending = false;
  }

  function click(e, api) {
    if (lpFired) { lpFired = false; return true; }
    var target = e.target;
    var b = target && target.closest ? target.closest("[data-bc]") : null;
    if (!b) return false;
    var act = b.getAttribute("data-bc");
    var ctx = currentCtx();
    var doc = root.document;

    /* Intro modal controls */
    if (act === "open-intro") {
      state.introOpen = true;
      state.introSlide = 0;
      syncDialogs(api);
      return true;
    }
    if (act === "intro-next") {
      var introDlg = doc && doc.getElementById && doc.getElementById(_dialogIds.intro);
      scrollIntroTrackTo(introDlg, state.introSlide + 1);
      return true;
    }
    if (act === "intro-dot") {
      var dotIdx = parseInt(b.getAttribute("data-idx"), 10) || 0;
      var introDlg2 = doc && doc.getElementById && doc.getElementById(_dialogIds.intro);
      scrollIntroTrackTo(introDlg2, dotIdx);
      return true;
    }
    if (act === "intro-close") {
      closeKind("intro");
      syncDialogs(api);
      restoreFocusAfterClose();
      return true;
    }

    /* Settings sheet */
    if (act === "open-settings") {
      state.settingsOpen = true;
      state.settingsFocus = b.getAttribute("data-focus") || "site";
      syncDialogs(api);
      return true;
    }
    if (act === "close-settings") {
      closeKind("settings");
      syncDialogs(api);
      restoreFocusAfterClose();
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
    if (act === "toggle-local") {
      state.useLocal = !state.useLocal;
      savePrefs();
      haptic("selection");
      api.render();
      return true;
    }
    if (act === "clear-scope-search") {
      state.scopeSearch = "";
      var scopeIn = doc && doc.getElementById && doc.getElementById("bcScopeSearch");
      var scopeList = doc && doc.getElementById && doc.getElementById("bcScopeList");
      var scopeClr = doc && doc.getElementById && doc.getElementById("bcScopeSearchClr");
      if (scopeIn) scopeIn.value = "";
      if (scopeClr) scopeClr.hidden = true;
      if (scopeList) scopeList.innerHTML = renderScopeListInner(ctx);
      if (scopeIn) scopeIn.focus();
      return true;
    }

    /* Titles sheet */
    if (act === "open-titles") {
      state.titlesOpen = true;
      syncDialogs(api);
      return true;
    }
    if (act === "close-titles") {
      closeKind("titles");
      syncDialogs(api);
      restoreFocusAfterClose();
      return true;
    }

    /* Report sheet + share/PDF */
    if (act === "share-report") {
      state.reportOpen = true;
      syncDialogs(api);
      return true;
    }
    if (act === "close-report") {
      closeKind("report");
      syncDialogs(api);
      restoreFocusAfterClose();
      return true;
    }
    if (act === "report-pdf") {
      exportBattleReport(ctx, api, "pdf");
      return true;
    }
    if (act === "report-share") {
      exportBattleReport(ctx, api, "share");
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

    /* Armoury search clear without replacing input */
    if (act === "clear-search") {
      state.search = "";
      var sIn = (api.root && api.root.querySelector("#bcSearch")) || (doc && doc.getElementById && doc.getElementById("bcSearch"));
      var sClr = (api.root && api.root.querySelector("#bcSearchClr")) || (doc && doc.getElementById && doc.getElementById("bcSearchClr"));
      var sRes = (api.root && api.root.querySelector("#bcArmouryResults")) || (doc && doc.getElementById && doc.getElementById("bcArmouryResults"));
      if (sIn) sIn.value = "";
      if (sClr) sClr.hidden = true;
      if (sRes) sRes.innerHTML = renderArmouryResults(ctx);
      else api.render();
      if (sIn) sIn.focus();
      return true;
    }

    if (act === "clear-wanted-search") {
      state.wantedSearch = "";
      var wIn = doc && doc.getElementById && doc.getElementById("bcWantedSearch");
      if (wIn) { wIn.value = ""; wIn.focus(); }
      applyWantedFilter(doc);
      return true;
    }

    if (act === "open-drug") {
      var agent = b.getAttribute("data-agent");
      closeAllDialogs();
      state.explainTarget = null;
      if (agent && api.openDrug) api.openDrug(agent);
      return true;
    }

    if (act === "open-org") {
      var oid = b.getAttribute("data-org");
      closeKind("explain");
      syncDialogs(api);
      if (oid) {
        if (api.openOrgId) api.openOrgId(oid);
        else if (api.openOrg) api.openOrg(Engine().getTargetInfo(oid).label || oid);
      }
      return true;
    }

    if (act === "toggle-cart") {
      var drugId = b.getAttribute("data-drug");
      var idx = state.cart.indexOf(drugId);
      state.undoBanner = null;
      state.hazardsExpanded = false;
      if (idx !== -1) {
        state.cart.splice(idx, 1);
        saveCart();
        state.cartBump = true;
        state.addedDrugId = null;
        haptic("light");
      } else {
        if (state.cart.length >= 4) {
          api.toast && api.toast("Cart holds up to 4 drugs (most infections need 1-2)");
          return true;
        }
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
        state.addedDrugId = drugId;
        haptic("success");
        playSound("tick");
        if (state.cart.length === 4 && api.toast) {
          api.toast("Most infections need only 1-2 drugs");
        }
      }
      api.render();
      return true;
    }

    if (act === "remove-cart") {
      var rId = b.getAttribute("data-drug");
      state.undoBanner = null;
      state.hazardsExpanded = false;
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
      var prevCart = state.cart.slice();
      state.undoBanner = prevCart.length ? { message: "Cart cleared", prevCart: prevCart } : null;
      state.hazardsExpanded = false;
      state.cart = [];
      saveCart();
      haptic("light");
      api.render();
      return true;
    }

    if (act === "toggle-hazards") {
      state.hazardsExpanded = !state.hazardsExpanded;
      haptic("selection");
      api.render();
      return true;
    }

    if (act === "remove-hazard-extras") {
      var keepId = b.getAttribute("data-keep") || "";
      var remRaw = b.getAttribute("data-remove") || "";
      var remList = remRaw ? remRaw.split(",").filter(Boolean) : [];
      if (!remList.length) return true;
      var prevCart = state.cart.slice();
      var keptMeta = Safety().getMeta(keepId);
      var keptName = keptMeta ? keptMeta.short : keepId;
      var remNames = remList.map(function (id) {
        var rm = Safety().getMeta(id);
        return rm ? rm.short : id;
      });
      var remNamesTxt = remNames.length > 1
        ? remNames.slice(0, -1).join(", ") + " and " + remNames[remNames.length - 1]
        : remNames[0];
      var doRemove = function () {
        state.cart = state.cart.filter(function (x) { return remList.indexOf(x) === -1; });
        state.hazardsExpanded = false;
        saveCart();
        api.render();
      };
      var doRestore = function () {
        state.cart = prevCart.slice();
        state.undoBanner = null;
        saveCart();
        api.render();
      };
      haptic("light");
      playSound("tick");
      var usedSmdUndo = false;
      try {
        if (root.SMD_undo && typeof root.SMD_undo.run === "function") {
          usedSmdUndo = root.SMD_undo.run({
            message: "Removed " + remNamesTxt,
            detail: "Kept " + keptName,
            perform: doRemove,
            restore: doRestore
          });
        }
      } catch (eUndo) { usedSmdUndo = false; }
      if (!usedSmdUndo) {
        state.undoBanner = {
          message: "Removed " + remNamesTxt + " (kept " + keptName + ")",
          prevCart: prevCart
        };
        doRemove();
        if (api && api.toast) api.toast("Removed " + remNamesTxt + " (kept " + keptName + ")");
        setTimeout(function () {
          if (state.undoBanner && state.undoBanner.prevCart === prevCart) {
            state.undoBanner = null;
            if (_lastApi) _lastApi.render();
          }
        }, 6000);
      }
      return true;
    }

    if (act === "undo-extras") {
      if (state.undoBanner && state.undoBanner.prevCart) {
        state.cart = state.undoBanner.prevCart.slice();
        state.undoBanner = null;
        saveCart();
        haptic("success");
        api.render();
      }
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
      var addIds = (b.getAttribute("data-add") || "").split(",").filter(Boolean);
      var remId = b.getAttribute("data-rem");
      var baseIds = (b.getAttribute("data-base") || "").split(",").filter(Boolean);
      var nextCart = baseIds.length ? baseIds.slice() : state.cart.slice();
      state.undoBanner = null;
      state.hazardsExpanded = false;
      if (mode === "swap" && remId) {
        var remAt = nextCart.indexOf(remId);
        nextCart = nextCart.filter(function (x) { return x !== remId; });
        var fresh = addIds.filter(function (x) { return nextCart.indexOf(x) === -1; });
        if (remAt === -1) remAt = nextCart.length;
        nextCart = nextCart.slice(0, remAt).concat(fresh, nextCart.slice(remAt));
      } else {
        addIds.forEach(function (x) { if (nextCart.indexOf(x) === -1) nextCart.push(x); });
      }
      state.cart = nextCart.slice(0, 4);
      if (state.explainTarget) state.explainDrugs = state.cart.slice();
      saveCart();
      state.animPending = true;
      state.animPlayedKey = null;
      haptic("light");
      playSound("tick");
      api.render();
      syncDialogs(api);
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

    if (act === "show-all-singles") { state["showAllSingles_" + (b.getAttribute("data-sec") || "e")] = true; state.showAllSingles = true; api.render(); return true; }
    if (act === "show-all-pairs") { state["showAllPairs_" + (b.getAttribute("data-sec") || "e")] = true; state.showAllPairs = true; api.render(); return true; }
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

    if (act === "start-war" || act === "start-war-drugs") {
      var rxList = act === "start-war-drugs"
        ? (b.getAttribute("data-drugs") || "").split(",").filter(Boolean)
        : state.cart.slice();
      if (act === "start-war-drugs" && rxList.length) {
        rxList.forEach(function (id) {
          if (state.cart.indexOf(id) === -1 && state.cart.length < 4) state.cart.push(id);
        });
        saveCart();
      }
      var openRx = function () { if (root.BC_RX && typeof root.BC_RX.open === "function") root.BC_RX.open({ drugs: rxList.slice(0, 4) }); };
      if (act !== "start-war" || !b.classList.contains("bc-swipe")) { openRx(); return true; }
      if (b.__busy) return true;
      /* A finished swipe, a keyboard press (detail 0) or an activation with no finger on the track
         (VoiceOver double tap) starts the war; a plain finger tap shows the swipe hint, and a second tap while the hint is up starts it too. */
      var swiped = b.__swiped;
      b.__swiped = false;
      if (!swiped && b.__dragEndAt && Date.now() - b.__dragEndAt < 500) return true;
      if (swiped || e.detail === 0 || !b.__downAt || Date.now() - b.__downAt > 1500) { swCommit(b, openRx); return true; }
      if (b.__hintAt && Date.now() - b.__hintAt < 2400) { b.__hintAt = 0; swCommit(b, openRx); return true; }
      swHint(b);
      return true;
    }

    if (act === "explain") {
      state.explainTarget = b.getAttribute("data-target");
      var dp = b.getAttribute("data-drugs") || "";
      state.explainDrugs = dp ? dp.split(",").filter(Boolean) : state.cart.slice();
      syncDialogs(api);
      return true;
    }

    if (act === "close-explain") {
      closeKind("explain");
      syncDialogs(api);
      restoreFocusAfterClose();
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
    var doc = root.document;
    var ctx = currentCtx();
    if (id === "bcWantedSearch") {
      state.wantedSearch = e.target.value || "";
      applyWantedFilter((api && api.root && api.root.ownerDocument) || doc);
      return true;
    }
    if (id === "bcSearch") {
      state.search = e.target.value || "";
      var clr = (api && api.root && api.root.querySelector("#bcSearchClr")) || (doc && doc.getElementById && doc.getElementById("bcSearchClr"));
      if (clr) clr.hidden = !state.search.trim();
      var resEl = (api && api.root && api.root.querySelector("#bcArmouryResults")) || (doc && doc.getElementById && doc.getElementById("bcArmouryResults"));
      if (resEl) resEl.innerHTML = renderArmouryResults(ctx);
      return true;
    }
    if (id === "bcScopeSearch") {
      state.scopeSearch = e.target.value || "";
      var clr2 = doc && doc.getElementById && doc.getElementById("bcScopeSearchClr");
      if (clr2) clr2.hidden = !state.scopeSearch.trim();
      var listEl = doc && doc.getElementById && doc.getElementById("bcScopeList");
      if (listEl) listEl.innerHTML = renderScopeListInner(ctx);
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ Scoped CSS (.bc-* & Top-Layer .bc-dlg) --- */
  var css = [
    "@media (max-width:420px){html #abgOverlay.abg-pro.abg:not(#_) .abg-tabs:has([data-tab='compass']){gap:14px;padding:0 16px}html #abgOverlay.abg-pro.abg:not(#_) .abg-tabs:has([data-tab='compass']) .abg-tab{font-size:14px}}",
    ".bc,.bc-dlg{--glass:rgba(255,255,255,.58);--glass-rim:rgba(255,255,255,.85);--glass-hi:rgba(255,255,255,.95);--glass-shadow:0 8px 24px -6px rgba(7,19,24,.16),0 1px 2px rgba(7,19,24,.08);--bc-ease:cubic-bezier(0.23,1,0.32,1);--bc-spring:cubic-bezier(0.22,1,0.36,1);--bc-spring-snappy:cubic-bezier(0.22,1,0.36,1);--bg:#F7FAFC;--panel:#FFFFFF;--ink:#071318;--ink2:#0D1D23;--mut:#56687D;--line:#D8E1EA;--tl:#0E6E63;--tls:#E3F1EE;--track:#E9EEF3;--f:var(--sans,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif);--green:#1C7A4A;--green-bg:#E7F5EC;--green-line:#AEDCC1;--yellow:#92620A;--yellow-bg:#FDF2DE;--yellow-line:#F0D49B;--red:#AB1C2C;--red-bg:#FBE7E9;--red-line:#EFA9B1;font-family:var(--f);-webkit-tap-highlight-color:transparent}",
    "body.dark .bc,body.dark .bc-dlg{--glass:rgba(22,42,50,.52);--glass-rim:rgba(255,255,255,.14);--glass-hi:rgba(255,255,255,.18);--glass-shadow:0 10px 28px -8px rgba(0,0,0,.6),0 1px 2px rgba(0,0,0,.4);--bg:#071318;--panel:#0D1D23;--ink:#F4F8F9;--ink2:#D4E1E5;--mut:#93A8B0;--line:#1F353D;--tl:#42CDB5;--tls:#113137;--track:#142830;--green:#4DD68C;--green-bg:#0A2218;--green-line:#1A4A30;--yellow:#F0C060;--yellow-bg:#1E1800;--yellow-line:#3A2E00;--red:#F4877D;--red-bg:#2C1619;--red-line:#5A232B;color-scheme:dark}",
    "@supports (transition-timing-function:linear(0,1)){.bc,.bc-dlg{--bc-spring:linear(0,0.009,0.035 2.1%,0.141,0.281 6.7%,0.723 12.9%,0.938 16.7%,1.017,1.077,1.121,1.149 24.3%,1.159,1.163,1.161,1.154 29.9%,1.129 32.8%,1.051 39.6%,1.017 43.1%,0.991,0.977 51%,0.974 53.8%,0.975 57.1%,0.997 69.8%,1.003 76.9%,1.004 83.8%,1);--bc-spring-snappy:linear(0,0.012,0.048 2.2%,0.188 4.8%,0.779 11.9%,0.985 15.8%,1.069 19.3%,1.091 22.1%,1.079 25.8%,1.018 33.4%,0.992 39.6%,0.99 45%,1.001 60%,1)}}",
    ".bc{display:flex;flex-direction:column;gap:12px;padding-bottom:calc(104px + env(safe-area-inset-bottom,0px));min-width:0;max-width:100%;position:relative}",
    ".bc *,.bc-dlg *{box-sizing:border-box}",
    /* :where() = zero specificity, so .bc-swipe (pan-y) and the sheet grab/head (none) keep their own touch-action;
       at (0,1,1) this rule made them "manipulation" and Android cancelled every drag (owner 2026-12-15). */
    ":where(.bc,.bc-dlg) :where(button,[role='button']){touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}",
    ".bc button:focus-visible,[data-bc]:focus-visible,.bc-dlg button:focus-visible,.bc-intro-track:focus-visible{outline:2px solid var(--tl);outline-offset:2px}",
    ".bc-main-shell{display:flex;flex-direction:column;gap:12px}",
    ".bc-stage{display:flex;flex-direction:column;gap:12px}",
    ".bc-stage.bc-enter-x-pos{animation:bcSlidePos 240ms var(--bc-ease) both}",
    ".bc-stage.bc-enter-x-neg{animation:bcSlideNeg 240ms var(--bc-ease) both}",
    "@keyframes bcSlidePos{from{opacity:0;transform:translateX(20px)}to{opacity:1;transform:none}}",
    "@keyframes bcSlideNeg{from{opacity:0;transform:translateX(-20px)}to{opacity:1;transform:none}}",

    /* 3D Character Art & Floor Shadow (no boxes) */
    ".bc-art3d{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none}",
    ".bc-art-img{display:block;width:100%;height:100%;object-fit:contain;position:relative;z-index:1}",
    ".bc-art-fb{display:inline-flex;align-items:center;justify-content:center;width:100%;height:100%;position:relative;z-index:1}",
    ".bc-art-fb[hidden]{display:none!important}",
    ".bc-floor-shadow{position:absolute;left:16%;right:16%;bottom:3%;height:15%;border-radius:50%;background:radial-gradient(ellipse at center,rgba(7,19,24,0.22) 0%,rgba(7,19,24,0) 72%);pointer-events:none;z-index:0}",
    "body.dark .bc-floor-shadow{background:radial-gradient(ellipse at center,rgba(0,0,0,0.48) 0%,rgba(0,0,0,0) 72%)}",
    ".bc-breathe .bc-art-img{animation:bcBreathe 2.8s ease-in-out calc(var(--b-phase,0) * -0.45s) 3}",
    "@keyframes bcBreathe{0%,100%{transform:scale(1)}50%{transform:scale(1.025)}}",
    ".bc-shield-wall{position:absolute;inset:0;z-index:2;display:flex;align-items:flex-end;justify-content:flex-end;padding:2px;pointer-events:none}",
    ".bc-shield-wall svg{width:28px;height:28px;color:var(--tl);background:var(--panel);border-radius:50%;padding:3px;border:1.5px solid var(--tl)}",
    ".bc-art-fog-img{opacity:0.58;filter:blur(1.6px) saturate(0.7)}",
    ".bc-fog-veil{position:absolute;inset:8%;z-index:2;border-radius:50%;background:rgba(244,248,249,0.34);pointer-events:none}",
    "body.dark .bc-fog-veil{background:rgba(7,19,24,0.42)}",

    /* Top-Layer <dialog> Modals & Sheets (use inset + auto sizing so html zoom:0.95 still fills 100%) */
    "dialog.bc-dlg{border:0;padding:0;background:var(--panel);color:var(--ink);overscroll-behavior:contain}",
    "dialog.bc-dlg::backdrop{background:rgba(7,19,24,0.58);overflow:hidden;overscroll-behavior:contain}",
    "dialog.bc-dlg:not([open]){display:none}",
    "dialog.bc-dlg.bc-dlg-fallback{position:fixed;z-index:2100}",
    "dialog.bc-dlg-sheet{position:fixed;inset:auto 0 0 0;margin:0;width:auto;max-width:none;max-height:88%;border-radius:18px 18px 0 0;overflow:hidden;box-shadow:0 -10px 32px rgba(7,19,24,0.22);animation:bcSheetUp 240ms var(--bc-spring-snappy) both}",
    "dialog.bc-dlg-sheet[open]{display:flex;flex-direction:column}",
    "dialog.bc-dlg-settings{background:var(--bg)}",
    "body.dark dialog.bc-dlg-settings{border-top:1px solid var(--line);box-shadow:0 -12px 36px rgba(0,0,0,0.55)}",
    "@media (min-width:700px){dialog.bc-dlg-settings{inset:0;margin:auto;border-radius:18px;width:min(560px,92%);max-width:560px;max-height:min(86dvh,780px);box-shadow:0 24px 64px -12px rgba(7,19,24,0.26)}body.dark dialog.bc-dlg-settings{border:1px solid var(--line);box-shadow:0 24px 64px -12px rgba(0,0,0,0.68)}}",
    "@media (min-width:820px){dialog.bc-dlg-sheet:not(.bc-dlg-settings){inset:0;margin:auto;border-radius:16px;width:min(600px,92%);max-width:600px;max-height:min(88dvh,760px)}}",
    "@keyframes bcSheetUp{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:translateY(0)}}",
    ".bc-sheet-chrome{flex:0 0 auto;position:sticky;top:0;z-index:3;background:var(--panel);padding:8px 18px 0;border-bottom:1px solid var(--line)}",
    ".bc-dlg-settings .bc-sheet-chrome{background:var(--bg);padding:6px 16px 0;border-bottom:1px solid rgba(7,19,24,0.08)}",
    "body.dark .bc-dlg-settings .bc-sheet-chrome{border-bottom-color:var(--line)}",
    ".bc-sheet-grab-hit{padding:2px 0 8px;display:flex;justify-content:center;touch-action:none;cursor:grab}",
    ".bc-sheet-grab{width:36px;height:4px;border-radius:999px;background:rgba(7,19,24,0.18)}",
    "body.dark .bc-sheet-grab{background:rgba(244,248,249,0.22)}",
    ".bc-sheet-head{display:flex;align-items:center;gap:12px;padding-bottom:10px;touch-action:none}",
    ".bc-dlg-settings .bc-sheet-head{align-items:flex-start;padding-bottom:12px}",
    ".bc-sheet-bug{flex:none;display:flex;align-items:center;justify-content:center}",
    ".bc-sheet-titles{flex:1;min-width:0}",
    ".bc-sheet-title{margin:0;font:700 17px/1.2 var(--f);color:var(--ink)}",
    ".bc-sheet-title:focus{outline:none}",
    ".bc-dlg-settings .bc-sheet-title{font:600 20px/1.2 var(--f);letter-spacing:-0.02em}",
    ".bc-sheet-sub{font:500 12.5px/1.35 var(--f);color:var(--mut);margin-top:2px}",
    ".bc-dlg-settings .bc-sheet-sub{font:400 13.5px/1.35 var(--f);margin-top:3px}",
    ".bc-sheet-close{position:relative;width:32px;height:32px;border:0;border-radius:999px;background:rgba(7,19,24,0.07);color:var(--ink2);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none;transition:transform 120ms var(--bc-ease),background 140ms var(--bc-ease)}",
    ".bc-sheet-close::after{content:'';position:absolute;inset:-6px}",
    ".bc-sheet-close:active{transform:scale(0.92);background:rgba(7,19,24,0.13)}",
    "body.dark .bc-sheet-close{background:rgba(244,248,249,0.12);color:var(--ink2)}",
    "body.dark .bc-sheet-close:active{background:rgba(244,248,249,0.2)}",
    ".bc-sheet-close:focus{outline:none}",
    ".bc-sheet-close:focus-visible{outline:2px solid var(--tl);outline-offset:2px}",
    ".bc-sheet-close svg{width:14px;height:14px}",
    ".bc-sheet-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:14px 18px calc(22px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:14px}",
    ".bc-settings-sheet{padding:18px 16px 22px;gap:22px;overflow-x:hidden}",
    ".bc-settings-top{display:flex;flex-direction:column;gap:22px}",
    ".bc-sheet-sec h4{margin:0 0 8px;font:600 13px var(--f);color:var(--mut)}",
    ".bc-settings-sheet .bc-set-hdr{margin:0 0 7px;padding:0 16px;font:500 13px/1.3 var(--f);color:var(--mut);letter-spacing:0}",
    ".bc-sheet-foot{flex:0 0 auto;background:var(--bg);border-top:1px solid rgba(7,19,24,0.08);padding:10px 16px calc(12px + env(safe-area-inset-bottom,0px))}",
    "body.dark .bc-sheet-foot{border-top-color:var(--line)}",
    ".bc-sheet-foot .bc-btn-pri{width:100%;min-height:48px;border-radius:12px;font:600 16px var(--f)}",
    ".bc-sheet-sec ul{margin:0;padding-left:18px;font:500 13.5px/1.5 var(--f);color:var(--ink)}",
    ".bc-pd-list{list-style:none!important;padding-left:0!important;display:flex;flex-direction:column;gap:8px}",
    ".bc-pd-list li{padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg)}",
    ".bc-pd-row{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-pd-why{font:500 13px/1.4 var(--f);color:var(--ink2);margin-top:4px}",
    ".bc-pd-loc{font:500 12px var(--f);color:var(--mut);margin-top:3px;font-variant-numeric:tabular-nums}",
    ".bc-sheet-acts{display:flex;gap:8px;padding-top:4px}.bc-sheet-acts button{flex:1}",

    /* Full-Screen Top-Layer Intro Modal (fits 100dvh at 375x667, 390x844, 820x1180 with zero scroll) */
    "dialog.bc-dlg-full{position:fixed;inset:0;margin:0;width:auto;max-width:none;height:auto;max-height:none;border-radius:0;background:var(--bg);overflow:hidden}",
    "dialog.bc-dlg-full[open]{display:flex;flex-direction:column}",
    ".bc-intro{width:100%;max-width:560px;height:100%;margin:0 auto;padding:calc(10px + env(safe-area-inset-top,0px)) 18px calc(14px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}",
    ".bc-intro-top{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-intro-step{font:600 13px var(--f);color:var(--mut);font-variant-numeric:tabular-nums}",
    ".bc-intro-skip{min-height:44px;min-width:56px}",
    ".bc-intro-track{flex:1 1 auto;min-height:0;display:flex;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;touch-action:pan-y;scrollbar-width:none;-webkit-overflow-scrolling:touch;scroll-behavior:smooth}",
    ".bc-intro-track::-webkit-scrollbar{display:none}",
    ".bc-intro-slide{flex:0 0 100%;height:100%;scroll-snap-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:4px 6px;gap:clamp(10px,2.4dvh,22px);overflow:hidden}",
    ".bc-intro-scene{width:100%;max-width:340px;height:clamp(146px,31dvh,240px);display:flex;align-items:center;justify-content:center;gap:14px;position:relative}",
    ".bc-iscene-cart{flex-direction:column;gap:8px}",
    ".bc-iscene-pair{display:flex;align-items:flex-end;justify-content:center;gap:4px}",
    ".bc-iscene-pair .bc-art3d{width:clamp(108px,21dvh,172px)!important;height:clamp(108px,21dvh,172px)!important}",
    ".bc-iscene-battle .bc-art3d{width:clamp(100px,19dvh,156px)!important;height:clamp(100px,19dvh,156px)!important}",
    ".bc-iscene-wanted .bc-iscene-posters .bc-art3d{width:clamp(54px,11dvh,86px)!important;height:clamp(54px,11dvh,86px)!important}",
    ".bc-iscene-wanted .bc-iscene-king .bc-art3d{width:clamp(112px,22dvh,176px)!important;height:clamp(112px,22dvh,176px)!important}",
    ".bc-iscene-tray{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:10px;background:var(--panel);border:1px solid var(--tl);color:var(--ink);font:600 12.5px var(--f)}",
    ".bc-iscene-tray svg{width:15px;height:15px;color:var(--tl)}",
    ".bc-iscene-b1,.bc-iscene-b2{display:flex;flex-direction:column;align-items:center;gap:6px}",
    ".bc-iscene-tag{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:6px;font:600 12px var(--f)}",
    ".bc-iscene-tag svg{width:12px;height:12px}",
    ".bc-iscene-tag.exp{background:var(--green-bg);color:var(--green)}",
    ".bc-iscene-bubble{background:var(--panel);border:1px solid var(--red-line);border-radius:8px;padding:4px 9px;font:600 11.5px var(--f);color:var(--ink)}",
    ".bc-iscene-wanted{justify-content:space-evenly}",
    ".bc-iscene-posters{display:flex;flex-direction:column;gap:4px;padding:4px}",
    ".bc-iscene-arrow{transform:rotate(-90deg);color:var(--tl);display:flex}.bc-iscene-arrow svg{width:20px;height:20px}",
    ".bc-iscene-king{display:flex;flex-direction:column;align-items:center;gap:6px}",
    ".bc-intro-copy{display:flex;flex-direction:column;align-items:center;gap:6px}",
    ".bc-intro-slide.on .bc-intro-copy{animation:bcTextUp 300ms var(--bc-ease) both}",
    "@keyframes bcTextUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}",
    ".bc-intro-h{margin:0;font:700 clamp(19px,3.1dvh,25px)/1.2 var(--f);color:var(--ink);letter-spacing:-0.015em}",
    ".bc-intro-p{margin:0;font:500 clamp(13.5px,2.1dvh,15.5px)/1.45 var(--f);color:var(--mut);max-width:34ch}",
    ".bc-intro-foot{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:6px}",
    ".bc-intro-dots{display:flex;align-items:center;gap:4px}",
    ".bc-intro-dot{min-width:30px;min-height:44px;padding:0 4px;border:0;background:none;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
    ".bc-intro-dot span{display:block;width:20px;height:8px;border-radius:999px;background:var(--line);border:1px solid var(--mut);clip-path:inset(0 6px 0 6px round 999px);transition:clip-path 220ms var(--bc-ease),background 180ms var(--bc-ease)}",
    ".bc-intro-dot.on span{background:var(--tl);border-color:var(--tl);clip-path:inset(0 0 0 0 round 999px)}",
    /* Liquid Glass intro (owner 2026-12-13): captions float as glass over a soft tinted stage, so the
       material has something to refract; a top rim highlight reads as light catching the edge. */
    ".bc-glass{background:var(--glass);-webkit-backdrop-filter:blur(18px) saturate(180%);backdrop-filter:blur(18px) saturate(180%);border:1px solid var(--glass-rim);box-shadow:inset 0 1px 0 var(--glass-hi),var(--glass-shadow)}",
    ".bc-intro-scene::before{content:'';position:absolute;inset:-10% -8% -6%;z-index:0;pointer-events:none;background:radial-gradient(closest-side at 30% 58%,rgba(66,205,181,.22),rgba(66,205,181,0)),radial-gradient(closest-side at 72% 46%,rgba(214,92,132,.15),rgba(214,92,132,0))}",
    ".bc-intro-scene>*{position:relative;z-index:1}",
    ".bc-iscene-b1,.bc-iscene-b2,.bc-iscene-king{gap:0}",
    ".bc-iscene-tag,.bc-iscene-bubble{margin-top:-20px;display:inline-flex;align-items:center;gap:8px;padding:9px 15px 9px 10px;border-radius:999px;font:600 14px/1 var(--f);letter-spacing:-0.01em;color:var(--ink);white-space:nowrap}",
    ".bc-iscene-tag.exp,.bc-iscene-tag.bc-glass-king{background:var(--glass);color:var(--ink)}",
    ".bc-glass-ic{display:inline-flex;width:22px;height:22px;border-radius:50%;align-items:center;justify-content:center;background:var(--green);color:#fff;font-style:normal;flex:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}.bc-glass-ic svg{width:12px;height:12px}",
    ".bc-glass-king .bc-glass-ic{background:#C9952B}",
    ".bc-iscene-bubble{padding-left:13px}.bc-glass-dot{width:8px;height:8px;border-radius:50%;background:var(--red);flex:none;box-shadow:0 0 0 3px rgba(214,60,80,.16)}",
    ".bc-iscene-tray{border-radius:999px;padding:9px 15px;font:600 14px/1 var(--f)}",
    ".bc-intro-skip{min-height:36px;padding:0 16px;border-radius:999px;color:var(--ink2);font:600 14px var(--f);cursor:pointer;transition:transform 100ms var(--bc-ease)}.bc-intro-skip:active{transform:scale(.96)}",
    ".bc-intro-dots{padding:0 6px;border-radius:999px;gap:0}",
    ".bc-intro-dot{min-width:26px}",
    ".bc-intro-next{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:10px;min-width:148px;height:54px;padding:0 22px 0 28px;border:0;border-radius:999px;overflow:hidden;cursor:pointer;background:#0F6E60;color:#fff;font:600 16.5px var(--f);letter-spacing:-0.01em;box-shadow:inset 0 1px 0 rgba(255,255,255,.32),inset 0 -1px 0 rgba(0,0,0,.18),0 12px 28px -10px rgba(15,110,96,.65),0 2px 4px rgba(15,110,96,.25);transition:transform 110ms var(--bc-ease),box-shadow 110ms var(--bc-ease)}",
    ".bc-intro-next::before{content:'';position:absolute;inset:1px 1px 50%;border-radius:999px 999px 0 0;background:linear-gradient(rgba(255,255,255,.16),rgba(255,255,255,0));pointer-events:none}",
    ".bc-intro-next:active{transform:scale(.97);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 6px 16px -8px rgba(15,110,96,.6)}",
    ".bc-intro-next-ic{display:inline-flex;transform:rotate(-90deg);font-style:normal}.bc-intro-next-ic svg{width:18px;height:18px}",
    "body.dark .bc .bc-intro-next{background:#42CDB5;color:#071318;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 12px 28px -12px rgba(66,205,181,.5)}",
    "@media (prefers-reduced-transparency:reduce){.bc-glass{background:var(--panel);-webkit-backdrop-filter:none;backdrop-filter:none}}",

    /* Top Bar & Single-Row Settings Bar (375-390px safe) */
    ".bc-top-bar{display:flex;flex-direction:column;gap:8px}",
    ".bc-top-icons{display:flex;gap:6px;flex:none}" +
    ".bc-icon-btn{position:relative;width:44px;height:44px;min-height:44px;padding:0;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--ink2);display:inline-flex;align-items:center;justify-content:center;flex:none;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .12s cubic-bezier(.23,1,.32,1)}" +
    ".bc-icon-btn:active{transform:scale(.96)}.bc-icon-btn svg{width:20px;height:20px}" +
    ".bc-icon-btn:focus-visible{outline:2px solid var(--tl);outline-offset:2px}" +
    ".bc-icon-dot{position:absolute;top:8px;right:8px;width:7px;height:7px;border-radius:50%;background:var(--tl)}" +
    ".bc-ctx-line{display:block;margin:6px 0 0;padding:4px 0;min-height:32px;border:0;background:none;color:var(--mut);font:500 12.5px var(--f);text-align:left;cursor:pointer}" +
    ".bc-top-row .bc-seg{flex:1;min-width:0}" +
    ".bc-top-row{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-top-row-doors{padding:2px 2px 0}",
    ".bc-brand-sub{font:500 13px var(--f);color:var(--mut)}",
    ".bc-how-link{min-height:44px;padding:6px 0;border:0;background:none;color:var(--tl);font:600 13px var(--f);cursor:pointer;white-space:nowrap;flex:none;text-decoration:underline;text-underline-offset:3px}",
    ".bc-seg{flex:1;display:flex;background:var(--track);padding:3px;border-radius:10px;gap:3px}",
    ".bc-seg-sm{flex:none;width:auto}",
    ".bc-seg-btn{flex:1;min-height:40px;padding:6px 10px;border:0;border-radius:7px;background:transparent;color:var(--ink2);font:600 13.5px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .16s var(--bc-ease),color .16s var(--bc-ease),transform 120ms var(--bc-ease)}",
    ".bc-seg-btn:active{transform:scale(0.97)}",
    ".bc-seg-btn.on{background:var(--panel);color:var(--ink);box-shadow:0 1px 2px rgba(7,19,24,0.12)}",
    ".bc-cnt{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--tl);color:#fff;font:700 11px var(--f);font-variant-numeric:tabular-nums}",
    "body.dark .bc-cnt{color:#071318}",
    ".bc-settings-row{display:flex;align-items:center;gap:6px;flex-wrap:nowrap;min-width:0;max-width:100%}",
    ".bc-set-chip{flex:1 1 0;min-width:0;min-height:44px;padding:6px 8px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink);font:500 12.5px/1.25 var(--f);display:inline-flex;align-items:center;justify-content:space-between;gap:4px;cursor:pointer;text-align:left;overflow:hidden;transition:border-color 150ms var(--bc-ease),transform 120ms var(--bc-ease)}",
    ".bc-set-chip:active{transform:scale(0.98)}",
    ".bc-set-chip.on{border-color:var(--tl);background:var(--tls)}",
    ".bc-set-k{color:var(--mut);flex:none}",
    ".bc-set-chip b{font-weight:600;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto;min-width:0}",
    ".bc-set-chev{display:inline-flex;color:var(--mut);flex:none}.bc-set-chev svg{width:14px;height:14px}",
    ".bc-set-icon{flex:0 0 44px;width:44px;height:44px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:transform 120ms var(--bc-ease)}",
    ".bc-set-icon:active{transform:scale(0.96)}.bc-set-icon svg{width:17px;height:17px}",

    /* Door Choice Screen */
    ".bc-doors{display:flex;flex-direction:column;gap:14px;padding-top:4px}",
    ".bc-doors-head{display:flex;flex-direction:column;gap:4px;padding:0 2px}",
    ".bc-doors-q{margin:0;font:700 22px/1.2 var(--f);color:var(--ink)}",
    ".bc-doors-sub{margin:0;font:500 13.5px/1.4 var(--f);color:var(--mut)}",
    ".bc-door-grid{display:grid;grid-template-columns:1fr;gap:12px}",
    "@media (min-width:640px){.bc-door-grid{grid-template-columns:1fr 1fr}}",
    ".bc-door-card{display:flex;align-items:center;gap:14px;padding:16px;border:1px solid var(--line);border-radius:16px;background:var(--panel);color:var(--ink);text-align:left;cursor:pointer;min-height:112px;transition:border-color 180ms var(--bc-ease),transform 130ms var(--bc-ease)}",
    ".bc-door-card:active{transform:scale(0.985)}",
    "@media (hover:hover) and (pointer:fine){.bc-door-card:hover,.bc-drug-card:hover,.bc-poster:hover{border-color:var(--tl)}}",
    ".bc-door-art{flex:none;display:flex;align-items:center;justify-content:center}",
    ".bc-door-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}",
    ".bc-door-top{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".bc-door-kicker{font:600 12px var(--f);color:var(--tl)}",
    ".bc-door-pill{padding:2px 8px;border-radius:999px;background:var(--tls);color:var(--tl);font:600 11.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-door-title{font:700 17px/1.25 var(--f);color:var(--ink)}",
    ".bc-door-desc{font:500 13px/1.4 var(--f);color:var(--mut)}",

    /* Settings Sheet Controls (iOS grouped inset lists) */
    ".bc-set-group{background:var(--panel);border:1px solid rgba(7,19,24,0.08);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}",
    "body.dark .bc-set-group{border-color:var(--line)}",
    ".bc-set-row{position:relative;width:100%;min-height:48px;padding:11px 14px 11px 16px;border:0;border-radius:0;background:transparent;color:var(--ink);display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer;text-align:left;transition:background 110ms var(--bc-ease)}",
    ".bc-set-group > .bc-set-row + .bc-set-row::before{content:'';position:absolute;top:0;left:16px;right:0;height:1px;background:rgba(7,19,24,0.08);pointer-events:none}",
    "body.dark .bc-set-group > .bc-set-row + .bc-set-row::before{background:var(--line)}",
    ".bc-set-row:active{background:var(--track)}",
    "@media (hover:hover) and (pointer:fine){.bc-set-row:hover{background:rgba(7,19,24,0.03)}body.dark .bc-set-row:hover{background:rgba(244,248,249,0.04)}}",
    ".bc-set-row:focus-visible{outline:2px solid var(--tl);outline-offset:-2px;z-index:1}",
    ".bc-set-row.on{background:rgba(14,110,99,0.045)}",
    "body.dark .bc-set-row.on{background:rgba(66,205,181,0.08)}",
    ".bc-site-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}",
    ".bc-site-title{font:500 15px/1.3 var(--f);color:var(--ink)}",
    ".bc-site-opt.on .bc-site-title{font-weight:600}",
    ".bc-site-sub{font:400 13px/1.3 var(--f);color:var(--mut)}",
    ".bc-site-trail{display:inline-flex;align-items:center;gap:10px;flex:none}",
    ".bc-site-hr{display:inline-flex;align-items:center;gap:5px;font:500 12.5px/1 var(--f);color:var(--yellow);white-space:nowrap}",
    ".bc-site-hr-dot{width:6px;height:6px;border-radius:50%;background:var(--yellow);flex:none}",
    ".bc-row-chk{width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;color:var(--tl);flex:none;opacity:0;transform:scale(0.82);transition:transform 180ms var(--bc-spring-snappy),opacity 140ms var(--bc-ease)}",
    ".bc-row-chk svg{width:16px;height:16px}",
    ".bc-set-row.on .bc-row-chk{opacity:1;transform:scale(1)}",
    ".bc-switch-row{min-height:50px;padding:10px 14px 10px 16px}",
    ".bc-switch-row:active{background:transparent}",
    ".bc-switch-txt{flex:1;min-width:0;font:500 15px/1.3 var(--f);color:var(--ink)}",
    ".bc-switch-track{position:relative;width:50px;height:30px;border-radius:999px;background:rgba(120,120,128,0.22);border:0;transition:background 180ms var(--bc-ease);flex:none}",
    "body.dark .bc-switch-track{background:rgba(120,120,128,0.34)}",
    ".bc-switch-thumb{position:absolute;top:2px;left:2px;width:26px;height:26px;border-radius:50%;background:#FFFFFF;box-shadow:0 2px 5px rgba(0,0,0,0.2),0 1px 1px rgba(0,0,0,0.08);transition:transform 190ms var(--bc-spring-snappy)}",
    ".bc-switch.on .bc-switch-track{background:var(--tl)}",
    ".bc-switch.on .bc-switch-thumb{transform:translateX(20px)}",
    ".bc-switch:disabled{opacity:.5;cursor:not-allowed}",
    ".bc-set-foot{margin:7px 0 0;padding:0 16px;font:400 12.5px/1.45 var(--f);color:var(--mut)}",
    ".bc-search-wrap.bc-scope-search{margin-bottom:12px;background:rgba(7,19,24,0.065);border:0;padding:2px 8px 2px 12px}",
    "body.dark .bc-search-wrap.bc-scope-search{background:rgba(244,248,249,0.09)}",
    ".bc-search-wrap.bc-scope-search:focus-within{box-shadow:none;background:rgba(7,19,24,0.09)}",
    "body.dark .bc-search-wrap.bc-scope-search:focus-within{background:rgba(244,248,249,0.13)}",
    ".bc-scope-search .bc-search-in:focus-visible{outline:none}",
    ".bc-scope-search .bc-search-clr{position:relative;width:26px;height:26px;border-radius:999px;background:rgba(7,19,24,0.12);color:var(--ink2)}",
    ".bc-scope-search .bc-search-clr::after{content:'';position:absolute;inset:-9px}",
    "body.dark .bc-scope-search .bc-search-clr{background:rgba(244,248,249,0.18)}",
    ".bc-scope-list{display:flex;flex-direction:column;gap:16px}",
    ".bc-scope-grp{display:flex;flex-direction:column}",
    ".bc-scope-grp-h{font:500 12.5px/1.3 var(--f);color:var(--mut);padding:0 16px 6px}",
    ".bc-scope-lbl{flex:1;min-width:0;font:500 15px/1.35 var(--f);color:var(--ink)}",
    ".bc-scope-item.on .bc-scope-lbl{font-weight:600}",
    ".bc-scope-item:disabled{opacity:.5;cursor:not-allowed}",
    ".bc-scope-empty{padding:20px 16px;text-align:center;font:400 14px/1.4 var(--f);color:var(--mut)}",

    /* Search (16px prevents iOS zoom) */
    ".bc-search-wrap{display:flex;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:4px 10px;min-height:44px;transition:border-color 140ms ease}",
    ".bc-wanted>.bc-search-wrap{margin-bottom:8px}",
    ".bc-search-wrap:focus-within{border-color:color-mix(in srgb,var(--ink) 32%,var(--line))}",
    ".bc-search-ic{display:flex;color:var(--mut)}.bc-search-ic svg{width:16px;height:16px}",
    ".bc-search-in{flex:1;min-width:0;border:0;background:none;color:var(--ink);font:500 16px/1.3 var(--f);padding:7px 0;outline:none;box-shadow:none}",
    ".bc-search-in:focus,.bc-search-in:focus-visible{border:0;outline:none;box-shadow:none}",
    ".bc-search-in::-webkit-search-cancel-button{display:none;-webkit-appearance:none}",
    ".bc-search-in::placeholder{color:var(--mut);font-size:14px}",
    ".bc-search-clr{border:0;background:var(--track);color:var(--ink);width:36px;height:36px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
    ".bc-search-clr[hidden]{display:none}",
    ".bc-search-clr svg{width:14px;height:14px}",

    /* Armoury legend & cards */
    ".bc-spec-legend{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:8px 2px 2px;font:500 12px/1.4 var(--f);color:var(--mut)}",
    ".bc-leg-item{display:inline-flex;align-items:center;gap:5px;color:var(--ink2);font-weight:600}",
    ".bc-leg-dot{width:8px;height:8px;border-radius:50%;display:inline-block}",
    ".bc-leg-dot.exp{background:var(--green)}.bc-leg-dot.var{background:var(--yellow)}",
    ".bc-sec-head{margin:22px 2px 6px}.bc-sec-title{font:700 17px/1.3 var(--f,inherit);color:var(--ink)}.bc-sec-sub{font:500 13px/1.4 var(--f,inherit);color:var(--mut,var(--slate-soft))}.bc-clash{margin-top:10px;border:1px solid var(--line);border-radius:12px;padding:8px 12px;background:var(--panel)}.bc-clash summary{cursor:pointer;font:600 13.5px/1.4 var(--f,inherit);color:var(--ink);min-height:32px;display:flex;align-items:center;list-style:none}.bc-clash summary::-webkit-details-marker{display:none}.bc-clash summary::after{content:'';margin-left:auto;width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);opacity:.55;transition:transform .2s}.bc-clash[open] summary::after{transform:rotate(-135deg)}.bc-clash ul{margin:6px 0 2px;padding-left:18px;font:500 13px/1.45 var(--f,inherit);color:var(--ink2,var(--slate))}.bc-clash li{margin:4px 0}.bc-cls-head{font:600 13px var(--f);color:var(--mut);margin:14px 0 6px}",
    ".bc-drug-grid{display:grid;grid-template-columns:1fr;gap:8px}",
    ".bc-drug-card{display:flex;align-items:stretch;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden;transition:border-color 150ms var(--bc-ease),background 150ms var(--bc-ease)}",
    ".bc-drug-card.in{border-color:var(--tl);background:var(--tls)}",
    ".bc-drug-main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;padding:10px 6px 10px 10px;border:0;background:none;text-align:left;cursor:pointer;min-height:80px;color:var(--ink);transition:transform 120ms var(--bc-ease)}",
    ".bc-drug-main:active{transform:scale(0.985)}",
    ".bc-drug-art{flex:none;width:92px;display:flex;flex-direction:column;align-items:center;gap:0}",
    ".bc-drug-art .bc-art3d{width:88px!important;height:88px!important}",
    ".bc-rank{margin-top:-10px;position:relative;z-index:1;max-width:92px;padding:4px 10px;border-radius:999px;font:700 11.5px/1.1 var(--f);letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:var(--glass);-webkit-backdrop-filter:blur(14px) saturate(180%);backdrop-filter:blur(14px) saturate(180%);border:1px solid var(--glass-rim);box-shadow:inset 0 1px 0 var(--glass-hi),0 4px 10px -4px rgba(7,19,24,.25)}",
    ".bc-rank-gold{color:#8A5A00}.bc-rank-silver{color:#4B5A66}.bc-rank-bronze{color:#7A4A26}",
    "body.dark .bc .bc-rank-gold{color:#F0C35A}body.dark .bc .bc-rank-silver{color:#C9D3DB}body.dark .bc .bc-rank-bronze{color:#E0A47A}",
    ".bc-drug-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}",
    ".bc-drug-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
    ".bc-drug-name{font:700 15px/1.25 var(--f);color:var(--ink)}",
    ".bc-drug-sub{font:500 12px/1.25 var(--f);color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".bc-aw{display:inline-block;padding:1px 6px;border-radius:4px;font:700 10.5px/1.35 var(--f)}",
    ".bc-aw-A{background:var(--green-bg);color:var(--green)}",
    ".bc-aw-W{background:var(--yellow-bg);color:var(--yellow)}",
    ".bc-aw-R{background:var(--red-bg);color:var(--red)}",
    ".bc-spec-row{display:flex;flex-direction:column;gap:4px;margin-top:2px}",
    ".bc-spec-txt{font:600 12px/1.25 var(--f);color:var(--ink2);font-variant-numeric:tabular-nums}",
    ".bc-spec-bar{display:flex;height:4px;width:100%;max-width:140px;border-radius:999px;background:var(--track);overflow:hidden}",
    ".bc-sb-exp{background:var(--green);display:block;height:100%}",
    ".bc-sb-var{background:var(--yellow);display:block;height:100%}",
    ".bc-sb-site{background:var(--tl);display:block;height:100%}",
    ".bc-drug-toggle{flex:none;min-height:36px;padding:6px 10px;border-radius:9px;border:1px solid var(--tl);background:var(--panel);color:var(--tl);font:600 12.5px var(--f);display:inline-flex;align-items:center;gap:4px;transition:background 150ms var(--bc-ease),color 150ms var(--bc-ease)}",
    ".bc-drug-toggle.on{background:var(--tl);color:#fff}",
    "body.dark .bc-drug-toggle.on{color:#071318}",
    ".bc-drug-toggle svg{width:13px;height:13px}",
    ".bc-details-link{flex:none;min-width:56px;min-height:44px;padding:0 10px;border:0;border-left:1px solid var(--line);background:none;color:var(--tl);font:600 12.5px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center}",
    ".bc-details-link:active{background:var(--track)}",

    /* FLIP Clone */
    ".bc-flip-clone{position:fixed;z-index:2200;pointer-events:none;display:flex;align-items:center;justify-content:center;will-change:transform,opacity}",

    /* Safe-area aware bottom bar */
    ".bc-cart-dock{position:fixed;left:0;right:0;bottom:0;z-index:25;padding:8px 14px calc(10px + env(safe-area-inset-bottom,0px));background:var(--bg);border-top:1px solid var(--line)}",
    ".bc-cart-bar{max-width:840px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--panel);border:1px solid var(--tl);border-radius:14px;padding:8px 10px}",
    ".bc-cart-bar.bc-cart-bump{animation:bcBump 260ms var(--bc-spring-snappy)}",
    ".bc-cart-av.bc-av-bump{animation:bcAvBump 280ms var(--bc-spring-snappy)}",
    "@keyframes bcBump{0%{transform:scale(0.97)}50%{transform:scale(1.02)}100%{transform:scale(1)}}",
    "@keyframes bcAvBump{0%{transform:scale(0.84)}55%{transform:scale(1.16)}100%{transform:scale(1)}}",
    ".bc-cart-left{display:flex;align-items:center;gap:9px;min-width:0}",
    ".bc-cart-avs{display:flex;align-items:center;flex:none}",
    ".bc-cart-av{width:34px;height:34px;border-radius:50%;background:var(--bg);border:2px solid var(--panel);display:inline-flex;align-items:center;justify-content:center;margin-left:-8px;overflow:hidden}",
    ".bc-cart-av:first-child{margin-left:0}",
    ".bc-cart-txt{min-width:0;font-variant-numeric:tabular-nums}",
    ".bc-cart-txt b{display:block;font:600 13.5px/1.25 var(--f);color:var(--ink)}",
    ".bc-cart-btns{display:flex;align-items:center;gap:4px;flex:none}",

    /* Shared buttons */
    ".bc-btn,.bc-btn-pri,.bc-btn-ghost{min-height:47px;padding:8px 14px;border-radius:10px;font:600 13.5px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:transform 120ms var(--bc-ease)}",
    ".bc-btn:active,.bc-btn-pri:active,.bc-btn-ghost:active{transform:scale(0.97)}",
    ".bc-btn{border:1px solid var(--line);background:var(--panel);color:var(--ink)}",
    ".bc-btn-pri{border:1px solid var(--tl);background:var(--tl);color:#fff}",
    "body.dark .bc-btn-pri{color:#071318}",
    ".bc-btn-ghost{border:0;background:none;color:var(--mut);padding:8px 10px}",
    ".bc-btn-sm{min-height:47px;padding:6px 12px;font-size:13px}",
    ".bc-btn svg,.bc-btn-pri svg{width:14px;height:14px}",
    ".bc-link-btn{min-height:47px;border:0;background:none;color:var(--tl);font:600 14px var(--f);padding:6px 0;cursor:pointer;display:inline-flex;align-items:center;gap:4px}",
    ".bc-view-toggle{min-height:47px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink2);font:600 13px var(--f);display:inline-flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap;flex:none;transition:border-color 150ms var(--bc-ease),background 150ms var(--bc-ease),transform 120ms var(--bc-ease)}" +
    ".bc-view-toggle.bc-icon-btn{width:44px;min-height:44px;height:44px;padding:0;gap:0}",
    ".bc-view-toggle:active{transform:scale(0.97);background:var(--track)}",
    ".bc-view-toggle svg{width:20px;height:20px;color:var(--ink2);flex:none}",

    /* Battle & Hero Card */
    ".bc-battle{display:flex;flex-direction:column;gap:12px}",
    ".bc-subbar{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:47px}",
    ".bc-pane-title{font:600 15px var(--f);color:var(--ink)}",
    ".bc-warriors-strip{display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden}",
    ".bc-cart-rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}",
    ".bc-cart-row{display:flex;align-items:center;gap:6px;min-height:58px;padding:5px 4px 5px 12px}",
    ".bc-cart-row + .bc-cart-row{border-top:1px solid var(--line)}",
    ".bc-cart-row-btn{flex:1;min-width:0;min-height:47px;display:flex;align-items:center;gap:10px;border:0;background:none;padding:0;color:var(--ink);text-align:left;cursor:pointer}",
    ".bc-cart-row-art{flex:none;width:40px;height:40px;display:inline-flex;align-items:center;justify-content:center}",
    ".bc-cart-row-name{font:600 14.5px/1.25 var(--f);color:var(--ink);min-width:0;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere}",
    ".bc-cart-row-rm{flex:none;width:47px;height:47px;border:0;border-radius:10px;background:none;color:var(--mut);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background 140ms var(--bc-ease),transform 120ms var(--bc-ease)}",
    ".bc-cart-row-rm:active{background:var(--track);transform:scale(0.94)}",
    ".bc-cart-row-rm svg{width:14px;height:14px}",
    ".bc-sw-l,.bc-sw-r{transform-box:fill-box;transform-origin:50% 50%}" +
    "@keyframes bcLunge{0%{transform:translateX(0) rotate(0)}40%{transform:translateX(10px) rotate(-7deg)}70%{transform:translateX(4px) rotate(3deg)}100%{transform:translateX(0) rotate(0)}}" +
    ".bc-charge .bc-cart-row-art{animation:bcLunge .52s cubic-bezier(.23,1,.32,1) both}" +
    ".bc-charge li:nth-child(2) .bc-cart-row-art{animation-delay:40ms}.bc-charge li:nth-child(3) .bc-cart-row-art{animation-delay:80ms}.bc-charge li:nth-child(4) .bc-cart-row-art{animation-delay:120ms}" +
    "@media (prefers-reduced-motion:reduce){.bc-charge .bc-cart-row-art{animation:none}}" +
    ".bc-battle-acts{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 12px;border-top:1px solid var(--line)}",
    ".bc-startwar-wrap{padding:10px 12px 4px;border-top:1px solid var(--line)}",
    ".bc-swipe-stage{position:relative}",
    "html.smd-tablet .bc-swipe-stage{max-width:440px;margin-left:auto;margin-right:auto}",
    ".bc-swipe{position:relative;z-index:2;display:block;width:100%;height:64px;margin:0;padding:0;border:0;border-radius:16px;overflow:hidden;cursor:grab;touch-action:pan-y;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;font:inherit;color:#fff;text-align:left;background:linear-gradient(135deg,#177866 0%,#156E5D 52%,#0F5C4D 100%);box-shadow:0 6px 16px rgba(21,110,93,.24),0 1px 2px rgba(15,92,77,.2),inset 0 1px 0 rgba(255,255,255,.18),inset 0 -1px 0 rgba(0,0,0,.12)}",
    ".bc-swipe:focus-visible{outline:2px solid #42CDB5;outline-offset:3px}.bc-swipe.is-dragging{cursor:grabbing}",
    ".bc-swipe-trail{position:absolute;top:0;bottom:0;left:0;width:0;opacity:0;pointer-events:none;z-index:1;background:linear-gradient(90deg,#7F1D1D 0%,#991B1B 32%,#DC2626 72%,#F97316 96%,#FBBF24 100%)}",
    ".bc-swipe-warbg{position:absolute;inset:0;z-index:2;opacity:0;pointer-events:none;background:radial-gradient(circle at 30% 50%,rgba(249,115,22,.38) 0%,transparent 56%),linear-gradient(135deg,#7F1D1D 0%,#B91C1C 44%,#DC2626 78%,#991B1B 100%);transition:opacity .36s cubic-bezier(.22,1,.36,1)}",
    ".bc-swipe.is-war .bc-swipe-warbg{opacity:1}",
    ".bc-swipe-shine{position:absolute;top:-30%;left:-55%;width:44%;height:160%;z-index:3;pointer-events:none;opacity:0;background:linear-gradient(102deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.05) 36%,rgba(255,255,255,.22) 50%,rgba(255,255,255,.05) 64%,rgba(255,255,255,0) 100%);animation:bcxShine 3.6s ease-in-out infinite}",
    ".bc-swipe.is-dragging .bc-swipe-shine,.bc-swipe.is-war .bc-swipe-shine{animation:none;opacity:0}",
    "@keyframes bcxShine{0%,42%{transform:translateX(0) skewX(-18deg);opacity:0}52%{opacity:1}88%{transform:translateX(410%) skewX(-18deg);opacity:.9}100%{transform:translateX(425%) skewX(-18deg);opacity:0}}",
    ".bc-swipe-idle{position:absolute;inset:0;z-index:3;display:flex;align-items:center;justify-content:space-between;padding:0 14px 0 74px;pointer-events:none}",
    ".bc-swipe-tx{display:flex;flex-direction:column;min-width:0}",
    ".bc-swipe-tx b{font:700 17px/1.2 var(--f);letter-spacing:-.015em;color:#fff}",
    ".bc-swipe-tx small{font:500 12.5px/1.25 var(--f);color:rgba(255,255,255,.8);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".bc-swipe-chev{display:flex;gap:1px;flex:none;margin-left:8px;color:rgba(255,255,255,.85)}",
    ".bc-swipe-chev svg{width:10px;height:16px;opacity:.25;animation:bcxChev 1.6s ease-in-out infinite}",
    ".bc-swipe-chev svg:nth-child(2){animation-delay:.2s}.bc-swipe-chev svg:nth-child(3){animation-delay:.4s}",
    "@keyframes bcxChev{0%,100%{opacity:.22;transform:translateX(0)}45%{opacity:.95;transform:translateX(2.5px)}}",
    ".bc-swipe-thumb{position:absolute;top:6px;left:6px;z-index:5;width:52px;height:52px;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#fff;background:linear-gradient(145deg,rgba(255,255,255,.24),rgba(255,255,255,.12));-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.28);box-shadow:0 4px 12px rgba(7,42,35,.26),inset 0 1px 0 rgba(255,255,255,.34);transition:background .25s ease,border-color .25s ease,box-shadow .25s ease,opacity .24s ease}",
    ".bc-swipe:not(.is-dragging):not(.is-war):not(.is-springing) .bc-swipe-thumb{animation:bcxNudge 2.8s cubic-bezier(.45,0,.55,1) infinite}",
    ".bc-swipe.bc-swipe.is-hint:not(.is-war):not(.is-dragging) .bc-swipe-thumb{animation:bcxHint .7s cubic-bezier(.22,1,.36,1)}",
    "@keyframes bcxNudge{0%,62%,100%{transform:translateX(0) scale(1)}74%{transform:translateX(6px) scale(1.02)}84%{transform:translateX(0) scale(1)}92%{transform:translateX(3px) scale(1.01)}}",
    "@keyframes bcxHint{0%{transform:translateX(0)}35%{transform:translateX(28px)}65%{transform:translateX(-3px)}100%{transform:translateX(0)}}",
    ".bc-swipe.is-ready .bc-swipe-thumb{background:linear-gradient(145deg,rgba(254,240,138,.36),rgba(249,115,22,.32));border-color:rgba(254,240,138,.72);box-shadow:0 0 18px rgba(251,191,36,.65),0 4px 14px rgba(127,29,29,.4),inset 0 1px 0 rgba(255,255,255,.55)}",
    ".bc-swipe.is-war .bc-swipe-thumb{opacity:0}",
    ".bc-swipe-thumb svg,.bc-swipe-war svg{width:28px;height:28px;overflow:visible}",
    ".bc-swipe-war{position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;gap:12px;opacity:0;pointer-events:none;transform:scale(.86);transition:opacity .3s cubic-bezier(.22,1,.36,1) .06s,transform .42s cubic-bezier(.34,1.56,.64,1) .06s}",
    ".bc-swipe.is-war .bc-swipe-war{opacity:1;transform:scale(1)}",
    ".bc-swipe-war i{position:relative;display:flex;width:32px;height:32px;align-items:center;justify-content:center}",
    ".bc-swipe-war b{font:900 24px/1 var(--f);letter-spacing:.2em;padding-left:.12em;color:#FEF3C7;text-shadow:0 2px 8px rgba(127,29,29,.68)}",
    ".bc-swipe.is-clashing{animation:bcxImpact .54s cubic-bezier(.22,1,.36,1)}",
    "@keyframes bcxImpact{0%{transform:scale(1)}18%{transform:scale(.955,.91)}38%{transform:scale(1.03,1.045) translate(-2.5px,-1px)}54%{transform:scale(1.01) translate(2.5px,1px)}70%{transform:scale(1.005) translate(-1.5px,.5px)}85%{transform:translate(1px,0)}100%{transform:none}}",
    ".bc-swipe.is-clashing .bc-swipe-war .bc-sw-l{animation:bcxClashL .48s cubic-bezier(.22,1,.36,1) forwards}.bc-swipe.is-clashing .bc-swipe-war .bc-sw-r{animation:bcxClashR .48s cubic-bezier(.22,1,.36,1) forwards}",
    "@keyframes bcxClashL{0%{transform:rotate(-28deg) translate(-6px,-2px)}45%{transform:rotate(8deg) translate(1.5px,.5px) scale(1.12)}72%{transform:rotate(-3deg) translate(-.5px,0)}100%{transform:rotate(0) scale(1.05)}}",
    "@keyframes bcxClashR{0%{transform:rotate(28deg) translate(6px,-2px)}45%{transform:rotate(-8deg) translate(-1.5px,.5px) scale(1.12)}72%{transform:rotate(3deg) translate(.5px,0)}100%{transform:rotate(0) scale(1.05)}}",
    ".bc-swipe-flash{position:absolute;top:50%;left:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;opacity:0;pointer-events:none;background:radial-gradient(circle,#fff 0%,#FEF08A 36%,rgba(249,115,22,.6) 64%,transparent 78%)}",
    ".bc-swipe-flash.fire{animation:bcxFlash .44s cubic-bezier(.16,1,.3,1) forwards}",
    "@keyframes bcxFlash{0%{opacity:0;transform:scale(.2)}28%{opacity:1;transform:scale(1.3)}100%{opacity:0;transform:scale(1.8)}}",
    ".bc-swipe-ring{position:absolute;left:0;right:0;top:0;height:64px;border-radius:16px;pointer-events:none;opacity:0;z-index:1;border:2.5px solid rgba(251,191,36,.9)}",
    ".bc-swipe-ring.r2{border-width:1.5px;border-color:rgba(220,38,38,.78)}",
    ".bc-swipe-ring.fire{animation:bcxRing .72s cubic-bezier(.16,1,.3,1) forwards}.bc-swipe-ring.r2.fire{animation:bcxRing2 .88s cubic-bezier(.16,1,.3,1) .08s forwards}",
    "@keyframes bcxRing{0%{opacity:.95;transform:scale(.98)}50%{opacity:.52}100%{opacity:0;transform:scale(1.14,1.48)}}",
    "@keyframes bcxRing2{0%{opacity:.78;transform:scale(1)}100%{opacity:0;transform:scale(1.22,1.72)}}",
    ".bc-swipe-fx{position:absolute;left:-30px;top:-30px;width:calc(100% + 60px);height:calc(100% + 60px);pointer-events:none;z-index:6}",
    "@media (prefers-reduced-motion:reduce){.bc-swipe-shine,.bc-swipe-chev svg,.bc-swipe-thumb,.bc-swipe.is-clashing,.bc-swipe-war .bc-sw-l,.bc-swipe-war .bc-sw-r,.bc-swipe-ring.fire,.bc-swipe-flash.fire{animation:none!important}}",
    ".bc-battle-acts.is-preview{justify-content:flex-start}",
    ".bc-battle-acts.is-preview .bc-btn-pri{flex:1}",
    ".bc-act-clear{padding-right:4px}",
    ".bc-banner{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border-radius:12px;border:1px solid var(--line);font:500 13px/1.45 var(--f);color:var(--ink)}",
    ".bc-banner-ic{flex:none;display:flex;margin-top:1px}.bc-banner-ic svg{width:17px;height:17px}",
    ".bc-banner-content{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}",
    ".bc-banner-title{font:700 14px/1.3 var(--f);color:var(--ink)}",
    ".bc-banner-body{font:500 13px/1.4 var(--f);color:var(--ink2)}",
    ".bc-banner-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}",
    ".bc-banner-act{min-height:47px;padding:0 12px;border-radius:9px;border:1px solid var(--red-line);background:var(--panel);color:var(--red);font:600 13px var(--f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:transform 120ms var(--bc-ease),background 140ms var(--bc-ease)}",
    ".bc-banner-act:active{transform:scale(0.97);background:var(--track)}",
    ".bc-banner-more{width:100%;min-height:47px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--ink2);font:600 13px var(--f);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background 140ms var(--bc-ease),transform 120ms var(--bc-ease)}",
    ".bc-banner-more:active{transform:scale(0.98);background:var(--track)}",
    ".bc-undo-toast{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border-radius:12px;background:var(--ink);color:var(--bg);font:500 13px/1.35 var(--f)}",
    ".bc-undo-txt{flex:1;min-width:0}",
    ".bc-undo-btn{flex:none;min-height:44px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--tl);font:700 13.5px var(--f);cursor:pointer}",
    "body.dark .bc-undo-toast{background:var(--panel);color:var(--ink);border:1px solid var(--line)}",
    ".bc-banner-danger{background:var(--red-bg);border-color:var(--red-line)}.bc-banner-danger .bc-banner-ic{color:var(--red)}",
    ".bc-banner-warn{background:var(--yellow-bg);border-color:var(--yellow-line)}.bc-banner-warn .bc-banner-ic{color:var(--yellow)}",
    ".bc-banner-ok,.bc-banner-syn{background:var(--green-bg);border-color:var(--green-line)}.bc-banner-ok .bc-banner-ic,.bc-banner-syn .bc-banner-ic{color:var(--green)}",

    ".bc-hero-card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden;cursor:pointer}",
    ".bc-hero-top{display:flex;flex-direction:column;align-items:flex-start;gap:10px}",
    ".bc-arena-warriors{display:flex;align-items:center;flex:none;max-width:100%}",
    ".bc-arena-warriors.pair{gap:8px}",
    ".bc-arena-warriors.overlap .bc-arena-w + .bc-arena-w{margin-left:-16px}",
    ".bc-arena-w{display:inline-flex}",
    ".bc-hero-score{width:100%;min-width:0;display:flex;flex-direction:column;gap:4px}",
    ".bc-hero-headline{font:700 clamp(19px,5.2vw,22px)/1.2 var(--f);color:var(--ink);font-variant-numeric:tabular-nums;white-space:nowrap}",
    ".bc-hero-sentence{margin:0;font:500 13.5px/1.45 var(--f);color:var(--ink2)}",
    ".bc-meter{height:10px;width:100%;border-radius:999px;background:var(--track);overflow:hidden}",
    ".bc-meter-fill{display:flex;width:100%;height:100%;gap:2px;transform-origin:left center}",
    ".bc-m-seg{display:block;height:100%}",
    ".bc-m-seg.exp{background:var(--green)}.bc-m-seg.var{background:var(--yellow)}.bc-m-seg.site{background:var(--tl)}.bc-m-seg.no{background:var(--red)}.bc-m-seg.unk{background:var(--mut)}",
    ".bc-arena-counts{display:flex;flex-wrap:wrap;gap:6px;font-variant-numeric:tabular-nums}",
    ".bc-stat-pill{display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:7px;font:600 12px var(--f)}",
    ".bc-stat-pill svg{width:12px;height:12px}",
    ".bc-stat-pill.exp{background:var(--green-bg);color:var(--green)}",
    ".bc-stat-pill.var{background:var(--yellow-bg);color:var(--yellow)}",
    ".bc-stat-pill.site{background:var(--tls);color:var(--tl)}",
    ".bc-stat-pill.no{background:var(--red-bg);color:var(--red)}",
    ".bc-stat-pill.unk{background:var(--track);color:var(--mut)}",
    ".bc-skip-hint{font:500 12px var(--f);color:var(--mut);text-align:right}",
    ".bc-arena.bc-anim-done .bc-skip-hint{display:none}",

    /* Battle Choreography (<= 1.7s, transform/opacity/filter only, <=30 animated nodes) */
    ".bc-arena.bc-anim-play .bc-arena-w{animation:bcStride 420ms var(--bc-spring-snappy) both;animation-delay:var(--stagger,0ms);will-change:transform,opacity}",
    ".bc-arena.bc-anim-play .bc-hero-card::after{content:'';position:absolute;inset:0;background:var(--tls);opacity:0;pointer-events:none;animation:bcStrikeSweep 460ms var(--bc-ease) 160ms 1;will-change:transform,opacity}",
    ".bc-arena.bc-anim-play .bc-meter-fill{animation:bcMeterFill 620ms var(--bc-ease) 220ms both;will-change:transform}",
    "@keyframes bcStride{0%{opacity:0;transform:translateX(-26px) scale(0.94)}65%{opacity:1;transform:translateX(6px) scale(1.02)}100%{opacity:1;transform:none}}",
    "@keyframes bcStrikeSweep{0%{opacity:0;transform:translateX(-100%)}35%{opacity:0.42}100%{opacity:0;transform:translateX(100%)}}",
    "@keyframes bcMeterFill{from{transform:scaleX(0)}to{transform:scaleX(1)}}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim{animation:bcBugEnter 280ms var(--bc-ease) both;animation-delay:calc(var(--stagger,0ms) + 200ms);will-change:transform,opacity}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim.bc-st-exp .bc-art-img{animation:bcBugTipOver 480ms var(--bc-ease) calc(var(--stagger,0ms) + 340ms) both;will-change:transform,filter}",
    ".bc-arena.bc-anim-done ~ .bc-lane .bc-bug-card.bc-st-exp .bc-art-img{transform:rotate(80deg) translateY(5px);filter:grayscale(1)}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim.bc-survivor .bc-art-img{animation:bcSmugHopTwice 720ms var(--bc-spring) calc(var(--stagger,0ms) + 460ms) 1 both;will-change:transform}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim.bc-survivor .bc-taunt{transform-origin:-8px 10px;animation:bcBubblePop 320ms var(--bc-spring-snappy) calc(var(--stagger,0ms) + 600ms) both;will-change:transform,opacity}",
    ".bc-anim-play ~ .bc-lane .bc-bug-card.bc-cap-anim.bc-st-var .bc-art-img{animation:bcMaybeWobble 600ms ease-in-out calc(var(--stagger,0ms) + 380ms) both;will-change:transform}",
    "@keyframes bcBugEnter{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:none}}",
    "@keyframes bcBugTipOver{0%{transform:rotate(0deg) translateY(0);filter:grayscale(0)}100%{transform:rotate(80deg) translateY(5px);filter:grayscale(1)}}",
    "@keyframes bcSmugHopTwice{0%{transform:translateY(0)}22%{transform:translateY(-9px) scale(1.04)}45%{transform:translateY(0)}68%{transform:translateY(-7px) scale(1.03)}100%{transform:translateY(0)}}",
    "@keyframes bcMaybeWobble{0%,100%{transform:rotate(0deg)}25%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}75%{transform:rotate(-4deg)}}",
    "@keyframes bcBubblePop{0%{opacity:0;transform:scale(0.84)}70%{opacity:1;transform:scale(1.03)}100%{opacity:1;transform:scale(1)}}",

    /* Lanes */
    ".bc-lane{display:flex;flex-direction:column;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:6px 14px 12px}",
    ".bc-lane.collapsed{padding-bottom:6px}",
    ".bc-lane-toggle{width:100%;min-height:44px;padding:6px 0;border:0;background:none;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;text-align:left}",
    ".bc-lane-ttl{display:flex;align-items:center;gap:8px;font:600 14.5px var(--f);color:var(--ink)}",
    ".bc-lane-dot{width:9px;height:9px;border-radius:50%;flex:none}",
    ".bc-lane-dot.exp{background:var(--green)}.bc-lane-dot.var{background:var(--yellow)}.bc-lane-dot.site{background:var(--tl)}.bc-lane-dot.no{background:var(--red)}.bc-lane-dot.unk{background:var(--mut)}",
    ".bc-lane-cnt{padding:1px 7px;border-radius:999px;background:var(--track);font:600 12px var(--f);color:var(--ink2);font-variant-numeric:tabular-nums}",
    ".bc-lane-chev{display:inline-flex;color:var(--mut);transition:transform 200ms var(--bc-ease)}",
    ".bc-lane-chev svg{width:16px;height:16px}",
    ".bc-lane.open .bc-lane-chev{transform:rotate(180deg)}",
    ".bc-bug-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}",
    ".bc-bug-card{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--line);border-radius:12px;background:var(--bg)}",
    ".bc-bug-card.bc-st-no{border-color:var(--red-line);background:var(--red-bg)}",
    ".bc-bug-card.bc-st-var{border-color:var(--yellow-line)}",
    ".bc-bug-art{flex:none;display:flex;align-items:center;justify-content:center}",
    ".bc-bug-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}",
    ".bc-bug-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px}",
    ".bc-bug-name{font:700 14.5px/1.25 var(--f);color:var(--ink)}",
    ".bc-q-badge{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:var(--ink);color:var(--bg);font:700 11px var(--f)}",
    ".bc-state-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;font:600 11.5px var(--f)}",
    ".bc-state-chip svg{width:12px;height:12px}",
    ".bc-state-chip.exp{background:var(--green-bg);color:var(--green)}",
    ".bc-state-chip.var{background:var(--yellow-bg);color:var(--yellow)}",
    ".bc-state-chip.site{background:var(--tls);color:var(--tl)}",
    ".bc-state-chip.no{background:var(--panel);border:1px solid var(--red-line);color:var(--red)}",
    ".bc-state-chip.unk{background:var(--track);color:var(--mut)}",
    ".bc-taunt{position:relative;display:inline-block;align-self:flex-start;background:var(--panel);border:1px solid var(--red-line);border-radius:9px;padding:5px 10px;font:600 12.5px/1.35 var(--f);color:var(--ink);margin-top:2px;margin-left:5px}",
    ".bc-taunt::before{content:'';position:absolute;left:-6px;top:9px;width:9px;height:9px;background:var(--panel);border-left:1px solid var(--red-line);border-bottom:1px solid var(--red-line);transform:rotate(45deg)}",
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
    ".bc-cover-intro{margin:0 0 8px;font:500 13.5px/1.45 var(--f);color:var(--ink)}",
    ".bc-cover-note{margin:8px 0 0;font:500 12px/1.45 var(--f);color:var(--mut)}",
    ".bc-handoff-row{display:flex}.bc-handoff-btn{width:100%}",

    /* Table view */
    ".bc-tbl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;background:var(--panel);border:1px solid var(--line);border-radius:12px}" +
    ".bc-tbl th:first-child,.bc-tbl td:first-child{position:sticky;left:0;z-index:1;background:var(--panel)}",
    ".bc-tbl{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font:500 12.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-tbl th,.bc-tbl td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:middle}",
    ".bc-tbl th{font:600 12px var(--f);color:var(--mut);background:var(--panel)}",
    ".bc-tbl-org{position:sticky;left:0;background:var(--panel);z-index:2;border-right:1px solid var(--line);min-width:128px;max-width:176px}",
    ".bc-tbl-org-btn{border:0;background:none;color:var(--ink);font:600 12.5px/1.3 var(--f);padding:6px 2px;min-height:44px;text-align:left;cursor:pointer}",
    ".bc-tbl-cell{display:inline-flex;align-items:center;gap:4px;min-height:40px;padding:4px 8px;border:0;border-radius:6px;font:600 12px var(--f);cursor:pointer;white-space:nowrap}",
    ".bc-tbl-cell svg{width:12px;height:12px}",
    ".bc-tbl-cell.exp{background:var(--green-bg);color:var(--green)}",
    ".bc-tbl-cell.var{background:var(--yellow-bg);color:var(--yellow)}",
    ".bc-tbl-cell.site{background:var(--tls);color:var(--tl)}",
    ".bc-tbl-cell.no{background:var(--red-bg);color:var(--red)}",
    ".bc-tbl-cell.unk{background:var(--track);color:var(--mut)}",
    ".bc-tbl-loc{white-space:nowrap;color:var(--mut)}",

    /* Most Wanted */
    ".bc-wanted-hint{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 12px;font:500 13px/1.45 var(--f);color:var(--mut)}",
    ".bc-refine-card{background:var(--panel);border:1px solid var(--tl);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;margin-bottom:4px}",
    ".bc-refine-q{font:600 13.5px var(--f);color:var(--ink)}",
    ".bc-refine-chips{display:flex;flex-wrap:wrap;gap:6px}",
    ".bc-chip{min-height:44px;padding:6px 12px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font:600 12.5px var(--f);cursor:pointer}",
    ".bc-chip.on{background:var(--tl);border-color:var(--tl);color:#fff}",
    "body.dark .bc-chip.on{color:#071318}",
    ".bc-refine-note{font:500 12px/1.4 var(--f);color:var(--mut)}",
    ".bc-poster-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}",
    "@media (min-width:540px){.bc-poster-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}",
    ".bc-poster{display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden;transition:border-color .15s var(--bc-ease)}",
    ".bc-poster.on{border-color:var(--tl);background:var(--tls)}",
    ".bc-poster-main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:12px 8px 8px;border:0;background:none;color:var(--ink);cursor:pointer;min-height:118px;transition:transform 120ms var(--bc-ease)}",
    ".bc-poster-main:active{transform:scale(0.97)}",
    ".bc-poster-art{display:flex;align-items:center;justify-content:center}",
    ".bc-poster-name{font:600 13px/1.25 var(--f);text-align:center;color:var(--ink)}",
    ".bc-poster-foot{display:flex;justify-content:center;border-top:1px solid var(--line);min-height:44px}",
    ".bc-must-btn{flex:1;min-height:44px;border:0;background:none;font:600 12.5px var(--f);cursor:pointer;padding:4px 8px}",
    ".bc-must-btn.must{color:var(--red)}",
    ".bc-must-btn.nice{color:var(--mut)}",
    ".bc-poster-details{flex:1;min-height:44px;border:0;background:none;color:var(--tl);font:600 12.5px var(--f);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",

    /* Army cards + Title link + Ladder Sheet */
    ".bc-army{display:flex;flex-direction:column;gap:10px}",
    ".bc-army-count{font:600 12.5px var(--f);color:var(--mut);font-variant-numeric:tabular-nums}",
    ".bc-target-strip{display:flex;flex-wrap:wrap;gap:6px}",
    ".bc-tchip{padding:4px 9px;border-radius:6px;font:600 12px var(--f);background:var(--panel);border:1px solid var(--line);color:var(--ink)}",
    ".bc-tchip.must{border-color:var(--red-line);color:var(--red);background:var(--red-bg)}",
    ".bc-titles-link-row{display:flex;align-items:center}",
    ".bc-titles-link{min-height:44px;padding:6px 0;border:0;background:none;color:var(--tl);font:600 13px var(--f);cursor:pointer;display:inline-flex;align-items:center;gap:6px;text-decoration:underline;text-underline-offset:3px}",
    ".bc-titles-link svg{width:15px;height:15px}",
    ".bc-army-list{display:flex;flex-direction:column;gap:10px}",
    /* iPad (owner 2026-12-13): use the width. Doors side by side, bug and army lists in two columns;
       landscape splits the battle: cart + Start war pinned left, results scroll right. */
    "@media (min-width:700px){.bc-door-grid{grid-template-columns:1fr 1fr}.bc-bug-list{display:grid;grid-template-columns:1fr 1fr;gap:10px}.bc-army-list{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}.bc-army-list .bc-wcard.hero{grid-column:1/-1}}",
    "@media (min-width:960px){.bc-battle.bc-has-cart:not(.bc-pane-battle){display:grid;grid-template-columns:minmax(320px,380px) minmax(0,1fr);column-gap:20px;row-gap:0;grid-auto-flow:row dense;align-items:start}.bc-battle.bc-has-cart:not(.bc-pane-battle)>*{grid-column:2;margin-bottom:12px}.bc-battle.bc-has-cart:not(.bc-pane-battle)>.bc-subbar{grid-column:1/-1}.bc-battle.bc-has-cart:not(.bc-pane-battle)>.bc-warriors-strip{grid-column:1;grid-row:2/span 40;position:sticky;top:0}}",
    ".bc-wcard{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:10px}",
    ".bc-wcard.wise{border-color:var(--green)}",
    ".bc-wcard.hero{padding:16px;border-width:2px}",
    ".bc-army.bc-army-anim .bc-wcard{animation:bcBugEnter 280ms var(--bc-ease) both;animation-delay:var(--stagger,0ms)}",
    ".bc-army.bc-army-anim .bc-wcard.hero .bc-crown{transform-origin:center bottom;animation:bcCrownSettle 420ms var(--bc-spring-snappy) 100ms both}",
    "@keyframes bcCrownSettle{0%{opacity:0;transform:translateY(-8px) scale(0.92)}65%{opacity:1;transform:translateY(2px) scale(1.04)}100%{opacity:1;transform:none}}",
    ".bc-wcard-top{display:flex;flex-direction:column;gap:8px;cursor:pointer}",
    ".bc-wcard-head{display:flex;align-items:center;gap:12px}",
    ".bc-wcard-art{flex:none;display:flex;align-items:center;justify-content:center}",
    ".bc-wcard-art.squad .bc-art3d + .bc-art3d{margin-left:-14px}",
    ".bc-wcard-main{width:100%;min-width:0;display:flex;flex-direction:column;gap:6px}",
    ".bc-wcard-badges{display:flex;flex-wrap:wrap;gap:5px;align-items:center}",
    ".bc-badge-wise{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:5px;background:var(--green-bg);color:var(--green);font:700 11.5px var(--f)}",
    ".bc-badge-wise svg{width:12px;height:12px}",
    ".bc-badge-medal{padding:2px 8px;border-radius:5px;background:var(--track);color:var(--ink2);font:600 11.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-badge-medal.full{background:var(--tls);color:var(--tl)}",
    ".bc-badge-guard{padding:2px 8px;border-radius:5px;background:var(--yellow-bg);color:var(--yellow);font:700 11.5px var(--f)}",
    ".bc-badge-sq{padding:2px 7px;border-radius:5px;font:600 11px var(--f);background:var(--track);color:var(--ink2)}",
    ".bc-badge-sq.synergistic{background:var(--tls);color:var(--tl)}",
    ".bc-wcard-title{font:700 16px/1.25 var(--f);color:var(--ink)}",
    ".bc-wcard.hero .bc-wcard-title{font-size:18px}",
    ".bc-wcard-why{font:500 13px/1.4 var(--f);color:var(--ink2)}",
    ".bc-guard-note{font:500 12px/1.35 var(--f);color:var(--yellow);background:var(--yellow-bg);padding:4px 8px;border-radius:6px;align-self:flex-start}",
    ".bc-wcard-chips{display:flex;flex-wrap:wrap;gap:5px}",
    ".bc-ochip{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:6px;font:500 11.5px var(--f);font-variant-numeric:tabular-nums}",
    ".bc-ochip svg{width:11px;height:11px}",
    ".bc-ochip.exp{background:var(--green-bg);color:var(--green)}",
    ".bc-ochip.var{background:var(--yellow-bg);color:var(--yellow)}",
    ".bc-ochip.site{background:var(--tls);color:var(--tl)}",
    ".bc-ochip.no{background:var(--red-bg);color:var(--red)}",
    ".bc-ochip.unk{background:var(--track);color:var(--mut)}",
    ".bc-wcard-warn{display:flex;align-items:flex-start;gap:6px;padding:8px 10px;border-radius:8px;background:var(--yellow-bg);border:1px solid var(--yellow-line);font:500 12px/1.4 var(--f);color:var(--ink2)}",
    ".bc-wcard-warn b{color:var(--ink);font-weight:700}",
    ".bc-wcard-warn svg{width:14px;height:14px;flex:none;margin-top:1px;color:var(--yellow)}",
    ".bc-wcard-foot{display:flex;gap:8px;border-top:1px solid var(--line);padding-top:10px}",
    ".bc-wcard-foot button{flex:1}",
    ".bc-show-more{width:100%}",

    ".bc-ladder-note{margin:0;font:500 13px/1.45 var(--f);color:var(--mut)}",
    ".bc-ladder-list{display:flex;flex-direction:column;gap:8px}",
    ".bc-ladder-row{display:flex;align-items:center;gap:12px;padding:10px;border:1px solid var(--line);border-radius:12px;background:var(--bg)}",
    ".bc-ladder-arts{display:flex;align-items:center;flex:none}",
    ".bc-ladder-arts .bc-art3d + .bc-art3d{margin-left:-12px}",
    ".bc-ladder-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}",
    ".bc-ladder-name{font:700 14.5px/1.25 var(--f);color:var(--ink)}",
    ".bc-ladder-desc{font:500 12.5px/1.4 var(--f);color:var(--ink2)}",

    /* Report Preview Card (inside sheet, always crisp light editorial card) */
    ".bc-report-preview-body .bcr-card{border:1px solid var(--line);border-radius:14px;padding:14px;background:#ffffff;color:#071318}",
    ".bcr-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:2px solid #0D1D23}",
    ".bcr-brand{display:flex;align-items:center;gap:10px}",
    ".bcr-logo{width:36px;height:36px;border-radius:8px;object-fit:contain;flex:none}",
    ".bcr-wordmark{font-size:11.5px;font-weight:700;color:#0E6E63}",
    ".bcr-title{font-size:16px;font-weight:800;color:#071318;line-height:1.15}",
    ".bcr-date{font-size:12px;font-weight:600;color:#475569;font-variant-numeric:tabular-nums;white-space:nowrap}",
    ".bcr-ctx{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:#0D1D23;background:#F4F8F9;border:1px solid #D8E1EA;border-radius:8px;padding:7px 10px;margin-top:10px}",
    ".bcr-cart{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:10px}",
    ".bcr-drug{display:flex;align-items:center;gap:8px;border:1px solid #D8E1EA;border-radius:10px;padding:6px 8px;background:#ffffff}",
    ".bcr-drug-art{flex:none;display:flex;align-items:center;justify-content:center}",
    ".bcr-drug-meta{min-width:0;display:flex;flex-direction:column;gap:3px}",
    ".bcr-drug-name{font-size:12.5px;font-weight:700;color:#071318;line-height:1.2}",
    ".bcr-aw{display:inline-block;align-self:flex-start;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700}",
    ".bcr-aw-A{background:#E7F5EC;color:#1C7A4A}.bcr-aw-W{background:#FDF2DE;color:#92620A}.bcr-aw-R{background:#FBE7E9;color:#AB1C2C}",
    ".bcr-warn{margin-top:8px;padding:7px 10px;border-radius:8px;background:#FBE7E9;border:1px solid #EFA9B1;color:#7C1522;font-size:12px}",
    ".bcr-warn-amber{background:#FDF2DE;border-color:#F0D49B;color:#784F08}",
    ".bcr-hero{margin-top:10px;padding:12px;border-radius:12px;background:#071318;color:#ffffff}",
    ".bcr-hero-num{font-size:18px;font-weight:800;font-variant-numeric:tabular-nums}",
    ".bcr-meter{display:flex;height:8px;border-radius:999px;background:#1A2F36;overflow:hidden;gap:2px;margin:8px 0 6px}",
    ".bcr-m{display:block;height:100%}.bcr-m.exp{background:#42CDB5}.bcr-m.var{background:#EAB308}.bcr-m.site{background:#38BDF8}.bcr-m.no{background:#EF4444}.bcr-m.unk{background:#64748B}",
    ".bcr-hero-sub{font-size:12.5px;color:#D8E4E8;line-height:1.35}",
    ".bcr-cols{display:grid;grid-template-columns:1fr;gap:8px;margin-top:10px}",
    "@media (min-width:520px){.bcr-cols{grid-template-columns:repeat(3,minmax(0,1fr))}}",
    ".bcr-col{border:1px solid #D8E1EA;border-radius:10px;padding:9px;background:#ffffff}",
    ".bcr-col-h{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;font-weight:800;padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid #E2E8F0}",
    ".bcr-col-exp .bcr-col-h{color:#1C7A4A}.bcr-col-var .bcr-col-h{color:#92620A}.bcr-col-no .bcr-col-h{color:#AB1C2C}",
    ".bcr-col-list{display:flex;flex-direction:column;gap:5px}",
    ".bcr-bug{display:flex;align-items:center;gap:6px;font-size:12px;line-height:1.25;color:#0D1D23}",
    ".bcr-bug-n{min-width:0;overflow-wrap:anywhere}",
    ".bcr-none{font-size:12px;color:#64748B;font-style:italic}",
    ".bcr-finish{margin-top:10px;padding:8px 10px;border:1px solid #42CDB5;border-radius:10px;background:#F2FBF9}",
    ".bcr-finish-h{font-size:12px;font-weight:800;color:#0D1D23;margin-bottom:4px}",
    ".bcr-finish ul{margin:0;padding-left:16px;font-size:11.5px;color:#0D1D23}",
    ".bcr-foot{margin-top:10px;padding-top:8px;border-top:1px solid #D8E1EA;font-size:11px;color:#475569;line-height:1.4}",
    ".bcr-foot-line{margin-top:4px;font-weight:700;color:#071318}",

    /* Empty + quiet safety note */
    ".bc-empty{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:24px 16px;text-align:center;color:var(--mut);display:flex;flex-direction:column;gap:8px;align-items:center}",
    ".bc-empty b{font:600 15px var(--f);color:var(--ink)}.bc-empty p{margin:0;font:500 13px/1.45 var(--f);max-width:36ch}",
    ".bc-safety{margin:8px 0 0;padding:12px 0 0;border-top:1px solid var(--line);font:400 12px/1.55 var(--f);color:var(--mut);max-width:65ch}",

    /* Two-pane tablet/landscape layout */
    ".bc-desktop-only{display:none}",
    "@media (max-width:819px){.bc-split.bc-army-screen .bc-split-left{display:none}}",
    "@media (min-width:820px){.bc-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}.bc-desktop-only{display:block;position:sticky;top:12px;max-height:calc(100vh - 180px);overflow:auto}.bc-cart-dock{display:none}}",

    /* A list inside half a screen counts its columns from the half, not from the whole screen: two fixed columns were wider
       than the pane, which then sat scrolled sideways with its left edge cut off (iPad, 2027-01-01). */
    ".bc-poster[hidden],.bc-poster-grid[hidden],.bc-cls-head[hidden],.bc-wanted-none[hidden]{display:none}",
    ".bc-split-left,.bc-split-right{min-width:0}.bc-split-right.bc-desktop-only{overflow:hidden auto;touch-action:pan-y;overscroll-behavior:contain}",
    "@media (min-width:700px){.bc-split-right .bc-bug-list{grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr))}.bc-split-right .bc-army-list{grid-template-columns:minmax(0,1fr)}.bc-split-right .bc-bug-list>*,.bc-split-right .bc-army-list>*{min-width:0}}",
    "@media (min-width:820px){.bc-split-left .bc-poster-grid{grid-template-columns:repeat(auto-fill,minmax(max(118px,30%),1fr))}}",

    /* Reduced motion */
    "@media (prefers-reduced-motion:reduce){.bc-stage,.bc-breathe .bc-art-img,.bc-arena.bc-anim-play .bc-arena-w,.bc-arena.bc-anim-play .bc-hero-card::after,.bc-arena.bc-anim-play .bc-meter-fill,.bc-anim-play ~ .bc-lane .bc-bug-card,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-st-exp .bc-art-img,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-survivor .bc-art-img,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-survivor .bc-taunt,.bc-anim-play ~ .bc-lane .bc-bug-card.bc-st-var .bc-art-img,.bc-army.bc-army-anim .bc-wcard,.bc-army.bc-army-anim .bc-wcard.hero .bc-crown,.bc-cart-bar.bc-cart-bump,.bc-cart-av.bc-av-bump,.bc-intro-slide.on .bc-intro-copy,dialog.bc-dlg-sheet{animation:none!important}.bc-seg-btn,.bc-view-toggle,.bc-cart-row-rm,.bc-banner-act,.bc-banner-more,.bc-btn,.bc-btn-pri,.bc-btn-ghost,.bc-switch-thumb,.bc-switch-track,.bc-drug-main,.bc-poster-main,.bc-lane-chev,.bc-intro-dot span,.bc-sheet-close,.bc-set-row,.bc-row-chk{transition:none!important}.bc-intro-track{scroll-behavior:auto!important}.bc-arena.bc-anim-play,dialog.bc-dlg{animation:bcFade 150ms ease both}}",
    "@keyframes bcFade{from{opacity:0}to{opacity:1}}"
  ].join("");

  var API = {
    on: on,
    render: render,
    renderIntroHtml: renderIntroHtml,
    renderSettingsHtml: renderSettingsHtml,
    renderExplainHtml: renderExplainHtml,
    renderTitlesHtml: renderTitlesHtml,
    renderReportPreviewHtml: renderReportPreviewHtml,
    buildBattleReportHtml: buildBattleReportHtml,
    buildBattleReportHtmlAsync: buildBattleReportHtmlAsync,
    click: click,
    change: change,
    input: input,
    mounted: mounted,
    addToCart: addToCart,
    addToWanted: addToWanted,
    closeAllDialogs: closeAllDialogs,
    css: css,
    _state: state
  };

  root.BC_UI = API;
})(typeof window !== "undefined" ? window : globalThis);
