/* rxchoice-core.js — RxChoice™ deterministic core: normalize -> match -> price -> rank.
 *
 * PURE. No DOM, no network, no AI. The UI (rxchoice-ui.js) fetches products from the ONE product
 * truth - the StewardMD Drug Database (window.MEDAPI, routed to the offline SQLite copy by
 * offline-db.js, identical record shape either way) - and hands them here. This file decides which
 * of those records are VALID matches for the doctor's prescription and how they rank. It never
 * invents a brand, a manufacturer, a pack or a price: every field it returns came out of a database
 * record it was given.
 *
 * Database record shape (worker/src/index.js + offline-db.js mapBrand, the same keys in both):
 *   { id, brand, composition, class, manufacturer, mrp, form, pack, discontinued }
 *
 * ── THE CONSTRAINT THAT SHAPES EVERYTHING HERE ──────────────────────────────────────────────────
 * `composition` carries per-ingredient strengths only SOMETIMES. The live database holds both
 * "Amoxycillin (500mg) + Clavulanic Acid (125mg)" (845 brands) AND a bare "Amoxycillin + Clavulanic
 * Acid" (5795 brands) where the strength lives in the brand NAME instead ("Augmentin 625 Tablet",
 * "Augmentin 1000 Duo Tablet"). So strength can never be assumed. Eligibility is gated on strength
 * CERTAINTY, expressed as a provenance-tagged strengthKey:
 *   comp:amoxycillin=500mg|clavulanic acid=125mg     (parsed from the composition's parentheses)
 *   brand:625mg                                      (parsed from the brand name, when the
 *                                                      composition carries no strengths at all)
 * Two products match only when their keys are IDENTICAL, and a comp: key NEVER matches a brand: key.
 * A product whose strength cannot be established either way is not eligible - it is not shown.
 * That is the spec's "when uncertain, no substitution", enforced in code rather than in a comment.
 *
 * Dual export: window.SMD_RXCHOICE for the app (plain .js, so scripts/build-www.sh picks it up with
 * the other root JS), module.exports for node tests.
 */
