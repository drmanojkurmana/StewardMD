/* Otós Scope and Ear Lab model: vocal cord positions, and what is left, right, front and back on each kind of view.
   Pure logic, no DOM. ES5 UMD. Browser: window.OTOS_MODELS.scope. Rules: docs/otos/rules-scope.md.
   Larynx frame, seen from above: r = towards the patient's right, a = towards the front of the neck. Distances in mm.
   Screen frame: x right, y up. */
(function (root, factory) {
  var m = factory();
  if (typeof module === "object" && module.exports) module.exports = m;
  if (root) { root.OTOS_MODELS = root.OTOS_MODELS || {}; root.OTOS_MODELS[m.id] = m; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  /* A camera looking down cannot mirror: if the front is up, the patient's right is on the right.
     camera  : scope passed from the front of a sitting patient. The tip tilts down, so the front is at the bottom.
     mirror  : laryngeal mirror. One reflection, so the front is at the top and the patient's right stays on the left.
     theatre : surgeon at the head of a lying patient. */
  var VIEWS = { camera: { x: -1, y: -1 }, mirror: { x: -1, y: 1 }, theatre: { x: 1, y: 1 } };
  function toScreen(view, r, a) { var v = VIEWS[view]; return { x: v.x * r, y: v.y * a }; }
  function mirrored(view) { var v = VIEWS[view]; return v.x * v.y < 0; }

  var REST = { abducted: 7, intermediate: 3.5, paramedian: 1.3, median: 0.2 };    // vocal process from the midline
  /* cords(draw, mode, t): where each vocal process sits. mode "breathe" | "say" (phonation). t in seconds.
     A fixed cord does not move with either. In a one-sided palsy the good cord comes just across the midline to meet it. */
  function cords(draw, mode, t) {
    var breath = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI / 3.6), out = {};
    ["R", "L"].forEach(function (s) {
      var c = draw["cord" + s], o = draw["cord" + (s === "R" ? "L" : "R")], rest = REST[c.rest];
      if (mode === "say") out[s] = c.phon === "fixed" ? rest : o.phon === "fixed" ? -0.35 : draw.gap === "incomplete" ? 0.6 : draw.gap === "hourglass" ? 0.7 : 0.12; // nodules and polyps meet first and hold the rest apart
      else out[s] = c.phon === "fixed" ? rest : c.rest === "abducted" ? rest * (0.72 + 0.34 * breath) : rest;
    });
    out.gap = out.R + out.L;
    return out;
  }
  // Is the airway narrow at rest? Under about 4 mm at the widest point.
  function narrow(draw) { return cords(draw, "breathe", 0.9).gap < 4; }

  /* Ear drum clock: positions are given for the RIGHT ear as the examiner sees it. The left ear is its mirror image. */
  function clock(side, clockR) { return side === "R" ? clockR : clockR === 12 ? 12 : 12 - clockR; }
  function drumXY(side, clockR, r) { var a = clockR / 12 * 2 * Math.PI, x = Math.sin(a) * r; return { x: side === "R" ? x : -x, y: Math.cos(a) * r }; }
  // Pull the pinna up and back in an adult, down and back in an infant or toddler.
  function pull(age) { return age < 3 ? "down" : "up"; }

  return { id: "scope", kind: "lab", review: "ai_drafted", VIEWS: VIEWS, REST: REST, toScreen: toScreen, mirrored: mirrored, cords: cords, narrow: narrow, clock: clock, drumXY: drumXY, pull: pull };
});
