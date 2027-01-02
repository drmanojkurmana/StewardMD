/* wardsynq/adapters/wardsynq-rules-stewardmd.js — rule pack adapter: StewardMD -> WardSynQ.
 *
 * ADAPTER, not core. It exists so wardsynq-safety.js can stay ignorant of where clinical content
 * came from. Everything StewardMD-shaped lives on this side of the line; nothing StewardMD-shaped
 * crosses it. A different hospital swaps this file and keeps the engine.
 *
 * What it maps:
 *   data/interaction-rules.json   310 curated interaction rules and 2620 generic-to-class mappings,
 *                                 derived from ONC HPDDI, openFDA SPL, CredibleMeds and RxNorm.
 *                                 This is StewardMD's existing, tested DDI content; WardSynQ reuses
 *                                 it rather than growing a second, divergent copy.
 *   wardsynq/data/allergy-classes.seed.json
 *                                 allergy class membership and cross-reactivity, which StewardMD
 *                                 did not have in any form. Marked UNAPPROVED; see that file.
 *
 * LICENSING: the interaction data documents CredibleMeds among its sources. Check that licence
 * before shipping this pack in a commercial deployment.
 *
 * The subject shape happens to be identical on both sides ({kind:'class'|'generic', value}), so the
 * interaction mapping is close to a rename. That is luck, not a contract: if either side changes,
 * fix it here, not in the engine.
 */

import { compileRulePack } from "../wardsynq-safety.js";

/* No top-level node:fs import. The EMR loads this same module in a browser, where the pack arrives
 * over fetch rather than off disk, and a top-level node: import would fail at parse time there.
 * `buildRulePack` below is the isomorphic half; `loadStewardMDRulePack` is the Node-only wrapper
 * and pulls fs in dynamically when it is actually called. */

/** StewardMD severities map 1:1 onto WardSynQ's, but state it explicitly so a drift is visible. */
const SEVERITY_MAP = Object.freeze({
  contraindicated: "contraindicated",
  major: "major",
  moderate: "moderate",
  monitor: "monitor",
  minor: "monitor",
});

/**
 * Dose ceilings. StewardMD has no structured max-dose table (surveyed 2026-09-04): the numbers it
 * has live in free-text monograph strings such as "Max 4 g/day (3 g if hepatic risk)", which are
 * not machine-checkable and must not be parsed into a safety control by regex.
 *
 * So this is a hand-authored SEED of the few drugs where an absolute ceiling is both well
 * established and where exceeding it is plausibly lethal. It is deliberately tiny. A drug with no entry
 * has no ceiling here and its dose is NOT checked: the order check says so to the prescriber by name
 * (wardsynq-safety.js doseLimitsNotHeld), because silence read as a dose within limits.
 *
 * UNAPPROVED. Requires Head of Clinical Pharmacy sign-off before it can gate a real order.
 */
const DOSE_LIMITS_SEED = Object.freeze({
  /* LT-10: the mg/kg dose is the child's and small adult's (up to 50 kg). Above 50 kg the adult dose
   * applies: 1 g per dose, 4 g a day (1 g q6h). Hepatic reduction is not modelled here. */
  paracetamol: {
    maxSingle: { value: 1000, unit: "mg" },
    absoluteCeilingSingle: { value: 1000, unit: "mg" },
    absoluteCeilingDaily: { value: 4000, unit: "mg" },
    mgPerKgSingle: 15,
    mgPerKgUpToKg: 50,
    note: "15 mg/kg per dose up to 50 kg; above 50 kg 1 g per dose, 4 g a day. Hepatic reduction is not modelled here.",
  },
  acetaminophen: {
    maxSingle: { value: 1000, unit: "mg" },
    absoluteCeilingSingle: { value: 1000, unit: "mg" },
    absoluteCeilingDaily: { value: 4000, unit: "mg" },
    mgPerKgSingle: 15,
    mgPerKgUpToKg: 50,
  },
  // 10 mg/kg is the paediatric dose; from 40 kg the adult single dose applies.
  ibuprofen: {
    maxSingle: { value: 800, unit: "mg" },
    absoluteCeilingSingle: { value: 800, unit: "mg" },
    mgPerKgSingle: 10,
    mgPerKgUpToKg: 40,
  },
  gentamicin: { mgPerKgSingle: 7, note: "Once-daily dosing. Not valid for synergy or endocarditis regimens." },
  digoxin: { maxSingle: { value: 500, unit: "mcg" }, absoluteCeilingSingle: { value: 1500, unit: "mcg" } },
  colchicine: { maxSingle: { value: 1200, unit: "mcg" }, absoluteCeilingSingle: { value: 1800, unit: "mcg" } },
  methotrexate: {
    maxSingle: { value: 25, unit: "mg" },
    absoluteCeilingSingle: { value: 30, unit: "mg" },
    note: "ORAL WEEKLY dosing only. Daily administration of a weekly dose is a recognised fatal error; this ceiling does not detect frequency errors, which need the order's frequency, not its dose.",
  },
});

