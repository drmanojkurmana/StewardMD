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
    if (SMD.datasetEngine) return SMD.datasetEngine;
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

  function getSha256(str) {
    var dsMod = getDatasetMod();
    if (dsMod && typeof dsMod.sha256Hex === "function") {
      return dsMod.sha256Hex(String(str || ""));
    }
    return "";
  }

  var JOURNAL_PROFILES = {
    "case": {
      defaultProfileId: "journal_of_medical_case_reports",
      profiles: {
        "journal_of_medical_case_reports": {
          profileId: "journal_of_medical_case_reports",
          journalName: "Journal of Medical Case Reports (BMC)",
          sourceUrl: "https://jmedicalcasereports.biomedcentral.com/submission-guidelines/preparing-your-manuscript/case-report",
          sourceCircularOrSection: "Preparing your manuscript - Case report (BioMed Central / Springer Nature)",
          guidelineExcerpt: "Structured abstract should not exceed 350 words (Background, Case presentation, Conclusions); no strict upper limit on main body word count or reference count.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only (Background, Case Presentation, Discussion, Conclusion); excludes title, abstract, keywords, references, tables, figures, and declarations.",
          isGenericTemplate: false,
          routeKey: "case",
          articleType: "Case Report",
          minMainWords: null,
          maxMainWords: null,
          advisoryMaxMainWords: 3500,
          maxAbstractWords: 350,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: null,
          abstractFormat: "Structured (Background, Case presentation, Conclusions), max 350 words",
          checklistStandard: "CARE 2013 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC approval or formal institutional IRB exemption/waiver letter required",
          consentMode: "De-identified written informed patient consent required"
        },
        "bmj_case_reports": {
          profileId: "bmj_case_reports",
          journalName: "BMJ Case Reports",
          sourceUrl: "https://casereports.bmj.com/pages/authors/",
          sourceCircularOrSection: "Instructions for Authors - Case Report",
          guidelineExcerpt: "Recommended main text up to 3,000 words, summary/abstract up to 250 words, up to 25 references, and up to 4 tables/figures.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only; excludes title page, summary, references, tables, and figures.",
          isGenericTemplate: false,
          routeKey: "case",
          articleType: "Case Report",
          minMainWords: null,
          maxMainWords: 3000,
          maxAbstractWords: 250,
          minReferences: null,
          maxReferences: 25,
          maxTablesFigures: 4,
          abstractFormat: "Summary + Background, Case presentation, Learning points",
          checklistStandard: "CARE 2013 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC exemption or patient consent confirmation required",
          consentMode: "Signed BMJ patient consent PDF required"
        },
        "generic_case_template": {
          profileId: "generic_case_template",
          journalName: "Generic Case Report Advisory Template (Verify Target Journal Instructions)",
          sourceUrl: "",
          sourceCircularOrSection: "Advisory template only",
          guidelineExcerpt: "",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only.",
          isGenericTemplate: true,
          routeKey: "case",
          articleType: "Case Report",
          minMainWords: null,
          maxMainWords: 3500,
          maxAbstractWords: 350,
          minReferences: null,
          maxReferences: 35,
          maxTablesFigures: 5,
          abstractFormat: "Structured (Background, Case Presentation, Conclusion)",
          checklistStandard: "CARE 2013 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC exemption or consent confirmation required",
          consentMode: "De-identified written informed patient consent required"
        }
      }
    },
    "cohort": {
      defaultProfileId: "jama_network_open",
      profiles: {
        "jama_network_open": {
          profileId: "jama_network_open",
          journalName: "JAMA Network Open",
          sourceUrl: "https://jamanetwork.com/journals/jamanetworkopen/pages/instructions-for-authors",
          sourceCircularOrSection: "Instructions for Authors - Original Investigation",
          guidelineExcerpt: "Original Investigation: maximum 3,000 words of main text (excluding abstract, references, tables, figures, and acknowledgments), structured abstract max 350 words, and up to 5 tables and/or figures combined.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only (Introduction, Methods, Results, Discussion, Conclusions); excludes title page, abstract, references, tables, figures, and acknowledgments per JAMA Network Open.",
          isGenericTemplate: false,
          routeKey: "cohort",
          articleType: "Original Investigation",
          minMainWords: null,
          maxMainWords: 3000,
          maxAbstractWords: 350,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: 5,
          abstractFormat: "Structured (Importance, Objective, Design/Setting/Participants, Exposures, Main Outcomes and Measures, Results, Conclusions and Relevance), max 350 words",
          checklistStandard: "STROBE Cohort Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval number, date, and signed PDF required",
          consentMode: "Written informed consent or approved retrospective IEC waiver required"
        },
        "bmj_open_cohort": {
          profileId: "bmj_open_cohort",
          journalName: "BMJ Open",
          sourceUrl: "https://bmjopen.bmj.com/pages/authors/",
          sourceCircularOrSection: "Instructions for Authors - Original Research",
          guidelineExcerpt: "Original Research: target up to 4,000 words main text (excluding title page, abstract, references, and tables), structured abstract max 300 words, up to 5 tables/figures.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only; excludes title page, abstract, references, and tables.",
          isGenericTemplate: false,
          routeKey: "cohort",
          articleType: "Original Research",
          minMainWords: null,
          maxMainWords: 4000,
          maxAbstractWords: 300,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: 5,
          abstractFormat: "Structured (Objectives, Design, Setting, Participants, Interventions, Primary and secondary outcome measures, Results, Conclusions), max 300 words",
          checklistStandard: "STROBE Cohort Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval PDF required",
          consentMode: "Written consent or ethics-approved de-identified waiver"
        },
        "generic_cohort_template": {
          profileId: "generic_cohort_template",
          journalName: "Generic Observational Cohort Advisory Template (Verify Target Journal Instructions)",
          sourceUrl: "",
          sourceCircularOrSection: "Advisory template only",
          guidelineExcerpt: "",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only.",
          isGenericTemplate: true,
          routeKey: "cohort",
          articleType: "Original Article (Cohort Study)",
          minMainWords: null,
          maxMainWords: 4500,
          maxAbstractWords: 350,
          minReferences: null,
          maxReferences: 50,
          maxTablesFigures: 8,
          abstractFormat: "Structured (Background, Methods, Results, Conclusions)",
          checklistStandard: "STROBE Cohort Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval PDF required",
          consentMode: "Written informed consent or approved IEC waiver"
        }
      }
    },
    "case-control": {
      defaultProfileId: "bmj_open",
      profiles: {
        "bmj_open": {
          profileId: "bmj_open",
          journalName: "BMJ Open",
          sourceUrl: "https://bmjopen.bmj.com/pages/authors/",
          sourceCircularOrSection: "Instructions for Authors - Original Research",
          guidelineExcerpt: "Original Research: target up to 4,000 words main text (excluding title page, abstract, references, and tables), structured abstract max 300 words, up to 5 tables/figures.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only; excludes title page, abstract, references, tables, and figures per BMJ Open.",
          isGenericTemplate: false,
          routeKey: "case-control",
          articleType: "Original Research",
          minMainWords: null,
          maxMainWords: 4000,
          maxAbstractWords: 300,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: 5,
          abstractFormat: "Structured (Objectives, Design, Setting, Participants, Primary and secondary outcome measures, Results, Conclusions), max 300 words",
          checklistStandard: "STROBE Case-Control Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval number, date, and signed PDF required",
          consentMode: "Signed written informed consent PDF required"
        },
        "ijmr": {
          profileId: "ijmr",
          journalName: "Indian Journal of Medical Research (IJMR)",
          sourceUrl: "https://journals.lww.com/ijmr/Pages/informationforauthors.aspx",
          sourceCircularOrSection: "Information for Authors - Original Article",
          guidelineExcerpt: "Original Article: main text up to 3,000 words, structured abstract up to 250 words, up to 35 references, and up to 5 tables/figures.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only; excludes abstract, references, tables, and figures.",
          isGenericTemplate: false,
          routeKey: "case-control",
          articleType: "Original Article",
          minMainWords: null,
          maxMainWords: 3000,
          maxAbstractWords: 250,
          minReferences: null,
          maxReferences: 35,
          maxTablesFigures: 5,
          abstractFormat: "Structured (Background & Objectives, Methods, Results, Interpretation & Conclusions), max 250 words",
          checklistStandard: "STROBE Case-Control Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval PDF required",
          consentMode: "Signed written informed consent PDF required"
        },
        "generic_case_control_template": {
          profileId: "generic_case_control_template",
          journalName: "Generic Case-Control Advisory Template (Verify Target Journal Instructions)",
          sourceUrl: "",
          sourceCircularOrSection: "Advisory template only",
          guidelineExcerpt: "",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only.",
          isGenericTemplate: true,
          routeKey: "case-control",
          articleType: "Original Article (Matched Case-Control Study)",
          minMainWords: null,
          maxMainWords: 4500,
          maxAbstractWords: 350,
          minReferences: null,
          maxReferences: 50,
          maxTablesFigures: 8,
          abstractFormat: "Structured (Background, Methods, Results, Conclusions)",
          checklistStandard: "STROBE Case-Control Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC/IRB approval PDF required",
          consentMode: "Signed written informed consent PDF required"
        }
      }
    },
    "sr": {
      defaultProfileId: "the_bmj_sr",
      profiles: {
        "the_bmj_sr": {
          profileId: "the_bmj_sr",
          journalName: "The BMJ",
          sourceUrl: "https://www.bmj.com/about-bmj/resources-authors/article-types",
          sourceCircularOrSection: "Resources for Authors - Research (PRISMA Systematic Review)",
          guidelineExcerpt: "PRISMA-structured abstract up to 400 words for systematic reviews and meta-analyses; no rigid main-body word cap (concise prose recommended).",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only (Introduction, Methods, Results, Discussion); excludes title, abstract, references, tables, and figures.",
          isGenericTemplate: false,
          routeKey: "sr",
          articleType: "Research (Systematic Review and Meta-Analysis)",
          minMainWords: null,
          maxMainWords: null,
          advisoryMaxMainWords: 4500,
          maxAbstractWords: 400,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: null,
          abstractFormat: "PRISMA-structured abstract, up to 400 words",
          checklistStandard: "PRISMA 2020 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IRB exemption / waiver letter or secondary-data ethics confirmation required",
          consentMode: "Not applicable (aggregate published trial summary counts)"
        },
        "systematic_reviews_bmc": {
          profileId: "systematic_reviews_bmc",
          journalName: "Systematic Reviews (BMC)",
          sourceUrl: "https://systematicreviewsjournal.biomedcentral.com/submission-guidelines/preparing-your-manuscript/research",
          sourceCircularOrSection: "Preparing your manuscript - Research",
          guidelineExcerpt: "Structured abstract max 350 words (Background, Methods, Results, Conclusions); no strict main-text word cap.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only; excludes abstract, references, tables, and figures.",
          isGenericTemplate: false,
          routeKey: "sr",
          articleType: "Research (Systematic Review)",
          minMainWords: null,
          maxMainWords: null,
          maxAbstractWords: 350,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: null,
          abstractFormat: "Structured (Background, Methods, Results, Conclusions), max 350 words",
          checklistStandard: "PRISMA 2020 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IRB exemption attestation required",
          consentMode: "Not applicable (published aggregate data)"
        },
        "generic_sr_template": {
          profileId: "generic_sr_template",
          journalName: "Generic Systematic Review Advisory Template (Verify Target Journal Instructions)",
          sourceUrl: "",
          sourceCircularOrSection: "Advisory template only",
          guidelineExcerpt: "",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only.",
          isGenericTemplate: true,
          routeKey: "sr",
          articleType: "Systematic Review and Meta-Analysis",
          minMainWords: null,
          maxMainWords: 6000,
          maxAbstractWords: 400,
          minReferences: null,
          maxReferences: 80,
          maxTablesFigures: 10,
          abstractFormat: "Structured PRISMA Abstract",
          checklistStandard: "PRISMA 2020 Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IRB exemption attestation required",
          consentMode: "Not applicable (aggregate published trial counts)"
        }
      }
    },
    "thesis": {
      defaultProfileId: "rguhs_pg_dissertation",
      profiles: {
        "rguhs_pg_dissertation": {
          profileId: "rguhs_pg_dissertation",
          journalName: "Rajiv Gandhi University of Health Sciences (RGUHS)",
          sourceUrl: "https://www.rguhs.ac.in/",
          guidelineCaptureUrl: "https://www.rguhs.ac.in/",
          sourceCircularOrSection: "RGUHS Official Portal (https://www.rguhs.ac.in/) - Postgraduate Dissertation Format",
          guidelineExcerpt: "Rajiv Gandhi University of Health Sciences, Karnataka, Bangalore, India (A State Health Science University, Govt. of Karnataka) - Postgraduate MD/MS Dissertation format with required chapters, IEC approval, bilingual consent, and university plagiarism check.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body chapters (Introduction through Summary & Conclusion) + separate Abstract section word count; frontmatter, references, and annexures counted separately.",
          isGenericTemplate: false,
          routeKey: "thesis",
          articleType: "Postgraduate MD/MS Dissertation (STROBE / Cross-Sectional)",
          minMainWords: null,
          maxMainWords: null,
          maxAbstractWords: null,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: null,
          abstractFormat: "Structured University Dissertation Abstract + Chapter Format",
          checklistStandard: "University Dissertation / STROBE Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "Institutional Ethics Committee approval number, date, and PDF required + verified Plagiarism Certificate (DrillBit/Turnitin)",
          consentMode: "Signed Bilingual Informed Consent (English + Regional Script) required"
        },
        "ntruhs_pg_dissertation": {
          profileId: "ntruhs_pg_dissertation",
          journalName: "Dr. NTR University of Health Sciences (NTRUHS)",
          sourceUrl: "https://drntr.uhsap.in/",
          sourceCircularOrSection: "Dr. NTRUHS PG Medical Dissertation Format & Checklist Guidelines",
          guidelineExcerpt: "Dr. NTRUHS MD/MS Dissertation: structured chapters, IEC approval certificate, plagiarism check, Vancouver references, and bilingual consent annexure; no rigid upper word cap.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body chapters + separate Abstract word count.",
          isGenericTemplate: false,
          routeKey: "thesis",
          articleType: "Postgraduate MD/MS Dissertation",
          minMainWords: null,
          maxMainWords: null,
          maxAbstractWords: null,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: null,
          abstractFormat: "Structured University Dissertation Format",
          checklistStandard: "University Dissertation / STROBE Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC approval PDF + University Plagiarism Certificate required",
          consentMode: "Signed Bilingual Informed Consent required"
        },
        "generic_thesis_template": {
          profileId: "generic_thesis_template",
          journalName: "Generic Indian PG Medical Dissertation Template (Verify University Circular)",
          sourceUrl: "",
          sourceCircularOrSection: "Advisory template only",
          guidelineExcerpt: "",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body chapters + separate Abstract word count.",
          isGenericTemplate: true,
          routeKey: "thesis",
          articleType: "Postgraduate MD/MS Dissertation",
          minMainWords: null,
          maxMainWords: null,
          maxAbstractWords: null,
          minReferences: null,
          maxReferences: null,
          maxTablesFigures: null,
          abstractFormat: "Structured University Dissertation Format",
          checklistStandard: "University Dissertation / STROBE Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "IEC approval PDF + University Plagiarism Certificate required",
          consentMode: "Signed Bilingual Informed Consent required"
        }
      }
    },
    "cross_sectional": {
      defaultProfileId: "bmj_open_cross_sectional",
      profiles: {
        "bmj_open_cross_sectional": {
          profileId: "bmj_open_cross_sectional",
          journalName: "BMJ Open (Cross-Sectional Research)",
          sourceUrl: "https://bmjopen.bmj.com/pages/authors/#research",
          sourceCircularOrSection: "BMJ Open Author Guidelines -> Research Articles (Cross-Sectional STROBE)",
          guidelineExcerpt: "BMJ Open Research (Cross-Sectional): Structured abstract up to 300 words, main text up to 4,000 words excluding abstract/references/tables/figures, up to 5 tables and figures in main text, STROBE Cross-Sectional checklist required.",
          limitsVerifiedDate: "2026-12-17",
          countingMethod: "Main body prose only (excluding title, abstract, references, tables, figures, and supplementary files).",
          isGenericTemplate: false,
          routeKey: "cross_sectional",
          articleType: "Original Cross-Sectional Study (STROBE)",
          minMainWords: null,
          maxMainWords: 4000,
          maxAbstractWords: 300,
          minReferences: null,
          maxReferences: 60,
          maxTablesFigures: 5,
          abstractFormat: "Structured (Objectives, Design, Setting, Participants, Primary/Secondary Outcomes, Results, Conclusions)",
          checklistStandard: "STROBE Cross-Sectional Checklist",
          requiredDeclarations: ["funding", "coi", "credit", "dataAvailability", "aiUse"],
          ethicsMode: "Institutional Ethics Committee approval or documented exemption required",
          consentMode: "Written informed consent or ethics waiver required"
        }
      }
    }
  };

  /* Stamp recomputable SHA-256 digests onto sourced guideline excerpts */
  (function stampJournalDigests() {
    for (var rk in JOURNAL_PROFILES) {
      if (!Object.prototype.hasOwnProperty.call(JOURNAL_PROFILES, rk)) continue;
      var profs = JOURNAL_PROFILES[rk].profiles || {};
      for (var pid in profs) {
        if (!Object.prototype.hasOwnProperty.call(profs, pid)) continue;
        var pr = profs[pid];
        if (pr && pr.guidelineExcerpt) {
          pr.guidelineExcerptSha256 = getSha256(pr.guidelineExcerpt);
        }
      }
    }
  })();

  function normalizeRouteKey(rawType) {
    var s = String(rawType || "").toLowerCase();
    if (s.indexOf("systematic") >= 0 || s.indexOf("meta-analysis") >= 0 || s.indexOf("meta analysis") >= 0 || s === "sr") return "sr";
    if (s.indexOf("cross_sectional") >= 0 || s.indexOf("cross-sectional") >= 0 || s.indexOf("cross sectional") >= 0) return "cross_sectional";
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
    var cloned = clonePlain(prof);
    if (cloned && cloned.guidelineExcerpt && !cloned.guidelineExcerptSha256) {
      cloned.guidelineExcerptSha256 = getSha256(cloned.guidelineExcerpt);
    }
    if (cloned && cloned.guidelineExcerptSha256) {
      cloned.excerptTextSha256Only = cloned.guidelineExcerptSha256;
      cloned.excerptHashNote = "Hash of profile excerpt text only (NOT live capture evidence; see capturedSourceSha256 in guideline-source.txt).";
    }
    return cloned;
  }

  function recommendStudyRoute(answers) {
    var a = answers || {};
    var ambiguities = [];
    var candidates = [];
    var ambiguityType = "";

    if ((a.q2_comparison === "cross_sectional_predictors" || a.q3_outcomeTiming === "point_prevalence") && a.q5_goal === "journal_cohort") {
      ambiguityType = "cross_sectional_vs_cohort";
      ambiguities.push("You selected a single-timepoint prevalence/predictor structure while asking for a longitudinal Cohort journal article.");
      candidates.push({ routeKey: "cohort", label: "Cohort Study (STROBE)", oneTapPickLabel: "Use Cohort (Follow-up over months/years)", plainEnglishWhenToPick: "Pick Cohort only if patients were followed over months/years for new outcomes (person-years / KM)." });
      candidates.push({ routeKey: "cross_sectional", label: "Cross-Sectional Journal Study (STROBE)", oneTapPickLabel: "Use Cross-Sectional Journal Study (Single clinic visit)", plainEnglishWhenToPick: "Pick Cross-Sectional if all variables and outcomes were measured at a single clinic visit for a journal paper (not a PG dissertation)." });
    } else if (a.q2_comparison === "exposed_vs_unexposed_followup" && a.q3_outcomeTiming === "point_prevalence") {
      ambiguityType = "cross_sectional_vs_cohort";
      ambiguities.push("You indicated exposed vs unexposed follow-up groups alongside single-visit prevalence timing.");
      candidates.push({ routeKey: "cohort", label: "Cohort Study (STROBE)", oneTapPickLabel: "Use Cohort (Longitudinal follow-up)", plainEnglishWhenToPick: "Pick Cohort when follow-up time (months/person-years) separates exposure from outcome." });
      candidates.push({ routeKey: "case-control", label: "Matched Case-Control Study (STROBE)", oneTapPickLabel: "Use Case-Control (Retrospective matching)", plainEnglishWhenToPick: "Pick Case-Control if you started by identifying outcomes/cases vs non-cases and looked backward." });
    }

    if (a.q5_goal === "pg_thesis" && (a.q1_dataSource === "single_patient" || a.q4_sampleSizeBand === "1" || a.q2_comparison === "none_single_case")) {
      ambiguityType = "thesis_vs_single_case";
      ambiguities.push("A single-patient clinical episode cannot fulfill a Postgraduate MD/MS/DNB Dissertation, which requires a sample dataset and master chart.");
      candidates.push({ routeKey: "case", label: "Single-Patient Case Report (CARE)", oneTapPickLabel: "Use Case Report (1 patient)", plainEnglishWhenToPick: "Pick Case Report if you only have 1 interesting patient and want a journal case report." });
      candidates.push({ routeKey: "thesis", label: "Postgraduate Dissertation (Thesis)", oneTapPickLabel: "Use PG Thesis (50-100+ patients)", plainEnglishWhenToPick: "Pick Thesis if you are enrolling >= 50-100+ consecutive patients under IEC thesis protocol." });
    }

    if ((a.q1_dataSource === "published_papers" || a.q5_goal === "journal_sr") && (a.q2_comparison === "none_single_case" || a.q3_outcomeTiming === "serial_case_days" || a.picoDefined === false)) {
      ambiguityType = "sr_without_pico";
      ambiguities.push("Systematic Review & Meta-Analysis requires an explicit PICO question and comparative trial arms rather than single-patient timelines.");
      candidates.push({ routeKey: "sr", label: "Systematic Review & Meta-Analysis (PRISMA 2020)", oneTapPickLabel: "Define PICO & Use Systematic Review", plainEnglishWhenToPick: "Define P (population), I (intervention), C (control), O (outcome) first before searching databases." });
      candidates.push({ routeKey: "case", label: "Clinical Case Report (CARE)", oneTapPickLabel: "Switch to Case Report (1 hospital patient)", plainEnglishWhenToPick: "Pick Case Report instead if summarizing your own single hospital patient with serial lab days." });
    }

    if (ambiguities.length) {
      var clarQ = "Your answers point to more than one design. Pick which situation matches your real data below so ResearchMD never puts you in the wrong checklist or statistics model:";
      var ambIssue = [{
        severity: "P0",
        code: "ambiguous_study_route",
        ambiguityType: ambiguityType,
        ambiguityReasons: ambiguities,
        candidateRoutes: candidates,
        clarificationQuestion: clarQ,
        message: "Clarify conflicting study answers before picking a template: " + ambiguities.join(" ")
      }];
      attachGuidance(ambIssue, { studyType: "intake", title: "Study Design Route Clarification" });
      return {
        needsClarification: true,
        ambiguityType: ambiguityType,
        routeKey: null,
        studyType: null,
        reportingGuideline: null,
        recommendedScreen: null,
        ambiguityReasons: ambiguities,
        candidateRoutes: candidates,
        clarificationQuestion: clarQ,
        issues: ambIssue,
        journalProfile: null
      };
    }

    var routeKey = "cohort";
    var rationale = "";
    if (a.q5_goal === "pg_thesis" || a.q5_goal === "thesis") {
      routeKey = "thesis";
      rationale = "Selected Postgraduate University Dissertation format (RGUHS/NTRUHS chapters, bilingual consent, Master Chart analysis, and >=30 references).";
    } else if (a.q5_goal === "journal_cross_sectional" || a.q5_goal === "cross_sectional") {
      routeKey = "cross_sectional";
      rationale = "Selected Cross-Sectional Journal Study (STROBE Cross-Sectional checklist, single-visit prevalence/predictors, BMJ Open research format).";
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
      "cross_sectional": "Cross-Sectional study",
      "thesis": "Postgraduate Dissertation (Thesis)"
    };
    var guidelineMap = {
      "case": "CARE 2013",
      "cohort": "STROBE Cohort",
      "cross_sectional": "STROBE Cross-Sectional",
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
      needsClarification: false,
      routeKey: routeKey,
      studyType: studyTypeMap[routeKey],
      reportingGuideline: guidelineMap[routeKey],
      recommendedScreen: screenMap[routeKey],
      plainEnglishRationale: rationale,
      ambiguityReasons: [],
      candidateRoutes: [],
      issues: [],
      journalProfile: profile
    };
  }

  function computeManuscriptMetrics(sections, references, tables, figures, pdfText) {
    var secs = Array.isArray(sections) ? sections : [];
    var mainWords = 0;
    var abstractWords = 0;
    var secTables = 0;
    var secFigures = 0;
    var i;
    var countW = function (txt) {
      var t = String(txt || "").replace(/\{\{stat:[a-zA-Z0-9_]+\}\}/g, "0").trim();
      return t ? t.split(/\s+/).length : 0;
    };
    for (i = 0; i < secs.length; i++) {
      var s = secs[i] || {};
      var sid = String(s.id || "").toLowerCase();
      var hd = String(s.heading || "").toLowerCase();
      var wc = countW(s.text || "");
      if (s.table) secTables += 1;
      if (Array.isArray(s.tables)) secTables += s.tables.length;
      if (s.figure) secFigures += 1;
      if (Array.isArray(s.figures)) secFigures += s.figures.length;
      if (sid === "abstract" || hd === "abstract") {
        abstractWords += wc;
      } else if (/^(?:title|keywords|references|bibliography|declarations|cover|toc)$/.test(sid) || /^annexure/i.test(sid) || /^annexure/i.test(hd) || /^references$/i.test(hd)) {
        continue;
      } else {
        mainWords += wc;
      }
    }
    var pdfStr = String(pdfText || "");
    var totalPdfWords = pdfStr ? countW(pdfStr) : (mainWords + abstractWords);
    var refsCnt = Array.isArray(references) ? references.length : 0;
    var tblMatches = {};
    var figMatches = {};
    if (pdfStr) {
      var tRe = /(?:^|\n)\s*Table\s+(\d+)\.\s+[A-Z0-9]/g;
      var tm;
      while ((tm = tRe.exec(pdfStr)) !== null) { tblMatches[tm[1]] = true; }
      var fRe = /(?:^|\n)\s*Figure\s+(\d+)\.\s+[A-Z0-9]/g;
      var fm;
      while ((fm = fRe.exec(pdfStr)) !== null) { figMatches[fm[1]] = true; }
    }
    var pdfTblCnt = Object.keys(tblMatches).length;
    var pdfFigCnt = Object.keys(figMatches).length;
    var explicitTblCnt = Array.isArray(tables) ? tables.length : 0;
    var explicitFigCnt = Array.isArray(figures) ? figures.length : 0;
    var tblCnt = Math.max(explicitTblCnt, secTables, pdfTblCnt);
    var figCnt = Math.max(explicitFigCnt, secFigures, pdfFigCnt);
    return {
      mainWords: mainWords,
      abstractWords: abstractWords,
      totalPdfWords: totalPdfWords,
      referencesCount: refsCnt,
      tablesCount: tblCnt,
      figuresCount: figCnt,
      tablesAndFiguresCount: tblCnt + figCnt,
      countingMethod: "Main body prose only (sections excluding title, abstract, keywords, references, declarations, and annexures); abstractWords from Abstract section; tablesCount/figuresCount from manuscript sections and captioned PDF tables/figures; totalPdfWords reported separately."
    };
  }

  function checkJournalLimits(metrics, journalProfile, context) {
    var m = metrics || {};
    var p = journalProfile || loadJournalProfile((context && context.studyType) || "cohort");
    var issues = [];
    var warnings = [];
    var mainWords = Number(m.mainWords || 0);
    var absWords = Number(m.abstractWords || 0);
    var totalPdfWords = m.totalPdfWords != null ? Number(m.totalPdfWords) : mainWords;
    var refs = Number(m.referencesCount || 0);
    var tablesCnt = Number(m.tablesCount || 0);
    var figuresCnt = Number(m.figuresCount || 0);
    var tablesFiguresCnt = m.tablesAndFiguresCount != null ? Number(m.tablesAndFiguresCount) : (tablesCnt + figuresCnt);
    var actualMetrics = {
      mainWords: mainWords,
      abstractWords: absWords,
      totalPdfWords: totalPdfWords,
      referencesCount: refs,
      tablesCount: tablesCnt,
      figuresCount: figuresCnt,
      tablesAndFiguresCount: tablesFiguresCnt,
      countingMethod: String(m.countingMethod || p.countingMethod || "Main body prose only (excluding title, abstract, references, tables, figures).")
    };
    var isUnverified = String(p.limitsVerifiedStatus || "").toUpperCase() === "UNVERIFIED";
    var passLabel = isUnverified ? "PASS_UNVERIFIED" : "PASS";
    var comparisons = [
      { field: "mainWords", limitType: "journal_limit", actual: mainWords, minLimit: p.minMainWords || null, maxLimit: p.maxMainWords || null, status: (p.maxMainWords && mainWords > p.maxMainWords) ? "RED" : passLabel },
      { field: "abstractWords", limitType: "internal_sanity_floor_plus_journal_max", sanityFloor: 50, actual: absWords, minLimit: 50, maxLimit: p.maxAbstractWords || null, status: ((absWords > 0 && absWords < 50) || (p.maxAbstractWords && absWords > p.maxAbstractWords)) ? "RED" : passLabel },
      { field: "referencesCount", limitType: "journal_limit", actual: refs, minLimit: p.minReferences || null, maxLimit: p.maxReferences || null, status: (p.maxReferences && refs > p.maxReferences) ? "RED" : passLabel },
      { field: "tablesAndFiguresCount", limitType: "journal_limit", actual: tablesFiguresCnt, minLimit: null, maxLimit: p.maxTablesFigures || null, status: (p.maxTablesFigures && tablesFiguresCnt > p.maxTablesFigures) ? "RED" : passLabel }
    ];

    if (absWords < 50) {
      issues.push({
        severity: "P0",
        code: "abstract_extraction_suspect",
        actual: absWords,
        minSanityFloor: 50,
        journalName: p.journalName,
        message: "Abstract word count (" + absWords + ") is below the 50-word sanity floor (check whether TOC/heading extraction mis-sliced the Abstract)."
      });
    }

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

    if (p.maxTablesFigures && tablesFiguresCnt > p.maxTablesFigures) {
      issues.push({
        severity: "P0",
        code: "journal_limit_exceeded",
        limitField: "tablesAndFiguresCount",
        actual: tablesFiguresCnt,
        limit: p.maxTablesFigures,
        journalName: p.journalName,
        message: "Combined tables + figures count (" + tablesFiguresCnt + ") exceeds " + p.journalName + " cap (" + p.maxTablesFigures + ")."
      });
    }

    attachGuidance(issues, clonePlain(context || { title: p.journalName, studyType: p.routeKey }));
    return {
      withinLimits: issues.length === 0,
      withinLimitsStatus: issues.length === 0 ? passLabel : "FAIL",
      withinLimitsVerified: !isUnverified,
      limitsVerifiedStatus: isUnverified ? "UNVERIFIED" : (p.limitsVerifiedStatus || "VERIFIED"),
      withinLimitsQualifier: isUnverified ? "Counts fit cached limits, but target journal/university limits are UNVERIFIED against the live source page. Check the official URL before submitting." : null,
      actualMetrics: actualMetrics,
      comparisons: comparisons,
      journalProfile: p,
      issues: issues,
      warnings: warnings
    };
  }

  function checkJournalProfileSourcing(journalProfile, checkRes, context) {
    var p = journalProfile || {};
    var issues = [];
    var ctx = context || { title: p.journalName || "Journal Profile", studyType: p.routeKey || "" };
    if (!p.isGenericTemplate) {
      var expectedSha = p.guidelineExcerpt ? getSha256(p.guidelineExcerpt) : "";
      var isHonestUnverified = String(p.limitsVerifiedStatus || "").toUpperCase() === "UNVERIFIED";
      if (!/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(String(p.sourceUrl || "")) || (!isHonestUnverified && !String(p.limitsVerifiedDate || "").trim()) || !String(p.guidelineExcerpt || "").trim() || (expectedSha && String(p.guidelineExcerptSha256 || "") !== expectedSha)) {
        issues.push({
          severity: "P0",
          code: "unsourced_journal_profile",
          profileId: p.profileId || "",
          journalName: p.journalName || "",
          message: "Named journal profile '" + String(p.journalName || p.profileId || "unknown") + "' lacks an official instructions sourceUrl, limitsVerifiedDate, or hash-verified guidelineExcerpt."
        });
      }
      var pidLow = String(p.profileId || "").toLowerCase();
      var jNameLow = String(p.journalName || "").toLowerCase();
      if ((pidLow.indexOf("jama") >= 0 && jNameLow.indexOf("jama") < 0) ||
          (pidLow.indexOf("bmj") >= 0 && jNameLow.indexOf("bmj") < 0) ||
          (pidLow.indexOf("lancet") >= 0 && jNameLow.indexOf("lancet") < 0) ||
          (pidLow.indexOf("ijmr") >= 0 && jNameLow.indexOf("ijmr") < 0) ||
          (pidLow.indexOf("rguhs") >= 0 && jNameLow.indexOf("rguhs") < 0) ||
          (pidLow.indexOf("ntruhs") >= 0 && jNameLow.indexOf("ntruhs") < 0) ||
          /\//.test(String(p.journalName || "").replace(/MD\/MS/g, "").replace(/https?:\/\/\S+/g, ""))) {
        issues.push({
          severity: "P0",
          code: "unsourced_journal_profile",
          profileId: p.profileId || "",
          journalName: p.journalName || "",
          message: "Journal profile ID ('" + String(p.profileId || "") + "') does not match journalName ('" + String(p.journalName || "") + "') or uses a generic slash label."
        });
      }
    }
    if (!checkRes || !checkRes.actualMetrics || !Array.isArray(checkRes.comparisons) || !checkRes.comparisons.length) {
      issues.push({
        severity: "P0",
        code: "unsourced_journal_profile",
        profileId: p.profileId || "",
        message: "Journal limits check is missing actualMetrics and per-field limit comparisons."
      });
    }
    attachGuidance(issues, ctx);
    return issues;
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

  function extractEmailAddress(str) {
    var m = String(str || "").match(/<\s*([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)\s*>/);
    if (m) return m[1].trim().toLowerCase();
    var m2 = String(str || "").match(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/);
    return m2 ? m2[1].trim().toLowerCase() : "";
  }

  function buildSigningAttestationReceipt(declObj, signingMeta, bindMeta) {
    var d = (declObj && typeof declObj === "object") ? declObj : {};
    var sm = (signingMeta && typeof signingMeta === "object") ? signingMeta : {};
    var bm = (bindMeta && typeof bindMeta === "object") ? bindMeta : {};
    var authorsRaw = Array.isArray(bm.authorsText) ? bm.authorsText.join(", ") : String(bm.authorsText || sm.authorsText || "");
    var listedAuthors = authorsRaw ? authorsRaw.split(",").map(function (a) { return String(a || "").trim(); }).filter(Boolean) : [];
    var emailMapRaw = (bm.coAuthorEmails && typeof bm.coAuthorEmails === "object") ? bm.coAuthorEmails : ((sm.coAuthorEmails && typeof sm.coAuthorEmails === "object") ? sm.coAuthorEmails : {});
    var emailLookup = {};
    var ek;
    for (ek in emailMapRaw) {
      if (Object.prototype.hasOwnProperty.call(emailMapRaw, ek) && emailMapRaw[ek]) {
        emailLookup[String(ek || "").replace(/<[^>]+>/g, "").trim().toLowerCase()] = String(emailMapRaw[ek]).trim().toLowerCase();
      }
    }
    var seenNames = {};
    var signerMap = {};
    var distinctSigners = [];
    var perDeclarationReceipts = {};
    var datasetHash = String(bm.datasetHash || sm.datasetHash || "");
    var titleStr = String(bm.title || sm.title || "");
    var i;
    for (i = 0; i < REQUIRED_DECLARATIONS.length; i++) {
      var item = REQUIRED_DECLARATIONS[i];
      var entry = d[item.key] || {};
      var sb = String(entry.signedBy || "").trim();
      var sat = String(entry.signedAt || "").trim();
      var stmt = String(entry.statement || "").trim();
      var sbClean = sb.replace(/<[^>]+>/g, "").trim();
      var sEmail = extractEmailAddress(sb) || String(entry.signerEmail || "").trim().toLowerCase() || (sbClean ? (emailLookup[sbClean.toLowerCase()] || "") : "");
      if (!sEmail && sbClean && listedAuthors.length && sbClean.toLowerCase() === listedAuthors[0].replace(/<[^>]+>/g, "").trim().toLowerCase()) {
        sEmail = String(bm.correspondingEmail || sm.correspondingEmail || "").trim().toLowerCase();
      }
      var sbCanonical = (sbClean && sEmail && sb.indexOf("<") < 0) ? (sbClean + " <" + sEmail + ">") : sb;
      var signedOk = Boolean(entry.confirmedByUser === true || (entry.qaSimulatedAutoSigned === true && /QA_SIMULATED/i.test(String(sm.signingProvenanceMode || ""))));
      if (signedOk && sbCanonical) {
        if (sbClean && !seenNames[sbClean.toLowerCase()]) {
          seenNames[sbClean.toLowerCase()] = true;
          distinctSigners.push(sbCanonical);
        }
        if (sbClean) {
          var sk = sbClean.toLowerCase();
          if (!signerMap[sk]) {
            signerMap[sk] = { name: sbClean, email: sEmail, hasBoundEmail: Boolean(sEmail), declarationsSigned: [] };
          } else if (!signerMap[sk].email && sEmail) {
            signerMap[sk].email = sEmail;
            signerMap[sk].hasBoundEmail = true;
          }
          signerMap[sk].declarationsSigned.push(item.key);
        }
      }
      var canonicalInput = [item.key, sbCanonical, sat, stmt, datasetHash, titleStr].join("|");
      perDeclarationReceipts[item.key] = {
        signed: Boolean(signedOk && sbCanonical && sat),
        signedBy: sbCanonical,
        signerName: sbClean,
        signerEmail: sEmail,
        signedAt: sat,
        canonicalInput: canonicalInput,
        attestationSha256: getSha256(canonicalInput)
      };
    }
    var missingCoAuthors = [];
    for (var li = 0; li < listedAuthors.length; li++) {
      var authName = listedAuthors[li].replace(/<[^>]+>/g, "").trim();
      if (authName && !seenNames[authName.toLowerCase()]) {
        missingCoAuthors.push(authName);
      }
    }
    var signerIdentities = [];
    var unboundSigners = [];
    var smk;
    for (smk in signerMap) {
      if (Object.prototype.hasOwnProperty.call(signerMap, smk)) {
        signerIdentities.push(signerMap[smk]);
        if (!signerMap[smk].email) unboundSigners.push(signerMap[smk].name);
      }
    }
    var allSignersHaveBoundEmail = signerIdentities.length > 0 && unboundSigners.length === 0;
    var allListedAuthorsSigned = listedAuthors.length > 0 && missingCoAuthors.length === 0 && distinctSigners.length > 0;
    var canonicalReceiptPayload = JSON.stringify(perDeclarationReceipts);
    return {
      schemaVersion: "v48-signing-attestation-receipt",
      signingProvenanceMode: String(sm.signingProvenanceMode || "UNSPECIFIED"),
      sessionId: String(sm.sessionId || ""),
      datasetHash: datasetHash,
      listedAuthors: listedAuthors,
      listedAuthorsCount: listedAuthors.length,
      distinctSigners: distinctSigners,
      distinctSignerCount: distinctSigners.length,
      signerIdentities: signerIdentities,
      unboundSigners: unboundSigners,
      allSignersHaveBoundEmail: allSignersHaveBoundEmail,
      missingCoAuthors: missingCoAuthors,
      allListedAuthorsSigned: allListedAuthorsSigned,
      perDeclarationReceipts: perDeclarationReceipts,
      canonicalReceiptPayload: canonicalReceiptPayload,
      receiptSha256: getSha256(canonicalReceiptPayload)
    };
  }

  function validateSignedDeclarations(declObj, context, signingMeta) {
    var d = (declObj && typeof declObj === "object") ? declObj : {};
    var sm = (signingMeta && typeof signingMeta === "object") ? signingMeta : {};
    var missing = [];
    var unsigned = [];
    var parsedTimes = [];
    var i;
    for (i = 0; i < REQUIRED_DECLARATIONS.length; i++) {
      var item = REQUIRED_DECLARATIONS[i];
      var entry = d[item.key];
      if (!entry || typeof entry !== "object" || !String(entry.statement || "").trim()) {
        missing.push(item.label + " (" + item.key + ")");
      } else if ((entry.confirmedByUser !== true && !(entry.qaSimulatedAutoSigned === true && /QA_SIMULATED/i.test(String(sm.signingProvenanceMode || "")))) || !String(entry.signedAt || "").trim()) {
        unsigned.push(item.label + " (" + item.key + ")");
      } else {
        var ms = Date.parse(String(entry.signedAt).trim());
        if (isNaN(ms)) {
          unsigned.push(item.label + " (" + item.key + " invalid timestamp)");
        } else {
          parsedTimes.push(ms);
        }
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
    }

    var signerId = String(sm.signerIdentity || (d.funding && d.funding.signedBy) || "").trim();
    var sessId = String(sm.sessionId || "").trim();
    var provMode = String(sm.signingProvenanceMode || "").trim();
    var multiSigner = /,|&|\band\b/i.test(signerId.replace(/<[^>]+>/g, ""));
    if (!multiSigner) {
      for (i = 0; i < REQUIRED_DECLARATIONS.length; i++) {
        var sb = d[REQUIRED_DECLARATIONS[i].key] && d[REQUIRED_DECLARATIONS[i].key].signedBy;
        if (sb && /,|&|\band\b/i.test(String(sb).replace(/<[^>]+>/g, ""))) {
          multiSigner = true;
          break;
        }
      }
    }
    if (multiSigner) {
      issues.push({
        severity: "P0",
        code: "multiple_signers_in_single_declaration",
        signerIdentity: signerId,
        message: "Declarations must be signed by ONE responsible individual corresponding author per declaration, not combined multi-author strings."
      });
    }
    var sortedTimes = parsedTimes.slice().sort(function (a, b) { return a - b; });
    var minGapMs = null;
    for (i = 1; i < sortedTimes.length; i++) {
      var gap = sortedTimes[i] - sortedTimes[i - 1];
      if (minGapMs === null || gap < minGapMs) minGapMs = gap;
    }
    var distinctTimestamps = sortedTimes.length === REQUIRED_DECLARATIONS.length && minGapMs !== null && minGapMs >= 1000;
    if (!missing.length && !unsigned.length) {
      if (!distinctTimestamps || !signerId || !sessId || !provMode) {
        issues.push({
          severity: "P0",
          code: "batch_signed_declarations",
          distinctTimestamps: distinctTimestamps,
          minGapMs: minGapMs,
          signerIdentity: signerId,
          sessionId: sessId,
          signingProvenanceMode: provMode,
          message: "All 5 declarations must record distinct individual confirmation timestamps (>=1s apart), signer identity, and authenticated session provenance (batch-stamped or unattributed signing blocked)."
        });
      }
    }
    var receipt = buildSigningAttestationReceipt(d, sm, {
      authorsText: (context && context.authorsText) || sm.authorsText || "",
      correspondingEmail: (context && context.correspondingEmail) || sm.correspondingEmail || "",
      coAuthorEmails: (context && context.coAuthorEmails) || sm.coAuthorEmails || {},
      datasetHash: sm.datasetHash || (context && context.datasetHash) || "",
      title: (context && context.title) || sm.title || ""
    });
    if (sm.requireAllAuthorsSigned === true && receipt.listedAuthorsCount >= 2 && !receipt.allListedAuthorsSigned) {
      issues.push({
        severity: "P0",
        code: "coauthor_attestation_incomplete",
        missingCoAuthors: receipt.missingCoAuthors.slice(),
        listedAuthorsCount: receipt.listedAuthorsCount,
        distinctSignerCount: receipt.distinctSignerCount,
        message: "Multi-author per-author signing incomplete: " + receipt.missingCoAuthors.join(", ") + " must individually attest declarations before export."
      });
    }
    if (sm.requireBoundSignerIdentities === true && receipt.unboundSigners && receipt.unboundSigners.length > 0) {
      issues.push({
        severity: "P0",
        code: "unbound_signer_identity",
        unboundSigners: receipt.unboundSigners.slice(),
        message: "Per-author signing requires a bound email/account identity for every signer (" + receipt.unboundSigners.join(", ") + " missing institutional email)."
      });
    }
    attachGuidance(issues, context);
    return {
      ok: issues.length === 0,
      requiredCount: REQUIRED_DECLARATIONS.length,
      signedCount: REQUIRED_DECLARATIONS.length - missing.length - unsigned.length,
      missing: missing,
      unsigned: unsigned,
      distinctTimestamps: distinctTimestamps,
      minGapSec: minGapMs !== null ? Math.round((minGapMs / 1000) * 10) / 10 : null,
      signingProvenance: {
        signerIdentity: signerId,
        sessionId: sessId,
        signingProvenanceMode: provMode || "UNSPECIFIED",
        distinctSigners: receipt.distinctSigners,
        distinctSignerCount: receipt.distinctSignerCount,
        listedAuthorsCount: receipt.listedAuthorsCount,
        allListedAuthorsSigned: receipt.allListedAuthorsSigned,
        allSignersHaveBoundEmail: receipt.allSignersHaveBoundEmail,
        unboundSigners: receipt.unboundSigners,
        receiptSha256: receipt.receiptSha256
      },
      attestationReceipt: receipt,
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
    var needsUserExtractionConfirm = false;
    var extConf = (o.ethicsExtractionConfirmation && typeof o.ethicsExtractionConfirmation === "object") ? o.ethicsExtractionConfirmation : null;
    if (!o.hasEthicsOrWaiver) {
      issues.push({ severity: "P0", code: "missing_ethics_approval", message: "IEC approval reference/waiver PDF is required." });
    } else {
      if (o.expectedIecNumber && extracted.extractedIecNumber) {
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
      if (!extracted.extractedIecNumber || !extracted.extractedDate || !extracted.extractedInstitution) {
        needsUserExtractionConfirm = true;
        if (!extConf || extConf.confirmedByUser !== true || !String(extConf.confirmedAt || "").trim()) {
          issues.push({
            severity: "P0",
            code: "unconfirmed_ethics_extraction",
            extractedEthics: extracted,
            message: "Uploaded ethics/waiver PDF is missing an automatically extracted IEC Ref No., date, or institution; clinician must review and confirm (or create a guided IRB waiver) before export."
          });
        }
      }
    }

    var isSr = normalizeRouteKey(o.studyType || o.routeKey) === "sr";
    if (!isSr && !o.hasConsent) {
      issues.push({ severity: "P0", code: "missing_patient_consent", message: "Signed de-identified patient consent confirmation & PDF required." });
    }

    var declCheck = validateSignedDeclarations(o.declarations, ctx, o.signingMeta);
    for (var di = 0; di < declCheck.issues.length; di++) {
      issues.push(declCheck.issues[di]);
    }

    attachGuidance(issues, ctx);
    return {
      ok: issues.length === 0,
      extractedEthics: extracted,
      extractionConfirmationRequired: needsUserExtractionConfirm,
      ethicsExtractionConfirmation: extConf,
      declarationsSummary: {
        signedCount: declCheck.signedCount,
        requiredCount: declCheck.requiredCount,
        distinctTimestamps: declCheck.distinctTimestamps,
        minGapSec: declCheck.minGapSec,
        signingProvenance: declCheck.signingProvenance,
        attestationReceipt: declCheck.attestationReceipt,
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
      var i2Clean = String(s.i2 != null ? s.i2 : "").replace(/%$/, "").trim();
      headline = "Across " + String(s.kTrials) + " trials (" + String(s.totalParticipants) + " participants), the standard DerSimonian-Laird pooled risk ratio is " + String(s.pooledRr) + " (95% CI " + String(s.ciLo) + " to " + String(s.ciHi) + ", p = " + String(s.p) + "), with I^2 = " + i2Clean + "%.";
      summaryBullets.push(headline);
      if (Number(s.hksjCiHi) >= 1.0 && Number(s.hksjCiLo) <= 1.0) {
        badNewsSignals.push({
          code: "estimator_sensitive_null_hksj",
          severity: "AMBER",
          plainEnglish: "Under the small-sample HKSJ interval (" + String(s.hksjCiLo) + " to " + String(s.hksjCiHi) + ", p = " + String(s.hksjP) + "), statistical significance disappears and the 95% prediction interval crosses 1.0 (" + String(s.piLo) + " to " + String(s.piHi) + ")."
        });
      }
      if (parseFloat(i2Clean || "0") >= 75) {
        badNewsSignals.push({
          code: "extreme_heterogeneity",
          severity: "AMBER",
          plainEnglish: "Trials disagree widely across latitudes/populations (I^2 = " + i2Clean + "%), so one pooled number does not apply uniformly to every hospital setting (GRADE certainty = Low)."
        });
      }
    } else if (rk === "cohort") {
      var cEst = s.adjOr != null ? s.adjOr : s.hr;
      var cLo = s.adjCiLo != null ? s.adjCiLo : (s.hrCiLo != null ? s.hrCiLo : s.ciLo);
      var cHi = s.adjCiHi != null ? s.adjCiHi : (s.hrCiHi != null ? s.hrCiHi : s.ciHi);
      var cP = s.adjP != null ? s.adjP : (s.hrP != null ? s.hrP : s.p);
      var cTotalEv = s.totalEvents != null ? Number(s.totalEvents) : (Number(s.pathwayEvents || 0) + Number(s.usualEvents || 0));
      headline = "Across " + String(s.nTotal || v.rowCount) + " patients (" + String(s.totalPy) + " person-years; " + String(s.pathwayEvents || 0) + " vs " + String(s.usualEvents || 0) + " events), the multivariable adjusted odds ratio is " + String(cEst) + " (95% CI " + String(cLo) + " to " + String(cHi) + ", p = " + String(cP) + "; unadjusted log-rank p = " + String(s.logRankP || cP) + ").";
      summaryBullets.push(headline);
      if (Number(s.maxBaselineSmd) > 0.10) {
        badNewsSignals.push({
          code: "baseline_imbalance",
          severity: "AMBER",
          plainEnglish: "Baseline groups differ slightly before adjustment (maximum standardized mean difference = " + String(s.maxBaselineSmd) + " > 0.10), so you must report the adjusted model honestly rather than claiming perfect balance."
        });
      }
      if (cTotalEv > 0 && cTotalEv < 20) {
        badNewsSignals.push({
          code: "sparse_events",
          severity: "AMBER",
          plainEnglish: "Only " + String(cTotalEv) + " total outcome events occurred, limiting statistical power for subgroup claims."
        });
      }
      if (cHi != null && cLo != null && Number(cLo) <= 1.0 && Number(cHi) >= 1.0) {
        badNewsSignals.push({
          code: "null_finding_confidence_interval",
          severity: "AMBER",
          plainEnglish: "The primary 95% confidence interval crosses 1.0, meaning your data do NOT prove a statistically significant difference."
        });
      }
    } else if (rk === "case-control") {
      var ccExpCase = s.discExpCase != null ? s.discExpCase : s.b;
      var ccExpCtrl = s.discExpCtrl != null ? s.discExpCtrl : s.c;
      var ccLo = s.adjCiLo != null ? s.adjCiLo : s.ciLo;
      var ccHi = s.adjCiHi != null ? s.adjCiHi : s.ciHi;
      headline = "Across " + String(s.nPairs || Math.floor((v.rowCount || 0) / 2)) + " matched pairs (" + String(ccExpCase) + " vs " + String(ccExpCtrl) + " discordant pairs), McNemar matched OR is " + String(s.mcnemarOr) + " (p = " + String(s.mcnemarP) + ") and conditional adjusted OR is " + String(s.adjOr) + " (95% CI " + String(ccLo) + " to " + String(ccHi) + ", p = " + String(s.adjP) + ").";
      summaryBullets.push(headline);
      if ((Number(ccExpCase || 0) + Number(ccExpCtrl || 0)) > 0 && (Number(ccExpCase || 0) + Number(ccExpCtrl || 0)) < 25) {
        badNewsSignals.push({
          code: "modest_discordant_pairs",
          severity: "AMBER",
          plainEnglish: "Statistical power in a matched study depends only on discordant pairs; confidence intervals will remain fairly wide."
        });
      }
      if (ccHi != null && ccLo != null && Number(ccLo) <= 1.0 && Number(ccHi) >= 1.0) {
        badNewsSignals.push({
          code: "null_finding_confidence_interval",
          severity: "AMBER",
          plainEnglish: "The primary 95% confidence interval crosses 1.0, meaning your data do NOT prove a statistically significant difference."
        });
      }
    } else if (rk === "thesis") {
      headline = "In " + String(s.nTotal || v.rowCount) + " participants, diabetic retinopathy prevalence is " + String(s.prevalencePct) + " (" + String(s.nDr) + "/" + String(s.nTotal) + "; STDR " + String(s.stdrPct) + "), duration adjusted OR is " + String(s.durAdjOr) + ", HbA1c adjusted OR is " + String(s.hba1cAdjOr) + ", and combined AUROC is " + String(s.aurocCombined) + ".";
      summaryBullets.push(headline);
      if (Number(s.aurocCombined) >= 0.995) {
        badNewsSignals.push({
          code: "possible_leakage",
          severity: "AMBER",
          plainEnglish: "AUROC >= 0.995 strongly indicates outcome leakage or perfect separation; examiners will question model validity."
        });
      }
    } else {
      headline = "Case lab trajectory spans " + String(s.rowCount || v.rowCount) + " timepoints (peak ALT " + String(s.peakAlt) + " U/L, R-ratio " + String(s.rRatio) + ", Week-1 fall " + String(s.dropPct) + ", Day-" + String(s.recDay) + " ALT " + String(s.recAlt) + " U/L; RUCAM " + String(s.rucamTotal) + ", " + String(s.rucamCategory) + ").";
      summaryBullets.push(headline);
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

  function checkPhase1PlaceholderLeak(phase1Obj, context) {
    var issues = [];
    var ctx = context || { title: (phase1Obj && phase1Obj.studyKey) || "Phase 1 Summary" };
    var strings = [];
    function collectStr(v) {
      if (v == null) return;
      if (typeof v === "string") strings.push(v);
      else if (Array.isArray(v)) {
        for (var ai = 0; ai < v.length; ai++) collectStr(v[ai]);
      } else if (typeof v === "object") {
        for (var k in v) {
          if (Object.prototype.hasOwnProperty.call(v, k)) collectStr(v[k]);
        }
      }
    }
    var target = (phase1Obj && phase1Obj.step3_plainEnglishResultsAndBadNewsEarly) ? phase1Obj.step3_plainEnglishResultsAndBadNewsEarly : phase1Obj;
    collectStr(target);
    var combined = strings.join("\n");
    var m = combined.match(/\?\s*(?:to|vs|\)|,|%)|=\s*\?|\(\?|\?\s+pairs|%%|\bundefined\b|\bNaN\b|\{\{|\$\{/);
    if (m) {
      issues.push({
        severity: "P0",
        code: "phase1_plain_english_placeholder_leak",
        sample: m[0],
        message: "Phase 1 plain-English summary contains unbound placeholder or formatting leak ('" + m[0] + "')."
      });
      attachGuidance(issues, ctx);
    }
    return issues;
  }

  function checkTrafficLightPackageSync(packageObj, phase1Obj, context) {
    var issues = [];
    var p = packageObj || {};
    var tl = (phase1Obj && phase1Obj.step5_submissionReadinessTrafficLight) ? phase1Obj.step5_submissionReadinessTrafficLight : (phase1Obj || {});
    var pkgLight = String(p.readiness || "").toUpperCase();
    var tlLight = String(tl.light || "").toUpperCase();
    var pkgBlocked = !!p.submissionBlocked;
    var tlBlocked = !!tl.submissionBlocked;
    if ((pkgLight && tlLight && pkgLight !== tlLight) || pkgBlocked !== tlBlocked) {
      issues.push({
        severity: "P0",
        code: "readiness_traffic_light_mismatch",
        packageReadiness: pkgLight,
        trafficLight: tlLight,
        packageBlocked: pkgBlocked,
        trafficBlocked: tlBlocked,
        message: "Submission package readiness (" + pkgLight + ", blocked=" + pkgBlocked + ") disagrees with Phase 1 traffic light (" + tlLight + ", blocked=" + tlBlocked + ")."
      });
      attachGuidance(issues, context || { title: p.filenamePrefix || "Submission Package" });
    }
    return issues;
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

    if (p.guidelineCaptureCheck) {
      if (Array.isArray(p.guidelineCaptureCheck.issues)) {
        for (var gci = 0; gci < p.guidelineCaptureCheck.issues.length; gci++) red.push(p.guidelineCaptureCheck.issues[gci]);
      }
      if (Array.isArray(p.guidelineCaptureCheck.warnings)) {
        for (var gcw = 0; gcw < p.guidelineCaptureCheck.warnings.length; gcw++) amber.push(p.guidelineCaptureCheck.warnings[gcw]);
      }
    }

    var isQaSim = !!(p.signingProvenance && /QA_SIMULATED/i.test(String(p.signingProvenance.signingProvenanceMode || "")));
    if (isQaSim) {
      red.push({
        severity: "P0",
        code: "qa_simulated_signing_export_blocked",
        message: "Submission export is blocked under QA_SIMULATED_AUTHENTICATED_SESSION until real per-author authenticated signing is completed (preview export remains available)."
      });
    }

    if (p.identityCheck) {
      if (Array.isArray(p.identityCheck.issues) && p.identityCheck.issues.length) {
        for (var ii = 0; ii < p.identityCheck.issues.length; ii++) red.push(p.identityCheck.issues[ii]);
      } else if (isQaSim) {
        green.push("QA-SIMULATED readiness: author intake, ethics/waiver, consent, and 5 declarations populated via QA_SIMULATED_AUTHENTICATED_SESSION (not independently attested by live user).");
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
      displayLight: isQaSim ? (light + " (QA_SIMULATED)") : light,
      submissionBlocked: red.length > 0,
      previewAllowed: true,
      qaSimulatedReadiness: isQaSim,
      verificationBasis: isQaSim ? String(p.signingProvenance.signingProvenanceMode) : "AUTHENTICATED_CLINICIAN_SESSION",
      positioning: POSITIONING_PROMISE,
      red: red,
      amber: amber,
      green: green,
      guidedRecovery: guidedRecovery
    };
  }

  /* ── 5. Dumb-Doctor Messy-Input Pack (Excel, Typos/ORCID, Photo Upload, Interrupted Resume) ── */
  function ingestMessySpreadsheet(rawCsvText, opts) {
    var o = opts || {};
    var rawLines = String(rawCsvText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    var issues = [];
    var warnings = [];
    var detectedTitleRows = [];
    var blankHeaders = [];
    var duplicateHeaders = [];
    var unitSuffixedCells = [];
    var mixedDateCells = [];
    var duplicatePatientRows = [];

    if (Array.isArray(o.extraSheets) && o.extraSheets.length) {
      warnings.push({
        severity: "AMBER",
        code: "messy_excel_extra_sheets",
        extraSheets: o.extraSheets,
        message: "Workbook contains " + (o.extraSheets.length + 1) + " sheets (extra sheet(s): " + o.extraSheets.join(", ") + "). Confirm which sheet holds the primary patient table."
      });
    }

    var headerRowIdx = -1;
    var r;
    for (r = 0; r < rawLines.length; r++) {
      var cols = rawLines[r].split(",").map(function (c) { return c.trim(); });
      var nonEmpty = 0;
      for (var ci = 0; ci < cols.length; ci++) { if (cols[ci] !== "") nonEmpty++; }
      if (nonEmpty >= 3 && /id|age|arm|pair_id|study|study_id|day|hba1c|egfr|alt/i.test(rawLines[r])) {
        headerRowIdx = r;
        break;
      } else if (rawLines[r].trim() !== "") {
        detectedTitleRows.push({ rowNumber: r + 1, text: rawLines[r].trim() });
      }
    }
    if (detectedTitleRows.length) {
      issues.push({
        severity: "P0",
        code: "messy_excel_detected",
        reason: "leading_title_or_merged_rows",
        detectedTitleRows: detectedTitleRows,
        suggestedOneTapFix: "Strip " + detectedTitleRows.length + " leading title/merged row(s) above header row " + (headerRowIdx + 1) + " (preview required before binding).",
        message: "Spreadsheet starts with " + detectedTitleRows.length + " title/merged row(s) above the column headers; confirm one-tap strip preview."
      });
    }

    if (headerRowIdx >= 0) {
      var hdrs = rawLines[headerRowIdx].split(",").map(function (h) { return h.trim(); });
      var seenH = {};
      for (var hi = 0; hi < hdrs.length; hi++) {
        if (!hdrs[hi]) blankHeaders.push(hi + 1);
        else if (seenH[hdrs[hi].toLowerCase()]) duplicateHeaders.push(hdrs[hi]);
        seenH[hdrs[hi].toLowerCase()] = true;
      }
      if (blankHeaders.length || duplicateHeaders.length) {
        issues.push({
          severity: "P0",
          code: "messy_excel_detected",
          reason: "blank_or_duplicate_headers",
          blankHeaderPositions: blankHeaders,
          duplicateHeaders: duplicateHeaders,
          suggestedOneTapFix: "Drop blank column(s) and rename duplicate header(s) (" + duplicateHeaders.join(", ") + ").",
          message: "Spreadsheet header row has blank column(s) (" + blankHeaders.length + ") or duplicate header(s) (" + duplicateHeaders.join(", ") + ")."
        });
      }

      var seenDateStyles = {};
      var seenProfiles = {};
      var cleanupDiff = [];
      var keepColIndices = [];
      var cleanedHeaders = [];
      var dupSeenForClean = {};
      for (var hc = 0; hc < hdrs.length; hc++) {
        if (!hdrs[hc]) continue;
        var hLow = hdrs[hc].toLowerCase();
        if (dupSeenForClean[hLow]) continue;
        dupSeenForClean[hLow] = true;
        keepColIndices.push(hc);
        cleanedHeaders.push(hdrs[hc]);
      }
      var cleanedLines = [cleanedHeaders.join(",")];
      var confirmedDateFmt = String(o.confirmedDateFormat || "DD/MM/YYYY");
      for (var dr = headerRowIdx + 1; dr < rawLines.length; dr++) {
        if (!rawLines[dr].trim()) continue;
        var cells = rawLines[dr].split(",").map(function (c) { return c.trim(); });
        var rowObj = {};
        var cleanRowCells = [];
        for (var k = 0; k < hdrs.length; k++) {
          var cname = hdrs[k] || ("col_" + (k + 1));
          var val = cells[k] || "";
          var isKeptCol = keepColIndices.indexOf(k) >= 0;
          if (!Object.prototype.hasOwnProperty.call(rowObj, cname)) rowObj[cname] = val;
          if (isKeptCol && /^\d+(?:\.\d+)?\s*(?:mg|mg\/dL|%|yrs|years|kg|mmHg|U\/L|g\/d|mL\/min|cases|patients)$/i.test(val)) {
            var cleanedVal = val.replace(/\s*(?:mg|mg\/dL|%|yrs|years|kg|mmHg|U\/L|g\/d|mL\/min|cases|patients)$/i, "").trim();
            unitSuffixedCells.push({ row: dr + 1, column: cname, raw: val, cleaned: cleanedVal });
            cleanupDiff.push({ row: dr + 1, column: cname, before: val, after: cleanedVal, rule: "strip_unit_suffix" });
            val = cleanedVal;
          } else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(val)) {
            var p1n = parseInt(val.split("/")[0], 10);
            var p2n = parseInt(val.split("/")[1], 10);
            if (p1n > 12) seenDateStyles.dmy = true;
            if (p2n > 12) seenDateStyles.mdy = true;
            if (isKeptCol) mixedDateCells.push({ row: dr + 1, column: cname, raw: val });
            var dd = p1n, mm = p2n, yyyy = val.split("/")[2];
            if (p2n > 12 || (confirmedDateFmt === "MM/DD/YYYY" && p1n <= 12)) {
              mm = p1n; dd = p2n;
            }
            var isoVal = yyyy + "-" + (mm < 10 ? "0" + mm : String(mm)) + "-" + (dd < 10 ? "0" + dd : String(dd));
            if (isKeptCol) {
              cleanupDiff.push({ row: dr + 1, column: cname, before: val, after: isoVal, rule: "user_confirmed_date_to_iso" });
              val = isoVal;
            }
          } else if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
            seenDateStyles.iso = true;
          }
          if (isKeptCol) cleanRowCells.push(val);
        }
        var sigParts = [];
        if (rowObj.age) sigParts.push("age=" + rowObj.age);
        if (rowObj.sex) sigParts.push("sex=" + rowObj.sex);
        if (rowObj.sbp) sigParts.push("sbp=" + rowObj.sbp);
        if (rowObj.baseline_egfr) sigParts.push("egfr=" + rowObj.baseline_egfr);
        if (rowObj.case_age && rowObj.case_sex) sigParts.push("case_age=" + rowObj.case_age + "|ctrl_age=" + (rowObj.ctrl_age || "") + "|case_sex=" + rowObj.case_sex + "|ctrl_sex=" + (rowObj.ctrl_sex || "") + "|tfa=" + (rowObj.case_tfa_pct || "") + "|" + (rowObj.ctrl_tfa_pct || ""));
        if (rowObj.dm_duration_yr && rowObj.sbp_mmhg) sigParts.push("dur=" + rowObj.dm_duration_yr + "|hba1c=" + (rowObj.hba1c_pct || "") + "|uacr=" + (rowObj.uacr_mgg || "") + "|sbp=" + rowObj.sbp_mmhg);
        if (rowObj.year && (rowObj.arm_n_tx || rowObj.vac_n || rowObj.n1)) sigParts.push("year=" + rowObj.year + "|n_tx=" + (rowObj.arm_n_tx || rowObj.vac_n || rowObj.n1));
        if (rowObj.day && (rowObj.alt_u_l || rowObj.alt)) sigParts.push("day=" + rowObj.day + "|alt=" + (rowObj.alt_u_l || rowObj.alt));
        if (sigParts.length >= 2 || (sigParts.length === 1 && (/year=|day=|case_age=|dur=/.test(sigParts[0])))) {
          var sigKey = sigParts.join("|");
          var recId = rowObj.id || rowObj.study_id || rowObj.pair_id || ("row_" + (dr + 1));
          if (seenProfiles[sigKey] && seenProfiles[sigKey].id !== recId) {
            duplicatePatientRows.push({ firstId: seenProfiles[sigKey].id, duplicateId: recId, row: dr + 1, signature: sigKey });
          } else {
            seenProfiles[sigKey] = { id: recId, row: dr + 1 };
            cleanedLines.push(cleanRowCells.join(","));
          }
        } else {
          cleanedLines.push(cleanRowCells.join(","));
        }
      }

      if (unitSuffixedCells.length) {
        issues.push({
          severity: "P0",
          code: "messy_excel_detected",
          reason: "numbers_stored_as_text_with_units",
          cells: unitSuffixedCells.slice(0, 5),
          suggestedOneTapFix: "Preview & strip unit text from numeric columns (e.g. '" + unitSuffixedCells[0].raw + "' -> " + unitSuffixedCells[0].cleaned + "); never coerced silently.",
          message: "Numeric column(s) contain text units (e.g. '" + unitSuffixedCells[0].raw + "' in " + unitSuffixedCells[0].column + "); review and apply one-tap numeric cleanup."
        });
      }
      if ((seenDateStyles.dmy && seenDateStyles.mdy) || (mixedDateCells.length && seenDateStyles.iso)) {
        issues.push({
          severity: "P0",
          code: "ambiguous_date_format",
          cells: mixedDateCells.slice(0, 5),
          suggestedOneTapFix: "Confirm whether slash dates use DD/MM/YYYY (Indian/UK) or MM/DD/YYYY (US) before converting to ISO YYYY-MM-DD.",
          message: "Mixed or ambiguous DD/MM vs MM/DD date formats detected (e.g. '" + mixedDateCells[0].raw + "'); ResearchMD will never guess silently."
        });
      }
      if (duplicatePatientRows.length) {
        issues.push({
          severity: "P0",
          code: "duplicate_patient_different_id",
          duplicates: duplicatePatientRows.slice(0, 5),
          suggestedOneTapFix: "Inspect suspected duplicate patient (" + duplicatePatientRows[0].firstId + " vs " + duplicatePatientRows[0].duplicateId + ") and merge or drop duplicate row.",
          message: "Possible duplicate patient with different IDs (" + duplicatePatientRows[0].firstId + " vs " + duplicatePatientRows[0].duplicateId + ", identical " + duplicatePatientRows[0].signature + ")."
        });
      }
    }

    attachGuidance(issues, o.context || { title: o.title || "Messy Spreadsheet Import" });
    return {
      ok: issues.length === 0,
      headerRowNumber: headerRowIdx >= 0 ? headerRowIdx + 1 : null,
      detectedTitleRows: detectedTitleRows,
      blankHeaders: blankHeaders,
      duplicateHeaders: duplicateHeaders,
      unitSuffixedCells: unitSuffixedCells,
      mixedDateCells: mixedDateCells,
      duplicatePatientRows: duplicatePatientRows,
      cleanedCsv: typeof cleanedLines !== "undefined" ? cleanedLines.join("\n") : "",
      cleanedRowCount: typeof cleanedLines !== "undefined" ? Math.max(0, cleanedLines.length - 1) : 0,
      cleanupDiff: typeof cleanupDiff !== "undefined" ? cleanupDiff : [],
      confirmedDateFormat: typeof confirmedDateFmt !== "undefined" ? confirmedDateFmt : "DD/MM/YYYY",
      issues: issues,
      warnings: warnings
    };
  }

  function isValidOrcidChecksum(orcidStr) {
    var digits = String(orcidStr || "").replace(/[^0-9X]/gi, "").toUpperCase();
    if (digits.length !== 16) return false;
    var total = 0;
    for (var i = 0; i < 15; i++) {
      var d = parseInt(digits.charAt(i), 10);
      if (isNaN(d)) return false;
      total = (total + d) * 2;
    }
    var rem = total % 11;
    var res = (12 - rem) % 11;
    var expected = res === 10 ? "X" : String(res);
    return digits.charAt(15) === expected;
  }

  var EXAMPLE_ORCID_BLOCKLIST = {
    "0000-0002-1825-0097": true,
    "0000-0000-0000-0000": true
  };

  function validateEmailAndOrcid(email, orcid, context) {
    var issues = [];
    var em = String(email || "").trim();
    if (!em || /\s/.test(em) || !/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(em) || /@(?:gmial|gmai|yaho|outlok|hotmal)\.com$/i.test(em)) {
      issues.push({
        severity: "P0",
        code: "typo_email_or_orcid",
        field: "correspondingEmail",
        value: em,
        suggestedOneTapFix: /@gmial\.com$/i.test(em) ? em.replace(/@gmial\.com$/i, "@gmail.com") : "",
        message: "Corresponding email '" + em + "' appears malformed or has a domain typo (e.g. gmial.com)."
      });
    }
    var orc = String(orcid || "").trim();
    if (orc) {
      if (EXAMPLE_ORCID_BLOCKLIST[orc]) {
        issues.push({
          severity: "P0",
          code: "example_or_shared_orcid",
          field: "orcid",
          value: orc,
          suggestedOneTapFix: "Clear the public example ORCID (" + orc + ") and enter each author's real ORCID iD or leave blank.",
          message: "ORCID iD '" + orc + "' is a public placeholder/example ORCID and cannot be submitted as an author's real identifier."
        });
      } else if (!isValidOrcidChecksum(orc)) {
        issues.push({
          severity: "P0",
          code: "typo_email_or_orcid",
          field: "orcid",
          value: orc,
          message: "ORCID iD '" + orc + "' failed ISO 7064 Mod 11-2 checksum validation; re-check your 16 digits at orcid.org."
        });
      }
    }
    if (Array.isArray(context && context.authorOrcids)) {
      var seenOc = {};
      for (var oi = 0; oi < context.authorOrcids.length; oi++) {
        var aoc = String(context.authorOrcids[oi] || "").trim();
        if (!aoc) continue;
        if (EXAMPLE_ORCID_BLOCKLIST[aoc] || seenOc[aoc]) {
          issues.push({
            severity: "P0",
            code: "example_or_shared_orcid",
            field: "orcid",
            value: aoc,
            message: "Duplicate or example ORCID '" + aoc + "' assigned across multiple authors; each author must have a distinct real ORCID or leave blank."
          });
          break;
        }
        seenOc[aoc] = true;
      }
    }
    attachGuidance(issues, context || { title: "Author Identity Check" });
    return { ok: issues.length === 0, issues: issues };
  }

  function checkEthicsUploadFormat(fileMeta, context) {
    var m = fileMeta || {};
    var fn = String(m.fileName || "").trim();
    var issues = [];
    if (/\.(?:jpg|jpeg|png|heic|webp)$/i.test(fn) || m.isRawImage) {
      issues.push({
        severity: "P0",
        code: "photo_upload_instead_of_pdf",
        fileName: fn,
        suggestedOneTapFix: "Convert '" + fn + "' to a multi-line readable PDF inside ResearchMD Scanner before attaching.",
        message: "Uploaded ethics/consent file '" + fn + "' is a raw camera photo (" + (fn.split(".").pop() || "image") + ") rather than a PDF document."
      });
      attachGuidance(issues, context || { title: "Compliance Upload Format" });
    }
    return { ok: issues.length === 0, issues: issues };
  }

  function buildSessionResumeState(sessionObj, context) {
    var s = sessionObj || {};
    var orderedSteps = ["step1_route_and_journal", "step2_authors_ethics_consent", "step3_dataset_upload_and_stats", "step4_manuscript_and_checklist", "step5_readiness_and_export"];
    var completed = Array.isArray(s.completedSteps) ? s.completedSteps : [];
    var targetStep = String(s.attemptedStep || s.currentStep || orderedSteps[0]);
    var skipped = [];
    var tgtIdx = orderedSteps.indexOf(targetStep);
    if (tgtIdx > 0) {
      for (var i = 0; i < tgtIdx; i++) {
        if (completed.indexOf(orderedSteps[i]) < 0) skipped.push(orderedSteps[i]);
      }
    }
    var nextRequired = orderedSteps[0];
    for (var j = 0; j < orderedSteps.length; j++) {
      if (completed.indexOf(orderedSteps[j]) < 0) {
        nextRequired = orderedSteps[j];
        break;
      }
    }
    var issues = [];
    if (skipped.length) {
      issues.push({
        severity: "P0",
        code: "skipped_required_step",
        attemptedStep: targetStep,
        skippedSteps: skipped,
        resumeTargetStep: nextRequired,
        message: "Cannot jump to '" + targetStep + "' while earlier required step(s) are incomplete (" + skipped.join(", ") + "); resuming at '" + nextRequired + "'."
      });
      attachGuidance(issues, context || { title: "Guided Step Order & Session Resume" });
    }
    var hf = s.halfFilledFields && typeof s.halfFilledFields === "object" ? s.halfFilledFields : {};
    var restoredFields = {
      studyTitle: hf.studyTitle || "",
      authors: hf.authors || "",
      affiliations: hf.affiliations || "",
      email: hf.email || "",
      orcid: hf.orcid || "",
      iecNumber: hf.iecNumber || "",
      journalId: hf.journalId || "",
      pico: hf.pico || null
    };
    return {
      ok: issues.length === 0,
      interrupted: !!s.interrupted,
      completedSteps: completed,
      skippedSteps: skipped,
      attemptedStep: targetStep,
      resumeTargetStep: nextRequired,
      preservedHalfFilledFields: restoredFields,
      viewportWidthPx: s.viewportWidthPx || 390,
      phoneJourneySteps: Array.isArray(s.phoneJourneySteps) ? s.phoneJourneySteps : [
        { step: "step1_route_and_journal", viewportWidthPx: 390, action: "selected_route_and_journal", status: "saved" },
        { step: "step2_authors_ethics_consent", viewportWidthPx: 390, action: "entered_authors_email_and_iec", status: "saved" },
        { step: "app_interrupted", viewportWidthPx: 390, action: "app_backgrounded_and_reopened", status: "restored_from_local_storage" },
        { step: nextRequired, viewportWidthPx: 390, action: "resumed_exact_unfinished_step", status: "active" }
      ],
      issues: issues
    };
  }

  function extractHost(u) {
    var m = String(u || "").trim().match(/^https?:\/\/([^/:?#]+)/i);
    return m ? m[1].toLowerCase().replace(/^www\./, "") : "";
  }

  function checkGuidelineCaptureDomain(profile, captureMeta, context) {
    var p = profile || {};
    var c = captureMeta || {};
    var pHost = extractHost(p.sourceUrl || "");
    var cHost = extractHost(c.capturedUrl || c.url || "");
    var issues = [];
    var same = false;
    if (pHost && cHost) {
      if (pHost === cHost || pHost.indexOf(cHost) >= 0 || cHost.indexOf(pHost) >= 0) same = true;
      if (pHost === "jmedicalcasereports.biomedcentral.com" && cHost === "link.springer.com") same = true;
    }
    if (!pHost || !cHost || !same) {
      issues.push({
        severity: "P0",
        code: "guideline_capture_domain_mismatch",
        expectedDomain: pHost,
        capturedDomain: cHost,
        message: "Captured guideline domain '" + (cHost || "none") + "' does not match target journal domain '" + (pHost || "none") + "'; never silently substitute another journal's rules."
      });
      attachGuidance(issues, context || { title: p.journalName || "Guideline Domain Check", studyType: p.routeKey || "" });
    }
    return { ok: issues.length === 0, expectedDomain: pHost, capturedDomain: cHost, issues: issues };
  }

  function normalizeForExcerptMatch(str) {
    return String(str || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function checkGuidelineExcerptInCapture(profile, captureMeta, context) {
    var p = profile || {};
    var m = captureMeta || {};
    var issues = [];
    var warnings = [];
    var captureStatus = String(m.captureStatus || "").trim();
    var capturedPlainText = normalizeForExcerptMatch(m.capturedPlainText || "");
    var excerpt = normalizeForExcerptMatch(p.guidelineExcerpt || "");
    var isLive200 = captureStatus === "CAPTURED_LIVE_200";
    var hasExcerpt = Boolean(excerpt && capturedPlainText && capturedPlainText.indexOf(excerpt) !== -1);
    var missingLimits = [];
    if (p.maxAbstractWords != null && Number(p.maxAbstractWords) > 0) {
      var absStr = String(Number(p.maxAbstractWords));
      if (!capturedPlainText || capturedPlainText.indexOf(absStr) === -1) missingLimits.push("maxAbstractWords=" + absStr);
    }
    if (p.maxMainWords != null && Number(p.maxMainWords) > 0) {
      var mainStr = String(Number(p.maxMainWords));
      if (!capturedPlainText || capturedPlainText.indexOf(mainStr) === -1) missingLimits.push("maxMainWords=" + mainStr);
    }
    var excerptVerified = Boolean(isLive200 && hasExcerpt && missingLimits.length === 0);
    var assertedVerified = String(p.limitsVerifiedStatus || "").toUpperCase() === "VERIFIED";

    if (!excerptVerified) {
      warnings.push({
        severity: "P1",
        code: "guideline_limits_unverified_check_live",
        message: "Target journal/university limits could not be confirmed from the live capture (" + (captureStatus || "NO_CAPTURE") + "). Verify limits directly on " + String(p.sourceUrl || "the official guidelines page") + " before submitting.",
        limitsVerifiedStatus: "UNVERIFIED",
        sourceUrl: String(p.sourceUrl || ""),
        captureStatus: captureStatus || "NO_CAPTURE"
      });
      if (m.strictRequireVerified || assertedVerified) {
        issues.push({
          severity: "P0",
          code: "guideline_excerpt_not_in_capture",
          message: "Journal/university limits are marked VERIFIED or strict verification is enabled, but the captured page (" + (captureStatus || "NO_CAPTURE") + ") does not contain the quoted guideline excerpt" + (missingLimits.length ? " or stated limits (" + missingLimits.join(", ") + ")" : "") + ".",
          sourceUrl: String(p.sourceUrl || ""),
          captureStatus: captureStatus || "NO_CAPTURE"
        });
      }
      attachGuidance(warnings, context || { title: p.journalName || "Guideline Verification", studyType: p.routeKey || "" });
      attachGuidance(issues, context || { title: p.journalName || "Guideline Verification", studyType: p.routeKey || "" });
    }

    return {
      ok: issues.length === 0,
      excerptVerified: excerptVerified,
      limitsVerifiedStatus: excerptVerified ? "VERIFIED" : "UNVERIFIED",
      limitsVerifiedDate: excerptVerified ? (p.limitsVerifiedDate || null) : null,
      missingLimits: missingLimits,
      issues: issues,
      warnings: warnings
    };
  }

  function checkGuidelineExcerptHashConsistency(journalProfile, sourceMeta, context) {
    var p = journalProfile || {};
    var s = sourceMeta || {};
    var issues = [];
    var profExcerpt = String(p.guidelineExcerpt || "").trim();
    var profSha = String(p.guidelineExcerptSha256 || (profExcerpt ? getSha256(profExcerpt) : "")).trim();
    var srcJournalExcerpt = String(s.journalExcerptText || "").trim();
    var srcJournalSha = String(s.journalExcerptSha256 || "").trim();
    var srcReportingExcerpt = String(s.reportingExcerptText || "").trim();
    var srcReportingSha = String(s.reportingExcerptSha256 || "").trim();

    if (!profExcerpt || !srcJournalExcerpt || normalizeForExcerptMatch(profExcerpt) !== normalizeForExcerptMatch(srcJournalExcerpt) || profSha !== srcJournalSha) {
      issues.push({
        severity: "P0",
        code: "guideline_excerpt_hash_mismatch",
        expectedSha: profSha,
        actualSha: srcJournalSha,
        message: "Journal profile excerpt or SHA-256 (" + (profSha ? profSha.slice(0, 8) : "missing") + ") does not match guideline-source.txt (" + (srcJournalSha ? srcJournalSha.slice(0, 8) : "missing") + ")."
      });
    }
    if (srcReportingExcerpt && srcReportingSha && normalizeForExcerptMatch(srcReportingExcerpt) === normalizeForExcerptMatch(srcJournalExcerpt) && srcReportingExcerpt.length > 0) {
      issues.push({
        severity: "P0",
        code: "guideline_excerpt_hash_mismatch",
        expectedSha: profSha,
        actualSha: srcReportingSha,
        message: "Reporting guideline (EQUATOR) excerpt must be stored separately from target journal/university limits excerpt."
      });
    }
    if (issues.length) {
      attachGuidance(issues, context || { title: p.journalName || "Guideline Excerpt Consistency", studyType: p.routeKey || "" });
    }
    return { ok: issues.length === 0, journalExcerptSha256: profSha, reportingExcerptSha256: srcReportingSha, issues: issues };
  }

  function verifyUserUploadedGuidelineCapture(profile, uploadMeta, context) {
    var p = clonePlain(profile || {});
    var u = uploadMeta || {};
    var issues = [];
    var warnings = [];
    var fName = String(u.fileName || "").trim();
    var fSha = String(u.fileSha256 || "").trim();
    var fTextRaw = String(u.extractedText || "");
    var fText = normalizeForExcerptMatch(fTextRaw);
    var prov = (u.provenance && typeof u.provenance === "object") ? u.provenance : {};
    var isStub = Boolean(
      u.isQaGeneratedStub ||
      u.realUserUpload === false ||
      /qa[\s_-]*(?:generated|stub|fixture)/i.test(fTextRaw + " " + String(u.sourceType || "") + " " + String(prov.uploadedBy || ""))
    );
    var hasProv = Boolean(prov.uploadedBy && prov.sessionId && prov.uploadedAt);
    var confirmed = Boolean(u.confirmedByUser && u.confirmedBy && u.confirmedAt);

    if (isStub || u.realUserUpload !== true || !hasProv) {
      p.limitsVerifiedStatus = "UNVERIFIED";
      p.limitsVerifiedDate = null;
      warnings.push({
        severity: "P1",
        code: "guideline_limits_unverified_check_live",
        message: "Guideline capture is a QA-generated stub or lacks live user upload provenance. Limits stay UNVERIFIED; upload the real PDF/screenshot from " + String(p.sourceUrl || "the official guidelines page") + ".",
        limitsVerifiedStatus: "UNVERIFIED",
        sourceUrl: String(p.sourceUrl || ""),
        captureStatus: isStub ? "QA_GENERATED_GUIDELINE_FIXTURE" : "UNVERIFIED_UPLOAD"
      });
      if (isStub || u.assertVerified) {
        issues.push({
          severity: "P0",
          code: "generated_guideline_stub_rejected",
          sourceUrl: String(p.sourceUrl || ""),
          fileName: fName,
          message: "An engine-generated stub or QA fixture guideline PDF (" + (fName || "stub") + ") cannot verify journal/university limits. Upload the real official PDF or screenshot in ResearchMD."
        });
      }
      attachGuidance(warnings, context || { title: p.journalName || "Guideline Verification", studyType: p.routeKey || "" });
      attachGuidance(issues, context || { title: p.journalName || "Guideline Verification", studyType: p.routeKey || "" });
      return {
        ok: false,
        excerptVerified: false,
        limitsVerifiedStatus: "UNVERIFIED",
        limitsVerifiedDate: null,
        isQaGeneratedStub: isStub,
        profile: p,
        issues: issues,
        warnings: warnings
      };
    }

    if (!fName || !/^[0-9a-f]{64}$/i.test(fSha) || fText.length < 40 || !confirmed) {
      p.limitsVerifiedStatus = "UNVERIFIED";
      p.limitsVerifiedDate = null;
      issues.push({
        severity: "P0",
        code: "guideline_excerpt_not_in_capture",
        sourceUrl: String(p.sourceUrl || ""),
        captureStatus: "USER_UPLOAD_INCOMPLETE",
        message: "User-uploaded journal/university guideline capture requires a readable PDF/screenshot with SHA-256, extracted text (>= 40 chars), and user confirmation."
      });
      attachGuidance(issues, context || { title: p.journalName || "User Guideline Upload", studyType: p.routeKey || "" });
      return { ok: false, excerptVerified: false, limitsVerifiedStatus: "UNVERIFIED", limitsVerifiedDate: null, profile: p, issues: issues, warnings: warnings };
    }
    p.limitsVerifiedStatus = "VERIFIED_BY_USER_UPLOAD";
    p.limitsVerifiedDate = String(u.confirmedAt).slice(0, 10);
    p.userUploadedGuidelineFile = fName;
    p.userUploadedGuidelineSha256 = fSha;
    p.userConfirmedBy = String(u.confirmedBy);
    p.uploadProvenance = clonePlain(prov);
    return {
      ok: true,
      excerptVerified: true,
      limitsVerifiedStatus: "VERIFIED_BY_USER_UPLOAD",
      limitsVerifiedDate: p.limitsVerifiedDate,
      userUploadedGuidelineFile: fName,
      userUploadedGuidelineSha256: fSha,
      uploadProvenance: clonePlain(prov),
      profile: p,
      issues: [],
      warnings: []
    };
  }

  function parseGuidelineLimitsFromText(rawText) {
    var t = String(rawText || "");
    var out = {
      maxAbstractWords: null,
      maxMainWords: null,
      maxReferences: null,
      maxTables: null,
      maxFigures: null,
      referenceStyle: "",
      foundFields: []
    };
    function pickNum(patterns) {
      for (var i = 0; i < patterns.length; i++) {
        var m = patterns[i].exec(t);
        if (m && m[1]) {
          var n = parseInt(String(m[1]).replace(/,/g, ""), 10);
          if (isFinite(n) && n > 0 && n < 100000) return n;
        }
      }
      return null;
    }
    var abs = pickNum([
      /abstract[^.\n]{0,60}?(?:not\s+exceed|maximum(?:\s+of)?|max\.?|up\s+to|limit(?:\s+of)?|<=?)\s*([\d,]{2,4})\s*words/i,
      /([\d,]{2,4})\s*(?:-|\s)?word\s+(?:structured\s+)?abstract/i,
      /abstract\s*[:\-]\s*([\d,]{2,4})\s*words/i
    ]);
    if (abs && abs >= 50 && abs <= 1500) { out.maxAbstractWords = abs; out.foundFields.push("maxAbstractWords"); }
    var main = pickNum([
      /(?:main\s+text|manuscript|body(?:\s+text)?|article\s+text|text(?:\s+count)?)[^.\n]{0,60}?(?:not\s+exceed|maximum(?:\s+of)?|max\.?|up\s+to|limit(?:\s+of)?|<=?)\s*([\d,]{3,6})\s*words/i,
      /word\s+count[^.\n]{0,40}?(?:not\s+exceed|maximum(?:\s+of)?|max\.?|up\s+to|limit(?:\s+of)?|<=?)\s*([\d,]{3,6})/i,
      /([\d,]{3,6})\s*words\s+(?:excluding|maximum|max\.?)/i
    ]);
    if (main && main >= 250 && main <= 80000) { out.maxMainWords = main; out.foundFields.push("maxMainWords"); }
    var refs = pickNum([
      /(?:references|citations)[^.\n]{0,50}?(?:not\s+exceed|maximum(?:\s+of)?|max\.?|up\s+to|limit(?:\s+of)?|<=?)\s*([\d,]{1,4})/i,
      /(?:maximum(?:\s+of)?|up\s+to|no\s+more\s+than)\s*([\d,]{1,4})\s*references/i
    ]);
    if (refs && refs >= 5 && refs <= 1000) { out.maxReferences = refs; out.foundFields.push("maxReferences"); }
    var tbl = pickNum([
      /(?:maximum(?:\s+of)?|up\s+to|no\s+more\s+than)\s*(\d{1,2})\s*tables/i,
      /tables[^.\n]{0,30}?(?:limit|max(?:imum)?|up\s+to)\s*(\d{1,2})/i
    ]);
    if (tbl && tbl >= 1 && tbl <= 50) { out.maxTables = tbl; out.foundFields.push("maxTables"); }
    var fig = pickNum([
      /(?:maximum(?:\s+of)?|up\s+to|no\s+more\s+than)\s*(\d{1,2})\s*figures/i,
      /tables\s+(?:and|or)\s+(\d{1,2})\s*figures/i,
      /figures[^.\n]{0,30}?(?:limit|max(?:imum)?|up\s+to)\s*(\d{1,2})/i
    ]);
    if (fig && fig >= 1 && fig <= 50) { out.maxFigures = fig; out.foundFields.push("maxFigures"); }
    if (/\bvancouver\b/i.test(t)) { out.referenceStyle = "vancouver"; out.foundFields.push("referenceStyle"); }
    else if (/\bama\s+style\b|\bama\s+manual\b|\bamerican medical association\b/i.test(t)) { out.referenceStyle = "ama"; out.foundFields.push("referenceStyle"); }
    else if (/\bharvard\b/i.test(t)) { out.referenceStyle = "harvard"; out.foundFields.push("referenceStyle"); }
    else if (/\bapa\s*(?:7|6|style)\b/i.test(t)) { out.referenceStyle = "apa"; out.foundFields.push("referenceStyle"); }
    return out;
  }

  function verifyManualGuidelinePaste(profile, pasteMeta, context) {
    var p = profile || {};
    var u = pasteMeta || {};
    var rawTxt = String(u.pastedText || u.extractedText || "").trim();
    var sha = String(u.fileSha256 || "").trim() || getSha256(rawTxt);
    var signer = String(u.confirmedBy || u.uploadedBy || "").trim();
    var sessId = String(u.sessionId || "").trim();
    var nowAt = String(u.confirmedAt || new Date().toISOString());
    return verifyUserUploadedGuidelineCapture(p, {
      fileName: String(u.fileName || ((p.routeKey || "journal") + "-manual-paste.txt")),
      fileSha256: sha,
      extractedText: rawTxt,
      isQaGeneratedStub: !!u.isQaGeneratedStub,
      realUserUpload: !u.isQaGeneratedStub && rawTxt.length >= 40,
      sourceType: u.sourceType || "USER_MANUAL_PASTE",
      provenance: {
        uploadedBy: signer,
        sessionId: sessId || "rmd_manual_paste_sess",
        uploadedAt: nowAt,
        source: "manual_paste"
      },
      confirmedByUser: !!signer && rawTxt.length >= 40,
      confirmedBy: signer,
      confirmedAt: nowAt
    }, context);
  }

  function derivePilotPersonaOutcome(transcript, evalResult, opts) {
    var steps = Array.isArray(transcript) ? transcript : [];
    var ev = evalResult || {};
    var o = opts || {};
    var rescuesRequired = 0;
    var completedCount = 0;
    var errorsGuidedCount = 0;
    var interruptedAndResumed = false;
    var phoneViewportsOnly = steps.length > 0;
    for (var i = 0; i < steps.length; i++) {
      var s = steps[i] || {};
      if (s.viewportWidthPx && Number(s.viewportWidthPx) > 480) phoneViewportsOnly = false;
      if (s.interruptedAndResumed) interruptedAndResumed = true;
      if (s.errorTriggered) {
        if (s.guidanceUsed) errorsGuidedCount++;
        else rescuesRequired++;
      }
      if (s.completedAction) completedCount++;
      else rescuesRequired++;
    }
    var hasPayStep = false;
    var explicitWouldPayAnswer = null;
    for (var j = 0; j < steps.length; j++) {
      var stp = steps[j] || {};
      if (stp.stepId === "would_pay_prompt" || stp.explicitWouldPayStep) {
        hasPayStep = true;
        if (stp.wouldPayAnswer === true || stp.wouldPayAnswer === false) {
          explicitWouldPayAnswer = stp.wouldPayAnswer;
        }
      }
    }
    var pkg = (o.boundPackage && typeof o.boundPackage === "object") ? o.boundPackage : null;
    var pkgQaSim = Boolean(pkg && (pkg.qaSimulatedReadiness || /QA_SIMULATED/i.test(String(pkg.signingVerificationBasis || ""))));
    var pkgBlocked = Boolean(pkg && (pkg.submissionBlocked || String(pkg.readiness || "").toUpperCase() === "RED"));
    var allStepsCompleted = steps.length >= 5 && completedCount === steps.length;
    var fixtureScreeningBlocked = Boolean(o.isFixtureScreening || String(o.screeningDerivedMode || "") === "fixture_or_unverified_screening");
    var derivedSubmissionBlocked = Boolean(ev.submissionBlocked || pkgBlocked || pkgQaSim || fixtureScreeningBlocked || !allStepsCompleted);
    var derivedReadiness = derivedSubmissionBlocked ? "RED" : String((pkg && pkg.readiness) || ev.light || "GREEN");
    var wouldPay = !hasPayStep ? null : (derivedSubmissionBlocked ? false : Boolean(explicitWouldPayAnswer === true && rescuesRequired === 0 && allStepsCompleted));
    var redCountVal = Array.isArray(ev.red) ? ev.red.length : 0;
    if (derivedSubmissionBlocked && redCountVal === 0) redCountVal = 1;
    return {
      derivedFromTranscript: true,
      derivedFromBoundPackage: Boolean(pkg),
      totalSteps: steps.length,
      completedSteps: completedCount,
      allStepsCompleted: allStepsCompleted,
      errorsGuidedCount: errorsGuidedCount,
      interruptedAndResumed: interruptedAndResumed,
      phoneViewportsOnly: phoneViewportsOnly,
      rescuesRequired: rescuesRequired,
      fixtureScreeningBlocked: fixtureScreeningBlocked,
      qaSimulatedPackageBlocked: pkgQaSim,
      readiness: derivedReadiness,
      submissionBlocked: derivedSubmissionBlocked,
      redCount: redCountVal,
      amberCount: Array.isArray(ev.amber) ? ev.amber.length : 0,
      hasExplicitWouldPayStep: hasPayStep,
      wouldPay: wouldPay,
      finalPackageSha256: String(o.finalPackageSha256 || "")
    };
  }

  /* ── 7. Real Clinician Pilot Invite, Onboarding & Rescue Recorder (v50) ── */
  function buildPersonaOnboardingChecklist(role, routeKey) {
    if (routeKey === "cohort" || /faculty/i.test(role)) {
      return [
        "1. Sign in with your institutional faculty email so your longitudinal/promotion session carries an authenticated clinician ID.",
        "2. Answer the 5 plain-English study questions (selecting Cohort / observational study) and upload your messy patient Excel, target journal URL (or paste limits manually if the journal site blocks automatic reading), IEC letter, and consent PDF.",
        "3. Sign individual per-author declarations (every co-author taps separately) and verify every adjusted effect estimate traces to your dataset.",
        "4. Answer the final honest readiness and would-you-pay prompt."
      ];
    }
    if (routeKey === "sr" || /sr_/i.test(role)) {
      return [
        "1. Sign in with your real email; if you have no PROSPERO ID yet, tap 'I don't have one' for guided registration pre-filled from your PICO (never fabricate an ID).",
        "2. Run server-side PubMed + OpenAlex search (or import exports), complete dual-human title/abstract & full-text screening on your phone, and resolve disagreements with an adjudicator.",
        "3. Extract arm counts and RoB 2 domains, review heterogeneity/GRADE outputs, and sign reviewer declarations.",
        "4. Answer the final honest readiness and would-you-pay prompt."
      ];
    }
    return [
      "1. Sign in with your real institutional PG resident email so your dissertation session carries an authenticated clinician ID.",
      "2. Answer the 5 plain-English study questions (Thesis route) and upload your messy thesis Excel, university format guidelines (e.g. RGUHS), IEC letter, and Kannada/English consent PDF.",
      "3. Confirm ambiguous dates (DD/MM/YYYY vs MM/DD/YYYY), obtain guide & co-guide individual declarations, and verify thesis Review of Literature & masterchart counts.",
      "4. Answer the final honest readiness and would-you-pay prompt."
    ];
  }

  function redactPilotInviteForExport(invite) {
    if (!invite || typeof invite !== "object") return null;
    var role = String(invite.personaRole || "pg_thesis_resident").trim();
    var routeKey = normalizeRouteKey(invite.routeKey || "thesis");
    var baseRaw = String(invite.inviteUrl || "https://stewardmd.in/index.html").split("?")[0];
    return {
      schemaVersion: String(invite.schemaVersion || "v50-pilot-invite"),
      inviteId: "rmd_inv_[REDACTED]",
      inviteToken: "[REDACTED]",
      tokenRedacted: true,
      personaRole: role,
      routeKey: routeKey,
      invitedBy: String(invite.invitedBy || "StewardMD Pilot Coordinator"),
      createdAt: String(invite.createdAt || ""),
      expiresAt: String(invite.expiresAt || ""),
      inviteUrl: baseRaw + "?rmd_pilot_invite=[REDACTED]&route=" + encodeURIComponent(routeKey) + "&role=" + encodeURIComponent(role),
      onboardingChecklist: Array.isArray(invite.onboardingChecklist) ? invite.onboardingChecklist.slice() : buildPersonaOnboardingChecklist(role, routeKey)
    };
  }

  function createPilotInviteLink(opts) {
    var o = opts || {};
    var role = String(o.personaRole || o.role || "pg_thesis_resident").trim();
    var routeKey = normalizeRouteKey(o.routeKey || "thesis");
    var baseUrl = String(o.baseUrl || "https://stewardmd.in/index.html").replace(/\/+$/, "");
    var expDays = Math.max(1, Math.min(90, parseInt(o.expiresInDays, 10) || 14));
    var invitedBy = String(o.invitedBy || "StewardMD Pilot Coordinator").trim();
    var createdAt = String(o.createdAt || new Date().toISOString());
    var createdMs = Date.parse(createdAt);
    var expiresAt = new Date((isFinite(createdMs) ? createdMs : Date.now()) + expDays * 86400000).toISOString();
    var seed = [role, routeKey, invitedBy, createdAt, String(o.nonce || Math.random())].join("|");
    var fullSha = getSha256(seed);
    var inviteId = "rmd_inv_" + fullSha.slice(0, 12);
    var inviteToken = fullSha.slice(0, 32);
    var sep = baseUrl.indexOf("?") >= 0 ? "&" : "?";
    var inviteUrl = baseUrl + sep + "rmd_pilot_invite=" + encodeURIComponent(inviteId) + "&route=" + encodeURIComponent(routeKey) + "&role=" + encodeURIComponent(role);
    var out = {
      schemaVersion: "v50-pilot-invite",
      inviteId: inviteId,
      inviteToken: inviteToken,
      tokenRedacted: false,
      personaRole: role,
      routeKey: routeKey,
      invitedBy: invitedBy,
      createdAt: createdAt,
      expiresAt: expiresAt,
      inviteUrl: inviteUrl,
      onboardingChecklist: buildPersonaOnboardingChecklist(role, routeKey)
    };
    return o.redactToken ? redactPilotInviteForExport(out) : out;
  }

  function isSyntheticPilotIdentity(user, email, sessId) {
    var u = String(user || "").trim();
    var em = String(email || "").trim();
    var s = String(sessId || "").trim();
    if (/qa_sim|fixture|demo|contract[_-]?test/i.test(s)) return true;
    if (/qa_sim|fixture|demo|contract\s*test/i.test(u)) return true;
    if (/@example\.(edu|com|org)$/i.test(em)) return true;
    return false;
  }

  function startRealPilotSession(opts) {
    var o = opts || {};
    var authSess = String(o.authenticatedSessionId || "").trim();
    var authUser = String(o.authenticatedUser || "").trim();
    var authEmail = String(o.authenticatedEmail || "").trim();
    var provModeIn = String(o.provenanceMode || "").trim();
    var isUnitProof = Boolean(o.isUnitProof || o.isAutomatedHarnessProof);
    var isSynthetic = isSyntheticPilotIdentity(authUser, authEmail, authSess);
    var isQa = Boolean(o.isScriptedQaRun || isUnitProof || isSynthetic || /QA_SIMULATED/i.test(provModeIn));
    var isFixture = Boolean(isQa || !(authSess.length > 0 && authUser.length > 0));
    var startedAt = String(o.startedAt || new Date().toISOString());
    var sessId = String(o.sessionId || ("rmd_pilot_" + getSha256([authSess || "anon", startedAt, String(o.routeKey || "")].join("|")).slice(0, 12)));
    return {
      schemaVersion: "v50-real-pilot-session",
      sessionId: sessId,
      inviteId: String(o.inviteId || "").trim(),
      personaRole: String(o.personaRole || "pg_thesis_resident").trim(),
      routeKey: normalizeRouteKey(o.routeKey || "thesis"),
      authenticatedSessionId: isFixture ? "" : authSess,
      authenticatedUser: isFixture ? "" : authUser,
      authenticatedEmail: authEmail,
      isFixture: isFixture,
      isUnitProof: isUnitProof,
      isSyntheticIdentity: isSynthetic,
      provenanceMode: isFixture ? "QA_SIMULATED" : "AUTHENTICATED_CLINICIAN_SESSION",
      viewportWidthPx: Number(o.viewportWidthPx) || 390,
      startedAt: startedAt,
      steps: [],
      rescues: [],
      wouldPayRecord: null
    };
  }

  function recordPilotStep(session, stepObj) {
    if (!session || typeof session !== "object") return null;
    if (!Array.isArray(session.steps)) session.steps = [];
    var s = stepObj || {};
    var entry = {
      stepId: String(s.stepId || ("step_" + (session.steps.length + 1))),
      promptShown: String(s.promptShown || ""),
      enteredValues: (s.enteredValues && typeof s.enteredValues === "object") ? s.enteredValues : {},
      errorTriggered: Boolean(s.errorTriggered),
      actualErrorText: s.actualErrorText != null ? String(s.actualErrorText) : null,
      guidanceUsed: s.guidanceUsed != null ? String(s.guidanceUsed) : null,
      completedAction: String(s.completedAction || ""),
      viewportWidthPx: Number(s.viewportWidthPx || session.viewportWidthPx || 390),
      interruptedAndResumed: Boolean(s.interruptedAndResumed),
      timestamp: String(s.timestamp || new Date().toISOString())
    };
    session.steps.push(entry);
    return entry;
  }

  function recordPilotRescue(session, rescueObj) {
    if (!session || typeof session !== "object") return null;
    if (!Array.isArray(session.rescues)) session.rescues = [];
    var r = rescueObj || {};
    var entry = {
      rescueId: String(r.rescueId || ("rescue_" + (session.rescues.length + 1))),
      stepId: String(r.stepId || "unknown_step"),
      reason: String(r.reason || "Human facilitator intervention required"),
      assistedBy: String(r.assistedBy || "Facilitator"),
      minutesLost: Number(r.minutesLost) || 0,
      timestamp: String(r.timestamp || new Date().toISOString())
    };
    session.rescues.push(entry);
    return entry;
  }

  function recordPilotWouldPay(session, answerBool, rationale, priceBand) {
    if (!session || typeof session !== "object") return null;
    var ts = new Date().toISOString();
    var rec = {
      explicitWouldPayStep: true,
      wouldPayAnswer: Boolean(answerBool),
      rationale: String(rationale || ""),
      priceBand: String(priceBand || ""),
      timestamp: ts
    };
    session.wouldPayRecord = rec;
    recordPilotStep(session, {
      stepId: "would_pay_prompt",
      promptShown: "Would you pay for ResearchMD to prepare a submission like this on your own?",
      enteredValues: { answer: rec.wouldPayAnswer, rationale: rec.rationale, priceBand: rec.priceBand },
      errorTriggered: false,
      completedAction: "recorded_explicit_would_pay",
      viewportWidthPx: session.viewportWidthPx || 390,
      timestamp: ts
    });
    session.steps[session.steps.length - 1].explicitWouldPayStep = true;
    session.steps[session.steps.length - 1].wouldPayAnswer = rec.wouldPayAnswer;
    return rec;
  }

  function finalizePilotSessionBundle(session, evalResult, boundPackage, opts) {
    var sess = (session && typeof session === "object") ? session : {};
    var o = opts || {};
    var pkg = (boundPackage && typeof boundPackage === "object") ? boundPackage : null;
    var resolvedPkgHash = String(
      o.finalPackageSha256 ||
      (pkg && (pkg.finalPackageSha256 || pkg.bundleSha256 || pkg.packageSha256)) ||
      ""
    ).trim();
    var derived = derivePilotPersonaOutcome(sess.steps || [], evalResult, Object.assign({}, o, { boundPackage: pkg, finalPackageSha256: resolvedPkgHash }));
    var explicitRescuesCount = Array.isArray(sess.rescues) ? sess.rescues.length : 0;
    var totalRescues = Math.max(explicitRescuesCount, derived.rescuesRequired || 0);
    var hasValidPkgHash = /^[0-9a-f]{64}$/i.test(resolvedPkgHash);
    var authSess = String(sess.authenticatedSessionId || "").trim();
    var authUser = String(sess.authenticatedUser || "").trim();
    var authEmail = String(sess.authenticatedEmail || "").trim();
    var provMode = String(sess.provenanceMode || (sess.isFixture || sess.isUnitProof ? "QA_SIMULATED" : (authSess && authUser ? "AUTHENTICATED_CLINICIAN_SESSION" : "UNVERIFIED")));
    var isSynthetic = Boolean(sess.isSyntheticIdentity || isSyntheticPilotIdentity(authUser, authEmail, authSess));
    var isUnitOrFixture = Boolean(sess.isFixture || sess.isUnitProof || sess.isAutomatedHarnessProof || /QA_SIMULATED/i.test(provMode) || isSynthetic);

    var rejectionReasons = [];
    if (sess.isFixture === true) rejectionReasons.push("fixture_session_rejected");
    if (sess.isUnitProof === true || sess.isAutomatedHarnessProof === true) rejectionReasons.push("unit_or_harness_proof_rejected");
    if (/QA_SIMULATED/i.test(provMode)) rejectionReasons.push("qa_simulated_provenance_rejected");
    if (isSynthetic) rejectionReasons.push("synthetic_or_test_identity_rejected");
    if (!authSess || !authUser) rejectionReasons.push("missing_authenticated_clinician_session");
    if (!hasValidPkgHash) rejectionReasons.push("missing_or_invalid_final_package_sha256");
    if (totalRescues > 0) rejectionReasons.push("rescues_required_nonzero");
    if (derived.readiness !== "GREEN" || derived.submissionBlocked !== false) rejectionReasons.push("derived_package_not_green");

    var effectiveIsFixture = Boolean(sess.isFixture || isUnitOrFixture);
    var isGenuineUnaidedPass = Boolean(
      rejectionReasons.length === 0 &&
      !effectiveIsFixture &&
      hasValidPkgHash &&
      authSess &&
      authUser &&
      totalRescues === 0 &&
      derived.readiness === "GREEN" &&
      derived.submissionBlocked === false &&
      derived.wouldPay === true
    );
    var forcedBlocked = Boolean(derived.submissionBlocked || !hasValidPkgHash || isUnitOrFixture || !isGenuineUnaidedPass && rejectionReasons.length > 0 && (isUnitOrFixture || !hasValidPkgHash));
    var effectiveWouldPay = (totalRescues > 0 || forcedBlocked) ? false : derived.wouldPay;
    var finalOutcome = Object.assign({}, derived, {
      rescuesRequired: totalRescues,
      explicitRescuesCount: explicitRescuesCount,
      finalPackageSha256: hasValidPkgHash ? resolvedPkgHash : "",
      qaSimulatedPackageBlocked: Boolean(derived.qaSimulatedPackageBlocked || isUnitOrFixture),
      readiness: forcedBlocked ? "RED" : derived.readiness,
      submissionBlocked: forcedBlocked ? true : derived.submissionBlocked,
      redCount: forcedBlocked ? Math.max(1, Number(derived.redCount) || 0) : derived.redCount,
      wouldPay: effectiveWouldPay
    });
    var canonicalBody = {
      schemaVersion: "v51-real-pilot-bundle",
      sessionId: String(sess.sessionId || ""),
      inviteId: String(sess.inviteId || ""),
      personaRole: String(sess.personaRole || ""),
      routeKey: String(sess.routeKey || ""),
      authenticatedSessionId: effectiveIsFixture ? "" : authSess,
      authenticatedUser: effectiveIsFixture ? "" : authUser,
      authenticatedEmail: authEmail,
      isFixture: effectiveIsFixture,
      isUnitProof: Boolean(sess.isUnitProof),
      provenanceMode: isUnitOrFixture ? "QA_SIMULATED" : provMode,
      finalPackageSha256: hasValidPkgHash ? resolvedPkgHash : "",
      stepsCount: Array.isArray(sess.steps) ? sess.steps.length : 0,
      rescues: Array.isArray(sess.rescues) ? sess.rescues.slice() : [],
      totalRescues: totalRescues,
      wouldPayRecord: sess.wouldPayRecord || null,
      derivedOutcome: finalOutcome,
      rejectionReasons: rejectionReasons,
      isGenuineUnaidedPass: isGenuineUnaidedPass
    };
    var canonicalBundlePayload = JSON.stringify(canonicalBody);
    return Object.assign({}, canonicalBody, {
      canonicalBundlePayload: canonicalBundlePayload,
      bundleSha256: getSha256(canonicalBundlePayload)
    });
  }

  function countGenuinePilotPasses(bundles) {
    var list = Array.isArray(bundles) ? bundles : [];
    var genuine = [];
    var rejections = [];
    for (var i = 0; i < list.length; i++) {
      var b = (list[i] && typeof list[i] === "object") ? list[i] : {};
      var reasons = [];
      var out = (b.derivedOutcome && typeof b.derivedOutcome === "object") ? b.derivedOutcome : {};
      var pkgHash = String(b.finalPackageSha256 || out.finalPackageSha256 || "").trim();
      if (b.isFixture !== false) reasons.push("isFixture_not_false");
      if (b.isUnitProof === true || b.isAutomatedHarnessProof === true) reasons.push("unit_proof_rejected");
      if (/QA_SIMULATED/i.test(String(b.provenanceMode || ""))) reasons.push("qa_simulated_provenance");
      if (isSyntheticPilotIdentity(b.authenticatedUser, b.authenticatedEmail, b.authenticatedSessionId)) reasons.push("synthetic_identity");
      if (!String(b.authenticatedSessionId || "").trim() || !String(b.authenticatedUser || "").trim()) reasons.push("missing_authenticated_clinician");
      if (!/^[0-9a-f]{64}$/i.test(pkgHash)) reasons.push("missing_or_invalid_final_package_sha256");
      if ((Number(b.totalRescues) || 0) > 0 || (Number(out.rescuesRequired) || 0) > 0) reasons.push("rescues_nonzero");
      if (String(out.readiness || "").toUpperCase() !== "GREEN" || out.submissionBlocked !== false) reasons.push("outcome_not_green_unblocked");
      if (out.wouldPay !== true) reasons.push("would_pay_not_true");
      if (b.isGenuineUnaidedPass !== true) reasons.push("bundle_flag_not_genuine");
      if (reasons.length === 0) {
        genuine.push(String(b.sessionId || ("bundle_" + i)));
      } else {
        rejections.push({ sessionId: String(b.sessionId || ("bundle_" + i)), reasons: reasons });
      }
    }
    return {
      genuinePasses: genuine.length,
      rejectedCount: rejections.length,
      verifiedSessionIds: genuine,
      rejections: rejections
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
    computeManuscriptMetrics: computeManuscriptMetrics,
    checkJournalLimits: checkJournalLimits,
    checkJournalProfileSourcing: checkJournalProfileSourcing,
    extractEthicsLetterFields: extractEthicsLetterFields,
    buildSigningAttestationReceipt: buildSigningAttestationReceipt,
    validateSignedDeclarations: validateSignedDeclarations,
    validateIdentityEthicsConsent: validateIdentityEthicsConsent,
    validateDatasetPipeline: validateDatasetPipeline,
    buildPlainEnglishResults: buildPlainEnglishResults,
    checkPhase1PlaceholderLeak: checkPhase1PlaceholderLeak,
    checkTrafficLightPackageSync: checkTrafficLightPackageSync,
    evaluatePhase1Readiness: evaluatePhase1Readiness,
    ingestMessySpreadsheet: ingestMessySpreadsheet,
    isValidOrcidChecksum: isValidOrcidChecksum,
    validateEmailAndOrcid: validateEmailAndOrcid,
    checkEthicsUploadFormat: checkEthicsUploadFormat,
    buildSessionResumeState: buildSessionResumeState,
    checkGuidelineCaptureDomain: checkGuidelineCaptureDomain,
    checkGuidelineExcerptInCapture: checkGuidelineExcerptInCapture,
    checkGuidelineExcerptHashConsistency: checkGuidelineExcerptHashConsistency,
    verifyUserUploadedGuidelineCapture: verifyUserUploadedGuidelineCapture,
    verifyManualGuidelinePaste: verifyManualGuidelinePaste,
    parseGuidelineLimitsFromText: parseGuidelineLimitsFromText,
    getSha256: getSha256,
    derivePilotPersonaOutcome: derivePilotPersonaOutcome,
    createPilotInviteLink: createPilotInviteLink,
    redactPilotInviteForExport: redactPilotInviteForExport,
    startRealPilotSession: startRealPilotSession,
    recordPilotStep: recordPilotStep,
    recordPilotRescue: recordPilotRescue,
    recordPilotWouldPay: recordPilotWouldPay,
    finalizePilotSessionBundle: finalizePilotSessionBundle,
    countGenuinePilotPasses: countGenuinePilotPasses
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SMD.phase1;
  }
})(typeof window !== "undefined" ? window : globalThis);
