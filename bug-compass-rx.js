/* StewardMD BugCompass Rx - antibiotic prescription (doses, cost, ICU/WardSynQ link)
 * Loaded after bug-compass-ui.js. Controlled by flag smd_bc_rx (default ON; ?bcrx=0 disables).
 * Pure ES5 IIFE. No em-dash in app-facing text. PHI stays strictly in memory (no localStorage).
 */
(function (root) {
  "use strict";

  var SAFETY_LINE = "Check allergies, pregnancy and local protocol before giving. Standard adult doses from BNF, IDSA and FDA labels, with kidney and liver rules applied. Verify every dose before giving.";
  function haptic(kind) { try { var H = root.SMD_HAPTICS; if (H && typeof H[kind] === "function") H[kind](); } catch (e) {} }

  /* Single canonical map covering every BugCompass drug id (verified for all 30 EVERYDAY drugs).
   * doseCalc: exact drug name in data/dose-rules.json.gz (null means show monograph text + Check dose).
   * compQueries: Drugs Database composition names for MEDAPI.composition / searchCompositions.
   * abxSlug: slug in SMD_SAFETY.renalDoseFor / renal-dose.js.
   * defaultDays: sensible adult inpatient course default (editable per drug).
   */
  var DRUG_MAP = {
    penicillin: {
      doseCalc: "Penicillin (natural penicillins: benzylpenicillin/Penicillin G and phenoxymethylpenicillin/Penicillin V)",
      abxSlug: "penicillin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      doseUnit: "IU",
      compQueries: ["Penicillin G", "Penicillin G (1000000IU)", "Benzylpenicillin"],
      poCompQueries: ["Penicillin V", "Penicillin V (250mg)", "Penicillin V (500mg)"]
    },
    ampicillin: {
      doseCalc: "Ampicillin",
      abxSlug: "ampicillin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Ampicillin"]
    },
    cloxacillin: {
      doseCalc: "Cloxacillin",
      abxSlug: "cloxacillin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Cloxacillin", "Flucloxacillin"]
    },
    amoxiclav: {
      doseCalc: null,
      abxSlug: "amoxiclav",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      strengthBasis: "sum",
      monographNote: "Adult: 1.2 g IV every 8 hours (or 625 mg PO every 8 hours). Reduce frequency if CrCl <30 mL/min.",
      compQueries: ["Amoxycillin + Clavulanic Acid", "Amoxicillin + Clavulanic Acid"]
    },
    ampsulbactam: {
      doseCalc: "Sulbactam (sulbactam sodium)",
      abxSlug: "ampsulbactam",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      strengthBasis: "sum",
      compQueries: ["Ampicillin + Sulbactam", "Sulbactam + Ampicillin"]
    },
    piptazo: {
      doseCalc: null,
      abxSlug: "piptazo",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      strengthBasis: "sum",
      monographNote: "Standard adult sepsis/HAP: 4.5 g IV every 6-8 hours (4.5 g q8h or q12h in moderate-severe renal impairment).",
      compQueries: ["Piperacillin + Tazobactum", "Piperacillin (4000mg) + Tazobactum (500mg)", "Piperacillin (2000mg) + Tazobactum (250mg)", "Piperacillin (1000mg) + Tazobactum (125mg)", "Piperacillin + Tazobactam"]
    },
    cefoperazone_sulbactam: {
      doseCalc: null,
      abxSlug: "cefoperazone_sulbactam",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      strengthBasis: "sum",
      monographNote: "Cefoperazone component: 2-4 g/day IV in divided doses q12h (max 4 g/day in hepatic/biliary dysfunction). Check combination product monograph.",
      compQueries: ["Cefoperazone + Sulbactam", "Cefoperazone (1000mg) + Sulbactam (500mg)"]
    },
    ceftazidime_avibactam: {
      doseCalc: null,
      abxSlug: "cefta_avi",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      strengthBasis: "sum",
      monographNote: "Usual adult IV dose: 2.5 g every 8 hours (adjust for CrCl <=50 mL/min).",
      compQueries: ["Ceftazidime (2000mg) + Avibactam (500mg)", "Ceftazidime (2gm) + Avibactam (0.5gm)", "Ceftazidime (2.0gm) + Avibactam (0.5gm)", "Ceftazidime + Avibactam", "Avibactam + Ceftazidime"]
    },
    ceftolozane_tazobactam: {
      doseCalc: null,
      abxSlug: "ceftolozane",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      strengthBasis: "sum",
      notMarketedInIndia: true,
      monographNote: "Check StewardMD monograph for indication-specific IV dose and renal adjustment.",
      compQueries: ["Ceftolozane + Tazobactam", "Ceftolozane + Tazobactum"]
    },
    meropenem_vaborbactam: {
      doseCalc: null,
      abxSlug: "meropenem_vaborbactam",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      strengthBasis: "sum",
      notMarketedInIndia: true,
      monographNote: "Check StewardMD monograph for carbapenemase-producing Enterobacterales IV regimen and renal adjustment.",
      compQueries: ["Meropenem + Vaborbactam"]
    },
    imipenem_relebactam: {
      doseCalc: null,
      abxSlug: "imipenem_relebactam",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      strengthBasis: "sum",
      notMarketedInIndia: true,
      monographNote: "Check StewardMD monograph for IV regimen and renal adjustment.",
      compQueries: ["Imipenem + Cilastatin + Relebactam"]
    },
    aztreonam_avibactam: {
      doseCalc: null,
      abxSlug: "aztreonam_avibactam",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      strengthBasis: "sum",
      notMarketedInIndia: true,
      monographNote: "Check StewardMD monograph for MBL-producing Gram-negative IV regimen and loading dose.",
      compQueries: ["Aztreonam + Avibactam"]
    },
    cefazolin: {
      doseCalc: "Cefazolin",
      abxSlug: "cefazolin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Cefazolin"]
    },
    cefuroxime: {
      doseCalc: "Cefuroxime",
      abxSlug: "cefuroxime",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Cefuroxime"]
    },
    cefoxitin: {
      doseCalc: null,
      abxSlug: "cefoxitin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      notMarketedInIndia: true,
      monographNote: "Check StewardMD monograph for cefoxitin / cefotetan IV anaerobic and surgical regimens.",
      compQueries: ["Cefoxitin"]
    },
    ceftriaxone: {
      doseCalc: "Ceftriaxone",
      abxSlug: "ceftriaxone",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Ceftriaxone"]
    },
    cefixime: {
      doseCalc: "Cefixime",
      abxSlug: "cefixime",
      defaultDays: 7,
      preferRoute: "PO",
      routes: ["PO"],
      compQueries: ["Cefixime", "Cefpodoxime"]
    },
    ceftazidime: {
      doseCalc: "Ceftazidime",
      abxSlug: "ceftazidime",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Ceftazidime"]
    },
    cefepime: {
      doseCalc: "Cefepime",
      abxSlug: "cefepime",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Cefepime"]
    },
    ceftaroline: {
      doseCalc: null,
      abxSlug: "ceftaroline",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      monographNote: "Check StewardMD monograph (usual adult 600 mg IV every 12 hours; adjust if CrCl <=50 mL/min).",
      compQueries: ["Ceftaroline Fosamil (600mg)", "Ceftaroline Fosamil", "Ceftaroline"]
    },
    cefiderocol: {
      doseCalc: "Cefiderocol",
      abxSlug: "cefiderocol",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      notMarketedInIndia: true,
      compQueries: ["Cefiderocol"]
    },
    ertapenem: {
      doseCalc: "Ertapenem (sodium)",
      abxSlug: "ertapenem",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Ertapenem"]
    },
    meropenem: {
      doseCalc: "Meropenem",
      abxSlug: "meropenem",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Meropenem"]
    },
    aztreonam: {
      doseCalc: "Aztreonam",
      abxSlug: "aztreonam",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Aztreonam"]
    },
    ciprofloxacin: {
      doseCalc: "Ciprofloxacin",
      abxSlug: "ciprofloxacin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Ciprofloxacin"]
    },
    levofloxacin: {
      doseCalc: "Levofloxacin",
      abxSlug: "levofloxacin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Levofloxacin"]
    },
    moxifloxacin: {
      doseCalc: "Moxifloxacin",
      abxSlug: "moxifloxacin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Moxifloxacin"]
    },
    gentamicin: {
      doseCalc: "Gentamicin",
      abxSlug: "gentamicin",
      defaultDays: 5,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Gentamicin"]
    },
    amikacin: {
      doseCalc: "Amikacin",
      abxSlug: "amikacin",
      defaultDays: 5,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Amikacin"]
    },
    plazomicin: {
      doseCalc: null,
      abxSlug: "plazomicin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      notMarketedInIndia: true,
      monographNote: "Check StewardMD monograph for weight-based IV dosing and therapeutic drug monitoring.",
      compQueries: ["Plazomicin"]
    },
    vancomycin: {
      doseCalc: "Vancomycin",
      abxSlug: "vancomycin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Vancomycin"]
    },
    teicoplanin: {
      doseCalc: "Teicoplanin",
      abxSlug: "teicoplanin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Teicoplanin"]
    },
    daptomycin: {
      doseCalc: "Daptomycin",
      abxSlug: "daptomycin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Daptomycin"]
    },
    dalbavancin: {
      doseCalc: null,
      abxSlug: "dalbavancin",
      defaultDays: 1,
      preferRoute: "IV",
      routes: ["IV"],
      monographNote: "Single/two-dose long-acting lipoglycopeptide: check StewardMD monograph for exact infusion schedule.",
      compQueries: ["Dalbavancin (500mg)", "Dalbavancin", "Oritavancin"]
    },
    linezolid: {
      doseCalc: "Linezolid",
      abxSlug: "linezolid",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Linezolid"]
    },
    clindamycin: {
      doseCalc: "Clindamycin",
      abxSlug: "clindamycin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Clindamycin"]
    },
    azithromycin: {
      doseCalc: "Azithromycin",
      abxSlug: "azithromycin",
      defaultDays: 5,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Azithromycin"]
    },
    doxycycline: {
      doseCalc: "Doxycycline",
      abxSlug: "doxycycline",
      defaultDays: 7,
      preferRoute: "PO",
      routes: ["IV", "PO"],
      compQueries: ["Doxycycline"]
    },
    tigecycline: {
      doseCalc: "Tigecycline",
      abxSlug: "tigecycline",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      compQueries: ["Tigecycline"]
    },
    colistin: {
      doseCalc: "Colistin Sulphate",
      abxSlug: "colistin",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV"],
      doseUnit: "IU",
      compQueries: ["Colistimethate Sodium"]
    },
    cotrimoxazole: {
      doseCalc: "Co-Trimoxazole (Trimethoprim/Sulfamethoxazole, TMP-SMX)",
      abxSlug: "cotrimoxazole",
      defaultDays: 7,
      preferRoute: "PO",
      routes: ["IV", "PO"],
      strengthBasis: "sum",
      compQueries: ["Sulfamethoxazole + Trimethoprim", "Sulfamethoxazole (800mg) + Trimethoprim (160mg)", "Sulfamethoxazole (400mg) + Trimethoprim (80mg)", "Co-trimoxazole"]
    },
    nitrofurantoin: {
      doseCalc: "Nitrofurantoin",
      abxSlug: "nitrofurantoin",
      defaultDays: 5,
      preferRoute: "PO",
      routes: ["PO"],
      compQueries: ["Nitrofurantoin"]
    },
    fosfomycin: {
      doseCalc: "Fosfomycin",
      abxSlug: "fosfomycin",
      defaultDays: 1,
      preferRoute: "PO",
      routes: ["PO"],
      compQueries: ["Fosfomycin (3gm)", "Fosfomycin"]
    },
    metronidazole: {
      doseCalc: "Metronidazole",
      abxSlug: "metronidazole",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Metronidazole"]
    },
    chloramphenicol: {
      doseCalc: "Chloramphenicol (sodium succinate)",
      abxSlug: "chloramphenicol",
      defaultDays: 7,
      preferRoute: "IV",
      routes: ["IV", "PO"],
      compQueries: ["Chloramphenicol"]
    },
    rifampicin: {
      doseCalc: "Rifampicin (Rifampin)",
      abxSlug: "rifampicin",
      defaultDays: 7,
      preferRoute: "PO",
      routes: ["IV", "PO"],
      compQueries: ["Rifampicin"]
    },
    fidaxomicin: {
      doseCalc: null,
      abxSlug: "fidaxomicin",
      defaultDays: 10,
      preferRoute: "PO",
      routes: ["PO"],
      notMarketedInIndia: true,
      monographNote: "C. difficile colitis (adult): check StewardMD monograph (200 mg PO every 12 hours for 10 days).",
      compQueries: ["Fidaxomicin"]
    }
  };

  function on() {
    try {
      if (root.SMD_ABG_FLAGS && typeof root.SMD_ABG_FLAGS.bool === "function") {
        return root.SMD_ABG_FLAGS.bool("smd_bc_rx");
      }
      var q = new URLSearchParams((root.location && root.location.search) || "").get("bcrx");
      if (q === "0" || q === "false") return false;
      if (q === "1" || q === "true") return true;
    } catch (e) {}
    return true;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function stripEmDash(s) {
    return String(s == null ? "" : s).replace(/\u2014/g, " - ").replace(/\u2013/g, "-");
  }

  function defaultPatient() {
    return {
      age: 40,
      ageUnit: "years",
      weight: 60,
      sex: "M",
      height: "",
      scr: "",
      childPugh: "",
      dialysis: "none",
      sourceLabel: ""
    };
  }

  /* Strictly in-memory session state (zero persistence to localStorage/URL/logs) */
  var state = {
    open: false,
    drugIds: [],
    patient: defaultPatient(),
    daysByDrug: {},
    routeByDrug: {},
    selectedBrandByDrug: {},
    resultsByDrug: {},
    priceStateByDrug: {},
    editorOpen: false,
    brandPickerDrug: null,
    patientPickerOpen: false,
    patientsCache: [],
    loadingRules: false,
    rulesFailed: false,
    lastUndo: null,
    lastToastText: "",
    fromHost: "",
    onUpdated: null
  };

  var _rulesCache = null;
  var _compCache = {};
  var _monographCache = {};
  var _dialogEl = null;
  var _lastTrigger = null;
  var _renderReqSeq = 0;

  function clonePatient(p) {
    var src = p || {};
    var ageN = parseFloat(src.age);
    var wtN = parseFloat(src.weight);
    var scrRaw = src.scr != null && String(src.scr).trim() !== "" ? String(src.scr).trim() : "";
    var cp = String(src.childPugh || "").toUpperCase();
    if (cp !== "A" && cp !== "B" && cp !== "C") cp = "";
    var dia = String(src.dialysis || "none").toUpperCase();
    if (dia !== "HD" && dia !== "PD" && dia !== "CRRT") dia = "none";
    var sx = String(src.sex || "M").toUpperCase();
    if (sx !== "M" && sx !== "F") sx = "M";
    return {
      age: (isFinite(ageN) && ageN > 0) ? ageN : 40,
      ageUnit: "years",
      weight: (isFinite(wtN) && wtN > 0) ? wtN : 60,
      sex: sx,
      height: src.height != null && String(src.height).trim() !== "" ? String(src.height).trim() : "",
      scr: scrRaw,
      childPugh: cp,
      dialysis: dia,
      sourceLabel: src.sourceLabel ? String(src.sourceLabel) : ""
    };
  }

  function formatSummaryChipsText(p, daysVal) {
    var parts = [];
    parts.push((p.age || 40) + " y");
    parts.push((p.weight || 60) + " kg");
    parts.push(p.sex === "F" ? "Female" : "Male");
    if (p.dialysis && p.dialysis !== "none") {
      parts.push("Dialysis: " + p.dialysis);
    } else if (p.scr !== "" && isFinite(parseFloat(p.scr)) && parseFloat(p.scr) > 0) {
      parts.push("SCr " + p.scr + " mg/dL");
    } else {
      parts.push("Kidneys normal");
    }
    if (p.childPugh) parts.push("Liver CP-" + p.childPugh);
    if (daysVal) parts.push(daysVal + (daysVal === 1 ? " day" : " days"));
    return parts.join(" · ");
  }

  function defaultDaysSummary(drugIds, daysByDrug) {
    if (!drugIds || !drugIds.length) return 7;
    var vals = [];
    for (var i = 0; i < drugIds.length; i++) {
      vals.push(getDrugDays(drugIds[i], daysByDrug));
    }
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    return lo === hi ? lo : lo + "-" + hi;
  }

  function getDrugDays(drugId, daysByDrug) {
    var map = daysByDrug || state.daysByDrug;
    var n = map && map[drugId] != null ? parseInt(map[drugId], 10) : NaN;
    if (isFinite(n) && n >= 1) return Math.min(90, n);
    var cfg = DRUG_MAP[drugId];
    return (cfg && cfg.defaultDays) || 7;
  }

  function getDrugRoutes(drugId) {
    var cfg = DRUG_MAP[drugId];
    if (cfg && Array.isArray(cfg.routes) && cfg.routes.length) return cfg.routes;
    return [(cfg && cfg.preferRoute) || "IV"];
  }

  function getDrugRoute(drugId, routeByDrug) {
    var map = routeByDrug || state.routeByDrug;
    var avail = getDrugRoutes(drugId);
    var r = map && map[drugId];
    if (r && avail.indexOf(r) !== -1) return r;
    var cfg = DRUG_MAP[drugId];
    if (cfg && cfg.preferRoute && avail.indexOf(cfg.preferRoute) !== -1) return cfg.preferRoute;
    return avail[0];
  }

  function compQueriesForRoute(drugId, route) {
    var cfg = DRUG_MAP[drugId];
    if (!cfg) return [drugId];
    if (route === "PO" && Array.isArray(cfg.poCompQueries) && cfg.poCompQueries.length) return cfg.poCompQueries;
    return cfg.compQueries || [drugId];
  }

  function brandCacheKey(drugId, route, compQueries) {
    var rt = route || getDrugRoute(drugId);
    var qs = compQueries || compQueriesForRoute(drugId, rt);
    return drugId + "::" + rt + "::" + qs.join("|");
  }

  function toEnginePatient(p) {
    var scrNum = (p.scr !== "" && isFinite(parseFloat(p.scr)) && parseFloat(p.scr) > 0) ? parseFloat(p.scr) : "";
    return {
      weight: p.weight,
      age: p.age,
      ageUnit: "years",
      sex: p.sex,
      height: p.height || "",
      scr: scrNum,
      crcl: "",
      childPugh: p.childPugh || "",
      dialysis: !!(p.dialysis && p.dialysis !== "none")
    };
  }

  function rowDisqualifyingScore(ctx, rt, d) {
    var txt = (String(ctx || "") + " " + String(rt || "") + " " + String(d || "")).toLowerCase();
    if (/topical|acne|ophthalm|ear drop|eye drop|vaginos|reconstitution|hepatic dysfunction|combined hepatic/.test(txt)) return -400;
    if (/gonorrh|chlamydia|syphilis|prophylaxis|suppression|c\.\s*diff|clostridioides|amoebias|trichomon|bacterial vagin|malaria|capd|intraperitoneal|chronic bronchitis|sinusitis|pharyngitis/.test(txt)) return -200;
    if (/renal\s+impairment|crcl\s*[<>=0-9]|crcl reduced|impaired renal|elderly/.test(txt)) return -180;
    if (/\bobesity\b/.test(txt)) return -150;
    return 0;
  }

  function scoreRowCandidate(item, preferRoute) {
    var row = item.raw || item.row || item;
    var ctx = item.ctx || row.ctx || "";
    var rt = item.rt || row.rt || "";
    var d = item.d || row.d || "";
    var t = item.t || row.t || "";
    var s = rowDisqualifyingScore(ctx, rt, d);
    var combined = (ctx + " " + rt + " " + d + " " + t).toLowerCase();

    if (item.kind === "perkg") s += 30;
    else if (item.kind === "fixed") s += 20;

    var hasIV = /\biv\b|intravenous/i.test(rt + " " + d);
    var hasPO = /\b(po|oral|orally)\b/i.test(rt + " " + d);
    if (preferRoute === "IV" || preferRoute === "IM") {
      if (hasIV) s += 45;
      else if (hasPO) s -= 15;
    } else {
      if (hasPO) s += 40;
      else if (hasIV) s -= 10;
    }

    if (/bacteremia|bacteraemia|endocarditis/i.test(ctx)) s += 35;
    if (/most adult|serious|severe|systemic|intra-abdominal|hospital|pneumonia|usual|moderate to severe/i.test(ctx)) s += 22;
    if (item.hasNumericDose) s += 12;
    return s;
  }

  function parseMassToMg(val, unit) {
    if (val == null || !isFinite(val)) return null;
    var u = String(unit || "mg").toLowerCase();
    if (u === "g" || u === "gm") return val * 1000;
    if (u === "mcg" || u === "ug") return val / 1000;
    return val;
  }

  function formatMgConcise(mg) {
    if (mg == null || !isFinite(mg)) return "";
    if (mg >= 1000 && mg % 50 === 0) {
      var g = mg / 1000;
      return (Math.round(g * 100) / 100) + " g";
    }
    return Math.round(mg) + " mg";
  }

  function formatIUConcise(iu) {
    if (iu == null || !isFinite(iu)) return "";
    if (iu >= 1000000) {
      var mu = Math.round((iu / 1000000) * 100) / 100;
      return mu + " MU";
    }
    try { return Math.round(iu).toLocaleString("en-US") + " IU"; } catch (e) { return Math.round(iu) + " IU"; }
  }

  function parseFreqPerDay(freqText, doseText) {
    var txt = (String(freqText || "") + " " + String(doseText || "")).toLowerCase();
    var m;
    if (/single\s*dose|\bonce\b(?!.*daily)/i.test(txt) && !/once daily|q24h|every 24/i.test(txt)) {
      return { perDay: 1, intervalH: 24, label: "single dose", singleDose: true };
    }
    if (/once daily|q\.?d\.?\b|every 24\s*h|q24h|at bedtime|once a day/i.test(txt)) {
      return { perDay: 1, intervalH: 24, label: "every 24 hours", singleDose: false };
    }
    if (/every 12\s*h|q12h|twice daily|\bbid\b|\bbd\b|every 12 hours/i.test(txt)) {
      return { perDay: 2, intervalH: 12, label: "every 12 hours", singleDose: false };
    }
    if (/every 8-12\s*h|q8-12h/i.test(txt)) {
      return { perDay: 2, intervalH: 12, label: "every 8-12 hours", singleDose: false };
    }
    if (/every 8\s*h|q8h|three times|thrice|\btid\b|\btds\b/i.test(txt)) {
      return { perDay: 3, intervalH: 8, label: "every 8 hours", singleDose: false };
    }
    if (/every 6-8\s*h|q6-8h/i.test(txt)) {
      return { perDay: 3, intervalH: 8, label: "every 6-8 hours", singleDose: false };
    }
    if (/every 6\s*h|q6h|four times|\bqid\b|\bqds\b/i.test(txt)) {
      return { perDay: 4, intervalH: 6, label: "every 6 hours", singleDose: false };
    }
    if (/every 4-6\s*h|q4-6h/i.test(txt)) {
      return { perDay: 4, intervalH: 6, label: "every 4-6 hours", singleDose: false };
    }
    if (/every 4\s*h|q4h/i.test(txt)) {
      return { perDay: 6, intervalH: 4, label: "every 4 hours", singleDose: false };
    }
    if (/2-4\s*equal doses/i.test(txt)) {
      return { perDay: 3, intervalH: 8, label: "every 8 hours", singleDose: false };
    }
    if (/in\s*2-3\s*divided/i.test(txt)) {
      return { perDay: 2, intervalH: 12, label: "every 12 hours", singleDose: false };
    }
    m = txt.match(/every\s+(\d+)\s*(?:hours?|h\b)/i);
    if (m) {
      var h = parseInt(m[1], 10);
      if (h > 0 && h <= 72) return { perDay: Math.max(1 / 3, 24 / h), intervalH: h, label: "every " + h + " hours", singleDose: false };
    }
    return { perDay: 1, intervalH: 24, label: (freqText || "daily"), singleDose: false };
  }

  /* Extract a clean per-dose mg range from a fixed row's raw parts or dose string. */
  function extractFixedDoseMg(row) {
    var d = String((row && row.d) || "");
    // Handle "Loading 100 mg, then 50 mg q12h" so maintenance dose drives per-dose pricing + extra loading dose
    var loadMaint = d.match(/loading\s+(\d+(?:\.\d+)?)\s*(g|gm|mg)\b[^,;]*[,;]\s*then\s+(\d+(?:\.\d+)?)\s*(g|gm|mg)\b/i);
    if (loadMaint) {
      var loadMg = parseMassToMg(parseFloat(loadMaint[1]), loadMaint[2]);
      var maintMg = parseMassToMg(parseFloat(loadMaint[3]), loadMaint[4]);
      if (loadMg && maintMg && maintMg > 0) {
        var extra = Math.max(0, Math.round(loadMg / maintMg) - 1);
        return {
          loMg: maintMg,
          hiMg: null,
          text: formatMgConcise(maintMg),
          isDaily: false,
          extraDoses: extra,
          loadNote: "Includes " + formatMgConcise(loadMg) + " initial loading dose."
        };
      }
    }
    // Look for pattern like "1-2 g", "500 mg to 1 g", "1 g", "600 mg", "500-750 mg", "1.5 g to 3 g"
    var rangeG = d.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*g\b/i);
    if (rangeG) {
      return { loMg: parseFloat(rangeG[1]) * 1000, hiMg: parseFloat(rangeG[2]) * 1000, text: rangeG[1] + "-" + rangeG[2] + " g", isDaily: /\/day\b/i.test(d) };
    }
    var rangeMgToG = d.match(/(\d+(?:\.\d+)?)\s*mg\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*g\b/i);
    if (rangeMgToG) {
      return { loMg: parseFloat(rangeMgToG[1]), hiMg: parseFloat(rangeMgToG[2]) * 1000, text: rangeMgToG[1] + " mg-" + rangeMgToG[2] + " g", isDaily: /\/day\b/i.test(d) };
    }
    var rangeMg = d.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*mg\b/i);
    if (rangeMg) {
      return { loMg: parseFloat(rangeMg[1]), hiMg: parseFloat(rangeMg[2]), text: rangeMg[1] + "-" + rangeMg[2] + " mg", isDaily: /\/day\b/i.test(d) };
    }
    var singleG = d.match(/(\d+(?:\.\d+)?)\s*(?:g|gm|gram)\b/i);
    if (singleG) {
      return { loMg: parseFloat(singleG[1]) * 1000, hiMg: null, text: singleG[1] + " g", isDaily: /\/day\b/i.test(d) };
    }
    var singleMg = d.match(/(\d+(?:\.\d+)?)\s*mg\b/i);
    if (singleMg) {
      return { loMg: parseFloat(singleMg[1]), hiMg: null, text: singleMg[1] + " mg", isDaily: /\/day\b/i.test(d) };
    }
    return null;
  }

  function findRuleByName(rulesData, name) {
    if (!rulesData || !name) return null;
    var list = rulesData.drugs || rulesData;
    if (!Array.isArray(list)) return null;
    var q = String(name).toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].n || "").toLowerCase() === q) return list[i];
    }
    return null;
  }

  function cleanRoute(rtStr, dStr, preferRoute) {
    var combined = (String(rtStr || "") + " " + String(dStr || ""));
    if (/\bIV\b/i.test(combined) && /\bPO\b|\bOral\b/i.test(combined)) return preferRoute === "PO" ? "PO" : "IV";
    if (/\bIV\b|intravenous/i.test(combined)) return "IV";
    if (/\bIM\b/i.test(combined)) return "IM";
    if (/\bPO\b|\bOral\b/i.test(combined)) return "PO";
    return preferRoute || "IV";
  }

  function renalCrclCompute(p) {
    var EP = root.SMD_DOSECALC && root.SMD_DOSECALC.engine;
    if (EP && EP.derive) {
      var d = EP.derive(toEnginePatient(p));
      if (d && d.renal && isFinite(d.renal.value)) return d.renal;
    }
    if (root.SMD_RENAL_DOSE && root.SMD_RENAL_DOSE.computeCrCl && p.scr !== "") {
      var v = root.SMD_RENAL_DOSE.computeCrCl(p.age, p.weight, p.scr, p.sex === "F" ? "female" : "male");
      if (isFinite(v)) return { value: Math.round(v), how: "Cockcroft-Gault" };
    }
    return null;
  }

  /* Pure resolver: combines SMD_DOSECALC.engine.compute + renal/hepatic/dialysis + PO alternative.
   * Works both in browser (via window.SMD_DOSECALC) and in Node tests when engine/rulesData are supplied.
   */

  /* Standard adult hospital regimens, serious infection, normal kidneys (owner 2026-12-13: book doses,
     each labelled; kidney steps from the same books; clinical sign-off owed). Used before the monograph
     row picker, which chose STI / single-dose / oral-era rows for several drugs.
     mg = fixed dose; kg = mg per kg (max = cap per dose); h = hours between doses; r = kidney steps,
     checked top-down, each [CrCl below, {f: dose factor, h: new interval, lv: dose by levels, av: avoid}, text]. */
  var BOOK = {
    penicillin: { mg: 2400, text: "2.4 g (4 million units)", rt: "IV", h: 4, src: "BNF", r: [[50, { lv: 1 }, "CrCl below 50: reduce the dose or lengthen the interval (FDA label gives no fixed step); check with pharmacy"]] },
    ampicillin: { mg: 2000, rt: "IV", h: 6, src: "BNF / IDSA", note: "Meningitis or endocarditis: every 4 hours.", r: [[50, { h: 8 }, "CrCl 10-50: every 8 hours"], [10, { h: 12 }, "CrCl below 10: every 12 hours"]] },
    cloxacillin: { mg: 2000, rt: "IV", h: 6, src: "BNF (flucloxacillin)", note: "Endocarditis: every 4 hours.", r: [[10, { lv: 1 }, "CrCl below 10: reduce the dose or lengthen the interval (FDA label)"]] },
    amoxiclav: { mg: 1200, text: "1.2 g", rt: "IV", h: 8, src: "BNF", po: "PO step-down: 625 mg every 8 hours", r: [[30, { f: 0.5, h: 12 }, "CrCl 10-30: 1.2 g first dose, then 600 mg every 12 hours"], [10, { f: 0.5, h: 24 }, "CrCl below 10: 1.2 g first dose, then 600 mg every 24 hours"]], hep: "Can cause cholestatic jaundice: check liver tests, avoid if it happened before." },
    ampsulbactam: { mg: 3000, rt: "IV", h: 6, src: "Sanford / IDSA", r: [[30, { h: 12 }, "CrCl 15-29: every 12 hours"], [15, { h: 24 }, "CrCl 5-14: every 24 hours"]] },
    piptazo: { mg: 4500, text: "4.5 g", rt: "IV", h: 6, src: "IDSA / Sanford", note: "Extended infusion over 4 hours if your unit uses it.", r: [[40, { f: 0.75 }, "CrCl 20-40: 3.375 g every 6 hours"], [20, { f: 0.5 }, "CrCl below 20: 2.25 g every 6 hours"]] },
    cefoperazone_sulbactam: { mg: 2000, text: "2 g (1 g + 1 g)", rt: "IV", h: 12, src: "Product label (India)", r: [[15, { f: 0.5 }, "CrCl below 15: 1 g every 12 hours (sulbactam max 1 g a day)"]], hep: "Liver disease or bile blockage: do not exceed 4 g a day." },
    cefazolin: { mg: 2000, rt: "IV", h: 8, src: "IDSA / Sanford", r: [[35, { f: 0.5, h: 12 }, "CrCl 11-34: 1 g every 12 hours"], [11, { f: 0.5, h: 24 }, "CrCl 10 or below: 1 g every 24 hours"]] },
    cefuroxime: { mg: 1500, rt: "IV", h: 8, src: "BNF", r: [[20, { h: 12 }, "CrCl 10-20: every 12 hours"], [10, { h: 24 }, "CrCl below 10: every 24 hours"]] },
    ceftriaxone: { mg: 2000, rt: "IV", h: 24, src: "BNF / IDSA", note: "Meningitis: 2 g every 12 hours. Mild infection: 1 g daily.", hep: "Liver AND kidney failure together: maximum 2 g a day." },
    cefixime: { mg: 200, rt: "PO", h: 12, src: "BNF / FDA label", r: [[60, { f: 1.3, h: 24 }, "CrCl 21-59: 260 mg once daily (FDA label)"], [21, { f: 0.86, h: 24 }, "CrCl 20 or below: 172 mg once daily (FDA label)"]] },
    ceftazidime: { mg: 2000, rt: "IV", h: 8, src: "Sanford / IDSA", r: [[50, { f: 0.5, h: 12 }, "CrCl 31-50: 1 g every 12 hours"], [31, { f: 0.5, h: 24 }, "CrCl 16-30: 1 g every 24 hours"], [16, { f: 0.25, h: 24 }, "CrCl 6-15: 500 mg every 24 hours"], [6, { f: 0.25, h: 48 }, "CrCl below 6: 500 mg every 48 hours (FDA label)"]] },
    cefepime: { mg: 2000, rt: "IV", h: 8, src: "Product label / IDSA", r: [[60, { h: 12 }, "CrCl 30-60: 2 g every 12 hours"], [30, { h: 24 }, "CrCl 11-29: 2 g every 24 hours"], [11, { f: 0.5, h: 24 }, "CrCl 10 or below: 1 g every 24 hours"]] },
    ertapenem: { mg: 1000, rt: "IV", h: 24, src: "BNF", r: [[31, { f: 0.5 }, "CrCl 30 or below: 500 mg every 24 hours"]] },
    meropenem: { mg: 1000, rt: "IV", h: 8, src: "BNF / IDSA", note: "Meningitis: 2 g every 8 hours.", r: [[51, { h: 12 }, "CrCl 26-50: 1 g every 12 hours"], [26, { f: 0.5, h: 12 }, "CrCl 10-25: 500 mg every 12 hours"], [10, { f: 0.5, h: 24 }, "CrCl below 10: 500 mg every 24 hours"]] },
    ciprofloxacin: { mg: 400, rt: "IV", h: 12, src: "BNF / IDSA", po: "PO: 500-750 mg every 12 hours", note: "Pseudomonas: 400 mg every 8 hours.", r: [[50, { h: 24 }, "CrCl below 50: every 18 to 24 hours (FDA label)"]] },
    levofloxacin: { mg: 750, rt: "IV", h: 24, src: "IDSA / Sanford", po: "Same dose by mouth", r: [[50, { h: 48 }, "CrCl 20-49: 750 mg every 48 hours"], [20, { f: 0.67, h: 48 }, "CrCl 10-19: 750 mg first, then 500 mg every 48 hours"]] },
    moxifloxacin: { mg: 400, rt: "IV", h: 24, src: "BNF", po: "Same dose by mouth" },
    gentamicin: { kg: 5, max: 600, rt: "IV", h: 24, src: "BNF (once daily)", note: "Check a level after the first dose; ideal body weight if obese.", r: [[60, { lv: 1 }, "CrCl below 60: give 5 mg/kg once, then redose only by levels (often every 36 to 48 hours)"]] },
    amikacin: { kg: 15, max: 1500, rt: "IV", h: 24, src: "BNF / Sanford (once daily)", note: "Check levels; ideal body weight if obese.", r: [[60, { lv: 1 }, "CrCl below 60: give 15 mg/kg once, then redose only by levels"]] },
    vancomycin: { kg: 15, max: 2000, rt: "IV", h: 12, src: "IDSA / ASHP", note: "Severe infection: 25 mg/kg loading dose first. Target AUC 400-600 (trough 15-20).", r: [[50, { lv: 1 }, "CrCl below 50: give 15-20 mg/kg once, then redose only by trough or AUC levels"]] },
    teicoplanin: { kg: 6, max: 800, rt: "IV", h: 24, extra: 2, src: "BNF", note: "Start with 3 loading doses every 12 hours. Severe infection: 12 mg/kg.", r: [[80, { h: 48 }, "From day 4, CrCl 30-80: every 48 hours"], [30, { h: 72 }, "From day 4, CrCl below 30: every 72 hours"]] },
    linezolid: { mg: 600, rt: "IV", h: 12, src: "BNF", po: "Same dose by mouth" },
    clindamycin: { mg: 600, rt: "IV", h: 8, src: "BNF / IDSA", po: "PO: 300-450 mg every 6 hours", hep: "Severe liver disease: watch liver tests; consider longer gaps between doses." },
    azithromycin: { mg: 500, rt: "IV", h: 24, src: "IDSA (CAP)", po: "Same dose by mouth", hep: "Avoid in severe liver disease." },
    doxycycline: { mg: 100, rt: "PO", h: 12, src: "BNF", note: "200 mg on day 1." },
    cotrimoxazole: { mg: 960, text: "960 mg (1 double-strength tablet)", rt: "PO", h: 12, src: "BNF", r: [[30, { f: 0.5 }, "CrCl 15-30: half the dose"], [15, { av: 1 }, "CrCl below 15: avoid unless levels can be checked"]], hep: "Avoid in severe liver disease." },
    nitrofurantoin: { mg: 100, rt: "PO", h: 12, src: "BNF (cystitis, modified-release)", r: [[60, { av: 1 }, "CrCl below 60: contraindicated (FDA label: more toxic and does not work in the urine)"]] },
    fosfomycin: { mg: 3000, rt: "PO", h: 0, single: 1, src: "BNF (uncomplicated cystitis)", r: [[10, { av: 1 }, "CrCl below 10: avoid"]] },
    metronidazole: { mg: 500, rt: "IV", h: 8, src: "BNF / IDSA", po: "Same dose by mouth", note: "FDA label for serious anaerobic infection: 15 mg/kg loading, then 7.5 mg/kg (about 500 mg) every 6 hours.", hep: "Child-Pugh C: give half the dose." }
  };

  /* Route-specific oral step-down and IV regimens (keeps BOOK untouched). */
  var PO_BOOK = {
    penicillin: { mg: 500, rt: "PO", h: 6, src: "BNF (Penicillin V)", r: [[10, { h: 8 }, "CrCl below 10: every 8 hours"]] },
    ampicillin: { mg: 500, rt: "PO", h: 6, src: "BNF", r: [[50, { h: 8 }, "CrCl 10-50: every 8 hours"], [10, { h: 12 }, "CrCl below 10: every 12 hours"]] },
    cloxacillin: { mg: 500, rt: "PO", h: 6, src: "BNF (flucloxacillin)", r: [[10, { lv: 1 }, "CrCl below 10: reduce the dose or lengthen the interval (FDA label)"]] },
    amoxiclav: { mg: 625, rt: "PO", h: 8, src: "BNF", r: [[30, { f: 0.6, h: 12 }, "CrCl 10-30: 375 mg every 12 hours"], [10, { f: 0.6, h: 24 }, "CrCl below 10: 375 mg every 24 hours"]], hep: "Can cause cholestatic jaundice: check liver tests, avoid if it happened before." },
    ampsulbactam: { mg: 375, text: "375 mg (sultamicillin)", rt: "PO", h: 12, src: "Product label (Sultamicillin)", r: [[30, { h: 24 }, "CrCl below 30: every 24 hours"]] },
    cefuroxime: { mg: 500, rt: "PO", h: 12, src: "BNF / FDA label", r: [[20, { h: 24 }, "CrCl below 20: 500 mg every 24 hours"]] },
    ciprofloxacin: { mg: 500, rt: "PO", h: 12, src: "BNF / IDSA", note: "Severe / Pseudomonas: 750 mg every 12 hours.", r: [[50, { h: 24 }, "CrCl below 50: 500 mg every 24 hours"]] },
    levofloxacin: { mg: 750, rt: "PO", h: 24, src: "IDSA / Sanford", r: [[50, { h: 48 }, "CrCl 20-49: 750 mg every 48 hours"], [20, { f: 0.67, h: 48 }, "CrCl 10-19: 750 mg first, then 500 mg every 48 hours"]] },
    moxifloxacin: { mg: 400, rt: "PO", h: 24, src: "BNF" },
    linezolid: { mg: 600, rt: "PO", h: 12, src: "BNF" },
    clindamycin: { mg: 300, rt: "PO", h: 6, src: "BNF / IDSA", note: "Severe infection: 450 mg every 6 hours.", hep: "Severe liver disease: watch liver tests; consider longer gaps between doses." },
    azithromycin: { mg: 500, rt: "PO", h: 24, src: "IDSA (CAP)", hep: "Avoid in severe liver disease." },
    metronidazole: { mg: 400, rt: "PO", h: 8, src: "BNF", note: "Serious anaerobic infection: 400-500 mg every 8 hours.", hep: "Child-Pugh C: give half the dose." }
  };

  var IV_BOOK = {
    doxycycline: { mg: 100, rt: "IV", h: 12, src: "BNF", note: "200 mg on day 1." },
    cotrimoxazole: { mg: 960, text: "960 mg (160 mg TMP / 800 mg SMX)", rt: "IV", h: 12, src: "BNF", r: [[30, { f: 0.5 }, "CrCl 15-30: half the dose"], [15, { av: 1 }, "CrCl below 15: avoid unless levels can be checked"]], hep: "Avoid in severe liver disease." }
  };

  /* Fixed/weight-based adult regimens for non-BOOK drugs without numeric dose-calc rows (or IU colistin). */
  var NON_BOOK_DOSES = {
    ceftazidime_avibactam: { mg: 2500, text: "2.5 g (2 g + 0.5 g)", rt: "IV", h: 8, src: "IDSA / FDA label", r: [[51, { f: 0.5 }, "CrCl 31-50: 1.25 g every 8 hours"], [31, { f: 0.375, h: 12 }, "CrCl 16-30: 0.94 g every 12 hours"], [16, { f: 0.375, h: 24 }, "CrCl 6-15: 0.94 g every 24 hours"], [6, { f: 0.375, h: 48 }, "CrCl 5 or below: 0.94 g every 48 hours"]] },
    ceftolozane_tazobactam: { mg: 1500, text: "1.5 g (1 g + 0.5 g)", rt: "IV", h: 8, src: "IDSA / FDA label", note: "Nosocomial pneumonia: 3 g every 8 hours.", r: [[51, { f: 0.5 }, "CrCl 30-50: 750 mg every 8 hours"], [30, { f: 0.25 }, "CrCl 15-29: 375 mg every 8 hours"], [15, { lv: 1 }, "CrCl below 15: 750 mg load then 150 mg every 8 hours"]] },
    meropenem_vaborbactam: { mg: 4000, text: "4 g (2 g + 2 g)", rt: "IV", h: 8, src: "IDSA / FDA label", r: [[50, { f: 0.5 }, "eGFR 30-49: 2 g every 8 hours"], [30, { f: 0.5, h: 12 }, "eGFR 15-29: 2 g every 12 hours"], [15, { f: 0.25, h: 12 }, "eGFR below 15: 1 g every 12 hours"]] },
    imipenem_relebactam: { mg: 1250, text: "1.25 g", rt: "IV", h: 6, src: "IDSA / FDA label", r: [[90, { f: 0.8 }, "CrCl 60-89: 1 g every 6 hours"], [60, { f: 0.6 }, "CrCl 30-59: 750 mg every 6 hours"], [30, { f: 0.4 }, "CrCl 15-29: 500 mg every 6 hours"], [15, { av: 1 }, "CrCl below 15: avoid unless HD within 48 hours"]] },
    aztreonam_avibactam: { mg: 2000, text: "2 g (1.5 g + 0.5 g)", rt: "IV", h: 8, src: "EMA / IDSA", note: "Loading dose 2.67 g, then 2 g every 6-8 hours.", r: [[51, { f: 0.5 }, "CrCl 31-50: reduce maintenance dose per label"]] },
    cefoxitin: { mg: 2000, rt: "IV", h: 6, src: "IDSA / FDA label", r: [[51, { h: 8 }, "CrCl 30-50: 1-2 g every 8-12 hours"], [30, { h: 12 }, "CrCl 10-29: 1-2 g every 12-24 hours"], [10, { f: 0.5, h: 24 }, "CrCl below 10: 0.5-1 g every 24-48 hours"]] },
    ceftaroline: { mg: 600, rt: "IV", h: 12, src: "FDA label / IDSA", r: [[51, { f: 2 / 3 }, "CrCl 31-50: 400 mg every 12 hours"], [31, { f: 0.5 }, "CrCl 15-30: 300 mg every 12 hours"], [15, { f: 1 / 3 }, "CrCl below 15 / ESRD: 200 mg every 12 hours"]] },
    plazomicin: { kg: 15, max: 1500, rt: "IV", h: 24, src: "FDA label", note: "Check trough concentration if CrCl <90 mL/min.", r: [[60, { kg: 10 }, "CrCl 30-59: 10 mg/kg every 24 hours"], [30, { kg: 10, h: 48 }, "CrCl 15-29: 10 mg/kg every 48 hours"], [15, { lv: 1 }, "CrCl below 15: check label / TDM"]] },
    dalbavancin: { mg: 1500, rt: "IV", h: 0, single: 1, src: "FDA label", r: [[30, { f: 0.75 }, "CrCl below 30 (not on regular HD): 1.125 g single dose"]] },
    colistin: { iuPerKg: 75000, iuMax: 4500000, iuStep: 500000, extra: 1, rt: "IV", h: 12, src: "IDSA / Sanford (Colistimethate)", note: "9 MU loading dose, then maintenance every 12 hours.", r: [[50, { iuFixed: 3000000, extra: 0 }, "CrCl 30-49: 9 MU load, then 3 MU every 12 hours"], [30, { iuFixed: 2000000, extra: 0 }, "CrCl 10-29: 9 MU load, then 2 MU every 12 hours"], [10, { iuFixed: 1500000, extra: 0 }, "CrCl below 10: 9 MU load, then 1.5 MU every 12 hours"]] },
    fidaxomicin: { mg: 200, rt: "PO", h: 12, src: "IDSA / FDA label" }
  };

  function bookResolve(drugId, b, meta, cfg, p, days, crclVal) {
    var w = parseFloat(p.weight);
    var wt = (isFinite(w) && w > 0) ? w : 60;
    var isIU = !!(b.iuPerKg || b.iuFixed);
    var h = b.h, f = 1, adj = "", sev = "", lv = false, av = false, kgOverride = null, iuOverride = null, extraDoses = b.extra || 0;
    if (p.dialysis && p.dialysis !== "none") {
      sev = "warn"; lv = !!b.r;
      adj = p.dialysis + ": check the dialysis dose with pharmacy; give after the session where the drug is removed.";
    } else if (b.r && crclVal != null) {
      for (var i = 0; i < b.r.length; i++) if (crclVal < b.r[i][0]) {
        var st = b.r[i];
        f = st[1].f || 1;
        h = st[1].h || h;
        if (st[1].kg != null) kgOverride = st[1].kg;
        if (st[1].iuFixed != null) iuOverride = st[1].iuFixed;
        if (st[1].extra != null) extraDoses = st[1].extra;
        lv = !!st[1].lv;
        av = !!st[1].av;
        adj = "Kidney dose (CrCl " + crclVal + " mL/min): " + st[2];
      }
      if (adj) sev = av ? "bad" : "warn";
    }
    var hep = "";
    if (p.childPugh) hep = "Liver (Child-Pugh " + p.childPugh + "): " + (b.hep || "no routine dose change in the books; watch liver tests.");
    if (hep && b.hep) sev = sev || "warn";

    var single = !!b.single;
    var useDays = single ? 1 : days;
    var freqLabel = single ? "single dose" : ("every " + h + " hours");
    var perDay = single ? 1 : 24 / h;
    var doses = single ? 1 : Math.max(1, Math.round(perDay * useDays)) + extraDoses;
    var name = meta.short || drugId;

    var unitDose = null, unitDoseIU = null, amt = "", totalMg = null;
    if (isIU) {
      var stepIU = b.iuStep || 500000;
      var baseIU = iuOverride != null ? iuOverride : Math.min(b.iuMax || 1e9, Math.round((b.iuPerKg * wt) / stepIU) * stepIU);
      var effIU = Math.round(baseIU * f);
      amt = formatIUConcise(effIU);
      unitDoseIU = effIU;
    } else {
      var useKg = kgOverride != null ? kgOverride : b.kg;
      var unit = useKg ? Math.min(b.max || 1e9, Math.round((useKg * wt) / 50) * 50) : b.mg;
      var mg = Math.round(unit * f);
      amt = (f === 1 && b.text) ? b.text : (mg >= 1000 ? parseFloat((mg / 1000).toFixed(3)) + " g" : formatMgConcise(mg));
      unitDose = mg;
      if (drugId === "penicillin" && b.rt === "IV") {
        unitDoseIU = Math.round(mg * (1000000 / 600));
      }
    }

    var line = name + " " + amt + " " + b.rt + " " + freqLabel + (single ? "" : " for " + useDays + (useDays === 1 ? " day" : " days"));
    if (av) { line = name + ": avoid at this kidney function"; unitDose = null; unitDoseIU = null; }
    else if (lv) { line = name + " " + b.rt + ": use the kidney-adjusted dose below, not the usual " + amt + " " + freqLabel; unitDose = null; unitDoseIU = null; }
    if (unitDose != null) totalMg = unitDose * doses;

    var countedTxt = "";
    if (extraDoses) {
      countedTxt = (drugId === "colistin") ? "Includes 9 MU loading dose." : ("Includes " + extraDoses + " extra loading doses.");
    }

    return {
      drugId: drugId, name: name, agent: meta.agent || name,
      status: av ? "avoid" : ((unitDose != null || unitDoseIU != null) ? "ok" : "check"),
      checkDose: (unitDose == null && unitDoseIU == null), avoid: av,
      doseSummary: line, doseAmountText: amt, route: b.rt, freqLabel: freqLabel, singleDose: single,
      perDay: perDay, days: useDays, totalDoses: doses,
      unitDoseMg: unitDose, unitDoseIU: unitDoseIU, doseUnit: unitDoseIU ? "IU" : "mg",
      totalMg: totalMg,
      poAlt: b.rt !== "PO" ? (b.po || "") : "",
      countedAt: countedTxt,
      monographText: "Standard adult hospital dose (" + b.src + ")" + (b.kg ? ", " + b.kg + " mg/kg" + (b.max ? " up to " + formatMgConcise(b.max) : "") : "") + (b.iuPerKg ? ", 75,000 IU/kg up to 4.5 MU" : "") + (b.note ? ". " + b.note : ""),
      adjustmentText: adj, adjustmentSeverity: sev, hepaticText: hep, crcl: crclVal,
      compQueries: compQueriesForRoute(drugId, b.rt),
      strengthBasis: cfg.strengthBasis || "first",
      notMarketedInIndia: !!cfg.notMarketedInIndia,
      availableRoutes: getDrugRoutes(drugId)
    };
  }

  function resolveDrugDose(drugId, patientInput, daysInput, deps) {
    var meta = (root.BC_SAFETY && root.BC_SAFETY.BY_ID && root.BC_SAFETY.BY_ID[drugId]) || { id: drugId, short: drugId, agent: drugId };
    var cfg = DRUG_MAP[drugId] || { doseCalc: null, abxSlug: drugId, defaultDays: 7, preferRoute: "IV", routes: ["IV"], compQueries: [meta.short || drugId] };
    var p = clonePatient(patientInput);
    var days = (daysInput != null && isFinite(parseInt(daysInput, 10)) && parseInt(daysInput, 10) >= 1)
      ? Math.min(90, parseInt(daysInput, 10))
      : getDrugDays(drugId);
    var availRoutes = getDrugRoutes(drugId);
    var chosenRoute = (deps && deps.route && availRoutes.indexOf(deps.route) !== -1) ? deps.route : getDrugRoute(drugId);

    var dc = (deps && deps.doseCalc) || root.SMD_DOSECALC;
    var engine = (deps && deps.engine) || (dc && dc.engine);
    var safety = (deps && deps.safety) || root.SMD_SAFETY;
    var rulesData = (deps && deps.rulesData) || _rulesCache;

    var drugObj = null;
    if (cfg.doseCalc) {
      if (rulesData) drugObj = findRuleByName(rulesData, cfg.doseCalc);
      if (!drugObj && dc && typeof dc.find === "function") drugObj = dc.find(cfg.doseCalc);
    }

    var renalFn = renalCrclCompute(p);
    var crclVal = renalFn ? renalFn.value : null;

    if (chosenRoute === "PO" && PO_BOOK[drugId]) {
      return bookResolve(drugId, PO_BOOK[drugId], meta, cfg, p, days, crclVal);
    }
    if (chosenRoute === "IV" && IV_BOOK[drugId]) {
      return bookResolve(drugId, IV_BOOK[drugId], meta, cfg, p, days, crclVal);
    }
    if (BOOK[drugId] && (BOOK[drugId].rt === chosenRoute || (!PO_BOOK[drugId] && !IV_BOOK[drugId]))) {
      return bookResolve(drugId, BOOK[drugId], meta, cfg, p, days, crclVal);
    }
    if (NON_BOOK_DOSES[drugId] && NON_BOOK_DOSES[drugId].rt === chosenRoute) {
      return bookResolve(drugId, NON_BOOK_DOSES[drugId], meta, cfg, p, days, crclVal);
    }

    var abxSlug = cfg.abxSlug || drugId;
    var extraRenal = null;
    if (safety && typeof safety.renalDoseFor === "function" && crclVal != null && crclVal < 60) {
      try { extraRenal = safety.renalDoseFor(abxSlug, meta.short || meta.agent, crclVal); } catch (e) {}
    }

    /* No dose-calc rule (fallback when rulesData not loaded) */
    if (!drugObj || !engine) {
      var monoLines = [];
      if (cfg.monographNote) monoLines.push(cfg.monographNote);
      if (extraRenal && extraRenal.dose) monoLines.push("Renal (" + crclVal + " mL/min): " + extraRenal.dose + (extraRenal.note ? " - " + extraRenal.note : ""));
      if (_monographCache[drugId]) monoLines.push(_monographCache[drugId]);
      if (!monoLines.length) monoLines.push("No weight/renal rule on file for this combination. Check StewardMD drug monograph before giving.");
      return {
        drugId: drugId,
        name: (meta && meta.short) || drugId,
        agent: (meta && meta.agent) || (meta && meta.short) || drugId,
        status: "check",
        checkDose: true,
        doseSummary: "Check dose",
        doseAmountText: "",
        route: chosenRoute,
        freqLabel: "",
        days: days,
        singleDose: false,
        perDay: 0,
        unitDoseMg: null,
        unitDoseIU: null,
        doseUnit: "mg",
        totalMg: null,
        poAlt: "",
        monographText: stripEmDash(monoLines.join(" ")),
        adjustmentText: (p.dialysis && p.dialysis !== "none")
          ? "Dialysis (" + p.dialysis + "): check renal/dialysis dosing in monograph."
          : (extraRenal && extraRenal.dose ? "Renal (CrCl " + crclVal + " mL/min): " + stripEmDash(extraRenal.dose) : ""),
        adjustmentSeverity: (extraRenal || (p.dialysis && p.dialysis !== "none") || p.childPugh) ? "warn" : "",
        hepaticText: p.childPugh ? "Liver Child-Pugh " + p.childPugh + ": check monograph." : "",
        crcl: crclVal,
        compQueries: compQueriesForRoute(drugId, chosenRoute),
        strengthBasis: cfg.strengthBasis || "first",
        notMarketedInIndia: !!cfg.notMarketedInIndia,
        availableRoutes: availRoutes
      };
    }

    var ep = toEnginePatient(p);
    var res = engine.compute(drugObj, ep);
    var candidates = [];

    (res.rows || []).forEach(function (r, idx) {
      var raw = r.row || r;
      candidates.push({
        kind: "perkg",
        idx: idx,
        ctx: raw.ctx || "",
        rt: raw.rt || "",
        d: raw.d || "",
        t: raw.t || "",
        note: raw.note || "",
        lines: r.lines || [],
        raw: raw,
        hasNumericDose: !!(r.lines && r.lines.length)
      });
    });

    (res.other || []).forEach(function (r, idx) {
      candidates.push({
        kind: r.fixed ? "fixed" : "text",
        idx: idx,
        ctx: r.ctx,
        rt: r.rt,
        d: r.d,
        t: r.t,
        note: r.note,
        lines: [],
        raw: r,
        hasNumericDose: !!extractFixedDoseMg(r)
      });
    });

    candidates.sort(function (a, b) {
      return scoreRowCandidate(b, chosenRoute) - scoreRowCandidate(a, chosenRoute);
    });

    var best = candidates[0] || null;
    if (!best) {
      return {
        drugId: drugId,
        name: meta.short || drugId,
        agent: meta.agent || meta.short || drugId,
        status: "check",
        checkDose: true,
        doseSummary: "Check dose",
        doseAmountText: "",
        route: chosenRoute,
        freqLabel: "",
        days: days,
        singleDose: false,
        perDay: 0,
        unitDoseMg: null,
        unitDoseIU: null,
        doseUnit: "mg",
        totalMg: null,
        poAlt: "",
        monographText: "No adult row returned. Check StewardMD monograph.",
        adjustmentText: "",
        adjustmentSeverity: "",
        hepaticText: "",
        crcl: crclVal,
        compQueries: compQueriesForRoute(drugId, chosenRoute),
        strengthBasis: cfg.strengthBasis || "first",
        notMarketedInIndia: !!cfg.notMarketedInIndia,
        availableRoutes: availRoutes
      };
    }

    var route = (availRoutes.indexOf(chosenRoute) !== -1) ? chosenRoute : cleanRoute(best.rt, best.d, chosenRoute);
    var freq = parseFreqPerDay(best.t, best.d);
    var isDailyDivided = false;
    var doseAmountText = "";
    var loMg = null, hiMg = null, baseUnitDoseMg = null, extraLoadDoses = 0, loadNoteTxt = "";
    var monographBasisText = stripEmDash((best.ctx ? best.ctx + ": " : "") + best.d + (best.t ? " (" + best.t + ")" : ""));

    if (best.kind === "perkg" && best.lines && best.lines.length) {
      // Pick main maintenance/per-dose line (prefer non-loading line when both loading & maintenance exist, or single line)
      var line = best.lines[0];
      for (var li = 0; li < best.lines.length; li++) {
        if (!/loading|initial/i.test(String(best.lines[li].label || ""))) {
          line = best.lines[li];
          break;
        }
      }
      isDailyDivided = /\/day\b/i.test(String(line.raw && line.raw.tm || "")) || /\/day\b|\/24\s*h/i.test(String(best.d || ""));
      // Note: ENGINE.compute already multiplied line.raw.lo/hi by patient weight!
      var rawLo = line.raw && line.raw.lo != null ? parseMassToMg(line.raw.lo, line.raw.u) : null;
      var rawHi = line.raw && line.raw.hi != null ? parseMassToMg(line.raw.hi, line.raw.u) : null;

      if (isDailyDivided) {
        // e.g. Gentamicin 3 mg/kg/day (=180 mg/day) in 3 divided doses -> 60 mg q8h
        var divisor = Math.max(1, Math.round(freq.perDay));
        loMg = rawLo != null ? rawLo / divisor : null;
        hiMg = rawHi != null ? rawHi / divisor : null;
        baseUnitDoseMg = hiMg || loMg;
        doseAmountText = hiMg && loMg
          ? (formatMgConcise(loMg) + "-" + formatMgConcise(hiMg))
          : (formatMgConcise(loMg || hiMg) + " per dose (" + stripEmDash(line.value || "") + "/day)");
      } else {
        loMg = rawLo;
        hiMg = rawHi;
        baseUnitDoseMg = loMg && hiMg ? Math.round((loMg + hiMg) / 2) : (hiMg || loMg);
        if (loMg && hiMg) {
          doseAmountText = formatMgConcise(loMg) + "-" + formatMgConcise(hiMg);
        } else {
          doseAmountText = stripEmDash(line.value || "");
          if (line.practical) doseAmountText += " (~" + stripEmDash(line.practical) + ")";
        }
      }
    } else {
      var fx = extractFixedDoseMg(best);
      if (fx) {
        isDailyDivided = !!fx.isDaily && freq.perDay > 1;
        loMg = isDailyDivided ? fx.loMg / Math.max(1, freq.perDay) : fx.loMg;
        hiMg = fx.hiMg != null ? (isDailyDivided ? fx.hiMg / Math.max(1, freq.perDay) : fx.hiMg) : null;
        extraLoadDoses = fx.extraDoses || 0;
        loadNoteTxt = fx.loadNote || "";
        // Standardize hospital adult dosing: for ranges like "1-2 g once daily", preserve monograph range "1-2 g"
        // and use upper adult dose (hiMg) or single dose (loMg) for unit counting so course vials/price cover the prescribed range.
        baseUnitDoseMg = hiMg || loMg;
        doseAmountText = fx.isDaily && isDailyDivided
          ? (formatMgConcise(loMg) + (hiMg ? "-" + formatMgConcise(hiMg) : "") + " per dose (" + fx.text + "/day)")
          : fx.text;
      } else {
        doseAmountText = stripEmDash(best.d || "");
      }
    }

    /* Apply renal / hepatic / dialysis adjustment */
    var adjParts = [];
    var adjSeverity = "";
    var effPerDay = freq.perDay;
    var effFreqLabel = freq.label;
    var effUnitDoseMg = baseUnitDoseMg;
    var effDoseAmountText = doseAmountText;
    var factor = 1;
    /* A kidney rule that changes the dose but cannot be turned into numbers (levels-only, dialysis,
       avoid) must replace the usual-dose headline, never sit under it (vancomycin at CrCl 28). */
    var renalChanged = false, renalQuant = false;

    if (p.dialysis && p.dialysis !== "none") {
      renalChanged = true;
      adjSeverity = "warn";
      var diaAdvice = (res.renal && res.renal.advice) || (drugObj.ren && drugObj.ren.dia) || (res.renal && res.renal.note) || "Check renal/dialysis monograph dosing.";
      adjParts.push(p.dialysis + ": " + stripEmDash(diaAdvice));
    } else if (res.renal && res.renal.band) {
      var band = res.renal.band;
      adjSeverity = band.avoid ? "bad" : "warn";
      renalChanged = true;
      if (band.avoid) {
        adjParts.push("Avoid in CrCl " + crclVal + " mL/min (" + band.src + "): " + stripEmDash(band.advice || ""));
      } else {
        if (band.factor && isFinite(band.factor) && band.factor > 0 && band.factor < 1) {
          factor = band.factor;
          renalQuant = true;
          effUnitDoseMg = baseUnitDoseMg ? Math.round(baseUnitDoseMg * factor) : null;
          if (loMg != null) {
            var adjLo = loMg * factor;
            var adjHi = hiMg != null ? hiMg * factor : null;
            effDoseAmountText = adjHi ? (formatMgConcise(adjLo) + "-" + formatMgConcise(adjHi)) : formatMgConcise(adjLo);
          }
        }
        if (band.every && isFinite(band.every) && band.every > 0) {
          effPerDay = 24 / band.every;
          effFreqLabel = "every " + band.every + " hours";
          renalQuant = true;
        }
        adjParts.push("Renal adjustment (CrCl " + crclVal + " mL/min, " + band.src + "): " + stripEmDash(band.advice || ""));
      }
    } else if (crclVal != null && crclVal < 60) {
      if (extraRenal && extraRenal.dose && !extraRenal.noChange) {
        renalChanged = true;
        adjSeverity = "warn";
        adjParts.push("Renal adjustment (CrCl " + crclVal + " mL/min): " + stripEmDash(extraRenal.dose) + (extraRenal.note ? " - " + stripEmDash(extraRenal.note) : ""));
      } else if (res.renal && res.renal.text && !/no dosage adjustment usually needed/i.test(res.renal.text)) {
        if (/\b(adjustment is required|reduce the dose|dose reduction|extend the interval|lower the dose|avoid|contraindicated|redose based on levels)/i.test(res.renal.text) &&
            !/\bno (renal |dose |dosage )?(adjustment|change|reduction)|not (required|needed|necessary)/i.test(res.renal.text)) renalChanged = true;
        adjSeverity = "warn";
        adjParts.push("Renal caution (CrCl " + crclVal + " mL/min): " + stripEmDash(res.renal.text));
      }
    }

    var hepaticText = "";
    if (p.childPugh && res.hepatic) {
      if (res.hepatic.cls && !res.hepatic.cls.none) {
        adjSeverity = res.hepatic.cls.avoid ? "bad" : (adjSeverity || "warn");
        hepaticText = "Child-Pugh " + p.childPugh + ": " + stripEmDash(res.hepatic.cls.advice || "adjust dose");
      } else if (res.hepatic.text && !/no adjustment/i.test(res.hepatic.text)) {
        adjSeverity = adjSeverity || "warn";
        hepaticText = "Liver (Child-Pugh " + p.childPugh + "): " + stripEmDash(res.hepatic.text);
      } else if (res.hepatic.noRule) {
        hepaticText = "Liver (Child-Pugh " + p.childPugh + "): no explicit hepatic band on file; monitor.";
      }
    }

    /* PO alternative from monograph if primary route is IV/IM */
    var poAlt = "";
    if (route !== "PO") {
      for (var ci = 0; ci < candidates.length; ci++) {
        var cand = candidates[ci];
        if (cand === best) continue;
        if (rowDisqualifyingScore(cand.ctx, cand.rt, cand.d) < -100) continue;
        var isPoOnly = /\b(po|oral)\b/i.test(String(cand.rt || "")) && !/\biv\b/i.test(String(cand.rt || ""));
        if (isPoOnly && cand.d) {
          poAlt = "PO alternative: " + stripEmDash(cand.d) + (cand.t && cand.d.indexOf(cand.t) === -1 ? " (" + stripEmDash(cand.t) + ")" : "");
          break;
        }
      }
    }

    var effDays = freq.singleDose ? 1 : days;
    var totalDoses = Math.max(1, Math.round(effPerDay * effDays)) + extraLoadDoses;
    var totalMg = effUnitDoseMg != null ? Math.round(effUnitDoseMg * totalDoses) : null;
    var durTxt = freq.singleDose ? "" : ("for " + days + (days === 1 ? " day" : " days"));
    var fullLine = effDoseAmountText
      ? ((meta.short || drugId) + " " + effDoseAmountText + " " + route + " " + effFreqLabel + (durTxt ? " " + durTxt : ""))
      : ((meta.short || drugId) + " " + route + " " + stripEmDash(best.d) + " " + durTxt);
    var countedAt = loadNoteTxt || "";
    if (renalChanged && !renalQuant) {
      fullLine = (meta.short || drugId) + " " + route + ": use the kidney-adjusted dose below" +
        (effDoseAmountText ? ", not the usual " + effDoseAmountText + " " + freq.label : "");
      effUnitDoseMg = null; totalMg = null;
    } else if (loMg != null && hiMg != null && hiMg !== loMg && effUnitDoseMg != null) {
      countedAt = (countedAt ? countedAt + " " : "") + "Vials and cost counted at the top dose, " + formatMgConcise(effUnitDoseMg) + " per dose.";
    }

    return {
      drugId: drugId,
      name: meta.short || drugId,
      agent: meta.agent || meta.short || drugId,
      status: res.avoid ? "avoid" : (effUnitDoseMg != null ? "ok" : "check"),
      checkDose: effUnitDoseMg == null,
      avoid: !!res.avoid,
      doseSummary: stripEmDash(fullLine),
      doseAmountText: stripEmDash(effDoseAmountText),
      route: route,
      freqLabel: effFreqLabel,
      singleDose: !!freq.singleDose,
      perDay: effPerDay,
      days: effDays,
      totalDoses: totalDoses,
      unitDoseMg: effUnitDoseMg,
      unitDoseIU: null,
      doseUnit: "mg",
      totalMg: totalMg,
      poAlt: stripEmDash(poAlt),
      countedAt: countedAt,
      monographText: monographBasisText,
      adjustmentText: adjParts.join(" | "),
      adjustmentSeverity: adjSeverity,
      hepaticText: stripEmDash(hepaticText),
      crcl: crclVal,
      compQueries: compQueriesForRoute(drugId, route),
      strengthBasis: cfg.strengthBasis || "first",
      notMarketedInIndia: !!cfg.notMarketedInIndia,
      availableRoutes: availRoutes
    };
  }

  function parseIUFromStr(str) {
    var s = String(str || "");
    var m = s.match(/(\d+(?:\.\d+)?)\s*(?:million\s*iu|miu|mu)\b/i);
    if (m) return parseFloat(m[1]) * 1000000;
    m = s.match(/(\d+(?:\.\d+)?)\s*(?:lac|lakh)\s*units?\b/i);
    if (m) return parseFloat(m[1]) * 100000;
    m = s.match(/(\d+(?:\.\d+)?)\s*(?:iu|units?)\b/i);
    if (m) return parseFloat(m[1]);
    return null;
  }

  function extractCandStrengthIU(cand) {
    if (!cand) return null;
    var v = parseIUFromStr(cand.composition);
    if (v && v > 0) return v;
    v = parseIUFromStr(cand.brand);
    if (v && v > 0) return v;
    v = parseIUFromStr(cand.pack || cand.form);
    if (v && v > 0) return v;
    return null;
  }

  /* Parse strength in mg from a Drug DB candidate (brand, composition, pack) */
  function extractCandStrengthMg(cand, rxCore, strengthBasis, formNorm, wantInj) {
    if (!cand) return null;
    var basis = strengthBasis || "first";
    if (cand.composition && rxCore && typeof rxCore.parseComposition === "function") {
      var parsed = rxCore.parseComposition(cand.composition);
      if (parsed && parsed.strengthsKnown && parsed.ingredients && parsed.ingredients.length) {
        var compVals = [];
        for (var ci = 0; ci < parsed.ingredients.length; ci++) {
          var ing = parsed.ingredients[ci];
          if (ing && ing.strength && ing.strength.unit === "mg" && ing.strength.value > 0) {
            compVals.push(ing.strength.value);
          }
        }
        if (compVals.length) {
          if (basis === "sum") {
            var sumC = 0;
            for (var sj = 0; sj < compVals.length; sj++) sumC += compVals[sj];
            return Math.round(sumC * 1e6) / 1e6;
          }
          return compVals[0];
        }
      }
    }

    var brandStr = String(cand.brand || "");
    var bVals = [], m;
    var re = /(\d+(?:\.\d+)?)\s*(mcg|ug|mg|gm|g)\b/gi;
    while ((m = re.exec(brandStr)) !== null) {
      var mv = parseMassToMg(parseFloat(m[1]), m[2]);
      if (mv != null && mv > 0) bVals.push(mv);
    }
    if (bVals.length) {
      if (basis === "sum") {
        var sumB = 0;
        for (var bj = 0; bj < bVals.length; bj++) sumB += bVals[bj];
        return Math.round(sumB * 1e6) / 1e6;
      }
      return bVals[0];
    }

    var ff = formNorm || (rxCore && rxCore.normalizeForm ? rxCore.normalizeForm(cand.form || "") : "");
    if ((ff === "tablet" || ff === "capsule") && rxCore && typeof rxCore.brandStrengths === "function") {
      var bs = rxCore.brandStrengths(brandStr, ff);
      var bareVals = [];
      for (var bi = 0; bi < bs.length; bi++) {
        if (bs[bi] && bs[bi].unit === "mg" && bs[bi].value > 0) bareVals.push(bs[bi].value);
      }
      if (bareVals.length) {
        if (basis === "sum") {
          var sumBare = 0;
          for (var bk = 0; bk < bareVals.length; bk++) sumBare += bareVals[bk];
          return Math.round(sumBare * 1e6) / 1e6;
        }
        return bareVals[0];
      }
    }

    if (wantInj) {
      var packSrc = String(cand.pack || cand.form || "");
      if (/\b(vial|injection|infusion|ampoule)\b/i.test(packSrc)) {
        var pVals = [];
        re.lastIndex = 0;
        while ((m = re.exec(packSrc)) !== null) {
          var pv = parseMassToMg(parseFloat(m[1]), m[2]);
          if (pv != null && pv > 0) pVals.push(pv);
        }
        if (pVals.length) {
          if (basis === "sum") {
            var sumP = 0;
            for (var pk = 0; pk < pVals.length; pk++) sumP += pVals[pk];
            return Math.round(sumP * 1e6) / 1e6;
          }
          return pVals[0];
        }
      }
    }
    return null;
  }

  function unitWordForForm(normForm, packUnit, cand) {
    var txt = String((cand && ((cand.pack || "") + " " + (cand.form || "") + " " + (cand.brand || ""))) || "").toLowerCase();
    if (packUnit === "sachet" || normForm === "sachet" || (normForm === "powder" && !/\b(injection|vial)\b/.test(txt)) || (/\b(sachet|granules|powder for oral|oral powder)\b/.test(txt) && !/\b(injection|vial)\b/.test(txt))) return "sachet";
    if (packUnit === "ampoule" || /\bampoule\b/.test(txt)) return "ampoule";
    if (packUnit === "vial" || /\bvial\b/.test(txt)) return "vial";
    if (/\bbottle\b/.test(txt) || normForm === "liquid") return "bottle";
    if (normForm === "injection" || /\b(injection|infusion|prefilled syringe)\b/.test(txt)) return "vial";
    if (packUnit === "tablet" || normForm === "tablet") return "tablet";
    if (packUnit === "capsule" || normForm === "capsule") return "capsule";
    return packUnit || "unit";
  }

  var INVALID_ROUTE_FORM_RE = /\b(eye|ear|ophthalm\w*|otic|nasal|vaginal|pessar\w*|ointment|cream|gel|lotion|topical|spray|inhaler|rotacap|respule|nebuli[sz]\w*|mouthwash|gargle|suppositor\w*|transdermal|patch|drops?)\b/i;

  /* Price a resolved drug dose against candidate Drug DB brands using SMD_RXCHOICE.courseCost. */
  function priceBrandsForDrug(doseRes, brands, rxCore) {
    var rxc = rxCore || root.SMD_RXCHOICE;
    var isNotMarketed = !!(doseRes && (doseRes.notMarketedInIndia || (DRUG_MAP[doseRes.drugId] && DRUG_MAP[doseRes.drugId].notMarketedInIndia)));
    if (isNotMarketed && (!Array.isArray(brands) || !brands.length)) {
      return { available: false, reason: "No Indian brand in Drug Database", options: [], cheapest: null, typical: null, typicalCost: null, defaultUnitsLabel: "" };
    }
    var useIU = !!(doseRes && doseRes.unitDoseIU > 0);
    var targetDose = useIU ? doseRes.unitDoseIU : (doseRes ? doseRes.unitDoseMg : null);
    if (!doseRes || doseRes.checkDose || !targetDose || targetDose <= 0 || !doseRes.totalDoses || !rxc || typeof rxc.courseCost !== "function") {
      return { available: false, reason: (doseRes && doseRes.checkDose) ? "Verify dose in monograph to price." : "Price unavailable", options: [], cheapest: null, typical: null, typicalCost: null, defaultUnitsLabel: "" };
    }
    if (!Array.isArray(brands) || !brands.length) {
      return { available: false, reason: "Price unavailable", options: [], cheapest: null, typical: null, typicalCost: null, defaultUnitsLabel: "" };
    }

    var wantInj = doseRes.route === "IV" || doseRes.route === "IM";
    var basis = doseRes.strengthBasis || (DRUG_MAP[doseRes.drugId] && DRUG_MAP[doseRes.drugId].strengthBasis) || "first";
    var scored = [];
    for (var i = 0; i < brands.length; i++) {
      var b = brands[i];
      if (!b || b.discontinued === 1 || b.discontinued === true || b.mrp == null || !isFinite(Number(b.mrp)) || Number(b.mrp) <= 0) continue;
      var formRaw = String(b.form || "");
      var packRaw = String(b.pack || "");
      var brandRaw = String(b.brand || "");
      var formTxt = (formRaw + " " + packRaw + " " + brandRaw).toLowerCase();
      if (INVALID_ROUTE_FORM_RE.test(formTxt)) continue;

      var formNorm = rxc.normalizeForm ? rxc.normalizeForm(formRaw || packRaw) : "";
      var isParenteral = (formNorm === "injection") || /\b(injection|inj|infusion|powder for injection|solution for infusion|vial|ampoule|prefilled syringe)\b/.test(formTxt);
      var isOral = (formNorm === "tablet" || formNorm === "capsule" || formNorm === "sachet" || formNorm === "powder" || formNorm === "liquid") ||
        /\b(tablet|capsule|syrup|suspension|sachet|granules|oral solution|oral powder|dry syrup|powder for oral)\b/.test(formTxt);

      // Route matching guard: never mix IV and Oral, and exclude non-IV procaine/benzathine combos for Penicillin G IV
      if (wantInj) {
        if (!isParenteral || /\b(tablet|capsule|syrup|suspension|sachet|granules|oral)\b/.test(formTxt)) continue;
        if (doseRes.drugId === "penicillin" && /\b(procaine|p\.p\.f|f\.p\.f|fortified|fort\.proc|bistrepen|strepto|longacillin|bpg)\b/i.test(brandRaw)) continue;
      } else {
        if (isParenteral || !isOral) continue;
        if (/\b(syrup|suspension|dry syrup|kid|paediatric|pediatric|junior)\b/i.test(formTxt)) continue;
      }

      var candStrength = useIU
        ? extractCandStrengthIU(b)
        : extractCandStrengthMg(b, rxc, basis, formNorm, wantInj);
      if (!candStrength || candStrength <= 0) continue;

      var perDoseUnitsRaw = targetDose / candStrength;
      if (useIU) {
        if (perDoseUnitsRaw > 9 || perDoseUnitsRaw < 0.24) continue;
      } else if (wantInj) {
        if (perDoseUnitsRaw > 6 || perDoseUnitsRaw < 0.24) continue;
      } else {
        if (perDoseUnitsRaw > 6 || perDoseUnitsRaw < 0.75) continue;
      }

      // Never round below prescribed dose (no under-dosing for either IV or Oral)
      var unitsPerDose = Math.max(1, Math.ceil(perDoseUnitsRaw));
      var exactMatch = Math.abs(perDoseUnitsRaw - Math.round(perDoseUnitsRaw)) < 0.03;
      var totalUnits = unitsPerDose * doseRes.totalDoses;
      var bForCost = b;
      var pack = rxc.parsePack ? (rxc.parsePack(b.pack) || rxc.parsePack(b.form)) : null;
      if (!pack && wantInj) {
        var mCountForm = String(b.pack || b.form || "").trim().match(/^(\d+)\s+(?:solution\s+for\s+infusion|powder\s+for\s+injection|injection|infusion)\b/i);
        if (mCountForm) {
          var cntUnits = parseInt(mCountForm[1], 10);
          if (cntUnits > 0) {
            pack = { units: cntUnits, unit: "vial" };
            bForCost = Object.assign({}, b, { pack: "vial of " + cntUnits + " Injection" });
          }
        }
      }
      if (!pack || !(pack.units > 0)) continue;

      var costRes;
      if (pack.unit === "g" || pack.unit === "mg" || pack.unit === "ml") {
        // Pack specifies single container mass/volume (e.g. "vial of 1.2 gm Injection", "bottle of 100 ml Infusion", "sachet of 8 gm Powder")
        var reqPacked = Math.round(totalUnits * pack.units * 1e6) / 1e6;
        costRes = rxc.courseCost(bForCost, { units: reqPacked, unit: pack.unit });
      } else {
        costRes = rxc.courseCost(bForCost, { units: totalUnits, unit: pack.unit });
      }
      if (!costRes || !isFinite(costRes.courseCost) || costRes.courseCost <= 0) continue;

      var uWord = unitWordForForm(formNorm, pack.unit, b);
      var strText = useIU ? formatIUConcise(candStrength) : formatMgConcise(candStrength);
      var unitsLabel;
      if (doseRes.drugId === "fosfomycin" && uWord === "sachet" && ((pack.unit === "mg" && pack.units === 8000) || (pack.unit === "g" && pack.units === 8)) && candStrength === 3000) {
        unitsLabel = totalUnits + " sachet" + (totalUnits === 1 ? "" : "s") + " of 8 g (3 g fosfomycin)";
      } else {
        unitsLabel = totalUnits + " " + uWord + (totalUnits === 1 ? "" : "s") +
          (strText ? " of " + strText : "") +
          (unitsPerDose > 1 ? " (" + unitsPerDose + " per dose)" : "");
      }

      scored.push({
        id: b.id,
        brand: b.brand,
        manufacturer: b.manufacturer || "",
        composition: b.composition || "",
        form: b.form || "",
        pack: b.pack || "",
        mrp: Number(b.mrp),
        strengthMg: useIU ? null : candStrength,
        strengthIU: useIU ? candStrength : null,
        unitsPerDose: unitsPerDose,
        exactMatch: exactMatch,
        totalUnits: totalUnits,
        unitsLabel: unitsLabel,
        courseCost: Math.round(costRes.courseCost * 100) / 100,
        wholePackCost: Math.round(costRes.wholePackCost * 100) / 100,
        packsRequired: costRes.packsRequired,
        _fromRelevance: !!b._fromRelevance
      });
    }

    if (!scored.length) {
      return { available: false, reason: isNotMarketed ? "No Indian brand in Drug Database" : "Price unavailable", options: [], cheapest: null, typical: null, typicalCost: null, defaultUnitsLabel: "" };
    }

    // Oral: never more than 2 tablets per dose when a higher strength exists; prefer exact divisor
    if (!wantInj) {
      var hasMaxTwo = scored.some(function (x) { return x.unitsPerDose <= 2; });
      if (hasMaxTwo) {
        scored = scored.filter(function (x) { return x.unitsPerDose <= 2; });
      }
      var hasExact = scored.some(function (x) { return x.exactMatch; });
      if (hasExact) {
        scored = scored.filter(function (x) { return x.exactMatch; });
      }
    }

    scored.sort(function (a, b) {
      return a.courseCost - b.courseCost || a.unitsPerDose - b.unitsPerDose || a.mrp - b.mrp;
    });

    var cheapest = scored[0];
    var relPool = scored.filter(function (x) { return !!x._fromRelevance; });
    var medPool = relPool.length >= 5
      ? relPool.slice().sort(function (a, b) { return a.courseCost - b.courseCost || a.mrp - b.mrp; })
      : scored;
    var mid = Math.floor(medPool.length / 2);
    var typicalOpt = medPool[mid];
    var medianCost = (medPool.length % 2 === 1)
      ? medPool[mid].courseCost
      : Math.round(((medPool[mid - 1].courseCost + medPool[mid].courseCost) / 2) * 100) / 100;

    return {
      available: true,
      options: scored.slice(0, 25),
      cheapest: cheapest,
      typical: typicalOpt,
      typicalCost: medianCost,
      defaultUnitsLabel: cheapest.unitsLabel
    };
  }

  function formatInr(v) {
    if (v == null || !isFinite(v)) return "";
    var n = Math.round(v);
    try { return "Rs " + n.toLocaleString("en-IN"); } catch (e) { return "Rs " + n; }
  }

  /* Async loader helpers */
  function ensureDoseRulesLoaded() {
    var dc = root.SMD_DOSECALC;
    /* smd_lazy_boot ON: the dose calculator group loads on first use, so ask the loader for it. */
    if ((!dc || typeof dc.load !== "function") && root.SMD_LAZY_BOOT && typeof root.SMD_LAZY_BOOT.load === "function") {
      return root.SMD_LAZY_BOOT.load("dose_calc").then(function () {
        if (!root.SMD_DOSECALC || typeof root.SMD_DOSECALC.load !== "function") throw new Error("Dose calculator unavailable");
        return ensureDoseRulesLoaded();
      });
    }
    if (!dc || typeof dc.load !== "function") return Promise.reject(new Error("Dose calculator unavailable"));
    state.loadingRules = true;
    return dc.load().then(function (data) {
      _rulesCache = data;
      state.loadingRules = false;
      state.rulesFailed = false;
      return data;
    }).catch(function (err) {
      state.loadingRules = false;
      state.rulesFailed = true;
      throw err;
    });
  }

  /* The course-cost engine (SMD_RXCHOICE) ships in the "rx" lazy-boot group with the Drugs and
     prescription screens; without it every drug read "Price unavailable" in the app. */
  function ensureRxChoiceLoaded() {
    if (root.SMD_RXCHOICE && typeof root.SMD_RXCHOICE.courseCost === "function") return Promise.resolve(true);
    if (root.SMD_LAZY_BOOT && typeof root.SMD_LAZY_BOOT.load === "function") {
      return root.SMD_LAZY_BOOT.load("rx").then(function () { return !!root.SMD_RXCHOICE; }, function () { return false; });
    }
    return Promise.resolve(false);
  }

  function compNameMatchesQuery(nm, qs) {
    var nl = String(nm || "").toLowerCase().trim();
    var q0 = String((qs && qs[0]) || "").toLowerCase().trim();
    if (!nl || !q0) return false;
    var qBase = q0.replace(/\s*\([^)]*\)/g, "").trim();
    if (qBase.indexOf("+") !== -1) {
      var qParts = qBase.split(/\s*\+\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
      var nParts = nl.replace(/\s*\([^)]*\)/g, "").split(/\s*\+\s*/).filter(Boolean);
      if (nParts.length !== qParts.length) return false;
      for (var i = 0; i < qParts.length; i++) {
        var stem = qParts[i].slice(0, Math.min(qParts[i].length, 7));
        if (nl.indexOf(stem) === -1) return false;
      }
      return true;
    }
    if (nl.indexOf("+") !== -1) return false;
    return nl.indexOf(qBase) === 0;
  }

  function fetchBrandsForDrug(drugId, compQueries, route) {
    var api = root.MEDAPI;
    if (!api || typeof api.composition !== "function") return Promise.resolve([]);
    var rt = route || getDrugRoute(drugId);
    var qs = compQueries || compQueriesForRoute(drugId, rt);
    var cacheKey = brandCacheKey(drugId, rt, qs);
    if (_compCache[cacheKey]) return Promise.resolve(_compCache[cacheKey]);

    var wantInj = (rt === "IV" || rt === "IM");
    var bqList = wantInj ? ["Injection", "Infusion"] : (drugId === "fosfomycin" ? [""] : ["Tablet", "Capsule"]);

    var exactFirst = Promise.resolve([]);
    if (typeof api.searchCompositions === "function") {
      exactFirst = Promise.all(qs.slice(0, 2).map(function (q) {
        return api.searchCompositions(q, 12).catch(function () { return null; });
      })).then(function (lists) {
        var names = [], seen = {};
        qs.forEach(function (q) { if (!seen[q.toLowerCase()]) { seen[q.toLowerCase()] = 1; names.push(q); } });
        lists.forEach(function (r) {
          var arr = (r && (r.results || r.compositions)) || [];
          arr.forEach(function (it) {
            var nm = typeof it === "string" ? it : (it && (it.composition || it.name));
            if (nm && !seen[nm.toLowerCase()] && names.length < 8 && compNameMatchesQuery(nm, qs)) {
              seen[nm.toLowerCase()] = 1;
              names.push(nm);
            }
          });
        });
        return names;
      });
    } else {
      exactFirst = Promise.resolve(qs.slice(0, 4));
    }

    return exactFirst.then(function (compNames) {
      var targets = compNames.slice(0, 4);
      var jobs = [];
      targets.forEach(function (cn, cIdx) {
        bqList.forEach(function (bq, bIdx) {
          if (cIdx >= 2 && bIdx > 0) return;
          var lim = bq ? 40 : 60;
          jobs.push(
            api.composition(cn, "price_asc", "all", lim, 0, bq || undefined)
              .then(function (res) { return { cn: cn, bq: bq, res: res }; })
              .catch(function () { return { cn: cn, bq: bq, res: null }; })
          );
        });
      });

      return Promise.all(jobs).then(function (hits) {
        var bestHit = null;
        var anyTotal = 0;
        hits.forEach(function (h) {
          var cnt = (h.res && h.res.brands) ? h.res.brands.length : 0;
          var tot = (h.res && h.res.total) ? Number(h.res.total) : cnt;
          if (tot > anyTotal) anyTotal = tot;
          if (cnt > 0 && (!bestHit || cnt > bestHit.cnt)) {
            bestHit = { cn: h.cn, bq: h.bq, cnt: cnt, total: tot };
          }
        });

        var extraJobs = [];
        if (!bestHit && bqList[0] !== "" && targets[0]) {
          extraJobs.push(
            api.composition(targets[0], "price_asc", "all", 40, 0)
              .then(function (res) { return { cn: targets[0], bq: "", res: res, rel: true }; })
              .catch(function () { return null; })
          );
        } else if (bestHit && bestHit.total > bestHit.cnt) {
          extraJobs.push(
            api.composition(bestHit.cn, "relevance", "all", 60, 0, bestHit.bq || undefined)
              .then(function (res) { return { cn: bestHit.cn, bq: bestHit.bq, res: res, rel: true }; })
              .catch(function () { return null; })
          );
        }

        return Promise.all(extraJobs).then(function (extraHits) {
          var merged = [], byKey = {};
          function ingest(hit, fromRel) {
            if (!hit || !hit.res || !Array.isArray(hit.res.brands)) return;
            var resComp = hit.res.composition || hit.cn || "";
            var allIncluded = hit.res.total != null && hit.res.total <= hit.res.brands.length;
            hit.res.brands.forEach(function (b) {
              var k = b.id || (b.brand + "|" + b.pack);
              var isRel = !!(fromRel || allIncluded);
              if (!byKey[k]) {
                var copy = Object.assign({}, b);
                if (!copy.composition && resComp) copy.composition = resComp;
                if (isRel) copy._fromRelevance = true;
                byKey[k] = copy;
                merged.push(copy);
              } else if (isRel) {
                byKey[k]._fromRelevance = true;
              }
            });
          }
          hits.forEach(function (h) { ingest(h, false); });
          extraHits.forEach(function (h) { ingest(h, true); });
          // Never cache an empty answer: a slow or failed request would pin "Price unavailable" for the session.
          if (merged.length) _compCache[cacheKey] = merged;
          return merged;
        });
      });
    }).catch(function () { return []; });
  }

  function fetchMonographIfNeeded(drugId, compQueries) {
    if (_monographCache[drugId]) return Promise.resolve(_monographCache[drugId]);
    var api = root.MEDAPI;
    var q = (compQueries && compQueries[0]) || drugId;
    if (!api || typeof api.structured !== "function") return Promise.resolve("");
    return api.structured(q).then(function (res) {
      var g = res && res.data && res.data.gold;
      var txt = (g && (g.dosage || g.renal_dosing || g.indications)) || "";
      if (txt) _monographCache[drugId] = stripEmDash(String(txt).slice(0, 260));
      return _monographCache[drugId] || "";
    }).catch(function () { return ""; });
  }

  /* Compute doses + pricing across current cart cleanly */
  function recomputeSync() {
    var list = state.drugIds || [];
    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      var days = getDrugDays(id);
      var rt = getDrugRoute(id);
      var doseRes = resolveDrugDose(id, state.patient, days, { route: rt });
      state.resultsByDrug[id] = doseRes;
      var cachedBrands = _compCache[brandCacheKey(id, doseRes.route, doseRes.compQueries)];
      if (cachedBrands) {
        state.priceStateByDrug[id] = priceForDrug(id, doseRes, cachedBrands);
      } else if (!state.priceStateByDrug[id]) {
        state.priceStateByDrug[id] = { loading: true, available: false, reason: "Loading prices...", options: [] };
      }
    }
  }

  function refreshAllAsync() {
    var seq = ++_renderReqSeq;
    recomputeSync();
    paint();
    var pRules = Promise.all([
      _rulesCache ? Promise.resolve(_rulesCache) : ensureDoseRulesLoaded().catch(function () { return null; }),
      ensureRxChoiceLoaded()
    ]);
    return pRules.then(function () {
      if (seq !== _renderReqSeq) return;
      recomputeSync();
      paint();
      var list = state.drugIds || [];
      return Promise.all(list.map(function (id) {
        var r = state.resultsByDrug[id] || {};
        var rt = r.route || getDrugRoute(id);
        var jobs = [];
        if (r.checkDose) {
          jobs.push(fetchMonographIfNeeded(id, r.compQueries).then(function () {
            if (seq === _renderReqSeq) {
              state.resultsByDrug[id] = resolveDrugDose(id, state.patient, getDrugDays(id), { route: getDrugRoute(id) });
            }
          }));
        }
        jobs.push(fetchBrandsForDrug(id, r.compQueries, rt).then(function (brands) {
          if (seq !== _renderReqSeq) return;
          var curDose = state.resultsByDrug[id];
          state.priceStateByDrug[id] = priceForDrug(id, curDose, brands);
        }));
        return Promise.all(jobs);
      })).then(function () {
        if (seq === _renderReqSeq) paint();
      });
    });
  }

  function computeTotals() {
    var list = state.drugIds || [];
    var minTotal = 0, typTotal = 0, selTotal = 0;
    var pricedCount = 0, unpricedCount = 0, hasSelection = false;
    var loadingAny = false;

    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      var ps = state.priceStateByDrug[id];
      if (!ps || ps.loading) { loadingAny = true; continue; }
      if (!ps.available || !ps.cheapest) { unpricedCount++; continue; }
      pricedCount++;
      minTotal += ps.cheapest.courseCost;
      typTotal += (ps.typicalCost != null ? ps.typicalCost : ps.cheapest.courseCost);
      var pickedId = state.selectedBrandByDrug[id];
      var pickedOpt = null;
      if (pickedId && ps.options) {
        for (var j = 0; j < ps.options.length; j++) {
          if (String(ps.options[j].id) === String(pickedId)) { pickedOpt = ps.options[j]; break; }
        }
      }
      if (pickedOpt) { hasSelection = true; selTotal += pickedOpt.courseCost; }
      else selTotal += ps.cheapest.courseCost;
    }

    return {
      loadingAny: loadingAny,
      pricedCount: pricedCount,
      unpricedCount: unpricedCount,
      minTotal: Math.round(minTotal * 100) / 100,
      typTotal: Math.round(typTotal * 100) / 100,
      selTotal: Math.round(selTotal * 100) / 100,
      hasSelection: hasSelection
    };
  }

  function activeHazards(drugIds) {
    try {
      if (root.BC_ENGINE && typeof root.BC_ENGINE.hazards === "function") {
        var h = root.BC_ENGINE.hazards(drugIds || [], []);
        return (h && h.hazards) || [];
      }
    } catch (e) {}
    return [];
  }

  function toastMsg(msg) {
    state.lastToastText = String(msg || "");
    try { if (root.toast) root.toast(state.lastToastText); } catch (e) {}
    paintFooterStatus();
  }

  function findPickedOpt(drugId, ps) {
    var pickedId = state.selectedBrandByDrug[drugId];
    if (pickedId && ps && ps.options) {
      for (var j = 0; j < ps.options.length; j++) {
        if (String(ps.options[j].id) === String(pickedId)) return ps.options[j];
      }
    }
    return null;
  }

  function cardPriceLines(ps, pickedOpt) {
    if (!ps || !ps.available || !ps.cheapest) return null;
    if (pickedOpt) {
      return {
        primary: "Selected: " + formatInr(pickedOpt.courseCost) + " (" + pickedOpt.brand + ") · Typical " + formatInr(ps.typicalCost),
        secondary: pickedOpt.unitsLabel + " · Cheapest: " + formatInr(ps.cheapest.courseCost) + " (" + ps.cheapest.brand + ")"
      };
    }
    return {
      primary: "Cheapest: " + formatInr(ps.cheapest.courseCost) + " (" + ps.cheapest.brand + ") · Typical " + formatInr(ps.typicalCost),
      secondary: ps.cheapest.unitsLabel + (ps.cheapest.pack ? " · " + ps.cheapest.pack : "") + (ps.cheapest.manufacturer ? " · " + ps.cheapest.manufacturer : "")
    };
  }

  /* Convert BugCompass Rx row into exact icu.js STATE.treatment shape */
  function buildIcuTreatmentItems() {
    var list = state.drugIds || [];
    var items = [];
    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      var dr = state.resultsByDrug[id] || resolveDrugDose(id, state.patient, getDrugDays(id), { route: getDrugRoute(id) });
      items.push({
        name: dr.name,
        dose: dr.checkDose ? "Check monograph" : (dr.doseAmountText || ""),
        route: dr.route || "IV",
        freq: dr.freqLabel || "",
        cat: "abx"
      });
    }
    return items;
  }

  function applyToPatientTarget(target) {
    if (!target) return;
    if (target.patient) {
      state.patient = clonePatient(Object.assign({}, state.patient, target.patient, { sourceLabel: target.label || "" }));
      recomputeSync();
    }
    var items = buildIcuTreatmentItems();
    var res = null;
    try {
      if (root.ICU && typeof root.ICU.addTreatmentItems === "function") {
        res = root.ICU.addTreatmentItems(target, items);
      }
    } catch (e) { res = null; }
    state.patientPickerOpen = false;
    state.lastUndo = res && res.undo ? res.undo : null;
    paint();
    haptic("success");
    var who = target.label || "patient";
    toastMsg("Added " + items.length + " antibiotic" + (items.length === 1 ? "" : "s") + " to " + who);
  }

  function buildCopyText() {
    var list = state.drugIds || [];
    var p = state.patient;
    var lines = [];
    lines.push("BugCompass Prescription (" + formatSummaryChipsText(p, null) + ")");
    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      var dr = state.resultsByDrug[id] || resolveDrugDose(id, p, getDrugDays(id), { route: getDrugRoute(id) });
      var ps = state.priceStateByDrug[id];
      if (!dr) continue;
      var line = (i + 1) + ". " + dr.doseSummary;
      if (dr.adjustmentText) line += " [" + dr.adjustmentText + "]";
      if (ps && ps.available && ps.cheapest) {
        var opt = findPickedOpt(id, ps) || ps.cheapest;
        line += " | " + opt.unitsLabel + " | " + formatInr(opt.courseCost) + " (" + opt.brand + ") to " + formatInr(ps.typicalCost) + " typical";
      } else {
        line += " | " + ((ps && ps.reason === "No Indian brand in Drug Database") ? "No Indian brand in Drug Database" : "Price unavailable");
      }
      lines.push(stripEmDash(line));
    }
    var tot = computeTotals();
    if (tot.pricedCount > 0) {
      if (tot.hasSelection) {
        lines.push("Selected total course cost: " + formatInr(tot.selTotal) + " (Range " + formatInr(tot.minTotal) + " - " + formatInr(tot.typTotal) + ")" + (tot.unpricedCount ? " (excludes unpriced items)" : ""));
      } else {
        lines.push("Estimated total course cost: " + formatInr(tot.minTotal) + " - " + formatInr(tot.typTotal) + (tot.unpricedCount ? " (excludes unpriced items)" : ""));
      }
    }
    lines.push(SAFETY_LINE);
    return lines.join("\n");
  }

  /* Build Rx table HTML appended to the BugCompass battle report card style */
  function buildRxReportHtmlAsync() {
    var list = state.drugIds || [];
    var p = state.patient;
    var tot = computeTotals();
    var rowsHtml = list.map(function (id) {
      var dr = state.resultsByDrug[id] || resolveDrugDose(id, p, getDrugDays(id), { route: getDrugRoute(id) });
      var ps = state.priceStateByDrug[id] || {};
      var opt = (ps.available && ps.cheapest) ? (findPickedOpt(id, ps) || ps.cheapest) : null;
      var units = opt ? opt.unitsLabel : "-";
      var cost = opt
        ? (formatInr(opt.courseCost) + " (" + esc(opt.brand) + ") - " + formatInr(ps.typicalCost) + " typical")
        : ((ps.reason === "No Indian brand in Drug Database") ? "No Indian brand in Drug Database" : "Price unavailable");
      return "<tr>" +
        "<td><b>" + esc(dr.name) + "</b>" + (dr.checkDose ? ' <span class="bcr-aw bcr-aw-W">Check dose</span>' : "") + "</td>" +
        "<td>" + esc(dr.doseSummary) +
          (dr.poAlt ? "<br><small>" + esc(dr.poAlt) + "</small>" : "") +
          (dr.adjustmentText ? "<br><small style=\"color:#92620a\"><b>" + esc(dr.adjustmentText) + "</b></small>" : "") +
        "</td>" +
        "<td>" + esc(units) + "</td>" +
        "<td>" + cost + "</td>" +
      "</tr>";
    }).join("");

    var rxSection = '<div class="bcr-rx-box">' +
      '<div class="bcr-rx-h">Antibiotic prescription summary</div>' +
      '<div class="bcr-rx-pt">Patient parameters: ' + esc(formatSummaryChipsText(p, null)) + '</div>' +
      '<table class="bcr-rx-tbl"><thead><tr><th>Drug</th><th>Regimen</th><th>Units</th><th>Course cost</th></tr></thead>' +
      '<tbody>' + rowsHtml + '</tbody></table>' +
      '<div class="bcr-rx-tot">' + (tot.pricedCount > 0 ? ('Estimated total: ' + esc(formatInr(tot.minTotal)) + ' - ' + esc(formatInr(tot.typTotal))) : 'Estimated total: Price unavailable') + '</div>' +
      '<div class="bcr-rx-safe">' + esc(SAFETY_LINE) + '</div>' +
    '</div>';

    var extraCss = ".bcr-rx-box{margin-top:12px;border:1px solid #d5e0e4;border-radius:10px;padding:10px;background:#ffffff}" +
      ".bcr-rx-h{font-size:13px;font-weight:800;color:#071318;margin-bottom:3px}" +
      ".bcr-rx-pt{font-size:11px;color:#475569;margin-bottom:8px}" +
      ".bcr-rx-tbl{width:100%;border-collapse:collapse;font-size:11px}" +
      ".bcr-rx-tbl th,.bcr-rx-tbl td{border-top:1px solid #e2e8f0;padding:5px 6px;text-align:left;vertical-align:top}" +
      ".bcr-rx-tbl th{font-weight:700;color:#0D1D23;background:#F4F8F9}" +
      ".bcr-rx-tot{margin-top:8px;font-size:12px;font-weight:800;color:#0E6E63}" +
      ".bcr-rx-safe{margin-top:4px;font-size:10px;color:#475569}";

    var baseP = (root.BC_UI && typeof root.BC_UI.buildBattleReportHtmlAsync === "function")
      ? root.BC_UI.buildBattleReportHtmlAsync()
      : Promise.resolve('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>BugCompass Prescription</title><style></style></head><body><div class="bcr-card"></div></body></html>');

    return baseP.then(function (html) {
      html = html.replace("</style>", extraCss + "</style>");
      if (html.indexOf('<div class="bcr-foot">') !== -1) {
        return html.replace('<div class="bcr-foot">', rxSection + '<div class="bcr-foot">');
      }
      return html.replace("</body>", rxSection + "</body>");
    });
  }

  /* ---------------------------------------------------------------- CSS --- */
  function ensureCss() {
    var doc = root.document;
    if (!doc || !doc.head || doc.getElementById("bc-rx-css")) return;
    var s = doc.createElement("style");
    s.id = "bc-rx-css";
    s.textContent = [
      ".bc-rx-dlg{--rx-bg:#F4F8F9;--rx-panel:#FFFFFF;--rx-ink:#071318;--rx-ink2:#0D1D23;--rx-mut:#4B636E;--rx-line:#D5E0E4;--rx-acc:#0E6E63;--rx-acc-s:#E3F1EE;--rx-warn:#925808;--rx-warn-s:#FEF3DB;--rx-warn-b:#E8C987;--rx-bad:#AB1C2C;--rx-bad-s:#FBE7E9;--rx-bad-b:#EFA9B1;--rx-track:rgba(7,19,24,0.06);--rx-f:-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif}",
      "body.dark .bc-rx-dlg,body.v3-dark .bc-rx-dlg{--rx-bg:#071318;--rx-panel:#0D1D23;--rx-ink:#EDF4F5;--rx-ink2:#C7D8DD;--rx-mut:#8EA4AE;--rx-line:#1D323A;--rx-acc:#42CDB5;--rx-acc-s:#113630;--rx-warn:#F4C35C;--rx-warn-s:#2A210D;--rx-warn-b:#634C1A;--rx-bad:#FF8882;--rx-bad-s:#301518;--rx-bad-b:#6B2A31;--rx-track:rgba(255,255,255,0.09)}",
      "dialog.bc-rx-dlg,dialog.bc-rx-dlg:modal{position:fixed;inset:0;margin:0;padding:0;width:100%;max-width:none;height:100%;max-height:none;box-sizing:border-box;border:0;background:var(--rx-bg);color:var(--rx-ink);font:15px/1.45 var(--rx-f);display:flex;flex-direction:column;overflow:hidden;z-index:12700}",
      ".bc-rx-dlg :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline:2px solid var(--rx-acc);outline-offset:2px}",
      ".bc-rx-dlg button:focus:not(:focus-visible){outline:none}",
      ".bc-rx-dlg:not([open]){display:none}",
      ".bc-rx-dlg::backdrop{background:rgba(7,19,24,0.52)}",
      "@keyframes bcRxIn{from{transform:translateY(28px);opacity:.6}to{transform:translateY(0);opacity:1}}",
      ".bc-rx-dlg[open]{animation:bcRxIn 260ms cubic-bezier(.22,1,.36,1)}",
      "@media (prefers-reduced-motion:reduce){.bc-rx-dlg[open]{animation:none}.bc-rx-num-tick{animation:none}}",
      "@keyframes bcRxTick{0%{opacity:.55}100%{opacity:1}}",
      ".bc-rx-num-tick{animation:bcRxTick 160ms ease-out}",
      ".bc-rx-top{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 10px;background:var(--rx-panel);border-bottom:1px solid var(--rx-line)}",
      ".bc-rx-back{min-height:44px;min-width:68px;padding:0 8px;border:0;border-radius:10px;background:transparent;color:var(--rx-acc);font:600 15px var(--rx-f);display:inline-flex;align-items:center;gap:4px;cursor:pointer;text-align:left}",
      ".bc-rx-back:active{opacity:.65}",
      ".bc-rx-title-wrap{flex:1;min-width:0;text-align:center}",
      ".bc-rx-title{margin:0;font:700 16.5px/1.2 var(--rx-f);color:var(--rx-ink);letter-spacing:-.01em}",
      ".bc-rx-sub{font:500 11.5px/1.3 var(--rx-f);color:var(--rx-mut)}",
      ".bc-rx-head{flex:none;background:var(--rx-panel);border-bottom:1px solid var(--rx-line);padding:8px 14px}",
      ".bc-rx-chipbar{width:100%;min-height:44px;padding:8px 12px;border:1px solid var(--rx-line);border-radius:12px;background:var(--rx-bg);color:var(--rx-ink);font:600 13.5px/1.35 var(--rx-f);display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;cursor:pointer;font-variant-numeric:tabular-nums}",
      ".bc-rx-chipbar:hover,.bc-rx-chipbar:focus-visible{border-color:var(--rx-acc);outline:none}",
      ".bc-rx-chipbar-lbl{flex:1;min-width:0}",
      ".bc-rx-chipbar-edit{flex:none;color:var(--rx-acc);font:600 12.5px var(--rx-f);white-space:nowrap}",
      ".bc-rx-editor{margin-top:8px;padding:12px;border:1px solid var(--rx-line);border-radius:12px;background:var(--rx-bg);display:flex;flex-direction:column;gap:10px}",
      ".bc-rx-ed-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}",
      "@media (max-width:360px){.bc-rx-ed-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}",
      ".bc-rx-fld{display:flex;flex-direction:column;gap:4px;min-width:0}",
      ".bc-rx-fld label,.bc-rx-fld-lbl{font:600 11.5px var(--rx-f);color:var(--rx-mut)}",
      ".bc-rx-in{width:100%;box-sizing:border-box;min-height:44px;padding:8px 10px;border:1px solid var(--rx-line);border-radius:10px;background:var(--rx-panel);color:var(--rx-ink);font:600 16px/1.2 var(--rx-f);font-variant-numeric:tabular-nums}",
      ".bc-rx-in:focus{outline:none;box-shadow:none;border-color:color-mix(in srgb,var(--rx-ink) 32%,var(--rx-line))}",
      ".bc-rx-seg{display:flex;background:var(--rx-track);border-radius:10px;padding:3px;gap:3px}",
      ".bc-rx-seg button{flex:1;min-height:40px;padding:4px 6px;border:0;border-radius:7px;background:transparent;color:var(--rx-ink2);font:600 13px var(--rx-f);cursor:pointer;white-space:nowrap}",
      ".bc-rx-seg button[aria-pressed=true]{background:var(--rx-panel);color:var(--rx-ink);border:1px solid var(--rx-line)}",
      ".bc-rx-body{flex:1;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:12px 14px 20px;display:flex;flex-direction:column;gap:10px}",
      ".bc-rx-safety-top{border:1px solid var(--rx-line);border-radius:10px;background:var(--rx-panel);padding:9px 12px;font:600 12.5px/1.4 var(--rx-f);color:var(--rx-ink2)}",
      ".bc-rx-haz{border:1px solid var(--rx-bad-b);background:var(--rx-bad-s);color:var(--rx-bad);border-radius:10px;padding:9px 12px;font:500 12.5px/1.4 var(--rx-f)}",
      ".bc-rx-haz.warn{border-color:var(--rx-warn-b);background:var(--rx-warn-s);color:var(--rx-warn)}",
      ".bc-rx-card{background:var(--rx-panel);border:1px solid var(--rx-line);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px}",
      ".bc-rx-card-top{display:flex;align-items:center;gap:10px}",
      ".bc-rx-av{flex:none;width:40px;height:40px;display:flex;align-items:center;justify-content:center}",
      ".bc-rx-card-titles{flex:1;min-width:0}",
      ".bc-rx-drug-name{font:700 16px/1.25 var(--rx-f);color:var(--rx-ink)}",
      ".bc-rx-drug-sub{font:500 12px/1.3 var(--rx-f);color:var(--rx-mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".bc-rx-badge{flex:none;padding:3px 8px;border-radius:6px;font:700 11px var(--rx-f);background:var(--rx-warn-s);color:var(--rx-warn);border:1px solid var(--rx-warn-b)}",
      ".bc-rx-badge.bad{background:var(--rx-bad-s);color:var(--rx-bad);border-color:var(--rx-bad-b)}",
      ".bc-rx-dose{font:700 16.5px/1.35 var(--rx-f);color:var(--rx-ink);font-variant-numeric:tabular-nums}",
      ".bc-rx-po{font:500 12.5px/1.4 var(--rx-f);color:var(--rx-mut)}",
      ".bc-rx-mono{font:500 12.5px/1.4 var(--rx-f);color:var(--rx-ink2);background:var(--rx-bg);border-radius:8px;padding:7px 9px}",
      ".bc-rx-adj{font:600 12.5px/1.4 var(--rx-f);color:var(--rx-warn);background:var(--rx-warn-s);border:1px solid var(--rx-warn-b);border-radius:9px;padding:7px 10px}",
      ".bc-rx-adj.bad{color:var(--rx-bad);background:var(--rx-bad-s);border-color:var(--rx-bad-b)}",
      ".bc-rx-ctrl-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;border-top:1px solid var(--rx-line);flex-wrap:wrap}",
      ".bc-rx-days-grp{display:inline-flex;align-items:center;gap:6px}",
      ".bc-rx-step{min-width:44px;min-height:44px;border:1px solid var(--rx-line);border-radius:10px;background:var(--rx-bg);color:var(--rx-ink);font:700 17px var(--rx-f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center}",
      ".bc-rx-days-in{width:56px;min-height:44px;text-align:center;border:1px solid var(--rx-line);border-radius:10px;background:var(--rx-bg);color:var(--rx-ink);font:600 16px var(--rx-f);font-variant-numeric:tabular-nums}",
      ".bc-rx-units{font:600 13px/1.35 var(--rx-f);color:var(--rx-ink2);font-variant-numeric:tabular-nums}",
      ".bc-rx-price-btn{width:100%;min-height:44px;padding:9px 11px;border:1px solid var(--rx-line);border-radius:10px;background:var(--rx-bg);color:var(--rx-ink);text-align:left;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;font-variant-numeric:tabular-nums}",
      ".bc-rx-price-btn:hover,.bc-rx-price-btn:focus-visible{border-color:var(--rx-acc);outline:none}",
      ".bc-rx-price-main{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".bc-rx-price-main b{font:700 13.5px/1.3 var(--rx-f);color:var(--rx-acc)}",
      ".bc-rx-price-main small{font:500 12px/1.3 var(--rx-f);color:var(--rx-mut)}",
      ".bc-rx-price-chg{flex:none;font:600 12px var(--rx-f);color:var(--rx-acc)}",
      ".bc-rx-skel{height:14px;border-radius:6px;background:var(--rx-track)}",
      ".bc-rx-sheet-box{background:var(--rx-panel);border:1px solid var(--rx-acc);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px}",
      ".bc-rx-sheet-h{display:flex;align-items:center;justify-content:space-between;gap:8px}",
      ".bc-rx-sheet-h b{font:700 14.5px var(--rx-f)}",
      ".bc-rx-list-btn{width:100%;min-height:44px;padding:9px 10px;border:1px solid var(--rx-line);border-radius:10px;background:var(--rx-bg);color:var(--rx-ink);text-align:left;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;font:600 13px/1.35 var(--rx-f)}",
      ".bc-rx-list-btn.on{border-color:var(--rx-acc);background:var(--rx-acc-s)}",
      ".bc-rx-list-btn small{display:block;font:500 11.5px var(--rx-f);color:var(--rx-mut)}",
      ".bc-rx-verify{font-size:11.5px;line-height:1.35;color:var(--rx-mut);text-align:center;margin-top:-2px}",
      ".bc-rx-foot{flex:none;background:var(--rx-panel);border-top:1px solid var(--rx-line);padding:10px 14px calc(12px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:8px}",
      ".bc-rx-tot-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-variant-numeric:tabular-nums}",
      ".bc-rx-tot-row span{font:600 12.5px var(--rx-f);color:var(--rx-mut)}",
      ".bc-rx-tot-row b{font:700 15px var(--rx-f);color:var(--rx-ink);white-space:nowrap}",
      ".bc-rx-tot-sub{text-align:right;font:500 12px var(--rx-f);color:var(--rx-mut);font-variant-numeric:tabular-nums;margin-top:1px}",
      ".bc-rx-acts{display:grid;grid-template-columns:1fr 48px 48px;gap:8px}",
      ".bc-rx-allbrands{width:100%;min-height:44px;margin-top:6px;border:1px dashed var(--rx-line);border-radius:10px;background:transparent;color:var(--rx-acc);font:600 13.5px var(--rx-f);cursor:pointer}",
      ".bc-rx-pri svg{width:18px;height:18px;flex:none}.bc-rx-ic{padding:0}.bc-rx-ic svg{width:20px;height:20px}",
      ".bc-rx-pri:active,.bc-rx-btn:active,.bc-rx-edit:active,.bc-rx-step:active{transform:scale(.96)}",
      ".bc-rx-btn,.bc-rx-pri,.bc-rx-edit,.bc-rx-step{transition:transform .12s cubic-bezier(.23,1,.32,1),background-color .15s ease}",
      ".bc-rx-dlg .bc-rx-title:focus,.bc-rx-dlg .bc-rx-title:focus-visible{outline:none!important;box-shadow:none!important}",
      ".bc-rx-top-r{min-width:68px;display:flex;justify-content:flex-end}",
      ".bc-rx-edit{width:40px;height:40px;border:0;border-radius:50%;background:var(--rx-bg);color:var(--rx-acc);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
      ".bc-rx-edit.on{background:var(--rx-acc);color:#fff}body.dark .bc-rx-edit.on,body.v3-dark .bc-rx-edit.on{color:#071318}",
      ".bc-rx-edit svg{width:19px;height:19px}",
      ".bc-rx-card-top .bc-rx-days-grp{margin-left:auto;flex:none;display:inline-flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--rx-line);border-radius:999px;background:var(--rx-bg)}",
      ".bc-rx-card-top .bc-rx-step{min-width:32px;min-height:32px;width:32px;height:32px;padding:0;border:0;border-radius:50%;background:transparent;font:600 18px/1 var(--rx-f);color:var(--rx-acc);position:relative}",
      ".bc-rx-card-top .bc-rx-step::after{content:'';position:absolute;inset:-6px}",
      ".bc-rx-days-box{display:inline-flex;align-items:baseline;gap:1px;font:600 14px var(--rx-f);color:var(--rx-ink)}",
      ".bc-rx-days-box span{font-size:12px;color:var(--rx-mut)}",
      ".bc-rx-card-top .bc-rx-days-in{width:26px;min-height:28px;padding:0;border:0;background:transparent;text-align:right;font:700 15px var(--rx-f);-moz-appearance:textfield}",
      ".bc-rx-card-top .bc-rx-days-in::-webkit-outer-spin-button,.bc-rx-card-top .bc-rx-days-in::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}",
      ".bc-rx-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}",
      ".bc-rx-dparts{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px}",
      ".bc-rx-dz{font:700 22px/1.1 var(--rx-f);color:var(--rx-ink);letter-spacing:-.01em}",
      ".bc-rx-dp{font:600 13.5px/1 var(--rx-f);color:var(--rx-ink2);padding:5px 9px;border-radius:999px;background:var(--rx-bg);border:1px solid var(--rx-line)}",
      ".bc-rx-dose-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}",
      ".bc-rx-dose-row .bc-rx-dose{flex:1;min-width:140px}",
      ".bc-rx-rseg{flex:none;display:inline-flex;align-items:center;background:var(--rx-track);border-radius:10px;padding:3px;gap:4px}",
      ".bc-rx-rseg button{position:relative;min-width:44px;min-height:36px;padding:4px 10px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--rx-ink2);font:600 12.5px/1 var(--rx-f);cursor:pointer;white-space:nowrap;transition:transform 140ms cubic-bezier(.23,1,.32,1),background-color 140ms ease}",
      ".bc-rx-rseg button::after{content:'';position:absolute;inset:-4px -1px}",
      ".bc-rx-rseg button:active{transform:scale(.97)}",
      ".bc-rx-rseg button[aria-pressed=true]{background:var(--rx-panel);color:var(--rx-ink);border-color:var(--rx-line)}",
      ".bc-rx-rseg-only{flex:none;display:inline-flex;align-items:center;min-height:30px;padding:4px 10px;border-radius:8px;background:var(--rx-bg);border:1px solid var(--rx-line);color:var(--rx-ink2);font:600 12.5px/1 var(--rx-f);white-space:nowrap}",
      "@media (prefers-reduced-motion:reduce){.bc-rx-pri:active,.bc-rx-btn:active,.bc-rx-edit:active,.bc-rx-step:active,.bc-rx-rseg button:active{transform:none}.bc-rx-rseg button{transition:none}}",
      ".bc-rx-btn,.bc-rx-pri{min-height:44px;padding:8px 10px;border-radius:10px;font:600 13.5px var(--rx-f);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap}",
      ".bc-rx-pri{border:1px solid var(--rx-acc);background:var(--rx-acc);color:#fff}",
      "body.dark .bc-rx-pri,body.v3-dark .bc-rx-pri{color:#071318}",
      ".bc-rx-btn{border:1px solid var(--rx-line);background:var(--rx-bg);color:var(--rx-ink)}",
      ".bc-rx-toast{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:10px;background:var(--rx-acc-s);border:1px solid var(--rx-acc);color:var(--rx-ink);font:600 12.5px var(--rx-f)}",
      ".bc-rx-undo{min-height:44px;padding:0 10px;border:0;border-radius:8px;background:var(--rx-panel);color:var(--rx-acc);font:700 13px var(--rx-f);cursor:pointer}",
      ".bc-rx-empty{text-align:center;padding:24px 12px;color:var(--rx-mut);font:500 14px var(--rx-f)}"
    ].join("");
    doc.head.appendChild(s);
  }

  function ensureDialog() {
    var doc = root.document;
    if (!doc || !doc.body) return null;
    ensureCss();
    if (_dialogEl && _dialogEl.parentNode) return _dialogEl;
    _dialogEl = doc.getElementById("bcRxDlg");
    if (!_dialogEl) {
      _dialogEl = doc.createElement("dialog");
      _dialogEl.id = "bcRxDlg";
      _dialogEl.className = "bc-rx-dlg";
      _dialogEl.setAttribute("aria-labelledby", "bcRxTitle");
      doc.body.appendChild(_dialogEl);
      bindDialogEvents(_dialogEl);
    }
    return _dialogEl;
  }

  /* Update DOM outputs in place when editing inputs/days without replacing focused inputs */
  function paintHeaderChipText() {
    if (!_dialogEl) return;
    var el = _dialogEl.querySelector("#bcRxChipLbl");
    if (el) el.textContent = formatSummaryChipsText(state.patient, defaultDaysSummary(state.drugIds, state.daysByDrug));
    var crEl = _dialogEl.querySelector("#bcRxCrclVal");
    if (crEl) {
      var rf = renalCrclCompute(state.patient);
      crEl.textContent = rf ? ("Estimated CrCl: " + rf.value + " mL/min (" + rf.how + ")") : "Kidneys assumed normal (enter SCr mg/dL to compute CrCl)";
    }
  }

  /* Owner sketch 2026-12-14: icon controls, dose split into its parts, compact days stepper. */
  var RX_IC = {
    pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 11H5v9h14v-9h-1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>'
  };
  function routeLabel(rt) {
    return rt === "PO" ? "Oral" : rt;
  }

  function renderRouteSwitchHtml(drugId, dr) {
    var avail = getDrugRoutes(drugId);
    var cur = (dr && dr.route) || getDrugRoute(drugId);
    if (avail.length <= 1) {
      var onlyRt = avail[0] || cur || "IV";
      return '<span class="bc-rx-rseg-only" aria-label="Route: ' + esc(routeLabel(onlyRt)) + ' only">' + esc(routeLabel(onlyRt)) + '</span>';
    }
    var nm = (dr && dr.name) || drugId;
    var btns = avail.map(function (rt) {
      var pressed = (rt === cur) ? "true" : "false";
      return '<button type="button" data-rx="set-route" data-drug="' + esc(drugId) + '" data-route="' + esc(rt) + '" aria-pressed="' + pressed + '">' + esc(routeLabel(rt)) + '</button>';
    }).join("");
    return '<div class="bc-rx-rseg" role="group" aria-label="Route for ' + esc(nm) + '">' + btns + '</div>';
  }

  /* "every 8 hours" -> "every 8 h"; checked or avoided doses keep their full sentence. */
  function doseChipsHtml(dr) {
    if (!dr || dr.checkDose || dr.avoid || !dr.doseAmountText || !dr.route) return esc(dr && dr.doseSummary);
    var fq = String(dr.freqLabel || "").replace(/ hours?$/, " h");
    var parts = '<b class="bc-rx-dz">' + esc(dr.doseAmountText) + '</b>' +
      (fq ? '<span class="bc-rx-dp">' + esc(fq) + '</span>' : '') +
      (!dr.singleDose && dr.days ? '<span class="bc-rx-dp">' + esc(dr.days + (dr.days === 1 ? " day" : " days")) + '</span>' : '');
    return '<span class="bc-rx-sr">' + esc(dr.doseSummary) + '</span><span class="bc-rx-dparts" aria-hidden="true">' + parts + '</span>';
  }

  function renderCardsHtml() {
    var list = state.drugIds || [];
    if (!list.length) {
      return '<div class="bc-rx-empty">No antibiotics in your cart yet. Add 1-4 drugs on the Battle or Armoury screen, then tap Start war.</div>';
    }
    var art = root.BC_ART;
    var eng = root.BC_ENGINE;
    var haz = activeHazards(list);
    var h = '<div class="bc-rx-safety-top" role="note">' + esc(SAFETY_LINE) + '</div>';

    if (haz.length) {
      haz.forEach(function (hz) {
        var cls = hz.severity === "hard_exclude" ? "bc-rx-haz" : "bc-rx-haz warn";
        h += '<div class="' + cls + '" role="alert"><b>' + esc(stripEmDash(hz.title || "Cart warning")) + ':</b> ' + esc(stripEmDash(hz.body || hz.text || "")) + '</div>';
      });
    }

    if (state.loadingRules && !_rulesCache) {
      h += list.map(function () {
        return '<div class="bc-rx-card" aria-busy="true"><div class="bc-rx-skel" style="width:45%"></div><div class="bc-rx-skel" style="width:85%"></div><div class="bc-rx-skel" style="width:60%"></div></div>';
      }).join("");
      return h;
    }

    /* Book-regimen drugs do not need the monograph rules; warn only when a cart drug does. */
    if (state.rulesFailed && !_rulesCache && (state.drugIds || []).some(function (d) { return !BOOK[d]; })) {
      h += '<div class="bc-rx-haz">Could not load the StewardMD dosing rules. Check your connection or try reopening Start war.</div>';
    }

    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      var dr = state.resultsByDrug[id] || resolveDrugDose(id, state.patient, getDrugDays(id), { route: getDrugRoute(id) });
      var ps = state.priceStateByDrug[id] || { loading: false, available: false, reason: "Price unavailable" };
      var days = getDrugDays(id);
      var titleObj = eng && eng.titleFor ? eng.titleFor(id) : { word: "" };
      var av = (art && art.warrior3d) ? art.warrior3d(id, titleObj, { size: 40, decorative: true, noShadow: true }) : "";
      var badge = dr.avoid
        ? '<span class="bc-rx-badge bad">Avoid</span>'
        : (dr.checkDose ? '<span class="bc-rx-badge">Check dose</span>' : "");

      var pickedOpt = findPickedOpt(id, ps);

      var priceHtml = "";
      if (ps.loading) {
        priceHtml = '<div class="bc-rx-skel" style="width:70%"></div>';
      } else if (ps.available && ps.cheapest) {
        var pl = cardPriceLines(ps, pickedOpt);
        priceHtml = '<button type="button" class="bc-rx-price-btn" data-rx="pick-brand" data-drug="' + esc(id) + '">' +
          '<span class="bc-rx-price-main"><b class="bc-rx-num-tick">' + esc(pl.primary) + '</b><small>' + esc(pl.secondary) + '</small></span>' +
          '<span class="bc-rx-price-chg">Brands</span></button>';
      } else if (ps.reason === "No Indian brand in Drug Database") {
        priceHtml = '<div class="bc-rx-price-btn" style="cursor:default"><span class="bc-rx-price-main"><b style="color:var(--rx-mut)">No Indian brand in Drug Database</b><small>The price appears once a brand is listed</small></span></div>';
      } else {
        var why = (ps.reason && ps.reason !== "Price unavailable") ? ps.reason : "No priced pack in the Drug Database yet";
        priceHtml = '<div class="bc-rx-price-btn" style="cursor:default"><span class="bc-rx-price-main"><b style="color:var(--rx-mut)">Price unavailable</b><small>' + esc(why) + '</small></span></div>';
      }

      var pickerInline = "";
      if (state.brandPickerDrug === id) {
        pickerInline = renderBrandPickerHtml(id, ps);
      }

      h += '<div class="bc-rx-card" data-rx-card="' + esc(id) + '">' +
        '<div class="bc-rx-card-top">' +
          '<div class="bc-rx-av">' + av + '</div>' +
          '<div class="bc-rx-card-titles">' +
            '<div class="bc-rx-drug-name">' + esc((titleObj.word ? titleObj.word + " " : "") + dr.name) + '</div>' +
            '<div class="bc-rx-drug-sub">' + esc(dr.agent) + '</div>' +
          '</div>' +
          badge +
          '<div class="bc-rx-days-grp" role="group" aria-label="Course duration days for ' + esc(dr.name) + '">' +
            '<button type="button" class="bc-rx-step" data-rx="days-dec" data-drug="' + esc(id) + '" aria-label="Decrease days">&minus;</button>' +
            '<label class="bc-rx-days-box"><input class="bc-rx-days-in" type="number" inputmode="numeric" min="1" max="90" data-rx-days="' + esc(id) + '" value="' + esc(days) + '" aria-label="Days for ' + esc(dr.name) + '"><span>d</span></label>' +
            '<button type="button" class="bc-rx-step" data-rx="days-inc" data-drug="' + esc(id) + '" aria-label="Increase days">+</button>' +
          '</div>' +
        '</div>' +
        '<div class="bc-rx-dose-row">' +
          '<div class="bc-rx-dose bc-rx-num-tick">' + doseChipsHtml(dr) + '</div>' +
          renderRouteSwitchHtml(id, dr) +
        '</div>' +
        (dr.poAlt ? '<div class="bc-rx-po">' + esc(dr.poAlt) + '</div>' : '') +
        (dr.countedAt ? '<div class="bc-rx-po">' + esc(dr.countedAt) + '</div>' : '') +
        (dr.checkDose ? '<div class="bc-rx-mono">' + esc(dr.monographText) + '</div>' : '') +
        (dr.adjustmentText ? '<div class="bc-rx-adj' + (dr.avoid ? " bad" : "") + '">' + esc(dr.adjustmentText) + '</div>' : '') +
        (dr.hepaticText ? '<div class="bc-rx-adj' + (dr.avoid ? " bad" : "") + '">' + esc(dr.hepaticText) + '</div>' : '') +
        '<div class="bc-rx-units bc-rx-num-tick">' + esc((ps.available && (pickedOpt || ps.cheapest)) ? (pickedOpt || ps.cheapest).unitsLabel : (dr.checkDose ? "Units: verify dose" : "")) + '</div>' +
        priceHtml +
        pickerInline +
      '</div>';
    }

    if (state.patientPickerOpen) {
      h += renderPatientPickerHtml();
    }

    return h;
  }

  function renderBrandPickerHtml(drugId, ps) {
    var curId = state.selectedBrandByDrug[drugId] || (ps.cheapest && ps.cheapest.id) || "";
    var h = '<div class="bc-rx-sheet-box" role="region" aria-label="Pick brand for ' + esc(drugId) + '">' +
      '<div class="bc-rx-sheet-h"><b>Pick a brand</b><button type="button" class="bc-rx-back" style="min-width:auto" data-rx="close-brand">Done</button></div>';
    if (!ps || !ps.options || !ps.options.length) {
      h += '<div class="bc-rx-sub">Price unavailable for this drug in Drug Database.</div></div>';
      return h;
    }
    /* Owner 2026-12-14: the 3 cheapest packs for this course inline, the full Drugs brands drawer one tap away. */
    var shown = ps.options.slice(0, 3);
    for (var k = 3; k < ps.options.length; k++) if (String(ps.options[k].id) === String(curId)) shown.push(ps.options[k]);
    for (var i = 0; i < shown.length; i++) {
      var o = shown[i];
      var isOn = String(o.id) === String(curId);
      h += '<button type="button" class="bc-rx-list-btn' + (isOn ? " on" : "") + '" data-rx="select-brand" data-drug="' + esc(drugId) + '" data-brand-id="' + esc(o.id) + '">' +
        '<span><b>' + esc(o.brand) + '</b><small>' + esc(o.unitsLabel) + ' · ' + esc(o.pack) + (o.manufacturer ? " · " + esc(o.manufacturer) : "") + '</small></span>' +
        '<span>' + esc(formatInr(o.courseCost)) + '</span></button>';
    }
    if (root.MEDDB && typeof root.MEDDB.openBrands === "function") {
      h += '<button type="button" class="bc-rx-allbrands" data-rx="see-all-brands" data-drug="' + esc(drugId) + '">See all brands, NPPA ceiling and filters</button>';
    }
    h += '</div>';
    return h;
  }

  /* The Drugs screen is an ordinary overlay and this prescription is a modal dialog (top layer), so
     step the dialog aside while the drawer is open and bring it back when the Drugs screen closes. */
  /* Price a drug's brand list, keeping a brand picked from the full Drugs list even when it is outside
     the 25 cheapest options (the selection must survive re-pricing on day or patient changes). */
  function priceForDrug(id, dose, brands) {
    var ps = priceBrandsForDrug(dose, brands);
    var x = state.pickedExtraByDrug && state.pickedExtraByDrug[id];
    if (x && ps && ps.available) {
      var have = false;
      for (var i = 0; i < ps.options.length; i++) if (String(ps.options[i].id) === String(x.id)) { have = true; break; }
      if (!have) { var one = priceBrandsForDrug(dose, [x]); if (one && one.available) ps.options = ps.options.concat(one.options); }
    }
    return ps;
  }

  function pickFromAllBrands(drugId, brand) {
    var dose = state.resultsByDrug[drugId];
    var one = priceBrandsForDrug(dose, [brand]);
    if (!one || !one.available) {
      var rt = getDrugRoute(drugId) === "PO" ? "Oral" : "IV";
      try { if (root.toast) root.toast(brand.brand + " does not fit the " + rt + " dose here. Pick another, or switch IV / Oral."); } catch (e) {}
      haptic("error");
      return false;
    }
    if (!state.pickedExtraByDrug) state.pickedExtraByDrug = {};
    state.pickedExtraByDrug[drugId] = brand;
    var ps = state.priceStateByDrug[drugId];
    if (ps && ps.available) {
      var have = false;
      for (var i = 0; i < ps.options.length; i++) if (String(ps.options[i].id) === String(brand.id)) { have = true; break; }
      if (!have) ps.options = ps.options.concat(one.options);
    }
    state.selectedBrandByDrug[drugId] = String(brand.id);
    state.brandPickerDrug = null;
    haptic("success");
    return true;
  }

  function openAllBrands(drugId) {
    var dr = state.resultsByDrug[drugId];
    var qs = (dr && dr.compQueries) || compQueriesForRoute(drugId, getDrugRoute(drugId));
    var name = (qs && qs[0]) || drugId;
    var dlg = _dialogEl;
    if (!root.MEDDB || typeof root.MEDDB.openBrands !== "function") return;
    try { if (dlg && dlg.open && typeof dlg.close === "function") dlg.close(); } catch (e) {}
    root.MEDDB.openBrands(name, { onPick: function (b) { pickFromAllBrands(drugId, b); } });
    var ov = root.document.getElementById("dbOverlay");
    if (!ov || typeof root.MutationObserver !== "function") return;
    var mo = new root.MutationObserver(function () {
      if (ov.classList.contains("on")) return;
      mo.disconnect();
      if (!state.open || !dlg) return;
      try { if (!dlg.open && typeof dlg.showModal === "function") dlg.showModal(); } catch (e2) { dlg.setAttribute("open", ""); }
      paint();
    });
    mo.observe(ov, { attributes: true, attributeFilter: ["class"] });
  }

  function renderPatientPickerHtml() {
    var list = state.patientsCache || [];
    var h = '<div class="bc-rx-sheet-box" id="bcRxPatientPicker" role="region" aria-label="Add to ICU or Ward Sync patient">' +
      '<div class="bc-rx-sheet-h"><b>Add antibiotics to patient</b><button type="button" class="bc-rx-back" style="min-width:auto" data-rx="close-patient-picker">Cancel</button></div>';
    if (!list.length) {
      h += '<div class="bc-rx-sub">No open or saved ICU / Ward Sync patients found yet. Open a patient in ICU first, or add to current open ICU slot.</div>' +
        '<button type="button" class="bc-rx-list-btn" data-rx="pick-patient" data-idx="-1"><span><b>Current ICU workspace</b><small>Adds as active ICU treatment lines</small></span><span>Add</span></button>';
    } else {
      for (var i = 0; i < list.length; i++) {
        var pt = list[i];
        h += '<button type="button" class="bc-rx-list-btn" data-rx="pick-patient" data-idx="' + i + '">' +
          '<span><b>' + esc(pt.label) + '</b><small>' + esc(pt.src) + (pt.sub ? " · " + esc(pt.sub) : "") + '</small></span>' +
          '<span>Select</span></button>';
      }
    }
    h += '</div>';
    return h;
  }

  function renderEditorHtml() {
    if (!state.editorOpen) return "";
    var p = state.patient;
    var rf = renalCrclCompute(p);
    var crclTxt = rf ? ("Estimated CrCl: " + rf.value + " mL/min (" + rf.how + ")") : "Kidneys assumed normal (enter SCr mg/dL to compute CrCl)";
    var cpVals = ["", "A", "B", "C"];
    var cpLabels = ["None", "CP-A", "CP-B", "CP-C"];
    var diaVals = ["none", "HD", "PD", "CRRT"];

    return '<div class="bc-rx-editor" id="bcRxEditor">' +
      '<div class="bc-rx-ed-grid">' +
        '<div class="bc-rx-fld"><label for="bcRxAge">Age (y)</label><input id="bcRxAge" class="bc-rx-in" type="number" inputmode="decimal" min="1" max="120" data-rx-in="age" value="' + esc(p.age) + '"></div>' +
        '<div class="bc-rx-fld"><label for="bcRxWeight">Weight (kg)</label><input id="bcRxWeight" class="bc-rx-in" type="number" inputmode="decimal" min="1" max="300" data-rx-in="weight" value="' + esc(p.weight) + '"></div>' +
        '<div class="bc-rx-fld"><label for="bcRxScr">SCr (mg/dL)</label><input id="bcRxScr" class="bc-rx-in" type="number" inputmode="decimal" step="0.1" min="0" max="30" placeholder="Normal" data-rx-in="scr" value="' + esc(p.scr) + '"></div>' +
      '</div>' +
      '<div class="bc-rx-sub" id="bcRxCrclVal">' + esc(crclTxt) + '</div>' +
      '<div class="bc-rx-fld"><span class="bc-rx-fld-lbl">Sex</span>' +
        '<div class="bc-rx-seg" role="group" aria-label="Patient sex">' +
          '<button type="button" data-rx="set-sex" data-val="M" aria-pressed="' + (p.sex !== "F" ? "true" : "false") + '">Male</button>' +
          '<button type="button" data-rx="set-sex" data-val="F" aria-pressed="' + (p.sex === "F" ? "true" : "false") + '">Female</button>' +
        '</div>' +
      '</div>' +
      '<div class="bc-rx-fld"><span class="bc-rx-fld-lbl">Liver (Child-Pugh)</span>' +
        '<div class="bc-rx-seg" role="group" aria-label="Liver function Child-Pugh">' +
          cpVals.map(function (v, idx) {
            return '<button type="button" data-rx="set-cp" data-val="' + v + '" aria-pressed="' + (p.childPugh === v ? "true" : "false") + '">' + cpLabels[idx] + '</button>';
          }).join("") +
        '</div>' +
      '</div>' +
      '<div class="bc-rx-fld"><span class="bc-rx-fld-lbl">Dialysis</span>' +
        '<div class="bc-rx-seg" role="group" aria-label="Dialysis status">' +
          diaVals.map(function (v) {
            return '<button type="button" data-rx="set-dia" data-val="' + v + '" aria-pressed="' + (p.dialysis === v ? "true" : "false") + '">' + (v === "none" ? "None" : v) + '</button>';
          }).join("") +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderFooterHtml() {
    var tot = computeTotals();
    var totTxt = "Price unavailable", totSub = "";
    if (tot.loadingAny && tot.pricedCount === 0) totTxt = "Calculating cost...";
    else if (tot.pricedCount > 0) {
      totTxt = formatInr(tot.minTotal) + " - " + formatInr(tot.typTotal) + (tot.unpricedCount ? " (partial)" : "");
      if (tot.hasSelection) { totTxt = formatInr(tot.selTotal); totSub = "Range " + formatInr(tot.minTotal) + " - " + formatInr(tot.typTotal); }
    }

    var toastRow = "";
    if (state.lastToastText) {
      toastRow = '<div class="bc-rx-toast" role="status"><span>' + esc(state.lastToastText) + '</span>' +
        (state.lastUndo ? '<button type="button" class="bc-rx-undo" data-rx="undo-add">Undo</button>' : '') +
      '</div>';
    }

    return toastRow +
      '<div class="bc-rx-tot-row"><span>' + (totSub ? "Total course (your brands)" : "Total course (cheapest - typical)") + '</span><b class="bc-rx-num-tick">' + esc(totTxt) + '</b></div>' +
      (totSub ? '<div class="bc-rx-tot-sub">' + esc(totSub) + '</div>' : '') +
      '<div class="bc-rx-acts">' +
        '<button type="button" class="bc-rx-pri" data-rx="open-patient-picker">' + RX_IC.plus + '<span>Add to patient</span></button>' +
        '<button type="button" class="bc-rx-btn bc-rx-ic" data-rx="share-report" aria-label="Share or save report" title="Share or save report">' + RX_IC.share + '</button>' +
        '<button type="button" class="bc-rx-btn bc-rx-ic" data-rx="copy-rx" aria-label="Copy prescription" title="Copy prescription">' + RX_IC.copy + '</button>' +
      '</div>' +
      '<div class="bc-rx-verify" role="note">Verify every dose against the patient, the label and local protocol before giving.</div>';
  }

  function paintFooterStatus() {
    if (!_dialogEl) return;
    var ft = _dialogEl.querySelector("#bcRxFoot");
    if (ft) ft.innerHTML = renderFooterHtml();
  }

  function paintPartialUpdates() {
    if (!_dialogEl) return;
    paintHeaderChipText();
    var body = _dialogEl.querySelector("#bcRxBody");
    if (body) body.innerHTML = renderCardsHtml();
    paintFooterStatus();
  }

  function paint() {
    var dlg = ensureDialog();
    if (!dlg || !state.open) return;
    var p = state.patient;
    var daysSum = defaultDaysSummary(state.drugIds, state.daysByDrug);

    // Preserve focused editor input selection cleanly if editor stays open
    var doc = root.document;
    var activeId = doc && doc.activeElement && doc.activeElement.id;
    var activeInRx = activeId && dlg.contains(doc.activeElement);

    if (!dlg.querySelector("#bcRxBody")) {
      dlg.innerHTML =
        '<div class="bc-rx-top">' +
          '<button type="button" class="bc-rx-back" data-rx="close" aria-label="Back to BugCompass">&lsaquo; Back</button>' +
          '<div class="bc-rx-title-wrap"><h1 class="bc-rx-title" id="bcRxTitle" tabindex="-1" autofocus>Start war Rx</h1><div class="bc-rx-sub">Adult dosing &amp; course cost</div></div>' +
          '<span class="bc-rx-top-r"><button type="button" class="bc-rx-edit" id="bcRxEditBtn" data-rx="toggle-editor" aria-label="Edit patient details" aria-expanded="false">' + RX_IC.pencil + '</button></span>' +
        '</div>' +
        '<div class="bc-rx-head" id="bcRxHead"></div>' +
        '<div class="bc-rx-body" id="bcRxBody"></div>' +
        '<div class="bc-rx-foot" id="bcRxFoot"></div>';
    }

    if (!activeInRx || !state.editorOpen || !/^bcRx(Age|Weight|Scr)$/.test(activeId)) {
      var head = dlg.querySelector("#bcRxHead");
      if (head) {
        head.innerHTML =
          '<button type="button" class="bc-rx-chipbar" data-rx="toggle-editor" aria-expanded="' + (state.editorOpen ? "true" : "false") + '">' +
            '<span class="bc-rx-chipbar-lbl" id="bcRxChipLbl">' + esc(formatSummaryChipsText(p, daysSum)) + '</span>' +
          '</button>' +
          renderEditorHtml();
        var eb = dlg.querySelector("#bcRxEditBtn");
        if (eb) {
          eb.innerHTML = state.editorOpen ? RX_IC.check : RX_IC.pencil;
          eb.setAttribute("aria-expanded", state.editorOpen ? "true" : "false");
          eb.setAttribute("aria-label", state.editorOpen ? "Done editing patient details" : "Edit patient details");
          eb.classList.toggle("on", !!state.editorOpen);
        }
      }
    } else {
      paintHeaderChipText();
    }

    // If user is typing inside per-drug days input, avoid replacing that card input unless needed
    if (!activeInRx || !doc.activeElement.hasAttribute("data-rx-days")) {
      var body = dlg.querySelector("#bcRxBody");
      if (body) body.innerHTML = renderCardsHtml();
    }

    paintFooterStatus();
  }

  function bindDialogEvents(dlg) {
    dlg.addEventListener("click", function (e) {
      var t = e.target;
      if (t === dlg) { close(); return; }
      var btn = t && t.closest ? t.closest("[data-rx]") : null;
      if (!btn) return;
      var act = btn.getAttribute("data-rx");
      var drug = btn.getAttribute("data-drug");

      if (act === "close") { close(); return; }
      if (act === "toggle-editor") {
        state.editorOpen = !state.editorOpen;
        paint();
        return;
      }
      if (act === "set-sex") { state.patient.sex = btn.getAttribute("data-val") === "F" ? "F" : "M"; recomputeSync(); paint(); return; }
      if (act === "set-cp") { state.patient.childPugh = btn.getAttribute("data-val") || ""; recomputeSync(); paint(); return; }
      if (act === "set-dia") { state.patient.dialysis = btn.getAttribute("data-val") || "none"; recomputeSync(); paint(); return; }

      if (act === "days-dec" || act === "days-inc") {
        var cur = getDrugDays(drug);
        var next = act === "days-inc" ? Math.min(90, cur + 1) : Math.max(1, cur - 1);
        state.daysByDrug[drug] = next;
        recomputeSync();
        paint();
        return;
      }

      if (act === "set-route") {
        var nextRoute = btn.getAttribute("data-route");
        var avail = getDrugRoutes(drug);
        if (!drug || !nextRoute || avail.indexOf(nextRoute) === -1) return;
        if (getDrugRoute(drug) === nextRoute) return;
        haptic("selection");
        state.routeByDrug[drug] = nextRoute;
        delete state.selectedBrandByDrug[drug];
        if (state.pickedExtraByDrug) delete state.pickedExtraByDrug[drug];
        if (state.brandPickerDrug === drug) state.brandPickerDrug = null;
        recomputeSync();
        var drRt = state.resultsByDrug[drug];
        var ck = brandCacheKey(drug, nextRoute, drRt && drRt.compQueries);
        if (!_compCache[ck]) {
          var seqRt = _renderReqSeq;
          state.priceStateByDrug[drug] = { loading: true, available: false, reason: "Loading prices...", options: [] };
          paint();
          fetchBrandsForDrug(drug, drRt && drRt.compQueries, nextRoute).then(function (brands) {
            if (seqRt !== _renderReqSeq) return;
            state.priceStateByDrug[drug] = priceForDrug(drug, state.resultsByDrug[drug], brands);
            paint();
          });
        } else {
          paint();
        }
        return;
      }

      if (act === "see-all-brands") { openAllBrands(drug); return; }

      if (act === "pick-brand") {
        state.brandPickerDrug = (state.brandPickerDrug === drug) ? null : drug;
        paint();
        return;
      }
      if (act === "close-brand") {
        state.brandPickerDrug = null;
        paint();
        return;
      }
      if (act === "select-brand") {
        state.selectedBrandByDrug[drug] = btn.getAttribute("data-brand-id");
        state.brandPickerDrug = null;
        paint();
        return;
      }

      if (act === "open-patient-picker") {
        var list = [];
        try {
          if (root.SMD_DOSECALC && typeof root.SMD_DOSECALC.listPatients === "function") {
            list = root.SMD_DOSECALC.listPatients() || [];
          }
        } catch (err) {}
        state.patientsCache = list;
        state.patientPickerOpen = true;
        paint();
        var box = dlg.querySelector("#bcRxPatientPicker");
        if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      if (act === "close-patient-picker") {
        state.patientPickerOpen = false;
        paint();
        return;
      }
      if (act === "pick-patient") {
        var idx = parseInt(btn.getAttribute("data-idx"), 10);
        var target = (idx >= 0 && state.patientsCache[idx])
          ? state.patientsCache[idx]
          : { label: "ICU workspace", kind: "icu_open", patient: null };
        applyToPatientTarget(target);
        return;
      }
      if (act === "undo-add") {
        if (state.lastUndo) {
          try { state.lastUndo(); } catch (err2) {}
          state.lastUndo = null;
          toastMsg("Removed antibiotics from patient");
        }
        return;
      }

      if (act === "copy-rx") {
        var txt = buildCopyText();
        try {
          if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
            root.navigator.clipboard.writeText(txt).then(function () {
              haptic("success");
              toastMsg("Prescription copied");
            }).catch(function () { toastMsg("Prescription ready"); });
            return;
          }
        } catch (err3) {}
        haptic("success");
        toastMsg("Prescription copied");
        return;
      }

      if (act === "share-report") {
        buildRxReportHtmlAsync().then(function (html) {
          try {
            if (root.SMD_NATIVE && typeof root.SMD_NATIVE.sharePdfFromHtml === "function") {
              haptic("light");
              root.SMD_NATIVE.sharePdfFromHtml(html, "bugcompass-rx", "BugCompass prescription").catch(function () {});
              return;
            }
          } catch (e1) {}
          try {
            var pw = root.open("", "_blank");
            if (pw && pw.document) {
              pw.document.open();
              pw.document.write(html);
              pw.document.close();
              setTimeout(function () { try { pw.focus(); pw.print(); } catch (x) {} }, 220);
              return;
            }
          } catch (e2) {}
          toastMsg("Report generated");
        });
        return;
      }
    });

    dlg.addEventListener("input", function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var k = t.getAttribute("data-rx-in");
      if (k) {
        if (k === "age") {
          var an = parseFloat(t.value);
          state.patient.age = (isFinite(an) && an > 0) ? Math.min(120, an) : 40;
        } else if (k === "weight") {
          var wn = parseFloat(t.value);
          state.patient.weight = (isFinite(wn) && wn > 0) ? Math.min(300, wn) : 60;
        } else if (k === "scr") {
          state.patient.scr = String(t.value || "").trim();
        }
        recomputeSync();
        paintPartialUpdates();
        return;
      }
      var dk = t.getAttribute("data-rx-days");
      if (dk) {
        var dn = parseInt(t.value, 10);
        if (isFinite(dn) && dn >= 1) {
          state.daysByDrug[dk] = Math.min(90, dn);
          recomputeSync();
          paintHeaderChipText();
          // Refresh dose summary & price on that card only
          var card = dlg.querySelector('[data-rx-card="' + dk + '"]');
          var dr = state.resultsByDrug[dk];
          var ps = state.priceStateByDrug[dk];
          if (card && dr) {
            var dEl = card.querySelector(".bc-rx-dose");
            if (dEl) dEl.innerHTML = doseChipsHtml(dr);
            var uEl = card.querySelector(".bc-rx-units");
            if (uEl) uEl.textContent = (ps && ps.available && ps.cheapest) ? ps.cheapest.unitsLabel : "";
            var pMain = card.querySelector(".bc-rx-price-main");
            if (pMain && ps && ps.available && ps.cheapest) {
              var selOpt = findPickedOpt(dk, ps);
              var plDay = cardPriceLines(ps, selOpt);
              var pb = pMain.querySelector("b"), psEl = pMain.querySelector("small");
              if (pb && plDay) pb.textContent = plDay.primary;
              if (psEl && plDay) psEl.textContent = plDay.secondary;
            }
          }
          paintFooterStatus();
        }
      }
    });

    dlg.addEventListener("cancel", function (e) {
      e.preventDefault();
      close();
    });
  }

  /* ------------------------------------------------------------- Public API --- */
  function setPatient(p, sourceLabel) {
    state.patient = clonePatient(Object.assign({}, p || {}, { sourceLabel: sourceLabel || (p && p.sourceLabel) || "" }));
  }

  function clearPatientMemory() {
    state.patient = defaultPatient();
    state.patientsCache = [];
    state.lastUndo = null;
    state.lastToastText = "";
  }

  function open(opts) {
    if (!on()) return false;
    opts = opts || {};
    var doc = root.document;
    _lastTrigger = doc && doc.activeElement ? doc.activeElement : null;

    var drugs = Array.isArray(opts.drugs) ? opts.drugs.slice(0, 4)
      : (root.BC_UI && root.BC_UI._state && Array.isArray(root.BC_UI._state.cart) ? root.BC_UI._state.cart.slice(0, 4) : []);
    state.drugIds = drugs;
    if (opts.patient) setPatient(opts.patient, opts.source || "");
    if (opts.fromHost) state.fromHost = opts.fromHost;
    state.editorOpen = !!opts.openEditor;
    state.brandPickerDrug = null;
    state.patientPickerOpen = false;
    state.open = true;

    var dlg = ensureDialog();
    paint();
    if (dlg && typeof dlg.showModal === "function" && !dlg.open) {
      try { dlg.showModal(); } catch (e) { dlg.setAttribute("open", ""); }
    } else if (dlg) {
      dlg.setAttribute("open", "");
    }
    refreshAllAsync();
    return true;
  }

  function close() {
    state.open = false;
    state.brandPickerDrug = null;
    state.patientPickerOpen = false;
    if (_dialogEl) {
      try {
        if (typeof _dialogEl.close === "function" && _dialogEl.open) _dialogEl.close();
        else _dialogEl.removeAttribute("open");
      } catch (e) {
        _dialogEl.removeAttribute("open");
      }
    }
    if (_lastTrigger && typeof _lastTrigger.focus === "function") {
      try { _lastTrigger.focus({ preventScroll: true }); } catch (e2) {}
    }
    _lastTrigger = null;
  }

  function setRoute(drugId, route) {
    var avail = getDrugRoutes(drugId);
    if (!drugId || avail.indexOf(route) === -1) return false;
    state.routeByDrug[drugId] = route;
    delete state.selectedBrandByDrug[drugId];
    if (state.pickedExtraByDrug) delete state.pickedExtraByDrug[drugId];
    return true;
  }

  var API = {
    on: on,
    open: open,
    close: close,
    setPatient: setPatient,
    clearPatientMemory: clearPatientMemory,
    setRoute: setRoute,
    getDrugRoute: getDrugRoute,
    getDrugRoutes: getDrugRoutes,
    DRUG_MAP: DRUG_MAP,
    SAFETY_LINE: SAFETY_LINE,
    resolveDrugDose: resolveDrugDose,
    priceBrandsForDrug: priceBrandsForDrug,
    fetchBrandsForDrug: fetchBrandsForDrug,
    extractCandStrengthMg: extractCandStrengthMg,
    extractCandStrengthIU: extractCandStrengthIU,
    formatSummaryChipsText: formatSummaryChipsText,
    buildCopyText: buildCopyText,
    _renderCardsHtml: renderCardsHtml,
    _setRulesCache: function (r) { _rulesCache = r; },
    _state: state
  };

  root.BC_RX = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
