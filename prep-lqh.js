/* StewardMD - prep-lqh.js: the melting header on PrepNucleus home (window.PREP_LQH), on the engine in liquid-header.js.
 *
 * Owner, 2026-12-16: "I want you to add this effect to existing screens without changing them". So nothing is added
 * to the screen and nothing in it is restyled: the bar (logo, "PrepNucleus", the exam, search and close), the live
 * background and the progress ring with its words stay exactly as they are. Only the scroll behaviour is new:
 *   - the top section (#pnPlanTop: the ring and its words) holds its place while the content under it (Question of
 *     the day, Today's plan, ...) scrolls up over it;
 *   - its words fade first, then the ring's own frosted disc MELTS: it sags, a belly slides down, the neck tears, drops
 *     run off and fall to the rising content's edge, then it is gone (an SVG goo drawn in the disc's own colour, which
 *     takes over from the disc's fill the moment the scroll starts);
 *   - in the same stretch the bar's title slides down into the row of its buttons and the exam line fades: the same
 *     nodes, so the bar ends up a one-row pinned bar with search and close where they were;
 *   - scrolling back re-forms the disc from the drops and the bar opens again. A release mid-way springs to an end.
 *
 * prep.js renderHome() calls mounted(root) after every paint (idempotent). Off when liquid-header.js is missing or its
 * kill switch is set (localStorage smd_liquid_header = "0"): home then behaves exactly as before. */
(function (G) {
  "use strict";
  var DISC = 50 / 60;                          // the ring's disc: r 50 in its 120 viewBox (prep-plan.js heroHtml)

  // The bar's compact place for its title: its middle on the middle of the buttons' row. Pure: boxes in, offset out.
  function titleShift(h1, btn) {
    if (!h1 || !btn) return 0;
    return Math.round((btn.y + btn.h / 2) - (h1.y + h1.h / 2));
  }
  var seam = { titleShift: titleShift, DISC: DISC };
  if (typeof module !== "undefined" && module.exports) module.exports = seam;
  if (typeof window === "undefined") return;

  var ctl = null, mo = null, moTarget = null, ro = null, again = 0;
  function on() { return !!(G.SMD_LIQUID && G.SMD_LIQUID.on()); }
  function box(el, stop) { var y = 0, h = el.offsetHeight; while (el && el !== stop) { y += el.offsetTop; el = el.offsetParent; } return { y: y, h: h }; }

  // The goo host sits inside the ring, under its svg, the same size as the ring: the disc is drawn there.
  function gooHost(ring) {
    var g = ring.querySelector(":scope > .lqh-goo");
    if (!g) { g = G.document.createElement("span"); g.className = "lqh-goo"; g.setAttribute("aria-hidden", "true"); g.__pnKeep = true; ring.insertBefore(g, ring.firstChild); }
    return g;
  }

  function mounted(root) {
    if (!root || !on()) return;
    var sc = root.querySelector(":scope > .pn-body.pn-home"), barEl = root.querySelector(":scope > .pn-bar");
    var hero = sc && sc.querySelector(":scope > #pnPlanTop"), ring = hero && hero.querySelector(".pl-orb .pl-ring");
    if (!sc || !barEl || !hero || !ring) { if (ctl) { ctl.destroy(); ctl = null; } return; }
    var sheet = hero.nextElementSibling;
    if (!sheet) return;
    hero.classList.add("lqh-hero");
    var goo = gooHost(ring);
    var h1 = barEl.querySelector(".pn-t h1"), sub = barEl.querySelector(".pn-t p"), btn = Array.prototype.filter.call(barEl.querySelectorAll(":scope > .pn-ib"), function (b) { return b.offsetHeight > 0; })[0];
    var same = ctl && ctl.sc === sc && ctl.bar === barEl && ctl.hero === hero && ctl.ring === ring && ctl.sheet === sheet && sc.isConnected;
    if (same) ctl.measure();
    else {
      if (ctl) ctl.destroy();
      var shift = function () { return titleShift(h1 && box(h1, barEl), btn && box(btn, barEl)); };
      ctl = G.SMD_LIQUID.attach({ scroller: sc, bar: barEl, hero: hero, sheet: sheet, goo: goo, disc: { r: DISC }, sheetMin: false,
        heroIn: [hero.querySelector(".pl-orb .pl-hs"), { el: ring.querySelector(":scope > svg"), still: true }, ring.querySelector(".pl-num"), hero.querySelector(".pl-wm")],
        morphs: [
          { el: h1, origin: "0 50%", to: function () { return { y: shift(), s: 0.94 }; } },
          { el: sub, origin: "0 0", to: function () { return { y: shift() - 6, o: 0 }; } }] });
      if (!ctl) return;
      ctl.sc = sc; ctl.bar = barEl; ctl.hero = hero; ctl.ring = ring; ctl.sheet = sheet;
      // A screen still sliding in, fonts landing late, or Question of the day arriving move things: measure again.
      clearTimeout(again);
      again = setTimeout(function () { if (ctl && ctl.sc === sc && sc.isConnected) ctl.measure(); }, 420);
      try { if (G.document.fonts && G.document.fonts.ready) G.document.fonts.ready.then(function () { if (ctl && ctl.sc === sc && sc.isConnected) ctl.measure(); }); } catch (e) {}
      if (ro) ro.disconnect();
      if (G.ResizeObserver) { ro = new ResizeObserver(function () { if (ctl && ctl.sc === sc && sc.isConnected) ctl.measure(); else if (ro) { ro.disconnect(); ro = null; } }); ro.observe(hero); ro.observe(sheet); }
    }
    // prep-plan.js redraws the top section once the lessons are read (new ring, new words): wire the new nodes.
    if (hero !== moTarget && G.MutationObserver) {
      if (mo) mo.disconnect();
      moTarget = hero;
      mo = new MutationObserver(function () { if (hero.isConnected) { if (!hero.querySelector(".pl-ring > .lqh-goo")) mounted(root); } else { mo.disconnect(); mo = null; moTarget = null; } });
      mo.observe(hero, { childList: true });
    }
  }

  G.PREP_LQH = { on: on, mounted: mounted, _pure: seam, _ctl: function () { return ctl; } };
})(typeof window !== "undefined" ? window : this);
