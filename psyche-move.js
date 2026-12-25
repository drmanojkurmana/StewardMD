/* Psychē movement checks: finger tapping on the screen, and shake of a held hand from the phone's motion sensor. ES5. Experimental:
   the evidence for phones is small studies, so a result only compares one person with themselves. Maths in psyche-core.js. */
(function (G) {
  "use strict";
  var host = G.PSYCHE, P = host && host._p, C = G.PSYCHE_CORE, X = host && host._tests, K = host && host._tasks;
  if (!P || !C || !X || !K) return;
  var I = host._internal, D = G.document, T = P.T, esc = I.esc;
  function add(t) { X.add({ id: t.id, group: "move", icon: t.icon, title: t.title, line: t.line, open: function (back) { K.open(t, back); } }); }

  add({ id: "tapping", icon: "bolt", mode: "R", title: T("Finger tapping", "उँगली से टैप करना"), line: T("Speed and rhythm, 10 seconds each hand", "गति और लय, हर हाथ 10 सेकंड"), tests: "Slowness, tiring and freezing, as in antipsychotic parkinsonism.", tip: "Do both hands. Watch the size of the movement yourself: the phone only sees the taps. Experimental.",
    tell: T("Put the phone on a table. Tap the big circle with one finger, as fast and as evenly as you can, until it stops.", "फ़ोन मेज़ पर रखें। एक उँगली से बड़े गोले को जितनी तेज़ और बराबर हो सके छुएँ, जब तक रुकने को न कहे।"),
    pick: function () { return K.modes(this.mode, [["R", T("Right hand", "दायाँ हाथ")], ["L", T("Left hand", "बायाँ हाथ")]]); },
    run: function (box, done, R) {
      var ts = [], t0 = 0, me = this; box.innerHTML = '<div class="psy-bar"><i id="psyT2" style="width:100%"></i></div><button type="button" class="psy-tap round" id="psyT"><b id="psyN">0</b></button>';
      K.press(box, "#psyT", function () { var n = Date.now(); if (!t0) { t0 = n; tick(); } if (n - t0 > 10000) return; ts.push(n); D.getElementById("psyN").textContent = ts.length; });
      function tick() { var left = 10000 - (Date.now() - t0); D.getElementById("psyT2").style.width = Math.max(0, left / 100) + "%"; if (left > 0) return R.at(tick, 100); I.haptic("success"); var r = C.taps(ts, t0, t0 + 10000), h = me.mode === "R" ? "right" : "left"; done({ main: r.n, unit: "taps in 10 seconds, " + h + " hand", name: h + " hand", rows: [["Taps", r.n], ["Usual gap", r.gap == null ? "-" : Math.round(r.gap) + " ms"], ["Unevenness", r.cv == null ? "-" : r.cv + "%"], ["Second half against first half", r.slow == null ? "-" : r.slow > 0 ? r.slow + "% slower" : r.slow < 0 ? -r.slow + "% faster" : "the same"], ["Long stops", r.stops]] }); }
    } });

  add({ id: "tremor", icon: "pulse", mode: "R", title: T("Hand shake", "हाथ का कंपन"), line: T("The phone feels it, 15 seconds", "फ़ोन इसे महसूस करता है, 15 सेकंड"), tests: "How fast and how strong a tremor is, with the phone held in the hand. For lithium, valproate or antipsychotic tremor over time.", tip: "Same phone, same arm position each time. The weight of the phone changes a tremor. Experimental.",
    tell: T("Hold the phone flat in your open hand. Stretch your arm out in front of you and keep still until it buzzes.", "फ़ोन को खुली हथेली पर सीधा रखें। हाथ सामने फैलाएँ और फ़ोन के वाइब्रेट होने तक स्थिर रखें।"),
    pick: function () { return K.modes(this.mode, [["R", T("Right hand", "दायाँ हाथ")], ["L", T("Left hand", "बायाँ हाथ")]]); },
    run: function (box, done, R) {
      var me = this, xs = [], t0 = 0, on = false, HZ = 50;
      function say(t) { box.innerHTML = '<div class="psy-stage big"><span id="psyW">' + t + "</span></div>"; }
      function none() { off(); box.innerHTML = '<div class="psy-warn" role="alert"><p>' + P.en("This phone did not share its motion sensor. Allow motion access for StewardMD in the phone's settings, then try again.") + "</p></div>"; }
      function hear(e) { var a = e.acceleration && e.acceleration.x != null ? e.acceleration : e.accelerationIncludingGravity; if (a && a.x != null && t0) xs.push([Date.now() - t0, a.x, a.y, a.z]); }
      function off() { if (on) G.removeEventListener("devicemotion", hear, true); on = false; }
      var end = R.end; R.end = function () { off(); end(); };
      host._st.onLeave = R.end; // leaving the screen lets go of the sensor
      function go(ok) {
        if (!R.live()) return; if (!ok) return none(); on = true; G.addEventListener("devicemotion", hear, true); say("3"); R.at(function () { say("2"); }, 1000); R.at(function () { say("1"); }, 2000);
        R.at(function () { t0 = Date.now(); (function b() { var left = 15 - Math.floor((Date.now() - t0) / 1000); if (left > 0) { say(left); return R.at(b, 250); } off(); I.haptic("success"); fin(); })(); }, 3000);
      }
      function fin() {
        if (xs.length < 200) return none();
        // even steps at 50 a second, then the axis that moves most
        var ax = [1, 2, 3].map(function (k) { var o = [], j = 0, i; for (i = 0; i < 15 * HZ; i++) { var t = i * 1000 / HZ; while (j < xs.length - 1 && xs[j + 1][0] <= t) j++; o.push(xs[j][k]); } return C.tremor(o, HZ); }).sort(function (a, b) { return b.rms - a.rms; })[0], h = me.mode === "R" ? "right" : "left";
        done({ main: ax.clear ? ax.hz : "None clear", unit: ax.clear ? "shakes a second, " + h + " hand" : "no steady rhythm found, " + h + " hand", name: h + " hand", rows: [["Rhythm", ax.clear ? ax.hz + " Hz" : "none clear"], ["Strength (average)", ax.rms.toFixed(2) + " m/s2"], ["Steadiness of the rhythm", Math.round(ax.share * 100) + "%"]] });
      }
      if (!G.DeviceMotionEvent) return none();
      try { if (typeof G.DeviceMotionEvent.requestPermission === "function") G.DeviceMotionEvent.requestPermission().then(function (r) { go(r === "granted"); }, function () { go(false); }); else go(true); } catch (e) { none(); }
    } });
})(typeof window !== "undefined" ? window : this);
