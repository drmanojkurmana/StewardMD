/* shift-core.js: the sums behind the ward counters, timers, pulse practice and hand hygiene coach (window.SHIFT_CORE). Pure, no DOM.
 * The Watch has the same rules in StewardMDWatchCore (TapRate, WardTimers, PulsePattern, HandHygiene) and Wear OS in shift/.
 * Clinical values carry their reference in REF. */
(function (root, factory) { if (typeof module !== "undefined" && module.exports) module.exports = factory(); else root.SHIFT_CORE = factory(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var REF = {
    newborn: "Neonatal Resuscitation, AHA and AAP 2025, Part 5",
    hands: "WHO, How to Handrub and How to Handwash"
  };
  /* One tap counter for all three uses. minGapMs drops an accidental double tap; it is a limit of the finger, not of the patient.
     minTaps: no number before this many. last: use only the latest taps, so a changing rate shows. fullS: a full count. */
  var USES = {
    rr: { minGapMs: 250, minTaps: 4, fullS: 60 },
    nhr: { minGapMs: 150, minTaps: 6, last: 16, restartGapMs: 3000 },
    drip: { minGapMs: 120, minTaps: 6 }
  };
  function tapRate(use) {
    var u = USES[use], taps = [], dropped = 0;
    function used() { return u.last && taps.length > u.last ? taps.slice(-u.last) : taps; }
    return {
      tap: function (ms) {
        if (taps.length && ms - taps[taps.length - 1] < u.minGapMs) { dropped++; return false; }
        if (u.restartGapMs && taps.length && ms - taps[taps.length - 1] > u.restartGapMs) taps = [];
        taps.push(ms); return true;
      },
      undo: function () { if (taps.length) taps.pop(); return taps.length; },
      reset: function () { taps = []; dropped = 0; },
      count: function () { return taps.length; }, dropped: function () { return dropped; },
      seconds: function () { var t = used(); return t.length > 1 ? (t[t.length - 1] - t[0]) / 1000 : 0; },
      since: function (now) { return taps.length ? (now - taps[0]) / 1000 : 0; },
      need: function () { return Math.max(0, u.minTaps - taps.length); },
      /* 60 x (taps - 1) / (last - first), or null while there are too few taps. */
      rate: function () { var t = used(); if (taps.length < u.minTaps || t.length < 2) return null; var s = (t[t.length - 1] - t[0]) / 1000; return s > 0 ? 60 * (t.length - 1) / s : null; }
    };
  }
  /* Newborn bands, from REF.newborn: below 60 and below 100 per minute are the two limits it acts on. */
  function newbornBand(rate) { return rate == null ? null : rate < 60 ? "below60" : rate < 100 ? "below100" : "atLeast100"; }
  /* mL per hour = drops per minute x 60 / drops per mL. */
  function dripMlh(dropsPerMin, factor) { factor = Number(factor); return dropsPerMin == null || !(factor > 0) ? null : dropsPerMin * 60 / factor; }

  var MAX_TIMERS = 8;
  function timers(saved) {
    var list = (Array.isArray(saved) ? saved : []).filter(function (x) { return x && x.n >= 1 && x.n <= MAX_TIMERS && x.end > 0; }).slice(0, MAX_TIMERS);
    return {
      all: function () { return list.slice().sort(function (a, b) { return a.end - b.end; }); },
      add: function (label, seconds, now) {
        if (list.length >= MAX_TIMERS || !(seconds > 0)) return null;
        var n = 1; while (list.some(function (x) { return x.n === n; })) n++;
        var x = { n: n, label: String(label || "").slice(0, 40), end: now + seconds * 1000, sec: seconds }; list.push(x); return x;
      },
      remove: function (n) { list = list.filter(function (x) { return x.n !== n; }); },
      again: function (n, now) { list.forEach(function (x) { if (x.n === n) x.end = now + x.sec * 1000; }); },
      due: function (now) { return list.filter(function (x) { return x.end <= now; }); }, dump: function () { return list; }
    };
  }
  /* What a notification may say. Never the label: it can name a bed or a patient. */
  function noteText(n, hi) { return hi ? "टाइमर " + n + " का समय हो गया" : "Timer " + n + " is due"; }

  /* Pulse practice. The beats come from the app's own ECG strip of the same rhythm, so the feel and the strip agree. */
  var PULSES = [
    { id: "normal", ecg: "sinus", name: ["Regular, normal rate", "नियमित, सामान्य दर"] }, { id: "slow", ecg: "sinus-brady", name: ["Regular, slow", "नियमित, धीमी"] },
    { id: "fast", ecg: "sinus-tach", name: ["Regular, fast", "नियमित, तेज़"] }, { id: "irregular", ecg: "afib", name: ["Irregularly irregular", "पूरी तरह अनियमित"] },
    { id: "ectopic", ecg: "pvc", name: ["Regular with ectopic beats", "नियमित, बीच में एक्टोपिक"] }, { id: "grouped", ecg: "mobitz1", name: ["Regularly irregular", "नियमित ढंग से अनियमित"] }
  ];
  function beats(ecg, id) { var p = PULSES.filter(function (x) { return x.id === id; })[0], d = ecg.describe(p.ecg); return d.qrsTimes.map(function (t) { return Math.round(t - d.qrsTimes[0]); }); }

  /* WHO gives a time for the whole procedure, not for each step; the coach shares the longer figure out evenly over the rubbing steps. */
  var RUBS = [["Palm to palm", "हथेली से हथेली"], ["Right palm over the back of the left hand with fingers interlaced, then change hands", "दाईं हथेली बाएं हाथ के पीछे, उंगलियां फंसाकर, फिर हाथ बदलें"],
    ["Palm to palm with fingers interlaced", "हथेली से हथेली, उंगलियां फंसाकर"], ["Backs of the fingers to the opposite palm with fingers interlocked", "उंगलियों के पीछे का भाग दूसरी हथेली पर, उंगलियां आपस में फंसाकर"],
    ["Left thumb in the right palm, turning, then change hands", "बायां अंगूठा दाईं हथेली में घुमाएं, फिर हाथ बदलें"], ["Closed right fingertips turning in the left palm, then change hands", "दाईं उंगलियों के सिरे बाईं हथेली में घुमाएं, फिर हाथ बदलें"]];
  var HANDS = {
    rub: { min: 20, max: 30, before: [["Take a palmful of hand rub and cover all surfaces", "हथेली भर हैंड रब लें और पूरे हाथ पर लगाएं"]], after: [["Let your hands dry", "हाथ सूखने दें"]] },
    wash: { min: 40, max: 60, before: [["Wet your hands and take enough soap to cover all surfaces", "हाथ गीले करें और पूरे हाथ के लिए साबुन लें"]], after: [["Rinse with water", "पानी से धोएं"], ["Dry well with a single-use towel", "एक बार वाले तौलिये से अच्छी तरह सुखाएं"], ["Turn off the tap with the towel", "तौलिये से नल बंद करें"]] }
  };
  function handSteps(kind) { var h = HANDS[kind]; return h.before.concat(RUBS, h.after); }
  function handStepS(kind) { return HANDS[kind].max / handSteps(kind).length; }
  function handScore(kind, seconds, done) { var h = HANDS[kind], n = handSteps(kind).length; return { seconds: Math.round(seconds), confirmed: done, steps: n, inTime: seconds >= h.min, min: h.min, max: h.max }; }

  /* Duty Wrapped: only the doctor's own numbers, and nothing about patients or the hospital. */
  function duty(o) {
    if (!o || !(o.start > 0) || !(o.end > o.start)) return null;
    function num(v) { v = Number(v); return isFinite(v) && v >= 0 ? Math.round(v) : null; }
    return { start: o.start, end: o.end, hours: Math.round((o.end - o.start) / 360000) / 10, steps: num(o.steps), floors: num(o.floors), maxHr: num(o.maxHr) || null };
  }
  return { REF: REF, USES: USES, tapRate: tapRate, newbornBand: newbornBand, dripMlh: dripMlh, MAX_TIMERS: MAX_TIMERS, timers: timers, noteText: noteText, PULSES: PULSES, beats: beats, HANDS: HANDS, handSteps: handSteps, handStepS: handStepS, handScore: handScore, duty: duty };
});
