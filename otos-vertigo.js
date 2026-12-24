/* Otós Vertigo Lab: position the patient, watch the eyes, name the canal or the danger, then treat it. ES5.
   Eye movements and debris come from otos-models/vertigo.js; cases and manoeuvre steps from otos/vertigo/.
   The eyes are drawn as an examiner facing the patient sees them: the patient's right eye is on the left. */
(function (G) {
  "use strict";
  var host = G.OTOS, L = host && host._labs;
  if (!L) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, T = L.T, s = L.s, h = L.h;
  function M() { return G.OTOS_MODELS && G.OTOS_MODELS.vertigo; }
  var S = {
    title: T("Vertigo Lab", "वर्टिगो लैब"), line: T("Position the patient, read the eyes, clear the canal", "मरीज़ को लिटाएँ, आँखें पढ़ें, कैनाल साफ़ करें"),
    intro: T("The eyes tell you which canal, which side, and when it is a stroke.", "आँखें बताती हैं कि कौन सी कैनाल, कौन सी तरफ़, और कब यह स्ट्रोक है।"),
    caseN: T("Patient {n}", "मरीज़ {n}"), man: T("Practise a manoeuvre", "मैन्यूवर का अभ्यास"), manLine: T("Watch the debris move through the canal", "कैनाल में कणों को चलते देखें"),
    story: T("History", "इतिहास"), tests: T("Tests", "जाँच"), ans: T("Diagnosis", "निदान"), treat: T("Treat", "इलाज"),
    hearing: T("Hearing", "सुनना"), neuro: T("Neurology", "न्यूरोलॉजी"), go1: T("Examine the patient", "मरीज़ की जाँच करें"), go2: T("Make the diagnosis", "निदान करें"), go3: T("Choose the treatment", "इलाज चुनें"),
    pos: T("Positions", "स्थितियाँ"), eyes: T("Gaze, impulse and cover", "नज़र, इम्पल्स और कवर"), R: T("Right", "दायाँ"), L: T("Left", "बायाँ"), C: T("Ahead", "सामने"),
    "dixhallpike-R": T("Dix-Hallpike right", "Dix-Hallpike दाएँ"), "dixhallpike-L": T("Dix-Hallpike left", "Dix-Hallpike बाएँ"), "roll-R": T("Roll right", "रोल दाएँ"), "roll-L": T("Roll left", "रोल बाएँ"), "sit-up": T("Sit up", "बैठाएँ"),
    "gaze-centre": T("Look ahead", "सामने देखें"), "gaze-R": T("Look right", "दाएँ देखें"), "gaze-L": T("Look left", "बाएँ देखें"), "impulse-R": T("Head impulse right", "हेड इम्पल्स दाएँ"), "impulse-L": T("Head impulse left", "हेड इम्पल्स बाएँ"), skew: T("Cover test", "कवर टेस्ट"), caloric: T("Caloric test", "कैलोरिक टेस्ट"),
    goggles: T("Goggles (no fixation)", "गॉगल्स (फ़िक्सेशन नहीं)"), describe: T("Describe what I see", "जो दिख रहा है बताएँ"), pick: T("Choose a test and watch the eyes.", "कोई जाँच चुनें और आँखें देखें।"), eyesAria: T("The patient's eyes, seen from the front. The patient's right eye is on your left.", "मरीज़ की आँखें, सामने से। मरीज़ की दाईं आँख आपके बाएँ है।"),
    pR: T("Patient's right", "मरीज़ का दायाँ"), pL: T("Patient's left", "मरीज़ का बायाँ"),
    still: T("The eyes stay still.", "आँखें स्थिर रहती हैं।"), beats: T("Fast beats {d}.", "तेज़ बीट {d}।"), up: T("up", "ऊपर"), down: T("down", "नीचे"), toR: T("to the patient's right", "मरीज़ के दाएँ"), toL: T("to the patient's left", "मरीज़ के बाएँ"),
    torR: T("The top of the eye turns towards the patient's right ear.", "आँख का ऊपरी भाग मरीज़ के दाएँ कान की ओर घूमता है।"), torL: T("The top of the eye turns towards the patient's left ear.", "आँख का ऊपरी भाग मरीज़ के बाएँ कान की ओर घूमता है।"),
    lat: T("It starts after a few seconds and fades within a minute.", "यह कुछ सेकंड बाद शुरू होता है और एक मिनट में मिट जाता है।"), pers: T("It goes on for as long as the position is held.", "जब तक स्थिति बनी रहे यह चलता रहता है।"), latS: T("It starts at once and fades within a minute.", "यह तुरंत शुरू होता है और एक मिनट में मिट जाता है।"),
    strong: T("Stronger on this side.", "इस तरफ़ ज़्यादा तेज़।"), weak: T("Weaker on this side.", "इस तरफ़ कम तेज़।"), impN: T("The eyes stay on your nose. Normal impulse.", "आँखें आपकी नाक पर टिकी रहती हैं। इम्पल्स सामान्य।"), impA: T("The eyes slip off, then jump back to your nose. Abnormal impulse.", "आँखें फिसलती हैं, फिर कूदकर नाक पर लौटती हैं। इम्पल्स असामान्य।"),
    skN: T("No vertical shift when the cover moves.", "कवर हटाने पर आँख ऊपर-नीचे नहीं होती।"), skA: T("The uncovered eye shifts up or down: skew deviation.", "खुली आँख ऊपर या नीचे खिसकती है: स्क्यू डेविएशन।"),
    calN: T("Both ears respond equally.", "दोनों कान बराबर उत्तर देते हैं।"), calW: T("The {e} ear responds weakly.", "{e} कान कम उत्तर देता है।"), calB: T("Neither ear responds much.", "दोनों कान बहुत कम उत्तर देते हैं।"),
    hintsNo: T("HINTS does not apply here: it is only for continuous vertigo that is still present, with nystagmus.", "यहाँ HINTS लागू नहीं: यह केवल लगातार बने हुए वर्टिगो और निस्टैगमस में होता है।"),
    q: T("What is the diagnosis?", "निदान क्या है?"), q2: T("What do you do now?", "अब आप क्या करेंगे?"), firstTest: T("Most useful test here", "यहाँ सबसे उपयोगी जाँच"), danger: T("This one can be dangerous. Do not send the patient home without the next step.", "यह ख़तरनाक हो सकता है। अगले कदम के बिना मरीज़ को घर न भेजें।"), first: T("Answer the diagnosis first.", "पहले निदान का उत्तर दें।"),
    doIt: T("Do the {m}", "{m} करें"), manList: T("Manoeuvres", "मैन्यूवर"), side: T("Affected ear", "प्रभावित कान"), nextPos: T("Next position", "अगली स्थिति"), begin: T("Start", "शुरू करें"), restart: T("Start again", "फिर से शुरू करें"), hold: T("Hold {n} s", "{n} सेकंड रुकें"), step: T("Step {a} of {b}", "चरण {a}/{b}"),
    watch: T("Watch for", "ध्यान दें"), caution: T("Take care", "सावधानी"), canal: T("Debris in the {c} canal, seen from the side", "{c} कैनाल में कण, बगल से"), post: T("posterior", "पोस्टीरियर"), hor: T("horizontal", "हॉरिज़ॉन्टल"), cup: T("cupula", "कपुला"), utr: T("way out", "निकास"), gravity: T("down", "नीचे"),
    cleared: T("The debris has left the canal.", "कण कैनाल से बाहर निकल गए।"), notCleared: T("The debris is still in the canal.", "कण अब भी कैनाल में हैं।"), moved: T("The debris has moved to the back arm. Now treat it as geotropic.", "कण पिछली भुजा में आ गए। अब इसका जियोट्रोपिक की तरह इलाज करें।"), wrong: T("Debris is in the {a} ear. Try the same steps on the wrong side and see.", "कण {a} कान में हैं। यही चरण ग़लत तरफ़ करके देखें।"),
    treatEar: T("Treating", "इलाज"), debrisEar: T("Debris in", "कण"), noView: T("The 3D view is not available on this device. The eyes and steps still work.", "इस डिवाइस पर 3D दृश्य उपलब्ध नहीं। आँखें और चरण फिर भी काम करते हैं।")
  };
  var D = null, MAN = null, c = null, U = null, V = null, raf = 0, P = null; // cases, manoeuvres, case, state, 3D patient, frame, manoeuvre run

  function kind(x) { // the pattern the model draws for a case
    if (/labyrinthitis/.test(x.condition)) return "neuritis";
    return /^(pc-canal|pc-cupula|hc-geo|hc-apo|ac-canal|neuritis|central-pica|central-aica|central-positional)$/.test(x.condition) ? x.condition : "none";
  }
  function bilateral(x) { return /bilateral-vestibulopathy/.test(x.dx); }
  function imp(x, to) { return bilateral(x) ? "corrective-saccade" : M().impulse(kind(x), x.side, to); }

  /* ---------- the eyes ---------- */
  function drawEyes(g, W, H, e) { // e: {R: {x, y, rot}, L: ..., cover: null|"R"|"L", head}
    var cx = W / 2, r = Math.min(W * 0.2, H * 0.42), gap = W * 0.25;
    g.clearRect(0, 0, W, H); g.save(); g.translate((e.head || 0) * W * 0.12, 0);
    g.fillStyle = "#c08a6a"; g.fillRect(-W * 0.3, 0, W * 1.6, H);
    var sh = g.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, "rgba(70,38,26,.5)"); sh.addColorStop(0.35, "rgba(70,38,26,0)"); sh.addColorStop(1, "rgba(70,38,26,.32)"); g.fillStyle = sh; g.fillRect(-W * 0.3, 0, W * 1.6, H);
    var nb = g.createRadialGradient(cx, H * 0.66, 2, cx, H * 0.66, W * 0.09); nb.addColorStop(0, "rgba(255,226,200,.32)"); nb.addColorStop(1, "rgba(255,226,200,0)"); g.fillStyle = nb; g.fillRect(cx - W * 0.1, 0, W * 0.2, H);
    [["R", -1], ["L", 1]].forEach(function (k) {
      var x = cx + k[1] * gap, y = H * 0.54, p = e[k[0]], ex = x + p.x * r * 0.62, ey = y + p.y * r * 0.42, i, a, R = r * 0.46;
      g.save(); g.beginPath(); g.moveTo(x - r, y + r * 0.06); g.quadraticCurveTo(x - k[1] * r * 0.1, y - r * 0.78, x + r, y - r * 0.02); g.quadraticCurveTo(x + k[1] * r * 0.05, y + r * 0.62, x - r, y + r * 0.06); g.closePath();
      g.fillStyle = "#f4efe9"; g.fill(); g.clip();
      g.strokeStyle = "rgba(190,60,55,.32)"; g.lineWidth = Math.max(0.8, r * 0.012); for (i = 0; i < 9; i++) { a = i * 0.7; g.beginPath(); g.moveTo(x + Math.cos(a) * r + p.x * r * 0.6, y + Math.sin(a) * r * 0.7 + p.y * r * 0.4); g.quadraticCurveTo(x + Math.cos(a + 0.2) * r * 0.8 + p.x * r * 0.6, y + Math.sin(a + 0.1) * r * 0.5 + p.y * r * 0.4, x + Math.cos(a) * r * 0.62 + p.x * r * 0.6, y + Math.sin(a) * r * 0.42 + p.y * r * 0.4); g.stroke(); }
      g.translate(ex, ey); g.rotate(p.rot * 0.32);
      var ir = g.createRadialGradient(0, 0, R * 0.3, 0, 0, R); ir.addColorStop(0, "#8a5a2c"); ir.addColorStop(0.65, "#5b3517"); ir.addColorStop(1, "#24140a"); g.fillStyle = ir; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      // uneven crypts, so that turning of the eye can be seen
      for (i = 0; i < 30; i++) { a = i / 30 * Math.PI * 2; g.strokeStyle = i % 5 === 0 ? "rgba(226,178,110,.75)" : i % 2 ? "rgba(196,140,78,.42)" : "rgba(30,16,8,.5)"; g.lineWidth = R * (i % 5 === 0 ? 0.07 : 0.04); g.beginPath(); g.moveTo(Math.cos(a) * R * 0.42, Math.sin(a) * R * 0.42); g.lineTo(Math.cos(a + 0.05) * R * 0.92, Math.sin(a + 0.05) * R * 0.92); g.stroke(); }
      g.fillStyle = "rgba(240,206,150,.95)"; g.beginPath(); g.ellipse(0, -R * 0.72, R * 0.1, R * 0.15, 0, 0, 7); g.fill();
      g.fillStyle = "#080504"; g.beginPath(); g.arc(0, 0, R * 0.38, 0, 7); g.fill(); g.rotate(-p.rot * 0.32);
      g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(-R * 0.3 - p.x * r * 0.1, -R * 0.34, R * 0.12, 0, 7); g.fill(); g.restore();
      g.strokeStyle = "#5a3626"; g.lineWidth = r * 0.05; g.lineCap = "round"; g.beginPath(); g.moveTo(x - r, y + r * 0.06); g.quadraticCurveTo(x - k[1] * r * 0.1, y - r * 0.78, x + r, y - r * 0.02); g.stroke();
      g.strokeStyle = "rgba(90,54,38,.5)"; g.lineWidth = r * 0.03; g.beginPath(); g.moveTo(x - r * 0.95, y - r * 0.25); g.quadraticCurveTo(x - k[1] * r * 0.1, y - r, x + r * 0.95, y - r * 0.3); g.stroke(); g.beginPath(); g.moveTo(x - r, y + r * 0.06); g.quadraticCurveTo(x + k[1] * r * 0.05, y + r * 0.62, x + r, y - r * 0.02); g.stroke();
      if (e.cover === k[0]) { g.fillStyle = "#1d2b30"; g.beginPath(); if (g.roundRect) g.roundRect(x - r * 1.15, y - r * 1.1, r * 2.3, r * 2.1, r * 0.2); else g.rect(x - r * 1.15, y - r * 1.1, r * 2.3, r * 2.1); g.fill(); }
    });
    g.restore();
  }
  function eyesNow(t) { // screen positions for the test under way
    var m = M(), k = kind(c), test = U.test, o = { x: 0, y: 0, rot: 0 }, out, a, z;
    if (test === "impulse-R" || test === "impulse-L") { // the head snaps to one side while the patient looks at your nose
      var to = test === "impulse-R" ? "R" : "L", dir = to === "R" ? -1 : 1, p = t % 2.4, hd = p < 0.12 ? p / 0.12 : p < 1.5 ? 1 : p < 1.9 ? 1 - (p - 1.5) / 0.4 : 0, bad = imp(c, to) !== "normal", slip = bad ? (p < 0.12 ? p / 0.12 : p < 0.34 ? 1 : p < 0.39 ? 1 - (p - 0.34) / 0.05 : 0) : 0;
      a = -dir * hd * 0.62 + dir * slip * 0.62; return { R: { x: a, y: 0, rot: 0 }, L: { x: a, y: 0, rot: 0 }, head: dir * hd };
    }
    if (test === "skew") { // cover swaps every 1.3 s; with skew the newly uncovered eye drops or climbs back to the target
      var q = t % 2.6, cov = q < 1.3 ? "R" : "L", since = q % 1.3, off = m.skew(k) ? Math.max(0, 1 - Math.max(0, since - 0.22) / 0.16) * 0.42 : 0;
      return { R: { x: 0, y: cov === "L" ? off : 0, rot: 0 }, L: { x: 0, y: cov === "R" ? -off : 0, rot: 0 }, cover: cov };
    }
    var n = m.nystagmus(k, c.side, test === "caloric" ? "none" : test), g = /^gaze-(R|L)$/.exec(test), e = m.eyeAt(n, t), sc = m.toScreen(e), fix = !U.goggles && k === "neuritis" ? 0.4 : 1;
    if (g) o.x = g[1] === "R" ? -0.62 : 0.62;
    z = { x: o.x + sc.x * 0.4 * fix, y: sc.y * 0.42 * fix, rot: sc.rot * 1.15 * fix }; return { R: z, L: z };
  }
  function loop() {
    G.cancelAnimationFrame(raf); var cv = G.document.getElementById("ovEyes"); if (!cv || !cv.getBoundingClientRect) return;
    var b = cv.getBoundingClientRect(), d = Math.min(2, G.devicePixelRatio || 1); if (cv.width !== Math.round(b.width * d)) { cv.width = Math.round(b.width * d); cv.height = Math.round(b.height * d); }
    if (U && U.test) drawEyes(cv.getContext("2d"), cv.width, cv.height, eyesNow((Date.now() - U.t0) / 1000)); else drawEyes(cv.getContext("2d"), cv.width, cv.height, { R: { x: 0, y: 0, rot: 0 }, L: { x: 0, y: 0, rot: 0 } });
    if (U && U.test) { var ck = G.document.getElementById("ovClock"); if (ck) { var n = Math.floor((Date.now() - U.t0) / 1000); if (ck.textContent !== n + " s") ck.textContent = n + " s"; } raf = G.requestAnimationFrame(loop); }
  }
  function stop() { G.cancelAnimationFrame(raf); if (V) { V.dispose(); V = null; } }
  function dark() { var b = G.document.body.classList; return b.contains("dark") || b.contains("v3-dark"); }
  function patient(step, side) {
    var cv = G.document.getElementById("ovPatient"); if (!cv) return;
    if (V && V.el === cv) { V.ear(side); V.pose(step, L.reduced()); return; }
    if (V) { V.dispose(); V = null; }
    L.view3d().then(function (m) { if (!cv.isConnected) return; V = m.patientView(cv, dark()); V.el = cv; V.ear(side); V.pose(step, true); }).then(null, function () { var f = cv.parentNode; if (f) f.innerHTML = '<p class="ol-empty">' + h(S.noView) + "</p>"; });
  }
  var POSE = { "dixhallpike-R": { yaw: 45, pitch: 20, body: "supine" }, "dixhallpike-L": { yaw: -45, pitch: 20, body: "supine" }, "roll-R": { yaw: 90, pitch: -30, body: "supine" }, "roll-L": { yaw: -90, pitch: -30, body: "supine" }, "impulse-R": { yaw: 15, pitch: -30, body: "sitting" }, "impulse-L": { yaw: -15, pitch: -30, body: "sitting" } }, UP = { yaw: 0, pitch: 0, body: "sitting" };

  /* ---------- words for what the eyes do ---------- */
  function words() {
    var m = M(), k = kind(c), t = U.test, n, out = [], im = /^impulse-(R|L)$/.exec(t);
    if (im) return s(imp(c, im[1]) === "normal" ? S.impN : S.impA);
    if (t === "skew") return s(m.skew(k) ? S.skA : S.skN);
    if (t === "caloric") return bilateral(c) ? s(S.calB) : /neuritis|labyrinthitis|central-aica/.test(c.condition) ? s(S.calW, { e: s(S[c.side]).toLowerCase() }) : s(S.calN);
    n = m.nystagmus(k, c.side, t); if (!n.present) return s(S.still);
    if (n.h) out.push(s(S.beats, { d: s(n.h > 0 ? S.toR : S.toL) })); if (n.v) out.push(s(S.beats, { d: s(n.v > 0 ? S.up : S.down) })); if (n.t) out.push(s(n.t > 0 ? S.torR : S.torL));
    out.push(s(n.duration === "persistent" ? S.pers : n.latency && n.latency[0] > 0 ? S.lat : S.latS)); if (n.stronger != null && /roll|gaze|dix/.test(t) && !/^pc/.test(k)) out.push(s(n.stronger ? S.strong : S.weak));
    return out.join(" ");
  }

  /* ---------- list and case ---------- */
  function open(id) { L.withData("ovl", s(S.title), ["vertigo/cases.json", "vertigo/manoeuvres.json"], function (a, b) { D = a.cases; MAN = b.manoeuvres; if (id) start(id); else list(); }); }
  function dxName(x) { return I.t(x.options.filter(function (o) { return o.id === x.dx; })[0].label); }
  function list(focus) {
    stop();
    L.screen({ view: "ovl", title: s(S.title), again: list, back: function () { L.toLabs("vertigo"); }, focus: focus, html: '<p class="ol-lede">' + h(S.intro) + '</p><ul class="sp-rows ov-man">' + I.row("ovman", "", I.tile("refresh"), h(S.man), h(S.manLine)) + "</ul>" +
      L.caseList("vertigo", D, { act: "ovcase", name: function (x, r) { return r ? dxName(x) : s(S.caseN, { n: D.indexOf(x) + 1 }); }, line: function (x) { return L.who(x); } }) });
  }
  A.ovcase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) { c = D.filter(function (x) { return x.id === id; })[0]; if (!c) return list(); U = { tab: "story", test: null, t0: 0, done: {}, goggles: true, say: false, chosen: null, tx: null }; show(); }
  function show(focus) {
    stop();
    var tabs = [["story", s(S.story)], ["tests", s(S.tests)], ["ans", s(S.ans)], ["treat", s(S.treat)]];
    L.screen({ view: "ovc", title: s(S.caseN, { n: D.indexOf(c) + 1 }), sub: L.who(c), again: show, leave: stop, backLabel: s("allCases"), focus: focus, back: function () { list('[data-act=ovcase][data-t="' + c.id + '"]'); },
      html: L.seg("ovtab", tabs, U.tab, s(S.title)) + { story: story, tests: tests, ans: answer, treat: treat }[U.tab]() });
    if (U.tab === "tests") { loop(); patient(POSE[U.test] || UP, /-(R|L)$/.test(U.test || "") && !/gaze/.test(U.test) ? U.test.slice(-1) : null); }
  }
  A.ovtab = function (b) { U.tab = b.getAttribute("data-v"); show('[data-act=ovtab][data-v="' + U.tab + '"]'); try { I.root().querySelector(".sp-scroll").scrollTop = 0; } catch (e) {} };
  function go(tab, k) { return '<button type="button" class="sp-btn pri sp-wide ol-go" data-act="ovtab" data-v="' + tab + '">' + h(S[k]) + "</button>"; }
  function story() { return '<p class="ol-story">' + esc(I.t(c.story)) + "</p>" + L.notes([[S.hearing, c.hearing], [S.neuro, c.neuro]]) + go("tests", "go1"); }
  function chips(ids) { return '<div class="ov-chips">' + ids.map(function (t) { return '<button type="button" data-act="ovtest" data-v="' + t + '" aria-pressed="' + (U.test === t) + '"' + (U.done[t] ? ' class="seen"' : "") + ">" + h(S[t]) + "</button>"; }).join("") + "</div>"; }
  function tests() {
    var hint = /^(impulse|skew)/.test(U.test || "") && !c.hintsValid && !bilateral(c);
    return '<div class="ov-lab"><div class="ov-see"><div class="ov-eyes"><canvas id="ovEyes" role="img" aria-label="' + h(S.eyesAria) + '"></canvas><span class="ov-r">' + h(S.pR) + '</span><span class="ov-l">' + h(S.pL) + '</span><span class="ov-clock" id="ovClock">' + (U.test ? "0 s" : "") + '</span></div><div class="ov-pt"><canvas id="ovPatient" aria-hidden="true"></canvas></div></div>' +
      '<div class="ov-ctl"><div class="ov-say" role="status">' + (!U.test ? "<p>" + h(S.pick) + "</p>" : U.say || U.test === "caloric" ? "<p>" + esc(words()) + "</p>" + (hint ? '<p class="ol-warn">' + h(S.hintsNo) + "</p>" : "") : '<button type="button" class="sp-btn sec" data-act="ovsay">' + h(S.describe) + "</button>") + "</div>" +
      '<h2 class="sp-h2">' + h(S.pos) + "</h2>" + chips(["dixhallpike-R", "dixhallpike-L", "roll-R", "roll-L", "sit-up"]) + '<h2 class="sp-h2">' + h(S.eyes) + "</h2>" + chips(["gaze-centre", "gaze-R", "gaze-L", "impulse-R", "impulse-L", "skew", "caloric"]) +
      '<button type="button" class="oh-toggle ov-gog" data-act="ovgog" aria-pressed="' + U.goggles + '">' + h(S.goggles) + "</button></div></div>" + go("ans", "go2");
  }
  // A new test updates the plate in place, so the patient moves from one position to the next.
  A.ovtest = function (b) {
    var t = b.getAttribute("data-v"); U.test = t; U.done[t] = 1; U.say = false; U.t0 = Date.now() + (POSE[t] || t === "sit-up" ? 700 : 0); I.haptic("light");
    var r = I.root(); r.querySelectorAll("[data-act=ovtest]").forEach(function (x) { var v = x.getAttribute("data-v"); x.setAttribute("aria-pressed", v === t); x.className = U.done[v] ? "seen" : ""; });
    say(); patient(POSE[t] || UP, POSE[t] ? t.slice(-1) : null); loop();
  };
  function say() { var e = I.root().querySelector(".ov-say"), hint = /^(impulse|skew)/.test(U.test) && !c.hintsValid && !bilateral(c); if (e) e.innerHTML = U.say || U.test === "caloric" ? "<p>" + esc(words()) + "</p>" + (hint ? '<p class="ol-warn">' + h(S.hintsNo) + "</p>" : "") : '<button type="button" class="sp-btn sec" data-act="ovsay">' + h(S.describe) + "</button>"; }
  A.ovsay = function () { U.say = true; say(); };
  A.ovgog = function (b) { U.goggles = !U.goggles; b.setAttribute("aria-pressed", U.goggles); };

  function answer() {
    var ch = U.chosen, out = '<h2 class="ol-q">' + h(S.q) + "</h2>" + L.options("ovans", c.options, c.dx, ch, c.why, c.whyNot); if (ch == null) return out;
    var best = (c.rightTests || []).map(function (t) { return { dixhallpike: "Dix-Hallpike", roll: s(T("supine roll", "सुपाइन रोल")), hints: "HINTS", impulse: s(T("head impulse", "हेड इम्पल्स")), caloric: s(S.caloric), audiometry: s(T("audiogram", "ऑडियोग्राम")), "mri-iac": "MRI", "orthostatic-bp": s(T("standing blood pressure", "खड़े होकर रक्तचाप")), "tia-workup": s(T("TIA work-up", "TIA की जाँच")) }[t] || t; }).join(", ");
    return out + (c.danger ? '<p class="ol-warn">' + h(S.danger) + "</p>" : "") + L.notes([[S.firstTest, T(best, best)], ["remember", c.pearl]]) + go("treat", "go3") + L.sources(c.sources);
  }
  A.ovans = function (b) { if (U.chosen != null) return; U.chosen = b.getAttribute("data-o"); L.record("vertigo", c.id, U.chosen === c.dx); show('[data-act=ovans][data-o="' + U.chosen + '"]'); };
  function treat() {
    if (U.chosen == null) return '<p class="ol-empty">' + h(S.first) + "</p>" + go("ans", "go2");
    var ok = c.treat.filter(function (t) { return t.correct; })[0], why = {}, m, nx = L.nextOf(D, c.id); c.treat.forEach(function (t) { why[t.id] = t.why; });
    var out = '<h2 class="ol-q">' + h(S.q2) + "</h2>" + L.options("ovtx", c.treat, ok.id, U.tx, ok.why, why); if (U.tx == null) return out;
    m = /(epley|semont|gufoni-geo|gufoni-apo)-(R|L)$/.exec(ok.id) || (/epley/.test(ok.id) && c.side ? [0, "epley", c.side] : null);
    return out + '<div class="ol-btns">' + (m ? '<button type="button" class="sp-btn sec" data-act="ovdo" data-v="' + m[1] + '" data-k="' + m[2] + '">' + h(S.doIt, { m: name(m[1]) }) + "</button>" : "") + (nx ? '<button type="button" class="sp-btn pri" data-act="ovcase" data-t="' + nx.id + '">' + h("next") + "</button>" : "") + L.lessonBtn(c.danger ? "en3-stroke-or-ear" : /bppv|canal|cupula|^hc|^ac/.test(c.condition) ? "en3-bppv" : "en3-neuritis-meniere") + "</div>";
  }
  A.ovtx = function (b) { if (U.tx != null) return; U.tx = b.getAttribute("data-o"); I.haptic(c.treat.filter(function (t) { return t.id === U.tx; })[0].correct ? "success" : "warning"); show('[data-act=ovtx][data-o="' + U.tx + '"]'); };
  function name(id) { return I.t(MAN.filter(function (x) { return x.id === id; })[0].title); }

  /* ---------- manoeuvres: the learner treats one ear while the debris sits in another they can choose ---------- */
  var KINDS = { epley: "p", bbq: "h", "gufoni-geo": "h", "gufoni-apo": "h-front", semont: null };
  function manoeuvre(id, side, back) { stop(); P = { id: id || "epley", side: side || "R", ear: side || "R", i: -1, st: null, back: back || list }; reset(); manShow(); }
  function reset() { var k = KINDS[P.id]; P.i = -1; P.st = k ? { a: M().CANALS[k].rest, out: false } : null; P.step = UP; }
  A.ovman = function () { manoeuvre(); };
  A.ovdo = function (b) { manoeuvre(b.getAttribute("data-v"), b.getAttribute("data-k"), function () { show("[data-act=ovdo]"); }); };
  function cur() { return MAN.filter(function (x) { return x.id === P.id; })[0]; }
  function manShow(focus) {
    stop(); var m = cur(), steps = m.steps[P.side], stp = P.i >= 0 ? steps[P.i] : null, ids = ["epley", "semont", "bbq", "gufoni-geo", "gufoni-apo"], k = KINDS[P.id], end = P.i === steps.length - 1;
    L.screen({ view: "ovm", title: I.t(m.title), sub: stp ? s(S.step, { a: P.i + 1, b: steps.length }) : s(S.manList), again: manShow, leave: stop, focus: focus, backLabel: s("backLabs"), back: function () { P.back(); },
      html: '<div class="ov-chips one">' + ids.map(function (x) { return '<button type="button" data-act="ovpick" data-v="' + x + '" aria-pressed="' + (x === P.id) + '">' + esc(name(x).replace(/ (manoeuvre|roll manoeuvre)/i, "")) + "</button>"; }).join("") + "</div>" +
        '<div class="ov-lab"><div class="ov-see"><div class="ov-pt big"><canvas id="ovPatient" aria-hidden="true"></canvas></div></div><div class="ov-ctl"><div class="ov-sides"><span>' + h(S.treatEar) + "</span>" + L.seg("ovside", [["R", s(S.R)], ["L", s(S.L)]], P.side, s(S.treatEar)) + (k ? "<span>" + h(S.debrisEar) + "</span>" + L.seg("ovear", [["R", s(S.R)], ["L", s(S.L)]], P.ear, s(S.debrisEar)) : "") + "</div>" +
        '<div class="ov-step" role="status">' + (stp ? "<p>" + esc(I.t(stp.do)) + "</p>" + (stp.watch && I.t(stp.watch) ? '<p class="ov-w">' + h(S.watch) + ": " + esc(I.t(stp.watch)) + "</p>" : "") + '<p class="ov-w">' + h(S.hold, { n: stp.holdSec }) + "</p>" : '<p class="ov-w">' + h(S.caution) + ": " + esc(I.t(m.caution)) + "</p>") + (end && k ? '<p class="ov-end ' + (P.st.out ? "ok" : "no") + '">' + h(P.st.out ? S.cleared : P.id === "gufoni-apo" && P.st.a < 0 ? S.moved : S.notCleared) + "</p>" : "") + "</div>" +
        (k ? '<figure class="ov-canal">' + canalSvg() + "<figcaption>" + h(S.canal, { c: s(k === "p" ? S.post : S.hor) }) + "</figcaption></figure>" : "") +
        '<button type="button" class="sp-btn pri sp-wide" data-act="ovnext">' + h(end ? S.restart : P.i < 0 ? S.begin : S.nextPos) + "</button>" + L.sources(m.sources) + "</div></div>" });
    patient(P.step, P.side);
  }
  function canalSvg() {
    var m = M(), k = KINDS[P.id], ax = m.axis(k, P.ear), R = 62, cx = 110, cy = 88, g = m.gravity(P.step), mir = P.ear === "R" ? 1 : -1, pt = function (a, r) { var q = a * Math.PI / 180; return [cx + mir * Math.cos(q) * r, cy - Math.sin(q) * r]; };
    var a0 = ax.cupula, a1 = ax.exit, d = [], i, a, dir = a1 > a0 ? 1 : -1; for (i = 0; i <= 40; i++) { a = a0 + (a1 - a0) * i / 40; d.push(pt(a, R).map(function (v) { return v.toFixed(1); }).join(" ")); }
    var gu = g[0] * ax.u[0] + g[1] * ax.u[1] + g[2] * ax.u[2], gw = g[0] * ax.w[0] + g[1] * ax.w[1] + g[2] * ax.w[2], gn = Math.sqrt(gu * gu + gw * gw), c0 = pt(a0, R), e1 = pt(a1, R), o = P.st.out ? [cx + mir * (k === "p" ? -26 : -30), cy - (k === "p" ? 20 : -26)] : pt(P.st.a, R), out = "";
    if (gn > 0.15) out = '<path class="cv-g" d="M' + cx + " " + cy + "l" + (mir * gu / gn * 30).toFixed(1) + " " + (-gw / gn * 30).toFixed(1) + '"/><circle class="cv-gd" cx="' + (cx + mir * gu / gn * 30).toFixed(1) + '" cy="' + (cy - gw / gn * 30).toFixed(1) + '" r="4"/>';
    return '<svg viewBox="0 0 220 176" role="img" aria-label="' + h(P.st.out ? S.cleared : S.notCleared) + '"><path class="cv-o" d="M' + d.join("L") + '"/><path class="cv-i" d="M' + d.join("L") + '"/>' + out + '<path class="cv-c" d="M' + pt(a0, R - 10).join(" ") + "L" + pt(a0, R + 10).join(" ") + '"/><text x="' + (c0[0] + (c0[0] < cx ? -8 : 8)).toFixed(0) + '" y="' + (c0[1] + 18).toFixed(0) + '" text-anchor="' + (c0[0] < cx ? "end" : "start") + '">' + h(S.cup) + '</text><text x="' + (e1[0] + (e1[0] < cx ? -14 : 14)).toFixed(0) + '" y="' + (e1[1] - 4).toFixed(0) + '" text-anchor="' + (e1[0] < cx ? "end" : "start") + '">' + h(S.utr) + '</text><g class="cv-d" id="ovDeb" transform="translate(' + o[0].toFixed(1) + " " + o[1].toFixed(1) + ')"><circle r="4.4"/><circle cx="5" cy="2.6" r="3"/><circle cx="-4.4" cy="3" r="3.2"/><circle cx="1" cy="-4.6" r="2.6"/></g></svg>';
  }
  A.ovpick = function (b) { P.id = b.getAttribute("data-v"); reset(); manShow('[data-act=ovpick][data-v="' + P.id + '"]'); };
  A.ovside = function (b) { P.side = b.getAttribute("data-v"); reset(); manShow('[data-act=ovside][data-v="' + P.side + '"]'); };
  A.ovear = function (b) { P.ear = b.getAttribute("data-v"); reset(); manShow('[data-act=ovear][data-v="' + P.ear + '"]'); };
  A.ovnext = function () {
    var steps = cur().steps[P.side], k = KINDS[P.id], from = P.st && { a: P.st.a, out: P.st.out }; if (P.i === steps.length - 1) { reset(); return manShow("[data-act=ovnext]"); }
    var prev = P.i >= 0 ? steps.slice(0, P.i + 2) : steps.slice(0, 1); P.i++; if (k) { var r = M().runSteps(k, P.ear, prev); P.st = { a: r.end, out: r.cleared }; }
    var old = P.step; P.step = steps[P.i]; var keep = V; V = null; if (keep) { keep.dispose(); } // the canvas is repainted with the screen
    manShow("[data-act=ovnext]"); I.haptic("light"); if (!L.reduced()) glide(from, old);
  };
  // Slide the debris from where it was, so the eye can follow it.
  function glide(from, old) { var el = G.document.getElementById("ovDeb"), k = KINDS[P.id]; if (V === null) L.view3d().then(function () { if (V) { V.pose(old, true); V.pose(P.step, false); } }, function () {}); if (!el || !from || from.out || !k) return; var a1 = P.st.out ? M().axis(k, P.ear).exit : P.st.a, end = el.getAttribute("transform"), t0 = Date.now(), mir = P.ear === "R" ? 1 : -1;
    (function f() { if (!el.isConnected) return; var t = Math.min(1, (Date.now() - t0) / 1500), e = t * t * (3 - 2 * t), q = (from.a + (a1 - from.a) * e) * Math.PI / 180; if (t >= 1) { el.setAttribute("transform", end); return; } el.setAttribute("transform", "translate(" + (110 + mir * Math.cos(q) * 62).toFixed(1) + " " + (88 - Math.sin(q) * 62).toFixed(1) + ")"); G.requestAnimationFrame(f); })(); }

  L.add({ id: "vertigo", title: S.title, line: S.line, count: 20, open: open,
    thumb: '<svg viewBox="0 0 72 72"><path d="M10 36c8-14 44-14 52 0-8 13-44 13-52 0z" fill="#e9e2da" stroke="none"/><circle cx="33" cy="35" r="11" fill="#5b3517"/><circle cx="33" cy="35" r="4.6" fill="#0a0605"/><path stroke="#42cdb5" d="M51 24a22 22 0 0 0-14-8m4-3-5 3 3 5M21 50a22 22 0 0 0 14 6"/></svg>' });
})(typeof window !== "undefined" ? window : this);
