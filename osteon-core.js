/* Ostéon rules: pure functions, no screen and no storage, so every number a doctor reads can be tested in Node
   (test/osteon-core.test.mjs). Limits and their references live in osteon/*.json; this file only applies them. ES5. */
(function (G) {
  "use strict";
  var HOUR = 3600000, DAY = 86400000;
  function num(v) { if (v == null || String(v).trim() === "") return null; var n = +String(v).replace(",", "."); return isFinite(n) ? n : null; }
  function round(n, d) { var k = Math.pow(10, d || 0); return Math.round(n * k) / k; }

  /* ---------- fracture position against the card's limits ---------- */
  // lim: {f: [{k, label, unit, max | bands [[under this age, max]] | max: pick id, cmp: "le" | "lt"}], age, pick}. A field left empty is not judged.
  function maxOf(f, lim, v) {
    if (f.bands) { var a = num(v.age); if (a == null || a < 0) return null; for (var i = 0; i < f.bands.length; i++) if (a < f.bands[i][0]) return f.bands[i][1]; return null; }
    if (lim.pick && f.max === lim.pick.k) { var o = lim.pick.o.filter(function (x) { return x[0] === v[lim.pick.k]; })[0]; return o ? o[2] : null; }
    return typeof f.max === "number" ? f.max : null;
  }
  function limits(lim, v) {
    var age = num(v.age), need = null, rows = [];
    if (lim.age && age == null) need = "age"; else if (lim.age && (age < lim.age[0] || age > lim.age[1])) need = "range";
    if (!need && lim.pick && !v[lim.pick.k]) need = "pick";
    lim.f.forEach(function (f) {
      var n = num(v[f.k]), m = need && (f.bands || (lim.pick && f.max === lim.pick.k)) ? null : maxOf(f, lim, v); if (n != null) n = Math.abs(n);
      rows.push({ k: f.k, label: f.label, unit: f.unit, max: m, cmp: f.cmp, v: n, ok: n == null || m == null ? null : f.cmp === "lt" ? n < m : n <= m });
    });
    var judged = rows.filter(function (r) { return r.ok != null; });
    return { need: need, rows: rows, state: judged.some(function (r) { return !r.ok; }) ? "out" : !judged.length ? "empty" : judged.length === rows.length ? "in" : "part" };
  }

  /* ---------- limb clocks ---------- */
  // End of the day after the one that holds t, in the phone's own time (NICE: surgery that day or the next).
  function endNext(t) { var d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2).getTime() - 60000; }
  // def: {marks: [[id, label, hours | "next", ref]]} or {first, every} in minutes. opt = {markId: hours} chosen for this wound.
  function marks(def, start, opt) { return (def.marks || []).map(function (m) { var h = opt && opt[m[0]] != null ? opt[m[0]] : m[2]; return { id: m[0], label: m[1], at: h === "next" ? endNext(start) : start + h * HOUR, h: h }; }); }
  function nextMark(def, c, now) {
    var left = marks(def, c.start, c.opt).filter(function (m) { return !(c.done && c.done[m.id]); }).sort(function (a, b) { return a.at - b.at; })[0];
    return left ? { id: left.id, label: left.label, at: left.at, left: left.at - now, late: left.at <= now } : null;
  }
  // Repeated checks (compartment watch): the first after `first` minutes, then every `every`.
  function nextCheck(def, c, now) { var l = c.checks || [], at = l.length ? l[l.length - 1].t + def.every * 60000 : c.start + def.first * 60000; return { at: at, left: at - now, late: at <= now }; }
  function due(def, c, now) { return def.every ? nextCheck(def, c, now) : nextMark(def, c, now); }
  function dur(ms) { var m = Math.max(0, Math.round(Math.abs(ms) / 60000)), h = Math.floor(m / 60), d = Math.floor(h / 24); return d >= 3 ? d + " days" : h ? h + " h" + (m % 60 ? " " + m % 60 + " min" : "") : m + " min"; }

  /* ---------- bedside numbers ---------- */
  function deltaP(dia, comp) { dia = num(dia); comp = num(comp); if (dia == null || comp == null || dia < 0 || comp < 0) return null; return { d: dia - comp, bad: dia - comp < 30 || comp > 40 }; }
  function abi(ankle, arm) { ankle = num(ankle); arm = num(arm); if (ankle == null || !arm || ankle < 0 || arm < 0) return null; var r = ankle / arm; return { r: round(r, 2), low: r < 0.9 }; }
  function fluid(w, p) {
    w = num(w); p = num(p); if (w == null || p == null || w < 0 || p < 0 || p > 100) return null;
    if (w > 75000) return "sept"; if (w > 2000) return p > 75 ? "pus" : "infl"; if (p >= 25) return "odd"; return w < 200 ? "normal" : "non";
  }
  function pji(w, p) { w = num(w); p = num(p); if (w == null && p == null) return null; w = w || 0; p = p || 0; return w > 3000 || p > 80 ? "co" : w > 1500 || p > 65 ? "li" : "un"; }
  function graf(a, b, weeks) {
    a = num(a); b = num(b); weeks = num(weeks); if (a == null || a < 0 || a > 100) return null;
    if (a >= 60) return "I"; if (a >= 50) return weeks == null ? "age" : weeks < 13 ? "IIa" : "IIb"; if (a >= 43) return b == null ? "beta" : b > 77 ? "D" : "IIc"; return "III";
  }
  function scol(cobb) { cobb = num(cobb); if (cobb == null || cobb < 0 || cobb > 180) return null; return cobb < 10 ? "no" : cobb < 20 ? "obs" : cobb < 40 ? "brace" : "surg"; }
  function pirani(v) { var mid = 0, hind = 0, n = 0; ["mc", "mr", "mt"].forEach(function (k) { if (v[k] != null) { mid += v[k]; n++; } }); ["hr", "he", "hd"].forEach(function (k) { if (v[k] != null) { hind += v[k]; n++; } }); return { mid: mid, hind: hind, total: mid + hind, n: n }; }
  function ghois(v, sys) { if (!v.skin || !v.bone || !v.func) return null; var t = v.skin + v.bone + v.func + 2 * (sys || 0); return { t: t, band: t <= 14 ? "sal" : t <= 16 ? "grey" : "amp" }; }
  function cuff(lop, child) { lop = num(lop); if (lop == null || lop < 40 || lop > 300) return null; return child ? lop + 50 : lop + (lop <= 130 ? 40 : lop <= 190 ? 60 : 80); }
  function chair(ages, age, man, n) { age = num(age); n = num(n); if (age == null || n == null || age < 60 || age > 94) return null; var r = ages.filter(function (x) { return age >= x[0]; }).pop(), m = man ? r[2] : r[3]; return { need: m, low: n < m }; }

  /* ---------- angles on a picture. Points are {x, y} in picture pixels, y down ---------- */
  function dir(l) { return Math.atan2(l[1].y - l[0].y, l[1].x - l[0].x); }
  // The angle between two lines, 0 to 90: which end was drawn first does not matter.
  function between(a, b) { var d = Math.abs(dir(a) - dir(b)) * 180 / Math.PI % 180; return d > 90 ? 180 - d : d; }
  // The angle at p[1] between p[0] and p[2], 0 to 180.
  function at3(p) { var a = Math.atan2(p[0].y - p[1].y, p[0].x - p[1].x), b = Math.atan2(p[2].y - p[1].y, p[2].x - p[1].x), d = Math.abs(a - b) * 180 / Math.PI; return d > 180 ? 360 - d : d; }
  // Boehler: back edge of the tuber, top of the posterior facet, top of the anterior process. The angle outside the peak.
  function bohler(p) { var d = 180 - at3(p), mid = p[0].y + (p[2].y - p[0].y) * ((p[1].x - p[0].x) / ((p[2].x - p[0].x) || 1e-9)); return p[1].y > mid ? -d : d; }
  function len(l) { return Math.sqrt(Math.pow(l[1].x - l[0].x, 2) + Math.pow(l[1].y - l[0].y, 2)); }
  function mm(l, ref, refMm) { var r = len(ref); refMm = num(refMm); return r > 0 && refMm > 0 ? len(l) / r * refMm : null; }

  /* ---------- the phone as an inclinometer. g = gravity in the phone's axes ---------- */
  // Along the long edge: 0 when the phone lies flat on its back or its edge is level, 90 when it stands up.
  function pitch(g) { var n = Math.sqrt(g.x * g.x + g.y * g.y + g.z * g.z); return n ? Math.asin(Math.max(-1, Math.min(1, g.y / n))) * 180 / Math.PI : 0; }
  // Turn of the screen in its own plane, like a clock hand: 0 upright. Full circle, so a joint can pass 90.
  function spin(g) { return Math.atan2(g.x, g.y) * 180 / Math.PI; }
  // Phone on its long edge across the back, screen facing the examiner: how far that edge is from level.
  function edge(g) { var a = Math.atan2(g.y, Math.abs(g.x)) * 180 / Math.PI; return a; }
  function turn(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }

  /* ---------- dates for the clinic list ---------- */
  function dayNum(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return null; var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t / DAY : null; }
  function dayStr(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
  // p: {start: "yyyy-mm-dd", steps: [{k, day, note, done}]} -> open steps, soonest first.
  function steps(p, today) { var s = dayNum(p.start); return (p.steps || []).map(function (x, i) { return { i: i, k: x.k, note: x.note, day: s + x.day, late: today - (s + x.day), done: !!x.done }; }).filter(function (x) { return !x.done; }).sort(function (a, b) { return a.day - b.day; }); }

  var API = { HOUR: HOUR, DAY: DAY, num: num, round: round, limits: limits, endNext: endNext, marks: marks, nextMark: nextMark, nextCheck: nextCheck, due: due, dur: dur, deltaP: deltaP, abi: abi, fluid: fluid, pji: pji, graf: graf, scol: scol, pirani: pirani, ghois: ghois, cuff: cuff, chair: chair,
    between: between, at3: at3, bohler: bohler, len: len, mm: mm, pitch: pitch, spin: spin, edge: edge, turn: turn, dayNum: dayNum, dayStr: dayStr, steps: steps };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.OSTEON_CORE = API;
})(typeof window !== "undefined" ? window : globalThis);
