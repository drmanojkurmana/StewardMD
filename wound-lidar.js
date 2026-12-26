/* wound-lidar.js: wound area from the iPhone Pro depth sensor (item 048), research. Flag smd_wound_lidar, off by default. The ARKit screen and
 * the sum of triangles are native (local-plugins/capacitor-bedside-sensors, woundArea). A printed shape of known area on a curved bottle checks
 * the phone first: with an error above 10%, or no check, only the single number is shown, marked research, and no trend. Never a burn percent. */
(function (G) {
  "use strict";
  var A = G.SMD_ACC, t = A.t, esc = A.esc, D = G.document, vault = A.vault("wound"), S = null, LIMIT = 10;
  function plugin() { var C = G.Capacitor; return C && C.Plugins && C.Plugins.BedsideSensors && C.Plugins.BedsideSensors.woundArea ? C.Plugins.BedsideSensors : null; }
  function error(measured, known) { return known > 0 ? Math.round(Math.abs(measured - known) / known * 1000) / 10 : null; }
  function trendOk(checks) { var l = checks.slice(-3); return l.length === 3 && l.every(function (c) { return c.err <= LIMIT; }); }
  A.add({ id: "wound", title: ["Wound area (research)", "घाव का क्षेत्रफल (शोध)"],
    render: function (ctx) {
      if (!S) { S = { checks: [], areas: [], known: "", msg: "", label: "" }; vault.get().then(function (v) { if (S && v) { S.checks = v.checks || []; S.areas = v.areas || []; ctx.refresh(); } }); }
      var ok = trendOk(S.checks), l = S.checks[S.checks.length - 1], mine = S.areas.filter(function (x) { return x.label === S.label; });
      return '<p class="warn">' + t("Research only. It does not measure depth or infection, and it is not a burn percentage.", "केवल शोध के लिए। यह गहराई या संक्रमण नहीं मापता, और यह बर्न प्रतिशत नहीं है।") + "</p>" + (plugin() ? "" : '<p class="bad">' + t("This needs the StewardMD app on an iPhone Pro or iPad Pro with a depth sensor.", "इसके लिए गहराई सेंसर वाले iPhone Pro या iPad Pro पर StewardMD ऐप चाहिए।") + "</p>") +
        "<h3>1. " + t("Check this phone", "इस फ़ोन की जांच") + "</h3><p>" + t("Print a shape of known area, wrap it on a bottle and outline it. Do this 3 times.", "ज्ञात क्षेत्रफल की आकृति छापें, बोतल पर लपेटें और उसकी रेखा खींचें। 3 बार करें।") + '</p><label class="bp-l">' + t("True area in cm2", "असली क्षेत्रफल cm2 में") + '<input id="wlK" type="number" inputmode="decimal" min="1" value="' + esc(S.known) + '"></label><button type="button" class="b wide" data-a="check">' + t("Outline the printed shape", "छपी आकृति की रेखा खींचें") + "</button>" + (l ? "<p>" + t("Last error", "पिछली त्रुटि") + ": " + l.err + "%. " + (ok ? t("Three checks within 10%.", "तीन जांच 10% के अंदर।") : t("Not yet three checks within 10%: numbers are for research only, with no trend.", "अभी 10% के अंदर तीन जांच नहीं: अंक केवल शोध के लिए, बिना ट्रेंड।")) + "</p>" : "") +
        "<h3>2. " + t("Outline the wound", "घाव की रेखा खींचें") + '</h3><label class="bp-l">' + t("Bed or initials, to keep it", "रखने के लिए बेड या नाम के अक्षर") + '<input id="wlL" maxlength="24" value="' + esc(S.label) + '"></label><button type="button" class="b pri wide" data-a="go">' + t("Open the depth camera", "गहराई कैमरा खोलें") + "</button>" + (S.now ? '<div class="card"><b class="big">' + S.now.toFixed(1) + " cm2</b><p>" + (ok ? "" : t("Research only", "केवल शोध")) + "</p></div>" : "") + (ok && mine.length > 1 ? "<h3>" + t("Earlier", "पहले") + "</h3><ul>" + mine.map(function (x) { return "<li>" + esc(x.d) + ": " + x.cm2.toFixed(1) + " cm2</li>"; }).join("") + "</ul>" : "") + '<p role="status">' + esc(S.msg) + "</p>" + (S.areas.length ? '<button type="button" class="b" data-a="wipe">' + t("Delete saved areas", "सेव क्षेत्रफल हटाएं") + "</button>" : "");
    },
    mounted: function () { D.getElementById("wlK").oninput = function (e) { S.known = e.target.value; }; D.getElementById("wlL").oninput = function (e) { S.label = e.target.value.trim(); }; },
    act: function (a, el, ctx) {
      if (a === "wipe") { S.areas = []; return vault.set({ checks: S.checks, areas: [] }).then(ctx.refresh); } var P = plugin(), me = S; if (!P) return; if (a === "check" && !(+S.known > 0)) { S.msg = t("Enter the true area first.", "पहले असली क्षेत्रफल भरें।"); return ctx.refresh(); }
      P.woundArea({ title: a === "check" ? t("Printed shape", "छपी आकृति") : t("Wound", "घाव") }).then(function (r) { if (S !== me) return; if (!r || !(r.cm2 > 0)) { S.msg = t("No area was measured.", "क्षेत्रफल नहीं मापा गया।"); return ctx.refresh(); } S.msg = ""; if (a === "check") S.checks.push({ d: new Date().toISOString().slice(0, 10), cm2: r.cm2, known: +S.known, err: error(r.cm2, +S.known), model: r.model || "" }); else { S.now = r.cm2; if (S.label) S.areas.push({ d: new Date().toISOString().slice(0, 10), label: S.label, cm2: r.cm2 }); } vault.set({ checks: S.checks.slice(-20), areas: S.areas.slice(-200) }).then(ctx.refresh); }, function () { if (S !== me) return; S.msg = t("The depth camera did not start.", "गहराई कैमरा शुरू नहीं हुआ।"); ctx.refresh(); });
    },
    closed: function () { S = null; }
  });
  G.WOUND_LIDAR = { error: error, trendOk: trendOk };
})(window);
