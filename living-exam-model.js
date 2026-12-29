/* The living patient, rules only: what the face, lids, eyes and pupils of one patient do in one moment of the examination. ES5, no page.
   Eye muscles, nerves, pupils and lids come from the neuro-ophthalmology model (ophthalmos-neuro.js), so every module shows the same signs.
   This file adds the face, nystagmus, a comitant squint, tiring lids, thyroid lids and the head impulse. It turns all of it into plain numbers.
   Right and left are the PATIENT'S. Angles in degrees: x plus to the patient's right, y plus up, t plus is intorsion. Tests: test/living-exam.test.mjs. */
(function (G) {
  "use strict";
  var node = typeof module !== "undefined" && module.exports, N = node ? require("./ophthalmos-neuro.js") : G.OPHTHALMOS_NEURO;
  var BOTH = ["R", "L"];
  function other(s) { return s === "R" ? "L" : "R"; }
  function lim(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function sm(a, b, x) { var t = lim((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function T(en, hi) { return { en: en, hi: hi }; }

  /* ---------- the signs. n: a condition of the eye model. Own signs carry their words here; all of them are drafts until a clinician signs them. ---------- */
  var SEV = [["mild", T("Slight", "हल्की")], ["mod", T("Moderate", "मध्यम")], ["full", T("Complete", "पूरी")]], POW = { mild: 0.62, mod: 0.28, full: 0 };
  var GROUPS = [["none", T("Healthy", "स्वस्थ")], ["pupil", T("Pupils", "पुतलियाँ")], ["lid", T("Lids", "पलकें")], ["move", T("Eye movements", "आँखों की गति")], ["nys", T("Nystagmus", "निस्टैगमस")], ["face", T("Face", "चेहरा")]];
  var SIGNS = [
    { id: "normal", n: "normal", g: "none", mods: "nop" },
    { id: "rapd", n: "rapd", g: "pupil", mods: "no" }, { id: "horner", n: "horner", g: "pupil", mods: "nop" }, { id: "adie", n: "adie", g: "pupil", mods: "no" }, { id: "argyll", n: "argyll", g: "pupil", mods: "no" }, { id: "pharm", n: "pharm", g: "pupil", mods: "no" }, { id: "physAniso", n: "physAniso", g: "pupil", mods: "no" },
    { id: "mg", g: "lid", mods: "no", bilateral: true, name: T("Myasthenia: lids that tire", "मायस्थीनिया: थकने वाली पलकें"),
      look: T("Both upper lids sit low, one lower than the other. Ask for a steady upward gaze: they sink further, second by second, and recover after rest. The pupils stay normal.", "दोनों ऊपरी पलकें नीची हैं, एक दूसरी से ज़्यादा। ऊपर देखते रहने को कहें: पलकें धीरे-धीरे और नीचे आती हैं और आराम के बाद ठीक होती हैं। पुतलियाँ सामान्य रहती हैं।"),
      site: T("Neuromuscular junction.", "न्यूरोमस्कुलर जंक्शन।"), pearl: T("A normal pupil with ptosis that changes through the day points to myasthenia. Ask about swallowing and breathing.", "सामान्य पुतली के साथ दिन भर बदलने वाला टोसिस मायस्थीनिया की ओर इशारा करता है। निगलने और साँस के बारे में पूछें।"), key: ["up"] },
    { id: "ted", g: "lid", mods: "o", bilateral: true, name: T("Thyroid eye disease: lid retraction and lag", "थायरॉइड नेत्र रोग: पलक का ऊपर खिंचना और पिछड़ना"),
      look: T("White shows above both irises. As the eyes follow a target down, the upper lids stay behind.", "दोनों आइरिस के ऊपर सफ़ेद भाग दिखता है। आँखें नीचे जाती हैं पर ऊपरी पलकें पीछे रह जाती हैं।"),
      site: T("Upper lid retractors and the soft tissue of the orbit.", "ऊपरी पलक की खींचने वाली पेशियाँ और ऑर्बिट का कोमल ऊतक।"), pearl: T("Check colour vision and the pupils: a swollen orbit can press on the optic nerve.", "रंग दृष्टि और पुतलियाँ जाँचें: सूजी ऑर्बिट ऑप्टिक नर्व को दबा सकती है।"), key: ["H"] },
    { id: "cn3", n: "cn3", g: "move", mods: "no" }, { id: "cn3ps", n: "cn3ps", g: "move", mods: "no" }, { id: "cn3p", n: "cn3p", g: "move", mods: "no" }, { id: "cn4", n: "cn4", g: "move", mods: "no" }, { id: "cn6", n: "cn6", g: "move", mods: "nop" }, { id: "ino", n: "ino", g: "move", mods: "no" }, { id: "ino2", n: "ino2", g: "move", mods: "no" }, { id: "oneHalf", n: "oneHalf", g: "move", mods: "n" }, { id: "dmb", n: "dmb", g: "move", mods: "no" }, { id: "cav", n: "cav", g: "move", mods: "nop" }, { id: "skew", n: "skew", g: "move", mods: "nop" },
    { id: "eso", g: "move", mods: "o", name: T("{S} esotropia, the same in every direction", "{S} एसोट्रोपिया, हर दिशा में समान"), lesion: { drift: { I: { ab: -11 } } }, fixOther: true,
      look: T("The {s} eye turns in. Cover the other eye and the {s} eye moves out to look at you. Both eyes move fully, and the angle stays the same in every direction.", "{s} आँख अंदर की ओर मुड़ी है। दूसरी आँख ढकें तो {s} आँख बाहर आकर आपको देखती है। दोनों आँखें पूरी चलती हैं और कोण हर दिशा में समान रहता है।"),
      site: T("No nerve or muscle is weak: a childhood squint.", "कोई नर्व या पेशी कमज़ोर नहीं: बचपन का भेंगापन।"), pearl: T("An angle that grows on looking to one side is not this: look for a sixth nerve palsy.", "एक ओर देखने पर बढ़ने वाला कोण यह नहीं है: छठी नर्व की कमज़ोरी खोजें।"), key: ["cover", "H"] },
    { id: "gaze-nys", g: "nys", mods: "np", bilateral: true, name: T("Gaze-evoked nystagmus", "नज़र घुमाने पर निस्टैगमस"),
      look: T("The eyes are still when they look straight ahead. Held to one side, they drift back to the middle and jump out again. The beat follows the gaze: right on right gaze, left on left gaze.", "सामने देखने पर आँखें स्थिर हैं। एक ओर रोकने पर वे बीच की ओर खिसकती हैं और फिर कूदकर लौटती हैं। बीट नज़र की दिशा में होती है: दाएँ देखने पर दाएँ, बाएँ देखने पर बाएँ।"),
      site: T("The gaze-holding network of the brainstem and cerebellum, or a drug effect: alcohol, sedatives, antiseizure medicines.", "ब्रेनस्टेम और सेरिबेलम का नज़र रोकने वाला तंत्र, या दवा का असर: शराब, नींद की दवाएँ, मिर्गी की दवाएँ।"), pearl: T("A beat that changes direction with gaze is a central sign. In sudden constant vertigo it points to a stroke.", "नज़र के साथ दिशा बदलने वाली बीट केंद्रीय संकेत है। अचानक लगातार चक्कर में यह स्ट्रोक की ओर इशारा करती है।"), key: ["H"] },
    { id: "vest", g: "nys", mods: "np", name: T("{S} vestibular neuritis", "{S} वेस्टिबुलर न्यूराइटिस"),
      look: T("The eyes beat away from the {s} ear, with a twist. The beat keeps one direction, grows on looking towards it and weakens with a fixed target. A quick head turn to the {s} makes the eyes slip off your nose and jump back.", "आँखें {s} कान से दूर बीट करती हैं, घूमने के साथ। बीट एक ही दिशा में रहती है, उस ओर देखने पर बढ़ती है और टिकी नज़र से घटती है। सिर को {s} ओर तेज़ी से घुमाने पर आँखें आपकी नाक से फिसलती हैं और कूदकर लौटती हैं।"),
      site: T("The {s} vestibular nerve or labyrinth.", "{s} वेस्टिबुलर नर्व या लैबिरिंथ।"), pearl: T("In sudden constant vertigo with nystagmus, a NORMAL head impulse is the worrying one: think of a stroke.", "निस्टैगमस के साथ अचानक लगातार चक्कर में सामान्य हेड इम्पल्स ही चिंता की बात है: स्ट्रोक सोचें।"), key: ["H", "impulse"] },
    { id: "down-nys", g: "nys", mods: "np", bilateral: true, name: T("Downbeat nystagmus", "डाउनबीट निस्टैगमस"),
      look: T("The eyes drift up and beat down, already when looking straight ahead. It grows on looking down and to either side.", "सामने देखने पर भी आँखें ऊपर खिसकती हैं और नीचे बीट करती हैं। नीचे और दोनों ओर देखने पर यह बढ़ता है।"),
      site: T("Cerebellum (flocculus) or the junction of skull and neck.", "सेरिबेलम (फ़्लोकुलस) या खोपड़ी और गर्दन का जोड़।"), pearl: T("Pure downbeat nystagmus is central. Image the back of the brain and the craniocervical junction, and review the medicines.", "शुद्ध डाउनबीट निस्टैगमस केंद्रीय होता है। मस्तिष्क के पिछले भाग और क्रेनियोसर्वाइकल जोड़ की इमेजिंग करें और दवाएँ देखें।"), key: ["H"] },
    { id: "umn", g: "face", mods: "np", sev: true, name: T("{S} upper motor neurone facial weakness", "{S} अपर मोटर न्यूरॉन चेहरे की कमज़ोरी"),
      look: T("The {s} corner of the mouth hangs and moves less when showing the teeth. The forehead wrinkles on both sides and both eyes shut.", "मुँह का {s} कोना लटकता है और दाँत दिखाने पर कम चलता है। माथे पर दोनों ओर झुर्रियाँ पड़ती हैं और दोनों आँखें बंद होती हैं।"),
      site: T("Above the facial nucleus, on the opposite side: usually the cortex or internal capsule.", "फ़ेशियल न्यूक्लियस के ऊपर, विपरीत ओर: प्रायः कॉर्टेक्स या इंटरनल कैप्सूल।"), pearl: T("The forehead is spared because both hemispheres reach it. Sudden onset is a stroke until proven otherwise.", "माथा बच जाता है क्योंकि उसे दोनों हेमिस्फ़ियर से सप्लाई मिलती है। अचानक शुरुआत हो तो स्ट्रोक मानें।"), key: ["brows", "teeth", "shut"] },
    { id: "lmn", g: "face", mods: "np", sev: true, name: T("{S} lower motor neurone facial palsy", "{S} लोअर मोटर न्यूरॉन फ़ेशियल पाल्सी"),
      look: T("The whole {s} half of the face is weak. The forehead stays smooth, the fold beside the nose is flat, the {s} eye does not shut and rolls up when it tries (Bell phenomenon).", "चेहरे का पूरा {s} आधा भाग कमज़ोर है। माथा चिकना रहता है, नाक के पास की रेखा सपाट है, {s} आँख बंद नहीं होती और कोशिश करने पर ऊपर घूमती है (बेल फ़ेनोमेनन)।"),
      site: T("The {s} facial nucleus or nerve: pons, internal auditory canal, middle ear, parotid.", "{s} फ़ेशियल न्यूक्लियस या नर्व: पॉन्स, इंटरनल ऑडिटरी कैनाल, मध्य कान, पैरोटिड।"), pearl: T("Look in the ear and feel the parotid before you call it Bell palsy. An eye that does not shut needs protection today.", "बेल पाल्सी कहने से पहले कान देखें और पैरोटिड टटोलें। जो आँख बंद नहीं होती उसे आज ही बचाव चाहिए।"), key: ["brows", "shut", "teeth"] }
  ];
  var BY = {}; SIGNS.forEach(function (s) { BY[s.id] = s; });
  // Works that support the words written here. The eye conditions carry theirs in the Ophthalmós notes.
  var REFS = {
    lmn: [["Baugh RF et al. Clinical practice guideline: Bell's palsy. Otolaryngol Head Neck Surg 2013", "10.1177/0194599813505967"], ["House JW, Brackmann DE. Facial nerve grading system. Otolaryngol Head Neck Surg 1985", "10.1177/019459988509300202"]],
    vest: [["Kattah JC et al. HINTS to diagnose stroke in the acute vestibular syndrome. Stroke 2009", "10.1161/STROKEAHA.109.551234"], ["Edlow JA et al. Guidelines for reasonable and appropriate care in the emergency department 3 (GRACE-3). Acad Emerg Med 2023", "10.1111/acem.14728"]],
    "gaze-nys": [["Eggers SDZ et al. Classification of vestibular signs and examination techniques: nystagmus. J Vestib Res 2019", "10.3233/VES-190658"]]
  };
  REFS["down-nys"] = REFS["gaze-nys"];

  function fill(x, side) { // {S} and {s}: the side, in both languages
    var R = side === "R", en = R ? "right" : "left", hi = R ? "दायाँ" : "बायाँ"; if (!x) return x; if (typeof x === "string") x = { en: x, hi: x };
    return { en: x.en.replace(/\{S\}/g, en.charAt(0).toUpperCase() + en.slice(1)).replace(/\{s\}/g, en), hi: (x.hi || x.en).replace(/\{[Ss]\}/g, hi) };
  }
  function bilateral(id) { var s = BY[id]; return !!(s.bilateral || (s.n && N.BY[s.n].bilateral)); }
  function name(id, side) { var s = BY[id]; return s.n ? fill(N.label(s.n, side), side) : fill(s.name, side); }
  function words(id, side) { // what to look for, where the lesion is, what to remember
    var s = BY[id], c = s.n ? N.BY[s.n] : s; return { look: fill(c.look, side), site: fill(c.site, side), pearl: fill(c.pearl, side), refs: REFS[id] || [] };
  }
  function list(mod) { return SIGNS.filter(function (s) { return !mod || s.mods.indexOf(mod) >= 0; }); }

  /* ---------- one patient ---------- */
  function patient(id, side, sev) {
    var s = BY[id] || BY.normal, sd = side === "L" ? "L" : "R", P = s.n ? N.patient(s.n, sd, null) : N.build(s.lesion || {}, sd), f = { R: { up: 1, lo: 1 }, L: { up: 1, lo: 1 } };
    if (s.fixOther) P.fix = other(sd);
    if (id === "umn") { f[sd].lo = POW[sev || "mod"]; f[sd].up = 0.94; }
    if (id === "lmn") { f[sd].lo = f[sd].up = POW[sev || "full"]; }
    if (id === "mg") { P.lev.R = sd === "R" ? 0.62 : 0.8; P.lev.L = sd === "R" ? 0.8 : 0.62; }
    if (id === "ted") P.retract = 2.2;
    return { id: s.id, side: sd, sev: sev || null, P: P, face: f };
  }

  /* ---------- nystagmus: where the eyes are, off their resting place, at second t ---------- */
  function jerk(t, hz) { var p = (t * hz) % 1; return p < 0.8 ? -p / 0.8 : -(1 - p) / 0.2; } // 0 to -1 slowly, back fast: the fast phase runs in the plus direction
  function nystagmus(pt, h, v, t, fixes) {
    var o = { R: { x: 0, y: 0, t: 0 }, L: { x: 0, y: 0, t: 0 } }, a, j;
    if (pt.id === "gaze-nys") { a = lim((Math.abs(h) - 11) / 15, 0, 1) * 4.2; j = jerk(t, 2.4) * a * (h > 0 ? 1 : -1); var b = lim((v - 11) / 12, 0, 1) * 2.4, k = jerk(t, 2.4) * b; BOTH.forEach(function (s) { o[s].x = j; o[s].y = k; }); }
    if (pt.id === "vest") { var fast = pt.side === "R" ? -1 : 1, w = lim(1 + h * fast / 22, 0.12, 2.1) * (fixes === false ? 1.7 : 1); j = jerk(t, 2.7) * 2.1 * w; BOTH.forEach(function (s) { o[s].x = j * fast; o[s].t = j * 1.5 * (s === "R" ? -fast : fast); }); } // the top of both eyes twists to the healthy ear
    if (pt.id === "down-nys") { a = 1.6 + Math.abs(h) / 14 + lim(-v / 12, 0, 1.6); j = -jerk(t, 2.6) * a; BOTH.forEach(function (s) { o[s].y = j; }); }
    return o;
  }

  function beating(pt, ex, to) { return pt.id === "vest" || pt.id === "down-nys" || (pt.id === "gaze-nys" && (Math.abs(ex.h || 0) > 11 || (ex.v || 0) > 11)) || !!(to && (to.crn || (to.nys && (to.nys.R || to.nys.L)))); }

  /* ---------- head impulse: the head turns fast to one side, the patient looks at your nose ---------- */
  function impulse(pt, dir, t) {
    var g = dir === "R" ? 1 : -1, hd = t < 0.11 ? sm(0, 0.11, t) : t < 1.5 ? 1 : 1 - sm(1.5, 2.1, t), bad = pt.id === "vest" && pt.side === dir, slip = bad ? (t < 0.11 ? sm(0, 0.11, t) : t < 0.32 ? 1 : 1 - sm(0.32, 0.37, t)) : 0;
    return { yaw: g * 16 * hd, x: g * 16 * (slip - hd), done: t > 2.1, bad: bad };
  }

  /* ---------- the face: movement asked for, and what each half can do ---------- */
  var ACTS = ["rest", "brows", "shut", "teeth", "puff", "ah"];
  function face(f, act) { // f: {R: {up, lo}, L}: 1 full power, 0 none. Gives shapes for the head, how far each lid shuts, how far each eye rolls up.
    var w = {}, shut = { R: 0, L: 0 }, roll = { R: 0, L: 0 }, slack = { R: 0, L: 0 };
    BOTH.forEach(function (s) {
      var u = f[s].up, l = f[s].lo, o = f[other(s)], e = "_" + s, wu = 1 - u, wl = 1 - l; slack[s] = wl;
      function add(k, v) { if (v) w[k + e] = (w[k + e] || 0) + v; }
      add("mouthFrown", 0.42 * wl); add("mouthSmile", 0.05 * l * (1 - o.lo)); add("browDown", wu > 0.1 ? 0.42 * wu : 0); add("eyeWide", wu > 0.1 && act !== "shut" ? 0.55 * wu : 0);
      if (act === "brows") { add("browInnerUp", 0.92 * u); add("browOuterUp", 0.92 * u); w["browDown" + e] = 0.42 * wu; }
      if (act === "shut") { shut[s] = u >= 0.9 ? 1 : 0.34 + 0.6 * u; add("eyeSquint", 0.8 * u); add("cheekSquint", 0.45 * l); add("browDown", 0.35 * u); roll[s] = u >= 0.9 ? 0 : 24 * (1 - u); }
      if (act === "teeth") { add("mouthSmile", 0.78 * l); add("mouthUpperUp", 0.62 * l); add("mouthLowerDown", 0.66 * l); add("mouthStretch", 0.34 * l); add("cheekSquint", 0.42 * l); add("eyeSquint", 0.2 * Math.min(u, l)); }
      if (act === "puff") { add("cheekPuff", 0.85 * l); add("mouthPress", 0.3 * l); }
    });
    var d = f.R.lo - f.L.lo; // the strong side pulls the mouth over
    if (act === "teeth" && Math.abs(d) > 0.05) w[d > 0 ? "mouthRight" : "mouthLeft"] = 0.22 * Math.abs(d); else if (Math.abs(d) > 0.05) w[d > 0 ? "mouthRight" : "mouthLeft"] = 0.09 * Math.abs(d);
    if (act === "teeth") w.jawOpen = 0.03; if (act === "ah") w.jawOpen = 0.72;
    return { w: w, shut: shut, roll: roll, slack: slack };
  }

  /* ---------- one moment. ex: {h, v, cover, near, light, room, lift, act, tilt, drops, t (seconds), up (seconds of upward gaze), fixes, impulse: {dir, t}} ---------- */
  function aim(pt, ex) { return N.eyes(pt.P, { h: ex.h || 0, v: ex.v || 0, cover: ex.cover || null, tilt: ex.tilt || 0, near: !!ex.near }); }
  function lids(pt, ex) { // how far each upper lid is down: 0 where it belongs, 1 shut. Below 0: pulled up.
    var P = pt.P, L = N.lids(P, ex.drops), out = {};
    BOTH.forEach(function (s) { var m = L[s].mrd1; if (P.lev[s] < 0.12) m = -4.7; if (pt.id === "mg") m -= lim((ex.up || 0) / 14, 0, 1) * (s === pt.side ? 3.6 : 2.2); if (ex.lift === s || ex.lift === "B") m = Math.max(m, 4); out[s] = (4 - m) / 9; });
    return out;
  }
  function pupils(pt, ex) { return N.pupils(pt.P, { room: ex.room || "light", light: ex.light || null, near: !!ex.near, drops: ex.drops, filter: ex.filter }); }
  function moment(pt, ex, eye, pupil) { // eye and pupil: where they are now (they move with time); left out, they are where they are going
    var act = ex.act || "rest", F = face(pt.face, act), E = eye || aim(pt, ex), D = pupil || pupils(pt, ex), Ld = lids(pt, ex), ny = nystagmus(pt, ex.h || 0, ex.v || 0, ex.t || 0, ex.fixes), im = ex.impulse ? impulse(pt, ex.impulse.dir, ex.impulse.t) : null, out = { w: F.w, eyes: {}, slack: F.slack, head: { yaw: im ? im.yaw : 0, pitch: 0, roll: (ex.tilt || 0) * -22 } };
    BOTH.forEach(function (s) {
      var q = E[s], x = q.x + ny[s].x, y = q.y + ny[s].y, bl = ex.blink || 0, own = Math.max(F.shut[s], bl * (pt.face[s].up >= 0.9 ? 1 : 0.34 + 0.5 * pt.face[s].up)), lid = Ld[s], up = ex.lift === s || ex.lift === "B" ? 0 : 1;
      if (E.nys && E.nys[s]) x += jerk(ex.t || 0, 2.4) * 4 * (s === "R" ? 1 : -1); if (E.crn) { x += jerk(ex.t || 0, 1.8) * 2.5 * (s === "R" ? -1 : 1); }
      if (im) x += im.x; if (F.roll[s]) { y = Math.max(y, 0) + F.roll[s]; }
      var b = lid > 0 ? lid + (1 - lid) * own * up : own * up; out.w["eyeBlink_" + s] = b; if (lid < 0) out.w["eyeWide_" + s] = (out.w["eyeWide_" + s] || 0) + -lid * 9 / 2.4 * (1 - own);
      out.eyes[s] = { x: x, y: y, lx: q.x + (im ? im.x : 0), ly: F.roll[s] ? y : q.y, t: (q.t || 0) + ny[s].t, pupil: D[s], lag: pt.id === "ted" ? 0.25 : 1, brow: F.roll[s] || ex.lift ? 0 : 1 };
    });
    if (ex.lift) { var e = "_" + (ex.lift === "B" ? pt.side : ex.lift); out.w["browOuterUp" + e] = Math.max(out.w["browOuterUp" + e] || 0, 0.12); }
    if ((pt.id === "mg") && act === "rest") BOTH.forEach(function (s) { out.w["browInnerUp_" + s] = 0.35; out.w["browOuterUp_" + s] = 0.35; }); // the forehead helps the lids
    return out;
  }
  // The state of the older shared patient (face: {act, weak, lid}, eyes: {R: {x, y, pupil}, L}), for the labs that already use it.
  function fromPatient(st) {
    var a = st.face || {}, k = a.weak || {}, f = {}, F, out; BOTH.forEach(function (s) { var q = k[s] || {}; f[s] = { up: 1 - (q.upper || 0), lo: 1 - (q.lower || 0) }; }); if (a.act === "tongue") return null;
    F = face(f, a.act || "rest"); out = { w: F.w, eyes: {}, slack: F.slack, head: { yaw: 0, pitch: 0, roll: 0 } };
    BOTH.forEach(function (s) { var e = (st.eyes || {})[s] || {}, lid = (a.lid || {})[s] || 0; out.w["eyeBlink_" + s] = Math.max(lid * 0.96, F.shut[s]); out.eyes[s] = { x: e.x || 0, y: (e.y || 0) + F.roll[s], t: e.t || 0, pupil: e.pupil || 3.5, brow: F.roll[s] ? 0 : 1 }; }); return out;
  }

  /* ---------- the examination in order. Every "see" is worked out from this patient, so it always matches the picture. ---------- */
  var NAME = { R: T("right", "दाईं"), L: T("left", "बाईं") }, DIR = { "abduction": "बाहर", "adduction": "अंदर", "elevation in abduction": "बाहर रहते ऊपर", "elevation in adduction": "अंदर रहते ऊपर", "depression in abduction": "बाहर रहते नीचे", "depression in adduction": "अंदर रहते नीचे" };
  function pair(p) { return T("right " + mm(p.R) + ", left " + mm(p.L), "दाईं " + mm(p.R) + ", बाईं " + mm(p.L)); }
  function cat(list, sep) { return T(list.map(function (x) { return x.en; }).join(sep || " "), list.map(function (x) { return x.hi; }).join(sep || " ")); }
  function eye(s, en, hi) { return T("The " + NAME[s].en + " eye " + en, NAME[s].hi + " आँख " + hi); }
  function toSide(s, dx, dy) { // the way one eye moves, in words
    var out = (s === "R" ? dx : -dx), a = [], b = []; if (Math.abs(dx) >= 2) { a.push(out > 0 ? "out" : "in"); b.push(out > 0 ? "बाहर" : "अंदर"); } if (Math.abs(dy) >= 2) { a.push(dy > 0 ? "up" : "down"); b.push(dy > 0 ? "ऊपर" : "नीचे"); } return a.length ? T(a.join(" and "), b.join(" और ")) : null;
  }
  var TEST = { // do: what the examiner does. see(pt): what this patient shows.
    look: { t: T("Look", "देखें"), "do": T("Look at the face, the lids and the eyes at rest.", "आराम की स्थिति में चेहरा, पलकें और आँखें देखें।"), see: function (pt) {
      var L = lids(pt, {}), a = aim(pt, {}), out = [], f = pt.face; BOTH.forEach(function (s) {
        var m = 4 - L[s] * 9; if (m <= -1.4) out.push(eye(s, "is covered by its upper lid. Lift the lid to see behind it.", "ऊपरी पलक से ढकी है। पीछे देखने के लिए पलक उठाएँ।")); else if (m < 3) out.push(T("The " + NAME[s].en + " upper lid sits " + mm(m) + " above the pupil centre; about 4 mm is usual.", NAME[s].hi + " ऊपरी पलक पुतली के केंद्र से " + mm(m) + " ऊपर है; सामान्य लगभग 4 mm है।")); else if (m > 5) out.push(T("White shows above the " + NAME[s].en + " iris.", NAME[s].hi + " आइरिस के ऊपर सफ़ेद भाग दिखता है।"));
        var d = toSide(s, a[s].x, a[s].y); if (d) out.push(eye(s, "points " + d.en + ".", d.hi + " की ओर है।")); if (f[s].lo < 0.9) out.push(T("The " + NAME[s].en + " corner of the mouth hangs.", "मुँह का " + (s === "R" ? "दायाँ" : "बायाँ") + " कोना लटकता है।")); });
      if (pt.id === "vest" || pt.id === "down-nys") out.push(T("The eyes are not still: they drift and jump.", "आँखें स्थिर नहीं हैं: वे खिसकती और कूदती हैं।"));
      return out.length ? cat(out) : T("The face is even, the lids are level and the eyes point straight ahead.", "चेहरा बराबर है, पलकें एक स्तर पर हैं और आँखें सीधी हैं।"); } },
    room: { t: T("Light and dark", "रोशनी और अंधेरा"), "do": T("Measure the pupils in a lit room, then in a dark one.", "पहले रोशन कमरे में, फिर अंधेरे में पुतलियाँ नापें।"), see: function (pt) {
      var l = pupils(pt, {}), d = pupils(pt, { room: "dark" }), dl = Math.abs(l.R - l.L), dd = Math.abs(d.R - d.L), w = dl < 0.35 && dd < 0.35 ? T("They stay equal.", "वे बराबर रहती हैं।") : dd - dl > 0.3 ? T("The difference grows in the dark: the small pupil is the one that fails to open.", "अंधेरे में अंतर बढ़ता है: छोटी पुतली ठीक से नहीं फैलती।") : dl - dd > 0.3 ? T("The difference grows in the light: the large pupil is the one that fails to close.", "रोशनी में अंतर बढ़ता है: बड़ी पुतली ठीक से नहीं सिकुड़ती।") : T("The difference is the same in both.", "अंतर दोनों में समान है।");
      var a = pair(l), b = pair(d); return cat([T("Lit: " + a.en + ".", "रोशनी में: " + a.hi + "।"), T("Dark: " + b.en + ".", "अंधेरे में: " + b.hi + "।"), w]); } },
    swing: { t: T("Swinging light", "स्विंगिंग लाइट"), "do": T("In a dim room, hold the light on one eye for three seconds, then swing it to the other.", "धुँधले कमरे में रोशनी को एक आँख पर तीन सेकंड रखें, फिर दूसरी पर ले जाएँ।"), see: function (pt) {
      var r = pupils(pt, { room: "dark", light: "R" }), l = pupils(pt, { room: "dark", light: "L" }), a = pair(r), b = pair(l), d = r.R + r.L - l.R - l.L, w = Math.abs(d) < 0.5 ? T("Both eyes send the same signal.", "दोनों आँखें समान संकेत भेजती हैं।") : d > 0 ? T("Both pupils widen when the light reaches the right eye: a right afferent defect.", "रोशनी दाईं आँख पर आते ही दोनों पुतलियाँ फैलती हैं: दायाँ अफ़ेरेंट दोष।") : T("Both pupils widen when the light reaches the left eye: a left afferent defect.", "रोशनी बाईं आँख पर आते ही दोनों पुतलियाँ फैलती हैं: बायाँ अफ़ेरेंट दोष।");
      return cat([T("Light on the right eye: " + a.en + ".", "दाईं आँख पर रोशनी: " + a.hi + "।"), T("Light on the left eye: " + b.en + ".", "बाईं आँख पर रोशनी: " + b.hi + "।"), w]); } },
    near: { t: T("Near", "पास देखना"), "do": T("Bring the target towards the nose.", "लक्ष्य को नाक की ओर लाएँ।"), see: function (pt) {
      var a = aim(pt, {}), b = aim(pt, { near: true }), l = pupils(pt, { light: "R" }), n = pupils(pt, { near: true }), out = [], bad = []; BOTH.forEach(function (s) { var d = (b[s].x - a[s].x) * (s === "R" ? -1 : 1); if (d < N.CONV * 0.6 && !(pt.P.mus[s].MR >= 0.9 && pt.P.conv >= 0.9)) bad.push(s); });
      out.push(bad.length === 2 ? T("Both eyes turn in only weakly.", "दोनों आँखें कमज़ोरी से अंदर मुड़ती हैं।") : bad.length ? eye(bad[0], "does not turn in.", "अंदर नहीं मुड़ती।") : T("Both eyes turn in.", "दोनों आँखें अंदर मुड़ती हैं।")); var q = pair(n); out.push(T("Pupils: " + q.en + ".", "पुतलियाँ: " + q.hi + "।"));
      BOTH.forEach(function (s) { if (l[s] - n[s] > 0.9 && pt.id !== "normal" && pt.id !== "rapd") out.push(T("The " + NAME[s].en + " pupil closes more to near than to light.", NAME[s].hi + " पुतली रोशनी से ज़्यादा पास देखने पर सिकुड़ती है।")); }); return cat(out); } },
    H: { t: T("Follow the H", "H का अनुसरण"), "do": T("Move the target in a wide H. The head stays still.", "लक्ष्य को बड़े H में घुमाएँ। सिर स्थिर रहे।"), see: function (pt) {
      var out = []; if (pt.id === "gaze-nys") out.push(T("The eyes beat to the right on right gaze and to the left on left gaze.", "दाएँ देखने पर आँखें दाएँ और बाएँ देखने पर बाएँ बीट करती हैं।")); if (pt.id === "vest") { var q = other(pt.side); out.push(T("The eyes always beat to the " + NAME[q].en + ", most on " + NAME[q].en + " gaze.", "आँखें हमेशा " + NAME[q].hi + " ओर बीट करती हैं, उस ओर देखने पर सबसे ज़्यादा।")); } if (pt.id === "down-nys") out.push(T("The eyes beat down, most on down and side gaze.", "आँखें नीचे बीट करती हैं, नीचे और बगल में देखने पर सबसे ज़्यादा।")); if (pt.id === "ted") out.push(T("The upper lids lag behind as the eyes go down.", "आँखें नीचे जाने पर ऊपरी पलकें पीछे रह जाती हैं।"));
      BOTH.forEach(function (s) { var d = N.limits(pt.P, s); if (d.length >= 5) out.push(eye(s, "hardly moves in any direction.", "किसी भी दिशा में मुश्किल से चलती है।")); else if (d.length) out.push(eye(s, "falls short in " + d.map(function (x) { return x.dir; }).join(", ") + ".", "इन दिशाओं में पूरी नहीं जाती: " + d.map(function (x) { return DIR[x.dir] || x.dir; }).join(", ") + "।")); var ab = aim(pt, { h: s === "R" ? 30 : -30 }); if (ab.nys[s]) out.push(eye(s, "beats as it looks out.", "बाहर देखते हुए बीट करती है।")); });
      return out.length ? cat(out) : T("Both eyes move fully and together.", "दोनों आँखें पूरी और साथ चलती हैं।"); } },
    cover: { t: T("Cover test", "कवर टेस्ट"), "do": T("Ask for steady fixation. Cover one eye and watch the OTHER one.", "एक जगह देखते रहने को कहें। एक आँख ढकें और दूसरी को देखें।"), see: function (pt) {
      var a = aim(pt, {}), out = []; BOTH.forEach(function (c) { var o = other(c), b = aim(pt, { cover: c }), d = toSide(o, b[o].x - a[o].x, b[o].y - a[o].y); if (d) out.push(T("Cover the " + NAME[c].en + " eye: the " + NAME[o].en + " eye moves " + d.en + " to take up fixation.", NAME[c].hi + " आँख ढकें: " + NAME[o].hi + " आँख देखने के लिए " + d.hi + " आती है।")); }); return out.length ? cat(out) : T("The uncovered eye does not move on either side.", "किसी भी ओर खुली आँख नहीं हिलती।"); } },
    up: { t: T("Steady upgaze", "ऊपर देखते रहना"), "do": T("Ask the patient to look up at the target without blinking.", "बिना पलक झपकाए ऊपर लक्ष्य को देखते रहने को कहें।"), see: function (pt) { return pt.id === "mg" ? T("The lids sink second by second and recover after rest.", "पलकें धीरे-धीरे नीचे आती हैं और आराम के बाद ठीक होती हैं।") : T("The lids hold their height.", "पलकें अपनी ऊँचाई पर टिकी रहती हैं।"); } },
    impulse: { t: T("Head impulse", "हेड इम्पल्स"), "do": T("The patient looks at your nose. Turn the head fast, by a small angle, to each side.", "मरीज़ आपकी नाक देखे। सिर को दोनों ओर थोड़ा, पर तेज़ी से घुमाएँ।"), see: function (pt) { return pt.id === "vest" ? T("Turned to the " + NAME[pt.side].en + ", the eyes go with the head and then jump back. The other side is steady.", NAME[pt.side].hi + " ओर घुमाने पर आँखें सिर के साथ जाती हैं और फिर कूदकर लौटती हैं। दूसरी ओर स्थिर रहती हैं।") : T("The eyes stay on your nose on both sides.", "दोनों ओर आँखें आपकी नाक पर टिकी रहती हैं।"); } },
    brows: { t: T("Raise the brows", "भौंहें उठाएँ"), "do": T("Ask the patient to raise both eyebrows.", "दोनों भौंहें उठाने को कहें।"), see: function (pt) { return half(pt, "up", T("Both sides of the forehead wrinkle.", "माथे पर दोनों ओर झुर्रियाँ पड़ती हैं।"), function (s, k) { return k < 0.05 ? T("The " + NAME[s].en + " side of the forehead stays smooth.", "माथे का " + (s === "R" ? "दायाँ" : "बायाँ") + " भाग चिकना रहता है।") : T("The " + NAME[s].en + " brow rises less.", NAME[s].hi + " भौंह कम उठती है।"); }); } },
    shut: { t: T("Shut the eyes", "आँखें बंद करें"), "do": T("Ask the patient to shut both eyes tightly.", "दोनों आँखें ज़ोर से बंद करने को कहें।"), see: function (pt) { return half(pt, "up", T("Both eyes shut.", "दोनों आँखें बंद होती हैं।"), function (s, k) { return k < 0.5 ? eye(s, "does not shut and rolls up behind the open lid.", "बंद नहीं होती और खुली पलक के पीछे ऊपर घूम जाती है।") : eye(s, "shuts weakly.", "कमज़ोरी से बंद होती है।"); }); } },
    teeth: { t: T("Show the teeth", "दाँत दिखाएँ"), "do": T("Ask the patient to show the teeth.", "दाँत दिखाने को कहें।"), see: function (pt) { return half(pt, "lo", T("Both corners of the mouth rise equally.", "मुँह के दोनों कोने बराबर उठते हैं।"), function (s) { return T("The " + NAME[s].en + " corner lags and the mouth is pulled to the " + NAME[other(s)].en + ".", (s === "R" ? "दायाँ" : "बायाँ") + " कोना पीछे रहता है और मुँह " + NAME[other(s)].hi + " ओर खिंचता है।"); }); } }
  };
  function half(pt, k, even, f) { var out = []; BOTH.forEach(function (s) { if (pt.face[s][k] < 0.9) out.push(f(s, pt.face[s][k])); }); return out.length ? cat(out) : even; }
  var ORDER = { n: ["look", "room", "swing", "near", "H", "cover", "brows", "shut", "teeth"], o: ["look", "room", "swing", "near", "H", "cover"], p: ["look", "H", "impulse", "brows", "shut", "teeth"] };
  function steps(pt, mod) { // the usual examination of this module, with the test that shows this sign added when it is missing
    var ids = ORDER[mod || "n"].slice(), c = BY[pt.id]; if (pt.id === "mg") ids.splice(ids.indexOf("H") + 1, 0, "up"); if (pt.id === "vest" && ids.indexOf("impulse") < 0) ids.splice(ids.indexOf("H") + 1, 0, "impulse"); if (c.g === "pupil" && mod === "p") ids.splice(1, 0, "room");
    return ids.map(function (id) { return { id: id, t: TEST[id].t, "do": TEST[id]["do"], see: TEST[id].see(pt) }; });
  }

  /* ---------- in words ---------- */
  function mm(x) { return (Math.round(x * 2) / 2).toFixed(1).replace(".0", "") + " mm"; }
  function strength(pt) { return pt.P.mus; }
  var CLOSE = { lmn: ["umn"], umn: ["lmn"], vest: ["gaze-nys", "down-nys"], "gaze-nys": ["vest", "ino"], "down-nys": ["gaze-nys", "vest"], mg: ["horner", "cn3ps"], ted: ["dmb", "normal"], eso: ["cn6", "cn3"] };
  function choices(id, side, mod, rnd) { // four answers for the quiz: the right one, its close relatives first, then others of this module
    var ids = [id], pool = list(mod).map(function (s) { return s.id; }), r = rnd || Math.random;
    function add(x) { if (ids.length < 4 && ids.indexOf(x) < 0 && pool.indexOf(x) >= 0) ids.push(x); }
    (CLOSE[id] || []).forEach(add); pool.forEach(function (x) { if (BY[id].n && BY[x].n && N.related(BY[id].n, BY[x].n)) add(x); }); var guard = 0; while (ids.length < 4 && guard++ < 200) add(pool[Math.floor(r() * pool.length)]);
    var out = ids.map(function (x) { return { id: x, side: side }; }); if (!bilateral(id)) out[3] = { id: id, side: other(side) }; // the wrong side is always one of the answers
    for (var i = out.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = out[i]; out[i] = out[j]; out[j] = t; } return out;
  }

  var API = { N: N, SIGNS: SIGNS, BY: BY, GROUPS: GROUPS, SEV: SEV, POW: POW, ACTS: ACTS, name: name, words: words, list: list, bilateral: bilateral, patient: patient, nystagmus: nystagmus, beating: beating, jerk: jerk, impulse: impulse, face: face, aim: aim, lids: lids, pupils: pupils, moment: moment, fromPatient: fromPatient, strength: strength, choices: choices, steps: steps, TEST: TEST, mm: mm, other: other };
  if (node) module.exports = API; else G.LIVING_EXAM_MODEL = API;
})(typeof window !== "undefined" ? window : this);
