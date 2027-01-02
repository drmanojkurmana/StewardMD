/* smd-attrib.js - one small label line under every picture: "StewardMD Original" or "Creative Commons".
 *
 * Owner 2026-12-16: "No image should have a credit line unless i icon is pressed and seen", and "No gemini
 * anywhere, I should see only StewardMD ORIGINAL". So no screen prints a credit under a picture. Each picture gets
 * this one quiet line instead; a tap opens a small sheet with who made it, its licence and, for an outside picture,
 * the page it came from (CC BY and CC BY-SA ask for that, and a link one tap away meets it).
 *
 *   SMD_ATTRIB.link({ cr, li, u, ai, o })   -> HTML for the line (a <button>), "" when there is nothing to say
 *   SMD_ATTRIB.splitCaption(text)          -> { text, cr, li } with a trailing credit sentence taken off the caption
 *   SMD_ATTRIB.clean(s)                    -> s without any AI model or vendor name
 *   SMD_ATTRIB.describe(info)              -> { own, label, who, li, ai, u } (what the sheet shows; pure, for tests)
 *   SMD_ATTRIB.label(info)                 -> "StewardMD Original" | "Creative Commons" | "" (licence not recorded)
 *
 * Owner 2026-12-19: only two labels are ever shown. Redrawn / original / AI-made / in-house all read
 * "StewardMD Original"; CC / CC0 / public-domain / Wikimedia Commons read "Creative Commons". No source
 * collection name ("Redrawn figures", "Lessons", ...) is printed. The detailed author, licence and source
 * page stay in the tap sheet for Creative Commons pictures (the licence asks for them). A picture whose
 * licence is not recorded (a textbook or guideline credit with no licence) gets NO label rather than a
 * false one; its credit still opens in the sheet.
 *
 * cr credit or author, li licence, u source page (https only), ai true for an AI-made picture, o "stewardmd" for
 * an in-house picture. The sheet never names a model: an AI-made picture reads "StewardMD original" and "AI-generated".
 * ES5, no dependencies; one delegated listener serves every module. */
