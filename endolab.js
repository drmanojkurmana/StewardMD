/* endolab.js - Endoscopy Lab: an endoscopy simulator for StewardMD (OGD and colonoscopy). ES5, buildless.
   Loaded on first open by endolab-loader.js, after endolab-model.js (the scope, the routes, the cases and the scoring)
   and endolab-render.js (the drawn endoscopic view). Replaces the loader's stand-in window.ENDOLAB with
   { open, isOpen, back, close }.
   Screens: hub (cases, quick classify drill), run (the scope), debrief (score, answers, teaching, references),
   drill (stills to classify). Layered back: sheet, then screen, then hub, then closed.
   Content is ai_drafted until a clinician reviews it; the overlay carries the small draft mark Ophthalmós uses. */
(function (G) {
  "use strict";
  var M = G.ENDOLAB_MODEL, R = G.ENDOLAB_RENDER;
  var ROOT_ID = "smdEndolab", STORE = "smd_endolab_v1", DRILL_N = 10;
  // Credit for the real mucosa tiles in the 3D view (assets/endolab/CREDITS.md).
  // The real look shows the octagonal view of a video processor, so the stage drops its round mask.
  // The same 540/415 nm mapping as the GL camera pass (PFS), as a colour matrix in display (sRGB) space.
  var NBI_M = "0 1.04 0 0 0  0 0.26 0.936 0 0  0 0.1248 0.988 0 0  0 0 0 1 0";
  var NBI_SVG = '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><filter id="edlNbiF" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="' + NBI_M + '"/></filter></svg>';
  function nbiFilter(el, on) {
    if (!el || el._nbi === on) return;
    el._nbi = on; el.style.filter = on ? "url(#edlNbiF)" : ""; el.style.webkitFilter = on ? "url(#edlNbiF)" : "";
  }
  /* Real photos (HyperKvasir, CC BY 4.0): what a real scope shows for the finding or landmark in view, to set beside the
     drawn view. Flag smd_endolab_photos ("0" turns it off). */
  var PHOTOS = {
    "la-a": { n: 6, title: "LA grade A oesophagitis" },
    "la-bd": { n: 6, title: "LA grade B to D oesophagitis", note: "HyperKvasir groups grades B, C and D together." },
    zline: { n: 6, title: "Z-line" },
    cardia: { n: 6, title: "Cardia in retroflexion" },
    pylorus: { n: 6, title: "Pylorus" },
    polyp: { n: 6, title: "Colorectal polyp" },
    caecum: { n: 6, title: "Caecum" },
    ileum: { n: 4, title: "Terminal ileum" },
    "retro-rectum": { n: 6, title: "Rectum in retroflexion" }
  };
  var PHOTO_TOPICS = { ogd: ["la-a", "la-bd", "zline", "cardia", "pylorus"], colon: ["polyp", "caecum", "ileum", "retro-rectum"] };
  var PHOTO_REF = "Real endoscopy photos from HyperKvasir (CC BY 4.0, osf.io/mh9sj): Borgli H, et al. HyperKvasir, a comprehensive multi-class image and video dataset for gastrointestinal endoscopy. Sci Data 2020;7:283.";
  /* Owner 2026-12-16: "No image should have a credit line unless i icon is pressed and seen". Under a photo the credit
     is the app's one quiet "Image attribution and license" line (smd-attrib.js); the full reference stays in the debrief. */
  function photoCredit() {
    return G.SMD_ATTRIB ? '<p class="edl-ph-ref">' + G.SMD_ATTRIB.link({ cr: "Borgli H, et al. HyperKvasir, Sci Data 2020;7:283", li: "CC BY 4.0", u: "https://osf.io/mh9sj/" }) + "</p>" : "";
  }
  function photosOn() { try { return G.localStorage.getItem("smd_endolab_photos") !== "0"; } catch (e) { return true; } }
  // The topic that matches the view: a visible finding first, then the landmark the tip is at.
  function photoKey(s) {
    for (var i = 0; i < s.findings.length; i++) {
      var f = s.findings[i]; if (!M.findingVisible(s, f)) continue;
      if (f.scheme === "la") return f.cls === "A" ? "la-a" : "la-bd";
      if (f.scheme === "paris") return "polyp";
    }
    if (s.routeId === "ogd") {
      if (s.retro) return "cardia";
      if (s.s >= 35 && s.s < 41.5) return "zline";
      if (s.s >= 57 && s.s < 63) return "pylorus";
    } else {
      if (s.retro) return "retro-rectum";
      if (s.s >= 85) return "caecum";
    }
    return null;
  }
  var SERIES = [
    ["barretts", "Barrett's oesophagus", 40],
    ["barretts-short-segment", "Short-segment Barrett's", 48],
    ["esophagitis-a", "LA grade A", 40],
    ["esophagitis-b-d", "LA grades B to D", 50],
    ["z-line", "Z-line", 40],
    ["retroflex-stomach", "Retroflexed stomach", 35],
    ["pylorus", "Pylorus", 30],
    ["polyps", "Colorectal polyps", 150],
    ["dyed-lifted-polyps", "Dyed, lifted polyps", 85],
    ["dyed-resection-margins", "Dyed resection margins", 85],
    ["hemorrhoids", "Haemorrhoids", 5],
    ["cecum", "Caecum", 21],
    ["retroflex-rectum", "Retroflexed rectum", 35],
    ["bbps-0-1", "Bowel preparation, BBPS 0 to 1", 19],
    ["ulcerative-colitis-grade-0-1", "UC grade 0 to 1", 26],
    ["ulcerative-colitis-grade-1", "UC grade 1", 65],
    ["ulcerative-colitis-grade-1-2", "UC grade 1 to 2", 6],
    ["ulcerative-colitis-grade-2", "UC grade 2", 85],
    ["ulcerative-colitis-grade-2-3", "UC grade 2 to 3", 19],
    ["ulcerative-colitis-grade-3", "UC grade 3", 70]
  ];
  var atlas = null;
  function imagePath(x) { return "/assets/endolab/atlas-" + SERIES[x.group][0] + "-" + x.num + ".webp"; }
  function imageTitle(x) { return SERIES[x.group][1] + " · " + x.num; }
  function atlasStart(group) {
    var items = [];
    SERIES.forEach(function (series, i) {
      if (group === "uc" ? i < 14 : group === "upper" ? i > 6 : group === "lower" ? i < 7 : group !== "all" && i !== +group) return;
      for (var n = 1; n <= series[2]; n++) items.push({ group: i, num: n });
    });
    var blind = isNaN(+group);
    if (blind) {
      for (var i = items.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1)), x = items[j];
        items[j] = items[i]; items[i] = x;
      }
      items = items.slice(0, 10);
    }
    atlas = { group: group, items: items, pos: 0, blind: blind, pin: !blind && atlas && atlas.pin, missed: [], start: Date.now() };
    st.view = "atlas";
    atlasPaint();
  }
  function atlasButton(act, text, main) {
    return '<button class="' + (main ? "edl-pri" : "edl-sec") + '" data-act="atlas-' + act + '">' + esc(text) + '</button>';
  }
  function atlasPaint() {
    var a = atlas, x = a.items[a.pos], blind = a.blind, revealed = !blind || a.shown;
    var options = [["all", "Mixed"], ["uc", "Ulcerative colitis"], ["upper", "Upper GI"], ["lower", "Lower GI"]];
    var html = top("Back to cases", blind ? "Blind review" : "Photo atlas", "HyperKvasir · Cropped clinical images") +
      '<div class="edl-scroll"><div class="edl-col ev-atlas">';
    function option(key, label) {
      return '<option value="' + key + '"' + (String(key) === a.group ? " selected" : "") + '>' + esc(label) + '</option>';
    }
    html += '<select id="evTopic" aria-label="Review series"><optgroup label="Blind review · 10 images">' +
      options.map(function (o) { return option(o[0], o[1]); }).join("") + '</optgroup><optgroup label="Browse by dataset label">' +
      SERIES.map(function (s, i) { return option(i, s[1] + " (" + s[2] + ")"); }).join("") + '</optgroup></select>';
    if (!x) {
      html += '<h2 class="edl-h2">Review complete</h2><p>' + (a.items.length - a.missed.length) + ' of ' + a.items.length +
        ' self-reported matches in ' + fmtTime(Math.floor((Date.now() - a.start) / 1000)) + '.</p><div class="ev-actions">' +
        (a.missed.length ? atlasButton("retry", "Retry " + a.missed.length, true) : "") + atlasButton("more", "New round") + '</div>';
    } else {
      html += '<p class="ev-counter" tabindex="-1">' + (a.pos + 1) + ' of ' + a.items.length + (blind ? ' · ' + (revealed ? "Dataset label" : "Describe the finding before revealing") : ' · Tap an image to enlarge') + '</p>';
      function figure(item, action, label) {
        return '<figure><button class="ev-frame" data-act="atlas-' + action + '" aria-label="Enlarge ' + esc(label) + '"><img src="' + imagePath(item) + '" alt="' + esc(label) + '"></button><figcaption>' + esc(label) + '</figcaption></figure>';
      }
      html += '<div class="ev-pair">' + (a.pin ? figure(a.pin, "pinned", imageTitle(a.pin)) : "") +
        figure(x, "zoom", revealed ? imageTitle(x) : "Unlabelled view") + '</div>';
      if (revealed) {
        var prompt = x.group >= 14 ? "Compare vascular pattern, friability and ulceration. Keep grouped grades together." :
          x.group < 5 ? "Identify the top of the gastric folds and the squamocolumnar junction. A crop may omit either landmark." :
          x.group >= 7 && x.group <= 9 ? "Describe the contour, border and visible surface. Record which features are obscured." : "Which landmarks support the label? What would you need to see in another view?";
        html += '<p class="edl-small">' + esc(prompt) + '</p>';
      }
      html += '<div class="ev-actions">' + (blind ? (revealed ? atlasButton("miss", "Review again") + atlasButton("match", "Matched", true) : atlasButton("reveal", "Reveal label", true)) :
        atlasButton("prev", "Previous") + atlasButton("pin", a.pin ? "Unpin" : "Compare") + atlasButton("next", "Next", true)) + '</div>';
    }
    html += '<p class="edl-ph-ref">Labels apply to the original images. Cropping can hide findings. These examples cannot confirm histology or competence.</p>' + photoCredit() + '</div></div>';
    paint(html);
    $("evTopic").onchange = function () { atlasStart(this.value); };
    var focus = root().querySelector(".ev-counter") || $("evTopic");
    focus.focus({ preventScroll: true });
    var img = root().querySelector(".ev-pair figure:last-child img");
    if (img) {
      var check = function () {
        var ok = img.naturalWidth > 0;
        var actions = root().querySelectorAll(".ev-actions button");
        if (!img.isConnected) return;
        for (var i = 0; i < actions.length; i++) actions[i].disabled = !ok && blind;
        if (img.complete && !ok) {
          img.alt = "Image unavailable";
          root().querySelector(".ev-actions").innerHTML = atlasButton("reload", "Reload image") + atlasButton("skip", "Skip");
        }
      };
      img.onload = img.onerror = check; check();
    }
  }
  function atlasAction(act) {
    var a = atlas, x = a.items[a.pos];
    if (act === "zoom" || act === "pinned") {
      var item = act === "pinned" ? a.pin : x;
      openSheet('<h2>' + esc(a.blind && !a.shown ? "Unlabelled view" : imageTitle(item)) + '</h2><div class="ev-detail"><img src="' + imagePath(item) + '" alt="Clinical image"></div>', {});
      return;
    }
    if (act === "more") return atlasStart(a.group);
    if (act === "retry") { a.items = a.missed; a.missed = []; a.pos = 0; a.start = Date.now(); }
    if (act === "pin") { a.pin = a.pin ? null : x; if (a.pin) act = "next"; }
    if (act === "next" || act === "prev") a.pos = (a.pos + (act === "prev" ? -1 : 1) + a.items.length) % a.items.length;
    if (act === "skip") { a.items.splice(a.pos, 1); if (!a.items.length) return atlasStart(a.group); }
    if (act === "miss" || act === "match") { if (act === "miss") a.missed.push(x); a.pos++; }
    if (act !== "reload") a.shown = act === "reveal";
    atlasPaint();
  }

  function openPhoto(key, i) {
    var r = st.run; if (!r) return;
    var topics = PHOTO_TOPICS[r.s.routeId] || [], p = key && PHOTOS[key], v = (G.ENDOLAB_LOADER && G.ENDOLAB_LOADER.V) || "";
    var html = "";
    if (p) {
      i = ((i || 0) % p.n + p.n) % p.n; r.photoSeen = true;
      html += "<h2>Real photo: " + esc(p.title) + "</h2>" +
        '<img class="edl-ph" src="/assets/endolab/ph-' + key + "-" + (i + 1) + ".jpg?v=" + esc(v) + '" alt="Real endoscopy photo: ' + esc(p.title) + '" width="520" height="520">' +
        '<div class="edl-ph-nav"><button class="edl-sec" data-act="phgo" data-id="' + key + '" data-i="' + (i - 1) + '" aria-label="Previous photo">' + icon("chevron_left") + "</button>" +
        "<span>" + (i + 1) + " of " + p.n + "</span>" +
        '<button class="edl-sec" data-act="phgo" data-id="' + key + '" data-i="' + (i + 1) + '" aria-label="Next photo">' + icon("chevron_right") + "</button></div>" +
        (p.note ? '<p class="edl-ph-note">' + esc(p.note) + "</p>" : "");
    } else {
      html += "<h2>Real photos</h2><p class=\"edl-ph-note\">No real photo matches this view yet. Pick a topic.</p>";
    }
    html += '<div class="edl-opts">' + topics.map(function (k) {
      var on = k === key;
      return '<button class="edl-opt' + (on ? " on" : "") + '" aria-pressed="' + on + '" data-act="phgo" data-id="' + k + '" data-i="0">' + esc(PHOTOS[k].title) + "</button>";
    }).join("") + "</div>" +
      photoCredit();
    closeSheet(); openSheet(html, { photo: key });
  }
  function octCls() { return G.ENDOLAB_GL && G.ENDOLAB_GL.realOn && G.ENDOLAB_GL.realOn() ? " edl-oct" : ""; }
  var IMG_REF = "Mucosa texture from HyperKvasir images (CC BY 4.0, osf.io/mh9sj): Borgli H, et al. HyperKvasir, a comprehensive multi-class image and video dataset for gastrointestinal endoscopy. Sci Data 2020;7:283.";
  var st = { view: "hub", run: null, raf: 0, sheet: null, onLeave: null, store: null, drill: null, gl: null };

  /* ---------- helpers ---------- */
  function $(id) { return G.document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ls() { try { return G.localStorage; } catch (e) { return null; } }
  function lookV1() { var l = ls(); return !!l && l.getItem("smd_endolab_look") === "v1"; }
  function loadStore() {
    var d = null; try { d = JSON.parse((ls() && ls().getItem(STORE)) || "null"); } catch (e) { d = null; }
    if (!d || typeof d !== "object") d = {};
    if (!d.best || typeof d.best !== "object") d.best = {};
    if (d.mode !== "exam") d.mode = "coached";
    return d;
  }
  function saveStore() { try { if (ls()) ls().setItem(STORE, JSON.stringify(st.store)); } catch (e) {} }
  function icon(name) { return '<span class="edl-ic" aria-hidden="true">' + name + "</span>"; }
  function now() { return G.performance && G.performance.now ? G.performance.now() : Date.now(); }
  function root() {
    var el = $(ROOT_ID);
    if (!el) {
      el = G.document.createElement("div");
      el.id = ROOT_ID; el.className = "edl-overlay ev-classic";
      // A rapid close and reopen must not leave the full screen translated offscreen by dialog-motion.
      el.setAttribute("data-own-motion", "");
      el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "EndoVision");
      G.document.body.appendChild(el);
    }
    return el;
  }
  function paint(html) {
    var el = root();
    el.setAttribute("data-view", st.view);
    el.innerHTML = html + '<p class="edl-draft"><span id="edlMedium"></span>Draft content, awaiting clinical review</p>';
    return el;
  }
  function top(backLabel, title, sub, extra) {
    return '<header class="edl-top"><button class="edl-back" data-act="back" aria-label="' + esc(backLabel) + '">' + icon("arrow_back") + "</button>" +
      '<div class="edl-title"><h1>' + esc(title) + "</h1>" + (sub ? "<p>" + esc(sub) + "</p>" : "") + "</div>" + (extra || "") + "</header>";
  }
  function statusBar(on) {
    try {
      var SB = G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.StatusBar;
      if (on) { if (SB && SB.setStyle) SB.setStyle({ style: "LIGHT" }); if (SB && SB.setBackgroundColor) SB.setBackgroundColor({ color: "#f5f9fd" }); return; }
      if (G.SMD_THEME_REVEAL && G.SMD_THEME_REVEAL.syncSystemUI) G.SMD_THEME_REVEAL.syncSystemUI();
    } catch (e) {}
  }
  function routeLabel(c) { return c.route === "ogd" ? "OGD" : "Colonoscopy"; }
  function leave() { stopLoop(); dropGL(); var f = st.onLeave; st.onLeave = null; st.sheet = null; if (f) try { f(); } catch (e) {} }

  /* ---------- 3D view ----------
     When WebGL works (and smd_endolab3d is not "0"), the wall is drawn in 3D on #edlGL by ENDOLAB_GL and the 2D canvas
     on top carries only the overlay (bleeding, wash, bubbles, frame, marks). Taps still read #edlCanvas, which is the
     same size and in the same place, so the tap test is unchanged. Without WebGL the 2D drawing is used as before. */
  // The 3D engine in use: the current models, or the ones before December 2026 (smd_endolab_models "0", Earlier look, plain look).
  function engine() {
    var g = G.ENDOLAB_GL, old = G.ENDOLAB_GL1;
    try { if (g && old && (lookV1() || !g.realOn() || G.localStorage.getItem("smd_endolab_models") === "0")) return old; } catch (e) {}
    return g;
  }
  function startGL() {
    dropGL();
    var gc = $("edlGL"), stage = $("edlStage");
    var GLM = engine();
    if (gc && GLM && GLM.enabled()) { try { st.gl = GLM.create(gc); } catch (e) { st.gl = null; } }
    if (!st.gl) { if (gc && gc.parentNode) gc.parentNode.removeChild(gc); return; }
    if (stage) stage.classList.add("edl-3d");
    gc.addEventListener("webglcontextlost", function (e) { try { e.preventDefault(); } catch (x) {} if ($("edlGL") === gc) dropGL(); });
  }
  // Cases open in the 3D models; "Real view" shows the real frames, and the choice is remembered (smd_endolab_view "real").
  function realFirst() { try { return lookV1() || G.localStorage.getItem("smd_endolab_view") === "real"; } catch (e) { return false; } }
  function dropGL() {
    if (!st.gl) return;
    if (G.ENDOLAB_VIDEO) G.ENDOLAB_VIDEO.show(true);   // no 3D: the real frames, never the flat drawing
    try { st.gl.dispose(); } catch (e) {}
    st.gl = null;
    var stage = $("edlStage"); if (stage) stage.classList.remove("edl-3d");
    var gc = $("edlGL"); if (gc && gc.parentNode) gc.parentNode.removeChild(gc);
  }
  function stillMotion() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }
  function paintView(s, t, opts) {
    var cv = $("edlCanvas"); if (!cv || !cv.getContext) return;
    var ctx = cv.getContext("2d"), nbi = s.light === "nbi";
    // NBI: the 3D camera pass maps the colours itself; whatever it did not draw (the 2D layer, the 2D fallback, or a
    // 3D frame without the pass) gets the same mapping as a CSS filter.
    nbiFilter(cv, nbi);
    nbiFilter($("edlGL"), nbi && !(st.gl && st.gl.postOk && st.gl.postOk()));
    // Real-video colon: real frames on the 2D canvas; the 3D canvas is hidden, not dropped, for the other routes.
    var VID = G.ENDOLAB_VIDEO, gcv = $("edlGL");
    s.medium = "2D simulation";
    if (VID && VID.active(s)) {
      if (VID.models) VID.models(st.gl);   // the 3D view lends its polyps to the video wall
      if (gcv) gcv.style.visibility = "hidden";
      try { R.draw(ctx, s, { now: t, marks: opts.marks, force: !!opts.force, base: VID.base(s) }); return; } catch (e) {}
    }
    if (gcv) gcv.style.visibility = "";
    if (st.gl) {
      try { st.gl.draw(s, { now: stillMotion() ? 0 : t, force: !!opts.force }); R.drawOverlay(ctx, s, { now: t, marks: opts.marks, force: !!opts.force, lens: !st.gl.postOk(), src: gcv });
        if (s.water && st.gl.postOk()) nbiFilter(cv, false);   // the water shows the 3D picture, which has its NBI colours already
        s.medium = "3D simulation"; return; }
      catch (e) { dropGL(); }
    }
    try { R.draw(ctx, s, { now: t, marks: opts.marks, force: !!opts.force }); } catch (e) {}
  }

  /* ---------- open, close, back ---------- */
  function open() {
    var el = root();
    if (!el.classList.contains("on")) { try { st._prevFocus = G.document.activeElement; } catch (e) { st._prevFocus = null; } }
    try { if (G.SMD_hideHome) G.SMD_hideHome(); } catch (e) {}
    st.store = loadStore();
    el.classList.add("on");
    G.document.body.classList.add("edl-lock");
    statusBar(true);
    renderHub();
    return true;
  }
  function close() {
    leave();
    var el = $(ROOT_ID);
    if (el) { el.classList.remove("on"); el.innerHTML = ""; }
    G.document.body.classList.remove("edl-lock");
    statusBar(false);
    try { if (G.SMD_showHome) G.SMD_showHome(); } catch (e) {}
    try { if (st._prevFocus && st._prevFocus.focus) st._prevFocus.focus(); } catch (e) {}
    st._prevFocus = null; st.run = null; st.drill = null; st.view = "hub";
  }
  function isOpen() { var el = $(ROOT_ID); return !!(el && el.classList.contains("on")); }
  function back() {
    if (!isOpen()) return false;
    if (st.sheet) { closeSheet(); return true; }
    if (st.view === "hub") { close(); return true; }
    leave(); renderHub();
    return true;
  }

  /* ---------- hub ---------- */
  /* Module sample (module-samples.js, smd_module_samples): a free account keeps the first two cases of each route.
   * The Quick classify, atlas, snare and therapy rows stay open. Flag off: sampleLocked is always false. */
  function sampleLocked(id) {
    var S = G.SMD_MODULE_SAMPLES, c = S && S.active() && M.caseById(id);
    if (!c) return false;
    var same = M.CASES.filter(function (x) { return x.route === c.route; });
    for (var i = 0; i < same.length; i++) if (same[i].id === id) return S.caseLocked(i, S.LIMITS.endoCases);
    return false;
  }
  function renderHub() {
    atlas = null; leave(); st.view = "hub"; st.run = null; st.drill = null;
    var s = st.store, coached = s.mode !== "exam", v1 = lookV1();
    var route = st.route || "ogd";
    function tile(id, label) {
      return '<button data-act="route" data-id="' + id + '" aria-pressed="' + (route === id) + '"><span class="ev-art ev-' + id + '" aria-hidden="true"></span><span class="ev-route-t">' + label + '</span></button>';
    }
    var options = M.CASES.filter(function (c) { return c.route === route; }).map(function (c) {
      var best = s.best[c.id + "-v2"];
      return '<option value="' + esc(c.id) + '"' + (c.id === st.choice ? ' selected' : '') + '>' +
        esc(c.title + " · " + c.level) + (sampleLocked(c.id) ? " · Pro" : "") + (best != null ? " · Best " + best + "%" : "") + '</option>';
    }).join("");
    var db = s.best.drill;
    var html = '<div class="edl-scroll ev-home"><div class="edl-col">' +
      '<button class="edl-back" data-act="back" aria-label="Close EndoVision">×</button>' +
      '<strong>StewardMD</strong><h1>EndoVision</h1><div class="ev-art ev-scope"></div>' +
      '<h2>EndoSim</h2><div class="ev-routes">' + tile("ogd", "Upper GI") + tile("colon", "Colonoscopy") + '</div>' +
      '<div class="ev-pick"><select id="evCase" aria-label="Simulation case">' + options + '</select>' + icon("expand_more") + '</div>' +
      '<button class="ev-start" data-act="simulate">' + icon("play_arrow") + '<span>Start simulation</span></button>' +
      '<button class="ev-row" data-act="drill"><span>Quick classify<small>Forrest, Los Angeles and Paris · ' + DRILL_N + ' questions' +
      (db != null ? ' · Best ' + db + '/' + DRILL_N : '') + '</small></span>' + icon("chevron_right") + '</button>' +
      (photosOn() ? '<button class="ev-row" data-act="atlas"><span>Photo atlas<small>954 clinical images · Compare views and review blind</small></span>' + icon("chevron_right") + '</button>' : "") +
      (G.ENDOLAB_GL && G.ENDOLAB_GL.enabled() ? '<button class="ev-row" data-act="snare"><span>Cold snare practice<small>3D placement · Three polyp sizes</small></span>' + icon("chevron_right") + '</button>' : "") +
      (therapyOn() ? '<button class="ev-row" data-act="therapy"><span>Therapy lab<small>EMR, haemostasis, closure and retrieval</small></span>' + icon("chevron_right") + '</button>' : "") +
      clinicalCard() +
      '<details class="edl-how" id="evSettings"><summary>Simulation settings · ' + (coached ? 'Coached' : 'Exam') + '</summary>' +
      '<div class="edl-seg" role="radiogroup" aria-label="Mode">' +
      '<button role="radio" aria-checked="' + coached + '" class="' + (coached ? "on" : "") + '" data-act="mode" data-id="coached">Coached</button>' +
      '<button role="radio" aria-checked="' + !coached + '" class="' + (!coached ? "on" : "") + '" data-act="mode" data-id="exam">Exam</button></div>' +
      '<p class="edl-mut edl-small">' + (coached ? "Coached: a tip line guides each move, and each grade is checked as you give it." : "Exam: no tips and no checks until the debrief.") + "</p>" +
      '<div class="edl-seg" role="radiogroup" aria-label="Look">' +
      '<button role="radio" aria-checked="' + !v1 + '" class="' + (!v1 ? "on" : "") + '" data-act="look" data-id="latest">Latest look</button>' +
      '<button role="radio" aria-checked="' + v1 + '" class="' + (v1 ? "on" : "") + '" data-act="look" data-id="v1">Earlier look</button></div>' +
      '<p class="edl-mut edl-small">' + (v1 ? "Earlier look: the wall textures and lesion clips from before the December update, to compare." : "Latest look: newest wall textures and lesion clips, with duodenal bulb ulcers.") + "</p>" +
      '</details>' +
      '<details class="edl-how"><summary>Controls</summary><ul>' +
      "<li><b>Steer:</b> drag on the image to angle the tip. Keep the dark lumen in the middle.</li>" +
      "<li><b>Push and Pull:</b> hold to advance or withdraw. Pushing into the wall gives a red-out and hurts.</li>" +
      "<li><b>Twist:</b> hold to rotate the scope. Pulling back with a clockwise twist straightens a loop.</li>" +
      "<li><b>Air, Suction, Wash:</b> hold. Air opens the lumen, suction clears fluid, wash clears residue and blood.</li>" +
      "<li><b>Photo:</b> records the landmarks in view. <b>Tap a lesion</b> on the image to mark and grade it.</li>" +
      "<li><b>Keyboard:</b> arrows steer, W and S push and pull, Q and E twist, A air, X suction, R wash, space photo.</li></ul></details>" +
      "</div></div>";
    paint(html);
  }

  function clinicalCard() {
    var L = G.ENDOREPORT_LOADER; var on = false;
    try { on = !!(L && L.enabled()); } catch (e) { on = false; }
    if (!on) return "";
    return '<button class="ev-row" data-act="clinical"><span>EndoScribe<small>Procedure reports</small></span>' + icon("chevron_right") + '</button>';
  }

  /* ---------- run ---------- */
  function startCase(id, seed) {
    if (sampleLocked(id)) return G.SMD_MODULE_SAMPLES.deny("endovision");
    leave();
    var c = M.caseById(id); if (!c) return renderHub();
    seed = seed || ((Math.random() * 1e9) | 0) + 1;
    var s = M.newState(id, seed);
    if (stillMotion()) s.hand = null;   // reduced motion: no hand tremor
    st.view = "run";
    st.run = { c: c, s: s, input: { push: 0, twist: 0, air: false, suction: false, wash: false }, keys: {}, msgN: 0, msgUntil: 0, msg: "", flash: 0, last: 0, coached: st.store.mode !== "exam", hudT: 0 };
    var ogd = c.route === "ogd";
    if (G.ENDOLAB_VIDEO) G.ENDOLAB_VIDEO.load((G.ENDOLAB_LOADER && G.ENDOLAB_LOADER.V) || "", c.route);
    var html = top("Leave the case", c.title.split(":")[0], st.run.coached ? "Coached" : "Exam",
      '<button class="edl-finish" data-act="finish">Finish</button>') +
      '<div class="edl-run">' +
      '<div class="edl-status">' +
      '<div class="edl-hud edl-hud-bl" id="edlSeg"></div>' +
      '<div class="edl-hud edl-hud-tl" id="edlCm">0 cm</div><div class="edl-hud edl-hud-tr" id="edlTime">0:00</div>' +
      '<div class="edl-hud edl-hud-br">Comfort <span class="edl-meter" title="Patient comfort"><span id="edlComfort"></span></span></div>' +
      '</div>' +
      '<div class="edl-monitor">' +
      '<div class="edl-stage' + octCls() + '" id="edlStage">' +
      '<canvas id="edlGL" class="edl-canvas edl-gl" aria-hidden="true"></canvas>' +
      '<canvas id="edlCanvas" class="edl-canvas" role="img" aria-label="Endoscopic view"></canvas>' +
      '<div class="edl-flash" id="edlFlash"></div>' + NBI_SVG +
      '<div class="edl-toast" id="edlToast" aria-live="polite"></div>' +
      "</div></div>" +
      '<div class="edl-lesson">' +
      '<button class="edl-brief" data-act="brief">' + icon("assignment") + 'Case brief<span id="edlCount"></span>' + icon("chevron_right") + '</button>' +
      (st.run.coached ? '<p class="edl-coach" id="edlCoach" aria-live="polite"></p>' : "") +
      '</div><div class="edl-deck">' +
      '<div class="edl-ctl">' +
      '<div class="edl-row">' +
      hold("twist", -1, "rotate_left", "Twist anticlockwise") +
      hold("push", -1, "arrow_downward", "Pull", true) +
      hold("push", 1, "arrow_upward", "Push", true) +
      hold("twist", 1, "rotate_right", "Twist clockwise") +
      "</div>" +
      '<div class="edl-row">' +
      hold("air", 1, "air", "Air") + hold("suction", 1, "vertical_align_bottom", "Suction") + hold("wash", 1, "water_drop", "Wash") +
      '<button class="edl-btn" data-act="centre" aria-label="Centre tip">' + icon("filter_center_focus") + "<span>Centre</span></button>" +
      "</div>" +
      '<div class="edl-row edl-row-sm">' +
      (ogd ? '<button class="edl-btn" data-act="retro" id="edlRetro">' + icon("u_turn_left") + "<span>Retroflex</span></button>" +
          '<button class="edl-btn" data-act="nbi" id="edlNbi" aria-pressed="false">' + icon("filter_b_and_w") + "<span>Sim NBI</span></button>"
        : '<button class="edl-btn" data-act="position" id="edlPos">' + icon("airline_seat_flat") + "<span>Left</span></button>" +
          '<button class="edl-btn" data-act="pressure">' + icon("back_hand") + "<span>Pressure</span></button>") +
      (G.ENDOLAB_VIDEO ? '<button class="edl-btn" data-act="realview" id="edlReal" aria-pressed="false">' + icon("videocam") + "<span>Real view</span></button>" : "") +
      (photosOn() ? '<button class="edl-btn" data-act="realpic" aria-label="Photo atlas">' + icon("image") + "<span>Atlas</span></button>" : "") +
      '<button class="edl-btn edl-photo" data-act="photo" aria-label="Capture photo">' + icon("photo_camera") + "<span>Capture</span></button>" +
      "</div></div></div>" +
      "</div>";
    paint(html);
    wireRun();
    st.onLeave = unwireRun;
    startGL();
    if (G.ENDOLAB_VIDEO) G.ENDOLAB_VIDEO.show(!st.gl || realFirst());
    sizeCanvas();
    st.run.last = now();
    showBrief();
    loop();
  }
  function showBrief() {
    var c = st.run.c;
    openSheet('<div class="edl-over">EndoSim · ' + routeLabel(c) + '</div><h2>Case brief</h2><p>' + esc(c.stem) + '</p><div class="edl-caps" id="edlCaps"></div>' +
      '<div class="edl-sheet-foot"><button class="edl-pri" data-act="sheetx">' + (st.run.s.t > 0 ? "Resume" : "Begin procedure") + "</button></div>");
    renderCaps();
  }
  function hold(kind, val, ic, label, big) {
    return '<button class="edl-btn edl-hold' + (big ? " edl-big" : "") + '" data-hold="' + kind + '" data-val="' + val + '" aria-label="' + esc(label) + '">' + icon(ic) + "<span>" + esc(kind === "twist" ? (val < 0 ? "Twist left" : "Twist right") : label) + "</span></button>";
  }
  function sizeCanvas() {
    var cv = $("edlCanvas"), stage = $("edlStage"); if (!cv || !stage) return;
    var w = stage.clientWidth || 320, dpr = Math.min(2, G.devicePixelRatio || 1), px = Math.round(w * dpr);
    if (cv.width !== px) { cv.width = px; cv.height = px; }
    // The 3D view is capped a little lower: its shading runs per pixel, and 1.5x is sharp on a phone.
    var gc = $("edlGL"), gp = Math.round(w * Math.min(1.5, G.devicePixelRatio || 1));
    if (gc && gc.width !== gp) { gc.width = gp; gc.height = gp; }
  }
  function stopLoop() { if (st.raf) { try { (G.cancelAnimationFrame || G.clearTimeout)(st.raf); } catch (e) {} st.raf = 0; } }
  function loop() {
    var r = st.run; if (!r || st.view !== "run") return;
    var t = now(), dt = Math.min(0.1, Math.max(0, (t - r.last) / 1000)); r.last = t;
    keyInput(r);
    // The scope is eased in, not switched on: a push or pull starts slowly and reaches full speed in about 0.6 s.
    var pw = r.input.push; r.pv = pw ? Math.min(1, Math.max(0.3, r.pvS === pw ? r.pv : 0) + dt * 1.2) : 0; r.pvS = pw;
    r.input.push = pw * r.pv;
    if (!st.sheet) M.step(r.s, r.input, dt);
    paintView(r.s, t, { marks: r.s.marks.map(function (m) { return m.id; }) });
    hud(r, t);
    st.raf = (G.requestAnimationFrame || function (f) { return G.setTimeout(f, 33); })(loop);
  }
  function fmtTime(sec) { var m = Math.floor(sec / 60), s = Math.floor(sec % 60); return m + ":" + (s < 10 ? "0" : "") + s; }
  function hud(r, t) {
    var s = r.s, rt = M.ROUTES[s.routeId], seg = M.segAt(rt, s.s);
    if (t - r.hudT > 120) {
      r.hudT = t;
      var set = function (id, v) { var e = $(id); if (e && e.textContent !== v) e.textContent = v; };
      set("edlMedium", (s.medium || "Simulation") + " · ");
      set("edlCm", Math.round(s.s + s.loop) + " cm" + (s.loop > 4 ? " · loop" : ""));
      set("edlTime", fmtTime(s.t) + (s.reached ? " · out " + fmtTime(Math.max(0, s.t - s.reachedT)) : ""));
      set("edlSeg", r.coached ? seg.name : "");
      var cf = $("edlComfort"); if (cf) { cf.style.width = Math.round(s.comfort) + "%"; cf.className = s.comfort < 30 ? "bad" : (s.comfort < 60 ? "warn" : ""); }
      if (r.coached) set("edlCoach", M.coach(s));
      var rb = $("edlRetro"); if (rb) { rb.setAttribute("aria-pressed", String(!!s.retro)); rb.classList.toggle("on", !!s.retro); rb.disabled = !s.retro && !M.canRetro(s); }
      var rv = $("edlReal"); if (rv) { var rvOn = G.ENDOLAB_VIDEO.on(); rv.classList.toggle("on", rvOn); rv.setAttribute("aria-pressed", rvOn ? "true" : "false"); }
      var nb = $("edlNbi"); if (nb) { var nbOn = s.light === "nbi"; nb.classList.toggle("on", nbOn); nb.setAttribute("aria-pressed", nbOn ? "true" : "false"); }
      if (s.msgs.length !== r.msgN) { r.msgN = s.msgs.length; if (s.msgs.length) toastRun(s.msgs[s.msgs.length - 1].text); }
    }
    var tt = $("edlToast"); if (tt && r.msgUntil && t > r.msgUntil) { tt.classList.remove("on"); r.msgUntil = 0; }
    var fl = $("edlFlash"); if (fl && r.flash && t > r.flash) { fl.classList.remove("on"); r.flash = 0; }
  }
  function toastRun(text) { var r = st.run, e = $("edlToast"); if (!r || !e) return; e.textContent = text; e.classList.add("on"); r.msgUntil = now() + 2600; }
  function keyInput(r) {
    var k = r.keys, hv = r.held || {};
    r.input.push = (hv.push || 0) || ((k.w || k.W ? 1 : 0) - (k.s || k.S ? 1 : 0));
    r.input.twist = (hv.twist || 0) || ((k.e || k.E ? 1 : 0) - (k.q || k.Q ? 1 : 0));
    r.input.air = !!(hv.air || k.a || k.A); r.input.suction = !!(hv.suction || k.x || k.X); r.input.wash = !!(hv.wash || k.r || k.R);
    var dx = (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0), dy = (k.ArrowDown ? 1 : 0) - (k.ArrowUp ? 1 : 0);
    if (dx || dy) M.setTip(r.s, r.s.tipX + dx * 0.025, r.s.tipY + dy * 0.025);
  }

  /* Pointer: a drag on the image steers the tip; a short tap marks a lesion. Hold buttons set an input while pressed. */
  var bound = null;
  function wireRun() {
    var el = root(), cv = $("edlCanvas"), r = st.run; r.held = {};
    var drag = null;
    function rel(e) { var b = cv.getBoundingClientRect(); var half = b.width / 2; return { x: (e.clientX - b.left - half) / (half * 0.97), y: (e.clientY - b.top - half) / (half * 0.97), w: b.width }; }
    function down(e) { if (st.sheet) return; var p = rel(e); drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: now(), tx: r.s.tipX, ty: r.s.tipY, w: p.w, moved: false }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); }
    function move(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (Math.abs(dx) + Math.abs(dy) > 8) drag.moved = true;
      if (drag.moved) M.setTip(r.s, drag.tx + dx / drag.w * 2.2, drag.ty + dy / drag.w * 2.2);
    }
    function up(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null;
      if (!d.moved && now() - d.t0 < 450) tapMark(rel(e));
    }
    cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", function () { drag = null; });
    function hdown(e) {
      var b = e.target.closest && e.target.closest("[data-hold]"); if (!b) return;
      e.preventDefault(); r.held[b.getAttribute("data-hold")] = +b.getAttribute("data-val"); b.classList.add("down");
      try { b.setPointerCapture(e.pointerId); } catch (x) {}
    }
    function hup(e) {
      var b = e.target.closest && e.target.closest("[data-hold]"); if (!b) return;
      r.held[b.getAttribute("data-hold")] = 0; b.classList.remove("down");
    }
    el.addEventListener("pointerdown", hdown); el.addEventListener("pointerup", hup); el.addEventListener("pointercancel", hup);
    el.addEventListener("lostpointercapture", hup);
    function kd(e) {
      if (st.view !== "run" || st.sheet) return;
      if (/^(w|s|q|e|a|x|r|W|S|Q|E|A|X|R|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(e.key)) { r.keys[e.key] = true; e.preventDefault(); }
      if (e.key === " ") { e.preventDefault(); photo(); }
    }
    function ku(e) { r.keys[e.key] = false; if (e.key.length === 1) { r.keys[e.key.toLowerCase()] = false; r.keys[e.key.toUpperCase()] = false; } }
    function rs() { sizeCanvas(); }
    G.addEventListener("keydown", kd); G.addEventListener("keyup", ku); G.addEventListener("resize", rs);
    var observer = G.ResizeObserver ? new G.ResizeObserver(rs) : null;
    if (observer) observer.observe($("edlStage"));
    bound = { observer: observer, el: el, hdown: hdown, hup: hup, kd: kd, ku: ku, rs: rs };
  }
  function unwireRun() {
    if (!bound) return;
    bound.el.removeEventListener("pointerdown", bound.hdown); bound.el.removeEventListener("pointerup", bound.hup);
    bound.el.removeEventListener("pointercancel", bound.hup); bound.el.removeEventListener("lostpointercapture", bound.hup);
    G.removeEventListener("keydown", bound.kd); G.removeEventListener("keyup", bound.ku); G.removeEventListener("resize", bound.rs);
    if (bound.observer) bound.observer.disconnect();
    bound = null;
  }
  function snap(r) {
    try {
      var cv = $("edlCanvas"), c = G.document.createElement("canvas");
      c.width = c.height = 384;
      var ctx = c.getContext("2d");
      paintView(r.s, now(), { marks: [] });
      if (r.s.medium === "Frame pending") return null;
      if (r.s.medium === "3D simulation") ctx.drawImage($("edlGL"), 0, 0, 384, 384);
      ctx.drawImage(cv, 0, 0, 384, 384);
      return c.toDataURL("image/jpeg", 0.9);
    } catch (e) { return null; }
  }
  function reviewImages(r) {
    var html = "";
    if (r.c.goal.inspection) {
      html += '<h2 class="edl-h2">Inspection by segment</h2><p class="edl-small">Each 3 cm section has eight directions. Aim off centre and hold each view clear for a quarter second. Repeated views earn no extra credit. This estimates steering, not mucosal coverage.</p>';
      html += M.inspection(r.s).map(function (x) {
        var n = Math.round(100 * x.seen / x.total);
        return '<div class="ev-sector"><span>' + esc(x.name) + '</span><progress value="' + n + '" max="100" aria-label="' + esc(x.name) + '"></progress><b>' + n + '%</b></div>';
      }).join("");
    }
    if (r.shots) html += '<h2 class="edl-h2">Last ' + r.shots.length + ' captures</h2><p class="edl-small">Review framing and clarity. Only landmark presence is scored. Images clear when you leave.</p><div class="ev-shots">' +
      r.shots.map(function (x, i) {
        return '<button data-act="enlarge" data-id="' + i + '"><img alt="" src="' + x.image + '">' + esc(x.caption) + '</button>';
      }).join("") + '</div>';
    return html;
  }
  function photo() {
    var r = st.run; if (!r) return;
    var issue = M.viewProblem(r.s);
    if (r.s.light === "nbi") issue = "Switch to white light for a photo";
    if (issue) { toastRun(issue + ". Retake when clear."); return; }
    var shot = snap(r);
    if (!shot) { toastRun("Image unavailable. Try again."); return; }
    var got = M.capture(r.s);
    r.shots = r.shots || [];
    var name = got.map(function (g) { return g.name; }).join(", ") || "No landmark";
    r.shots.push({ image: shot, caption: name + " · " + Math.round(r.s.s) + " cm · " + r.s.medium });
    if (r.shots.length > 24) r.shots.shift();
    var fl = $("edlFlash"); if (fl) { fl.classList.add("on"); r.flash = now() + 160; }
    toastRun(got.length ? "Photo: " + got.map(function (g) { return g.name; }).join(", ") : "Photo taken. No landmark in view.");
    renderCaps();
  }
  function renderCaps() {
    var r = st.run, el = $("edlCaps"); if (!r) return;
    var g = r.c.goal.landmarks, done = {};
    r.s.captures.forEach(function (c) { if (c.id) done[c.id] = 1; });
    $("edlCount").textContent = g.length ? g.filter(function (id) { return done[id]; }).length + " / " + g.length + " photos" : "Instructions";
    if (!el || !g.length) return;
    el.innerHTML = '<p class="edl-small edl-mut">Landmark checklist</p><ul class="edl-chips">' + g.map(function (id) {
      var lm = M.landmarkById(r.s.routeId, id);
      return '<li class="' + (done[id] ? "ok" : "") + '">' + (done[id] ? icon("check") : "") + esc(lm.name) + "</li>";
    }).join("") + "</ul>";
  }
  function tapMark(p) {
    var r = st.run; if (!r) return;
    var f = M.markAt(r.s, p.x, p.y);
    if (!f) { toastRun("Nothing to mark there."); return; }
    classifySheet(f);
  }
  function classifySheet(f) {
    var r = st.run, sc = M.SCHEMES[f.scheme], prev = null;
    r.s.marks.forEach(function (m) { if (m.id === f.id) prev = m; });
    var html = '<h2>' + esc(sc.name) + "</h2><p class=\"edl-mut edl-small\">" + esc(sc.what) + "</p>" +
      '<div class="edl-opts" role="radiogroup" aria-label="Class">' + sc.classes.map(function (c) {
        var on = prev && prev.cls === c.id;
        return '<button role="radio" aria-checked="' + !!on + '" class="edl-opt' + (on ? " on" : "") + '" data-act="pick" data-id="' + c.id + '">' + esc(c.name) + "</button>";
      }).join("") + "</div>";
    if (f.scheme === "paris") {
      html += '<p class="edl-small edl-mut">Size</p><div class="edl-opts edl-opts-4" role="radiogroup" aria-label="Size">' + M.SIZE_BUCKETS.map(function (b) {
        var on = prev && prev.size === b.id;
        return '<button role="radio" aria-checked="' + !!on + '" class="edl-opt' + (on ? " on" : "") + '" data-act="size" data-id="' + b.id + '">' + esc(b.name) + "</button>";
      }).join("") + "</div>";
    }
    html += '<div class="edl-fb" id="edlFb" aria-live="polite"></div><div class="edl-sheet-foot"><button class="edl-pri" data-act="save" disabled>Save</button></div>';
    openSheet(html, { f: f, cls: prev ? prev.cls : null, size: prev ? prev.size : null });
    syncSave();
  }
  function syncSave() {
    var sh = st.sheet; if (!sh || !sh.f) return;
    var ok = !!sh.cls && (sh.f.scheme !== "paris" || !!sh.size);
    var b = root().querySelector('[data-act="save"]'); if (b) b.disabled = !ok;
  }
  function saveMark() {
    var sh = st.sheet, r = st.run; if (!sh || !r) return;
    M.answer(r.s, sh.f.id, sh.cls, sh.size);
    if (r.coached && !sh.checked) {
      sh.checked = true;
      var c = M.schemeClass(sh.f.scheme, sh.f.cls), right = sh.cls === sh.f.cls, sizeOk = sh.f.scheme !== "paris" || sh.size === M.sizeBucket(sh.f.sizeMm);
      var fb = $("edlFb");
      if (fb) fb.innerHTML = '<p class="' + (right && sizeOk ? "edl-ok" : "edl-bad") + '"><b>' + (right ? "Right: " : "This is ") + esc(c.name) + ".</b> " + esc(c.look) +
        (sh.f.scheme === "paris" ? " Size about " + sh.f.sizeMm + " mm." + (sizeOk ? "" : " Your size band was off.") : "") + "</p>";
      var b = root().querySelector('[data-act="save"]'); if (b) b.textContent = "Done";
      return;
    }
    closeSheet();
    toastRun("Marked.");
  }
  function openSheet(html, data) {
    st.sheet = data || {};
    var el = root(), sh = G.document.createElement("div");
    sh.className = "edl-scrim"; sh.id = "edlSheet";
    sh.innerHTML = '<div class="edl-sheet" role="dialog" aria-modal="true"><button class="edl-x" data-act="sheetx" aria-label="Close">' + icon("close") + "</button>" + html + "</div>";
    st.sheet.returnFocus = G.document.activeElement;
    Array.prototype.forEach.call(el.children, function (child) { child.inert = true; });
    el.appendChild(sh);
    var r = st.run; if (r) { r.held = {}; r.keys = {}; }
    try { var b = sh.querySelector("button"); if (b) b.focus(); } catch (e) {}
  }
  function closeSheet() {
    var e = $("edlSheet"), target = st.sheet && st.sheet.returnFocus;
    if (e && e.parentNode) {
      e.parentNode.removeChild(e);
      Array.prototype.forEach.call(root().children, function (child) { child.inert = false; });
    }
    st.sheet = null;
    if (st.run) st.run.last = now();
    if (target && target.isConnected && target.focus) target.focus({ preventScroll: true });
  }

  function finish() {
    var r = st.run; if (!r) return;
    if (r.c.goal.bbps && !r.s.bbpsAnswer) return bbpsSheet();
    stopLoop(); M.end(r.s);
    renderDebrief();
  }
  function bbpsSheet() {
    var sc = M.SCHEMES.bbps, html = "<h2>" + esc(sc.name) + "</h2><p class=\"edl-mut edl-small\">Score each segment as it looked after washing. " + esc(sc.rule) + "</p>";
    sc.segments.forEach(function (sg) {
      html += '<p class="edl-small"><b>' + esc(sg.name) + '</b></p><div class="edl-opts edl-opts-4" role="radiogroup" aria-label="' + esc(sg.name) + '">' + sc.classes.map(function (c) {
        return '<button role="radio" aria-checked="false" class="edl-opt" data-act="bb" data-seg="' + sg.id + '" data-id="' + c.id + '" title="' + esc(c.look) + '">' + esc(c.name) + "</button>";
      }).join("") + "</div>";
    });
    html += '<ul class="edl-small edl-mut edl-legend">' + sc.classes.map(function (c) { return "<li><b>" + esc(c.name) + ":</b> " + esc(c.look) + "</li>"; }).join("") + "</ul>" +
      '<div class="edl-sheet-foot"><button class="edl-pri" data-act="bbsave" disabled>See the debrief</button></div>';
    openSheet(html, { bb: {} });
  }

  /* ---------- debrief ---------- */
  function renderDebrief() {
    var r = st.run, s = r.s, c = r.c, sc = M.score(s);
    st.view = "debrief";
    var best = st.store.best[c.id + "-v2"];
    if (best == null || sc.total > best) { st.store.best[c.id + "-v2"] = sc.total; saveStore(); }
    var parts = sc.parts.map(function (p) {
      var pct = Math.round(100 * p.got / p.max);
      return '<li><div class="edl-part"><span>' + esc(p.label) + "</span><b>" + p.got + " / " + p.max + '</b></div><span class="edl-bar"><span style="width:' + pct + '%"></span></span>' +
        (p.missing && p.missing.length ? '<p class="edl-small edl-mut">Missing: ' + esc(p.missing.join(", ")) + "</p>" : "") +
        (p.id === "technique" ? '<p class="edl-small edl-mut">Time on the wall ' + p.wall + " s, largest loop " + p.loop + " cm, missed taps " + s.misses + ".</p>" : "") + "</li>";
    }).join("");
    var finds = sc.findings.map(function (row) {
      var f = row.finding, cl = M.schemeClass(f.scheme, f.cls), mk = row.mark;
      var your = mk ? M.schemeClass(f.scheme, mk.cls) : null;
      var where = M.segAt(M.ROUTES[s.routeId], f.at).name + ", about " + Math.round(f.at) + " cm";
      var plan = f.scheme === "paris" ? M.polypPlan(f.cls, f.sizeMm) : (cl.plan || "");
      return '<li class="edl-find"><p><b>' + esc(cl.name) + "</b>" + (f.scheme === "paris" ? ", " + f.sizeMm + " mm" : "") + " · " + esc(where) + (f.hidden ? " · behind a fold" : "") + "</p>" +
        '<p class="' + (row.ok ? "edl-ok" : "edl-bad") + ' edl-small">' + (mk ? "You said " + esc(your ? your.name : mk.cls) + (row.sizeOk === false ? ", size band off" : "") + "." : "Not found.") + "</p>" +
        '<p class="edl-small">' + esc(cl.look) + (plan ? " " + esc(plan) : "") + "</p></li>";
    }).join("");
    var bb = "";
    if (c.goal.bbps && s.bbps) {
      var a = s.bbpsAnswer || {};
      bb = '<h2 class="edl-h2">Bowel preparation</h2><p class="edl-small">True scores: right ' + s.bbps.right + ", transverse " + s.bbps.transverse + ", left " + s.bbps.left +
        " (total " + M.bbpsTotal(s.bbps) + ", " + (M.bbpsAdequate(s.bbps) ? "adequate" : "not adequate") + "). Yours: right " + esc(a.right) + ", transverse " + esc(a.transverse) + ", left " + esc(a.left) + ".</p>";
    }
    var refs = c.refs.slice(); if (c.goal.bbps) M.SCHEMES.bbps.refs.forEach(function (x) { if (refs.indexOf(x) < 0) refs.push(x); });
    if (c.route === "ogd" && G.ENDOLAB_GL && G.ENDOLAB_GL.realOn()) refs.push(IMG_REF);
    if (r && r.photoSeen) refs.push(PHOTO_REF);
    var html = top("Back to cases", "Debrief", c.title) +
      '<div class="edl-scroll"><div class="edl-col">' +
      '<div class="edl-total"><b>' + sc.total + '%</b><span><strong class="edl-summary">Practice score</strong>' + (sc.total >= 80 ? "Well done." : (sc.total >= 50 ? "A fair run. The breakdown shows where the points went." : "Worth another go. The breakdown shows where the points went.")) + "</span></div>" +
      '<ul class="edl-parts">' + parts + "</ul>" +
      reviewImages(r) +
      (finds ? '<h2 class="edl-h2">Findings</h2><ul class="edl-finds">' + finds + "</ul>" : "") + bb +
      '<h2 class="edl-h2">Teaching point</h2><p>' + esc(c.teach) + "</p>" +
      '<h2 class="edl-h2">Reference</h2><ol class="edl-refs">' + refs.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ol>" +
      '<div class="edl-foot"><button class="edl-pri" data-act="again">Try a new patient</button><button class="edl-sec" data-act="back">Back to cases</button></div>' +
      "</div></div>";
    paint(html);
  }

  /* ---------- quick classify drill ---------- */
  function therapyOn() {
    try { return !!G.ENDOLAB_GL && G.ENDOLAB_GL.enabled() && (!ls() || ls().getItem("smd_endolab_therapy") !== "0"); }
    catch (e) { return false; }
  }
  function therapyLab(mode,location) {
    leave();
    st.view = "therapy";
    var q = M.newTherapy(mode,location), site=M.SITES[q.site], s = R.drillState({scheme:"paris",kind:"polyp",cls:"Is",clock:6,seed:22,sizeMm:8});
    s.s = site.at-1.6; s.findings[0].at = site.at; s.tipX = 0; s.tipY = 0.34; s.air = 0.92; s.snare = q;
    var phases = {
      lift:["Submucosal lift","Position the needle tip on the turquoise perimeter.","Simulate lift","xy"],
      review:["Absent lift","Reassess the lesion. This model cannot establish the cause.","",""],
      snare:["EMR capture","Adjust the loop to enclose the raised perimeter without extending beyond the working area.","Secure loop","xywa"],
      energy:["Virtual electrosurgery","Hold to activate. Release to pause. Coagulation adds heat without dividing this model. The scales do not represent device settings or clinical timing.","",""],
      separate:["Division","Following the separated specimen.","",""],
      thermal:["Heat limit","Activation locked. Review the incomplete division and stop.","",""],
      clear:["Obscured bed","Restore visibility before attempting targeted haemostasis.","Irrigate and aspirate",""],
      control:["Bleeding point","Centre the clip across the visible red point.","Deploy clip","xya"],
      inspect:["Reinspection","Check the bed for renewed flow before closure.","Recheck field",""],
      close:["Defect closure","Span the paired turquoise marks with the clip jaws.","Approximate edges","xya"],
      retrieve:["Specimen retrieval","Enclose the free fragment in the net.","Retrieve specimen","xyw"],
      label:["Specimen check","Which location belongs on the specimen label?",site.name,""],
      done:["Case review","Simulation finished.","",""],
      stopped:["Case review","Exercise paused for review.","",""]
    };
    paint(top("Back to cases","Therapy lab",site.name+" · Simulated EMR") +
      '<div class="edl-stage edl-stage-still" id="edlStage"><canvas id="edlGL" class="edl-canvas edl-gl" aria-label="3D therapy field"></canvas><canvas id="edlCanvas" hidden></canvas></div>' +
      '<div class="edl-scroll"><div class="edl-col ev-bench"><div class="ev-sites"><select id="evSite" aria-label="Anatomical site">' + Object.keys(M.SITES).map(function (key) { return '<option value="'+key+'">'+M.SITES[key].name+'</option>'; }).join("") + '</select><select id="evScenario" aria-label="Scenario"><option value="standard">EMR and clip closure</option><option value="rebleed">Recurrent bleeding</option><option value="nonlift">Absent lift</option></select></div>' +
      '<div id="evMotion"><div class="ev-modes"><button id="evScope">Drag scope</button><button id="evTool">Drag tool</button><button id="evCentre">Recenter</button></div>' +
      '<div class="ev-axes"><label>Pull / push<input id="evDepth" type="range" min="-150" max="65" value="0"></label><label>Roll<input id="evRoll" type="range" min="-180" max="180" value="0"></label></div></div>' +
      '<div id="evWork"></div><p class="edl-ph-ref">Synthetic lesion selected for EMR. Closure is a practice task, not a recommendation for every site. Controls use model coordinates. This exercise omits energy settings, tissue depth, retrieval logistics and patient management. Practice only. ESGE 2024 · doi:10.1055/a-2304-3219.</p></div></div>');
    var sites = $("evSite"); sites.value=q.site; sites.onchange=function () { therapyLab(mode,sites.value); };
    var select = $("evScenario"); select.value = mode; select.onchange = function () { therapyLab(select.value,q.site); };
    startGL(); sizeCanvas();
    var work = $("evWork"), timer, loaded = -1, start = now();
    if ($("edlGL")) $("edlGL").addEventListener("webglcontextlost",function () {
      halt(); if (work.isConnected) work.textContent = "3D view lost. Reopen the case to restart.";
    });
    var previous=now(), settling=0, target, moving=false;
    function settle() {
      if (settling || !work.isConnected || !st.gl) return;
      settling=G.requestAnimationFrame(function () {
        settling=0;
        if (!st.gl || !work.isConnected) return;
        draw();
        if ((moving || !q.patch.resting) && !q.armed) settle();
      });
    }
    function draw() {
      if (!st.gl || !work.isConnected) return;
      var stamp=now();
      var elapsed=Math.max(0,(stamp-previous)/1000);
      if (moving && elapsed>0) moving=M.steer(s,target,elapsed,stillMotion());
      if (q.lift && stillMotion()) q.lift.amount=1;
      if (!stillMotion()) M.advanceFlow(q,elapsed);
      else if (q.phase==="inspect" || q.phase==="close") M.dismissFlow(q.flow);
      M.advancePatch(q,Math.max(0.002,elapsed)); previous=stamp;
      if ((moving || !q.patch.resting) && !q.armed) settle();
      var touch=$("evTouch");
      if (touch) {
        touch.textContent=q.gap>0?"Above tissue":M.blockedJaw(q)?"Clip contact":q.gap < -1?"Excess pressure":q.gap<0?"Compressing tissue":"In contact";
        touch.style.color=q.gap < -1?"var(--el-bad)":"var(--el-mut)";
      }
      viewTime = stillMotion()?3.2:now()/1000;
      st.gl.draw(s,{now:viewTime*1000,force:true});
      $("evCentre").textContent = field()?"Recenter":"Off target";
      $("evCentre").classList.toggle("ev-off",!field());
    }
    function refresh() {
      if (!work.isConnected || !st.gl) return;
      var pulse = !stillMotion() && (q.phase === "clear" || q.phase === "control" || ((q.phase==="inspect" || q.phase==="close") && q.flow.residual>0.003));
      if (pulse || loaded !== st.gl.texReady()) { loaded = st.gl.texReady(); draw(); }
      if (pulse || now()-start<4000) timer = G.setTimeout(refresh,pulse?50:250);
    }
    var GL = engine(), stage = $("edlStage"), panel = $("evMotion");
    var control = "scope", drag = null, frame = 0, held = null, last = 0, viewTime = 3.2;
    function stopCamera() {
      if (moving) {
        $("evDepth").value=Math.round((s.s-site.at+1.6)*100);
        $("evRoll").value=Math.round((s.camera.roll-site.angle)*180/Math.PI);
      }
      moving=false;
      target={yaw:s.camera.yaw,pitch:s.camera.pitch,roll:s.camera.roll,depth:s.s,zoom:s.camera.zoom};
    }
    function centre() {
      s.s = site.at-1.6; s.camera = GL.therapyCamera(s); s.camera.roll=site.angle; stopCamera();
      $("evDepth").value = 0; $("evRoll").value = 0;
    }
    centre();
    function field() { return GL.fieldClear(s,viewTime); }
    function pause() {
      held = null; q.armed = false;
      if (frame && q.phase !== "separate") { G.cancelAnimationFrame(frame); frame = 0; }
      var pedal = $("evPedal");
      if (pedal) pedal.setAttribute("aria-pressed","false");
    }
    function halt() {
      pause(); drag = null;
      if (frame) G.cancelAnimationFrame(frame);
      frame = 0;
    }
    function visibility() {
      if (G.document.hidden) { stopCamera(); halt(); }
      else if (!frame && q.phase === "separate") { last = now(); frame = G.requestAnimationFrame(advance); }
    }
    function readout() {
      var el = $("evMeter");
      if (el) el.textContent = "Division " + Math.round(q.division*100) + "% · Heat " + Math.round(q.heat*100) + "%";
    }
    function advance() {
      frame = 0;
      if (!work.isConnected || !st.gl || G.document.hidden) return halt();
      var t = now(), dt = Math.min(0.1,Math.max(0,(t-last)/1000)); last=t;
      if (q.phase === "separate") {
        q.release = stillMotion() ? 1 : Math.min(1,q.release+dt*1.35);
        if (q.release >= 1) { M.therapyStep(q,"separate"); render(); return; }
      } else if (q.armed) {
        M.energyStep(q,dt,field());
        if (!q.armed) {
          pause(); render();
          if (q.phase !== "separate") return;
        }
      } else return;
      draw(); readout();
      frame = G.requestAnimationFrame(advance);
    }
    function activate(e) {
      if (q.phase !== "energy" || held !== null || drag || !st.gl || G.document.hidden) return;
      if (!field()) { work.querySelector("[role=status]").textContent="Centre the target before activation."; return; }
      stopCamera();
      held = e.pointerId == null ? "key" : e.pointerId;
      if (held !== "key") e.currentTarget.setPointerCapture(held);
      q.armed = true; last = now();
      e.currentTarget.setAttribute("aria-pressed","true");
      frame = G.requestAnimationFrame(advance);
    }
    function pedalEvents() {
      var pedal = $("evPedal");
      if (!pedal) return;
      pedal.onpointerdown = function (e) { if (e.button===0) activate(e); };
      pedal.onpointerup = pedal.onpointercancel = pedal.onlostpointercapture = function (e) { if (held === e.pointerId) pause(); };
      pedal.onblur = pause;
      pedal.onkeydown = function (e) { if (e.key===" " || e.key==="Enter") { e.preventDefault(); if (!e.repeat) activate(e); } };
      pedal.onkeyup = function (e) { if (e.key===" " || e.key==="Enter") pause(); };
      pedal.oncontextmenu = function (e) { e.preventDefault(); };
    }
    function dragMode(next) {
      stopCamera(); control=next;
      $("evScope").setAttribute("aria-pressed",String(next==="scope"));
      $("evTool").setAttribute("aria-pressed",String(next==="tool"));
    }
    $("evScope").onclick = function () { dragMode("scope"); };
    $("evTool").onclick = function () { dragMode("tool"); };
    $("evCentre").onclick = function () { pause(); centre(); draw(); };
    panel.oninput = function () {
      pause();
      moving=true; target.depth = site.at-1.6+(+$("evDepth").value)/100;
      target.roll = site.angle+(+$("evRoll").value)*Math.PI/180;
      draw();
    };
    function aim(dx,dy) {
      var p=GL.therapyPoint(s,q.x,q.y,0.04+Math.max(q.gap,0)*0.06,viewTime);
      var a=GL.therapyPoint(s,q.x+0.1,q.y,0.04+Math.max(q.gap,0)*0.06,viewTime), b=GL.therapyPoint(s,q.x,q.y+0.1,0.04+Math.max(q.gap,0)*0.06,viewTime);
      var ax=a.x-p.x, ay=a.y-p.y, bx=b.x-p.x, by=b.y-p.y, det=ax*by-ay*bx;
      if (Math.abs(det)<0.000001) return;
      q.x=M.clamp(q.x+0.1*(dx*by-dy*bx)/det,-6,6);
      q.y=M.clamp(q.y+0.1*(ax*dy-ay*dx)/det,-6,6);
      ["x","y"].forEach(function (k) {
        var el=work.querySelector('[data-key="'+k+'"]');
        if (el) { el.value=q[k]; el.previousElementSibling.textContent=q[k].toFixed(2); }
      });
    }
    stage.onpointerdown = function (e) {
      if (drag || e.button!==0 || !st.gl) return;
      pause(); stopCamera(); stage.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    };
    stage.onpointermove = function (e) {
      if (!drag || drag.id!==e.pointerId) return;
      var dx=2*(e.clientX-drag.x)/stage.clientWidth, dy=2*(e.clientY-drag.y)/stage.clientHeight;
      drag.x=e.clientX; drag.y=e.clientY;
      if (control==="tool" && !$("evTool").disabled) aim(dx,dy);
      else {
        moving=true; var cam=target, c=Math.cos(s.camera.roll), r=Math.sin(s.camera.roll);
        cam.yaw=M.clamp(cam.yaw+(dx*c-dy*r)/cam.zoom,-1.05,1.05);
        cam.pitch=M.clamp(cam.pitch+(dy*c+dx*r)/cam.zoom,-1.12,1.12);
      }
      draw();
    };
    stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=function (e) { if (drag && drag.id===e.pointerId) drag=null; };
    function focusLost() { pause(); stopCamera(); drag=null; }
    G.addEventListener("blur",focusLost);
    G.document.addEventListener("visibilitychange",visibility);
    st.onLeave = function () {
      halt(); G.clearTimeout(timer); if (settling) G.cancelAnimationFrame(settling);
      G.removeEventListener("blur",focusLost);
      G.document.removeEventListener("visibilitychange",visibility);
    };

    function render() {
      G.clearTimeout(timer);
      if (!st.gl) { work.textContent = "WebGL unavailable. Reopen the exercise with 3D enabled."; return; }
      var v = phases[q.phase], end = q.phase === "done" || q.phase === "stopped";
      $("evTool").disabled = !v[3];
      dragMode(v[3] ? "tool" : "scope");
      var html = '<h2 class="edl-h2">' + v[0] + '</h2><p class="edl-small">' + v[1] + '</p><div class="ev-axes">';
      function axis(id,key,label,min,max,step) {
        if (id==="z" ? !v[3] : v[3].indexOf(id)<0) return;
        html += '<label>'+label+'<output>'+q[key]+'</output><input type="range" data-key="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+q[key]+'"></label>';
      }
      axis("x","x","Across",-6,6,0.25); axis("y","y","Along",-6,6,0.25);
      axis("z","gap","Lift / press",-2,5,0.25);
      axis("w","width","Opening",4,12,0.25); axis("a","angle","Rotation °",-90,90,5);
      if (v[3]) html += '<span id="evTouch" class="edl-small"></span>';
      html += '</div><p role="status" class="edl-small">'+esc(q.feedback)+'</p><div class="ev-actions">';
      function button(id,text,primary) { return '<button data-op="'+id+'" class="'+(primary?"edl-pri":"edl-sec")+'">'+text+'</button>'; }
      if (q.phase === "energy") {
        html += '<div class="ev-modes"><button data-op="divide" aria-pressed="'+(q.effect==="divide")+'">Divide</button><button data-op="coag" aria-pressed="'+(q.effect==="coag")+'">Coagulate</button></div><span id="evMeter"></span><button id="evPedal" class="edl-pri" aria-pressed="false">Hold to activate</button>';
      }
      if (v[2]) html += button(q.phase,v[2],true);
      if (q.phase === "label") html += button("wrong",q.site==="sigmoid"?"Ascending colon":"Sigmoid colon");
      html += end ? button("reset","Repeat case",true) : button("stop","Stop and review");
      html += '</div>';
      if (end) html += '<p>Division '+Math.round(100*q.division)+'% · Peak heat '+Math.round(100*q.heat)+'%</p><p>Virtual activation · Divide '+q.divideTime.toFixed(1)+' s · Coagulate '+q.coagTime.toFixed(1)+' s</p><p>'+q.clips.length+' clips · '+(q.recovered?"Specimen retrieved":"No specimen retrieved")+'</p><ol>'+q.log.map(function (m) { return "<li>"+esc(m)+"</li>"; }).join("")+'</ol>';
      work.innerHTML = html; pedalEvents(); readout();
      panel.classList.toggle("ev-activation",q.phase==="energy" || q.phase==="separate");
      work.oninput = function (e) {
        var k = e.target.getAttribute("data-key"); if (!k) return;
        q[k] = +e.target.value; e.target.previousElementSibling.textContent = e.target.value;
        if (!st.raf) st.raf = G.requestAnimationFrame(function () { st.raf = 0; draw(); });
      };
      work.onclick = function (e) {
        var op = e.target.getAttribute("data-op"); if (!op) return;
        if (op === "reset") return therapyLab(mode,q.site);
        if (op === "stop") halt();
        if (op === "divide" || op === "coag") {
          pause(); q.effect=op; render(); return;
        }
        if (op !== "stop" && q.phase !== "label" && !field()) {
          work.querySelector("[role=status]").textContent="Target outside the working view. Recenter the scope."; return;
        }
        stopCamera();
        var before=q.phase;
        if (st.gl) M.therapyStep(q,op);
        render();
        if (before!==q.phase && stage && stage.getBoundingClientRect) {
          var scroller=work.closest(".edl-scroll");
          var overlap=stage.getBoundingClientRect().bottom+10-work.getBoundingClientRect().top;
          if (scroller && overlap>0) scroller.scrollTop-=overlap;
        }
      };
      draw(); refresh();
    }
    render();
  }

  var bench;
  function snareLab(index) {
    leave();
    st.view = "snare";
    var size = [6,8,9][index], q = { size:size, x:[1.5,-1,1][index], y:[-1,1.5,-1][index], width:size+[2,3,4][index], angle:[0,35,-55][index] };
    var s = R.drillState({ scheme:"paris", kind:"polyp", cls:"Is", clock:6, seed:17+index, sizeMm:size });
    s.findings[0].sizeMm = size; s.snare = q; s.s = 42.4; s.air = 0.94;
    bench = { index:index, state:s, tries:0 };
    function range(key, title, min, max, step) {
      return '<label>' + title + '<output id="read-' + key + '"></output><input type="range" aria-label="' + title + '" data-axis="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + q[key] + '"></label>';
    }
    paint(top("Back to cases","Cold snare","Positioning practice · " + size + " mm sessile polyp") +
      '<div class="edl-scroll"><div class="edl-col ev-bench"><div class="edl-stage edl-stage-still" id="edlStage"><canvas id="edlGL" class="edl-canvas edl-gl" aria-label="Simulated polyp and snare"></canvas><canvas id="edlCanvas" hidden></canvas></div>' +
      '<p class="edl-small">Enclose the base with a 1 to 2 mm rim. The near edge can hide behind the wire.</p>' +
      '<div class="ev-axes">' + range("x","Across",-3,3,0.1) + range("y","Along",-3,3,0.1) + range("width","Opening",5,15,0.1) + range("angle","Rotation",-90,90,5) + '</div>' +
      '<div class="ev-actions">' + atlasButton("assess","Check placement",true) + atlasButton("case","Next size") + '</div>' +
      '<p id="evResult" role="status"></p><p class="edl-ph-ref">ESGE 2024 · doi:10.1055/a-2304-3219. Modelled margins in the local wall plane. Tissue capture, cutting and resection completeness are outside this exercise.</p></div></div>');
    startGL(); sizeCanvas();
    var loaded = -1, started = now();
    function refresh() {
      if (st.view !== "snare" || !st.gl || bench.state !== s) return;
      if (loaded !== st.gl.texReady()) { loaded = st.gl.texReady(); draw(); }
      if (loaded < engine().TEXF.length && now() - started < 5000) G.setTimeout(refresh, 150);
    }
    refresh();
    var sliders = root().querySelectorAll("[data-axis]");
    function draw() {
      if (!st.gl) { $("evResult").textContent = "3D rendering unavailable. Reopen with WebGL enabled."; return; }
      st.gl.draw(s,{ now:3200, force:true });
    }
    Array.prototype.forEach.call(sliders,function (input) {
      var key = input.getAttribute("data-axis");
      input.oninput = function () {
        q[key] = +input.value;
        $("read-"+key).textContent = key === "angle" ? q[key]+"°" : q[key].toFixed(1)+" mm";
        $("evResult").textContent = "";
        if (!st.raf) st.raf = G.requestAnimationFrame(function () { st.raf = 0; if (st.view === "snare") draw(); });
      };
      input.oninput();
    });
  }
  function assessSnare() {
    if (!st.gl) return;
    var result = G.ENDOLAB_GL.clearance(bench.state.snare);
    var side = ["right","far right","far","far left","left","near left","near","near right"][Math.round(result.side/45)%8];
    var feedback = result.aligned ? "Within the model target." : result.low < 0 ? "The loop crosses or misses the base." : result.low < 1 ? "Too little rim." : "The widest margin exceeds the target.";
    $("evResult").textContent = "Attempt " + (++bench.tries) + ". " + feedback + " Minimum " + result.low.toFixed(2) + " mm (" + side + "). Maximum " + result.high.toFixed(2) + " mm.";
  }
  function startDrill() {
    leave();
    var seed = ((Math.random() * 1e9) | 0) + 1, qs = [], order = ["forrest", "la", "paris"];
    for (var i = 0; i < DRILL_N; i++) qs.push(M.drillQuestion(seed + i * 7919, order[i % 3]));
    for (var j = qs.length - 1; j > 0; j--) { var k = Math.floor(Math.random() * (j + 1)), t = qs[j]; qs[j] = qs[k]; qs[k] = t; }
    st.drill = { qs: qs, i: 0, right: 0, answered: false };
    st.view = "drill";
    renderDrillQ();
  }
  function renderDrillQ() {
    stopLoop();
    var d = st.drill, q = d.qs[d.i], sc = M.SCHEMES[q.scheme];
    d.answered = false;
    var html = top("Back to cases", "Quick classify", "Question " + (d.i + 1) + " of " + d.qs.length + " · " + d.right + " right") +
      '<div class="edl-scroll"><div class="edl-col">' +
      '<progress class="edl-progress" aria-label="Question" value="' + (d.i + 1) + '" max="' + d.qs.length + '"></progress>' +
      '<h2 class="edl-h2">' + esc(sc.name) + "</h2>" +
      '<div class="edl-stage edl-stage-still' + octCls() + '" id="edlStage"><canvas id="edlGL" class="edl-canvas edl-gl" aria-hidden="true"></canvas>' +
      '<canvas id="edlCanvas" class="edl-canvas" role="img" aria-label="Endoscopic still for classification"></canvas></div>' +
      "<p class=\"edl-small edl-mut\">" + esc(sc.what) + (q.scheme === "paris" ? ". Give the shape only." : ".") + "</p>" +
      '<div class="edl-opts">' + sc.classes.map(function (c) { return '<button class="edl-opt" data-act="dpick" data-id="' + c.id + '">' + esc(c.name) + "</button>"; }).join("") + "</div>" +
      '<div class="edl-fb" id="edlFb" aria-live="polite"></div>' +
      "</div></div>";
    paint(html);
    startGL();
    if (G.ENDOLAB_VIDEO) G.ENDOLAB_VIDEO.show(true);   // the quiz keeps its real pictures
    sizeCanvas();
    var t0 = now(), still = R.drillState(q);
    (function tick() {
      if (st.view !== "drill" || !st.drill) return;
      paintView(still, now() - t0, { force: true });
      // Keep drawing while something moves: active bleeding, or the living 3D view (breathing, waves, pulsation).
      if ((q.scheme === "forrest" && (q.cls === "Ia" || q.cls === "Ib")) || (st.gl && !stillMotion())) st.raf = (G.requestAnimationFrame || function (f) { return G.setTimeout(f, 33); })(tick);
    })();
  }
  function drillPick(id) {
    var d = st.drill; if (!d || d.answered) return;
    d.answered = true;
    var q = d.qs[d.i], c = M.schemeClass(q.scheme, q.cls), ok = id === q.cls;
    if (ok) d.right++;
    var btns = root().querySelectorAll('[data-act="dpick"]');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i], bid = b.getAttribute("data-id");
      b.disabled = true;
      if (bid === q.cls) b.classList.add("right"); else if (bid === id) b.classList.add("wrong");
    }
    var plan = q.scheme === "paris" ? "" : (c.plan ? " " + c.plan : "");
    var last = d.i >= d.qs.length - 1;
    var fb = $("edlFb");
    if (fb) fb.innerHTML = '<p class="' + (ok ? "edl-ok" : "edl-bad") + '"><b>' + (ok ? "Right: " : "This is ") + esc(c.name) + ".</b> " + esc(c.look) + esc(plan) + "</p>" +
      '<div class="edl-foot"><button class="edl-pri" data-act="dnext">' + (last ? "See the score" : "Next") + "</button></div>";
    if (fb) fb.scrollIntoView({ block: "nearest" });
  }
  function drillNext() {
    var d = st.drill; if (!d) return;
    if (d.i < d.qs.length - 1) { d.i++; renderDrillQ(); return; }
    stopLoop();
    var b = st.store.best.drill; if (b == null || d.right > b) { st.store.best.drill = d.right; saveStore(); }
    st.view = "drilldone";
    var refs = [].concat(M.SCHEMES.forrest.refs, M.SCHEMES.la.refs, M.SCHEMES.paris.refs);
    paint(top("Back to cases", "Quick classify", "Finished") +
      '<div class="edl-scroll"><div class="edl-col"><div class="edl-total"><b>' + d.right + " of " + d.qs.length + "</b><span>" + (d.right >= 8 ? "Well done." : "Each answer showed the look to learn. Try another round.") + "</span></div>" +
      '<h2 class="edl-h2">Reference</h2><ol class="edl-refs">' + refs.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ol>" +
      '<div class="edl-foot"><button class="edl-pri" data-act="drill">Another round</button><button class="edl-sec" data-act="back">Back to cases</button></div></div></div>');
  }

  /* ---------- clicks ---------- */
  function onClick(e) {
    if (!isOpen()) return;
    var b = e.target.closest ? e.target.closest("[data-act]") : null; if (!b || !root().contains(b) || b.disabled) return;
    var act = b.getAttribute("data-act"), id = b.getAttribute("data-id"), r = st.run;
    if (act === "back") return back();
    if (act === "therapy" && therapyOn()) return therapyLab("standard");
    if (act === "snare") return snareLab(0);
    if (act === "atlas-assess" && st.view === "snare") return assessSnare();
    if (act === "atlas-case" && st.view === "snare") return snareLab((bench.index+1)%3);
    if (act === "atlas" && photosOn()) return atlasStart(st.route === "colon" ? "7" : "0");
    if (act.indexOf("atlas-") === 0 && st.view === "atlas") return atlasAction(act.slice(6));
    if (act === "enlarge" && r && r.shots && r.shots[id]) {
      var shot = r.shots[id];
      openSheet('<h2>' + esc(shot.caption) + '</h2><img class="edl-ph" src="' + shot.image + '" alt="Simulation capture">', { kind: "capture" });
      return;
    }
    if (act === "route") {
      st.route = id;
      renderHub();
      root().querySelector('[data-act="route"][data-id="' + id + '"]').focus();
      return;
    }
    if (act === "simulate") return startCase($("evCase").value);
    if (act === "mode" || act === "look") st.choice = $("evCase").value;
    if (act === "look") { var l = ls(); if (l) { try { if (id === "v1") l.setItem("smd_endolab_look", "v1"); else l.removeItem("smd_endolab_look"); } catch (e) {} } renderHub(); $("evSettings").open = true; root().querySelector('[data-act="' + act + '"].on').focus(); return; }
    if (act === "clinical") { close(); try { if (G.ENDOREPORT) G.ENDOREPORT.open(); } catch (e) {} return; }
    if (act === "mode") { st.store.mode = id === "exam" ? "exam" : "coached"; saveStore(); renderHub(); $("evSettings").open = true; root().querySelector('[data-act="' + act + '"].on').focus(); return; }
    if (act === "case") return startCase(id);
    if (act === "drill") return startDrill();
    if (act === "again") return startCase(r ? r.c.id : id);
    if (act === "brief") return showBrief();
    if (act === "finish") return finish();
    if (act === "photo") return photo();
    if (act === "centre" && r) { M.setTip(r.s, 0, 0); return; }
    // Real view on: real endoscopy frames where the lab has them; off: the 3D models. Kept for the next case.
    if (act === "realview") {
      if (!st.gl) { toastRun("3D is not available on this phone"); return; }
      var real = !G.ENDOLAB_VIDEO.on(); G.ENDOLAB_VIDEO.show(real);
      try { G.localStorage.setItem("smd_endolab_view", real ? "real" : "3d"); } catch (e) {}
      return;
    }
    if (act === "retro" && r) { M.toggleRetro(r.s); return; }
    if (act === "nbi" && r) { r.s.light = r.s.light === "nbi" ? "white" : "nbi"; toastRun(r.s.light === "nbi" ? "Simulated colour filter only. Do not use for optical diagnosis." : "White light"); return; }
    if (act === "realpic" && r) { openPhoto(photoKey(r.s), 0); return; }
    if (act === "phgo" && r) { openPhoto(id, +b.getAttribute("data-i") || 0); return; }
    if (act === "position" && r) {
      var order = ["left", "supine", "right"], nx = order[(order.indexOf(r.s.position) + 1) % 3];
      M.setPosition(r.s, nx);
      var lab = b.querySelector("span:last-child"); if (lab) lab.textContent = nx === "left" ? "Left" : (nx === "right" ? "Right" : "Supine");
      toastRun(nx === "left" ? "Patient on the left side." : (nx === "right" ? "Patient on the right side." : "Patient on the back."));
      return;
    }
    if (act === "pressure" && r) { M.press(r.s); toastRun("The nurse presses on the abdomen."); return; }
    if (act === "sheetx") return closeSheet();
    if (act === "pick" && st.sheet) { st.sheet.cls = id; selectIn(b); syncSave(); return; }
    if (act === "size" && st.sheet) { st.sheet.size = id; selectIn(b); syncSave(); return; }
    if (act === "save") { if (st.sheet && st.sheet.checked) { closeSheet(); return; } return saveMark(); }
    if (act === "bb" && st.sheet) {
      st.sheet.bb[b.getAttribute("data-seg")] = +id; selectIn(b);
      var bs = root().querySelector('[data-act="bbsave"]'); var bb = st.sheet.bb;
      if (bs) bs.disabled = !(bb.right != null && bb.transverse != null && bb.left != null);
      return;
    }
    if (act === "bbsave" && st.sheet && r) { r.s.bbpsAnswer = st.sheet.bb; closeSheet(); return finish(); }
    if (act === "dpick") return drillPick(id);
    if (act === "dnext") return drillNext();
  }
  function selectIn(b) {
    var g = b.parentNode, all = g.querySelectorAll(".edl-opt");
    for (var i = 0; i < all.length; i++) { all[i].classList.remove("on"); all[i].setAttribute("aria-checked", "false"); }
    b.classList.add("on"); b.setAttribute("aria-checked", "true");
  }
  G.document.addEventListener("click", onClick, false);
  G.document.addEventListener("keydown", function (e) { if (e.key !== "Escape" || !isOpen()) return; try { if (G.document.body.classList.contains("maik-open")) return; } catch (x) {} e.preventDefault(); back(); }, false);
  G.document.addEventListener("visibilitychange", function () { if (st.run) st.run.last = now(); }, false);

  var API = { open: open, isOpen: isOpen, back: back, close: close, _st: st };
  G.ENDOLAB = API;
})(typeof window !== "undefined" ? window : this);
