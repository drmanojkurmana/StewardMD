/* Image Library: ONE central bank of every captioned image in the app.
 * window.SMD_IMGLIB. ES5 IIFE, no dependencies. Index built by
 * tools/build-image-library.mjs into kb/dist/imglib/ (index.json + one file
 * per system, lazy loaded). Images load from their existing URLs; nothing is
 * copied. Flag smd_imglib, default ON: ?imglib=0 or localStorage "0" is off. */
(function (G) {
  "use strict";

  function enabled() {
    try {
      var q = (G.location.search.match(/[?&]imglib=([^&]+)/) || [])[1];
      if (q != null) return q !== "0" && q !== "off" && q !== "false";
      return G.localStorage.getItem("smd_imglib") !== "0";
    } catch (e) { return true; }
  }
  function redrawFigsOn() {
    try {
      var q = (G.location.search.match(/[?&]redrawfigs=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      return G.localStorage.getItem("smd_redraw_figs") !== "0";
    } catch (e) { return false; }
  }
  function imgUrl(src) {
    var s = String(src || "");
    if (/^https?:\/\//.test(s)) return s;
    var base = G.SMD_API_BASE || (typeof globalThis !== "undefined" && globalThis.SMD_API_BASE);
    if (s.charAt(0) === "/" && base && (s.indexOf("/api/") === 0 || s.indexOf("/assets/") === 0)) {
      return String(base).replace(/\/$/, "") + s;
    }
    return s;
  }
  var BLANK_IMG = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  function gatedBankPath(url) {
    if (G.KBFigure && G.KBFigure.gatedBankPath) return G.KBFigure.gatedBankPath(url);
    var RM = G.SMD_REMOTE_MEDIA;
    if (RM && RM.key) return RM.key(url, { remoteBundle: G.SMD_REMOTE_MEDIA_ON === 1, isGated: RM.isGatedPath });
    return null;
  }
  function libImgAttrs(src) {
    var url = imgUrl(src);
    return gatedBankPath(url) ? 'src="' + BLANK_IMG + '" data-kb-src="' + esc(url) + '"' : 'src="' + esc(url) + '"';
  }
  function stripImgHTML(e) {
    var url = imgUrl(e.s), alt = esc(e.a || e.t);
    var ar = Number(e.ar);
    var style = (ar > 0 && isFinite(ar)) ? ' style="--igl-ar:' + ar.toFixed(4) + '"' : "";
    var attrs = (G.KBFigure && G.KBFigure.imgAttrs)
      ? G.KBFigure.imgAttrs(url)
      : libImgAttrs(e.s);
    return '<span class="igl-media-box kb-fig-loading"' + style + '><img class="kb-img-loading" ' + attrs +
      ' alt="' + alt + '" draggable="false" loading="lazy" decoding="async"></span>';
  }
  function imgMatchSrc(i) {
    return String(i.getAttribute("data-kb-src") || i.getAttribute("data-smd-rm") || i.getAttribute("src") || "");
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  /* Pure helpers, unit tested in test/image-library.test.mjs. */
  function matches(e, q) {
    if (!q) return true;
    var hay = ((e.t || "") + " " + (e.c || "") + (e.tg && e.tg.length ? " " + e.tg.join(" ") : "")).toLowerCase();
    return q.toLowerCase().split(/\s+/).every(function (w) { return !w || hay.indexOf(w) >= 0; });
  }
  /* Attribution line under the viewer image: credit and licence the builder parsed (licattr 2026-12-12). */
  /* No AI model or vendor name in a credit (owner 2026-12-16: "No gemini anywhere, I should see only StewardMD
     ORIGINAL"). The data is cleaned at the source too; this keeps an older cached index or a new source honest.
     "MAIKNOWLEDGE LLP (original SVG authored with Claude)" -> "MAIKNOWLEDGE LLP"; "AI-generated with Google Gemini,
     2026-11" -> "" (the licence line "StewardMD original" then stands alone). */
  var AI_NAME = /\b(?:gemini|nano[\s-]?banana|imagen|vertex\s*ai|openai|chatgpt|gpt-?\d|dall[\s-]?e|midjourney|stable\s+diffusion|firefly)\b|\b(?:with|by)\s+claude\b|\bclaude\s+ai\b|\bai[\s-]generated\b/i;
  function cleanCredit(s) {
    s = String(s || "").trim();
    if (!AI_NAME.test(s)) return s;
    s = s.replace(/\s*\([^)]*\)/g, function (m) { return AI_NAME.test(m) ? "" : m; }).trim();
    return AI_NAME.test(s) ? "" : s;
  }
  /* The teaching animations are AI-made (kb/imglib/gifs.json note); the sheet says "AI-generated", never which model. */
  function isAiMade(e) { return !!(e && (e.f === "Animations" || e.k === "Animation")); }
  /* Caption without its credit tail, and the one attribution line for a picture (smd-attrib.js). */
  function capText(e) { var A = G.SMD_ATTRIB; return A ? A.splitCaption(e && e.c).text : (e && e.c) || ""; }
  function attribLine(e, cls) {
    var A = G.SMD_ATTRIB; if (!A || !e) return "";
    var sp = A.splitCaption(e.c);
    return A.link({ cr: e.cr || sp.cr, li: e.li || sp.li, u: e.u, o: e.o, ai: isAiMade(e) || sp.ai }, cls);
  }
  /* Owner 2026-12-19: only two labels are shown, "StewardMD Original" or "Creative Commons".
     No "Redrawn figures" or other collection name; author/licence detail stays in the tap sheet. */
  function attribLabel(e) {
    if (!e) return "";
    var A = G.SMD_ATTRIB;
    if (A && A.label) return A.label({ cr: e.cr, li: e.li, u: e.u, o: e.o, ai: isAiMade(e) });
    var li = cleanCredit(e.li), cr = cleanCredit(e.cr);
    if (/CC|public[-\s]domain|wikimedia/i.test(li + " " + cr + " " + (e.u || "")) || e.o === "commons") return "Creative Commons";
    if (e.o === "stewardmd" || isAiMade(e) || /stewardmd|maiknowledge|original|redrawn/i.test(cr + " " + li)) return "StewardMD Original";
    return "";
  }
  function attributionText(e) { return attribLabel(e); }
  function filterItems(items, f) {
    return (items || []).filter(function (e) {
      if (f.from && e.f !== f.from) return false;
      if (f.kind && e.k !== f.kind) return false;
      if (f.origin && e.o !== f.origin) return false;
      if (f.sys && e._sys !== f.sys) return false;
      return matches(e, f.q);
    });
  }
  /* Topics (owner 2026-11-23): the same key rule as tools/build-image-library.mjs topicWords/topicKey, so a screen title
     finds the pictures tagged with the topics it names. topicKeys keeps only the longest matches ("septic shock", not
     also "shock"), so a lesson on liver abscess does not pull every liver picture. */
  function topicWords(s) {
    return String(s || "").toLowerCase().replace(/[\u2019']/g, "").split(/[^a-z0-9]+/).filter(Boolean)
      .map(function (w) { return w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w; });
  }
  function topicKeys(phrases, has, all) {
    var found = [];
    (phrases || []).forEach(function (p) {
      var w = topicWords(String(p || "").replace(/\([^)]*\)/g, " "));   // "(non-severe)" qualifies, it names no topic
      for (var i = 0; i < w.length; i++) for (var n = Math.min(6, w.length - i); n >= 1; n--) {
        var k = w.slice(i, i + n).join(" ");
        if (has(k) && found.indexOf(k) < 0) found.push(k);
      }
    });
    var longest = found.filter(function (k) {
      return !found.some(function (o) { return o !== k && (" " + o + " ").indexOf(" " + k + " ") >= 0; });
    });
    // all: the shorter topics inside them follow, as a top-up ("community acquired pneumonia" then "pneumonia").
    return all ? longest.concat(found.filter(function (k) { return longest.indexOf(k) < 0; })) : longest;
  }
  /* Strict top-up (Knowledge Library reader, Dec 2026): when a disease's own topic is thin, related() tops up from the
     shorter topics inside its name. "Angioimmunoblastic T-cell lymphoma" topped up from "t cell" (cytokine diagrams) and
     from "lymphoma" (hepatosplenic and cutaneous T-cell lymphoma pictures). headWord is the last word of the page's name;
     a strict top-up only uses parent topics ending in it, and foreignHead(text, own, head) is true when the text names a
     different kind of that head ("Hepatosplenic T-cell lymphoma" on the AITL page): a word right before the head, walking
     back past the page's own words, that the page's name does not have, unless the whole name stands right there. A plain
     "Lymphoma", "Lymph node with lymphoma" or "Pneumococcal lobar pneumonia" (on Lobar pneumonia) stays. */
  var HEAD_STOP = { of: 1, the: 1, a: 1, an: 1, and: 1, or: 1, with: 1, without: 1, in: 1, on: 1, for: 1, to: 1, from: 1, by: 1, at: 1, vs: 1, versus: 1, showing: 1, after: 1, before: 1 };
  // spellings and accents differ between a picture and its page ("Hypokalemic" / "Hypokalaemic", "Behcet" / "Behçet")
  function kindWords(s) {
    var t = String(s || ""); try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return topicWords(t.replace(/\([^)]*\)/g, " ")).map(kindNorm);
  }
  function kindNorm(w) { return String(w).replace(/ae|oe/g, "e").replace(/([^aeiou])our$/, "$1or").replace(/is(e|ed|ing|ation)$/, "iz$1"); }
  function headWord(name) {
    var w = kindWords(name), h = w.length ? w[w.length - 1] : "";
    return h.length < 3 || /^(?:\d+|[ivx]+|type|stage|grade|class)$/.test(h) ? "" : h;   // "Diabetes mellitus type 2": no head
  }
  function foreignHead(text, own, head) {
    if (!head) return false;
    own = (own || []).map(kindNorm);
    var mine = {}; own.forEach(function (w) { mine[w] = 1; });
    var n = own.length;
    return String(text || "").split(/[,:;()\[\]|]+|\s[-\u2013\u2014]\s/).some(function (seg) {
      var w = kindWords(seg);
      for (var i = 0; i < w.length; i++) {
        if (w[i] !== head) continue;
        if (n && w.slice(i - n + 1, i + 1).join(" ") === own.join(" ")) continue;   // "Pneumococcal lobar pneumonia" on Lobar pneumonia
        for (var j = i - 1; j >= 0 && !HEAD_STOP[w[j]]; j--) if (!mine[w[j]]) return true;
      }
      return false;
    });
  }
  /* blockKey(text): the key a rendered paragraph is filed under in the placement map (tools/extract-image-blocks.mjs
     calls this same function). Lowercase letters and digits only, then FNV-1a, base 36. */
  function blockKey(text) {
    var s = String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
    return h.toString(36);
  }
  /* Which blocks of each module's screen a picture may follow (SMD_IMGLIB.inline and tools/extract-image-blocks.mjs). */
  var PLACE_PROFILES = {
    kb: { exclude: "#kbr-ddx, #kbr-protocols, #kbr-refs, #kbr-related" },
    cx: { exclude: ".cx-rail" },
    sgx: { blocks: ".sgx-item, .sgx-step .w, .sgx-step .how li" },
    les: { exclude: ".pn-qc, .pn-pearl-head" }
  };
  /* A teaching animation ships as a still poster (media/anim/NAME.webp) plus NAME.av1.mp4 and NAME.mp4 (HEVC).
     animBase(e) -> "…/media/anim/NAME" or null; animSrc picks AV1 when the phone can play it, else HEVC. */
  function animBase(e) {
    var m = e && e.k === "Animation" && /^(.*media\/anim\/[\w-]+)\.webp$/.exec(String(e.s || ""));
    return m ? m[1] : null;
  }
  /* Horizontal pictures (and the 16:9 teaching animations) get a rotate option
     in the viewer (owner 2026-12-21): landscape full screen on phones. */
  function isHorizontal(e, nw, nh) {
    if (nw && nh) return nw > nh * 1.02;
    var ar = Number(e && e.ar);
    if (ar > 0 && isFinite(ar)) return ar > 1.02;
    return !!animBase(e);
  }
  /* Pointer mapping for the CSS-rotate fallback: the viewer is laid out
     landscape (width 100dvh, height 100dvw) and turned 90deg clockwise on a
     portrait phone, so a screen point (x, y) is viewer-local (y, viewW - x).
     (ox, oy) is the stage origin inside the viewer. Pinch, pan, double-tap
     and swipe then keep working in the rotated frame. */
  function rotLoc(x, y, viewW, ox, oy) { return { x: y - ox, y: viewW - x - oy }; }
  function animSrc(base, canPlay) {
    var av1 = false;
    // "maybe" is not enough: WebKit answers maybe for AV1 on phones with no AV1 decoder, and the
    // clip then sits blank. Only a firm "probably" picks AV1; HEVC plays on every iPhone.
    try { av1 = !!(canPlay && canPlay('video/mp4; codecs="av01.0.05M.08"') === "probably"); } catch (x) {}
    return base + (av1 ? ".av1.mp4" : ".mp4");
  }

  /* Pure gesture maths from prep-viewer.js (or fallback if not yet loaded) */
  var PURE_MATH = {
    MIN: 1, MAX: 5, DT: 2.5,
    zoomAt: function (t, s, s2, f) {
      var k = s2 / s;
      return { x: f.x - k * (f.x - t.x), y: f.y - k * (f.y - t.y) };
    },
    bounds: function (s, w, h, W, H) {
      return { x: Math.max(0, (w * s - W) / 2), y: Math.max(0, (h * s - H) / 2) };
    },
    clampPan: function (t, s, w, h, W, H) {
      var b = PURE_MATH.bounds(s, w, h, W, H);
      return { x: Math.max(-b.x, Math.min(b.x, t.x)) + 0, y: Math.max(-b.y, Math.min(b.y, t.y)) + 0 };
    },
    rubber: function (over, dim) {
      var c = 0.55;
      return (1 - 1 / ((over * c / (dim || 1)) + 1)) * dim / 3 * Math.sign(over || 0);
    },
    softPan: function (t, s, w, h, W, H) {
      var b = PURE_MATH.bounds(s, w, h, W, H), o = { x: t.x, y: t.y };
      if (t.x > b.x) o.x = b.x + PURE_MATH.rubber(t.x - b.x, W);
      else if (t.x < -b.x) o.x = -b.x + PURE_MATH.rubber(t.x + b.x, W);
      if (t.y > b.y) o.y = b.y + PURE_MATH.rubber(t.y - b.y, H);
      else if (t.y < -b.y) o.y = -b.y + PURE_MATH.rubber(t.y + b.y, H);
      return o;
    },
    softScale: function (s) {
      return s > 5 ? 5 + (s - 5) * 0.3 : s < 1 ? 1 - (1 - s) * 0.45 : s;
    }
  };
  function getViewerPure() {
    if (G.PREP_VIEWER && G.PREP_VIEWER._pure) return G.PREP_VIEWER._pure;
    return PURE_MATH;
  }
  function shouldSwipeNav(scale, dx, dy) {
    return scale <= 1.01 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4;
  }

  var PURE = {
    enabled: enabled,
    redrawFigsOn: redrawFigsOn,
    imgUrl: imgUrl,
    matches: matches,
    attributionText: attributionText, attribLabel: attribLabel,
    filterItems: filterItems,
    topicWords: topicWords,
    topicKeys: topicKeys,
    headWord: headWord,
    foreignHead: foreignHead,
    blockKey: blockKey,
    PLACE_PROFILES: PLACE_PROFILES,
    animBase: animBase,
    animSrc: animSrc,
    isHorizontal: isHorizontal,
    rotLoc: rotLoc,
    playAnim: playAnim,
    zoomAt: PURE_MATH.zoomAt,
    bounds: PURE_MATH.bounds,
    clampPan: PURE_MATH.clampPan,
    rubber: PURE_MATH.rubber,
    softPan: PURE_MATH.softPan,
    softScale: PURE_MATH.softScale,
    getViewerPure: getViewerPure,
    shouldSwipeNav: shouldSwipeNav
  };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }
  if (!enabled()) { G.SMD_IMGLIB = { enabled: enabled, redrawFigsOn: redrawFigsOn, open: function () { return false; }, close: function () {}, back: function () { return false; }, _pure: PURE }; return; }

  var BASE = "/kb/dist/imglib/";
  var ix = null, cache = {}, loading = {}, cacheRf = null;
  var S = null; /* { view, slug, name, items, shown, q, from, kind, origin, vi, scale } */

  function syncCacheMode() {
    var rf = redrawFigsOn();
    if (cacheRf !== rf) { cache = {}; loading = {}; cacheRf = rf; }
    return rf;
  }
  function fetchJSON(url) {
    if (window.SMD_CONTENT && window.SMD_CONTENT.fetchJSON) {
      return window.SMD_CONTENT.fetchJSON(url);
    }
    return G.fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function loadIndex() {
    if (ix) return Promise.resolve(ix);
    return fetchJSON(BASE + "index.json").then(function (j) { ix = j; return j; });
  }
  function loadSystem(slug) {
    var rf = syncCacheMode();
    if (cache[slug]) return Promise.resolve(cache[slug]);
    if (loading[slug]) return loading[slug];
    /* Owner plates live in <slug>-extra.json after the redrawn figures, so
       existing topic/placement indices never move; they always load, redraw
       toggle or not (owner 2026-12-21). Combined order is base, redraw, extra. */
    var p = loadIndex().then(function (meta) {
      var sys = (meta.systems || []).filter(function (s) { return s.slug === slug; })[0];
      var ps = [fetchJSON(BASE + slug + ".json")];
      if (rf && sys && sys.redrawCount) {
        ps.push(fetchJSON(BASE + slug + "-redraw.json").catch(function () { return { items: [] }; }));
        var parts = sys.redrawParts || 1;
        for (var pi = 2; pi <= parts; pi++) {
          ps.push(fetchJSON(BASE + slug + "-redraw-" + pi + ".json").catch(function () { return { items: [] }; }));
        }
      }
      if (sys && sys.extraCount) ps.push(fetchJSON(BASE + slug + "-extra.json").catch(function () { return { items: [] }; }));
      return Promise.all(ps).then(function (res) {
        var out = res[0].items || [];
        for (var ri = 1; ri < res.length; ri++) out = out.concat(res[ri].items || []);
        return out;
      });
    });
    loading[slug] = p.then(function (items) {
      cache[slug] = items; delete loading[slug]; return items;
    }, function (e) { delete loading[slug]; throw e; });
    return loading[slug];
  }
  function loadAll() {
    return loadIndex().then(function (j) {
      return Promise.all(j.systems.map(function (s) { return loadSystem(s.slug); })).then(function () {
        var all = [];
        j.systems.forEach(function (s) { cache[s.slug].forEach(function (e) { e._sys = s.slug; e._sysName = s.name; all.push(e); }); });
        return all;
      });
    });
  }

  function root() { return G.document.getElementById("smdImgLib"); }
  function ensureRoot() {
    var r = root();
    if (r) return r;
    r = G.document.createElement("div");
    r.id = "smdImgLib";
    r.className = "igl-overlay";
    r.setAttribute("role", "dialog");
    r.setAttribute("aria-modal", "true");
    r.setAttribute("aria-label", "Image Library");
    r.innerHTML = '<div class="igl-bar"><button type="button" class="igl-back" data-igl="back" aria-label="Back">‹</button>' +
      '<h1 class="igl-title">Image Library</h1><span class="igl-count" role="status"></span>' +
      '<button type="button" class="igl-searchicon" data-igl="togglesearch" aria-label="Search images" aria-expanded="false">' +
      '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.8-3.8"></path></svg></button></div>' +
      '<div class="igl-tools"><div class="igl-search"><span class="igl-sr">Search images</span>' +
      '<svg class="igl-search-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.8-3.8"></path></svg>' +
      '<input type="search" class="igl-q" placeholder="Search title or caption" autocomplete="off" enterkeyhint="search">' +
      '<button type="button" class="igl-clearq" data-igl="clearq" aria-label="Clear search" hidden>\u00d7</button></div>' +
      '<div class="igl-chips" role="group" aria-label="Filters"></div></div>' +
      '<div class="igl-body"></div><div class="igl-viewer" hidden></div>';
    G.document.body.appendChild(r);
    r.addEventListener("click", onClick);
    r.addEventListener("contextmenu", function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest(".igl-viewer, .igl-card, .igl-sys, img, video")) ev.preventDefault();
    });
    var q = r.querySelector(".igl-q"), t = null;
    q.addEventListener("input", function () {
      var x = r.querySelector(".igl-clearq"); if (x) x.hidden = !q.value;
      clearTimeout(t);
      t = setTimeout(function () { S.q = q.value.trim(); S.shown = 60; paintGrid(); }, 180);
    });
    q.addEventListener("search", function () { S.q = q.value.trim(); S.shown = 60; paintGrid(); });
    return r;
  }

  function filtered() { return filterItems(S.items, S); }
  function chipsHTML(list, key, label) {
    if (!list.length) return "";
    return '<span class="igl-chipset"><span class="igl-chiplab">' + label + '</span>' +
      '<button type="button" class="igl-chip' + (!S[key] ? " on" : "") + '" data-igl="chip" data-k="' + key + '" data-v="">All</button>' +
      list.map(function (v) {
        return '<button type="button" class="igl-chip' + (S[key] === v ? " on" : "") + '" data-igl="chip" data-k="' +
          key + '" data-v="' + esc(v) + '">' + esc(v) + "</button>";
      }).join("") + "</span>";
  }
  function paintChips() {
    var box = root().querySelector(".igl-chips");
    var froms = [], kinds = [], seenF = {}, seenK = {};
    (S.items || []).forEach(function (e) {
      if (!seenF[e.f]) { seenF[e.f] = 1; froms.push(e.f); }
      if (!seenK[e.k]) { seenK[e.k] = 1; kinds.push(e.k); }
    });
    froms.sort(); kinds.sort();
    var sysChips = "";
    if (S.slug === "__all" && ix) {
      sysChips = '<span class="igl-chipset"><span class="igl-chiplab">System</span>' +
        '<button type="button" class="igl-chip' + (!S.sys ? " on" : "") + '" data-igl="chip" data-k="sys" data-v="">All</button>' +
        ix.systems.map(function (x) {
          return '<button type="button" class="igl-chip' + (S.sys === x.slug ? " on" : "") +
            '" data-igl="chip" data-k="sys" data-v="' + esc(x.slug) + '">' + esc(x.name) + "</button>";
        }).join("") + "</span>";
    }
    box.innerHTML = sysChips + chipsHTML(kinds, "kind", "Type") +
      '<span class="igl-chipset"><span class="igl-chiplab">Label</span>' +
      '<button type="button" class="igl-chip' + (!S.origin ? " on" : "") + '" data-igl="chip" data-k="origin" data-v="">All</button>' +
      '<button type="button" class="igl-chip' + (S.origin === "commons" ? " on" : "") + '" data-igl="chip" data-k="origin" data-v="commons">Creative Commons</button>' +
      '<button type="button" class="igl-chip' + (S.origin === "stewardmd" ? " on" : "") + '" data-igl="chip" data-k="origin" data-v="stewardmd">StewardMD Original</button></span>';
  }

  /* Unslop v2 home (owner 2026-12-21): an archival plate index, not template cards.
     One rich moment: the plate of the day, a real system sample picture shown whole
     on a white plate, rotating deterministically by date. Everything else is quiet
     typography: numbered index rows, static tabular counts, plain chevrons, a
     largest / A-to-Z sort, and recently opened systems (real, on this device only).
     Labels read StewardMD Original or Creative Commons, nothing else. */
  var sysSort = "largest";
  function recentSystems() {
    try {
      var raw = JSON.parse(G.localStorage.getItem("smd_imglib_recent") || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter(function (slug) {
        return (ix.systems || []).some(function (x) { return x.slug === slug; });
      }).slice(0, 4);
    } catch (e) { return []; }
  }
  function noteRecent(slug) {
    try {
      var next = [slug].concat(recentSystems().filter(function (x) { return x !== slug; })).slice(0, 4);
      G.localStorage.setItem("smd_imglib_recent", JSON.stringify(next));
    } catch (e) {}
  }
  function plateOfDay() {
    var now = new Date();
    var day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    return ix.systems[day % ix.systems.length];
  }
  function sysCount(s, rf) { return rf ? s.count : (s.baseCount != null ? s.baseCount + (s.extraCount || 0) : s.count); }

  /* Unslop v3 loading orb (owner 2026-12-21): clean solid orb only while a
     picture loads - no PrepNucleus watermark, logo or text in the loading
     state. Skeleton plate holds the frame, picture fades in on load. */
  function orbHTML() { return '<span class="igl-orb" aria-hidden="true"></span>'; }
  function wireImgLoading(scope) {
    if (!scope) return;
    var imgs = scope.querySelectorAll(".igl-plate-img img, .igl-sysimg img, .igl-thumb img");
    for (var i = 0; i < imgs.length; i++) (function (img) {
      var box = img.parentNode;
      function done() { if (box) box.classList.add("igl-loaded"); }
      if (img.complete && img.naturalWidth > 0) { done(); return; }
      img.addEventListener("load", done);
      img.addEventListener("error", done);
    })(imgs[i]);
  }
  function loadingHTML() {
    var cell = '<div class="igl-skel" aria-hidden="true"><span class="igl-skel-plate">' + orbHTML() +
      '</span><span class="igl-skel-line"></span><span class="igl-skel-line igl-skel-line2"></span></div>';
    return '<div class="igl-grid igl-loading-grid" role="status" aria-label="Loading images">' +
      cell + cell + cell + cell + "</div>";
  }
  function paintSystems() {
    var r = root(); if (!r || !ix) return;
    var rf = redrawFigsOn();
    var total = rf ? ix.total : (ix.baseTotal != null ? ix.baseTotal + (ix.extraTotal || 0) : ix.total);
    r.querySelector(".igl-title").textContent = "Image Library";
    r.querySelector(".igl-count").textContent = total.toLocaleString() + " images";
    r.querySelector(".igl-tools").hidden = true;
    var sic = r.querySelector(".igl-searchicon"); if (sic) { sic.hidden = false; sic.setAttribute("aria-expanded", "false"); }
    var plate = plateOfDay();
    var systems = ix.systems.slice();
    if (sysSort === "az") systems.sort(function (a, b) { return a.name.localeCompare(b.name); });
    var recent = recentSystems().map(function (slug) {
      return ix.systems.filter(function (x) { return x.slug === slug; })[0];
    }).filter(Boolean);
    r.querySelector(".igl-body").innerHTML =
      '<p class="igl-intro">' + total.toLocaleString() + " captioned images across " + ix.systems.length +
      ' systems, indexed by plate. Labels read StewardMD Original or Creative Commons.</p>' +
      '<button type="button" class="igl-plate" data-igl="sys" data-v="' + esc(plate.slug) + '" aria-label="Plate of the day, ' + esc(plate.name) + '">' +
      '<span class="igl-plate-img">' + orbHTML() + '<img ' + libImgAttrs(plate.sample) + ' alt="" draggable="false" decoding="async"></span>' +
      '<span class="igl-plate-cap"><span class="igl-plate-lab">Plate of the day</span>' +
      '<span class="igl-plate-name">' + esc(plate.name) + '</span>' +
      '<span class="igl-plate-meta">Sample plate \u00b7 ' + sysCount(plate, rf).toLocaleString() + ' images</span></span>' +
      '<span class="igl-chev" aria-hidden="true">\u203a</span></button>' +
      '<div class="igl-expandsearch" hidden><form class="igl-homesearch">' +
      '<div class="igl-search igl-search-home">' +
      '<svg class="igl-search-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.8-3.8"></path></svg>' +
      '<input type="search" class="igl-homeq" placeholder="Search title or caption" autocomplete="off" enterkeyhint="search" aria-label="Search title or caption">' +
      '<button type="button" class="igl-clearq igl-homeclear" data-igl="homeclear" aria-label="Clear or close search">\u00d7</button></div>' +
      '<div class="igl-filters" role="group" aria-label="Filters">' +
      '<label class="igl-filter"><span>System</span><select class="igl-fsys" aria-label="Filter by system">' +
      '<option value="">All</option>' + ix.systems.map(function (x) {
        return '<option value="' + esc(x.slug) + '">' + esc(x.name) + "</option>";
      }).join("") + "</select></label>" +
      '<label class="igl-filter"><span>Label</span><select class="igl-forigin" aria-label="Filter by label">' +
      '<option value="">All</option><option value="stewardmd">StewardMD Original</option>' +
      '<option value="commons">Creative Commons</option></select></label>' +
      '<label class="igl-filter"><span>Type</span><select class="igl-fkind" aria-label="Filter by type">' +
      '<option value="">All</option>' +
      ["Illustration", "Clinical photo", "Histopathology", "Diagram", "Flowchart", "ECG", "Histology", "Chart", "Animation", "Anatomy", "X-ray", "CT", "Ultrasound", "MRI", "Fundus", "OCT"].map(function (k) {
        return '<option value="' + esc(k) + '">' + esc(k) + "</option>";
      }).join("") + "</select></label></div>" +
      '<button type="submit" class="igl-searchbtn">Search</button></form>' +
      '<p class="igl-searchmeta">' + total.toLocaleString() + ' images. Search and filters apply across every system.</p></div>' +
      (recent.length ? '<h2 class="igl-sect">Recently opened</h2><div class="igl-recent">' +
        recent.map(function (x) {
          return '<button type="button" class="igl-recent-it" data-igl="sys" data-v="' + esc(x.slug) + '">' +
            esc(x.name) + '<span>' + sysCount(x, rf).toLocaleString() + "</span></button>";
        }).join("") + "</div>" : "") +
      '<div class="igl-indexhead"><h2 class="igl-sect">Systems</h2>' +
      '<span class="igl-sort" role="group" aria-label="Sort systems">' +
      '<button type="button" class="igl-sortb' + (sysSort === "largest" ? " on" : "") + '" data-igl="sort" data-v="largest" aria-pressed="' + (sysSort === "largest") + '">Largest</button>' +
      '<button type="button" class="igl-sortb' + (sysSort === "az" ? " on" : "") + '" data-igl="sort" data-v="az" aria-pressed="' + (sysSort === "az") + '">A to Z</button></span></div>' +
      '<div class="igl-sysgrid">' + systems.map(function (s, i) {
        var num = ("0" + (i + 1)).slice(-2);
        return '<button type="button" class="igl-sys" data-igl="sys" data-v="' + esc(s.slug) + '">' +
          '<span class="igl-sysnum" aria-hidden="true">' + num + "</span>" +
          '<span class="igl-sysimg">' + orbHTML() + '<img ' + libImgAttrs(s.sample) + ' alt="" draggable="false" loading="lazy" decoding="async"></span>' +
          '<span class="igl-sysname">' + esc(s.name) + '</span>' +
          '<span class="igl-syscount">' + sysCount(s, rf).toLocaleString() + "</span>" +
          '<span class="igl-chev" aria-hidden="true">\u203a</span></button>';
      }).join("") + "</div>" +
      '<p class="igl-foot">Every plate keeps its caption. Tap a picture for its label: StewardMD Original or Creative Commons.</p>';
    var form = r.querySelector(".igl-homesearch"), hq = r.querySelector(".igl-homeq"), hx = r.querySelector(".igl-homeclear");
    if (form) form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var preset = { q: hq ? hq.value.trim() : "", sys: r.querySelector(".igl-fsys").value,
        origin: r.querySelector(".igl-forigin").value, kind: r.querySelector(".igl-fkind").value };
      if (preset.sys) {
        var one = ix.systems.filter(function (x) { return x.slug === preset.sys; })[0];
        noteRecent(preset.sys);
        openSystem(preset.sys, one ? one.name : preset.sys, preset);
      } else openSearchAll(preset);
    });
    wireImgLoading(r);
  }

  function paintGrid() {
    var r = root(); if (!r) return;
    r.querySelector(".igl-tools").hidden = false;
    var sic2 = r.querySelector(".igl-searchicon"); if (sic2) sic2.hidden = true;
    paintChips();
    var list = filtered();
    r.querySelector(".igl-title").textContent = S.name || "Images";
    r.querySelector(".igl-count").textContent = list.length.toLocaleString() + " images";
    var shown = list.slice(0, S.shown);
    r.querySelector(".igl-body").innerHTML =
      (shown.length ? '<div class="igl-grid">' + shown.map(function (e, i) {
        return '<button type="button" class="igl-card" data-igl="open" data-i="' + i + '">' +
          '<span class="igl-thumb smd-wm-host">' + orbHTML() + '<img ' + libImgAttrs(e.s) +
          ' alt="' + esc(e.a || e.t) + '" draggable="false" loading="lazy" decoding="async">' + (G.SMD_WM ? G.SMD_WM.html(e.s) : "") + '</span>' +
          '<span class="igl-cardt">' + esc(e.t) + '</span><span class="igl-cardf">' + esc([attribLabel(e), e.k].filter(Boolean).join(" · ")) + "</span></button>";
      }).join("") + "</div>" : '<p class="igl-empty">No images match. Try a shorter search or clear a filter.</p>') +
      (list.length > S.shown ? '<button type="button" class="igl-more" data-igl="more">Show more (' +
        (list.length - S.shown).toLocaleString() + " left)</button>" : "");
    S.list = list;
    var gImgs = r.querySelectorAll(".igl-card img");
    for (var gi = 0; gi < gImgs.length; gi++) {
      try { gImgs[gi].style.webkitTouchCallout = "none"; } catch (x) {}
    }
    wireImgLoading(r);
  }

  function applyPreset(preset) {
    preset = preset || {};
    S.q = preset.q || ""; S.kind = preset.kind || ""; S.origin = preset.origin || ""; S.sys = preset.sys || "";
    var q = root().querySelector(".igl-q"); if (q) q.value = S.q;
    var x = root().querySelector(".igl-clearq"); if (x) x.hidden = !S.q;
  }
  function openSystem(slug, name, preset) {
    S.view = "grid"; S.slug = slug; S.name = name; S.items = []; S.shown = 60; S.list = [];
    applyPreset(preset);
    root().querySelector(".igl-body").innerHTML = loadingHTML();
    loadSystem(slug).then(function (items) {
      if (!S || S.slug !== slug) return;
      S.items = items; paintGrid();
    }, function () {
      if (root()) root().querySelector(".igl-body").innerHTML =
        '<p class="igl-empty">These images did not load. Check your connection and try again.</p>';
    });
  }
  function openSearchAll(preset) {
    S.view = "grid"; S.slug = "__all"; S.name = "All systems"; S.items = []; S.shown = 60; S.list = [];
    applyPreset(preset);
    root().querySelector(".igl-body").innerHTML = loadingHTML();
    loadAll().then(function (items) { if (S && S.slug === "__all") { S.items = items; paintGrid(); } }, function () {});
  }

  var LINK_LABEL = { kb: "Read the article", lesson: "Open the lesson", ecg: "Open in KardiqX", eye: "Open in Ophthalmós",
    ophthalmos: "Open in Ophthalmós", prep: "Open in PrepNucleus", clinix: "Open in CliniX", tokos: "Open in Tokós", narke: "Open in Narkē",
    commons: "Open on Wikimedia Commons" };
  function isBankEntry(e) {
    return !!(e && (e.rf === 1 || e.lk === "redraw" || /\/api\/prep\/bank\//.test(String(e.s || ""))));
  }
  /* A Commons file page opens outside the app (Capacitor Browser in the app, a new window in the test harness). */
  function openExternal(url) {
    if (/\/api\/prep\/bank\//.test(String(url || ""))) return false;
    try { var P = G.Capacitor && G.Capacitor.Plugins; if (P && P.Browser && P.Browser.open) { P.Browser.open({ url: url }); return true; } } catch (x) {}
    try { if (G.open && G.open(url, "_blank")) return true; } catch (x) {}
    return false;
  }
  /* Every image says where to read about it (owner 2026-11-13): its PrepNucleus lesson, opened at the step that shows
     it, for Pro; without Pro that button asks to subscribe, and "Read the article" opens the Knowledge Library article
     that holds the image (the builder only names an article the app ships, never a bare page). */
  function isPro() { try { return !!(G.SMD_PRO && G.SMD_PRO.isProSync && G.SMD_PRO.isProSync()); } catch (x) { return false; } }
  function openLesson(e) {
    if (!isPro()) {
      try { if (G.SMD_PRO && G.SMD_PRO.openPaywall) { G.SMD_PRO.openPaywall("lessons"); return; } } catch (x) {}
      try { if (G.toast) G.toast("Lessons are part of StewardMD Pro"); } catch (x) {}
      return;
    }
    try { if (G.PREP && G.PREP.open) { close(); G.PREP.open({ lesson: { s: e.lsj, m: e.lm, key: e.ls, step: e.lst } }); return; } } catch (x) {}
    openRef(e);
  }
  function openArticle(e) {
    if (!e.ka || !(G.SMD_KB && G.SMD_KB.open)) return openRef(e);
    close(); G.SMD_KB.open(e.ka);
    // Bring the figure into view once the article has drawn it (figures load with the page's v2 data).
    var file = String(e.s || "").split("/").pop(), tries = 0;
    (function find() {
      var ov = document.getElementById("dxOverlay"), img = null;
      if (ov && file) img = [].filter.call(ov.querySelectorAll("img"), function (i) { return imgMatchSrc(i).indexOf(file) >= 0 && i.getClientRects().length; })[0];
      if (img) { try { img.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (x) { img.scrollIntoView(); } return; }
      if (++tries < 25) setTimeout(find, 200);
    })();
  }
  function openRef(e) {
    try {
      if (e.lk === "kb" && G.SMD_KB && G.SMD_KB.open) { close(); G.SMD_KB.open(e.ri); return; }
      if (e.lk === "ecg" && G.KARDIOX && G.KARDIOX.openLearn) { close(); G.KARDIOX.openLearn(e.ri); return; }
      if ((e.lk === "eye" || e.lk === "ophthalmos") && G.OPHTHALMOS && G.OPHTHALMOS.open) { close(); G.OPHTHALMOS.open(); return; }
      if ((e.lk === "lesson" || e.lk === "prep") && G.PREP && G.PREP.open) { close(); G.PREP.open({}); return; }
      if (e.lk === "clinix" && G.CLINIX && G.CLINIX.open) { close(); G.CLINIX.open(); return; }
      if (!isBankEntry(e) && e.lk === "commons" && /^https:\/\/commons\.wikimedia\.org\//.test(String(e.u || "")) && openExternal(e.u)) return;
    } catch (x) {}
    try { if (G.toast) G.toast("Open it from " + (e.f || "its module") + ": " + (e.rn || e.t)); } catch (x) {}
  }

  function viewerLinks(e) {
    var out = "";
    if (e.ls) out += '<button type="button" class="igl-vlink" data-igl="vlesson">Open the lesson' + (isPro() ? "" : ' <span class="igl-pro">Pro</span>') + "</button>";
    if (e.ka) out += '<button type="button" class="igl-vlink' + (e.ls ? " igl-vlink2" : "") + '" data-igl="varticle">Read the article</button>';
    if (!out && !isBankEntry(e)) out = '<button type="button" class="igl-vlink" data-igl="vlink">' + esc(LINK_LABEL[e.lk] || "Open where it is from") + "</button>";
    return '<div class="igl-vlinks">' + out + "</div>";
  }
  var ICON_X = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ICON_FLAG = '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" focusable="false"><path d="M5 21V4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5 4h12l-2.5 4L17 12H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  var ICON_CHEV_L = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M14.5 5L8 12l6.5 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_CHEV_R = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M9.5 5L16 12l-6.5 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_ROTATE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M20.5 12a8.5 8.5 0 1 1-2.5-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M20.8 2.8v4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_ROTATE_EXIT = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  /* Rotate to landscape full screen (owner 2026-12-21). First choice: real
     fullscreen + screen.orientation.lock("landscape") where the phone allows
     it. iOS WKWebView allows neither for a div, so the fallback turns the
     whole viewer with CSS (igl-cssrot) and the user turns the phone; pinch
     zoom, pan, double-tap, swipe and animations keep working either way.
     Toggling never repaints the viewer, so a playing animation keeps playing. */
  var ROT = { on: false, css: false, fs: false };
  function rotateBtnHTML() {
    return '<button type="button" class="igl-vbtn igl-vrotate" data-igl="vrotate" aria-pressed="' + ROT.on +
      '" aria-label="' + (ROT.on ? "Exit landscape full screen" : "Rotate to landscape full screen") +
      '" title="' + (ROT.on ? "Exit landscape" : "Rotate") + '">' + (ROT.on ? ICON_ROTATE_EXIT : ICON_ROTATE) + "</button>";
  }
  function applyRotate(v) {
    if (!v) return;
    v.classList.toggle("igl-landscape", ROT.on);
    v.classList.toggle("igl-cssrot", ROT.on && ROT.css);
    if (ROT.on) v.classList.add("igl-can-rotate");
    var b = v.querySelector(".igl-vrotate");
    if (b) {
      b.setAttribute("aria-pressed", String(ROT.on));
      b.setAttribute("aria-label", ROT.on ? "Exit landscape full screen" : "Rotate to landscape full screen");
      b.title = ROT.on ? "Exit landscape" : "Rotate";
      b.innerHTML = ROT.on ? ICON_ROTATE_EXIT : ICON_ROTATE;
    }
    if (v._V && !v._V.destroyed) {
      v._V.cssRot = ROT.on && ROT.css;
      v._V.s = 1; v._V.t = { x: 0, y: 0 };   // refit at 100% in the new frame; pinch from there
      viewerFit(v._V); viewerApply(v._V, true);
    }
  }
  function enterRotate(v) {
    if (!v || ROT.on) return;
    ROT.on = true; ROT.css = false; ROT.fs = false;
    var alreadyLandscape = G.innerWidth > G.innerHeight;
    var done = false;
    function finish(css) { if (done || !ROT.on) return; done = true; ROT.css = css; applyRotate(v); }
    function fallback() { finish(!alreadyLandscape); }
    try {
      var p = v.requestFullscreen ? v.requestFullscreen() : null;
      Promise.resolve(p).then(function () {
        ROT.fs = !!(G.document && G.document.fullscreenElement);
        var so = G.screen && G.screen.orientation;
        if (so && so.lock) return so.lock("landscape");
        throw new Error("no orientation lock");
      }).then(function () { finish(false); }, fallback);
    } catch (x) { fallback(); }
  }
  function exitRotate(v) {
    if (!ROT.on && !ROT.css && !ROT.fs) { if (v) applyRotate(v); return; }
    ROT.on = false; ROT.css = false; ROT.fs = false;
    try { if (G.screen && G.screen.orientation && G.screen.orientation.unlock) G.screen.orientation.unlock(); } catch (x) {}
    try {
      if (G.document && G.document.fullscreenElement && G.document.exitFullscreen) {
        var p = G.document.exitFullscreen(); if (p && p.catch) p.catch(function () {});
      }
    } catch (x) {}
    applyRotate(v);
  }
  function toggleRotate(v) { if (ROT.on) exitRotate(v); else enterRotate(v); }
  function paintViewer() {
    var v = root().querySelector(".igl-viewer"), e = S.list[S.vi];
    if (!e) { v.hidden = true; return; }
    S.scale = 1;
    // The credit is never printed: one small line opens it (owner 2026-12-16). A caption that ends in its own credit
    // ("... . Image: Nephron, CC BY-SA 3.0, Wikimedia Commons.") gives that tail to the sheet too.
    var sp = { text: capText(e) }, credit = attribLine(e, "igl-vattrib");
    var n = S.list.length, pct = n > 1 ? Math.round(((S.vi + 1) / n) * 100) : 100;
    v.hidden = false;
    v.setAttribute("role", "dialog"); v.setAttribute("aria-modal", "true"); v.setAttribute("aria-label", e.t || "Image viewer");
    v.classList.remove("igl-chrome-off");
    v.classList.toggle("igl-landscape", ROT.on);
    v.classList.toggle("igl-cssrot", ROT.on && ROT.css);
    v.classList.toggle("igl-can-rotate", ROT.on || isHorizontal(e));
    var amb = (!animBase(e) && e.s) ? '<div class="igl-vamb" aria-hidden="true" style="background-image:url(&quot;' + esc(imgUrl(e.s)) + '&quot;)"></div><div class="igl-vtint" aria-hidden="true"></div>' : '<div class="igl-vtint" aria-hidden="true"></div>';
    v.innerHTML = amb +
      '<div class="igl-vbar">' +
      '<button type="button" class="igl-vbtn igl-vclose" data-igl="vclose" aria-label="Close viewer">' + ICON_X + '</button>' +
      '<span class="igl-vsep" aria-hidden="true"></span>' +
      '<span class="igl-vpos" role="status" aria-label="Image ' + (S.vi + 1) + ' of ' + n + '">' + (S.vi + 1) + ' <small>of</small> ' + n.toLocaleString() + '</span>' +
      '<span class="igl-vsep igl-vsep-rot" aria-hidden="true"></span>' + rotateBtnHTML() +
      '<span class="igl-vsep" aria-hidden="true"></span>' +
      (G.SMD_IMGZOOM ? '<button type="button" class="igl-vbtn igl-vreport" data-igl="vreport" aria-label="Report this image" title="Report this image">' + ICON_FLAG + "</button>" : '<span class="igl-vbtn igl-vspacer" aria-hidden="true"></span>') +
      '</div>' +
      (n > 1 ? '<span class="igl-vprog" aria-hidden="true"><span style="width:' + pct + '%"></span></span>' : "") +
      '<button type="button" class="igl-vzoom" data-igl="vreset" aria-label="Reset zoom">100% · Reset</button>' +
      '<figure class="igl-vfig"><div class="igl-vstage' + (animBase(e) ? " igl-anim-loading" : "") + '">' + (animBase(e)
        ? '<video class="igl-vimg" autoplay loop muted playsinline webkit-playsinline preload="auto" disablepictureinpicture aria-label="' + esc(e.a || e.t) + '"></video><span class="igl-anim-orb" aria-hidden="true"></span>'
        : '<img class="igl-vimg" ' + libImgAttrs(e.s) + ' alt="' + esc(e.a || e.t) + '" draggable="false">') +
      (n > 1 ? '<button type="button" class="igl-vedge igl-vedge-l" data-igl="vprev" aria-label="Previous image"' + (S.vi <= 0 ? " disabled" : "") + ">" + ICON_CHEV_L + "</button>" +
        '<button type="button" class="igl-vedge igl-vedge-r" data-igl="vnext" aria-label="Next image"' + (S.vi >= n - 1 ? " disabled" : "") + ">" + ICON_CHEV_R + "</button>" : "") +
      '</div>' +
      '<figcaption class="igl-vmeta"><span class="igl-vgrab" aria-hidden="true"></span>' +
      (e.k ? '<p class="igl-veye">' + esc(e.k) + "</p>" : "") +
      '<h2>' + esc(e.t) + '</h2>' +
      (sp.text ? '<p class="igl-vcap">' + esc(sp.text) + "</p>" : "") +
      '<div class="igl-vfoot"><div class="igl-vchips">' +
      (credit ? '<span class="igl-vchip igl-vchip-attr">' + credit + "</span>" : (attribLabel(e) ? '<span class="igl-vchip">' + esc(attribLabel(e)) + "</span>" : "")) +
      "</div>" + viewerLinks(e) + "</div></figcaption></figure>";
    if (animBase(e)) playAnim(v.querySelector("video.igl-vimg"), e);
    bindViewerTouch(v);
  }
  function reduced() { try { return G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }

  function viewerDims(V) {
    var cs = G.getComputedStyle(V.stage);
    if (V.cssRot) {
      // Laid out landscape, turned by CSS: offset sizes are already the
      // landscape frame, no scale factor.
      var cow = V.stage.offsetWidth || 1, coh = V.stage.offsetHeight || 1;
      var cpl = parseFloat(cs.paddingLeft) || 0, cpr = parseFloat(cs.paddingRight) || 0,
          cpt = parseFloat(cs.paddingTop) || 0, cpb = parseFloat(cs.paddingBottom) || 0;
      var cW = Math.max(1, cow - cpl - cpr), cH = Math.max(1, coh - cpt - cpb);
      return { W: cW, H: cH, w: V.img.offsetWidth || 1, h: V.img.offsetHeight || 1, cx: cpl + cW / 2, cy: cpt + cH / 2, z: 1, left: 0, top: 0 };
    }
    var r = V.stage.getBoundingClientRect(), ow = V.stage.offsetWidth || r.width || 1, z = (r.width || ow) / ow;
    var pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0, pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
    var oh = V.stage.offsetHeight || 1, W = Math.max(1, ow - pl - pr), H = Math.max(1, oh - pt - pb);
    return { W: W, H: H, w: V.img.offsetWidth || 1, h: V.img.offsetHeight || 1, cx: pl + W / 2, cy: pt + H / 2, z: z || 1, left: r.left, top: r.top };
  }
  function stageOrigin(V) {
    var x = 0, y = 0, n = V.stage;
    while (n && n !== V.el) { x += n.offsetLeft || 0; y += n.offsetTop || 0; n = n.offsetParent; }
    return { x: x, y: y };
  }
  function viewerLoc(V, x, y) {
    if (V.cssRot) { var o = stageOrigin(V); return rotLoc(x, y, G.innerWidth, o.x, o.y); }
    var d = viewerDims(V); return { x: (x - d.left) / d.z, y: (y - d.top) / d.z };
  }

  function viewerApply(V, ease) {
    V.img.style.transition = ease && !reduced() ? "transform 260ms cubic-bezier(.23, 1, .32, 1)" : "none";
    V.img.style.transform = "translate3d(" + V.t.x.toFixed(1) + "px," + V.t.y.toFixed(1) + "px,0) scale(" + V.s.toFixed(4) + ")";
    V.stage.classList.toggle("zoomed", V.s > 1.01);
    V.el.classList.toggle("igl-zoomed", V.s > 1.01);
    var zp = V.el.querySelector(".igl-vzoom");
    if (zp) zp.textContent = Math.round(V.s * 100) + "% · Reset";
    S.scale = V.s;
  }

  function viewerFit(V) {
    if (!V.img || !V.stage) return;
    var cs = G.getComputedStyle(V.stage);
    var W = V.stage.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    var H = V.stage.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    var nw = V.img.naturalWidth || V.img.videoWidth, nh = V.img.naturalHeight || V.img.videoHeight;   // an animation is a <video>
    if (!nw || !nh || W <= 0 || H <= 0) return;
    var k = Math.min(W / nw, H / nh);
    V.img.style.maxWidth = "none"; V.img.style.maxHeight = "none";
    V.img.style.width = Math.floor(nw * k) + "px"; V.img.style.height = Math.floor(nh * k) + "px";
  }

  function viewerZoomTo(V, s2, px, py, ease) {
    var pure = getViewerPure();
    var d = viewerDims(V), f = px == null ? { x: 0, y: 0 } : { x: px - d.cx, y: py - d.cy };
    var min = pure.MIN || 1, max = pure.MAX || 5;
    s2 = Math.max(min, Math.min(max, s2));
    V.t = pure.clampPan(pure.zoomAt(V.t, V.s, s2, f), s2, d.w, d.h, d.W, d.H);
    V.s = s2;
    viewerApply(V, ease);
  }

  function viewerSettle(V) {
    var pure = getViewerPure();
    var d = viewerDims(V);
    var min = pure.MIN || 1, max = pure.MAX || 5;
    var s = Math.max(min, Math.min(max, V.s));
    if (s !== V.s) {
      var f = V.g && V.g.mid ? { x: V.g.mid.x - d.cx, y: V.g.mid.y - d.cy } : { x: 0, y: 0 };
      V.t = pure.zoomAt(V.t, V.s, s, f);
      V.s = s;
    }
    V.t = pure.clampPan(V.t, V.s, d.w, d.h, d.W, d.H);
    if (V.s <= 1.001) { V.s = 1; V.t = { x: 0, y: 0 }; }
    viewerApply(V, true);
  }

  function viewerGrab(V) {
    try {
      var m = new G.DOMMatrixReadOnly(G.getComputedStyle(V.img).transform);
      if (m && m.a > 0) { V.s = m.a; V.t = { x: m.e, y: m.f }; viewerApply(V, false); }
    } catch (e) {}
  }

  function viewerList(V) {
    return Object.keys(V.pts).map(function (k) { return V.pts[k]; });
  }

  function viewerBegin(V) {
    var p = viewerList(V);
    if (p.length >= 2) {
      V.g = {
        kind: "pinch",
        d0: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1,
        s0: V.s,
        t0: { x: V.t.x, y: V.t.y },
        m0: { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 },
        mid: null
      };
    } else if (p.length === 1) {
      V.g = {
        kind: "one",
        x0: p[0].x,
        y0: p[0].y,
        t0: { x: V.t.x, y: V.t.y },
        moved: false,
        dx: 0,
        dy: 0,
        hist: [{ x: p[0].x, y: p[0].y, t: Date.now() }]
      };
    } else {
      V.g = null;
    }
  }

  function viewerMomentum(V, vx, vy) {
    if (reduced() || (Math.abs(vx) < 0.05 && Math.abs(vy) < 0.05)) { viewerSettle(V); return; }
    var pure = getViewerPure(), last = Date.now();
    var step = function () {
      if (V.destroyed) return;
      var now = Date.now(), dt = Math.min(32, now - last); last = now;
      var d = viewerDims(V);
      V.t = pure.clampPan({ x: V.t.x + vx * dt, y: V.t.y + vy * dt }, V.s, d.w, d.h, d.W, d.H);
      viewerApply(V, false);
      var decay = Math.pow(0.94, dt / 16.7); vx *= decay; vy *= decay;
      if (Math.abs(vx) > 0.02 || Math.abs(vy) > 0.02) V.mom = requestAnimationFrame(step);
      else { V.mom = null; viewerSettle(V); }
    };
    V.mom = requestAnimationFrame(step);
  }
  function viewerTap(V, x, y) {
    var now = Date.now(), p = V.tap, pure = getViewerPure();
    V.g = null;
    if (p && now - p.t < 320 && Math.abs(p.x - x) < 32 && Math.abs(p.y - y) < 32) {
      V.tap = null;
      if (V.tapTimer) { clearTimeout(V.tapTimer); V.tapTimer = null; }
      var dt = pure.DT || 2.5;
      return V.s > 1.01 ? viewerZoomTo(V, 1, null, null, true) : viewerZoomTo(V, dt, x, y, true);
    }
    V.tap = { t: now, x: x, y: y };
    if (V.tapTimer) clearTimeout(V.tapTimer);
    V.tapTimer = setTimeout(function () {
      V.tapTimer = null; V.tap = null;
      if (!V.destroyed && V.s <= 1.01) V.el.classList.toggle("igl-chrome-off");
    }, 340);
  }
  function closeViewer() {
    var cv = root() && root().querySelector(".igl-viewer");
    if (ROT.on) exitRotate(cv);
    if (cv && cv._cleanup) { try { cv._cleanup(); } catch (x) {} }
    if (S && S.view === "strip") { close(); return; }
    if (cv) cv.hidden = true;
  }

  /* Bundled build: plain paths. SMD_REMOTE_MEDIA build: the poster and the video come from R2 as blob URLs.
     Playback must start AFTER the src lands: in the remote build the blob URL arrives asynchronously, and
     play() called before that (the old code) rejects with no source, after which WebKit does not honour the
     autoplay attribute for a src set later - every animation sat blank on the phone (owner 2026-12-21).
     So: muted/playsInline as properties, play() on src-set and on canplay, and if the chosen codec fails
     to load or decode, fall back once to the other file (AV1 <-> HEVC). The poster stays if both fail. */
  function playAnim(vid, e) {
    if (!vid) return;
    var base = animBase(e), RM = G.SMD_REMOTE_MEDIA, remote = G.SMD_REMOTE_MEDIA_ON === 1;
    vid.muted = true; vid.defaultMuted = true; vid.playsInline = true; vid.loop = true; vid.autoplay = true;
    try { vid.preload = "auto"; } catch (x) {}
    var first = animSrc(base, function (t) { return vid.canPlayType(t); });
    var second = first.slice(-8) === ".av1.mp4" ? base + ".mp4" : base + ".av1.mp4";
    var tried = {};
    var stage = vid.parentNode;
    function setLoading(on) {
      if (stage && stage.classList) stage.classList.toggle("igl-anim-loading", !!on);
    }
    function start() {
      if (!vid.isConnected || !vid.getAttribute("src")) return;
      vid.muted = true;
      try {
        var pr = vid.play();
        if (pr && pr.then) pr.then(function () { setLoading(false); }, function (err) {
          if (err && err.name === "NotSupportedError") fallback();
        });
      } catch (x) { fallback(); }
    }
    function fallback() {
      if (!vid.isConnected) return;
      if (tried[second]) { setLoading(false); return; }   // both files failed: poster only, no orb forever
      tried[second] = 1;
      put(second);
    }
    function put(path) {
      tried[path] = 1;
      var p = RM && RM.key(path, { remoteBundle: remote });
      if (!p) { vid.src = imgUrl(path); start(); return; }
      RM.load(p).then(function (u) {
        if (!vid.isConnected) return;
        vid.src = u;
        start();
      }, function () { fallback(); });
    }
    function putPoster(path) {
      var p = RM && RM.key(path, { remoteBundle: remote });
      if (!p) { vid.poster = imgUrl(path); return; }
      RM.load(p).then(function (u) { if (vid.isConnected) vid.poster = u; }, function () {});
    }
    vid.addEventListener("error", fallback);
    vid.addEventListener("canplay", function () { setLoading(false); start(); });
    vid.addEventListener("playing", function () { setLoading(false); });
    vid.addEventListener("waiting", function () { setLoading(true); });
    if (vid.parentNode) vid.parentNode.addEventListener("pointerdown", function () { if (vid.paused) start(); });
    // Watchdog: a codec the phone claims but cannot decode can stall with no error event.
    var watchdog = setTimeout(function () {
      if (vid.isConnected && vid.paused && vid.readyState < 3) fallback();
    }, 8000);
    if (watchdog && watchdog.unref) watchdog.unref();
    putPoster(e.s);
    put(first);
  }
  function bindViewerTouch(v) {
    if (v._cleanup) { try { v._cleanup(); } catch (x) {} }
    var stage = v.querySelector(".igl-vstage"), img = v.querySelector(".igl-vimg");
    if (!stage || !img) return;
    if (G.SMD_WM) G.SMD_WM.follow(img);   // the watermark rides the image's zoom

    var V = {
      el: v,
      stage: stage,
      img: img,
      s: 1,
      t: { x: 0, y: 0 },
      pts: {},
      cssRot: ROT.on && ROT.css,
      g: null,
      tap: null,
      destroyed: false
    };
    v._V = V;
    S.scale = 1;

    stage.style.touchAction = "none";
    img.draggable = false;
    img.style.transformOrigin = "50% 50%";
    img.style.willChange = "transform";
    img.style.pointerEvents = "none";
    img.style.userSelect = "none";
    if (img.style.webkitUserSelect !== undefined) img.style.webkitUserSelect = "none";
    if (img.style.webkitUserDrag !== undefined) img.style.webkitUserDrag = "none";
    try { img.style.webkitTouchCallout = "none"; } catch (x) {}

    var onPointerDown = function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest(".igl-vedge")) return;
      if (V.mom) { cancelAnimationFrame(V.mom); V.mom = null; }
      if (!viewerList(V).length) viewerGrab(V);
      V.pts[e.pointerId] = viewerLoc(V, e.clientX, e.clientY);
      try { stage.setPointerCapture(e.pointerId); } catch (x) {}
      viewerBegin(V);
    };

    var onPointerMove = function (e) {
      if (!V.pts[e.pointerId] || !V.g) return;
      var lp = V.pts[e.pointerId] = viewerLoc(V, e.clientX, e.clientY);
      var p = viewerList(V), g = V.g, d = viewerDims(V), pure = getViewerPure();
      if (g.kind === "pinch" && p.length >= 2) {
        var dist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        var s2 = pure.softScale(g.s0 * dist / g.d0);
        var m = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        var k = s2 / g.s0;
        V.t = pure.softPan({
          x: (m.x - d.cx) - k * (g.m0.x - d.cx - g.t0.x),
          y: (m.y - d.cy) - k * (g.m0.y - d.cy - g.t0.y)
        }, s2, d.w, d.h, d.W, d.H);
        V.s = s2;
        g.mid = m;
        V.tap = null;
        viewerApply(V, false);
      } else if (g.kind === "one") {
        var dx = lp.x - g.x0, dy = lp.y - g.y0;
        g.dx = dx;
        g.dy = dy;
        if (!g.moved && Math.abs(dx) + Math.abs(dy) < 8) return;
        g.moved = true;
        V.tap = null;
        g.hist.push({ x: lp.x, y: lp.y, t: Date.now() });
        if (g.hist.length > 6) g.hist.shift();
        if (V.s > 1.01) {
          V.t = pure.softPan({ x: g.t0.x + dx, y: g.t0.y + dy }, V.s, d.w, d.h, d.W, d.H);
          viewerApply(V, false);
        } else if (dy > 12 && dy > Math.abs(dx) * 1.4) {
          // Swipe down to close: the picture follows the finger and fades.
          g.dismiss = true;
          V.img.style.transition = "none";
          V.img.style.transform = "translate3d(0," + dy.toFixed(1) + "px,0) scale(" + Math.max(.86, 1 - dy / 1400).toFixed(3) + ")";
          V.el.style.setProperty("--igl-dismiss", Math.min(1, dy / 220).toFixed(3));
        }
      }
    };

    var onPointerUp = function (e) {
      if (!V.pts[e.pointerId]) return;
      var g = V.g, wasOne = g && g.kind === "one", n0 = viewerList(V).length;
      delete V.pts[e.pointerId];
      if (V.destroyed) return;
      if (n0 >= 2) {
        if (viewerList(V).length < 2) { viewerSettle(V); viewerBegin(V); }
        return;
      }
      if (wasOne && !g.moved && e.type === "pointerup") {
        var tp = viewerLoc(V, e.clientX, e.clientY);
        return viewerTap(V, tp.x, tp.y);
      }
      if (wasOne && g.dismiss && V.s <= 1.01) {
        V.el.style.removeProperty("--igl-dismiss");
        if (g.dy > 110) { closeViewer(); return; }
        viewerSettle(V); V.g = null; return;
      }
      if (wasOne && g.moved && V.s <= 1.01) {
        var h = g.hist, a = h[0], b = h[h.length - 1];
        var dt = b ? b.t - a.t : 0, vx = dt > 0 ? (b.x - a.x) / dt : 0;
        var dx = g.dx, dy = g.dy;
        if (shouldSwipeNav(V.s, dx, dy) || (Math.abs(vx) > 0.35 && Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 1.4)) {
          stepViewer(dx < 0 ? 1 : -1);
          return;
        }
      }
      if (wasOne && g.moved && V.s > 1.01 && g.hist && g.hist.length > 1) {
        var hh = g.hist, ha = hh[0], hb = hh[hh.length - 1], hdt = hb.t - ha.t;
        if (hdt > 0) { viewerMomentum(V, (hb.x - ha.x) / hdt, (hb.y - ha.y) / hdt); V.g = null; return; }
      }
      viewerSettle(V);
      V.g = null;
    };

    var onWheel = function (e) {
      e.preventDefault();
      var wp = viewerLoc(V, e.clientX, e.clientY), pure = getViewerPure();
      if (e.ctrlKey) {
        viewerZoomTo(V, V.s * Math.exp(-e.deltaY * 0.01), wp.x, wp.y, false);
      } else if (V.s > 1.01) {
        var d = viewerDims(V);
        V.t = pure.clampPan({ x: V.t.x - e.deltaX / d.z, y: V.t.y - e.deltaY / d.z }, V.s, d.w, d.h, d.W, d.H);
        viewerApply(V, false);
      }
    };

    var onPrevent = function (e) { e.preventDefault(); };
    var onTouchMove = function (e) {
      if (!e.target.closest || !e.target.closest(".igl-vmeta")) e.preventDefault();
    };

    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerup", onPointerUp);
    stage.addEventListener("pointercancel", onPointerUp);
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("touchmove", onPrevent, { passive: false });
    stage.addEventListener("gesturestart", onPrevent);
    stage.addEventListener("contextmenu", onPrevent);
    img.addEventListener("contextmenu", onPrevent);
    v.addEventListener("gesturestart", onPrevent);
    v.addEventListener("contextmenu", onPrevent);
    v.addEventListener("touchmove", onTouchMove, { passive: false });

    V.onResize = function () {
      if (!V.destroyed) { viewerFit(V); viewerSettle(V); }
    };
    G.addEventListener("resize", V.onResize);

    var onImgLoad = function () {
      if (V.destroyed) return;
      var nw = img.naturalWidth || img.videoWidth, nh = img.naturalHeight || img.videoHeight;
      v.classList.toggle("igl-can-rotate", ROT.on || isHorizontal(null, nw, nh) || img.tagName === "VIDEO");
      viewerFit(V); viewerApply(V, false);
    };
    img.addEventListener(img.tagName === "VIDEO" ? "loadedmetadata" : "load", onImgLoad);
    if (img.complete && (img.naturalWidth > 1 || img.videoWidth > 1)) onImgLoad();
    // System exit from real fullscreen (Esc / swipe) also exits rotate.
    V.onFsChange = function () {
      if (!V.destroyed && ROT.on && ROT.fs && G.document && !G.document.fullscreenElement) exitRotate(v);
    };
    G.document.addEventListener("fullscreenchange", V.onFsChange);

    v._cleanup = function () {
      V.destroyed = true;
      if (V.mom) { cancelAnimationFrame(V.mom); V.mom = null; }
      if (V.tapTimer) { clearTimeout(V.tapTimer); V.tapTimer = null; }
      v.style.removeProperty("--igl-dismiss");
      G.removeEventListener("resize", V.onResize);
      G.document.removeEventListener("fullscreenchange", V.onFsChange);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerup", onPointerUp);
      stage.removeEventListener("pointercancel", onPointerUp);
      stage.removeEventListener("wheel", onWheel);
      stage.removeEventListener("touchmove", onPrevent);
      stage.removeEventListener("gesturestart", onPrevent);
      stage.removeEventListener("contextmenu", onPrevent);
      img.removeEventListener("contextmenu", onPrevent);
      v.removeEventListener("gesturestart", onPrevent);
      v.removeEventListener("contextmenu", onPrevent);
      v.removeEventListener("touchmove", onTouchMove);
    };
  }
  function viewerState() {
    var v = root() && root().querySelector(".igl-viewer");
    if (v && v._V) {
      return { s: v._V.s, x: v._V.t.x, y: v._V.t.y, rot: ROT.on, cssRot: ROT.on && ROT.css };
    }
    return null;
  }
  function stepViewer(d) {
    var n = S.vi + d;
    if (n < 0 || n >= S.list.length) return;
    S.vi = n; paintViewer();
  }

  function onClick(ev) {
    var b = ev.target.closest ? ev.target.closest("[data-igl]") : null;
    if (!b) return;
    var a = b.getAttribute("data-igl");
    if (a === "back") { back(); return; }
    if (a === "searchall") { openSearchAll(); return; }
    if (a === "clearq") { var q = root().querySelector(".igl-q"); if (q) { q.value = ""; q.focus(); } b.hidden = true; S.q = ""; S.shown = 60; paintGrid(); return; }
    if (a === "togglesearch") {
      var panel = root().querySelector(".igl-expandsearch");
      if (panel) { panel.hidden = !panel.hidden; b.setAttribute("aria-expanded", String(!panel.hidden));
        if (!panel.hidden) { var hq2 = panel.querySelector(".igl-homeq"); if (hq2) hq2.focus(); } }
      return;
    }
    if (a === "homeclear") {
      var hq = root().querySelector(".igl-homeq");
      if (hq && hq.value) { hq.value = ""; hq.focus(); return; }
      var panel2 = root().querySelector(".igl-expandsearch"), sic3 = root().querySelector(".igl-searchicon");
      if (panel2) panel2.hidden = true;
      if (sic3) { sic3.setAttribute("aria-expanded", "false"); sic3.focus(); }
      return;
    }
    if (a === "sort") { sysSort = b.getAttribute("data-v") === "az" ? "az" : "largest"; paintSystems(); return; }
    if (a === "sys") {
      var slug = b.getAttribute("data-v");
      var sys = (ix.systems || []).filter(function (s) { return s.slug === slug; })[0];
      noteRecent(slug);
      openSystem(slug, sys ? sys.name : slug); return;
    }
    if (a === "chip") { S[b.getAttribute("data-k")] = b.getAttribute("data-v") || ""; S.shown = 60; paintGrid(); return; }
    if (a === "more") { S.shown += 60; paintGrid(); return; }
    if (a === "open") { S.vi = +b.getAttribute("data-i"); paintViewer(); return; }
    if (a === "vclose") { closeViewer(); return; }
    if (a === "vrotate") { toggleRotate(root().querySelector(".igl-viewer")); return; }
    if (a === "vprev") { stepViewer(-1); return; }
    if (a === "vreset") { var vv = root().querySelector(".igl-viewer"); if (vv && vv._V) viewerZoomTo(vv._V, 1, null, null, true); return; }
    if (a === "vnext") { stepViewer(1); return; }
    if (a === "vlink") { openRef(S.list[S.vi]); return; }
    if (a === "vlesson") { openLesson(S.list[S.vi]); return; }
    if (a === "varticle") { openArticle(S.list[S.vi]); return; }
    // Report (image-zoom.js): a correction, a copyright concern or a better image, checked by an admin.
    if (a === "vreport") { var re = S.list[S.vi]; if (re && G.SMD_IMGZOOM) G.SMD_IMGZOOM.report({ src: /^https:/.test(re.s) ? re.s : String(re.s || ""), title: re.t, where: "Image Library: " + (S.name || "") }); return; }
  }
  function onKey(ev) {
    var v = root() && root().querySelector(".igl-viewer");
    if (v && !v.hidden && (ev.key === "ArrowRight" || ev.key === "ArrowLeft")) {
      ev.preventDefault(); stepViewer(ev.key === "ArrowRight" ? 1 : -1); return;
    }
    if (ev.key === "Escape") {
      if (v && !v.hidden && ROT.on) { exitRotate(v); return; }
      back();
    }
  }

  function open(opts) {
    if (!enabled()) return false;
    opts = opts || {};
    ensureRoot();
    S = { view: "systems", slug: "", name: "", items: [], shown: 60, list: [], q: "", from: opts.from || "",
      kind: opts.kind || "", origin: "", sys: "", vi: 0, scale: 1 };
    root().hidden = false;
    root().classList.remove("igl-top");
    var v = root().querySelector(".igl-viewer");
    if (v) v.hidden = true;
    G.document.body.classList.add("igl-open");
    var q = root().querySelector(".igl-q"); if (q) q.value = "";
    loadIndex().then(function () {
      if (!root() || root().hidden) return;
      if (opts.system) {
        var sys = (ix.systems || []).filter(function (s) { return s.slug === opts.system; })[0];
        if (sys) { openSystem(sys.slug, sys.name); return; }
      }
      if (opts.searchAll) { openSearchAll(); return; }
      paintSystems();
    }, function () {
      if (root()) root().querySelector(".igl-body").innerHTML =
        '<p class="igl-empty">The image index did not load. Check your connection and try again.</p>';
    });
    G.document.addEventListener("keydown", onKey);
    return true;
  }
  function close() {
    var r = root();
    if (r) {
      var v = r.querySelector(".igl-viewer");
      if (v) {
        if (ROT.on) exitRotate(v);
        if (v._cleanup) { try { v._cleanup(); } catch (x) {} }
        v.hidden = true;
      }
      r.hidden = true;
    }
    G.document.body.classList.remove("igl-open");
    G.document.removeEventListener("keydown", onKey);
  }
  function back() {
    var v = root() && root().querySelector(".igl-viewer");
    if (v && !v.hidden && ROT.on) { exitRotate(v); return true; }
    if (v && v._cleanup && (!v.hidden || (S && S.view === "strip"))) { try { v._cleanup(); } catch (x) {} }
    if (S && S.view === "strip") { close(); return true; }
    if (v && !v.hidden) { v.hidden = true; return true; }
    if (S && S.view === "grid") { S.view = "systems"; paintSystems(); return true; }
    close(); return true;
  }
  function isOpen() { var r = root(); return !!(r && !r.hidden); }

  /* ---------- Shared pictures on every module's screen ---------- */
  var topicsP = null;
  function loadTopics() {
    if (!topicsP) topicsP = fetchJSON(BASE + "topics.json").catch(function (e) { topicsP = null; throw e; });
    return topicsP;
  }
  /* related(phrases, max, strict) -> Promise<[entry]>: pictures for the topics these phrases name, longest topics first, no
     repeats. strict (Knowledge Library reader; true or the disease id): only the same kind of thing (see foreignHead). */
  function related(phrases, max, strict) {
    max = max || 12;
    var rf = syncCacheMode();
    return loadTopics().then(function (T) {
      var has = function (k) { return Object.prototype.hasOwnProperty.call(T.t, k); };
      var main = topicKeys(phrases, has), extra = topicKeys(phrases, has, true).slice(main.length);
      var refs = [], seen = {};
      function take(keys, cap) {
        for (var r = 0; r < 16 && refs.length < cap; r++) keys.forEach(function (k) {
          var x = T.t[k][r]; if (!x || refs.length >= cap) return;
          if (!rf && T.bc && x[1] >= T.bc[x[0]] && x[1] < T.bc[x[0]] + (T.rc ? (T.rc[x[0]] || 0) : Infinity)) return;
          var id = x[0] + ":" + x[1]; if (seen[id]) return; seen[id] = 1; refs.push(x);
        });
      }
      var half = Math.ceil(max / 2), head = strict ? headWord((phrases || [])[0]) : "";
      var ends = function (k) { var w = k.split(" "); return w[w.length - 1] === head; };
      // strict only when the name's last word is itself a topic ending ("lymphoma", "pneumonia"); "Diabetes mellitus type 2"
      // keeps the plain rule
      if (!head || !main.concat(extra).some(ends)) strict = false;
      if (!strict) {
        take(main, max);
        if (refs.length < half) take(extra, half);   // a thin specific topic tops up from its parent
      } else {
        // "Diffuse large B-cell lymphoma" also matched the one-word topic "diffuse" (systemic sclerosis, adenomyosis)
        var lone = function (k) { return k.indexOf(" ") < 0 && !ends(k); }, kept = main.filter(function (k) { return !lone(k); });
        if (kept.length) main = kept;
        extra = extra.filter(ends);
        var whole = kindWords((phrases || [])[0]).join(" "), trusted = 0;
        main.forEach(function (k) { if (kindWords(k).join(" ") === whole) trusted = 1; });
        take(main, max + 24);
        var nMain = refs.length;
        if (nMain < max * 2) take(extra, nMain + half + 24);   // top-up candidates only when the own topic is thin
      }
      var slugs = []; refs.forEach(function (x) { var s = T.sys[x[0]]; if (slugs.indexOf(s) < 0) slugs.push(s); });
      return Promise.all(slugs.map(loadSystem)).then(function () {
        var list = refs.map(function (x) {
          var ii = x[1];
          if (!rf && T.bc && T.rc && ii >= T.bc[x[0]] + (T.rc[x[0]] || 0)) ii -= T.rc[x[0]] || 0; // extra plates sit after redraw
          return (cache[T.sys[x[0]]] || [])[ii];
        });
        if (!strict) return list.filter(Boolean);
        var own = kindWords((phrases || [])[0]), pageId = typeof strict === "string" ? strict : "";
        // a picture filed under this very disease (ka) always fits
        var fit = function (e) { return e && ((pageId && e.ka === pageId) || (!foreignHead(e.t, own, head) && !foreignHead(e.kn, own, head))); };
        // pictures of the disease's own full-name topic are kept as they are; a parent topic ("pneumonia" on Lobar pneumonia) is
        // filtered
        var out = list.slice(0, nMain).filter(function (e) { return trusted ? !!e : fit(e); }).slice(0, max);
        list.slice(nMain).forEach(function (e) { if (out.length < half && fit(e)) out.push(e); });
        return out;
      });
    });
  }
  /* strip(host, phrases, opts): a "Pictures and animations" row appended to host; tap opens the full-screen viewer over
     just these pictures. opts.skip(src) leaves out pictures the screen already shows. Nothing is drawn when none match. */
  function strip(host, phrases, opts) {
    opts = opts || {};
    if (!host || !enabled()) return Promise.resolve(0);
    return related(phrases, opts.max, opts.strict || false).then(function (list) {
      if (opts.skip) list = list.filter(function (e) { return !opts.skip(e.s); });
      var old = host.querySelector(":scope > .igl-strip"); if (old) old.parentNode.removeChild(old);
      if (!list.length || !host.isConnected) return 0;
      var box = G.document.createElement("section");
      box.className = "igl-strip";
      box.setAttribute("aria-label", "Pictures and animations");
      box.innerHTML = '<h3 class="igl-strip-h">Pictures and animations</h3><div class="igl-strip-row">' +
        list.map(function (e, i) {
          return '<button type="button" class="igl-strip-it" data-i="' + i + '" aria-label="' + esc(e.t) + '">' +
            stripImgHTML(e) +
            (e.k === "Animation" ? '<span class="igl-strip-play" aria-hidden="true">&#9654;</span>' : "") +
            '<span class="igl-strip-t">' + esc(e.t) + "</span></button>";
        }).join("") + "</div>";
      box.addEventListener("click", function (ev) {
        var b = ev.target.closest ? ev.target.closest(".igl-strip-it") : null;
        if (b) openList(list, +b.getAttribute("data-i"));
      });
      box.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
      if (opts.before && opts.before.parentNode === host) host.insertBefore(box, opts.before); else host.appendChild(box);
      if (G.KBFigure && G.KBFigure.wire) G.KBFigure.wire(box);
      return list.length;
    }, function () { return 0; });
  }
  /* inline(host, opts) (owner 2026-12-03: "understand content and concept and place them"): bank pictures inside the
     reading text, after the paragraph or list they illustrate. Which picture goes after which paragraph is decided
     offline by meaning (tools/extract-image-blocks.mjs + tools/place-images.py: a sentence-embedding model finds
     candidates, a cross-encoder judges each paragraph and picture together) and shipped as kb/dist/imglib/place/.
     The phone only looks the paragraph up: opts.screen ("kb", "cx", "sgx", "les") and opts.id name the screen,
     each paragraph's key is blockKey(its text). opts.key files every block under one key (a lesson step's index).
     opts.skip(src, entry) leaves a picture out. A picture shows once per screen and never twice beside what the
     screen already shows. Off with ?imginline=0 or localStorage smd_imginline "0". */
  function inlineOn() {
    try {
      var q = (G.location.search.match(/[?&]imginline=([^&]+)/) || [])[1];
      if (q != null) return q !== "0" && q !== "off" && q !== "false";
      return G.localStorage.getItem("smd_imginline") !== "0";
    } catch (e) { return true; }
  }
  /* blocksOf(host, opts): the text blocks pictures may follow; the offline extractor reads the same ones. */
  function blocksOf(host, opts) {
    var skipSel = ".igl-strip, .igl-inl, figure, button" + (opts.exclude ? ", " + opts.exclude : "");
    return [].filter.call(host.querySelectorAll(opts.blocks || "p, li, dd"), function (b) { return !b.closest(skipSel) && b.textContent.trim().length > 20; });
  }
  var placeIx = null, placeShards = {};
  function placeFor(screen, id) {
    if (!placeIx) placeIx = fetchJSON(BASE + "place/index.json").catch(function (e) { placeIx = null; throw e; });
    return placeIx.then(function (ix) {
      var n = ix.n && ix.n[screen];
      if (!n) return { ix: ix, map: {} };
      var f = screen + "-" + (parseInt(blockKey(id), 36) % n);
      if (!placeShards[f]) placeShards[f] = fetchJSON(BASE + "place/" + f + ".json").catch(function () { return {}; });
      return placeShards[f].then(function (sh) { return { ix: ix, map: sh[id] || {} }; });
    });
  }
  /* placed(id): every library picture checked against a paragraph of knowledge page id, most used first (Ask MaiK). */
  function placed(id) {
    if (!enabled()) return Promise.resolve([]);
    return placeFor("kb", String(id)).then(function (P) {
      var n = {}, slugs = [];
      Object.keys(P.map).forEach(function (k) { P.map[k].forEach(function (x) {
        var s = P.ix.sys[x[0]], key = s + ":" + x[1];
        n[key] = (n[key] || 0) + 1;
        if (slugs.indexOf(s) < 0) slugs.push(s);
      }); });
      return Promise.all(slugs.map(loadSystem)).then(function () {
        return Object.keys(n).sort(function (a, b) { return n[b] - n[a]; }).map(function (k) { var p = k.split(":"); return (cache[p[0]] || [])[p[1]]; }).filter(Boolean);
      });
    });
  }
  function inline(host, opts) {
    opts = opts || {};
    if (!host || !opts.screen || opts.id == null || !enabled() || !inlineOn()) return Promise.resolve(0);
    return placeFor(opts.screen, String(opts.id)).then(function (P) {
      [].forEach.call(host.querySelectorAll(".igl-inl"), function (n) { n.parentNode.removeChild(n); });
      var prof = PLACE_PROFILES[opts.screen] || {}, places = [], slugs = [], done = {};
      blocksOf(host, { blocks: opts.blocks || prof.blocks, exclude: opts.exclude || prof.exclude }).forEach(function (b) {
        var k = opts.key != null ? String(opts.key) : blockKey(b.textContent), refs = P.map[k];
        if (!refs || done[k]) return;
        done[k] = 1;
        var at = b.tagName === "LI" ? (b.closest("ul, ol") || b) : b;   // after the whole list, not inside it
        var last = places[places.length - 1];
        if (last && last.at === at) last.refs = last.refs.concat(refs); else places.push({ at: at, refs: refs });
        refs.forEach(function (x) { var s = P.ix.sys[x[0]]; if (slugs.indexOf(s) < 0) slugs.push(s); });
      });
      if (!places.length) return 0;
      var shown = [].map.call(host.querySelectorAll("img"), function (i) { return imgMatchSrc(i).split("/").pop(); });
      return Promise.all(slugs.map(loadSystem)).then(function () {
        var count = 0, seen = {};
        places.forEach(function (p) {
          var list = p.refs.map(function (x) { return (cache[P.ix.sys[x[0]]] || [])[x[1]]; }).filter(function (e) {
            var f = e && String(e.s).split("/").pop();
            if (!e || seen[f] || shown.indexOf(f) >= 0 || (opts.skip && opts.skip(e.s, e))) return false;
            seen[f] = 1;
            return true;
          });
          if (!list.length || !p.at.isConnected) return;
          var fig = G.document.createElement("figure");
          fig.className = "igl-inl" + (list.length === 1 ? " igl-inl-one" : "");
          fig.innerHTML = '<div class="igl-strip-row">' + list.map(function (e, i) {
            return '<button type="button" class="igl-strip-it" data-i="' + i + '" aria-label="' + esc(e.t) + '">' +
              stripImgHTML(e) +
              (e.k === "Animation" ? '<span class="igl-strip-play" aria-hidden="true">&#9654;</span>' : "") +
              '<span class="igl-strip-t">' + esc(list.length === 1 ? (capText(e) || e.t) : e.t) + "</span></button>";
          }).join("") + "</div>" + (list.length === 1 ? attribLine(list[0]) : "");
          fig.addEventListener("click", function (ev) {
            var b = ev.target.closest ? ev.target.closest(".igl-strip-it") : null;
            if (b) openList(list, +b.getAttribute("data-i"));
          });
          fig.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
          p.at.parentNode.insertBefore(fig, p.at.nextSibling);
          if (G.KBFigure && G.KBFigure.wire) G.KBFigure.wire(fig);
          count += list.length;
        });
        return count;
      });
    }).catch(function () { return 0; });
  }
  var redrawLinksP = null;
  function loadRedrawLinks() {
    if (!redrawFigsOn()) return Promise.resolve(null);
    if (!redrawLinksP) {
      redrawLinksP = fetchJSON("/kb/imglib/redraw-figures-links.json").catch(function () {
        redrawLinksP = null;
        return null;
      });
    }
    return redrawLinksP;
  }
  function redrawLinksFor(bucket, id) {
    if (!redrawFigsOn() || !bucket || !id) return Promise.resolve([]);
    return loadRedrawLinks().then(function (data) {
      if (!data || !data[bucket] || !data.figures) return [];
      var ids = data[bucket][id];
      if (!ids || !ids.length) return [];
      return ids.map(function (fid) { return data.figures[fid]; }).filter(Boolean).slice(0, 6);
    });
  }

  function openList(list, i) {
    ensureRoot();
    S = { view: "strip", slug: "", name: "", items: list, shown: list.length, list: list, q: "", from: "", kind: "", origin: "", vi: i || 0, scale: 1 };
    root().hidden = false;
    root().classList.add("igl-top");
    G.document.body.classList.add("igl-open");
    G.document.addEventListener("keydown", onKey);
    paintViewer();
  }

  G.SMD_IMGLIB = { enabled: enabled, redrawFigsOn: redrawFigsOn, loadRedrawLinks: loadRedrawLinks, redrawLinksFor: redrawLinksFor, open: open, close: close, back: back, isOpen: isOpen, related: related, strip: strip, inline: inline, placed: placed, openList: openList, _blocks: blocksOf, _pure: PURE, _state: viewerState };
})(typeof window !== "undefined" ? window : globalThis);