/**
 * Pregnancy and lactation guidance, per generic: { pregnancy?: {level, text}, lactation?: {level, text} }, level
 * one of the engine's SEVERITY values (wardsynq-safety.js checkPregnancyLactation). SHIPPED EMPTY ON PURPOSE:
 * no guidance is written here without a pharmacy and obstetric source, and an empty table is an honest "no
 * rules loaded" (the order screen says so) where a guessed one would not be.
 *
 * UNAPPROVED. Each entry added here is listed on Admin > Clinical seed data (seed-signoff.js) for sign-off.
 */
const PREGNANCY_LACTATION_SEED = Object.freeze({});

/**
 * Builds a compiled WardSynQ rule pack from StewardMD's data files.
 *
 * @param {{interactionRulesPath?: string, allergySeedPath?: string, doseLimits?: object,
 *   renalAdjustments?: object, includeUnapprovedSeeds?: boolean}} [opts]
 *   includeUnapprovedSeeds defaults to TRUE in this build because the alternative is an inert
 *   allergy shield, which is worse. Once pharmacy signs off real content, pass false and supply
 *   approved tables, or replace this adapter.
 * @returns {Promise<object>} a compiled pack, ready for `new SafetyEngine({rulePack})`
 */
async function loadStewardMDRulePack(opts) {
  opts = opts || {};
  const includeSeeds = opts.includeUnapprovedSeeds !== false;

  const interactionRulesPath = opts.interactionRulesPath
    || new URL("../../data/interaction-rules.json", import.meta.url);
  const allergySeedPath = opts.allergySeedPath
    || new URL("../data/allergy-classes.seed.json", import.meta.url);

  const { readFile } = await import("node:fs/promises");
  const raw = JSON.parse(await readFile(interactionRulesPath, "utf8"));
  const allergySeed = includeSeeds ? JSON.parse(await readFile(allergySeedPath, "utf8")) : { allergyClasses: {}, crossReactivity: [] };

  // Same curated brand map the Worker uses (functions/_wardsynq/rulepack.js), so the test suite and
  // the EMR compile the identical pack rather than each having a subtly different one. Dynamic, for
  // the same reason node:fs is: this module is also parsed in a browser.
  let brands = opts.brands;
  if (!brands) {
    try { brands = (await import("../../brand-generics.js")).default.BRANDS; } catch { brands = null; }
  }
  // Owner-confirmed combination brands (generated into drug-lexicon.js; drug-link.js reads the same list).
  let combos = opts.combos;
  if (!combos) {
    try { combos = (await import("../../drug-lexicon.js")).default.combos; } catch { combos = null; }
  }

  return buildRulePack(raw, allergySeed, { ...opts, brands, combos });
}

/**
 * The isomorphic half: raw JSON in, compiled pack out. Works in Node and in the browser, so the
 * EMR and the test suite compile the identical pack from the identical data rather than each
 * having its own subtly different loader.
 *
 * @param {object} raw parsed data/interaction-rules.json
 * @param {object} allergySeed parsed allergy-classes.seed.json, or empty sections to omit it
 */
function buildRulePack(raw, allergySeed, opts) {
  opts = opts || {};
  allergySeed = allergySeed || { allergyClasses: {}, crossReactivity: [] };
  const includeSeeds = opts.includeUnapprovedSeeds !== false;

  const firstWord = buildFirstWordAliases(raw);
  // raw.brands travels with the interaction data and is always used. The curated antibiotic map
  // (brand-generics.js) is passed in by the caller so this file stays isomorphic; the browser build
  // falls back to the global that file's IIFE already publishes.
  const G = typeof globalThis !== "undefined" ? globalThis : {};
  /* brand -> molecules. Combination brands from the lexicon (Combiflam, Ultracet, Zituvimet...) sit on
   * top of the curated antibiotic map: raw.brands collapses each of them to ONE ingredient. */
  const brandMap = { ...(opts.brands || (G.SMD_BRANDS && G.SMD_BRANDS.BRANDS) || {}),
    ...(opts.combos || (G.SMD_DRUG_LEXICON && G.SMD_DRUG_LEXICON.combos) || {}) };
  const brandAliases = buildBrandAliases(raw, brandMap, firstWord);

  return compileRulePack({
    version: `stewardmd-${raw.version || "unknown"}${includeSeeds ? "+seed" : ""}${Object.keys(brandAliases).length ? "+brands" : ""}`,
    generatedAt: raw.generated || null,
    generics: raw.generics || [],
    // First-word aliases first, so a curated brand key can never quietly displace the RxNorm
    // reconciliation the engine already depends on.
    aliases: { ...brandAliases, ...firstWord },
    combinations: buildCombinations(raw, brandMap, firstWord),
    drugClasses: raw.drugClasses || {},
    interactions: withoutGroupingDuplicates(withWardDuplicateClasses(raw.rules || [], raw.drugClasses || {}), raw.drugClasses || {})
      .map(mapInteractionRule),
    allergyClasses: withSpellingVariants(allergySeed.allergyClasses || {}, raw),
    crossReactivity: allergySeed.crossReactivity || [],
    doseLimits: opts.doseLimits || (includeSeeds ? DOSE_LIMITS_SEED : {}),
    renalAdjustments: opts.renalAdjustments || {},
    pregnancyLactation: opts.pregnancyLactation || (includeSeeds ? PREGNANCY_LACTATION_SEED : {}),
  });
}

