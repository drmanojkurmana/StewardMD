/* fastup-css.js - FASTUP 1.4 CSS split at runtime. ES5. vault/plans/FASTUP.md.
 * Every screen change makes the engine match each element against every rule of all ~130 stylesheets. Rules that
 * belong to modules that are not open match nothing, yet still cost: an ICU tab switch spent about half its style
 * time on them (340 -> 160 ms over four switches at 4x CPU with the unrelated sheets off).
 *
 * After launch, once idle: each top-level rule of the app's <link> stylesheets whose every selector needs a given
 * id or class (a "token": the id if the selector has one, else its rightmost class) is taken out of its sheet while
 * no element on the page carries any of its tokens. When an element with one of them appears (added, or given the
 * class/id), the rule goes back into the same sheet at its original position, before the next paint.
 * Never touched: @keyframes, @font-face and other at-rules; rules with any selector that has no token (html, body,
 * :root, *, tags, :where(...)); selectors with escapes. @media / @supports blocks move as a whole.
 * Known limit (why it is OFF by default): a screen that measures its own layout in the same script turn as its
 * first render, before any rule is back, measures it unstyled once.
 *
 * Flag: OFF unless ?fastupcss=1 or localStorage smd_fastup_css = "1" (owner 2026-12-06: default off, switch in
 * Settings > Experimental). smd_fastup = "0" also keeps it off. SMD_FASTUP_CSS.restoreAll() puts everything back
 * (used before exports that copy the app's CSS). */