(function (G) {
  "use strict";

  var AI_NAME = /\b(?:gemini|nano[\s-]?banana|imagen|vertex(?:\s*ai)?\s+gemini|vertex\s*ai|openai|chatgpt|gpt-?\d|dall[\s-]?e|midjourney|stable\s+diffusion|firefly)\b|\b(?:with|by)\s+claude\b|\bclaude\s+ai\b|\bai[\s-]generated\b/i;
  var OWN = /stewardmd|maik(?:nowledge)?\b|owner[\s-]produced|^original\b/i;
  var LICENCE = /CC\s*-?\s*BY(?:\s*-\s*(?:SA|NC|ND|NC\s*-\s*SA|NC\s*-\s*ND))?(?:\s*\d(?:\.\d)?)?|CC0(?:\s*\/\s*PD)?|Public[-\s]domain|GFDL(?:\s*\d(?:\.\d)?)?/i;

  function str(v) { return v == null ? "" : (typeof v === "object" && v.en != null ? String(v.en) : String(v)); }
  function esc(s) {
    return str(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* "MAIKNOWLEDGE LLP (original SVG authored with Claude)" -> "MAIKNOWLEDGE LLP"; "AI-generated with Google Gemini,
     2026-11" -> "". A real person called Claude keeps the name: only "with/by Claude" is a model. */
  function clean(s) {
    s = str(s).replace(/\s+/g, " ").trim();
    if (!AI_NAME.test(s)) return s;
    s = s.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, function (m) { return AI_NAME.test(m) ? "" : m; }).trim();
    return AI_NAME.test(s) ? "" : s;
  }

  /* A caption that ends in its credit ("... . Image: Nephron, CC BY-SA 3.0, Wikimedia Commons.", "[Credit: X]",
     "Illustration: StewardMD original.") gives that tail to the sheet and keeps the teaching text. Only a tail that
     is plainly a credit is taken: a labelled one, a bracketed one, or a last sentence naming a licence or Commons. */
  function splitCaption(text) {
    var t = str(text).replace(/\s+/g, " ").trim(), out = { text: t, cr: "", li: "", ai: false };
    if (!t) return out;
    var m = /\s*\[(?:Credit|Image|Source)\s*:\s*([^\]]+)\]\s*\.?\s*$/i.exec(t);
    var tail = "", at = -1;
    if (m) { tail = m[1]; at = m.index; }
    else {
      var re = /(?:^|[.!?)\]]\s+|\s[-·|]\s)((?:Image|Illustration|Photo|Photograph|Source|Credit|Courtesy)\s*(?:credit)?\s*:\s*[^]*)$/i;
      m = re.exec(t);
      if (m && m[1].length <= 220) { tail = m[1].replace(/^[A-Za-z ]+:\s*/, ""); at = m.index + (m[0].length - m[1].length); }
      else {
        var cut = t.lastIndexOf(". "), last = cut >= 0 ? t.slice(cut + 2) : "";
        if (last && last.length <= 160 && (LICENCE.test(last) || /wikimedia commons|stewardmd original/i.test(last))) { tail = last; at = cut + 1; }
      }
    }
    if (at < 0) return out;
    out.ai = AI_NAME.test(tail);
    tail = tail.replace(/\s*\/?\s*Wikimedia Commons\.?\s*$/i, "").replace(/[\s.;,]+$/, "");
    var lm = LICENCE.exec(tail);
    if (lm) { out.li = lm[0].replace(/\s+/g, " "); out.cr = clean(tail.slice(0, lm.index).replace(/[\s,;.]+$/, "")); }
    else out.cr = clean(tail);
    if (/^stewardmd original$/i.test(out.cr)) { out.li = "StewardMD original"; out.cr = "StewardMD"; }
    out.text = t.slice(0, at).replace(/[\s·|-]+$/, "").trim();
    if (out.text && !/[.!?)]$/.test(out.text)) out.text += ".";
    return out;
  }

  function describe(info) {
    info = info || {};
    var rawCr = str(info.cr), rawLi = str(info.li);
    var ai = !!info.ai || AI_NAME.test(rawCr) || AI_NAME.test(rawLi);
    var cr = clean(rawCr), li = clean(rawLi);
    var u = /^https:\/\/[^\s"'<>]+$/.test(str(info.u)) ? str(info.u) : "";
    var cc = LICENCE.test(li) || LICENCE.test(cr) || info.o === "commons" ||
      /wikimedia commons/i.test(cr + " " + li + " " + u);
    var own = !cc && (info.o === "stewardmd" || ai || OWN.test(cr) || OWN.test(li) || /redrawn/i.test(cr + " " + li));
    if (own) return { own: true, label: "StewardMD Original", who: "StewardMD Original", li: "", ai: ai, u: "" };
    if (li && cr && li.toLowerCase() === cr.toLowerCase()) li = "";
    /* No credit and no licence recorded: nothing to label (the caller prints no line). A named outside
       credit with no licence (textbook / guideline) keeps its sheet but gets no label: it is neither
       StewardMD Original nor known Creative Commons. */
    return { own: false, label: cc ? "Creative Commons" : "", who: cr || "", li: li, ai: ai, u: u };
  }
  function label(info) { return describe(info).label; }

  var ICON = '<svg class="smd-attrib-i" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">' +
    '<circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.3"/>' +
    '<circle cx="8" cy="4.9" r=".95" fill="currentColor"/><path d="M8 7.2v4.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';

  /* The line's own stylesheet, kept in <head>: index.html's <link> sits in <body>, which some screens replace. */
  var CSS_V = (function () {
    try { var s = G.document && G.document.currentScript, m = s && /[?&]v=([\w.-]+)/.exec(s.src); return m ? m[1] : ""; } catch (e) { return ""; }
  })();
  function ensureCss() {
    var d = G.document;
    if (!d || !d.head || d.querySelector('link[rel="stylesheet"][href*="/smd-attrib.css"]')) return;
    var l = d.createElement("link");
    l.rel = "stylesheet"; l.href = "/smd-attrib.css" + (CSS_V ? "?v=" + CSS_V : ""); l.setAttribute("data-smd-attrib-css", "1");
    d.head.appendChild(l);
  }

  /* extraClass lets a module place the line (e.g. inside a dark viewer). Returns "" when info is empty. */
  function link(info, extraClass) {
    if (!info) return "";
    ensureCss();
    var d = describe(info);
    if (!d.who && !d.li && !d.u) return "";
    var data = { cr: str(info.cr), li: str(info.li), u: d.u, ai: d.ai ? 1 : 0, o: info.o === "stewardmd" ? "stewardmd" : "", video: info.video ? 1 : 0, audio: info.audio ? 1 : 0 };
    return '<button type="button" class="smd-attrib' + (extraClass ? " " + esc(extraClass) : "") + '" data-smd-attrib="' +
      esc(JSON.stringify(data)) + '" aria-haspopup="dialog" aria-label="' + esc((d.label || kind(info)) + " attribution and license") + '">' +
      esc(d.label || (kind(info) + " attribution and license")) + ICON + "</button>";
  }
  /* What the line is about: a picture, a video, or a recorded sound (CliniX heart and lung sounds). */
  function kind(info) { return info && info.video ? "Video" : info && info.audio ? "Sound" : "Image";
  }

  /* ---------------- the sheet ---------------- */
  var openEl = null, lastFocus = null;
  function openExternal(url) {
    try { var P = G.Capacitor && G.Capacitor.Plugins; if (P && P.Browser && P.Browser.open) { P.Browser.open({ url: url }); return; } } catch (x) {}
    try { G.open(url, "_blank", "noopener"); } catch (x) {}
  }
  function close() {
    if (!openEl) return;
    var el = openEl; openEl = null;
    if (el.parentNode) el.parentNode.removeChild(el);
    try { if (lastFocus && lastFocus.focus) lastFocus.focus(); } catch (x) {}
    lastFocus = null;
  }
  function open(info, from) {
    var doc = G.document; if (!doc) return;
    ensureCss();
    close();
    var d = describe(info), rows = "";
    rows += '<p class="smd-attrib-who">' + esc(d.who || "Reference not recorded") + "</p>";
    if (d.ai) rows += '<p class="smd-attrib-ai">AI-generated ' + kind(info).toLowerCase() + "</p>";
    if (d.li) rows += '<p class="smd-attrib-li">License: ' + esc(d.li) + "</p>";
    var wrap = doc.createElement("div");
    wrap.className = "smd-attrib-sheet";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    var head = kind(info) + " attribution and license";
    wrap.setAttribute("aria-label", head);
    wrap.innerHTML = '<div class="smd-attrib-card"><h3>' + head + "</h3>" + rows +
      '<div class="smd-attrib-btns">' + (d.u ? '<button type="button" class="smd-attrib-src" data-smd-attrib-src="' + esc(d.u) + '">Open the reference page</button>' : "") +
      '<button type="button" class="smd-attrib-close" data-smd-attrib-close>Close</button></div></div>';
    doc.body.appendChild(wrap);
    openEl = wrap; lastFocus = from || null;
    try { wrap.querySelector("[data-smd-attrib-close]").focus(); } catch (x) {}
  }
  function parse(btn) {
    try { return JSON.parse(btn.getAttribute("data-smd-attrib") || "{}"); } catch (x) { return {}; }
  }
  function stop(ev) { ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); }
  function onClick(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var b = t.closest("[data-smd-attrib]");
    if (b) { stop(ev); open(parse(b), b); return; }
    if (!openEl) return;
    var s = t.closest("[data-smd-attrib-src]");
    if (s) { stop(ev); openExternal(s.getAttribute("data-smd-attrib-src")); return; }
    if (t.closest("[data-smd-attrib-close]") || t === openEl) { stop(ev); close(); return; }
    if (openEl.contains(t)) ev.stopPropagation();   // a tap on the card's text reaches no screen underneath
  }
  /* A tap on the line must not also open the zoom viewer or turn a page: the parent handlers never see it. */
  function swallow(ev) { var t = ev.target; if (t && t.closest && (t.closest("[data-smd-attrib]") || (openEl && openEl.contains(t)))) ev.stopPropagation(); }
  function onKey(ev) { if (openEl && (ev.key === "Escape" || ev.key === "Esc")) { stop(ev); close(); } }

  var API = { link: link, splitCaption: splitCaption, clean: clean, describe: describe, label: label, open: open, close: close, esc: esc };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = API; return; }
  G.SMD_ATTRIB = API;
  if (G.document && !G.__smdAttribBound) {
    G.__smdAttribBound = true;
    G.addEventListener("click", onClick, true);
    ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown"].forEach(function (n) { G.addEventListener(n, swallow, true); });
    G.addEventListener("keydown", onKey, true);
  }
})(typeof window !== "undefined" ? window : globalThis);
