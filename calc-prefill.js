/* calc-prefill.js — map parsed clinical values onto a MEDCALC calculator's inputs (Edge Wave 0).
 * ---------------------------------------------------------------------------
 * Input:  a calculator definition (MEDCALC.get(id)) and the result of SMD_CPARAMS.parse(text).
 * Output: { prefill:{inputId:value}, used:[...], notStated:[...], skipped:[...] }
 *
 * Safety rules (vault/plans/Edge-Master-Plan.md section 2):
 *   - Only `usable` values (assertion present, time current, unambiguous) are mapped.
 *   - A value is mapped only when the input's unit is the same quantity in a known unit; a
 *     conversion is applied only for a documented factor. Unknown or different unit: skipped.
 *   - Checkbox (threshold) inputs are filled only for calculators in CHECK_RULES, from explicit
 *     values. A checkbox with no evidence is NOT filled and is listed in notStated, so the card can
 *     say "not stated" instead of letting an unchecked box read as "no" (rule S6).
 *   - The calculator still does the arithmetic (rule S3). This module never computes a score.
 * window.SMD_CALC_PREFILL + module.exports. ES5.
 */
(function (root) {
  "use strict";

  function normUnit(u) { return String(u || "").toLowerCase().replace(/\s+/g, "").replace("μ", "µ").replace("mol/l", "mol/l"); }

  // field -> list of { unit (normalised input unit), factor } the value can be converted to.
  // factor multiplies the canonical parser value (see clinical-params.js FIELDS units).
  var UNIT_MAP = {
    scr_mg_dl:      [{ u: "mg/dl", f: 1 }, { u: "µmol/l", f: 88.4 }, { u: "umol/l", f: 88.4 }, { u: "mmol/l", f: 0.0884 }],
    sodium:         [{ u: "meq/l", f: 1 }, { u: "mmol/l", f: 1 }],
    potassium:      [{ u: "meq/l", f: 1 }, { u: "mmol/l", f: 1 }],
    chloride:       [{ u: "meq/l", f: 1 }, { u: "mmol/l", f: 1 }],
    bicarbonate:    [{ u: "meq/l", f: 1 }, { u: "mmol/l", f: 1 }],
    albumin_g_dl:   [{ u: "g/dl", f: 1 }, { u: "g/l", f: 10 }],
    glucose_mg_dl:  [{ u: "mg/dl", f: 1 }, { u: "mmol/l", f: 1 / 18 }],
    bun_mg_dl:      [{ u: "mg/dl", f: 1 }],
    urea_mmol_l:    [{ u: "mmol/l", f: 1 }],
    calcium_mg_dl:  [{ u: "mg/dl", f: 1 }],
    bilirubin_mg_dl:[{ u: "mg/dl", f: 1 }, { u: "µmol/l", f: 17.1 }, { u: "umol/l", f: 17.1 }],
    inr:            [{ u: "", f: 1 }],
    hb_g_dl:        [{ u: "g/dl", f: 1 }],
    age_years:      [{ u: "yrs", f: 1 }, { u: "years", f: 1 }, { u: "y", f: 1 }, { u: "", f: 1 }],
    weight_kg:      [{ u: "kg", f: 1 }],
    height_cm:      [{ u: "cm", f: 1 }],
    hr:             [{ u: "bpm", f: 1 }, { u: "/min", f: 1 }, { u: "", f: 1 }],
    rr:             [{ u: "/min", f: 1 }, { u: "", f: 1 }],
    sbp:            [{ u: "mmhg", f: 1 }],
    dbp:            [{ u: "mmhg", f: 1 }],
    spo2:           [{ u: "%", f: 1 }],
    temp_c:         [{ u: "°c", f: 1 }],
    gcs:            [{ u: "", f: 1 }]
  };
  // input id (lowercase) or lab hint -> parser field. Ids are matched exactly, never by substring.
  var BY_LAB = { creat: "scr_mg_dl", na: "sodium", k: "potassium", cl: "chloride", hco3: "bicarbonate", alb: "albumin_g_dl",
    glu: "glucose_mg_dl", bun: "bun_mg_dl", ca: "calcium_mg_dl", bili: "bilirubin_mg_dl", inr: "inr", hb: "hb_g_dl" };
  var BY_ID = { age: "age_years", wt: "weight_kg", weight: "weight_kg", ht: "height_cm", height: "height_cm",
    hr: "hr", pulse: "hr", rr: "rr", sbp: "sbp", dbp: "dbp", spo2: "spo2", temp: "temp_c", gcs: "gcs",
    scr: "scr_mg_dl", creat: "scr_mg_dl", cr: "scr_mg_dl", na: "sodium", k: "potassium", cl: "chloride",
    hco3: "bicarbonate", alb: "albumin_g_dl", glu: "glucose_mg_dl", bun: "bun_mg_dl", urea: "urea_mmol_l",
    ca: "calcium_mg_dl", bili: "bilirubin_mg_dl", inr: "inr", hb: "hb_g_dl" };

  // Threshold checkboxes, per calculator. Each rule returns true/false from explicit values, or
  // undefined when the evidence needed is missing (then the box is left alone and listed).
  var CHECK_RULES = {
    curb65: {
      conf: function (v) { return v.confusion; },
      urea: function (v) { return v.urea_mmol_l != null ? v.urea_mmol_l > 7 : (v.bun_mg_dl != null ? v.bun_mg_dl > 19 : undefined); },
      rr:   function (v) { return v.rr != null ? v.rr >= 30 : undefined; },
      bp:   function (v) { return (v.sbp != null && v.dbp != null) ? (v.sbp < 90 || v.dbp <= 60) : undefined; },
      age:  function (v) { return v.age_years != null ? v.age_years >= 65 : undefined; }
    },
    qsofa: {
      rr:  function (v) { return v.rr != null ? v.rr >= 22 : undefined; },
      ams: function (v) { return v.confusion != null ? v.confusion : (v.gcs != null ? v.gcs < 15 : undefined); },
      sbp: function (v) { return v.sbp != null ? v.sbp <= 100 : undefined; }
    }
  };

  function round(v) {
    if (Math.abs(v) >= 100) return Math.round(v);
    return Math.round(v * 100) / 100;
  }

  // Many calculators keep the unit in the label: "Serum sodium (mEq/L)", "pH", "PaCO2 (mmHg)".
  function unitOf(inp) {
    if (inp.unit) return inp.unit;
    var m = /\(([^)]*)\)\s*$/.exec(String(inp.label || ""));
    // "(3–15)" is a range, not a unit.
    return m && !/^\d/.test(m[1].trim()) ? m[1].split(";")[0].trim() : "";
  }
  var ALSO = { paco2: ["pco2"], pao2: ["po2"] };
  /* A number input the shared parser has no field for ("qt 400", "ph 7.2"): taken only when the input's own name
   * stands right before the number, the value is current and present, and any unit typed is the input's unit. */
  function byName(inp, text) {
    var P = root && root.SMD_CPARAMS; if (!text || !P || !P.contextAt) return null;
    var names = [String(inp.id), String(inp.label || "").replace(/\s*\(.*$/, "")].concat(ALSO[String(inp.id).toLowerCase()] || [])
      .map(function (n) { return n.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").trim(); }).filter(function (n) { return n.length >= 2; });
    for (var i = 0; i < names.length; i++) {
      var re = new RegExp("(^|[^a-z0-9])(" + names[i] + "\\s*(?:is|of|=|:)?\\s*(\\d+(?:\\.\\d+)?)(?![\\d/.-]*\\d)\\s*([a-zµμ%][a-z0-9µμ/%]*)?)", "gi"), m = re.exec(text);
      if (!m && normUnit(unitOf(inp)) === "%") {
        // "30% TBSA": a percentage typed before the input's name.
        re = new RegExp("(^|[^a-z0-9.])((\\d+(?:\\.\\d+)?)\\s*%\\s*(?:of\\s+)?(?:" + names[i] + "))(?![a-z])", "gi"); m = re.exec(text);
        if (m) { if (re.exec(text)) return null; var c0 = P.contextAt(text, m.index + m[1].length);
          if (c0.assertion !== "present" || c0.time_context !== "current") return null;
          return { value: parseFloat(m[3]), source_text: m[2].trim() }; }
      }
      if (!m) continue;
      if (re.exec(text)) return null;   // given twice: ambiguous, leave it to the doctor
      var w = normUnit(m[4]), isUnit = /^(?:[a-zµ]*mol|m?eq|[mkµnpu]?c?g|ng|[kmcd]?l|[cm]m|mmhg|kpa|ms|msec|sec|s|%)(?:\/.*)?$/.test(w);
      if (isUnit && w !== normUnit(unitOf(inp)).replace("msec", "ms")) return null;
      var c = P.contextAt(text, m.index + m[1].length);
      if (c.assertion !== "present" || c.time_context !== "current") return null;
      return { value: parseFloat(m[3]), source_text: isUnit ? m[2].trim() : m[2].slice(0, m[2].length - (m[4] || "").length).trim() };
    }
    return null;
  }


  /* Words in the question that name a checkbox or an option. A box is ticked only when every key word
   * of its label is typed and not negated ("no cough" unticks it); an option is picked only when it is
   * the single match. Anything else stays "not stated" (rule S6). */
  var SOFT = /^(?:clinical|history|active|prior|weeks?|the|and|with|for|from|of|is|in|to|on|or|a|an|any|recent|known|count|score|level|response|diagnosis|reflex|irritability|tone|muscle)$/;
  var SYN = { aspirin: "antip", clopidogrel: "antip", ticagrelor: "antip", prasugrel: "antip", ibuprofen: "nsaid", diclofenac: "nsaid", naproxen: "nsaid", rif: "rlq", rlq: "rlq", migratory: "migra", haemoptysis: "hemop", hemoptysis: "hemop", vomiting: "vomit", nausea: "nause", melaena: "melen", melena: "melen" };
  function stem(w) { w = w.toLowerCase(); return SYN[w] || (w.length > 5 ? w.slice(0, 5) : w); }
  function wordsOf(t) { var r = [], re = /[a-z0-9]+/gi, m; while ((m = re.exec(t))) r.push({ w: m[0], s: stem(m[0]), at: m.index, seg: (t.slice(0, m.index).match(/[,;:\n]|\.\s/g) || []).length }); return r; }
  function keysOf(label) {
    var clean = String(label).replace(/\([^)]*\)/g, " ").replace(/[<>≥≤]\s*[\d.]+\s*\S*/g, " ");
    return wordsOf(clean).filter(function (x) { return !SOFT.test(x.w.toLowerCase()) && !/^\d/.test(x.w) && (x.w.length >= 4 || /^[A-Z]{2,4}$/.test(x.w)); }).map(function (x) { return x.s; });
  }
  // Every key found in the text (each text word used once); returns the earliest position or -1.
  // All keys must come from one comma-separated phrase ("RIF tenderness, rebound" is two findings).
  function findKeys(keys, tw, used) {
    if (!keys.length) return -1;
    var segs = {}; tw.forEach(function (x) { segs[x.seg] = 1; });
    for (var sg in segs) {
      var first = Infinity, mine = [], ok = true;
      for (var i = 0; i < keys.length && ok; i++) {
        var hit = -1; for (var j = 0; j < tw.length; j++) if (String(tw[j].seg) === sg && !used[j] && mine.indexOf(j) < 0 && tw[j].s === keys[i]) { hit = j; break; }
        if (hit < 0) ok = false; else { mine.push(hit); first = Math.min(first, tw[hit].at); }
      }
      if (ok) { mine.forEach(function (j) { used[j] = 1; }); return first; }
    }
    return -1;
  }
  var THRESH = [[/\b(?:heart rate|pulse|hr)\b/i, "hr"], [/\b(?:fever|temp\w*)\b/i, "temp_c"], [/\b(?:resp\w*|rr)\b/i, "rr"], [/\b(?:spo|sao|sats?\b|saturation)/i, "spo2"], [/\bage\b/i, "age_years"], [/\b(?:systolic|sbp)\b/i, "sbp"]];
  function threshold(label, plain) {
    var m = /([<>≥≤])\s*(\d+(?:\.\d+)?)/.exec(label); if (!m) return undefined;
    for (var i = 0; i < THRESH.length; i++) if (THRESH[i][0].test(label)) {
      var v = plain[THRESH[i][1]]; if (v == null) return undefined; var n = parseFloat(m[2]);
      return m[1] === ">" ? v > n : m[1] === "<" ? v < n : m[1] === "≥" ? v >= n : v <= n;
    }
    return undefined;
  }
  function rangeHit(t, v) {
    t = String(t).replace(/\([^)]*\)/g, "").replace(/−/g, "-"); var m;
    if ((m = /^\s*(?:<|under|below)\s*(\d+(?:\.\d+)?)/.exec(t))) return v < +m[1];
    if ((m = /^\s*(?:≤)\s*(\d+(?:\.\d+)?)/.exec(t))) return v <= +m[1];
    if ((m = /^\s*(?:>|over|above)\s*(\d+(?:\.\d+)?)/.exec(t))) return v > +m[1];
    if ((m = /^\s*(?:≥)\s*(\d+(?:\.\d+)?)/.exec(t))) return v >= +m[1];
    if ((m = /^\s*(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)/.exec(t))) return v >= +m[1] && v <= +m[2];
    return null;
  }
  // true = stated, false = denied right before ("no haemoptysis", "denies cough"), undefined = hedged or family history.
  function statedAt(text, pos) {
    var seg = text.slice(0, pos).split(/[,;.\n]/).pop().toLowerCase();
    if (/\b(?:no|not|denies|denied|without|nil|negative for|absent)\b(?:\s+\w+){0,2}\s*$/.test(seg)) return false;
    if (/\b(?:family history|fh|maybe|possible|suspected|\?|rule out|r\/o)\b/.test(seg)) return undefined;
    var P = root && root.SMD_CPARAMS, c = P && P.contextAt ? P.contextAt(text, pos) : null;
    if (c && (c.assertion === "hypothetical" || c.assertion === "family")) return undefined;
    return true;
  }
  var GENERIC = /^(?:mild|moderate|severe|none|normal|absent|present|medium|slow|good|abnormal|no)$/i;
  // Select inputs whose options need a band or a bedside phrase the generic word match cannot read.
  // Each returns the option value, or undefined to leave the input to the doctor.
  function band(x, cuts, vals) { for (var i = 0; i < cuts.length; i++) if (x < cuts[i]) return vals[i]; return vals[cuts.length]; }
  function said(low, re) { var m = re.exec(low); return !!m && !/\b(?:no|not|without|nil|absent)\s+(?:\w+\s+)?$/.test(low.slice(Math.max(0, m.index - 20), m.index)); }
  var SELECT_RULES = {
    gbs: {
      // Original score bands are in urea mmol/L; BUN mg/dL bands as the options print them.
      bun: function (v) {
        if (v.urea_mmol_l != null) return band(v.urea_mmol_l, [6.5, 8, 10, 25], ["0", "2", "3", "4", "6"]);
        if (v.bun_mg_dl != null) return band(v.bun_mg_dl, [18.2, 22.4, 28, 70.01], ["0", "2", "3", "4", "6"]);
      },
      hb: function (v) {
        var h = v.hb_g_dl; if (h == null) return;
        if (h < 10) return "6";
        if (v.sex === "male") return band(h, [12, 13], ["3", "1", "0"]);
        if (v.sex === "female") return h < 12 ? "1" : "0";
        if (h >= 13) return "0";
      }
    },
    abcd2: {
      dur: function (v, low) {
        var m = /(\d+(?:\.\d+)?)\s*(min(?:ute)?s?|hours?|hrs?|h)\b/.exec(low); if (!m) return;
        var mins = parseFloat(m[1]) * (/^h/.test(m[2]) ? 60 : 1);
        return band(mins, [10, 60], ["0", "1", "2"]);
      }
    },
    steroid_conv: {
      // The drug being converted FROM: the one after "of"/"from", else the one typed right before the dose.
      drug: function (v, low) {
        var D = { hydrocortisone: "20", cortisone: "25", prednisolone: "5", prednisone: "5p", methylprednisolone: "4", triamcinolone: "4t", dexamethasone: "0.75", betamethasone: "0.6" };
        var names = "methylprednisolone|hydrocortisone|prednisolone|prednisone|triamcinolone|dexamethasone|betamethasone|cortisone";
        var m = new RegExp("\\b(?:of|from)\\s+(" + names + ")\\b").exec(low) || new RegExp("\\b(" + names + ")\\s*(?:iv |po |oral )?\\d+(?:\\.\\d+)?\\s*mg").exec(low);
        if (m) return D[m[1]];
      }
    },
    bishop: {
      dil: function (v, low) {
        if (/\b(?:os |cervix )?closed\b/.test(low)) return "0";
        var d = num(/(\d+(?:\.\d+)?)\s*cm\b/, low); if (d != null) return band(d, [1, 3, 5], ["0", "1", "2", "3"]);
      },
      eff: function (v, low) { var e = num(/(\d+)\s*%/, low); if (e != null) return band(e, [40, 60, 80], ["0", "1", "2", "3"]); },
      sta: function (v, low) {
        var m = /\bstation\s*(?:of\s*)?([+\-\u2212]?)\s*(\d)/.exec(low); if (!m) return;
        var s = (m[1] && m[1] !== "+" ? -1 : 1) * parseInt(m[2], 10);
        return s <= -3 ? "0" : s === -2 ? "1" : s <= 0 ? "2" : "3";
      }
    },
    apgar: {
      col: function (v, low) {
        if (said(low, /\b(?:acrocyanosis|peripheral cyanosis|blue (?:hands|extremities|limbs|peripheries)|body pink)\b/)) return "1";
        if (said(low, /\b(?:central cyanosis|pale|pallor|blue all over|cyanosed|cyanotic)\b/)) return "0";
        if (said(low, /\b(?:pink all over|completely pink|fully pink|pink)\b/)) return "2";
      },
      gri: function (v, low) {
        if (said(low, /\b(?:sneez\w*|cough\w*|pulls? away|cr(?:y|ies) on stimulation|vigorous cry on stimulation)\b/)) return "2";
        if (said(low, /\bgrimac\w*\b/)) return "1";
        if (/\bno (?:response|reflex|grimace)\b/.test(low)) return "0";
      },
      res: function (v, low) {
        if (/\b(?:apnoe?ic|apnea|apnoea|not breathing|no breathing|no respirat\w*|absent respirat\w*)\b/.test(low)) return "0";
        if (said(low, /\b(?:weak cry|slow|irregular|gasping|feeble cry)\b/)) return "1";
        if (said(low, /\b(?:good cry|strong cry|lusty cry|crying well|loud cry|good respiratory effort)\b/)) return "2";
      }
    }
  };

  // Number inputs read from their own phrasing. When a calculator has a rule for an input, only the rule fills it:
  // "Pack years: 20 cigarettes a day" must never fill Years from the title (phone run 2026-12-23).
  function num(re, low) { var m = re.exec(low); return m ? parseFloat(m[1]) : undefined; }
  function fio2(v, low) {
    if (/\broom air\b|\bon ra\b/.test(low)) return 21;
    var x = num(/\bfio2\s*(?:of|is|=|:)?\s*(\d*\.?\d+)/, low);
    return x == null ? undefined : x <= 1 ? Math.round(x * 100) : x;   // 0.5 means 50%
  }
  var NUM_RULES = {
    pack_years: {
      cpd: function (v, low) {
        var c = num(/(\d+(?:\.\d+)?)\s*(?:cigarettes?|cigs?|bidis?|beedis?|sticks?)\s*(?:a|per|\/|each)\s*day/, low);
        if (c != null) return c;
        var p = num(/(\d+(?:\.\d+)?)\s*packs?\s*(?:a|per|\/|each)\s*day/, low);
        return p == null ? undefined : p * 20;
      },
      years: function (v, low) {
        var y = num(/\b(?:for|x|since|over)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/, low);
        return y != null ? y : num(/(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\s*(?:of smoking|smoked|smoking)/, low);
      }
    },
    parkland: {
      tbsa: function (v, low) {
        var t = num(/(\d+(?:\.\d+)?)\s*%\s*(?:tbsa|bsa|burns?|body surface|total body)/, low);
        return t != null ? t : num(/\b(?:tbsa|burns?)\s*(?:of|=|:)?\s*(\d+(?:\.\d+)?)\s*%/, low);
      }
    },
    steroid_conv: { dose: function (v, low) { return num(/(\d+(?:\.\d+)?)\s*mg\b/, low); } },
    pf_ratio: { fio2: fio2 },
    aa_gradient: { fio2: fio2 }
  };

  function build(calc, parsed) {
    var out = { prefill: {}, used: [], notStated: [], skipped: [] };
    if (!calc || !calc.inputs || !parsed || !parsed.usable) return out;
    var u = parsed.usable, plain = {};
    for (var k in u) if (Object.prototype.hasOwnProperty.call(u, k)) plain[k] = u[k].value;
    var rules = CHECK_RULES[calc.id] || null;
    var P0 = root && root.SMD_CPARAMS, text = parsed.text || "", low = text.toLowerCase(), tw = wordsOf(text), used = {}, pickUsed = null;

    // Checkbox words: full matches first, most specific label first, then a partial pass (main noun + half the keys).
    var wordHits = {};
    if (P0 && text) {
      var cks = calc.inputs.filter(function (i) { return i.type === "check" && !(rules && rules[i.id]) && threshold(i.label || "", plain) === undefined; })
        // "Congestive heart failure / LV dysfunction": each part is its own name ("heart failure", "prior stroke").
        .reduce(function (acc, i) { var lab = String(i.label || i.id), parts = lab.indexOf(" / ") > 0 ? lab.split(" / ") : [lab];
          parts.forEach(function (pt) { acc.push({ inp: i, keys: keysOf(pt) }); }); return acc; }, []).sort(function (a, b) { return b.keys.length - a.keys.length; });
      [false, true].forEach(function (partial) {
        cks.forEach(function (c) {
          if (wordHits[c.inp.id] !== undefined || !c.keys.length) return;
          var ks = c.keys, pos = -1;
          if (!partial) pos = findKeys(ks, tw, used);
          else {
            var need = Math.ceil(ks.length / 2), last = ks[ks.length - 1], segs = {};
            tw.forEach(function (x) { segs[x.seg] = 1; });
            for (var sg in segs) {
              var inSeg = tw.filter(function (x, j) { return String(x.seg) === sg && !used[j]; }).map(function (x) { return x.s; });
              var got = ks.filter(function (k) { return inSeg.indexOf(k) >= 0; });
              if (got.length >= need && (got.indexOf(last) >= 0 || got.indexOf(ks[0]) >= 0)) { pos = findKeys(got, tw, used); if (pos >= 0) break; }
            }
          }
          if (pos < 0) return;
          var r = statedAt(text, pos);
          if (r !== undefined && /^(?:absence of|no)\s/i.test(c.inp.label || "")) r = !r;
          if (r !== undefined) wordHits[c.inp.id] = r;
        });
      });
    }
    calc.inputs.forEach(function (inp) {
      var label = String(inp.label || inp.id).replace(/\s*\(.*$/, "");
      // checkbox thresholds
      if (inp.type === "check") {
        var rule = rules && rules[inp.id];
        var res = rule ? rule(plain) : undefined;
        if (res === undefined) res = threshold(inp.label || "", plain);
        if (res === undefined && wordHits[inp.id] !== undefined) res = wordHits[inp.id];
        if (res === undefined) { out.notStated.push(label); return; }
        out.prefill[inp.id] = !!res;
        out.used.push({ inputId: inp.id, label: label, field: "rule:" + calc.id + "." + inp.id, value: !!res, source_text: sourcesFor(calc.id, inp.id, u) });
        return;
      }
      // sex select
      if (inp.type === "select" && (inp.demo === "sex" || inp.id === "sex")) {
        if (!u.sex) { out.notStated.push(label); return; }
        var want = u.sex.value, opt = null;
        (inp.opts || []).forEach(function (o) {
          var t = String(o.t || o.v || "").toLowerCase(), v = String(o.v || "").toLowerCase();
          if (want === "female" && (t === "female" || v === "f" || v === "female")) opt = o;
          if (want === "male" && (t === "male" || v === "m" || v === "male")) opt = o;
        });
        if (!opt) { out.skipped.push({ inputId: inp.id, reason: "no matching option" }); return; }
        out.prefill[inp.id] = opt.v;
        out.used.push({ inputId: inp.id, label: label, field: "sex", value: opt.t || opt.v, source_text: u.sex.source_text });
        return;
      }
      var srule = SELECT_RULES[calc.id] && SELECT_RULES[calc.id][inp.id];
      if (srule && inp.opts) {
        var sv = srule(plain, low), so = sv == null ? null : inp.opts.filter(function (o) { return String(o.v) === sv; })[0];
        if (so) {
          out.prefill[inp.id] = so.v;
          out.used.push({ inputId: inp.id, label: label, field: "rule:" + calc.id + "." + inp.id, value: so.t, source_text: "" });
          return;
        }
      }
      if (inp.type === "select" && inp.opts && inp.opts.length) {
        var pick = null, many = false, f0 = (inp.lab && BY_LAB[inp.lab]) || BY_ID[String(inp.id).toLowerCase()];
        if (f0 && u[f0]) inp.opts.forEach(function (o) { if (rangeHit(o.t, u[f0].value) === true) { if (pick) many = true; pick = o; } });
        if (!pick && P0 && text) {
          var head = (keysOf(label)[0]) || "";
          inp.opts.forEach(function (o) {
            var t = String(o.t).replace(/\([^)]*\)/g, " ").split(/[\/:]/)[0].trim(); if (!t || /\d/.test(t)) return;
            var ks = keysOf(t); if (!ks.length) ks = wordsOf(t).map(function (x) { return x.s; });
            if (ks.length === 1 && GENERIC.test(t)) {
              if (/^(none|absent|no response)$/i.test(t)) {
                var lw = wordsOf(label).map(function (x) { return x.w.toLowerCase().slice(0, 4); }).filter(function (w) { return w.length >= 3; });
                if (lw.length && new RegExp("\\bno\\s+(?:" + lw.join("|") + ")").test(low)) { if (pick) many = true; pick = o; }
                return;
              }
              ks = ks.concat(head ? [head] : []); if (!head) return;
            }
            var probe = {}; for (var q in used) probe[q] = used[q];
            var at = findKeys(ks, tw, probe);
            if (at >= 0 && statedAt(text, at) === true) { if (pick) many = true; pick = o; pickUsed = probe; }
          });
        }
        if (!pick && !many && P0 && text) {
          // "obeys" for "Obeys commands": the option's distinctive first word, if exactly one option has it.
          inp.opts.forEach(function (o) {
            var t = String(o.t).replace(/\([^)]*\)/g, " ").split(/[\/:]/)[0].trim(), w0 = wordsOf(t)[0];
            if (!w0 || w0.w.length < 5 || GENERIC.test(w0.w) || /\d/.test(t)) return;
            var probe = {}; for (var q in used) probe[q] = used[q];
            var at = findKeys([w0.s], tw, probe);
            if (at >= 0 && statedAt(text, at) === true) { if (pick) many = true; pick = o; pickUsed = probe; }
          });
        }
        if (pick && !many) {
          if (pickUsed) { used = pickUsed; pickUsed = null; }
          out.prefill[inp.id] = pick.v;
          out.used.push({ inputId: inp.id, label: label, field: "words", value: pick.t, source_text: "" });
        } else out.notStated.push(label);
        return;
      }
      if (inp.type !== "number") { out.notStated.push(label); return; }
      var nrule = NUM_RULES[calc.id] && NUM_RULES[calc.id][inp.id];
      if (nrule) {
        var nv = nrule(plain, low);
        if (nv == null || !isFinite(nv)) { out.notStated.push(label); return; }
        out.prefill[inp.id] = nv;
        out.used.push({ inputId: inp.id, label: label, field: "rule:" + calc.id + "." + inp.id, value: nv, unit: unitOf(inp), source_text: "" });
        return;
      }
      var field = (inp.lab && BY_LAB[inp.lab]) || (inp.demo === "age" ? "age_years" : null) || BY_ID[String(inp.id).toLowerCase()];
      var optional = /optional/i.test(inp.label || "");
      if (!field) {
        var own = byName(inp, parsed.text);
        if (own) { out.prefill[inp.id] = own.value; out.used.push({ inputId: inp.id, label: label, field: "label", value: own.value, unit: unitOf(inp), source_text: own.source_text }); }
        else if (!optional) out.notStated.push(label);
        return;
      }
      if (!u[field]) { if (!optional) out.notStated.push(label); return; }
      var conv = null, iu = normUnit(unitOf(inp));
      (UNIT_MAP[field] || []).forEach(function (c) { if (c.u === iu) conv = c; });
      if (!conv) { out.skipped.push({ inputId: inp.id, reason: "unit '" + (inp.unit || "") + "' not mapped for " + field }); return; }
      var val = round(u[field].value * conv.f);
      out.prefill[inp.id] = val;
      out.used.push({ inputId: inp.id, label: label, field: field, value: val, unit: unitOf(inp),
        source_text: u[field].source_text, converted: conv.f !== 1 });
    });
    return out;
  }

  function sourcesFor(calcId, inputId, u) {
    var map = { conf: ["confusion"], ams: ["confusion", "gcs"], urea: ["urea_mmol_l", "bun_mg_dl"], rr: ["rr"],
      bp: ["sbp"], sbp: ["sbp"], age: ["age_years"] };
    var fs = map[inputId] || [];
    for (var i = 0; i < fs.length; i++) if (u[fs[i]]) return u[fs[i]].source_text;
    return "";
  }

  // Convenience: parse + build in one call. Returns null when nothing usable maps.
  function forText(calcId, text, opts) {
    var M = root && root.MEDCALC, P = (root && root.SMD_CPARAMS) || tryReq("./clinical-params.js");
    var calc = (opts && opts.calc) || (M && M.get ? M.get(calcId) : null);
    if (!calc || !P) return null;
    var r = build(calc, P.parse(text, opts));
    return r.used.length ? r : null;
  }
  function tryReq(p) { try { return typeof require !== "undefined" ? require(p) : null; } catch (e) { return null; } }

  var API = { build: build, forText: forText, CHECK_RULES: CHECK_RULES, SELECT_RULES: SELECT_RULES, NUM_RULES: NUM_RULES, _version: "1.0" };
  if (root) root.SMD_CALC_PREFILL = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : null);
