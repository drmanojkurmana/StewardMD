/* Neûron Nerve Lab: shock a nerve on a drawn limb, measure each wave with calipers, read the results, name the problem. ES5. */
(function (G) {
  "use strict";
  var host = G.NEURON, L = host && host._labs;
  if (!L) return;
  var I = host._internal, A = I.ACTIONS, esc = I.esc, ico = I.ico, T = L.T, s = L.s, h = L.h, REAL = G.SPECIALTY_REAL.create(host);
  function M() { return G.NEURON_MODELS && G.NEURON_MODELS.nerve; }
  function $(id) { return G.document.getElementById(id); }
  var S = {
    title: T("Nerve Lab", "नर्व लैब"), line: T("Shock a nerve, measure the wave, name the problem", "नर्व को झटका दें, wave मापें, समस्या बताएँ"),
    intro: T("Give the shock, then drag each caliper to where the wave starts. The app works out the speed.", "झटका दें, फिर हर caliper को वहाँ खींचें जहाँ wave शुरू होती है। Speed app निकालता है।"),
    patient: T("Patient {n}", "मरीज़ {n}"), skin: T("Skin temperature {n} °C", "त्वचा का तापमान {n} °C"), study: T("Study", "जाँच"),
    R: T("Right", "दायाँ"), Lf: T("Left", "बायाँ"), median: T("median", "median"), ulnar: T("ulnar", "ulnar"), radial: T("radial", "radial"), peroneal: T("peroneal", "peroneal"), tibial: T("tibial", "tibial"), sural: T("sural", "sural"),
    motor: T("motor", "motor"), sensory: T("sensory", "sensory"), rns: T("repeated shocks", "बार-बार झटके"), name: T("{s} {n}, {k}", "{s} {n}, {k}"),
    armP: T("{s} arm, palm side", "{s} हाथ, हथेली की ओर से"), armD: T("{s} arm, from the back", "{s} हाथ, पीछे की ओर से"), legL: T("{s} leg, outer side", "{s} पैर, बाहर की ओर से"), legM: T("{s} leg, inner side", "{s} पैर, अंदर की ओर से"),
    shockAt: T("Shock {n}: {p}", "झटका {n}: {p}"), many: T("Give {n} shocks at the wrist", "कलाई पर {n} झटके दें"), rec: T("Recording: {p}", "Recording: {p}"),
    wrist: T("Wrist", "कलाई"), elbow: T("Elbow", "कोहनी"), belowE: T("Below the elbow", "कोहनी के नीचे"), aboveE: T("Above the elbow", "कोहनी के ऊपर"), belowG: T("Below the spiral groove", "Spiral groove के नीचे"), aboveG: T("Above the spiral groove", "Spiral groove के ऊपर"), fore: T("Lower forearm", "कलाई से ऊपर, forearm"),
    ankleF: T("Front of the ankle", "टखने के सामने"), ankleM: T("Behind the inner ankle", "अंदरूनी टखने के पीछे"), fibB: T("Below the fibular head", "Fibular head के नीचे"), fibA: T("Above the fibular head", "Fibular head के ऊपर"), knee: T("Behind the knee", "घुटने के पीछे"), calf: T("Back of the calf", "पिंडली के पीछे"),
    apb: T("base of the thumb (APB)", "अंगूठे की जड़ (APB)"), adm: T("little finger side of the palm (ADM)", "हथेली की छोटी उँगली वाली ओर (ADM)"), eip: T("back of the forearm (EIP)", "forearm के पीछे (EIP)"), edb: T("top of the foot (EDB)", "पैर का ऊपरी भाग (EDB)"), ah: T("inner side of the foot (AH)", "पैर का अंदरूनी भाग (AH)"),
    index: T("index finger", "तर्जनी"), little: T("little finger", "छोटी उँगली"), web: T("back of the thumb web", "अंगूठे और तर्जनी के बीच, पीछे"), lat: T("behind the outer ankle", "बाहरी टखने के पीछे"),
    wave: T("Recorded wave", "दर्ज wave"), wait: T("No shock given yet", "अभी झटका नहीं दिया"), none: T("No response", "कोई जवाब नहीं"), lasts: T("{a}, lasts {d} ms", "{a}, अवधि {d} ms"), ms: T("Time after the shock (ms)", "झटके के बाद का समय (ms)"),
    cal: T("Caliper: start of the {p} wave", "Caliper: {p} wave की शुरुआत"), calHow: T("Drag each round handle to where its wave leaves the line.", "हर गोल handle को वहाँ खींचें जहाँ wave रेखा से ऊपर उठती है।"),
    spH: T("Speed from your calipers", "आपके calipers से speed"), spWait2: T("Give both shocks and set both calipers.", "दोनों झटके दें और दोनों calipers लगाएँ।"), spWait1: T("Give the shock and set the caliper.", "झटका दें और caliper लगाएँ।"), spSet: T("Set the calipers on the waves to read the speed.", "Speed पढ़ने के लिए calipers को waves पर लगाएँ।"), spOrder: T("The wave from point 2 should start later than the wave from point 1.", "Point 2 की wave, point 1 की wave के बाद शुरू होनी चाहिए।"), spNone: T("A speed cannot be worked out, because a response is missing.", "एक जवाब नहीं मिला, इसलिए speed नहीं निकल सकती।"),
    sub: T("{b} ms \u2212 {a} ms = {d} ms", "{b} ms \u2212 {a} ms = {d} ms"), div: T("{m} mm ÷ {d} ms = {v} m/s", "{m} mm ÷ {d} ms = {v} m/s"), rep: T("The lab report says {v} m/s.", "Lab report में {v} m/s है।"),
    rest: T("At rest, {n} shocks a second", "आराम में, हर सेकंड {n} झटके"), after: T("Right after exercise", "Exercise के तुरंत बाद"), dec: T("Wave 4 is {n}% smaller than wave 1", "Wave 4, wave 1 से {n}% छोटी है"), decUp: T("Wave 4 is not smaller than wave 1", "Wave 4, wave 1 से छोटी नहीं है"), inc: T("After exercise the largest wave is {n}% bigger than the first wave at rest", "Exercise के बाद सबसे बड़ी wave, आराम की पहली wave से {n}% बड़ी है"),
    tableH: T("All results", "सभी परिणाम"), what: T("Measure", "माप"), val: T("Value", "मान"), limit: T("Lab limit", "Lab limit"), rLat: T("Latency", "Latency"), rPeak: T("Peak latency", "Peak latency"), rAmp: T("Size", "आकार"), rAmpAt: T("Size, point {n}", "आकार, point {n}"), rCv: T("Speed", "Speed"), rF: T("F wave", "F wave"), less: T("{n}% less", "{n}% कम"), more: T("{n}% more", "{n}% ज़्यादा"),
    max: T("up to {n}", "{n} तक"), min: T("at least {n}", "कम से कम {n}"), noLim: T("no limit given", "limit नहीं दी गई"), notRec: T("not recorded", "दर्ज नहीं"), high: T("High", "ज़्यादा"), low: T("Low", "कम"),
    realP: T("a nerve study", "nerve study"), realNote: T("To use the calipers, go back to the drawn view.", "Calipers के लिए बने हुए चित्र पर लौटें।"),
    whyH: T("Why", "क्यों"), trapH: T("Do not mix it up with", "इससे न मिलाएँ"), p1: T("Normal values differ between laboratories.", "Normal values हर laboratory में अलग होते हैं।")
  };
  /* Where the shocks and the recording sit, in the drawing's own units: the RIGHT palm with the fingers to the right, or the
     RIGHT leg from its outer side with the knee to the left. d = shock 1, p = shock 2 (motor only), r = recording. */
  var AT = {
    "median-motor": { view: "armP", d: [210, 65, "wrist"], p: [100, 57, "elbow"], r: [256, 90, "apb"], path: "M-10 50C40 50 70 54 100 57S180 64 210 65S238 72 256 90" },
    "ulnar-motor": { view: "armP", d: [208, 52, "wrist"], p: [122, 45, "belowE"], far: [60, 46, "aboveE"], r: [254, 44, "adm"], path: "M-10 48C30 47 50 46 60 46C76 44 90 44 100 44C112 44 160 48 208 52S240 48 254 44" },
    "radial-motor": { view: "armD", box: -112, d: [8, 86, "belowG"], p: [-72, 52, "aboveG"], r: [186, 66, "eip"], path: "M-118 46C-100 46 -86 48 -72 52C-46 60 -24 82 8 86C50 90 80 88 104 82S150 70 186 66" },
    "median-sensory": { view: "armP", d: [210, 65, "wrist"], r: [312, 86, "index"], path: "M-10 50C40 50 70 54 100 57S180 64 210 65S270 80 312 86" },
    "ulnar-sensory": { view: "armP", d: [208, 52, "wrist"], r: [302, 38, "little"], path: "M-10 48C30 47 50 46 60 46C76 44 90 44 100 44C112 44 160 48 208 52S270 46 302 38" },
    "radial-sensory": { view: "armD", d: [178, 88, "fore"], r: [244, 90, "web"], path: "M-10 90C40 94 90 92 130 90S210 86 244 90" },
    "peroneal-motor": { view: "legL", d: [262, 74, "ankleF"], p: [70, 82, "fibB"], far: [20, 100, "fibA"], r: [300, 56, "edb"], path: "M-10 106C0 104 10 102 20 100C36 96 52 92 60 86C70 78 90 74 120 73S230 74 262 74S290 66 300 56" },
    "tibial-motor": { view: "legM", d: [276, 100, "ankleM"], p: [26, 106, "knee"], r: [316, 74, "ah"], path: "M-10 100C6 102 16 104 26 106C90 108 200 96 246 98C262 99 270 100 276 100C298 100 306 90 316 74" },
    "sural-sensory": { view: "legL", d: [194, 106, "calf"], r: [288, 104, "lat"], path: "M-10 100C40 114 120 116 194 106C230 100 260 98 288 104C300 106 312 98 318 84" }
  };
  // Outlines are drawn twice, wide and dark then narrow and skin-coloured, so separate parts join into one limb.
  var ARM = { body: "M-130 30C-90 26 -40 28 0 32C36 34 66 36 92 39C118 26 150 28 180 36C200 41 214 45 230 45C246 38 264 34 282 38C292 50 292 80 284 90C268 99 246 98 228 85C208 86 190 90 168 96C140 103 112 100 92 92C60 98 30 102 0 103C-40 104 -90 106 -130 104Z", fingers: [["M274 82L333 90", 14], ["M278 69L344 71", 14.5], ["M276 56L336 52", 14], ["M270 45L317 35", 12], ["M238 88Q262 106 290 118", 16]] };
  var LEG = "M-12 42C6 34 30 36 42 50C56 60 92 57 130 58C190 62 240 67 268 66C284 64 290 50 296 38C300 28 328 24 331 36C329 52 327 66 330 86C333 106 330 124 314 125C298 126 291 112 280 107C250 105 220 108 190 116C160 126 120 135 84 131C56 126 30 116 -12 118Z";

  // Toes seen from the outer side, far to near, so the little toe is in front. From the inner side the big toe hides the rest.
  var TOES = { legL: [["M320 40L324 8", 14], ["M316 40L319 11", 11], ["M312 40L314 15", 10.5], ["M308 41L309 20", 10], ["M303 43L303 27", 10]] };
  var D = null, NORMS = {}, c = null, U = null, run = 0;
  function study() { return c.studies[U.si]; }
  function known(x) { return typeof x === "number" && isFinite(x); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function nerveName(k) { return S[k] ? s(S[k]) : k; }
  function studyName(st) { return s(S.name, { s: s(st.side === "L" ? S.Lf : S.R), n: nerveName(st.nerve), k: s(S[st.kind]) }); }
  // The far ulnar and peroneal points are used when the distance shows that the study crossed the elbow or the knee.
  function place(st) {
    var a = AT[st.nerve + "-" + (st.kind === "sensory" ? "sensory" : "motor")] || AT["median-motor"], far = a.far && (st.nerve === "ulnar" && st.distMm > 280 || st.nerve === "peroneal" && st.distMm > 350);
    return { a: a, d: a.d, p: st.kind === "motor" ? (far ? a.far : a.p) : null, r: a.r };
  }
  function lanes(st) { return st.kind === "motor" ? ["dist", "prox"] : ["dist"]; }
  function has(st, site) { return st.kind === "motor" ? (site === "prox" ? known(st.proxLat) && st.ampProx > 0 : known(st.dml) && st.ampDist > 0) : known(st.onset) && st.uv > 0; }
  function sizeOf(st, site) { return st.kind === "sensory" ? st.uv : site === "prox" ? st.ampProx : st.ampDist; }
  function unit(st) { return st.kind === "sensory" ? " uV" : " mV"; }

  /* ---------- the limb ---------- */
  function limb(st) {
    var w = place(st), leg = /^leg/.test(w.a.view), flip = (st.side === "L") !== (w.a.view === "armD" || w.a.view === "legM"), x0 = w.a.box || 0, W = 360, H = leg ? 142 : 134, k, y = leg ? -4 : 8;
    function mx(x) { return flip ? 2 * x0 + (W - x0) - x : x; }
    function skin(cls, more) { return leg ? '<path class="' + cls + '" d="' + (w.a.view === "legM" ? LEG.replace("38C300 28 328 24 331 36", "32C300 14 306 3 316 3C328 3 333 16 331 34") : LEG) + '" stroke-width="' + more + '"/>' : '<path class="' + cls + '" d="' + ARM.body + '" stroke-width="' + more + '"/>' + ARM.fingers.map(function (f) { return '<path class="' + cls + ' ln" d="' + f[0] + '" stroke-width="' + (f[1] + more) + '"/>'; }).join(""); }
    var line = function (d) { return '<path class="cr" d="' + d + '"/>'; }, back = w.a.view === "armD";
    var marks = leg ? line("M14 48Q28 52 32 66Q26 78 12 78") + '<circle class="cr" cx="' + (w.a.view === "legM" ? 279 : 281) + '" cy="86" r="7"/>' + (w.a.view === "legL" ? '<circle class="cr" cx="46" cy="88" r="7"/>' + "" : line("M305 15Q311 14 311 7M330 24Q322 27 327 34")) + line("M296 110Q312 104 326 96")
      : back ? line("M88 52Q96 66 88 80") + line("M228 50Q231 65 228 80") + ["M328 85L337 90L327 95", "M338 66L347 71L338 76", "M330 48L339 52L331 57", "M311 32L319 35L313 40", "M283 111L294 118L286 122"].map(line).join("") + line("M278 80Q283 83 279 87M281 66Q286 70 281 74M279 53Q284 56 280 60")
      : line("M94 46Q101 65 94 86") + line("M228 49Q232 65 228 82") + line("M240 86Q264 84 262 60") + line("M272 78Q282 66 276 50");
    function pt(p, n) { var x = mx(p[0]); return '<g class="nn-tap" data-act="nnshock" data-site="' + (n === 2 ? "prox" : "dist") + '"><circle class="nn-hit" cx="' + x + '" cy="' + p[1] + '" r="30"/><circle class="nn-pt' + (U.fired[U.si + (n === 2 ? "prox" : "dist")] ? " on" : "") + '" cx="' + x + '" cy="' + p[1] + '" r="11"/><text x="' + x + '" y="' + (p[1] + 4.5) + '">' + n + "</text></g>"; }
    k = s(S[w.a.view], { s: s(st.side === "L" ? S.Lf : S.R) });
    return '<figure class="nn-limb"><svg viewBox="' + x0 + " " + y + " " + (W - x0) + " " + H + '" role="img" aria-label="' + esc(k) + '"><g' + (flip ? ' transform="translate(' + (W + x0) + ' 0) scale(-1 1)"' : "") + ">" + skin("ol", 3) + skin("sk", 0) + (TOES[w.a.view] ? TOES[w.a.view].map(function (f) { return '<path class="ol ln" d="' + f[0] + '" stroke-width="' + (f[1] + 3) + '"/><path class="sk ln" d="' + f[0] + '" stroke-width="' + f[1] + '"/>'; }).join("") + '<path class="sk ln" d="M306 55L318 53" stroke-width="16"/>' : "") + marks + '<path class="nn-course" d="' + w.a.path + '"/></g>' +
      '<rect class="nn-rec" x="' + (mx(w.r[0]) - 8) + '" y="' + (w.r[1] - 8) + '" width="16" height="16" rx="3"/>' + (w.p ? pt(w.p, 2) : "") + pt(w.d, 1) + "</svg><figcaption>" + esc(k) + "</figcaption></figure>";
  }

  /* ---------- the graph ---------- */
  var HEAD = 20, GRIP = 44, WAVE = 92, FOOT = 40, X0 = 46;
  function sweep(st) { return st.kind === "sensory" ? 10 : Math.max(15, Math.ceil((Math.max(st.proxLat || 0, st.dml || 0) + Math.max(st.durProx || 0, st.durDist || 0) * 1.35) / 5) * 5); }
  function setup(H) {
    var cv = $("nnWave"), W = cv.clientWidth || 340, dpr = Math.max(1, G.devicePixelRatio || 1), css = G.getComputedStyle(cv), q = cv.getContext("2d");
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.style.height = H + "px"; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    function col(n) { return css.getPropertyValue(n).trim(); }
    q.setTransform(dpr, 0, 0, dpr, 0, 0); q.fillStyle = col("--ot-plate"); q.fillRect(0, 0, W, H); q.textBaseline = "middle"; q.lineJoin = "round";
    return { q: q, W: W, ink: col("--sp-text"), mut: col("--sp-mut"), acc: col("--sp-acc"), font: function (w) { return w + " 12px 'Inter', system-ui, sans-serif"; } };
  }
  function nice(v, list) { var out = list[0]; list.forEach(function (x) { if (x <= v) out = x; }); return out; }
  function draw(prog) {
    var st = study(); if (!$("nnWave")) return; if (st.kind === "rns") return drawRns(prog);
    var ls = lanes(st), LH = HEAD + GRIP + WAVE, g = setup(ls.length * LH + FOOT), q = g.q, ms = sweep(st), x1 = g.W - 24, m = M(), w = place(st), top = Math.max.apply(null, ls.map(function (l) { return has(st, l) ? sizeOf(st, l) : 0; })), full = Math.max(top, st.kind === "sensory" ? 5 : 1), px = 62 / full, mark = nice(full, [0.5, 1, 2, 5, 10, 20, 50]), step = ms > 20 ? 5 : ms > 10 ? 2.5 : 2, bottom = ls.length * LH, t, x;
    function X(v) { return X0 + v / ms * (x1 - X0); }
    q.lineWidth = 1; q.font = g.font(500); q.textAlign = "center";
    for (t = 0; t <= ms + 0.01; t += step) { x = Math.round(X(t)) + 0.5; q.strokeStyle = g.mut; q.globalAlpha = 0.18; q.beginPath(); q.moveTo(x, HEAD); q.lineTo(x, bottom); q.stroke(); q.globalAlpha = 1; if (step !== 2.5 || t % 5 === 0) { q.fillStyle = g.mut; q.fillText(String(t), x, bottom + 11); } }
    q.fillStyle = g.mut; q.fillText(s(S.ms), (X0 + x1) / 2, bottom + 29);
    ls.forEach(function (l, i) {
      var y0 = i * LH, base = y0 + HEAD + GRIP + 68, fired = U.fired[U.si + l], got = has(st, l), nm = (i + 1) + "  " + s(S[(l === "prox" ? w.p : w.d)[2]]), size = r1(sizeOf(st, l)) + unit(st), cal = U.cal[U.si + l] || 0;
      q.textAlign = "left"; q.font = g.font(650); q.fillStyle = g.ink; q.fillText(nm, 10, y0 + 12);
      q.textAlign = "right"; q.font = g.font(500); q.fillStyle = g.mut; q.fillText(!fired ? s(S.wait) : !got ? s(S.none) : st.kind === "motor" ? s(S.lasts, { a: size, d: l === "prox" ? st.durProx : st.durDist }) : size, g.W - 12, y0 + 12);
      // Size scale on the left, the same for both sites.
      q.strokeStyle = g.mut; q.globalAlpha = 0.6; q.lineWidth = 1; q.beginPath(); q.moveTo(X0 + 0.5, base); q.lineTo(X0 + 0.5, base - mark * px); q.moveTo(X0 - 4, base + 0.5); q.lineTo(x1, base + 0.5); q.moveTo(X0 - 4, Math.round(base - mark * px) + 0.5); q.lineTo(X0, Math.round(base - mark * px) + 0.5); q.stroke(); q.globalAlpha = 1;
      q.textAlign = "right"; q.font = g.font(500); q.fillText(mark + unit(st), X0 - 5, base - mark * px); q.fillText("0", X0 - 7, base);
      if (fired) {
        var pts = m.wave(st, l, ms, 600), cut = U.anim === l ? Math.max(2, Math.floor(600 * prog)) : 600; q.strokeStyle = g.ink; q.lineWidth = 2; q.beginPath();
        pts.slice(0, cut).forEach(function (p, k) { if (k) q.lineTo(X(p.t), base - p.v * px); else q.moveTo(X(p.t), base); }); q.stroke();
        if (got) { q.strokeStyle = g.acc; q.fillStyle = g.acc; q.lineWidth = 1.5; q.beginPath(); q.moveTo(X(cal), y0 + HEAD + 32); q.lineTo(X(cal), base + 16); q.stroke(); q.textAlign = X(cal) > g.W - 90 ? "right" : "left"; q.font = g.font(650); q.fillText(cal.toFixed(1) + " ms", X(cal) + (q.textAlign === "left" ? 16 : -16), y0 + HEAD + 13); }
      }
      if (i) { q.strokeStyle = g.mut; q.globalAlpha = 0.3; q.lineWidth = 1; q.beginPath(); q.moveTo(0, y0 + 0.5); q.lineTo(g.W, y0 + 0.5); q.stroke(); q.globalAlpha = 1; }
      var inp = G.document.querySelector('[data-cal="' + (l === "prox" ? "b" : "a") + '"]'); if (inp) { inp.hidden = !fired || !got; inp.style.left = X0 - 25 + "px"; inp.style.width = x1 - X0 + 50 + "px"; inp.style.top = y0 + HEAD - 11 + "px"; /* the 50 px thumb sits centred on the axis */ }
    });
  }
  function drawRns(prog) {
    var st = study(), like = c.studies.filter(function (x) { return x.kind === "motor" && x.nerve === st.nerve && x.side === st.side; })[0] || { dml: 3, durDist: 5 }, sets = [[st.amps, s(S.rest, { n: st.hz })]].concat(st.after ? [[st.after, s(S.after)]] : []), LH = 146, g = setup(sets.length * LH), q = g.q, max = Math.max.apply(null, st.amps.concat(st.after || [])), n = st.amps.length, cell = (g.W - 20) / n, fired = U.fired[U.si + "dist"];
    sets.forEach(function (z, r) {
      var base = r * LH + 106, top = 62 / max, first = base - z[0][0] * top;
      q.textAlign = "left"; q.font = g.font(650); q.fillStyle = g.ink; q.fillText(z[1], 10, r * LH + 14);
      if (!fired) { q.textAlign = "right"; q.font = g.font(500); q.fillStyle = g.mut; if (!r) q.fillText(s(S.wait), g.W - 10, r * LH + 14); return; }
      q.strokeStyle = g.mut; q.globalAlpha = 0.7; q.lineWidth = 1; q.setLineDash([3, 4]); q.beginPath(); q.moveTo(10, first); q.lineTo(10 + cell * z[0].length, first); q.stroke(); q.setLineDash([]); q.globalAlpha = 1;
      z[0].forEach(function (a, i) {
        if (prog < 1 && i >= prog * n) return;
        var x = 10 + i * cell, pts = M().wave({ kind: "motor", dml: 1, ampDist: a, durDist: like.durDist || 5, proxLat: 0, ampProx: 0 }, "dist", (like.durDist || 5) * 2.2 + 1, 60), T1 = pts[59].t;
        q.strokeStyle = g.ink; q.lineWidth = 1.8; q.beginPath(); pts.forEach(function (p, k) { var px = x + p.t / T1 * (cell - 3), py = base - p.v * top; if (k) q.lineTo(px, py); else q.moveTo(px, py); }); q.stroke();
        q.textAlign = "center"; q.font = g.font(500); q.fillStyle = g.mut; q.fillText(String(i + 1), x + cell / 2, base + 30); if (cell > 26) { q.fillStyle = g.ink; q.fillText(a.toFixed(1), x + cell * 0.4, base - a * top - 13); }
      });
    });
  }
  function animate(site) {
    var me = ++run, t0 = null; U.anim = site;
    if (L.reduced()) { U.anim = null; draw(1); return; }
    draw(0);
    G.requestAnimationFrame(function step(t) { if (me !== run || !$("nnWave")) return; if (t0 == null) t0 = t; var p = Math.min(1, (t - t0) / 500); if (p >= 1) U.anim = null; draw(p); if (p < 1) G.requestAnimationFrame(step); });
  }

  /* ---------- the study panel ---------- */
  function speedHtml() {
    var st = study(), a = U.cal[U.si + "dist"] || 0, b = U.cal[U.si + "prox"] || 0, two = st.kind === "motor", real = M().cv(st), out;
    if (!lanes(st).every(function (l) { return has(st, l); }) && lanes(st).every(function (l) { return U.fired[U.si + l]; })) return "<p>" + h(S.spNone) + "</p>";
    if (!a || two && !b) return "<p>" + h(lanes(st).every(function (l) { return U.fired[U.si + l]; }) ? S.spSet : two ? S.spWait2 : S.spWait1) + "</p>";
    if (two && r1(b - a) <= 0) return "<p>" + h(S.spOrder) + "</p>";
    var d = two ? r1(b - a) : a;
    out = (two ? "<p>" + h(S.sub, { a: a.toFixed(1), b: b.toFixed(1), d: d.toFixed(1) }) + "</p>" : "") + "<p><b>" + h(S.div, { m: st.distMm, d: d.toFixed(1), v: r1(st.distMm / d).toFixed(1) }) + "</b></p>";
    return out + (real == null ? "" : '<p class="nn-rep">' + h(S.rep, { v: real.toFixed(1) }) + "</p>");
  }
  function panel() {
    var st = study(), w = place(st), m = M(), rns = st.kind === "rns", on = U.fired[U.si + "dist"], right = "", d;
    var btn = function (n, p, site) { return '<button type="button" class="nn-shock' + (U.fired[U.si + site] ? " on" : "") + '" data-act="nnshock" data-site="' + site + '"><i aria-hidden="true">' + n + "</i><span>" + (rns ? h(S.many, { n: st.amps.length }) : h(S.shockAt, { n: n, p: s(S[p[2]]) })) + "</span></button>"; };
    if (rns) { if (on) { d = m.decrement(st.amps); right = '<div class="nn-speed" role="status"><p><b>' + h(d > 0 ? S.dec : S.decUp, { n: d }) + "</b></p>" + (st.after ? "<p><b>" + h(S.inc, { n: m.increment(st.amps[0], st.after) }) + "</b></p>" : "") + "</div>"; } }
    else right = '<p class="nn-how">' + h(S.calHow) + '</p><div class="nn-speed"><h3>' + h(S.spH) + '</h3><div id="nnSpeed" role="status">' + speedHtml() + "</div></div>";
    return '<div class="nn-left">' + limb(st) + '<div class="nn-shocks">' + btn(1, w.d, "dist") + (w.p ? btn(2, w.p, "prox") : "") + '</div><p class="nn-recl"><i aria-hidden="true"></i>' + h(S.rec, { p: s(S[w.r[2]]) }) + "</p></div>" +
      '<div class="nn-right">' + REAL.html('<div class="nn-graph"><canvas id="nnWave" class="nn-wave" role="img" aria-label="' + h(S.wave) + ", " + esc(studyName(st)) + '"></canvas>' + (rns ? "" : lanes(st).map(function (l) { return '<input type="range" hidden min="0" max="' + sweep(st) + '" step="0.1" value="' + (U.cal[U.si + l] || 0) + '" data-cal="' + (l === "prox" ? "b" : "a") + '" aria-label="' + h(S.cal, { p: s(S[(l === "prox" ? w.p : w.d)[2]]) }) + '">'; }).join("")) + "</div>", { key: "nerve-wave", lab: "nerve", id: c.id, tab: "wave", side: c.side, done: U.chosen != null, part: S.realP, note: S.realNote, tested: true, wide: true }) + right + "</div>";
  }
  function paintPanel() { $("nnPanel").innerHTML = panel(); draw(1); wire(); }
  function wire() {
    [].forEach.call(G.document.querySelectorAll("[data-cal]"), function (inp) {
      function say() { inp.setAttribute("aria-valuetext", (+inp.value).toFixed(1) + " ms"); }
      say(); inp.addEventListener("input", function () { U.cal[U.si + (inp.getAttribute("data-cal") === "a" ? "dist" : "prox")] = +inp.value; say(); draw(1); $("nnSpeed").innerHTML = speedHtml(); });
    });
  }

  /* ---------- results ---------- */
  function results() {
    var m = M();
    return '<div class="nn-tables">' + c.studies.filter(function (x) { return x.kind !== "rns"; }).map(function (x) {
      var N = NORMS[x.kind] && NORMS[x.kind][x.nerve] || {}, f = m.flags(x, NORMS), v = m.cv(x), mot = x.kind === "motor", dr = mot ? m.drop(x).amp : null, rows;
      function row(name, val, u, lim, key, upper, note) {
        var bad = f.indexOf(key) >= 0;
        return "<tr" + (bad ? ' class="bad"' : "") + '><th scope="row">' + name + "</th><td>" + (val == null ? h(key === "f" ? S.notRec : S.none) : r1(val) + u + (note ? " <small>" + note + "</small>" : "")) + (bad ? ' <span class="nn-flag">' + h(upper ? S.high : S.low) + "</span>" : "") + "</td><td>" + (known(lim) ? h(upper ? S.max : S.min, { n: lim + u }) : h(S.noLim)) + "</td></tr>";
      }
      rows = mot ? row(h(S.rLat), known(x.dml) ? x.dml : null, " ms", N.dmlMax, "dml", true) + row(h(S.rAmpAt, { n: 1 }), x.ampDist > 0 ? x.ampDist : null, " mV", N.ampMin, "amp") + row(h(S.rAmpAt, { n: 2 }), x.ampProx > 0 ? x.ampProx : null, " mV", null, "x", false, dr ? h(dr > 0 ? S.less : S.more, { n: Math.abs(dr) }) : "") + row(h(S.rCv), v, " m/s", N.cvMin, "cv") + row(h(S.rF), known(x.f) ? x.f : null, " ms", N.fMax, "f", true)
        : row(h(S.rPeak), known(x.peak) ? x.peak : null, " ms", N.peakMax, "peak", true) + row(h(S.rAmp), x.uv > 0 ? x.uv : null, " uV", N.ampMin, "amp") + row(h(S.rCv), v, " m/s", N.cvMin, "cv");
      return '<table class="nn-table"><caption>' + esc(studyName(x)) + '</caption><thead class="sp-sr"><tr><th scope="col">' + h(S.what) + '</th><th scope="col">' + h(S.val) + '</th><th scope="col">' + h(S.limit) + "</th></tr></thead><tbody>" + rows + "</tbody></table>";
    }).join("") + "</div>";
  }
  function optsHtml(opts, chosen) {
    return '<div class="ol-opts" role="group">' + opts.map(function (o) {
      var on = chosen === o.id, cls = chosen == null ? "" : o.correct ? " ok" : on ? " no" : " off";
      return '<button type="button" class="ol-opt' + cls + '" data-act="nnans" data-o="' + esc(o.id) + '"' + (chosen == null ? "" : ' aria-disabled="true"') + '><span class="ol-opt-h">' + esc(I.t(o.text)) + (chosen == null || !(o.correct || on) ? "" : '<span class="ol-tag">' + (o.correct ? ico("check") + h("right") : h("notRight")) + "</span>") + "</span>" + (chosen != null && (o.correct || on) && o.feedback ? '<span class="ol-opt-n">' + esc(I.t(o.feedback)) + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  }
  function show(focus) {
    var nx = L.nextOf(D, c.id);
    var html = '<p class="nn-story">' + esc(I.t(c.story)) + '</p><p class="nn-skin">' + h(S.skin, { n: c.skinC }) + '</p><h2 class="sp-h2">' + h(S.study) + '</h2><div class="nn-studies" role="group" aria-label="' + h(S.study) + '">' + c.studies.map(function (x, i) { return '<button type="button" data-act="nnstudy" data-v="' + i + '" aria-pressed="' + (i === U.si) + '">' + esc(studyName(x)) + "</button>"; }).join("") + '</div><div id="nnPanel" class="nn-panel">' + panel() + "</div>" +
      '<h2 class="sp-h2">' + h(S.tableH) + "</h2>" + results() + '<p class="nn-note">' + h(S.p1) + '</p><h2 class="ol-q">' + esc(I.t(c.ask.q)) + "</h2>" + optsHtml(c.ask.options, U.chosen);
    if (U.chosen != null) html += '<h3 class="nl-h3">' + h(S.whyH) + '</h3><p class="ol-p">' + esc(I.t(c.why)) + '</p><h3 class="nl-h3">' + h(S.trapH) + '</h3><p class="ol-p">' + esc(I.t(c.trap)) + '</p><div class="ol-btns nn-btns">' + (nx ? '<button type="button" class="sp-btn pri" data-act="nncase" data-t="' + nx.id + '">' + h("next") + "</button>" : "") + (c.lesson ? L.lessonBtn(c.lesson) : "") + '<button type="button" class="sp-btn sec" data-act="nncase" data-t="' + c.id + '">' + h("again") + "</button></div>" + L.sources(c.sources);
    L.screen({ view: "nnc", title: s(S.patient, { n: D.indexOf(c) + 1 }), sub: L.who(c), again: function () { show(focus); }, focus: focus, backLabel: s("allCases"), back: toList, html: html });
    draw(1); wire();
  }
  function toList() { list('[data-act=nncase][data-t="' + c.id + '"]'); }
  G.addEventListener("resize", function () { if ($("nnWave")) draw(1); });
  A.nnshock = function (b) {
    var site = b.getAttribute("data-site"), x; U.fired[U.si + site] = 1; REAL.show("nerve-wave", false); $("nnPanel").innerHTML = panel(); wire(); I.haptic("light"); animate(site);
    x = G.document.querySelector('.nn-shock[data-site="' + site + '"]'); if (x) x.focus({ preventScroll: true });
  };
  A.nnstudy = function (b) { U.si = +b.getAttribute("data-v"); run++; U.anim = null; [].forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); paintPanel(); };
  A.nnans = function (b) { if (U.chosen != null) return; U.chosen = b.getAttribute("data-o"); L.record("nerve", c.id, c.ask.options.filter(function (o) { return o.id === U.chosen; })[0].correct === true); show('[data-act=nnans][data-o="' + U.chosen + '"]'); };
  function open(id) { L.withData("nnl", s(S.title), ["nerve/cases.json", "nerve/norms.json"], function (d, n) { D = d.cases; NORMS = n; if (!M()) return; REAL.load("real.json").then(function () { if (!host.isOpen()) return; if (id) start(id); else list(); }); }, function () { L.toLabs("nerve"); }); }
  function list(focus) { L.screen({ view: "nnl", title: s(S.title), again: list, back: function () { L.toLabs("nerve"); }, focus: focus, html: '<p class="ol-lede">' + h(S.intro) + '</p><p class="nn-note">' + h(S.p1) + "</p>" + L.caseList("nerve", D, { act: "nncase", name: function (x) { return s(S.patient, { n: D.indexOf(x) + 1 }); }, line: function (x) { return L.who(x) + ". " + I.t(x.hook); } }) }); }
  A.nncase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) { c = D.filter(function (x) { return x.id === id; })[0]; if (!c) return list(); run++; U = { si: 0, fired: {}, cal: {}, chosen: null, anim: null }; show(); }
  L.add({ id: "nerve", title: S.title, line: S.line, count: 16, open: open, thumb: '<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M6 46h14c6 0 7-28 14-28s8 38 14 38 5-10 18-10" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>' });
})(typeof window !== "undefined" ? window : this);
