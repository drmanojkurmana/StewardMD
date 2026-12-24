/* Code Blue log review and code sheet (phone side, vanilla JS).
 *
 * A self-contained review screen for a finished code: timeline, label edits,
 * delete with undo, free-text notes, recomputed totals, a debrief card, share
 * as text or paginated A4 PDF. A confirmed WardSynq upload requires a captured chart.
 *
 * Pure helpers (parse, counts, debrief, plain text, PDF bytes) have no DOM
 * dependency and are unit tested. open() needs a DOM and degrades silently
 * without one. window.CodeBlueSheet + module.exports.
 */
(function () {
  "use strict";

  var CLINICAL_DISCLAIMER = "Timer, reminder, documentation and practice aid only. " +
    "Not a substitute for clinical judgement, formal resuscitation training or your institution's protocol.";
  var MOTION_DISCLAIMER = "Motion-based estimates, not a measure of CPR quality or depth.";

  var MODES = { adult: "Adult", paediatric: "Paediatric", pediatric: "Paediatric", neonatal: "Neonatal" };
  var NON_EPI = /amiodarone|lidocaine|lignocaine|atropine|adenosine|vasopressin|calcium|bicarb|magnesium|sodium|fluid|oxygen/i;

  function asNum(x, fb) { x = Number(x); return isFinite(x) && x >= 0 ? x : fb; }
  function asStr(x, fb) { return (typeof x === "string" && x.trim()) ? x : fb; }

  function normKind(k) {
    k = String(k == null ? "" : k).trim().toLowerCase();
    var map = {
      cprstart: "cprStart", shock: "shock", drug: "drug", pausestart: "pauseStart",
      resume: "resume", switchcompressor: "switchCompressor", rosc: "rosc",
      cprend: "cprEnd", rhythm: "rhythm", procedure: "procedure",
      rearrest: "reArrest", note: "note", modeset: "modeSet"
    };
    return map[k] || (k ? k : "note");
  }

  function defaultLabel(kind) {
    switch (kind) {
      case "cprStart": return "CPR started";
      case "cprEnd": return "CPR ended";
      case "shock": return "Shock delivered";
      case "drug": return "Medicine given";
      case "pauseStart": return "Pause started";
      case "resume": return "Compressions resumed";
      case "switchCompressor": return "Compressor switched";
      case "rosc": return "ROSC";
      case "rhythm": return "Rhythm check";
      case "procedure": return "Procedure";
      case "reArrest": return "Re-arrest";
      case "modeSet": return "Mode set";
      default: return "Note";
    }
  }

  function normEvent(raw, i) {
    raw = raw || {};
    var kind = normKind(raw.kind);
    return {
      id: asStr(raw.id, "ev-" + i),
      elapsed: asNum(raw.elapsed, 0),
      kind: kind,
      label: asStr(raw.label, defaultLabel(kind)) + (raw.voice === true ? " (voice)" : ""),
      edited: raw.edited === true
    };
  }

  /* Parse a code sheet payload. Accepts a v2 object, a JSON string, a v1
   * object (no "v") or anything falsy; missing fields get safe defaults. */
  function parsePayload(input) {
    var p = input;
    if (typeof p === "string") {
      try { p = JSON.parse(p); } catch (e) { p = null; }
    }
    if (!p || typeof p !== "object") p = {};
    var mode = String(p.mode || "adult").toLowerCase();
    if (mode === "pediatric") mode = "paediatric";
    if (!MODES[mode]) mode = "adult";
    var rawEvents = Array.isArray(p.events) ? p.events : [];
    var events = rawEvents.map(normEvent);
    events.sort(function (a, b) { return a.elapsed - b.elapsed; });
    var s = p.summary || {};
    return {
      v: p.v === 2 ? 2 : 1,
      mode: mode,
      startedAt: asStr(p.startedAt, ""),
      durationSeconds: asNum(p.durationSeconds, events.length ? events[events.length - 1].elapsed : 0),
      cycles: asNum(p.cycles, 0),
      events: events,
      summary: {
        compressions: asNum(s.compressions, 0),
        averageRateCPM: asNum(s.averageRateCPM, 0),
        compressionFractionPct: (typeof s.compressionFractionPct === "number" && isFinite(s.compressionFractionPct)) ? s.compressionFractionPct : null,
        targetRatePct: asNum(s.targetRatePct, 0),
        shockCount: asNum(s.shockCount, 0),
        adrenalineCount: asNum(s.adrenalineCount, 0),
        rosc: s.rosc === true
      },
      training: p.training === true,
      scene: normScene(p.scene),
      disclaimer: asStr(p.disclaimer || s.disclaimer, "")
    };
  }

  function isShock(ev) { return ev.kind === "shock"; }
  function isEpi(ev) { return ev.kind === "drug" && !NON_EPI.test(ev.label || ""); }
  function isPause(ev) { return ev.kind === "pauseStart"; }
  function isResume(ev) { return ev.kind === "resume"; }
  function isRhythm(ev) { return ev.kind === "rhythm"; }

  /* Counts are always recomputed from the event list, after any edit. */
  function computeCounts(events) {
    var epi = 0, shocks = 0;
    (events || []).forEach(function (ev) {
      if (isShock(ev)) shocks++;
      if (isEpi(ev)) epi++;
    });
    return { epi: epi, shocks: shocks };
  }

  function firstElapsed(events, pred) {
    var t = null;
    (events || []).forEach(function (ev) {
      if (pred(ev) && (t === null || ev.elapsed < t)) t = ev.elapsed;
    });
    return t;
  }

  function pauseStats(events, duration) {
    var pauses = 0, secs = 0, longest = 0, openAt = null;
    (events || []).forEach(function (ev) {
      if (isPause(ev)) { pauses++; if (openAt === null) openAt = ev.elapsed; }
      else if (isResume(ev) && openAt !== null) {
        var len = Math.max(0, ev.elapsed - openAt);
        secs += len; if (len > longest) longest = len; openAt = null;
      }
    });
    if (openAt !== null) {
      var openLen = Math.max(0, duration - openAt);
      secs += openLen; if (openLen > longest) longest = openLen;
    }
    return { pauses: pauses, pauseSeconds: Math.round(secs), longestPauseSeconds: Math.round(longest) };
  }

  function normScene(raw) {
    var out = { weightKg: null, setting: "", arrest: "", bystanderCpr: "", downTimeMin: null, shocksBeforeArrival: null, location: "", team: [] };
    if (!raw || typeof raw !== "object") return out;
    function num(x) { if (x == null || x === "") return null; var n = Number(x); return isFinite(n) && n >= 0 ? n : null; }
    out.weightKg = num(raw.weightKg); out.downTimeMin = num(raw.downTimeMin); out.shocksBeforeArrival = num(raw.shocksBeforeArrival);
    if (["In-hospital", "Out-of-hospital"].indexOf(raw.setting) >= 0) out.setting = raw.setting;
    if (["Witnessed", "Unwitnessed"].indexOf(raw.arrest) >= 0) out.arrest = raw.arrest;
    if (["Yes", "No"].indexOf(raw.bystanderCpr) >= 0) out.bystanderCpr = raw.bystanderCpr;
    out.location = String(raw.location == null ? "" : raw.location).slice(0, 80);
    if (Array.isArray(raw.team)) out.team = raw.team.map(function (n) { return String(n == null ? "" : n).trim().slice(0, 40); }).filter(Boolean).slice(0, 20);
    return out;
  }

  function computeDebrief(state) {
    var dur = state.durationSeconds;
    var ps = pauseStats(state.events, dur);
    var frac = state.summary.compressionFractionPct;
    if (frac === null) {
      frac = dur > 0 ? Math.max(0, Math.min(100, Math.round((dur - ps.pauseSeconds) / dur * 100))) : null;
    }
    var rhythms = state.events.filter(isRhythm).length;
    return {
      pauses: ps.pauses,
      pauseSeconds: ps.pauseSeconds,
      longestPauseSeconds: ps.longestPauseSeconds,
      compressionFractionPct: frac,
      timeToFirstShock: firstElapsed(state.events, isShock),
      timeToFirstEpi: firstElapsed(state.events, isEpi),
      rhythmCycles: rhythms > 0 ? rhythms : state.cycles
    };
  }

  function fmtMMSS(sec) {
    sec = Math.max(0, Math.floor(asNum(sec, 0)));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? "0" + m : "" + m) + ":" + (s < 10 ? "0" + s : "" + s);
  }

  function fmtTimeOrDash(sec) { return sec === null ? "Not logged" : fmtMMSS(sec); }

  function modeLabel(mode) { return MODES[mode] || "Adult"; }

  /* Plain-text rendering, the shared fallback across platforms. */
  function renderText(state) {
    var c = computeCounts(state.events);
    var d = computeDebrief(state);
    var L = [];
    L.push("Code sheet (" + modeLabel(state.mode).toLowerCase() + ")" + (state.training ? " TRAINING" : ""));
    if (state.facility) L.push(state.facility);
    teamLines(state).forEach(function (l) { L.push(l); });
    if (state.startedAt) L.push("Started: " + state.startedAt);
    L.push("Duration: " + fmtMMSS(state.durationSeconds));
    L.push("");
    L.push("Timeline:");
    if (!state.events.length) {
      L.push("  No events logged.");
    } else {
      state.events.forEach(function (ev) {
        L.push("  " + fmtMMSS(ev.elapsed) + "  " + ev.label + (ev.edited ? " (edited)" : ""));
      });
    }
    L.push("");
    L.push("Totals: epinephrine " + c.epi + ", shocks " + c.shocks + ".");
    L.push("Pauses: " + d.pauses + " (" + d.pauseSeconds + " s). Longest pause: " + d.longestPauseSeconds + " s.");
    if (state.scene && (state.scene.location || state.scene.setting || state.scene.team.length)) {
      var sc = state.scene;
      L.push("Scene: " + [sc.setting, sc.arrest, sc.location].filter(Boolean).join(", ") +
        (sc.team.length ? ". Team: " + sc.team.join(", ") : "") + ".");
    }
    L.push("Estimated compression fraction: " + (d.compressionFractionPct === null ? "not available" : d.compressionFractionPct + "%") + ".");
    L.push("Time to first shock: " + fmtTimeOrDash(d.timeToFirstShock) + ".");
    L.push("Time to first epinephrine: " + fmtTimeOrDash(d.timeToFirstEpi) + ".");
    L.push("Rhythm check cycles: " + d.rhythmCycles + ".");
    L.push("");
    L.push(CLINICAL_DISCLAIMER);
    L.push(MOTION_DISCLAIMER);
    return L.join("\n");
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function facilityName() {
    var account = typeof window !== "undefined" && window.SMD_ACCOUNT;
    if (!account) return "";
    try {
      var uid = account.uid && account.uid();
      if (uid && uid !== "guest") {
        var clinic = JSON.parse(window.localStorage.getItem("smd_rx_clinic_" + uid) || "{}");
        if (clinic && typeof clinic.name === "string" && clinic.name.trim()) return clinic.name.trim().slice(0, 100);
      }
    } catch (e) {}
    try {
      var profile = account.profile && account.profile();
      return profile && typeof profile.hospital === "string" ? profile.hospital.trim().slice(0, 100) : "";
    } catch (e) { return ""; }
  }

  // Embedded stewardmd-glyph.png keeps the synchronous A4 renderer available offline.
  var glyph = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAANs0lEQVR42u1de7BVVRn/rX0O8kogQXSUuiJDBmIy5AN1TCVNhsCx0slBNAXGnPLVqJWNWZjlc7THZA91ppqRqBS1kSnQcYBwsAeSORBOSmqaiKgovvCcs3/9cb4V36zZe6+193ncsy/smT1c7j1nP77f+t6PZdDBg6QBUDHG1NXvhgE4BsBRAA4GMA3A3gBi+UgE4C0AfwPwEoDHAKwxxuxQ16gCaBhjiD1HKvEr6uehJGeSvJ3kv5j/eIbkYpKzSQ5NuseeYxdRIln5IDma5BUkNyUQtS5ng2TsnA3199j53kaSC0kOt1xGMtpD+V2iwf68gOSzinANRfC8R9J3N5FcsIcbdq3Civz8UZIPKULVChLdB4Y9lpPs221BsOJGfp5LcntOwjcSzjjwezX5+SWSM3Y7EGTlG5JVkt925HvaEWfI9yKfs/d6n+Slrijs9cO0uPIjucZiAGcCqAOopFw3BkD5uz5eBLBdrkX5bh+AYc7nGup+Sdc2cn7OGLOU5CBjTG0gr/5B8u/1agX6VilJvknyN6KkjyA5UllP9uwjeaxYUI841657RNmbJE8oGycUsvFJfknJ+ziFKPb3z5K8hORBBe53KMmbSb6rQEi7Hwc0CNbmJnkkyXcylKZWwLeR3FcDKGek9Ig+I/l71VHyU0k+oHRE1n3fGHAgKOIMIbkhQyTUlXUyW/sJmqA5nTvtY1yogG94QDhxwICgRM91SvSkEf8FklOsvihC+BQg7DPMUwAMfHGkxMU4km+lvLh96RcV8asd4EJrAJwdKI7KD4JaeXeliB67GreT/FinX9ZeW5y/UBA+UUoQlOLtk9Wf9LIWkHO1mdqN2JMjjhoeEE7U71SqIBvJb6XIfkv8h7u9whJA8Cnm10oFgjINB5N8KsHE1HGZo/sjHuOAkBVP2in/vkxymH23ssj+IzyiZ0V/ripHJ7jWUay49hlJ7ERl4QD7Ytd6xM9cG5jrgWed6xDecuz9JEe7UdyyKOAVCdaPXWGvkxzbCy+mQDhbET4W/WVKFbJWDzxEZbcaCav/3l5SagqEs0g+SnKW1mdlND8PUcSOnWwXSX6jv8VP2rMn5apzhl0q6mw7gNUcn4sy8glPGmNIsmfKRIwxsYDA5n9NnCO/EcvnmWGYGPl73Ep5TCgAbHdCp1sgZD2/Ijrlsw1dSgNgNICD5D3fA/A0gB26zkmJvNgHcisA5AWmFKEVY0zDEl3C5TPkPBDAZABj0Cwas8c2AC+TfArAZgDLAayymTcr9ooA4dMBkx2b2vUu55TFutByXOT6aSTvJflKRm46Kye9geQ1JA9te4mMAmBKgumpraDTywCAU603m+RfEnyamlMwlhRwrCdUfbwn1XuT2mZxJQTh0qygRb1mBWWYpgeorJquMwophfGVx5DkDsllt+5zqItEKXEgywFLezm4pcIpx5F8Wj17OwvGYsdJXaoKDirt4II/ZnjC20nu32suvuZKkmeqYFwtgJC1hJpVLaLijO/XlH6YkLU4Q1as/czaBMvHiBUxEsAp8rtKrzhixhgaY+okrwPwWwCDpIaomlJb1JB3qshnjHPa31s/oJ5gCRr5TF0sqeUkxyu/JJ8db801SemtVMVTUAVTFQCrAZwkTk+jF0xM6UW4EcBFTvGWa0rHauFsBbACwHoA68T+j+Q9JwCYAuA4ANMBDHZo4B475TP/BnA4mn0PyOW4KT0wmOTmjHwASZ7a39aQEjkjpKjLV7dkj/Ukzyc5JvA+k0h+l+S2lBStFUNbJSZVvDBBKbHrU25mTbZ/SKKj0h+6QBF/Csm/e+S9fYe3SV5Aci+nbqnqxIEqKbVK40Th6uo8e+0/Wx3QLnN0nJhZWYmZG9ClnHCKsp0lqy6L+DXV7DG1SN1SQq3S1c49fkryA21L0SouWJJRFWFZfWEXE/ORWiALA2pILfEfJTmu1bol5/5zSD5H8oK0qGw76oImCBfUMzxFKhCq3Qg5k7zREQNZdvrdVuS0S18pEEZ2LPeguOCaDBbXICzoFAhK5OzjyGCfsv2OdjA7lD+JOtqKJCy7JoPVOwqCIv5Yko8HKts3SM7zrc5Widdx48NRyFsCOaFt4khx4TGiREOU7VZVMlPNIL5BGeqFnBL1VwI5oSUQdDuq2NU7cijbiVn3dkLUk8oCgu6KXNtJneD0Hl+VItuT7ncPyVFZytYxYa+ReNElrZTT9wcII2WlZYFQLwKCuscgkr8K6JCxxL/FlyBxrKhFDqiXKaesNCCsyckJlUBleyDJZR6RU1cEnKeIF3nk/VCSv3BC1PZaV5eFE6ICIJyfJWtVD8BENV/Cp2yfI3mSD1xVcjJeNZXXUzj2B6UoaXc44U8ZBGuorsdPJaQKtUyeLc0eIWbmRqVAqzmr/d71xPUvLxsIo1JA0BxwH8mDHAtEy+TLFXHrHgL9Xnmg1Rxe/TSS//Hcw/7+0jKKo0edsQWW+D9JkMUVVQb5owTA0jzbRUWcKKfg4L+BIFxRpMquPzlhhOIEe1yYEMSyImdvkg97Yvh1VYVwsXutgh71YUrU+fyZW3VLbRk4YRTJx0i+qmW+WvmWCIeTXBeobF9TyZ+WREIKCD5TeonuaS4LCOMd7tCe7WdVDN/n2T5J8iPtVIo5QNAjGRYrXRKVZZxNJUH8XOyJ4Wv2f4DkfgFhhUoLIEz0OJX690tU1XRvg6AIrk3On3tqdLTi/llOz9a0oLuGKv8gFISoTPGj0SqG7xu8EZO8yKds1bX3VaWSuRWlA8KKQBB+3fOKWbH4x0WOh7zYqyRP9sVkHEVuZ1jcXDSWo7h1eA4QlujhI+jR6rQZ0iwd8kIvkDzKp2xVyGKOClG/rwNyLYIwLCcndA6EvBd2wsiXynibEEtnrUqYVwOAPU38An3tmgNCET8hKiCOlkjktr1RVEfBVXKs+grJG3LE8O8jOSKHsv2aevlGisl4VdEEvAJhSAAILudVO1FXr+34atKpPjtKCOqrTkuK4fuU7V4kv+9potjpKMmoRX9meA4QzmhL1YVayeMlTLCO5Cme7wyWZunNOWL45wQoWx3sW5EBrPZaF8vCiFr0mEN1QkPpsA8Wvq8zjPUzMv1KH6tJfpXkfCmIWiDnrc58aJ+8f17XlAZYOoepUcg1z5y67ynCmTZ69sNSGtfdd/t6IS5wvNevqBeq5Rys2ggIKxwSYOlY4n/SU4mh73dRJwqkHMW8KqNYOZZnHZ3rGZRDMUYNZ0oKC+tmBf1v1sRcHcNfRnLv0LACyXM9XFVXzSKndjJ2r57pAPFVknRQzcktV/OWIK5S2aJ2tPLoFftLkkN8lo560S96BjLV1Ki047qRvVJcuTCFC6yHvy7XQlAccKzTRVhkCHfshBresPkAj6WjzczbPWWHSb5Dx/sTnPjW4xntW7FtYQ22wpTzNEwmJL6e0BWYNPu/4YgkfdxPcnKAso1UcuaujHiRFmdL1RiarjWHKC74sqdJ47LcXOmswvFSfbw5JwdsFTPwhBAnTr3QGEnihFRX/LjtpeD5FfKHVGI/qY96WdrzmZABFrbnS5TmdADHo7kPzEg0ZykMl16rlwA8C+AJAH8FsNIY83JIGz/JqjTUjQXwIIAj0Wx0qyY000H6tm4xxlzZ9hEBxSzGNQCOleeL1LNGaI41mGyM2UnS5B7uoRViwt/2IflhKdYdnGQxhIQu5N/pyodIS87YY14vVK4prr0ppQrEGjITWuZSVZ6eWWGs+qtMjmuepXRNPWNmw/NqAFO/1+koAM7L6BwiyWkdEZOqyiwqEPK1FtcIsaezxuDblXW3DXf0YBc+U4wF2l40F4CoDTN5aIyJ5WTe70pf8ZsAZgF4Fc1m6qQ+44rI1DNILhR5Ogi9c3AgjMSfrjih4dEBC3pBDCkOOD3luTvLAWjfeLGqMeYx4YTtqjvdtdpsZ/udJOeL5VTtgW1gpjhWWqmmi7kKTXNCvb8aAXNywJ0ZVtA2VU5jygLC0SUCoUrynwkiyP78RDvD4r0Kwnn9MDjcFmVNVeGSpIFWd5RujzMFwjEBitlt+qh2+Rlv8Ix1/kJZ9y2wL3hUDhAWdGNMgvJ/RquJKXGC/N9J8uDS7VmQIo5eCxRH87u4g8dtKc9kRdJDpSV+inUUCsL5XRiTcHJGmrbuVEeUexcnRydsywnCoHZZH8rs3E911qRlw9aXZqOIAjphW6BOmO9rWS04o2J9QH565oDb4bWgTvhmK5vJafBkknwI8VcO2N2+C4LwoLVGnLFkUcKWiv/fStG57zkB96tL/H/qgN7fOEUc+SrwtpG8krIDd47Vf4Lq1GdAvdMFu8Xm0g4nhIJga4cWc9eWun3OYL4+ie9fqxoH6SlKs8T/YZ5MnRkIIEhEdDqAZQD2QXIuOWlGqD3eBrBF5XD3RzPP7fuePez9lhtjZtqNI1rZ2GEgcEItcLt0eqr4GoHll8vF5IwGhMnZgn0+Wc0vij1EdpV1I0ftqwb4FrUIdj/ipzTY3eQ0+oUAkbfSbwvJz5dyh6YujbKcIeYnE0os45xEdxMtd9jt2Xt+qFM/NQZWHCD+4NEFDae8Molj3iH5O5LHt2u7ErMbiCS7QxJIHolmzvnTaI6WHx5wma0ANgB4BMA9xphNSdfeA0AOIGxIAUAfgKMBjEVz56TDAGwE8DyaJTKrAWw0xmxxV3y7RvT/DxMnGKSeq7JrAAAAAElFTkSuQmCC";
  function footerMarks(pdf, x, y) {
    pdf.setFillColor(23, 53, 68);
    pdf.roundedRect(x, y, 21, 21, 5, 5, "F");
    pdf.addImage(glyph, "PNG", x + 3, y + 3, 15, 15, "steward");
    // Home's Code Blue cross and ECG, in its original 24-unit coordinates.
    pdf.setDrawColor(20, 96, 172); pdf.setLineWidth(1.45);
    pdf.lines([[0,-1.5],[6,0],[0,-6],[6,0],[0,6],[6,0],[0,1.5]], x+28, y+9);
    pdf.lines([[0,1.5],[-6,0],[0,6],[-6,0],[0,-6],[-6,0],[0,-1.5]], x+46, y+12);
    pdf.lines([[6.5,0],[1.4,-2.2],[1.6,3.6],[2,-9.4],[1.8,13],[1.4,-5],[3.8,0]], x+26.5, y+10.5);
    pdf.setFillColor(20, 96, 172); pdf.rect(x+45, y+9.5, 2.5, 2, "F");
  }

  /* Paginated A4: header, blank patient line, timeline table, totals, disclaimer.
   * JSImpl defaults to the repo's vendored jsPDF; tests inject a mock. */
  function buildPdfBytes(state, JSImpl) {
    var JS = JSImpl || null;
    if (!JS && typeof window !== "undefined") JS = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF || null;
    if (!JS) throw new Error("PDF engine unavailable");
    var pdf = new JS({ unit: "pt", format: "a4" });
    var W = pdf.internal.pageSize.getWidth();
    var H = pdf.internal.pageSize.getHeight();
    var mg = 48, y = 56, maxY = H - 60;
    var c = computeCounts(state.events);
    var d = computeDebrief(state);

    function line(text, size, bold, gap) {
      pdf.setFont(size >= 16 ? "times" : "helvetica", bold ? "bold" : "normal");
      pdf.setFontSize(size);
      var parts = pdf.splitTextToSize(String(text), W - mg * 2);
      for (var i = 0; i < parts.length; i++) {
        if (y >= maxY) { pdf.addPage(); y = 56; }
        pdf.text(parts[i], mg, y);
        y += size * 1.35;
      }
      y += (gap == null ? 4 : gap);
    }

    if (pdf.setTextColor) pdf.setTextColor(23, 53, 68);
    if (state.facility) line(state.facility, 17, true, 4);
    line("RESUSCITATION RECORD", 9, true, 8);
    line("Code sheet (" + modeLabel(state.mode).toLowerCase() + ")" + (state.training ? " TRAINING" : ""), 23, true, 10);
    if (state.startedAt) line("Started: " + state.startedAt, 10, false, 0);
    line("Duration: " + fmtMMSS(state.durationSeconds), 10, false, 2);
    line("Patient: ________________________________", 11, false, 8);
    var staff = teamLines(state).concat(state.scene.team);
    if (staff.length) line("Care team", 12, true, 5);
    staff.forEach(function (l) { line(l, 10, false, 5); });
    line("Timeline", 12, true, 7);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9.5);
    var rows = state.events.length ? state.events : [{ elapsed: 0, label: "No events logged.", edited: false }];
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r].label + (rows[r].edited ? " (edited)" : "");
      var cut = pdf.splitTextToSize(row, W - mg * 2 - 84);
      for (var n = 0; n < cut.length; n++) {
        if (y + 18 > maxY) { pdf.addPage(); y = 56; }
        if (r % 2 === 0 && pdf.setFillColor && pdf.rect) {
          pdf.setFillColor(235, 242, 244); pdf.rect(mg, y - 13, W - mg * 2, 19, "F");
        }
        if (!n) {
          pdf.setFont("courier", "bold"); pdf.text(fmtMMSS(rows[r].elapsed), mg + 9, y);
          pdf.setFont("helvetica", "normal");
        }
        pdf.text(cut[n], mg + 74, y);
        y += 19;
      }
    }
    y += 12;
    line("Debrief", 12, true, 5);
    line("Totals: epinephrine " + c.epi + ", shocks " + c.shocks + ".", 10, true, 0);
    line("Pauses: " + d.pauses + " (" + d.pauseSeconds + " s). Estimated compression fraction: " +
      (d.compressionFractionPct === null ? "not available" : d.compressionFractionPct + "%") + ".", 10, false, 0);
    line("Time to first shock: " + fmtTimeOrDash(d.timeToFirstShock) + ". " +
      "Time to first epinephrine: " + fmtTimeOrDash(d.timeToFirstEpi) + ". " +
      "Rhythm check cycles: " + d.rhythmCycles + ".", 10, false, 6);
    y += 18;
    line("Reviewed by: ________________________        Signature: ________________________", 10, false, 16);
    line(CLINICAL_DISCLAIMER, 8.5, false, 0);
    line(MOTION_DISCLAIMER, 8.5, false, 0);

    if (pdf.setPage && pdf.getNumberOfPages && pdf.setDrawColor) {
      var total = pdf.getNumberOfPages();
      for (var page = 1; page <= total; page++) {
        pdf.setPage(page);
        pdf.setDrawColor(35, 85, 101); pdf.setLineWidth(1.5);
        pdf.line(mg, 34, W - mg, 34);
        pdf.setLineWidth(0.5); pdf.line(mg, H - 44, W - mg, H - 44);
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(35, 85, 101);
        footerMarks(pdf, mg, H - 34);
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(9);
        pdf.text("Made with StewardMD - Code Blue" + (state.training ? "    TRAINING" : ""), mg + 56, H - 20);
        pdf.text(page + " / " + total, W - mg, H - 20, { align: "right" });
      }
    }
    var out = pdf.output("arraybuffer");
    var bytes = out instanceof Uint8Array ? out : new Uint8Array(out || []);
    var pages = (typeof pdf.getNumberOfPages === "function") ? pdf.getNumberOfPages() : 1;
    return { bytes: bytes, pages: pages };
  }

  /* Native Rust PDF document. Keep its sections aligned with the jsPDF fallback. */
  function buildDoc(state) {
    var c = computeCounts(state.events), d = computeDebrief(state), B = [];
    function t(text, size, bold, after) { B.push({ t: "text", text: String(text), size: size, b: !!bold, after: after == null ? 3 : after }); }
    if (state.facility) t(state.facility, 17, true, 4);
    t("RESUSCITATION RECORD", 9, true, 8);
    t("Code sheet (" + modeLabel(state.mode).toLowerCase() + ")" + (state.training ? " TRAINING" : ""), 23, true, 10);
    if (state.startedAt) t("Started: " + state.startedAt, 10, false, 0);
    t("Duration: " + fmtMMSS(state.durationSeconds), 10, false, 2);
    t("Patient: ________________________________", 11, false, 8);
    var staff = teamLines(state).concat(state.scene.team);
    if (staff.length) t("Care team", 12, true, 5);
    staff.forEach(function (l) { t(l, 10, false, 5); });
    t("Timeline", 12, true, 7);
    var rows = state.events.length ? state.events : [{ elapsed: 0, label: "No events logged.", edited: false }];
    B.push({ t: "table", cols: [1, 7], border: 0, pad: 4, size: 10, after: 6, rows: rows.map(function (r) {
      return { cells: [{ text: fmtMMSS(r.elapsed) }, { text: r.label + (r.edited ? " (edited)" : "") }] };
    }) });
    t("Debrief", 12, true, 5);
    t("Totals: epinephrine " + c.epi + ", shocks " + c.shocks + ".", 10, true, 0);
    t("Pauses: " + d.pauses + " (" + d.pauseSeconds + " s). Estimated compression fraction: " +
      (d.compressionFractionPct === null ? "not available" : d.compressionFractionPct + "%") + ".", 10, false, 0);
    t("Time to first shock: " + fmtTimeOrDash(d.timeToFirstShock) + ". " +
      "Time to first epinephrine: " + fmtTimeOrDash(d.timeToFirstEpi) + ". " +
      "Rhythm check cycles: " + d.rhythmCycles + ".", 10, false, 6);
    t("Reviewed by: ________________________        Signature: ________________________", 10, false, 16);
    t(CLINICAL_DISCLAIMER, 8.5, false, 0);
    t(MOTION_DISCLAIMER, 8.5, false, 0);
    return { title: "Code sheet", margin: [56, 48, 48, 48], footer: { text: "Made with StewardMD - Code Blue     |     Page {p} of {n}", align: "center", size: 8 }, blocks: B };
  }
  // jsPDF supports the two graphic marks. Keep native text export if loading fails.
  function pdfBytes(state) {
    return Promise.resolve().then(function () {
      if (!window.jspdf && window.smdLazy) return window.smdLazy("/vendor-jspdf.js");
    }).then(function () { return buildPdfBytes(state); }).catch(function (err) {
      if (!window.SMD_RUST_PDF_FROM_DOC) throw err;
      return window.SMD_RUST_PDF_FROM_DOC(buildDoc(state)).then(function (bytes) {
        if (!bytes || !bytes.length) throw err;
        return { bytes: bytes };
      });
    });
  }

  /* Map a native watch event to a payload. v2 JSON travels as ev.payload or
   * ev.json (object or string); anything else yields safe defaults. */
  function fromWatchEvent(ev) {
    if (!ev || typeof ev !== "object") return parsePayload(null);
    var p = ev.payload !== undefined ? ev.payload : ev.json;
    if (p === undefined) {
      if (typeof ev.detail === "string" && ev.detail) {
        try { return parsePayload(JSON.parse(ev.detail)); } catch (e) { return parsePayload(null); }
      }
      return parsePayload(null);
    }
    return parsePayload(p);
  }

  /* ---- Review screen (DOM) ---- */

  var _openHandle = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function closeSheet() {
    if (_openHandle && _openHandle.overlay && _openHandle.overlay.remove) {
      _openHandle.overlay.remove();
    }
    _openHandle = null;
  }

  function setStatus(handle, msg) {
    if (handle.statusEl) handle.statusEl.textContent = msg;
  }

  function teamLines(state) {
    return (state.staff || []).filter(function (r) { return r.name || r.number; }).map(function (r) {
      return (r.role || "Team") + ": " + r.name + (r.number ? "   ID / Reg. " + r.number : "");
    });
  }

  function base64(bytes) {
    var data = "", u = new Uint8Array(bytes);
    for (var i = 0; i < u.length; i += 8192) data += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(data);
  }

  function shareText(handle) {
    var text = renderText(handle.state);
    if (typeof window !== "undefined" && window.SMD_IS_NATIVE && window.SMD_NATIVE && window.SMD_NATIVE.share) {
      return window.SMD_NATIVE.share({ text: text, title: "Code sheet" }).catch(function () { setStatus(handle, "Text share cancelled or unavailable."); });
    }
    var nav = (typeof navigator !== "undefined") ? navigator : {};
    try {
      if (typeof nav.share === "function") {
        return nav.share({ text: text }).then(function () {
          setStatus(handle, "Shared.");
        }, function () {
          setStatus(handle, "Share cancelled.");
        });
      }
      throw new Error("no share");
    } catch (e) {
      try {
        if (nav.clipboard && typeof nav.clipboard.writeText === "function") {
          return nav.clipboard.writeText(text).then(function () {
            try { if (typeof window !== "undefined" && window.SMD_HAPTICS && window.SMD_HAPTICS.success) window.SMD_HAPTICS.success(); } catch (e0) {}
            setStatus(handle, "Copied to clipboard.");
          }, function () {
            setStatus(handle, "Copy failed. The sheet text is on screen.");
          });
        }
        setStatus(handle, "Sharing is not available. The sheet text is on screen.");
      } catch (e2) {
        setStatus(handle, "Sharing is not available. The sheet text is on screen.");
      }
    }
    return Promise.resolve();
  }

  function pdfAction(handle) {
    return pdfBytes(handle.state).then(function (built) { return pdfShare(handle, built); }, function () {
      setStatus(handle, "PDF engine unavailable. Use Share as text.");
    });
  }
  function pdfShare(handle, built) {
    var nav = (typeof navigator !== "undefined") ? navigator : {};
    try {
      var plugins = window.Capacitor && window.Capacitor.Plugins;
      if (window.SMD_IS_NATIVE && plugins && plugins.Filesystem && plugins.Share) {
        return plugins.Filesystem.writeFile({ directory: "CACHE", path: "code-sheet-" + Date.now() + ".pdf", data: base64(built.bytes) })
          .then(function (file) { return plugins.Share.share({ files: [file.uri], title: "Code sheet" }); })
          .catch(function () { setStatus(handle, "PDF share cancelled or unavailable. Try sharing text."); });
      }
      var blob = new Blob([built.bytes], { type: "application/pdf" });
      var file = null;
      try { file = new File([blob], "code-sheet.pdf", { type: "application/pdf" }); } catch (e2) { file = null; }
      if (file && typeof nav.share === "function" && (!nav.canShare || nav.canShare({ files: [file] }))) {
        return nav.share({ files: [file], title: "Code sheet" }).then(function () {
          setStatus(handle, "Shared.");
        }, function () {
          setStatus(handle, "Share cancelled.");
        });
      }
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "code-sheet.pdf";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { URL.revokeObjectURL(url); a.remove(); } catch (e3) {} }, 4000);
      setStatus(handle, "PDF downloaded.");
    } catch (e4) {
      setStatus(handle, "PDF failed. Use Share as text.");
    }
    return Promise.resolve();
  }

  function renderBody(handle) {
    var st = handle.state;
    var body = handle.listEl;
    while (body.firstChild) body.removeChild(body.firstChild);
    if (!st.events.length) {
      var empty = el("p", "cb-empty", "No events logged on this code.");
      empty.setAttribute("role", "status");
      body.appendChild(empty);
    }
    st.events.forEach(function (ev) {
      var row = el("div", "cb-row");
      row.setAttribute("data-ev", ev.id);
      var t = el("span", "cb-t", fmtMMSS(ev.elapsed));
      var mid = el("div", "cb-mid");
      if (handle.editingId === ev.id) {
        var input = el("input", "cb-edit");
        input.type = "text";
        input.value = ev.label;
        input.setAttribute("aria-label", "Event label");
        input.maxLength = 140;
        mid.appendChild(input);
        handle.editInput = input;
      } else {
        var lab = el("span", "cb-label", ev.label);
        mid.appendChild(lab);
        if (ev.edited) mid.appendChild(el("span", "cb-edited", "edited"));
        mid.appendChild(el("span", "cb-kind", ev.kind));
      }
      var acts = el("div", "cb-acts");
      if (handle.editingId === ev.id) {
        var save = el("button", "cb-btn cb-small", "Save");
        save.type = "button";
        save.addEventListener("click", function () { commitEdit(handle, ev.id, handle.editInput ? handle.editInput.value : ev.label); });
        var cancel = el("button", "cb-btn cb-small cb-quiet", "Cancel");
        cancel.type = "button";
        cancel.addEventListener("click", function () { handle.editingId = null; renderBody(handle); });
        acts.appendChild(save); acts.appendChild(cancel);
      } else {
        var eb = el("button", "cb-btn cb-small", "Edit");
        eb.type = "button";
        eb.setAttribute("aria-label", "Edit label for event at " + fmtMMSS(ev.elapsed));
        eb.addEventListener("click", function () { handle.editingId = ev.id; renderBody(handle); if (handle.editInput) handle.editInput.focus(); });
        var db = el("button", "cb-btn cb-small cb-quiet", "Delete");
        db.type = "button";
        db.setAttribute("aria-label", "Delete event at " + fmtMMSS(ev.elapsed));
        db.addEventListener("click", function () { deleteEvent(handle, ev.id); });
        acts.appendChild(eb); acts.appendChild(db);
      }
      row.appendChild(t); row.appendChild(mid); row.appendChild(acts);
      body.appendChild(row);
    });

    var c = computeCounts(st.events);
    handle.totalsEl.textContent = "Epinephrine " + c.epi + "  |  Shocks " + c.shocks;
    var d = computeDebrief(st);
    handle.debriefEl.innerHTML = "";
    var items = [
      ["Pauses", d.pauses ? d.pauses + ", longest " + d.longestPauseSeconds + " s" : "None"],
      ["Estimated compression fraction", d.compressionFractionPct === null ? "Not available" : d.compressionFractionPct + "%"],
      ["Time to first shock", fmtTimeOrDash(d.timeToFirstShock)],
      ["Time to first epinephrine", fmtTimeOrDash(d.timeToFirstEpi)],
      ["Rhythm check cycles", String(d.rhythmCycles)]
    ];
    items.forEach(function (pair) {
      var dt = document.createElement("div");
      dt.className = "cb-dt";
      var k = el("span", "cb-dk", pair[0]);
      var v = el("span", "cb-dv", pair[1]);
      dt.appendChild(k); dt.appendChild(v);
      handle.debriefEl.appendChild(dt);
    });

    if (handle.undoStack.length) {
      handle.undoEl.style.display = "";
      handle.undoEl.querySelector("span").textContent = "Event deleted.";
    } else {
      handle.undoEl.style.display = "none";
    }
  }

  function commitEdit(handle, id, label) {
    label = String(label == null ? "" : label).trim().slice(0, 140);
    for (var i = 0; i < handle.state.events.length; i++) {
      if (handle.state.events[i].id === id) {
        if (label) {
          handle.state.events[i].label = label;
          handle.state.events[i].edited = true;
        }
        break;
      }
    }
    handle.editingId = null;
    renderBody(handle);
  }

  function deleteEvent(handle, id) {
    for (var i = 0; i < handle.state.events.length; i++) {
      if (handle.state.events[i].id === id) {
        handle.undoStack.push({ ev: handle.state.events[i], index: i });
        handle.state.events.splice(i, 1);
        break;
      }
    }
    if (handle.editingId === id) handle.editingId = null;
    renderBody(handle);
  }

  function undoDelete(handle) {
    var last = handle.undoStack.pop();
    if (!last) return;
    handle.state.events.splice(Math.min(last.index, handle.state.events.length), 0, last.ev);
    renderBody(handle);
  }

  function addNote(handle, text) {
    text = String(text == null ? "" : text).trim().slice(0, 280);
    if (!text) return false;
    var n = 1;
    handle.state.events.forEach(function (ev) { if (ev.id.indexOf("note-") === 0) n++; });
    handle.state.events.push({ id: "note-" + Date.now() + "-" + n, elapsed: handle.state.durationSeconds, kind: "note", label: text, edited: false });
    handle.state.events.sort(function (a, b) { return a.elapsed - b.elapsed; });
    renderBody(handle);
    return true;
  }

  function open(payload, target) {
    if (typeof document === "undefined" || !document.createElement || !document.body) return null;
    closeSheet();
    var state = parsePayload(payload);
    var overlay = el("div", "cb-sheet-ov");
    var card = el("div", "cb-sheet");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", "Code sheet review");

    var head = el("div", "cb-head");
    var titleWrap = el("div", "cb-titlewrap");
    titleWrap.appendChild(el("h2", "cb-title", "Code sheet"));
    var sub = el("p", "cb-sub", modeLabel(state.mode) + "  |  " + fmtMMSS(state.durationSeconds) +
      (state.training ? "  |  TRAINING" : ""));
    titleWrap.appendChild(sub);
    head.appendChild(titleWrap);
    var close = el("button", "cb-x", "Close");
    close.type = "button";
    close.setAttribute("aria-label", "Close code sheet");
    close.addEventListener("click", closeSheet);
    head.appendChild(close);
    card.appendChild(el("div", "cb-kicker", "StewardMD  /  Resuscitation record"));
    card.appendChild(head);

    var note = el("p", "cb-attach", target && !state.training ? "WardSynq chart: " + target.label : "PDF: Not attached to a patient record. Review before sharing.");
    card.appendChild(note);
    var facility = el("label", "cb-facility", "Clinic or hospital (optional)");
    var field = el("input", "cb-note");
    field.type = "text"; field.placeholder = "Facility name for this sheet";
    field.maxLength = 100; field.value = state.facility = facilityName();
    field.addEventListener("input", function () { state.facility = field.value.trim(); });
    facility.appendChild(field); card.appendChild(facility);

    card.appendChild(el("h3", "cb-h", "Timeline"));
    var list = el("div", "cb-list");
    card.appendChild(list);

    var undo = el("div", "cb-undo");
    undo.style.display = "none";
    var umsg = el("span", "", "Event deleted.");
    var ubtn = el("button", "cb-btn cb-small", "Undo");
    ubtn.type = "button";
    undo.appendChild(umsg); undo.appendChild(ubtn);
    card.appendChild(undo);

    card.appendChild(el("h3", "cb-h", "Add a note"));
    var noteRow = el("div", "cb-noterow");
    var noteInput = el("input", "cb-note");
    noteInput.type = "text";
    noteInput.setAttribute("aria-label", "Free text note");
    noteInput.setAttribute("placeholder", "Free text note");
    noteInput.maxLength = 280;
    var noteBtn = el("button", "cb-btn", "Add");
    noteBtn.type = "button";
    noteRow.appendChild(noteInput); noteRow.appendChild(noteBtn);
    card.appendChild(noteRow);

    card.appendChild(el("h3", "cb-h", "Totals"));
    var totals = el("p", "cb-totals", "");
    card.appendChild(totals);

    card.appendChild(el("h3", "cb-h", "Debrief"));
    var debrief = el("div", "cb-debrief");
    card.appendChild(debrief);

    state.staff = [];
    card.appendChild(el("h3", "cb-h", "Care team (optional)"));
    if (state.scene.team.length) card.appendChild(el("p", "cb-sub", state.scene.team.join(", ")));
    var staff = el("div", "cb-staff");
    function member(role) {
      var row = { role: role, name: "", number: "" }, group = el("div", "cb-person");
      state.staff.push(row);
      ["role", "name", "number"].forEach(function (key, i) {
        var input = el("input", "cb-note");
        input.placeholder = ["Role", "Full name", "ID / Reg. no."][i];
        input.setAttribute("aria-label", input.placeholder + " " + state.staff.length);
        input.maxLength = 60; input.value = row[key];
        input.addEventListener("input", function () { row[key] = input.value.trim(); });
        group.appendChild(input);
      });
      staff.appendChild(group);
    }
    member("Doctor"); member("Nurse"); card.appendChild(staff);
    var add = el("button", "cb-btn", "+ Add team member");
    add.type = "button"; add.addEventListener("click", function () { member(""); });
    card.appendChild(add);
    var discs = el("div", "cb-discs");
    discs.appendChild(el("p", "cb-disc", CLINICAL_DISCLAIMER));
    discs.appendChild(el("p", "cb-disc", state.disclaimer || MOTION_DISCLAIMER));
    card.appendChild(discs);

    var actions = el("div", "cb-actions");
    var shareBtn = el("button", "cb-btn", "Share as text");
    shareBtn.type = "button";
    var pdfBtn = el("button", "cb-btn cb-primary", "Share PDF");
    pdfBtn.type = "button";
    pdfBtn.setAttribute("aria-label", "Download or share PDF code sheet");
    actions.appendChild(shareBtn); actions.appendChild(pdfBtn);
    card.appendChild(actions);
    if (target && !state.training) {
      var save = el("button", "cb-btn cb-ward", "Save PDF to WardSynq");
      save.type = "button";
      save.addEventListener("click", function () {
        if (save.disabled || !window.confirm("Save this PDF to WardSynq? Verify the patient and encounter: " + target.label)) return;
        save.disabled = true; setStatus(handle, "Saving PDF…");
        pdfBytes(state).then(function (built) { return target.save(base64(built.bytes)); }).then(function () {
          save.textContent = "Saved to WardSynq"; setStatus(handle, "PDF saved to patient documents.");
        }, function () { save.disabled = false; setStatus(handle, "Save unconfirmed. Check the chart, connection and document permissions before retrying."); });
      });
      card.appendChild(save);
    }
    var status = el("p", "cb-status", "");
    status.setAttribute("role", "status");
    card.appendChild(status);

    overlay.appendChild(card);
    overlay.addEventListener("click", function (e) { if (e.target === overlay) closeSheet(); });

    var handle = {
      overlay: overlay, card: card, state: state, listEl: list,
      totalsEl: totals, debriefEl: debrief, undoEl: undo, statusEl: status,
      undoStack: [], editingId: null, editInput: null,
      durationSeconds: state.durationSeconds,
      close: closeSheet,
      share: function () { return shareText(handle); },
      pdf: function () { return pdfAction(handle); },
      editLabel: function (id, label) { commitEdit(handle, id, label); },
      deleteEvent: function (id) { deleteEvent(handle, id); },
      undo: function () { undoDelete(handle); },
      addNote: function (t) {
        var ok = addNote(handle, t);
        if (ok) noteInput.value = "";
        return ok;
      }
    };
    ubtn.addEventListener("click", function () { undoDelete(handle); });
    noteBtn.addEventListener("click", function () {
      if (addNote(handle, noteInput.value)) noteInput.value = "";
      else noteInput.focus();
    });
    shareBtn.addEventListener("click", function () { shareText(handle); });
    pdfBtn.addEventListener("click", function () { pdfAction(handle); });

    renderBody(handle);
    document.body.appendChild(overlay);
    try {
      if (typeof window !== "undefined" && window.CodeBluePrefs) {
        window.CodeBluePrefs.apply(card);
      }
    } catch (e) {}
    _openHandle = handle;
    if (close.focus) { try { close.focus(); } catch (e) {} }
    return handle;
  }

  var API = {
    open: open,
    close: closeSheet,
    fromWatchEvent: fromWatchEvent,
    parsePayload: parsePayload,
    computeCounts: computeCounts,
    computeDebrief: computeDebrief,
    renderText: renderText,
    buildPdfBytes: buildPdfBytes,
    buildDoc: buildDoc,
    fmtMMSS: fmtMMSS,
    CLINICAL_DISCLAIMER: CLINICAL_DISCLAIMER,
    MOTION_DISCLAIMER: MOTION_DISCLAIMER,
    _esc: esc
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.CodeBlueSheet = API;
})();
