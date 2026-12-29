/* The living patient: one lifelike person to examine, inside Neûron, Otós and Ophthalmós. ES5.
   This file is small and loads with the module. The rules (living-exam-model.js), the style and the 3D person (living-face.mjs, /living-face/) load on first use.
   1. ENGINE: one 3D picture for every canvas, one person at a time, freed when nothing uses it.
   2. FIGURE: the same face in place of the older one in the lab figures that show only a face or the eyes.
   3. SCREEN: look, torch, cover, near target, lid lift, head impulse, face movements; Explore, Step by step and Test me.
   Off switch: localStorage smd_livingface = "0" (every lab then shows what it showed before). Clinical words are drafts until a clinician signs them. */
(function (G) {
  "use strict";
  var D = G.document; if (!D) return;
  if (G.LIVING_EXAM) { G.LIVING_EXAM.hook(); return; }
  var V = "lf1", BASE = G.SMD_LIVING_BASE || "/", BOTH = ["R", "L"], M = null, N = null;
  function T(en, hi) { return { en: en, hi: hi }; }
  function on() { try { return G.localStorage.getItem("smd_livingface") !== "0"; } catch (e) { return true; } }
  function reduced() { try { return G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function lim(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function ease(k) { k = lim(k, 0, 1); return k * k * (3 - 2 * k); }

  /* ================= 1. ENGINE ================= */
  var noGl = null, libs = null, rules = null, S = null, F = null, who = null, coming = null, freeId = 0;
  function gl() { // asked once, before anything big is downloaded
    if (noGl == null) try { var c = D.createElement("canvas").getContext("webgl2"), x; noGl = !c || !(c.getExtension("EXT_color_buffer_float") || c.getExtension("EXT_color_buffer_half_float")); if (c && (x = c.getExtension("WEBGL_lose_context"))) x.loseContext(); } catch (e) { noGl = true; }
    return !noGl;
  }
  function script(src) { return new Promise(function (ok, no) { var s = D.createElement("script"); s.src = src + "?v=" + V; s.onload = ok; s.onerror = function () { s.remove(); no(new Error(src)); }; D.head.appendChild(s); }); }
  function css() { if (D.querySelector("link[data-living]")) return; var l = D.createElement("link"); l.rel = "stylesheet"; l.href = BASE + "living-exam.css?v=" + V; l.setAttribute("data-living", "1"); D.head.appendChild(l); }
  function model() { // the rules; they need no 3D
    css(); if (!rules) rules = (G.OPHTHALMOS_NEURO ? Promise.resolve() : script(BASE + "ophthalmos-neuro.js")).then(function () { return G.LIVING_EXAM_MODEL || script(BASE + "living-exam-model.js"); }).then(function () { M = G.LIVING_EXAM_MODEL; N = M.N; return M; });
    rules.then(null, function () { rules = null; }); return rules;
  }
  function engine() {
    if (!libs) { try { libs = (G.SMD_IMPORT || new Function("u", "return import(u)"))(BASE + "living-face.mjs?v=" + V); } catch (e) { libs = Promise.reject(e); } libs = libs.then(function (m) { F = m; return m; }); libs.then(null, function () { libs = null; }); }
    return libs;
  }
  // The person, ready to draw. The one before is given back first, so a phone never holds two.
  function person(w) {
    G.clearTimeout(freeId); freeId = 0; if (who === w && coming) return coming;
    var me = coming = engine().then(function (m) {
      if (coming !== me) throw new Error("left");
      if (!S) { var small = G.navigator && G.navigator.deviceMemory && G.navigator.deviceMemory <= 3; S = m.createStage({ lite: !!small }); S.lost(function () { drop(); if (cur && cur.fail) cur.fail("lost"); }); }
      if (S.one) { S.one.dispose(); S.faces.length = 0; S.one = null; }
      return m.createFace(S, w);
    }).then(function (f) { if (coming !== me || !S) { f.dispose(); throw new Error("left"); } S.one = f; f.who = w; return f; });
    who = w; me.then(null, function () { if (coming === me) { coming = null; who = null; } }); return me;
  }
  function drop() { G.clearTimeout(freeId); freeId = 0; var s = S; S = null; who = null; coming = null; if (s) try { s.dispose(); } catch (e) {} }
  function free() { cur = null; if (raf) { G.cancelAnimationFrame(raf); raf = 0; } G.clearTimeout(freeId); freeId = G.setTimeout(drop, 500); } // short wait: the next screen may need the same person
  var held = false, cur = null, raf = 0, last = 0; // cur: whoever draws now. {tick(dt, now) returns true while it moves, fail(why)}
  function wake() { if (!raf && cur && !held) { last = 0; raf = G.requestAnimationFrame(loop); } }
  function loop(now) { raf = 0; if (!cur) return; var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now; var more = false; try { more = cur.tick(dt, now); } catch (e) { cur.err = String(e && e.stack || e); if (cur.fail) cur.fail("bad"); return; } if (more && cur && !raf && !held) raf = G.requestAnimationFrame(loop); }
  D.addEventListener("visibilitychange", function () { if (!D.hidden) wake(); });

  /* ================= 2. FIGURE: lab figures that show only a face or the eyes ================= */
  var AS = { man2: "arjun", woman: "meera", man: "raghav" };
  /* o: {who: "man2", views: [{canvas, cam: "face" | "eyes", over(g, w, h, at)}], state(i) the older patient's state for view i, or {direct: {eyes, head}} already in this file's terms, beat, live() true while the lab moves something, ready(), fail(why)}. Gives {redraw, stop}. */
  var kept = null; // the last figure's face, so the next step of a lab moves on from it
  function figure(o) {
    var job = { dirty: true, t: 0 }, f = null, still = reduced(), v0 = o.views.map(function () { return { w: null, e: null }; }), blink = 0, nextB = 2.5, at0 = Date.now();
    var me = { stop: function () { if (cur === job) free(); }, redraw: function () { if (cur === job) { job.dirty = true; wake(); } }, job: job };
    if (kept && kept.who === o.who && at0 - kept.at < 700 && kept.v.length === v0.length) v0 = kept.v;
    job.fail = function (why) { if (cur === job) free(); if (o.fail) o.fail(why); };
    function ease1(m, g, dt) { // m: what this view shows now, moved towards g; true while it moves
      var move = false, k, a = 1 - Math.exp(-dt / 0.09), keys = {}, to, d; if (!m.w || still) { m.w = {}; for (k in g.w) m.w[k] = g.w[k]; m.e = JSON.parse(JSON.stringify(g.eyes)); return false; }
      for (k in m.w) keys[k] = 1; for (k in g.w) keys[k] = 1; for (k in keys) { to = g.w[k] || 0; d = to - (m.w[k] || 0); if (Math.abs(d) > 0.004) { m.w[k] = (m.w[k] || 0) + d * a; move = true; } else m.w[k] = to; }
      BOTH.forEach(function (s0) { ["x", "y", "t", "pupil"].forEach(function (q) { var y = g.eyes[s0][q] || 0, z = y - m.e[s0][q]; if (Math.abs(z) > 0.05) { m.e[s0][q] += z * (1 - Math.exp(-dt / (q === "pupil" ? 0.28 : 0.05))); move = true; } else m.e[s0][q] = y; }); m.e[s0].brow = g.eyes[s0].brow; }); return move;
    }
    job.tick = function (dt) {
      if (!f || !o.views[0].canvas.isConnected) { if (f) free(); return false; }
      var move = false, live = !!(o.live && o.live()), list = []; job.t += dt;
      o.views.forEach(function (v, i) { var x = o.state(i), g = x.direct || M.fromPatient(x), m = v0[i]; if (!g) return; if (x.direct) { m.w = {}; m.e = g.eyes; move = move || live; } else if (ease1(m, g, dt)) move = true; list.push([v, g, m]); }); if (list.length < v0.length) { job.fail("act"); return false; }
      if (!still && !live && job.t > nextB) { blink = (job.t - nextB) / 0.24; if (blink >= 1) { blink = 0; nextB = job.t + 3 + Math.random() * 3; } move = true; }
      if (o.beat && !still) move = true;
      if (move || job.dirty) { job.dirty = false; f.moving = move && list.length === 1;
        list.forEach(function (z) { var v = z[0], g = z[1], m = z[2], out = { w: {}, eyes: {}, slack: g.slack, head: g.head }, bl = blink ? Math.sin(Math.min(1, blink) * Math.PI) : 0, k; for (k in m.w) out.w[k] = m.w[k];
          BOTH.forEach(function (s0) { var q = m.e[s0], j = o.beat && !still ? M.jerk(job.t, 2.1) * 5 * o.beat[s0] : 0; out.w["eyeBlink_" + s0] = Math.max(out.w["eyeBlink_" + s0] || 0, bl); out.eyes[s0] = { x: q.x + j, y: q.y, lx: q.lx == null ? q.x : q.lx, ly: q.ly == null ? q.y : q.ly, t: q.t, pupil: q.pupil, brow: q.brow }; });
          f.set(out); var c = v.canvas, W = c.clientWidth || 1, H1 = c.clientHeight || 1, cam = S.draw(f, c, F.aim(v.cam === "eyes" ? EYE : FACE, W / H1));
          if (v.over && cam) { var g2 = c.getContext("2d"), r = c.width / W; g2.save(); g2.scale(r, r); v.over(g2, W, H1, function (s0) { var p = f.eyes[s0].m.getWorldPosition(new F.THREE.Vector3()).project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H1]; }); g2.restore(); } });
        if (!move && f.dirty) job.dirty = true; }
      kept = { who: o.who, v: v0, at: Date.now() };
      if (!move && !still) { G.clearTimeout(job.id); job.id = G.setTimeout(function () { if (cur === job) { job.t = Math.max(job.t, nextB); wake(); } }, Math.max(40, (nextB - job.t) * 1000)); }
      return move || job.dirty || live;
    };
    cur = job; if (raf) { G.cancelAnimationFrame(raf); raf = 0; } G.clearTimeout(freeId); freeId = 0;
    model().then(function () { return person(AS[o.who] || "arjun"); }).then(function (p) { if (cur !== job) return; f = p; f.muscles(false); S.studio(1, 1); S.U.uTorch.value.set(0, 0, 0, 0); if (o.ready) o.ready(); wake(); }).then(null, function () { if (cur === job) job.fail("bad"); });
    return me;
  }
  var FACE = { at: [0, 1.2, 4], w: 20.5, h: 25.5, d: 95 }, EYE = { at: [0, 3.9, 9], w: 13.4, h: 5.6, d: 62 };

  /* ================= 3. SCREEN ================= */
  var STR = {
    title: T("The living patient", "जीवंत मरीज़"), line: T("Examine a lifelike person: pupils, lids, eye movements and face", "एक सजीव मरीज़ की जाँच करें: पुतलियाँ, पलकें, आँखों की गति और चेहरा"), lineP: T("Examine a lifelike person: nystagmus, head impulse and facial weakness", "एक सजीव मरीज़ की जाँच करें: निस्टैगमस, हेड इम्पल्स और चेहरे की कमज़ोरी"), sub: T("Lids, pupils, movements, cover test", "पलकें, पुतलियाँ, गति, कवर टेस्ट"),
    explore: T("Explore", "देखें"), guide: T("Step by step", "क्रम से"), test: T("Test me", "मेरी जाँच"), mode: T("Mode", "मोड"), views: T("View", "दृश्य"), vface: T("Whole face", "पूरा चेहरा"), veyes: T("Eyes", "आँखें"), vmus: T("Eye muscles", "आँख की पेशियाँ"), swap: T("Another person", "दूसरा व्यक्ति"),
    pr: T("Patient's right", "मरीज़ का दायाँ"), pl: T("Patient's left", "मरीज़ का बायाँ"), tools: T("Tools", "उपकरण"), look: T("Target", "लक्ष्य"), torch: T("Torch", "टॉर्च"), cover: T("Cover", "ढकें"), near: T("Near", "पास"), lift: T("Lift lids", "पलक उठाएँ"), impulse: T("Head turn", "सिर घुमाएँ"), dark: T("Dark", "अंधेरा"), turn: T("Turn", "घुमाएँ"),
    ask: T("Ask the patient to", "मरीज़ से कहें"), rest: T("Rest", "आराम"), brows: T("Raise brows", "भौंहें उठाएँ"), shut: T("Shut eyes", "आँखें बंद"), teeth: T("Show teeth", "दाँत दिखाएँ"), puff: T("Puff cheeks", "गाल फुलाएँ"), ah: T("Open mouth", "मुँह खोलें"),
    sign: T("Sign", "संकेत"), choose: T("Choose a sign", "संकेत चुनें"), side: T("Side", "ओर"), right: T("Right", "दायाँ"), left: T("Left", "बायाँ"), sev: T("Weakness", "कमज़ोरी"), see: T("What you see", "क्या दिखता है"), where: T("Where the lesion is", "घाव कहाँ है"), keep: T("Remember", "याद रखें"), ref: T("Reference", "संदर्भ"), all: T("Every test on this patient", "इस मरीज़ की हर जाँच"),
    do_: T("Do", "करें"), saw: T("This patient", "यह मरीज़"), next: T("Next", "आगे"), prev: T("Previous", "पीछे"), again: T("Play again", "फिर दिखाएँ"), finish: T("Finish", "समाप्त"), stepOf: T("Step {a} of {b}", "चरण {a} / {b}"),
    q: T("Examine the patient. What is the sign?", "मरीज़ की जाँच करें। संकेत क्या है?"), ok: T("Right", "सही"), no: T("Not right. This is {x}.", "सही नहीं। यह है: {x}।"), nextp: T("Next patient", "अगला मरीज़"), score: T("{a} of {b} right", "{b} में से {a} सही"), show: T("Show me the signs", "संकेत दिखाएँ"),
    wait: T("Loading the patient", "मरीज़ लोड हो रहा है"), bad: T("The 3D patient did not load. The steps and words below still work.", "3D मरीज़ लोड नहीं हुआ। नीचे के चरण और शब्द फिर भी काम करते हैं।"), none: T("This phone cannot show the 3D patient. The steps and words below still work.", "यह फ़ोन 3D मरीज़ नहीं दिखा सकता। नीचे के चरण और शब्द फिर भी काम करते हैं।"), retry: T("Try again", "फिर कोशिश करें"), draft: T("Draft, not yet reviewed by a clinician", "मसौदा, चिकित्सक की समीक्षा बाकी"),
    pup: T("Pupils", "पुतलियाँ"), weakM: T("Weak: {x}", "कमज़ोर: {x}"), strongM: T("Every muscle pulls normally", "हर पेशी सामान्य है"), drag: T("Drag on the face to move the target", "लक्ष्य घुमाने के लिए चेहरे पर उँगली चलाएँ"), dragT: T("Move the torch from eye to eye", "टॉर्च को एक आँख से दूसरी पर ले जाएँ"), dragC: T("Tap an eye to cover it", "ढकने के लिए आँख को छुएँ"), dragV: T("Drag to turn the head, pinch to come closer", "घुमाने के लिए उँगली चलाएँ, पास आने के लिए दो उँगलियाँ"), toR: T("Turned to the patient's right", "मरीज़ के दाएँ घुमाया"), toL: T("Turned to the patient's left", "मरीज़ के बाएँ घुमाया"), liftN: T("The examiner holds the lids up", "परीक्षक पलकें उठाए हुए है"), back: T("Back", "वापस"), close: T("Close", "बंद करें")
  };
  var MUS = { LR: T("lateral rectus", "लेटरल रेक्टस"), MR: T("medial rectus", "मीडियल रेक्टस"), SR: T("superior rectus", "सुपीरियर रेक्टस"), IR: T("inferior rectus", "इन्फ़ीरियर रेक्टस"), SO: T("superior oblique", "सुपीरियर ऑब्लीक"), IO: T("inferior oblique", "इन्फ़ीरियर ऑब्लीक") };
  function svg(d) { return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; }
  var ICO = {
    look: svg('<circle cx="12" cy="8" r="4.2"/><path d="M12 12.2V21"/>'), torch: svg('<path d="M8.5 9.5h7l-1.2 3.4v6.6a1.5 1.5 0 0 1-1.5 1.5h-1.6a1.5 1.5 0 0 1-1.5-1.5v-6.6z"/><path d="M12 2.5v3M7 4l1.4 2.4M17 4l-1.4 2.4"/>'), cover: svg('<circle cx="12" cy="8.6" r="6"/><path d="M12 14.6V21.5"/><path d="M8.6 5.4l6.6 6.6M7 8.2l5 5" opacity=".6"/>'), near: svg('<path d="M3 5.5l6.5 5M21 5.5l-6.5 5"/><circle cx="12" cy="13" r="2"/><path d="M12 15v6"/>'),
    lift: svg('<path d="M4 15.5c2.2-3.4 5-5 8-5s5.8 1.6 8 5"/><circle cx="12" cy="16" r="2.3"/><path d="M12 7.5v-5M9.8 4.7L12 2.5l2.2 2.2"/>'), impulse: svg('<circle cx="12" cy="13" r="5"/><path d="M4 9.5A9 9 0 0 1 20 9.5M20 5.5v4h-4M4 5.5v4h4"/>'), dark: svg('<path d="M20 14.2A8 8 0 1 1 9.8 4a6.4 6.4 0 0 0 10.2 10.2z"/>'), turn: svg('<ellipse cx="12" cy="12" rx="9" ry="3.6"/><path d="M12 3v18" opacity=".5"/><path d="M15.5 13.2l2.5 1.5-1.5 2.5"/>'),
    vface: svg('<path d="M6 9.5C6 5.5 8.5 3 12 3s6 2.5 6 6.5c0 5.5-2.7 11.5-6 11.5S6 15 6 9.5z"/><path d="M9.2 10.5h.01M14.8 10.5h.01M10 16c1.2.8 2.8.8 4 0"/>'), veyes: svg('<path d="M2 12c1.3-2.2 2.8-3.2 4.7-3.2S10 9.8 11 12c-1 2.2-2.5 3.2-4.3 3.2S3.3 14.2 2 12zM13 12c1-2.2 2.5-3.2 4.3-3.2S20.7 9.8 22 12c-1.3 2.2-2.9 3.2-4.7 3.2S14 14.2 13 12z"/><path d="M6.7 12h.01M17.3 12h.01" stroke-width="3"/>'), vmus: svg('<circle cx="12" cy="13.5" r="4.2"/><path d="M12 9.3V3M12 17.7V22M7.8 13.5H2.5M16.2 13.5h5.3M9 10.5L5 5.5M15 10.5l4-5"/>'),
    swap: svg('<circle cx="9" cy="8.5" r="3.3"/><path d="M3 19.5c.4-3.5 2.7-5.5 6-5.5s5.6 2 6 5.5"/><path d="M15.5 5.6a3.3 3.3 0 0 1 0 5.8M17.5 14.6c2 .8 3.2 2.5 3.5 4.9"/>'), chev: svg('<path d="M9 5l7 7-7 7"/>'), play: svg('<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5"/>')
  };
  var TOOLS = { n: ["look", "torch", "cover", "near", "lift", "dark", "impulse", "turn"], o: ["look", "torch", "cover", "near", "lift", "dark", "turn"], p: ["look", "impulse", "torch", "cover", "dark", "turn"] };
  var ACTS = ["rest", "brows", "shut", "teeth", "puff", "ah"], PEOPLE = ["arjun", "meera", "raghav"];
  var U = null, H = null; // U: this visit. H: the host (Neûron, Otós or Ophthalmós)
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  function lang() { try { return H && H.I.lang && H.I.lang() === "hi" ? "hi" : "en"; } catch (e) { return "en"; } }
  function tx(x) { return x ? x[lang()] || x.en : ""; }
  function s(k, v) { return tx(STR[k]).replace(/\{(\w)\}/g, function (m, x) { return v && v[x] != null ? v[x] : m; }); }
  function h(k, v) { return esc(s(k, v)); }
  function $(q) { return U && U.el ? U.el.querySelector(q) : null; }

  function hosts() { return [G.NEURON && G.NEURON._labs && { k: "n", host: G.NEURON }, G.OTOS && G.OTOS._labs && { k: "p", host: G.OTOS }, G.OPHTHALMOS && G.OPHTHALMOS._sims && G.OPHTHALMOS._internal && { k: "o", host: G.OPHTHALMOS }].filter(Boolean); }
  var THUMB = '<img class="le-thumb" src="' + BASE + 'living-face/poster-arjun.webp?v=' + V + '" alt="" loading="lazy" decoding="async">';
  function count(k) { return { n: 23, o: 19, p: 9 }[k]; } // signs of each module without the healthy one; checked by the tests
  function hook() { // puts the lab where the module lists its labs; safe to call again
    if (!on()) return; css();
    hosts().forEach(function (x) {
      if (x.host._living) return; x.host._living = true; function go() { open(x.k); }
      if (x.k === "o") { x.host._sims.unshift({ id: "living", title: STR.title.en, sub: STR.sub.en, icon: "eye", open: go, line: function () { return count("o") + " signs, step by step and as a quiz"; } }); return; }
      x.host._labs.add({ id: "living", title: STR.title, line: x.k === "p" ? STR.lineP : STR.line, count: count(x.k), open: go, thumb: THUMB });
      var l = x.host._labs.list, i = l.length - 1; if (i > 0 && l[i].id === "living") l.unshift(l.pop());
    });
  }

  function open(k) {
    hosts().forEach(function (x) { if (x.k === k) H = { k: k, host: x.host, I: x.host._internal, st: x.host._st, L: x.host._labs || null }; });
    var I = H.I, st = H.st; I.leave(); st.view = "living"; st.again = function () { var m = U && U.mode, id = U && U.sign; open(k); if (U && m === "explore" && id) U.want = id; }; if (H.L) st.onBack = function () { H.L.toLabs("living"); return true; };
    U = { k: k, el: null, mode: "explore", sign: "normal", side: "L", sev: "full", who: "arjun", tool: "look", cam: "face", turn: 0, tilt: 0, zoom: 1, pan: [0, 0], dirty: true, t: 0, ready: false, right: 0, seen: 0, ptr: {}, q: 2 };
    fresh(); css();
    I.paint(I.top(k === "o" ? "Back to clinics" : H.L.s("backLabs"), h("title"), k === "o" ? "Ophthalmology" : esc(H.L.s("sub")), I.langBtn ? I.langBtn() : "") + '<div class="le" data-state="wait">' + shell() + "</div>");
    var root = D.querySelectorAll(".le"); U.el = root[root.length - 1]; st.onLeave = leave; wire(); fit();
    var my = U; model().then(function () { if (U !== my) return; setSign(U.want || first(), U.side, U.sev); panel(); tools(); if (!gl()) return state("none"); load(); }, function () { if (U === my) { state("bad"); } });
  }
  function first() { return U.k === "p" ? "vest" : U.k === "o" ? "eso" : "cn3"; } // opens on a patient with something to find
  function leave() { if (U) { if (U.ro) U.ro.disconnect(); U = null; } free(); }
  function load() {
    var my = U, w = U.who; state("wait"); cur = job(); G.clearTimeout(freeId); freeId = 0;
    person(w).then(function (f) { if (U !== my || U.who !== w) return; U.f = f; f.muscles(false); U.ready = true; U.w = null; U.dirty = true; state("live"); wake(); }).then(null, function (e) { if (U === my && U.who === w && String(e && e.message) !== "left") { U.err = String(e && e.message || e); state("bad"); } });
  }
  function state(x) { if (!U || !U.el) return; U.el.setAttribute("data-state", x); var n = $(".le-note"); n.innerHTML = x === "live" ? "" : x === "wait" ? '<span class="le-spin" aria-hidden="true"></span><span>' + h("wait") + "</span>" : "<span>" + h(x === "none" ? "none" : "bad") + "</span>" + (x === "bad" ? '<button type="button" class="le-btn" data-le="retry">' + h("retry") + "</button>" : ""); }

  function shell() {
    return '<div class="le-stage"><img class="le-post" src="' + BASE + 'living-face/poster-' + U.who + ".webp?v=" + V + '" alt=""><canvas class="le-cv" role="img" aria-label="' + h("title") + '"></canvas><canvas class="le-ov" aria-hidden="true"></canvas>' +
      '<span class="le-rl r">' + h("pr") + '</span><span class="le-rl l">' + h("pl") + "</span>" +
      '<div class="le-cams" role="group" aria-label="' + h("views") + '">' + ["face", "eyes", "mus"].map(function (c) { return '<button type="button" data-le="cam" data-v="' + c + '" aria-pressed="' + (U.cam === c) + '" aria-label="' + h("v" + c) + '" title="' + h("v" + c) + '">' + ICO["v" + c] + "</button>"; }).join("") + '<button type="button" data-le="swap" aria-label="' + h("swap") + '" title="' + h("swap") + '">' + ICO.swap + "</button></div>" +
      '<p class="le-read" role="status" aria-live="polite"></p><div class="le-note"></div></div>' +
      '<div class="le-side"><div class="le-tools" role="group" aria-label="' + h("tools") + '"></div><div class="le-panel"></div></div>';
  }
  function tools() {
    var el = $(".le-tools"); if (!el) return; el.innerHTML = TOOLS[U.k].map(function (t) { var a = t === "near" || t === "lift" || t === "dark" ? isOn(t) : t !== "impulse" && U.tool === t; return '<button type="button" class="le-tool" data-le="tool" data-v="' + t + '"' + (t === "impulse" ? "" : ' aria-pressed="' + !!a + '"') + ">" + ICO[t] + "<span>" + h(t) + "</span></button>"; }).join("");
  }
  function isOn(t) { return t === "near" ? U.ex.near : t === "lift" ? U.ex.lift : U.ex.room === "dark"; }
  function seg(act, items, now, label) { return '<div class="le-seg" role="group" aria-label="' + esc(label) + '">' + items.map(function (x) { return '<button type="button" data-le="' + act + '" data-v="' + x[0] + '" aria-pressed="' + (x[0] === now) + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>"; }
  function refs(w) { return w.refs.length ? '<details class="le-ref"><summary>' + h("ref") + "</summary><ul>" + w.refs.map(function (r) { return '<li><a href="https://doi.org/' + r[1] + '" target="_blank" rel="noopener noreferrer">' + esc(r[0]) + "</a></li>"; }).join("") + "</ul></details>" : ""; }
  function acts() { return '<div class="le-lab">' + h("ask") + '</div><div class="le-chips">' + ACTS.map(function (a) { return '<button type="button" class="le-chip" data-le="act" data-v="' + a + '" aria-pressed="' + (U.ex.act === a) + '">' + h(a) + "</button>"; }).join("") + "</div>"; }
  function words(w) { return '<h3>' + h("see") + "</h3><p>" + esc(tx(w.look)) + "</p><h3>" + h("where") + "</h3><p>" + esc(tx(w.site)) + "</p><h3>" + h("keep") + "</h3><p>" + esc(tx(w.pearl)) + "</p>"; }
  function draft() { return '<p class="le-draft">' + h("draft") + "</p>"; }

  function panel(focus) {
    var el = $(".le-panel"), x = ""; if (!el || !M) return; var w = M.words(U.sign, U.side), sgn = M.BY[U.sign];
    x = seg("mode", [["explore", s("explore")], ["guide", s("guide")], ["test", s("test")]], U.mode, s("mode"));
    if (U.pick) {
      x += '<div class="le-pick"><button type="button" class="le-row on" data-le="pick" aria-expanded="true"><b>' + h("choose") + "</b>" + ICO.chev + "</button>" + M.GROUPS.map(function (g) { var l = M.list(U.k).filter(function (q) { return q.g === g[0]; }); return l.length ? "<h3>" + esc(tx(g[1])) + "</h3><ul>" + l.map(function (q) { return '<li><button type="button" data-le="sign" data-v="' + q.id + '" aria-pressed="' + (q.id === U.sign) + '">' + esc(bare(q.id)) + "</button></li>"; }).join("") + "</ul>" : ""; }).join("") + "</div>";
    } else if (U.mode === "test") x += quiz();
    else {
      if (U.mode === "guide") x += guide();
      x += '<button type="button" class="le-row" data-le="pick" aria-expanded="false"><span><small>' + h("sign") + "</small><b>" + esc(tx(M.name(U.sign, U.side))) + "</b></span>" + ICO.chev + "</button>";
      if (!M.bilateral(U.sign) || sgn.sev) x += '<div class="le-two">' + (M.bilateral(U.sign) ? "" : seg("side", [["R", s("right")], ["L", s("left")]], U.side, s("side"))) + (sgn.sev ? seg("sev", M.SEV.map(function (q) { return [q[0], tx(q[1])]; }), U.sev, s("sev")) : "") + "</div>";
      if (U.mode === "guide") { if (U.step + 1 === U.steps.length) x += words(w) + refs(w); x += draft(); } else x += (U.k === "o" ? "" : acts()) + words(w) + '<details class="le-all"><summary>' + h("all") + "</summary><dl>" + M.steps(U.pt, U.k).map(function (q) { return "<dt>" + esc(tx(q.t)) + "</dt><dd>" + esc(tx(q.see)) + "</dd>"; }).join("") + "</dl></details>" + refs(w) + draft();
    }
    el.innerHTML = x; if (focus) { var f = el.querySelector(focus); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} }
  }
  function bare(id) { var n = tx(M.name(id, "L")); if (M.bilateral(id)) return n; if (lang() === "hi") return n.replace(/^(बायाँ|बाईं|बायीं)\s*/, ""); n = n.replace(/^Left /, "").replace(/, left .*$/, ""); return n.charAt(0).toUpperCase() + n.slice(1); }

  /* ---------- step by step ---------- */
  function guide() {
    var l = U.steps, q = l[U.step]; if (!q) return "";
    return '<div class="le-step"><div class="le-dots" aria-hidden="true">' + l.map(function (z, i) { return '<i class="' + (i < U.step ? "done" : i === U.step ? "now" : "") + '"></i>'; }).join("") + '</div><small>' + h("stepOf", { a: U.step + 1, b: l.length }) + '</small><h2 tabindex="-1">' + esc(tx(q.t)) + "</h2><p>" + esc(tx(q["do"])) + '</p><h3>' + h("saw") + "</h3><p class=\"le-saw\">" + esc(tx(q.see)) + '</p><div class="le-nav"><button type="button" class="le-btn" data-le="prev"' + (U.step ? "" : " disabled") + ">" + h("prev") + '</button><button type="button" class="le-btn ic" data-le="replay" aria-label="' + h("again") + '" title="' + h("again") + '">' + ICO.play + '</button><button type="button" class="le-btn pri" data-le="next">' + h(U.step + 1 < l.length ? "next" : "finish") + "</button></div></div>";
  }
  function goStep(i) { U.step = i; play(U.steps[i].id); panel(".le-step h2"); }
  var SHOW = { look: "face", room: "eyes", swing: "eyes", near: "eyes", H: "eyes", cover: "eyes", up: "eyes", impulse: "face", brows: "face", shut: "face", teeth: "face" };
  function play(id) { // one test, done for the learner
    fresh(true); view(SHOW[id] === "face" ? "face" : "eyes"); U.tool = id === "swing" ? "torch" : id === "cover" ? "cover" : "look"; U.auto = { id: id, t: 0 }; if (id === "brows" || id === "shut" || id === "teeth") U.auto.act = id; tools(); wake();
  }
  var HPATH = [[0, 0, 0], [0.9, 0, 0], [2, 30, 0], [3, 30, 0], [4, 30, 24], [4.7, 30, 24], [6, 30, -24], [6.7, 30, -24], [7.5, 30, 0], [9.6, -30, 0], [10.6, -30, 0], [11.6, -30, 24], [12.3, -30, 24], [13.6, -30, -24], [14.3, -30, -24], [15.1, -30, 0], [16.4, 0, 0], [17.6, 0, 0]];
  function run(dt) { // moves the examination for the learner; U.point is where the tool is, in gaze degrees or on an eye
    var a = U.auto, e = U.ex, t = a.t += dt, i, k; if (a.act) { k = t % 4.6; act(k > 0.7 && k < 3.7 ? a.act : "rest"); return; }
    if (a.id === "look") { if (M.lids(U.pt, {})[U.pt.side] > 0.85) { e.lift = t > 2 && t < 5.5 ? U.pt.side : null; if (U.liftWas !== e.lift) { U.liftWas = e.lift; tools(); } } }
    else if (a.id === "room") { k = t % 7 > 3.5 ? "dark" : "light"; if (e.room !== k) { e.room = k; tools(); } }
    else if (a.id === "swing") { if (e.room !== "dark") { e.room = "dark"; tools(); } k = t % 6.4; e.light = k < 0.5 ? null : k < 3.2 ? "R" : k < 3.6 ? null : "L"; U.on = { a: "R", b: "L", k: k < 3.2 ? 0 : k < 3.6 ? ease((k - 3.2) / 0.4) : k < 6.1 ? 1 : 1 - ease((k - 6.1) / 0.3 ) }; if (k < 0.5 && t < 1) e.light = null; else if (k < 0.5) e.light = "R"; }
    else if (a.id === "near") { k = t % 5; U.nearK = k < 1 ? 0 : k < 2.2 ? ease((k - 1) / 1.2) : k < 4.2 ? 1 : 1 - ease((k - 4.2) / 0.6); e.near = U.nearK > 0.6; }
    else if (a.id === "H") { t = t % 17.6; for (i = 1; i < HPATH.length && HPATH[i][0] < t; i++); k = (t - HPATH[i - 1][0]) / (HPATH[i][0] - HPATH[i - 1][0]); k = ease(k); e.h = HPATH[i - 1][1] + (HPATH[i][1] - HPATH[i - 1][1]) * k; e.v = HPATH[i - 1][2] + (HPATH[i][2] - HPATH[i - 1][2]) * k; }
    else if (a.id === "cover") { k = t % 8; e.cover = k < 1.2 ? null : k < 3.4 ? "R" : k < 5 ? null : k < 7.2 ? "L" : null; }
    else if (a.id === "up") { k = t % 20; e.v = k < 1 ? 0 : k < 15 ? 22 * ease((k - 1) / 0.8) : 22 * (1 - ease((k - 15) / 0.6)); e.h = 0; }
    else if (a.id === "impulse") { k = t % 6; i = k < 3 ? "R" : "L"; k = k % 3 - 0.7; e.impulse = k < 0 || k > 2.1 ? null : { dir: i, t: k }; }
  }

  /* ---------- test me ---------- */
  function newCase() {
    var pool = M.list(U.k), ids = pool.map(function (x) { return x.id; }), id; do { id = ids[Math.floor(Math.random() * ids.length)]; } while (ids.length > 1 && (id === U.lastCase || (id === "normal" && Math.random() < 0.5)));
    U.lastCase = id; var sd = Math.random() < 0.5 ? "R" : "L", sv = M.BY[id].sev ? (id === "umn" ? "mod" : "full") : null; U.quiz = { id: id, side: sd, ch: M.choices(id, sd, U.k), got: null }; setSign(id, sd, sv || "full"); fresh(); U.tool = "look"; view("face"); var w = PEOPLE[Math.floor(Math.random() * 3)]; if (w !== U.who) { U.who = w; if (gl()) load(); }
  }
  function quiz() {
    var q = U.quiz, done = q.got != null, r = done && right(q.ch[q.got]);
    return (done ? '<p class="le-res ' + (r ? "ok" : "no") + '" role="status" tabindex="-1">' + (r ? h("ok") : h("no", { x: tx(M.name(q.id, q.side)) })) + "</p>" : '<p class="le-q">' + h("q") + "</p>") + (U.k === "o" || done ? "" : acts()) + '<ul class="le-ans">' + q.ch.map(function (c, i) { return '<li><button type="button" data-le="ans" data-v="' + i + '"' + (done ? " disabled" : "") + ' class="' + (done ? right(c) ? "ok" : i === q.got ? "no" : "" : "") + '">' + esc(tx(M.name(c.id, c.side))) + "</button></li>"; }).join("") + "</ul>" +
      (done ? '<button type="button" class="le-btn pri wide" data-le="newcase">' + h("nextp") + "</button>" + words(M.words(q.id, q.side)) + '<details class="le-all"><summary>' + h("all") + "</summary><dl>" + M.steps(U.pt, U.k).map(function (z) { return "<dt>" + esc(tx(z.t)) + "</dt><dd>" + esc(tx(z.see)) + "</dd>"; }).join("") + "</dl></details>" + refs(M.words(q.id, q.side)) : "") + (U.seen ? '<p class="le-score">' + h("score", { a: U.right, b: U.seen }) + "</p>" : "") + draft();
  }
  function right(c) { return c.id === U.quiz.id && (c.side === U.quiz.side || M.bilateral(c.id)); }
  function answer(i) { var q = U.quiz; if (q.got != null) return; q.got = i; U.seen++; var ok = right(q.ch[i]); if (ok) U.right++; if (H.L && q.id !== "normal") try { H.L.record("living", q.id, ok); } catch (e) {} else if (H.I.haptic) try { H.I.haptic(ok ? "success" : "warning"); } catch (e2) {} panel(".le-res"); }

  /* ---------- what the examiner does ---------- */
  function fresh(keepT) { U.ex = { h: 0, v: 0, cover: null, near: false, light: null, room: "light", lift: null, act: "rest", t: keepT && U.ex ? U.ex.t : 0, up: 0, impulse: null }; U.auto = null; U.p = null; U.on = null; U.nearK = 0; U.dirty = true; }
  function setSign(id, side, sev) { U.sign = id; U.side = side; U.sev = sev; U.pt = M.patient(id, side, M.BY[id].sev ? sev : null); U.steps = M.steps(U.pt, U.k); U.step = 0; U.cur = null; U.dirty = true; }
  function act(a) { if (U.ex.act === a) return; U.ex.act = a; U.dirty = true; Array.prototype.forEach.call(U.el.querySelectorAll('[data-le="act"]'), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === a)); }); wake(); }
  function view(c) { if (U.cam === c) return; U.cam = c; U.turn = U.tilt = 0; U.zoom = 1; U.pan = [0, 0]; U.dirty = true; Array.prototype.forEach.call(U.el.querySelectorAll('[data-le="cam"]'), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === c)); }); wake(); }
  var DO = {
    retry: function () { model().then(function () { if (!U) return; if (!U.pt) { setSign(first(), U.side, U.sev); panel(); tools(); } load(); }); }, cam: view, swap: function () { U.who = PEOPLE[(PEOPLE.indexOf(U.who) + 1) % 3]; U.el.querySelector(".le-post").src = BASE + "living-face/poster-" + U.who + ".webp?v=" + V; if (gl()) load(); },
    mode: function (v) { U.mode = v; U.pick = false; fresh(); if (v === "test") newCase(); if (v === "guide") { U.step = 0; play(U.steps[0].id); } if (v === "explore") U.tool = "look"; tools(); panel('[data-le="mode"][data-v="' + v + '"]'); wake(); },
    pick: function () { U.pick = !U.pick; panel('[data-le="pick"]'); }, sign: function (v) { U.pick = false; setSign(v, U.side, v === "umn" ? "mod" : U.sev); fresh(); if (U.mode === "guide") play(U.steps[0].id); panel('[data-le="pick"]'); wake(); }, side: function (v) { setSign(U.sign, v, U.sev); if (U.mode === "guide") play(U.steps[0].id); panel('[data-le="side"][data-v="' + v + '"]'); wake(); }, sev: function (v) { setSign(U.sign, U.side, v); if (U.mode === "guide") play(U.steps[0].id); panel('[data-le="sev"][data-v="' + v + '"]'); wake(); },
    act: function (v) { U.auto = null; act(v); }, next: function () { if (U.step + 1 < U.steps.length) goStep(U.step + 1); else DO.mode("explore"); }, prev: function () { if (U.step) goStep(U.step - 1); }, replay: function () { play(U.steps[U.step].id); }, ans: function (v) { answer(+v); }, newcase: function () { newCase(); tools(); panel(".le-q"); wake(); },
    tool: function (v) {
      var e = U.ex; if (U.auto) { U.auto = null; e.impulse = null; e.cover = null; e.light = null; U.on = null; }
      if (v === "near") { e.near = !e.near; U.nearK = e.near ? 1 : 0; e.h = e.v = 0; U.p = null; } else if (v === "lift") e.lift = e.lift ? null : "B"; else if (v === "dark") e.room = e.room === "dark" ? "light" : "dark";
      else if (v === "impulse") { U.impDir = U.impDir === "R" ? "L" : "R"; if (U.cam === "mus") view("face"); e.h = e.v = 0; e.impulse = { dir: U.impDir, t: 0 }; }
      else { U.tool = v; e.cover = null; e.light = null; U.p = null; U.on = null; if (v !== "turn" && v !== "look") { e.h = e.v = 0; } if (v === "torch" && !U.torched) { U.torched = 1; e.room = "dark"; } if ((v === "torch" || v === "cover") && U.cam === "mus") view("eyes"); }
      U.dirty = true; tools(); wake();
    }
  };

  /* ---------- fingers ---------- */
  function wire() {
    var el = U.el, ov = $(".le-ov"), my = U;
    el.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-le]"); if (!b || U !== my || b.disabled) return; var f = DO[b.getAttribute("data-le")]; if (f && (M || b.getAttribute("data-le") === "retry")) f(b.getAttribute("data-v")); });
    ov.addEventListener("pointerdown", function (e) { if (U !== my || !U.pt) return; try { ov.setPointerCapture(e.pointerId); } catch (x) {} U.ptr[e.pointerId] = [e.clientX, e.clientY]; U.pin = null; touch(e, true); e.preventDefault(); });
    ov.addEventListener("pointermove", function (e) { if (U !== my || !U.pt) return; var q = U.ptr[e.pointerId]; if (!q && !(e.pointerType === "mouse" && (U.tool === "look" || U.tool === "torch") && !U.auto)) return; touch(e, false); if (q) U.ptr[e.pointerId] = [e.clientX, e.clientY]; });
    ["pointerup", "pointercancel"].forEach(function (n) { ov.addEventListener(n, function (e) { if (U !== my) return; delete U.ptr[e.pointerId]; U.pin = null; }); });
    ov.addEventListener("wheel", function (e) { if (U !== my) return; U.zoom = lim(U.zoom * Math.exp(-e.deltaY / 500), 1, 3); U.dirty = true; wake(); e.preventDefault(); }, { passive: false });
    if (G.ResizeObserver) { U.ro = new G.ResizeObserver(function () { if (U === my) { fit(); wake(); } }); U.ro.observe($(".le-stage")); }
    el.addEventListener("keydown", function (e) { if (U !== my || !U.pt || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return; var k = { ArrowLeft: [6, 0], ArrowRight: [-6, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]; if (!k || e.target.closest(".le-panel")) return; U.auto = null; U.ex.h = lim(U.ex.h + k[0], -36, 36); U.ex.v = lim(U.ex.v + k[1], -28, 28); U.dirty = true; wake(); e.preventDefault(); e.stopPropagation(); });
  }
  function fit() { var o = $(".le-ov"), r = Math.min(3, G.devicePixelRatio || 1); if (!o) return; U.W = o.clientWidth; U.H = o.clientHeight; o.width = Math.round(U.W * r); o.height = Math.round(U.H * r); U.r = r; U.dirty = true; }
  function touch(e, down) {
    var b = $(".le-ov").getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, ids = Object.keys(U.ptr), was = U.ptr[e.pointerId], a, c, d;
    if (ids.length === 2 && was) { a = U.ptr[ids[0] === String(e.pointerId) ? ids[1] : ids[0]]; d = Math.hypot(e.clientX - a[0], e.clientY - a[1]); if (U.pin) { U.zoom = lim(U.zoom * d / U.pin, 1, 3.5); c = U.cm || 20; U.pan = [lim(U.pan[0] - (e.clientX - was[0]) / c / 2, -7, 7), lim(U.pan[1] + (e.clientY - was[1]) / c / 2, -9, 9)]; if (U.zoom < 1.05) U.pan = [0, 0]; } U.pin = d; U.dirty = true; return wake(); }
    if (U.auto && U.tool !== "turn") { U.auto = null; U.ex.impulse = null; U.on = null; U.ex.act = "rest"; }
    if (U.tool === "turn" || U.cam === "mus" && U.tool !== "look") { if (!down && was) { U.turn = lim(U.turn - (e.clientX - was[0]) / b.width * 2.4, -1.25, 1.25); U.tilt = lim(U.tilt + (e.clientY - was[1]) / b.height * 1.3, -0.45, 0.55); } }
    else if (U.tool === "look") { U.ex.near = false; U.nearK = 0; U.ex.h = lim(-(x / b.width - 0.5) * 2 * 40, -36, 36); U.ex.v = lim(-(y / b.height - (U.eyeY || 0.42)) * 2 * 34, -28, 28); U.p = [x, y]; }
    else { U.p = [x, y]; c = nearest(x, y); if (U.tool === "torch") U.ex.light = c && c.d < c.cm * 2.9 ? c.s : null; else U.ex.cover = down && c && U.ex.cover === c.s ? null : c && c.d < c.cm * 3.2 ? c.s : null; }
    U.dirty = true; wake();
  }
  function nearest(x, y) { var o = null; if (!U.scr) return null; BOTH.forEach(function (q) { var p = U.scr[q], d = Math.hypot(p[0] - x, p[1] - y); if (!o || d < o.d) o = { s: q, d: d, cm: U.cm }; }); return o; }

  /* ---------- every frame ---------- */
  function job() { return { tick: tick, fail: function (w) { if (U) { U.ready = false; U.err = w; state("bad"); } } }; }
  function near(a, b, dt, tau) { return a + (b - a) * (1 - Math.exp(-dt / tau)); }
  function tick(dt) {
    var e = U.ex, pt = U.pt, k, f = U.f, still = reduced(); if (!U.ready || !f || !pt) return false; if (!U.el.isConnected) { leave(); return false; } k = $(".le-ov"); if (k.clientWidth !== U.W || k.clientHeight !== U.H) fit(); // the style can arrive after the first look
    U.t += dt; if (U.auto) run(dt); else if (e.impulse) { e.impulse.t += dt; if (e.impulse.t > 2.2) e.impulse = null; }
    e.t += dt; e.up = e.v > 11 ? (e.up || 0) + dt : Math.max(0, (e.up || 0) - dt * 2.5);
    var to = M.aim(pt, e), pu = M.pupils(pt, e), c = U.cur, move = false;
    if (!c) c = U.cur = { R: { x: to.R.x, y: to.R.y, t: to.R.t }, L: { x: to.L.x, y: to.L.y, t: to.L.t }, pupil: { R: pu.R, L: pu.L } };
    BOTH.forEach(function (q) { var far = Math.hypot(to[q].x - c[q].x, to[q].y - c[q].y), tau = far > 6 ? 0.045 : 0.06; ["x", "y", "t"].forEach(function (z) { c[q][z] = Math.abs(to[q][z] - c[q][z]) < 0.03 ? to[q][z] : near(c[q][z], to[q][z], dt, tau); }); if (far > 0.05) move = true; });
    k = N.pupilStep(pt.P, c.pupil, pu, dt); BOTH.forEach(function (q) { if (Math.abs(k[q] - pu[q]) > 0.02) move = true; else k[q] = pu[q]; }); c.pupil = k;
    // blinks, and the tiny restlessness of an eye that looks at something
    if (U.nextB == null) U.nextB = U.t + 2.5; if (!still && U.t > U.nextB && !e.impulse && e.act === "rest" && !(U.auto && U.auto.id === "up")) { k = (U.t - U.nextB) / 0.26; if (k >= 1) { U.nextB = U.t + 2.8 + Math.random() * 3.4; e.blink = 0; } else e.blink = Math.pow(Math.sin(Math.PI * Math.sqrt(k)), 0.8); move = true; } else if (U.t > U.nextB) { U.nextB = U.t + 2; e.blink = 0; }
    if (!still && U.t > (U.nextJ || 0)) { U.nextJ = U.t + 0.7 + Math.random() * 1.6; U.jx = (Math.random() - 0.5) * 0.5; U.jy = (Math.random() - 0.5) * 0.35; }
    var cs = { R: c.R, L: c.L, nys: to.nys, crn: to.crn }, m = M.moment(pt, e, cs, c.pupil), w = U.w || {}, keys = {}, nw = {}, beat = !!M.beating(pt, e, to);
    for (k in w) keys[k] = 1; for (k in m.w) keys[k] = 1;
    for (k in keys) { var g = m.w[k] || 0, a = w[k] == null ? (U.w ? 0 : g) : w[k], d = g - a; if (Math.abs(d) < 0.003 || (still && !e.blink)) a = g; else { a = near(a, g, dt, /^eyeBlink/.test(k) ? 0.03 : 0.085); move = true; } if (a) nw[k] = a; } U.w = nw;
    if (beat || e.impulse || U.auto) move = true;
    BOTH.forEach(function (q) { m.eyes[q].x += U.jx || 0; m.eyes[q].y += U.jy || 0; });
    m.w = nw; m.slack = m.slack; var key = [U.jx, U.jy, U.turn, U.tilt, U.zoom, U.pan, U.cam].join(); if (!move && !U.dirty && key === U.key) { idle(); return false; } U.key = key; U.dirty = false;
    // light of the room and the torch
    var dim = e.room === "dark" ? 0.1 : U.tool === "torch" ? 0.42 : 1, was = U.dim == null ? dim : U.dim; U.dim = Math.abs(dim - was) < 0.01 ? dim : near(was, dim, dt, 0.09); if (U.dim !== was) { move = true; f.dirty = true; } S.studio(U.cam === "mus" ? 1 : U.dim, 1);
    var torch = torchAt(); if (torch !== U.torchK) { U.torchK = torch; f.dirty = true; }
    f.moving = move; if (U.cam === "mus") { if (!f.bare) f.muscles(true, M.strength(pt)); } else if (f.bare) f.muscles(false); if (U.musKey !== U.sign + U.side) { U.musKey = U.sign + U.side; if (f.bare) f.muscles(true, M.strength(pt)); }
    f.set(m); var cv = $(".le-cv"), t0 = G.performance.now(), full = Math.min(3, G.devicePixelRatio || 1), cam = S.draw(f, cv, look(move ? Math.min(full, U.q) : full)); pace(dt, move); marks(cam); over(); say();
    if (!move && (f.dirty || U.dirty)) move = true; if (!move) idle(); U.ms = G.performance.now() - t0; return move;
  }
  function idle() { if (reduced()) return; G.clearTimeout(U.idle); var my = U; U.idle = G.setTimeout(function () { if (U === my) { U.t += 0.2; wake(); } }, 260); }
  function pace(dt, move) { // a slow phone gets a coarser picture while things move, and the sharp one as soon as they stop
    if (!move) { U.slow = 0; return; } U.avg = near(U.avg || 0.03, dt, 1, 12); U.slow = (U.slow || 0) + 1; if (U.slow > 18) { if (U.avg > 0.042 && U.q > 1) { U.q = Math.max(1, U.q - 0.25); U.slow = 0; } else if (U.avg < 0.021 && U.q < 2) { U.q = Math.min(2, U.q + 0.25); U.slow = 0; } }
  }
  function look(dpr) { var c = U.cam === "mus" ? "muscles" : U.cam === "eyes" ? { at: [0, 3.7, 9], w: 13.6, h: 7.6, d: 62 } : { at: [0.45, 1.1, 4], w: 20, h: 26, d: 95 }, a = F.aim(c, U.W / Math.max(1, U.H), U.turn, U.tilt, U.zoom), sh = new F.THREE.Vector3(U.pan[0], U.pan[1], 0); a.at.add(sh); a.from.add(sh); a.dpr = dpr; a.back = U.ex.room === "dark" ? ["#20282e", "#0b0f12"] : ["#5f7480", "#2d3b45"]; return a; }
  function marks(cam) { // where the eyes are on the glass, and how many points one centimetre is
    var o = {}, v = function (x, y, z) { var p = new F.THREE.Vector3(x, y, z).applyMatrix4(U.f.head.matrixWorld).project(cam); return [(p.x + 1) / 2 * U.W, (1 - p.y) / 2 * U.H]; }; BOTH.forEach(function (q) { var c = U.f.eyes[q].c; o[q] = v(c.x, c.y, c.z + 1.2); }); o.nose = v(0, 1, 13); U.scr = o; U.cm = Math.abs(o.L[0] - o.R[0]) / Math.max(0.5, Math.abs(U.f.eyes.L.c.x - U.f.eyes.R.c.x)); U.camN = cam; U.eyeY = o.R[1] / U.H;
  }
  function torchAt() { // puts the lamp in front of the point it is held at; gives a key that changes when it moves
    var u = S.U, p = U.tip, z; if (U.tool !== "torch" || !p || !U.camN || U.cam === "mus") { u.uTorch.value.w = 0; return "off"; }
    var d = new F.THREE.Vector3(p[0] / U.W * 2 - 1, 1 - p[1] / U.H * 2, 0.5).unproject(U.camN).sub(U.camN.position).normalize(), at = U.camN.position.clone(); z = (9.5 - at.z) / d.z; at.addScaledVector(d, z); var from = at.clone().add(new F.THREE.Vector3(0.5, -4.2, 13.5)); u.uTorch.value.set(from.x, from.y, from.z, U.lampOn ? 1 : 0); u.uTorchDir.value.copy(at.sub(from).normalize()); return p.map(Math.round).join() + U.lampOn;
  }
  function say() { // one short line under the picture
    var e = U.ex, el = $(".le-read"), x = "", k = Math.floor(U.t * 5); if (!el || k === U.sayK) return; U.sayK = k;
    if (U.cam === "mus") { var P = U.pt.P.mus, w = []; BOTH.forEach(function (q) { var l = Object.keys(MUS).filter(function (m) { return P[q][m] < 0.7; }); if (l.length) w.push(s(q === "R" ? "right" : "left") + " " + l.map(function (m) { return tx(MUS[m]); }).join(", ")); }); x = U.mode === "test" && U.quiz.got == null ? "" : w.length ? s("weakM", { x: w.join("; ") }) : s("strongM"); }
    else if (U.tool === "torch" || e.room === "dark" || e.near || (U.auto && /room|swing|near/.test(U.auto.id))) x = s("pup") + ": " + s("right") + " " + M.mm(U.cur.pupil.R) + " · " + s("left") + " " + M.mm(U.cur.pupil.L); else if (e.impulse) x = s(e.impulse.dir === "R" ? "toR" : "toL"); else if (e.lift) x = s("liftN"); else if (!U.auto && !U.p) x = U.tool === "cover" ? s("dragC") : U.tool === "turn" ? s("dragV") : U.tool === "look" ? s("drag") : s("dragT");
    if (x !== U.said) { U.said = x; el.textContent = x; el.hidden = !x; }
  }

  /* ---------- the instruments, drawn over the picture ---------- */
  function over() {
    var o = $(".le-ov"), g = o && o.getContext("2d"), e = U.ex, c = U.cm || 20, p, q, k; if (!g) return; g.setTransform(U.r, 0, 0, U.r, 0, 0); g.clearRect(0, 0, U.W, U.H); if (!U.scr) return;
    if (U.tool === "torch") { p = U.p; if (U.on) p = [U.scr.R[0] + (U.scr.L[0] - U.scr.R[0]) * U.on.k, U.scr.R[1] + 0.3 * c + Math.sin(U.on.k * Math.PI) * 1.5 * c]; var had = U.tip; U.tip = p; U.lampOn = !!p; if (p) pen(g, p, c); if ((p || had) && String(p) !== String(had)) U.dirty = true; return; } U.tip = null;
    if (e.lift && U.cam !== "mus") (e.lift === "B" ? BOTH : [e.lift]).forEach(function (s0) { bud(g, U.scr[s0], c, s0); });
    if (e.cover && U.cam !== "mus") { q = U.scr[e.cover]; paddle(g, q[0], q[1], c); }
    if (U.nearK > 0.01 || (U.auto && U.auto.id === "near")) { k = U.nearK; pin(g, U.scr.nose[0], U.H * 0.5 + (U.scr.nose[1] - U.H * 0.5) * k + (1 - k) * c * 2, c * (0.32 + 0.3 * k)); return; }
    if (U.tool === "look" && (U.p || (U.auto && /H|up/.test(U.auto.id))) && !e.impulse) { p = [U.W * (0.5 - e.h / 80), U.H * ((U.eyeY || 0.42) - e.v / 68)]; pin(g, p[0], p[1], Math.max(7, c * 0.34)); }
  }
  function pin(g, x, y, r) { // a red-headed pin on a steel stem
    g.save(); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = r; g.shadowOffsetY = r * 0.4; var s0 = g.createLinearGradient(x - r * 0.14, 0, x + r * 0.14, 0); s0.addColorStop(0, "#6d747b"); s0.addColorStop(0.45, "#f3f6f8"); s0.addColorStop(1, "#7b838a"); g.fillStyle = s0; g.fillRect(x - r * 0.13, y, r * 0.26, U.H);
    var b = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r); b.addColorStop(0, "#ffb3a8"); b.addColorStop(0.25, "#e8392b"); b.addColorStop(1, "#7c0f0a"); g.fillStyle = b; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore();
  }
  function pen(g, p, c) { // a penlight held low, so the eye stays in view
    var x = p[0] + 0.5 * c, y = p[1] + 3.1 * c, w = 0.62 * c; g.save(); g.translate(x, y); g.rotate(-0.12); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = w; var m = g.createLinearGradient(-w, 0, w, 0); m.addColorStop(0, "#1b1f23"); m.addColorStop(0.3, "#8d969e"); m.addColorStop(0.42, "#d9dfe4"); m.addColorStop(0.7, "#4b5259"); m.addColorStop(1, "#15181b"); g.fillStyle = m; g.beginPath(); g.moveTo(-w * 0.72, 0); g.lineTo(w * 0.72, 0); g.lineTo(w, w * 1.3); g.lineTo(w, U.H); g.lineTo(-w, U.H); g.lineTo(-w, w * 1.3); g.closePath(); g.fill(); g.shadowBlur = 0; g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(-w, w * 1.9, w * 2, w * 0.14); g.fillRect(-w, w * 2.2, w * 2, w * 0.14);
    var l = g.createRadialGradient(0, 0, 0, 0, 0, w * 1.7); l.addColorStop(0, "rgba(255,250,235,.95)"); l.addColorStop(0.35, "rgba(255,240,205,.45)"); l.addColorStop(1, "rgba(255,235,190,0)"); g.fillStyle = l; g.beginPath(); g.arc(0, 0, w * 1.7, 0, 7); g.fill(); g.fillStyle = "#fffdf4"; g.beginPath(); g.ellipse(0, 0, w * 0.6, w * 0.24, 0, 0, 7); g.fill(); g.restore();
  }
  function paddle(g, x, y, c) { // a black occluder on a handle
    var r = 2.5 * c; g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = c * 0.8; g.shadowOffsetY = c * 0.3; var m = g.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.1, x, y, r * 1.2); m.addColorStop(0, "#4a5056"); m.addColorStop(0.5, "#24282c"); m.addColorStop(1, "#101214"); g.fillStyle = m; g.beginPath(); g.moveTo(x - 0.45 * c, y + r * 0.9); g.lineTo(x + 0.45 * c, y + r * 0.9); g.lineTo(x + 0.6 * c, U.H + 9); g.lineTo(x - 0.6 * c, U.H + 9); g.closePath(); g.fill(); g.beginPath(); g.ellipse(x, y, r * 0.96, r, 0, 0, 7); g.fill(); g.shadowBlur = 0; g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = Math.max(1, c * 0.06); g.beginPath(); g.ellipse(x, y, r * 0.86, r * 0.9, 0, 0, 7); g.stroke(); g.restore();
  }
  function bud(g, p, c, s0) { // a cotton bud holds the lid from the side of the brow
    var d = s0 === "R" ? -1 : 1, x = p[0] + d * 0.3 * c, y = p[1] - 0.9 * c, a = d * 0.95; g.save(); g.translate(x, y); g.rotate(a); g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = c * 0.25; g.shadowOffsetY = c * 0.12; var m = g.createLinearGradient(-0.1 * c, 0, 0.1 * c, 0); m.addColorStop(0, "#c8cfd6"); m.addColorStop(0.5, "#fff"); m.addColorStop(1, "#b9c1c9"); g.fillStyle = m; g.fillRect(-0.09 * c, -U.H, 0.18 * c, U.H - 0.4 * c); m = g.createRadialGradient(-0.08 * c, -0.55 * c, 0.02 * c, 0, -0.45 * c, 0.62 * c); m.addColorStop(0, "#fff"); m.addColorStop(0.7, "#eef0f1"); m.addColorStop(1, "#cfd4d8"); g.fillStyle = m; g.beginPath(); g.ellipse(0, -0.48 * c, 0.24 * c, 0.52 * c, 0, 0, 7); g.fill(); g.restore();
  }

  G.LIVING_EXAM = { V: V, on: on, gl: gl, hook: hook, open: open, figure: figure, model: model, redraw: wake, count: count, AS: AS, SHOW: SHOW, STR: STR,
    test: { U: function () { return U; }, S: function () { return S; }, F: function () { return F; }, step: function (dt, n) { for (var i = 0; i < (n || 1); i++) if (cur) cur.tick(dt); }, stop: function () { held = true; if (raf) { G.cancelAnimationFrame(raf); raf = 0; } }, go: function () { held = false; wake(); }, DO: DO, live: function () { return !!S; } } };
  hook();
})(typeof window !== "undefined" ? window : this);