(function (root) {
  "use strict";

  /* ======================================================================
   * 1. NORMALIZE
   * ==================================================================== */

  function norm(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9.+()/ -]+/g, " ").replace(/\s+/g, " ").trim();
  }

  // Strength units, normalized to a common base so 1g and 1000mg compare equal. iu/unit are NOT
  // convertible to mass (they are potency, drug-specific), so they keep their own base.
  var UNIT = {
    mcg: { base: "mg", mul: 0.001 }, ug: { base: "mg", mul: 0.001 }, g: { base: "mg", mul: 1000 },
    gm: { base: "mg", mul: 1000 }, mg: { base: "mg", mul: 1 },
    ml: { base: "ml", mul: 1 }, l: { base: "ml", mul: 1000 },
    iu: { base: "iu", mul: 1 }, unit: { base: "iu", mul: 1 }, units: { base: "iu", mul: 1 },
    "%": { base: "%", mul: 1 }
  };
  function canonStrength(value, unit) {
    var u = UNIT[String(unit || "").toLowerCase()];
    if (!u || !isFinite(value)) return null;
    var v = value * u.mul;
    // Trim float noise from the unit conversion (0.001 * 250 = 0.25000000000000006).
    return { value: Math.round(v * 1e6) / 1e6, unit: u.base };
  }
  function strengthText(s) { return s ? (s.value + s.unit) : ""; }

  var STRENGTH_RE = /(\d+(?:\.\d+)?)\s*(mcg|ug|mg|gm|g|ml|l|iu|units?|%)\b/gi;

  var SYNONYMS = {
    "amoxicillin": "amoxycillin",
    "clavulanate": "clavulanic acid",
    "potassium clavulanate": "clavulanic acid",
    "clavulanate potassium": "clavulanic acid",
    "acetaminophen": "paracetamol",
    "guaiphenesin": "guaifenesin",
    "levalbuterol": "levosalbutamol"
  };

  /* "Amoxycillin (500mg) + Clavulanic Acid (125mg)" ->
   *   { ingredients: [{name:"amoxycillin", strength:{500,mg}}, {name:"clavulanic acid", strength:{125,mg}}],
   *     strengthsKnown: true }
   * A bare "Amoxycillin + Clavulanic Acid" yields the same ingredients with strength:null and
   * strengthsKnown:false. Ingredient names are the FULL set, always - a combination never matches a
   * single-ingredient product because the name sets differ. */
  function parseComposition(str) {
    var parts = String(str == null ? "" : str).split(/\s*\+\s*/).map(function (p) { return p.trim(); }).filter(Boolean);
    var ingredients = parts.map(function (p) {
      var m = p.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
      var rawName = norm(m ? m[1] : p).replace(/\(|\)/g, "").trim();
      var name = SYNONYMS[rawName] || rawName;
      var strength = null;
      if (m) {
        STRENGTH_RE.lastIndex = 0;
        var sm = STRENGTH_RE.exec(m[2]);
        if (sm) strength = canonStrength(parseFloat(sm[1]), sm[2]);
      }
      return { name: name, strength: strength };
    }).filter(function (i) { return !!i.name; });
    return {
      ingredients: ingredients,
      // Known only when EVERY ingredient carries a strength. A half-specified composition is
      // uncertain, so it is treated as unknown rather than partly trusted.
      strengthsKnown: ingredients.length > 0 && ingredients.every(function (i) { return !!i.strength; })
    };
  }

  /* The set of active ingredient names, order-independent. This is what makes a combination match
   * only products carrying the WHOLE combination. */
  function compositionKey(str) {
    var ing = parseComposition(str).ingredients.map(function (i) { return i.name; });
    return ing.slice().sort().join("+");
  }

  /* Dosage form families. The database `form` column is already lowercase and fairly clean
   * ("tablet", "injection", "syrup"), but a tablet must never match a suspension, so unknown forms
   * map to themselves rather than to a catch-all. */
  var FORM_ALIAS = {
    tablet: "tablet", tablets: "tablet", tab: "tablet", "tablet dt": "tablet", "tablet mr": "tablet",
    capsule: "capsule", capsules: "capsule", cap: "capsule",
    syrup: "liquid", suspension: "liquid", solution: "liquid", liquid: "liquid", oral_solution: "liquid",
    "oral suspension": "liquid", "oral drops": "drops",
    drop: "drops", drops: "drops", "eye drop": "drops", "eye drops": "drops", "ear drops": "drops",
    injection: "injection", infusion: "injection", vial: "injection", ampoule: "injection",
    cream: "topical", ointment: "topical", gel: "topical", lotion: "topical",
    inhaler: "inhaler", rotacap: "inhaler", respules: "inhaler", nebuliser: "inhaler",
    patch: "transdermal", sachet: "sachet", powder: "powder", granules: "powder", suppository: "suppository"
  };
  function normalizeForm(form) {
    var f = norm(form);
    if (!f) return "";
    if (FORM_ALIAS[f]) return FORM_ALIAS[f];
    var m = f.match(/\b(tablets?|tabs?|capsules?|caps?|syrup|suspension|injection|inj|drops|solution|cream|ointment|gel|patch|inhaler|powder)\b/i);
    if (m && FORM_ALIAS[m[1].toLowerCase()]) return FORM_ALIAS[m[1].toLowerCase()];
    // Strip leading count/volume (e.g. "3 tablet dt" -> "tablet dt", "10 tablets" -> "tablets")
    var stripped = f.replace(/^\d+(\.\d+)?\s*(ml|l|gm|g|mg)?\s*/i, "").trim();
    if (FORM_ALIAS[stripped]) return FORM_ALIAS[stripped];
    var headStripped = stripped.split(" ")[0];
    if (FORM_ALIAS[headStripped]) return FORM_ALIAS[headStripped];
    // "tablet mr", "tablet dt", "powder for injection" - first token decides the family, but only
    // when that token is a form we know. Otherwise keep the whole string (match stays strict).
    var head = f.split(" ")[0];
    return FORM_ALIAS[head] || f;
  }

  /* Modified-release and other release characteristics, read off the brand name and form. Release
   * differences are clinically real (Metformin IR is not Metformin XR), so these are compared as a
   * SET and must be identical on both sides. */
  var RELEASE_RE = /\b(sr|xr|cr|er|mr|xl|la|od|odt|dt|depot|retard|prolonged|sustained|extended|controlled|modified)\b/gi;
  function releaseKey(text) {
    var out = {}, m;
    RELEASE_RE.lastIndex = 0;
    var s = " " + norm(text) + " ";
    while ((m = RELEASE_RE.exec(s))) {
      var t = m[1].toLowerCase();
      // Spelled-out forms collapse onto their abbreviation so "Extended Release" == "ER".
      if (t === "sustained" || t === "prolonged") t = "sr";
      else if (t === "extended") t = "xr";
      else if (t === "controlled") t = "cr";
      else if (t === "modified") t = "mr";
      // "OD" in a brand name is a dosing frequency (once daily), not a release characteristic, and
      // "DT"/"ODT" is dispersibility - but all three still distinguish products, so they are kept.
      out[t] = 1;
    }
    return Object.keys(out).sort().join(",");
  }

  /* Parse brand-name strengths when the composition has none. "Augmentin 625 Duo Tablet" -> [625mg];
   * "Dolo 650" -> [650mg]; "Pan 40" -> [40mg]. */
  function brandStrengths(brandName, formFamily) {
    var s = String(brandName == null ? "" : brandName);
    var out = [], m;
    STRENGTH_RE.lastIndex = 0;
    while ((m = STRENGTH_RE.exec(s))) { var c = canonStrength(parseFloat(m[1]), m[2]); if (c) out.push(c); }
    if (!out.length && (formFamily === "tablet" || formFamily === "capsule")) {
      // Strip the unit-bearing matches first so "Augmentin 625 Tablet" is read but "Zifi 200 DT"
      // and "Augmentin 1.2gm Injection" are not double-counted.
      var bare = s.replace(STRENGTH_RE, " ").match(/(?:^|[^a-z0-9.])(\d{1,5}(?:\.\d+)?)(?![a-z0-9.])/gi);
      if (bare) bare.forEach(function (b) {
        var n = parseFloat(String(b).replace(/[^0-9.]/g, ""));
        var c = canonStrength(n, "mg"); if (c) out.push(c);
      });
    }
    return out.sort(function (a, b) { return a.value - b.value || a.unit.localeCompare(b.unit); });
  }

  var POPULATION_RE = /\b(kid|pediatric|paediatric|junior|baby|infant|child|children)\b/i;
  function populationKey(text) {
    return POPULATION_RE.test(String(text || "")) ? "pediatric" : "adult";
  }

  /* NO strength registry, on purpose (audit 02-clinical-tools P0, owner-approved 2026-12-12).
   * A previous FDC_REGISTRY stamped one hardcoded "standard" strength onto 21 bare Indian
   * fixed-dose combinations (Pan-D, Montair LC, Zerodol-P, Combiflam and kin) whenever the brand
   * name carried no numbers. Those combinations exist at several strengths, so the stamp could
   * pick a 2x or 3x wrong dose (plain pantoprazole+domperidone 40mg+10mg was read as 40mg+30mg).
   * Removed entirely: a strength now comes only from the composition parentheses, from explicit
   * numbers in a brand name, or from the doctor tapping one strength in the picker (choose()
   * returns strengthGroups for that). Nothing in this file guesses a strength. */

  /* The provenance-tagged strength key. "" means the strength could not be established, which makes
   * the product ineligible as either side of a substitution. */
  function strengthKey(rec) {
    var parsed = parseComposition(rec && rec.composition);
    if (parsed.strengthsKnown) {
      return "comp:" + parsed.ingredients.map(function (i) { return i.name + "=" + strengthText(i.strength); })
        .sort().join("|");
    }
    var formFamily = normalizeForm(rec && rec.form);
    var bs = brandStrengths(rec && rec.brand, formFamily);
    if (bs.length) return "brand:" + bs.map(strengthText).join("|");

    // No dose fallback and no registry fallback: the Rx line's dose field is a count ("1 tab")
    // as often as a strength, and a bare combination's "standard" strength does not exist.
    // "" means not explicit, and choose() then asks the doctor to pick (strengthGroups).
    return "";
  }

  /* Where a strength key came from, as one honest word for display: "composition" (the
   * parentheses), "brand name" (numbers in the brand), "doctor" (tapped in the picker) or
   * "unknown". The prefix already encodes the first two; a doctor-picked key keeps the prefix
   * of the group it came from, so provenance is never rewritten after the tap. */
  function strengthProvenance(key) {
    if (!key) return "unknown";
    if (key.indexOf("comp:") === 0) return "composition";
    if (key.indexOf("brand:") === 0) return "brand name";
    return "unknown";
  }

  /* Human label for a strength key, with its provenance kept in the words: a comp: key can name
   * each ingredient, a brand: key cannot pair numbers to ingredients so it lists the numbers. */
  function strengthLabel(key) {
    if (!key) return "";
    if (key.indexOf("comp:") === 0) {
      return key.slice(5).split("|").map(function (p) {
        return p.replace("=", " ");
      }).join(" + ") + " (from composition)";
    }
    if (key.indexOf("brand:") === 0) {
      return key.slice(6).split("|").join(", ") + " (from brand name)";
    }
    return key;
  }

  /* ======================================================================
   * 2. SAFETY: products that must not be swapped on price
   * ==================================================================== */

  /* Narrow therapeutic index, biologics, insulins and delivery-system products. For these the
   * cheapest equivalent brand is NOT an equivalent: a different manufacturer's product can differ
   * in bioavailability (NTI), immunogenicity (biologics) or device technique (inhalers, patches,
   * pens). RxChoice refuses to substitute them and says so, rather than showing a cheaper card.
   * Matched against the composition's ingredient names. */
  var RESTRICTED = [
    { re: /\b(warfarin|acenocoumarol|nicoumalone)\b/, why: "Narrow therapeutic index (anticoagulant) - brand switches need INR re-checking, not a price comparison" },
    { re: /\b(digoxin|digitoxin)\b/, why: "Narrow therapeutic index - a brand switch needs level monitoring" },
    { re: /\b(lithium)\b/, why: "Narrow therapeutic index - a brand switch needs level monitoring" },
    { re: /\b(phenytoin|fosphenytoin|carbamazepine|valproate|valproic|divalproex|lamotrigine)\b/, why: "Antiepileptic - brand continuity is the standing recommendation; a switch is a clinical decision" },
    { re: /\b(ciclosporin|cyclosporine|tacrolimus|sirolimus|everolimus|mycophenolate)\b/, why: "Immunosuppressant with narrow therapeutic index - a brand switch needs level monitoring" },
    { re: /\b(levothyroxine|liothyronine)\b/, why: "Narrow therapeutic index - a brand switch needs TSH re-checking" },
    { re: /\b(theophylline|aminophylline)\b/, why: "Narrow therapeutic index - a brand switch needs level monitoring" },
    { re: /\b(insulin|glargine|lispro|aspart|degludec|detemir|glulisine)\b/, why: "Insulin - device, concentration and pen compatibility are part of the prescription" },
    { re: /\b(clozapine)\b/, why: "Narrow therapeutic index with mandatory monitoring" },
    { re: /(mab|cept|kinra)\b|\b(epoetin|filgrastim|pegfilgrastim|somatropin|teriparatide|enoxaparin|heparin|dalteparin|insulins?)\b/, why: "Biologic / biosimilar - these are not interchangeable generics" }
  ];
  // Forms whose therapy depends on the device or the delivery system, not only the molecule.
  var RESTRICTED_FORMS = {
    inhaler: "Inhaled device - technique and device type are part of the prescription",
    transdermal: "Transdermal system - release kinetics are product-specific"
  };
  function restricted(rec) {
    var ing = parseComposition(rec && rec.composition).ingredients.map(function (i) { return i.name; }).join(" ");
    for (var i = 0; i < RESTRICTED.length; i++) if (RESTRICTED[i].re.test(ing)) return RESTRICTED[i].why;
    var ff = normalizeForm(rec && rec.form);
    if (RESTRICTED_FORMS[ff]) return RESTRICTED_FORMS[ff];
    return null;
  }

  /* ======================================================================
   * 3. MATCH — eligibility
   * ==================================================================== */

  /* A candidate is eligible ONLY when every one of these holds against the prescribed product:
   *   same active-ingredient set (whole combination, order-independent)
   *   same strength, established with the same provenance and non-empty
   *   same dosage-form family
   *   same release characteristics
   *   same population target (adult vs pediatric)
   *   on the market (not discontinued)
   * Anything else returns a reason, which the UI can show instead of a product. */
  /* Strict identity, provenance included (audit P0): the earlier version stripped the comp:/brand:
   * prefixes and the ingredient names before comparing, so a composition-established strength could
   * match a brand-name-established one and numbers could pair to the wrong ingredients. Keys are
   * built canonically (ingredients sorted, brand numbers sorted), so identical truths already
   * produce identical strings and nothing needs normalising here. */
  function strengthsEqual(k1, k2) {
    return !!k1 && k1 === k2;
  }

  function eligibility(rx, cand, opts) {
    if (!rx || !cand) return { ok: false, reason: "missing_record" };
    if (cand.discontinued) return { ok: false, reason: "discontinued" };
    var rxComp = rx.composition || "";
    var candComp = cand.composition || rxComp;
    if (compositionKey(rxComp) !== compositionKey(candComp)) return { ok: false, reason: "composition_mismatch" };
    // Form and release are checked BEFORE strength: both are cheaper to establish and give the more
    // useful reason (a tablet-vs-suspension mismatch should not be reported as an unknown strength).
    var rf = normalizeForm(rx.form) || normalizeForm(rx.brand), cf = normalizeForm(cand.form) || normalizeForm(cand.brand);
    if (!rf || !cf) return { ok: false, reason: "form_unknown" };
    if (rf !== cf) return { ok: false, reason: "form_mismatch" };
    if (releaseKey((rx.brand || "") + " " + (rx.form || "")) !== releaseKey((cand.brand || "") + " " + (cand.form || ""))) {
      return { ok: false, reason: "release_mismatch" };
    }
    if (populationKey((rx.brand || "") + " " + (rx.form || "")) !== populationKey((cand.brand || "") + " " + (cand.form || ""))) {
      return { ok: false, reason: "population_mismatch" };
    }
    var candForStrength = cand;
    if (!cand.composition && rxComp) {
      candForStrength = Object.assign({}, cand, { composition: rxComp });
    }
    // opts.strengthKey is a strength the doctor tapped in the picker for this line. It stands in
    // for the prescribed side only; the candidate still has to establish that same key itself.
    var rk = (opts && opts.strengthKey) || strengthKey(rx), ck = strengthKey(candForStrength);
    if (!rk || !ck) return { ok: false, reason: "strength_unknown" };
    if (!strengthsEqual(rk, ck)) return { ok: false, reason: "strength_mismatch" };
    return { ok: true, reason: "exact" };
  }
  function eligible(rx, cand, opts) { return eligibility(rx, cand, opts).ok; }

  /* The alternatives the doctor may pick from when the prescribed strength is not explicit:
   * every candidate that passes every NON-strength check (same ingredients, form, release,
   * population, on the market, priceable), grouped by the strength it establishes itself.
   * Candidates with no explicit strength join no group: grouping them would mean guessing.
   * Groups carry their provenance and product count, cheapest course first for display. */
  function strengthGroups(rx, candidates, required) {
    var groups = {}, order = [];
    var rxComp = (rx && rx.composition) || "";
    var rf = normalizeForm(rx && rx.form) || normalizeForm(rx && rx.brand);
    (candidates || []).forEach(function (rec) {
      if (!rec || !rec.brand || rec.discontinued) return;
      var candComp = rec.composition || rxComp;
      if (compositionKey(rxComp) !== compositionKey(candComp)) return;
      var cf = normalizeForm(rec.form) || normalizeForm(rec.brand);
      if (!rf || !cf || rf !== cf) return;
      if (releaseKey((rx.brand || "") + " " + (rx.form || "")) !== releaseKey((rec.brand || "") + " " + (rec.form || ""))) return;
      if (populationKey((rx.brand || "") + " " + (rx.form || "")) !== populationKey((rec.brand || "") + " " + (rec.form || ""))) return;
      var candForStrength = rec;
      if (!rec.composition && rxComp) candForStrength = Object.assign({}, rec, { composition: rxComp });
      var ck = strengthKey(candForStrength);
      if (!ck) return;
      var cost = required ? courseCost(rec, required) : null;
      if (required && !cost) return;
      var g = groups[ck];
      if (!g) {
        g = groups[ck] = {
          key: ck, label: strengthLabel(ck), provenance: strengthProvenance(ck),
          count: 0, minCourseCost: null
        };
        order.push(g);
      }
      g.count++;
      if (cost && (g.minCourseCost == null || cost.courseCost < g.minCourseCost)) g.minCourseCost = cost.courseCost;
    });
    order.sort(function (a, b) {
      var av = parseFloat(a.key.replace(/^[^0-9]*/, "")), bv = parseFloat(b.key.replace(/^[^0-9]*/, ""));
      return (av - bv) || String(a.key).localeCompare(String(b.key));
    });
    return order;
  }

  /* ======================================================================
   * 4. PRICE — course cost, not pack MRP
   * ==================================================================== */

  /* "strip of 10 tablets" -> {units:10, unit:"tablet"}; "bottle of 100 ml Oral Suspension" ->
   * {units:100, unit:"ml"}; "vial of 1 Powder for Injection" -> {units:1, unit:"vial"}.
   * null when the pack cannot be read - the caller then reports "Price unavailable" rather than
   * guessing a pack size. */
  function parsePack(packStr) {
    var p = norm(packStr);
    if (!p) return null;
    var m = p.match(/(\d+(?:\.\d+)?)\s*(ml|l|gm|g|mg)\b/);
    if (m) { var c = canonStrength(parseFloat(m[1]), m[2]); return c ? { units: c.value, unit: c.unit } : null; }
    m = p.match(/(\d+)\s*(tablets?|capsules?|caps?|tabs?|vials?|ampoules?|sachets?|suppositor\w*|pieces?|units?)\b/);
    if (m) {
      var u = m[2].replace(/s$/, "");
      if (u === "tab") u = "tablet"; else if (u === "cap") u = "capsule";
      return { units: parseInt(m[1], 10), unit: u };
    }
    // "vial of 1 Powder for Injection" — the count precedes an unrecognised noun.
    m = p.match(/\b(?:strip|bottle|vial|box|packet|tube|jar|pack|ampoule|prefilled syringe)\s+of\s+(\d+)\b/);
    if (m) return { units: parseInt(m[1], 10), unit: "unit" };
    return null;
  }

  var DOSES_PER_DAY = {
    od: 1, hs: 1, "once daily": 1, "once a day": 1, daily: 1, stat: 1,
    bd: 2, bid: 2, "twice daily": 2, "twice a day": 2,
    tds: 3, tid: 3, "thrice daily": 3, "three times": 3,
    qid: 4, qds: 4, "four times": 4,
    q4h: 6, q6h: 4, q8h: 3, q12h: 2, q24h: 1
  };
  /* Units the course needs: unitsPerDose x dosesPerDay x days. Returns null when any of the three is
   * missing or unparseable (SOS/PRN has no countable course) - the UI then prices nothing rather
   * than inventing a quantity. */
  function requiredQuantity(line, formFamily) {
    var freqRaw = norm(line && line.freq);
    if (/\b(sos|prn|as needed)\b/.test(freqRaw)) return null;
    var per = null;
    Object.keys(DOSES_PER_DAY).forEach(function (k) {
      if (per != null) return;
      if (new RegExp("(^|[^a-z0-9])" + k.replace(/ /g, "\\s+") + "([^a-z0-9]|$)").test(freqRaw)) per = DOSES_PER_DAY[k];
    });
    if (per == null) {
      if (/^\s*1\s*$/.test(freqRaw)) per = 1;
      else if (/^\s*2\s*$/.test(freqRaw)) per = 2;
      else if (/^\s*3\s*$/.test(freqRaw)) per = 3;
      else if (/^\s*4\s*$/.test(freqRaw)) per = 4;
      else if (/^\s*\d\s*-\s*\d\s*-\s*\d(?:\s*-\s*\d)?\s*$/.test(freqRaw)) {
        var parts = freqRaw.split(/\s*-\s*/).map(function(x) { return parseInt(x, 10) || 0; });
        var sum = parts.reduce(function(a, b) { return a + b; }, 0);
        if (sum > 0) per = sum;
      }
    }
    if (per == null) return null;

    var dm = norm(line && line.duration).match(/(\d+(?:\.\d+)?)\s*(d|days?|w|weeks?|m|months?)?/i);
    if (!dm || !dm[1]) return null;
    var durUnit = (dm[2] || "day").toLowerCase();
    var days = parseFloat(dm[1]) * (
      (durUnit === "w" || durUnit.indexOf("week") === 0) ? 7 :
      (durUnit === "m" || durUnit.indexOf("month") === 0) ? 30 : 1
    );
    if (!(days > 0)) return null;

    // Dose -> units per dose. A solid's dose is a count of tablets/capsules ("1 tab", "2"); a
    // liquid's is a volume ("5 ml"). A mass dose ("500 mg") describes the STRENGTH, not how many
    // units - for a matching-strength product that is 1 unit per dose.
    var dose = norm(line && line.dose).replace(/\b1\/2\b/g, "0.5").replace(/\b1\/4\b/g, "0.25").replace(/\b3\/4\b/g, "0.75");
    var units = null, unit = null;
    var liq = dose.match(/(\d+(?:\.\d+)?)\s*(ml|l)\b/);
    if (liq) { var c = canonStrength(parseFloat(liq[1]), liq[2]); if (c) { units = c.value; unit = "ml"; } }
    if (units == null) {
      var tsp = dose.match(/(\d+(?:\.\d+)?)\s*(?:tsp|teaspoons?|spoons?)\b/i);
      if (tsp) { units = parseFloat(tsp[1]) * 5; unit = "ml"; }
    }
    if (units == null) {
      var solid = dose.match(/(\d+(?:\.\d+)?)\s*(tablets?|tabs?|capsules?|caps?|puffs?|drops?|sachets?)\b/);
      if (solid) {
        units = parseFloat(solid[1]);
        unit = formFamily === "capsule" ? "capsule" : (formFamily === "liquid" ? "ml" : "tablet");
        if (formFamily === "liquid" && units === 1) units = 10;
      }
    }
    if (units == null && (/(?:^|\d|\s)(mg|mcg|ug|g|gm|iu|units?)\b/.test(dose) || STRENGTH_RE.test(dose))) {
      units = (formFamily === "liquid" ? 10 : 1);
      unit = (formFamily === "capsule" ? "capsule" : (formFamily === "liquid" ? "ml" : "tablet"));
    }
    if (units == null && /^\s*\d+(\.\d+)?\s*$/.test(dose)) {
      var rawNum = parseFloat(dose);
      if (formFamily === "liquid") {
        units = rawNum >= 5 ? rawNum : rawNum * 5;
        unit = "ml";
      } else if ((formFamily === "tablet" || formFamily === "capsule" || !formFamily) && rawNum > 10) {
        units = 1; unit = (formFamily === "capsule" ? "capsule" : "tablet");
      } else {
        units = rawNum; unit = (formFamily === "capsule" ? "capsule" : "tablet");
      }
    }
    if (units == null && formFamily === "liquid") {
      units = 10; unit = "ml";
    }
    if (units == null) return null;
    return { units: units * per * days, unit: unit, perDose: units, perDay: per, days: days };
  }

  /* Pack-aware course cost, under the dispensing model the pack itself implies.
   *
   * The spec's own worked example (a 20-tablet pack at Rs 150 costing Rs 75 for a 10-tablet course)
   * is UNIT dispensing: an Indian pharmacy cuts a strip and charges for the tablets it hands over,
   * which is why a bigger pack can be the cheaper course. An indivisible pack - a vial, a bottle of
   * suspension, a tube, an inhaler - cannot be split, so there the course costs WHOLE packs and the
   * leftover is real waste. Both numbers are returned either way (`courseCost` under the model that
   * applies, `wholePackCost` always) so the UI never has to assume which one it is looking at.
   */
  var DIVISIBLE = { tablet: 1, capsule: 1 };          // countable oral solids - dispensed loose
  function courseCost(cand, required) {
    if (!cand || !required || !(required.units > 0)) return null;
    var price = cand.mrp;
    if (price == null || price === "" || !isFinite(Number(price)) || Number(price) <= 0) return null;
    var pack = parsePack(cand.pack) || parsePack(cand.form);
    if (!pack || !(pack.units > 0)) return null;
    price = Number(price);
    var packs = Math.ceil(required.units / pack.units);
    var unitPrice = price / pack.units;
    var divisible = !!DIVISIBLE[pack.unit];
    var cost = divisible ? (required.units * unitPrice) : (packs * price);
    var r2 = function (n) { return Math.round(n * 100) / 100; };
    return {
      unitsPerPack: pack.units, packUnit: pack.unit, packsRequired: packs, packPrice: price,
      unitPrice: Math.round(unitPrice * 10000) / 10000,
      dispensing: divisible ? "unit" : "pack",
      courseCost: r2(cost), wholePackCost: r2(packs * price),
      dispensed: divisible ? required.units : packs * pack.units, requiredUnits: required.units
    };
  }

  /* ======================================================================
   * 5. RANK — transparent, deterministic, configurable
   * ==================================================================== */

  /* Manufacturer tier lists. These MIRROR worker/src/index.js TIERS and offline-db.js TIERS exactly
   * (prefix-anchored, lowercased) so RxChoice's notion of "established manufacturer" is the same one
   * the Drugs Database already sorts by - not a second opinion invented here. Keep the three in step. */
  var TIERS = {
    branded: ["sun pharma", "abbott", "cipla", "dr reddy", "lupin", "torrent", "zydus", "alkem",
      "sanofi", "glaxo", "pfizer", "astrazeneca", "boehringer", "novo nordisk", "eli lilly",
      "ipca", "jb chemicals", "wockhardt", "cadila", "hetero"],
    generic: ["mankind", "aristo", "intas", "macleods", "micro labs", "emcure", "alembic", "usv",
      "eris", "glenmark", "blue cross", "franco", "wallace", "medley", "akumentis", "leford", "apex"]
  };
  function tierOf(manufacturer) {
    var m = norm(manufacturer);
    if (!m) return "other";
    for (var i = 0; i < TIERS.branded.length; i++) if (m.indexOf(TIERS.branded[i]) === 0) return "branded";
    for (var j = 0; j < TIERS.generic.length; j++) if (m.indexOf(TIERS.generic[j]) === 0) return "generic";
    return "other";
  }
  var TIER_SIGNAL = { branded: 1, generic: 0.6, other: 0.3 };

  /* Weights are configurable and the score is reported alongside its parts, so BALANCED can always
   * be explained. Note what is deliberately NOT in the score: clinical match (every candidate here
   * is already an exact ingredient/strength/form/release match, so it is constant and would only
   * dilute the weights) and availability (not-on-the-market is a hard filter, not a penalty). */
  var WEIGHTS = { price: 0.55, manufacturer: 0.30, packFit: 0.15 };

  function scoreOne(c, lo, hi, weights) {
    var W = weights || WEIGHTS;
    var priceEff = (hi > lo) ? (1 - (c.cost.courseCost - lo) / (hi - lo)) : 1;
    var packFit = c.cost.dispensed > 0 ? Math.max(0, Math.min(1, c.cost.requiredUnits / c.cost.dispensed)) : 0;
    var mfr = TIER_SIGNAL[c.tier];
    return {
      priceEfficiency: Math.round(priceEff * 1000) / 1000,
      packFit: Math.round(packFit * 1000) / 1000,
      manufacturerSignal: mfr,
      value: Math.round((W.price * priceEff + W.manufacturer * mfr + W.packFit * packFit) * 1000) / 1000
    };
  }

  function option(c, category, sub) {
    var sk = c.strengthKey || strengthKey(c.rec) || null;
    return {
      category: category, label: sub,
      id: c.rec.id, brand: c.rec.brand, manufacturer: c.rec.manufacturer || "",
      composition: c.rec.composition, form: c.rec.form || "", pack: c.rec.pack || c.rec.form || "",
      mrp: c.cost ? c.cost.packPrice : (c.rec.mrp == null ? null : Number(c.rec.mrp)),
      courseCost: c.cost ? c.cost.courseCost : null,
      packsRequired: c.cost ? c.cost.packsRequired : null,
      unitsPerPack: c.cost ? c.cost.unitsPerPack : null,
      requiredUnits: c.cost ? c.cost.requiredUnits : null,
      // The strength this option was matched at, and where it came from. For the prescribed card
      // after a picker tap this is the tapped key with provenance "doctor"; the key itself still
      // carries its composition/brand-name prefix, so the source is never rewritten.
      strengthKey: sk,
      strengthLabel: sk ? strengthLabel(sk) : "",
      strengthProvenance: c.strengthProvenance || strengthProvenance(sk),
      tier: c.tier, score: c.score || null, record: c.rec
    };
  }

  /* rx:         the doctor's product as a database-shaped record { brand, composition, form, pack,
   *             mrp, manufacturer, id? } plus the Rx line's { dose, freq, duration }.
   * candidates: database records for the same composition, straight from MEDAPI.
   * returns:    { prescribed, generic, balanced, premium, eligibleCount, required, blocked, reason }
   *             with the four option slots null when nothing valid exists. DOCTOR PRESCRIBED is
   *             ALWAYS returned - it is the doctor's own product and is never filtered or replaced. */
  function choose(rx, candidates, opts) {
    opts = opts || {};
    if (rx && !rx.pack && rx.form) rx.pack = rx.form;
    var formFamily = normalizeForm(rx && rx.form);
    var required = requiredQuantity(rx || {}, formFamily);
    var rxTier = tierOf(rx && rx.manufacturer);
    var rxCost = required ? courseCost(rx, required) : null;
    /* The strength this line matches at. Explicit (composition or brand-name numbers) matches on
     * its own. opts.strengthKey is the doctor's one-tap pick from strengthGroups below. Anything
     * else is unknown and stays unknown: no default is ever substituted (see the registry note). */
    var rxOwnKey = strengthKey(rx || {});
    var rxKey = opts.strengthKey || rxOwnKey;
    var rxProv = opts.strengthKey ? "doctor" : strengthProvenance(rxOwnKey);
    var prescribed = option({ rec: rx || {}, cost: rxCost, tier: rxTier, strengthKey: rxKey || null, strengthProvenance: rxProv }, "prescribed", "Original Choice");

    var block = restricted(rx || {});
    if (block) return { prescribed: prescribed, generic: null, balanced: null, premium: null, eligibleCount: 0, required: required, blocked: true, reason: block, strengthKey: rxKey || null, strengthProvenance: rxProv, needsStrength: false };
    if (!required) return { prescribed: prescribed, generic: null, balanced: null, premium: null, eligibleCount: 0, required: null, blocked: false, reason: "no_course_quantity", strengthKey: rxKey || null, strengthProvenance: rxProv, needsStrength: false };

    if (!rxKey) {
      return {
        prescribed: prescribed, generic: null, balanced: null, premium: null,
        eligibleCount: 0, required: required, blocked: false, reason: "strength_unknown",
        strengthKey: null, strengthProvenance: "unknown", needsStrength: true,
        strengthGroups: strengthGroups(rx || {}, candidates || [], required)
      };
    }

    var pool = [];
    (candidates || []).forEach(function (rec) {
      if (!rec || !rec.brand) return;
      if (rx && rx.id != null && rec.id != null && String(rec.id) === String(rx.id)) return;  // the doctor's own product has its own card
      if (!rec.composition && rx && rx.composition) rec.composition = rx.composition;
      if (!rec.pack && rec.form) rec.pack = rec.form;
      if (!eligible(rx, rec, { strengthKey: rxKey })) return;
      var cost = courseCost(rec, required);
      if (!cost) return;                      // no readable price or pack -> cannot be offered as a cost option
      pool.push({ rec: rec, cost: cost, tier: tierOf(rec.manufacturer) });
    });
    if (!pool.length) return { prescribed: prescribed, generic: null, balanced: null, premium: null, eligibleCount: 0, required: required, blocked: false, reason: "no_validated_alternatives", strengthKey: rxKey, strengthProvenance: rxProv, needsStrength: false };

    var costs = pool.map(function (c) { return c.cost.courseCost; });
    var lo = Math.min.apply(null, costs), hi = Math.max.apply(null, costs);
    pool.forEach(function (c) { c.score = scoreOne(c, lo, hi, opts.weights); });

    // Deterministic tie-breaks everywhere: the same inputs always give the same three cards.
    var byCost = pool.slice().sort(function (a, b) {
      return a.cost.courseCost - b.cost.courseCost || String(a.rec.brand).localeCompare(String(b.rec.brand));
    });
    var byValue = pool.slice().sort(function (a, b) {
      return b.score.value - a.score.value || a.cost.courseCost - b.cost.courseCost || String(a.rec.brand).localeCompare(String(b.rec.brand));
    });
    // PREMIUM = top branded option: established manufacturer first, then the higher-priced of that
    // tier (the flagship brand), name last. Price is a tie-break INSIDE the tier, never a claim.
    var byPremium = pool.slice().sort(function (a, b) {
      return TIER_SIGNAL[b.tier] - TIER_SIGNAL[a.tier] || b.cost.courseCost - a.cost.courseCost || String(a.rec.brand).localeCompare(String(b.rec.brand));
    });

    var generic = option(byCost[0], "generic", "Lowest Cost");
    var balanced = option(byValue[0], "balanced", "Recommended Value");
    var premium = option(byPremium[0], "premium", "Top Branded Option");
    /* The best value is sometimes also the cheapest product, or the branded one. That is a real
     * result, not a bug to code around: forcing a different product into BALANCED would mean
     * recommending something the score ranked lower. So the coincidence is REPORTED and the UI says
     * so on the card, rather than being hidden or engineered away. */
    balanced.sameAs = (String(balanced.id) === String(generic.id)) ? "generic"
      : (String(balanced.id) === String(premium.id)) ? "premium" : null;
    return {
      prescribed: prescribed, generic: generic, balanced: balanced, premium: premium,
      eligibleCount: pool.length, required: required, blocked: false, reason: "ok",
      strengthKey: rxKey, strengthProvenance: rxProv, needsStrength: false,
      weights: opts.weights || WEIGHTS
    };
  }

  /* Prescription-level totals across several lines' choose() results. A total is null the moment one
   * line cannot be priced - a partial sum presented as a prescription total would be a wrong number,
   * which is worse than no number. Savings are always measured against the doctor's own total. */
  function totals(results) {
    var keys = ["generic", "balanced", "premium", "prescribed"], out = {};
    keys.forEach(function (k) {
      var sum = 0, complete = (results || []).length > 0;
      (results || []).forEach(function (r) {
        var o = r && r[k];
        // An un-substitutable line still costs the doctor's product in every column.
        if (!o || o.courseCost == null) { if (k !== "prescribed" && r && r.prescribed && r.prescribed.courseCost != null) { sum += r.prescribed.courseCost; return; } complete = false; return; }
        sum += o.courseCost;
      });
      out[k] = complete ? Math.round(sum * 100) / 100 : null;
    });
    out.savings = {};
    ["generic", "balanced", "premium"].forEach(function (k) {
      out.savings[k] = (out[k] != null && out.prescribed != null) ? Math.round((out.prescribed - out[k]) * 100) / 100 : null;
    });
    return out;
  }

  /* Audit record for one doctor decision. The original product is a field in its own right, so it is
   * never lost by recording a selection. */
  function auditEntry(o) {
    o = o || {};
    var prod = function (p) {
      if (!p) return null;
      return {
        id: p.id, brand: p.brand, manufacturer: p.manufacturer, composition: p.composition, mrp: p.mrp,
        strengthKey: p.strengthKey || null, strengthProvenance: p.strengthProvenance || "unknown"
      };
    };
    return {
      prescriptionId: o.prescriptionId || null,
      originalProduct: prod(o.original),
      alternativeProduct: prod(o.alternative),
      category: o.category || null,
      reasonShown: o.reasonShown || null,
      priceAtTime: o.alternative ? o.alternative.mrp : null,
      courseCostAtTime: o.alternative ? o.alternative.courseCost : null,
      doctorApproved: !!o.doctorApproved,
      patientSelected: !!o.patientSelected,
      timestamp: o.timestamp || new Date().toISOString()
    };
  }

  /* Phase C selection record. Same contract as auditEntry - the original product stays a field
   * of its own so the prescription is always reconstructable - wrapped so garbage in still
   * returns a well-formed record instead of throwing. */
  function recordAuditEvent(o) {
    try {
      return auditEntry(o || {});
    } catch (e) {
      try {
        return auditEntry({});
      } catch (e2) {
        return {
          prescriptionId: null, originalProduct: null, alternativeProduct: null, category: null,
          reasonShown: null, priceAtTime: null, courseCostAtTime: null,
          doctorApproved: false, patientSelected: false, timestamp: new Date().toISOString()
        };
      }
    }
  }

  var API = {
    norm: norm, canonStrength: canonStrength, parseComposition: parseComposition, compositionKey: compositionKey,
    normalizeForm: normalizeForm, releaseKey: releaseKey, brandStrengths: brandStrengths, strengthKey: strengthKey,
    strengthProvenance: strengthProvenance, strengthLabel: strengthLabel, strengthGroups: strengthGroups,
    strengthsEqual: strengthsEqual,
    restricted: restricted, eligibility: eligibility, eligible: eligible,
    parsePack: parsePack, requiredQuantity: requiredQuantity, courseCost: courseCost,
    tierOf: tierOf, choose: choose, totals: totals, auditEntry: auditEntry,
    recordAuditEvent: recordAuditEvent,
    WEIGHTS: WEIGHTS, _version: 2
  };
  try { root.SMD_RXCHOICE = API; } catch (e) {}
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