/**
 * Reconciles the two drug vocabularies in play.
 *
 * StewardMD's interaction data is RxNorm-derived and carries pharmaceutical qualifiers that no
 * clinician types and no allergy list contains: amoxicillin appears only as "amoxicillin
 * anhydrous". Discovered 2026-09-04 by an integration test that expected an amoxicillin order to
 * trip a penicillin allergy and found the shield failing open, which is exactly how a control of
 * this kind dies quietly.
 *
 * The mapping is mechanical and deliberately refuses to guess: the first word of a multi-word
 * generic becomes an alias for it ONLY when exactly one generic in the whole pack starts with that
 * word, and only when the word is not already a generic in its own right. Where a first word is
 * ambiguous ("penicillin" leads to both "penicillin g" and "penicillin v") no alias is created, so
 * the drug stays unresolved and is reported rather than being silently bound to whichever variant
 * happened to sort first.
 *
 * @returns {Record<string,string>} alias -> canonical pack generic
 */
function buildFirstWordAliases(raw) {
  const generics = new Set((raw.generics || []).map((g) => String(g).toLowerCase()));
  for (const g of Object.keys(raw.drugClasses || {})) generics.add(g.toLowerCase());

  const byFirstWord = new Map();
  for (const g of generics) {
    if (!g.includes(" ")) continue;
    const first = g.split(" ")[0];
    if (first.length < 4) continue;
    if (!byFirstWord.has(first)) byFirstWord.set(first, []);
    byFirstWord.get(first).push(g);
  }

  const aliases = {};
  for (const [first, targets] of byFirstWord) {
    if (targets.length !== 1) continue; // ambiguous: refuse to pick
    if (generics.has(first)) continue; // the bare word is already a drug in its own right
    aliases[first] = targets[0];
  }
  return aliases;
}

/**
 * Brand name -> pack generic, from the app's OWN curated map (brand-generics.js).
 *
 * WHY. The interaction pack is RxNorm-derived and contains molecules, not brands. Indian OPD
 * prescribing is overwhelmingly by brand: "Augmentin 625", "Monocef 1g", "Amoxiclav". None of those
 * resolved, so NO allergy and NO interaction check ran for them - a penicillin-allergic patient
 * could be prescribed Augmentin with the engine reporting nothing at all. This is not new clinical
 * content: brand-generics.js is the single curated map the app already trusts for rx-validity's
 * antibiotic / habit-forming / scheduled classification.
 *
 * THE SAME REFUSAL TO GUESS as buildFirstWordAliases above, applied to combinations. A brand is
 * aliased ONLY when exactly ONE of its molecules is known to this pack:
 *
 *   - one known    "augmentin" -> [amoxicillin, clavulanate], and only amoxicillin is in the pack.
 *                  Aliasing to it loses nothing: clavulanate has no rules to check against here.
 *                  This is the common case - 170 of 206 brands, including every amoxicillin brand.
 *   - two+ known   "bactrim" -> [trimethoprim, sulfamethoxazole], BOTH in the pack. Aliasing to
 *                  either one would silently drop a real, checkable component, so no alias is made
 *                  and the drug stays unresolved - which the engine now REPORTS as unchecked rather
 *                  than passing off as clean. 24 of 206 brands. Checking every component of a
 *                  combination needs the engine to resolve a drug to a LIST, which it does not yet
 *                  do; that is the honest gap this leaves, visible instead of silent.
 *   - none known   nothing to check either way.
 *
 * @returns {Record<string,string>} brand -> canonical pack generic
 */
