/* icu-timeline.js: what was charted at each hour of an ICU stay (window.ICU_TIMELINE, item 008). Pure; test/icu-timeline.test.mjs.
 * track(raw, now) keeps an append-only history in the patient record (raw.history), called by icu.js each time the record changes: blood gas,
 * ventilator settings and infusions were single objects that got overwritten. Only changes are kept. History starts the first time it runs;
 * nothing is made up for earlier. at(raw, T) gives the state at time T from values already charted by then, never a later one, and a value
 * older than its limit is missing. Organ numbers are the app's own SOFA-2 (sofa2 in calculators-ext.js), one organ at a time. */
(function (G) {
  "use strict";
  var CAP = 400, H = 3600000;
  /* Display limits, our own choice and not from a guideline: how long a charted value may stand for the present. */
  var LIMIT = { vitals: 4 * H, gcs: 12 * H, abg: 12 * H, labs: 24 * H };
  var ABG = ["ph", "paco2", "pao2", "hco3", "fio2", "lactate", "be"], VENT = ["mode", "fio2", "peep", "tv", "rr", "peak", "plateau"];
  function num(v) { return v == null || v === "" || !isFinite(+v) ? null : +v; }
  function take(o, keys) { var r = {}; keys.forEach(function (k) { if (o && o[k] != null && o[k] !== "") r[k] = o[k]; }); return r; }
  function same(a, b, keys) { return keys.every(function (k) { return String(a[k] == null ? "" : a[k]) === String(b[k] == null ? "" : b[k]); }); }
  function last(a) { return a.length ? a[a.length - 1] : null; }
  function running(i) { return (num(i.dose) || 0) > 0 || (num(i.rateMlHr) || 0) > 0 || (i.dose == null && i.rateMlHr == null); }
  function infNow(raw) { var n = {}, o = {}; (raw.infusions || []).forEach(function (i) { if (!i || !(i.drug || i.name)) return; var d = String(i.drug || i.name), k = d.toLowerCase(); n[k] = (n[k] || 0) + 1; if (n[k] > 1) k += "#" + n[k]; o[k] = { k: k, drug: d, dose: num(i.dose), unit: i.unit || "", rate: num(i.rateMlHr), on: running(i) ? 1 : 0 }; }); return o; }
  function infLast(h) { var o = {}; h.inf.forEach(function (r) { o[r.k] = r; }); return o; }
  function trim(h, key) { var a = h[key]; if (a.length <= CAP) return; if (key !== "inf") { a.splice(0, a.length - CAP); h.cut[key] = a[0].ts; return; } var keep = infLast(h), drop = a.length - CAP, out = [], i; for (i = 0; i < a.length; i++) { if (i < drop && keep[a[i].k] !== a[i]) continue; out.push(a[i]); } h.cut.inf = a[drop].ts; h.inf = out; }
  /* writes on the raw record; true when something was added */
  function track(raw, now) {
    if (!raw || typeof raw !== "object") return false; var h = raw.history, add = false; if (!h || typeof h !== "object") h = raw.history = {}; ["abg", "vent", "inf"].forEach(function (k) { if (!Array.isArray(h[k])) h[k] = []; }); if (!h.cut || typeof h.cut !== "object") h.cut = {};
    var g = take(raw.abg, ABG), v = take(raw.ventilator, VENT), cur = infNow(raw), was = infLast(h), any = Object.keys(g).length || Object.keys(v).length || Object.keys(cur).length || (raw.vitals || []).length || (raw.labs && raw.labs.trends || []).length; if (!h.since) { if (!any) return false; h.since = now; add = true; }
    var L = last(h.abg); if (Object.keys(g).length && (!L || !same(L, g, ABG))) { g.ts = L ? Math.max(num(raw.abg.ts) || now, L.ts) : num(raw.abg.ts) || now; h.abg.push(g); add = true; }
    L = last(h.vent); if (L ? !same(L, v, VENT) : Object.keys(v).length) { v.ts = now; h.vent.push(v); add = true; }
    Object.keys(cur).forEach(function (k) { var a = was[k], b = cur[k]; if (a && a.on === b.on && a.dose === b.dose && a.unit === b.unit && a.rate === b.rate) return; b.ts = now; h.inf.push(b); add = true; });
    Object.keys(was).forEach(function (k) { if (!cur[k] && was[k].on) { h.inf.push({ k: k, drug: was[k].drug, dose: null, unit: "", rate: null, on: 0, ts: now }); add = true; } });
    if (add) ["abg", "vent", "inf"].forEach(function (k) { trim(h, k); }); return add;
  }
  function newest(rows, key, T, limit) { var b = null; (rows || []).forEach(function (r) { var v = r ? num(r[key]) : null; if (v == null || !(r.ts <= T) || T - r.ts > limit) return; if (!b || r.ts >= b.ts) b = { v: v, ts: r.ts }; }); return b; }
  function before(rows, T) { var b = null; (rows || []).forEach(function (r) { if (r.ts <= T && (!b || r.ts >= b.ts)) b = r; }); return b; }
  function frac(f) { f = num(f); return f == null || f <= 0 ? null : f > 1 ? f / 100 : f; }
  var CALM = { gcs: 15, del: false, oxt: "p", rat: 500, adv: false, ecmo: false, map: 90, ne: 0, dop: 0, oth: false, mec: false, bil: 0.5, cre: 0.6, uo: "0", rrt: false, plt: 300 }, WORD = { brain: "brain", lungs: "breathing", heart: "circulation", liver: "liver", kidneys: "kidney", blood: "clotting" };
  /* one organ of the app's SOFA-2: the other five are set to normal, then this organ's own number is read out */
  function sofa(run, organ, inp) { var v = {}, k, r; for (k in CALM) v[k] = CALM[k]; for (k in inp) v[k] = inp[k]; try { r = run("sofa2", v); } catch (e) { return null; } var m = r && !r.err && typeof r.i === "string" && new RegExp("(\\d) " + WORD[organ]).exec(r.i); return m ? +m[1] : null; }
  var PRESS = [["nor", /nor-?(epinephrine|adrenaline)/], ["epi", /^(?!.*nor).*(epinephrine|adrenaline)/], ["dop", /dopamine/], ["oth", /dobutamine|vasopressin|terlipressin|phenylephrine|milrinone|levosimendan|angiotensin/]];
  function basal(r) { return /(mcg|ug|µg)\/kg\/min/.test(String(r.unit).toLowerCase().replace(/\s+/g, "")) ? r.dose : null; }
  function drugsAt(raw, T) { var h = raw.history || {}, o = {}; (h.inf || []).forEach(function (r) { if (r.ts <= T) o[r.k] = r; }); return Object.keys(o).map(function (k) { return o[k]; }).filter(function (r) { return r.on; }); }
  function known(raw, key, T) { var h = raw.history; if (!h || !h.since) return false; return T >= Math.max(h.since, h.cut && h.cut[key] || 0); }
  function at(raw, T, run) {
    var tr = raw.labs && raw.labs.trends || [], vt = raw.vitals || [], h = raw.history || {}, o = {}, inf = known(raw, "inf", T), ven = known(raw, "vent", T), vn = ven ? before(h.vent, T) : null, on = inf ? drugsAt(raw, T) : [];
    function out(k, score, text, ts, why) { o[k] = { score: score, text: text, ts: ts || null, why: why || null }; }
    var g = newest(vt, "gcs", T, LIMIT.gcs); out("brain", g ? sofa(run, "brain", { gcs: g.v }) : null, g ? "GCS " + g.v : "", g && g.ts, g ? null : "none");
    var ab = null; (h.abg || []).forEach(function (r) { if (r.ts <= T && T - r.ts <= LIMIT.abg && num(r.pao2) != null && (!ab || r.ts >= ab.ts)) ab = r; }); var support = vn ? !!(vn.mode && !/room air|nasal|cannula|face mask|simple mask|venturi|^ra$|none/i.test(vn.mode)) : null;
    var sp = newest(vt, "spo2", T, LIMIT.vitals), f = ab ? frac(ab.fio2) : null, rat = null, oxt = "p", txt = "", ts = null; if (ab && f == null) { var va = ven ? before(h.vent, ab.ts) : null; f = va ? frac(va.fio2) : null; }
    if (ab && f != null) { rat = Math.round(num(ab.pao2) / f); txt = "PaO2/FiO2 " + rat; ts = ab.ts; } else if (!ab && sp && sp.v < 98 && vn && frac(vn.fio2) != null) { rat = Math.round(sp.v / frac(vn.fio2)); oxt = "s"; txt = "SpO2/FiO2 " + rat; ts = sp.ts; }
    var s1 = rat == null ? null : sofa(run, "lungs", { rat: Math.max(20, Math.min(800, rat)), oxt: oxt, adv: true }), s0 = rat == null ? null : sofa(run, "lungs", { rat: Math.max(20, Math.min(800, rat)), oxt: oxt, adv: false }), ls = support == null ? (s0 === s1 ? s0 : null) : support ? s1 : s0;
    out("lungs", ls, txt || (ab ? "PaO2 " + ab.pao2 : sp ? "SpO2 " + sp.v + "%" : ""), ts || (ab ? ab.ts : sp && sp.ts), rat == null ? (ab || sp ? "fio2" : "none") : ls == null ? "support" : null);
    var mp = newest(vt, "map", T, LIMIT.vitals), ne = 0, dop = 0, oth = false, vague = false, names = []; on.forEach(function (r) { var n = r.drug.toLowerCase(), kind = null; PRESS.forEach(function (p) { if (!kind && p[1].test(n)) kind = p[0]; }); if (!kind) return; names.push(r.drug + (r.dose != null ? " " + r.dose + " " + r.unit : "")); var d = basal(r); if (kind === "oth") oth = true; else if (d == null) vague = true; else if (kind === "dop") dop += d; else ne += d; });
    var hs = !inf || vague || (!names.length && !mp) ? null : sofa(run, "heart", { map: mp ? Math.max(20, Math.min(250, mp.v)) : 90, ne: ne, dop: dop, oth: oth }); out("heart", hs, (mp ? "MAP " + mp.v : "") + (names.length ? (mp ? ", " : "") + names.join(", ") : ""), mp && mp.ts, !inf ? "start" : vague ? "unit" : hs == null ? "none" : null);
    [["liver", "bili", "bil", "Bilirubin"], ["kidneys", "creat", "cre", "Creatinine"], ["blood", "plt", "plt", "Platelets"]].forEach(function (q) { var v = newest(tr, q[1], T, LIMIT.labs), i = {}; if (v) i[q[2]] = v.v; out(q[0], v ? sofa(run, q[0], i) : null, v ? q[3] + " " + v.v : "", v && v.ts, v ? null : "none"); }); return o;
  }
  /* starts, stops and dose changes between two times */
  function marks(raw, a, b) { var was = {}, o = []; (raw.history && raw.history.inf || []).forEach(function (r) { var p = was[r.k], kind = r.on && !(p && p.on) ? "start" : !r.on && p && p.on ? "stop" : r.on ? "change" : null; was[r.k] = r; if (kind && r.ts >= a && r.ts <= b) o.push({ ts: r.ts, kind: kind, drug: r.drug, dose: r.dose, unit: r.unit, rate: r.rate, first: r.ts === raw.history.since }); }); return o; }
  function firstTs(raw) { var m = null; [raw.vitals, raw.labs && raw.labs.trends, raw.history && raw.history.abg].forEach(function (a) { (a || []).forEach(function (r) { if (r && r.ts && (m == null || r.ts < m)) m = r.ts; }); }); return m; }
  var API = { track: track, at: at, marks: marks, drugsAt: drugsAt, firstTs: firstTs, known: known, LIMIT: LIMIT, CAP: CAP, ORGANS: ["brain", "lungs", "heart", "liver", "kidneys", "blood"] };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else G.ICU_TIMELINE = API;
})(typeof window !== "undefined" ? window : this);
