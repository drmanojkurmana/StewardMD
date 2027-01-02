/* Otós Hearing Lab: a patient, an audiometer, tuning forks and a tympanometer. ES5. Every answer comes from
   otos-models/hearing.js, so the tests always agree with each other. Cases: otos/hearing/cases.json.
   The learner finds thresholds by hand or asks for the plain (unmasked) run, then has to spot and mask the points that
   another ear is answering for. Right is red and left is blue only on the audiogram and the ear controls. */
(function (G) {
  "use strict";
  var host = G.OTOS, L = host && host._labs;
  if (!L) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, T = L.T, s = L.s, h = L.h, K = I.KEYS;
  function M() { return G.OTOS_MODELS && G.OTOS_MODELS.hearing; }
  var S = {
    title: T("Hearing Lab", "श्रवण लैब"), line: T("Test an ear, mask the other, read the audiogram", "एक कान जाँचें, दूसरे को मास्क करें, ऑडियोग्राम पढ़ें"),
    intro: T("Each patient has two ears with fixed hearing. Find it with forks, tones and noise.", "हर मरीज़ के दोनों कानों का सुनना तय है। फ़ोर्क, टोन और नॉइज़ से उसे खोजें।"),
    caseN: T("Patient {n}", "मरीज़ {n}"), listTitle: T("Hearing Lab", "श्रवण लैब"),
    story: T("History", "इतिहास"), forks: T("Forks", "फ़ोर्क"), tones: T("Tones", "टोन"), tymp: T("Tymp", "टिम्प"), ans: T("Answer", "उत्तर"),
    R: T("Right", "दायाँ"), L: T("Left", "बायाँ"), rEar: T("Right ear", "दायाँ कान"), lEar: T("Left ear", "बायाँ कान"),
    otoscopy: T("Otoscopy", "ओटोस्कोपी"), next1: T("Test with a tuning fork", "ट्यूनिंग फ़ोर्क से जाँचें"), next2: T("Go to the audiometer", "ऑडियोमीटर पर जाएँ"), next3: T("Run the tympanogram", "टिम्पेनोग्राम करें"), next4: T("Make the diagnosis", "निदान करें"),
    fork: T("512 Hz fork", "512 Hz फ़ोर्क"), rinne: T("Rinne", "रिने (Rinne)"), weber: T("Weber", "वेबर (Weber)"), abc: T("Absolute bone conduction", "एब्सोल्यूट बोन कंडक्शन"),
    place: T("Choose where to put the fork", "चुनें कि फ़ोर्क कहाँ रखना है"),
    positive: T("Louder in front of the ear. Rinne positive.", "कान के सामने ज़्यादा तेज़। Rinne पॉज़िटिव।"), negative: T("Louder on the bone. Rinne negative.", "हड्डी पर ज़्यादा तेज़। Rinne नेगेटिव।"),
    fneg: T("Louder on the bone. Rinne reads negative. Is this ear hearing it, or the other one?", "हड्डी पर ज़्यादा तेज़। Rinne नेगेटिव दिखता है। यह कान सुन रहा है, या दूसरा?"), noresp: T("Not heard in either place.", "दोनों जगह नहीं सुना।"),
    wC: T("Heard in the middle.", "बीच में सुना।"), wR: T("Heard in the right ear.", "दाएँ कान में सुना।"), wL: T("Heard in the left ear.", "बाएँ कान में सुना।"),
    abcN: T("Same as the examiner.", "जाँचने वाले के बराबर।"), abcRd: T("Stops before the examiner's.", "जाँचने वाले से पहले बंद।"),
    air: T("Air", "वायु (AC)"), bone: T("Bone", "अस्थि (BC)"), freq: T("Frequency", "आवृत्ति"), level: T("Tone level", "टोन स्तर"), noise: T("Noise in the {e} ear", "{e} कान में नॉइज़"), noiseOff: T("Off", "बंद"),
    down: T("Quieter by 10 dB", "10 dB धीमा"), up: T("Louder by 5 dB", "5 dB तेज़"), present: T("Play tone", "टोन बजाएँ"), heard: T("Heard", "सुना"), silent: T("No response", "कोई उत्तर नहीं"), ready: T("Ready", "तैयार"),
    plot: T("Plot {l} dB", "{l} dB लिखें"), plotNone: T("Plot no response", "कोई उत्तर नहीं लिखें"), plain: T("Fill in the unmasked run", "बिना मास्किंग वाली जाँच भरें"), rub: T("Clear", "मिटाएँ"),
    phones: T("Headphones", "हेडफ़ोन"), inserts: T("Insert phones", "इन्सर्ट फ़ोन"),
    needs: T("{n} points may belong to the other ear. Mask them.", "{n} बिंदु दूसरे कान के हो सकते हैं। उन्हें मास्क करें।"), needs1: T("1 point may belong to the other ear. Mask it.", "1 बिंदु दूसरे कान का हो सकता है। उसे मास्क करें।"), noNeed: T("Every plotted point stands without more masking.", "लिखे गए सभी बिंदु और मास्किंग के बिना सही हैं।"),
    goto: T("Go to {e} {r}, {f} Hz", "{e} {r}, {f} Hz पर जाएँ"), rule1: T("The two ears differ by {a} dB or more in air, so the better ear can hear this tone through the skull.", "वायु में दोनों कानों का अंतर {a} dB या ज़्यादा है, इसलिए बेहतर कान खोपड़ी से यह टोन सुन सकता है।"),
    rule2: T("Bone is 10 dB or more better than air here. A bone tone reaches both ears, so noise must keep the other ear busy.", "यहाँ बोन वायु से 10 dB या ज़्यादा बेहतर है। बोन टोन दोनों कानों तक जाता है, इसलिए नॉइज़ से दूसरे कान को व्यस्त रखना होगा।"),
    rule3: T("The best bone level is {a} dB or more better than this air level, so the other cochlea may be answering.", "सबसे अच्छा बोन स्तर इस वायु स्तर से {a} dB या ज़्यादा बेहतर है, इसलिए दूसरा कॉक्लिया उत्तर दे रहा हो सकता है।"),
    climb: T("Threshold as the noise rises", "नॉइज़ बढ़ने पर थ्रेशोल्ड"), climbAct: T("Raise the noise step by step", "नॉइज़ को धीरे-धीरे बढ़ाएँ"),
    plateau: T("Flat from {a} to {b} dB of noise: a plateau. The true threshold is {l} dB.", "{a} से {b} dB नॉइज़ तक सपाट: प्लेटो। असली थ्रेशोल्ड {l} dB है।"), plateauNone: T("Flat from {a} to {b} dB of noise with no response: this ear does not hear the tone.", "{a} से {b} dB नॉइज़ तक कोई उत्तर नहीं: यह कान टोन नहीं सुनता।"),
    dilemma: T("No plateau. Noise loud enough to cover the other ear crosses back to this one: a masking dilemma. Try insert phones.", "कोई प्लेटो नहीं। दूसरे कान को ढकने वाला नॉइज़ इसी कान में लौट आता है: मास्किंग डिलेमा। इन्सर्ट फ़ोन आज़माएँ।"),
    usePl: T("Plot the plateau", "प्लेटो लिखें"), agName: T("Audiogram, {e}: {l}", "ऑडियोग्राम, {e}: {l}"), sound: T("Sound", "ध्वनि"), key: T("Key", "संकेत"), masked: T("masked", "मास्क किया"),
    pressure: T("Ear canal pressure, daPa", "कान की नली का दबाव, daPa"), ecv: T("Canal volume", "नली का आयतन"), peak: T("Peak", "शिखर"), comp: T("Compliance", "कम्प्लायंस"), reflex: T("Stapedial reflex", "स्टेपीडियल रिफ़्लेक्स"), sds: T("Speech score", "स्पीच स्कोर"),
    type: T("Which type is this?", "यह किस प्रकार का है?"), none: T("none", "नहीं"), present2: T("present", "मौजूद"), absent: T("absent", "अनुपस्थित"), elevated: T("elevated", "बढ़ा हुआ"), decay: T("decays", "घटता है"),
    typeOk: T("Type {t}.", "प्रकार {t}।"), typeNo: T("It is type {t}.", "यह प्रकार {t} है।"),
    q: T("What is the diagnosis?", "निदान क्या है?"), truth: T("True hearing in each ear", "हर कान का असली सुनना"), score: T("You plotted {n} points. {r} match the ear's true hearing.", "आपने {n} बिंदु लिखे। {r} कान के असली सुनने से मेल खाते हैं।"),
    shadow: T("{n} were the other ear answering (a shadow curve).", "{n} दूसरे कान के उत्तर थे (शैडो कर्व)।"), noPlot: T("You answered without an audiogram. Go back and test to see how it fits.", "आपने ऑडियोग्राम के बिना उत्तर दिया। देखने के लिए वापस जाकर जाँचें।"),
    guide: T("Guide me", "मुझे बताते चलें"), manual: T("Set it myself", "मैं खुद सेट करूँगा"),
    stepOf: T("Step {a} of 3", "3 में से चरण {a}"), stAir: T("Air: tones through headphones", "वायु: हेडफ़ोन से टोन"), stBone: T("Bone: tones through the skull", "अस्थि: खोपड़ी से टोन"), stMask: T("Noise: check the doubtful points", "नॉइज़: संदिग्ध बिंदु जाँचें"),
    whyAir: T("Air tests the whole ear, from the canal to the nerve.", "वायु जाँच पूरे कान को परखती है, नली से नस तक।"), whyBone: T("Bone skips the outer and middle ear and tests the inner ear. Without noise, both inner ears can hear it.", "अस्थि जाँच बाहरी और मध्य कान को छोड़कर भीतरी कान को परखती है। बिना नॉइज़ के दोनों भीतरी कान इसे सुन सकते हैं।"),
    cnt: T("{a} of {b} tones done", "{b} में से {a} टोन पूरे"), cntM: T("{a} points left to check", "{a} बिंदु जाँचने बाकी"),
    gStart: T("Play the tone and watch for a raised hand.", "टोन बजाएँ और देखें कि मरीज़ हाथ उठाता है या नहीं।"), gHeard: T("Heard at {l} dB. Try 10 dB quieter.", "{l} dB पर सुना। 10 dB धीमा करके देखें।"), gUp: T("Heard at {l} dB. Go 10 dB quieter, then climb back to check it once more.", "{l} dB पर सुना। 10 dB धीमा करें, फिर एक बार और जाँचने के लिए बढ़ाएँ।"),
    gSilent: T("Not heard at {l} dB. Try {d} dB louder.", "{l} dB पर नहीं सुना। {d} dB तेज़ करके देखें।"), gEdge: T("{l} dB again, to be sure.", "पक्का करने के लिए {l} dB फिर से।"),
    gDone: T("Threshold found: {l} dB. It is the quietest level heard at least twice, and at least half the time, while going up.", "थ्रेशोल्ड मिला: {l} dB। यह बढ़ाते हुए कम से कम दो बार, और कम से कम आधी बार, सुना गया सबसे धीमा स्तर है।"), gNone: T("Not heard even at {l} dB, the loudest this tone goes.", "{l} dB पर भी नहीं सुना, यह टोन इससे तेज़ नहीं जाता।"),
    gPlay: T("Play {l} dB", "{l} dB बजाएँ"), gPlot: T("Plot it, next tone", "इसे लिखें, अगला टोन"), rest: T("Do the rest for me", "बाकी मेरे लिए भर दें"),
    mWhy: T("A loud air tone, or any bone tone, can cross the skull, so the other ear may have answered. Noise in the other ear keeps it busy.", "तेज़ वायु टोन, या कोई भी अस्थि टोन, खोपड़ी पार कर सकता है, इसलिए उत्तर दूसरे कान ने दिया हो सकता है। दूसरे कान में नॉइज़ उसे व्यस्त रखता है।"),
    mGo: T("Add noise and test again", "नॉइज़ देकर फिर जाँचें"), mPlot: T("Plot it, next point", "इसे लिखें, अगला बिंदु"), mSkip: T("Leave it unproven and go on", "इसे बिना पुष्टि छोड़कर आगे बढ़ें"),
    fin: T("The audiogram is finished.", "ऑडियोग्राम पूरा हो गया।"), finHow: T("Compare the two lines of each ear. Both in the shaded band: normal. Only air down: the outer or middle ear is blocking sound. Both down together: the inner ear or nerve. Both down, with bone 15 dB or more better than air: a mix of the two.", "हर कान की दोनों रेखाएँ मिलाएँ। दोनों रंगी पट्टी में: सामान्य। केवल वायु नीचे: बाहरी या मध्य कान आवाज़ रोक रहा है। दोनों साथ नीचे: भीतरी कान या नस। दोनों नीचे, और अस्थि वायु से 15 dB या ज़्यादा बेहतर: दोनों का मेल।"),
    how: T("How to read this chart", "यह चार्ट कैसे पढ़ें"), how1: T("Left to right: low tones to high tones. Top to bottom: soft to loud. A point lower down means the ear needs a louder sound.", "बाएँ से दाएँ: निचले सुर से ऊँचे सुर। ऊपर से नीचे: धीमी से तेज़ आवाज़। नीचे का बिंदु यानी कान को ज़्यादा तेज़ आवाज़ चाहिए।"), how2: T("The shaded band, above the 20 dB line, is normal hearing.", "रंगी पट्टी, 20 dB की रेखा से ऊपर, सामान्य सुनना है।"),
    kAir: T("Air", "वायु"), kBone: T("Bone", "अस्थि"), kMask: T("With noise", "नॉइज़ के साथ"), kNo: T("Not heard", "नहीं सुना"), band: T("Normal", "सामान्य"), tapPlot: T("Tap the chart to choose a tone and level.", "टोन और स्तर चुनने के लिए चार्ट पर टैप करें।"),
    pta: T("Average {d} dB, {t}", "औसत {d} dB, {t}"), sensorineural: T("sensorineural loss", "सेंसरीन्यूरल हानि"), conductive: T("conductive loss", "कंडक्टिव हानि"), mixed: T("mixed loss", "मिश्रित हानि"), normal: T("normal", "सामान्य")
  };
  var D = null, c = null, U = null;   // data, case, and the learner's state for it

  /* ---------- sound (optional): a quiet tone in one ear; levels on a phone are not calibrated ---------- */
  var AC = null;
  function beep(f, ear, ms) {
    if (!U || !U.sound) return;
    var v = Math.max(0.003, Math.min(0.12, 0.06 * Math.pow(10, ((U.guide && U.run && U.tab === "tones" ? U.run.level : U.level) - 60) / 40))); // louder and softer can be heard, not measured
    try { if (G.navigator.audioSession) G.navigator.audioSession.type = "ambient"; } catch (e1) {} // mixes with the doctor's music
    try {
      AC = AC || new (G.AudioContext || G.webkitAudioContext)();
      var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime, p = AC.createStereoPanner ? AC.createStereoPanner() : null;
      o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.03); g.gain.setValueAtTime(v, t + ms / 1000 - 0.05); g.gain.linearRampToValueAtTime(0, t + ms / 1000);
      o.connect(g); if (p) { p.pan.value = ear === "R" ? 1 : -1; g.connect(p); p.connect(AC.destination); } else g.connect(AC.destination);
      o.start(t); o.stop(t + ms / 1000);
    } catch (e) {}
  }

  /* ---------- drawing ---------- */
  var W = 340, H = 330, X0 = 38, X1 = 326, Y0 = 24, Y1 = 312;
  function fx(f) { return X0 + 14 + (X1 - X0 - 28) * Math.log(f / 250) / Math.log(32); }
  function ly(d) { return Y0 + (Y1 - Y0) * (d + 10) / 130; }
  // ISO symbols: right O and <, left X and >; masked right triangle and [, masked left square and ].
  function sym(e, r, masked, x, y) {
    var k = "ha-" + e, p;
    if (r === "ac") p = e === "R" ? (masked ? '<path d="M' + x + " " + (y - 7) + "l7 12h-14z\"/>" : '<circle cx="' + x + '" cy="' + y + '" r="6"/>') : masked ? '<path d="M' + (x - 6) + " " + (y - 6) + 'h12v12h-12z"/>' : '<path d="M' + (x - 6) + " " + (y - 6) + "l12 12m0-12l-12 12\"/>";
    else { var d = e === "R" ? -1 : 1, bx = x + d * 9; p = masked ? '<path d="M' + (bx - d * 4) + " " + (y - 7) + "h" + d * 5 + "v14h" + -d * 5 + '"/>' : '<path d="M' + (bx - d * 3) + " " + (y - 6) + "l" + d * 6 + " 6l" + -d * 6 + ' 6"/>'; }
    return '<g class="' + k + '">' + p + "</g>";
  }
  function arrow(e, x, y) { var d = e === "R" ? -1 : 1; return '<path class="ha-' + e + '" d="M' + (x + d * 5) + " " + (y + 5) + "l" + d * 9 + " 10m0-6v6h" + -d * 6 + '"/>'; }
  function grid() {
    var g = '<path class="ha-band" d="M' + X0 + " " + ly(-10) + "H" + X1 + "V" + ly(20) + "H" + X0 + 'z"/><text class="ha-bt" x="' + (X1 - 5) + '" y="' + (ly(-10) + 13) + '" text-anchor="end">' + h(S.band) + "</text>", d, m = M();
    for (d = -10; d <= 120; d += 10) g += '<path class="ha-g' + (d === 0 || d === 20 ? " z" : "") + '" d="M' + X0 + " " + ly(d) + "H" + X1 + '"/>' + (d % 20 === 0 ? '<text x="' + (X0 - 6) + '" y="' + (ly(d) + 4) + '" text-anchor="end">' + d + "</text>" : "");
    m.AC_F.forEach(function (f) { g += '<path class="ha-g" d="M' + fx(f) + " " + Y0 + "V" + Y1 + '"/><text x="' + fx(f) + '" y="' + (Y0 - 9) + '" text-anchor="middle">' + (f >= 1000 ? f / 1000 + "k" : f) + "</text>"; });
    return g;
  }
  // tap: action name for a tap on the chart. A point may carry "at", the loudest level offered when it was not heard.
  function chart(points, cur, label, tap) {
    var out = grid(), m = M();
    ["R", "L"].forEach(function (e) {
      [["ac", m.AC_F], ["bc", m.BC_F]].forEach(function (r) {
        var line = [];
        r[1].forEach(function (f) {
          var p = points[e + ":" + r[0] + ":" + f]; if (!p) return;
          var y = ly(p.level != null ? p.level : p.at != null ? p.at : (r[0] === "bc" ? m.BC_MAX : m.AC_MAX)[f]), x = fx(f);
          if (p.level != null) line.push(x + " " + y);
          out += sym(e, r[0], p.masked, x, y) + (p.level == null ? arrow(e, x, y) : "");
        });
        if (line.length > 1) out = out.replace("<!--l-->", "") + '<path class="ha-line ha-' + e + (r[0] === "bc" ? " bc" : "") + '" d="M' + line.join("L") + '"/>';
      });
    });
    if (cur) out += '<path class="ha-cur" d="M' + (fx(cur.f) - 16) + " " + ly(cur.level) + "h32M" + fx(cur.f) + " " + (ly(cur.level) - 12) + 'v24"/>';
    return '<svg class="ha-chart"' + (tap ? ' data-act="' + tap + '"' : "") + ' viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(label) + '">' + out + "</svg>";
  }
  // Where a tap landed: the nearest tone of the list and the nearest 5 dB.
  function pick(svg, e, Fs, max) {
    var b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W, y = (e.clientY - b.top) / b.height * H, f = Fs[0];
    if (!b.width || y < Y0 - 14 || !e.clientX && !e.clientY) return null;
    Fs.forEach(function (q) { if (Math.abs(fx(q) - x) < Math.abs(fx(f) - x)) f = q; });
    return { f: f, level: Math.max(-10, Math.min(max[f], Math.round(((y - Y0) / (Y1 - Y0) * 130 - 10) / 5) * 5)) };
  }
  // How to read it, with the symbols. bone: also the bone and noise symbols.
  function legend(bone) {
    function k(t, a) { return '<li><svg viewBox="0 0 52 24" aria-hidden="true">' + a + "</svg><span>" + h(t) + "</span></li>"; }
    return '<details class="oh-how"><summary>' + h(S.how) + "</summary><p>" + h(S.how1) + "</p><p>" + h(S.how2) + '</p><ul>' +
      k(S.kAir, sym("R", "ac", false, 13, 12) + sym("L", "ac", false, 39, 12)) + (bone ? k(S.kBone, sym("R", "bc", false, 22, 12) + sym("L", "bc", false, 30, 12)) + k(S.kMask, sym("R", "ac", true, 13, 12) + sym("L", "ac", true, 39, 12)) : "") + k(S.kNo, sym("R", "ac", false, 13, 8) + arrow("R", 13, 6)) +
      '</ul><p class="oh-lr"><b class="r">' + h(S.rEar) + '</b> <b class="l">' + h(S.lEar) + "</b></p></details>";
  }
  L.audiogram = { chart: chart, pick: pick, legend: legend, S: S };
  function truthPoints(cs) {
    var o = {}, m = M();
    ["R", "L"].forEach(function (e) {
      m.AC_F.forEach(function (f) { var v = cs[e].ac[f]; o[e + ":ac:" + f] = { level: v > m.AC_MAX[f] ? null : v, masked: true }; });
      m.BC_F.forEach(function (f) { var v = cs[e].bc[f]; o[e + ":bc:" + f] = { level: v > m.BC_MAX[f] ? null : v, masked: true }; });
    });
    return o;
  }
  function describe(points) {
    var out = [];
    ["R", "L"].forEach(function (e) { ["ac", "bc"].forEach(function (r) {
      var l = M()[r === "ac" ? "AC_F" : "BC_F"].filter(function (f) { return points[e + ":" + r + ":" + f]; }).map(function (f) { var p = points[e + ":" + r + ":" + f]; return f + " Hz " + (p.level == null ? s(S.silent) : p.level + " dB"); });
      if (l.length) out.push(s(S[e]) + " " + s(S[r === "ac" ? "air" : "bone"]) + ": " + l.join(", "));
    }); });
    return out.join(". ") || s(S.none);
  }

  /* ---------- screens ---------- */
  function open(id) { L.withData("ohl", s(S.title), ["hearing/cases.json"], function (d) { D = d.cases; if (id) start(id); else list(); }); }
  function list(focus) {
    L.screen({ view: "ohl", title: s(S.title), again: list, back: function () { L.toLabs("hearing"); }, focus: focus,
      html: '<p class="ol-lede">' + h(S.intro) + "</p>" + L.caseList("hearing", D, { act: "ohcase", name: function (x, r) { return r ? dxName(x) : s(S.caseN, { n: D.indexOf(x) + 1 }); }, line: function (x) { return L.who(x); } }) });
  }
  function dxName(x) { return I.t(x.options.filter(function (o) { return o.id === x.dx; })[0].label); }
  A.ohcase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) {
    c = D.filter(function (x) { return x.id === id; })[0]; if (!c) return list();
    U = { tab: "story", ear: "R", route: "ac", f: 1000, level: 40, mask: null, phone: "supra", plot: {}, light: null, fork: null, climb: null, tymp: {}, chosen: null, sound: true, guide: true, run: null, skip: {} };
    show();
  }
  function show(focus) {
    var tabs = [["story", s(S.story)], ["forks", s(S.forks)], ["tones", s(S.tones)], ["tymp", s(S.tymp)], ["ans", s(S.ans)]];
    L.screen({ view: "ohc", title: s(S.caseN, { n: D.indexOf(c) + 1 }), sub: L.who(c), again: show, backLabel: s("allCases"), focus: focus, back: function () { list('[data-act=ohcase][data-t="' + c.id + '"]'); },
      html: L.seg("ohtab", tabs, U.tab, s(S.title)) + { story: story, forks: forks, tones: tones, tymp: tymp, ans: answer }[U.tab]() });
  }
  A.ohtab = function (b) { U.tab = b.getAttribute("data-v"); show('[data-act=ohtab][data-v="' + U.tab + '"]'); try { I.root().querySelector(".sp-scroll").scrollTop = 0; } catch (e) {} };
  function nextBtn(tab, key) { return '<button type="button" class="sp-btn pri sp-wide ol-go" data-act="ohtab" data-v="' + tab + '">' + h(S[key]) + "</button>"; }
  function story() {
    return '<p class="ol-story">' + esc(I.t(c.story)) + '</p><h2 class="sp-h2">' + h(S.otoscopy) + '</h2><dl class="ol-pair"><div class="ear-R"><dt>' + h(S.rEar) + "</dt><dd>" + esc(I.t(c.otoscopy.R)) + '</dd></div><div class="ear-L"><dt>' + h(S.lEar) + "</dt><dd>" + esc(I.t(c.otoscopy.L)) + "</dd></div></dl>" + nextBtn("forks", "next1");
  }

  function head() {
    var on = U.fork, dot = function (id, x, y, lab) { return '<button type="button" class="oh-spot' + (on === id ? " on" : "") + '" style="left:' + x + "%;top:" + y + '%" data-act="ohfork" data-v="' + id + '" aria-pressed="' + (on === id) + '" aria-label="' + esc(lab) + '"><span></span></button>'; };
    return '<div class="oh-head"><svg viewBox="0 0 300 220" aria-hidden="true"><path class="hd-s" d="M150 14c44 0 72 30 72 74 0 16-2 26-5 38-8 34-34 70-67 70s-59-36-67-70c-3-12-5-22-5-38 0-44 28-74 72-74z"/>' +
      '<path class="hd-e" d="M80 86c-12-8-20-2-19 12 1 16 9 32 20 32M220 86c12-8 20-2 19 12-1 16-9 32-20 32"/><path class="hd-h" d="M78 84c-2-46 26-76 72-76s74 30 72 76c-8-8-12-26-14-34-30 10-86 10-116 0-2 8-6 26-14 34z"/><path class="hd-l" d="M112 98c8-6 18-6 26 0M162 98c8-6 18-6 26 0M150 104v30c-4 4-8 5-10 5M132 160c12 7 24 7 36 0"/></svg>' +
      dot("weber", 50, 20, s(S.weber)) + dot("R", 17, 47, s(S.rinne) + ", " + s(S.rEar)) + dot("L", 83, 47, s(S.rinne) + ", " + s(S.lEar)) + '<span class="oh-side r">' + h(S.R) + '</span><span class="oh-side l">' + h(S.L) + "</span></div>";
  }
  function forks() {
    var m = M(), f = U.fork, out = "";
    if (f === "weber") { var w = m.weber(c); out = "<b>" + h(S.weber) + "</b> " + h(S[w === "centre" ? "wC" : w === "R" ? "wR" : "wL"]); }
    else if (f) { var r = m.rinne(c, f); out = "<b>" + h(S.rinne) + ", " + h(S[f === "R" ? "rEar" : "lEar"]) + "</b> " + h(S[r === "positive" ? "positive" : r === "negative" ? "negative" : r === "no-response" ? "noresp" : "fneg"]) + '<br><b>' + h(S.abc) + "</b> " + h(S[m.abc(c, f) === "normal" ? "abcN" : "abcRd"]); }
    return head() + '<p class="oh-res" role="status">' + (out || h(S.place)) + "</p>" + nextBtn("tones", "next2");
  }
  A.ohfork = function (b) { U.fork = b.getAttribute("data-v"); beep(512, U.fork === "L" ? "L" : "R", 900); show('[data-act=ohfork][data-v="' + U.fork + '"]'); };

  function test() { return { ear: U.ear, route: U.route, f: U.f, phone: U.phone, mask: U.mask }; }
  function key() { return U.ear + ":" + U.route + ":" + U.f; }
  // Points on paper that BSA rules say need masking.
  function need() {
    var m = M(), out = [];
    Object.keys(U.plot).forEach(function (k) {
      var p = k.split(":"), f = +p[2]; if (U.plot[k].masked) return;
      var a = U.plot["R:ac:" + f], b = U.plot["L:ac:" + f], bn = [U.plot["R:bc:" + f], U.plot["L:bc:" + f]].filter(function (x) { return x && x.level != null; }).map(function (x) { return x.level; });
      function lv(x) { return x ? x.level == null ? m.AC_MAX[f] + 5 : x.level : null; }
      var r = m.maskNeeded({ ac: { R: lv(a), L: lv(b) }, bc: bn.length ? Math.min.apply(null, bn) : null }, p[0], p[1], U.phone);
      if (r) out.push({ k: k, ear: p[0], route: p[1], f: f, rule: r });
    });
    return out;
  }
  function maxOf(r, f) { return M()[r === "bc" ? "BC_MAX" : "AC_MAX"][f]; }
  var HC = function () { return G.OTOS_MODELS && G.OTOS_MODELS.hearcheck; };
  // The points of one step still to be found, in the order a tester takes them.
  function todo(r) {
    var out = []; ["R", "L"].forEach(function (e) { HC().F.forEach(function (f) { if (r === "bc" && f === 8000) return; if (!U.plot[e + ":" + r + ":" + f]) out.push({ ear: e, route: r, f: f }); }); }); return out;
  }
  // The guided test: one instruction and one button at a time. The app moves the level (down 10, up 5) and says why.
  function guided() {
    var left = todo("ac"), r = left.length ? "ac" : "bc"; if (!left.length) left = todo("bc");
    var nd = left.length ? [] : need().filter(function (x) { return !U.skip[x.k]; }), step = left.length ? (r === "ac" ? 1 : 2) : 3, all = r === "ac" ? 12 : 10, t = left[0] || nd[0], done = !t;
    if (t) { var ch = U.ear !== t.ear || U.route !== t.route || U.f !== t.f; U.ear = t.ear; U.route = t.route; U.f = t.f; if (ch) { U.run = null; U.light = null; U.mask = null; } }
    if (left.length && !U.run) { U.run = HC().stair({ min: -10, max: maxOf(r, t.f), start: 40 }); U.say = null; }
    var q = U.run, prev = done ? null : { f: t.f, level: left.length ? (q.done ? (q.result == null ? q.max : q.result) : q.level) : (U.plot[t.k].level == null ? maxOf(t.route, t.f) : U.plot[t.k].level) };
    var html = '<div class="oh-lab"><div class="oh-paper">' + chart(U.plot, prev, describe(U.plot)) + "</div>" + '<div class="oh-panel">';
    html += '<div class="oh-stepline"><b>' + h(S.stepOf, { a: step }) + "</b><span>" + h(step === 1 ? S.stAir : step === 2 ? S.stBone : S.stMask) + '</span></div><div class="oh-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(100 * (step < 3 ? 1 - left.length / all : done ? 1 : 0)) + '" aria-label="' + h(S.stepOf, { a: step }) + '"><i style="width:' + (step < 3 ? 100 * (1 - left.length / all) : done ? 100 : 0) + '%"></i></div>';
    if (done) return html + '<div class="oh-coach"><p class="oh-say">' + h(S.fin) + "</p><p>" + h(S.finHow) + "</p></div>" + nextBtn("tymp", "next3") + "</div></div>" + legend(true) + foot();
    html += '<h2 class="oh-now ear-' + t.ear + '"><b>' + h(S[t.ear === "R" ? "rEar" : "lEar"]) + "</b> " + h(S[t.route === "ac" ? "air" : "bone"]) + ", " + t.f + " Hz</h2>";
    if (left.length) {
      var say = q.done ? (q.result == null ? s(S.gNone, { l: q.max }) : s(S.gDone, { l: q.result })) : U.say ? s(S[U.say[0]], U.say[1]) : s(S.gStart);
      html += '<div class="oh-coach"><div class="oh-pt ' + (U.light || "") + '" aria-hidden="true">' + person(U.light === "on") + '</div><div role="status"><b>' + h(S[U.light === "on" ? "heard" : U.light === "off" ? "silent" : "ready"]) + '</b><p class="oh-say">' + esc(say) + "</p></div></div>" +
        (q.done ? '<button type="button" class="sp-btn pri sp-wide oh-play" data-act="ohgplot">' + h(S.gPlot) + "</button>" : '<button type="button" class="sp-btn pri sp-wide oh-play" data-act="ohgplay">' + h(S.gPlay, { l: q.level }) + "</button>") +
        '<p class="oh-cnt">' + h(S.cnt, { a: all - left.length, b: all }) + ". " + h(step === 1 ? S.whyAir : S.whyBone) + "</p>";
      html += '<button type="button" class="sp-btn sec sp-wide" data-act="ohgrest">' + h(S.rest) + "</button>";
    } else {
      var v = U.climb && U.climb.k === t.k + U.phone ? U.climb.r : null;
      html += '<div class="oh-coach"><div role="status"><p class="oh-say">' + h(S.mWhy) + "</p></div></div>" + (v ? climbFig(v, false) + '<button type="button" class="sp-btn pri sp-wide oh-play" data-act="ohgmplot">' + h(v.plateau ? S.mPlot : S.mSkip) + "</button>" : '<button type="button" class="sp-btn pri sp-wide oh-play" data-act="ohgmask">' + h(S.mGo) + "</button>") +
        '<p class="oh-cnt">' + h(S.cntM, { a: nd.length }) + '</p><button type="button" class="sp-btn sec sp-wide" data-act="ohgrest">' + h(S.rest) + "</button>";
    }
    return html + "</div></div>" + legend(true) + foot();
  }
  function foot() { return '<div class="oh-two oh-set"><button type="button" class="oh-toggle" data-act="ohmode">' + h(U.guide ? S.manual : S.guide) + '</button><button type="button" class="oh-toggle" data-act="ohsound" aria-pressed="' + U.sound + '">' + h(S.sound) + "</button>" + (Object.keys(U.plot).length ? '<button type="button" class="oh-toggle" data-act="ohrub">' + h(S.rub) + "</button>" : "") + "</div>"; }
  function person(up) { return '<svg viewBox="0 0 56 56"><circle cx="26" cy="18" r="9"/><path d="M8 52c1-13 8-20 18-20 6 0 11 3 14 8"/><path class="arm" d="' + (up ? "M38 38c6-5 8-14 8-26" : "M38 38c3 4 4 9 4 14") + '"/><path d="M15 18a11 11 0 0 1 22 0"/><path class="cup" d="M15 15v7M37 15v7"/></svg>'; }
  A.ohmode = function () { U.guide = !U.guide; U.run = null; U.light = null; U.mask = null; show("[data-act=ohmode]"); };
  A.ohgplay = function () {
    var q = U.run, l = q.level, had = q.up && q.any, hit = M().hears(c, { ear: U.ear, route: U.route, f: U.f, phone: U.phone, mask: null }, l);
    beep(U.f, U.ear, 700); HC().answer(q, hit); U.light = hit ? "on" : "off"; I.haptic(hit ? "light" : "selection");
    U.say = q.done ? null : q.level === l ? ["gEdge", { l: l }] : hit ? [had ? "gUp" : "gHeard", { l: l }] : ["gSilent", { l: l, d: q.level - l }];
    show(q.done ? "[data-act=ohgplot]" : "[data-act=ohgplay]");
  };
  A.ohgplot = function () { U.plot[key()] = { level: U.run.result, masked: false }; U.run = null; I.haptic("success"); show("[data-act=ohgplay],[data-act=ohgmask]"); };
  A.ohgmask = function () { var t = need().filter(function (x) { return !U.skip[x.k]; })[0]; U.climb = { k: t.k + U.phone, r: M().plateau(c, t.ear, t.route, t.f, U.phone) }; show("[data-act=ohgmplot]"); };
  function maskOne(t) { var p = M().plateau(c, t.ear, t.route, t.f, U.phone).plateau; if (p) U.plot[t.k] = { level: p.level, masked: true }; else U.skip[t.k] = 1; }
  A.ohgmplot = function () { maskOne(need().filter(function (x) { return !U.skip[x.k]; })[0]); show("[data-act=ohgmask],[data-act=ohtab][data-v=tymp].ol-go"); };
  A.ohgrest = function () {
    var r = todo("ac").length ? "ac" : todo("bc").length ? "bc" : null, t, i;
    if (r) todo(r).forEach(function (x) { U.plot[x.ear + ":" + r + ":" + x.f] = { level: M().response(c, { ear: x.ear, route: r, f: x.f, phone: U.phone, mask: null }).level, masked: false }; });
    else for (i = 0; i < 44 && (t = need().filter(function (x) { return !U.skip[x.k]; })[0]); i++) maskOne(t);
    U.run = null; show("[data-act=ohgplay],[data-act=ohgmask],[data-act=ohtab][data-v=tymp].ol-go");
  };
  function tones() {
    if (U.guide && HC()) return guided();
    var m = M(), Fs = U.route === "bc" ? m.BC_F : m.AC_F, n = Object.keys(U.plot).length, nd = need(), here = nd.filter(function (x) { return x.k === key(); })[0], first = nd[0], o = U.ear === "R" ? "L" : "R";
    var step = function (act, v, lab, txt, dis) { return '<button type="button" class="oh-step" data-act="' + act + '" data-v="' + v + '" aria-label="' + esc(lab) + '"' + (dis ? " disabled" : "") + ">" + txt + "</button>"; };
    var html = '<div class="oh-lab"><div class="oh-paper">' + chart(U.plot, { f: U.f, level: U.level }, describe(U.plot), "ohtap") + '<p class="oh-tip">' + h(S.tapPlot) + "</p></div>" +
      '<div class="oh-panel"><div class="oh-two">' + L.seg("ohear", [["R", s(S.R)], ["L", s(S.L)]], U.ear, s(S.rEar) + ", " + s(S.lEar)) + L.seg("ohroute", [["ac", s(S.air)], ["bc", s(S.bone)]], U.route, s(S.air) + ", " + s(S.bone)) + "</div>" +
      '<div class="oh-freq" role="group" aria-label="' + h(S.freq) + '">' + Fs.map(function (f) { return '<button type="button" data-act="ohf" data-v="' + f + '" aria-pressed="' + (f === U.f) + '">' + (f >= 1000 ? f / 1000 + "k" : f) + "</button>"; }).join("") + "</div>" +
      '<div class="oh-tone"><div class="oh-dial">' + step("ohlv", -10, s(S.down), "&minus;10", U.level <= -10) + '<output aria-label="' + h(S.level) + '"><b>' + U.level + "</b> dB HL</output>" + step("ohlv", 5, s(S.up), "+5", U.level >= (U.route === "bc" ? m.BC_MAX : m.AC_MAX)[U.f]) + "</div>" +
      '<button type="button" class="sp-btn pri oh-play" data-act="ohplay">' + h(S.present) + '</button><p class="oh-lamp ' + (U.light || "") + '" role="status"><i></i>' + h(S[U.light === "on" ? "heard" : U.light === "off" ? "silent" : "ready"]) + "</p></div>" +
      '<div class="oh-noise"><span>' + h(S.noise, { e: s(S[o]).toLowerCase() }) + '</span><div class="oh-dial sm">' + step("ohmk", -10, s(S.noise, { e: s(S[o]).toLowerCase() }) + " -10", "&minus;10", U.mask == null) + (U.mask == null ? "<output><b>" + h(S.noiseOff) + "</b></output>" : "<output><b>" + U.mask + "</b> dB</output>") + step("ohmk", 10, s(S.noise, { e: s(S[o]).toLowerCase() }) + " +10", "+10", U.mask >= m.NOISE_MAX) + "</div></div>" +
      '<div class="oh-acts"><button type="button" class="sp-btn sec" data-act="ohplot">' + h(U.light === "off" && U.level >= (U.route === "bc" ? m.BC_MAX : m.AC_MAX)[U.f] ? S.plotNone : S.plot, { l: U.level }) + "</button>" +
      (n < 22 ? '<button type="button" class="sp-btn sec" data-act="ohplain">' + h(S.plain) + "</button>" : "") + "</div></div></div>";
    if (n) html += '<div class="oh-hint" role="status"><p>' + (nd.length ? h(nd.length === 1 ? S.needs1 : S.needs, { n: nd.length }) : h(S.noNeed)) + "</p>" + (here ? "<p>" + h(S["rule" + here.rule], { a: m.IA[U.phone] }) + "</p>" : first ? '<button type="button" class="sp-link" data-act="ohgo" data-k="' + first.k + '">' + h(S.goto, { e: s(S[first.ear]), r: s(S[first.route === "ac" ? "air" : "bone"]), f: first.f }) + "</button>" : "") + "</div>";
    html += climb();
    html += '<div class="oh-two oh-set">' + L.seg("ohphone", [["supra", s(S.phones)], ["insert", s(S.inserts)]], U.phone, s(S.phones)) + "</div>" + legend(true) + foot();
    return html + nextBtn("tymp", "next3");
  }
  // The plateau graph for the point under test: threshold (down) against noise (across).
  function climb() {
    var v = U.climb && U.climb.k === key() + U.phone ? U.climb.r : null;
    if (!v) return '<button type="button" class="sp-btn sec sp-wide" data-act="ohclimb">' + h(S.climbAct) + "</button>";
    return climbFig(v, true);
  }
  function climbFig(v, plot) {
    var pts = v.points, a0 = pts[0].mask, x = function (q) { return 34 + 290 * (q - a0) / Math.max(5, 100 - a0); }, y = function (l) { return 12 + 118 * (l == null ? 130 : l + 10) / 140; }, g = "", p = v.plateau;
    if (p) g += '<path class="cl-pl" d="M' + x(p.from) + " 8H" + x(p.to) + "V132H" + x(p.from) + 'z"/>';
    [0, 40, 80, 120].forEach(function (d) { g += '<path class="ha-g" d="M34 ' + y(d) + 'H326"/><text x="28" y="' + (y(d) + 4) + '" text-anchor="end">' + d + "</text>"; });
    g += '<path class="ha-line ha-' + U.ear + '" d="M' + pts.map(function (q) { return x(q.mask).toFixed(1) + " " + y(q.level).toFixed(1); }).join("L") + '"/>';
    pts.forEach(function (q) { if (q.mask % 10 === 0) g += '<text x="' + x(q.mask) + '" y="148" text-anchor="middle">' + q.mask + "</text>"; });
    var txt = p ? h(p.level == null ? S.plateauNone : S.plateau, { a: p.from, b: p.to, l: p.level }) : h(S.dilemma);
    return '<figure class="oh-climb"><figcaption>' + h(S.climb) + '</figcaption><svg viewBox="0 0 340 154" role="img" aria-label="' + txt + '">' + g + "</svg><p>" + txt + "</p>" + (p && plot ? '<button type="button" class="sp-btn sec" data-act="ohusepl">' + h(S.usePl) + "</button>" : "") + "</figure>";
  }
  function re(sel) { U.light = null; show(sel); }
  A.ohtap = function (b, e) { var m = M(), p = pick(b, e, U.route === "bc" ? m.BC_F : m.AC_F, U.route === "bc" ? m.BC_MAX : m.AC_MAX); if (!p) return; if (p.f !== U.f) U.mask = null; U.f = p.f; U.level = p.level; re(null); };
  A.ohear = function (b) { U.ear = b.getAttribute("data-v"); U.mask = null; re('[data-act=ohear][data-v="' + U.ear + '"]'); };
  A.ohroute = function (b) { U.route = b.getAttribute("data-v"); U.mask = null; if (U.route === "bc" && U.f === 8000) U.f = 4000; clampLv(); re('[data-act=ohroute][data-v="' + U.route + '"]'); };
  A.ohf = function (b) { U.f = +b.getAttribute("data-v"); clampLv(); re('[data-act=ohf][data-v="' + U.f + '"]'); };
  function clampLv() { U.level = Math.min(U.level, M()[U.route === "bc" ? "BC_MAX" : "AC_MAX"][U.f]); }
  A.ohlv = function (b) { var m = M(); U.level = Math.max(-10, Math.min((U.route === "bc" ? m.BC_MAX : m.AC_MAX)[U.f], U.level + (+b.getAttribute("data-v")))); re('[data-act=ohlv][data-v="' + b.getAttribute("data-v") + '"]'); };
  A.ohmk = function (b) { var d = +b.getAttribute("data-v"), o = U.ear === "R" ? "L" : "R"; U.mask = U.mask == null ? (d > 0 ? Math.min(M().NOISE_MAX, Math.max(0, c[o].ac[U.f])) : null) : U.mask + d; if (U.mask != null) U.mask = U.mask < 0 ? null : Math.min(M().NOISE_MAX, U.mask); re('[data-act=ohmk][data-v="' + d + '"]'); };
  A.ohplay = function () { var hit = M().hears(c, test(), U.level); beep(U.f, U.ear, 700); U.light = hit ? "on" : "off"; I.haptic(hit ? "light" : "selection"); show("[data-act=ohplay]"); };
  A.ohplot = function () { var m = M(), max = (U.route === "bc" ? m.BC_MAX : m.AC_MAX)[U.f]; U.plot[key()] = { level: U.light === "off" && U.level >= max ? null : U.level, masked: U.mask != null }; show("[data-act=ohplot]"); };
  A.ohplain = function () {
    var m = M();
    ["R", "L"].forEach(function (e) { m.AC_F.forEach(function (f) { put(e, "ac", f); }); m.BC_F.forEach(function (f) { put(e, "bc", f); }); });
    function put(e, r, f) { var k = e + ":" + r + ":" + f; if (!U.plot[k]) U.plot[k] = { level: m.response(c, { ear: e, route: r, f: f, phone: U.phone, mask: null }).level, masked: false }; }
    show("[data-act=ohgo]");
  };
  A.ohgo = function (b) { var p = b.getAttribute("data-k").split(":"); U.ear = p[0]; U.route = p[1]; U.f = +p[2]; U.mask = null; clampLv(); re("[data-act=ohclimb]"); };
  A.ohclimb = function () { U.climb = { k: key() + U.phone, r: M().plateau(c, U.ear, U.route, U.f, U.phone) }; show("[data-act=ohusepl]"); };
  A.ohusepl = function () { var p = U.climb.r.plateau; U.plot[key()] = { level: p.level, masked: true }; if (p.level != null) U.level = p.level; U.mask = p.from; show("[data-act=ohgo]"); };
  A.ohphone = function (b) { U.phone = b.getAttribute("data-v"); re('[data-act=ohphone][data-v="' + U.phone + '"]'); };
  A.ohsound = function () { U.sound = !U.sound; beep(1000, U.ear, 400); show("[data-act=ohsound]"); };
  A.ohrub = function () { U.plot = {}; U.climb = null; U.run = null; U.skip = {}; re(U.guide ? "[data-act=ohgplay]" : "[data-act=ohplain]"); };

  var TYPES = ["A", "As", "Ad", "B", "C"];
  function tympPlot(e) {
    var m = M(), t = c[e].tymp, top = Math.max(3, t.ecv + (t.sa || 0) + 0.4), x = function (p) { return 34 + 290 * (p + 400) / 600; }, y = function (v) { return 128 - 114 * v / top; }, d = [], p;
    for (p = -400; p <= 200; p += 6) d.push(x(p).toFixed(1) + " " + y(m.tympAt(t, p)).toFixed(1));
    var g = ""; [-400, -300, -200, -100, 0, 100, 200].forEach(function (q) { g += '<path class="ha-g' + (q === 0 ? " z" : "") + '" d="M' + x(q) + ' 14V128"/><text x="' + x(q) + '" y="144" text-anchor="middle">' + q + "</text>"; });
    for (p = 0; p < top; p++) g += '<path class="ha-g" d="M34 ' + y(p) + 'H324"/><text x="28" y="' + (y(p) + 4) + '" text-anchor="end">' + p + "</text>";
    return '<svg class="ha-chart" viewBox="0 0 340 150" role="img" aria-label="' + h(S[e === "R" ? "rEar" : "lEar"]) + ", " + h(S.peak) + " " + (t.peak == null ? h(S.none) : t.peak + " daPa") + '">' + g + '<path class="ha-line ha-' + e + '" d="M' + d.join("L") + '"/></svg>';
  }
  function tymp() {
    var m = M();
    return '<div class="oh-tymps">' + ["R", "L"].map(function (e) {
      var t = c[e].tymp, ch = U.tymp[e];
      return '<section class="oh-tymp ear-' + e + '"><h2 class="sp-h2">' + h(S[e === "R" ? "rEar" : "lEar"]) + "</h2>" + tympPlot(e) +
        '<dl class="oh-nums"><div><dt>' + h(S.ecv) + "</dt><dd>" + t.ecv.toFixed(1) + " mL</dd></div><div><dt>" + h(S.peak) + "</dt><dd>" + (t.peak == null ? h(S.none) : t.peak + " daPa") + "</dd></div><div><dt>" + h(S.comp) + "</dt><dd>" + (t.sa || 0).toFixed(1) + " mL</dd></div><div><dt>" + h(S.reflex) + "</dt><dd>" + h(S[c[e].reflex === "present" ? "present2" : c[e].reflex]) + "</dd></div><div><dt>" + h(S.sds) + "</dt><dd>" + c[e].sds + "%</dd></div></dl>" +
        '<div class="oh-types" role="group" aria-label="' + h(S.type) + '">' + TYPES.map(function (k) { return '<button type="button" data-act="ohtype" data-k="' + e + '" data-v="' + k + '" aria-pressed="' + (ch === k) + '" class="' + (ch ? (k === t.type ? "ok" : k === ch ? "no" : "") : "") + '">' + k + "</button>"; }).join("") + "</div>" +
        '<p class="oh-typ" role="status">' + (ch ? h(ch === m.tympType(t, c.age) ? S.typeOk : S.typeNo, { t: t.type }) : h(S.type)) + "</p></section>";
    }).join("") + "</div>" + nextBtn("ans", "next4");
  }
  A.ohtype = function (b) { var e = b.getAttribute("data-k"); if (U.tymp[e]) return; U.tymp[e] = b.getAttribute("data-v"); I.haptic(U.tymp[e] === c[e].tymp.type ? "success" : "warning"); show('[data-act=ohtype][data-k="' + e + '"][data-v="' + U.tymp[e] + '"]'); };

  function answer() {
    var ch = U.chosen, out = '<h2 class="ol-q">' + h(S.q) + "</h2>" + L.options("ohans", c.options, c.dx, ch, c.why, c.whyNot);
    if (ch == null) return out;
    var m = M(), sc = m.score(c, U.plot, U.phone), nx = L.nextOf(D, c.id);
    out += '<div class="oh-after"><h2 class="sp-h2">' + h(S.truth) + '</h2><div class="oh-paper">' + chart(truthPoints(c), null, describe(truthPoints(c))) + '</div><dl class="ol-pair">' + ["R", "L"].map(function (e) {
      return '<div class="ear-' + e + '"><dt>' + h(S[e === "R" ? "rEar" : "lEar"]) + "</dt><dd>" + h(S.pta, { d: Math.round(m.pta(c[e])) >= 120 ? "120+" : Math.round(m.pta(c[e])), t: s(S[m.type(c[e])]) }) + "</dd></div>"; }).join("") + "</dl>" +
      '<p class="ol-p">' + (sc.n ? h(S.score, { n: sc.n, r: sc.right }) + (sc.shadow.length ? " " + h(S.shadow, { n: sc.shadow.length }) : "") : h(S.noPlot)) + "</p></div>" +
      L.notes([["nextStep", c.next], ["remember", c.pearl]]) + '<div class="ol-btns">' + (nx ? '<button type="button" class="sp-btn pri" data-act="ohcase" data-t="' + nx.id + '">' + h("next") + "</button>" : "") + L.lessonBtn("en1-audiogram") + "</div>" + L.sources(c.sources);
    return out;
  }
  A.ohans = function (b) { if (U.chosen != null) return; U.chosen = b.getAttribute("data-o"); L.record("hearing", c.id, U.chosen === c.dx); show('[data-act=ohans][data-o="' + U.chosen + '"]'); };
  K.ohc = function (e) { if (U.tab !== "tones" || U.guide) return; var k = { ArrowUp: -10, ArrowDown: 5 }[e.key]; if (!k || /BUTTON/.test((e.target || {}).tagName) && e.target.getAttribute("data-act") !== "ohplay") return; e.preventDefault(); A.ohlv({ getAttribute: function () { return k; } }); };

  L.add({ id: "hearing", title: S.title, line: S.line, count: 24, open: open,
    thumb: '<svg viewBox="0 0 72 72"><path class="th-g" d="M12 14h48M12 28h48M12 42h48M12 56h48M24 8v54M36 8v54M48 8v54"/><path class="th-r" d="M12 20l12 2 12-2 12 6 12 2"/><path class="th-l" d="M12 26l12 6 12 8 12 14 12-6"/><g class="th-r"><circle cx="24" cy="22" r="3.4"/><circle cx="48" cy="26" r="3.4"/></g><path class="th-l" d="M21 29l6 6m0-6l-6 6M45 51l6 6m0-6l-6 6"/></svg>' });
})(typeof window !== "undefined" ? window : this);