function buildBrandAliases(raw, brandMap, firstWordAliases) {
  const generics = new Set((raw.generics || []).map((g) => String(g).toLowerCase()));
  for (const g of Object.keys(raw.drugClasses || {})) generics.add(g.toLowerCase());

  /* A CLASS IS NOT A BRAND. Both maps were built for SEARCH, where typing "nsaid" and being shown
   * diclofenac is a feature. As a safety alias it is a fabrication: "the patient is on an NSAID" is
   * not "the patient is on diclofenac", and resolving it that way would check the wrong drug's
   * interactions and miss the right one's. The pack already knows which tokens name classes, so the
   * refusal is mechanical rather than a judgement call - it removes exactly arb, doac, insulin,
   * lmwh, nsaid, ppi and statin, and keeps all 285 real brands.
   *
   * Sub-4-character keys go too ("asa", "bb", "h2", "ntg"): resolveGeneric only considers tokens of
   * 4+ characters anyway, so they could only ever match a drug field that is EXACTLY the
   * abbreviation, and buildFirstWordAliases above already uses the same threshold. */
  const classTokens = new Set();
  for (const g of Object.keys(raw.drugClasses || {})) {
    for (const c of raw.drugClasses[g] || []) classTokens.add(String(c).toLowerCase());
  }
  const rejected = (key) => key.length < 4 || classTokens.has(key) || generics.has(key);

  const resolve = (m) => {
    const k = String(m || "").toLowerCase().trim();
    if (!k) return null;
    if (generics.has(k)) return k;
    return (firstWordAliases && firstWordAliases[k]) || null;
  };

  const out = {};

  /* Source 1: `raw.brands` - 292 pairs that have been sitting inside data/interaction-rules.json all
   * along. This adapter already received them (they are on the same object as `generics` and
   * `drugClasses`) and simply never read them. Flat alias -> one generic, so no combination question
   * arises. Covers the everyday non-antibiotic brands: Crocin, Dolo, Calpol, Brufen, Combiflam,
   * Voveran, Atorva, Amlokind. */
  for (const brand of Object.keys(raw.brands || {})) {
    const key = String(brand).toLowerCase().trim();
    if (!key || rejected(key)) continue;
    // A combination brand ("combiflam" -> "ibuprofen", really ibuprofen + paracetamol) is Source 2's
    // call: aliased only if ONE of its molecules is checkable, otherwise it goes to combinations.
    const molecules = brandMap && brandMap[key];
    if (Array.isArray(molecules) && new Set(molecules.map(resolve).filter(Boolean)).size > 1) continue;
    const target = resolve(raw.brands[brand]);
    if (target) out[key] = target;
  }

  /* Source 2: brand-generics.js - the curated antibiotic map, whose values are ARRAYS because a
   * combination is an antibiotic if any component is. Same refusal to guess as above. */
  for (const brand of Object.keys(brandMap || {})) {
    const key = String(brand).toLowerCase().trim();
    if (!key || rejected(key)) continue;
    const molecules = brandMap[brand];
    if (!Array.isArray(molecules)) continue;
    const known = [...new Set(molecules.map(resolve).filter(Boolean))];
    if (known.length !== 1) continue;                 // 0: nothing checkable. 2+: refuse to drop one.
    out[key] = known[0];
  }
  return out;
}

/**
 * Combination brands -> every molecule in them that this pack can actually check.
 *
 * The counterpart to buildBrandAliases' second refusal. An alias is 1:1, so it cannot say Bactrim is
 * BOTH trimethoprim and sulfamethoxazole, and collapsing it to either silently drops the other -
 * for a sulfa-allergic patient, the half that mattered. These go into the pack's `combinations` map
 * instead, which resolveComponents() reads, so every component is checked.
 *
 * @returns {Record<string,string[]>} brand -> pack generics
 */
function buildCombinations(raw, brandMap, firstWordAliases) {
  const generics = new Set((raw.generics || []).map((g) => String(g).toLowerCase()));
  for (const g of Object.keys(raw.drugClasses || {})) generics.add(g.toLowerCase());
  const resolve = (m) => {
    const k = String(m || "").toLowerCase().trim();
    if (!k) return null;
    if (generics.has(k)) return k;
    return (firstWordAliases && firstWordAliases[k]) || null;
  };

  const out = {};
  for (const brand of Object.keys(brandMap || {})) {
    const key = String(brand).toLowerCase().trim();
    if (!key || key.length < 4 || generics.has(key)) continue;
    const molecules = brandMap[brand];
    if (!Array.isArray(molecules) || molecules.length < 2) continue;
    const known = [...new Set(molecules.map(resolve).filter(Boolean))];
    if (known.length > 1) out[key] = known;   // one known component is already a plain alias
  }
  return out;
}

