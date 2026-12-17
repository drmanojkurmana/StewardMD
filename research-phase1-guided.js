/* StewardMD - ResearchMD Phase 1 Guided Completion Engine (window.SMD_RESEARCH.phase1).
 * ES5 ONLY (no const/let, no arrow functions, no template literals, no Unicode em/en dashes).
 * ADDITION ONLY: implements Phase 1 of the ResearchMD Unkillable Plan:
 *   1. 5-question plain-English intake wizard -> route recommendation + journal limits loaded at start
 *   2. Identity/ethics/consent capture + PDF field extraction + signed declarations
 *   3. Dataset pipeline validation (dates, events vs n, missingness, duplicates, impossible values)
 *      + Plain-English Results & Bad News Early screen (with 3 actionable options)
 *   4. Single-source-of-truth & traffic-light readiness aggregator with guided recovery on every RED item.
 */
(function (G) {
  "use strict";

  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};

  var POSITIONING_PROMISE = "We catch the mistakes that get papers rejected before review.";
  var BANNED_MARKETING_CLAIMS = /100%\s*perfect|unrejectable|guaranteed\s+publication/i;

  function getGates() {
    if (SMD.gates) return SMD.gates;
    if (typeof require === "function") {
      try { return require("./research-submission-gates.js"); } catch (e) {}
    }
    return null;
  }

  function getDatasetMod() {
    if (SMD.dataset) return SMD.dataset;
    if (typeof require === "function") {
      try { return require("./research-dataset-engine.js"); } catch (e2) {}
    }
    return null;
  }

  function clonePlain(obj) {
    var out = {};
    if (!obj || typeof obj !== "object") return out;
    for (var k in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        out[k] = obj[k];
      }
    }
    return out;
  }

  function fallbackParseCsv(csvText) {
    var txt = String(csvText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
    if (!txt) return { headers: [], rows: [] };
    var lines = [];
    var cur = [];
    var field = "";
    var inQ = false;
    var i;
    for (i = 0; i < txt.length; i++) {
      var ch = txt.charAt(i);
      if (inQ) {
        if (ch === '"' && txt.charAt(i + 1) === '"') { field += '"'; i++; }
        else if (ch === '"') { inQ = false; }
        else { field += ch; }
      } else {
        if (ch === '"') { inQ = true; }
        else if (ch === ",") { cur.push(field.trim()); field = ""; }
        else if (ch === "\n") {
          cur.push(field.trim());
          if (cur.some ? cur.some(function (v) { return v !== ""; }) : true) lines.push(cur);
          cur = [];
          field = "";
        } else {
          field += ch;
        }
      }
    }
    cur.push(field.trim());
    if (cur.length > 1 || cur[0] !== "") lines.push(cur);
    if (!lines.length) return { headers: [], rows: [] };
    var headers = [];
    for (i = 0; i < lines[0].length; i++) {
      headers.push(String(lines[0][i] || "").trim());
    }
    var rows = [];
    for (i = 1; i < lines.length; i++) {
      var rowObj = {};
      var hasVal = false;
      for (var c = 0; c < headers.length; c++) {
        var val = lines[i][c] != null ? String(lines[i][c]).trim() : "";
        if (val !== "") hasVal = true;
        rowObj[headers[c]] = val;
      }
      if (hasVal) rows.push(rowObj);
    }
    return { headers: headers, rows: rows };
  }

  function parseCsvSafe(csvText) {
    var dsMod = getDatasetMod();
    if (dsMod && typeof dsMod.parseCsv === "function") {
      return dsMod.parseCsv(csvText);
    }
    return fallbackParseCsv(csvText);
  }

  function attachGuidance(issues, context) {
    var gates = getGates();
    var ctx = context || {};
    var i;
    if (!Array.isArray(issues)) return issues;
    for (i = 0; i < issues.length; i++) {
      if (issues[i] && !issues[i].guidance) {
        if (gates && typeof gates.buildGuidedRecovery === "function") {
          issues[i].guidance = gates.buildGuidedRecovery(issues[i], ctx);
        } else {
          var code = String(issues[i].code || "phase1_issue");
          issues[i].guidance = {
            code: code,
            plainEnglishWhat: String(issues[i].message || "Phase 1 check flagged an issue."),
            plainEnglishWhy: POSITIONING_PROMISE,
            exactNextStep: "Complete the highlighted field or correct your dataset before exporting.",
            inAppHelp: "Open ResearchMD -> Guided Completion Card -> Fix '" + code + "'.",
            prefilledFields: ctx.title ? { studyTitle: String(ctx.title) } : {},
            walkthroughVideo: null,
            walkthroughVideoNote: "In-app step-by-step fix card used (no external video needed)."
          };
        }
      }
    }
    return issues;
  }

  /* ── 1. 5-Question Intake Wizard & Route Recommender ── */
  var INTAKE_QUESTIONS = [
    {
      id: "q1_dataSource",
      prompt: "1. What material do you actually have right now?",
      options: [
        { value: "single_patient", label: "One unusual clinical patient or reaction I treated" },
        { value: "patient_spreadsheet", label: "My own hospital/clinic Excel or CSV patient sheet" },
        { value: "published_papers", label: "Multiple already-published clinical trials/papers I want to pool" }
      ]
    },
    {
      id: "q2_comparison",
      prompt: "2. How are patients compared or grouped in your data?",
      options: [
        { value: "none_single_case", label: "No comparator group (describing 1 patient timeline)" },
        { value: "exposed_vs_unexposed_followup", label: "Exposed/intervention group vs unexposed/usual-care group followed forward in time" },
        { value: "cases_vs_matched_controls", label: "Patients WITH the disease/outcome (cases) matched to controls WITHOUT it, looking back at exposures" },
        { value: "cross_sectional_predictors", label: "Single-visit survey/screening sample checking prevalence & clinical predictors" },
        { value: "pooled_trials", label: "Pooling event counts (n/N) from 2+ published trials" }
      ]
    },
    {
      id: "q3_outcomeTiming",
      prompt: "3. What is the main timing / follow-up structure?",
      options: [
        { value: "serial_case_days", label: "Serial day-by-day labs & clinical recovery (Day 0 to recovery)" },
        { value: "longitudinal_12m", label: "Longitudinal follow-up (months/person-years to event)" },
        { value: "retrospective_pair", label: "Retrospective matched pairs (McNemar / conditional model)" },
        { value: "point_prevalence", label: "Cross-sectional prevalence + diagnostic/predictor regression" },
        { value: "systematic_literature", label: "Database searches + dual/assisted screening + pooled RR/OR" }
      ]
    },
    {
      id: "q4_sampleSizeBand",
      prompt: "4. Approximately how many patients or studies are included?",
      options: [
        { value: "1", label: "1 patient (clinical case)" },
        { value: "20_to_100_pairs", label: "20 to 150 matched pairs / patients" },
        { value: "100_plus_cohort", label: "100+ patients across two clinical pathways" },
        { value: "multi_study", label: "Multiple trials screened from literature databases" }
      ]
    },
    {
      id: "q5_goal",
      prompt: "5. What is your target submission output?",
      options: [
        { value: "journal_case_report", label: "Indexed journal Case Report" },
        { value: "journal_cohort", label: "Indexed journal Original Article (Cohort)" },
        { value: "journal_case_control", label: "Indexed journal Original Article (Case-Control)" },
        { value: "journal_sr", label: "Indexed journal Systematic Review & Meta-Analysis" },
        { value: "pg_thesis", label: "University PG Dissertation / MD / MS / DNB Thesis" }
      ]
    }
  ];

  var JOURNAL_PROFILES = {
    "case": {
      defaultProfileId: "jama_case_report",
      profiles: {
        "jama_case_report": {
          profileId: "jama_case_report",
          journalName: "Clinical Case Reports / Indexed Case Journal (CARE)",
          routeKey: "case",
          articleType: "Case Report",
          minMainWords: 1200,
          maxMainWords: 3500,
          maxAbstractWords: 350,
          minReferences: 10,
          maxReferences: 35,
          maxTablesFigures: 5,
          abstractFormat: "Structured (Background, Case Presentation, Conclusion)",
          checklistStandard: "CARE 2013 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC approval or formal institutional IRB exemption/waiver letter required",
          consentMode: "De-identified written informed patient consent required"
        },
        "bmj_case_reports": {
          profileId: "bmj_case_reports",
          journalName: "BMJ Case Reports (CARE)",
          routeKey: "case",
          articleType: "Case Report",
          minMainWords: 1000,
          maxMainWords: 3000,
          maxAbstractWords: 250,
          minReferences: 8,
          maxReferences: 25,
          maxTablesFigures: 4,
          abstractFormat: "Unstructured / Summary Box + Learning Points",
          checklistStandard: "CARE 2013 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC exemption or patient consent confirmation required",
          consentMode: "Signed BMJ patient consent PDF required"
        }
      }
    },
    "cohort": {
      defaultProfileId: "kidney_int_rep_cohort",
      profiles: {
        "kidney_int_rep_cohort": {
          profileId: "kidney_int_rep_cohort",
          journalName: "Kidney International Reports / Clinical Cohort Journal (STROBE)",
          routeKey: "cohort",
          articleType: "Original Article (Cohort Study)",
          minMainWords: 1500,
          maxMainWords: 4500,
          maxAbstractWords: 350,
          minReferences: 12,
          maxReferences: 50,
          maxTablesFigures: 8,
          abstractFormat: "Structured (Background, Methods, Results, Conclusions)",
          checklistStandard: "STROBE Cohort Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval number, date, and signed PDF required",
          consentMode: "Written informed consent or approved retrospective IEC waiver required"
        },
        "jama_netw_open_cohort": {
          profileId: "jama_netw_open_cohort",
          journalName: "JAMA Network Open (STROBE Cohort)",
          routeKey: "cohort",
          articleType: "Original Investigation (Cohort)",
          minMainWords: 1800,
          maxMainWords: 3500,
          maxAbstractWords: 350,
          minReferences: 15,
          maxReferences: 55,
          maxTablesFigures: 6,
          abstractFormat: "Structured (Importance, Objective, Design/Setting/Participants, Exposure, Main Outcomes, Results, Conclusions)",
          checklistStandard: "STROBE Cohort Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval PDF required",
          consentMode: "Written consent or ethics-approved de-identified waiver"
        }
      }
    },
    "case-control": {
      defaultProfileId: "ejpc_case_control",
      profiles: {
        "ejpc_case_control": {
          profileId: "ejpc_case_control",
          journalName: "Preventive Cardiology / Epidemiologic Case-Control Journal (STROBE)",
          routeKey: "case-control",
          articleType: "Original Article (Matched Case-Control Study)",
          minMainWords: 1500,
          maxMainWords: 4500,
          maxAbstractWords: 350,
          minReferences: 12,
          maxReferences: 50,
          maxTablesFigures: 8,
          abstractFormat: "Structured (Background, Methods, Results, Conclusions)",
          checklistStandard: "STROBE Case-Control Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval number, date, and signed PDF required",
          consentMode: "Signed written informed consent PDF required"
        },
        "ijmr_case_control": {
          profileId: "ijmr_case_control",
          journalName: "Indian Journal of Medical Research (IJMR Case-Control)",
          routeKey: "case-control",
          articleType: "Original Article",
          minMainWords: 1500,
          maxMainWords: 4000,
          maxAbstractWords: 250,
          minReferences: 12,
          maxReferences: 40,
          maxTablesFigures: 6,
          abstractFormat: "Structured (Background & Objectives, Methods, Results, Interpretation & Conclusions)",
          checklistStandard: "STROBE Case-Control Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval PDF required",
          consentMode: "Signed written informed consent PDF required"
        }
      }
    },
    "sr": {
      defaultProfileId: "lancet_id_sr",
      profiles: {
        "lancet_id_sr": {
          profileId: "lancet_id_sr",
          journalName: "Infectious Diseases / Evidence Synthesis Journal (PRISMA 2020)",
          routeKey: "sr",
          articleType: "Systematic Review and Meta-Analysis",
          minMainWords: 1500,
          maxMainWords: 6000,
          maxAbstractWords: 450,
          minReferences: 15,
          maxReferences: 80,
          maxTablesFigures: 10,
          abstractFormat: "Structured (Importance, Objective, Data Sources, Synthesis, Results, Conclusion)",
          checklistStandard: "PRISMA 2020 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IRB exemption / waiver letter or secondary-data ethics confirmation required",
          consentMode: "Not applicable (aggregate published trial summary counts)"
        },
        "bmj_sr": {
          profileId: "bmj_sr",
          journalName: "BMJ / Systematic Reviews (PRISMA 2020)",
          routeKey: "sr",
          articleType: "Systematic Review and Meta-Analysis",
          minMainWords: 1800,
          maxMainWords: 5500,
          maxAbstractWords: 400,
          minReferences: 18,
          maxReferences: 75,
          maxTablesFigures: 8,
          abstractFormat: "Structured PRISMA Abstract",
          checklistStandard: "PRISMA 2020 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IRB exemption attestation required",
          consentMode: "Not applicable (published aggregate data)"
        }
      }
    },
    "thesis": {
      defaultProfileId: "rguhs_md_ms_thesis",
      profiles: {
        "rguhs_md_ms_thesis": {
          profileId: "rguhs_md_ms_thesis",
          journalName: "RGUHS / Indian Postgraduate Medical Dissertation Pack",
          routeKey: "thesis",
          articleType: "Postgraduate MD/MS Dissertation (STROBE / Cross-Sectional)",
          minMainWords: 5500,
          maxMainWords: 25000,
          maxAbstractWords: 500,
          minReferences: 30,
          maxReferences: 150,
          maxTablesFigures: 20,
          abstractFormat: "Structured University Dissertation Synopsis + Chapter Format",
          checklistStandard: "University Dissertation / STROBE Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "Institutional Ethics Committee approval number, date, and PDF required + verified Plagiarism Certificate (DrillBit/Turnitin)",
          consentMode: "Signed Bilingual Informed Consent (English + Regional Script) required"
        },
        "ntruhs_md_ms_thesis": {
          profileId: "ntruhs_md_ms_thesis",
          journalName: "Dr. NTRUHS / PG Medical Dissertation Pack",
          routeKey: "thesis",
          articleType: "Postgraduate MD/MS Dissertation",
          minMainWords: 5500,
          maxMainWords: 25000,
          maxAbstractWords: 500,
          minReferences: 30,
          maxReferences: 150,
          maxTablesFigures: 20,
          abstractFormat: "Structured University Dissertation Format",
          checklistStandard: "University Dissertation / STROBE Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC approval PDF + University Plagiarism Certificate required",
          consentMode: "Signed Bilingual Informed Consent required"
        }
      }
    }
  };

  function normalizeRouteKey(rawType) {
    var s = String(rawType || "").toLowerCase();
    if (s.indexOf("systematic") >= 0 || s.indexOf("meta-analysis") >= 0 || s.indexOf("meta analysis") >= 0 || s === "sr") return "sr";
    if (s.indexOf("thesis") >= 0 || s.indexOf("dissertation") >= 0) return "thesis";
    if (s.indexOf("case-control") >= 0 || s.indexOf("case control") >= 0) return "case-control";
    if (s.indexOf("cohort") >= 0) return "cohort";
    if (s.indexOf("case report") >= 0 || s.indexOf("case series") >= 0 || s === "case") return "case";
    return "cohort";
  }

  function loadJournalProfile(routeOrType, journalId) {
    var rk = normalizeRouteKey(routeOrType);
    var group = JOURNAL_PROFILES[rk] || JOURNAL_PROFILES.cohort;
    var pid = (journalId && group.profiles[journalId]) ? journalId : group.defaultProfileId;
    var prof = group.profiles[pid] || group.profiles[group.defaultProfileId];
    return clonePlain(prof);
  }

  function recommendStudyRoute(answers) {
    var a = answers || {};
    var routeKey = "cohort";
    var rationale = "";
    if (a.q5_goal === "pg_thesis") {
      routeKey = "thesis";
      rationale = "Selected Postgraduate University Dissertation format (RGUHS/NTRUHS chapters, bilingual consent, Master Chart analysis, and >=30 references).";
    } else if (a.q1_dataSource === "single_patient" || a.q2_comparison === "none_single_case" || a.q4_sampleSizeBand === "1" || a.q5_goal === "journal_case_report") {
      routeKey = "case";
      rationale = "A single clinical episode without a comparator group fits a CARE Case Report with serial lab timeline and RUCAM/diagnostic scoring.";
    } else if (a.q1_dataSource === "published_papers" || a.q2_comparison === "pooled_trials" || a.q3_outcomeTiming === "systematic_literature" || a.q5_goal === "journal_sr") {
      routeKey = "sr";
      rationale = "Pooling previously published trials follows PRISMA 2020 Systematic Review & Meta-Analysis with database search verification and HKSJ/GRADE sensitivity.";
    } else if (a.q2_comparison === "cases_vs_matched_controls" || a.q3_outcomeTiming === "retrospective_pair" || a.q5_goal === "journal_case_control") {
      routeKey = "case-control";
      rationale = "Matching cases with a disease against controls without it uses STROBE Case-Control with McNemar discordant pairs and conditional logistic regression.";
    } else {
      routeKey = "cohort";
      rationale = "Following two clinical groups forward over time fits a STROBE Cohort Study with person-years, Kaplan-Meier log-rank, and adjusted logistic/effect modeling.";
    }
    var studyTypeMap = {
      "case": "Case Report",
      "cohort": "Cohort study",
      "case-control": "Case-Control study",
      "sr": "Systematic Review & Meta-Analysis",
      "thesis": "Postgraduate Dissertation (Thesis)"
    };
    var guidelineMap = {
      "case": "CARE 2013",
      "cohort": "STROBE Cohort",
      "case-control": "STROBE Case-Control",
      "sr": "PRISMA 2020",
      "thesis": "University PG Dissertation / STROBE"
    };
    var screenMap = {
      "case": "casefile",
      "cohort": "plan",
      "case-control": "plan",
      "sr": "studies",
      "thesis": "thesis"
    };
    var profile = loadJournalProfile(routeKey, a.journalId);
    return {
      routeKey: routeKey,
      studyType: studyTypeMap[routeKey],
      reportingGuideline: guidelineMap[routeKey],
      recommendedScreen: screenMap[routeKey],
      plainEnglishRationale: rationale,
      journalProfile: profile
    };
  }

  function checkJournalLimits(metrics, journalProfile, context) {
    var m = metrics || {};
    var p = journalProfile || loadJournalProfile((context && context.studyType) || "cohort");
    var issues = [];
    var warnings = [];
    var mainWords = Number(m.mainWords || 0);
    var absWords = Number(m.abstractWords || 0);
    var refs = Number(m.referencesCount || 0);

    if (p.maxMainWords && mainWords > p.maxMainWords) {
      issues.push({
        severity: "P0",
        code: "journal_limit_exceeded",
        limitField: "mainWords",
        actual: mainWords,
        limit: p.maxMainWords,
        journalName: p.journalName,
        message: "Main manuscript word count (" + mainWords + ") exceeds " + p.journalName + " maximum (" + p.maxMainWords + " words)."
      });
    } else if (p.maxMainWords && mainWords > p.maxMainWords * 0.90) {
      warnings.push({
        severity: "AMBER",
        code: "journal_limit_near_ceiling",
        limitField: "mainWords",
        actual: mainWords,
        limit: p.maxMainWords,
        message: "Main manuscript word count (" + mainWords + ") is above 90% of " + p.journalName + " limit (" + p.maxMainWords + ")."
      });
    }

    if (p.maxAbstractWords && absWords > p.maxAbstractWords) {
      issues.push({
        severity: "P0",
        code: "journal_limit_exceeded",
        limitField: "abstractWords",
        actual: absWords,
        limit: p.maxAbstractWords,
        journalName: p.journalName,
        message: "Abstract word count (" + absWords + ") exceeds " + p.journalName + " limit (" + p.maxAbstractWords + " words)."
      });
    }

    if (p.maxReferences && refs > p.maxReferences) {
      issues.push({
        severity: "P0",
        code: "journal_limit_exceeded",
        limitField: "referencesCount",
        actual: refs,
        limit: p.maxReferences,
        journalName: p.journalName,
        message: "Reference count (" + refs + ") exceeds " + p.journalName + " cap (" + p.maxReferences + ")."
      });
    } else if (p.minReferences && refs > 0 && refs < p.minReferences) {
      warnings.push({
        severity: "AMBER",
        code: "journal_references_below_target",
        limitField: "referencesCount",
        actual: refs,
        limit: p.minReferences,
        message: "Reference count (" + refs + ") is below target minimum (" + p.minReferences + ") for " + p.journalName + "."
      });
    }

    attachGuidance(issues, clonePlain(context || { title: p.journalName, studyType: p.routeKey }));
    return {
      withinLimits: issues.length === 0,
      journalProfile: p,
      issues: issues,
      warnings: warnings
    };
  }

  /* ── 2. Identity, Ethics, Consent & Signed Declarations Capture ── */
  function extractEthicsLetterFields(letterText) {
    var txt = String(letterText || "");
    var mIec = txt.match(/\b((?:IEC|IRB)\/[A-Z0-9._-]+\/[A-Z0-9._\/-]+|IEC\s*Ref(?:\s*No\.?)?[:\s]+[A-Z0-9._\/-]+|Ref(?:\s*No\.?)?[:\s]+[A-Z0-9._\/-]+)\b/i);
    var mDate = txt.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*\d{4})\b/i);
    var mInst = txt.match(/(?:at|of|Institution(?:al)?\s+Ethics\s+Committee[^,\n]*[,:]?\s*)([A-Z][A-Za-z0-9.,'&\s-]{5,90}(?:Institute|College|Hospital|University|Centre|Center|Sciences))/);
    var isWaiver = /\b(waiver|exempt|exemption|no-objection|not\s+required)\b/i.test(txt);
    var extractedNumber = mIec ? String(mIec[1]).replace(/^(?:IEC\s*)?Ref(?:\s*No\.?)?[:\s]+/i, "").trim() : "";
    return {
      hasExtractableText: txt.trim().length >= 25,
      extractedIecNumber: extractedNumber,
      extractedDate: mDate ? String(mDate[1]).trim() : "",
      extractedInstitution: mInst ? String(mInst[1]).trim() : "",
      isWaiver: isWaiver
    };
  }

  var REQUIRED_DECLARATIONS = [
    { key: "funding", label: "Funding Statement" },
    { key: "coi", label: "Conflicts of Interest (ICMJE COI)" },
    { key: "credit", label: "CRediT Author Contributions" },
    { key: "dataAvailability", label: "Data & Code Availability Statement" },
    { key: "aiUse", label: "AI Assistance Disclosure Statement" }
  ];

  function validateSignedDeclarations(declObj, context) {
    var d = (declObj && typeof declObj === "object") ? declObj : {};
    var missing = [];
    var unsigned = [];
    var i;
    for (i = 0; i < REQUIRED_DECLARATIONS.length; i++) {
      var item = REQUIRED_DECLARATIONS[i];
      var entry = d[item.key];
      if (!entry || typeof entry !== "object" || !String(entry.statement || "").trim()) {
        missing.push(item.label + " (" + item.key + ")");
      } else if (entry.confirmedByUser !== true || !String(entry.signedAt || "").trim()) {
        unsigned.push(item.label + " (" + item.key + ")");
      }
    }
    var issues = [];
    if (missing.length || unsigned.length) {
      var parts = [];
      if (missing.length) parts.push("missing: " + missing.join(", "));
      if (unsigned.length) parts.push("awaiting explicit user confirmation/timestamp: " + unsigned.join(", "));
      issues.push({
        severity: "P0",
        code: "unsigned_declarations",
        missingDeclarations: missing,
        unsignedDeclarations: unsigned,
        message: "Submission declarations are incomplete (" + parts.join("; ") + "). Explicit clinician sign-off is required before export."
      });
      attachGuidance(issues, context);
    }
    return {
      ok: issues.length === 0,
      requiredCount: REQUIRED_DECLARATIONS.length,
      signedCount: REQUIRED_DECLARATIONS.length - missing.length - unsigned.length,
      missing: missing,
      unsigned: unsigned,
      issues: issues
    };
  }

  function validateIdentityEthicsConsent(intakeObj, context) {
    var o = intakeObj || {};
    var ctx = context || { title: o.title || "", authorsText: o.authorsText || "", institution: o.institution || "" };
    var issues = [];
    var gates = getGates();

    var authorsStr = Array.isArray(o.authors) ? o.authors.join(", ") : String(o.authorsText || o.authors || "");
    if (gates && typeof gates.checkAuthorIdentity === "function") {
      var aIssues = gates.checkAuthorIdentity({
        authorsText: authorsStr,
        email: o.correspondingEmail || "",
        submissionMode: true
      });
      for (var ai = 0; ai < aIssues.length; ai++) issues.push(aIssues[ai]);
    } else if (!authorsStr.trim()) {
      issues.push({ severity: "P0", code: "missing_real_authors", message: "Real author name(s) required." });
    }

    if (!String(o.affiliations || o.institution || "").trim()) {
      issues.push({ severity: "P0", code: "missing_affiliations", message: "Author institutional affiliation is required." });
    }

    var ethicsText = String(o.ethicsText || "");
    var extracted = extractEthicsLetterFields(ethicsText);
    if (!o.hasEthicsOrWaiver) {
      issues.push({ severity: "P0", code: "missing_ethics_approval", message: "IEC approval reference/waiver PDF is required." });
    } else if (o.expectedIecNumber && extracted.extractedIecNumber) {
      var expParsed = extractEthicsLetterFields(String(o.expectedIecNumber));
      var rawExpCode = expParsed.extractedIecNumber || String(o.expectedIecNumber).replace(/\s+(?:dated|on)\s+.*$/i, "").trim();
      var normExp = rawExpCode.toUpperCase().replace(/\s+/g, "");
      var normExt = String(extracted.extractedIecNumber).toUpperCase().replace(/\s+/g, "");
      var dateMismatch = !!(expParsed.extractedDate && extracted.extractedDate && expParsed.extractedDate !== extracted.extractedDate);
      if (normExp !== normExt || dateMismatch) {
        issues.push({
          severity: "P0",
          code: "ethics_extraction_mismatch",
          expected: o.expectedIecNumber,
          extracted: extracted.extractedIecNumber + (extracted.extractedDate ? (" dated " + extracted.extractedDate) : ""),
          message: "Entered IEC reference (" + o.expectedIecNumber + ") disagrees with extracted PDF number (" + extracted.extractedIecNumber + (extracted.extractedDate ? (" dated " + extracted.extractedDate) : "") + ")."
        });
      }
    }

    var isSr = normalizeRouteKey(o.studyType || o.routeKey) === "sr";
    if (!isSr && !o.hasConsent) {
      issues.push({ severity: "P0", code: "missing_patient_consent", message: "Signed de-identified patient consent confirmation & PDF required." });
    }

    var declCheck = validateSignedDeclarations(o.declarations, ctx);
    for (var di = 0; di < declCheck.issues.length; di++) {
      issues.push(declCheck.issues[di]);
    }

    attachGuidance(issues, ctx);
    return {
      ok: issues.length === 0,
      extractedEthics: extracted,
      declarationsSummary: {
        signedCount: declCheck.signedCount,
        requiredCount: declCheck.requiredCount,
        ok: declCheck.ok
      },
      issues: issues
    };
  }

  /* ── 3. Dataset Pipeline Validation & Plain-English "Bad News Early" ── */
  function parseFlexibleDate(val) {
    var s = String(val || "").trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      var t = Date.parse(s.slice(0, 10) + "T00:00:00Z");
      return isNaN(t) ? null : t;
    }
    var mDmy = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    if (mDmy) {
      var dd = parseInt(mDmy[1], 10);
      var mm = parseInt(mDmy[2], 10);
      var yy = parseInt(mDmy[3], 10);
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        return Date.UTC(yy, mm - 1, dd);
      }
    }
    var t2 = Date.parse(s);
    return isNaN(t2) ? null : t2;
  }

  function validateDatasetPipeline(studyType, csvText, opts) {
    var o = opts || {};
    var rk = normalizeRouteKey(studyType);
    var parsed = parseCsvSafe(csvText);
    var headers = parsed.headers || [];
    var rows = parsed.rows || [];
    var ctx = o.context || { studyType: studyType, title: o.title || "" };
    var issues = [];
    var warnings = [];
    var missingnessByColumn = {};
    var duplicateIds = [];
    var impossibleValues = [];
    var dateIssues = [];
    var eventCountIssues = [];

    if (!headers.length || !rows.length) {
      issues.push({
        severity: "P0",
        code: "dataset_validation_failed",
        reason: "empty_csv",
        message: "Uploaded dataset CSV is empty or contains zero data rows."
      });
      attachGuidance(issues, ctx);
      return {
        ok: false,
        routeKey: rk,
        rowCount: 0,
        columnCount: headers.length,
        columns: headers,
        missingnessByColumn: {},
        duplicateCount: 0,
        impossibleValues: [],
        dateIssues: [],
        eventCountIssues: [],
        issues: issues,
        warnings: warnings
      };
    }

    var minRows = (rk === "case" || rk === "sr") ? 2 : 5;
    if (rows.length < minRows) {
      issues.push({
        severity: "P0",
        code: "dataset_validation_failed",
        reason: "too_few_rows",
        message: "Dataset has only " + rows.length + " row(s); at least " + minRows + " rows are required for " + rk + " validation."
      });
    }

    var hIdx, rIdx;
    for (hIdx = 0; hIdx < headers.length; hIdx++) {
      var col = headers[hIdx];
      var miss = 0;
      for (rIdx = 0; rIdx < rows.length; rIdx++) {
        var v = rows[rIdx][col];
        if (v == null || String(v).trim() === "" || /^(NA|NaN|null|undefined)$/i.test(String(v).trim())) {
          miss++;
        }
      }
      var pct = Math.round((miss / rows.length) * 1000) / 10;
      missingnessByColumn[col] = { missing: miss, total: rows.length, pct: pct };
      var isOptionalSrDoi = (rk === "sr" && String(col).toLowerCase() === "doi" && headers.indexOf("pmid") >= 0);
      if (miss === rows.length) {
        if (isOptionalSrDoi) {
          warnings.push({
            severity: "AMBER",
            code: "dataset_optional_metadata_empty",
            column: col,
            missingPct: pct,
            message: "Optional identifier column '" + col + "' is empty across all rows (historical PMIDs populated)."
          });
        } else {
          issues.push({
            severity: "P0",
            code: "dataset_validation_failed",
            column: col,
            message: "Column '" + col + "' is 100% empty across all " + rows.length + " rows."
          });
        }
      } else if (pct > 20) {
        warnings.push({
          severity: "AMBER",
          code: "dataset_high_missingness",
          column: col,
          missingPct: pct,
          message: "Column '" + col + "' has " + pct + "% missing values (" + miss + "/" + rows.length + " rows)."
        });
      }
    }

    /* Duplicate ID check */
    var idCol = "";
    for (hIdx = 0; hIdx < headers.length; hIdx++) {
      var hl = headers[hIdx].toLowerCase();
      if (hl === "id" || hl === "patient_id" || hl === "study_id" || hl === "record_id") {
        idCol = headers[hIdx];
        break;
      }
    }
    if (idCol) {
      var seenIds = {};
      for (rIdx = 0; rIdx < rows.length; rIdx++) {
        var idVal = String(rows[rIdx][idCol] || "").trim();
        if (!idVal) continue;
        if (seenIds[idVal]) {
          duplicateIds.push({ row: rIdx + 2, id: idVal });
        }
        seenIds[idVal] = true;
      }
      if (duplicateIds.length) {
        issues.push({
          severity: "P0",
          code: "dataset_validation_failed",
          duplicateCount: duplicateIds.length,
          sample: duplicateIds.slice(0, 3).map(function (d) { return d.id; }).join(", "),
          message: "Duplicate record identifier(s) found in '" + idCol + "': " + duplicateIds.length + " duplicate row(s) (e.g. " + duplicateIds[0].id + ")."
        });
      }
    } else if (headers.indexOf("pair_id") >= 0 && (headers.indexOf("case_status") >= 0 || headers.indexOf("status") >= 0)) {
      var stCol = headers.indexOf("case_status") >= 0 ? "case_status" : "status";
      var seenPairs = {};
      for (rIdx = 0; rIdx < rows.length; rIdx++) {
        var pk = String(rows[rIdx].pair_id || "").trim() + "|" + String(rows[rIdx][stCol] || "").trim();
        if (pk !== "|") {
          if (seenPairs[pk]) duplicateIds.push({ row: rIdx + 2, id: pk });
          seenPairs[pk] = true;
        }
      }
      if (duplicateIds.length) {
        issues.push({
          severity: "P0",
          code: "dataset_validation_failed",
          duplicateCount: duplicateIds.length,
          message: "Duplicate (pair_id, status) record(s) found: " + duplicateIds.length + " duplicate(s)."
        });
      }
    }

    /* Date feasibility + day sequence + events vs n + impossible clinical values */
    var dateCols = [];
    for (hIdx = 0; hIdx < headers.length; hIdx++) {
      if (/(^|_)date(_|$)|_at$/i.test(headers[hIdx])) dateCols.push(headers[hIdx]);
    }
    var prevCaseDay = null;
    for (rIdx = 0; rIdx < rows.length; rIdx++) {
      var r = rows[rIdx];
      var rowNum = rIdx + 2;

      for (var dci = 0; dci < dateCols.length; dci++) {
        var dStr = String(r[dateCols[dci]] || "").trim();
        if (dStr && parseFlexibleDate(dStr) === null) {
          dateIssues.push("Row " + rowNum + " unparseable date in " + dateCols[dci] + ": '" + dStr + "'");
        }
      }
      if (r.start_date && r.end_date) {
        var tS = parseFlexibleDate(r.start_date);
        var tE = parseFlexibleDate(r.end_date);
        if (tS !== null && tE !== null && tE < tS) {
          dateIssues.push("Row " + rowNum + " end_date (" + r.end_date + ") precedes start_date (" + r.start_date + ")");
        }
      }
      if (r.enrol_date && r.followup_end) {
        var tEn = parseFlexibleDate(r.enrol_date);
        var tFu = parseFlexibleDate(r.followup_end);
        if (tEn !== null && tFu !== null && tFu < tEn) {
          dateIssues.push("Row " + rowNum + " followup_end (" + r.followup_end + ") precedes enrol_date (" + r.enrol_date + ")");
        }
      }
      if (rk === "case" && r.day != null && String(r.day).trim() !== "") {
        var dNum = Number(r.day);
        if (isNaN(dNum) || dNum < 0) {
          dateIssues.push("Row " + rowNum + " invalid negative/non-numeric case day (" + r.day + ")");
        } else if (prevCaseDay !== null && dNum < prevCaseDay) {
          dateIssues.push("Row " + rowNum + " case day (" + dNum + ") goes backward from previous row day (" + prevCaseDay + ")");
        } else {
          prevCaseDay = dNum;
        }
      }

      if (r.vac_events != null && r.vac_n != null) {
        var ve = Number(r.vac_events);
        var vn = Number(r.vac_n);
        if (isNaN(ve) || isNaN(vn) || vn <= 0 || ve < 0 || ve > vn) {
          eventCountIssues.push("Row " + rowNum + " impossible vac_events/vac_n (" + r.vac_events + "/" + r.vac_n + ")");
        }
      }
      if (r.ctrl_events != null && r.ctrl_n != null) {
        var ce = Number(r.ctrl_events);
        var cn = Number(r.ctrl_n);
        if (isNaN(ce) || isNaN(cn) || cn <= 0 || ce < 0 || ce > cn) {
          eventCountIssues.push("Row " + rowNum + " impossible ctrl_events/ctrl_n (" + r.ctrl_events + "/" + r.ctrl_n + ")");
        }
      }
      if (r.events1 != null && r.n1 != null) {
        var e1 = Number(r.events1);
        var n1v = Number(r.n1);
        if (isNaN(e1) || isNaN(n1v) || n1v <= 0 || e1 < 0 || e1 > n1v) {
          eventCountIssues.push("Row " + rowNum + " impossible events1/n1 (" + r.events1 + "/" + r.n1 + ")");
        }
      }
      if (r.events2 != null && r.n2 != null) {
        var e2 = Number(r.events2);
        var n2v = Number(r.n2);
        if (isNaN(e2) || isNaN(n2v) || n2v <= 0 || e2 < 0 || e2 > n2v) {
          eventCountIssues.push("Row " + rowNum + " impossible events2/n2 (" + r.events2 + "/" + r.n2 + ")");
        }
      }
      if (r.event != null && String(r.event).trim() !== "") {
        var evStr = String(r.event).trim();
        if (evStr !== "0" && evStr !== "1") {
          eventCountIssues.push("Row " + rowNum + " event column must be 0 or 1 (found '" + evStr + "')");
        }
      }

      /* Impossible clinical range checks */
      var clinicalRanges = [
        { col: "age", min: 0, max: 120 },
        { col: "hba1c", min: 3, max: 25 },
        { col: "egfr", min: 0, max: 200 },
        { col: "sbp", min: 40, max: 300 },
        { col: "alt", min: 0, max: 20000 },
        { col: "bilirubin", min: 0, max: 60 },
        { col: "person_years", min: 0, max: 100 },
        { col: "dm_duration", min: 0, max: 90 }
      ];
      for (var cri = 0; cri < clinicalRanges.length; cri++) {
        var cr = clinicalRanges[cri];
        if (r[cr.col] != null && String(r[cr.col]).trim() !== "") {
          var nv = Number(r[cr.col]);
          if (isNaN(nv) || nv < cr.min || nv > cr.max) {
            impossibleValues.push("Row " + rowNum + " " + cr.col + "=" + r[cr.col] + " outside biological range [" + cr.min + ", " + cr.max + "]");
          }
        }
      }
    }

    if (dateIssues.length) {
      issues.push({
        severity: "P0",
        code: "dataset_validation_failed",
        dateIssues: dateIssues.slice(0, 5),
        message: "Date/timeline error(s) in dataset: " + dateIssues.slice(0, 3).join("; ")
      });
    }
    if (eventCountIssues.length) {
      issues.push({
        severity: "P0",
        code: "dataset_validation_failed",
        eventCountIssues: eventCountIssues.slice(0, 5),
        message: "Event-count vs sample-size error(s) in dataset: " + eventCountIssues.slice(0, 3).join("; ")
      });
    }
    if (impossibleValues.length) {
      issues.push({
        severity: "P0",
        code: "dataset_validation_failed",
        impossibleValues: impossibleValues.slice(0, 5),
        message: "Impossible clinical value(s) detected: " + impossibleValues.slice(0, 3).join("; ")
      });
    }

    attachGuidance(issues, ctx);
    return {
      ok: issues.length === 0,
      routeKey: rk,
      rowCount: rows.length,
      columnCount: headers.length,
      columns: headers,
      missingnessByColumn: missingnessByColumn,
      duplicateCount: duplicateIds.length,
      impossibleValues: impossibleValues,
      dateIssues: dateIssues,
      eventCountIssues: eventCountIssues,
      issues: issues,
      warnings: warnings
    };
  }

  function buildPlainEnglishResults(studyType, statsObj, validationObj) {
    var rk = normalizeRouteKey(studyType);
    var s = statsObj || {};
    var v = validationObj || {};
    var badNewsSignals = [];
    var summaryBullets = [];
    var headline = "";

    if (rk === "sr") {
      headline = "Across " + String(s.kTrials || "included") + " trials (" + String(s.totalParticipants || "N") + " participants), the standard DerSimonian-Laird pooled risk ratio is " + String(s.pooledRr || "?") + " (95% CI " + String(s.ciLo || "?") + " to " + String(s.ciHi || "?") + "), with I^2 = " + String(s.i2 || "?") + "%.";
      summaryBullets.push(headline);
      if (Number(s.hksjCiHi) >= 1.0 && Number(s.hksjCiLo) <= 1.0) {
        badNewsSignals.push({
          code: "estimator_sensitive_null_hksj",
          severity: "AMBER",
          plainEnglish: "Under the small-sample HKSJ interval (" + String(s.hksjCiLo) + " to " + String(s.hksjCiHi) + ", p = " + String(s.hksjP) + "), statistical significance disappears and the 95% prediction interval crosses 1.0 (" + String(s.piLo) + " to " + String(s.piHi) + ")."
        });
      }
      if (parseFloat(String(s.i2 || "0")) >= 75) {
        badNewsSignals.push({
          code: "extreme_heterogeneity",
          severity: "AMBER",
          plainEnglish: "Trials disagree widely across latitudes/populations (I^2 = " + String(s.i2) + "%), so one pooled number does not apply uniformly to every hospital setting (GRADE certainty = Low)."
        });
      }
    } else if (rk === "cohort") {
      headline = "Across " + String(s.nTotal || v.rowCount || "?") + " patients (" + String(s.totalPy || "?") + " person-years), the adjusted odds ratio is " + String(s.hr || "?") + " (95% CI " + String(s.ciLo || "?") + " to " + String(s.ciHi || "?") + ", p = " + String(s.p || "?") + ").";
      summaryBullets.push(headline);
      if (Number(s.maxBaselineSmd) > 0.10) {
        badNewsSignals.push({
          code: "baseline_imbalance",
          severity: "AMBER",
          plainEnglish: "Baseline groups differ slightly before adjustment (maximum standardized mean difference = " + String(s.maxBaselineSmd) + " > 0.10), so you must report the adjusted model honestly rather than claiming perfect balance."
        });
      }
      if (Number(s.totalEvents || 0) > 0 && Number(s.totalEvents) < 20) {
        badNewsSignals.push({
          code: "sparse_events",
          severity: "AMBER",
          plainEnglish: "Only " + String(s.totalEvents) + " total outcome events occurred, limiting statistical power for subgroup claims."
        });
      }
    } else if (rk === "case-control") {
      headline = "Across matched pairs (" + String(s.discExpCase || "?") + " vs " + String(s.discExpCtrl || "?") + " discordant pairs), McNemar matched OR is " + String(s.mcnemarOr || "?") + " and conditional adjusted OR is " + String(s.adjOr || "?") + " (95% CI " + String(s.ciLo || "?") + " to " + String(s.ciHi || "?") + ").";
      summaryBullets.push(headline);
      if ((Number(s.discExpCase || 0) + Number(s.discExpCtrl || 0)) > 0 && (Number(s.discExpCase || 0) + Number(s.discExpCtrl || 0)) < 25) {
        badNewsSignals.push({
          code: "modest_discordant_pairs",
          severity: "AMBER",
          plainEnglish: "Statistical power in a matched study depends only on discordant pairs; confidence intervals will remain fairly wide."
        });
      }
    } else if (rk === "thesis") {
      headline = "In " + String(s.nTotal || v.rowCount || "?") + " participants, outcome prevalence is " + String(s.prevalencePct || "?") + " (" + String(s.nDr || "?") + "/" + String(s.nTotal || "?") + ") and combined predictive AUROC is " + String(s.aurocCombined || "?") + ".";
      summaryBullets.push(headline);
      if (Number(s.aurocCombined) >= 0.995) {
        badNewsSignals.push({
          code: "possible_leakage",
          severity: "AMBER",
          plainEnglish: "AUROC >= 0.995 strongly indicates outcome leakage or perfect separation; examiners will question model validity."
        });
      }
    } else {
      headline = "Case lab trajectory spans " + String(s.rowCount || v.rowCount || "?") + " timepoints (peak ALT " + String(s.peakAlt || "?") + " U/L, R-ratio " + String(s.rRatio || "?") + ").";
      summaryBullets.push(headline);
    }

    if (s.ciHi != null && s.ciLo != null && Number(s.ciLo) <= 1.0 && Number(s.ciHi) >= 1.0 && rk !== "sr") {
      badNewsSignals.push({
        code: "null_finding_confidence_interval",
        severity: "AMBER",
        plainEnglish: "The primary 95% confidence interval crosses 1.0, meaning your data do NOT prove a statistically significant difference."
      });
    }

    var options = [
      {
        id: "more_followup_or_sample",
        label: "Option 1: Collect More Follow-Up / Sample Size",
        whenToUse: "Use if enrolment is still open and event counts or precision are too low.",
        actionText: "Extend observation window or enrol additional consecutive participants before locking the manuscript."
      },
      {
        id: "exploratory_honest_framing",
        label: "Option 2: Exploratory / Cautious Honest Framing (Recommended)",
        whenToUse: "Use when dataset collection is finished and limitations (heterogeneity, imbalance, or estimator sensitivity) are real.",
        actionText: "Report both primary and sensitivity estimators transparently, explain baseline/heterogeneity limits plainly, and avoid causal claims."
      },
      {
        id: "simpler_outcome_or_model",
        label: "Option 3: Simpler Outcome or Reduced Covariates",
        whenToUse: "Use if multivariable regression suffers zero-cell separation or too many predictors per event.",
        actionText: "Restrict regression covariates to pre-specified core confounders (>= 10 events per predictor)."
      }
    ];

    return {
      routeKey: rk,
      headlinePlainEnglish: headline,
      summaryBullets: summaryBullets,
      hasBadNews: badNewsSignals.length > 0,
      badNewsSignals: badNewsSignals,
      options: options,
      positioningNote: POSITIONING_PROMISE
    };
  }

  /* ── 4. Traffic-Light Aggregator ── */
  function evaluatePhase1Readiness(params) {
    var p = params || {};
    var gates = getGates();
    var ctx = clonePlain(p.context || {});
    if (p.intake && p.intake.title && !ctx.title) ctx.title = p.intake.title;
    if (p.intake && p.intake.authorsText && !ctx.authorsText) ctx.authorsText = p.intake.authorsText;
    if (p.intake && p.intake.institution && !ctx.institution) ctx.institution = p.intake.institution;

    var red = [];
    var amber = [];
    var green = [];

    if (p.journalCheck) {
      if (Array.isArray(p.journalCheck.issues) && p.journalCheck.issues.length) {
        for (var ji = 0; ji < p.journalCheck.issues.length; ji++) red.push(p.journalCheck.issues[ji]);
      } else {
        green.push("Journal limits verified (" + String((p.journalCheck.journalProfile && p.journalCheck.journalProfile.journalName) || "Target Journal") + ").");
      }
      if (Array.isArray(p.journalCheck.warnings)) {
        for (var jw = 0; jw < p.journalCheck.warnings.length; jw++) amber.push(p.journalCheck.warnings[jw]);
      }
    }

    if (p.identityCheck) {
      if (Array.isArray(p.identityCheck.issues) && p.identityCheck.issues.length) {
        for (var ii = 0; ii < p.identityCheck.issues.length; ii++) red.push(p.identityCheck.issues[ii]);
      } else {
        green.push("Real author identity, ethics/waiver, consent, and all 5 signed declarations verified.");
      }
    }

    if (p.datasetValidation) {
      if (Array.isArray(p.datasetValidation.issues) && p.datasetValidation.issues.length) {
        for (var dvi = 0; dvi < p.datasetValidation.issues.length; dvi++) red.push(p.datasetValidation.issues[dvi]);
      } else {
        green.push("Dataset validation passed (" + String(p.datasetValidation.rowCount || 0) + " rows, 0 duplicate IDs, 0 impossible values).");
      }
      if (Array.isArray(p.datasetValidation.warnings)) {
        for (var dvw = 0; dvw < p.datasetValidation.warnings.length; dvw++) amber.push(p.datasetValidation.warnings[dvw]);
      }
    }

    if (p.plainEnglishResults && Array.isArray(p.plainEnglishResults.badNewsSignals)) {
      for (var bni = 0; bni < p.plainEnglishResults.badNewsSignals.length; bni++) {
        var sig = p.plainEnglishResults.badNewsSignals[bni];
        amber.push({
          severity: "AMBER",
          code: sig.code,
          message: sig.plainEnglish
        });
      }
    }

    if (Array.isArray(p.extraIssues)) {
      for (var ei = 0; ei < p.extraIssues.length; ei++) {
        var exIt = p.extraIssues[ei];
        if (!exIt) continue;
        if (String(exIt.severity || "P0").toUpperCase() === "P0") red.push(exIt);
        else amber.push(exIt);
      }
    }

    if (gates && typeof gates.attachGuidedRecovery === "function") {
      gates.attachGuidedRecovery(red, ctx);
    } else {
      attachGuidance(red, ctx);
    }

    var guidedRecovery = [];
    for (var gi = 0; gi < red.length; gi++) {
      if (red[gi] && red[gi].guidance) guidedRecovery.push(red[gi].guidance);
    }

    var light = red.length > 0 ? "RED" : (amber.length > 0 ? "AMBER" : "GREEN");
    return {
      light: light,
      submissionBlocked: red.length > 0,
      positioning: POSITIONING_PROMISE,
      red: red,
      amber: amber,
      green: green,
      guidedRecovery: guidedRecovery
    };
  }

  SMD.phase1 = {
    POSITIONING_PROMISE: POSITIONING_PROMISE,
    BANNED_MARKETING_CLAIMS: BANNED_MARKETING_CLAIMS,
    INTAKE_QUESTIONS: INTAKE_QUESTIONS,
    JOURNAL_PROFILES: JOURNAL_PROFILES,
    REQUIRED_DECLARATIONS: REQUIRED_DECLARATIONS,
    normalizeRouteKey: normalizeRouteKey,
    recommendStudyRoute: recommendStudyRoute,
    loadJournalProfile: loadJournalProfile,
    checkJournalLimits: checkJournalLimits,
    extractEthicsLetterFields: extractEthicsLetterFields,
    validateSignedDeclarations: validateSignedDeclarations,
    validateIdentityEthicsConsent: validateIdentityEthicsConsent,
    validateDatasetPipeline: validateDatasetPipeline,
    buildPlainEnglishResults: buildPlainEnglishResults,
    evaluatePhase1Readiness: evaluatePhase1Readiness
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SMD.phase1;
  }
})(typeof window !== "undefined" ? window : globalThis);
