/* StewardMD 3D onboarding, the app's side (onboard-3d.js). window.SMD_OB3D. ES5, no library.
   Owner, 2026-12-26: "merge ship it". The page itself is onboard-3d.html (one offline file, built from
   vault/design/onboarding-3d by build.mjs; never edit it by hand). It opens in a frame of its own, so neither side's
   styles or scripts can touch the other, and it takes the place of the "Who are you?", story and toolkit steps of
   onboard-v2.js. It hands back { role, specialty, first, tools } (tools are home.js acts) and leaves.
   Before sign-in the "Sign in" pill of onboard-v2.js stays on top of it, as on every other screen.

   Falls back to the steps it replaces, so nobody is ever stuck: switched off, no WebGL 2, a phone with little memory,
   reduced motion, not ready within READY_MS, an error before it is ready, or a lost graphics context that stays lost.
   Flag smd_ob3d, default ON: localStorage "0" or ?ob3d=0 turns it off, "1" or ?ob3d=1 forces it on. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);
  var READY_MS = 12000, SRC = "/onboard-3d.html?v=ob3d1", ROLES = ["student", "intern", "resident", "consultant", "mo", "clinic"];

  // on: the flag ("1", "0" or null). env: { webgl2, memory (GB, or undefined when the phone does not say), still }.
  function allowed(on, env) {
    if (on === "0") return false;
    if (!env.webgl2) return false;
    if (on === "1") return true;
    return !(env.memory && env.memory < 3) && !env.still;
  }
  // Nothing from the frame is trusted as it comes: a known role, a short text, plain act ids.
  function clean(d) {
    if (!d || ROLES.indexOf(d.role) < 0) return null;
    var act = function (a) { return typeof a === "string" && /^[a-z0-9]{2,24}$/.test(a); };
    return { role: d.role, specialty: typeof d.specialty === "string" && d.specialty.length < 60 ? d.specialty : null, first: act(d.first) ? d.first : null,
      tools: (d.tools && d.tools.length ? [].slice.call(d.tools) : []).filter(act).slice(0, 12), other: d.other === true };
  }
  var PURE = { allowed: allowed, clean: clean, ROLES: ROLES };
  if (NODE) { module.exports = PURE; return; }

  var D = G.document, box = null, frame = null, timer = 0, settle = null, gl = null;
  function flag() {
    try { var q = (G.location.search.match(/[?&]ob3d=([^&]+)/) || [])[1]; if (q != null) return q === "0" ? "0" : "1"; return G.localStorage.getItem("smd_ob3d"); } catch (e) { return null; }
  }
  function webgl2() {
    if (gl !== null) return gl;
    try { var x = D.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }); gl = !!x; var l = x && x.getExtension("WEBGL_lose_context"); if (l) l.loseContext(); } catch (e) { gl = false; }
    return gl;
  }
  function can() {
    var f = flag(), still = false; if (f === "0") return false;
    try { still = G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
    return allowed(f, { webgl2: webgl2(), memory: G.navigator && G.navigator.deviceMemory, still: still });
  }
  // The Display setting shrinks or grows the whole page (home.js: documentElement.style.zoom). Safari does not pass that on
  // into a frame, which then comes out too large for its box, so it is cancelled on ours (as fig-viewer.js does).
  function unzoom() { var z = parseFloat(D.documentElement.style.zoom) || 1; return z === 1 ? "" : String(1 / z); }
  var watch = null;
  function fit() { if (box) box.style.zoom = unzoom(); }
  // Loader (owner, 2026-12-27): the 3D page builds its models on its own thread, which can freeze
  // anything drawn inside the frame. This overlay lives in the app page instead and animates with
  // transform/opacity only, so the compositor keeps it moving while the frame is busy. It is shown
  // before the frame starts loading and removed when the page reports its first real frame (ready).
  // After a few seconds it offers "Continue without 3D", which runs the steps this replaces; the
  // READY_MS timeout below does the same on its own, so nobody is ever stuck on a frozen model.
  var loader = null, slowTimer = 0;
  function showLoader() {
    if (!D.getElementById("smdOb3dLoaderCss")) {
      var st = D.createElement("style"); st.id = "smdOb3dLoaderCss";
      st.textContent = "@keyframes smdOb3dSpin{to{transform:rotate(360deg)}}" +
        "@keyframes smdOb3dBar{0%{transform:translateX(-110%)}100%{transform:translateX(320%)}}" +
        "@keyframes smdOb3dPulse{0%,100%{opacity:.55}50%{opacity:1}}" +
        "#smdOb3dLoader .ring{width:54px;height:54px;border-radius:50%;border:5px solid rgba(255,250,240,.22);border-top-color:#fffaf0;animation:smdOb3dSpin .9s linear infinite;will-change:transform}" +
        "#smdOb3dLoader .bar{width:168px;height:5px;border-radius:99px;background:rgba(255,250,240,.18);overflow:hidden}" +
        "#smdOb3dLoader .bar i{display:block;width:38%;height:100%;border-radius:99px;background:#fffaf0;animation:smdOb3dBar 1.25s ease-in-out infinite;will-change:transform}" +
        "#smdOb3dLoader .sub{animation:smdOb3dPulse 1.6s ease-in-out infinite;will-change:opacity}" +
        "@media (prefers-reduced-motion:reduce){#smdOb3dLoader .ring,#smdOb3dLoader .bar i,#smdOb3dLoader .sub{animation:none}}";
      D.head.appendChild(st);
    }
    loader = D.createElement("div"); loader.id = "smdOb3dLoader";
    loader.setAttribute("role", "status"); loader.setAttribute("aria-live", "polite"); loader.setAttribute("aria-label", "Loading the 3D tour");
    loader.style.cssText = "position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#0b3b3a;color:#fffaf0;text-align:center;padding:32px;font-family:inherit;transition:opacity .3s ease";
    loader.innerHTML = "<div style=\"font-size:21px;font-weight:700;letter-spacing:.2px\">StewardMD</div>" +
      "<div class=\"ring\" aria-hidden=\"true\"></div>" +
      "<div style=\"font-size:16px;font-weight:600\">Preparing your 3D tour</div>" +
      "<div class=\"bar\" aria-hidden=\"true\"><i></i></div>" +
      "<div class=\"sub\" data-slow style=\"font-size:13.5px;opacity:.75;max-width:280px;line-height:1.45\">Building the capsule and your tools. This takes a few seconds on slower phones.</div>" +
      "<button type=\"button\" data-skip style=\"display:none;margin-top:6px;padding:11px 20px;border-radius:99px;border:1px solid rgba(255,250,240,.45);background:transparent;color:#fffaf0;font-size:14.5px;font-weight:600\">Continue without 3D</button>";
    loader.querySelector("[data-skip]").addEventListener("click", function () { end(null); });
    box.appendChild(loader);
    slowTimer = G.setTimeout(function () {
      if (!loader) return;
      var s = loader.querySelector("[data-slow]"); if (s) s.textContent = "Still loading. You can keep waiting, or continue without the 3D tour.";
      var b = loader.querySelector("[data-skip]"); if (b) b.style.display = "block";
    }, 4500);
  }
  function hideLoader() {
    G.clearTimeout(slowTimer);
    if (loader) { var l = loader; loader = null; l.style.opacity = "0"; l.style.pointerEvents = "none"; G.setTimeout(function () { l.remove(); }, 320); }
  }
  // A frame gets no safe areas of its own, so they are measured here.
  function insets() {
    var p = D.createElement("div"); p.style.cssText = "zoom:" + (unzoom() || 1) + ";position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)";
    D.body.appendChild(p); var c = G.getComputedStyle(p), r = { top: parseFloat(c.paddingTop) || 0, bottom: parseFloat(c.paddingBottom) || 0 }; p.remove(); return r;
  }
  function close() {
    G.clearTimeout(timer); G.clearTimeout(slowTimer); loader = null; if (watch) { watch.disconnect(); watch = null; }
    if (box) {
      var b = box, f = frame; box = frame = null; try { delete G.SMD_OB3D_HOST; } catch (e) { G.SMD_OB3D_HOST = null; }
      b.style.pointerEvents = "none"; b.style.opacity = "0";
      G.setTimeout(function () { try { f.src = "about:blank"; } catch (e) {} b.remove(); }, 380);   // the blank page gives the graphics memory back at once
    }
  }
  function end(v) { var s = settle; settle = null; close(); if (s) s(v); }
  // open({ pre }) -> Promise of the cleaned answer, or null when the steps it replaces should run instead.
  function open(o) {
    if (box) return Promise.resolve(null);
    return new Promise(function (resolve) {
      settle = resolve;
      box = D.createElement("div"); box.id = "smdOb3d"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Set up StewardMD");
      box.style.cssText = "position:fixed;inset:0;z-index:2147482100;background:#0b3b3a;transition:opacity .35s ease";
      var up = false;
      G.SMD_OB3D_HOST = {
        pre: !!(o && o.pre), insets: insets,
        haptics: function () { return G.SMD_HAPTICS || null; },
        ready: function () { up = true; G.clearTimeout(timer); hideLoader(); try { frame.contentWindow.focus(); } catch (e) {} },
        done: function (d) { end(clean(d)); },
        fail: function () { end(null); }
      };
      frame = D.createElement("iframe"); frame.title = "Set up StewardMD"; frame.style.cssText = "display:block;width:100%;height:100%;border:0";
      frame.onload = function () { try { frame.contentWindow.addEventListener("error", function () { if (!up) end(null); }); } catch (e) { end(null); } };
      frame.onerror = function () { end(null); };
      timer = G.setTimeout(function () { if (!up) end(null); }, READY_MS);
      box.appendChild(frame); D.body.appendChild(box); fit(); showLoader(); frame.src = SRC;
      if (G.MutationObserver) { watch = new G.MutationObserver(fit); watch.observe(D.documentElement, { attributes: true, attributeFilter: ["style"] }); }
    });
  }
  // Android back: one step back inside; false when there is nothing to go back to.
  function back() { try { return !!(frame && frame.contentWindow.SMD_OB3D_BACK && frame.contentWindow.SMD_OB3D_BACK()); } catch (e) { return false; } }

  G.SMD_OB3D = { can: can, open: open, close: function () { settle = null; close(); }, back: back, active: function () { return !!box; }, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
