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
    { id: "sd_dapto_pna", drugs: ["daptomycin"], sites: ["pneumonia"], code: "site_surfactant", reason: "Inactivated by pulmonary surfactant (fails in pneumonia)", source: "CLSI / IDSA" },
    { id: "sd_tige_bsi_uti", drugs: ["tigecycline"], sites: ["bacteraemia", "lower_uti", "pyelonephritis"], code: "site_low_levels", reason: "Low serum and urinary concentrations (avoid in bacteraemia and UTI)", source: "FDA / IDSA" },
    { id: "sd_nitro_systemic", drugs: ["nitrofurantoin"], sites: ["pyelonephritis", "bacteraemia", "pneumonia", "intra_abdominal", "cns", "endocarditis", "ssti"], code: "site_urine_only", reason: "Lower UTI only: no therapeutic renal parenchymal or serum levels", source: "IDSA UTI" },
    { id: "sd_fosfo_systemic", drugs: ["fosfomycin"], sites: ["pyelonephritis", "bacteraemia", "cns", "endocarditis"], code: "site_urine_only", reason: "Oral fosfomycin is lower UTI only (insufficient renal/systemic tissue levels)", source: "IDSA UTI" },
    { id: "sd_moxi_uti", drugs: ["moxifloxacin"], sites: ["lower_uti", "pyelonephritis"], code: "site_low_urine", reason: "Low urinary recovery (avoid in UTI)", source: "Sanford / EUCAST" },
    { id: "sd_csf_pen", drugs: ["cefazolin", "cefuroxime", "clindamycin", "azithromycin", "doxycycline", "tigecycline"], sites: ["cns"], code: "site_csf", reason: "Inadequate CSF penetration for CNS / meningitis", source: "IDSA Meningitis" },
    { id: "sd_csf_ag_mono", drugs: ["gentamicin", "amikacin", "plazomicin"], sites: ["cns"], monoOnly: true, code: "site_csf", reason: "Aminoglycoside monotherapy fails in CNS / meningitis (inadequate CSF levels)", source: "IDSA Meningitis" }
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
      reason: "AmpC switches on during treatment with 3rd-gen cephalosporins",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_entero_intrinsic",
      targets: ["efaecalis", "efaecium", "efaecium_vse", "vre"],
      drugs: ALL_CEPHS.concat(["clindamycin", "cotrimoxazole"]),
      status: "not_expected",
      code: "intrinsic",
      reason: "Enterococci are intrinsically resistant to cephalosporins, clindamycin and TMP-SMX in vivo",
      source: "CLSI M100 Appendix B"
    },
    {
      id: "ci_esbl_merino",
      targets: ["esbl"],
      drugs: ["piptazo"],
      sites: ["bacteraemia"],
      status: "variable",
      code: "merino",
      reason: "MERINO trial: higher mortality with pip-taz than meropenem in ESBL bacteraemia",
      source: "MERINO (Harris et al., JAMA)"
    },
    {
      id: "ci_listeria_ceph",
      targets: ["listeria"],
      drugs: ALL_CEPHS,
      status: "not_expected",
      code: "intrinsic",
      reason: "Listeria has intrinsic resistance to all cephalosporins",
      source: "CLSI M100"
    },
    {
      id: "ci_steno_carb",
      targets: ["steno"],
      drugs: ALL_CARBAPENEMS,
      status: "not_expected",
      code: "intrinsic",
      reason: "Intrinsic L1 metallo-beta-lactamase hydrolyses all carbapenems",
      source: "CLSI M100 Appendix B"
    },
    {
      id: "ci_ag_gpc_cap",
      targets: GPC_TARGETS,
      drugs: ALL_AG,
      capStatus: "variable",
      monoOnly: true,
      code: "synergy_only",
      reason: "Synergy partner only for Gram-positives; never aminoglycoside monotherapy",
      source: "CLSI / IDSA"
    },
    {
      id: "ci_rif_never_alone",
      targets: "*",
      drugs: ["rifampicin"],
      capStatus: "variable",
      monoOnly: true,
      code: "never_alone",
      reason: "Never monotherapy: rapid single-step resistance emerges on rifampicin alone",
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
      reason: "OXA-48 is not inhibited by vaborbactam or relebactam",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_mbl_inhib",
      targets: ["cre_mbl"],
      drugs: ["ceftazidime_avibactam", "meropenem_vaborbactam", "imipenem_relebactam"],
      status: "not_expected",
      code: "mbl",
      reason: "Metallo-beta-lactamase (NDM/VIM/IMP) resists avibactam, vaborbactam and relebactam",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_mbl_aztreo",
      targets: ["cre_mbl"],
      drugs: ["aztreonam"],
      status: "variable",
      code: "mbl",
      reason: "Aztreonam resists MBL, but MBL producers frequently co-carry ESBL or AmpC",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_mbl_aztreo_avi",
      targets: ["cre_mbl"],
      drugs: ["aztreonam_avibactam"],
      status: "expected",
      code: "mbl_active",
      reason: "Aztreonam-avibactam blocks co-carried serine beta-lactamases while resisting MBL",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_mbl_cefiderocol",
      targets: ["cre_mbl"],
      drugs: ["cefiderocol"],
      status: "variable",
      code: "mbl_variable",
      reason: "Cefiderocol retains activity against many MBLs, though NDM MICs can vary",
      source: "IDSA AMR Guidance"
    },
    {
      id: "ci_cre_colistin",
      targets: ["cre_kpc", "cre_oxa48", "cre_mbl"],
      drugs: ["colistin"],
      status: "variable",
      code: "polymyxin_caution",
      reason: "Last-resort polymyxin with variable clinical cure and significant nephrotoxicity",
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
      reason: "Avibactam protects aztreonam from ESBL/AmpC while aztreonam resists NDM/MBL hydrolysis",
      source: "IDSA AMR Guidance"
    },
    {
      id: "syn_amp_cro_efaecalis",
      drugs: ["ampicillin", "ceftriaxone"],
      targets: ["efaecalis"],
      unionStatus: "expected",
      allowDoubleBl: true,
      label: "Synergistic",
      reason: "Dual beta-lactam PBP saturation (PBP4 + PBP2/3) for E. faecalis endocarditis/bacteraemia",
      source: "AHA / ESC Endocarditis"
    },
    {
      id: "syn_amp_gent_efaecalis",
      drugs: ["ampicillin", "gentamicin"],
      targets: ["efaecalis", "listeria"],
      unionStatus: "expected",
      allowDoubleBl: false,
      label: "Synergistic",
      reason: "Cell-wall disruption enhances aminoglycoside entry (confirm HLAR susceptibility)",
      source: "IDSA / AHA"
    }
  ];

  /* ------------------------------------------------------------------ PAIR_HAZARDS (plan §3.5) --- */
  var PAIR_HAZARDS = [
    {
      id: "ph_vanc_piptazo",
      severity: "high_warning",
      type: "nephrotoxicity",
      match: function (a, b) {
        return (a.id === "vancomycin" && b.id === "piptazo") || (b.id === "vancomycin" && a.id === "piptazo");
      },
      text: "Vancomycin + Pip-Taz: kidney injury alarm (increased AKI risk; consider cefepime or meropenem)"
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
      text: "Additive nephrotoxicity warning (avoid combining polymyxin or glycopeptide with aminoglycoside unless essential)"
    },
    {
      id: "ph_double_anaer",
      severity: "hard_exclude",
      type: "redundant_anaerobic",
      match: function (a, b, targets) {
        var hasCdiff = targets && targets.indexOf("cdiff") !== -1;
        return !hasCdiff && a.anaer && b.anaer;
      },
      text: "Redundant double anaerobic coverage (do not combine two anti-anaerobic agents)"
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
      text: "Redundant double beta-lactam regimen (no added spectrum; elevated toxicity/resistance risk)"
    },
    {
      id: "ph_same_class",
      severity: "hard_exclude",
      type: "same_class",
      match: function (a, b) {
        return a.family && b.family && a.family === b.family;
      },
      text: "Two drugs from the same antibiotic class (redundant mechanism)"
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
      text: "Redundant Gram-positive agents (do not combine linezolid, vancomycin or daptomycin)"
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
