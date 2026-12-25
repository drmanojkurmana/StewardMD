/* StewardMD - ResearchMD Drafting Options & Real-Paper Length Calibration
 * (window.SMD_RMD_DRAFT_OPTIONS). ES5 IIFE. Dual export: module.exports and browser global.
 *
 * Calibrated against 3 PubMed-verified open-access papers:
 * - RCT: The BMJ 2025; PMID 41436190 (PMC12723751, body 4,739 words, 50 paragraphs, 3 tables, 2 figures, 34 refs)
 * - Cohort: BMJ Open 2025; PMID 39762092 (PMC13062688, body 3,191 words, 29 paragraphs, 4 tables, 3 figures, 23 refs)
 * - SR/MA: Systematic Reviews 2025; PMID 41422039 (PMC12895910, body 4,093 words, 35 paragraphs, 7 tables, 4 figures, 26 refs)
 *
 * No em or en dashes.
 */
(function (G) {
  "use strict";

  var BENCHMARK_PAPERS = {
    rct: {
      pmid: "41436190",
      pmcid: "PMC12723751",
      doi: "10.1136/bmj-2025-084050",
      journal: "The BMJ",
      year: 2025,
      abstractWords: 284,
      introductionWords: 262,
      methodsWords: 1743,
      resultsWords: 1416,
      discussionWords: 1318,
      bodyWords: 4739,
      bodyParagraphs: 50,
      tables: 3,
      figures: 2,
      references: 34
    },
    cohort: {
      pmid: "39762092",
      pmcid: "PMC13062688",
      doi: "10.1136/bmjopen-2024-093250",
      journal: "BMJ Open",
      year: 2025,
      abstractWords: 248,
      introductionWords: 419,
      methodsWords: 837,
      resultsWords: 741,
      discussionWords: 1194,
      bodyWords: 3191,
      bodyParagraphs: 29,
      tables: 4,
      figures: 3,
      references: 23
    },
    srma: {
      pmid: "41422039",
      pmcid: "PMC12895910",
      doi: "10.1186/s13643-025-03036-2",
      journal: "Systematic Reviews",
      year: 2025,
      abstractWords: 544,
      introductionWords: 474,
      methodsWords: 971,
      resultsWords: 1127,
      discussionWords: 1521,
      bodyWords: 4093,
      bodyParagraphs: 35,
      tables: 7,
      figures: 4,
      references: 26
    }
  };

  var LENGTH_MODES = {
    short: {
      id: "short",
      label: "Short (brief report)",
      shortLabel: "Short",
      description: "Concise letter or brief report style (~950 to 1,400 words total body).",
      targets: {
        abstract: { min: 150, max: 200, paragraphs: "1 to 4 (structured)" },
        introduction: { min: 150, max: 250, paragraphs: "1 to 2" },
        methods: { min: 250, max: 400, paragraphs: "2 to 3" },
        results: { min: 250, max: 400, paragraphs: "2 to 3" },
        discussion: { min: 300, max: 450, paragraphs: "2 to 3" },
        declarations: { min: 60, max: 120, paragraphs: "1" },
        totalMain: { min: 950, max: 1500 }
      },
      needsExpand: false,
      quoteMultiplier: 0.72,
      sectionQuoteMultiplier: 0.42,
      poCallBudget: 24,
      poExpectedMultiplier: 0.45,
      maxOutTokens: 2800
    },
    balanced: {
      id: "balanced",
      label: "Balanced (standard article)",
      shortLabel: "Balanced",
      description: "Typical original article (~2,150 to 3,450 words, calibrated to published cohorts and reviews).",
      targets: {
        abstract: { min: 220, max: 300, paragraphs: "4 (structured)" },
        introduction: { min: 300, max: 500, paragraphs: "2 to 4" },
        methods: { min: 550, max: 900, paragraphs: "4 to 7" },
        results: { min: 500, max: 850, paragraphs: "4 to 7" },
        discussion: { min: 800, max: 1200, paragraphs: "4 to 6" },
        declarations: { min: 80, max: 140, paragraphs: "1" },
        totalMain: { min: 2150, max: 3450 }
      },
      needsExpand: true,
      quoteMultiplier: 1.75,
      sectionQuoteMultiplier: 0.55,
      poCallBudget: 64,
      poExpectedMultiplier: 1.0,
      maxOutTokens: 4000
    },
    detailed: {
      id: "detailed",
      label: "Detailed (full original)",
      shortLabel: "Detailed",
      description: "Full original article: Introduction 400 to 600 words, Discussion 1,000 to 1,500, every reporting-guideline item.",
      targets: {
        abstract: { min: 250, max: 350, paragraphs: "4 to 6 (structured)" },
        introduction: { min: 400, max: 600, paragraphs: "4 to 5" },
        methods: { min: 900, max: 1500, paragraphs: "7 to 12" },
        results: { min: 800, max: 1400, paragraphs: "6 to 12" },
        discussion: { min: 1000, max: 1500, paragraphs: "6 to 10" },
        declarations: { min: 100, max: 180, paragraphs: "1 to 2" },
        totalMain: { min: 3100, max: 5000 }
      },
      needsExpand: true,
      quoteMultiplier: 2.25,
      sectionQuoteMultiplier: 0.78,
      poCallBudget: 64,
      poExpectedMultiplier: 1.35,
      maxOutTokens: 4000
    },
    journal: {
      id: "journal",
      label: "Journal-specific",
      shortLabel: "Journal-specific",
      description: "Follows the selected journal's article type, word limits, abstract headings, reference style, and display limits.",
      targets: {
        abstract: { min: 200, max: 300, paragraphs: "structured per journal" },
        introduction: { min: 300, max: 500, paragraphs: "3 to 4" },
        methods: { min: 550, max: 1000, paragraphs: "5 to 8" },
        results: { min: 500, max: 950, paragraphs: "5 to 8" },
        discussion: { min: 800, max: 1200, paragraphs: "4 to 7" },
        declarations: { min: 80, max: 150, paragraphs: "1" },
        totalMain: { min: 2150, max: 3650 }
      },
      needsExpand: true,
      quoteMultiplier: 1.85,
      sectionQuoteMultiplier: 0.6,
      poCallBudget: 64,
      poExpectedMultiplier: 1.1,
      maxOutTokens: 4000
    },
    thesis: {
      id: "thesis",
      label: "PG Thesis / Dissertation (MD/MS/DNB)",
      shortLabel: "PG Thesis",
      description: "Full university dissertation chapters: Introduction, Review of Literature (with study summary table), Material & Methods, Observations & Results, Discussion, Conclusion (~7,500 to 13,500 words).",
      targets: {
        abstract: { min: 250, max: 350, paragraphs: "4 to 6 (structured)" },
        introduction: { min: 800, max: 1400, paragraphs: "6 to 9" },
        review_of_literature: { min: 2000, max: 4000, paragraphs: "12 to 20 (with summary table)" },
        methods: { min: 1200, max: 2000, paragraphs: "8 to 14" },
        results: { min: 1500, max: 2500, paragraphs: "10 to 16 (with tables and charts)" },
        discussion: { min: 1800, max: 3000, paragraphs: "10 to 16" },
        conclusion: { min: 250, max: 400, paragraphs: "2 to 3" },
        declarations: { min: 100, max: 200, paragraphs: "1 to 2" },
        totalMain: { min: 7500, max: 13500 }
      },
      needsExpand: true,
      quoteMultiplier: 3.0,
      sectionQuoteMultiplier: 1.0,
      poCallBudget: 80,
      poExpectedMultiplier: 1.8,
      maxOutTokens: 6500
    }
  };

  var FALLBACK_JOURNALS = {
    bmj_open: {
      id: "bmj_open",
      name: "BMJ Open",
      shortName: "BMJ Open",
      wordLimit: 4000,
      abstractWordLimit: 300,
      abstractFormat: "Structured (Objectives, Design, Setting, Participants, Interventions, Primary outcome measures, Results, Conclusions), up to 300 words",
      referenceStyle: "vancouver",
      articleTypes: ["Research", "Study Protocol", "Review"]
    },
    ijccm: {
      id: "ijccm",
      name: "Indian Journal of Critical Care Medicine (IJCCM)",
      shortName: "IJCCM",
      wordLimit: 3000,
      abstractWordLimit: 350,
      abstractFormat: "Structured (Background, Methods, Results, Conclusion), up to 350 words",
      referenceStyle: "vancouver",
      maxReferences: 30,
      maxTables: 6,
      maxFigures: 6,
      articleTypes: ["Original Article", "Review Article", "Case Report", "Letter to Editor"]
    },
    bmj: {
      id: "bmj",
      name: "The BMJ",
      shortName: "The BMJ",
      wordLimit: 4000,
      abstractWordLimit: 300,
      abstractFormat: "Structured (Objectives, Design, Setting, Participants, Main outcome measures, Results, Conclusions), up to 300 words",
      referenceStyle: "vancouver",
      articleTypes: ["Research", "Systematic Review", "Analysis"]
    },
    jama: {
      id: "jama",
      name: "JAMA",
      shortName: "JAMA",
      wordLimit: 3500,
      abstractWordLimit: 350,
      abstractFormat: "Structured (Importance, Objective, Design, Setting, Participants, Exposure, Main Outcomes and Measures, Results, Conclusions and Relevance), up to 350 words",
      referenceStyle: "ama",
      articleTypes: ["Original Investigation", "Systematic Review", "Brief Report"]
    },
    nejm: {
      id: "nejm",
      name: "New England Journal of Medicine",
      shortName: "NEJM",
      wordLimit: 3000,
      abstractWordLimit: 250,
      abstractFormat: "Structured (Background, Methods, Results, Conclusions), up to 250 words",
      referenceStyle: "vancouver",
      articleTypes: ["Original Article", "Brief Report"]
    },
    lancet: {
      id: "lancet",
      name: "The Lancet",
      shortName: "Lancet",
      wordLimit: 3500,
      abstractWordLimit: 300,
      abstractFormat: "Structured (Background, Methods, Findings, Interpretation, Funding), up to 300 words",
      referenceStyle: "vancouver",
      articleTypes: ["Articles", "Review"]
    },
    annals: {
      id: "annals",
      name: "Annals of Internal Medicine",
      shortName: "Annals",
      wordLimit: 3000,
      abstractWordLimit: 250,
      abstractFormat: "Structured (Background, Objective, Design, Setting, Patients, Measurements, Results, Limitations, Conclusion), up to 250 words",
      referenceStyle: "vancouver",
      maxReferences: 35,
      maxTables: 4,
      maxFigures: 4,
      articleTypes: ["Original Research", "Review", "Brief Research Report"]
    },
    plos_one: {
      id: "plos_one",
      name: "PLOS ONE",
      shortName: "PLOS ONE",
      wordLimit: null,
      abstractWordLimit: 300,
      abstractFormat: "Unstructured, single paragraph up to 300 words without citations",
      referenceStyle: "vancouver",
      articleTypes: ["Research Article", "Clinical Trial", "Systematic Review"]
    },
    plos_medicine: {
      id: "plos_medicine",
      name: "PLOS Medicine",
      shortName: "PLOS Medicine",
      wordLimit: null,
      abstractWordLimit: 300,
      abstractFormat: "Structured (Background, Methods and Findings, Conclusions), up to 300 words",
      referenceStyle: "vancouver",
      articleTypes: ["Research Article", "Systematic Review"]
    },
    systematic_reviews: {
      id: "systematic_reviews",
      name: "Systematic Reviews",
      shortName: "Systematic Reviews",
      wordLimit: null,
      abstractWordLimit: 350,
      abstractFormat: "Structured (Background, Methods, Results, Conclusions), up to 350 words",
      referenceStyle: "vancouver",
      articleTypes: ["Research", "Systematic Review", "Protocol"]
    },
    ijmr: {
      id: "ijmr",
      name: "Indian Journal of Medical Research (IJMR)",
      shortName: "IJMR",
      wordLimit: 3000,
      abstractWordLimit: 250,
      abstractFormat: "Structured (Background & objectives, Methods, Results, Interpretation & conclusions), up to 250 words",
      referenceStyle: "vancouver",
      maxReferences: 35,
      maxTables: 5,
      maxFigures: 5,
      articleTypes: ["Original Article", "Review Article", "Short Communication", "Letter to Editor"]
    },
    japi: {
      id: "japi",
      name: "Journal of The Association of Physicians of India (JAPI)",
      shortName: "JAPI",
      wordLimit: 2000,
      abstractWordLimit: 200,
      abstractFormat: "Structured abstract, up to 200 words",
      referenceStyle: "vancouver",
      maxReferences: 20,
      maxTables: 4,
      maxFigures: 4,
      articleTypes: ["Original Article", "Review Article", "Case Report", "Correspondence"]
    },
    nmji: {
      id: "nmji",
      name: "National Medical Journal of India (NMJI)",
      shortName: "NMJI",
      wordLimit: 3000,
      abstractWordLimit: 300,
      abstractFormat: "Structured (Background, Methods, Results, Conclusions), up to 300 words",
      referenceStyle: "vancouver",
      maxReferences: 30,
      maxTables: 4,
      maxFigures: 4,
      articleTypes: ["Original Article", "Review Article", "Short Report", "Case Report"]
    },
    default: {
      id: "default",
      name: "General Indian medical journal format",
      shortName: "General medical",
      wordLimit: 3000,
      abstractWordLimit: 250,
      abstractFormat: "Structured (Background, Methods, Results, Conclusion), up to 250 words",
      referenceStyle: "vancouver",
      maxReferences: 30,
      maxTables: 5,
      maxFigures: 5,
      articleTypes: ["Original Article", "Review Article", "Brief Report"]
    }
  };

  function cleanStr(v, max) {
    var s = typeof v === "string" ? v.trim() : "";
    if (!s) return "";
    return max && s.length > max ? s.slice(0, max) : s;
  }

  function posIntOrNull(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    return (isFinite(n) && n > 0) ? Math.round(n) : null;
  }

  function cloneTargets(src) {
    var out = {};
    var ks = Object.keys(src || {});
    for (var i = 0; i < ks.length; i++) {
      var k = ks[i];
      out[k] = {
        min: src[k].min,
        max: src[k].max,
        paragraphs: src[k].paragraphs
      };
    }
    return out;
  }

  function extractAbstractHeadings(abstractFormat) {
    var fmt = String(abstractFormat || "").trim();
    if (!fmt) return { structured: true, headings: ["Background", "Methods", "Results", "Conclusion"] };
    if (/unstructured|single paragraph/i.test(fmt)) {
      return { structured: false, headings: [] };
    }
    var m = fmt.match(/Structured\s*\(([^)]+)\)/i);
    if (m && m[1]) {
      var parts = m[1].split(",");
      var heads = [];
      for (var i = 0; i < parts.length; i++) {
        var h = parts[i].replace(/^\s+|\s+$/g, "");
        if (h) heads.push(h);
      }
      if (heads.length) return { structured: true, headings: heads };
    }
    return { structured: true, headings: ["Background", "Methods", "Results", "Conclusion"] };
  }

  function resolveJournalSpec(journalId, rawSpec) {
    var id = cleanStr(journalId || (rawSpec && rawSpec.id), 80);
    var fb = id && FALLBACK_JOURNALS[id] ? FALLBACK_JOURNALS[id] : null;
    var src = (rawSpec && typeof rawSpec === "object") ? rawSpec : (fb || {});
    var wordLimits = (src.wordLimits && typeof src.wordLimits === "object") ? src.wordLimits : {};
    var limits = (src.limits && typeof src.limits === "object") ? src.limits : {};
    var wordLimit = posIntOrNull(src.wordLimit != null ? src.wordLimit : wordLimits.main);
    if (wordLimit == null && fb) wordLimit = posIntOrNull(fb.wordLimit);
    var absLimit = posIntOrNull(src.abstractWordLimit != null ? src.abstractWordLimit : wordLimits.abstract);
    if (absLimit == null && fb) absLimit = posIntOrNull(fb.abstractWordLimit);
    var absFormat = cleanStr(src.abstractFormat || (fb && fb.abstractFormat) || "", 400);
    var refStyle = cleanStr(src.referenceStyle || (fb && fb.referenceStyle) || "vancouver", 40).toLowerCase();
    var maxRefs = posIntOrNull(src.maxReferences != null ? src.maxReferences : limits.references);
    if (maxRefs == null && fb) maxRefs = posIntOrNull(fb.maxReferences);
    var maxTables = posIntOrNull(src.maxTables != null ? src.maxTables : limits.tables);
    if (maxTables == null && fb) maxTables = posIntOrNull(fb.maxTables);
    var maxFigures = posIntOrNull(src.maxFigures != null ? src.maxFigures : limits.figures);
    if (maxFigures == null && fb) maxFigures = posIntOrNull(fb.maxFigures);
    var articleTypes = Array.isArray(src.articleTypes) && src.articleTypes.length
      ? src.articleTypes.slice()
      : (fb && Array.isArray(fb.articleTypes) ? fb.articleTypes.slice() : ["Original Article"]);
    var name = cleanStr(src.name || (fb && fb.name) || id || "Selected Journal", 200);
    var shortName = cleanStr(src.shortName || (fb && fb.shortName) || name, 80);
    var absParsed = extractAbstractHeadings(absFormat);
    if (!id && !src.name) return null;
    return {
      id: id || "custom",
      name: name,
      shortName: shortName,
      articleTypes: articleTypes,
      wordLimit: wordLimit,
      abstractWordLimit: absLimit,
      abstractFormat: absFormat,
      structuredAbstract: absParsed.structured,
      abstractHeadings: absParsed.headings,
      referenceStyle: refStyle || "vancouver",
      maxReferences: maxRefs,
      maxTables: maxTables,
      maxFigures: maxFigures
    };
  }

  function scaledTargetsForJournal(spec, articleType) {
    var base = cloneTargets(LENGTH_MODES.balanced.targets);
    if (!spec) return base;
    var isShortType = /\b(letter|brief|correspondence|short communication|short report)\b/i.test(String(articleType || ""));
    if (isShortType) {
      base = cloneTargets(LENGTH_MODES.short.targets);
    }
    if (spec.abstractWordLimit) {
      base.abstract = {
        min: Math.max(120, Math.round(spec.abstractWordLimit * 0.72)),
        max: spec.abstractWordLimit,
        paragraphs: spec.structuredAbstract ? (spec.abstractHeadings.length + " (structured)") : "1 (unstructured)"
      };
    }
    var mainCap = spec.wordLimit;
    if (isShortType && mainCap && mainCap > 1500) {
      mainCap = Math.min(mainCap, 1500);
    }
    if (mainCap) {
      if (mainCap <= 1600) {
        base = cloneTargets(LENGTH_MODES.short.targets);
        base.totalMain = { min: Math.round(mainCap * 0.65), max: mainCap };
      } else {
        var scale = Math.min(1.35, Math.max(0.75, mainCap / 3000));
        base.introduction = { min: Math.round(320 * scale), max: Math.round(480 * scale), paragraphs: "3 to 4" };
        base.methods = { min: Math.round(600 * scale), max: Math.round(920 * scale), paragraphs: "4 to 7" };
        base.results = { min: Math.round(550 * scale), max: Math.round(880 * scale), paragraphs: "4 to 7" };
        base.discussion = { min: Math.round(800 * scale), max: Math.round(1150 * scale), paragraphs: "4 to 7" };
        base.totalMain = { min: Math.round(mainCap * 0.68), max: mainCap };
      }
      if (spec.abstractWordLimit) {
        base.abstract = {
          min: Math.max(120, Math.round(spec.abstractWordLimit * 0.72)),
          max: spec.abstractWordLimit,
          paragraphs: spec.structuredAbstract ? (spec.abstractHeadings.length + " (structured)") : "1 (unstructured)"
        };
      }
    }
    return base;
  }

  function normalizeDraftOption(raw, fallbackJournalId, fallbackJournalSpec) {
    var obj = (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
    var modeRaw = typeof raw === "string" ? raw : (obj.lengthMode || obj.mode || obj.draftMode || "");
    var mode = cleanStr(String(modeRaw || "").toLowerCase(), 32);
    if (mode === "journal_specific" || mode === "journal-specific") mode = "journal";
    if (!LENGTH_MODES[mode]) mode = "balanced";

    var jid = cleanStr(obj.journalId || fallbackJournalId || "", 80);
    var jSpecInput = obj.journalSpec || fallbackJournalSpec || null;
    var jSpec = jid || jSpecInput ? resolveJournalSpec(jid, jSpecInput) : null;
    if (mode === "journal" && !jSpec) {
      jSpec = resolveJournalSpec("default", null);
    }

    var articleType = cleanStr(obj.articleType || "", 80);
    if (!articleType && jSpec && jSpec.articleTypes && jSpec.articleTypes.length) {
      articleType = jSpec.articleTypes[0];
    }

    var sectionId = cleanStr(obj.sectionId || "", 60).toLowerCase();
    var prof = LENGTH_MODES[mode];
    var targets = (mode === "journal" && jSpec)
      ? scaledTargetsForJournal(jSpec, articleType)
      : cloneTargets(prof.targets);

    return {
      lengthMode: mode,
      label: prof.label,
      journalId: jSpec ? jSpec.id : "",
      journalSpec: jSpec,
      articleType: articleType,
      sectionId: sectionId,
      targets: targets,
      needsExpand: mode === "short" ? false : (mode === "journal" && targets.totalMain && targets.totalMain.max <= 1600 ? false : prof.needsExpand),
      poCallBudget: (mode === "short" || (mode === "journal" && targets.totalMain && targets.totalMain.max <= 1600)) ? 24 : prof.poCallBudget
    };
  }

  function refStyleInstruction(style) {
    var s = String(style || "vancouver").toLowerCase();
    if (s === "ama") return "AMA numbered style (numbered in order of first citation, consistent with AMA Manual of Style)";
    if (s === "harvard" || s === "apa" || s === "author-year") return "Author-year style";
    return "Vancouver numbered style (numbered in order of first citation)";
  }

  function formatJournalConstraintsText(opt) {
    if (!opt || !opt.journalSpec) return "";
    var j = opt.journalSpec;
    var lines = [];
    lines.push("Target journal: " + j.name + (opt.articleType ? (" | Article type: " + opt.articleType) : "") + ".");
    if (j.wordLimit) lines.push("Main body word limit: <= " + j.wordLimit + " words (warn if above limit).");
    if (j.abstractFormat) {
      lines.push("Abstract format: " + j.abstractFormat + ".");
    } else if (j.abstractWordLimit) {
      lines.push("Abstract word limit: <= " + j.abstractWordLimit + " words.");
    }
    if (j.structuredAbstract && j.abstractHeadings && j.abstractHeadings.length) {
      lines.push("Use these exact Abstract headings in order: " + j.abstractHeadings.join(", ") + ".");
    } else if (j.abstractFormat && !j.structuredAbstract) {
      lines.push("Write the Abstract as an unstructured single paragraph without headings or citations.");
    }
    lines.push("Reference style: " + refStyleInstruction(j.referenceStyle) + ".");
    var capParts = [];
    if (j.maxReferences != null) capParts.push("max " + j.maxReferences + " references");
    if (j.maxTables != null) capParts.push("max " + j.maxTables + " tables");
    if (j.maxFigures != null) capParts.push("max " + j.maxFigures + " figures");
    if (capParts.length) lines.push("Display and citation limits: " + capParts.join(", ") + ".");
    return lines.join(" ");
  }

  function buildAskMaikDirectives(opt, flags) {
    var o = normalizeDraftOption(opt);
    var fl = flags || {};
    var isMeta = !!fl.isMeta;
    var isTrial = !!fl.isTrial;
    var isCaseReport = !!fl.isCaseReport;
    var t = o.targets;
    var jText = formatJournalConstraintsText(o);
    if (isCaseReport) {
      var crShort = o.lengthMode === "short";
      var crDet = o.lengthMode === "detailed";
      var crLen = crShort
        ? "Drafting option: SHORT case report (~800 to 1,200 words total). Keep Abstract 120 to 180 words (Background:, Case Presentation:, Conclusion:), Introduction 120 to 180 words, Case Presentation 280 to 420 words, Timeline table, Discussion 250 to 400 words, and Conclusion 60 to 100 words. "
        : (crDet
          ? "Drafting option: DETAILED case report (~1,600 to 2,400 words total). Write Abstract 180 to 250 words (Background:, Case Presentation:, Conclusion:), Introduction 250 to 400 words (2 to 3 paragraphs), Case Presentation 500 to 800 words (full CARE chronology including vitals, labs with units/normal ranges, imaging, differential diagnosis, treatment, outcome, and follow-up), Timeline table covering all Day N events through follow-up, Discussion 650 to 1,000 words (4 to 5 paragraphs covering diagnostic reasoning, pathophysiology, management rationale, general literature context without inventing citations, limitations, and clinical lessons), and Conclusion 90 to 150 words. "
          : "Drafting option: BALANCED case report (~1,200 to 1,800 words total). Write Abstract 150 to 240 words (structured with Background:, Case Presentation:, Conclusion:; do not repeat the title inside the abstract), Introduction 200 to 320 words (2 to 3 paragraphs explaining clinical context and why this case is notable), Case Presentation 400 to 650 words (full CARE narrative with demographics, presenting complaint, history, vitals, examination, investigations with exact values/units, diagnosis, conservative/active treatment, discharge outcome, and follow-up), Timeline markdown table covering every Day N milestone including follow-up, Discussion 500 to 800 words (4 paragraphs covering clinical significance, pathophysiology/differential diagnosis, management rationale, limitations of a single case, and takeaway lessons), and Conclusion 80 to 130 words. ");
      crLen += "Include 3 to 6 keywords (always including 'Case Report'). NEVER output placeholder citation keys such as [@key], and NEVER invent citations, authors, PMIDs, or DOIs.";
      return {
        option: o,
        lengthRule: crLen,
        depthRule: "Follow CARE 2013 case report reporting items completely without inventing facts or numbers outside the case notes.",
        journalRule: jText ? ("JOURNAL REQUIREMENTS: " + jText + " ") : "",
        sectionFocusRule: "",
        expandIntroMin: 0,
        expandIntroMax: 0,
        expandDiscMin: 0,
        expandDiscMax: 0,
        expandIntroTrigger: 99999,
        expandDiscTrigger: 99999
      };
    }
    var citeTail = isMeta
      ? "NEVER place [@key] citations in the Abstract (per ICMJE/BMJ/Lancet/JAMA rules); keep Quantitative Abstract results backed strictly by {{run:...}} tokens, and NEVER append ({{run:id.k}}) in parentheses after spelling out a trial count. In Results and Discussion, ensure every sentence stating or discussing a clinical effect, direction, or association (such as reduce, reduction, decrease, increase, improve, worsen, significant, associated, superior, inferior) includes a [@key] citation or {{run:...}} token (unless stating the study objective with 'whether' or 'aimed to'). "
      : "NEVER place [@key] citations in the Abstract; cite [@key] ONLY for external prior literature in Introduction/Discussion or once in Methods/Discussion when identifying the dataset source, and NEVER repeat the dataset source [@dataset_...] citation after this study's own statistical comparisons or regression findings in Results or Discussion. ";

    var lengthRule = "";
    var expandIntroMin = t.introduction.min;
    var expandIntroMax = t.introduction.max;
    var expandMethodsMin = t.methods.min;
    var expandMethodsMax = t.methods.max;
    var expandResultsMin = t.results.min;
    var expandResultsMax = t.results.max;
    var expandDiscMin = t.discussion.min;
    var expandDiscMax = t.discussion.max;
    var depthRule = "";

    if (o.lengthMode === "short") {
      lengthRule = "Drafting option: SHORT (concise letter / brief report style). Keep the entire manuscript tight and focused: " +
        "Abstract (" + t.abstract.min + "-" + t.abstract.max + " words), Introduction (" + t.introduction.min + "-" + t.introduction.max + " words, " + t.introduction.paragraphs + " paragraphs), " +
        "Methods (" + t.methods.min + "-" + t.methods.max + " words, " + t.methods.paragraphs + " paragraphs), " +
        "Results (" + t.results.min + "-" + t.results.max + " words, " + t.results.paragraphs + " paragraphs), " +
        "Discussion (" + t.discussion.min + "-" + t.discussion.max + " words, " + t.discussion.paragraphs + " paragraphs), and Declarations (60-100 words). " +
        "Total main body should be roughly 950 to 1,400 words. " + citeTail;
      depthRule = "Keep methods and discussion concise while retaining all primary outcomes, key estimates, and essential reporting items. ";
    } else if (o.lengthMode === "detailed") {
      lengthRule = "Drafting option: DETAILED (full original article). Target full journal depth: " +
        "Introduction " + t.introduction.min + " to " + t.introduction.max + " words (" + t.introduction.paragraphs + " paragraphs), " +
        "Methods " + t.methods.min + " to " + t.methods.max + " words (" + t.methods.paragraphs + " paragraphs), " +
        "Results " + t.results.min + " to " + t.results.max + " words (" + t.results.paragraphs + " paragraphs), " +
        "Discussion " + t.discussion.min + " to " + t.discussion.max + " words (" + t.discussion.paragraphs + " paragraphs). " +
        "In this first pass, keep Introduction (100-140 words outline citing [@key]) and Discussion (120-160 words outline citing [@key]) concise so the second expansion pass can write the full " +
        t.introduction.min + "-" + t.introduction.max + " word Introduction and " + t.discussion.min + "-" + t.discussion.max + " word Discussion, while writing thorough " +
        "Abstract (" + t.abstract.min + "-" + t.abstract.max + " words), comprehensive Methods (" + Math.max(550, Math.round(t.methods.min * 0.65)) + "-" + t.methods.max + " words across multiple structured paragraphs), complete Results preserving every study/covariate/sensitivity check (" + Math.max(480, Math.round(t.results.min * 0.65)) + "-" + t.results.max + " words), and full Declarations. " + citeTail;
      depthRule = "Cover EVERY applicable reporting-guideline item (" +
        (isMeta ? "all PRISMA 2020 items: eligibility, information sources, search strategy reference, selection process, data items, RoB 2 domains, effect measures, synthesis methods, heterogeneity, sensitivity, reporting bias, and GRADE certainty" :
          (isTrial ? "all CONSORT items: trial design, participants, interventions, outcomes, sample size, sequence generation, allocation concealment, blinding, statistical methods, participant flow, recruitment, baseline data, outcomes, harms, limitations, generalisability, registration, protocol, funding" :
            "all STROBE items: design, setting, participants, variables with units, data sources, bias, study size, quantitative variables, statistical methods, missing data, participants, descriptive data, outcome data, main results unadjusted and adjusted, other analyses, limitations, interpretation, generalisability, funding")) +
        ") without skipping items. ";
    } else {
      var fmtWordNum = function (n) { return n >= 1000 ? Number(n).toLocaleString("en-US") : String(n); };
      lengthRule = "Target final manuscript lengths (" + o.label + "): " +
        "Introduction " + fmtWordNum(t.introduction.min) + " to " + fmtWordNum(t.introduction.max) + " words (" + t.introduction.paragraphs + " paragraphs), " +
        "Methods " + fmtWordNum(t.methods.min) + " to " + fmtWordNum(t.methods.max) + " words (" + t.methods.paragraphs + " paragraphs), " +
        "Results " + fmtWordNum(t.results.min) + " to " + fmtWordNum(t.results.max) + " words (" + t.results.paragraphs + " paragraphs), and " +
        "Discussion " + fmtWordNum(t.discussion.min) + " to " + fmtWordNum(t.discussion.max) + " words (" + t.discussion.paragraphs + " paragraphs; expanded in the dedicated second step). " +
        "In this first pass, keep Introduction (60-100 words outline citing [@key]) and Discussion (80-120 words outline citing [@key]) brief so the call finishes reliably under server limits, while writing complete " +
        "Abstract (" + t.abstract.min + "-" + t.abstract.max + " words), structured Methods (420-" + t.methods.max + " words across 4-6 subsections covering design, setting, eligibility, variables, sample size, and statistical tests), " +
        ((!isMeta && !isTrial && fl.hasMcSavedResults) ? ("Results (400-" + t.results.max + " words preserving all Table 1 rows, regression covariates, unadjusted/adjusted estimates, " + (fl.hasSurvival ? "EPV, and Schoenfeld PH checks" : "and EPV") + " without repeating identical covariates twice), ") : "Results (380-" + t.results.max + " words across 4-6 structured paragraphs), ") +
        "and Declarations (80-120 words) so the entire JSON object stays compact. " + citeTail;
    }

    var sectionFocusRule = "";
    if (o.sectionId) {
      var st = t[o.sectionId] || t.discussion;
      sectionFocusRule = "PER-SECTION DRAFT MODE: Write ONLY the '" + o.sectionId + "' section (returning sections:[{id:'" + o.sectionId + "', heading:'...', text:'...'}]). " +
        "Target " + st.min + " to " + st.max + " words (" + st.paragraphs + " paragraphs) for this section, maintaining full consistency with the rest of the manuscript provided in context. ";
    }

    return {
      option: o,
      lengthRule: lengthRule,
      depthRule: depthRule,
      journalRule: jText ? ("JOURNAL REQUIREMENTS: " + jText + " ") : "",
      sectionFocusRule: sectionFocusRule,
      expandIntroMin: expandIntroMin,
      expandIntroMax: expandIntroMax,
      expandMethodsMin: expandMethodsMin,
      expandMethodsMax: expandMethodsMax,
      expandResultsMin: expandResultsMin,
      expandResultsMax: expandResultsMax,
      expandDiscMin: expandDiscMin,
      expandDiscMax: expandDiscMax,
      expandIntroTrigger: Math.max(100, expandIntroMin),
      expandMethodsTrigger: Math.max(200, Math.round(expandMethodsMin * 0.72)),
      expandResultsTrigger: Math.max(200, Math.round(expandResultsMin * 0.72)),
      expandDiscTrigger: Math.max(300, expandDiscMin)
    };
  }

  function buildPoGuidelines(opt, baseGuidelines) {
    var o = normalizeDraftOption(opt);
    var t = o.targets;
    var base = String(baseGuidelines || "");
    var lines = [];
    lines.push("## Drafting Length & Style Target (" + o.label + ")");
    if (o.lengthMode === "short") {
      lines.push("- Mode: SHORT (brief report / letter style). Target total main body ~950 to 1,400 words.");
    } else if (o.lengthMode === "detailed") {
      lines.push("- Mode: DETAILED (full original article). Cover EVERY applicable PRISMA 2020 / CONSORT / STROBE reporting-guideline item explicitly.");
    } else if (o.lengthMode === "journal") {
      lines.push("- Mode: JOURNAL-SPECIFIC.");
    } else {
      lines.push("- Mode: BALANCED (standard original article, calibrated to published reviews and cohorts).");
    }
    lines.push("- Section word targets: Abstract " + t.abstract.min + "-" + t.abstract.max + " words; Introduction " + t.introduction.min + "-" + t.introduction.max + " words (" + t.introduction.paragraphs + " paragraphs); Methods " + t.methods.min + "-" + t.methods.max + " words (" + t.methods.paragraphs + " paragraphs); Results " + t.results.min + "-" + t.results.max + " words (" + t.results.paragraphs + " paragraphs); Discussion " + t.discussion.min + "-" + t.discussion.max + " words (" + t.discussion.paragraphs + " paragraphs).");
    var jText = formatJournalConstraintsText(o);
    if (jText) lines.push("- " + jText);
    return (base ? base + "\n\n" : "") + lines.join("\n");
  }

  function countWords(text) {
    var m = String(text || "").trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  function countDistinctDisplays(text, word) {
    var re = new RegExp("\\b" + word + "\\s+(\\d+[A-Za-z]?)\\b", "gi");
    var seen = {};
    var n = 0;
    var m;
    var src = String(text || "");
    while ((m = re.exec(src)) !== null) {
      var k = m[1].toLowerCase();
      if (!seen[k]) {
        seen[k] = true;
        n++;
      }
    }
    return n;
  }

  function checkJournalLimits(manuscript, journalSpec, articleType) {
    var spec = resolveJournalSpec(journalSpec && journalSpec.id, journalSpec);
    if (!spec) return { over: false, warnings: [], counts: { mainWords: 0, abstractWords: 0, references: 0, tables: 0, figures: 0 } };
    var secs = (manuscript && Array.isArray(manuscript.sections)) ? manuscript.sections : [];
    var skipMain = /abstract|reference|bibliograph|keyword|ethic|funding|financial|conflict|competing|\bcoi\b|data availability|data sharing|availability of data|title|declaration|appendix/;
    var mainWords = 0;
    var abstractWords = 0;
    var allText = [];
    for (var i = 0; i < secs.length; i++) {
      var s = secs[i] || {};
      var blob = (String(s.id || "") + " " + String(s.heading || "")).toLowerCase();
      var txt = String(s.text || "");
      allText.push(txt);
      var w = countWords(txt);
      if (/abstract/.test(blob)) abstractWords += w;
      else if (!skipMain.test(blob)) mainWords += w;
    }
    var fullBlob = allText.join("\n");
    var refCount = (manuscript && Array.isArray(manuscript.references)) ? manuscript.references.length : 0;
    var tableCount = countDistinctDisplays(fullBlob, "Table");
    var figCount = countDistinctDisplays(fullBlob, "Figure");
    var warnings = [];
    var isShort = /\b(letter|brief|correspondence|short communication|short report)\b/i.test(String(articleType || ""));
    var mainLimit = (isShort && spec.wordLimit && spec.wordLimit > 1500) ? 1500 : spec.wordLimit;

    if (mainLimit && mainWords > mainLimit) {
      warnings.push({
        check: "word_count",
        label: "Main text word limit",
        actual: mainWords,
        limit: mainLimit,
        message: "Main text is " + mainWords + " words, over " + spec.shortName + "'s " + mainLimit + "-word limit."
      });
    }
    if (spec.abstractWordLimit && abstractWords > spec.abstractWordLimit) {
      warnings.push({
        check: "abstract",
        label: "Abstract word limit",
        actual: abstractWords,
        limit: spec.abstractWordLimit,
        message: "Abstract is " + abstractWords + " words, over " + spec.shortName + "'s " + spec.abstractWordLimit + "-word limit."
      });
    }
    if (spec.maxReferences && refCount > spec.maxReferences) {
      warnings.push({
        check: "reference_count",
        label: "Reference limit",
        actual: refCount,
        limit: spec.maxReferences,
        message: refCount + " references exceed " + spec.shortName + "'s limit of " + spec.maxReferences + "."
      });
    }
    if (spec.maxTables && tableCount > spec.maxTables) {
      warnings.push({
        check: "tables",
        label: "Table limit",
        actual: tableCount,
        limit: spec.maxTables,
        message: tableCount + " tables referenced, over " + spec.shortName + "'s limit of " + spec.maxTables + "."
      });
    }
    if (spec.maxFigures && figCount > spec.maxFigures) {
      warnings.push({
        check: "figures",
        label: "Figure limit",
        actual: figCount,
        limit: spec.maxFigures,
        message: figCount + " figures referenced, over " + spec.shortName + "'s limit of " + spec.maxFigures + "."
      });
    }
    return {
      over: warnings.length > 0,
      warnings: warnings,
      counts: {
        mainWords: mainWords,
        abstractWords: abstractWords,
        references: refCount,
        tables: tableCount,
        figures: figCount
      }
    };
  }

  function quoteDraftOption(baseQuote, rawOpt) {
    if (!baseQuote || typeof baseQuote !== "object") return baseQuote;
    var o = normalizeDraftOption(rawOpt);
    var prof = LENGTH_MODES[o.lengthMode] || LENGTH_MODES.balanced;
    var mult = o.sectionId ? prof.sectionQuoteMultiplier : prof.quoteMultiplier;
    if (o.lengthMode === "journal" && o.journalSpec && o.journalSpec.wordLimit) {
      if (o.journalSpec.wordLimit <= 2000) mult *= 0.85;
      else if (o.journalSpec.wordLimit >= 4000) mult *= 1.15;
    }
    var out = {};
    var ks = Object.keys(baseQuote);
    for (var i = 0; i < ks.length; i++) out[ks[i]] = baseQuote[ks[i]];
    if (baseQuote.minMt != null) out.minMt = Math.max(1, Math.round(Number(baseQuote.minMt) * mult));
    if (baseQuote.maxMt != null) out.maxMt = Math.max(out.minMt || 1, Math.round(Number(baseQuote.maxMt) * mult));
    if (baseQuote.typicalMt != null) out.typicalMt = Math.round(((out.minMt || 0) + (out.maxMt || 0)) / 2);
    if (baseQuote.minInr != null) out.minInr = Math.round(Number(baseQuote.minInr) * mult * 10000) / 10000;
    if (baseQuote.maxInr != null) out.maxInr = Math.max(out.minInr || 0, Math.round(Number(baseQuote.maxInr) * mult * 10000) / 10000);
    if (baseQuote.expectedMinMt != null) {
      var poMult = o.sectionId ? (prof.sectionQuoteMultiplier || 0.55) : (prof.poExpectedMultiplier || 1);
      out.expectedMinMt = Math.max(1, Math.round(Number(baseQuote.expectedMinMt) * poMult));
      out.expectedMaxMt = Math.max(out.expectedMinMt, Math.round(Number(baseQuote.expectedMaxMt || baseQuote.expectedMinMt) * poMult));
      if (baseQuote.calls != null) out.calls = o.sectionId ? Math.min(o.poCallBudget, 16) : o.poCallBudget;
    }
    out.lengthMode = o.lengthMode;
    out.sectionId = o.sectionId || "";
    return out;
  }

  function escHtml(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function resolveJournalList() {
    var smdJ = (G && G.SMD_RMD_JOURNALS) || (G && G.SMD_RESEARCH && G.SMD_RESEARCH.journals);
    if (smdJ && typeof smdJ.getCatalogue === "function") {
      var cat = smdJ.getCatalogue();
      if (Array.isArray(cat) && cat.length) return cat;
    }
    var out = [];
    var ks = Object.keys(FALLBACK_JOURNALS);
    for (var i = 0; i < ks.length; i++) {
      if (ks[i] === "default") continue;
      out.push(FALLBACK_JOURNALS[ks[i]]);
    }
    return out;
  }

  function resolveJournalSpecFromCatalogue(journalId) {
    if (!journalId) return null;
    var smdJ = (G && G.SMD_RMD_JOURNALS) || (G && G.SMD_RESEARCH && G.SMD_RESEARCH.journals);
    if (smdJ && typeof smdJ.getJournal === "function") {
      var found = smdJ.getJournal(journalId);
      if (found) return resolveJournalSpec(found.id, found);
    }
    return resolveJournalSpec(journalId, null);
  }

  function injectOptionsCss() {
    var D = G && G.document;
    if (!D || !D.head || D.getElementById("rmdDraftOptionsCss")) return;
    var s = D.createElement("style");
    s.id = "rmdDraftOptionsCss";
    s.textContent = [
      "/* ResearchMD Drafting Options (4px rhythm, 44px+ targets, existing --rmd-* palette) */",
      "#researchMD .rmd-dopt-panel { display: flex; flex-direction: column; gap: 12px; background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 12px; min-width: 0; max-width: 100%; }",
      "#researchMD .rmd-dopt-panel.rmd-dopt-compact { padding: 10px; gap: 8px; }",
      "#researchMD .rmd-dopt-group { display: flex; flex-direction: column; gap: 6px; min-width: 0; }",
      "#researchMD .rmd-dopt-lbl { margin: 0; font: 600 12.5px/1.35 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-dopt-seg { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; }",
      "#researchMD .rmd-dopt-seg-btn { flex: 1 1 132px; min-height: 44px; padding: 8px 12px; border: 1px solid var(--rmd-line); border-radius: 8px; background: var(--rmd-panel); color: var(--rmd-ink); font: 600 13px/1.3 var(--rmd-f); text-align: center; cursor: pointer; touch-action: manipulation; transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1), border-color 140ms ease-out, background-color 140ms ease-out; }",
      "#researchMD .rmd-dopt-seg-btn:active { transform: scale(0.97); }",
      "#researchMD .rmd-dopt-seg-btn[aria-checked=\"true\"] { background: var(--rmd-acc-soft); border: 2px solid var(--rmd-acc); color: var(--rmd-ink); }",
      "#researchMD .rmd-dopt-modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }",
      "@media (max-width: 520px) { #researchMD .rmd-dopt-modes { grid-template-columns: 1fr; } }",
      "#researchMD .rmd-dopt-mode-btn { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; min-height: 44px; padding: 10px 12px; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-panel); color: var(--rmd-ink); text-align: left; cursor: pointer; touch-action: manipulation; transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1), border-color 140ms ease-out, background-color 140ms ease-out; }",
      "#researchMD .rmd-dopt-mode-btn:active { transform: scale(0.97); }",
      "#researchMD .rmd-dopt-mode-btn[aria-checked=\"true\"] { background: var(--rmd-acc-soft); border: 2px solid var(--rmd-acc); }",
      "#researchMD .rmd-dopt-mode-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; }",
      "#researchMD .rmd-dopt-mode-name { font: 600 13.5px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-dopt-mode-tag { font: 600 11px/1.2 var(--rmd-f); color: var(--rmd-acc); }",
      "#researchMD .rmd-dopt-mode-desc { font: 400 12px/1.35 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-dopt-mode-cost { font: 500 11.5px/1.35 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-dopt-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-items: end; }",
      "@media (max-width: 600px) { #researchMD .rmd-dopt-row { grid-template-columns: 1fr; } }",
      "#researchMD .rmd-dopt-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }",
      "#researchMD .rmd-dopt-field label { font: 600 12px/1.3 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-dopt-select { width: 100%; min-width: 0; min-height: 44px; padding: 8px 10px; border: 1px solid var(--rmd-line); border-radius: 8px; background: var(--rmd-panel); color: var(--rmd-ink); font: 400 max(1rem, 1em)/1.3 var(--rmd-f); }",
      "#researchMD .rmd-dopt-journal-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-dopt-link-btn { min-height: 44px; padding: 6px 10px; border: 1px solid var(--rmd-line); border-radius: 8px; background: var(--rmd-panel); color: var(--rmd-acc); font: 600 12.5px/1.2 var(--rmd-f); cursor: pointer; touch-action: manipulation; }",
      "#researchMD .rmd-dopt-summary { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 10px 12px; font: 400 12.5px/1.45 var(--rmd-f); color: var(--rmd-ink); display: flex; flex-direction: column; gap: 4px; }",
      "#researchMD .rmd-dopt-summary-meta { color: var(--rmd-mut); font-size: 12px; }",
      "#researchMD .rmd-dopt-warn-box { background: var(--rmd-warn-soft); border: 1px solid var(--rmd-warn); border-radius: 8px; padding: 10px 12px; color: var(--rmd-warn); font: 500 12.5px/1.45 var(--rmd-f); display: flex; flex-direction: column; gap: 4px; }",
      "#researchMD .rmd-dopt-warn-box ul { margin: 2px 0 0 18px; padding: 0; }",
      "@media (prefers-reduced-motion: reduce) { #researchMD .rmd-dopt-seg-btn, #researchMD .rmd-dopt-mode-btn { transition: none !important; } }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function optionCostLine(task, inputLength, opt) {
    var smd = G && G.SMD_RESEARCH;
    var pr = smd && smd.pricing;
    if (!pr || typeof pr.quoteText !== "function") return "";
    return pr.quoteText(task || "manuscript_draft", {
      inputLength: Number(inputLength) || 0,
      draftOption: opt
    });
  }

  function renderPanelHtml(cfg) {
    injectOptionsCss();
    var c = cfg || {};
    var journals = resolveJournalList();
    var rawOpt = c.option || {};
    var jIdForNorm = rawOpt.journalId || (journals[0] && journals[0].id) || "bmj_open";
    var jSpecForNorm = rawOpt.journalSpec || resolveJournalSpecFromCatalogue(jIdForNorm);
    var opt = normalizeDraftOption(rawOpt, jIdForNorm, jSpecForNorm);
    var allowScope = c.allowSectionScope !== false;
    var sections = Array.isArray(c.sections) && c.sections.length ? c.sections : [
      { id: "abstract", label: "Abstract" },
      { id: "introduction", label: "Introduction" },
      { id: "methods", label: "Methods" },
      { id: "results", label: "Results" },
      { id: "discussion", label: "Discussion" },
      { id: "declarations", label: "Declarations" }
    ];
    var activeSecId = opt.sectionId || c.currentSectionId || (sections[0] && sections[0].id) || "introduction";
    var isSectionScope = !!opt.sectionId;
    var task = c.task || "manuscript_draft";
    var inLen = Number(c.inputLength) || 0;
    var idPref = c.idPrefix || "rmdDopt";

    var h = [];
    h.push('<div class="rmd-dopt-panel' + (c.compact ? ' rmd-dopt-compact' : '') + '" data-rmd-dopt-panel="1">');

    if (allowScope) {
      h.push('  <div class="rmd-dopt-group">');
      h.push('    <p class="rmd-dopt-lbl" id="' + escHtml(idPref) + 'ScopeLbl">Draft scope</p>');
      h.push('    <div class="rmd-dopt-seg" role="radiogroup" aria-labelledby="' + escHtml(idPref) + 'ScopeLbl">');
      h.push('      <button type="button" class="rmd-dopt-seg-btn" role="radio" aria-checked="' + (!isSectionScope ? 'true' : 'false') + '" data-rmd-dopt-scope="whole">Whole paper</button>');
      h.push('      <button type="button" class="rmd-dopt-seg-btn" role="radio" aria-checked="' + (isSectionScope ? 'true' : 'false') + '" data-rmd-dopt-scope="section">Single section</button>');
      h.push('    </div>');
      if (isSectionScope) {
        h.push('    <div class="rmd-dopt-field">');
        h.push('      <label for="' + escHtml(idPref) + 'SectionSel">Section to draft</label>');
        h.push('      <select class="rmd-dopt-select" id="' + escHtml(idPref) + 'SectionSel" data-rmd-dopt-section="1">');
        for (var si = 0; si < sections.length; si++) {
          var sec = sections[si];
          h.push('        <option value="' + escHtml(sec.id) + '"' + (sec.id === activeSecId ? ' selected' : '') + '>' + escHtml(sec.label || sec.id) + '</option>');
        }
        h.push('      </select>');
        h.push('    </div>');
      }
      h.push('  </div>');
    }

    var modeCards = [
      { id: "short", name: "Short", summary: "Concise letter or brief report (~950 to 1,400 words)" },
      { id: "balanced", name: "Balanced", summary: "Default original article (~2,150 to 3,450 words)" },
      { id: "detailed", name: "Detailed", summary: "Full article: Intro 400 to 600, Disc 1,000 to 1,500, all checklist items" },
      { id: "journal", name: "Journal-specific", summary: "Apply chosen journal limits, abstract headings, and citation style" }
    ];

    h.push('  <div class="rmd-dopt-group">');
    h.push('    <p class="rmd-dopt-lbl" id="' + escHtml(idPref) + 'ModeLbl">Draft length and style</p>');
    h.push('    <div class="rmd-dopt-modes" role="radiogroup" aria-labelledby="' + escHtml(idPref) + 'ModeLbl">');
    for (var mi = 0; mi < modeCards.length; mi++) {
      var mc = modeCards[mi];
      var isSel = opt.lengthMode === mc.id;
      var qOpt = {
        lengthMode: mc.id,
        journalId: mc.id === "journal" ? opt.journalId : "",
        journalSpec: mc.id === "journal" ? opt.journalSpec : null,
        sectionId: opt.sectionId || ""
      };
      var costStr = optionCostLine(task, inLen, qOpt);
      h.push('      <button type="button" class="rmd-dopt-mode-btn" role="radio" aria-checked="' + (isSel ? 'true' : 'false') + '" data-rmd-dopt-mode="' + escHtml(mc.id) + '">');
      h.push('        <span class="rmd-dopt-mode-head"><span class="rmd-dopt-mode-name">' + escHtml(mc.name) + '</span>' + (isSel ? '<span class="rmd-dopt-mode-tag">Selected</span>' : '') + '</span>');
      h.push('        <span class="rmd-dopt-mode-desc">' + escHtml(mc.summary) + '</span>');
      if (costStr) {
        h.push('        <span class="rmd-dopt-mode-cost" data-rmd-cost-task="' + escHtml(task) + '" data-rmd-cost-chars="' + escHtml(String(Math.round(inLen))) + '" data-rmd-cost-mode="' + escHtml(mc.id) + '" data-rmd-cost-journal="' + escHtml(qOpt.journalId || "") + '" data-rmd-cost-section="' + escHtml(qOpt.sectionId || "") + '">' + escHtml(costStr) + '</span>');
      }
      h.push('      </button>');
    }
    h.push('    </div>');
    h.push('  </div>');

    if (opt.lengthMode === "journal") {
      var jSpec = opt.journalSpec || resolveJournalSpecFromCatalogue(opt.journalId || "bmj_open");
      var jTypes = (jSpec && Array.isArray(jSpec.articleTypes) && jSpec.articleTypes.length) ? jSpec.articleTypes : ["Original Article"];
      var activeType = opt.articleType && jTypes.indexOf(opt.articleType) >= 0 ? opt.articleType : jTypes[0];

      h.push('  <div class="rmd-dopt-group" data-rmd-dopt-journal-box="1">');
      h.push('    <div class="rmd-dopt-journal-head">');
      h.push('      <p class="rmd-dopt-lbl">Journal rules (from Journals)</p>');
      if (c.showOpenJournals !== false && G && G.SMD_RESEARCH && typeof G.SMD_RESEARCH.navigate === "function") {
        h.push('      <button type="button" class="rmd-dopt-link-btn" data-rmd-dopt-open-journals="1">Browse Journals</button>');
      }
      h.push('    </div>');
      h.push('    <div class="rmd-dopt-row">');
      h.push('      <div class="rmd-dopt-field">');
      h.push('        <label for="' + escHtml(idPref) + 'JournalSel">Target journal</label>');
      h.push('        <select class="rmd-dopt-select" id="' + escHtml(idPref) + 'JournalSel" data-rmd-dopt-journal="1">');
      var hasOptId = false;
      for (var ji = 0; ji < journals.length; ji++) {
        if (journals[ji].id === (jSpec && jSpec.id)) hasOptId = true;
      }
      if (jSpec && !hasOptId) {
        h.push('          <option value="' + escHtml(jSpec.id) + '" selected>' + escHtml(jSpec.name) + '</option>');
      }
      for (var jj = 0; jj < journals.length; jj++) {
        var jr = journals[jj];
        var jSelected = jSpec && jr.id === jSpec.id;
        h.push('          <option value="' + escHtml(jr.id) + '"' + (jSelected ? ' selected' : '') + '>' + escHtml(jr.name) + '</option>');
      }
      h.push('        </select>');
      h.push('      </div>');

      h.push('      <div class="rmd-dopt-field">');
      h.push('        <label for="' + escHtml(idPref) + 'ArticleTypeSel">Article type</label>');
      h.push('        <select class="rmd-dopt-select" id="' + escHtml(idPref) + 'ArticleTypeSel" data-rmd-dopt-article-type="1">');
      for (var ti = 0; ti < jTypes.length; ti++) {
        h.push('          <option value="' + escHtml(jTypes[ti]) + '"' + (jTypes[ti] === activeType ? ' selected' : '') + '>' + escHtml(jTypes[ti]) + '</option>');
      }
      h.push('        </select>');
      h.push('      </div>');
      h.push('    </div>');

      if (jSpec) {
        var limBits = [];
        limBits.push(jSpec.wordLimit ? ("Main limit: " + jSpec.wordLimit + " words") : "Main limit: no strict cap");
        if (jSpec.abstractWordLimit) limBits.push("Abstract: " + jSpec.abstractWordLimit + " words");
        limBits.push("References: " + String(jSpec.referenceStyle || "vancouver").toUpperCase());
        var capBits = [];
        if (jSpec.maxReferences != null) capBits.push("max " + jSpec.maxReferences + " refs");
        if (jSpec.maxTables != null) capBits.push("max " + jSpec.maxTables + " tables");
        if (jSpec.maxFigures != null) capBits.push("max " + jSpec.maxFigures + " figures");
        h.push('    <div class="rmd-dopt-summary" data-rmd-dopt-summary="1">');
        h.push('      <div><strong>' + escHtml(jSpec.name) + '</strong> (' + escHtml(activeType) + ')</div>');
        h.push('      <div class="rmd-dopt-summary-meta">' + escHtml(limBits.join(" | ")) + (capBits.length ? (" | " + escHtml(capBits.join(", "))) : "") + '</div>');
        if (jSpec.abstractFormat) {
          h.push('      <div class="rmd-dopt-summary-meta">Abstract format: ' + escHtml(jSpec.abstractFormat) + '</div>');
        }
        h.push('    </div>');
      }

      if (c.manuscript && jSpec) {
        var limRes = checkJournalLimits(c.manuscript, jSpec, activeType);
        if (limRes.over && limRes.warnings.length) {
          h.push('    <div class="rmd-dopt-warn-box" role="status" data-rmd-dopt-warnings="1">');
          h.push('      <strong>Over journal limits in current manuscript:</strong>');
          h.push('      <ul>');
          for (var wi = 0; wi < limRes.warnings.length; wi++) {
            h.push('        <li>' + escHtml(limRes.warnings[wi].message) + '</li>');
          }
          h.push('      </ul>');
          h.push('    </div>');
        }
      }
      h.push('  </div>');
    }

    h.push('</div>');
    return h.join("\n");
  }

  function bindPanel(container, cfg) {
    if (!container) return;
    var c = cfg || {};
    var root = container.querySelector("[data-rmd-dopt-panel]");
    if (!root) return;
    var onChange = typeof c.onChange === "function" ? c.onChange : function () {};
    var currentOpt = normalizeDraftOption(c.option || {}, (c.option && c.option.journalId) || "", c.option && c.option.journalSpec);

    function emit(patch) {
      var jid = (patch.journalId !== undefined) ? patch.journalId : currentOpt.journalId;
      if ((patch.lengthMode === "journal" || currentOpt.lengthMode === "journal") && !jid) {
        var list = resolveJournalList();
        jid = (list[0] && list[0].id) || "bmj_open";
      }
      var jSpec = jid ? resolveJournalSpecFromCatalogue(jid) : null;
      var next = normalizeDraftOption({
        lengthMode: patch.lengthMode !== undefined ? patch.lengthMode : currentOpt.lengthMode,
        journalId: jid,
        journalSpec: jSpec,
        articleType: patch.articleType !== undefined ? patch.articleType : ((patch.journalId !== undefined && patch.journalId !== currentOpt.journalId) ? "" : currentOpt.articleType),
        sectionId: patch.sectionId !== undefined ? patch.sectionId : currentOpt.sectionId
      }, jid, jSpec);
      currentOpt = next;
      onChange(next);
    }

    var scopeBtns = root.querySelectorAll("[data-rmd-dopt-scope]");
    for (var sb = 0; sb < scopeBtns.length; sb++) {
      scopeBtns[sb].onclick = function () {
        var sc = this.getAttribute("data-rmd-dopt-scope");
        if (sc === "whole") {
          emit({ sectionId: "" });
        } else {
          var fallbackSec = c.currentSectionId || (c.sections && c.sections[0] && c.sections[0].id) || "introduction";
          emit({ sectionId: currentOpt.sectionId || fallbackSec });
        }
      };
    }

    var secSel = root.querySelector("[data-rmd-dopt-section]");
    if (secSel) {
      secSel.onchange = function () {
        emit({ sectionId: this.value });
      };
    }

    var modeBtns = root.querySelectorAll("[data-rmd-dopt-mode]");
    for (var mb = 0; mb < modeBtns.length; mb++) {
      modeBtns[mb].onclick = function () {
        var m = this.getAttribute("data-rmd-dopt-mode");
        emit({ lengthMode: m });
      };
    }

    var jSel = root.querySelector("[data-rmd-dopt-journal]");
    if (jSel) {
      jSel.onchange = function () {
        emit({ lengthMode: "journal", journalId: this.value });
      };
    }

    var tSel = root.querySelector("[data-rmd-dopt-article-type]");
    if (tSel) {
      tSel.onchange = function () {
        emit({ articleType: this.value });
      };
    }

    var openJ = root.querySelector("[data-rmd-dopt-open-journals]");
    if (openJ) {
      openJ.onclick = function () {
        if (G && G.SMD_RESEARCH && typeof G.SMD_RESEARCH.navigate === "function") {
          G.SMD_RESEARCH.navigate("journals", {});
        }
      };
    }

    var smdJ = (G && G.SMD_RMD_JOURNALS) || (G && G.SMD_RESEARCH && G.SMD_RESEARCH.journals);
    if (smdJ && typeof smdJ.loadCatalogue === "function" && currentOpt.lengthMode === "journal") {
      var prevLen = resolveJournalList().length;
      smdJ.loadCatalogue().then(function (list) {
        if (Array.isArray(list) && list.length > prevLen && typeof c.onCatalogueLoaded === "function") {
          c.onCatalogueLoaded(list);
        }
      }).catch(function () {});
    }
  }

  var API = {
    BENCHMARK_PAPERS: BENCHMARK_PAPERS,
    LENGTH_MODES: LENGTH_MODES,
    FALLBACK_JOURNALS: FALLBACK_JOURNALS,
    extractAbstractHeadings: extractAbstractHeadings,
    resolveJournalSpec: resolveJournalSpec,
    normalizeDraftOption: normalizeDraftOption,
    formatJournalConstraintsText: formatJournalConstraintsText,
    buildAskMaikDirectives: buildAskMaikDirectives,
    buildPoGuidelines: buildPoGuidelines,
    checkJournalLimits: checkJournalLimits,
    quoteDraftOption: quoteDraftOption,
    renderPanelHtml: renderPanelHtml,
    bindPanel: bindPanel
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (G) G.SMD_RMD_DRAFT_OPTIONS = API;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
