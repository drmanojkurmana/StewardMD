/* Psychē core: the pure rules behind the psychiatry module, with no DOM. ES5. window.PSYCHE_CORE, module.exports in node
   (test/psyche-core.test.mjs). Every clinical number here names its reference in psyche/duty.json or psyche/clinic.json.
   1. rapid(ctx)          which injection fits a violent patient, and why not the others (NICE NG10, IPS 2025, Project BETA)
   2. clock               observation clock after rapid tranquillisation: hourly, or every 15 minutes with a named reason (NG10)
   3. law                 Mental Healthcare Act 2017: which admission section, which form, which dated deadlines
   4. monitor             next blood test for clozapine (by region), lithium, valproate and depot injections
   5. switching           method for changing antidepressants or antipsychotics
   6. tests               scoring for the original tasks and the public domain IPIP personality questions */
(function (G) {
  "use strict";
  var MIN = 60000, HOUR = 3600000, DAY = 86400000;

  /* ---------- 1. rapid tranquillisation ---------- */
  // ctx flags: naive (no history, or never had an antipsychotic), heart (heart disease, long QTc or no ECG), drink (alcohol,
  // opioid or other sedative on board), withdraw (alcohol or benzodiazepine withdrawal), old (65 or over, or frail),
  // delirium, lewy (Parkinson's or Lewy body), olz (olanzapine IM in the last hour), bzd (benzodiazepine injection in the last hour),
  // breath (poor breathing or low oxygen), nms (fever with stiffness, or past NMS), preg.
  function rapid(c) {
    c = c || {};
    var o = {
      lor: { id: "lor", state: "ok", why: [] }, halpro: { id: "halpro", state: "ok", why: [] },
      olz: { id: "olz", state: "alt", why: [] }, mdz: { id: "mdz", state: "alt", why: [] }
    };
    function no(id, w) { o[id].state = "no"; o[id].why.push(w); }
    function care(id, w) { if (o[id].state !== "no") o[id].state = "care"; o[id].why.push(w); }
    if (c.nms) { no("halpro", "nms"); no("olz", "nms"); }
    if (c.lewy) { no("halpro", "lewy"); no("olz", "lewy"); }
    if (c.heart) no("halpro", "heart");
    if (c.olz) { no("lor", "olzHour"); no("mdz", "olzHour"); }
    if (c.bzd) no("olz", "bzdHour");
    if (c.drink) { care("lor", "drink"); no("mdz", "drink"); no("olz", "drinkOlz"); }
    if (c.breath) { care("lor", "breath"); no("mdz", "breath"); }
    if (c.delirium && !c.withdraw) { care("lor", "delirium"); care("mdz", "delirium"); care("halpro", "delPro"); care("olz", "delOlz"); }
    if (c.withdraw) { care("halpro", "seizure"); care("olz", "seizure"); }
    if (c.old) ["lor", "halpro", "olz", "mdz"].forEach(function (k) { care(k, "old"); });
    if (c.preg) ["lor", "halpro", "olz", "mdz"].forEach(function (k) { care(k, "preg"); });
    // First choice: NG10 asks for lorazepam when little is known, no antipsychotic before, or heart disease or no ECG.
    var first = null;
    // In delirium none is marked as the best fit: the cause comes first, and the delirium card gives the low oral dose.
    if (c.withdraw && o.lor.state !== "no") first = "lor";
    else if (c.delirium) first = null;
    else if ((c.naive || c.heart) && o.lor.state !== "no") first = "lor";
    else if ((c.drink || c.breath) && o.halpro.state !== "no") first = "halpro";
    if (first) o[first].first = true;
    return [o.lor, o.halpro, o.olz, o.mdz];
  }

  /* ---------- 2. observation clock ---------- */
  var FAST = ["overmax", "asleep", "drugs", "ill", "harmed"]; // NG10 1.4.40 reasons for every 15 minutes
  function every(flags) { return FAST.some(function (k) { return flags && flags[k]; }) ? 15 : 60; }
  function nextCheck(c) { var last = c.checks && c.checks.length ? c.checks[c.checks.length - 1].t : c.start; return last + every(c.flags) * MIN; }
  function clockState(c, now) { var n = nextCheck(c), left = n - now; return { next: n, left: left, late: left < 0, every: every(c.flags) }; }
  function hms(ms) {
    var neg = ms < 0, s = Math.floor(Math.abs(ms) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return (neg ? "-" : "") + (h ? h + ":" + p(m) : m) + ":" + p(x);
  }
  var OBS = [["hr", "Pulse", 20, 250], ["sbp", "Systolic BP", 40, 260], ["rr", "Breaths", 2, 70], ["spo2", "SpO2", 50, 100], ["temp", "Temperature", 30, 43]];
  // Values outside what a person can have are refused, so a slip of the thumb never enters the record.
  function readObs(o) {
    var out = {}, bad = [];
    OBS.forEach(function (x) { var v = o[x[0]]; if (v == null || String(v).trim() === "") return; v = +v; if (!(v >= x[2] && v <= x[3])) bad.push(x[0]); else out[x[0]] = v; });
    return { obs: out, bad: bad };
  }
  // Prompts to look at the patient now: any single value that scores 3 in NEWS2 (Royal College of Physicians, 2017), and
  // a temperature above 38, because fever after an antipsychotic can be neuroleptic malignant syndrome.
  function alarm(o) {
    var a = [];
    if (o.rr != null && (o.rr <= 8 || o.rr >= 25)) a.push("rr"); if (o.spo2 != null && o.spo2 <= 91) a.push("spo2");
    if (o.sbp != null && (o.sbp <= 90 || o.sbp >= 220)) a.push("sbp"); if (o.temp != null && (o.temp > 38 || o.temp <= 35)) a.push("temp");
    if (o.hr != null && (o.hr <= 40 || o.hr >= 131)) a.push("hr");
    return a;
  }

  /* ---------- 3. Mental Healthcare Act 2017 ---------- */
  // Which section fits. a: {minor, where: "mhe"|"other", capacity: true|false|null, willing, need (meets the s89 grounds), after30, repeat (back within 7 days)}
  function section(a) {
    if (a.where === "other") return "s94";
    if (a.minor) return "s87";
    if (a.after30) return "s90";
    if (a.capacity === true && a.willing) return "s86";
    if (a.capacity === true && !a.willing) return "none";
    if (a.capacity === false) return a.need ? (a.repeat ? "s90" : "s89") : "none";
    return "ask";
  }
  // Dated deadlines from the admission (or the emergency treatment) time.
  function deadlines(sec, start, o) {
    o = o || {}; var out = [];
    function add(k, ms) { out.push({ k: k, at: start + ms }); }
    if (sec === "s94") add("s94end", 72 * HOUR);
    if (sec === "s87") { add("minorBoard", 72 * HOUR); add("minor30", 30 * DAY); }
    if (sec === "s89") {
      add("s89board", (o.woman || o.minor ? 3 : 7) * DAY);
      [7, 14, 21, 28].forEach(function (d) { add("cap7", d * DAY); });
      add("s89end", 30 * DAY);
    }
    if (sec === "s90") { add("cap14", 14 * DAY); add("s90board", 7 * DAY); add("s90end", 90 * DAY); }
    if (o.restraint) out.push({ k: "restraintRep", at: o.restraint + 24 * HOUR });
    if (o.leave) out.push({ k: "s88hold", at: o.leave + 24 * HOUR });
    return out.sort(function (x, y) { return x.at - y.at; });
  }

  /* ---------- 4. medicine monitoring ---------- */
  function dayNum(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? Math.round(t / DAY) : null;
  }
  function dayStr(n) { var d = new Date(n * DAY); function p(x) { return (x < 10 ? "0" : "") + x; } return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate()); }
  function addMonths(n, k) {
    var d = new Date(n * DAY), y = d.getUTCFullYear(), m = d.getUTCMonth() + k, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return Math.round(Date.UTC(y, m, Math.min(d.getUTCDate(), last)) / DAY);
  }
  // Clozapine blood count steps by region: [until day (exclusive) since the first dose, step in days, words]. The last row has no end.
  var CLZ = {
    india: [[126, 7, "weekly"], [856, 28, "monthly"], [Infinity, 365, "yearly"]],               // IPS 2025: 18 weeks, then the next 2 years, then yearly
    eu: [[126, 7, "weekly"], [364, 28, "monthly"], [728, 84, "w12"], [Infinity, 365, "yearly"]], // EMA September 2025
    uk: [[126, 7, "weekly"], [364, 14, "w2"], [Infinity, 28, "w4"]],                             // UK product information, February 2026
    us: [[182, 7, "weekly"], [365, 14, "w2"], [Infinity, 28, "monthly"]]                         // US label 2026
  };
  function clzStep(region, days) { var r = CLZ[region] || CLZ.india, i; for (i = 0; i < r.length; i++) if (days < r[i][0]) return { days: r[i][1], words: r[i][2] }; }
  // ANC in cells per cubic mm. ben: benign ethnic neutropenia recorded. Returns the band and what the region's own document says to do.
  function clzAnc(region, anc, ben) {
    anc = +anc; if (!(anc >= 0 && anc < 60000)) return null;
    if (region === "us") {
      if (ben) return anc >= 1000 ? "ok" : anc >= 500 ? "usBenLow" : "usStop";
      return anc >= 1500 ? "ok" : anc >= 1000 ? "usMild" : anc >= 500 ? "usModerate" : "usStop";
    }
    if (region === "uk") return anc >= 2000 ? "ok" : anc >= 1500 ? "ukAmber" : "ukStop";
    if (ben) return anc >= 1000 ? "ok" : anc >= 500 ? "euMild" : "euStop"; // eu, and india until an Indian threshold is published
    return anc >= 1500 ? "ok" : anc >= 1000 ? "euMild" : "euStop";
  }
  // Missed clozapine doses. hours since the last dose.
  function clzMissed(region, hours) {
    hours = +hours; if (!(hours >= 0)) return null;
    if (hours <= 24) return "resume";
    if (region === "us") return hours <= 48 ? "us1" : hours <= 72 ? "us2" : "restart";
    return hours <= 48 ? "resume" : "restart";
  }
  // Lithium level in mEq/L (the same number in mmol/L).
  function liLevel(v, older) {
    v = +v; if (!(v >= 0 && v < 20)) return null;
    if (v >= 1.5) return "toxic"; if (v > 1.2) return "high";
    if (older) return v < 0.4 ? "low" : v <= 0.8 ? "in" : "above";
    return v < 0.6 ? "low" : "in";
  }
  var DEPOT = { // days between injections, [shortest, longest], IPS 2025 table 8
    fluphenazine: [14, 28], haloperidol: [21, 28], flupenthixol: [14, 21], zuclopenthixol: [7, 28], risperidone: [14, 14], paliperidone: [28, 31], olanzapine: [14, 28], aripiprazole: [28, 31]
  };
  // Next due day number(s) for one medicine. m: {kind, start, last, region, drug, every, phase}. Returns [{what, day}], soonest first.
  function due(m, today) {
    var out = [], s = dayNum(m.start), l = dayNum(m.last);
    if (s == null) return out;
    if (m.kind === "clozapine") { var base = l == null ? s : l, st = clzStep(m.region, Math.max(0, base - s)); out.push({ what: "anc", day: l == null ? s : base + st.days, step: st.words }); }
    if (m.kind === "lithium") {
      out.push({ what: "level", day: l == null || (m.changed && dayNum(m.changed) >= l) ? (dayNum(m.changed) || s) + 5 : addMonths(l, l - s < 365 ? 3 : 6) });
      var k = dayNum(m.lastRenal); out.push({ what: "renal", day: addMonths(k == null ? s : k, 6) });
    }
    if (m.kind === "valproate") { out.push({ what: "vpa", day: addMonths(l == null ? s : l, 6) }); }
    if (m.kind === "depot") { out.push({ what: "depot", day: l == null ? s : l + (+m.every || (DEPOT[m.drug] || [28])[0]) }); }
    if (m.kind === "metabolic") { var b = l == null ? s : l; out.push({ what: "metab", day: l == null ? s : b - s < 90 ? addMonths(s, 3) : b - s < 180 ? addMonths(s, 6) : addMonths(b, 12) }); }
    return out.sort(function (a, b) { return a.day - b.day; }).map(function (x) { x.late = today != null ? today - x.day : 0; return x; });
  }
  // Paliperidone palmitate monthly: a late maintenance injection, days since the last one (US label, section 2.3).
  function paliLate(days) { days = +days; if (!(days >= 0)) return null; return days <= 42 ? "onTime" : days <= 182 ? "twoDoses" : "restart"; }

  /* ---------- 5. switching ---------- */
  // Antidepressant classes: ssri, flx (fluoxetine), snri, mirt, bup, tca, clo (clomipramine), maoi (irreversible), moc (moclobemide), vor, ago.
  function adSwitch(a, b) {
    if (!a || !b) return null; if (a === b && a !== "ssri") return "same";
    if (a === "maoi") return b === "maoi" ? "same" : "fromMaoi";
    if (b === "maoi") return a === "flx" ? "flxMaoi" : a === "moc" ? "mocOut" : "toMaoi";
    if (a === "moc") return "mocOut";
    if (b === "moc") return a === "flx" ? "flxMaoi" : "toMoc";
    if (a === "flx") return b === "tca" || b === "clo" ? "flxTca" : "flxOut";
    if (b === "clo") return "toClo"; if (a === "clo") return "fromClo";
    if (a === "ssri" && b === "ssri") return "direct";
    if (a === "tca" || b === "tca") return "tca";
    return "taper";
  }
  function apSwitch(a, b) {
    if (!a || !b || a === b) return a && a === b ? "same" : null;
    if (a === "clz") return "fromClz"; if (b === "clz") return "toClz";
    if (a === "partial" || b === "partial") return "partial";
    if (a === "depot") return "fromDepot"; if (b === "depot") return "toDepot";
    if (a === "sed") return "chol";
    return "cross";
  }

  /* ---------- 6. tests ---------- */
  // IPIP: answers 1 to 5 by item; key is [factor, +1 or -1]. A factor is scored when at least 8 of its 10 items are answered, scaled to 10 to 50.
  function bigFive(ans, items) {
    var f = {};
    items.forEach(function (it, i) { var v = ans[i], k = it[1]; if (!f[k]) f[k] = { sum: 0, n: 0 }; if (v >= 1 && v <= 5) { f[k].sum += it[2] > 0 ? v : 6 - v; f[k].n++; } });
    Object.keys(f).forEach(function (k) { var x = f[k]; x.score = x.n >= 8 ? Math.round(x.sum / x.n * 100) / 10 : null; });
    return f;
  }
  // Long runs of one answer, or answers far too quick to have been read.
  function careless(ans, ms) {
    var run = 1, best = 1, i, n = 0;
    for (i = 1; i < ans.length; i++) { if (ans[i] && ans[i] === ans[i - 1]) run++; else run = 1; if (run > best) best = run; }
    ans.forEach(function (x) { if (x) n++; });
    return { run: best, fast: n > 20 && ms / n < 1500, flag: best >= 10 || (n > 20 && ms / n < 1500) };
  }
  function median(a) { if (!a.length) return null; a = a.slice().sort(function (x, y) { return x - y; }); var h = a.length >> 1; return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2; }
  function sd(a) { if (a.length < 2) return null; var m = a.reduce(function (x, y) { return x + y; }, 0) / a.length; return Math.sqrt(a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1)); }
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuffle(a, r) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  // Trail making: n points kept apart from each other, inside a w by h box.
  function trail(n, r, w, h, gap) {
    var pts = [], tries = 0;
    while (pts.length < n && tries < 20000) {
      var p = [gap / 2 + r() * (w - gap), gap / 2 + r() * (h - gap)], ok = pts.every(function (q) { return Math.sqrt((p[0] - q[0]) * (p[0] - q[0]) + (p[1] - q[1]) * (p[1] - q[1])) >= gap; });
      if (ok) pts.push(p); if (++tries % 2000 === 0) gap *= 0.95;
    }
    return pts;
  }
  function trailLabels(n, alt) { var out = [], i; for (i = 0; i < n; i++) out.push(alt ? (i % 2 ? String.fromCharCode(65 + (i >> 1)) : String((i >> 1) + 1)) : String(i + 1)); return out; }
  // Digit list with no digit twice in a row and no run such as 3 4 5.
  function digits(n, r) {
    var out = [], d;
    while (out.length < n) { d = 1 + Math.floor(r() * 9); var a = out[out.length - 1], b = out[out.length - 2]; if (d === a || (a != null && b != null && d - a === a - b)) continue; out.push(d); }
    return out;
  }
  // n-back list: about a third are matches, with no match by chance elsewhere.
  function nback(n, len, k, r) {
    var out = [], at = [], hit = {}, i, x; for (i = n; i < len; i++) at.push(i); shuffle(at, r).slice(0, Math.round((len - n) / 3)).forEach(function (j) { hit[j] = 1; }); // always the same number of matches
    for (i = 0; i < len; i++) { if (hit[i]) out.push(out[i - n]); else { do { x = Math.floor(r() * k); } while (i >= n && x === out[i - n]); out.push(x); } }
    return out;
  }
  // Picture patterns: a 3 by 3 grid where shape, count and shade each follow a rule. Returns {cells, answer, options}.
  function pattern(level, r) {
    function latin() { var p = shuffle([0, 1, 2], r); return function (i, j) { return p[(i + j) % 3]; }; }
    function rowRule() { var p = shuffle([0, 1, 2], r); return function (i) { return p[i]; }; }
    function colRule() { var p = shuffle([0, 1, 2], r); return function (i, j) { return p[j]; }; }
    var F = [], c0 = Math.floor(r() * 3), k, kinds = level < 1 ? [colRule] : level < 2 ? [rowRule, colRule] : level < 3 ? [latin, rowRule] : [latin, latin, colRule];
    for (k = 0; k < 3; k++) F.push(k < kinds.length ? kinds[k]() : (function () { return c0; }));
    F = shuffle(F, r); // so that shape, count and shade take turns carrying the rule
    function cell(i, j) { return [F[0](i, j), F[1](i, j), F[2](i, j)]; }
    var cells = [], i, j; for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) cells.push(cell(i, j));
    var ans = cells[8], seen = {}, opts = [ans]; seen[ans.join()] = 1;
    while (opts.length < 6) { var x = ans.slice(), m = Math.floor(r() * 3); x[m] = (x[m] + 1 + Math.floor(r() * 2)) % 3; if (r() < 0.35) { m = (m + 1) % 3; x[m] = (x[m] + 1) % 3; } if (!seen[x.join()]) { seen[x.join()] = 1; opts.push(x); } }
    opts = shuffle(opts, r);
    return { cells: cells.slice(0, 8), options: opts, answer: opts.map(function (o) { return o.join(); }).indexOf(ans.join()) };
  }
  // Rule finding (card sorting): the rule changes after 6 right in a row. Scores rules found and answers that keep to the old rule.
  function sorter() {
    var S = { rule: 0, prev: null, streak: 0, found: 0, n: 0, right: 0, stuck: 0, order: [0, 1, 2, 0, 1, 2] };
    S.answer = function (card, pile) { // card and pile: [colour, shape, number]
      var ok = card[S.order[S.rule]] === pile[S.order[S.rule]]; S.n++;
      if (ok) { S.right++; S.streak++; } else { if (S.prev != null && card[S.prev] === pile[S.prev]) S.stuck++; S.streak = 0; }
      if (S.streak === 6) { S.found++; S.prev = S.order[S.rule]; S.rule++; S.streak = 0; }
      S.done = S.found >= 6 || S.n >= 64; return ok;
    };
    return S;
  }
  // Tower planning: fewest moves from one arrangement to another (three pegs that hold 3, 2 and 1). State "RG|B|" lists each peg from the bottom.
  var CAP = [3, 2, 1];
  function towerMoves(s) {
    var p = s.split("|"), out = [], i, j;
    for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) if (i !== j && p[i].length && p[j].length < CAP[j]) { var q = p.slice(), b = q[i].charAt(q[i].length - 1); q[i] = q[i].slice(0, -1); q[j] += b; out.push(q.join("|")); }
    return out;
  }
  function towerDistance(a, b) { var seen = {}, q = [[a, 0]]; seen[a] = 1; while (q.length) { var x = q.shift(); if (x[0] === b) return x[1]; towerMoves(x[0]).forEach(function (y) { if (!seen[y]) { seen[y] = 1; q.push([y, x[1] + 1]); } }); } return -1; }
  function towerGoal(from, d, r) { var seen = {}, lay = [from], k; seen[from] = 1; for (k = 0; k < d; k++) { var nx = []; lay.forEach(function (s) { towerMoves(s).forEach(function (y) { if (!seen[y]) { seen[y] = 1; nx.push(y); } }); }); lay = nx; } return lay.length ? lay[Math.floor(r() * lay.length)] : null; }

  /* movement: the strongest rhythm between 2 and 12 Hz in evenly spaced samples (plain Fourier sum), and tap rhythm */
  function tremor(xs, hz) {
    var n = xs.length; if (n < hz * 3) return null;
    var m = xs.reduce(function (a, b) { return a + b; }, 0) / n, tot = 0, best = [0, 0], f, i;
    xs = xs.map(function (x, k) { return (x - m) * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / (n - 1))); });
    for (f = 2; f <= 12.0001; f += 0.25) { var re = 0, im = 0; for (i = 0; i < n; i++) { var w = 2 * Math.PI * f * i / hz; re += xs[i] * Math.cos(w); im -= xs[i] * Math.sin(w); } var p = re * re + im * im; tot += p; if (p > best[1]) best = [f, p]; }
    var rms = Math.sqrt(xs.reduce(function (s, x) { return s + x * x; }, 0) / n);
    return { hz: Math.round(best[0] * 10) / 10, share: tot ? best[1] / tot : 0, rms: rms, clear: tot > 0 && best[1] / tot > 0.12 && rms > 0.05 };
  }
  function taps(ts, from, to) {
    var t = ts.filter(function (x) { return x >= from && x <= to; }), gaps = [], i; for (i = 1; i < t.length; i++) gaps.push(t[i] - t[i - 1]);
    var md = median(gaps), half = gaps.length >> 1, a = median(gaps.slice(0, half)), b = median(gaps.slice(half));
    return { n: t.length, gap: md, cv: gaps.length > 2 ? Math.round(sd(gaps) / (gaps.reduce(function (x, y) { return x + y; }, 0) / gaps.length) * 100) : null, slow: a && b ? Math.round((b / a - 1) * 100) : null, stops: md ? gaps.filter(function (g) { return g > md * 2; }).length : 0 };
  }

  var API = { rapid: rapid, FAST: FAST, every: every, nextCheck: nextCheck, clockState: clockState, hms: hms, OBS: OBS, readObs: readObs, alarm: alarm, section: section, deadlines: deadlines,
    dayNum: dayNum, dayStr: dayStr, addMonths: addMonths, CLZ: CLZ, clzStep: clzStep, clzAnc: clzAnc, clzMissed: clzMissed, liLevel: liLevel, DEPOT: DEPOT, due: due, paliLate: paliLate, adSwitch: adSwitch, apSwitch: apSwitch,
    bigFive: bigFive, careless: careless, median: median, sd: sd, rng: rng, shuffle: shuffle, trail: trail, trailLabels: trailLabels, digits: digits, nback: nback, pattern: pattern, sorter: sorter,
    CAP: CAP, towerMoves: towerMoves, towerDistance: towerDistance, towerGoal: towerGoal, tremor: tremor, taps: taps, MIN: MIN, HOUR: HOUR, DAY: DAY };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else G.PSYCHE_CORE = API;
})(typeof window !== "undefined" ? window : this);
