/* StewardMD - liquid-header.js: the "liquid / melting header" (window.SMD_LIQUID).
 *
 * Owner, 2026-12-16: a large header (title, a day strip, a dark summary card) whose dark card MELTS as the list
 * sheet rises over it (stretches, necks, breaks into drops, then is gone) while the title and the strip morph into a
 * compact bar that stays pinned. Scrolling back re-forms the card from the drops. "Apply this type of UI transitions
 * all over the app", so this file is the reusable engine and each screen supplies its own markup (prep-lqh.js is the
 * first: PrepNucleus home).
 *
 * How it works
 *   - Scroll-driven, not time-driven: every frame is a pure function of scrollTop, so it is reversible and can be
 *     stopped or turned round mid-gesture with no jump. p = scrollTop / range (range is the sheet's travel up to the
 *     bar, ~150-200 px on a phone); u = how far the sheet has climbed over the card.
 *   - Spring settle: when the finger is off and the scroll has gone quiet between the two ends, scrollTop springs to
 *     the nearer end (or the end the flick was heading for) on smd-spring.js. A touch, a wheel or a key stops it.
 *   - The melt is a real alpha-threshold goo: the card is drawn in an SVG as one rounded rectangle plus a few circles,
 *     under feGaussianBlur + feColorMatrix (alpha x 22 - 9). Blur makes neighbours overlap, the threshold cuts a sharp
 *     edge back: shapes close together read as ONE body with liquid necks, shapes pulled apart snap into drops. Only
 *     the shapes' `transform` attribute changes per frame. The SVG is drawn at a fraction of its size and scaled up
 *     (TUNE.goo.res) so the filter costs a quarter of the pixels; the edges are soft anyway.
 *   - Morph, not swap: the title, the subtitle and the strip are the SAME nodes in the pinned bar. They sit in their
 *     compact place in the layout; placeholders in the scroller mark where they sit when expanded, and each frame
 *     they get translate+scale between the two (FLIP). Text is laid out at its LARGE size and scaled down, so it is
 *     never blown up and blurred.
 *   - The card's text fades and lifts in the first third of the melt, so text is never stretched by the goo.
 *   - Reduced motion: no goo and no settle; the card cross-fades and the header still collapses with the finger.
 *   - Only transform and opacity are written. Nothing is written when p and u have not changed.
 *
 * Markup a screen provides (class names are the contract; see liquid-header.css):
 *   bar overlay  .lqh-bar (position absolute over the scroller), holding the morphing nodes and .lqh-bar-bg
 *   scroller     .lqh-scroll > .lqh-head (placeholders [data-lqh-ph="name"]) , .lqh-hero (.lqh-goo, .lqh-hero-in),
 *                .lqh-sheet (the list)
 *   attach({ scroller, bar, morphs: [{ el, ph, s1 }], hero, sheet }) -> controller { apply, measure, destroy, state }
 *
 * Kill switch: localStorage smd_liquid_header = "0". Pure maths (melt, morphAt, settleTarget, progress) load under node. */
