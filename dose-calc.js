/* StewardMD - Dose calculator (window.SMD_DOSECALC). Owner request 2026-09-28.
 *
 * "Add patient details or select a patient, pick a drug from our database, see the dose for that
 * patient": weight x the dose per kg from our monograph (levothyroxine 1.6 mcg/kg x 55 kg = 88 mcg),
 * with the adult or child row chosen by age, ceilings applied, ideal/adjusted weight when the
 * monograph says so, CrCl (Cockcroft-Gault) or bedside Schwartz eGFR, the monograph's own renal bands
 * and dialysis note, and its Child-Pugh advice.
 *
 * Data: dose-rules.json.gz, built from worker/data/gold by scripts/build-dose-rules.mjs (only
 * unambiguous numbers are rules; everything else is shown as the monograph wrote it). Loaded lazily.
 * Flag: smd_dose_calc, DEFAULT ON (owner 2026-09-28: the monograph doses are verified). Off per device
 * with smd_dose_calc = "0" or ?dosecalc=0. Patient values stay in memory on this device: never stored, sent or logged.
 *
 * The engine (compute, crcl, ibw, ...) is pure and exported for node tests; the UI is below it.
 */
(function (G) {
  "use strict";

  /* ================================ ENGINE (pure) ================================ */
  var TO_MG = { mcg: 0.001, mg: 1, g: 1000 };

  function num(v) { if (v == null || v === "") return null; var n = Number(String(v).replace(",", ".")); return isFinite(n) ? n : null; }
  function r1(n) { return Math.round(n * 10) / 10; }

  /* Devine ideal body weight; needs sex and height. */
  function ibw(sex, heightCm) {
    var h = num(heightCm); if (!h || (sex !== "M" && sex !== "F")) return null;
    var inches = h / 2.54, v = (sex === "M" ? 50 : 45.5) + 2.3 * (inches - 60);
    return v > 0 ? r1(v) : null;
  }
  function adjbw(tbw, ib) { return (tbw && ib) ? r1(ib + 0.4 * (tbw - ib)) : null; }
  function bsa(w, h) { w = num(w); h = num(h); return (w && h) ? Math.round(Math.sqrt(w * h / 3600) * 100) / 100 : null; }
  function bmi(w, h) { w = num(w); h = num(h); return (w && h) ? r1(w / Math.pow(h / 100, 2)) : null; }

  function ageYears(p) {
    var a = num(p.age); if (a == null) return null;
    if (p.ageUnit === "days") return a / 365.25;
    if (p.ageUnit === "months") return a / 12;
    return a;
  }
  function group(ageY) { if (ageY == null) return "adult"; if (ageY < 28 / 365.25) return "neonate"; if (ageY < 18) return "child"; return "adult"; }

  /* Kidney function. Adults: Cockcroft-Gault (mL/min), weight = actual if under ideal, ideal if
   * normal, adjusted if obese (>120% of ideal). Children: bedside Schwartz eGFR (needs height).
   * A CrCl the doctor typed always wins. Returns { value, how, weightUsed } or null. */
  function renalFn(p, derived) {
    var typed = num(p.crcl);
    if (typed != null && typed >= 0) return { value: Math.round(typed), how: "entered" };
    var scr = num(p.scr), ageY = derived.ageY, w = num(p.weight);
    if (!scr || scr <= 0) return null;
    if (ageY != null && ageY < 18) {
      var h = num(p.height); if (!h) return null;
      return { value: Math.round(0.413 * h / scr), how: "bedside Schwartz eGFR" };
    }
    if (ageY == null || !w || (p.sex !== "M" && p.sex !== "F")) return null;
    var wUse = w, wLab = "actual weight";
    if (derived.ibw) {
      if (w < derived.ibw) { wUse = w; wLab = "actual weight"; }
      else if (w > 1.2 * derived.ibw) { wUse = derived.adjbw; wLab = "adjusted weight"; }
      else { wUse = derived.ibw; wLab = "ideal weight"; }
    }
    var v = ((140 - ageY) * wUse) / (72 * scr) * (p.sex === "F" ? 0.85 : 1);
    return { value: Math.round(v), how: "Cockcroft-Gault, " + wLab + " " + r1(wUse) + " kg" };
  }

  function derive(p) {
    var d = { ageY: ageYears(p), weight: num(p.weight), height: num(p.height) };
    d.group = group(d.ageY);
    d.ibw = ibw(p.sex, d.height);
    d.adjbw = d.weight ? adjbw(d.weight, d.ibw) : null;
    d.bsa = bsa(d.weight, d.height);
    d.bmi = bmi(d.weight, d.height);
    d.obese = !!((d.ibw && d.weight > 1.2 * d.ibw) || (d.bmi && d.bmi >= 30));
    d.renal = renalFn(p, d);
    return d;
  }

  /* Sensible bounds: refuse to calculate on a value that is almost certainly a typo. */
  function check(p) {
    var errs = [], w = num(p.weight), a = num(p.age), h = num(p.height), s = num(p.scr), c = num(p.crcl);
    if (w == null) errs.push("Enter the weight in kg.");
    else if (w < 0.3 || w > 350) errs.push("Weight " + w + " kg is outside 0.3 to 350 kg. Check the number.");
    if (a != null && (a < 0 || (p.ageUnit !== "days" && p.ageUnit !== "months" && a > 120))) errs.push("Check the age.");
    if (h != null && (h < 30 || h > 250)) errs.push("Height " + h + " cm is outside 30 to 250 cm. Check the number.");
    if (s != null && (s <= 0 || s > 25)) errs.push("Creatinine " + s + " mg/dL looks wrong. Enter it in mg/dL.");
    if (c != null && (c < 0 || c > 250)) errs.push("Check the CrCl.");
    return errs;
  }

  /* Rounded to a step a nurse or pharmacist can measure; the exact value is always shown too. */
  function practical(v) {
    if (!(v > 0)) return v;
    var step = v < 1 ? 0.05 : v < 10 ? 0.5 : v < 100 ? 1 : v < 250 ? 5 : v < 1000 ? 25 : 50;
    return Math.round(Math.round(v / step) * step * 100) / 100;
  }
  function tidy(v) { return v >= 100 ? Math.round(v) : v >= 10 ? r1(v) : Math.round(v * 100) / 100; }
  /* 1500 mcg reads better as 1.5 mg; 12000 mg as 12 g. */
  function show(v, u) {
    if (u === "mcg" && v >= 1000) return { v: tidy(v / 1000), u: "mg" };
    if (u === "mg" && v >= 10000) return { v: tidy(v / 1000), u: "g" };
    return { v: tidy(v), u: u };
  }
  function fmtAmt(lo, hi, u) {
    var a = lo != null ? show(lo, u) : null, b = hi != null ? show(hi, u) : null;
    if (a && b) { if (a.u === b.u) return a.v.toLocaleString("en-IN") + "-" + b.v.toLocaleString("en-IN") + " " + a.u; return a.v + " " + a.u + " - " + b.v + " " + b.u; }
    var x = a || b; return (a ? "" : "up to ") + x.v.toLocaleString("en-IN") + " " + x.u;
  }
  function perTxt(tm) { return tm === "day" ? " per day" : tm === "dose" ? " per dose" : tm === "h" ? " per hour" : tm === "min" ? " per minute" : tm === "week" ? " per week" : ""; }

  /* Which weight a per-kg row multiplies by. */
  function weightFor(row, drugBasis, d, notes) {
    var basis = row.b !== "actual" ? row.b : (d.obese && drugBasis) ? drugBasis : "actual";
    if (basis === "ideal") {
      if (d.ibw) { notes.push("Uses ideal body weight " + d.ibw + " kg, as the monograph says."); return Math.min(d.ibw, d.weight); }
      notes.push("The monograph asks for ideal body weight: add height and sex. Using actual weight for now.");
    } else if (basis === "adjusted") {
      if (d.adjbw) { notes.push("Uses adjusted body weight " + d.adjbw + " kg (obese), as the monograph says."); return d.adjbw; }
      notes.push("The monograph asks for adjusted body weight: add height and sex. Using actual weight for now.");
    }
    return d.weight;
  }

  /* Apply the row's ceilings to one computed amount. */
  function applyCaps(row, part, lo, hi, factor) {
    var capped = null, top = hi != null ? hi : lo, notes = [];
    (row.cap || []).forEach(function (c) {
      var capV = c.per === "kg" ? c.v * factor : c.v, cu = c.u, sameTime = (c.tm || null) === (part.tm || null);
      var inPartUnits = null;
      if (cu === part.u) inPartUnits = capV;
      else if (TO_MG[cu] && TO_MG[part.u]) inPartUnits = capV * TO_MG[cu] / TO_MG[part.u];
      if (inPartUnits == null) return;
      if (sameTime && top > inPartUnits) {
        if (capped == null || inPartUnits < capped.v) capped = { v: inPartUnits, src: c.src };
      } else if (!sameTime) {
        var s = show(inPartUnits, part.u);
        notes.push("Maximum " + s.v.toLocaleString("en-IN") + " " + s.u + perTxt(c.tm) + " (" + c.src + ").");
      }
    });
    return { capped: capped, notes: notes };
  }

  function computeRow(row, drug, d) {
    var out = { row: row, lines: [], notes: [], kind: row.k };
    if (row.k === "perkg" || row.k === "perm2") {
      var drugBasis = null;
      (drug.rows || []).forEach(function (r) { if (r.b && r.b !== "actual") drugBasis = drugBasis || r.b; });
      row.p.forEach(function (p) {
        if (p.per !== "kg" && p.per !== "m2") return;
        var f, by;
        if (p.per === "kg") { f = weightFor(row, drugBasis, d, out.notes); by = r1(f) + " kg"; }
        else { if (!d.bsa) { out.notes.push("This dose is per m² of body surface: add height to calculate it."); return; } f = d.bsa; by = d.bsa + " m²"; }
        var lo = p.lo != null ? p.lo * f : null, hi = p.hi != null ? p.hi * f : null;
        var cap = applyCaps(row, p, lo, hi, f);
        cap.notes.forEach(function (n) { if (out.notes.indexOf(n) < 0) out.notes.push(n); });
        var fin = { lo: lo, hi: hi };
        if (cap.capped) { if (hi != null && hi > cap.capped.v) fin.hi = cap.capped.v; if (lo != null && lo > cap.capped.v) fin.lo = cap.capped.v; }
        var top = fin.hi != null ? fin.hi : fin.lo;
        out.lines.push({
          label: p.l || "",
          per: p.tm,
          working: (p.lo != null ? p.lo : "up to ") + (p.hi != null ? (p.lo != null ? "-" : "") + p.hi : "") + " " + p.u + "/" + (p.per === "kg" ? "kg" : "m²") + " × " + by,
          value: fmtAmt(fin.lo, fin.hi, p.u) + perTxt(p.tm),
          raw: { lo: fin.lo, hi: fin.hi, u: p.u, tm: p.tm },
          capped: cap.capped ? "Capped at the monograph maximum (" + cap.capped.src + ")." : "",
          practical: top != null && fin.lo != null && fin.hi == null ? (function () { var s = show(practical(top), p.u); return s.v.toLocaleString("en-IN") + " " + s.u; })() : ""
        });
      });
    }
    return out;
  }

  var NEO_NONE = "No neonatal dose on file. Do not extrapolate.";
  function pickRows(drug, d, strictNeo) {
    var g = d.group, rows = drug.rows || [], notes = [];
    // Neonatal layer (smd_neo + smd_neo_dose): a neonate sees neonatal rows only. No child or adult
    // row is ever shown as a neonatal dose; with none on file the answer is NEO_NONE.
    if (g === "neonate" && strictNeo) {
      var neo = rows.filter(function (r) { return r.pop === "neonate"; });
      return { rows: neo, notes: neo.length ? [] : [NEO_NONE], strictNeo: true };
    }
    var mine = rows.filter(function (r) { return r.pop === g || r.pop === "any"; });
    if (g === "neonate" && !mine.some(function (r) { return r.pop === "neonate"; })) {
      var ch = rows.filter(function (r) { return r.pop === "child"; });
      if (ch.length) { notes.push("No neonatal dose in our monograph; showing the children's rows. Check a neonatal reference."); mine = mine.concat(ch); }
    }
    if (g !== "adult" && !mine.some(function (r) { return r.pop === g || r.pop === "neonate" || r.pop === "child"; })) {
      notes.push("No children's dose in our monograph. The adult rows below are for reference only; do not scale them to a child.");
      mine = rows.filter(function (r) { return r.pop === "adult" || r.pop === "any"; });
    }
    if (!mine.length) mine = rows.slice();
    return { rows: mine, notes: notes };
  }

  function renalFor(drug, p, d) {
    var ren = drug.ren || {}, out = { text: ren.text || "", dialysis: !!p.dialysis };
    if (p.dialysis) { out.advice = ren.dia || ""; out.note = ren.dia ? "" : "Our monograph has no dialysis-specific dose. Read the renal note."; return out; }
    if (!d.renal) { out.needs = true; return out; }
    out.fn = d.renal;
    var v = d.renal.value, bands = (ren.bands || []).slice().sort(function (a, b) { return a.lo - b.lo; });
    if (!bands.length) return out;
    var hit = null;
    for (var i = 0; i < bands.length; i++) { var b = bands[i]; if (v >= b.lo && (b.hi == null || v <= b.hi)) { hit = b; break; } }
    if (!hit) { var top = bands.reduce(function (m, b) { return Math.max(m, b.hi == null ? Infinity : b.hi); }, 0); out.normal = v > top; return out; }
    if (hit.mixed) { out.unclear = true; return out; }
    out.band = hit;
    out.boundary = bands.some(function (b) { return b !== hit && v >= b.lo && (b.hi == null || v <= b.hi); });
    return out;
  }

  function hepaticFor(drug, p) {
    var hep = drug.hep || {}, cp = p.childPugh;
    var out = { text: hep.text || "" };
    if (cp && hep.cp && hep.cp[cp]) out.cls = { k: cp, advice: hep.cp[cp].advice, avoid: !!hep.cp[cp].avoid, none: !!hep.cp[cp].none, factor: hep.cp[cp].factor || null };
    else if (cp) out.noRule = true;
    return out;
  }

  /* The whole answer for one drug and one patient. */
  function compute(drug, p) {
    var errs = check(p);
    if (errs.length) return { errors: errs };
    var d = derive(p), picked = pickRows(drug, d, !!p.neoStrict);
    var res = { drug: drug.n, cls: drug.c, kind: drug.k, derived: d, notes: picked.notes.slice(), rows: [], other: [], strictNeo: !!picked.strictNeo };
    if (d.ageY == null) res.notes.push("Age not entered: showing adult doses.");
    picked.rows.forEach(function (r) {
      if (r.k === "perkg" || r.k === "perm2") res.rows.push(computeRow(r, drug, d));
      else res.other.push({ ctx: r.ctx, rt: r.rt, d: r.d, t: r.t, note: r.note, fixed: r.k === "fixed" });
    });
    res.weightBased = res.rows.some(function (x) { return x.lines.length; });
    res.renal = renalFor(drug, p, d);
    res.hepatic = hepaticFor(drug, p);
    // A renal or liver factor ("half dose", "50%") also shows as an adjusted amount on each line.
    var fac = (res.renal.band && res.renal.band.factor) || (res.hepatic.cls && res.hepatic.cls.factor) || null;
    if (fac) res.rows.forEach(function (row) { row.lines.forEach(function (l) {
      var lo = l.raw.lo != null ? l.raw.lo * fac : null, hi = l.raw.hi != null ? l.raw.hi * fac : null;
      var why = res.renal.band && res.renal.band.factor ? "kidney" : "liver";
      l.adjusted = fmtAmt(lo, hi, l.raw.u) + perTxt(l.raw.tm) + " (" + Math.round(fac * 100) + "% for " + why + " function)";
      // Structured copy for the result-first layout: the adjusted amount is the one to give, so it
      // leads, and its rounding suggestion is made on the adjusted amount (not the full one).
      l.adj = { value: fmtAmt(lo, hi, l.raw.u) + perTxt(l.raw.tm), pct: Math.round(fac * 100), why: why,
        practical: lo != null && hi == null ? (function () { var s = show(practical(lo), l.raw.u); return s.v.toLocaleString("en-IN") + " " + s.u; })() : "" };
    }); });
    res.avoid = !!((res.renal.band && res.renal.band.avoid) || (res.hepatic.cls && res.hepatic.cls.avoid));
    return res;
  }

  var ENGINE = { compute: compute, derive: derive, ibw: ibw, adjbw: adjbw, bsa: bsa, bmi: bmi, practical: practical, check: check, group: group, NEO_NONE: NEO_NONE };
  if (typeof module !== "undefined" && module.exports) { module.exports = ENGINE; return; }

  /* ================================ DATA ================================ */
  var VER = "dr4", URL = "/dose-rules.json.gz?v=" + VER, _data = null, _loading = null;
  function gunzipText(gz) {
    // A server that sends the .gz with Content-Encoding: gzip has already inflated it.
    if (!(gz[0] === 0x1f && gz[1] === 0x8b)) return Promise.resolve(new TextDecoder().decode(gz));
    if (typeof DecompressionStream !== "undefined") {
      try { return new Response(new Response(new Blob([gz])).body.pipeThrough(new DecompressionStream("gzip"))).text(); } catch (e) {}
    }
    if (G.fflate && G.fflate.gunzipSync) return Promise.resolve(new TextDecoder().decode(G.fflate.gunzipSync(gz)));
    return Promise.reject(new Error("no gunzip"));
  }
  function load() {
    if (_data) return Promise.resolve(_data);
    if (_loading) return _loading;
    // Android's asset packaging un-gzips bundled files and drops ".gz" (measured on a Pixel 9,
    // 2026-10-02: /dose-rules.json.gz 404, /dose-rules.json 200 as plain JSON), so the calculator never
    // loaded there. Try the stripped name; gunzipText already passes plain JSON through.
    _loading = fetch(URL).then(function (r) { return r.ok ? r : fetch(URL.replace(/\.gz(\?|$)/, "$1")); })
      .then(function (r) { if (!r.ok) throw new Error("rules " + r.status); return r.arrayBuffer(); })
      .then(function (ab) { return gunzipText(new Uint8Array(ab)); })
      .then(function (t) {
        var j = JSON.parse(t);
        j.byName = {};
        j.drugs.forEach(function (x) { x._q = x.n.toLowerCase(); j.byName[x._q] = x; });
        _data = j; return j;
      })
      .catch(function (e) { _loading = null; throw e; });
    return _loading;
  }
  function findDrug(name) {
    if (!_data || !name) return null;
    var q = String(name).toLowerCase().trim();
    if (_data.byName[q]) return _data.byName[q];
    var base = q.replace(/\s*\(.*\)\s*$/, "").replace(/\s+(sodium|potassium|hydrochloride|hcl|sulfate|sulphate|acetate|citrate|maleate|mesylate|tartrate|succinate|phosphate|bromide|chloride)$/, "");
    for (var i = 0; i < _data.drugs.length; i++) { var n = _data.drugs[i]._q; if (n === base || n.indexOf(base + " ") === 0 || n.indexOf(base + " (") === 0 || n.replace(/\s*\(.*\)\s*$/, "") === base) return _data.drugs[i]; }
    return null;
  }
  /* US/INN and Indian/BAN spellings of the same drug. A doctor who types "amoxicillin" or
     "acetaminophen" must still find the row (audit 2026-12-09: both returned nothing). */
  var ALT_NAMES = [["amoxicillin", "amoxycillin"], ["acetaminophen", "paracetamol"], ["ciclosporin", "cyclosporine"],
    ["cefalexin", "cephalexin"], ["cefazolin", "cephazolin"], ["epinephrine", "adrenaline"], ["norepinephrine", "noradrenaline"],
    ["albuterol", "salbutamol"], ["furosemide", "frusemide"], ["glyburide", "glibenclamide"], ["lidocaine", "lignocaine"],
    ["meperidine", "pethidine"], ["rifampin", "rifampicin"], ["acetylsalicylic acid", "aspirin"], ["levalbuterol", "levosalbutamol"],
    ["sulfamethoxazole", "sulphamethoxazole"], ["sulfasalazine", "sulphasalazine"], ["phenobarbital", "phenobarbitone"],
    ["valproic acid", "sodium valproate"], ["isoproterenol", "isoprenaline"], ["dicyclomine", "dicycloverine"]];
  function altQueries(q) {
    var out = [q];
    ALT_NAMES.forEach(function (p) { for (var k = 0; k < 2; k++) { var a = p[k], b = p[1 - k]; if (q.indexOf(a) === 0 && out.indexOf(b) < 0) out.push(b + q.slice(a.length)); else if (a.indexOf(q) === 0 && q.length >= 4 && out.indexOf(b) < 0) out.push(b); } });
    return out;
  }
  function search(q, limit) {
    if (!_data) return [];
    q = String(q || "").toLowerCase().trim(); if (!q) return [];
    var qs = altQueries(q), starts = [], has = [];
    _data.drugs.forEach(function (x) {
      var best = -1;
      for (var j = 0; j < qs.length; j++) { var i = x._q.indexOf(qs[j]); if (i === 0) { best = 0; break; } if (i > 0) best = 1; }
      if (best === 0) starts.push(x); else if (best === 1) has.push(x);
    });
    return starts.concat(has).slice(0, limit || 30);
  }

  /* ================================ FLAG ================================ */
  var FLAG = "smd_dose_calc";
  function on() {
    try { var m = (location.search.match(/[?&]dosecalc=([^&]+)/) || [])[1]; if (m != null) return m === "1" || m === "on" || m === "true"; } catch (e) {}
    try { return localStorage.getItem(FLAG) !== "0"; } catch (e) { return true; }
  }

  /* Result-first layout (owner picked variant C, 2026-11-27): the dose to give leads, the warnings
   * follow by severity, the patient folds to a row of values. Flag smd_dose_v3, DEFAULT ON; "0" (or
   * ?dosev3=0) brings back the classic layout. Same engine either way. */
  var FLAG3 = "smd_dose_v3";
  function v3() {
    try { var m = (location.search.match(/[?&]dosev3=([^&]+)/) || [])[1]; if (m != null) return m === "1" || m === "on" || m === "true"; } catch (e) {}
    try { return localStorage.getItem(FLAG3) !== "0"; } catch (e) { return true; }
  }

  /* ================================ PATIENTS ================================ */
  /* Patients the doctor already has on this device: the ICU patient open now, the saved ICU roster
   * (which also holds patients brought in from Ward Sync), and the OPD patient open now. Read only. */
  function fromIcuState(st, label) {
    var p = (st && st.patient) || {}, labs = (st && st.labs && st.labs.recent) || {};
    var sc = labs.creat; if (sc && typeof sc === "object") sc = sc.value != null ? sc.value : sc.v;
    return { label: label || p.name || "Unnamed patient", sub: [p.bed ? "Bed " + p.bed : "", p.age != null && p.age !== "" ? p.age + " y" : "", p.sex || "", p.weightKg ? p.weightKg + " kg" : "no weight"].filter(Boolean).join(" · "),
      patient: { weight: p.weightKg || "", age: p.age != null ? p.age : "", ageUnit: "years", sex: p.sex === "M" || p.sex === "F" ? p.sex : "", height: p.heightCm || "", scr: sc != null ? sc : "" } };
  }
  function listPatients() {
    var out = [], seen = {};
    try {
      if (G.ICU && G.ICU.state) { var cur = G.ICU.state(); if (cur && cur.patient && (cur.patient.name || cur.patient.weightKg)) { var c = fromIcuState(cur); c.src = "ICU, open now"; c.id = cur.patient._id || ""; c.kind = "icu_open"; out.push(c); seen[cur.patient._id || c.label] = 1; } }
    } catch (e) {}
    try {
      if (G.ICU && G.ICU.listPatients) G.ICU.listPatients().forEach(function (e) {
        var st = e && e.state; if (!st || !st.patient) return;
        var k = st.patient._id || e.id || e.name; if (seen[k]) return; seen[k] = 1;
        var isWard = !!(e.source === "ward" || e.ward);
        var x = fromIcuState(st, e.name); x.src = isWard ? "Ward Sync" : "Saved patient"; x.id = e.id || st.patient._id || ""; x.kind = isWard ? "ward_sync" : "icu_saved"; out.push(x);
      });
    } catch (e) {}
    try {
      if (G.OPDEMR && G.OPDEMR._state) {
        var o = G.OPDEMR._state(), op = (o && o.patient) || null, v = (o && o.assessVals) || {};
        if (op && (op.name || v.Weight)) out.push({ label: op.name || "OPD patient", src: "OPD, open now", id: op.id || "", kind: "opd_open", sub: [op.age ? op.age + " y" : "", op.sex || op.gender || "", v.Weight ? v.Weight + " kg" : "no weight"].filter(Boolean).join(" · "),
          patient: { weight: v.Weight || "", height: v.Height || "", age: op.age || "", ageUnit: "years", sex: /^m/i.test(op.sex || op.gender || "") ? "M" : /^f/i.test(op.sex || op.gender || "") ? "F" : "", scr: "" } });
      }
    } catch (e) {}
    return out;
  }

  /* ================================ UI ================================ */
  var D = G.document, root = null;
  var S = { p: { weight: "", age: "", ageUnit: "years", sex: "", height: "", scr: "", crcl: "", childPugh: "", dialysis: false }, drug: null, q: "", source: "", col: false, ri: 0 };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  // Privacy mode (privacy-mode.js): wrap a patient name so it can be masked on screen; plain esc() without it.
  function phi(kind, v, html) { var P = G.SMD_PRIVACY_MODE; return P ? P.wrap(kind, v, html) : (html == null ? esc(v) : html); }
  // S.source is a patient name, "<name> (edited)", or the word "prefilled" (not a name).
  function sourceHtml(src) {
    var ed = / \(edited\)$/.test(src), base = ed ? src.slice(0, -9) : src;
    return base === "prefilled" ? esc(src) : phi("name", base) + (ed ? " (edited)" : "");
  }
  function haptic() { try { if (G.SMD_HAPTICS && G.SMD_HAPTICS.light) G.SMD_HAPTICS.light(); } catch (e) {} }

  function css() {
    if (D.getElementById("dcCss")) return;
    var s = D.createElement("style"); s.id = "dcCss";
    s.textContent = [
      "#doseCalc{--dc-bg:#f4f7f6;--dc-panel:#fff;--dc-ink:#12202a;--dc-mut:#5b6b75;--dc-line:#dce4e2;--dc-acc:#0f766e;--dc-acc-soft:#e3f2ef;--dc-warn:#9a5b00;--dc-warn-soft:#fff3dd;--dc-bad:#b42318;--dc-bad-soft:#fdecea;--dc-fill:rgba(118,118,128,.12);--dc-on:#fff;--dc-f:-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif;--dc-mono:ui-monospace,'SF Mono',Menlo,monospace;position:fixed;inset:0;z-index:2147481000;background:var(--dc-bg);color:var(--dc-ink);font:15px/1.45 var(--dc-f);display:flex;flex-direction:column;-webkit-font-smoothing:antialiased}",
      // The rule above sets display:flex, which beats the UA [hidden]{display:none}: without this line a
      // "closed" calculator stayed on screen and swallowed every tap (SMD-MSCQX9).
      "#doseCalc[hidden]{display:none!important}",
      "body.dark #doseCalc,body.v3-dark #doseCalc{--dc-bg:#0d1417;--dc-panel:#151f23;--dc-ink:#e3ecea;--dc-mut:#93a4a8;--dc-line:#26363b;--dc-acc:#37b8a6;--dc-acc-soft:#153430;--dc-warn:#f0b454;--dc-warn-soft:#352812;--dc-bad:#ff7b6e;--dc-bad-soft:#3a1714;--dc-fill:rgba(118,118,128,.26);--dc-on:#4a5a5f}",
      "#doseCalc .dc-top{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:calc(env(safe-area-inset-top,0px) + 6px) 8px 6px;box-shadow:0 1px 0 var(--dc-line);background:var(--dc-panel);position:relative;z-index:1}",
      "#doseCalc .dc-x{justify-self:start;display:inline-flex;align-items:center;gap:3px;border:0;background:none;color:var(--dc-acc);font:400 17px var(--dc-f);padding:0 8px;min-height:44px;cursor:pointer}#doseCalc .dc-x svg{flex:none}",
      "#doseCalc .dc-t{font:600 17px var(--dc-f);text-align:center}",
      "#doseCalc .dc-body{flex:1;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:12px 16px calc(env(safe-area-inset-bottom,0px) + 30px);display:flex;flex-direction:column;gap:20px}",
      "#doseCalc .dc-card{background:var(--dc-panel);border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:10px}#doseCalc#doseCalc .dc-card.dc-form{background:none!important;border:0!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;padding:0;gap:6px;border-radius:0}#doseCalc .dc-form .dc-hrow{padding:0 16px;min-height:44px}#doseCalc #dcDer{padding:2px 16px 0}#doseCalc #dcDer:empty{display:none}",
      "#doseCalc h3{margin:0;font:500 13px var(--dc-f);letter-spacing:.02em;text-transform:uppercase;color:var(--dc-mut)}",
      "#doseCalc .dc-hrow{display:flex;align-items:center;justify-content:space-between;gap:8px}",
      "#doseCalc .dc-pick{border:0;color:var(--dc-acc);background:none;font:400 15px var(--dc-f);padding:0;min-height:44px;cursor:pointer}",
      "#doseCalc .dc-grid{display:flex;flex-direction:column;background:var(--dc-panel);border-radius:12px;overflow:hidden}",
      "#doseCalc .dc-grid>*{position:relative;display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:12px;min-height:48px;padding:0 16px;font:400 16px var(--dc-f);color:var(--dc-ink);white-space:nowrap}",
      "#doseCalc .dc-grid>*+*::before{content:'';position:absolute;left:16px;right:0;top:0;height:1px;background:var(--dc-line);transform:scaleY(.5)}",
      "#doseCalc .dc-grid>label:focus-within{background:var(--dc-acc-soft)}",
      "#doseCalc .dc-grid input:not([type=checkbox]){flex:1;width:auto;min-width:0;text-align:right;background:none;border-radius:0;padding:0;min-height:48px;font-variant-numeric:tabular-nums;caret-color:var(--dc-acc);text-overflow:ellipsis}",
      "#doseCalc .dc-grid input:focus,#doseCalc .dc-grid select:focus{outline:none}",
      "#doseCalc input::placeholder{color:var(--dc-mut);opacity:1}",
      "#doseCalc label{display:flex;flex-direction:column;gap:4px;font:600 12.5px var(--dc-f);color:var(--dc-mut);min-width:0}",
      "#doseCalc input,#doseCalc select{width:100%;box-sizing:border-box;font:400 16px var(--dc-f);color:var(--dc-ink);background:var(--dc-fill);border:0;border-radius:10px;padding:10px 12px;min-height:44px;-webkit-appearance:none;appearance:none}",
      "#doseCalc input:focus,#doseCalc select:focus{outline:none;box-shadow:none}",
      "#doseCalc .dc-req{color:var(--dc-bad)}",
      "#doseCalc .dc-age{display:flex;align-items:center;flex:1;min-width:0;gap:10px}#doseCalc .dc-age input{flex:1;min-width:0}#doseCalc .dc-age select{flex:0 0 78px;width:78px;background:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='9' height='14' fill='none' stroke='%23808b90' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M1 5l3.5-3.5L8 5M1 9l3.5 3.5L8 9'/%3E%3C/svg%3E\") right center no-repeat;color:var(--dc-acc);padding:0 14px 0 0;min-height:44px;border-radius:0;text-align:right;text-align-last:right}",
      "#doseCalc .dc-seg{display:flex;flex:0 0 190px;background:var(--dc-fill);border-radius:9px;padding:2px}#doseCalc .dc-seg button{position:relative;flex:1;min-height:48px;border:0;border-radius:7px;background:none;color:var(--dc-ink);font:500 14px var(--dc-f);cursor:pointer;transition:background-color .16s ease-out,box-shadow .16s ease-out}#doseCalc .dc-seg button::after{content:'';position:absolute;inset:-6px 0}#doseCalc .dc-seg button[aria-pressed=true]{background:var(--dc-on);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.16)}#doseCalc button{touch-action:manipulation;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}#doseCalc button:active{opacity:.65}",
      "#doseCalc .dc-tog input{width:51px;height:31px;min-height:0;padding:0;border-radius:16px;flex:0 0 auto;position:relative;cursor:pointer;background:var(--dc-fill);transition:background-color .2s ease-out}#doseCalc .dc-tog input:checked{background:var(--dc-acc)}#doseCalc .dc-tog input::after{content:'';position:absolute;top:2px;left:2px;width:27px;height:27px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(0,0,0,.22);transition:transform .22s cubic-bezier(.32,.72,0,1)}#doseCalc .dc-tog input:checked::after{transform:translateX(20px)}",
      "#doseCalc .dc-der{font:500 13px var(--dc-f);color:var(--dc-mut)}#doseCalc .dc-der b{color:var(--dc-ink);font-variant-numeric:tabular-nums}",
      "#doseCalc .dc-grid>.dc-full{flex-direction:column;align-items:stretch;gap:9px;padding:12px 16px}#doseCalc .dc-full .dc-seg{flex:none}",
      "#doseCalc .dc-err{font:600 13.5px var(--dc-f);color:var(--dc-bad);background:var(--dc-bad-soft);border-radius:10px;padding:9px 12px}",
      "#doseCalc .dc-hits{display:flex;flex-direction:column}#doseCalc .dc-hit{display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;border:0;border-top:1px solid var(--dc-line);background:none;color:var(--dc-ink);font:600 15px var(--dc-f);padding:11px 2px;min-height:44px;cursor:pointer}#doseCalc .dc-hit:first-child{border-top:0}",
      "#doseCalc .dc-k{flex:0 0 auto;font:600 11px var(--dc-f);color:var(--dc-acc);background:var(--dc-acc-soft);border-radius:999px;padding:3px 8px}#doseCalc .dc-k.f{color:var(--dc-mut);background:var(--dc-bg)}",
      "#doseCalc .dc-drug{display:flex;align-items:baseline;justify-content:space-between;gap:8px}#doseCalc .dc-drug b{font:700 18px var(--dc-f)}#doseCalc .dc-chg{flex:0 0 auto;white-space:nowrap;border:0;background:none;color:var(--dc-acc);font:600 14px var(--dc-f);cursor:pointer;padding:4px}",
      "#doseCalc .dc-cls{font:500 12.5px var(--dc-f);color:var(--dc-mut);margin-top:-6px}",
      "#doseCalc .dc-row{border-top:1px solid var(--dc-line);padding-top:10px;display:flex;flex-direction:column;gap:6px}#doseCalc .dc-row:first-of-type{border-top:0;padding-top:0}",
      "#doseCalc .dc-ctx{font:600 13px var(--dc-f);color:var(--dc-mut)}",
      "#doseCalc .dc-val{font:700 24px/1.2 var(--dc-f);letter-spacing:-.01em;font-variant-numeric:tabular-nums}#doseCalc .dc-lbl{font:700 11px var(--dc-f);letter-spacing:.06em;text-transform:uppercase;color:var(--dc-acc);display:block;margin-bottom:2px}",
      "#doseCalc .dc-work{font:500 13px var(--dc-mono);color:var(--dc-mut)}",
      "#doseCalc .dc-prac{font:600 13.5px var(--dc-f);color:var(--dc-ink)}#doseCalc .dc-prac span{color:var(--dc-mut);font-weight:500}",
      "#doseCalc .dc-adj{font:700 15px var(--dc-f);color:var(--dc-warn)}",
      "#doseCalc .dc-note{font:500 13px var(--dc-f);color:var(--dc-warn);background:var(--dc-warn-soft);border-radius:9px;padding:7px 10px}",
      "#doseCalc .dc-avoid{font:700 14px var(--dc-f);color:var(--dc-bad);background:var(--dc-bad-soft);border-radius:10px;padding:10px 12px}",
      "#doseCalc .dc-src{font:500 12.5px/1.5 var(--dc-mono);color:var(--dc-mut);padding-left:9px}",
      "#doseCalc .dc-fixed{font:600 15px var(--dc-f)}",
      "#doseCalc .dc-pill{align-self:flex-start;font:700 10.5px var(--dc-f);letter-spacing:.05em;text-transform:uppercase;color:var(--dc-mut);background:var(--dc-bg);border-radius:999px;padding:3px 8px}",
      "#doseCalc details summary{font:600 13.5px var(--dc-f);color:var(--dc-acc);cursor:pointer;min-height:36px;display:flex;align-items:center}",
      "#doseCalc .dc-foot{font:500 12px var(--dc-f);color:var(--dc-mut);text-align:center;padding:4px 8px}",
      "#doseCalc .dc-plist{display:flex;flex-direction:column;gap:2px;max-height:50vh;overflow:auto}#doseCalc .dc-pl{text-align:left;border:0;border-top:1px solid var(--dc-line);background:none;color:var(--dc-ink);padding:10px 2px;cursor:pointer;font:600 15px var(--dc-f)}#doseCalc .dc-pl small{display:block;font:500 12.5px var(--dc-f);color:var(--dc-mut)}",
      // ---- Result-first layout (flag smd_dose_v3). Light by default, OLED black under the dark themes.
      "#doseCalc.dc3{--dc-bg:#f2f4f3;--dc-panel:#fff;--dc-line:#e1e7e4;--dc-chip:#eef2f0;--dc-on-acc:#fff;--dc-ok-dot:#7b8784}",
      "body.dark #doseCalc.dc3,body.v3-dark #doseCalc.dc3{--dc-bg:#000;--dc-panel:#0f1513;--dc-line:#1d2724;--dc-ink:#f4f6f5;--dc-mut:#9ba6a2;--dc-acc:#5ee0c0;--dc-acc-soft:#12302a;--dc-chip:#1a2220;--dc-on-acc:#04120e;--dc-warn:#f6c35b;--dc-warn-soft:#17130a;--dc-bad:#ff8a7e;--dc-bad-soft:#1a0f0e;--dc-ok-dot:#7e8985}",
      "#doseCalc.dc3 .dc-body{gap:16px}#doseCalc.dc3 .dc-res{order:-1;display:flex;flex-direction:column;gap:14px}",
      "#doseCalc .dc-dh{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:4px 4px 0}#doseCalc .dc-dn{margin:0;font:700 28px/1.15 var(--dc-f);letter-spacing:-.02em;color:var(--dc-ink)}#doseCalc .dc-dh .dc-cls{margin-top:4px}#doseCalc .dc-dh .dc-chg{min-height:44px;font-size:15px}",
      "#doseCalc .dc-ind{display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;margin:0 -16px;padding:0 16px}#doseCalc .dc-ind::-webkit-scrollbar{display:none}",
      "#doseCalc .dc-ind button{flex:0 0 auto;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-height:44px;padding:0 16px;border:0;border-radius:999px;background:var(--dc-chip);color:var(--dc-ink);font:500 14px var(--dc-f);cursor:pointer;transition:background-color .15s ease-out,color .15s ease-out}#doseCalc .dc-ind button[aria-pressed=true]{background:var(--dc-ink);color:var(--dc-bg);font-weight:600}",
      "#doseCalc .dc-hero{background:var(--dc-panel);border:1px solid var(--dc-line);border-radius:22px;padding:20px 18px;display:flex;flex-direction:column;gap:14px}",
      "#doseCalc .dc-hh{display:flex;align-items:center;justify-content:space-between;gap:10px}#doseCalc .dc-hl{font:600 13px var(--dc-f);color:var(--dc-mut)}",
      "#doseCalc .dc-badge{flex:0 0 auto;font:700 12px var(--dc-f);color:var(--dc-warn);background:var(--dc-warn-soft);border-radius:999px;padding:5px 10px;white-space:nowrap}",
      "#doseCalc .dc-big{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;font-variant-numeric:tabular-nums}#doseCalc .dc-big b{font:700 64px/1 var(--dc-f);letter-spacing:-.035em;color:var(--dc-ink)}#doseCalc .dc-big.l b{font-size:44px}#doseCalc .dc-big span{font:600 22px var(--dc-f);color:var(--dc-mut)}",
      "#doseCalc .dc-why{margin:0;font:400 15px/1.5 var(--dc-f);color:var(--dc-ink);font-variant-numeric:tabular-nums}#doseCalc .dc-why span{color:var(--dc-mut)}",
      "#doseCalc .dc-acts{display:flex;gap:8px}#doseCalc .dc-btn{flex:1;min-height:48px;border:0;border-radius:14px;background:var(--dc-chip);color:var(--dc-ink);font:600 15px var(--dc-f);cursor:pointer;transition:transform .1s ease-out,opacity .1s}#doseCalc .dc-btn:active{transform:scale(.98);opacity:.85}#doseCalc .dc-btn.dc-pri{background:var(--dc-acc);color:var(--dc-on-acc);font-weight:700}",
      "#doseCalc .dc-also{display:flex;flex-direction:column;border-top:1px solid var(--dc-line)}#doseCalc .dc-al1{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:12px 0 0}#doseCalc .dc-al1 small{display:block;font:500 12.5px var(--dc-f);color:var(--dc-mut);margin-top:2px}#doseCalc .dc-al1 b{font:600 15px var(--dc-f);text-align:right;font-variant-numeric:tabular-nums}",
      "#doseCalc .dc-hero details summary,#doseCalc .dc-alerts details summary{min-height:44px}#doseCalc .dc-hero .dc-src,#doseCalc .dc-alerts .dc-src{font:400 13.5px/1.5 var(--dc-f);padding:0}",
      "#doseCalc .dc-sec{margin:4px 4px 0;font:600 13px var(--dc-f);letter-spacing:0;text-transform:none;color:var(--dc-mut)}",
      "#doseCalc .dc-alerts{display:flex;flex-direction:column;gap:1px;background:var(--dc-line);border:1px solid var(--dc-line);border-radius:18px;overflow:hidden}",
      "#doseCalc .dc-ai{display:flex;gap:12px;padding:14px 16px;background:var(--dc-panel)}#doseCalc .dc-ai>i{flex:0 0 8px;height:8px;border-radius:4px;margin-top:7px;background:var(--dc-ok-dot)}#doseCalc .dc-ai>div{display:flex;flex-direction:column;gap:3px;min-width:0}",
      "#doseCalc .dc-ai b{font:600 15px var(--dc-f);color:var(--dc-ink)}#doseCalc .dc-ai p{margin:0;font:400 14px/1.45 var(--dc-f);color:var(--dc-ink);opacity:.86}",
      "#doseCalc .dc-ai.bad{background:var(--dc-bad-soft)}#doseCalc .dc-ai.bad>i{background:var(--dc-bad)}#doseCalc .dc-ai.bad b{color:var(--dc-bad)}",
      "#doseCalc .dc-ai.warn{background:var(--dc-warn-soft)}#doseCalc .dc-ai.warn>i{background:var(--dc-warn)}#doseCalc .dc-ai.warn b{color:var(--dc-warn)}",
      "#doseCalc.dc3 .dc-res>details{background:var(--dc-panel);border:1px solid var(--dc-line);border-radius:16px;padding:2px 16px}#doseCalc.dc3 .dc-res>details>summary{min-height:50px;font-size:15px}#doseCalc.dc3 .dc-res>details .dc-row{padding-bottom:12px}",
      // Patient card: folds to a row of values once a dose is showing; Edit opens the form again.
      "#doseCalc .dc-chips{display:none}#doseCalc .dc-edit{display:none}",
      "#doseCalc.dc3 .dc-edit{display:inline-flex;align-items:center}",
      "#doseCalc#doseCalc.dc3 .dc-card.dc-form.dc-col{background:var(--dc-panel)!important;border:1px solid var(--dc-line)!important;border-radius:20px;padding:2px 0 14px}",
      "#doseCalc.dc3 .dc-form.dc-col .dc-grid{display:none}#doseCalc.dc3 .dc-form.dc-col .dc-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px}#doseCalc.dc3 .dc-form.dc-col #dcDer{border-top:1px solid var(--dc-line);margin-top:8px;padding-top:12px}",
      "#doseCalc .dc-chips span{padding:7px 11px;border-radius:10px;background:var(--dc-chip);font:500 14px var(--dc-f);color:var(--dc-ink);font-variant-numeric:tabular-nums}",
      "#doseCalc .dc-hbtns{display:flex;gap:14px;align-items:center}",
      "@media (prefers-reduced-motion:reduce){#doseCalc .dc-btn,#doseCalc .dc-ind button{transition:none}}",
      "@media(min-width:720px){#doseCalc .dc-body{max-width:720px;margin:0 auto;width:100%}}"
    ].join("\n");
    D.head.appendChild(s);
  }

  function field(k, label, attrs) { return '<label>' + label + '<input id="dc_' + k + '" data-k="' + k + '" inputmode="decimal" autocomplete="off" value="' + esc(S.p[k]) + '"' + (attrs || "") + "></label>"; }
  function derivedHtml() {
    var d = derive(S.p), der = [];
    if (d.ibw) der.push("Ideal weight <b>" + d.ibw + " kg</b>");
    if (d.bsa) der.push("BSA <b>" + d.bsa + " m²</b>");
    if (d.bmi) der.push("BMI <b>" + d.bmi + "</b>" + (d.obese ? " (obese)" : ""));
    if (d.renal) der.push((d.ageY != null && d.ageY < 18 && d.renal.how !== "entered" ? "eGFR" : "CrCl") + " <b>" + d.renal.value + " mL/min</b> <span>(" + esc(d.renal.how) + ")</span>");
    return der.join(" · ");
  }
  /* Result-first layout: the patient folds to a row of values once a dose is showing. Never folded
   * while the values are incomplete (the doctor must see the empty field) or before a drug is chosen. */
  function colNow() { return !!(S.col && S.drug && !check(S.p).length); }
  function editBtn() { return S.drug ? '<button class="dc-pick dc-edit" data-dc="edit" aria-expanded="' + !colNow() + '">' + (colNow() ? "Edit" : "Done") + "</button>" : ""; }
  function chipsHtml() {
    var p = S.p, c = [];
    if (p.weight) c.push(esc(p.weight) + " kg");
    if (p.age) c.push(esc(p.age) + " " + (p.ageUnit === "years" ? "y" : esc(p.ageUnit)));
    if (p.sex) c.push(p.sex === "F" ? "Female" : "Male");
    if (p.height) c.push(esc(p.height) + " cm");
    if (p.scr) c.push("Cr " + esc(p.scr));
    if (p.crcl) c.push("CrCl " + esc(p.crcl));
    c.push(p.childPugh ? "Child-Pugh " + esc(p.childPugh) : "Liver normal");
    c.push(p.dialysis ? "On dialysis" : "No dialysis");
    return c.map(function (x) { return "<span>" + x + "</span>"; }).join("");
  }
  function patientTitle() { return "Patient" + (S.source ? " · " + sourceHtml(S.source) : ""); }
  function patientHtml() {
    var p = S.p;
    return '<section class="dc-card dc-form' + (colNow() ? " dc-col" : "") + '" aria-labelledby="dcPt"><div class="dc-hrow"><h3 id="dcPt">' + patientTitle() + '</h3><span class="dc-hbtns"><button class="dc-pick" data-dc="pick">Select patient</button>' + editBtn() + "</span></div>" +
      '<div class="dc-chips" id="dcChips">' + chipsHtml() + "</div>" +
      '<div class="dc-grid">' +
        field("weight", '<span>Weight (kg) <span class="dc-req">*</span></span>', ' placeholder="e.g. 55"') +
        '<label>Age<span class="dc-age"><input id="dc_age" data-k="age" inputmode="decimal" autocomplete="off" value="' + esc(p.age) + '" placeholder="e.g. 45"><select id="dc_ageUnit" data-k="ageUnit"><option value="years"' + (p.ageUnit === "years" ? " selected" : "") + '>years</option><option value="months"' + (p.ageUnit === "months" ? " selected" : "") + '>months</option><option value="days"' + (p.ageUnit === "days" ? " selected" : "") + '>days</option></select></span></label>' +
        '<div><span>Sex</span><span class="dc-seg" role="group" aria-label="Sex"><button type="button" data-sex="M" aria-pressed="' + (p.sex === "M") + '">Male</button><button type="button" data-sex="F" aria-pressed="' + (p.sex === "F") + '">Female</button></span></div>' +
        field("height", "Height (cm)", ' placeholder="for ideal weight, BSA"') +
        field("scr", "Creatinine (mg/dL)", ' placeholder="for CrCl"') +
        field("crcl", "Or CrCl (mL/min)", ' placeholder="if known"') +
        '<div class="dc-full"><span>Liver (Child-Pugh)</span><span class="dc-seg" role="group" aria-label="Child-Pugh class">' + [["", "Normal"], ["A", "A"], ["B", "B"], ["C", "C"]].map(function (c) { return '<button type="button" data-cp="' + c[0] + '" aria-pressed="' + (p.childPugh === c[0]) + '">' + c[1] + "</button>"; }).join("") + "</span></div>" +
        '<label class="dc-tog">On dialysis<input type="checkbox" id="dc_dialysis" data-k="dialysis"' + (p.dialysis ? " checked" : "") + "></label>" +
      "</div>" + '<div class="dc-der" id="dcDer">' + derivedHtml() + "</div></section>";
  }

  function drugHitsHtml() {
    var hits = S.q ? search(S.q, 30) : [];
    return (!_data ? '<div class="dc-der">Loading our drug database…</div>' : S.q && !hits.length ? '<div class="dc-der">No drug in our database matches "' + esc(S.q) + '".</div>' :
        '<div class="dc-hits">' + hits.map(function (x) { return '<button class="dc-hit" data-drug="' + esc(x.n) + '"><span>' + esc(x.n) + '</span><span class="dc-k' + (x.k === "perkg" || x.k === "perm2" ? "" : " f") + '">' + (x.k === "perkg" ? "per kg" : x.k === "perm2" ? "per m²" : x.k === "fixed" ? "fixed dose" : "see text") + "</span></button>"; }).join("") + "</div>");
  }
  function drugPickerHtml() {
    return '<section class="dc-card" aria-labelledby="dcDr"><h3 id="dcDr">Drug</h3>' +
      '<input id="dc_q" type="search" placeholder="Search a drug, e.g. amikacin" autocomplete="off" autocorrect="off" autocapitalize="off" value="' + esc(S.q) + '" aria-label="Search a drug">' +
      '<div id="dcHits">' + drugHitsHtml() + "</div></section>";
  }

  /* Neonatal layer on for this device (neo-flags.js): a neonate is dosed from the neonatal band table. */
  function neoOn() { try { return !!(G.SMD_NEO_FLAGS && G.SMD_NEO_FLAGS.feature("dose") && G.SMD_NEO_DOSE); } catch (e) { return false; } }
  function neoBlock(x, res) {
    var ND = G.SMD_NEO_DOSE, N = G.SMD_NEO;
    if (!ND.loaded()) { ND.load().then(function () { refresh(); }, function () {}); return { html: '<div class="dc-der">Loading neonatal doses…</div>', has: false }; }
    var band = ND.find(x.n);
    if (!band) {
      // No band: the neonate rows (or "No neonatal dose on file") stand; add what the monograph itself says about newborns.
      var st = ND.statementsFor ? ND.statementsFor(x.n) : [];
      if (!st.length) return { html: "", has: false };
      if (G.SMD_NEO_HUB && G.SMD_NEO_HUB.api.css) G.SMD_NEO_HUB.api.css();
      return { html: '<div class="neo-blk" data-neo-stmt="1">' + ND.stmtHtml(st, !res.rows.length) + "</div>", has: false, after: true };
    }
    // The band table needs the baby record (GA, date of birth); weight comes from here if the record has none.
    var rec = N.get(); if (!rec.weightG && num(S.p.weight)) N.fromPatient({ weight: S.p.weight, sex: S.p.sex });
    var d = N.derived();
    if (G.SMD_NEO_HUB && G.SMD_NEO_HUB.api.css) G.SMD_NEO_HUB.api.css();
    return { has: true, html: '<div class="neo-blk" data-neo-blk="1">' + ND.blockHtml(band, d, { prepare: true }) +
      '<div class="dc-der">Neonatal band table from the baby record: ' + esc(N.summary() || "no baby entered") + '. <button class="dc-chg" data-neo-babyrec="' + esc(band.id) + '">Baby record</button></div></div>' };
  }
  // While the neonatal layer is held back (iOS), a newborn still never gets a child's or adult's dose.
  function neoStrict() { try { return neoOn() || G.SMD_NEO_FLAGS.held(); } catch (e) { return neoOn(); } }
  function withNeo(p) { var o = {}; Object.keys(p).forEach(function (k) { o[k] = p[k]; }); o.neoStrict = true; return o; }
  /* The drug list's own line for this drug (drugs.js), read live so the list and the calculator cannot disagree. Adults only. */
  function wardEntry(x) {
    var L = (G.MEDDRUGS && G.MEDDRUGS._list) || [];
    for (var i = 0; i < L.length; i++) if (findDrug(L[i].generic) === x) return L[i];
    return null;
  }
  function wardLine(x, res) {
    var w = wardEntry(x), age = res.derived && res.derived.ageY; if (!w || (age != null && age < 18)) return "";
    return '<div class="dc-row"><div class="dc-ctx">Usual adult dose</div><div class="dc-fixed">' + esc(w.dose) + '</div><div class="dc-src">' +
      (w.label ? "From the US FDA drug label." : w.checked ? "Ward dose, checked against the US FDA label and guidelines." : "Usual practice dose, not from a US drug label.") + "</div>" +
      (w.more ? '<div class="dc-src">' + esc(w.more) + "</div>" : "") +
      (w.guide ? '<div class="dc-src"><b>Guideline use, not on the label:</b> ' + esc(w.guide) + "</div>" : "") + "</div>";
  }
  function footText(x) { return "Calculated from the StewardMD monograph" + (x.lb ? ", which cites the US FDA drug label" : "") + ". Decision support: verify before prescribing."; }
  function resultHtml() {
    var x = S.drug, strict = neoStrict(), res = compute(x, strict ? withNeo(S.p) : S.p), h = '<section class="dc-card" aria-live="polite"><div class="dc-drug"><b>' + esc(x.n) + '</b><button class="dc-chg" data-dc="change">Change drug</button></div><div class="dc-cls">' + esc(x.c) + "</div>";
    if (res.errors) return h + res.errors.map(function (e) { return '<div class="dc-err">' + esc(e) + "</div>"; }).join("") + "</section>";
    var nb = null;
    if (res.strictNeo && neoOn()) {
      nb = neoBlock(x, res);
      if (nb.has) return h + nb.html + '<div class="dc-foot">Neonate: the neonatal band table replaces the monograph rows. Decision support: verify before prescribing.</div></section>';
      if (nb.html && !nb.after) h += nb.html;
    }
    if (res.avoid) h += '<div class="dc-avoid">Avoid or do not use at this ' + (res.renal.band && res.renal.band.avoid ? "kidney function" : "liver class") + ": read the note below.</div>";
    res.notes.forEach(function (n) { h += '<div class="dc-note">' + esc(n) + "</div>"; });
    if (nb && nb.after) h += nb.html;   // the monograph's newborn statements, under "No neonatal dose on file"
    if (!res.weightBased) h += '<span class="dc-pill">Not weight-based</span>';
    res.rows.forEach(function (row) {
      h += '<div class="dc-row"><div class="dc-ctx">' + esc(row.row.ctx || "Dose") + (row.row.rt ? " · " + esc(row.row.rt) : "") + "</div>";
      row.lines.forEach(function (l) {
        h += '<div><span class="dc-lbl">' + esc(l.label || "Dose") + '</span><div class="dc-val">' + esc(l.value) + '</div><div class="dc-work">' + esc(l.working) + "</div>" +
          (l.practical ? '<div class="dc-prac">Suggested: about ' + esc(l.practical) + " <span>(round to an available strength)</span></div>" : "") +
          (l.adjusted ? '<div class="dc-adj">Adjusted: ' + esc(l.adjusted) + "</div>" : "") +
          (l.capped ? '<div class="dc-note">' + esc(l.capped) + "</div>" : "") + "</div>";
      });
      row.notes.forEach(function (n) { h += '<div class="dc-note">' + esc(n) + "</div>"; });
      h += '<div class="dc-src">' + esc([row.row.d, row.row.t, row.row.note].filter(Boolean).join(" · ")) + "</div></div>";
    });
    // Kidney and liver sit right under the calculated dose (they change it); the monograph's other
    // doses follow, collapsed when a weight-based dose was calculated.
    var other = "";
    if (res.other.length) {
      var inner = res.other.map(function (o) { return '<div class="dc-row"><div class="dc-ctx">' + esc(o.ctx || "Dose") + (o.rt ? " · " + esc(o.rt) : "") + '</div><div class="dc-fixed">' + esc(o.d) + "</div>" + (o.t || o.note ? '<div class="dc-src">' + esc([o.t, o.note].filter(Boolean).join(" · ")) + "</div>" : "") + "</div>"; }).join("");
      other = "<details" + (res.weightBased ? "" : " open") + "><summary>" + (res.weightBased ? "Other doses for this drug" : "Doses in our monograph") + " (" + res.other.length + ")</summary>" + inner + "</details>";
    }
    // Kidney. The app's clinician-verified renal table (antibiotics, renal-dose.js / reasoning.js)
    // wins over the monograph band where it has the drug; its draft table is labelled as draft.
    var R = res.renal, V = !R.dialysis && R.fn ? verifiedRenal(x.n, R.fn.value) : null;
    h += '<div class="dc-row"><div class="dc-ctx">Kidney</div>';
    if (V) h += '<div class="dc-fixed">' + (V.noChange ? "No kidney adjustment at " + esc(R.fn.value) + " mL/min" : esc(R.fn.value) + " mL/min: " + esc(V.dose)) + "</div>" + (V.note ? '<div class="dc-der">' + esc(V.note) + "</div>" : "") +
      '<div class="dc-der">From the StewardMD ' + (V.draft ? "draft renal table (verify locally)" : "verified renal table") + ".</div>";
    if (V) { /* shown above */ }
    else if (R.dialysis) h += R.advice ? '<div class="dc-fixed">' + esc(R.advice) + "</div>" : '<div class="dc-note">' + esc(R.note) + "</div>";
    else if (R.needs) h += '<div class="dc-der">Add creatinine (with age and sex) or a CrCl to check kidney dosing.</div>';
    else if (R.band) h += '<div class="dc-fixed">' + (R.fn.how === "entered" ? "CrCl " : "") + esc(R.fn.value) + " mL/min: " + esc(R.band.advice) + "</div>" + (R.boundary ? '<div class="dc-note">This value sits on the edge of two bands in the monograph; the lower-function band is shown. Check the note.</div>' : "");
    else if (R.normal) h += '<div class="dc-der">' + esc(R.fn.value) + " mL/min is above every adjustment band: no kidney adjustment in our monograph.</div>";
    else if (R.unclear) h += '<div class="dc-note">Our monograph gives several kidney bands in one sentence; read it below and choose.</div>';
    if (R.text && !R.dialysis) h += "<details><summary>Monograph kidney note</summary><div class=\"dc-src\">" + esc(R.text) + "</div></details>";
    h += "</div>";
    // Liver
    var H = res.hepatic;
    if (H.cls || H.text) {
      h += '<div class="dc-row"><div class="dc-ctx">Liver</div>';
      if (H.cls) h += '<div class="dc-fixed">Child-Pugh ' + esc(H.cls.k) + ": " + esc(H.cls.advice) + "</div>";
      else if (H.noRule) h += '<div class="dc-der">No Child-Pugh ' + esc(S.p.childPugh) + " guidance in our monograph; read the note.</div>";
      if (H.text) h += "<details" + (H.noRule ? " open" : "") + "><summary>Monograph liver note</summary><div class=\"dc-src\">" + esc(H.text) + "</div></details>";
      h += "</div>";
    }
    return h + wardLine(x, res) + other + '<div class="dc-foot">' + footText(x) + "</div></section>";
  }

  /* ---------------- Result-first layout (flag smd_dose_v3) ----------------
   * Leads with the dose to GIVE: the kidney/liver-adjusted amount when the monograph has a factor
   * (the classic layout led with the full dose and put the adjusted one underneath). Neonates, input
   * errors and drugs with no weight-based row keep the classic card: they have no single number. */
  function cap1(t) { t = String(t || ""); return t.charAt(0).toUpperCase() + t.slice(1); }
  function splitAmt(v) { var m = /^((?:up to )?[\d.,]+(?:-[\d.,]+)?)\s+(.+)$/.exec(v || ""); return m ? { n: m[1], u: m[2] } : { n: v || "", u: "" }; }
  function alertHtml(a) {
    return '<div class="dc-ai' + (a.tone ? " " + a.tone : "") + '"><i aria-hidden="true"></i><div>' + (a.title ? "<b>" + a.title + "</b>" : "") + (a.body ? "<p>" + a.body + "</p>" : "") + (a.more || "") + "</div></div>";
  }
  function alerts3(x, res, row) {
    var out = [];
    if (res.avoid) out.push({ tone: "bad", title: "Avoid at this " + (res.renal.band && res.renal.band.avoid ? "kidney function" : "liver class"), body: "Read the monograph note below." });
    var notes = res.notes.concat(row.notes);
    row.lines.forEach(function (l) { if (l.capped) notes.push(l.capped); });
    notes.forEach(function (n) {
      var m = /^Maximum (.+?) \((.+)\)\.$/.exec(n);
      out.push(m ? { tone: "warn", title: "Maximum " + esc(m[1]), body: esc(m[2]) + "." } : { tone: "warn", title: "", body: esc(n) });
    });
    // Kidney: same order of truth as the classic card (verified renal table, then the monograph band).
    var R = res.renal, V = !R.dialysis && R.fn ? verifiedRenal(x.n, R.fn.value) : null, k = { tone: "", title: "Kidney", body: "" };
    var fnTxt = R.fn ? (R.fn.how === "entered" ? "CrCl " : (res.derived.ageY != null && res.derived.ageY < 18 ? "eGFR " : "CrCl ")) + esc(R.fn.value) + " mL/min" : "";
    if (V) { k.tone = V.noChange ? "" : "bad"; k.title = "Kidney: " + fnTxt; k.body = (V.noChange ? "No kidney adjustment." : esc(V.dose)) + (V.note ? " " + esc(V.note) : "") + " From the StewardMD " + (V.draft ? "draft renal table (verify locally)." : "verified renal table."); }
    else if (R.dialysis) { k.tone = "warn"; k.title = "On dialysis"; k.body = esc(R.advice || R.note); }
    else if (R.needs) { k.tone = "warn"; k.title = "Kidney not checked"; k.body = "Add creatinine (with age and sex) or a CrCl to check kidney dosing."; }
    else if (R.band) { k.tone = R.band.factor || R.band.avoid ? "bad" : "warn"; k.title = "Kidney: " + fnTxt; k.body = esc(R.band.advice) + (R.boundary ? " This value sits on the edge of two bands; the lower-function band is shown." : ""); }
    else if (R.normal) { k.title = "Kidney: " + fnTxt; k.body = "Above every adjustment band: no kidney adjustment in our monograph."; }
    else if (R.unclear) { k.tone = "warn"; k.title = "Kidney: " + fnTxt; k.body = "Our monograph gives several kidney bands in one sentence; read it and choose."; }
    else if (R.fn) { k.title = "Kidney: " + fnTxt; k.body = "No kidney bands in our monograph."; }
    if (R.text && !R.dialysis) k.more = '<details><summary>Monograph kidney note</summary><div class="dc-src">' + esc(R.text) + "</div></details>";
    out.push(k);
    var H = res.hepatic;
    if (H.cls || H.text) {
      var h = { tone: "", title: "Liver", body: "" };
      if (H.cls) { h.tone = H.cls.avoid ? "bad" : H.cls.factor ? "warn" : H.cls.none ? "" : "warn"; h.title = "Liver: Child-Pugh " + esc(H.cls.k); h.body = esc(H.cls.advice); }
      else if (H.noRule) { h.tone = "warn"; h.title = "Liver: Child-Pugh " + esc(S.p.childPugh); h.body = "No Child-Pugh guidance in our monograph; read the note."; }
      else h.body = "Normal function selected.";
      if (H.text) h.more = "<details" + (H.noRule ? " open" : "") + '><summary>Monograph liver note</summary><div class="dc-src">' + esc(H.text) + "</div></details>";
      out.push(h);
    }
    var rank = { bad: 0, warn: 1, "": 2 };
    return out.map(function (a, i) { a.i = i; return a; }).sort(function (a, b) { return rank[a.tone] - rank[b.tone] || a.i - b.i; });
  }
  function resultHtml3() {
    var x = S.drug, res = compute(x, neoStrict() ? withNeo(S.p) : S.p);
    if (res.errors || res.strictNeo || !res.weightBased) return resultHtml();
    var rows = res.rows.filter(function (r) { return r.lines.length; });
    var ri = Math.max(0, Math.min(S.ri, rows.length - 1)), row = rows[ri], l0 = row.lines[0], A = l0.adj;
    var amt = splitAmt(A ? A.value : l0.value), prac = A ? A.practical : l0.practical;
    var h = '<section class="dc-res" aria-live="polite"><div class="dc-dh"><div><h2 class="dc-dn">' + esc(x.n) + '</h2><div class="dc-cls">' + esc(x.c) + '</div></div><button class="dc-chg" data-dc="change">Change</button></div>';
    if (rows.length > 1) h += '<div class="dc-ind" role="group" aria-label="Indication">' + rows.map(function (r, i) { return '<button type="button" data-ri="' + i + '" aria-pressed="' + (i === ri) + '">' + esc(r.row.ctx || "Dose " + (i + 1)) + "</button>"; }).join("") + "</div>";
    else if (row.row.ctx) h += '<div class="dc-sec">' + esc(row.row.ctx) + "</div>";
    h += '<div class="dc-hero"><div class="dc-hh"><span class="dc-hl">' + esc([cap1(l0.label) || "Dose", row.row.rt].filter(Boolean).join(" · ")) + "</span>" +
      (A ? '<span class="dc-badge">' + (A.why === "kidney" ? "Kidney " : "Liver ") + (A.pct < 100 ? "−" + (100 - A.pct) + "%" : A.pct + "%") + "</span>" : "") + "</div>" +
      '<div class="dc-big' + (amt.n.length > 6 ? " l" : "") + '"><b>' + esc(amt.n) + "</b><span>" + esc(amt.u) + "</span></div>" +
      '<p class="dc-why">' + esc(l0.working) + " = " + esc(l0.value) + (A ? ", " + A.pct + "% for " + A.why + " function" : "") + "." +
      (prac ? ' <span>Round to about ' + esc(prac) + " (an available strength).</span>" : "") + "</p>" +
      '<div class="dc-acts"><button type="button" class="dc-btn dc-pri" data-dc="copy">Copy dose</button></div>';
    if (row.lines.length > 1) h += '<div class="dc-also">' + row.lines.slice(1).map(function (l) {
      return '<div class="dc-al1"><span>' + esc(cap1(l.label) || "Dose") + "<small>" + esc(l.working) + (l.adj ? ", " + l.adj.pct + "% for " + l.adj.why : "") + "</small></span><b>" + esc(l.adj ? l.adj.value : l.value) + "</b></div>";
    }).join("") + "</div>";
    var src = [row.row.d, row.row.t, row.row.note].filter(Boolean).join(" · ");
    if (src) h += '<details><summary>Monograph text</summary><div class="dc-src">' + esc(src) + "</div></details>";
    h += "</div>";
    h += '<h3 class="dc-sec">Check before prescribing</h3><div class="dc-alerts">' + alerts3(x, res, row).map(alertHtml).join("") + "</div>";
    if (res.other.length) h += "<details><summary>Other doses for this drug (" + res.other.length + ")</summary>" + res.other.map(function (o) { return '<div class="dc-row"><div class="dc-ctx">' + esc(o.ctx || "Dose") + (o.rt ? " · " + esc(o.rt) : "") + '</div><div class="dc-fixed">' + esc(o.d) + "</div>" + (o.t || o.note ? '<div class="dc-src">' + esc([o.t, o.note].filter(Boolean).join(" · ")) + "</div>" : "") + "</div>"; }).join("") + "</details>";
    S._copy = x.n + ": " + (A ? A.value : l0.value) + (row.row.rt ? ", " + row.row.rt : "") + (row.row.ctx ? " (" + row.row.ctx + ")" : "") + (A ? ". " + A.pct + "% of " + l0.value + " for " + A.why + " function" : "") + ". " + l0.working + ". StewardMD dose calculator: verify before prescribing.";
    return h + wardLine(x, res) + '<div class="dc-foot">' + footText(x) + "</div></section>";
  }
  // Keep the chosen indication chip in view (the strip scrolls sideways; long names run off screen).
  function showChip() { var c = root && root.querySelector(".dc-ind [aria-pressed=true]"); if (c) { var st = c.parentNode; st.scrollLeft = Math.max(0, c.offsetLeft - 16); } }
  function resHtml() { return root && root.classList.contains("dc3") ? resultHtml3() : resultHtml(); }
  function copyDose(btn) {
    var t = S._copy || "", done = function () { try { if (G.SMD_HAPTICS && G.SMD_HAPTICS.success) G.SMD_HAPTICS.success(); } catch (e0) {} btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy dose"; }, 1500); };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(done, function () { fallback(); }); return; } } catch (e) {}
    fallback();
    function fallback() { try { var a = D.createElement("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0"; D.body.appendChild(a); a.select(); D.execCommand("copy"); a.remove(); done(); } catch (e) {} }
  }

  function wireNeo(body) {
    var blk = body.querySelector("[data-neo-blk]");
    if (blk && G.SMD_NEO_DOSE) { var bd = G.SMD_NEO_DOSE.find(S.drug.n); if (bd) G.SMD_NEO_DOSE.wireGuards(blk, bd, G.SMD_NEO.derived()); }
  }
  function render() {
    if (!root) return;
    var body = root.querySelector(".dc-body");
    body.innerHTML = patientHtml() + (S.drug ? resHtml() : drugPickerHtml());
    wireNeo(body);
    showChip();
  }
  // While the user types, only the output changes. The inputs must stay the same DOM nodes:
  // rebuilding a focused input makes iOS drop the keyboard after every character.
  function refresh() {
    if (!root) return;
    var body = root.querySelector(".dc-body"), card = body.querySelector('[aria-labelledby="dcPt"]');
    if (!card) { render(); return; }
    card.querySelector("#dcPt").innerHTML = patientTitle();
    card.querySelector("#dcDer").innerHTML = derivedHtml();
    card.querySelector("#dcChips").innerHTML = chipsHtml();
    card.classList.toggle("dc-col", colNow());
    if (S.drug) { var side = card.nextElementSibling; if (side) side.outerHTML = resHtml(); wireNeo(body); showChip(); }
    else { var hits = body.querySelector("#dcHits"); if (hits) hits.innerHTML = drugHitsHtml(); }
  }
  function syncSegs() {
    root.querySelectorAll("[data-sex]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.sex === S.p.sex)); });
    root.querySelectorAll("[data-cp]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.cp === S.p.childPugh)); });
  }

  function verifiedRenal(name, crcl) {
    try {
      var RD = G.SMD_RENAL_DOSE, SF = G.SMD_SAFETY; if (!RD || !SF || !SF.renalDoseFor) return null;
      var a = RD.isAntibiotic(name.replace(/\s*\(.*$/, "")); if (!a) return null;
      return SF.renalDoseFor(a.slug, a.label, crcl);
    } catch (e) { return null; }
  }

  function openPatientPicker() {
    var list = listPatients(), body = root.querySelector(".dc-body");
    var h = '<section class="dc-card"><div class="dc-hrow"><h3>Select patient</h3><button class="dc-chg" data-dc="back">Back</button></div>';
    if (!list.length) h += '<div class="dc-der">No patients on this device yet. Patients open or saved in ICU, brought in from Ward Sync, or open in OPD appear here. Enter the details by hand for now.</div>';
    else h += '<div class="dc-plist">' + list.map(function (x, i) { return '<button class="dc-pl" data-pi="' + i + '">' + phi("name", x.label) + "<small>" + esc([x.src, x.sub].filter(Boolean).join(" · ")) + "</small></button>"; }).join("") + "</div>";
    body.innerHTML = h + "</section>";
    body._list = list;
  }

  function onClick(e) {
    var t = e.target;
    if (t.closest("[data-dc=close]")) { close(); return; }
    var sx = t.closest("[data-sex]"); if (sx) { S.p.sex = S.p.sex === sx.dataset.sex ? "" : sx.dataset.sex; haptic(); syncSegs(); refresh(); return; }
    var cp = t.closest("[data-cp]"); if (cp) { S.p.childPugh = cp.dataset.cp; haptic(); syncSegs(); refresh(); return; }
    if (t.closest("[data-dc=pick]")) { openPatientPicker(); return; }
    var rb = t.closest("[data-ri]"); if (rb) { S.ri = +rb.dataset.ri; haptic(); refresh(); return; }
    var cb = t.closest("[data-dc=copy]"); if (cb) { copyDose(cb); return; }
    if (t.closest("[data-dc=edit]")) {
      S.col = !colNow(); haptic(); render();
      var bd = root.querySelector(".dc-body");
      if (S.col) { if (bd) bd.scrollTop = 0; }
      else { var w = D.getElementById("dc_weight"), card = root.querySelector(".dc-form"); if (card && card.scrollIntoView) card.scrollIntoView({ block: "start" }); if (w) w.focus({ preventScroll: true }); }
      return;
    }
    if (t.closest("[data-dc=back]")) { render(); return; }
    var pi = t.closest("[data-pi]");
    if (pi) { var x = root.querySelector(".dc-body")._list[+pi.dataset.pi]; if (x) { Object.keys(x.patient).forEach(function (k) { S.p[k] = x.patient[k] == null ? "" : String(x.patient[k]); }); S.source = x.label; } S.col = !!S.drug && !check(S.p).length; haptic(); render(); return; }
    var dr = t.closest("[data-drug]"); if (dr) { S.drug = findDrug(dr.dataset.drug); S.ri = 0; S.col = !check(S.p).length; haptic(); render(); var b = root.querySelector(".dc-body"); if (b) b.scrollTop = 0; return; }
    var br = t.closest("[data-neo-babyrec]"); if (br && G.SMD_NEO_HUB) { var id = br.getAttribute("data-neo-babyrec"); close(); G.SMD_NEO_HUB.open("dose", { drug: id }); return; }
    if (t.closest("[data-dc=change]")) { S.drug = null; S.ri = 0; S.col = false; render(); setTimeout(function () { var q = D.getElementById("dc_q"); if (q) q.focus(); }, 50); return; }
  }
  function onInput(e) {
    var t = e.target, k = t.getAttribute && t.getAttribute("data-k");
    if (t.id === "dc_q") { if (S.q !== t.value) { S.q = t.value; refresh(); } return; }
    if (!k) return;
    var val = t.type === "checkbox" ? t.checked : t.value;
    if (S.p[k] === val) return;   // "change" repeats "input" on blur; a rebuild then would eat a tap on the result
    S.p[k] = val;
    if (k !== "ageUnit") S.source = S.source ? S.source + " (edited)" : "";
    if (/ \(edited\) \(edited\)$/.test(S.source)) S.source = S.source.replace(/ \(edited\)$/, "");
    refresh();
  }

  function open(opts) {
    opts = opts || {};
    css();
    if (!root) {
      root = D.createElement("div"); root.id = "doseCalc"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "Dose calculator");
      root.innerHTML = '<div class="dc-top"><button class="dc-x" data-dc="close" aria-label="Close dose calculator"><svg width="11" height="19" viewBox="0 0 11 19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2 2 9.5 9 17"/></svg>Close</button><div class="dc-t">Dose calculator</div></div><div class="dc-body"></div>';
      root.addEventListener("click", onClick);
      root.addEventListener("input", onInput);
      root.addEventListener("change", onInput);
      D.body.appendChild(root);
    }
    root.hidden = false;
    root.classList.toggle("dc3", v3());
    D.body.classList.add("smd-dosecalc-open");
    if (opts.patient) { Object.keys(S.p).forEach(function (k) { if (opts.patient[k] != null) S.p[k] = typeof S.p[k] === "boolean" ? !!opts.patient[k] : String(opts.patient[k]); }); S.source = opts.source || "prefilled"; }
    render();
    load().then(function () {
      if (opts.drug) { var f = findDrug(opts.drug); S.drug = f || null; S.ri = 0; S.col = !!(f && opts.patient) && !check(S.p).length; if (!f) S.q = String(opts.drug).replace(/\s*\(.*$/, ""); }
      render();
      if (!S.drug && !opts.patient) { var w = D.getElementById("dc_weight"); if (w && !S.p.weight) w.focus(); }
    }).catch(function () {
      var b = root.querySelector(".dc-body"); if (b) { b.querySelectorAll(".dc-skel,.dc-skeleton").forEach(function (n) { n.remove(); }); b.insertAdjacentHTML("beforeend", '<div class="dc-err">Could not load the drug database. Check your connection, close and try again.</div>'); }
    });
  }
  function close() {
    if (root) root.hidden = true;
    D.body.classList.remove("smd-dosecalc-open");
    // Patient values are not kept once the calculator closes (no PHI lingers in memory).
    S.p = { weight: "", age: "", ageUnit: "years", sex: "", height: "", scr: "", crcl: "", childPugh: "", dialysis: false }; S.drug = null; S.q = ""; S.source = ""; S.col = false; S.ri = 0; S._copy = "";
  }

  /* Drug page button (api.js renderDetail). Shown only when the flag is on; a drug with no monograph
   * in our rules still opens the calculator with the name in the search box. */
  function buttonHTML(composition) {
    if (!on() || !composition) return "";
    if (!D.getElementById("dcBtnCss")) { var s = D.createElement("style"); s.id = "dcBtnCss"; s.textContent = ".db-dose-btn{display:inline-flex;align-items:center;gap:6px;margin-top:8px;margin-left:6px;border:1.5px solid #0f766e;color:#0f766e;background:transparent;border-radius:999px;font:600 13px -apple-system,system-ui,sans-serif;padding:6px 12px;min-height:48px;cursor:pointer}body.dark .db-dose-btn,body.v3-dark .db-dose-btn{border-color:#37b8a6;color:#37b8a6}"; D.head.appendChild(s); }
    return '<button type="button" class="db-dose-btn" data-dosecalc-drug="' + esc(composition) + '"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 12h1M14 12h1M9 16h1M14 16h1"/></svg><span>Dose for a patient</span></button>';
  }
  D.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("[data-dosecalc-drug]") : null;
    if (!b) return;
    e.preventDefault();
    open({ drug: b.getAttribute("data-dosecalc-drug"), source: "" });
  }, false);
  D.addEventListener("keydown", function (e) { if (e.key === "Escape" && root && !root.hidden) { e.stopPropagation(); close(); } }, true);

  G.SMD_DOSECALC = { open: open, close: close, on: on, buttonHTML: buttonHTML, load: load, find: function (n) { return findDrug(n); }, has: function (n) { return !!findDrug(n); }, listPatients: listPatients, engine: ENGINE, FLAG: FLAG, FLAG3: FLAG3, v3: v3 };
})(typeof window !== "undefined" ? window : globalThis);
