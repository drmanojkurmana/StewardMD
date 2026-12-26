/* foot-vibration.js: foot vibration from the phone, for research (item 108). Flag smd_vibration_foot, off by default. A tool of accessory-shell.js.
 * The phone repeats one fixed Core Haptics pattern (local-plugins/capacitor-bedside-sensors, vibrate) at the big toe, with buzzes and silent
 * trials in random order. It is NOT a 128 Hz tuning fork: no cut-off, only counts. The fork and monofilament steps beside it are the
 * bedside tests, with the rule of the IWGDF 2023 practical guidelines (confirmed on iwgdfguidelines.org, Dec 2026). */
(function (G) {
  "use strict";
  var A = G.SMD_ACC, t = A.t, esc = A.esc, D = G.document, vault = A.vault("footvib");
  var REF = { label: "IWGDF Practical Guidelines on the prevention and management of diabetes-related foot disease, 2023", url: "https://iwgdfguidelines.org/practical-guidelines-2023/" };
  function plugin() { var C = G.Capacitor; return C && C.Plugins && C.Plugins.BedsideSensors || null; }
  /* 4 buzzes and 2 silent trials for each foot, shuffled */
  function plan(rnd) { var a = [1, 1, 1, 1, 0, 0], i, j, x; for (i = a.length - 1; i > 0; i--) { j = Math.floor(rnd() * (i + 1)); x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  function score(plan_, said) { var r = { felt: 0, buzz: 0, falseYes: 0, silent: 0 }; plan_.forEach(function (p, i) { if (said[i] == null) return; if (p) { r.buzz++; if (said[i]) r.felt++; } else { r.silent++; if (said[i]) r.falseYes++; } }); return r; }
  /* IWGDF: a site is repeated twice with at least one mock, 3 questions; 2 of 3 right means the sensation is there */
  function iwgdf(right) { return right == null ? null : right >= 2 ? "present" : "absent"; }
  var S = null, STEPS = { fork: [["Put the vibrating 128 Hz fork on the skin over the bone on the back of the end part of the big toe, straight on and with steady pressure.", "कंपन करता 128 Hz फ़ोर्क अंगूठे के आख़िरी हिस्से की ऊपरी हड्डी पर सीधा, एक जैसे दबाव से रखें।"], ["Repeat twice and add at least one mock with the fork not vibrating: 3 questions in all.", "दो बार दोहराएं और कम से कम एक बार बिना कंपन के रखें: कुल 3 सवाल।"]], mono: [["10 g monofilament, straight on, until it bends, about 2 seconds. Not on an ulcer, callus or scar.", "10 g मोनोफ़िलामेंट सीधा, मुड़ने तक, लगभग 2 सेकंड। घाव, गट्ठे या निशान पर नहीं।"], ["Three sites on each foot. At each site twice, with at least one mock: 3 questions for each site.", "हर पैर में तीन जगह। हर जगह दो बार, कम से कम एक बार बिना छुए: हर जगह 3 सवाल।"]] };
  function fresh() { return { foot: "R", i: 0, said: { R: [], L: [] }, plan: { R: plan(Math.random), L: plan(Math.random) }, cased: null, press: "", ask: false, fork: {}, mono: {}, model: "" }; }
  function pick(name, v, cur, label) { return '<button type="button" class="b' + (cur === v ? " on" : "") + '" aria-pressed="' + (cur === v) + '" data-a="' + name + '" data-v="' + v + '">' + label + "</button>"; }
  function rowQ(kind, key, label) { var v = S[kind][key]; return '<div class="card"><b>' + label + '</b><div class="rowx">' + [0, 1, 2, 3].map(function (n) { return pick("q" + kind, key + ":" + n, v == null ? null : key + ":" + v, n + " / 3"); }).join("") + "</div>" + (v == null ? "" : "<p>" + (iwgdf(v) === "present" ? t("2 or 3 of 3 right: the sensation is present at this site.", "3 में 2 या 3 सही: इस जगह संवेदना है।") : t("Fewer than 2 of 3 right: the sensation is absent at this site.", "3 में 2 से कम सही: इस जगह संवेदना नहीं है।")) + "</p>") + "</div>"; }
  A.add({ id: "footvib", title: ["Foot vibration (research)", "पैर में कंपन (शोध)"],
    render: function () {
      if (!S) S = fresh(); var f = S.foot, p = S.plan[f], n = S.said[f].length, h = "", R = { R: t("Right foot", "दायां पैर"), L: t("Left foot", "बायां पैर") };
      h += '<p class="warn">' + t("A phone is not a 128 Hz tuning fork. These counts have no cut-off and do not diagnose neuropathy. Use the fork and the monofilament below for care.", "फ़ोन 128 Hz का ट्यूनिंग फ़ोर्क नहीं है। इन गिनतियों की कोई सीमा नहीं है और इनसे न्यूरोपैथी का निदान नहीं होता। इलाज के लिए नीचे का फ़ोर्क और मोनोफ़िलामेंट इस्तेमाल करें।") + "</p>";
      h += '<div class="card"><p>' + t("Phone case", "फ़ोन का कवर") + '</p><div class="rowx">' + pick("case", "on", S.cased, t("On", "लगा है")) + pick("case", "off", S.cased, t("Off", "नहीं है")) + "</div><p>" + t("How the phone touches the toe", "फ़ोन अंगूठे से कैसे लगा है") + '</p><div class="rowx">' + pick("press", "edge", S.press, t("Bottom edge", "निचला किनारा")) + pick("press", "back", S.press, t("Flat back", "पिछला हिस्सा")) + "</div></div>";
      h += '<div class="rowx">' + pick("foot", "R", f, R.R) + pick("foot", "L", f, R.L) + "</div>";
      if (!plugin()) h += '<p class="bad" role="status">' + t("The fixed buzz needs the StewardMD iPhone app.", "तय कंपन के लिए StewardMD iPhone ऐप चाहिए।") + "</p>";
      else if (S.cased == null || !S.press) h += "<p>" + t("Choose the case and the contact first, so that visits can be compared.", "पहले कवर और संपर्क चुनें, ताकि विज़िट की तुलना हो सके।") + "</p>";
      else if (n >= p.length) { var q = score(p, S.said[f]); h += '<div class="card"><b class="big">' + q.felt + " / " + q.buzz + "</b><p>" + t("buzzes felt", "कंपन महसूस हुए") + ". " + t("Said yes to silence", "बिना कंपन के हां कहा") + ": " + q.falseYes + " / " + q.silent + "</p></div>"; }
      else h += '<div class="card"><p>' + t("Trial", "बार") + " " + (n + 1) + " / " + p.length + "</p>" + (S.ask ? "<p>" + t("Ask: did you feel it?", "पूछें: क्या महसूस हुआ?") + '</p><div class="rowx"><button type="button" class="b pri" data-a="yes">' + t("Yes", "हां") + '</button><button type="button" class="b" data-a="no">' + t("No", "नहीं") + "</button></div>" : '<button type="button" class="b pri wide" data-a="buzz">' + t("Next trial", "अगली बार") + "</button>") + "</div>";
      h += "<h3>" + t("128 Hz tuning fork", "128 Hz ट्यूनिंग फ़ोर्क") + "</h3><ol>" + STEPS.fork.map(function (x) { return "<li>" + t(x) + "</li>"; }).join("") + "</ol>" + rowQ("fork", "R", R.R) + rowQ("fork", "L", R.L);
      h += "<h3>" + t("10 g monofilament", "10 g मोनोफ़िलामेंट") + "</h3><ol>" + STEPS.mono.map(function (x) { return "<li>" + t(x) + "</li>"; }).join("") + "</ol>" + ["R", "L"].map(function (s) { return [1, 2, 3].map(function (k) { return rowQ("mono", s + k, R[s] + ", " + t("site", "जगह") + " " + k); }).join(""); }).join("");
      return h + '<button type="button" class="b wide" data-a="keep">' + t("Save this visit on this phone (no name)", "यह विज़िट इस फ़ोन पर रखें (बिना नाम)") + '</button><button type="button" class="b wide" data-a="again">' + t("Start again", "फिर से") + '</button><p class="mute">' + t("Reference", "संदर्भ") + ': <a href="' + REF.url + '" target="_blank" rel="noopener noreferrer">' + esc(REF.label) + "</a></p>";
    },
    act: function (a, el, ctx) {
      var v = el.getAttribute("data-v");
      if (a === "case") S.cased = v; if (a === "press") S.press = v; if (a === "foot") { S.foot = v; S.ask = false; }
      if (a === "qfork" || a === "qmono") { var k = v.split(":"); S[a.slice(1)][k[0]] = +k[1]; }
      if (a === "yes" || a === "no") { S.said[S.foot].push(a === "yes" ? 1 : 0); S.ask = false; }
      if (a === "again") S = fresh();
      if (a === "buzz") { var on = S.plan[S.foot][S.said[S.foot].length], z = plugin(), me = S; el.disabled = true; Promise.resolve(z.vibrate({ ms: on ? 1000 : 0, intensity: 1, sharpness: 0.5 })).then(function (r) { if (r && r.model) me.model = r.model; }, function () {}).then(function () { G.setTimeout(function () { if (S === me && A.current() === "footvib") { S.ask = true; ctx.refresh(); } }, on ? 1100 : 1100); }); return; }
      if (a === "keep") { vault.get().then(function (o) { o = o || { v: [] }; o.v.push({ d: new Date().toISOString().slice(0, 10), model: S.model, cased: S.cased, press: S.press, R: score(S.plan.R, S.said.R), L: score(S.plan.L, S.said.L), fork: S.fork, mono: S.mono }); while (o.v.length > 100) o.v.shift(); return vault.set(o); }).then(function (ok) { ctx.say(ok ? t("Saved", "सेव हुआ") : t("Could not save", "सेव नहीं हुआ")); if (ok && G.toast) G.toast(t("Saved", "सेव हुआ")); }); return; }
      ctx.refresh();
    },
    closed: function () { S = null; }
  });
  G.FOOT_VIB = { plan: plan, score: score, iwgdf: iwgdf };
})(window);
