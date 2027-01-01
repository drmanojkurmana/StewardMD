/* premium-motion.js — StewardMD premium transitions layer (window.SMD_PREMIUM).
 * Built 2026-12-26 from the owner's premium-transitions skill (reels + transitions.dev
 * decision rules), after a full audit of every module. The audit found most motion
 * already built (smd-motion, page-motion, dialog-motion, btn-motion, view-transitions,
 * smd-tab-glide, pull-refresh, smd-num, toast/dynamic-notify, skeletons). This file adds
 * ONLY the true gaps, inside that system, and adopts existing primitives where the
 * audit found values changing with no motion:
 *   1. Success tick: circle stroke-drawn first, then tick, 470ms total (save/verify).
 *   2. Accordion / card expand: grid-rows 0fr->1fr, ease-out 350ms, chevron scaleY.
 *      Auto-enhances <details> (never emergency/CodeBlue roots, never data-no-motion).
 *   3. Press coverage: tappable [data-act]/[data-w-act]/[data-icu-act] divs and link
 *      rows that the global CSS press rule misses dip 0.97 (0.98 crisp in emergency).
 *   4. Number adoption: calculator/dose/KardiQ/BugCompass results + ICU vitals get
 *      SMD_NUM clinical quiet swap; learning/ward counts get counter roll. NEWS2,
 *      live Kardia score, grid %, search counts deliberately excluded (safety/noise).
 *   5. Generic FLIP reorder primitive (lift 1.05, siblings shift 200ms) for
 *      [data-smd-reorder] lists; Home tools keep their own engine.
 *   6. Error shake for auth/settings form fields only (never clinical validation,
 *      never refusal/critical banners). Chip/row enter + shimmer-text utilities.
 * 7. Tab content fade 200ms (owner approved 2026-12-26, "yes if professional"):
 *    peer module tabs only (Antibiogram/CliniX/SurgX/Syndromes/PrepNucleus);
 *    indicator pill glides (smd-tab-glide), content cross-fades, no page slide.
 *    Bottom nav, Clinical Tools, Tokos, ICU/Ward keep existing slide/instant.
 * Owner rules honoured: no cross-fade pages (tab fade is the approved exception), no playful motion in clinical/emergency,
 * reduced-motion = instant, kill switch localStorage smd_premium_motion=0, transform/
 * opacity only, fail-safe instant completion, ES5, zero libraries.
 * Pure helpers exported on a seam for node tests. */
