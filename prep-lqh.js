/* StewardMD - prep-lqh.js: PrepNucleus home's melting header (window.PREP_LQH), on the engine in liquid-header.js.
 *
 * Owner, 2026-12-16: PrepNucleus "Today's plan" is the first screen. Large header: the PrepNucleus title, this week's
 * day strip (Monday to Sunday, today filled, a dot on each day with practice), then a dark card with the one figure
 * that matters most on this screen: today's plan, "2 of 5 done", the minutes left and what is up next. Tapping the card
 * starts the next task (the same button as the plan's "Up next" row). Under it, the whole home list sits on a sheet
 * that rises over the card and melts it; the title and the strip move up into a compact pinned bar.
 *
 * prep.js renderHome() asks: on() ? then bar(html) for the bar, head() for the top of the scroller, wraps the rest of
 * home in <div class="lqh-sheet">, and calls mounted(root) after every paint (idempotent). Off when liquid-header.js
 * is missing, its kill switch is set (localStorage smd_liquid_header = "0") or prep-plan.js is not loaded: home then
 * draws exactly as before. Pure parts (week, heroModel) load under node. */
(function (G) {
  "use strict";
  var DAYS = ["M", "T", "W", "T", "F", "S", "S"], NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var TS = 0.567, SS = 0.8;                   // the bar's title and strip scales (liquid-header.css --lqh-ts / --lqh-ss)

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // This week, Monday first. td: the app's day number (days since 1970 in local time); days: { dayNum: answered }.
  function week(td, days) {
    var wd = new Date(td * 864e5).getUTCDay(), mon = td - (wd + 6) % 7, out = [];
    for (var i = 0; i < 7; i++) {
      var d = mon + i;
      out.push({ d: d, label: DAYS[i], name: NAMES[i], date: new Date(d * 864e5).getUTCDate(), n: (days && days[d]) || 0, today: d === td, future: d > td });
    }
    return out;
  }

  // The card's one figure, from prep-plan.js snapshot(): { k, big, of, sub, pct, aria, state }.
  function heroModel(snap) {
    var items = (snap && snap.items) || [], n = items.length, done = items.filter(function (x) { return x.done; }).length;
    var days = snap && snap.daysLeft, k = "Today's target" + (days != null && days >= 0 && snap.exam ? " · " + days + (days === 1 ? " day" : " days") + " to " + snap.exam : "");
    if (!n) {
      if (snap && snap.planDay) return { k: k, big: "Free day", of: "", sub: "Nothing planned today. Any practice still counts.", pct: 0, state: "empty", aria: "Today's plan: nothing planned today." };
      return { k: k, big: "Planning", of: "", sub: "Working out today's plan", pct: 0, state: "wait", aria: "Working out today's plan." };
    }
    if (done >= n) return { k: k, big: "All done", of: n + " of " + n, sub: "Today's plan is done. Anything more still counts.", pct: 1, state: "done", aria: "Today's plan is done, " + n + " of " + n + "." };
    var left = 0, next = null;
    items.forEach(function (x) { if (!x.done) { left += +x.min || 0; if (!next) next = x; } });
    var sub = (left ? "About " + left + " min to go" : "") + (next ? (left ? " · " : "") + "Up next: " + next.label : "");
    return { k: k, big: String(done), of: "of " + n + " done", sub: sub, pct: done / n, state: "go",
      aria: "Today's plan: " + done + " of " + n + " done. " + (left ? "About " + left + " minutes to go. " : "") + (next ? "Start " + next.label + "." : "") };
  }

  var seam = { week: week, heroModel: heroModel };
  if (typeof module !== "undefined" && module.exports) module.exports = seam;
  if (typeof window === "undefined") return;

  var ctl = null, mo = null, moTarget = null, refT = 0;
  function on() { return !!(G.SMD_LIQUID && G.SMD_LIQUID.on() && G.PREP_PLAN && G.PREP_PLAN.snapshot); }

  function stripHtml(H) {
    var s = H.store() || {}, w = week(H.today(), s.days), did = w.filter(function (x) { return x.n > 0 && !x.future; }).length;
    return '<div class="lqh-strip-row"><div class="lqh-strip" role="img" aria-label="This week: practice on ' + did + " of 7 days" + '">' + w.map(function (x) {
      return '<span class="lqh-day' + (x.today ? " on" : "") + (x.n > 0 ? " did" : "") + (x.future ? " fut" : "") + '"><small>' + x.label + "</small><b>" + x.date + "</b><i></i></span>";
    }).join("") + "</div></div>";
  }
  // The card is PrepNucleus's own "moment" surface (prep-plan.css .pl-hero: Prussian, amber figure, muted label), so it
  // reuses those classes (pl-k, pl-num, pl-hl) and the app's ring pattern (pathLength 100, .rt track, .rv value), with
  // the amber PrepNucleus mark in the ring's middle. Only the layout here is new (liquid-header.css .lqh-hero-in).
  var MARK = "/prep/art/logo-mark-amber-96.webp";
  function ringHtml(pct) {
    var v = Math.round(Math.max(0, Math.min(1, pct)) * 100);
    return '<span class="lqh-ring"><svg viewBox="0 0 64 64"><circle class="rt" cx="32" cy="32" r="27" pathLength="100"/>' +
      (v > 0 ? '<circle class="rv" cx="32" cy="32" r="27" pathLength="100" stroke-dasharray="' + v + ' 100"/>' : "") + "</svg>" +
      '<img class="lqh-mark" src="' + MARK + '" alt="" width="28" height="28" decoding="async"></span>';
  }
  function heroIn(m) {
    var num = m.state === "go";                   // a count ("2 of 5 done"); the other states are a word ("All done")
    return '<span class="lqh-hs"><span class="pl-k">' + esc(m.k) + '</span><span class="pl-num' + (num ? "" : " lqh-word") + '">' + esc(m.big) +
      (m.of ? "<small>" + esc(m.of) + "</small>" : "") + "</span></span>" + ringHtml(m.pct) +
      '<span class="pl-hl"><small>' + esc(m.sub) + "</small></span>";
  }
  function model(H) { try { return heroModel(G.PREP_PLAN.snapshot(H)); } catch (e) { return heroModel(null); } }

  // The bar: prep.js bar()'s markup with the backdrop layer and the strip added; its title and buttons are unchanged.
  function bar(html, H) {
    return String(html).replace(/^<header class="pn-bar/, '<header class="pn-bar lqh-bar').replace(/^(<header[^>]*>)/, '$1<div class="lqh-bar-bg" aria-hidden="true"></div>')
      .replace(/<\/header>$/, stripHtml(H) + "</header>");
  }
  function head(H) {
    var m = model(H);
    return '<div class="lqh-head" aria-hidden="true"><span class="lqh-ph lqh-ph-t"></span><span class="lqh-ph lqh-ph-s"></span><span class="lqh-ph lqh-ph-strip"></span></div>' +
      '<div class="lqh-hero" role="button" tabindex="0" data-state="' + m.state + '" aria-label="' + esc(m.aria) + '"><div class="lqh-goo" aria-hidden="true"></div>' +
      '<div class="lqh-hero-in" aria-hidden="true">' + heroIn(m) + "</div></div>";
  }

  // The card's tap: the plan's own "Up next" button, so it starts exactly what the row would.
  function go(root) {
    var up = root.querySelector("#pnPlanList .pl-upnext");
    if (up) { up.click(); return; }
    var list = root.querySelector("#pnPlanList");
    if (list && list.scrollIntoView) list.scrollIntoView({ block: "start", behavior: G.SMD_LIQUID.reduced() ? "auto" : "smooth" });
  }
  function refresh(root, H) {
    var hero = root.querySelector(".lqh-scroll > .lqh-hero"), inn = hero && hero.querySelector(".lqh-hero-in");
    if (!inn) return;
    var m = model(H), html = heroIn(m), h0 = hero.offsetHeight;
    if (inn.innerHTML !== html) inn.innerHTML = html;
    hero.setAttribute("aria-label", m.aria); hero.setAttribute("data-state", m.state);
    if (ctl && hero.offsetHeight !== h0) ctl.measure();
  }

  function mounted(root, H) {
    if (!root || !on()) return;
    var sc = root.querySelector(":scope > .pn-body.lqh-scroll"), barEl = root.querySelector(":scope > .pn-bar.lqh-bar");
    if (!sc || !barEl) return;
    var hero = sc.querySelector(":scope > .lqh-hero"), h1 = barEl.querySelector(".pn-t h1"), sub = barEl.querySelector(".pn-t p"), strip = barEl.querySelector(".lqh-strip");
    if (ctl && ctl.sc === sc && sc.isConnected && ctl.bar === barEl) ctl.measure();
    else {
      if (ctl) ctl.destroy();
      ctl = G.SMD_LIQUID.attach({ scroller: sc, bar: barEl, hero: hero, sheet: sc.querySelector(":scope > .lqh-sheet"), morphs: [
        { el: h1, ph: sc.querySelector(".lqh-ph-t"), s1: TS, origin: "0 0" },
        { el: sub, ph: sc.querySelector(".lqh-ph-s"), s1: 1, origin: "0 0" },
        { el: strip, ph: sc.querySelector(".lqh-ph-strip"), s1: SS, origin: "50% 0" }] });
      if (!ctl) return;
      ctl.sc = sc; ctl.bar = barEl;
      // A screen that was still sliding in when it was measured, or fonts that land late, move the large-header
      // placeholders: measure again once things have settled.
      var again = function () { if (ctl && ctl.sc === sc && sc.isConnected) ctl.measure(); };
      setTimeout(again, 420);
      try { if (D().fonts && D().fonts.ready) D().fonts.ready.then(again); } catch (e) {}
    }
    if (hero && !hero.__lqhTap) {
      hero.__lqhTap = true;
      hero.addEventListener("click", function () { go(root); });
      hero.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(root); } });
    }
    // prep-plan.js redraws Today's plan once the lessons are read and as tasks are done: keep the card in step.
    var list = root.querySelector("#pnPlanList");
    if (list && list !== moTarget && G.MutationObserver) {
      if (mo) mo.disconnect();
      moTarget = list;
      mo = new MutationObserver(function () { clearTimeout(refT); refT = setTimeout(function () { if (list.isConnected) refresh(root, H); else { mo.disconnect(); mo = null; moTarget = null; } }, 60); });
      mo.observe(list, { childList: true, subtree: true });
    }
    refresh(root, H);
  }
  function D() { return G.document; }

  G.PREP_LQH = { on: on, bar: bar, head: head, mounted: mounted, _pure: seam, _ctl: function () { return ctl; } };
})(typeof window !== "undefined" ? window : this);