/**
 * Adds spelling variants that are ALREADY generics in this pack to the allergy class they belong to.
 *
 * Found 2026-09-07 against the real data: the pack carries both "amoxicillin anhydrous" and the
 * British "amoxycillin" as separate generics, but the allergy seed lists only the former. So an
 * order the drug database reports as "Amoxycillin (500mg)" resolved perfectly and then belonged to
 * NO allergy class, and the penicillin shield stayed silent. This is not a clinical judgement -
 * amoxycillin IS amoxicillin - so it is derived mechanically from the pack rather than authored, and
 * only for variants the pack already contains. Two entries today, both amoxycillin.
 */
function withSpellingVariants(allergyClasses, raw) {
  const generics = new Set((raw.generics || []).map((g) => String(g).toLowerCase()));
  for (const g of Object.keys(raw.drugClasses || {})) generics.add(g.toLowerCase());
  // The BAN/USAN differences that actually occur in drug names, applied both ways.
  const variantsOf = (m) => {
    const v = new Set([
      m.replace(/oxy/g, "oxi"), m.replace(/oxi/g, "oxy"),
      m.replace(/^sulph/, "sulf"), m.replace(/^sulf/, "sulph"),
      m.replace(/^ceph/, "cef"), m.replace(/^cef/, "ceph"),
    ]);
    v.delete(m);
    return [...v];
  };

  const out = {};
  for (const [cls, members] of Object.entries(allergyClasses)) {
    const list = (members || []).map((x) => String(x).toLowerCase());
    const seen = new Set(list);
    for (const m of list) {
      for (const v of variantsOf(m)) {
        if (generics.has(v) && !seen.has(v)) { seen.add(v); list.push(v); }
      }
    }
    /* And the SAME molecule carrying a pharmaceutical qualifier. The pack lists the plain molecule
     * and its salt/ester/hydrate form as separate generics - "cefpodoxime" AND "cefpodoxime
     * proxetil", "cefixime" AND "cefixime anhydrous", "flucloxacillin" AND "flucloxacillin sodium" -
     * and the seed can only reasonably name one of each. Measured 2026-09-07: the drug database
     * reports Cepodem as "Cefpodoxime Proxetil", which resolved cleanly and then belonged to NO
     * allergy class, so a penicillin-allergic patient got no cross-reactivity warning for it.
     *
     * A generic that is a class member followed by further words is that member in a different
     * physical form, not a different drug, so it inherits the membership. Mechanical, and bounded:
     * it can only ever add a generic the pack already has, and only one that STARTS with a name
     * pharmacy already put in this class. */
    for (const m of [...seen]) {
      for (const g of generics) {
        if (!seen.has(g) && g.startsWith(m + " ")) { seen.add(g); list.push(g); }
      }
    }
    out[cls] = list;
  }
  return out;
}

/** Maps one StewardMD rule record into the engine's interaction shape. */
/**
 * Drops the generated duplicate-therapy rules that sit on a GROUPING class rather than a drug class.
 *
 * LT-10 (live test 2026-09-15): amoxicillin for a patient on warfarin and clarithromycin said "Possible
 * therapeutic duplication: amoxicillin with Warfarin, Clarithromycin". The pipeline
 * (scripts/interactions/build_rules.py _auto_duplicate_rules) writes one such rule for every RxClass EPC
 * tag with two or more members, and the tags include the tree's own grouping nodes: "Established
 * Pharmacologic Classes" holds 2339 of the 2620 generics, warfarin among them, and "Antibacterial" holds
 * a penicillin and a macrolide, which is combination therapy and not duplication.
 *
 * A grouping class is one that strictly contains another class with two or more members. Duplication is
 * then judged only at the most specific class, so two penicillins or two macrolides still fire. Only the
 * generated rules (an "epc:" subject) are pruned: a curated rule such as two anticoagulants is kept
 * whatever its class contains.
 */
function withoutGroupingDuplicates(rules, drugClasses) {
  const members = new Map();
  for (const [generic, tags] of Object.entries(drugClasses)) {
    for (const t of tags || []) { if (!members.has(t)) members.set(t, new Set()); members.get(t).add(generic); }
  }
  const classes = [...members.entries()].filter(([t, m]) => t.startsWith("epc:") && m.size >= 2);
  const grouping = (tag) => {
    const m = members.get(tag);
    return !!m && classes.some(([t, sub]) => t !== tag && sub.size < m.size && [...sub].every((g) => m.has(g)));
  };
  return rules.filter((r) => !(r && r.type === "duplicate_class" && (r.subjects || []).length === 1
    && String(r.subjects[0].value || "").startsWith("epc:") && grouping(r.subjects[0].value)));
}

/** The rule's own words, less the em dash the generator writes into them (no em dash in app text). */
const noDash = (s) => (typeof s === "string" ? s.replace(/\s*—\s*/g, ": ") : s);

