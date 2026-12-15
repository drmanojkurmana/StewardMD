/* StewardMD welcome screen (welcome-hero.js). window.SMD_WELCOME. ES5, no library.
   Owner, 2026-12-16: "i want our welcome screen to be this interactive full screen filled well premium relastic
   interactive screen", with a reference video and a written spec, ending "Adapt this as per our app".

   The first screen of the before-sign-in onboarding (onboard-v2.js step 9, ahead of "Who are you?"):
     - full-screen vertical gradient, cool at the top and warm at the bottom like the reference, in StewardMD
       teal (deep teal -> brand teal -> aqua -> soft peach -> warm sand) instead of blue -> pink -> peach;
     - "Welcome to StewardMD!" with one line under it, and Skip at the top right;
     - a glossy two-tone antibiotic capsule as the hero (StewardMD began as antibiotic stewardship, and the
       S mark is two capsule halves), floating, bobbing and tilting over a soft shadow;
     - a ring of the app's own tagline ("CLINICAL DECISION SUPPORT", the brand intro's line) turning slowly
       around it in 3D, in front of and behind the capsule;
     - progress dots bottom left, a white pill with a black arrow bottom right.
   Motion: CSS keyframes on transform/opacity only (ring spin, float, entrance). JS only for touch/tilt parallax,
   and its loop stops once settled. prefers-reduced-motion: everything still, no parallax, no exit animation.

   Flag: localStorage smd_welcome_hero = "0" (or ?wh=0) turns it off and the onboarding starts at "Who are you?"
   exactly as before. Default ON. mount() also runs inside a plain element (design/welcome-showcase).
   Pure helpers load under node (test/welcome-hero.test.mjs). No em-dash in any string. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================================= pure ================================= */
  var TAGLINE = "CLINICAL DECISION SUPPORT";
  var SEP = " • ";
  var COPY = {
    title1: "Welcome to",
    title2: "StewardMD!",
    sub: "Clinical decision support for doctors and medical students.",
    skip: "Skip",
    skipLabel: "Skip, go to sign in",
    nextLabel: "Next"
  };
  // Ring geometry for a square scene of side s (px). The tagline is repeated a whole number of times so the
  // circle closes on the separator, with letters about 0.7 of the font size apart like the reference.
  function ring(s) {
    s = Math.max(120, +s || 0);
    var R = Math.round(s * 0.41), fs = Math.round(s * 0.125);
    var unit = TAGLINE + SEP, circ = 2 * Math.PI * R;
    var k = Math.max(1, Math.round(circ / (unit.length * fs * 0.72)));
    var text = new Array(k + 1).join(unit);
    return { R: R, fs: fs, text: text, n: text.length, step: 360 / text.length };
  }
  function flagOn(ls, search) {
    try {
      var q = ((search || "").match(/[?&]wh=([^&]+)/) || [])[1];
      if (q != null) return q !== "0" && q !== "off";
      var v = ls ? ls.getItem("smd_welcome_hero") : null;
      return v !== "0" && v !== "false";
    } catch (e) { return true; }
  }
  var PURE = { TAGLINE: TAGLINE, COPY: COPY, ring: ring, flagOn: flagOn };
  if (NODE) { module.exports = PURE; return; }

  /* ================================ browser ================================ */
  var D = G.document;
  function enabled() { return flagOn(G.localStorage, G.location && G.location.search); }
  function reduced() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }

  function css() {
    if (D.getElementById("whCss")) return;
    var st = D.createElement("style"); st.id = "whCss";
    st.textContent =
      ".wh-root{position:absolute;inset:0;overflow:hidden;display:flex;flex-direction:column;color:#fff;-webkit-user-select:none;user-select:none;" +
      "--wh-sat:env(safe-area-inset-top,0px);--wh-sab:env(safe-area-inset-bottom,0px);--wh-ease:cubic-bezier(.22,1,.36,1);" +
      "--wh-dsp:'Bricolage Grotesque','Inter Variable',-apple-system,BlinkMacSystemFont,'SF Pro Display',Roboto,system-ui,sans-serif;" +
      "--wh-txt:-apple-system,BlinkMacSystemFont,'SF Pro Text','Inter Variable',Roboto,system-ui,sans-serif;" +
      "background:linear-gradient(180deg,#073a35 0%,#0b5c54 20%,#0f766e 38%,#3aa99a 56%,#9fd6c5 70%,#f2c9a6 86%,#f7dfae 100%);touch-action:manipulation}" +
      ".wh-root *{box-sizing:border-box}" +
      ".wh-root.wh-emb{--wh-sat:44px;--wh-sab:14px}" +
      // a soft bloom behind the hero so the capsule sits in light rather than on a flat ramp
      ".wh-glow{position:absolute;left:50%;top:52%;width:120%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;" +
      "background:radial-gradient(closest-side,rgba(255,255,255,.26),rgba(255,255,255,.08) 55%,rgba(255,255,255,0))}" +
      ".wh-skip{position:absolute;top:calc(var(--wh-sat) + 4px);right:10px;z-index:3;min-width:44px;min-height:44px;padding:0 10px;border:0;background:none;color:rgba(255,255,255,.88);" +
      "font:500 15px/1 var(--wh-txt);letter-spacing:-.01em;cursor:pointer;-webkit-tap-highlight-color:transparent}" +
      ".wh-skip:focus-visible,.wh-next:focus-visible{outline:2px solid #fff;outline-offset:3px;border-radius:12px}" +
      ".wh-head{position:relative;z-index:2;flex:none;text-align:center;padding:calc(var(--wh-sat) + 46px) 28px 0}" +
      ".wh-title{margin:0;font:800 calc(var(--wh-u) * 11)/1.04 var(--wh-dsp);letter-spacing:-.025em;color:#fff;text-shadow:0 2px 18px rgba(4,40,36,.28)}" +
      ".wh-title span{display:block}" +
      ".wh-title:focus{outline:none}" +
      ".wh-sub{margin:12px auto 0;max-width:290px;font:500 14px/1.45 var(--wh-txt);color:rgba(255,255,255,.84)}" +
      // hero zone: the scene square is sized by JS (--wh-s) to fit what is left between the head and the foot
      ".wh-zone{position:relative;flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center}" +
      ".wh-sw{position:relative;width:var(--wh-s);height:var(--wh-s)}" +
      ".wh-scene{position:absolute;inset:0;perspective:calc(var(--wh-s) * 2.4);perspective-origin:50% 44%}" +
      ".wh-stage{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(-12deg) rotateZ(-6deg)}" +
      ".wh-ring{position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d;animation:whSpin 26s linear infinite}" +
      "@keyframes whSpin{from{transform:rotateY(0deg)}to{transform:rotateY(-360deg)}}" +
      ".wh-ch{position:absolute;left:0;top:0;transform-style:preserve-3d}" +
      ".wh-ch i{position:absolute;display:block;text-align:center;font:900 var(--wh-fs)/1 var(--wh-dsp);font-style:normal;color:#fff;letter-spacing:0;" +
      "-webkit-backface-visibility:hidden;backface-visibility:hidden;text-shadow:0 2px 10px rgba(6,50,45,.22)}" +
      ".wh-ch i.b{opacity:.5;transform:rotateY(180deg) scaleX(-1)}" +
      // the hero plane sits at z=0 inside the same 3D context, so front letters pass over it and back ones under
      ".wh-hero{position:absolute;left:50%;top:50%;width:0;height:0;transform:rotateZ(6deg) rotateX(12deg)}" +
      ".wh-par{position:absolute;left:0;top:0;width:0;height:0}" +
      ".wh-float{position:absolute;width:calc(var(--wh-s) * .34);height:calc(var(--wh-s) * .78);left:calc(var(--wh-s) * -.17);top:calc(var(--wh-s) * -.42);" +
      "transform:rotate(-32deg);animation:whFloat 6.4s ease-in-out infinite alternate}" +
      "@keyframes whFloat{0%{transform:translateY(calc(var(--wh-s) * .018)) rotate(-33deg)}50%{transform:translateY(calc(var(--wh-s) * -.022)) rotate(-28deg)}100%{transform:translateY(calc(var(--wh-s) * .006)) rotate(-35deg)}}" +
      ".wh-float svg{display:block;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 18px 22px rgba(4,46,41,.32))}" +
      ".wh-shadow{position:absolute;left:50%;bottom:3%;width:46%;height:7%;margin-left:-23%;border-radius:50%;pointer-events:none;" +
      "background:radial-gradient(closest-side,rgba(12,58,52,.42),rgba(12,58,52,0));animation:whShadow 6.4s ease-in-out infinite alternate}" +
      "@keyframes whShadow{0%{transform:scale(1);opacity:.95}50%{transform:scale(.8);opacity:.62}100%{transform:scale(.94);opacity:.88}}" +
      ".wh-foot{position:relative;z-index:2;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 24px calc(var(--wh-sab) + 26px)}" +
      ".wh-dots{display:flex;align-items:center;gap:6px}" +
      ".wh-dots i{display:block;width:7px;height:7px;border-radius:4px;background:rgba(255,255,255,.62)}" +
      ".wh-dots i.on{width:30px;background:#fff}" +
      ".wh-next{width:104px;height:56px;border:0;border-radius:28px;background:#fff;color:#0b0b0b;display:flex;align-items:center;justify-content:center;cursor:pointer;" +
      "box-shadow:0 12px 28px -10px rgba(78,48,20,.45),0 2px 6px rgba(78,48,20,.12);-webkit-tap-highlight-color:transparent;transition:transform .18s var(--wh-ease)}" +
      ".wh-next:active{transform:scale(.95)}" +
      ".wh-next svg{width:24px;height:24px}" +
      // entrance
      ".wh-in .wh-head{animation:whDown .8s var(--wh-ease) both}" +
      ".wh-in .wh-sub{animation:whFade .8s .18s var(--wh-ease) both}" +
      ".wh-in .wh-sw{animation:whPop 1.1s .1s var(--wh-ease) both}" +
      ".wh-in .wh-foot{animation:whUp .8s .32s var(--wh-ease) both}" +
      ".wh-in .wh-skip{animation:whFade .6s .4s ease both}" +
      "@keyframes whDown{from{opacity:0;transform:translateY(-18px)}to{opacity:1;transform:none}}" +
      "@keyframes whUp{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}" +
      "@keyframes whFade{from{opacity:0}to{opacity:1}}" +
      "@keyframes whPop{from{opacity:0;transform:scale(.9) translateY(14px)}to{opacity:1;transform:none}}" +
      // leaving for the next step
      ".wh-out .wh-head,.wh-out .wh-skip{transition:opacity .34s ease,transform .38s var(--wh-ease);opacity:0;transform:translateY(-14px)}" +
      ".wh-out .wh-sw{transition:opacity .36s ease,transform .42s var(--wh-ease);opacity:0;transform:scale(1.08) translateX(-6%)}" +
      ".wh-out .wh-foot{transition:opacity .3s ease;opacity:0}" +
      // reduced motion: a still composition
      ".wh-rm .wh-ring{animation:none;transform:rotateY(-14deg)}" +
      ".wh-rm .wh-float,.wh-rm .wh-shadow{animation:none}" +
      ".wh-rm.wh-in .wh-head,.wh-rm.wh-in .wh-sub,.wh-rm.wh-in .wh-sw,.wh-rm.wh-in .wh-foot,.wh-rm.wh-in .wh-skip{animation:none}" +
      ".wh-rm.wh-out *{transition:none!important}" +
      "@media (prefers-reduced-motion:reduce){.wh-ring{animation:none;transform:rotateY(-14deg)}.wh-float,.wh-shadow{animation:none}}" +
      // the onboarding's own "Sign in" pill would sit where Skip is; Skip does the same job on this screen
      "html.smd-wh-on #smdOb2Pre{display:none}";
    (D.head || D.documentElement).appendChild(st);
  }

  var _uid = 0;
  function capsuleSvg(markSrc) {
    var u = "wh" + (++_uid);
    function g(id) { return 'url(#' + u + id + ')'; }
    return '<svg viewBox="0 0 200 460" aria-hidden="true" focusable="false">' +
      '<defs>' +
        // cylinder shading across the width: dark edge, bright band left of centre, falloff, rim
        '<linearGradient id="' + u + 'c" x1="0" x2="1" y1="0" y2="0">' +
          '<stop offset="0" stop-color="#03322d"/><stop offset=".14" stop-color="#0a6c62"/><stop offset=".3" stop-color="#3fd2bf"/>' +
          '<stop offset=".42" stop-color="#14a493"/><stop offset=".72" stop-color="#0a7a6e"/><stop offset=".92" stop-color="#05433d"/><stop offset="1" stop-color="#0c5d55"/></linearGradient>' +
        '<linearGradient id="' + u + 'p" x1="0" x2="1" y1="0" y2="0">' +
          '<stop offset="0" stop-color="#9eb0ac"/><stop offset=".15" stop-color="#e3ebe8"/><stop offset=".31" stop-color="#ffffff"/>' +
          '<stop offset=".46" stop-color="#f4f7f5"/><stop offset=".74" stop-color="#d4ddda"/><stop offset=".93" stop-color="#93a39f"/><stop offset="1" stop-color="#b8c6c2"/></linearGradient>' +
        '<linearGradient id="' + u + 'g" x1="0" x2="1" y1="0" y2="0">' +
          '<stop offset="0" stop-color="#7a5310"/><stop offset=".3" stop-color="#ffe2a0"/><stop offset=".5" stop-color="#e6b154"/><stop offset=".85" stop-color="#8f6216"/><stop offset="1" stop-color="#b9862c"/></linearGradient>' +
        '<linearGradient id="' + u + 'o" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0b2f2b" stop-opacity=".42"/><stop offset="1" stop-color="#0b2f2b" stop-opacity="0"/></linearGradient>' +
        '<radialGradient id="' + u + 'r" cx=".5" cy="1" r=".7"><stop offset="0" stop-color="#7fe3d3" stop-opacity=".45"/><stop offset="1" stop-color="#7fe3d3" stop-opacity="0"/></radialGradient>' +
        '<filter id="' + u + 'b" x="-50%" y="-20%" width="200%" height="140%"><feGaussianBlur stdDeviation="3.2"/></filter>' +
        '<filter id="' + u + 'b2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>' +
        '<clipPath id="' + u + 'k"><path d="M36 170H164V336A64 64 0 0 1 36 336Z"/><path d="M30 90A70 70 0 0 1 170 90V250H30Z"/></clipPath>' +
      '</defs>' +
      // body (pearl), then the cap (teal) over it, as a real capsule's cap sleeves its body
      '<path d="M36 170H164V336A64 64 0 0 1 36 336Z" fill="' + g("p") + '"/>' +
      '<path d="M36 300H164V336A64 64 0 0 1 36 336Z" fill="' + g("r") + '"/>' +
      '<rect x="36" y="250" width="128" height="30" fill="' + g("o") + '"/>' +
      '<path d="M30 90A70 70 0 0 1 170 90V250H30Z" fill="' + g("c") + '"/>' +
      '<rect x="30" y="241" width="140" height="9" fill="' + g("g") + '"/>' +
      '<image href="' + (markSrc || "/mark-white.png") + '" x="72" y="120" width="56" height="56" opacity=".9"/>' +
      '<g clip-path="url(#' + u + 'k)">' +
        '<rect x="56" y="40" width="15" height="350" rx="7.5" fill="#fff" opacity=".62" filter="url(#' + u + 'b)"/>' +
        '<ellipse cx="80" cy="58" rx="24" ry="13" fill="#fff" opacity=".7" filter="url(#' + u + 'b)"/>' +
        '<rect x="152" y="70" width="8" height="300" rx="4" fill="#fff" opacity=".22" filter="url(#' + u + 'b)"/>' +
        '<ellipse cx="100" cy="404" rx="52" ry="12" fill="#0b2f2b" opacity=".18" filter="url(#' + u + 'b2)"/>' +
      '</g>' +
    '</svg>';
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* mount(el, opts) -> { destroy(), leave(cb) }
     opts: onNext(), onSkip(), dots (count, default 3), active (index, default 0), embedded (no device safe areas;
     for the showcase page), markSrc, hap() (haptic tick), focus (move focus to the headline, default true). */
  function mount(el, opts) {
    opts = opts || {};
    css();
    var rm = reduced();
    var root = D.createElement("div");
    root.className = "wh-root wh-in" + (rm ? " wh-rm" : "") + (opts.embedded ? " wh-emb" : "");
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", "Welcome to StewardMD");
    var nd = opts.dots == null ? 3 : opts.dots, act = opts.active || 0, dots = "";
    for (var i = 0; i < nd; i++) dots += '<i class="' + (i === act ? "on" : "") + '"></i>';
    root.innerHTML =
      '<div class="wh-glow" aria-hidden="true"></div>' +
      '<button type="button" class="wh-skip" aria-label="' + esc(COPY.skipLabel) + '">' + esc(COPY.skip) + '</button>' +
      '<div class="wh-head"><h1 class="wh-title" tabindex="-1"><span>' + esc(COPY.title1) + '</span><span>' + esc(COPY.title2) + '</span></h1>' +
        '<p class="wh-sub">' + esc(COPY.sub) + '</p></div>' +
      '<div class="wh-zone"><div class="wh-sw" aria-hidden="true"><div class="wh-shadow"></div><div class="wh-scene"><div class="wh-stage">' +
        '<div class="wh-ring"></div>' +
        '<div class="wh-hero"><div class="wh-par"><div class="wh-float">' + capsuleSvg(opts.markSrc) + '</div></div></div>' +
      '</div></div></div></div>' +
      '<div class="wh-foot"><div class="wh-dots" role="img" aria-label="Step ' + (act + 1) + ' of ' + nd + '">' + dots + '</div>' +
        '<button type="button" class="wh-next" aria-label="' + esc(COPY.nextLabel) + '">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="#0b0b0b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg></button></div>';
    el.appendChild(root);

    var zone = root.querySelector(".wh-zone"), sw = root.querySelector(".wh-sw"), ringEl = root.querySelector(".wh-ring");
    var stage = root.querySelector(".wh-stage"), par = root.querySelector(".wh-par");
    var lastS = 0;
    function layout() {
      var w = root.clientWidth || 390, h = zone.clientHeight || 400;
      root.style.setProperty("--wh-u", Math.min(w, 520) / 100 + "px");
      var s = Math.max(160, Math.min(w * 1.02, h * 0.98, 600));
      root.style.setProperty("--wh-s", s + "px");
      if (Math.abs(s - lastS) < 2) return;
      lastS = s;
      var r = ring(s), cw = r.fs * 0.82, html = "";
      root.style.setProperty("--wh-fs", r.fs + "px");
      for (var j = 0; j < r.n; j++) {
        var c = r.text.charAt(j); if (c === " ") { continue; }
        var t = "rotateY(" + (j * r.step).toFixed(3) + "deg) translateZ(" + r.R + "px)";
        var box = 'style="width:' + cw.toFixed(1) + "px;left:" + (-cw / 2).toFixed(1) + "px;top:" + (-r.fs / 2).toFixed(1) + 'px"';
        html += '<span class="wh-ch" style="transform:' + t + '"><i class="f" ' + box + ">" + esc(c) + '</i><i class="b" ' + box + ">" + esc(c) + "</i></span>";
      }
      ringEl.innerHTML = html;
    }
    layout();
    // fonts arriving, rotation and iPad split view all change the room the hero has
    var ro = null;
    try { if (G.ResizeObserver) { ro = new G.ResizeObserver(function () { layout(); }); ro.observe(zone); } } catch (e) { ro = null; }

    // ---- parallax: finger position (and, on Android, the phone's tilt) leans the scene and shifts the capsule ----
    var tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, idle = 0, alive = true;
    function apply() {
      stage.style.transform = "rotateX(" + (-12 + cy * 7).toFixed(2) + "deg) rotateY(" + (cx * 12).toFixed(2) + "deg) rotateZ(-6deg)";
      par.style.transform = "translate3d(" + (cx * lastS * 0.03).toFixed(1) + "px," + (cy * lastS * 0.025).toFixed(1) + "px,0)";
    }
    function tick() {
      raf = 0; if (!alive) return;
      cx += (tx - cx) * 0.09; cy += (ty - cy) * 0.09;
      apply();
      if (Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) raf = G.requestAnimationFrame(tick);
    }
    function aim(x, y) {
      if (rm || !alive) return;
      tx = Math.max(-1, Math.min(1, x)); ty = Math.max(-1, Math.min(1, y));
      if (!raf) raf = G.requestAnimationFrame(tick);
      clearTimeout(idle); idle = setTimeout(function () { aim(0, 0); }, 2200);
    }
    function onPointer(e) {
      var p = e.touches ? e.touches[0] : e; if (!p) return;
      var r = root.getBoundingClientRect();
      aim(((p.clientX - r.left) / r.width - 0.5) * 2, ((p.clientY - r.top) / r.height - 0.5) * 2);
    }
    var beta0 = null;
    function onTilt(e) {
      if (e.gamma == null || e.beta == null) return;
      if (beta0 == null) beta0 = e.beta;
      aim(e.gamma / 28, (e.beta - beta0) / 28);
    }
    // iOS asks permission for motion; we never prompt for it here, so tilt is only used where it is free (Android).
    var tiltOk = !opts.embedded && G.DeviceOrientationEvent && typeof G.DeviceOrientationEvent.requestPermission !== "function";
    if (!rm) {
      root.addEventListener("pointermove", onPointer);
      root.addEventListener("touchmove", onPointer, { passive: true });
      if (tiltOk) G.addEventListener("deviceorientation", onTilt);
    }
    G.addEventListener("resize", layout);

    var leaving = false;
    function leave(cb) {
      if (leaving) return; leaving = true;
      root.classList.remove("wh-in"); root.classList.add("wh-out");
      setTimeout(function () { if (cb) cb(); }, rm ? 0 : 400);
    }
    root.querySelector(".wh-next").onclick = function () { try { if (opts.hap) opts.hap(); } catch (e) {} leave(opts.onNext); };
    root.querySelector(".wh-skip").onclick = function () { try { if (opts.hap) opts.hap(); } catch (e) {} if (opts.onSkip) opts.onSkip(); };
    if (opts.focus !== false) { try { root.querySelector(".wh-title").focus({ preventScroll: true }); } catch (e) {} }

    function destroy() {
      if (!alive) return; alive = false;
      clearTimeout(idle); if (raf) G.cancelAnimationFrame(raf);
      root.removeEventListener("pointermove", onPointer);
      root.removeEventListener("touchmove", onPointer);
      G.removeEventListener("deviceorientation", onTilt);
      G.removeEventListener("resize", layout);
      try { if (ro) ro.disconnect(); } catch (e) {}
      try { root.remove(); } catch (e) {}
    }
    return { destroy: destroy, leave: leave, el: root };
  }

  G.SMD_WELCOME = { enabled: enabled, mount: mount, css: css, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