(function (G) {
  "use strict";

  /* ---------------- tunables (the owner asked for them to be listed) ---------------- */
  var TUNE = {
    rangeMin: 140, rangeMax: 200,          // the header's collapse is spread over the sheet's travel, held to 140-200 px
    goo: { blur: 8, mul: 20, off: -8, res: 0.5, pad: 64 },
    textFade: 0.32,                        // card text gone by this much melt
    barBgFrom: 0.72,                       // the bar's own background fades in over the last 28% of the collapse
    glass: { body: 0.3, rim: 1.5, soft: 3, depth: 5, shine: 0.85, tight: 22, light: 48 },   // clear liquid look (glassFx)
    // Cards melting under the pinned bar (owner 2026-12-16: "every above should turn liquid as we swipe up"): a card
    // whose top enters the top band turns to clear liquid there. band: the band's height under the bar; clear: where in
    // the band the card is all liquid (its text gone); neck: where its liquid stops and necks up into the pool; lift: how far above the band's top the liquid may rise, under
    // the frosted bar; streams: where along a card the liquid necks up into the bar.
    cards: { band: 96, clear: 0.4, neck: 0.34, lift: 36, streams: [0.14, 0.38, 0.62, 0.86] },
    settle: { stiffness: 300, damping: 32, idleMs: 110, flick: 180 },
    radius: 24                             // fallback corner radius; the card's own CSS border-radius wins (each module's style)
  };

  /* ---------------- pure maths ---------------- */
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function f2(x) { return Math.round(x * 100) / 100; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ss(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }            // smoothstep
  function seg(u, a, b) { return ss((u - a) / (b - a)); }                        // 0 before a, 1 after b
  function hump(u, a, b) { var t = clamp((u - a) / (b - a), 0, 1); return Math.sin(Math.PI * t); }
  // Header progress: eased, so the title and strip start and land softly while the finger is still on the glass.
  function ease(p) { p = clamp(p, 0, 1); return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
  function progress(scrollTop, range) { return range > 0 ? clamp(scrollTop / range, 0, 1) : 0; }

  // One morphing node at eased progress e: from its expanded offset (dx, dy, scale 1) to its compact place (0, 0, s1).
  function morphAt(m, e) {
    return { x: lerp(m.dx, 0, e), y: lerp(m.dy, 0, e), s: lerp(m.s0 == null ? 1 : m.s0, m.s1 == null ? 1 : m.s1, e) };
  }

  /* The melt, in the card's own box (0,0 top-left, W x H). u: 0 = whole card, 1 = the sheet has covered it. sl: where
   * the sheet's top edge is in the same box (H + gap at u=0, 0 at u=1). Returns the body rectangle's transform (it is
   * drawn as a W x H rect) and the drops as [cx, cy, r]. Everything below sl is under the sheet, so what shows is the
   * band of liquid above the sheet's edge and what is thrown off it.
   * Under the goo filter a drop smaller than about 1.2 x the blur does not show at all, and two shapes join while
   * the gap between them is under about 2 x the blur: so drops are 14-26 across and travel 20+ to tear free.
   *   0.00-0.55  the body stretches up; four bumps swell on its top edge (it wobbles)
   *   0.15-0.70  the sides pull in (necking); the bumps and the two top corners are left behind as the body
   *              shrinks away from them, neck, tear off upwards and become drops
   *   0.55-0.95  the last thin band breaks into a row of beads along the sheet's edge, which shrink to nothing */
  var TOP = [[0.18, 16, 0.04, 34], [0.42, 13, 0.12, 44], [0.63, 18, 0.0, 38], [0.85, 14, 0.09, 46]];   // x/W, r, delay, rise
  var BEADS = [0.12, 0.31, 0.5, 0.69, 0.88];
  function melt(u, W, H, sl) {
    u = clamp(u, 0, 1);
    var out = { body: null, drops: [], text: { o: 1 - seg(u, 0, TUNE.textFade), y: -10 * seg(u, 0, TUNE.textFade) } };
    var lift = 10 * hump(u, 0, 0.6);                            // the body stretches upwards before it gives way
    var thin = seg(u, 0.58, 0.88);                              // late: the band thins down onto the sheet's edge
    var pinch = 0.11 * seg(u, 0.15, 0.7) + 0.2 * thin;          // its sides pull in (necking at the corners)
    var edge = Math.min(sl, H);                                 // the visible waterline
    var top = lerp(lift ? -lift : 0, edge + 2, thin), bottom = Math.min(H, sl + 20);   // tucked under the sheet edge
    if (bottom - top > 1) out.body = [W * pinch, top, 1 - 2 * pinch, (bottom - top) / H];
    // Bumps on the top edge: swell (the body wobbles), get left behind as the body drops away, neck, tear, shrink.
    for (var j = 0; j < TOP.length; j++) {
      var d = TOP[j], t0 = d[2];
      var r = d[1] * seg(u, t0, t0 + 0.14) * (1 - seg(u, t0 + 0.42, t0 + 0.7));
      if (r > 0.5) out.drops.push([W * d[0], 6 - lift - d[3] * seg(u, t0 + 0.1, t0 + 0.55), r]);
    }
    // The two top corners: as the sides pull in they stay put, stretch up and out, and tear off as teardrops; a small
    // satellite drop follows each.
    for (var k = -1; k <= 1; k += 2) {
      var lr = 22 * seg(u, 0.08, 0.24) * (1 - seg(u, 0.6, 0.86)), away = seg(u, 0.2, 0.62);
      if (lr > 0.5) {
        var cx = k < 0 ? 20 : W - 20;
        out.drops.push([cx - k * 4 * away, 18 - lift - 34 * away, lr]);
        var sr = 13 * hump(u, 0.34, 0.8);
        if (sr > 0.5) out.drops.push([cx + k * 22 * away, 30 - 14 * away, sr]);
      }
    }
    // The last of the band beads up along the sheet's edge, the beads pull apart from it, then shrink to nothing.
    for (var i = 0; i < BEADS.length; i++) {
      var br = (14 + 4 * (i % 2)) * seg(u, 0.52 + 0.02 * i, 0.66 + 0.02 * i) * (1 - seg(u, 0.8 + 0.02 * i, 0.98));
      if (br > 0.5) out.drops.push([W * BEADS[i], edge - 6 - 18 * seg(u, 0.64, 0.94), br]);
    }
    return out;
  }

  /* The melt for a round surface (an existing screen's ring or disc, no card of its own): the disc is a circle of radius
   * R centred (cx, cy) in the goo box; sl is the next content's top edge in the same box. All circles, no rectangle.
   *   0.00-0.45  the disc sags: a belly swells under it and slides down, the disc itself rises a little and shrinks
   *   0.30-0.70  the neck between disc and belly thins and tears; two drips run off the disc's lower sides
   *   0.35-0.80  three teardrops bud off the belly and fall to the content's edge (which then covers them)
   *   0.65-1.00  what is left of disc and belly shrinks to nothing */
  var DISC_TEARS = [[-0.42, 12, 0.36], [0.04, 15, 0.42], [0.46, 11, 0.5]];       // x / R, r, start
  function meltDisc(u, cx, cy, R, sl, floor, wide) {
    u = clamp(u, 0, 1);
    var out = { body: null, drops: [], text: { o: 1 - seg(u, 0, TUNE.textFade), y: -10 * seg(u, 0, TUNE.textFade) } };
    var lim = Math.min(sl == null ? 1e9 : sl + 12, floor == null ? 1e9 : floor);   // nothing falls past the content's edge
    var sag = seg(u, 0, 0.45), gone = seg(u, 0.62, 0.98);
    var rm = R * (1 - 0.34 * sag) * (1 - gone);
    if (rm > 0.5) out.drops.push([cx, cy - 8 * sag, rm]);
    var rb = R * 0.64 * seg(u, 0.03, 0.26) * (1 - seg(u, 0.7, 1));
    var yb = Math.min(cy + R * 0.32 + 46 * seg(u, 0.08, 0.72), lim - rb);
    if (rb > 0.5) out.drops.push([cx, yb, rb]);
    for (var i = 0; i < DISC_TEARS.length; i++) {
      var d = DISC_TEARS[i], r = d[1] * seg(u, d[2], d[2] + 0.1) * (1 - seg(u, d[2] + 0.3, d[2] + 0.45));
      if (r > 0.5) out.drops.push([cx + d[0] * R * 0.9, Math.min(yb + rb * 0.7 + 48 * seg(u, d[2] + 0.06, d[2] + 0.4), lim - r), r]);
    }
    for (var k = -1; k <= 1; k += 2) {
      var sr = 13 * seg(u, 0.22, 0.36) * (1 - seg(u, 0.56, 0.74)), fall = seg(u, 0.3, 0.7);
      if (sr > 0.5) out.drops.push([cx + k * R * (0.74 - 0.1 * fall), Math.min(cy + R * 0.5 + 40 * fall, lim - sr), sr]);
      var tr = 8 * hump(u, 0.4, 0.78);
      if (tr > 0.5) out.drops.push([cx + k * R * 0.86, Math.min(cy + R * 0.9 + 36 * seg(u, 0.44, 0.8), lim - tr), tr]);
    }
    // The film (owner, 2026-12-16: "more liquidy"): what reaches the content's top edge spreads along it as a thin,
    // rippling bead of liquid, runs out to the far side and thins away. It sits on the edge, never over the content.
    if (wide && sl != null) {
      var fl = seg(u, 0.26, 0.5) * (1 - seg(u, 0.8, 1)), run = seg(u, 0.26, 0.82), n = FILM;
      for (var f = 0; f < n && fl > 0; f++) {
        var fk = f / (n - 1), x = cx - R * 0.5 + (wide - cx + R * 0.5) * fk * run;
        var fr = (15 - 5 * fk) * fl * (0.86 + 0.14 * Math.sin(f * 1.9 + u * 11)) * (1 - seg(fk, run * 0.82, run + 0.02) * 0.6);
        if (fr > 0.5 && x - fr > -TUNE.goo.pad && x + fr < wide + TUNE.goo.pad) out.drops.push([x, Math.min(sl, floor == null ? 1e9 : floor) - fr * (0.42 - 0.18 * Math.sin(fk * 7 + u * 15)), fr]);
      }
    }
    return out;
  }
  var FILM = 12;

  /* meltCards: the content turning to liquid as it reaches the pinned bar. Coordinates are the scroller's view: y = 0
   * is its top edge (the bar's bottom), the band is 0..band. items: [{ t, b, x, w, r, liquid }] each block's top and
   * bottom in view, its left and width, its corner radius, and whether it is a card (a surface to melt) or only text
   * (which just fades). Returns { rects: [[x, y, w, h, r]], drops: [[x, y, r]], masks: [null | [a, b]] } where a mask
   * [a, b] is in the block's own coordinates: clear above a, solid below b (a CSS mask, so only paint changes).
   * A card's part in the band is liquid: a rect from its cut top down past the band (its bottom edge is out of view,
   * so no rim crosses the card), with its sides pinched in as it rises, and necks that rise from it into a thin pool
   * under the bar. Everything follows the scroll position only, so scrolling back runs it backwards. */
  function meltCards(items, W, band, lift, grow) {
    var C = TUNE.cards, out = { rects: [], drops: [], masks: [] }, clearY = band * C.clear, neckY = band * C.neck, pool = 0, i, it;
    // lift: how far above the band the pool may reach (under a bar). 0 where nothing sits above the band to hide it.
    var LF = lift == null ? C.lift : lift, GR = grow == null ? 1 : grow;
    // How much liquid each card gives: more as its top goes in, less again as its bottom drains away.
    var amt = items.map(function (x) {
      if (!x.liquid || x.t >= band || x.b <= -LF) return 0;
      return GR * seg(clamp((band - x.t) / band, 0, 2), 0.04, 0.6) * seg(x.b, 0, neckY + 24);
    });
    for (i = 0; i < amt.length; i++) pool = Math.max(pool, amt[i]);
    // The pool: liquid collecting under the bar. Its lip comes down from under the bar as the liquid grows, so it
    // never pops in, and a few beads hang from it.
    var lip = lerp(-LF - 6, 7, pool);
    if (pool > 0) {
      out.rects.push([-20, -LF - 30, W + 40, lip + LF + 30, 0]);
      for (var bi = 0; bi < 4; bi++) {
        var bx = W * (0.2 + 0.2 * bi), br = 5 * pool * (0.7 + 0.3 * Math.sin(bi * 2.1));
        if (br > 0.6) out.drops.push([bx, lip + br * 0.6, br]);
      }
    }
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.t >= band || it.b <= -LF) { out.masks.push(null); continue; }
      out.masks.push([f2(clearY - it.t), f2(band - it.t)]);
      var a = amt[i];
      if (!(a > 0)) continue;
      // The card's liquid: from its cut top (held at the neck line once it passes it) down past the band, sides
      // pinched in, its top edge a wave that moves with the scroll.
      var q = clamp((band - it.t) / band, 0, 2), inset = 7 * ss(q);
      var top = Math.min(Math.max(it.t, neckY), it.b), bot = Math.min(it.b, band + 30), iw = it.w - 2 * inset;
      if (bot - top > 1 && iw > 0) {
        out.rects.push([it.x + inset, top, iw, bot - top, it.r]);
        for (var wk = 0; wk < 6; wk++) {
          var wr = (7 + 5 * Math.sin(wk * 1.9 + it.t * 0.08)) * a;
          if (wr > 0.6) out.drops.push([it.x + inset + iw * (wk + 0.5) / 6, top + 2, wr]);
        }
      }
      // Necks: liquid drawn up from the card into the pool, thinner as it rises, swaying as you scroll.
      var rise = top - lip;
      if (rise > 0) for (var k = 0; k < C.streams.length; k++) {
        var sx = it.x + it.w * C.streams[k] + 8 * Math.sin(k * 2.3 + it.t * 0.05);
        for (var j = 0; j < 3; j++) {
          var jk = (j + 1) / 3, rr = (9 - 3 * jk) * a * (0.7 + 0.3 * Math.sin(k * 1.7 + j + it.t * 0.07));
          if (rr > 0.6) out.drops.push([sx + 3 * Math.sin(j * 1.3 + k + it.t * 0.03), top - rise * jk * seg(a, 0.1, 0.9), rr]);
        }
      }
    }
    return out;
  }

  // Where a released, quiet scroll should settle: the nearer end, or the end a flick was heading for. end: the
  // collapsed rest position (the sheet against the pinned bar); past it the list scrolls freely.
  function settleTarget(scrollTop, range, velocity) {
    if (scrollTop <= 0.5 || scrollTop >= range - 0.5) return null;
    if (Math.abs(velocity || 0) > TUNE.settle.flick) return velocity > 0 ? range : 0;
    return scrollTop < range / 2 ? 0 : range;
  }

  var seam = { TUNE: TUNE, melt: melt, meltDisc: meltDisc, meltCards: meltCards, morphAt: morphAt, ease: ease, progress: progress, settleTarget: settleTarget, clamp: clamp };
  if (typeof module !== "undefined" && module.exports) module.exports = seam;
  if (typeof window === "undefined") return;

  var D = G.document, SVGNS = "http://www.w3.org/2000/svg", uid = 0;
  function on() { try { return localStorage.getItem("smd_liquid_header") !== "0"; } catch (e) { return true; } }
  function reduced() { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  // One transform string from { x, y, s, r (degrees) }, then a node's own base transform (e.g. a ring's rotate).
  function tf(t, base) {
    return "translate3d(" + f2(t.x || 0) + "px," + f2(t.y || 0) + "px,0) scale(" + (Math.round((t.s == null ? 1 : t.s) * 10000) / 10000) + ")" + (t.r ? " rotate(" + f2(t.r) + "deg)" : "") + (base ? " " + base : "");
  }

  /* The goo layer: one SVG, a filter, a body rect and a pool of circles (r = 1, placed by transform). */
  var POOL = 24;
  /* Glass (owner, 2026-12-16: "more transparent liquid"): the goo shape "g" is drawn as clear liquid, not as paint. Its
   * body is the fill at a low strength (TUNE.glass.body), a thin darker rim gives it an edge you can see on a light
   * background, and a specular highlight (light from the top left) gives it a wet, rounded shine. The rim colour is the
   * CSS variable --lqh-rim on the screen (each screen's own token), with a neutral fallback. */
  function glassFx() {
    var g = TUNE.glass;
    return '<feColorMatrix in="g" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ' + g.body + ' 0" result="body"/>' +
      '<feMorphology in="g" operator="erode" radius="' + g.rim + '" result="ero"/>' +
      '<feComposite in="g" in2="ero" operator="out" result="ring"/>' +
      '<feFlood style="flood-color: var(--lqh-rim, rgba(20, 40, 70, .28))" result="rc"/>' +
      '<feComposite in="rc" in2="ring" operator="in" result="rim"/>' +
      '<feGaussianBlur in="g" stdDeviation="' + g.soft + '" result="gs"/>' +
      '<feSpecularLighting in="gs" surfaceScale="' + g.depth + '" specularConstant="' + g.shine + '" specularExponent="' + g.tight + '" lighting-color="#fff" result="sp">' +
      '<feDistantLight azimuth="235" elevation="' + g.light + '"/></feSpecularLighting>' +
      '<feComposite in="sp" in2="g" operator="in" result="hi"/>' +
      '<feMerge><feMergeNode in="body"/><feMergeNode in="rim"/><feMergeNode in="hi"/></feMerge>';
  }
  function buildGoo(host, W, H, R, glass, nRect, nPool) {
    var P = TUNE.goo.pad, res = TUNE.goo.res, id = "lqhGoo" + (++uid);
    var vw = W + 2 * P, vh = H + 2 * P;
    var svg = D.createElementNS(SVGNS, "svg");
    svg.setAttribute("class", "lqh-goo-svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("viewBox", (-P) + " " + (-P) + " " + vw + " " + vh);
    svg.setAttribute("width", String(Math.round(vw * res)));
    svg.setAttribute("height", String(Math.round(vh * res)));
    svg.style.left = (-P) + "px"; svg.style.top = (-P) + "px";
    svg.style.transform = "scale(" + (1 / res) + ")";
    svg.innerHTML = '<defs><filter id="' + id + '" filterUnits="userSpaceOnUse" x="' + (-P) + '" y="' + (-P) + '" width="' + vw + '" height="' + vh + '" color-interpolation-filters="sRGB">' +
      '<feGaussianBlur in="SourceGraphic" stdDeviation="' + TUNE.goo.blur + '" result="b"/>' +
      '<feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ' + TUNE.goo.mul + " " + TUNE.goo.off + '"' + (glass ? ' result="g"/>' + glassFx() : "/>") + "</filter></defs>" +
      '<g filter="url(#' + id + ')"><rect class="lqh-goo-body" x="0" y="0" width="' + W + '" height="' + H + '" rx="' + (R || TUNE.radius) + '"/></g>';
    var g = svg.querySelector("g"), body = svg.querySelector("rect"), pool = [], rects = [body];
    for (var ri = 1; ri < (nRect || 1); ri++) {
      var rc = D.createElementNS(SVGNS, "rect");
      rc.setAttribute("class", "lqh-goo-body"); rc.setAttribute("width", "0"); rc.setAttribute("height", "0");
      g.appendChild(rc); rects.push(rc);
    }
    for (var i = 0; i < (nPool || POOL); i++) {
      var c = D.createElementNS(SVGNS, "circle");
      c.setAttribute("cx", "0"); c.setAttribute("cy", "0"); c.setAttribute("r", "1");
      c.setAttribute("transform", "scale(0)");
      g.appendChild(c); pool.push(c);
    }
    host.innerHTML = "";
    svg.__pnKeep = true;                   // an in-place repaint of the screen walks past it (prep.js morphKids)
    host.appendChild(svg);
    // With several rects (meltCards) every rect starts empty: the first draw sizes the ones in use.
    if (rects.length > 1) { body.setAttribute("width", "0"); body.setAttribute("height", "0"); }
    return { svg: svg, body: body, rects: rects, pool: pool, W: W, H: H, used: 0, rused: 0 };
  }
  function drawGoo(goo, m) {
    if (m.rects) {
      // Several liquid surfaces (meltCards): each rect by its own box, so a corner radius stays round.
      var rn = Math.min(m.rects.length, goo.rects.length);
      for (var ri = 0; ri < rn; ri++) {
        var q = m.rects[ri], re = goo.rects[ri];
        re.setAttribute("x", String(f2(q[0]))); re.setAttribute("y", String(f2(q[1])));
        re.setAttribute("width", String(f2(q[2]))); re.setAttribute("height", String(f2(q[3]))); re.setAttribute("rx", String(f2(q[4])));
      }
      for (var rj = rn; rj < goo.rused; rj++) { goo.rects[rj].setAttribute("width", "0"); goo.rects[rj].setAttribute("height", "0"); }
      goo.rused = rn;
    } else if (m.body) goo.body.setAttribute("transform", "translate(" + f2(m.body[0]) + " " + f2(m.body[1]) + ") scale(" + f2(m.body[2] * 1000) / 1000 + " " + f2(m.body[3] * 1000) / 1000 + ")");
    else goo.body.setAttribute("transform", "scale(0)");
    var n = Math.min(m.drops.length, goo.pool.length);
    for (var i = 0; i < n; i++) { var d = m.drops[i]; goo.pool[i].setAttribute("transform", "translate(" + f2(d[0]) + " " + f2(d[1]) + ") scale(" + f2(d[2]) + ")"); }
    for (var j = n; j < goo.used; j++) goo.pool[j].setAttribute("transform", "scale(0)");
    goo.used = n;
  }

  /* attach: wire one screen. o = { scroller, bar, barBg?, morphs, hero, heroIn?, goo?, sheet, disc?, sheetMin? }
   *   morphs: [{ el, ph, s1 }] a node laid out compact with a placeholder where it sits expanded (a new header), or
   *           [{ el, to: fn -> { x, y, s, o } }] a node laid out where it already is, moved to its compact place (an
   *           existing screen's own bar, owner 2026-12-16: "add this effect to existing screens without changing them").
   *           [{ el, at: fn(e, p) -> { x, y, s, r, o } }] any node of the bar moved with the collapse (base: its own transform).
   *   heroIn: the node or nodes that fade early (the hero's text); { el, still: true } fades without moving;
   *           { el, move: fn(u, text) -> { x, y, s, r, o }, base } moves its own way with the melt (staggered words).
   *   glass:  true draws the goo as clear liquid (glassFx); film: true lets the disc's liquid run along the content's edge.
   *   disc:   { r: fraction of the goo box's half width } melts a round surface (meltDisc) instead of a card.
   *   sheetMin: false leaves the next content's height alone (an existing screen that is long enough already).
   *   cards:  { host, items: fn -> [elements] } melts the content itself as it reaches the pinned bar (meltCards): host is
   *           an empty element the engine places over the scroller's top band, under the bar; items are the blocks that
   *           melt (a block with its own background is a card and turns to liquid; any other block only fades). */
  function attach(o) {
    var sc = o.scroller, bar = o.bar, hero = o.hero, sheet = o.sheet;
    if (!sc || !bar || !sheet) return null;
    var S = { range: 0, end: 0, melt: 1, heroTop: 0, barH: 0, p: -1, u: -1, raf: 0, touching: false, idle: 0, stop: null, rm: reduced(),
              trk: G.SMD_SPRING && G.SMD_SPRING.tracker ? G.SMD_SPRING.tracker() : null, goo: null, dead: false, frames: 0 };
    var morphs = (o.morphs || []).filter(function (m) { return m && m.el && (m.ph || m.to || m.at); });
    var heroIn = o.heroIn || (hero && hero.querySelector(".lqh-hero-in"));
    // A fade is a node (fades and lifts) or { el, still: true } (fades only: a node whose own transform must stay, like
    // a ring's rotated svg).
    var fades = (!heroIn ? [] : heroIn.length != null ? Array.prototype.slice.call(heroIn) : [heroIn])
      .map(function (f) { return f && f.el ? f : f ? { el: f } : null; }).filter(function (f) { return f && f.el; });
    var gooHost = o.goo || (hero && hero.querySelector(".lqh-goo"));
    var barBg = o.barBg || bar.querySelector(".lqh-bar-bg");
    sc.classList.add("lqh-on");
    if (S.rm) sc.classList.add("lqh-rm");
    var cardsO = o.cards && o.cards.host && o.cards.items ? o.cards : null;

    // Layout offsets up to the bar's and the scroller's shared offset parent. Offsets ignore transforms, so a screen
    // that is still sliding in (prep-motion.js moves the body and the title on a push or a pop) measures true; and an
    // offset inside the scroller is in content terms, the same at any scroll position.
    function off(el, stop) { var x = 0, y = 0; while (el && el !== stop) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; } return { x: x, y: y }; }
    function measure() {
      if (G.getComputedStyle(sc).position === "static") sc.style.position = "relative";   // offsets inside it start at its edge
      var R = bar.offsetParent;
      morphs.forEach(function (m) {
        if (m.to || m.at) { m.t = m.to ? m.to() || {} : null; m.el.style.transformOrigin = m.origin || "0 0"; return; }
        var c = off(m.el, R), ph = off(m.ph, R);
        m.dx = ph.x - c.x; m.dy = ph.y - c.y;               // the placeholder's place at scrollTop 0, from the compact place
        m.el.style.transformOrigin = m.origin || "0 0";
      });
      var scY = off(sc, R).y;
      S.barH = Math.max(0, off(bar, R).y + bar.offsetHeight - scY);
      if (hero) {
        hero.style.top = "auto";                                                   // sticky with no offset sits in the flow
        S.heroTop = off(hero, sc).y;
        hero.style.top = Math.round(S.heroTop) + "px";                             // sticky at its own place: it stays put
      }
      var shTop = off(sheet, sc).y;
      S.range = clamp(shTop - S.barH, TUNE.rangeMin, TUNE.rangeMax);
      // Where the collapsed state rests: the sheet's top edge tucked against the pinned bar (at least the range).
      S.end = Math.max(S.range, shTop - S.barH);
      S.melt = hero ? Math.max(1, shTop - S.heroTop) : 1;
      S.sheetGap = hero ? shTop - (S.heroTop + hero.offsetHeight) : 0;
      // The list must be able to travel the whole range even when it is short.
      if (o.sheetMin !== false) sheet.style.minHeight = Math.ceil(sc.clientHeight - S.barH + 1) + "px";
      if (o.disc && gooHost && hero) {
        var gw = gooHost.offsetWidth, gh = gooHost.offsetHeight, go = off(gooHost, hero), de = o.disc.el, dc;
        // The disc is the goo box's own middle, or (disc.el) a round element anywhere in the hero: then the goo box can
        // be the whole hero, so the liquid has room to run along the content's edge.
        if (de) { var eo = off(de, hero); dc = { x: eo.x - go.x + de.offsetWidth / 2, y: eo.y - go.y + de.offsetHeight / 2, w: de.offsetWidth }; }
        else dc = { x: gw / 2, y: gh / 2, w: gw };
        S.disc = { cx: dc.x, cy: dc.y, R: dc.w / 2 * (o.disc.r || 1), top: go.y, H: gh, W: gw };
        if (!S.rm && (!S.goo || S.goo.W !== gw || S.goo.H !== gh || !S.goo.svg.isConnected)) S.goo = buildGoo(gooHost, gw, gh, 1, !!o.glass);
      } else if (gooHost && hero && !S.rm) {
        var W = Math.round(hero.offsetWidth), H = Math.round(hero.offsetHeight), R = 0;
        try { R = parseFloat(G.getComputedStyle(hero).borderTopLeftRadius) || 0; } catch (e) {}
        if (!S.goo || S.goo.W !== W || S.goo.H !== H || S.goo.R !== R || !S.goo.svg.isConnected) { S.goo = buildGoo(gooHost, W, H, R); S.goo.R = R; }
      }
      if (cardsO) measureCards();
      // A repaint may have reset the classes and inline styles: forget what was written so apply() writes it all again.
      sc.classList.add("lqh-on"); sc.classList.toggle("lqh-rm", S.rm);
      S.p = S.u = S.st = -1; S.pinned = S.gone = S.inert = S.melting = undefined;
      apply();
    }

    // The melting content: where each block sits in the scroller (content terms, so the same at any scroll position),
    // and the liquid layer over the top band, placed in the bar's offset parent just under the bar.
    function bg(el) {
      try { var cs = G.getComputedStyle(el), c = cs.backgroundColor; return cs.backgroundImage !== "none" || !(c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c)); } catch (e) { return false; }
    }
    function measureCards() {
      var C = TUNE.cards, host = cardsO.host, W = sc.clientWidth, Hh = C.band + C.lift, P = bar.parentNode;
      (S.cards || []).forEach(function (c) { c.el.style.webkitMaskImage = c.el.style.maskImage = ""; });
      if (G.getComputedStyle(P).position === "static") P.style.position = "relative";
      if (host.parentNode !== P) P.appendChild(host);              // the bar's own layer, after the scroller: under the bar
      // The bar must stay over the liquid (it is with PrepNucleus's moving background on; make sure without it).
      if (!(parseInt(G.getComputedStyle(bar).zIndex, 10) > 1)) { bar.style.zIndex = "2"; if (G.getComputedStyle(bar).position === "static") bar.style.position = "relative"; S.barZ = true; }
      var so = off(sc, P);
      host.style.left = Math.round(so.x + sc.clientLeft) + "px"; host.style.top = Math.round(so.y + sc.clientTop - C.lift) + "px";
      host.style.width = W + "px"; host.style.height = Hh + "px";
      host.classList.toggle("lqh-rm", S.rm);
      var els = [];
      try { els = cardsO.items() || []; } catch (e) {}
      S.cards = Array.prototype.filter.call(els, function (el) { return el && el.isConnected && el.offsetHeight > 0; }).map(function (el) {
        var q = off(el, sc), r = 0;
        try { r = parseFloat(G.getComputedStyle(el).borderTopLeftRadius) || 0; } catch (e) {}
        return { el: el, y: q.y, x: q.x, w: el.offsetWidth, h: el.offsetHeight, r: r, liquid: bg(el), mk: "" };
      });
      if (!S.rm && (!S.cgoo || S.cgoo.W !== W || S.cgoo.H !== Hh || !S.cgoo.svg.isConnected)) S.cgoo = buildGoo(host, W, Hh, 0, !!o.glass, 6, 48);
    }
    function applyCards(st) {
      var C = TUNE.cards, W = sc.clientWidth, list = S.cards, items = [];
      for (var i = 0; i < list.length; i++) { var c = list[i]; items.push({ t: c.y - st, b: c.y + c.h - st, x: c.x, w: c.w, r: c.r, liquid: c.liquid }); }
      var m = meltCards(items, W, C.band);
      for (var k = 0; k < list.length; k++) {
        var mk = m.masks[k], v = mk ? "linear-gradient(to bottom, transparent " + mk[0] + "px, black " + mk[1] + "px)" : "";
        if (v !== list[k].mk) { list[k].mk = v; list[k].el.style.webkitMaskImage = v; list[k].el.style.maskImage = v; }
      }
      if (S.rm || !S.cgoo) return;
      // The liquid layer starts C.lift above the scroller's top: shift the view's y into its own.
      var L = C.lift, shifted = { rects: m.rects.map(function (r) { return [r[0], r[1] + L, r[2], r[3], r[4]]; }),
        drops: m.drops.map(function (d) { return [d[0], d[1] + L, d[2]]; }) };
      drawGoo(S.cgoo, shifted);
      var any = m.rects.length > 0;
      if (any !== S.cAny) { S.cAny = any; cardsO.host.classList.toggle("lqh-melt", any); }
    }

    function apply() {
      if (S.dead) return;
      var st = sc.scrollTop, p = progress(st, S.range), u = progress(st, S.melt);
      if (p === S.p && u === S.u && st === S.st) return;
      S.frames++;
      if (cardsO && S.cards && st !== S.st) applyCards(st);
      S.st = st;
      if (p !== S.p) {
        var e = ease(p);
        for (var i = 0; i < morphs.length; i++) {
          var mi = morphs[i], t;
          if (mi.at) {
            t = mi.at(e, p) || {};
            if (t.o != null) mi.el.style.opacity = String(f2(t.o));
          } else if (mi.t) {
            t = { x: lerp(0, mi.t.x || 0, e), y: lerp(0, mi.t.y || 0, e), s: lerp(1, mi.t.s == null ? 1 : mi.t.s, e) };
            if (mi.t.o != null) mi.el.style.opacity = String(f2(lerp(1, mi.t.o, ss(p / 0.6))));
          } else t = morphAt(mi, e);
          mi.el.style.transform = tf(t, mi.base);
        }
        if (barBg) barBg.style.opacity = String(f2(ss((p - TUNE.barBgFrom) / (1 - TUNE.barBgFrom))));
        var pinned = p > 0.985;
        if (pinned !== S.pinned) { S.pinned = pinned; bar.classList.toggle("lqh-pinned", pinned); }
      }
      if (hero && u !== S.u) {
        var H = hero.offsetHeight, sl = H + S.sheetGap - st;
        if (S.rm) {
          hero.style.opacity = String(f2(1 - ss(u / 0.7)));
        } else {
          var dk = S.disc, m = dk ? meltDisc(u, dk.cx, dk.cy, dk.R, sl - dk.top, dk.H + TUNE.goo.pad - 2, o.film ? dk.W : 0) : melt(u, hero.offsetWidth, H, sl);
          if (S.goo) drawGoo(S.goo, m);
          for (var fi = 0; fi < fades.length; fi++) {
            var fe = fades[fi], mv = fe.move ? fe.move(u, m.text) || {} : { y: m.text.y, o: m.text.o };
            fe.el.style.opacity = String(f2(mv.o == null ? m.text.o : mv.o));
            if (!fe.still || fe.move) fe.el.style.transform = tf(mv, fe.base);
          }
        }
        var melting = u > 0;
        if (melting !== S.melting) { S.melting = melting; hero.classList.toggle("lqh-melt", melting); }
        var gone = u >= 1;
        if (gone !== S.gone) { S.gone = gone; hero.classList.toggle("lqh-gone", gone); }
        var inert = u > TUNE.textFade * 0.6;                     // the card stops taking taps once its text is fading
        if (inert !== S.inert) { S.inert = inert; hero.classList.toggle("lqh-inert", inert); }
      }
      S.p = p; S.u = u;
      if (o.onProgress) try { o.onProgress(p, u); } catch (x) {}
    }

    function frame() { S.raf = 0; if (!sc.isConnected) { destroy(); return; } apply(); }
    function onScroll() {
      if (S.trk) S.trk.add(sc.scrollTop, performance.now());
      if (!S.raf) S.raf = requestAnimationFrame(frame);
      if (!S.stop) armIdle();
    }
    function armIdle() { clearTimeout(S.idle); S.idle = setTimeout(maybeSettle, TUNE.settle.idleMs); }
    function maybeSettle() {
      if (S.touching || S.stop || S.rm || S.dead || S.benching || !G.SMD_SPRING) return;
      var st = sc.scrollTop, to = settleTarget(st, S.end, S.trk ? S.trk.velocity() : 0);
      if (to == null) return;
      var v = S.trk ? S.trk.velocity() : 0;
      S.stop = G.SMD_SPRING.animate({ from: st, to: to, velocity: v, stiffness: TUNE.settle.stiffness, damping: TUNE.settle.damping,
        onUpdate: function (x) { sc.scrollTop = x; apply(); }, onDone: function () { S.stop = null; } });
    }
    function interrupt() { if (S.stop) { try { S.stop(); } catch (e) {} S.stop = null; } clearTimeout(S.idle); }
    function onDown() { S.touching = true; interrupt(); }
    function onUp() { S.touching = false; armIdle(); }
    function onResize() { if (sc.isConnected) measure(); else destroy(); }
    var mq = null;
    function onMq() { S.rm = reduced(); sc.classList.toggle("lqh-rm", S.rm); if (!S.rm) S.goo = S.cgoo = null; measure(); }

    sc.addEventListener("scroll", onScroll, { passive: true });
    sc.addEventListener("touchstart", onDown, { passive: true });
    sc.addEventListener("pointerdown", onDown, { passive: true });
    sc.addEventListener("wheel", interrupt, { passive: true });
    sc.addEventListener("keydown", interrupt, { passive: true });
    G.addEventListener("touchend", onUp, { passive: true });
    G.addEventListener("touchcancel", onUp, { passive: true });
    G.addEventListener("pointerup", onUp, { passive: true });
    G.addEventListener("resize", onResize, { passive: true });
    try { mq = matchMedia("(prefers-reduced-motion: reduce)"); if (mq.addEventListener) mq.addEventListener("change", onMq); } catch (e) {}

    function destroy() {
      if (S.dead) return;
      S.dead = true; interrupt(); if (S.raf) cancelAnimationFrame(S.raf);
      sc.removeEventListener("scroll", onScroll); sc.removeEventListener("touchstart", onDown); sc.removeEventListener("pointerdown", onDown);
      sc.removeEventListener("wheel", interrupt); sc.removeEventListener("keydown", interrupt);
      G.removeEventListener("touchend", onUp); G.removeEventListener("touchcancel", onUp); G.removeEventListener("pointerup", onUp);
      G.removeEventListener("resize", onResize);
      try { if (mq && mq.removeEventListener) mq.removeEventListener("change", onMq); } catch (e) {}
      // Leave the content as it was: no masks, no liquid layer.
      (S.cards || []).forEach(function (c) { c.el.style.webkitMaskImage = c.el.style.maskImage = ""; });
      if (cardsO && cardsO.host.parentNode) cardsO.host.parentNode.removeChild(cardsO.host);
      if (S.barZ) bar.style.zIndex = "";
    }

    /* bench(): an honest frame-rate check on the device itself (run from the debugger, test/run-liquid-header-fps.mjs).
     * Moves scrollTop each frame like a finger would (down through the melt, a reversal mid-way, back up), and records
     * the real frame-to-frame times and the time this file's own work takes per frame. Resolves with a summary. */
    function bench(opts) {
      opts = opts || {};
      var plan = [[0, S.end, 900], [S.end, S.melt * 0.45, 600], [S.melt * 0.45, S.end, 500], [S.end, 0, 900]];
      var dts = [], js = [], seg = 0, t0 = 0, last = 0, from = sc.scrollTop;
      interrupt(); S.benching = true;
      return new Promise(function (res) {
        function tick(now) {
          if (S.dead) { S.benching = false; res(null); return; }
          if (!t0) { t0 = last = now; }
          else { dts.push(now - last); last = now; }
          var sg = plan[seg], t = (now - t0) / sg[2];
          if (t >= 1) { seg++; t0 = now; if (seg >= plan.length) { S.benching = false; sc.scrollTop = from; apply(); res(summary()); return; } sg = plan[seg]; t = 0; }
          var a = performance.now();
          sc.scrollTop = sg[0] + (sg[1] - sg[0]) * ease(t);
          apply();
          js.push(performance.now() - a);
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      function summary() {
        var s = dts.slice().sort(function (x, y) { return x - y; }), n = s.length, sum = s.reduce(function (x, y) { return x + y; }, 0);
        var hz = opts.hz || Math.round(1000 / s[Math.floor(n / 2)]);           // the display's own rate (60 or 120)
        var budget = 1000 / hz * 1.5;
        return { frames: n, hz: hz, avgFps: Math.round(n / sum * 1000 * 10) / 10, medianMs: f2(s[Math.floor(n / 2)]), p95Ms: f2(s[Math.floor(n * 0.95)]),
          worstMs: f2(s[n - 1]), dropped: s.filter(function (x) { return x > budget; }).length,
          jsAvgMs: f2(js.reduce(function (x, y) { return x + y; }, 0) / js.length), goo: !!S.goo, reducedMotion: S.rm, range: S.range, melt: S.melt };
      }
    }

    measure();
    G.SMD_LIQUID._last = function () { return S.dead ? null : ctl; };
    var ctl = { measure: measure, apply: apply, destroy: destroy, state: S, bench: bench,
      // For tests and the recording script: jump or glide to a scroll position exactly as a finger would leave it.
      scrollTo: function (y) { interrupt(); sc.scrollTop = y; apply(); } };
    return ctl;
  }

  /* content: the same melt on any module's own screen, with no bar and no hero (owner, 2026-12-16: "add this to all
   * supported modules", each screen exactly as it is at rest). o = { scroller, items: fn -> [elements], top: fn -> px,
   * active: fn -> bool, fill?: css colour }. The band starts `top` px under the scroller's top edge (under a sticky
   * header, or under the status bar), and the liquid layer is an element placed over that band in the scroller's parent,
   * just after the scroller. As a block reaches the band its words fade (a CSS mask), a block with its own background
   * turns to clear liquid (meltCards with no lift: the pool forms at the band's top edge) and scrolling back undoes it.
   * Nothing snaps. At rest nothing is touched: a module's first block usually sits just under its header, inside the
   * band, so the band opens with the scroll (from that block's own top to its full height) and the liquid grows with it.
   * Returns { measure, apply, destroy, state } or null. */
  function content(o) {
    var sc = o && o.scroller;
    if (!sc || !sc.parentNode) return null;
    var C = TUNE.cards, S = { dead: false, raf: 0, list: [], st: -1, top: 0, W: 0, y0: 0, rm: reduced(), goo: null, any: false, active: false, frames: 0 };
    var GONE = "linear-gradient(transparent, transparent)";
    var host = D.createElement("div");
    host.className = "lqh-content-goo";
    host.setAttribute("aria-hidden", "true");
    host.__pnKeep = host.__lqhHost = true;
    function hasBg(el) {
      try { var cs = G.getComputedStyle(el), c = cs.backgroundColor; return cs.backgroundImage !== "none" || !(c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c)); } catch (e) { return false; }
    }
    // A block's own colour when it is mostly opaque (a card), else "" (a tint or a wash is not the card colour).
    function solid(el) {
      try {
        var c = G.getComputedStyle(el).backgroundColor, a = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(c || "");
        return c && c !== "transparent" && (!a || parseFloat(a[1]) >= 0.5) ? c : "";
      } catch (e) { return ""; }
    }
    function clearMasks() { S.list.forEach(function (c) { c.el.style.webkitMaskImage = c.el.style.maskImage = ""; }); S.list = []; }
    function measure() {
      if (S.dead) return;
      clearMasks();
      var P = sc.parentNode;
      if (!P || !sc.isConnected) { destroy(); return; }
      S.active = sc.clientHeight > 0 && (!o.active || !!o.active());
      if (!S.active) { if (S.any) { S.any = false; host.classList.remove("lqh-melt"); } S.st = -1; return; }
      if (G.getComputedStyle(P).position === "static") P.style.position = "relative";
      if (host.parentNode !== P || host.previousSibling !== sc) P.insertBefore(host, sc.nextSibling);
      var zi = G.getComputedStyle(sc).zIndex;
      host.style.zIndex = zi && zi !== "auto" ? zi : "";
      S.top = Math.max(0, Math.round(o.top ? o.top() || 0 : 0));
      var pr = P.getBoundingClientRect(), sr = sc.getBoundingClientRect(), W = sc.clientWidth;
      // The Display setting zooms the page (documentElement.style.zoom, and Home's own zoom on top). Some engines then
      // report rects in zoomed px while layout px (clientWidth, scrollTop, a style's px) are not: k converts.
      var k = sc.offsetHeight > 0 && sr.height > 0 ? sr.height / sc.offsetHeight : 1;
      if (!(k > 0.3 && k < 4) || Math.abs(k - 1) < 0.002) k = 1;
      S.k = k; S.W = W;
      host.style.left = Math.round((sr.left - pr.left) / k - P.clientLeft + sc.clientLeft) + "px";
      host.style.top = Math.round((sr.top - pr.top) / k - P.clientTop + P.scrollTop + sc.clientTop + S.top) + "px";
      host.style.width = W + "px"; host.style.height = C.band + "px";
      host.classList.toggle("lqh-rm", S.rm);
      var els = [], fill = o.fill || "", fillArea = 0;
      try { els = o.items() || []; } catch (e) {}
      var y0 = sr.top + (sc.clientTop - sc.scrollTop + S.top) * k, x0 = sr.left + sc.clientLeft * k;
      S.list = Array.prototype.filter.call(els, function (el) { return el && el.isConnected && el.offsetHeight > 0; }).map(function (el) {
        var q = el.getBoundingClientRect(), r = 0, liquid = hasBg(el);
        try { r = parseFloat(G.getComputedStyle(el).borderTopLeftRadius) || 0; } catch (e) {}
        // The liquid's colour: the screen's main card colour, read from its largest opaque card.
        if (liquid && !o.fill && q.width * q.height > fillArea) { var sc_ = solid(el); if (sc_) { fill = sc_; fillArea = q.width * q.height; } }
        return { el: el, y: (q.top - y0) / k, x: (q.left - x0) / k, w: q.width / k, h: q.height / k, r: r, liquid: liquid, mk: "" };
      });
      if (fill) host.style.setProperty("--lqh-fill", fill);
      S.y0 = S.list.reduce(function (mn, c) { return Math.min(mn, c.y); }, C.band);
      S.y0 = clamp(S.y0, 0, C.band);
      if (!S.rm && (!S.goo || S.goo.W !== W || S.goo.H !== C.band || !S.goo.svg.isConnected)) S.goo = buildGoo(host, W, C.band, 0, true, 10, 60);
      S.st = -1;
      apply();
    }
    function apply() {
      if (S.dead || !S.active) return;
      var st = sc.scrollTop;
      if (st === S.st) return;
      S.st = st; S.frames++;
      var list = S.list, items = [], m;
      if (st <= 0) m = { rects: [], drops: [], masks: [] };            // at rest (or pulled down): exactly as it was
      else {
        for (var i = 0; i < list.length; i++) { var c = list[i]; items.push({ t: c.y - st, b: c.y + c.h - st, x: c.x, w: c.w, r: c.r, liquid: c.liquid }); }
        var B = clamp(S.y0 + st, 2, C.band);
        m = meltCards(items, S.W, B, 0, B / C.band);
      }
      for (var k = 0; k < list.length; k++) {
        // A block wholly past the band is clear: with no bar over it, it would show behind the status bar.
        var mk = m.masks[k], v = mk ? "linear-gradient(to bottom, transparent " + mk[0] + "px, black " + mk[1] + "px)" : st > 0 && items[k].b <= 0 ? GONE : "";
        if (v !== list[k].mk) { list[k].mk = v; list[k].el.style.webkitMaskImage = v; list[k].el.style.maskImage = v; }
      }
      if (S.rm || !S.goo) return;
      drawGoo(S.goo, m);
      var any = m.rects.length > 0;
      if (any !== S.any) { S.any = any; host.classList.toggle("lqh-melt", any); }
    }
    function frame() { S.raf = 0; apply(); }
    function onScroll() { if (!S.raf) S.raf = requestAnimationFrame(frame); }
    var mq = null;
    function onMq() { S.rm = reduced(); S.goo = null; measure(); }
    function destroy() {
      if (S.dead) return;
      S.dead = true;
      if (S.raf) cancelAnimationFrame(S.raf);
      sc.removeEventListener("scroll", onScroll);
      try { if (mq && mq.removeEventListener) mq.removeEventListener("change", onMq); } catch (e) {}
      clearMasks();
      if (host.parentNode) host.parentNode.removeChild(host);
    }
    sc.addEventListener("scroll", onScroll, { passive: true });
    try { mq = matchMedia("(prefers-reduced-motion: reduce)"); if (mq.addEventListener) mq.addEventListener("change", onMq); } catch (e) {}
    measure();
    return { measure: measure, apply: apply, destroy: destroy, state: S, host: host, scroller: sc,
      scrollTo: function (y) { sc.scrollTop = y; apply(); } };
  }

  G.SMD_LIQUID = { on: on, attach: attach, content: content, melt: melt, TUNE: TUNE, reduced: reduced,
    bench: function (o) { var c = G.SMD_LIQUID._last && G.SMD_LIQUID._last(); return c ? c.bench(o) : Promise.resolve({ error: "no melting header on screen" }); } };
})(typeof window !== "undefined" ? window : this);
