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
  // A frame gets no safe areas of its own, so they are measured here.
  function insets() {
    var p = D.createElement("div"); p.style.cssText = "zoom:" + (unzoom() || 1) + ";position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)";
    D.body.appendChild(p); var c = G.getComputedStyle(p), r = { top: parseFloat(c.paddingTop) || 0, bottom: parseFloat(c.paddingBottom) || 0 }; p.remove(); return r;
  }
  function close() {
    G.clearTimeout(timer); if (watch) { watch.disconnect(); watch = null; }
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
        ready: function () { up = true; G.clearTimeout(timer); try { frame.contentWindow.focus(); } catch (e) {} },
        done: function (d) { end(clean(d)); },
        fail: function () { end(null); }
      };
      frame = D.createElement("iframe"); frame.title = "Set up StewardMD"; frame.style.cssText = "display:block;width:100%;height:100%;border:0";
      frame.onload = function () { try { frame.contentWindow.addEventListener("error", function () { if (!up) end(null); }); } catch (e) { end(null); } };
      frame.onerror = function () { end(null); };
      timer = G.setTimeout(function () { if (!up) end(null); }, READY_MS);
      frame.src = SRC; box.appendChild(frame); D.body.appendChild(box); fit();
      if (G.MutationObserver) { watch = new G.MutationObserver(fit); watch.observe(D.documentElement, { attributes: true, attributeFilter: ["style"] }); }
    });
  }
  // Android back: one step back inside; false when there is nothing to go back to.
  function back() { try { return !!(frame && frame.contentWindow.SMD_OB3D_BACK && frame.contentWindow.SMD_OB3D_BACK()); } catch (e) { return false; } }

  G.SMD_OB3D = { can: can, open: open, close: function () { settle = null; close(); }, back: back, active: function () { return !!box; }, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
