/* StewardMD - prep-lqh.js: the melting header on PrepNucleus home (window.PREP_LQH), on the engine in liquid-header.js.
 *
 * Owner, 2026-12-16: "I want you to add this effect to existing screens without changing them". So nothing is added
 * to the screen and nothing in it is restyled: the bar (logo, "PrepNucleus", the exam, search and close), the live
 * background and the progress ring with its words stay exactly as they are. Only the scroll behaviour is new:
 *   - the top section (#pnPlanTop: the ring and its words) holds its place while the content under it (Question of
 *     the day, Today's plan, ...) scrolls up over it;
 *   - as it scrolls up, the ring sinks and shrinks while its line, number and words fade (the words one after another);
 *     then the ring's own frosted disc MELTS into clear liquid: it sags, a belly slides down, the neck tears, drops
 *     run off, and what reaches the rising content's top edge spreads along it as a rippling bead and thins away
 *     (an SVG goo drawn as glass: the disc's colour at low strength, a thin rim and a wet highlight);
 *   - in the same stretch the bar's title slides down into the row of its buttons, the exam line fades, the nucleus
 *     mark turns, and the search and close icons tilt and settle: the same nodes, so the bar ends up a one-row pinned
 *     bar with search and close where they were;
 *   - scrolling back re-forms the disc from the drops and the bar opens again. A release mid-way springs to an end.
 * Owner, later the same day: "More things can move ... more liquidy, more transparent liquid". At rest the screen is
 * still exactly as it was; only the motion is richer.
 *
 * prep.js renderHome() calls mounted(root) after every paint (idempotent). Off when liquid-header.js is missing or its
 * kill switch is set (localStorage smd_liquid_header = "0"): home then behaves exactly as before. */
