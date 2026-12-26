/* ink-capture.js: pen and finger strokes on a canvas (window.SMD_INK). Each point is [x, y, ms, pressure, tilt], in canvas units and in
 * milliseconds from the first touch, with the points the browser grouped between frames (coalesced) kept. Once a Pencil has touched the
 * canvas, fingers and the palm are ignored. Pressure is real only for a Pencil: pen() says which it was. */
(function (G) {
  "use strict";
  function attach(cv, o) {
    o = o || {}; var L = [], cur = null, id = null, t0 = null, pen = false, x = cv.getContext("2d"), raf = 0, bg = o.background || function () { x.fillStyle = "#fbfaf6"; x.fillRect(0, 0, cv.width, cv.height); };
    cv.style.touchAction = "none";
    function pt(e, b) { var a = Math.max(Math.abs(e.tiltX || 0), Math.abs(e.tiltY || 0)); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height, Math.max(0, Math.round((e.timeStamp - t0) * 10) / 10), e.pointerType === "pen" ? Math.round(e.pressure * 1000) / 1000 : 0, a]; }
    function take(e) {
      var b = cv.getBoundingClientRect(), l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; if (!l.length) l = [e];
      l.forEach(function (q) { var p = pt(q, b), z = cur[cur.length - 1]; if (z && p[2] <= z[2]) return; cur.push(p); if (o.point) o.point(p, cur); }); later();
    }
    function later() { if (!raf) raf = G.requestAnimationFrame(function () { raf = 0; paint(); }); }
    function line(l, col) { x.beginPath(); l.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else { x.moveTo(p[0], p[1]); x.lineTo(p[0] + 0.1, p[1]); } }); x.strokeStyle = col || "#1a1c24"; x.lineWidth = o.width || 6; x.lineCap = x.lineJoin = "round"; x.stroke(); }
    function paint(list, col) { bg(x); (list || L).forEach(function (l, i) { line(l, col ? col(i) : null); }); if (o.over) o.over(x); }
    function down(e) {
      if (id != null || (pen && e.pointerType !== "pen") || (e.pointerType === "mouse" && e.button)) return; e.preventDefault();
      if (e.pointerType === "pen" && !pen) { pen = true; } if (t0 == null) t0 = e.timeStamp; id = e.pointerId; try { cv.setPointerCapture(id); } catch (z) {}
      cur = []; L.push(cur); take(e); if (o.down) o.down(cur);
    }
    function move(e) { if (e.pointerId === id && cur) take(e); }
    function up(e) { if (e.pointerId !== id) return; id = null; var c = cur; cur = null; if (o.up) o.up(c); }
    cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); paint();
    return {
      strokes: function () { return L; }, pen: function () { return pen; }, paint: paint,
      undo: function () { if (cur) return; L.pop(); if (!L.length) t0 = null; paint(); }, clear: function () { if (cur) return; L = []; t0 = null; pen = false; paint(); },
      /* plays the strokes back at the speed they were drawn, or faster; done() at the end. Returns a stop function. */
      replay: function (speed, done) {
        var C = G.INK_CORE, end = C.total(L), s = null, h = 0, live = true; speed = speed || 1;
        (function f(now) { if (!live) return; if (now != null) { if (s == null) s = now; var t = (now - s) * speed; paint(C.at(L, t)); if (t >= end) { live = false; paint(); if (done) done(); return; } } h = G.requestAnimationFrame(f); })();
        return function () { live = false; G.cancelAnimationFrame(h); };
      },
      stop: function () { cv.removeEventListener("pointerdown", down); cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up); cv.removeEventListener("pointercancel", up); G.cancelAnimationFrame(raf); }
    };
  }
  G.SMD_INK = { attach: attach };
})(window);
