/* fastup-blur.js - FASTUP 2.5 blur budget. ES5. vault/plans/FASTUP.md.
 * backdrop-filter re-blurs what is behind a surface on every frame it moves over; on Android WebView and on
 * low-memory phones that is a large part of scroll and sheet jank (234 rules in the app's CSS).
 *
 * Flag ON (smd_fastup_blur, else the umbrella smd_fastup) AND one of: Android, navigator.deviceMemory <= 4, or
 * prefers-reduced-transparency. Also forced on any device with ?fastupblurall=1 / smd_fastup_blur_all = "1" (tests,
 * owner trial on the iPhone).
 * Then, once the page is idle, every same-origin stylesheet rule that sets a backdrop-filter gets an override:
 * the filter off, and if the rule's own background-color is see-through (alpha < 0.9) the same tint at 0.94, so
 * glass surfaces stay readable as solid tinted ones. Overrides keep the rule's @media / @supports conditions.
 * <html> gets class smd-noblur. Sheets added later to <head> (or directly to <body>) are walked when they land.
 * Not covered: backdrop-filter set in inline styles. DEFAULT OFF until checked on a phone. */
(function (G) {
  "use strict";
  var D = G.document;
  function read(q, key) {
    try { var m = (G.location.search.match(new RegExp("[?&]" + q + "=([^&]+)")) || [])[1]; if (m === "1" || m === "0") return m; } catch (e) {}
    try { var v = G.localStorage.getItem(key); if (v === "1" || v === "0") return v; } catch (e2) {}
    return null;
  }
  function flagOn() { try { return !!(G.SMD_FASTUP && G.SMD_FASTUP.on("blur")); } catch (e) { return false; } }
  function android() {
    try { if (G.Capacitor && G.Capacitor.getPlatform) return G.Capacitor.getPlatform() === "android"; } catch (e) {}
    return /Android/i.test(G.navigator && G.navigator.userAgent || "");
  }
  function lowMem() { try { var m = G.navigator.deviceMemory; return typeof m === "number" && m <= 4; } catch (e) { return false; } }
  function lessGlass() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-transparency: reduce)").matches); } catch (e) { return false; } }
  function wanted() { return flagOn() && (read("fastupblurall", "smd_fastup_blur_all") === "1" || android() || lowMem() || lessGlass()); }

  // "rgba(255, 255, 255, 0.6)" -> "rgba(255, 255, 255, 0.94)"; opaque, var() or keywords -> null
  function solid(bg) {
    var m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?))?\s*\)$/i.exec(String(bg || "").trim());
    if (!m || m[4] == null) return null;
    var a = m[4].indexOf("%") > 0 ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (!(a < 0.9)) return null;
    return "rgba(" + m[1] + ", " + m[2] + ", " + m[3] + ", 0.94)";
  }
  // put the class on the html element of each selector in a list
  function scope(sel) {
    return sel.split(",").map(function (s) {
      s = s.trim();
      if (/^html(?![\w-])/i.test(s)) return s.replace(/^html/i, "html.smd-noblur");
      if (/^:root(?![\w-])/.test(s)) return s.replace(/^:root/, ":root.smd-noblur");
      return "html.smd-noblur " + s;
    }).join(",");
  }
  function hasBlur(st) {
    var a = st.getPropertyValue("backdrop-filter"), b = st.getPropertyValue("-webkit-backdrop-filter");
    return (a && a !== "none") || (b && b !== "none");
  }
  var seen = typeof WeakSet === "function" ? new WeakSet() : null;
  function walk(rules, wrap, out) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.type === 1) {                                   // style rule
        if (!r.style || !hasBlur(r.style) || /smd-noblur/.test(r.selectorText)) continue;
        var body = "-webkit-backdrop-filter:none!important;backdrop-filter:none!important;";
        var c = solid(r.style.getPropertyValue("background-color"));
        if (c) body += "background-color:" + c + "!important;";
        var css = scope(r.selectorText) + "{" + body + "}";
        for (var w = wrap.length - 1; w >= 0; w--) css = wrap[w] + "{" + css + "}";
        out.push(css);
      } else if (r.type === 4 && r.media) walk(r.cssRules, wrap.concat("@media " + r.media.mediaText), out);
      else if (r.type === 12 && r.conditionText) walk(r.cssRules, wrap.concat("@supports " + r.conditionText), out);
      else if (r.cssRules && r.cssRules.length) walk(r.cssRules, wrap, out);   // @layer and the like
    }
  }
  var styleEl = null, stats = { sheets: 0, rules: 0, ms: 0 };
  function pass() {
    var t0 = Date.now(), out = [];
    var sheets = D.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var sh = sheets[i];
      if (sh.ownerNode === styleEl) continue;
      if (seen) { if (seen.has(sh)) continue; }
      var rules = null; try { rules = sh.cssRules; } catch (e) { continue; }   // cross-origin
      if (!rules) continue;
      if (seen) seen.add(sh);
      stats.sheets++;
      walk(rules, [], out);
    }
    if (out.length) {
      if (!styleEl) { styleEl = D.createElement("style"); styleEl.id = "smdNoBlur"; D.head.appendChild(styleEl); }
      styleEl.appendChild(D.createTextNode(out.join("\n")));
    }
    stats.rules += out.length; stats.ms += Date.now() - t0;
  }
  function idle(fn, ms) { if (G.requestIdleCallback) G.requestIdleCallback(fn, { timeout: ms }); else setTimeout(fn, 300); }
  function start() {
    if (!wanted()) return;
    D.documentElement.classList.add("smd-noblur");
    idle(pass, 3000);
    // Styles injected later (a module's first open, first-run screens): rescan when a <style>/<link> lands in <head>
    // or directly in <body>, or a <style> in <head> is rewritten. Only new sheets are walked.
    var q = 0;
    function later() { if (q) return; q = 1; idle(function () { q = 0; pass(); }, 1500); }
    function isSheet(n) { return n.nodeType === 1 && (n.nodeName === "STYLE" || (n.nodeName === "LINK" && /stylesheet/i.test(n.rel || ""))); }
    try {
      var mo = new MutationObserver(function (ms) {
        for (var i = 0; i < ms.length; i++) {
          var m = ms[i];
          if (m.type === "characterData" || (m.target && m.target.nodeName === "STYLE")) return later();
          for (var j = 0; j < m.addedNodes.length; j++) {
            var n = m.addedNodes[j];
            if (n === styleEl) continue;
            if (isSheet(n)) { if (n.nodeName === "LINK") n.addEventListener("load", later); return later(); }
          }
        }
      });
      mo.observe(D.head, { childList: true, subtree: true, characterData: true });
      mo.observe(D.body, { childList: true });
    } catch (e) {}
  }
  G.SMD_NOBLUR = { stats: stats, _solid: solid, _scope: scope, _wanted: wanted };
  if (D.readyState === "complete") start(); else G.addEventListener("load", start);
})(window);