(function (G) {
  "use strict";
  var D = G.document;
  function read(q, key) {
    try { var m = (G.location.search.match(new RegExp("[?&]" + q + "=([^&]+)")) || [])[1]; if (m === "1" || m === "0") return m; } catch (e) {}
    try { var v = G.localStorage.getItem(key); if (v === "1" || v === "0") return v; } catch (e2) {}
    return null;
  }
  function wanted() { return read("fastupcss", "smd_fastup_css") === "1" && read("fastup", "smd_fastup") !== "0"; }

  // "#icuRoot .x:not(.y) > b" -> "#icuRoot"; ".a .b:hover" -> ".b"; "html body" -> null
  function tokenOf(sel) {
    if (/\\/.test(sel)) return null;
    var s = String(sel).replace(/\[[^\]]*\]/g, "");
    for (var k = 0; k < 4 && /\(/.test(s); k++) s = s.replace(/\([^()]*\)/g, "");
    if (/[()]/.test(s)) return null;
    var id = /#(-?[_a-zA-Z][\w-]*)/.exec(s); if (id) return "#" + id[1];
    var parts = s.trim().split(/\s*[\s>+~]\s*/);
    for (var i = parts.length - 1; i >= 0; i--) { var c = /\.(-?[_a-zA-Z][\w-]*)/.exec(parts[i]); if (c) return "." + c[1]; }
    return null;
  }
  function splitList(text) {                     // split a selector list on top-level commas only
    var out = [], depth = 0, start = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === "(" || ch === "[") depth++; else if (ch === ")" || ch === "]") depth--;
      else if (ch === "," && depth === 0) { out.push(text.slice(start, i)); start = i + 1; }
    }
    out.push(text.slice(start));
    return out;
  }
  // tokens a top-level rule needs (any one present = the rule may match), or null = always keep
  function ruleTokens(r) {
    if (r.type === 1) {
      var parts = splitList(r.selectorText || ""), t = {};
      for (var i = 0; i < parts.length; i++) { var k = tokenOf(parts[i]); if (!k) return null; t[k] = 1; }
      return t;
    }
    if ((r.type === 4 || r.type === 12) && r.cssRules) {
      var all = {}, n = 0;
      for (var j = 0; j < r.cssRules.length; j++) {
        var sub = ruleTokens(r.cssRules[j]); if (!sub) return null;
        for (var x in sub) { all[x] = 1; n++; }
      }
      return n ? all : null;
    }
    return null;
  }
  function live(tok) {
    return tok.charAt(0) === "#" ? !!D.getElementById(tok.slice(1)) : D.getElementsByClassName(tok.slice(1)).length > 0;
  }

  var sheets = [];          // { sheet, present: [bool per original rule] }
  var byTok = {};           // token -> [parked]
  var parkedN = 0;
  var stats = { rules: 0, parked: 0, restored: 0, parkMs: 0, slices: 0, ms: 0, scans: 0 };   // parkMs: setting aside (in slices); ms: watching
  var mo = null;

  function posFor(S, orig) { var p = 0; for (var i = 0; i < orig; i++) if (S.present[i]) p++; return p; }
  function restore(P) {
    if (P.done) return;
    P.done = true; parkedN--;
    var S = P.S;
    try {
      if (S.sheet.ownerNode && S.sheet.ownerNode.sheet === S.sheet) {
        S.sheet.insertRule(P.text, posFor(S, P.orig));
        S.present[P.orig] = true; stats.restored++;
      }
    } catch (e) {}
  }
  function wake(tok) {
    var list = byTok[tok]; if (!list) return;
    delete byTok[tok];
    list.sort(function (a, b) { return a.orig - b.orig; });
    for (var i = 0; i < list.length; i++) restore(list[i]);
    if (!parkedN && !parking) stop();
  }
  function checkEl(el) {
    if (el.id && byTok["#" + el.id]) wake("#" + el.id);
    var cl = el.classList;
    if (cl) for (var i = 0; i < cl.length; i++) if (byTok["." + cl[i]]) wake("." + cl[i]);
  }
  function checkTree(n) {
    if (n.nodeType !== 1) return;
    checkEl(n);
    if (!n.firstElementChild) return;
    var all = n.getElementsByTagName("*");
    for (var i = 0; i < all.length && parkedN; i++) checkEl(all[i]);
  }
  function onMut(ms) {
    var t0 = Date.now();
    for (var i = 0; i < ms.length && parkedN; i++) {
      var m = ms[i];
      if (m.type === "attributes") checkEl(m.target);
      else for (var j = 0; j < m.addedNodes.length; j++) checkTree(m.addedNodes[j]);
    }
    stats.scans++; stats.ms += Date.now() - t0;
  }
  function stop() { if (mo) { mo.disconnect(); mo = null; } }

  // Sliced: about 12k rules take ~370 ms in one go (desktop), so work through them in short idle slices, each sheet
  // from its last rule back (an index below the one just removed does not move). The watcher starts with the first
  // slice, so a module that opens mid-way gets its rules back at once.
  var queue = null, halted = false, parking = false;
  function sheetQueue() {
    var q = [], list = D.styleSheets;
    for (var i = 0; i < list.length; i++) {
      var sh = list[i];
      if (!sh.href || !sh.ownerNode || sh.ownerNode.nodeName !== "LINK") continue;
      var rules; try { rules = sh.cssRules; } catch (e) { continue; }
      if (rules && rules.length) q.push({ sheet: sh, present: null, j: rules.length - 1 });
    }
    return q;
  }
  function slice(deadline) {
    var t0 = Date.now(), budget = 8;
    while (queue.length && !halted) {
      var S = queue[0], sh = S.sheet, rules;
      try { rules = sh.cssRules; } catch (e) { queue.shift(); continue; }
      if (!S.present) { S.present = []; for (var n = 0; n < rules.length; n++) S.present.push(true); stats.rules += rules.length; sheets.push(S); }
      for (; S.j >= 0; S.j--) {
        if ((S.j & 15) === 0 && Date.now() - t0 >= budget) break;
        var cur = posFor(S, S.j), r = rules[cur];
        var t = r && ruleTokens(r); if (!t) continue;
        var any = false; for (var k in t) if (live(k)) { any = true; break; }
        if (any) continue;
        var P = { S: S, orig: S.j, text: r.cssText, toks: t, done: false };
        try { sh.deleteRule(cur); } catch (e) { continue; }
        S.present[S.j] = false; parkedN++; stats.parked++;
        for (var tk in t) (byTok[tk] = byTok[tk] || []).push(P);
      }
      if (S.j < 0) queue.shift();
      if (Date.now() - t0 >= budget) break;
    }
    var took = Date.now() - t0; stats.parkMs += took; stats.slices++; if (took > (stats.maxSlice || 0)) stats.maxSlice = took;
    if (queue.length && !halted) return idle(slice, 2000);
    parking = false;
    if (!parkedN) stop();
  }
  function park() {
    queue = sheetQueue(); parking = true;
    mo = new MutationObserver(onMut);
    mo.observe(D.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "id"] });
    slice();
  }
  function restoreAll() {
    halted = true; parking = false; stop();
    var all = [];
    for (var k in byTok) all = all.concat(byTok[k]);
    byTok = {};
    all.sort(function (a, b) { return a.orig - b.orig; });
    for (var i = 0; i < all.length; i++) restore(all[i]);
  }

  function idle(fn, ms) { if (G.requestIdleCallback) G.requestIdleCallback(fn, { timeout: ms }); else setTimeout(fn, 300); }
  function start() {
    if (!wanted() || !G.MutationObserver) return;
    // after fastup-blur's walk, so its overrides cover every rule, parked ones included
    var tries = 0;
    (function go() {
      var B = G.SMD_NOBLUR;
      if (B && B._wanted && B._wanted() && !(B.stats && B.stats.sheets) && tries++ < 20) return setTimeout(go, 500);
      idle(park, 4000);
    })();
  }
  G.SMD_FASTUP_CSS = { stats: stats, restoreAll: restoreAll, parked: function () { return parkedN; }, busy: function () { return parking; }, _tokenOf: tokenOf, _splitList: splitList, _wanted: wanted };
  if (D.readyState === "complete") setTimeout(start, 2500); else G.addEventListener("load", function () { setTimeout(start, 2500); });
})(window);
