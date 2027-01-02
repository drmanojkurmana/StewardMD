/* Otós Hearing Lab model: one hidden ear state drives every test, so the audiogram, tuning forks and tympanogram can
   never disagree. Pure logic, no DOM. ES5 UMD. Browser: window.OTOS_MODELS.hearing. Rules: docs/otos/rules-hearing.md.
   Ear (otos/hearing/cases.json): bc and ac true thresholds in dB HL, NONE (130) = no response, tymp {type, peak, sa, ecv},
   reflex, sds. A tone reaches a cochlea by air (AC level less that ear's air-bone gap) or through the skull
   (interaural attenuation, IA). Masking noise follows the same two paths, which is what makes under- and overmasking. */
(function (root, factory) {
  var m = factory();
  if (typeof module === "object" && module.exports) module.exports = m;
  if (root) { root.OTOS_MODELS = root.OTOS_MODELS || {}; root.OTOS_MODELS[m.id] = m; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  var AC_F = [250, 500, 1000, 2000, 4000, 8000], BC_F = [250, 500, 1000, 2000, 4000];
  var NONE = 130;
  var IA = { supra: 40, insert: 55 };                                       // BSA 2018 minimum values (H13)
  var OE = { supra: { 250: 15, 500: 15, 1000: 5 }, insert: {} };            // occlusion effect (H16)
  var AC_MAX = { 250: 105, 500: 110, 1000: 120, 2000: 120, 4000: 120, 8000: 100 };
  var BC_MAX = { 250: 45, 500: 65, 1000: 70, 2000: 70, 4000: 70 };
  var NOISE_MAX = 100;
  var RINNE_GAP = 20;                                                       // gap at 500 Hz read as Rinne negative (H9)
  var DEAD = 90;                                                            // no useful hearing for a fork at 500 Hz (H12)

  function other(e) { return e === "R" ? "L" : "R"; }
  function bcOf(ear, f) { return ear.bc[f] != null ? ear.bc[f] : Math.min(NONE, ear.ac[f] - gapOf(ear, 4000)); } // 8000 Hz: no BC test, take the 4000 Hz gap
  function gapOf(ear, f) { return ear.bc[f] == null ? gapOf(ear, 4000) : ear.bc[f] >= NONE ? 0 : Math.max(0, ear.ac[f] - ear.bc[f]); }
  function ceil5(x) { return Math.ceil(x / 5 - 1e-9) * 5; }

  /* The level at which the patient presses the button.
     t: {ear, route: "ac"|"bc", f, phone: "supra"|"insert", mask: null or dB of narrow-band noise in the other ear}.
     Returns {level, by: "test"|"other"|"none"}: by "other" is cross-hearing (a shadow response). */
  function response(c, t) {
    var te = c[t.ear], ne = c[other(t.ear)], f = t.f, ia = IA[t.phone || "supra"], m = t.mask;
    var tb = bcOf(te, f), nb = bcOf(ne, f), ng = gapOf(ne, f), tg = gapOf(te, f);
    if (m != null) {
      nb = Math.max(nb, m - ng);                       // noise at the masked cochlea, after its own conductive loss
      tb = Math.max(tb, m - ia);                       // noise that crosses the skull raises the test cochlea: overmasking
    }
    var own, cross;
    if (t.route === "bc") {
      // Covering the masked ear boosts low bone-conducted tones in it, unless it already has a conductive loss.
      var oe = m != null && ng < 10 ? (OE[t.phone || "supra"][f] || 0) : 0;
      own = tb; cross = nb - oe;
    } else { own = tb >= NONE ? NONE : tb + tg; cross = nb + ia; }
    if (te.bc[f] >= NONE || (te.bc[f] == null && te.ac[f] >= NONE)) own = NONE;
    if ((ne.bc[f] != null ? ne.bc[f] : ne.ac[f]) >= NONE) cross = NONE;
    var lv = ceil5(Math.min(own, cross)), max = (t.route === "bc" ? BC_MAX : AC_MAX)[f];
    if (lv > max) return { level: null, by: "none" };
    return { level: Math.max(-10, lv), by: cross < own ? "other" : "test" };
  }
  function hears(c, t, level) { var r = response(c, t); return r.level != null && level >= r.level; }

  /* BSA 2018 rules (H14) from what the examiner has on paper: unmasked results only. un = {ac:{R,L}, bc: level}. */
  function maskNeeded(un, ear, route, phone) {
    var ia = IA[phone || "supra"], a = un.ac[ear], b = un.ac[other(ear)];
    if (route === "ac") {
      if (a != null && b != null && a - b >= ia) return 1;
      if (a != null && un.bc != null && a - un.bc >= ia) return 3;
      return 0;
    }
    return a != null && un.bc != null && a - un.bc >= 10 ? 2 : 0;
  }
  function unmasked(c, f, phone) {
    function g(ear, route) { return response(c, { ear: ear, route: route, f: f, phone: phone, mask: null }).level; }
    // A bone vibrator reaches both cochleae: one unmasked value serves both sides. No response counts as past the limit.
    var o = { ac: { R: g("R", "ac"), L: g("L", "ac") }, bc: f === 8000 ? null : g("R", "bc") };
    if (o.ac.R == null) o.ac.R = AC_MAX[f] + 5;
    if (o.ac.L == null) o.ac.L = AC_MAX[f] + 5;
    return o;
  }

  /* Raise the noise in 5 dB steps and record the threshold at each level. A plateau is three 10 dB steps (a run of
     20 dB) with the same threshold; none means a masking dilemma or too little noise. */
  function plateau(c, ear, route, f, phone) {
    var pts = [], best = null, m, i, ne = c[other(ear)];
    for (m = Math.max(0, Math.min(ne.ac[f], NOISE_MAX)); m <= NOISE_MAX; m += 5) {
      var r = response(c, { ear: ear, route: route, f: f, phone: phone, mask: m });
      pts.push({ mask: m, level: r.level, by: r.by });
    }
    for (i = 0; i < pts.length;) {
      var j = i;
      while (j + 1 < pts.length && pts[j + 1].level === pts[i].level) j++;
      var w = pts[j].mask - pts[i].mask;
      if (w >= 20 && pts[i].by !== "other" && (!best || w > best.width)) best = { from: pts[i].mask, to: pts[j].mask, width: w, level: pts[i].level };
      i = j + 1;
    }
    return { points: pts, plateau: best, dilemma: !best };
  }

  /* ---------- tuning forks, 512 Hz read at 500 Hz ---------- */
  function rinne(c, e) {
    var ear = c[e], b = ear.bc[500], a = ear.ac[500];
    if (a >= DEAD && b >= DEAD) return c[other(e)].bc[500] <= a - 40 ? "false-negative" : "no-response";
    return a - b >= RINNE_GAP ? "negative" : "positive";
  }
  function weber(c) {
    function pull(e) { var x = c[e]; return x.bc[500] >= NONE ? -NONE : gapOf(x, 500) - x.bc[500]; } // a gap draws the sound in, a cochlear loss pushes it away
    var r = pull("R"), l = pull("L");
    return Math.abs(r - l) < 10 ? "centre" : r > l ? "R" : "L";
  }
  function abc(c, e) { return c[e].bc[500] > 20 ? "reduced" : "normal"; }

  /* ---------- summaries ---------- */
  function pta(ear) { return (ear.ac[500] + ear.ac[1000] + ear.ac[2000] + ear.ac[4000]) / 4; }
  function meanBc(ear) { return (ear.bc[500] + ear.bc[1000] + ear.bc[2000] + ear.bc[4000]) / 4; }
  var WHO = [[20, "normal"], [35, "mild"], [50, "moderate"], [65, "moderately-severe"], [80, "severe"], [95, "profound"], [1e9, "complete"]];
  function grade(db) { for (var i = 0; i < WHO.length; i++) if (db < WHO[i][0]) return WHO[i][1]; }
  function maxGap3(ear) { var n = 0; BC_F.forEach(function (f) { if (gapOf(ear, f) >= 15) n++; }); return n; }
  function maxOver(ear, key) { var n = 0; (key === "bc" ? BC_F : AC_F).forEach(function (f) { if (ear[key][f] > 20) n++; }); return n; }
  // Type of loss from the true thresholds (H7): a gap of 15 dB or more, and bone conduction worse than 20 dB HL.
  function type(ear) {
    var gap = maxGap3(ear) >= 2, sn = maxOver(ear, "bc") >= 2 || (!gap && maxOver(ear, "ac") >= 1);
    return gap && sn ? "mixed" : gap ? "conductive" : sn ? "sensorineural" : "normal";
  }

  /* ---------- tympanogram ---------- */
  // Admittance (mL) at pressure p (daPa), the ear canal volume included, for drawing.
  function tympAt(t, p) {
    if (t.type === "B" || t.peak == null) return t.ecv + 0.04 * (1 - Math.abs(p) / 800);
    var w = t.type === "Ad" ? 55 : t.type === "As" ? 95 : 75, d = (p - t.peak) / w;
    return t.ecv + t.sa / (1 + d * d);
  }
  function tympType(t, age) {
    var child = age < 13, lo = child ? 0.2 : 0.3, hi = child ? 1.0 : 1.6;
    if (t.peak == null || t.sa < 0.1) return "B";
    if (t.peak < (child ? -150 : -100)) return "C";
    return t.sa < lo ? "As" : t.sa > hi ? "Ad" : "A";
  }
  function ecvRead(t, age) { var child = age < 13; return t.ecv < (child ? 0.4 : 0.9) ? "low" : t.ecv > (child ? 1.4 : 2.0) ? "high" : "normal"; }

  /* ---------- the learner's audiogram ---------- */
  // plot: {"R:ac:500": {level, masked}, ...}. Each point is compared with the true threshold of that ear.
  function score(c, plot, phone) {
    var out = { n: 0, right: 0, shadow: [], wrong: [], unmaskedNeed: [], total: 0 };
    ["R", "L"].forEach(function (e) {
      [["ac", AC_F], ["bc", BC_F]].forEach(function (r) {
        r[1].forEach(function (f) {
          out.total++;
          var k = e + ":" + r[0] + ":" + f, p = plot[k];
          if (!p) return;
          out.n++;
          var max = (r[0] === "bc" ? BC_MAX : AC_MAX)[f], truth = c[e][r[0]][f];
          var ok = p.level == null ? truth > max : Math.abs(p.level - truth) <= 5;
          if (ok) { out.right++; if (!p.masked && maskNeeded(unmasked(c, f, phone), e, r[0], phone)) out.unmaskedNeed.push(k); }
          else if (!p.masked && p.level != null && p.level < truth) out.shadow.push(k);
          else out.wrong.push(k);
        });
      });
    });
    return out;
  }

  return {
    id: "hearing", kind: "lab", review: "ai_drafted",
    AC_F: AC_F, BC_F: BC_F, NONE: NONE, IA: IA, AC_MAX: AC_MAX, BC_MAX: BC_MAX, NOISE_MAX: NOISE_MAX,
    other: other, response: response, hears: hears, maskNeeded: maskNeeded, unmasked: unmasked, plateau: plateau,
    rinne: rinne, weber: weber, abc: abc, pta: pta, meanBc: meanBc, grade: grade, type: type, gapOf: gapOf,
    tympAt: tympAt, tympType: tympType, ecvRead: ecvRead, score: score
  };
});
