/* Neûron Lesion Lab model: a lesion cuts pathways, and every sign follows from the cut. Pure logic, no DOM. ES5 UMD.
   Browser: window.NEURON_MODELS.lesion. Rules: docs/neuron/rules-lesion.md. The clinical table (neuron/lesion/truth.json)
   is written from the clinical picture of each lesion, not from this file, and the two are compared finding by finding
   in test/neuron-lesion.test.mjs: a sign the table does not list must be normal here.
   Every side is the PATIENT'S. A cut names the side of the nervous system it is on; crossing is worked out here only:
   the motor tract and the position and vibration path cross in the lower medulla, the pain path within two cord segments. */
(function (root, factory) {
  var m = factory();
  if (typeof module === "object" && module.exports) module.exports = m;
  if (root) { root.NEURON_MODELS = root.NEURON_MODELS || {}; root.NEURON_MODELS[m.id] = m; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  var SEG = [], i;
  for (i = 2; i <= 8; i++) SEG.push("C" + i);
  for (i = 1; i <= 12; i++) SEG.push("T" + i);
  for (i = 1; i <= 5; i++) SEG.push("L" + i);
  for (i = 1; i <= 5; i++) SEG.push("S" + i);
  function ix(s) { return SEG.indexOf(s); }
  function opp(s) { return s === "R" ? "L" : "R"; }
  function sg(s) { return s === "R" ? 1 : -1; }
  function range(a, b) { return SEG.slice(ix(a), ix(b) + 1); }

  /* Muscle groups: limb, share of each root in the movement, and whether a pyramidal lesion hits it hardest
     (arm extensors and leg flexors suffer most; that is what makes the typical posture). */
  var MUSCLES = {
    shoulderAbd: { limb: "arm", roots: { C5: 0.7, C6: 0.3 }, pyr: 1 }, elbowFlex: { limb: "arm", roots: { C5: 0.5, C6: 0.5 } },
    elbowExt: { limb: "arm", roots: { C7: 0.9, C8: 0.1 }, pyr: 1 }, wristExt: { limb: "arm", roots: { C6: 0.6, C7: 0.4 }, pyr: 1 },
    fingerExt: { limb: "arm", roots: { C7: 0.7, C8: 0.3 }, pyr: 1 }, fingerFlex: { limb: "arm", roots: { C8: 0.7, T1: 0.3 } },
    fingerAbd: { limb: "arm", roots: { C8: 0.2, T1: 0.8 }, pyr: 1 }, thumbAbd: { limb: "arm", roots: { C8: 0.3, T1: 0.7 }, pyr: 1 },
    hipFlex: { limb: "leg", roots: { L1: 0.2, L2: 0.5, L3: 0.3 }, pyr: 1 }, kneeExt: { limb: "leg", roots: { L3: 0.5, L4: 0.5 } },
    kneeFlex: { limb: "leg", roots: { L5: 0.4, S1: 0.6 }, pyr: 1 }, hipAbd: { limb: "leg", roots: { L4: 0.2, L5: 0.6, S1: 0.2 } },
    ankleDorsi: { limb: "leg", roots: { L4: 0.5, L5: 0.5 }, pyr: 1 }, toeExt: { limb: "leg", roots: { L5: 1 }, pyr: 1 },
    ankleInvert: { limb: "leg", roots: { L4: 0.5, L5: 0.5 } }, ankleEvert: { limb: "leg", roots: { L5: 0.6, S1: 0.4 }, pyr: 1 },
    anklePlantar: { limb: "leg", roots: { S1: 0.8, S2: 0.2 } }
  };
  var JERKS = {
    biceps: { limb: "arm", roots: { C5: 0.5, C6: 0.5 } }, supinator: { limb: "arm", roots: { C5: 0.2, C6: 0.8 } }, triceps: { limb: "arm", roots: { C7: 0.85, C8: 0.15 } },
    knee: { limb: "leg", roots: { L3: 0.4, L4: 0.6 } }, ankle: { limb: "leg", roots: { S1: 1 } }
  };
  // Single nerves: muscles (loss out of 5), jerks and the patch of skin.
  var NERVES = {
    radial: { muscles: { wristExt: 5, fingerExt: 5 }, jerks: { supinator: "reduced" }, patch: "radial" }, // cut in the spiral groove: triceps is already supplied
    ulnar: { muscles: { fingerAbd: 4, fingerFlex: 1 }, jerks: {}, patch: "ulnar" },
    median: { muscles: { thumbAbd: 3 }, jerks: {}, patch: "median" },                                   // at the wrist
    peroneal: { muscles: { ankleDorsi: 5, toeExt: 5, ankleEvert: 5 }, jerks: {}, patch: "peroneal" }    // at the neck of the fibula
  };
  function keys(o) { return Object.keys(o); }

  /* ---------- the places a learner can cut ----------
     cuts(s): s is the side of the lesion. staged: "brain" or "cord" when the first hours look different from later. */
  var both = ["R", "L"];
  function pair(f) { return [].concat(f("R"), f("L")); }
  var SPOTS = {
    "mca-sup": { level: "cortex", staged: "brain", cuts: function (s) { return [{ t: "cst", at: "brain", side: s, face: 4, arm: 4, leg: 2 }, { t: "fef", side: s }, { t: "broca", side: s }]; } },
    aca: { level: "cortex", staged: "brain", cuts: function (s) { return [{ t: "cst", at: "brain", side: s, face: 0, arm: 0, leg: 4 }]; } },
    parietal: { level: "cortex", cuts: function (s) { return [{ t: "attend", side: s }, { t: "cortsens", side: s }, { t: "see", at: "radiation-upper", side: s }]; } },
    temporal: { level: "cortex", cuts: function (s) { return [{ t: "wernicke", side: s }, { t: "see", at: "radiation-lower", side: s }]; } },
    occipital: { level: "cortex", cuts: function (s) { return [{ t: "see", at: "occipital", side: s }]; } },
    capsule: { level: "deep", staged: "brain", cuts: function (s) { return [{ t: "cst", at: "brain", side: s, face: 4, arm: 4, leg: 4 }]; } },
    thalamus: { level: "deep", cuts: function (s) { return [{ t: "thalamus", side: s }]; } },
    "optic-nerve": { level: "visual", cuts: function (s) { return [{ t: "see", at: "nerve", side: s }]; } },
    chiasm: { level: "visual", mid: true, cuts: function () { return [{ t: "see", at: "chiasm" }]; } },
    weber: { level: "midbrain", staged: "brain", cuts: function (s) { return [{ t: "cn3", side: s }, { t: "cst", at: "brain", side: s, face: 4, arm: 4, leg: 4 }]; } },
    "one-half": { level: "pons", cuts: function (s) { return [{ t: "gaze", side: s }, { t: "mlf", side: s }]; } },
    mlf: { level: "pons", cuts: function (s) { return [{ t: "mlf", side: s }]; } },
    "pons-ventral": { level: "pons", staged: "brain", cuts: function (s) { return [{ t: "cn6", side: s }, { t: "cn7", side: s }, { t: "cst", at: "brain", side: s, face: 0, arm: 4, leg: 4 }]; } },
    "medulla-lateral": { level: "medulla", cuts: function (s) { return [{ t: "stt", at: "brain", side: s }, { t: "v-spinal", side: s }, { t: "ambiguus", side: s }, { t: "symp", side: s }, { t: "cbl", side: s }, { t: "vestibular", side: s }]; } },
    "medulla-medial": { level: "medulla", staged: "brain", cuts: function (s) { return [{ t: "cst", at: "brain", side: s, face: 0, arm: 4, leg: 4 }, { t: "dc", at: "brain", side: s }, { t: "cn12", side: s }]; } },
    cerebellum: { level: "cerebellum", cuts: function (s) { return [{ t: "cbl", side: s, speech: true, eyes: true }]; } },
    "cord-hemi": { level: "cord", seg: "T8", staged: "cord", cuts: function (s) { return [{ t: "cst", at: "T8", side: s, loss: 4 }, { t: "dc", at: "T8", side: s }, { t: "stt", at: "T8", side: s }, { t: "root", segs: ["T8"], side: s, sev: 1 }]; } },
    "cord-complete": { level: "cord", seg: "T6", mid: true, staged: "cord", cuts: function () { return pair(function (s) { return [{ t: "cst", at: "T6", side: s, loss: 5 }, { t: "dc", at: "T6", side: s }, { t: "stt", at: "T6", side: s }]; }).concat([{ t: "comm", segs: ["T6", "T7"] }]); } },
    "cord-anterior": { level: "cord", seg: "T8", mid: true, staged: "cord", cuts: function () { return pair(function (s) { return [{ t: "cst", at: "T8", side: s, loss: 5 }, { t: "stt", at: "T8", side: s }]; }).concat([{ t: "comm", segs: ["T8", "T9"] }]); } },
    "cord-central": { level: "cord", seg: "C8", mid: true, cuts: function () { return pair(function (s) { return [{ t: "ahc", segs: ["C8", "T1"], side: s, sev: 0.7 }, { t: "cst", at: "T1", side: s, loss: 1 }]; }).concat([{ t: "comm", segs: range("C4", "T1") }, { t: "arc", segs: range("C5", "T1") }]); } },
    "cord-posterolateral": { level: "cord", seg: "T5", mid: true, cuts: function () { return pair(function (s) { return [{ t: "cst", at: "T5", side: s, loss: 2 }, { t: "dc", at: "L1", side: s }]; }).concat([{ t: "neuropathy" }]); } },
    cauda: { level: "root", mid: true, cuts: function () { return pair(function (s) { return [{ t: "root", segs: range("L5", "S5"), side: s, sev: 0.8 }]; }); } },
    "root-c7": { level: "root", cuts: function (s) { return [{ t: "root", segs: ["C7"], side: s, sev: 0.6 }]; } },
    "root-l5": { level: "root", cuts: function (s) { return [{ t: "root", segs: ["L5"], side: s, sev: 0.6 }]; } },
    "root-s1": { level: "root", cuts: function (s) { return [{ t: "root", segs: ["S1"], side: s, sev: 0.6 }]; } },
    "plexus-upper": { level: "plexus", cuts: function (s) { return [{ t: "root", segs: ["C5", "C6"], side: s, sev: 1 }]; } },
    "plexus-lower": { level: "plexus", cuts: function (s) { return [{ t: "root", segs: ["C8", "T1"], side: s, sev: 0.9 }, { t: "symp", side: s }]; } },
    facial: { level: "nerve", cuts: function (s) { return [{ t: "cn7", side: s, distal: true }]; } },
    radial: { level: "nerve", cuts: function (s) { return [{ t: "nerve", n: "radial", side: s }]; } },
    ulnar: { level: "nerve", cuts: function (s) { return [{ t: "nerve", n: "ulnar", side: s }]; } },
    median: { level: "nerve", cuts: function (s) { return [{ t: "nerve", n: "median", side: s }]; } },
    peroneal: { level: "nerve", cuts: function (s) { return [{ t: "nerve", n: "peroneal", side: s }]; } }
  };
  var LEVELS = ["cortex", "deep", "visual", "midbrain", "pons", "medulla", "cerebellum", "cord", "root", "plexus", "nerve"];

  /* ---------- the normal patient ---------- */
  function per(f) { return { R: f("R"), L: f("L") }; }
  function fill(list, v) { var o = {}; list.forEach(function (k) { o[k] = v; }); return o; }
  function normal() {
    return {
      power: per(function () { return fill(keys(MUSCLES), 5); }), umn: per(function () { return { arm: 0, leg: 0 }; }),
      jerks: per(function () { return fill(keys(JERKS), "normal"); }), tone: { R: { arm: "normal", leg: "normal" }, L: { arm: "normal", leg: "normal" } }, plantar: { R: "down", L: "down" },
      pin: per(function () { return fill(["V"].concat(SEG), 0); }), vib: per(function () { return fill(["V"].concat(SEG), 0); }), patches: [],
      face: { R: "none", L: "none" }, palate: { R: false, L: false }, tongue: { R: false, L: false }, ptosis: { R: 0, L: 0 }, pupil: { R: "normal", L: "normal" },
      cn3: { R: false, L: false }, cn6: { R: false, L: false }, mlf: { R: false, L: false }, gaze: { R: false, L: false }, pref: null,
      fields: { R: [], L: [] }, macula: true, ataxia: { R: false, L: false }, other: []
    };
  }
  function add(o, code) { if (o.other.indexOf(code) < 0) o.other.push(code); }
  function worse(map, k, v) { if (v > map[k]) map[k] = v; }

  /* signs(cuts, stage): stage "early" (first hours to days) or "late" (weeks on). Only pyramidal signs depend on it. */
  function signs(cuts, staged, stage) {
    var S = normal(), lmn = per(function () { return fill(keys(MUSCLES), 0); }), umn = per(function () { return fill(keys(MUSCLES), 0); }),
      arc = per(function () { return fill(keys(JERKS), 0); }), early = !!staged && stage === "early", cordLoss = { R: 0, L: 0 }, quiet = per(function () { return {}; });
    function pinAll(s) { worse(S.pin[s], "V", 2); SEG.forEach(function (g) { worse(S.pin[s], g, 2); }); }
    function lower(s, segs, sev) { // lower motor neuron or root damage in these segments
      keys(MUSCLES).forEach(function (m) { var w = 0; segs.forEach(function (g) { w += MUSCLES[m].roots[g] || 0; }); if (w * sev * 5 >= 0.9) lmn[s][m] = Math.max(lmn[s][m], Math.round(w * sev * 5)); });
      keys(JERKS).forEach(function (j) { var w = 0; segs.forEach(function (g) { w += JERKS[j].roots[g] || 0; }); arc[s][j] = Math.max(arc[s][j], w * sev); });
    }
    cuts.forEach(function (c) {
      var s = c.side, o = s && opp(s);
      if (c.t === "cst") {
        var body = c.at === "brain" ? o : s, from = c.at === "brain" ? -1 : ix(c.at);
        keys(MUSCLES).forEach(function (m) {
          var M = MUSCLES[m], loss = c.at === "brain" ? c[M.limb] : c.loss, below = 0;
          keys(M.roots).forEach(function (r) { if (ix(r) > from) below += M.roots[r]; });
          if (below < 0.5 || !loss) return;
          umn[body][m] = Math.max(umn[body][m], Math.max(0, loss - (M.pyr || loss === 5 ? 0 : 1))); S.umn[body][M.limb] = Math.max(S.umn[body][M.limb], loss);
        });
        if (c.at === "brain" && c.face) { S.face[body] = "lower"; add(S, "dysarthria"); }
        if (c.at !== "brain") { cordLoss[s] = c.loss; keys(JERKS).forEach(function (j) { if (Math.min.apply(null, keys(JERKS[j].roots).map(ix)) > from) quiet[s][j] = 1; }); }
      } else if (c.t === "dc") { // position and vibration
        if (c.at === "brain") SEG.forEach(function (g) { worse(S.vib[o], g, 2); });
        else SEG.slice(ix(c.at)).forEach(function (g) { worse(S.vib[s], g, 2); });
      } else if (c.t === "stt") { // pain and temperature: already crossed, so always the other side, from two segments down
        SEG.slice(c.at === "brain" ? 0 : ix(c.at) + 2).forEach(function (g) { worse(S.pin[o], g, 2); });
      } else if (c.t === "comm") both.forEach(function (b) { c.segs.forEach(function (g) { worse(S.pin[b], g, 2); }); });
      else if (c.t === "arc") both.forEach(function (b) { keys(JERKS).forEach(function (j) { keys(JERKS[j].roots).forEach(function (r) { if (c.segs.indexOf(r) >= 0) arc[b][j] = 1; }); }); });
      else if (c.t === "ahc") lower(s, c.segs, c.sev);
      else if (c.t === "root") {
        lower(s, c.segs, c.sev); c.segs.forEach(function (g) { var v = c.sev >= 0.8 ? 2 : 1; worse(S.pin[s], g, v); worse(S.vib[s], g, v); });
        if (c.segs.indexOf("S3") >= 0) S.sacral = (S.sacral || 0) + 1;
      } else if (c.t === "nerve") {
        var N = NERVES[c.n]; keys(N.muscles).forEach(function (m) { lmn[s][m] = Math.max(lmn[s][m], N.muscles[m]); });
        keys(N.jerks).forEach(function () { arc[s].supinator = Math.max(arc[s].supinator, 0.3); }); S.patches.push({ id: N.patch, side: s });
      } else if (c.t === "neuropathy") both.forEach(function (b) { arc[b].ankle = 1; S.patches.push({ id: "feet", side: b }); });
      else if (c.t === "thalamus") { pinAll(o); worse(S.vib[o], "V", 2); SEG.forEach(function (g) { worse(S.vib[o], g, 2); }); }
      else if (c.t === "cortsens") add(S, "cortical-sense-" + o);
      else if (c.t === "v-spinal") worse(S.pin[s], "V", 2);
      else if (c.t === "ambiguus") { S.palate[s] = true; add(S, "hoarse"); add(S, "dysphagia"); }
      else if (c.t === "symp") { S.ptosis[s] = Math.max(S.ptosis[s], 1); S.pupil[s] = "small"; add(S, "horner-" + s); }
      else if (c.t === "cbl") { S.ataxia[s] = true; if (c.speech) add(S, "dysarthria"); if (c.eyes) add(S, "nystagmus"); }
      else if (c.t === "vestibular") { add(S, "nystagmus"); add(S, "vertigo"); }
      else if (c.t === "cn3") { S.cn3[s] = true; S.ptosis[s] = 2; S.pupil[s] = "large"; }
      else if (c.t === "cn6") S.cn6[s] = true;
      else if (c.t === "cn7") { S.face[s] = "whole"; if (c.distal) { add(S, "taste-" + s); add(S, "loud-" + s); } }
      else if (c.t === "cn12") S.tongue[s] = true;       // pushes over to the weak side
      else if (c.t === "gaze") S.gaze[s] = true;         // neither eye can look to this side
      else if (c.t === "mlf") S.mlf[s] = true;           // this eye cannot turn in
      else if (c.t === "fef") { if (early) S.pref = s; } // eyes look at the lesion, first days only
      else if (c.t === "broca") { if (s === "L") add(S, "broca"); }     // language: left side in nearly everyone
      else if (c.t === "wernicke") { if (s === "L") add(S, "wernicke"); }
      else if (c.t === "attend") { if (s === "R") add(S, "neglect-L"); } // lasting neglect follows right-sided lesions
      else if (c.t === "see") {
        var up = ["upper"], lo = ["lower"], cut = c.at === "radiation-upper" ? lo : c.at === "radiation-lower" ? up : up.concat(lo);
        if (c.at === "nerve") { S.fields[s] = ["upper-R", "upper-L", "lower-R", "lower-L"]; S.macula = false; add(S, "rapd-" + s); }
        else if (c.at === "chiasm") { S.fields.R = ["upper-R", "lower-R"]; S.fields.L = ["upper-L", "lower-L"]; }
        else { both.forEach(function (e) { S.fields[e] = cut.map(function (q) { return q + "-" + o; }); }); S.spared = c.at === "occipital"; }
      }
    });

    both.forEach(function (b) {
      keys(MUSCLES).forEach(function (m) { S.power[b][m] = 5 - Math.min(5, Math.max(lmn[b][m], umn[b][m])); });
      var cord = cordLoss[b] > 0;
      ["arm", "leg"].forEach(function (l) { if (S.umn[b][l]) S.tone[b][l] = early ? "low" : "high"; else if (S.ataxia[b]) S.tone[b][l] = "low"; });
      keys(JERKS).forEach(function (j) {
        var l = JERKS[j].limb, v = "normal";
        if (S.umn[b][l] && (!cord || quiet[b][j])) v = early ? (staged === "cord" ? "absent" : "reduced") : "brisk";
        if (arc[b][j] >= 0.55) v = "absent"; else if (arc[b][j] >= 0.2) v = "reduced";
        S.jerks[b][j] = v;
      });
      if (S.umn[b].leg) S.plantar[b] = early && staged === "cord" ? "silent" : "up";
      else if (lmn[b].toeExt >= 4 && lmn[b].anklePlantar >= 3) S.plantar[b] = "silent";
    });
    if (cordLoss.R >= 3 && cordLoss.L >= 3) add(S, early ? "retention" : "urgency");
    if (S.sacral >= 2) { add(S, "retention"); add(S, "anal-low"); }
    if (S.vib.R.L4 === 2 && S.vib.L.L4 === 2 && S.power.R.kneeExt >= 3) add(S, "romberg");
    S.early = early; S.staged = staged || null;
    return S;
  }
  function lesion(spot, side, stage) { var p = SPOTS[spot]; return signs(p.cuts(side), p.staged, stage || "late"); }

  /* Where each eye points. to: C, R, L, U, D. h +1 is the patient's right, v +1 up. */
  function eyes(S, to) {
    var want = { C: [0, 0], R: [1, 0], L: [-1, 0], U: [0, 1], D: [0, -1] }[to], out = {};
    both.forEach(function (e) {
      var h = want[0], v = want[1], k = sg(e), beats = false; // k: outwards for this eye
      if (S.pref) { var p = sg(S.pref); h = to === "C" || to === "U" || to === "D" ? 0.55 * p : h * p > 0 ? h : 0; }
      both.forEach(function (x) { if (S.gaze[x] && h * sg(x) > 0) h = 0; });
      if (S.mlf[e] && h * k < 0) h = 0;
      if (S.mlf[opp(e)] && h * k > 0) beats = true;     // the other eye beats as it turns out
      if (S.cn6[e]) h = h * k > 0 ? 0 : h === 0 ? -0.3 * k : h;
      if (S.cn3[e]) { h = h * k > 0 ? h : 0.6 * k; v = -0.25; }
      out[e] = { h: h, v: v, beats: beats };
    });
    return out;
  }

  /* ---------- findings: one code for each abnormal sign, the same vocabulary as the truth table ---------- */
  function limbWeak(S, b, limb) { var n = 0, w = 0; keys(MUSCLES).forEach(function (m) { if (MUSCLES[m].limb === limb) { n++; if (S.power[b][m] < 5) w++; } }); return w === n; }
  function spans(map) { // ["V", "T8-S5"]
    var out = map.V ? ["V"] : [], a = null, i;
    for (i = 0; i <= SEG.length; i++) { var on = i < SEG.length && map[SEG[i]]; if (on && a == null) a = i; if (!on && a != null) { out.push(a === i - 1 ? SEG[a] : SEG[a] + "-" + SEG[i - 1]); a = null; } }
    return out;
  }
  function findings(S) {
    var f = [];
    both.forEach(function (b) {
      if (S.face[b] !== "none") f.push("face-" + S.face[b] + "-" + b);
      ["arm", "leg"].forEach(function (l) {
        if (limbWeak(S, b, l)) f.push("weak-" + l + "-" + b);
        else keys(MUSCLES).forEach(function (m) { if (MUSCLES[m].limb === l && S.power[b][m] < 5) f.push("weak-" + m + "-" + b); });
        if (S.tone[b][l] !== "normal") f.push("tone-" + S.tone[b][l] + "-" + l + "-" + b);
      });
      keys(JERKS).forEach(function (j) { if (S.jerks[b][j] !== "normal") f.push("jerk-" + S.jerks[b][j] + "-" + j + "-" + b); });
      if (S.plantar[b] !== "down") f.push("plantar-" + S.plantar[b] + "-" + b);
      spans(S.pin[b]).forEach(function (x) { f.push("pin-" + x + "@" + b); });
      spans(S.vib[b]).forEach(function (x) { f.push("vib-" + x + "@" + b); });
      if (S.palate[b]) f.push("palate-" + b); if (S.tongue[b]) f.push("tongue-" + b); if (S.ataxia[b]) f.push("ataxia-" + b);
      if (S.cn3[b]) f.push("third-" + b); if (S.cn6[b]) f.push("sixth-" + b); if (S.gaze[b]) f.push("gaze-" + b); if (S.mlf[b]) f.push("ino-" + b);
      if (S.fields[b].length) f.push("field-" + b + ":" + S.fields[b].slice().sort().join("+"));
    });
    if (S.pref) f.push("eyes-turned-" + S.pref);
    S.patches.forEach(function (p) { f.push("patch-" + p.id + "-" + p.side); });
    return f.concat(S.other).sort();
  }
  // What a guess gets right: side, level and structure are judged one by one.
  function judge(guess, truth) {
    var g = SPOTS[guess.spot], t = SPOTS[truth.spot], level = g.level === t.level;
    return { level: level, side: t.mid || g.mid ? !!(t.mid && g.mid) : guess.side === truth.side, sided: !t.mid, spot: guess.spot === truth.spot, right: guess.spot === truth.spot && (t.mid || guess.side === truth.side) };
  }
  function diff(a, b) { var A = findings(a), B = findings(b); return { extra: A.filter(function (x) { return B.indexOf(x) < 0; }), missing: B.filter(function (x) { return A.indexOf(x) < 0; }) }; }

  return {
    id: "lesion", kind: "lab", review: "ai_drafted", SEG: SEG, MUSCLES: MUSCLES, JERKS: JERKS, NERVES: NERVES, SPOTS: SPOTS, LEVELS: LEVELS,
    normal: normal, signs: signs, lesion: lesion, eyes: eyes, findings: findings, judge: judge, diff: diff, opp: opp, spans: spans
  };
});
