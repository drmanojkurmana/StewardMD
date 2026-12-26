/* eye-exam.js: distance and near acuity, colour dots, letter contrast and the pupil light response (items 084 to 087, 090). ES5.
 * Tools of accessory-shell.js; eye-exam-hub.js lists them in Ophthalmós. Flags smd_eye_exam and smd_pupil (research, off). Real size comes
 * from screen-scale.js: with no card match there is no acuity. Maths: eye-exam-core.js. Values and references: eye-exam.json. */
(function (G) {
  "use strict";
  var A = G.SMD_ACC, C = G.EYE_CORE, SC = G.SMD_SCALE, t = A.t, esc = A.esc, D = G.document;
  var REF = { acuity: ["EyeWiki, American Academy of Ophthalmology: Visual Acuity Testing in Adults", "https://eyewiki.aao.org/Visual_Acuity_Testing_in_Adults"], colour: ["W3C Graphics: atypical colour response, confusion points", "https://www.w3.org/Graphics/atypical-color-response"] };
  function ref(k) { return '<p class="mute">' + t("Reference", "संदर्भ") + ': <a href="' + REF[k][1] + '" target="_blank" rel="noopener noreferrer">' + esc(REF[k][0]) + "</a></p>"; }
  function b(a, label, v, cls, on) { return '<button type="button" class="b ' + (cls || "") + (on ? " on" : "") + '" data-a="' + a + '"' + (v != null ? ' data-v="' + v + '"' : "") + (on != null ? ' aria-pressed="' + !!on + '"' : "") + ">" + label + "</button>"; }
  function pick(a, list, cur) { return '<div class="rowx">' + list.map(function (x) { return b(a, x[1], x[0], "", String(x[0]) === String(cur)); }).join("") + "</div>"; }
  function eyeName(e) { return e === "R" ? t("Right eye", "दाईं आंख") : e === "L" ? t("Left eye", "बाईं आंख") : t("Both eyes", "दोनों आंखें"); }
  var EYES = function () { return [["R", eyeName("R")], ["L", eyeName("L")], ["B", eyeName("B")]]; };
  function bright() { return "<p>" + t("Turn brightness to full. Turn off True Tone, Night Shift and dark filters.", "ब्राइटनेस पूरी करें। True Tone, Night Shift और डार्क फ़िल्टर बंद करें।") + "</p>"; }
  function svg(kind, k, px, col) { var g = C.glyph(kind, k); return '<svg width="' + px.toFixed(2) + '" height="' + px.toFixed(2) + '" viewBox="0 0 5 5" aria-hidden="true" style="display:block;flex:none"><path fill-rule="evenodd" fill="' + (col || "#000") + '" d="' + g.d + '"' + (g.turn ? ' transform="rotate(' + g.turn + ' 2.5 2.5)"' : "") + "/></svg>"; }
  function out(text, results) { return '<div class="card"><h3>' + t("Results", "परिणाम") + "</h3><ul>" + results.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" + b("copy", t("Copy", "कॉपी करें"), null, "pri") + b("scribe", t("Add to the MaiK Scribe draft", "MaiK Scribe ड्राफ़्ट में जोड़ें")) + "</div>"; }
  function send(a, head, results, ctx) { var x = head + "\n" + results.map(function (r) { return "- " + r; }).join("\n"); if (a === "copy") { G.navigator.clipboard.writeText(x).then(function () { ctx.say(t("Copied", "कॉपी हो गया")); }, function () {}); } if (a === "scribe") { var ok = A.toScribe(x), m = ok ? t("Added", "जुड़ गया") : t("No MaiK Scribe notes box is open. Open the patient first.", "MaiK Scribe का नोट बॉक्स खुला नहीं है। पहले मरीज खोलें।"); ctx.say(m); if (G.toast) G.toast(m); } }

  /* ---------- acuity, far and near ---------- */
  function acuity(id, title, near) {
    var S;
    function fresh() { return { eye: "R", dist: near ? 400 : 3000, kind: "letters", glasses: "with", pin: "no", run: null, res: [], cal: false }; }
    function room(ctx) { var e = ctx.el, z = SC.drawn(e); return { w: (e.clientWidth - 40) * z, h: G.innerHeight * 0.5, z: z }; }
    function list(ctx) { var r = room(ctx), p = SC.ppm(), dpr = G.devicePixelRatio || 1; return C.lines(S.dist, p, dpr, r.w, r.h); }
    function line(ctx) { var r = S.run, z = room(ctx).z, L = r.lines[r.i]; if (!r.sym) r.sym = C.pick(S.kind, L.n, Math.random, r.last); var px = L.px / z; return '<div class="ee-line" style="gap:' + px.toFixed(2) + 'px" data-mm="' + L.mm.toFixed(3) + '">' + r.sym.map(function (k) { return svg(S.kind, k, px); }).join("") + "</div>"; }
    A.add({ id: id, title: title,
      render: function (ctx) {
        if (!S) S = fresh(); if (S.cal || !SC.ppm()) return '<div data-cal></div>' + (SC.ppm() ? "" : '<p class="warn">' + t("The screen must be measured once. Without it no acuity is shown.", "स्क्रीन को एक बार मापना ज़रूरी है। इसके बिना दृष्टि तीक्ष्णता नहीं दिखेगी।") + "</p>");
        if (S.run) { var r = S.run, L = r.lines[r.i]; return '<div class="ee-chart">' + line(ctx) + "</div><p>" + (r.i + 1) + " / " + r.lines.length + ". " + t("How many were right?", "कितने सही थे?") + '</p><div class="rowx">' + r.sym.map(function (_, i) { return i; }).concat([L.n]).map(function (n) { return b("right", n, n); }).join("") + "</div>" + b("cancel", t("Stop", "रोकें")); }
        var lines = list(ctx), show = lines.filter(function (x) { return x.sharp && x.fits; }), cut = lines.filter(function (x) { return !x.sharp; });
        return (near ? "" : "<p>" + t("Stand beside the phone. The patient looks at it from the chosen distance.", "फ़ोन के पास खड़े रहें। मरीज चुनी हुई दूरी से देखे।") + "</p>") + bright() + "<h3>" + t("Distance, measured with a tape", "दूरी, फीते से नापी हुई") + "</h3>" + pick("dist", near ? [[400, "40 cm"], [330, "33 cm"]] : [[6000, "6 m"], [3000, "3 m"], [2000, "2 m"], [1000, "1 m"]], S.dist) +
          "<h3>" + t("Symbols", "चिन्ह") + "</h3>" + pick("kind", [["letters", t("Letters", "अक्षर")], ["digits", t("Numbers", "अंक")], ["e", t("Turning E", "घूमता E")]], S.kind) + "<h3>" + t("Eye", "आंख") + "</h3>" + pick("eye", EYES(), S.eye) + "<h3>" + t("Glasses", "चश्मा") + "</h3>" + pick("glasses", [["with", t("With their glasses", "चश्मे के साथ")], ["without", t("Without", "बिना चश्मे")]], S.glasses) + "<h3>" + t("Pinhole", "पिनहोल") + "</h3>" + pick("pin", [["no", t("No", "नहीं")], ["yes", t("Yes", "हां")]], S.pin) +
          (show.length ? '<p class="mute">' + t("This screen can show", "यह स्क्रीन दिखा सकती है") + ": " + C.snellen(show[0].logmar) + " " + t("to", "से") + " " + C.snellen(show[show.length - 1].logmar) + (cut.length ? ". " + t("Smaller lines are hidden: this screen cannot draw them sharply.", "छोटी पंक्तियां छिपी हैं: यह स्क्रीन उन्हें साफ़ नहीं बना सकती।") : "") + "</p>" + b("go", t("Start", "शुरू करें"), null, "pri wide") : '<p class="bad">' + t("No line fits at this distance.", "इस दूरी पर कोई पंक्ति नहीं आती।") + "</p>") + (S.res.length ? out("", S.res) : "") + b("cal", t("Measure the screen again", "स्क्रीन फिर से मापें")) + ref("acuity");
      },
      mounted: function (ctx) { var c = ctx.el.querySelector("[data-cal]"); if (c) SC.calibrate(c, function () { S.cal = false; ctx.refresh(); }, A.lang()); },
      act: function (a, el, ctx) {
        var v = el.getAttribute("data-v"); if (a === "copy" || a === "scribe") return send(a, t(title), S.res, ctx);
        if (a === "dist") S.dist = +v; else if (["kind", "eye", "glasses", "pin"].indexOf(a) >= 0) S[a] = v; else if (a === "cal") S.cal = true; else if (a === "cancel") S.run = null;
        else if (a === "go") S.run = { lines: list(ctx).filter(function (x) { return x.sharp && x.fits; }), i: 0, done: [] };
        else if (a === "right") {
          var r = S.run, L = r.lines[r.i]; r.done.push({ logmar: L.logmar, n: L.n, right: +v }); r.last = r.sym; r.sym = null;
          if (C.stop(r.done[r.done.length - 1]) || r.i === r.lines.length - 1) {
            var any = r.done.some(function (x) { return x.right; }), z = C.score(r.done), best = r.i === r.lines.length - 1 && !C.stop(r.done[r.done.length - 1]);
            S.res.push(eyeName(S.eye) + ", " + (S.dist >= 1000 ? S.dist / 1000 + " m" : S.dist / 10 + " cm") + ", " + (S.glasses === "with" ? t("with glasses", "चश्मे के साथ") : t("without glasses", "बिना चश्मे")) + (S.pin === "yes" ? ", " + t("pinhole", "पिनहोल") : "") + ": " + (any ? C.snellen(z) + " (logMAR " + z.toFixed(2) + ")" + (best ? ", " + t("the smallest line on this screen was read", "इस स्क्रीन की सबसे छोटी पंक्ति पढ़ी") : "") : t("did not read the largest line shown", "सबसे बड़ी पंक्ति नहीं पढ़ी") + " (" + C.snellen(r.done[0].logmar) + ")")); S.run = null; A.buzz();
          } else r.i++;
        }
        ctx.refresh();
      },
      closed: function () { S = null; }
    });
  }
  acuity("acuity", ["Distance acuity", "दूर की दृष्टि"], false); acuity("nearva", ["Near vision", "पास की दृष्टि"], true);

  /* ---------- colour dots ---------- */
  var K = null, KN = { control: ["Example, everyone should see it", "उदाहरण, सबको दिखना चाहिए"], protan: ["Red type (protan) line", "लाल प्रकार (protan) रेखा"], deutan: ["Green type (deutan) line", "हरा प्रकार (deutan) रेखा"], tritan: ["Blue and yellow (tritan) line", "नीला-पीला (tritan) रेखा"] };
  A.add({ id: "colourdots", title: ["Colour dots", "रंग बिंदु"],
    render: function () {
      if (!K) K = { eye: "B", i: -1, ans: [], res: [] };
      if (K.i >= 0) { if (!K.digit) { var d = Object.keys({ 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 9: 1 }).filter(function (x) { return x !== K.was; }); K.digit = d[Math.floor(Math.random() * d.length)]; K.opts = null; } return '<canvas id="eeP" width="720" height="720" class="ee-plate" role="img" aria-label="' + t("Dots with a number", "बिंदुओं में एक अंक") + '"></canvas><p>' + (K.i + 1) + " / " + C.PLATES.length + ". " + t("Which number? Give 3 seconds.", "कौन सा अंक? 3 सेकंड दें।") + '</p><div class="grid2">' + ["2", "3", "4", "5", "6", "7", "9"].map(function (x) { return b("num", x, x); }).join("") + b("num", t("Nothing", "कुछ नहीं"), "0") + "</div>"; }
      return '<p class="warn">' + t("Screening aid, not validated. It does not grade or name a colour vision defect. These are not Ishihara plates.", "स्क्रीनिंग सहायक, प्रमाणित नहीं। यह रंग दृष्टि दोष का ग्रेड या नाम नहीं देता। ये Ishihara प्लेट नहीं हैं।") + "</p>" + bright() + "<p>" + t("Hold the phone at 50 to 75 cm, straight on, away from sunlight.", "फ़ोन 50 से 75 cm दूर, सीधा, धूप से दूर रखें।") + "</p>" + pick("eye", EYES(), K.eye) + b("go", t("Start", "शुरू करें"), null, "pri wide") + (K.res.length ? out("", K.res) : "") + ref("colour");
    },
    mounted: function () { var cv = D.getElementById("eeP"); if (!cv) return; var x = cv.getContext("2d"), p = C.plate(C.PLATES[K.i], Math.random); x.fillStyle = "#e9e7e2"; x.fillRect(0, 0, 720, 720); p.dots.forEach(function (d) { var c = p.color(C.inDigit(K.digit, d.x, d.y, 62)); x.fillStyle = "rgb(" + c.join(",") + ")"; x.beginPath(); x.arc(360 + d.x * 3.5, 360 + d.y * 3.5, d.r * 3.5, 0, 7); x.fill(); }); },
    act: function (a, el, ctx) {
      var v = el.getAttribute("data-v"); if (a === "copy" || a === "scribe") return send(a, t("Colour dots, screening aid, not validated", "रंग बिंदु, स्क्रीनिंग सहायक, प्रमाणित नहीं"), K.res, ctx);
      if (a === "eye") K.eye = v; if (a === "go") { K.i = 0; K.ans = []; K.digit = null; }
      if (a === "num") { K.ans.push(v === K.digit); K.was = K.digit; K.digit = null; K.i++; if (K.i === C.PLATES.length) { K.i = -1; if (!K.ans[0]) K.res.push(eyeName(K.eye) + ": " + t("the example was not read, so this test cannot be used", "उदाहरण नहीं पढ़ा, इसलिए यह जांच काम की नहीं")); else K.res.push(eyeName(K.eye) + ": " + ["protan", "deutan", "tritan"].map(function (k) { var n = 0, r = 0; C.PLATES.forEach(function (p, i) { if (p.type === k) { n++; if (K.ans[i]) r++; } }); return t(KN[k]) + " " + r + "/" + n; }).join(", ")); } }
      ctx.refresh();
    },
    closed: function () { K = null; }
  });

  /* ---------- letter contrast ---------- */
  var N = null, ST = C.contrastSteps();
  A.add({ id: "contrast", title: ["Letter contrast", "अक्षर कॉन्ट्रास्ट"],
    render: function (ctx) {
      if (!N) N = { eye: "R", i: -1, best: null, res: [], kind: "letters" }; if (!SC.ppm()) return "<div data-cal></div>";
      if (N.i >= 0) { var g = ST[N.i].grey, px = SC.px(35, ctx.el), room = (ctx.el.clientWidth - 48) / 4.2; px = Math.min(px, room); if (!N.sym) N.sym = C.pick(N.kind, 3, Math.random, N.last); return '<div class="ee-chart"><div class="ee-line" style="gap:' + (px * 0.6).toFixed(1) + 'px">' + N.sym.map(function (k) { return svg(N.kind, k, px, "rgb(" + [g, g, g].join(",") + ")"); }).join("") + "</div></div><p>" + (N.i + 1) + " / " + ST.length + ". " + t("How many were right?", "कितने सही थे?") + '</p><div class="rowx">' + [0, 1, 2, 3].map(function (n) { return b("right", n, n); }).join("") + "</div>"; }
      return '<p class="warn">' + t("Not a Pelli-Robson score. A phone screen cannot go below about 1% contrast, and the test stops there.", "यह Pelli-Robson स्कोर नहीं है। फ़ोन की स्क्रीन लगभग 1% से कम कॉन्ट्रास्ट नहीं दिखा सकती, और जांच वहीं रुकती है।") + "</p>" + bright() + "<p>" + t("The patient sits 1 m away, with their distance glasses, in a dim room without glare.", "मरीज 1 m दूर, दूर के चश्मे के साथ, कम रोशनी और बिना चमक वाले कमरे में बैठे।") + "</p>" + pick("kind", [["letters", t("Letters", "अक्षर")], ["digits", t("Numbers", "अंक")], ["e", t("Turning E", "घूमता E")]], N.kind) + pick("eye", EYES(), N.eye) + b("go", t("Start", "शुरू करें"), null, "pri wide") + (N.res.length ? out("", N.res) : "");
    },
    mounted: function (ctx) { var c = ctx.el.querySelector("[data-cal]"); if (c) SC.calibrate(c, ctx.refresh, A.lang()); },
    act: function (a, el, ctx) {
      var v = el.getAttribute("data-v"); if (a === "copy" || a === "scribe") return send(a, t("Letter contrast on a phone, 1 m", "फ़ोन पर अक्षर कॉन्ट्रास्ट, 1 m"), N.res, ctx);
      if (a === "eye" || a === "kind") N[a] = v; if (a === "go") { N.i = 0; N.best = null; N.sym = null; }
      if (a === "right") { var ok = +v >= 2, end = !ok || N.i === ST.length - 1; if (ok) N.best = ST[N.i].contrast; N.last = N.sym; N.sym = null; if (end) { N.res.push(eyeName(N.eye) + ": " + (N.best == null ? t("the darkest letters were not read", "सबसे गहरे अक्षर भी नहीं पढ़े") : t("lowest contrast read", "सबसे कम पढ़ा कॉन्ट्रास्ट") + " " + (N.best * 100).toFixed(N.best < 0.1 ? 1 : 0) + "%" + (ok ? ", " + t("the lowest this screen can show", "इस स्क्रीन की सबसे कम सीमा") : ""))); N.i = -1; } else N.i++; }
      ctx.refresh();
    },
    closed: function () { N = null; }
  });

  /* ---------- pupil light response, research ---------- */
  var P = null, off = null;
  function stopCam() { if (off) off(); off = null; }
  A.add({ id: "pupil", title: ["Pupil light response (research)", "पुतली की प्रतिक्रिया (शोध)"],
    render: function () {
      if (!P) P = { eye: "R", res: [], msg: "" };
      return '<p class="warn">' + t("Research only. It gives a ratio to the iris, not millimetres and not a pupil index. Always look at the pupils yourself.", "केवल शोध के लिए। यह iris का अनुपात देता है, मिलीमीटर या कोई पुतली सूचकांक नहीं। पुतलियां हमेशा खुद देखें।") + "</p><p>" + t("Dim room. Back camera 10 to 15 cm from the eye, the iris filling the circle. The light comes on after 1 second and the reading takes 5 seconds.", "कम रोशनी। पिछला कैमरा आंख से 10 से 15 cm, iris गोले में भरे। 1 सेकंड बाद रोशनी जलेगी और जांच 5 सेकंड चलेगी।") + "</p>" + pick("eye", EYES().slice(0, 2), P.eye) + '<div class="ee-cam"><video id="eeV" playsinline muted autoplay></video><i aria-hidden="true"></i></div><p id="eeM" role="status">' + esc(P.msg) + "</p>" + b("cam", t("Open the camera", "कैमरा खोलें")) + b("go", t("Read for 5 seconds", "5 सेकंड पढ़ें"), null, "pri") + (P.res.length ? out("", P.res) : "");
    },
    act: function (a, el, ctx) {
      var v = el.getAttribute("data-v"), say = function (m) { P.msg = m; var e = D.getElementById("eeM"); if (e) e.textContent = m; };
      if (a === "copy" || a === "scribe") return send(a, t("Pupil light response, research reading", "पुतली की प्रतिक्रिया, शोध रीडिंग"), P.res, ctx);
      if (a === "eye") { P.eye = v; stopCam(); return ctx.refresh(); }
      if (a === "cam") { var m = G.navigator.mediaDevices; stopCam(); if (!m) return say(t("The camera did not open.", "कैमरा नहीं खुला।")); m.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 }, frameRate: { ideal: 60 } } }).then(function (st) { if (!P) return st.getTracks().forEach(function (x) { x.stop(); }); D.getElementById("eeV").srcObject = st; P.track = st.getVideoTracks()[0]; off = function () { try { if (P && P.track) P.track.applyConstraints({ advanced: [{ torch: false }] }).then(null, function () {}); } catch (e) {} st.getTracks().forEach(function (x) { x.stop(); }); if (P) P.track = null; }; var c = P.track.getCapabilities && P.track.getCapabilities(); say(c && c.torch ? t("Camera ready", "कैमरा तैयार") : t("This phone does not let the app use its light here. Use a pen torch when the app says so.", "यह फ़ोन ऐप को यहां लाइट नहीं देता। ऐप कहे तब पेन टॉर्च जलाएं।")); }, function () { say(t("The camera did not open. Allow it in the phone's settings.", "कैमरा नहीं खुला। फ़ोन की सेटिंग में अनुमति दें।")); }); return; }
      if (a === "go") {
        var vd = D.getElementById("eeV"); if (!P.track || !vd.videoWidth || P.busy) return say(t("Open the camera first.", "पहले कैमरा खोलें।"));
        var cv = D.createElement("canvas"), W = 160, H = 160, x = cv.getContext("2d", { willReadFrequently: true }), fr = [], t0 = null, lit = false, me = P, last = -1; cv.width = W; cv.height = H; P.busy = true; say(t("Hold still", "स्थिर रखें"));
        (function f(now) { if (P !== me || !P.track) return; if (now != null && vd.currentTime !== last) { last = vd.currentTime; if (t0 == null) t0 = now; var tm = now - t0, sd = Math.min(vd.videoWidth, vd.videoHeight) * 0.5; if (!lit && tm >= 1000) { lit = true; try { P.track.applyConstraints({ advanced: [{ torch: true }] }).then(null, function () {}); } catch (e) {} say(t("Light on now", "अब रोशनी")); }
          x.drawImage(vd, (vd.videoWidth - sd) / 2, (vd.videoHeight - sd) / 2, sd, sd, 0, 0, W, H); var d = x.getImageData(0, 0, W, H).data, g = new Float32Array(W * H), i; for (i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.6 + d[i * 4 + 1] * 0.3 + d[i * 4 + 2] * 0.1; var r = C.pupil(g, W, H); fr.push({ t: tm, ratio: r ? r.ratio : null });
          if (tm >= 5000) { P.busy = false; try { P.track.applyConstraints({ advanced: [{ torch: false }] }).then(null, function () {}); } catch (e) {} var z = C.response(fr, 1000); if (z) P.res.push(eyeName(P.eye) + ": " + t("start", "शुरू") + " " + z.base + ", " + t("smallest", "सबसे छोटा") + " " + z.min + " " + t("of the iris", "iris का") + ", " + z.change + "%, " + z.ms + " ms, " + t("frames read", "फ़्रेम पढ़े") + " " + z.read + "%"); P.msg = z ? "" : t("Could not read this pupil. Try closer, in better focus, or examine by hand.", "यह पुतली पढ़ी नहीं जा सकी। पास से, साफ़ फ़ोकस में कोशिश करें, या हाथ से जांचें।"); stopCam(); return ctx.refresh(); } } G.requestAnimationFrame(f); })(null);
      }
    },
    closed: function () { stopCam(); P = null; }
  });
})(window);
