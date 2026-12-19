/* Drawn pathway figure for KB schema v2 (figures[] with type "svg-spec").
 * Columns run left to right: each column is a labelled lane of boxes, flows are curved arrows
 * between boxes in different columns. Colour per lane is a tint only; every box carries its text.
 * Usage: KBFigure.render(figureObj) -> SVG markup string (wrapped in a scroll box).
 * No dependencies. Text is escaped. Browser (window) and Node (module.exports).
 */
(function (root) {
  "use strict";

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function plain(s) {
    return String(s).replace(/\{\{hy:([^{}]+?)\}\}/g, "$1");
  }

  // A highlight span stays one token even if it contains spaces, so it is never split across lines.
  function wrap(text, maxChars) {
    var words = String(text || "").match(/\{\{hy:[^{}]+?\}\}|\S+/g) || [];
    var lines = [];
    var cur = "";
    var len = function (s) { return plain(s).length; };
    words.forEach(function (w) {
      if (cur && len(cur + " " + w) > maxChars) {
        lines.push(cur);
        cur = w;
      } else {
        cur = cur ? cur + " " + w : w;
      }
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  }

  // Highlights in SVG text: a tspan per segment, bold and underlined for {{hy:...}} spans.
  function svgLine(line) {
    var out = "";
    var last = 0;
    var re = /\{\{hy:([^{}]+?)\}\}/g;
    var m;
    while ((m = re.exec(line)) !== null) {
      out += esc(line.slice(last, m.index));
      out += '<tspan font-weight="700" text-decoration="underline">' + esc(m[1]) + "</tspan>";
      last = m.index + m[0].length;
    }
    return out + esc(line.slice(last));
  }

  var TINTS = ["#eef1f5", "#e8f0fb", "#fdf3e1", "#f1ebfa", "#fbe9e7", "#e6f4f1", "#f4f4f4"];
  var STROKES = ["#5b6573", "#2f5f98", "#a0660c", "#6a45a3", "#a33a2c", "#1f7a68", "#666"];
  var W = 200, GX = 64, HDR = 58, BOX_H = 52, GY = 16, PAD = 20, LINE = 15, MAX_CH = 26;

  function render(fig) {
    var cols = (fig && fig.spec && fig.spec.columns) || [];
    if (!cols.length) return "";
    var maxN = 0;
    cols.forEach(function (c) { maxN = Math.max(maxN, (c.items || []).length); });
    var bodyH = maxN * (BOX_H + GY) - GY;
    var H = HDR + bodyH + PAD * 2;
    var W_TOTAL = PAD * 2 + cols.length * W + (cols.length - 1) * GX;

    var boxes = {};
    var byName = {};
    var parts = [];
    var labels = [];

    cols.forEach(function (col, ci) {
      var x = PAD + ci * (W + GX);
      var tint = TINTS[ci % TINTS.length];
      var stroke = STROKES[ci % STROKES.length];
      var headLines = wrap(col.header || "", 28);
      headLines.forEach(function (ln, i) {
        labels.push('<text x="' + (x + W / 2) + '" y="' + (PAD + 14 + i * LINE) + '" text-anchor="middle" font-size="13" font-weight="700" fill="#1a1a18">' +
          svgLine(ln) + "</text>");
      });
      var items = col.items || [];
      var n = items.length;
      var totalH = n * BOX_H + Math.max(0, n - 1) * GY;
      var top0 = HDR + (bodyH - totalH) / 2;
      items.forEach(function (name, i) {
        var y = top0 + i * (BOX_H + GY);
        var lines = wrap(name, MAX_CH);
        var h = Math.max(BOX_H, lines.length * LINE + 14);
        boxes[ci + "|" + i] = { x: x, y: y, h: h, col: ci };
        if (byName[plain(name)] === undefined) byName[plain(name)] = ci + "|" + i;
        parts.push('<rect x="' + x + '" y="' + y + '" width="' + W + '" height="' + h + '" rx="8" fill="' + tint +
          '" stroke="' + stroke + '" stroke-width="1.3"/>');
        var startY = y + h / 2 - ((lines.length - 1) * LINE) / 2 + 5;
        lines.forEach(function (ln, li) {
          labels.push('<text x="' + (x + W / 2) + '" y="' + (startY + li * LINE) + '" text-anchor="middle" font-size="13" fill="#1a1a18">' +
            svgLine(ln) + "</text>");
        });
      });
    });

    var edges = [];
    ((fig.spec && fig.spec.flows) || []).forEach(function (f) {
      var a = byName[plain(f[0])], b = byName[plain(f[1])];
      if (!a || !b) return;
      var A = boxes[a], B = boxes[b];
      if (A.col === B.col) {
        // Same lane: a vertical arrow from the box above to the box below (chains read top to bottom).
        var top = A.y <= B.y ? A : B, bot = top === A ? B : A;
        if (top === B) return; // upward same-lane flows are not drawn
        var cx = A.x + W / 2;
        edges.push('<path d="M ' + cx + " " + (top.y + top.h) + " L " + cx + " " + bot.y +
          '" fill="none" stroke="#55534d" stroke-width="1.3" marker-end="url(#kbfig-arrow)"/>');
        return;
      }
      if (A.col > B.col) return; // backward flows are listed in the caption, not drawn
      var x1 = A.x + W, y1 = A.y + A.h / 2, x2 = B.x, y2 = B.y + B.h / 2;
      var mx = (x1 + x2) / 2;
      edges.push('<path d="M ' + x1 + " " + y1 + " C " + mx + " " + y1 + ", " + mx + " " + y2 + ", " + x2 + " " + y2 +
        '" fill="none" stroke="#55534d" stroke-width="1.3" marker-end="url(#kbfig-arrow)"/>');
    });

    var defs = '<defs><marker id="kbfig-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
      '<path d="M 0 0 L 10 5 L 0 10 z" fill="#55534d"/></marker></defs>';
    var label = esc(plain(fig.title || "Pathway figure"));
    return '<div class="kbfig-wrap" style="overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch">' +
      '<svg class="kbfig-svg" role="img" aria-label="' + label + '" viewBox="0 0 ' + Math.ceil(W_TOTAL) + " " + Math.ceil(H) +
      '" width="' + Math.ceil(W_TOTAL) + '" height="' + Math.ceil(H) + '" font-family="-apple-system, system-ui, sans-serif">' +
      defs + edges.join("") + parts.join("") + labels.join("") + "</svg></div>";
  }

  /* Image figures (figures[] entries { type: "image", src, alt, caption, ar }).
   * src is a bank path ("v1/kb/media/<name>.webp", immutable in R2, served through
   * /api/prep/bank/ like lesson media). Anything else never renders: a wrong image is
   * worse than none. No dependencies; pure, so unit tests require() this file. */
  var IMG_SRC_RE = /^v\d{1,3}\/kb\/media\/[a-z0-9-]{2,80}\.webp$/;
  var BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  var MEDIA_EXT_RE = /\.(?:webp|svg|png|jpe?g|mp4)$/i;
  var PUBLIC_BANK_RE = /^(?:health|status|image-credits\.json|v\d{1,3}\/(?:lessons\/index\.json|cards\/(?:index|[a-z0-9-]{2,80})\.json|kb\/media\/[a-z0-9-]{2,80}\.webp))$/;

  function nonEmpty(s) { return typeof s === "string" && s.trim().length > 0; }

  function isImage(fig) {
    return !!(fig && fig.type === "image" && IMG_SRC_RE.test(String(fig.src || "")) &&
      nonEmpty(fig.alt) && nonEmpty(fig.caption));
  }

  /* Resolve root-relative /api/ or /assets/ URLs with SMD_API_BASE when running in the native shell. */
  function apiUrl(u) {
    var s = String(u == null ? "" : u);
    if (s.charAt(0) === "/" && root.SMD_API_BASE && (s.indexOf("/api/") === 0 || s.indexOf("/assets/") === 0)) {
      return String(root.SMD_API_BASE).replace(/\/$/, "") + s;
    }
    return s;
  }

  /* Return the gated bank path ("v90/img/x.webp", "v1/lessons/media/y.webp", "app/...") when url requires
   * signed loading via remote-media.js / PREP_BANK_CLIENT, or null when url is public/local. */
  function gatedBankPath(src) {
    var RM = root.SMD_REMOTE_MEDIA;
    if (RM && RM.key) {
      var isG = RM.isGatedPath || function (p) {
        var C = root.PREP_BANK_CLIENT;
        if (C && C.isGatedPath) return C.isGatedPath(p);
        p = String(p || "").replace(/^\/+/, "").replace(/^api\/prep\/bank\//, "");
        return !!p && !PUBLIC_BANK_RE.test(p);
      };
      return RM.key(src, { remoteBundle: root.SMD_REMOTE_MEDIA_ON === 1, isGated: isG });
    }
    var s = String(src || "");
    if (!s || /^(?:data|blob):/i.test(s)) return null;
    s = s.split("#")[0].split("?")[0].replace(/^[a-z][a-z0-9+.-]*:\/\/[^\/]+/i, "");
    var m = s.match(/(?:^|\/)api\/prep\/bank\/(.+)$/);
    if (!m) return null;
    var p = m[1];
    if (/\.\.|\/\//.test(p) || !MEDIA_EXT_RE.test(p)) return null;
    var C2 = root.PREP_BANK_CLIENT;
    if (C2 && C2.isGatedPath) return C2.isGatedPath(p) ? p : null;
    return PUBLIC_BANK_RE.test(p) ? null : p;
  }

  /* Build <img> src attributes: never emit a raw gated /api/prep/bank/... URL directly into <img src>
   * so the WebView never fires an unsigned HTTP 401 request before the gated loader swaps it. */
  function imgAttrs(url) {
    var full = apiUrl(url);
    var bp = gatedBankPath(full);
    if (bp) return 'src="' + BLANK + '" data-kb-src="' + esc(full) + '" data-smd-rm="' + esc(bp) + '" draggable="false"';
    return 'src="' + esc(full) + '"';
  }

  /* imgUrl(src, bankApi, webBase) -> where an image figure loads from. A bank path goes
   * through the bank API (tests point it at fixtures); a root path on native gets the
   * API origin (the app runs at https://localhost and only stewardmd.in/api is served).
   * Same shape as lesson figures (prep-lessons.js imgUrl/lessonImgUrl). */
  function imgUrl(src, bankApi, webBase) {
    var p = String(src == null ? "" : src).replace(/^\/+/, "");
    var u = /^v\d{1,3}\//.test(p)
      ? String(bankApi || "/api/prep/bank/").replace(/\/?$/, "/") + p
      : "/" + p;
    if (u.indexOf("/api/") === 0 && webBase) return String(webBase).replace(/\/$/, "") + u;
    return u;
  }

  /* Split a trailing credit off the caption: the credit shows only on tap of the small
   * attribution line (smd-attrib.js, owner 2026-12-16). */
  function capParts(fig) {
    var A = root.SMD_ATTRIB;
    if (!A) return { text: String(fig.caption), line: "" };
    var sp = A.splitCaption(String(fig.caption));
    var info = { cr: fig.credit || sp.cr || "", li: fig.licence || fig.license || sp.li || "", u: fig.sourceUrl || "", ai: sp.ai };
    if (!info.cr && !info.li) info.o = "stewardmd";
    return { text: sp.text || String(fig.caption), line: A.link(info) };
  }

  /* imageHTML(fig, src) -> the figure card for a validated image entry. Same card as the
   * reader's clinical diagrams (kbp-diagram-card), same img behaviour as lesson step
   * images: lazy, async decode, reserved box from ar (no layout jump), alt text, and the
   * caption carries its credit line. Returns "" for anything invalid. */
  function imageHTML(fig, src) {
    if (!isImage(fig)) return "";
    var ar = Number(fig.ar);
    var dims = (ar > 0 && isFinite(ar)) ? ' width="' + Math.round(ar * 1000) + '" height="1000"' : "";
    var rawSrc = String(src || fig.src), cp = capParts(fig);
    return '<figure class="kbp-diagram-card"><span class="kbp-diagram-host smd-wm-host"><img class="kbp-diagram-img" ' + imgAttrs(rawSrc) +
      ' alt="' + esc(fig.alt) + '"' + dims + ' draggable="false" loading="lazy" decoding="async">' + (root.SMD_WM ? root.SMD_WM.html(rawSrc) : "") + "</span>" +
      "<figcaption><strong>" + esc(fig.title || fig.id || "Figure") + "</strong>" +
      '<span class="kbp-diagram-meta">' + esc(cp.text) + "</span>" + cp.line + "</figcaption></figure>";
  }

  /* imageKbrHTML(fig, src) -> the same illustration in the disease reader's own idiom
   * (kbr-fig, mirroring kbrDiagram in reasoning.js; styles in knowledge-library.css). */
  function imageKbrHTML(fig, src) {
    if (!isImage(fig)) return "";
    var ar = Number(fig.ar);
    var dims = (ar > 0 && isFinite(ar)) ? ' width="' + Math.round(ar * 1000) + '" height="1000"' : "";
    var rawSrc = String(src || fig.src), cp = capParts(fig);
    return '<figure class="kbr-fig"><figcaption class="kbr-cap">' + esc(fig.title || fig.id || "Figure") + "</figcaption>" +
      // the StewardMD watermark overlay (image-watermark.js) sits on the image's own box
      '<span class="kbr-media-host smd-wm-host"><img class="kbr-media" ' + imgAttrs(rawSrc) + ' alt="' + esc(fig.alt) + '"' + dims + ' draggable="false" loading="lazy" decoding="async">' +
      (root.SMD_WM ? root.SMD_WM.html(rawSrc) : "") + "</span>" +
      '<p class="kbr-note">' + esc(cp.text) + "</p>" + cp.line + "</figure>";
  }

  var _clientP = null;
  function ensureBankClient() {
    if (root.PREP_BANK_CLIENT) return Promise.resolve(root.PREP_BANK_CLIENT);
    if (_clientP) return _clientP;
    var doc = root.document;
    if (!doc || !doc.head) return Promise.resolve(null);
    _clientP = new Promise(function (res) {
      var s = doc.createElement("script");
      s.src = "/prep-bank-client.js?v=img3-sso1";
      s.async = true;
      s.onload = function () { res(root.PREP_BANK_CLIENT || null); };
      s.onerror = function () { _clientP = null; res(null); };
      doc.head.appendChild(s);
    });
    return _clientP;
  }

  function remoteMediaOff() {
    try { return root.localStorage && root.localStorage.getItem("smd_remote_media") === "0"; } catch (e) { return false; }
  }

  /* Load a gated bank image via remote-media.js (preferred) or PREP_BANK_CLIENT signed URL. */
  function loadGatedUrl(fullUrl, bankPath) {
    var RM = root.SMD_REMOTE_MEDIA;
    if (RM && RM.load && !remoteMediaOff()) {
      return RM.load(bankPath);
    }
    return ensureBankClient().then(function (C) {
      if (!C || !C.ensureSession || !C.signImageUrl) throw new Error("no-bank-client");
      return C.ensureSession().then(function (sess) {
        if (!sess) throw new Error("signin-required");
        var signed = C.signImageUrl(fullUrl);
        if (!signed || signed === fullUrl || signed.indexOf("sig=") < 0) throw new Error("unsigned");
        return signed;
      });
    });
  }

  var REDRAW_CREDIT = "Credits: StewardMD Original";

  function redrawLegendOf(fig) {
    if (!fig) return "";
    var c = typeof fig.c === "string" ? fig.c : (typeof fig.caption === "string" ? fig.caption : "");
    c = c.replace(/\s+/g, " ").trim();
    if (c) return c;
    var t = typeof fig.t === "string" ? fig.t : (typeof fig.title === "string" ? fig.title : "");
    return t.replace(/\s+/g, " ").trim();
  }

  function redrawCaptionInnerHtml(fig, opts) {
    opts = opts || {};
    var title = (opts.showTitle !== false && fig && (fig.t || fig.title)) ? String(fig.t || fig.title).trim() : "";
    var legend = (opts.legend != null ? String(opts.legend) : redrawLegendOf(fig)).trim();
    var credit = String(opts.credit || REDRAW_CREDIT).trim();
    var tCls = "smd-rfig-t" + (opts.titleClass ? " " + opts.titleClass : "");
    var lCls = "smd-rfig-leg" + (opts.legendClass ? " " + opts.legendClass : "");
    var cCls = "smd-rfig-cr" + (opts.creditClass ? " " + opts.creditClass : "");
    var out = "";
    if (title) out += '<b class="' + esc(tCls) + '">' + esc(title) + "</b>";
    if (legend) out += '<span class="' + esc(lCls) + '">' + esc(legend) + "</span>";
    // Owner 2026-12-16: the credit shows only when the (i) line is tapped; the printed text is the fallback without smd-attrib.js.
    if (credit) out += root.SMD_ATTRIB ? root.SMD_ATTRIB.link(opts.attrib || { cr: credit.replace(/^Credits:\s*/i, "") }) : '<span class="' + esc(cCls) + '">' + esc(credit) + "</span>";
    if (opts.extraHtml) out += String(opts.extraHtml);
    return out;
  }

  function redrawCaptionHtml(fig, opts) {
    opts = opts || {};
    var capCls = "smd-rfig-cap" + (opts.captionClass ? " " + opts.captionClass : "");
    return '<figcaption class="' + esc(capCls) + '">' + redrawCaptionInnerHtml(fig, opts) + "</figcaption>";
  }

  function ensureLoadCSS() {
    var doc = root.document;
    if (!doc || !doc.head || doc.getElementById("kbFigLoadCSS")) return;
    var st = doc.createElement("style");
    st.id = "kbFigLoadCSS";
    st.textContent =
      ".kb-fig-loading{position:relative;overflow:hidden;background:rgba(120,130,140,.14)}" +
      "body.dark .kb-fig-loading{background:rgba(255,255,255,.08)}" +
      ".kb-fig-loading .smd-wm{opacity:0}" +
      "img.kb-img-loading{opacity:0;visibility:hidden}" +
      "img.kb-img-loaded{opacity:1;visibility:visible;transition:opacity 200ms cubic-bezier(.23,1,.32,1)}" +
      ".smd-rfig-cap{display:flex;flex-direction:column;gap:4px;margin:0}" +
      ".smd-rfig-t{display:block;font-size:14px;font-weight:650;line-height:1.35;overflow-wrap:anywhere}" +
      ".smd-rfig-leg{display:block;font-size:13.5px;line-height:1.48;overflow-wrap:anywhere}" +
      ".smd-rfig-cr{display:block;font-size:12px;font-weight:500;line-height:1.35;opacity:.78;overflow-wrap:anywhere}" +
      "img[data-kb-src],img[data-smd-rm],img[src*=\"/api/prep/bank/\"]{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-user-drag:none}" +
      "@media (prefers-reduced-motion:reduce){img.kb-img-loaded{transition:none}}";
    doc.head.appendChild(st);
  }
  var CTX_SEL = 'img[data-kb-src],img[data-smd-rm],img[src*="/api/prep/bank/"],.maik-rfig,.pn-rfig,.cx-redraw-fig,.kbr-redraw-fig,.kbp-redraw-fig,.sp-redraw-fig,.oph-redraw-fig,.nh-redraw-fig,.igl-vstage,.pv-stage,.maik-lb,.pn-zoom,.sp-zoom,.oph-zoom,.igl-strip-it,.igl-card';
  function ensureContextGuard() {
    var doc = root.document;
    if (!doc || !doc.addEventListener || doc.__kbFigCtx) return;
    doc.__kbFigCtx = true;
    doc.addEventListener("contextmenu", function (e) {
      var t = e && e.target;
      if (!t) return;
      if (t.tagName === "IMG" && (t.getAttribute("data-kb-src") || t.getAttribute("data-smd-rm") || String(t.getAttribute("src") || "").indexOf("/api/prep/bank/") >= 0)) {
        e.preventDefault();
        return;
      }
      if (t.closest && t.closest(CTX_SEL)) e.preventDefault();
    }, true);
  }
  ensureContextGuard();

  function removeFigureCard(img, container, opts) {
    var card = img.closest
      ? (img.closest(".igl-strip-it") || img.closest(".kbv2-sec") || img.closest(".kbr-fig") || img.closest(".kbp-diagram-card"))
      : null;
    if (!card || !card.parentNode) return;
    var row = card.classList && card.classList.contains("igl-strip-it") ? card.parentNode : null;
    var protoSec = img.closest ? img.closest(".kbp-sec-diagrams") : null;
    card.parentNode.removeChild(card);
    if (row && row.parentNode && (!row.querySelectorAll || !row.querySelectorAll(".igl-strip-it").length)) {
      var wrap = row.closest ? row.closest(".igl-inl, .igl-strip") : row.parentNode;
      if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }
    if (protoSec && protoSec.parentNode && (!protoSec.querySelectorAll || !protoSec.querySelectorAll(".kbp-diagram-card, .kbfig-wrap, img").length)) {
      var pid = protoSec.id;
      protoSec.parentNode.removeChild(protoSec);
      if (pid && root.document && root.document.querySelectorAll) {
        var jumps = root.document.querySelectorAll('[data-kbp-jump="' + pid + '"]');
        for (var j = 0; j < jumps.length; j++) jumps[j].hidden = true;
      }
    }
    if (opts && typeof opts.onEmpty === "function" && container && (!container.children || !container.children.length)) {
      opts.onEmpty();
    }
  }

  /* Wire calm placeholder + fade-in + gated signed loading + 1 retry + failure card removal
   * across KB disease reader figures (v1, v2, inline, strip) and protocols. */
  function wire(container, opts) {
    if (!container || !container.querySelectorAll) return;
    opts = opts || {};
    ensureLoadCSS();
    ensureContextGuard();
    if (!container._kbCtxHost && container.addEventListener) {
      container._kbCtxHost = 1;
      container.addEventListener("contextmenu", function (e) {
        var t = e && e.target;
        if (t && (t.tagName === "IMG" || (t.closest && t.closest(CTX_SEL)))) e.preventDefault();
      });
    }
    var sel = opts.selector || "img.kbr-media, img.kbp-diagram-img, .igl-strip-it img";
    var imgs = container.querySelectorAll(sel);
    for (var i = 0; i < imgs.length; i++) (function (img) {
      var rawSrc = img.getAttribute("data-kb-src") || img.getAttribute("src") || "";
      if (!rawSrc || rawSrc.charAt(0) === "#") return;
      var fullUrl = apiUrl(rawSrc);
      var bp = img.getAttribute("data-smd-rm") || gatedBankPath(fullUrl);
      var curAttr = img.getAttribute("src") || "";
      var rmState = img.getAttribute("data-smd-rm-state") || "";
      // Re-wire if a DOM morpher (e.g. consecutive lesson steps) reused this <img> for a new URL or reset src to BLANK
      if (img._kbFigWired === fullUrl && (!bp || (curAttr && curAttr !== BLANK) || rmState === "loading")) return;
      img._kbFigWired = fullUrl;
      if (img._kbIo) { try { img._kbIo.disconnect(); } catch (e) {} img._kbIo = null; }
      try {
        img.draggable = false;
        if (img.setAttribute) img.setAttribute("draggable", "false");
        if (img.style) {
          img.style.webkitTouchCallout = "none";
          img.style.webkitUserSelect = "none";
          img.style.userSelect = "none";
          img.style.webkitUserDrag = "none";
        }
      } catch (e) {}
      if (!img._kbCtx && img.addEventListener) {
        img._kbCtx = 1;
        img.addEventListener("contextmenu", function (e) { if (e && e.preventDefault) e.preventDefault(); });
      }
      var box = (img.closest && img.closest(".kbr-media-host, .kbp-diagram-host, .igl-media-box")) || img.parentNode;
      if (!bp && curAttr && curAttr !== BLANK && img.complete && img.naturalWidth > 0) {
        if (img.classList) { img.classList.remove("kb-img-loading"); img.classList.add("kb-img-loaded"); }
        if (box && box.classList) box.classList.remove("kb-fig-loading");
        return;
      }
      if (box && box.classList) box.classList.add("kb-fig-loading");
      if (img.classList) { img.classList.remove("kb-img-loaded"); img.classList.add("kb-img-loading"); }

      var retries = 0, done = false, io = null;
      function markLoaded() {
        if (done || img._kbFigWired !== fullUrl) return;
        done = true;
        if (io) { try { io.disconnect(); } catch (e) {} io = null; img._kbIo = null; }
        if (box && box.classList) box.classList.remove("kb-fig-loading");
        if (img.classList) { img.classList.remove("kb-img-loading"); img.classList.add("kb-img-loaded"); }
      }
      function failFinal() {
        if (done || img._kbFigWired !== fullUrl) return;
        done = true;
        if (io) { try { io.disconnect(); } catch (e) {} io = null; img._kbIo = null; }
        img.setAttribute("data-smd-rm-state", "fail");
        removeFigureCard(img, container, opts);
      }
      function attemptGated() {
        if (done || (img.isConnected === false) || img._kbFigWired !== fullUrl) return;
        if (img.getAttribute("src") !== BLANK) img.setAttribute("src", BLANK);
        img.setAttribute("data-kb-src", fullUrl);
        img.setAttribute("data-smd-rm", bp);
        img.setAttribute("data-smd-rm-state", "loading");
        loadGatedUrl(fullUrl, bp).then(function (resolvedUrl) {
          if (done || (img.isConnected === false) || img._kbFigWired !== fullUrl) return;
          if (!resolvedUrl) return onFailure();
          img.setAttribute("data-smd-rm-state", "ok");
          img.setAttribute("src", resolvedUrl);
        }, onFailure);
      }
      function onFailure(e) {
        if (done || img._kbFigWired !== fullUrl) return;
        // The shared loader already tried several times. A file that does not exist goes away; anything else stays
        // on the page and comes back by itself (owner 2026-12-16: pictures vanished on a weak connection).
        var RM = root.SMD_REMOTE_MEDIA;
        if (bp && e && e.why) {
          if (e.why === "gone") return failFinal();
          if (RM && RM.show) { RM.show(img, bp); return; }
        }
        if (retries < 1) {
          retries++;
          if (bp) {
            try { if (root.PREP_BANK_CLIENT && root.PREP_BANK_CLIENT.clearSession) root.PREP_BANK_CLIENT.clearSession(); } catch (e) {}
            attemptGated();
            return;
          }
          var C = root.PREP_BANK_CLIENT;
          if (C && C.mediaFallback && C.mediaFallback(img)) return;
          root.setTimeout(function () {
            if (done || (img.isConnected === false) || img._kbFigWired !== fullUrl) return;
            img.removeAttribute("src");
            img.setAttribute("src", fullUrl);
          }, 150);
          return;
        }
        failFinal();
      }
      img._kbOnLoad = function () {
        var cur = img.getAttribute("src") || "";
        if (!cur || cur === BLANK) return;
        markLoaded();
      };
      img._kbOnError = onFailure;
      if (!img._kbLoadBound && img.addEventListener) {
        img._kbLoadBound = 1;
        img.addEventListener("load", function () { if (img._kbOnLoad) img._kbOnLoad(); });
        img.addEventListener("error", function () { if (img._kbOnError) img._kbOnError(); });
      }

      if (bp) {
        if (img.getAttribute("src") !== BLANK) img.setAttribute("src", BLANK);
        img.setAttribute("data-kb-src", fullUrl);
        img.setAttribute("data-smd-rm", bp);
        if (root.IntersectionObserver && img.getAttribute("loading") === "lazy") {
          io = new root.IntersectionObserver(function (entries) {
            for (var j = 0; j < entries.length; j++) {
              if (entries[j].isIntersecting) {
                try { io.disconnect(); } catch (e) {}
                io = null;
                img._kbIo = null;
                attemptGated();
                break;
              }
            }
          }, { rootMargin: "400px 0px" });
          img._kbIo = io;
          io.observe(box || img);
        } else {
          attemptGated();
        }
      }
    })(imgs[i]);
  }

  var api = {
    REDRAW_CREDIT: REDRAW_CREDIT,
    redrawLegendOf: redrawLegendOf,
    redrawCaptionInnerHtml: redrawCaptionInnerHtml,
    redrawCaptionHtml: redrawCaptionHtml,
    render: render,
    wrap: wrap,
    isImage: isImage,
    imgUrl: imgUrl,
    apiUrl: apiUrl,
    gatedBankPath: gatedBankPath,
    imgAttrs: imgAttrs,
    imageHTML: imageHTML,
    imageKbrHTML: imageKbrHTML,
    wire: wire
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.KBFigure = api;
})(typeof window !== "undefined" ? window : globalThis);
