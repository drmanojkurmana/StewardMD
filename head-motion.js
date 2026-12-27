/* head-motion.js: AirPods motion for the web layer (window.SMD_HEAD). iPhone and iPad only: local-plugins/capacitor-head-motion.
 * start(cb) streams {t, g, w, att, where}; one user at a time. The stream stops when the caller stops, the app goes to the background,
 * a call or another sound session takes over (the plugin says so) or the AirPods leave the ear. Support is asked at run time. */
(function (G) {
  "use strict";
  var cur = null, subs = [];
  function plugin() { try { var C = G.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.getPlatform() === "ios" && C.Plugins && C.Plugins.HeadMotion || null; } catch (e) { return null; } }
  function status() { var p = G.SMD_HEAD._fake || plugin(); return p ? Promise.resolve(p.status()).then(null, function () { return { supported: false }; }) : Promise.resolve({ supported: false }); }
  function off() { subs.splice(0).forEach(function (s) { try { s.remove(); } catch (e) {} }); }
  function stop(why) {
    if (!cur) return; var c = cur, p = G.SMD_HEAD._fake || plugin(); cur = null; off(); if (p) try { Promise.resolve(p.stop()).then(null, function () {}); } catch (e) {}
    if (c.end) c.end(why || "stopped");
  }
  function start(onSample, onEnd) {
    stop("replaced"); var p = G.SMD_HEAD._fake || plugin(); if (!p) return Promise.reject(new Error("unsupported"));
    var me = cur = { end: onEnd };
    function on(name, fn) { return Promise.resolve(p.addListener(name, function (x) { if (cur === me) fn(x || {}); })).then(function (h) { if (cur === me) subs.push(h); else if (h && h.remove) h.remove(); }); }
    return Promise.all([
      on("motion", function (m) { onSample({ t: m.t, g: [m.g.x, m.g.y, m.g.z], w: [m.r.x, m.r.y, m.r.z], att: m.q, where: m.where }); }),
      on("connection", function (c) { if (!c.connected) stop(c.reason || "disconnected"); })
    ]).then(function () { return p.start({ hz: 50 }); }).then(null, function (e) { if (cur === me) { cur = null; off(); } throw e; });
  }
  if (G.document) G.document.addEventListener("visibilitychange", function () { if (G.document.hidden) stop("background"); });
  G.SMD_HEAD = { status: status, start: start, stop: function () { stop("stopped"); }, active: function () { return !!cur; }, _fake: null };
})(window);
