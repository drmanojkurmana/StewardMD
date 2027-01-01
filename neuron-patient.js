/* Neûron side of the shared 3D patient (specialty-patient.mjs). ES5.
   1. STATE: signs from the lab models turned into the patient's plain state. Pure, tested in node (test/neuron-patient.test.mjs).
      Right and left are always the PATIENT'S. eyes.x is plus to the patient's right, the same sign as h in neuron-models/lesion.js.
   2. VIEW: one figure at a time. box(plan, drawn) gives the html, mount() fills it. The drawn figure stays until the 3D patient
      is ready, and stays for good when it cannot load. One 3D context for both labs, freed when the learner leaves. */
(function (G) {
  "use strict";
  var both = ["R", "L"];
  function per(f) { return { R: f("R"), L: f("L") }; }
  function opp(s) { return s === "R" ? "L" : "R"; }
  function lim(x) { return Math.max(0, Math.min(1, x)); }
  function full(o) { // P.set keeps what is left out, so every figure says everything
    var d = { pose: "sitting", head: { yaw: 0, pitch: 0 }, face: { act: "rest" }, eyes: { R: {}, L: {} }, arms: null, legs: null, hands: null, feet: null, amputee: null }, k;
    for (k in o) d[k] = o[k];
    return d;
  }
  // The nearest of the three people: a woman of about 45, a man of about 35 and one of about 60. exam: bare limbs, in exam shorts.
  function who(c, exam) { var f = c && c.sex === "f"; return (f ? "woman" : c && c.age < 48 ? "man2" : "man") + (exam ? "-exam" : ""); }

  /* ---------- Lesion Lab ---------- */
  function face(X, act, open) { // open: the examiner holds the lids up
    return { act: act || "rest", weak: per(function (s) { var f = X.face[s]; return { upper: f === "whole" ? 1 : 0, lower: f === "whole" || f === "lower" ? 1 : 0 }; }),
      lid: per(function (s) { return X.ptosis[s] === 2 ? (open ? 0 : 1) : X.ptosis[s] === 1 ? 0.38 : 0; }), tongue: { R: X.tongue.R ? 1 : 0, L: X.tongue.L ? 1 : 0 } };
  }
  // Millimetres. light: the eye the torch is on. Both pupils follow the light that is felt; a third nerve pupil stays wide.
  function pupils(X, light) {
    var felt = light && X.other.indexOf("rapd-" + light) < 0, base = !light ? 3.5 : felt ? 2.2 : 5;
    return per(function (s) { return X.pupil[s] === "large" ? 7 : X.pupil[s] === "small" ? Math.max(1.4, base - 1.4) : base; });
  }
  function eyes(X, e, light) { // e: model.eyes(X, to)
    var p = pupils(X, light);
    return per(function (s) { return { x: e[s].h * 30, y: X.cn3[s] ? -13 : e[s].v * 22, pupil: p[s] }; });
  }
  // Quick phase of a beat, plus to the patient's right, or null when nothing beats.
  function beats(X, e, to) {
    var k = to === "R" ? 1 : to === "L" ? -1 : 0, ny = X.other.indexOf("nystagmus") >= 0, b = per(function (s) { return e[s].beats ? (e[s].h > 0 ? 1 : -1) : ny ? k : 0; });
    return b.R || b.L ? b : null;
  }
  // The tests that show the weakness. Hands and feet are held for the patient, so only the tested movement is missing.
  var TESTS = ["arms", "wrist", "spread", "thumb", "legs", "feet"];
  function power(X, test) {
    var W = X.power, d = function (m) { return per(function (s) { return lim((5 - W[s][m]) / 4); }); }, lost = function (m) { return per(function (s) { return lim((5 - W[s][m]) / 5); }); }, can = function (m) { return per(function (s) { return W[s][m] > 1; }); }, left = function (m) { return per(function (s) { return lim((W[s][m] - 1) / 4); }); };
    var up = { out: { R: true, L: true }, palm: "down", drop: { R: 0, L: 0 } }, f = face(X, "rest");
    if (test === "arms") return full({ pose: "chair", face: face(X, "shut"), arms: { out: can("shoulderAbd"), palm: "up", drop: d("shoulderAbd") } });
    if (test === "wrist") return full({ pose: "chair", face: f, arms: up, hands: { wristDrop: lost("wristExt") } });
    if (test === "spread") return full({ pose: "chair", face: f, arms: up, hands: { fingerSpread: left("fingerAbd") } });
    if (test === "thumb") return full({ pose: "chair", face: f, arms: { out: up.out, palm: "up", drop: up.drop }, hands: { thumbLift: left("thumbAbd") } });
    if (test === "legs") return full({ pose: "supine", face: f, legs: { out: can("hipFlex"), drop: d("hipFlex") } });
    return full({ pose: "supine", face: f, feet: { footDrop: lost("ankleDorsi") } });
  }
  function skin(X, mode) { // 0 felt, 1 less, 2 lost
    var m = { R: X[mode].R, L: X[mode].L, patches: { R: {}, L: {} } };
    X.patches.forEach(function (q) { m.patches[q.side][q.id] = 2; });
    return m;
  }
  // Standing: which way the patient goes. fall: a side; sway: only when the eyes are shut. stand: false when a leg cannot carry.
  function balance(X, shut) {
    var ok = both.every(function (s) { return Math.min(X.power[s].hipFlex, X.power[s].kneeExt) > 2; }), v = X.other.indexOf("vertigo") >= 0;
    return { stand: ok, fall: ok && v ? (X.ataxia.R ? "R" : X.ataxia.L ? "L" : null) : null, sway: ok && !!shut && X.other.indexOf("romberg") >= 0, st: full({ pose: ok ? "standing" : "chair", face: face(X, shut ? "shut" : "rest") }) };
  }
  // Size of a jerk in degrees, and the way it goes round the patient's side to side axis (seen from the patient's right, front up is plus).
  var JERK = { biceps: ["lowerarm01", 1, 13], supinator: ["lowerarm01", 1, 9], triceps: ["lowerarm01", -1, 10], knee: ["lowerleg01", 1, 20], ankle: ["foot", -1, 13], plantar: ["toe1-1", 1, 24] }, SIZE = { absent: 0, reduced: 0.35, normal: 1, brisk: 2.1 };
  function jerk(X, j, s) {
    var v = j === "plantar" ? X.plantar[s] : X.jerks[s][j], d = JERK[j];
    return { bone: d[0] + s, deg: j === "plantar" ? (v === "up" ? 30 : v === "down" ? -24 : 0) : d[1] * d[2] * SIZE[v] };
  }

  /* ---------- Stroke Lab. f: facts() of neuron-stroke.js ---------- */
  function sFace(f, act, lids) { // lids: how alert the patient is, shown only when that is the item
    var v = f.n.face, w = { upper: v === 3 ? 1 : 0, lower: [0, 0.4, 1, 1][v] }, z = { upper: 0, lower: 0 }, lid = lids ? 1 - f.p.lids : f.coma ? 1 : 0;
    return { act: act || "rest", weak: per(function (s) { return f.slack || s === f.side ? w : z; }), lid: { R: lid, L: lid }, tongue: { R: 0, L: 0 } };
  }
  function sEyes(f, h) { var g = h == null ? (f.p.eyes ? (f.p.eyes.to === "R" ? 1 : -1) * (f.p.eyes.by === 1 ? 1 : 0.45) : 0) : h, e = { x: g * 30, y: 0, pupil: f.pin ? 1 : 3.5 }; return { R: e, L: e }; }
  function amp(f) { return f.amp ? { side: f.amp, level: "below-knee" } : null; }
  // The limb under test, t seconds after it is let go. id: larm, rarm, lleg, rleg.
  function limb(f, id, t) {
    var s = id.charAt(0) === "l" ? "L" : "R", leg = /leg$/.test(id), up = f.p.limb(id, t), o = { out: { R: false, L: false }, drop: { R: 1, L: 1 } }, r = { arms: null, legs: null };
    if (f.n[id] === 3) up = 0.05 * Math.abs(Math.sin(Math.min(t, 6) / 6 * Math.PI * 4)); // it moves but does not lift
    if (f.stiff && !up) return r; // the straight, stiff posture shows by itself
    o.out[s] = true; o.drop[s] = 1 - up; if (!leg) o.palm = "down"; r[leg ? "legs" : "arms"] = o; return r;
  }
  function lying(f, act, lids) { return full({ pose: f.stiff ? "extension" : "supine", face: sFace(f, act, lids), eyes: sEyes(f), amputee: amp(f) }); }
  function sitting(f, act, lids) { return full({ face: sFace(f, act, lids), eyes: sEyes(f), amputee: amp(f) }); }

  var STATE = { TESTS: TESTS, JERK: JERK, who: who, full: full, face: face, eyes: eyes, pupils: pupils, beats: beats, power: power, skin: skin, balance: balance, jerk: jerk, sFace: sFace, sEyes: sEyes, limb: limb, lying: lying, sitting: sitting };
  if (typeof module !== "undefined" && module.exports) { module.exports = STATE; return; }

  /* ================= the view ================= */
  var host = G.NEURON, D = G.document; if (!host || !host._labs) return;
  var I = host._internal, L = host._labs, T = L.T, h = L.h, esc = I.esc;
  var STR = {
    wait: T("Loading the patient", "मरीज़ लोड हो रहा है"), bad: T("The 3D patient did not load, so this is a drawing.", "3D मरीज़ लोड नहीं हुआ, इसलिए यह चित्र है।"), none: T("This phone cannot show the 3D patient, so this is a drawing.", "यह फ़ोन 3D मरीज़ नहीं दिखा सकता, इसलिए यह चित्र है।"),
    badW: T("The 3D patient did not load. The words and numbers here are complete.", "3D मरीज़ लोड नहीं हुआ। यहाँ के शब्द और अंक पूरे हैं।"), noneW: T("This phone cannot show the 3D patient. The words and numbers here are complete.", "यह फ़ोन 3D मरीज़ नहीं दिखा सकता। यहाँ के शब्द और अंक पूरे हैं।"),
    signin: T("Sign in to see the 3D patient. This is a drawing.", "3D मरीज़ देखने के लिए साइन इन करें। यह चित्र है।"), signinW: T("Sign in to see the 3D patient. The words and numbers here are complete.", "3D मरीज़ देखने के लिए साइन इन करें। यहाँ के शब्द और अंक पूरे हैं।"),
    offline: T("You are offline, so this is a drawing. The 3D patient needs the internet the first time.", "आप ऑफ़लाइन हैं, इसलिए यह चित्र है। 3D मरीज़ को पहली बार इंटरनेट चाहिए।"), offlineW: T("You are offline. The 3D patient needs the internet the first time. The words and numbers here are complete.", "आप ऑफ़लाइन हैं। 3D मरीज़ को पहली बार इंटरनेट चाहिए। यहाँ के शब्द और अंक पूरे हैं।")
  };
  var SLOW = 15000, mod = null, S3 = null, men = {}, next = null, cur = null, tok = 0, bad = 0, why = "bad", noGl = null, freeId = 0, slowId = 0, M = null, first = 0;

  function gl() { // asked once, before three.js or a person is downloaded
    if (noGl == null) try { var c = D.createElement("canvas").getContext("webgl2"), x; noGl = !c; if (c && (x = c.getExtension("WEBGL_lose_context"))) x.loseContext(); } catch (e) { noGl = true; }
    return !noGl;
  }
  function lib() {
    if (!mod) {
      var p; try { p = (new Function("u", "return import(u)"))("/specialty-patient.mjs?v=" + ((G.NEURON_LOADER && G.NEURON_LOADER.V) || "1")); } catch (e) { p = Promise.reject(e); }
      mod = p.then(null, function (e) { mod = null; throw e; });
    }
    return mod;
  }
  function stage(m) {
    if (S3) return S3;
    M = m; var g = m.studio(), hold = new m.THREE.Group(), keep = D.createElement("canvas"), me = S3 = { g: g, hold: hold, keep: keep, seen: false };
    keep.style.display = "none"; keep.setAttribute("aria-hidden", "true"); D.body.appendChild(keep); // the studio ends itself when no canvas is on the page; this one never draws
    g.view(keep, function () {});
    var floor = new m.THREE.Mesh(new m.THREE.PlaneGeometry(6, 6), new m.THREE.ShadowMaterial({ opacity: 0.22 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    var stool = new m.THREE.Group(), hammer = new m.THREE.Group(), rim = new m.THREE.DirectionalLight(0xe4eeff, 0.9); hammer.visible = false; rim.position.set(-2.4, 2.2, 1.4); g.scene.add(rim, rim.target);
    m.tools().then(function (t) { if (S3 !== me) return; stool.add(t.stool); hammer.add(t.hammer); redraw(); }).then(null, function () {}); // a figure without them is still right
    me.props = { floor: floor, stool: stool, couch: m.couch(), hammer: hammer }; g.scene.add(hold, floor, stool, hammer, me.props.couch);
    g.scene.onBeforeRender = function (R) { if (me.seen) return; me.seen = true; R.domElement.addEventListener("webglcontextlost", function () { if (S3 === me) { drop(); flat("bad"); } }); };
    g.tick = tick; return me;
  }
  function drop() { // everything 3D goes
    G.clearTimeout(freeId); freeId = 0; G.clearTimeout(slowId); if (!S3) return; var s = S3, m = men; S3 = null; men = {};
    Object.keys(m).forEach(function (k) { if (m[k].P) m[k].P.dispose(); }); s.g.dispose(); s.keep.remove();
  }
  // One person at a time, from inside the app (neuron/people): nothing to download, so it is there signed out and offline. "man-exam" is man in exam shorts.
  function person(who) {
    var w = who.replace("-exam", ""), me, st; if (men[w]) return men[w].p;
    me = { P: null };
    me.p = lib().then(function (m) { st = stage(m); return m.createPatient({ who: w, light: true }); }).then(function (P) {
      if (S3 !== st || men[w] !== me) { P.dispose(); throw new Error("left"); }
      me.P = P; P.root.visible = false; st.hold.add(P.root); return P;
    });
    Object.keys(men).forEach(function (k) { if (men[k].P) { men[k].P.root.removeFromParent(); men[k].P.dispose(); } delete men[k]; });
    men[w] = me; me.p.then(null, function () { if (men[w] === me) delete men[w]; });
    return me.p;
  }

  /* plan: {who, st, views: [{cam, label, cap, over, before, html, rl}], cls, prop, from, sec, beat, sway, skin, turn, words}
     from: parts of the state to start from, moved to st over sec seconds. Everything a view needs is in the plan. */
  function box(plan, drawn) {
    next = plan; plan.words = !drawn; var three = gl(); // while the person loads there is a still of the same face or an empty stage, not the drawing
    return '<div class="np ' + (plan.cls || "") + (three ? " three" : "") + (drawn ? "" : " bare") + '" data-state="wait"><div class="np-flat">' + (drawn || "") + '</div><div class="np-live n' + plan.views.length + '">' + plan.views.map(function (v) {
      return '<figure><div class="np-cv">' + (three && isFace(v) ? '<img class="np-still' + (v.cam === "eyes" ? " eyes" : "") + '" src="' + (alive(plan) && v.cam === "face" ? "/living-face/poster-" + G.LIVING_EXAM.AS[plan.who.replace("-exam", "")] : "/neuron/people/face-" + plan.who.replace("-exam", "")) + '.webp?v=1" alt="">' : "") + '<canvas role="img" aria-label="' + esc(v.label) + '"' + (plan.turn ? ' tabindex="0" aria-roledescription="' + esc(plan.turn.name) + '"' : "") + "></canvas>" + (v.rl ? '<span class="np-rl r">' + h(v.rl[0]) + '</span><span class="np-rl l">' + h(v.rl[1]) + "</span>" : "") + (v.html || "") + "</div>" + (v.cap ? "<figcaption>" + esc(v.cap) + "</figcaption>" : "") + "</figure>";
    }).join("") + '</div><p class="np-note" role="status">' + h(STR.wait) + "</p></div>";
  }
  function say(state, k) { if (!cur || !cur.el) return; cur.el.setAttribute("data-state", state); cur.el.querySelector(".np-note").textContent = k ? I.t(STR[k]) : ""; }
  function flat(k) { if (!cur || !cur.el || !cur.el.isConnected) return; say("flat", k + (cur.words ? "W" : "")); if (cur.onFlat) cur.onFlat(cur.el); }
  function mount() {
    G.clearTimeout(freeId); freeId = 0; G.clearTimeout(slowId); var el = I.root().querySelector(".np"), my = ++tok, was = cur, plan;
    cur = null; if (!el || !next) return;
    plan = cur = next; plan.el = el; plan.t = 0; plan.was = was && was.live && was.kind === plan.kind && was.who === plan.who ? was : null;
    if (!gl()) return flat("none");
    if (living(plan, my, el)) return;
    if (Date.now() < bad) return flat(why);
    var have = men[plan.who.replace("-exam", "")]; have = have && have.P;
    if (have && !plan.skin) return go(have);
    slowId = G.setTimeout(function () { if (my === tok) flat("bad"); }, SLOW); // a late patient still replaces the drawing
    person(plan.who).then(function (P) { return P.setSkin(plan.skin || null, plan.colours).then(function () { return P; }); }).then(function (P) { if (my === tok && el.isConnected) go(P); }).then(null, function (e) {
      if (my !== tok) return; G.clearTimeout(slowId); bad = Date.now() + 20000; why = e && (e.why === "signin" || e.why === "offline") ? e.why : "bad"; if (S3 && !Object.keys(men).length) drop(); flat(why); plan.err = String(e && e.message || e);
    });
  }
  function isFace(v) { return v.cam === "face" || v.cam === "eyes"; }
  /* A figure that shows only the face or the eyes takes the lifelike face (living-exam.js). When that one cannot load, or is switched off, everything here goes on as before. */
  function alive(plan) { var E = G.LIVING_EXAM; return !!E && E.on() && E.gl() && !plan.old && !plan.skin && !plan.turn && !plan.sway && plan.views.every(isFace) && (plan.st.face || {}).act !== "tongue"; }
  function living(plan, my, el) {
    if (!alive(plan)) return false; var E = G.LIVING_EXAM, cv = [].slice.call(el.querySelectorAll(".np-cv > canvas")), own, moves = false;
    try { own = plan.views.map(function (v) { var x = null; if (v.before) v.before({ set: function (o) { x = o; }, turn: function () { moves = true; } }); return x; }); } catch (e) { moves = true; }
    if (moves) { plan.old = true; return false; } // a view that also turns the head stays with the older patient, who can
    plan.lst = plan.st; if (S3) { G.clearTimeout(freeId); freeId = G.setTimeout(drop, 400); } // one 3D picture at a time
    plan.fig = E.figure({ who: plan.who.replace("-exam", ""), beat: plan.beat, state: function (i) { var o = {}, k; for (k in plan.lst) o[k] = plan.lst[k]; for (k in own[i] || {}) o[k] = own[i][k]; return o; },
      views: plan.views.map(function (v, i) { return { canvas: cv[i], cam: v.cam, over: v.over ? function (g, w, hh, at) { v.over(g, w, hh, function (q) { return at(q.charAt(q.length - 1)); }, { at: function (k) { return k; } }); } : null }; }),
      ready: function () { if (my === tok) { plan.living = true; say("live"); } },
      fail: function () { plan.fig = null; plan.living = false; plan.old = true; if (my === tok && el.isConnected) { next = plan; say("wait", "wait"); mount(); } } });
    return true;
  }
  function free() { G.clearTimeout(freeId); tok++; if (cur && cur.fig) cur.fig.stop(); cur = null; next = null; freeId = G.setTimeout(drop, 400); } // short wait: the next screen of the lab may need the same patient

  /* ---------- drawing one plan ---------- */
  // Every change of state goes through here. The foot is turned here and not by feet.footDrop: that turns the LEFT foot up (24 December 2026).
  function put(P, s, now) {
    var o = {}, k; for (k in s) if (k !== "feet") o[k] = s[k]; o.feet = null; if (s.feet !== undefined) P.dropped = (s.feet || {}).footDrop || null;
    P.set(o, now); if (P.dropped) both.forEach(function (d) { bend(P, "foot" + d, -42 * (P.dropped[d] || 0)); });
  }
  function bend(P, bone, deg) { // round the side to side axis of a patient who sits, stands or lies on the back
    var b = P.bones[bone], X = M.THREE, w; if (!b || !deg) return; P.root.updateMatrixWorld(true); w = b.parent.getWorldQuaternion(new X.Quaternion());
    b.quaternion.premultiply(w).premultiply(new X.Quaternion().setFromAxisAngle(new X.Vector3(0, 0, 1), deg * Math.PI / 180)).premultiply(w.clone().invert());
  }
  function V(a) { return new M.THREE.Vector3(a[0], a[1], a[2]); }
  function mids(P) { var r = P.read(); return { eye: P.at("eyeR").add(P.at("eyeL")).multiplyScalar(0.5), nose: V(r.nose), crown: V(r.crown) }; }
  function point(P, k, f) { return k === "crown" ? f.eye.clone().addScaledVector(f.crown, 0.13) : k === "chin" ? f.eye.clone().addScaledVector(f.crown, -0.12) : P.at(k); }
  function pairs(list) { var o = []; list.forEach(function (k) { if (/^(crown|chin|head)$|[RL]$/.test(k)) o.push(k); else o.push(k + "R", k + "L"); }); return o; }
  // Smallest view from direction dir that holds every point, so the sign fills the figure on every screen shape.
  function frame(pts, dir, up, pad, room) { // room: share of the width that is free of buttons
    var d = V(dir).normalize(), r = new M.THREE.Vector3().crossVectors(up || V([0, 1, 0]), d).normalize(), u = new M.THREE.Vector3().crossVectors(d, r), q = pts.map(function (p) { return [p.dot(r), p.dot(u), p.dot(d)]; }), lo = [9, 9], hi = [-9, -9];
    q.forEach(function (p) { [0, 1].forEach(function (i) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }); });
    var cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, fov = 24, tv = Math.tan(fov * Math.PI / 360);
    return function (a) {
      var far = 0; q.forEach(function (p) { far = Math.max(far, p[2] + (Math.abs(p[0] - cx) + pad) / (tv * a * (room || 1)), p[2] + (Math.abs(p[1] - cy) + pad) / tv); });
      function at(z) { return new M.THREE.Vector3().addScaledVector(r, cx).addScaledVector(u, cy).addScaledVector(d, z); }
      var c = at(q[0][2]), from = at(far);
      return { from: from, at: c, up: u, fov: fov, key: c.clone().addScaledVector(d, 1.8).addScaledVector(V([0, 1, 0]), 1.9).addScaledVector(r, -0.9), fill: c.clone().addScaledVector(d, 2).addScaledVector(r, 1.6) };
    };
  }
  function camOf(v, P) {
    var c = v.cam, f = mids(P), i, all = [];
    if (c === "face" || c === "eyes") { // looks straight at the face, whichever way the patient lies
      i = c === "eyes" ? { w: 0.071, h: 0.026, y: -0.002, d: 0.6 } : { w: 0.1, h: 0.152, y: -0.012, d: 0.95 };
      var at = f.eye.clone().addScaledVector(f.crown, i.y), side = new M.THREE.Vector3().crossVectors(f.crown, f.nose), from = at.clone().addScaledVector(f.nose, i.d);
      return function (a) { return { from: from, at: at, up: f.crown, fov: 2 * Math.atan(Math.max(i.h, i.w / a) / i.d) * 180 / Math.PI, key: at.clone().addScaledVector(f.nose, 1.6).addScaledVector(f.crown, 0.9).addScaledVector(side, -0.7), fill: from.clone().addScaledVector(side, 1.2) }; };
    }
    (c.all || [cur.st]).forEach(function (s) { put(P, s, true); f = mids(P); pairs(c.on).forEach(function (k) { all.push(point(P, k, f)); }); });
    if (c.all) put(P, cur.st, true);
    return frame(all, c.dir, c.up ? V(c.up) : null, c.pad || 0.06, c.room);
  }
  function infl(P) { var o = []; P.root.traverse(function (n) { if (n.morphTargetInfluences) o.push([n.morphTargetInfluences, n.morphTargetInfluences.slice()]); }); return o; }
  function mix(a, b, k) { // numbers move, everything else is the end value
    if (typeof b === "number") return typeof a === "number" ? a + (b - a) * k : b;
    if (!b || typeof b !== "object") return b;
    var o = {}; Object.keys(b).forEach(function (q) { o[q] = mix(a ? a[q] : undefined, b[q], k); }); return o;
  }
  function props(p, P) {
    var o = S3.props, on = p.prop; o.couch.visible = on === "couch"; o.stool.visible = on === "stool"; o.floor.visible = on === "stool" || on === "floor";
    if (on === "stool") { var hip = P.at("upperleg01R").add(P.at("upperleg01L")).multiplyScalar(0.5); o.stool.position.set(hip.x - 0.02, 0, 0); o.stool.scale.set(1, (hip.y - 0.088) / 0.5, 1); o.stool.rotation.y = 0.3; } // the gas lift: its seat goes to where he sits
  }
  function go(P) {
    G.clearTimeout(slowId); var p = cur, still = L.reduced(), old = p.was ? infl(P) : null; if (!p || !S3) return;
    p.P = P; Object.keys(men).forEach(function (k) { if (men[k].P) men[k].P.root.visible = men[k].P === P; });
    P.dress(/-exam$/.test(p.who) ? "exam" : "dressed"); if (!p.skin) P.setSkin(null);
    S3.hold.rotation.set(0, 0, 0); put(P, p.st, true); props(p, P);
    p.aims = p.views.map(function (v) { return camOf(v, P); }); put(P, p.st, true);
    p.face0 = old && !still ? old.map(function (x) { return { m: x[0], a: x[1], b: x[0].slice() }; }) : null;
    p.start = still ? null : p.from || (p.was && p.was.now ? { eyes: p.was.now } : null); p.t = 0; p.live = true; p.now = p.st.eyes; S3.props.hammer.visible = false;
    var cv = p.el.querySelectorAll("canvas"); cv = [].slice.call(cv).filter(function (c) { return c.closest(".np-cv"); });
    S3.g.views = S3.g.views.filter(function (v) { if (v.canvas === S3.keep) return true; if (v.ro) v.ro.disconnect(); return false; });
    p.views.forEach(function (v, i) {
      S3.g.view(cv[i], function (a) { return p.turn ? p.turn.aim(p.aims[i](a), M.THREE) : nearer(p, p.aims[i](a)); }, { before: function () { if (v.before) v.before(P); if (v.bare) props({}, P); }, hide: v.bare ? function (on) { if (!on) props(p, P); } : null, over: v.over ? function (g, w, hh, cam) { v.over(g, w, hh, function (q) { q = q.clone().project(cam); return [(q.x + 1) / 2 * w, (1 - q.y) / 2 * hh]; }, P, cv[i]); } : null });
    });
    if (p.sway && still) lean(p, 99); if (p.turn) p.turn.wire(cv[0], redraw);
    say("live"); if (!first && G.performance) first = G.performance.now(); redraw();
  }
  function redraw() { if (S3) S3.g.draw(); if (cur && cur.fig) cur.fig.redraw(); }
  function lean(p, t) { // degrees: a fall to one side, or a growing sway that ends in a fall back
    var s = p.sway, z = 0, x = 0, k = Math.PI / 180;
    if (s.fall) x = (s.fall === "R" ? 1 : -1) * 11 * lim(t / 1.4) * (2 - lim(t / 1.4));
    else if (t > 4) z = 9 * lim((t - 4) / 0.7); else { x = Math.sin(t * 3.1) * t * 0.9; z = Math.sin(t * 2.3) * t * 0.6; }
    S3.hold.rotation.set(x * k, 0, z * k); return t < (s.fall ? 1.4 : 4.7);
  }
  function tick(now, dt) {
    var p = cur, P = p && p.P, more = false, k, e; if (!P || !p.live || !p.el.isConnected) return false;
    if (p.el.closest(".sr.on")) return false; // a real picture covers it; the button wakes it again
    p.t += dt;
    if (p.start) { k = lim(p.t / (p.sec || 0.24)); more = k < 1; e = {}; Object.keys(p.start).forEach(function (q) { e[q] = mix(p.start[q], p.st[q], k * (2 - k)); }); if (e.eyes) p.now = e.eyes; put(P, e); if (!more) p.start = null; }
    if (p.face0) { k = lim(p.t / 0.22); p.face0.forEach(function (x) { for (var i = 0; i < x.b.length; i++) x.m[i] = x.a[i] + (x.b[i] - x.a[i]) * k; }); if (k < 1) more = true; else p.face0 = null; }
    if (p.beat && !L.reduced()) { // slow drift, quick beat back to the target, about two a second
      k = (p.t / 0.46) % 1; k = k < 0.82 ? k / 0.82 : (1 - k) / 0.18; e = {}; both.forEach(function (s) { e[s] = { x: p.now[s].x - p.beat[s] * 5 * k, y: p.now[s].y, pupil: p.now[s].pupil }; }); put(P, { eyes: e }); more = true;
    }
    if (p.sway && !L.reduced() && lean(p, p.t)) more = true;
    if (p.kick) { more = kick(p, P) || more; }
    return more;
  }
  /* The hammer comes in, strikes at time 0 and springs back. at: the tendon, n: away from the skin, h: from the head along the handle.
     For the sole the pointed end of the handle is drawn from the heel to the little toe instead: at, to. */
  var LEAD = 0.62, BACK = 1.15;
  function nearer(p, c) { // while a jerk is tested the camera goes up to the joint, and then back
    var q = p.kick, t, k, a; if (!q || !q.tool || q.tool.to) return c; t = p.t - q.t; k = Math.min(lim((t + LEAD) / 0.42), lim((BACK + 0.45 - t) / 0.45)); k = k * k * (3 - 2 * k); if (!k) return c;
    a = V(q.tool.at); a.y += 0.02; c = { from: c.from.clone(), at: c.at.clone(), up: c.up, fov: c.fov, key: c.key, fill: c.fill }; var d = c.from.clone().sub(c.at); if (q.tool.turn) d.applyAxisAngle(V([0, 1, 0]), q.tool.turn * k * Math.PI / 180); c.at.lerp(a, k * 0.94); c.from.copy(c.at).addScaledVector(d, 1 - 0.58 * k); return c;
  }
  function swing(q, t, P) {
    var o = S3.props.hammer, X = M.THREE, a = q.tool, h, n, y, m, k, w; if (!a || t > (a.to ? 0.42 : BACK)) { o.visible = false; return; }
    h = V(a.h).normalize(); n = V(a.n); n.addScaledVector(h, -n.dot(h)).normalize(); y = new X.Vector3().crossVectors(h, n);
    m = new X.Matrix4().makeBasis(n.clone().negate(), y, h.clone().negate()); o.quaternion.setFromRotationMatrix(m); o.visible = true;
    if (a.to) { k = lim((t + LEAD) / (LEAD + 0.12)); w = V(a.at).lerp(V(a.to), k); o.position.copy(w).addScaledVector(h, -0.3); return; }
    k = t < 0 ? 1 - Math.pow(lim((t + 0.36) / 0.36), 2.2) : 0.34 * (1 - Math.pow(1 - lim(t / 0.3), 2)); w = k * 0.95; // turned about the grip
    var grip = V(a.at).addScaledVector(n, 0.029).addScaledVector(h, 0.25), axis = new X.Vector3().crossVectors(h, n).normalize(), turn = new X.Quaternion().setFromAxisAngle(axis, -w);
    o.quaternion.premultiply(turn); o.position.copy(grip).add(h.clone().multiplyScalar(-0.25).applyQuaternion(turn));
  }
  /* One jerk: the hammer, then quick up, slower back. */
  function kick(p, P) {
    var q = p.kick, t = p.t - q.t, k = t < 0 ? 0 : t < 0.09 ? t / 0.09 : Math.max(0, 1 - (t - 0.09) / 0.42);
    if (q.hold && t > 0.09) k = 1; // the toe stays where it goes
    put(P, {}); k = k * k * (3 - 2 * k); swing(q, t, P);
    (q.also || []).concat([{ bone: q.bone, deg: q.deg }]).forEach(function (o) { bend(P, o.bone, o.deg * k); });
    if (q.hold ? t > 0.45 : t >= (q.tool ? BACK + 0.45 : 0.51)) { p.kick = null; S3.props.hammer.visible = false; return false; } return true;
  }
  // j.tool: where to strike, worked out by the lab on the patient as he sits: function (P) returning {at, n, h, to}.
  function play(j) { if (cur && cur.live && j) { put(cur.P, {}); cur.P.root.updateMatrixWorld(true); j.tool = j.aim && !L.reduced() ? j.aim(cur.P) : null; j.t = cur.t + (j.tool ? LEAD : 0); if (L.reduced()) { j.hold = true; j.t = cur.t - 1; } cur.kick = cur.last = j; redraw(); } }
  function move(part) { if (cur && cur.living) { cur.lst = mix(null, cur.lst, 1); for (var k in part) cur.lst[k] = part[k]; cur.fig.redraw(); return; } if (cur && cur.live) { put(cur.P, part); if (!cur.el.closest(".sr.on")) redraw(); } }
  D.addEventListener("click", function (e) { if (S3 && e.target.closest && e.target.closest("[data-act=srview]")) G.setTimeout(redraw, 0); });

  G.NEURON_PATIENT = { state: STATE, gl: gl, box: box, mount: mount, free: free, play: play, move: move, mids: mids, redraw: redraw, STR: STR,
    test: { cur: function () { return cur; }, read: function () { return cur && cur.P && cur.P.read(); }, patient: function () { return cur && cur.P; }, live: function () { return !!S3; }, people: function () { return Object.keys(men); }, first: function () { return first; }, three: function () { return M && M.THREE; }, slow: function (ms) { SLOW = ms; }, put: put } };
})(typeof window !== "undefined" ? window : this);
