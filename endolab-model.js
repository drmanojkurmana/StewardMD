/* endolab-model.js - Endoscopy Lab: pure model, no DOM. ES5.
   window.ENDOLAB_MODEL (and module.exports under node for test/endolab-model.test.mjs).

   What it holds:
   - Two routes (OGD from the incisors, colonoscopy from the anal verge), each a list of segments with a length in cm,
     lumen size and shape, fold style, colour palette and a bend profile. bend(s) says where the lumen ahead lies,
     in screen units (1 = at the edge of the view), with the scope untwisted.
   - Scope state and one step(): push or pull, tip deflection, torque (twist), air, suction, wash, retroflexion,
     abdominal pressure and patient position. The lumen shows at offset = rotate(bend, -torque) - tip. Pushing only
     advances when the lumen is near the centre; pushing into the wall gives red-out, costs comfort and, in the
     sigmoid and transverse colon, builds a loop (insertion length grows, the tip does not move).
   - One projection used by both the renderer and the tap test, so what is drawn is what can be marked.
   - Cases, classification schemes (Forrest, Los Angeles, Paris, Boston bowel preparation scale) and scoring.
   All teaching text is in our own words, British spelling, no em dash. Content state: ai_drafted (REVIEW below). */
(function (G) {
  "use strict";

  var REVIEW = "ai_drafted";
  var TIME_SCALE = 4;          // simulated seconds per real second, so a 6 minute withdrawal takes 90 real seconds
  var VIEW_R = 1;              // the visible disc has radius 1 in normalised screen units

  /* ---------- small maths ---------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function len(x, y) { return Math.sqrt(x * x + y * y); }
  function rot(x, y, a) { var c = Math.cos(a), s = Math.sin(a); return { x: x * c - y * s, y: x * s + y * c }; }
  // Seeded generator (mulberry32) so a case variant replays the same way in tests.
  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }
  /* Clock face (patient frame, as seen down the scope with no twist): 12 is up, 3 is right. Returns radians,
     0 = up, clockwise positive, matching the screen where y grows downwards. */
  function clockRad(h) { return (h % 12) / 12 * Math.PI * 2; }

  /* ---------- palettes (drawn colours, no photographs) ---------- */
  var PAL = {
    pharynx:   { base: [214, 120, 118], deep: [70, 20, 24], fold: [238, 168, 160], vessel: [170, 60, 70] },
    oesophagus:{ base: [226, 168, 160], deep: [74, 30, 34], fold: [242, 200, 192], vessel: [180, 80, 96] },
    stomach:   { base: [222, 110, 84],  deep: [70, 18, 14], fold: [244, 150, 120], vessel: [168, 50, 40] },
    duodenum:  { base: [224, 150, 104], deep: [80, 34, 18], fold: [244, 192, 150], vessel: [178, 96, 60] },
    rectum:    { base: [222, 134, 120], deep: [60, 18, 20], fold: [242, 180, 166], vessel: [150, 50, 70] },
    colon:     { base: [230, 160, 140], deep: [64, 22, 22], fold: [246, 200, 182], vessel: [160, 64, 84] },
    flexSpleen:{ base: [196, 146, 150], deep: [40, 20, 40], fold: [226, 186, 192], vessel: [140, 70, 110] },
    flexLiver: { base: [200, 140, 140], deep: [40, 22, 34], fold: [230, 182, 182], vessel: [140, 66, 96] },
    caecum:    { base: [232, 166, 140], deep: [60, 26, 20], fold: [248, 206, 186], vessel: [166, 70, 80] }
  };

  /* ---------- routes ----------
     Segment fields: id, name, from, to (cm along the route), r (lumen radius factor), shape (round, tri, slit),
     folds (cm between folds, 0 = none), foldKind (ring, rugae, valve, haustra, circular), pal, bend (control points
     {at: cm, x, y} in screen units, absolute positions along the route), loop (loop-prone: share of a push lost to a
     loop when the lumen is centred), sphincter (needs a centred lumen to pass), helps (what reduces the bend or loop). */
  var ROUTES = {
    ogd: {
      id: "ogd", name: "Upper GI endoscopy", unit: "cm from the incisors", start: 8, end: 76,
      segments: [
        { id: "pharynx", name: "Pharynx", from: 0, to: 16, r: 1.25, shape: "round", folds: 0, foldKind: "ring", pal: "pharynx" },
        { id: "uos", name: "Upper oesophageal sphincter", from: 16, to: 19, r: 0.55, shape: "slit", folds: 0, foldKind: "ring", pal: "pharynx", sphincter: 0.32 },
        { id: "oesophagus", name: "Oesophagus", from: 19, to: 38, r: 0.85, shape: "round", folds: 3.5, foldKind: "ring", pal: "oesophagus" },
        { id: "goj", name: "Gastro-oesophageal junction", from: 38, to: 41, r: 0.75, shape: "round", folds: 0, foldKind: "ring", pal: "oesophagus" },
        { id: "body", name: "Gastric body", from: 41, to: 54, r: 2.1, shape: "round", folds: 2.2, foldKind: "rugae", pal: "stomach", retro: true },
        { id: "antrum", name: "Antrum", from: 54, to: 61, r: 1.6, shape: "round", folds: 0, foldKind: "ring", pal: "stomach", retro: true },
        { id: "pylorus", name: "Pylorus", from: 61, to: 62.5, r: 0.45, shape: "round", folds: 0, foldKind: "ring", pal: "stomach", sphincter: 0.3 },
        { id: "bulb", name: "Duodenal bulb", from: 62.5, to: 66, r: 1.0, shape: "round", folds: 0, foldKind: "ring", pal: "duodenum" },
        { id: "d2", name: "Second part of the duodenum", from: 66, to: 78, r: 0.95, shape: "round", folds: 1.4, foldKind: "circular", pal: "duodenum" }
      ],
      bend: [
        { at: 0, x: 0, y: 0.55 }, { at: 12, x: 0, y: 0.55 }, { at: 16, x: 0, y: 0.1 }, { at: 20, x: 0, y: 0 },
        { at: 30, x: 0.12, y: 0 }, { at: 38, x: -0.1, y: 0.05 }, { at: 41, x: -0.35, y: 0.25 },
        { at: 43, x: -0.75, y: 0.55 }, { at: 48, x: -0.55, y: 0.35 }, { at: 54, x: 0.1, y: -0.45 },
        { at: 58, x: 0.22, y: 0.05 }, { at: 61, x: 0.14, y: 0.1 }, { at: 64, x: 0.25, y: -0.2 },
        { at: 66, x: 0.95, y: -0.7 }, { at: 68, x: 0.45, y: -0.25 }, { at: 72, x: 0.1, y: 0 }, { at: 78, x: 0, y: 0 }
      ],
      helps: {}
    },
    colon: {
      id: "colon", name: "Colonoscopy", unit: "cm inserted", start: 3, end: 90,
      segments: [
        { id: "rectum", name: "Rectum", from: 0, to: 14, r: 1.35, shape: "round", folds: 4.5, foldKind: "valve", pal: "rectum" },
        { id: "sigmoid", name: "Sigmoid colon", from: 14, to: 38, r: 0.9, shape: "round", folds: 2.2, foldKind: "haustra", pal: "colon", loop: 0.22, prep: "left" },
        { id: "descending", name: "Descending colon", from: 38, to: 50, r: 1.0, shape: "round", folds: 2.6, foldKind: "haustra", pal: "colon", prep: "left" },
        { id: "splenic", name: "Splenic flexure", from: 50, to: 54, r: 1.1, shape: "round", folds: 2.4, foldKind: "haustra", pal: "flexSpleen", prep: "transverse", helps: { position: "right" } },
        { id: "transverse", name: "Transverse colon", from: 54, to: 72, r: 1.15, shape: "tri", folds: 2.4, foldKind: "haustra", pal: "colon", loop: 0.15, prep: "transverse" },
        { id: "hepatic", name: "Hepatic flexure", from: 72, to: 76, r: 1.15, shape: "tri", folds: 2.4, foldKind: "haustra", pal: "flexLiver", prep: "transverse", helps: { position: "left" } },
        { id: "ascending", name: "Ascending colon", from: 76, to: 86, r: 1.3, shape: "tri", folds: 2.8, foldKind: "haustra", pal: "colon", prep: "right" },
        { id: "caecum", name: "Caecum", from: 86, to: 92, r: 1.45, shape: "round", folds: 0, foldKind: "ring", pal: "caecum", prep: "right" }
      ],
      bend: [
        { at: 0, x: 0, y: 0 }, { at: 5, x: 0.35, y: 0 }, { at: 8, x: -0.35, y: 0.05 }, { at: 11, x: 0.3, y: 0 },
        { at: 14, x: -0.2, y: -0.5 }, { at: 18, x: 0.55, y: -0.25 }, { at: 22, x: -0.5, y: 0.3 }, { at: 26, x: 0.45, y: 0.4 },
        { at: 30, x: -0.55, y: -0.2 }, { at: 34, x: 0.4, y: -0.45 }, { at: 38, x: -0.2, y: -0.2 }, { at: 44, x: 0, y: -0.1 },
        { at: 50, x: 0.1, y: -0.2 }, { at: 52, x: 0.95, y: -0.6 }, { at: 54, x: 0.4, y: -0.15 }, { at: 60, x: -0.25, y: 0.3 },
        { at: 66, x: 0.3, y: 0.25 }, { at: 72, x: 0.05, y: 0 }, { at: 74, x: -0.9, y: 0.55 }, { at: 76, x: -0.3, y: 0.15 },
        { at: 82, x: 0.1, y: 0 }, { at: 92, x: 0, y: 0 }
      ],
      helps: {}
    }
  };

  function segAt(route, s) {
    var segs = route.segments;
    for (var i = 0; i < segs.length; i++) if (s < segs[i].to) return segs[i];
    return segs[segs.length - 1];
  }
  function segById(route, id) { for (var i = 0; i < route.segments.length; i++) if (route.segments[i].id === id) return route.segments[i]; return null; }
  function routeEnd(route) { return route.segments[route.segments.length - 1].to; }
  /* Lumen direction ahead at s (smoothstep between control points), untwisted, before help from position or pressure. */
  function bendAt(route, s) {
    var b = route.bend;
    if (s <= b[0].at) return { x: b[0].x, y: b[0].y };
    for (var i = 1; i < b.length; i++) {
      if (s <= b[i].at) {
        var t = smooth((s - b[i - 1].at) / (b[i].at - b[i - 1].at));
        return { x: lerp(b[i - 1].x, b[i].x, t), y: lerp(b[i - 1].y, b[i].y, t) };
      }
    }
    var l = b[b.length - 1]; return { x: l.x, y: l.y };
  }
  /* Lumen radius factor at s, with a short blend at each segment edge so sphincters narrow smoothly. */
  function radiusAt(route, s) {
    var seg = segAt(route, s), r = seg.r, edge = 1.2;
    var segs = route.segments, i = segs.indexOf(seg);
    if (i > 0 && s - seg.from < edge) r = lerp(segs[i - 1].r, seg.r, smooth((s - seg.from) / edge * 0.5 + 0.5));
    if (i < segs.length - 1 && seg.to - s < edge) r = lerp(seg.r, segs[i + 1].r, smooth((edge - (seg.to - s)) / edge * 0.5));
    return r;
  }

  /* ---------- classification schemes ---------- */
  var SCHEMES = {
    forrest: {
      id: "forrest", name: "Forrest classification", what: "Bleeding peptic ulcer, stigmata of recent haemorrhage",
      classes: [
        { id: "Ia", name: "Ia, spurting bleeding", risk: "high", look: "An arterial jet pulsing from the ulcer base.", plan: "Endoscopic haemostasis now, usually two methods (for example adrenaline injection plus clips or thermal therapy), then high-dose PPI." },
        { id: "Ib", name: "Ib, oozing bleeding", risk: "high", look: "Blood seeping steadily from the base with no jet.", plan: "Endoscopic haemostasis, then high-dose PPI." },
        { id: "IIa", name: "IIa, non-bleeding visible vessel", risk: "high", look: "A raised red, purple or pale nub in the base that is not bleeding.", plan: "Endoscopic haemostasis even though it is not bleeding, then high-dose PPI." },
        { id: "IIb", name: "IIb, adherent clot", risk: "intermediate", look: "A dark red clot stuck to the base that does not wash off.", plan: "Consider lifting the clot and treating what lies beneath; high-dose PPI either way." },
        { id: "IIc", name: "IIc, flat pigmented spot", risk: "low", look: "A flat black or brown spot on a clean base.", plan: "No endoscopic haemostasis needed; oral PPI and early feeding." },
        { id: "III", name: "III, clean base", risk: "low", look: "A clean white or yellow fibrin base with nothing on it.", plan: "No endoscopic haemostasis needed; oral PPI and early feeding." }
      ],
      refs: ["Forrest JA, Finlayson ND, Shearman DJ. Endoscopy in gastrointestinal bleeding. Lancet 1974;2(7877):394-397.",
             "Gralnek IM et al. Endoscopic diagnosis and management of nonvariceal upper gastrointestinal hemorrhage: ESGE Guideline, update 2021. Endoscopy 2021;53(3):300-332."]
    },
    la: {
      id: "la", name: "Los Angeles classification", what: "Erosive reflux oesophagitis, graded by mucosal breaks",
      classes: [
        { id: "A", name: "Grade A", look: "One or more mucosal breaks, none longer than 5 mm, none running between the tops of two folds." },
        { id: "B", name: "Grade B", look: "At least one break longer than 5 mm, still not running between the tops of two folds." },
        { id: "C", name: "Grade C", look: "Breaks that join across the tops of two or more folds but cover less than three quarters of the circumference." },
        { id: "D", name: "Grade D", look: "Breaks that cover at least three quarters of the circumference." }
      ],
      refs: ["Lundell LR et al. Endoscopic assessment of oesophagitis: clinical and functional correlates and further validation of the Los Angeles classification. Gut 1999;45(2):172-180."]
    },
    paris: {
      id: "paris", name: "Paris classification", what: "Shape of a superficial lesion seen at endoscopy",
      classes: [
        { id: "Ip", name: "0-Ip, pedunculated", look: "A head on a clear stalk." },
        { id: "Isp", name: "0-Isp, subpedunculated", look: "A broad, short neck between head and wall." },
        { id: "Is", name: "0-Is, sessile", look: "Raised dome with a base as wide as the lesion and no stalk." },
        { id: "IIa", name: "0-IIa, slightly elevated", look: "Flat plaque raised less than the height of closed biopsy forceps (about 2.5 mm)." },
        { id: "IIb", name: "0-IIb, flat", look: "Level with the mucosa, seen only by a colour or texture change." },
        { id: "IIc", name: "0-IIc, slightly depressed", look: "A shallow dip below the mucosal surface." },
        { id: "III", name: "0-III, excavated", look: "A deep ulcer crater." }
      ],
      refs: ["The Paris endoscopic classification of superficial neoplastic lesions: esophagus, stomach, and colon. Gastrointest Endosc 2003;58(6 Suppl):S3-S43."]
    },
    bbps: {
      id: "bbps", name: "Boston bowel preparation scale", what: "Cleanliness of each colon segment after washing and suction",
      classes: [
        { id: "0", name: "0", look: "Solid stool that cannot be cleared; mucosa not seen." },
        { id: "1", name: "1", look: "Parts of the mucosa seen; staining, residual stool or opaque fluid hide the rest." },
        { id: "2", name: "2", look: "Small residue or staining, mucosa well seen." },
        { id: "3", name: "3", look: "Whole mucosa seen clearly with no residue." }
      ],
      segments: [{ id: "right", name: "Right colon" }, { id: "transverse", name: "Transverse colon" }, { id: "left", name: "Left colon" }],
      rule: "Adequate when the total is 6 or more and no segment scores below 2.",
      refs: ["Lai EJ et al. The Boston bowel preparation scale: a valid and reliable instrument for colonoscopy-oriented research. Gastrointest Endosc 2009;69(3 Pt 2):620-625."]
    }
  };
  function schemeClass(scheme, id) { var c = SCHEMES[scheme].classes; for (var i = 0; i < c.length; i++) if (c[i].id === id) return c[i]; return null; }
  var SIZE_BUCKETS = [
    { id: "dim", name: "5 mm or less", max: 5 }, { id: "small", name: "6 to 9 mm", max: 9 },
    { id: "mid", name: "10 to 19 mm", max: 19 }, { id: "large", name: "20 mm or more", max: 999 }
  ];
  function sizeBucket(mm) { for (var i = 0; i < SIZE_BUCKETS.length; i++) if (mm <= SIZE_BUCKETS[i].max) return SIZE_BUCKETS[i].id; return "large"; }
  function polypPlan(paris, mm) {
    if (paris === "IIc" || paris === "III") return "A depressed or excavated area raises the chance of deep invasion: look closely, take photos and discuss before any resection.";
    if (mm <= 9) return "Cold snare is the usual way to remove a polyp under 10 mm.";
    if (paris === "Ip") return "Snare at the stalk; for a large head or thick stalk, prevent bleeding first (for example a loop or clips on the stalk).";
    if (mm < 20) return "Snare resection, with or without a submucosal lift, by an endoscopist trained in it.";
    return "A large lesion: map it, photograph it and plan resection (such as endoscopic mucosal resection) at an expert centre.";
  }

  /* ---------- landmarks ----------
     at: cm along the route; near/far: visible when the tip is between at - far and at - near (the landmark ahead);
     retro: only in retroflexion; centred: the lumen must be near the centre for a useful photo. */
  var LANDMARKS = {
    ogd: [
      { id: "uos", name: "Upper oesophagus", at: 22, near: 0, far: 4, centred: true },
      { id: "zline", name: "Z-line (squamocolumnar junction)", at: 39, near: 0.5, far: 5, centred: true, depth: true },
      { id: "pinch", name: "Diaphragmatic pinch", at: 40.5, near: 0.3, far: 3.5, centred: true, depth: true },
      { id: "cardia", name: "Cardia and fundus in retroflexion", at: 46, near: -12, far: 6, retro: true },
      { id: "body", name: "Gastric body, greater curve", at: 49, near: 0.5, far: 6, centred: false },
      { id: "antrum", name: "Antrum", at: 59, near: 0.5, far: 5, centred: true },
      { id: "pylorus", name: "Pylorus", at: 61.5, near: 0.3, far: 4, centred: true },
      { id: "bulb", name: "Duodenal bulb", at: 64.5, near: 0, far: 2.5, centred: false },
      { id: "d2", name: "Second part of the duodenum with the papilla", at: 71, near: 0, far: 3.5, centred: true }
    ],
    colon: [
      { id: "rectum", name: "Rectum", at: 8, near: 0, far: 4, centred: true },
      { id: "sigmoid", name: "Sigmoid colon", at: 26, near: 0, far: 4, centred: true },
      { id: "splenic", name: "Splenic flexure (blue hue of the spleen)", at: 52, near: 0, far: 3, centred: false },
      { id: "transverse", name: "Transverse colon (triangular folds)", at: 62, near: 0, far: 4, centred: true },
      { id: "hepatic", name: "Hepatic flexure (blue hue of the liver)", at: 74, near: 0, far: 3, centred: false },
      { id: "icv", name: "Ileocaecal valve", at: 88.5, near: 0.4, far: 4, centred: false },
      { id: "ao", name: "Appendiceal orifice", at: 91.2, near: 0.3, far: 4.5, centred: false }
    ]
  };
  /* Saliva in the oesophagus, fixed to the wall. FOAM: patches of fine white froth just below the upper sphincter (as in
     real video: a carpet of tiny bubbles round the lumen), drawn as part of the 3D wall; hl is the half length in cm,
     hw the half width in clock hours. SALIVA: clusters of larger clear bubbles further down, drawn on the 2D layer.
     Each has an amount in the state (st.froth, st.bubbles) that suction near the tip takes away, and a wash thins. */
  var FOAM = [{ at: 20.0, clock: 6, hl: 1.1, hw: 3.2 }, { at: 21.2, clock: 10.5, hl: 0.9, hw: 2.4 }, { at: 21.9, clock: 2, hl: 1.0, hw: 2.6 }, { at: 23.6, clock: 7.5, hl: 0.7, hw: 1.8 },
    // Swallowed saliva and mucus froth on the dependent wall of the gastric body (GastroHUN: bubbles and strands there).
    { at: 45.5, clock: 6.5, hl: 1.4, hw: 1.6 }, { at: 48.8, clock: 5, hl: 1.0, hw: 1.2 }];
  var SALIVA = [{ at: 22.5, clock: 6.5, n: 14 }, { at: 26, clock: 8, n: 9 }, { at: 29.5, clock: 5.5, n: 18 }, { at: 33, clock: 7, n: 11 }, { at: 36.5, clock: 4.5, n: 8 }];
  function salivaStep(st, suction, wash, dt) {
    function clear(list, amt) {
      for (var i = 0; i < list.length; i++) {
        var z = list[i].at - st.s;
        if (suction && z > -0.5 && z < 3.5) amt[i] = Math.max(0, amt[i] - dt * 0.5 * (1.15 - z / 3.5));
        if (wash && z > -0.5 && z < 5) amt[i] = Math.max(0, amt[i] - dt * 0.15);
      }
    }
    if (st.froth) clear(FOAM, st.froth);
    if (st.bubbles) clear(SALIVA, st.bubbles);
  }
  function landmarkById(routeId, id) { var l = LANDMARKS[routeId]; for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }

  /* ---------- cases ---------- */
  var CASES = [
    {
      id: "ogd-photo", route: "ogd", level: "Start here", title: "Diagnostic OGD: the photo set",
      stem: "A 45 year old with dyspepsia for a first diagnostic OGD. Pass the scope to the second part of the duodenum, then photograph every landmark, including the cardia in retroflexion.",
      goal: { reach: "d2", landmarks: ["uos", "zline", "pinch", "cardia", "body", "antrum", "pylorus", "bulb", "d2"] },
      teach: "A full photo set proves a complete examination and lets a colleague compare next time. Retroflexion is the only way to see the cardia and fundus well.",
      refs: ["Rey JF, Lambert R. ESGE recommendations for quality control in gastrointestinal endoscopy: guidelines for image documentation in upper and lower GI endoscopy. Endoscopy 2001;33(10):901-903.",
             "Bisschops R et al. Performance measures for upper gastrointestinal endoscopy: a European Society of Gastrointestinal Endoscopy (ESGE) Quality Improvement Initiative. Endoscopy 2016;48(9):843-864."],
      findings: function () { return []; }
    },
    {
      id: "ogd-la", route: "ogd", level: "Classify", title: "Heartburn: grade the oesophagitis",
      stem: "A 52 year old with heartburn on most days for a year despite antacids. Examine the lower oesophagus, mark the mucosal breaks and grade them.",
      goal: { reach: "goj", landmarks: ["zline", "pinch"] },
      teach: "Grade on the worst area, after washing, with the oesophagus well distended. Barrett's oesophagus and a hiatus hernia are recorded separately (Prague criteria for Barrett's).",
      refs: SCHEMES.la.refs,
      findings: function (r) {
        var g = pick(r, ["A", "B", "C", "D"]);
        return [{ id: "la1", kind: "esoph", scheme: "la", cls: g, at: esophAt(g), clock: pick(r, [1, 3, 5, 7, 9, 11]), sizeMm: g === "A" ? 4 : 9, hidden: false }];
      }
    },
    {
      id: "ogd-bleed", route: "ogd", level: "Classify", title: "Melaena: find the ulcer",
      stem: "A 67 year old on aspirin with melaena and a haemoglobin of 8.9 g/dL, resuscitated, now on the list within 24 hours. Find the bleeding point, mark it and give its Forrest class.",
      goal: { reach: "d2", landmarks: ["pylorus", "bulb"] },
      teach: "Forrest class guides both endoscopic treatment and the chance of rebleeding. Wash the base before you call it: a clot that washes away was not adherent.",
      refs: SCHEMES.forrest.refs,
      findings: function (r) {
        var f = pick(r, ["Ia", "Ib", "IIa", "IIb", "IIc", "III"]);
        var where = r() < 0.5 ? { at: 64.2, clock: pick(r, [10, 11, 12, 1]) } : { at: 58.5, clock: pick(r, [5, 6, 7]) };
        return [{ id: "ulcer1", kind: "ulcer", scheme: "forrest", cls: f, at: where.at, clock: where.clock, sizeMm: 12, hidden: false }];
      },
      blood: true
    },
    {
      id: "colon-screen", route: "colon", level: "Navigate", title: "Screening colonoscopy: reach the caecum",
      stem: "A 60 year old, positive faecal immunochemical test, for colonoscopy. Reach the caecum without hurting the patient, photograph the caecal landmarks, withdraw slowly and score the bowel preparation.",
      goal: { reach: "caecum", landmarks: ["icv", "ao"], inspection: true, bbps: true },
      teach: "Caecal intubation is proven by photos of the appendiceal orifice and the ileocaecal valve. Pull back to straighten a loop rather than pushing through it. Score the preparation after washing.",
      refs: ["Kaminski MF et al. Performance measures for lower gastrointestinal endoscopy: a European Society of Gastrointestinal Endoscopy (ESGE) Quality Improvement Initiative. Endoscopy 2017;49(4):378-397.", SCHEMES.bbps.refs[0]],
      findings: function () { return []; }
    },
    {
      id: "colon-polyps", route: "colon", level: "Detect", title: "Polyp hunt: detect and describe",
      stem: "A 58 year old for surveillance colonoscopy. Reach the caecum, then on the way out find every polyp, mark it, give its Paris type and size.",
      goal: { reach: "caecum", landmarks: ["icv", "ao"], inspection: true },
      teach: "Most polyps are found on the way out. Look behind folds by deflecting the tip and twisting, wash away residue, and take your time.",
      refs: [SCHEMES.paris.refs[0], "Ferlitsch M et al. Colorectal polypectomy and endoscopic mucosal resection: European Society of Gastrointestinal Endoscopy (ESGE) Guideline, update 2024. Endoscopy 2024;56(7):516-545."],
      findings: function (r) {
        var types = ["Is", "Is", "IIa", "Ip", "Isp", "IIa", "IIb", "IIc"];
        var spots = [{ at: 83, seg: "ascending" }, { at: 66, seg: "transverse" }, { at: 58, seg: "transverse" }, { at: 44, seg: "descending" }, { at: 30, seg: "sigmoid" }, { at: 20, seg: "sigmoid" }, { at: 9.5, seg: "rectum" }];
        var n = 3 + Math.floor(r() * 2), out = [], used = {};
        while (out.length < n) {
          var i = Math.floor(r() * spots.length);
          if (used[i]) continue; used[i] = 1;
          var p = pick(r, types);
          var mm = p === "Ip" ? 10 + Math.floor(r() * 12) : (p === "IIb" || p === "IIc" ? 6 + Math.floor(r() * 10) : 3 + Math.floor(r() * 14));
          out.push({ id: "p" + (out.length + 1), kind: "polyp", scheme: "paris", cls: p, at: spots[i].at + (r() - 0.5), clock: 1 + Math.floor(r() * 12), sizeMm: mm, hidden: r() < 0.45 });
        }
        out.sort(function (a, b) { return b.at - a.at; });
        return out;
      }
    }
  ];
  /* Where an erosion's tap target sits: the middle of its longest streak, which runs up from the Z-line (38.9 cm) for
     0.45 cm (grade A), 1.3 (B), 1.6 (C) or 2 (D). */
  function esophAt(grade) { return { A: 38.67, B: 38.25, C: 38.1, D: 37.9 }[grade] || 38.25; }
  function caseById(id) { for (var i = 0; i < CASES.length; i++) if (CASES[i].id === id) return CASES[i]; return null; }

  /* ---------- state ---------- */
  function newState(caseId, seed) {
    var c = caseById(caseId); if (!c) throw new Error("no case " + caseId);
    var route = ROUTES[c.route], r = rng(seed || 1);
    var st = {
      caseId: c.id, routeId: route.id, seed: seed || 1,
      s: route.start, loop: 0, tipX: 0, tipY: 0, torque: 0, air: 0.55,
      contact: 0, comfort: 100, t: 0, wallTime: 0, maxLoop: 0, maxS: route.start,
      retro: false, pressure: 0, position: "left", washing: 0, suctioning: 0,
      reached: false, reachedT: null, withdrawEndT: null, ended: false,
      captures: [], marks: [], misses: 0, bbpsAnswer: null,
      look: {}, fluid: {}, clean: {}, msgs: [], swallowT: 0, fossa: {},
      // The lens: fogged on entry, wet after a wash (a film and a drop that slides off), smeared by the wall.
      lens: { fog: 1, wet: 0, smear: 0, smearSeed: 0, drop: null, washing: false },
      // The hand on the scope: the view's offset from the set tip (lag behind the wheels, drift, tremor) and roll.
      hand: { x: 0, y: 0, roll: 0, lx: 0, ly: 0, px: null, py: null, t: 0, ph: ((seed || 1) * 0.618) % 1 * 6.283 }
    };
    st.findings = c.findings(r);
    if (route.id === "colon") {
      // Preparation: a Boston score per region (what you should give after washing), and extra residue that washing clears.
      var prepSets = [[3, 3, 3], [2, 3, 3], [2, 2, 3], [1, 2, 2], [2, 2, 2], [3, 2, 2], [1, 1, 2]];
      var pp = c.id === "colon-screen" ? pick(r, prepSets) : pick(r, [[3, 3, 3], [2, 3, 3], [3, 2, 3]]);
      st.bbps = { right: pp[0], transverse: pp[1], left: pp[2] };
      st.residue = { right: 0.55, transverse: 0.55, left: 0.55 };
    }
    if (c.blood) { st.bloodLake = 0.8; st.bleedFilm = 1; }
    if (route.id === "ogd") {
      var r2 = rng((seed || 1) * 7 + 1);
      st.froth = FOAM.map(function (f, i) { return i === 0 ? 1 : 0.55 + 0.45 * r2(); });
      st.bubbles = SALIVA.map(function () { return 1; });
    }
    return st;
  }
  function route(st) { return ROUTES[st.routeId]; }
  function caseOf(st) { return caseById(st.caseId); }

  /* Where the lumen ahead sits on screen, in view units. help() softens a flexure when the patient position or abdominal
     pressure suits it. */
  function helpFactor(st, seg) {
    var f = 1;
    if (seg && seg.helps && seg.helps.position && seg.helps.position === st.position) f *= 0.55;
    return f;
  }
  function lumenOffset(st, ahead) {
    var rt = route(st), s = st.s + (ahead || 0), b = bendAt(rt, s), seg = segAt(rt, s);
    var h = helpFactor(st, seg);
    var v = rot(b.x * h, b.y * h, -twist(st)), H = st.hand;
    return { x: v.x - st.tipX - (H ? H.x : 0), y: v.y - st.tipY - (H ? H.y : 0) };
  }
  /* The twist the view shows: the scope's torque plus the hand's small roll. Everything that draws or hit-tests the
     view uses this, so the picture and the tap test move together. */
  function twist(st) { return st.torque + (st.hand ? st.hand.roll : 0); }
  /* The hand, in real seconds. Lag: the tip follows the wheels with about 0.15 s of slack. Drift and tremor: sums of
     slow and fast sines, sized so an idle hand moves the view about as the quietest third of real colonoscopy video
     does (REAL-Colon 001-011: pan 0.004 to 0.07 frame widths a second, roll about 0.1 to 0.5 degrees a second). */
  var HAND_LAG = 0.15;
  function handStep(st, dt) {
    var H = st.hand; if (!H) return;
    if (H.px != null) { H.lx -= st.tipX - H.px; H.ly -= st.tipY - H.py; }
    var k = Math.exp(-dt / HAND_LAG); H.lx *= k; H.ly *= k; H.px = st.tipX; H.py = st.tipY;
    H.t += dt;
    var t = H.t * 6.2832, p = H.ph;
    H.x = H.lx + 0.016 * Math.sin(0.23 * t + p) + 0.009 * Math.sin(0.61 * t + 2.1 * p) + 0.0012 * Math.sin(8.7 * t + p);
    H.y = H.ly + 0.014 * Math.sin(0.29 * t + 1.7 * p) + 0.008 * Math.sin(0.53 * t + 0.4 * p) + 0.0012 * Math.sin(9.3 * t);
    H.roll = 0.0032 * Math.sin(0.17 * t + 3 * p) + 0.0014 * Math.sin(0.47 * t + p);
  }
  function misalign(st) { var o = lumenOffset(st, 1.5); return len(o.x, o.y); }

  /* Perspective: lumen radius on screen at z cm ahead of the tip. */
  function ringRadius(st, z, sAbs) {
    var rt = route(st), r = radiusAt(rt, sAbs), air = 0.45 + 0.55 * clamp(st.air, 0, 1);
    return 0.92 * r * air / Math.pow(Math.max(z, 0.25), 0.85);
  }
  /* Centre of the lumen ring z cm ahead: near rings sit round the tip, far rings drift towards the lumen direction. */
  function ringCentre(st, z) {
    var o = lumenOffset(st, Math.min(z * 0.6, 6));
    var g = 1 - Math.exp(-z / 2.6);
    return { x: o.x * g * 1.15, y: o.y * g * 1.15 };
  }
  /* Screen position of a point on the wall at sAbs (cm along the route) and clock hour (patient frame). */
  function project(st, sAbs, clock, lift) {
    var z = sAbs - st.s;
    if (z < 0.25) return null;
    var c = ringCentre(st, z), r = ringRadius(st, z, sAbs) * (lift == null ? 1 : lift);
    var a = clockRad(clock) + twist(st);
    var x = c.x + Math.sin(a) * r, y = c.y - Math.cos(a) * r;
    return { x: x, y: y, z: z, r: r, onScreen: x * x + y * y < 1.1 };
  }

  /* ---------- visibility ---------- */
  function lookDir(st) {
    // Where the tip is pointing in the patient frame (deflection with the twist taken off), as a clock hour, or null.
    var m = len(st.tipX, st.tipY); if (m < 0.3) return null;
    var v = rot(st.tipX, st.tipY, st.torque);
    var a = Math.atan2(v.x, -v.y); if (a < 0) a += Math.PI * 2;
    return a / (Math.PI * 2) * 12;
  }
  function clockGap(a, b) { var d = Math.abs(a - b) % 12; return d > 6 ? 12 - d : d; }
  function obscured(st, sAbs) {
    // Residue in the colon hides the wall until washed. Returns 0 (clear) to 1 (hidden).
    if (!st.bbps) return 0;
    var seg = segAt(route(st), sAbs), reg = seg.prep; if (!reg) return 0;
    var base = [0.9, 0.5, 0.15, 0][st.bbps[reg]];
    return clamp(base * 0.85 + st.residue[reg] * (1 - base), 0, 1);
  }
  function findingVisible(st, f) {
    if (st.retro) return false;
    var z = f.at - st.s;
    if (z < 0.6 || z > (f.hidden ? 4 : 8)) return false;
    var p = project(st, f.at, f.clock, f.kind === "esoph" ? 1 : 0.96); if (!p || !p.onScreen) return false;
    if (misalign(st) > 1.05) return false;
    if (f.hidden) { var ld = lookDir(st); if (ld == null || clockGap(ld, f.clock) > 2.2) return false; }
    if (obscured(st, f.at) > 0.75) return false;
    return true;
  }
  function landmarkVisible(st, lm) {
    if (lm.retro) {
      var seg = segAt(route(st), st.s);
      return st.retro && !!seg.retro;
    }
    if (st.retro) return false;
    var z = lm.at - st.s;
    if (z < lm.near || z > lm.far) return false;
    if (lm.centred && misalign(st) > 0.55) return false;
    if (st.contact > 0.5) return false;
    return true;
  }
  function visibleLandmarks(st) {
    var V = G.ENDOLAB_VIDEO;
    if (V && V.active && V.active(st) && V.landmarks) {
      var pts = V.landmarks(st);
      if (pts && pts.length) {
        if (st.contact > 0.5) return [];
        var out = [], seen = {};
        for (var i = 0; i < pts.length; i++) {
          var p = pts[i];
          if (seen[p.id] || len(p.x, p.y) > 0.6) continue;
          var lm = landmarkById(st.routeId, p.id);
          if (lm) { seen[p.id] = 1; out.push(lm); }
        }
        return out;
      }
    }
    return LANDMARKS[st.routeId].filter(function (lm) { return landmarkVisible(st, lm); });
  }

  /* ---------- actions ---------- */
  function setTip(st, x, y) { var m = len(x, y); if (m > 1) { x /= m; y /= m; } st.tipX = x; st.tipY = y; }
  function note(st, text) { st.msgs.push({ t: st.t, text: text }); if (st.msgs.length > 20) st.msgs.shift(); }
  function canRetro(st) { var seg = segAt(route(st), st.s); return !!seg.retro && st.air >= 0.45; }
  function toggleRetro(st) {
    if (st.retro) { st.retro = false; return true; }
    if (!canRetro(st)) { note(st, "Retroflex in the gastric body or antrum with the stomach inflated."); return false; }
    st.retro = true; return true;
  }
  function setPosition(st, p) { if (p === "left" || p === "right" || p === "supine") st.position = p; }
  function press(st) { st.pressure = 6; }

  /* step: dt real seconds. input: {push: -1..1, twist: -1..1, air: bool, suction: bool, wash: bool}. */
  function step(st, input, dt) {
    if (st.ended) return st;
    input = input || {};
    dt = clamp(dt || 0, 0, 0.25);
    var rt = route(st), end = routeEnd(rt), seg = segAt(rt, st.s);
    var priorDepth = st.s;
    var push = clamp(input.push || 0, -1, 1), twist = clamp(input.twist || 0, -1, 1);
    st.t += dt * TIME_SCALE;
    if (st.pressure > 0) st.pressure = Math.max(0, st.pressure - dt);

    st.torque += twist * 1.6 * dt;
    if (st.torque > Math.PI) st.torque -= Math.PI * 2;
    if (st.torque < -Math.PI) st.torque += Math.PI * 2;

    if (input.air) st.air = clamp(st.air + 0.35 * dt, 0, 1);
    if (input.suction) {
      st.air = clamp(st.air - 0.5 * dt, 0.1, 1);
      if (st.bloodLake) st.bloodLake = Math.max(0.15, st.bloodLake - 0.25 * dt);
      if (seg.prep) st.residue[seg.prep] = Math.max(0, st.residue[seg.prep] - 0.12 * dt);
    }
    if (input.wash) {
      st.washing = 0.6;
      if (seg.prep) st.residue[seg.prep] = Math.max(0, st.residue[seg.prep] - 0.18 * dt);
      if (st.bloodLake) st.bloodLake = Math.max(0.1, st.bloodLake - 0.12 * dt);
      if (st.bleedFilm != null) st.bleedFilm = Math.max(0, st.bleedFilm - 1.2 * dt);
      st.clean[seg.id] = 1;
    } else {
      st.washing = Math.max(0, st.washing - dt);
      // Blood from an active bleeder runs back over the washed wall within a few seconds.
      if (st.bleedFilm != null) st.bleedFilm = Math.min(1, st.bleedFilm + 0.22 * dt);
    }

    var mis = misalign(st), canGo = st.comfort > 12;
    var contact = 0;
    if (st.retro) {
      // In retroflexion the scope looks back at the cardia: pulling back brings it closer; pushing is blocked.
      if (push < 0) st.s = Math.max(seg.from + 0.5, st.s + push * 3 * dt);
    } else if (push > 0) {
      var align = clamp(1 - mis / 0.95, 0, 1);
      if (seg.sphincter && mis > seg.sphincter) align = 0;
      if (st.s >= end - 0.4) { align = 0; contact = 1; }
      if (st.air < 0.25) align *= 0.4;
      var speed = 5 * push * dt;
      var loopShare = 0;
      if (seg.loop) {
        loopShare = seg.loop + (1 - align) * 0.6;
        if (st.pressure > 0) loopShare *= 0.35;
        if (seg.id === "sigmoid" && twist > 0) loopShare *= 0.6;
        loopShare = clamp(loopShare, 0, 0.95);
      }
      if (!canGo) { align = 0; note(st, "The patient is in pain. Pull back to straighten before you push again."); }
      var adv = speed * Math.pow(align, 1.2) * (1 - loopShare);
      st.s = Math.min(end - 0.3, st.s + adv);
      if (seg.loop) st.loop = Math.min(40, st.loop + speed * Math.max(loopShare, align < 0.2 ? 0.7 : 0));
      if (align < 0.25) contact = Math.max(contact, 1 - align / 0.25);
    } else if (push < 0) {
      var pull = -push * 5 * dt;
      if (st.loop > 0) {
        var red = pull * (twist > 0 ? 2.2 : 1.5);
        var used = Math.min(st.loop, red);
        st.loop -= used;
        pull = Math.max(0, pull - used / 1.5);
      }
      st.s = Math.max(0.5, st.s - pull);
    }
    // The pyriform fossae, either side of the larynx: seen when the view swings to that side near the start.
    if (seg.id === "pharynx" && st.s < 10) { var fo = lumenOffset(st, 1.5); if (fo.y > 0.3 && Math.abs(fo.x) > 0.6) st.fossa[fo.x > 0 ? "left" : "right"] = 1; }
    if (seg.sphincter && push > 0 && mis <= seg.sphincter) st.swallowT += dt;
    st.contact = lerp(st.contact, contact, clamp(dt * 8, 0, 1));
    if (st.contact > 0.5) st.wallTime += dt;
    lensStep(st, !!input.wash, dt);
    handStep(st, dt);
    st.suctioning = input.suction ? 1 : Math.max(0, (st.suctioning || 0) - dt * 3);
    salivaStep(st, !!input.suction, !!input.wash, dt);
    st.maxLoop = Math.max(st.maxLoop, st.loop);
    st.maxS = Math.max(st.maxS, st.s);

    // Comfort: pushing into the wall, a loop and too much air in the colon all hurt; quiet time lets it recover.
    var hurt = 0;
    if (contact > 0.5 && push > 0) hurt += 10;
    if (st.loop > 8) hurt += (st.loop - 8) * 0.9;
    if (rt.id === "colon" && st.air > 0.85) hurt += 2.5;
    if (rt.id === "ogd" && seg.id === "pharynx" && push > 0 && mis > 0.4) hurt += 6;
    st.comfort = clamp(st.comfort - hurt * dt + (hurt === 0 ? 3 * dt : 0), 0, 100);

    if (st.reached && rt.id === "colon" && st.s <= priorDepth && !viewProblem(st)) {
      var ld = lookDir(st), zone = segAt(rt, st.s);
      if (ld != null) {
        var cells = st.look[zone.id] || (st.look[zone.id] = {});
        var bands = Math.ceil((zone.to - zone.from) / 3);
        var band = Math.min(bands - 1, Math.floor((st.s - zone.from) / 3));
        var sector = Math.round(ld * 8 / 12) % 8;
        var index = band * 8 + sector;
        cells[index] = Math.min(1, (cells[index] || 0) + dt / 0.25);
      }
    }
    var goal = caseOf(st).goal;
    if (!st.reached && goal.reach) {
      var target = segById(rt, goal.reach);
      if (target && st.s >= target.from + (goal.reach === "caecum" ? 3.5 : 1)) {
        st.reached = true; st.reachedT = st.t;
        note(st, goal.reach === "caecum" ? "Caecum reached. Photograph the valve and the appendiceal orifice, then withdraw slowly." : "Target reached. Withdraw slowly and examine as you go.");
      }
    }
    return st;
  }

  /* The lens, in real seconds (timings measured on real video: fog clears in a few seconds, the view stays soft for
     about 5 s after a flush, a smear lasts until washed or wiped off by the mucosa). Drop position in view units. */
  function lensStep(st, wash, dt) {
    var L = st.lens; if (!L) return;
    L.fog = Math.max(0, L.fog - dt / 3.5 - (wash ? dt * 1.5 : 0));
    if (st.contact > 0.5) {
      if (L.smear < 0.05) L.smearSeed = (st.t * 7.13) % 10;
      L.smear = Math.min(1, L.smear + dt * 0.9 * st.contact);
    } else L.smear = Math.max(0, L.smear - dt / 7 - (wash ? dt * 1.2 : 0));
    if (wash) { L.wet = 1; L.washing = true; L.drop = null; }
    else {
      L.wet = Math.max(0, L.wet - dt / 2.5);
      if (L.washing) {
        // The flush leaves a drop on the lens, off centre, that slides down and off.
        var h = function (k) { var x = Math.sin((st.t + k) * 91.7) * 43758.5; return x - Math.floor(x); };
        L.drop = { x: (h(1) - 0.5) * 1.1, y: -0.55 + 0.5 * h(2), r: 0.13 + 0.07 * h(3), vy: 0, age: 0, a: 1 };
      }
      L.washing = false;
    }
    var d = L.drop;
    if (d) {
      d.age += dt; d.vy += dt * (d.age < 0.8 ? 0.02 : 0.12); d.y += d.vy * dt; d.x += Math.sin(d.age * 2.1) * 0.01 * dt;
      if (d.age > 4) d.a = Math.max(0, d.a - dt / 1.5);
      if (d.y - d.r > 1.05 || d.a <= 0) L.drop = null;
    }
  }

  /* Photo: records the landmarks in view now. */
  function capture(st) {
    var seen = visibleLandmarks(st), out = [];
    for (var i = 0; i < seen.length; i++) {
      var lm = seen[i], dup = false;
      for (var j = 0; j < st.captures.length; j++) if (st.captures[j].id === lm.id) dup = true;
      var cap = { id: lm.id, name: lm.name, t: st.t, cm: Math.round(st.s + st.loop + (lm.at - st.s)) };
      if (!dup) st.captures.push(cap);
      out.push(cap);
    }
    if (!out.length) st.captures.push({ id: null, name: "Photo", t: st.t, cm: Math.round(st.s + st.loop) });
    return out;
  }
  /* Tap at (x, y) in view units: returns the finding hit (visible and within reach of the tap) or null, and counts misses. */
  function findingRadius(st, f, p) {
    var rt = route(st), r = radiusAt(rt, f.at);
    return clamp(f.sizeMm * 0.05 * p.r / r, 0.04, 0.6);
  }
  function hitTest(st, x, y) {
    var best = null, bd = 1e9;
    for (var i = 0; i < st.findings.length; i++) {
      var f = st.findings[i];
      // A real lesion clip on screen: score the tap on where its lesion is drawn.
      var V = G.ENDOLAB_VIDEO, lp = V && V.lesionPoint ? V.lesionPoint(st, f) : null;
      if (lp) { var dl = len(x - lp.x, y - lp.y); if (dl < lp.r + 0.16 && dl < bd) { bd = dl; best = f; } continue; }
      if (!findingVisible(st, f)) continue;
      var p = project(st, f.at, f.clock, f.kind === "esoph" ? 1 : 0.96);
      var d = len(x - p.x, y - p.y), lim = findingRadius(st, f, p) + 0.16;
      if (f.kind === "esoph") lim += 0.12;
      if (d < lim && d < bd) { bd = d; best = f; }
    }
    return best;
  }
  function markAt(st, x, y) {
    var f = hitTest(st, x, y);
    if (!f) { st.misses++; return null; }
    return f;
  }
  function answer(st, findingId, cls, size) {
    for (var i = 0; i < st.marks.length; i++) if (st.marks[i].id === findingId) { st.marks[i].cls = cls; st.marks[i].size = size || null; return st.marks[i]; }
    var m = { id: findingId, cls: cls, size: size || null, t: st.t }; st.marks.push(m); return m;
  }
  function end(st) { if (!st.ended) { st.ended = true; st.withdrawEndT = st.t; } return st; }

  /* ---------- scoring ---------- */
  function withdrawalMinutes(st) { if (!st.reached || st.reachedT == null) return 0; return ((st.withdrawEndT != null ? st.withdrawEndT : st.t) - st.reachedT) / 60; }
  function viewProblem(st) {
    if (st.medium === "Frame pending") return "Waiting for the next frame";
    if (st.contact > 0.25) return "Wall contact";
    if (st.washing > 0 || st.lens.wet > 0.45) return "Wash in progress";
    if (st.lens.fog > 0.35 || st.lens.smear > 0.5) return "Lens obscured";
    if (obscured(st, st.s) > 0.45) return "Residue obscures the view";
    return "";
  }
  function inspection(st) {
    return route(st).segments.map(function (sg) {
      var cells = st.look[sg.id] || {}, total = Math.ceil((sg.to - sg.from) / 3) * 8, seen = 0;
      for (var i = 0; i < total; i++) seen += cells[i] || 0;
      return { name: sg.name, seen: seen, total: total };
    });
  }
  function coverage(st) {
    var seen = 0, total = 0;
    inspection(st).forEach(function (x) { seen += x.seen; total += x.total; });
    return total ? seen / total : 0;
  }
  function score(st) {
    var c = caseOf(st), g = c.goal, rt = route(st), parts = [];
    var target = g.reach ? segById(rt, g.reach) : null;
    parts.push({ id: "reach", label: (st.reached ? "Reached " : "Progress toward ") + (target ? target.name.toLowerCase() : "the target"), got: st.reached ? 20 : Math.round(20 * clamp((st.maxS - rt.start) / ((target ? target.from : routeEnd(rt)) - rt.start), 0, 0.9)), max: 20 });
    var lmGot = 0, missing = [];
    for (var i = 0; i < g.landmarks.length; i++) {
      var hit = false; for (var j = 0; j < st.captures.length; j++) if (st.captures[j].id === g.landmarks[i]) hit = true;
      if (hit) lmGot++; else missing.push(landmarkById(rt.id, g.landmarks[i]).name);
    }
    parts.push({ id: "photos", label: "Landmark photos " + lmGot + " of " + g.landmarks.length, got: Math.round(20 * lmGot / Math.max(1, g.landmarks.length)), max: 20, missing: missing });
    var f = st.findings, found = 0, right = 0, sizeRight = 0, rows = [];
    for (var a = 0; a < f.length; a++) {
      var mk = null; for (var b = 0; b < st.marks.length; b++) if (st.marks[b].id === f[a].id) mk = st.marks[b];
      if (mk) found++;
      var ok = !!(mk && mk.cls === f[a].cls); if (ok) right++;
      var sizeOk = f[a].scheme === "paris" ? !!(mk && mk.size === sizeBucket(f[a].sizeMm)) : null;
      if (sizeOk) sizeRight++;
      rows.push({ finding: f[a], mark: mk, ok: ok, sizeOk: sizeOk });
    }
    if (f.length) {
      parts.push({ id: "detect", label: "Findings detected " + found + " of " + f.length, got: Math.round(20 * found / f.length), max: 20 });
      var hasSize = f[0].scheme === "paris";
      var clsMax = 20, clsGot = Math.round(clsMax * (hasSize ? (right * 0.7 + sizeRight * 0.3) : right) / f.length);
      parts.push({ id: "classify", label: "Classified correctly " + right + " of " + f.length + (hasSize ? ", size " + sizeRight + " of " + f.length : ""), got: clsGot, max: clsMax });
    }
    var tech = 20, wall = Math.round(st.wallTime * 10) / 10;
    tech -= Math.min(10, wall * 1.2);
    tech -= Math.min(6, Math.max(0, st.maxLoop - 8) * 0.4);
    tech -= Math.min(4, st.misses * 1);
    // Clean technique counts only for the distance covered: a short run cannot earn full marks for it.
    var progress = st.reached ? 1 : clamp((st.maxS - rt.start) / ((target ? target.from : routeEnd(rt)) - rt.start), 0, 1);
    tech = Math.max(0, Math.round(tech * progress));
    parts.push({ id: "technique", label: "Technique and comfort", got: tech, max: 20, wall: wall, loop: Math.round(st.maxLoop), comfortLow: Math.round(st.comfort) });
    if (g.inspection) {
      var wm = withdrawalMinutes(st), cov = coverage(st);
      parts.push({ id: "withdrawal", label: "Withdrawal " + (Math.round(wm * 10) / 10) + " simulated min, " + Math.round(cov * 100) + "% of viewing sectors", got: st.reached ? Math.round(20 * cov) : 0, max: 20, minutes: wm, coverage: cov });
    }
    if (g.bbps && st.bbps) {
      var bb = 0, ans = st.bbpsAnswer || {};
      ["right", "transverse", "left"].forEach(function (k) { if (ans[k] != null && +ans[k] === st.bbps[k]) bb++; });
      parts.push({ id: "bbps", label: "Bowel preparation scores " + bb + " of 3 right", got: Math.round(20 * bb / 3), max: 20 });
    }
    var got = 0, max = 0; parts.forEach(function (p) { got += p.got; max += p.max; });
    return { total: Math.round(100 * got / max), got: got, max: max, parts: parts, findings: rows };
  }
  function bbpsTotal(o) { return (+o.right || 0) + (+o.transverse || 0) + (+o.left || 0); }
  function bbpsAdequate(o) { return bbpsTotal(o) >= 6 && +o.right >= 2 && +o.transverse >= 2 && +o.left >= 2; }

  /* Coaching line for the coached mode: one plain instruction from the current state. */
  function coach(st) {
    var rt = route(st), seg = segAt(rt, st.s), o = lumenOffset(st, 1.5), m = len(o.x, o.y);
    if (st.retro) return "Retroflexed: photograph the cardia, then straighten the tip.";
    if (st.comfort < 25) return "The patient is uncomfortable. Pull back gently with a clockwise twist to straighten.";
    if (st.loop > 10) return "A loop is forming. Pull back, twist clockwise, or ask for abdominal pressure.";
    if (st.air < 0.3) return "The lumen has collapsed. Add some air.";
    if (st.contact > 0.5) return "Red-out: the tip is against the wall. Pull back a little and find the lumen.";
    if (seg.id === "pharynx" && st.s < 9 && !st.reached && !(st.fossa.left && st.fossa.right)) {
      if (st.fossa.left || st.fossa.right) return (st.fossa.left ? "Left" : "Right") + " side seen. Now steer " + (st.fossa.left ? "right" : "left") + " to see the other pyriform fossa.";
      return "Look first: steer left, then right, to see the pyriform fossa on each side of the larynx.";
    }
    if (m > 0.3) {
      var dir = (o.y < -0.15 ? "up" : (o.y > 0.15 ? "down" : "")) + ((o.x < -0.15 || o.x > 0.15) && (o.y < -0.15 || o.y > 0.15) ? " and " : "") + (o.x < -0.15 ? "left" : (o.x > 0.15 ? "right" : ""));
      if (seg.id === "pharynx") return "Go for the oesophageal opening, not the glottis. Steer " + dir + ".";
      return "The lumen is " + dir + ". Steer " + dir + " before you push.";
    }
    if (seg.id === "pharynx") return "The oesophageal opening is ahead, behind the larynx. Push gently as the patient swallows.";
    if (seg.sphincter) return "Centred on the " + seg.name.toLowerCase() + ". Push gently to pass.";
    if (seg.helps && seg.helps.position && st.position !== seg.helps.position) return "At the " + seg.name.toLowerCase() + ", turning the patient " + (seg.helps.position === "right" ? "onto the right side" : "onto the left side") + " can help.";
    if (seg.retro && caseOf(st).goal.landmarks.indexOf("cardia") >= 0 && !hasCapture(st, "cardia")) return "In the stomach: retroflex to see the cardia, take a photo, then straighten.";
    if (st.reached) return "Withdraw slowly, look behind each fold, wash where needed.";
    return "Lumen centred. Push gently.";
  }
  function hasCapture(st, id) { for (var i = 0; i < st.captures.length; i++) if (st.captures[i].id === id) return true; return false; }

  /* Quick classify drill: one question built from a scheme and a seed. */
  function drillQuestion(seed, schemeId) {
    var r = rng(seed), ids = ["forrest", "la", "paris"];
    var sc = schemeId || pick(r, ids), cls = pick(r, SCHEMES[sc].classes).id;
    var kind = sc === "forrest" ? "ulcer" : (sc === "la" ? "esoph" : "polyp");
    var mm = kind === "polyp" ? 4 + Math.floor(r() * 14) : (kind === "esoph" ? (cls === "A" ? 4 : 9) : 12);
    return { scheme: sc, kind: kind, cls: cls, sizeMm: mm, clock: 1 + Math.floor(r() * 12), seed: seed, options: SCHEMES[sc].classes.map(function (c) { return { id: c.id, name: c.name }; }) };
  }

  function snarePoint(q,a) {
    var u=Math.cos(a), v=Math.sin(a), r=q.angle*Math.PI/180;
    var x=q.width*u/2, y=(q.width+0.7)*v/2;
    if (q.phase) {
      x*=1-0.23*v*v;
      y*=1+0.19*u*u+0.14*Math.pow(Math.abs(v),42)*(1-Math.abs(u));
    }
    return [q.x+x*Math.cos(r)-y*Math.sin(r),q.y+x*Math.sin(r)+y*Math.cos(r)];
  }
  function cinch(q) {
    return 1-0.97*q.division;
  }
  function clearance(q) {
    if (q.phase) {
      if (![q.width,q.size,q.x,q.y,q.angle].every(function (v) { return typeof v==="number" && isFinite(v); }) ||
          q.width<=0 || q.size<=0) return {low:-Infinity,high:Infinity,side:0,aligned:false};
      var prev=snarePoint(q,0), near=Infinity, far=0, inside=false, bearing=0;
      for (var j=1;j<=96;j++) {
        var pt=snarePoint(q,j*Math.PI/48), dx=pt[0]-prev[0], dy=pt[1]-prev[1];
        var t=clamp(-(prev[0]*dx+prev[1]*dy)/(dx*dx+dy*dy),0,1);
        var px=prev[0]+t*dx, py=prev[1]+t*dy, dist=px*px+py*py;
        if (dist<near) { near=dist; bearing=Math.atan2(py,px); }
        far=Math.max(far,pt[0]*pt[0]+pt[1]*pt[1]);
        if ((prev[1]>0)!==(pt[1]>0) && prev[0]-prev[1]*dx/dy>0) inside=!inside;
        prev=pt;
      }
      var min=(inside?1:-1)*Math.sqrt(near)-q.size/2, max=Math.sqrt(far)-q.size/2;
      return {low:min,high:max,side:(bearing*180/Math.PI+360)%360,aligned:min>=1 && max<=2};
    }
    var low = Infinity, high = -Infinity, side = 0;
    for (var i = 0; i < 360; i++) {
      var a = i * (2 * Math.PI) / 360, x = Math.cos(a), y = Math.sin(a), r = a - q.angle * (2 * Math.PI) / 360;
      var u = q.width * Math.cos(r), v = (q.width + 0.7) * Math.sin(r);
      var gap = q.x * x + q.y * y + (Math.sqrt(u * u + v * v) - q.size) / 2;
      if (gap < low) { low = gap; side = i; }
      high = Math.max(high, gap);
    }
    return { low: low, high: high, side: side, aligned: low >= 0.99999 && high <= 2.00001 };
  }
  function energyStep(q, dt, visible) {
    if (q.phase === "done" || q.phase === "stopped") return;
    if (q.phase !== "energy" || q.gap !== 0 || !q.armed || visible !== true ||
        !(typeof dt === "number" && isFinite(dt) && dt > 0 && dt <= 0.25) ||
        (q.effect !== "divide" && q.effect !== "coag") ||
        !isFinite(q.heat) || !isFinite(q.division) || !(clearance(q).low >= 0.15 && q.width <= 11)) {
      q.armed = false;
      return;
    }
    q.heat = Math.min(1,q.heat + dt*(q.effect==="divide"?0.27:0.86));
    q.exposure += dt;
    if (q.effect === "divide") q.divideTime += dt;
    else q.coagTime += dt;
    if (q.heat >= 1) {
      q.armed = false;
      q.phase = "thermal";
      q.feedback = "Model heat limit reached. Review the affected rim. Division is incomplete.";
      q.log.push(q.feedback);
      return;
    }
    if (q.effect === "divide") q.division = Math.min(1,q.division+dt*0.63);
    if (q.division >= 1) {
      q.armed = false; q.phase = "separate"; q.cut = true;
      q.feedback = "Tissue separated. Follow the specimen.";
      q.log.push(q.feedback);
    }
  }
  var SITES = {
    ascending: { name:"Ascending colon", at:80, span:1, stiffness:1, skew:0.14, fold:0.11, angle:0 },
    transverse: { name:"Transverse colon", at:62, span:1.18, stiffness:0.78, skew:-0.21, fold:0.21, angle:0.55 },
    sigmoid: { name:"Sigmoid colon", at:26, span:0.85, stiffness:1.32, skew:0.32, fold:0.16, angle:-0.44 },
    rectum: { name:"Rectum", at:8, span:1.12, stiffness:0.91, skew:-0.12, fold:0.24, angle:0.29 }
  };
  var outlines = {
    ascending:[-80,-59,-26,17,71,60,60,28,6,6,60,71,-59,-26,-37,-91],
    transverse:[140,140,19,-140,4,-96,-53,-67,-39,19,-39,-82,-140,62,140,76],
    sigmoid:[-72,-99,-59,140,75,-5,22,140,140,22,-112,-126,-85,-5,-5,-59],
    rectum:[140,71,-58,-6,-6,45,122,-32,-32,-140,-140,-109,-109,140,-140,122]
  };
  function outline(site,a) {
    var v=outlines[site], u=a*8/Math.PI, j=Math.floor(u), f=u-j;
    var left=(v[(j-1)&15]+2*v[j&15]+v[(j+1)&15])/4;
    var right=(v[j&15]+2*v[(j+1)&15]+v[(j+2)&15])/4;
    return lerp(left,right,f*f*(3-2*f))*0.001;
  }
  function newFlow() {
    return { cells:new Float32Array(16), time:0, entered:0, drained:0, pool:0, residual:0 };
  }
  function dismissFlow(b) {
    if (!b.residual) return;
    b.drained=b.entered;
    b.pool=b.residual=0;
    for (var i=0;i<b.cells.length;i++) b.cells[i]=0;
  }
  function advanceFlow(q,dt) {
    var b=q.flow;
    if (!b || !(dt>0 && isFinite(dt))) return;
    var active=q.phase==="clear" || q.phase==="control" || (q.phase==="separate" && q.release>0.08);
    if (!active && (b.residual<0.0001 || (q.phase!=="inspect" && q.phase!=="close"))) return;
    var span=Math.min(dt,0.25), n=Math.ceil(span*120), h=span/n;
    for (var step=0;step<n;step++) {
      b.time+=h;
      var pulse=Math.pow(0.5+0.5*Math.sin(7.4*b.time),5);
      var incoming=active?h*(0.51+1.55*pulse):0;
      b.entered+=incoming;
      for (var i=0;i<16;i++) {
        var out=b.cells[i]*h*27;
        b.cells[i]+=incoming-out;
        incoming=out;
      }
      b.pool+=incoming;
      var loss=b.pool*h*(q.phase==="clear" || q.phase==="separate"?0.43:4.8);
      b.drained+=loss; b.pool-=loss;
    }
    b.residual=b.pool;
    for (var k=0;k<16;k++) b.residual+=b.cells[k];
  }
  function bedHeight(x,y) {
    var r=Math.sqrt(x*x+y*y)/4,a=Math.atan2(y,x);
    if (r>=1.1) return 0;
    var rim=Math.exp(-110*(r-0.91)*(r-0.91));
    return (0.017+0.015*r*r+rim*(0.023+0.007*Math.sin(17*a))+0.004*r*Math.cos(23*a+4*r))*clamp((1.1-r)*10,0,1);
  }
  function jawContact(q,c,k) {
    var a=c.angle*Math.PI/180, x=c.x+k*Math.cos(a)*c.span/2,y=c.y+k*Math.sin(a)*c.span/2;
    var h=bedHeight(x,y);
    if (q.clips.indexOf(c)>=0) return [x,y,h,false];
    for (var i=0;i<q.clips.length;i++) {
      var other=q.clips[i];
      if (other===c) continue;
      var dx=x-other.x, dy=y-other.y, b=other.angle*Math.PI/180;
      var u=clamp(dx*Math.cos(b)+dy*Math.sin(b),-other.span/2,other.span/2);
      dx-=u*Math.cos(b);dy-=u*Math.sin(b);
      if (dx*dx+dy*dy<0.36) return [x,y,0.18,true];
    }
    return [x,y,h,false];
  }
  function blockedJaw(q) {
    if (q.phase!=="control" && q.phase!=="close") return false;
    var c={x:q.x,y:q.y,angle:q.angle,span:q.phase==="control"?2.4:7};
    return jawContact(q,c,-1)[3] || jawContact(q,c,1)[3];
  }
  function contactSites(q) {
    if (!isFinite(q.gap+q.x+q.y+q.angle+q.width) || q.gap>0 || q.phase==="done" || q.phase==="stopped") return [];
    if (q.phase==="lift") return [[q.x,q.y]];
    if (q.phase==="control" || q.phase==="close") {
      var r=q.phase==="control"?1.2:3.5, a=q.angle*Math.PI/180;
      return [[q.x+r*Math.cos(a),q.y+r*Math.sin(a)],[q.x-r*Math.cos(a),q.y-r*Math.sin(a)]];
    }
    if (q.phase!=="snare" && q.phase!=="energy") return [];
    var pts=[], factor=q.phase==="energy"?cinch(q):1;
    for (var i=0;i<24;i++) {
      var pt=snarePoint(q,i*Math.PI/12);
      pts.push([factor*pt[0],factor*pt[1]]);
    }
    return pts;
  }
  function steer(s,target,dt,instant) {
    var c=s.camera, dx=target.yaw-c.yaw, dy=target.pitch-c.pitch;
    var dr=target.roll-c.roll, dz=target.depth-s.s;
    if (!(dt>0 || instant) || !(c.zoom>0) || !isFinite(dx+dy+dr+dz+dt+c.zoom)) return false;
    var h=clamp(dt,0,0.08), distance=Math.sqrt(dx*dx+dy*dy)*c.zoom/2;
    var follow=1-Math.exp(-h/0.057);
    var pan=Math.min(distance*follow,0.644*h);
    if (instant || distance<0.00045) { c.yaw=target.yaw; c.pitch=target.pitch; }
    else { c.yaw+=dx*pan/distance; c.pitch+=dy*pan/distance; }
    c.roll=instant || Math.abs(dr)<0.001 ? target.roll : c.roll+clamp(dr*follow,-4*h,4*h);
    s.s=instant || Math.abs(dz)<0.001 ? target.depth : s.s+clamp(dz*follow,-2.5*h,2.5*h);
    return c.yaw!==target.yaw || c.pitch!==target.pitch || c.roll!==target.roll || s.s!==target.depth;
  }
  function cushion(q,x,y) {
    if (!q.lift) return 0;
    var l=q.lift, spread=l.amount;
    var dx=x-l.x*(1-0.72*spread), dy=y-l.y*(1-0.72*spread);
    var r=(dx*dx+0.78*dy*dy)/(5+20*spread);
    return 0.062*spread*(1-0.58*q.release)*Math.exp(-r)*Math.max(0,1-(x*x+y*y)/144);
  }
  function newPatch() {
    return { memory:new Float32Array(1089), z:new Float32Array(1089), v:new Float32Array(1089), load:new Float32Array(1089), peak:0, resting:false };
  }
  function patchHeight(p,x,y) {
    if (!p || !(Math.abs(x)<12 && Math.abs(y)<12)) return 0;
    var u=x/0.75+16,v=y/0.75+16,i=Math.floor(u),j=Math.floor(v),k=i+j*33;
    return lerp(lerp(p.z[k],p.z[k+1],u-i),lerp(p.z[k+33],p.z[k+34],u-i),v-j);
  }
  function advancePatch(q,dt) {
    var p=q.patch;
    if (!p || !(dt>0 && isFinite(dt))) return;
    if (q.lift) {
      q.lift.amount=Math.min(1,q.lift.amount+Math.min(dt,0.1)*2.4);
      if (q.phase!=="snare") q.lift.amount=1;
    }
    var sites=blockedJaw(q)?[]:contactSites(q), stiff=SITES[q.site].stiffness;
    var load=q.phase==="energy"?0.64+0.34*q.division:clamp(0.32-q.gap*0.37,0,1);
    var i,j,k;
    for (k=0;k<1089;k++) p.load[k]=0;
    sites.forEach(function (pt) {
      var cx=16+pt[0]/0.75, cy=16+pt[1]/0.75;
      for (j=Math.max(1,Math.floor(cy)-4);j<=Math.min(31,Math.ceil(cy)+4);j++) {
        for (i=Math.max(1,Math.floor(cx)-4);i<=Math.min(31,Math.ceil(cx)+4);i++) {
          var dx=i-cx,dy=j-cy;
          k=j*33+i;
          p.load[k]=Math.max(p.load[k],load*Math.exp(-0.43*(dx*dx+dy*dy)));
        }
      }
    });
    var steps=Math.ceil(Math.min(dt,0.1)*120), h=Math.min(dt,0.1)/steps, speed=0;
    var relaxation=1-Math.exp(-h/0.21);
    for (var n=0;n<steps;n++) {
      for (j=1;j<32;j++) for (i=1;i<32;i++) {
        k=j*33+i;
        var z=p.z[k], lap=p.z[k-33]+p.z[k+33]+p.z[k-1]+p.z[k+1]-4*z;
        p.memory[k]+=(z-p.memory[k])*relaxation;
        p.v[k]+=h*(385*lap+65*(p.z[k-33]+p.z[k+33]-2*z)-305*stiff*z*(1+48*z*z)-27*p.v[k]-39*p.load[k]-145*(z-p.memory[k]));
      }
      for (k=34;k<1055;k++) {
        p.z[k]=clamp(p.z[k]+p.v[k]*h,-0.145,0.016);
        p.peak=Math.max(p.peak,-p.z[k]);
        speed=Math.max(speed,Math.abs(p.v[k]),Math.abs(p.memory[k]-p.z[k])*3);
      }
    }
    p.resting=speed<0.001 && (!q.lift || q.lift.amount===1);
  }
  function newTherapy(mode,site) {
    if (!Object.prototype.hasOwnProperty.call(SITES,site)) site="ascending";
    return { site:site, flow:newFlow(), patch:newPatch(), gap:0, divideTime:0, coagTime:0, effect:"divide", heat:0, exposure:0, armed:false, division:0, release:0, mode: mode, phase: "lift", x: 0, y: 0, angle: 0, width: 7, size: 8,
      clips: [], attempts: 0, log: [], cut: false, recovered: false, secured: false,
      vessel: mode === "rebleed" ? 2 : -2, feedback: "" };
  }
  function therapyStep(q, action) {
    var phase = q.phase, d = Math.PI * q.angle / 180, x = q.x, y = q.y;
    if (phase === "done" || phase === "stopped") return;
    function fail(message) { q.feedback = message; q.log.push(message); }
    function next(name, message) {
      q.phase = name;
      if (name==="clear" && (phase==="inspect" || !q.flow.entered)) {
        q.flow=newFlow();
        for (var n=0;n<4;n++) advanceFlow(q,0.25);
      }
      if (name==="control") {
        var washed=0.94*q.flow.pool;
        q.flow.pool-=washed;
        q.flow.drained+=washed;
        q.flow.residual-=washed;
      }
      q.feedback = message; q.log.push(message);
      q.gap = q.x = q.y = q.angle = 0; q.width = name === "snare" ? 7 : 8;
    }
    q.attempts++;
    if (action === "stop") q.armed = false;
    if (action === "stop") return next("stopped", "Paused for expert review. No further actions recorded.");
    if (phase === "label" && action === "wrong") return fail("Site mismatch. Recheck the case location.");
    if (q.gap < -1) return fail("Excess pressure. Ease the tool away from the wall.");
    if (!(q.gap<=0)) return fail("The tool is above the tissue. Return Tool lift to zero.");
    if (blockedJaw(q)) return fail("Jaw touching an existing clip. Reposition before closing.");
    if (action !== phase) return fail("Action unavailable at this stage.");
    if (![x,y,q.width,q.angle].every(function (v) { return typeof v === "number" && isFinite(v); }) ||
        Math.abs(x)>6 || Math.abs(y)>6 || q.width<4 || q.width>12 || Math.abs(q.angle)>90) return fail("Reset the instrument controls.");
    if (phase === "lift") {
      var r = Math.sqrt(x*x + y*y);
      if (r < 4 || r > 5.3) return fail("Aim at the marked perimeter of the model.");
      if (q.mode === "nonlift") return next("review", "The lesion did not lift. Reassess before proceeding.");
      q.lift={x:x,y:y,amount:0};
      return next("snare", "Lift visible. Inspect the entire perimeter.");
    }
    if (phase === "review") return fail("Resection locked. Pause for expert assessment.");
    if (phase === "snare") {
      var minimum = clearance(q).low;
      if (minimum < 0.15 || q.width > 11) return fail("The loop misses the rim or extends beyond the practice field.");
      q.gap = 0; q.phase = "energy";
      q.feedback = "Loop secured. Activation pauses on release.";
      q.log.push(q.feedback);
      return;
    }
    if (phase === "separate" && q.cut && q.release >= 1) {
      return next("clear", "Blood obscures the bed.");
    }
    if (phase === "clear") return next("control", "Field cleared. Identify the active point.");
    if (phase === "control") {
      if (Math.abs(x-q.vessel)>0.65 || Math.abs(y)>0.65 || Math.abs(Math.sin(d))>0.4)
        return fail("The jaws must straddle the red point across the model vessel.");
      q.clips.push({ x:x, y:y, angle:q.angle, span:2.4 });
      return next("inspect", "Flow has stopped in this view. Recheck the bed.");
    }
    if (phase === "inspect") {
      if (q.mode === "rebleed" && q.clips.length === 1) {
        q.vessel = -2;
        return next("clear", "A second point is bleeding. Reassess visibility.");
      }
      return next("close", "No further flow seen in the model.");
    }
    if (phase === "close") {
      var target = q.secured ? 1.8 : -1.8;
      if (Math.abs(x-target)>0.65 || Math.abs(y)>0.6 || Math.abs(Math.cos(d))>0.22)
        return fail("Both jaws need to reach the paired edge markers. Rotate or recenter.");
      q.clips.push({x:target,y:0,angle:90,span:7});
      if (!q.secured) { q.secured = true; return next("close","First edge pair approximated. Check the other side."); }
      return next("retrieve","Both pairs approximated. Locate the detached specimen.");
    }
    if (phase === "retrieve") {
      if (Math.sqrt((x-4)*(x-4)+(y-2)*(y-2))+1.6 > q.width/2) return fail("Part of the specimen lies outside the net.");
      q.recovered = true;
      return next("label","Specimen in the trap. Confirm its site.");
    }
    if (phase === "label" && q.recovered) return next("done",SITES[q.site].name+" specimen accounted for.");
  }

  var API = {
    dismissFlow:dismissFlow, advanceFlow:advanceFlow, outline:outline, bedHeight:bedHeight, jawContact:jawContact, blockedJaw:blockedJaw, steer:steer, cushion:cushion, snarePoint:snarePoint, cinch:cinch, SITES:SITES, advancePatch:advancePatch, patchHeight:patchHeight, contactSites:contactSites, energyStep: energyStep, clearance: clearance, newTherapy: newTherapy, therapyStep: therapyStep,
    REVIEW: REVIEW, TIME_SCALE: TIME_SCALE, VIEW_R: VIEW_R, PAL: PAL, ROUTES: ROUTES, SCHEMES: SCHEMES, LANDMARKS: LANDMARKS,
    CASES: CASES, SIZE_BUCKETS: SIZE_BUCKETS,
    clamp: clamp, lerp: lerp, rng: rng, rot: rot, clockRad: clockRad,
    segAt: segAt, segById: segById, bendAt: bendAt, radiusAt: radiusAt, routeEnd: routeEnd,
    caseById: caseById, esophAt: esophAt, newState: newState, step: step, setTip: setTip, toggleRetro: toggleRetro, canRetro: canRetro,
    setPosition: setPosition, press: press, capture: capture, markAt: markAt, hitTest: hitTest, answer: answer, end: end,
    lumenOffset: lumenOffset, misalign: misalign, ringRadius: ringRadius, ringCentre: ringCentre, project: project,
    findingVisible: findingVisible, findingRadius: findingRadius, landmarkVisible: landmarkVisible, visibleLandmarks: visibleLandmarks,
    inspection: inspection, viewProblem: viewProblem, obscured: obscured, lookDir: lookDir, coverage: coverage, withdrawalMinutes: withdrawalMinutes,
    score: score, schemeClass: schemeClass, sizeBucket: sizeBucket, polypPlan: polypPlan, bbpsTotal: bbpsTotal, bbpsAdequate: bbpsAdequate,
    coach: coach, hasCapture: hasCapture, drillQuestion: drillQuestion, landmarkById: landmarkById, lensStep: lensStep, handStep: handStep, twist: twist, FOAM: FOAM, SALIVA: SALIVA, salivaStep: salivaStep
  };
  G.ENDOLAB_MODEL = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
