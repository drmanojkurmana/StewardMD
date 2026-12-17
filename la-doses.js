/* Generated from kb/specialty-kits/src/data-la-doses.json by scripts/build-specialty-kits.mjs. Do not edit by hand. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SMD_LA_DOSES = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";
  var VERSION = "631dfba603b9";
  var TABLE = {
    "review": {
      "status": "pending_owner_review",
      "compiled": "2026-12-09",
      "referenceStandard": "UK MHRA/emc SmPC product labels (section 4.2), BNF / BJA Education 2020 Table 1, and US FDA DailyMed Citanest Forte label"
    },
    "source": [
      {
        "org": "BJA Education / UK MHRA (emc) SmPC",
        "title": "Taylor A, McLeod G. Basic pharmacology of local anaesthetics. BJA Educ 2020; 20: 34 to 41, corrected Table 1 (corrigendum, BJA Educ 2020; 20: 140), with UK emc Summary of Product Characteristics (section 4.2) and BNF dosing ceilings",
        "year": 2020,
        "url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC7808059/"
      },
      {
        "org": "electronic medicines compendium (emc)",
        "title": "Lidocaine 1% with Adrenaline (Epinephrine) 1:200,000 solution for injection: Summary of Product Characteristics, section 4.2 (max 500 mg)",
        "year": 2026,
        "url": "https://www.medicines.org.uk/emc/product/2397/smpc"
      },
      {
        "org": "electronic medicines compendium (emc)",
        "title": "Bupivacaine and Adrenaline (Epinephrine) Injection BP 0.5% w/v, 1 in 200,000: Summary of Product Characteristics, section 4.2 (max 2 mg/kg in 4 hours, single dose up to 150 mg)",
        "year": 2026,
        "url": "https://www.medicines.org.uk/emc/product/6621/smpc"
      },
      {
        "org": "electronic medicines compendium (emc)",
        "title": "Levobupivacaine 5 mg/ml solution for injection/infusion: Summary of Product Characteristics, section 4.2 (max 150 mg single surgical dose)",
        "year": 2026,
        "url": "https://www.medicines.org.uk/emc/product/13644/smpc"
      },
      {
        "org": "US National Library of Medicine (DailyMed)",
        "title": "Citanest Forte Dental (prilocaine and epinephrine) prescribing information: maximum 8 mg/kg, not more than 600 mg",
        "year": 2026,
        "url": "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=60c8710b-ae55-4fdf-e053-2991aa0adc75"
      },
      {
        "org": "Association of Anaesthetists of Great Britain and Ireland",
        "title": "AAGBI Safety Guideline: Management of Severe Local Anaesthetic Toxicity",
        "year": 2010,
        "url": "https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline_management_severe_local_anaesthetic_toxicity_v2_2010_final.pdf"
      }
    ],
    "verified": "2026-12-09",
    "weightRule": {
      "weightCapKg": null,
      "basis": "lean_body_weight",
      "summary": "Calculate using lean (ideal) body weight in obesity, not actual body weight. Do not truncate dosing weight separately at 70 kg; the maximum dose is the lower of (mg/kg x dosing weight) and the absolute mg ceiling."
    },
    "drugs": [
      {
        "id": "lidocaine",
        "label": "Lidocaine (lignocaine)",
        "plain": {
          "mgPerKg": 3,
          "maxMg": 200,
          "ref": "UK SmPC / BNF and BJA Education 2020 (3 mg/kg, max 200 mg; US FDA Xylocaine label allows 4.5 mg/kg, max 300 mg)"
        },
        "withAdrenaline": {
          "mgPerKg": 7,
          "maxMg": 500,
          "ref": "UK SmPC 2397 / BNF and BJA Education 2020 (7 mg/kg, max 500 mg)"
        },
        "strengths": [
          1,
          2
        ]
      },
      {
        "id": "prilocaine",
        "label": "Prilocaine",
        "plain": {
          "mgPerKg": 6,
          "maxMg": 400,
          "ref": "UK SmPC / BNF and BJA Education 2020 (6 mg/kg, max 400 mg; methaemoglobinaemia risk above 400 mg)"
        },
        "withAdrenaline": {
          "mgPerKg": 8,
          "maxMg": 600,
          "ref": "US FDA product label, Citanest Forte (8 mg/kg, not more than 600 mg) and BJA Education 2020"
        },
        "strengths": [
          1,
          2
        ]
      },
      {
        "id": "bupivacaine",
        "label": "Bupivacaine",
        "plain": {
          "mgPerKg": 2,
          "maxMg": 150,
          "ref": "UK SmPC / BNF and BJA Education 2020 (2 mg/kg in 4 hours, max 150 mg single dose; US FDA Marcaine up to 175 mg)"
        },
        "withAdrenaline": {
          "mgPerKg": 2,
          "maxMg": 150,
          "ref": "UK SmPC 6621 and BJA Education 2020 (2 mg/kg in 4 hours, max 150 mg single dose; US FDA Marcaine with epinephrine up to 225 mg)"
        },
        "strengths": [
          0.25,
          0.5
        ]
      },
      {
        "id": "levobupivacaine",
        "label": "Levobupivacaine",
        "ref": "UK SmPC 13644 and BJA Education 2020 (2 mg/kg, max 150 mg single dose)",
        "plain": {
          "mgPerKg": 2,
          "maxMg": 150
        },
        "withAdrenaline": null,
        "strengths": [
          0.25,
          0.5,
          0.75
        ]
      },
      {
        "id": "ropivacaine",
        "label": "Ropivacaine",
        "plain": {
          "mgPerKg": 3,
          "maxMg": 200,
          "ref": "UK/EU Naropin SmPC section 4.2 (field block and 1% lumbar epidural single dose up to 200 mg) and BJA Education 2020 (3 mg/kg)"
        },
        "withAdrenaline": {
          "mgPerKg": 3,
          "maxMg": 200,
          "ref": "UK/EU Naropin SmPC section 4.2 (up to 200 mg; adrenaline adds little prolongation) and BJA Education 2020 (3 mg/kg)"
        },
        "strengths": [
          0.2,
          0.5,
          0.75
        ]
      }
    ],
    "notes": [
      "Weight rule: use lean (ideal) body weight in obesity, not actual body weight; do not apply a separate 70 kg weight cutoff. The calculated maximum is the lower of (mg/kg x dosing weight) and the product-label single-dose mg cap.",
      "Product labels and formularies differ between jurisdictions: UK/BNF SmPCs set lidocaine plain at 3 mg/kg (max 200 mg) and bupivacaine at 2 mg/kg (max 150 mg single dose, 400 mg/24 hours), whereas US FDA Xylocaine allows lidocaine plain 4.5 mg/kg (max 300 mg) and US FDA Marcaine allows 175 mg plain or 225 mg with epinephrine.",
      "Ropivacaine UK/EU Naropin SmPC single-dose ceiling is 200 mg for field block, minor nerve block, and 1% lumbar epidural surgical analgesia (major brachial plexus block labels allow 225 to 300 mg, surgical lumbar epidural 0.75% up to 250 mg, 770 to 800 mg/24 hours).",
      "These are upper limits, not routine targets; use the lowest dose needed for the block. Toxicity of mixed or sequential local anaesthetics is additive.",
      "Reduce doses in severe hepatic impairment, cardiac failure, frailty, or extremes of age. Prilocaine above 400 mg risks methaemoglobinaemia (treat with methylene blue 1 to 2 mg/kg IV).",
      "Have 20% lipid emulsion ready wherever major blocks are performed (AAGBI 2010): Intralipid 1.5 mL/kg IV over 1 min bolus, then 15 mL/kg/h infusion; give up to 2 repeat boluses and double infusion to 30 mL/kg/h if unstable; maximum cumulative dose 12 mL/kg."
    ]
  };

  function findDrugIn(table, idOrLabel) {
    if (!table || !table.drugs || idOrLabel == null) return null;
    var q = String(idOrLabel).toLowerCase(), i, d;
    for (i = 0; i < table.drugs.length; i++) {
      d = table.drugs[i];
      if (String(d.id || "").toLowerCase() === q || String(d.label || "").toLowerCase() === q) return d;
    }
    return null;
  }

  function round1(x) { return Math.round(x * 10) / 10; }

  function sourceTextFor(table, drug, prep) {
    var src = table && table.source && table.source[0];
    var fallback = src ? (src.org ? src.org + (src.year ? " (" + src.year + ")" : "") : (src.title || "")) : "";
    return (prep && prep.ref) || (drug && drug.ref) || fallback;
  }

  function calcForTable(table, opts) {
    if (!table || !opts) return null;
    var drug = findDrugIn(table, opts.drug || opts.drugId || opts.id || opts.label);
    var wRaw = opts.weightKg != null ? opts.weightKg : opts.weight;
    if (wRaw === "" || wRaw == null) return null;
    var w0 = Number(wRaw);
    if (!drug || !isFinite(w0) || w0 <= 0) return null;
    var wantAdr = opts.withAdrenaline === true || opts.prep === "withAdrenaline" || opts.prep === "adr" || opts.prep === "With adrenaline";
    var withA = !!wantAdr && !!drug.withAdrenaline;
    var p = withA ? drug.withAdrenaline : drug.plain;
    if (!p) return null;
    var rule = table.weightRule || {};
    var capKg = rule.weightCapKg != null ? Number(rule.weightCapKg) : null;
    var w = (capKg != null && capKg > 0 && w0 > capKg) ? capKg : w0;
    var wCapped = capKg != null && capKg > 0 && w0 > capKg;
    var byWt = p.mgPerKg != null ? p.mgPerKg * w : null;
    var rawMg = byWt == null ? p.maxMg : (p.maxMg != null ? Math.min(byWt, p.maxMg) : byWt);
    if (rawMg == null) return null;
    var mg = round1(rawMg);
    var capped = byWt != null && p.maxMg != null && byWt > p.maxMg;
    var pct = null;
    if (opts.strengthPct != null && String(opts.strengthPct).replace(/%/g, "").trim() !== "") {
      var nPct = Number(String(opts.strengthPct).replace(/%/g, "").trim());
      if (isFinite(nPct) && nPct > 0) pct = nPct;
    } else if (opts.mgPerMl != null && opts.mgPerMl !== "") {
      var nConc = Number(opts.mgPerMl);
      if (isFinite(nConc) && nConc > 0) pct = nConc / 10;
    }
    if (pct != null && opts.strictStrength && (drug.strengths || []).indexOf(pct) < 0) pct = null;
    var mgPerMl = opts.mgPerMl != null && isFinite(Number(opts.mgPerMl)) && Number(opts.mgPerMl) > 0
      ? Number(opts.mgPerMl)
      : (pct != null ? pct * 10 : null);
    var ml = mgPerMl ? round1(mg / mgPerMl) : null;
    return {
      drug: drug,
      withA: withA,
      prepKey: withA ? "withAdrenaline" : "plain",
      p: p,
      w: w,
      w0: w0,
      wCapped: wCapped,
      weightCapKg: capKg,
      mg: mg,
      capped: capped,
      pct: pct,
      mgPerMl: mgPerMl,
      ml: ml,
      source: sourceTextFor(table, drug, p)
    };
  }

  return {
    version: VERSION,
    table: TABLE,
    weightRule: TABLE.weightRule,
    drugs: TABLE.drugs,
    findDrug: function (idOrLabel) { return findDrugIn(TABLE, idOrLabel); },
    sourceText: function (drug, prep) { return sourceTextFor(TABLE, drug, prep); },
    calc: function (opts) { return calcForTable(TABLE, opts); },
    calcForTable: calcForTable
  };
});