/* Same-class duplicate checks for the wards (two penicillins, two macrolides, two fluoroquinolones).
 *
 * The shared data carried one generated rule per class until 2027-01-02, when they were removed as dead
 * because the app's own checker never reads an "epc:" class. WardSynq does read them, so an order for a
 * second penicillin stopped being flagged. The class tags are still in the data, so the same 257 rules are
 * built here, for WardSynq alone, and the app's data and its rule count stay as they are. */
const WARD_DUPLICATE_CLASSES = (
  "5-alpha Reductase Inhibitor|Acetylcholine Release Inhibitor|Adrenocorticotropic Hormone|Alkaloid|Alkylating Drug|" +
  "Allylamine Antifungal|alpha-Adrenergic Agonist|alpha-Glucosidase Inhibitor|Aminosalicylate|Androgen|Androgen Receptor Inhibitor|" +
  "Anthelmintic|Anthracycline Topoisomerase Inhibitor|Anti-coagulant|Anti-epileptic Agent|Anti-infective|Antibacterial|Antidiarrheal|" +
  "Antidote|Antiemetic|Antifibrinolytic Agent|Antifungal|Antihypoglycemic Agent|Antimalarial|Antimetabolite|Antimicrobial|" +
  "Antimycobacterial|Antiparasitic|Antiprotozoal|Antirheumatic Agent|Antisense Oligonucleotide|Antiseptic|Antivenin|" +
  "Aromatase Inhibitor|Arteriolar Vasodilator|Asparagine-specific Enzyme|Autologous Cellular Immunotherapy|beta2-Adrenergic Agonist|" +
  "beta3-Adrenergic Agonist|beta-Adrenergic Agonist|beta Lactamase Inhibitor|Bile Acid|Bile Acid Sequestrant|Bismuth|" +
  "Bispecific CD20-directed CD3 T Cell Engager|Bisphosphonate|Blood Coagulation Factor|Blood Glucose Regulator|" +
  "Calcitonin Gene-related Peptide Receptor Antagonist|Calcium Channel Agent|Calcium-sensing Receptor Agonist|Cannabinoid|" +
  "Carbonic Anhydrase Inhibitor|Cardiovascular Agent|Catechol-O-Methyltransferase Inhibitor|CD19-directed Chimeric Antigen Receptor|" +
  "Central Nervous System Depressant|Central Nervous System Stimulant|Cephalosporin Antibacterial|Chemical Structure|" +
  "Chemokine Receptor Type 4 Interaction|Cholinergic Muscarinic Agonist|Cholinergic Muscarinic Antagonist|" +
  "Cholinergic Nicotinic Agonist|Cholinergic Receptor Agonist|Cholinesterase Inhibitor|Classical Complement Pathway Inhibitor|" +
  "Collagen-specific Enzyme|Complement Inhibitor|Cortisol Synthesis Inhibitor|" +
  "Cystic Fibrosis Transmembrane Conductance Regulator Potentiator|Cytochrome P450 3A Inhibitor|" +
  "Cytomegalovirus Nucleoside Analog DNA Polymerase Inhibitor|Cytoprotective Agent|Cytotoxin|Diuretic|Dopamine-2 Receptor Antagonist|" +
  "Echinocandin Antifungal|Endoglycosidase|Endothelin Receptor Antagonist|Enzyme|Enzyme Activator|Enzyme Inhibitor|" +
  "Enzyme Interaction|Epidermal Growth Factor Receptor Antagonist|Ergot Derivative|Ergotamine Derivative|" +
  "Erythropoiesis-stimulating Agent|Established Pharmacologic Classes|Estrogen|Estrogen Agonist/Antagonist|" +
  "Estrogen Receptor Antagonist|Fluoroquinolone Antibacterial|Folate Analog|Folate Analog Metabolic Inhibitor|" +
  "gamma-Aminobutyric Acid A Receptor Agonist|gamma-Aminobutyric Acid-ergic Agonist|Gastrointestinal Agent|" +
  "Genetically-modified Autologous T Cells|Glinide|GLP-1 Receptor Agonist|Glucosylceramide Synthase Inhibitor|Gonadotropin|" +
  "Gonadotropin Releasing Hormone Receptor Agonist|Gonadotropin Releasing Hormone Receptor Antagonist|Growth Factor|" +
  "Guanylate Cyclase-C Agonist|Hedgehog Pathway Inhibitor|Hematology Agent|" +
  "Hepatitis B Virus Nucleoside Analog Reverse Transcriptase Inhibitor|Hepatitis C Virus NS3/4A Protease Inhibitor|" +
  "Hepatitis C Virus NS5A Inhibitor|HER2/neu Receptor Antagonist|Herpes Simplex Virus Nucleoside Analog DNA Polymerase Inhibitor|" +
  "Herpes Zoster Virus Nucleoside Analog DNA Polymerase Inhibitor|Herpesvirus Nucleoside Analog DNA Polymerase Inhibitor|" +
  "Histamine-1 Receptor Inhibitor|Histamine-2 Receptor Antagonist|Histone Deacetylase Inhibitor|Hormone|Human Antihemophilic Factor|" +
  "Human Blood Coagulation Factor|Human Immunodeficiency Virus 1 Non-Nucleoside Analog Reverse Transcriptase Inhibitor|" +
  "Human Immunodeficiency Virus Integrase Strand Transfer Inhibitor|" +
  "Human Immunodeficiency Virus Nucleoside Analog Reverse Transcriptase Inhibitor|Human Immunoglobulin|Human Immunoglobulin G|" +
  "Hydrolytic Lysosomal Glucocerebroside-specific Enzyme|Hydrolytic Lysosomal Glycogen-specific Enzyme|" +
  "Hydrolytic Lysosomal Glycosaminoglycan-specific Enzyme|Hydrolytic Lysosomal Neutral Glycosphingolipid-specific Enzyme|" +
  "Hypoxia-inducible Factor Inhibitor|Hypoxia-inducible Factor Prolyl Hydroxylase Inhibitor|Ileal Bile Acid Transporter Inhibitor|" +
  "Immunoglobulin G|Immunologic Agent|Immunotherapy|Influenza A M2 Protein Inhibitor|Integrin Receptor Antagonist|Interferon alpha|" +
  "Interferon beta|Interleukin-12 Antagonist|Interleukin-13 Antagonist|Interleukin-17A Antagonist|Interleukin-1 Receptor Antagonist|" +
  "Interleukin-23 Antagonist|Interleukin-5 Antagonist|Interleukin-6 Receptor Antagonist|Interleukin Agent|Ion Channel or Pump Agent|" +
  "Iron Chelator|Isocitrate Dehydrogenase 1 Inhibitor|Isocitrate Dehydrogenase 2 Inhibitor|Janus Kinase Inhibitor|Lead Chelator|" +
  "Leukocyte Growth Factor|Leukotriene Receptor Antagonist|Lipid Emulsion|Lipoglycopeptide Antibacterial|Macrolide|" +
  "Mast Cell Stabilizer|Melanocortin Receptor Agonist|Melatonin Receptor Agonist|Metal Chelator|Methylating Agent|" +
  "Microtubule Inhibitor|Monoamine Oxidase Type B Inhibitor|Mood Stabilizer|Muscle Relaxant|Neonatal Fc Receptor Blocker|" +
  "Nervous System Agent|Neuraminidase Inhibitor|Neuroactive Steroid Gamma-Aminobutyric Acid A Receptor Positive Modulator|" +
  "Neuromuscular Blocker|Nitrofuran Antibacterial|Nitrogen Binding Agent|Nondepolarizing Neuromuscular Blocker|" +
  "Nonergot Dopamine Agonist|Norepinephrine Reuptake Inhibitor|Nucleic Acid Related Agent|Nucleic Acid Synthesis Inhibitor|" +
  "Nucleoside Analog Antiviral|Nucleoside Metabolic Inhibitor|Opioid Agonist/Antagonist|Opioid Antagonist|Orexin Receptor Antagonist|" +
  "Parenteral Iron Replacement|PCSK9 Inhibitor|Pediculicide|Penem Antibacterial|Penicillin-class Antibacterial|" +
  "Peroxisome Proliferator-activated Receptor Agonist|Peroxisome Proliferator-activated Receptor alpha Agonist|" +
  "Peroxisome Proliferator-activated Receptor gamma Agonist|Phosphate Binder|Phosphodiesterase 3 Inhibitor|" +
  "Phosphodiesterase 4 Inhibitor|Photoactivated Radical Generator|Photoenhancer|Physical or Chemical Agent|" +
  "Plasma Kallikrein Inhibitor|Plasma Volume Expander|Platinum-based Drug|Pleuromutilin Antibacterial|" +
  "Poly(ADP-Ribose) Polymerase Inhibitor|Polyene Antifungal|Porphyrin Precursor|Potassium Channel Blocker|Potassium-sparing Diuretic|" +
  "Progestin|Programmed Death Ligand-1 Blocker|Prostacycline|Prostacycline Vasodilator|Prostaglandin Analog|Protease Inhibitor|" +
  "Proteasome Inhibitor|Purine Antimetabolite|Receptor Agonist|Receptor Antagonist|Receptor Interaction|" +
  "Recombinant Human Growth Hormone|Respiratory Agent|Retinoid|Rifamycin Antibacterial|Rifamycin Antimycobacterial|Sclerosing Agent|" +
  "Serotonin-4 Receptor Agonist|Skin Test Antigen|Small Interfering RNA|Soluble Guanylate Cyclase Stimulator|Somatostatin Analog|" +
  "Sphingosine 1-phosphate Receptor Modulator|Steroid|Stimulant Laxative|Substance P/Neurokinin-1 Receptor Antagonist|" +
  "Sulfonamide Antimicrobial|Surfactant|Survival Motor Neuron-2-directed RNA Interaction|Sympathomimetic Agent|" +
  "Sympathomimetic Amine Anorectic|Tetracycline-class Antibacterial|Tetracycline-class Antimicrobial|Tetracycline-class Drug|" +
  "Thalidomide Analog|Thiazolidinedione|Thrombopoietin Receptor Agonist|Thyroid Hormone Synthesis Inhibitor|Topoisomerase Inhibitor|" +
  "Transthyretin-directed RNA Interaction|Tubulin Agent|Tumor Necrosis Factor Blocker|Uric Acid-specific Enzyme|" +
  "Vascular Endothelial Growth Factor Inhibitor|Vasoconstrictor|Vasodilator|Vesicular Monoamine Transporter 2 Inhibitor|" +
  "Vinca Alkaloid"
).split("|");

