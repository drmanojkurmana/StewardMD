/* head-nav.js: two nods or two shakes in SURGX operative steps and in EndoScribe (window.SMD_HEADNAV). Flag smd_head_motion, off by default.
 * SURGX: two nods show the next step, two shakes the one before. It only moves the page: it never ticks, signs or saves anything.
 * EndoScribe: two nods press the shutter, the same captureNow() the spoken "photo" command runs. Two shakes do nothing there.
 * One button turns it on and off, so a head movement never acts on a screen the doctor did not arm. */
(function (G) {
  "use strict";
  var D = G.document, btn = null, det = null, seen = false, mode = "", timer = 0, idx = -1, ctx = null;
  function on() { return !!(G.SMD_ACC_FLAGS && G.SMD_ACC_FLAGS.on("smd_head_motion")); }
  function where() { if (D.querySelector('.erp-shutter[data-act="capture"]')) return "endo"; return D.querySelector("#surgxScroll .sgx-step") ? "surgx" : ""; }
  function beep(up) { try { ctx = ctx || new (G.AudioContext || G.webkitAudioContext)(); var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.frequency.value = up ? 880 : 520; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16); o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.18); } catch (e) {} }
  function steps() { return Array.prototype.slice.call(D.querySelectorAll("#surgxScroll .sgx-step")); }
  function here(list) { if (idx >= 0 && idx < list.length && list[idx].classList.contains("head-here")) return idx; for (var i = 0; i < list.length; i++) if (list[i].getBoundingClientRect().bottom > 140) return i - 1; return list.length - 1; }
  function act(g) {
    if (mode === "endo") { if (g === "nod") { var b = D.querySelector('.erp-shutter[data-act="capture"]'); if (b) { beep(true); b.click(); } } return; }
    var list = steps(); if (!list.length) return; var i = here(list) + (g === "nod" ? 1 : -1); i = Math.max(0, Math.min(list.length - 1, i));
    list.forEach(function (x, k) { x.classList.toggle("head-here", k === i); }); idx = i; beep(g === "nod");
    list[i].scrollIntoView({ block: "start", behavior: G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  function label(t) { btn.textContent = t; btn.setAttribute("aria-label", t); }
  function disarm(why) { det = null; if (btn) { btn.setAttribute("aria-pressed", "false"); label(why && why !== "stopped" && why !== "replaced" ? "Head control stopped. Tap to start again" : "Head control"); } }
  function arm() {
    mode = where(); idx = -1; det = G.HEAD_GESTURE.detector(act);
    G.SMD_HEAD.start(function (m) { if (det) det.add(m); }, disarm).then(function () { btn.setAttribute("aria-pressed", "true"); label(mode === "endo" ? "Head control on: two nods take a photo" : "Head control on: two nods next, two shakes back"); }, function () { disarm(); label("AirPods motion is not available"); });
  }
  function look() {
    var w = on() && seen ? where() : "";
    if (!w) { if (btn) { if (det) G.SMD_HEAD.stop(); btn.remove(); btn = null; } mode = ""; return; }
    if (w !== mode && det) G.SMD_HEAD.stop();
    if (!btn) { btn = D.createElement("button"); btn.type = "button"; btn.id = "smdHeadNav"; btn.setAttribute("aria-pressed", "false"); btn.style.cssText = "position:fixed;left:12px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:10005;min-height:48px;max-width:72vw;padding:10px 16px;border-radius:24px;border:1px solid #7db2ff;background:#101317;color:#fff;font-size:15px;font-weight:600"; label("Head control"); btn.addEventListener("click", function (e) { e.stopPropagation(); if (det) G.SMD_HEAD.stop(); else arm(); }); D.body.appendChild(btn); }
    mode = w;
  }
  function boot() { if (!on() || timer) return; G.SMD_HEAD.status().then(function (s) { seen = !!(s && s.supported); if (seen) timer = G.setInterval(look, 700); }); }
  G.SMD_HEADNAV = { boot: boot, act: act, _look: look };
  if (D.readyState === "complete") boot(); else G.addEventListener("load", boot);
})(window);
