/* codeblue-report.js: the interruption report for a finished code (window.CodeBlueReport). Pure, no DOM.
 * From the logged events only: each pause with its start, length and what was logged around it, the longest pause, the
 * compression fraction and the time from "arrest recognised" to the first compression. Every figure is an estimate.
 * Recognition is a tap. Without the tap the time reads "not recorded"; it is never worked out from anything else. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.CodeBlueReport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  /* How far either side of a pause an event still counts as "around it". A display choice, not a clinical limit. */
  var NEAR_S = 5;
  var REF = "Adult Basic Life Support, AHA 2025, Part 7";
  /* Shown beside the fraction, from REF: at least 60%, a weak recommendation (class 2b). */
  var FRACTION_GOAL_PCT = 60;

  function sorted(events) {
    return (events || []).map(function (e, i) { return { e: e, i: i, t: Number(e.elapsed) || 0 }; })
      .sort(function (a, b) { return a.t - b.t || a.i - b.i; });
  }
  function around(e) {
    if (e.kind === "rhythm" && !/^rhythm check$/i.test(e.label || "")) return "Rhythm: " + e.label;
    if (e.kind === "rhythm") return "Rhythm check";
    if (e.kind === "shock") return e.label || "Shock";
    if (e.kind === "procedure" && /airway/i.test(e.label || "")) return e.label;
    if (e.kind === "switchCompressor") return "Compressor switched";
    return null;
  }

  /* The stretches when CPR was meant to be running: from CPR start to ROSC, the end, or a new start after re-arrest. */
  function cprSpans(rows, dur) {
    var spans = [], open = null;
    var hasStart = rows.some(function (r) { return r.e.kind === "cprStart"; });
    if (!hasStart && !rows.some(function (r) { return r.e.kind === "recognised"; })) open = 0; // old logs without a start tap
    rows.forEach(function (r) {
      var k = r.e.kind;
      if ((k === "cprStart" || k === "reArrest") && open === null) open = r.t;
      else if ((k === "rosc" || k === "cprEnd") && open !== null) { if (r.t > open) spans.push([open, r.t]); open = null; }
    });
    if (open !== null && dur > open) spans.push([open, dur]);
    return spans;
  }

  function build(events, durationSeconds, opts) {
    opts = opts || {};
    var rows = sorted(events), dur = Math.max(0, Number(durationSeconds) || 0);
    var spans = cprSpans(rows, dur), pauses = [], open = null;
    function shut(at) { if (open !== null && at > open) pauses.push({ start: open, end: at }); open = null; }
    rows.forEach(function (r) {
      var k = r.e.kind;
      if (k === "pauseStart") { if (open === null) open = r.t; }
      else if (k === "resume" || k === "rosc" || k === "cprEnd") shut(r.t);
    });
    shut(dur);
    var cpr = 0, off = 0;
    spans.forEach(function (s) {
      cpr += s[1] - s[0];
      pauses.forEach(function (p) { off += Math.max(0, Math.min(p.end, s[1]) - Math.max(p.start, s[0])); });
    });
    pauses.forEach(function (p) {
      p.seconds = Math.round((p.end - p.start) * 10) / 10;
      p.around = [];
      rows.forEach(function (r) {
        if (r.t < p.start - NEAR_S || r.t > p.end + NEAR_S) return;
        var w = around(r.e); if (w && p.around.indexOf(w) < 0) p.around.push(w);
      });
    });
    var rec = null, first = null, firstFrom = null;
    rows.forEach(function (r) { if (r.e.kind === "recognised" && rec === null) rec = r.t; });
    var sensed = opts.firstCompressionAt;
    if (typeof sensed === "number" && isFinite(sensed) && sensed >= 0) { first = sensed; firstFrom = "watch"; }
    else rows.forEach(function (r) { if (r.e.kind === "cprStart" && first === null) { first = r.t; firstFrom = "tap"; } });
    var toFirst = rec !== null && first !== null && first >= rec ? Math.round((first - rec) * 10) / 10 : null;
    var longest = null;
    pauses.forEach(function (p) { if (!longest || p.seconds > longest.seconds) longest = p; });
    return {
      pauses: pauses, pauseCount: pauses.length,
      pauseSeconds: Math.round(off * 10) / 10,
      longest: longest, longestSeconds: longest ? longest.seconds : 0,
      cprSeconds: Math.round(cpr * 10) / 10,
      fractionPct: cpr > 0 ? Math.max(0, Math.min(100, Math.round((cpr - off) / cpr * 100))) : null,
      recognised: rec !== null, toFirstCompression: toFirst, firstFrom: toFirst === null ? null : firstFrom,
      reference: REF, fractionGoalPct: FRACTION_GOAL_PCT
    };
  }

  function mmss(sec) { sec = Math.max(0, Math.floor(sec)); var s = sec % 60; return Math.floor(sec / 60) + ":" + (s < 10 ? "0" : "") + s; }
  function secs(n) { return (Math.round(n) === n ? String(n) : n.toFixed(1)) + " s"; }
  function toFirstText(r) {
    if (r.toFirstCompression === null) return "Not recorded";
    return secs(r.toFirstCompression) + (r.firstFrom === "watch" ? " (watch estimate)" : " (from the CPR start tap)");
  }
  function pauseLine(p, i) {
    return (i + 1) + ". " + mmss(p.start) + ", " + secs(p.seconds) + (p.around.length ? ". Logged around it: " + p.around.join(", ") : "");
  }
  function lines(r) {
    var L = ["Interruption report (estimates)"];
    L.push("Arrest recognised to first compression: " + toFirstText(r) + ".");
    L.push("Compression fraction while CPR was running: " + (r.fractionPct === null ? "not available" : r.fractionPct + "%") + ". Reference: at least " + r.fractionGoalPct + "% (" + r.reference + ").");
    L.push("Pauses: " + r.pauseCount + (r.pauseCount ? ", " + secs(r.pauseSeconds) + " in total, longest " + secs(r.longestSeconds) : "") + ".");
    r.pauses.forEach(function (p, i) { L.push("  " + pauseLine(p, i)); });
    return L;
  }
  return { build: build, lines: lines, pauseLine: pauseLine, toFirstText: toFirstText, mmss: mmss, secs: secs, NEAR_S: NEAR_S, REF: REF, FRACTION_GOAL_PCT: FRACTION_GOAL_PCT };
});
