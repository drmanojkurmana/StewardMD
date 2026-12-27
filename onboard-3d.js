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
  var READY_MS = 12000, SRC = "/onboard-3d.html?v=ob3d2-capsule1", ROLES = ["student", "intern", "resident", "consultant", "mo", "clinic"];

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
  // Exact StewardMD mark (traced outlines, same source as vault src/logo.js), filled bottom-up
  // with luminous liquid. CSS/SVG animation only: it keeps moving while the frame builds models.
  var MARK_PATH = "M-0.308,-2.585L-0.444,-2.622L-0.591,-2.646L-0.664,-2.650L-0.849,-2.647L-1.024,-2.619L-1.124,-2.591L-1.238,-2.553L-1.371,-2.490L-1.459,-2.438L-1.550,-2.377L-1.667,-2.284L-1.727,-2.225L-1.823,-2.114L-1.924,-1.967L-2.005,-1.814L-2.057,-1.688L-2.105,-1.517L-2.126,-1.397L-2.127,-1.121L-2.109,-0.990L-2.087,-0.899L-2.045,-0.764L-1.990,-0.638L-1.901,-0.488L-1.805,-0.369L-1.636,-0.214L-1.240,0.182L-1.225,0.188L-1.193,0.173L-1.155,0.135L-1.137,0.126L-0.981,-0.009L-0.940,-0.035L-0.925,-0.056L-0.925,-0.071L-0.975,-0.129L-1.504,-0.655L-1.532,-0.690L-1.591,-0.781L-1.648,-0.905L-1.689,-1.022L-1.710,-1.134L-1.710,-1.363L-1.688,-1.470L-1.639,-1.611L-1.606,-1.688L-1.537,-1.805L-1.463,-1.893L-1.362,-1.993L-1.271,-2.062L-1.191,-2.111L-1.124,-2.143L-1.033,-2.177L-0.942,-2.202L-0.827,-2.221L-0.632,-2.220L-0.520,-2.200L-0.397,-2.162L-0.282,-2.111L-0.170,-2.042L-0.082,-1.967L0.423,-1.457L0.444,-1.445L0.473,-1.445L0.494,-1.454L0.523,-1.484L0.737,-1.639L0.767,-1.666L0.773,-1.678L0.764,-1.704L0.275,-2.193L0.181,-2.299L0.085,-2.378L0.000,-2.438L-0.182,-2.534Z M2.327,-0.849L2.292,-0.890L2.200,-0.977L2.099,-1.058L2.024,-1.108L1.874,-1.183L1.757,-1.227L1.680,-1.247L1.445,-1.284L1.344,-1.284L1.125,-1.249L0.933,-1.191L0.851,-1.153L0.757,-1.100L0.648,-1.021L0.355,-0.770L0.048,-0.516L-0.053,-0.423L-0.187,-0.317L-0.422,-0.112L-0.915,0.292L-1.357,0.665L-1.443,0.715L-1.513,0.740L-1.570,0.755L-1.653,0.762L-1.736,0.762L-1.829,0.749L-1.924,0.711L-1.983,0.673L-2.015,0.670L-2.120,0.743L-2.245,0.849L-2.321,0.902L-2.333,0.920L-2.333,0.931L-2.306,0.961L-2.250,1.002L-2.096,1.087L-2.002,1.124L-1.849,1.158L-1.711,1.171L-1.601,1.166L-1.451,1.140L-1.301,1.093L-1.160,1.021L-1.037,0.931L-0.930,0.836L-0.607,0.568L-0.436,0.416L-0.217,0.238L0.043,0.015L0.150,-0.069L0.295,-0.197L0.517,-0.378L0.595,-0.450L0.711,-0.539L0.883,-0.690L0.994,-0.768L1.062,-0.802L1.202,-0.851L1.309,-0.873L1.478,-0.873L1.636,-0.837L1.736,-0.799L1.830,-0.749L1.968,-0.640L2.004,-0.605L2.027,-0.602L2.327,-0.834Z M1.140,-0.341L1.125,-0.341L1.099,-0.323L0.975,-0.209L0.846,-0.103L0.834,-0.088L0.834,-0.068L0.881,-0.015L1.099,0.198L1.215,0.303L1.733,0.821L1.801,0.918L1.832,0.977L1.871,1.080L1.907,1.219L1.917,1.285L1.916,1.418L1.891,1.563L1.851,1.692L1.810,1.777L1.761,1.854L1.689,1.943L1.601,2.030L1.478,2.118L1.401,2.158L1.254,2.208L1.149,2.227L0.997,2.227L0.851,2.202L0.739,2.165L0.654,2.124L0.495,2.010L-0.194,1.322L-0.200,1.301L-0.197,1.284L-0.167,1.254L-0.141,1.240L-0.095,1.193L-0.009,1.122L0.056,1.059L0.541,0.640L0.541,0.620L0.502,0.567L0.320,0.382L0.300,0.370L0.285,0.370L0.264,0.379L0.148,0.470L0.068,0.549L-0.275,0.836L-0.536,1.066L-0.617,1.144L-0.787,1.290L-0.784,1.313L-0.701,1.401L0.239,2.339L0.322,2.402L0.422,2.466L0.595,2.552L0.689,2.588L0.821,2.624L0.925,2.640L1.043,2.649L1.227,2.640L1.334,2.619L1.484,2.577L1.611,2.521L1.716,2.463L1.857,2.362L1.926,2.303L2.026,2.193L2.096,2.102L2.145,2.027L2.223,1.883L2.277,1.736L2.311,1.601L2.331,1.485L2.331,1.230L2.306,1.088L2.268,0.947L2.243,0.877L2.142,0.677L2.048,0.552L1.663,0.166L1.491,0.007L1.341,-0.150Z";
  function showLoader() {
    if (!D.getElementById("smdOb3dLoaderCss")) {
      var st = D.createElement("style"); st.id = "smdOb3dLoaderCss";
      st.textContent =
        "@property --smdPct{syntax:'<integer>';initial-value:0;inherits:false}" +
        "@keyframes smdOb3dFill{0%{transform:translateY(102%)}55%{transform:translateY(38%)}100%{transform:translateY(10%)}}" +
        "@keyframes smdOb3dCount{0%{--smdPct:0}55%{--smdPct:62}100%{--smdPct:90}}" +
        "@keyframes smdOb3dGlow{0%{opacity:.25;transform:scale(.82)}100%{opacity:.85;transform:scale(1.12)}}" +
        "@keyframes smdOb3dWave{from{transform:translateX(0)}to{transform:translateX(-2.55px)}}" +
        "@keyframes smdOb3dSweep{0%{transform:translateX(-160%) skewX(-16deg);opacity:0}18%{opacity:1}55%,100%{transform:translateX(280%) skewX(-16deg);opacity:0}}" +
        "@keyframes smdOb3dBreathe{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}" +
        "#smdOb3dLoader .stage{animation:smdOb3dBreathe 3.6s ease-in-out infinite;will-change:transform}" +
        "#smdOb3dLoader .glow{animation:smdOb3dGlow 6s cubic-bezier(.22,.61,.21,1) forwards;will-change:transform,opacity}" +
        "#smdOb3dLoader .fill{animation:smdOb3dFill 6s cubic-bezier(.22,.61,.21,1) forwards;will-change:transform}" +
        "#smdOb3dLoader .wave{animation:smdOb3dWave 1.5s linear infinite;will-change:transform}" +
        "#smdOb3dLoader .sweep{animation:smdOb3dSweep 3.4s ease-in-out infinite;will-change:transform,opacity}" +
        "#smdOb3dLoader .pct{counter-reset:smdPct var(--smdPct);animation:smdOb3dCount 6s cubic-bezier(.22,.61,.21,1) forwards}" +
        "#smdOb3dLoader .pct::after{content:counter(smdPct) '%'}" +
        "#smdOb3dLoader.done .fill{animation:none;transform:translateY(0);transition:transform .38s cubic-bezier(.22,.61,.21,1)}" +
        "#smdOb3dLoader.done .pct{animation:none;--smdPct:100}" +
        "#smdOb3dLoader.done .stage{animation:smdOb3dSettle .55s cubic-bezier(.22,.61,.21,1)}" +
        "@keyframes smdOb3dSettle{0%{transform:scale(1)}35%{transform:scale(1.045)}100%{transform:scale(1)}}" +
        "#smdOb3dLoader.done .glow{animation:none;opacity:1;transform:scale(1.22);transition:all .45s ease}" +
        "@media (prefers-reduced-motion:reduce){#smdOb3dLoader .stage,#smdOb3dLoader .sweep,#smdOb3dLoader .wave{animation:none}}";
      D.head.appendChild(st);
    }
    loader = D.createElement("div"); loader.id = "smdOb3dLoader";
    loader.setAttribute("role", "status"); loader.setAttribute("aria-live", "polite"); loader.setAttribute("aria-label", "Loading the 3D tour");
    loader.style.cssText = "position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fffaf0;text-align:center;padding:32px;font-family:inherit;transition:opacity .35s ease;background:linear-gradient(180deg,#052b28 0%,#0a4a44 36%,#14665c 60%,#9fc4ba 84%,#f3ead8 100%)";
    var svg = "<svg width='132' height='150' viewBox='-2.55 -2.85 5.1 5.7' aria-hidden='true' style='display:block;overflow:visible;filter:drop-shadow(0 18px 28px rgba(2,26,24,.45))'>" +
      "<defs><clipPath id='smdMarkClip'><path d='" + MARK_PATH + "'/></clipPath>" +
      "<linearGradient id='smdFillGrad' x1='0' y1='1' x2='0' y2='0'><stop offset='0' stop-color='#b45309'/><stop offset='.45' stop-color='#f59e0b'/><stop offset='.82' stop-color='#fbbf24'/><stop offset='1' stop-color='#fef3c7'/></linearGradient>" +
      "<linearGradient id='smdGlass' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='rgba(255,255,255,.34)'/><stop offset='.45' stop-color='rgba(255,255,255,.05)'/><stop offset='1' stop-color='rgba(255,255,255,0)'/></linearGradient></defs>" +
      "<path d='" + MARK_PATH + "' fill='rgba(255,250,240,.10)'/>" +
      "<g clip-path='url(#smdMarkClip)'><g class='fill'>" +
      "<rect x='-2.6' y='-2.7' width='5.2' height='5.75' fill='url(#smdFillGrad)'/>" +
      "<g class='wave'><path d='M-5.15,-2.7 q.64,-.14 1.28,0 t1.28,0 t1.28,0 t1.28,0 t1.28,0 t1.28,0 t1.28,0 t1.28,0 V-2.5 H-5.15 Z' fill='rgba(254,243,199,.95)'/></g>" +
      "</g><rect x='-2.55' y='-2.85' width='5.1' height='5.7' fill='url(#smdGlass)'/></g>" +
      "<path d='" + MARK_PATH + "' fill='none' stroke='rgba(255,250,240,.85)' stroke-width='.04'/></svg>";
    loader.innerHTML =
      "<div style='position:absolute;top:calc(env(safe-area-inset-top,0px) + 34px);left:0;right:0;font-size:13px;font-weight:700;letter-spacing:3.2px;text-transform:uppercase;opacity:.92'>StewardMD</div>" +
      "<div class='stage' style='position:relative;display:flex;flex-direction:column;align-items:center'>" +
      "<div class='glow' style='position:absolute;top:-46px;width:300px;height:300px;border-radius:50%;background:radial-gradient(circle,rgba(251,191,36,.42) 0%,rgba(245,158,11,.16) 42%,transparent 68%);pointer-events:none'></div>" +
      "<div style='position:relative;overflow:hidden;border-radius:28px;padding:6px 10px'><div class='sweep' style='position:absolute;top:0;bottom:0;width:38%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.20),transparent);pointer-events:none;z-index:1'></div>" + svg + "</div>" +
      "<div class='pct' style='margin-top:26px;font-size:40px;font-weight:650;line-height:1;font-variant-numeric:tabular-nums;letter-spacing:.4px;text-shadow:0 2px 14px rgba(2,26,24,.35)'></div>" +
      "<div style='margin-top:12px;font-size:15.5px;font-weight:600;letter-spacing:.2px'>Preparing your 3D tour</div>" +
      "<div data-slow style='margin-top:6px;font-size:13px;opacity:.8;max-width:260px;line-height:1.45'>Building your capsule and tools.</div>" +
      "<button type='button' data-skip style='display:none;margin-top:18px;padding:11px 20px;border-radius:99px;border:1px solid rgba(255,250,240,.55);background:rgba(255,250,240,.10);color:#fffaf0;font-size:14.5px;font-weight:600'>Continue without 3D</button></div>";
    loader.querySelector("[data-skip]").addEventListener("click", function () { end(null); });
    box.appendChild(loader);
    slowTimer = G.setTimeout(function () {
      if (!loader) return;
      var s = loader.querySelector("[data-slow]"); if (s) s.textContent = "Still loading. You can keep waiting, or continue without the 3D tour.";
      var b = loader.querySelector("[data-skip]"); if (b) b.style.display = "block";
    }, 6500);
  }
  function hideLoader() {
    G.clearTimeout(slowTimer);
    if (loader) { var l = loader; loader = null; l.classList.add("done"); l.style.pointerEvents = "none";
      G.setTimeout(function () { l.style.opacity = "0"; }, 400);
      G.setTimeout(function () { l.remove(); }, 760); }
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
