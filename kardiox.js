/* kardiox.js — KardiQ X AI · module UI entry (sibling of fundx.js / window.FUNDX).
 *
 * Flag-gated by smd_kardiox (DEFAULT OFF via SMD_KARDIOX_FLAGS). When off, open() is a no-op and the
 * module never touches the DOM — a complete no-op, exactly like FundX. Mounts a single scoped overlay
 * root #kardioxRoot; every KardiQ X node lives under it with .kx-* classes (zero global leakage).
 *
 * Providers (AI analysis, storage, library, learning) are injected via window.SMD_KARDIOX_PROVIDERS
 * (built in M1). This file owns only view mounting + navigation between screens.
 *
 * M0 scope: flag gate, the flagship Home card (screen 01) markup + click→open, and the #kardioxRoot
 * overlay shell with a top bar + close. Screen 02 (landing) and screens 03–19 are built in M2+.
 *
 * Exposed as window.KARDIOX (UI) — providers/models/flags live in their own globals.
 */
(function () {
  "use strict";

  var ROOT_ID = "kardioxRoot";

  function flags() { return (typeof window !== "undefined" && window.SMD_KARDIOX_FLAGS) || null; }
  function on() { var f = flags(); return !!(f && f.bool("smd_kardiox")); }
  function haptic(kind) { try { if (window.SMD_KARDIOX_FLAGS && SMD_KARDIOX_FLAGS.bool("smd_kardiox_haptics") && window.SMD_HAPTICS) SMD_HAPTICS[kind || "light"] && SMD_HAPTICS[kind || "light"](); } catch (e) {} }

  // Material Symbols glyph via a span (matches StewardMD's icon usage in FundX).
  function ic(name) { return '<span class="material-symbols-rounded" aria-hidden="true">' + name + '</span>'; }

  /* ── Screen 01 · flagship Home card ──────────────────────────────────────────────────────────────
     Returns the card markup only (the two sibling tiles FundX/Antibiogram are the home surface's own).
     home.js injects this and delegates a click to KARDIOX.open(). */
  function homeCardHtml() {
    // A stylised ECG trace (P-QRS-T x3) drawn by kxDraw. Purely decorative → aria-hidden.
    var trace =
      '<svg class="kx-home-trace" viewBox="0 0 320 46" preserveAspectRatio="none" aria-hidden="true">' +
      '<path d="M0 28 H36 l6 -2 6 4 4 -18 5 30 6 -14 H88 l6 -2 6 4 4 -18 5 30 6 -14 H160 l6 -2 6 4 4 -18 5 30 6 -14 H236 l6 -2 6 4 4 -18 5 30 6 -14 H320"/>' +
      '</svg>';
    return '' +
      '<div class="kx-home-card" role="button" tabindex="0" data-act="kardiox" aria-label="Open KardiQ X AI — ECG interpretation, learning and decision support">' +
        '<div class="kx-home-head">' +
          '<span class="kx-home-heart">' + ic("cardiology") + '</span>' +
          '<span class="kx-home-pill">' + ic("bolt") + 'AI ECG</span>' +
          '<span class="kx-home-pill">' + ic("lock") + 'On-device</span>' +
        '</div>' +
        trace +
        '<div class="kx-home-title">KardiQ X AI</div>' +
        '<div class="kx-home-sub">ECG interpretation · learning · decision support</div>' +
        '<button class="kx-home-cta" type="button" tabindex="-1">Analyze an ECG ' + ic("arrow_forward") + '</button>' +
        '<div class="kx-home-conf">' + ic("science") + 'Demo preview</div>' +
        '<div class="kx-home-foot">' + ic("lock") + 'ECGs stay on your device.</div>' +
      '</div>';
  }

  /* ── Overlay root + shell ────────────────────────────────────────────────────────────────────── */
  function root() {
    var el = document.getElementById(ROOT_ID);
    if (el) return el;
    el = document.createElement("div");
    el.id = ROOT_ID;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "KardiQ X AI");
    // Each screen renders its own header (landing/report/etc.); the shell is just the scroll host.
    // All click delegation + navigation is owned by SMD_KARDIOX_ROUTER (kardiox-screens.js).
    el.innerHTML = '<div class="kx-scroll" id="kxScroll"></div>';
    document.body.appendChild(el);
    return el;
  }

  function open() {
    if (!on()) return;                 // hard gate: default OFF → complete no-op
    var el = root();
    // Landing (screen 02) + inner screens are built in M2; M0 mounts the shell only.
    el.classList.add("kx-open");
    document.documentElement.classList.add("kx-lock");
    haptic("light");
    // Health-gate the live backend (flag smd_kardiox_backend): flips the analyzer to RemoteAnalyzer if
    // the pipeline is reachable, else stays on the on-device mock. Non-blocking; default OFF.
    smdLazy('/kardiox-content-pack.js?v=kxpack1-dsh1').then(function() {
      try { if (window.SMD_KARDIOX_PROVIDERS && SMD_KARDIOX_PROVIDERS.checkBackend) SMD_KARDIOX_PROVIDERS.checkBackend(); } catch (e) {}
      try { if (window.SMD_KARDIOX_PROVIDERS && SMD_KARDIOX_PROVIDERS.checkModelLab) SMD_KARDIOX_PROVIDERS.checkModelLab(); } catch (e) {}
      try { if (window.SMD_KARDIOX_ROUTER && SMD_KARDIOX_ROUTER.mountLanding) SMD_KARDIOX_ROUTER.mountLanding(document.getElementById("kxScroll")); } catch (e) {}
    });
  }

  /* ── Learn ECG, no AI (audit finding 11, owner decision 2026-09-26) ─────────────────────────────
     The atlas + quiz carry no model, so they must not sit behind the KardiQ X AI access code. This
     opens the same overlay in a LEARN-ONLY mode: the router starts at the library and refuses every
     AI screen (capture, analysis, report, history, settings), routing those taps to the access-code
     gate instead. Gated only by smd_kardiox_learn (def ON; ?kxlearn=0 / localStorage "0" kill it)
     and a signed-in account. Deliberately NOT gated by smd_kardiox. */
  function learnOn() { var f = flags(); return !!(f && f.bool("smd_kardiox_learn")); }
  function signedIn() { try { var p = window.SMD_ACCOUNT && SMD_ACCOUNT.profile && SMD_ACCOUNT.profile(); return !!(p && p.signedIn); } catch (e) { return false; } }
  function say(m) { try { if (window.toast) window.toast(m); } catch (e) {} }
  function openLearn(id) {
    if (!learnOn()) return;                                   // kill switch: complete no-op
    if (!signedIn()) { say("Sign in to open Learn ECG."); return; }
    var el = root();
    el.classList.add("kx-open");
    document.documentElement.classList.add("kx-lock");
    haptic("light");
    var mount = function () {
      try { if (window.SMD_KARDIOX_ROUTER && SMD_KARDIOX_ROUTER.mountLearn) SMD_KARDIOX_ROUTER.mountLearn(document.getElementById("kxScroll")); } catch (e) {}
      // PrepNucleus deep link: open one ECG lesson after the library mounts.
      try { if (id && window.SMD_KARDIOX_ROUTER && SMD_KARDIOX_ROUTER.openLesson) SMD_KARDIOX_ROUTER.openLesson(String(id)); } catch (e) {}
    };
    var lazy = (typeof smdLazy === "function") ? smdLazy('/kardiox-content-pack.js?v=kxpack1-dsh1') : Promise.resolve();
    Promise.resolve(lazy).then(mount, mount);
  }
  // From learn-only mode: the ECG AI needs its access code (or an early-access plan). Same gate +
  // flag write as the home tile, then the full (beta-notice-wrapped) open().
  function unlockAi() {
    var go = function () { try { localStorage.setItem("smd_kardiox", "1"); } catch (e) {} if (window.KARDIOX && KARDIOX.open) KARDIOX.open(); };
    try { if (window.SMD_XACCESS && SMD_XACCESS.gate) { SMD_XACCESS.gate("kardiox", go); return; } } catch (e) {}
    go();
  }

  function close() {
    var el = document.getElementById(ROOT_ID);
    if (el) el.classList.remove("kx-open");
    document.documentElement.classList.remove("kx-lock");
  }

  // Launch from the home card — re-verify Experimental Access on each open (server-side,
  // revocable), exactly like FundX. Falls back to a direct open if the gate isn't present
  // (e.g. dev bypass / offline-cached token handled inside SMD_XACCESS.gate).
  function launch() {
    try { if (window.SMD_XACCESS && SMD_XACCESS.gate) { SMD_XACCESS.gate("kardiox", open); return; } } catch (e) {}
    open();
  }

  /* ── Home-card auto-mount (additive; home.js is NOT modified) ────────────────────────────────────
     When smd_kardiox is on, inject the flagship card into the home content stack after the hero, and
     keep it present across home re-renders via a MutationObserver. If the home markup isn't found the
     card simply doesn't appear — never a breakage. Reversible: flag off → this is a complete no-op. */
  function mountHomeCard() {
    // MOVED TO CLINICAL-TOOLS TILE: the big home hero was replaced by a compact "KardiQ X AI" tile in
    // home.js's Clinical Tools grid (beside FundX), per product decision. Hero mount disabled here to
    // avoid duplication; the module + window.KARDIOX.open are unchanged. Delete this return to restore.
    return;
    if (!on()) return;
    if (typeof document === "undefined") return;
    var stack = document.querySelector(".v3-stack") || document.querySelector(".rnav-main .rnav-stack") || document.querySelector("main .v3-stack");
    if (!stack) return;
    if (stack.querySelector(".kx-home-card")) return;                 // already mounted
    var wrap = document.createElement("div");
    wrap.className = "kx-home-slot";
    wrap.innerHTML = homeCardHtml();
    var hero = stack.querySelector(".v4-hero");
    if (hero && hero.parentNode === stack) { stack.insertBefore(wrap, hero.nextSibling); }
    else { var greet = stack.querySelector(".v4-greet"); if (greet && greet.parentNode === stack) stack.insertBefore(wrap, greet.nextSibling); else stack.insertBefore(wrap, stack.firstChild); }
  }

  function initHome() {
    if (typeof document === "undefined") return;
    // Delegate the card tap (the card lives outside #kardioxRoot).
    document.addEventListener("click", function (e) {
      var c = e.target.closest && e.target.closest('.kx-home-card[data-act="kardiox"]');
      if (c) { e.preventDefault(); haptic("light"); launch(); }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var c = e.target.closest && e.target.closest('.kx-home-card[data-act="kardiox"]');
      if (c) { e.preventDefault(); haptic("light"); launch(); }
    });
    // Mount now + on every home re-render (home.js rebuilds .v3-stack on navigation).
    mountHomeCard();
    try {
      var mo = new MutationObserver(function () { mountHomeCard(); });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initHome);
    else initHome();
  }

  var API = { open: open, openLearn: openLearn, learnOn: learnOn, unlockAi: unlockAi, close: close, homeCardHtml: homeCardHtml, mountHomeCard: mountHomeCard, isOn: on };
  if (typeof window !== "undefined") { window.KARDIOX = API; window.SMD_KARDIOX = API; }
})();
