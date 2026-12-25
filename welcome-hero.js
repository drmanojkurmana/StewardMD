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
   Pure helpers load under node (test/welcome-hero.test.mjs). No em-dash in any string.

   Owner, 2026-12-18 ("I think it can better", "Make it 10"): polish pass. The capsule now turns on its long axis
   (the mark rolls round the cap under a fixed highlight and hides on the far side), drops in on entry, and spins
   when tapped; soft light motes drift behind it; the ring uses the font's real weight with a firmer shadow so it
   reads over the aqua band; the subtitle no longer repeats the ring; animations pause while the app is hidden.

   Owner, 2026-12-18, second pass (answers "AACBB"): the capsule is now a real 3D object, drawn on the phone's GPU by
   a small WebGL shader of our own (no library, nothing to download): a lit, glossy two-tone capsule with a gold band
   that spins on its long axis with the S mark printed round the cap, leans with the finger, and spins fast when
   tapped. Where WebGL is missing, slow (software), fails, or the context is lost, the drawn SVG capsule above is
   used instead. Flag: localStorage smd_welcome_gl = "0" (or ?whgl=0) keeps the drawn capsule. The dots and the
   round arrow are replaced by one wide "Get started" button, since this is a single screen. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================================= pure ================================= */
  var TAGLINE = "CLINICAL DECISION SUPPORT";
  var SEP = " • ";
  var COPY = {
    title1: "Welcome to",
    title2: "StewardMD!",
    sub: "Built for doctors and medical students.",
    skip: "Skip",
    skipLabel: "Skip, go to sign in",
    nextLabel: "Get started"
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
  // the 3D capsule, in its own units (radius of the cap = 0.6): body from its round end centre to its hidden top,
  // cap from its open rim to its round end centre, the gold band at the rim, the S mark's place on the cap
  // (y from, y to, half width as an angle), and how much of the scene the canvas shows (half height).
  var CAPSULE = { body: [-1.0, 0.35, 0.585], cap: [0.1, 1.0, 0.6], band: 0.06, logo: [0.32, 0.82, 0.417], halfH: 2.1, lift: 0.16 };
  function glOn(ls, search) {
    try {
      var q = ((search || "").match(/[?&]whgl=([^&]+)/) || [])[1];
      if (q != null) return q !== "0" && q !== "off";
      var v = ls ? ls.getItem("smd_welcome_gl") : null;
      return v !== "0" && v !== "false";
    } catch (e) { return true; }
  }
  var PURE = { TAGLINE: TAGLINE, COPY: COPY, CAPSULE: CAPSULE, ring: ring, flagOn: flagOn, glOn: glOn };
  if (NODE) { module.exports = PURE; return; }

  /* ================================ browser ================================ */
  var D = G.document;
  function enabled() { return flagOn(G.localStorage, G.location && G.location.search); }
  function glEnabled() { return glOn(G.localStorage, G.location && G.location.search); }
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
      ".wh-ring{position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d;will-change:transform;animation:whSpin 26s linear infinite}" +
      "@keyframes whSpin{from{transform:rotateY(0deg)}to{transform:rotateY(-360deg)}}" +
      ".wh-ch{position:absolute;left:0;top:0;transform-style:preserve-3d}" +
      ".wh-ch i{position:absolute;display:block;text-align:center;font:800 var(--wh-fs)/1 var(--wh-dsp);font-style:normal;color:#fff;letter-spacing:0;" +
      "-webkit-backface-visibility:hidden;backface-visibility:hidden;text-shadow:0 1px 2px rgba(4,40,36,.34),0 3px 14px rgba(4,40,36,.3)}" +
      ".wh-ch i.b{opacity:.36;text-shadow:none;transform:rotateY(180deg) scaleX(-1)}" +
      // the hero plane sits at z=0 inside the same 3D context, so front letters pass over it and back ones under
      ".wh-hero{position:absolute;left:50%;top:50%;width:0;height:0;transform:rotateZ(6deg) rotateX(12deg)}" +
      ".wh-par{position:absolute;left:0;top:0;width:0;height:0}" +
      ".wh-float{position:absolute;width:calc(var(--wh-s) * .34);height:calc(var(--wh-s) * .78);left:calc(var(--wh-s) * -.17);top:calc(var(--wh-s) * -.42);" +
      "transform:rotate(-32deg);will-change:transform;animation:whFloat 6.4s ease-in-out infinite alternate}" +
      "@keyframes whFloat{0%{transform:translateY(calc(var(--wh-s) * .018)) rotate(-33deg)}50%{transform:translateY(calc(var(--wh-s) * -.022)) rotate(-28deg)}100%{transform:translateY(calc(var(--wh-s) * .006)) rotate(-35deg)}}" +
      ".wh-float svg{display:block;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 18px 22px rgba(4,46,41,.32))}" +
      // the capsule turning on its long axis: the mark rolls round the cap (x = sin, width = cos) and is hidden on
      // the far half of each turn, while the highlights stay put, as they would on a real turning capsule
      ".wh-roll{transform-box:fill-box;transform-origin:50% 50%;animation:whRoll 7s linear infinite}" +
      "@keyframes whRoll{0%{transform:translateX(-50px) scaleX(.06);opacity:0}8.33%{transform:translateX(-43.3px) scaleX(.5);opacity:.55}" +
      "16.67%{transform:translateX(-25px) scaleX(.87);opacity:.85}25%{transform:translateX(0) scaleX(1);opacity:.92}33.33%{transform:translateX(25px) scaleX(.87);opacity:.85}" +
      "41.67%{transform:translateX(43.3px) scaleX(.5);opacity:.55}50%,100%{transform:translateX(50px) scaleX(.06);opacity:0}}" +
      // drop-in on entry, and a full turn when tapped
      ".wh-drop{position:absolute;inset:0}" +
      ".wh-in .wh-drop{animation:whDrop 1.25s .12s var(--wh-ease) both}" +
      "@keyframes whDrop{from{opacity:0;transform:translateY(calc(var(--wh-s) * -.16)) scale(.86)}60%{opacity:1}to{opacity:1;transform:none}}" +
      ".wh-drop.wh-twirl{animation:whTwirl .95s var(--wh-ease) both}" +
      "@keyframes whTwirl{0%{transform:rotateY(0) scale(1)}35%{transform:rotateY(150deg) scale(1.06)}100%{transform:rotateY(360deg) scale(1)}}" +
      ".wh-sw{cursor:pointer;-webkit-tap-highlight-color:transparent}" +
      // soft light motes drifting up behind the hero, for depth
      ".wh-motes{position:absolute;inset:0;pointer-events:none;overflow:hidden}" +
      ".wh-motes i{position:absolute;display:block;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.75),rgba(255,255,255,0));" +
      "opacity:0;animation:whMote linear infinite}" +
      "@keyframes whMote{0%{opacity:0;transform:translateY(0) scale(.8)}20%{opacity:.7}80%{opacity:.5}100%{opacity:0;transform:translateY(-140px) scale(1.1)}}" +
      ".wh-paused,.wh-paused *{animation-play-state:paused!important}" +
      ".wh-shadow{position:absolute;left:50%;bottom:3%;width:46%;height:7%;margin-left:-23%;border-radius:50%;pointer-events:none;" +
      "background:radial-gradient(closest-side,rgba(12,58,52,.42),rgba(12,58,52,0));animation:whShadow 6.4s ease-in-out infinite alternate}" +
      "@keyframes whShadow{0%{transform:scale(1);opacity:.95}50%{transform:scale(.8);opacity:.62}100%{transform:scale(.94);opacity:.88}}" +
      ".wh-foot{position:relative;z-index:2;flex:none;display:flex;align-items:center;justify-content:center;padding:0 24px calc(var(--wh-sab) + 24px)}" +
      // one wide white button: a single screen, so no step dots
      ".wh-next{flex:1 1 auto;max-width:440px;height:56px;border:0;border-radius:28px;background:#fff;color:#0b0b0b;display:flex;align-items:center;justify-content:center;gap:10px;cursor:pointer;" +
      "font:600 17px/1 var(--wh-txt);letter-spacing:-.01em;" +
      "box-shadow:0 12px 28px -10px rgba(78,48,20,.45),0 2px 6px rgba(78,48,20,.12);-webkit-tap-highlight-color:transparent;transition:transform .18s var(--wh-ease)}" +
      ".wh-next:active{transform:scale(.97)}" +
      ".wh-next svg{width:22px;height:22px;flex:none}" +
      // the WebGL capsule's canvas: wider than the capsule so it can lean without being cut off
      ".wh-gl{position:absolute;left:-50%;top:-5%;width:200%;height:110%;display:block;pointer-events:none}" +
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
      ".wh-rm .wh-float,.wh-rm .wh-shadow,.wh-rm .wh-roll,.wh-rm .wh-drop{animation:none!important}.wh-rm .wh-roll{opacity:.9}.wh-rm .wh-motes{display:none}" +
      ".wh-rm.wh-in .wh-head,.wh-rm.wh-in .wh-sub,.wh-rm.wh-in .wh-sw,.wh-rm.wh-in .wh-foot,.wh-rm.wh-in .wh-skip{animation:none}" +
      ".wh-rm.wh-out *{transition:none!important}" +
      "@media (prefers-reduced-motion:reduce){.wh-ring{animation:none;transform:rotateY(-14deg)}.wh-float,.wh-shadow,.wh-roll,.wh-drop{animation:none!important}.wh-roll{opacity:.9}.wh-motes{display:none}}" +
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
        '<clipPath id="' + u + 'kc"><path d="M31 90A69 69 0 0 1 169 90V240H31Z"/></clipPath>' +
      '</defs>' +
      // body (pearl), then the cap (teal) over it, as a real capsule's cap sleeves its body
      '<path d="M36 170H164V336A64 64 0 0 1 36 336Z" fill="' + g("p") + '"/>' +
      '<path d="M36 300H164V336A64 64 0 0 1 36 336Z" fill="' + g("r") + '"/>' +
      '<rect x="36" y="250" width="128" height="30" fill="' + g("o") + '"/>' +
      '<path d="M30 90A70 70 0 0 1 170 90V250H30Z" fill="' + g("c") + '"/>' +
      '<rect x="30" y="241" width="140" height="9" fill="' + g("g") + '"/>' +
      '<g clip-path="url(#' + u + 'kc)"><g class="wh-roll"><image href="' + (markSrc || "/mark-white.png") + '" x="72" y="120" width="56" height="56"/></g></g>' +
      '<g clip-path="url(#' + u + 'k)">' +
        '<rect x="56" y="40" width="15" height="350" rx="7.5" fill="#fff" opacity=".62" filter="url(#' + u + 'b)"/>' +
        '<ellipse cx="80" cy="58" rx="24" ry="13" fill="#fff" opacity=".7" filter="url(#' + u + 'b)"/>' +
        '<rect x="152" y="70" width="8" height="300" rx="4" fill="#fff" opacity=".22" filter="url(#' + u + 'b)"/>' +
        '<ellipse cx="100" cy="404" rx="52" ry="12" fill="#0b2f2b" opacity=".18" filter="url(#' + u + 'b2)"/>' +
      '</g>' +
    '</svg>';
  }

  // fixed positions (left %, top %, size px, seconds, delay s), so the scene is the same on every open
  var MOTES = [[14, 62, 26, 9, 0], [78, 70, 18, 11, 2.5], [30, 82, 14, 8, 4], [64, 48, 34, 13, 1], [88, 36, 12, 10, 6], [8, 30, 16, 12, 3.5], [50, 88, 22, 10, 7]];
  function motes() {
    var h = "";
    for (var i = 0; i < MOTES.length; i++) {
      var m = MOTES[i];
      h += '<i style="left:' + m[0] + '%;top:' + m[1] + '%;width:' + m[2] + 'px;height:' + m[2] + 'px;animation-duration:' + m[3] + 's;animation-delay:' + m[4] + 's"></i>';
    }
    return h;
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* ============== the 3D capsule (WebGL1, one quad, ray traced in the fragment shader) ==============
     glCapsule(canvas, markSrc, reducedMotion, onFail) -> { size(), tilt(x, y), kick(), pause(bool), destroy() } or
     null when WebGL is missing, would run in software (failIfMajorPerformanceCaveat) or the shader fails; the
     caller then draws the SVG capsule. Each pixel works out where its ray meets the capsule (two capsule shapes,
     cap and body), then lights it like a studio product shot: key light, warm fill, sky and floor colours, a tall
     softbox reflection and a glancing-angle sheen. The S mark is a texture wrapped round the cap. Only the
     canvas's own pixels are drawn, at most at 2x, and nothing runs while the app is hidden or the screen is left. */
  var VS = "attribute vec2 aP;void main(){gl_Position=vec4(aP,0.0,1.0);}";
  function f3(n) { var s = String(Math.round(n * 1e4) / 1e4); return s.indexOf(".") < 0 && s.indexOf("e") < 0 ? s + ".0" : s; }
  function fsSrc() {
    var C = CAPSULE;
    return [
      "#ifdef GL_FRAGMENT_PRECISION_HIGH", "precision highp float;", "#else", "precision mediump float;", "#endif",
      "uniform vec2 uRes;uniform float uPx;uniform mat3 uRot;uniform sampler2D uTex;uniform float uHasTex;",
      "const float BY0=" + f3(C.body[0]) + ",BY1=" + f3(C.body[1]) + ",BR=" + f3(C.body[2]) + ";",
      "const float CY0=" + f3(C.cap[0]) + ",CY1=" + f3(C.cap[1]) + ",CR=" + f3(C.cap[2]) + ",BAND=" + f3(C.band) + ";",
      "const float LY0=" + f3(C.logo[0]) + ",LY1=" + f3(C.logo[1]) + ",LA=" + f3(C.logo[2]) + ",LIFT=" + f3(C.lift) + ";",
      // ray against a capsule along y from y0 to y1 (Inigo Quilez's capsule intersection, axis-aligned)
      "float capHit(vec3 ro,vec3 rd,float y0,float y1,float r){",
      " vec3 pa=vec3(0.0,y0,0.0);vec3 ba=vec3(0.0,y1-y0,0.0);vec3 oa=ro-pa;",
      " float baba=dot(ba,ba),bard=dot(ba,rd),baoa=dot(ba,oa),rdoa=dot(rd,oa),oaoa=dot(oa,oa);",
      " float a=baba-bard*bard,b=baba*rdoa-baoa*bard,c=baba*oaoa-baoa*baoa-r*r*baba,h=b*b-a*c;",
      " if(h>=0.0){float t=(-b-sqrt(h))/a;float y=baoa+t*bard;if(y>0.0&&y<baba)return t;",
      "  vec3 oc=(y<=0.0)?oa:ro-vec3(0.0,y1,0.0);b=dot(rd,oc);c=dot(oc,oc)-r*r;h=b*b-c;if(h>0.0)return -b-sqrt(h);}",
      " return -1.0;}",
      // how far (signed, world units) the ray passes from a capsule's surface: for soft edges
      "vec4 capGap(vec3 ro,vec3 rd,float y0,float y1,float r){",
      " vec3 A=vec3(0.0,y0,0.0);vec3 v=vec3(0.0,y1-y0,0.0);vec3 w=ro-A;",
      " float b=dot(rd,v),c=dot(v,v),d=dot(rd,w),e=dot(v,w);float den=max(c-b*b,1e-5);",
      " float s=clamp((e-b*d)/den,0.0,1.0);vec3 q=A+s*v;float t=max(dot(q-ro,rd),0.0);vec3 dv=ro+t*rd-q;",
      " return vec4(normalize(dv+vec3(1e-6,0.0,0.0)),length(dv)-r);}",
      "vec3 envc(float y){return mix(vec3(0.95,0.74,0.52),vec3(0.62,0.9,0.86),smoothstep(-0.6,0.7,y));}",
      "void main(){",
      " vec2 p=(gl_FragCoord.xy-0.5*uRes)*uPx;",
      " vec3 roW=vec3(0.0,-LIFT,7.0);vec3 rdW=normalize(vec3(p.x,p.y-LIFT,0.0)-roW);",
      " vec3 ro=roW*uRot;vec3 rd=rdW*uRot;",                       // into the capsule's own frame
      " float tc=capHit(ro,rd,CY0,CY1,CR);if(tc>0.0&&(ro.y+tc*rd.y)<CY0)tc=-1.0;", // the cap is open at its rim
      " float tb=capHit(ro,rd,BY0,BY1,BR);",
      " vec4 gc=capGap(ro,rd,CY0,CY1,CR);vec4 gb=capGap(ro,rd,BY0,BY1,BR);",
      " float gap=min(gc.w,gb.w);float al=clamp(0.5-gap/uPx,0.0,1.0);",
      " if(al<=0.0){gl_FragColor=vec4(0.0);return;}",
      " vec3 pos,nor;float isCap;",
      " if(tc>0.0&&(tb<0.0||tc<tb)){pos=ro+tc*rd;vec3 k=vec3(0.0,clamp(pos.y,CY0,CY1),0.0);nor=(pos-k)/CR;isCap=1.0;}",
      " else if(tb>0.0){pos=ro+tb*rd;vec3 k=vec3(0.0,clamp(pos.y,BY0,BY1),0.0);nor=(pos-k)/BR;isCap=0.0;}",
      " else if(gc.w<gb.w){nor=gc.xyz;pos=vec3(0.0,CY0,0.0)+nor*CR;isCap=1.0;}",   // soft edge just outside
      " else{nor=gb.xyz;pos=vec3(0.0,BY0,0.0)+nor*BR;isCap=0.0;}",
      " vec3 n=normalize(uRot*nor);vec3 V=-rdW;vec3 R=reflect(rdW,n);",
      " vec3 L1=normalize(vec3(-0.55,0.66,0.55));vec3 L2=normalize(vec3(0.72,-0.32,0.42));",
      " float d1=max(dot(n,L1),0.0),d2=max(dot(n,L2),0.0);",
      " vec3 amb=envc(n.y)*0.42;",
      " float fr=0.04+0.96*pow(1.0-max(dot(n,V),0.0),5.0);",
      " float sb=smoothstep(0.16,0.04,abs(R.x+0.42))*smoothstep(-0.75,-0.35,R.y)*smoothstep(0.98,0.72,R.y)*step(0.0,R.z);", // tall softbox
      " float rim=smoothstep(0.12,0.03,abs(R.x-0.78))*smoothstep(-0.5,0.0,R.y)*smoothstep(0.9,0.5,R.y)*step(0.0,R.z);",
      " float ks=pow(max(dot(R,L1),0.0),120.0);",
      " vec3 refl=envc(R.y);",
      " vec3 alb;float metal=0.0;",
      " if(isCap>0.5){",
      "  if(pos.y<CY0+BAND){alb=vec3(0.92,0.64,0.26);metal=1.0;}",
      "  else{alb=vec3(0.008,0.27,0.22);",
      "   float ang=atan(pos.x,pos.z);vec2 uv=vec2(0.5+ang/(2.0*LA),(LY1-pos.y)/(LY1-LY0));",
      "   if(uHasTex>0.5&&uv.x>0.0&&uv.x<1.0&&uv.y>0.0&&uv.y<1.0){float m=texture2D(uTex,vec2(0.26,0.255)+uv*0.48).a;alb=mix(alb,vec3(0.94,0.97,0.96),m*0.95);}}",
      " }else{alb=vec3(0.8,0.86,0.84);alb*=mix(0.58,1.0,smoothstep(0.0,0.16,CY0-pos.y));}", // shade under the cap's lip
      " vec3 dif=alb*(amb+vec3(1.0,0.97,0.93)*2.1*d1+vec3(1.0,0.78,0.55)*0.55*d2);",
      " vec3 col;",
      " if(metal>0.5){col=alb*(amb*0.35+0.55*d1)+alb*(refl*0.85+sb*2.4+ks*2.0)+vec3(1.0)*fr*0.4;}",
      " else{col=dif*(1.0-fr)+refl*fr*0.8+vec3(1.0)*(sb*(0.55+0.45*fr)*1.6+rim*0.35+ks*1.8);}",
      " col=1.0-exp(-col*1.12);col=pow(col,vec3(1.0/2.2));",
      " gl_FragColor=vec4(col*al,al);}"
    ].join("\n");
  }
  // object -> world rotation: tip toward the viewer by a (about x), then spin by b (about the long axis), column-major
  function rotMat(a, b) {
    var ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    return [cb, sa * sb, -ca * sb, 0, ca, sa, sb, -sa * cb, ca * cb];
  }
  function glCapsule(cv, src, rm, onFail) {
    if (!cv) return null;
    var gl = null, o = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true };
    try { gl = cv.getContext("webgl", o) || cv.getContext("experimental-webgl", o); } catch (e) { gl = null; }
    if (!gl) return null;
    function sh(type, text) { var s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; }
    var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, fsSrc());
    if (!vs || !fs) return null;
    var pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var aP = gl.getAttribLocation(pr, "aP"); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0);
    var uRes = gl.getUniformLocation(pr, "uRes"), uPx = gl.getUniformLocation(pr, "uPx"), uRot = gl.getUniformLocation(pr, "uRot");
    var uHas = gl.getUniformLocation(pr, "uHasTex");
    gl.uniform1i(gl.getUniformLocation(pr, "uTex"), 0); gl.uniform1f(uHas, 0);
    var tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    var dead = false, paused = false, raf = 0, last = 0, W = 0, H = 0;
    var spin = rm ? 0.28 : -1.1, boost = 0, tx = 0, ty = 0;
    function draw() {
      if (dead || !W) return;
      gl.uniformMatrix3fv(uRot, false, rotMat(0.2 + ty * 0.2, spin + tx * 0.35));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    var img = new G.Image();
    img.onload = function () {
      if (dead) return;
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        var pot = !(img.width & (img.width - 1)) && !(img.height & (img.height - 1));
        if (pot) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
        gl.uniform1f(uHas, 1); draw();
      } catch (e) {}
    };
    img.src = src;

    function size() {
      if (dead) return;
      var dpr = Math.min(2, G.devicePixelRatio || 1);
      var w = Math.round((cv.clientWidth || 0) * dpr), h = Math.round((cv.clientHeight || 0) * dpr);
      if (!w || !h || (w === W && h === H)) return;
      W = w; H = h; cv.width = w; cv.height = h;
      gl.viewport(0, 0, w, h); gl.uniform2f(uRes, w, h); gl.uniform1f(uPx, 2 * CAPSULE.halfH / h);
      draw();
    }
    function frame(t) {
      raf = 0; if (dead || paused) return;
      var dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; last = t;
      spin += dt * (0.75 + boost); boost *= Math.exp(-1.8 * dt); if (boost < 0.01) boost = 0;
      draw();
      raf = G.requestAnimationFrame(frame);
    }
    function start() { if (!raf && !dead && !paused && !rm) { last = 0; raf = G.requestAnimationFrame(frame); } }
    function onLost(e) { try { e.preventDefault(); } catch (x) {} if (!dead && onFail) setTimeout(onFail, 0); }
    cv.addEventListener("webglcontextlost", onLost);
    start();
    return {
      size: size,
      tilt: function (x, y) { tx = x; ty = y; if (rm || paused || !raf) draw(); },
      kick: function () { boost += 11; start(); },
      pause: function (p) { paused = !!p; if (paused) { if (raf) G.cancelAnimationFrame(raf); raf = 0; } else start(); },
      destroy: function () {
        if (dead) return; dead = true;
        if (raf) G.cancelAnimationFrame(raf); raf = 0;
        cv.removeEventListener("webglcontextlost", onLost);
        try { var x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); } catch (e) {}
      }
    };
  }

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
    var useGl = glEnabled() && !!G.WebGLRenderingContext;
    root.innerHTML =
      '<div class="wh-glow" aria-hidden="true"></div>' +
      '<button type="button" class="wh-skip" aria-label="' + esc(COPY.skipLabel) + '">' + esc(COPY.skip) + '</button>' +
      '<div class="wh-head"><h1 class="wh-title" tabindex="-1"><span>' + esc(COPY.title1) + '</span><span>' + esc(COPY.title2) + '</span></h1>' +
        '<p class="wh-sub">' + esc(COPY.sub) + '</p></div>' +
      '<div class="wh-zone"><div class="wh-motes" aria-hidden="true">' + motes() + '</div>' +
        '<div class="wh-sw" aria-hidden="true"><div class="wh-shadow"></div><div class="wh-scene"><div class="wh-stage">' +
        '<div class="wh-ring"></div>' +
        '<div class="wh-hero"><div class="wh-par"><div class="wh-float"><div class="wh-drop">' + (useGl ? '<canvas class="wh-gl"></canvas>' : capsuleSvg(opts.markSrc)) + '</div></div></div></div>' +
      '</div></div></div></div>' +
      '<div class="wh-foot"><button type="button" class="wh-next"><span>' + esc(COPY.nextLabel) + '</span>' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="#0b0b0b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg></button></div>';
    el.appendChild(root);

    var zone = root.querySelector(".wh-zone"), sw = root.querySelector(".wh-sw"), ringEl = root.querySelector(".wh-ring");
    var stage = root.querySelector(".wh-stage"), par = root.querySelector(".wh-par");
    var drop = root.querySelector(".wh-drop"), gl3 = null;
    function svgFallback() {
      if (gl3) { gl3.destroy(); gl3 = null; }
      drop.innerHTML = capsuleSvg(opts.markSrc);
    }
    if (useGl) { gl3 = glCapsule(drop.querySelector(".wh-gl"), opts.markSrc || "/mark-white.png", rm, svgFallback); if (!gl3) svgFallback(); }
    var lastS = 0;
    function layout() {
      var w = root.clientWidth || 390, h = zone.clientHeight || 400;
      root.style.setProperty("--wh-u", Math.min(w, 520) / 100 + "px");
      var s = Math.max(160, Math.min(w * 1.02, h * 0.98, 600));
      root.style.setProperty("--wh-s", s + "px");
      if (gl3) gl3.size();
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
      if (gl3) gl3.tilt(cx, cy);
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
      if (gl3) gl3.pause(true);
      setTimeout(function () { if (cb) cb(); }, rm ? 0 : 400);
    }
    function twirl() {
      if (rm || !alive || leaving) return;
      try { if (opts.hap) opts.hap(); } catch (e) {}
      if (gl3) { gl3.kick(); return; }
      drop.classList.remove("wh-twirl"); void drop.offsetWidth; drop.classList.add("wh-twirl");
    }
    drop.addEventListener("animationend", function (e) { if (e.animationName === "whTwirl") drop.classList.remove("wh-twirl"); });
    sw.addEventListener("click", twirl);
    function onVis() { root.classList.toggle("wh-paused", !!D.hidden); if (gl3) gl3.pause(!!D.hidden || leaving); }
    D.addEventListener("visibilitychange", onVis);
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
      D.removeEventListener("visibilitychange", onVis);
      try { if (ro) ro.disconnect(); } catch (e) {}
      if (gl3) { gl3.destroy(); gl3 = null; }
      try { root.remove(); } catch (e) {}
    }
    return { destroy: destroy, leave: leave, el: root };
  }

  G.SMD_WELCOME = { enabled: enabled, glEnabled: glEnabled, mount: mount, css: css, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
