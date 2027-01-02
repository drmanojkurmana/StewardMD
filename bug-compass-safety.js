/* StewardMD - BugCompass clinical safety overlay (bug-compass-safety.js).
 * Exposes window.BC_SAFETY. ES5 only, no DOM access, no network calls.
 * Decision support only: every rule id here maps directly to COVERAGE / COLS / SUB_TARGETS. */
(function (root) {
  "use strict";

  /* ------------------------------------------------------------------ META (all 47 COVERAGE rows) ---
   * Keyed by exact COVERAGE[i].agent string from antibiogram.js.
   * { id, short, local, costume, aware (A/W/R fallback), bl, anaer, nephro, family, gen } */
  var META = {
    "Penicillin G / V": { id: "penicillin", short: "Penicillin G/V", local: "penicillin", costume: "penicillin", aware: "A", bl: true, anaer: false, nephro: false, family: "penicillin", gen: null },
    "Ampicillin / Amoxicillin": { id: "ampicillin", short: "Ampicillin", local: "ampicillin", costume: "penicillin", aware: "A", bl: true, anaer: false, nephro: false, family: "aminopenicillin", gen: null },
    "Cloxacillin / Flucloxacillin / Nafcillin / Oxacillin": { id: "cloxacillin", short: "Cloxacillin", local: "oxacillin", costume: "penicillin", aware: "A", bl: true, anaer: false, nephro: false, family: "antistaph_pen", gen: null },
    "Amoxicillin\u2013clavulanate": { id: "amoxiclav", short: "Amox-Clav", local: "amoxiclav", costume: "pen_bli", aware: "A", bl: true, anaer: true, nephro: false, family: "pen_bli", gen: null },
    "Ampicillin\u2013sulbactam": { id: "ampsulbactam", short: "Amp-Sulbactam", local: "ampsulbactam", costume: "pen_bli", aware: "A", bl: true, anaer: true, nephro: false, family: "pen_bli", gen: null },
    "Piperacillin\u2013tazobactam": { id: "piptazo", short: "Pip-Taz", local: "piptazo", costume: "pen_bli", aware: "W", bl: true, anaer: true, nephro: false, family: "pen_bli", gen: null },
    "Cefoperazone\u2013sulbactam": { id: "cefoperazone_sulbactam", short: "Cefop-Sulb", local: "cefoperazone_sulbactam", costume: "pen_bli", aware: "W", bl: true, anaer: false, nephro: false, family: "ceph_bli", gen: 3 },
    "Ceftazidime\u2013avibactam": { id: "ceftazidime_avibactam", short: "Ceftaz-Avi", local: "ceftazidime_avibactam", costume: "engineer", aware: "R", bl: true, anaer: false, nephro: false, family: "ceph_novel_bli", gen: 3 },
    "Ceftolozane\u2013tazobactam": { id: "ceftolozane_tazobactam", short: "Ceftol-Taz", local: "ceftolozane_tazobactam", costume: "engineer", aware: "R", bl: true, anaer: false, nephro: false, family: "ceph_novel_bli", gen: 5 },
    "Meropenem\u2013vaborbactam": { id: "meropenem_vaborbactam", short: "Mero-Vabor", local: "meropenem_vaborbactam", costume: "engineer", aware: "R", bl: true, anaer: true, nephro: false, family: "carb_novel_bli", gen: null },
    "Imipenem\u2013relebactam": { id: "imipenem_relebactam", short: "Imi-Rele", local: "imipenem_relebactam", costume: "engineer", aware: "R", bl: true, anaer: true, nephro: false, family: "carb_novel_bli", gen: null },
    "Aztreonam\u2013avibactam": { id: "aztreonam_avibactam", short: "Aztreo-Avi", local: "aztreonam_avibactam", costume: "engineer", aware: "R", bl: true, anaer: false, nephro: false, family: "mono_novel_bli", gen: null },
    "Cefazolin / Cephalexin": { id: "cefazolin", short: "Cefazolin", local: "cefazolin", costume: "ceph", aware: "A", bl: true, anaer: false, nephro: false, family: "ceph1", gen: 1 },
    "Cefuroxime": { id: "cefuroxime", short: "Cefuroxime", local: "cefuroxime", costume: "ceph", aware: "W", bl: true, anaer: false, nephro: false, family: "ceph2", gen: 2 },
    "Cefoxitin / Cefotetan": { id: "cefoxitin", short: "Cefoxitin", local: "cefoxitin", costume: "ceph", aware: "W", bl: true, anaer: true, nephro: false, family: "ceph2_cephamycin", gen: 2 },
    "Ceftriaxone / Cefotaxime": { id: "ceftriaxone", short: "Ceftriaxone", local: "ceftriaxone", costume: "ceph", aware: "W", bl: true, anaer: false, nephro: false, family: "ceph3", gen: 3 },
    "Cefixime / Cefpodoxime": { id: "cefixime", short: "Cefixime", local: "cefixime", costume: "ceph", aware: "W", bl: true, anaer: false, nephro: false, family: "ceph3_oral", gen: 3 },
    "Ceftazidime": { id: "ceftazidime", short: "Ceftazidime", local: "ceftazidime", costume: "ceph", aware: "W", bl: true, anaer: false, nephro: false, family: "ceph3_pseud", gen: 3 },
    "Cefepime": { id: "cefepime", short: "Cefepime", local: "cefepime", costume: "ceph", aware: "W", bl: true, anaer: false, nephro: false, family: "ceph4", gen: 4 },
    "Ceftaroline": { id: "ceftaroline", short: "Ceftaroline", local: "ceftaroline", costume: "ceph", aware: "R", bl: true, anaer: false, nephro: false, family: "ceph5", gen: 5 },
    "Cefiderocol": { id: "cefiderocol", short: "Cefiderocol", local: "cefiderocol", costume: "engineer", aware: "R", bl: true, anaer: false, nephro: false, family: "ceph_siderophore", gen: 5 },
    "Ertapenem": { id: "ertapenem", short: "Ertapenem", local: "ertapenem", costume: "carbapenem", aware: "W", bl: true, anaer: true, nephro: false, family: "carbapenem", gen: null },
    "Imipenem / Meropenem / Doripenem": { id: "meropenem", short: "Meropenem", local: "meropenem", costume: "carbapenem", aware: "W", bl: true, anaer: true, nephro: false, family: "carbapenem", gen: null },
    "Aztreonam": { id: "aztreonam", short: "Aztreonam", local: "aztreonam", costume: "engineer", aware: "R", bl: true, anaer: false, nephro: false, family: "monobactam", gen: null },
    "Ciprofloxacin": { id: "ciprofloxacin", short: "Ciprofloxacin", local: "ciprofloxacin", costume: "fq", aware: "W", bl: false, anaer: false, nephro: false, family: "fq", gen: null },
    "Levofloxacin": { id: "levofloxacin", short: "Levofloxacin", local: "levofloxacin", costume: "fq", aware: "W", bl: false, anaer: false, nephro: false, family: "fq", gen: null },
    "Moxifloxacin": { id: "moxifloxacin", short: "Moxifloxacin", local: "moxifloxacin", costume: "fq", aware: "W", bl: false, anaer: false, nephro: false, family: "fq", gen: null },
    "Gentamicin / Tobramycin": { id: "gentamicin", short: "Gentamicin", local: "gentamicin", costume: "aminoglycoside", aware: "A", bl: false, anaer: false, nephro: true, family: "aminoglycoside", gen: null },
    "Amikacin": { id: "amikacin", short: "Amikacin", local: "amikacin", costume: "aminoglycoside", aware: "A", bl: false, anaer: false, nephro: true, family: "aminoglycoside", gen: null },
    "Plazomicin": { id: "plazomicin", short: "Plazomicin", local: "plazomicin", costume: "aminoglycoside", aware: "R", bl: false, anaer: false, nephro: true, family: "aminoglycoside", gen: null },
    "Vancomycin": { id: "vancomycin", short: "Vancomycin", local: "vancomycin", costume: "gpc_knight", aware: "W", bl: false, anaer: false, nephro: false, family: "glycopeptide", gen: null },
    "Teicoplanin": { id: "teicoplanin", short: "Teicoplanin", local: "teicoplanin", costume: "gpc_knight", aware: "W", bl: false, anaer: false, nephro: false, family: "glycopeptide", gen: null },
    "Daptomycin": { id: "daptomycin", short: "Daptomycin", local: "daptomycin", costume: "gpc_knight", aware: "R", bl: false, anaer: false, nephro: false, family: "lipopeptide", gen: null },
    "Dalbavancin / Oritavancin": { id: "dalbavancin", short: "Dalbavancin", local: "dalbavancin", costume: "gpc_knight", aware: "R", bl: false, anaer: false, nephro: false, family: "glycopeptide", gen: null },
    "Linezolid / Tedizolid": { id: "linezolid", short: "Linezolid", local: "linezolid", costume: "gpc_knight", aware: "R", bl: false, anaer: false, nephro: false, family: "oxazolidinone", gen: null },
    "Clindamycin": { id: "clindamycin", short: "Clindamycin", local: "clindamycin", costume: "ranger", aware: "A", bl: false, anaer: true, nephro: false, family: "lincosamide", gen: null },
    "Azithromycin / Clarithromycin": { id: "azithromycin", short: "Azithromycin", local: "azithromycin", costume: "scout", aware: "W", bl: false, anaer: false, nephro: false, family: "macrolide", gen: null },
    "Doxycycline / Minocycline": { id: "doxycycline", short: "Doxycycline", local: "doxycycline", costume: "scout", aware: "A", bl: false, anaer: false, nephro: false, family: "tetracycline", gen: null },
    "Tigecycline": { id: "tigecycline", short: "Tigecycline", local: "tigecycline", costume: "scout", aware: "R", bl: false, anaer: true, nephro: false, family: "glycylcycline", gen: null },
    "Colistin / Polymyxin B": { id: "colistin", short: "Colistin", local: "colistin", costume: "polymyxin", aware: "R", bl: false, anaer: false, nephro: true, family: "polymyxin", gen: null },
    "Co-trimoxazole (TMP\u2013SMX)": { id: "cotrimoxazole", short: "TMP-SMX", local: "cotrimoxazole", costume: "tmpsmx", aware: "A", bl: false, anaer: false, nephro: false, family: "folate", gen: null },
    "Nitrofurantoin": { id: "nitrofurantoin", short: "Nitrofurantoin", local: "nitrofurantoin", costume: "urine_guard", aware: "A", bl: false, anaer: false, nephro: false, family: "nitrofuran", gen: null },
    "Fosfomycin": { id: "fosfomycin", short: "Fosfomycin", local: "fosfomycin", costume: "urine_guard", aware: "W", bl: false, anaer: false, nephro: false, family: "phosphonic", gen: null },
    "Metronidazole": { id: "metronidazole", short: "Metronidazole", local: "metronidazole", costume: "ranger", aware: "A", bl: false, anaer: true, nephro: false, family: "nitroimidazole", gen: null },
    "Chloramphenicol": { id: "chloramphenicol", short: "Chloramphenicol", local: "chloramphenicol", costume: "scout", aware: "A", bl: false, anaer: true, nephro: false, family: "amphenicol", gen: null },
    "Rifampicin": { id: "rifampicin", short: "Rifampicin", local: "rifampicin", costume: "ranger", aware: "W", bl: false, anaer: false, nephro: false, family: "rifamycin", gen: null },
    "Fidaxomicin": { id: "fidaxomicin", short: "Fidaxomicin", local: "fidaxomicin", costume: "ranger", aware: "R", bl: false, anaer: false, nephro: false, family: "macrocyclic", gen: null }
  };

  /* Lookup helpers by id or agent */
  var BY_ID = {};
  var AGENT_BY_ID = {};
  Object.keys(META).forEach(function (agent) {
    var m = META[agent];
    BY_ID[m.id] = m;
    AGENT_BY_ID[m.id] = agent;
  });

  /* ------------------------------------------------------------------ SITES (plan §3.2) --- */
  var SITES = [
    { id: "general", label: "General", highRisk: false },
    { id: "pneumonia", label: "Pneumonia", highRisk: false },
    { id: "bacteraemia", label: "Bacteraemia / sepsis", highRisk: true },
    { id: "lower_uti", label: "Lower UTI (cystitis)", highRisk: false },
    { id: "pyelonephritis", label: "Pyelonephritis / complicated UTI", highRisk: false },
    { id: "intra_abdominal", label: "Intra-abdominal", highRisk: false },
    { id: "cns", label: "CNS / meningitis", highRisk: true },
    { id: "endocarditis", label: "Endocarditis", highRisk: true },
    { id: "ssti", label: "Skin / soft tissue", highRisk: false }
  ];

  /* ------------------------------------------------------------------ SITE_DISQUALIFIERS (plan §3.3) --- */
  var SITE_DISQUALIFIERS = [
    { id: "sd_dapto_pna", drugs: ["daptomycin"], sites: ["pneumonia"], code: "site_surfactant", reason: "Lung surfactant (the soapy lining of the lungs) switches it off, so it fails in pneumonia", source: "CLSI / IDSA" },
    { id: "sd_tige_bsi_uti", drugs: ["tigecycline"], sites: ["bacteraemia", "lower_uti", "pyelonephritis"], code: "site_low_levels", reason: "Too little of it reaches the blood and urine, so avoid it for blood and urine infections", source: "FDA / IDSA" },
    { id: "sd_nitro_systemic", drugs: ["nitrofurantoin"], sites: ["pyelonephritis", "bacteraemia", "pneumonia", "intra_abdominal", "cns", "endocarditis", "ssti"], code: "site_urine_only", reason: "Only for bladder infections. It does not reach the kidney or the blood", source: "IDSA UTI" },
    { id: "sd_fosfo_systemic", drugs: ["fosfomycin"], sites: ["pyelonephritis", "bacteraemia", "cns", "endocarditis"], code: "site_urine_only", reason: "Fosfomycin tablets only treat bladder infections. Not enough reaches the kidney or blood", source: "IDSA UTI" },
    { id: "sd_moxi_uti", drugs: ["moxifloxacin"], sites: ["lower_uti", "pyelonephritis"], code: "site_low_urine", reason: "Little of it comes out in the urine, so avoid it for urine infections", source: "Sanford / EUCAST" },
    { id: "sd_csf_pen", drugs: ["cefazolin", "cefuroxime", "clindamycin", "azithromycin", "doxycycline", "tigecycline"], sites: ["cns"], code: "site_csf", reason: "It does not get into the brain fluid (CSF) well enough for meningitis", source: "IDSA Meningitis" },
    { id: "sd_csf_ag_mono", drugs: ["gentamicin", "amikacin", "plazomicin"], sites: ["cns"], monoOnly: true, code: "site_csf", reason: "Aminoglycosides alone fail in meningitis. Too little reaches the brain fluid (CSF)", source: "IDSA Meningitis" }
  ];

  /* ------------------------------------------------------------------ SUB_TARGETS (plan §3.6) --- */
  var SUB_TARGETS = {
    cre_kpc: {
      id: "cre_kpc",
      parent: "cre",
      label: "CRE (KPC)",
      short: "KPC",
      group: "entero",
      overrides: {
        ceftazidime_avibactam: "expected",
        meropenem_vaborbactam: "expected",
        imipenem_relebactam: "expected",
        aztreonam_avibactam: "expected",
        cefiderocol: "expected",
        colistin: "variable"
      }
    },
    cre_oxa48: {
      id: "cre_oxa48",
      parent: "cre",
      label: "CRE (OXA-48)",
      short: "OXA-48",
      group: "entero",
      overrides: {
        ceftazidime_avibactam: "expected",
        meropenem_vaborbactam: "not_expected",
        imipenem_relebactam: "not_expected",
        aztreonam_avibactam: "expected",
        cefiderocol: "expected",
        colistin: "variable"
      }
    },
    cre_mbl: {
      id: "cre_mbl",
      parent: "cre",
      label: "CRE (NDM / MBL)",
      short: "NDM/MBL",
      group: "entero",
      overrides: {
        ceftazidime_avibactam: "not_expected",
        meropenem_vaborbactam: "not_expected",
        imipenem_relebactam: "not_expected",
        aztreonam: "variable",
        aztreonam_avibactam: "expected",
        cefiderocol: "variable",
        colistin: "variable"
      }
    },
    efaecium_vse: {
      id: "efaecium_vse",
      parent: "efaecium",
      label: "E. faecium (VSE)",
      short: "E. faecium VSE",
      group: "gpc",
      overrides: {
        ampicillin: "variable",
        vancomycin: "expected",
        teicoplanin: "expected",
        daptomycin: "expected",
        linezolid: "expected"
      }
    },
    vre: {
      id: "vre",
      parent: "efaecium",
      label: "VRE (E. faecium)",
      short: "VRE",
      group: "gpc",
      overrides: {
        ampicillin: "not_expected",
        vancomycin: "not_expected",
        teicoplanin: "not_expected",
        dalbavancin: "not_expected",
        linezolid: "expected",
        daptomycin: "expected"
      }
    }
  };

  var PARENT_CHILDREN = {
    cre: ["cre_kpc", "cre_oxa48", "cre_mbl"],
    efaecium: ["efaecium_vse", "vre"]
  };

  /* ------------------------------------------------------------------ UNKNOWN_CELLS (plan §3.1) --- */
  var UNKNOWN_CELLS = {
    /* Currently empty: reviewer-flagged cells lacking evidence map to "unknown" */
  };

  /* ------------------------------------------------------------------ CLINICAL_INVALIDATIONS (plan §3.4 + prompt) --- */
  var ALL_CEPHS = [
    "cefazolin", "cefuroxime", "cefoxitin", "ceftriaxone", "cefixime",
    "ceftazidime", "cefepime", "ceftaroline", "cefiderocol",
    "cefoperazone_sulbactam", "ceftazidime_avibactam", "ceftolozane_tazobactam"
  ];
  var THIRD_GEN_CEPHS = ["ceftriaxone", "cefixime", "ceftazidime"];
  var ALL_CARBAPENEMS = ["ertapenem", "meropenem", "meropenem_vaborbactam", "imipenem_relebactam"];
  var ALL_AG = ["gentamicin", "amikacin", "plazomicin"];
  var GPC_TARGETS = ["mrsa", "mssa", "strep", "efaecalis", "efaecium", "efaecium_vse", "vre", "listeria"];

  var CLINICAL_INVALIDATIONS = [
    {
      id: "ci_ampc_3gc",
      targets: ["escappm"],
      drugs: THIRD_GEN_CEPHS,
      status: "not_expected",
      code: "ampc",
      reason: "These bugs switch on an AmpC shield (an enzyme) during treatment, so 3rd-generation cephalosporins stop working",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_entero_intrinsic",
      targets: ["efaecalis", "efaecium", "efaecium_vse", "vre"],
      drugs: ALL_CEPHS.concat(["clindamycin", "cotrimoxazole"]),
      status: "not_expected",
      code: "intrinsic",
      reason: "Enterococci are born resistant to cephalosporins, clindamycin and co-trimoxazole in the body, even if the lab says otherwise",
      source: "CLSI M100 Appendix B"
    },
    {
      id: "ci_esbl_merino",
      targets: ["esbl"],
      drugs: ["piptazo"],
      sites: ["bacteraemia"],
      status: "variable",
      code: "merino",
      reason: "A big trial (MERINO) found more deaths with pip-taz than meropenem for ESBL bloodstream infections",
      source: "MERINO (Harris et al., JAMA)"
    },
    {
      id: "ci_listeria_ceph",
      targets: ["listeria"],
      drugs: ALL_CEPHS,
      status: "not_expected",
      code: "intrinsic",
      reason: "Listeria is born resistant to every cephalosporin",
      source: "CLSI M100"
    },
    {
      id: "ci_steno_carb",
      targets: ["steno"],
      drugs: ALL_CARBAPENEMS,
      status: "not_expected",
      code: "intrinsic",
      reason: "This bug carries its own enzyme (L1 metallo-beta-lactamase) that breaks down every carbapenem",
      source: "CLSI M100 Appendix B"
    },
    {
      id: "ci_ag_gpc_cap",
      targets: GPC_TARGETS,
      drugs: ALL_AG,
      capStatus: "variable",
      monoOnly: true,
      code: "synergy_only",
      reason: "For Gram-positive bugs it only helps alongside another drug. Never use it alone",
      source: "CLSI / IDSA"
    },
    {
      id: "ci_rif_never_alone",
      targets: "*",
      drugs: ["rifampicin"],
      capStatus: "variable",
      monoOnly: true,
      code: "never_alone",
      reason: "Never use it alone: bugs become resistant to rifampicin within days",
      source: "IDSA"
    },
    {
      id: "ci_urine_only_general",
      targets: "*",
      drugs: ["nitrofurantoin", "fosfomycin"],
      sites: ["general"],
      capStatus: "variable",
      code: "site_urine_only",
      reason: "Urine-only drug: reliable only for lower UTI (cystitis). Pick the infection site to see its real role.",
      source: "IDSA UTI"
    },
    {
      id: "ci_oxa48_inhib",
      targets: ["cre_oxa48"],
      drugs: ["meropenem_vaborbactam", "imipenem_relebactam"],
      status: "not_expected",
      code: "oxa48",
      reason: "The OXA-48 enzyme is not blocked by vaborbactam or relebactam",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_mbl_inhib",
      targets: ["cre_mbl"],
      drugs: ["ceftazidime_avibactam", "meropenem_vaborbactam", "imipenem_relebactam"],
      status: "not_expected",
      code: "mbl",
      reason: "The NDM-type enzyme (metallo-beta-lactamase) is not blocked by avibactam, vaborbactam or relebactam",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_mbl_aztreo",
      targets: ["cre_mbl"],
      drugs: ["aztreonam"],
      status: "variable",
      code: "mbl",
      reason: "Aztreonam survives the NDM enzyme, but these bugs often carry extra ESBL or AmpC enzymes too",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_mbl_aztreo_avi",
      targets: ["cre_mbl"],
      drugs: ["aztreonam_avibactam"],
      status: "expected",
      code: "mbl_active",
      reason: "Aztreonam-avibactam survives the NDM enzyme and also blocks the extra enzymes these bugs carry",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_mbl_cefiderocol",
      targets: ["cre_mbl"],
      drugs: ["cefiderocol"],
      status: "variable",
      code: "mbl_variable",
      reason: "Cefiderocol often still works against NDM bugs, but not always",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_cre_colistin",
      targets: ["cre_kpc", "cre_oxa48", "cre_mbl"],
      drugs: ["colistin"],
      status: "variable",
      code: "polymyxin_caution",
      reason: "Last-resort drug: it does not always cure, and it can harm the kidneys",
      source: "IDSA AMR Guidance"
    }
  ];

  /* ------------------------------------------------------------------ SYNERGY_RECORDS (plan §3.5) --- */
  var SYNERGY_RECORDS = [
    {
      id: "syn_cazavi_aztreo_mbl",
      drugs: ["ceftazidime_avibactam", "aztreonam"],
      targets: ["cre_mbl", "cre"],
      unionStatus: "expected",
      allowDoubleBl: true,
      label: "Synergistic",
      reason: "Stronger together: aztreonam survives the NDM enzyme, and avibactam shields it from the bug's other enzymes",
      source: "IDSA AMR Guidance"
    },
    {
      id: "syn_amp_cro_efaecalis",
      drugs: ["ampicillin", "ceftriaxone"],
      targets: ["efaecalis"],
      unionStatus: "expected",
      allowDoubleBl: true,
      label: "Synergistic",
      reason: "Stronger together: the two drugs block different targets in the bug's wall. Used for E. faecalis heart-valve and blood infections",
      source: "AHA / ESC Endocarditis"
    },
    {
      id: "syn_amp_gent_efaecalis",
      drugs: ["ampicillin", "gentamicin"],
      targets: ["efaecalis", "listeria"],
      unionStatus: "expected",
      allowDoubleBl: false,
      label: "Synergistic",
      reason: "Stronger together: ampicillin opens the bug's wall so gentamicin gets in (check the lab says no high-level gentamicin resistance)",
      source: "IDSA / AHA"
    }
  ];

  /* ------------------------------------------------------------------ PAIR_HAZARDS (plan §3.5) --- */

  /* Everyday antibiotics (owner 2026-12-13): army shows regimens made only of these first. */
  var EVERYDAY = {"penicillin": 1, "ampicillin": 1, "cloxacillin": 1, "amoxiclav": 1, "ampsulbactam": 1, "piptazo": 1, "cefoperazone_sulbactam": 1, "cefazolin": 1, "cefuroxime": 1, "ceftriaxone": 1, "cefixime": 1, "ceftazidime": 1, "cefepime": 1, "ertapenem": 1, "meropenem": 1, "ciprofloxacin": 1, "levofloxacin": 1, "moxifloxacin": 1, "gentamicin": 1, "amikacin": 1, "vancomycin": 1, "teicoplanin": 1, "linezolid": 1, "clindamycin": 1, "azithromycin": 1, "doxycycline": 1, "cotrimoxazole": 1, "nitrofurantoin": 1, "fosfomycin": 1, "metronidazole": 1};
  /* What to check in the patient's other medicines, per drug (plain English). */
  var MED_CLASH = {
      "meropenem": "Valproate: carbapenems make valproate levels crash within a day (seizure risk). Use another antibiotic or another seizure drug.",
      "ertapenem": "Valproate: carbapenems make valproate levels crash within a day (seizure risk). Use another antibiotic or another seizure drug.",
      "imipenem_relebactam": "Valproate: carbapenems make valproate levels crash within a day (seizure risk). Ganciclovir: seizures.",
      "meropenem_vaborbactam": "Valproate: carbapenems make valproate levels crash within a day (seizure risk).",
      "linezolid": "SSRIs, SNRIs, MAO inhibitors, tramadol, pethidine: serotonin syndrome risk. Check the blood count weekly if used for more than 2 weeks.",
      "azithromycin": "Other QT drugs (ondansetron, haloperidol, amiodarone, hydroxychloroquine): check the ECG (QTc). Warfarin: INR may rise.",
      "ciprofloxacin": "QT drugs and warfarin (INR rises); theophylline (levels rise). Antacids, iron, calcium and zinc block absorption: give 2 hours apart. Steroids raise tendon-rupture risk.",
      "levofloxacin": "QT drugs and warfarin (INR rises). Antacids, iron, calcium and zinc block absorption: give 2 hours apart. Steroids raise tendon-rupture risk.",
      "moxifloxacin": "QT drugs and warfarin (INR rises). Antacids, iron, calcium and zinc block absorption: give 2 hours apart. Steroids raise tendon-rupture risk.",
      "metronidazole": "Alcohol (flushing and vomiting); warfarin (INR rises sharply); lithium (levels rise).",
      "cotrimoxazole": "Warfarin (INR rises), methotrexate (marrow damage), ACE inhibitors, ARBs or spironolactone (high potassium), phenytoin (levels rise).",
      "rifampicin": "Strong enzyme inducer: lowers warfarin, DOACs, the contraceptive pill, steroids, HIV drugs, tacrolimus and many more. Check every other medicine.",
      "doxycycline": "Antacids, iron, calcium and zinc block absorption (give 2 hours apart). Avoid in pregnancy and under 8 years.",
      "tigecycline": "Warfarin: INR may rise.",
      "ceftriaxone": "Newborns: never with calcium-containing IV fluids (deadly precipitates); avoid in jaundiced newborns.",
      "gentamicin": "Other kidney or ear toxic drugs (furosemide, NSAIDs, IV contrast, vancomycin, colistin): check levels and creatinine.",
      "amikacin": "Other kidney or ear toxic drugs (furosemide, NSAIDs, IV contrast, vancomycin, colistin): check levels and creatinine.",
      "plazomicin": "Other kidney or ear toxic drugs (furosemide, NSAIDs, IV contrast): check levels and creatinine.",
      "vancomycin": "Other kidney-toxic drugs (aminoglycosides, NSAIDs, IV contrast, pip-taz): check levels and creatinine.",
      "teicoplanin": "Other kidney-toxic drugs (aminoglycosides, NSAIDs, IV contrast): check creatinine.",
      "colistin": "Other kidney-toxic drugs; muscle relaxants used in anaesthesia (paralysis lasts longer).",
      "clindamycin": "Muscle relaxants used in anaesthesia (effect may last longer). High C. difficile risk.",
      "chloramphenicol": "Phenytoin, warfarin and sulfonylureas (levels rise). Grey baby syndrome in newborns.",
      "nitrofurantoin": "Do not use if eGFR is below 30 (it stops working and gets more toxic).",
      "daptomycin": "Statins: muscle damage risk (pause the statin, check CK weekly).",
      "piptazo": "Vancomycin (kidney injury). Methotrexate (levels rise)."
  };
  var PAIR_HAZARDS = [
    {
      id: "ph_vanc_piptazo",
      severity: "high_warning",
      type: "nephrotoxicity",
      match: function (a, b) {
        return (a.id === "vancomycin" && b.id === "piptazo") || (b.id === "vancomycin" && a.id === "piptazo");
      },
      text: "Kidney alarm: vancomycin plus pip-taz raises the risk of kidney injury. Cefepime or meropenem is a safer partner"
    },
    {
      id: "ph_nephro_combo",
      severity: "high_warning",
      type: "nephrotoxicity",
      match: function (a, b) {
        var isGlycoOrPoly = function (x) { return x.id === "vancomycin" || x.id === "teicoplanin" || x.id === "colistin"; };
        var isAg = function (x) { return x.family === "aminoglycoside"; };
        return (isGlycoOrPoly(a) && isAg(b)) || (isGlycoOrPoly(b) && isAg(a));
      },
      text: "Kidney alarm: these two together can harm the kidneys. Combine only if there is no other choice"
    },
    {
      id: "ph_double_anaer",
      severity: "hard_exclude",
      type: "redundant_anaerobic",
      match: function (a, b, targets) {
        var hasCdiff = targets && targets.indexOf("cdiff") !== -1;
        return !hasCdiff && a.anaer && b.anaer;
      },
      text: "Do not combine: both drugs already kill anaerobes (bugs that live without air). The second one adds side effects, not kills"
    },
    {
      id: "ph_double_bl",
      severity: "hard_exclude",
      type: "double_beta_lactam",
      match: function (a, b, targets) {
        if (!(a.bl && b.bl)) return false;
        /* Allowed only if a SYNERGY_RECORDS entry matches for at least one active target */
        for (var i = 0; i < SYNERGY_RECORDS.length; i++) {
          var s = SYNERGY_RECORDS[i];
          if (!s.allowDoubleBl) continue;
          var hasPair = (s.drugs[0] === a.id && s.drugs[1] === b.id) || (s.drugs[1] === a.id && s.drugs[0] === b.id);
          if (!hasPair) continue;
          if (targets && targets.length) {
            for (var j = 0; j < targets.length; j++) {
              if (s.targets.indexOf(targets[j]) !== -1) return false;
            }
          }
        }
        return true;
      },
      text: "Do not combine: these are two beta-lactams (the penicillin and cephalosporin family). The second one kills nothing new and adds side effects"
    },
    {
      id: "ph_same_class",
      severity: "hard_exclude",
      type: "same_class",
      match: function (a, b) {
        return a.family && b.family && a.family === b.family;
      },
      text: "Do not combine: both drugs are from the same family and work the same way"
    },
    {
      id: "ph_redundant_gpc",
      severity: "hard_exclude",
      type: "redundant_gpc",
      match: function (a, b) {
        var gpcAntiMrsa = function (x) { return x.id === "vancomycin" || x.id === "teicoplanin" || x.id === "daptomycin" || x.id === "dalbavancin"; };
        if (a.id === "linezolid" && gpcAntiMrsa(b)) return true;
        if (b.id === "linezolid" && gpcAntiMrsa(a)) return true;
        if ((a.id === "daptomycin" && (b.id === "vancomycin" || b.id === "teicoplanin" || b.id === "dalbavancin")) ||
            (b.id === "daptomycin" && (a.id === "vancomycin" || a.id === "teicoplanin" || a.id === "dalbavancin"))) return true;
        return false;
      },
      text: "Do not combine: linezolid, vancomycin and daptomycin all do the same job on Gram-positive bugs"
    }
    ,{
      id: "ph_50s_antag",
      severity: "hard_exclude",
      type: "antagonism",
      match: function (a, b) {
        var f = [a.family, b.family].sort().join("+");
        return f === "lincosamide+macrolide" || f === "amphenicol+macrolide" || f === "amphenicol+lincosamide";
      },
      title: "These two work against each other",
      body: "{drugs} fight for the same spot on the bug's ribosome (50S), so together they kill less, not more. Pick one.",
      text: "Do not combine: they block each other on the bug's ribosome"
    },
    {
      id: "ph_cns_static_bl",
      severity: "hard_exclude",
      type: "antagonism",
      match: function (a, b, targets, site) {
        if (site !== "cns") return false;
        var stat = function (x) { return x.family === "tetracycline" || x.family === "glycylcycline" || x.family === "amphenicol" || x.family === "macrolide" || x.family === "lincosamide"; };
        return (a.bl && stat(b)) || (b.bl && stat(a));
      },
      title: "Not together in meningitis",
      body: "In meningitis {drugs} work against each other: a drug that only stops bug growth blunts the killing power of a beta-lactam. Use the beta-lactam without it.",
      text: "Do not combine in meningitis: a growth-stopping drug blunts the beta-lactam"
    },
    {
      id: "ph_qt",
      severity: "high_warning",
      type: "qt",
      match: function (a, b) {
        var f = [a.family, b.family].sort().join("+");
        return f === "fq+macrolide";
      },
      title: "Heart rhythm alarm",
      body: "{drugs} both lengthen the QT interval (the heart's recharge time) and can trigger a dangerous rhythm. They also both cover atypical bugs, so one is wasted. Pick one, or check the ECG and potassium first.",
      text: "Heart rhythm alarm: both lengthen the QT interval"
    },
    {
      id: "ph_colistin_glyco",
      severity: "high_warning",
      type: "nephrotoxicity",
      match: function (a, b) {
        var g = function (x) { return x.id === "vancomycin" || x.id === "teicoplanin"; };
        return (a.id === "colistin" && g(b)) || (b.id === "colistin" && g(a));
      },
      title: "Kidney alarm",
      body: "{drugs} together can badly harm the kidneys. Check creatinine daily and drug levels, and combine only if there is no other choice.",
      text: "Kidney alarm: colistin with a glycopeptide"
    },
    {
      id: "ph_rif_levels",
      severity: "info",
      type: "interaction",
      match: function (a, b) {
        var low = function (x) { return x.id === "linezolid" || x.id === "doxycycline" || x.id === "tigecycline"; };
        return (a.id === "rifampicin" && low(b)) || (b.id === "rifampicin" && low(a));
      },
      title: "Good to know",
      body: "Rifampicin speeds up how fast the body clears its partner in {drugs}, so the partner's blood level drops. Consider a higher dose or a different partner.",
      text: "Caution: rifampicin lowers its partner's level"
    },
    {
      id: "ph_bl_ag_line",
      severity: "info",
      type: "admin",
      match: function (a, b) {
        return (a.bl && b.family === "aminoglycoside") || (b.bl && a.family === "aminoglycoside");
      },
      title: "Good to know",
      body: "{drugs} can inactivate each other if mixed in the same bag or line. Give them through separate lines or flush between them.",
      text: "Give through separate IV lines"
    }
  ];

  /* ------------------------------------------------------------------ ORG_MAP (plan §4.3 + prompt) --- */
  var ORG_MAP = {
    mrsa: "MRSA",
    mssa: "MSSA",
    efaecalis: "Enterococcus faecalis",
    efaecium: "Enterococcus faecium",
    ecoli: "Escherichia coli",
    kleb: "Klebsiella pneumoniae",
    pseud: "Pseudomonas aeruginosa",
    acineto: "Acinetobacter baumannii",
    strep: null,
    listeria: null,
    pmir: null,
    escappm: null,
    esbl: null,
    cre: null,
    steno: null,
    hflu: null,
    morax: null,
    ngon: null,
    nmen: null,
    bfrag: null,
    oralana: null,
    atyp: null,
    legio: null
  };

  /* ------------------------------------------------------------------ AWaRe lookup (WHO 2023) --- */
  function getAware(drugIdOrAgent) {
    var m = BY_ID[drugIdOrAgent] || META[drugIdOrAgent];
    if (!m) return null;
    try {
      var R = root.ABG_RULES;
      if (R && R.canonDrug && R.DRUGS) {
        var k = R.canonDrug(m.local) || R.canonDrug(m.short) || R.canonDrug(m.id);
        if (k && R.DRUGS[k] && R.DRUGS[k].aware) return R.DRUGS[k].aware;
      }
    } catch (e) {}
    return m.aware || null;
  }

  function awareLabel(code) {
    if (code === "A") return "Access";
    if (code === "W") return "Watch";
    if (code === "R") return "Reserve";
    return "";
  }

  function getMeta(idOrAgent) {
    return BY_ID[idOrAgent] || META[idOrAgent] || null;
  }

  function getAgent(idOrAgent) {
    if (META[idOrAgent]) return idOrAgent;
    return AGENT_BY_ID[idOrAgent] || null;
  }

  function getSite(siteId) {
    for (var i = 0; i < SITES.length; i++) {
      if (SITES[i].id === siteId) return SITES[i];
    }
    return SITES[0];
  }

  var API = {
    META: META,
    BY_ID: BY_ID,
    AGENT_BY_ID: AGENT_BY_ID,
    SITES: SITES,
    SITE_DISQUALIFIERS: SITE_DISQUALIFIERS,
    CLINICAL_INVALIDATIONS: CLINICAL_INVALIDATIONS,
    PAIR_HAZARDS: PAIR_HAZARDS,
    SYNERGY_RECORDS: SYNERGY_RECORDS,
    EVERYDAY: EVERYDAY,
    MED_CLASH: MED_CLASH,
    SUB_TARGETS: SUB_TARGETS,
    PARENT_CHILDREN: PARENT_CHILDREN,
    UNKNOWN_CELLS: UNKNOWN_CELLS,
    ORG_MAP: ORG_MAP,
    getMeta: getMeta,
    getAgent: getAgent,
    getAware: getAware,
    awareLabel: awareLabel,
    getSite: getSite
  };

  root.BC_SAFETY = API;
})(typeof window !== "undefined" ? window : globalThis);
