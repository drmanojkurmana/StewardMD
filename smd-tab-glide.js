/* StewardMD tab pill glide + search expand (smd-tab-glide.js) -> window.SMD_TAB_GLIDE
 * ES5, buildless. Pill glide ONLY on segmented/subtab controls the owner has
 * named (allowlist below, one line per module as screenshots come in):
 * Tokos Learn/Test/Clinic, Syndromes, home Clinical Tools tabs.
 * Main menu/tab bar (Home/Cases/Ask MaiK/Drugs/More) is NEVER touched.
 * Search expand stays app-wide as requested separately.
 * v3 premium: iOS liquid-glass pill physics. A real spring (stiffness +
 * under-damped settle, slight overshoot) drives position/size; the pill
 * stretches subtly along travel and squashes across it mid-flight, then
 * settles liquid. Drag scrub follows the finger with rubber-band ends and
 * nearest-tab preview; press scales the pill to .97. Transform/opacity
 * only per frame (pill width snaps once at settle). Reduced motion: instant.
 * Presentation/motion only: clicks, logic and content are untouched.
 * Kill switch: localStorage smd_tab_glide = "0" or ?glide=0. */
(function (G) {
  "use strict";
  function off() {
    try {
      if (/[?&]glide=0\b/.test(location.search)) { localStorage.setItem("smd_tab_glide", "0"); return true; }
      if (/[?&]glide=1\b/.test(location.search)) localStorage.removeItem("smd_tab_glide");
      return localStorage.getItem("smd_tab_glide") === "0";
    } catch (e) { return false; }
  }
  var REDUCED = false;
  try { REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  var ACTIVE = ["active", "on", "sel", "selected", "is-active", "current"];
  function isActive(el) {
    if (!el || !el.classList) return false;
    for (var i = 0; i < ACTIVE.length; i++) if (el.classList.contains(ACTIVE[i])) return true;
    return el.getAttribute("aria-selected") === "true" ||
           el.getAttribute("aria-pressed") === "true" ||
           el.getAttribute("aria-current") === "page" ||
           el.getAttribute("aria-current") === "true";
  }
  function tabsOf(box) {
    var out = [], kids = box.children, i, el;
    for (i = 0; i < kids.length; i++) {
      el = kids[i];
      if (el.classList && el.classList.contains("smd-glide-pill")) continue;
      if (el.tagName === "BUTTON" || el.tagName === "A" || el.getAttribute("role") === "tab") out.push(el);
    }
    return out;
  }
  /* Owner allowlist (2026-12-20): glide ONLY these segmented/subtab rows.
     Add one selector line per module when the owner sends a screenshot. */
  var GLIDE_ALLOW = [
    ".tok-root .ln-tabs", /* Tokos Learn / Test / Clinic (circled) */
    ".tok-seg",           /* Tokos internal segmented controls */
    ".sbref-tabs",        /* Syndromes module tabs */
    ".abg-tabs",          /* Antibiogram tabs (premium-transitions preview) */
    ".cx-tabs",           /* CliniX tabs */
    ".sgx-secnav",        /* SurgX section nav */
    ".pn-tabs"            /* PrepNucleus tabs */
  ];
  /* Never touch Clinical Tools, the main menu/tab bar or sidebar, whatever else matches. */
  var GLIDE_DENY = ".rnav-htabs,.rnav-tabbar,.v3-tabbar,.hrf-tabbar,.vl-tabbar,[class*=bottomnav],[class*=bottom-nav],[class*=menubar],[class*=menu-bar],#sbDrawer,.sb-drawer,[data-no-glide]";
  function qualifies(box) {
    if (!box || box.nodeType !== 1 || !box.classList) return false;
    if (box.closest && box.closest(GLIDE_DENY)) return false;
    var named = false, i;
    for (i = 0; i < GLIDE_ALLOW.length; i++)
      if (box.matches && box.matches(GLIDE_ALLOW[i])) { named = true; break; }
    if (!named) return false;
    var tabs = tabsOf(box);
    if (tabs.length < 2 || tabs.length > 8) return false;
    var sel = 0;
    for (i = 0; i < tabs.length; i++) if (isActive(tabs[i])) sel++;
    return sel === 1;
  }
  /* ---- Liquid spring ---- */
  var K = 380, C = 36; /* stiffness, damping: zeta ~0.92, soft settle no wobble (v2) */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function state(box) {
    if (!box._smdSpring) box._smdSpring = {
      x: 0, y: 0, w: 0, h: 0, vx: 0, vy: 0, vw: 0, vh: 0,
      tx: 0, ty: 0, tw: 0, th: 0, baseW: 0, baseH: 0,
      press: 1, pressT: 1, raf: 0, last: 0, key: "", dragging: false, ready: false
    };
    return box._smdSpring;
  }
  function render(box) {
    var s = state(box), pill = box._smdPill;
    if (!pill || !s.baseW) return;
    var stretch = clamp(Math.abs(s.vx) / 3200, 0, 0.16); /* liquid pull along travel */
    var squash = stretch * 0.45;
    var sx = (s.w / s.baseW) * (1 + stretch) * s.press;
    var sy = (s.h / s.baseH) * (1 - squash) * s.press;
    /* origin centre: keep visual centre on s.x+s.w/2, s.y+s.h/2 */
    var tx = s.x + (s.w - s.baseW) / 2;
    var ty = s.y + (s.h - s.baseH) / 2;
    pill.style.transform = "translate3d(" + tx.toFixed(2) + "px," + ty.toFixed(2) + "px,0) scale(" + sx.toFixed(4) + "," + sy.toFixed(4) + ")";
  }
  function settle(box) {
    var s = state(box), pill = box._smdPill;
    s.x = s.tx; s.y = s.ty; s.w = s.tw; s.h = s.th;
    s.vx = s.vy = s.vw = s.vh = 0; s.press = s.pressT;
    s.baseW = s.tw; s.baseH = s.th;
    if (pill) { pill.style.width = s.tw + "px"; pill.style.height = s.th + "px"; }
    box.classList.remove("smd-glide-flying");
    render(box);
  }
  function step(box, t) {
    var s = state(box);
    var dt = s.last ? Math.min(0.032, (t - s.last) / 1000) : 0.016;
    s.last = t;
    var sub = 2, h = dt / sub, i;
    for (i = 0; i < sub; i++) {
      s.vx += (-K * (s.x - s.tx) - C * s.vx) * h; s.x += s.vx * h;
      s.vy += (-K * (s.y - s.ty) - C * s.vy) * h; s.y += s.vy * h;
      s.vw += (-K * (s.w - s.tw) - C * s.vw) * h; s.w += s.vw * h;
      s.vh += (-K * (s.h - s.th) - C * s.vh) * h; s.h += s.vh * h;
      s.press += (s.pressT - s.press) * Math.min(1, h * 22);
    }
    render(box);
    var done = Math.abs(s.x - s.tx) < 0.1 && Math.abs(s.vx) < 6 &&
               Math.abs(s.w - s.tw) < 0.1 && Math.abs(s.vw) < 6 &&
               Math.abs(s.y - s.ty) < 0.1 && Math.abs(s.h - s.th) < 0.1 &&
               Math.abs(s.press - s.pressT) < 0.002;
    if (done && !s.dragging) { s.raf = 0; s.last = 0; settle(box); return; }
    s.raf = requestAnimationFrame(function (tt) { step(box, tt); });
  }
  function kick(box) {
    var s = state(box);
    box.classList.add("smd-glide-flying");
    if (!s.raf) { s.last = 0; s.raf = requestAnimationFrame(function (t) { step(box, t); }); }
  }
  function place(box, animate) {
    var pill = box._smdPill, tabs = tabsOf(box), act = null, i, s = state(box);
    if (!pill) return;
    for (i = 0; i < tabs.length; i++) if (isActive(tabs[i])) act = tabs[i];
    if (!act || !act.offsetWidth) { pill.style.opacity = "0"; return; }
    /* Pill keeps the selected tab's exact size (Clinical Tools For you pill). */
    var tx = act.offsetLeft, ty = act.offsetTop, tw = act.offsetWidth, th = act.offsetHeight;
    var key = tx + "," + ty + "," + tw + "," + th;
    pill.style.opacity = "1";
    if (s.ready && key === s.key && !s.dragging) return; /* mutation noise: no restart */
    s.key = key; s.tx = tx; s.ty = ty; s.tw = tw; s.th = th;
    if (!animate || REDUCED || !s.ready) {
      s.ready = true; settle(box); return;
    }
    kick(box); /* velocity carries over: retargeting mid-flight stays liquid */
  }
  function nearestTab(box, cx) {
    var best = null, bd = 1e9;
    tabsOf(box).forEach(function (t) {
      var c = t.offsetLeft + t.offsetWidth / 2, d = Math.abs(c - cx);
      if (d < bd) { bd = d; best = t; }
    });
    return best;
  }
  function enhance(box) {
    if (box._smdGlide) { place(box, true); return; }
    var tabs = tabsOf(box), act = null, i;
    for (i = 0; i < tabs.length; i++) if (isActive(tabs[i])) act = tabs[i];
    if (!act) return;
    /* Keep module identity: pill takes the selected tab's own background
       (Tokos white on plum, Clinical Tools green, Syndromes surface)
       before tab backgrounds go transparent. Gradient kept if present. */
    try {
      var cs = getComputedStyle(act), bg = cs.backgroundColor, img = cs.backgroundImage;
      if (img && img !== "none") box.style.setProperty("--smd-glide-bg", img);
      else if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)")
        box.style.setProperty("--smd-glide-bg", bg);
      var rad = parseFloat(cs.borderTopLeftRadius);
      if (rad > 0) box.style.setProperty("--smd-glide-radius", Math.min(rad, 999) + "px");
    } catch (e) {}
    var pill = document.createElement("span");
    pill.className = "smd-glide-pill"; pill.setAttribute("aria-hidden", "true");
    box.insertBefore(pill, box.firstChild);
    box._smdPill = pill; box._smdGlide = true;
    box.classList.add("smd-glide");
    tabs.forEach(function (t) { t.classList.add("smd-glide-tab"); });
    place(box, false);
    /* Optimistic glide on tap, before app logic re-renders. */
    box.addEventListener("click", function (ev) {
      var t = ev.target.closest ? ev.target.closest("button,a,[role=tab]") : null;
      if (!t || tabsOf(box).indexOf(t) < 0) return;
      var was = tabsOf(box).filter(isActive)[0];
      tabsOf(box).forEach(function (x) { x.classList.remove("active", "smd-glide-preview"); });
      t.classList.add("active"); place(box, true);
      if (was && was !== t) setTimeout(function () { place(box, true); }, 60);
    }, true);
    /* Press + drag scrub: pill follows finger, rubber-band at the ends,
       nearest tab previews, release springs (with fling) to the tab. */
    var drag = null;
    box.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      var s = state(box);
      drag = { x: ev.clientX, pillX: s.x, moved: false, lastX: s.x, lastT: ev.timeStamp, vx: 0 };
      s.pressT = 0.97; if (!REDUCED) kick(box); else { s.press = 0.97; render(box); }
    });
    box.addEventListener("pointermove", function (ev) {
      if (!drag) return;
      var dx = ev.clientX - drag.x, s = state(box);
      if (!drag.moved && Math.abs(dx) < 8) return;
      drag.moved = true; s.dragging = true;
      box.classList.add("smd-glide-drag");
      var list = tabsOf(box);
      var min = list[0].offsetLeft;
      var max = list[list.length - 1].offsetLeft + list[list.length - 1].offsetWidth - s.w;
      var raw = drag.pillX + dx, x = raw;
      if (raw < min) x = min + (raw - min) * 0.32;       /* rubber band */
      else if (raw > max) x = max + (raw - max) * 0.32;
      var now = ev.timeStamp, dt = Math.max(1, now - drag.lastT) / 1000;
      drag.vx = (x - drag.lastX) / dt;
      drag.lastX = x; drag.lastT = now;
      s.vx = drag.vx; /* stretch follows finger speed */
      s.x = x;
      var near = nearestTab(box, x + s.w / 2);
      list.forEach(function (t) { t.classList.toggle("smd-glide-preview", t === near); });
      if (near) { s.tw = near.offsetWidth; s.th = near.offsetHeight; s.ty = near.offsetTop; }
      render(box);
    });
    function endDrag(ev) {
      var s = state(box);
      s.pressT = 1;
      if (!drag) { if (!REDUCED) kick(box); return; }
      var wasDrag = drag.moved, vx = drag.vx;
      drag = null; s.dragging = false;
      box.classList.remove("smd-glide-drag");
      tabsOf(box).forEach(function (t) { t.classList.remove("smd-glide-preview"); });
      if (!wasDrag) { if (!REDUCED) kick(box); else { s.press = 1; render(box); } return; }
      s.key = ""; /* force retarget */
      var proj = s.x + s.w / 2 + clamp(vx, -1600, 1600) * 0.12; /* fling projection */
      var best = nearestTab(box, proj);
      s.vx = clamp(vx, -1800, 1800);
      if (best && !isActive(best)) best.click();
      else place(box, true);
      if (!REDUCED) kick(box);
    }
    box.addEventListener("pointerup", endDrag);
    box.addEventListener("pointercancel", endDrag);
    box.addEventListener("pointerleave", function () {
      var s = state(box);
      if (!drag) { s.pressT = 1; if (!REDUCED) kick(box); }
    });
    /* Keyboard arrows move selection (focus follows, click fires app logic). */
    box.addEventListener("keydown", function (ev) {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      var list = tabsOf(box), i = list.indexOf(document.activeElement);
      if (i < 0) i = list.filter(isActive).map(function (t) { return list.indexOf(t); })[0] || 0;
      var n = list[(i + (ev.key === "ArrowRight" ? 1 : -1) + list.length) % list.length];
      if (n) { ev.preventDefault(); n.focus(); n.click(); }
    });
    if (window.ResizeObserver) new ResizeObserver(function () { place(box, false); }).observe(box);
  }
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    var sel = GLIDE_ALLOW.join(",");
    var found = root.querySelectorAll(sel), i;
    for (i = 0; i < found.length; i++) if (qualifies(found[i])) enhance(found[i]);
    if (root.nodeType === 1 && qualifies(root)) enhance(root);
  }
  /* ---- Search expand ---- */
  /* Search intent is the WORD "search", never a substring: "Research",
     "Research mode: review journals" (MaiK toggle), "Scroll research steps
     left" (ResearchMD cues) and the old "Back to Research Projects" all
     contain "earch" and must never be treated as search. The \b before
     "search" excludes re-search; every genuine label in the app is
     "Search", "Search <thing>" or "Clear/Close search". */
  function isSearchLabel(al) {
    return /\bsearch(?:ing|es)?\b/i.test(String(al || ""));
  }
  function enhanceSearch(input) {
    if (input._smdSearch || input.type === "hidden") return;
    var ph = (input.getAttribute("placeholder") || "") + " " + (input.getAttribute("aria-label") || "");
    if (input.type !== "search" && !isSearchLabel(ph)) return;
    if (input.closest && input.closest("#sbDrawer,.sb-drawer,[data-no-glide]")) return;
    /* Fields that own a clear button (universal #usClear, Scheme .r2-clear,
       Image Library .igl-clearq) must not get a second glide X on top of it.
       Their own X already shows only with text (home igl X is clear-or-close). */
    var host0 = input.parentElement;
    if (host0 && host0.querySelector && host0.querySelector('button[class*="clear" i],button[aria-label^="Clear" i]')) {
      input._smdSearch = true; input.classList.add("smd-search-field"); return;
    }
    /* Wrapping moves the input, and moving a focused input drops its focus, which closes the phone keyboard
       after one letter. Someone is typing here: add the X when they leave the field. */
    if (document.activeElement === input) {
      if (!input._smdSearchWait) {
        input._smdSearchWait = true;
        input.addEventListener("blur", function () {
          input._smdSearchWait = false;
          setTimeout(function () { if (input.parentNode) enhanceSearch(input); }, 0);
        }, { once: true });
      }
      return;
    }
    input._smdSearch = true;
    input.classList.add("smd-search-field");
    var wrap = document.createElement("span");
    wrap.className = "smd-search-wrap";
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    var clear = document.createElement("button");
    clear.type = "button"; clear.className = "smd-search-clear";
    clear.setAttribute("aria-label", "Clear search"); clear.textContent = "✕";
    wrap.appendChild(clear);
    /* Symmetric X (owner 2026-12-20): glyph centre inset from the field's right
       inner edge must equal the search icon's centre inset from the left inner
       edge. Fields differ (padded label + svg icon, padded wrap + emoji icon,
       bare input), so measure the real field/icon and set the button's right
       offset; glyph stays centred in its 47px target, target extends inward.
       No icon sibling: standard 21.5px centre inset from the input's right. */
    function alignClear() {
      try {
        var wr = wrap.getBoundingClientRect();
        if (!wr.width || !wrap.offsetWidth) return;
        var scale = wr.width / wrap.offsetWidth; /* app 0.95 zoom */
        var host = wrap.parentElement;
        var icon = host && host.querySelector ? host.querySelector("svg,.sp-icon,.search-icon") : null;
        if (icon && wrap.contains(icon)) icon = null;
        var field = wrap, targetInset = 21.5 * scale;
        if (icon && host) {
          var hr = host.getBoundingClientRect(), ir = icon.getBoundingClientRect();
          if (ir.width) {
            // Icon inside the wrap's bounds overlays the input (Drugs hero search, Cancel
            // beside it): the wrap is the field. Icon in host padding left of the wrap
            // (padded label): the host is the field.
            field = ir.left >= wr.left - 2 ? wrap : host;
            var bb = null;
            try { bb = icon.getBBox ? icon.getBBox() : null; } catch (e) { bb = null; }
            var iconCx = bb ? ir.left + (bb.x + bb.width / 2) / 24 * ir.width
                            : ir.left + ir.width / 2;
            var hcs = window.getComputedStyle(host);
            targetInset = iconCx - ((field === host ? hr.left : wr.left) + (parseFloat(hcs.borderLeftWidth) || 0) * scale);
          }
        }
        var fr = field.getBoundingClientRect();
        var fcs = window.getComputedStyle(field);
        var centre = fr.right - (parseFloat(fcs.borderRightWidth) || 0) * scale - targetInset;
        var btnW = (clear.offsetWidth || 47) * scale;
        clear.style.right = ((wr.right - (centre + btnW / 2)) / scale).toFixed(2) + "px";
      } catch (e) { /* CSS right:4px fallback stays */ }
    }
    if (window.requestAnimationFrame) window.requestAnimationFrame(alignClear);
    window.addEventListener("resize", alignClear);
    function sync() { wrap.classList.toggle("smd-search-has", !!input.value); }
    input.addEventListener("input", sync); sync();
    input.addEventListener("focus", function () {
      alignClear();
      wrap.classList.add("smd-search-open");
      input.classList.remove("smd-search-in"); void input.offsetWidth;
      input.classList.add("smd-search-in");
    });
    function collapse() {
      input.value = ""; sync();
      input.dispatchEvent(new Event("input", { bubbles: true }));
      wrap.classList.remove("smd-search-open");
      input.classList.add("smd-search-out");
      setTimeout(function () { input.classList.remove("smd-search-out"); }, 260);
      input.blur();
    }
    clear.addEventListener("click", function () {
      if (!input.value) { collapse(); return; }
      input.value = ""; sync();
      input.dispatchEvent(new Event("input", { bubbles: true })); input.focus();
    });
    input.addEventListener("keydown", function (ev) { if (ev.key === "Escape") collapse(); });
    input.addEventListener("blur", function () {
      setTimeout(function () { if (!input.value) wrap.classList.remove("smd-search-open"); }, 120);
    });
  }
  function scanSearch(root) {
    if (!root || !root.querySelectorAll) return;
    /* Broad "earch" selectors are only a candidate net; isSearchLabel
       decides, so Research-labelled controls are never tagged. */
    var inputs = root.querySelectorAll('input[type="search"],input[placeholder*="earch" i],input[aria-label*="earch" i]'), i;
    for (i = 0; i < inputs.length; i++) enhanceSearch(inputs[i]);
    var btns = root.querySelectorAll('button[aria-label*="earch" i],[data-act="search"]');
    for (i = 0; i < btns.length; i++) { var al = btns[i].getAttribute("aria-label") || "";
      if (btns[i]._smdSearchBtn || /^\s*(clear|close)\b/i.test(al)) continue;
      if (btns[i].getAttribute("data-act") !== "search" && !isSearchLabel(al)) continue;
      btns[i]._smdSearchBtn = true; btns[i].classList.add("smd-search-btn");
      btns[i].addEventListener("click", function () {
        setTimeout(function () {
          var inp = document.querySelector('.smd-search-field:not([type="hidden"])');
          var all = document.querySelectorAll(".smd-search-field"), k;
          for (k = 0; k < all.length; k++) if (all[k].offsetParent) { inp = all[k]; break; }
          if (inp) { inp.focus();
            if (inp.parentNode && inp.parentNode.classList) inp.parentNode.classList.add("smd-search-open"); }
        }, 60);
      }); }
  }
  function boot() {
    if (off() || !document.body) return;
    scan(document); scanSearch(document);
    var pending = false;
    new MutationObserver(function (muts) {
      if (pending) return; pending = true;
      requestAnimationFrame(function () {
        pending = false; scan(document); scanSearch(document);
        document.querySelectorAll(".smd-glide").forEach(function (b) { place(b, true); });
      });
    }).observe(document.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["class", "aria-selected", "aria-pressed", "aria-current"] });
    window.addEventListener("resize", function () {
      document.querySelectorAll(".smd-glide").forEach(function (b) { place(b, false); });
    });
  }
  G.SMD_TAB_GLIDE = { scan: scan, scanSearch: scanSearch, isSearchLabel: isSearchLabel, place: place, qualifies: qualifies, isActive: isActive, allow: GLIDE_ALLOW, version: "tg10" };
  if (typeof module !== "undefined" && module.exports) module.exports = G.SMD_TAB_GLIDE;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
