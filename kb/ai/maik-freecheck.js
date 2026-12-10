/* kb/ai/maik-freecheck.js — window.SMD_FREECHECK (UMD: browser + Node + Cloudflare Worker)
 *
 * Zero-cost deterministic grounding check for MaiK answers (owner decision 2026-12-09).
 * Replaces the dead env.AI (Workers AI) embedding check with pure JS (< 5 ms for 2,000 words):
 *   1. Extracts every number with a unit, every drug dose (mg, mcg, g, units, mL, mg/kg,
 *      per day, Indian units like lakh/crore/gm/cumm/mg%, ranges like 10-15 mg/kg),
 *      and every drug name in the answer.
 *   2. Normalises units (g <-> mg <-> mcg, L <-> mL <-> cc, IU <-> MU <-> lakh units,
 *      time, Indian commas & scale words, BD/TDS/q12h -> daily totals, UK/US drug names).
 *   3. Verifies each item against the retrieved source text OR StewardMD's own drug & dose data.
 *   4. Returns the list of unsupported items without blocking or rewriting the answer.
 *
 * ES5-compatible IIFE (no let/const/arrow/class/template literals, no regex lookbehind).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SMD_FREECHECK = api;
})(typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : this), function () {
  "use strict";

  var PAIR_WINDOW = 110;
  var _defaultData = null;
  var _cachedIndex = null;
  var _cachedSource = null;

  // Canonical UK/US and common drug synonym map (lowercase -> canonical).
  var DRUG_SYN = {
    amoxycillin: "amoxicillin",
    acetaminophen: "paracetamol",
    adrenaline: "epinephrine",
    noradrenaline: "norepinephrine",
    frusemide: "furosemide",
    lignocaine: "lidocaine",
    salbutamol: "albuterol",
    aciclovir: "acyclovir",
    ciclosporin: "cyclosporine",
    cefalexin: "cephalexin",
    cephazolin: "cefazolin",
    oestradiol: "estradiol",
    thyroxine: "levothyroxine",
    glyceryl: "nitroglycerin",
    gtn: "nitroglycerin",
    ntg: "nitroglycerin",
    pcm: "paracetamol",
    apap: "paracetamol",
    asa: "aspirin",
    cotrimoxazole: "co-trimoxazole",
    coamoxiclav: "amoxicillin-clavulanate",
    "co-amoxiclav": "amoxicillin-clavulanate",
    augmentin: "amoxicillin-clavulanate",
    clavulanate: "clavulanic acid",
    "amoxicillin clavulanate": "amoxicillin-clavulanate",
    "amoxicillin-clavulanate": "amoxicillin-clavulanate",
    "piperacillin tazobactam": "piperacillin-tazobactam",
    "piperacillin-tazobactam": "piperacillin-tazobactam",
    piptaz: "piperacillin-tazobactam",
    "ampicillin sulbactam": "ampicillin-sulbactam",
    "ampicillin-sulbactam": "ampicillin-sulbactam",
    "cefoperazone sulbactam": "cefoperazone-sulbactam",
    "cefoperazone-sulbactam": "cefoperazone-sulbactam",
    "trimethoprim sulfamethoxazole": "co-trimoxazole",
    "trimethoprim-sulfamethoxazole": "co-trimoxazole",
    ursodiol: "ursodeoxycholic acid",
    rifampin: "rifampicin",
    phenobarbitone: "phenobarbital",
    doxy: "doxycycline",
    azithro: "azithromycin",
    metro: "metronidazole",
    cipro: "ciprofloxacin",
    levoflox: "levofloxacin",
    vanco: "vancomycin",
    mero: "meropenem"
  };

  // Suffix families to catch fabricated/novel drug names not in the lexicon.
  var DRUG_SUFFIX = /\b(?:cef[a-z]{3,}|sulfa[a-z]{3,}|[a-z]{4,}(?:cillin|mycin|micin|cycline|azole|oxacin|floxacin|pril|sartan|statin|olol|dipine|parin|prazole|triptan|mab|nib|tinib|ciclovir|vir|navir|cept|gliptin|glitazone|barbital|azepam|zolam|caine|tidine|semide|thiazide|conazole|penem|oxetine|azosin|terol|profen|coxib|zosin|lukast|setron|dronate|afil|formin|glinide))\b/gi;

  // Common English words and drug-class plurals that match DRUG_SUFFIX but are not specific drug names.
  var NOT_DRUG = {
    intercept: 1, concept: 1, precept: 1, percept: 1, receptor: 1, except: 1, accept: 1,
    contracept: 1, sulfate: 1, sulfates: 1, sulphate: 1, sulphates: 1, sulfite: 1, sulfites: 1,
    sulfide: 1, sulfides: 1, sulfuric: 1, sulfurous: 1, sulfonamide: 1, sulfonamides: 1,
    sulphonamide: 1, sulphonamides: 1, statin: 1, statins: 1, thiazide: 1, thiazides: 1,
    carbapenem: 1, carbapenems: 1, cephalosporin: 1, cephalosporins: 1, triptan: 1, triptans: 1,
    gliptin: 1, gliptins: 1, glitazone: 1, glitazones: 1, coxib: 1, coxibs: 1,
    fibrinolytic: 1, beta: 1, survivor: 1, reservoir: 1
  };

  var LEX_SKIP = {
    cation: 1, dimethyl: 1, hydrogen: 1, alanine: 1, glycine: 1, glutamine: 1,
    phenylalanine: 1, thrombin: 1, secretin: 1, lactase: 1, barium: 1, vaccine: 1,
    "amino acids": 1, steroid: 1, laxative: 1, antiemetic: 1, water: 1, alcohol: 1,
    oxygen: 1, sodium: 1, potassium: 1, calcium: 1, chloride: 1, magnesium: 1,
    glucose: 1, dextrose: 1, iron: 1, zinc: 1, albumin: 1, electrolytes: 1
  };

  var SCALE_MAP = {
    lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5,
    crore: 1e7, crores: 1e7,
    million: 1e6, mn: 1e6,
    thousand: 1e3, k: 1e3
  };

  // Canonical unit table: unit -> { fam, mult, isDose }
  var UNIT_MAP = {
    // Mass (canonical: mg)
    ng: { fam: "mass", mult: 1e-6, isDose: true },
    mcg: { fam: "mass", mult: 0.001, isDose: true },
    "µg": { fam: "mass", mult: 0.001, isDose: true },
    ug: { fam: "mass", mult: 0.001, isDose: true },
    microgram: { fam: "mass", mult: 0.001, isDose: true },
    micrograms: { fam: "mass", mult: 0.001, isDose: true },
    mg: { fam: "mass", mult: 1, isDose: true },
    milligram: { fam: "mass", mult: 1, isDose: true },
    milligrams: { fam: "mass", mult: 1, isDose: true },
    g: { fam: "mass", mult: 1000, isDose: true },
    gm: { fam: "mass", mult: 1000, isDose: true },
    gms: { fam: "mass", mult: 1000, isDose: true },
    gram: { fam: "mass", mult: 1000, isDose: true },
    grams: { fam: "mass", mult: 1000, isDose: true },
    kg: { fam: "weight", mult: 1, isDose: false },
    kilogram: { fam: "weight", mult: 1, isDose: false },
    kilograms: { fam: "weight", mult: 1, isDose: false },

    // Mass per kg (canonical: mg/kg)
    "mcg/kg": { fam: "mass/kg", mult: 0.001, isDose: true },
    "µg/kg": { fam: "mass/kg", mult: 0.001, isDose: true },
    "ug/kg": { fam: "mass/kg", mult: 0.001, isDose: true },
    "mg/kg": { fam: "mass/kg", mult: 1, isDose: true },
    "g/kg": { fam: "mass/kg", mult: 1000, isDose: true },
    "gm/kg": { fam: "mass/kg", mult: 1000, isDose: true },

    // Mass per kg per day (canonical: mg/kg/day)
    "mcg/kg/day": { fam: "mass/kg/day", mult: 0.001, isDose: true },
    "µg/kg/day": { fam: "mass/kg/day", mult: 0.001, isDose: true },
    "ug/kg/day": { fam: "mass/kg/day", mult: 0.001, isDose: true },
    "mcg/kg/d": { fam: "mass/kg/day", mult: 0.001, isDose: true },
    "µg/kg/d": { fam: "mass/kg/day", mult: 0.001, isDose: true },
    "ug/kg/d": { fam: "mass/kg/day", mult: 0.001, isDose: true },
    "mg/kg/day": { fam: "mass/kg/day", mult: 1, isDose: true },
    "mg/kg/d": { fam: "mass/kg/day", mult: 1, isDose: true },
    "g/kg/day": { fam: "mass/kg/day", mult: 1000, isDose: true },
    "gm/kg/day": { fam: "mass/kg/day", mult: 1000, isDose: true },

    // Mass per kg per dose (canonical: mg/kg/dose)
    "mcg/kg/dose": { fam: "mass/kg/dose", mult: 0.001, isDose: true },
    "µg/kg/dose": { fam: "mass/kg/dose", mult: 0.001, isDose: true },
    "ug/kg/dose": { fam: "mass/kg/dose", mult: 0.001, isDose: true },
    "mg/kg/dose": { fam: "mass/kg/dose", mult: 1, isDose: true },
    "g/kg/dose": { fam: "mass/kg/dose", mult: 1000, isDose: true },

    // Mass per kg per min (canonical: mcg/kg/min)
    "mcg/kg/min": { fam: "mass/kg/min", mult: 1, isDose: true },
    "µg/kg/min": { fam: "mass/kg/min", mult: 1, isDose: true },
    "ug/kg/min": { fam: "mass/kg/min", mult: 1, isDose: true },
    "mg/kg/min": { fam: "mass/kg/min", mult: 1000, isDose: true },

    // Mass per kg per hour (canonical: mcg/kg/h)
    "mcg/kg/h": { fam: "mass/kg/h", mult: 1, isDose: true },
    "mcg/kg/hr": { fam: "mass/kg/h", mult: 1, isDose: true },
    "µg/kg/h": { fam: "mass/kg/h", mult: 1, isDose: true },
    "µg/kg/hr": { fam: "mass/kg/h", mult: 1, isDose: true },
    "ug/kg/h": { fam: "mass/kg/h", mult: 1, isDose: true },
    "ug/kg/hr": { fam: "mass/kg/h", mult: 1, isDose: true },
    "mg/kg/h": { fam: "mass/kg/h", mult: 1000, isDose: true },
    "mg/kg/hr": { fam: "mass/kg/h", mult: 1000, isDose: true },

    // Mass per day (canonical: mg/day)
    "mcg/day": { fam: "mass/day", mult: 0.001, isDose: true },
    "µg/day": { fam: "mass/day", mult: 0.001, isDose: true },
    "ug/day": { fam: "mass/day", mult: 0.001, isDose: true },
    "mcg/d": { fam: "mass/day", mult: 0.001, isDose: true },
    "mg/day": { fam: "mass/day", mult: 1, isDose: true },
    "mg/d": { fam: "mass/day", mult: 1, isDose: true },
    "mg/24h": { fam: "mass/day", mult: 1, isDose: true },
    "g/day": { fam: "mass/day", mult: 1000, isDose: true },
    "gm/day": { fam: "mass/day", mult: 1000, isDose: true },
    "gms/day": { fam: "mass/day", mult: 1000, isDose: true },
    "g/d": { fam: "mass/day", mult: 1000, isDose: true },
    "g/24h": { fam: "mass/day", mult: 1000, isDose: true },

    // Mass per dose / hour / min / m2
    "mcg/dose": { fam: "mass/dose", mult: 0.001, isDose: true },
    "µg/dose": { fam: "mass/dose", mult: 0.001, isDose: true },
    "ug/dose": { fam: "mass/dose", mult: 0.001, isDose: true },
    "mg/dose": { fam: "mass/dose", mult: 1, isDose: true },
    "g/dose": { fam: "mass/dose", mult: 1000, isDose: true },

    "mcg/h": { fam: "mass/h", mult: 0.001, isDose: true },
    "mcg/hr": { fam: "mass/h", mult: 0.001, isDose: true },
    "µg/h": { fam: "mass/h", mult: 0.001, isDose: true },
    "µg/hr": { fam: "mass/h", mult: 0.001, isDose: true },
    "ug/h": { fam: "mass/h", mult: 0.001, isDose: true },
    "ug/hr": { fam: "mass/h", mult: 0.001, isDose: true },
    "mg/h": { fam: "mass/h", mult: 1, isDose: true },
    "mg/hr": { fam: "mass/h", mult: 1, isDose: true },
    "g/h": { fam: "mass/h", mult: 1000, isDose: true },
    "g/hr": { fam: "mass/h", mult: 1000, isDose: true },

    "mcg/min": { fam: "mass/min", mult: 1, isDose: true },
    "µg/min": { fam: "mass/min", mult: 1, isDose: true },
    "ug/min": { fam: "mass/min", mult: 1, isDose: true },
    "mg/min": { fam: "mass/min", mult: 1000, isDose: true },

    "mcg/m2": { fam: "mass/m2", mult: 0.001, isDose: true },
    "µg/m2": { fam: "mass/m2", mult: 0.001, isDose: true },
    "ug/m2": { fam: "mass/m2", mult: 0.001, isDose: true },
    "mg/m2": { fam: "mass/m2", mult: 1, isDose: true },
    "g/m2": { fam: "mass/m2", mult: 1000, isDose: true },
    "mg/m2/day": { fam: "mass/m2/day", mult: 1, isDose: true },

    // Volume (canonical: mL)
    ml: { fam: "vol", mult: 1, isDose: true },
    cc: { fam: "vol", mult: 1, isDose: true },
    dl: { fam: "vol", mult: 100, isDose: false },
    l: { fam: "vol", mult: 1000, isDose: true },
    litre: { fam: "vol", mult: 1000, isDose: true },
    litres: { fam: "vol", mult: 1000, isDose: true },
    liter: { fam: "vol", mult: 1000, isDose: true },
    liters: { fam: "vol", mult: 1000, isDose: true },
    "ml/kg": { fam: "vol/kg", mult: 1, isDose: true },
    "l/kg": { fam: "vol/kg", mult: 1000, isDose: true },
    "ml/kg/h": { fam: "vol/kg/h", mult: 1, isDose: true },
    "ml/kg/hr": { fam: "vol/kg/h", mult: 1, isDose: true },
    "ml/kg/day": { fam: "vol/kg/day", mult: 1, isDose: true },
    "ml/h": { fam: "vol/h", mult: 1, isDose: true },
    "ml/hr": { fam: "vol/h", mult: 1, isDose: true },
    "l/h": { fam: "vol/h", mult: 1000, isDose: true },
    "l/hr": { fam: "vol/h", mult: 1000, isDose: true },
    "ml/min": { fam: "vol/min", mult: 0.001, isDose: true },
    "l/min": { fam: "vol/min", mult: 1, isDose: true },
    "ml/day": { fam: "vol/day", mult: 1, isDose: true },
    "l/day": { fam: "vol/day", mult: 1000, isDose: true },

    // International Units / Units (canonical: units)
    u: { fam: "iu", mult: 1, isDose: true },
    iu: { fam: "iu", mult: 1, isDose: true },
    unit: { fam: "iu", mult: 1, isDose: true },
    units: { fam: "iu", mult: 1, isDose: true },
    kiu: { fam: "iu", mult: 1000, isDose: true },
    mu: { fam: "iu", mult: 1e6, isDose: true },
    miu: { fam: "iu", mult: 1e6, isDose: true },
    megaunit: { fam: "iu", mult: 1e6, isDose: true },
    megaunits: { fam: "iu", mult: 1e6, isDose: true },
    "u/kg": { fam: "iu/kg", mult: 1, isDose: true },
    "iu/kg": { fam: "iu/kg", mult: 1, isDose: true },
    "units/kg": { fam: "iu/kg", mult: 1, isDose: true },
    "u/kg/h": { fam: "iu/kg/h", mult: 1, isDose: true },
    "u/kg/hr": { fam: "iu/kg/h", mult: 1, isDose: true },
    "iu/kg/h": { fam: "iu/kg/h", mult: 1, isDose: true },
    "iu/kg/hr": { fam: "iu/kg/h", mult: 1, isDose: true },
    "units/kg/h": { fam: "iu/kg/h", mult: 1, isDose: true },
    "u/kg/day": { fam: "iu/kg/day", mult: 1, isDose: true },
    "iu/kg/day": { fam: "iu/kg/day", mult: 1, isDose: true },
    "units/kg/day": { fam: "iu/kg/day", mult: 1, isDose: true },
    "u/h": { fam: "iu/h", mult: 1, isDose: true },
    "u/hr": { fam: "iu/h", mult: 1, isDose: true },
    "iu/h": { fam: "iu/h", mult: 1, isDose: true },
    "iu/hr": { fam: "iu/h", mult: 1, isDose: true },
    "units/h": { fam: "iu/h", mult: 1, isDose: true },
    "u/min": { fam: "iu/min", mult: 1, isDose: true },
    "iu/min": { fam: "iu/min", mult: 1, isDose: true },
    "u/day": { fam: "iu/day", mult: 1, isDose: true },
    "iu/day": { fam: "iu/day", mult: 1, isDose: true },
    "units/day": { fam: "iu/day", mult: 1, isDose: true },

    // Dosage forms / Indian delivery units
    drop: { fam: "drops", mult: 1, isDose: true },
    drops: { fam: "drops", mult: 1, isDose: true },
    gtt: { fam: "drops", mult: 1, isDose: true },
    gtts: { fam: "drops", mult: 1, isDose: true },
    puff: { fam: "puffs", mult: 1, isDose: true },
    puffs: { fam: "puffs", mult: 1, isDose: true },
    spray: { fam: "puffs", mult: 1, isDose: true },
    sprays: { fam: "puffs", mult: 1, isDose: true },
    actuation: { fam: "puffs", mult: 1, isDose: true },
    actuations: { fam: "puffs", mult: 1, isDose: true },
    tsp: { fam: "tsp", mult: 1, isDose: true },
    teaspoon: { fam: "tsp", mult: 1, isDose: true },
    teaspoons: { fam: "tsp", mult: 1, isDose: true },
    tbsp: { fam: "tbsp", mult: 1, isDose: true },
    tablespoon: { fam: "tbsp", mult: 1, isDose: true },
    tablespoons: { fam: "tbsp", mult: 1, isDose: true },
    tab: { fam: "tabs", mult: 1, isDose: true },
    tabs: { fam: "tabs", mult: 1, isDose: true },
    tablet: { fam: "tabs", mult: 1, isDose: true },
    tablets: { fam: "tabs", mult: 1, isDose: true },
    cap: { fam: "caps", mult: 1, isDose: true },
    caps: { fam: "caps", mult: 1, isDose: true },
    capsule: { fam: "caps", mult: 1, isDose: true },
    capsules: { fam: "caps", mult: 1, isDose: true },
    sachet: { fam: "sachets", mult: 1, isDose: true },
    sachets: { fam: "sachets", mult: 1, isDose: true },

    // Concentration / lab / vitals
    "mg/dl": { fam: "mg/dl", mult: 1, isDose: false },
    "g/dl": { fam: "g/dl", mult: 1, isDose: false },
    "gm/dl": { fam: "g/dl", mult: 1, isDose: false },
    "mmol/l": { fam: "mmol/l", mult: 1, isDose: false },
    "meq/l": { fam: "meq/l", mult: 1, isDose: false },
    "meq": { fam: "meq", mult: 1, isDose: true },
    "mmol": { fam: "mmol", mult: 1, isDose: true },
    "umol/l": { fam: "umol/l", mult: 1, isDose: false },
    "µmol/l": { fam: "umol/l", mult: 1, isDose: false },
    "ng/ml": { fam: "ng/ml", mult: 1, isDose: false },
    "pg/ml": { fam: "pg/ml", mult: 1, isDose: false },
    "mg/ml": { fam: "mg/ml", mult: 1, isDose: true },
    "mcg/ml": { fam: "mg/ml", mult: 0.001, isDose: true },
    "µg/ml": { fam: "mg/ml", mult: 0.001, isDose: true },
    "ug/ml": { fam: "mg/ml", mult: 0.001, isDose: true },
    "u/l": { fam: "u/l", mult: 1, isDose: false },
    "iu/l": { fam: "u/l", mult: 1, isDose: false },
    "miu/l": { fam: "miu/l", mult: 1, isDose: false },
    "miu/ml": { fam: "miu/l", mult: 1, isDose: false },
    "/mm3": { fam: "cellcount", mult: 1, isDose: false },
    "/ul": { fam: "cellcount", mult: 1, isDose: false },
    "/µl": { fam: "cellcount", mult: 1, isDose: false },
    "cells/mm3": { fam: "cellcount", mult: 1, isDose: false },
    "cells/ul": { fam: "cellcount", mult: 1, isDose: false },
    "cells/µl": { fam: "cellcount", mult: 1, isDose: false },
    lakh: { fam: "count", mult: 1e5, isDose: false },
    lakhs: { fam: "count", mult: 1e5, isDose: false },
    lac: { fam: "count", mult: 1e5, isDose: false },
    lacs: { fam: "count", mult: 1e5, isDose: false },
    crore: { fam: "count", mult: 1e7, isDose: false },
    crores: { fam: "count", mult: 1e7, isDose: false },
    mmhg: { fam: "mmhg", mult: 1, isDose: false },
    cmh2o: { fam: "cmh2o", mult: 1, isDose: false },
    "%": { fam: "%", mult: 1, isDose: false },
    bpm: { fam: "bpm", mult: 1, isDose: false },
    "beats/min": { fam: "bpm", mult: 1, isDose: false },
    "breaths/min": { fam: "breaths/min", mult: 1, isDose: false },
    j: { fam: "j", mult: 1, isDose: false },
    joule: { fam: "j", mult: 1, isDose: false },
    joules: { fam: "j", mult: 1, isDose: false },

    // Time (canonical: seconds)
    sec: { fam: "time", mult: 1, isDose: false },
    secs: { fam: "time", mult: 1, isDose: false },
    second: { fam: "time", mult: 1, isDose: false },
    seconds: { fam: "time", mult: 1, isDose: false },
    min: { fam: "time", mult: 60, isDose: false },
    mins: { fam: "time", mult: 60, isDose: false },
    minute: { fam: "time", mult: 60, isDose: false },
    minutes: { fam: "time", mult: 60, isDose: false },
    h: { fam: "time", mult: 3600, isDose: false },
    hr: { fam: "time", mult: 3600, isDose: false },
    hrs: { fam: "time", mult: 3600, isDose: false },
    hour: { fam: "time", mult: 3600, isDose: false },
    hours: { fam: "time", mult: 3600, isDose: false },
    d: { fam: "time", mult: 86400, isDose: false },
    day: { fam: "time", mult: 86400, isDose: false },
    days: { fam: "time", mult: 86400, isDose: false },
    wk: { fam: "time", mult: 604800, isDose: false },
    wks: { fam: "time", mult: 604800, isDose: false },
    week: { fam: "time", mult: 604800, isDose: false },
    weeks: { fam: "time", mult: 604800, isDose: false },
    mo: { fam: "time", mult: 2592000, isDose: false },
    month: { fam: "time", mult: 2592000, isDose: false },
    months: { fam: "time", mult: 2592000, isDose: false },
    yr: { fam: "time", mult: 31536000, isDose: false },
    yrs: { fam: "time", mult: 31536000, isDose: false },
    year: { fam: "time", mult: 31536000, isDose: false },
    years: { fam: "time", mult: 31536000, isDose: false }
  };

  var DAILY_MULT = {
    oncedaily: 1,
    twicedaily: 2,
    thricedaily: 3,
    fourtimesdaily: 4,
    sixtimesdaily: 6
  };

  var DAILY_FAM = {
    mass: "mass/day",
    "mass/kg": "mass/kg/day",
    vol: "vol/day",
    iu: "iu/day"
  };

  // Precompile unit alternation sorted longest-first so "mg/kg/day" beats "mg/kg" beats "mg".
  var UNIT_KEYS = Object.keys(UNIT_MAP).sort(function (a, b) { return b.length - a.length; });
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  var UNIT_ALT = UNIT_KEYS.map(escRe).join("|");
  var SCALE_ALT = "(?:lakhs?|lacs?|crores?|million|mn|thousand|k(?=\\/(?:mm3|ul|µl)))";
  var NUM_STR = "\\d+(?:,\\d{2,3})*(?:\\.\\d+)?";

  // Match patterns in one unified scan:
  // Group 1-4: cross-unit range: 500 mg - 1 g | 500 mg to 1 g
  // Group 5-7: slash combo: 875/125 mg | 120/80 mmHg
  // Group 8-13: range or single with optional scale: 10-15 mg/kg | 1.5 lakh/mm3 | 10 lakh units | 500 mg
  var MATCH_RE = new RegExp(
    "(?:(" + NUM_STR + ")\\s*(" + SCALE_ALT + ")?\\s*(" + UNIT_ALT + ")(?![a-z0-9%])\\s*(?:-|to)\\s*(" + NUM_STR + ")\\s*(" + SCALE_ALT + ")?\\s*(" + UNIT_ALT + ")(?![a-z0-9%]))" +
    "|" +
    "(?:(" + NUM_STR + ")\\s*\\/\\s*(" + NUM_STR + ")\\s*(" + UNIT_ALT + ")(?![a-z0-9%]))" +
    "|" +
    "(?:(" + NUM_STR + ")\\s*(" + SCALE_ALT + ")?(?:\\s*(?:-|to)\\s*(" + NUM_STR + ")\\s*(" + SCALE_ALT + ")?)?\\s*(" + UNIT_ALT + ")(?![a-z0-9%]))",
    "gi"
  );

  function roundCanon(v) {
    if (!isFinite(v)) return 0;
    return Math.round(v * 1e6) / 1e6;
  }

  function parseNum(s) {
    var str = String(s || "");
    if (str.indexOf(",") >= 0) str = str.replace(/,/g, "");
    return parseFloat(str);
  }

  function cleanDrugStr(s) {
    return String(s || "").toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/sulph/g, "sulf")
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeDrugName(name) {
    var c = cleanDrugStr(name);
    if (!c) return "";
    if (DRUG_SYN[c]) return DRUG_SYN[c];
    var dashed = c.replace(/\s+/g, "-");
    if (DRUG_SYN[dashed]) return DRUG_SYN[dashed];
    var parts = c.split(" ");
    if (parts.length > 1) {
      var last = parts[parts.length - 1];
      if (last === "anhydrous" || last === "hydrochloride" || last === "sulfate" || last === "sodium" ||
          last === "potassium" || last === "maleate" || last === "tartrate" || last === "mesylate" ||
          last === "besylate" || last === "acetate" || last === "citrate" || last === "phosphate" ||
          last === "bromide" || last === "chloride" || last === "succinate" || last === "fumarate") {
        var base = parts.slice(0, -1).join(" ");
        if (DRUG_SYN[base]) return DRUG_SYN[base];
        c = base;
      }
    }
    return DRUG_SYN[c] || c;
  }

  // Preprocess text: normalize dashes, Greek mu, Indian notations, frequencies, per-units, ICD codes, ages.
  function normalizeText(raw) {
    var t = String(raw || "");
    t = t.replace(/@@REFINE:[\s\S]*$/i, "");
    t = t.replace(/@@\s*MORE\s*@@/gi, " ");
    t = t.replace(/```[\s\S]*?```/g, " ");
    t = t.replace(/\[[0-9,\s;&]+\]/g, " ");
    t = t.replace(/[*_`]/g, "");
    t = t.replace(/[’']/g, "'").replace(/[“”]/g, '"');
    t = t.replace(/μ/g, "µ").replace(/²/g, "2").replace(/³/g, "3");
    t = t.toLowerCase();
    t = t.replace(/sulph/g, "sulf");
    // Convert en-dash / em-dash between numbers or units into ASCII hyphen for range detection
    t = t.replace(/(\d)\s*[–—]\s*(\d)/g, "$1-$2");
    t = t.replace(/(mg|mcg|µg|ug|g|gm|gms|iu|u|ml|l)\s*[–—]\s*(\d)/g, "$1 - $2");
    // Normalize frequency expressions BEFORE "per day" -> "/day"
    t = t.replace(/\b(?:twice\s+(?:daily|a\s+day|per\s+day)|two\s+times\s+(?:daily|a\s+day|per\s+day)|b\.?i\.?d\.?|bd|every\s+12\s*(?:hours?|hrs?|h)|q\s*12\s*h|12[-\s]hourly)\b/g, " twicedaily ");
    t = t.replace(/\b(?:three\s+times\s+(?:daily|a\s+day|per\s+day)|thrice\s+(?:daily|a\s+day|per\s+day)|t\.?i\.?d\.?|tds|every\s+8\s*(?:hours?|hrs?|h)|q\s*8\s*h|8[-\s]hourly)\b/g, " thricedaily ");
    t = t.replace(/\b(?:four\s+times\s+(?:daily|a\s+day|per\s+day)|q\.?i\.?d\.?|qds|every\s+6\s*(?:hours?|hrs?|h)|q\s*6\s*h|6[-\s]hourly)\b/g, " fourtimesdaily ");
    t = t.replace(/\b(?:every\s+4\s*(?:hours?|hrs?|h)|q\s*4\s*h|4[-\s]hourly)\b/g, " sixtimesdaily ");
    t = t.replace(/\b(?:once\s+(?:daily|a\s+day|per\s+day)|one\s+time\s+(?:daily|a\s+day|per\s+day)|q\.?d\.?|od|every\s+24\s*(?:hours?|hrs?|h)|q\s*24\s*h|24[-\s]hourly)\b/g, " oncedaily ");
    t = t.replace(/\bdaily\b/g, " oncedaily ");
    // Normalize "cu mm" / "cumm" and Indian mg% / g%
    t = t.replace(/\bcu\.?\s*mm\b/g, "mm3").replace(/\bcumm\b/g, "mm3");
    t = t.replace(/\bmg%/g, "mg/dl").replace(/\bgm?%/g, "g/dl");
    // Normalize "per <unit>"
    t = t.replace(/\s+per\s+kg\b/g, "/kg");
    t = t.replace(/\s+per\s+day\b/g, "/day");
    t = t.replace(/\s+per\s+dose\b/g, "/dose");
    t = t.replace(/\s+per\s+(?:hour|hr|h)\b/g, "/h");
    t = t.replace(/\s+per\s+(?:minute|min)\b/g, "/min");
    t = t.replace(/\s+per\s+(?:week|wk)\b/g, "/wk");
    t = t.replace(/\s+per\s+m2\b/g, "/m2");
    t = t.replace(/\s+per\s+(?:litre|liter|l)\b/g, "/l");
    t = t.replace(/\s+per\s+dl\b/g, "/dl");
    t = t.replace(/\s+per\s+ml\b/g, "/ml");
    t = t.replace(/\s*per\s+(mm3|ul|µl)\b/g, "/$1");
    // Collapse whitespace around slashes between units: "mg / kg / day" -> "mg/kg/day"
    t = t.replace(/\b(mcg|µg|ug|mg|gm|g|ml|l|iu|u|units?|cells)\s*\/\s*(kg|day|dose|hr|h|min|m2|l|dl|ml|mm3|ul|µl|24h|d)\b/g, "$1/$2");
    t = t.replace(/(\/(?:kg|m2))\s*\/\s*(day|dose|hr|h|min|d)\b/g, "$1/$2");
    t = t.replace(/\s+\/\s*(mm3|ul|µl)\b/g, "/$1");
    // Mask ICD-10 codes and patient age phrases
    t = t.replace(/\b[a-z]\d{2}(?:\.\d{1,2})?\b/g, " icdcode ");
    t = t.replace(/\b\d+(?:\.\d+)?\s*[-\s]?\s*(?:year|yr|month|mo|week|wk|day)s?[-\s]+old\b/g, " agephrase ");
    t = t.replace(/\b\d+(?:\.\d+)?\s*y\/?o\b/g, " agephrase ");
    return t;
  }

  function buildAppIndex(data) {
    if (!data) {
      var minLex = {}, sk;
      for (sk in DRUG_SYN) if (Object.prototype.hasOwnProperty.call(DRUG_SYN, sk)) minLex[sk] = DRUG_SYN[sk];
      return { lex: minLex, drugs: {}, doses: {}, _built: {} };
    }
    if (data === _cachedSource && _cachedIndex) return _cachedIndex;
    var lex = {};
    var drugs = {};
    var doses = {};
    var i, k, g, c;

    function addLex(key, val) {
      var ck = cleanDrugStr(key);
      if (!ck || LEX_SKIP[ck] || NOT_DRUG[ck]) return;
      lex[ck] = val;
    }

    var generics = data.generics || [];
    for (i = 0; i < generics.length; i++) {
      g = normalizeDrugName(generics[i]);
      if (!g || g.length < 3 || LEX_SKIP[g] || NOT_DRUG[g]) continue;
      drugs[g] = 1;
      addLex(generics[i], g);
      addLex(g, g);
    }
    var extra = data.extraDrugs || [];
    for (i = 0; i < extra.length; i++) {
      g = normalizeDrugName(extra[i]);
      if (!g || g.length < 3 || LEX_SKIP[g] || NOT_DRUG[g]) continue;
      drugs[g] = 1;
      addLex(extra[i], g);
      addLex(g, g);
    }
    if (data.brands) {
      for (k in data.brands) {
        if (!Object.prototype.hasOwnProperty.call(data.brands, k)) continue;
        var bVal = data.brands[k];
        if (Array.isArray(bVal)) {
          var normArr = [];
          for (i = 0; i < bVal.length; i++) {
            var ng = normalizeDrugName(bVal[i]);
            if (ng) { drugs[ng] = 1; normArr.push(ng); }
          }
          if (normArr.length === 1) addLex(k, normArr[0]);
          else if (normArr.length > 1) addLex(k, normArr.join(" + "));
        } else {
          var bg = normalizeDrugName(bVal);
          if (bg) { drugs[bg] = 1; addLex(k, bg); }
        }
      }
    }
    if (data.combos) {
      for (k in data.combos) {
        if (!Object.prototype.hasOwnProperty.call(data.combos, k)) continue;
        var arr = data.combos[k] || [];
        var cNorm = [];
        for (i = 0; i < arr.length; i++) {
          var cg = normalizeDrugName(arr[i]);
          if (cg) { drugs[cg] = 1; cNorm.push(cg); }
        }
        if (cNorm.length) addLex(k, cNorm.join(" + "));
      }
    }
    for (k in DRUG_SYN) {
      if (!Object.prototype.hasOwnProperty.call(DRUG_SYN, k)) continue;
      var synTarget = DRUG_SYN[k];
      if (drugs[synTarget]) addLex(k, synTarget);
    }

    // Store raw compact dose entries lazily; convert entry.k -> nums hash only for drugs actually checked.
    if (data.doses) {
      for (k in data.doses) {
        if (!Object.prototype.hasOwnProperty.call(data.doses, k)) continue;
        var dk = normalizeDrugName(k);
        drugs[dk] = 1;
        addLex(k, dk);
        var entry = data.doses[k];
        if (!doses[dk]) doses[dk] = [entry];
        else doses[dk].push(entry);
      }
    }

    _cachedSource = data;
    _cachedIndex = { lex: lex, drugs: drugs, doses: doses, _built: {} };
    return _cachedIndex;
  }

  function getAppDrugBucket(app, drugCanon) {
    if (!app || !app.doses || !drugCanon) return null;
    if (app._built[drugCanon] !== undefined) return app._built[drugCanon];
    var entries = app.doses[drugCanon];
    if (!entries) { app._built[drugCanon] = null; return null; }
    var dst = { nums: {}, ranges: [] };
    for (var e = 0; e < entries.length; e++) {
      var entry = entries[e];
      var ks = entry.k || [];
      for (var i = 0; i < ks.length; i++) dst.nums[ks[i]] = 1;
      var rs = entry.r || [];
      for (var j = 0; j < rs.length; j++) dst.ranges.push(rs[j]);
    }
    app._built[drugCanon] = dst;
    return dst;
  }

  function setDefaultData(data) {
    _defaultData = data || null;
    _cachedIndex = null;
    _cachedSource = null;
  }

  // Extract drugs from normalized text in O(N) using 1..4-word n-gram hash lookups + suffix scan.
  function extractDrugs(t, lex) {
    var drugs = [];
    var taken = {};
    var tk = [];
    var re = /[a-z][a-z0-9-]*/g;
    var m;
    while ((m = re.exec(t)) !== null) {
      var w = m[0];
      if (w.indexOf("-") >= 0) {
        // Check whole hyphenated token first in lex (e.g. "co-trimoxazole", "amoxicillin-clavulanate")
        if (lex && Object.prototype.hasOwnProperty.call(lex, w)) {
          drugs.push({ raw: w, canon: lex[w], pos: m.index, end: m.index + w.length });
          taken[m.index] = 1;
        }
        // Also push split sub-tokens so individual drugs inside hyphenated names are seen
        var sub = w.split("-");
        var off = m.index;
        for (var s = 0; s < sub.length; s++) {
          if (sub[s]) tk.push({ w: sub[s], pos: off, end: off + sub[s].length });
          off += sub[s].length + 1;
        }
      } else {
        tk.push({ w: w, pos: m.index, end: m.index + w.length });
      }
    }

    // Always recognise canonical synonyms even when no lexicon was passed (appData: null)
    var activeLex = lex || DRUG_SYN;
    if (activeLex) {
      for (var i = 0; i < tk.length; i++) {
        if (taken[tk[i].pos]) continue;
        for (var n = Math.min(4, tk.length - i); n >= 1; n--) {
          if (n === 1 && tk[i].w.length < 3) continue;
          var key = tk[i].w;
          var ok = true;
          for (var j = 1; j < n; j++) {
            var gap = t.slice(tk[i + j - 1].end, tk[i + j].pos);
            if (!/^[\s-]+$/.test(gap)) { ok = false; break; }
            key += " " + tk[i + j].w;
          }
          if (!ok) continue;
          if (Object.prototype.hasOwnProperty.call(activeLex, key)) {
            var startPos = tk[i].pos;
            var endPos = tk[i + n - 1].end;
            if (!taken[startPos]) {
              drugs.push({ raw: t.slice(startPos, endPos), canon: activeLex[key], pos: startPos, end: endPos });
              taken[startPos] = 1;
            }
            i += n - 1;
            break;
          }
        }
      }
    }

    // Fallback suffix pass for novel/fabricated drug names not in lex
    DRUG_SUFFIX.lastIndex = 0;
    while ((m = DRUG_SUFFIX.exec(t)) !== null) {
      var sw = m[0];
      if (NOT_DRUG[sw] || LEX_SKIP[sw]) continue;
      if (!taken[m.index]) {
        var overlap = false;
        for (var d = 0; d < drugs.length; d++) {
          if (m.index >= drugs[d].pos && m.index < drugs[d].end) { overlap = true; break; }
        }
        if (!overlap) {
          var can = (lex && lex[sw]) || normalizeDrugName(sw);
          drugs.push({ raw: sw, canon: can, pos: m.index, end: m.index + sw.length });
          taken[m.index] = 1;
        }
      }
    }

    drugs.sort(function (a, b) { return a.pos - b.pos; });
    return drugs;
  }

  var CLAUSE_BREAK_RE = /(?:^|[\s\S])(?:[.;\n]|,\s*(?:and|or|plus|with)\b|\)\s*,|\b(?:and|or|plus)\b)/;

  function nearestDrug(t, drugs, pos, end) {
    if (!drugs.length) return null;
    // Binary search for closest drug
    var lo = 0, hi = drugs.length - 1, mid;
    while (lo < hi) {
      mid = (lo + hi) >> 1;
      if (drugs[mid].pos < pos) lo = mid + 1;
      else hi = mid;
    }
    var best = null, bestScore = PAIR_WINDOW + 1;
    for (var k = Math.max(0, lo - 2); k <= Math.min(drugs.length - 1, lo + 1); k++) {
      var d = drugs[k];
      var gap = d.pos <= pos ? (pos - d.end) : (d.pos - end);
      if (gap < 0) gap = 0;
      if (gap > PAIR_WINDOW) continue;
      var score = gap;
      if (d.pos <= pos) {
        var betweenPre = t.slice(d.end, pos);
        if (/\.(?!\d)|[;\n]/.test(betweenPre)) score += 600;
        else if (/[,)]|\b(?:and|or|plus|versus|vs|while|whereas)\b/.test(betweenPre)) score += 60;
      } else {
        var betweenPost = t.slice(end, d.pos);
        if (/\.(?!\d)|[;\n,)]/.test(betweenPost) || /\b(?:and|or|plus|versus|vs)\b/.test(betweenPost)) score += 400;
        else score += 20; // slight preference for preceding drug ("Drug 500 mg") when unseparated
      }
      if (score < bestScore) { bestScore = score; best = d; }
    }
    return best && bestScore <= PAIR_WINDOW ? best.canon : null;
  }

  function extractFacts(rawText, lex) {
    var t = normalizeText(rawText);
    var drugs = extractDrugs(t, lex);
    var items = [];
    var m;
    MATCH_RE.lastIndex = 0;
    while ((m = MATCH_RE.exec(t)) !== null) {
      var pos = m.index;
      var end = pos + m[0].length;
      // Avoid matching inside a word like "e200" or "vitamin b12" (letter immediately before number)
      if (pos > 0 && /[a-z]/.test(t.charAt(pos - 1))) continue;
      var raw = m[0].replace(/\s+/g, " ").trim();
      var drug = nearestDrug(t, drugs, pos, end);
      var after = t.slice(end, Math.min(t.length, end + 28));
      var fm = /^\s*(oncedaily|twicedaily|thricedaily|fourtimesdaily|sixtimesdaily)\b/.exec(after);
      var dMult = fm ? (DAILY_MULT[fm[1]] || 0) : 0;

      if (m[1] != null) {
        // Cross-unit range: e.g. "500 mg - 1 g"
        var u1 = UNIT_MAP[m[3].toLowerCase()], u2 = UNIT_MAP[m[6].toLowerCase()];
        if (!u1 || !u2 || u1.fam !== u2.fam) {
          // Different families (shouldn't merge as a range): emit separately
          if (u1) {
            var v1 = roundCanon(parseNum(m[1]) * (m[2] ? SCALE_MAP[m[2].toLowerCase()] : 1) * u1.mult);
            items.push({ raw: m[1] + (m[2] ? " " + m[2] : "") + " " + m[3], kind: "single", fam: u1.fam, v: v1, isDose: u1.isDose, drug: drug, pos: pos });
          }
          if (u2) {
            var v2 = roundCanon(parseNum(m[4]) * (m[5] ? SCALE_MAP[m[5].toLowerCase()] : 1) * u2.mult);
            items.push({ raw: m[4] + (m[5] ? " " + m[5] : "") + " " + m[6], kind: "single", fam: u2.fam, v: v2, isDose: u2.isDose, drug: drug, pos: pos });
          }
          continue;
        }
        var sc1 = m[2] ? (SCALE_MAP[m[2].toLowerCase()] || 1) : 1;
        var sc2 = m[5] ? (SCALE_MAP[m[5].toLowerCase()] || 1) : 1;
        var a = roundCanon(parseNum(m[1]) * sc1 * u1.mult);
        var b = roundCanon(parseNum(m[4]) * sc2 * u2.mult);
        var loV = Math.min(a, b), hiV = Math.max(a, b);
        var itemCR = { raw: raw, kind: "range", fam: u1.fam, lo: loV, hi: hiV, isDose: u1.isDose, drug: drug, pos: pos };
        if (dMult && DAILY_FAM[u1.fam]) {
          itemCR.daily = { fam: DAILY_FAM[u1.fam], kind: "range", lo: roundCanon(loV * dMult), hi: roundCanon(hiV * dMult) };
        }
        items.push(itemCR);
      } else if (m[7] != null) {
        // Slash combo: e.g. "875/125 mg", "120/80 mmHg"
        var uc = UNIT_MAP[m[9].toLowerCase()];
        if (!uc) continue;
        var c1 = roundCanon(parseNum(m[7]) * uc.mult);
        var c2 = roundCanon(parseNum(m[8]) * uc.mult);
        items.push({ raw: raw, kind: "combo", fam: uc.fam, c1: c1, c2: c2, isDose: uc.isDose, drug: drug, pos: pos });
      } else if (m[10] != null) {
        // Single or same-unit range: e.g. "10-15 mg/kg", "1.5 lakh/mm3", "500 mg"
        var u = UNIT_MAP[m[14].toLowerCase()];
        if (!u) continue;
        // Skip bare single-letter units ("h", "d", "l", "u") if preceded by "vitamin " or "factor " or "type " or "grade "
        if (m[14].length === 1) {
          var pre = t.slice(Math.max(0, pos - 12), pos);
          if (/\b(?:vitamin|factor|type|stage|grade|class|phase|group|tier)\s*$/i.test(pre)) continue;
        }
        var s2 = m[13] ? (SCALE_MAP[m[13].toLowerCase()] || 1) : 1;
        // For "1-2 lakh/mm3", scale2 applies to both endpoints when scale1 is omitted
        var s1 = m[11] ? (SCALE_MAP[m[11].toLowerCase()] || 1) : (m[12] != null ? s2 : 1);
        var n1 = roundCanon(parseNum(m[10]) * s1 * u.mult);
        if (m[12] != null) {
          var n2 = roundCanon(parseNum(m[12]) * s2 * u.mult);
          var rLo = Math.min(n1, n2), rHi = Math.max(n1, n2);
          var itemR = { raw: raw, kind: "range", fam: u.fam, lo: rLo, hi: rHi, isDose: u.isDose, drug: drug, pos: pos };
          if (dMult && DAILY_FAM[u.fam]) {
            itemR.daily = { fam: DAILY_FAM[u.fam], kind: "range", lo: roundCanon(rLo * dMult), hi: roundCanon(rHi * dMult) };
          }
          items.push(itemR);
        } else {
          var itemS = { raw: raw, kind: "single", fam: u.fam, v: n1, isDose: u.isDose, drug: drug, pos: pos };
          if (dMult && DAILY_FAM[u.fam]) {
            itemS.daily = { fam: DAILY_FAM[u.fam], kind: "single", v: roundCanon(n1 * dMult) };
          }
          items.push(itemS);
        }
      }
    }
    return { items: items, drugs: drugs };
  }

  function extractPackageSources(pkg) {
    var out = [];
    if (!pkg || typeof pkg !== "object") return out;
    var i, j, k;
    var gr = pkg.grounding || [];
    for (i = 0; i < gr.length; i++) {
      var g = gr[i];
      if (!g) continue;
      if (g.text) out.push(String(g.text));
      if (g.summary) out.push(String(g.summary));
      if (g.name) out.push(String(g.name));
      var kn = g.knowledge || [];
      for (j = 0; j < kn.length; j++) if (kn[j] && kn[j].text) out.push(String(kn[j].text));
    }
    var ret = pkg.retrieved || [];
    for (i = 0; i < ret.length; i++) {
      if (ret[i] && ret[i].text) out.push(String(ret[i].text));
    }
    if (pkg.treatment) {
      var tr = pkg.treatment;
      var blocks = [];
      if (tr.default) blocks.push(tr.default);
      if (Array.isArray(tr.alternatives)) blocks = blocks.concat(tr.alternatives);
      for (i = 0; i < blocks.length; i++) {
        var b = blocks[i];
        if (!b) continue;
        if (b.line) out.push(String(b.line));
        if (Array.isArray(b.drugRefs)) out.push(b.drugRefs.join(", "));
        if (Array.isArray(b.steps)) for (j = 0; j < b.steps.length; j++) if (b.steps[j]) out.push(String(b.steps[j]));
        if (Array.isArray(b.dosing)) {
          for (j = 0; j < b.dosing.length; j++) {
            var d = b.dosing[j];
            if (d) out.push([d.drug, d.dose, d.route, d.freq, d.duration, d.coverage, d.why].filter(Boolean).join(" "));
          }
        }
      }
      if (tr.overlayApplied && tr.overlay && tr.overlay.recommendation) {
        out.push(typeof tr.overlay.recommendation === "string" ? tr.overlay.recommendation : JSON.stringify(tr.overlay.recommendation));
      }
    }
    if (pkg.protocol && pkg.protocol.summary) out.push((pkg.protocol.title ? pkg.protocol.title + " " : "") + pkg.protocol.summary);
    var stw = (pkg.refs && pkg.refs.stewardship) || [];
    for (i = 0; i < stw.length; i++) {
      var s = stw[i];
      if (!s) continue;
      if (s.deescalation) out.push(String(s.deescalation));
      if (Array.isArray(s.framework)) out.push(s.framework.join(" "));
      var regs = s.regimens || [];
      for (j = 0; j < regs.length; j++) {
        var ds = (regs[j] && regs[j].drugs) || [];
        for (k = 0; k < ds.length; k++) {
          if (ds[k]) out.push([ds[k].drug, ds[k].dose, ds[k].route, ds[k].frequency, ds[k].duration].filter(Boolean).join(" "));
        }
      }
    }
    if (pkg.evidenceBundle && Array.isArray(pkg.evidenceBundle.claims)) {
      for (i = 0; i < pkg.evidenceBundle.claims.length; i++) {
        var cl = pkg.evidenceBundle.claims[i];
        if (cl && cl.text) out.push(String(cl.text));
      }
    }
    return out;
  }

  function addItemToBucket(bucket, item) {
    if (item.kind === "single") {
      bucket.nums[item.fam + ":" + item.v] = 1;
      if (item.fam === "mass/kg/dose") bucket.nums["mass/kg:" + item.v] = 1;
      if (item.fam === "mass/kg") bucket.nums["mass/kg/dose:" + item.v] = 1;
      if (item.daily) {
        bucket.nums[item.daily.fam + ":" + item.daily.v] = 1;
      }
    } else if (item.kind === "range") {
      if (!bucket.ranges[item.fam]) bucket.ranges[item.fam] = [];
      bucket.ranges[item.fam].push([item.lo, item.hi]);
      bucket.nums[item.fam + ":" + item.lo] = 1;
      bucket.nums[item.fam + ":" + item.hi] = 1;
      if (item.fam === "mass/kg/dose") {
        if (!bucket.ranges["mass/kg"]) bucket.ranges["mass/kg"] = [];
        bucket.ranges["mass/kg"].push([item.lo, item.hi]);
      } else if (item.fam === "mass/kg") {
        if (!bucket.ranges["mass/kg/dose"]) bucket.ranges["mass/kg/dose"] = [];
        bucket.ranges["mass/kg/dose"].push([item.lo, item.hi]);
      }
      if (item.daily) {
        if (!bucket.ranges[item.daily.fam]) bucket.ranges[item.daily.fam] = [];
        bucket.ranges[item.daily.fam].push([item.daily.lo, item.daily.hi]);
      }
    } else if (item.kind === "combo") {
      bucket.nums["combo:" + item.fam + ":" + item.c1 + "/" + item.c2] = 1;
      bucket.nums[item.fam + ":" + item.c1] = 1;
      bucket.nums[item.fam + ":" + item.c2] = 1;
    }
  }

  function bucketHasItem(bucket, item) {
    if (!bucket) return false;
    var k, rs, i, r;
    if (item.kind === "single") {
      k = item.fam + ":" + item.v;
      if (bucket.nums[k]) return true;
      rs = bucket.ranges[item.fam];
      if (rs) {
        for (i = 0; i < rs.length; i++) {
          r = rs[i];
          if (item.v >= r[0] && item.v <= r[1]) return true;
        }
      }
      if (item.daily && bucket.nums[item.daily.fam + ":" + item.daily.v]) return true;
      return false;
    }
    if (item.kind === "range") {
      rs = bucket.ranges[item.fam];
      if (rs) {
        for (i = 0; i < rs.length; i++) {
          r = rs[i];
          if (item.lo >= r[0] && item.hi <= r[1]) return true;
        }
      }
      // Also allow if both endpoints exist as points/sub-ranges
      var okLo = !!bucket.nums[item.fam + ":" + item.lo];
      var okHi = !!bucket.nums[item.fam + ":" + item.hi];
      if (okLo && okHi) return true;
      if (item.daily && bucket.ranges[item.daily.fam]) {
        rs = bucket.ranges[item.daily.fam];
        for (i = 0; i < rs.length; i++) {
          r = rs[i];
          if (item.daily.lo >= r[0] && item.daily.hi <= r[1]) return true;
        }
      }
      return false;
    }
    if (item.kind === "combo") {
      if (bucket.nums["combo:" + item.fam + ":" + item.c1 + "/" + item.c2]) return true;
      return !!(bucket.nums[item.fam + ":" + item.c1] && bucket.nums[item.fam + ":" + item.c2]);
    }
    return false;
  }

  function buildSourceIndex(sourcesOrPkg, lex) {
    var list;
    if (typeof sourcesOrPkg === "string") list = [sourcesOrPkg];
    else if (Array.isArray(sourcesOrPkg)) {
      list = [];
      for (var i = 0; i < sourcesOrPkg.length; i++) {
        var s = sourcesOrPkg[i];
        if (typeof s === "string") list.push(s);
        else if (s && typeof s.text === "string") list.push(s.text);
      }
    } else {
      list = extractPackageSources(sourcesOrPkg);
    }

    var joined = list.join("\n");
    var facts = extractFacts(joined, lex);
    var srcDrugs = {};
    var unattached = { nums: {}, ranges: {} };
    var byDrug = {};
    var i2;

    for (i2 = 0; i2 < facts.drugs.length; i2++) {
      var d = facts.drugs[i2].canon;
      srcDrugs[d] = 1;
      if (d.indexOf(" + ") >= 0) {
        var parts = d.split(" + ");
        for (var p = 0; p < parts.length; p++) srcDrugs[parts[p]] = 1;
      }
      if (d.indexOf("-") >= 0) {
        var hp = d.split("-");
        for (var h = 0; h < hp.length; h++) if (hp[h].length >= 4) srcDrugs[hp[h]] = 1;
      }
    }
    for (i2 = 0; i2 < facts.items.length; i2++) {
      var it = facts.items[i2];
      if (!it.drug) {
        addItemToBucket(unattached, it);
      } else {
        if (!byDrug[it.drug]) byDrug[it.drug] = { nums: {}, ranges: {} };
        addItemToBucket(byDrug[it.drug], it);
      }
    }
    return { hasText: joined.trim().length > 0, srcDrugs: srcDrugs, unattached: unattached, byDrug: byDrug };
  }

  function appBucketFor(app, drugCanon) {
    if (!app || !app.doses || !drugCanon) return null;
    var b = getAppDrugBucket(app, drugCanon);
    if (b) return b;
    if (drugCanon.indexOf(" + ") >= 0) {
      var ps = drugCanon.split(" + ");
      for (var i = 0; i < ps.length; i++) {
        b = getAppDrugBucket(app, ps[i]);
        if (b) return b;
      }
    }
    return null;
  }

  function isDrugSupported(canon, srcDrugs, appDrugs) {
    if (srcDrugs[canon] || appDrugs[canon]) return true;
    if (canon.indexOf(" + ") >= 0) {
      var ps = canon.split(" + ");
      var allOk = true;
      for (var i = 0; i < ps.length; i++) if (!srcDrugs[ps[i]] && !appDrugs[ps[i]]) { allOk = false; break; }
      if (allOk) return true;
    }
    if (canon.indexOf("-") >= 0) {
      var hp = canon.split("-");
      var allH = true;
      for (var j = 0; j < hp.length; j++) if (hp[j].length >= 4 && !srcDrugs[hp[j]] && !appDrugs[hp[j]]) { allH = false; break; }
      if (allH && hp.length > 1) return true;
    }
    return false;
  }

  function checkItemInSources(srcIdx, item) {
    if (bucketHasItem(srcIdx.unattached, item)) return true;
    if (item.drug) {
      if (bucketHasItem(srcIdx.byDrug[item.drug], item)) return true;
      // Combo drug in answer vs component in source
      if (item.drug.indexOf(" + ") >= 0) {
        var ps = item.drug.split(" + ");
        for (var i = 0; i < ps.length; i++) if (bucketHasItem(srcIdx.byDrug[ps[i]], item)) return true;
      }
      // If it's a non-dose lab/vital measurement near a drug mention, allow any source occurrence
      if (!item.isDose) {
        for (var k in srcIdx.byDrug) {
          if (Object.prototype.hasOwnProperty.call(srcIdx.byDrug, k) && bucketHasItem(srcIdx.byDrug[k], item)) return true;
        }
      }
      return false;
    }
    // Unattached item in answer: check unattached AND any drug bucket in sources
    for (var dk in srcIdx.byDrug) {
      if (Object.prototype.hasOwnProperty.call(srcIdx.byDrug, dk) && bucketHasItem(srcIdx.byDrug[dk], item)) return true;
    }
    return false;
  }

  function checkItemInApp(app, item) {
    if (!item.drug) return false;
    if (!item.isDose && item.fam !== "time") return false;
    var b = appBucketFor(app, item.drug);
    if (b && appBucketMatches(b, item)) return true;
    if (item.drug.indexOf("-") >= 0) {
      var hp = item.drug.split("-");
      for (var i = 0; i < hp.length; i++) {
        var hb = appBucketFor(app, hp[i]);
        if (hb && appBucketMatches(hb, item)) return true;
      }
    }
    return false;
  }

  function appBucketMatches(b, item) {
    var k, i, r;
    if (item.kind === "single") {
      if (b.nums[item.fam + ":" + item.v]) return true;
      for (i = 0; i < b.ranges.length; i++) {
        r = b.ranges[i];
        if (r[0] === item.fam && item.v >= r[1] && item.v <= r[2]) return true;
      }
      if (item.daily && b.nums[item.daily.fam + ":" + item.daily.v]) return true;
      return false;
    }
    if (item.kind === "range") {
      for (i = 0; i < b.ranges.length; i++) {
        r = b.ranges[i];
        if (r[0] === item.fam && item.lo >= r[1] && item.hi <= r[2]) return true;
      }
      if (b.nums[item.fam + ":" + item.lo] && b.nums[item.fam + ":" + item.hi]) return true;
      if (item.daily) {
        for (i = 0; i < b.ranges.length; i++) {
          r = b.ranges[i];
          if (r[0] === item.daily.fam && item.daily.lo >= r[1] && item.daily.hi <= r[2]) return true;
        }
      }
      return false;
    }
    if (item.kind === "combo") {
      k = "combo:" + item.fam + ":" + item.c1 + "/" + item.c2;
      if (b.nums[k]) return true;
      return !!(b.nums[item.fam + ":" + item.c1] && b.nums[item.fam + ":" + item.c2]);
    }
    return false;
  }

  /**
   * checkGrounding(answer, sourcesOrPkg, opts) -> {
   *   checked: true,
   *   unsupported: string[],
   *   unsupportedDoses: string[],
   *   unsupportedDrugs: string[],
   *   flagged: [{ text: string }]
   * }
   * opts: { appData: object | null } (omit to use default StewardMD data; pass null for source-only).
   */
  function checkGrounding(answer, sourcesOrPkg, opts) {
    if (!answer || typeof answer !== "string") {
      return { checked: false, unsupported: [], unsupportedDoses: [], unsupportedDrugs: [], flagged: [] };
    }
    var o = opts || {};
    var data = Object.prototype.hasOwnProperty.call(o, "appData")
      ? o.appData
      : (_defaultData || (typeof window !== "undefined" && window.SMD_FREECHECK_DATA) || null);
    var app = buildAppIndex(data);
    var srcIdx = buildSourceIndex(sourcesOrPkg, app.lex);
    var ans = extractFacts(answer, app.lex);

    var unsupported = [];
    var unsupportedDoses = [];
    var unsupportedDrugs = [];
    var seen = {};
    var i, item, d, key;

    for (i = 0; i < ans.items.length; i++) {
      item = ans.items[i];
      if (checkItemInSources(srcIdx, item) || checkItemInApp(app, item)) continue;
      key = item.raw.toLowerCase();
      if (!seen[key]) {
        seen[key] = 1;
        unsupported.push(item.raw);
        unsupportedDoses.push(item.raw);
      }
    }

    for (i = 0; i < ans.drugs.length; i++) {
      d = ans.drugs[i];
      if (isDrugSupported(d.canon, srcIdx.srcDrugs, app.drugs)) continue;
      key = "drug:" + d.canon;
      if (!seen[key]) {
        seen[key] = 1;
        unsupported.push(d.raw);
        unsupportedDrugs.push(d.raw);
      }
    }

    var flagged = [];
    for (i = 0; i < unsupported.length; i++) flagged.push({ text: unsupported[i] });

    return {
      checked: true,
      unsupported: unsupported,
      unsupportedDoses: unsupportedDoses,
      unsupportedDrugs: unsupportedDrugs,
      flagged: flagged
    };
  }

  // Auto-load in Node CJS if sibling data file exists
  try {
    if (typeof module !== "undefined" && module.exports && typeof require === "function") {
      _defaultData = require("./maik-freecheck-data.js");
    }
  } catch (e) {}

  return {
    checkGrounding: checkGrounding,
    extractFacts: extractFacts,
    extractPackageSources: extractPackageSources,
    normalizeDrugName: normalizeDrugName,
    normalizeText: normalizeText,
    setDefaultData: setDefaultData,
    buildAppIndex: buildAppIndex
  };
});
