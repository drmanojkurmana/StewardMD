/* icu-timeline-ui.js: the 72-hour ICU timeline screen (item 008), a tool of accessory-shell.js. Flag smd_time_machine. State: icu-timeline.js.
 * Reads the patient open in ICU. Grey means no data. It never says which organ caused the illness. */
(function (G) {
  "use strict";
  var A = G.SMD_ACC, M = G.ICU_TIMELINE, t = A.t, esc = A.esc, D = G.document, H = 3600000, S = null, playing = 0;
  var view3d = null, loading3d = 0, tok3d = 0, note3d = "";
  var NAME = { brain: ["Brain", "मस्तिष्क"], lungs: ["Breathing", "श्वसन"], heart: ["Circulation", "रक्त संचार"], liver: ["Liver", "लिवर"], kidneys: ["Kidneys", "किडनी"], blood: ["Clotting", "क्लॉटिंग"] };
  var COL = ["#2f9e6e", "#b9b02f", "#e39a2d", "#dd6231", "#b3262e"], NONE = "#8b939d";
  var WHY = { none: ["No value charted within the limit", "सीमा के अंदर कोई मान दर्ज नहीं"], fio2: ["FiO2 not charted, so no score", "FiO2 दर्ज नहीं, इसलिए स्कोर नहीं"], support: ["Breathing support not known then, so no score", "उस समय श्वसन सहायता पता नहीं, इसलिए स्कोर नहीं"], unit: ["Drug dose not in mcg/kg/min, so no score", "दवा की मात्रा mcg/kg/min में नहीं, इसलिए स्कोर नहीं"], start: ["Drug history had not started yet", "दवा का रिकॉर्ड तब शुरू नहीं हुआ था"] };
  var ERR3D = { webgl: ["3D is not available on this device. Showing flat view.", "इस डिवाइस पर 3D उपलब्ध नहीं है। सपाट चित्र दिखाया जा रहा है।"], timeout: ["3D took too long to load. Showing flat view.", "3D लोड होने में देर लगी। सपाट चित्र दिखाया जा रहा है।"], lost: ["3D stopped. Showing flat view.", "3D बंद हो गया। सपाट चित्र दिखाया जा रहा है।"], load: ["Could not load 3D. Check your connection. Showing flat view.", "3D लोड नहीं हुआ। कनेक्शन जांचें। सपाट चित्र दिखाया जा रहा है।"], off: ["3D is turned off. Showing flat view.", "3D बंद रखा गया है। सपाट चित्र दिखाया जा रहा है।"] };
  function raw() { try { var s = G.ICU && G.ICU.state && G.ICU.state(); return s && s.patient && (s.patient.name || s.patient.diagnosis || s.patient.bed || (s.vitals || []).length) ? JSON.parse(JSON.stringify(s)) : null; } catch (e) { return null; } }
  function run(id, v) { var r = G.MEDCALC.run(id, v); return r && r.raw; } // MEDCALC wraps the calculator's own answer
  function when(ts, day) { var d = new Date(ts); return (day === false ? "" : d.toLocaleDateString(A.lang() === "hi" ? "hi-IN" : "en-GB", { day: "numeric", month: "short" }) + " ") + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  function ago(a, b) { var m = Math.round((b - a) / 60000); return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + m % 60 + " min" : ""); }
  function scoresOf(o) { var r = {}; M.ORGANS.forEach(function (k) { r[k] = o[k].score; }); return r; }
  function body(o) {
    function f(k) { var s = o[k].score; return s == null ? 'fill="' + NONE + '" fill-opacity=".35" stroke="' + NONE + '" stroke-dasharray="4 3" stroke-width="2"' : 'fill="' + COL[s] + '" stroke="#fff" stroke-width="1.5"'; }
    return '<svg class="tm-body" id="tmSvg" viewBox="0 0 200 330" role="img" aria-label="' + t("Six organ systems", "छह अंग प्रणालियां") + '"><path d="M100 6c-20 0-32 14-32 34 0 18 8 30 18 36v12c-26 4-46 12-50 34l-10 92h20l12-66 4 60-6 116h88l-6-116 4-60 12 66h20l-10-92c-4-22-24-30-50-34V76c10-6 18-18 18-36 0-20-12-34-32-34z" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="2.5"/>' +
      "<path " + f("brain") + ' d="M100 14c-16 0-25 10-25 23 0 9 7 14 14 15h22c7-1 14-6 14-15 0-13-9-23-25-23z"/><path ' + f("lungs") + ' d="M92 98c-18 2-28 24-28 50 0 8 6 10 12 8l16-7zM108 98c18 2 28 24 28 50 0 8-6 10-12 8l-16-7z"/><path ' + f("heart") + ' d="M103 151c-10-8-16-15-16-23 0-6 4-10 9-10 3 0 6 2 7 5 1-3 4-5 7-5 5 0 9 4 9 10 0 8-6 15-16 23z"/><path ' + f("liver") + ' d="M66 172c14-7 40-7 56-1-4 10-14 14-24 14-6 9-14 14-24 13-7-3-10-15-8-26z"/><path ' + f("kidneys") + ' d="M78 206c-8 0-12 8-12 17s5 16 11 16 6-6 4-10 0-6 2-9c3-5 2-14-5-14zM122 206c8 0 12 8 12 17s-5 16-11 16-6-6-4-10 0-6-2-9c-3-5-2-14-5-14z"/><path ' + f("blood") + ' d="M100 244c8 11 13 18 13 25a13 13 0 0 1-26 0c0-7 5-14 13-25z"/></svg>';
  }
  function listHtml(o) {
    return '<ul class="tm-list">' + M.ORGANS.map(function (k) { var x = o[k]; return '<li data-o="' + k + '" data-s="' + (x.score == null ? "none" : x.score) + '"><i style="background:' + (x.score == null ? "transparent" : COL[x.score] + (x.score === 4 ? ";color:#fff" : "")) + '"' + (x.score == null ? ' class="no"' : "") + ">" + (x.score == null ? "?" : x.score) + "</i><span><b>" + t(NAME[k]) + "</b>" + (x.text ? "<em>" + esc(x.text) + (x.ts ? ", " + when(x.ts, false) + " (" + ago(x.ts, S.T) + ")" : "") + "</em>" : "") + (x.why ? "<em>" + t(WHY[x.why]) + "</em>" : "") + "</span></li>"; }).join("") + "</ul>";
  }
  function panel() {
    var o = M.at(S.raw, S.T, run);
    return '<div class="tm-top"><div class="tm-stage">' + body(o) + '<div class="tm-3d" id="tm3d" hidden></div><button type="button" class="b tm-3d-btn" id="tm3dBtn" data-a="view3d" aria-pressed="false">' + t("View in 3D", "3D में देखें") + '</button><p class="tm-3d-note mute" id="tm3dNote" role="status" aria-live="polite">' + (note3d ? esc(note3d) : "") + '</p></div><div id="tmL">' + listHtml(o) + "</div></div>" + '<div id="tmD">' + drugs() + "</div>";
  }
  function drugs() { if (!M.known(S.raw, "inf", S.T)) return ""; var l = M.drugsAt(S.raw, S.T); return "<h3>" + t("Infusions running", "चल रहे इन्फ़्यूज़न") + "</h3>" + (l.length ? "<ul>" + l.map(function (r) { return "<li>" + esc(r.drug) + (r.dose != null ? " " + esc(r.dose + " " + r.unit) : "") + (r.rate != null ? ", " + esc(r.rate) + " mL/h" : "") + "</li>"; }).join("") + "</ul>" : "<p>" + t("None charted", "कोई दर्ज नहीं") + "</p>"); }
  function ui3d(on, busy, note) {
    var svg = D.getElementById("tmSvg"), box = D.getElementById("tm3d"), btn = D.getElementById("tm3dBtn"), nt = D.getElementById("tm3dNote");
    if (svg) { if (on) svg.setAttribute("hidden", ""); else svg.removeAttribute("hidden"); }
    if (box) { if (on) box.removeAttribute("hidden"); else box.setAttribute("hidden", ""); }
    if (btn) {
      btn.disabled = !!busy;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.textContent = busy ? t("Loading 3D...", "3D लोड हो रहा है...") : on ? t("Flat view", "सपाट चित्र") : t("View in 3D", "3D में देखें");
    }
    if (note !== undefined) note3d = note;
    if (nt) nt.textContent = note3d;
  }
  function drop3d(note) {
    tok3d++; loading3d = 0;
    if (view3d) { try { view3d.dispose(); } catch (e) {} view3d = null; }
    ui3d(false, false, note);
  }
  function ensureAtlas3d() {
    if (G.ATLAS3D && G.ATLAS3D.mountOrgans) return Promise.resolve(G.ATLAS3D);
    var p = G.SMD_LAZY_BOOT && G.SMD_LAZY_BOOT.load ? G.SMD_LAZY_BOOT.load("atlas") : null;
    if (p && p.then) return p.then(function () { if (G.ATLAS3D && G.ATLAS3D.mountOrgans) return G.ATLAS3D; throw new Error("no atlas3d"); });
    return A.js("atlas3d.js").then(function () { if (G.ATLAS3D && G.ATLAS3D.mountOrgans) return G.ATLAS3D; throw new Error("no atlas3d"); });
  }
  function open3d() {
    var host = D.getElementById("tm3d"); if (!host || !S) return;
    if (view3d || loading3d) return;
    var mine = ++tok3d; loading3d = 1; note3d = "";
    ui3d(false, true, "");
    ensureAtlas3d().then(function (A3) {
      if (mine !== tok3d || !S || !D.getElementById("tm3d")) return;
      if (A3.enabled && !A3.enabled()) { drop3d(t(ERR3D.off)); return; }
      var dark = D.body && D.body.classList && D.body.classList.contains("dark");
      var sc = scoresOf(M.at(S.raw, S.T, run));
      view3d = A3.mountOrgans(host, sc, {
        palette: COL, none: NONE, timeout: 12000,
        bg: dark ? [0.027, 0.075, 0.094] : [0.91, 0.93, 0.95],
        label: t("3D view of five organs coloured by SOFA-2 score. Drag or use arrow keys to turn.", "पांच अंगों का 3D चित्र, SOFA-2 अंक के रंगों में। घुमाने के लिए खींचें या तीर कुंजी दबाएं।"),
        onReady: function () {
          if (mine !== tok3d || !S) return;
          loading3d = 0;
          ui3d(true, false, t("Drag to turn. Clotting is in the list only (blood has no single organ).", "घुमाने के लिए खींचें। क्लॉटिंग सिर्फ़ सूची में है (रक्त का कोई एक अंग नहीं होता)।"));
        },
        onError: function (why) {
          if (mine !== tok3d) return;
          drop3d(t(ERR3D[why] || ERR3D.load));
        }
      });
    }).catch(function () {
      if (mine !== tok3d) return;
      drop3d(t(ERR3D.load));
    });
  }
  function paintPlay() {
    var b = D.querySelector('#smdAcc [data-a="play"]');
    if (!b) return;
    b.setAttribute("aria-pressed", String(!!playing));
    b.textContent = playing ? t("Stop", "रोकें") : t("Play", "चलाएं");
  }
  A.add({ id: "timemachine", title: ["72-hour timeline", "72 घंटे की टाइमलाइन"],
    render: function () {
      drop3d("");
      if (!S) { var r = raw(); if (!r) return "<p>" + t("Open a patient in ICU first.", "पहले ICU में मरीज खोलें।") + "</p>"; M.track(r, Date.now()); var now = Date.now(), f = M.firstTs(r) || now, a = Math.max(now - 72 * H, Math.min(f, now - H)); S = { raw: r, a: a, b: now, T: now }; }
      var h = S.raw.history || {}, m = M.marks(S.raw, S.a, S.b), W = S.b - S.a, p = function (x) { return (x - S.a) / W * 100; };
      return '<b class="big" id="tmT">' + when(S.T) + '</b><p class="mute" id="tmA">' + ago(S.T, S.b) + " " + t("ago", "पहले") + '</p><div class="tm-line"><div class="tm-marks" aria-hidden="true">' + m.map(function (x) { return '<i class="' + x.kind + '" style="left:' + p(x.ts).toFixed(2) + '%"></i>'; }).join("") + (h.since > S.a ? '<u style="width:' + p(Math.min(h.since, S.b)).toFixed(2) + '%"></u>' : "") + '</div><input id="tmR" type="range" min="0" max="' + Math.round(W / 60000) + '" step="15" value="' + Math.round((S.T - S.a) / 60000) + '" aria-label="' + t("Time", "समय") + '"><div class="tm-ends"><span>' + when(S.a) + "</span><span>" + t("Now", "अभी") + "</span></div></div>" +
        '<div class="rowx"><button type="button" class="b" data-a="less">' + t("1 h earlier", "1 घंटा पहले") + '</button><button type="button" class="b" data-a="more">' + t("1 h later", "1 घंटा बाद") + '</button><button type="button" class="b" data-a="play" aria-pressed="' + !!playing + '">' + (playing ? t("Stop", "रोकें") : t("Play", "चलाएं")) + '</button></div><div id="tmP">' + panel() + "</div>" +
        (m.length ? "<h3>" + t("Drug starts, changes and stops", "दवा शुरू, बदलाव और बंद") + "</h3><ul>" + m.slice(-20).reverse().map(function (x) { return "<li>" + when(x.ts) + ": " + esc(x.drug) + " " + (x.kind === "stop" ? t("stopped", "बंद") : x.first ? t("already running when the record began", "रिकॉर्ड शुरू होने पर पहले से चालू") : x.kind === "start" ? t("started", "शुरू") : t("changed", "बदला")) + (x.dose != null ? ", " + esc(x.dose + " " + x.unit) : "") + "</li>"; }).join("") + "</ul>" : "") +
        '<p class="warn">' + (h.since ? t("Blood gas, ventilator and infusion history began on", "ब्लड गैस, वेंटिलेटर और इन्फ़्यूज़न का रिकॉर्ड शुरू हुआ") + " " + when(h.since) + ". " + t("Before that they are not known, which does not mean normal.", "उससे पहले का पता नहीं, इसका मतलब सामान्य नहीं है।") : t("No blood gas, ventilator or infusion history yet.", "अभी ब्लड गैस, वेंटिलेटर या इन्फ़्यूज़न का रिकॉर्ड नहीं।")) + "</p>" +
        '<p class="mute">' + t("Numbers are SOFA-2 (JAMA 2025), one organ at a time, from the value charted last at this time and not the worst of 24 hours. The ICU score panel still uses the older SOFA, so the two can differ. Urine output, dialysis and delirium drugs are not counted here. Grey means no data. A value stands for 4 h (vitals), 12 h (GCS, blood gas) or 24 h (laboratory): this is a display limit, not a guideline.", "अंक SOFA-2 (JAMA 2025) के हैं, एक-एक अंग, इस समय तक दर्ज आख़िरी मान से, 24 घंटे के सबसे ख़राब मान से नहीं। ICU स्कोर पैनल अभी पुराना SOFA इस्तेमाल करता है, इसलिए फ़र्क़ हो सकता है। पेशाब, डायलिसिस और डिलीरियम की दवा नहीं गिनी। ग्रे मतलब डेटा नहीं। मान 4 घंटे (वाइटल), 12 घंटे (GCS, ब्लड गैस) या 24 घंटे (लैब) तक माना जाता है: यह दिखाने की सीमा है, गाइडलाइन नहीं।") + "</p>" +
        '<p class="mute">' + t("Reference", "संदर्भ") + ": Ranzani OT, et al. SOFA-2. JAMA 2025;334(23):2090-2103</p>";
    },
    mounted: function () { var r = D.getElementById("tmR"); if (r) r.addEventListener("input", function () { halt(); S.T = +r.value + 15 > +r.max ? S.b : S.a + r.value * 60000; live(); paintPlay(); }); },
    act: function (a, el, ctx) {
      if (a === "view3d") { if (view3d || loading3d) drop3d(""); else open3d(); return; }
      if (a === "less" || a === "more") { halt(); S.T = Math.max(S.a, Math.min(S.b, S.T + (a === "less" ? -H : H))); live(); paintPlay(); return; }
      if (a === "play") {
        if (playing) halt();
        else { if (S.T >= S.b) S.T = S.a; playing = G.setInterval(function () { if (!S || !D.getElementById("tmP")) return halt(); S.T = Math.min(S.b, S.T + H); live(); if (S.T >= S.b) { halt(); paintPlay(); } }, 500); }
        paintPlay(); return;
      }
      ctx.refresh();
    },
    closed: function () { halt(); drop3d(""); S = null; }
  });
  function halt() { G.clearInterval(playing); playing = 0; }
  function live() {
    var o = M.at(S.raw, S.T, run);
    D.getElementById("tmT").textContent = when(S.T);
    D.getElementById("tmA").textContent = ago(S.T, S.b) + " " + t("ago", "पहले");
    D.getElementById("tmR").value = Math.round((S.T - S.a) / 60000);
    var l = D.getElementById("tmL"), d = D.getElementById("tmD");
    if (l) l.innerHTML = listHtml(o);
    if (d) d.innerHTML = drugs();
    if (view3d) { view3d.update(scoresOf(o)); return; }
    var svg = D.getElementById("tmSvg");
    if (svg) { var wasHidden = svg.hasAttribute("hidden"); svg.outerHTML = body(o); if (wasHidden) { var ns = D.getElementById("tmSvg"); if (ns) ns.setAttribute("hidden", ""); } }
  }
})(window);