(function (G) {
  "use strict";

  /* ---------- pure helpers (test seam) ---------- */
  var SUCCESS_MS = 470, CIRCLE_MS = 300, TICK_MS = 270, EXPAND_MS = 320, SHIFT_MS = 200;
  function tickSegments(total) {
    total = total || SUCCESS_MS;
    var circle = Math.round(total * CIRCLE_MS / SUCCESS_MS);
    var tick = Math.round(total * TICK_MS / SUCCESS_MS);
    /* overlap: tick starts while circle is finishing — sequential felt stop-start */
    return { circle: circle, tick: tick, tickDelay: total - tick, total: total };
  }
  // Press scale by scene: emergency/CodeBlue crisp, large rows gentle, small controls signature.
  function pressScale(w, h, emergency) {
    if (emergency) return 0.98;
    if (w >= 280 || h >= 72) return 0.97;   // full-width card at 0.95 looks broken
    return 0.95;
  }
  function pressEligible(w, h) { return w >= 64 && h >= 28 && h <= 200; }
  // Which index a dragged row (centre y) belongs at among sibling centres.
  function reorderIndex(centres, y) {
    var i, n = 0;
    for (i = 0; i < centres.length; i++) if (y > centres[i]) n = i + 1;
    return n;
  }
  var NUM_CLINICAL = [".mc-score-num b", "#doseCalc .dc-big b", "#doseCalc .dc-val",
    "#doseCalc .dc-adj", ".dc-der b", ".kcalc-rval", ".bc-stat-pill.exp"];
  var NUM_COUNTER = [".atlas-score", ".cx-score-pct", ".w-chip b"];
  var NUM_NEVER = [".w-news2", "#krdScore", ".abg-cell", ".us-chip", ".tcl-timer", ".cbl-clock",
    "#icuRoot .icu-vc .vv", ".icu-v2-vv", ".icu-v2-mv-v"]; /* ICU vitals: instant, never blink */
  function numKindFor(matchesClinical, matchesCounter, matchesNever) {
    if (matchesNever) return null;
    if (matchesClinical) return "clinical";
    if (matchesCounter) return "counter";
    return null;
  }
  function shakeAllowed(inAuthOrSettings, inClinical, inEmergency) {
    return !!(inAuthOrSettings && !inClinical && !inEmergency);
  }
  var TAB_FADE_MS = 200;
  /* Peer tab bars whose content cross-fades 200ms while only the pill moves. */
  var TAB_FADE_BARS = [".abg-tabs", ".cx-tabs", ".sgx-secnav", ".sbref-tabs", ".pn-tabs"];
  /* Kept on existing slide/instant: hierarchy, owner-denied glide, clinical workflow. */
  var TAB_KEEP_SLIDE = [".rnav-tabbar", ".v3-tabbar", ".rnav-htabs", ".tok-root .ln-tabs",
    ".tok-seg", "#icuRoot [class*=tabs]", "#smdWard [class*=tabs]"];
  function tabFadeAllowed(matchesFade, matchesKeep, emergency, alreadyCurrent) {
    return !!(matchesFade && !matchesKeep && !emergency && !alreadyCurrent);
  }
  function tabFadeKeyframes() {
    return [{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0px)" }];
  }
  var seam = { tickSegments: tickSegments, pressScale: pressScale, pressEligible: pressEligible,
    reorderIndex: reorderIndex, numKindFor: numKindFor, shakeAllowed: shakeAllowed,
    SUCCESS_MS: SUCCESS_MS, EXPAND_MS: EXPAND_MS, SHIFT_MS: SHIFT_MS,
    NUM_CLINICAL: NUM_CLINICAL, NUM_COUNTER: NUM_COUNTER, NUM_NEVER: NUM_NEVER,
    TAB_FADE_MS: TAB_FADE_MS, TAB_FADE_BARS: TAB_FADE_BARS, TAB_KEEP_SLIDE: TAB_KEEP_SLIDE,
    tabFadeAllowed: tabFadeAllowed, tabFadeKeyframes: tabFadeKeyframes };
  if (typeof module !== "undefined" && module.exports) module.exports = seam;
  if (typeof window === "undefined" || typeof document === "undefined") return;
  G.SMD_PREMIUM_SEAM = seam;

  var D = G.document;
  function off() {
    try { if (G.localStorage && G.localStorage.getItem("smd_premium_motion") === "0") return true; } catch (e) {}
    try { if (G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches) return true; } catch (e2) {}
    return false;
  }
  function inEmergency(el) {
    return !!(el && el.closest && el.closest("#cblRoot,.tcl-em,.tcl-sos,.tcl-card,.icu-alert.crit,#wsq-alert,[data-no-motion]"));
  }

  /* ---------- CSS: token aliases + utilities (additive, no overrides) ---------- */
  function injectCss() {
    if (!D.head || D.getElementById("smdPremiumCss")) return;
    var s = D.createElement("style"); s.id = "smdPremiumCss";
    s.textContent = [
      ":root{--smd-dur-micro:80ms;--smd-dur-quick:150ms;--smd-dur-shift:200ms;--smd-dur-fast:250ms;",
      "--smd-dur-medium:350ms;--smd-dur-slow:400ms;--smd-dur-shared:420ms;--smd-dur-success:470ms;",
      "--smd-dur-emphasis:500ms;--smd-dur-stagger-row:28ms;--smd-dur-stagger-card:40ms;",
      "--smd-ease-smooth:cubic-bezier(.22,1,.36,1);--smd-ease-shared:cubic-bezier(.32,.72,0,1);",
      "--smd-scale-press:.95;--smd-scale-drag:1.05;--smd-scale-modal:.96;--smd-scale-dropdown:.97;--smd-scale-sheet-bg:.92}",
      /* press coverage for tappables the global rule misses; JS adds the class on pointerdown */
      ".smd-p-press{transition:transform 180ms cubic-bezier(.23,1,.32,1)}",
      ".smd-p-pressing{transform:scale(.97);transition-duration:70ms}",
      ".smd-p-pressing-crisp{transform:scale(.98);transition-duration:60ms}",
      /* accordion */
      ".smd-acc-wrap{display:grid;grid-template-rows:0fr}",
      ".smd-acc-wrap.smd-acc-open{grid-template-rows:1fr}",
      ".smd-acc-inner{overflow:hidden;min-height:0}",
      "details.smd-acc>summary{list-style:none;cursor:pointer}",
      "details.smd-acc>summary::-webkit-details-marker{display:none}",
      /* chip / row enter (API + opt-in classes) */
      "@keyframes smdChipIn{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:none}}",
      ".smd-chip-in{animation:smdChipIn 180ms cubic-bezier(.23,1,.32,1) both;transform-origin:center}",
      ".smd-chip-out{transition:opacity 140ms cubic-bezier(.23,1,.32,1),transform 140ms cubic-bezier(.23,1,.32,1);opacity:0;transform:scale(.97)}",
      ".smd-row-out{transition:opacity 140ms cubic-bezier(.23,1,.32,1),transform 140ms cubic-bezier(.23,1,.32,1);opacity:0;transform:translateY(-4px)}",
      "@keyframes smdRowIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}",
      ".smd-row-in{animation:smdRowIn 220ms cubic-bezier(.23,1,.32,1) both;transform-origin:top}",
      /* MaiK thinking shimmer text (linear, AI surface only) */
      "@keyframes smdShimmer{0%,100%{opacity:.55}50%{opacity:1}}",
      ".smd-shimmer-text{animation:smdShimmer 1.4s ease-in-out infinite}",
      /* error shake: 80ms segments, form fields only (JS-gated) */
      "@keyframes smdShake{0%,100%{transform:none}20%{transform:translateX(-8px)}40%{transform:translateX(8px)}60%{transform:translateX(-5px)}80%{transform:translateX(3px)}}",
      ".smd-shaking{animation:smdShake 360ms linear}",
      /* pull-refresh scrollers: stop the page behind from rubber-banding */
      "#smdWard .w-canvas,.icu-v2-scroll,.icu-scroll{overscroll-behavior-y:contain}",
      /* reorder lift */
      ".smd-reorder-lift{transform:scale(1.05);box-shadow:0 12px 32px rgba(0,0,0,.22);position:relative;z-index:5;transition:box-shadow 150ms cubic-bezier(.23,1,.32,1)}",
      "[data-smd-reorder] [data-smd-drag-handle]{touch-action:none}",
      "@media (prefers-reduced-motion: reduce){.smd-p-pressing,.smd-p-pressing-crisp{transform:none}",
      ".smd-chip-in,.smd-row-in,.smd-shaking{animation:none}.smd-shimmer-text{animation:none;color:inherit;background:none}}"
    ].join("");
    D.head.appendChild(s);
  }

  /* ---------- 1. success tick: circle first, then tick, 470ms ---------- */
  function successTick(el, opts) {
    if (!el) return null;
    var o = opts || {}, size = o.size || 44, color = o.color || "currentColor";
    var NS = "http://www.w3.org/2000/svg";
    var svg = D.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", size); svg.setAttribute("height", size);
    svg.setAttribute("fill", "none"); svg.setAttribute("stroke", color);
    svg.setAttribute("stroke-width", "2"); svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true");
    svg.className.baseVal = "smd-success-tick";
    var circle = D.createElementNS(NS, "circle");
    circle.setAttribute("cx", "12"); circle.setAttribute("cy", "12"); circle.setAttribute("r", "9");
    var tick = D.createElementNS(NS, "path");
    tick.setAttribute("d", "m8.5 12.5 2.5 2.5 4.5-5");
    svg.appendChild(circle); svg.appendChild(tick);
    if (o.replace) { while (el.firstChild) el.removeChild(el.firstChild); }
    el.appendChild(svg);
    if (off() || !svg.animate) return svg;   // instant, complete tick
    var seg = tickSegments(o.duration || SUCCESS_MS);
    [ [circle, seg.circle, 0], [tick, seg.tick, seg.tickDelay] ].forEach(function (pair) {
      var path = pair[0], len = 0;
      try { len = path.getTotalLength(); } catch (e) {}
      if (!len) return;
      path.style.strokeDasharray = String(len);
      path.style.strokeDashoffset = String(len);
      var a = path.animate(
        [ { strokeDashoffset: String(len) }, { strokeDashoffset: "0" } ],
        { duration: pair[1], delay: pair[2], easing: "cubic-bezier(.22,1,.36,1)", fill: "both" });
      var done = function () { path.style.strokeDasharray = ""; path.style.strokeDashoffset = ""; };
      if (a) { a.onfinish = done; setTimeout(done, pair[1] + pair[2] + 120); }
    });
    return svg;
  }
  /* Width-locked button: label -> tick -> label back. Never in emergency roots. */
  function buttonSuccess(btn, opts) {
    if (!btn || inEmergency(btn)) return false;
    var o = opts || {}, w = btn.offsetWidth;
    if (w) btn.style.minWidth = w + "px";
    var old = btn.innerHTML;
    successTick(btn, { size: o.size || 22, color: o.color, replace: true });
    btn.setAttribute("aria-label", o.label || "Done");
    setTimeout(function () {
      btn.innerHTML = old; btn.style.minWidth = ""; btn.removeAttribute("aria-label");
    }, o.hold || 1400);
    return true;
  }

  /* ---------- 2. accordion: details expand ease-out 350ms ---------- */
  function wrapDetails(det) {
    if (det.__smdAcc) return det.__smdAcc;
    var summary = null, i, kids = [];
    for (i = 0; i < det.childNodes.length; i++) {
      var n = det.childNodes[i];
      if (n.nodeType === 1 && n.tagName === "SUMMARY" && !summary) summary = n;
      else kids.push(n);
    }
    if (!summary || !kids.length) return null;
    var wrap = D.createElement("div"); wrap.className = "smd-acc-wrap";
    var inner = D.createElement("div"); inner.className = "smd-acc-inner";
    kids.forEach(function (k) { inner.appendChild(k); });
    wrap.appendChild(inner); det.appendChild(wrap);
    det.className += (det.className ? " " : "") + "smd-acc";
    det.__smdAcc = { wrap: wrap, inner: inner, summary: summary };
    return det.__smdAcc;
  }
  function accordionClick(e) {
    var summary = e.target && e.target.closest ? e.target.closest("summary") : null;
    if (!summary) return;
    var det = summary.parentElement;
    if (!det || det.tagName !== "DETAILS" || off() || inEmergency(det)) return;
    if (det.hasAttribute("data-no-motion")) return;
    var acc = wrapDetails(det);
    if (!acc || !acc.wrap.animate) return;          // fail-safe: native toggle
    e.preventDefault();
    if (acc.wrap.getAnimations) acc.wrap.getAnimations().forEach(function (a) { a.cancel(); });
    var opening = !det.open;
    var finish = function () { det.__smdAccBusy = false; };
    if (opening) {
      det.open = true;
      acc.wrap.classList.add("smd-acc-open");
      var a = acc.wrap.animate(
        [ { gridTemplateRows: "0fr", opacity: 0 }, { gridTemplateRows: "1fr", opacity: 1 } ],
        { duration: EXPAND_MS, easing: "ease-out", fill: "both" });
      if (a) a.onfinish = finish; setTimeout(finish, EXPAND_MS + 80);
    } else {
      var b = acc.wrap.animate(
        [ { gridTemplateRows: "1fr", opacity: 1 }, { gridTemplateRows: "0fr", opacity: 0 } ],
        { duration: 240, easing: "cubic-bezier(.32,.72,0,1)", fill: "both" });
      var close = function () {
        acc.wrap.classList.remove("smd-acc-open"); det.open = false; finish();
      };
      if (b) b.onfinish = close; setTimeout(function () { if (det.open) close(); }, 320);
    }
  }

  /* ---------- 3. press coverage for tappables the CSS rule misses ---------- */
  var PRESS_SEL = "[data-act],[data-w-act],[data-icu-act],[data-maik-send]";
  function pressDown(e) {
    if (off() || !e.target || !e.target.closest) return;
    var el = e.target.closest(PRESS_SEL);
    if (!el || el.closest("button,[role=button],input,select,textarea,label,summary")) return;
    if (el.hasAttribute("data-nopress") || el.hasAttribute("data-no-motion")) return;
    var r; try { r = el.getBoundingClientRect(); } catch (err) { return; }
    if (!pressEligible(r.width, r.height)) return;
    var crisp = inEmergency(el);
    el.classList.add("smd-p-press", crisp ? "smd-p-pressing-crisp" : "smd-p-pressing");
    if (!crisp) el.style.transform = "scale(" + pressScale(r.width, r.height, false) + ")";
    var clear = function () {
      el.style.transform = "";
      el.classList.remove("smd-p-pressing", "smd-p-pressing-crisp");
      setTimeout(function () { el.classList.remove("smd-p-press"); }, 200); /* don't leave transition class competing forever */
      D.removeEventListener("pointerup", clear, true);
      D.removeEventListener("pointercancel", clear, true);
    };
    D.addEventListener("pointerup", clear, true);
    D.addEventListener("pointercancel", clear, true);
    setTimeout(clear, 600);
  }

  /* ---------- 4. number adoption via SMD_NUM ---------- */
  var NUM_SEL = NUM_CLINICAL.concat(NUM_COUNTER).join(",");
  var lastNum = typeof WeakMap !== "undefined" ? new WeakMap() : null;
  function numKindOfEl(el) {
    var never = NUM_NEVER.some(function (s) { return el.closest && el.closest(s); });
    var clin = NUM_CLINICAL.some(function (s) { return el.matches && el.matches(s); });
    var count = NUM_COUNTER.some(function (s) { return el.matches && el.matches(s); });
    return numKindFor(clin, count, never);
  }
  function adoptNumber(el) {
    if (!el || !G.SMD_NUM || !lastNum) return;
    var kind = numKindOfEl(el);
    if (!kind) return;
    var vis = el.querySelector ? el.querySelector(":scope > .smd-num-vis") : null;
    var text = (vis ? vis.textContent : el.textContent || "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 24) return;
    var prev = lastNum.get(el);
    if (prev === text) return;
    lastNum.set(el, text);
    if (prev == null || off()) return;              // first sight: instant, no fake roll
    try {
      G.SMD_NUM.set(el, prev, { kind: kind });      // prime with old value (instant)
      G.SMD_NUM.set(el, text, { kind: kind });      // then quiet-swap / roll to new
    } catch (e) {}
  }
  function scanNumbers(root) {
    if (!root || !root.querySelectorAll) return;
    var found = root.querySelectorAll(NUM_SEL), i;
    for (i = 0; i < found.length; i++) adoptNumber(found[i]);
    if (root.nodeType === 1 && root.matches && root.matches(NUM_SEL)) adoptNumber(root);
  }

  /* ---------- 5. generic FLIP reorder primitive ---------- */
  function reorder(listEl, opts) {
    if (!listEl || listEl.__smdReorder) return false;
    listEl.__smdReorder = true;
    var o = opts || {};
    listEl.addEventListener("pointerdown", function (e) {
      var handle = e.target.closest ? e.target.closest("[data-smd-drag-handle]") : null;
      if (!handle || off()) return;
      var item = handle.closest("[data-smd-reorder-item]") || handle.parentElement;
      if (!item || item.parentElement !== listEl) return;
      e.preventDefault();
      var items = Array.prototype.slice.call(listEl.children);
      var startY = e.clientY, from = items.indexOf(item);
      /* Cache geometry once: per-move getBoundingClientRect on every sibling
         (including in-flight transforms) caused layout thrash + index flicker. */
      var rects = items.map(function (x) { return x.getBoundingClientRect(); });
      var centres = items.filter(function (x) { return x !== item; })
        .map(function (x) { var r = rects[items.indexOf(x)]; return r.top + r.height / 2; });
      var slotH = rects[from].height, lastDy = 0, rafId = 0, lastTo = from;
      items.forEach(function (x) { if (x !== item) x.style.transition = "transform " + SHIFT_MS + "ms cubic-bezier(.22,1,.36,1)"; });
      item.classList.add("smd-reorder-lift");
      var paint = function () {
        rafId = 0;
        item.style.transform = "translateY(" + lastDy + "px) scale(1.05)";
        var to = reorderIndex(centres, startY + lastDy);
        if (to === lastTo) return;
        lastTo = to; item.__smdTo = to;
        items.forEach(function (x, idx) {
          if (x === item) return;
          var shift = 0;
          if (from < to && idx > from && idx <= to) shift = -slotH;
          if (from > to && idx < from && idx >= to) shift = slotH;
          x.style.transform = shift ? "translateY(" + shift + "px)" : "";
        });
      };
      var move = function (ev) {
        lastDy = ev.clientY - startY;
        if (!rafId) rafId = requestAnimationFrame(paint);
      };
      var up = function () {
        D.removeEventListener("pointermove", move, true);
        D.removeEventListener("pointerup", up, true);
        D.removeEventListener("pointercancel", up, true);
        if (rafId) cancelAnimationFrame(rafId);
        var to = item.__smdTo == null ? from : item.__smdTo;
        /* Settle into the slot (180ms) instead of instant snap on drop. */
        var targetDy = (to - from) * slotH;
        var settle = item.animate ? item.animate(
          [{ transform: "translateY(" + lastDy + "px) scale(1.05)" },
           { transform: "translateY(" + targetDy + "px) scale(1)" }],
          { duration: 180, easing: "cubic-bezier(.22,1,.36,1)", fill: "forwards" }) : null;
        var finish = function () {
          items.forEach(function (x) { x.style.transform = ""; x.style.transition = ""; });
          item.style.transform = "";
          item.classList.remove("smd-reorder-lift");
          var ref = listEl.children[to > from ? to + 1 : to] || null;
          if (ref !== item) listEl.insertBefore(item, ref);
          if (typeof o.onReorder === "function") o.onReorder(from, to, item);
          listEl.dispatchEvent(new CustomEvent("smd:reorder", { bubbles: true, detail: { from: from, to: to } }));
        };
        if (settle) { settle.onfinish = finish; setTimeout(finish, 260); } else finish();
      };
      D.addEventListener("pointermove", move, true);
      D.addEventListener("pointerup", up, true);
      D.addEventListener("pointercancel", up, true);
    });
    return true;
  }

  /* ---------- 6. error shake (auth/settings fields only) ---------- */
  function maybeShake(el) {
    if (!el || off() || el.tagName !== "INPUT") return;
    var auth = !!(el.closest && el.closest(".smdea,#accountGate,[data-settings-ui],.sbr-set-ov,#smdClinic .pc-f"));
    var clinical = !!(el.closest && el.closest("#doseCalc,.mc-calc,#icuRoot,#smdWard,.cx-root,.sgx-root"));
    if (!shakeAllowed(auth, clinical, inEmergency(el))) return;
    el.classList.remove("smd-shaking"); void el.offsetWidth; el.classList.add("smd-shaking");
    setTimeout(function () { el.classList.remove("smd-shaking"); }, 400);
  }


  /* ---------- 7. tab content fade 200ms (owner approved 2026-12-26) ---------- */
  var pendingTabFade = null;
  function tabFadeOff() {
    try { if (G.localStorage && G.localStorage.getItem("smd_tab_fade") === "0") return true; } catch (e) {}
    return off();
  }
  function isCurrentTab(el) {
    var c = " " + (el.className || "") + " ";
    return el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-current") === "page" ||
      / (on|act|active|sel|selected|cur|current|is-on|is-active) /.test(c);
  }
  /* page-motion asks this before pushing a swapped screen: a pending tab fade
     means "peer tab switch" — no page slide, premium fades content instead. */
  function tabFadeActive() {
    return !!(pendingTabFade && Date.now() - pendingTabFade.at < 900);
  }
  function fadeContent(el) {
    if (!el || !el.animate || tabFadeOff()) return false;
    try {
      el.getAnimations && el.getAnimations().forEach(function (a) { if (a.id === "smd-tab-fade") a.cancel(); });
      var a = el.animate(tabFadeKeyframes(),
        { duration: TAB_FADE_MS, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" });
      if (a) a.id = "smd-tab-fade";
      return true;
    } catch (e) { return false; }
  }
  /* Content region = largest visible block below the (re-rendered) tab bar that
     does not contain the bar itself. Tabs/indicator stay solid; only content fades. */
  function tabContentOf(barSel) {
    var bars = D.querySelectorAll(barSel), bar = null, i;
    for (i = 0; i < bars.length; i++) if (bars[i].offsetParent || bars[i].getClientRects().length) { bar = bars[i]; break; }
    if (!bar) return null;
    var br = bar.getBoundingClientRect(), best = null, bestArea = 0, anc = bar.parentElement, depth = 0;
    while (anc && depth < 5 && anc !== D.body) {
      var kids = anc.querySelectorAll(":scope > *"), j;
      for (j = 0; j < kids.length; j++) {
        var el = kids[j];
        if (el === bar || el.contains(bar) || el.closest("[data-no-motion]")) continue;
        var r = el.getBoundingClientRect();
        if (r.top < br.bottom - 6 || r.width < G.innerWidth * 0.5 || r.height < 80) continue;
        var area = r.width * Math.min(r.height, G.innerHeight);
        if (area > bestArea) { bestArea = area; best = el; }
      }
      if (best) break;
      anc = anc.parentElement; depth++;
    }
    return best;
  }
  function tabFadeClick(e) {
    if (tabFadeOff() || !e.target || !e.target.closest) return;
    var bar = e.target.closest(TAB_FADE_BARS.join(","));
    if (!bar) return;
    var tab = e.target.closest("button,a,[role=tab]");
    if (!tab || !bar.contains(tab)) return;
    var keep = TAB_KEEP_SLIDE.some(function (s) { return bar.closest(s) || bar.matches(s); });
    if (!tabFadeAllowed(true, keep, inEmergency(bar), isCurrentTab(tab))) return;
    var sel = TAB_FADE_BARS.filter(function (s) { return bar.matches(s); })[0];
    pendingTabFade = { at: Date.now(), sel: sel };
    /* Fade in the MutationObserver microtask — after the module renders but
       BEFORE paint. Double-rAF let new content paint at full opacity, then
       jump to 0 and fade: a visible flicker on every tab switch. */
    var doneFade = false;
    var mo = typeof MutationObserver !== "undefined" ? new MutationObserver(function () {
      if (doneFade) return; doneFade = true; mo.disconnect();
      if (!pendingTabFade || pendingTabFade.sel !== sel) return;
      pendingTabFade = null;
      fadeContent(tabContentOf(sel));
    }) : null;
    if (mo && D.body) mo.observe(D.body, { childList: true, subtree: true });
    requestAnimationFrame(function () {
      if (doneFade) return; doneFade = true; if (mo) mo.disconnect();
      if (!pendingTabFade || pendingTabFade.sel !== sel) return;
      pendingTabFade = null;
      fadeContent(tabContentOf(sel));
    });
    setTimeout(function () { if (pendingTabFade && pendingTabFade.sel === sel) pendingTabFade = null; }, 950);
  }

  /* ---------- observers: numbers, shake, reorder lists, ICU pull-refresh ---------- */
  /* Scan synchronously in the MutationObserver microtask (before paint): the old
     160ms debounce let the NEW value paint, then snapped back to old and rolled —
     the single biggest non-premium flash in the app. */
  function queueScan(root) { scanNumbers(root || D.body); drawSuccessIcons(); }
  /* Dynamic-notify success icon: stroke-draw circle then tick (470ms) once. */
  function drawSuccessIcons() {
    if (off() || !D.querySelectorAll) return;
    var svgs = D.querySelectorAll('svg[data-smd-success-draw="1"]'), i;
    for (i = 0; i < svgs.length; i++) {
      var svg = svgs[i];
      svg.setAttribute("data-smd-success-draw", "done");
      var parts = svg.querySelectorAll("circle,path"), seg = tickSegments(SUCCESS_MS);
      Array.prototype.forEach.call(parts, function (path, idx) {
        var len = 0; try { len = path.getTotalLength(); } catch (e) {}
        if (!len || !path.animate) return;
        path.style.strokeDasharray = String(len);
        path.style.strokeDashoffset = String(len);
        var dur = idx === 0 ? seg.circle : seg.tick, delay = idx === 0 ? 0 : seg.tickDelay;
        var a = path.animate([{ strokeDashoffset: String(len) }, { strokeDashoffset: "0" }],
          { duration: dur, delay: delay, easing: "cubic-bezier(.22,1,.36,1)", fill: "both" });
        var done = function () { path.style.strokeDasharray = ""; path.style.strokeDashoffset = ""; };
        if (a) a.onfinish = done; setTimeout(done, dur + delay + 120);
      });
    }
  }
  function observe() {
    if (typeof MutationObserver === "undefined" || !D.body) return;
    var mo = new MutationObserver(function (records) {
      var needScan = false, i, r;
      for (i = 0; i < records.length; i++) {
        r = records[i];
        if (r.type === "attributes" && r.attributeName === "aria-invalid" &&
            r.target.getAttribute("aria-invalid") === "true") maybeShake(r.target);
        if (r.type === "childList" || r.type === "characterData") needScan = true;
      }
      if (needScan) { var seen = []; for (i = 0; i < records.length; i++) {
        var tg = records[i].target;
        var host = tg.nodeType === 1 ? tg : tg.parentElement;
        if (host && seen.indexOf(host) < 0) { seen.push(host); queueScan(host); } } }
    });
    mo.observe(D.body, { childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ["aria-invalid"] });
    /* ICU board: register pull-refresh (calm engine spinner; module listens for event) */
    var tries = 0;
    (function armIcu() {
      var sc = D.querySelector(".icu-v2-scroll,.icu-scroll");
      if (sc && G.SMD_pullRefresh) {
        G.SMD_pullRefresh.register(sc, function () {
          var btn = D.querySelector('[data-icu-act*="refresh" i],[title^="Refresh" i]');
          if (btn) btn.click();
          sc.dispatchEvent(new CustomEvent("smd:pull-refresh", { bubbles: true }));
        });
        return;
      }
      if (++tries < 40) setTimeout(armIcu, 1500);
    })();
    var lists = D.querySelectorAll("[data-smd-reorder]"), j;
    for (j = 0; j < lists.length; j++) reorder(lists[j]);
  }

  function staggerIn(listEl, opts) {
    if (!listEl || off()) return;
    var o = opts || {}, step = o.step || 24, cap = o.cap || 8;
    var kids = listEl.children, i;
    for (i = 0; i < kids.length && i < cap; i++) (function (kid, idx) {
      kid.classList.add("smd-row-in");
      kid.style.animationDelay = (idx * step) + "ms";
      kid.addEventListener("animationend", function h() {
        kid.removeEventListener("animationend", h);
        kid.classList.remove("smd-row-in"); kid.style.animationDelay = "";
      });
    })(kids[i], i);
  }

  function exitEl(el, kind, cb) {
    if (!el) { if (cb) cb(); return; }
    if (off()) { if (cb) cb(); return; }
    el.classList.add(kind === "row" ? "smd-row-out" : "smd-chip-out");
    setTimeout(function () { if (cb) cb(); }, 150);
  }
  G.SMD_PREMIUM = { successTick: successTick, buttonSuccess: buttonSuccess, exit: exitEl,
    reorder: reorder, staggerIn: staggerIn, shake: maybeShake, off: off,
    tabFadeActive: tabFadeActive, TAB_FADE_MS: TAB_FADE_MS,
    SUCCESS_MS: SUCCESS_MS, EXPAND_MS: EXPAND_MS };

  function boot() {
    injectCss();
    D.addEventListener("click", accordionClick, true);
    D.addEventListener("pointerdown", pressDown, true);
    D.addEventListener("click", tabFadeClick, true);
    observe();
    queueScan();
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : this);
