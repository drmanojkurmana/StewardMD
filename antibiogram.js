/* StewardMD — Antibiogram & Antibiotic-Coverage explorer (standalone full-page module).
   Self-contained overlay; window.ABG.open() / window.ABG.close().
   TWO tabs:
     • Resistance: pick a source (ICMR 2024 national / a local hospital antibiogram) and
       read organism × antibiotic resistance rates as a colour-coded heatmap.
     • Coverage  : an interactive spectrum-of-activity grid (drug class × organism group);
       tap a drug or an organism to see, at a glance, what covers what.

   EDUCATIONAL DECISION SUPPORT ONLY. Coverage is qualitative spectrum of activity.
   Resistance figures are INDICATIVE and MUST be verified against the current ICMR AMRSN
   report and your own local antibiogram before any clinical use. Does not touch clinical
   reasoning, patient storage, secrets or Cloudflare bindings. */
(function () {
  "use strict";

  // Drawn status marks (one stroke weight) in place of the old text glyphs.
  var ABG_SVG = {
    on: '<svg class="abg-mk" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    part: '<svg class="abg-mk" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 2.8a5.2 5.2 0 0 1 0 10.4z" fill="currentColor"/></svg>',
    no: '<svg class="abg-mk" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    chev: '<svg class="abg-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function abIco(n){ return (window.ICONS && ICONS.get) ? ICONS.get(n) : ""; }

  /* ─────────────────────────  COVERAGE DATA  ─────────────────────────
     Organism columns grouped; coverage is the classic spectrum-of-activity
     (ref: github.com/aetherist/antibiogram, educational). */
  // Organism + key resistance-phenotype columns, grouped.
  var GROUPS = [
    { id: "gpc", name: "Gram-positive", cols: [
      { id: "mrsa", label: "MRSA" }, { id: "mssa", label: "MSSA" }, { id: "strep", label: "Streptococci" },
      { id: "efaecalis", label: "E. faecalis" }, { id: "efaecium", label: "E. faecium / VRE" },
      { id: "listeria", label: "Listeria" } ] },
    { id: "entero", name: "Enterobacterales", cols: [
      { id: "ecoli", label: "E. coli" }, { id: "kleb", label: "Klebsiella" }, { id: "pmir", label: "P. mirabilis" },
      { id: "escappm", label: "ESCAPPM (AmpC)" }, { id: "esbl", label: "ESBL" }, { id: "cre", label: "CRE" } ] },
    { id: "nonferm", name: "Non-fermenters", cols: [
      { id: "pseud", label: "P. aeruginosa" }, { id: "acineto", label: "A. baumannii" },
      { id: "steno", label: "S. maltophilia" } ] },
    { id: "fast", name: "Fastidious / GN cocci", cols: [
      { id: "hflu", label: "H. influenzae" }, { id: "morax", label: "Moraxella" },
      { id: "ngon", label: "N. gonorrhoeae" }, { id: "nmen", label: "N. meningitidis" } ] },
    { id: "ana", name: "Anaerobes", cols: [
      { id: "bfrag", label: "B. fragilis" }, { id: "oralana", label: "Oral anaerobes" } ] },
    { id: "aty", name: "Atypicals", cols: [
      { id: "atyp", label: "Mycoplasma / Chlamydia" }, { id: "legio", label: "Legionella" } ] }
  ];
  // Tier-1 Gram-stain bands over the organism groups. Many clinicians don't recognise that
  // Enterobacterales (E. coli, Klebsiella…), non-fermenters and fastidious GN rods are all
  // Gram-negative, so those three families sit under an explicit "Gram-negative" banner.
  // Single-family bands (gpc / ana / aty) span both header rows.
  var BANDS = [
    { id: "gpc", name: "Gram-positive", groups: ["gpc"] },
    { id: "gneg", name: "Gram-negative", groups: ["entero", "nonferm", "fast"] },
    { id: "ana", name: "Anaerobes", groups: ["ana"] },
    { id: "aty", name: "Atypicals", groups: ["aty"] }
  ];
  var COLS = [];
  GROUPS.forEach(function (g) { g.cols.forEach(function (c) { c.group = g.id; COLS.push(c); }); });

  // Drug rows: class + agent + a MAP of organism-column → tier.
  // 2 = reliably active (first-line spectrum) · 1 = variable / inducible / not-first-line / partial.
  // Omitted key = not active (intrinsic or usual acquired resistance). No cell asserts a susceptibility %.
  var COVERAGE = [
    // ── Natural / aminopenicillins ─────────────────────────────────────────
    { cls: "Natural penicillin", agent: "Penicillin G / V",
      cov: { strep:2, nmen:2, oralana:2, listeria:1 }, note: "Also T. pallidum, Actinomyces. Pneumococcal resistance regional." },
    { cls: "Aminopenicillin", agent: "Ampicillin / Amoxicillin",
      cov: { strep:2, efaecalis:2, listeria:2, ecoli:1, pmir:1, hflu:1, nmen:2 }, note: "Enterococcus faecalis drug of choice (± gentamicin synergy). Many E. coli now resistant." },
    { cls: "Anti-staphylococcal penicillin", agent: "Cloxacillin / Flucloxacillin / Nafcillin / Oxacillin",
      cov: { mssa:2, strep:2 }, note: "MSSA drug of choice. No MRSA, no Gram-negatives, no enterococci." },
    // ── β-lactam / β-lactamase-inhibitor ───────────────────────────────────
    { cls: "Aminopenicillin + BLI", agent: "Amoxicillin–clavulanate",
      cov: { mssa:2, strep:2, efaecalis:2, ecoli:1, kleb:2, pmir:2, hflu:2, morax:2, oralana:2, bfrag:2 } },
    { cls: "Aminopenicillin + BLI", agent: "Ampicillin–sulbactam",
      cov: { mssa:2, strep:2, efaecalis:2, ecoli:1, kleb:2, pmir:2, hflu:2, bfrag:2, oralana:2, acineto:1 }, note: "Sulbactam has intrinsic Acinetobacter activity." },
    { cls: "Antipseudomonal penicillin + BLI", agent: "Piperacillin–tazobactam",
      cov: { mssa:2, strep:2, efaecalis:2, ecoli:2, kleb:2, pmir:2, escappm:1, pseud:2, hflu:2, bfrag:2, oralana:2, esbl:1 }, note: "Avoid for ESBL bacteraemia (MERINO). AmpC induction risk." },
    { cls: "Cephalosporin + sulbactam", agent: "Cefoperazone–sulbactam",
      cov: { ecoli:2, kleb:2, pmir:2, escappm:1, pseud:1, acineto:2, bfrag:1, esbl:1 }, note: "Widely used in India for MDR GNB / Acinetobacter: confirm susceptibility." },
    { cls: "Cephalosporin + novel BLI", agent: "Ceftazidime–avibactam",
      cov: { ecoli:2, kleb:2, escappm:2, pseud:2, esbl:2, cre:2 }, note: "CRE: KPC & OXA-48: NOT metallo-β-lactamase (NDM/VIM). Add aztreonam for MBL." },
    { cls: "Cephalosporin + novel BLI", agent: "Ceftolozane–tazobactam",
      cov: { ecoli:2, kleb:2, escappm:1, pseud:2, esbl:2 }, note: "Best-in-class for MDR Pseudomonas. Not reliable for CRE." },
    { cls: "Carbapenem + novel BLI", agent: "Meropenem–vaborbactam",
      cov: { ecoli:2, kleb:2, escappm:2, pseud:1, esbl:2, cre:2 }, note: "CRE: KPC. Not MBL / OXA-48." },
    { cls: "Carbapenem + novel BLI", agent: "Imipenem–relebactam",
      cov: { ecoli:2, kleb:2, escappm:2, pseud:2, esbl:2, cre:2 }, note: "CRE: KPC. Not MBL." },
    { cls: "Monobactam + novel BLI", agent: "Aztreonam–avibactam",
      cov: { ecoli:2, kleb:2, escappm:2, esbl:2, cre:2 }, note: "Covers metallo-β-lactamase (NDM) producers: key MBL-CRE option." },
    // ── Cephalosporins (by generation) ─────────────────────────────────────
    { cls: "1st-gen cephalosporin", agent: "Cefazolin / Cephalexin",
      cov: { mssa:2, strep:2, ecoli:1, kleb:1, pmir:1 }, note: "Surgical prophylaxis, MSSA, simple UTI/SSTI." },
    { cls: "2nd-gen cephalosporin", agent: "Cefuroxime",
      cov: { mssa:1, strep:2, ecoli:1, kleb:1, pmir:1, hflu:2, morax:2 } },
    { cls: "2nd-gen cephamycin", agent: "Cefoxitin / Cefotetan",
      cov: { mssa:1, strep:1, ecoli:1, kleb:1, pmir:1, bfrag:2, oralana:2 }, note: "Anaerobe activity; stable to some ESBL but not a clinical ESBL option." },
    { cls: "3rd-gen cephalosporin", agent: "Ceftriaxone / Cefotaxime",
      cov: { mssa:1, strep:2, ecoli:2, kleb:2, pmir:2, hflu:2, morax:2, ngon:2, nmen:2 }, note: "No Pseudomonas, no AmpC/ESBL, no enterococci/Listeria." },
    { cls: "3rd-gen cephalosporin (oral)", agent: "Cefixime / Cefpodoxime",
      cov: { strep:1, ecoli:1, kleb:1, pmir:1, hflu:2, morax:2, ngon:2 }, note: "Cefixime is weak against S. pneumoniae (cefpodoxime is better); both are good for beta-haemolytic streptococci." },
    { cls: "3rd-gen antipseudomonal", agent: "Ceftazidime",
      cov: { ecoli:1, kleb:1, pmir:1, pseud:2, escappm:1 }, note: "Poor Gram-positive. AmpC-labile: unreliable vs ESCAPPM." },
    { cls: "4th-gen cephalosporin", agent: "Cefepime",
      cov: { mssa:2, strep:2, ecoli:2, kleb:2, pmir:2, escappm:2, pseud:2, hflu:2 }, note: "AmpC-stable (ESCAPPM). ESBL variable: inoculum effect." },
    { cls: "5th-gen (anti-MRSA) cephalosporin", agent: "Ceftaroline",
      cov: { mrsa:2, mssa:2, strep:2, ecoli:1, kleb:1, hflu:2 }, note: "MRSA-active cephalosporin. No Pseudomonas / AmpC / ESBL." },
    { cls: "Siderophore cephalosporin", agent: "Cefiderocol",
      cov: { ecoli:2, kleb:2, escappm:2, pseud:2, acineto:2, steno:2, esbl:2, cre:2 }, note: "Broadest GNB incl. MBL/NDM & carbapenem-resistant non-fermenters. Reserve." },
    // ── Carbapenems ────────────────────────────────────────────────────────
    { cls: "Carbapenem (limited)", agent: "Ertapenem",
      cov: { mssa:2, strep:2, ecoli:2, kleb:2, pmir:2, escappm:2, esbl:2, hflu:2, bfrag:2, oralana:2 }, note: "NO Pseudomonas, Acinetobacter, or enterococci." },
    { cls: "Antipseudomonal carbapenem", agent: "Imipenem / Meropenem / Doripenem",
      cov: { mssa:2, strep:2, efaecalis:1, ecoli:2, kleb:2, pmir:2, escappm:2, esbl:2, pseud:2, acineto:2, hflu:2, bfrag:2, oralana:2 }, note: "Broadest empiric β-lactam. Not CRE, not S. maltophilia, not MRSA/VRE." },
    // ── Monobactam ─────────────────────────────────────────────────────────
    { cls: "Monobactam", agent: "Aztreonam",
      cov: { ecoli:2, kleb:2, pmir:2, pseud:2, escappm:1 }, note: "Gram-negative only. Safe in penicillin anaphylaxis. Stable to MBLs." },
    // ── Fluoroquinolones ───────────────────────────────────────────────────
    { cls: "Fluoroquinolone", agent: "Ciprofloxacin",
      cov: { ecoli:2, kleb:2, pmir:2, escappm:2, pseud:2, acineto:1, hflu:2, morax:2, ngon:1, nmen:2, atyp:2, legio:2 }, note: "Most antipseudomonal FQ. Rising Enterobacterales & gonococcal resistance." },
    { cls: "Respiratory fluoroquinolone", agent: "Levofloxacin",
      cov: { mssa:1, strep:2, ecoli:2, kleb:2, pmir:2, escappm:2, pseud:2, acineto:1, hflu:2, morax:2, steno:2, atyp:2, legio:2 } },
    { cls: "Respiratory fluoroquinolone", agent: "Moxifloxacin",
      cov: { mssa:1, strep:2, ecoli:1, kleb:1, escappm:1, hflu:2, morax:2, bfrag:1, oralana:2, atyp:2, legio:2 }, note: "Adds anaerobe cover; NO Pseudomonas." },
    // ── Aminoglycosides ────────────────────────────────────────────────────
    { cls: "Aminoglycoside", agent: "Gentamicin / Tobramycin",
      cov: { ecoli:2, kleb:2, pmir:2, escappm:2, pseud:2, acineto:1, efaecalis:1 }, note: "Enterococcal/staph SYNERGY only (not monotherapy). Tobramycin best vs Pseudomonas." },
    { cls: "Aminoglycoside", agent: "Amikacin",
      cov: { ecoli:2, kleb:2, pmir:2, escappm:2, pseud:2, acineto:2 }, note: "Most stable to aminoglycoside-modifying enzymes." },
    { cls: "Aminoglycoside (next-gen)", agent: "Plazomicin",
      cov: { ecoli:2, kleb:2, escappm:2, esbl:2, cre:1 }, note: "Retains activity vs many ESBL/AmpC and some CRE." },
    // ── Glyco- / lipo-peptides ─────────────────────────────────────────────
    { cls: "Glycopeptide", agent: "Vancomycin",
      cov: { mrsa:2, mssa:2, strep:2, efaecalis:2, listeria:1 }, note: "Oral (non-absorbed) for C. difficile. VRE resistant. Listeria: active in vitro but not recommended (use ampicillin)." },
    { cls: "Glycopeptide", agent: "Teicoplanin",
      cov: { mrsa:2, mssa:2, strep:2, efaecalis:2 } },
    { cls: "Lipopeptide", agent: "Daptomycin",
      cov: { mrsa:2, mssa:2, strep:2, efaecalis:2, efaecium:2 }, note: "NOT for pneumonia: inactivated by lung surfactant. Covers VRE." },
    { cls: "Lipoglycopeptide (long-acting)", agent: "Dalbavancin / Oritavancin",
      cov: { mrsa:2, mssa:2, strep:2, efaecalis:1 }, note: "Single/weekly dosing for SSTI." },
    // ── Oxazolidinone ──────────────────────────────────────────────────────
    { cls: "Oxazolidinone", agent: "Linezolid / Tedizolid",
      cov: { mrsa:2, mssa:2, strep:2, efaecalis:2, efaecium:2 }, note: "Covers VRE & MRSA; good lung penetration. Bacteriostatic; marrow suppression on prolonged use." },
    // ── Lincosamide / macrolide / tetracyclines ────────────────────────────
    { cls: "Lincosamide", agent: "Clindamycin",
      cov: { mrsa:1, mssa:2, strep:2, oralana:2, bfrag:1 }, note: "CA-MRSA if D-test negative. Rising B. fragilis resistance. Toxin suppression in TSS/nec-fasc." },
    { cls: "Macrolide", agent: "Azithromycin / Clarithromycin",
      cov: { mssa:1, strep:1, hflu:1, morax:2, ngon:1, atyp:2, legio:2 }, note: "Atypical cover. High pneumococcal macrolide resistance in India." },
    { cls: "Tetracycline", agent: "Doxycycline / Minocycline",
      cov: { mrsa:2, mssa:2, strep:1, ecoli:1, hflu:2, morax:2, ngon:1, atyp:2, legio:1, steno:2, acineto:1 }, note: "Minocycline adds Stenotrophomonas & Acinetobacter. Also rickettsia, Brucella, Leptospira." },
    { cls: "Glycylcycline", agent: "Tigecycline",
      cov: { mrsa:2, mssa:2, strep:2, efaecalis:2, efaecium:2, ecoli:2, kleb:2, escappm:1, esbl:2, cre:1, acineto:2, bfrag:2, oralana:2, steno:1 }, note: "Very broad EXCEPT Pseudomonas, Proteus, Morganella and Providencia (intrinsically resistant, so only partial for the ESCAPPM group). Low serum levels: avoid in bloodstream infection." },
    // ── Polymyxins ─────────────────────────────────────────────────────────
    { cls: "Polymyxin", agent: "Colistin / Polymyxin B",
      cov: { ecoli:2, kleb:2, pseud:2, acineto:2, esbl:2, cre:2 }, note: "Last-resort GNB. Intrinsic resistance: Proteus, Serratia, Providencia, Morganella, Burkholderia. No GPC/anaerobes. Nephrotoxic." },
    // ── Folate / urinary / anaerobe / misc ─────────────────────────────────
    { cls: "Folate antagonist", agent: "Co-trimoxazole (TMP–SMX)",
      cov: { mrsa:2, mssa:2, strep:1, ecoli:1, kleb:1, pmir:1, escappm:1, hflu:2, steno:2, listeria:2 }, note: "First-line for Stenotrophomonas, Nocardia, PCP. No Pseudomonas / anaerobes / enterococci." },
    { cls: "Nitrofuran (urinary)", agent: "Nitrofurantoin",
      cov: { ecoli:2, efaecalis:2, kleb:1 }, note: "Uncomplicated cystitis only: no tissue levels. Not Proteus/Pseudomonas/Serratia. Avoid CrCl <30." },
    { cls: "Phosphonic acid", agent: "Fosfomycin",
      cov: { ecoli:2, efaecalis:2, kleb:1, esbl:2, pseud:1 }, note: "PO (trometamol) for MDR cystitis incl. ESBL; IV form broader." },
    { cls: "Nitroimidazole", agent: "Metronidazole",
      cov: { bfrag:2, oralana:2 }, note: "Anaerobes only (+ C. difficile, amoebae, Giardia). No aerobes; no Actinomyces/Propionibacterium." },
    { cls: "Amphenicol", agent: "Chloramphenicol",
      cov: { strep:2, nmen:2, hflu:2, bfrag:2, oralana:2, atyp:1 }, note: "Reserve: marrow toxicity. Broad but rarely used." },
    { cls: "Rifamycin (adjunct)", agent: "Rifampicin",
      cov: { mrsa:1, mssa:1, strep:1 }, note: "NEVER monotherapy (rapid resistance). Biofilm/prosthetic adjunct; meningococcal prophylaxis." },
    { cls: "Macrocyclic (C. difficile)", agent: "Fidaxomicin",
      cov: {}, note: "C. difficile only (narrow-spectrum, gut-selective)." }
  ];

  /* ─────────────────────────  RESISTANCE DATA  ─────────────────────────
     Uses the app's existing, sourced antibiogram (window.ASP_ABG): the same
     ICMR AMRSN 2024 national + GIMSR hospital dataset shown in the references
     panel. Values are % SUSCEPTIBLE (higher = better); some cells are qualitative
     only. No numbers are invented here: this view just reads that data. */
  // The ACTIVE profile's antibiogram (region composite / individual study / hospital / ICMR
  // national), driven by the global HOSPITAL profile selector. Falls back to ICMR national.
  function abgData() {
    try { if (window.HOSPITAL && window.HOSPITAL.getAntibiogram) { var a = window.HOSPITAL.getAntibiogram(); if (a && a.org) return a; } } catch (e) {}
    return (typeof window !== "undefined" && window.ASP_ABG) ? (window.ASP_ABG.national || window.ASP_ABG.hospital || null) : null;
  }

  // Pretty labels for the terse drug keys used in ASP_ABG.
  var DRUG_LABEL = {
    piptazo: "Piperacillin-tazobactam", cefotaxime: "Cefotaxime", ceftazidime: "Ceftazidime",
    ceftriaxone: "Ceftriaxone", cefepime: "Cefepime", cefuroxime: "Cefuroxime", cefoperazone: "Cefoperazone",
    cefixime: "Cefixime", cefazolin: "Cefazolin", ciprofloxacin: "Ciprofloxacin", levofloxacin: "Levofloxacin",
    norfloxacin: "Norfloxacin", imipenem: "Imipenem", meropenem: "Meropenem", ertapenem: "Ertapenem",
    doripenem: "Doripenem", amikacin: "Amikacin", gentamicin: "Gentamicin", colistin: "Colistin",
    nitrofurantoin: "Nitrofurantoin", fosfomycin: "Fosfomycin", minocycline: "Minocycline",
    cotrimoxazole: "Co-trimoxazole", doxycycline: "Doxycycline", cloxacillin: "Cloxacillin",
    clindamycin: "Clindamycin", vancomycin: "Vancomycin", teicoplanin: "Teicoplanin", linezolid: "Linezolid",
    daptomycin: "Daptomycin", amoxicillin: "Amoxicillin", amoxiclav: "Amoxicillin-clavulanate",
    ampicillin: "Ampicillin", azithromycin: "Azithromycin"
  };
  function drugLabel(k) { return DRUG_LABEL[k] || (k.charAt(0).toUpperCase() + k.slice(1)); }

  /* ───────────────────────  ORGANISM MICROBIOLOGY DATA  ───────────────────────
     Clinical microbiology & antimicrobial resistance reference for ID specialists,
     microbiologists and ward clinicians. */
  var ORGANISM_DATA = {
    mrsa: {
      name: "Methicillin-Resistant Staphylococcus aureus (MRSA)",
      group: "Gram-Positive / Staphylococci",
      groupClass: "gpc",
      gram: "Gram-positive cocci in clusters",
      microbiology: "Catalase-positive, coagulase-positive, golden-yellow colonies on blood agar, mannitol-fermenting on MSA. Key virulence factors: protein A, Panton-Valentine leukocidin (PVL; severe necrotizing pneumonia / SSTI), enterotoxins, and toxic shock syndrome toxin-1 (TSST-1).",
      mechanism: "mecA or mecC gene on SCCmec element encodes altered penicillin-binding protein PBP2a, conferring low binding affinity to virtually all standard β-lactams.",
      intrinsic: "All standard penicillins, cephalosporins (1st–4th gen), carbapenems, and monobactams. (Only 5th-gen cephalosporins like ceftaroline bind PBP2a).",
      regimens: [
        { indication: "Bacteraemia / Endocarditis / Sepsis", drug: "Vancomycin (target AUC/MIC 400–600 or trough 15–20 µg/mL) OR Daptomycin (8–10 mg/kg/day)", alt: "Ceftaroline, Teicoplanin" },
        { indication: "MRSA Pneumonia (HAP/VAP)", drug: "Linezolid (600 mg IV/PO q12h) OR Vancomycin", alt: "Daptomycin is INACTIVATED by lung surfactant: never use for pneumonia" },
        { indication: "Mild / Moderate SSTI (Oral)", drug: "Co-trimoxazole (TMP-SMX), Doxycycline, or Clindamycin (if D-test negative)", alt: "Linezolid" }
      ],
      pearls: "Perform D-zone test if erythromycin-resistant and clindamycin-susceptible (screens for inducible MLSB resistance via erm genes). If vancomycin MIC is ≥2 µg/mL, switch to Daptomycin or Ceftaroline due to vancomycin failure risk. In S. aureus bacteraemia, repeat blood cultures every 48–72h until negative and perform echocardiography to rule out infective endocarditis."
    },
    mssa: {
      name: "Methicillin-Susceptible Staphylococcus aureus (MSSA)",
      group: "Gram-Positive / Staphylococci",
      groupClass: "gpc",
      gram: "Gram-positive cocci in clusters",
      microbiology: "Catalase-positive, coagulase-positive. Staphylococcal β-lactamase (penicillinase, blaZ) positive in >90% of isolates, inactivating natural penicillins.",
      mechanism: "blaZ β-lactamase hydrolyzes natural penicillins and aminopenicillins without an inhibitor.",
      intrinsic: "Penicillin G, Penicillin V, Ampicillin, and Amoxicillin (due to blaZ).",
      regimens: [
        { indication: "Severe / Bacteraemia / Endocarditis", drug: "Cloxacillin (2g IV q4h) OR Flucloxacillin / Nafcillin / Oxacillin", alt: "Cefazolin (2g IV q8h; preferred for non-severe penicillin allergy)" },
        { indication: "Oral Step-Down / Mild SSTI", drug: "Cephalexin, Amoxicillin-clavulanate, or Cloxacillin PO", alt: "Clindamycin" }
      ],
      pearls: "Anti-staphylococcal β-lactams (Cloxacillin / Cefazolin) demonstrate significantly lower 30-day mortality and relapse rates compared to Vancomycin for MSSA bacteraemia. De-escalate promptly from empiric MRSA coverage once MSSA is confirmed. Beware cefazolin inoculum effect in high-titer endocarditis with type A blaZ."
    },
    strep: {
      name: "Streptococci (S. pneumoniae, GAS, GBS, Viridans)",
      group: "Gram-Positive / Streptococci",
      groupClass: "gpc",
      gram: "Gram-positive cocci in pairs/chains",
      microbiology: "Catalase-negative. S. pneumoniae: lancet-shaped diplococci, α-hemolytic, optochin-sensitive, bile-soluble. S. pyogenes (GAS): β-hemolytic, PYR-positive, bacitracin-sensitive. S. agalactiae (GBS): CAMP-positive, hippurate-positive. Viridans: α-hemolytic, optochin-resistant.",
      mechanism: "S. pneumoniae resistance mediated by mosaic PBP genes (PBP1a, PBP2b, PBP2x). S. pyogenes remains universally susceptible to Penicillin.",
      intrinsic: "Aminoglycosides (ineffective as monotherapy; requires cell-wall active agent synergy).",
      regimens: [
        { indication: "CAP / Pneumococcal Pneumonia", drug: "Amoxicillin / Penicillin G (susceptible) OR Ceftriaxone", alt: "Levofloxacin / Moxifloxacin" },
        { indication: "Invasive GAS / Strep Toxic Shock", drug: "Penicillin G + Clindamycin (inhibits ribosome to shut down SpeA/B/C exotoxin synthesis)", alt: "Ceftriaxone + Clindamycin" },
        { indication: "Pneumococcal Meningitis", drug: "Ceftriaxone (2g IV q12h) + Vancomycin + Dexamethasone (until MIC confirmed)", alt: "Meropenem" }
      ],
      pearls: "Clindamycin suppresses exotoxin production (SpeA/B/C) and M-protein synthesis in invasive S. pyogenes (Eagle effect). Macrolide resistance in Indian S. pneumoniae isolates exceeds 50%: avoid empiric macrolide monotherapy for pneumococcal pneumonia."
    },
    efaecalis: {
      name: "Enterococcus faecalis",
      group: "Gram-Positive / Enterococci",
      groupClass: "gpc",
      gram: "Gram-positive cocci in pairs/short chains",
      microbiology: "Catalase-negative, bile-esculin positive, grows in 6.5% NaCl, PYR-positive, Lancefield group D antigen.",
      mechanism: "Intrinsic PBP4 with low affinity for β-lactams. Rare plasmid-mediated β-lactamase or vanA/vanB resistance.",
      intrinsic: "All cephalosporins, clindamycin, co-trimoxazole (in vivo), and low-level aminoglycosides.",
      regimens: [
        { indication: "Bacteraemia / Endocarditis", drug: "Ampicillin (2g IV q4h) + Ceftriaxone (2g IV q12h) OR Ampicillin + Gentamicin", alt: "Vancomycin (if penicillin-allergic)" },
        { indication: "UTI / Cystitis", drug: "Amoxicillin PO OR Nitrofurantoin PO", alt: "Fosfomycin" }
      ],
      pearls: "Never use cephalosporins or ertapenem against Enterococcus (intrinsic non-susceptibility). Dual β-lactam therapy (Ampicillin + Ceftriaxone) saturates PBP4 and PBP2/3 to produce synergistic bactericidal killing with equivalent cure to aminoglycosides and zero nephrotoxicity."
    },
    efaecium: {
      name: "Enterococcus faecium / VRE",
      group: "Gram-Positive / Enterococci",
      groupClass: "gpc",
      gram: "Gram-positive cocci in pairs/chains",
      microbiology: "More intrinsically resistant and resilient than E. faecalis. Bile-esculin positive, PYR-positive.",
      mechanism: "vanA (replaces D-Ala-D-Ala with D-Ala-D-Lac; high resistance to Vancomycin & Teicoplanin) or vanB (Vancomycin-resistant, Teicoplanin-sensitive). Over 85% carry altered PBP5 conferring ampicillin resistance.",
      intrinsic: "Cephalosporins, clindamycin, co-trimoxazole, and low-level aminoglycosides.",
      regimens: [
        { indication: "VRE Bacteraemia / Severe Sepsis", drug: "Daptomycin (high-dose 10–12 mg/kg/day) OR Linezolid (600 mg IV/PO q12h)", alt: "Tedizolid, Oritavancin" },
        { indication: "Intra-abdominal / SSTI (Non-bacteraemic)", drug: "Tigecycline (100 mg load, then 50 mg q12h)", alt: "Linezolid" },
        { indication: "VRE Cystitis", drug: "Nitrofurantoin OR Fosfomycin", alt: "Linezolid" }
      ],
      pearls: "Tigecycline has very low serum concentrations and should NOT be used for VRE bloodstream infections or endocarditis. E. faecium is almost always Ampicillin-resistant, unlike E. faecalis. Strict contact precautions are required to prevent hospital transmission."
    },
    listeria: {
      name: "Listeria monocytogenes",
      group: "Gram-Positive / Bacilli",
      groupClass: "gpc",
      gram: "Gram-positive non-sporeforming bacillus",
      microbiology: "Tumbling motility at 25°C, catalase-positive, narrow zone of β-hemolysis, umbrella motility in motility agar, cold enrichment capable.",
      mechanism: "Facultative intracellular pathogen surviving within macrophages via listeriolysin O and ActA.",
      intrinsic: "All cephalosporins (1st–5th gen)! Carbapenems have variable bactericidal activity.",
      regimens: [
        { indication: "Meningitis / Rhombencephalitis / Sepsis", drug: "Ampicillin (2g IV q4h) ± Gentamicin (synergy)", alt: "Co-trimoxazole (TMP-SMX 15 mg/kg/day IV divided q6–8h if penicillin-allergic)" },
        { indication: "Maternal / Neonatal Listeriosis", drug: "Ampicillin (high dose)", alt: "Co-trimoxazole" }
      ],
      pearls: "Cephalosporins (including Ceftriaxone) have ZERO activity against Listeria. Always add Ampicillin to empiric bacterial meningitis regimens in patients aged ≥50, pregnant women, neonates, and immunocompromised hosts."
    },
    ecoli: {
      name: "Escherichia coli",
      group: "Enterobacterales",
      groupClass: "entero",
      gram: "Gram-negative bacillus",
      microbiology: "Lactose fermenter (bright pink colonies on MacConkey agar with bile salt precipitation), indole-positive, oxidase-negative, methyl red-positive (IMViC: ++--).",
      mechanism: "Commonly acquires plasmid-mediated TEM, SHV, or CTX-M (ESBL); AmpC; or NDM/OXA-48 carbapenemases. Fluoroquinolone resistance via gyrA/parC mutations.",
      intrinsic: "None to standard broad-spectrum agents. High acquired resistance in India to ampicillin (>75%) and fluoroquinolones (>60%).",
      regimens: [
        { indication: "Uncomplicated Cystitis", drug: "Nitrofurantoin (100 mg BD × 5d) OR Fosfomycin (3g single dose)", alt: "Pivmecillinam, Amoxicillin-clavulanate" },
        { indication: "Pyelonephritis / Sepsis (Non-ESBL)", drug: "Ceftriaxone (1–2g IV OD) OR Piperacillin-tazobactam", alt: "Amikacin" },
        { indication: "ESBL E. coli Sepsis / Bacteraemia", drug: "Ertapenem (1g IV OD) OR Meropenem (1g IV q8h)", alt: "Amikacin, Fosfomycin" }
      ],
      pearls: "Leading cause of community-acquired UTI and Gram-negative bacteraemia. The MERINO trial demonstrated that Piperacillin-tazobactam is inferior to Meropenem for ESBL E. coli bacteraemia."
    },
    kleb: {
      name: "Klebsiella pneumoniae / oxytoca",
      group: "Enterobacterales",
      groupClass: "entero",
      gram: "Gram-negative bacillus",
      microbiology: "Non-motile, prominent polysaccharide capsule, heavy mucoid lactose-fermenting colonies on MacConkey agar. Indole-negative (K. pneumoniae), indole-positive (K. oxytoca). Hypervirulent strains demonstrate string test ≥5mm.",
      mechanism: "Chromosomal SHV-1 penicillinase. Readily acquires CTX-M ESBLs and carbapenemases (NDM, OXA-48, KPC).",
      intrinsic: "Ampicillin, Amoxicillin, and Carbenicillin (due to chromosomal SHV-1).",
      regimens: [
        { indication: "Susceptible Sepsis / Pneumonia", drug: "Ceftriaxone OR Piperacillin-tazobactam", alt: "Amikacin, Ciprofloxacin" },
        { indication: "ESBL Sepsis", drug: "Meropenem OR Ertapenem", alt: "Amikacin" },
        { indication: "Carbapenem-Resistant (CRE)", drug: "Ceftazidime-avibactam + Aztreonam (if NDM/MBL) OR Cefiderocol", alt: "Colistin, Polymyxin B, Plazomicin" }
      ],
      pearls: "Hypervirulent K. pneumoniae (hvKp; serotypes K1/K2) causes community-acquired invasive liver abscesses, endophthalmitis, and CNS metastatic seeding in non-compromised hosts. Prompt ophthalmology consult is required if bacteremic with visual symptoms."
    },
    pmir: {
      name: "Proteus mirabilis (& indole-positive Proteus)",
      group: "Enterobacterales",
      groupClass: "entero",
      gram: "Gram-negative bacillus",
      microbiology: "Swarming motility on non-inhibitory media (concentric rings on blood agar), strong urease producer (splits urea into ammonia and CO2, raising urinary pH >7.5 and forming magnesium ammonium phosphate struvite stones).",
      mechanism: "P. mirabilis is indole-negative; P. vulgaris is indole-positive and carries chromosomal AmpC.",
      intrinsic: "COLISTIN / POLYMYXIN B, TIGECYCLINE, and NITROFURANTOIN! Inherently non-susceptible.",
      regimens: [
        { indication: "UTI / Pyelonephritis / Sepsis", drug: "Ceftriaxone (1–2g IV OD) OR Ciprofloxacin (if sensitive)", alt: "Piperacillin-tazobactam, Meropenem" },
        { indication: "ESBL / AmpC Proteus", drug: "Carbapenem (Meropenem / Ertapenem)", alt: "Piperacillin-tazobactam (if non-AmpC)" }
      ],
      pearls: "CRITICAL PRESCRIBING PITFALL: Colistin and Tigecycline are INTRINSICALLY INACTIVE against Proteus, Morganella, and Providencia. Using polymyxin or tigecycline for suspected Proteus sepsis leads to rapid fatal breakthrough."
    },
    escappm: {
      name: "ESCAPPM Group (Inducible AmpC β-lactamase)",
      group: "Enterobacterales / AmpC",
      groupClass: "entero",
      gram: "Gram-negative bacilli",
      microbiology: "Enterobacter cloacae, Serratia marcescens, Citrobacter freundii, Aeromonas, Proteus vulgaris, Providencia, Morganella morganii.",
      mechanism: "Carries inducible chromosomal ampC gene. Exposure to 3rd-generation cephalosporins (ceftriaxone, ceftazidime) induces AmpC or selects for stably derepressed AmpC hyperproducers, causing clinical failure despite in-vitro susceptibility.",
      intrinsic: "Aminopenicillins, Amoxicillin-clavulanate, 1st/2nd generation cephalosporins.",
      regimens: [
        { indication: "Severe Sepsis / Bacteraemia", drug: "Cefepime (2g IV q8h extended infusion) OR Meropenem", alt: "Ertapenem" },
        { indication: "Step-Down / UTI", drug: "Fluoroquinolones (Ciprofloxacin / Levofloxacin) OR Co-trimoxazole (if susceptible)", alt: "Amikacin" }
      ],
      pearls: "AVOID 3rd-generation cephalosporins (ceftriaxone, ceftazidime) even if lab AST reports 'SUSCEPTIBLE' for invasive infections (high risk of on-treatment emergence of AmpC derepressed resistance). Cefepime is structurally stable against AmpC hydrolysis."
    },
    esbl: {
      name: "Extended-Spectrum Beta-Lactamases (ESBL)",
      group: "Resistance Phenotype / Enterobacterales",
      groupClass: "entero",
      gram: "Gram-negative bacilli (mainly E. coli, Klebsiella)",
      microbiology: "Plasmid-mediated enzymes (CTX-M, SHV, TEM variants) that hydrolyze penicillins, cephalosporins (1st–4th gen), and aztreonam. Inhibited in vitro by clavulanic acid and avibactam.",
      mechanism: "Enzymatic hydrolysis of oxyimino-β-lactams. Plasmids frequently co-transfer resistance genes for fluoroquinolones, aminoglycosides, and co-trimoxazole.",
      intrinsic: "All penicillins and cephalosporins without effective inhibitor.",
      regimens: [
        { indication: "Severe Sepsis / Bacteraemia", drug: "Meropenem (1g IV q8h) OR Ertapenem (1g IV OD)", alt: "Imipenem" },
        { indication: "Uncomplicated Lower UTI", drug: "Nitrofurantoin OR Fosfomycin OR Amikacin", alt: "Co-trimoxazole (if MIC tested susceptible)" }
      ],
      pearls: "The landmark MERINO trial proved that Piperacillin-tazobactam has higher 30-day mortality than Meropenem in ESBL bacteraemia. Carbapenems remain the gold standard for invasive ESBL infections."
    },
    cre: {
      name: "Carbapenem-Resistant Enterobacterales (CRE)",
      group: "Resistance Phenotype / Enterobacterales",
      groupClass: "entero",
      gram: "Gram-negative bacilli",
      microbiology: "Enterobacterales resistant to at least one carbapenem (meropenem, imipenem, ertapenem) or producing a carbapenemase. Class B Metallo-β-lactamases (NDM-1, VIM, IMP) are highly prevalent in India.",
      mechanism: "Ambler Class A (KPC), Class B (NDM, VIM, IMP; zinc-dependent metallo-β-lactamases), or Class D (OXA-48-like).",
      intrinsic: "Almost all β-lactams and carbapenems.",
      regimens: [
        { indication: "Metallo-β-lactamase (NDM / MBL): Predominant in India", drug: "Ceftazidime-avibactam + Aztreonam (dual agent: avibactam protects aztreonam from ESBL/AmpC while aztreonam bypasses NDM) OR Cefiderocol", alt: "Polymyxin / Colistin + Meropenem combination" },
        { indication: "KPC / OXA-48 Producers", drug: "Ceftazidime-avibactam (2.5g IV q8h extended infusion) OR Meropenem-vaborbactam", alt: "Cefiderocol" },
        { indication: "Complicated UTI (CRE)", drug: "Plazomicin OR Ceftazidime-avibactam", alt: "Fosfomycin, Colistin" }
      ],
      pearls: "Determine the carbapenemase class (Xpert Carba-R or phenotypic tests like mCIM/eCIM). Ceftazidime-avibactam ALONE is INACTIVE against NDM; Aztreonam MUST be combined with it for NDM/VIM MBLs."
    },
    pseud: {
      name: "Pseudomonas aeruginosa",
      group: "Non-Fermenters",
      groupClass: "nonferm",
      gram: "Gram-negative bacillus",
      microbiology: "Strict aerobe, motile (polar flagella), non-lactose fermenter, oxidase-positive, produces pyocyanin (blue-green pigment) and pyoverdine (fluorescent), characteristic grape-like sweet odor.",
      mechanism: "High baseline resistance via low outer-membrane permeability (OprF), inducible AmpC (blaPDC), and constitutive MexAB-OprM efflux pumps. DTR strains acquire metallo-β-lactamases or porin loss (OprD).",
      intrinsic: "Ampicillin, Amoxicillin-clavulanate, Ceftriaxone, Cefotaxime, Ertapenem, Co-trimoxazole, Tetracyclines, Tigecycline.",
      regimens: [
        { indication: "Empiric / Susceptible Sepsis / HAP / VAP", drug: "Piperacillin-tazobactam (4.5g IV q6h extended infusion) OR Cefepime (2g IV q8h) OR Meropenem (1g IV q8h)", alt: "Ceftazidime, Ciprofloxacin" },
        { indication: "Difficult-to-Treat Resistance (DTR-P. aeruginosa)", drug: "Ceftolozane-tazobactam (3g IV q8h): preferred first-line agent for DTR strains", alt: "Ceftazidime-avibactam, Cefiderocol, Imipenem-relebactam" },
        { indication: "Severe Septic Shock / Neutropenic Sepsis", drug: "Combine β-lactam + Tobramycin/Amikacin OR Ciprofloxacin until susceptibilities return", alt: "Colistin (last line)" }
      ],
      pearls: "Ertapenem has ZERO activity against Pseudomonas. Extended infusions (over 3–4 hours) of antipseudomonal β-lactams significantly optimize time above MIC (fT > MIC) and reduce mortality in ICU patients."
    },
    acineto: {
      name: "Acinetobacter baumannii (CRAB)",
      group: "Non-Fermenters",
      groupClass: "nonferm",
      gram: "Gram-negative coccobacillus",
      microbiology: "Pleomorphic, non-motile, strictly aerobic, oxidase-negative, non-lactose fermenting. Survives desiccation and persists on dry hospital surfaces for months.",
      mechanism: "Carbapenem-resistant A. baumannii (CRAB) produces OXA-type carbapenemases (OXA-23, OXA-24, OXA-58), upregulated AdeABC efflux, and modified PBP/porins.",
      intrinsic: "Ampicillin, 1st/2nd gen cephalosporins, aztreonam, ertapenem.",
      regimens: [
        { indication: "Carbapenem-Resistant (CRAB) Sepsis / VAP", drug: "High-dose Ampicillin-sulbactam (sulbactam component 6g–9g/day IV divided q8h: sulbactam has direct bactericidal affinity for PBP1a/PBP3 of Acinetobacter)", alt: "Cefoperazone-sulbactam (3g IV BD)" },
        { indication: "Combination Regimens for Severe CRAB", drug: "Sulbactam backbone + Polymyxin/Colistin OR Minocycline OR Tigecycline", alt: "Cefiderocol" }
      ],
      pearls: "Sulbactam is NOT just a β-lactamase inhibitor for Acinetobacter; it has direct bactericidal activity. Standard ampicillin-sulbactam dosing is insufficient: IDSA 2024 recommends targeting 6g–9g of sulbactam daily in divided doses."
    },
    steno: {
      name: "Stenotrophomonas maltophilia",
      group: "Non-Fermenters",
      groupClass: "nonferm",
      gram: "Gram-negative bacillus",
      microbiology: "Opportunistic Gram-negative non-fermenter, motile, lavendar-green colonies on blood agar with ammonia odor. Predilection for ICU patients with prolonged broad-spectrum carbapenem exposure, mechanical ventilation, or central lines.",
      mechanism: "Produces two chromosomal β-lactamases: L1 (metallo-β-lactamase conferring resistance to ALL carbapenems) and L2 (serine cephalosporinase conferring resistance to cephalosporins/penicillins).",
      intrinsic: "ALL CARBAPENEMS (Meropenem, Imipenem, Ertapenem) and most aminoglycosides.",
      regimens: [
        { indication: "Drug of Choice", drug: "Co-trimoxazole (TMP-SMX 15 mg/kg/day IV divided q6–8h)", alt: "First-line preferred in all international guidelines" },
        { indication: "Alternative / TMP-SMX Intolerance", drug: "Minocycline (200 mg loading, then 100 mg q12h IV/PO) OR Levofloxacin (750 mg OD)", alt: "Cefiderocol, Ceftazidime-avibactam + Aztreonam" }
      ],
      pearls: "CARBAPENEMS ARE COMPLETELY INEFFECTIVE due to chromosomal L1 metallo-β-lactamase. Breakthrough infection while on meropenem strongly suggests Stenotrophomonas or Enterococcus. Discontinue carbapenem and initiate TMP-SMX."
    },
    hflu: {
      name: "Haemophilus influenzae",
      group: "Fastidious / Respiratory",
      groupClass: "fast",
      gram: "Gram-negative pleomorphic coccobacillus",
      microbiology: "Fastidious, requires Factor X (hemin) and Factor V (NAD) for growth (chocolate agar / satellite phenomenon around S. aureus streak on blood agar). Encapsulated type b (Hib) causes invasive meningitis/epiglottitis; non-typeable causes CAP, COPD exacerbations, and otitis.",
      mechanism: "TEM-1 or ROB-1 β-lactamase production in 30–40% of strains. BLNAR strains carry mutated PBP3.",
      intrinsic: "Macrolides have borderline/weak activity in vitro.",
      regimens: [
        { indication: "Severe / Meningitis / Invasive", drug: "Ceftriaxone (2g IV q12h) OR Cefotaxime", alt: "Ampicillin (only if documented β-lactamase negative)" },
        { indication: "CAP / COPD Exacerbation", drug: "Amoxicillin-clavulanate (625 mg–1g PO TDS) OR Cefuroxime", alt: "Azithromycin, Levofloxacin" }
      ],
      pearls: "Hib vaccine has dramatically reduced invasive childhood disease. In adult respiratory disease, non-typeable H. influenzae predominates. β-lactamase testing (nitrocefin disk) provides rapid 5-minute guidance on ampicillin susceptibility."
    },
    morax: {
      name: "Moraxella catarrhalis",
      group: "Fastidious / Respiratory",
      groupClass: "fast",
      gram: "Gram-negative diplococcus",
      microbiology: "Kidney bean-shaped Gram-negative diplococci, 'hockey puck' sign on agar (colonies can be pushed intact across the plate), butyrate esterase-positive, DNase-positive.",
      mechanism: ">95% produce BRO-1 or BRO-2 β-lactamase, conferring complete resistance to ampicillin and amoxicillin.",
      intrinsic: "Unprotected aminopenicillins (Ampicillin, Amoxicillin), Trimethoprim alone.",
      regimens: [
        { indication: "Respiratory Infection / COPD Exacerbation", drug: "Amoxicillin-clavulanate OR 2nd/3rd-gen Cephalosporin (Cefuroxime, Cefixime)", alt: "Azithromycin, Doxycycline, Respiratory Fluoroquinolones" }
      ],
      pearls: "Do not use plain ampicillin or amoxicillin: >95% produce BRO β-lactamases. Excellent response to β-lactamase inhibitor combinations, macrolides, and oral cephalosporins."
    },
    ngon: {
      name: "Neisseria gonorrhoeae",
      group: "Fastidious / Genitourinary",
      groupClass: "fast",
      gram: "Gram-negative intracellular diplococci",
      microbiology: "Gram-negative diplococci with adjacent flat sides (kidney bean), intracellular within polymorphonuclear neutrophils (PMNs) on urethral/cervical smear. Superoxol-positive, glucose-fermenting, maltose-negative.",
      mechanism: "High-level chromosomal penA, mtrR efflux, and gyrA mutations conferring multi-drug resistance worldwide.",
      intrinsic: "High acquired resistance to penicillins, tetracyclines, and fluoroquinolones.",
      regimens: [
        { indication: "Uncomplicated Urogenital / Anorectal / Pharyngeal", drug: "Ceftriaxone (500 mg–1g IM single dose) + Azithromycin 1g PO (or Doxycycline 100 mg BD × 7d if chlamydia not excluded)", alt: "Gentamicin 240 mg IM + Azithromycin 2g PO (if severe cephalosporin allergy)" },
        { indication: "Disseminated Gonococcal Infection (DGI)", drug: "Ceftriaxone 1g IV daily × 7 days", alt: "Cefotaxime" }
      ],
      pearls: "Ciprofloxacin and Penicillin should NOT be used for empiric gonorrhea due to massive worldwide resistance. Always treat for co-infecting Chlamydia trachomatis unless ruled out by NAAT."
    },
    nmen: {
      name: "Neisseria meningitidis",
      group: "Fastidious / CNS",
      groupClass: "fast",
      gram: "Gram-negative diplococci",
      microbiology: "Gram-negative diplococci, encapsulated (polysaccharide serogroups A, B, C, W, Y, X), ferments both glucose and maltose.",
      mechanism: "Rare intermediate penicillin resistance via altered PBP2.",
      intrinsic: "None to standard meningitis agents.",
      regimens: [
        { indication: "Meningitis / Meningococcemia", drug: "Ceftriaxone (2g IV q12h) OR Cefotaxime (2g IV q4h)", alt: "Penicillin G (high-dose if MIC confirmed susceptible)" },
        { indication: "Post-Exposure Chemoprophylaxis", drug: "Rifampicin (600 mg PO BD × 2d) OR Ciprofloxacin (500 mg PO single dose) OR Ceftriaxone (250 mg IM single dose)", alt: "Treat close contacts within 24h" }
      ],
      pearls: "Droplet precautions mandatory until 24 hours of effective antimicrobial therapy. Fulminant meningococcemia with bilateral adrenal hemorrhage (Waterhouse-Friderichsen syndrome) presents with petechial/purpuric rash and rapid septic shock."
    },
    bfrag: {
      name: "Bacteroides fragilis Group",
      group: "Anaerobes",
      groupClass: "ana",
      gram: "Gram-negative obligate anaerobic bacillus",
      microbiology: "Pleomorphic Gram-negative rod, aerotolerant anaerobe, bile-resistant (grows on 20% bile / BBE agar with black colonies), prominent polysaccharide capsule inducing intra-abdominal abscesses.",
      mechanism: "Produces cephalosporinases and metallo-β-lactamase (cfiA in 2–5%). High clindamycin (>35%) and moxifloxacin (>40%) resistance.",
      intrinsic: "Aminoglycosides (require oxygen-dependent uptake), 1st–4th gen cephalosporins without inhibitor.",
      regimens: [
        { indication: "Intra-Abdominal / Pelvic Sepsis", drug: "Metronidazole (500 mg IV/PO q8h) OR Piperacillin-tazobactam OR Meropenem", alt: "Amoxicillin-clavulanate" }
      ],
      pearls: "Metronidazole remains the most reliably active anti-anaerobic agent (<1% resistance worldwide). Clindamycin and fluoroquinolones can no longer be trusted for empiric B. fragilis coverage due to extensive resistance."
    },
    oralana: {
      name: "Oral Anaerobes (Peptostreptococcus, Prevotella, Fusobacterium)",
      group: "Anaerobes / Oral",
      groupClass: "ana",
      gram: "Mixed Gram-positive & Gram-negative anaerobes",
      microbiology: "Fusobacterium necrophorum, F. nucleatum, Prevotella melaninogenica, Peptostreptococcus. Fusobacterium: long, slender spindle-shaped rods with tapered ends. Prevotella: black pigment on blood agar under UV fluorescence.",
      mechanism: "Prevotella frequently produces β-lactamases; Fusobacterium remains largely β-lactam susceptible.",
      intrinsic: "Aminoglycosides (lack of oxidative transport).",
      regimens: [
        { indication: "Aspiration Pneumonia / Lung Abscess", drug: "Ampicillin-sulbactam (1.5–3g IV q6h) OR Amoxicillin-clavulanate", alt: "Clindamycin, Moxifloxacin" },
        { indication: "Lemierre Syndrome (F. necrophorum septic thrombophlebitis)", drug: "Ampicillin-sulbactam OR Ceftriaxone + Metronidazole", alt: "Piperacillin-tazobactam" }
      ],
      pearls: "Lemierre syndrome features internal jugular vein septic thrombophlebitis and septic pulmonary emboli following acute pharyngitis/tonsillitis in young healthy adults. Prolonged IV therapy (3–6 weeks) required."
    },
    atyp: {
      name: "Atypicals (Mycoplasma pneumoniae, Chlamydia pneumoniae / psittaci)",
      group: "Atypicals",
      groupClass: "aty",
      gram: "No Gram stain / Intracellular",
      microbiology: "Mycoplasma pneumoniae: lacks peptidoglycan cell wall entirely, bounded only by a sterol-containing membrane (pleomorphic, completely invisible on Gram stain). Chlamydia: obligate intracellular, elementary bodies (infectious) and reticulate bodies (replicating).",
      mechanism: "Macrolide resistance in M. pneumoniae via 23S rRNA mutations.",
      intrinsic: "ALL β-LACTAMS (penicillins, cephalosporins, carbapenems, monobactams) and GLYCOPEPTIDES (vancomycin) have ZERO activity (no cell wall target)!",
      regimens: [
        { indication: "Atypical CAP / Bronchitis", drug: "Azithromycin (500 mg OD × 3–5d) OR Clarithromycin (500 mg BD)", alt: "Doxycycline (100 mg BD), Levofloxacin / Moxifloxacin" }
      ],
      pearls: "CRITICAL PHARMACOLOGIC PRINCIPLE: Never use penicillins or cephalosporins for Mycoplasma or Chlamydia; they have zero cell-wall target. Cold agglutinins, erythema multiforme, and autoimmune hemolytic anemia are classic Mycoplasma associations."
    },
    legio: {
      name: "Legionella pneumophila",
      group: "Atypicals / Waterborne",
      groupClass: "aty",
      gram: "Poorly-staining Gram-negative bacillus",
      microbiology: "Fastidious, aerobic, requires buffered charcoal yeast extract (BCYE) agar supplemented with L-cysteine and iron. Stains poorly with standard Gram stain; best seen with silver or Dieterle stain.",
      mechanism: "Facultative intracellular parasite of alveolar macrophages, avoiding lysosomal fusion.",
      intrinsic: "Penicillins and cephalosporins have poor intracellular penetration and are clinically ineffective.",
      regimens: [
        { indication: "Legionnaires' Disease (Severe CAP)", drug: "Levofloxacin (750 mg IV/PO OD) OR Azithromycin (500 mg IV/PO OD)", alt: "Moxifloxacin" }
      ],
      pearls: "Classic triad: severe pneumonia + gastrointestinal symptoms (diarrhea) + CNS symptoms (confusion) with hyponatremia and elevated hepatic transaminases. Urinary antigen test detects L. pneumophila serogroup 1 with high specificity within minutes."
    }
  };

  function fallbackOrgData(id) {
    var label = colLabel(id);
    return {
      name: label,
      group: "Organism Reference",
      groupClass: "gpc",
      gram: "Reference Organism",
      microbiology: "Identified organism in antimicrobial spectrum and resistance monitoring.",
      mechanism: "Refer to local clinical microbiology and susceptibility testing (CLSI / EUCAST).",
      intrinsic: "",
      regimens: [
        { indication: "Targeted Therapy", drug: "Direct therapy guided by in-vitro susceptibility / MIC reports.", alt: "" }
      ],
      pearls: "Verify pathogen identification, specimen quality, and clinical correlation before finalizing targeted antimicrobial therapy."
    };
  }

  function getOrgDossierData(id) {
    return ORGANISM_DATA[id] || fallbackOrgData(id);
  }

  function findOrgIdByName(name) {
    if (!name) return null;
    var n = String(name).toLowerCase().trim();
    if (n.indexOf("a. baumannii") !== -1 || n.indexOf("acinetobacter") !== -1 || n.indexOf("crab") !== -1) return "acineto";
    if (n.indexOf("p. aeruginosa") !== -1 || n.indexOf("pseudomonas") !== -1) return "pseud";
    if (n.indexOf("e. coli") !== -1 || n.indexOf("escherichia") !== -1) return "ecoli";
    if (n.indexOf("klebsiella") !== -1 || n.indexOf("k. pneumoniae") !== -1 || n.indexOf("k. oxytoca") !== -1) return "kleb";
    if (n.indexOf("mrsa") !== -1) return "mrsa";
    if (n.indexOf("mssa") !== -1) return "mssa";
    if (n.indexOf("s. aureus") !== -1 || n.indexOf("staphylococcus aureus") !== -1 || n.indexOf("staph aureus") !== -1) return "mssa";   // MRSA has its own name above
    if (n.indexOf("pneumococc") !== -1 || n.indexOf("s. pneumoniae") !== -1 || n.indexOf("streptococc") !== -1 || n.indexOf("pyogenes") !== -1 || n.indexOf("agalactiae") !== -1) return "strep";
    if (n.indexOf("faecium") !== -1 || n.indexOf("vre") !== -1) return "efaecium";
    if (n.indexOf("faecalis") !== -1 || n.indexOf("enterococc") !== -1) return "efaecalis";
    if (n.indexOf("proteus") !== -1 || n.indexOf("p. mirabilis") !== -1) return "pmir";
    if (n.indexOf("stenotrophomonas") !== -1 || n.indexOf("s. maltophilia") !== -1) return "steno";
    if (n.indexOf("salmonella") !== -1 || n.indexOf("shigella") !== -1) return null;   // no dossier of their own: generic notes, not E. coli's
    if (n.indexOf("listeria") !== -1 || n.indexOf("l. monocytogenes") !== -1) return "listeria";
    if (n.indexOf("haemophilus") !== -1 || n.indexOf("h. influenzae") !== -1) return "hflu";
    if (n.indexOf("moraxella") !== -1 || n.indexOf("m. catarrhalis") !== -1) return "morax";
    if (n.indexOf("gonorrh") !== -1 || n.indexOf("n. gonorrhoeae") !== -1) return "ngon";
    if (n.indexOf("meningit") !== -1 || n.indexOf("n. meningitidis") !== -1) return "nmen";
    if (n.indexOf("bacteroides") !== -1 || n.indexOf("b. fragilis") !== -1) return "bfrag";
    if (n.indexOf("mycoplasma") !== -1 || n.indexOf("chlamydia") !== -1) return "atyp";
    if (n.indexOf("legionella") !== -1 || n.indexOf("l. pneumophila") !== -1) return "legio";
    if (n.indexOf("enterobacter") !== -1 || n.indexOf("serratia") !== -1 || n.indexOf("citrobacter") !== -1 || n.indexOf("ampc") !== -1) return "escappm";
    if (n.indexOf("esbl") !== -1) return "esbl";
    if (n.indexOf("cre") !== -1 || n.indexOf("carbapenem-resistant") !== -1) return "cre";
    return null;
  }

  /* ───────────────────────────  STATE / DOM  ─────────────────────────── */
  var root = null, tab = "coverage", lastTab = null, covSel = null, covSelType = null, selCell = null, srcKey = "national", tEl, tTimer;
  var filterQuery = "", filterBand = "all";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ─────────────── DRUG DATABASE REDIRECTION ─────────────── */
  function cleanSingleDrugName(agent) {
    if (!agent) return "";
    var s = String(agent).trim();
    s = s.replace(/\s*\([^)]*\)/g, "").trim(); // remove e.g. (TMP–SMX) or (AmpC)
    if (/^co-trimoxazole/i.test(s)) return "Co-trimoxazole";
    if (/[–-]/.test(s)) {
      s = s.split(/\s*[–-]\s*/)[0].trim();
    }
    if (s.indexOf(" / ") !== -1) {
      s = s.split(" / ")[0].trim();
    }
    return s.trim();
  }

  function redirectDrugDB(drugName) {
    var q = String(drugName || "").trim();
    if (!q) return;
    try {
      if (window.MEDDB) {
        if (typeof window.MEDDB.openComposition === "function") {
          window.MEDDB.openComposition(q);
          return;
        }
        if (typeof window.MEDDB.openList === "function") {
          window.MEDDB.openList(q);
          return;
        }
      }
    } catch (e) {
      console.warn("MEDDB redirect error", e);
    }
    toast("Drug database loading: " + q);
  }

  function openAntibiotic(agentStr) {
    if (!agentStr) return;
    showDrugModal(agentStr);
  }

  function showDrugPicker(title, drugs) {
    if (!root) return;
    var el = root.querySelector("#abgDrugPicker");
    if (!el) return;
    var h = '<div class="abg-picker-card">' +
      '<div class="abg-sheet-grabber"></div>' +
      '<div class="abg-picker-head">' +
        '<div class="abg-picker-title">Choose a drug</div>' +
        '<button class="abg-picker-close" data-act="dismiss-picker" aria-label="Close">' + abIco("close") + '</button>' +
      '</div>' +
      '<div class="abg-picker-sub">This row covers more than one drug in the drug database.</div>' +
      '<div class="abg-picker-list">';
    drugs.forEach(function (d) {
      var clean = cleanSingleDrugName(d);
      h += '<button class="abg-picker-item" data-act="pick-abx" data-target-abx="' + esc(clean || d) + '">' +
        '<span class="abg-picker-icon">' + abIco("pills") + '</span>' +
        '<span class="abg-picker-name">' + esc(d) + '</span>' +
        '<span class="abg-picker-arrow">›</span>' +
      '</button>';
    });
    h += '</div></div>';
    el.innerHTML = h;
    el.classList.add("on");
  }

  function hideDrugPicker() {
    if (!root) return;
    var el = root.querySelector("#abgDrugPicker");
    if (el) {
      el.classList.remove("on");
      setTimeout(function () { if (!el.classList.contains("on")) el.innerHTML = ""; }, 220);
    }
  }

  function spectrumDial(cov) {
    var R = 92, r = 72, c0 = 100, gap = 0.07, a = -Math.PI / 2, per = (Math.PI * 2 - gap * GROUPS.length) / COLS.length, out = "", i = 0;
    function pt(rad, ang) { return (c0 + rad * Math.cos(ang)).toFixed(1) + "," + (c0 + rad * Math.sin(ang)).toFixed(1); }
    GROUPS.forEach(function (g) {
      var a0 = a;
      g.cols.forEach(function (c) {
        var st = cov[c.id] || 0, k = st === 2 ? "on" : st === 1 ? "part" : "no", ro = st === 0 ? R - 10 : R, a1 = a + per - 0.03;
        out += '<path class="' + k + '" style="--i:' + (i++) + '" d="M' + pt(ro, a) + " A" + ro + " " + ro + " 0 0 1 " + pt(ro, a1) + " L" + pt(r, a1) + " A" + r + " " + r + " 0 0 0 " + pt(r, a) + 'Z"/>';
        a += per;
      });
      out += '<path class="rim g-' + g.id + '" d="M' + pt(R + 6, a0) + " A" + (R + 6) + " " + (R + 6) + " 0 0 1 " + pt(R + 6, a - 0.03) + '"/>';
      a += gap;
    });
    return '<svg viewBox="0 0 200 200" aria-hidden="true">' + out + "</svg>";
  }

  /* ─────────────── ANTIBIOTIC COVERAGE & DRUG DB MODAL ─────────────── */
  function showDrugModal(drugIndexOrName) {
    if (!root) return;
    var el = root.querySelector("#abgDrugModal");
    if (!el) return;
    var d = null, di = -1;
    if (typeof drugIndexOrName === "number") {
      di = drugIndexOrName;
      d = COVERAGE[di];
    } else {
      var searchName = String(drugIndexOrName).toLowerCase().trim();
      for (var i = 0; i < COVERAGE.length; i++) {
        if (COVERAGE[i].agent.toLowerCase().indexOf(searchName) !== -1 ||
            searchName.indexOf(COVERAGE[i].agent.toLowerCase()) !== -1) {
          di = i;
          d = COVERAGE[i];
          break;
        }
      }
    }
    if (!d) return;

    var raw = String(d.agent).trim();
    var multiParts = [];
    if (raw.indexOf("/") !== -1) {
      multiParts = raw.split("/").map(function (p) { return p.trim(); }).filter(Boolean);
    }

    // "Penicillin G / V" names two drugs; "V" alone means nothing on a button, so it borrows the stem ("Penicillin V").
    if (multiParts.length > 1) {
      var stem = multiParts[0].indexOf(" ") !== -1 ? multiParts[0].replace(/\s+\S+$/, "") : "";
      multiParts = multiParts.map(function (p) { return (stem && /^[A-Z0-9]{1,2}$/.test(p)) ? stem + " " + p : p; });
    }
    var dbNames = multiParts.length > 1 ? multiParts : [d.agent];
    var cov = d.cov || {}, nRel = 0, nPart = 0;
    COLS.forEach(function (c) { if (cov[c.id] === 2) nRel++; else if (cov[c.id] === 1) nPart++; });

    var h = '<div class="abg-dossier-card abg-ds">' +
      '<div class="abg-sheet-grabber"></div>' +
      '<div class="abg-ds-head">' +
        '<div class="abg-ds-title">' + esc(d.agent) + '</div>' +
        '<div class="abg-ds-sub">' + esc(d.cls) + '</div>' +
        '<button class="abg-dossier-close" data-act="dismiss-drug-modal" aria-label="Close">' + abIco("close") + '</button>' +
      '</div>' +
      '<div class="abg-dossier-body abg-ds-body">';

    // Coverage dial: one segment per organism column, families separated by a gap and marked by their colour on the rim
    h += '<div class="abg-ds-dial" role="img" aria-label="Reliably active against ' + nRel + ' of ' + COLS.length + ' organisms, variable for ' + nPart + '">' +
      spectrumDial(cov) +
      '<div class="abg-ds-ctr"><b>' + nRel + '<small>/' + COLS.length + '</small></b><span>reliably covered</span></div>' +
    '</div>' +
    '<div class="abg-ds-legend" aria-hidden="true"><span><i class="on"></i>Reliable</span><span><i class="part"></i>Variable' + (nPart ? ' (' + nPart + ')' : '') + '</span><span><i class="no"></i>Gap</span></div>';

    if (d.note) h += '<p class="abg-ds-note">' + esc(d.note) + '</p>';

    // Spectrum by family, set as text: covered in weight, variable in amber, gaps struck through. Each name opens its notes.
    h += '<div class="abg-ds-fams"><div class="abg-ds-h">Spectrum <span>Tap an organism for its notes</span></div><dl>';
    GROUPS.forEach(function (g, gi) {
      h += '<div style="--gi:' + gi + '"><dt class="g-' + g.id + '">' + esc(g.name) + '</dt><dd>' +
        g.cols.map(function (c) {
          var st = cov[c.id] || 0, k = st === 2 ? "on" : st === 1 ? "part" : "no";
          var said = st === 2 ? "reliably active" : st === 1 ? "variable activity" : "not active";
          return '<button class="abg-ds-o ' + k + '" data-act="dossier-open-org" data-org-id="' + esc(c.id) + '" aria-label="' + esc(c.label) + ', ' + said + '">' + esc(c.label) + '</button>';
        }).join('<i class="abg-ds-sep" aria-hidden="true">·</i>') + '</dd></div>';
    });
    h += '</dl></div>';

    // Drug database: one row per real drug name
    h += '<div class="abg-ds-db">' + dbNames.map(function (n) {
      var cn = cleanSingleDrugName(n) || n;
      return '<button class="abg-ds-row" data-act="open-abx-direct" data-agent="' + esc(cn) + '">' +
        '<span>Open ' + esc(cn) + ' in the drug database</span>' + ABG_SVG.chev + '</button>';
    }).join("") + '</div>';

    h += '<div class="abg-dossier-actions">' +
      '<button class="abg-dossier-btn-isolate" data-act="isolate-drug-from-modal" data-drug-idx="' + di + '">Show on the grid</button>' +
      ((window.BC_UI && window.BC_UI.on()) ? '<button class="abg-dossier-btn-done" data-act="bc-add-cart" data-agent="' + esc(d.agent) + '">Add to BugCompass cart</button>' : '') +
    '</div>';

    h += '</div></div>';
    el.innerHTML = h;
    el.classList.add("on");
  }

  function hideDrugModal() {
    if (!root) return;
    var el = root.querySelector("#abgDrugModal");
    if (el) {
      el.classList.remove("on");
      setTimeout(function () { if (!el.classList.contains("on")) el.innerHTML = ""; }, 220);
    }
  }

  /* ─────────────── CELL CLICK ACTION MODAL ─────────────── */
  function showCellAction(di, orgId) {
    if (!root) return;
    var el = root.querySelector("#abgCellAction");
    if (!el) return;
    var d = COVERAGE[di];
    if (!d) return;
    var st = (d.cov && d.cov[orgId]) || 0; // 2 = reliable, 1 = variable, 0 = not active
    var statusClass = st === 2 ? "on" : st === 1 ? "part" : "no";
    var statusIcon = st === 2 ? abIco("check") : st === 1 ? "◐" : "✕";
    var statusText = st === 2 ? "Reliably active (first-line spectrum)" :
                     st === 1 ? "Variable or partial activity: check local susceptibility" :
                     "Not active (no activity, or intrinsic resistance)";

    var h = '<div class="abg-cell-action-card">' +
      '<div class="abg-sheet-grabber"></div>' +
      '<div class="abg-cell-action-head">' +
        '<div class="abg-cell-action-title">' + esc(d.agent) + ' and ' + esc(colLabel(orgId)) + '</div>' +
        '<button class="abg-picker-close" data-act="dismiss-cell-action" aria-label="Close">' + abIco("close") + '</button>' +
      '</div>' +
      '<div class="abg-cell-banner ' + statusClass + '">' +
        '<span style="display:inline-flex;align-items:center">' + statusIcon + '</span>' +
        '<span>' + esc(statusText) + '</span>' +
      '</div>' +
      '<div class="abg-cell-actions">' +
        '<button class="abg-cell-btn-dossier" data-act="cell-open-org" data-org-id="' + esc(orgId) + '">' +
          abIco("microbe") + ' ' + esc(colLabel(orgId)) + ': microbiology notes' +
        '</button>' +
        '<button class="abg-cell-btn-drug" data-act="cell-open-drug" data-drug-idx="' + di + '">' +
          abIco("pills") + ' ' + esc(d.agent) + ': coverage and drug database' +
        '</button>' +
      '</div>' +
    '</div>';
    el.innerHTML = h;
    el.classList.add("on");
  }

  function hideCellAction() {
    if (!root) return;
    var el = root.querySelector("#abgCellAction");
    if (el) {
      el.classList.remove("on");
      setTimeout(function () { if (!el.classList.contains("on")) el.innerHTML = ""; }, 220);
    }
  }

  /* ─────────────── ORGANISM MICROBIOLOGY DOSSIER MODAL ─────────────── */
  function showOrgDossier(orgId) {
    if (!root) return;
    var el = root.querySelector("#abgOrgDossier");
    if (!el) return;
    var d = getOrgDossierData(orgId);
    var hits = COVERAGE.filter(function (x) { return x.cov && x.cov[orgId]; }).sort(function (a, b) { return (b.cov[orgId] || 0) - (a.cov[orgId] || 0); });
    var relHits = hits.filter(function (x) { return x.cov[orgId] === 2; });
    var partHits = hits.filter(function (x) { return x.cov[orgId] === 1; });

    var h = '<div class="abg-dossier-card">' +
      '<div class="abg-sheet-grabber"></div>' +
      '<div class="abg-dossier-head g-' + esc(d.groupClass || "gpc") + '">' +
        '<div class="abg-dossier-meta">' +
          '<span class="abg-dossier-badge">' + esc(d.group) + '</span>' +
          '<span class="abg-dossier-gram">' + esc(d.gram) + '</span>' +
        '</div>' +
        '<div class="abg-dossier-title">' + esc(d.name) + '</div>' +
        '<button class="abg-dossier-close" data-act="dismiss-dossier" aria-label="Close">' + abIco("close") + '</button>' +
      '</div>' +
      '<div class="abg-dossier-body">';

    if (d.intrinsic) {
      h += '<div class="abg-dossier-alert">' +
        '<div class="abg-dossier-alert-title">' + abIco("warn") + ' Intrinsic resistance</div>' +
        '<div class="abg-dossier-alert-text">' + esc(d.intrinsic) + '</div>' +
      '</div>';
    }

    h += '<div class="abg-dossier-section">' +
      '<div class="abg-dossier-sec-h">' + abIco("microbe") + ' Microbiology</div>' +
      '<div class="abg-dossier-sec-p">' + esc(d.microbiology) + '</div>' +
    '</div>';

    if (d.mechanism) {
      h += '<div class="abg-dossier-section">' +
        '<div class="abg-dossier-sec-h">' + abIco("flask") + ' Resistance mechanisms</div>' +
        '<div class="abg-dossier-sec-p">' + esc(d.mechanism) + '</div>' +
      '</div>';
    }

    if (d.regimens && d.regimens.length) {
      h += '<div class="abg-dossier-section">' +
        '<div class="abg-dossier-sec-h">' + abIco("pills") + ' Targeted therapy</div>' +
        '<div class="abg-dossier-regimens">';
      d.regimens.forEach(function (r) {
        h += '<div class="abg-dossier-reg-item">' +
          '<div class="abg-dossier-reg-ind">' + esc(r.indication) + '</div>' +
          '<div class="abg-dossier-reg-drug"><b>Preferred:</b> ' + esc(r.drug) + '</div>' +
          (r.alt ? '<div class="abg-dossier-reg-alt"><b>Alternative:</b> ' + esc(r.alt) + '</div>' : '') +
        '</div>';
      });
      h += '</div></div>';
    }

    if (d.pearls) {
      h += '<div class="abg-dossier-section pearls">' +
        '<div class="abg-dossier-sec-h">' + abIco("info") + ' Clinical pearls</div>' +
        '<div class="abg-dossier-sec-p">' + esc(d.pearls) + '</div>' +
      '</div>';
    }

    if (hits.length) {
      h += '<div class="abg-dossier-section">' +
        '<div class="abg-dossier-sec-h">' + abIco("pills") + ' Antibiotics with activity</div>' +
        '<div class="abg-dossier-sec-p" style="margin-bottom:8px">Tap an antibiotic for its coverage.</div>';

      if (relHits.length) {
        h += '<div class="abg-cov-group-lbl"><b>Reliably active</b></div>' +
          '<div class="abg-tags" style="margin-bottom:8px">' +
          relHits.map(function (x) {
            return '<em class="abg-tag-drug rel" data-act="dossier-open-abx" data-agent="' + esc(x.agent) + '" title="Coverage of ' + esc(x.agent) + '">' +
              '✓ ' + esc(x.agent) + '</em>';
          }).join("") + '</div>';
      }

      if (partHits.length) {
        h += '<div class="abg-cov-group-lbl"><b>Variable or second-line</b></div>' +
          '<div class="abg-tags">' +
          partHits.map(function (x) {
            return '<em class="abg-tag-drug part" data-act="dossier-open-abx" data-agent="' + esc(x.agent) + '" title="Coverage of ' + esc(x.agent) + '">' +
              '◐ ' + esc(x.agent) + '</em>';
          }).join("") + '</div>';
      }

      h += '</div>';
    }

    h += '<div class="abg-dossier-actions">' +
      '<button class="abg-dossier-btn-isolate" data-act="isolate-from-dossier" data-org-id="' + esc(orgId) + '">Show on the grid</button>' +
      ((window.BC_UI && window.BC_UI.on()) ? '<button class="abg-dossier-btn-isolate" data-act="bc-add-wanted" data-org-id="' + esc(orgId) + '">Add to Most Wanted</button>' : '') +
      '<button class="abg-dossier-btn-done" data-act="dismiss-dossier">Done</button>' +
    '</div>';

    h += '</div></div>';
    el.innerHTML = h;
    el.classList.add("on");
  }

  function hideOrgDossier() {
    if (!root) return;
    var el = root.querySelector("#abgOrgDossier");
    if (el) {
      el.classList.remove("on");
      setTimeout(function () { if (!el.classList.contains("on")) el.innerHTML = ""; }, 220);
    }
  }

  function showOrgDossierByName(name) {
    var orgId = findOrgIdByName(name);
    if (orgId) {
      showOrgDossier(orgId);
    } else {
      var d = fallbackOrgData(name);
      d.name = name;
      showOrgDossierCustom(d);
    }
  }

  function showOrgDossierCustom(d) {
    if (!root) return;
    var el = root.querySelector("#abgOrgDossier");
    if (!el) return;
    var hits = COVERAGE.filter(function (x) {
      var oid = findOrgIdByName(d.name);
      return oid && x.cov && x.cov[oid];
    });

    var h = '<div class="abg-dossier-card">' +
      '<div class="abg-sheet-grabber"></div>' +
      '<div class="abg-dossier-head g-' + esc(d.groupClass || "gpc") + '">' +
        '<div class="abg-dossier-meta">' +
          '<span class="abg-dossier-badge">' + esc(d.group) + '</span>' +
          '<span class="abg-dossier-gram">' + esc(d.gram) + '</span>' +
        '</div>' +
        '<div class="abg-dossier-title">' + esc(d.name) + '</div>' +
        '<button class="abg-dossier-close" data-act="dismiss-dossier" aria-label="Close">' + abIco("close") + '</button>' +
      '</div>' +
      '<div class="abg-dossier-body">';

    if (d.intrinsic) {
      h += '<div class="abg-dossier-alert">' +
        '<div class="abg-dossier-alert-title">' + abIco("warn") + ' Intrinsic resistance</div>' +
        '<div class="abg-dossier-alert-text">' + esc(d.intrinsic) + '</div>' +
      '</div>';
    }

    h += '<div class="abg-dossier-section">' +
      '<div class="abg-dossier-sec-h">' + abIco("microbe") + ' Microbiology &amp; Clinical Summary</div>' +
      '<div class="abg-dossier-sec-p">' + esc(d.microbiology) + '</div>' +
    '</div>';

    if (d.pearls) {
      h += '<div class="abg-dossier-section pearls">' +
        '<div class="abg-dossier-sec-h">' + abIco("info") + ' Clinical Pearls</div>' +
        '<div class="abg-dossier-sec-p">' + esc(d.pearls) + '</div>' +
      '</div>';
    }

    if (hits.length) {
      h += '<div class="abg-dossier-section">' +
        '<div class="abg-dossier-sec-h">' + abIco("pills") + ' Antibiotics with activity</div>' +
        '<div class="abg-tags">' +
        hits.map(function (x) {
          return '<em class="abg-tag-drug rel" data-act="dossier-open-abx" data-agent="' + esc(x.agent) + '" title="Coverage of this antibiotic">' +
            '✓ ' + esc(x.agent) + '</em>';
        }).join("") +
        '</div></div>';
    }

    h += '<div class="abg-dossier-actions">' +
      '<button class="abg-dossier-btn-done" data-act="dismiss-dossier">Done</button>' +
    '</div>' +
    '</div></div>';
    el.innerHTML = h;
    el.classList.add("on");
  }

  function open(opts) {
    // FASTUP 1.3: the screen reads the antibiogram store; when it is not loaded yet, wait for it behind the loader.
    var st = window.ABG_STORE;
    if (st && st.whenNeeded && !st.loaded() && !(opts && opts.__abgWaited)) { st.whenNeeded(function () { open(Object.assign({}, opts || {}, { __abgWaited: true })); }); return; }
    _rotateDismissed = false;
    if (opts && opts.tab) tab = opts.tab;
    if (opts && opts.scope && window.ABG_V2) window.ABG_V2.state.scope = opts.scope;
    if (opts && opts.rxPatient && window.BC_RX && typeof window.BC_RX.setPatient === "function") {
      window.BC_RX.setPatient(opts.rxPatient, opts.rxSource || "");
    }
    var overHost = !!(opts && (opts.fromHost === "icu" || opts.fromHost === "ward"));
    if (root) {
      if (overHost) root.classList.add("abg-over-host");
      root.classList.add("on"); document.body.style.overflow = "hidden"; enableRotate(); if (opts) render(); return;
    }
    injectCSS();
    // smd-books-keep: page numbers here are source locators ("page 12"), not textbook citations for
    // the app-wide book scrub (emoji-icons.js) to remove.
    // no-druglink (pro): drug-link.js leaves names in this data screen plain (no glow, no bold).
    root = document.createElement("div"); root.className = "abg smd-books-keep" + (pro() ? " abg-pro no-druglink" : "") + (overHost ? " abg-over-host" : ""); root.id = "abgOverlay";
    root.innerHTML = shell();
    document.body.appendChild(root);
    render();
    bind();
    requestAnimationFrame(function () { root.classList.add("on"); });
    document.body.style.overflow = "hidden";
    enableRotate();
  }
  function close() {
    if (root) { root.classList.remove("on"); root.classList.remove("abg-over-host"); document.body.style.overflow = ""; }
    disableRotate();
    try { if (window.BC_RX && typeof window.BC_RX.clearPatientMemory === "function") window.BC_RX.clearPatientMemory(); } catch (e) {}
  }

  /* ─────────────── Rotation: unlock for the wide grid + rotate hint ─────────────── */
  var _isPortrait = function () {
    try { return window.matchMedia("(orientation: portrait)").matches; } catch (e) { return (window.innerHeight || 0) >= (window.innerWidth || 0); }
  };
  function enableRotate() {
    try { if (window.SMD_NATIVE && SMD_NATIVE.unlockRotation) SMD_NATIVE.unlockRotation(); } catch (e) {}
    if (_isPortrait()) showRotateHint();
    window.addEventListener("orientationchange", onOrient);
    window.addEventListener("resize", onOrient);
  }
  function disableRotate() {
    window.removeEventListener("orientationchange", onOrient);
    window.removeEventListener("resize", onOrient);
    hideRotateHint();
    try { if (window.SMD_NATIVE && SMD_NATIVE.lockPortrait) SMD_NATIVE.lockPortrait(); } catch (e) {}
  }
  function onOrient() {
    if (_isPortrait()) { if (root && root.classList.contains("on")) showRotateHint(); }
    else hideRotateHint();   // rotated to landscape — the hint has done its job
    if (root && root.classList.contains("on") && tab === "coverage") syncStickyHeaderOffsets();
  }
  var _rotateTimer = null;
  var _rotateDismissed = false;  // once dismissed (auto or manual), never re-show until next open()
  function showRotateHint() {
    if (_rotateDismissed || !root || root.querySelector("#abgRotate")) return;
    // A phone hint: on an iPad the portrait grid is already wide enough (2026-10-16).
    try { var _sc = window.screen || {}; if (Math.min(_sc.width || 0, _sc.height || 0) >= 700) return; } catch (e) {}
    // Once per device: a hint that returns on every portrait open only covers the screen.
    try { if (localStorage.getItem("smd_abg_rotate_seen") === "1") return; localStorage.setItem("smd_abg_rotate_seen", "1"); } catch (e) {}
    var h = document.createElement("div");
    h.className = "abg-rotate"; h.id = "abgRotate";
    h.innerHTML = '<span class="abg-rotate-ic">' + abIco("refresh") + '</span><span class="abg-rotate-tx">Rotate for a wider view</span>';
    root.appendChild(h);
    requestAnimationFrame(function () { h.classList.add("on"); });
    h.addEventListener("click", function () { hideRotateHint(); });
    if (_rotateTimer) clearTimeout(_rotateTimer);
    _rotateTimer = setTimeout(function () { _rotateTimer = null; hideRotateHint(); }, 4000);
  }
  function hideRotateHint() {
    _rotateDismissed = true;
    if (_rotateTimer) { clearTimeout(_rotateTimer); _rotateTimer = null; }
    var h = root && root.querySelector("#abgRotate");
    if (!h) return;
    h.classList.remove("on");
    setTimeout(function () { if (h && h.parentNode) h.parentNode.removeChild(h); }, 300);
  }

  function shell() {
    return '' +
      '<div class="abg-top">' +
        '<div class="abg-ttl-wrap">' +
          '<div class="abg-ttl">Antibiogram</div>' +
          '<div class="abg-subttl">' + (pro() ? "Expected spectrum of activity, for teaching. Tap a drug, organism or cell." : "Spectrum &amp; Susceptibility Guide") + '</div>' +
        '</div>' +
        '<button class="abg-reset-btn" data-act="reset-all" title="Reset selections and filters" aria-label="Reset selections and filters">' + ((pro() && abIco("refresh")) || "Reset") + '</button>' +
        '<button class="abg-back" data-act="close" aria-label="Close" title="Close">' + ((pro() && abIco("close")) || "‹ Back") + '</button>' +
      '</div>' +
      '<div class="abg-tabs" role="tablist">' +
        '<button class="abg-tab on" data-tab="coverage" role="tab">' + (pro() && v2() ? "Spectrum" : "Antibiotic coverage") + '</button>' +
        ((window.BC_UI && window.BC_UI.on()) ? '<button class="abg-tab" data-tab="compass" role="tab">BugCompass</button>' : '') +
        (v2() ? window.ABG_V2.tabs().map(function (t) { return '<button class="abg-tab" data-tab="' + t[0] + '" role="tab">' + t[1] + '</button>'; }).join("") :
          '<button class="abg-tab" data-tab="resistance" role="tab">Resistance rates</button>') +
      '</div>' +
      '<div class="abg-body" id="abgBody"></div>' +
      '<div class="abg-modal-sheet" id="abgDrugPicker"></div>' +
      '<div class="abg-modal-sheet" id="abgCellAction"></div>' +
      '<div class="abg-modal-sheet" id="abgDrugModal"></div>' +
      '<div class="abg-modal-sheet" id="abgOrgDossier"></div>' +
      '<div id="abgV2Sheet" role="dialog" aria-modal="true"></div>';
  }
  function v2() { return !!(window.ABG_V2 && window.ABG_V2.on() && window.ABG_STORE && window.ABG_RULES); }
  // The 2026-09-27 redesign (flag smd_abg_pro, default on): quiet theme, three tabs, Sources from the action row.
  function pro() { try { return window.SMD_ABG_FLAGS && window.SMD_ABG_FLAGS.pro ? window.SMD_ABG_FLAGS.pro() : localStorage.getItem("smd_abg_pro") !== "0"; } catch (e) { return true; } }
  function v2api() {
    return { root: root, render: render, toast: toast,
      setTab: function (t) { tab = t; render(); },
      openDrug: function (name) { showDrugModal(name); },
      openOrg: function (name) { showOrgDossierByName(name); },
      openOrgId: function (id) { showOrgDossier(id); } };
  }

  /* ───────────────────────────  RENDER  ─────────────────────────── */
  function render() {
    var compassOn = !!(window.BC_UI && window.BC_UI.on());
    if (tab === "compass" && !compassOn) tab = "coverage";
    var shownTab = (tab === "sources" && !root.querySelector('.abg-tab[data-tab="sources"]')) ? "resistance" : tab;
    root.classList.toggle("abg-on-spectrum", tab === "coverage");
    root.classList.toggle("abg-on-compass", tab === "compass");   // iPhone: the page never pans sideways (owner recording 2026-12-13)   // landscape phone: grid only (owner 2026-12-13)
    [].forEach.call(root.querySelectorAll(".abg-tab"), function (b) { var on = b.getAttribute("data-tab") === shownTab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    var body = root.querySelector("#abgBody"), keep = body.scrollTop;
    var prevSc = (tab === "coverage" && lastTab === "coverage") ? body.querySelector(".abg-scroll") : null;
    var keepGridY = prevSc ? prevSc.scrollTop : 0, keepGridX = prevSc ? prevSc.scrollLeft : 0;
    if (tab === "compass" && compassOn) body.innerHTML = window.BC_UI.render(v2api());
    else if (tab !== "coverage" && v2()) body.innerHTML = window.ABG_V2.render(tab, function () { if (root && tab !== "coverage" && tab !== "compass") render(); });
    else body.innerHTML = tab === "coverage" ? coverageView() : resistanceView();
    body.scrollTop = (tab === lastTab) ? keep : 0; lastTab = tab;
    if (tab === "coverage") wireGridScroll(keepGridY, keepGridX);
    if (tab === "compass" && compassOn && window.BC_UI.mounted) window.BC_UI.mounted(body, v2api());
  }

  /* Coverage grid + interactive summary + search & category filters */
  function coverageView() {
    var h = '<div class="abg-filter-bar">' +
      '<div class="abg-search-box">' +
        '<span class="abg-search-icon">' + abIco("search") + '</span>' +
        '<input type="search" class="abg-search-input" id="abgSearch" placeholder="Find an antibiotic or organism" value="' + esc(filterQuery) + '" autocomplete="off" autocorrect="off" spellcheck="false" />' +
        (filterQuery ? '<button class="abg-search-clear" data-act="clear-search" aria-label="Clear">' + abIco("close") + '</button>' : '') +
      '</div>' +
      '<div class="abg-filter-pills">' +
        '<button class="abg-filter-pill' + (filterBand === "all" ? " active" : "") + '" data-act="set-band" data-band="all">All</button>' +
        '<button class="abg-filter-pill' + (filterBand === "gpc" ? " active" : "") + '" data-act="set-band" data-band="gpc"><span class="abg-dot gpc"></span>Gram-positive</button>' +
        '<button class="abg-filter-pill' + (filterBand === "gneg" ? " active" : "") + '" data-act="set-band" data-band="gneg"><span class="abg-dot entero"></span>Gram-negative</button>' +
        '<button class="abg-filter-pill' + (filterBand === "nonferm" ? " active" : "") + '" data-act="set-band" data-band="nonferm"><span class="abg-dot nonferm"></span>Non-fermenters</button>' +
        '<button class="abg-filter-pill' + (filterBand === "ana" ? " active" : "") + '" data-act="set-band" data-band="ana"><span class="abg-dot ana"></span>Anaerobes</button>' +
        '<button class="abg-filter-pill' + (filterBand === "aty" ? " active" : "") + '" data-act="set-band" data-band="aty"><span class="abg-dot aty"></span>Atypicals</button>' +
      '</div>' +
    '</div>';

    h += '<div class="abg-note">Expected spectrum of activity, for teaching. Tap an antibiotic, organism or cell for details.</div>';
    h += '<div class="abg-sum" id="abgSum">' + coverageSummary() + '</div>';
    h += '<div id="abgGridContainer">' + gridTableHtml() + '</div>';
    return h;
  }

  function updateGridOnly() {
    if (!root) return;
    var container = root.querySelector("#abgGridContainer");
    var prevSc = container && container.querySelector(".abg-scroll");
    var keepY = prevSc ? prevSc.scrollTop : 0, keepX = prevSc ? prevSc.scrollLeft : 0;
    if (container) {
      container.innerHTML = gridTableHtml();
      wireGridScroll(keepY, keepX);
    }
    var sum = root.querySelector("#abgSum");
    if (sum) sum.innerHTML = coverageSummary();
    var searchBox = root.querySelector(".abg-search-box");
    if (searchBox) {
      var clearBtn = searchBox.querySelector(".abg-search-clear");
      if (filterQuery && !clearBtn) {
        var b = document.createElement("button");
        b.className = "abg-search-clear";
        b.setAttribute("data-act", "clear-search");
        b.setAttribute("aria-label", "Clear");
        b.innerHTML = abIco("close");
        searchBox.appendChild(b);
      } else if (!filterQuery && clearBtn) {
        clearBtn.remove();
      }
    }
  }

  function gridTableHtml() {
    var q = filterQuery.toLowerCase().trim();
    // 1. Columns according to filterBand
    var viewCols = COLS;
    if (filterBand === "gpc") viewCols = COLS.filter(function (c) { return c.group === "gpc"; });
    else if (filterBand === "gneg") viewCols = COLS.filter(function (c) { return c.group === "entero" || c.group === "nonferm" || c.group === "fast"; });
    else if (filterBand === "nonferm") viewCols = COLS.filter(function (c) { return c.group === "nonferm"; });
    else if (filterBand === "ana") viewCols = COLS.filter(function (c) { return c.group === "ana"; });
    else if (filterBand === "aty") viewCols = COLS.filter(function (c) { return c.group === "aty"; });

    // 2. Filter drugs if filterQuery is set
    var viewDrugs = [];
    COVERAGE.forEach(function (d, i) {
      if (!q) { viewDrugs.push({ d: d, i: i }); return; }
      var matchDrug = d.agent.toLowerCase().indexOf(q) !== -1 || d.cls.toLowerCase().indexOf(q) !== -1 || (d.note && d.note.toLowerCase().indexOf(q) !== -1);
      var matchOrg = Object.keys(d.cov || {}).some(function (oid) {
        return colLabel(oid).toLowerCase().indexOf(q) !== -1;
      });
      if (matchDrug || matchOrg) viewDrugs.push({ d: d, i: i });
    });

    if (!viewDrugs.length) {
      return '<div class="abg-empty-filter">' +
        '<div class="abg-empty-ic">' + abIco("search") + '</div>' +
        '<b>No matching antibiotics or organisms</b>' +
        '<p>No results found for &ldquo;' + esc(filterQuery) + '&rdquo;.</p>' +
        '<button class="abg-reset-filter-btn" data-act="clear-search">Clear the search</button>' +
      '</div>';
    }

    var h = '<div class="abg-scroll" tabindex="0" role="region" aria-label="Antibiotic spectrum grid"><table class="abg-grid"><thead>';
    if (filterBand === "all") {
      var solo = {}; BANDS.forEach(function (b) { if (b.groups.length === 1) solo[b.groups[0]] = 1; });
      var span = {}; GROUPS.forEach(function (g) { span[g.id] = g.cols.length; });
      h += '<tr class="abg-band"><th class="abg-rowh abg-corner" rowspan="3">Antibiotic</th>';
      BANDS.forEach(function (b) {
        var cs = 0; b.groups.forEach(function (gid) { cs += span[gid] || 0; });
        var rs = b.groups.length === 1 ? ' rowspan="2"' : '';
        h += '<th class="abg-gh abg-band-h g-' + b.id + '"' + rs + ' colspan="' + cs + '">' + esc(b.name) + '</th>';
      });
      h += '</tr><tr class="abg-grp">';
      GROUPS.forEach(function (g) { if (!solo[g.id]) h += '<th class="abg-gh g-' + g.id + '" colspan="' + g.cols.length + '">' + esc(g.name) + '</th>'; });
      h += '</tr>';
    } else {
      h += '<tr class="abg-band"><th class="abg-rowh abg-corner" rowspan="2">Antibiotic</th>' +
        '<th class="abg-gh abg-band-h g-' + filterBand + '" colspan="' + viewCols.length + '">' +
          esc(filterBand === "gpc" ? "Gram-positive organisms" :
              filterBand === "gneg" ? "Gram-negative organisms" :
              filterBand === "nonferm" ? "Non-fermenters" :
              filterBand === "ana" ? "Anaerobes" :
              filterBand === "aty" ? "Atypical organisms" : "Selected organisms") +
        '</th></tr>';
    }

    h += '<tr class="abg-orgh">';
    viewCols.forEach(function (c) {
      var isColSel = (covSelType === "org" && covSel === c.id);
      var isColCross = (selCell && selCell.org === c.id && !isColSel);
      var cls = (isColSel ? " sel" : "") + (isColCross ? " cross" : "");
      h += '<th class="abg-ch g-' + c.group + cls + '" data-org="' + c.id + '" scope="col" aria-selected="' + (isColSel ? "true" : "false") + '" title="Tap to highlight; tap again for details">' +
        '<button type="button" class="abg-ch-btn" data-org-id="' + esc(c.id) + '" aria-pressed="' + (isColSel ? "true" : "false") + '" title="Tap to highlight; tap again for details">' +
          esc(c.label) +
        '</button>' +
      '</th>';
    });
    h += '</tr></thead><tbody>';

    var lastCls = null;
    viewDrugs.forEach(function (item) {
      var d = item.d, i = item.i;
      var rowOn = (covSelType === "drug" && covSel === i && !selCell);
      var rowCross = (selCell && selCell.drug === i);
      var rowCls = (rowOn ? " sel" : "") + (rowCross ? " cross" : "");
      var newCls = d.cls !== lastCls; lastCls = d.cls;
      h += '<tr class="abg-drow' + rowCls + '" data-drug="' + i + '">';
      h += '<td class="abg-rowh" role="rowheader" aria-selected="' + (rowOn ? "true" : "false") + '">' +
        (newCls ? '<span class="abg-cls">' + esc(d.cls) + '</span>' : '') +
        '<div class="abg-agent-wrap">' +
          '<button type="button" class="abg-agent-btn" data-agent="' + esc(d.agent) + '" aria-pressed="' + (rowOn ? "true" : "false") + '" title="Tap to highlight; tap again for details">' +
            esc(d.agent) +
          '</button>' +
        '</div>' +
      '</td>';
      viewCols.forEach(function (c) {
        var st = (d.cov && d.cov[c.id]) || 0;
        var hl = "";
        if (covSelType === "org" && covSel === c.id) hl += " col";
        if (rowOn) hl += " row";
        if (selCell && selCell.org === c.id && !(covSelType === "org" && covSel === c.id)) hl += " cross-col";
        if (selCell && selCell.drug === i && selCell.org === c.id) hl += " hit";
        var cls = st === 2 ? "on" : st === 1 ? "part" : "no";
        var sym = ABG_SVG[cls];
        h += '<td class="abg-cell ' + cls + hl + '" data-org-id="' + esc(c.id) + '"><i class="abg-cell-sym">' + sym + '</i></td>';
      });
      h += '</tr>';
    });

    h += '</tbody></table></div>';
    h += '<div class="abg-legend"><span><i class="sw on"></i>Reliably active</span><span><i class="sw part"></i>Variable or not first-line</span><span><i class="sw no"></i>Not active</span><span class="abg-src">Reference spectrum (IDSA; CLSI M100, 2024). Check it against your local antibiogram.</span></div>';
    return h;
  }

  function syncStickyHeaderOffsets() {
    if (!root) return;
    var sc = root.querySelector(".abg-scroll");
    if (!sc) return;
    var hd = sc.querySelector("thead");
    var bandCell = hd && (hd.querySelector("tr.abg-band th.abg-band-h:not([rowspan])") || hd.querySelector("tr.abg-band th.abg-band-h"));
    var grpCell = hd && hd.querySelector("tr.abg-grp th");
    var orghCell = hd && hd.querySelector("tr.abg-orgh th");
    if (!hd || !bandCell) return;
    var z = sc.offsetHeight > 0 ? (sc.getBoundingClientRect().height / sc.offsetHeight) : 1;
    if (!(z > 0)) z = 1;
    var h1 = bandCell.getBoundingClientRect().height / z;
    var h2 = grpCell ? (grpCell.getBoundingClientRect().height / z) : 0;
    var h3 = orghCell ? (orghCell.getBoundingClientRect().height / z) : 0;
    sc.style.setProperty("--abg-r1", h1.toFixed(2) + "px");
    sc.style.setProperty("--abg-r2", (h1 + h2).toFixed(2) + "px");
    sc.style.setProperty("--abg-hd-h", Math.ceil(h1 + h2 + h3) + "px");
  }

  function wireGridScroll(keepY, keepX) {
    if (!root) return;
    var sc = root.querySelector(".abg-scroll");
    if (!sc) return;
    syncStickyHeaderOffsets();
    if (keepY) sc.scrollTop = keepY;
    if (keepX) sc.scrollLeft = keepX;
    var syncScrollFlags = function () {
      var sy = sc.scrollTop > 2, sx = sc.scrollLeft > 2;
      if (sy !== !!sc.__abgSy) { sc.__abgSy = sy; sc.classList.toggle("is-scrolled-y", sy); }
      if (sx !== !!sc.__abgSx) { sc.__abgSx = sx; sc.classList.toggle("is-scrolled-x", sx); }
    };
    if (!sc.__abgScrollWired) {
      sc.__abgScrollWired = true;
      sc.addEventListener("scroll", syncScrollFlags, { passive: true });
    }
    syncScrollFlags();
    try {
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(function () { if (root && tab === "coverage") syncStickyHeaderOffsets(); });
      }
    } catch (e) {}
  }

  function showTapHint() {
    try {
      if (localStorage.getItem("smd_abg_tap_hint") === "1") return;
      localStorage.setItem("smd_abg_tap_hint", "1");
    } catch (e) {}
    toast("Tap again for details");
  }

  function syncGridSelection(keepVisibleEl) {
    if (!root) return;
    var grid = root.querySelector("#abgGridContainer .abg-grid");
    if (!grid) return render();
    [].forEach.call(grid.querySelectorAll("th.abg-ch[data-org]"), function (th) {
      var oid = th.getAttribute("data-org");
      var isColSel = (covSelType === "org" && covSel === oid);
      var isColCross = (selCell && selCell.org === oid && !isColSel);
      th.classList.toggle("sel", !!isColSel);
      th.classList.toggle("cross", !!isColCross);
      th.setAttribute("aria-selected", isColSel ? "true" : "false");
      var cbtn = th.querySelector(".abg-ch-btn");
      if (cbtn) cbtn.setAttribute("aria-pressed", isColSel ? "true" : "false");
    });
    [].forEach.call(grid.querySelectorAll("tbody tr.abg-drow[data-drug]"), function (tr) {
      var di = +tr.getAttribute("data-drug");
      var isRowSel = (covSelType === "drug" && covSel === di && !selCell);
      var isRowCross = (selCell && selCell.drug === di);
      tr.classList.toggle("sel", !!isRowSel);
      tr.classList.toggle("cross", !!isRowCross);
      var rowh = tr.querySelector(".abg-rowh");
      if (rowh) rowh.setAttribute("aria-selected", isRowSel ? "true" : "false");
      var abtn = tr.querySelector(".abg-agent-btn");
      if (abtn) abtn.setAttribute("aria-pressed", isRowSel ? "true" : "false");
      [].forEach.call(tr.querySelectorAll("td.abg-cell[data-org-id]"), function (td) {
        var oid = td.getAttribute("data-org-id");
        var isCol = (covSelType === "org" && covSel === oid);
        var isCrossCol = (selCell && selCell.org === oid && !isCol);
        var isHit = (selCell && selCell.drug === di && selCell.org === oid);
        td.classList.toggle("col", !!isCol);
        td.classList.toggle("row", !!isRowSel);
        td.classList.toggle("cross-col", !!isCrossCol);
        td.classList.toggle("hit", !!isHit);
      });
    });
    var sum = root.querySelector("#abgSum");
    if (sum) sum.innerHTML = coverageSummary();
    if (keepVisibleEl) {
      var sc = root.querySelector(".abg-scroll");
      var body = root.querySelector("#abgBody");
      if (sc && body) {
        var sr = sc.getBoundingClientRect();
        var br = body.getBoundingClientRect();
        var vh = window.innerHeight || 800;
        if (sr.top + Math.min(280, sr.height) > vh) {
          body.scrollTop += Math.max(0, sr.top - br.top - 8);
        } else if (keepVisibleEl.closest && keepVisibleEl.closest("tbody")) {
          var rect = keepVisibleEl.getBoundingClientRect();
          if (rect.bottom > vh - 16) body.scrollTop += (rect.bottom - (vh - 16));
        }
      }
    }
  }

  function coverageSummary() {
    // Redesign: nothing selected needs no box (the note above the grid already says what to tap).
    if (covSel === null) return pro() ? "" : '<span class="abg-hint">Nothing selected: showing the full spectrum grid. Tap any organism header to inspect pathogen details, or any antibiotic row for coverage &amp; drug database links.</span>';
    if (covSelType === "drug") {
      var d = COVERAGE[covSel];
      var keys = Object.keys(d.cov).sort(function (a, b) { return (d.cov[b] || 0) - (d.cov[a] || 0); });   // reliable (2) first
      var clean = cleanSingleDrugName(d.agent) || d.agent;
      var h = '<button class="abg-clear" data-act="clearcov" aria-label="Clear selection">' + abIco("close") + '</button>' +
        '<div class="abg-sum-header">' +
          '<div class="abg-sum-meta-row">' +
            '<span class="abg-cls-badge">' + esc(d.cls) + '</span>' +
          '</div>' +
          '<div class="abg-sum-title-text">' + esc(d.agent) + '</div>' +
        '</div>' +
        '<button class="abg-know-more-hero" data-act="open-abx" data-agent="' + esc(d.agent) + '">' +
          abIco("pills") + ' <span>Open ' + esc(clean) + ' in the drug database</span>' +
        '</button>' +
        (d.note ? '<div class="abg-sum-note"><span class="abg-sum-note-ic">' + abIco("info") + '</span> <div><b>Note:</b> ' + esc(d.note) + '</div></div>' : '') +
        '<div class="abg-sum-body">' +
          '<div class="abg-sum-cov-label"><b>Organisms covered</b></div>' +
          (keys.length ? '<div class="abg-tags">' + keys.map(function (id) {
            var rel = d.cov[id] === 2;
            return '<em class="abg-tag-org ' + (rel ? "rel" : "part") + '" data-act="select-org-show" data-org-id="' + esc(id) + '" title="View pathogen details for ' + esc(colLabel(id)) + '">' +
              (rel ? "✓ " : "◐ ") + esc(colLabel(id)) + ' <i class="abg-tag-info">' + abIco("microbe") + '</i></em>';
          }).join("") + '</div>' : '<span class="abg-note-sm">No coverage is defined for this antibiotic in the reference spectrum.</span>') +
        '</div>';
      return h;
    }
    // org selected
    var d = getOrgDossierData(covSel);
    var hits = COVERAGE.filter(function (x) { return x.cov[covSel]; }).sort(function (a, b) { return (b.cov[covSel] || 0) - (a.cov[covSel] || 0); });
    var h = '<button class="abg-clear" data-act="clearcov" aria-label="Clear selection">' + abIco("close") + '</button>' +
      '<div class="abg-sum-header">' +
        '<div class="abg-sum-meta-row">' +
          '<span class="abg-dossier-badge g-' + esc(d.groupClass || "gpc") + '">' + esc(d.group) + '</span>' +
          '<span class="abg-gram-badge">' + esc(d.gram) + '</span>' +
        '</div>' +
        '<div class="abg-sum-title-text org">' + esc(d.name) + '</div>' +
      '</div>' +
      '<button class="abg-dossier-hero-btn" data-act="show-org-dossier" data-org-id="' + esc(covSel) + '">' +
        abIco("microbe") + ' <span>Microbiology notes</span>' +
      '</button>' +
      '<div class="abg-sum-pathogen-card">' +
        '<div class="abg-sum-pathogen-sec"><b>Microbiology:</b> ' + esc(d.microbiology) + '</div>' +
        (d.intrinsic ? '<div class="abg-sum-pathogen-intrinsic"><span class="abg-sum-alert-ic">' + abIco("warn") + '</span> <div><b>Intrinsic resistance:</b> ' + esc(d.intrinsic) + '</div></div>' : '') +
      '</div>' +
      '<div class="abg-sum-body">' +
        '<div class="abg-sum-cov-label"><b>Antibiotics with activity</b></div>' +
        (hits.length ? '<div class="abg-tags">' + hits.map(function (x) {
          var rel = x.cov[covSel] === 2;
          return '<em class="abg-tag-drug ' + (rel ? "rel" : "part") + '" data-act="select-drug-name" data-agent="' + esc(x.agent) + '" title="Inspect ' + esc(x.agent) + '">' +
            (rel ? "✓ " : "◐ ") + esc(x.agent) + '</em>';
        }).join("") + '</div>' : '<span class="abg-note-sm">No standard antibiotics active against this resistance profile.</span>') +
      '</div>';
    return h;
  }
  function colLabel(id) { for (var i = 0; i < COLS.length; i++) if (COLS[i].id === id) return COLS[i].label; return id; }

  /* Resistance rates — % RESISTANT (= 100 − %susceptible) from the ACTIVE profile
     (region composite / individual study / hospital / ICMR national). Data is stored as
     % susceptible; we invert only at display. Missing cells render "-". No invented values. */
  function resistanceView() {
    var src = abgData();
    if (!src || !src.org || !Object.keys(src.org).length)
      return '<div class="abg-empty"><div class="abg-empty-ic">' + abIco("trend") + '</div><b>Antibiogram unavailable</b><p>The susceptibility dataset has not loaded yet, or this profile has no antibiogram. Reopen this screen in a moment.</p></div>';

    var curId = (window.HOSPITAL && window.HOSPITAL.current) ? window.HOSPITAL.current().id : "ICMR";
    var h = '<div class="abg-srcbar"><label class="abg-srclab">Reference</label>' +
      '<select class="abg-srcsel" id="abgSrc" aria-label="Antibiogram reference">' + sourceOptions(curId) + '</select></div>';

    h += '<div class="abg-warn"><b>' + (src.dated ? "Dated reference." : (src.composite ? "Regional best-of composite." : "Reference data.")) + '</b> ' + esc(src.source || "") +
      (src.note ? ': ' + esc(src.note) : '') + ' <b>Shown as % of isolates resistant.</b> Tap any organism for microbiology and AMR profile, or any antibiotic to view prescribing details in the Drug Database.</div>';

    var orgs = src.org || {};
    Object.keys(orgs).forEach(function (name) {
      var o = orgs[name], drugs = o.d || {};
      var meta = [];
      if (o.n != null) meta.push(o.n + " isolates");
      if (o.specimen) meta.push(esc(o.specimen));
      h += '<div class="abg-oc"><div class="abg-oc-h">' +
        '<button class="abg-oc-n-btn" data-act="show-org-dossier-name" data-org-name="' + esc(name) + '" title="View Microbiology & Clinical Dossier">' +
          '<span class="abg-oc-n">' + esc(name) + '</span>' +
          '<span class="abg-oc-badge">' + abIco("microbe") + ' Info ↗</span>' +
        '</button>' +
        (meta.length ? '<span class="abg-oc-m">' + meta.join(" · ") + '</span>' : '') +
      '</div><div class="abg-oc-rows">';
      Object.keys(drugs).forEach(function (k) {
        var v = drugs[k], s = v.s;
        var drugName = drugLabel(k);
        var prov = v.src ? ' data-org="' + esc(name) + '" data-drug="' + esc(k) + '"' : '';
        h += '<div class="abg-dr' + (v.src ? ' abg-dr-prov' : '') + '"' + prov + '>' +
          '<button class="abg-dr-n-btn" data-act="open-abx" data-agent="' + esc(drugName) + '" title="Open in Drug Database">' +
            '<span class="abg-dr-n">' + esc(drugName) + '</span>' +
            '<span class="abg-dr-link-arrow">↗</span>' +
          '</button>' +
          (v.src ? ' <i class="abg-prov" title="tap for reference">' + abIco("info") + '</i>' : '');
        if (s == null) {
          h += '<span class="abg-dr-q">' + esc(v.q || "not reported") + '</span>';
        } else {
          var R = Math.round(100 - s);
          var pct = (v.approx ? "~" : "") + R + "% R";
          h += '<span class="abg-dr-v"><span class="abg-pill ' + rClass(R) + '">' + pct + '</span>' + trendArrowR(v.trend) + '</span>';
        }
        h += '</div>';
        if (s != null && v.q) h += '<div class="abg-dr-note">' + esc(v.q) + '</div>';
      });
      h += '</div></div>';
    });

    h += '<div class="abg-legend heat"><span><i class="hs su0"></i>≥70%</span><span><i class="hs su1"></i>50–69%</span><span><i class="hs su2"></i>25–49%</span><span><i class="hs su3"></i>10–24%</span><span><i class="hs su4"></i>&lt;10%</span><span>% resistant (red = worse)</span></div>';
    return h;
  }

  /* Source dropdown built from HOSPITAL.list: ICMR national + national studies, then each
     region's composite with its individual studies nested (grouped by <optgroup>), then GIMSR.
     Changing it calls HOSPITAL.setProfile so the whole app (reasoning too) stays in sync. */
  function sourceOptions(cur) {
    if (window.HOSPITAL && typeof window.HOSPITAL.optionsHTML === "function") return window.HOSPITAL.optionsHTML(cur);
    if (!(window.HOSPITAL && window.HOSPITAL.list)) return '<option value="ICMR" selected>ICMR AMRSN 2024 · National</option>';
    var list = window.HOSPITAL.list;
    function opt(id, label) { return '<option value="' + id + '"' + (id === cur ? " selected" : "") + '>' + esc(label) + '</option>'; }
    function studiesOf(rg) {
      return list.filter(function (x) { return x.type === "study" && x.region === rg; })
        .sort(function (a, b) { return (a.credibility || 9) - (b.credibility || 9); });
    }
    var comp = {}; list.forEach(function (x) { if (x.type === "region") comp[x.region] = x; });
    var h = '<optgroup label="National">';
    if (list.some(function (x) { return x.id === "ICMR"; })) h += opt("ICMR", "ICMR AMRSN 2024 · National (default)");
    studiesOf("national").forEach(function (s) { h += opt(s.id, "↳ " + s.name); });
    h += '</optgroup>';
    [["south", "South India"], ["north", "North India"], ["east", "East & NE India"], ["west", "West & Central India"]].forEach(function (rr) {
      var c = comp[rr[0]], sts = studiesOf(rr[0]);
      if (!c && !sts.length) return;
      h += '<optgroup label="' + rr[1] + '">';
      if (c) h += opt(c.id, (c.short || rr[1]) + " (regional composite)");
      sts.forEach(function (s) { h += opt(s.id, "↳ " + s.name); });
      h += '</optgroup>';
    });
    if (list.some(function (x) { return x.id === "GIMSR"; }) && window.ASP_ABG && window.ASP_ABG.hospital && window.ASP_ABG.hospital.org && Object.keys(window.ASP_ABG.hospital.org).length)
      h += '<optgroup label="Hospital">' + opt("GIMSR", "GIMSR, Visakhapatnam") + '</optgroup>';
    return h;
  }
  function srcLabel(id) {
    try { var st = window.ABG_STORE && window.ABG_STORE.sourceById && window.ABG_STORE.sourceById(id); if (st) return st.name + " " + st.year + (st.citation ? ". " + st.citation : ""); } catch (e) {}
    return id;
  }

  // Resistance colour bands (red = high R). Reuses su0..su4 tokens (su0 red … su4 green).
  function rClass(R) { return R >= 70 ? "su0" : R >= 50 ? "su1" : R >= 25 ? "su2" : R >= 10 ? "su3" : "su4"; }
  // Trend on RESISTANCE: input is a %-susceptible series, so ΔR = −ΔS.
  // Rising R = worsening = red ▲; falling R = improving = green ▼.
  function trendArrowR(t) {
    if (!t || t.length < 2) return "";
    var dR = -(t[t.length - 1][1] - t[t.length - 2][1]);
    if (Math.abs(dR) < 0.5) return "";
    var worse = dR > 0;
    return '<span class="abg-trend ' + (worse ? "down" : "up") + '" title="' + (worse ? "resistance rising" : "resistance falling") + '">' + (worse ? "▲" : "▼") + Math.abs(Math.round(dR)) + '</span>';
  }

  /* ───────────────────────────  EVENTS  ─────────────────────────── */
  function bind() {
    root.addEventListener("click", function (e) {
      if (tab === "compass" && window.BC_UI && window.BC_UI.on() && window.BC_UI.click(e, v2api())) return;
      if (v2() && window.ABG_V2.click(e, v2api())) return;
      // 0. Backdrop click dismiss for all modal sheets
      if (e.target && e.target.classList && e.target.classList.contains("abg-modal-sheet")) {
        hideDrugModal();
        hideOrgDossier();
        hideCellAction();
        hideDrugPicker();
        return;
      }

      // 1. Direct interactive action buttons
      var btn = e.target.closest("[data-act]");
      if (btn) {
        var act = btn.getAttribute("data-act");
        if (act === "close") return close();
        if (act === "clearcov") {
          covSel = null;
          covSelType = null;
          selCell = null;
          if (tab === "coverage" && root.querySelector("#abgGridContainer .abg-grid")) { syncGridSelection(); return; }
          return render();
        }
        if (act === "set-band") {
          filterBand = btn.getAttribute("data-band") || "all";
          selCell = null;
          return render();
        }
        if (act === "clear-search") {
          filterQuery = "";
          var inp = root.querySelector("#abgSearch");
          if (inp) inp.value = "";
          return render();
        }
        if (act === "reset-all") {
          filterQuery = "";
          filterBand = "all";
          covSel = null;
          covSelType = null;
          selCell = null;
          return render();
        }
        if (act === "open-abx") {
          var ag = btn.getAttribute("data-agent");
          if (ag) showDrugModal(ag);
          return;
        }
        if (act === "open-abx-direct") {
          var agDirect = btn.getAttribute("data-agent");
          if (agDirect) redirectDrugDB(agDirect);
          return;
        }
        if (act === "select-org-show") {
          var soid = btn.getAttribute("data-org-id");
          if (soid) {
            covSel = soid;
            covSelType = "org";
            selCell = null;
            syncGridSelection();
            showOrgDossier(soid);
          }
          return;
        }
        if (act === "select-drug-name") {
          var agName = btn.getAttribute("data-agent");
          if (agName) {
            for (var ki = 0; ki < COVERAGE.length; ki++) {
              if (COVERAGE[ki].agent === agName) {
                covSel = ki;
                covSelType = "drug";
                selCell = null;
                syncGridSelection();
                showDrugModal(ki);
                return;
              }
            }
            showDrugModal(agName);
          }
          return;
        }
        if (act === "dossier-open-abx") {
          var doAg = btn.getAttribute("data-agent");
          hideOrgDossier();
          if (doAg) showDrugModal(doAg);
          return;
        }
        if (act === "dossier-open-org") {
          var doOid = btn.getAttribute("data-org-id");
          hideDrugModal();
          if (doOid) showOrgDossier(doOid);
          return;
        }
        if (act === "show-org-dossier") {
          var oid = btn.getAttribute("data-org-id");
          if (oid) {
            covSel = oid;
            covSelType = "org";
            selCell = null;
            syncGridSelection();
            showOrgDossier(oid);
          }
          return;
        }
        if (act === "show-org-dossier-name") {
          var onm = btn.getAttribute("data-org-name");
          if (onm) showOrgDossierByName(onm);
          return;
        }
        if (act === "dismiss-dossier") {
          hideOrgDossier();
          return;
        }
        if (act === "dismiss-drug-modal") {
          hideDrugModal();
          return;
        }
        if (act === "dismiss-cell-action") {
          hideCellAction();
          return;
        }
        if (act === "cell-open-org") {
          var cellOid = btn.getAttribute("data-org-id");
          hideCellAction();
          if (cellOid) showOrgDossier(cellOid);
          return;
        }
        if (act === "cell-open-drug") {
          var cellDi = +btn.getAttribute("data-drug-idx");
          hideCellAction();
          showDrugModal(cellDi);
          return;
        }
        if (act === "dismiss-picker") {
          hideDrugPicker();
          return;
        }
        if (act === "pick-abx") {
          var targetAbx = btn.getAttribute("data-target-abx");
          hideDrugPicker();
          if (targetAbx) redirectDrugDB(targetAbx);
          return;
        }
        if (act === "isolate-drug-from-modal") {
          var isDrugIdx = +btn.getAttribute("data-drug-idx");
          hideDrugModal();
          tab = "coverage";
          covSel = isDrugIdx;
          covSelType = "drug";
          selCell = null;
          render();
          var sumEl = root.querySelector("#abgSum");
          if (sumEl) sumEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
          return;
        }
        if (act === "isolate-from-dossier") {
          var isOrgId = btn.getAttribute("data-org-id");
          hideOrgDossier();
          tab = "coverage";
          covSel = isOrgId;
          covSelType = "org";
          selCell = null;
          render();
          var sumEl = root.querySelector("#abgSum");
          if (sumEl) sumEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
          return;
        }
        if (act === "bc-add-cart") {
          var bcAgent = btn.getAttribute("data-agent");
          hideDrugModal();
          if (bcAgent && window.BC_UI && window.BC_UI.on()) {
            window.BC_UI.addToCart(bcAgent, v2api());
            tab = "compass";
            render();
          }
          return;
        }
        if (act === "bc-add-wanted") {
          var bcOrg = btn.getAttribute("data-org-id");
          hideOrgDossier();
          if (bcOrg && window.BC_UI && window.BC_UI.on()) {
            window.BC_UI.addToWanted(bcOrg, v2api());
            tab = "compass";
            render();
          }
          return;
        }
      }

      // 2. Tab switching
      var tBtn = e.target.closest("[data-tab]");
      if (tBtn) {
        tab = tBtn.getAttribute("data-tab");
        return render();
      }

      // 3. Grid interactions (first tap highlights; second tap on the same selection opens details)
      if (tab === "coverage") {
        var colHeader = e.target.closest(".abg-ch[data-org]");
        if (colHeader) {
          var oid = colHeader.getAttribute("data-org");
          if (covSelType === "org" && covSel === oid && !selCell) {
            showOrgDossier(oid);
          } else {
            covSel = oid;
            covSelType = "org";
            selCell = null;
            syncGridSelection(colHeader);
            showTapHint();
          }
          return;
        }
        var cell = e.target.closest(".abg-cell");
        if (cell) {
          var tr = cell.closest("tr[data-drug]");
          if (tr) {
            var di = +tr.getAttribute("data-drug");
            var targetOid = cell.getAttribute("data-org-id");
            if (targetOid) {
              if (selCell && selCell.drug === di && selCell.org === targetOid) {
                showCellAction(di, targetOid);
              } else {
                selCell = { drug: di, org: targetOid };
                covSel = di;
                covSelType = "drug";
                syncGridSelection(cell);
                showTapHint();
              }
              return;
            }
          }
        }
        var dr = e.target.closest("tr.abg-drow[data-drug]");
        if (dr) {
          var di = +dr.getAttribute("data-drug");
          if (covSelType === "drug" && covSel === di && !selCell) {
            showDrugModal(di);
          } else {
            covSel = di;
            covSelType = "drug";
            selCell = null;
            syncGridSelection(dr);
            showTapHint();
          }
          return;
        }
      }

      // 4. Resistance view cell provenance
      if (tab === "resistance") {
        var pr = e.target.closest(".abg-dr-prov[data-drug]");
        if (pr && !e.target.closest(".abg-dr-n-btn")) {
          var src = abgData(), o = src && src.org && src.org[pr.getAttribute("data-org")];
          var c = o && o.d && o.d[pr.getAttribute("data-drug")];
          if (c && c.src) toast(drugLabel(pr.getAttribute("data-drug")) + " · " + pr.getAttribute("data-org") + ": reference: " + srcLabel(c.src));
          return;
        }
      }
    });

    root.addEventListener("input", function (e) {
      if (tab === "compass" && window.BC_UI && window.BC_UI.on() && window.BC_UI.input && window.BC_UI.input(e, v2api())) return;
      if (v2() && window.ABG_V2.input(e, v2api())) return;
      if (e.target && e.target.id === "abgSearch") {
        filterQuery = e.target.value;
        updateGridOnly();
      }
    });

    root.addEventListener("change", function (e) {
      if (tab === "compass" && window.BC_UI && window.BC_UI.on() && window.BC_UI.change(e, v2api())) return;
      if (v2() && window.ABG_V2.change(e, v2api())) return;
      if (e.target && e.target.id === "abgSrc") {
        if (window.HOSPITAL && window.HOSPITAL.setProfile) window.HOSPITAL.setProfile(e.target.value);
        render();
      }
    });
  }

  // Inside the open overlay a message takes the header subtitle's place for a moment, so it never
  // sits over table headers or sheet text; outside it, the floating toast.
  var subTimer = null;
  function toast(m) {
    var sub = root && root.classList.contains("on") && root.querySelector(".abg-top .abg-subttl");
    if (sub) {
      if (sub.getAttribute("data-orig") == null) sub.setAttribute("data-orig", sub.innerHTML);
      sub.setAttribute("role", "status"); sub.textContent = m; sub.classList.add("abg-subttl-msg");
      clearTimeout(subTimer);
      subTimer = setTimeout(function () { sub.innerHTML = sub.getAttribute("data-orig"); sub.removeAttribute("data-orig"); sub.classList.remove("abg-subttl-msg"); }, 2400);
      return;
    }
    if (!tEl) { tEl = document.createElement("div"); tEl.className = "abg-toast smd-books-keep"; tEl.setAttribute("role", "status"); document.body.appendChild(tEl); }
    tEl.textContent = m; tEl.classList.add("on"); clearTimeout(tTimer);
    tTimer = setTimeout(function () { tEl.classList.remove("on"); }, 2400);
  }

  /* ───────────────────────────  STYLES  ─────────────────────────── */
  function injectCSS() {
    if (document.getElementById("abg-css")) return;
    var s = document.createElement("style"); s.id = "abg-css";
    s.textContent = [
      ".abg{--bg:#F8FAFC;--panel:#FFFFFF;--ink:#0F172A;--mut:#64748B;--line:#E2E8F0;--tl:#0F766E;--tls:#CCFBF1;--f:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif;position:fixed;inset:0;z-index:950;background:var(--bg);color:var(--ink);font-family:var(--f);display:flex;flex-direction:column;opacity:0;transform:translateY(8px);transition:opacity .22s cubic-bezier(.2,.8,.2,1),transform .22s cubic-bezier(.2,.8,.2,1);pointer-events:none}",
      ".abg.on{opacity:1;transform:none;pointer-events:auto}",
      ".abg.abg-over-host{z-index:12600}",
      "body.dark .abg{--bg:#0B0F19;--panel:#111827;--ink:#F1F5F9;--mut:#94A3B8;--line:#1E293B;--tls:#0d3b36}",
      ".abg-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:calc(12px + env(safe-area-inset-top)) 16px 12px;border-bottom:1px solid var(--line);background:rgba(255,255,255,.88);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);position:sticky;top:0;z-index:20}",
      "body.dark .abg-top{background:rgba(17,24,39,.88)}",
      ".abg-back{display:inline-flex;align-items:center;gap:4px;border:none;background:var(--tls);color:var(--tl);font:700 13px var(--f);cursor:pointer;padding:6px 12px;border-radius:20px;transition:transform .12s,background .12s}",
      ".abg-back:active{transform:scale(.95);background:var(--tl);color:#fff}",
      ".abg-ttl-wrap{display:flex;flex-direction:column;align-items:center;text-align:center}",
      ".abg-ttl{font:800 17px/1.2 var(--f);letter-spacing:-.02em;color:var(--ink)}",
      ".abg-subttl{font:600 10.5px var(--f);color:var(--mut);letter-spacing:.02em;text-transform:uppercase;margin-top:1px}",
      ".abg-reset-btn{border:none;background:rgba(100,116,139,.1);color:var(--mut);font:700 12px var(--f);padding:6px 11px;border-radius:20px;cursor:pointer;transition:background .15s,color .15s}",
      ".abg-reset-btn:active{background:var(--tls);color:var(--tl)}",
      ".abg-tabs{display:flex;gap:4px;padding:5px;margin:8px 16px 6px;background:rgba(0,0,0,.05);border-radius:14px;position:relative;z-index:10}",
      "html #abgOverlay.abg-on-compass.abg:not(#_):not(#_) .abg-body{overflow-x:hidden;overscroll-behavior-x:none}",
      /* Owner 2026-12-13 (iPhone, larger text): the tab row stretched the whole screen wider than the phone,
         cutting the right edge. Tabs now scroll inside their own row; the screen is capped at the phone width.
         Reset is a round icon on the Back row (owner drawing). */
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_){overflow:hidden;overflow:clip}", // the closed sheets wait below the edge; with overflow-x alone the whole page could be dragged up over an empty strip
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tabs{overflow-x:auto;overflow-y:hidden;scrollbar-width:none;overscroll-behavior-x:contain;min-width:0;max-width:100%}",
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tabs::-webkit-scrollbar{display:none}",
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tab{flex:none}",
      /* Owner 2026-12-13: tab text lines up with the content edges; on phones the row spans edge to edge. */
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tabs{padding:0 16px;gap:12px;justify-content:space-between}html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tab{padding-left:0;padding-right:0}",
      "@media (min-width:700px){html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tabs{padding:0 15px;gap:32px;justify-content:flex-start}}",
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-reset-btn{width:40px;height:40px;min-width:40px;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;justify-self:end;background:var(--track);color:var(--ink2)}",
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-reset-btn svg{width:19px;height:19px}",
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-reset-btn:active{opacity:.6}",
      /* Owner 2026-12-13: keep the big Antibiogram heading and subtitle; move the heading up into the top row,
         with Reset and Close as two round buttons on the right. */
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-top{grid-template-columns:minmax(0,1fr) auto auto;column-gap:8px;align-items:start;padding:calc(8px + env(safe-area-inset-top)) 14px 6px}html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-ttl-wrap{grid-row:1;grid-column:1;padding:2px 2px 0}html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-reset-btn{grid-row:1;grid-column:2}html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-back{grid-row:1;grid-column:3;width:40px;height:40px;min-width:40px;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--track);color:var(--ink2)}html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-back svg{width:18px;height:18px}html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-back:active{opacity:.6}",
      "@media (orientation:landscape) and (min-width:560px) and (max-height:560px){html:not(.smd-tablet) #abgOverlay.abg-on-spectrum.abg:not(#_):not(#_) .abg-top,html:not(.smd-tablet) #abgOverlay.abg-on-spectrum.abg:not(#_):not(#_) .abg-tabs,html:not(.smd-tablet) #abgOverlay.abg-on-spectrum.abg:not(#_):not(#_) .abg-filter-bar{display:none}html:not(.smd-tablet) #abgOverlay.abg-on-spectrum.abg:not(#_):not(#_) #abgBody{padding-top:4px;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)}}", // a phone on its side only: an iPad or a small phone with the keyboard open is just as short, and lost its title and tabs
      "body.dark .abg-tabs{background:rgba(255,255,255,.07)}",
      ".abg-tab{flex:1;border:none;background:none;color:var(--mut);font:700 12.5px var(--f);padding:8px 10px;border-radius:10px;cursor:pointer;transition:transform .18s cubic-bezier(.2,.8,.2,1),opacity .18s cubic-bezier(.2,.8,.2,1),background-color .18s cubic-bezier(.2,.8,.2,1),color .18s cubic-bezier(.2,.8,.2,1),border-color .18s cubic-bezier(.2,.8,.2,1);text-align:center}",
      ".abg-tab.on{background:var(--panel);color:var(--tl);box-shadow:0 2px 8px rgba(0,0,0,.08)}",
      "body.dark .abg-tab.on{background:#1E293B;color:#2DD4BF;box-shadow:0 2px 8px rgba(0,0,0,.4)}",
      ".abg-body{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:8px 16px calc(28px + env(safe-area-inset-bottom))}",
      /* Filter Bar & Search */
      ".abg-filter-bar{margin-bottom:10px;display:flex;flex-direction:column;gap:8px}",
      ".abg-search-box{display:flex;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px 12px;box-shadow:0 1px 3px rgba(0,0,0,.02);transition:border-color .15s,box-shadow .15s}",
      ".abg-search-box:focus-within{border-color:color-mix(in srgb,var(--ink) 32%,var(--line));box-shadow:none}",
      ".abg-search-icon{color:var(--mut);display:flex;align-items:center;flex:none}",
      ".abg-search-icon svg{width:15px;height:15px}",
      ".abg-search-input{flex:1;border:none;background:none;font:600 13px var(--f);color:var(--ink);outline:none;padding:0}",
      ".abg-search-input::placeholder{color:var(--mut);font-weight:400}",
      ".abg-search-clear{border:none;background:rgba(0,0,0,.08);color:var(--mut);width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}",
      "body.dark .abg-search-clear{background:rgba(255,255,255,.14)}",
      ".abg-search-clear svg{width:11px;height:11px}",
      ".abg-filter-pills{display:flex;gap:6px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:3px}",
      ".abg-filter-pills::-webkit-scrollbar{display:none}",
      ".abg-filter-pill{white-space:nowrap;border:1px solid var(--line);background:var(--panel);color:var(--mut);font:700 11px var(--f);padding:5px 11px;border-radius:20px;cursor:pointer;transition:transform .14s,opacity .14s,background-color .14s,color .14s,border-color .14s;display:inline-flex;align-items:center;gap:5px;flex:none}",
      ".abg-filter-pill:active{transform:scale(.95)}",
      ".abg-filter-pill.active{background:var(--tl);color:#fff;border-color:var(--tl);box-shadow:0 2px 6px rgba(15,118,110,.25)}",
      ".abg-dot{width:6px;height:6px;border-radius:50%;display:inline-block}",
      ".abg-dot.gpc{background:#2563EB}.abg-dot.entero{background:#DC2626}.abg-dot.nonferm{background:#EA580C}.abg-dot.ana{background:#92702A}.abg-dot.aty{background:#475569}",
      ".abg-note{font:500 12px/1.5 var(--f);color:var(--mut);background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:10px}",
      ".abg-note b{color:var(--ink)}",
      /* Summary Box */
      ".abg-sum{font:500 13px/1.6 var(--f);color:var(--ink);background:var(--tls);border:1px solid var(--tl);border-radius:14px;padding:12px 14px;margin-bottom:12px;min-height:20px;position:relative;box-shadow:0 2px 8px rgba(15,118,110,.08)}",
      ".abg-sum .abg-hint{color:var(--mut);font-weight:500}",
      ".abg-sum b{font-weight:800}",
      ".abg-clear{position:absolute;top:10px;right:10px;border:none;background:var(--tl);color:#fff;width:24px;height:24px;border-radius:50%;font:700 12px var(--f);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}",
      ".abg-clear svg{width:13px;height:13px}",
      ".abg-sum-header{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px;margin-bottom:6px;padding-right:26px}",
      ".abg-sum-meta-row{display:flex;align-items:center;gap:6px;margin-bottom:2px}",
      ".abg-cls-badge{font:800 10px var(--f);text-transform:uppercase;letter-spacing:.05em;background:rgba(15,118,110,.12);color:var(--tl);padding:2px 8px;border-radius:6px}",
      "body.dark .abg-cls-badge{background:rgba(20,184,166,.2);color:#2dd4bf}",
      ".abg-gram-badge{font:600 11px var(--f);color:var(--mut)}",
      ".abg-sum-title-text{font:800 16px/1.25 var(--f);color:var(--ink);margin:3px 0 2px}",
      ".abg-sum-title-text.org{font-style:italic}",
      ".abg-sum-note{display:flex;align-items:flex-start;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:9px 11px;font:500 12px/1.45 var(--f);color:var(--ink);margin:8px 0}",
      ".abg-sum-note-ic{color:var(--tl);display:flex;margin-top:1px}.abg-sum-note-ic svg{width:14px;height:14px}",
      ".abg-sum-pathogen-card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:9px 12px;margin:8px 0 10px;font:500 12px/1.5 var(--f);color:var(--ink)}",
      ".abg-sum-pathogen-intrinsic{display:flex;align-items:flex-start;gap:7px;margin-top:8px;padding:8px 10px;border-radius:8px;background:#FEF2F2;border:1px solid #F87171;color:#991B1B;font:600 11.5px/1.4 var(--f)}",
      "body.dark .abg-sum-pathogen-intrinsic{background:#3B1212;border-color:#991B1B;color:#FCA5A5}",
      ".abg-sum-alert-ic{color:#DC2626;display:flex;margin-top:1px}.abg-sum-alert-ic svg{width:14px;height:14px}",
      ".abg-sum-cov-label{font:700 11.5px var(--f);color:var(--mut);margin:8px 0 4px}",
      ".abg-tags{display:inline-flex;flex-wrap:wrap;gap:6px;vertical-align:middle}",
      ".abg-tags em{font-style:normal;font:700 11px var(--f);background:var(--panel);border:1px solid var(--tl);color:var(--tl);padding:3px 9px;border-radius:999px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;transition:transform .12s}",
      ".abg-tags em:active{transform:scale(.95)}",
      ".abg-tags em.rel{background:var(--panel);border-color:#059669;color:#047857}",
      "body.dark .abg-tags em.rel{background:#0d281e;border-color:#059669;color:#34d399}",
      ".abg-tags em.part{background:#FEF3C7;border-color:#F59E0B;color:#B45309}",
      "body.dark .abg-tags em.part{background:#3a2e0a;border-color:#8a6a1a;color:#fbbf24}",
      ".abg-tag-info{display:inline-flex;align-items:center;opacity:.7}.abg-tag-info svg{width:10px;height:10px}",
      ".abg-tag-arrow{font-style:normal;font-size:9px;font-weight:700;opacity:.8}",
      /* Empty Filter State */
      ".abg-empty-filter{text-align:center;padding:36px 20px;background:var(--panel);border:1px solid var(--line);border-radius:14px;color:var(--mut)}",
      ".abg-empty-filter .abg-empty-ic{color:var(--mut);display:flex;justify-content:center;margin-bottom:8px}",
      ".abg-empty-filter .abg-empty-ic svg{width:32px;height:32px}",
      ".abg-empty-filter b{display:block;font:800 15px var(--f);color:var(--ink);margin-bottom:4px}",
      ".abg-empty-filter p{font:500 12.5px var(--f);margin-bottom:12px}",
      ".abg-reset-filter-btn{border:none;background:var(--tl);color:#fff;font:700 12px var(--f);padding:8px 16px;border-radius:20px;cursor:pointer}",
      /* Grid Table */
      ".abg-scroll{overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;min-height:220px;max-height:calc(100vh - 340px);max-height:max(240px,calc(100vh - 340px));max-height:max(240px,calc(100dvh - 340px));scroll-padding-top:var(--abg-hd-h,108px);scroll-padding-left:160px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:0 4px 16px rgba(0,0,0,.03)}",
      "@media (max-height:520px){.abg-scroll{min-height:200px;max-height:calc(100vh - 110px);max-height:max(200px,calc(100dvh - 110px))}}",
      ".abg-scroll:focus-visible{outline:2px solid var(--tl);outline-offset:2px}",
      ".abg-grid{border-collapse:separate;border-spacing:0;font:600 11px var(--f);width:max-content;min-width:100%}",
      ".abg-grid th,.abg-grid td{border-bottom:1px solid var(--line);border-right:1px solid var(--line)}",
      ".abg-grid thead th{position:-webkit-sticky;position:sticky;z-index:3}",
      ".abg-grid thead tr.abg-band th{top:0}",
      ".abg-grid thead tr.abg-grp th{top:var(--abg-r1,27px)}",
      ".abg-grid thead tr.abg-orgh th{top:var(--abg-r2,54px)}",
      ".abg-rowh{position:-webkit-sticky;position:sticky;left:0;z-index:2;background:var(--panel);text-align:left;padding:7px 10px;width:38vw;min-width:124px;max-width:154px;vertical-align:middle;box-shadow:var(--abg-rh-in,0 0 0 transparent),var(--abg-sh-x,2px 0 5px rgba(0,0,0,.02));cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:background-color .12s ease-out}",
      ".abg-grid th.abg-corner{top:0;left:0;z-index:6;background:var(--panel);font:800 11px var(--f);text-transform:uppercase;letter-spacing:.05em;color:var(--mut);cursor:default;box-shadow:var(--abg-sh-y,0 0 0 transparent),var(--abg-sh-x,0 0 0 transparent)}",
      ".abg-scroll.is-scrolled-y{--abg-sh-y:0 4px 8px -4px rgba(15,23,42,.16)}",
      "body.dark .abg-scroll.is-scrolled-y{--abg-sh-y:0 4px 10px -4px rgba(0,0,0,.55)}",
      ".abg-scroll.is-scrolled-x{--abg-sh-x:4px 0 8px -4px rgba(15,23,42,.12)}",
      "body.dark .abg-scroll.is-scrolled-x{--abg-sh-x:4px 0 10px -4px rgba(0,0,0,.5)}",
      ".abg-cls{display:block;font:800 9px var(--f);text-transform:uppercase;letter-spacing:.05em;color:var(--tl);margin-bottom:1px}",
      ".abg-agent-wrap{display:flex;align-items:center;justify-content:space-between;gap:4px}",
      ".abg-agent-btn{border:none;background:none;padding:0;text-align:left;font:700 12px/1.25 var(--f);color:var(--ink);cursor:pointer;flex:1;touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;transition:color .12s ease-out}",
      ".abg-agent-btn:active{color:var(--tl)}",
      ".abg-agent-btn:focus-visible,.abg-ch-btn:focus-visible{outline:2px solid var(--tl);outline-offset:2px;border-radius:4px}",
      ".abg-drug-link-btn{border:none;background:rgba(15,118,110,.08);color:var(--tl);border-radius:6px;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none;transition:transform .14s,opacity .14s,background-color .14s,color .14s,border-color .14s}",
      ".abg-drug-link-btn:active{transform:scale(.92);background:var(--tl);color:#fff}",
      ".abg-drug-link-btn svg{width:11px;height:11px}",
      ".abg-link-arrow{font-size:9px;margin-left:1px;font-weight:700}",
      ".abg-gh{padding:6px 8px;text-align:center;font:800 10px var(--f);text-transform:uppercase;letter-spacing:.04em;color:#fff}",
      ".g-gpc{background:#2563EB}.g-entero{background:#B91C1C}.g-nonferm{background:#C2410C}.g-fast{background:#7E22CE}.g-ana{background:#92702A}.g-aty{background:#475569}.g-gneg{background:#991B1B}",
      ".abg-band-h{font-size:10px;letter-spacing:.07em;border-bottom:1px solid rgba(255,255,255,.25)}",
      ".abg-ch{padding:6px 5px;min-width:58px;max-width:74px;vertical-align:bottom;text-align:center;background:var(--panel);cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-shadow:var(--abg-ch-in,0 0 0 transparent),var(--abg-sh-y,0 0 0 transparent);transition:background-color .12s ease-out}",
      ".abg-ch-btn{display:block;border:none;background:none;padding:2px 0;min-height:36px;font:700 9.5px/1.15 var(--f);color:var(--ink);cursor:pointer;word-break:break-word;width:100%;touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;transition:color .12s ease-out}",
      ".abg-ch-btn:active{color:var(--tl)}",
      "@media (hover:hover) and (pointer:fine){.abg-agent-btn:hover,.abg-ch-btn:hover{color:var(--tl);text-decoration:underline}}",
      ".abg-ch.sel{background:var(--tls);--abg-ch-in:inset 2px 0 0 var(--tl),inset -2px 0 0 var(--tl),inset 0 -2px 0 var(--tl)}",
      ".abg-ch.sel .abg-ch-btn{font-weight:800;color:var(--ink)}",
      ".abg-ch.cross{background:var(--tls);background:color-mix(in srgb,var(--tl) 8%,var(--panel));--abg-ch-in:inset 1px 0 0 color-mix(in srgb,var(--tl) 45%,transparent),inset -1px 0 0 color-mix(in srgb,var(--tl) 45%,transparent),inset 0 -2px 0 var(--tl)}",
      ".abg-ch.cross .abg-ch-btn{font-weight:700;color:var(--ink)}",
      ".abg-drow{cursor:pointer}",
      ".abg-drow.sel .abg-rowh{background:var(--tls);--abg-rh-in:inset 2px 0 0 var(--tl),inset 0 2px 0 var(--tl),inset 0 -2px 0 var(--tl)}",
      ".abg-drow.sel .abg-agent-btn{font-weight:800;color:var(--ink)}",
      ".abg-drow.cross .abg-rowh{background:var(--tls);background:color-mix(in srgb,var(--tl) 8%,var(--panel));--abg-rh-in:inset 2px 0 0 var(--tl),inset 0 1px 0 color-mix(in srgb,var(--tl) 45%,transparent),inset 0 -1px 0 color-mix(in srgb,var(--tl) 45%,transparent)}",
      ".abg-drow.cross .abg-agent-btn{font-weight:700;color:var(--ink)}",
      /* Grid Cells */
      ".abg-cell{width:56px;min-width:56px;height:34px;text-align:center;background:var(--panel);cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;transition:background-color .12s ease-out}",
      ".abg-cell:active{opacity:.82}",
      ".abg-cell-sym{display:inline-flex;align-items:center;justify-content:center;font-style:normal}",
      ".abg-cell-sym svg{width:12px;height:12px;stroke-width:2.8}",
      ".abg-cell.on{background:linear-gradient(135deg,#059669 0%,#047857 100%);color:#fff}",
      "body.dark .abg-cell.on{background:linear-gradient(135deg,#0D9488 0%,#0F766E 100%)}",
      ".abg-cell.part{background:#FEF3C7;color:#B45309}",
      ".abg-cell.part .abg-cell-sym{font-size:13px;font-weight:800;color:#B45309}",
      "body.dark .abg-cell.part{background:#382606;color:#FCD34D}",
      "body.dark .abg-cell.part .abg-cell-sym{color:#FCD34D}",
      ".abg-cell.no{background:var(--bg);color:var(--mut);opacity:.45}",
      ".abg-cell.no .abg-cell-sym{font-size:11px;font-weight:600;color:var(--mut)}",
      ".abg-cell.col{box-shadow:inset 2px 0 0 var(--tl),inset -2px 0 0 var(--tl);box-shadow:inset 2px 0 0 color-mix(in srgb,var(--tl) 45%,transparent),inset -2px 0 0 color-mix(in srgb,var(--tl) 45%,transparent)}",
      ".abg-cell.no.col{background:var(--tls);opacity:1}",
      ".abg-cell.no.col .abg-cell-sym{opacity:.55}",
      ".abg-cell.cross-col{box-shadow:inset 1.5px 0 0 color-mix(in srgb,var(--tl) 30%,transparent),inset -1.5px 0 0 color-mix(in srgb,var(--tl) 30%,transparent)}",
      ".abg-cell.no.cross-col{background:var(--tls);background:color-mix(in srgb,var(--tl) 6%,var(--panel));opacity:1}",
      ".abg-drow.sel .abg-cell{box-shadow:inset 0 2px 0 var(--tl),inset 0 -2px 0 var(--tl);box-shadow:inset 0 2px 0 color-mix(in srgb,var(--tl) 45%,transparent),inset 0 -2px 0 color-mix(in srgb,var(--tl) 45%,transparent)}",
      ".abg-drow.sel .abg-cell.no{background:var(--tls);opacity:1}",
      ".abg-drow.sel .abg-cell.no .abg-cell-sym{opacity:.55}",
      ".abg-drow.cross .abg-cell{box-shadow:inset 0 1.5px 0 color-mix(in srgb,var(--tl) 30%,transparent),inset 0 -1.5px 0 color-mix(in srgb,var(--tl) 30%,transparent)}",
      ".abg-drow.cross .abg-cell.no{background:var(--tls);background:color-mix(in srgb,var(--tl) 6%,var(--panel));opacity:1}",
      ".abg-cell.hit{box-shadow:inset 0 0 0 2px var(--tl)!important}",
      ".abg-cell.no.hit{background:var(--tls);opacity:1}",
      "@media (prefers-reduced-motion:reduce){.abg-grid th,.abg-grid td,.abg-ch-btn,.abg-agent-btn{transition:none!important}}",
      /* Legend */
      ".abg-legend{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:10px;font:600 11px var(--f);color:var(--mut)}",
      ".abg-legend .sw{display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid var(--line);vertical-align:-2px;margin-right:5px;background:var(--panel)}",
      ".abg-legend .sw.on{background:#059669;border-color:#059669}",
      ".abg-legend .sw.part{background:#FEF3C7;border-color:#F59E0B}",
      ".abg-legend .sw.no{background:var(--bg);border-color:var(--line)}",
      ".abg-src{margin-left:auto;font-weight:500;font-size:10px}",
      /* Bottom Sheet Common */
      ".abg-sheet-grabber{width:36px;height:4px;border-radius:2px;background:rgba(0,0,0,.2);margin:0 auto 10px;flex:none}",
      "body.dark .abg-sheet-grabber{background:rgba(255,255,255,.24)}",
      ".abg-modal-sheet{position:fixed;inset:0;z-index:960;background:rgba(15,23,42,.6);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);display:flex;flex-direction:column;justify-content:flex-end;opacity:0;pointer-events:none;transition:opacity .22s cubic-bezier(.2,.8,.2,1)}",
      ".abg-modal-sheet.on{opacity:1;pointer-events:auto}",
      /* Molecule Picker */
      ".abg-picker-card{background:var(--panel);border-radius:22px 22px 0 0;padding:14px 20px calc(24px + env(safe-area-inset-bottom));max-height:80vh;display:flex;flex-direction:column;transform:translateY(100%);transition:transform .24s cubic-bezier(.16,1,.3,1);box-shadow:0 -12px 36px rgba(0,0,0,.25)}",
      ".abg-modal-sheet.on .abg-picker-card{transform:translateY(0)}",
      ".abg-picker-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}",
      ".abg-picker-title{font:800 17px var(--f);color:var(--ink)}",
      ".abg-picker-close{border:none;background:var(--bg);color:var(--ink);width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer}",
      ".abg-picker-close svg{width:15px;height:15px}",
      ".abg-picker-sub{font:500 12px/1.4 var(--f);color:var(--mut);margin-bottom:12px}",
      ".abg-picker-list{display:flex;flex-direction:column;gap:8px;overflow-y:auto}",
      ".abg-picker-item{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--bg);cursor:pointer;text-align:left;font:700 13.5px var(--f);color:var(--ink);transition:background .15s}",
      ".abg-picker-item:active{background:var(--tls)}",
      ".abg-picker-icon{color:var(--tl);display:flex;align-items:center}.abg-picker-icon svg{width:17px;height:17px}",
      ".abg-picker-name{flex:1}",
      ".abg-picker-arrow{font-size:12px;color:var(--mut);font-weight:700}",
      /* Dossier Card Sheet */
      ".abg-dossier-card{background:var(--panel);border-radius:24px 24px 0 0;max-height:88vh;display:flex;flex-direction:column;transform:translateY(100%);transition:transform .26s cubic-bezier(.16,1,.3,1);box-shadow:0 -12px 36px rgba(0,0,0,.32);overflow:hidden;padding-top:10px}",
      ".abg-modal-sheet.on .abg-dossier-card{transform:translateY(0)}",
      ".abg-dossier-head{padding:14px 18px 14px;color:#fff;position:relative;flex:none;margin-top:2px;border-radius:14px 14px 0 0}",
      ".abg-dossier-meta{display:flex;align-items:center;gap:8px;margin-bottom:4px}",
      ".abg-dossier-badge{font:800 10px var(--f);text-transform:uppercase;letter-spacing:.05em;background:rgba(255,255,255,.24);padding:2px 7px;border-radius:5px}",
      ".abg-dossier-gram{font:600 11px var(--f);opacity:.9}",
      ".abg-dossier-title{font:800 17px/1.3 var(--f);font-style:italic;padding-right:32px}",
      ".abg-dossier-close{position:absolute;top:14px;right:14px;border:none;background:rgba(0,0,0,.2);color:#fff;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer}",
      ".abg-dossier-close svg{width:15px;height:15px}",
      ".abg-dossier-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:16px 18px calc(24px + env(safe-area-inset-bottom))}",
      ".abg-dossier-alert{background:#FEF2F2;border:1px solid #F87171;border-radius:12px;padding:10px 12px;margin-bottom:14px}",
      "body.dark .abg-dossier-alert{background:#3B1212;border-color:#991B1B}",
      ".abg-dossier-alert-title{display:flex;align-items:center;gap:6px;font:800 12px var(--f);color:#B91C1C;margin-bottom:3px}",
      ".abg-dossier-alert-title svg{width:14px;height:14px}",
      "body.dark .abg-dossier-alert-title{color:#FCA5A5}",
      ".abg-dossier-alert-text{font:600 11.5px/1.45 var(--f);color:#7F1D1D}",
      "body.dark .abg-dossier-alert-text{color:#FECACA}",
      ".abg-dossier-section{margin-bottom:14px;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px 14px}",
      ".abg-dossier-sec-h{display:flex;align-items:center;gap:6px;font:800 12px var(--f);text-transform:uppercase;letter-spacing:.04em;color:var(--tl);margin-bottom:6px}",
      ".abg-dossier-sec-h svg{width:13px;height:13px}",
      ".abg-dossier-sec-p{font:500 12.5px/1.55 var(--f);color:var(--ink)}",
      ".abg-dossier-section.pearls{background:var(--tls);border-color:var(--tl)}",
      ".abg-dossier-section.pearls .abg-dossier-sec-h{color:var(--tl)}",
      ".abg-dossier-regimens{display:flex;flex-direction:column;gap:8px}",
      ".abg-dossier-reg-item{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:8px 10px}",
      ".abg-dossier-reg-ind{font:700 12px var(--f);color:var(--ink);margin-bottom:2px}",
      ".abg-dossier-reg-drug{font:500 11.5px/1.4 var(--f);color:#047857}",
      "body.dark .abg-dossier-reg-drug{color:#34D399}",
      ".abg-dossier-reg-drug b{font-weight:700}",
      ".abg-dossier-reg-alt{font:500 11px/1.4 var(--f);color:var(--mut);margin-top:2px}",
      ".abg-dossier-reg-alt b{font-weight:700}",
      ".abg-dossier-actions{display:flex;gap:10px;margin-top:16px}",
      ".abg-dossier-btn-isolate{flex:1;border:1px solid var(--tl);background:var(--tls);color:var(--tl);font:700 13px var(--f);padding:11px 12px;border-radius:11px;cursor:pointer}",
      ".abg-dossier-btn-done{flex:1;border:none;background:var(--tl);color:#fff;font:700 13px var(--f);padding:11px 12px;border-radius:11px;cursor:pointer}",
      ".abg-dossier-head.g-drug{background:linear-gradient(135deg,#0F766E 0%,#115E59 100%)}",
      ".abg-multi-molecules{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin:6px 0 12px}",
      ".abg-multi-lbl{font:700 11px var(--f);color:var(--mut);display:block;margin-bottom:6px}",
      ".abg-multi-btns{display:flex;flex-wrap:wrap;gap:6px}",
      ".abg-multi-btn{display:inline-flex;align-items:center;gap:5px;background:var(--panel);border:1px solid var(--line);color:var(--tl);font:600 12px var(--f);padding:5px 9px;border-radius:7px;cursor:pointer}",
      ".abg-multi-btn:active{background:var(--tls)}",
      ".abg-multi-btn svg{width:12px;height:12px}",
      ".abg-cov-group-lbl{font:700 11.5px var(--f);color:var(--mut);margin:8px 0 4px}",
      /* Hero CTA Buttons */
      ".abg-know-more-hero{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;background:linear-gradient(135deg,#0F766E 0%,#115E59 100%);color:#fff;font:700 13px var(--f);padding:11px 14px;border:none;border-radius:12px;margin:8px 0;cursor:pointer;box-shadow:0 3px 10px rgba(15,118,110,.25);transition:transform .15s,opacity .15s,background-color .15s,color .15s,border-color .15s}",
      ".abg-know-more-hero:active{transform:scale(.98);filter:brightness(.95)}",
      ".abg-know-more-hero svg{width:15px;height:15px}",
      ".abg-dossier-hero-btn{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;background:linear-gradient(135deg,#2563EB 0%,#1D4ED8 100%);color:#fff;font:700 13px var(--f);padding:11px 14px;border:none;border-radius:12px;margin:8px 0;cursor:pointer;box-shadow:0 3px 10px rgba(37,99,235,.25);transition:transform .15s,opacity .15s,background-color .15s,color .15s,border-color .15s}",
      ".abg-dossier-hero-btn:active{transform:scale(.98);filter:brightness(.95)}",
      ".abg-dossier-hero-btn svg{width:15px;height:15px}",
      /* Cell Action Modal */
      ".abg-cell-action-card{background:var(--panel);border-radius:24px 24px 0 0;padding:12px 20px calc(24px + env(safe-area-inset-bottom));max-height:80vh;display:flex;flex-direction:column;transform:translateY(100%);transition:transform .24s cubic-bezier(.16,1,.3,1);box-shadow:0 -12px 36px rgba(0,0,0,.3)}",
      ".abg-modal-sheet.on .abg-cell-action-card{transform:translateY(0)}",
      ".abg-cell-action-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}",
      ".abg-cell-action-title{font:800 16px var(--f);color:var(--ink)}",
      ".abg-cell-banner{padding:10px 12px;border-radius:12px;font:700 12.5px/1.4 var(--f);margin-bottom:14px;display:flex;align-items:center;gap:8px}",
      ".abg-cell-banner.on{background:#ECFDF5;border:1px solid #10B981;color:#047857}",
      "body.dark .abg-cell-banner.on{background:#064E3B;border-color:#059669;color:#6EE7B7}",
      ".abg-cell-banner.part{background:#FFFBEB;border:1px solid #F59E0B;color:#B45309}",
      "body.dark .abg-cell-banner.part{background:#78350F;border-color:#D97706;color:#FDE68A}",
      ".abg-cell-banner.no{background:#FEF2F2;border:1px solid #EF4444;color:#B91C1C}",
      "body.dark .abg-cell-banner.no{background:#7F1D1D;border-color:#DC2626;color:#FCA5A5}",
      ".abg-cell-banner svg{width:15px;height:15px;flex:none}",
      ".abg-cell-actions{display:flex;flex-direction:column;gap:9px}",
      ".abg-cell-btn-dossier{display:flex;align-items:center;justify-content:center;gap:7px;background:linear-gradient(135deg,#2563EB 0%,#1D4ED8 100%);color:#fff;font:700 13px var(--f);padding:11px 14px;border:none;border-radius:11px;cursor:pointer;box-shadow:0 2px 8px rgba(37,99,235,.2)}",
      ".abg-cell-btn-dossier:active{transform:scale(.98);filter:brightness(.95)}",
      ".abg-cell-btn-dossier svg{width:15px;height:15px}",
      ".abg-cell-btn-drug{display:flex;align-items:center;justify-content:center;gap:7px;background:linear-gradient(135deg,#0F766E 0%,#115E59 100%);color:#fff;font:700 13px var(--f);padding:11px 14px;border:none;border-radius:11px;cursor:pointer;box-shadow:0 2px 8px rgba(15,118,110,.2)}",
      ".abg-cell-btn-drug:active{transform:scale(.98);filter:brightness(.95)}",
      ".abg-cell-btn-drug svg{width:15px;height:15px}",
      /* Resistance View */
      ".abg-srcbar{display:flex;align-items:center;gap:10px;margin-bottom:12px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px 12px}",
      ".abg-srclab{font:800 11px var(--f);text-transform:uppercase;letter-spacing:.06em;color:var(--mut);display:flex;align-items:center;gap:5px}",
      ".abg-srclab-ic svg{width:14px;height:14px;color:var(--tl)}",
      ".abg-srcsel{flex:1;border:none;background:none;color:var(--ink);font:700 13px var(--f);padding:4px 0;outline:none;cursor:pointer}",
      ".abg-warn{font:500 12px/1.5 var(--f);color:var(--ink);background:#FEF3C7;border:1px solid #F59E0B;border-radius:12px;padding:10px 12px;margin-bottom:12px}",
      "body.dark .abg-warn{background:#3a2e0a;border-color:#a3791d;color:#f5e6bd}",
      ".abg-warn b{color:#B45309}body.dark .abg-warn b{color:#fbbf24}",
      ".abg-oc{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px;margin-bottom:12px;box-shadow:0 2px 8px rgba(0,0,0,.02)}",
      ".abg-oc-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding-bottom:8px;margin-bottom:6px;border-bottom:1px solid var(--line)}",
      ".abg-oc-n{font:800 15px var(--f);font-style:italic;color:var(--ink)}",
      ".abg-oc-m{font:600 10.5px var(--f);color:var(--mut);white-space:nowrap}",
      ".abg-dr{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 0}",
      ".abg-dr-n{font:600 13px var(--f);color:var(--ink)}",
      ".abg-dr-v{display:inline-flex;align-items:center;gap:7px;flex-shrink:0}",
      ".abg-dr-q{font:600 11.5px var(--f);color:var(--mut);text-align:right;max-width:58%}",
      ".abg-pill{font:800 12px var(--f);color:#fff;padding:3px 9px;border-radius:999px;min-width:52px;text-align:center}",
      ".su4{background:#047857}.su3{background:#65a30d}.su2{background:#D97706}.su1{background:#EA580C}.su0{background:#B91C1C}",
      ".abg-trend{font:800 10px var(--f);padding:1px 4px;border-radius:5px}",
      ".abg-trend.up{color:#047857;background:rgba(4,120,87,.12)}",
      ".abg-trend.down{color:#B91C1C;background:rgba(185,28,28,.12)}",
      ".abg-dr-note{font:500 11px/1.4 var(--f);color:var(--mut);padding:0 0 4px 2px}",
      ".abg-prov{font-style:normal;color:var(--tl);font-size:11px;opacity:.65;margin-left:3px}",
      ".abg-dr-prov{cursor:pointer}",
      ".abg-legend.heat .hs{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;margin-right:5px}",
      ".abg-oc-n-btn{display:inline-flex;align-items:center;gap:8px;border:none;background:none;padding:0;cursor:pointer;text-align:left}",
      ".abg-oc-badge{display:inline-flex;align-items:center;gap:3px;font:700 10px var(--f);background:rgba(37,99,235,.12);color:#2563EB;padding:2px 7px;border-radius:6px}",
      ".abg-oc-badge svg{width:10px;height:10px}",
      "body.dark .abg-oc-badge{background:rgba(59,130,246,.25);color:#93C5FD}",
      ".abg-dr-n-btn{display:inline-flex;align-items:center;gap:4px;border:none;background:none;padding:0;cursor:pointer;text-align:left;font:600 13px var(--f);color:var(--ink)}",
      ".abg-dr-n-btn:active{color:var(--tl)}",
      ".abg-dr-link-arrow{font-size:10px;color:var(--tl);font-weight:700;opacity:.65}",
      /* System Toasts & Rotate Hint */
      ".abg-toast{position:fixed;left:50%;bottom:40px;transform:translateX(-50%) translateY(10px);background:#0F172A;color:#fff;font:600 13px var(--f);padding:11px 18px;border-radius:12px;z-index:970;opacity:0;transition:.2s;pointer-events:none;max-width:88vw;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.3)}",
      ".abg-toast.on{opacity:1;transform:translateX(-50%)}",
      /* Rotate Hint — iOS notification style */
      ".abg-rotate{flex:none;display:flex;align-items:center;justify-content:center;gap:8px;padding:9px 16px calc(9px + env(safe-area-inset-bottom));background:#1C1C1E;color:rgba(255,255,255,.92);font:600 13px/1 -apple-system,BlinkMacSystemFont,var(--f);opacity:0;transition:opacity .3s ease;cursor:pointer;-webkit-tap-highlight-color:transparent}",
      ".abg-rotate.on{opacity:1}",
      ".abg-subttl.abg-subttl-msg{color:var(--tl);text-transform:none;letter-spacing:0}",
      ".abg-rotate-ic{display:flex;align-items:center}.abg-rotate-ic svg{width:15px;height:15px;opacity:.7}",
      ".abg-rotate-tx{white-space:nowrap;letter-spacing:-.01em}",
      /* Drug DB Overlay Integration */
      ".db-overlay{position:fixed;inset:0;z-index:1000!important;background:var(--paper,#f7f7f5);display:none;flex-direction:column;overflow:hidden}",
      ".db-overlay.on{display:flex!important;z-index:1000!important}",
      ".abg-sum:empty{display:none}",
      /* ---- Redesign (flag smd_abg_pro, 2026-09-27): one quiet theme on the app's own tokens
         (--paper, --panel, --ink, --line, --teal and the status colours), so it follows the chosen
         theme, light and dark. Hairlines instead of shadows, sentence case, 8-10px radii, no gradients.
         --panel, --ink and --line are inherited from the page instead of the overlay's own copies. */
      ".abg.abg-pro,body.dark .abg.abg-pro{--bg:var(--paper,#f6f7f5);--panel:inherit;--ink:inherit;--line:inherit;--mut:var(--slate-soft,#5a7184);--ink2:var(--slate,#2d4356);--tl:var(--teal,#0e6e63);--tls:var(--teal-soft,#e3f1ee);--f:var(--sans,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif);--track:color-mix(in srgb,var(--ink) 7%,transparent)}",
      ".abg.abg-pro{--h5b:#d4eedd;--h5f:#13502b;--h5s:#2f8f5b;--h4b:#e7f1cc;--h4f:#3c5a0e;--h4s:#7ea428;--h3b:#fbefc1;--h3f:#664705;--h3s:#d4a21a;--h2b:#fbdcc4;--h2f:#77300c;--h2s:#e07b33;--h1b:#f7cfd3;--h1f:#7c1522;--h1s:#c24141;--on-b:#d6ede5;--on-f:#0f5b45;--no-b:#fdf0ef;--no-f:#c0281d}",
      "body.dark .abg.abg-pro{--h5b:#123524;--h5f:#8ae0ab;--h5s:#3fae72;--h4b:#25320f;--h4f:#c4e27d;--h4s:#8fb536;--h3b:#3a2f09;--h3f:#f2d36d;--h3s:#d9a92a;--h2b:#3d200d;--h2f:#f6ab74;--h2s:#e58644;--h1b:#43151d;--h1f:#f59ea9;--h1s:#d65a61;--on-b:#10352b;--on-f:#86dcc0;--no-b:#2c1619;--no-f:#f4877d}",
      ".abg-pro{font-family:var(--f)}",
      ".abg-pro :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline:2px solid var(--tl);outline-offset:2px}.abg-pro button:focus:not(:focus-visible){outline:none}",
      ".abg-pro .abg-top,body.dark .abg-pro .abg-top{background:var(--panel);-webkit-backdrop-filter:none;backdrop-filter:none;padding:calc(10px + env(safe-area-inset-top)) 12px 10px;gap:8px}",
      ".abg-pro .abg-back{background:none;color:var(--tl);font:600 15px var(--f);padding:6px 4px;border-radius:6px;min-width:64px;justify-content:flex-start}.abg-pro .abg-back:active{background:none;color:var(--tl);opacity:.6;transform:none}",
      ".abg-pro .abg-ttl{font:600 16px/1.2 var(--f);letter-spacing:-.01em}.abg-pro .abg-subttl{font:500 11.5px var(--f);text-transform:none;letter-spacing:0;margin-top:2px}",
      ".abg-pro .abg-reset-btn{background:none;color:var(--tl);font:500 15px var(--f);padding:6px 4px;min-width:64px;text-align:right}.abg-pro .abg-reset-btn:active{background:none;opacity:.6}",
      ".abg-pro .abg-tabs,body.dark .abg-pro .abg-tabs{margin:10px 16px 2px;padding:2px;gap:2px;background:var(--track);border-radius:9px;box-shadow:none}",
      ".abg-pro .abg-tab{min-height:32px;padding:6px 8px;border-radius:7px;font:600 13px var(--f);color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background .15s,color .15s}",
      ".abg-pro .abg-tab.on{background:var(--panel);color:var(--ink);box-shadow:0 1px 2px rgba(15,23,42,.1),0 0 0 .5px rgba(15,23,42,.05)}",
      "body.dark .abg-pro .abg-tab.on{background:color-mix(in srgb,var(--ink) 14%,var(--panel));color:var(--ink);box-shadow:none}",
      ".abg-pro .abg-body{padding:12px 16px calc(32px + env(safe-area-inset-bottom))}",
      ".abg-pro .abg-search-box{border-radius:8px;padding:9px 11px;box-shadow:none}.abg-pro .abg-search-box:focus-within{border-color:color-mix(in srgb,var(--ink) 32%,var(--line));box-shadow:none}",
      ".abg-pro .abg-search-input{font:500 14px var(--f)}",
      ".abg-pro .abg-filter-pills{scrollbar-width:none;padding-bottom:0}.abg-pro .abg-filter-pill{border-radius:8px;padding:6px 11px;font:600 12.5px var(--f);color:var(--ink2);min-height:32px}",
      ".abg-pro .abg-filter-pill.active{background:var(--tls);border-color:color-mix(in srgb,var(--tl) 42%,transparent);color:var(--tl);box-shadow:none}.abg-pro .abg-filter-pill:active{transform:none}",
      ".abg-pro .abg-note{background:none;border:0;padding:0 2px;margin:2px 0 10px;font:500 12.5px/1.5 var(--f);color:var(--mut)}",
      ".abg-pro .abg-sum{background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:none;padding:12px 14px}",
      ".abg-pro .abg-clear{background:var(--track);color:var(--ink)}.abg-pro .abg-cls-badge,body.dark .abg-pro .abg-cls-badge{background:var(--tls);color:var(--tl);border-radius:4px;letter-spacing:.02em}",
      ".abg-pro .abg-sum-title-text{font:600 16px/1.3 var(--f)}.abg-pro .abg-sum-note,.abg-pro .abg-sum-pathogen-card{border-radius:8px}",
      ".abg-pro .abg-scroll{border-radius:10px;box-shadow:none}.abg-pro .abg-grid{font:600 11px var(--f)}",
      // Organism headings break between words only: "Streptococci" and "aeruginosa" were split mid-word ("Streptoc / occi")
      // because the column was capped at 74 px and break-word was on. The column now widens to its longest word.
      ".abg-pro .abg-ch{max-width:none}.abg-pro .abg-ch-btn{word-break:normal;overflow-wrap:normal;hyphens:none}",
      ".abg-pro .abg-rowh{box-shadow:var(--abg-rh-in,0 0 0 transparent),var(--abg-sh-x,0 0 0 transparent);border-right:1px solid var(--line)}.abg-pro .abg-corner{font:600 11.5px var(--f);text-transform:none;letter-spacing:0}",
      ".abg-pro .abg-cls{font:600 9.5px var(--f);color:var(--mut);letter-spacing:.04em}.abg-pro .abg-agent-btn{font:600 12.5px/1.25 var(--f)}",
      ".abg-pro .abg-drug-link-btn{background:none;color:var(--mut)}.abg-pro .abg-drug-link-btn:active{background:var(--track);color:var(--tl);transform:none}.abg-pro .abg-link-arrow{display:none}",
      ".abg.abg-pro .abg-gh{background:var(--panel);color:var(--ink2);font:600 11px var(--f);text-transform:none;letter-spacing:0;border-top:3px solid var(--gc,var(--line));border-bottom:1px solid var(--line)}",
      ".abg-pro .g-gpc{--gc:#3867d6}.abg-pro .g-entero{--gc:#c0392b}.abg-pro .g-gneg{--gc:#9b2c2c}.abg-pro .g-nonferm{--gc:#d0661f}.abg-pro .g-fast{--gc:#7d4bc2}.abg-pro .g-ana{--gc:#8d6e2c}.abg-pro .g-aty{--gc:#56657a}",
      ".abg.abg-pro .abg-ch{background:var(--panel)}.abg-pro .abg-ch-btn{font:600 10px/1.2 var(--f)}.abg-pro .abg-ch-btn:active{color:var(--tl)}@media (hover:hover) and (pointer:fine){.abg-pro .abg-ch-btn:hover{color:var(--tl)}}",
      ".abg-pro .abg-cell:active{transform:none;opacity:.7}",
      ".abg-pro .abg-cell.on,body.dark .abg-pro .abg-cell.on{background:var(--on-b);color:var(--on-f)}",
      ".abg-pro .abg-cell.part,body.dark .abg-pro .abg-cell.part{background:var(--h3b);color:var(--h3f)}.abg-pro .abg-cell.part .abg-cell-sym,body.dark .abg-pro .abg-cell.part .abg-cell-sym{color:var(--h3f);font-size:12px}",
      // Not covered reads as a red cross (owner 2026-10-16), so "no" is as clear as "yes"; the cell stays white so the
      // green "covered" blocks still read as the pattern.
      ".abg-pro .abg-cell.no{background:var(--panel);opacity:1}.abg-pro .abg-cell.no .abg-cell-sym{color:var(--no-f);font-size:13px;font-weight:800}",
      ".abg-pro .abg-cell.part .abg-cell-sym,body.dark .abg-pro .abg-cell.part .abg-cell-sym{font-size:15px;line-height:1}",
      ".abg-pro .abg-drow.sel .abg-rowh{background:var(--tls)}.abg-pro .abg-cell.hit{box-shadow:inset 0 0 0 2px var(--tl)}",
      ".abg-pro .abg-legend{font:500 11.5px var(--f)}.abg-pro .abg-legend .sw.on{background:var(--on-b);border-color:color-mix(in srgb,var(--on-f) 30%,transparent)}.abg-pro .abg-legend .sw.part{background:var(--h3b);border-color:color-mix(in srgb,var(--h3f) 30%,transparent)}.abg-pro .abg-legend .sw.no{background:var(--no-b);border-color:color-mix(in srgb,var(--no-f) 35%,transparent)}",
      ".abg-pro .abg-src{font:500 11px var(--f);margin-left:0;flex-basis:100%}",
      ".abg-pro .abg-empty-filter{border-radius:10px}.abg-pro .abg-reset-filter-btn{border-radius:8px;font:600 13px var(--f);padding:8px 14px}",
      ".abg-pro .abg-modal-sheet{background:rgba(15,23,42,.36);-webkit-backdrop-filter:none;backdrop-filter:none}",
      ".abg-pro .abg-picker-card,.abg-pro .abg-dossier-card,.abg-pro .abg-cell-action-card{border-radius:16px 16px 0 0;box-shadow:0 -10px 30px rgba(15,23,42,.16)}",
      // iPad: the organism, drug and cell sheets are a centred card, not a strip across a 1,366 px screen, and they never
      // grow past the screen (dvh where supported; the page zoom on tablets is 1.0 since 2026-10-16, home.js autoFitD).
      "@media (min-width:760px){.abg-pro .abg-picker-card,.abg-pro .abg-dossier-card,.abg-pro .abg-cell-action-card{width:min(760px,100%);margin:0 auto;max-height:min(88vh,88dvh)}}",
      ".abg-pro .abg-picker-title,.abg-pro .abg-cell-action-title{font:600 17px var(--f)}.abg-pro .abg-picker-close{background:var(--track)}.abg-pro .abg-picker-item{border-radius:8px;background:var(--panel);font:600 13.5px var(--f)}",
      ".abg.abg-pro .abg-dossier-head{background:var(--panel);color:var(--ink);border-top:3px solid var(--gc,var(--tl));border-bottom:1px solid var(--line);border-radius:0;margin-top:6px}",
      ".abg-pro .abg-dossier-badge{background:var(--tls);color:var(--tl);border-radius:4px;letter-spacing:.02em}.abg-pro .abg-dossier-gram{color:var(--mut);opacity:1}",
      ".abg-pro .abg-dossier-meta{flex-wrap:wrap;padding-right:40px}.abg.abg-pro .abg-dossier-head.g-drug{border-top:0}.abg-pro .abg-dossier-sec-h svg,.abg-pro .abg-tag-info{display:none}",
      ".abg-pro .abg-dossier-title{font:600 17px/1.3 var(--f)}.abg-pro .abg-dossier-close{background:var(--track);color:var(--ink)}",
      ".abg-pro .abg-dossier-section,.abg-pro .abg-dossier-section.pearls{background:none;border:0;border-top:1px solid var(--line);border-radius:0;padding:12px 0;margin:0}",
      ".abg-pro .abg-dossier-sec-h,.abg-pro .abg-dossier-section.pearls .abg-dossier-sec-h{font:600 12.5px var(--f);text-transform:none;letter-spacing:0;color:var(--ink2)}.abg-pro .abg-dossier-sec-h svg{color:var(--mut)}",
      ".abg-pro .abg-dossier-sec-p{font:500 13px/1.55 var(--f)}.abg-pro .abg-dossier-reg-item{border-radius:8px}.abg-pro .abg-dossier-reg-drug,body.dark .abg-pro .abg-dossier-reg-drug{color:var(--ink)}",
      ".abg-pro .abg-dossier-alert,body.dark .abg-pro .abg-dossier-alert,.abg-pro .abg-sum-pathogen-intrinsic,body.dark .abg-pro .abg-sum-pathogen-intrinsic{background:var(--red-bg,#fbe7e9);border-color:var(--red-line,#efa9b1);border-radius:8px}",
      ".abg-pro .abg-dossier-alert-title,body.dark .abg-pro .abg-dossier-alert-title,.abg-pro .abg-sum-pathogen-intrinsic,body.dark .abg-pro .abg-sum-pathogen-intrinsic{color:var(--red,#ab1c2c)}.abg-pro .abg-dossier-alert-text,body.dark .abg-pro .abg-dossier-alert-text{color:var(--ink)}",
      ".abg-pro .abg-know-more-hero,.abg-pro .abg-dossier-hero-btn,.abg-pro .abg-cell-btn-dossier,.abg-pro .abg-cell-btn-drug{background:var(--panel);color:var(--ink);border:1px solid var(--line);box-shadow:none;border-radius:8px;font:600 13.5px var(--f);min-height:42px}",
      ".abg-pro .abg-know-more-hero{background:var(--tl);border-color:var(--tl);color:#fff}",
      // Dark mode: --tl is a pale blue there, and white on it could not be read.
      "body:is(.dark,.v3-dark) .abg-pro .abg-know-more-hero{color:#0b1420}",
      ".abg-pro .abg-know-more-hero:active,.abg-pro .abg-dossier-hero-btn:active,.abg-pro .abg-cell-btn-dossier:active,.abg-pro .abg-cell-btn-drug:active{transform:none;filter:none;opacity:.8}",
      ".abg-pro .abg-dossier-btn-isolate{background:var(--panel);border:1px solid var(--line);color:var(--ink);border-radius:8px;font:600 13.5px var(--f)}.abg-pro .abg-dossier-btn-done{background:var(--tl);border-radius:8px;font:600 13.5px var(--f)}",
      ".abg-pro .abg-multi-molecules{border-radius:8px}.abg-pro .abg-multi-btn{border-radius:6px;color:var(--ink)}",
      ".abg-pro .abg-tags em{border-radius:6px;font:600 12px var(--f);background:var(--panel);border-color:var(--line);color:var(--ink)}",
      ".abg-pro .abg-tags em.rel,body.dark .abg-pro .abg-tags em.rel{background:var(--panel);border-color:var(--green-line,#aedcc1);color:var(--green,#1c7a4a)}",
      ".abg-pro .abg-tags em.part,body.dark .abg-pro .abg-tags em.part{background:var(--panel);border-color:var(--yellow-line,#f0d49b);color:var(--yellow,#92620a)}",
      ".abg-pro .abg-cell-banner{border-radius:8px;font:600 13px/1.4 var(--f)}",
      ".abg-pro .abg-cell-banner.on,body.dark .abg-pro .abg-cell-banner.on{background:var(--green-bg,#e7f5ec);border-color:var(--green-line,#aedcc1);color:var(--green,#1c7a4a)}",
      ".abg-pro .abg-cell-banner.part,body.dark .abg-pro .abg-cell-banner.part{background:var(--yellow-bg,#fdf2de);border-color:var(--yellow-line,#f0d49b);color:var(--yellow,#92620a)}",
      ".abg-pro .abg-cell-banner.no,body.dark .abg-pro .abg-cell-banner.no{background:var(--red-bg,#fbe7e9);border-color:var(--red-line,#efa9b1);color:var(--red,#ab1c2c)}",
      ".abg-pro .abg-toast{border-radius:10px;font:600 13px var(--f)}",
      /* Drug sheet (2026-12-07, owner pick): reference-book type + coverage dial */
      ".abg-pro .abg-ds{border-radius:20px 20px 0 0}",
      ".abg-pro .abg-ds-head{position:relative;padding:8px 22px 14px;flex:none}",
      ".abg-pro .abg-ds-head .abg-dossier-close{top:4px;right:14px;width:30px;height:30px}",
      ".abg-ds-title{font:600 26px/1.12 'New York',ui-serif,Georgia,serif;letter-spacing:-.015em;color:var(--ink);padding-right:44px;text-wrap:balance}",
      ".abg-ds-sub{font:500 14px/1.35 var(--f);color:var(--mut);margin-top:4px}",
      ".abg-pro .abg-ds-body{padding:0 22px calc(20px + env(safe-area-inset-bottom))}",
      ".abg-ds-dial{position:relative;width:220px;height:220px;margin:6px auto 0}.abg-ds-dial svg{width:100%;height:100%;overflow:visible}",
      ".abg-ds-dial path{fill:var(--track);transform-origin:100px 100px;animation:abgDsSeg .55s cubic-bezier(.16,1,.3,1) both;animation-delay:calc(var(--i) * 18ms)}",
      ".abg-ds-dial path.on{fill:var(--on-f,#1c7a4a)}.abg-ds-dial path.part{fill:var(--h3s,#d4a21a)}",
      ".abg-ds-dial path.rim{fill:none;stroke:var(--gc,var(--line));stroke-width:2.5;stroke-linecap:round;animation:none;opacity:.85}",
      ".abg-ds-ctr{position:absolute;inset:0;display:grid;place-content:center;text-align:center;pointer-events:none}",
      ".abg-ds-ctr b{font:600 50px/1 'New York',ui-serif,Georgia,serif;letter-spacing:-.03em;color:var(--ink);font-variant-numeric:lining-nums tabular-nums}.abg-ds-ctr b small{font-size:20px;color:var(--mut);font-weight:500;letter-spacing:0}",
      ".abg-ds-ctr span{font:500 12px var(--f);color:var(--mut);margin-top:6px}",
      ".abg-ds-legend{display:flex;justify-content:center;gap:16px;font:500 12px var(--f);color:var(--mut);margin:8px 0 4px}",
      ".abg-ds-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:6px;vertical-align:-1px;background:var(--on-f)}.abg-ds-legend i.part{background:var(--h3s)}.abg-ds-legend i.no{background:var(--track)}",
      ".abg-ds-note{margin:16px 0 0;padding-top:16px;border-top:1px solid var(--line);font:italic 400 16.5px/1.5 'New York',ui-serif,Georgia,serif;color:var(--ink);max-width:65ch}",
      ".abg-ds-fams{margin-top:16px;padding-top:16px;border-top:1px solid var(--line)}",
      ".abg-ds-h{font:600 13px var(--f);color:var(--ink);margin-bottom:4px;display:flex;align-items:baseline;justify-content:space-between;gap:8px}.abg-ds-h span{font:500 12px var(--f);color:var(--mut)}",
      ".abg-ds-fams dl{margin:0}.abg-ds-fams dl>div{display:grid;grid-template-columns:116px minmax(0,1fr);gap:10px;padding:10px 0;border-bottom:1px solid color-mix(in srgb,var(--line) 65%,transparent);animation:abgDsIn .45s cubic-bezier(.16,1,.3,1) both;animation-delay:calc(var(--gi) * 45ms + 150ms)}",
      ".abg-ds-fams dt,.abg-pro .abg-ds-fams dt{font:500 12px/1.35 var(--f);overflow-wrap:anywhere;color:var(--mut);background:none;padding-top:5px;display:flex;gap:7px}",
      ".abg-ds-fams dt:before{content:'';width:6px;height:6px;border-radius:50%;background:var(--gc,var(--line));margin-top:5px;flex:none}",
      ".abg-ds-fams dd{margin:0;font:400 15.5px/1.5 var(--f)}",
      ".abg-ds-o{display:inline;border:0;background:none;padding:4px 0;margin:0;font:inherit;color:var(--ink);cursor:pointer;white-space:nowrap;border-radius:4px;-webkit-tap-highlight-color:transparent}",
      ".abg-ds-o.on{font-weight:600}.abg-ds-o.part{color:var(--h3f,#664705);font-weight:500}.abg-ds-o.part:after{content:' (variable)';font-size:12px;font-weight:400}",
      ".abg-ds-o.no{color:var(--mut);opacity:.75;text-decoration:line-through;text-decoration-color:color-mix(in srgb,var(--no-f) 55%,transparent);text-decoration-thickness:1.5px}",
      ".abg-ds-o:active{background:var(--track)}.abg-ds-sep{font-style:normal;color:var(--line);padding:0 6px}",
      ".abg-ds-db{margin-top:18px;display:flex;flex-direction:column;gap:8px}",
      ".abg-ds-row{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:52px;padding:0 16px;border:0;border-radius:12px;background:var(--ink);color:var(--panel,#fff);font:600 15px var(--f);text-align:left;cursor:pointer;transition:transform .16s cubic-bezier(.16,1,.3,1)}",
      ".abg-ds-row:active{transform:scale(.98)}.abg-chev{width:16px;height:16px;flex:none;opacity:.7}",
      ".abg-pro .abg-ds .abg-dossier-actions{margin-top:8px}.abg-pro .abg-ds .abg-dossier-btn-isolate{min-height:50px;border-radius:12px;font:600 15px var(--f)}",
      "@keyframes abgDsSeg{from{opacity:0;transform:scale(.86) rotate(-8deg)}}",
      "@keyframes abgDsIn{from{opacity:0;transform:translateY(6px)}}",
      "@media (prefers-reduced-motion:reduce){.abg-ds-dial path,.abg-ds-fams dl>div{animation:none}.abg-ds-row{transition:none}}",
      /* Blue Smoke theme (owner 2026-12-07): #101820 #2D3E50 #7C8EA3 #D8E1EA #F7FAFC. Coverage green/amber/red keep their clinical meaning. */
      "html #abgOverlay.abg-pro.abg:not(#_){--bg:#F7FAFC;--panel:#FFFFFF;--ink:#101820;--ink2:#2D3E50;--mut:#56687D;--line:#D8E1EA;--tl:#2D3E50;--tls:#E4EBF2;--track:#E9EEF3;--teal:#2D3E50;--on-f:#2E7650;--on-b:#E3EFE7;--h3s:#B98A2A;--h3f:#7A5A14;--h3b:#F5ECD7;--no-f:#B4413A;background:#F7FAFC!important;color:#101820}",
      "html body.dark #abgOverlay.abg-pro.abg:not(#_){--bg:#101820;--panel:#16212C;--ink:#F7FAFC;--ink2:#D8E1EA;--mut:#93A3B6;--line:#2D3E50;--tl:#BCCBDB;--tls:#22303F;--track:#22303F;--teal:#BCCBDB;--on-f:#5E9A73;--on-b:#1C2E25;--h3s:#B8924A;--h3f:#D9B877;--h3b:#2E2618;--no-f:#C96A60;background:#101820!important;color:#F7FAFC;color-scheme:dark}",
      "#abgOverlay.abg-pro .abg-top,#abgOverlay.abg-pro .abg-tabs,#abgOverlay.abg-pro .abg-search-box,#abgOverlay.abg-pro .abg-filter-pill,#abgOverlay.abg-pro .abg-note{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-top{background:var(--bg)!important;border-color:var(--line)!important;box-shadow:none!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-search-box,html #abgOverlay.abg-pro.abg:not(#_) .abg-filter-pill{background:var(--panel)!important;border-color:var(--line)!important;box-shadow:none!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-tabs{background:var(--track)!important;border-color:transparent!important;box-shadow:none!important}html #abgOverlay.abg-pro.abg:not(#_) .abg-tab.on{background:var(--panel)!important;color:var(--ink)!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-filter-pill.active{background:var(--ink)!important;color:var(--bg)!important;border-color:var(--ink)!important}",
      "#abgOverlay.abg-pro .abg-modal-sheet{background:rgba(16,24,32,.42)}body.dark #abgOverlay.abg-pro .abg-modal-sheet{background:rgba(0,0,0,.55)}",
      "body.dark #abgOverlay.abg-pro .abg-dossier-card{box-shadow:0 -1px 0 #2D3E50,0 -16px 40px rgba(0,0,0,.5)}",
      "#abgOverlay.abg-pro ::selection{background:#D8E1EA;color:#101820}",
      /* Spectrum grid restyle (2026-12-07): same table and scrolling; no vertical rules, coverage drawn as tiles, serif drug names */
      "#abgOverlay.abg-pro .abg-scroll{border:0;border-radius:14px;background:var(--panel);box-shadow:0 1px 2px rgba(15,23,42,.05),0 8px 24px -12px rgba(15,23,42,.12)}",
      "#abgOverlay.abg-pro .abg-grid td,#abgOverlay.abg-pro .abg-grid th{border-right:0;border-bottom:1px solid color-mix(in srgb,var(--line) 70%,transparent)}",
      "#abgOverlay.abg-pro .abg-rowh{border-right:1px solid var(--line);padding:9px 12px 9px 14px}",
      "#abgOverlay.abg-pro .abg-cls{display:block;font:600 11px/1.3 var(--f);text-transform:none;letter-spacing:0;color:var(--mut);margin-bottom:2px}",
      "#abgOverlay.abg-pro .abg-agent-btn{font:500 15px/1.25 'New York',ui-serif,Georgia,serif;letter-spacing:-.005em;color:var(--ink);text-align:left}",
      "#abgOverlay.abg-pro .abg-corner{font:500 12px var(--f);color:var(--mut)}",
      "#abgOverlay.abg-pro .abg-gh{font:600 11.5px var(--f);color:var(--ink2);border-top:0;box-shadow:inset 0 3px 0 var(--gc,var(--line))}",
      "#abgOverlay.abg-pro .abg-ch-btn{font:600 10.5px/1.2 var(--f);color:var(--ink2)}",
      "#abgOverlay.abg-pro .abg-cell,#abgOverlay.abg-pro .abg-cell.on,#abgOverlay.abg-pro .abg-cell.part,#abgOverlay.abg-pro .abg-cell.no{background:transparent;padding:4px 3px;height:40px}",
      "#abgOverlay.abg-pro .abg-cell .abg-cell-sym{display:grid;place-items:center;width:34px;height:26px;margin:0 auto;border-radius:7px;transition:transform .12s cubic-bezier(.23,1,.32,1)}",
      "#abgOverlay.abg-pro .abg-cell.on .abg-cell-sym{background:var(--on-f);color:var(--panel,#fff)}#abgOverlay.abg-pro .abg-cell.on .abg-mk{width:13px;height:13px}",
      "#abgOverlay.abg-pro .abg-cell.part .abg-cell-sym{background:linear-gradient(to top,var(--h3s) 50%,var(--h3b) 50%)}#abgOverlay.abg-pro .abg-cell.part .abg-mk{display:none}",
      "#abgOverlay.abg-pro .abg-cell.no .abg-cell-sym{color:var(--no-f)}#abgOverlay.abg-pro .abg-cell.no .abg-mk{width:11px;height:11px;opacity:.7}",
      "#abgOverlay.abg-pro .abg-cell:active .abg-cell-sym{transform:scale(.88)}#abgOverlay.abg-pro .abg-cell:active{opacity:1}",
      "#abgOverlay.abg-pro .abg-cell.hit .abg-cell-sym{box-shadow:none}#abgOverlay.abg-pro .abg-cell.part.hit .abg-cell-sym{box-shadow:inset 0 0 0 1.75px var(--h3s)}",
      "#abgOverlay.abg-pro .abg-drow.sel .abg-rowh{background:color-mix(in srgb,var(--tl) 9%,var(--panel))}",
      "#abgOverlay.abg-pro .abg-legend .sw{border-radius:3px}#abgOverlay.abg-pro .abg-legend .sw.on{background:var(--on-f)}#abgOverlay.abg-pro .abg-legend .sw.part{background:linear-gradient(to top,var(--h3s) 50%,var(--h3b) 50%)}",
      "@media (prefers-reduced-motion:reduce){#abgOverlay.abg-pro .abg-cell .abg-cell-sym{transition:none}}",
      /* Header redesign (2026-12-07): iOS large title in serif, text tabs, underline search, family filters as a text scale */
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-top{display:grid;grid-template-columns:auto 1fr auto;align-items:center;padding:calc(6px + env(safe-area-inset-top)) 14px 4px;border-bottom:0!important}",
      "#abgOverlay.abg-pro .abg-back,#abgOverlay.abg-pro .abg-reset-btn{font:500 16px var(--f);color:var(--ink2);min-width:0;padding:8px 4px}",
      "#abgOverlay.abg-pro .abg-ttl-wrap{grid-row:2;grid-column:1/-1;text-align:left;padding:6px 6px 0}",
      "#abgOverlay.abg-pro .abg-ttl{font:600 34px/1.05 'New York',ui-serif,Georgia,serif;letter-spacing:-.02em;color:var(--ink)}",
      "#abgOverlay.abg-pro .abg-subttl{font:400 14px/1.4 var(--f);color:var(--mut);margin-top:6px;max-width:34ch}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-tabs{display:flex;justify-content:flex-start;gap:24px;margin:10px 0 0;padding:0 20px;background:var(--bg)!important;border-radius:0;border-bottom:1px solid var(--line)!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-tab,html #abgOverlay.abg-pro.abg:not(#_) .abg-tab.on{flex:none;background:none!important;box-shadow:none!important;border-radius:0;padding:12px 0 11px;min-height:0;font:500 15px var(--f);color:var(--mut)!important;transition:color .2s}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-tab.on{color:var(--ink)!important;font-weight:600;box-shadow:inset 0 -2px 0 var(--ink)!important}",
      "#abgOverlay.abg-pro .abg-body{padding-top:4px}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-search-box{background:none!important;border:0!important;border-bottom:1px solid var(--line)!important;border-radius:0;padding:12px 2px 10px;box-shadow:none!important}",
      "#abgOverlay.abg-pro .abg-search-box:focus-within{border-bottom-color:var(--ink)!important}#abgOverlay.abg-pro .abg-search-input{font:400 16px var(--f);color:var(--ink)}#abgOverlay.abg-pro .abg-search-input::placeholder{color:var(--mut)}",
      "#abgOverlay.abg-pro .abg-filter-pills{gap:20px;padding:12px 2px 2px}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-filter-pill,html #abgOverlay.abg-pro.abg:not(#_) .abg-filter-pill.active{background:none!important;border:0!important;box-shadow:none!important;border-radius:0;padding:4px 0 6px;min-height:0;font:500 14px var(--f);color:var(--mut)!important;gap:6px}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-filter-pill.active{color:var(--ink)!important;font-weight:600;box-shadow:inset 0 -2px 0 var(--ink)!important}",
      "#abgOverlay.abg-pro .abg-filter-pill .abg-dot{width:6px;height:6px}",
      "#abgOverlay.abg-pro .abg-note{display:none}",
      /* Grid cells as a printed dot matrix: filled dot = reliable, half dot = variable, small red cross = not active (owner 2026-10-16) */
      "#abgOverlay.abg-pro .abg-scroll{margin-top:14px;border-radius:0;box-shadow:none;background:none;border-top:1px solid var(--ink)}",
      "#abgOverlay.abg-pro .abg-grid{background:none}#abgOverlay.abg-pro .abg-rowh,#abgOverlay.abg-pro .abg-ch,#abgOverlay.abg-pro .abg-gh,#abgOverlay.abg-pro .abg-corner{background:var(--bg)!important}",
      "#abgOverlay.abg-pro .abg-rowh{border-right:0!important}",
      "#abgOverlay.abg-pro .abg-gh{box-shadow:none;text-align:left;font:600 11px var(--f);color:var(--ink2);padding:10px 8px 4px}",
      "#abgOverlay.abg-pro .abg-gh:before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--gc,var(--line));margin-right:6px;vertical-align:1px}",
      "#abgOverlay.abg-pro .abg-ch,#abgOverlay.abg-pro .abg-corner{border-bottom:1px solid var(--ink)!important}",
      "#abgOverlay.abg-pro .abg-cell .abg-cell-sym,#abgOverlay.abg-pro .abg-cell.on .abg-cell-sym{display:block;width:16px;height:16px;border-radius:50%;margin:0 auto;background:none}",
      "#abgOverlay.abg-pro .abg-cell.on .abg-cell-sym{background:var(--on-f)}#abgOverlay.abg-pro .abg-cell.on .abg-mk{display:none}",
      "#abgOverlay.abg-pro .abg-cell.part .abg-cell-sym{background:linear-gradient(90deg,var(--h3s) 50%,transparent 50%);box-shadow:inset 0 0 0 1.75px var(--h3s)}",
      "#abgOverlay.abg-pro .abg-cell.no .abg-cell-sym{width:auto;height:auto;border-radius:0;display:grid;place-items:center}#abgOverlay.abg-pro .abg-cell.no .abg-mk{width:10px;height:10px;opacity:.65}",
      "#abgOverlay.abg-pro .abg-cell{height:44px}#abgOverlay.abg-pro .abg-cell:active .abg-cell-sym{transform:scale(.8)}",
      "#abgOverlay.abg-pro .abg-legend .sw{border-radius:50%;width:10px;height:10px}#abgOverlay.abg-pro .abg-legend .sw.part{background:linear-gradient(90deg,var(--h3s) 50%,transparent 50%);box-shadow:inset 0 0 0 1.5px var(--h3s)}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-ttl-wrap,html #abgOverlay.abg-pro.abg:not(#_) .abg-ttl,html #abgOverlay.abg-pro.abg:not(#_) .abg-subttl{text-align:left!important;justify-self:stretch;align-items:flex-start}",
      "html #abgOverlay.abg-pro.abg:not(#_){background-image:none!important}html #abgOverlay.abg-pro.abg:not(#_) .abg-top{box-shadow:none!important;background-image:none!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-tab,html #abgOverlay.abg-pro.abg:not(#_) .abg-tab.on{border:0!important;outline:0}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-scroll{border:0!important;border-top:1px solid var(--ink)!important;border-radius:0!important;box-shadow:none!important;background:var(--bg)!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-grid td,html #abgOverlay.abg-pro.abg:not(#_) .abg-grid th{background:var(--bg)!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-grid th.abg-ch.sel,html #abgOverlay.abg-pro.abg:not(#_) .abg-grid td.abg-cell.col,html #abgOverlay.abg-pro.abg:not(#_) .abg-grid tr.abg-drow.sel td.abg-rowh,html #abgOverlay.abg-pro.abg:not(#_) .abg-grid tr.abg-drow.sel td.abg-cell{background:var(--tls)!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-grid th.abg-ch.cross,html #abgOverlay.abg-pro.abg:not(#_) .abg-grid td.abg-cell.cross-col,html #abgOverlay.abg-pro.abg:not(#_) .abg-grid tr.abg-drow.cross td.abg-rowh,html #abgOverlay.abg-pro.abg:not(#_) .abg-grid tr.abg-drow.cross td.abg-cell{background:var(--tls)!important;background:color-mix(in srgb,var(--tl) 6%,var(--bg))!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-grid td.abg-cell.hit{background:var(--tls)!important}",
      "#abgOverlay.abg-pro .abg-ch.sel .abg-ch-btn,#abgOverlay.abg-pro .abg-ch.cross .abg-ch-btn,#abgOverlay.abg-pro .abg-drow.sel .abg-agent-btn,#abgOverlay.abg-pro .abg-drow.cross .abg-agent-btn{font-weight:700;color:var(--ink)}",
      "#abgOverlay.abg-pro .abg-ch.sel,#abgOverlay.abg-pro .abg-ch.cross{border-bottom:1px solid var(--tl)!important}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-grid td.abg-cell.col{box-shadow:inset 2px 0 0 color-mix(in srgb,var(--tl) 55%,transparent),inset -2px 0 0 color-mix(in srgb,var(--tl) 55%,transparent)}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-grid tr.abg-drow.sel td.abg-cell{box-shadow:inset 0 2px 0 color-mix(in srgb,var(--tl) 55%,transparent),inset 0 -2px 0 color-mix(in srgb,var(--tl) 55%,transparent)}",
      "html #abgOverlay.abg-pro.abg:not(#_) .abg-grid tr.abg-drow.cross td.abg-cell.cross-col{box-shadow:inset 1px 0 0 color-mix(in srgb,var(--tl) 30%,transparent),inset -1px 0 0 color-mix(in srgb,var(--tl) 30%,transparent),inset 0 1px 0 color-mix(in srgb,var(--tl) 30%,transparent),inset 0 -1px 0 color-mix(in srgb,var(--tl) 30%,transparent)}",
      "@media (prefers-reduced-motion:reduce){#abgOverlay.abg-pro .abg-cell .abg-cell-sym,#abgOverlay.abg-pro .abg-drow .abg-rowh{transition:none!important}}",
      /* Grid: drawn marks in the cells */
      ".abg-pro .abg-corner,.abg.abg-pro .abg-band-h{vertical-align:bottom;padding-bottom:9px}.abg-pro .abg-drow .abg-rowh{transition:background-color .12s ease-out}.abg-pro .abg-agent-btn{text-wrap:pretty}",
      ".abg-cell-sym .abg-mk{width:15px;height:15px;vertical-align:middle}.abg-pro .abg-cell.no .abg-mk{width:13px;height:13px}",
      /* The app-wide appearance styles (appearance.css, data-appearance) turn every tab into its own glass
         tile. In the redesign the tabs are one segmented control: only the selected segment is raised. */
      "html[data-appearance] #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tab{background:none!important;border-color:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}",
      // These are underline tabs: the gliding key is the underline, not a grey blob behind the word.
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tabs>.smd-glide-pill{background:none!important;box-shadow:none!important;border-radius:0!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}",
      "html #abgOverlay.abg-pro.abg:not(#_):not(#_) .abg-tabs>.smd-glide-pill::after{inset:auto 0 0 0;height:2px;background:var(--ink);border-radius:2px}",
      "html[data-appearance] html #abgOverlay.abg-pro.abg:not(#_) .abg-tab:not(.on){background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}",
      "html[data-appearance] html #abgOverlay.abg-pro.abg:not(#_) .abg-note{background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}"
    ].join("") + (window.ABG_V2 ? window.ABG_V2.css : "") + (window.BC_UI ? window.BC_UI.css : "");
    (document.head || document.documentElement).appendChild(s);
  }

  window.ABG = { open: open, close: close, toast: toast, _data: { COVERAGE: COVERAGE, COLS: COLS, GROUPS: GROUPS }, _openDrug: showDrugModal };
})();