function withWardDuplicateClasses(rules, drugClasses) {
  const count = new Map();
  for (const tags of Object.values(drugClasses)) for (const t of new Set(tags || [])) count.set(t, (count.get(t) || 0) + 1);
  const have = new Set(rules.filter((r) => r && r.type === "duplicate_class" && (r.subjects || []).length === 1).map((r) => r.subjects[0].value));
  const added = [];
  for (const name of WARD_DUPLICATE_CLASSES) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (have.has("epc:" + slug) || (count.get("epc:" + slug) || 0) < 2) continue;
    added.push({
      id: "dup-" + slug, type: "duplicate_class", subjects: [{ kind: "class", value: "epc:" + slug }], severity: "monitor",
      mechanism: `Two or more medicines from the same pharmacologic class (${name}).`,
      effect: "Possible therapeutic duplication: additive effect and adverse-effect risk without added benefit.",
      action: "Confirm the overlap is intended (e.g. cross-titration); otherwise consolidate to a single agent.",
      monitoring: "Review the indication for each same-class medicine.",
    });
  }
  return added.length ? rules.concat(added) : rules;
}

/* WardSynq order-entry policy on top of the shared interaction data (owner, 2026-10-02, R1). The data
 * and the app's alert text stay as they are; only how WardSynq gates an order differs.
 *  - Colchicine + P-gp / strong CYP3A4 inhibitor stays CONTRAINDICATED but is overridable with a
 *    recorded reason, not a hard stop: the auto-derived P-gp class includes weak inhibitors such as
 *    ticagrelor, and low-dose colchicine with ticagrelor after MI is accepted practice.
 *  - Aspirin never fills the NSAID slot of the anticoagulant + antiplatelet + NSAID triad: heparin or
 *    enoxaparin + aspirin + clopidogrel is standard ACS treatment, and was a hard stop. The pairwise
 *    anticoagulant + antiplatelet alert (major) still fires for it.
 *  - With a real NSAID the triad is still a hard stop on the wards. The app lowered it from
 *    contraindicated to major on 2027-01-02, which without this line made it a reason-only alert here. */
const WARDSYNQ_RULE_POLICY = {
  "pair-colchicine-cyp3a4strong": { disposition: "overridable" },
  "pair-colchicine-pgp": { disposition: "overridable" },
  "combo-bleeding-triad": { disposition: "block", except: { nsaid: ["aspirin"] } },
};

function mapInteractionRule(rule) {
  const policy = WARDSYNQ_RULE_POLICY[rule.id] || {};
  const except = policy.except || {};
  return {
    id: rule.id,
    type: rule.type,
    severity: SEVERITY_MAP[rule.severity] || "monitor",
    ...(policy.disposition ? { disposition: policy.disposition } : {}),
    subjects: (rule.subjects || []).map((sub) => (except[sub.value] ? { ...sub, except: except[sub.value] } : sub)),
    mechanism: noDash(rule.mechanism),
    effect: noDash(rule.effect),
    action: noDash(rule.action),
    monitoring: noDash(rule.monitoring),
  };
}

export { loadStewardMDRulePack, buildRulePack, mapInteractionRule, buildFirstWordAliases, buildBrandAliases, DOSE_LIMITS_SEED, PREGNANCY_LACTATION_SEED, SEVERITY_MAP };
