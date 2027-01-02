/* ============================================================================
   StewardMD — Drug–Drug Interaction Engine (browser module)
   ----------------------------------------------------------------------------
   ⚠️  Clinical decision support only. Fires curated rules from
   window.INTERACTION_RULES against a medication list. Deterministic and PURE:
   no network, no AI, no side effects. Absence of a finding does NOT mean a
   combination is safe — this is a starter ruleset requiring clinician sign-off.

   Exposes: window.INTERACTIONS.checkInteractions(meds, context)
     meds    — array of items like MEDLIST.getList() ({ generic, ... }).
     context — optional { renalImpairment?, prolongedQtc?, hyperkalaemia?, ... }.

   Returns:
     { critical, major, moderate, minor, monitor,   // severity buckets
       duplicates, combinations,                     // cross-cut buckets
       reviewedCount }                               // # meds w/ resolved generic

   Load order: AFTER interaction-rules.js and medlist.js.
   ========================================================================== */
(function () {
  "use strict";

  // Map rule sourceId -> the human-readable source title, so findings never
  // leak internal id slugs into the DOM.
  function buildSourceTitles(rules) {
    var titles = {};
    var srcs = (rules && rules.sources) || [];
    for (var i = 0; i < srcs.length; i++) {
      if (srcs[i] && srcs[i].id) titles[srcs[i].id] = srcs[i].title || "";
    }
    return titles;
  }

  // Context flag aliases: the ruleset uses snake_case context values
  // (renal_impairment / prolonged_qtc / hyperkalaemia) while callers pass a
  // camelCase context object. Accept both so either style fires the rule.
  var CONTEXT_ALIASES = {
    renal_impairment: ["renal_impairment", "renalImpairment"],
    severe_renal_impairment: ["severe_renal_impairment", "severeRenalImpairment"],
    prolonged_qtc: ["prolonged_qtc", "prolongedQtc", "prolongedQTc"],
    hyperkalaemia: ["hyperkalaemia", "hyperkalemia", "hyperKalaemia"],
    hypokalaemia: ["hypokalaemia", "hypokalemia"],
    pregnancy: ["pregnancy", "pregnant"],
    elderly: ["elderly"],
    paediatric: ["paediatric", "pediatric"],
    severe_hepatic_impairment: ["severe_hepatic_impairment", "severeHepaticImpairment"],
    hypomagnesaemia: ["hypomagnesaemia", "hypomagnesemia"],
    hypocalcaemia: ["hypocalcaemia", "hypocalcemia"],
    bradycardia: ["bradycardia"],
    congenital_long_qt: ["congenital_long_qt", "congenitalLongQt", "longQtSyndrome"],
    heart_failure: ["heart_failure", "heartFailure"],
    alcohol_use: ["alcohol_use", "alcoholUse", "alcohol"],
    breastfeeding: ["breastfeeding", "lactation"],
    asthma_copd: ["asthma_copd", "asthmaCopd", "asthma", "copd"],
    smoking_cessation: ["smoking_cessation", "smokingCessation", "recentSmokingCessation"],
    g6pd_deficiency: ["g6pd_deficiency", "g6pdDeficiency"]
  };

  // Derive context flags from measured values (dose-gate fields) so callers can
  // pass { age, egfr, potassium, magnesium, qtcMs, pregnancy, hepatic } and the
  // context rules actually fire. Thresholds are label-standard cut-offs.
  function deriveContext(context) {
    var c = {}, k;
    if (context) for (k in context) if (Object.prototype.hasOwnProperty.call(context, k)) c[k] = context[k];
    function num(v) { var n = Number(v); return (v === "" || v == null || !isFinite(n)) ? null : n; }
    var egfr = num(c.egfr != null ? c.egfr : c.eGFR), age = num(c.age),
        pot = num(c.potassium != null ? c.potassium : c.k), mag = num(c.magnesium),
        qtc = num(c.qtcMs != null ? c.qtcMs : c.qtc);
    if (egfr != null && egfr < 60) c.renal_impairment = true;
    if (egfr != null && egfr < 30) c.severe_renal_impairment = true;
    if (pot != null && pot > 5.0) c.hyperkalaemia = true;
    if ((pot != null && pot < 3.5) || (mag != null && mag < 0.7)) c.hypokalaemia = true;
    if (qtc != null && qtc >= 470) c.prolonged_qtc = true;
    if (age != null && age >= 75) c.elderly = true;
    if (age != null && age < 18) c.paediatric = true;
    if (c.pregnancy === "yes" || c.pregnancy === true) c.pregnancy = true;
    if (c.hepatic === "severe") c.severe_hepatic_impairment = true;
    var cal = num(c.calcium), hr = num(c.heartRate != null ? c.heartRate : c.heart_rate);
    if (mag != null && mag < 0.7) c.hypomagnesaemia = true;
    if (cal != null && cal < 2.1) c.hypocalcaemia = true;
    if (hr != null && hr < 60) c.bradycardia = true;
    ["heart_failure","alcohol_use","breastfeeding","asthma_copd","smoking_cessation","g6pd_deficiency","congenital_long_qt"].forEach(function (f) {
      if (c[f] === "yes") c[f] = true;
    });
    c._assessed = { age: age != null, egfr: egfr != null, potassium: pot != null,
      magnesium: mag != null, calcium: cal != null, heartRate: hr != null,
      qtc: qtc != null, pregnancy: c.pregnancy === true || c.pregnancy === "no",
      hepatic: !!c.hepatic, heartFailure: c.heart_failure != null,
      alcoholUse: c.alcohol_use != null, breastfeeding: c.breastfeeding != null,
      asthmaCopd: c.asthma_copd != null, smokingCessation: c.smoking_cessation != null };
    return c;
  }

  function contextFlagOn(context, value) {
    if (!context) return false;
    var aliases = CONTEXT_ALIASES[value] || [value];
    for (var i = 0; i < aliases.length; i++) {
      if (context[aliases[i]] === true) return true;
    }
    // Direct match as a last resort (exact key === value).
    return context[value] === true;
  }

  // Formulation words a Drug-Index composition string can carry inline (e.g.
  // "sildenafil 20 mg tablet"); stripped so the active-ingredient key is clean.
  var FORM_WORDS = { tablet: 1, tablets: 1, tab: 1, tabs: 1, capsule: 1, capsules: 1, cap: 1, caps: 1,
    injection: 1, inj: 1, vial: 1, vials: 1, ampoule: 1, ampule: 1, amp: 1, infusion: 1, syrup: 1, syp: 1,
    suspension: 1, susp: 1, solution: 1, soln: 1, drops: 1, drop: 1, ointment: 1, oint: 1, cream: 1, gel: 1,
    lotion: 1, sachet: 1, powder: 1, suppository: 1, pessary: 1, inhaler: 1, nebulisation: 1 };

  // "Sacubitril / Valsartan" was read as one unknown drug, so an ACE inhibitor with it raised no alert (2026-12-25). "mg/ml" is not a combination.
  var COMBO = /\s*\+\s*|\s+\/\s+/;
  var ALIAS = { "pethidine": "meperidine", "rifampicin": "rifampin", "sodium valproate": "valproic acid", "valproate": "valproic acid", "valproate sodium": "valproic acid", "divalproex": "valproic acid", "divalproex sodium": "valproic acid",
    "ethinylestradiol": "ethinyl estradiol", "ethinyloestradiol": "ethinyl estradiol", "methylthioninium chloride": "methylene blue", "salbutamol": "albuterol", "frusemide": "furosemide", "lignocaine": "lidocaine",
    "aciclovir": "acyclovir", "acetaminophen": "paracetamol", "adrenaline": "epinephrine",
    "norethisterone": "norethindrone", "ciclosporin": "cyclosporine", "amoxycillin": "amoxicillin",
    "co-trimoxazole": "trimethoprim + sulfamethoxazole", "cotrimoxazole": "trimethoprim + sulfamethoxazole",
    "glyceryl trinitrate": "nitroglycerin", "gtn": "nitroglycerin", "st. john's wort": "st john's wort",
    "hypericum": "st john's wort", "sodium valproate": "valproic acid", "glibenclamide": "glyburide", "thyroxine": "levothyroxine", "phenobarbitone": "phenobarbital", "dabigatran etexilate": "dabigatran", "ergotamine tartrate": "ergotamine", "6-mercaptopurine": "mercaptopurine" };

  // Reduce ONE active-ingredient token to its bare name: drop parenthetical groups,
  // strength+unit tokens, and standalone formulation words. Mirrors medlist.js's
  // normIngredient so the medication-count layer and this engine agree on the
  // clinical key — WITHOUT it, "sildenafil (50mg)" fails to satisfy the "sildenafil"
  // rule subject and a real interaction (e.g. with a nitrate) is silently missed.
  function normIngredient(token) {
    var s = String(token || "").toLowerCase();
    s = s.replace(/\([^)]*\)/g, " ");
    s = s.replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|ug|g|kg|ml|l|iu|units?|meq|mmol|%)\b/g, " ");
    var words = s.split(/[^a-z0-9'.-]+/).filter(function (w) { return w && !FORM_WORDS[w]; });
    return words.join(" ").replace(/\s+/g, " ").trim();
  }

  // Normalize a med to { generic:<clean>, ingredients:[...], classes:[...] }.
  // The generic/ingredients are reduced to bare active ingredients (strength, form
  // and parenthetical dosage stripped). classes come from
  // INTERACTION_RULES.drugClasses[ingredient]; fallback to the MEDDRUGS._list `cls`
  // string if present. Returns null when no active ingredient survives (unconfirmed
  // or strength-only meds are skipped).
  function normalizeMed(med, drugClasses, meddrugsList) {
    if (!med || !med.generic || typeof med.generic !== "string") return null;
    var generic = med.generic.trim().toLowerCase();
    if (!generic) return null;

    var ingredients = generic.split(COMBO).map(normIngredient).filter(Boolean);
    if (!ingredients.length) return null;
    generic = ingredients.join(" + ");
    // The table is in US names; the app's lists are Indian and British. An alias is used only when the table lacks the name itself.
    ingredients = ingredients.map(function (x) { return !drugClasses[x] && ALIAS[x] || x; });
    // Salt stripping IN THE ENGINE (every caller benefits, not just typed entry):
    // "metoprolol succinate" / "diclofenac sodium" / "warfarin sodium" must match
    // the base generic. Only strip when the base is a known generic, so true salt
    // drugs (ferrous sulfate, calcium carbonate, lithium carbonate) stay intact.
    var SALTS = { hydrochloride:1, dihydrochloride:1, hydrobromide:1, sodium:1, potassium:1,
      calcium:1, magnesium:1, succinate:1, tartrate:1, fumarate:1, maleate:1, mesylate:1,
      besylate:1, besilate:1, phosphate:1, sulfate:1, sulphate:1, nitrate:1, acetate:1,
      valerate:1, dipropionate:1, propionate:1, furoate:1, pamoate:1, oxalate:1, citrate:1,
      tosylate:1, etexilate:1, hyclate:1, trihydrate:1, monohydrate:1, hemihydrate:1,
      decanoate:1, enanthate:1, cypionate:1, undecanoate:1, bromide:1, chloride:1,
      bisulfate:1, bisulphate:1, orotate:1, arginine:1, lysine:1, tromethamine:1, meglumine:1, edisylate:1,
      anhydrous:1, dihydrate:1, pentahydrate:1, sesquihydrate:1, hemifumarate:1, dimaleate:1, pivoxil:1, proxetil:1, axetil:1 };
    var genericsSet = normalizeMed._generics || {};
    var saltOriginals = {};
    ingredients = ingredients.map(function (x) {
      // Biosimilar suffix: adalimumab-aaty -> adalimumab when base is known.
      var hy = x.match(/^([a-z]+)-[a-z]{4}$/);
      if (hy && (drugClasses[hy[1]] || genericsSet[hy[1]])) { saltOriginals[hy[1]] = x; return hy[1]; }
      var words = x.split(" ");
      while (words.length > 1 && SALTS[words[words.length - 1]]) {
        words.pop();
        var base = words.join(" ");
        // Never strip to an element name: calcium carbonate / potassium
        // chloride / ferrous sulfate are the drug, not a salt of "calcium".
        if (["calcium","potassium","sodium","magnesium","iron","ferrous","lithium","zinc"].indexOf(base) !== -1) break;
        if (drugClasses[base] || genericsSet[base]) {
          var resolved = ALIAS[base] || base;
          saltOriginals[resolved] = x; // merge full-name classes too (partial tags)
          return resolved;
        }
      }
      return x;
    });
    generic = ingredients.join(" + ");

    var classes = [];
    for (var i = 0; i < ingredients.length; i++) {
      var ing = ingredients[i];
      var ingClasses = (drugClasses[ing] || []).concat(
        saltOriginals[ing] ? (drugClasses[saltOriginals[ing]] || []) : []);
      if (Array.isArray(ingClasses)) {
        for (var j = 0; j < ingClasses.length; j++) {
          var c = ingClasses[j];
          // Drop auto-generated EPC umbrella slugs (epc:*) — broad taxonomic
          // parents ("…agent", "established pharmacologic classes", "allergen",
          // "chemical structure", …) that create spurious same-class duplication
          // noise. Curated tags (ppi, nsaid, statin, qt_prolonging, …) drive
          // duplication and interaction detection.
          if (c.indexOf("epc:") !== 0 && classes.indexOf(c) === -1) {
            classes.push(c);
          }
        }
      }
    }

    // Route matters: a topical NSAID/steroid or inhaled steroid must not fire
    // systemic rules at full severity. Ophthalmic beta-blockers keep their tag
    // (systemic absorption is clinically real).
    var routeUp = String(med.route || med.form || "").toUpperCase();
    if (/TOP|CREAM|OINT|GEL|LOTION/.test(routeUp)) {
      classes = classes.filter(function (c) {
        return ["nsaid","systemic_corticosteroid","qt_prolonging","qt_known","qt_possible"].indexOf(c) === -1;
      });
      if (classes.indexOf("topical_agent") === -1) classes.push("topical_agent");
    }
    if (/INH|NEB|INHAL/.test(routeUp)) {
      classes = classes.filter(function (c) { return c !== "systemic_corticosteroid"; });
    }
    return {
      generic: generic,
      ingredients: ingredients,
      classes: classes,
      strength: med.strength != null ? med.strength : null,
      unit: med.unit || null,
      route: med.route || null,
      form: med.form || null
    };
  }

  // Does normalized med `m` satisfy subject `s`?
  function medSatisfies(m, s) {
    if (!s) return false;
    if (s.kind === "generic") {
      return m.ingredients && m.ingredients.indexOf(s.value.toLowerCase().trim()) !== -1;
    }
    if (s.kind === "class") {
      return m.classes && m.classes.indexOf(s.value) !== -1;
    }
    return false;
  }

  // Find indices of meds that satisfy a subject.
  function matchingIndices(meds, s) {
    var out = [];
    for (var i = 0; i < meds.length; i++) if (medSatisfies(meds[i], s)) out.push(i);
    return out;
  }

  // Enumerate every distinct product assignment, deduplicating symmetric rules.
  // A single greedy assignment silently omitted other affected pairs in polypharmacy.
  function allDistinct(meds, subjects) {
    var options = subjects.map(function (subject) { return matchingIndices(meds, subject); });
    var out = [], seen = {}, picked = [], used = {};
    function visit(depth) {
      if (depth === subjects.length) {
        var key = picked.slice().sort(function (a, b) { return a - b; }).join("|");
        if (!seen[key]) { seen[key] = true; out.push(picked.slice()); }
        return;
      }
      options[depth].forEach(function (index) {
        if (used[index]) return;
        used[index] = true; picked.push(index); visit(depth + 1); picked.pop(); delete used[index];
      });
    }
    if (subjects.length) visit(0);
    return out;
  }

  // Human-readable drug names for a set of med indices (deduped, generic label).
  function drugNames(meds, indices) {
    var seen = {}, names = [];
    for (var i = 0; i < indices.length; i++) {
      var g = meds[indices[i]].generic;
      if (!seen[g]) { seen[g] = true; names.push(g); }
    }
    return names;
  }

  // Shape a finding from a rule + the med indices that fired it.
  function makeFinding(rule, meds, indices, sourceTitles) {
    return {
      drugs: drugNames(meds, indices),
      severity: rule.severity,
      mechanism: rule.mechanism || "",
      effect: rule.effect || "",
      action: rule.action || "",
      monitoring: rule.monitoring || "",
      source: (rule.sourceId && sourceTitles[rule.sourceId]) || "",
      specialistReview: rule.specialistReview === true,
      sourceUrl: rule.sourceUrl || "",
      evidence: rule.evidence || "",
      ruleId: rule.id || "",
      ruleIds: [rule.id || ""], sourceUrls: rule.sourceUrl ? [rule.sourceUrl] : [],
      clinicalGroup: rule.clinicalGroup || "",
      ruleType: rule.type
    };
  }

  var SEVERITY_BUCKET = {
    contraindicated: "critical",
    major: "major",
    moderate: "moderate",
    minor: "minor",
    monitor: "monitor"
  };

  function checkInteractions(meds, context) {
    context = deriveContext(context);
    var IR = window.INTERACTION_RULES || {};
    if (!normalizeMed._generics) {
      normalizeMed._generics = {};
      (IR.generics || []).forEach(function (g) { normalizeMed._generics[g] = 1; });
    }
    var drugClasses = IR.drugClasses || {};
    var rules = IR.rules || [];
    var sourceTitles = buildSourceTitles(IR);
    var meddrugsList = (window.MEDDRUGS && window.MEDDRUGS._list) || null;

    var result = {
      critical: [], major: [], moderate: [], minor: [], monitor: [],
      duplicates: [], combinations: [],
      reviewedCount: 0,
      coverage: {
        datasetVersion: (IR.version || "") + (IR.generated ? " (" + IR.generated + ")" : ""),
        submittedCount: 0, reviewedCount: 0, classifiedCount: 0,
        unclassified: [], unchecked: [], noRuleCoverage: [],
        datasetAvailable: rules.length > 0, scope: "limited_curated_screen",
        firingRules: rules.length,
        genericsListed: (IR.coverage && IR.coverage.genericsListed) || (IR.generics || []).length,
        classifiedGenerics: (IR.coverage && IR.coverage.classifiedGenerics) || null,
        contextAssessed: context._assessed || {}
      }
    };

    // A taxonomy tag proves identity/classification, not interaction coverage.
    // Report ingredients that have no subjects in an eligible medication rule.
    var coveredGenerics = {}, coveredClasses = {};
    rules.forEach(function (rule) {
      if (rule.type === "context") return;
      var subjects = rule.subjects || [];
      if (subjects.some(function (s) { return s.kind === "class" && s.value.indexOf("epc:") === 0; })) return;
      subjects.forEach(function (s) {
        if (s.kind === "generic") coveredGenerics[s.value] = true;
        if (s.kind === "class") coveredClasses[s.value] = true;
      });
    });

    // 1. Normalize; entries without a resolved generic are recorded as
    //    "unchecked" (previously silently dropped) so the UI can surface them.
    var norm = [];
    var list = Array.isArray(meds) ? meds : [];
    result.coverage.submittedCount = list.length;
    for (var i = 0; i < list.length; i++) {
      var n = normalizeMed(list[i], drugClasses, meddrugsList);
      if (n) {
        norm.push(n);
        n.ingredients.forEach(function (ingredient) {
          var tags = drugClasses[ingredient] || [];
          if (!coveredGenerics[ingredient] && !tags.some(function (tag) { return !!coveredClasses[tag]; }) && result.coverage.noRuleCoverage.indexOf(ingredient) === -1) result.coverage.noRuleCoverage.push(ingredient);
        });
        if (!n.classes || n.classes.length === 0) {
          if (result.coverage.unclassified.indexOf(n.generic) === -1) result.coverage.unclassified.push(n.generic);
        }
      } else {
        var src = list[i] || {};
        var label = (src.raw || src.name || src.brand || src.generic || "").toString().trim();
        if (label && result.coverage.unchecked.indexOf(label) === -1) result.coverage.unchecked.push(label);
      }
    }

    // Group normalized medicines by clinicalKey
    function getClinicalKey(ingredients) {
      if (!ingredients || ingredients.length === 0) return "";
      return ingredients.slice().sort().join("|");
    }

    var dedupedNorm = [];
    var seenKeys = {};
    for (var i = 0; i < norm.length; i++) {
      var n = norm[i];
      var key = getClinicalKey(n.ingredients) || ("unresolved-" + i);
      if (!seenKeys[key]) {
        seenKeys[key] = {
          generic: n.generic,
          ingredients: n.ingredients,
          classes: n.classes,
          strength: n.strength, unit: n.unit, route: n.route,
          products: []
        };
        dedupedNorm.push(seenKeys[key]);
      }
      seenKeys[key].products.push(n);
    }

    result.reviewedCount = dedupedNorm.length;
    result.coverage.reviewedCount = dedupedNorm.length;
    result.coverage.classifiedCount = dedupedNorm.length - result.coverage.unclassified.length;
    if (dedupedNorm.length === 0) return result;

    var SEV_RANK = { contraindicated: 5, major: 4, moderate: 3, minor: 2, monitor: 1 };
    function push(rule, indices) {
      var finding = makeFinding(rule, dedupedNorm, indices, sourceTitles);
      // Context escalation (e.g. colchicine + inhibitor is major, but
      // contraindicated with renal/hepatic impairment).
      if (rule.escalateIfContext && rule.escalateIfContext.flags.some(function (f) { return contextFlagOn(context, f); })) {
        finding.severity = rule.escalateIfContext.severity;
      }
      // Route escalation (oral midazolam + strong CYP3A4 inhibitor).
      if (rule.routeEscalate) {
        var routes = indices.map(function (i) { return String(dedupedNorm[i].route || "").toLowerCase(); });
        if (routes.some(function (r) { return rule.routeEscalate.routes.indexOf(r) !== -1; })) {
          finding.severity = rule.routeEscalate.severity;
        }
      }
      // Dose caps (simvastatin 20 mg with amlodipine etc.): above cap = major,
      // at/below cap = minor note, dose unknown = keep rule severity + prompt.
      if (rule.doseCap) {
        var doseMg = null;
        indices.forEach(function (i) {
          var m = dedupedNorm[i];
          if (m.ingredients.indexOf(rule.doseCap.generic) !== -1 && m.strength != null) {
            var v = Number(m.strength);
            if (isFinite(v)) doseMg = String(m.unit || "mg").toLowerCase() === "g" ? v * 1000 : v;
          }
        });
        if (doseMg != null && doseMg > rule.doseCap.maxMg) {
          finding.severity = "major";
          finding.effect += " Current dose " + doseMg + " mg exceeds the " + rule.doseCap.maxMg + " mg cap.";
        } else if (doseMg != null) {
          finding.severity = "minor";
          finding.effect += " Current dose " + doseMg + " mg is within the " + rule.doseCap.maxMg + " mg cap.";
        } else {
          finding.action += " Confirm the " + rule.doseCap.generic + " dose is at or below " + rule.doseCap.maxMg + " mg daily.";
        }
      }
      var bucket = SEVERITY_BUCKET[finding.severity] || "monitor";
      // One card per drug pair per mechanism family, across severity buckets:
      // keep the highest severity, merge rule ids/sources into it.
      var pairKey = finding.drugs.slice().sort().join("|");
      // Combination rules match every subset (bleeding triad fires 3x on a
      // 4-drug list). Keep only the largest drug set per rule.
      if (rule.type === "combination") {
        var allBuckets = ["critical","major","moderate","minor","monitor"];
        for (var cb = 0; cb < allBuckets.length; cb++) {
          var sameRule = result[allBuckets[cb]].filter(function (f) { return f.ruleId === finding.ruleId; });
          for (var si = 0; si < sameRule.length; si++) {
            var ex = sameRule[si];
            var exSet = ex.drugs, newSet = finding.drugs;
            var exInNew = exSet.every(function (d) { return newSet.indexOf(d) !== -1; });
            var newInEx = newSet.every(function (d) { return exSet.indexOf(d) !== -1; });
            if (newInEx) return; // subset of an existing card
            if (exInNew) {
              result[allBuckets[cb]].splice(result[allBuckets[cb]].indexOf(ex), 1);
              var ci = result.combinations.indexOf(ex);
              if (ci !== -1) result.combinations.splice(ci, 1);
            }
          }
        }
      }
      var buckets = ["critical","major","moderate","minor","monitor"];
      for (var b = 0; b < buckets.length; b++) {
        var existing = result[buckets[b]].filter(function (f) {
          return f.clinicalGroup && finding.clinicalGroup &&
                 f.clinicalGroup === finding.clinicalGroup &&
                 f.drugs.slice().sort().join("|") === pairKey;
        })[0];
        if (existing) {
          if ((SEV_RANK[finding.severity] || 0) > (SEV_RANK[existing.severity] || 0)) {
            // upgrade in place: move to the higher bucket with the richer text
            result[buckets[b]].splice(result[buckets[b]].indexOf(existing), 1);
            finding.ruleIds = existing.ruleIds.concat(finding.ruleIds);
            existing.sourceUrls.forEach(function (url) { if (finding.sourceUrls.indexOf(url) === -1) finding.sourceUrls.push(url); });
            result[bucket].push(finding);
            if (rule.type === "duplicate_generic" || rule.type === "duplicate_class") result.duplicates.push(finding);
            if (rule.type === "combination") result.combinations.push(finding);
          } else {
            existing.ruleIds.push(finding.ruleId);
            finding.sourceUrls.forEach(function (url) { if (existing.sourceUrls.indexOf(url) === -1) existing.sourceUrls.push(url); });
          }
          return;
        }
      }
      result[bucket].push(finding);
      if (rule.type === "duplicate_generic" || rule.type === "duplicate_class") result.duplicates.push(finding);
      if (rule.type === "combination") result.combinations.push(finding);
    }

    // 2. Evaluate each rule.
    for (var r = 0; r < rules.length; r++) {
      var rule = rules[r];
      var subjects = rule.subjects || [];

      if (rule.type === "pair") {
        // Both subjects present, satisfied by DIFFERENT meds.
        if (subjects.length < 2) continue;
        allDistinct(dedupedNorm, [subjects[0], subjects[1]]).forEach(function (indices) { push(rule, indices); });

      } else if (rule.type === "duplicate_generic") {
        // Explicit duplicate_generic rules (if any exist in ruleset)
        var counts = {};
        var firedGenerics = {};
        for (var g = 0; g < dedupedNorm.length; g++) {
          var gen = dedupedNorm[g].generic;
          counts[gen] = (counts[gen] || 0) + 1;
          if (counts[gen] >= 2 && !firedGenerics[gen]) {
            firedGenerics[gen] = true;
            var idxs = [];
            for (var m = 0; m < dedupedNorm.length; m++) if (dedupedNorm[m].generic === gen) idxs.push(m);
            push(rule, idxs);
          }
        }

      } else if (rule.type === "duplicate_class") {
        // >= 2 DISTINCT meds carry the class.
        var cls = subjects[0] && subjects[0].value;
        var members = matchingIndices(dedupedNorm, { kind: "class", value: cls });
        if (members.length >= 2) push(rule, members);

      } else if (rule.type === "combination") {
        // EVERY subject satisfied by distinct meds.
        allDistinct(dedupedNorm, subjects).forEach(function (indices) { push(rule, indices); });

      } else if (rule.type === "context") {
        // Drug/class subject present AND the named context flag is true.
        var drugSubjects = [], ctxValues = [];
        for (var s = 0; s < subjects.length; s++) {
          if (subjects[s].kind === "context") ctxValues.push(subjects[s].value);
          else drugSubjects.push(subjects[s]);
        }
        var ctxOn = ctxValues.length > 0 && ctxValues.every(function (v) { return contextFlagOn(context, v); });
        if (!ctxOn) continue;
        // At least one med must satisfy each drug/class subject (distinct not required).
        var indices = [];
        var allPresent = drugSubjects.every(function (ds) {
          var hit = matchingIndices(dedupedNorm, ds);
          if (hit.length === 0) return false;
          for (var h = 0; h < hit.length; h++) if (indices.indexOf(hit[h]) === -1) indices.push(hit[h]);
          return true;
        });
        if (allPresent && drugSubjects.length > 0) push(rule, indices);
      }
    }

    // 3. Hidden same-ingredient duplication. Flag the SAME active ingredient
    //    present in two or more DIFFERENT products when at least one of them is a
    //    combination product (e.g. standalone pantoprazole + a combo that also
    //    contains pantoprazole, or the same ingredient in two different combos).
    //    Dose/composition variants of ONE single drug are already collapsed into
    //    a single product and are intentionally NOT flagged here (no false alarm
    //    from picking Drug-Index dose cards).
    var ingGroups = {};
    for (var a = 0; a < dedupedNorm.length; a++) {
      var grp = dedupedNorm[a];
      for (var b = 0; b < grp.ingredients.length; b++) {
        (ingGroups[grp.ingredients[b]] = ingGroups[grp.ingredients[b]] || []).push(grp);
      }
    }
    Object.keys(ingGroups).forEach(function (ing) {
      var grps = ingGroups[ing];
      if (grps.length < 2) return;                                             // only one product carries it
      if (!grps.some(function (g) { return g.ingredients.length > 1; })) return; // all single-drug variants → skip
      var products = grps.map(function (g) { return g.generic; })
                         .filter(function (v, i, arr) { return arr.indexOf(v) === i; });
      var finding = {
        drugs: products,
        severity: "moderate",
        mechanism: "The same active ingredient (" + ing + ") is present in more than one of the listed medicines, including a combination product.",
        effect: "Therapeutic duplication: unintended double dosing of " + ing + " and additive adverse-effect risk.",
        action: "Confirm this is intended; consolidate to a single source of " + ing + " at the intended total dose.",
        monitoring: "Reconcile the medication list and remove the duplicate source.",
        source: "",
        specialistReview: false,
        ruleType: "duplicate_generic"
      };
      result.moderate.push(finding);
      result.duplicates.push(finding);
    });

    // Suppress generic duplicate-class cards already explained by a specific
    // finding for the same drugs (tramadol+SSRI must not show serotonin +
    // duplicate-serotonergic + duplicate-QT as three major cards).
    ["critical","major","moderate","minor","monitor"].forEach(function (b) {
      result[b] = result[b].filter(function (f) {
        if (f.ruleType !== "duplicate_class") return true;
        var key = f.drugs.slice().sort().join("|");
        var specific = ["critical","major","moderate"].some(function (b2) {
          return result[b2].some(function (g) {
            return g !== f && g.ruleType !== "duplicate_class" &&
                   g.drugs.slice().sort().join("|") === key &&
                   (g.clinicalGroup === f.clinicalGroup ||
                    ["qt","serotonin","cns-sedation"].indexOf(f.clinicalGroup) !== -1);
          });
        });
        return !specific;
      });
    });
    result.duplicates = result.duplicates.filter(function (f) {
      return ["critical","major","moderate","minor","monitor"].some(function (b) { return result[b].indexOf(f) !== -1; });
    });
    // Sort each bucket: contraindicated first within critical, then by drug names.
    ["critical","major","moderate","minor","monitor"].forEach(function (b) {
      result[b].sort(function (a, c) { return a.drugs.join().localeCompare(c.drugs.join()); });
    });
    return result;
  }

  window.INTERACTIONS = { checkInteractions: checkInteractions };
})();