(function (G) {
  "use strict";
  var DISC = 50 / 60;                          // the ring's disc: r 50 in its 120 viewBox (prep-plan.js heroHtml)

  function seg(u, a, b) { var t = (u - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  // How each existing node moves (owner, 2026-12-16: "more things can move ... more liquidy"). Pure: progress in,
  // { x, y, s, r (deg), o } out. u = the melt (the content covering the top section), e = the bar's eased collapse.
  // Nothing grows or changes colour; every node ends where it started when the scroll comes back.
  var MOVES = {
    ring: function (u, tx) { var t = seg(u, 0, 0.42); return { y: 10 * t, s: 1 - 0.14 * t, o: tx.o }; },     // sinks into its own liquid
    num: function (u, tx) { var t = seg(u, 0, 0.34); return { y: 16 * t, s: 1 - 0.22 * t, o: tx.o }; },
    word: function (i) { return function (u) { var t = seg(u, 0.02 + 0.06 * i, 0.26 + 0.06 * i); return { x: 14 * t, y: -(10 + 4 * i) * t, o: 1 - t }; }; },
    wm: function (u) { var t = seg(u, 0, 0.4); return { y: -14 * t, o: 1 - t }; },
    logo: function (e) { return { r: 300 * e }; },                                                    // the nucleus mark turns
    icon: function (turn) { return function (e) { return { s: 1 - 0.1 * e, r: turn * e }; }; }       // search tilts, the X turns
  };
  // The bar's compact place for its title: its middle on the middle of the buttons' row. Pure: boxes in, offset out.
  function titleShift(h1, btn) {
    if (!h1 || !btn) return 0;
    return Math.round((btn.y + btn.h / 2) - (h1.y + h1.h / 2));
  }
  var seam = { titleShift: titleShift, DISC: DISC, MOVES: MOVES };
  if (typeof module !== "undefined" && module.exports) module.exports = seam;
  if (typeof window === "undefined") return;

  var ctl = null, mo = null, moTarget = null, ro = null, again = 0;
  function on() { return !!(G.SMD_LIQUID && G.SMD_LIQUID.on()); }
  function box(el, stop) { var y = 0, h = el.offsetHeight; while (el && el !== stop) { y += el.offsetTop; el = el.offsetParent; } return { y: y, h: h }; }

  // The goo host covers the whole top section, under its content: the disc melts at the ring and its liquid can run
  // along the edge of the content that rises over it.
  function gooHost(hero) {
    var g = hero.querySelector(":scope > .lqh-goo");
    if (!g) { g = G.document.createElement("span"); g.className = "lqh-goo"; g.setAttribute("aria-hidden", "true"); g.__pnKeep = true; hero.insertBefore(g, hero.firstChild); }
    return g;
  }

  // The content that melts as it reaches the bar (owner 2026-12-16: "every above should turn liquid as we swipe up"):
  // Question of the day, then each block of Today's plan (its heading lines, the plan card, its foot line), then
  // anything else on home. A block with its own background melts into liquid; a text line fades.
  function meltItems(sc, hero) {
    var out = [];
    Array.prototype.forEach.call(sc.children, function (c) {
      if (c === hero || c.__pnKeep || c.hidden) return;
      if (c.id === "pnPlanList") Array.prototype.forEach.call(c.children, function (k) {
        if (k.classList.contains("pl-plan")) Array.prototype.forEach.call(k.children, function (x) { out.push(x); });
        else out.push(k);
      });
      else out.push(c);
    });
    return out;
  }
  var sheetHost = null;
  function sheetGoo() {
    if (!sheetHost) { sheetHost = G.document.createElement("span"); sheetHost.className = "lqh-sheet-goo"; sheetHost.setAttribute("aria-hidden", "true"); sheetHost.__pnKeep = true; }
    return sheetHost;
  }
  var smo = null, smoTarget = null, smoT = 0;

  function mounted(root) {
    if (!root || !on()) return;
    var sc = root.querySelector(":scope > .pn-body.pn-home"), barEl = root.querySelector(":scope > .pn-bar");
    var hero = sc && sc.querySelector(":scope > #pnPlanTop"), ring = hero && hero.querySelector(".pl-orb .pl-ring");
    if (!sc || !barEl || !hero || !ring) { if (ctl) { ctl.destroy(); ctl = null; } return; }
    var sheet = hero.nextElementSibling;
    if (!sheet) return;
    hero.classList.add("lqh-hero");
    var goo = gooHost(hero);
    var h1 = barEl.querySelector(".pn-t h1"), sub = barEl.querySelector(".pn-t p"), btn = Array.prototype.filter.call(barEl.querySelectorAll(":scope > .pn-ib"), function (b) { return b.offsetHeight > 0; })[0];
    var same = ctl && ctl.sc === sc && ctl.bar === barEl && ctl.hero === hero && ctl.ring === ring && ctl.sheet === sheet && sc.isConnected;
    if (same) ctl.measure();
    else {
      if (ctl) ctl.destroy();
      var shift = function () { return titleShift(h1 && box(h1, barEl), btn && box(btn, barEl)); };
      var fades = [{ el: ring.querySelector(":scope > svg"), move: MOVES.ring, base: "rotate(-90deg)" },   // its own rotate stays
        { el: ring.querySelector(".pl-num"), move: MOVES.num }, { el: hero.querySelector(".pl-wm"), move: MOVES.wm }];
      Array.prototype.forEach.call(hero.querySelectorAll(".pl-orb .pl-hs > *"), function (w, i) { fades.push({ el: w, move: MOVES.word(i) }); });
      var morphs = [
        { el: h1, origin: "0 50%", to: function () { return { y: shift(), s: 0.94 }; } },
        { el: sub, origin: "0 0", to: function () { return { y: shift() - 6, o: 0 }; } }];
      Array.prototype.forEach.call(barEl.querySelectorAll(".pn-t h1 .pn-bar-logo"), function (l) { morphs.push({ el: l, origin: "50% 50%", at: MOVES.logo }); });
      Array.prototype.forEach.call(barEl.querySelectorAll(":scope > .pn-ib > svg"), function (ic) {
        var turn = ic.parentNode.getAttribute("data-act") === "find" ? -14 : 90;
        morphs.push({ el: ic, origin: "50% 50%", at: MOVES.icon(turn) });
      });
      ctl = G.SMD_LIQUID.attach({ scroller: sc, bar: barEl, hero: hero, sheet: sheet, goo: goo, disc: { r: DISC, el: ring }, glass: true, film: true,
        sheetMin: false, heroIn: fades, morphs: morphs,
        cards: { host: sheetGoo(), items: function () { return meltItems(sc, hero); } } });
      if (!ctl) return;
      ctl.sc = sc; ctl.bar = barEl; ctl.hero = hero; ctl.ring = ring; ctl.sheet = sheet;
      // A screen still sliding in, fonts landing late, or Question of the day arriving move things: measure again.
      clearTimeout(again);
      again = setTimeout(function () { if (ctl && ctl.sc === sc && sc.isConnected) ctl.measure(); }, 420);
      try { if (G.document.fonts && G.document.fonts.ready) G.document.fonts.ready.then(function () { if (ctl && ctl.sc === sc && sc.isConnected) ctl.measure(); }); } catch (e) {}
      if (ro) ro.disconnect();
      if (G.ResizeObserver) { ro = new ResizeObserver(function () { if (ctl && ctl.sc === sc && sc.isConnected) ctl.measure(); else if (ro) { ro.disconnect(); ro = null; } }); ro.observe(hero); ro.observe(sheet); var pl = sc.querySelector(":scope > #pnPlanList"); if (pl) ro.observe(pl); }
    }
    // Today's plan and Question of the day are redrawn after the first paint (lessons read, the question picked):
    // measure the melting blocks again when the content changes.
    if (sc !== smoTarget && G.MutationObserver) {
      if (smo) smo.disconnect();
      smoTarget = sc;
      smo = new MutationObserver(function () {
        if (!sc.isConnected) { smo.disconnect(); smo = null; smoTarget = null; return; }
        clearTimeout(smoT);
        smoT = setTimeout(function () { if (ctl && ctl.sc === sc && sc.isConnected) ctl.measure(); }, 60);
      });
      smo.observe(sc, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    }
    // prep-plan.js redraws the top section once the lessons are read (new ring, new words): wire the new nodes.
    if (hero !== moTarget && G.MutationObserver) {
      if (mo) mo.disconnect();
      moTarget = hero;
      mo = new MutationObserver(function () { if (hero.isConnected) { if (!ctl || !ctl.ring || !ctl.ring.isConnected || !hero.querySelector(":scope > .lqh-goo")) mounted(root); } else { mo.disconnect(); mo = null; moTarget = null; } });
      mo.observe(hero, { childList: true });
    }
  }

  G.PREP_LQH = { on: on, mounted: mounted, _pure: seam, _ctl: function () { return ctl; } };
})(typeof window !== "undefined" ? window : this);
