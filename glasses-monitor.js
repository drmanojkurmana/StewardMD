/* glasses-monitor.js: a photo from smart glasses to monitor values, for testers (item 007). Flag smd_glasses, off by default. No glasses SDK in the
 * app: Meta's page still says that apps cannot be submitted yet and does not confirm India (developers.meta.com/wearables/faq, read 26 Dec 2026).
 * The photo comes through the phone's photo picker, is read on this phone only (SMD_AI.readImageLocal, icu-monitor-parser.js), the doctor checks
 * each value, and the phone's voice speaks them, which plays in glasses that are paired as headphones. Nothing is charted. */
(function (G) {
  "use strict";
  var A = G.SMD_ACC, t = A.t, esc = A.esc, D = G.document, S = null;
  var F = [["hr", "Heart rate", "हृदय गति"], ["spo2", "SpO2", "SpO2"], ["rr", "Respiratory rate", "श्वसन दर"], ["sbp", "Systolic pressure", "सिस्टोलिक"], ["dbp", "Diastolic pressure", "डायस्टोलिक"], ["map", "Mean pressure", "औसत दबाव"], ["temp", "Temperature", "तापमान"], ["etco2", "End-tidal CO2", "End-tidal CO2"]];
  function speech(v) { return F.filter(function (f) { return v[f[0]] !== "" && v[f[0]] != null; }).map(function (f) { return f[1] + " " + v[f[0]]; }).join(". "); }
  A.add({ id: "glasses", title: ["Glasses photo (research)", "चश्मे की फ़ोटो (शोध)"],
    render: function () { if (!S) S = { v: null, msg: "" }; return '<p class="warn">' + t("For testers, on a simulator or your own monitor photo. Get the hospital's written permission before any camera is used near patients. Nothing is charted.", "केवल टेस्टर के लिए, सिम्युलेटर या अपनी मॉनिटर फ़ोटो पर। मरीजों के पास कैमरे से पहले अस्पताल की लिखित अनुमति लें। कुछ भी दर्ज नहीं होता।") + '</p><label class="b pri wide bp-file">' + t("Choose the monitor photo", "मॉनिटर की फ़ोटो चुनें") + '<input id="glF" type="file" accept="image/*"></label><p role="status">' + esc(S.msg) + "</p>" + (S.v ? "<p>" + t("Check every value against the photo and correct it.", "हर मान फ़ोटो से मिलाएं और ठीक करें।") + '</p><img class="gl-img" alt="" src="' + S.img + '"><div class="bp-num">' + F.map(function (f) { return '<label class="bp-l">' + t(f[1], f[2]) + '<input inputmode="decimal" data-f="' + f[0] + '" value="' + esc(S.v[f[0]] == null ? "" : S.v[f[0]]) + '"></label>'; }).join("") + '</div><button type="button" class="b pri wide" data-a="say">' + t("These are right: speak them", "ये सही हैं: बोलें") + "</button>" : ""); },
    mounted: function (ctx) {
      var i = D.getElementById("glF"), me = S; i.onchange = function () { var f = i.files[0]; if (!f) return; var r = new G.FileReader(); r.onload = function () { if (S !== me) return; S.img = r.result; S.msg = t("Reading on this phone", "इसी फ़ोन पर पढ़ा जा रहा है"); S.v = {}; ctx.refresh(); var R = G.SMD_AI && G.SMD_AI.readImageLocal; (R ? R(r.result, "monitor") : Promise.resolve({ error: "ocr-unavailable" })).then(function (o) { if (S !== me) return; S.v = o && o.fields || {}; S.msg = o && !o.error && Object.keys(S.v).length ? "" : t("Nothing was read with confidence. Type the values.", "भरोसे से कुछ नहीं पढ़ा गया। मान टाइप करें।"); ctx.refresh(); }, function () { if (S === me) { S.msg = t("Reading failed. Type the values.", "पढ़ना नहीं हुआ। मान टाइप करें।"); ctx.refresh(); } }); }; r.readAsDataURL(f); };
      ctx.el.querySelectorAll("[data-f]").forEach(function (x) { x.oninput = function () { S.v[x.getAttribute("data-f")] = x.value.trim(); }; });
    },
    act: function (a) { if (a !== "say") return; var x = speech(S.v); if (!x) return; try { var u = new G.SpeechSynthesisUtterance(x); u.lang = "en-IN"; G.speechSynthesis.cancel(); G.speechSynthesis.speak(u); } catch (e) {} },
    closed: function () { S = null; }
  });
  G.GLASSES_MONITOR = { speech: speech };
})(window);
