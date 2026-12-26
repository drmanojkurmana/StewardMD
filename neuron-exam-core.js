/* neuron-exam-core.js: the cranial nerve note and the face measurements (window.NEURON_EXAM_CORE). Pure, tested in test/neuron-exam.test.mjs.
 * An exam is { "part" or "part:R" / "part:L": "n" normal | "a" abnormal | "x" cannot test }. A missing key is "not tested", and the note always says so. */
(function (G) {
  "use strict";
  var W = {
    en: { head: "Cranial nerve examination", n: "normal", a: "ABNORMAL", x: "could not be tested", none: "Not tested", R: "right", L: "left", abn: "Abnormal", nor: "Normal", cant: "Could not be tested", all: "every part was tested", foot: "Findings entered by the examining doctor. Not a diagnosis.", meas: "Measured" },
    hi: { head: "क्रेनियल नर्व जांच", n: "सामान्य", a: "असामान्य", x: "जांच नहीं हो सकी", none: "जांच नहीं की", R: "दायां", L: "बायां", abn: "असामान्य", nor: "सामान्य", cant: "जांच नहीं हो सकी", all: "हर हिस्सा जांचा गया", foot: "निष्कर्ष जांच करने वाले डॉक्टर ने भरे हैं। यह निदान नहीं है।", meas: "मापा गया" }
  };
  function keys(p) { return p.sides ? [p.id + ":R", p.id + ":L"] : [p.id]; }
  function state(ex, nerve) { var t = 0, a = 0, x = 0, all = 0; nerve.parts.forEach(function (p) { keys(p).forEach(function (k) { all++; if (ex[k] === "n") t++; else if (ex[k] === "a") { t++; a++; } else if (ex[k] === "x") x++; }); }); return { all: all, tested: t, abnormal: a, cannot: x, skipped: all - t - x }; }
  /* parts with the given value, sides joined: "Smell (right and left)" */
  function pick(ex, nerve, val, lang, notes) {
    var w = W[lang]; return nerve.parts.map(function (p) {
      var hit = keys(p).filter(function (k) { return val ? ex[k] === val : !ex[k]; }); if (!hit.length) return null;
      var s = p.title[lang] || p.title.en, side = p.sides && hit.length === 1 ? " (" + w[hit[0].slice(-1)] + ")" : ""; return s + side + (notes && notes[p.id] ? ": " + notes[p.id] : "");
    }).filter(Boolean);
  }
  function note(nerves, ex, o) {
    o = o || {}; var lang = o.lang === "hi" ? "hi" : "en", w = W[lang], out = [w.head + (o.when ? ", " + o.when : "")];
    [["a", w.abn, 1], ["n", w.nor, 0], ["x", w.cant, 0]].forEach(function (g) { var l = []; nerves.forEach(function (n) { var p = pick(ex, n, g[0], lang, g[2] ? o.notes : null); if (p.length) l.push(n.no + ": " + p.join(", ")); }); if (l.length) out.push(g[1] + "\n" + l.map(function (x) { return "- " + x; }).join("\n")); });
    if (o.measures && o.measures.length) out.push(w.meas + "\n" + o.measures.map(function (x) { return "- " + x; }).join("\n"));
    var skip = nerves.map(function (n) { var s = state(ex, n); if (!s.skipped) return null; return n.no + (s.skipped === s.all ? " (" + (n.name[lang] || n.name.en) + ")" : ": " + pick(ex, n, null, lang).join(", ")); }).filter(Boolean);
    out.push(w.none + ": " + (skip.length ? "\n" + skip.map(function (x) { return "- " + x; }).join("\n") : w.all)); out.push(w.foot); return out.join("\n\n");
  }
  /* Face: MediaPipe landmark numbers. R and L are the patient's own right and left. */
  var P = { R: { out: 33, in_: 133, up: 159, low: 145, brow: 105, mouth: 61 }, L: { out: 263, in_: 362, up: 386, low: 374, brow: 334, mouth: 291 } };
  function frame(lm) {
    var a = lm[33], b = lm[263], d = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / d, uy = (b.y - a.y) / d, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    function at(i) { var x = lm[i].x - cx, y = lm[i].y - cy; return [(x * ux + y * uy) / d, (-x * uy + y * ux) / d]; } // across, down, in units of the distance between the outer eye corners
    var o = { width: d, turn: at(1)[0], tilt: Math.atan2(uy, ux) * 180 / Math.PI };
    ["R", "L"].forEach(function (s) { var q = P[s], eye = (at(q.out)[1] + at(q.in_)[1]) / 2, m = at(q.mouth); o[s] = { brow: eye - at(q.brow)[1], open: at(q.low)[1] - at(q.up)[1], mx: Math.abs(m[0] - at(168)[0]), my: m[1] }; }); return o;
  }
  /* A turned head shortens one side, so nothing is measured past this offset of the nose tip (own setting, a display limit). */
  var TURN = 0.06, SMALL = 0.02;
  function level(f) { return Math.abs(f.turn) <= TURN && Math.abs(f.tilt) <= 12; }
  function compare(move, rest, now) {
    function v(s) { var a = rest[s], b = now[s]; return move === "brows" ? b.brow - a.brow : move === "eyes" ? (a.open > 0 ? (a.open - b.open) / a.open : 0) : Math.hypot(b.mx - a.mx, b.my - a.my); }
    var r = v("R"), l = v("L"), big = Math.max(r, l), small = Math.min(r, l); if (big < (move === "eyes" ? 0.3 : SMALL)) return { R: r, L: l, ratio: null };
    return { R: r, L: l, ratio: Math.round(Math.max(0, small) / big * 100), less: Math.abs(r - l) < 1e-9 ? null : r < l ? "R" : "L" };
  }
  /* "ah": how long the voice was held, from loudness steps */
  function held(rms, stepMs) { var top = Math.max.apply(null, rms.concat([0])), lim = Math.max(0.01, top * 0.2), best = 0, cur = 0, quiet = 0; rms.forEach(function (v) { if (v >= lim) { cur += 1 + quiet; quiet = 0; } else if (cur && quiet < 200 / stepMs) quiet++; else { best = Math.max(best, cur); cur = 0; quiet = 0; } }); return Math.round(Math.max(best, cur) * stepMs / 100) / 10; }
  /* stripes: no more than 3 light and dark changes a second pass one point (WCAG 2.2, three flashes) */
  function stripes(period, wanted) { return Math.min(wanted, period * 3); }
  var API = { note: note, state: state, keys: keys, frame: frame, level: level, compare: compare, held: held, stripes: stripes, P: P, TURN: TURN };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else G.NEURON_EXAM_CORE = API;
})(typeof window !== "undefined" ? window : this);
